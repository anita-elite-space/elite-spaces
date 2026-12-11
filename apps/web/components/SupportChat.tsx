'use client';
// Chat window for the customer care chat. New messages arrive by asking the feed route every few
// seconds (only while the tab is visible), so no websocket server or extra library is needed.
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { SUPPORT_MESSAGE_MAX, SUPPORT_POLL_SECONDS, type SupportMessage } from '@elite/shared';
import { istDate, istTime } from '@/lib/format';

type SendResult = { ok: true } | { ok: false; message: string };

export function SupportChat({
  feedUrl,
  initial,
  initialStatus,
  mode,
  send,
}: {
  feedUrl: string;
  initial: SupportMessage[];
  initialStatus: 'open' | 'closed';
  /** "user": the customer's view; "admin": the team's view (shows which staff member answered). */
  mode: 'user' | 'admin';
  send: (message: string) => Promise<SendResult>;
}) {
  const [messages, setMessages] = useState<SupportMessage[]>(initial);
  const [status, setStatus] = useState(initialStatus);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const lastId = useRef(initial.at(-1)?.id ?? 0);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`${feedUrl}?after=${lastId.current}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { conversation: { status: 'open' | 'closed' }; messages: SupportMessage[] };
      setStatus(data.conversation.status);
      if (data.messages.length) {
        lastId.current = data.messages.at(-1)!.id;
        setMessages((old) => {
          const seen = new Set(old.map((m) => m.id));
          return [...old, ...data.messages.filter((m) => !seen.has(m.id))];
        });
      }
    } catch {
      // Offline for a moment: try again on the next tick.
    }
  }, [feedUrl]);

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
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const submit = () => {
    const message = text.trim();
    if (!message || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await send(message);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setText('');
      await poll();
    });
  };

  let lastDay = '';
  return (
    <div className="chat">
      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.map((m) => {
          const day = istDate(m.createdAt);
          const dayLine = day !== lastDay ? <div className="chat-day">{day}</div> : null;
          lastDay = day;
          if (m.sender === 'system') {
            return (
              <div key={m.id}>
                {dayLine}
                <div className="chat-system">{m.body}</div>
              </div>
            );
          }
          // In the customer's view their own messages are on the right; in the team's view ours are.
          const mine = mode === 'user' ? m.sender === 'user' : m.sender === 'support';
          const who = m.sender === 'user' ? (mode === 'user' ? 'You' : 'Customer') : mode === 'admin' ? `${m.staffName ?? 'Admin'} (support)` : 'Elite Spaces support';
          return (
            <div key={m.id}>
              {dayLine}
              <div className={`chat-row ${mine ? 'chat-mine' : ''}`}>
                <div className="chat-bubble">
                  <div className="chat-who">{who}</div>
                  <div className="chat-body">{m.body}</div>
                  <div className="chat-time">{istTime(m.createdAt)}</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {status === 'closed' && (
        <p className="chat-note">{mode === 'user' ? 'This chat is closed. Send a message to reopen it.' : 'This chat is closed. Replying reopens it.'}</p>
      )}
      {error && <div className="alert alert-bad" role="alert">{error}</div>}
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          aria-label="Message"
          rows={2}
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
        <button className="btn" type="submit" disabled={pending || !text.trim()}>
          {pending ? 'Sending…' : 'Send'}
        </button>
      </form>
      <p className="chat-hint">
        Enter to send, Shift+Enter for a new line · {text.length}/{SUPPORT_MESSAGE_MAX}
        {mode === 'user' && ' · Never share OTPs, PINs, card numbers or your full Aadhaar number.'}
      </p>
    </div>
  );
}
