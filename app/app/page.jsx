import '../../src/console/app.css';
import Start from '../../src/console/Start.jsx';
import { share } from '../../src/share.js';

export const metadata = share('/app', 'Countersign', 'Approve payments from your team’s Safe on X Layer with a key that stays on your phone.');
export default function Page() { return <Start />; }

export const viewport = { themeColor: '#131211', viewportFit: 'cover' };
