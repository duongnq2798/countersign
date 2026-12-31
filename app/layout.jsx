import { headers } from 'next/headers';
import '@fontsource-variable/funnel-display';
import '@fontsource-variable/geist';
import '../src/style.css';
import '../src/frame.css';

export const metadata = {
  metadataBase: new URL('https://countersignpq.com'),
  referrer: 'no-referrer',
  manifest: '/manifest.json',
  icons: { icon: '/icon.svg', apple: '/icon-180.png' },
};
export const viewport = { themeColor: '#131211' };

/** The page is on the screen before its code has arrived. A press on the main button in that moment is kept, and Demo in src/App.jsx acts on it. */
const EARLY = "addEventListener('click',function f(e){if(window.awake)return removeEventListener('click',f,true);if(e.target.closest('[data-early]'))document.documentElement.dataset.early=1},true)";

export default async function Layout({ children }) {
  const nonce = (await headers()).get('x-nonce') || undefined; // reading it also makes every page on request, as it must be
  return <html lang="en" suppressHydrationWarning><body><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: EARLY }} />{children}</body></html>;
}
