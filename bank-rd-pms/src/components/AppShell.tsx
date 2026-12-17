import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../data/DataSourceContext';
import type { MockFailureTarget } from '../data/contracts';
import { toSafeMessage } from '../data/errors';
import { useResources } from '../data-hooks/ResourceProvider';
import { hasAdminAccess, hasPermission, isPathAllowed } from '../domain/permissions';
import { PERMISSIONS, permissionName } from '../domain/roles';
import { DATA_SCOPE_LABELS, labelOf } from '../domain/format';
import { useAuth } from '../session/AuthProvider';
import { useAnyUnsavedChanges } from '../hooks/useUnsavedChanges';
import { ConfirmDialog, Dialog } from './Dialog';
import { useToast } from './ToastProvider';

type IconName =
  | 'workbench'
  | 'projects'
  | 'approvals'
  | 'reports'
  | 'admin'
  | 'menu'
  | 'switch'
  | 'logout'
  | 'key'
  | 'tools'
  | 'check';

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, string> = {
    workbench: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    projects: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    approvals: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
    reports: 'M5 20V10M12 20V4M19 20v-7',
    admin: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z',
    menu: 'M4 6h16M4 12h16M4 18h16',
    switch: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4',
    logout: 'M10 4H5v16h5M14 8l4 4-4 4M9 12h10',
    key: 'M15 7a4 4 0 1 1-3.5 5.9L4 20H2v-3l2-2v-2l2-2h3.5A4 4 0 0 1 15 7z',
    tools: 'M14 6a4 4 0 0 0-5 5L4 16v4h4l5-5a4 4 0 0 0 5-5l-2.5 2.5-2-2z',
    check: 'M5 12l4 4L19 6',
  };
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}

const FAILURE_TARGETS: Array<{ value: MockFailureTarget; label: string }> = [
  { value: 'workbench', label: '工作台卡片（全部）' },
  { value: 'requirements.list', label: '需求列表' },
  { value: 'tasks.list', label: '任务列表' },
  { value: 'projects.list', label: '项目列表' },
  { value: 'approvals.list', label: '审批列表' },
  { value: 'audit.list', label: '审计证据列表' },
  { value: 'audit.export', label: '审计导出' },
  { value: 'reports.summary', label: '报表汇总' },
];

export default function AppShell() {
  const { ctx, identities, logout, switchIdentity, resetDemo, refreshIdentities } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const dirtyCount = useAnyUnsavedChanges();

  const [navOpen, setNavOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [failureTarget, setFailureTarget] = useState<MockFailureTarget>('requirements.list');
  const [busy, setBusy] = useState(false);
  const processedMockFail = useRef(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setNavOpen(false);
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [navOpen]);

  // 支持通过 ?mockFail=<target> 注入一次故障，随后清理 URL 参数。
  useEffect(() => {
    if (processedMockFail.current) return;
    const target = searchParams.get('mockFail');
    if (!target) return;
    processedMockFail.current = true;
    if (dataSource.mode !== 'mock' || !ctx) return;
    dataSource.demo
      .injectFailure(ctx, target as MockFailureTarget)
      .then(() => pushToast(`已设置故障注入：${target}，下一次相关请求将失败`, 'info'))
      .catch(() => undefined);
    const next = new URLSearchParams(searchParams);
    next.delete('mockFail');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, dataSource, ctx, pushToast]);

  const navItems = useMemo(() => {
    if (!ctx) return [];
    const adminChildren: Array<{ to: string; label: string; show: boolean }> = [
      { to: '/admin/system/users', label: '用户管理', show: hasPermission(ctx, 'admin:user') },
      { to: '/admin/system/orgs', label: '组织管理', show: hasPermission(ctx, 'admin:org') },
      { to: '/admin/system/projects', label: '项目基础配置', show: hasPermission(ctx, 'admin:project') },
      { to: '/admin/security/roles', label: '角色权限', show: hasPermission(ctx, 'admin:role') },
      { to: '/admin/security/sod', label: '职责分离', show: hasPermission(ctx, 'admin:sod') },
      { to: '/admin/audit', label: '审计证据', show: hasPermission(ctx, 'audit:view') },
      { to: '/admin/audit/exports', label: '导出记录', show: hasPermission(ctx, 'audit:view') },
    ].filter((item) => item.show);
    return [
      {
        to: '/workbench',
        label: '工作台',
        icon: 'workbench' as IconName,
        show: hasPermission(ctx, 'workbench:view'),
        children: [] as Array<{ to: string; label: string }>,
      },
      {
        to: '/projects',
        label: '项目',
        icon: 'projects' as IconName,
        show: hasPermission(ctx, 'project:view'),
        children: hasPermission(ctx, 'projectset:view')
          ? [{ to: '/project-sets', label: '项目集协作' }]
          : [],
      },
      {
        to: '/approvals',
        label: '审批',
        icon: 'approvals' as IconName,
        show: hasPermission(ctx, 'approval:view'),
        children: [],
      },
      {
        to: '/reports',
        label: '报表',
        icon: 'reports' as IconName,
        show: hasPermission(ctx, 'report:view'),
        children: [],
      },
      {
        to: '/admin',
        label: '管理审计',
        icon: 'admin' as IconName,
        show: hasAdminAccess(ctx),
        children: adminChildren,
      },
    ].filter((item) => item.show);
  }, [ctx]);

  if (!ctx) return null;

  const permissionList = PERMISSIONS.filter((p) => ctx.permissions.includes(p.code));

  const openSwitch = () => {
    setTargetId('');
    setSwitchOpen(true);
    void refreshIdentities();
  };

  const doSwitch = async () => {
    if (!confirmTarget) return;
    setBusy(true);
    try {
      const next = await switchIdentity(confirmTarget);
      setConfirmTarget(null);
      setSwitchOpen(false);
      pushToast(`已切换为${next.displayName}（${next.roleNames.join('、')}）`);
      if (!isPathAllowed(next, location.pathname)) {
        navigate(next.home, { replace: true });
      }
      invalidateAll();
    } catch (error) {
      pushToast(toSafeMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const doLogout = async () => {
    setBusy(true);
    try {
      await logout();
      setLogoutOpen(false);
      navigate('/login', { replace: true });
      pushToast('已退出登录，会话已清理');
    } catch (error) {
      pushToast(toSafeMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setBusy(true);
    try {
      await resetDemo();
      setConfirmReset(false);
      setToolsOpen(false);
      navigate('/login', { replace: true });
      pushToast('演示数据已恢复为种子数据，请重新选择身份登录', 'info');
    } catch (error) {
      pushToast(toSafeMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const doInjectFailure = async () => {
    if (dataSource.mode !== 'mock') return;
    setBusy(true);
    try {
      await dataSource.demo.injectFailure(ctx, failureTarget);
      pushToast(`已设置故障注入：${failureTarget}，下一次相关请求将失败`, 'info');
    } catch (error) {
      pushToast(toSafeMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmIdentity = confirmTarget ? identities.find((identity) => identity.userId === confirmTarget) : undefined;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <header className="topbar">
        <button
          type="button"
          className="icon-button topbar__menu"
          aria-label="打开或关闭导航菜单"
          aria-controls="app-nav"
          aria-expanded={navOpen}
          onClick={() => setNavOpen((open) => !open)}
        >
          <Icon name={navOpen ? 'switch' : 'menu'} />
        </button>
        <a className="brand" href={`#${ctx.home}`}>
          <span className="brand__mark" aria-hidden="true">
            银
          </span>
          <span className="brand__text">银行版研发项目管理系统</span>
        </a>
        <span className="demo-badge">演示模式</span>
        <span className="mode-badge mode-badge--topbar">
          {dataSource.mode === 'mock' ? 'Mock 数据源' : '远程 API'}
        </span>
        <div className="topbar__spacer" />
        <div className="topbar__identity" aria-label="当前身份">
          <span className="topbar__name">{ctx.displayName}</span>
          <span className="topbar__role">{ctx.roleNames.join('、')}</span>
          <span className="topbar__scope">数据范围：{labelOf(DATA_SCOPE_LABELS, ctx.dataScope)}</span>
        </div>
        <div className="topbar__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPermissionsOpen(true)}>
            <Icon name="key" />
            权限
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={openSwitch}>
            <Icon name="switch" />
            切换身份
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setToolsOpen(true)}>
            <Icon name="tools" />
            演示工具
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLogoutOpen(true)}>
            <Icon name="logout" />
            退出
          </button>
        </div>
      </header>

      <div className="app-body">
        {navOpen && <div className="sidenav-backdrop" aria-hidden="true" onClick={() => setNavOpen(false)} />}
        <nav id="app-nav" className={`sidenav ${navOpen ? 'sidenav--open' : ''}`} aria-label="全局导航">
          <div className="sidenav__section-label">主导航</div>
          <ul className="sidenav__list">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
                  onClick={() => setNavOpen(false)}
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
                {item.children.length > 0 && (
                  <ul className="sidenav__sub">
                    {item.children.map((child) => (
                      <li key={child.to}>
                        <NavLink
                          to={child.to}
                          end
                          className={({ isActive }) => `nav-sublink ${isActive ? 'nav-sublink--active' : ''}`}
                          onClick={() => setNavOpen(false)}
                        >
                          {child.label}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <div className="sidenav__footer">
            <p className="sidenav__note">
              演示环境仅使用合成数据；前端守卫与 Mock 校验不构成生产级安全控制。
            </p>
            <p className="sidenav__version">阶段 1 · v1.0</p>
          </div>
        </nav>

        <main id="main" ref={mainRef} className="main" tabIndex={-1}>
          <div key={ctx.sessionId} className="page-container">
            <Outlet />
          </div>
        </main>
      </div>

      <Dialog
        open={permissionsOpen}
        title="当前身份与权限"
        onClose={() => setPermissionsOpen(false)}
        size="md"
        footer={
          <button type="button" className="btn btn--primary" onClick={() => setPermissionsOpen(false)}>
            关闭
          </button>
        }
      >
        <p className="inline-reason">
          权限来源：角色 → 权限集合（由数据层解析，界面不提供自我扩权入口）。身份切换请使用顶部“切换身份”。
        </p>
        <dl className="description-list">
          <div className="description-list__item">
            <dt>当前身份</dt>
            <dd>{ctx.displayName}</dd>
          </div>
          <div className="description-list__item">
            <dt>角色</dt>
            <dd>{ctx.roleNames.join('、')}</dd>
          </div>
          <div className="description-list__item">
            <dt>数据范围</dt>
            <dd>{labelOf(DATA_SCOPE_LABELS, ctx.dataScope)}</dd>
          </div>
          <div className="description-list__item">
            <dt>管理域</dt>
            <dd>
              {ctx.adminDomain === 'system'
                ? '系统管理域'
                : ctx.adminDomain === 'security'
                  ? '安全管理员域'
                  : ctx.adminDomain === 'audit'
                    ? '审计管理员域'
                    : '业务域'}
            </dd>
          </div>
          <div className="description-list__item">
            <dt>可访问项目</dt>
            <dd>{ctx.accessibleProjectIds.length} 个</dd>
          </div>
        </dl>
        <h3 className="dialog__subtitle">权限清单</h3>
        {permissionList.length === 0 ? (
          <p>当前身份无可用权限。</p>
        ) : (
          <ul className="permission-list">
            {permissionList.map((permission) => (
              <li key={permission.code}>
                <strong>{permission.name}</strong>
                <span>{permission.description}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="inline-reason">
          三员分立：系统管理员、安全管理员、审计管理员互不越域；同一账号仅保留一个角色。演示账号均为合成数据。
        </p>
      </Dialog>

      <Dialog
        open={switchOpen}
        title="切换演示身份"
        onClose={() => setSwitchOpen(false)}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={() => setSwitchOpen(false)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!targetId || targetId === ctx.userId}
              onClick={() => {
                setConfirmTarget(targetId);
                setSwitchOpen(false);
              }}
            >
              下一步：确认切换
            </button>
          </>
        }
      >
        <p className="inline-reason">
          切换后将立即结束当前会话并创建新会话：权限、菜单、页面、待办与敏感揭示状态按新身份重新计算，并写入身份切换审计记录。
        </p>
        <fieldset className="identity-fieldset">
          <legend>选择目标身份</legend>
          <div className="identity-grid identity-grid--compact">
            {identities.map((identity) => {
              const current = identity.userId === ctx.userId;
              return (
                <label
                  key={identity.userId}
                  className={`identity-option ${targetId === identity.userId ? 'identity-option--selected' : ''} ${current ? 'identity-option--current' : ''}`}
                >
                  <span className="identity-option__top">
                    <input
                      type="radio"
                      name="switch-identity"
                      value={identity.userId}
                      checked={targetId === identity.userId}
                      disabled={current}
                      onChange={() => setTargetId(identity.userId)}
                    />
                    <span className="identity-option__name">{identity.name}</span>
                    <span className="identity-option__role">{identity.roleName}</span>
                    {current && <span className="tag">当前身份</span>}
                  </span>
                  <span className="identity-option__meta">
                    数据范围：{labelOf(DATA_SCOPE_LABELS, identity.dataScope)}
                  </span>
                  <span className="identity-option__summary">{identity.summary}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </Dialog>

      <ConfirmDialog
        open={confirmTarget !== null}
        title="确认切换演示身份"
        confirmLabel="确认切换"
        busy={busy}
        onConfirm={doSwitch}
        onCancel={() => {
          setConfirmTarget(null);
          setSwitchOpen(true);
        }}
        auditNote="身份切换将结束当前会话、创建新会话并写入审计记录。"
        description={`将切换为「${confirmIdentity?.name ?? ''}」（${confirmIdentity?.roleName ?? ''}）。`}
      >
        <p>权限、菜单、页面数据、待办与按钮状态将立即按新身份重新计算，旧身份的敏感揭示值不会保留。</p>
        {dirtyCount && (
          <p className="form-error" role="alert">
            当前有未保存的表单修改，切换身份后将丢失。请确认是否继续。
          </p>
        )}
        <p className="inline-reason">若新身份无权访问当前页面，确认后将自动跳转至新身份首页并提示。</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={logoutOpen}
        title="退出登录"
        confirmLabel="确认退出"
        busy={busy}
        onConfirm={doLogout}
        onCancel={() => setLogoutOpen(false)}
        auditNote="退出登录将结束当前会话并写入审计记录。"
        description="退出后将清理本地会话并返回演示登录页。"
      >
        <p>确认退出当前身份「{ctx.displayName}」？</p>
        {dirtyCount && (
          <p className="inline-reason">当前有未保存的表单修改，退出后将丢失。</p>
        )}
      </ConfirmDialog>

      <Dialog
        open={toolsOpen}
        title="演示工具"
        onClose={() => setToolsOpen(false)}
        size="md"
        footer={
          <button type="button" className="btn btn--secondary" onClick={() => setToolsOpen(false)}>
            关闭
          </button>
        }
      >
        <h3 className="dialog__subtitle">重置演示数据</h3>
        {dataSource.mode === 'mock' ? (
          <>
            <p>
              恢复到可复现的种子数据，清空会话与派生缓存。重置操作会写入重置标记并返回登录页。
            </p>
            <button type="button" className="btn btn--danger" onClick={() => setConfirmReset(true)}>
              重置演示数据
            </button>
          </>
        ) : (
          <p className="inline-reason">远程模式不可使用重置演示数据：远程数据由后端管理。</p>
        )}

        <h3 className="dialog__subtitle">故障注入（异常态演示）</h3>
        {dataSource.mode === 'mock' ? (
          <>
            <p className="inline-reason">
              仅 Mock 模式可用。选择一个目标后，下一次相关请求将返回一次“服务暂时不可用”，用于验证错误态与重试。
            </p>
            <div className="inline-form">
              <label htmlFor="failure-target">故障注入目标</label>
              <select
                id="failure-target"
                value={failureTarget}
                onChange={(event) => setFailureTarget(event.target.value as MockFailureTarget)}
              >
                {FAILURE_TARGETS.map((target) => (
                  <option key={target.value} value={target.value}>
                    {target.label}（{target.value}）
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn--secondary" onClick={doInjectFailure} disabled={busy}>
                触发一次失败
              </button>
            </div>
          </>
        ) : (
          <p className="inline-reason">远程模式不可使用故障注入：错误态由真实服务异常触发。</p>
        )}

        <h3 className="dialog__subtitle">当前数据源</h3>
        <p>
          {dataSource.mode === 'mock'
            ? 'Mock 适配层（localStorage 持久化，合成数据，仅演示/测试）'
            : '远程 API 适配层（不静默回退到 Mock）'}
        </p>
      </Dialog>

      <ConfirmDialog
        open={confirmReset}
        title="重置演示数据"
        confirmLabel="确认重置"
        danger
        busy={busy}
        onConfirm={doReset}
        onCancel={() => setConfirmReset(false)}
        auditNote="重置将恢复种子数据、清空全部会话与派生缓存，并追加演示重置审计标记。"
        description="此操作不可撤销，当前会话将被结束并返回登录页。"
      >
        <p>所有新增、修改、流转的数据与导出记录都将被清除，恢复为初始演示数据。</p>
      </ConfirmDialog>
    </div>
  );
}
