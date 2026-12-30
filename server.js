const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

// ---- APK download hosting ------------------------------------------------
// The build sits next to this file in the repo as skyline-spike.apk and is
// streamed from disk, so what the page advertises is always what we serve.
const APK_FILE = 'skyline-spike.apk';
const APK_PATH = path.join(__dirname, APK_FILE);
let apkCache = { mtimeMs: 0 };

function apkInfo() {
  let st;
  try {
    st = fs.statSync(APK_PATH);
  } catch (e) {
    return null;
  }
  if (!st.isFile()) return null;
  if (apkCache.mtimeMs !== st.mtimeMs) {
    apkCache = {
      mtimeMs: st.mtimeMs,
      size: st.size,
      md5: crypto.createHash('md5').update(fs.readFileSync(APK_PATH)).digest('hex'),
    };
  }
  return apkCache;
}

function downloadPage(info) {
  const size = info ? info.size.toLocaleString('en-US') + ' bytes' : 'not published yet';
  const md5 = info ? info.md5 : '—';
  const updated = info ? new Date(info.mtimeMs).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '—';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Skyline Spike — download</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
    background:radial-gradient(circle at 50% 20%, #17304a 0%, #0b1220 70%); color:#fff;
    font-family:system-ui,-apple-system,'Segoe UI',sans-serif; }
  main { width:min(460px,92vw); padding:26px; border-radius:14px; background:#0b1220dd;
    border:1px solid #ffffff2e; }
  h1 { margin:0 0 8px; font-size:26px; font-style:italic; text-transform:uppercase; letter-spacing:.02em; }
  p { margin:0 0 16px; color:#9fb0c6; font-size:14px; line-height:1.5; }
  a.dl { display:block; text-align:center; text-decoration:none; font-weight:700; font-size:15px;
    letter-spacing:.04em; text-transform:uppercase; padding:15px; border-radius:10px;
    background:#19b8a8; color:#04211e; }
  a.dl[aria-disabled="true"] { background:#16233a; color:#9fb0c6; pointer-events:none; }
  dl { display:grid; grid-template-columns:auto 1fr; gap:7px 14px; margin:18px 0 0; font-size:12px; }
  dt { color:#9fb0c6; text-transform:uppercase; letter-spacing:.1em; }
  dd { margin:0; font-family:ui-monospace,SFMono-Regular,monospace; word-break:break-all; }
</style>
</head>
<body>
<main>
  <h1>Skyline Spike</h1>
  <p>Android build. Install it, then use <b>Play online</b> in the game menu to join a room.</p>
  <a class="dl" href="/skyline-spike.apk"${info ? '' : ' aria-disabled="true"'}>Download APK</a>
  <dl>
    <dt>Size</dt><dd>${size}</dd>
    <dt>MD5</dt><dd>${md5}</dd>
    <dt>Updated</dt><dd>${updated}</dd>
    <dt>Server</dt><dd>wss://volley-mp.onrender.com</dd>
  </dl>
</main>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];

  if (url === '/skyline-spike.apk' || url === '/download' || url === '/download/apk' || url === '/app.apk') {
    const info = apkInfo();
    if (!info) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('APK not published yet');
      return;
    }
    res.writeHead(200, {
      'content-type': 'application/vnd.android.package-archive',
      'content-length': info.size,
      'content-disposition': 'attachment; filename="skyline-spike.apk"',
      'cache-control': 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(APK_PATH).pipe(res);
    return;
  }

  if (url === '/' || url === '/index.html') {
    const html = downloadPage(apkInfo());
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'content-length': Buffer.byteLength(html),
      'cache-control': 'no-cache',
    });
    res.end(html);
    return;
  }

  if (url === '/health') {
    const info = apkInfo();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      status: 'ok',
      rooms: Object.keys(rooms).length,
      apk: info ? { file: APK_FILE, size: info.size, md5: info.md5 } : null,
    }));
    return;
  }

  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Skyline server running');
});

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
