/* =====================================================================
   app.js — UI wiring for InspectAugment AI
   ===================================================================== */
(function () {
  const IA = window.IA, $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

  const state = {
    src: null, srcName: 'sample', variants: [], selected: -1,
    det: null, report: null, patches: [], selPatch: -1,
    kpi: { gen: 0, def: 0, gan: 0, rep: 0 }, runSeed: 1
  };

  /* ---------- small utilities ---------- */
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function setKPI(key, add) {
    state.kpi[key] += add; const el = $({ gen: 'kpiGen', def: 'kpiDef', gan: 'kpiGan', rep: 'kpiRep' }[key]);
    const from = +el.textContent || 0, to = state.kpi[key], t0 = performance.now();
    (function step(t) { const p = Math.min(1, (t - t0) / 500); el.textContent = Math.round(from + (to - from) * p); if (p < 1) requestAnimationFrame(step); })(t0);
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function copyTo(dst, src) { dst.width = src.width; dst.height = src.height; dst.getContext('2d').drawImage(src, 0, 0); }
  function cloneCanvas(src) { const c = IA.canvas(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; }
  function goto(id) { $(id).scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  /* ---------- hero background (drifting data nodes) ---------- */
  (function heroBg() {
    const c = $('heroBg'), g = c.getContext('2d'); let W, H, pts = [];
    function size() { W = c.width = c.offsetWidth; H = c.height = c.offsetHeight; pts = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35 })); }
    size(); window.addEventListener('resize', size);
    (function loop() {
      g.clearRect(0, 0, W, H);
      pts.forEach((p, i) => {
        p.x += p.vx; p.y += p.vy; if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
        g.fillStyle = 'rgba(34,211,238,.7)'; g.fillRect(p.x, p.y, 2, 2);
        for (let j = i + 1; j < pts.length; j++) {
          const q = pts[j], d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < 130) { g.strokeStyle = `rgba(34,211,238,${.16 * (1 - d / 130)})`; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
        }
      });
      requestAnimationFrame(loop);
    })();
  })();

  /* ---------- source image ---------- */
  function showSrc() {
    copyTo($('srcCanvas'), state.src);
    $('srcInfo').textContent = `${state.srcName} · ${state.src.width}×${state.src.height}px · ready for augmentation`;
  }
  function loadSample() {
    state.src = IA.sample($('sampleType').value, 11 + (state.runSeed++ % 5));
    state.srcName = $('sampleType').selectedOptions[0].text + ' (sample)';
    showSrc();
  }
  $('btnSample').onclick = () => { loadSample(); toast('Sample component loaded'); };
  $('sampleType').onchange = loadSample;
  $('fileIn').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = IA.canvas(IA.W, IA.H), g = c.getContext('2d');
      const s = Math.max(IA.W / img.width, IA.H / img.height), w = img.width * s, h = img.height * s;
      g.drawImage(img, (IA.W - w) / 2, (IA.H - h) / 2, w, h);        // cover-fit
      state.src = c; state.srcName = f.name; showSrc(); toast('Image loaded: ' + f.name);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => toast('Could not read that image file');
    img.src = URL.createObjectURL(f);
  };

  /* ---------- sliders ---------- */
  [['intensity', 'vInt', v => (+v).toFixed(2)], ['numVar', 'vNum', v => v], ['maxDef', 'vDef', v => v], ['sens', 'vSens', v => (+v).toFixed(2)]]
    .forEach(([i, o, f]) => { const el = $(i); el.oninput = () => $(o).textContent = f(el.value); });

  /* ---------- augmentation ---------- */
  function options() {
    return {
      intensity: +$('intensity').value, flip: $('oFlip').checked, rot: $('oRot').checked, bright: $('oBright').checked,
      noise: $('oNoise').checked, blur: $('oBlur').checked, light: $('oLight').checked
    };
  }
  function redrawCell(v) {
    const g = v.view.getContext('2d'); g.drawImage(v.canvas, 0, 0);
    if ($('showBoxes').checked && v.labels.length) IA.drawBoxes(v.view, v.labels);
  }
  $('showBoxes').onchange = () => state.variants.forEach(redrawCell);

  async function generate() {
    if (!state.src) loadSample();
    const n = +$('numVar').value, opt = options(), gal = $('gallery');
    const types = [...document.querySelectorAll('.dtype:checked')].map(x => x.value);
    const defOpt = { max: +$('maxDef').value, types };
    gal.innerHTML = ''; state.variants = []; state.selected = -1;
    $('btnGen').disabled = true; $('btnZip').disabled = true;
    const seed0 = Date.now() % 100000;
    let totalDef = 0;
    for (let i = 0; i < n; i++) {
      const r = IA.rng(seed0 + i * 131);
      const p = IA.randomParams(opt, r), res = IA.augment(state.src, p, r, defOpt);
      const v = { canvas: res.canvas, labels: res.labels, params: p, view: IA.canvas(res.canvas.width, res.canvas.height) };
      redrawCell(v); state.variants.push(v); totalDef += res.labels.length;
      const cell = document.createElement('div'); cell.className = 'cell'; cell.style.animationDelay = (i % 12) * 20 + 'ms';
      cell.appendChild(v.view);
      const cap = document.createElement('div'); cap.className = 'cap';
      cap.textContent = `#${String(i + 1).padStart(2, '0')} · rot ${p.rot.toFixed(0)}° · ${res.labels.length} defect${res.labels.length === 1 ? '' : 's'}`;
      cell.appendChild(cap); cell.onclick = () => selectVariant(i); gal.appendChild(cell);
      $('genInfo').textContent = `Generating ${i + 1}/${n}…`;
      if (i % 2) await nextFrame();
    }
    $('genInfo').textContent = `${n} variants · ${totalDef} auto-labelled defects · click one to send it to the detector`;
    $('btnGen').disabled = false; $('btnZip').disabled = false;
    setKPI('gen', n);
  }
  function selectVariant(i) {
    state.selected = i;
    [...$('gallery').children].forEach((c, k) => c.classList.toggle('sel', k === i));
    toast(`Variant #${i + 1} selected — choose “Selected variant” in the detector`);
  }
  $('btnGen').onclick = generate;

  $('btnZip').onclick = async () => {
    if (!state.variants.length) return;
    $('btnZip').disabled = true; toast('Packing dataset…');
    const files = [], enc = new TextEncoder(), all = [];
    for (let i = 0; i < state.variants.length; i++) {
      const v = state.variants[i], name = 'aug_' + String(i + 1).padStart(4, '0');
      files.push({ name: `images/${name}.png`, data: await IA.canvasToU8(v.canvas) });
      const W = v.canvas.width, H = v.canvas.height;
      const yolo = v.labels.map(b => `${IA.CLASSES.indexOf(b.type)} ${((b.x + b.w / 2) / W).toFixed(6)} ${((b.y + b.h / 2) / H).toFixed(6)} ${(b.w / W).toFixed(6)} ${(b.h / H).toFixed(6)}`).join('\n');
      files.push({ name: `labels/${name}.txt`, data: enc.encode(yolo) });
      all.push({ image: name + '.png', labels: v.labels.map(b => ({ class: b.type, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) })) });
    }
    files.push({ name: 'classes.txt', data: enc.encode(IA.CLASSES.join('\n')) });
    files.push({ name: 'labels.json', data: enc.encode(JSON.stringify(all, null, 2)) });
    IA.download(IA.zip(files), 'inspectaugment_dataset.zip');
    $('btnZip').disabled = false; toast('Dataset downloaded');
  };

  /* ---------- detection ---------- */
  function detectBase() {
    const mode = $('detSource').value;
    if (!state.src) loadSample();
    if (mode === 'variant') {
      if (state.selected < 0) { toast('No variant selected — using source image'); return { c: cloneCanvas(state.src), name: state.srcName }; }
      return { c: cloneCanvas(state.variants[state.selected].canvas), name: `Variant #${state.selected + 1}` };
    }
    if (mode === 'defective') {
      const c = cloneCanvas(state.src), r = IA.rng(Date.now() % 99991);
      const types = [...document.querySelectorAll('.dtype:checked')].map(x => x.value);
      IA.injectDefects(c, 3, types.length ? types : IA.CLASSES, r);
      return { c, name: state.srcName + ' + injected defects' };
    }
    return { c: cloneCanvas(state.src), name: state.srcName };
  }

  function paintDetection() {
    if (!state.det) return;
    const out = $('detCanvas'); copyTo(out, state.det.base);
    if ($('showHeat').checked) { const g = out.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(state.det.res.heat, 0, 0, out.width, out.height); }
    IA.drawBoxes(out, state.det.res.boxes);
  }
  $('showHeat').onchange = paintDetection;

  function listFindings(boxes) {
    const el = $('findings');
    if (!boxes.length) { el.innerHTML = '<div class="finding" style="border-left-color:#34d399"><span class="n">✓</span><div><b>No defects detected</b><small>Component appears within normal limits at this sensitivity.</small></div></div>'; return; }
    el.innerHTML = boxes.map((b, i) => `
      <div class="finding" style="border-left-color:${IA.COLORS[b.type]};animation-delay:${i * 60}ms">
        <span class="n" style="color:${IA.COLORS[b.type]}">${b.id}</span>
        <div><b>${b.type}</b><small>x ${Math.round(b.x)}, y ${Math.round(b.y)} · ${Math.round(b.w)}×${Math.round(b.h)} px · conf ${(b.conf * 100).toFixed(0)}%</small></div>
        <span class="sev ${b.severity}">${b.severity}</span></div>`).join('');
  }

  async function runDetection() {
    const base = detectBase();
    $('btnDetect').disabled = true;
    copyTo($('detCanvas'), base.c);
    const sl = $('scanline'); sl.classList.remove('go'); void sl.offsetWidth; sl.classList.add('go');
    $('findings').innerHTML = '<p class="hint">Scanning…</p>';
    await sleep(1500);
    const res = IA.detect(base.c, +$('sens').value);
    state.det = { base: base.c, res, name: base.name, when: new Date() };
    paintDetection(); listFindings(res.boxes);
    setKPI('def', res.boxes.length); $('btnDetect').disabled = false;
    toast(res.boxes.length ? `${res.boxes.length} defect${res.boxes.length > 1 ? 's' : ''} detected` : 'No defects detected');
  }
  $('btnDetect').onclick = runDetection;

  /* ---------- DCGAN ---------- */
  function fillGrid(patches) {
    const grid = $('ganGrid'); grid.innerHTML = ''; state.patches = patches; state.selPatch = -1;
    patches.forEach((p, i) => { p.title = p.dataset.type; p.onclick = () => { state.selPatch = i; [...grid.children].forEach((c, k) => c.classList.toggle('sel', k === i)); $('btnPatchToSrc').disabled = false; }; grid.appendChild(p); });
  }
  function startTraining() {
    return new Promise(res => {
      if (IA.gan.running) return res();
      $('btnTrain').disabled = true; $('btnSynth').disabled = true;
      IA.gan.train({
        onEpoch(e, max) {
          $('epochBar').value = e; $('vEpoch').textContent = `${e} / ${max}`; IA.gan.drawLoss($('lossChart'));
          if (e % 10 === 0 || e === 1) fillGrid(IA.gan.batch(12, e / max));
        },
        onDone() {
          fillGrid(IA.gan.batch(12, 1)); setKPI('gan', 12);
          $('btnTrain').disabled = false; $('btnSynth').disabled = false; toast('DCGAN training complete — generator converged'); res();
        }
      });
    });
  }
  $('btnTrain').onclick = startTraining;
  $('btnSynth').onclick = () => {
    if (!IA.gan.trained) toast('Tip: train the DCGAN first for sharper patches');
    fillGrid(IA.gan.batch(12, IA.gan.quality())); setKPI('gan', 12);
  };
  $('btnPatchToSrc').onclick = () => {
    if (state.selPatch < 0) return;
    if (!state.src) loadSample();
    const p = state.patches[state.selPatch], size = 110, r = IA.rng(Date.now() % 77777);
    const t = IA.canvas(size, size), tg = t.getContext('2d');
    tg.drawImage(p, 0, 0, size, size);
    tg.globalCompositeOperation = 'destination-in';
    const m = tg.createRadialGradient(size / 2, size / 2, size * .25, size / 2, size / 2, size / 2);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)'); tg.fillStyle = m; tg.fillRect(0, 0, size, size);
    const x = IA.between(r, 20, IA.W - size - 20), y = IA.between(r, 20, IA.H - size - 20);
    state.src.getContext('2d').drawImage(t, x, y); showSrc();
    toast('GAN patch blended onto the source image — run detection to find it'); goto('detect');
  };

  /* ---------- report ---------- */
  const ADVICE = {
    crack: ['Measure crack length with eddy-current or dye-penetrant NDT.', 'Compare against the Structural Repair Manual (SRM) allowable limits.', 'Stop-drill / repair or replace the component if limits are exceeded.'],
    corrosion: ['Remove corrosion products and assess remaining material thickness.', 'Apply approved corrosion inhibitor and re-protect the surface.', 'Inspect adjacent structure and drainage paths for moisture ingress.'],
    dent: ['Measure dent depth and diameter against SRM dent limits.', 'Check for hidden cracking at the dent edge.', 'Blend or repair if outside allowable damage.'],
    scratch: ['Verify scratch depth with a depth gauge; polish out if within limits.', 'Re-apply surface protection where the finish is breached.', 'Monitor at the next scheduled inspection.']
  };

  function buildReport() {
    const d = state.det, boxes = d.res.boxes, now = d.when;
    const high = boxes.filter(b => b.severity === 'high').length, med = boxes.filter(b => b.severity === 'medium').length;
    const verdict = high ? ['fail', 'ACTION REQUIRED — refer for detailed NDT inspection'] : med ? ['review', 'REVIEW — defects require engineering assessment'] : boxes.length ? ['review', 'PASS WITH OBSERVATIONS — minor findings logged'] : ['pass', 'PASS — no defects detected'];
    const id = 'IA-' + now.toISOString().slice(0, 10).replace(/-/g, '') + '-' + String(Math.floor(Math.random() * 9000 + 1000));
    const annotated = cloneCanvas(d.base); IA.drawBoxes(annotated, boxes);
    const counts = {}; boxes.forEach(b => counts[b.type] = (counts[b.type] || 0) + 1);
    const data = {
      reportId: id, generated: now.toISOString(), aircraftComponent: $('repAc').value, inspector: $('repInsp').value,
      imageSource: d.name, sensitivity: +$('sens').value, verdict: verdict[1], findings: boxes.map(b => ({
        id: b.id, type: b.type, confidence: +b.conf.toFixed(3), severity: b.severity,
        bbox: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }, approxLengthPx: b.lengthPx, approxAreaPx: b.areaPx
      }))
    };
    const rows = boxes.map(b => `<tr><td>${b.id}</td><td style="text-transform:capitalize">${b.type}</td><td>${Math.round(b.x)}, ${Math.round(b.y)}</td><td>${Math.round(b.w)} × ${Math.round(b.h)} px</td><td>${(b.conf * 100).toFixed(0)}%</td><td style="text-transform:capitalize"><b>${b.severity}</b></td></tr>`).join('');
    const adv = Object.keys(counts).map(t => `<h2 style="text-transform:capitalize">${t} (${counts[t]})</h2><ul>${ADVICE[t].map(x => `<li>${x}</li>`).join('')}</ul>`).join('');
    const html = `
      <div class="rh"><div><h1>AUTOMATIC INSPECTION REPORT</h1><div style="font-size:.8rem;color:#5b6b80">InspectAugment AI · Aircraft component visual inspection</div></div>
        <div style="text-align:right;font-size:.82rem"><b>${id}</b><br>${now.toLocaleString()}</div></div>
      <div class="meta">
        <div><span>Aircraft / component</span>${esc($('repAc').value)}</div>
        <div><span>Inspector</span>${esc($('repInsp').value)}</div>
        <div><span>Image source</span>${esc(d.name)}</div>
        <div><span>Detection sensitivity</span>${(+$('sens').value).toFixed(2)}</div>
        <div><span>Total findings</span>${boxes.length}</div>
        <div><span>Severity split</span>${high} high · ${med} medium · ${boxes.length - high - med} low</div>
      </div>
      <div class="verdict ${verdict[0]}"><span>${verdict[1]}</span><span>${boxes.length} finding${boxes.length === 1 ? '' : 's'}</span></div>
      <h2>Annotated inspection image</h2>
      <img src="${annotated.toDataURL('image/png')}" alt="Annotated inspection image" />
      <h2>Findings</h2>
      ${boxes.length ? `<div class="tbl"><table><tr><th>#</th><th>Defect</th><th>Position (x, y)</th><th>Size</th><th>Confidence</th><th>Severity</th></tr>${rows}</table></div>` : '<p style="font-size:.88rem">No anomalies exceeded the detection threshold.</p>'}
      ${boxes.length ? '<h2 style="margin-top:22px;border-left-color:#0b2a4a">Recommended actions</h2>' + adv : ''}
      <div class="fine">Generated automatically by InspectAugment AI. Findings are decision-support only and must be verified by certified maintenance personnel before any airworthiness decision. Positions are in image pixels.</div>`;
    return { html, data, id };
  }

  $('btnReport').onclick = () => {
    if (!state.det) { toast('Run a detection first'); goto('detect'); return; }
    const rep = buildReport(); state.report = rep;
    const out = $('reportOut'); out.className = 'report'; out.innerHTML = rep.html;
    ['btnPrint', 'btnHtml', 'btnJson'].forEach(b => $(b).disabled = false);
    setKPI('rep', 1); toast('Report ' + rep.id + ' generated');
  };
  $('btnPrint').onclick = () => window.print();
  $('btnJson').onclick = () => IA.download(new Blob([JSON.stringify(state.report.data, null, 2)], { type: 'application/json' }), state.report.id + '.json');
  $('btnHtml').onclick = () => {
    const css = 'body{font-family:Segoe UI,Arial,sans-serif;max-width:860px;margin:30px auto;color:#111c2b}h1{color:#0b2a4a;font-size:1.3rem;margin:0}.rh{display:flex;justify-content:space-between;border-bottom:3px solid #0b2a4a;padding-bottom:10px;margin-bottom:14px}.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 20px;font-size:.85rem}.meta span{display:block;color:#5b6b80;font-size:.7rem;text-transform:uppercase}.verdict{padding:12px;border-radius:8px;font-weight:700;margin:12px 0;display:flex;justify-content:space-between}.pass{background:#dcfce7;color:#166534}.review{background:#fef3c7;color:#92400e}.fail{background:#fee2e2;color:#991b1b}img{max-width:100%;border:1px solid #cbd5e1}table{width:100%;border-collapse:collapse;font-size:.85rem}th,td{border:1px solid #d5deea;padding:6px 8px;text-align:left}th{background:#eef3f9}h2{font-size:1rem;color:#0b2a4a;border-left:4px solid #22d3ee;padding-left:8px}.fine{font-size:.72rem;color:#5b6b80;margin-top:18px}';
    IA.download(new Blob([`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${state.report.id}</title><style>${css}</style></head><body>${state.report.html}</body></html>`], { type: 'text/html' }), state.report.id + '.html');
  };

  /* ---------- one-click full demo ---------- */
  $('runDemo').onclick = async function () {
    const btn = this; btn.disabled = true; btn.textContent = '⏳ Demo running…';
    try {
      $('sampleType').value = 'fuselage'; loadSample(); goto('augment'); await sleep(900);
      await generate(); await sleep(600);
      goto('detect'); $('detSource').value = 'defective'; await sleep(900); await runDetection(); await sleep(900);
      goto('dcgan'); await sleep(800); await startTraining(); await sleep(600);
      goto('report'); await sleep(800); $('btnReport').click();
    } finally { btn.disabled = false; btn.textContent = '▶ Run full demo'; }
  };

  /* ---------- init ---------- */
  loadSample();
  IA.gan.drawLoss($('lossChart'));
  fillGrid(IA.gan.batch(12, .1));
  window.__IA_APP = { state, generate, runDetection };      // handy for debugging in the console
})();
