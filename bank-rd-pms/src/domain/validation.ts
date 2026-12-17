import type {
  AuditQuery,
  DefectInput,
  ExportInput,
  OpinionInput,
  PlanInput,
  ReleaseInput,
  RequirementInput,
  TaskInput,
  TestCaseInput,
  UserUpdateInput,
} from '../data/contracts';
import type { Priority } from './types';

export interface ValidationResult {
  fieldErrors: Record<string, string>;
  formErrors?: string[];
}

export function ok(): ValidationResult {
  return { fieldErrors: {} };
}

export function hasErrors(result: ValidationResult): boolean {
  return Object.keys(result.fieldErrors).length > 0;
}

export function fail(fieldErrors: Record<string, string>, formErrors?: string[]): ValidationResult {
  return formErrors ? { fieldErrors, formErrors } : { fieldErrors };
}

const PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value || formatLocal(date) === value;
}

function formatLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function requireText(errors: Record<string, string>, field: string, value: string | undefined, label: string, max: number) {
  const text = (value ?? '').trim();
  if (!text) {
    errors[field] = `请填写${label}`;
    return;
  }
  if (text.length > max) {
    errors[field] = `${label}不能超过 ${max} 个字符`;
  }
}

function optionalText(errors: Record<string, string>, field: string, value: string | undefined, label: string, max: number) {
  const text = (value ?? '').trim();
  if (text.length > max) {
    errors[field] = `${label}不能超过 ${max} 个字符`;
  }
}

function requireDate(errors: Record<string, string>, field: string, value: string | undefined, label: string) {
  const text = (value ?? '').trim();
  if (!text) {
    errors[field] = `请填写${label}`;
    return;
  }
  if (!isValidDateString(text)) {
    errors[field] = `${label}格式应为 YYYY-MM-DD`;
  }
}

export function validateRequirementInput(input: RequirementInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'title', input.title, '需求标题', 100);
  requireText(errors, 'description', input.description, '需求描述', 2000);
  requireText(errors, 'acceptanceCriteria', input.acceptanceCriteria, '验收口径', 2000);
  if (!PRIORITIES.includes(input.priority)) errors.priority = '请选择有效的优先级';
  if (!input.ownerId?.trim()) errors.ownerId = '请选择需求负责人';
  return fail(errors);
}

export function validatePlanInput(input: PlanInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'name', input.name, '计划名称', 100);
  requireText(errors, 'goal', input.goal, '计划目标', 1000);
  requireDate(errors, 'startDate', input.startDate, '开始日期');
  requireDate(errors, 'endDate', input.endDate, '结束日期');
  if (!errors.startDate && !errors.endDate && input.endDate < input.startDate) {
    errors.endDate = '结束日期不能早于开始日期';
  }
  if (!input.ownerId?.trim()) errors.ownerId = '请选择计划负责人';
  return fail(errors);
}

export function validateTaskInput(input: TaskInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'title', input.title, '任务标题', 100);
  requireText(errors, 'description', input.description, '任务说明', 2000);
  if (!PRIORITIES.includes(input.priority)) errors.priority = '请选择有效的优先级';
  if (input.dueDate) {
    requireDate(errors, 'dueDate', input.dueDate, '截止日期');
  }
  return fail(errors);
}

export function validateDefectInput(input: DefectInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'title', input.title, '缺陷标题', 100);
  requireText(errors, 'description', input.description, '缺陷描述', 2000);
  requireText(errors, 'reproductionSteps', input.reproductionSteps, '复现步骤', 2000);
  if (!['fatal', 'serious', 'normal', 'minor'].includes(input.severity)) errors.severity = '请选择有效的严重程度';
  if (!PRIORITIES.includes(input.priority)) errors.priority = '请选择有效的优先级';
  if (input.dueDate) requireDate(errors, 'dueDate', input.dueDate, '截止日期');
  return fail(errors);
}

export function validateTestCaseInput(input: TestCaseInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'title', input.title, '用例标题', 100);
  optionalText(errors, 'precondition', input.precondition, '前置条件', 1000);
  if (!PRIORITIES.includes(input.priority)) errors.priority = '请选择有效的优先级';
  if (!input.steps || input.steps.length === 0) {
    errors.steps = '至少填写一个测试步骤';
  } else {
    input.steps.forEach((step, index) => {
      if (!step.step.trim()) errors[`steps.${index}.step`] = `第 ${index + 1} 步：请填写操作步骤`;
      if (!step.expected.trim()) errors[`steps.${index}.expected`] = `第 ${index + 1} 步：请填写预期结果`;
    });
  }
  if (!input.ownerId?.trim()) errors.ownerId = '请选择用例负责人';
  return fail(errors);
}

export function validateReleaseInput(input: ReleaseInput): ValidationResult {
  const errors: Record<string, string> = {};
  if (input.kind !== 'release' && input.kind !== 'change') errors.kind = '请选择单据类型';
  requireText(errors, 'title', input.title, '标题', 100);
  requireText(errors, 'description', input.description, '变更说明', 2000);
  requireText(errors, 'rollbackPlan', input.rollbackPlan, '回滚方案', 1000);
  optionalText(errors, 'contingencyPlan', input.contingencyPlan, '应急方案', 1000);
  requireDate(errors, 'plannedStart', input.plannedStart, '计划开始日期');
  requireDate(errors, 'plannedEnd', input.plannedEnd, '计划结束日期');
  if (!errors.plannedStart && !errors.plannedEnd && input.plannedEnd <= input.plannedStart) {
    errors.plannedEnd = '计划结束日期必须晚于开始日期';
  }
  if (!['low', 'medium', 'high'].includes(input.risk)) errors.risk = '请选择风险等级';
  if (!input.assignedApproverId?.trim()) {
    errors.assignedApproverId = '请选择审批人';
  } else if (input.assignedApproverId === input.applicantId) {
    errors.assignedApproverId = '申请人与审批人不得为同一人';
  }
  return fail(errors);
}

export function validateOpinion(input: OpinionInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'opinion', input.opinion, '审批意见', 500);
  return fail(errors);
}

export function validateExportInput(input: ExportInput): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'reason', input.reason, '导出原因', 200);
  return fail(errors);
}

export function validateTaskBlock(note: string | undefined): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'note', note, '阻塞原因', 500);
  return fail(errors);
}

export function validateDefectResolve(note: string | undefined): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'note', note, '解决方案说明', 500);
  return fail(errors);
}

export function validateReason(reason: string | undefined, label = '原因'): ValidationResult {
  const errors: Record<string, string> = {};
  requireText(errors, 'reason', reason, label, 200);
  return fail(errors);
}

export function validateUserUpdateInput(input: UserUpdateInput): ValidationResult {
  const errors: Record<string, string> = {};
  if (input.name !== undefined) requireText(errors, 'name', input.name, '姓名', 50);
  if (input.orgId !== undefined && !input.orgId.trim()) errors.orgId = '请选择所属组织';
  if (input.status !== undefined && input.status !== 'active' && input.status !== 'disabled') {
    errors.status = '请选择有效的账号状态';
  }
  if (input.roleCodes && input.roleCodes.length === 0) {
    errors.roleCodes = '至少保留一个角色';
  }
  return fail(errors);
}

export function validateAuditQueryFilters(query: AuditQuery): ValidationResult {
  const errors: Record<string, string> = {};
  if (query.from) requireDate(errors, 'from', query.from, '开始日期');
  if (query.to) requireDate(errors, 'to', query.to, '结束日期');
  if (!errors.from && !errors.to && query.from && query.to && query.from > query.to) {
    errors.to = '结束日期不能早于开始日期';
  }
  return fail(errors);
}
