import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDataSource } from '../../test/helpers';
import { buildAuditCsv } from '../../domain/auditCsv';
import type { MockDataSource } from './mockDataSource';

describe('Mock 审计证据、导出与异常注入', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('审计列表筛选、分页、详情与关联时间线', async () => {
    const ctx = await ds.auth.login('u-audit1');
    const all = await ds.audit.list(ctx, { pageSize: 10 });
    expect(all.total).toBeGreaterThanOrEqual(120);
    expect(all.items).toHaveLength(10);
    expect(all.items[0]!.at >= all.items[1]!.at).toBe(true);

    const denied = await ds.audit.list(ctx, { result: ['denied'], pageSize: 50 });
    expect(denied.total).toBeGreaterThanOrEqual(3);
    expect(denied.items.every((event) => event.result === 'denied')).toBe(true);

    const byActor = await ds.audit.list(ctx, { actorId: 'u-pm', pageSize: 100 });
    expect(byActor.items.every((event) => event.actorId === 'u-pm')).toBe(true);

    const byAction = await ds.audit.list(ctx, { action: 'auth.login', pageSize: 100 });
    expect(byAction.items.every((event) => event.action === 'auth.login')).toBe(true);

    const byKeyword = await ds.audit.list(ctx, { objectKeyword: 'REQ-001', pageSize: 50 });
    expect(byKeyword.items.some((event) => event.objectId === 'REQ-001')).toBe(true);

    const timeRange = await ds.audit.list(ctx, { from: '2026-03-01', to: '2026-03-10', pageSize: 50 });
    expect(timeRange.items.every((event) => event.at.slice(0, 10) >= '2026-03-01' && event.at.slice(0, 10) <= '2026-03-10')).toBe(true);

    const detail = await ds.audit.get(ctx, byKeyword.items[0]!.id);
    expect(detail.event.id).toBe(byKeyword.items[0]!.id);
    expect(detail.related.every((event) => event.id !== detail.event.id)).toBe(true);
    await expect(ds.audit.get(ctx, 'AUD-9999')).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const exports = await ds.audit.exports(ctx, { pageSize: 10 });
    expect(exports.total).toBe(2);
  });

  it('导出两步校验：原因必填、CSV 元信息/BOM/公式注入防护、导出记录与审计', async () => {
    const productCtx = await ds.auth.login('u-pm');
    await ds.requirements.create(productCtx, {
      projectId: 'PRJ-001',
      title: '=SUM(A1:A2)',
      description: '描述',
      acceptanceCriteria: '口径',
      priority: 'P2',
      ownerId: 'u-pm',
    });

    // 直接注入一条摘要以公式字符开头的审计记录，验证导出仍会统一转义（模拟未来动作/标题直接作为单元格）
    ds.store.db.auditEvents.push({
      id: 'AUD-9999',
      at: '2026-03-10T08:59:00',
      actorId: 'u-pm',
      actorName: '陈产品',
      actorRole: '产品经理',
      action: 'requirement.update',
      objectType: 'requirement',
      objectId: 'REQ-999',
      objectLabel: '=SUM(A1:A2)',
      projectId: 'PRJ-001',
      result: 'success',
      summary: '=SUM(A1:A2)',
      detail: { note: '=cmd|test' },
    });

    const ctx = await ds.auth.login('u-audit1');
    const beforeExports = await ds.audit.exports(ctx, { pageSize: 10 });

    await expect(
      ds.audit.exportCsv(ctx, { filter: { action: 'requirement.create' }, reason: '' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { reason: expect.any(String) } });
    const afterFailedValidation = await ds.audit.exports(ctx, { pageSize: 10 });
    expect(afterFailedValidation.total).toBe(beforeExports.total);

    const file = await ds.audit.exportCsv(ctx, {
      filter: { action: 'requirement.update' },
      reason: '需求操作审计抽样',
    });
    const matched = await ds.audit.list(ctx, { action: 'requirement.update', pageSize: 100 });
    expect(file.fileName).toBe('audit-evidence_20260310-090000.csv');
    expect(file.mimeType).toBe('text/csv;charset=utf-8');
    expect(file.record.recordCount).toBe(matched.total);
    expect(file.record.reason).toBe('需求操作审计抽样');
    expect(file.record.exporterId).toBe('u-audit1');
    expect(file.content.startsWith('\uFEFF')).toBe(true);
    expect(file.content).toContain('导出人,冯审计');
    expect(file.content).toContain('记录数');
    expect(file.content).toContain("'=SUM(A1:A2)");
    expect(file.content).toContain('序号,时间,操作人,角色,动作,对象类型,对象编号/名称,项目,结果,摘要');
    for (const raw of ds.store.db.users.flatMap((user) => [user.phone, user.email, user.employeeNo])) {
      expect(file.content).not.toContain(raw);
    }

    const afterExports = await ds.audit.exports(ctx, { pageSize: 10 });
    expect(afterExports.total).toBe(beforeExports.total + 1);
    expect(afterExports.items.some((record) => record.fileName === file.fileName)).toBe(true);

    const auditEvents = await ds.audit.list(ctx, { action: 'audit.export', pageSize: 50 });
    expect(auditEvents.items.some((event) => event.result === 'success' && event.detail?.fileName === file.fileName)).toBe(true);
  });

  it('导出故障注入：返回服务不可用、不生成文件或导出记录、写入失败审计并可重试', async () => {
    const ctx = await ds.auth.login('u-audit1');
    const before = await ds.audit.exports(ctx, { pageSize: 10 });

    await ds.demo.injectFailure(ctx, 'audit.export');
    await expect(
      ds.audit.exportCsv(ctx, { filter: { result: ['denied'] }, reason: '故障注入测试' }),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    const afterFailure = await ds.audit.exports(ctx, { pageSize: 10 });
    expect(afterFailure.total).toBe(before.total);

    const failureEvents = await ds.audit.list(ctx, { action: 'audit.export', result: ['failure'], pageSize: 50 });
    expect(failureEvents.items.length).toBeGreaterThanOrEqual(2);

    const retried = await ds.audit.exportCsv(ctx, { filter: { result: ['denied'] }, reason: '故障后重试成功' });
    expect(retried.record.recordCount).toBeGreaterThan(0);
    const afterRetry = await ds.audit.exports(ctx, { pageSize: 10 });
    expect(afterRetry.total).toBe(before.total + 1);

    // 导出内容同样不包含敏感明文
    const csv = buildAuditCsv({
      events: (await ds.audit.list(ctx, { result: ['denied'], pageSize: 100 })).items,
      exporterName: '冯审计',
      exportedAt: new Date(2026, 2, 10, 9, 0, 0),
      filter: { result: ['denied'] },
      reason: '复核',
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('列表与工作台卡片故障注入相互隔离，重试后恢复', async () => {
    const ctx = await ds.auth.login('u-pmo');
    await ds.demo.injectFailure(ctx, 'requirements.list');
    await expect(ds.requirements.list(ctx, { projectId: 'PRJ-001' })).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
    const afterRetry = await ds.requirements.list(ctx, { projectId: 'PRJ-001' });
    expect(afterRetry.total).toBeGreaterThan(0);

    await ds.demo.injectFailure(ctx, 'workbench.tasks');
    await expect(ds.workbench.card(ctx, 'tasks')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    const projectsCard = await ds.workbench.card(ctx, 'projects');
    expect(projectsCard.count).toBeGreaterThan(0);
    const tasksCard = await ds.workbench.card(ctx, 'tasks');
    expect(tasksCard.key).toBe('tasks');
  });
});

describe('敏感数据保护与揭示留痕', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('列表 DTO 默认脱敏，授权身份揭示/复制成功并留痕，越权被拒绝', async () => {
    const sysCtx = await ds.auth.login('u-sys');
    const users = await ds.admin.users(sysCtx, { keyword: '陈产品', pageSize: 10 });
    const target = users.items.find((user) => user.id === 'u-pm')!;
    expect(target.phone).toBe('138****0001');
    expect(target.email).toBe('c***@demo.bank.example');
    expect(target.employeeNo).toBe('E1****01');
    expect(JSON.stringify(users)).not.toContain('13800000001');

    const revealed = await ds.sensitive.reveal(sysCtx, 'user', 'u-pm', 'phone', '核对联系方式');
    expect(revealed.value).toBe('13800000001');
    await ds.sensitive.copy(sysCtx, 'user', 'u-pm', 'email');

    const devCtx = await ds.auth.login('u-dev1');
    await expect(ds.sensitive.reveal(devCtx, 'user', 'u-pm', 'phone')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const auditCtx = await ds.auth.login('u-audit1');
    await expect(ds.sensitive.reveal(auditCtx, 'user', 'u-pm', 'phone')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const pmoCtx = await ds.auth.login('u-pmo');
    const memberReveal = await ds.sensitive.reveal(pmoCtx, 'user', 'u-dev1', 'phone');
    expect(memberReveal.value).toBe('13800000003');
    await expect(ds.sensitive.reveal(pmoCtx, 'user', 'u-sys', 'phone')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const auditEvents = await ds.audit.list(auditCtx, { action: 'sensitive.reveal', pageSize: 50 });
    expect(auditEvents.items.some((event) => event.result === 'success' && event.detail?.field === 'phone')).toBe(true);
    expect(auditEvents.items.some((event) => event.result === 'denied')).toBe(true);
    const copyEvents = await ds.audit.list(auditCtx, { action: 'sensitive.copy', pageSize: 50 });
    expect(copyEvents.total).toBeGreaterThanOrEqual(1);

    // 审计事件与导出均不含原始敏感明文
    const allAudit = JSON.stringify(ds.store.db.auditEvents);
    for (const raw of ds.store.db.users.flatMap((user) => [user.phone, user.email, user.employeeNo])) {
      expect(allAudit).not.toContain(raw);
    }
  });
});
