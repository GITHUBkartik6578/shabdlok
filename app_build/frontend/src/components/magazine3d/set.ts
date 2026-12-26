/**
 * The evening set around the 3D magazine: walnut table, book stand, brass lamp with a live flame, ink pot and quill,
 * marigolds, the palace at dusk out of focus, and the lights. The table top is z = 0 and the reader looks from -y.
 */
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, LatheGeometry, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, MirroredRepeatWrapping, NoColorSpace, Object3D, PlaneGeometry, PMREMGenerator, PointLight, RepeatWrapping,
  Scene, ShaderMaterial, SphereGeometry, SpotLight, SRGBColorSpace, TextureLoader, TubeGeometry, CatmullRomCurve3, Vector2, Vector3,
  type BufferGeometry, type Camera, type Material, type Texture, type WebGLRenderer,
} from 'three';

export type Keep = <T extends { dispose(): void }>(x: T) => T;
export interface Assets { wood: Texture; woodSurface: Texture; leather: Texture; paper: Texture; dusk: Texture }

export async function loadAssets(): Promise<Assets> {
  const loader = new TextureLoader();
  const load = async (name: string, colour: boolean, wrap: Texture['wrapS']) => {
    const t = await loader.loadAsync(`/art/magazine/${name}.webp`);
    t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
    t.wrapS = t.wrapT = wrap;
    return t;
  };
  const [wood, woodSurface, leather, paper, dusk] = await Promise.all([
    load('wood', true, MirroredRepeatWrapping), load('wood-surface', false, MirroredRepeatWrapping),
    load('leather', false, RepeatWrapping), load('paper', false, RepeatWrapping), load('dusk', true, MirroredRepeatWrapping),
  ]);
  return { wood, woodSurface, leather, paper, dusk };
}

/** Where the closed magazine stands: the front of the ledge, and how far it leans back from flat (radians). */
export const STAND = { y: 0.84, z: 0.075, lean: 1.27 };

interface SetOptions {
  scene: Scene; renderer: WebGLRenderer; assets: Assets; keep: Keep; narrow: boolean;
  colour(name: string): Color; token(name: string): string;
}

export interface EveningSet {
  /** `open` is 0 while the magazine stands closed and 1 while it lies open. */
  update(clock: number, open: number, camera: Camera): void;
  /** Drops the dearest effect on slow machines. */
  simplify(): void;
}

export function buildSet({ scene, renderer, assets, keep, narrow, colour, token }: SetOptions): EveningSet {
  const canvasTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, isColour = true) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!);
    const t = keep(new CanvasTexture(c));
    t.colorSpace = isColour ? SRGBColorSpace : NoColorSpace;
    return t;
  };
  const solid = (geometry: BufferGeometry, material: Material, parent: Object3D = scene) => {
    const m = new Mesh(keep(geometry), material);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  /* ---------- what the metal and lacquer reflect: a dark room, a window and a few lamps ---------- */
  {
    const room = new Scene();
    const box = keep(new BoxGeometry(1, 1, 1));
    const panel = (name: string, power: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, side?: typeof BackSide) => {
      const m = new Mesh(box, keep(new MeshBasicMaterial({ color: colour(name).multiplyScalar(power), ...(side !== undefined ? { side } : {}) })));
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      room.add(m);
    };
    panel('wine-dark', 0.5, 0, 0, 0, 20, 20, 20, BackSide);
    panel('parchment', 9, -7, -5, 6, 0.2, 5, 5);
    panel('saffron-warm', 11, 5, 8, 3, 7, 0.2, 3);
    panel('gold-light', 14, 8, -3, 5, 0.2, 1.4, 4);
    panel('paper', 7, -1, -8, 7, 6, 0.2, 1.2);
    panel('rust', 3, 0, 9, 0, 18, 0.2, 2);
    const pmrem = new PMREMGenerator(renderer);
    const target = keep(pmrem.fromScene(room, 0.03));
    scene.environment = target.texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();
  }

  /* ---------- lights ---------- */
  const key = new SpotLight(colour('parchment-light'), 52, 0, 0.5, 0.85, 2);
  key.position.set(-2.6, -2.7, 4.6);
  key.target.position.set(0, 0.35, 0.35);
  const sunset = new SpotLight(colour('saffron-warm'), 240, 0, 0.42, 0.5, 2);
  sunset.position.set(3.6, 5.2, 3.7);
  sunset.target.position.set(-0.1, 0.1, 0);
  for (const l of [key, sunset]) {
    l.castShadow = true;
    l.shadow.mapSize.setScalar(narrow ? 1024 : 2048);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.012;
    l.shadow.camera.near = 1.5;
    l.shadow.camera.far = 12;
    scene.add(l, l.target);
  }
  key.shadow.radius = 7;
  sunset.shadow.radius = 4;
  // the evening sun comes through a stone lattice (jaali)
  sunset.map = canvasTexture(512, 512, (g) => {
    g.fillStyle = 'black';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = 'white';
    g.shadowColor = 'white';
    g.shadowBlur = 9;
    const n = 7;
    const s = 512 / n;
    for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) {
      const cx = (i + 0.5 + (j % 2 ? 0.5 : 0)) * s;
      const cy = (j + 0.5) * s;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const x = cx + Math.cos(a) * s * 0.2;
        const y = cy + Math.sin(a) * s * 0.2;
        g.moveTo(x + s * 0.15, y);
        g.arc(x, y, s * 0.15, 0, Math.PI * 2);
      }
      g.moveTo(cx + s * 0.18, cy);
      g.arc(cx, cy, s * 0.18, 0, Math.PI * 2);
      g.fill();
    }
  });

  /* ---------- table and what lies beyond it ---------- */
  assets.wood.repeat.set(3.5, 2.15);
  assets.woodSurface.repeat.set(3.5, 2.15);
  assets.wood.anisotropy = assets.woodSurface.anisotropy = aniso;
  const walnut = keep(new MeshStandardMaterial({
    map: assets.wood, bumpMap: assets.woodSurface, bumpScale: 1.6, roughnessMap: assets.woodSurface, roughness: 0.95,
  }));
  const top = solid(new PlaneGeometry(13, 7.6), walnut);
  top.position.y = -0.9;
  top.castShadow = false;

  // three mirrored copies side by side, so the camera never finds an edge
  assets.dusk.repeat.x = 3;
  const view = new Mesh(keep(new PlaneGeometry(45, 6.75)), keep(new MeshBasicMaterial({ map: assets.dusk, toneMapped: false })));
  view.rotation.x = Math.PI / 2;
  view.position.set(narrow ? -3.6 : -5.6, 13, 0.25);
  scene.add(view);

  /* ---------- book stand ---------- */
  {
    const polished = keep(new MeshStandardMaterial({ map: assets.wood, roughness: 0.42, bumpMap: assets.woodSurface, bumpScale: 0.6 }));
    const stand = new Group();
    stand.position.y = STAND.y;
    scene.add(stand);
    const ledge = solid(new BoxGeometry(0.86, 0.22, 0.05), polished, stand);
    ledge.position.set(0, 0.07, 0.045);
    const lip = solid(new BoxGeometry(0.86, 0.03, 0.05), polished, stand);
    lip.position.set(0, -0.045, 0.07);
    const board = new Group();
    board.position.set(0, 0.1, 0.07);
    board.rotation.x = STAND.lean;
    stand.add(board);
    for (const x of [-0.3, 0, 0.3]) solid(new BoxGeometry(0.06, 0.95, 0.03), polished, board).position.set(x, 0.46, -0.05);
    const bar = solid(new BoxGeometry(0.72, 0.07, 0.035), polished, board);
    bar.position.set(0, 0.8, -0.05);
    const leg = solid(new BoxGeometry(0.06, 0.95, 0.03), polished, stand);
    leg.position.set(0, 0.62, 0.43);
    leg.rotation.x = 1.95;
  }

  /* ---------- brass lamp ---------- */
  const lampSpot = narrow ? new Vector3(-0.72, 1.02, 0) : new Vector3(-1.27, 0.6, 0);
  const lamp = new Group();
  lamp.position.copy(lampSpot);
  scene.add(lamp);
  const brass = keep(new MeshStandardMaterial({ color: colour('gold-pale'), metalness: 1, roughness: 0.24 }));
  const lathe = (points: Array<[number, number]>, material: Material, parent: Object3D, turns = 64) => {
    const g = new LatheGeometry(points.map(([r, z]) => new Vector2(r, z)), turns);
    g.rotateX(Math.PI / 2); // the lathe turns about y; here up is z
    return solid(g, material, parent);
  };
  const bowlBrass = keep(brass.clone());
  bowlBrass.side = DoubleSide;
  lathe([[0, 0], [0.13, 0], [0.135, 0.012], [0.12, 0.022], [0.06, 0.034], [0.038, 0.055], [0.034, 0.08], [0.05, 0.1], [0.046, 0.115], [0.1, 0.13], [0.165, 0.165], [0.198, 0.21], [0.206, 0.216], [0.2, 0.222], [0.186, 0.212], [0.15, 0.178], [0.08, 0.155], [0, 0.15]], bowlBrass, lamp);
  const oil = new Mesh(keep(new SphereGeometry(0.168, 32, 8)), keep(new MeshStandardMaterial({ color: colour('gold'), roughness: 0.05, metalness: 0.1 })));
  oil.scale.z = 0.03;
  oil.position.z = 0.192;
  lamp.add(oil);
  const wick = new CatmullRomCurve3([new Vector3(0.02, 0.05, 0.19), new Vector3(0, -0.06, 0.2), new Vector3(0, -0.12, 0.215), new Vector3(0, -0.135, 0.25)]);
  solid(new TubeGeometry(wick, 16, 0.011, 8), keep(new MeshStandardMaterial({ color: colour('ink'), roughness: 1 })), lamp);

  const flameUniforms = { time: { value: 0 }, core: { value: colour('paper') }, body: { value: colour('saffron-warm') }, rim: { value: colour('rust') } };
  const flame = new Mesh(keep(new PlaneGeometry(0.24, 0.36)), keep(new ShaderMaterial({
    uniforms: flameUniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float time; uniform vec3 core, body, rim; varying vec2 vUv;
      float n(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(fract(sin(i*127.1)*43758.5), fract(sin((i+1.0)*127.1)*43758.5), f); }
      void main(){
        float y = vUv.y;
        float sway = (n(time*2.3 + y*1.7) - 0.5) * 0.55 * y * y + (n(time*7.0 + y*4.0) - 0.5) * 0.16 * y;
        float tall = 0.86 + 0.12 * n(time*3.1);
        float h = clamp(y / tall, 0.0, 1.0);
        float width = 0.8 * pow(h + 0.02, 0.42) * pow(1.0 - h, 0.72);
        float d = abs((vUv.x - 0.5) * 2.0 - sway) / max(width, 0.001);
        float a = smoothstep(1.0, 0.25, d) * smoothstep(1.0, 0.9, h);
        float hot = smoothstep(0.85, 0.0, d) * smoothstep(0.95, 0.25, h);
        vec3 c = mix(rim * 2.0, body * 1.9, smoothstep(0.0, 0.6, a));
        c = mix(c, core * 1.45, hot * 0.8);
        c *= mix(0.45, 1.0, smoothstep(0.0, 0.22, h)); // the dim base around the wick
        gl_FragColor = vec4(c * a, a);
        #include <colorspace_fragment>
      }`,
  })));
  flame.position.set(lampSpot.x, lampSpot.y - 0.135, 0.39);
  flame.renderOrder = 5;
  scene.add(flame);
  const warm = token('saffron-warm');
  const halo = new Mesh(keep(new PlaneGeometry(1.7, 1.7)), keep(new MeshBasicMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    map: canvasTexture(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (const [at, alpha] of [[0, 'aa'], [0.12, '5c'], [0.35, '1e'], [1, '00']] as const) r.addColorStop(at, `${warm}${alpha}`);
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
    }),
  })));
  halo.position.copy(flame.position);
  halo.renderOrder = 4;
  scene.add(halo);
  const glow = new PointLight(colour('saffron-warm'), 1.5, 7, 2);
  glow.position.set(flame.position.x, flame.position.y, 0.42);
  glow.castShadow = !narrow;
  glow.shadow.mapSize.setScalar(512);
  glow.shadow.radius = 5;
  glow.shadow.bias = -0.002;
  glow.shadow.normalBias = 0.02;
  glow.shadow.camera.near = 0.06;
  scene.add(glow);
  // the flame must not throw the shadow of its own bowl all over the table
  lamp.traverse((o) => { o.castShadow = o !== lamp; });

  /* ---------- ink pot and quill ---------- */
  {
    const pot = new Group();
    pot.position.set(narrow ? 0.8 : 1.16, narrow ? 1.3 : 1.12, 0);
    scene.add(pot);
    const glaze = keep(new MeshStandardMaterial({ color: colour('wine-dark'), roughness: 0.08, metalness: 0.25 }));
    lathe([[0, 0], [0.12, 0], [0.15, 0.02], [0.165, 0.09], [0.15, 0.17], [0.09, 0.215], [0.065, 0.23]], glaze, pot);
    lathe([[0.062, 0.222], [0.078, 0.228], [0.074, 0.25], [0.074, 0.29], [0.088, 0.3], [0.084, 0.312], [0.055, 0.306], [0.052, 0.25]], bowlBrass, pot);
    lathe([[0.152, 0.004], [0.158, 0.014], [0.166, 0.03], [0.156, 0.034]], bowlBrass, pot);

    const vane = canvasTexture(256, 1024, (g) => {
      const barb = (side: number, from: number, to: number) => {
        for (let y = from; y < to; y += 1.4) {
          const t = (y - from) / (to - from);
          const wide = 104 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.004 + t * 0.99)), 0.55) * (side > 0 ? 1 : 0.8);
          const split = Math.sin(y * 0.09 + side) > 0.93 ? 0.7 : 1;
          g.strokeStyle = token(Math.sin(y * 1.7) > 0.2 ? 'paper' : Math.sin(y * 0.6) > 0 ? 'linen' : 'sandstone');
          g.beginPath();
          g.moveTo(128, y + 34);
          g.quadraticCurveTo(128 + side * wide * 0.55, y + 16, 128 + side * wide * split, y - 26);
          g.stroke();
        }
      };
      g.lineWidth = 1.8;
      barb(-1, 40, 700);
      barb(1, 34, 760);
      g.strokeStyle = token('gold-light');
      g.lineCap = 'round';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(128, 46);
      g.lineTo(128, 1018);
      g.stroke();
    });
    const g = keep(new PlaneGeometry(0.3, 1.2, 6, 24));
    const p = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i) + 0.6; // the nib is at 0
      p.setXYZ(i, x + 0.16 * y * y * 0.5, y, 0.13 * y * y - x * x * 2.2 * y);
    }
    g.computeVertexNormals();
    const quill = new Mesh(g, keep(new MeshStandardMaterial({ map: vane, alphaTest: 0.35, side: DoubleSide, roughness: 0.85 })));
    quill.castShadow = true;
    quill.position.set(0, 0, 0.08);
    quill.rotation.set(Math.PI / 2 - 0.12, 0.35, -0.3, 'ZXY');
    pot.add(quill);
  }

  /* ---------- marigolds ---------- */
  {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const petal = keep(new PlaneGeometry(0.05, 0.06, 6, 7));
    const pos = petal.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 0.03;
      const t = y / 0.06;
      // narrow at the foot, widest near a round, slightly frilled tip
      const x = pos.getX(i) * (0.3 + 0.85 * Math.sin(Math.PI * Math.min(1, t * 0.62)) - 0.75 * Math.pow(t, 9));
      pos.setXYZ(i, x, y - x * x * 9 * t, y * y * 5 + Math.sin(x * 170) * 0.0022 * (y / 0.06) - x * x * 6);
    }
    petal.computeVertexNormals();
    const heads: Array<[number, number, number]> = narrow
      ? [[-1.24, 0.3, 1], [1.24, 0.22, 0.9], [0.5, 1.0, 0.8]]
      : [[-1.34, 0.08, 1.15], [-1.58, -0.04, 0.9], [1.3, 0.5, 1.05], [-1.24, -0.14, 0.8]];
    const LOOSE = 26;
    const RINGS: Array<[number, number, number, number]> = [[24, 0.056, 0.12, 0.026], [23, 0.048, 0.38, 0.042], [20, 0.039, 0.64, 0.056], [17, 0.03, 0.88, 0.066], [13, 0.02, 1.08, 0.073], [8, 0.009, 1.28, 0.077]];
    const each = RINGS.reduce((a, r) => a + r[0], 0);
    const mesh = new InstancedMesh(petal, keep(new MeshStandardMaterial({ side: DoubleSide, roughness: 0.75 })), heads.length * each + LOOSE);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const o = new Object3D();
    o.rotation.order = 'ZXY';
    const deep = colour('saffron-warm').offsetHSL(-0.045, 0.3, -0.16);
    const bright = colour('saffron-warm').offsetHSL(-0.005, 0.3, -0.05);
    let k = 0;
    for (const [x, y, size] of heads) for (const [n, radius, lift, z] of RINGS) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + radius * 90 + random() * 0.18;
      const s = size * (0.9 + random() * 0.2);
      o.position.set(x - Math.sin(a) * radius * size, y + Math.cos(a) * radius * size, z * size);
      o.rotation.set(lift + (random() - 0.5) * 0.22, 0, a);
      o.scale.setScalar(s * 1.25);
      o.updateMatrix();
      mesh.setMatrixAt(k, o.matrix);
      mesh.setColorAt(k++, deep.clone().lerp(bright, 0.25 + random() * 0.6));
    }
    while (k < heads.length * each + LOOSE) {
      // loose petals, never where the open magazine lies
      const x = (random() - 0.5) * 4.4;
      const y = -1.2 + random() * 2.6;
      if (Math.abs(x) < 1.12 && y < 0.8) continue;
      if (Math.abs(x) < 0.55) continue;
      o.position.set(x, y, 0.004);
      o.rotation.set(random() * 0.2, (random() - 0.5) * 0.3, random() * 6.3);
      o.scale.setScalar(0.8 + random() * 0.6);
      o.updateMatrix();
      mesh.setMatrixAt(k, o.matrix);
      mesh.setColorAt(k++, deep.clone().lerp(bright, random() * 0.9));
    }
    keep(mesh);
    scene.add(mesh);
  }

  return {
    update(clock, open, camera) {
      flameUniforms.time.value = clock;
      const flicker = 0.9 + 0.1 * Math.sin(clock * 9.1) * Math.sin(clock * 5.3 + 1) + 0.06 * Math.sin(clock * 23);
      glow.intensity = (1.5 - open * 0.35) * flicker;
      flame.quaternion.copy(camera.quaternion);
      halo.quaternion.copy(camera.quaternion);
      halo.scale.setScalar(0.95 + flicker * 0.08);
      // reading light: the plain lamp comes up and the lattice pattern steps back when the pages are open
      key.intensity = 52 + open * 34;
      sunset.intensity = 240 - open * 190;
      scene.environmentIntensity = 0.42 + open * 0.12;
    },
    simplify() { glow.castShadow = false; },
  };
}
