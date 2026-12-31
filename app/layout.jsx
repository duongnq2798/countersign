import { connection } from 'next/server';
import '@fontsource-variable/funnel-display';
import '@fontsource-variable/geist';
import '../src/style.css';

export const metadata = {
  metadataBase: new URL('https://countersignpq.com'),
  referrer: 'no-referrer',
  manifest: '/manifest.json',
  icons: { icon: '/icon.svg', apple: '/icon-180.png' },
};
export const viewport = { themeColor: '#131211', viewportFit: 'cover' };

export default async function Layout({ children }) {
  await connection(); // every page is made on request, because each carries its own nonce
  return <html lang="en"><body>{children}</body></html>;
}
