import Link from 'next/link';
import { SUPPORT_MESSAGE_MAX, SUPPORT_TOPICS } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { adminStartChatAction } from '@/lib/admin-actions';
import { SUPPORT_TOPIC_LABELS } from '@/lib/format';
import { BackButton } from '@/components/BackButton';

export const metadata = { title: 'Message owner' };

/** Our team writes first (from Admin → Owners or a studio page). The owner replies in Help & support. */
export default async function AdminStartChatPage({ searchParams }: { searchParams: Promise<FlashMessage & { userId?: string; name?: string; topic?: string }> }) {
  await requirePagePermission('/admin/support/new', 'support.manage');
  const sp = await searchParams;
  const userId = /^\d{1,15}$/.test(sp.userId ?? '') ? sp.userId! : null;
  const name = (sp.name ?? '').slice(0, 120);
  const topic = (SUPPORT_TOPICS as readonly string[]).includes(sp.topic ?? '') ? sp.topic! : 'studio';

  return (
    <div className="stack narrow">
      <BackButton href="/admin/owners" label="Back to owners" />
      <h1 className="admin-title">Message {name || 'owner'}</h1>
      <Flash ok={sp.ok} error={sp.error} />
      {!userId ? (
        <div className="card muted">Open this from Admin → Owners or a space page.</div>
      ) : (
        <form action={adminStartChatAction} className="card stack">
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="name" value={name} />
          <p className="muted" style={{ margin: 0 }}>
            The owner sees this in <strong>Help &amp; support</strong> as a message from &ldquo;Elite Spaces support&rdquo;, gets a notification,
            and can reply there. Never ask for or send OTPs, PINs, card numbers or full Aadhaar numbers.
          </p>
          <div className="field">
            <label htmlFor="topic">Topic</label>
            <select id="topic" name="topic" defaultValue={topic}>
              {SUPPORT_TOPICS.map((t) => <option key={t} value={t}>{SUPPORT_TOPIC_LABELS[t]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="message">Message</label>
            <textarea id="message" name="message" required rows={5} maxLength={SUPPORT_MESSAGE_MAX} placeholder="Hi, this is the Elite Spaces team…" />
          </div>
          <button className="btn btn-gradient" type="submit" style={{ alignSelf: 'flex-start' }}>Send message</button>
        </form>
      )}
    </div>
  );
}
