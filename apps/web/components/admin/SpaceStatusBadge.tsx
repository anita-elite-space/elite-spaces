import { SPACE_STATUS_LABELS } from '@/lib/format';

const TONE: Record<string, string> = { draft: '', pending_review: 'badge-warn', bg_approved: 'badge-warn', verified: 'badge-ok', suspended: 'badge-bad', closing: 'badge-warn', closed: 'badge-muted' };

export function SpaceStatusBadge({ status }: { status: string }) {
  return <span className={`badge ${TONE[status] ?? ''}`}>{SPACE_STATUS_LABELS[status] ?? status}</span>;
}
