export type RoleDomain = 'business' | 'system' | 'security' | 'audit';
export type DataScope = 'project' | 'project_set' | 'org';
export type UserStatus = 'active' | 'disabled';

export type ProjectStatus = 'planning' | 'in_progress' | 'paused' | 'completed';

export type RequirementStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'in_progress'
  | 'testing'
  | 'released'
  | 'closed'
  | 'rejected'
  | 'cancelled';

export type Priority = 'P0' | 'P1' | 'P2' | 'P3';

export type PlanStatus = 'planned' | 'active' | 'completed' | 'cancelled';

export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done' | 'closed';

export type DefectSeverity = 'fatal' | 'serious' | 'normal' | 'minor';
export type DefectStatus =
  | 'open'
  | 'in_progress'
  | 'resolved'
  | 'verified'
  | 'closed'
  | 'reopened';

export type TestResult = 'passed' | 'failed' | 'blocked';
export type TestCaseStatus = 'active' | 'archived';

export type ReleaseKind = 'release' | 'change';
export type ReleaseStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'implemented'
  | 'cancelled';
export type RiskLevel = 'low' | 'medium' | 'high';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type AuditResult = 'success' | 'denied' | 'failure';

export interface StatusHistoryEntry {
  at: string;
  from: string | null;
  to: string;
  actorId: string;
  note?: string;
}

export interface User {
  id: string;
  name: string;
  employeeNo: string;
  phone: string;
  email: string;
  orgId: string;
  roleCodes: string[];
  status: UserStatus;
  dataScope: DataScope;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string;
  permissionCodes: string[];
  domain: RoleDomain;
  builtIn: boolean;
  lockedPermissions: boolean;
}

export interface SodRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  configurable: boolean;
  lockedReason?: string;
}

export interface Organization {
  id: string;
  name: string;
  parentId?: string;
}

export interface ProjectSet {
  id: string;
  code: string;
  name: string;
  description: string;
  managerId: string;
  projectIds: string[];
}

export interface Project {
  id: string;
  code: string;
  name: string;
  description: string;
  status: ProjectStatus;
  managerId: string;
  setIds: string[];
  startDate: string;
  endDate: string;
  createdAt: string;
}

export type ProjectRole =
  | 'project_manager'
  | 'product'
  | 'developer'
  | 'tester'
  | 'release'
  | 'viewer';

export interface ProjectMember {
  projectId: string;
  userId: string;
  projectRole: ProjectRole;
}

export interface Requirement {
  id: string;
  projectId: string;
  title: string;
  description: string;
  acceptanceCriteria: string;
  priority: Priority;
  status: RequirementStatus;
  ownerId: string;
  creatorId: string;
  planId?: string;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusHistoryEntry[];
}

export interface Plan {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  status: PlanStatus;
  ownerId: string;
  requirementIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  projectId: string;
  planId?: string;
  requirementId?: string;
  title: string;
  description: string;
  assigneeId?: string;
  status: TaskStatus;
  priority: Priority;
  dueDate?: string;
  blockedReason?: string;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusHistoryEntry[];
}

export interface Defect {
  id: string;
  projectId: string;
  requirementId?: string;
  taskId?: string;
  testExecutionId?: string;
  title: string;
  description: string;
  reproductionSteps: string;
  severity: DefectSeverity;
  priority: Priority;
  status: DefectStatus;
  assigneeId?: string;
  reporterId: string;
  dueDate?: string;
  resolution?: string;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusHistoryEntry[];
}

export interface TestStep {
  step: string;
  expected: string;
}

export interface TestCase {
  id: string;
  projectId: string;
  requirementId?: string;
  title: string;
  precondition: string;
  steps: TestStep[];
  priority: Priority;
  status: TestCaseStatus;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestExecution {
  id: string;
  caseId: string;
  projectId: string;
  requirementId?: string;
  planId?: string;
  taskId?: string;
  result: TestResult;
  note: string;
  executorId: string;
  executedAt: string;
  defectId?: string;
}

export interface ReleaseRequest {
  id: string;
  kind: ReleaseKind;
  projectId: string;
  title: string;
  description: string;
  risk: RiskLevel;
  plannedStart: string;
  plannedEnd: string;
  rollbackPlan: string;
  contingencyPlan?: string;
  relatedRequirementIds: string[];
  relatedTaskIds: string[];
  status: ReleaseStatus;
  applicantId: string;
  assignedApproverId: string;
  approvalRound: number;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
  timeline: StatusHistoryEntry[];
}

export interface ApprovalTask {
  id: string;
  requestId: string;
  round: number;
  assigneeId: string;
  applicantId: string;
  status: ApprovalStatus;
  opinion?: string;
  actedAt?: string;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  at: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  action: string;
  objectType: string;
  objectId: string;
  objectLabel: string;
  projectId?: string;
  result: AuditResult;
  summary: string;
  correlationId?: string;
  detail?: Record<string, string>;
}

export interface AuditExportRecord {
  id: string;
  exporterId: string;
  exporterName: string;
  exportedAt: string;
  format: 'csv';
  filter: Record<string, string>;
  reason: string;
  recordCount: number;
  fileName: string;
}

export interface SessionRecord {
  sessionId: string;
  userId: string;
  valid: boolean;
  createdAt: string;
}

export interface MockDb {
  meta: {
    schemaVersion: number;
    seedVersion: number;
    baseDate: string;
    lastResetAt?: string;
    lastResetActor?: string;
  };
  users: User[];
  roles: Role[];
  sodRules: SodRule[];
  orgs: Organization[];
  projectSets: ProjectSet[];
  projects: Project[];
  projectMembers: ProjectMember[];
  requirements: Requirement[];
  plans: Plan[];
  tasks: Task[];
  defects: Defect[];
  testCases: TestCase[];
  testExecutions: TestExecution[];
  releases: ReleaseRequest[];
  approvalTasks: ApprovalTask[];
  auditEvents: AuditEvent[];
  auditExports: AuditExportRecord[];
  sessions: SessionRecord[];
}
