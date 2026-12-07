import { STATUS_LABELS } from '@/lib/format';

const TONE: Record<string, string> = {
  held: 'badge-warn',
  awaiting_owner: 'badge-warn',
  confirmed: 'badge-ok',
  completed: 'badge-ok',
  cancelled: 'badge-bad',
  refunded: '',
  no_show: 'badge-bad',
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${TONE[status] ?? ''}`}>{STATUS_LABELS[status] ?? status}</span>;
}
