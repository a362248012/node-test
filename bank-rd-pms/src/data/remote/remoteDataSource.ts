import type {
  AdminMemberSummary,
  AdminProjectUpdateInput,
  AdminRoleMembersInput,
  AdminUserQuery,
  AdminUserSummary,
  ApprovalDetail,
  ApprovalQuery,
  ApprovalTaskSummary,
  AuditQuery,
  ChangePreview,
  CreateUserInput,
  DataSource,
  DefectDetail,
  DefectInput,
  DefectQuery,
  DefectSummary,
  DemoIdentity,
  ExecutionQuery,
  ExecuteInput,
  ExportFile,
  MemberInput,
  MockFailureTarget,
  OpinionInput,
  OrgInput,
  PageQuery,
  PageResult,
  PlanDetail,
  PlanInput,
  PlanQuery,
  PlanSummary,
  ProjectDetail,
  ProjectMemberCandidate,
  ProjectMemberView,
  ProjectQuery,
  ProjectSetDetail,
  ProjectSetSummary,
  ProjectSummary,
  ProjectUpdateInput,
  ReleaseDetail,
  ReleaseInput,
  ReleaseQuery,
  ReleaseSummary,
  ReleaseUpdateInput,
  ReportQuery,
  ReportSummary,
  RequirementDetail,
  RequirementInput,
  RequirementQuery,
  RequirementSummary,
  RoleChangeInput,
  RoleConfig,
  SessionContext,
  SessionRef,
  SodChangeInput,
  TaskDetail,
  TaskInput,
  TaskQuery,
  TaskSummary,
  TestCaseDetail,
  TestCaseInput,
  TestCaseQuery,
  TestCaseSummary,
  TestExecutionView,
  UserUpdateInput,
  WorkbenchCard,
  WorkbenchCardKey,
} from '../contracts';
import type { AuditEvent, AuditExportRecord, Organization, SodRule } from '../../domain/types';
import { ApiError } from '../errors';
import { HttpClient } from './httpClient';

export interface RemoteDataSourceOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function omitProjectId<T extends { projectId: string }>(q: T): Omit<T, 'projectId'> {
  const { projectId: _projectId, ...rest } = q;
  return rest;
}

export function createRemoteDataSource(options: RemoteDataSourceOptions = {}): DataSource {
  const client = new HttpClient({
    baseUrl: options.baseUrl ?? '',
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });

  const get = <T>(path: string, query?: Record<string, unknown>) => client.request<T>('GET', path, { query });
  const post = <T>(path: string, body?: unknown) => client.request<T>('POST', path, { body });
  const patch = <T>(path: string, body?: unknown) => client.request<T>('PATCH', path, { body });
  const del = <T>(path: string) => client.request<T>('DELETE', path);

  return {
    mode: 'remote',

    auth: {
      listDemoIdentities: () => get<DemoIdentity[]>('/auth/demo-identities'),
      getSession: async (ref: SessionRef | null) => {
        if (ref?.token) client.setToken(ref.token);
        try {
          const session = await get<SessionContext>('/auth/me');
          return { ...session, ...(client.getToken() ? { token: client.getToken() as string } : {}) };
        } catch (error) {
          if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') return null;
          throw error;
        }
      },
      login: async (userId: string) => {
        const response = await post<{
          token?: string;
          session?: SessionContext;
          context?: SessionContext;
        } & Partial<SessionContext>>('/auth/login', { userId });
        client.setToken(response.token ?? null);
        const context = (response.session ?? response.context ?? (response as unknown as SessionContext)) as SessionContext;
        if (!context || !context.sessionId) throw new ApiError('SERVICE_UNAVAILABLE', '登录响应格式不正确');
        return response.token ? { ...context, token: response.token } : context;
      },
      logout: async (_ctx: SessionContext) => {
        await post<void>('/auth/logout', {});
        client.setToken(null);
      },
      switchIdentity: async (_ctx: SessionContext, targetUserId: string) => {
        const response = await post<{
          token?: string;
          session?: SessionContext;
          context?: SessionContext;
        } & Partial<SessionContext>>('/auth/switch', { targetUserId });
        client.setToken(response.token ?? null);
        const context = (response.session ?? response.context ?? (response as unknown as SessionContext)) as SessionContext;
        if (!context || !context.sessionId) throw new ApiError('SERVICE_UNAVAILABLE', '切换响应格式不正确');
        return response.token ? { ...context, token: response.token } : context;
      },
    },

    projects: {
      list: (_ctx, q: ProjectQuery) => get<PageResult<ProjectSummary>>('/projects', q as Record<string, unknown>),
      get: (_ctx, id: string) => get<ProjectDetail>(`/projects/${encodeURIComponent(id)}`),
      update: (_ctx, id: string, input: ProjectUpdateInput) =>
        patch<ProjectDetail>(`/projects/${encodeURIComponent(id)}`, input),
      members: (_ctx, id: string) =>
        get<ProjectMemberView[]>(`/projects/${encodeURIComponent(id)}/members`),
      candidates: (_ctx, id: string) =>
        get<ProjectMemberCandidate[]>(`/projects/${encodeURIComponent(id)}/member-candidates`),
      addMember: (_ctx, id: string, input: MemberInput) =>
        post<ProjectMemberView[]>(`/projects/${encodeURIComponent(id)}/members`, input),
      removeMember: (_ctx, id: string, userId: string) =>
        del<ProjectMemberView[]>(`/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`),
    },

    projectSets: {
      list: () => get<ProjectSetSummary[]>('/project-sets'),
      get: (_ctx, id: string) => get<ProjectSetDetail>(`/project-sets/${encodeURIComponent(id)}`),
    },

    requirements: {
      list: (_ctx, q: RequirementQuery) =>
        get<PageResult<RequirementSummary>>(
          `/projects/${encodeURIComponent(q.projectId)}/requirements`,
          omitProjectId(q) as Record<string, unknown>,
        ),
      get: (_ctx, id: string) => get<RequirementDetail>(`/requirements/${encodeURIComponent(id)}`),
      create: (_ctx, input: RequirementInput & { projectId: string }) =>
        post<RequirementDetail>(`/projects/${encodeURIComponent(input.projectId)}/requirements`, input),
      update: (_ctx, id: string, input: RequirementInput) =>
        patch<RequirementDetail>(`/requirements/${encodeURIComponent(id)}`, input),
      transition: (_ctx, id: string, input: { action: string; note?: string }) =>
        post<RequirementDetail>(`/requirements/${encodeURIComponent(id)}/transitions`, input),
    },

    plans: {
      list: (_ctx, q: PlanQuery) =>
        get<PageResult<PlanSummary>>(
          `/projects/${encodeURIComponent(q.projectId)}/plans`,
          omitProjectId(q) as Record<string, unknown>,
        ),
      get: (_ctx, id: string) => get<PlanDetail>(`/plans/${encodeURIComponent(id)}`),
      create: (_ctx, input: PlanInput & { projectId: string }) =>
        post<PlanDetail>(`/projects/${encodeURIComponent(input.projectId)}/plans`, input),
      update: (_ctx, id: string, input: PlanInput) => patch<PlanDetail>(`/plans/${encodeURIComponent(id)}`, input),
      transition: (_ctx, id: string, input: { action: string; note?: string }) =>
        post<PlanDetail>(`/plans/${encodeURIComponent(id)}/transitions`, input),
    },

    tasks: {
      list: (_ctx, q: TaskQuery) =>
        get<PageResult<TaskSummary>>(
          `/projects/${encodeURIComponent(q.projectId)}/tasks`,
          omitProjectId(q) as Record<string, unknown>,
        ),
      get: (_ctx, id: string) => get<TaskDetail>(`/tasks/${encodeURIComponent(id)}`),
      create: (_ctx, input: TaskInput & { projectId: string }) =>
        post<TaskDetail>(`/projects/${encodeURIComponent(input.projectId)}/tasks`, input),
      update: (_ctx, id: string, input: TaskInput) => patch<TaskDetail>(`/tasks/${encodeURIComponent(id)}`, input),
      assign: (_ctx, id: string, input: { assigneeId?: string }) =>
        post<TaskDetail>(`/tasks/${encodeURIComponent(id)}/assign`, input),
      transition: (_ctx, id: string, input: { action: string; note?: string }) =>
        post<TaskDetail>(`/tasks/${encodeURIComponent(id)}/transitions`, input),
    },

    defects: {
      list: (_ctx, q: DefectQuery) =>
        get<PageResult<DefectSummary>>(
          `/projects/${encodeURIComponent(q.projectId)}/defects`,
          omitProjectId(q) as Record<string, unknown>,
        ),
      get: (_ctx, id: string) => get<DefectDetail>(`/defects/${encodeURIComponent(id)}`),
      create: (_ctx, input: DefectInput & { projectId: string }) =>
        post<DefectDetail>(`/projects/${encodeURIComponent(input.projectId)}/defects`, input),
      update: (_ctx, id: string, input: DefectInput) => patch<DefectDetail>(`/defects/${encodeURIComponent(id)}`, input),
      transition: (_ctx, id: string, input: { action: string; note?: string }) =>
        post<DefectDetail>(`/defects/${encodeURIComponent(id)}/transitions`, input),
    },

    testing: {
      cases: (_ctx, q: TestCaseQuery) =>
        get<PageResult<TestCaseSummary>>(
          `/projects/${encodeURIComponent(q.projectId)}/test-cases`,
          omitProjectId(q) as Record<string, unknown>,
        ),
      getCase: (_ctx, id: string) => get<TestCaseDetail>(`/test-cases/${encodeURIComponent(id)}`),
      createCase: (_ctx, input: TestCaseInput & { projectId: string }) =>
        post<TestCaseDetail>(`/projects/${encodeURIComponent(input.projectId)}/test-cases`, input),
      updateCase: (_ctx, id: string, input: TestCaseInput) =>
        patch<TestCaseDetail>(`/test-cases/${encodeURIComponent(id)}`, input),
      executions: (_ctx, q: ExecutionQuery) =>
        get<PageResult<TestExecutionView>>('/test-executions', q as unknown as Record<string, unknown>),
      execute: (_ctx, caseId: string, input: ExecuteInput) =>
        post<TestExecutionView>(`/test-cases/${encodeURIComponent(caseId)}/executions`, input),
      linkDefect: (_ctx, executionId: string, defectId: string) =>
        post<TestExecutionView>(`/test-executions/${encodeURIComponent(executionId)}/link-defect`, { defectId }),
    },

    releases: {
      list: (_ctx, q: ReleaseQuery) =>
        get<PageResult<ReleaseSummary>>(
          `/projects/${encodeURIComponent(q.projectId)}/releases`,
          omitProjectId(q) as Record<string, unknown>,
        ),
      get: (_ctx, id: string) => get<ReleaseDetail>(`/releases/${encodeURIComponent(id)}`),
      create: (_ctx, input: ReleaseInput & { projectId: string }) =>
        post<ReleaseDetail>(`/projects/${encodeURIComponent(input.projectId)}/releases`, input),
      update: (_ctx, id: string, input: ReleaseUpdateInput) =>
        patch<ReleaseDetail>(`/releases/${encodeURIComponent(id)}`, input),
      submit: (_ctx, id: string) => post<ReleaseDetail>(`/releases/${encodeURIComponent(id)}/submit`, {}),
      withdraw: (_ctx, id: string) => post<ReleaseDetail>(`/releases/${encodeURIComponent(id)}/withdraw`, {}),
      cancel: (_ctx, id: string, note?: string) =>
        post<ReleaseDetail>(`/releases/${encodeURIComponent(id)}/cancel`, { note }),
      implement: (_ctx, id: string) => post<ReleaseDetail>(`/releases/${encodeURIComponent(id)}/implement`, {}),
      resubmit: (_ctx, id: string) => post<ReleaseDetail>(`/releases/${encodeURIComponent(id)}/resubmit`, {}),
    },

    approvals: {
      list: (_ctx, q: ApprovalQuery) =>
        get<PageResult<ApprovalTaskSummary>>('/approvals', q as Record<string, unknown>),
      get: (_ctx, id: string) => get<ApprovalDetail>(`/approvals/${encodeURIComponent(id)}`),
      approve: (_ctx, id: string, input: OpinionInput) =>
        post<ApprovalDetail>(`/approvals/${encodeURIComponent(id)}/approve`, input),
      reject: (_ctx, id: string, input: OpinionInput) =>
        post<ApprovalDetail>(`/approvals/${encodeURIComponent(id)}/reject`, input),
    },

    audit: {
      list: (_ctx, q: AuditQuery) => get<PageResult<AuditEvent>>('/audit/events', q as Record<string, unknown>),
      get: (_ctx, id: string) =>
        get<{ event: AuditEvent; related: AuditEvent[] }>(`/audit/events/${encodeURIComponent(id)}`),
      exportCsv: (_ctx, input) => post<ExportFile>('/audit/exports', input),
      exports: (_ctx, q: PageQuery) => get<PageResult<AuditExportRecord>>('/audit/exports', q as Record<string, unknown>),
    },

    reports: {
      summary: (_ctx, q: ReportQuery) => get<ReportSummary>('/reports/summary', q as Record<string, unknown>),
    },

    workbench: {
      card: (_ctx, key: WorkbenchCardKey) => get<WorkbenchCard>('/workbench/cards', { key }),
    },

    admin: {
      users: (_ctx, q: AdminUserQuery) => get<PageResult<AdminUserSummary>>('/admin/users', q as Record<string, unknown>),
      createUser: (_ctx, input: CreateUserInput) => post<AdminUserSummary>('/admin/users', input),
      updateUser: (_ctx, id: string, input: UserUpdateInput) =>
        patch<AdminUserSummary>(`/admin/users/${encodeURIComponent(id)}`, input),
      orgs: () => get<Organization[]>('/admin/orgs'),
      createOrg: (_ctx, input: OrgInput) => post<Organization>('/admin/orgs', input),
      updateOrg: (_ctx, id: string, input: OrgInput) =>
        patch<Organization>(`/admin/orgs/${encodeURIComponent(id)}`, input),
      adminProjects: () => get<ProjectSummary[]>('/admin/projects'),
      updateAdminProject: (_ctx, id: string, input: AdminProjectUpdateInput) =>
        patch<ProjectSummary>(`/admin/projects/${encodeURIComponent(id)}`, input),
      roles: () => get<RoleConfig[]>('/admin/roles'),
      previewRoleChange: (_ctx, input) => post<ChangePreview>('/admin/previews/role-change', input),
      updateRole: (_ctx, input: RoleChangeInput) =>
        patch<ChangePreview>(`/admin/roles/${encodeURIComponent(input.roleId)}`, input),
      sodRules: () => get<SodRule[]>('/admin/sod-rules'),
      previewSodChange: (_ctx, input) => post<ChangePreview>('/admin/previews/sod-change', input),
      updateSodRule: (_ctx, input: SodChangeInput) =>
        patch<ChangePreview>(`/admin/sod-rules/${encodeURIComponent(input.ruleId)}`, input),
      adminRoleMembers: (_ctx, roleCode: string) =>
        get<AdminMemberSummary[]>(`/admin/roles/${encodeURIComponent(roleCode)}/members`),
      previewAdminRoleChange: (_ctx, input) =>
        post<ChangePreview>('/admin/previews/admin-role-members', input),
      updateAdminRoleMembers: (_ctx, input: AdminRoleMembersInput) =>
        patch<ChangePreview>(`/admin/roles/${encodeURIComponent(input.roleCode)}/members`, input),
    },

    sensitive: {
      reveal: (_ctx, entityType, entityId, field, reason) =>
        post<{ value: string }>(
          `/sensitive/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/${encodeURIComponent(field)}/reveal`,
          { reason },
        ),
      copy: async (_ctx, entityType, entityId, field) => {
        await post<void>(
          `/sensitive/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/${encodeURIComponent(field)}/copy`,
          {},
        );
      },
    },

    demo: {
      reset: (_ctx) => post<void>('/demo/reset', {}),
      injectFailure: (_ctx, target: MockFailureTarget) => post<void>('/demo/failures', { target }),
    },
  } satisfies DataSource;
}
