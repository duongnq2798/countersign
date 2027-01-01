// Reads a pasted list of payments, one "address, amount" per line. A line is understood completely or named as bad: nobody
// is skipped and no amount is guessed. Pure code: no network, no storage.
import { getAddress, isAddress, parseUnits } from 'viem';

/** "$1,200" splits into "$1" and "200": both must count, or the wrong part would be paid. "USDT0" alone and names such as "Shop2" do not. */
const looksLikeMoney = (x) => !/^usdt0$/i.test(x) && /^[^\p{L}\d]*\d|\p{Sc}|^(usd|usdt0?|okb|vnd|eur)\.?\d/iu.test(x);

/**
 * @param token 'OKB', 'USDT0' or { decimals }
 * Cells are split by comma, tab, semicolon or space; other text, such as a name, is ignored.
 * @returns { rows: [{ to, amount }], bad, vague, comma }. comma: [{ line, was, now }], where "0,5" most likely means 0.5. It is offered, not assumed.
 * bad and vague are line numbers. vague: "1.200" is 1200 in many countries and 1.2 in others, so it is asked about
 */
export function readPayments(text, token) {
  const rows = [], bad = [], vague = [], comma = [], decimals = token?.decimals ?? (token === 'OKB' ? 18 : 6);
  let first = true;
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const heading = first && !/\d/.test(line.replace(/usdt0/gi, '')); first = false;
    if (heading) return;
    const cells = line.split(/[,;\t ]+/).map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean);
    // Anything that looks like an address or a number counts, so that a damaged or second one is noticed.
    const to = cells.filter((x) => /^0x/i.test(x) || /^[0-9a-f]{40}$/i.test(x)), amounts = cells.filter((x) => !to.includes(x) && looksLikeMoney(x)), [a] = to, [n] = amounts;
    if (to.length === 1 && isAddress(a) && amounts.length === 2) {
      const was = line.replace(a, '').replace(/^[\s,;"]+|[\s,;"]+$/g, ''), now = was.replace(',', '.');
      if (/^\d+,\d+$/.test(was) && !/^[1-9]\d{0,2},\d{3}$/.test(was) && was.split(',')[1].length <= decimals && Number(now) > 0) return comma.push({ line: i + 1, was, now });
    }
    // Mixed case carries a checksum: a wrong one means a typing error.
    if (to.length !== 1 || amounts.length !== 1 || !isAddress(a, { strict: false }) || (/[a-f]/.test(a.slice(2)) && /[A-F]/.test(a.slice(2)) && !isAddress(a))) return bad.push(i + 1);
    if (!/^\d+(\.\d+)?$/.test(n) || (n.split('.')[1] || '').length > decimals) return bad.push(i + 1);
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(n)) return vague.push(i + 1);
    const amount = parseUnits(n, decimals);
    if (!amount) return bad.push(i + 1);
    rows.push({ to: getAddress(a), amount });
  });
  return { rows, bad, vague, comma };
}
