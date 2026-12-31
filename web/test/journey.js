// Walks the real screens as people would, on the private test chain (scripts/devchain.mjs). Never part of a build.
// In the app's console, opened with ?dev=http://127.0.0.1:8545 and in Vietnamese:
//   const j = await import('/test/journey.js'); await j.all()
const PHRASE = 'local test chain only', dev = new URLSearchParams(location.search).get('dev');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (s) => document.querySelector(s), text = () => $('main').innerText;
const until = async (f, what = String(f), ms = 25000) => { for (const t = performance.now(); performance.now() - t < ms; await wait(80)) { const x = f(); if (x) return x; } throw new Error(`waited for ${what}\n--- screen:\n${text()}`); };
const button = (t, root = document) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t) && !b.disabled);
const press = async (t, root = $('main')) => (await until(() => button(t, root), `button ${t}`)).click();
const type = (s, v) => { const e = $(s), P = { TEXTAREA: HTMLTextAreaElement, SELECT: HTMLSelectElement }[e.tagName] || HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
const rpc = async (method, params = []) => (await (await fetch(dev, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
const has = (s) => { if (!text().includes(s)) throw new Error(`"${s}" is missing\n--- screen:\n${text()}`); }, not = (s) => { if (text().includes(s)) throw new Error(`"${s}" should not be here\n--- screen:\n${text()}`); };
let safe, words;
const open = async (page = '', ready) => { location.hash = `/${safe}${page && `/${page}`}`; await wait(300); await until(() => $('.head'), 'the Safe'); await (ready ? until(() => text().includes(ready), ready) : wait(1500)); };
const owner = async (n) => { $('header .who').click(); await press(`Test owner ${n}`, document); await until(() => !$('dialog[open]')); };
const secret = async (v) => { await until(() => $('#u'), 'the unlock box'); type('#u', v); await wait(60); await press('Tiếp tục'); };
const slide = async (how = PHRASE) => { (await until(() => $('.slide button'), 'the slider')).click(); await secret(how); };
const sent = async (title = 'Đã gửi') => { await until(() => $('.done') && text().includes(title), title); await wait(400); };
const sign = async (n) => { await owner(n); await press('Ký với tư cách'); };
const proposed = () => until(() => location.hash.includes('/tx/') && $('.cheque'), 'the proposal');
const pay = async (lines, rule) => { await open('new', 'Tạo khoản chi'); await until(() => $('#who')); type('#who', lines); if (rule) { await until(() => $('#rep')); type('#rep', rule); } await wait(100); await sign(1); await proposed(); await sign(2); await until(() => text().includes('2/2'), 'both owners'); await wait(400); };
const bothSigned = async () => { await sign(2); await until(() => text().includes('2/2'), 'both owners'); await wait(400); };
const A = '0x00000000000000000000000000000000dec0de01', B = '0x00000000000000000000000000000000dec0de02';

const steps = {
  async setup() { await open('setup', 'Bảo vệ két này'); await press('Tạo khóa'); await until(() => $('.words')); words = [...document.querySelectorAll('.words li')].map((x) => x.textContent); await press('Tôi đã chép');
    await until(() => $('.pool')); [...document.querySelectorAll('.pool button')].find((b) => b.textContent !== words[0]).click(); await wait(60); has('Chưa đúng từ');
    for (const w of words) { [...document.querySelectorAll('.pool button')].find((b) => b.textContent === w && !b.disabled).click(); await wait(25); } await press('Tiếp tục'); await wait(200); if (button('Dùng mật khẩu')) await press('Dùng mật khẩu');
    await until(() => $('#ph')); type('#ph', PHRASE); await wait(60); await press('Hoàn tất'); await until(() => location.hash.includes('/on/') || $('.fees'), 'keys on chain, or the fee box'); if ($('.fees')) { await until(() => text().includes('0,0002 OKB')); await rpc('dev_fund', [$('.fees code').textContent]); await until(() => text().includes('Máy này trả được phí'), 'the fee to arrive'); await press('Hoàn tất'); await until(() => location.hash.includes('/on/'), 'keys on chain'); } await until(() => $('.seven')); if (document.querySelectorAll('.seven li').length !== 7) throw new Error('not seven words'); },
  async turnOn() { const shown = $('.seven').innerText; await owner(1); await press('Ký và đề xuất'); await proposed(); if ($('.cheque .seven')?.innerText !== shown) throw new Error('the owners cannot compare the check words'); await sign(2); await press('Gửi ngay'); await sent(); await until(() => text().includes('Đang được bảo vệ'), 'protected'); },
  async feePurse() { await open('safety', 'Tiền phí trên máy này'); await until(() => text().includes('Số dư'), 'the balance'); },
  async payByPhone() { await pay(`${A}, 1200.50`); await slide(); await sent(); },
  async wrongPassphrase() { await pay(`${A}, 1`); await slide('not the passphrase'); await until(() => text().includes('Chưa mở được khóa'), 'the refusal'); if (!$('#u')) throw new Error('the box closed'); await secret(PHRASE); await sent(); },
  async payByPaper() { await pay(`${B}, 5`); await press('Dùng khóa giấy'); await secret(words.join(' ')); await sent(); },
  async wrongPaper() { await pay(`${B}, 6`); await press('Dùng khóa giấy'); await secret('abandon '.repeat(23) + 'art'); await until(() => $('.status .oops'), 'the refusal'); await secret(words.join(' ')); await sent(); },
  async approveFirst() { await open('new', 'Tạo khoản chi'); await until(() => $('#who')); type('#who', `${A} 7`); await wait(80); await sign(1); await proposed(); await slide(); await sent('Đã duyệt'); await open('', '1/2'); await until(() => text().includes('Đã duyệt'), 'the stamp'); document.querySelector('.row').click(); await proposed(); await sign(2); await press('Gửi ngay'); await sent(); },
  async unclearLines() { await open('new', 'Tạo khoản chi'); await until(() => $('#who')); for (const [lines, why] of [[`${A}, 1.200`, '1200 hoặc 1.2'], [`An 5\n${A}, 3`, 'Kiểm tra dòng 1'], [`${A}, ${B}, 4`, 'Kiểm tra dòng 1']]) { type('#who', lines); await until(() => text().includes(why), why); if (button('Ký với tư cách')) throw new Error('an unclear list can be signed'); } },
  async payrollEveryMonth() { await pay(`${A}, 1200.50\n${B} 300`, 'month'); has('Đúng danh sách ở trên'); has('mỗi tháng'); await slide(); await sent(); },
  async payrollAgainWithoutPhone() { await open('rules', '1.500,5'); await owner(1); await press('Trả ngay'); await proposed(); await sign(2); await until(() => text().includes('không cần duyệt lại'), 'the rule'); await press('Gửi ngay'); await sent(); await open('rules', 'Kỳ này đã dùng hết'); },
  async budget() { await pay(`${B}, 50`, 'week'); await slide(); await sent(); await open('rules', '50 USDT0'); },
  async refuseThenPaper() { await pay(`${A}, 9`); await press('Từ chối'); await secret(PHRASE); await sent('Đã từ chối'); await open('', 'Đã từ chối'); document.querySelector('.row').click(); await proposed(); await until(() => !$('.slide')); await press('Dùng khóa giấy'); await secret(words.join(' ')); await sent(); },
  // No money moves: the refused payment's number is used up by an empty one, and the queue is free again.
  async cancelRefused() { await pay(`${A}, 8`); const refused = location.hash; await press('Từ chối'); await secret(PHRASE); await sent('Đã từ chối'); await press('Hủy khoản này'); await until(() => !$('.done') && $('.aside'), 'the way to cancel'); await press('Hủy khoản này'); await until(() => location.hash !== refused && text().includes('Hủy số này'), 'the cancellation'); has('Không có tiền nào được chuyển');
    const cancel = location.hash; location.hash = refused; await press('Mở lệnh hủy'); await until(() => location.hash === cancel && text().includes('Hủy số này'), 'the same cancellation'); await sign(1); await until(() => text().includes('2/2'), 'both owners'); await wait(400); await slide(); await sent('Đã hủy'); await open('', 'Không có khoản nào đang chờ'); },
  async stopRegular() { const budget = () => [...document.querySelectorAll('.rules article')].find((a) => a.innerText.toLowerCase().includes(B)); await open('rules', 'Trả không cần hỏi lại'); await until(budget, 'the budget'); await owner(1); await press('Dừng', budget()); await proposed(); has('Dừng khoản định kỳ này'); not('Sau khi duyệt, người giữ khóa tự trả lại được'); await bothSigned(); await slide(); await sent(); await open('rules', 'Trả không cần hỏi lại'); await until(() => $('.rules article'), 'the payroll'); if (budget()) throw new Error('the budget is still there'); },
  async thiefAnnouncesExit() { await open('safety', 'Báo thoát'); await press('Báo thoát'); await sign(1); await until(() => text().includes('1/2 người giữ khóa đã ký')); await sign(3); await press('Báo thoát ngay'); await until(() => $('.alarm'), 'the alarm'); await open('', 'Có người đang tìm cách gỡ'); },
  async object() { await open('safety', 'Phản đối'); await press('Phản đối'); await secret(PHRASE); await until(() => text().includes('Bạn phản đối được đến'), 'the clock'); await open('rules', 'Đang tạm dừng'); },
  async rescue() { await pay(`${A}, 100`); await slide(); await sent(); await open('safety', 'Bộ khóa duyệt'); await until(() => !text().includes('Bạn phản đối được đến'), 'the objection to end'); await open('rules', 'Trả không cần hỏi lại'); not('Đang tạm dừng'); },
  async changeKeys() { const was = $('.seven')?.innerText; await steps.setup(); has('Người giữ khóa ký đổi khóa'); const now = $('.seven').innerText; if (was === now) throw new Error('same keys'); const old = words; void old; await owner(1); await press('Ký và đề xuất'); await proposed(); await bothSigned(); await slide(); await sent(); await open('safety', 'Máy này đang giữ khóa'); await until(() => $('.seven')?.innerText === now, 'the new check words'); await open('rules', 'Chưa có khoản định kỳ'); },
  async payWithNewKeys() { await pay(`${A}, 2`); await slide(); await sent(); },
  async honestExit() { await open('safety', 'Báo thoát'); await press('Báo thoát'); await sign(1); await until(() => text().includes('1/2 người giữ khóa đã ký')); await sign(3); await press('Báo thoát ngay'); await until(() => $('.alarm')); await rpc('dev_advance', [30 * 86400 + 60]); await open(''); await open('safety', 'Yêu cầu dùng được'); await owner(1); await press('Hoàn tất việc thoát'); await proposed(); await sign(2); await press('Gửi ngay'); await sent(); await until(() => text().includes('Chưa được bảo vệ'), 'off'); },
  async onAgainThenOff() { await steps.setup(); await steps.turnOn(); await open('safety', 'Tắt bảo vệ'); await owner(1); await press('Tắt bảo vệ'); await proposed(); has('TẮT Countersign'); await bothSigned(); await slide(); await sent(); await until(() => text().includes('Chưa được bảo vệ'), 'off'); },
};
/** The link another owner gets must carry a payment that Safe's service does not have. */
async function sharedLinkWorks() {
  let copied = ''; const real = navigator.clipboard.writeText; navigator.clipboard.writeText = async (s) => { copied = s; };
  try { await press('Chép link'); await until(() => copied, 'the link'); } finally { navigator.clipboard.writeText = real; }
  const kept = localStorage.getItem('countersign/unlisted/' + safe.toLowerCase()); if (!kept) throw new Error('the payment is not kept on this device');
  localStorage.removeItem('countersign/unlisted/' + safe.toLowerCase()); location.hash = '/'; await wait(300); location.hash = new URL(copied).hash; await until(() => $('.cheque') && text().includes('1/2'), 'the payment from the link alone');
  localStorage.setItem('countersign/unlisted/' + safe.toLowerCase(), kept);
}
// On a chain started with UPGRADED=1: owner 3 took OKX's post-quantum upgrade. Run with `await j.upgraded()`.
const upgrade = {
  async setupWithOkx() { await owner(3); await open('setup', 'Bảo vệ két này'); await press('Tạo khóa'); await until(() => $('.words')); words = [...document.querySelectorAll('.words li')].map((x) => x.textContent); await press('Tôi đã chép'); await until(() => $('.pool')); for (const w of words) { [...document.querySelectorAll('.pool button')].find((b) => b.textContent === w && !b.disabled).click(); await wait(25); } await press('Tiếp tục');
    await until(() => text().includes('Dùng khóa hậu lượng tử của OKX'), 'the OKX option'); await owner(1); await until(() => !text().includes('Dùng khóa hậu lượng tử của OKX'), 'the option to go for an ordinary owner'); await owner(3); await press('Dùng tài khoản OKX'); await until(() => location.hash.includes('/on/'), 'keys on chain'); await until(() => $('.seven')); },
  // Only owner 3 can pay fees here, so owner 3 sends.
  async turnOn2() { if (!location.hash.includes('/tx/')) { await until(() => $('.seven')); await owner(1); await press('Ký và đề xuất'); await proposed(); await sign(2); } await until(() => text().includes('2/2'), 'both owners'); await owner(3); await press('Gửi ngay'); await sent(); await until(() => text().includes('Đang được bảo vệ'), 'protected'); },
  async seesUpgrade() { await open('safety', 'Người giữ khóa đã nâng cấp'); has('1 người giữ khóa đã tắt khóa thường'); },
  async upgradedOwnerSecond() { await open('new', 'Tạo khoản chi'); await until(() => $('#who')); type('#who', `${A}, 11`); await wait(100); await sign(1); await proposed(); has('phải duyệt trực tiếp trên chuỗi'); await owner(3); has('Bạn đã tắt khóa thường'); await press('Duyệt trên chuỗi'); await until(() => text().includes('2/2'), 'the on-chain approval'); (await until(() => $('.slide button'), 'the slider')).click(); await sent(); },
  async upgradedOwnerFirst() { await open('new', 'Tạo khoản chi'); await until(() => $('#who')); type('#who', `${B}, 12`); await wait(100); await owner(3); await press('Ký với tư cách'); await proposed(); if (location.hash.split('/').length < 5) throw new Error('the link does not carry the payment'); await until(() => text().includes('1/2'), 'one owner'); await sharedLinkWorks(); await open('', '1/2'); document.querySelector('.row').click(); await proposed(); await until(() => text().includes('1/2'), 'the payment kept on this device'); await sign(1); await until(() => text().includes('2/2'), 'both owners'); await open('', '2/2'); if (localStorage.getItem('countersign/unlisted/' + safe.toLowerCase())) throw new Error('a listed payment is still kept as unlisted'); document.querySelector('.row').click(); await proposed(); await owner(3); (await until(() => $('.slide button'), 'the slider')).click(); await sent(); },
  async exitWithUpgradedOwner() { await open('safety', 'Báo thoát'); await owner(3); await press('Báo thoát'); await press('Ký với tư cách'); await until(() => text().includes('1/2 người giữ khóa đã ký')); await sign(1); await until(() => text().includes('2/2 người giữ khóa đã ký')); await wait(500); await owner(3); await press('Báo thoát ngay'); await until(() => $('.alarm'), 'the alarm'); },
};
export const names = Object.keys(steps);
export const upgraded = (list = Object.keys(upgrade)) => { Object.assign(steps, upgrade); return all(list); };
/** Runs the named steps in order (all when none are given) and reports each one. */
export async function all(list = names) {
  safe = (await rpc('dev_info')).safe; words = JSON.parse(sessionStorage.getItem('journey') || 'null');
  const out = [];
  for (const n of list) { const t = performance.now(); try { await steps[n](); sessionStorage.setItem('journey', JSON.stringify(words)); out.push(`pass ${n} ${((performance.now() - t) / 1000).toFixed(1)}s`); } catch (e) { out.push(`FAIL ${n}: ${e.message}`); break; } }
  return out;
}
