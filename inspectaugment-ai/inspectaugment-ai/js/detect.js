/* =====================================================================
   detect.js — defect detection engine (runs fully in the browser)

   Pipeline
     1. Downscale + grayscale
     2. Anomaly map  = |pixel - local background|  +  0.6 * Sobel edge strength
     3. Robust adaptive threshold (median + k * MAD)  -> binary mask
     4. Remove hardware (rivets, holes) and long structural seams
     5. Connected components -> region proposals
     6. Feature-based classifier: shape (PCA elongation), polarity (dark/bright),
        shading (dent), chroma shift (corrosion) -> class + confidence
   You can replace step 6 with a trained CNN (see README, "Plug in a real model").
   ===================================================================== */
(function () {
  const IA = window.IA;

  function boxBlur(src, w, h, r) {                 // separable box blur via running sums
    if (r < 1) return Float32Array.from(src);
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let s = 0; const o = y * w;
      for (let x = -r; x <= r; x++) s += src[o + IA.clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[o + x] = s / k;
        s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[IA.clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = s / k;
        s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }

  function dilate(mask, w, h, r) {                 // square dilation, separable
    const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0; for (let k = -r; k <= r && !v; k++) { const xx = x + k; if (xx >= 0 && xx < w && mask[y * w + xx]) v = 1; } a[y * w + x] = v;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0; for (let k = -r; k <= r && !v; k++) { const yy = y + k; if (yy >= 0 && yy < h && a[yy * w + x]) v = 1; } b[y * w + x] = v;
    }
    return b;
  }

  function sobel(g, w, h) {
    const out = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1] + g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1];
      const gy = -g[i - w - 1] - 2 * g[i - w] - g[i - w + 1] + g[i + w - 1] + 2 * g[i + w] + g[i + w + 1];
      out[i] = Math.sqrt(gx * gx + gy * gy) / 4;
    }
    return out;
  }

  function median(arr) { const a = Float32Array.from(arr).sort(); return a[a.length >> 1]; }

  function eraseLongRuns(mask, w, h, minRun) {     // remove straight seams / panel lines
    const kill = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      let s = -1;
      for (let x = 0; x <= w; x++) {
        const on = x < w && mask[y * w + x];
        if (on && s < 0) s = x;
        if (!on && s >= 0) { if (x - s >= minRun) for (let k = s; k < x; k++) kill[y * w + k] = 1; s = -1; }
      }
    }
    for (let x = 0; x < w; x++) {
      let s = -1;
      for (let y = 0; y <= h; y++) {
        const on = y < h && mask[y * w + x];
        if (on && s < 0) s = y;
        if (!on && s >= 0) { if (y - s >= minRun) for (let k = s; k < y; k++) kill[k * w + x] = 1; s = -1; }
      }
    }
    const k2 = dilate(kill, w, h, 1);
    for (let i = 0; i < mask.length; i++) if (k2[i]) mask[i] = 0;
  }

  function components(mask, w, h) {
    const lab = new Uint8Array(w * h), comps = [], stack = new Int32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (!mask[i] || lab[i]) continue;
      let sp = 0; stack[sp++] = i; lab[i] = 1;
      const px = []; let x0 = w, y0 = h, x1 = 0, y1 = 0;
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p / w) | 0; px.push(p);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx; if (mask[q] && !lab[q]) { lab[q] = 1; stack[sp++] = q; }
        }
      }
      comps.push({ px, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
    return comps;
  }

  /* ------------------------------------------------------------------ */
  IA.detect = function (srcCanvas, sensitivity) {
    const sens = sensitivity == null ? .6 : sensitivity;
    const S = Math.min(1, 320 / srcCanvas.width);
    const w = Math.round(srcCanvas.width * S), h = Math.round(srcCanvas.height * S);
    const t = IA.canvas(w, h), tg = t.getContext('2d'); tg.drawImage(srcCanvas, 0, 0, w, h);
    const d = tg.getImageData(0, 0, w, h).data, N = w * h;

    const gray = new Float32Array(N), chroma = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
      gray[i] = .299 * R + .587 * G + .114 * B; chroma[i] = R - B;
    }
    const R = w / 320;                                              // parameters below are tuned at 320 px wide
    const sm = boxBlur(gray, w, h, 1);
    // winsorized local background: clip strong outliers (holes, rivets) so they do not leave halos
    const bgR = Math.max(5, Math.round(w * .03)), bg0 = boxBlur(gray, w, h, bgR), clipped = new Float32Array(N);
    for (let i = 0; i < N; i++) clipped[i] = IA.clamp(gray[i], bg0[i] - 14, bg0[i] + 14);
    const bg = boxBlur(clipped, w, h, bgR);
    const edge = sobel(sm, w, h);
    const diff = new Float32Array(N), score = new Float32Array(N);
    for (let i = 0; i < N; i++) { diff[i] = sm[i] - bg[i]; score[i] = Math.abs(diff[i]) + .6 * edge[i]; }

    // suppress straight axis-aligned structure (panel seams, stripes): remove per-row / per-column baselines
    const g0 = median(score), rowB = new Float32Array(h), colB = new Float32Array(w), tmpLine = new Float32Array(Math.max(w, h));
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) tmpLine[x] = score[y * w + x]; rowB[y] = median(tmpLine.subarray(0, w)) - g0; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) score[y * w + x] = Math.max(0, score[y * w + x] - Math.max(0, rowB[y]));
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) tmpLine[y] = score[y * w + x]; colB[x] = median(tmpLine.subarray(0, h)) - g0; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) score[y * w + x] = Math.max(0, score[y * w + x] - Math.max(0, colB[x]));

    // robust threshold
    const med = median(score), dev = new Float32Array(N);
    for (let i = 0; i < N; i++) dev[i] = Math.abs(score[i] - med);
    const mad = Math.max(median(dev) * 1.4826, 1.2);
    const k = 8 - 5.5 * sens;
    const thr = Math.max(med + k * mad, 9 + 9 * (1 - sens));      // never below an absolute contrast floor

    let mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) mask[i] = score[i] > thr ? 1 : 0;
    mask = dilate(mask, w, h, Math.round(2 * R));
    eraseLongRuns(mask, w, h, Math.round(w * .3));
    // large outlines (rings, blade edge): keep only their thick parts so defects touching them survive
    const inv = new Uint8Array(N); for (let i = 0; i < N; i++) inv[i] = mask[i] ? 0 : 1;
    const eroded = dilate(inv, w, h, Math.round(2 * R)); for (let i = 0; i < N; i++) eroded[i] = eroded[i] ? 0 : 1;
    const opened = dilate(eroded, w, h, Math.round(2 * R));
    components(mask, w, h).forEach(c => {
      if (c.w > .4 * w || c.h > .4 * h) c.px.forEach(p => { if (!opened[p]) mask[p] = 0; });
    });
    const mask2 = new Uint8Array(N);
    for (let i = 0; i < N; i++) mask2[i] = mask[i];

    const chromaMed = median(chroma);
    const comps = components(mask2, w, h), boxes = [];
    const maxSpan = .4, minArea = 28 * R * R;

    comps.forEach(c => {
      const area = c.px.length;
      if (area < minArea) return;
      if (c.w > maxSpan * w || c.h > maxSpan * h) return;           // structure outline
      // PCA elongation
      let mx = 0, my = 0; c.px.forEach(p => { mx += p % w; my += (p / w) | 0; }); mx /= area; my /= area;
      let sxx = 0, syy = 0, sxy = 0, wp = 0, wn = 0, sc = 0, ch = 0;
      c.px.forEach(p => {
        const x = p % w - mx, y = ((p / w) | 0) - my; sxx += x * x; syy += y * y; sxy += x * y;
        const df = diff[p]; if (df > 0) wp += df; else wn -= df; sc += score[p]; ch += chroma[p];
      });
      sxx /= area; syy /= area; sxy /= area;
      const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
      const l1 = tr / 2 + disc, l2 = Math.max(tr / 2 - disc, .25);
      const elong = Math.sqrt(l1 / l2), length = Math.sqrt(12 * l1);
      if (Math.max(c.w, c.h) <= 15 * R && elong < 2.2) return;         // rivet / hole (hardware)
      const polarity = (wp - wn) / (wp + wn + 1e-6), mixed = Math.min(wp, wn) / (wp + wn + 1e-6);
      const dChroma = ch / area - chromaMed;
      const strength = sc / area / thr;                           // >1 = above threshold

      let type;
      if (dChroma > 9 && area > 60 * R * R) type = 'corrosion';
      else if (elong >= 2.4 || length > 38 * R && elong > 1.8) type = polarity > .12 ? 'scratch' : 'crack';
      else if (mixed > .28 && elong < 2.4) type = 'dent';
      else if (dChroma > 5) type = 'corrosion';
      else type = polarity > .12 ? 'scratch' : 'dent';

      const conf = IA.clamp(.38 + .6 * Math.tanh((strength - 1) * 1.1) + Math.min(.06, area / 5000), .3, .98);
      const inv = 1 / S, pad = 2 * R;
      const box = {
        type, conf,
        x: Math.max(0, (c.x0 - pad) * inv), y: Math.max(0, (c.y0 - pad) * inv),
        w: (c.w + pad * 2) * inv, h: (c.h + pad * 2) * inv
      };
      box.w = Math.min(box.w, srcCanvas.width - box.x); box.h = Math.min(box.h, srcCanvas.height - box.y);
      box.areaPx = Math.round(area * inv * inv * .55);
      box.lengthPx = Math.round(Math.max(length * inv * 1.1, Math.max(box.w, box.h) * .6));
      box.severity = severity(box);
      boxes.push(box);
    });

    const candidates = boxes.slice().sort((a, b) => b.conf - a.conf);
    const minConf = .8 - .4 * sens;                                // sensitivity also moves the confidence cut-off
    boxes.length = 0; candidates.forEach(b => { if (b.conf >= minConf) boxes.push(b); });
    boxes.forEach((b, i) => b.id = i + 1);

    // heat-map canvas (original size)
    const heat = IA.canvas(w, h), hg = heat.getContext('2d'), hid = hg.createImageData(w, h);
    const top = thr * 3;
    for (let i = 0; i < N; i++) {
      const v = IA.clamp((score[i] - med) / (top - med), 0, 1);
      hid.data[i * 4] = 255 * Math.min(1, v * 2); hid.data[i * 4 + 1] = 200 * Math.max(0, v * 2 - 1) + 60 * v;
      hid.data[i * 4 + 2] = 255 * (1 - v) * .4; hid.data[i * 4 + 3] = 235 * Math.pow(v, .7);
    }
    hg.putImageData(hid, 0, 0);
    return { boxes, candidates, heat, threshold: thr, med, mad, width: srcCanvas.width, height: srcCanvas.height };
  };

  function severity(b) {
    if (b.type === 'crack') return b.lengthPx > 60 ? 'high' : 'medium';
    if (b.type === 'corrosion') return b.areaPx > 2500 ? 'high' : 'medium';
    if (b.type === 'dent') return b.areaPx > 1800 ? 'high' : 'medium';
    return 'low';
  }
})();
