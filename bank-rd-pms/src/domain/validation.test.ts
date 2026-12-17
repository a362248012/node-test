import { describe, expect, it } from 'vitest';
import {
  validateAuditQueryFilters,
  validateDefectInput,
  validateDefectResolve,
  validateExportInput,
  validateOpinion,
  validatePlanInput,
  validateReason,
  validateReleaseInput,
  validateRequirementInput,
  validateTaskBlock,
  validateTaskInput,
  validateTestCaseInput,
  validateUserUpdateInput,
  hasErrors,
} from './validation';

describe('领域校验纯函数', () => {
  it('需求必填、长度与枚举校验', () => {
    const empty = validateRequirementInput({
      title: '',
      description: '',
      acceptanceCriteria: '',
      priority: 'P2',
      ownerId: '',
    });
    expect(empty.fieldErrors.title).toBeTruthy();
    expect(empty.fieldErrors.description).toBeTruthy();
    expect(empty.fieldErrors.acceptanceCriteria).toBeTruthy();
    expect(empty.fieldErrors.ownerId).toBeTruthy();

    const long = validateRequirementInput({
      title: 'x'.repeat(101),
      description: 'd',
      acceptanceCriteria: 'a',
      priority: 'P9' as never,
      ownerId: 'u-pm',
    });
    expect(long.fieldErrors.title).toContain('100');
    expect(long.fieldErrors.priority).toBeTruthy();
  });

  it('计划日期区间与任务/缺陷字段校验', () => {
    const plan = validatePlanInput({
      name: '迭代',
      goal: '目标',
      startDate: '2026-03-10',
      endDate: '2026-03-01',
      ownerId: 'u-pmo',
    });
    expect(plan.fieldErrors.endDate).toContain('不能早于');
    expect(validatePlanInput({ name: '迭代', goal: '目标', startDate: '2026/03/01', endDate: '2026-03-02', ownerId: 'u-pmo' }).fieldErrors.startDate).toContain('YYYY-MM-DD');

    const task = validateTaskInput({ title: '', description: '', priority: 'P1' });
    expect(hasErrors(task)).toBe(true);
    expect(validateTaskBlock('').fieldErrors.note).toBeTruthy();
    expect(validateTaskBlock('等待接口').fieldErrors).toEqual({});

    const defect = validateDefectInput({
      title: '缺陷',
      description: '描述',
      reproductionSteps: '步骤',
      severity: 'fatal',
      priority: 'P0',
    });
    expect(defect.fieldErrors).toEqual({});
    expect(validateDefectResolve('').fieldErrors.note).toBeTruthy();
    expect(validateDefectResolve('已修复').fieldErrors).toEqual({});
  });

  it('测试用例至少一个步骤，步骤字段必填', () => {
    expect(validateTestCaseInput({ title: '用例', precondition: '', steps: [], priority: 'P1', ownerId: 'u-qa1' }).fieldErrors.steps).toBeTruthy();
    const stepErrors = validateTestCaseInput({
      title: '用例',
      precondition: '',
      steps: [{ step: '', expected: '' }],
      priority: 'P1',
      ownerId: 'u-qa1',
    });
    expect(stepErrors.fieldErrors['steps.0.step']).toBeTruthy();
    expect(stepErrors.fieldErrors['steps.0.expected']).toBeTruthy();
  });

  it('投产/变更校验申请人与审批人分离与窗口顺序', () => {
    const result = validateReleaseInput({
      kind: 'release',
      title: '投产',
      description: '说明',
      risk: 'high',
      plannedStart: '2026-03-10',
      plannedEnd: '2026-03-10',
      rollbackPlan: '回滚',
      relatedRequirementIds: [],
      relatedTaskIds: [],
      assignedApproverId: 'u-rel1',
      applicantId: 'u-rel1',
    });
    expect(result.fieldErrors.plannedEnd).toBeTruthy();
    expect(result.fieldErrors.assignedApproverId).toContain('不得为同一人');
  });

  it('意见、导出原因、管理员原因与用户更新校验', () => {
    expect(validateOpinion({ opinion: '  ' }).fieldErrors.opinion).toBeTruthy();
    expect(validateOpinion({ opinion: '同意' }).fieldErrors).toEqual({});
    expect(validateExportInput({ filter: {}, reason: '' }).fieldErrors.reason).toBeTruthy();
    expect(validateExportInput({ filter: {}, reason: 'x'.repeat(201) }).fieldErrors.reason).toContain('200');
    expect(validateReason('')).toBeTruthy();
    expect(validateReason('x'.repeat(201)).fieldErrors.reason).toContain('200');
    expect(validateUserUpdateInput({ roleCodes: [] }).fieldErrors.roleCodes).toBeTruthy();
    expect(validateUserUpdateInput({ status: 'bogus' as never }).fieldErrors.status).toBeTruthy();
    expect(validateAuditQueryFilters({ from: '2026-03-10', to: '2026-03-01' }).fieldErrors.to).toContain('不能早于');
  });
});
