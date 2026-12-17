import type { PermissionCode } from './permissions';
import type { DataScope, Role, RoleDomain } from './types';

export interface PermissionMeta {
  code: PermissionCode;
  name: string;
  description: string;
  domain: RoleDomain | 'business' | 'audit';
}

export const PERMISSIONS: PermissionMeta[] = [
  { code: 'workbench:view', name: '工作台查看', description: '查看角色工作台与卡片', domain: 'business' },
  { code: 'project:view', name: '项目查看', description: '查看授权项目与概览', domain: 'business' },
  { code: 'project:manage', name: '项目管理', description: '维护项目信息与成员', domain: 'business' },
  { code: 'projectset:view', name: '项目集查看', description: '查看授权项目集汇总', domain: 'business' },
  { code: 'requirement:view', name: '需求查看', description: '查看需求列表与详情', domain: 'business' },
  { code: 'requirement:create', name: '需求创建', description: '新建需求', domain: 'business' },
  { code: 'requirement:edit', name: '需求编辑', description: '编辑需求内容与验收口径', domain: 'business' },
  { code: 'requirement:transition', name: '需求流转', description: '按状态机流转需求状态', domain: 'business' },
  { code: 'plan:view', name: '计划查看', description: '查看计划/迭代', domain: 'business' },
  { code: 'plan:manage', name: '计划管理', description: '新建、编辑、流转计划/迭代', domain: 'business' },
  { code: 'task:view', name: '任务查看', description: '查看任务列表与看板', domain: 'business' },
  { code: 'task:manage', name: '任务管理', description: '新建、编辑、指派、流转任务', domain: 'business' },
  { code: 'defect:view', name: '缺陷查看', description: '查看缺陷列表与详情', domain: 'business' },
  { code: 'defect:manage', name: '缺陷管理', description: '新建、编辑、流转缺陷', domain: 'business' },
  { code: 'test:view', name: '测试查看', description: '查看测试用例与执行记录', domain: 'business' },
  { code: 'test:manage', name: '测试管理', description: '维护测试用例与执行记录', domain: 'business' },
  { code: 'release:view', name: '投产/变更查看', description: '查看投产单与变更单', domain: 'business' },
  { code: 'release:create', name: '投产/变更创建', description: '新建投产单或变更单', domain: 'business' },
  { code: 'release:submit', name: '投产/变更提交', description: '提交、撤回、取消、实施投产/变更', domain: 'business' },
  { code: 'approval:view', name: '审批查看', description: '查看审批中心与详情', domain: 'business' },
  { code: 'approval:act', name: '审批处理', description: '处理被指派的审批任务', domain: 'business' },
  { code: 'report:view', name: '报表查看', description: '查看授权范围内报表', domain: 'business' },
  { code: 'audit:view', name: '审计证据查看', description: '检索与查看审计证据及导出记录', domain: 'audit' },
  { code: 'audit:export', name: '审计证据导出', description: '按筛选范围与原因导出 CSV', domain: 'audit' },
  { code: 'admin:user', name: '用户管理', description: '管理用户账号、状态与组织归属', domain: 'system' },
  { code: 'admin:org', name: '组织管理', description: '管理组织信息', domain: 'system' },
  { code: 'admin:project', name: '项目基础配置', description: '查看与维护项目基础配置', domain: 'system' },
  { code: 'admin:role', name: '角色权限管理', description: '配置业务角色权限与管理角色成员', domain: 'security' },
  { code: 'admin:sod', name: '职责分离规则管理', description: '配置可开关的职责分离规则', domain: 'security' },
  { code: 'sensitive:view', name: '敏感信息查看', description: '经确认后查看授权对象完整敏感字段', domain: 'business' },
];

const PERMISSION_NAME_MAP = new Map(PERMISSIONS.map((p) => [p.code, p.name]));

export function permissionName(code: string): string {
  return PERMISSION_NAME_MAP.get(code as PermissionCode) ?? code;
}

export function permissionNames(codes: string[]): string[] {
  return codes.map(permissionName);
}

export const ROLE_DEFINITIONS: Role[] = [
  {
    id: 'product_manager',
    code: 'product_manager',
    name: '产品经理',
    description: '维护需求、验收口径与需求追踪；不参与审批',
    permissionCodes: [
      'workbench:view',
      'project:view',
      'projectset:view',
      'requirement:view',
      'requirement:create',
      'requirement:edit',
      'requirement:transition',
      'plan:view',
      'task:view',
      'defect:view',
      'test:view',
      'release:view',
      'report:view',
    ],
    domain: 'business',
    builtIn: true,
    lockedPermissions: false,
  },
  {
    id: 'pmo',
    code: 'pmo',
    name: '项目经理/PMO',
    description: '维护项目、计划/迭代、任务、成员与投产协调；仅处理被指派审批',
    permissionCodes: [
      'workbench:view',
      'project:view',
      'project:manage',
      'projectset:view',
      'requirement:view',
      'plan:view',
      'plan:manage',
      'task:view',
      'task:manage',
      'defect:view',
      'test:view',
      'release:view',
      'release:create',
      'release:submit',
      'approval:view',
      'approval:act',
      'report:view',
      'sensitive:view',
    ],
    domain: 'business',
    builtIn: true,
    lockedPermissions: false,
  },
  {
    id: 'developer',
    code: 'developer',
    name: '研发人员',
    description: '处理任务、修复缺陷、提交变更申请',
    permissionCodes: [
      'workbench:view',
      'project:view',
      'projectset:view',
      'requirement:view',
      'plan:view',
      'task:view',
      'task:manage',
      'defect:view',
      'defect:manage',
      'test:view',
      'release:view',
      'release:create',
      'release:submit',
      'report:view',
    ],
    domain: 'business',
    builtIn: true,
    lockedPermissions: false,
  },
  {
    id: 'tester',
    code: 'tester',
    name: '测试人员',
    description: '编写用例、执行测试、跟踪缺陷',
    permissionCodes: [
      'workbench:view',
      'project:view',
      'projectset:view',
      'requirement:view',
      'plan:view',
      'task:view',
      'defect:view',
      'defect:manage',
      'test:view',
      'test:manage',
      'release:view',
      'report:view',
    ],
    domain: 'business',
    builtIn: true,
    lockedPermissions: false,
  },
  {
    id: 'release_manager',
    code: 'release_manager',
    name: '投产/变更负责人',
    description: '组织投产/变更并作为被指派审批人处理审批；不得审批本人申请',
    permissionCodes: [
      'workbench:view',
      'project:view',
      'projectset:view',
      'requirement:view',
      'plan:view',
      'task:view',
      'defect:view',
      'test:view',
      'release:view',
      'release:create',
      'release:submit',
      'approval:view',
      'approval:act',
      'report:view',
    ],
    domain: 'business',
    builtIn: true,
    lockedPermissions: false,
  },
  {
    id: 'sys_admin',
    code: 'sys_admin',
    name: '系统管理员',
    description: '管理用户、组织与项目基础配置；不查看审计与安全策略，不参与业务审批',
    permissionCodes: ['admin:user', 'admin:org', 'admin:project', 'sensitive:view'],
    domain: 'system',
    builtIn: true,
    lockedPermissions: true,
  },
  {
    id: 'sec_admin',
    code: 'sec_admin',
    name: '安全管理员',
    description: '配置业务角色权限、管理角色成员与职责分离规则；不操作业务数据与审计',
    permissionCodes: ['admin:role', 'admin:sod'],
    domain: 'security',
    builtIn: true,
    lockedPermissions: true,
  },
  {
    id: 'audit_admin',
    code: 'audit_admin',
    name: '审计管理员',
    description: '检索、核验并按权限导出审计证据；只读，不修改业务与配置',
    permissionCodes: ['audit:view', 'audit:export'],
    domain: 'audit',
    builtIn: true,
    lockedPermissions: true,
  },
  {
    id: 'viewer',
    code: 'viewer',
    name: '只读访客',
    description: '只读查看授权项目与报表，不展示可写入口',
    permissionCodes: [
      'workbench:view',
      'project:view',
      'projectset:view',
      'requirement:view',
      'plan:view',
      'task:view',
      'defect:view',
      'test:view',
      'release:view',
      'report:view',
    ],
    domain: 'business',
    builtIn: true,
    lockedPermissions: false,
  },
];

export const ROLE_ORDER = ROLE_DEFINITIONS.map((r) => r.code);

export const ADMIN_DOMAIN_BY_ROLE: Record<string, 'system' | 'security' | 'audit'> = {
  sys_admin: 'system',
  sec_admin: 'security',
  audit_admin: 'audit',
};

export const HOME_BY_ROLE: Record<string, string> = {
  sys_admin: '/admin/system/users',
  sec_admin: '/admin/security/roles',
  audit_admin: '/admin/audit',
};

export interface DemoIdentityMeta {
  summary: string;
  limitation: string;
}

export const DEMO_IDENTITY_META: Record<string, DemoIdentityMeta> = {
  'u-pm': {
    summary: '维护需求、验收口径；查看授权项目计划、任务、缺陷与投产信息',
    limitation: '不能审批；不能修改项目成员、计划、任务或缺陷；敏感联系方式默认脱敏',
  },
  'u-pmo': {
    summary: '管理项目、计划/迭代、任务与成员；提交投产/变更；处理被指派的审批',
    limitation: '不修改需求正文；不得审批本人提交的投产/变更；管理员域不可见',
  },
  'u-dev1': {
    summary: '处理任务、修复缺陷、创建并提交投产/变更',
    limitation: '不能审批；仅可只读查看需求、计划与测试；非成员项目（如 PRJ-002）不可访问',
  },
  'u-dev2': {
    summary: '处理任务、修复缺陷、创建并提交投产/变更',
    limitation: '不能审批；仅可只读查看需求、计划与测试',
  },
  'u-qa1': {
    summary: '维护测试用例、执行测试、创建与流转缺陷',
    limitation: '不能修改需求、计划、任务或投产申请；不能审批',
  },
  'u-rel1': {
    summary: '创建并提交投产/变更申请；作为被指派审批人时处理审批',
    limitation: '不得审批本人提交的申请；不修改需求、计划、任务或缺陷',
  },
  'u-rel2': {
    summary: '创建并提交投产/变更申请；作为被指派审批人时处理审批',
    limitation: '不得审批本人提交的申请；不修改需求、计划、任务或缺陷',
  },
  'u-sys': {
    summary: '管理用户账号、组织与项目基础配置；查看用户敏感联系方式（需确认并留痕）',
    limitation: '不可查看审计证据与安全策略；不可操作业务数据或审批；不可修改自身角色/状态',
  },
  'u-sec': {
    summary: '配置业务角色权限、管理角色成员与职责分离规则',
    limitation: '不可操作业务数据、不可查看审计证据；不可修改自身角色或权限；受最后管理员保护约束',
  },
  'u-audit1': {
    summary: '只读检索审计证据、查看详情与导出 CSV（确认 + 原因 + 留痕）',
    limitation: '不可修改或删除审计记录；不可操作业务数据、权限或审批；无敏感字段明文查看权限',
  },
  'u-audit2': {
    summary: '审计管理员备岗：只读检索审计证据与导出',
    limitation: '与主岗相同；用于验证最后一名管理员保护与备岗切换',
  },
  'u-viewer': {
    summary: '只读查看授权项目、需求、计划、任务、缺陷、测试、投产信息与报表',
    limitation: '不展示任何可写入口；仅可访问 PRJ-001；不能审批或导出',
  },
};

export function roleDomain(roleCodes: string[]): RoleDomain | null {
  for (const code of roleCodes) {
    const role = ROLE_DEFINITIONS.find((r) => r.code === code);
    if (role && role.domain !== 'business') return role.domain;
  }
  return null;
}

export function adminDomainOf(roleCodes: string[]): 'system' | 'security' | 'audit' | undefined {
  for (const code of roleCodes) {
    const domain = ADMIN_DOMAIN_BY_ROLE[code];
    if (domain) return domain;
  }
  return undefined;
}

export function defaultDataScope(roleCodes: string[]): DataScope {
  return roleCodes.some((code) => ADMIN_DOMAIN_BY_ROLE[code]) ? 'org' : roleCodes.includes('pmo') ? 'project_set' : 'project';
}

export function homeFor(roleCodes: string[]): string {
  for (const code of roleCodes) {
    const home = HOME_BY_ROLE[code];
    if (home) return home;
  }
  return '/workbench';
}
