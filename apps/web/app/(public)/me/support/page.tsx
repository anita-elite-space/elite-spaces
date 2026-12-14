import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CONCIERGE_HOURS, MAX_OPEN_SUPPORT_CHATS, SUPPORT_MESSAGE_MAX, SUPPORT_TOPICS, type SupportConversation } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { startSupportChatAction } from '@/lib/actions';
import { istDayTime, SUPPORT_TOPIC_LABELS, supportHoursText } from '@/lib/format';

export const metadata: Metadata = { title: 'Help & support', robots: { index: false } };

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ error?: string; topic?: string; about?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/support');
  const sp = await searchParams;
  const { items } = await api<{ items: SupportConversation[] }>('/api/support/conversations');
  const openCount = items.filter((c) => c.status === 'open').length;
  const topic = (SUPPORT_TOPICS as readonly string[]).includes(sp.topic ?? '') ? sp.topic : 'booking';
  const firstName = me.name?.split(' ')[0];
  // From the FAQ chat: the question they were reading (plain text, shortened).
  const about = sp.about ? sp.about.replace(/[\r\n]+/g, ' ').slice(0, 200) : null;

  return (
    <div className="container section stack-lg narrow">
      <div className="help-hero">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <h1>Hi{firstName ? ` ${firstName}` : ''} How can we help?</h1>
        <p>Chat with the Elite Spaces team about bookings, payments, talent or your account. Quick answers are in our <a href="/help">FAQ</a>.</p>
        <span className="help-status">
          <span className="chatbox-dot" aria-hidden /> {supportHoursText(CONCIERGE_HOURS.openHour, CONCIERGE_HOURS.closeHour)}
        </span>
      </div>

      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}

      {openCount < MAX_OPEN_SUPPORT_CHATS ? (
        <form action={startSupportChatAction} className="card stack">
          <div>
            <h2 className="card-title">Start a new chat</h2>
            <p className="faint" style={{ margin: '4px 0 0' }}>Pick a topic so the right person answers.</p>
          </div>
          <fieldset className="plain-fieldset">
            <legend className="sr-only">Topic</legend>
            <div className="topic-grid">
              {SUPPORT_TOPICS.map((t) => {
                const text = SUPPORT_TOPIC_LABELS[t];
                return (
                  <label key={t} className="topic-option">
                    <input type="radio" name="topic" value={t} defaultChecked={t === topic} />
                    <span className="topic-face">{text}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="message">Your message</label>
            <textarea
              id="message" name="message" rows={4} required maxLength={SUPPORT_MESSAGE_MAX}
              defaultValue={about ? `About: ${about}\n` : undefined}
              placeholder="Tell us what you need help with. Add your booking number if you have one."
            />
          </div>
          <div className="row">
            <button className="btn btn-gradient" type="submit">Start chat</button>
            <span className="faint">Never share OTPs, PINs, card numbers or your full Aadhaar number.</span>
          </div>
        </form>
      ) : (
        <div className="alert alert-warn">You have {MAX_OPEN_SUPPORT_CHATS} open chats. Please continue in one of them below.</div>
      )}

      <div className="stack">
        <h2 className="section-title">Your chats</h2>
        {items.length === 0 ? (
          <div className="empty-state">
                        <p>No chats yet. Start one above and we will reply here.</p>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {items.map((c) => {
              const text = SUPPORT_TOPIC_LABELS[c.topic];
              return (
                <Link key={c.id} href={`/me/support/${c.id}`} className={`list-item ${c.unread > 0 ? 'is-unread' : ''}`}>
                  <span className="chat-item-icon" aria-hidden>{text.slice(0, 1)}</span>
                  <div className="chat-item-main">
                    <div className="chat-item-top">
                      <strong>{text}</strong>
                      <span className={`badge ${c.status === 'closed' ? 'badge-muted' : c.lastSender === 'support' ? 'badge-ok' : 'badge-warn'}`}>
                        {c.status === 'closed' ? 'Closed' : c.lastSender === 'support' ? (c.startedBy === 'support' ? 'Message from our team' : 'Team replied') : 'Waiting for us'}
                      </span>
                      <span className="chat-item-time">{istDayTime(c.lastMessageAt)}</span>
                    </div>
                    <p className="chat-snippet">{c.lastSender === 'support' ? 'Support: ' : 'You: '}{c.lastMessage ?? ''}</p>
                  </div>
                  {c.unread > 0 && <span className="unread-dot" aria-label={`${c.unread} new`}>{c.unread}</span>}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <div className="alert alert-info">
        In an emergency, call <strong>112</strong>. For harassment or a safety problem, use <Link href="/report">Report a problem</Link>: our
        safety team reviews it within 1 hour.
      </div>
    </div>
  );
}
