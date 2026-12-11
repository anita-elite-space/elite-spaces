import type { AdminSupportConversation } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SupportInboxList, supportFilter } from '@/components/admin/SupportInboxList';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';

export const metadata = { title: 'Support chats' };

export default async function SupportInboxPage({ searchParams }: { searchParams: Promise<{ filter?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/support', 'support.manage');
  const sp = await searchParams;
  const filter = supportFilter(sp.filter);
  const { items } = await api<{ items: AdminSupportConversation[] }>(`/api/admin/support?filter=${filter}`);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">💬 Support chats</h1>
          <p className="page-sub">Oldest waiting chat first. Customers see your replies as “Elite Spaces support”.</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="inbox">
        <SupportInboxList items={items} filter={filter} />
        <div className="inbox-pane-empty">
          <div>
            <span aria-hidden>💬</span>
            <p>Choose a chat on the left to read and reply.</p>
            <p className="faint">Safety problems belong in Safety: ask the person to use Report a problem.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
