'use client';
// Eight jobs that were run on X Layer mainnet (scripts/cases.mjs), and what each of them proves. What happened comes from the file of that run.
// Whether it is so, the visitor asks X Layer: every transaction can be played through once more, and three of the Safes can be paid from in a simulation.
import { useRef, useState } from 'react';
import { formatEther, zeroAddress } from 'viem';
import ran from '../../deployments/cases-196.json';
import { rpc } from '../chain.js';
import { Foot, Head, NewTab } from '../frame.jsx';
import { Field } from '../guard.jsx';
import { REPO, TX, file } from '../links.js';
import { Cross, SIGNS } from '../parts.jsx';
import lines from '../sample-lines.json';
import { afterEnd, chainTime, nextPeriod, replay, stepsOf, tryToPay } from './replay.js';
import { NO_OWNERS, SETUP, jobs, lineOf, text as t } from './text.js';

const ALL = stepsOf(ran), REFUSED = ALL.filter((x) => x.s.refused).length, two = (n) => String(n).padStart(2, '0');
const clock = (at) => { const d = new Date(at * 1000); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`; };
const day = (s) => new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const small = (fee) => { const n = Number(fee); return n.toFixed(Math.max(0, 1 - Math.floor(Math.log10(n)))); };
/** `of`: the heading it belongs to, for somebody who hears the links one by one. */
const Out = ({ to, children, id, of }) => <a id={id} aria-labelledby={of && `${id} ${of}`} href={to} target="_blank" rel="noreferrer">{children}<NewTab /></a>;
const Ink = ({ i }) => <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;

const BAD = ['missing', 'forged', 'old', 'half', 'late'];
/** Who signed: two owners, and the third line that this product adds. */
function Signed({ id, step, by, refused }) {
  const line = lineOf(id, step, by, refused), owners = !NO_OWNERS.includes(`${id}/${step}`);
  if (!owners && !line) return null;
  return (
    <span className={`signed ${BAD.includes(line) ? 'is-bad' : line === 'spare' ? 'is-spare' : ''}`}>
      {owners && <span className="own-two"><Ink i={0} /><Ink i={1} /><em>{t.sign.owners}</em></span>}
      {line && <span className="own-third"><i>{BAD.includes(line) ? <Cross /> : line === 'spare' ? null : <Ink i={2} />}{(line === 'both' || line === 'enrolled') && <Ink i={0} />}</i><em>{t.sign[line]}</em></span>}
    </span>
  );
}

function Said({ x }) {
  if (!x) return null;
  if (x === 'wait') return <p className="said">{t.wait}</p>;
  if (x === 'fail') return <p className="said is-bad">{t.fail}</p>;
  if (!x.same) return <p className="said is-bad">{t.said.other}</p>;
  return <p className="said">{x.went ? t.said.went(x.block) : t.said.no(x.block, x.reason)}{x.bare && <><br />{t.said.bare(x.bare)}</>}</p>;
}

function Job({ job, seen, ask, quiet }) {
  const c = ran.cases[job.id], started = c.steps.open.at, h = `${job.id}-h`;
  return (
    <section id={job.id} className="band job" aria-labelledby={h}>
      <div className="job-say"><h2 id={h}>{job.h}</h2>
        <dl><dt>{t.goal}</dt><dd>{job.goal}</dd><dt>{t.proves}</dt><dd>{job.proves}</dd></dl>
        <a className="inline" id={`${h}-safe`} aria-labelledby={`${h}-safe ${h}`} href={`/safe/${c.safe}`}>{t.safe}</a></div>
      <div className="roll"><Field n={lines} />
        <p className="roll-top"><b data-clear>{t.day(`${day(started)} 2027`)}</b><span data-clear>{t.setup}: {SETUP.map((k, i) => <span key={k}>{i > 0 && ', '}<Out id={`${h}-${k}`} of={h} to={TX + c.steps[k].tx}>{[t.made, t.put][i]}</Out></span>)}</span></p>
        <ol>{Object.entries(job.steps).map(([k, [what, word, by, note]]) => {
          const s = c.steps[k], x = seen[`${job.id}/${k}`], id = `${job.id}-${k}`;
          return (
            <li key={k} className={s.refused ? 'no' : ''}>
              <span className="when"><b>{clock(s.at)}</b><span>{t.fee(small(s.fee))}</span></span>
              <div className="what"><h3 id={id}>{what}</h3><Signed id={job.id} step={k} by={by} refused={s.refused} />
                <p className="links"><Out id={`${id}-tx`} of={id} to={TX + s.tx}>{t.tx}</Out><button type="button" id={`${id}-run`} aria-labelledby={`${id}-run ${id}`} aria-disabled={x === 'wait'} onClick={() => x !== 'wait' && ask(`${job.id}/${k}`)}>{by ? t.both : t.again}</button></p>
                <div aria-live={quiet ? 'off' : 'polite'}><Said x={x} /></div></div>
              <span className="word"><b>{word}</b>{note && <em>{note}</em>}</span>
            </li>
          );
        })}</ol>
        {job.more && <p className="more">{job.more[0]} {job.more.slice(1).map(([label, tx], i) => <span key={tx}>{i > 0 && ', '}<Out to={TX + tx}>{label}</Out></span>)}.</p>}
      </div>
      {PLAYS[job.id] && <Play job={job.id} />}
    </section>
  );
}

// ------------------------------------------------------------------ pay from it yourself
const p = t.play, E12 = 10n ** 12n;
/** What can be chosen, and the payment that comes of it. The first choice of each row is the one that stands there at the start. */
const PLAYS = {
  payroll: { period: 'month', unit: 'OKB', lastDay: ran.cases.payroll.order.lastDay, rows: [['what', ['asIs', 'name', 'more'], (k) => p[k]]],
    pays: ({ what }) => ran.cases.payroll.pays.map(([to, n], i) => [zeroAddress, what === 'name' && !i ? ran.thief : to, BigInt(n) + (what === 'more' && !i ? E12 : 0n)]) },
  supplier: budget('supplier', ['12', '20', '30'], 'OKB'),
  token: budget('token', ['5', '6', '30'], 'WOKB'),
};
function budget(id, amounts, unit) {
  const { budget: b } = ran.cases[id];
  return { period: b.period, unit, cap: BigInt(b.cap), lastDay: b.lastDay, rows: [['to', ['payee', 'other'], (k) => (k === 'other' ? p.other : id === 'token' ? p.contractor : p.supplier)], ['amount', amounts, (k) => `${formatEther(BigInt(k) * E12)} ${unit}`]],
    pays: ({ to, amount }) => [[b.token, to === 'other' ? ran.thief : b.to, BigInt(amount) * E12]] };
}

function Play({ job }) {
  const g = PLAYS[job], rows = [...g.rows, ['when', ['now', 'next', 'end'], (k) => (k === 'end' ? p.end : p[k][g.period])]];
  const [pick, setPick] = useState(Object.fromEntries(rows.map(([k, list]) => [k, list[0]]))), [out, setOut] = useState(null), turn = useRef(0);
  /** The contract only says that an approval is missing. Why the one it has does not fit follows from what was chosen. */
  const because = (at, when) => (pick.to === 'other' ? p.because.to : pick.what === 'name' || pick.what === 'more' ? p.because.name : when >= afterEnd(g.lastDay) ? p.because.end(`${day(g.lastDay * 86400)} ${new Date(g.lastDay * 864e5).getUTCFullYear()}`) : g.cap && BigInt(pick.amount) * E12 > g.cap ? p.because.cap : at >= afterEnd(g.lastDay) ? p.because.last : g.cap ? p.because.used(g.period, day(at)) : p.because.twice(day(at)));
  async function pay() {
    const mine = ++turn.current; setOut('wait');
    try {
      const now = await chainTime(rpc), next = nextPeriod(g.period, now), when = { now, next, end: afterEnd(g.lastDay) }[pick.when], r = await tryToPay(rpc, ran.cases[job], g.pays(pick), pick.when === 'now' ? 0 : when);
      if (r.reason && !['PostQuantumApprovalRequired', 'payment'].includes(r.reason)) throw new Error(r.reason);
      if (mine === turn.current) setOut({ paid: r.paid, why: r.paid ? p.ok : r.reason === 'payment' ? p.because.empty : because(next, when) });
    } catch { if (mine === turn.current) setOut('fail'); }
  }
  const choose = (k, v) => { turn.current++; setOut(null); setPick((was) => ({ ...was, [k]: v })); }, done = out?.why;
  return (
    <form className="play" onSubmit={(e) => { e.preventDefault(); if (out !== 'wait') pay(); }}>
      <div className="play-say"><h3>{p.h}</h3><p>{p.d}</p></div>
      <div className="play-rows">{rows.map(([k, list, label]) => <fieldset key={k}><legend>{p[k]}</legend>{list.map((v) => <label key={v}><input type="radio" name={`${job}-${k}`} checked={pick[k] === v} onChange={() => choose(k, v)} /><span>{label(v)}</span></label>)}</fieldset>)}</div>
      <div className="play-out"><button className="go" id={`${job}-pay`} aria-labelledby={`${job}-pay ${job}-h`} aria-disabled={out === 'wait'}>{out === 'wait' ? p.busy : p.go}</button>
        <p aria-live="polite" className={done ? (out.paid ? 'is-paid' : 'is-no') : ''}>{done ? <><b>{out.paid ? p.paid : p.no}</b><span>{out.why}</span></> : <span>{out === 'fail' ? p.fail : out === 'wait' ? t.wait : p.idle}</span>}</p></div>
    </form>
  );
}

// ------------------------------------------------------------------ the page
export default function Cases() {
  const [seen, setSeen] = useState({}), [run, setRun] = useState(null), busy = !!run && !run.over, count = (fits) => ALL.filter((x) => fits(seen[x.key])).length;
  const put = (k, v) => setSeen((was) => ({ ...was, [k]: v }));
  async function ask(key) { const { safe, s } = ALL.find((x) => x.key === key); put(key, 'wait'); const r = await replay(safe, s).catch(() => 'fail'); put(key, r); return r; }
  async function all() {
    if (busy) return;
    const queue = ALL.map((x) => x.key); let n = 0, silent = 0; setSeen({}); setRun({ n });
    // After four in a row without an answer there is no connection, and asking for the rest would only take minutes.
    await Promise.all(Array.from({ length: 4 }, async () => { for (let k; silent < 4 && (k = queue.shift());) { silent = (await ask(k)) === 'fail' ? silent + 1 : 0; setRun({ n: ++n }); } }));
    for (const k of queue) put(k, 'fail');
    setRun({ n, over: true });
  }
  return (
    <div className="cases-page"><Head page="cases" /><main id="main" tabIndex={-1}>
      <section className="band cases-top"><h1>{t.h}</h1><p className="sub">{t.d}</p><p className="ours">{t.ours}</p>
        <div className="index"><Field n={lines} />
          <p className="sum" data-clear>{t.sum(ALL.length, ALL.length - REFUSED, REFUSED)}</p>
          <ul>{jobs.map((j) => <li key={j.id}><a href={`#${j.id}`}><b data-clear>{j.h}</b>
            <span className="marks" aria-hidden="true">{ALL.filter((x) => x.id === j.id).map((x) => { const r = seen[x.key]; return <i key={x.key} className={`${x.s.refused ? 'no' : ''} ${r === 'wait' ? 'wait' : r?.same ? 'same' : r ? 'bad' : ''}`}><Mark no={x.s.refused} /></i>; })}</span>
            <span className="unseen">{t.row(ALL.filter((x) => x.id === j.id).length, ALL.filter((x) => x.id === j.id && x.s.refused).length)}</span></a></li>)}</ul></div>
        <div className="acts"><button type="button" className="go" aria-disabled={!!busy} onClick={all}>{busy ? t.checking(run.n, ALL.length) : t.check}</button><p role="status">{run && !busy ? t.same(count((r) => r?.same), ALL.length, count((r) => r && typeof r === 'object' && !r.same), count((r) => r === 'fail')) : t.about}</p></div></section>
      {jobs.map((j) => <Job key={j.id} job={j} seen={seen} ask={ask} quiet={busy} />)}
      <section className="band cases-end"><p className="fine"><Out to={`${REPO}#eight-use-cases-run-on-mainnet`}>{t.end.all}</Out> <Out to={file('scripts/cases.mjs')}>{t.end.code}</Out></p></section>
    </main><Foot /></div>
  );
}
const Mark = ({ no }) => <svg viewBox="0 0 20 20">{no ? <path d="M4 4l12 12M16 4L4 16" /> : <path d="M3 11l5 5L17 4" />}</svg>;
