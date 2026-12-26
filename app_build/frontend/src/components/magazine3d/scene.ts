/**
 * The 3D magazine: a bound book whose leaves bend and turn. Loaded on demand by Magazine3D.tsx, so three.js reaches
 * only visitors who scroll to it. Units: the page is 1 wide. The book lies in the x/y plane with its spine on x = 0;
 * z points up from the page. The set around it is in set.ts.
 */
import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry,
  DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, NoColorSpace, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial,
  RepeatWrapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type Material, type Side,
} from 'three';
import type { Paint, PrintedPages } from './pages';
import { buildSet, STAND, type Assets } from './set';

export { loadAssets } from './set';

const SEG = 24; // strips across one leaf; enough for a smooth bend
const BLOCK = 0.075; // thickness of the paper between the covers
const BOARD = 0.014; // thickness of a cover
const GAP = 0.0028; // distance between resting leaves
const OVERHANG = 1.018; // covers are a little larger than the pages
const TURN_SECONDS = 1.15;
const PAGE_UNITS = 768; // pages.ts draws on a page this wide, whatever the size of the texture
const NARROW_PX = 560; // below this the camera shows one page at a time
const SIDE_PX = 960; // from here the words stand beside the closed magazine, so it moves to the right
const MOTES = 70;
const INTRO_SECONDS = 4.2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, t: number) => smooth(clamp((t - a) / (b - a), 0, 1));

/** `last` is the last open page: the next step closes the magazine, always with its front to the reader. */
export interface MagazineView { visible: number[]; first: boolean; last: boolean }
export interface MagazineScene {
  step(direction: 1 | -1): void;
  setActive(on: boolean): void;
  dispose(): void;
}
interface Options { pages: PrintedPages; assets: Assets; ratio: number; onView(view: MagazineView): void; onLost(): void }

/** Height of the gentle rise near the spine of an open book, at distance s (0..1) from the spine. */
const swell = (s: number) => Math.sin(Math.PI * Math.pow(s, 0.5)) * 0.028;

export function createMagazine(host: HTMLElement, { pages: printed, assets, ratio, onView, onLost }: Options): MagazineScene {
  const pages = printed.paints;
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  const colour = (name: string) => new Color(token(name));
  const H = ratio;
  const leafCount = pages.length / 2;

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let sharpness = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(sharpness);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(colour('wine-night'));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // shadows are drawn again only while something moves; the still scene reuses them
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.3, 40);
  const book = new Group();
  scene.add(book);

  const disposables: Array<{ dispose(): void }> = [renderer];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };

  const small = host.clientWidth < NARROW_PX;
  const set = buildSet({ scene, renderer, assets, keep, narrow: small, colour, token });
  const textureWidth = small ? 768 : 1024;

  const hide = keep(assets.leather.clone());
  hide.repeat.set(3.4, 4.8);
  const leather = keep(new MeshStandardMaterial({ color: colour('wine-deep'), bumpMap: hide, bumpScale: 1.4, roughnessMap: hide, roughness: 1 }));
  assets.paper.repeat.set(2, 3);

  /* ---------- page textures, painted when first needed ---------- */
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const painted = new Set<number>();
  const pageMaterials: MeshStandardMaterial[] = pages.map((_, i) => keep(new MeshStandardMaterial({
    color: colour(i < 2 || i > pages.length - 3 ? 'wine-deep' : 'sheet'), roughness: 0.93, bumpMap: assets.paper, bumpScale: 0.35, side: (i % 2 === 0 ? FrontSide : BackSide) as Side,
  })));
  const pictureOf = (paint: Paint, isColour: boolean) => {
    const c = document.createElement('canvas');
    c.width = textureWidth;
    c.height = Math.round(textureWidth * H);
    const g = c.getContext('2d')!;
    g.scale(textureWidth / PAGE_UNITS, textureWidth / PAGE_UNITS);
    paint(g, PAGE_UNITS, Math.round(PAGE_UNITS * H));
    const tex = keep(new CanvasTexture(c));
    tex.colorSpace = isColour ? SRGBColorSpace : NoColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };
  const paintPage = (i: number) => {
    if (i < 0 || i >= pages.length || painted.has(i)) return;
    painted.add(i);
    const tex = pictureOf(pages[i]!, true);
    if (i % 2 === 1) { // the back of a leaf is seen from behind, so its picture is mirrored
      tex.wrapS = RepeatWrapping;
      tex.repeat.x = -1;
      tex.offset.x = 1;
    }
    const m = pageMaterials[i]!;
    m.map = tex;
    const surface = i === 0 ? printed.front : undefined;
    if (surface) {
      const feel = pictureOf(surface, false);
      m.bumpMap = m.roughnessMap = m.metalnessMap = feel;
      m.bumpScale = 1.6;
      m.roughness = m.metalness = 1;
    } else if (surface === null) { // a printed photograph under a clear coat
      m.bumpMap = null;
      m.roughness = 0.34;
    }
    m.color.set(colour('white'));
    m.needsUpdate = true;
  };

  /* ---------- leaves ---------- */
  interface Leaf { t: number; wait: number; target: number; group: Group; sheet: BufferGeometry | null }
  const both = (geometry: BufferGeometry, front: Material, back: Material, group: Group) => {
    for (const m of [front, back]) {
      const mesh = new Mesh(geometry, m);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  };

  const sheetGeometry = () => {
    const g = keep(new BufferGeometry());
    const uv = new Float32Array((SEG + 1) * 4);
    const index: number[] = [];
    for (let j = 0; j <= SEG; j++) {
      uv.set([j / SEG, 0, j / SEG, 1], j * 4);
      if (j < SEG) index.push(j * 2, j * 2 + 2, j * 2 + 1, j * 2 + 1, j * 2 + 2, j * 2 + 3);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  };

  const leaves: Leaf[] = [];
  for (let i = 0; i < leafCount; i++) {
    const group = new Group();
    book.add(group);
    const front = pageMaterials[i * 2]!;
    const back = pageMaterials[i * 2 + 1]!;
    if (i === 0 || i === leafCount - 1) {
      const box = new Mesh(keep(new BoxGeometry(OVERHANG, H * OVERHANG, BOARD)), leather);
      box.position.x = OVERHANG / 2;
      box.castShadow = box.receiveShadow = true;
      group.add(box);
      const face = keep(new PlaneGeometry(OVERHANG, H * OVERHANG));
      face.translate(OVERHANG / 2, 0, 0);
      for (const [m, z] of [[front, BOARD / 2 + 0.0008], [back, -BOARD / 2 - 0.0008]] as const) {
        const mesh = new Mesh(face, m);
        mesh.position.z = z;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      leaves.push({ t: 0, wait: 0, target: 0, group, sheet: null });
    } else {
      const sheet = sheetGeometry();
      both(sheet, front, back, group);
      leaves.push({ t: 0, wait: 0, target: 0, group, sheet });
    }
    // sheets change shape every frame; their stored bounds would hide them
    group.traverse((o) => { o.frustumCulled = false; });
  }

  /* ---------- the paper block under the leaves, left and right, and the spine ---------- */
  const edge = document.createElement('canvas');
  edge.width = 256;
  edge.height = 128;
  const eg = edge.getContext('2d')!;
  eg.fillStyle = token('sheet-deep');
  eg.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 1) { // every sheet of the block a slightly different line
    eg.globalAlpha = 0.12 + Math.random() * 0.5;
    eg.fillStyle = token(y % 3 === 0 ? 'copper' : 'sand');
    eg.fillRect(Math.random() * 20 - 10, y, 276, y % 3 === 0 ? 0.6 : 0.4);
  }
  const edgeTexture = keep(new CanvasTexture(edge));
  edgeTexture.colorSpace = SRGBColorSpace;
  edgeTexture.anisotropy = maxAniso;
  const edgeMaterial = keep(new MeshStandardMaterial({ map: edgeTexture, roughness: 1, side: DoubleSide }));

  const blockGeometry = () => {
    // three walls (bottom, top, outer edge) under a curved upper line; the leaves are the lid
    const g = keep(new BufferGeometry());
    const cols = SEG + 1;
    const index: number[] = [];
    for (const wall of [0, 1]) for (let j = 0; j < SEG; j++) {
      const a = wall * cols * 2 + j * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const o = cols * 4;
    index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    g.setAttribute('position', new BufferAttribute(new Float32Array((o + 4) * 3), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array((o + 4) * 2), 2));
    g.setIndex(index);
    return g;
  };
  const blocks = ([1, -1] as const).map((side) => {
    const geometry = blockGeometry();
    const mesh = new Mesh(geometry, edgeMaterial);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    book.add(mesh);
    return { side, geometry, mesh };
  });
  const shapeBlock = ({ side, geometry, mesh }: (typeof blocks)[number], thick: number, open: number) => {
    mesh.visible = thick > 0.001;
    if (!mesh.visible) return;
    const p = geometry.getAttribute('position') as BufferAttribute;
    const uv = geometry.getAttribute('uv') as BufferAttribute;
    const put = (k: number, x: number, y: number, z: number, u: number) => {
      p.setXYZ(k, x, y, z);
      uv.setXY(k, u, (z - BOARD) / BLOCK);
    };
    const inset = 0.99;
    let k = 0;
    for (const y of [-H / 2, H / 2]) for (let j = 0; j <= SEG; j++) {
      const s = j / SEG;
      put(k++, side * s * inset, y * 0.995, BOARD, s);
      put(k++, side * s * inset, y * 0.995, BOARD + thick + swell(s) * open, s);
    }
    for (const y of [-H / 2, H / 2]) {
      put(k++, side * inset, y * 0.995, BOARD, y);
      put(k++, side * inset, y * 0.995, BOARD + thick, y);
    }
    p.needsUpdate = uv.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  // a rounded leather spine
  const spine = new Mesh(keep(new CylinderGeometry(0.5, 0.5, H * OVERHANG, 20)), leather);
  spine.castShadow = spine.receiveShadow = true;
  book.add(spine);

  // a satin ribbon that hangs out of the foot of the magazine
  const ribbonGeometry = keep(new PlaneGeometry(1, 1, 1, 20));
  const ribbon = new Mesh(ribbonGeometry, keep(new MeshStandardMaterial({ color: colour('gold-soft'), roughness: 0.38, metalness: 0.15, side: DoubleSide })));
  ribbon.castShadow = ribbon.receiveShadow = true;
  ribbon.frustumCulled = false;
  book.add(ribbon);
  const shapeRibbon = (x: number, z: number, standing: number) => {
    const foot = -H / 2;
    // standing: falls straight down over the ledge; lying: curls to the table
    const path = new CatmullRomCurve3([
      new Vector3(x, foot + 0.12, z), new Vector3(x, foot - 0.02, z),
      new Vector3(x + 0.012, foot - 0.07 - standing * 0.02, z * 0.62), new Vector3(x + 0.03, foot - 0.15, 0.012 + standing * 0.03), new Vector3(x + 0.075, foot - 0.27, 0.006 + standing * 0.05),
    ]);
    const p = ribbonGeometry.getAttribute('position') as BufferAttribute;
    for (let j = 0; j <= 20; j++) {
      const at = path.getPoint(j / 20);
      p.setXYZ(j * 2, at.x - 0.013, at.y, at.z);
      p.setXYZ(j * 2 + 1, at.x + 0.013, at.y - (j === 20 ? 0.02 : 0), at.z + 0.002);
    }
    p.needsUpdate = true;
    ribbonGeometry.computeVertexNormals();
  };

  /* ---------- dust in the light ---------- */
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const dg = dot.getContext('2d')!;
  const glow = dg.createRadialGradient(16, 16, 0, 16, 16, 16);
  const gold = token('gold-light');
  glow.addColorStop(0, gold);
  glow.addColorStop(1, `${gold}00`); // the same gold, fully clear ('transparent' would fade through grey)
  dg.fillStyle = glow;
  dg.fillRect(0, 0, 32, 32);
  const dotTexture = keep(new CanvasTexture(dot));
  dotTexture.colorSpace = SRGBColorSpace;
  const moteSpots = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) moteSpots.set([(Math.random() - 0.5) * 4.4, Math.random() * 3.4 - 1.6, Math.random() * 2], i * 3);
  const moteGeometry = keep(new BufferGeometry());
  moteGeometry.setAttribute('position', new BufferAttribute(moteSpots, 3));
  const motes = new Points(moteGeometry, keep(new PointsMaterial({ map: dotTexture, size: 0.022, transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending })));
  motes.frustumCulled = false;
  scene.add(motes);

  /* ---------- state ---------- */
  let page = 0; // the page in focus: 0 is the front cover
  let narrow = false;
  let aspect = 1;
  let side = false;
  const orbit = { x: 0, y: 0, tx: 0, ty: 0 }; // from the mouse: a nudge on hover, a real turn while dragging
  let shift = -0.5;
  let standing = 1;
  let standingSpeed = 0;
  let clock = 0;
  let intro = 0; // seconds of the opening camera move already played
  /** Where the camera is, eased towards where it should be: x, y, z of what it looks at, tilt, turn, distance, side shift. */
  const shot = { now: [0, 0, 0, 0, 0, 0, 0], speed: [0, 0, 0, 0, 0, 0, 0], set: false };
  /** The last stop: the final printed page, or the spread it is on. The back cover is never turned to the reader. */
  const lastPage = () => (narrow ? pages.length - 3 : pages.length - 2);
  const turned = () => (page + 1) >> 1;
  const closed = () => page === 0;

  const announce = () => {
    const k = turned();
    const visible = closed() || narrow ? [page] : [k * 2 - 1, k * 2].filter((p) => p < pages.length - 2);
    onView({ visible, first: page === 0, last: page === lastPage() });
  };
  const paintNear = (reach: number) => { for (let i = turned() * 2 - reach; i <= turned() * 2 + reach; i++) paintPage(i); };
  let ahead = 0;
  /** The open pages at once; the ones after them when the turn is over, so the turn itself stays smooth. */
  const paintAhead = () => {
    paintNear(1);
    window.clearTimeout(ahead);
    ahead = window.setTimeout(() => paintNear(3), TURN_SECONDS * 1000 + 250);
  };
  const step = (direction: 1 | -1) => {
    let next = narrow ? page + direction : (turned() + direction) * 2;
    // one page at a time: the plain insides of the covers are not worth a stop
    if (next === 1) next += direction;
    const from = turned();
    page = next < 0 || next > lastPage() ? 0 : next;
    leaves.forEach((l, i) => {
      l.target = i < turned() ? 1 : 0;
      // when the whole magazine closes, the pages fall one after the other
      l.wait = page === 0 && i < from ? (from - 1 - i) * 0.07 : 0;
    });
    intro = INTRO_SECONDS;
    paintAhead();
    announce();
  };

  /* ---------- shaping ---------- */
  const shape = () => {
    const eased = leaves.map((l) => smooth(l.t));
    const first = eased[0]!;
    const open = first;
    const inner = eased.slice(1, -1);
    const share = inner.length ? inner.reduce((a, b) => a + b, 0) / inner.length : 0;
    // a page in the air belongs to neither pile
    const pile = (part: (t: number) => number) => (inner.length ? (BLOCK * inner.reduce((a, t) => a + part(t), 0)) / inner.length : 0);
    const right = inner.length ? pile((t) => 1 - ramp(0, 0.5, t)) : BLOCK;
    const left = pile((t) => ramp(0.5, 1, t));
    const top = BOARD + BLOCK + leafCount * GAP + BOARD / 2;

    leaves.forEach((leaf, i) => {
      const t = eased[i]!;
      const angle = Math.PI * t;
      if (!leaf.sheet) {
        // a cover: stiff. The hinge slides down (front cover) or up (back cover) while it is clear of the pages.
        leaf.group.rotation.y = -angle;
        leaf.group.position.z = i === 0 ? top + (BOARD / 2 - top) * ramp(0.35, 1, t) : BOARD / 2 + (top - BOARD / 2) * ramp(0, 0.65, t);
        return;
      }
      const zRight = BOARD + right + (leafCount - 1 - i) * GAP;
      const zLeft = BOARD + left + i * GAP;
      const hinge = zRight + (zLeft - zRight) * t;
      const lift = Math.sin(angle);
      const flat = Math.abs(Math.cos(angle));
      const p = leaf.sheet.getAttribute('position') as BufferAttribute;
      let x = -0.002 * Math.cos(angle); // the two sides meet without a gap at the fold
      let z = 0;
      for (let j = 0; j <= SEG; j++) {
        const s = j / SEG;
        const zz = hinge + z + swell(s) * open * flat;
        p.setXYZ(j * 2, x, -H / 2, zz);
        p.setXYZ(j * 2 + 1, x, H / 2, zz);
        // the free edge trails behind the part near the spine
        const a = angle - (s - 0.4) * 1.15 * lift;
        x += Math.cos(a) / SEG;
        z += Math.sin(a) / SEG;
      }
      p.needsUpdate = true;
      leaf.sheet.computeVertexNormals();
    });
    shapeBlock(blocks[0]!, right, open);
    shapeBlock(blocks[1]!, left, open);
    // a side with no pages left has no edge to show
    blocks[0]!.mesh.visible = right > 0.0005;
    blocks[1]!.mesh.visible = left > 0.0005;

    const shut = 1 - first;
    const height = (top + BOARD / 2) * Math.max(0.12, shut);
    spine.scale.set(0.03, 1, height);
    spine.position.set(-0.002, 0, height / 2);
    shapeRibbon(0.2 * (1 - 2 * smooth(share)), BOARD + Math.max(right, left) * 0.6, standing);
  };

  /** Lays the book on the table (0) or stands it on the stand (1). */
  const place = () => {
    const s = standing;
    const lean = STAND.lean * s;
    const half = (H * OVERHANG) / 2;
    const footY = -half + (STAND.y + half) * s;
    const footZ = STAND.z * ramp(0, 0.5, s) + Math.sin(Math.PI * s) * 0.1;
    book.rotation.x = lean;
    book.position.set(shift, footY + Math.cos(lean) * half, footZ + Math.sin(lean) * half);
  };

  const spring = (dt: number, want: number[], w: number) => {
    for (let i = 0; i < want.length; i++) {
      if (!shot.set) { shot.now[i] = want[i]!; continue; }
      const a = (want[i]! - shot.now[i]!) * w * w - 2 * w * shot.speed[i]!;
      shot.speed[i]! += a * dt;
      shot.now[i]! += shot.speed[i]! * dt;
    }
    shot.set = true;
  };

  const frame = (dt: number) => {
    clock += dt;
    let moving = false;
    for (const l of leaves) {
      if (l.t === l.target) continue;
      moving = true;
      if (l.wait > 0) { l.wait -= dt; continue; }
      const d = dt / TURN_SECONDS;
      l.t = l.target > l.t ? Math.min(l.target, l.t + d) : Math.max(l.target, l.t - d);
    }

    const k = 1 - Math.exp(-dt * 5);
    const shut = closed();
    const wantShift = page === 0 ? -0.5 : narrow ? (page % 2 === 0 ? -0.5 : 0.5) : 0;
    shift += (wantShift - shift) * k;
    const w = 3.6;
    standingSpeed += (((shut ? 1 : 0) - standing) * w * w - 2 * w * standingSpeed) * dt;
    standing = clamp(standing + standingSpeed * dt, 0, 1);
    if (moving || Math.abs(standingSpeed) > 0.001 || Math.abs(wantShift - shift) > 0.001) {
      shape();
      renderer.shadowMap.needsUpdate = true;
    }
    place();

    orbit.x += (orbit.tx - orbit.x) * k;
    orbit.y += (orbit.ty - orbit.y) * k;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const fit = (wide: number, tall: number) => Math.max(tall / 2 / half, wide / 2 / (half * aspect));
    const want = shut
      ? [0, STAND.y + 0.2, side ? 0.74 : 0.7, 1.45, 0.3, fit(small ? 1.62 : 2.05, H * (side ? 1.42 : 1.62)), side ? 0.17 : 0]
      : [0, narrow ? -0.08 : -0.13, 0.05, 0.42, 0, fit(narrow ? 1.16 : 2.5, H * (narrow ? 1.28 : 1.36)), 0];
    if (intro < INTRO_SECONDS && shut) {
      // opening shot: close on the gold of the cover, then the camera draws back
      intro += dt;
      const e = 1 - smooth(clamp(intro / INTRO_SECONDS, 0, 1));
      want[2]! += e * 0.1;
      want[3]! -= e * 0.22;
      want[4]! += e * 0.75;
      want[5]! *= 1 - e * 0.52;
      want[6]! *= 1 - e * 0.4;
      shot.set = false;
    }
    spring(dt, want, 2.6);
    const [tx, ty, tz, tilt, az, distance, aside] = shot.now as [number, number, number, number, number, number, number];
    const phi = clamp(tilt + orbit.y + Math.sin(clock * 0.31) * 0.008, 0.05, 1.52);
    const theta = az + orbit.x + Math.sin(clock * 0.23) * (shut ? 0.03 : 0.006);
    camera.position.set(
      tx + distance * Math.sin(phi) * Math.sin(theta),
      ty - distance * Math.sin(phi) * Math.cos(theta),
      Math.max(0.12, tz + distance * Math.cos(phi)),
    );
    // upright at every tilt, from level with the table to straight above it
    camera.up.set(-Math.cos(phi) * Math.sin(theta), Math.cos(phi) * Math.cos(theta), Math.sin(phi));
    camera.lookAt(tx, ty, tz);
    camera.setViewOffset(aspect, 1, -aside * aspect, side ? 0 : 0.075, aspect, 1); // on small screens, above the buttons

    for (let i = 0; i < MOTES; i++) {
      let z = moteSpots[i * 3 + 2]! + dt * (0.012 + (i % 5) * 0.006);
      if (z > 2) z = 0;
      moteSpots[i * 3 + 2] = z;
      moteSpots[i * 3] = moteSpots[i * 3]! + Math.sin(clock * 0.4 + i) * dt * 0.02;
    }
    moteGeometry.getAttribute('position').needsUpdate = true;
    motes.material.opacity = 0.18 + 0.45 * standing; // not over the words
    set.update(clock, 1 - standing, camera);
    renderer.render(scene, camera);
  };

  /* ---------- running only while on screen ---------- */
  let raf = 0;
  let then = 0;
  let frames = 0;
  let spent = 0;
  /** If this machine cannot keep up, use fewer pixels and drop the lamp's own shadows. */
  const watchSpeed = (seconds: number) => {
    spent += seconds;
    if (++frames < 45) return;
    if (spent / frames > 1 / 48) {
      set.simplify();
      renderer.shadowMap.needsUpdate = true;
      if (sharpness > 1.25) {
        sharpness = Math.max(1.25, sharpness * 0.75);
        renderer.setPixelRatio(sharpness);
        resize();
      }
    }
    frames = spent = 0;
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = then ? Math.min(0.05, (now - then) / 1000) : 0;
    if (then) watchSpeed((now - then) / 1000);
    then = now;
    frame(dt);
  };
  const setActive = (on: boolean) => {
    if (on === !!raf) return;
    if (on) { then = 0; raf = requestAnimationFrame(loop); } else { cancelAnimationFrame(raf); raf = 0; }
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    side = w >= SIDE_PX;
    const now = w < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      if (!closed()) page = narrow ? Math.min(page, lastPage()) : turned() * 2;
      announce();
    }
    frame(0);
  };

  /* ---------- pointer: click or swipe turns, mouse moves the camera a little, dragging walks around the closed magazine ---------- */
  let down: { x: number; y: number; id: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      const r = canvas.getBoundingClientRect();
      if (down && closed()) {
        orbit.tx = clamp((down.x - e.clientX) * 0.004, -1.1, 1.1);
        orbit.ty = clamp((down.y - e.clientY) * 0.003, -0.6, 0.06);
      } else {
        orbit.tx = ((e.clientX - r.left) / r.width - 0.5) * -0.16;
        orbit.ty = ((e.clientY - r.top) / r.height - 0.5) * -0.08;
      }
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!down || down.id !== e.pointerId) return;
    const dx = e.clientX - down.x;
    down = null;
    const spun = closed() && e.pointerType === 'mouse';
    if (spun) orbit.tx = orbit.ty = 0;
    if (Math.abs(dx) < 8) {
      const r = canvas.getBoundingClientRect();
      step(page === 0 ? 1 : e.clientX > r.left + r.width / 2 ? 1 : -1);
    } else if (!spun && Math.abs(dx) > 36) step(dx < 0 ? 1 : -1);
  };
  const onCancel = () => { down = null; orbit.tx = orbit.ty = 0; };
  const onLeave = () => { if (!down) orbit.tx = orbit.ty = 0; };
  const onContextLost = (e: Event) => { e.preventDefault(); setActive(false); onLost(); };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('webglcontextlost', onContextLost);

  paintNear(3);
  shape();
  const watcher = new ResizeObserver(resize);
  watcher.observe(host);
  resize();
  announce();

  return {
    step,
    setActive,
    dispose() {
      setActive(false);
      window.clearTimeout(ahead);
      watcher.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      Object.values(assets).forEach((t: { dispose(): void }) => t.dispose());
      disposables.reverse().forEach((d) => d.dispose());
      canvas.remove();
    },
  };
}
