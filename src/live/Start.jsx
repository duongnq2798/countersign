'use client';
// The demo makes keys, and a phone's ticket stands after #, which never reaches a server. So it is drawn in the browser only.
// Until then the server's page shows the heading.
import dynamic from 'next/dynamic';

export default dynamic(async () => {
  const { boot } = await import('../console/net.js');
  await boot().catch(() => {});
  return import('./Live.jsx');
}, { ssr: false, loading: () => <div className="live-page"><header className="band"><a className="logo" href="/">Countersign</a></header><main><section className="band demo"><div className="intro"><h1><span>Now steal it</span> <span>for real. </span></h1><p>You get a new Safe with money in it, and both of its owner keys. Every step is a real transaction you can open.</p></div></section></main></div> });
