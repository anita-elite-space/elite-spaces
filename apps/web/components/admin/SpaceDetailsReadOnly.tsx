// Every detail of a space, read-only, for the BG team to check against the documents and the site visit.
import type { AdminSpace } from '@elite/shared';
import { SPACE_TYPE_LABELS, WEEKDAYS } from '@/lib/format';

export function SpaceDetailsReadOnly({ space }: { space: AdminSpace }) {
  const thumb = (url: string) => (url.startsWith('/spaces/photos/') ? `${url}?size=thumb` : url);
  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>Space details (read-only)</h2>
      <p className="faint" style={{ margin: 0 }}>Check these against the documents and the site visit. To change anything, send it back to the owner.</p>
      <dl className="statement-facts">
        <dt>Name</dt><dd>{space.name}</dd>
        <dt>Activities</dt><dd>{space.activities.map((a) => SPACE_TYPE_LABELS[a]).join(', ')}</dd>
        <dt>Size</dt><dd>{space.areaSqft ? `${space.areaSqft.toLocaleString('en-IN')} sq ft carpet area` : 'Carpet area not given'} · {space.capacity ? `seats ${space.capacity}` : 'seating not given'}</dd>
        <dt>Address</dt><dd>{space.address}, {space.locality}, {space.city}{space.pincode ? ` ${space.pincode}` : ' (no pincode yet)'}</dd>
        <dt>Description</dt><dd style={{ whiteSpace: 'pre-line' }}>{space.description ?? 'None'}</dd>
        <dt>Key and entry</dt><dd>{space.accessNote ?? 'None'}</dd>
        <dt>Cleaning time</dt><dd>{space.bufferMinutes} min between bookings</dd>
        <dt>Booking</dt><dd>{space.instantBook ? 'Instant booking' : 'Owner approves each request'}</dd>
        <dt>Opening hours</dt>
        <dd>
          {space.openingHours.length === 0 ? 'None' : space.openingHours.map((h) => `${WEEKDAYS[h.weekday]} ${h.open}–${h.close}`).join(' · ')}
        </dd>
        <dt>Equipment</dt><dd>{space.equipment.length ? space.equipment.map((e) => (e.quantity > 1 ? `${e.name} x ${e.quantity}` : e.name)).join(', ') : 'None'}</dd>
        <dt>House rules</dt><dd>{space.rules.length ? space.rules.join(' · ') : 'None'}</dd>
      </dl>
      {space.photos.length > 0 && (
        <div className="dispute-photos">
          {space.photos.map((p) => (
            <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(p.url)} alt="Space photo" loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
