import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PUBLIC_TALENT_BADGES, TALENT_BADGES, type AdminTalent, type AdminTalentVerification } from '@elite/shared';
import { AdminVerificationPanel } from '@/components/admin/AdminVerificationPanel';
import { Flash } from '@/components/admin/Flash';
import { TalentFields } from '@/components/admin/TalentFields';
import { saveTalentVideosAction, setBadgeAction, talentStatusAction, updateTalentAction } from '@/lib/admin-actions';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { BADGE_HELP, BADGE_ICONS, BADGE_LABELS, TALENT_STATUS_LABELS, TALENT_STATUS_TONE, talentDisplayName, youtubeEmbed } from '@/lib/format';

export const metadata = { title: 'Talent profile' };

/** Buttons offered for each status. Actions with `reason` show a reason box (required by the API). */
const ACTIONS: Record<string, { action: string; label: string; cls: string; reason?: string }[]> = {
  draft: [{ action: 'submit', label: 'Submit for review', cls: 'btn' }],
  changes_requested: [{ action: 'submit', label: 'Re-submit for review', cls: 'btn' }],
  rejected: [{ action: 'submit', label: 'Re-submit (after 30 days)', cls: 'btn btn-ghost' }],
  submitted: [
    { action: 'start_review', label: 'Start review', cls: 'btn btn-ghost' },
    { action: 'verify', label: 'Verify', cls: 'btn' },
    { action: 'request_changes', label: 'Request changes', cls: 'btn btn-ghost', reason: 'What should they change?' },
    { action: 'reject', label: 'Reject', cls: 'btn btn-danger', reason: 'Why is it rejected?' },
  ],
  under_review: [
    { action: 'verify', label: 'Verify', cls: 'btn' },
    { action: 'request_changes', label: 'Request changes', cls: 'btn btn-ghost', reason: 'What should they change?' },
    { action: 'reject', label: 'Reject', cls: 'btn btn-danger', reason: 'Why is it rejected?' },
  ],
  verified: [{ action: 'suspend', label: 'Suspend', cls: 'btn btn-danger', reason: 'Reason for suspending' }],
  suspended: [{ action: 'reinstate', label: 'Reinstate', cls: 'btn' }],
  blocked: [],
};

export default async function TalentEditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FlashMessage> }) {
  const { id } = await params;
  const perms = await requirePagePermission(`/admin/talent/${id}`, 'talent.manage');
  const flash = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();

  let t: AdminTalent;
  try {
    t = await api<AdminTalent>(`/api/admin/talent/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const verification = await api<AdminTalentVerification>(`/api/admin/talent/${t.id}/verification`);
  const hidden = <input type="hidden" name="id" value={t.id} />;
  const isPublic = t.status === 'verified' && (PUBLIC_TALENT_BADGES as readonly string[]).includes(t.badge);
  const actions = ACTIONS[t.status] ?? [];

  return (
    <div className="stack">
      <Link href="/admin/talent" className="faint">← All talent</Link>
      <div className="row">
        <h1 className="admin-title">{talentDisplayName(t)}</h1>
        <span className={`badge ${TALENT_STATUS_TONE[t.status] ?? ''}`}>{TALENT_STATUS_LABELS[t.status]}</span>
        <span className={`tier tier-${t.badge}`}>{BADGE_ICONS[t.badge]} {BADGE_LABELS[t.badge]}</span>
        <div className="spacer" />
        {isPublic && <Link href={`/talent/${t.slug}`} target="_blank" className="btn btn-ghost btn-small">View public profile ↗</Link>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        🔒 {t.legalName} · {t.enquiryCount} enquir{t.enquiryCount === 1 ? 'y' : 'ies'} · <Link href="/admin/enquiries">Open Enquiries</Link>
      </p>
      <p className="faint" style={{ margin: 0 }}>
        {t.account ? <>🙋 Self-registered · verified phone {t.account.phone}</> : <>🛠️ Created by an admin</>}
        {t.agreementAcceptedAt ? <> · 📝 Talent Agreement {t.agreementVersion} accepted {new Date(t.agreementAcceptedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</> : <> · 📝 Talent Agreement not accepted yet</>}
      </p>
      <Flash {...flash} />
      <div className={`alert ${isPublic ? 'alert-ok' : 'alert-warn'}`}>
        {isPublic
          ? '✅ Visible to customers in Talent search.'
          : t.status !== 'verified'
            ? 'Not visible to customers: the profile must be Verified and have at least the ✅ ID Verified badge.'
            : 'Verified, but not visible yet: set at least the ✅ ID Verified badge below.'}
      </div>

      <div className="two-col">
        {/* ---------------------------------------------------------- status */}
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Review status</h2>
          {t.statusReason && <div className="alert alert-warn">Reason: {t.statusReason}</div>}
          {!t.consentAt && <div className="alert alert-warn">Tick “The talent has agreed to be listed” and save before verifying.</div>}
          {actions.filter((a) => !a.reason).length > 0 && (
            <div className="row">
              {actions.filter((a) => !a.reason).map((a) => (
                <form key={a.action} action={talentStatusAction}>
                  {hidden}
                  <input type="hidden" name="action" value={a.action} />
                  <button className={a.cls} type="submit">{a.label}</button>
                </form>
              ))}
            </div>
          )}
          {actions.filter((a) => a.reason).map((a) => (
            <form key={a.action} action={talentStatusAction} className="row">
              {hidden}
              <input type="hidden" name="action" value={a.action} />
              <input name="reason" required minLength={3} maxLength={500} placeholder={a.reason} style={{ flex: 1, minWidth: 200 }} />
              <button className={a.cls} type="submit">{a.label}</button>
            </form>
          ))}
          {t.status !== 'blocked' ? (
            <details className="danger-zone">
              <summary>Block permanently…</summary>
              <form action={talentStatusAction} className="row" style={{ marginTop: 10 }}>
                {hidden}
                <input type="hidden" name="action" value="block" />
                <input name="reason" required minLength={3} maxLength={500} placeholder="e.g. took a customer off-platform" style={{ flex: 1, minWidth: 200 }} />
                <button className="btn btn-danger" type="submit">Block</button>
              </form>
              <p className="faint" style={{ margin: '6px 0 0' }}>A blocked talent cannot reapply.</p>
            </details>
          ) : (
            <p className="faint" style={{ margin: 0 }}>Blocked talent cannot reapply.</p>
          )}
        </section>

        {/* ---------------------------------------------------------- badge */}
        <form action={setBadgeAction} className="card stack">
          <h2 style={{ margin: 0 }}>Verification badge</h2>
          <p className="faint" style={{ margin: 0 }}>✅ ID Verified needs the ID approved. ⭐ Pro and 👑 Elite also need the audition and social media checks.</p>
          {hidden}
          <div className="stack" style={{ gap: 8 }}>
            {TALENT_BADGES.map((b) => (
              <label key={b} className="check badge-option">
                <input type="radio" name="badge" value={b} defaultChecked={t.badge === b} />
                <span>
                  <span className={`tier tier-${b}`}>{BADGE_ICONS[b]} {BADGE_LABELS[b]}</span>
                  <span className="faint perm-help">{BADGE_HELP[b]}</span>
                </span>
              </label>
            ))}
          </div>
          <input name="reason" required minLength={3} maxLength={500} placeholder="Reason (e.g. Aadhaar and selfie match checked)" />
          <div><button className="btn" type="submit">Save badge</button></div>
        </form>
      </div>

      <AdminVerificationPanel talentId={t.id} v={verification} permissions={perms} />

      <form action={updateTalentAction} className="card stack">
        <h2 style={{ margin: 0 }}>Profile</h2>
        {hidden}
        <TalentFields talent={t} />
        <div><button className="btn" type="submit">Save profile</button></div>
      </form>

      <form action={saveTalentVideosAction} className="card stack">
        <h2 style={{ margin: 0 }}>Portfolio videos 🔒</h2>
        <div className="alert alert-warn">
          Admin-only for now. Customers will see videos only after watermarked uploads are built (Phase 3), because links to
          YouTube or Instagram reveal the talent’s own accounts.
        </div>
        <p className="faint" style={{ margin: 0 }}>One video per line. Add a title after a “|”, e.g. <code>https://www.youtube.com/watch?v=abc123 | Sangeet 2026</code></p>
        {t.videos.length > 0 && (
          <div className="video-strip">
            {t.videos.map((v, i) => {
              const embed = youtubeEmbed(v.url);
              return embed ? (
                <iframe key={i} src={embed} title={v.title ?? `Video ${i + 1}`} loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen />
              ) : (
                <a key={i} href={v.url} target="_blank" rel="noopener noreferrer" className="video-link">▶ {v.title ?? v.url}</a>
              );
            })}
          </div>
        )}
        {hidden}
        <textarea name="videos" rows={4} defaultValue={t.videos.map((v) => (v.title ? `${v.url} | ${v.title}` : v.url)).join('\n')} />
        <div><button className="btn" type="submit">Save videos</button></div>
      </form>
    </div>
  );
}
