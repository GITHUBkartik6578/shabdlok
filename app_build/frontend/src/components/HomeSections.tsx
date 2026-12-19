import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { AuthorCard, IssueCard } from '@/lib/api';
import { AuthorFace } from './AuthorFace';
import { dev } from './page/Blocks';
import { Picture } from './parts';
import { DESIGN_REVIEW, isBuilt } from '@/lib/routes';
import { getSubmissionConfig } from '@/lib/submission';
import { SafeLink } from './SafeLink';
import { ShabdlokLogo } from './ShabdlokLogo';
import { Arrow, BookIcon, LotusRule, PenIcon } from './home/Ornament';
import { PaidTag } from './parts';

export type IssueSummary = IssueCard & { editorial_intro: string | null };

/** Centred section heading with the gold lotus rule. */
function SectionHead({ id, kicker, title, light = false }: { id: string; kicker: string; title: string; light?: boolean }) {
  return (
    <div className={light ? 'section-head section-head-light' : 'section-head'}>
      <p className="section-kicker">{kicker}</p>
      <h2 id={id}>{title}</h2>
      <LotusRule />
    </div>
  );
}

/** The latest issue. Shows the real cover when there is one; otherwise a bound wine cover with the issue number. */
export function IssueShowcase({ issue }: { issue: IssueSummary }) {
  return (
    <section className="latest" id="e-patrika" aria-labelledby="issue-h">
      <div className="frame latest-grid">
        {issue.cover ? (
          <div className="latest-cover latest-cover-photo">
            <Picture cover={issue.cover} sizes="(min-width: 900px) 360px, 80vw" />
          </div>
        ) : (
          <div className="latest-cover" aria-hidden="true">
            <div className="latest-cover-frame">
              <ShabdlokLogo tone="light" scope="cov" className="latest-cover-logo" />
              <span className="latest-cover-sub">ई-पत्रिका · अंक {issue.issue_number}</span>
            </div>
          </div>
        )}
        <div className="latest-text">
          <p className="section-kicker">ई-पत्रिका</p>
          <h2 id="issue-h">नवीनतम ई-पत्रिका</h2>
          <LotusRule width={220} />
          <p className="latest-title">{issue.title}</p>
          <p className="latest-period">{issue.period_label}</p>
          {issue.editorial_intro && <p className="latest-intro">{issue.editorial_intro}</p>}
          <div className="cta-row">
            <SafeLink className="cta-btn cta-primary" href={`/e-patrika/${issue.slug}`}>
              <BookIcon size={22} /> ऑनलाइन पढ़ें
            </SafeLink>
            <SafeLink className="cta-btn cta-outline" href="/e-patrika">सभी अंक <Arrow /></SafeLink>
          </div>
        </div>
      </div>
    </section>
  );
}

export interface WorkPick { slug: string; title: string; type: string; author: string; lines: string[]; paid?: boolean; price_inr?: number | null }

/** Selected (or latest) works as cards with their opening lines. Hidden when there are none. */
export function FeaturedWorks({ works, heading }: { works: WorkPick[]; heading: string }) {
  return (
    <section className="works" aria-labelledby="works-h">
      <div className="frame">
        <SectionHead id="works-h" kicker="संपादकीय चयन" title={heading} />
        <ul className="works-grid">
          {works.map((w) => (
            <li key={w.slug}>
              <article className="work-card">
                <div className="work-band" aria-hidden="true">
                  <svg width="160" height="60" viewBox="0 0 160 60">
                    <g className="band-orn-line"><line x1="0" y1="30" x2="58" y2="30" /><line x1="102" y1="30" x2="160" y2="30" /><circle cx="80" cy="30" r="20" /></g>
                    <g className="band-orn-fill"><path d="M80 12 Q86 24 80 30 Q74 24 80 12Z" /><path d="M80 48 Q86 36 80 30 Q74 36 80 48Z" /><path d="M62 30 Q74 24 80 30 Q74 36 62 30Z" /><path d="M98 30 Q86 24 80 30 Q86 36 98 30Z" /></g>
                  </svg>
                </div>
                <div className="work-body">
                  <span className="work-type">{w.type}</span>
                  <PaidTag c={w} />
                  <h3 className="work-title"><Link href={`/rachna/${w.slug}`}>{w.title}</Link></h3>
                  {w.author && <p className="work-author">{w.author}</p>}
                  {w.lines.length > 0 && <p className="work-lines">{w.lines.slice(0, 3).join(' / ')}</p>}
                </div>
              </article>
            </li>
          ))}
        </ul>
        <p className="section-more"><SafeLink href="/sahitya">सभी रचनाएँ <Arrow /></SafeLink></p>
      </div>
    </section>
  );
}

/** Writers with their published count; no photographs until the owner supplies them. Hidden when there are none. */
export function AuthorsRow({ authors }: { authors: AuthorCard[] }) {
  return (
    <section className="writers" id="rachnakar" aria-labelledby="authors-h">
      <div className="frame">
        <SectionHead id="authors-h" kicker="हमारे रचनाकार" title="रचनाकार परिचय" />
        <ul className="writers-grid">
          {authors.map((a) => (
            <li key={a.slug}>
              <Link className="writer" href={`/rachnakar/${a.slug}`}>
                <AuthorFace a={a} sizes="116px" photoClass="writer-photo" initialClass="writer-initial" />
                <span className="writer-name">{a.name}</span>
                <span className="writer-rule" aria-hidden="true" />
                {a.bio && <span className="writer-bio">{a.bio}</span>}
                <span className="writer-count">{dev(a.works_count ?? 0)} {a.works_count === 1 ? 'रचना' : 'रचनाएँ'}</span>
                <span className="writer-more">परिचय पढ़ें <span aria-hidden="true">→</span></span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="section-more"><SafeLink href="/rachnakar">सभी रचनाकार <Arrow /></SafeLink></p>
      </div>
    </section>
  );
}

const STEPS = ['रचना प्राप्ति', 'संपादकीय समीक्षा', 'चयन', 'भाषा-संपादन', 'प्रूफरीडिंग', 'अंतिम स्वीकृति', 'प्रकाशन'];
const DIGITS = ['१', '२', '३', '४', '५', '६', '७'];

/** The closing invitation exists only once the submission form is open (D-03; no decorative buttons). */
export async function SubmitCta() {
  const cfg = await getSubmissionConfig();
  if (!(cfg.open && isBuilt('/rachna-bhejein')) && !DESIGN_REVIEW) return null;
  return (
    <section className="submit" aria-labelledby="cta-h">
      <div className="frame">
        <div className="submit-card">
          <div className="submit-top">
            <div>
              <h2 id="cta-h">अपनी रचना भेजें</h2>
              <p>शब्दलोक हर रचनाकार का स्वागत करता है। भेजी गई प्रत्येक रचना संपादकीय समीक्षा से गुज़रती है — कोई भी रचना स्वतः प्रकाशित नहीं की जाती।</p>
            </div>
            <SafeLink className="cta-btn cta-light" href="/rachna-bhejein"><PenIcon /> रचना भेजें</SafeLink>
          </div>
          <div className="submit-steps">
            <p className="section-kicker">संपादकीय प्रक्रिया</p>
            <ol aria-label="संपादकीय प्रक्रिया के चरण">
              {STEPS.map((s, i) => (
                <li key={s}><span className="step-num" aria-hidden="true">{DIGITS[i]}</span>{s}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

const FOOTER_LINKS: Array<{ label: string; href: string }> = [
  { label: 'मुख्य पृष्ठ', href: '/' },
  { label: 'हमारे बारे में', href: '/hamare-bare-mein' },
  { label: 'संपादकीय', href: '/sampadkiya' },
  { label: 'ई-पत्रिका', href: '/e-patrika' },
  { label: 'साहित्य', href: '/sahitya' },
  { label: 'रचनाकार', href: '/rachnakar' },
  { label: 'संग्रह', href: '/sangrah' },
  { label: 'खोज', href: '/khoj' },
  { label: 'गतिविधियाँ', href: '/gatividhiyan' },
  { label: 'संपर्क', href: '/sampark' },
];

const POLICY_LINKS: Array<{ label: string; href: string }> = [
  { label: 'गोपनीयता नीति', href: '/niti/gopniyata' },
  { label: 'उपयोग की शर्तें', href: '/niti/upyog-ki-sharten' },
  { label: 'कॉपीराइट एवं प्रकाशन नीति', href: '/niti/copyright-aur-rachna-niti' },
];

const FOOTER_GENRES: Array<{ label: string; type: string }> = [
  { label: 'कविता', type: 'kavita' }, { label: 'ग़ज़ल', type: 'ghazal' }, { label: 'गीत', type: 'geet' }, { label: 'कहानी', type: 'kahani' },
  { label: 'लघुकथा', type: 'laghukatha' }, { label: 'संस्मरण', type: 'sansmaran' }, { label: 'निबंध', type: 'nibandh' },
];

/**
 * Social profiles. An icon with no address yet (empty href) shows as a plain, unclickable mark, so the footer never
 * carries a dead link. Instagram is supplied; put the Facebook page and WhatsApp link here once the owner sends them.
 */
const SOCIAL_LINKS: Array<{ name: string; label: string; href: string }> = [
  { name: 'instagram', label: 'शब्दलोक — इंस्टाग्राम', href: 'https://www.instagram.com/shabdlok5/' },
  { name: 'facebook', label: 'शब्दलोक — फ़ेसबुक', href: '' },
  { name: 'whatsapp', label: 'शब्दलोक — व्हाट्सऐप', href: '' },
];

function SocialIcon({ name }: { name: string }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false } as const;
  if (name === 'instagram') {
    return (
      <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r=".9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === 'facebook') {
    return (
      <svg {...common} fill="currentColor"><path d="M13.5 21v-8h2.7l.5-3.2h-3.2V7.8c0-.9.4-1.6 1.7-1.6h1.6V3.4c-.3 0-1.3-.2-2.4-.2-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5V13h2.8v8z" /></svg>
    );
  }
  return (
    <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l1.2-4.1A8 8 0 1 1 8.2 19z" /><path d="M9.2 8.6c.2 2.6 3.1 5.6 5.9 6l1-1.3-1.9-1-.8.7c-.9-.4-1.8-1.3-2.2-2.2l.7-.8-1-1.9z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Letters that drift up through the footer like sparks: [glyph, left %, size rem, seconds, delay s]. */
const FOOTER_SPARKS: Array<[string, number, number, number, number]> = [
  ['अ', 6, 2.4, 19, 0], ['श', 14, 1.6, 23, 6], ['ब्', 23, 2.8, 21, 11], ['द', 31, 1.4, 17, 3], ['लो', 40, 2.2, 25, 9],
  ['क', 49, 1.8, 20, 14], ['ग', 57, 2.6, 24, 2], ['कि', 65, 1.5, 18, 8], ['व', 73, 2.3, 22, 13], ['ल', 81, 1.7, 26, 5],
  ['स', 88, 2.5, 20, 10], ['ना', 94, 1.5, 23, 16], ['ऋ', 36, 1.3, 27, 19], ['ह', 69, 1.3, 28, 21],
];

/** A slowly turning line mandala behind the footer: rings, a ring of petals and an inner lotus. */
function FooterMandala() {
  const petal = 'M0 -58 C13 -72 13 -86 0 -96 C-13 -86 -13 -72 0 -58Z';
  const inner = 'M0 -30 C8 -38 8 -46 0 -54 C-8 -46 -8 -38 0 -30Z';
  return (
    <svg className="sf-mandala" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
      <g fill="none" strokeWidth=".55">
        <circle r="99" strokeDasharray="1 3" />
        <circle r="97" />
        <circle r="56" />
        <circle r="28" strokeDasharray="2 2" />
        {Array.from({ length: 24 }, (_, i) => <path key={`p${i}`} d={petal} transform={`rotate(${i * 15})`} />)}
        {Array.from({ length: 12 }, (_, i) => <path key={`i${i}`} d={inner} transform={`rotate(${i * 30 + 15})`} />)}
        {Array.from({ length: 36 }, (_, i) => <circle key={`d${i}`} r="1" cx="0" cy="-92" transform={`rotate(${i * 10})`} />)}
      </g>
    </svg>
  );
}

/**
 * Wine close with a holographic shimmer: drifting aurora light, a turning mandala, letters rising like sparks,
 * frosted link panels with a prismatic edge, and the name watermarked across the base. Everything decorative is
 * aria-hidden and the global reduced-motion rule stills it. Contact details, social links and policy pages appear
 * only once the owner supplies or approves them (public_site_build, content_safety); the copyright line carries
 * no year until the owner sets one.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="sf-aurora" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="sf-grid" aria-hidden="true" />
      <FooterMandala />
      <div className="sf-sparks" aria-hidden="true">
        {FOOTER_SPARKS.map(([glyph, x, size, secs, delay]) => (
          <span key={glyph + x} className="sf-spark" style={{ '--x': `${x}%`, '--s': `${size}rem`, '--t': `${secs}s`, '--d': `-${delay}s` } as CSSProperties}>{glyph}</span>
        ))}
      </div>
      <div className="frame footer-grid">
        <div className="footer-brand">
          <Link className="footer-logo" href="/" aria-label="शब्दलोक — मुख्य पृष्ठ">
            <ShabdlokLogo tone="light" scope="ftr" />
          </Link>
          <p className="footer-tag">हिंदी साहित्य की समकालीन डिजिटल पत्रिका</p>
          <p className="footer-motto"><span aria-hidden="true">✦</span> शब्दों का उजाला, विचारों का मंच <span aria-hidden="true">✦</span></p>
          {isBuilt('/e-patrika') && <Link className="footer-cta" href="/e-patrika"><BookIcon /> ई-पत्रिका पढ़ें <Arrow /></Link>}
          <ul className="footer-social" aria-label="सोशल मीडिया">
            {SOCIAL_LINKS.map((l) => (
              <li key={l.name}>
                {l.href ? (
                  <a className={`social-${l.name}`} href={l.href} target="_blank" rel="noopener noreferrer" aria-label={l.label} title={l.label}><SocialIcon name={l.name} /></a>
                ) : (
                  <span className={`social-${l.name} social-soon`} role="img" aria-label={`${l.label} (जल्द ही)`} title={`${l.label} — जल्द ही`}><SocialIcon name={l.name} /></span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <nav className="footer-col footer-col-wide" aria-label="त्वरित लिंक">
          <h2 className="footer-h">त्वरित लिंक</h2>
          <ul className="footer-links footer-links-2">
            {FOOTER_LINKS.filter((l) => isBuilt(l.href)).map((l) => (
              <li key={l.href}><Link href={l.href}>{l.label}</Link></li>
            ))}
          </ul>
        </nav>
        <nav className="footer-col" aria-label="साहित्य">
          <h2 className="footer-h">साहित्य</h2>
          <ul className="footer-links">
            {FOOTER_GENRES.map((g) => (
              <li key={g.type}><Link href={`/sahitya/${g.type}`}>{g.label}</Link></li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="frame footer-base">
        <nav className="footer-policy" aria-label="नीतियाँ">
          {POLICY_LINKS.filter((l) => isBuilt(l.href)).map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
        </nav>
        <p>© शब्दलोक | सर्वाधिकार सुरक्षित</p>
      </div>
      <div className="sf-mark" aria-hidden="true">शब्दलोक</div>
    </footer>
  );
}
