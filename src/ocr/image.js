// Page clean-up before reading: load, rotate, find the paper, straighten, remove shadows.
// Everything runs on the phone with plain canvas code (no extra library).
const MAX_SIDE = 2200;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const pixels = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
const wholePage = (c) => [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]];

export async function loadImage(file) {
  let img;
  try {
    img = await createImageBitmap(file, { imageOrientation: 'from-image' }); // follows the camera's rotation tag
  } catch {
    const url = URL.createObjectURL(file);
    try {
      img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('This file is not a readable image.'));
        el.src = url;
      });
    } finally { URL.revokeObjectURL(url); }
  }
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const out = makeCanvas(img.width * k, img.height * k);
  out.getContext('2d').drawImage(img, 0, 0, out.width, out.height);
  img.close?.();
  return out;
}

export function rotate(canvas, quarterTurns) {
  const q = ((quarterTurns % 4) + 4) % 4;
  if (!q) return canvas;
  const out = q % 2 ? makeCanvas(canvas.height, canvas.width) : makeCanvas(canvas.width, canvas.height);
  const ctx = out.getContext('2d');
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((q * Math.PI) / 2);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

function toGray(rgba, n) {
  const g = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  return g;
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / n;
      sum += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (const v of gray) hist[v]++;
  const total = hist.reduce((s, c, v) => s + c * v, 0);
  let below = 0; let sumBelow = 0; let best = 0; let level = 128;
  for (let v = 0; v < 256; v++) {
    below += hist[v];
    if (!below) continue;
    const above = gray.length - below;
    if (!above) break;
    sumBelow += v * hist[v];
    const gap = sumBelow / below - (total - sumBelow) / above;
    const score = below * above * gap * gap;
    if (score > best) { best = score; level = v; }
  }
  return level;
}

// Largest connected bright (or dark) area and its four extreme corners.
function largestBlob(mask, w, h) {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let best = null;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || seen[start]) continue;
    let top = 0; let area = 0;
    let tl = [0, 0, Infinity]; let tr = [0, 0, -Infinity]; let br = [0, 0, -Infinity]; let bl = [0, 0, Infinity];
    const visit = (i) => { if (mask[i] && !seen[i]) { seen[i] = 1; stack[top++] = i; } };
    visit(start);
    while (top) {
      const i = stack[--top];
      const x = i % w; const y = (i / w) | 0;
      area++;
      if (x + y < tl[2]) tl = [x, y, x + y];
      if (x + y > br[2]) br = [x, y, x + y];
      if (x - y > tr[2]) tr = [x, y, x - y];
      if (x - y < bl[2]) bl = [x, y, x - y];
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    if (!best || area > best.area) best = { area, quad: [tl, tr, br, bl] };
  }
  return best;
}

export function quadArea(quad) {
  return Math.abs(quad.reduce((s, [x, y], i) => { const [x2, y2] = quad[(i + 1) % 4]; return s + x * y2 - x2 * y; }, 0)) / 2;
}

// True when the four corners make a sensible page outline.
export function quadIsValid(quad, canvas) {
  if (quadArea(quad) < 0.05 * canvas.width * canvas.height) return false;
  const turns = quad.map((a, i) => {
    const b = quad[(i + 1) % 4]; const c = quad[(i + 2) % 4];
    return Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
  });
  return turns.every((s) => s === turns[0]);
}

// Corners of the paper [top-left, top-right, bottom-right, bottom-left]; the whole image if none is found.
export function findPage(canvas) {
  const { width: W, height: H } = canvas;
  const k = Math.min(1, 420 / Math.max(W, H));
  const w = Math.max(8, Math.round(W * k)); const h = Math.max(8, Math.round(H * k));
  const small = makeCanvas(w, h);
  small.getContext('2d').drawImage(canvas, 0, 0, w, h);
  let g = boxBlur(toGray(pixels(small), w * h), w, h, 2);
  g = boxBlur(g, w, h, Math.max(3, Math.round(Math.min(w, h) / 40)));
  const level = otsu(g);
  for (const bright of [true, false]) {
    const blob = largestBlob(g.map((v) => ((v > level) === bright ? 1 : 0)), w, h);
    if (!blob) continue;
    const share = blob.area / (w * h);
    if (share < 0.2 || share > 0.97) continue;
    const quad = blob.quad.map(([x, y]) => [x / k, y / k]);
    const sides = quad.map((p, i) => Math.hypot(p[0] - quad[(i + 1) % 4][0], p[1] - quad[(i + 1) % 4][1]));
    if (quadArea(quad) / (W * H) < 0.2 || Math.min(...sides) < Math.min(W, H) * 0.15) continue;
    return quad;
  }
  return wholePage(canvas);
}
export const fullQuad = wholePage;

// Solves the 8 numbers that map a flat page onto the four photographed corners.
function perspective(from, to) {
  const A = []; const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]; const [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    const d = A[c][c] || 1e-12;
    for (let r = c + 1; r < 8; r++) {
      const f = A[r][c] / d;
      for (let j = c; j < 8; j++) A[r][j] -= f * A[c][j];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(8).fill(0);
  for (let r = 7; r >= 0; r--) {
    let s = b[r];
    for (let j = r + 1; j < 8; j++) s -= A[r][j] * x[j];
    x[r] = s / (A[r][r] || 1e-12);
  }
  return x;
}

// Cuts out the page and makes it flat and upright.
export function straighten(canvas, quad) {
  const [tl, tr, br, bl] = quad;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let w = Math.max(dist(tl, tr), dist(bl, br));
  let h = Math.max(dist(tl, bl), dist(tr, br));
  const long = Math.max(w, h);
  const k = long > MAX_SIDE ? MAX_SIDE / long : Math.min(3, Math.max(1, 1800 / long));
  w = Math.max(16, Math.round(w * k)); h = Math.max(16, Math.round(h * k));
  const m = perspective([[0, 0], [w, 0], [w, h], [0, h]], quad);
  const W = canvas.width; const H = canvas.height; const src = pixels(canvas);
  const out = makeCanvas(w, h); const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h); const dst = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = m[6] * x + m[7] * y + 1;
      const u = Math.min(W - 1.001, Math.max(0, (m[0] * x + m[1] * y + m[2]) / q));
      const v = Math.min(H - 1.001, Math.max(0, (m[3] * x + m[4] * y + m[5]) / q));
      const x0 = u | 0; const y0 = v | 0; const fx = u - x0; const fy = v - y0;
      const a = (y0 * W + x0) * 4; const c = a + W * 4; const o = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        dst[o + ch] = (src[a + ch] * (1 - fx) + src[a + 4 + ch] * fx) * (1 - fy) + (src[c + ch] * (1 - fx) + src[c + 4 + ch] * fx) * fy;
      }
      dst[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

// Removes shadows and grain and deepens the text. Used for the offline reader.
export function cleanPage(canvas) {
  const w = canvas.width; const h = canvas.height;
  let g = toGray(pixels(canvas), w * h);
  const soft = boxBlur(g, w, h, 1);
  let noise = 0; let n = 0;
  for (let i = 0; i < g.length; i += 7) { noise += Math.abs(g[i] - soft[i]); n++; }
  noise /= n;
  if (noise > 4) g = boxBlur(soft, w, h, noise > 9 ? 2 : 1);

  // estimate the paper brightness from a small copy (local maximum, then blur)
  const k = Math.min(1, 360 / Math.max(w, h));
  const sw = Math.max(8, Math.round(w * k)); const sh = Math.max(8, Math.round(h * k));
  const small = makeCanvas(sw, sh);
  small.getContext('2d').drawImage(canvas, 0, 0, sw, sh);
  const s = toGray(pixels(small), sw * sh);
  const r = Math.max(2, Math.round(Math.min(sw, sh) / 28));
  const rowMax = new Uint8Array(sw * sh); const paper = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let mx = 0;
    for (let d = -r; d <= r; d++) mx = Math.max(mx, s[y * sw + Math.min(sw - 1, Math.max(0, x + d))]);
    rowMax[y * sw + x] = mx;
  }
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let mx = 0;
    for (let d = -r; d <= r; d++) mx = Math.max(mx, rowMax[Math.min(sh - 1, Math.max(0, y + d)) * sw + x]);
    paper[y * sw + x] = mx;
  }
  const smooth = boxBlur(paper, sw, sh, r);
  const pc = small.getContext('2d'); const pi = pc.createImageData(sw, sh);
  for (let i = 0; i < sw * sh; i++) { pi.data[i * 4] = pi.data[i * 4 + 1] = pi.data[i * 4 + 2] = smooth[i]; pi.data[i * 4 + 3] = 255; }
  pc.putImageData(pi, 0, 0);
  const big = makeCanvas(w, h);
  big.getContext('2d').drawImage(small, 0, 0, w, h);
  const light = pixels(big);

  const flat = new Uint8Array(w * h); const hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) { flat[i] = Math.min(255, (g[i] / Math.max(40, light[i * 4])) * 255); hist[flat[i]]++; }
  let ink = 0;
  for (let v = 0, c = 0; v < 256; v++) { c += hist[v]; if (c >= w * h * 0.01) { ink = v; break; } }
  const range = Math.max(30, 225 - ink);
  const out = makeCanvas(w, h); const ctx = out.getContext('2d'); const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    let v = Math.min(255, Math.max(0, ((flat[i] - ink) / range) * 255));
    if (v > 185) v = 255;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export const toJpeg = (canvas, quality = 0.92) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the picture.'))), 'image/jpeg', quality));
