import { describe, expect, it } from 'vitest';
import {
  canAccessProject,
  hasAdminAccess,
  hasPermission,
  isPathAllowed,
  type PermissionSubject,
} from './permissions';
import {
  ADMIN_DOMAIN_BY_ROLE,
  ROLE_DEFINITIONS,
  adminDomainOf,
  defaultDataScope,
  homeFor,
  permissionName,
} from './roles';
import type { Role } from './types';

const roleByCode = new Map<string, Role>(ROLE_DEFINITIONS.map((role) => [role.code, role]));
const permsOf = (code: string) => roleByCode.get(code)?.permissionCodes ?? [];

function subject(roleCode: string, accessibleProjectIds: string[] = ['PRJ-001']): PermissionSubject {
  return {
    roleCodes: [roleCode],
    permissions: permsOf(roleCode),
    dataScope: defaultDataScope([roleCode]),
    adminDomain: adminDomainOf([roleCode]),
    accessibleProjectIds,
    accessibleProjectSetIds: ['PS-001'],
  };
}

describe('角色—权限矩阵与数据范围', () => {
  it('九类角色齐全，权限码均已在角色定义中登记', () => {
    expect(ROLE_DEFINITIONS.map((role) => role.code).sort()).toEqual(
      [
        'audit_admin',
        'developer',
        'pmo',
        'product_manager',
        'release_manager',
        'sec_admin',
        'sys_admin',
        'tester',
        'viewer',
      ].sort(),
    );
    for (const role of ROLE_DEFINITIONS) {
      expect(role.permissionCodes.length).toBeGreaterThan(0);
      for (const code of role.permissionCodes) {
        expect(permissionName(code)).not.toBe(code);
      }
    }
  });

  it('三员默认分离，不存在跨管理域或全权角色', () => {
    expect(permsOf('sys_admin')).toEqual(['admin:user', 'admin:org', 'admin:project', 'sensitive:view']);
    expect(permsOf('sec_admin')).toEqual(['admin:role', 'admin:sod']);
    expect(permsOf('audit_admin')).toEqual(['audit:view', 'audit:export']);

    for (const role of ROLE_DEFINITIONS) {
      const p = role.permissionCodes;
      const hasSystem = p.some((code) => code.startsWith('admin:') && ['admin:user', 'admin:org', 'admin:project'].includes(code));
      const hasSecurity = p.some((code) => ['admin:role', 'admin:sod'].includes(code));
      const hasAudit = p.some((code) => code.startsWith('audit:'));
      expect([hasSystem, hasSecurity, hasAudit].filter(Boolean).length).toBeLessThanOrEqual(1);
      if (role.domain !== 'business') {
        for (const business of ['workbench:view', 'project:view', 'requirement:view', 'task:view', 'approval:view']) {
          expect(p).not.toContain(business);
        }
      }
    }
    expect(hasAdminAccess(subject('sys_admin'))).toBe(true);
    expect(hasAdminAccess(subject('audit_admin'))).toBe(true);
    expect(hasAdminAccess(subject('pmo'))).toBe(false);
    expect(hasPermission(subject('sys_admin'), 'audit:view')).toBe(false);
    expect(hasPermission(subject('sec_admin'), 'audit:view')).toBe(false);
    expect(hasPermission(subject('audit_admin'), 'admin:user')).toBe(false);
  });

  it('业务角色权限符合默认矩阵', () => {
    expect(hasPermission(subject('product_manager'), 'requirement:create')).toBe(true);
    expect(hasPermission(subject('product_manager'), 'requirement:transition')).toBe(true);
    expect(hasPermission(subject('product_manager'), 'approval:act')).toBe(false);
    expect(hasPermission(subject('pmo'), 'project:manage')).toBe(true);
    expect(hasPermission(subject('pmo'), 'plan:manage')).toBe(true);
    expect(hasPermission(subject('pmo'), 'task:manage')).toBe(true);
    expect(hasPermission(subject('pmo'), 'approval:act')).toBe(true);
    expect(hasPermission(subject('pmo'), 'requirement:edit')).toBe(false);
    expect(hasPermission(subject('developer'), 'task:manage')).toBe(true);
    expect(hasPermission(subject('developer'), 'defect:manage')).toBe(true);
    expect(hasPermission(subject('developer'), 'test:manage')).toBe(false);
    expect(hasPermission(subject('developer'), 'approval:act')).toBe(false);
    expect(hasPermission(subject('tester'), 'test:manage')).toBe(true);
    expect(hasPermission(subject('tester'), 'defect:manage')).toBe(true);
    expect(hasPermission(subject('tester'), 'release:create')).toBe(false);
    expect(hasPermission(subject('release_manager'), 'approval:act')).toBe(true);
    expect(hasPermission(subject('release_manager'), 'release:submit')).toBe(true);
    for (const write of [
      'requirement:create',
      'requirement:edit',
      'plan:manage',
      'task:manage',
      'defect:manage',
      'test:manage',
      'release:create',
      'approval:act',
      'audit:export',
    ]) {
      expect(hasPermission(subject('viewer'), write)).toBe(false);
    }
    expect(hasPermission(subject('viewer'), 'requirement:view')).toBe(true);
  });

  it('数据范围、首页与管理员域映射正确', () => {
    expect(ADMIN_DOMAIN_BY_ROLE).toEqual({ sys_admin: 'system', sec_admin: 'security', audit_admin: 'audit' });
    expect(adminDomainOf(['sys_admin'])).toBe('system');
    expect(adminDomainOf(['pmo'])).toBeUndefined();
    expect(defaultDataScope(['pmo'])).toBe('project_set');
    expect(defaultDataScope(['sys_admin'])).toBe('org');
    expect(defaultDataScope(['developer'])).toBe('project');
    expect(homeFor(['sys_admin'])).toBe('/admin/system/users');
    expect(homeFor(['sec_admin'])).toBe('/admin/security/roles');
    expect(homeFor(['audit_admin'])).toBe('/admin/audit');
    expect(homeFor(['developer'])).toBe('/workbench');
  });
});

describe('项目访问与路由守卫判定', () => {
  it('项目访问需要 project:view 权限且项目在授权列表中', () => {
    expect(canAccessProject(subject('developer'), 'PRJ-001')).toBe(true);
    expect(canAccessProject(subject('developer', []), 'PRJ-001')).toBe(false);
    expect(canAccessProject(subject('sys_admin'), 'PRJ-001')).toBe(false);
    expect(canAccessProject(null, 'PRJ-001')).toBe(false);
  });

  it('身份切换后的路径可达性判定', () => {
    expect(isPathAllowed(subject('pmo'), '/projects/PRJ-001/tasks')).toBe(true);
    expect(isPathAllowed(subject('pmo'), '/projects/PRJ-002/tasks')).toBe(false);
    expect(isPathAllowed(subject('pmo'), '/admin/system/users')).toBe(false);
    expect(isPathAllowed(subject('sys_admin', []), '/admin/system/users')).toBe(true);
    expect(isPathAllowed(subject('sys_admin', []), '/projects')).toBe(false);
    expect(isPathAllowed(subject('audit_admin', []), '/admin/audit')).toBe(true);
    expect(isPathAllowed(subject('audit_admin', []), '/admin/security/roles')).toBe(false);
    expect(isPathAllowed(subject('viewer'), '/project-sets')).toBe(true);
  });
});
