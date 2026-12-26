/**
 * What is printed on the 3D magazine's pages, drawn on 2D canvases that become textures.
 * Colours and fonts are read from styles/tokens.css, so the magazine follows the site's design.
 */
export interface MagazineWork { slug: string; href: string; title: string; type: string; author: string; excerpt: string }
export interface MagazineData {
  title: string;
  /** Small line on the cover, e.g. "अंक १ · जनवरी २०२७". */
  foot: string;
  /** Opening text on the title page. */
  intro: string;
  cover: { url: string; ratio: number } | null;
  works: MagazineWork[];
  /** Works that did not fit in the magazine. */
  more: number;
}

export type Paint = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** Pages before the first work: cover, its inside, title page, contents. */
export const FIRST_WORK_PAGE = 4;
const DIGITS = '०१२३४५६७८९';
export const hindiDigits = (n: number) => String(n).replace(/\d/g, (d) => DIGITS[Number(d)]!);
/** The number printed on a page; the title page is page 1. */
export const folio = (page: number) => page - 1;

const READING = "'Noto Serif Devanagari', serif";
const UI = "'Noto Sans Devanagari', sans-serif";
const DISPLAY = "'Yatra One', serif";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Writes wrapped text from `y` down and returns the y below it. Text that does not fit ends with "…". */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lineHeight: number, maxLines: number): number {
  const all = wrap(g, text, width);
  const lines = all.slice(0, maxLines);
  if (all.length > maxLines && lines.length) {
    let last = lines[lines.length - 1]!;
    while (last.includes(' ') && g.measureText(`${last}…`).width > width) last = last.slice(0, last.lastIndexOf(' '));
    lines[lines.length - 1] = `${last}…`;
  }
  lines.forEach((l, i) => g.fillText(l, x, y + i * lineHeight));
  return y + lines.length * lineHeight;
}

export interface PrintedPages {
  /** One painter per page; always an even number. */
  paints: Paint[];
  /**
   * How the front cover feels, as one picture: R = height, G = roughness, B = metalness. Leather with gold foil pressed in.
   * Null when the cover is a photograph (a smooth printed cover).
   */
  front: Paint | null;
}

/** Loads the fonts and pictures, then returns the painters. */
export async function preparePages(data: MagazineData, leather: CanvasImageSource): Promise<PrintedPages> {
  const css = getComputedStyle(document.documentElement);
  const c = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  const sample = 'शब्दलोक';
  const [foilLogo, logoDark, flame, photo] = await Promise.all([
    loadImage('/art/shabdlok-logo-light.webp'),
    loadImage('/art/shabdlok-logo.webp'),
    loadImage('/art/shabdlok-flame.svg'),
    data.cover ? loadImage(data.cover.url) : null,
    ...[`700 40px ${READING}`, `400 40px ${READING}`, `700 40px ${UI}`, `400 40px ${UI}`, `400 40px ${DISPLAY}`].map((f) =>
      document.fonts.load(f, sample).catch(() => []),
    ),
  ] as const) as [HTMLImageElement | null, HTMLImageElement | null, HTMLImageElement | null, HTMLImageElement | null];

  const inkLogo = (g: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, y: number, width: number, ink: string) => {
    const height = (width * 604) / 1025;
    if (!img) {
      g.fillStyle = ink;
      g.font = `400 ${width * 0.24}px ${DISPLAY}`;
      g.textAlign = 'center';
      g.fillText('शब्दलोक', cx, y + height * 0.7);
      return;
    }
    g.drawImage(img, cx - width / 2, y, width, height);
    if (flame) g.drawImage(flame, cx - width / 2, y, width, height);
  };

  const rule = (g: CanvasRenderingContext2D, cx: number, y: number, half: number, colour: string) => {
    g.strokeStyle = colour;
    g.fillStyle = colour;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - half, y); g.lineTo(cx - 16, y);
    g.moveTo(cx + 16, y); g.lineTo(cx + half, y);
    g.stroke();
    g.beginPath();
    g.moveTo(cx, y - 9); g.lineTo(cx + 9, y); g.lineTo(cx, y + 9); g.lineTo(cx - 9, y);
    g.fill();
  };

  /** A lotus mandala in thin gold line. */
  const mandala = (g: CanvasRenderingContext2D, cx: number, cy: number, r: number, colour: string, alpha: number) => {
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = colour;
    g.globalAlpha = alpha;
    g.lineWidth = 2;
    for (const [n, from, to, fat] of [[8, 0.12, 0.45, 0.16], [16, 0.42, 0.74, 0.12], [24, 0.7, 1, 0.1]] as const) {
      for (let i = 0; i < n; i++) {
        g.save();
        g.rotate((i * 2 * Math.PI) / n);
        g.beginPath();
        g.moveTo(0, -r * from);
        g.bezierCurveTo(r * fat, -r * (from + 0.12), r * fat, -r * (to - 0.12), 0, -r * to);
        g.bezierCurveTo(-r * fat, -r * (to - 0.12), -r * fat, -r * (from + 0.12), 0, -r * from);
        g.stroke();
        g.restore();
      }
    }
    for (const k of [0.1, 0.44, 0.76, 1.03]) {
      g.beginPath();
      g.arc(0, 0, r * k, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  };

  /* ---------- covers: every drawing is made twice, once in colour and once as the surface ---------- */
  type Coat = 'colour' | 'surface';
  const LEATHER_TILE = 230;
  const hide = (g: CanvasRenderingContext2D, w: number, h: number, coat: Coat) => {
    if (coat === 'colour') {
      const bg = g.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.45, h * 0.8);
      bg.addColorStop(0, c('wine-bright'));
      bg.addColorStop(1, c('wine-deep'));
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      return;
    }
    for (let y = 0; y < h; y += LEATHER_TILE) for (let x = 0; x < w; x += LEATHER_TILE) g.drawImage(leather, x, y, LEATHER_TILE, LEATHER_TILE);
  };
  /** Gold foil: pale gold in colour; in the surface pressed in (low R), smooth (low G) and metal (full B). */
  const foil = (coat: Coat) => (coat === 'colour' ? c('gold-pale') : 'rgb(60 66 208)');

  const foilBorder = (g: CanvasRenderingContext2D, w: number, h: number, ink: string) => {
    g.strokeStyle = ink;
    g.lineWidth = 6;
    g.strokeRect(36, 36, w - 72, h - 72);
    g.lineWidth = 2;
    g.strokeRect(50, 50, w - 100, h - 100);
    // a quarter lotus in every corner
    g.save();
    g.beginPath();
    g.rect(50, 50, w - 100, h - 100);
    g.clip();
    for (const [x, y] of [[50, 50], [w - 50, 50], [50, h - 50], [w - 50, h - 50]] as const) mandala(g, x, y, 128, ink, 1);
    g.restore();
  };
  const foilLogoAt = (g: CanvasRenderingContext2D, cx: number, y: number, width: number, ink: string) => {
    const height = (width * 604) / 1025;
    if (!foilLogo) {
      inkLogo(g, null, cx, y, width, ink);
      return;
    }
    const stamp = document.createElement('canvas');
    stamp.width = 1025;
    stamp.height = 604;
    const s = stamp.getContext('2d')!;
    s.drawImage(foilLogo, 0, 0, 1025, 604);
    if (flame) s.drawImage(flame, 0, 0, 1025, 604);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = ink;
    s.fillRect(0, 0, 1025, 604);
    g.drawImage(stamp, cx - width / 2, y, width, height);
  };

  const frontCover = (coat: Coat): Paint => (g, w, h) => {
    if (photo) {
      const s = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
      g.drawImage(photo, (w - photo.naturalWidth * s) / 2, (h - photo.naturalHeight * s) / 2, photo.naturalWidth * s, photo.naturalHeight * s);
      return;
    }
    hide(g, w, h, coat);
    const ink = foil(coat);
    foilBorder(g, w, h, ink);
    foilLogoAt(g, w / 2, h * 0.24, w * 0.76, ink);
    g.textAlign = 'center';
    g.fillStyle = ink;
    g.font = `700 54px ${READING}`;
    const y = write(g, data.title, w / 2, h * 0.7, w - 190, 72, 2);
    rule(g, w / 2, y - 22, 130, ink);
    g.fillStyle = ink;
    g.font = `700 32px ${UI}`;
    write(g, data.foot, w / 2, y + 40, w - 260, 44, 2);
  };
  /** Lies on the table and is never turned up, so it is plain leather. */
  const backCover: Paint = (g, w, h) => hide(g, w, h, 'colour');

  /** Paper, darker towards the spine. */
  const paper = (g: CanvasRenderingContext2D, w: number, h: number, page: number) => {
    g.fillStyle = c('sheet');
    g.fillRect(0, 0, w, h);
    const spineLeft = page % 2 === 0;
    const shade = g.createLinearGradient(spineLeft ? 0 : w, 0, spineLeft ? w * 0.24 : w * 0.76, 0);
    shade.addColorStop(0, c('sandstone'));
    shade.addColorStop(0.35, `${c('sandstone')}66`);
    shade.addColorStop(1, `${c('sandstone')}00`);
    g.globalAlpha = 0.75;
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.textAlign = 'center';
    g.fillStyle = c('muted-warm');
    g.font = `400 24px ${UI}`;
    g.fillText(hindiDigits(folio(page)), w / 2, h - 48);
  };

  const endpaper: Paint = (g, w, h) => {
    g.fillStyle = c('wine-dark');
    g.fillRect(0, 0, w, h);
    mandala(g, w / 2, h / 2, w * 0.46, c('gold-pale'), 0.55);
  };

  const titlePage: Paint = (g, w, h) => {
    paper(g, w, h, 2);
    inkLogo(g, logoDark, w / 2, 90, w * 0.52, c('wine'));
    g.textAlign = 'center';
    g.fillStyle = c('wine-deep');
    g.font = `700 50px ${READING}`;
    const y = write(g, data.title, w / 2, 440, w - 150, 70, 2);
    g.fillStyle = c('copper');
    g.font = `700 30px ${UI}`;
    g.fillText(data.foot, w / 2, y);
    rule(g, w / 2, y + 44, 150, c('gold-soft'));
    g.fillStyle = c('ink-warm');
    g.font = `400 39px ${READING}`;
    write(g, data.intro, w / 2, y + 122, w - 150, 66, Math.floor((h - y - 220) / 66));
  };

  const contents: Paint = (g, w, h) => {
    paper(g, w, h, 3);
    g.fillStyle = c('wine-deep');
    g.font = `700 54px ${READING}`;
    g.fillText('अनुक्रम', w / 2, 150);
    rule(g, w / 2, 192, 150, c('gold-soft'));
    let y = 268;
    data.works.forEach((work, i) => {
      const n = hindiDigits(folio(FIRST_WORK_PAGE + i));
      g.textAlign = 'right';
      g.fillStyle = c('copper');
      g.font = `700 32px ${UI}`;
      g.fillText(n, w - 78, y);
      g.textAlign = 'left';
      g.fillStyle = c('ink-warm');
      g.font = `700 32px ${READING}`;
      write(g, work.title, 78, y, w - 230, 40, 1);
      g.fillStyle = c('ink-warm');
      g.font = `400 25px ${UI}`;
      write(g, [work.type, work.author].filter(Boolean).join(' · '), 78, y + 35, w - 230, 30, 1);
      g.fillStyle = c('sandstone');
      g.fillRect(78, y + 54, w - 156, 1.5);
      y += 96;
    });
    if (!data.works.length) {
      g.fillStyle = c('muted-warm');
      g.font = `400 32px ${READING}`;
      g.fillText('रचनाएँ जल्द जुड़ेंगी।', w / 2, 330);
    }
  };

  const workPage = (work: MagazineWork, page: number): Paint => (g, w, h) => {
    paper(g, w, h, page);
    const m = 84;
    g.textAlign = 'left';
    g.fillStyle = c('copper');
    g.font = `700 31px ${UI}`;
    g.fillText(work.type, m, 128);
    g.fillStyle = c('wine-deep');
    g.font = `700 58px ${READING}`;
    let y = write(g, work.title, m, 216, w - m * 2, 82, 3);
    if (work.author) {
      g.fillStyle = c('ink-warm');
      g.font = `400 31px ${UI}`;
      y = write(g, work.author, m, y - 14, w - m * 2, 42, 1);
    }
    g.fillStyle = c('gold-soft');
    g.fillRect(m, y - 12, 120, 4);
    g.fillStyle = c('ink-warm');
    g.font = `400 44px ${READING}`;
    y = write(g, work.excerpt, m, y + 74, w - m * 2, 74, Math.max(1, Math.floor((h - y - 260) / 74)));
    // a lotus fills the foot of a page with a short excerpt
    const room = h - 100 - y;
    if (room > 240) mandala(g, w / 2, y + room / 2, Math.min(150, room / 2 - 30), c('gold-soft'), 0.4);
  };

  const closing = (page: number): Paint => (g, w, h) => {
    paper(g, w, h, page);
    mandala(g, w / 2, h * 0.34, w * 0.26, c('gold-soft'), 0.7);
    g.textAlign = 'center';
    g.fillStyle = c('wine-deep');
    g.font = `400 46px ${DISPLAY}`;
    const y = write(g, 'शब्दों का उजाला, विचारों का मंच', w / 2, h * 0.62, w - 180, 68, 3);
    if (data.more > 0) {
      g.fillStyle = c('muted-warm');
      g.font = `400 28px ${UI}`;
      write(g, `${hindiDigits(data.more)} और रचनाएँ अनुक्रम में`, w / 2, y + 20, w - 180, 42, 2);
    }
  };

  const pages: Paint[] = [frontCover('colour'), endpaper, titlePage, contents, ...data.works.map((work, i) => workPage(work, FIRST_WORK_PAGE + i))];
  if (pages.length % 2 === 1) pages.push(closing(pages.length));
  return {
    paints: [...pages, endpaper, backCover],
    front: photo ? null : frontCover('surface'),
  };
}
