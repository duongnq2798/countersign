import '../../src/stage.css';
import '../../src/site.css';
import '../../src/cases/cases.css';
import ran from '../../deployments/cases-196.json';
import Cases from '../../src/cases/Cases.jsx';
import { share } from '../../src/share.js';

const all = Object.values(ran.cases).flatMap((c) => Object.values(c.steps)), no = all.filter((s) => s.refused).length;
export const metadata = share('/cases', 'Countersign: eight use cases on X Layer mainnet', `${all.length} real transactions: payday, a lost phone, stolen keys. ${all.length - no} went through and ${no} were refused. Run any of them again.`);
export default function Page() { return <Cases />; }

export const viewport = { themeColor: '#131211' };
