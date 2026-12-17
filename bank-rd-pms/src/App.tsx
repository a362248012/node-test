import { useMemo } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { DataSourceProvider } from './data/DataSourceContext';
import type { DataSource } from './data/contracts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ToastProvider';
import { AuthProvider } from './session/AuthProvider';
import { ResourceProvider } from './data-hooks/ResourceProvider';
import { UnsavedChangesProvider } from './hooks/useUnsavedChanges';
import AppShell from './components/AppShell';
import {
  RequireAdmin,
  RequireAuth,
  RequirePermission,
  RequireProjectAccess,
} from './components/RouteGuards';
import { AdminRedirect, HomeRedirect, ProjectIndexRedirect } from './pages/Redirects';
import LoginPage from './pages/auth/LoginPage';
import WorkbenchPage from './pages/workbench/WorkbenchPage';
import ProjectListPage from './pages/projects/ProjectListPage';
import ProjectSetsPage from './pages/projects/ProjectSetsPage';
import ProjectLayout from './pages/projects/ProjectLayout';
import ProjectOverviewPage from './pages/projects/ProjectOverviewPage';
import ProjectMembersPage from './pages/projects/ProjectMembersPage';
import ProjectSettingsPage from './pages/projects/ProjectSettingsPage';
import RequirementListPage from './pages/requirements/RequirementListPage';
import RequirementDetailPage from './pages/requirements/RequirementDetailPage';
import PlanListPage from './pages/plans/PlanListPage';
import PlanDetailPage from './pages/plans/PlanDetailPage';
import TaskListPage from './pages/tasks/TaskListPage';
import TaskDetailPage from './pages/tasks/TaskDetailPage';
import DefectListPage from './pages/defects/DefectListPage';
import DefectDetailPage from './pages/defects/DefectDetailPage';
import TestingPage from './pages/testing/TestingPage';
import TestCaseDetailPage from './pages/testing/TestCaseDetailPage';
import ReleaseListPage from './pages/releases/ReleaseListPage';
import ReleaseDetailPage from './pages/releases/ReleaseDetailPage';
import ApprovalListPage from './pages/approvals/ApprovalListPage';
import ApprovalDetailPage from './pages/approvals/ApprovalDetailPage';
import ReportsPage from './pages/reports/ReportsPage';
import UsersPage from './pages/admin/UsersPage';
import OrgsPage from './pages/admin/OrgsPage';
import AdminProjectsPage from './pages/admin/AdminProjectsPage';
import RolesPage from './pages/admin/RolesPage';
import SodPage from './pages/admin/SodPage';
import AuditListPage from './pages/audit/AuditListPage';
import AuditDetailPage from './pages/audit/AuditDetailPage';
import AuditExportsPage from './pages/audit/AuditExportsPage';
import { ForbiddenPage, NotFoundPage } from './pages/errors/Errors';

export function createAppRouter() {
  return createHashRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/403', element: <ForbiddenPage /> },
  { path: '/404', element: <NotFoundPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      {
        path: 'workbench',
        element: (
          <RequirePermission code="workbench:view">
            <WorkbenchPage />
          </RequirePermission>
        ),
      },
      {
        path: 'projects',
        element: (
          <RequirePermission code="project:view">
            <ProjectListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'project-sets',
        element: (
          <RequirePermission code="projectset:view">
            <ProjectSetsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'projects/:projectId',
        element: (
          <RequireProjectAccess>
            <ProjectLayout />
          </RequireProjectAccess>
        ),
        children: [
          { index: true, element: <ProjectIndexRedirect /> },
          {
            path: 'overview',
            element: (
              <RequirePermission code="project:view">
                <ProjectOverviewPage />
              </RequirePermission>
            ),
          },
          {
            path: 'requirements',
            element: (
              <RequirePermission code="requirement:view">
                <RequirementListPage />
              </RequirePermission>
            ),
          },
          {
            path: 'requirements/:requirementId',
            element: (
              <RequirePermission code="requirement:view">
                <RequirementDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'plans',
            element: (
              <RequirePermission code="plan:view">
                <PlanListPage />
              </RequirePermission>
            ),
          },
          {
            path: 'plans/:planId',
            element: (
              <RequirePermission code="plan:view">
                <PlanDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'tasks',
            element: (
              <RequirePermission code="task:view">
                <TaskListPage />
              </RequirePermission>
            ),
          },
          {
            path: 'tasks/:taskId',
            element: (
              <RequirePermission code="task:view">
                <TaskDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'defects',
            element: (
              <RequirePermission code="defect:view">
                <DefectListPage />
              </RequirePermission>
            ),
          },
          {
            path: 'defects/:defectId',
            element: (
              <RequirePermission code="defect:view">
                <DefectDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'testing',
            element: (
              <RequirePermission code="test:view">
                <TestingPage />
              </RequirePermission>
            ),
          },
          {
            path: 'testing/cases/:caseId',
            element: (
              <RequirePermission code="test:view">
                <TestCaseDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'releases',
            element: (
              <RequirePermission code="release:view">
                <ReleaseListPage />
              </RequirePermission>
            ),
          },
          {
            path: 'releases/:releaseId',
            element: (
              <RequirePermission code="release:view">
                <ReleaseDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'members',
            element: (
              <RequirePermission code="project:view">
                <ProjectMembersPage />
              </RequirePermission>
            ),
          },
          {
            path: 'settings',
            element: (
              <RequirePermission code="project:view">
                <ProjectSettingsPage />
              </RequirePermission>
            ),
          },
        ],
      },
      {
        path: 'approvals',
        element: (
          <RequirePermission code="approval:view">
            <ApprovalListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'approvals/:approvalId',
        element: (
          <RequirePermission code="approval:view">
            <ApprovalDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports',
        element: (
          <RequirePermission code="report:view">
            <ReportsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin',
        element: (
          <RequireAdmin>
            <AdminRedirect />
          </RequireAdmin>
        ),
      },
      {
        path: 'admin/system/users',
        element: (
          <RequirePermission code="admin:user">
            <UsersPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/system/orgs',
        element: (
          <RequirePermission code="admin:org">
            <OrgsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/system/projects',
        element: (
          <RequirePermission code="admin:project">
            <AdminProjectsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/security/roles',
        element: (
          <RequirePermission code="admin:role">
            <RolesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/security/sod',
        element: (
          <RequirePermission code="admin:sod">
            <SodPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/audit',
        element: (
          <RequirePermission code="audit:view">
            <AuditListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/audit/exports',
        element: (
          <RequirePermission code="audit:view">
            <AuditExportsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/audit/:eventId',
        element: (
          <RequirePermission code="audit:view">
            <AuditDetailPage />
          </RequirePermission>
        ),
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
  ]);
}

export default function App({ dataSource }: { dataSource: DataSource }) {
  const router = useMemo(() => createAppRouter(), []);
  return (
    <ErrorBoundary>
      <DataSourceProvider dataSource={dataSource}>
        <ToastProvider>
          <AuthProvider>
            <ResourceProvider>
              <UnsavedChangesProvider>
                <RouterProvider router={router} />
              </UnsavedChangesProvider>
            </ResourceProvider>
          </AuthProvider>
        </ToastProvider>
      </DataSourceProvider>
    </ErrorBoundary>
  );
}
