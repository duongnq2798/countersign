// How the app talks to Safe's transaction service. It gives each visitor about two requests a second and a few thousand a month,
// so an app left open must not keep asking: requests go one at a time, an answer is used again for a while, and one that was
// turned away is asked once more. Sending something, or turning to another page, asks afresh.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP = 550, kept = new Map();
let last = 0, away = 0;
/** The service turned somebody away in the last minute, so whoever asks by itself should ask less. */
export const isBusy = () => Date.now() - away < 60_000;

async function ask(url, { once, ...o }) {
  for (let i = 0; ; i++) {
    if (url.startsWith('https:')) await pause(Math.max(0, last + GAP - Date.now()));
    last = Date.now();
    let r = null, error;
    try { r = await fetch(url, { ...o, signal: AbortSignal.timeout(12000) }); } catch (e) { error = e; } // a refusal without CORS headers also ends here
    if (r && r.status !== 429 && r.status < 500) return { status: r.status, body: await r.text() };
    if (!r || r.status === 429) away = Date.now();
    // Someone is waiting, so silence is not asked about again. Being turned away is.
    if (i === 2 || once || error?.name === 'TimeoutError') { if (r) return { status: r.status, body: '' }; throw error; }
    await pause(1200 * 2 ** i);
  }
}
/** What a person just asked for goes before what the page reads by itself. */
const waiting = [];
let busy = false;
async function next() { if (busy) return; busy = true; while (waiting.length) { const w = waiting.shift(); await ask(w.url, w.o).then(w.ok, w.no); } busy = false; }
const inLine = (url, o, first) => new Promise((ok, no) => { const w = { url, o, ok, no, first }; if (first) waiting.splice(waiting.filter((x) => x.first).length, 0, w); else waiting.push(w); next(); });
/** How long an answer may be used again, in ms: what already ran does not change; one open payment is looked at more often than the list. */
const age = (url) => (/executed=true/.test(url) ? 180_000 : /\/multisig-transactions\/0x/.test(url) ? 25_000 : 55_000);

/**
 * @param o.fresh true when an older answer will not do: for the number of a new payment, and for the signatures on one about to be sent
 * @param o.once the page asks by itself and will ask again, so being turned away is not repeated at once and nobody else has to wait for it
 */
export async function serviceFetch(url, { fresh, ...o } = {}) {
  if (o.method === 'POST') { const r = await inLine(url, o, true); kept.clear(); return new Response(r.body || null, { status: r.status }); }
  const was = kept.get(url);
  if (fresh || !was || Date.now() - was.at > age(url)) {
    const one = { at: Date.now(), job: inLine(url, o, (fresh && !o.once) || /\/multisig-transactions\/0x/.test(url)) };
    kept.set(url, one);
    one.job.then((r) => { if (r.status >= 400 && r.status !== 404 && kept.get(url) === one) kept.delete(url); }, () => { if (kept.get(url) === one) kept.delete(url); });
  }
  const { status, body } = await kept.get(url).job;
  return new Response(body || null, { status });
}
/** Forget answers older than this, so that the next question reaches the service. */
export const askAgain = (olderThan = 0) => { for (const [k, v] of kept) if (Date.now() - v.at >= olderThan) kept.delete(k); };
/** Forget one answer, however new it is. */
export const askAgainFor = (url) => kept.delete(url);
