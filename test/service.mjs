// How the app talks to Safe's service, and what it keeps on this device. A made-up service, no network, no key.
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { safeAddress } from '../core/create.js';
import { nextFree, SERVICE } from '../core/safe-service.js';
import { plainTx, safeTxHash } from '../core/safe-tx.js';
import { amount } from '../alerts/words.js';

let good = 0, all = 0; const is = (what, ok, seen = '') => { all++; if (ok) good++; console.log(ok ? 'pass ' : 'FAIL ', what, ok ? '' : seen); };
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { askAgainFor, isBusy, serviceFetch } = await import('../src/console/service.js'), { draftOf, drafts, dropDraft, keepDraft } = await import('../src/console/drafts.js');

let asked = [], answer = () => [200, {}];
globalThis.fetch = async (url) => { asked.push(url); const [s, b] = await answer(url); return new Response(JSON.stringify(b), { status: s }); };
const at = (p) => `http://127.0.0.1/${p}`, seen = () => { const a = asked; asked = []; return a; };

await serviceFetch(at('a')); await serviceFetch(at('a')); is('the same question is asked once', seen().length === 1);
await serviceFetch(at('a'), { fresh: true }); is('but asked again when an older answer will not do', seen().length === 1);
await serviceFetch(at('a')); is('and that answer is then used by the others', seen().length === 0);
askAgainFor(at('a')); await serviceFetch(at('a')); is('one answer can be forgotten', seen().length === 1);
{ const l = ['list1', 'list2', 'list3'].map((x) => serviceFetch(at(x))), one = serviceFetch(at('v2/multisig-transactions/0x12/')); await Promise.all([...l, one]); is('what a person opened goes before the lists', seen().findIndex((u) => u.includes('0x12')) === 1); }
{ let n = 0; answer = () => (++n < 2 ? [429, {}] : [200, {}]); const r = await serviceFetch(at('busy')); is('turned away once: asked again', r.status === 200 && seen().length === 2); }
{ answer = () => [429, {}]; const r = await serviceFetch(at('by itself'), { fresh: true, once: true }); is('a page that asks by itself is turned away once, and does not insist', r.status === 429 && seen().length === 1); is('and everything that asks by itself then asks less', isBusy()); }
{ const e = Object.assign(new Error('slow'), { name: 'TimeoutError' }); answer = () => { throw e; }; const said = await serviceFetch(at('slow')).then(() => '', (x) => x.name); is('no answer in time: not asked again while someone waits', said === 'TimeoutError' && seen().length === 1); }
answer = () => [200, {}]; is('one that failed does not stop the next', (await serviceFetch(at('next'))).ok); seen();

// Two owners, one after the other: the second must not be given the number the first has just taken.
{ const safe = '0x0fd93e1e27B2599207726e59456E13b76645c4da', tx = plainTx({ to: safe, nonce: 5n }), raw = { ...Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v])), safe, safeTxHash: safeTxHash(safe, tx), confirmations: [] };
  let list = []; answer = () => [200, { results: list, next: null }]; const plain = (u, o) => serviceFetch(u.replace(SERVICE, at('svc')), o), fresh = (u, o) => plain(u, { ...o, fresh: true });
  await nextFree(safe, 5n, [], plain); list = [raw];
  is('an old list gives a number that is taken (why the next line matters)', await nextFree(safe, 5n, [], plain) === 5n); is('a new payment asks afresh and gets the next number', await nextFree(safe, 5n, [], fresh) === 6n); }

// A new Safe that is not created yet
{ const me = privateKeyToAccount(generatePrivateKey()).address, salt = `0x${'ab'.repeat(32)}`, d = { owners: [me], threshold: 1, salt, safe: safeAddress(me, salt), policy: `0x${'11'.repeat(20)}`, enroll: '0x1234' };
  keepDraft(d); is('its number is kept on this device', draftOf(d.safe.toLowerCase())?.salt === salt);
  store.set('countersign/opening', JSON.stringify([{ ...d, safe: '0x0fd93e1e27B2599207726e59456E13b76645c4da' }, d])); is('one whose address does not follow from its owner and number is not offered', drafts().length === 1 && drafts()[0].safe === d.safe);
  dropDraft(d.safe); is('and it is gone once the Safe is there', drafts().length === 0); store.set('countersign/opening', '{'); is('damaged storage is no draft', drafts().length === 0);
  const set = localStorage.setItem; localStorage.setItem = () => { throw new Error('full'); }; let failed = false; try { keepDraft(d); } catch { failed = true; } localStorage.setItem = set; is('when it cannot be kept, nobody is sent on', failed); }

// Amounts in alerts
is('alerts keep every digit of a large amount', amount(123456789012345678901234567n, 18, 'en-US') === '123,456,789.01234567'); is('and never call a small one 0', amount(1n, 18, 'en-US') === 'under 0.00000001' && amount(0n, 18, 'en-US') === '0' && amount(1n, 6, 'en-US') === '0.000001');
console.log(`${good}/${all} passed`); process.exit(good === all ? 0 : 1);
