/**
 * Draws the surfaces of the 3D magazine's evening scene (src/components/magazine3d) into public/art/magazine.
 * They are computed from noise, so there is no outside artwork to license. Run: node scripts/make-magazine-textures.mjs
 *
 *   wood.webp          colour of the walnut table (planks run left to right)
 *   wood-surface.webp  R = height, G = roughness, B = metalness of the same table
 *   leather.webp       R = height, G = roughness, B = metalness; tiles
 *   paper.webp         height of the paper fibres; tiles
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve(import.meta.dirname, '../public/art/magazine');
mkdirSync(OUT, { recursive: true });

const hash = (x, y, s) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const fade = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (a, b, v) => fade(clamp((v - a) / (b - a)));
/** Value noise; px and py make it repeat after that many cells. */
const noise = (x, y, s, px = 1e6, py = 1e6) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = fade(x - x0), fy = fade(y - y0);
  const at = (i, j) => hash(((i % px) + px) % px, ((j % py) + py) % py, s);
  return mix(mix(at(x0, y0), at(x0 + 1, y0), fx), mix(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
};
const fbm = (x, y, s, o = 4) => {
  let v = 0, a = 0.5;
  for (let i = 0; i < o; i++) { v += a * noise(x, y, s + i); x *= 2.03; y *= 2.03; a *= 0.5; }
  return v;
};
const save = (buf, size, name, quality) => sharp(buf, { raw: { width: size, height: size, channels: 3 } }).webp({ quality }).toFile(path.join(OUT, name));

/* ---------- walnut ---------- */
{
  const N = 2048, PLANKS = 5;
  const col = Buffer.alloc(N * N * 3), sur = Buffer.alloc(N * N * 3);
  const dark = [38, 19, 12], mid = [92, 50, 28], light = [146, 88, 50];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, p = Math.floor(v * PLANKS), f = v * PLANKS - p, s = p * 97 + 11;
    const wander = (fbm(u * 2.2 + p * 7, v * 5, s) - 0.5) * 0.34 + (fbm(u * 9, v * 14, s + 5, 3) - 0.5) * 0.05;
    const ringPos = (f + wander) * (5 + hash(p, 1, 3) * 4);
    const ring = ringPos - Math.floor(ringPos);
    const rings = step(0, 0.72, ring) * (1 - step(0.86, 1, ring));
    const fibre = noise(u * 26, v * 900, s + 9) * 0.6 + noise(u * 70, v * 1500, s + 10) * 0.4;
    const pore = step(0.8, 0.95, noise(u * 60, v * 760, s + 20)) * (0.35 + 0.65 * rings);
    const cloud = fbm(u * 3, v * 9, s + 30);
    let t = clamp(0.2 + rings * 0.36 + (fibre - 0.5) * 0.36 + (cloud - 0.47) * 0.8 + (hash(p, 2, 8) - 0.5) * 0.18);
    const edge = Math.min(f, 1 - f) * (N / PLANKS); // pixels from the joint
    const joint = 1 - step(1.2, 5, edge);
    t *= 1 - pore * 0.62;
    const i = (y * N + x) * 3;
    for (let c = 0; c < 3; c++) {
      const w = t < 0.5 ? mix(dark[c], mid[c], t * 2) : mix(mid[c], light[c], t * 2 - 1);
      col[i + c] = clamp(w * (1 - joint * 0.85), 0, 255);
    }
    sur[i] = clamp(0.62 + (fibre - 0.5) * 0.2 - pore * 0.35 - joint * 0.6) * 255;
    const wear = fbm(u * 6, v * 6, 71);
    sur[i + 1] = clamp(0.36 + (wear - 0.47) * 0.5 + pore * 0.25 + joint * 0.4 + (fibre - 0.5) * 0.1) * 255;
  }
  await save(col, N, 'wood.webp', 80);
  await sharp(sur, { raw: { width: N, height: N, channels: 3 } }).resize(1024, 1024).webp({ quality: 72 }).toFile(path.join(OUT, 'wood-surface.webp'));
}

/* ---------- leather: cells of a worley pattern with soft creases ---------- */
{
  const N = 512, CELLS = 44;
  const out = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wx = (noise((x / N) * 12, (y / N) * 12, 5, 12, 12) - 0.5) * 0.9, wy = (noise((x / N) * 12, (y / N) * 12, 6, 12, 12) - 0.5) * 0.9;
    const cx = (x / N) * CELLS + wx, cy = (y / N) * CELLS + wy, ix = Math.floor(cx), iy = Math.floor(cy);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = ix + i, gy = iy + j, m = (n) => ((n % CELLS) + CELLS) % CELLS;
      const d = Math.hypot(gx + 0.15 + hash(m(gx), m(gy), 1) * 0.7 - cx, gy + 0.15 + hash(m(gx), m(gy), 2) * 0.7 - cy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const pebble = step(0, 0.34, b - a) * (1 - a * 0.35);
    const h = clamp(0.2 + pebble * 0.55 + (noise((x / N) * 128, (y / N) * 128, 8, 128, 128) - 0.5) * 0.12);
    const i = (y * N + x) * 3;
    out[i] = h * 255;
    out[i + 1] = clamp(0.74 - pebble * 0.2) * 255;
  }
  await save(out, N, 'leather.webp', 82);
}

/* ---------- paper ---------- */
{
  const N = 512;
  const out = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const h = 0.5 + (noise(u * 128, v * 64, 1, 128, 64) - 0.5) * 0.4 + (noise(u * 48, v * 160, 2, 48, 160) - 0.5) * 0.35 + (noise(u * 256, v * 256, 3, 256, 256) - 0.5) * 0.3;
    out.fill(clamp(h) * 255, (y * N + x) * 3, (y * N + x) * 3 + 3);
  }
  await save(out, N, 'paper.webp', 70);
}

/* ---------- the view behind the table: the site's own riverside palace at dusk, out of focus ---------- */
{
  const W = 1600, H = 720;
  const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`);
  const art = sharp(path.resolve(OUT, '../page-genre-geet.svg'), { density: 200 });
  const meta = await art.metadata();
  const palace = await art.extract({ left: Math.round(meta.width * 0.06), top: Math.round(meta.height * 0.1), width: Math.round(meta.width * 0.475), height: Math.round(meta.height * 0.47) })
    .resize(W, H, { fit: 'cover' }).greyscale().linear(1.75, -165).toColourspace('srgb').png().toBuffer();
  const dusk = svg(`<defs><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1030"/><stop offset=".34" stop-color="#5b2140"/><stop offset=".62" stop-color="#c9602f"/><stop offset=".8" stop-color="#f0a04a"/><stop offset=".84" stop-color="#7a3426"/><stop offset="1" stop-color="#2a0f18"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#d)"/>`);
  let lights = '', seed = 1;
  const r = () => hash(seed++, 3, 99);
  const tint = ['#ffd58a', '#ffb452', '#ff8f3a', '#ffe3ae', '#f0705a'];
  for (let i = 0; i < 46; i++) {
    const x = r() * W, y = H * (0.5 + r() * 0.42), size = 9 + r() * 30, c = tint[Math.floor(r() * 5)], o = 0.14 + r() * 0.42;
    lights += `<circle cx="${x}" cy="${y}" r="${size}" fill="${c}" opacity="${o}"/><circle cx="${x}" cy="${y}" r="${size - 1}" fill="none" stroke="${c}" stroke-width="2" opacity="${o * 0.7}"/>`;
  }
  const scene = await sharp(dusk).composite([{ input: palace, blend: 'multiply' }]).png().toBuffer();
  const soft = await sharp(scene).blur(8).png().toBuffer();
  const bokeh = await sharp(svg(lights)).blur(1.4).png().toBuffer();
  await sharp(soft).composite([{ input: bokeh, blend: 'screen' }]).webp({ quality: 72 }).toFile(path.join(OUT, 'dusk.webp'));
}
