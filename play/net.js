/* Skyline Spike — authoritative multiplayer client for volley-mp protocol v1.
   Keeps the existing single-player simulation intact; online matches replace only
   the game tick/input hooks and render the server's authoritative snapshots. */
(() => {
  'use strict';
  const SERVER = 'wss://volley-mp.onrender.com';
  const WS_URL = SERVER.replace(/^http/, 'ws') + '/ws';
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const state = {
    ws: null, connected: false, authed: false, connecting: false,
    pending: null, room: null, you: null, resumeToken: null, roomCode: null,
    pid: localStorage.getItem('ss-pid') || ('ss_' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')),
    seq: 0, snapshots: [], latest: null, active: false, ready: false, requestSent: false,
    moveJumpUntil: 0, action: null, inputTimer: null, pingTimer: null,
    reconnectTimer: null, lastHud: '', original: {}, mode: 'create',
    name: localStorage.getItem('ss-name') || 'Player', friendCode: '',
  };
  localStorage.setItem('ss-pid', state.pid);

  const css = document.createElement('style');
  css.textContent = `
  #ssOnlineBtn{display:block;width:100%;margin-top:8px;background:#247bdb!important;color:#fff!important;border:1px solid #75b7ff!important}
  #ssNet{position:fixed;inset:0;z-index:120;background:radial-gradient(circle at 50% 10%,#203b63,#08101df7 70%);color:#fff;display:none;overflow:auto;padding:calc(18px + env(safe-area-inset-top)) 14px calc(22px + env(safe-area-inset-bottom));font:600 14px system-ui,sans-serif}
  #ssNet .wrap{max-width:520px;margin:auto}#ssNet h2{font-size:25px;margin:4px 0 12px}#ssNet .card{background:#ffffff0c;border:1px solid #ffffff20;border-radius:14px;padding:13px;margin:10px 0}
  #ssNet .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}#ssNet input{min-width:0;flex:1;width:100%;padding:12px;border-radius:10px;background:#091426;color:#fff;border:1px solid #ffffff35;font:600 15px system-ui}
  #ssNet button{min-height:42px;padding:9px 13px;border-radius:10px;border:1px solid #ffffff35;background:#ffffff14;color:#fff;font:700 13px system-ui}#ssNet button.primary{background:#fff;color:#10203a}#ssNet button:disabled{opacity:.4}
  #ssNet .grow{flex:1;min-width:0}#ssNet .muted{color:#aabbd2;font-size:12px}#ssNet .code{font:900 28px ui-monospace,monospace;letter-spacing:5px;color:#ffdc68}#ssNet .teams{display:grid;grid-template-columns:1fr 1fr;gap:8px}#ssNet .team{background:#ffffff0b;border-radius:10px;padding:9px;border-top:3px solid #4c9bff;min-height:70px}#ssNet .team.red{border-color:#ff5967}#ssNet .player{font-size:12px;padding:3px 0}#ssNet .status{font-size:12px;color:#a7c5e8;min-height:18px}
  `;
  document.head.appendChild(css);
  const panel = document.createElement('div');
  panel.id = 'ssNet';
  panel.innerHTML = `<div class="wrap">
    <div class="row"><h2 class="grow">Play Online</h2><button id="ssClose">Close</button></div>
    <div class="card"><div id="ssStatus" class="status">Connect with friends using a room code.</div>
      <label class="muted" for="ssName">Player name</label><div class="row"><input id="ssName" maxlength="16" placeholder="Your name"><button id="ssCharacter">Character 1 / 8</button></div>
      <div class="row"><button id="ssCreate" class="primary grow">Create room</button><button id="ssBots" class="grow">Play vs bots</button></div>
      <div class="row"><input id="ssRoomInput" maxlength="6" placeholder="6-character room code" autocapitalize="characters"><button id="ssJoin">Join room</button></div>
    </div>
    <div id="ssRoomCard" class="card" style="display:none">
      <div class="muted">ROOM CODE · SHARE WITH YOUR FRIEND</div><div class="row"><div id="ssRoomCode" class="code grow">------</div><button id="ssCopy">Copy</button></div>
      <div class="row"><button id="ssBlue">Join Blue</button><button id="ssRed">Join Red</button><button id="ssReady" class="primary grow">READY</button></div>
      <div class="teams"><div class="team"><b>BLUE TEAM</b><div id="ssBluePlayers"></div></div><div class="team red"><b>RED TEAM</b><div id="ssRedPlayers"></div></div></div>
      <div class="muted" id="ssFriendCode"></div>
      <div class="row"><button id="ssLeave" class="grow">Leave room</button></div>
    </div>
    <div class="card"><div class="muted">MULTIPLAYER</div><div class="muted">Serve, ball movement, player positions and scoring are synchronized by the game server. If the free server has been asleep, its first connection may take a little longer.</div></div>
  </div>`;
  document.body.appendChild(panel);
  const setStatus = (s) => { if ($('ssStatus')) $('ssStatus').textContent = s; };
  const showPanel = () => { panel.style.display = 'block'; $('ssName').value = state.name; if (state.room) renderRoom(); };
  const hidePanel = () => { panel.style.display = 'none'; };
  const menuPanel = document.querySelector('#menu .panel');
  if (menuPanel) {
    const b = document.createElement('button'); b.id = 'ssOnlineBtn'; b.textContent = 'PLAY ONLINE';
    b.onclick = showPanel; const go = $('go'); if (go && go.parentNode === menuPanel) go.after(b); else menuPanel.appendChild(b);
  }
  $('ssClose').onclick = hidePanel;
  $('ssName').onchange = () => { state.name = $('ssName').value.trim().slice(0,16) || 'Player'; localStorage.setItem('ss-name', state.name); if (state.connected) send({t:'profile',name:state.name,mode:'touch'}); };
  const characterNames=['Ace','Kage','Riku','Sora','Ren','Kai','Toma','Sengoku'];
  function renderCharacter(){ $('ssCharacter').textContent=characterNames[state.character]+' · '+(state.character+1)+'/8'; }
  $('ssCharacter').onclick=()=>{state.character=(state.character+1)%8;localStorage.setItem('ss-character',String(state.character));renderCharacter();if(state.you){const q=players[state.you.team*4+state.you.slot];if(window.setPlayerCharacter)window.setPlayerCharacter(q,state.character);}if(state.connected)send({t:'profile',name:state.name,mode:'touch'});};
  renderCharacter();
  $('ssCreate').onclick = () => { state.mode='create'; state.pending={kind:'create',bots:false}; connect(); };
  $('ssBots').onclick = () => { state.mode='create'; state.pending={kind:'create',bots:true}; connect(); };
  $('ssJoin').onclick = () => { const code=$('ssRoomInput').value.trim().toUpperCase(); if(!/^[A-Z2-9]{6}$/.test(code)){setStatus('Enter a valid 6-character room code.');return;} state.mode='join'; state.pending={kind:'join',code}; connect(); };
  $('ssCopy').onclick = async () => { try { await navigator.clipboard.writeText(state.roomCode || ''); setStatus('Room code copied.'); } catch(e) { setStatus('Room code: '+state.roomCode); } };
  $('ssBlue').onclick = () => send({t:'team',team:0});
  $('ssRed').onclick = () => send({t:'team',team:1});
  $('ssReady').onclick = () => { state.ready=!state.ready; send({t:'ready',ready:state.ready}); $('ssReady').textContent=state.ready?'CANCEL READY':'READY'; };
  $('ssLeave').onclick = () => leaveRoom();

  function send(obj) { if (state.ws && state.ws.readyState===WebSocket.OPEN) state.ws.send(JSON.stringify(obj)); }
  async function connect() {
    if (state.connecting || state.connected) { if(state.connected) runPending(); return; }
    state.connecting=true; setStatus('Connecting to multiplayer server…');
    try {
      const ws = new WebSocket(WS_URL); state.ws=ws;
      ws.onopen=()=>{state.connected=true;state.connecting=false;setStatus('Server connected. Signing in…');};
      ws.onmessage=async ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return} await onMessage(m);};
      ws.onerror=()=>{setStatus('Server connection issue. Retrying…');};
      ws.onclose=()=>{state.connected=false;state.authed=false;state.connecting=false;stopLoops();if(state.active||(state.roomCode&&state.you&&state.resumeToken)){setStatus('Connection lost. Reconnecting…');scheduleReconnect()}else if(state.pending){state.requestSent=false;setStatus('Server is waking up or reconnecting…');scheduleReconnect()}else setStatus('Disconnected.');};
    } catch(e) {state.connecting=false;setStatus('Could not connect. Retrying…');scheduleReconnect();}
  }
  function scheduleReconnect(){if(state.reconnectTimer)return;state.reconnectTimer=setTimeout(()=>{state.reconnectTimer=null;connect()},3500);}
  async function onMessage(m) {
    if(m.t==='hello_required'){
      try{const res=await fetch(SERVER+'/auth/session',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:state.name})});if(!res.ok)throw new Error('auth '+res.status);const data=await res.json();send({t:'hello',token:data.token,name:state.name,pid:state.pid,protocol:1,mode:'touch'});}catch(e){setStatus('Could not sign in to server. Retrying…');try{state.ws.close()}catch(x){}}
      return;
    }
    if(m.t==='welcome'){
      state.authed=true;state.friendCode=m.friendCode||'';if($('ssFriendCode'))$('ssFriendCode').textContent=state.friendCode?'Your friend code: '+state.friendCode:'';
      if(state.roomCode&&state.you&&state.resumeToken){send({t:'resume',code:state.roomCode,playerId:state.you.id,resumeToken:state.resumeToken});return;}
      runPending();return;
    }
    if(m.t==='joined'||m.t==='resumed'){
      state.roomCode=m.code;state.you=m.you;state.resumeToken=m.resumeToken||state.resumeToken;state.pending=null;state.requestSent=false;state.ready=false;send({t:'profile',name:state.name,mode:'touch'});
      localStorage.setItem('ss-room',state.roomCode);localStorage.setItem('ss-player',state.you.id);localStorage.setItem('ss-resume',state.resumeToken||'');
      setStatus('Joined room. Choose a team if needed, then both players press READY.');renderRoom();return;
    }
    if(m.t==='room') {state.room=m;state.roomCode=m.code||state.roomCode;if(state.you){const meRow=(m.players||[]).find(p=>p.id===state.you.id);if(meRow)state.you={...state.you,team:meRow.team,slot:meRow.slot};}applyCharacterRoster(m);renderRoom();if(m.phase==='countdown'||m.phase==='serve'||m.phase==='rally'||m.phase==='point')enterOnline();return;}
    if(m.t==='state'&&m.match){pushSnapshot(m.match);return;}
    if(m.t==='s'){pushSnapshot(m);if(m.ph==='serve'||m.ph==='rally'||m.ph==='point'||m.ph==='ended')enterOnline();return;}
    if(m.t==='e'){
      const evs=m.ev==='batch'?(m.items||[]):[m];
      for(const e of evs){if(e.ev==='invite'){if(confirm((e.from?.name||'A friend')+' invited you to room '+e.room+'. Join?')){$('ssRoomInput').value=e.room;state.active=false;state.pending={kind:'join',code:e.room};connect();}}if(e.ev==='match_end')setStatus('Match finished. Final score: '+(e.score||[]).join(' - '));}
      return;
    }
    if(m.t==='error'){setStatus(m.message||m.code||'Server error');if(m.code==='match_running')state.pending=null;return;}
    if(m.t==='left'){state.room=null;state.you=null;state.roomCode=null;state.resumeToken=null;state.pending=null;state.requestSent=false;state.ready=false;state.active=false;localStorage.removeItem('ss-room');localStorage.removeItem('ss-player');localStorage.removeItem('ss-resume');renderRoom();return;}
  }
  function runPending(){if(!state.authed||!state.pending||state.requestSent)return;const p=state.pending;state.requestSent=true;if(p.kind==='create')send({t:'create',teamSize:4,bots:p.bots});else if(p.kind==='join')send({t:'join',code:p.code});}
  function applyCharacterRoster(r){if(!r||!window.setPlayerCharacter)return;for(const p of (r.players||[])){const q=players[p.team*4+p.slot];if(q&&Number.isInteger(p.character))window.setPlayerCharacter(q,p.character);}}
  function renderRoom(){const r=state.room;if(!r){$('ssRoomCard').style.display=state.roomCode?'block':'none';if(state.roomCode)$('ssRoomCode').textContent=state.roomCode;return;}
    $('ssRoomCard').style.display='block';$('ssRoomCode').textContent=r.code||state.roomCode||'------';
    for(const [team,id] of [[0,'ssBluePlayers'],[1,'ssRedPlayers']]){$(id).innerHTML='';(r.players||[]).filter(p=>p.team===team).forEach(p=>{const d=document.createElement('div');d.className='player';d.textContent=(p.ready?'✓ ':'○ ')+(p.name||'Player')+(p.connected?'':' · reconnecting');$(id).appendChild(d);});}
    $('ssReady').textContent=state.ready?'CANCEL READY':'READY';
    if(r.phase==='countdown')setStatus('Match starting…');else if(r.phase==='lobby')setStatus('Room ready. Share the code and both players press READY.');
  }
  function leaveRoom(){send({t:'leave'});state.active=false;state.room=null;state.you=null;state.roomCode=null;state.resumeToken=null;state.ready=false;localStorage.removeItem('ss-room');localStorage.removeItem('ss-player');localStorage.removeItem('ss-resume');if(state.ws)state.ws.close();restoreGame();renderRoom();setStatus('Left the room.');}
  function pushSnapshot(s){if(!s||!Array.isArray(s.p))return;state.snapshots.push(s);if(state.snapshots.length>8)state.snapshots.shift();state.latest=s;}

  function enterOnline(){
    if(state.active||!state.you)return;
    state.active=true;hidePanel();if(window.setPlayerCharacter&&state.you)window.setPlayerCharacter(players[state.you.team*4+state.you.slot],state.character);
    try{if(typeof Snd!=='undefined'&&Snd.init)Snd.init()}catch(e){}
    state.original={tick,me,press,jump,menu};
    on=true;replay=0;score=[0,0];rot=[0,0];serving=0;taker=null;count=0;kind='SERVE';
    $('menu').classList.add('hide');$('hud').className='';
    try{PH.at.length=0}catch(e){}
    me=function(){return players[state.you.team*4+state.you.slot]||players[0]};
    tick=onlineTick;
    const oldPress=state.original.press;
    press=function(alt){if(!state.active)return oldPress(alt);if(!state.you)return;const v=state.latest;let action='bump';if(v&&v.ph==='serve')action='serve';else if(v&&v.ph==='rally'){const touches=(v.tc||[0,0])[state.you.team]||0;action=touches===0?'bump':touches===1?'set':'spike';if(alt&&touches===1)action='set';}state.action=action;};
    const oldJump=state.original.jump;
    jump=function(q){if(!state.active)return oldJump(q);state.moveJumpUntil=Date.now()+180;};
    const oldMenu=state.original.menu;
    menu=function(){if(state.active){leaveRoom();return;}oldMenu();};
    startLoops();setStatus('Online match connected.');
  }
  function restoreGame(){
    if(state.original.tick)tick=state.original.tick;if(state.original.me)me=state.original.me;if(state.original.press)press=state.original.press;if(state.original.jump)jump=state.original.jump;if(state.original.menu)menu=state.original.menu;
    state.active=false;on=false;phase='menu';$('hud').className='hide';$('menu').classList.remove('hide');lineUp();state.original={};
  }
  function startLoops(){stopLoops();state.seq=0;state.inputTimer=setInterval(()=>{
    if(!state.active||!state.you)return;const sign=state.you.team===0?1:-1;const action=state.action;state.action=null;
    send({t:'i',seq:++state.seq,mx:clamp(jx||0,-1,1),mz:clamp((jy||0)*sign,-1,1),j:Date.now()<state.moveJumpUntil,a:action||undefined});
  },50);
  state.pingTimer=setInterval(()=>send({t:'ping',ts:Date.now()}),1000);}
  function stopLoops(){if(state.inputTimer)clearInterval(state.inputTimer);if(state.pingTimer)clearInterval(state.pingTimer);state.inputTimer=state.pingTimer=null;}

  function interpolatedSnapshot(){
    const a=state.snapshots;if(!a.length)return state.latest;
    if(a.length<2)return a[a.length-1];
    const latest=a[a.length-1],prev=a[a.length-2],target=Date.now()-85;
    const span=Math.max(1,latest.ts-prev.ts),t=clamp((target-prev.ts)/span,0,1);
    const byId=new Map(latest.p.map(row=>[row[0],row]));
    const p=prev.p.map(row=>{const q=byId.get(row[0])||row;const out=row.slice();for(const i of [1,2,3,6])out[i]=row[i]+(q[i]-row[i])*t;out[5]=q[5];out[7]=q[7];return out;});
    const b=prev.b.map((v,i)=>v+(latest.b[i]-v)*t);
    return {...latest,p,b};
  }
  function onlineTick(dt){
    const s=interpolatedSnapshot();if(!s)return;
    now+=dt;score=[...(s.sc||[0,0])];serving=s.sv||0;count=(s.tc||[0,0])[state.you?.team||0]||0;
    const mine=players[state.you.team*4+state.you.slot];
    const serverPlayer=(s.p||[]).find(x=>x[0]===s.srv);
    if(serverPlayer){const idx=serverPlayer[4]*4+serverPlayer[8];server=players[idx]||mine;}
    kind='SERVE';
    if(s.ph==='countdown')phase='point';
    else if(s.ph==='serve')phase=(s.b&&s.b[1]>=1.4&&s.bv&&s.bv[1]>.1)?'toss':'serve';
    else if(s.ph==='rally')phase='rally';
    else if(s.ph==='point')phase='point';
    else if(s.ph==='ended')phase='end';
    if(s.b){p.set(s.b[0],s.b[1],s.b[2]);}
    if(s.bv){v.set(s.bv[0],s.bv[1],s.bv[2]);}
    if(spin)spin.set(0,0,0);
    const used=new Set();
    for(const row of (s.p||[])){
      const idx=row[4]*4+row[8];const q=players[idx];if(!q)continue;used.add(idx);
      const old=q.g.position.clone();q.g.position.set(row[1],row[2],row[3]);q.speed=dt>0?Math.hypot(row[1]-old.x,row[3]-old.z)/dt:0;
      const pose=({idle:'idle',run:'run',jump:'jump',swing:'swing',block:'block'})[row[5]]||'idle';if(q.pose!==pose){q.pose=pose;q.st=0;}q.jt=pose==='jump'?0.2:-1;q.g.rotation.y=row[4]===0?Math.PI:0;q.g.visible=true;
    }
    for(let i=0;i<players.length;i++)if(!used.has(i))players[i].g.visible=false;
    if(phase==='rally'){
      const team=(s.b&&s.b[2]>=0)?0:1;const candidates=(s.p||[]).filter(x=>x[4]===team);let nearest=null,dist=1e9;
      for(const row of candidates){const d=Math.hypot(row[1]-s.b[0],row[3]-s.b[2]);if(d<dist){dist=d;nearest=players[row[4]*4+row[8]];}}
      taker=nearest;type=(s.tc&&s.tc[team]||0)>=2?'SPIKE':(s.tc&&s.tc[team]||0)===1?'SET':'RECEIVE';ct=now+.25;
    }else taker=null;
    if(typeof animateAll==='function')animateAll(dt);
    const stamp=score.join(':')+':'+serving+':'+phase;if(stamp!==state.lastHud){state.lastHud=stamp;hud();}
  }

  // Recover a room after a brief network drop while the server holds the slot.
  const savedRoom=localStorage.getItem('ss-room'),savedPlayer=localStorage.getItem('ss-player'),savedToken=localStorage.getItem('ss-resume');
  if(savedRoom&&savedPlayer&&savedToken){state.roomCode=savedRoom;state.you={id:savedPlayer,team:0,slot:0};state.resumeToken=savedToken;}
  // Do not auto-connect on game launch. Online is opt-in from the main menu.
  window.SSOnline={open:showPanel,leave:leaveRoom,get status(){return state.connected?'connected':'offline';}};
})();
