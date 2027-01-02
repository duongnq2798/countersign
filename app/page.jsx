import '../src/stage.css';
import '../src/site.css';
import '../src/steal.css';
import Site from '../src/App.jsx';
import { share } from '../src/share.js';

export const metadata = share('/', 'Countersign: a post-quantum approval for your Safe', 'Steal both keys in the live demo and watch the money stay put. Countersign adds a post-quantum approval to the Safe multisig your team already uses on X Layer.');
export default function Page() { return <Site />; }
