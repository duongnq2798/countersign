// Owners' ordinary wallets (EIP-6963, or the wallet's own browser). Owners sign Safe transactions exactly as they do today.
import { getAddress, hashTypedData, isAddress, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import SafeAppsSDK from '@safe-global/safe-apps-sdk';
import { net, rpc } from './net.js';

const found = new Map();
if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => { const { uuid, name, icon } = e.detail.info, at = String(icon || '').trim(); found.set(uuid, { name, icon: /^data:image\//i.test(at) ? at : null, provider: e.detail.provider }); }); // some wallets send the picture with a line break in front
  window.dispatchEvent(new Event('eip6963:requestProvider'));
}
export function wallets() {
  const list = [...found.values()];
  if (!list.length && window.ethereum) list.push({ name: 'Browser wallet', provider: window.ethereum });
  for (const [i, o] of (net.dev?.owners || []).entries()) list.push({ name: `Test owner ${i + 1}`, dev: o });
  return list;
}
const CHAIN = '0xc4';
const json = (d) => JSON.stringify({ ...d, types: { EIP712Domain: [d.domain.name && { name: 'name', type: 'string' }, d.domain.version && { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }].filter(Boolean), ...d.types } }, (_, v) => (typeof v === 'bigint' ? v.toString() : v));

export async function connect(w) {
  if (w.dev?.upgraded) return { name: w.name, address: w.dev.address, signTyped: (d) => rpc('dev_okxSign', [hashTypedData(d)]), send: (to, data) => rpc('eth_sendTransaction', [{ from: w.dev.address, to, data }]) };
  if (w.dev) { const a = privateKeyToAccount(w.dev.key); return { name: w.name, address: a.address, signTyped: (d) => a.signTypedData(d), send: (to, data, value) => { if (value === undefined) throw new Error('needs wallet'); return rpc('eth_sendTransaction', [{ from: a.address, to, data, value }]); } }; } // test owners only put money in
  const ask = (method, params) => w.provider.request({ method, params });
  const [a] = await ask('eth_requestAccounts');
  if (!isAddress(a || '', { strict: false })) throw new Error('no account');
  const address = getAddress(a);
  const ready = async () => {
    if ((await ask('eth_chainId')).toLowerCase() === CHAIN) return;
    try { await ask('wallet_switchEthereumChain', [{ chainId: CHAIN }]); } catch (e) {
      if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw e;
      await ask('wallet_addEthereumChain', [{ chainId: CHAIN, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: ['https://rpc.xlayer.tech'], blockExplorerUrls: ['https://www.oklink.com/x-layer'] }]);
    }
  };
  return {
    name: w.name, address,
    signTyped: async (d) => { await ready(); return ask('eth_signTypedData_v4', [address, json(d)]); },
    send: async (to, data, value = '0x0') => { await ready(); return ask('eth_sendTransaction', [{ from: address, to, data, value }]); },
  };
}

/** When the page is open inside Safe{Wallet}, its own signing flow is used. Null anywhere else. */
export async function insideSafe() {
  if (window.parent === window) return null;
  const sdk = new SafeAppsSDK({ allowedDomains: [/^https:\/\/app\.safe\.global$/, /^https:\/\/safe\.global$/] });
  const info = await Promise.race([sdk.safe.getInfo(), new Promise((r) => setTimeout(r, 2500))]).catch(() => null);
  if (!info || Number(info.chainId) !== 196) return null;
  return { address: getAddress(info.safeAddress), propose: async (calls) => (await sdk.txs.send({ txs: calls.map((c) => ({ to: c.to, value: toHex(c.value || 0n), data: c.data || '0x' })) })).safeTxHash };
}
