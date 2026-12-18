/* =====================================================================
   imaging.js — sample components, defect drawing, augmentation, ZIP
   ===================================================================== */
const IA = window.IA = window.IA || {};

IA.W = 640; IA.H = 420;
IA.CLASSES = ['crack', 'corrosion', 'dent', 'scratch'];
IA.COLORS = { crack: '#f43f5e', corrosion: '#fb923c', dent: '#a78bfa', scratch: '#22d3ee' };

/* ---------- helpers ---------- */
IA.rng = function (a) {            // seeded random (mulberry32)
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
};
IA.canvas = function (w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
IA.between = (r, a, b) => a + (b - a) * r();
IA.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
IA.gauss = r => (r() + r() + r() + r() - 2) * 1.2;   // ~N(0,1)

IA.addNoise = function (canvas, amount, r) {
  const g = canvas.getContext('2d'), id = g.getImageData(0, 0, canvas.width, canvas.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = IA.gauss(r) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(id, 0, 0);
};

IA.brushed = function (g, w, h, r, alpha) {   // brushed-metal streaks
  for (let i = 0; i < 900; i++) {
    const y = r() * h, x = r() * w, len = 40 + r() * 200;
    g.strokeStyle = r() > .5 ? `rgba(255,255,255,${alpha * r()})` : `rgba(0,0,0,${alpha * r()})`;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (r() - .5) * 1.2); g.stroke();
  }
};

IA.rivet = function (g, x, y, rad) {
  const gr = g.createRadialGradient(x - rad * .3, y - rad * .3, 0, x, y, rad * 1.2);
  gr.addColorStop(0, '#eef2f6'); gr.addColorStop(.6, '#8d97a4'); gr.addColorStop(1, '#4c5663');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke();
};

/* ---------- sample components ---------- */
IA.sample = function (type, seed) {
  const W = IA.W, H = IA.H, r = IA.rng(seed || 11);
  const c = IA.canvas(W, H), g = c.getContext('2d');

  if (type === 'blade') {                                   // turbine blade surface close-up
    const body = g.createLinearGradient(0, 0, W, H);
    body.addColorStop(0, '#3f4a59'); body.addColorStop(.3, '#9aa6b5'); body.addColorStop(.5, '#d3dae3');
    body.addColorStop(.72, '#7a8696'); body.addColorStop(1, '#394352');
    g.fillStyle = body; g.fillRect(0, 0, W, H);
    IA.brushed(g, W, H, r, .10);
    // cooling-hole row following the leading edge
    for (let i = 0; i < 14; i++) {
      const t = i / 13, x = 30 + t * (W - 60), y = 70 + Math.sin(t * 3.1) * 28 + t * 120;
      g.fillStyle = '#0c1118'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1; g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2;           // trailing-edge shoulder
    g.beginPath(); g.moveTo(0, H * .86); g.bezierCurveTo(W * .3, H * .8, W * .65, H * .93, W, H * .84); g.stroke();
  } else if (type === 'strut') {                            // landing-gear strut close-up
    const body = g.createLinearGradient(0, 0, W, 0);
    [[0, '#4b5663'], [.14, '#9aa6b4'], [.3, '#eef2f6'], [.45, '#aab5c2'], [.62, '#d9e0e8'], [.8, '#8995a3'], [1, '#434e5b']]
      .forEach(([o, c]) => body.addColorStop(o, c));
    g.fillStyle = body; g.fillRect(0, 0, W, H);
    g.save(); g.translate(W, 0); g.rotate(Math.PI / 2); IA.brushed(g, H, W, r, .10); g.restore();
    for (const y of [92, 316]) {                                         // seal collars
      const cg = g.createLinearGradient(0, y, 0, y + 30);
      cg.addColorStop(0, '#2b3440'); cg.addColorStop(.5, '#6c7886'); cg.addColorStop(1, '#232b35');
      g.fillStyle = cg; g.fillRect(0, y, W, 30);
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, y, W, 2);
      for (let x = 40; x < W; x += 80) IA.rivet(g, x, y + 15, 6);
    }
  } else {                                                  // fuselage skin panel
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#b6c0cb'); bg.addColorStop(.5, '#9ca7b4'); bg.addColorStop(1, '#8590a0');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    IA.brushed(g, W, H, r, .12);
    const seamsX = [W * .33, W * .67], seamsY = [H * .5];
    g.lineWidth = 2;
    for (const x of seamsX) {
      g.strokeStyle = 'rgba(30,38,48,.7)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(x + 2, 0); g.lineTo(x + 2, H); g.stroke();
      for (let y = 16; y < H; y += 30) { IA.rivet(g, x - 12, y, 4.2); IA.rivet(g, x + 14, y, 4.2); }
    }
    for (const y of seamsY) {
      g.strokeStyle = 'rgba(30,38,48,.7)'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(0, y + 2); g.lineTo(W, y + 2); g.stroke();
      for (let x = 14; x < W; x += 30) { IA.rivet(g, x, y - 12, 4.2); IA.rivet(g, x, y + 14, 4.2); }
    }
    g.fillStyle = '#0ea5c6'; g.fillRect(0, H - 34, W, 6);      // livery stripe
    g.fillStyle = '#f59e0b'; g.fillRect(0, H - 24, W, 3);
  }
  IA.addNoise(c, 5, r);
  return c;
};

/* ---------- defect drawing (returns bounding box) ---------- */
IA.drawDefect = function (g, type, x, y, size, r) {
  let minX = x, minY = y, maxX = x, maxY = y;
  const grow = (px, py) => { minX = Math.min(minX, px); minY = Math.min(minY, py); maxX = Math.max(maxX, px); maxY = Math.max(maxY, py); };

  if (type === 'crack') {
    const pts = [[x, y]]; let a = r() * Math.PI * 2, px = x, py = y;
    const steps = 14 + Math.floor(r() * 10), step = size / steps;
    for (let i = 0; i < steps; i++) {
      a += (r() - .5) * 1.1; px += Math.cos(a) * step; py += Math.sin(a) * step; pts.push([px, py]); grow(px, py);
    }
    const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3.2; path(); g.stroke();   // lip highlight
    g.strokeStyle = '#0c0c0e'; g.lineWidth = 1.8; path(); g.stroke();                 // dark core
    if (r() > .35) {                                                                    // branch
      const bi = 3 + Math.floor(r() * (pts.length - 6)); let bx = pts[bi][0], by = pts[bi][1], ba = a + (r() - .5) * 2.4;
      g.beginPath(); g.moveTo(bx, by);
      for (let i = 0; i < 5; i++) { ba += (r() - .5) * 1; bx += Math.cos(ba) * step; by += Math.sin(ba) * step; g.lineTo(bx, by); grow(bx, by); }
      g.strokeStyle = '#0c0c0e'; g.lineWidth = 1.1; g.stroke();
    }
  } else if (type === 'corrosion') {
    const n = 26 + Math.floor(r() * 24);
    for (let i = 0; i < n; i++) {
      const ang = r() * 7, d = Math.sqrt(r()) * size * .5;
      const bx = x + Math.cos(ang) * d, by = y + Math.sin(ang) * d, rad = 3 + r() * size * .12;
      const gr = g.createRadialGradient(bx, by, 0, bx, by, rad);
      const hue = r() > .5 ? '120,60,22' : '170,85,30';
      gr.addColorStop(0, `rgba(${hue},${.45 + r() * .3})`); gr.addColorStop(1, `rgba(${hue},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(bx, by, rad, 0, 7); g.fill();
      grow(bx - rad, by - rad); grow(bx + rad, by + rad);
    }
    for (let i = 0; i < 18; i++) {                                    // pits
      const ang = r() * 7, d = Math.sqrt(r()) * size * .4;
      g.fillStyle = 'rgba(40,20,10,.75)'; g.beginPath(); g.arc(x + Math.cos(ang) * d, y + Math.sin(ang) * d, .8 + r() * 1.6, 0, 7); g.fill();
    }
  } else if (type === 'dent') {
    const rx = size * .42, ry = size * .32, rot = r() * Math.PI;
    g.save(); g.translate(x, y); g.rotate(rot);
    const gr = g.createLinearGradient(-rx, -ry, rx, ry);
    gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(.5, 'rgba(120,120,120,.05)'); gr.addColorStop(1, 'rgba(255,255,255,.55)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1.5; g.stroke();
    g.restore();
    const m = Math.max(rx, ry); grow(x - m, y - m); grow(x + m, y + m);
  } else {                                                          // scratch
    const a = r() * Math.PI * 2, len = size * 1.1, bend = (r() - .5) * len * .35;
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    const mx = (x + ex) / 2 - Math.sin(a) * bend, my = (y + ey) / 2 + Math.cos(a) * bend;
    const path = () => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, ex, ey); };
    g.strokeStyle = 'rgba(40,46,56,.6)'; g.lineWidth = 2; path(); g.translate(1, 1); g.stroke(); g.translate(-1, -1);
    g.strokeStyle = 'rgba(245,248,252,.85)'; g.lineWidth = 1.1; path(); g.stroke();
    grow(x, y); grow(ex, ey); grow(mx, my);
  }
  const pad = 6;
  return { type, x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
};

IA.injectDefects = function (canvas, count, types, r) {
  const g = canvas.getContext('2d'), labels = [];
  for (let i = 0; i < count; i++) {
    const t = types[Math.floor(r() * types.length)];
    const size = t === 'corrosion' ? IA.between(r, 50, 90) : t === 'dent' ? IA.between(r, 44, 76) : IA.between(r, 50, 110);
    const x = IA.between(r, size * .8, canvas.width - size * .8), y = IA.between(r, size * .8, canvas.height - size * .8);
    const b = IA.drawDefect(g, t, x, y, size, r);
    b.x = IA.clamp(b.x, 0, canvas.width - 4); b.y = IA.clamp(b.y, 0, canvas.height - 4);
    b.w = Math.min(b.w, canvas.width - b.x); b.h = Math.min(b.h, canvas.height - b.y);
    labels.push(b);
  }
  return labels;
};

/* ---------- augmentation ---------- */
IA.randomParams = function (opt, r) {
  const k = opt.intensity, on = opt;
  return {
    flipH: on.flip && r() < .5, flipV: on.flip && r() < .25,
    rot: on.rot ? IA.between(r, -1, 1) * 28 * k : 0,
    zoom: on.rot ? 1 + r() * .25 * k : 1,
    bright: on.bright ? IA.between(r, -1, 1) * 45 * k : 0,
    contrast: on.bright ? 1 + IA.between(r, -1, 1) * .35 * k : 1,
    noise: on.noise ? (.3 + r() * .7) * 16 * k : 0,
    blur: on.blur ? r() * 1.6 * k : 0,
    light: on.light ? r() * .45 * k : 0,
    lightAng: r() * Math.PI * 2
  };
};

IA.augment = function (src, p, r, defectOpt) {
  const W = src.width, H = src.height, out = IA.canvas(W, H), g = out.getContext('2d');
  // 1) geometry — auto-zoom so rotation never leaves empty corners
  const th = Math.abs(p.rot * Math.PI / 180);
  const cover = Math.cos(th) + Math.max(W / H, H / W) * Math.sin(th);
  const s = Math.max(p.zoom, cover);
  g.save(); g.translate(W / 2, H / 2); g.rotate(p.rot * Math.PI / 180);
  g.scale(p.flipH ? -s : s, p.flipV ? -s : s); g.drawImage(src, -W / 2, -H / 2); g.restore();

  // 2) synthetic defects (after geometry so labels stay exact)
  let labels = [];
  if (defectOpt && defectOpt.max > 0 && defectOpt.types.length) {
    const n = Math.floor(r() * (defectOpt.max + 1)) || 1;
    labels = IA.injectDefects(out, n, defectOpt.types, r);
  }

  // 3) lighting gradient
  if (p.light > 0) {
    const cx = W / 2, cy = H / 2, dx = Math.cos(p.lightAng) * W * .6, dy = Math.sin(p.lightAng) * H * .6;
    const lg = g.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    lg.addColorStop(0, `rgba(255,255,255,${p.light})`); lg.addColorStop(1, `rgba(0,0,0,${p.light})`);
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
  }

  // 4) blur (down/up-sample — works in every browser)
  if (p.blur > .2) {
    const f = 1 / (1 + p.blur * 1.2), t = IA.canvas(Math.max(8, W * f | 0), Math.max(8, H * f | 0));
    t.getContext('2d').drawImage(out, 0, 0, t.width, t.height);
    g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, W, H); g.drawImage(t, 0, 0, W, H);
  }

  // 5) brightness / contrast / noise (per-pixel)
  if (p.bright || p.contrast !== 1 || p.noise) {
    const id = g.getImageData(0, 0, W, H), d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = p.noise ? IA.gauss(r) * p.noise : 0;
      d[i] = (d[i] - 128) * p.contrast + 128 + p.bright + n;
      d[i + 1] = (d[i + 1] - 128) * p.contrast + 128 + p.bright + n;
      d[i + 2] = (d[i + 2] - 128) * p.contrast + 128 + p.bright + n;
    }
    g.putImageData(id, 0, 0);
  }
  return { canvas: out, labels, params: p };
};

/* ---------- label drawing ---------- */
IA.drawBoxes = function (canvas, boxes, opts) {
  const g = canvas.getContext('2d'); opts = opts || {};
  const sc = canvas.width / 640;
  g.lineWidth = 2 * sc; g.font = `600 ${11 * sc}px JetBrains Mono, monospace`;
  boxes.forEach(b => {
    const col = IA.COLORS[b.type] || '#fff';
    g.strokeStyle = col; g.strokeRect(b.x, b.y, b.w, b.h);
    const label = b.type + (b.conf ? ' ' + Math.round(b.conf * 100) + '%' : '');
    const tw = g.measureText(label).width + 8 * sc, th = 15 * sc, ty = b.y - th < 0 ? b.y : b.y - th;
    g.fillStyle = col; g.fillRect(b.x, ty, tw, th);
    g.fillStyle = '#06121c'; g.fillText(label, b.x + 4 * sc, ty + th - 4 * sc);
  });
};

/* ---------- tiny ZIP writer (store, no compression) ---------- */
IA.crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ c >>> 1 : c >>> 1; t[n] = c >>> 0; } return t; })();
IA.crc32 = function (u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = IA.crcTable[(c ^ u8[i]) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };

IA.zip = function (files) {   // files: [{name, data:Uint8Array}] -> Blob
  const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
  const d = new Date(), dosT = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1,
    dosD = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  files.forEach(f => {
    const name = enc.encode(f.name), crc = IA.crc32(f.data), sz = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);
    offset += 30 + name.length + sz;
  });
  let csize = 0; central.forEach(c => csize += c.byteLength !== undefined ? c.byteLength : c.length);
  const eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, files.length, true); eo.setUint16(10, files.length, true);
  eo.setUint32(12, csize, true); eo.setUint32(16, offset, true);
  return new Blob([...parts, ...central, eo.buffer], { type: 'application/zip' });
};

IA.canvasToU8 = c => new Promise(res => c.toBlob(b => b.arrayBuffer().then(a => res(new Uint8Array(a))), 'image/png'));
IA.download = function (blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
};
