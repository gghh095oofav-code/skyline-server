/* ============================================================
   Skyline Spike v17 — AAA look & feel
   PBR textures (ball, court, net), HDRI sky + image based lighting,
   contact shadows, particles, ball flight polish.
   Additive only: the gameplay, rules, AI and multiplayer stay as they are.
   ============================================================ */
(function () {
  if (!window.THREE) return;
  const T3 = THREE;
  const PI = Math.PI;

  /* ---------------------------------------------------------- helpers */
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function texFrom(canvas, o) {
    o = o || {};
    const t = new T3.CanvasTexture(canvas);
    if (o.srgb !== false) t.encoding = T3.sRGBEncoding;
    t.anisotropy = o.aniso || 8;
    if (o.repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
    return t;
  }
  /* grayscale height canvas -> tangent space normal map */
  function normalFrom(heightCanvas, strength) {
    const w = heightCanvas.width, h = heightCanvas.height;
    const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const out = cv(w, h), oc = out.getContext('2d'), img = oc.createImageData(w, h);
    const H = (x, y) => { x = (x + w) % w; y = (y + h) % h; return src[(y * w + x) * 4] / 255; };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
        const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
        const nx = -dx, ny = -dy, l = Math.sqrt(nx * nx + ny * ny + 1);
        const o = (y * w + x) * 4;
        img.data[o] = (nx / l * 0.5 + 0.5) * 255;
        img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255;
        img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255;
        img.data[o + 3] = 255;
      }
    }
    oc.putImageData(img, 0, 0);
    return out;
  }
  const RND = (() => { let s = 20270102; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();

  /* ============================================================ BALL
     Real volleyball surface: 18 stitched panels, dimpled "dotted"
     leather, seams and a little wear.  Albedo + normal + roughness.  */
  (function ball() {
    const W = 1024, H = 512;
    const alb = cv(W, H), hgt = cv(W, H), rou = cv(W, H);
    const ac = alb.getContext('2d'), hc = hgt.getContext('2d'), rc = rou.getContext('2d');
    const A = ac.createImageData(W, H), Hh = hc.createImageData(W, H), Rr = rc.createImageData(W, H);
    const R = seeded(31);
    const CREAM = [238, 234, 222], GOLD = [246, 199, 45], NAVY = [26, 62, 140], SEAM = [58, 52, 46];
    /* panel palette: cream body, gold + navy accent bands, like a match ball */
    const PAL = [[CREAM, GOLD, CREAM], [NAVY, CREAM, NAVY], [CREAM, CREAM, GOLD]];
    for (let y = 0; y < H; y++) {
      const th = (y + 0.5) / H * PI, st = Math.sin(th), ct = Math.cos(th);
      for (let x = 0; x < W; x++) {
        const ph = (x + 0.5) / W * 2 * PI;
        const d = [-Math.cos(ph) * st, ct, Math.sin(ph) * st];
        const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
        const k = ax > ay && ax > az ? 0 : ay > az ? 1 : 2;
        const u = d[(k + 1) % 3] / (k === 0 ? ax : k === 1 ? ay : az);
        const w = d[(k + 2) % 3] / (k === 0 ? ax : k === 1 ? ay : az);
        const s = (u + 1) * 1.5, col = Math.min(2, s | 0);
        const seam = Math.min(Math.abs(s - Math.round(s)) / 1.5, 1 - Math.abs(w), 1 - Math.abs(u));
        const base = PAL[k][col];
        /* dimple dots: hex lattice in texture space, dimples sit inside the panels */
        const gx = x / 15.5, gy = y / 13.4 + (Math.floor(gx) % 2) * 0.5;
        const fx = (gx - Math.floor(gx) - 0.5) * 15.5, fy = (gy - Math.floor(gy) - 0.5) * 13.4;
        const dot = Math.sqrt(fx * fx + fy * fy);
        const dimple = Math.max(0, 1 - Math.max(0, dot - 2.4) / 1.9);
        const wear = R() * 0.06;
        let r = base[0], g = base[1], b = base[2], h = 1, ro = 0.5;
        if (seam < 0.02) { r = SEAM[0]; g = SEAM[1]; b = SEAM[2]; h = 0.15; ro = 0.85; }
        else if (seam < 0.045) { const t = (seam - 0.02) / 0.025; r = base[0] * (0.55 + 0.45 * t); g = base[1] * (0.55 + 0.45 * t); b = base[2] * (0.55 + 0.45 * t); h = 0.45 + 0.3 * t; ro = 0.72; }
        else {
          /* dimpled leather: darker well, lit rim */
          h = 1 - 0.55 * dimple;
          const shade = 1 - 0.2 * dimple + 0.08 * Math.max(0, 1 - Math.abs(dot - 3.9) / 0.9);
          r = base[0] * shade; g = base[1] * shade; b = base[2] * shade;
          ro = 0.46 + 0.28 * dimple;
        }
        const o = (y * W + x) * 4;
        A.data[o] = r * (1 - wear); A.data[o + 1] = g * (1 - wear); A.data[o + 2] = b * (1 - wear); A.data[o + 3] = 255;
        Hh.data[o] = Hh.data[o + 1] = Hh.data[o + 2] = h * 255; Hh.data[o + 3] = 255;
        Rr.data[o] = Rr.data[o + 1] = Rr.data[o + 2] = ro * 255; Rr.data[o + 3] = 255;
      }
    }
    ac.putImageData(A, 0, 0); hc.putImageData(Hh, 0, 0); rc.putImageData(Rr, 0, 0);
    /* scuffs and dirt in the seams */
    ac.globalAlpha = 0.5;
    for (let i = 0; i < 90; i++) {
      const x = RND() * W, y = RND() * H, l = 6 + RND() * 34;
      ac.strokeStyle = 'rgba(46,38,30,' + (0.05 + RND() * 0.1) + ')';
      ac.lineWidth = 0.6 + RND() * 1.6;
      ac.beginPath(); ac.moveTo(x, y); ac.lineTo(x + Math.cos(RND() * 6.28) * l, y + Math.sin(RND() * 6.28) * l); ac.stroke();
    }
    ac.globalAlpha = 1;
    const albedo = texFrom(alb, { aniso: 8 });
    const normal = texFrom(normalFrom(hgt, 2.6), { srgb: false, aniso: 8 });
    const rough = texFrom(rou, { srgb: false, aniso: 4 });
    ballMat.map = albedo;
    ballMat.normalMap = normal;
    if (ballMat.normalScale) ballMat.normalScale.set(0.85, 0.85);
    ballMat.roughnessMap = rough;
    ballMat.roughness = 1.0;
    ballMat.bumpMap = null;
    ballMat.metalness = 0.0;
    ballMat.envMapIntensity = 0.75;
    ballMat.needsUpdate = true;
    if (ball && ball.geometry && ball.geometry.parameters.widthSegments < 64) {
      const g2 = new T3.SphereGeometry(BR, 64, 44);
      ball.geometry.dispose(); ball.geometry = g2;
    }
  })();

  /* ============================================================ COURT
     Wood grain + plank grooves as a normal map, plus a worn gloss
     variation, so the maple floor catches the light like a real gym. */
  (function court() {
    const S = 512;
    const hc = cv(S, S), c = hc.getContext('2d');
    c.fillStyle = '#808080'; c.fillRect(0, 0, S, S);
    const R = seeded(77);
    /* planks run along the court length (texture V) */
    const plank = S / 8;
    for (let p = 0; p < 8; p++) {
      const y0 = p * plank;
      c.fillStyle = 'rgba(120,120,120,1)'; c.fillRect(0, y0, S, plank);
      for (let i = 0; i < 260; i++) {
        const y = y0 + R() * plank, x = R() * S, len = 30 + R() * 190;
        c.strokeStyle = 'rgba(' + (R() < 0.5 ? 104 : 150) + ',' + 0 + ',' + 0 + ',0.5)';
        c.strokeStyle = R() < 0.5 ? 'rgba(112,112,112,.55)' : 'rgba(148,148,148,.5)';
        c.lineWidth = 0.6 + R() * 1.4;
        c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + len * 0.3, y + (R() - 0.5) * 4, x + len * 0.6, y + (R() - 0.5) * 4, x + len, y + (R() - 0.5) * 3); c.stroke();
      }
      /* board groove at the plank edge */
      c.fillStyle = '#2a2a2a'; c.fillRect(0, y0 - 1.2, S, 2.4);
      c.fillStyle = '#d8d8d8'; c.fillRect(0, y0 + 1.2, S, 1.2);
    }
    /* scuffs and shoe marks pressed into the finish */
    for (let i = 0; i < 60; i++) {
      const x = R() * S, y = R() * S, r = 4 + R() * 18;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(60,60,60,.5)'); g.addColorStop(1, 'rgba(128,128,128,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const nmap = texFrom(normalFrom(hc, 1.5), { srgb: false, repeat: [5, 8], aniso: 8 });
    floorMat.normalMap = nmap;
    if (floorMat.normalScale) floorMat.normalScale.set(0.45, 0.45);
    floorMat.needsUpdate = true;
  })();

  /* ============================================================== NET
     Cords with round cross-section (normal map), fine 4-inch mesh,
     white tape along the top and bottom. */
  (function netm() {
    const W = 2048, H = 224;
    const hc = cv(W, H), c = hc.getContext('2d');
    c.fillStyle = '#1a1a1a'; c.fillRect(0, 0, W, H);
    const R = seeded(19);
    c.lineCap = 'round';
    for (let x = 0; x <= W; x += 21.3) {
      c.strokeStyle = 'rgba(210,210,210,' + (0.85 + R() * 0.15) + ')';
      c.lineWidth = 2.6; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
    }
    for (let y = 0; y <= H; y += 21.3) {
      c.strokeStyle = 'rgba(210,210,210,' + (0.85 + R() * 0.15) + ')';
      c.lineWidth = 2.6; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
    }
    /* tape bands stay flat */
    c.fillStyle = '#8a8a8a'; c.fillRect(0, 0, W, 24); c.fillRect(0, H - 10, W, 10);
    const nmap = texFrom(normalFrom(hc, 1.2), { srgb: false, aniso: 4 });
    if (net && net.material) {
      net.material.normalMap = nmap;
      if (net.material.normalScale) net.material.normalScale.set(0.6, 0.6);
      net.material.roughness = 0.82;
      net.material.needsUpdate = true;
    }
  })();

  /* ===================================================== SHADOWS / LIGHT */
  ren.shadowMap.type = T3.PCFSoftShadowMap;
  ren.toneMappingExposure = 0.60;
  if (sun && sun.shadow) {
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 3.2;
    sun.shadow.bias = -0.00022;
    sun.shadow.normalBias = 0.022;
  }
  /* a tight dark core under the ball, on top of the soft blob */
  let ballCore = null;
  try {
    ballCore = mesh(new T3.PlaneGeometry(0.5, 0.5), new T3.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.55, depthWrite: false }), scene, 0, 0.007, 0);
    ballCore.rotation.x = -PI / 2; ballCore.renderOrder = 1;
  } catch (e) { /* ignore */ }

  /* ====================================================== PARTICLES */
  const PMAX = 460;
  let PACTIVE = PMAX;
  const pGeo = new T3.BufferGeometry();
  const pPos = new Float32Array(PMAX * 3), pVel = new Float32Array(PMAX * 3);
  const pLife = new Float32Array(PMAX), pAge = new Float32Array(PMAX);
  const pSize = new Float32Array(PMAX), pAlp = new Float32Array(PMAX);
  const pCol = new Float32Array(PMAX * 3);
  pGeo.setAttribute('position', new T3.BufferAttribute(pPos, 3));
  pGeo.setAttribute('aSize', new T3.BufferAttribute(pSize, 1));
  pGeo.setAttribute('aAlpha', new T3.BufferAttribute(pAlp, 1));
  pGeo.setAttribute('aColor', new T3.BufferAttribute(pCol, 3));
  const pMat = new T3.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T3.NormalBlending,
    vertexShader: 'attribute float aSize;attribute float aAlpha;attribute vec3 aColor;varying float vA;varying vec3 vC;' +
      'void main(){vA=aAlpha;vC=aColor;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=aSize*420.0/max(-mv.z,0.6);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float vA;varying vec3 vC;void main(){vec2 d=gl_PointCoord-vec2(0.5);float r=length(d);if(r>0.5)discard;' +
      'float a=smoothstep(0.5,0.12,r)*vA;if(a<=0.001)discard;gl_FragColor=vec4(vC,a);}'
  });
  const points = new T3.Points(pGeo, pMat);
  points.frustumCulled = false; points.renderOrder = 3;
  scene.add(points);
  let pNext = 0;
  function spawn(x, y, z, n, opt) {
    opt = opt || {};
    const spread = opt.spread || 0.9, up = opt.up || 1.1, size = opt.size || 0.05, life = opt.life || 0.7;
    const col = opt.color || [0.82, 0.78, 0.7];
    for (let i = 0; i < n; i++) {
      const k = pNext; pNext = (pNext + 1) % PACTIVE;
      const a = RND() * 6.2832, r = Math.pow(RND(), 0.6) * spread;
      pPos[k * 3] = x + Math.cos(a) * r * 0.35;
      pPos[k * 3 + 1] = y + RND() * 0.06;
      pPos[k * 3 + 2] = z + Math.sin(a) * r * 0.35;
      pVel[k * 3] = Math.cos(a) * r * (opt.out || 1.2);
      pVel[k * 3 + 1] = up * (0.35 + RND() * 0.9);
      pVel[k * 3 + 2] = Math.sin(a) * r * (opt.out || 1.2);
      pLife[k] = life * (0.6 + RND() * 0.8); pAge[k] = 0;
      pSize[k] = size * (0.6 + RND() * 0.9);
      pAlp[k] = 0;
      pCol[k * 3] = col[0]; pCol[k * 3 + 1] = col[1]; pCol[k * 3 + 2] = col[2];
    }
  }
  function stepParticles(dt) {
    let live = false;
    for (let i = 0; i < PACTIVE; i++) {
      if (pLife[i] <= 0) { if (pAlp[i] !== 0) pAlp[i] = 0; continue; }
      live = true;
      pAge[i] += dt;
      const t = pAge[i] / pLife[i];
      if (t >= 1) { pLife[i] = 0; pAlp[i] = 0; continue; }
      const drag = 1 - Math.min(0.9, dt * 3.2);
      pVel[i * 3] *= drag; pVel[i * 3 + 2] *= drag;
      pVel[i * 3 + 1] = pVel[i * 3 + 1] * drag - 1.6 * dt;
      pPos[i * 3] += pVel[i * 3] * dt;
      pPos[i * 3 + 1] = Math.max(0.012, pPos[i * 3 + 1] + pVel[i * 3 + 1] * dt);
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      pAlp[i] = Math.sin(Math.min(1, t * 6) * 1.5708) * (1 - t) * 0.85;
      pSize[i] += dt * 0.02;
    }
    if (live) {
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.aSize.needsUpdate = true;
      pGeo.attributes.aAlpha.needsUpdate = true;
      pGeo.attributes.aColor.needsUpdate = true;
    }
  }

  /* ============================================== EVENT HOOKS (audio->fx) */
  if (window.Snd) {
    const f0 = Snd.floor;
    Snd.floor = function (s) {
      f0.apply(Snd, arguments);
      const k = Math.max(0.4, Math.min(1, s || 0.7));
      spawn(p.x, 0.02, p.z, Math.round(16 + 22 * k), { spread: 0.75 + k, up: 0.9 + k, size: 0.058, life: 0.65, out: 1.5 });
    };
    const h0 = Snd.hit;
    Snd.hit = function (s) {
      h0.apply(Snd, arguments);
      if (last && (last.lastKind === 'SPIKE' || last.lastKind === 'SERVE' || last.lastKind === 'BLOCK')) {
        spawn(p.x, Math.max(0.4, p.y), p.z, 42, { spread: 0.55, up: 1.8, size: 0.048, life: 0.5, out: 2.6, color: [1, 0.96, 0.82] });
      }
    };
    const st0 = Snd.step;
    Snd.step = function () {
      st0.apply(Snd, arguments);
      const q = window.me ? me() : null;
      if (q && q.g) spawn(q.g.position.x, 0.02, q.g.position.z, 4, { spread: 0.35, up: 0.35, size: 0.04, life: 0.4, out: 0.7 });
    };
    const p0 = Snd.pass;
    Snd.pass = function () {
      p0.apply(Snd, arguments);
      spawn(p.x, Math.max(0.5, p.y), p.z, 12, { spread: 0.3, up: 0.5, size: 0.035, life: 0.4, out: 1.2 });
    };
  }


  /* ================= v17.2 COURT: tiled maple planks + crisp painted lines */
  (function courtDetail() {
    const CW = 9.14, CL = 18.14, TILE = 3.6;
    try {
      const S = 1024, c = cv(S, S), g = c.getContext('2d');
      const R = seeded(2024), planks = 9, pw = S / planks;
      g.fillStyle = '#a4561f'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < planks; i++) {
        const x0 = i * pw, sh = 0.84 + R() * 0.3;
        g.fillStyle = 'rgb(' + Math.round(172 * sh) + ',' + Math.round(92 * sh) + ',' + Math.round(34 * sh) + ')';
        g.fillRect(x0, 0, pw, S);
        /* grain: short strokes, kept away from the tile edges so repeats stay clean */
        for (let k = 0; k < 90; k++) {
          const y = R() * S, len = 40 + R() * S * 0.33;
          g.strokeStyle = R() < 0.55 ? 'rgba(92,42,10,' + (0.05 + R() * 0.13).toFixed(2) + ')'
            : 'rgba(255,196,132,' + (0.04 + R() * 0.1).toFixed(2) + ')';
          g.lineWidth = 0.7 + R() * 1.7;
          let x = x0 + 3 + R() * (pw - 6);
          g.beginPath(); g.moveTo(x, y);
          for (let q = 1; q <= 6; q++) { x += (R() - 0.5) * 2.4; g.lineTo(x, y + len / 6 * q); }
          g.stroke();
        }
        if (R() < 0.65) {
          const kx = x0 + pw * (0.25 + R() * 0.5), ky = R() * S, kr = 2.5 + R() * 6;
          const rg = g.createRadialGradient(kx, ky, 0, kx, ky, kr);
          rg.addColorStop(0, 'rgba(64,26,6,.55)'); rg.addColorStop(1, 'rgba(64,26,6,0)');
          g.fillStyle = rg; g.beginPath(); g.arc(kx, ky, kr, 0, 6.2832); g.fill();
        }
        g.fillStyle = 'rgba(38,16,3,.6)'; g.fillRect(x0 - 0.9, 0, 1.8, S);
        g.fillStyle = 'rgba(255,206,152,.18)'; g.fillRect(x0 + 1.0, 0, 1.1, S);
      }
      g.fillStyle = 'rgba(38,16,3,.6)'; g.fillRect(S - 1.0, 0, 1.8, S);
      const alb = texFrom(c, { repeat: [CW / TILE, CL / TILE], aniso: 16 });
      const nrm = texFrom(normalFrom(c, 1.1), { srgb: false, repeat: [CW / TILE, CL / TILE], aniso: 16 });
      const wood = new T3.MeshStandardMaterial({ map: alb, normalMap: nrm, roughness: 0.30, metalness: 0, envMapIntensity: 0.5 });
      if (wood.normalScale) wood.normalScale.set(0.55, 0.55);
      const court = new T3.Mesh(new T3.PlaneGeometry(CW, CL), wood);
      court.rotation.x = -PI / 2; court.position.y = 0.0016; court.receiveShadow = true; scene.add(court);

      /* painted lines drawn on top, with chipped paint and scuffs */
      const W = 768, H = 1524, lc = cv(W, H), lg = lc.getContext('2d');
      const px = v => (v + CW / 2) / CW * W, pz = v => (v + CL / 2) / CL * H;
      lg.strokeStyle = '#f7f7f2'; lg.lineWidth = Math.max(2, W / CW * 0.05);
      const seg = [[-4.5, -9, 4.5, -9], [-4.5, 9, 4.5, 9], [-4.5, -9, -4.5, 9], [4.5, -9, 4.5, 9],
        [-4.5, -3, 4.5, -3], [-4.5, 3, 4.5, 3], [-4.5, 0, 4.5, 0]];
      for (const [x1, z1, x2, z2] of seg) { lg.beginPath(); lg.moveTo(px(x1), pz(z1)); lg.lineTo(px(x2), pz(z2)); lg.stroke(); }
      const R2 = seeded(77);
      for (const [x1, z1, x2, z2] of seg) {
        const horiz = z1 === z2;
        for (let i = 0; i < 90; i++) {
          const t = R2(), wx = x1 + (x2 - x1) * t, wz = z1 + (z2 - z1) * t;
          const off = (R2() - 0.5) * 0.055;
          lg.fillStyle = 'rgba(150,96,46,' + (0.12 + R2() * 0.4).toFixed(2) + ')';
          lg.fillRect(px(wx + (horiz ? 0 : off)) - 1 - R2() * 2, pz(wz + (horiz ? off : 0)) - 1, 1 + R2() * 3, 1 + R2() * 2);
        }
      }
      for (let i = 0; i < 130; i++) {
        lg.strokeStyle = 'rgba(56,32,14,' + (0.03 + R2() * 0.07).toFixed(2) + ')';
        lg.lineWidth = 0.8 + R2() * 2;
        const cx = R2() * W, cy = R2() * H;
        lg.beginPath(); lg.moveTo(cx, cy); lg.lineTo(cx + (R2() - 0.5) * 40, cy + (R2() - 0.5) * 14); lg.stroke();
      }
      const lineMat = new T3.MeshBasicMaterial({ map: texFrom(lc, { aniso: 16 }), transparent: true, depthWrite: false, opacity: 0.96 });
      const lines = new T3.Mesh(new T3.PlaneGeometry(CW, CL), lineMat);
      lines.rotation.x = -PI / 2; lines.position.y = 0.0038; lines.renderOrder = 1; scene.add(lines);
    } catch (e) { console.warn('court: ' + e.message); }

    try {
      /* thinner, cleaner cords */
      const W = 2048, H = 224, c = cv(W, H), g = c.getContext('2d');
      g.clearRect(0, 0, W, H); g.lineCap = 'round';
      for (let xx = 0; xx <= W; xx += 21.3) {
        g.strokeStyle = 'rgba(232,230,222,.92)'; g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(xx, 0); g.lineTo(xx, H); g.stroke();
      }
      for (let yy = 0; yy <= H; yy += 21.3) {
        g.strokeStyle = 'rgba(232,230,222,.92)'; g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke();
      }
      g.fillStyle = '#f6f5f0'; g.fillRect(0, 0, W, 26); g.fillRect(0, H - 12, W, 12);
      const cords = texFrom(c, { aniso: 8 });
      if (net && net.material) { net.material.map = cords; net.material.needsUpdate = true; }
      if (net && net.customDepthMaterial) { net.customDepthMaterial.map = cords; net.customDepthMaterial.needsUpdate = true; }
    } catch (e) { console.warn('net cords: ' + e.message); }

    try {
      const steel = new T3.MeshStandardMaterial({ color: new T3.Color(0x9aa3ad), metalness: 0.85, roughness: 0.34, envMapIntensity: 0.9 });
      netGroup.traverse(function (o) {
        if (o.isMesh && o.geometry && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.height > 2) {
          o.material = steel; o.castShadow = true;
        }
      });
    } catch (e) { console.warn('posts: ' + e.message); }
  })();

  /* ================= v17.3: the apron outside the court, toned to match */
  (function apron() {
    try {
      const S = 512, c = cv(S, S), g = c.getContext('2d');
      const R = seeded(303);
      g.fillStyle = '#123a40'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = R() < 0.5 ? 'rgba(10,44,50,' + (0.05 + R() * 0.12).toFixed(2) + ')'
          : 'rgba(150,205,205,' + (0.03 + R() * 0.08).toFixed(2) + ')';
        g.fillRect(R() * S, R() * S, 1 + R() * 3, 1 + R() * 3);
      }
      for (let i = 0; i < 60; i++) {
        g.strokeStyle = 'rgba(8,36,42,' + (0.05 + R() * 0.09).toFixed(2) + ')';
        g.lineWidth = 1 + R() * 3;
        const x = R() * S, y = R() * S;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 90, y + (R() - 0.5) * 30); g.stroke();
      }
      const t = texFrom(c, { repeat: [5, 8], aniso: 8 });
      floorMat.map = t;
      if (floorMat.color) floorMat.color.setHex(0xffffff);
      floorMat.needsUpdate = true;
      try { ground.material.color.setHex(0x1d525c); ground.material.needsUpdate = true; } catch (e) { }
    } catch (e) { console.warn('apron: ' + e.message); }
  })();

  /* ================= v18: a full house - instanced spectators in every block */
  (function crowd() {
    try {
      const seatMeshes = [];
      scene.traverse(function (o) {
        if (o.isInstancedMesh && o.count > 60 && o.geometry && o.geometry.attributes && o.geometry.attributes.color) seatMeshes.push(o);
      });
      if (!seatMeshes.length) { console.warn('crowd: no seat meshes'); return; }
      let total = 0; seatMeshes.forEach(function (m) { total += m.count; });
      /* sprite sheet: four different spectators, drawn once */
      const SW = 128, SH = 192, cols = 4;
      const sc = cv(SW * cols, SH), sg = sc.getContext('2d');
      const R = seeded(4242);
      for (let v = 0; v < cols; v++) {
        const x = v * SW + SW / 2;
        const skin = ['#d9a882', '#c08a63', '#e8c3a0', '#9c6a4a'][v];
        const shirt = ['#c8ccd2', '#3c5f86', '#8e3b3b', '#2f6b5a'][v];
        sg.fillStyle = shirt;
        sg.beginPath(); sg.moveTo(x - 34, SH - 6); sg.quadraticCurveTo(x - 36, 96, x - 20, 84);
        sg.lineTo(x + 20, 84); sg.quadraticCurveTo(x + 36, 96, x + 34, SH - 6); sg.closePath(); sg.fill();
        sg.fillStyle = skin;
        sg.beginPath(); sg.arc(x, 64, 22, 0, 6.2832); sg.fill();
        sg.fillStyle = 'rgba(0,0,0,.35)';
        sg.beginPath(); sg.arc(x, 52, 23, Math.PI * 1.05, Math.PI * 1.95); sg.fill();
        sg.fillStyle = 'rgba(255,255,255,.10)';
        sg.fillRect(x - 34, SH - 40, 68, 6);
      }
      const sprite = texFrom(sc, { aniso: 4 });
      const geo = new T.PlaneGeometry(0.58, 0.62);
      geo.translate(0, 0.30, 0);
      const uT = { value: 0 };
      const mat = new T.MeshBasicMaterial({ map: sprite, transparent: true, alphaTest: 0.42, side: T.DoubleSide, toneMapped: false, depthWrite: true });
      mat.onBeforeCompile = function (sh) {
        sh.uniforms.uT = uT;
        sh.vertexShader = 'attribute float aPhase;uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed.y += sin(uT*1.7+aPhase)*0.014;transformed.x += sin(uT*0.9+aPhase*1.7)*0.008;');
      };
      const budget = 6000;
      const pick = [];
      const mtx = new T.Matrix4(), wm = new T.Matrix4(), pos = new T.Vector3(), quat = new T.Quaternion(), scl = new T.Vector3();
      const want = Math.min(1, budget / total);
      seatMeshes.forEach(function (m) {
        for (let i = 0; i < m.count; i++) {
          if (R() > want * 0.95) continue;
          m.getMatrixAt(i, mtx); wm.multiplyMatrices(m.matrixWorld, mtx); wm.decompose(pos, quat, scl);
          if (pos.y > 6.3 || pos.y < 0.4 || Math.abs(pos.x) > 42 || Math.abs(pos.z) > 42) continue;
          const reps = R() < 0.75 ? 3 : 2;
          for (let k = 0; k < reps; k++) {
            pick.push([pos.x + (R() - 0.5) * 0.34, pos.y + 0.28 + (R() - 0.5) * 0.06, pos.z + (R() - 0.5) * 0.34, quat.y, quat.w]);
          }
        }
      });
      const n = pick.length;
      if (!n) { console.warn('crowd: empty'); return; }
      const im = new T.InstancedMesh(geo, mat, n);
      const phase = new Float32Array(n), col = new T.Color();
      const d = new T.Object3D();
      for (let i = 0; i < n; i++) {
        const q = pick[i];
        d.position.set(q[0], q[1], q[2]);
        d.quaternion.set(0, q[3], 0, q[4]);
        d.rotateY(Math.PI);
        d.scale.setScalar(0.92 + R() * 0.2);
        d.updateMatrix(); im.setMatrixAt(i, d.matrix);
        phase[i] = R() * 6.2832;
        const pal = [[0.80, 0.80, 0.84], [0.34, 0.40, 0.52], [0.62, 0.26, 0.26], [0.26, 0.44, 0.40], [0.52, 0.48, 0.42], [0.88, 0.86, 0.80]];
        const cc = pal[(R() * pal.length) | 0];
        const kk = 1.0 + R() * 0.35;
        col.setRGB(cc[0] * kk, cc[1] * kk, cc[2] * kk);
        im.setColorAt(i, col);
      }
      geo.setAttribute('aPhase', new T.InstancedBufferAttribute(phase, 1));
      im.frustumCulled = false;
      im.layers.enable(1);
      scene.add(im);
      window.__crowdCount = n;
      const rf2 = window.renderFrame;
      let t0 = performance.now();
      window.renderFrame = function () {
        uT.value = (performance.now() - t0) / 1000;
        return rf2.apply(this, arguments);
      };
      console.log('crowd: ' + n + ' spectators in ' + seatMeshes.length + ' blocks');
    } catch (e) { console.warn('crowd: ' + e.message); }
  })();

  /* ====================================================== BALL FLIGHT */
  const squash = { v: 0 };
  let prevY = 0, prevVy = 0, wasDown = false;
  let sweatT = 0, trailT = 0;
  function ballPolish(dt) {
    /* faint air trail behind a hard-hit ball */
    trailT += dt;
    const spd = v.length();
    if (spd > 11 && trailT > 0.03) {
      trailT = 0;
      spawn(p.x, p.y, p.z, 1, { spread: 0.05, up: 0.02, size: 0.028, life: 0.28, out: 0.15, color: [0.95, 0.94, 0.9] });
    }
    /* sweat flicking off a player who is working hard */
    sweatT += dt;
    if (sweatT > 0.22) {
      sweatT = 0;
      for (const q of players) {
        if (!q.g || !(q.speed > 3.2 || q.pose === 'jump')) continue;
        spawn(q.g.position.x, 1.5 + Math.random() * 0.3, q.g.position.z, 2, { spread: 0.18, up: 0.6, size: 0.022, life: 0.5, out: 0.6, color: [1, 0.99, 0.96] });
      }
    }
    /* spin bleeds off in the air */
    if (spin) spin.multiplyScalar(Math.max(0, 1 - 0.42 * dt));
    /* landing: squash the ball and kick up dust once per bounce */
    const vy = v.y;
    if (p.y <= BR + 0.004 && vy > 0.4 && prevVy < -0.4) {
      squash.v = Math.min(0.16, Math.abs(prevVy) * 0.012);
      spawn(p.x, 0.02, p.z, 6, { spread: 0.4, up: 0.5, size: 0.05, life: 0.5, out: 1.1 });
    }
    prevVy = vy;
    squash.v *= Math.max(0, 1 - dt * 7);
    if (ball) ball.scale.set(1 + squash.v, 1 - squash.v, 1 + squash.v);
    /* contact shadow follows the ball's height */
    if (ballCore) {
      ballCore.position.set(p.x, 0.007, p.z);
      const k = Math.max(0, 1 - (p.y - BR) / 3.2);
      ballCore.scale.setScalar(0.55 + (1 - k) * 0.9);
      ballCore.material.opacity = 0.05 + 0.5 * k * k;
    }
  }

  /* ================================================= HDRI SKY + IBL */
  function applySky(url) {
    const loader = new T3.TextureLoader();
    loader.load(url, function (img) {
      img.encoding = T3.sRGBEncoding;
      /* sky dome: the sphere's own UVs run the other way round, so mirror u */
      const dome = img.clone();
      dome.needsUpdate = true;
      dome.wrapS = T3.RepeatWrapping;
      dome.repeat.set(-1, 1); dome.offset.set(1, 0);
      const domeMat = new T3.MeshBasicMaterial({ map: dome, side: T3.BackSide, depthWrite: false });
      if (sky) { sky.material = domeMat; }
      /* image based lighting: soft sky light plus real reflections everywhere */
      try {
        const pm = new T3.PMREMGenerator(ren);
        pm.compileEquirectangularShader && pm.compileEquirectangularShader();
        const env = pm.fromEquirectangular(img);
        scene.environment = env.texture;
        pm.dispose();
      } catch (e) { console.warn('env: ' + e.message); }
      /* move the sun to where the photo's sun is, so shadows agree with the sky */
      if (typeof SUN_DIR !== 'undefined') {
        SUN_DIR.set(0.553, 0.743, 0.377).normalize();
        if (sun) { sun.position.copy(SUN_DIR).multiplyScalar(22); sun.intensity = 3.1; }
        if (hemi) hemi.intensity = 0.24;
        if (typeof reflU !== 'undefined' && reflU.uSky) reflU.uSky.value.set(0.52, 0.66, 0.86);
      }
      if (typeof bakeSky === 'function') setTimeout(bakeSky, 60);
      /* the photo sky is a strong light source: keep it from washing the scene out */
      const seen = new Set();
      scene.traverse(function (o) {
        if (!o.isMesh) return;
        const m = o.material; if (!m) return;
        (Array.isArray(m) ? m : [m]).forEach(function (mm) {
          if (seen.has(mm) || mm.envMapIntensity === undefined) return;
          seen.add(mm);
          mm.envMapIntensity = 0.42;
          mm.needsUpdate = true;
        });
      });
      floorMat.envMapIntensity = 0.55;
      floorMat.needsUpdate = true;
      ballMat.envMapIntensity = 0.6;
      ballMat.needsUpdate = true;
      window.__skyLoaded = true;
    }, undefined, function (e) { console.warn('sky: ' + (e && e.message)); });
  }
  if (window.packReady) {
    window.packReady.then(function () {
      if (window.SKY_PACK && window.SKY_PACK.skyURL) applySky(window.SKY_PACK.skyURL);
    });
  }

  /* ================================================== CHARACTER SHEEN */
  function polishCharacters() {
    if (!window.players) return;
    for (const q of players) {
      const rig = q._charRig; if (!rig || !rig.model) continue;
      rig.model.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        const m = o.material;
        if (m.envMapIntensity !== undefined) m.envMapIntensity = 1.15;
        if (m.roughness !== undefined) m.roughness = Math.min(0.95, Math.max(0.42, m.roughness));
        /* skin: a little subsurface warmth and a softer sheen */
        if (m.emissive && m.color) {
          const cr = m.color.r, cg = m.color.g, cb = m.color.b;
          if (cr > 0.42 && cr > cg && cg > cb && cr - cb > 0.05) {
            m.emissive.copy(m.color).multiplyScalar(0.085);
            if (m.roughness !== undefined) m.roughness = Math.min(0.68, m.roughness);
          }
        }
        m.needsUpdate = true;
      });
    }
  }


  /* ============ performance preset (OFF by default, for weak phones)
     window.setSkyPerf('low') or localStorage 'sky.perf'='low' or URL #perf=low  */
  function applyPerf(level) {
    const low = level === 'low';
    window.SKY_PERF = low ? 'low' : 'normal';
    try {
      if (low) {
        if (sun && sun.shadow) {
          sun.shadow.mapSize.set(1024, 1024);
          if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        }
        PACTIVE = 220;
        try { prop.visible = false; } catch (e) { }
        try { if (typeof crowd !== 'undefined' && crowd) crowd.visible = false; } catch (e) { }
        try { if (typeof ghosts !== 'undefined' && ghosts) ghosts.forEach(function (h) { if (h && h.o) h.o.visible = false; }); } catch (e) { }
        try { scene.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && o.material && o.material.transparent && o.material.opacity !== undefined && o.renderOrder === 3) o.visible = false; }); } catch (e) { }
      } else {
        if (sun && sun.shadow) { sun.shadow.mapSize.set(2048, 2048); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
        PACTIVE = PMAX;
        try { prop.visible = true; } catch (e) { }
      }
    } catch (e) { console.warn('perf: ' + e.message); }
    return window.SKY_PERF;
  }
  window.setSkyPerf = applyPerf;
  try {
    const urlLow = /[#&]perf=low/.test(location.hash + location.search);
    const stored = localStorage.getItem('sky.perf');
    if (urlLow || stored === 'low') setTimeout(function () { applyPerf('low'); }, 1200);
  } catch (e) { }

  /* ============================ STADIUM DRESSING: LED boards, scoreboard, floodlights */
  const dress = { glow: [], led: null, boards: 0 };
  try {
    const D = new T3.Group(); D.name = 'skyDress'; scene.add(D);

    /* --- LED advertising boards: emissive strip with scrolling offset */
    const LW = 2048, LH = 128, lc = cv(LW, LH), lx = lc.getContext('2d');
    lx.fillStyle = '#07121c'; lx.fillRect(0, 0, LW, LH);
    const ADS = [
      ['SKYLINE SPIKE', '#0b2b3a', '#4fd8ff'],
      ['ACE ARENA', '#2a0d16', '#ff5d6c'],
      ['VOLLEY PRO', '#0c2418', '#63ff9d'],
      ['SERVE 21', '#251b05', '#ffcf5c'],
      ['BLOCK ZONE', '#131033', '#9d8bff'],
      ['SPIKE CITY', '#07222b', '#41e0d0']
    ];
    const seg = LW / ADS.length;
    ADS.forEach(function (a, i) {
      const x0 = i * seg;
      lx.fillStyle = a[1]; lx.fillRect(x0 + 4, 8, seg - 8, LH - 16);
      lx.strokeStyle = a[2]; lx.lineWidth = 3; lx.strokeRect(x0 + 10, 14, seg - 20, LH - 28);
      lx.fillStyle = a[2];
      lx.font = 'bold 62px sans-serif'; lx.textAlign = 'center'; lx.textBaseline = 'middle';
      lx.fillText(a[0], x0 + seg / 2, LH / 2 + 2);
    });
    const ledTex = texFrom(lc, { aniso: 4 });
    ledTex.wrapS = T3.RepeatWrapping; ledTex.wrapT = T3.ClampToEdgeWrapping;
    ledTex.repeat.set(2, 1);
    dress.led = ledTex;
    const ledMat = new T3.MeshBasicMaterial({ map: ledTex, toneMapped: false, color: 0xd8e6f0 });
    const frameMat = new T3.MeshLambertMaterial({ color: 0x141a20 });
    const BH = 1.0, BY = 0.58;
    function board(len, x, z, ry) {
      const f = new T3.Mesh(new T3.BoxGeometry(len, BH + 0.12, 0.16), frameMat);
      f.position.set(x, BY, z); f.rotation.y = ry; D.add(f);
      const p = new T3.Mesh(new T3.PlaneGeometry(len - 0.16, BH - 0.1), ledMat);
      p.position.set(x, BY, z); p.rotation.y = ry;
      p.translateZ(0.09);
      D.add(p); dress.boards++;
    }
    board(21.5, -7.35, 0, Math.PI / 2);
    board(21.5, 7.35, 0, -Math.PI / 2);
    board(15.2, 0, -11.6, 0);

    /* --- scoreboard face over the far stand's black panel */
    let sbPos = null;
    scene.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.parameters) return;
      const pa = o.geometry.parameters;
      if (Math.abs((pa.width || 0) - 4.2) < 0.05 && Math.abs((pa.height || 0) - 1.9) < 0.05) {
        const b = new T3.Box3().setFromObject(o); const ctr = new T3.Vector3(); b.getCenter(ctr);
        sbPos = ctr;
      }
    });
    if (sbPos) {
      const SW = 640, SH = 288, sc2 = cv(SW, SH), sx = sc2.getContext('2d');
      sx.fillStyle = '#04070a'; sx.fillRect(0, 0, SW, SH);
      sx.fillStyle = '#0a1a26'; sx.fillRect(8, 8, SW - 16, SH - 16);
      sx.fillStyle = '#63e8ff'; sx.font = 'bold 46px sans-serif'; sx.textAlign = 'center';
      sx.fillText('SKYLINE SPIKE', SW / 2, 62);
      sx.fillStyle = '#ffcf5c'; sx.font = 'bold 34px sans-serif';
      sx.fillText('TEAM A', 120, 130); sx.fillText('TEAM B', SW - 120, 130);
      sx.fillStyle = '#ffffff'; sx.font = 'bold 78px sans-serif';
      sx.fillText('0', 120, 205); sx.fillText('0', SW - 120, 205);
      sx.fillStyle = '#9fb4c2'; sx.font = 'bold 30px sans-serif';
      sx.fillText('SET 1', SW / 2, 150);
      sx.strokeStyle = '#1d3341'; sx.lineWidth = 3; sx.strokeRect(10, 10, SW - 20, SH - 20);
      const sbTex = texFrom(sc2, { aniso: 4 });
      const sbMat = new T3.MeshBasicMaterial({ map: sbTex, toneMapped: false });
      const face = new T3.Mesh(new T3.PlaneGeometry(4.0, 1.7), sbMat);
      face.position.set(sbPos.x, sbPos.y, sbPos.z + 0.14);
      D.add(face);
    }

    /* --- floodlight towers with glow cards */
    const glowCv = cv(128, 128), gx = glowCv.getContext('2d');
    const grd = gx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,246,214,0.95)');
    grd.addColorStop(0.35, 'rgba(255,232,170,0.42)');
    grd.addColorStop(1, 'rgba(255,220,140,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 128, 128);
    const glowTex = texFrom(glowCv, { aniso: 2 });
    const steel = new T3.MeshLambertMaterial({ color: 0x6e7780 });
    const lampMat = new T3.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false });
    const glowMat = new T3.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: T3.AdditiveBlending, opacity: 0.55, toneMapped: false });
    [[-17.5, -20.5], [17.5, -20.5], [-17.5, 21.5], [17.5, 21.5]].forEach(function (p) {
      const t = new T3.Group(); t.position.set(p[0], 0, p[1]); D.add(t);
      const mast = new T3.Mesh(new T3.BoxGeometry(0.42, 10.4, 0.42), steel); mast.position.y = 5.2; t.add(mast);
      for (let i = 1; i <= 4; i++) {
        const br = new T3.Mesh(new T3.BoxGeometry(1.5, 0.1, 0.1), steel);
        br.position.y = i * 2.0; br.rotation.z = (i % 2 ? 1 : -1) * 0.5; t.add(br);
      }
      const head = new T3.Mesh(new T3.BoxGeometry(3.4, 1.7, 0.35), new T3.MeshLambertMaterial({ color: 0x2a3037 }));
      head.position.set(0, 10.7, 0.1); t.add(head);
      for (let r = 0; r < 2; r++) for (let cI = 0; cI < 4; cI++) {
        const lamp = new T3.Mesh(new T3.PlaneGeometry(0.62, 0.55), lampMat);
        lamp.position.set(-1.2 + cI * 0.8, 10.35 + r * 0.68, 0.3); t.add(lamp);
      }
      const gl = new T3.Mesh(new T3.PlaneGeometry(7.5, 5.4), glowMat.clone());
      gl.position.set(0, 10.6, 0.42); t.add(gl); dress.glow.push(gl);
      const halo = new T3.Mesh(new T3.PlaneGeometry(2.2, 2.2), glowMat.clone());
      halo.position.set(0, 10.6, 0.36); halo.material.opacity = 0.9; t.add(halo);
    });
  } catch (e) { console.warn('dress: ' + e.message); }

  /* ===================== PBR MATERIALS + ANISOTROPIC FILTERING */
  try {
    const near = function (c, hex, tol) {
      const r = (hex >> 16 & 255) / 255, g2 = (hex >> 8 & 255) / 255, b = (hex & 255) / 255;
      return Math.abs(c.r - r) < tol && Math.abs(c.g - g2) < tol && Math.abs(c.b - b) < tol;
    };
    /* a soft procedural concrete normal map, reused by every matte surface */
    const NC = cv(256, 256), nx2 = NC.getContext('2d');
    const nimg = nx2.createImageData(256, 256);
    const hgt = new Float32Array(256 * 256);
    for (let i = 0; i < hgt.length; i++) hgt[i] = Math.random() * 0.55 + Math.sin(i * 0.07) * 0.22;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const h = function (xx, yy) { return hgt[((yy + 256) % 256) * 256 + ((xx + 256) % 256)]; };
      const dx = (h(x + 1, y) - h(x - 1, y)) * 1.6, dy = (h(x, y + 1) - h(x, y - 1)) * 1.6;
      const l = Math.sqrt(dx * dx + dy * dy + 1), o = (y * 256 + x) * 4;
      nimg.data[o] = (-dx / l * 0.5 + 0.5) * 255;
      nimg.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255;
      nimg.data[o + 2] = (1 / l * 0.5 + 0.5) * 255;
      nimg.data[o + 3] = 255;
    }
    nx2.putImageData(nimg, 0, 0);
    const concN = texFrom(NC, { srgb: false, aniso: 8, repeat: [3, 3] });

    const seen = new Map();
    const skipNames = { skyDress: 1, skyStruct: 1 };
    let upgraded = 0;
    scene.traverse(function (o) {
      if (!o.isMesh || o.isSkinnedMesh) return;
      let p = o.parent, skip = false;
      while (p) { if (skipNames[p.name]) { skip = true; break; } p = p.parent; }
      if (skip) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!m || !m.isMeshLambertMaterial || !m.color) continue;
        if (seen.has(m)) { if (Array.isArray(o.material)) o.material[i] = seen.get(m); else o.material = seen.get(m); continue; }
        let rough = 0.82, metal = 0.04, useN = false;
        if (near(m.color, 0x1f5fb0, 0.06) || near(m.color, 0xe0a21c, 0.06)) { rough = 0.46; metal = 0.10; }        /* plastic seats */
        else if (near(m.color, 0x6b737d, 0.05)) { rough = 0.94; metal = 0.02; useN = true; }                        /* concrete steps */
        else if (near(m.color, 0xd5d9de, 0.04)) { rough = 0.58; metal = 0.20; }                                     /* painted steel */
        else if (near(m.color, 0xc9ced4, 0.04)) { rough = 0.46; metal = 0.40; }                                     /* roof panels */
        else if (near(m.color, 0x171b21, 0.03)) { rough = 0.62; metal = 0.28; }                                     /* dark trim */
        const nm = new T3.MeshStandardMaterial({
          color: m.color.clone(), roughness: rough, metalness: metal,
          envMapIntensity: metal > 0.3 ? 0.95 : 0.5
        });
        if (useN) { nm.normalMap = concN; nm.normalScale = new T3.Vector2(0.55, 0.55); }
        if (m.emissive) { nm.emissive = m.emissive.clone(); nm.emissiveIntensity = m.emissiveIntensity || 1; }
        seen.set(m, nm); upgraded++;
        if (Array.isArray(o.material)) o.material[i] = nm; else o.material = nm;
      }
    });
    window.__pbrUpgraded = upgraded;

    /* anisotropic filtering on every texture we own */
    const maxA = Math.min(16, ren.capabilities.getMaxAnisotropy ? ren.capabilities.getMaxAnisotropy() : 8);
    const seenTex = new Set();
    scene.traverse(function (o) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < list.length; i++) {
        const m = list[i]; if (!m) continue;
        ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach(function (k) {
          const t = m[k];
          if (t && t.isTexture && !seenTex.has(t)) { seenTex.add(t); t.anisotropy = maxA; t.needsUpdate = true; }
        });
      }
    });
    window.__anisoMax = maxA;
  } catch (e) { console.warn('pbr: ' + e.message); }
  /* keep the canvas filling the viewport even when the engine lowers its internal resolution */
  try {
    const st = document.createElement('style');
    st.textContent = 'canvas{width:100vw!important;height:100vh!important;display:block!important}';
    document.head.appendChild(st);
  } catch (e) { }

  /* ============ POST PIPELINE: SSAO, bloom, DOF, motion blur, SSR, fog, ACES */
  const POST = {
    on: true, ao: 1.0, bloom: 0.20, dof: 0.16, mb: 1.0, fog: 0.45, ssr: 0.18,
    exposure: 0.92, focus: 7.5, q: 2
  };
  window.SKY_POST = POST;
  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const DEPTH_FN = [
    'uniform sampler2D tDepth; uniform mat4 uProjInv;',
    'vec3 viewPos(vec2 uv){',
    '  float d = texture2D(tDepth, uv).x;',
    '  vec4 c = vec4(uv*2.0-1.0, d*2.0-1.0, 1.0);',
    '  vec4 v = uProjInv * c;',
    '  return v.xyz / v.w;',
    '}'
  ].join('\n');

  function aoFrag(samples) {
    const body = [];
    body.push('precision highp float; varying vec2 vUv;');
    body.push(DEPTH_FN);
    body.push('uniform mat4 uProj; uniform vec2 uTexel; uniform float uRadius, uBias, uStr;');
    body.push('float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }');
    body.push('void main(){');
    body.push('  vec3 P = viewPos(vUv);');
    body.push('  vec3 dx = viewPos(vUv + vec2(uTexel.x*2.0, 0.0)) - P;');
    body.push('  vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y*2.0)) - P;');
    body.push('  vec3 N = normalize(cross(dx, dy));');
    body.push('  if (N.z < 0.0) N = -N;');
    body.push('  vec3 T = normalize(vec3(N.y, -N.x, 0.0) + vec3(0.0001));');
    body.push('  vec3 B = cross(N, T);');
    body.push('  float ang = hash(vUv * 512.0) * 6.2831;');
    body.push('  float occ = 0.0;');
    body.push('  for (int i = 0; i < ' + samples + '; i++) {');
    body.push('    float fi = float(i);');
    body.push('    float a = ang + fi * 2.39996;');
    body.push('    float r = (0.35 + 0.65 * fract(fi * 0.618 + 0.17)) * uRadius;');
    body.push('    vec3 sp = P + (T * cos(a) + B * sin(a)) * r + N * (r * 0.55);');
    body.push('    vec4 cp = uProj * vec4(sp, 1.0);');
    body.push('    if (cp.w <= 0.0) continue;');
    body.push('    vec2 uv = cp.xy / cp.w * 0.5 + 0.5;');
    body.push('    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;');
    body.push('    float sz = viewPos(uv).z;');
    body.push('    float diff = sz - sp.z;');
    body.push('    occ += step(uBias, diff) * clamp(1.0 - diff / (uRadius * 2.5), 0.0, 1.0);');
    body.push('  }');
    body.push('  float ao = 1.0 - (occ / ' + samples + '.0) * uStr;');
    body.push('  gl_FragColor = vec4(vec3(clamp(ao, 0.0, 1.0)), 1.0);');
    body.push('}');
    return body.join('\n');
  }

  const BLUR_FRAG = [
    'precision highp float; varying vec2 vUv;',
    'uniform sampler2D tMap; uniform vec2 uDir;',
    'void main(){',
    '  vec3 s = texture2D(tMap, vUv).rgb * 0.227027;',
    '  s += texture2D(tMap, vUv + uDir * 1.3846).rgb * 0.316216;',
    '  s += texture2D(tMap, vUv - uDir * 1.3846).rgb * 0.316216;',
    '  s += texture2D(tMap, vUv + uDir * 3.2308).rgb * 0.070270;',
    '  s += texture2D(tMap, vUv - uDir * 3.2308).rgb * 0.070270;',
    '  gl_FragColor = vec4(s, 1.0);',
    '}'
  ].join('\n');

  const BRIGHT_FRAG = [
    'precision highp float; varying vec2 vUv;',
    'uniform sampler2D tColor; uniform float uThreshold;',
    'void main(){',
    '  vec3 c = texture2D(tColor, vUv).rgb;',
    '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
    '  float k = max(0.0, l - uThreshold) / max(l, 0.0001);',
    '  gl_FragColor = vec4(c * k, 1.0);',
    '}'
  ].join('\n');

  const DOWN_FRAG = [
    'precision highp float; varying vec2 vUv;',
    'uniform sampler2D tColor; uniform vec2 uTexel;',
    'void main(){',
    '  vec3 s = texture2D(tColor, vUv + vec2(-uTexel.x, -uTexel.y)).rgb;',
    '  s += texture2D(tColor, vUv + vec2(uTexel.x, -uTexel.y)).rgb;',
    '  s += texture2D(tColor, vUv + vec2(-uTexel.x, uTexel.y)).rgb;',
    '  s += texture2D(tColor, vUv + vec2(uTexel.x, uTexel.y)).rgb;',
    '  gl_FragColor = vec4(s * 0.25, 1.0);',
    '}'
  ].join('\n');

  const COMP_FRAG = [
    'precision highp float; varying vec2 vUv;',
    DEPTH_FN,
    'uniform sampler2D tColor, tAO, tBloom, tDof;',
    'uniform mat4 uProj, uViewInv;',
    'uniform vec2 uTexel;',
    'uniform float uNear, uFar, uExposure, uAOStr, uBloomStr, uDofStr, uFocus, uMB, uFogStr, uSSRStr, uVig, uFogDensity;',
    'uniform vec3 uSunDir, uFogColor, uSunColor, uCamPos;',
    'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',
    'vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, vec3(0.0)), vec3(1.0/2.4))-0.055, step(0.0031308, c)); }',
    'vec3 ssrRay(vec3 P, vec3 R){',
    '  vec3 pos = P + R * 0.22;',
    '  float stp = 0.30;',
    '  for (int i = 0; i < 9; i++) {',
    '    pos += R * stp; stp *= 1.38;',
    '    vec4 cp = uProj * vec4(pos, 1.0);',
    '    if (cp.w <= 0.0) break;',
    '    vec2 uv = cp.xy / cp.w * 0.5 + 0.5;',
    '    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;',
    '    float sz = viewPos(uv).z;',
    '    if (sz > pos.z + 0.05) {',
    '      float fade = 1.0 - float(i) / 9.0;',
    '      return texture2D(tColor, uv).rgb * fade;',
    '    }',
    '  }',
    '  return vec3(0.0);',
    '}',
    'void main(){',
    '  vec3 P = viewPos(vUv);',
    '  float dist = -P.z;',
    '  vec3 col = texture2D(tColor, vUv).rgb;',
    '  vec3 dx = viewPos(vUv + vec2(uTexel.x * 2.0, 0.0)) - P;',
    '  vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y * 2.0)) - P;',
    '  vec3 N = normalize(cross(dx, dy));',
    '  if (N.y < 0.0) N = -N;',
    '  if (uSSRStr > 0.001 && N.y > 0.55 && dist < 34.0) {',
    '    vec3 V = normalize(-P);',
    '    float fres = pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 4.0);',
    '    vec3 R = reflect(-V, N);',
    '    col += ssrRay(P, R) * uSSRStr * clamp(fres * 1.7, 0.0, 1.0) * 0.5;',
    '  }',
    '  float ao = texture2D(tAO, vUv).r;',
    '  col *= mix(1.0, ao, uAOStr);',
    '  col += texture2D(tBloom, vUv).rgb * uBloomStr;',
    '  if (uDofStr > 0.001) {',
    '    float coc = smoothstep(uFocus * 1.5, uFocus * 5.0, dist);',
    '    col = mix(col, texture2D(tDof, vUv).rgb, coc * uDofStr);',
    '  }',
    '  if (uMB > 0.0005) {',
    '    vec2 d = (vUv - 0.5) * uMB;',
    '    vec3 a = col;',
    '    a += texture2D(tColor, vUv - d * 0.4).rgb;',
    '    a += texture2D(tColor, vUv - d * 0.75).rgb;',
    '    a += texture2D(tColor, vUv - d * 1.1).rgb;',
    '    col = a * 0.25;',
    '  }',
    '  if (uFogStr > 0.001) {',
    '    vec3 wp = (uViewInv * vec4(P, 1.0)).xyz;',
    '    float dens = uFogDensity * exp(-max(0.0, wp.y) * 0.10);',
    '    float f = 1.0 - exp(-dist * dens);',
    '    vec3 vd = normalize(wp - uCamPos);',
    '    float sun = pow(max(dot(vd, uSunDir), 0.0), 6.0);',
    '    vec3 fc = uFogColor + uSunColor * sun * 0.55;',
    '    col = mix(col, fc, clamp(f, 0.0, 0.34) * uFogStr);',
    '  }',
    '  col *= uExposure;',
    '  col = aces(col);',
    '  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(vec3(lum), col, 1.08);',
    '  col = clamp(col, 0.0, 1.0);',
    '  float v = length((vUv - 0.5) * vec2(1.06, 1.0)) * 1.42;',
    '  col *= 1.0 - smoothstep(0.34, 1.02, v) * uVig;',
    '  gl_FragColor = vec4(toSRGB(col), 1.0);',
    '}'
  ].join('\n');

  const post = { ready: false, pending: false, w: 0, h: 0, internal: false };
  let rtScene = null, rtAO = null, rtAO2 = null, rtBright = null, rtBloomA = null, rtBloomB = null, rtDofA = null, rtDofB = null;
  let aoMat = null, blurMat = null, brightMat = null, downMat = null, compMat = null;
  const quadScene = new T3.Scene();
  const quadCam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadMesh = new T3.Mesh(new T3.PlaneGeometry(2, 2), new T3.MeshBasicMaterial());
  quadMesh.frustumCulled = false; quadScene.add(quadMesh);

  function rtType() {
    try {
      if (ren.capabilities.isWebGL2 || ren.extensions.get('OES_texture_half_float')) return T3.HalfFloatType;
    } catch (e) { }
    return T3.UnsignedByteType;
  }
  function mkRT(w, h, depth) {
    const o = { minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, format: T3.RGBAFormat, type: rtType(), depthBuffer: !!depth, stencilBuffer: false };
    if (depth) o.samples = 4;
    const rt = new T3.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), o);
    rt.texture.generateMipmaps = false;
    if (depth) {
      const dt = new T3.DepthTexture(Math.max(2, w | 0), Math.max(2, h | 0));
      dt.type = T3.UnsignedIntType;
      rt.depthTexture = dt;
    }
    return rt;
  }
  function pass(frag, uniforms) {
    return new T3.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: uniforms, depthTest: false, depthWrite: false });
  }
  function draw(mat, target, w, h) {
    quadMesh.material = mat;
    post.internal = true;
    const scissorWas = ren.getScissorTest ? ren.getScissorTest() : false;
    if (scissorWas) ren.setScissorTest(false);
    ren.setRenderTarget(target || null);
    if (target) ren.setViewport(0, 0, w, h);
    else ren.setViewport(0, 0, post.w, post.h);
    ren.render(quadScene, quadCam);
    if (scissorWas) ren.setScissorTest(true);
    post.internal = false;
  }

  function buildPost(w, h) {
    post.w = w; post.h = h;
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    const qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
    [rtScene, rtAO, rtAO2, rtBright, rtBloomA, rtBloomB, rtDofA, rtDofB].forEach(function (r) { if (r) r.dispose(); });
    rtScene = mkRT(w, h, true);
    rtAO = mkRT(qw, qh, false); rtAO2 = mkRT(qw, qh, false);
    rtBright = mkRT(qw, qh, false); rtBloomA = mkRT(qw, qh, false); rtBloomB = mkRT(qw, qh, false);
    rtDofA = mkRT(qw, qh, false); rtDofB = mkRT(qw, qh, false);

    aoMat = pass(aoFrag(POST.q > 1 ? 8 : 4), {
      tDepth: { value: rtScene.depthTexture }, uProjInv: { value: new T3.Matrix4() }, uProj: { value: new T3.Matrix4() },
      uTexel: { value: new T3.Vector2(1 / qw, 1 / qh) }, uRadius: { value: 0.62 }, uBias: { value: 0.035 }, uStr: { value: 0.85 }
    });
    blurMat = pass(BLUR_FRAG, { tMap: { value: null }, uDir: { value: new T3.Vector2() } });
    brightMat = pass(BRIGHT_FRAG, { tColor: { value: rtScene.texture }, uThreshold: { value: 3.0 } });
    downMat = pass(DOWN_FRAG, { tColor: { value: rtScene.texture }, uTexel: { value: new T3.Vector2(1 / w, 1 / h) } });
    compMat = pass(COMP_FRAG, {
      tColor: { value: rtScene.texture }, tDepth: { value: rtScene.depthTexture },
      tAO: { value: rtAO.texture }, tBloom: { value: rtBloomB.texture }, tDof: { value: rtDofA.texture },
      uProjInv: { value: new T3.Matrix4() }, uProj: { value: new T3.Matrix4() }, uViewInv: { value: new T3.Matrix4() },
      uTexel: { value: new T3.Vector2(1 / w, 1 / h) },
      uNear: { value: 0.2 }, uFar: { value: 90 }, uExposure: { value: POST.exposure },
      uAOStr: { value: POST.ao }, uBloomStr: { value: POST.bloom }, uDofStr: { value: POST.dof },
      uFocus: { value: POST.focus }, uMB: { value: 0 }, uFogStr: { value: POST.fog }, uSSRStr: { value: POST.ssr },
      uVig: { value: 0.55 }, uFogDensity: { value: 0.0025 },
      uSunDir: { value: new T3.Vector3(0.6, 0.5, 0.05).normalize() },
      uFogColor: { value: new T3.Color(0x9fb6c9) },
      uSunColor: { value: new T3.Color(0xffe0b0) },
      uCamPos: { value: new T3.Vector3() }
    });
    post.ready = true;
    window.__postReady = true;
  }

  /* render the world into our own target instead of straight to the canvas */
  const origRender = ren.render.bind(ren);
  ren.render = function (sc, camera, target) {
    if (post.ready && POST.on && !post.internal && sc === scene && camera === cam) {
      post.internal = true;
      ren.setRenderTarget(rtScene);
      ren.setViewport(0, 0, post.w, post.h);
      origRender(sc, camera);
      ren.setRenderTarget(null);
      post.internal = false;
      post.pending = true;
      return;
    }
    return origRender(sc, camera, target);
  };

  ren.toneMapping = T3.NoToneMapping;
  let mbSm = 0;
  function runPost(dt) {
    if (!post.ready) return;
    const sz = ren.getDrawingBufferSize(new T3.Vector2());
    if ((sz.x | 0) !== post.w || (sz.y | 0) !== post.h) buildPost(sz.x | 0, sz.y | 0);
    const U = compMat.uniforms;
    aoMat.uniforms.uProjInv.value.copy(cam.projectionMatrixInverse);
    aoMat.uniforms.uProj.value.copy(cam.projectionMatrix);
    U.uProjInv.value.copy(cam.projectionMatrixInverse);
    U.uProj.value.copy(cam.projectionMatrix);
    U.uViewInv.value.copy(cam.matrixWorld);
    U.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    U.uNear.value = cam.near; U.uFar.value = cam.far;
    U.uExposure.value = POST.exposure;
    U.uAOStr.value = POST.ao; U.uBloomStr.value = POST.bloom;
    U.uDofStr.value = POST.dof; U.uFogStr.value = POST.fog; U.uSSRStr.value = POST.ssr;
    U.uFocus.value = POST.focus;

    /* motion blur only while the camera actually moves */
    const camSpeed = window.__camSpeed || 0;
    const over = Math.max(0, camSpeed - 0.55);
    const targetMB = Math.min(0.014, over * 0.030) * POST.mb;
    mbSm += (targetMB - mbSm) * 0.25;
    U.uMB.value = mbSm;

    draw(aoMat, rtAO, post.w >> 2, post.h >> 2);
    blurMat.uniforms.tMap.value = rtAO.texture;
    blurMat.uniforms.uDir.value.set(1 / (post.w >> 2), 0);
    draw(blurMat, rtAO2, post.w >> 2, post.h >> 2);
    blurMat.uniforms.tMap.value = rtAO2.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / (post.h >> 2));
    draw(blurMat, rtAO, post.w >> 2, post.h >> 2);

    draw(brightMat, rtBright, post.w >> 2, post.h >> 2);
    blurMat.uniforms.tMap.value = rtBright.texture;
    blurMat.uniforms.uDir.value.set(1 / (post.w >> 2), 0);
    draw(blurMat, rtBloomA, post.w >> 2, post.h >> 2);
    blurMat.uniforms.tMap.value = rtBloomA.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / (post.h >> 2));
    draw(blurMat, rtBloomB, post.w >> 2, post.h >> 2);

    draw(downMat, rtDofA, post.w >> 2, post.h >> 2);
    blurMat.uniforms.tMap.value = rtDofA.texture;
    blurMat.uniforms.uDir.value.set(1.6 / (post.w >> 2), 0);
    draw(blurMat, rtDofB, post.w >> 2, post.h >> 2);
    blurMat.uniforms.tMap.value = rtDofB.texture;
    blurMat.uniforms.uDir.value.set(0, 1.6 / (post.h >> 2));
    draw(blurMat, rtDofA, post.w >> 2, post.h >> 2);

    draw(compMat, null, 0, 0);
    ren.setRenderTarget(null);
  }
  buildPost(ren.getDrawingBufferSize(new T3.Vector2()).x | 0 || 2, ren.getDrawingBufferSize(new T3.Vector2()).y | 0 || 2);

  /* low preset lightens the post chain (AO / bloom / DOF / SSR stay on, just cheaper) */
  const _sp = window.setSkyPerf;
  window.setSkyPerf = function (m) {
    const r = _sp ? _sp.apply(this, arguments) : null;
    try {
      const low = String(m).toLowerCase() === 'low';
      POST.ao = low ? 0.55 : 1.0;
      POST.bloom = low ? 0.12 : 0.20;
      POST.dof = low ? 0.08 : 0.16;
      POST.ssr = low ? 0.08 : 0.18;
      POST.fog = low ? 0.30 : 0.45;
      POST.q = low ? 1 : 2;
      if (post.ready) buildPost(post.w, post.h);
    } catch (e) { }
    return r;
  };

  /* camera speed drives the motion-blur strength */
  let lastCamPos = new T3.Vector3(), lastCamQ = new T3.Quaternion();
  function camSpeedTick(dt) {
    try {
      if (!dt || dt <= 0) return;
      const p = new T3.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const q = cam.matrixWorld.clone();
      const dp = p.distanceTo(lastCamPos) / dt;
      const ang = 2 * Math.acos(Math.min(1, Math.abs(cam.quaternion.dot(lastCamQ))));
      lastCamPos.copy(p); lastCamQ.copy(cam.quaternion);
      window.__camSpeed = dp * 0.35 + ang * 6.0;
    } catch (e) { }
  }
  /* animate the LED strip, and push the floodlight glow in night mode */
  let ledT = 0, modeT = 0;
  function dressTick(dt) {
    try {
      ledT += dt;
      if (dress.led) dress.led.offset.x = (ledT * 0.045) % 1;
      modeT += dt;
      if (modeT > 0.5) {
        modeT = 0;
        let m = 'DAY';
        try { m = localStorage.getItem('lbLight') || 'DAY'; } catch (e) { }
        const night = m === 'NIGHT' ? 1 : (m === 'SUNSET' ? 0.55 : 0.3);
        for (let i = 0; i < dress.glow.length; i++) {
          const g2 = dress.glow[i];
          if (g2.material) g2.material.opacity = 0.22 + night * 0.72;
        }
      }
    } catch (e) { }
  }

  /* draw the post quad after the game's own render each frame */
  const rfPost = window.renderFrame;
  window.renderFrame = function () {
    let dt2 = 0;
    try {
      dt2 = Math.min(0.05, (performance.now() - (window.__dressLast || performance.now())) / 1000);
      window.__dressLast = performance.now();
      dressTick(dt2);
      camSpeedTick(dt2);
    } catch (e) { }
    const out = rfPost.apply(this, arguments);
    try { if (post.pending) { post.pending = false; runPost(dt2); } } catch (e) { }
    return out;
  };

  /* first pass a moment after the characters are attached */
  setTimeout(polishCharacters, 2500);
  window.__aaaReady = true;
})();
