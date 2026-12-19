// Studio photos: upload several at once, make one the cover, move them, delete. Used by the owner
// dashboard and the admin console (each passes its own upload address and actions).
import { MAX_SPACE_PHOTOS } from '@elite/shared';
import { Icon } from './Icon';
import PhotoInput from '@/components/PhotoInput';

type Action = (f: FormData) => Promise<void>;

export function StudioPhotoManager({
  spaceId,
  photos,
  uploadUrl,
  orderAction,
  deleteAction,
  back,
}: {
  spaceId: number;
  photos: { id: number; url: string }[];
  uploadUrl: string;
  orderAction: Action;
  deleteAction: Action;
  /** Page to return to after reordering or deleting (step form). */
  back?: string;
}) {
  const ids = photos.map((p) => p.id);
  const moved = (from: number, to: number) => {
    const next = [...ids];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    return next.join(',');
  };
  const room = MAX_SPACE_PHOTOS - photos.length;

  return (
    <div className="stack">
      {photos.length === 0 ? (
        <div className="photo-empty-box">
                    <p>No photos yet. Add at least one: the first photo is the cover customers see in search.</p>
        </div>
      ) : (
        <div className="photo-grid">
          {photos.map((p, i) => (
            <figure key={p.id} className={`photo-tile ${i === 0 ? 'is-cover' : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url.startsWith('/spaces/photos/') ? `${p.url}?size=thumb` : p.url} alt={`Photo ${i + 1}`} loading="lazy" />
              {i === 0 && <span className="photo-cover-tag">Cover</span>}
              <figcaption className="photo-tools">
                {i > 0 && (
                  <form action={orderAction}>
                    <input type="hidden" name="id" value={spaceId} />
                    {back && <input type="hidden" name="back" value={back} />}
                    <input type="hidden" name="ids" value={moved(i, 0)} />
                    <button className="photo-tool" type="submit" title="Make this the cover">Cover</button>
                  </form>
                )}
                {i > 0 && (
                  <form action={orderAction}>
                    <input type="hidden" name="id" value={spaceId} />
                    {back && <input type="hidden" name="back" value={back} />}
                    <input type="hidden" name="ids" value={moved(i, i - 1)} />
                    <button className="photo-tool" type="submit" aria-label="Move left" title="Move left">←</button>
                  </form>
                )}
                {i < photos.length - 1 && (
                  <form action={orderAction}>
                    <input type="hidden" name="id" value={spaceId} />
                    {back && <input type="hidden" name="back" value={back} />}
                    <input type="hidden" name="ids" value={moved(i, i + 1)} />
                    <button className="photo-tool" type="submit" aria-label="Move right" title="Move right">→</button>
                  </form>
                )}
                <form action={deleteAction} className="photo-tool-delete">
                  <input type="hidden" name="id" value={spaceId} />
                    {back && <input type="hidden" name="back" value={back} />}
                  <input type="hidden" name="photoId" value={p.id} />
                  <button className="photo-tool is-danger" type="submit" aria-label="Delete photo" title="Delete"><Icon name="close" size={16} /></button>
                </form>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {room > 0 ? (
        <form action={uploadUrl} method="post" encType="multipart/form-data" className="photo-upload">
          <label htmlFor={`photos-${spaceId}`} className="photo-drop">
                        <strong>Choose photos to upload</strong>
            <span className="faint">JPG, PNG or WebP · we make big photos smaller automatically · {room} more allowed</span>
          </label>
          <PhotoInput id={`photos-${spaceId}`} name="photos" accept="image/jpeg,image/png,image/webp" multiple required />
          <button className="btn" type="submit">Upload photos</button>
        </form>
      ) : (
        <p className="faint" style={{ margin: 0 }}>You have the maximum of {MAX_SPACE_PHOTOS} photos. Delete one to add another.</p>
      )}
      <p className="faint" style={{ margin: 0 }}>
        We remove hidden location and camera data from every photo. Changes show on a live space straight away.
      </p>
    </div>
  );
}
