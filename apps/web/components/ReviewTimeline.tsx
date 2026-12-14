// The review conversation for a space (owner <-> our team), oldest first. Used on the owner and admin space pages.
import { SEND_BACK_REASON_LABELS, type SpaceReviewEntry } from '@elite/shared';
import { istDateTime } from '@/lib/format';

const KIND: Record<SpaceReviewEntry['kind'], { owner: string; admin: string; tone: string }> = {
  submitted: { owner: 'You sent it for review', admin: 'Owner sent it for review', tone: 'tl-blue' },
  sent_back: { owner: 'Our team asked for changes', admin: 'Sent back to the owner', tone: 'tl-warn' },
  approved: { owner: 'Approved: your space is live', admin: 'Approved and published', tone: 'tl-ok' },
  note: { owner: 'Note', admin: 'Note', tone: 'tl-muted' },
  suspended: { owner: 'Paused by our team', admin: 'Suspended', tone: 'tl-bad' },
  unsuspended: { owner: 'Live again', admin: 'Made live again', tone: 'tl-ok' },
  close_requested: { owner: 'You asked to close the space', admin: 'Owner asked to close the space', tone: 'tl-warn' },
  close_cancelled: { owner: 'You cancelled the closure request', admin: 'Owner cancelled the closure request', tone: 'tl-muted' },
  close_approved: { owner: 'Closure approved: closes after the last booking', admin: 'Closure approved (waits for upcoming bookings)', tone: 'tl-warn' },
  close_declined: { owner: 'Our team did not close the space', admin: 'Closure declined', tone: 'tl-muted' },
  closed: { owner: 'Space closed for good', admin: 'Space closed', tone: 'tl-bad' },
  bg_approved: { owner: 'Checked by our verification team: waiting for final approval', admin: 'BG team sent it for final approval', tone: 'tl-blue' },
  returned_to_bg: { owner: 'Our team is checking a few more things', admin: 'Final approver returned it to the BG team', tone: 'tl-warn' },
};

/** The latest send-back the owner has not answered by re-sending yet (null if none). */
export function openSendBack(history: SpaceReviewEntry[]): SpaceReviewEntry | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].kind === 'submitted' || history[i].kind === 'approved') return null;
    if (history[i].kind === 'sent_back') return history[i];
  }
  return null;
}

export function ReviewTimeline({ entries, viewer }: { entries: SpaceReviewEntry[]; viewer: 'owner' | 'admin' }) {
  if (entries.length === 0) {
    return <p className="faint" style={{ margin: 0 }}>Nothing yet. Notes and review steps will show here.</p>;
  }
  const who = (e: SpaceReviewEntry) =>
    e.by === 'team' ? (viewer === 'owner' ? 'Elite Spaces team' : 'Our team') : e.by === 'owner' ? (viewer === 'owner' ? 'You' : 'Owner') : 'Elite Spaces';
  return (
    <ol className="timeline">
      {entries.map((e) => (
        <li key={e.id} className={`tl-item ${KIND[e.kind].tone}`}>
          <span className="tl-dot" aria-hidden />
          <div className="tl-body">
            <div className="tl-head">
              <strong>{e.kind === 'note' ? `Note from ${who(e) === 'You' ? 'you' : who(e)}` : KIND[e.kind][viewer]}</strong>
              <time className="faint" dateTime={e.createdAt}>{istDateTime(e.createdAt)}</time>
            </div>
            {e.reasons.length > 0 && (
              <ul className="tl-reasons">
                {e.reasons.map((r) => <li key={r}>{SEND_BACK_REASON_LABELS[r]}</li>)}
              </ul>
            )}
            {e.text && <p className="tl-text">“{e.text}”</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
