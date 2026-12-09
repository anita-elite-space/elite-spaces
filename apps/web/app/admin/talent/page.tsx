import Link from 'next/link';
import { TALENT_STATUSES, type AdminTalent } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { BADGE_ICONS, BADGE_LABELS, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS, TALENT_CATEGORY_TONE, TALENT_STATUS_LABELS, TALENT_STATUS_TONE, talentDisplayName } from '@/lib/format';

export const metadata = { title: 'Talent' };


export default async function AdminTalentPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/talent', 'talent.manage');
  const sp = await searchParams;
  const status = (TALENT_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (sp.q) params.set('q', sp.q.slice(0, 100));
  const { items } = await api<{ items: AdminTalent[] }>(`/api/admin/talent?${params}`);

  return (
    <div className="stack">
      <div className="row">
        <h1 className="admin-title">Talent</h1>
        <div className="spacer" />
        <Link href="/admin/talent/new" className="btn">+ Add talent</Link>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <form className="filter-bar" method="get">
        <div className="field">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Name, stage name, headline or phone" />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ''}>
            <option value="">All</option>
            {TALENT_STATUSES.map((s) => <option key={s} value={s}>{TALENT_STATUS_LABELS[s]}</option>)}
          </select>
        </div>
        <button className="btn btn-ghost" type="submit">Filter</button>
      </form>

      {items.length === 0 ? (
        <div className="card muted">No talent profiles yet. Click “+ Add talent” to create the first one.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Talent</th><th>Badge</th><th>Enquiries</th><th>Status</th></tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td>
                    <div className="studio-cell">
                      {t.coverMediaId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/admin/files/${t.coverMediaId}`} alt="" className="studio-thumb talent-thumb" loading="lazy" />
                      ) : (
                        <span className={`studio-thumb talent-thumb studio-thumb-empty ${TALENT_CATEGORY_TONE[t.category]}`} aria-hidden>{TALENT_CATEGORY_EMOJI[t.category]}</span>
                      )}
                      <div>
                        <Link href={`/admin/talent/${t.id}`} className="strong-link">{talentDisplayName(t)}</Link> <span className="faint">🔒 {t.legalName}{t.account ? ' · 🙋 self-registered' : ''}</span>
                        <div className="faint">{TALENT_CATEGORY_EMOJI[t.category]} {TALENT_CATEGORY_LABELS[t.category]} · {t.headline}</div>
                      </div>
                    </div>
                  </td>
                  <td><span className={`tier tier-${t.badge}`}>{BADGE_ICONS[t.badge]} {BADGE_LABELS[t.badge]}</span></td>
                  <td>{t.enquiryCount}</td>
                  <td><span className={`badge ${TALENT_STATUS_TONE[t.status] ?? ''}`}>{TALENT_STATUS_LABELS[t.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
