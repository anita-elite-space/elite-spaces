import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Review, SpaceDetail } from '@elite/shared';
import { Stars } from '@/components/Stars';
import { api, ApiError, getMe } from '@/lib/api';
import { istToday, minutesLabel, rupees, SPACE_TYPE_LABELS } from '@/lib/format';
import { BookingPicker } from '@/components/BookingPicker';
import { getLaunch } from '@/lib/launch';
import { PriceTable } from '@/components/PriceTable';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const POLICY_TEXT: Record<string, string> = {
  flexible: 'Flexible: full refund until 24 hours before the start.',
  moderate: 'Moderate: full refund until 48 hours before, 50% until 24 hours before.',
  strict: 'Strict: full refund until 7 days before the start.',
};

async function loadSpace(slug: string): Promise<SpaceDetail> {
  try {
    return await api<SpaceDetail>(`/api/spaces/${encodeURIComponent(slug)}`, { auth: false });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const space = await loadSpace((await params).slug);
  return { title: `${space.name}, ${space.locality}, ${space.city}`, description: space.description ?? undefined };
}

export default async function SpacePage({ params }: { params: Promise<{ slug: string }> }) {
  const launch = await getLaunch();
  const { slug } = await params;
  const [space, me, reviews] = await Promise.all([
    loadSpace(slug),
    getMe(),
    api<{ items: Review[] }>(`/api/spaces/${encodeURIComponent(slug)}/reviews`, { auth: false }).then((r) => r.items).catch(() => [] as Review[]),
  ]);
  const [cover, ...rest] = space.photos;

  return (
    <div className="container section stack" style={{ gap: 24 }}>
      <div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {space.activities.map((a) => (
            <span key={a} className={`chip type-${a}`}>{SPACE_TYPE_LABELS[a]}</span>
          ))}
        </div>
        <h1 style={{ marginBottom: 4 }}>{space.name}</h1>
        {space.verifiedSpace && (
          <p className="verified-line"><span className="verified-badge">✔ Verified space</span> Our team checked the owner’s ID and property documents and visited this space.</p>
        )}
        <p className="muted" style={{ margin: 0 }}>
          {space.locality}, {space.city}
          {space.areaSqft ? ` · ${space.areaSqft.toLocaleString('en-IN')} sq ft carpet area` : ''}
          {space.capacity ? ` · seats up to ${space.capacity} people` : ''}
          {space.ratingAvg !== null && <span className="rating">{` · ★ ${space.ratingAvg.toFixed(1)} (${space.ratingCount} reviews)`}</span>}
        </p>
      </div>

      {cover && (
        <div className="gallery">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover.url} alt={space.name} />
          {rest.length > 0 && (
            <div className="side">
              {rest.slice(0, 2).map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.url} src={p.url} alt="" loading="lazy" />
              ))}
            </div>
          )}
        </div>
      )}

      <div className="detail">
        <div className="stack" style={{ gap: 28 }}>
          <section>
            <h2>About this space</h2>
            <p style={{ whiteSpace: 'pre-line' }}>{space.description ?? 'No description yet.'}</p>
            <p className="faint" style={{ margin: 0 }}>{space.address}{space.pincode ? `, ${space.city} ${space.pincode}` : ''}</p>
          </section>

          {space.equipment.length > 0 && (
            <section>
              <h2>Equipment</h2>
              <ul className="list-plain">
                {space.equipment.map((e) => (
                  <li key={e.name}>
                    {e.name}
                    {e.quantity > 1 && <span className="faint"> × {e.quantity}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {space.rules.length > 0 && (
            <section>
              <h2>House rules</h2>
              <ul className="list-plain">
                {space.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2>Opening hours</h2>
            <div className="hours">
              {DAYS.map((d, i) => {
                const h = space.openingHours.filter((o) => o.weekday === i);
                return (
                  <div key={d} style={{ display: 'contents' }}>
                    <span className="muted">{d}</span>
                    <span>{h.length ? h.map((o) => `${o.open}–${o.close}`).join(', ') : 'Closed'}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <h2>Booking details</h2>
            <ul className="list-plain">
              <li>Minimum booking: {minutesLabel(space.minBookingMinutes)}</li>
              {space.bufferMinutes > 0 && <li>{space.bufferMinutes} min cleaning time after each booking, so the space is ready for you</li>}
              <li>{space.instantBook ? 'Instant book: confirmed as soon as you pay' : 'Request to book: the space confirms your request'}</li>
              <li>Cancellation: {POLICY_TEXT[space.cancellationPolicy]}</li>
            </ul>
          </section>

          <section id="reviews">
            <h2>Reviews{space.ratingCount > 0 && <span className="faint" style={{ fontWeight: 600, fontSize: '1rem' }}> · ★ {space.ratingAvg?.toFixed(1)} from {space.ratingCount}</span>}</h2>
            {reviews.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No reviews yet. Reviews come from customers after their booking.</p>
            ) : (
              <div className="review-list">
                {reviews.map((r) => (
                  <article key={r.id} className="review-item">
                    <header>
                      <strong>{r.firstName ?? 'Former customer'}</strong>
                      <Stars rating={r.rating} />
                      <span className="faint">{new Date(r.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}</span>
                    </header>
                    {r.comment && <p>{r.comment}</p>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="booking-panel card stack">
          <div className="price" style={{ fontSize: '1.4rem' }}>
            {space.fromPricePerHourPaise < space.pricePerHourPaise || Object.keys(space.prices).length > 0 ? <small>From </small> : null}
            {rupees(space.fromPricePerHourPaise)} <small>/ hour</small>
          </div>
          <PriceTable prices={space.prices} basePerHourPaise={space.pricePerHourPaise} />
          {space.depositPaise > 0 && <p className="faint" style={{ margin: 0 }}>+ {rupees(space.depositPaise)} refundable security deposit, returned 48 hours after your booking if there is no damage.</p>}
          {launch.bookingsOpen ? (
          <BookingPicker
            spaceId={space.id}
            pricePerHourPaise={space.pricePerHourPaise}
            prices={space.prices}
            depositPaise={space.depositPaise}
            minBookingMinutes={space.minBookingMinutes}
            initialDate={istToday(1)}
            signedIn={Boolean(me)}
            returnTo={`/spaces/${space.slug}`}
          />
          ) : (
            <div className="fix-box fix-box-info">
              <strong>Bookings open soon</strong>
              <span style={{ fontStyle: 'normal' }}>We are adding and verifying spaces in Pune. You can book this space in a few days.</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
