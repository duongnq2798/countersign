// Prints what happens to one Safe, for an alert or a bot. Reads only: no key, nothing is sent.
//   node watch-safe.mjs 0xYourSafe [first block] [seconds]
import { createCountersign } from 'countersign-pq';

const [safe = '0x0fd93e1e27B2599207726e59456E13b76645c4da', from = '79948042', seconds = '20'] = process.argv.slice(2);
const countersign = createCountersign(), first = Number(from);

// What happened already, in the 1,000 blocks from the first one on.
for (const e of await countersign.getEvents(safe, { fromBlock: first, toBlock: first + 999 })) console.log(`block ${e.block}  ${e.urgent ? 'URGENT  ' : ''}${e.text}`);

console.log(`\nNow watching for ${seconds} seconds`);
const stop = countersign.watch(safe, {
  onEvent: (e) => console.log(`block ${e.block}  ${e.urgent ? 'URGENT  ' : ''}${e.text}`), // send a mail or a message here
  onBlock: (block) => console.log(`nothing missed up to block ${block}`), // keep this number for the next start
  onError: (e) => console.error(`trying again: ${e.message}`),
});
setTimeout(stop, Number(seconds) * 1000);
