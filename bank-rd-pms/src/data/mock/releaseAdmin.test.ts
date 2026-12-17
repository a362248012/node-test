import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDataSource } from '../../test/helpers';
import type { ReleaseInput } from '../contracts';
import { isSodEnabled } from '../../domain/sod';
import type { MockDataSource } from './mockDataSource';

function releaseInput(overrides: Partial<ReleaseInput> = {}): ReleaseInput {
  return {
    kind: 'release',
    title: '流程测试投产单',
    description: '投产说明',
    risk: 'medium',
    plannedStart: '2026-03-20',
    plannedEnd: '2026-03-21',
    rollbackPlan: '回滚到上一版本',
    relatedRequirementIds: ['REQ-001'],
    relatedTaskIds: ['TASK-001'],
    assignedApproverId: 'u-rel2',
    applicantId: 'u-dev1',
    ...overrides,
  };
}

describe('投产/变更与审批：职责分离与状态机', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('提交校验、待审批、通过、实施与重复处理冲突', async () => {
    const devCtx = await ds.auth.login('u-dev1');

    await expect(
      ds.releases.create(devCtx, {
        ...releaseInput(),
        projectId: 'PRJ-001',
        assignedApproverId: 'u-dev1',
        applicantId: 'u-dev1',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { assignedApproverId: expect.any(String) } });

    await expect(
      ds.releases.create(devCtx, {
        ...releaseInput(),
        projectId: 'PRJ-001',
        relatedRequirementIds: ['REQ-011'],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { relatedRequirementIds: expect.any(String) } });

    const draft = await ds.releases.create(devCtx, { ...releaseInput(), projectId: 'PRJ-001' });
    expect(draft.status).toBe('draft');
    expect(draft.approvalTasks).toHaveLength(0);

    const submitted = await ds.releases.submit(devCtx, draft.id);
    expect(submitted.status).toBe('pending_approval');
    expect(submitted.approvalRound).toBe(1);
    const pendingTask = submitted.approvalTasks.find((task) => task.status === 'pending');
    expect(pendingTask?.assigneeId).toBe('u-rel2');
    await expect(ds.releases.submit(devCtx, draft.id)).rejects.toMatchObject({ code: 'CONFLICT' });

    // 非指派审批人不能审批
    const otherRelCtx = await ds.auth.login('u-rel1');
    const otherView = await ds.approvals.get(otherRelCtx, pendingTask!.id);
    expect(otherView.canAct).toBe(false);
    expect(otherView.blockReason).toContain('仅被指派的审批人');
    await expect(
      ds.approvals.approve(otherRelCtx, pendingTask!.id, { opinion: '越权审批' }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });

    // 指派的审批人：意见必填
    const rel2Ctx = await ds.auth.login('u-rel2');
    const detail = await ds.approvals.get(rel2Ctx, pendingTask!.id);
    expect(detail.canAct).toBe(true);
    expect(detail.request.status).toBe('pending_approval');
    await expect(
      ds.approvals.approve(rel2Ctx, pendingTask!.id, { opinion: '  ' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { opinion: expect.any(String) } });

    const approved = await ds.approvals.approve(rel2Ctx, pendingTask!.id, { opinion: '风险可控，同意实施' });
    expect(approved.task.status).toBe('approved');
    expect(approved.request.status).toBe('approved');
    expect(approved.request.timeline.some((entry) => entry.to === 'approved' && entry.note?.includes('同意实施'))).toBe(true);
    await expect(
      ds.approvals.approve(rel2Ctx, pendingTask!.id, { opinion: '重复审批' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // 仅申请人可确认实施；实施后终态
    await expect(ds.releases.implement(rel2Ctx, draft.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const implemented = await ds.releases.implement(devCtx, draft.id);
    expect(implemented.status).toBe('implemented');
    await expect(ds.releases.implement(devCtx, draft.id)).rejects.toMatchObject({ code: 'CONFLICT' });

    // 撤回与重新提交、驳回后编辑重提
    const draft2 = await ds.releases.create(devCtx, {
      ...releaseInput({ title: '撤回测试申请' }),
      projectId: 'PRJ-001',
    });
    const submitted2 = await ds.releases.submit(devCtx, draft2.id);
    const task2 = submitted2.approvalTasks.find((task) => task.status === 'pending')!;
    await expect(ds.releases.withdraw(rel2Ctx, draft2.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const withdrawn = await ds.releases.withdraw(devCtx, draft2.id);
    expect(withdrawn.status).toBe('draft');
    expect(withdrawn.approvalTasks.find((task) => task.id === task2.id)?.status).toBe('cancelled');

    const draft3 = await ds.releases.create(devCtx, {
      ...releaseInput({ title: '驳回重提测试', risk: 'high' }),
      projectId: 'PRJ-001',
    });
    const submitted3 = await ds.releases.submit(devCtx, draft3.id);
    const task3 = submitted3.approvalTasks.find((task) => task.status === 'pending')!;
    const rejected = await ds.approvals.reject(rel2Ctx, task3.id, { opinion: '回滚方案不完整' });
    expect(rejected.request.status).toBe('rejected');
    await expect(ds.releases.resubmit(devCtx, draft3.id)).resolves.toMatchObject({
      status: 'pending_approval',
      approvalRound: 2,
    });
    const resubmitted = await ds.releases.get(devCtx, draft3.id);
    expect(resubmitted.approvalTasks.filter((task) => task.round === 2 && task.status === 'pending')).toHaveLength(1);
    expect(resubmitted.approvalTasks.filter((task) => task.round === 1 && task.status === 'rejected')).toHaveLength(1);

    // 审批中心筛选
    const pendingForRel2 = await ds.approvals.list(rel2Ctx, { tab: 'pending', pageSize: 50 });
    expect(pendingForRel2.items.every((item) => item.assigneeId === 'u-rel2' && item.status === 'pending')).toBe(true);
    const processedForRel2 = await ds.approvals.list(rel2Ctx, { tab: 'processed', pageSize: 50 });
    expect(processedForRel2.items.every((item) => item.status === 'approved' || item.status === 'rejected')).toBe(true);
  });

  it('申请人与审批人相同在服务层被拒绝（SOD-01）', async () => {
    const devCtx = await ds.auth.login('u-dev1');
    const draft = await ds.releases.create(devCtx, { ...releaseInput(), projectId: 'PRJ-001' });
    const stored = ds.store.db.releases.find((release) => release.id === draft.id)!;
    stored.assignedApproverId = 'u-dev1';
    await expect(ds.releases.submit(devCtx, draft.id)).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
    expect(ds.store.db.releases.find((release) => release.id === draft.id)?.status).toBe('draft');

    // 审批任务被改派给申请人时，同样被 SOD-01 拒绝并解释
    const chg = ds.store.db.releases.find((release) => release.id === 'CHG-001')!;
    const chgTask = ds.store.db.approvalTasks.find((task) => task.requestId === 'CHG-001' && task.status === 'pending')!;
    chgTask.assigneeId = 'u-rel2';
    chg.assignedApproverId = 'u-rel2';
    const rel2Ctx = await ds.auth.login('u-rel2');
    const detail = await ds.approvals.get(rel2Ctx, chgTask.id);
    expect(detail.canAct).toBe(false);
    expect(detail.blockReason).toContain('申请人与审批人不得为同一人');
    await expect(ds.approvals.approve(rel2Ctx, chgTask.id, { opinion: '自审批' })).rejects.toMatchObject({
      code: 'SOD_VIOLATION',
    });

    const auditCtx = await ds.auth.login('u-audit1');
    const audit = await ds.audit.list(auditCtx, { action: 'approval.approve', result: ['denied'], pageSize: 50 });
    expect(audit.total).toBeGreaterThanOrEqual(1);
    expect(audit.items.some((event) => event.summary.includes('SOD-01'))).toBe(true);
    const submitDenied = await ds.audit.list(auditCtx, { action: 'release.submit', result: ['denied'], pageSize: 50 });
    expect(submitDenied.items.some((event) => event.summary.includes('SOD-01'))).toBe(true);
  });
});

describe('系统管理、角色权限与职责分离配置', () => {
  let ds: MockDataSource;

  beforeEach(() => {
    ds = createTestDataSource();
  });

  it('系统管理员不得自我扩权、修改管理角色账号或分配管理角色', async () => {
    const sysCtx = await ds.auth.login('u-sys');
    await expect(ds.admin.updateUser(sysCtx, 'u-sys', { status: 'disabled' })).rejects.toMatchObject({
      code: 'SOD_VIOLATION',
    });
    await expect(ds.admin.updateUser(sysCtx, 'u-sec', { status: 'disabled' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      ds.admin.updateUser(sysCtx, 'u-dev1', { roleCodes: ['developer', 'tester'] }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
    await expect(
      ds.admin.updateUser(sysCtx, 'u-dev2', { roleCodes: ['sec_admin'] }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
    await expect(
      ds.admin.createUser(sysCtx, {
        name: '新管理员',
        employeeNo: 'E200001',
        phone: '13900000001',
        email: 'new.admin@demo.bank.example',
        orgId: 'org-rd',
        roleCodes: ['audit_admin'],
      }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });

    const created = await ds.admin.createUser(sysCtx, {
      name: '新研发',
      employeeNo: 'E200002',
      phone: '13900000002',
      email: 'new.dev@demo.bank.example',
      orgId: 'org-rd',
      roleCodes: ['developer'],
    });
    expect(created.phone).toBe('139****0002');
    expect(created.email).toBe('n***@demo.bank.example');
    expect(created.employeeNo).toBe('E2****02');
    expect(JSON.stringify(created)).not.toContain('13900000002');

    const updated = await ds.admin.updateUser(sysCtx, 'u-dev2', {
      name: '王研发（调整）',
      orgId: 'org-qa',
      status: 'active',
      roleCodes: ['developer'],
    });
    expect(updated.name).toBe('王研发（调整）');
    expect(updated.orgName).toBe('测试中心');
  });

  it('安全管理员配置业务角色权限立即生效，三员权限包与越权权限被拒绝', async () => {
    const secCtx = await ds.auth.login('u-sec');
    const roles = await ds.admin.roles(secCtx);
    expect(roles).toHaveLength(9);
    const viewer = roles.find((role) => role.code === 'viewer')!;

    await expect(
      ds.admin.updateRole(secCtx, {
        roleId: 'sec_admin',
        permissionCodes: ['admin:role', 'admin:sod', 'project:view'],
        reason: '尝试扩权',
      }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });

    await expect(
      ds.admin.updateRole(secCtx, {
        roleId: 'product_manager',
        permissionCodes: ['requirement:view', 'admin:user'],
        reason: '尝试添加管理权限',
      }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });

    const preview = await ds.admin.previewRoleChange(secCtx, {
      roleId: 'viewer',
      permissionCodes: viewer.permissionCodes.filter((code) => code !== 'report:view'),
    });
    expect(preview.removedPermissions).toEqual(['report:view']);
    expect(preview.affectedUsers.map((user) => user.id)).toContain('u-viewer');

    await expect(
      ds.admin.updateRole(secCtx, {
        roleId: 'viewer',
        permissionCodes: viewer.permissionCodes.filter((code) => code !== 'report:view'),
        reason: '',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', fieldErrors: { reason: expect.any(String) } });

    await ds.admin.updateRole(secCtx, {
      roleId: 'viewer',
      permissionCodes: viewer.permissionCodes.filter((code) => code !== 'report:view'),
      reason: '收紧访客报表权限',
    });

    // 已登录会话立即受影响（权限每次从角色定义解析）
    const viewerCtx = await ds.auth.login('u-viewer');
    expect(viewerCtx.permissions).not.toContain('report:view');
    await expect(ds.reports.summary(viewerCtx, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const auditCtx = await ds.auth.login('u-audit1');
    const events = await ds.audit.list(auditCtx, { action: 'admin.role.update', pageSize: 50 });
    expect(events.items.some((event) => event.detail?.reason === '收紧访客报表权限')).toBe(true);
  });

  it('管理角色成员：最后管理员保护、多管理角色互斥与禁止自我变更', async () => {
    const secCtx = await ds.auth.login('u-sec');

    const selfAddPreview = await ds.admin.previewAdminRoleChange(secCtx, {
      roleCode: 'audit_admin',
      userIds: ['u-audit1', 'u-audit2', 'u-sec'],
    });
    expect(selfAddPreview.conflicts.join('')).toContain('不得把自己加入其他管理角色');
    await expect(
      ds.admin.updateAdminRoleMembers(secCtx, {
        roleCode: 'audit_admin',
        userIds: ['u-audit1', 'u-audit2', 'u-sec'],
        reason: '自我扩权尝试',
      }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });

    const selfRemovePreview = await ds.admin.previewAdminRoleChange(secCtx, {
      roleCode: 'sec_admin',
      userIds: [],
    });
    expect(selfRemovePreview.conflicts.join('')).toContain('不得修改自己的管理角色归属');

    // 保留 u-audit1，移除备岗 u-audit2 成功；再移除最后一名审计管理员被拒绝
    const removed = await ds.admin.updateAdminRoleMembers(secCtx, {
      roleCode: 'audit_admin',
      userIds: ['u-audit1'],
      reason: '备岗轮换',
    });
    expect(removed.conflicts).toEqual([]);
    const audit2 = ds.store.db.users.find((user) => user.id === 'u-audit2')!;
    expect(audit2.roleCodes).toEqual([]);
    expect(audit2.status).toBe('disabled');

    const lastPreview = await ds.admin.previewAdminRoleChange(secCtx, {
      roleCode: 'audit_admin',
      userIds: [],
    });
    expect(lastPreview.conflicts.join('')).toContain('至少保留一名启用的审计管理员');
    await expect(
      ds.admin.updateAdminRoleMembers(secCtx, {
        roleCode: 'audit_admin',
        userIds: [],
        reason: '移除最后管理员',
      }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
    expect(ds.store.db.users.find((user) => user.id === 'u-audit1')?.roleCodes).toEqual(['audit_admin']);

    // 不存在的用户校验
    await expect(
      ds.admin.updateAdminRoleMembers(secCtx, {
        roleCode: 'audit_admin',
        userIds: ['u-audit1', 'u-ghost'],
        reason: '校验',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('SOD-08 可开关且开关前后角色互斥校验生效，锁定规则不可更改', async () => {
    const secCtx = await ds.auth.login('u-sec');
    const sysCtx = await ds.auth.login('u-sys');

    const locked = await ds.admin.previewSodChange(secCtx, { ruleId: 'SOD-01', enabled: false }).catch((error) => error);
    expect(locked).toMatchObject({ code: 'SOD_VIOLATION' });

    const disablePreview = await ds.admin.previewSodChange(secCtx, { ruleId: 'SOD-08', enabled: false });
    expect(disablePreview.summary).toContain('关闭');
    await ds.admin.updateSodRule(secCtx, {
      ruleId: 'SOD-08',
      enabled: false,
      reason: '演示期间允许兼任',
    });
    expect(isSodEnabled(ds.store.db.sodRules, 'SOD-08')).toBe(false);

    const combined = await ds.admin.updateUser(sysCtx, 'u-dev1', {
      roleCodes: ['developer', 'tester'],
    });
    expect(combined.roleCodes).toEqual(['developer', 'tester']);

    const enablePreview = await ds.admin.previewSodChange(secCtx, { ruleId: 'SOD-08', enabled: true });
    expect(enablePreview.conflicts.length).toBeGreaterThan(0);
    await expect(
      ds.admin.updateSodRule(secCtx, { ruleId: 'SOD-08', enabled: true, reason: '重新启用' }),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });

    // 恢复角色后可重新启用
    await ds.admin.updateUser(sysCtx, 'u-dev1', { roleCodes: ['developer'] });
    await ds.admin.updateSodRule(secCtx, { ruleId: 'SOD-08', enabled: true, reason: '重新启用并恢复角色' });
    expect(isSodEnabled(ds.store.db.sodRules, 'SOD-08')).toBe(true);

    const auditCtx = await ds.auth.login('u-audit1');
    const events = await ds.audit.list(auditCtx, { action: 'admin.sod.update', pageSize: 50 });
    expect(events.items.some((event) => event.summary.includes('SOD-08'))).toBe(true);
  });

  it('组织与项目基础配置由系统管理员维护并写入审计', async () => {
    const sysCtx = await ds.auth.login('u-sys');
    const org = await ds.admin.createOrg(sysCtx, { name: '数据治理中心', parentId: 'org-hq' });
    expect(org.id).toMatch(/^org-/);
    await expect(ds.admin.updateOrg(sysCtx, org.id, { name: '数据治理中心', parentId: org.id })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const updated = await ds.admin.updateOrg(sysCtx, org.id, { name: '数据治理中心（更名）', parentId: 'org-rd' });
    expect(updated.name).toBe('数据治理中心（更名）');

    const projects = await ds.admin.adminProjects(sysCtx);
    expect(projects).toHaveLength(5);
    const updatedProject = await ds.admin.updateAdminProject(sysCtx, 'PRJ-005', {
      name: '新核心外围适配（筹备中）',
      description: '调整项目说明',
      status: 'planning',
      startDate: '2026-04-01',
      endDate: '2026-12-31',
    });
    expect(updatedProject.name).toContain('筹备中');

    const secCtx = await ds.auth.login('u-sec');
    await expect(ds.admin.orgs(secCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ds.admin.adminProjects(secCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
