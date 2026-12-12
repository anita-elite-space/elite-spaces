// "Send back to owner": tick the common problems and/or write what to fix. The owner sees both.
import { REVIEW_NOTE_MAX, SEND_BACK_REASONS, SEND_BACK_REASON_LABELS } from '@elite/shared';
import { studioStatusAction } from '@/lib/admin-actions';

export function SendBackForm({ spaceId, from }: { spaceId: number; from?: 'review' }) {
  return (
    <details className="sendback">
      <summary className="btn btn-danger btn-small">Send back to owner…</summary>
      <form action={studioStatusAction} className="stack sendback-form">
        <input type="hidden" name="id" value={spaceId} />
        {from && <input type="hidden" name="from" value={from} />}
        <input type="hidden" name="action" value="reject" />
        <span className="hours-quick-label">What needs to change?</span>
        <div className="sendback-reasons">
          {SEND_BACK_REASONS.map((r) => (
            <label key={r} className="check">
              <input type="checkbox" name="reasons" value={r} /> {SEND_BACK_REASON_LABELS[r]}
            </label>
          ))}
        </div>
        <div className="field">
          <label htmlFor={`sendback-note-${spaceId}`}>Note for the owner</label>
          <textarea id={`sendback-note-${spaceId}`} name="reason" rows={3} maxLength={REVIEW_NOTE_MAX} placeholder="e.g. Please add a brighter photo of the main room and the changing area." />
          <span className="faint">Tick at least one reason or write a note.</span>
        </div>
        <div><button className="btn btn-danger" type="submit">Send back to owner</button></div>
      </form>
    </details>
  );
}
