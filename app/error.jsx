'use client';
export default function Broken({ reset }) {
  return <><header className="band"><a className="logo" href="/">Countersign</a></header><main className="band lost"><h1>This page stopped working.</h1><p>If you had just approved a payment, look at the Safe’s history before you try again.</p><div className="acts"><button type="button" className="go" onClick={reset}>Open it again</button></div></main></>;
}
