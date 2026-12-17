import type {
  ApprovalTaskSummary,
  DefectDetail,
  DefectSummary,
  ExecutionQuery,
  PlanDetail,
  PlanProgress,
  PlanSummary,
  ProjectMemberView,
  ProjectSummary,
  ReleaseDetail,
  ReleaseSummary,
  ReportQuery,
  ReportSummary,
  RequirementDetail,
  RequirementQuery,
  RequirementSummary,
  TaskDetail,
  TaskQuery,
  TaskSummary,
  TestCaseDetail,
  TestCaseSummary,
  TestExecutionView,
} from '../data/contracts';
import { defaultDataScope, homeFor, permissionName, roleDomain } from './roles';
import { ADMIN_DOMAIN_BY_ROLE, ROLE_DEFINITIONS } from './roles';
import type {
  ApprovalTask,
  AuditEvent,
  Defect,
  MockDb,
  Plan,
  Project,
  ProjectMember,
  ReleaseRequest,
  Requirement,
  Task,
  TestCase,
  TestExecution,
  User,
} from './types';
import {
  APPROVAL_STATUS_LABELS,
  DEFECT_SEVERITY_LABELS,
  DEFECT_STATUS_LABELS,
  PLAN_STATUS_LABELS,
  PRIORITY_LABELS,
  RELEASE_KIND_LABELS,
  RELEASE_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  RELEASE_STATUS_LABELS as RELEASE_LABELS,
} from './format';

export function userName(db: MockDb, id: string | undefined): string | undefined {
  if (!id) return undefined;
  return db.users.find((u) => u.id === id)?.name;
}

export function userById(db: MockDb, id: string | undefined): User | undefined {
  return id ? db.users.find((u) => u.id === id) : undefined;
}

export function projectById(db: MockDb, id: string | undefined): Project | undefined {
  return id ? db.projects.find((p) => p.id === id) : undefined;
}

export function projectName(db: MockDb, id: string | undefined): string {
  return projectById(db, id)?.name ?? '—';
}

export function roleNameMap(db: MockDb): Map<string, string> {
  return new Map(db.roles.map((r) => [r.code, r.name]));
}

export function roleNamesFor(db: MockDb, roleCodes: string[]): string[] {
  const map = roleNameMap(db);
  return roleCodes.map((code) => map.get(code) ?? ROLE_DEFINITIONS.find((r) => r.code === code)?.name ?? code);
}

export function resolvePermissions(db: MockDb, roleCodes: string[]): string[] {
  const perms = new Set<string>();
  for (const code of roleCodes) {
    const role = db.roles.find((r) => r.code === code);
    if (role) {
      role.lockedPermissions && role.domain !== 'business'
        ? role.permissionCodes.forEach((p) => perms.add(p))
        : role.permissionCodes.forEach((p) => perms.add(p));
    }
  }
  return [...perms];
}

export function isBusinessUser(user: Pick<User, 'roleCodes'>): boolean {
  return user.roleCodes.some((code) => {
    const role = ROLE_DEFINITIONS.find((r) => r.code === code);
    return role ? role.domain === 'business' : false;
  });
}

export function adminDomainForUser(user: Pick<User, 'roleCodes'>): 'system' | 'security' | 'audit' | undefined {
  for (const code of user.roleCodes) {
    const domain = ADMIN_DOMAIN_BY_ROLE[code];
    if (domain) return domain;
  }
  return undefined;
}

export function accessibleProjectIds(db: MockDb, user: User): string[] {
  if (!isBusinessUser(user)) return [];
  const memberProjectIds = db.projectMembers.filter((m) => m.userId === user.id).map((m) => m.projectId);
  const setIds = db.projectSets.filter((s) => s.managerId === user.id).map((s) => s.id);
  const setProjectIds = db.projects.filter((p) => p.setIds.some((id) => setIds.includes(id))).map((p) => p.id);
  return [...new Set([...memberProjectIds, ...setProjectIds])].sort();
}

export function accessibleProjectSetIds(db: MockDb, user: User): string[] {
  if (!user.roleCodes.includes('pmo') && !user.roleCodes.includes('viewer')) {
    // 其他业务角色也可查看项目集只读汇总，范围为其可访问项目所在项目集
  }
  const projectIds = new Set(accessibleProjectIds(db, user));
  return db.projectSets
    .filter((s) => s.managerId === user.id || s.projectIds.some((pid) => projectIds.has(pid)))
    .map((s) => s.id)
    .sort();
}

export function buildSessionContext(db: MockDb, sessionId: string, userId: string) {
  const user = db.users.find((u) => u.id === userId);
  if (!user || user.status !== 'active') return null;
  const permissions = resolvePermissions(db, user.roleCodes);
  const roleNames = roleNamesFor(db, user.roleCodes);
  const adminDomain = adminDomainForUser(user);
  const domain = roleDomain(user.roleCodes);
  const dataScope = adminDomain ? 'org' : defaultDataScope(user.roleCodes);
  const accessible = accessibleProjectIds(db, user);
  const sets = accessibleProjectSetIds(db, user);
  return {
    sessionId,
    userId: user.id,
    displayName: user.name,
    roleCodes: user.roleCodes,
    roleNames,
    permissions,
    dataScope,
    ...(adminDomain ? { adminDomain } : {}),
    home: domain && domain !== 'business' ? homeFor(user.roleCodes) : homeFor(user.roleCodes),
    demo: true as const,
    accessibleProjectIds: accessible,
    accessibleProjectSetIds: sets,
  };
}

export function normalizePagination(q: { page?: number; pageSize?: number }): { page: number; pageSize: number } {
  const allowed = [10, 20, 50];
  const rawSize = q.pageSize ?? 10;
  const pageSize = allowed.includes(rawSize) ? rawSize : 10;
  const rawPage = q.page ?? 1;
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.trunc(rawPage) : 1;
  return { page, pageSize };
}

export function paginate<T>(items: T[], q: { page?: number; pageSize?: number }) {
  const { page, pageSize } = normalizePagination(q);
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}

export function isTaskOverdue(task: Pick<Task, 'dueDate' | 'status'>, nowIso: string): boolean {
  if (!task.dueDate) return false;
  if (task.status === 'done' || task.status === 'closed') return false;
  const due = new Date(`${task.dueDate}T23:59:59`).getTime();
  return due < new Date(nowIso).getTime();
}

export function isDefectOverdue(defect: Pick<Defect, 'dueDate' | 'status'>, nowIso: string): boolean {
  if (!defect.dueDate) return false;
  if (defect.status === 'closed') return false;
  const due = new Date(`${defect.dueDate}T23:59:59`).getTime();
  return due < new Date(nowIso).getTime();
}

export function computePlanProgress(plan: Plan, tasks: Task[]): PlanProgress {
  const planTasks = tasks.filter((t) => t.planId === plan.id);
  if (planTasks.length === 0) return { total: 0, done: 0, percent: null };
  const done = planTasks.filter((t) => t.status === 'done' || t.status === 'closed').length;
  return { total: planTasks.length, done, percent: Math.round((done / planTasks.length) * 1000) / 10 };
}

export function testStats(executions: TestExecution[]) {
  const passed = executions.filter((e) => e.result === 'passed').length;
  const failed = executions.filter((e) => e.result === 'failed').length;
  const blocked = executions.filter((e) => e.result === 'blocked').length;
  const total = passed + failed + blocked;
  return { passed, failed, blocked, total, passRate: total === 0 ? null : Math.round((passed / total) * 1000) / 10 };
}

export function defectStats(defects: Defect[], nowIso: string) {
  return {
    total: defects.length,
    open: defects.filter((d) => d.status !== 'closed').length,
    overdue: defects.filter((d) => isDefectOverdue(d, nowIso)).length,
  };
}

export function taskSummary(db: MockDb, task: Task, nowIso: string): TaskSummary {
  const plan = task.planId ? db.plans.find((p) => p.id === task.planId) : undefined;
  const req = task.requirementId ? db.requirements.find((r) => r.id === task.requirementId) : undefined;
  const assigneeName = userName(db, task.assigneeId);
  return {
    ...task,
    ...(assigneeName ? { assigneeName } : {}),
    ...(plan ? { planName: plan.name } : {}),
    ...(req ? { requirementTitle: req.title } : {}),
    overdue: isTaskOverdue(task, nowIso),
  };
}

export function defectSummary(db: MockDb, defect: Defect, nowIso: string): DefectSummary {
  const req = defect.requirementId ? db.requirements.find((r) => r.id === defect.requirementId) : undefined;
  const task = defect.taskId ? db.tasks.find((t) => t.id === defect.taskId) : undefined;
  const assigneeName = userName(db, defect.assigneeId);
  return {
    ...defect,
    ...(assigneeName ? { assigneeName } : {}),
    reporterName: userName(db, defect.reporterId) ?? '—',
    ...(req ? { requirementTitle: req.title } : {}),
    ...(task ? { taskTitle: task.title } : {}),
    overdue: isDefectOverdue(defect, nowIso),
  };
}

export function requirementSummary(db: MockDb, req: Requirement): RequirementSummary {
  const plan = req.planId ? db.plans.find((p) => p.id === req.planId) : undefined;
  return {
    ...req,
    ownerName: userName(db, req.ownerId) ?? '—',
    ...(plan ? { planName: plan.name } : {}),
  };
}

export function planSummary(db: MockDb, plan: Plan): PlanSummary {
  return {
    ...plan,
    ownerName: userName(db, plan.ownerId) ?? '—',
    progress: computePlanProgress(plan, db.tasks),
  };
}

export function executionView(db: MockDb, execution: TestExecution): TestExecutionView {
  const testCase = db.testCases.find((c) => c.id === execution.caseId);
  const defect = execution.defectId ? db.defects.find((d) => d.id === execution.defectId) : undefined;
  return {
    ...execution,
    caseTitle: testCase?.title ?? '—',
    executorName: userName(db, execution.executorId) ?? '—',
    ...(defect ? { defectTitle: defect.title } : {}),
  };
}

export function testCaseSummary(db: MockDb, testCase: TestCase): TestCaseSummary {
  const executions = db.testExecutions
    .filter((e) => e.caseId === testCase.id)
    .sort((a, b) => b.executedAt.localeCompare(a.executedAt) || b.id.localeCompare(a.id, 'en', { numeric: true }));
  const latest = executions[0];
  const req = testCase.requirementId ? db.requirements.find((r) => r.id === testCase.requirementId) : undefined;
  return {
    ...testCase,
    ownerName: userName(db, testCase.ownerId) ?? '—',
    ...(req ? { requirementTitle: req.title } : {}),
    latestResult: latest?.result ?? null,
    executionCount: executions.length,
    ...(latest?.defectId ? { latestDefectId: latest.defectId } : {}),
  };
}

export function projectSummary(db: MockDb, project: Project, userId: string): ProjectSummary {
  const membership = db.projectMembers.find((m) => m.projectId === project.id && m.userId === userId);
  const sets = db.projectSets.filter((s) => project.setIds.includes(s.id));
  const myProjectRole = membership?.projectRole ?? (project.managerId === userId ? 'project_manager' : null);
  return {
    ...project,
    myProjectRole,
    memberCount: db.projectMembers.filter((m) => m.projectId === project.id).length,
    setNames: sets.map((s) => s.name),
  };
}

export function projectMemberView(db: MockDb, member: ProjectMember): ProjectMemberView {
  const user = db.users.find((u) => u.id === member.userId);
  const org = user ? db.orgs.find((o) => o.id === user.orgId) : undefined;
  return {
    projectId: member.projectId,
    userId: member.userId,
    name: user?.name ?? '—',
    projectRole: member.projectRole,
    roleCodes: user?.roleCodes ?? [],
    roleNames: user ? roleNamesFor(db, user.roleCodes) : [],
    orgName: org?.name ?? '—',
    employeeNo: user ? `${user.employeeNo.slice(0, 2)}****${user.employeeNo.slice(-2)}` : '—',
    phone: user ? `${user.phone.slice(0, 3)}****${user.phone.slice(-4)}` : '—',
    email: user ? `${user.email.slice(0, 1)}***${user.email.slice(user.email.indexOf('@'))}` : '—',
    status: user?.status ?? 'disabled',
  };
}

export function releaseSummary(db: MockDb, release: ReleaseRequest): ReleaseSummary {
  return {
    ...release,
    applicantName: userName(db, release.applicantId) ?? '—',
    approverName: userName(db, release.assignedApproverId) ?? '—',
    projectName: projectName(db, release.projectId),
  };
}

export function approvalTaskSummary(db: MockDb, task: ApprovalTask): ApprovalTaskSummary | null {
  const request = db.releases.find((r) => r.id === task.requestId);
  if (!request) return null;
  return {
    ...task,
    requestTitle: request.title,
    requestKind: request.kind,
    requestStatus: request.status,
    projectId: request.projectId,
    projectName: projectName(db, request.projectId),
    applicantName: userName(db, task.applicantId) ?? '—',
    assigneeName: userName(db, task.assigneeId) ?? '—',
    risk: request.risk,
    ...(request.submittedAt ? { submittedAt: request.submittedAt } : {}),
  };
}

export function approvalTaskView(db: MockDb, task: ApprovalTask) {
  return {
    ...task,
    assigneeName: userName(db, task.assigneeId) ?? '—',
    applicantName: userName(db, task.applicantId) ?? '—',
  };
}

export function releaseDetail(db: MockDb, release: ReleaseRequest): ReleaseDetail {
  const summary = releaseSummary(db, release);
  return {
    ...summary,
    approvalTasks: db.approvalTasks
      .filter((t) => t.requestId === release.id)
      .sort((a, b) => a.round - b.round || a.createdAt.localeCompare(b.createdAt))
      .map((t) => approvalTaskView(db, t)),
    requirements: release.relatedRequirementIds
      .map((id) => db.requirements.find((r) => r.id === id))
      .filter((r): r is Requirement => !!r)
      .map((r) => ({ id: r.id, title: r.title, status: r.status })),
    tasks: release.relatedTaskIds
      .map((id) => db.tasks.find((t) => t.id === id))
      .filter((t): t is Task => !!t)
      .map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        ...(t.assigneeId ? { assigneeName: userName(db, t.assigneeId) } : {}),
      })),
  };
}

export function requirementDetail(db: MockDb, req: Requirement, nowIso: string): RequirementDetail {
  return {
    ...requirementSummary(db, req),
    relatedTasks: db.tasks
      .filter((t) => t.requirementId === req.id)
      .map((t) => taskSummary(db, t, nowIso)),
    relatedTestCases: db.testCases
      .filter((c) => c.requirementId === req.id)
      .map((c) => testCaseSummary(db, c)),
    relatedDefects: db.defects
      .filter((d) => d.requirementId === req.id)
      .map((d) => defectSummary(db, d, nowIso)),
    relatedReleases: db.releases
      .filter((r) => r.relatedRequirementIds.includes(req.id))
      .map((r) => releaseSummary(db, r)),
  };
}

export function planDetail(db: MockDb, plan: Plan, nowIso: string): PlanDetail {
  const requirementIds = new Set(plan.requirementIds);
  db.requirements.filter((r) => r.planId === plan.id).forEach((r) => requirementIds.add(r.id));
  return {
    ...planSummary(db, plan),
    requirements: [...requirementIds]
      .map((id) => db.requirements.find((r) => r.id === id))
      .filter((r): r is Requirement => !!r)
      .map((r) => requirementSummary(db, r)),
    tasks: db.tasks
      .filter((t) => t.planId === plan.id)
      .map((t) => taskSummary(db, t, nowIso)),
  };
}

export function taskDetail(db: MockDb, task: Task, nowIso: string): TaskDetail {
  return {
    ...taskSummary(db, task, nowIso),
    relatedDefects: db.defects
      .filter((d) => d.taskId === task.id)
      .map((d) => defectSummary(db, d, nowIso)),
    projectName: projectName(db, task.projectId),
  };
}

export function defectDetail(db: MockDb, defect: Defect, nowIso: string): DefectDetail {
  const execution = defect.testExecutionId
    ? db.testExecutions.find((e) => e.id === defect.testExecutionId)
    : undefined;
  const testCase = execution ? db.testCases.find((c) => c.id === execution.caseId) : undefined;
  return {
    ...defectSummary(db, defect, nowIso),
    ...(execution ? { testExecutionNote: execution.note } : {}),
    ...(testCase ? { testCaseTitle: testCase.title } : {}),
    relatedExecutions: db.testExecutions
      .filter((e) => e.defectId === defect.id || e.id === defect.testExecutionId)
      .map((e) => executionView(db, e)),
    projectName: projectName(db, defect.projectId),
  };
}

export function testCaseDetail(db: MockDb, testCase: TestCase): TestCaseDetail {
  return {
    ...testCaseSummary(db, testCase),
    executions: db.testExecutions
      .filter((e) => e.caseId === testCase.id)
      .sort((a, b) => b.executedAt.localeCompare(a.executedAt) || b.id.localeCompare(a.id, 'en', { numeric: true }))
      .map((e) => executionView(db, e)),
  };
}

export function inDateRange(iso: string, from?: string, to?: string): boolean {
  const day = iso.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function filterAuditEvents(db: MockDb, query: {
  actorId?: string;
  action?: string;
  objectType?: string;
  objectKeyword?: string;
  result?: string[];
  projectId?: string;
  from?: string;
  to?: string;
}): AuditEvent[] {
  const keyword = query.objectKeyword?.trim().toLowerCase();
  return db.auditEvents
    .filter((event) => {
      if (query.actorId && event.actorId !== query.actorId) return false;
      if (query.action && event.action !== query.action) return false;
      if (query.objectType && event.objectType !== query.objectType) return false;
      if (query.result && query.result.length > 0 && !query.result.includes(event.result)) return false;
      if (query.projectId && event.projectId !== query.projectId) return false;
      if (query.from && event.at.slice(0, 10) < query.from) return false;
      if (query.to && event.at.slice(0, 10) > query.to) return false;
      if (keyword) {
        const text = `${event.objectId} ${event.objectLabel} ${event.id}`.toLowerCase();
        if (!text.includes(keyword)) return false;
      }
      return true;
    })
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
}

export function aggregateReport(
  db: MockDb,
  q: ReportQuery,
  nowIso: string,
  accessibleIds: string[],
  accessibleSetIds: string[],
): ReportSummary {
  let scopeProjectIds: string[];
  let scopeLabel = '全部授权项目';
  if (q.projectId) {
    scopeProjectIds = accessibleIds.includes(q.projectId) ? [q.projectId] : [];
    scopeLabel = projectName(db, q.projectId);
  } else if (q.projectSetId) {
    if (!accessibleSetIds.includes(q.projectSetId)) {
      scopeProjectIds = [];
    } else {
      const set = db.projectSets.find((s) => s.id === q.projectSetId);
      scopeProjectIds = (set?.projectIds ?? []).filter((id) => accessibleIds.includes(id));
    }
    scopeLabel = db.projectSets.find((s) => s.id === q.projectSetId)?.name ?? '—';
  } else {
    scopeProjectIds = accessibleIds;
  }
  const projectSet = new Set(scopeProjectIds);
  const from = q.from;
  const to = q.to;
  const dateOk = (iso: string) => inDateRange(iso, from, to);

  const requirements = db.requirements.filter(
    (r) => projectSet.has(r.projectId) && dateOk(r.createdAt),
  );
  const plans = db.plans.filter((p) => projectSet.has(p.projectId) && dateOk(p.createdAt));
  const tasks = db.tasks.filter((t) => projectSet.has(t.projectId) && dateOk(t.createdAt));
  const defects = db.defects.filter((d) => projectSet.has(d.projectId) && dateOk(d.createdAt));
  const cases = db.testCases.filter((c) => projectSet.has(c.projectId) && dateOk(c.createdAt));
  const executions = db.testExecutions.filter((e) => projectSet.has(e.projectId) && dateOk(e.executedAt));
  const releases = db.releases.filter((r) => projectSet.has(r.projectId) && dateOk(r.createdAt));

  const countBy = <T, K extends string>(items: T[], key: (item: T) => K): Record<string, number> => {
    const result: Record<string, number> = {};
    for (const item of items) {
      const k = key(item);
      result[k] = (result[k] ?? 0) + 1;
    }
    return result;
  };

  const taskDone = tasks.filter((t) => t.status === 'done' || t.status === 'closed').length;
  const tasksOverdue = tasks.filter((t) => isTaskOverdue(t, nowIso)).length;
  const tasksBlocked = tasks.filter((t) => t.status === 'blocked').length;
  const tStats = testStats(executions);
  const dStats = defectStats(defects, nowIso);

  const approvalDiffHours: number[] = [];
  for (const task of db.approvalTasks) {
    if (task.status !== 'approved' && task.status !== 'rejected') continue;
    if (!task.actedAt) continue;
    const release = db.releases.find((r) => r.id === task.requestId);
    if (!release || !projectSet.has(release.projectId) || !dateOk(release.createdAt)) continue;
    if (!release.submittedAt) continue;
    const hours = (new Date(task.actedAt).getTime() - new Date(release.submittedAt).getTime()) / 3600000;
    if (Number.isFinite(hours) && hours >= 0) approvalDiffHours.push(hours);
  }
  const avgApprovalHours =
    approvalDiffHours.length === 0
      ? null
      : Math.round((approvalDiffHours.reduce((a, b) => a + b, 0) / approvalDiffHours.length) * 10) / 10;

  const hasData =
    requirements.length + plans.length + tasks.length + defects.length + cases.length + executions.length + releases.length >
    0;

  return {
    scopeLabel,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    hasData,
    requirements: {
      total: requirements.length,
      byStatus: countBy(requirements, (r) => r.status),
      byPriority: countBy(requirements, (r) => r.priority),
    },
    plans: {
      total: plans.length,
      byStatus: countBy(plans, (p) => p.status),
    },
    tasks: {
      total: tasks.length,
      done: taskDone,
      overdue: tasksOverdue,
      blocked: tasksBlocked,
      completionRate: tasks.length === 0 ? null : Math.round((taskDone / tasks.length) * 1000) / 10,
      byStatus: countBy(tasks, (t) => t.status),
    },
    defects: {
      total: defects.length,
      open: dStats.open,
      overdue: dStats.overdue,
      bySeverity: countBy(defects, (d) => d.severity),
      byStatus: countBy(defects, (d) => d.status),
    },
    testing: {
      cases: cases.length,
      executions: executions.length,
      passed: tStats.passed,
      failed: tStats.failed,
      blocked: tStats.blocked,
      passRate: tStats.passRate,
    },
    releases: {
      total: releases.length,
      pendingApprovals: releases.filter((r) => r.status === 'pending_approval').length,
      approved: releases.filter((r) => r.status === 'approved' || r.status === 'implemented').length,
      rejected: releases.filter((r) => r.status === 'rejected').length,
      byStatus: countBy(releases, (r) => r.status),
      avgApprovalHours,
    },
  };
}

export const LABEL_HELPERS = {
  requirementStatus: REQUIREMENT_STATUS_LABELS,
  priority: PRIORITY_LABELS,
  planStatus: PLAN_STATUS_LABELS,
  taskStatus: TASK_STATUS_LABELS,
  defectStatus: DEFECT_STATUS_LABELS,
  severity: DEFECT_SEVERITY_LABELS,
  releaseStatus: RELEASE_LABELS,
  releaseKind: RELEASE_KIND_LABELS,
  approvalStatus: APPROVAL_STATUS_LABELS,
  permissionName,
};

export function requireUserName(db: MockDb, id: string | undefined): string {
  return userName(db, id) ?? '—';
}
