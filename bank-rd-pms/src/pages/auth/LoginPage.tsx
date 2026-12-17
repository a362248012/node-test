import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toSafeMessage } from '../../data/errors';
import { DATA_SCOPE_LABELS, labelOf } from '../../domain/format';
import { isPathAllowed } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import { ErrorState, LoadingState } from '../../components/ui';

const HOME_LABELS: Record<string, string> = {
  '/workbench': '工作台',
  '/admin/system/users': '系统管理',
  '/admin/security/roles': '权限与职责分离',
  '/admin/audit': '审计证据',
};

function resolveRedirectTarget(
  ctx: { home: string; permissions: string[]; accessibleProjectIds?: string[]; roleCodes: string[]; dataScope: string },
  redirect: string | null,
): string {
  if (!redirect) return ctx.home;
  const path = redirect.split('?')[0] ?? '';
  return isPathAllowed(ctx as never, path) ? redirect : '/403';
}

export default function LoginPage() {
  const { ctx, identities, loading, bootstrapError, login, retryBootstrap } = useAuth();
  const dataSource = useDataSource();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect');
  const redirect = rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : null;

  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selected && identities.length > 0) setSelected(identities[0]?.userId ?? '');
  }, [identities, selected]);

  const selectedIdentity = useMemo(
    () => identities.find((identity) => identity.userId === selected),
    [identities, selected],
  );

  if (loading) {
    return (
      <div className="login-page">
        <div className="login-card">
          <LoadingState label="正在加载演示身份…" />
        </div>
      </div>
    );
  }

  if (ctx) {
    return <Navigate to={resolveRedirectTarget(ctx, redirect)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) {
      setError('请选择一个演示身份');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session = await login(selected);
      navigate(resolveRedirectTarget(session, redirect), { replace: true });
    } catch (err) {
      setError(toSafeMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <header className="login-card__header">
          <p className="eyebrow">银行版研发项目管理系统 · 阶段 1</p>
          <h1>演示登录</h1>
          <p className="login-card__lead">
            请选择一个预置演示身份进入。切换身份即切换为另一演示账号，不叠加角色。
          </p>
          <div className="login-card__flags">
            <span className="demo-badge">演示环境 · 非真实认证</span>
            <span className="mode-badge">
              数据源模式：{dataSource.mode === 'mock' ? 'mock（本地演示数据）' : 'remote（远程 API）'}
            </span>
          </div>
        </header>

        {bootstrapError && (
          <div className="login-card__error">
            <ErrorState error={new Error(bootstrapError)} title="演示身份加载失败" onRetry={retryBootstrap} />
          </div>
        )}

        {!bootstrapError && identities.length === 0 && (
          <ErrorState
            title="暂无可用演示身份"
            description="未加载到预置身份。请检查数据源配置后重试。"
            onRetry={retryBootstrap}
          />
        )}

        {!bootstrapError && identities.length > 0 && (
          <form onSubmit={handleSubmit} noValidate>
            <fieldset className="identity-fieldset">
              <legend>选择演示身份</legend>
              <div className="identity-grid">
                {identities.map((identity) => (
                  <label
                    key={identity.userId}
                    className={`identity-option ${selected === identity.userId ? 'identity-option--selected' : ''}`}
                  >
                    <span className="identity-option__top">
                      <input
                        type="radio"
                        name="demo-identity"
                        value={identity.userId}
                        checked={selected === identity.userId}
                        onChange={() => setSelected(identity.userId)}
                      />
                      <span className="identity-option__name">{identity.name}</span>
                      <span className="identity-option__role">{identity.roleName}</span>
                    </span>
                    <span className="identity-option__meta">
                      数据范围：{labelOf(DATA_SCOPE_LABELS, identity.dataScope)} · 首页：
                      {HOME_LABELS[identity.home] ?? identity.home}
                    </span>
                    <span className="identity-option__summary">{identity.summary}</span>
                    <span className="identity-option__limitation">限制：{identity.limitation}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <div className="login-card__actions">
              <button type="submit" className="btn btn--primary btn--lg" disabled={busy || !selected}>
                {busy ? '正在进入…' : `以${selectedIdentity?.name ?? '所选身份'}身份进入`}
              </button>
            </div>
          </form>
        )}

        <footer className="login-card__footer">
          <p>
            本页面仅用于前端演示与测试，所有账号、姓名、联系方式与业务数据均为合成数据，不接入真实银行数据或生产凭据。
          </p>
          <p>
            前端权限守卫与 Mock 校验不构成生产级安全控制；真实部署必须由后端完成认证、鉴权、审计防篡改与数据保护。
          </p>
          <p className="login-card__links">
            <Link to="/403">查看无权限页面</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/404">查看 404 页面</Link>
          </p>
        </footer>
      </div>
    </div>
  );
}
