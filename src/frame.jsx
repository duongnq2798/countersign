'use client';
// The header and the footer that every page of the site shares. The app has its own header, with the wallet in it.
import { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { BASE, COLUMNS, REPO, X } from './links.js';
import { Cross, SIGNS } from './parts.jsx';
import { text } from './text.js';

const t = text.frame, SECTIONS = ['proof', 'how', 'setup', 'plans', 'check'];
const Mark = ({ width = 6 }) => <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" /></svg>;
export const Logo = () => <><Mark />Countersign</>;

const ICONS = [
  [REPO, t.github, '0 0 16 16', 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z'],
  [X, t.x, '0 0 24 24', 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'],
];
export const Icons = () => <span className="icons">{ICONS.map(([to, name, box, d]) => <a key={to} href={to} target="_blank" rel="noreferrer" aria-label={`${name} ${t.tab}`} title={name}><svg viewBox={box} aria-hidden="true"><path d={d} fill="currentColor" /></svg></a>)}</span>;

/** At the end of a link to another site: an arrow for the eye, and the same in words for everybody else. */
export const NewTab = () => <>{'\u2060'}<svg className="away" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 10 10 2M3.5 2H10v6.5" /></svg><span className="unseen"> {t.tab}</span></>;
/** A link to another site opens beside this one, and says so to someone who cannot see it happen. */
const To = ({ href, children }) => (href.startsWith('/') ? <a href={href}>{children}</a> : <a href={href} target="_blank" rel="noreferrer">{children}<NewTab /></a>);

/** Which section is on the screen, for the front page only. */
function useSection(home) {
  const [at, setAt] = useState('');
  useEffect(() => {
    if (!home) return;
    const seen = new Set(), eye = new IntersectionObserver((list) => { for (const x of list) x.isIntersecting ? seen.add(x.target.id) : seen.delete(x.target.id); setAt([...seen][0] || ''); }, { rootMargin: '-45% 0px -54%' });
    for (const id of SECTIONS) { const el = document.getElementById(id); if (el) eye.observe(el); }
    return () => eye.disconnect();
  }, [home]);
  return at;
}

/** `page` is 'home', 'live', 'cases' or nothing. The menu is a <details>, so it opens even before this code has arrived. */
export function Head({ page }) {
  const at = useSection(page === 'home'), menu = useRef(null), base = page === 'home' ? '' : '/';
  const links = [['/live', t.nav.live, page === 'live' && 'page'], ['/cases', t.nav.cases, page === 'cases' && 'page'], ...SECTIONS.map((id) => [`${base}#${id}`, t.nav[id], at === id && 'true'])];
  const shut = () => { if (menu.current) menu.current.open = false; };
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && menu.current?.open) { shut(); menu.current.querySelector('summary').focus(); } }, away = (e) => { if (menu.current?.open && !menu.current.contains(e.target)) shut(); };
    addEventListener('keydown', key); addEventListener('pointerdown', away);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', away); };
  }, []);
  const list = links.map(([to, label, now]) => <a key={to} href={to} aria-current={now || undefined} onClick={shut}>{label}{now && <svg viewBox="0 0 120 8" preserveAspectRatio="none" aria-hidden="true"><path d="M2 5C22 2 40 2 60 4s38 2 58-1" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>}</a>);
  return (
    <header className="site-head band">
      <a className="skip" href="#main">{t.skip}</a>
      <a className="logo" href={page === 'home' ? '#demo' : '/'} aria-label={t.home}><Logo /></a>
      <nav aria-label={t.main}>{list}</nav>
      <div className="head-right"><Icons /><a className="app-link" href="/app">{t.app}</a>
        <details className="menu" ref={menu}><summary aria-label={t.menu}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8c6-1 12 1 18 0" /><path d="M3 16c6 1 12-1 18 0" /></svg></summary><div className="menu-sheet band"><nav aria-label={t.main}>{list}</nav><Icons /></div></details></div>
    </header>
  );
}

/** The footer asks for the third line of the order, and at the very end we sign it, as large as the page allows. */
export function Foot() {
  const line = useRef(null), seen = useInView(line, { once: true, margin: '0px 0px -120px' }), calm = useReducedMotion();
  return (
    <footer className="site-foot band">
      <div className="foot-ask"><p className="foot-h">{t.ask}</p><div><p>{t.what}</p><div className="acts"><a className="go" href="/app">{t.app}</a><a className="quiet" href="/live">{t.rob}</a></div></div></div>
      <div className="foot-map"><div className="foot-name"><a href="/"><Logo /></a><Icons /></div>
        <div className="foot-cols">{COLUMNS.map(([k, links]) => <nav key={k} aria-label={t.heads[k]}><h3>{t.heads[k]}</h3><ul>{links.map(([name, to]) => <li key={name}><To href={to}>{t.links[name]}</To></li>)}</ul></nav>)}</div></div>
      <p className="foot-base">{t.base} {BASE.map(([name, to], i) => <span key={name}>{i > 0 && (i === BASE.length - 1 ? ` ${t.and} ` : ', ')}<To href={to}>{t.links[name]}</To></span>)}</p>
      <div className="foot-sign" ref={line} aria-hidden="true">
        <Cross /><svg className="foot-ink" viewBox="0 0 126 46"><motion.path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" initial={{ pathLength: 0, pathSpacing: 2, opacity: 0 }} animate={seen || calm ? { pathLength: 1, pathSpacing: 2, opacity: 1 } : {}} transition={{ duration: calm ? 0 : 1.6, ease: [0.5, 0, 0.3, 1], opacity: { duration: 0.01 } }} /></svg>
      </div>
      <div className="foot-end"><p>© 2027 Countersign</p><To href={`${REPO}/blob/HEAD/LICENSE`}>{t.licence}</To><p>{t.privacy}</p><p>{text.foot}</p></div>
    </footer>
  );
}
