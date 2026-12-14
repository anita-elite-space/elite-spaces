import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

// Self-hosted by Next.js at build time: no request to Google from visitors' browsers.
const font = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-brand', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Elite Spaces: book creative spaces by the hour', template: '%s · Elite Spaces' },
  description: 'Find your space. Unleash your talent. Book dance, music, podcast, photo and fitness spaces by the hour in Pune.',
  applicationName: 'Elite Spaces',
  appleWebApp: { capable: true, title: 'Elite Spaces', statusBarStyle: 'black' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

/** Phone browser bar and installed-app colours (site theme: near-black). */
export const viewport: Viewport = { themeColor: '#0B0B0B' };

// The public site and the admin console each have their own layout (header/menu).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
