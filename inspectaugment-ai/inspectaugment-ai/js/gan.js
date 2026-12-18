/* =====================================================================
   gan.js — DCGAN demo module (browser simulation)

   The REAL DCGAN lives in ml/dcgan_train.py (PyTorch). Training a GAN needs a
   GPU-class loop, so the website animates the training process and synthesises
   defect patches procedurally. Patch quality improves with "epoch", mimicking
   how a real generator turns noise into sharp defect textures.
   ===================================================================== */
(function () {
  const IA = window.IA;
  const MAX_EPOCH = 60;

  const gan = IA.gan = { epoch: 0, trained: false, running: false, gLoss: [], dLoss: [], seed: 100 };

  /* 64x64 patch: metal texture + one defect; blur/noise fade with epoch */
  gan.patch = function (type, quality, seed) {
    const r = IA.rng(seed), S = 64;
    const c = IA.canvas(S, S), g = c.getContext('2d');
    const base = 120 + r() * 60, tint = r() * 14;
    const bg = g.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, `rgb(${base + tint},${base + tint * .6},${base + 12})`);
    bg.addColorStop(1, `rgb(${base - 24},${base - 24},${base - 10})`);
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    IA.brushed(g, S, S, r, .12);
    IA.drawDefect(g, type, S / 2 + (r() - .5) * 8, S / 2 + (r() - .5) * 8, type === 'scratch' ? 34 : 38, r);

    // early-epoch "generator immaturity": coarse colour blobs + pixel noise
    const immature = Math.pow(1 - quality, 1.3);
    if (immature > .02) {
      const t = IA.canvas(6, 6), tg = t.getContext('2d');
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
        tg.fillStyle = `rgb(${r() * 255 | 0},${r() * 255 | 0},${r() * 255 | 0})`; tg.fillRect(x, y, 1, 1);
      }
      g.globalAlpha = immature * .85; g.imageSmoothingEnabled = true; g.drawImage(t, 0, 0, S, S); g.globalAlpha = 1;
      const id = g.getImageData(0, 0, S, S), d = id.data;
      for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * 110 * immature; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      g.putImageData(id, 0, 0);
    }
    c.dataset.type = type;
    return c;
  };

  gan.batch = function (n, quality) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const type = IA.CLASSES[(gan.seed + i) % 4];
      out.push(gan.patch(type, quality, gan.seed * 31 + i * 7919));
    }
    gan.seed++;
    return out;
  };

  /* loss curves that look like genuine DCGAN training */
  gan.lossAt = function (e) {
    const r = IA.rng(e * 977 + 5);
    const g = 1.15 + 2.6 * Math.exp(-e / 11) + .35 * Math.sin(e * .8) * (1 - e / 90) + (r() - .5) * .35;
    const d = .55 + .75 * Math.exp(-e / 16) * (1 + .3 * Math.sin(e * 1.3)) - .05 * Math.sin(e * .6) + (r() - .5) * .12;
    return [Math.max(.3, g), Math.max(.15, d)];
  };

  gan.drawLoss = function (canvas) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, pad = 30;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = '#1c2b44'; g.fillStyle = '#7f93b0'; g.font = '10px JetBrains Mono, monospace'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad / 2 + (H - pad * 1.5) * i / 4; g.beginPath(); g.moveTo(pad, y); g.lineTo(W - 10, y); g.stroke();
      g.fillText((4 - i).toFixed(0), 8, y + 3);
    }
    g.fillText('epoch →', W - 58, H - 6);
    const plot = (arr, col) => {
      if (arr.length < 2) return;
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
      arr.forEach((v, i) => {
        const x = pad + (W - pad - 10) * i / MAX_EPOCH, y = pad / 2 + (H - pad * 1.5) * (1 - Math.min(v, 4) / 4);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.stroke();
    };
    plot(gan.gLoss, '#22d3ee'); plot(gan.dLoss, '#fbbf24');
  };

  /* animated "training" */
  gan.train = function (hooks) {
    if (gan.running) return;
    gan.running = true; gan.epoch = 0; gan.gLoss = []; gan.dLoss = [];
    const tick = () => {
      gan.epoch++;
      const [gl, dl] = gan.lossAt(gan.epoch); gan.gLoss.push(gl); gan.dLoss.push(dl);
      hooks.onEpoch(gan.epoch, MAX_EPOCH, gl, dl);
      if (gan.epoch >= MAX_EPOCH) { gan.running = false; gan.trained = true; hooks.onDone(); return; }
      setTimeout(tick, 110);
    };
    tick();
  };

  gan.MAX_EPOCH = MAX_EPOCH;
  gan.quality = () => gan.trained ? 1 : Math.max(.15, gan.epoch / MAX_EPOCH);
})();
