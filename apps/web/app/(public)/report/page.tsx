import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MAX_REPORT_FILES, REPORT_SUBJECTS } from '@elite/shared';
import { getMe } from '@/lib/api';
import { REPORT_CATEGORY_LABELS } from '@/lib/format';
import PhotoInput from '@/components/PhotoInput';

export const metadata: Metadata = { title: 'Report a problem', robots: { index: false } };

type Query = { type?: string; id?: string; label?: string; error?: string };

export default async function ReportPage({ searchParams }: { searchParams: Promise<Query> }) {
  const sp = await searchParams;
  const type = (REPORT_SUBJECTS as readonly string[]).includes(sp.type ?? '') ? sp.type! : 'general';
  const id = sp.id && /^\d{1,15}$/.test(sp.id) ? sp.id : '';
  const label = (sp.label ?? '').slice(0, 120);
  const here = `/report?${new URLSearchParams({ type, ...(id ? { id } : {}), ...(label ? { label } : {}) })}`;
  if (!(await getMe())) redirect(`/signin?next=${encodeURIComponent(here)}`);

  return (
    <div className="container section stack" style={{ gap: 18, maxWidth: 720 }}>
      <div className="page-head">
        <div>
          <h1 className="page-title">Report a problem</h1>
          <p className="page-sub">Tell our team about unsafe behaviour, a fake profile, off-platform contact or anything else that is wrong. Your identity stays confidential.</p>
        </div>
      </div>
      <div className="alert alert-bad emergency">
        <strong>In danger right now?</strong> Call <a href="tel:112">112</a> (police and emergency) first, then tell us.
      </div>
      {label && <p className="muted" style={{ margin: 0 }}>About: <strong>{label}</strong></p>}
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}

      <form action="/report/submit" method="post" encType="multipart/form-data" className="card stack">
        <input type="hidden" name="subjectType" value={type} />
        {id && <input type="hidden" name="subjectId" value={id} />}
        <fieldset className="plain-fieldset stack" style={{ gap: 8 }}>
          <label>What is it about?</label>
          {Object.entries(REPORT_CATEGORY_LABELS).map(([value, text]) => (
            <label key={value} className={`check report-option ${value === 'safety' ? 'is-safety' : ''}`}>
              <input type="radio" name="category" value={value} required />
              <span>{text}</span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="description">What happened?</label>
          <textarea id="description" name="description" required minLength={10} maxLength={4000} rows={6} placeholder="When and where it happened, who was involved, and anything else that helps us." />
        </div>
        <div className="field">
          <label htmlFor="evidence">Screenshots or photos (optional, up to {MAX_REPORT_FILES})</label>
          <PhotoInput id="evidence" name="evidence" accept="image/jpeg,image/png,image/webp" multiple />
        </div>
        <p className="faint" style={{ margin: 0 }}>
          Your identity is kept confidential: the person you report is never told who reported them. Safety reports are reviewed
          within 1 hour, others within 24 hours.
        </p>
        <div className="row">
          <button className="btn btn-danger" type="submit">Send report</button>
          <Link href="/code-of-conduct" className="faint">Read the Code of Conduct</Link>
        </div>
      </form>
    </div>
  );
}
