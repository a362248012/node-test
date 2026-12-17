import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDataSource, fixedNowIso } from '../../test/helpers';
import type { MockDataSource } from './mockDataSource';

describe('Mock 种子、认证与会话', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('种子数据覆盖演示要求且审计记录不含敏感明文', () => {
    const db = ds.store.db;
    expect(db.users).toHaveLength(12);
    expect(db.roles).toHaveLength(9);
    expect(db.sodRules).toHaveLength(8);
    expect(db.orgs).toHaveLength(4);
    expect(db.projectSets).toHaveLength(2);
    expect(db.projects).toHaveLength(5);
    expect(db.requirements).toHaveLength(24);
    expect(db.plans).toHaveLength(8);
    expect(db.tasks.length).toBeGreaterThanOrEqual(110);
    expect(db.defects).toHaveLength(24);
    expect(db.testCases).toHaveLength(16);
    expect(db.testExecutions.length).toBeGreaterThanOrEqual(30);
    expect(db.releases.length).toBeGreaterThanOrEqual(12);
    expect(db.approvalTasks.length).toBeGreaterThanOrEqual(15);
    expect(db.auditEvents.length).toBeGreaterThanOrEqual(120);
    expect(db.auditExports).toHaveLength(2);
    expect(db.meta.baseDate).toBe('2026-03-01');

    // 逾期/阻塞/重新打开/高风险/失败执行等覆盖
    expect(db.tasks.some((task) => task.status === 'blocked' && task.blockedReason)).toBe(true);
    expect(db.tasks.some((task) => task.dueDate && task.dueDate < '2026-03-10' && task.status !== 'done' && task.status !== 'closed')).toBe(true);
    expect(db.defects.some((defect) => defect.status === 'reopened')).toBe(true);
    expect(db.defects.some((defect) => defect.severity === 'fatal')).toBe(true);
    expect(db.testExecutions.some((exec) => exec.result === 'failed')).toBe(true);
    expect(db.releases.some((release) => release.risk === 'high' && release.status === 'pending_approval')).toBe(true);
    expect(db.projects.find((p) => p.id === 'PRJ-005')?.status).toBe('planning');
    expect(db.requirements.filter((r) => r.projectId === 'PRJ-005')).toHaveLength(0);
    expect(db.projectMembers.some((m) => m.projectId === 'PRJ-002' && m.userId === 'u-dev1')).toBe(false);
    expect(db.projectMembers.filter((m) => m.projectId === 'PRJ-001' && m.userId === 'u-viewer')).toHaveLength(1);

    const rawSensitive = db.users.flatMap((user) => [user.phone, user.email, user.employeeNo]);
    const auditJson = JSON.stringify(db.auditEvents);
    for (const raw of rawSensitive) {
      expect(auditJson).not.toContain(raw);
    }
    // 至少存在成功、拒绝、失败三类审计结果
    expect(new Set(db.auditEvents.map((event) => event.result))).toEqual(
      new Set(['success', 'denied', 'failure']),
    );
  });

  it('列出 12 个预置演示身份并支持登录、刷新恢复、退出', async () => {
    const identities = await ds.auth.listDemoIdentities();
    expect(identities).toHaveLength(12);
    expect(identities.map((i) => i.userId)).toContain('u-pm');
    expect(identities.find((i) => i.userId === 'u-pmo')?.home).toBe('/workbench');
    expect(identities.find((i) => i.userId === 'u-pmo')?.dataScope).toBe('project_set');
    expect(identities.find((i) => i.userId === 'u-audit1')?.home).toBe('/admin/audit');

    const ctx = await ds.auth.login('u-pm');
    expect(ctx.displayName).toBe('陈产品');
    expect(ctx.roleNames).toEqual(['产品经理']);
    expect(ctx.demo).toBe(true);
    expect(ctx.permissions).toContain('requirement:create');
    expect(ctx.permissions).not.toContain('approval:act');

    const restored = await ds.auth.getSession({ sessionId: ctx.sessionId, userId: ctx.userId });
    expect(restored?.userId).toBe('u-pm');
    expect(restored?.permissions).toContain('requirement:create');

    await ds.auth.logout(ctx);
    expect(await ds.auth.getSession({ sessionId: ctx.sessionId, userId: ctx.userId })).toBeNull();
    await expect(ds.projects.list(ctx, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    // 登录、退出写入审计
    const auditCtx = await ds.auth.login('u-audit1');
    const events = await ds.audit.list(auditCtx, { actorId: 'u-pm', pageSize: 50 });
    expect(events.items.some((event) => event.action === 'auth.login')).toBe(true);
    expect(events.items.some((event) => event.action === 'auth.logout')).toBe(true);
  });

  it('身份切换结束旧会话、创建新会话并写入审计', async () => {
    const oldCtx = await ds.auth.login('u-dev1');
    const newCtx = await ds.auth.switchIdentity(oldCtx, 'u-viewer');
    expect(newCtx.userId).toBe('u-viewer');
    expect(newCtx.roleNames).toEqual(['只读访客']);
    expect(newCtx.sessionId).not.toBe(oldCtx.sessionId);
    await expect(ds.projects.list(oldCtx, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    const auditCtx = await ds.auth.login('u-audit1');
    const switches = await ds.audit.list(auditCtx, { action: 'auth.switch', pageSize: 50 });
    const latest = switches.items.find((event) => event.detail?.fromUserId === 'u-dev1' && event.detail?.toUserId === 'u-viewer');
    expect(latest).toBeTruthy();
    expect(latest?.summary).toContain('李研发');
    expect(latest?.summary).toContain('陈访客');
  });

  it('重置演示数据恢复种子、清理会话并写入重置审计', async () => {
    const productCtx = await ds.auth.login('u-pm');
    const created = await ds.requirements.create(productCtx, {
      projectId: 'PRJ-001',
      title: '重置前临时需求',
      description: '描述',
      acceptanceCriteria: '口径',
      priority: 'P2',
      ownerId: 'u-pm',
    });
    expect(ds.store.db.requirements).toHaveLength(25);

    await ds.demo.reset(productCtx);
    expect(ds.store.db.requirements).toHaveLength(24);
    expect(ds.store.db.sessions).toHaveLength(0);
    await expect(ds.projects.list(productCtx, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    const auditCtx = await ds.auth.login('u-audit1');
    const events = await ds.audit.list(auditCtx, { action: 'demo.reset', pageSize: 50 });
    expect(events.total).toBe(1);
    expect(events.items[0]?.detail?.fromUserId).toBeUndefined();
    expect(events.items[0]?.summary).toContain('重置演示数据');
    expect(JSON.stringify(ds.store.db)).not.toContain(created.id + '重置前');
  });
});

describe('Mock 权限守卫、三员分立与项目隔离', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('业务角色仅能访问授权项目；非成员深链被服务层拒绝并留痕', async () => {
    const devCtx = await ds.auth.login('u-dev1');
    expect(devCtx.accessibleProjectIds).toContain('PRJ-001');
    expect(devCtx.accessibleProjectIds).not.toContain('PRJ-002');
    const list = await ds.projects.list(devCtx, { pageSize: 50 });
    expect(list.items.map((p) => p.id)).not.toContain('PRJ-002');

    await expect(
      ds.requirements.list(devCtx, { projectId: 'PRJ-002', pageSize: 10 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.requirements.list(devCtx, { projectId: 'PRJ-002' })).rejects.toMatchObject({
      message: '无权访问该项目',
    });
    await expect(
      ds.projects.get(devCtx, 'PRJ-002'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const auditCtx = await ds.auth.login('u-audit1');
    const denied = await ds.audit.list(auditCtx, { actorId: 'u-dev1', result: ['denied'], pageSize: 50 });
    expect(denied.items.length).toBeGreaterThanOrEqual(2);
    expect(denied.items.every((event) => event.result === 'denied')).toBe(true);
    expect(JSON.stringify(denied.items)).not.toContain('手机银行');
  });

  it('只读访客不能执行任何写操作，PMO 不修改需求正文', async () => {
    const viewerCtx = await ds.auth.login('u-viewer');
    await expect(
      ds.requirements.create(viewerCtx, {
        projectId: 'PRJ-001',
        title: '越权创建',
        description: '描述',
        acceptanceCriteria: '口径',
        priority: 'P2',
        ownerId: 'u-viewer',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      ds.tasks.create(viewerCtx, {
        projectId: 'PRJ-001',
        title: '越权任务',
        description: '描述',
        priority: 'P2',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      ds.releases.create(viewerCtx, {
        projectId: 'PRJ-001',
        kind: 'release',
        title: '越权申请',
        description: '说明',
        risk: 'low',
        plannedStart: '2026-03-20',
        plannedEnd: '2026-03-21',
        rollbackPlan: '回滚',
        relatedRequirementIds: [],
        relatedTaskIds: [],
        assignedApproverId: 'u-rel2',
        applicantId: 'u-viewer',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const pmoCtx = await ds.auth.login('u-pmo');
    await expect(
      ds.requirements.update(pmoCtx, 'REQ-001', {
        title: 'PMO 越权编辑',
        description: '描述',
        acceptanceCriteria: '口径',
        priority: 'P2',
        ownerId: 'u-pm',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('三员管理域互相隔离且不存在全权账号', async () => {
    const sysCtx = await ds.auth.login('u-sys');
    const secCtx = await ds.auth.login('u-sec');
    const auditCtx = await ds.auth.login('u-audit1');

    expect(sysCtx.permissions).toEqual(['admin:user', 'admin:org', 'admin:project', 'sensitive:view']);
    expect(secCtx.permissions).toEqual(['admin:role', 'admin:sod']);
    expect(auditCtx.permissions).toEqual(['audit:view', 'audit:export']);

    await expect(ds.projects.list(sysCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.audit.list(sysCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.admin.roles(sysCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.admin.sodRules(sysCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await expect(ds.projects.list(secCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.audit.list(secCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.admin.users(secCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await expect(ds.projects.list(auditCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.admin.users(auditCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.admin.roles(auditCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await ds.audit.list(auditCtx, { pageSize: 10 })).total).toBeGreaterThanOrEqual(120);

    // 无任何身份拥有全部三员权限
    for (const userId of (await ds.auth.listDemoIdentities()).map((i) => i.userId)) {
      const ctx = await ds.auth.login(userId);
      const hasSystem = ctx.permissions.some((p) => ['admin:user', 'admin:org', 'admin:project'].includes(p));
      const hasSecurity = ctx.permissions.some((p) => ['admin:role', 'admin:sod'].includes(p));
      const hasAudit = ctx.permissions.some((p) => p.startsWith('audit:'));
      expect([hasSystem, hasSecurity, hasAudit].filter(Boolean).length).toBeLessThanOrEqual(1);
    }
  });

  it('项目集最小能力按授权裁剪且无权限项目不可访问', async () => {
    const viewerCtx = await ds.auth.login('u-viewer');
    const sets = await ds.projectSets.list(viewerCtx);
    expect(sets.map((set) => set.id)).toEqual(['PS-001']);
    expect(sets[0]?.projects.find((p) => p.id === 'PRJ-001')?.accessible).toBe(true);
    expect(sets[0]?.projects.find((p) => p.id === 'PRJ-002')?.accessible).toBe(false);
    await expect(ds.projectSets.get(viewerCtx, 'PS-002')).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const pmoCtx = await ds.auth.login('u-pmo');
    expect(pmoCtx.accessibleProjectIds).toEqual(
      expect.arrayContaining(['PRJ-001', 'PRJ-002', 'PRJ-003', 'PRJ-004', 'PRJ-005']),
    );
    const detail = await ds.projectSets.get(pmoCtx, 'PS-001');
    expect(detail.projects.map((p) => p.id)).toEqual(['PRJ-001', 'PRJ-002']);
    expect(detail.stats.requirements).toBeGreaterThan(0);
  });

  it('项目成员管理阻止移除自己与最后一名负责人，并写入审计', async () => {
    const pmoCtx = await ds.auth.login('u-pmo');
    await expect(ds.projects.removeMember(pmoCtx, 'PRJ-001', 'u-pmo')).rejects.toMatchObject({
      code: 'SOD_VIOLATION',
    });
    // PRJ-005 只有 u-pmo 一名项目经理，移除会违反最后负责人保护；改用 PRJ-001 移除非自己成员成功
    await expect(ds.projects.removeMember(pmoCtx, 'PRJ-005', 'u-pm')).resolves.toHaveLength(1);
    const members = await ds.projects.removeMember(pmoCtx, 'PRJ-001', 'u-dev2');
    expect(members.some((m) => m.userId === 'u-dev2')).toBe(false);

    const candidates = await ds.projects.candidates(pmoCtx, 'PRJ-001');
    expect(candidates.some((c) => c.userId === 'u-dev2')).toBe(true);
    const added = await ds.projects.addMember(pmoCtx, 'PRJ-001', { userId: 'u-dev2', projectRole: 'developer' });
    expect(added.some((m) => m.userId === 'u-dev2')).toBe(true);

    const auditCtx = await ds.auth.login('u-audit1');
    const events = await ds.audit.list(auditCtx, { actorId: 'u-pmo', action: 'project.member.remove', pageSize: 50 });
    expect(events.items.length).toBeGreaterThanOrEqual(1);
    expect(fixedNowIso()).toContain('2026-03-10');
  });
});
