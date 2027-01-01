import '../../../src/stage.css';
import '../../../src/site.css';
import '../../../src/safe/safe.css';
import Bad from '../../../src/safe/Bad.jsx';
import Start from '../../../src/safe/Start.jsx';
import { text } from '../../../src/safe/text.js';
import { readInput } from '../../../src/safe/verdict.js';
import { short } from '../../../src/chain.js';
import { share } from '../../../src/share.js';

const read = async (params) => { const { address } = await params; try { return readInput(decodeURIComponent(address)); } catch { return { bad: 'form' }; } };
/** The server has not read this Safe, so a shared link says what the page does, never what it found. */
export async function generateMetadata({ params }) {
  const { address: a, bad } = await read(params);
  return a ? share(`/safe/${a}`, text.title(short(a)), text.description(short(a))) : { title: bad === 'typo' ? text.bad.typo : text.bad.h, robots: { index: false } };
}
export default async function Page({ params }) { const x = await read(params); return x.address ? <Start address={x.address} /> : <Bad why={x.bad} />; }

export const viewport = { themeColor: '#131211', viewportFit: 'cover' };
