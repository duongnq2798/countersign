'use client';
// The line where somebody writes an address. It leads to that address's own page, where it is read.
import { useState } from 'react';
import { text } from './text.js';
import { readInput } from './verdict.js';

/** The page of an address. A development build keeps the private chain it was pointed at. */
export const pageOf = (address) => `/safe/${address}${process.env.NODE_ENV === 'development' && /^\?dev=/.test(location.search) ? location.search : ''}`;
export function Find({ id = 'find', label, button }) {
  const [value, setValue] = useState(''), [bad, setBad] = useState(''), t = text.bad;
  return <>
    <form data-clear onSubmit={(e) => { e.preventDefault(); const x = readInput(value); setBad(x.bad || ''); if (x.address) location.assign(pageOf(x.address)); }}><label htmlFor={id}>{label}</label><div className="written"><input id={id} value={value} onChange={(e) => { setValue(e.target.value); setBad(''); }} placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck="false" aria-invalid={!!bad} aria-describedby={`${id}-err`} /><button className="go dark">{button}</button></div></form>
    <p id={`${id}-err`} className="oops" role="alert" data-clear={bad ? '' : undefined}>{bad && `${bad === 'typo' ? t.typo : t.h} ${bad === 'typo' ? t.typoD : t.form}`}</p>
  </>;
}
