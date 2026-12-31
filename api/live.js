// Vercel function. DEMO_KEY is the demo wallet's key, set in the hosting settings and never in this repository.
import { makeLive } from '../relay/live.js';
const answer = makeLive({ key: process.env.DEMO_KEY?.trim() });
export const GET = answer, POST = answer;
