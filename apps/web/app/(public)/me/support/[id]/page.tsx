import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CONCIERGE_HOURS, type SupportConversation, type SupportMessage } from '@elite/shared';
import { api, ApiError, getMe } from '@/lib/api';
import { closeSupportChatAction, sendSupportMessageAction } from '@/lib/actions';
import { SUPPORT_TOPIC_LABELS, supportHoursText } from '@/lib/format';
import { SupportChat } from '@/components/SupportChat';

export const metadata: Metadata = { title: 'Chat with support', robots: { index: false } };

export default async function SupportChatPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  if (!(await getMe())) redirect(`/signin?next=/me/support/${encodeURIComponent(id)}`);
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let data: { conversation: SupportConversation; messages: SupportMessage[] };
  try {
    data = await api(`/api/support/conversations/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const c = data.conversation;

  return (
    <div className="container section stack" style={{ gap: 14, maxWidth: 820 }}>
      <Link href="/me/support" className="faint">← All chats</Link>
      <div className="row">
        <div>
          <h1 style={{ margin: 0 }}>{SUPPORT_TOPIC_LABELS[c.topic]}</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Chat #{c.id} with Elite Spaces support · {supportHoursText(CONCIERGE_HOURS.openHour, CONCIERGE_HOURS.closeHour)}
          </p>
        </div>
        <div className="spacer" />
        {c.status === 'open' && (
          <form action={closeSupportChatAction}>
            <input type="hidden" name="id" value={c.id} />
            <button className="btn btn-ghost btn-small" type="submit">Close chat</button>
          </form>
        )}
      </div>
      {sp.ok && <div className="alert alert-ok" role="status">{sp.ok}</div>}
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
      <SupportChat feedUrl={`/me/support/${c.id}/feed`} initial={data.messages} initialStatus={c.status} mode="user" send={sendSupportMessageAction.bind(null, c.id)} />
      <p className="faint" style={{ margin: 0 }}>
        Safety problem? <Link href="/report">Report it here</Link> (reviewed within 1 hour). In an emergency, call 112.
      </p>
    </div>
  );
}
