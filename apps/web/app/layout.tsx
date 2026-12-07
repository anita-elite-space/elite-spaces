import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Elite Spaces: book creative studios in Pune', template: '%s · Elite Spaces' },
  description: 'Find your space. Unleash your talent. Book dance, music, podcast, photo and fitness studios in Pune by the hour.',
};

// The public site and the admin console each have their own layout (header/menu).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
