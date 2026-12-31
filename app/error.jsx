'use client';
import { Foot, Head } from '../src/frame.jsx';

/** Loads the page again: React keeps a failed download, so drawing the same page a second time would fail the same way. */
export default function Broken() {
  return <><Head /><main id="main" tabIndex={-1} className="band lost"><h1>This page stopped working.</h1><p>If you had just approved a payment, look at the Safe’s history before you try again.</p><div className="acts"><button type="button" className="go" onClick={() => location.reload()}>Open it again</button></div></main><Foot /></>;
}
