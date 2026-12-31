// The tokens this project names. The list was checked against Safe's token list for X Layer, CoinGecko's and OKX's documentation.
// Any other ERC-20 can be paid too, but it is always shown with its address and marked as not on this list, because anyone can
// make a token that calls itself USDT0. Pure code: no network, no storage.
import { getAddress } from 'viem';

const list = {
  '0x779Ded0c9e1022225f8E0630b35a9b54bE713736': ['USDT0', 6], '0x4ae46a509F6b1D9056937BA4500cb143933D2dc8': ['USDG', 6], '0x74b7F16337b8972027F6196A17a631aC6dE26d22': ['USDC', 6], '0x1E4a5963aBFD975d8c9021ce480b42188849D41d': ['USDT', 6],
  '0xe538905cf8410324e03A5A23C1c177a474D59b2b': ['WOKB', 18], '0x5A77f1443D16ee5761d310e38b62f77f726bC71c': ['WETH', 18], '0xb7C00000bcDEeF966b20B3D884B98E64d2b06b4f': ['xBTC', 8], '0xE7B000003A45145decf8a28FC755aD5eC5EA025A': ['xETH', 18], '0x505000008DE8748DBd4422ff4687a4FC9bEba15b': ['xSOL', 9],
};
export const TOKENS = Object.fromEntries(Object.entries(list).map(([a, [symbol, decimals]]) => [getAddress(a), { symbol, decimals, address: getAddress(a) }]));

/** Letters and digits that look alike count as the same, and signs do not count, so "0KB", "USDTO" and "USDT0." are caught. */
const shape = (s) => s.toUpperCase().replace(/\$/g, 'S').replace(/[^A-Z0-9|]/g, '').replace(/[0OQ]/g, 'O').replace(/[1IL|]/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
const TAKEN = ['OKB', ...Object.values(list).map(([s]) => s)].map(shape);
/**
 * What to call a token that is not on the list. A name with odd characters, or one that contains a listed token's, is not
 * repeated: the start and end of its address are shown instead. Null when the contract does not answer like a token.
 */
export function unlistedToken(address, symbol, decimals, supply) {
  const a = getAddress(address), n = Number(decimals);
  if (TOKENS[a]) return TOKENS[a];
  if (decimals === null || decimals === undefined || supply === null || supply === undefined || !Number.isInteger(n) || n < 0 || n > 36) return null;
  const good = typeof symbol === 'string' && /^[A-Za-z0-9.$+-]{1,12}$/.test(symbol) && !TAKEN.some((x) => shape(symbol).includes(x));
  return { symbol: good ? symbol : `token ${a.slice(0, 6)}…${a.slice(-4)}`, decimals: n, address: a, unlisted: true };
}
