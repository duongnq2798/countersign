'use client';
// What stands at /safe/ followed by something that is not an address.
import { Foot, Head } from '../frame.jsx';
import { Field } from '../guard.jsx';
import { Find } from './Find.jsx';
import { SAMPLE_PAGE } from '../console/sample.js';
import { text } from './text.js';

export const Other = ({ h }) => <div className="other"><Field /><h2 data-clear>{h || text.check.h}</h2><Find label={text.check.label} button={text.check.b} /><p className="tries" data-clear><a href={SAMPLE_PAGE}>{text.check.sample}</a></p></div>;
export default function Bad({ why }) {
  const t = text.bad;
  return <div className="safe-page"><Head /><main id="main" tabIndex={-1}><section className="band demo"><div className="intro"><h1>{why === 'typo' ? t.typo : t.h}</h1><p>{why === 'typo' ? t.typoD : t.form}</p></div><Other /></section></main><Foot /></div>;
}
