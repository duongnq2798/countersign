// Every word on the page of a Safe, /safe/0x…
import { glue } from '../text.js';

const keys = (n) => `${n} stolen ${n === 1 ? 'key' : 'keys'}`;
export const text = glue({
  title: (a) => `What could a thief take from ${a}?`, description: (a) => `See what stolen owner keys can do to ${a} on X Layer, and what changes with a post-quantum approval. A simulation. Nothing is sent.`,
  reading: 'Reading this address on X Layer…', slow: 'X Layer is slow to answer. Still asking.',
  h: {
    open: (n) => `${keys(n)} ${n === 1 ? 'empties' : 'empty'} this Safe.`, openEmpty: (n) => `${keys(n)} ${n === 1 ? 'takes' : 'take'} over this Safe.`, shut: 'Owner keys alone cannot empty this Safe.', leaving: 'Right now, owner keys alone can take Countersign off this Safe.',
    half: 'Countersign is on, but not protecting this Safe.', unknown: 'We cannot judge this one.', failed: 'Countersign did not stop this theft.',
    wallet: 'This is a wallet, not a Safe.\nOne key moves everything here.', walletOff: 'This is a wallet, not a Safe.\nIts ordinary key is turned off.', fresh: 'There is no Safe here on X Layer.', contract: 'This is a contract, but not a Safe.', silent: 'X Layer did not answer.',
  },
  d: {
    open: (n, m) => (m === 1 ? 'It has one owner key and asks for nothing else. It cannot tell a thief with that key from its owner.' : `It asks for ${n} of its ${m} owner keys and nothing else. It cannot tell a thief with ${n === 1 ? 'one of them' : n === m ? (m === 2 ? 'both of them' : 'all of them') : `any ${n} of them`} from its owners.`),
    shut: 'A payment also needs a post-quantum approval, made with a key that is not one of the owners’ keys. X Layer checks it before any money moves.',
    leaving: (date) => `The owners announced an exit, the public wait is over, and nobody objected. Until ${date} they can switch Countersign off or change its keys without an approval.`,
    half: 'It has no approval keys set, or its setup is not complete. Finish it before you rely on it.',
    wallet: 'Whoever holds its key can send everything away at once. A Safe can ask for more than one key, and with Countersign also for a key of a different kind.',
    walletOff: 'X Layer no longer accepts that key for this account, as after OKX’s post-quantum upgrade. This page only judges Safes.',
    fresh: 'No contract is at this address and nothing was ever sent from it. If it is a wallet, one key moves everything in it. If you expected a Safe, check the address: the same one can be a Safe on another network and nothing here.',
    contract: 'It does not answer the questions that every Safe answers, so there is nothing we can say about it.',
    silent: 'So we know nothing about this address right now, good or bad.',
  },
  why: {
    version: 'It runs code that we have not tested. We tested every official build of Safe 1.3.0, 1.4.1 and 1.5.0 on X Layer.', silent: 'One of our questions about it got no answer.',
    modules: 'It has a module, an add-on that can move money without owner signatures. We do not know what that module allows.', guard: 'It has a guard of another maker, an add-on that checks each payment. We do not know what that one stops.', old: 'It uses our first test version of Countersign. This page knows only the current one.',
    upgraded: 'Some of its owners turned their ordinary key off, as after OKX’s post-quantum upgrade. The ordinary keys that are left are not enough to pay.', contracts: 'Some of its owners are contracts, and the ordinary keys among the owners are not enough to pay. It depends on who controls those contracts.',
  }, needs: (n, m) => `For a payment it asks for ${n} of its ${m} ${m === 1 ? 'owner' : 'owners'}.`,
  holds: 'It holds', nothing: 'none of the tokens this page reads', mute: (l) => `${l} did not answer, so ${l.includes(',') ? 'those balances are' : 'that balance is'} unknown.`, others: 'OKB and nine well-known tokens are read. It may hold others.', rest: (l, n) => (n ? `${l} and ${n} more` : l), explorer: 'See it on the explorer',
  sample: 'Our own test Safe, not a customer’s.', demo: 'Demo Safe, made on our live page. We paid its fees.',
  // the robbery
  key: 'Owner key', keys: (n) => `Keys 2 to ${n}`, counted: 'Counted', taken: 'Taken', label: 'Take over the Safe',
  thief: { h: 'What the thief has', b: (n, m) => (m === 1 ? 'The owner key' : n === m ? (m === 2 ? 'Both owner keys' : `All ${m} owner keys`) : `${n} of ${m} owner keys`), c: (n, m) => (n === m ? 'Only in this simulation' : `Any ${n} will do`), d: 'We have nobody’s keys, and this page asks for none. The node is told that these owners agreed.' },
  steps: {
    start: { h: 'See it happen, to this very Safe.', d: 'Its real contracts, owners and balance, on X Layer’s newest block. It is a simulation: nothing is sent and nothing changes.' },
    today: { h: 'Today: taken.', d: 'Enough owner keys agreed, so the Safe paid. Now the same again with Countersign on.' }, todayEmpty: { h: 'Today: taken.', d: 'Enough owner keys agreed, so the Safe made the thief an owner. Now the same again with Countersign on.' }, turning: { h: 'Same Safe, same address, same owners.', d: 'In the simulation its owners now turn Countersign on. The thief still has the keys.' },
    held: { h: 'With Countersign: refused.', d: 'Same Safe, same address, same owners, same stolen keys. The countersignature is missing, so X Layer refused.' },
    now: { h: 'Refused. The money stayed in the Safe.', d: 'The owner keys were enough for the Safe, and not for its guard. The countersignature is missing, so X Layer refused.' }, nowEmpty: { h: 'Refused. The owners stayed the same.', d: 'The owner keys were enough for the Safe, and not for its guard. The countersignature is missing, so X Layer refused.' },
    half: { h: 'Today: taken.', d: 'The second half, with Countersign on, did not finish. So we do not show a result for it.' }, failed: { h: 'The thief was not stopped.', d: 'This is not what Countersign is for. Do not rely on it for this Safe, and tell us.' }, odd: { h: 'We cannot judge this one.', d: 'The simulation ended in a way we do not know, so we do not show a result.' }, moved: { h: 'This Safe changed a moment ago.', d: 'What you see above is read again. Press once more.' },
  },
  go: (what) => `Steal ${what}`, all: 'Steal everything', goOwner: 'Take over this Safe', busy: { rob: 'Asking X Layer…', on: 'Turning it on…' }, again: 'Run it again', code: 'The contract’s own reason', net: 'X Layer did not answer, so there is no result. Try again.',
  sim: 'A simulation. Nothing is sent.', block: (l) => `Simulated on X Layer’s ${l.length > 1 ? 'blocks' : 'block'} ${l.join(' and ')}. Nothing was sent.`,
  two: { h: 'The same theft, twice', hOne: 'What X Layer answered', on: 'With Countersign', today: 'Today', now: 'This Safe now', bare: 'Without Countersign', no: 'Nothing left the Safe', noOwner: 'The owners stayed the same', got: (l) => `The thief gets ${l}`, gotOwner: 'The thief becomes an owner who needs nobody else', bareD: 'The same simulation with the guard switched off' },
  protect: 'Protect this Safe', finish: 'Finish the setup', open: 'Open it in the app', copy: 'Copy link', copied: 'Copied', noCopy: 'Copy it from the address bar', share: 'Share', create: 'Create a protected Safe', retry: 'Try again',
  send: 'Send this page to the other owners, or to anyone whose money is in this Safe.',
  // real transactions
  real: { h: 'It also happened for real', hPaid: 'An approved payment, for real', d: 'These are transactions on X Layer mainnet. Each was checked again just now.', theftDemo: 'A thief with both owner keys tried this on mainnet.', theft: 'Someone with enough owner keys tried this without an approval.', refused: 'Refused', noKey: 'No countersignature', then: 'Then it was approved with a post-quantum signature.', paid: 'It was approved with a post-quantum signature.', paidWord: 'Paid', by: { phone: 'ML-DSA-65', paper: 'SLH-DSA, the paper key', earlier: 'Approved earlier' }, on: 'X Layer mainnet', block: (b) => `Block ${b}`, see: 'See the transaction' },
  // what this does not say
  edges: {
    h: 'What owner keys alone can still do', hOpen: 'What they could still do with Countersign on',
    rules: 'Pay inside approved budgets', rulesD: 'A budget or a regular payment that was approved once can be paid by the owners without asking again, to that payee only.', rulesWait: 'Looking for them…', rulesNone: 'We found none that is active now.', rulesDown: 'Safe’s service did not answer, so we cannot say whether there are any.', rulesSome: 'Safe’s service does not list everything this Safe did, so there may be others.', rulesFrozen: 'Somebody with an approval key objected to an exit. Until the next approved payment, none of them works.',
    left: (x) => `${x} left`, until: (d) => `until ${d}`, to: 'to', period: { day: 'each day', week: 'each week', month: 'each month' }, list: (n) => `The same ${n === 1 ? 'payment' : `${n} payments`} again`, strange: 'a token this page cannot name',
    exit: 'Leave, after a public wait', exitD: 'Owners can announce that they leave or change the keys. It opens after 7 to 30 days, and whoever holds the phone key or the paper key can object in that time.', exitNone: 'Nothing is announced now.', exitOn: (d) => `An exit is announced. It opens on ${d}.`, exitKeys: (d) => `A change of the approval keys is announced. It opens on ${d}.`, exitOpen: (d) => `It is open now, until ${d}.`, contested: (d) => `An approval key objected. Objections work until ${d}.`,
    spend: 'Permissions given to others', spendD: 'If this Safe allowed another address to spend its tokens, that address can still do so. No guard of a Safe sees it, and this page does not look for it.', older: (v) => `On Safe ${v} a module that somebody hid before the setup could still move money, and nobody can see it from outside. Safe 1.5.0 closes that.`,
    before: 'Before you protect it', change: 'What changes for you', open: 'With Countersign on, the owners could still pay inside budgets that were approved before. They could also leave after a public wait of 7 to 30 days, in which the approval key can object.',
  },
  facts: { h: 'What we read', holds: 'Holds', owners: 'Owners', need: (n, m) => `${n} of ${m} must agree`, off: (n) => `${n} turned the ordinary key off`, contract: (n) => `${n} ${n === 1 ? 'is a contract' : 'are contracts'}`, version: 'Safe version', tested: 'tested by us', untested: 'not tested by us', modules: 'Modules', guard: 'Guard', ours: 'Countersign', none: 'None', last: 'Last approved', lastBy: { phone: 'with the phone key', paper: 'with the paper key', earlier: 'ahead of time', null: 'when Countersign was set up' }, unknown: 'No answer', at: 'Read at block' },
  wallet: { h: 'Safes this wallet owns', wait: 'Asking Safe’s service…', none: 'Safe’s service knows none on X Layer.', down: 'Safe’s service did not answer, so we cannot list them.', more: (n) => `And ${n} more` },
  check: { h: 'Look at another address', label: 'Any address on X Layer', b: 'Look', sample: 'See our own test Safe' },
  bad: { h: 'That is not a full address.', typo: 'One character of this address is wrong.', form: 'An address starts with 0x and has 40 letters and digits after it. Paste it here again.', typoD: 'The capital letters in an address are a check, and here they do not fit. Copy it again from where you got it.' },
});
