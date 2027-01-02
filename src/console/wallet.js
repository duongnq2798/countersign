// Owners' ordinary wallets (EIP-6963, or the wallet's own browser). Owners sign Safe transactions exactly as they do today.
import { getAddress, hashTypedData, isAddress, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import SafeAppsSDK from '@safe-global/safe-apps-sdk';
import { net, rpc } from './net.js';

/** The wallet used last, by the name it gives itself (rdns). Only that name is kept. PAGE: the one a wallet app's own browser puts on the page. */
const USED = 'countersign/wallet', PAGE = 'window.ethereum';
const found = new Map();
if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => { const { uuid, name, icon, rdns } = e.detail.info, at = String(icon || '').trim(); found.set(uuid, { name, rdns, icon: /^data:image\//i.test(at) ? at : null, provider: e.detail.provider }); }); // some wallets send the picture with a line break in front
  window.dispatchEvent(new Event('eip6963:requestProvider'));
}
export function wallets() {
  const list = [...found.values()];
  if (!list.length && window.ethereum) list.push({ name: 'Browser wallet', rdns: PAGE, provider: window.ethereum });
  for (const [i, o] of (net.dev?.owners || []).entries()) list.push({ name: `Test owner ${i + 1}`, dev: o });
  return list;
}
const CHAIN = '0xc4';
const json = (d) => JSON.stringify({ ...d, types: { EIP712Domain: [d.domain.name && { name: 'name', type: 'string' }, d.domain.version && { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }].filter(Boolean), ...d.types } }, (_, v) => (typeof v === 'bigint' ? v.toString() : v));

/**
 * @param want the addresses that can go on here, for a wallet that lets this site see several accounts
 * @param now the account in use, when the person wants another one: the wallet then asks which accounts this site may see
 */
export async function connect(w, want = [], now = null) {
  if (w.dev?.upgraded) return { name: w.name, address: w.dev.address, signTyped: (d) => rpc('dev_okxSign', [hashTypedData(d)]), send: (to, data) => rpc('eth_sendTransaction', [{ from: w.dev.address, to, data }]) };
  if (w.dev) { const a = privateKeyToAccount(w.dev.key); return { name: w.name, address: a.address, signTyped: (d) => a.signTypedData(d), send: (to, data, value) => { if (value === undefined) throw new Error('needs wallet'); return rpc('eth_sendTransaction', [{ from: a.address, to, data, value }]); } }; } // test owners only put money in
  if (now) try { await w.provider.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] }); } catch (e) { if (e?.code === 4001 || e?.code === -32002) throw e; } // not every wallet has it
  const list = valid(await w.provider.request({ method: 'eth_requestAccounts' })), a = list.find((x) => want.includes(x) && x !== now) || list[0];
  if (!a) throw new Error('no account');
  try { if (w.rdns) localStorage.setItem(USED, w.rdns); } catch { /* private window */ }
  return walletAt(w, a, list[0]);
}
const valid = (l) => (Array.isArray(l) ? l : []).filter((a) => isAddress(a || '', { strict: false })).map((a) => getAddress(a));
/**
 * The wallet used last time, asked with eth_accounts, which opens no window: it answers with an account only when this site is still
 * allowed and the wallet is unlocked. Wallets announce themselves at their own pace, so it listens for a few seconds.
 * @returns a function that stops it
 */
export function recall(onFound) {
  let name = null, over = false, asked = null;
  try { name = localStorage.getItem(USED); } catch { /* private window */ }
  const look = async () => {
    const w = !over && name && wallets().find((x) => x.rdns === name);
    if (!w || asked === w.provider) return;
    asked = w.provider;
    const [a] = await Promise.resolve().then(() => w.provider.request({ method: 'eth_accounts' })).then(valid, () => []);
    if (!over && a) { stop(); onFound(walletAt(w, a)); }
  };
  const stop = () => { over = true; window.removeEventListener('eip6963:announceProvider', look); clearTimeout(end); }, end = setTimeout(() => stop(), 5000);
  window.addEventListener('eip6963:announceProvider', look); look();
  return stop;
}
/**
 * What X Layer asks for a transaction today, for the wallet to start from. Left alone, a wallet may add a tip made for other chains:
 * one added 1.5 gwei where the network wants 0.02, and its owner paid sixty times the fee. Nothing when the price is not known.
 */
async function feeNow() {
  const price = await Promise.race([rpc('eth_gasPrice').then(BigInt), new Promise((r) => setTimeout(r, 4000))]).catch(() => null);
  return price ? { maxFeePerGas: toHex(price * 2n), maxPriorityFeePerGas: toHex(price / 4n) } : {};
}
/** @param top the account the wallet itself shows first. It is another one when the person needed an owner that is not selected there. */
function walletAt(w, address, top = address) {
  const ask = (method, params) => w.provider.request({ method, params });
  const ready = async () => {
    const there = async () => String(await ask('eth_chainId')).toLowerCase() === CHAIN;
    if (await there()) return;
    try { await ask('wallet_switchEthereumChain', [{ chainId: CHAIN }]); } catch (e) {
      if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw e;
      await ask('wallet_addEthereumChain', [{ chainId: CHAIN, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: ['https://rpc.xlayer.tech'], blockExplorerUrls: ['https://www.oklink.com/x-layer'] }]);
      if (!await there()) await ask('wallet_switchEthereumChain', [{ chainId: CHAIN }]);
    }
    // A wallet may add a network and stay on the old one. Money sent from there would go to this address on another chain.
    if (!await there()) throw new Error('other chain');
  };
  return {
    name: w.name, address,
    signTyped: async (d) => { await ready(); return ask('eth_signTypedData_v4', [address, json(d)]); },
    send: async (to, data, value = '0x0') => {
      const [fee] = await Promise.all([feeNow(), ready()]), tx = { from: address, to, data, value, chainId: CHAIN };
      // -32602: this wallet does not take a fee in this form. It says so before it shows anything, so it is asked once more without.
      try { return await ask('eth_sendTransaction', [{ ...tx, ...fee }]); } catch (e) { if (e?.code !== -32602 || !fee.maxFeePerGas) throw e; return ask('eth_sendTransaction', [tx]); }
    },
    /** Calls back when another account is chosen in the wallet, with null when it gives none any more. @returns a function that stops it */
    onAccount: (fn) => {
      const heard = (l) => { const list = valid(l); if (list.includes(address) && list[0] === top) return; if (list[0] !== address) fn(list[0] ? walletAt(w, list[0]) : null); };
      w.provider.on?.('accountsChanged', heard);
      return () => w.provider.removeListener?.('accountsChanged', heard);
    },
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
