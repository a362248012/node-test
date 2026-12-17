import type { SodRule } from './types';

export const SOD_RULE_DEFS: SodRule[] = [
  {
    id: 'SOD-01',
    name: '申请人与审批人分离',
    description: '同一单据的申请人与审批人必须为不同人员，指派人等于申请人时提交与审批均被拒绝。',
    enabled: true,
    configurable: false,
    lockedReason: '基线锁定规则，不可关闭',
  },
  {
    id: 'SOD-02',
    name: '仅被指派审批人可审批',
    description: '只有被指派的审批人且具备审批处理权限时才能审批；审批中心仅显示被指派的待办。',
    enabled: true,
    configurable: false,
    lockedReason: '基线锁定规则，不可关闭',
  },
  {
    id: 'SOD-03',
    name: '审计管理员不参与业务',
    description: '审计管理员不参与业务审批或业务写入，也不查看业务数据。',
    enabled: true,
    configurable: false,
    lockedReason: '三员分立基线，不可关闭',
  },
  {
    id: 'SOD-04',
    name: '三员管理域隔离',
    description: '系统管理员不查看/编辑审计与安全策略；安全管理员不操作业务数据/审计；审计管理员不修改业务数据、权限配置或审计记录。',
    enabled: true,
    configurable: false,
    lockedReason: '三员分立基线，不可关闭',
  },
  {
    id: 'SOD-05',
    name: '禁止自我扩权',
    description: '任何管理员不得修改自己的账号角色/状态/权限归属，不得把自己加入其他管理角色，不得给管理角色添加业务/审计权限。',
    enabled: true,
    configurable: false,
    lockedReason: '三员分立基线，不可关闭',
  },
  {
    id: 'SOD-06',
    name: '审计记录不可修改删除',
    description: '审计记录不可修改或删除；除重置演示数据整体重建并留重置标记外无删除路径。',
    enabled: true,
    configurable: false,
    lockedReason: '审计证据完整性基线，不可关闭',
  },
  {
    id: 'SOD-07',
    name: '至少保留一名启用管理员',
    description: '至少保留一名启用的系统管理员、安全管理员与审计管理员；停用或变更导致某管理角色为 0 时拒绝。',
    enabled: true,
    configurable: false,
    lockedReason: '避免管理域失管，不可关闭',
  },
  {
    id: 'SOD-08',
    name: '研发与测试角色互斥',
    description: '同一用户不得同时拥有研发人员与测试人员角色。',
    enabled: true,
    configurable: true,
  },
];

export function sodRuleById(rules: SodRule[], id: string): SodRule | undefined {
  return rules.find((rule) => rule.id === id);
}

export function isSodEnabled(rules: SodRule[], id: string): boolean {
  return sodRuleById(rules, id)?.enabled ?? true;
}

export function hasMutuallyExclusiveRoles(roleCodes: string[], sod08Enabled: boolean): boolean {
  if (!sod08Enabled) return false;
  return roleCodes.includes('developer') && roleCodes.includes('tester');
}

export function findSelfEscalation(input: {
  actorId: string;
  targetUserId?: string;
  targetRoleCodes?: string[];
  adminDomainRoleOfTarget?: boolean;
  currentUserRoleCodes?: string[];
}): string | null {
  if (input.targetUserId === input.actorId) {
    return '不得修改自己的账号角色、状态或权限归属';
  }
  return null;
}

export function adminRolesIn(roleCodes: string[], adminRoleCodes: Set<string>): string[] {
  return roleCodes.filter((code) => adminRoleCodes.has(code));
}
