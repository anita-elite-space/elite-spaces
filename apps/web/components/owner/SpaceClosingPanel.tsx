// Close a space for good, or follow / cancel its closure request. Shown on "Close a space" (/owner/close/[id]),
// not on the space's edit page. Drafts are deleted on their own page instead (DeleteDraftCard).
import Link from 'next/link';
import type { OwnerSpace } from '@elite/shared';
import { CLOSE_REASONS, CLOSE_REASON_LABELS } from '@elite/shared';
import { istDateTime } from '@/lib/format';
import { cancelCloseOwnerSpaceAction, closeOwnerSpaceAction } from '@/lib/owner-actions';

export function SpaceClosingPanel({ space }: { space: OwnerSpace }) {
  const hidden = <input type="hidden" name="id" value={space.id} />;
  return (
    <section id="closing" className="card stack danger-card">
      {space.status === 'closing' || space.status === 'closed' ? (
        <>
          <h2>{space.status === 'closed' ? 'Space closed' : 'Closing this space'}</h2>
          {space.status === 'closed' && (
            <div><Link href={`/owner/close/${space.id}/statement`} className="btn">View closing statement</Link></div>
          )}
          {space.closeRequest && (
            <p className="muted" style={{ margin: 0 }}>
              Reason: <strong>{CLOSE_REASON_LABELS[space.closeRequest.reason]}</strong>
              {space.closeRequest.note && <> · “{space.closeRequest.note}”</>} · asked {istDateTime(space.closeRequest.requestedAt)}
            </p>
          )}
          {space.status === 'closing' && !space.closeRequest?.approvedAt && (
            <>
              <p className="muted" style={{ margin: 0 }}>Waiting for our team to confirm. The space is hidden from search and takes no new bookings.</p>
              <form action={cancelCloseOwnerSpaceAction}>
                {hidden}
                <button className="btn btn-ghost" type="submit">Cancel closure request</button>
              </form>
            </>
          )}
          {space.status === 'closing' && space.closeRequest?.approvedAt && (
            <p className="muted" style={{ margin: 0 }}>
              Approved. {space.upcomingBookings > 0
                ? `Your ${space.upcomingBookings} upcoming booking${space.upcomingBookings === 1 ? '' : 's'} still go${space.upcomingBookings === 1 ? 'es' : ''} ahead; the space closes for good after the last one.`
                : 'It closes for good within a few minutes.'}
            </p>
          )}
        </>
      ) : (
        <>
          <h2>Close this space</h2>
          <p className="faint" style={{ margin: 0 }}>
            Sold the space or no longer renting it out? It is hidden from search and takes no new bookings straight away.
            {space.upcomingBookings > 0 ? ` Your ${space.upcomingBookings} upcoming booking${space.upcomingBookings === 1 ? '' : 's'} still go${space.upcomingBookings === 1 ? 'es' : ''} ahead` : ' Bookings already made still go ahead'}; it closes for good after the last one, once our team confirms.
            Past bookings, payouts and reviews stay in your dashboard.
          </p>
          <form action={closeOwnerSpaceAction} className="stack" style={{ gap: 10 }}>
            {hidden}
            <fieldset className="plain-fieldset stack" style={{ gap: 6 }}>
              <legend className="hours-quick-label">Why are you closing it?</legend>
              {CLOSE_REASONS.map((r, i) => (
                <label key={r} className="check"><input type="radio" name="reason" value={r} required defaultChecked={i === 0} /> {CLOSE_REASON_LABELS[r]}</label>
              ))}
            </fieldset>
            <div className="field">
              <label htmlFor="close-note">Note for our team <span className="faint">(optional)</span></label>
              <textarea id="close-note" name="note" rows={2} maxLength={500} placeholder="e.g. Sold on 31 Dec; the new owner may contact you." />
            </div>
            <label className="check"><input type="checkbox" name="confirm" value="yes" required /> I understand the space stops taking new bookings now</label>
            <div><button className="btn btn-danger" type="submit">Close this space</button></div>
          </form>
        </>
      )}
    </section>
  );
}
