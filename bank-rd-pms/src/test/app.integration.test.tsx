import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createTestDataSource,
  renderAppAs,
  renderAppAt,
  seedSession,
} from './helpers';

describe('应用集成：登录、路由守卫与角色视图', () => {
  it('登录页展示 12 个演示身份与演示标识，登录后进入工作台并按角色过滤菜单', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    renderAppAt('/', ds);

    expect(await screen.findByRole('heading', { name: '演示登录' })).toBeInTheDocument();
    expect(screen.getByText('演示环境 · 非真实认证')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').length).toBeGreaterThanOrEqual(12);
    expect(screen.getByText(/数据源模式：mock/)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /陈产品/ }));
    await user.click(screen.getByRole('button', { name: /以陈产品身份进入/ }));

    expect(await screen.findByRole('heading', { level: 1, name: '工作台' })).toBeInTheDocument();
    expect(screen.getByText('演示模式')).toBeInTheDocument();
    expect(screen.getAllByText(/陈产品/).length).toBeGreaterThan(0);
    // 产品经理无审批权限，菜单与工作台不展示审批入口
    expect(screen.queryByRole('link', { name: /^审批$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '待我审批' })).not.toBeInTheDocument();
    // 卡片与列表来自真实 Mock 数据
    expect(await screen.findByRole('region', { name: '我的项目' })).toBeInTheDocument();
    expect((await screen.findAllByText(/核心系统升级/)).length).toBeGreaterThan(0);
  });

  it('未登录深链跳转登录并在登录后回到原目标；无权限目标进入 403 且不泄露项目名', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();

    // 允许访问的目标：登录后回到需求列表
    renderAppAt('/projects/PRJ-001/requirements', ds);
    expect(await screen.findByRole('heading', { name: '演示登录' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /陈产品/ }));
    await user.click(screen.getByRole('button', { name: /以陈产品身份进入/ }));
    expect(await screen.findByRole('heading', { level: 1, name: '需求' })).toBeInTheDocument();
    expect(screen.getAllByText('核心系统升级').length).toBeGreaterThan(0);
  });

  it('非成员深链被路由守卫与页面拦截，403 页面不显示项目名称', async () => {
    const ds = createTestDataSource();
    await renderAppAs(ds, 'u-dev1', '/projects/PRJ-002/requirements');
    expect(await screen.findByRole('heading', { level: 1, name: '无权限访问' })).toBeInTheDocument();
    expect(screen.getByText(/项目访问权/)).toBeInTheDocument();
    expect(screen.queryByText(/手机银行 6\.0/)).not.toBeInTheDocument();
  });

  it('管理员身份登录后进入各自首页，不能进入业务项目或越权管理域', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    renderAppAt('/', ds);
    await screen.findByRole('heading', { name: '演示登录' });
    await user.click(screen.getByRole('radio', { name: /冯审计/ }));
    await user.click(screen.getByRole('button', { name: /以冯审计身份进入/ }));
    expect(await screen.findByRole('heading', { level: 1, name: '审计证据' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^工作台$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^项目$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '管理审计' })).toBeInTheDocument();

    const sysDs = createTestDataSource();
    await renderAppAs(sysDs, 'u-sys', '/projects/PRJ-001/overview');
    expect(await screen.findByRole('heading', { level: 1, name: '无权限访问' })).toBeInTheDocument();
    expect(screen.queryByText('核心系统升级')).not.toBeInTheDocument();
  });

  it('身份切换立即重算权限、跳转新身份首页并写入审计', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    await renderAppAs(ds, 'u-viewer', '/projects/PRJ-001/overview');
    expect(await screen.findByRole('heading', { level: 1, name: '项目概览' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /切换身份/ }));
    expect(await screen.findByRole('heading', { name: '切换演示身份' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /吴系统/ }));
    await user.click(screen.getByRole('button', { name: /下一步：确认切换/ }));
    expect(await screen.findByRole('heading', { name: '确认切换演示身份' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认切换' }));

    expect(await screen.findByRole('heading', { level: 1, name: '用户管理' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^项目$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '用户管理' })).toBeInTheDocument();
    await waitFor(() => {
      expect(
        ds.store.db.auditEvents.some(
          (event) => event.action === 'auth.switch' && event.detail?.fromUserId === 'u-viewer' && event.detail?.toUserId === 'u-sys',
        ),
      ).toBe(true);
    });
  });

  it('只读访客在需求列表看到禁用的新建入口及原因', async () => {
    const ds = createTestDataSource();
    await renderAppAs(ds, 'u-viewer', '/projects/PRJ-001/requirements');
    expect(await screen.findByRole('heading', { level: 1, name: '需求' })).toBeInTheDocument();
    const createButton = screen.getByRole('button', { name: '新建需求' });
    expect(createButton).toBeDisabled();
    expect(screen.getByText(/当前身份没有需求创建权限/)).toBeInTheDocument();
  });

  it('工作台单张卡片失败不影响其他卡片，并可独立重试恢复', async () => {
    const user = userEvent.setup();
    const ds = createTestDataSource();
    const ctx = await ds.auth.login('u-pmo');
    seedSession(ctx);
    await ds.demo.injectFailure(ctx, 'workbench.tasks');

    renderAppAt('/workbench', ds);
    expect(await screen.findByRole('heading', { level: 1, name: '工作台' })).toBeInTheDocument();
    const tasksCard = await screen.findByRole('region', { name: '分配给我的任务' });
    expect(await within(tasksCard).findByText('分配给我的任务加载失败')).toBeInTheDocument();
    // 其他卡片不受影响
    const projectsCard = screen.getByRole('region', { name: '我的项目' });
    expect(await within(projectsCard).findByText(/核心系统升级/)).toBeInTheDocument();

    await user.click(within(tasksCard).getByRole('button', { name: '重试' }));
    await waitFor(() => {
      expect(within(tasksCard).queryByText('分配给我的任务加载失败')).not.toBeInTheDocument();
    });
  });

  it('未知路由显示 404 安全入口', async () => {
    const ds = createTestDataSource();
    await renderAppAs(ds, 'u-pm', '/not-exist/path');
    expect(await screen.findByRole('heading', { level: 1, name: '页面不存在' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回我的首页' })).toBeInTheDocument();
  });
});
