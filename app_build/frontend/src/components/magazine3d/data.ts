import type { Card, IssueFull } from '@/lib/api';
import { typeLabel } from '@/lib/format';
import { dev } from '../page/Blocks';
import type { MagazineData } from './pages';

/** The contents page has room for this many lines, and each work needs a texture in graphics memory. */
const MAX_WORKS = 8;

const work = (c: Card, query = '') => ({
  slug: c.slug, href: `/rachna/${c.slug}${query}`, title: c.title, type: typeLabel(c.type),
  author: c.authors.map((a) => a.name).join(', '), excerpt: c.excerpt,
});

/** Only what the public lists already show (title, author, excerpt) goes into the magazine, so paid works stay closed. */
export const issueMagazine = (i: IssueFull): MagazineData => ({
  title: i.title,
  foot: `अंक ${dev(i.issue_number)} · ${i.period_label}`,
  intro: i.editorial_intro ?? 'हिंदी साहित्य की समकालीन डिजिटल पत्रिका',
  cover: i.cover ? { url: i.cover.url, ratio: i.cover.height / i.cover.width } : null,
  works: i.items.slice(0, MAX_WORKS).map((it) => work(it.content, `?issue=${encodeURIComponent(i.slug)}`)),
  more: Math.max(0, i.items.length - MAX_WORKS),
});

/** Before the first issue: a look inside made of works already published on the site. It is labelled as that. */
export const previewMagazine = (cards: Card[]): MagazineData => ({
  title: 'ई-पत्रिका की झलक',
  foot: 'पहला अंक जल्द',
  intro: 'पहला अंक जल्द आ रहा है। तब तक इन पन्नों में शब्दलोक पर अब तक प्रकाशित कुछ रचनाएँ पढ़िए।',
  cover: null,
  works: cards.slice(0, MAX_WORKS).map((c) => work(c)),
  more: 0,
});
