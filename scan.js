/* Ayers Household – document scanner.
 * "Scan" next to any "Add photo or file" picker: take a photo, the page edges are found
 * (drag the corners to adjust), the page is straightened and cleaned up, more pages can be
 * added, and the pages go back to the picker as photos (several = one PDF, as before).
 * Everything runs on the phone; nothing extra is downloaded.
 */
(function () {
  "use strict";
  const MAX_SRC = 2000;      // long side of the photo we work from
  const MAX_OUT = 1700;      // long side of a finished page
  const DET = 360;           // long side used to find the page edges

  // ---------- page edge detection ----------
  function grayOf(id) {
    const d = id.data, g = new Float32Array(id.width * id.height);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
    return g;
  }
  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      let s = 0; const row = y * w;
      for (let x = -r; x <= r; x++) s += src[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = s / (2 * r + 1);
        s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = s / (2 * r + 1);
        s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }
  function otsu(g) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < g.length; i++) hist[Math.max(0, Math.min(255, g[i] | 0))]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = g.length - wB; if (!wF) break;
      sB += t * hist[t];
      const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = t; }
    }
    return th;
  }
  // Largest bright region (the page) → its four corners, as fractions of the photo.
  function findCorners(canvas) {
    const scale = Math.min(1, DET / Math.max(canvas.width, canvas.height));
    const w = Math.max(8, Math.round(canvas.width * scale)), h = Math.max(8, Math.round(canvas.height * scale));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const cx = c.getContext("2d"); cx.drawImage(canvas, 0, 0, w, h);
    const g = boxBlur(grayOf(cx.getImageData(0, 0, w, h)), w, h, 2);
    const th = otsu(g);
    const fallback = [[0.06, 0.06], [0.94, 0.06], [0.94, 0.94], [0.06, 0.94]];
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = g[i] > th ? 1 : 0;
    // biggest connected bright region
    const label = new Int32Array(w * h), stack = new Int32Array(w * h);
    let bestN = 0, bestL = 0, n = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || label[i]) continue;
      n++; let top = 0, cnt = 0; stack[top++] = i; label[i] = n;
      while (top) {
        const p = stack[--top]; cnt++;
        const x = p % w, y = (p / w) | 0;
        if (x > 0 && mask[p - 1] && !label[p - 1]) { label[p - 1] = n; stack[top++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !label[p + 1]) { label[p + 1] = n; stack[top++] = p + 1; }
        if (y > 0 && mask[p - w] && !label[p - w]) { label[p - w] = n; stack[top++] = p - w; }
        if (y < h - 1 && mask[p + w] && !label[p + w]) { label[p + w] = n; stack[top++] = p + w; }
      }
      if (cnt > bestN) { bestN = cnt; bestL = n; }
    }
    const share = bestN / (w * h);
    if (share < 0.12 || share > 0.97) return fallback;
    let tl = [0, 0, Infinity], tr = [0, 0, -Infinity], br = [0, 0, -Infinity], bl = [0, 0, Infinity];
    for (let i = 0; i < label.length; i++) {
      if (label[i] !== bestL) continue;
      const x = i % w, y = (i / w) | 0, s = x + y, d = x - y;
      if (s < tl[2]) tl = [x, y, s];
      if (s > br[2]) br = [x, y, s];
      if (d > tr[2]) tr = [x, y, d];
      if (d < bl[2]) bl = [x, y, d];
    }
    const q = [tl, tr, br, bl].map(p => [(p[0] + 0.5) / w, (p[1] + 0.5) / h]);
    // A sliver or a triangle isn't a page.
    const area = Math.abs(polyArea(q));
    return area < 0.1 ? fallback : q;
  }
  function polyArea(q) { let a = 0; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; a += p[0] * r[1] - r[0] * p[1]; } return a / 2; }

  // ---------- straighten (perspective) ----------
  // Homography that maps the output rectangle onto the four source corners.
  function homography(src, w, h) {
    const dst = [[0, 0], [w, 0], [w, h], [0, h]], A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = dst[i], [u, v] = src[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let c = 0; c < 8; c++) {           // Gaussian elimination
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    return b.map((v, i) => v / A[i][i]);
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function warp(srcCanvas, corners) {
    const W = srcCanvas.width, H = srcCanvas.height;
    const q = corners.map(p => [p[0] * W, p[1] * H]);
    let ow = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), oh = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    const k = Math.min(1, MAX_OUT / Math.max(ow, oh)); ow = Math.max(1, Math.round(ow * k)); oh = Math.max(1, Math.round(oh * k));
    const m = homography(q, ow, oh);
    const sd = srcCanvas.getContext("2d").getImageData(0, 0, W, H).data;
    const out = document.createElement("canvas"); out.width = ow; out.height = oh;
    const oc = out.getContext("2d"), od = oc.createImageData(ow, oh), o = od.data;
    for (let y = 0; y < oh; y++) {
      for (let x = 0; x < ow; x++) {
        const z = m[6] * x + m[7] * y + 1, u = (m[0] * x + m[1] * y + m[2]) / z, v = (m[3] * x + m[4] * y + m[5]) / z;
        const x0 = Math.max(0, Math.min(W - 2, u | 0)), y0 = Math.max(0, Math.min(H - 2, v | 0));
        const fx = Math.max(0, Math.min(1, u - x0)), fy = Math.max(0, Math.min(1, v - y0));
        const i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4, t = (y * ow + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const a = sd[i00 + ch] + (sd[i10 + ch] - sd[i00 + ch]) * fx, bb = sd[i01 + ch] + (sd[i11 + ch] - sd[i01 + ch]) * fx;
          o[t + ch] = a + (bb - a) * fy;
        }
        o[t + 3] = 255;
      }
    }
    oc.putImageData(od, 0, 0);
    return out;
  }

  // ---------- clean up ----------
  // Enhanced: shading evened out so the paper is white, colour kept. B&W: crisp black text on white.
  function backgroundOf(gray, w, h) {
    const s = Math.max(8, Math.round(Math.min(w, h) / 70)), bw = Math.max(1, Math.ceil(w / s)), bh = Math.max(1, Math.ceil(h / s)), small = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {      // brightest in each 8×8 block
      let mx = 0;
      for (let yy = y * s; yy < Math.min(h, y * s + s); yy++) for (let xx = x * s; xx < Math.min(w, x * s + s); xx++) mx = Math.max(mx, gray[yy * w + xx]);
      small[y * bw + x] = mx;
    }
    const bl = boxBlur(boxBlur(small, bw, bh, 2), bw, bh, 2);
    return { at: (x, y) => { const fx = Math.min(bw - 1, x / s), fy = Math.min(bh - 1, y / s), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
      const a = bl[y0 * bw + x0] + (bl[y0 * bw + x1] - bl[y0 * bw + x0]) * ax, b = bl[y1 * bw + x0] + (bl[y1 * bw + x1] - bl[y1 * bw + x0]) * ax; return a + (b - a) * ay; } };
  }
  function filter(canvas, mode) {
    const w = canvas.width, h = canvas.height;
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    const oc = out.getContext("2d"); oc.drawImage(canvas, 0, 0);
    if (mode === "original") return out;
    const id = oc.getImageData(0, 0, w, h), d = id.data, gray = grayOf(id);
    const bg = backgroundOf(gray, w, h);
    if (mode === "enhanced") {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, f = Math.min(3, 245 / Math.max(40, bg.at(x, y)));
        for (let ch = 0; ch < 3; ch++) { const v = d[i + ch] * f; d[i + ch] = v > 255 ? 255 : 255 * Math.pow(v / 255, 1.25); }
      }
    } else {   // bw
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, r = gray[y * w + x] / Math.max(40, bg.at(x, y)), v = r > 0.78 ? 255 : r < 0.6 ? 0 : Math.round((r - 0.6) / 0.18 * 255);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
    oc.putImageData(id, 0, 0);
    return out;
  }

  // ---------- screen ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, MAX_SRC / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That photo couldn't be opened.")); };
      img.src = url;
    });
  }
  const toFile = (canvas, n) => new Promise(res => canvas.toBlob(b => res(new File([b], "scan-" + n + ".jpg", { type: "image/jpeg" })), "image/jpeg", 0.88));

  // Opens the scanner; resolves with the finished pages (Files), or [] if cancelled.
  function open() {
    return new Promise(resolve => {
      const pages = [];
      let src = null, corners = null, mode = "enhanced", drag = -1, busy = false;
      const el = document.createElement("div");
      el.className = "scan";
      el.innerHTML =
        '<div class="scan-top"><button type="button" class="scan-x" data-s="cancel">Cancel</button><span class="scan-title">Scan</span><span class="scan-count"></span></div>' +
        '<div class="scan-stage"><canvas class="scan-canvas"></canvas><div class="scan-empty"><p>Take a photo of the page. Lay it on a darker surface so its edges stand out.</p><label class="btn primary scan-shoot">Take photo<input type="file" accept="image/*" capture="environment" hidden></label></div></div>' +
        '<div class="scan-bar scan-edit" hidden><div class="segmented scan-modes">' +
          [["enhanced", "Enhanced"], ["bw", "Black & white"], ["original", "Original"]].map(m => '<button type="button" data-mode="' + m[0] + '"' + (m[0] === mode ? ' class="on"' : "") + '>' + m[1] + '</button>').join("") +
        '</div><p class="scan-hint">Drag the corners to the page edges.</p><div class="scan-actions"><label class="btn">Retake<input type="file" accept="image/*" capture="environment" hidden></label><button type="button" class="btn primary" data-s="keep">Keep page</button></div></div>' +
        '<div class="scan-bar scan-done" hidden><div class="scan-thumbs"></div><div class="scan-actions"><label class="btn">+ Add page<input type="file" accept="image/*" capture="environment" hidden></label><button type="button" class="btn primary" data-s="done">Done</button></div></div>';
      document.body.appendChild(el);
      document.body.classList.add("scan-open");
      // Straight to the camera (this runs inside the tap on Scan, so the phone allows it).
      try { el.querySelector(".scan-shoot input").click(); } catch (e) { /* the Take photo button is there */ }
      const cv = el.querySelector(".scan-canvas"), ctx = cv.getContext("2d");
      const show = (sel, on) => { el.querySelector(sel).hidden = !on; };
      const finish = files => { el.remove(); document.body.classList.remove("scan-open"); resolve(files); };
      let fit = { x: 0, y: 0, k: 1 };
      let preview = null;
      const draw = () => {
        if (!src) return;
        const stage = el.querySelector(".scan-stage"), r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
        cv.style.width = r.width + "px"; cv.style.height = r.height + "px";
        const k = Math.min(cv.width / src.width, cv.height / src.height) * 0.94;
        fit = { k: k, x: (cv.width - src.width * k) / 2, y: (cv.height - src.height * k) / 2, dpr: dpr };
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.drawImage(preview || src, fit.x, fit.y, src.width * k, src.height * k);
        const pts = corners.map(p => [fit.x + p[0] * src.width * k, fit.y + p[1] * src.height * k]);
        ctx.fillStyle = "rgba(0,0,0,.35)";
        ctx.beginPath(); ctx.rect(0, 0, cv.width, cv.height);
        ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 3; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath();
        ctx.fill("evenodd");
        ctx.strokeStyle = "#3bc0d4"; ctx.lineWidth = 3 * dpr;
        ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke();
        pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(p[0], p[1], (i === drag ? 16 : 12) * dpr, 0, Math.PI * 2); ctx.fillStyle = "rgba(59,192,212,.35)"; ctx.fill(); ctx.lineWidth = 3 * dpr; ctx.stroke(); });
      };
      // After "Keep page": the finished page, large.
      const drawPage = page => {
        const stage = el.querySelector(".scan-stage"), r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
        cv.style.width = r.width + "px"; cv.style.height = r.height + "px";
        const k = Math.min(cv.width / page.width, cv.height / page.height) * 0.9;
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.drawImage(page, (cv.width - page.width * k) / 2, (cv.height - page.height * k) / 2, page.width * k, page.height * k);
      };
      const at = e => { const r = cv.getBoundingClientRect(), d = fit.dpr || 1; return [(e.clientX - r.left) * d, (e.clientY - r.top) * d]; };
      cv.addEventListener("pointerdown", e => {
        if (!src) return;
        const [px, py] = at(e); let best = -1, bd = 48 * (fit.dpr || 1);
        corners.forEach((p, i) => { const dd = Math.hypot(fit.x + p[0] * src.width * fit.k - px, fit.y + p[1] * src.height * fit.k - py); if (dd < bd) { bd = dd; best = i; } });
        if (best < 0) return;
        drag = best; cv.setPointerCapture(e.pointerId); e.preventDefault(); draw();
      });
      cv.addEventListener("pointermove", e => {
        if (drag < 0) return;
        const [px, py] = at(e);
        corners[drag] = [Math.max(0, Math.min(1, (px - fit.x) / (src.width * fit.k))), Math.max(0, Math.min(1, (py - fit.y) / (src.height * fit.k)))];
        draw();
      });
      const up = () => { if (drag >= 0) { drag = -1; draw(); } };
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      const onResize = () => draw(); window.addEventListener("resize", onResize);
      const thumbs = () => {
        el.querySelector(".scan-count").textContent = pages.length ? pages.length + (pages.length === 1 ? " page" : " pages") : "";
        el.querySelector(".scan-thumbs").innerHTML = pages.map((p, i) => '<div class="scan-thumb"><img src="' + esc(p.url) + '" alt="Page ' + (i + 1) + '"><button type="button" data-del="' + i + '" aria-label="Remove page ' + (i + 1) + '">×</button></div>').join("");
      };
      const takePhoto = async file => {
        if (!file) return;
        try {
          busy = true;
          src = await loadImage(file);
          corners = findCorners(src);
          preview = null;
          show(".scan-empty", false); show(".scan-edit", true); show(".scan-done", false);
          draw();
        } catch (err) { alert(err.message); } finally { busy = false; }
      };
      el.addEventListener("change", e => { const i = e.target; if (i.matches("input[type=file]") && i.files && i.files[0]) { takePhoto(i.files[0]); i.value = ""; } });
      el.addEventListener("click", async e => {
        const m = e.target.closest("[data-mode]");
        if (m) { mode = m.dataset.mode; el.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b === m)); return; }
        const del = e.target.closest("[data-del]");
        if (del) { const p = pages.splice(Number(del.dataset.del), 1)[0]; if (p) URL.revokeObjectURL(p.url); thumbs(); if (!pages.length) { ctx.clearRect(0, 0, cv.width, cv.height); show(".scan-done", false); show(".scan-empty", true); } return; }
        const s = e.target.closest("[data-s]"); if (!s || busy) return;
        if (s.dataset.s === "cancel") { pages.forEach(p => URL.revokeObjectURL(p.url)); window.removeEventListener("resize", onResize); finish([]); }
        if (s.dataset.s === "keep") {
          busy = true; s.disabled = true; s.textContent = "Working…";
          await new Promise(r => setTimeout(r, 30));
          try {
            const page = filter(warp(src, corners), mode);
            const file = await toFile(page, pages.length + 1);
            pages.push({ file: file, url: URL.createObjectURL(file) });
            src = null; drawPage(page);
            show(".scan-edit", false); show(".scan-done", true); thumbs();
          } catch (err) { alert("That page couldn't be finished: " + err.message); }
          finally { busy = false; s.disabled = false; s.textContent = "Keep page"; }
        }
        if (s.dataset.s === "done") { window.removeEventListener("resize", onResize); const files = pages.map(p => p.file); pages.forEach(p => URL.revokeObjectURL(p.url)); finish(files); }
      });
    });
  }

  // Pages (photos) → one PDF File.
  async function toPdf(pages) {
    const pdf = await window.HH_MOD.photosToPdf(pages);
    const bin = atob(pdf.data), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const f = new File([bytes], "Scan.pdf", { type: "application/pdf" });
    f._pages = pages.length;
    return f;
  }
  // "Scan" button in a picker: open the scanner, join the pages into one PDF (even a single page)
  // and hand it to the picker as if it had been picked.
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-file-scan]");
    if (!b) return;
    e.preventDefault();
    const pick = b.closest(".file-pick"), input = pick && pick.querySelector("input[type=file][data-file-scanned]");
    if (!input) return;
    const pages = await open();
    if (!pages.length) return;
    try {
      const dt = new DataTransfer();
      dt.items.add(await toPdf(pages));
      input.files = dt.files;
      input._pages = pages.length;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (err) { alert("The scan couldn't be saved: " + err.message); }
  });

  window.HHScan = { open: open, toPdf: toPdf, _findCorners: findCorners, _warp: warp, _filter: filter };
})();
