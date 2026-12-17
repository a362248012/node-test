import type { ReactNode } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { canAccessProject, hasAdminAccess, hasPermission } from '../domain/permissions';
import { useAuth } from '../session/AuthProvider';
import { ForbiddenPage } from '../pages/errors/Errors';
import { ErrorState, LoadingState } from './ui';

export function FullPageLoading({ label = '正在加载演示环境…' }: { label?: string }) {
  return (
    <div className="fullscreen-state" role="status" aria-busy="true">
      <LoadingState label={label} />
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { ctx, loading, bootstrapError, retryBootstrap } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoading label="正在加载演示环境…" />;
  if (bootstrapError) {
    return (
      <div className="fullscreen-state">
        <div className="fullscreen-state__card">
          <h1>无法连接数据服务</h1>
          <p>当前数据源不可用。系统不会静默回退到演示数据，请检查配置或稍后重试。</p>
          <p className="inline-reason">{bootstrapError}</p>
          <div className="fullscreen-state__actions">
            <button type="button" className="btn btn--primary" onClick={retryBootstrap}>
              重试
            </button>
            <a className="btn btn--secondary" href="#/login">
              返回登录页
            </a>
          </div>
        </div>
      </div>
    );
  }
  if (!ctx) {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />;
  }
  return <>{children}</>;
}

export function RequirePermission({ code, children }: { code: string; children: ReactNode }) {
  const { ctx } = useAuth();
  if (!hasPermission(ctx, code)) {
    return <ForbiddenPage requiredCode={code} />;
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { ctx } = useAuth();
  if (!hasAdminAccess(ctx)) {
    return <ForbiddenPage requiredName="管理审计入口" />;
  }
  return <>{children}</>;
}

export function RequireProjectAccess({ children }: { children: ReactNode }) {
  const { ctx } = useAuth();
  const { projectId } = useParams<{ projectId: string }>();
  if (!projectId || !canAccessProject(ctx, projectId)) {
    return <ForbiddenPage requiredName="项目访问权" />;
  }
  return <>{children}</>;
}
