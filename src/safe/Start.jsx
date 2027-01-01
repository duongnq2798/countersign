'use client';
// What the Safe holds is read in the visitor's own browser, so this page is drawn there. Until then the server's page names the address.
import dynamic from 'next/dynamic';
import { Head } from '../frame.jsx';
import { text } from './text.js';

const Wait = () => <div className="safe-page"><Head /><main id="main"><section className="band demo"><div className="intro"><h1>{text.reading}</h1></div></section></main></div>;
export default dynamic(async () => {
  const { boot } = await import('../console/net.js');
  await boot().catch(() => {});
  return import('./Safe.jsx');
}, { ssr: false, loading: Wait });
