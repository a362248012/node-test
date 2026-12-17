import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../../components/Dialog';
import { permissionName } from '../../domain/roles';
import { DATA_SCOPE_LABELS, labelOf } from '../../domain/format';
import { useAuth } from '../../session/AuthProvider';

function CurrentIdentity() {
  const { ctx } = useAuth();
  if (!ctx) {
    return <p className="inline-reason">当前未登录演示环境。</p>;
  }
  return (
    <dl className="description-list description-list--compact">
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
    </dl>
  );
}

export function ForbiddenPage({
  requiredCode,
  requiredName,
}: {
  requiredCode?: string;
  requiredName?: string;
}) {
  const { ctx, logout } = useAuth();
  const navigate = useNavigate();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [busy, setBusy] = useState(false);
  const required = requiredName ?? (requiredCode ? `「${permissionName(requiredCode)}」权限` : '访问该页面所需的权限');

  const doLogout = async () => {
    setBusy(true);
    try {
      await logout();
      setConfirmLogout(false);
      navigate('/login', { replace: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page forbidden-page">
      <div className="hero-card hero-card--warning">
        <p className="hero-card__eyebrow">403 · 无权限</p>
        <h1>无权限访问</h1>
        <p>
          当前身份需要具备{required}才能访问此页面。为保护受保护数据，本页面不会请求或展示未授权内容。
        </p>
        <CurrentIdentity />
        <div className="button-row">
          {ctx && (
            <a className="btn btn--primary" href={`#${ctx.home}`}>
              返回我的首页
            </a>
          )}
          {ctx?.permissions.includes('workbench:view') && (
            <a className="btn btn--secondary" href="#/workbench">
              返回工作台
            </a>
          )}
          {ctx ? (
            <button type="button" className="btn btn--secondary" onClick={() => setConfirmLogout(true)}>
              退出并重新选择身份
            </button>
          ) : (
            <Link className="btn btn--primary" to="/login">
              前往演示登录
            </Link>
          )}
        </div>
        <p className="inline-reason">
          提示：前端权限守卫与 Mock 校验仅用于演示与测试，不能替代真实后端鉴权。
        </p>
      </div>
      <ConfirmDialog
        open={confirmLogout}
        title="退出当前身份并重新选择？"
        confirmLabel="退出并重新选择"
        busy={busy}
        onConfirm={doLogout}
        onCancel={() => setConfirmLogout(false)}
        auditNote="退出登录将写入审计记录。"
        description="退出后需要重新选择预置演示身份。"
      />
    </div>
  );
}

export function NotFoundPage() {
  const { ctx } = useAuth();
  return (
    <div className="page">
      <div className="hero-card">
        <p className="hero-card__eyebrow">404 · 页面不存在</p>
        <h1>页面不存在</h1>
        <p>您访问的页面不存在或已被移除。请检查地址，或返回安全入口继续操作。</p>
        <div className="button-row">
          {ctx ? (
            <>
              <a className="btn btn--primary" href={`#${ctx.home}`}>
                返回我的首页
              </a>
              {ctx.permissions.includes('workbench:view') && (
                <a className="btn btn--secondary" href="#/workbench">
                  返回工作台
                </a>
              )}
            </>
          ) : (
            <Link className="btn btn--primary" to="/login">
              前往演示登录
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function ConfigErrorPage({ message }: { message: string }) {
  return (
    <div className="fullscreen-state" role="alert">
      <div className="fullscreen-state__card">
        <p className="hero-card__eyebrow">配置错误</p>
        <h1>数据源配置无效</h1>
        <p>{message}</p>
        <p className="inline-reason">
          请在 <code>bank-rd-pms/.env</code> 中设置 <code>VITE_DATA_SOURCE=mock</code> 或{' '}
          <code>VITE_DATA_SOURCE=remote</code>（远程模式需配置 <code>VITE_API_BASE_URL</code>），重新启动开发服务。
          系统不会静默回退到演示数据。
        </p>
      </div>
    </div>
  );
}
