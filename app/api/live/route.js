// The mainnet demo's server. DEMO_KEY is the demo wallet's key, set in the hosting settings and never in this repository.
import { makeLive } from '../../../relay/live.js';

export const maxDuration = 30, dynamic = 'force-dynamic';
let live;
async function answer(request) {
  if (process.env.NODE_ENV === 'development') return (await import('../../../relay/dev.js')).devRelay(request);
  live ??= makeLive({ key: process.env.DEMO_KEY?.trim() });
  return live(request);
}
export { answer as GET, answer as POST };
