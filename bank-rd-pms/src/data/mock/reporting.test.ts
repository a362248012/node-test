import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDataSource, fixedNow } from '../../test/helpers';
import { MemoryStorage, MockStore, STORAGE_KEY } from './store';
import type { MockDataSource } from './mockDataSource';

describe('报表口径一致性、工作台与持久化', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('报表汇总与各列表使用同一数据源和筛选口径', async () => {
    const ctx = await ds.auth.login('u-pmo');
    const summary = await ds.reports.summary(ctx, { projectId: 'PRJ-001' });
    expect(summary.hasData).toBe(true);
    expect(summary.scopeLabel).toBe('核心系统升级');

    const requirements = await ds.requirements.list(ctx, { projectId: 'PRJ-001', pageSize: 50 });
    const tasks = await ds.tasks.list(ctx, { projectId: 'PRJ-001', pageSize: 50 });
    const defects = await ds.defects.list(ctx, { projectId: 'PRJ-001', pageSize: 50 });
    const releases = await ds.releases.list(ctx, { projectId: 'PRJ-001', pageSize: 50 });
    const cases = await ds.testing.cases(ctx, { projectId: 'PRJ-001', pageSize: 50 });
    const executions = await ds.testing.executions(ctx, { projectId: 'PRJ-001', pageSize: 50 });

    expect(summary.requirements.total).toBe(requirements.total);
    expect(summary.tasks.total).toBe(tasks.total);
    expect(summary.tasks.blocked).toBe(tasks.items.filter((task) => task.status === 'blocked').length);
    expect(summary.tasks.overdue).toBe(tasks.items.filter((task) => task.overdue).length);
    expect(summary.defects.total).toBe(defects.total);
    expect(summary.defects.open).toBe(defects.items.filter((defect) => defect.status !== 'closed').length);
    expect(summary.releases.total).toBe(releases.total);
    expect(summary.testing.cases).toBe(cases.total);
    expect(summary.testing.executions).toBe(executions.total);

    // 空数据项目不显示假趋势
    const emptySummary = await ds.reports.summary(ctx, { projectId: 'PRJ-005' });
    expect(emptySummary.hasData).toBe(false);
    expect(emptySummary.requirements.total).toBe(0);
    expect(emptySummary.tasks.total).toBe(0);
    expect(emptySummary.testing.passRate).toBeNull();
    expect(emptySummary.releases.avgApprovalHours).toBeNull();
    expect((await ds.requirements.list(ctx, { projectId: 'PRJ-005' })).total).toBe(0);
    expect((await ds.tasks.list(ctx, { projectId: 'PRJ-005' })).total).toBe(0);

    // 时间范围外无数据
    const future = await ds.reports.summary(ctx, { projectId: 'PRJ-001', from: '2030-01-01', to: '2030-12-31' });
    expect(future.hasData).toBe(false);

    // 项目集维度
    const setSummary = await ds.reports.summary(ctx, { projectSetId: 'PS-001' });
    expect(setSummary.hasData).toBe(true);
    const setRequirements = await ds.requirements.list(ctx, { projectId: 'PRJ-001', pageSize: 50 });
    expect(setSummary.requirements.total).toBeGreaterThanOrEqual(setRequirements.total);
  });

  it('报表权限范围与参数校验', async () => {
    const viewerCtx = await ds.auth.login('u-viewer');
    await expect(ds.reports.summary(viewerCtx, { projectSetId: 'PS-002' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.reports.summary(viewerCtx, { projectId: 'PRJ-002' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      ds.reports.summary(viewerCtx, { projectId: 'PRJ-001', projectSetId: 'PS-001' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      ds.reports.summary(viewerCtx, { from: '2026-03-10', to: '2026-03-01' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    const sysCtx = await ds.auth.login('u-sys');
    await expect(ds.reports.summary(sysCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('工作台卡片数字与对应列表一致', async () => {
    const relCtx = await ds.auth.login('u-rel2');
    const todoCard = await ds.workbench.card(relCtx, 'todo');
    const pendingList = await ds.approvals.list(relCtx, { tab: 'pending', pageSize: 50 });
    expect(todoCard.key).toBe('todo');
    if (todoCard.key === 'todo') {
      expect(todoCard.count).toBe(pendingList.total);
      expect(todoCard.items.every((item) => item.assigneeId === 'u-rel2' && item.status === 'pending')).toBe(true);
    }

    const pmoCtx = await ds.auth.login('u-pmo');
    const projectsCard = await ds.workbench.card(pmoCtx, 'projects');
    const projectsList = await ds.projects.list(pmoCtx, { pageSize: 50 });
    expect(projectsCard.count).toBe(projectsList.total);
    if (projectsCard.key === 'projects') {
      expect(projectsCard.items.every((project) => pmoCtx.accessibleProjectIds.includes(project.id))).toBe(true);
    }

    const risks = await ds.workbench.card(pmoCtx, 'risks');
    expect(risks.key).toBe('risks');
    expect(risks.count).toBeGreaterThan(0);
    if (risks.key === 'risks') {
      expect(risks.items.length).toBe(Math.min(8, risks.count));
      expect(risks.items.every((item) => item.link.startsWith('/projects/'))).toBe(true);
    }
    const tasks = await ds.workbench.card(pmoCtx, 'tasks');
    if (tasks.key === 'tasks') {
      expect(tasks.items.every((task) => task.assigneeId === 'u-pmo')).toBe(true);
    }

    const sysCtx = await ds.auth.login('u-sys');
    await expect(ds.workbench.card(sysCtx, 'projects')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('Mock 持久化刷新保留、存储损坏时重新种子且不白屏', async () => {
    const storage = new MemoryStorage();
    const first = createTestDataSource({ storage });
    const ctx = await first.auth.login('u-pm');
    await first.requirements.create(ctx, {
      projectId: 'PRJ-001',
      title: '持久化测试需求',
      description: '刷新后应保留',
      acceptanceCriteria: '口径',
      priority: 'P2',
      ownerId: 'u-pm',
    });
    expect(first.store.db.requirements).toHaveLength(25);

    // 重新构造同一存储上的数据源，会话与数据均保留
    const second = createTestDataSource({ storage });
    expect(second.store.reinitialized).toBe(false);
    expect(second.store.db.requirements).toHaveLength(25);
    const restored = await second.auth.getSession({ sessionId: ctx.sessionId, userId: ctx.userId });
    expect(restored?.userId).toBe('u-pm');
    const list = await second.requirements.list(restored!, { projectId: 'PRJ-001', keyword: '持久化测试需求' });
    expect(list.total).toBe(1);

    // 存储损坏时自动重新种子，界面可提示“演示数据已重新初始化”
    const corruptStorage = new MemoryStorage();
    corruptStorage.setItem(STORAGE_KEY, '{invalid json');
    const recovered = new MockStore({ storage: corruptStorage, now: fixedNow, baseDate: '2026-03-01' });
    expect(recovered.reinitialized).toBe(true);
    expect(recovered.db.requirements).toHaveLength(24);
    expect(recovered.db.meta.baseDate).toBe('2026-03-01');
  });
});
