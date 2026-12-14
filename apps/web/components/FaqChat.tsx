'use client';
// FAQ chat: answers written by our team (no AI). Pick a topic, then a question; the answer appears as a chat bubble
// with "Did this help?". A search box matches words in questions, answers and keywords. "Chat with our team" opens
// the human support chat with the question filled in. Only counts are sent (question id + view / helpful / not).
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { FaqItem, FaqTopic } from '@elite/shared';

/** Which support chat topic fits an FAQ topic. */
const SUPPORT_TOPIC: Record<string, string> = {
  booking: 'booking', payments: 'refund', cancel: 'refund', reschedule: 'booking', deposit: 'refund',
  'at-space': 'booking', account: 'account', 'owner-listing': 'studio', 'owner-bookings': 'studio',
};

function track(questionId: string, event: 'view' | 'helpful' | 'not_helpful') {
  // Counts only; failures do not matter to the visitor.
  void fetch('/api/faq/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ questionId, event }),
    keepalive: true,
  }).catch(() => {});
}

type Step = { kind: 'topic'; topic: FaqTopic } | { kind: 'answer'; item: FaqItem; feedback?: 'helpful' | 'not_helpful' };

export function FaqChat({ topics, items, signedIn }: { topics: FaqTopic[]; items: FaqItem[]; signedIn: boolean }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    if (!words.length) return [];
    return items
      .map((i) => {
        const text = `${i.question} ${i.answer} ${i.keywords ?? ''}`.toLowerCase();
        return { i, score: words.filter((w) => text.includes(w)).length };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((r) => r.i);
  }, [query, items]);

  const openTopic = (topic: FaqTopic) => setSteps((s) => [...s, { kind: 'topic', topic }]);
  const openItem = (item: FaqItem) => {
    track(item.id, 'view');
    setSteps((s) => [...s, { kind: 'answer', item }]);
    setQuery('');
  };
  const answer = (index: number, feedback: 'helpful' | 'not_helpful') => {
    setSteps((s) => s.map((st, i) => (i === index && st.kind === 'answer' && !st.feedback ? (track(st.item.id, feedback), { ...st, feedback }) : st)));
  };
  const teamLink = (item?: FaqItem) => {
    const params = new URLSearchParams();
    if (item) {
      params.set('topic', SUPPORT_TOPIC[item.topic] ?? 'other');
      params.set('about', item.question);
    }
    const target = `/me/support${params.size ? `?${params}` : ''}`;
    return signedIn ? target : `/signin?next=${encodeURIComponent(target)}`;
  };
  const lastItem = [...steps].reverse().find((s): s is Extract<Step, { kind: 'answer' }> => s.kind === 'answer')?.item;

  return (
    <section className="faq-chat card" aria-label="Frequently asked questions">
      <div className="faq-log" aria-live="polite">
        <div className="faq-bubble faq-team">Hi! Choose a topic or search below. Our team wrote these answers.</div>
        <div className="faq-choices">
          {topics.map((t) => (
            <button key={t.id} type="button" className="chip-btn" onClick={() => openTopic(t)}>{t.title}</button>
          ))}
        </div>

        {steps.map((s, idx) =>
          s.kind === 'topic' ? (
            <div key={idx} className="stack" style={{ gap: 8 }}>
              <div className="faq-bubble faq-you">{s.topic.title}</div>
              <div className="faq-choices">
                {items.filter((i) => i.topic === s.topic.id).map((i) => (
                  <button key={i.id} type="button" className="chip-btn" onClick={() => openItem(i)}>{i.question}</button>
                ))}
              </div>
            </div>
          ) : (
            <div key={idx} className="stack" style={{ gap: 8 }}>
              <div className="faq-bubble faq-you">{s.item.question}</div>
              <div className="faq-bubble faq-team">
                <p style={{ margin: 0 }}>{s.item.answer}</p>
                {s.item.link && <Link href={s.item.link.href} className="faq-link">{s.item.link.label}</Link>}
              </div>
              {s.feedback ? (
                <p className="faint" style={{ margin: 0 }}>
                  {s.feedback === 'helpful' ? 'Glad that helped.' : (
                    <>Sorry about that. <Link href={teamLink(s.item)}>Chat with our team</Link> and we will sort it out.</>
                  )}
                </p>
              ) : (
                <div className="row faq-feedback">
                  <span className="faint">Did this help?</span>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => answer(idx, 'helpful')}>Yes</button>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => answer(idx, 'not_helpful')}>No</button>
                </div>
              )}
            </div>
          ),
        )}
      </div>

      <div className="faq-search">
        <label htmlFor="faq-q" className="sr-only">Search the FAQ</label>
        <input id="faq-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. refund, reschedule, deposit" autoComplete="off" />
        {query.trim().length > 1 && (
          <div className="faq-choices" style={{ marginTop: 8 }}>
            {results.length ? results.map((i) => (
              <button key={i.id} type="button" className="chip-btn" onClick={() => openItem(i)}>{i.question}</button>
            )) : <span className="faint">No matching questions. Try other words, or chat with our team.</span>}
          </div>
        )}
      </div>

      <div className="faq-team-row">
        <span className="faint">Still need help?</span>
        <Link href={teamLink(lastItem)} className="btn btn-small">Chat with our team</Link>
      </div>
    </section>
  );
}
