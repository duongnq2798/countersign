// Only compiled, never run: what a TypeScript user writes has to fit, and what is wrong has to be refused.
import { createPublicClient, http, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { xLayer } from 'viem/chains';
import { CountersignError, approvalKeyFromSeed, createCountersign, type Approval, type Call, type Countersign, type CountersignEvent, type SafeTransaction } from 'countersign-pq';

export const made: Countersign = createCountersign();
export async function all(safe: Hex, seed: Uint8Array, owner: Hex): Promise<Call> {
  const cs = createCountersign({ client: createPublicClient({ chain: xLayer, transport: http() }) }), key = approvalKeyFromSeed(seed), info = await cs.getSafe(safe);
  const tx: SafeTransaction = await cs.buildPayment(info, { to: safe, amount: '1.5', token: 'USDT0' }), signature: Hex = await privateKeyToAccount(owner).signTypedData(cs.ownerTypedData(info, tx));
  const yes: Approval = await cs.signApproval(info, tx, key, { validFor: 3600 }), r = await cs.check(info, tx, { signatures: [signature] });
  for (const m of r.missing) { if (m.kind === 'funds') m.have satisfies bigint; if (m.kind === 'refused') m.paperKeyCanStillApprove satisfies boolean; }
  cs.watch(safe, { onEvent: (e: CountersignEvent) => { if (e.event === 'EscapeQueued') e.readyAt satisfies number; if (e.event === 'Countersigned') e.approvers satisfies number[]; } });
  const one = await cs.simulate(await cs.buildRun(safe, tx, [signature])); one.ok satisfies boolean;
  const many = await cs.simulate([await cs.buildRun(safe, tx, [signature])]); many[0]!.reason satisfies string | null;
  try { await cs.getBudget(safe, { token: 'OKB', to: safe }); } catch (e) { if (e instanceof CountersignError && e.code === 'not-protected') throw e; }
  // @ts-expect-error a JavaScript number would round
  await cs.buildPayment(safe, { to: safe, amount: 1.5, token: 'OKB' });
  // @ts-expect-error there is no such period
  await cs.buildBudget(safe, { token: 'OKB', to: safe, limit: '1', period: 'year', until: '2027-12-31' });
  // @ts-expect-error an approval needs a key
  await cs.signApproval(safe, tx);
  // @ts-expect-error nothing here sends
  cs.send;
  return cs.buildExecute(safe, tx, { approvals: [yes], signatures: [signature] });
}
