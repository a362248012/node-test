import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createTestDataSource, renderAppAs, renderAppAt, seedSession } from './helpers';

describe('界面集成：敏感数据、导出、审批与状态流转', () => {
  it('系统管理员默认看到脱敏值，经确认后查看完整值并复制，均写入审计', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    const ctx = await ds.auth.login('u-sys');
    seedSession(ctx);
    renderAppAt('/admin/system/users', ds);

    expect(await screen.findByRole('heading', { level: 1, name: '用户管理' })).toBeInTheDocument();
    expect(await screen.findByText('138****0001')).toBeInTheDocument();
    expect(screen.queryByText('13800000001')).not.toBeInTheDocument();

    const row = screen.getByText('陈产品').closest('tr')!;
    const revealButtons = within(row).getAllByRole('button', { name: '查看完整值' });
    expect(revealButtons).toHaveLength(3);
    await user.click(revealButtons[1]!);
    expect(await screen.findByRole('heading', { name: '查看完整敏感信息' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认查看' }));

    expect(await screen.findByText('13800000001')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        ds.store.db.auditEvents.some(
          (event) => event.action === 'sensitive.reveal' && event.result === 'success' && event.objectId === 'u-pm' && event.detail?.field === 'phone',
        ),
      ).toBe(true);
    });

    const rowAfter = screen.getByText('13800000001').closest('tr')!;
    await user.click(within(rowAfter).getByRole('button', { name: '复制' }));
    expect(await screen.findByRole('heading', { name: '复制完整敏感信息' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认复制' }));
    await waitFor(() => {
      expect(
        ds.store.db.auditEvents.some(
          (event) => event.action === 'sensitive.copy' && event.result === 'success' && event.objectId === 'u-pm' && event.detail?.field === 'phone',
        ),
      ).toBe(true);
    });
  });

  it('审计导出两步确认：取消不产生记录，确认后生成导出记录与审计', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    const ctx = await ds.auth.login('u-audit1');
    seedSession(ctx);
    renderAppAt('/admin/audit', ds);

    expect(await screen.findByRole('heading', { level: 1, name: '审计证据' })).toBeInTheDocument();
    await screen.findByText(/共 \d+ 条审计记录/);
    expect(ds.store.db.auditExports).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '导出 CSV' }));
    expect(await screen.findByRole('heading', { name: '导出审计证据' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(ds.store.db.auditExports).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '导出 CSV' }));
    await user.type(screen.getByLabelText(/导出原因/), '界面导出验证');
    await user.click(screen.getByRole('button', { name: '下一步：确认导出范围' }));
    expect(await screen.findByText(/将按上述筛选范围与原因生成/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认导出 CSV' }));

    await waitFor(() => {
      expect(ds.store.db.auditExports).toHaveLength(3);
    });
    expect(ds.store.db.auditExports[2]?.reason).toBe('界面导出验证');
    expect(
      ds.store.db.auditEvents.some(
        (event) => event.action === 'audit.export' && event.result === 'success' && event.detail?.reason === '界面导出验证',
      ),
    ).toBe(true);
  });

  it('审批人填写意见并确认后通过审批，状态与审计同步更新', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    const ctx = await ds.auth.login('u-rel2');
    seedSession(ctx);
    renderAppAt('/approvals?tab=pending', ds);

    expect(await screen.findByRole('heading', { level: 1, name: '审批中心' })).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: '核心系统升级一期投产' });
    await user.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: '审批详情' })).toBeInTheDocument();

    const opinion = screen.getByLabelText(/审批意见/) as HTMLTextAreaElement;
    expect(opinion).toBeEnabled();
    await user.type(opinion, '同意按计划窗口实施');
    await user.click(screen.getByRole('button', { name: '通过' }));
    expect(await screen.findByRole('heading', { name: '确认通过审批' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认通过' }));

    await waitFor(() => {
      expect(ds.store.db.releases.find((release) => release.id === 'REL-001')?.status).toBe('approved');
    });
    expect(
      ds.store.db.auditEvents.some(
        (event) => event.action === 'approval.approve' && event.result === 'success' && event.objectId === 'APR-001',
      ),
    ).toBe(true);
  });

  it('非指派审批人与申请人本人看到禁止原因与禁用按钮', async () => {
    const ds = createTestDataSource();
    const pendingForPmo = ds.store.db.approvalTasks.find(
      (task) => task.status === 'pending' && task.assigneeId === 'u-pmo' && task.applicantId !== 'u-rel1',
    )!;
    const first = await renderAppAs(ds, 'u-rel1', `/approvals/${pendingForPmo.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: '审批详情' })).toBeInTheDocument();
    expect(await screen.findByText(/仅被指派的审批人可以处理该任务/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '通过' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '驳回' })).toBeDisabled();
    expect(screen.getByLabelText(/审批意见/)).toBeDisabled();
    first.utils.unmount();

    // 种子数据中不存在申请人与审批人相同的待办（由服务层拦截），这里用被改派的场景验证界面提示
    const ds2 = createTestDataSource();
    const storedTask = ds2.store.db.approvalTasks.find(
      (item) => item.status === 'pending' && item.requestId === 'CHG-001',
    )!;
    storedTask.assigneeId = 'u-rel2';
    await renderAppAs(ds2, 'u-rel2', `/approvals/${storedTask.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: '审批详情' })).toBeInTheDocument();
    expect((await screen.findAllByText(/申请人与审批人不得为同一人/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '通过' })).toBeDisabled();
  });

  it('需求状态流转需确认并写入审计与状态历史', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    await renderAppAs(ds, 'u-pm', '/projects/PRJ-001/requirements/REQ-005');
    expect(await screen.findByRole('heading', { level: 1, name: '核心账务日终切换' })).toBeInTheDocument();
    expect(screen.getAllByText(/草稿/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: '提交评审' }));
    expect(await screen.findByRole('heading', { name: '确认需求状态流转' })).toBeInTheDocument();
    expect(screen.getByText(/将写入审计记录/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认流转' }));

    await waitFor(() => {
      expect(ds.store.db.requirements.find((req) => req.id === 'REQ-005')?.status).toBe('submitted');
    });
    expect(
      ds.store.db.auditEvents.some(
        (event) => event.action === 'requirement.transition' && event.objectId === 'REQ-005' && event.detail?.to === 'submitted',
      ),
    ).toBe(true);
    expect((await screen.findAllByText(/待评审/)).length).toBeGreaterThan(0);
  });
});
