import Link from 'next/link';

/** "🚩 Report" link to the report form, pre-filled with what is being reported. */
export function ReportLink({ type, id, label, text = '🚩 Report a problem', className = 'report-link' }: {
  type: 'talent' | 'showcase_video' | 'gig' | 'match_request' | 'general';
  id?: number;
  label?: string;
  text?: string;
  className?: string;
}) {
  const q = new URLSearchParams({ type, ...(id ? { id: String(id) } : {}), ...(label ? { label } : {}) });
  return <Link href={`/report?${q}`} className={className} rel="nofollow">{text}</Link>;
}
