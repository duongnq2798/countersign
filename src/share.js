/** Title, description and share picture of one page. */
export const share = (path, title, description) => ({
  title, description, alternates: { canonical: path },
  openGraph: { type: 'website', url: path, title, description, images: [{ url: '/preview.png', width: 1200, height: 630, alt: 'The line a thief can’t sign: an empty signature line for the countersignature' }] },
  twitter: { card: 'summary_large_image' },
});
