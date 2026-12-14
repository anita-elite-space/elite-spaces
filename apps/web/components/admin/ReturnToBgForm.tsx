// Final approver: send a space back to the BG team for another check (with the reason).
import { REVIEW_NOTE_MAX } from '@elite/shared';
import { studioStatusAction } from '@/lib/admin-actions';

export function ReturnToBgForm({ spaceId, from }: { spaceId: number; from?: 'review' }) {
  return (
    <details className="sendback">
      <summary className="btn btn-ghost btn-small">Return to BG team…</summary>
      <form action={studioStatusAction} className="stack sendback-form">
        <input type="hidden" name="id" value={spaceId} />
        {from && <input type="hidden" name="from" value={from} />}
        <input type="hidden" name="action" value="return-to-bg" />
        <div className="field">
          <label htmlFor={`return-bg-${spaceId}`}>What should the BG team check again?</label>
          <textarea id={`return-bg-${spaceId}`} name="reason" rows={3} required minLength={3} maxLength={Math.min(500, REVIEW_NOTE_MAX)} placeholder="e.g. The address on the bill does not match the listing; please re-check on the site visit." />
        </div>
        <div><button className="btn" type="submit">Return to BG team</button></div>
      </form>
    </details>
  );
}
