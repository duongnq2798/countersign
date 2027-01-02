// The words of the page of use cases, and of its section in README.md, which scripts/cases-docs.mjs writes from here.
// What happened is not in here: it is in deployments/cases-196.json, and every visitor can have X Layer confirm it.
import { glue } from '../text.js';

/** Steps that only set a Safe up. They are the same for every job. */
export const SETUP = ['open', 'fund'];
/** The third line of a step that is not simply "nobody approved": a key that was wrong, one phone by itself, or the keys that vouch for a new one. Everything else follows from the step. */
export const LINE = { 'stolen/forge': 'forged', 'phone/found': 'old', 'pair/one': 'half', 'refuse/push': 'late', 'phone/enroll': 'enrolled', 'pair/keep': 'alone', 'refuse/say': 'alone', 'exit/veto': 'alone', 'exit/queue': 'missing' };
/** Steps that no owner signed. */
export const NO_OWNERS = ['phone/enroll', 'pair/keep', 'refuse/say', 'exit/veto'];
/** @returns what stands on the third line of this step, as a key of `text.sign`, or '' */
export const lineOf = (id, step, by, refused) => LINE[`${id}/${step}`] ?? (by || (refused ? 'missing' : 'spare'));
export const jobs = glue([
  { id: 'payroll', h: 'Payday', goal: 'Pay three people every month without taking out the phone each time.',
    proves: 'One approval covers this exact payroll, once a month. It covers no second run and no changed name.',
    steps: {
      rule: ['The phone approves the payroll: once a month, for a year', 'Approved', 'phone'],
      changed: ['Before payday: the same payroll with one name replaced', 'Refused'],
      pay: ['Payday. Two owners sign, and three people are paid', 'Paid', '', 'No phone needed'],
      twice: ['The same payroll a second time in January', 'Refused'],
    } },
  { id: 'supplier', h: 'A supplier with a budget', goal: 'Pay invoices the day they arrive, but never more than agreed.',
    proves: 'Inside the budget the owners are quick. Above it, or to another account, they need the phone again.',
    steps: {
      rule: ['The phone approves 0.00002 OKB a week for one supplier', 'Approved', 'phone'],
      bank: ['“We have a new account”: invoice 1, to another address', 'Refused'],
      first: ['Invoice 1, 0.000012 OKB', 'Paid', '', 'No phone needed'],
      second: ['Invoice 2, 0.000008 OKB. The week’s budget is used up', 'Paid', '', 'No phone needed'],
      over: ['Invoice 3 in the same week', 'Refused'],
    } },
  { id: 'stolen', h: 'Every owner key is stolen', goal: 'Keep the money, although the thief can sign as the owners.',
    proves: 'Every owner key together could not move this money or switch the protection off. A made-up approval key did not help either.',
    steps: {
      pay: ['The thief sends all the money out', 'Refused'],
      remove: ['The thief switches the protection off', 'Refused'],
      forge: ['The thief approves with a post-quantum key of their own', 'Refused'],
      move: ['The team moves 0.00003 OKB out to safety', 'Paid', 'phone'],
    } },
  { id: 'phone', h: 'The phone is lost', goal: 'Go on with a new phone, and make the old one worthless.',
    proves: 'The 24 words on paper bring in a new phone. From then on the old one approves nothing.',
    steps: {
      before: ['An ordinary payment with the first phone', 'Paid', 'phone'],
      enroll: ['The new phone’s public key is put on X Layer', 'Done', '', 'Changes nothing yet'],
      switch: ['The paper key approves the switch to the new phone', 'Approved', 'paper'],
      found: ['Somebody finds the old phone and approves a payment with it', 'Refused'],
      after: ['The new phone approves a payment', 'Paid', 'phone'],
    } },
  { id: 'pair', h: 'Two people must agree', goal: 'Let no single approver send money out, not even an honest one who was fooled.',
    proves: 'One approval of two counts for nothing. The first one can wait on X Layer until the second person is ready.',
    more: ['We also did this by hand in the app, on two devices:', ['the first approval was kept', '0x9100feb7c99344a0c5bd46e4cc1105d11456692d4bfb0e5f0de37b43b1e8c90c'], ['the second device added its own and paid', '0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d']],
    steps: {
      one: ['One approver alone tries to send 0.00003 OKB', 'Refused'],
      keep: ['The first approval is kept on X Layer for the second person', 'Kept', '', 'No money moves'],
      both: ['The second approver finds it there, adds theirs, and the payment runs', 'Paid', 'both'],
    } },
  { id: 'refuse', h: 'The owners were fooled', goal: 'Stop a payment that two owners have already signed.',
    proves: 'The phone shows who is really paid. After its no, even its own approval no longer counts for that payment.',
    steps: {
      say: ['The phone says no to a payment to a stranger', 'Stopped', '', 'One approver is enough'],
      push: ['The same payment again, now with the phone’s approval', 'Refused'],
      right: ['The right payment, approved', 'Paid', 'phone'],
    } },
  { id: 'exit', h: 'The thief asks to leave', goal: 'Notice in time when somebody wants to remove the protection.',
    proves: 'Leaving without an approval needs a public wait, 30 days here. One approver ends it at once.',
    steps: {
      queue: ['With the owner keys, the thief asks to remove the protection', 'Waits', '', '30 days, in public'],
      early: ['The thief does not wait', 'Refused'],
      veto: ['The phone cancels the request', 'Cancelled', '', 'One approver is enough'],
      move: ['The team moves 0.00003 OKB out to safety', 'Paid', 'phone'],
    } },
  { id: 'token', h: 'Paying in a token', goal: 'Use other contracts and tokens from the Safe, with the same rules.',
    proves: 'One approval can cover several calls, and a budget works in a token as it does in OKB.',
    steps: {
      wrap: ['One approval, three calls: wrap OKB, pay a contractor in WOKB, set a monthly budget', 'Paid', 'phone'],
      inside: ['The next invoice, 0.000015 WOKB, inside the budget', 'Paid', '', 'No phone needed'],
      over: ['One more, above the budget', 'Refused'],
    } },
]);
export const text = glue({
  title: 'Use cases on mainnet', h: 'Eight use cases,\nrun on mainnet', d: 'Countersign adds a second lock to a shared Safe: the owners sign, and a phone approves with a post-quantum key. Here is what that does on payday, when a phone is lost, or when every owner key is stolen.', ours: 'Our own test Safes, our own money, tiny amounts. A script held all the keys: the owners’, the phone’s and the thief’s.',
  sum: (all, yes, no) => `${all} real transactions. ${yes} went through, and ${no} were refused, as they should be.`,
  check: 'Run all of them again', checking: (n, all) => `${n} of ${all}…`, about: 'Your browser asks X Layer to play each one again, just before the block where it happened. Nothing is sent.',
  same: (n, all, other, silent) => (n === all ? `X Layer decides all ${all} the same way again.` : `${n} of ${all} the same way again.${other ? ` ${other} ended differently. Please tell us on GitHub.` : ''}${silent ? ` ${silent} got no answer. Try again.` : ''}`), row: (n, no) => `${n} transactions, ${no} refused`,
  goal: 'The goal', proves: 'What it proves', safe: 'This Safe today', tx: 'See the transaction', made: 'The Safe is made and protected', put: 'Money put in', day: (d) => `${d}, times in UTC`, fee: (n) => `Fee ${n} OKB`,
  again: 'Run it again', both: 'Run it again, with and without the approval', wait: 'Asking X Layer…', fail: 'X Layer did not answer. Try again.', setup: 'Before that',
  said: { went: (b) => `Goes through again just before block ${b}.`, no: (b, r) => `Refused again just before block ${b}. The contract’s reason: ${r}.`, bare: (r) => `Without the approval: refused. The contract’s reason: ${r}.`, other: 'X Layer answers something else now. Please tell us on GitHub.' },
  sign: { owners: 'Two owners signed', phone: 'Approved by the phone, ML-DSA-65', paper: 'Approved by the paper key, SLH-DSA', both: 'Approved by both, twice ML-DSA-65', missing: 'No approval', forged: 'A key that was never enrolled', old: 'The old phone’s key', half: 'Only one of the two', late: 'Approved, but it was stopped before', spare: 'Approved in advance', alone: 'Signed by one phone, ML-DSA-65', enrolled: 'Signed by the paper key, SLH-DSA, and the new phone, ML-DSA-65' },
  play: {
    h: 'Now you pay from this Safe', d: 'Say two owners have signed, but nobody has approved. X Layer plays your payment through on the real Safe, and for a later day it pretends that day has come. Nothing is sent.',
    to: 'To', amount: 'Amount', what: 'Payroll', when: 'When', supplier: 'The supplier', contractor: 'The contractor', other: 'Somebody else', asIs: 'As approved', name: 'One name replaced', more: 'One amount raised',
    now: { week: 'This week', month: 'This month' }, next: { week: 'Next week', month: 'Next month' }, end: 'After its last day', go: 'Pay', busy: 'Asking…', paid: 'Would be paid', no: 'Refused', idle: 'Not tried yet', ok: 'No phone needed: this was approved in advance.', fail: 'X Layer did not answer. Try again.',
    because: { last: 'That is more than is left, and the approval ends before the next period begins.', empty: 'The Safe does not hold that much at the moment.', to: 'The approval was for somebody else’s account, not this one.', name: 'This is not the payroll that was approved.', end: (d) => `The approval ended on ${d}.`, used: (p, d) => `That is more than is left ${p === 'week' ? 'this week' : 'this month'}. It starts again on ${d}.`, cap: 'That is more than was approved.', twice: (d) => `It was already paid this month. It works again from ${d}.` },
  },
  end: { code: 'The script that ran all of this', all: 'Every transaction, listed on GitHub' },
});
