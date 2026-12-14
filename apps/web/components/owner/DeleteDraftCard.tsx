// Delete a draft that was never live (with its photos). Shown at the bottom of the draft's own page.
import { deleteOwnerSpaceAction } from '@/lib/owner-actions';

export function DeleteDraftCard({ spaceId, name }: { spaceId: number; name: string }) {
  return (
    <section id="delete" className="card stack danger-card">
      <h2>Delete this draft</h2>
      <p className="faint" style={{ margin: 0 }}>This space was never live, so you can delete it with its photos. This cannot be undone.</p>
      <form action={deleteOwnerSpaceAction} className="stack" style={{ gap: 10 }}>
        <input type="hidden" name="id" value={spaceId} />
        <label className="check"><input type="checkbox" name="confirm" value="yes" required /> Yes, delete “{name}” for good</label>
        <div><button className="btn btn-danger" type="submit">Delete space</button></div>
      </form>
    </section>
  );
}
