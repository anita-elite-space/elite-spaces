'use server';
// Admin console form actions. Each one calls the API (which checks the admin's permission on
// every request) and then returns to the page with ?ok=... or ?error=... for the message.
import { redirect } from 'next/navigation';
import { ADMIN_PERMISSIONS, type AdminPermission, type AdminSpace } from '@elite/shared';
import { api, ApiError } from './api';
import { rupeesToPaise } from './format';

const str = (f: FormData, key: string) => String(f.get(key) ?? '').trim();

function id(f: FormData, key = 'id'): number {
  const n = Number(str(f, key));
  if (!Number.isSafeInteger(n) || n <= 0) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
  return n;
}

const withMessage = (path: string, key: 'ok' | 'error', message: string) =>
  `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(message)}`;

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

function studioDetails(f: FormData) {
  const price = rupeesToPaise(str(f, 'price'));
  if (price === null) throw new ApiError(400, 'bad_price', 'Enter the price in rupees, like 600 or 650.50');
  const coord = (key: string) => {
    const v = str(f, key);
    if (!v) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new ApiError(400, 'bad_coord', 'Latitude and longitude must be numbers, like 18.5590');
    return n;
  };
  return {
    name: str(f, 'name'),
    description: str(f, 'description') || null,
    spaceType: str(f, 'spaceType'),
    locality: str(f, 'locality'),
    address: str(f, 'address'),
    lat: coord('lat'),
    lng: coord('lng'),
    pricePerHourPaise: price,
    minBookingMinutes: Number(str(f, 'minBookingMinutes')),
    bufferMinutes: Number(str(f, 'bufferMinutes')),
    instantBook: f.get('instantBook') === 'on',
    cancellationPolicy: str(f, 'cancellationPolicy'),
  };
}

export async function createStudioAction(f: FormData) {
  await finish(
    '/admin/studios/new',
    'Studio created as a draft. Now add opening hours and photos, then publish.',
    async () => api<AdminSpace>('/api/admin/spaces', { method: 'POST', body: { ...studioDetails(f), ownerId: id(f, 'ownerId') } }),
    (space) => `/admin/studios/${space.id}`,
  );
}

export async function updateStudioAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}`, 'Details saved', () =>
    api(`/api/admin/spaces/${spaceId}`, { method: 'PATCH', body: studioDetails(f) }),
  );
}

export async function saveHoursAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}`, 'Opening hours saved', async () => {
    const hours = [];
    for (let weekday = 0; weekday < 7; weekday++) {
      const open = str(f, `open_${weekday}`);
      const close = str(f, `close_${weekday}`);
      if (!open && !close) continue; // closed that day
      if (!open || !close) throw new ApiError(400, 'bad_hours', 'Choose both an opening and a closing time, or leave both on Closed');
      hours.push({ weekday, open, close });
    }
    return api(`/api/admin/spaces/${spaceId}/hours`, { method: 'PUT', body: { hours } });
  });
}

const lines = (f: FormData, key: string) =>
  str(f, key)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

export async function savePhotosAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}`, 'Photos saved', () =>
    api(`/api/admin/spaces/${spaceId}/photos`, { method: 'PUT', body: { photos: lines(f, 'photos').map((url) => ({ url })) } }),
  );
}

export async function saveEquipmentAction(f: FormData) {
  const spaceId = id(f);
  // One item per line: "Speaker x 2" or just "Mirror wall".
  const equipment = lines(f, 'equipment').map((line) => {
    const m = /^(.*?)\s*[x×]\s*(\d{1,3})$/i.exec(line);
    return m ? { name: m[1], quantity: Number(m[2]) } : { name: line, quantity: 1 };
  });
  await finish(`/admin/studios/${spaceId}`, 'Equipment saved', () =>
    api(`/api/admin/spaces/${spaceId}/equipment`, { method: 'PUT', body: { equipment } }),
  );
}

export async function saveRulesAction(f: FormData) {
  const spaceId = id(f);
  await finish(`/admin/studios/${spaceId}`, 'House rules saved', () =>
    api(`/api/admin/spaces/${spaceId}/rules`, { method: 'PUT', body: { rules: lines(f, 'rules') } }),
  );
}

const STATUS_ACTIONS = {
  publish: 'Studio published. It is now live in search.',
  verify: 'Studio approved. It is now live in search.',
  reject: 'Studio sent back to the owner as a draft',
  suspend: 'Studio suspended. It is hidden from search.',
  unsuspend: 'Studio is live again',
} as const;

export async function studioStatusAction(f: FormData) {
  const spaceId = id(f);
  const action = str(f, 'action') as keyof typeof STATUS_ACTIONS;
  if (!(action in STATUS_ACTIONS)) throw new ApiError(400, 'bad_action', 'Unknown action');
  const back = str(f, 'from') === 'review' ? '/admin/review' : `/admin/studios/${spaceId}`;
  const needsReason = action === 'reject' || action === 'suspend';
  await finish(back, STATUS_ACTIONS[action], () =>
    api(`/api/admin/spaces/${spaceId}/${action}`, { method: 'POST', body: needsReason ? { reason: str(f, 'reason') } : {} }),
  );
}

// ---------------------------------------------------------------- areas

export async function createAreaAction(f: FormData) {
  await finish('/admin/areas', 'Area added', () =>
    api('/api/admin/localities', { method: 'POST', body: { name: str(f, 'name'), sortOrder: Number(str(f, 'sortOrder') || 0) } }),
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

export async function createAdminAction(f: FormData) {
  await finish('/admin/admins', 'Admin added. They can sign in with this phone number.', () =>
    api('/api/admin/admins', {
      method: 'POST',
      body: { phone: str(f, 'phone'), ...(str(f, 'name') ? { name: str(f, 'name') } : {}), permissions: chosenPermissions(f) },
    }),
  );
}

export async function setPermissionsAction(f: FormData) {
  const userId = id(f);
  await finish('/admin/admins', 'Permissions saved', () =>
    api(`/api/admin/admins/${userId}/permissions`, { method: 'PUT', body: { permissions: chosenPermissions(f) } }),
  );
}

export async function removeAdminAction(f: FormData) {
  const userId = id(f);
  await finish('/admin/admins', 'Admin access removed', () => api(`/api/admin/admins/${userId}`, { method: 'DELETE' }));
}
