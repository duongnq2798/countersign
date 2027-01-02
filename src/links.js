// Where the site sends people. One list, so the header, the footer and the sections cannot disagree.
import live from './console/addresses.json';
import { PROOF, SAMPLE } from './console/sample.js';

export const REPO = 'https://github.com/duongnq2798/countersign', X = 'https://x.com/countersign_pq', TX = 'https://www.oklink.com/x-layer/tx/';
export const file = (path) => `${REPO}/blob/HEAD/${path}`;
export const GUIDE = file('docs/USER_GUIDE.md'), FAQ = file('docs/FAQ.md');
export const MODEL = file('docs/SECURITY.md'), SOURCE = `https://repo.sourcify.dev/196/${live.core}`;
const on = (address) => `https://www.oklink.com/x-layer/address/${address}`, theft = PROOF.find(([k]) => k === 'theft')[1];

/** The footer's columns: [key of the heading, [[key of the label, address]]]. Their words are in text.js, `frame`. */
export const COLUMNS = [
  ['product', [['app', '/app'], ['create', '/app#/new'], ['demo', '/live'], ['cases', '/cases'], ['check', '/#check'], ['plans', '/#plans']]],
  ['code', [['sdk', `${REPO}/tree/HEAD/packages/sdk`], ['repo', REPO], ['solidity', file('contracts/v2/Countersign.sol')], ['run', `${REPO}#run-it`], ['issue', `${REPO}/issues`]]],
  ['chain', [['contract', on(live.core)], ['handler', on(live.handler)], ['source', SOURCE], ['safe', on(SAMPLE)], ['theft', TX + theft]]],
  ['security', [['how', '/#how'], ['proof', '/#proof'], ['model', MODEL], ['qa', file('docs/QA_REPORT.md')], ['faq', FAQ]]],
];
/** What Countersign stands on, in one sentence under the columns. */
export const BASE = [['xlayer', 'https://web3.okx.com/xlayer'], ['safes', 'https://safe.global'], ['mldsa', 'https://csrc.nist.gov/pubs/fips/204/final'], ['slhdsa', 'https://csrc.nist.gov/pubs/fips/205/final']];
