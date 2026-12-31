// What an alert says. Amounts and addresses come from core/decode.js, never from whoever proposed the transaction.
import { formatUnits } from 'viem';
import { isControl } from '../core/decode.js';
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const sums = (what, loc) => { const m = new Map(); for (const a of what.actions) if (a.kind === 'send') m.set(a.token.symbol, { n: (m.get(a.token.symbol)?.n || 0n) + a.amount, d: a.token.decimals }); return [...m].map(([s, { n, d }]) => `${Number(formatUnits(n, d)).toLocaleString(loc, { maximumFractionDigits: 6 })} ${s}`).join(' + '); };
const date = (s, loc) => new Date(s * 1000).toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
const list = (what) => { const s = what.actions.filter((a) => a.kind === 'send'); return s.length === 1 ? short(s[0].to) : null; };
export const words = {
  en: {
    started: (s) => `You will hear about Safe ${short(s)}:\n• payments waiting for approval\n• any attempt to remove its protection\n\nSend /stop to end this.`,
    notOn: (s) => `Safe ${short(s)} is not protected by Countersign yet. Turn it on first, then open the alert link again.`,
    hello: 'Open your Safe in Countersign, choose Safety, then “Get alerts”.', stopped: 'Alerts are off.', full: 'You already follow 10 Safes here. Send /stop to clear the list first.',
    admins: 'Only group admins can change alerts here.', anonymous: 'Please send this as yourself, not as an anonymous admin.', tomorrow: 'Too many changes today. Please try again tomorrow. Alerts that are already on keep working.',
    waiting: (s, w, n) => `Waiting for your approval · Safe ${short(s)} · No. ${n}\n${w.blocked ? 'This one cannot be fully read. Open it before doing anything.' : sums(w, 'en-US') ? `${sums(w, 'en-US')} to ${list(w) || `${w.actions.filter((a) => a.kind === 'send').length} payees`}` : 'This changes the Safe’s settings.'}${sums(w, 'en-US') && !w.blocked && w.actions.some(isControl) ? '\nIt also changes settings or permissions. Read every line before approving.' : ''}`,
    long: (s, n) => `Waiting for your approval · Safe ${short(s)} · No. ${n}\nThis is a long list. Open it and read every line.`,
    heavy: (s) => `Safe ${short(s)} has waiting payments that are too large to show here. Open Countersign to see them.`,
    more: (s) => `Safe ${short(s)} has more waiting payments than can be shown here. Open Countersign to see them.`,
    exit: (s, at, keys) => `⚠️ Someone announced ${keys ? 'new approval keys for' : 'the end of protection for'} Safe ${short(s)}.\nIt takes effect ${date(at, 'en-US')}.\nIf this was not your team, open Countersign and object now.`,
    veto: (s, at) => `Someone used an approval key to object on Safe ${short(s)}. Objections work until ${date(at, 'en-US')}. After that, nobody can stop an exit. Send one approved payment before then. If the objection was not yours, change the approval keys.`,
    left: (s) => `Protection is now OFF for Safe ${short(s)}.`, changed: (s) => `Safe ${short(s)} now uses new approval keys.`,
    open: 'Open', safety: 'Open safety',
  },
  vi: {
    started: (s) => `Bạn sẽ nhận tin về két ${short(s)}:\n• khoản chi đang chờ duyệt\n• mọi lần có người tìm cách gỡ bảo vệ\n\nGửi /stop để ngừng.`,
    notOn: (s) => `Két ${short(s)} chưa được Countersign bảo vệ. Hãy bật trước rồi mở lại link nhận tin.`,
    hello: 'Mở két trong Countersign, vào mục An toàn, rồi chọn “Nhận cảnh báo”.', stopped: 'Đã tắt cảnh báo.', full: 'Bạn đang theo dõi đủ 10 két. Gửi /stop để xóa danh sách trước.',
    admins: 'Chỉ quản trị viên nhóm mới đổi được cảnh báo ở đây.', anonymous: 'Hãy gửi bằng tên của bạn, đừng gửi ở chế độ quản trị viên ẩn danh.', tomorrow: 'Hôm nay đã thay đổi quá nhiều lần. Hãy thử lại vào ngày mai. Cảnh báo đang bật vẫn hoạt động.',
    waiting: (s, w, n) => `Đang chờ bạn duyệt · Két ${short(s)} · Số ${n}\n${w.blocked ? 'Khoản này không đọc được hết. Hãy mở ra xem trước khi làm gì.' : sums(w, 'vi-VN') ? `${sums(w, 'vi-VN')} cho ${list(w) || `${w.actions.filter((a) => a.kind === 'send').length} người nhận`}` : 'Thao tác này đổi cài đặt của két.'}${sums(w, 'vi-VN') && !w.blocked && w.actions.some(isControl) ? '\nKhoản này còn đổi cài đặt hoặc quyền chi. Hãy đọc hết từng dòng trước khi duyệt.' : ''}`,
    long: (s, n) => `Đang chờ bạn duyệt · Két ${short(s)} · Số ${n}\nDanh sách này dài. Hãy mở ra và đọc hết từng dòng.`,
    heavy: (s) => `Két ${short(s)} có khoản đang chờ quá lớn nên không hiện được ở đây. Hãy mở Countersign để xem.`,
    more: (s) => `Két ${short(s)} có quá nhiều khoản đang chờ nên không báo hết ở đây. Hãy mở Countersign để xem.`,
    exit: (s, at, keys) => `⚠️ Có người vừa báo ${keys ? 'thay bộ khóa duyệt của' : 'gỡ bảo vệ của'} két ${short(s)}.\nCó hiệu lực ${date(at, 'vi-VN')}.\nNếu không phải đội bạn làm, hãy mở Countersign và phản đối ngay.`,
    veto: (s, at) => `Có người vừa dùng khóa duyệt để phản đối ở két ${short(s)}. Quyền phản đối có đến ${date(at, 'vi-VN')}. Sau đó không ai chặn được việc thoát nữa. Hãy gửi một khoản đã duyệt trước lúc đó. Nếu không phải đội bạn phản đối, hãy đổi bộ khóa duyệt.`,
    left: (s) => `Két ${short(s)} KHÔNG còn được bảo vệ.`, changed: (s) => `Két ${short(s)} vừa đổi sang bộ khóa duyệt mới.`,
    open: 'Mở', safety: 'Mở mục An toàn',
  },
};
