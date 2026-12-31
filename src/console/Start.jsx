'use client';
// The app reads this device's keys and the address after #, which never reaches a server. So it is drawn in the browser only.
import dynamic from 'next/dynamic';

export default dynamic(async () => {
  const { boot } = await import('./net.js');
  await boot().catch(() => {}); // the screens say what is wrong when nothing answers
  return import('./App.jsx');
}, { ssr: false, loading: () => <div className="app"><header><a className="logo" href="/">Countersign</a></header><main><p className="load" aria-busy="true">…</p></main></div> });
