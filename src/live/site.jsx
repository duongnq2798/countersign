// What the computer's page and the phone's page of the mainnet demo share.
import { useState } from 'react';
import { formatEther } from 'viem';
import { net } from '../console/net.js';
import { glue, text as common } from '../text.js';
import { Slow } from './engine.js';
import { resultPath } from './keep.js';
import { text as own } from './text.js';

export const t = { ...common, ...glue(own) };
export const okb = formatEther;
export const Okb = ({ value }) => <span className="num">{okb(value)}</span>;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The private chain's address belongs in a link only while developing. */
export const devOnly = () => (net.dev ? location.search : '');

/** One question to our server. Its answer is a word from `err` or `closed`, never text to show as it is. */
export async function ask(body) {
  let r, d;
  try { r = await fetch(`/api/live${net.dev ? `?dev=${encodeURIComponent(net.nodes[0])}` : ''}`, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(body ? 30000 : 9000) }); d = await r.json(); } catch { throw new Error('net'); }
  if (!r.ok) throw new Error(typeof d?.error === 'string' ? d.error : 'net');
  return d;
}
export const wordFor = (e) => { const w = e instanceof Slow ? 'slow' : e.message; return t.err[w] || t.closed[w] ? w : 'net'; };
export const say = (w) => t.err[w] || t.closed[w];

/**
 * Asks again and again until `work` answers true. A page nobody looks at does not ask, and after three minutes it asks less often.
 * @param work given a function that says whether its answer is still wanted  @param silent told when X Layer has said nothing for a while, and when it speaks again
 * @returns a function that stops it
 */
export function often(work, ms, silent = () => {}) {
  let on = true, heard = Date.now(); const begun = heard, alive = () => on;
  const watch = setInterval(() => !document.hidden && Date.now() - heard > 8000 && silent(true), 1000), stop = () => { on = false; clearInterval(watch); };
  (async () => {
    while (on) {
      if (document.hidden) heard = Date.now();
      else try { const done = await work(alive); heard = Date.now(); if (on) silent(false); if (done) return stop(); } catch (e) { console.warn(e); }
      await new Promise((r) => setTimeout(r, Date.now() - begun > 180_000 ? Math.max(ms, 3000) : ms));
    }
  })();
  return stop;
}

export function Copy({ value, label, className = 'quiet', onCopy }) {
  const [was, setWas] = useState('');
  const go = async () => { onCopy?.(); let x = 'copied'; try { await navigator.clipboard.writeText(value); } catch { x = 'cannot'; } setWas(x); setTimeout(() => setWas(''), 2500); };
  return <button type="button" className={className} onClick={go}><span aria-live="polite">{was ? t.keep[was] : label}</span></button>;
}
/** The end of a run, to keep and to send: one sentence and one link with public things in it. */
export function Keep({ run }) {
  const k = t.keep, url = location.origin + resultPath(run, devOnly()), said = run.theft ? k.said : k.saidPaid;
  return (
    <div className="keep">
      <div><h3>{k.h}</h3><p className="said">{said}</p><a href={url} className="mono">{url.replace(/^https?:\/\//, '')}</a><p className="fine">{k.d}</p></div>
      <div className="acts"><Copy value={url} label={k.copy} className="go" />{navigator.share && <button type="button" className="quiet" onClick={() => navigator.share({ text: said.replaceAll('\u00a0', ' '), url }).catch(() => {})}>{k.share}</button>}</div>
    </div>
  );
}
