// While developing, /api/live answers from here: against the private chain copy, with a wallet made at start. Never mainnet.
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { chainRpc, makeLive } from './live.js';

const made = new Map();
export async function devRelay(request) {
  const dev = new URL(request.url).searchParams.get('dev');
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(dev || '')) return Response.json({ ready: false, why: 'off' });
  if (!made.has(dev)) made.set(dev, (async () => {
    const rpc = chainRpc(dev), key = generatePrivateKey(), { core, handler } = await rpc('dev_info');
    await rpc('dev_fund', [privateKeyToAccount(key).address, '0x' + (10n ** 16n).toString(16)]);
    return makeLive({ key, rpc, core, handler });
  })());
  try { return await (await made.get(dev))(request); } catch { made.delete(dev); return Response.json({ error: 'net' }, { status: 503 }); }
}
