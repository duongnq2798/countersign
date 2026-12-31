import '../../src/stage.css';
import '../../src/live/live.css';
import Start from '../../src/live/Start.jsx';
import { share } from '../../src/share.js';

export const metadata = share('/live', 'Countersign: steal it for real', 'Rob a protected Safe on X Layer mainnet with both of its keys. No wallet needed.');
export default function Page() { return <Start />; }

export const viewport = { themeColor: '#131211', viewportFit: 'cover' };
