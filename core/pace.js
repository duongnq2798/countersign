// How often an open page asks, in milliseconds. 0 means it stops until somebody is back. Pure code: no network, no clock.
// `idle` is the time since the last touch or key, `age` the time since the page was opened or looked at again.
const MIN = 60_000;
/** An order that waits: one small question to X Layer, which makes a block each second. */
export const orderPace = (idle) => (idle < 3 * MIN ? 1000 : idle < 10 * MIN ? 4000 : 0);
/** Questions to Safe's service, which gives a visitor about two a second and a few thousand a month. `busy`: it turned somebody away a moment ago. */
export const listPace = (idle, age, busy) => (idle >= 10 * MIN ? 0 : busy ? MIN : age < 4 * MIN ? 10_000 : 30_000);
/** Has another owner signed this one payment? */
export const signPace = (idle, age, busy) => (idle >= 10 * MIN ? 0 : busy ? MIN : age < 2 * MIN ? 6000 : 20_000);
/** After a payment's number was used: how long to wait before each new look for what used it. The receipt is there at once, Safe's service can take half a minute. */
export const LOOKS = [0, 500, 700, 1000, 1500, 2500, 5000, 10_000, 20_000];
