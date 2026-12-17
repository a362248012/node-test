import { describe, expect, it } from 'vitest';
import { SOD_RULE_DEFS, findSelfEscalation, hasMutuallyExclusiveRoles, isSodEnabled } from './sod';
import {
  defectActions,
  findDefectAction,
  findPlanAction,
  findRequirementAction,
  findTaskAction,
  planActions,
  requirementActions,
  taskActions,
} from './stateMachines';

describe('职责分离规则定义', () => {
  it('包含 SOD-01～SOD-08，其中仅 SOD-08 可配置', () => {
    expect(SOD_RULE_DEFS).toHaveLength(8);
    expect(SOD_RULE_DEFS.map((rule) => rule.id)).toEqual([
      'SOD-01',
      'SOD-02',
      'SOD-03',
      'SOD-04',
      'SOD-05',
      'SOD-06',
      'SOD-07',
      'SOD-08',
    ]);
    for (const rule of SOD_RULE_DEFS) {
      expect(rule.enabled).toBe(true);
      if (rule.id === 'SOD-08') {
        expect(rule.configurable).toBe(true);
      } else {
        expect(rule.configurable).toBe(false);
        expect(rule.lockedReason).toBeTruthy();
      }
    }
    expect(isSodEnabled(SOD_RULE_DEFS, 'SOD-08')).toBe(true);
  });

  it('SOD-08 开关生效', () => {
    expect(hasMutuallyExclusiveRoles(['developer', 'tester'], true)).toBe(true);
    expect(hasMutuallyExclusiveRoles(['developer', 'tester'], false)).toBe(false);
    expect(hasMutuallyExclusiveRoles(['developer', 'pmo'], true)).toBe(false);
  });

  it('禁止自我扩权检测', () => {
    expect(findSelfEscalation({ actorId: 'u-sec', targetUserId: 'u-sec' })).toContain('不得修改自己');
    expect(findSelfEscalation({ actorId: 'u-sec', targetUserId: 'u-audit1' })).toBeNull();
  });
});

describe('状态机合法/非法流转', () => {
  it('需求状态机', () => {
    expect(findRequirementAction('draft', 'submit')?.to).toBe('submitted');
    expect(findRequirementAction('submitted', 'reject')?.requiresNote).toBe(true);
    expect(findRequirementAction('testing', 'fail_testing')?.to).toBe('in_progress');
    expect(findRequirementAction('closed', 'submit')).toBeUndefined();
    expect(findRequirementAction('cancelled', 'submit')).toBeUndefined();
    expect(requirementActions('draft').some((action) => action.action === 'cancel' && action.requiresNote)).toBe(true);
    expect(requirementActions('closed')).toHaveLength(0);
  });

  it('计划状态机', () => {
    expect(findPlanAction('planned', 'start')?.to).toBe('active');
    expect(findPlanAction('active', 'complete')?.to).toBe('completed');
    expect(findPlanAction('completed', 'cancel')).toBeUndefined();
    expect(planActions('planned').some((action) => action.requiresNote)).toBe(true);
  });

  it('任务状态机', () => {
    expect(findTaskAction('todo', 'start')?.to).toBe('in_progress');
    expect(findTaskAction('in_progress', 'block')?.requiresNote).toBe(true);
    expect(findTaskAction('blocked', 'unblock')?.to).toBe('in_progress');
    expect(findTaskAction('done', 'reopen')?.to).toBe('in_progress');
    expect(taskActions('closed')).toHaveLength(0);
  });

  it('缺陷状态机', () => {
    expect(findDefectAction('open', 'start')?.to).toBe('in_progress');
    expect(findDefectAction('in_progress', 'resolve')?.requiresNote).toBe(true);
    expect(findDefectAction('resolved', 'verify')?.to).toBe('verified');
    expect(findDefectAction('resolved', 'reopen')?.to).toBe('reopened');
    expect(findDefectAction('closed', 'reopen')?.confirm).toBe(true);
    expect(defectActions('reopened').map((action) => action.action)).toEqual(['start']);
  });
});
