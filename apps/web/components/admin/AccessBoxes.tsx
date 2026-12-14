// Tick boxes for Role management: one per admin screen, and one per role.
import { ADMIN_PERMISSIONS, type AdminPermission, type AdminRole } from '@elite/shared';
import { PERMISSION_LABELS } from '@/lib/admin';

export const screenTitles = (perms: string[]) => perms.map((p) => PERMISSION_LABELS[p as AdminPermission]?.title ?? p).join(', ');

export function ScreenBoxes({ selected, idPrefix, disabled = false }: { selected: string[]; idPrefix: string; disabled?: boolean }) {
  return (
    <div className="perm-grid">
      {ADMIN_PERMISSIONS.map((p) => (
        <label key={p} className="check" htmlFor={`${idPrefix}-${p}`}>
          <input id={`${idPrefix}-${p}`} type="checkbox" name="permissions" value={p} defaultChecked={selected.includes(p)} disabled={disabled} />
          <span>
            {PERMISSION_LABELS[p].title}
            <span className="faint perm-help">{PERMISSION_LABELS[p].help}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function RoleBoxes({ roles, selected, idPrefix }: { roles: AdminRole[]; selected: number[]; idPrefix: string }) {
  return (
    <div className="perm-grid">
      {roles.map((r) => (
        <label key={r.id} className="check" htmlFor={`${idPrefix}-role-${r.id}`}>
          <input id={`${idPrefix}-role-${r.id}`} type="checkbox" name="roleIds" value={r.id} defaultChecked={selected.includes(r.id)} />
          <span>
            {r.name}
            <span className="faint perm-help">{screenTitles(r.permissions)}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
