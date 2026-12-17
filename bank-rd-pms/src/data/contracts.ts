import type {
  ApprovalStatus,
  ApprovalTask,
  AuditEvent,
  AuditExportRecord,
  AuditResult,
  DataScope,
  Defect,
  DefectSeverity,
  DefectStatus,
  MockDb,
  Organization,
  Plan,
  PlanStatus,
  Priority,
  Project,
  ProjectMember,
  ProjectRole,
  ProjectSet,
  ProjectStatus,
  ReleaseKind,
  ReleaseRequest,
  ReleaseStatus,
  Requirement,
  RequirementStatus,
  RiskLevel,
  Role,
  SodRule,
  Task,
  TaskStatus,
  TestCase,
  TestCaseStatus,
  TestExecution,
  TestResult,
  TestStep,
  User,
  UserStatus,
} from '../domain/types';

export type DataSourceMode = 'mock' | 'remote';

export interface SessionRef {
  sessionId: string;
  userId: string;
  token?: string;
}

export interface SessionContext {
  sessionId: string;
  userId: string;
  displayName: string;
  roleCodes: string[];
  roleNames: string[];
  permissions: string[];
  dataScope: DataScope;
  adminDomain?: 'system' | 'security' | 'audit';
  home: string;
  demo: true;
  accessibleProjectIds: string[];
  accessibleProjectSetIds: string[];
  /** 仅远程模式使用；不写入日志、URL 或页面标题。 */
  token?: string;
}

export interface DemoIdentity {
  userId: string;
  name: string;
  roleName: string;
  roleCodes: string[];
  dataScope: string;
  home: string;
  summary: string;
  limitation: string;
}

export type PageQuery = { page?: number; pageSize?: number; sort?: string };
export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectQuery extends PageQuery {
  keyword?: string;
  status?: ProjectStatus[];
  myProjectRole?: ProjectRole;
  projectSetId?: string;
}
export interface ProjectUpdateInput {
  name: string;
  description: string;
  status: ProjectStatus;
  startDate: string;
  endDate: string;
}
export interface MemberInput {
  userId: string;
  projectRole: ProjectRole;
}

export interface ProjectSummary extends Project {
  myProjectRole: ProjectRole | null;
  memberCount: number;
  setNames: string[];
}
export interface ProjectDetail extends ProjectSummary {
  accessible?: boolean;
}
export interface ProjectMemberView {
  projectId: string;
  userId: string;
  name: string;
  projectRole: ProjectRole;
  roleCodes: string[];
  roleNames: string[];
  orgName: string;
  employeeNo: string;
  phone: string;
  email: string;
  status: UserStatus;
}
export interface ProjectMemberCandidate {
  userId: string;
  name: string;
  roleNames: string[];
  orgName: string;
}

export interface ProjectSetSummary {
  id: string;
  code: string;
  name: string;
  description: string;
  managerId: string;
  managerName: string;
  projectCount: number;
  accessibleProjectCount: number;
  projects: Array<{
    id: string;
    code: string;
    name: string;
    status: ProjectStatus;
    accessible: boolean;
  }>;
}
export interface ProjectSetDetail extends ProjectSetSummary {
  stats: {
    requirements: number;
    tasks: number;
    defects: number;
    releases: number;
  };
}

export interface RequirementQuery extends PageQuery {
  projectId: string;
  keyword?: string;
  status?: RequirementStatus[];
  priority?: Priority[];
  ownerId?: string;
}
export interface RequirementInput {
  title: string;
  description: string;
  acceptanceCriteria: string;
  priority: Priority;
  ownerId: string;
  planId?: string;
}
export interface RequirementSummary extends Requirement {
  ownerName: string;
  planName?: string;
}
export interface RequirementDetail extends RequirementSummary {
  relatedTasks: TaskSummary[];
  relatedTestCases: TestCaseSummary[];
  relatedDefects: DefectSummary[];
  relatedReleases: ReleaseSummary[];
}
export interface TransitionInput {
  action: string;
  note?: string;
}

export interface PlanQuery extends PageQuery {
  projectId: string;
  keyword?: string;
  status?: PlanStatus[];
}
export interface PlanInput {
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  ownerId: string;
  requirementIds?: string[];
}
export interface PlanProgress {
  total: number;
  done: number;
  percent: number | null;
}
export interface PlanSummary extends Plan {
  ownerName: string;
  progress: PlanProgress;
}
export interface PlanDetail extends PlanSummary {
  requirements: RequirementSummary[];
  tasks: TaskSummary[];
}

export interface TaskQuery extends PageQuery {
  projectId: string;
  keyword?: string;
  status?: TaskStatus[];
  assigneeId?: string;
  planId?: string;
  overdue?: boolean;
  blocked?: boolean;
  priority?: Priority[];
  view?: 'table' | 'board';
}
export interface TaskInput {
  title: string;
  description: string;
  assigneeId?: string;
  priority: Priority;
  dueDate?: string;
  planId?: string;
  requirementId?: string;
}
export interface TaskSummary extends Task {
  assigneeName?: string;
  planName?: string;
  requirementTitle?: string;
  overdue: boolean;
}
export interface TaskDetail extends TaskSummary {
  relatedDefects: DefectSummary[];
  projectName: string;
}

export interface DefectQuery extends PageQuery {
  projectId: string;
  keyword?: string;
  severity?: DefectSeverity[];
  status?: DefectStatus[];
  assigneeId?: string;
  requirementId?: string;
  taskId?: string;
  overdue?: boolean;
}
export interface DefectInput {
  title: string;
  description: string;
  reproductionSteps: string;
  severity: DefectSeverity;
  priority: Priority;
  assigneeId?: string;
  dueDate?: string;
  requirementId?: string;
  taskId?: string;
  testExecutionId?: string;
}
export interface DefectSummary extends Defect {
  assigneeName?: string;
  reporterName: string;
  requirementTitle?: string;
  taskTitle?: string;
  overdue: boolean;
}
export interface DefectDetail extends DefectSummary {
  testExecutionNote?: string;
  testCaseTitle?: string;
  relatedExecutions: TestExecutionView[];
  projectName: string;
}

export interface TestCaseQuery extends PageQuery {
  projectId: string;
  keyword?: string;
  requirementId?: string;
  status?: TestCaseStatus;
}
export interface TestCaseInput {
  title: string;
  precondition: string;
  steps: TestStep[];
  priority: Priority;
  requirementId?: string;
  ownerId: string;
  status?: TestCaseStatus;
}
export interface TestCaseSummary extends TestCase {
  ownerName: string;
  requirementTitle?: string;
  latestResult: TestResult | null;
  executionCount: number;
  latestDefectId?: string;
}
export interface ExecutionQuery extends PageQuery {
  projectId: string;
  caseId?: string;
  result?: TestResult[];
  executorId?: string;
}
export interface ExecuteInput {
  result: TestResult;
  note: string;
  planId?: string;
  taskId?: string;
  requirementId?: string;
}
export interface TestExecutionView extends TestExecution {
  caseTitle: string;
  executorName: string;
  defectTitle?: string;
}
export interface TestCaseDetail extends TestCaseSummary {
  executions: TestExecutionView[];
}

export interface ReleaseQuery extends PageQuery {
  projectId: string;
  keyword?: string;
  kind?: ReleaseKind;
  status?: ReleaseStatus[];
  risk?: RiskLevel[];
  applicantId?: string;
}
export interface ReleaseInput {
  kind: ReleaseKind;
  title: string;
  description: string;
  risk: RiskLevel;
  plannedStart: string;
  plannedEnd: string;
  rollbackPlan: string;
  contingencyPlan?: string;
  relatedRequirementIds: string[];
  relatedTaskIds: string[];
  assignedApproverId: string;
  applicantId: string;
}
export interface ReleaseUpdateInput extends ReleaseInput {
  projectId: string;
}
export interface ReleaseSummary extends ReleaseRequest {
  applicantName: string;
  approverName: string;
  projectName: string;
}
export interface ApprovalTaskView extends ApprovalTask {
  assigneeName: string;
  applicantName: string;
}
export interface ReleaseDetail extends ReleaseSummary {
  approvalTasks: ApprovalTaskView[];
  requirements: Array<{ id: string; title: string; status: RequirementStatus }>;
  tasks: Array<{ id: string; title: string; status: TaskStatus; assigneeName?: string }>;
}

export type ApprovalTab = 'pending' | 'processed' | 'all';
export interface ApprovalQuery extends PageQuery {
  tab?: ApprovalTab;
  keyword?: string;
  projectId?: string;
}
export interface ApprovalTaskSummary extends ApprovalTask {
  requestTitle: string;
  requestKind: ReleaseKind;
  requestStatus: ReleaseStatus;
  projectId: string;
  projectName: string;
  applicantName: string;
  assigneeName: string;
  risk: RiskLevel;
  submittedAt?: string;
}
export interface ApprovalDetail {
  task: ApprovalTaskSummary;
  request: ReleaseDetail;
  history: ApprovalTaskView[];
  canAct: boolean;
  blockReason?: string;
}
export interface OpinionInput {
  opinion: string;
}

export interface AuditQuery extends PageQuery {
  actorId?: string;
  action?: string;
  objectType?: string;
  objectKeyword?: string;
  result?: AuditResult[];
  projectId?: string;
  from?: string;
  to?: string;
}
export interface ExportInput {
  filter: AuditQuery;
  reason: string;
}
export interface ExportFile {
  fileName: string;
  mimeType: string;
  content: string;
  record: AuditExportRecord;
}

export interface ReportQuery {
  projectId?: string;
  projectSetId?: string;
  from?: string;
  to?: string;
}
export interface ReportSummary {
  scopeLabel: string;
  from?: string;
  to?: string;
  hasData: boolean;
  requirements: {
    total: number;
    byStatus: Record<string, number>;
    byPriority: Record<string, number>;
  };
  plans: { total: number; byStatus: Record<string, number> };
  tasks: {
    total: number;
    done: number;
    overdue: number;
    blocked: number;
    completionRate: number | null;
    byStatus: Record<string, number>;
  };
  defects: {
    total: number;
    open: number;
    overdue: number;
    bySeverity: Record<string, number>;
    byStatus: Record<string, number>;
  };
  testing: {
    cases: number;
    executions: number;
    passed: number;
    failed: number;
    blocked: number;
    passRate: number | null;
  };
  releases: {
    total: number;
    pendingApprovals: number;
    approved: number;
    rejected: number;
    byStatus: Record<string, number>;
    avgApprovalHours: number | null;
  };
}

export type WorkbenchCardKey = 'todo' | 'tasks' | 'defects' | 'projects' | 'risks';
export interface RiskItem {
  id: string;
  label: string;
  detail: string;
  link: string;
  kind: 'overdue' | 'blocked' | 'critical-defect' | 'high-risk-release';
}
export type WorkbenchCard =
  | { key: 'todo'; title: string; count: number; items: ApprovalTaskSummary[] }
  | { key: 'tasks'; title: string; count: number; items: TaskSummary[] }
  | { key: 'defects'; title: string; count: number; items: DefectSummary[] }
  | { key: 'projects'; title: string; count: number; items: ProjectSummary[] }
  | { key: 'risks'; title: string; count: number; items: RiskItem[] };

export interface AdminUserQuery extends PageQuery {
  keyword?: string;
  orgId?: string;
  status?: UserStatus;
  roleCode?: string;
}
export interface AdminUserSummary {
  id: string;
  name: string;
  employeeNo: string;
  phone: string;
  email: string;
  orgId: string;
  orgName: string;
  roleCodes: string[];
  roleNames: string[];
  status: UserStatus;
  dataScope: DataScope;
  isAdmin: boolean;
}
export interface CreateUserInput {
  name: string;
  employeeNo: string;
  phone: string;
  email: string;
  orgId: string;
  roleCodes: string[];
}
export interface UserUpdateInput {
  name?: string;
  orgId?: string;
  status?: UserStatus;
  roleCodes?: string[];
}
export interface OrgInput {
  name: string;
  parentId?: string;
}
export interface AdminProjectUpdateInput {
  name: string;
  description: string;
  status: ProjectStatus;
  startDate: string;
  endDate: string;
}
export interface RoleConfig extends Role {
  userCount: number;
}
export interface RoleChangeInput {
  roleId: string;
  permissionCodes: string[];
  reason: string;
}
export interface SodChangeInput {
  ruleId: string;
  enabled: boolean;
  reason: string;
}
export interface AdminRoleMembersInput {
  roleCode: string;
  userIds: string[];
  reason: string;
}
export interface ChangePreview {
  title: string;
  summary: string;
  affectedUsers: Array<{ id: string; name: string }>;
  addedPermissions: string[];
  removedPermissions: string[];
  conflicts: string[];
}
export interface AdminMemberSummary {
  id: string;
  name: string;
  roleNames: string[];
  status: UserStatus;
  orgName: string;
}

export type MockFailureTarget =
  | 'requirements.list'
  | 'workbench'
  | 'workbench.todo'
  | 'workbench.tasks'
  | 'workbench.defects'
  | 'workbench.projects'
  | 'workbench.risks'
  | 'audit.list'
  | 'audit.export'
  | 'reports.summary'
  | 'projects.list'
  | 'tasks.list'
  | 'approvals.list'
  | 'random';

export interface DataSource {
  mode: DataSourceMode;
  auth: {
    listDemoIdentities(): Promise<DemoIdentity[]>;
    getSession(ref: SessionRef | null): Promise<SessionContext | null>;
    login(userId: string): Promise<SessionContext>;
    logout(ctx: SessionContext): Promise<void>;
    switchIdentity(ctx: SessionContext, targetUserId: string): Promise<SessionContext>;
  };
  projects: {
    list(ctx: SessionContext, q: ProjectQuery): Promise<PageResult<ProjectSummary>>;
    get(ctx: SessionContext, id: string): Promise<ProjectDetail>;
    update(ctx: SessionContext, id: string, input: ProjectUpdateInput): Promise<ProjectDetail>;
    members(ctx: SessionContext, id: string): Promise<ProjectMemberView[]>;
    candidates(ctx: SessionContext, id: string): Promise<ProjectMemberCandidate[]>;
    addMember(ctx: SessionContext, id: string, input: MemberInput): Promise<ProjectMemberView[]>;
    removeMember(ctx: SessionContext, id: string, userId: string): Promise<ProjectMemberView[]>;
  };
  projectSets: {
    list(ctx: SessionContext): Promise<ProjectSetSummary[]>;
    get(ctx: SessionContext, id: string): Promise<ProjectSetDetail>;
  };
  requirements: {
    list(ctx: SessionContext, q: RequirementQuery): Promise<PageResult<RequirementSummary>>;
    get(ctx: SessionContext, id: string): Promise<RequirementDetail>;
    create(ctx: SessionContext, input: RequirementInput & { projectId: string }): Promise<RequirementDetail>;
    update(ctx: SessionContext, id: string, input: RequirementInput): Promise<RequirementDetail>;
    transition(ctx: SessionContext, id: string, input: TransitionInput): Promise<RequirementDetail>;
  };
  plans: {
    list(ctx: SessionContext, q: PlanQuery): Promise<PageResult<PlanSummary>>;
    get(ctx: SessionContext, id: string): Promise<PlanDetail>;
    create(ctx: SessionContext, input: PlanInput & { projectId: string }): Promise<PlanDetail>;
    update(ctx: SessionContext, id: string, input: PlanInput): Promise<PlanDetail>;
    transition(ctx: SessionContext, id: string, input: TransitionInput): Promise<PlanDetail>;
  };
  tasks: {
    list(ctx: SessionContext, q: TaskQuery): Promise<PageResult<TaskSummary>>;
    get(ctx: SessionContext, id: string): Promise<TaskDetail>;
    create(ctx: SessionContext, input: TaskInput & { projectId: string }): Promise<TaskDetail>;
    update(ctx: SessionContext, id: string, input: TaskInput): Promise<TaskDetail>;
    assign(ctx: SessionContext, id: string, input: { assigneeId?: string }): Promise<TaskDetail>;
    transition(ctx: SessionContext, id: string, input: TransitionInput): Promise<TaskDetail>;
  };
  defects: {
    list(ctx: SessionContext, q: DefectQuery): Promise<PageResult<DefectSummary>>;
    get(ctx: SessionContext, id: string): Promise<DefectDetail>;
    create(ctx: SessionContext, input: DefectInput & { projectId: string }): Promise<DefectDetail>;
    update(ctx: SessionContext, id: string, input: DefectInput): Promise<DefectDetail>;
    transition(ctx: SessionContext, id: string, input: TransitionInput): Promise<DefectDetail>;
  };
  testing: {
    cases(ctx: SessionContext, q: TestCaseQuery): Promise<PageResult<TestCaseSummary>>;
    getCase(ctx: SessionContext, id: string): Promise<TestCaseDetail>;
    createCase(ctx: SessionContext, input: TestCaseInput & { projectId: string }): Promise<TestCaseDetail>;
    updateCase(ctx: SessionContext, id: string, input: TestCaseInput): Promise<TestCaseDetail>;
    executions(ctx: SessionContext, q: ExecutionQuery): Promise<PageResult<TestExecutionView>>;
    execute(ctx: SessionContext, caseId: string, input: ExecuteInput): Promise<TestExecutionView>;
    linkDefect(ctx: SessionContext, executionId: string, defectId: string): Promise<TestExecutionView>;
  };
  releases: {
    list(ctx: SessionContext, q: ReleaseQuery): Promise<PageResult<ReleaseSummary>>;
    get(ctx: SessionContext, id: string): Promise<ReleaseDetail>;
    create(ctx: SessionContext, input: ReleaseInput & { projectId: string }): Promise<ReleaseDetail>;
    update(ctx: SessionContext, id: string, input: ReleaseUpdateInput): Promise<ReleaseDetail>;
    submit(ctx: SessionContext, id: string): Promise<ReleaseDetail>;
    withdraw(ctx: SessionContext, id: string): Promise<ReleaseDetail>;
    cancel(ctx: SessionContext, id: string, note?: string): Promise<ReleaseDetail>;
    implement(ctx: SessionContext, id: string): Promise<ReleaseDetail>;
    resubmit(ctx: SessionContext, id: string): Promise<ReleaseDetail>;
  };
  approvals: {
    list(ctx: SessionContext, q: ApprovalQuery): Promise<PageResult<ApprovalTaskSummary>>;
    get(ctx: SessionContext, id: string): Promise<ApprovalDetail>;
    approve(ctx: SessionContext, id: string, input: OpinionInput): Promise<ApprovalDetail>;
    reject(ctx: SessionContext, id: string, input: OpinionInput): Promise<ApprovalDetail>;
  };
  audit: {
    list(ctx: SessionContext, q: AuditQuery): Promise<PageResult<AuditEvent>>;
    get(ctx: SessionContext, id: string): Promise<{ event: AuditEvent; related: AuditEvent[] }>;
    exportCsv(ctx: SessionContext, input: ExportInput): Promise<ExportFile>;
    exports(ctx: SessionContext, q: PageQuery): Promise<PageResult<AuditExportRecord>>;
  };
  reports: {
    summary(ctx: SessionContext, q: ReportQuery): Promise<ReportSummary>;
  };
  workbench: {
    card(ctx: SessionContext, key: WorkbenchCardKey): Promise<WorkbenchCard>;
  };
  admin: {
    users(ctx: SessionContext, q: AdminUserQuery): Promise<PageResult<AdminUserSummary>>;
    createUser(ctx: SessionContext, input: CreateUserInput): Promise<AdminUserSummary>;
    updateUser(ctx: SessionContext, id: string, input: UserUpdateInput): Promise<AdminUserSummary>;
    orgs(ctx: SessionContext): Promise<Organization[]>;
    createOrg(ctx: SessionContext, input: OrgInput): Promise<Organization>;
    updateOrg(ctx: SessionContext, id: string, input: OrgInput): Promise<Organization>;
    adminProjects(ctx: SessionContext): Promise<ProjectSummary[]>;
    updateAdminProject(ctx: SessionContext, id: string, input: AdminProjectUpdateInput): Promise<ProjectSummary>;
    roles(ctx: SessionContext): Promise<RoleConfig[]>;
    previewRoleChange(ctx: SessionContext, input: { roleId: string; permissionCodes: string[] }): Promise<ChangePreview>;
    updateRole(ctx: SessionContext, input: RoleChangeInput): Promise<ChangePreview>;
    sodRules(ctx: SessionContext): Promise<SodRule[]>;
    previewSodChange(ctx: SessionContext, input: { ruleId: string; enabled: boolean }): Promise<ChangePreview>;
    updateSodRule(ctx: SessionContext, input: SodChangeInput): Promise<ChangePreview>;
    adminRoleMembers(ctx: SessionContext, roleCode: string): Promise<AdminMemberSummary[]>;
    previewAdminRoleChange(
      ctx: SessionContext,
      input: { roleCode: string; userIds: string[] },
    ): Promise<ChangePreview>;
    updateAdminRoleMembers(ctx: SessionContext, input: AdminRoleMembersInput): Promise<ChangePreview>;
  };
  sensitive: {
    reveal(
      ctx: SessionContext,
      entityType: 'user',
      entityId: string,
      field: 'phone' | 'email' | 'employeeNo',
      reason?: string,
    ): Promise<{ value: string }>;
    copy(
      ctx: SessionContext,
      entityType: 'user',
      entityId: string,
      field: 'phone' | 'email' | 'employeeNo',
    ): Promise<void>;
  };
  demo: {
    reset(ctx: SessionContext): Promise<void>;
    injectFailure(ctx: SessionContext, target: MockFailureTarget): Promise<void>;
  };
}

export type { User, Project, ProjectMember, ProjectSet, ProjectStatus, ProjectRole, MockDb, Plan, PlanStatus, Task, TaskStatus, Defect, DefectStatus, DefectSeverity, TestCase, TestCaseStatus, TestExecution, TestResult, ReleaseRequest, ReleaseStatus, ReleaseKind, ReleaseStatus as ReleaseStatusType, RiskLevel, ApprovalStatus, ApprovalTask, AuditEvent, AuditExportRecord, AuditResult, Role, SodRule, Organization, Requirement, RequirementStatus, Priority };
