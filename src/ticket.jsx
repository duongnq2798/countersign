// A real transaction as paper: what was paid is torn off, what was refused still hangs on its Safe.
import { useRef } from 'react';
import { Lines, Threads, useSheet, useWeave } from './guard.jsx';
import { NewTab } from './frame.jsx';
import { TX } from './links.js';
import { Cross, SIGNS } from './parts.jsx';
import { useMedia } from './show.jsx';

const HALVES = ['.p-stub', '.p-face'];
/**
 * `no`: it was refused. That order carries the lines of the Safe it hung on, drawn from the numbers of that Safe's key on X Layer.
 * @param stub up to three short facts, such as where and when
 */
export function Ticket({ no, what, word, how, stub, see, tx, lines }) {
  const root = useRef(null), down = useMedia('(max-width:620px)'), size = useSheet(root, down, HALVES), sheet = useWeave(no ? size : null, lines, down);
  return (
    <li className={no ? 'no' : ''}><a href={TX + tx} target="_blank" rel="noreferrer" ref={root} className={no && lines ? 'guarded' : ''}>
      {no && size && sheet?.own && <Threads sheet={size} lines={sheet} down={down} />}<span className="p-stub">{no && <Lines side="safe" sheet={size?.[0]} lines={sheet} on />}{stub.map((x, i) => (i ? <span key={x} data-clear>{x}</span> : <b key={x} data-clear>{x}</b>))}</span>
      <span className="p-face">{no && <Lines side="order" sheet={size?.[1]} lines={sheet} on />}<strong data-clear>{what}</strong>{no && <span className="p-lines" aria-hidden="true">{[0, 1].map((i) => <svg key={i} viewBox="0 0 126 46"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>)}<i><Cross /></i></span>}
            <span className="p-word"><b>{word}</b><em data-clear>{how}</em></span><u data-clear>{see}<NewTab /></u></span></a></li>
  );
}
