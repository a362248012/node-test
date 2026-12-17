import type {
  ApprovalStatus,
  AuditResult,
  DataScope,
  DefectSeverity,
  DefectStatus,
  PlanStatus,
  Priority,
  ProjectRole,
  ProjectStatus,
  ReleaseKind,
  ReleaseStatus,
  RequirementStatus,
  RiskLevel,
  TaskStatus,
  TestCaseStatus,
  TestResult,
} from './types';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planning: '筹备中',
  in_progress: '进行中',
  paused: '已暂停',
  completed: '已完成',
};

export const REQUIREMENT_STATUS_LABELS: Record<RequirementStatus, string> = {
  draft: '草稿',
  submitted: '待评审',
  approved: '已批准',
  in_progress: '开发中',
  testing: '测试中',
  released: '已投产',
  closed: '已关闭',
  rejected: '已驳回',
  cancelled: '已作废',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  P0: 'P0 紧急',
  P1: 'P1 高',
  P2: 'P2 中',
  P3: 'P3 低',
};

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  planned: '未开始',
  active: '进行中',
  completed: '已完成',
  cancelled: '已取消',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: '待处理',
  in_progress: '进行中',
  blocked: '已阻塞',
  done: '已完成',
  closed: '已关闭',
};

export const DEFECT_STATUS_LABELS: Record<DefectStatus, string> = {
  open: '待处理',
  in_progress: '处理中',
  resolved: '已解决',
  verified: '已验证',
  closed: '已关闭',
  reopened: '重新打开',
};

export const DEFECT_SEVERITY_LABELS: Record<DefectSeverity, string> = {
  fatal: '致命',
  serious: '严重',
  normal: '一般',
  minor: '轻微',
};

export const TEST_RESULT_LABELS: Record<TestResult, string> = {
  passed: '通过',
  failed: '失败',
  blocked: '阻塞',
};

export const TEST_CASE_STATUS_LABELS: Record<TestCaseStatus, string> = {
  active: '启用',
  archived: '已归档',
};

export const RELEASE_KIND_LABELS: Record<ReleaseKind, string> = {
  release: '投产单',
  change: '变更单',
};

export const RELEASE_STATUS_LABELS: Record<ReleaseStatus, string> = {
  draft: '草稿',
  pending_approval: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  implemented: '已实施',
  cancelled: '已取消',
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  low: '低风险',
  medium: '中风险',
  high: '高风险',
};

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  cancelled: '已撤回',
};

export const AUDIT_RESULT_LABELS: Record<AuditResult, string> = {
  success: '成功',
  denied: '已拒绝',
  failure: '失败',
};

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  project_manager: '项目经理',
  product: '产品',
  developer: '研发',
  tester: '测试',
  release: '投产/变更',
  viewer: '访客',
};

export const DATA_SCOPE_LABELS: Record<DataScope, string> = {
  project: '项目',
  project_set: '项目集',
  org: '组织',
};

export const ROLE_NAME_LABELS: Record<string, string> = {
  product_manager: '产品经理',
  pmo: '项目经理/PMO',
  developer: '研发人员',
  tester: '测试人员',
  release_manager: '投产/变更负责人',
  sys_admin: '系统管理员',
  sec_admin: '安全管理员',
  audit_admin: '审计管理员',
  viewer: '只读访客',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'auth.login': '登录',
  'auth.logout': '退出',
  'auth.switch': '身份切换',
  'auth.denied': '拒绝访问',
  'requirement.create': '需求创建',
  'requirement.update': '需求修改',
  'requirement.transition': '需求流转',
  'plan.create': '计划创建',
  'plan.update': '计划修改',
  'plan.transition': '计划流转',
  'task.create': '任务创建',
  'task.update': '任务修改',
  'task.assign': '任务指派',
  'task.transition': '任务流转',
  'defect.create': '缺陷创建',
  'defect.update': '缺陷修改',
  'defect.transition': '缺陷流转',
  'testcase.create': '测试用例创建',
  'testcase.update': '测试用例修改',
  'testexecution.create': '测试执行记录',
  'release.create': '投产/变更创建',
  'release.update': '投产/变更修改',
  'release.submit': '投产/变更提交',
  'release.withdraw': '投产/变更撤回',
  'release.resubmit': '投产/变更重新提交',
  'release.cancel': '投产/变更取消',
  'release.implement': '投产/变更实施',
  'approval.approve': '审批通过',
  'approval.reject': '审批驳回',
  'audit.export': '审计导出',
  'sensitive.reveal': '敏感信息查看',
  'sensitive.copy': '敏感信息复制',
  'admin.user.create': '用户创建',
  'admin.user.update': '用户修改',
  'admin.user.disable': '用户停用',
  'admin.role.update': '角色权限变更',
  'admin.role.members': '管理角色成员变更',
  'admin.sod.update': '职责分离规则变更',
  'admin.org.create': '组织创建',
  'admin.org.update': '组织修改',
  'admin.project.update': '项目基础配置修改',
  'project.member.add': '项目成员新增',
  'project.member.remove': '项目成员移除',
  'project.update': '项目修改',
  'demo.reset': '重置演示数据',
};

export function labelOf<T extends string>(map: Record<T, string>, value: T | string | undefined | null): string {
  if (!value) return '—';
  return (map as Record<string, string>)[value] ?? String(value);
}

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function requirementStatusLabel(status: RequirementStatus): string {
  return REQUIREMENT_STATUS_LABELS[status];
}

export function projectStatusTone(status: ProjectStatus): Tone {
  return status === 'in_progress'
    ? 'info'
    : status === 'completed'
      ? 'success'
      : status === 'paused'
        ? 'warning'
        : 'neutral';
}

export function requirementStatusTone(status: RequirementStatus): Tone {
  if (status === 'closed' || status === 'released') return 'success';
  if (status === 'cancelled' || status === 'rejected') return 'danger';
  if (status === 'submitted' || status === 'testing') return 'warning';
  if (status === 'in_progress' || status === 'approved') return 'info';
  return 'neutral';
}

export function planStatusTone(status: PlanStatus): Tone {
  if (status === 'completed') return 'success';
  if (status === 'cancelled') return 'danger';
  if (status === 'active') return 'info';
  return 'neutral';
}

export function taskStatusTone(status: TaskStatus): Tone {
  if (status === 'done' || status === 'closed') return 'success';
  if (status === 'blocked') return 'danger';
  if (status === 'in_progress') return 'info';
  return 'neutral';
}

export function defectStatusTone(status: DefectStatus): Tone {
  if (status === 'closed' || status === 'verified') return 'success';
  if (status === 'reopened') return 'danger';
  if (status === 'resolved') return 'info';
  if (status === 'in_progress') return 'warning';
  return 'neutral';
}

export function severityTone(severity: DefectSeverity): Tone {
  if (severity === 'fatal') return 'danger';
  if (severity === 'serious') return 'warning';
  if (severity === 'normal') return 'info';
  return 'neutral';
}

export function priorityTone(priority: Priority): Tone {
  if (priority === 'P0') return 'danger';
  if (priority === 'P1') return 'warning';
  if (priority === 'P2') return 'info';
  return 'neutral';
}

export function releaseStatusTone(status: ReleaseStatus): Tone {
  if (status === 'approved' || status === 'implemented') return 'success';
  if (status === 'rejected' || status === 'cancelled') return 'danger';
  if (status === 'pending_approval') return 'warning';
  return 'neutral';
}

export function riskTone(risk: RiskLevel): Tone {
  if (risk === 'high') return 'danger';
  if (risk === 'medium') return 'warning';
  return 'info';
}

export function approvalStatusTone(status: ApprovalStatus): Tone {
  if (status === 'approved') return 'success';
  if (status === 'rejected') return 'danger';
  if (status === 'pending') return 'warning';
  return 'neutral';
}

export function testResultTone(result: TestResult): Tone {
  if (result === 'passed') return 'success';
  if (result === 'failed') return 'danger';
  return 'warning';
}

export function auditResultTone(result: AuditResult): Tone {
  if (result === 'success') return 'success';
  if (result === 'denied') return 'warning';
  return 'danger';
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(value: string | undefined | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDateTime(value: string | undefined | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${formatDate(value)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDateTimeSeconds(value: string | undefined | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${formatDateTime(value)}:${pad(date.getSeconds())}`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '无数据';
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
}

export function formatHours(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '无数据';
  return `${(Math.round(value * 10) / 10).toFixed(1)} 小时`;
}

export function emptyDash(value: string | undefined | null): string {
  return value && value.trim() ? value : '—';
}
