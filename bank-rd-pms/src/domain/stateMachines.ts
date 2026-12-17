import type { DefectStatus, PlanStatus, RequirementStatus, TaskStatus } from './types';

export interface TransitionDef<S extends string, A extends string = string> {
  action: A;
  label: string;
  to: S;
  confirm?: boolean;
  requiresNote?: boolean;
  danger?: boolean;
}

export type RequirementAction =
  | 'submit'
  | 'approve'
  | 'reject'
  | 'start'
  | 'submit_testing'
  | 'pass_testing'
  | 'fail_testing'
  | 'release'
  | 'close'
  | 'reopen_to_draft'
  | 'cancel';

export type PlanAction = 'start' | 'complete' | 'cancel';
export type TaskAction = 'start' | 'complete' | 'block' | 'unblock' | 'close' | 'reopen';
export type DefectAction = 'start' | 'resolve' | 'verify' | 'reopen' | 'close';
export type ReleaseAction = 'cancel' | 'implement';

export const REQUIREMENT_TRANSITIONS: Record<RequirementStatus, TransitionDef<RequirementStatus, RequirementAction>[]> = {
  draft: [
    { action: 'submit', label: '提交评审', to: 'submitted' },
    { action: 'cancel', label: '作废需求', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  submitted: [
    { action: 'approve', label: '批准', to: 'approved' },
    { action: 'reject', label: '驳回', to: 'rejected', confirm: true, requiresNote: true, danger: true },
    { action: 'cancel', label: '作废需求', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  approved: [
    { action: 'start', label: '开始开发', to: 'in_progress' },
    { action: 'cancel', label: '作废需求', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  in_progress: [
    { action: 'submit_testing', label: '提交测试', to: 'testing' },
    { action: 'cancel', label: '作废需求', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  testing: [
    { action: 'pass_testing', label: '测试通过并标记投产', to: 'released' },
    { action: 'fail_testing', label: '测试退回', to: 'in_progress', requiresNote: true },
    { action: 'cancel', label: '作废需求', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  released: [{ action: 'close', label: '关闭需求', to: 'closed', confirm: true }],
  rejected: [
    { action: 'reopen_to_draft', label: '退回草稿', to: 'draft' },
    { action: 'cancel', label: '作废需求', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  closed: [],
  cancelled: [],
};

export const PLAN_TRANSITIONS: Record<PlanStatus, TransitionDef<PlanStatus, PlanAction>[]> = {
  planned: [
    { action: 'start', label: '开始迭代', to: 'active' },
    { action: 'cancel', label: '取消计划', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  active: [
    { action: 'complete', label: '完成迭代', to: 'completed', confirm: true },
    { action: 'cancel', label: '取消计划', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  completed: [],
  cancelled: [],
};

export const TASK_TRANSITIONS: Record<TaskStatus, TransitionDef<TaskStatus, TaskAction>[]> = {
  todo: [{ action: 'start', label: '开始处理', to: 'in_progress' }],
  in_progress: [
    { action: 'complete', label: '完成任务', to: 'done' },
    { action: 'block', label: '标记阻塞', to: 'blocked', requiresNote: true },
  ],
  blocked: [{ action: 'unblock', label: '解除阻塞', to: 'in_progress' }],
  done: [
    { action: 'close', label: '关闭任务', to: 'closed', confirm: true },
    { action: 'reopen', label: '重新打开', to: 'in_progress' },
  ],
  closed: [],
};

export const DEFECT_TRANSITIONS: Record<DefectStatus, TransitionDef<DefectStatus, DefectAction>[]> = {
  open: [{ action: 'start', label: '开始处理', to: 'in_progress' }],
  in_progress: [{ action: 'resolve', label: '标记已解决', to: 'resolved', requiresNote: true }],
  resolved: [
    { action: 'verify', label: '验证通过', to: 'verified' },
    { action: 'reopen', label: '重新打开', to: 'reopened', confirm: true, requiresNote: true, danger: true },
  ],
  verified: [
    { action: 'close', label: '关闭缺陷', to: 'closed', confirm: true },
    { action: 'reopen', label: '重新打开', to: 'reopened', confirm: true, requiresNote: true, danger: true },
  ],
  closed: [
    { action: 'reopen', label: '重新打开', to: 'reopened', confirm: true, requiresNote: true, danger: true },
  ],
  reopened: [{ action: 'start', label: '开始处理', to: 'in_progress' }],
};

export const RELEASE_ACTIONS: Record<string, TransitionDef<string, ReleaseAction>[]> = {
  draft: [{ action: 'cancel', label: '取消申请', to: 'cancelled', confirm: true, requiresNote: true, danger: true }],
  pending_approval: [
    { action: 'cancel', label: '取消申请', to: 'cancelled', confirm: true, requiresNote: true, danger: true },
  ],
  rejected: [{ action: 'cancel', label: '取消申请', to: 'cancelled', confirm: true, requiresNote: true, danger: true }],
  approved: [{ action: 'implement', label: '确认已实施', to: 'implemented', confirm: true }],
  implemented: [],
  cancelled: [],
};

export function requirementActions(status: RequirementStatus) {
  return REQUIREMENT_TRANSITIONS[status] ?? [];
}
export function planActions(status: PlanStatus) {
  return PLAN_TRANSITIONS[status] ?? [];
}
export function taskActions(status: TaskStatus) {
  return TASK_TRANSITIONS[status] ?? [];
}
export function defectActions(status: DefectStatus) {
  return DEFECT_TRANSITIONS[status] ?? [];
}

export function findRequirementAction(status: RequirementStatus, action: string) {
  return REQUIREMENT_TRANSITIONS[status]?.find((t) => t.action === action);
}
export function findPlanAction(status: PlanStatus, action: string) {
  return PLAN_TRANSITIONS[status]?.find((t) => t.action === action);
}
export function findTaskAction(status: TaskStatus, action: string) {
  return TASK_TRANSITIONS[status]?.find((t) => t.action === action);
}
export function findDefectAction(status: DefectStatus, action: string) {
  return DEFECT_TRANSITIONS[status]?.find((t) => t.action === action);
}
