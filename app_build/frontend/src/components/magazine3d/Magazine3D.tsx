'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FIRST_WORK_PAGE, folio, hindiDigits, preparePages, type MagazineData } from './pages';
import type { MagazineScene, MagazineView } from './scene';

const PAGE_RATIO = 1.414;

/** The plain cover stays for visitors who asked for less motion or less data, and on very small machines. */
function wants3D(): boolean {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 4) < 2) return false;
  return typeof WebGL2RenderingContext !== 'undefined';
}

/**
 * A full-width evening scene with a magazine the reader can open and leaf through. `children` is the ordinary cover
 * from the server: it is what shows first, without JavaScript, and whenever 3D is not suitable. `copy` is the text
 * beside the closed magazine; it steps back while the pages are open. The pages in the canvas are only a picture, so
 * the works on the open pages are also given as real links.
 */
export function Magazine3D({ data, labelledBy, copy, children }: { data: MagazineData; labelledBy: string; copy: ReactNode; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const magazine = useRef<MagazineScene | null>(null);
  const latest = useRef(data);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<MagazineView>({ visible: [0], first: true, last: false });

  useEffect(() => {
    const el = root.current;
    const host = stage.current;
    if (!el || !host || !wants3D()) return;
    let gone = false;
    let started = false;
    let onScreen = false;
    const start = async () => {
      started = true;
      try {
        const { createMagazine, loadAssets } = await import('./scene');
        const assets = await loadAssets();
        const pages = await preparePages(latest.current, assets.leather.image as CanvasImageSource);
        if (gone) return;
        const photo = latest.current.cover?.ratio;
        magazine.current = createMagazine(host, {
          pages,
          assets,
          ratio: photo && photo >= 1.2 && photo <= 1.6 ? photo : PAGE_RATIO,
          onView: setView,
          onLost: () => setReady(false),
        });
        magazine.current.setActive(onScreen);
        setReady(true);
      } catch {
        // no WebGL, or the file did not arrive: the ordinary cover is still there
        host.replaceChildren();
      }
    };
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = !!entry?.isIntersecting;
      if (onScreen && !started) void start();
      magazine.current?.setActive(onScreen);
    }, { rootMargin: '150px' });
    seen.observe(el);
    return () => {
      gone = true;
      seen.disconnect();
      magazine.current?.dispose();
      magazine.current = null;
    };
  }, []);

  const open = view.visible
    .map((p) => data.works[p - FIRST_WORK_PAGE])
    .filter((w) => w !== undefined);
  const label = view.first ? 'आवरण' : `पन्ना ${view.visible.filter((p) => folio(p) > 0).map((p) => hindiDigits(folio(p))).join('–')}`;

  return (
    <section className={`m3${ready ? ' m3-ready' : ''}${ready && !view.first ? ' m3-open' : ''}`} aria-labelledby={labelledBy} ref={root}>
      <div className="m3-copy">{copy}</div>
      <div className="m3-stage">
        <div className="m3-cover">{children}</div>
        <div className="m3-canvas" ref={stage} />
      </div>
      <div className="m3-foot" hidden={!ready}>
        <div className="m3-links">
          {open.length > 0
            ? open.map((w) => <Link key={w.slug} href={w.href}>पूरी पढ़ें: {w.title}</Link>)
            : <span>{view.first ? 'पत्रिका को छूकर या क्लिक करके खोलिए' : view.last ? 'यह आखिरी पन्ना है' : 'पन्ने को छूकर या क्लिक करके पलटिए'}</span>}
        </div>
        <div className="m3-bar" role="group" aria-label="पत्रिका के पन्ने">
          <button type="button" className="m3-btn" onClick={() => magazine.current?.step(-1)} disabled={view.first} aria-label="पिछला पन्ना">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <span className="m3-status" aria-live="polite">{label}</span>
          <button type="button" className="m3-btn" onClick={() => magazine.current?.step(1)} aria-label={view.last ? 'पत्रिका बंद करें' : 'अगला पन्ना'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={view.last ? 'M6 6l12 12M18 6L6 18' : 'M9 5l7 7-7 7'} /></svg>
          </button>
        </div>
      </div>
    </section>
  );
}
