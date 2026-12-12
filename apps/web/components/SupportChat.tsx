'use client';
import { useRouter } from 'next/navigation';
// Chat window for the customer care chat (customers and the support team).
// New messages arrive by asking the feed route every few seconds while the tab is visible,
// so no websocket server or extra library is needed.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { CONCIERGE_HOURS, SUPPORT_MESSAGE_MAX, SUPPORT_POLL_SECONDS, type SupportMessage } from '@elite/shared';
import { istDate, istTime } from '@/lib/format';

type SendResult = { ok: true } | { ok: false; message: string };
type Shown = SupportMessage & { pending?: boolean; failed?: boolean };

/** Messages from the same person within this many minutes are grouped together. */
const GROUP_MINUTES = 5;

/** India time hour (0-23), used for the "online / away" line. */
function istHour(d = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(d)) % 24;
}

const hourText = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;

function dayLabel(iso: string): string {
  const day = istDate(iso);
  if (day === istDate(new Date().toISOString())) return 'Today';
  if (day === istDate(new Date(Date.now() - 86_400_000).toISOString())) return 'Yesterday';
  return day;
}

function SendIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 12l16-8-6 16-2.5-6.5L4 12z" fill="currentColor" />
    </svg>
  );
}

export function SupportChat({
  feedUrl,
  initial,
  initialStatus,
  mode,
  send,
  title,
  avatar,
  actions,
  welcome,
}: {
  feedUrl: string;
  initial: SupportMessage[];
  initialStatus: 'open' | 'closed';
  /** "user": the customer's view; "admin": the team's view (shows which staff member answered). */
  mode: 'user' | 'admin';
  send: (message: string) => Promise<SendResult>;
  /** Header: who you are talking to. */
  title: string;
  /** One or two letters (or an emoji) for the header avatar. */
  avatar: string;
  /** Buttons on the right of the header (e.g. Close chat). */
  actions?: ReactNode;
  /** Shown above the first message (customer view). */
  welcome?: ReactNode;
}) {
  const [messages, setMessages] = useState<Shown[]>(initial);
  const [status, setStatus] = useState(initialStatus);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastId = useRef(initial.at(-1)?.id ?? 0);
  const statusRef = useRef(initialStatus);
  const router = useRouter();

  // Worked out in the browser (not on the server) so the page never shows a stale status.
  useEffect(() => {
    const tick = () => {
      const h = istHour();
      setOnline(h >= CONCIERGE_HOURS.openHour && h < CONCIERGE_HOURS.closeHour);
    };
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`${feedUrl}?after=${lastId.current}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { conversation: { status: 'open' | 'closed' }; messages: SupportMessage[] };
      // Status changed (closed/reopened elsewhere) or new messages: refresh the rest of the page too
      // (side panel, Close/Reopen buttons, inbox lists). Our own state here is kept.
      const changed = data.conversation.status !== statusRef.current || (mode === 'admin' && data.messages.some((m) => m.sender !== 'support'));
      statusRef.current = data.conversation.status;
      setStatus(data.conversation.status);
      if (changed) router.refresh();
      if (data.messages.length) {
        lastId.current = data.messages.at(-1)!.id;
        setMessages((old) => {
          const seen = new Set(old.filter((m) => m.id > 0).map((m) => m.id));
          // Real messages replace the "Sending…" copies.
          return [...old.filter((m) => m.id > 0 || m.failed), ...data.messages.filter((m) => !seen.has(m.id))];
        });
      }
    } catch {
      // Offline for a moment: try again on the next tick.
    }
  }, [feedUrl, mode, router]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void poll();
    }, SUPPORT_POLL_SECONDS * 1000);
    const onVisible = () => !document.hidden && void poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [poll]);

  // Keep the newest message in view.
  useLayoutEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  // The message box grows with the text, up to about 6 lines.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const mineSender = mode === 'user' ? 'user' : 'support';

  const submit = () => {
    const message = text.trim();
    if (!message || pending) return;
    setError(null);
    const temp: Shown = { id: -Date.now(), sender: mineSender, body: message, createdAt: new Date().toISOString(), pending: true };
    setMessages((old) => [...old, temp]);
    setText('');
    startTransition(async () => {
      const result = await send(message);
      if (!result.ok) {
        setMessages((old) => old.filter((m) => m.id !== temp.id));
        setText(message);
        setError(result.message);
        return;
      }
      await poll();
    });
  };

  const statusLine =
    online === null ? '' : online
      ? mode === 'user' ? 'Online now · we usually reply in a few minutes' : 'Customer care hours'
      : mode === 'user' ? `Away now · back at ${hourText(CONCIERGE_HOURS.openHour)}` : 'Outside customer care hours';

  return (
    <section className="chatbox" aria-label={`Chat with ${title}`}>
      <header className="chatbox-head">
        <span className="chatbox-avatar" aria-hidden>{avatar}</span>
        <div className="chatbox-who">
          <strong>{title}</strong>
          <span className={`chatbox-status ${online ? 'is-online' : 'is-away'}`}>
            <span className="chatbox-dot" aria-hidden />
            {status === 'closed' ? 'Chat closed' : statusLine}
          </span>
        </div>
        {actions && <div className="chatbox-actions">{actions}</div>}
      </header>

      <div className="chatbox-body" ref={bodyRef} aria-live="polite">
        {welcome}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const day = dayLabel(m.createdAt);
          const newDay = !prev || dayLabel(prev.createdAt) !== day;
          if (m.sender === 'system') {
            return (
              <div key={m.id}>
                {newDay && <div className="chat-day"><span>{day}</span></div>}
                <div className="chat-system">{m.body}</div>
              </div>
            );
          }
          const close = (a?: Shown) =>
            a && a.sender === m.sender && Math.abs(new Date(a.createdAt).getTime() - new Date(m.createdAt).getTime()) < GROUP_MINUTES * 60_000;
          const first = newDay || !close(prev);
          const last = !close(next) || (next && dayLabel(next.createdAt) !== day);
          const mine = m.sender === mineSender;
          const who =
            m.sender === 'user' ? (mode === 'user' ? null : 'Customer') : mode === 'admin' ? `${m.staffName ?? 'Admin'} · support` : 'Elite Spaces support';
          return (
            <div key={m.id}>
              {newDay && <div className="chat-day"><span>{day}</span></div>}
              <div className={`msg ${mine ? 'msg-mine' : 'msg-theirs'} ${first ? 'msg-first' : ''} ${last ? 'msg-last' : ''}`}>
                {!mine && <span className="msg-avatar" aria-hidden>{last ? (m.sender === 'support' ? 'ES' : avatar) : ''}</span>}
                <div className="msg-stack">
                  {first && who && <span className="msg-who">{who}</span>}
                  <div className="msg-bubble">
                    <span className="msg-text">{m.body}</span>
                    <span className="msg-meta">
                      {istTime(m.createdAt)}
                      {mine && <span aria-label={m.pending ? 'Sending' : 'Sent'}>{m.pending ? ' · Sending…' : ' ✓'}</span>}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {status === 'closed' && (
        <p className="chatbox-closed">{mode === 'user' ? 'This chat is closed. Send a message to reopen it.' : 'This chat is closed. Replying reopens it.'}</p>
      )}
      {error && <div className="alert alert-bad chatbox-error" role="alert">{error}</div>}

      <form
        className="chatbox-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={inputRef}
          aria-label="Message"
          rows={1}
          maxLength={SUPPORT_MESSAGE_MAX}
          value={text}
          placeholder={mode === 'user' ? 'Type your message…' : 'Type a reply…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter makes a new line.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button className="chatbox-send" type="submit" disabled={!text.trim() || pending} aria-label="Send">
          <SendIcon />
        </button>
      </form>
      <p className="chatbox-hint">
        {mode === 'user' ? 'Never share OTPs, PINs, card numbers or your full Aadhaar number.' : 'Customers see your reply as “Elite Spaces support”.'}
        {text.length > SUPPORT_MESSAGE_MAX - 200 && <span> · {text.length}/{SUPPORT_MESSAGE_MAX}</span>}
      </p>
    </section>
  );
}
