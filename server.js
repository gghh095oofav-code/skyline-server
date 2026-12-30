const http = require('http');
const { WebSocketServer } = require('ws');
const server = http.createServer((req, res) => { res.end('Skyline server running'); });
const wss = new WebSocketServer({ server });
const rooms = {};
const TICK = 1000 / 30;
const G = -18;

function code() { return Math.random().toString(36).slice(2, 6).toUpperCase(); }
function newRoom(mode, level) {
  return { mode: mode || '2v2', level: level || 'normal', players: {}, nextId: 1,
    ball: { x: 0, y: 3, z: 0, vx: 0, vy: 0, vz: 0 }, score: [0, 0], serving: 0, last: Date.now() };
}
function send(ws, m) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }
function broadcast(r, m) { for (const p of Object.values(r.players)) send(p.ws, m); }

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'create') {
      const c = code(); rooms[c] = newRoom(m.mode, m.level); join(ws, c, m.name);
    } else if (m.t === 'join') {
      if (!rooms[m.code]) return send(ws, { t: 'error', msg: 'Room not found' });
      join(ws, m.code, m.name);
    } else if (ws.room) {
      const r = rooms[ws.room], p = r && r.players[ws.pid];
      if (!p) return;
      if (m.t === 'input') { p.x = m.x; p.z = m.z; p.seq = m.seq; p.jump = m.jump; }
      if (m.t === 'hit') hit(r, p, m);
      if (m.t === 'ping') send(ws, { t: 'pong', ts: m.ts });
    }
  });
  ws.on('close', () => {
    const r = rooms[ws.room]; if (!r) return;
    delete r.players[ws.pid];
    if (!Object.keys(r.players).length) delete rooms[ws.room];
  });
});

function join(ws, c, name) {
  const r = rooms[c];
  const id = r.nextId++;
  const team = Object.keys(r.players).length % 2;
  r.players[id] = { id, ws, name: String(name || 'Player').slice(0, 12), team, x: team ? 4 : -4, z: 0, seq: 0, jump: 0 };
  ws.room = c; ws.pid = id;
  send(ws, { t: 'joined', code: c, id, team, mode: r.mode, level: r.level });
}

function hit(r, p, m) {
  const b = r.ball;
  const d = Math.hypot(b.x - p.x, b.z - p.z);
  if (d > 2.5) return;
  const dir = p.team ? -1 : 1;
  const power = Math.min(Math.max(m.power || 8, 4), 20);
  b.vx = dir * power * 0.6; b.vz = (m.aim || 0) * 4; b.vy = m.kind === 'spike' ? 2 : 9;
}

setInterval(() => {
  for (const c in rooms) {
    const r = rooms[c], b = r.ball, dt = TICK / 1000;
    b.vy += G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y <= 0) {
      const side = b.x < 0 ? 1 : 0; // point goes to the other side
      r.score[side]++; b.x = 0; b.y = 3; b.z = 0; b.vx = b.vy = b.vz = 0;
      broadcast(r, { t: 'point', score: r.score });
    }
    broadcast(r, { t: 'state', ball: b, score: r.score,
      players: Object.values(r.players).map(p => ({ id: p.id, name: p.name, team: p.team, x: p.x, z: p.z, seq: p.seq })) });
  }
}, TICK);

server.listen(process.env.PORT || 3000);
