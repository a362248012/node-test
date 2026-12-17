export type PermissionCode =
  | 'workbench:view'
  | 'project:view'
  | 'project:manage'
  | 'projectset:view'
  | 'requirement:view'
  | 'requirement:create'
  | 'requirement:edit'
  | 'requirement:transition'
  | 'plan:view'
  | 'plan:manage'
  | 'task:view'
  | 'task:manage'
  | 'defect:view'
  | 'defect:manage'
  | 'test:view'
  | 'test:manage'
  | 'release:view'
  | 'release:create'
  | 'release:submit'
  | 'approval:view'
  | 'approval:act'
  | 'report:view'
  | 'audit:view'
  | 'audit:export'
  | 'admin:user'
  | 'admin:org'
  | 'admin:project'
  | 'admin:role'
  | 'admin:sod'
  | 'sensitive:view';

export interface PermissionSubject {
  roleCodes: string[];
  permissions: string[];
  dataScope: string;
  adminDomain?: 'system' | 'security' | 'audit';
  accessibleProjectIds?: string[];
  accessibleProjectSetIds?: string[];
}

export function hasPermission(subject: PermissionSubject | null | undefined, code: string): boolean {
  return !!subject && subject.permissions.includes(code);
}

export function hasAnyPermission(subject: PermissionSubject | null | undefined, codes: string[]): boolean {
  return !!subject && codes.some((code) => subject.permissions.includes(code));
}

export function canAccessProject(subject: PermissionSubject | null | undefined, projectId: string): boolean {
  if (!subject) return false;
  if (!subject.permissions.includes('project:view')) return false;
  return (subject.accessibleProjectIds ?? []).includes(projectId);
}

export function canAccessProjectSet(subject: PermissionSubject | null | undefined, projectSetId: string): boolean {
  if (!subject) return false;
  if (!subject.permissions.includes('projectset:view')) return false;
  return (subject.accessibleProjectSetIds ?? []).includes(projectSetId);
}

export const ADMIN_PERMISSION_CODES = [
  'admin:user',
  'admin:org',
  'admin:project',
  'admin:role',
  'admin:sod',
] as const;

export const ADMIN_SYSTEM_PERMISSIONS = ['admin:user', 'admin:org', 'admin:project'];
export const ADMIN_SECURITY_PERMISSIONS = ['admin:role', 'admin:sod'];
export const AUDIT_PERMISSIONS = ['audit:view', 'audit:export'];

export function hasAdminAccess(subject: PermissionSubject | null | undefined): boolean {
  return hasAnyPermission(subject, [...ADMIN_PERMISSION_CODES, ...AUDIT_PERMISSIONS]);
}

export function isAdminPermission(code: string): boolean {
  return (
    code.startsWith('admin:') ||
    code === 'audit:view' ||
    code === 'audit:export' ||
    code === 'sensitive:view'
  );
}

/**
 * 判断当前身份是否可在目标路径继续停留（身份切换后用于决定保留路由或回首页）。
 * 仅用于体验优化，真正的权限与数据范围校验在路由守卫与数据层。
 */
export function isPathAllowed(subject: PermissionSubject, pathname: string): boolean {
  const path = pathname.replace(/^#/, '');
  if (path === '/' || path === '/403' || path === '/404' || path === '/login') return true;
  if (path === '/workbench') return hasPermission(subject, 'workbench:view');
  if (path === '/projects') return hasPermission(subject, 'project:view');
  if (path.startsWith('/projects/')) {
    const projectId = path.split('/')[2] ?? '';
    return canAccessProject(subject, projectId);
  }
  if (path === '/project-sets') return hasPermission(subject, 'projectset:view');
  if (path.startsWith('/approvals')) return hasPermission(subject, 'approval:view');
  if (path.startsWith('/reports')) return hasPermission(subject, 'report:view');
  if (path === '/admin') return hasAdminAccess(subject);
  if (path.startsWith('/admin/system/users')) return hasPermission(subject, 'admin:user');
  if (path.startsWith('/admin/system/orgs')) return hasPermission(subject, 'admin:org');
  if (path.startsWith('/admin/system/projects')) return hasPermission(subject, 'admin:project');
  if (path.startsWith('/admin/security/roles')) return hasPermission(subject, 'admin:role');
  if (path.startsWith('/admin/security/sod')) return hasPermission(subject, 'admin:sod');
  if (path.startsWith('/admin/audit')) return hasPermission(subject, 'audit:view');
  return false;
}
