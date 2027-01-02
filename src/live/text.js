export const text = {
  h1: ['Now steal it', 'for real.', ''],
  lead: 'You get a new Safe with money in it, and both of its owner keys. Every step is a real transaction you can open.',
  mainnet: 'X Layer mainnet. No wallet. We pay the fees.',
  stake: 'A real transaction with our money, so the amount is small. The rule is the same for any amount.',
  supplier: 'Demo wallet', withSupplier: 'Paid back', stolen: 'You stole both keys', soonKeys: 'Both keys will be yours', noKey: 'Not made yet', noSafe: 'No Safe yet',
  demoKeys: 'Made in this page. Our server never gets them. Never send money to them.',
  pick: {
    h: 'Choose the lock', t: 'Where should the lock be?', d: 'You get both owner keys of a new Safe. The approval key is the one thing a thief does not have. Make it on your own phone, or in this page.',
    far: 'Use my own phone as the lock', farD: 'Scan a code. Your phone makes the approval key and keeps it.', here: 'Use one on this page', hereD: 'This page makes every key and draws a phone. Nothing to scan.', second: 'Use another phone as the lock',
  },
  steps: {
    start: { t: 'Get your own Safe', d: 'This page makes two owner keys, a phone key and a paper key. One transaction then creates the Safe, puts money in and turns Countersign on.', b: 'Make my Safe' },
    scan: { t: 'Scan it with your phone', d: 'The phone makes the approval key and opens the Safe. This page goes on by itself a moment later.' },
    rob: { t: 'Your Safe is live. Rob it.', d: 'It needs 2 of 2 owner signatures, and you have both. Pick a way.', b: 'Steal it' },
    held: { t: 'Refused by X Layer.' },
    pay: { t: 'Now be the owner', d: 'The same two keys signed a payment that gives the money back to our demo wallet. Slide on the phone to approve it.', b: '' },
    paid: { t: 'Approved and paid, for real', d: 'The only thing the thief did not have was the phone’s post-quantum signature. X Layer checked it before any money moved. Open the transaction: the explorer marks it as post-quantum.', b: 'Create your own' },
    broken: { t: 'It went through. That should not happen.', d: 'You found a way past the protection. Please open an issue on GitHub with the transaction below.', b: 'Open GitHub' },
  },
  /** The same steps when the approval key is on the visitor's own phone. */
  far: {
    rob: { t: 'Your phone is the lock. Rob the Safe.', d: 'The phone that scanned the code made the approval key, and this computer never had it. Here you have both owner keys. Pick a way.' },
    /** After "Copy the link": then the link may have been opened anywhere, also on this computer. So it says only what this page knows. */
    linkRob: { t: 'The lock is on. Rob the Safe.', d: 'The approval key was made where you opened the link, and this page never had it. Here you have both owner keys. Pick a way.' },
    sameRob: { t: 'The lock is in your other tab. Rob the Safe.', d: 'You opened the code in this same browser, so the approval key was made on this device too. Here you have both owner keys. Pick a way.' },
    pay: { t: 'Now be the owner', d: 'The same two keys signed a payment that gives the money back to our demo wallet. Slide on your phone to approve it. This page shows the result.' },
    /** The key may be in another tab here, or in any browser the link was opened in. */
    tabPay: { t: 'Now be the owner', d: 'The same two keys signed a payment that gives the money back to our demo wallet. Slide in the tab that holds the approval key. This page shows the result.' },
    /** The last screen says where the signature came from. Without it, this looks the same as the run with the phone drawn on the page. */
    paid: { t: 'Approved on your phone, and paid', d: 'Your phone made that post-quantum signature with a key this computer never had. X Layer checked it before any money moved. Open the transaction: the explorer marks it as post-quantum.' },
    tabPaid: { t: 'Approved where the key is, and paid', d: 'The post-quantum signature was made where you opened the link, and this page never had that key. X Layer checked it before any money moved. Open the transaction: the explorer marks it as post-quantum.' },
  },
  why: { drain: 'Both owner signatures are real and X Layer still said no. The transaction is on the chain as failed, and the money is where it was.', guard: 'The owner keys cannot switch Countersign off by themselves. All they can do is announce it in public and wait.', open: 'The transaction is on the chain as failed, and the money is where it was. This page is asking X Layer why.', other: 'The transaction is on the chain as failed, and the money is where it was. This is not the answer we expected.' },
  code: 'Reason given by the contract', noCode: 'No reason yet. Open the transaction to see it.',
  next: 'Next: approve a payment', again: 'Start over', busy: { open: 'Creating your Safe on X Layer…', steal: 'Sending the theft to X Layer…', pay: 'Sending to X Layer…', check: 'Checking the demo wallet…' },
  scan: {
    h: 'Scan with your phone', label: 'Code that opens this demo on your phone', d: 'The two owner keys are in this code, because in this story they are already stolen. The approval key is not: your phone makes it.', wait: 'Waiting for your phone…', copy: 'Copy the link instead',
    slow: 'X Layer did not answer. This page keeps asking.',
  },
  wait: { h: 'Approve it on your phone', d: 'Slide there. If the phone does not show the payment yet, press “Show the payment” on it.', wait: 'Waiting for your phone…', note: 'Was that tab closed on the phone? Then its key is gone. Start over, or use one on this page.' },
  tabWait: { h: 'Approve it in the tab that holds the key', d: 'Slide there. If that tab does not show the payment yet, press “Show the payment” in it.', wait: 'Waiting for the other tab…', note: 'Was that tab closed? Then its key is gone. Start over, or use one on this page.' },
  keep: {
    h: 'Keep the proof', said: 'I had both owner keys. X Layer still refused.', saidPaid: 'I approved a real payment with a post-quantum key.', d: 'The link holds the Safe’s address and your transactions. No key is in it.',
    copy: 'Copy the link', share: 'Share', copied: 'Copied', cannot: 'Please copy it by hand', last: 'Your last attempt', lastD: 'See what X Layer answered',
  },
  log: 'Your transactions on X Layer', open: 'Open', failed: 'Failed on-chain', done: 'Done', sent: 'Sent. Waiting for X Layer’s answer', race: 'Failed on-chain. The payment went through at the same moment, so this says nothing about the lock',
  names: { open: 'Create the Safe, publish its keys, turn Countersign on', drain: 'Theft: send everything to the thief', guard: 'Theft: remove Countersign', pay: 'Payment approved with ML-DSA-65' },
  phoneLog: (bytes, ms) => `${bytes}-byte signature, made in ${ms} ms`, total: (n) => `Fees so far: ${n} OKB, paid by our demo wallet`,
  safe: 'Your Safe', payer: 'Demo wallet', honest: 'We pay for these runs and count them as demos, not as users.',
  closed: {
    off: 'The mainnet demo is not switched on yet.', empty: 'The demo wallet has run out of OKB.', busy: 'The demo has reached its limit for now. Please come back later.', price: 'X Layer’s fees are unusually high right now, so the demo is paused.', net: 'X Layer or our server did not answer.',
    then: 'You can still see an earlier theft that X Layer refused, or run the same attack as a simulation.', proof: 'See the refused theft', sim: 'Run the simulation',
  },
  err: { net: 'X Layer or our server did not answer. Try again.', slow: 'X Layer is taking longer than usual. Try again in a moment.', visitor: 'You have run this many times in the last hour. Please come back later.', late: 'This Safe is over 30 minutes old, so we no longer pay its fees. Start over to get a new one.', done: 'This payment has already gone through.', bad: 'Our server did not accept this step. Start over to get a new Safe.', race: 'The payment went through at the same moment, so this theft says nothing about the lock.' },
  /** An earlier kind of code, which carried the approval key. */
  phonePage: { h: 'Approve this payment?', d: 'From the demo Safe on your computer. This is X Layer mainnet.', from: 'From', done: 'Approved. Look at your computer.', already: 'This payment has already gone through.', bad: 'This code is damaged. Scan it again.', load: 'Opening…', see: 'See it on X Layer' },
  /** The page that makes the approval key, on the visitor's own phone. */
  lock: {
    h: 'Make this phone the lock', d: 'This code holds both owner keys of a new Safe: in this story they are already stolen. The approval key is not in it. This phone makes it now and keeps it.', b: 'Make the key on this phone',
    note: 'X Layer mainnet. No wallet. We pay the fees.', safe: 'The Safe', busy: { check: 'Checking the demo wallet…', keys: 'Making the key…', open: 'Opening the Safe on X Layer…' },
    big: 'This looks like a computer. If it is the one that shows the code, open the code on your phone instead, so that the key is on another device.',
    same: 'This is the browser that shows the code', sameD: 'Scan the code with your phone, so that the key is made there. You can also make it here, but then it is on the same device as the stolen keys.', sameB: 'Make the key here anyway',
    made: 'The key is made, the Safe is not open yet', madeD: 'This phone keeps the key. Press again to open the Safe with it.', madeB: 'Open the Safe',
    holds: 'This phone holds the only approval key', holdsD: 'Now rob the Safe on the computer. You have both owner keys there.', kept: 'The key stays in this tab and is sent to nobody. Close the tab and it is gone.', show: 'Show the payment', opened: 'See the Safe being made',
    felt: 'X Layer refused the theft', feltD: 'The thief had both owner keys, but not this phone. Now the owners want to pay. Is this payment right?', ask: 'Approve this payment?', askD: 'Both owner keys signed it. It still needs the key made here.',
    sameHolds: 'This tab holds the only approval key', sameHoldsD: 'Now rob the Safe in the tab that showed the code. It has both owner keys.', sameFelt: 'The thief had both owner keys, but not the key in this tab. Now the owners want to pay. Is this payment right?',
    other: 'The key for this Safe was already made', otherD: 'On another phone, or in another tab of this one. Only that tab can approve. To use this phone, start over on the computer and scan the new code.',
    cannot: 'This browser could not make the key. Open the code in another browser.', here: 'Run the whole demo on this phone', slow: 'X Layer did not answer. This page keeps asking.',
    err: { bad: 'Our server did not accept this step. Start over on the computer and scan the new code.', late: 'This Safe is over 30 minutes old, so we no longer pay its fees. Start over on the computer and scan the new code.' },
  },
};
