import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDataSource } from '../../test/helpers';
import type { MockDataSource } from './mockDataSource';

describe('需求/计划/任务/缺陷/测试状态机与审计', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('需求全流程流转、必填说明与非法流转冲突', async () => {
    const ctx = await ds.auth.login('u-pm');
    const created = await ds.requirements.create(ctx, {
      projectId: 'PRJ-001',
      title: '流程测试需求',
      description: '描述',
      acceptanceCriteria: '验收口径',
      priority: 'P1',
      ownerId: 'u-pm',
      planId: 'PLAN-001',
    });
    expect(created.id).toBe('REQ-025');
    expect(created.status).toBe('draft');
    expect(created.statusHistory).toHaveLength(1);

    await expect(ds.requirements.transition(ctx, created.id, { action: 'cancel' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: { note: expect.any(String) },
    });
    await expect(ds.requirements.transition(ctx, created.id, { action: 'close' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    await ds.requirements.transition(ctx, created.id, { action: 'submit' });
    await ds.requirements.transition(ctx, created.id, { action: 'approve' });
    await ds.requirements.transition(ctx, created.id, { action: 'start' });
    await ds.requirements.transition(ctx, created.id, { action: 'submit_testing' });
    await expect(ds.requirements.transition(ctx, created.id, { action: 'fail_testing' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const back = await ds.requirements.transition(ctx, created.id, {
      action: 'fail_testing',
      note: '测试发现回归问题',
    });
    expect(back.status).toBe('in_progress');
    await ds.requirements.transition(ctx, created.id, { action: 'submit_testing' });
    const released = await ds.requirements.transition(ctx, created.id, { action: 'pass_testing' });
    expect(released.status).toBe('released');
    const closed = await ds.requirements.transition(ctx, created.id, { action: 'close' });
    expect(closed.status).toBe('closed');
    await expect(ds.requirements.transition(ctx, created.id, { action: 'cancel' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(closed.statusHistory.length).toBeGreaterThanOrEqual(8);

    // 非产品角色不能流转
    const devCtx = await ds.auth.login('u-dev1');
    await expect(ds.requirements.transition(devCtx, created.id, { action: 'cancel', note: 'x' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const auditCtx = await ds.auth.login('u-audit1');
    const audit = await ds.audit.list(auditCtx, { action: 'requirement.transition', pageSize: 50 });
    expect(audit.items.some((event) => event.objectId === created.id && event.detail?.to === 'closed')).toBe(true);
  });

  it('计划日期校验、关联需求同项目与状态流转', async () => {
    const ctx = await ds.auth.login('u-pmo');
    await expect(
      ds.plans.create(ctx, {
        projectId: 'PRJ-001',
        name: '非法日期计划',
        goal: '目标',
        startDate: '2026-03-20',
        endDate: '2026-03-10',
        ownerId: 'u-pmo',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { endDate: expect.any(String) } });

    await expect(
      ds.plans.create(ctx, {
        projectId: 'PRJ-001',
        name: '跨项目关联计划',
        goal: '目标',
        startDate: '2026-03-10',
        endDate: '2026-03-20',
        ownerId: 'u-pmo',
        requirementIds: ['REQ-011'],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { requirementIds: expect.any(String) } });

    const plan = await ds.plans.create(ctx, {
      projectId: 'PRJ-001',
      name: '流程测试计划',
      goal: '目标',
      startDate: '2026-03-10',
      endDate: '2026-03-20',
      ownerId: 'u-pmo',
      requirementIds: ['REQ-001', 'REQ-002'],
    });
    expect(plan.status).toBe('planned');
    expect(plan.progress.total).toBe(0);
    await ds.plans.transition(ctx, plan.id, { action: 'start' });
    const completed = await ds.plans.transition(ctx, plan.id, { action: 'complete' });
    expect(completed.status).toBe('completed');
    await expect(
      ds.plans.update(ctx, plan.id, {
        name: '完成后编辑',
        goal: '目标',
        startDate: '2026-03-10',
        endDate: '2026-03-20',
        ownerId: 'u-pmo',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(ds.plans.transition(ctx, plan.id, { action: 'cancel', note: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('任务创建、指派、阻塞、编辑限制与终态保护', async () => {
    const ctx = await ds.auth.login('u-pmo');
    await expect(
      ds.tasks.create(ctx, {
        projectId: 'PRJ-001',
        title: '非法负责人任务',
        description: '说明',
        priority: 'P1',
        assigneeId: 'u-sys',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { assigneeId: expect.any(String) } });

    await expect(
      ds.tasks.create(ctx, {
        projectId: 'PRJ-001',
        title: '跨项目需求任务',
        description: '说明',
        priority: 'P1',
        requirementId: 'REQ-011',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { requirementId: expect.any(String) } });

    const task = await ds.tasks.create(ctx, {
      projectId: 'PRJ-001',
      title: '流程测试任务',
      description: '说明',
      priority: 'P1',
      assigneeId: 'u-dev1',
      planId: 'PLAN-001',
      requirementId: 'REQ-001',
      dueDate: '2026-03-20',
    });
    expect(task.status).toBe('todo');
    expect(task.assigneeName).toBe('李研发');
    expect(task.overdue).toBe(false);

    const assigned = await ds.tasks.assign(ctx, task.id, { assigneeId: 'u-dev2' });
    expect(assigned.assigneeId).toBe('u-dev2');

    await ds.tasks.transition(ctx, task.id, { action: 'start' });
    await expect(ds.tasks.transition(ctx, task.id, { action: 'block' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: { note: expect.any(String) },
    });
    const blocked = await ds.tasks.transition(ctx, task.id, { action: 'block', note: '等待联调环境' });
    expect(blocked.status).toBe('blocked');
    expect(blocked.blockedReason).toBe('等待联调环境');
    const unblocked = await ds.tasks.transition(ctx, task.id, { action: 'unblock' });
    expect(unblocked.status).toBe('in_progress');
    expect(unblocked.blockedReason).toBeUndefined();

    const updated = await ds.tasks.update(ctx, task.id, {
      title: '流程测试任务（已更新）',
      description: '说明',
      priority: 'P0',
      assigneeId: 'u-dev1',
    });
    expect(updated.title).toBe('流程测试任务（已更新）');

    await ds.tasks.transition(ctx, task.id, { action: 'complete' });
    await expect(
      ds.tasks.update(ctx, task.id, { title: '已完成编辑', description: '说明', priority: 'P1' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    const done = await ds.tasks.get(ctx, task.id);
    expect(done.overdue).toBe(false);
    await ds.tasks.transition(ctx, task.id, { action: 'close' });
    await expect(ds.tasks.transition(ctx, task.id, { action: 'start' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    const auditCtx = await ds.auth.login('u-audit1');
    const audit = await ds.audit.list(auditCtx, { objectKeyword: task.id, pageSize: 50 });
    expect(audit.items.some((event) => event.action === 'task.create')).toBe(true);
    expect(audit.items.some((event) => event.action === 'task.assign')).toBe(true);
    expect(audit.items.some((event) => event.action === 'task.transition' && event.detail?.to === 'closed')).toBe(true);
  });

  it('缺陷/测试用例/执行：追加式执行、失败创建缺陷、双向关联与重新打开', async () => {
    const qaCtx = await ds.auth.login('u-qa1');
    await expect(
      ds.testing.createCase(qaCtx, {
        projectId: 'PRJ-001',
        title: '空步骤用例',
        precondition: '',
        steps: [],
        priority: 'P2',
        ownerId: 'u-qa1',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    const testCase = await ds.testing.createCase(qaCtx, {
      projectId: 'PRJ-001',
      title: '流程测试用例',
      precondition: '准备数据',
      steps: [
        { step: '执行操作', expected: '结果正确' },
        { step: '观察状态', expected: '状态正确' },
      ],
      priority: 'P1',
      ownerId: 'u-qa1',
      requirementId: 'REQ-001',
    });
    expect(testCase.latestResult).toBeNull();
    expect(testCase.executions).toHaveLength(0);

    await expect(
      ds.testing.execute(qaCtx, testCase.id, { result: 'failed', note: '' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { note: expect.any(String) } });

    const failedExecution = await ds.testing.execute(qaCtx, testCase.id, {
      result: 'failed',
      note: '实际结果与预期不一致',
    });
    expect(failedExecution.result).toBe('failed');
    expect(failedExecution.defectId).toBeUndefined();

    const passedExecution = await ds.testing.execute(qaCtx, testCase.id, {
      result: 'passed',
      note: '回归通过',
    });
    expect(passedExecution.id).not.toBe(failedExecution.id);
    const afterExec = await ds.testing.getCase(qaCtx, testCase.id);
    expect(afterExec.executionCount).toBe(2);
    expect(afterExec.latestResult).toBe('passed');
    expect(afterExec.executions).toHaveLength(2);

    const defect = await ds.defects.create(qaCtx, {
      projectId: 'PRJ-001',
      title: '流程测试缺陷',
      description: '描述',
      reproductionSteps: '步骤',
      severity: 'serious',
      priority: 'P1',
      requirementId: 'REQ-001',
      testExecutionId: failedExecution.id,
      assigneeId: 'u-dev1',
    });
    expect(defect.status).toBe('open');
    const linkedCase = await ds.testing.getCase(qaCtx, testCase.id);
    const linkedExec = linkedCase.executions.find((exec) => exec.id === failedExecution.id);
    expect(linkedExec?.defectId).toBe(defect.id);
    expect(linkedExec?.defectTitle).toBe('流程测试缺陷');
    expect(defect.relatedExecutions.map((exec) => exec.id)).toContain(failedExecution.id);

    await expect(
      ds.defects.create(qaCtx, {
        projectId: 'PRJ-001',
        title: '重复关联',
        description: '描述',
        reproductionSteps: '步骤',
        severity: 'normal',
        priority: 'P2',
        testExecutionId: failedExecution.id,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { testExecutionId: expect.any(String) } });

    await ds.defects.transition(qaCtx, defect.id, { action: 'start' });
    await expect(ds.defects.transition(qaCtx, defect.id, { action: 'resolve' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: { note: expect.any(String) },
    });
    const resolved = await ds.defects.transition(qaCtx, defect.id, {
      action: 'resolve',
      note: '已修复并回归',
    });
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolution).toBe('已修复并回归');
    await ds.defects.transition(qaCtx, defect.id, { action: 'verify' });
    await ds.defects.transition(qaCtx, defect.id, { action: 'close' });
    await expect(
      ds.defects.update(qaCtx, defect.id, {
        title: '关闭后编辑',
        description: '描述',
        reproductionSteps: '步骤',
        severity: 'serious',
        priority: 'P1',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(ds.defects.transition(qaCtx, defect.id, { action: 'reopen' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const reopened = await ds.defects.transition(qaCtx, defect.id, {
      action: 'reopen',
      note: '复测仍复现',
    });
    expect(reopened.status).toBe('reopened');
    const restarted = await ds.defects.transition(qaCtx, defect.id, { action: 'start' });
    expect(restarted.status).toBe('in_progress');

    // 归档用例不可执行
    await ds.testing.updateCase(qaCtx, testCase.id, {
      title: testCase.title,
      precondition: testCase.precondition,
      steps: testCase.steps,
      priority: testCase.priority,
      ownerId: testCase.ownerId,
      ...(testCase.requirementId ? { requirementId: testCase.requirementId } : {}),
      status: 'archived',
    });
    await expect(
      ds.testing.execute(qaCtx, testCase.id, { result: 'passed', note: '不应执行' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // 失败执行可关联既有缺陷（使用另一个失败执行与既有缺陷）
    const anotherExecution = await ds.testing.execute(qaCtx, 'TC-001', { result: 'failed', note: '失败待关联' });
    const linkable = await ds.testing.linkDefect(qaCtx, anotherExecution.id, 'DEF-001');
    expect(linkable.defectId).toBe('DEF-001');

    const auditCtx = await ds.auth.login('u-audit1');
    const audit = await ds.audit.list(auditCtx, { objectKeyword: defect.id, pageSize: 50 });
    expect(audit.items.some((event) => event.action === 'defect.create')).toBe(true);
    expect(audit.items.some((event) => event.action === 'defect.transition' && event.detail?.to === 'reopened')).toBe(true);
  });
});
