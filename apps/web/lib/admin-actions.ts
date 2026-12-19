'use server';
// Admin console form actions. Each one calls the API (which checks the admin's permission on
// every request) and then returns to the page with ?ok=... or ?error=... for the message.
import { redirect } from 'next/navigation';
import { ADMIN_PERMISSIONS, CITIES, EVENT_TYPES, PRICE_SLOTS, TALENT_CATEGORIES, type AdminPermission, type AdminSpace, type AdminTalent } from '@elite/shared';
import { api, ApiError } from './api';
import { rupeesToPaise } from './format';
import { equipmentList, lines, openingHours, studioDetails } from './studio-form';

const str = (f: FormData, key: string) => String(f.get(key) ?? '').trim();

function id(f: FormData, key = 'id'): number {
  const n = Number(str(f, key));
  if (!Number.isSafeInteger(n) || n <= 0) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
  return n;
}

/** Adds ?ok=/?error= to a path, keeping any #anchor at the end. */
const withMessage = (target: string, key: 'ok' | 'error', message: string) => {
  const [path, hash] = target.split('#');
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(message)}${hash ? `#${hash}` : ''}`;
};

/**
 * Runs an API call, then redirects with a success or error message.
 * `onOk` may return a different page to go to (for example the new studio's page).
 */
async function finish<T>(back: string, okMessage: string, fn: () => Promise<T>, onOk?: (result: T) => string): Promise<never> {
  let target: string;
  try {
    const result = await fn();
    target = withMessage(onOk ? onOk(result) : back, 'ok', okMessage);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = withMessage(back, 'error', err.message);
  }
  redirect(target); // outside try/catch: redirect works by throwing
}

// ---------------------------------------------------------------- studios

export async function createStudioAction(f: FormData) {
  await finish(
    '/admin/studios/new',
    'Space created as a draft. Now add opening hours and photos, then publish.',
    async () => api<AdminSpace>('/api/admin/spaces', { method: 'POST', body: { ...studioDetails(f), ownerId: id(f, 'ownerId') } }),
    (space) => `/admin/studios/${space.id}`,
  );
}

export async function updateStudioAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}#details`, 'Details saved', () =>
    api(`/api/admin/spaces/${spaceId}`, { method: 'PATCH', body: studioDetails(f) }),
  );
}

export async function saveHoursAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}#hours`, 'Opening hours saved', () =>
    api(`/api/admin/spaces/${spaceId}/hours`, { method: 'PUT', body: { hours: openingHours(f) } }),
  );
}

export async function saveEquipmentAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}#equipment`, 'Equipment saved', () =>
    api(`/api/admin/spaces/${spaceId}/equipment`, { method: 'PUT', body: { equipment: equipmentList(f) } }),
  );
}

export async function saveRulesAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}#rules`, 'House rules saved', () =>
    api(`/api/admin/spaces/${spaceId}/rules`, { method: 'PUT', body: { rules: lines(f, 'rules') } }),
  );
}

const STATUS_ACTIONS = {
  publish: 'Space published. It is now live in search.',
  verify: 'Space approved. It is now live in search.',
  reject: 'Space sent back to the owner as a draft',
  suspend: 'Space suspended. It is hidden from search.',
  unsuspend: 'Space is live again',
  'return-to-bg': 'Returned to the BG team for another check',
  submit: 'Sent to the BG team for verification',
} as const;

export async function studioStatusAction(f: FormData) {
  const spaceId = id(f);
  const action = str(f, 'action') as keyof typeof STATUS_ACTIONS;
  if (!(action in STATUS_ACTIONS)) throw new ApiError(400, 'bad_action', 'Unknown action');
  const back = str(f, 'from') === 'review' ? '/admin/review' : `/admin/studios/${spaceId}`;
  const body =
    action === 'reject'
      ? { reasons: f.getAll('reasons').map(String), ...(str(f, 'reason') ? { reason: str(f, 'reason') } : {}) }
      : action === 'suspend' || action === 'return-to-bg'
        ? { reason: str(f, 'reason') }
        : {};
  await finish(back, STATUS_ACTIONS[action], () => api(`/api/admin/spaces/${spaceId}/${action}`, { method: 'POST', body }));
}

// ---------------------------------------------------------------- areas

export async function createAreaAction(f: FormData) {
  await finish('/admin/areas', 'Area added', () =>
    api('/api/admin/localities', {
      method: 'POST',
      body: { name: str(f, 'name'), city: str(f, 'city'), sortOrder: Number(str(f, 'sortOrder') || 0) },
    }),
  );
}

/** Admin → Areas: link an official pincode to an area (owners' pincodes then pick this area). */
export async function addAreaPincodeAction(f: FormData) {
  const areaId = id(f);
  const pincode = str(f, 'pincode');
  await finish('/admin/areas', `Pincode ${pincode} added`, () =>
    api(`/api/admin/localities/${areaId}/pincodes`, { method: 'POST', body: { pincode } }),
  );
}

export async function removeAreaPincodeAction(f: FormData) {
  const areaId = id(f);
  const pincode = str(f, 'pincode');
  await finish('/admin/areas', `Pincode ${pincode} removed`, () =>
    api(`/api/admin/localities/${areaId}/pincodes/${encodeURIComponent(pincode)}`, { method: 'DELETE' }),
  );
}

export async function updateAreaAction(f: FormData) {
  const areaId = id(f);
  await finish('/admin/areas', 'Area saved', () =>
    api(`/api/admin/localities/${areaId}`, {
      method: 'PATCH',
      body: { name: str(f, 'name'), sortOrder: Number(str(f, 'sortOrder') || 0) },
    }),
  );
}

export async function toggleAreaAction(f: FormData) {
  const areaId = id(f);
  const isActive = str(f, 'isActive') === 'true';
  await finish('/admin/areas', isActive ? 'Area switched on' : 'Area switched off', () =>
    api(`/api/admin/localities/${areaId}`, { method: 'PATCH', body: { isActive } }),
  );
}

// ---------------------------------------------------------------- owners

export async function createOwnerAction(f: FormData) {
  await finish('/admin/owners', 'Owner added. They can sign in with this phone number.', () =>
    api('/api/admin/owners', { method: 'POST', body: { phone: str(f, 'phone'), name: str(f, 'name') } }),
  );
}

// ---------------------------------------------------------------- admins

const chosenPermissions = (f: FormData) =>
  f.getAll('permissions').map(String).filter((p): p is AdminPermission => (ADMIN_PERMISSIONS as readonly string[]).includes(p));

const chosenRoles = (f: FormData) => f.getAll('roleIds').map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);

/** Role management → People: add a staff member with roles and optional extra screens. */
export async function createAdminAction(f: FormData) {
  await finish('/admin/admins', 'Staff member added. They can sign in with this phone number.', () =>
    api('/api/admin/admins', {
      method: 'POST',
      body: { phone: str(f, 'phone'), ...(str(f, 'name') ? { name: str(f, 'name') } : {}), roleIds: chosenRoles(f), permissions: chosenPermissions(f) },
    }),
  );
}

/** A person's roles and extra screens. */
export async function setAccessAction(f: FormData) {
  const userId = id(f);
  await finish(`/admin/admins/people/${userId}`, 'Roles and screens saved', () =>
    api(`/api/admin/admins/${userId}/access`, { method: 'PUT', body: { roleIds: chosenRoles(f), permissions: chosenPermissions(f) } }),
  () => '/admin/admins');
}

export async function removeAdminAction(f: FormData) {
  const userId = id(f);
  await finish('/admin/admins', 'Staff access removed', () => api(`/api/admin/admins/${userId}`, { method: 'DELETE' }));
}

/** Role management → Roles. */
export async function createRoleAction(f: FormData) {
  await finish('/admin/admins?tab=roles', 'Role created', () =>
    api('/api/admin/roles', {
      method: 'POST',
      body: { name: str(f, 'name'), description: str(f, 'description') || null, permissions: chosenPermissions(f) },
    }),
  );
}

export async function updateRoleAction(f: FormData) {
  const roleId = id(f);
  const locked = f.get('locked') === 'yes';
  await finish(`/admin/admins/roles/${roleId}`, 'Role saved', () =>
    api(`/api/admin/roles/${roleId}`, {
      method: 'PATCH',
      body: {
        ...(f.has('name') ? { name: str(f, 'name') } : {}),
        description: str(f, 'description') || null,
        ...(locked ? {} : { permissions: chosenPermissions(f) }),
      },
    }),
  () => '/admin/admins?tab=roles');
}

export async function deleteRoleAction(f: FormData) {
  const roleId = id(f);
  await finish('/admin/admins?tab=roles', 'Role deleted', () => api(`/api/admin/roles/${roleId}`, { method: 'DELETE' }));
}

// ---------------------------------------------------------------- talent

function talentDetails(f: FormData) {
  const priceText = str(f, 'price');
  const price = priceText ? rupeesToPaise(priceText) : null;
  if (priceText && price === null) throw new ApiError(400, 'bad_price', 'Enter the starting price in rupees, like 15000');
  const years = str(f, 'experienceYears');
  return {
    legalName: str(f, 'legalName'),
    stageName: str(f, 'stageName') || null,
    firstName: str(f, 'firstName'),
    category: str(f, 'category'),
    city: str(f, 'city'),
    headline: str(f, 'headline'),
    bio: str(f, 'bio') || null,
    experienceYears: years ? Number(years) : null,
    languages: str(f, 'languages') || null,
    eventTypes: f.getAll('eventTypes').map(String).filter((e) => (EVENT_TYPES as readonly string[]).includes(e)),
    startingPricePaise: price,
    priceMaxPaise: (() => {
      const t = str(f, 'priceMax');
      if (!t) return null;
      const p = rupeesToPaise(t);
      if (p === null) throw new ApiError(400, 'bad_price', 'Enter the price in rupees, like 30000');
      return p;
    })(),
    styles: str(f, 'styles') || null,
    pastEvents: str(f, 'pastEvents') || null,
    teamSize: str(f, 'teamSize') ? Number(str(f, 'teamSize')) : 1,
    travelCities: f.getAll('travelCities').map(String).filter((c) => (CITIES as readonly string[]).includes(c)),
    resumeUrl: str(f, 'resumeUrl') || null,
    contactPhone: str(f, 'contactPhone') || null,
    contactEmail: str(f, 'contactEmail') || null,
    consent: f.get('consent') === 'on',
  };
}

export async function createTalentAction(f: FormData) {
  await finish(
    '/admin/talent/new',
    'Profile created as a draft. Next: submit it for review, verify, and set the badge.',
    () => api<AdminTalent>('/api/admin/talent', { method: 'POST', body: talentDetails(f) }),
    (t) => `/admin/talent/${t.id}`,
  );
}

export async function updateTalentAction(f: FormData) {
  const talentId = id(f);
  await finish(`/admin/talent/${talentId}`, 'Profile saved', () =>
    api(`/api/admin/talent/${talentId}`, { method: 'PATCH', body: talentDetails(f) }),
  );
}

const TALENT_STATUS_MESSAGES = {
  submit: 'Profile submitted for review',
  start_review: 'Review started',
  verify: 'Profile verified. Set at least the ID Verified badge to show it in search.',
  request_changes: 'Changes requested',
  reject: 'Profile rejected',
  suspend: 'Profile suspended and hidden from search',
  reinstate: 'Profile reinstated',
  block: 'Talent blocked',
} as const;

export async function talentStatusAction(f: FormData) {
  const talentId = id(f);
  const action = str(f, 'action') as keyof typeof TALENT_STATUS_MESSAGES;
  if (!(action in TALENT_STATUS_MESSAGES)) throw new ApiError(400, 'bad_action', 'Unknown action');
  const reason = str(f, 'reason');
  await finish(`/admin/talent/${talentId}`, TALENT_STATUS_MESSAGES[action], () =>
    api(`/api/admin/talent/${talentId}/${action}`, { method: 'POST', body: reason ? { reason } : {} }),
  );
}

export async function setBadgeAction(f: FormData) {
  const talentId = id(f);
  await finish(`/admin/talent/${talentId}`, 'Badge updated', () =>
    api(`/api/admin/talent/${talentId}/badge`, { method: 'PUT', body: { badge: str(f, 'badge'), reason: str(f, 'reason') } }),
  );
}

export async function updateEnquiryAction(f: FormData) {
  const enquiryId = id(f);
  const status = str(f, 'status');
  const back = `/admin/enquiries${str(f, 'filter') ? `?status=${encodeURIComponent(str(f, 'filter'))}` : ''}`;
  await finish(back, 'Enquiry updated', () =>
    api(`/api/admin/enquiries/${enquiryId}`, {
      method: 'PATCH',
      body: { ...(status ? { status } : {}), adminNote: str(f, 'adminNote') || null },
    }),
  );
}

// ---------------------------------------------------------------- talent verification (Phase 3b)

const CHECK_MESSAGES = {
  kyc: { approve: 'ID approved', reject: 'ID check rejected' },
  audition: { approve: 'Audition approved', reject: 'Audition rejected' },
  social: { approve: 'Social media ownership confirmed', reject: 'Social media check rejected' },
} as const;

export async function decideCheckAction(f: FormData) {
  const talentId = id(f);
  const check = str(f, 'check') as keyof typeof CHECK_MESSAGES;
  const decision = str(f, 'decision') as 'approve' | 'reject';
  if (!(check in CHECK_MESSAGES) || (decision !== 'approve' && decision !== 'reject')) throw new ApiError(400, 'bad_action', 'Unknown action');
  const body: Record<string, string> = { decision, reason: str(f, 'reason') };
  if (check === 'kyc' && str(f, 'idType')) body.idType = str(f, 'idType');
  if (check === 'kyc' && str(f, 'idLast4')) body.idLast4 = str(f, 'idLast4');
  await finish(`/admin/talent/${talentId}#verification`, CHECK_MESSAGES[check][decision], () =>
    api(`/api/admin/talent/${talentId}/${check}`, { method: 'POST', body }),
  );
}

// ---------------------------------------------------------------- portfolio review (Phase 3a)

export async function reviewMediaAction(f: FormData) {
  const talentId = id(f);
  const mediaId = id(f, 'mediaId');
  const decision = str(f, 'decision');
  if (decision !== 'approve' && decision !== 'reject') throw new ApiError(400, 'bad_action', 'Unknown action');
  await finish(`/admin/talent/${talentId}#portfolio`, decision === 'approve' ? 'Approved: now visible on the profile' : 'Rejected', () =>
    api(`/api/admin/talent-media/${mediaId}/review`, { method: 'POST', body: { decision, reason: str(f, 'reason') } }),
  );
}

export async function deleteMediaAction(f: FormData) {
  const talentId = id(f);
  const mediaId = id(f, 'mediaId');
  await finish(`/admin/talent/${talentId}#portfolio`, 'Deleted', () => api(`/api/admin/talent-media/${mediaId}`, { method: 'DELETE' }));
}

// ---------------------------------------------------------------- Get Matched

/** Sends (or replaces) the shortlist: ticked talents, each with an optional note and an availability tick. */
export async function sendShortlistAction(f: FormData) {
  const requestId = id(f);
  const picked = f.getAll('pick').map(String).filter((v) => /^\d{1,15}$/.test(v));
  const items = picked.map((t) => ({
    talentId: Number(t),
    note: str(f, `note_${t}`) || null,
    availabilityConfirmed: f.get(`avail_${t}`) === 'on',
  }));
  await finish(`/admin/matches/${requestId}`, 'Shortlist sent to the customer', () =>
    api(`/api/admin/matches/${requestId}/shortlist`, { method: 'PUT', body: { items } }),
  );
}

export async function closeMatchAction(f: FormData) {
  const requestId = id(f);
  await finish(`/admin/matches/${requestId}`, 'Request closed', () =>
    api(`/api/admin/matches/${requestId}/close`, { method: 'POST', body: { reason: str(f, 'reason') } }),
  );
}

// ---------------------------------------------------------------- Open gigs board (admin)

/** "2027-01-14T18:00" from a datetime-local input, read as India time. */
const istLocalToIso = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw new ApiError(400, 'bad_time', 'Choose the apply-by date and time');
  return new Date(`${v}:00+05:30`).toISOString();
};

export async function createGigAction(f: FormData) {
  const money = (key: string) => {
    const v = str(f, key);
    if (!v) return null;
    const p = rupeesToPaise(v);
    if (p === null) throw new ApiError(400, 'bad_budget', 'Enter amounts in rupees, like 50000');
    return p;
  };
  const num = (key: string) => (str(f, key) ? Number(str(f, key)) : null);
  const matchId = str(f, 'matchRequestId');
  await finish(
    `/admin/gigs/new${matchId ? `?match=${encodeURIComponent(matchId)}` : ''}`,
    f.get('publish') === 'on' ? 'Gig posted to matching talent' : 'Gig saved as a draft',
    () =>
      api<{ id: number }>('/api/admin/gigs', {
        method: 'POST',
        body: {
          title: str(f, 'title'),
          categories: f.getAll('categories').map(String).filter((c) => (TALENT_CATEGORIES as readonly string[]).includes(c)),
          eventType: str(f, 'eventType'),
          eventDate: str(f, 'eventDate'),
          eventTime: str(f, 'eventTime') || null,
          durationMinutes: num('durationMinutes'),
          city: str(f, 'city') || 'Pune',
          area: str(f, 'area') || null,
          guests: num('guests'),
          involvesMinors: f.get('involvesMinors') === 'on',
          budgetMinPaise: money('budgetMin'),
          budgetMaxPaise: money('budgetMax'),
          requirements: str(f, 'requirements') || null,
          applyBy: istLocalToIso(str(f, 'applyBy')),
          publish: f.get('publish') === 'on',
          matchRequestId: /^\d{1,15}$/.test(matchId) ? Number(matchId) : null,
        },
      }),
    (gig) => `/admin/gigs/${gig.id}`,
  );
}

const GIG_MESSAGES = { open: 'Gig is open for applications', close: 'Applications closed', cancel: 'Gig cancelled' } as const;

export async function gigStatusAction(f: FormData) {
  const gigId = id(f);
  const action = str(f, 'action') as keyof typeof GIG_MESSAGES;
  if (!(action in GIG_MESSAGES)) throw new ApiError(400, 'bad_action', 'Unknown action');
  await finish(`/admin/gigs/${gigId}`, GIG_MESSAGES[action], () => api(`/api/admin/gigs/${gigId}/${action}`, { method: 'POST' }));
}

export async function selectGigAction(f: FormData) {
  const gigId = id(f);
  const items = f.getAll('pick').map(String).filter((v) => /^\d{1,15}$/.test(v)).map((a) => ({
    applicationId: Number(a),
    note: str(f, `note_${a}`) || null,
  }));
  await finish(`/admin/gigs/${gigId}`, 'Selected talent sent to the customer', () =>
    api(`/api/admin/gigs/${gigId}/select`, { method: 'POST', body: { items } }),
  );
}

// ---------------------------------------------------------------- Showcase switch

export async function toggleShowcaseAction(f: FormData) {
  const talentId = id(f);
  const mediaId = id(f, 'mediaId');
  const show = str(f, 'show') === 'true';
  await finish(`/admin/talent/${talentId}#portfolio`, show ? 'Video is back in the Showcase feed' : 'Video kept out of the Showcase feed', () =>
    api(`/api/admin/talent-media/${mediaId}/showcase`, { method: 'PUT', body: { show } }),
  );
}

// ---------------------------------------------------------------- Safety team

export async function incidentAction(f: FormData) {
  const incidentId = id(f);
  const action = str(f, 'action');
  const note = str(f, 'note');
  const messages: Record<string, string> = {
    note: 'Note added',
    investigate: 'Investigation started: the accused is suspended',
    resolve: 'Incident resolved',
  };
  if (!(action in messages)) throw new ApiError(400, 'bad_action', 'Unknown action');
  const body =
    action === 'resolve'
      ? { outcome: str(f, 'outcome'), note, policeReferred: f.get('policeReferred') === 'on' }
      : { note };
  await finish(`/admin/safety/${incidentId}`, messages[action], () => api(`/api/admin/incidents/${incidentId}/${action}`, { method: 'POST', body }));
}

// ---------------------------------------------------------------- talent safety basics (admin)

export async function adminEmergencyContactsAction(f: FormData) {
  const talentId = id(f);
  const contacts: { name: string; relation: string; phone: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const name = str(f, `name_${i}`);
    const relation = str(f, `relation_${i}`);
    const phone = str(f, `phone_${i}`);
    if (name || relation || phone) contacts.push({ name, relation, phone });
  }
  await finish(`/admin/talent/${talentId}#safety`, 'Emergency contacts saved', () =>
    api(`/api/admin/talent/${talentId}/emergency-contacts`, { method: 'PUT', body: { contacts } }),
  );
}

export async function policeAction(f: FormData) {
  const talentId = id(f);
  const remove = str(f, 'remove') === '1';
  await finish(`/admin/talent/${talentId}#safety`, remove ? 'Police verification removed' : 'Marked as police verified', () =>
    api(`/api/admin/talent/${talentId}/police`, {
      method: remove ? 'DELETE' : 'PUT',
      body: remove ? { note: str(f, 'note') } : { verifiedUntil: str(f, 'verifiedUntil'), note: str(f, 'note') },
    }),
  );
}

// ---------------------------------------------------------------- customer care chat

/** Called by the chat window (no page reload). */
export async function adminSupportReplyAction(conversationId: number, message: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) return { ok: false, message: 'Please reload the page.' };
  try {
    await api(`/api/admin/support/${conversationId}/messages`, { method: 'POST', body: { message } });
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

export async function adminSupportAction(f: FormData) {
  const chatId = id(f);
  const picked = str(f, 'action');
  const action = picked === 'close' || picked === 'reopen' ? picked : 'assign';
  const done = { close: 'Chat closed', reopen: 'Chat reopened', assign: 'Chat assigned to you' }[action];
  await finish(`/admin/support/${chatId}`, done, () =>
    api(`/api/admin/support/${chatId}/${action}`, { method: 'POST' }),
  );
}

// ---------------------------------------------------------------- studio photos

export async function orderStudioPhotosAction(f: FormData) {
  const spaceId = id(f);
  const ids = str(f, 'ids').split(',').map(Number);
  await finish(`/admin/studios/${spaceId}#photos`, 'Photo order saved', async () => {
    if (!ids.every((n) => Number.isSafeInteger(n) && n > 0)) throw new ApiError(400, 'bad_id', 'Please reload the page.');
    return api(`/api/admin/spaces/${spaceId}/photos/order`, { method: 'PUT', body: { ids } });
  });
}

export async function deleteStudioPhotoAction(f: FormData) {
  const spaceId = id(f);
  const photoId = id(f, 'photoId');
  await finish(`/admin/studios/${spaceId}#photos`, 'Photo deleted', () =>
    api(`/api/admin/spaces/${spaceId}/photos/${photoId}`, { method: 'DELETE' }),
  );
}

// ---------------------------------------------------------------- bookings and refunds

export async function adminCancelBookingAction(f: FormData) {
  const bookingId = str(f, 'bookingId');
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) redirect('/admin/bookings');
  await finish(`/admin/bookings/${bookingId}`, 'Booking cancelled. The refund is sent within 5 minutes.', async () => {
    const amount = str(f, 'refund');
    let refundPaise: number | undefined;
    if (amount) {
      const p = rupeesToPaise(amount);
      if (p === null) throw new ApiError(400, 'bad_amount', 'Enter the refund in rupees, like 300 or 299.50, or leave it empty for the full refund');
      refundPaise = p;
    }
    return api(`/api/admin/bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: { reason: str(f, 'reason'), feeChargedTo: str(f, 'feeChargedTo') === 'owner' ? 'owner' : 'customer', ...(refundPaise === undefined ? {} : { refundPaise }) },
    });
  });
}

// ---------------------------------------------------------------- payouts and reviews

export async function calculatePayoutsAction(f: FormData) {
  const week = str(f, 'week');
  await finish(`/admin/payouts?week=${encodeURIComponent(week)}`, 'Payouts calculated for the week', () =>
    api('/api/admin/payouts/calculate', { method: 'POST', body: { week } }),
  );
}

export async function markPayoutPaidAction(f: FormData) {
  const payoutId = id(f);
  const week = str(f, 'week');
  await finish(`/admin/payouts?week=${encodeURIComponent(week)}`, 'Marked as paid', () =>
    api(`/api/admin/payouts/${payoutId}/paid`, { method: 'POST', body: { reference: str(f, 'reference') } }),
  );
}

export async function reviewVisibilityAction(f: FormData) {
  const reviewId = id(f);
  const hide = str(f, 'action') === 'hide';
  const back = str(f, 'back').startsWith('/admin/reviews') ? str(f, 'back') : '/admin/reviews';
  await finish(back, hide ? 'Review hidden' : 'Review shown again', () =>
    api(`/api/admin/reviews/${reviewId}/${hide ? 'hide' : 'unhide'}`, { method: 'POST', body: hide ? { reason: str(f, 'reason') } : undefined }),
  );
}

/** "Message owner": our team starts a chat with a user; it opens in Admin → Support chats. */
export async function adminStartChatAction(f: FormData) {
  const userId = id(f, 'userId');
  const back = `/admin/support/new?userId=${userId}&name=${encodeURIComponent(str(f, 'name').slice(0, 120))}`;
  await finish(back, 'Message sent. The owner sees it in Help & support and gets a notification.', () =>
    api<{ id: number }>('/api/admin/support/start', { method: 'POST', body: { userId, topic: str(f, 'topic'), message: str(f, 'message') } }),
    (r) => `/admin/support/${r.id}`,
  );
}

/** Customer prices by slot (price_<slot> in rupees; empty = use the base price / no package). */
export async function saveCustomerPricesAction(f: FormData) {
  const spaceId = id(f);
  const prices = PRICE_SLOTS.flatMap((slot) => {
    const raw = str(f, `price_${slot}`);
    if (!raw) return [];
    const paise = rupeesToPaise(raw);
    if (paise === null) throw new ApiError(400, 'bad_price', `Check the ${slot.replace('_', ' ')} price`);
    return [{ slot, pricePaise: paise }];
  });
  const depositRaw = str(f, 'deposit');
  const deposit = depositRaw === '' ? null : rupeesToPaise(depositRaw);
  if (depositRaw !== '' && deposit === null) throw new ApiError(400, 'bad_deposit', 'Enter the deposit in rupees, like 1000 (or 0)');
  await finish(`/admin/studios/${spaceId}#prices`, 'Customer prices saved', () =>
    api(`/api/admin/spaces/${spaceId}/prices`, { method: 'PUT', body: { prices, ...(deposit !== null ? { depositPaise: deposit } : {}) } }),
  );
}

/** Owner asked to close a space: approve (closes now or after the last booking) or decline with a reason. */
export async function spaceClosureAction(f: FormData) {
  const spaceId = id(f);
  const decline = str(f, 'decision') === 'decline';
  await finish(`/admin/studios/${spaceId}#closing`, decline ? 'Closure declined; the space is back as it was' : 'Closure approved', () =>
    api(`/api/admin/spaces/${spaceId}/close/${decline ? 'decline' : 'approve'}`, { method: 'POST', body: decline ? { reason: str(f, 'reason') } : {} }),
  );
}

/** Decide a customer's "space not ready" report: uphold, partly uphold (refund in rupees) or reject. */
export async function decideDisputeAction(f: FormData) {
  const disputeId = id(f);
  const decision = str(f, 'decision');
  const refund = decision === 'partial' ? rupeesToPaise(str(f, 'refund')) : undefined;
  if (decision === 'partial' && !refund) {
    redirect(`/admin/disputes/${disputeId}?error=${encodeURIComponent('Enter the partial refund in rupees, like 200')}`);
  }
  await finish(`/admin/disputes/${disputeId}`, 'Decision saved; the customer and the owner have been told', () =>
    api(`/api/admin/disputes/${disputeId}/decide`, {
      method: 'POST',
      body: { decision, note: str(f, 'note'), ...(refund ? { refundPaise: refund } : {}) },
    }),
  );
}

/** Verify the owner & property, or send the documents back with reasons. */
export async function decidePropertyAction(f: FormData) {
  const spaceId = id(f, 'spaceId');
  const verify = str(f, 'decision') === 'verify';
  const note = str(f, 'note');
  await finish(`/admin/properties/${spaceId}`, verify ? 'Done: verified (and sent for final approval if it was with the BG team)' : 'Sent back to the owner', () =>
    api(`/api/admin/properties/${spaceId}/decide`, {
      method: 'POST',
      body: verify
        ? { decision: 'verify', ...(note ? { note } : {}) }
        : { decision: 'send_back', reasons: f.getAll('reasons').map(String), spaceReasons: f.getAll('spaceReasons').map(String), ...(note ? { note } : {}) },
    }),
  );
}

// ---------------------------------------------------------------- damage claims

export async function forwardDamageAction(f: FormData) {
  const claimId = id(f);
  await finish(`/admin/damage/${claimId}`, 'Forwarded to the customer', () =>
    api(`/api/admin/damage/${claimId}/forward`, { method: 'POST', body: { message: str(f, 'message'), sharedFileIds: f.getAll('share').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0) } }),
  );
}

export async function rejectDamageAction(f: FormData) {
  const claimId = id(f);
  await finish(`/admin/damage/${claimId}`, 'Claim rejected; the owner has been told', () =>
    api(`/api/admin/damage/${claimId}/reject`, { method: 'POST', body: { note: str(f, 'note') } }),
  );
}

export async function decideDamageAction(f: FormData) {
  const claimId = id(f);
  const liable = str(f, 'liable') === 'yes';
  const amount = liable ? rupeesToPaise(str(f, 'amount')) : null;
  if (liable && !amount) redirect(`/admin/damage/${claimId}?error=${encodeURIComponent('Enter the amount in rupees')}`);
  await finish(`/admin/damage/${claimId}`, 'Decision saved; both sides have been told', () =>
    api(`/api/admin/damage/${claimId}/decide`, { method: 'POST', body: { liable, note: str(f, 'note'), ...(liable ? { amountPaise: amount } : {}) } }),
  );
}
