import { Navigate, useParams } from 'react-router-dom';
import { hasPermission } from '../domain/permissions';
import { useAuth } from '../session/AuthProvider';
import { ForbiddenPage } from './errors/Errors';

export function HomeRedirect() {
  const { ctx } = useAuth();
  if (!ctx) return null;
  return <Navigate to={ctx.home} replace />;
}

export function ProjectIndexRedirect() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  return <Navigate to={`/projects/${projectId}/overview`} replace />;
}

export function AdminRedirect() {
  const { ctx } = useAuth();
  if (!ctx) return null;
  if (hasPermission(ctx, 'admin:user')) return <Navigate to="/admin/system/users" replace />;
  if (hasPermission(ctx, 'admin:org')) return <Navigate to="/admin/system/orgs" replace />;
  if (hasPermission(ctx, 'admin:project')) return <Navigate to="/admin/system/projects" replace />;
  if (hasPermission(ctx, 'admin:role')) return <Navigate to="/admin/security/roles" replace />;
  if (hasPermission(ctx, 'admin:sod')) return <Navigate to="/admin/security/sod" replace />;
  if (hasPermission(ctx, 'audit:view')) return <Navigate to="/admin/audit" replace />;
  return <ForbiddenPage requiredName="管理审计入口" />;
}
