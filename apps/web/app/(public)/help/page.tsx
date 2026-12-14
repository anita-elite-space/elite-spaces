// Help: the FAQ chat (answers written by our team, no AI) with a way to the human support chat.
import type { Metadata } from 'next';
import { faqFor } from '@elite/shared';
import { FaqChat } from '@/components/FaqChat';
import { getMe } from '@/lib/api';
import { getLaunch } from '@/lib/launch';

export const metadata: Metadata = { title: 'Help' };

export default async function HelpPage() {
  const [me, launch] = await Promise.all([getMe(), getLaunch()]);
  const { topics, items } = faqFor(me?.role === 'owner', launch.bookingsOpen);
  return (
    <div className="container section stack-lg narrow">
      <div className="help-hero">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <h1>How can we help?</h1>
        <p>Quick answers to common questions. Need a person? Chat with our team any time.</p>
      </div>
      {!launch.bookingsOpen && (
        <div className="alert alert-info">Bookings open soon. Right now we are adding and verifying spaces in Pune; space owners can list their space today.</div>
      )}
      <FaqChat topics={topics} items={items} signedIn={Boolean(me)} />
    </div>
  );
}
