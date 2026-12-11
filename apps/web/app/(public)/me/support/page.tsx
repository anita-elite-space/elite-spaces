import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CONCIERGE_HOURS, MAX_OPEN_SUPPORT_CHATS, SUPPORT_MESSAGE_MAX, SUPPORT_TOPICS, type SupportConversation } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { startSupportChatAction } from '@/lib/actions';
import { istDayTime, SUPPORT_TOPIC_LABELS, supportHoursText } from '@/lib/format';

export const metadata: Metadata = { title: 'Help & support', robots: { index: false } };

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ error?: string; topic?: string }> }) {
  if (!(await getMe())) redirect('/signin?next=/me/support');
  const sp = await searchParams;
  const { items } = await api<{ items: SupportConversation[] }>('/api/support/conversations');
  const openCount = items.filter((c) => c.status === 'open').length;
  const topic = (SUPPORT_TOPICS as readonly string[]).includes(sp.topic ?? '') ? sp.topic : 'booking';

  return (
    <div className="container section stack" style={{ gap: 18, maxWidth: 820 }}>
      <div>
        <h1 style={{ margin: 0 }}>💬 Help &amp; support</h1>
        <p className="muted" style={{ margin: '6px 0 0' }}>
          Chat with the Elite Spaces team. {supportHoursText(CONCIERGE_HOURS.openHour, CONCIERGE_HOURS.closeHour)}.
        </p>
      </div>

      <div className="alert alert-warn">
        🚨 In an emergency, call <strong>112</strong>. To report harassment or a safety problem, use{' '}
        <Link href="/report">Report a problem</Link>: our safety team reviews it within 1 hour.
      </div>

      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}

      {openCount < MAX_OPEN_SUPPORT_CHATS ? (
        <form action={startSupportChatAction} className="card stack">
          <h2 style={{ margin: 0 }}>Start a new chat</h2>
          <div className="field">
            <label htmlFor="topic">What is it about?</label>
            <select id="topic" name="topic" defaultValue={topic}>
              {SUPPORT_TOPICS.map((t) => <option key={t} value={t}>{SUPPORT_TOPIC_LABELS[t]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="message">Your message</label>
            <textarea id="message" name="message" rows={4} required maxLength={SUPPORT_MESSAGE_MAX} placeholder="Tell us what you need help with. Add your booking number if you have one." />
          </div>
          <p className="faint" style={{ margin: 0 }}>Never share OTPs, PINs, card numbers or your full Aadhaar number, not even with us.</p>
          <div><button className="btn" type="submit">Send</button></div>
        </form>
      ) : (
        <p className="alert alert-warn">You have {MAX_OPEN_SUPPORT_CHATS} open chats. Please continue in one of them below.</p>
      )}

      <h2 style={{ margin: '8px 0 0' }}>Your chats</h2>
      {items.length === 0 ? (
        <div className="empty-state"><span aria-hidden>💬</span><p>No chats yet.</p></div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {items.map((c) => (
            <Link key={c.id} href={`/me/support/${c.id}`} className="card chat-item">
              <div className="row" style={{ gap: 8 }}>
                <strong>{SUPPORT_TOPIC_LABELS[c.topic]}</strong>
                {c.unread > 0 && <span className="badge badge-bad">{c.unread} new</span>}
                <div className="spacer" />
                <span className={`badge ${c.status === 'open' ? (c.lastSender === 'support' ? 'badge-ok' : 'badge-warn') : ''}`}>
                  {c.status === 'closed' ? 'Closed' : c.lastSender === 'support' ? 'Team replied' : 'Waiting for our team'}
                </span>
              </div>
              <p className="muted chat-snippet">{c.lastMessage ?? ''}</p>
              <span className="faint">#{c.id} · {istDayTime(c.lastMessageAt)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
