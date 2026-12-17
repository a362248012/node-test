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
  PageResult,
  PlanDetail,
  PlanInput,
  PlanQuery,
  PlanSummary,
  ProjectDetail,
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
  TestCaseSummary as TestCaseSummaryType,
  UserUpdateInput,
  WorkbenchCard,
  WorkbenchCardKey,
} from '../contracts';
import { ApiError } from '../errors';
import {
  aggregateReport,
  approvalTaskSummary,
  approvalTaskView,
  buildSessionContext,
  defectDetail,
  defectSummary,
  executionView,
  filterAuditEvents,
  isBusinessUser,
  paginate,
  planDetail,
  planSummary,
  projectMemberView,
  projectName,
  projectSummary,
  releaseDetail,
  releaseSummary,
  requirementDetail,
  requirementSummary,
  roleNamesFor,
  taskDetail,
  taskSummary,
  testCaseDetail,
  testCaseSummary,
  userName,
  userById,
} from '../../domain/selectors';
import {
  buildAuditCsv,
  buildAuditExportFileName,
  filterSummaryRecord,
  objectTypeLabel,
} from '../../domain/auditCsv';
import {
  DEFECT_STATUS_LABELS,
  PLAN_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  TEST_RESULT_LABELS,
  auditActionLabel,
  labelOf,
} from '../../domain/format';
import type { AuditEvent, AuditExportRecord, Defect, MockDb, Plan, ReleaseRequest, Requirement, Task, TestCase, TestExecution, User } from '../../domain/types';
import {
  hasMutuallyExclusiveRoles,
  isSodEnabled,
} from '../../domain/sod';
import {
  DEMO_IDENTITY_META,
  defaultDataScope,
  homeFor,
  permissionName,
  PERMISSIONS,
} from '../../domain/roles';
import {
  canAccessProject,
  canAccessProjectSet,
  hasAnyPermission,
  hasPermission,
} from '../../domain/permissions';
import { SENSITIVE_FIELD_LABELS, maskEmployeeNo, maskEmail, maskPhone, type SensitiveField } from '../../domain/masking';
import {
  findDefectAction,
  findPlanAction,
  findRequirementAction,
  findTaskAction,
} from '../../domain/stateMachines';
import {
  validateDefectInput,
  validateDefectResolve,
  validateExportInput,
  validateOpinion,
  validatePlanInput,
  validateReason,
  validateReleaseInput,
  validateRequirementInput,
  validateTaskBlock,
  validateTaskInput,
  validateTestCaseInput,
  validateUserUpdateInput,
  type ValidationResult,
} from '../../domain/validation';
import {
  FailureInjector,
} from './failureInjection';
import {
  MockStore,
  appendAuditToDb,
  deepClone,
  getDefaultSessionStorage,
  getDefaultStorage,
  localIsoString,
  nextIdFrom,
  type StorageLike,
} from './store';

export interface MockDataSourceOptions {
  storage?: StorageLike;
  failureStorage?: StorageLike;
  now?: () => Date;
  latencyMs?: number;
  baseDate?: string;
  store?: MockStore;
}

interface Resolved {
  ctx: SessionContext;
  user: User;
}

type AuditFields = Pick<AuditEvent, 'action' | 'objectType' | 'objectId' | 'objectLabel'> &
  Partial<Pick<AuditEvent, 'projectId' | 'summary' | 'detail' | 'result' | 'correlationId'>>;

const MANAGEMENT_PERMISSION = (code: string) => code.startsWith('admin:') || code.startsWith('audit:');

export function createMockDataSource(options: MockDataSourceOptions = {}): DataSource {
  return new MockDataSource(options);
}

export class MockDataSource implements DataSource {
  readonly mode = 'mock' as const;
  readonly store: MockStore;
  private readonly injector: FailureInjector;
  private readonly latencyMs: number;

  constructor(options: MockDataSourceOptions = {}) {
    this.store = options.store ?? new MockStore({
      storage: options.storage ?? getDefaultStorage(),
      now: options.now,
      baseDate: options.baseDate,
    });
    this.injector = new FailureInjector(options.failureStorage ?? getDefaultSessionStorage());
    const envLatency = Number(import.meta.env?.VITE_MOCK_LATENCY_MS ?? '200');
    this.latencyMs =
      options.latencyMs ?? (Number.isFinite(envLatency) && envLatency >= 0 ? Math.min(envLatency, 1000) : 200);
  }

  private async run<T>(fn: () => T): Promise<T> {
    if (this.latencyMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, this.latencyMs));
    }
    return fn();
  }

  private nowIso(): string {
    return localIsoString(this.store.now());
  }

  private maybeFail(target: string, aliases: string[] = []): void {
    if (this.injector.consume(target, aliases)) {
      throw new ApiError('SERVICE_UNAVAILABLE', '服务暂时不可用，请稍后重试');
    }
  }

  private resolve(ctx: SessionContext | null | undefined): Resolved {
    if (!ctx) throw new ApiError('UNAUTHENTICATED', '登录状态已失效，请重新登录');
    const db = this.store.db;
    const session = db.sessions.find(
      (s) => s.sessionId === ctx.sessionId && s.userId === ctx.userId && s.valid,
    );
    if (!session) throw new ApiError('UNAUTHENTICATED', '登录状态已失效，请重新登录');
    const user = db.users.find((u) => u.id === ctx.userId);
    if (!user || user.status !== 'active') throw new ApiError('UNAUTHENTICATED', '登录状态已失效，请重新登录');
    const resolvedCtx = buildSessionContext(db, ctx.sessionId, ctx.userId) as SessionContext | null;
    if (!resolvedCtx) throw new ApiError('UNAUTHENTICATED', '登录状态已失效，请重新登录');
    return { ctx: resolvedCtx, user };
  }

  private actorOf(r: Resolved) {
    return {
      actorId: r.user.id,
      actorName: r.user.name,
      actorRole: r.ctx.roleNames.join('/') || '—',
    };
  }

  private actorOfUser(db: MockDb, user: User) {
    return {
      actorId: user.id,
      actorName: user.name,
      actorRole: roleNamesFor(db, user.roleCodes).join('/') || '—',
    };
  }

  private event(r: Resolved, fields: AuditFields): Omit<AuditEvent, 'id'> {
    return {
      ...this.actorOf(r),
      at: this.nowIso(),
      result: 'success',
      summary: fields.summary ?? `${auditActionLabel(fields.action)} ${fields.objectId}`,
      ...fields,
    };
  }

  private deny(
    r: Resolved,
    fields: AuditFields & { code?: 'FORBIDDEN' | 'SOD_VIOLATION'; message?: string },
  ): never {
    this.store.appendAudit({
      ...this.actorOf(r),
      at: this.nowIso(),
      result: 'denied',
      summary: fields.summary ?? `${auditActionLabel(fields.action)} 被拒绝：无权限`,
      detail: fields.detail,
      action: fields.action,
      objectType: fields.objectType,
      objectId: fields.objectId,
      objectLabel: fields.objectLabel,
      ...(fields.projectId ? { projectId: fields.projectId } : {}),
    } as Omit<AuditEvent, 'id'>);
    throw new ApiError(fields.code ?? 'FORBIDDEN', fields.message ?? '没有执行该操作的权限');
  }

  private failWithAudit(
    r: Resolved,
    fields: AuditFields,
    error: ApiError,
  ): never {
    this.store.appendAudit({
      ...this.actorOf(r),
      at: this.nowIso(),
      result: 'failure',
      summary: fields.summary ?? `${auditActionLabel(fields.action)} 失败`,
      detail: fields.detail,
      action: fields.action,
      objectType: fields.objectType,
      objectId: fields.objectId,
      objectLabel: fields.objectLabel,
      ...(fields.projectId ? { projectId: fields.projectId } : {}),
    } as Omit<AuditEvent, 'id'>);
    throw error;
  }

  private requirePermission(
    r: Resolved,
    code: string,
    fields: AuditFields,
  ): void {
    if (!hasPermission(r.ctx, code)) {
      this.deny(r, {
        ...fields,
        summary: fields.summary ?? `当前身份缺少「${permissionName(code)}」权限`,
      });
    }
  }

  private requireProjectAccess(
    r: Resolved,
    projectId: string,
    fields: AuditFields,
  ): void {
    if (!canAccessProject(r.ctx, projectId)) {
      this.deny(r, {
        ...fields,
        action: fields.action || 'auth.denied',
        summary: '拒绝访问未授权项目（不泄露项目信息）',
        message: '无权访问该项目',
      });
    }
  }

  private validationError(
    r: Resolved,
    fields: AuditFields,
    result: ValidationResult,
    message = '输入内容校验未通过',
  ): never {
    const error = new ApiError('VALIDATION_FAILED', message, { fieldErrors: result.fieldErrors });
    this.store.appendAudit({
      ...this.actorOf(r),
      at: this.nowIso(),
      result: 'failure',
      summary: fields.summary ?? `${auditActionLabel(fields.action)} 校验失败`,
      detail: fields.detail,
      action: fields.action,
      objectType: fields.objectType,
      objectId: fields.objectId,
      objectLabel: fields.objectLabel,
      ...(fields.projectId ? { projectId: fields.projectId } : {}),
    });
    throw error;
  }

  private conflict(
    r: Resolved,
    fields: AuditFields,
    message: string,
  ): never {
    const error = new ApiError('CONFLICT', message);
    this.store.appendAudit({
      ...this.actorOf(r),
      at: this.nowIso(),
      result: 'failure',
      summary: fields.summary ?? `${auditActionLabel(fields.action)} 冲突：${message}`,
      detail: fields.detail,
      action: fields.action,
      objectType: fields.objectType,
      objectId: fields.objectId,
      objectLabel: fields.objectLabel,
      ...(fields.projectId ? { projectId: fields.projectId } : {}),
    });
    throw error;
  }

  private newSessionId(): string {
    const random = Math.random().toString(36).slice(2, 10);
    return `sess-${this.store.now().getTime()}-${random}`;
  }

  private sessionContext(sessionId: string, userId: string): SessionContext | null {
    const db = this.store.db;
    const session = db.sessions.find((s) => s.sessionId === sessionId && s.userId === userId && s.valid);
    if (!session) return null;
    const ctx = buildSessionContext(db, sessionId, userId) as SessionContext | null;
    return ctx ? deepClone(ctx) : null;
  }

  private adminUserSummary(db: MockDb, user: User): AdminUserSummary {
    const org = db.orgs.find((o) => o.id === user.orgId);
    const roleNames = roleNamesFor(db, user.roleCodes);
    return {
      id: user.id,
      name: user.name,
      employeeNo: maskEmployeeNo(user.employeeNo),
      phone: maskPhone(user.phone),
      email: maskEmail(user.email),
      orgId: user.orgId,
      orgName: org?.name ?? '—',
      roleCodes: [...user.roleCodes],
      roleNames,
      status: user.status,
      dataScope: user.dataScope,
      isAdmin: user.roleCodes.some((code) => {
        const role = db.roles.find((r) => r.code === code);
        return role ? role.domain !== 'business' : false;
      }),
    };
  }

  private validateProjectUpdateInput(input: ProjectUpdateInput): ValidationResult {
    const errors: Record<string, string> = {};
    if (!input.name?.trim()) errors.name = '请填写项目名称';
    else if (input.name.trim().length > 100) errors.name = '项目名称不能超过 100 个字符';
    if (!input.description?.trim()) errors.description = '请填写项目描述';
    else if (input.description.trim().length > 2000) errors.description = '项目描述不能超过 2000 个字符';
    if (!['planning', 'in_progress', 'paused', 'completed'].includes(input.status)) {
      errors.status = '请选择有效的项目状态';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate ?? '')) errors.startDate = '开始日期格式应为 YYYY-MM-DD';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate ?? '')) errors.endDate = '结束日期格式应为 YYYY-MM-DD';
    if (!errors.startDate && !errors.endDate && input.endDate < input.startDate) {
      errors.endDate = '结束日期不能早于开始日期';
    }
    return { fieldErrors: errors };
  }

  private validateReleaseExtra(
    db: MockDb,
    input: ReleaseInput,
  ): ValidationResult {
    const base = validateReleaseInput(input);
    const errors = { ...base.fieldErrors };
    const projectId = (input as ReleaseUpdateInput).projectId;
    if (projectId) {
      for (const id of input.relatedRequirementIds) {
        const req = db.requirements.find((r) => r.id === id);
        if (!req || req.projectId !== projectId) {
          errors.relatedRequirementIds = '关联需求必须属于当前项目';
          break;
        }
      }
      for (const id of input.relatedTaskIds) {
        const task = db.tasks.find((t) => t.id === id);
        if (!task || task.projectId !== projectId) {
          errors.relatedTaskIds = '关联任务必须属于当前项目';
          break;
        }
      }
    }
    if (input.assignedApproverId && !errors.assignedApproverId) {
      const approver = db.users.find((u) => u.id === input.assignedApproverId);
      if (!approver || approver.status !== 'active') {
        errors.assignedApproverId = '审批人不存在或已停用';
      } else if (!hasPermission({ roleCodes: approver.roleCodes, permissions: resolvePermissionsFor(db, approver.roleCodes), dataScope: approver.dataScope }, 'approval:act')) {
        errors.assignedApproverId = '审批人必须具备审批处理权限';
      }
    }
    return { fieldErrors: errors };
  }

  // ---------------- auth ----------------

  auth = {
    listDemoIdentities: async (): Promise<DemoIdentity[]> =>
      this.run(() => {
        const db = this.store.db;
        return db.users
          .filter((u) => u.status === 'active')
          .map((user) => {
            const meta = DEMO_IDENTITY_META[user.id];
            return {
              userId: user.id,
              name: user.name,
              roleName: roleNamesFor(db, user.roleCodes)[0] ?? '—',
              roleCodes: [...user.roleCodes],
              dataScope: defaultDataScope(user.roleCodes),
              home: homeFor(user.roleCodes),
              summary: meta?.summary ?? '',
              limitation: meta?.limitation ?? '',
            };
          });
      }),

    getSession: async (ref: SessionRef | null): Promise<SessionContext | null> =>
      this.run(() => {
        if (!ref) return null;
        return this.sessionContext(ref.sessionId, ref.userId);
      }),

    login: async (userId: string): Promise<SessionContext> =>
      this.run(() => {
        const db = this.store.db;
        const user = db.users.find((u) => u.id === userId);
        if (!user) throw new ApiError('NOT_FOUND', '未找到演示身份');
        if (user.status !== 'active') throw new ApiError('FORBIDDEN', '该演示账号已停用');
        const sessionId = this.newSessionId();
        this.store.transact((draft) => {
          draft.sessions.push({ sessionId, userId: user.id, valid: true, createdAt: this.nowIso() });
          appendAuditToDb(draft, {
            ...this.actorOfUser(draft, user),
            at: this.nowIso(),
            action: 'auth.login',
            objectType: 'auth',
            objectId: user.id,
            objectLabel: user.name,
            result: 'success',
            summary: `登录系统（${user.name}）`,
          });
        });
        const ctx = this.sessionContext(sessionId, user.id);
        if (!ctx) throw new ApiError('UNAUTHENTICATED');
        return ctx;
      }),

    logout: async (ctx: SessionContext): Promise<void> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.store.transact((draft) => {
          for (const session of draft.sessions) {
            if (session.sessionId === r.ctx.sessionId) session.valid = false;
          }
          appendAuditToDb(draft, {
            ...this.actorOf(r),
            at: this.nowIso(),
            action: 'auth.logout',
            objectType: 'auth',
            objectId: r.user.id,
            objectLabel: r.user.name,
            result: 'success',
            summary: `退出系统（${r.user.name}）`,
          });
        });
      }),

    switchIdentity: async (ctx: SessionContext, targetUserId: string): Promise<SessionContext> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const db = this.store.db;
        const target = db.users.find((u) => u.id === targetUserId);
        if (!target) throw new ApiError('NOT_FOUND', '未找到目标演示身份');
        if (target.status !== 'active') throw new ApiError('FORBIDDEN', '目标账号已停用');
        if (target.id === r.user.id) throw new ApiError('VALIDATION_FAILED', '请选择其他演示身份');
        const sessionId = this.newSessionId();
        this.store.transact((draft) => {
          for (const session of draft.sessions) {
            if (session.sessionId === r.ctx.sessionId) session.valid = false;
          }
          draft.sessions.push({ sessionId, userId: target.id, valid: true, createdAt: this.nowIso() });
          appendAuditToDb(draft, {
            ...this.actorOf(r),
            at: this.nowIso(),
            action: 'auth.switch',
            objectType: 'auth',
            objectId: target.id,
            objectLabel: target.name,
            result: 'success',
            summary: `身份切换：${r.user.name} → ${target.name}`,
            detail: { fromUserId: r.user.id, toUserId: target.id },
          });
        });
        const next = this.sessionContext(sessionId, target.id);
        if (!next) throw new ApiError('UNAUTHENTICATED');
        return next;
      }),
  } as DataSource['auth'];

  // ---------------- projects ----------------

  projects = {
    list: async (ctx: SessionContext, q: ProjectQuery): Promise<PageResult<ProjectSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'project:view', { action: 'auth.denied', objectType: 'project', objectId: 'list', objectLabel: '项目列表' });
        this.maybeFail('projects.list');
        const db = this.store.db;
        const keyword = q.keyword?.trim().toLowerCase();
        let items = db.projects.filter((p) => r.ctx.accessibleProjectIds.includes(p.id));
        if (keyword) {
          items = items.filter((p) =>
            `${p.code} ${p.name} ${p.description}`.toLowerCase().includes(keyword),
          );
        }
        if (q.status && q.status.length > 0) items = items.filter((p) => q.status!.includes(p.status));
        if (q.projectSetId) items = items.filter((p) => p.setIds.includes(q.projectSetId!));
        let summaries = items.map((p) => projectSummary(db, p, r.ctx.userId));
        if (q.myProjectRole) summaries = summaries.filter((p) => p.myProjectRole === q.myProjectRole);
        summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        return paginate(summaries, q);
      }),

    get: async (ctx: SessionContext, id: string): Promise<ProjectDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'project:view', { action: 'auth.denied', objectType: 'project', objectId: id, objectLabel: '项目' });
        const project = this.store.db.projects.find((p) => p.id === id);
        this.requireProjectAccess(r, id, { action: 'auth.denied', objectType: 'project', objectId: id, objectLabel: '项目' });
        if (!project) throw new ApiError('NOT_FOUND', '未找到项目');
        return projectSummary(this.store.db, project, r.ctx.userId);
      }),

    update: async (ctx: SessionContext, id: string, input: ProjectUpdateInput): Promise<ProjectDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'project.update', objectType: 'project', objectId: id, objectLabel: '项目' };
        this.requirePermission(r, 'project:manage', fields);
        const project = this.store.db.projects.find((p) => p.id === id);
        if (!project) throw new ApiError('NOT_FOUND', '未找到项目');
        this.requireProjectAccess(r, id, { ...fields, objectLabel: project.name });
        const validation = this.validateProjectUpdateInput(input);
        if (Object.keys(validation.fieldErrors).length > 0) {
          this.validationError(r, { ...fields, objectLabel: project.name }, validation);
        }
        this.store.transact((draft) => {
          const target = draft.projects.find((p) => p.id === id);
          if (!target) throw new ApiError('NOT_FOUND', '未找到项目');
          target.name = input.name.trim();
          target.description = input.description.trim();
          target.status = input.status;
          target.startDate = input.startDate;
          target.endDate = input.endDate;
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.name, projectId: id, summary: `修改项目 ${id}：${target.name}` }));
        });
        const updated = this.store.db.projects.find((p) => p.id === id);
        if (!updated) throw new ApiError('NOT_FOUND', '未找到项目');
        return projectSummary(this.store.db, updated, r.ctx.userId);
      }),

    members: async (ctx: SessionContext, id: string): Promise<ProjectMemberView[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'project:view', { action: 'auth.denied', objectType: 'project', objectId: id, objectLabel: '项目成员' });
        this.requireProjectAccess(r, id, { action: 'auth.denied', objectType: 'project', objectId: id, objectLabel: '项目成员' });
        const db = this.store.db;
        return db.projectMembers
          .filter((m) => m.projectId === id)
          .map((m) => projectMemberView(db, m));
      }),

    candidates: async (ctx: SessionContext, id: string) =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'project.view', objectType: 'project', objectId: id, objectLabel: '项目成员候选' };
        this.requirePermission(r, 'project:manage', fields);
        this.requireProjectAccess(r, id, fields);
        const db = this.store.db;
        const memberIds = new Set(db.projectMembers.filter((m) => m.projectId === id).map((m) => m.userId));
        return db.users
          .filter((u) => u.status === 'active' && isBusinessUser(u) && !memberIds.has(u.id))
          .map((u) => ({
            userId: u.id,
            name: u.name,
            roleNames: roleNamesFor(db, u.roleCodes),
            orgName: db.orgs.find((o) => o.id === u.orgId)?.name ?? '—',
          }));
      }),

    addMember: async (ctx: SessionContext, id: string, input: MemberInput): Promise<ProjectMemberView[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const project = this.store.db.projects.find((p) => p.id === id);
        const fields = { action: 'project.member.add', objectType: 'project', objectId: id, objectLabel: project?.name ?? '项目' };
        this.requirePermission(r, 'project:manage', fields);
        if (!project) throw new ApiError('NOT_FOUND', '未找到项目');
        this.requireProjectAccess(r, id, { ...fields, objectLabel: project.name });
        const db = this.store.db;
        const errors: Record<string, string> = {};
        const user = db.users.find((u) => u.id === input.userId);
        if (!user || user.status !== 'active') errors.userId = '请选择启用的用户';
        else if (!isBusinessUser(user)) errors.userId = '管理员账号不能加入业务项目';
        else if (db.projectMembers.some((m) => m.projectId === id && m.userId === input.userId)) {
          errors.userId = '该用户已是项目成员';
        }
        if (!['project_manager', 'product', 'developer', 'tester', 'release', 'viewer'].includes(input.projectRole)) {
          errors.projectRole = '请选择有效的项目角色';
        }
        if (Object.keys(errors).length > 0) {
          this.validationError(r, fields, { fieldErrors: errors });
        }
        this.store.transact((draft) => {
          draft.projectMembers.push({ projectId: id, userId: input.userId, projectRole: input.projectRole });
          const roleName = roleNamesFor(draft, [user!.roleCodes[0] ?? ''])[0] ?? input.projectRole;
          appendAuditToDb(draft, this.event(r, { ...fields, projectId: id, summary: `新增项目成员 ${user!.name}（${input.projectRole}）`, detail: { userId: input.userId, projectRole: input.projectRole, role: roleName } }));
        });
        return this.store.db.projectMembers.filter((m) => m.projectId === id).map((m) => projectMemberView(this.store.db, m));
      }),

    removeMember: async (ctx: SessionContext, id: string, userId: string): Promise<ProjectMemberView[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const project = this.store.db.projects.find((p) => p.id === id);
        const fields = { action: 'project.member.remove', objectType: 'project', objectId: id, objectLabel: project?.name ?? '项目' };
        this.requirePermission(r, 'project:manage', fields);
        if (!project) throw new ApiError('NOT_FOUND', '未找到项目');
        this.requireProjectAccess(r, id, { ...fields, objectLabel: project.name });
        const db = this.store.db;
        const member = db.projectMembers.find((m) => m.projectId === id && m.userId === userId);
        if (!member) throw new ApiError('NOT_FOUND', '未找到项目成员');
        if (userId === r.ctx.userId) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '不得移除自己', message: '不得将当前身份从项目中移除' });
        }
        const managers = db.projectMembers.filter((m) => m.projectId === id && m.projectRole === 'project_manager');
        if (member.projectRole === 'project_manager' && managers.length <= 1) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '不得移除项目最后一名负责人', message: '项目至少保留一名项目经理' });
        }
        this.store.transact((draft) => {
          draft.projectMembers = draft.projectMembers.filter((m) => !(m.projectId === id && m.userId === userId));
          appendAuditToDb(draft, this.event(r, { ...fields, projectId: id, summary: `移除项目成员 ${userName(draft, userId) ?? userId}`, detail: { userId } }));
        });
        return this.store.db.projectMembers.filter((m) => m.projectId === id).map((m) => projectMemberView(this.store.db, m));
      }),
  } as DataSource['projects'];

  // ---------------- project sets ----------------

  projectSets = {
    list: async (ctx: SessionContext): Promise<ProjectSetSummary[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'projectset:view', { action: 'auth.denied', objectType: 'project', objectId: 'project-sets', objectLabel: '项目集' });
        const db = this.store.db;
        return db.projectSets
          .filter((s) => r.ctx.accessibleProjectSetIds.includes(s.id))
          .map((s) => this.projectSetSummary(db, s, r.ctx.accessibleProjectIds));
      }),

    get: async (ctx: SessionContext, id: string): Promise<ProjectSetDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'projectset:view', { action: 'auth.denied', objectType: 'project', objectId: id, objectLabel: '项目集' });
        if (!canAccessProjectSet(r.ctx, id)) {
          this.deny(r, { action: 'auth.denied', objectType: 'project', objectId: id, objectLabel: '项目集', summary: '拒绝访问未授权项目集' });
        }
        const db = this.store.db;
        const set = db.projectSets.find((s) => s.id === id);
        if (!set) throw new ApiError('NOT_FOUND', '未找到项目集');
        const summary = this.projectSetSummary(db, set, r.ctx.accessibleProjectIds);
        const accessibleProjectIds = set.projectIds.filter((pid) => r.ctx.accessibleProjectIds.includes(pid));
        return {
          ...summary,
          stats: {
            requirements: db.requirements.filter((x) => accessibleProjectIds.includes(x.projectId)).length,
            tasks: db.tasks.filter((x) => accessibleProjectIds.includes(x.projectId)).length,
            defects: db.defects.filter((x) => accessibleProjectIds.includes(x.projectId)).length,
            releases: db.releases.filter((x) => accessibleProjectIds.includes(x.projectId)).length,
          },
        };
      }),
  } as DataSource['projectSets'];

  private projectSetSummary(db: MockDb, set: (typeof this.store.db.projectSets)[number], accessibleProjectIds: string[]): ProjectSetSummary {
    const name = userName(db, set.managerId) ?? '—';
    return {
      id: set.id,
      code: set.code,
      name: set.name,
      description: set.description,
      managerId: set.managerId,
      managerName: name,
      projectCount: set.projectIds.length,
      accessibleProjectCount: set.projectIds.filter((pid) => accessibleProjectIds.includes(pid)).length,
      projects: set.projectIds
        .map((pid) => db.projects.find((p) => p.id === pid))
        .filter((p): p is NonNullable<typeof p> => !!p)
        .map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          status: p.status,
          accessible: accessibleProjectIds.includes(p.id),
        })),
    };
  }

  // ---------------- requirements ----------------

  requirements = {
    list: async (ctx: SessionContext, q: RequirementQuery): Promise<PageResult<RequirementSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'requirement.view', objectType: 'requirement', objectId: q.projectId, objectLabel: '需求列表', projectId: q.projectId };
        this.requirePermission(r, 'requirement:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        this.maybeFail('requirements.list');
        const db = this.store.db;
        const keyword = q.keyword?.trim().toLowerCase();
        let items = db.requirements.filter((x) => x.projectId === q.projectId);
        if (keyword) items = items.filter((x) => `${x.id} ${x.title} ${x.description}`.toLowerCase().includes(keyword));
        if (q.status && q.status.length > 0) items = items.filter((x) => q.status!.includes(x.status));
        if (q.priority && q.priority.length > 0) items = items.filter((x) => q.priority!.includes(x.priority));
        if (q.ownerId) items = items.filter((x) => x.ownerId === q.ownerId);
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        const page = paginate(items, q);
        return { ...page, items: page.items.map((x) => requirementSummary(db, x)) };
      }),

    get: async (ctx: SessionContext, id: string): Promise<RequirementDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const req = this.store.db.requirements.find((x) => x.id === id);
        const fields = { action: 'requirement.view', objectType: 'requirement', objectId: id, objectLabel: req?.title ?? '需求', projectId: req?.projectId };
        this.requirePermission(r, 'requirement:view', fields);
        if (!req) throw new ApiError('NOT_FOUND', '未找到需求');
        this.requireProjectAccess(r, req.projectId, fields);
        return requirementDetail(this.store.db, req, this.nowIso());
      }),

    create: async (ctx: SessionContext, input: RequirementInput & { projectId: string }): Promise<RequirementDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'requirement.create', objectType: 'requirement', objectId: 'new', objectLabel: input.title || '需求', projectId: input.projectId };
        this.requirePermission(r, 'requirement:create', fields);
        this.requireProjectAccess(r, input.projectId, fields);
        const db = this.store.db;
        const validation = validateRequirementInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.planId) {
          const plan = db.plans.find((p) => p.id === input.planId);
          if (!plan || plan.projectId !== input.projectId) errors.planId = '关联计划必须属于当前项目';
        }
        const owner = db.users.find((u) => u.id === input.ownerId);
        if (!owner || owner.status !== 'active' || !isBusinessUser(owner)) errors.ownerId = '请选择有效的需求负责人';
        if (Object.keys(errors).length > 0) {
          this.validationError(r, fields, { fieldErrors: errors });
        }
        const now = this.nowIso();
        const id = nextIdFrom('REQ', db.requirements.map((x) => x.id), 3);
        this.store.transact((draft) => {
          draft.requirements.push({
            id,
            projectId: input.projectId,
            title: input.title.trim(),
            description: input.description.trim(),
            acceptanceCriteria: input.acceptanceCriteria.trim(),
            priority: input.priority,
            status: 'draft',
            ownerId: input.ownerId,
            creatorId: r.user.id,
            ...(input.planId ? { planId: input.planId } : {}),
            createdAt: now,
            updatedAt: now,
            statusHistory: [{ at: now, from: null, to: 'draft', actorId: r.user.id, note: '创建需求' }],
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: input.title.trim(), summary: `创建需求 ${id}：${input.title.trim()}` }));
        });
        const created = this.store.db.requirements.find((x) => x.id === id)!;
        return requirementDetail(this.store.db, created, now);
      }),

    update: async (ctx: SessionContext, id: string, input: RequirementInput): Promise<RequirementDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const req = this.store.db.requirements.find((x) => x.id === id);
        const fields = { action: 'requirement.update', objectType: 'requirement', objectId: id, objectLabel: req?.title ?? '需求', projectId: req?.projectId };
        this.requirePermission(r, 'requirement:edit', fields);
        if (!req) throw new ApiError('NOT_FOUND', '未找到需求');
        this.requireProjectAccess(r, req.projectId, fields);
        if (req.status === 'closed' || req.status === 'cancelled') {
          this.conflict(r, fields, '已关闭或已作废的需求不可编辑');
        }
        const db = this.store.db;
        const validation = validateRequirementInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.planId) {
          const plan = db.plans.find((p) => p.id === input.planId);
          if (!plan || plan.projectId !== req.projectId) errors.planId = '关联计划必须属于当前项目';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        this.store.transact((draft) => {
          const target = draft.requirements.find((x) => x.id === id)!;
          target.title = input.title.trim();
          target.description = input.description.trim();
          target.acceptanceCriteria = input.acceptanceCriteria.trim();
          target.priority = input.priority;
          target.ownerId = input.ownerId;
          if (input.planId) target.planId = input.planId;
          else delete target.planId;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `修改需求 ${id}：${target.title}` }));
        });
        const updated = this.store.db.requirements.find((x) => x.id === id)!;
        return requirementDetail(this.store.db, updated, this.nowIso());
      }),

    transition: async (ctx: SessionContext, id: string, input: { action: string; note?: string }): Promise<RequirementDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const req = this.store.db.requirements.find((x) => x.id === id);
        const fields = { action: 'requirement.transition', objectType: 'requirement', objectId: id, objectLabel: req?.title ?? '需求', projectId: req?.projectId };
        this.requirePermission(r, 'requirement:transition', fields);
        if (!req) throw new ApiError('NOT_FOUND', '未找到需求');
        this.requireProjectAccess(r, req.projectId, fields);
        const transition = findRequirementAction(req.status, input.action);
        if (!transition) this.conflict(r, fields, '当前需求状态不允许该操作');
        if (transition.requiresNote && !(input.note ?? '').trim()) {
          this.validationError(r, fields, { fieldErrors: { note: '请填写说明' } });
        }
        if ((input.note ?? '').length > 500) {
          this.validationError(r, fields, { fieldErrors: { note: '说明不能超过 500 个字符' } });
        }
        const now = this.nowIso();
        this.store.transact((draft) => {
          const target = draft.requirements.find((x) => x.id === id)!;
          target.status = transition.to;
          target.updatedAt = now;
          target.statusHistory.push({ at: now, from: req.status, to: transition.to, actorId: r.user.id, ...(input.note?.trim() ? { note: input.note.trim() } : {}) });
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: target.title,
            summary: `需求 ${id} 状态由「${labelOf(REQUIREMENT_STATUS_LABELS, req.status)}」变更为「${labelOf(REQUIREMENT_STATUS_LABELS, transition.to)}」`,
            detail: { from: req.status, to: transition.to, ...(input.note?.trim() ? { reason: input.note.trim() } : {}) },
          }));
        });
        return requirementDetail(this.store.db, this.store.db.requirements.find((x) => x.id === id)!, now);
      }),
  } as DataSource['requirements'];

  // ---------------- plans ----------------

  plans = {
    list: async (ctx: SessionContext, q: PlanQuery): Promise<PageResult<PlanSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'plan.view', objectType: 'plan', objectId: q.projectId, objectLabel: '计划列表', projectId: q.projectId };
        this.requirePermission(r, 'plan:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        const keyword = q.keyword?.trim().toLowerCase();
        let items = this.store.db.plans.filter((x) => x.projectId === q.projectId);
        if (keyword) items = items.filter((x) => `${x.id} ${x.name} ${x.goal}`.toLowerCase().includes(keyword));
        if (q.status && q.status.length > 0) items = items.filter((x) => q.status!.includes(x.status));
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        const page = paginate(items, q);
        return { ...page, items: page.items.map((x) => planSummary(this.store.db, x)) };
      }),

    get: async (ctx: SessionContext, id: string): Promise<PlanDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const plan = this.store.db.plans.find((x) => x.id === id);
        const fields = { action: 'plan.view', objectType: 'plan', objectId: id, objectLabel: plan?.name ?? '计划', projectId: plan?.projectId };
        this.requirePermission(r, 'plan:view', fields);
        if (!plan) throw new ApiError('NOT_FOUND', '未找到计划');
        this.requireProjectAccess(r, plan.projectId, fields);
        return planDetail(this.store.db, plan, this.nowIso());
      }),

    create: async (ctx: SessionContext, input: PlanInput & { projectId: string }): Promise<PlanDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'plan.create', objectType: 'plan', objectId: 'new', objectLabel: input.name || '计划', projectId: input.projectId };
        this.requirePermission(r, 'plan:manage', fields);
        this.requireProjectAccess(r, input.projectId, fields);
        const db = this.store.db;
        const validation = validatePlanInput(input);
        const errors = { ...validation.fieldErrors };
        for (const reqId of input.requirementIds ?? []) {
          const req = db.requirements.find((x) => x.id === reqId);
          if (!req || req.projectId !== input.projectId) {
            errors.requirementIds = '关联需求必须属于当前项目';
            break;
          }
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const now = this.nowIso();
        const id = nextIdFrom('PLAN', db.plans.map((x) => x.id), 3);
        this.store.transact((draft) => {
          draft.plans.push({
            id,
            projectId: input.projectId,
            name: input.name.trim(),
            goal: input.goal.trim(),
            startDate: input.startDate,
            endDate: input.endDate,
            status: 'planned',
            ownerId: input.ownerId,
            requirementIds: [...new Set(input.requirementIds ?? [])],
            createdAt: now,
            updatedAt: now,
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: input.name.trim(), summary: `创建计划 ${id}：${input.name.trim()}` }));
        });
        return planDetail(this.store.db, this.store.db.plans.find((x) => x.id === id)!, now);
      }),

    update: async (ctx: SessionContext, id: string, input: PlanInput): Promise<PlanDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const plan = this.store.db.plans.find((x) => x.id === id);
        const fields = { action: 'plan.update', objectType: 'plan', objectId: id, objectLabel: plan?.name ?? '计划', projectId: plan?.projectId };
        this.requirePermission(r, 'plan:manage', fields);
        if (!plan) throw new ApiError('NOT_FOUND', '未找到计划');
        this.requireProjectAccess(r, plan.projectId, fields);
        if (plan.status === 'completed' || plan.status === 'cancelled') {
          this.conflict(r, fields, '已完成或已取消的计划不可编辑');
        }
        const db = this.store.db;
        const validation = validatePlanInput(input);
        const errors = { ...validation.fieldErrors };
        for (const reqId of input.requirementIds ?? []) {
          const req = db.requirements.find((x) => x.id === reqId);
          if (!req || req.projectId !== plan.projectId) {
            errors.requirementIds = '关联需求必须属于当前项目';
            break;
          }
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        this.store.transact((draft) => {
          const target = draft.plans.find((x) => x.id === id)!;
          target.name = input.name.trim();
          target.goal = input.goal.trim();
          target.startDate = input.startDate;
          target.endDate = input.endDate;
          target.ownerId = input.ownerId;
          target.requirementIds = [...new Set(input.requirementIds ?? [])];
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.name, summary: `修改计划 ${id}：${target.name}` }));
        });
        return planDetail(this.store.db, this.store.db.plans.find((x) => x.id === id)!, this.nowIso());
      }),

    transition: async (ctx: SessionContext, id: string, input: { action: string; note?: string }): Promise<PlanDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const plan = this.store.db.plans.find((x) => x.id === id);
        const fields = { action: 'plan.transition', objectType: 'plan', objectId: id, objectLabel: plan?.name ?? '计划', projectId: plan?.projectId };
        this.requirePermission(r, 'plan:manage', fields);
        if (!plan) throw new ApiError('NOT_FOUND', '未找到计划');
        this.requireProjectAccess(r, plan.projectId, fields);
        const transition = findPlanAction(plan.status, input.action);
        if (!transition) this.conflict(r, fields, '当前计划状态不允许该操作');
        if (transition.requiresNote && !(input.note ?? '').trim()) {
          this.validationError(r, fields, { fieldErrors: { note: '请填写说明' } });
        }
        this.store.transact((draft) => {
          const target = draft.plans.find((x) => x.id === id)!;
          target.status = transition.to;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: target.name,
            summary: `计划 ${id} 状态由「${labelOf(PLAN_STATUS_LABELS, plan.status)}」变更为「${transition.label}」`,
            detail: { from: plan.status, to: transition.to, ...(input.note?.trim() ? { reason: input.note.trim() } : {}) },
          }));
        });
        return planDetail(this.store.db, this.store.db.plans.find((x) => x.id === id)!, this.nowIso());
      }),
  } as DataSource['plans'];

  // ---------------- tasks ----------------

  tasks = {
    list: async (ctx: SessionContext, q: TaskQuery): Promise<PageResult<TaskSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'task.view', objectType: 'task', objectId: q.projectId, objectLabel: '任务列表', projectId: q.projectId };
        this.requirePermission(r, 'task:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        this.maybeFail('tasks.list');
        const db = this.store.db;
        const now = this.nowIso();
        const keyword = q.keyword?.trim().toLowerCase();
        let items = db.tasks.filter((x) => x.projectId === q.projectId);
        if (keyword) items = items.filter((x) => `${x.id} ${x.title} ${x.description}`.toLowerCase().includes(keyword));
        if (q.status && q.status.length > 0) items = items.filter((x) => q.status!.includes(x.status));
        if (q.assigneeId) items = items.filter((x) => x.assigneeId === q.assigneeId);
        if (q.planId) items = items.filter((x) => x.planId === q.planId);
        if (q.priority && q.priority.length > 0) items = items.filter((x) => q.priority!.includes(x.priority));
        if (q.blocked) items = items.filter((x) => x.status === 'blocked');
        let summaries = items.map((x) => taskSummary(db, x, now));
        if (q.overdue) summaries = summaries.filter((x) => x.overdue);
        summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        return paginate(summaries, q);
      }),

    get: async (ctx: SessionContext, id: string): Promise<TaskDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const task = this.store.db.tasks.find((x) => x.id === id);
        const fields = { action: 'task.view', objectType: 'task', objectId: id, objectLabel: task?.title ?? '任务', projectId: task?.projectId };
        this.requirePermission(r, 'task:view', fields);
        if (!task) throw new ApiError('NOT_FOUND', '未找到任务');
        this.requireProjectAccess(r, task.projectId, fields);
        return taskDetail(this.store.db, task, this.nowIso());
      }),

    create: async (ctx: SessionContext, input: TaskInput & { projectId: string }): Promise<TaskDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'task.create', objectType: 'task', objectId: 'new', objectLabel: input.title || '任务', projectId: input.projectId };
        this.requirePermission(r, 'task:manage', fields);
        this.requireProjectAccess(r, input.projectId, fields);
        const db = this.store.db;
        const validation = validateTaskInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.planId) {
          const plan = db.plans.find((p) => p.id === input.planId);
          if (!plan || plan.projectId !== input.projectId) errors.planId = '关联计划必须属于当前项目';
        }
        if (input.requirementId) {
          const req = db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== input.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (input.assigneeId) {
          const member = db.projectMembers.find((m) => m.projectId === input.projectId && m.userId === input.assigneeId);
          if (!member) errors.assigneeId = '负责人必须是项目成员';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const now = this.nowIso();
        const id = nextIdFrom('TASK', db.tasks.map((x) => x.id), 3);
        this.store.transact((draft) => {
          draft.tasks.push({
            id,
            projectId: input.projectId,
            ...(input.planId ? { planId: input.planId } : {}),
            ...(input.requirementId ? { requirementId: input.requirementId } : {}),
            title: input.title.trim(),
            description: input.description.trim(),
            ...(input.assigneeId ? { assigneeId: input.assigneeId } : {}),
            status: 'todo',
            priority: input.priority,
            ...(input.dueDate ? { dueDate: input.dueDate } : {}),
            createdAt: now,
            updatedAt: now,
            statusHistory: [{ at: now, from: null, to: 'todo', actorId: r.user.id, note: '创建任务' }],
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: input.title.trim(), summary: `创建任务 ${id}：${input.title.trim()}` }));
        });
        return taskDetail(this.store.db, this.store.db.tasks.find((x) => x.id === id)!, now);
      }),

    update: async (ctx: SessionContext, id: string, input: TaskInput): Promise<TaskDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const task = this.store.db.tasks.find((x) => x.id === id);
        const fields = { action: 'task.update', objectType: 'task', objectId: id, objectLabel: task?.title ?? '任务', projectId: task?.projectId };
        this.requirePermission(r, 'task:manage', fields);
        if (!task) throw new ApiError('NOT_FOUND', '未找到任务');
        this.requireProjectAccess(r, task.projectId, fields);
        if (task.status === 'done' || task.status === 'closed') {
          this.conflict(r, fields, '已完成或已关闭的任务不可直接编辑，请先重新打开');
        }
        const db = this.store.db;
        const validation = validateTaskInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.planId) {
          const plan = db.plans.find((p) => p.id === input.planId);
          if (!plan || plan.projectId !== task.projectId) errors.planId = '关联计划必须属于当前项目';
        }
        if (input.requirementId) {
          const req = db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== task.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (input.assigneeId) {
          const member = db.projectMembers.find((m) => m.projectId === task.projectId && m.userId === input.assigneeId);
          if (!member) errors.assigneeId = '负责人必须是项目成员';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        this.store.transact((draft) => {
          const target = draft.tasks.find((x) => x.id === id)!;
          target.title = input.title.trim();
          target.description = input.description.trim();
          target.priority = input.priority;
          if (input.assigneeId) target.assigneeId = input.assigneeId;
          else delete target.assigneeId;
          if (input.planId) target.planId = input.planId;
          else delete target.planId;
          if (input.requirementId) target.requirementId = input.requirementId;
          else delete target.requirementId;
          if (input.dueDate) target.dueDate = input.dueDate;
          else delete target.dueDate;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `修改任务 ${id}：${target.title}` }));
        });
        return taskDetail(this.store.db, this.store.db.tasks.find((x) => x.id === id)!, this.nowIso());
      }),

    assign: async (ctx: SessionContext, id: string, input: { assigneeId?: string }): Promise<TaskDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const task = this.store.db.tasks.find((x) => x.id === id);
        const fields = { action: 'task.assign', objectType: 'task', objectId: id, objectLabel: task?.title ?? '任务', projectId: task?.projectId };
        this.requirePermission(r, 'task:manage', fields);
        if (!task) throw new ApiError('NOT_FOUND', '未找到任务');
        this.requireProjectAccess(r, task.projectId, fields);
        if (task.status === 'closed') this.conflict(r, fields, '已关闭的任务不可指派');
        if (input.assigneeId) {
          const member = this.store.db.projectMembers.find((m) => m.projectId === task.projectId && m.userId === input.assigneeId);
          if (!member) this.validationError(r, fields, { fieldErrors: { assigneeId: '负责人必须是项目成员' } });
        }
        this.store.transact((draft) => {
          const target = draft.tasks.find((x) => x.id === id)!;
          if (input.assigneeId) target.assigneeId = input.assigneeId;
          else delete target.assigneeId;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `任务 ${id} 指派给 ${userName(draft, input.assigneeId) ?? '未指派'}` }));
        });
        return taskDetail(this.store.db, this.store.db.tasks.find((x) => x.id === id)!, this.nowIso());
      }),

    transition: async (ctx: SessionContext, id: string, input: { action: string; note?: string }): Promise<TaskDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const task = this.store.db.tasks.find((x) => x.id === id);
        const fields = { action: 'task.transition', objectType: 'task', objectId: id, objectLabel: task?.title ?? '任务', projectId: task?.projectId };
        this.requirePermission(r, 'task:manage', fields);
        if (!task) throw new ApiError('NOT_FOUND', '未找到任务');
        this.requireProjectAccess(r, task.projectId, fields);
        const transition = findTaskAction(task.status, input.action);
        if (!transition) this.conflict(r, fields, '当前任务状态不允许该操作');
        if (input.action === 'block') {
          const validation = validateTaskBlock(input.note);
          if (Object.keys(validation.fieldErrors).length > 0) this.validationError(r, fields, validation);
        }
        const now = this.nowIso();
        this.store.transact((draft) => {
          const target = draft.tasks.find((x) => x.id === id)!;
          target.status = transition.to;
          if (input.action === 'block') target.blockedReason = (input.note ?? '').trim();
          if (input.action === 'unblock' || input.action === 'complete' || input.action === 'close') delete target.blockedReason;
          target.updatedAt = now;
          target.statusHistory.push({ at: now, from: task.status, to: transition.to, actorId: r.user.id, ...(input.note?.trim() ? { note: input.note.trim() } : {}) });
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: target.title,
            summary: `任务 ${id} 状态由「${labelOf(TASK_STATUS_LABELS, task.status)}」变更为「${transition.label}」`,
            detail: { from: task.status, to: transition.to, ...(input.note?.trim() ? { reason: input.note.trim() } : {}) },
          }));
        });
        return taskDetail(this.store.db, this.store.db.tasks.find((x) => x.id === id)!, now);
      }),
  } as DataSource['tasks'];

  // ---------------- defects ----------------

  defects = {
    list: async (ctx: SessionContext, q: DefectQuery): Promise<PageResult<DefectSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'defect.view', objectType: 'defect', objectId: q.projectId, objectLabel: '缺陷列表', projectId: q.projectId };
        this.requirePermission(r, 'defect:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        const db = this.store.db;
        const now = this.nowIso();
        const keyword = q.keyword?.trim().toLowerCase();
        let items = db.defects.filter((x) => x.projectId === q.projectId);
        if (keyword) items = items.filter((x) => `${x.id} ${x.title} ${x.description}`.toLowerCase().includes(keyword));
        if (q.severity && q.severity.length > 0) items = items.filter((x) => q.severity!.includes(x.severity));
        if (q.status && q.status.length > 0) items = items.filter((x) => q.status!.includes(x.status));
        if (q.assigneeId) items = items.filter((x) => x.assigneeId === q.assigneeId);
        if (q.requirementId) items = items.filter((x) => x.requirementId === q.requirementId);
        if (q.taskId) items = items.filter((x) => x.taskId === q.taskId);
        let summaries = items.map((x) => defectSummary(db, x, now));
        if (q.overdue) summaries = summaries.filter((x) => x.overdue);
        summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        return paginate(summaries, q);
      }),

    get: async (ctx: SessionContext, id: string): Promise<DefectDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const defect = this.store.db.defects.find((x) => x.id === id);
        const fields = { action: 'defect.view', objectType: 'defect', objectId: id, objectLabel: defect?.title ?? '缺陷', projectId: defect?.projectId };
        this.requirePermission(r, 'defect:view', fields);
        if (!defect) throw new ApiError('NOT_FOUND', '未找到缺陷');
        this.requireProjectAccess(r, defect.projectId, fields);
        return defectDetail(this.store.db, defect, this.nowIso());
      }),

    create: async (ctx: SessionContext, input: DefectInput & { projectId: string }): Promise<DefectDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'defect.create', objectType: 'defect', objectId: 'new', objectLabel: input.title || '缺陷', projectId: input.projectId };
        this.requirePermission(r, 'defect:manage', fields);
        this.requireProjectAccess(r, input.projectId, fields);
        const db = this.store.db;
        const validation = validateDefectInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.requirementId) {
          const req = db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== input.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (input.taskId) {
          const task = db.tasks.find((x) => x.id === input.taskId);
          if (!task || task.projectId !== input.projectId) errors.taskId = '关联任务必须属于当前项目';
        }
        if (input.testExecutionId) {
          const execution = db.testExecutions.find((x) => x.id === input.testExecutionId);
          if (!execution || execution.projectId !== input.projectId) errors.testExecutionId = '关联测试执行必须属于当前项目';
          else if (execution.defectId) errors.testExecutionId = '该测试执行已关联缺陷';
        }
        if (input.assigneeId) {
          const member = db.projectMembers.find((m) => m.projectId === input.projectId && m.userId === input.assigneeId);
          if (!member) errors.assigneeId = '负责人必须是项目成员';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const now = this.nowIso();
        const id = nextIdFrom('DEF', db.defects.map((x) => x.id), 3);
        this.store.transact((draft) => {
          draft.defects.push({
            id,
            projectId: input.projectId,
            ...(input.requirementId ? { requirementId: input.requirementId } : {}),
            ...(input.taskId ? { taskId: input.taskId } : {}),
            ...(input.testExecutionId ? { testExecutionId: input.testExecutionId } : {}),
            title: input.title.trim(),
            description: input.description.trim(),
            reproductionSteps: input.reproductionSteps.trim(),
            severity: input.severity,
            priority: input.priority,
            status: 'open',
            ...(input.assigneeId ? { assigneeId: input.assigneeId } : {}),
            reporterId: r.user.id,
            ...(input.dueDate ? { dueDate: input.dueDate } : {}),
            createdAt: now,
            updatedAt: now,
            statusHistory: [{ at: now, from: null, to: 'open', actorId: r.user.id, note: '创建缺陷' }],
          });
          if (input.testExecutionId) {
            const execution = draft.testExecutions.find((x) => x.id === input.testExecutionId);
            if (execution) execution.defectId = id;
          }
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: input.title.trim(), summary: `创建缺陷 ${id}：${input.title.trim()}` }));
        });
        return defectDetail(this.store.db, this.store.db.defects.find((x) => x.id === id)!, now);
      }),

    update: async (ctx: SessionContext, id: string, input: DefectInput): Promise<DefectDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const defect = this.store.db.defects.find((x) => x.id === id);
        const fields = { action: 'defect.update', objectType: 'defect', objectId: id, objectLabel: defect?.title ?? '缺陷', projectId: defect?.projectId };
        this.requirePermission(r, 'defect:manage', fields);
        if (!defect) throw new ApiError('NOT_FOUND', '未找到缺陷');
        this.requireProjectAccess(r, defect.projectId, fields);
        if (defect.status === 'closed') this.conflict(r, fields, '已关闭的缺陷不可直接编辑');
        const db = this.store.db;
        const validation = validateDefectInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.requirementId) {
          const req = db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== defect.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (input.taskId) {
          const task = db.tasks.find((x) => x.id === input.taskId);
          if (!task || task.projectId !== defect.projectId) errors.taskId = '关联任务必须属于当前项目';
        }
        if (input.assigneeId) {
          const member = db.projectMembers.find((m) => m.projectId === defect.projectId && m.userId === input.assigneeId);
          if (!member) errors.assigneeId = '负责人必须是项目成员';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        this.store.transact((draft) => {
          const target = draft.defects.find((x) => x.id === id)!;
          target.title = input.title.trim();
          target.description = input.description.trim();
          target.reproductionSteps = input.reproductionSteps.trim();
          target.severity = input.severity;
          target.priority = input.priority;
          if (input.assigneeId) target.assigneeId = input.assigneeId;
          else delete target.assigneeId;
          if (input.requirementId) target.requirementId = input.requirementId;
          else delete target.requirementId;
          if (input.taskId) target.taskId = input.taskId;
          else delete target.taskId;
          if (input.dueDate) target.dueDate = input.dueDate;
          else delete target.dueDate;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `修改缺陷 ${id}：${target.title}` }));
        });
        return defectDetail(this.store.db, this.store.db.defects.find((x) => x.id === id)!, this.nowIso());
      }),

    transition: async (ctx: SessionContext, id: string, input: { action: string; note?: string }): Promise<DefectDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const defect = this.store.db.defects.find((x) => x.id === id);
        const fields = { action: 'defect.transition', objectType: 'defect', objectId: id, objectLabel: defect?.title ?? '缺陷', projectId: defect?.projectId };
        this.requirePermission(r, 'defect:manage', fields);
        if (!defect) throw new ApiError('NOT_FOUND', '未找到缺陷');
        this.requireProjectAccess(r, defect.projectId, fields);
        const transition = findDefectAction(defect.status, input.action);
        if (!transition) this.conflict(r, fields, '当前缺陷状态不允许该操作');
        if (input.action === 'resolve') {
          const validation = validateDefectResolve(input.note);
          if (Object.keys(validation.fieldErrors).length > 0) this.validationError(r, fields, validation);
        }
        if (transition.requiresNote && input.action !== 'resolve' && !(input.note ?? '').trim()) {
          this.validationError(r, fields, { fieldErrors: { note: '请填写说明' } });
        }
        const now = this.nowIso();
        this.store.transact((draft) => {
          const target = draft.defects.find((x) => x.id === id)!;
          target.status = transition.to;
          if (input.action === 'resolve') target.resolution = (input.note ?? '').trim();
          target.updatedAt = now;
          target.statusHistory.push({ at: now, from: defect.status, to: transition.to, actorId: r.user.id, ...(input.note?.trim() ? { note: input.note.trim() } : {}) });
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: target.title,
            summary: `缺陷 ${id} 状态由「${labelOf(DEFECT_STATUS_LABELS, defect.status)}」变更为「${labelOf(DEFECT_STATUS_LABELS, transition.to)}」`,
            detail: { from: defect.status, to: transition.to, ...(input.note?.trim() ? { reason: input.note.trim() } : {}) },
          }));
        });
        return defectDetail(this.store.db, this.store.db.defects.find((x) => x.id === id)!, now);
      }),
  } as DataSource['defects'];

  // ---------------- testing ----------------

  testing = {
    cases: async (ctx: SessionContext, q: TestCaseQuery): Promise<PageResult<TestCaseSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'test.view', objectType: 'testcase', objectId: q.projectId, objectLabel: '测试用例列表', projectId: q.projectId };
        this.requirePermission(r, 'test:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        const db = this.store.db;
        const keyword = q.keyword?.trim().toLowerCase();
        let items = db.testCases.filter((x) => x.projectId === q.projectId);
        if (keyword) items = items.filter((x) => `${x.id} ${x.title}`.toLowerCase().includes(keyword));
        if (q.requirementId) items = items.filter((x) => x.requirementId === q.requirementId);
        if (q.status) items = items.filter((x) => x.status === q.status);
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        const page = paginate(items, q);
        return { ...page, items: page.items.map((x) => testCaseSummary(db, x)) };
      }),

    getCase: async (ctx: SessionContext, id: string): Promise<TestCaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const testCase = this.store.db.testCases.find((x) => x.id === id);
        const fields = { action: 'test.view', objectType: 'testcase', objectId: id, objectLabel: testCase?.title ?? '测试用例', projectId: testCase?.projectId };
        this.requirePermission(r, 'test:view', fields);
        if (!testCase) throw new ApiError('NOT_FOUND', '未找到测试用例');
        this.requireProjectAccess(r, testCase.projectId, fields);
        return testCaseDetail(this.store.db, testCase);
      }),

    createCase: async (ctx: SessionContext, input: TestCaseInput & { projectId: string }): Promise<TestCaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'testcase.create', objectType: 'testcase', objectId: 'new', objectLabel: input.title || '测试用例', projectId: input.projectId };
        this.requirePermission(r, 'test:manage', fields);
        this.requireProjectAccess(r, input.projectId, fields);
        const db = this.store.db;
        const validation = validateTestCaseInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.requirementId) {
          const req = db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== input.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const now = this.nowIso();
        const id = nextIdFrom('TC', db.testCases.map((x) => x.id), 3);
        this.store.transact((draft) => {
          draft.testCases.push({
            id,
            projectId: input.projectId,
            ...(input.requirementId ? { requirementId: input.requirementId } : {}),
            title: input.title.trim(),
            precondition: input.precondition.trim(),
            steps: input.steps.map((s) => ({ step: s.step.trim(), expected: s.expected.trim() })),
            priority: input.priority,
            status: input.status ?? 'active',
            ownerId: input.ownerId,
            createdAt: now,
            updatedAt: now,
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: input.title.trim(), summary: `创建测试用例 ${id}：${input.title.trim()}` }));
        });
        return testCaseDetail(this.store.db, this.store.db.testCases.find((x) => x.id === id)!);
      }),

    updateCase: async (ctx: SessionContext, id: string, input: TestCaseInput): Promise<TestCaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const testCase = this.store.db.testCases.find((x) => x.id === id);
        const fields = { action: 'testcase.update', objectType: 'testcase', objectId: id, objectLabel: testCase?.title ?? '测试用例', projectId: testCase?.projectId };
        this.requirePermission(r, 'test:manage', fields);
        if (!testCase) throw new ApiError('NOT_FOUND', '未找到测试用例');
        this.requireProjectAccess(r, testCase.projectId, fields);
        const db = this.store.db;
        const validation = validateTestCaseInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.requirementId) {
          const req = db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== testCase.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        this.store.transact((draft) => {
          const target = draft.testCases.find((x) => x.id === id)!;
          target.title = input.title.trim();
          target.precondition = input.precondition.trim();
          target.steps = input.steps.map((s) => ({ step: s.step.trim(), expected: s.expected.trim() }));
          target.priority = input.priority;
          target.ownerId = input.ownerId;
          if (input.requirementId) target.requirementId = input.requirementId;
          else delete target.requirementId;
          if (input.status) target.status = input.status;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `修改测试用例 ${id}：${target.title}` }));
        });
        return testCaseDetail(this.store.db, this.store.db.testCases.find((x) => x.id === id)!);
      }),

    executions: async (ctx: SessionContext, q: ExecutionQuery): Promise<PageResult<TestExecutionView>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'test.view', objectType: 'testexecution', objectId: q.projectId, objectLabel: '测试执行列表', projectId: q.projectId };
        this.requirePermission(r, 'test:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        const db = this.store.db;
        let items = db.testExecutions.filter((x) => x.projectId === q.projectId);
        if (q.caseId) items = items.filter((x) => x.caseId === q.caseId);
        if (q.result && q.result.length > 0) items = items.filter((x) => q.result!.includes(x.result));
        if (q.executorId) items = items.filter((x) => x.executorId === q.executorId);
        items.sort((a, b) => b.executedAt.localeCompare(a.executedAt) || b.id.localeCompare(a.id, 'en', { numeric: true }));
        const page = paginate(items, q);
        return { ...page, items: page.items.map((x) => executionView(db, x)) };
      }),

    execute: async (ctx: SessionContext, caseId: string, input: ExecuteInput): Promise<TestExecutionView> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const testCase = this.store.db.testCases.find((x) => x.id === caseId);
        const fields = { action: 'testexecution.create', objectType: 'testexecution', objectId: caseId, objectLabel: testCase?.title ?? '测试用例', projectId: testCase?.projectId };
        this.requirePermission(r, 'test:manage', fields);
        if (!testCase) throw new ApiError('NOT_FOUND', '未找到测试用例');
        this.requireProjectAccess(r, testCase.projectId, fields);
        if (testCase.status !== 'active') this.conflict(r, fields, '已归档的测试用例不可执行');
        const errors: Record<string, string> = {};
        if (!['passed', 'failed', 'blocked'].includes(input.result)) errors.result = '请选择有效的执行结果';
        if ((input.result === 'failed' || input.result === 'blocked') && !(input.note ?? '').trim()) {
          errors.note = '失败或阻塞的执行必须填写说明';
        }
        if ((input.note ?? '').length > 1000) errors.note = '说明不能超过 1000 个字符';
        if (input.planId) {
          const plan = this.store.db.plans.find((p) => p.id === input.planId);
          if (!plan || plan.projectId !== testCase.projectId) errors.planId = '关联计划必须属于当前项目';
        }
        if (input.taskId) {
          const task = this.store.db.tasks.find((t) => t.id === input.taskId);
          if (!task || task.projectId !== testCase.projectId) errors.taskId = '关联任务必须属于当前项目';
        }
        if (input.requirementId) {
          const req = this.store.db.requirements.find((x) => x.id === input.requirementId);
          if (!req || req.projectId !== testCase.projectId) errors.requirementId = '关联需求必须属于当前项目';
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const id = nextIdFrom('TE', this.store.db.testExecutions.map((x) => x.id), 3);
        const now = this.nowIso();
        this.store.transact((draft) => {
          draft.testExecutions.push({
            id,
            caseId,
            projectId: testCase.projectId,
            ...(testCase.requirementId ? { requirementId: testCase.requirementId } : {}),
            ...(input.planId ? { planId: input.planId } : {}),
            ...(input.taskId ? { taskId: input.taskId } : {}),
            result: input.result,
            note: (input.note ?? '').trim(),
            executorId: r.user.id,
            executedAt: now,
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: testCase.title, summary: `记录测试执行 ${id}：${labelOf(TEST_RESULT_LABELS, input.result)}（${testCase.title}）`, detail: { result: input.result, caseId } }));
        });
        const created = this.store.db.testExecutions.find((x) => x.id === id)!;
        return executionView(this.store.db, created);
      }),

    linkDefect: async (ctx: SessionContext, executionId: string, defectId: string): Promise<TestExecutionView> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const execution = this.store.db.testExecutions.find((x) => x.id === executionId);
        const fields = { action: 'defect.update', objectType: 'testexecution', objectId: executionId, objectLabel: execution?.caseId ?? '测试执行', projectId: execution?.projectId };
        if (!hasAnyPermission(r.ctx, ['test:manage', 'defect:manage'])) {
          this.deny(r, fields);
        }
        if (!execution) throw new ApiError('NOT_FOUND', '未找到测试执行');
        this.requireProjectAccess(r, execution.projectId, fields);
        const defect = this.store.db.defects.find((x) => x.id === defectId);
        if (!defect) throw new ApiError('NOT_FOUND', '未找到缺陷');
        if (defect.projectId !== execution.projectId) {
          this.validationError(r, fields, { fieldErrors: { defectId: '关联缺陷必须属于当前项目' } });
        }
        if (execution.defectId && execution.defectId !== defectId) {
          this.conflict(r, fields, '该测试执行已关联其他缺陷');
        }
        this.store.transact((draft) => {
          const targetExec = draft.testExecutions.find((x) => x.id === executionId)!;
          targetExec.defectId = defectId;
          const targetDefect = draft.defects.find((x) => x.id === defectId)!;
          targetDefect.testExecutionId = executionId;
          targetDefect.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: defect.title, summary: `测试执行 ${executionId} 关联缺陷 ${defectId}`, detail: { executionId, defectId } }));
        });
        return executionView(this.store.db, this.store.db.testExecutions.find((x) => x.id === executionId)!);
      }),
  } as DataSource['testing'];

  // ---------------- releases ----------------

  releases = {
    list: async (ctx: SessionContext, q: ReleaseQuery): Promise<PageResult<ReleaseSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'release.view', objectType: 'release', objectId: q.projectId, objectLabel: '投产/变更列表', projectId: q.projectId };
        this.requirePermission(r, 'release:view', fields);
        this.requireProjectAccess(r, q.projectId, fields);
        const db = this.store.db;
        const keyword = q.keyword?.trim().toLowerCase();
        let items = db.releases.filter((x) => x.projectId === q.projectId);
        if (keyword) items = items.filter((x) => `${x.id} ${x.title} ${x.description}`.toLowerCase().includes(keyword));
        if (q.kind) items = items.filter((x) => x.kind === q.kind);
        if (q.status && q.status.length > 0) items = items.filter((x) => q.status!.includes(x.status));
        if (q.risk && q.risk.length > 0) items = items.filter((x) => q.risk!.includes(x.risk));
        if (q.applicantId) items = items.filter((x) => x.applicantId === q.applicantId);
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        const page = paginate(items, q);
        return { ...page, items: page.items.map((x) => releaseSummary(db, x)) };
      }),

    get: async (ctx: SessionContext, id: string): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.view', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:view', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        return releaseDetail(this.store.db, release);
      }),

    create: async (ctx: SessionContext, input: ReleaseInput & { projectId: string }): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'release.create', objectType: 'release', objectId: 'new', objectLabel: input.title || '投产/变更', projectId: input.projectId };
        this.requirePermission(r, 'release:create', fields);
        this.requireProjectAccess(r, input.projectId, fields);
        if (input.applicantId && input.applicantId !== r.user.id) {
          this.deny(r, { ...fields, summary: '不得代他人创建申请', message: '申请人必须为当前身份' });
        }
        const payload: ReleaseInput = { ...input, applicantId: r.user.id };
        const validation = this.validateReleaseExtra(this.store.db, { ...payload, projectId: input.projectId } as ReleaseUpdateInput);
        if (Object.keys(validation.fieldErrors).length > 0) this.validationError(r, fields, validation);
        const now = this.nowIso();
        const id = nextIdFrom('REL', this.store.db.releases.map((x) => x.id), 3);
        this.store.transact((draft) => {
          draft.releases.push({
            id,
            kind: payload.kind,
            projectId: input.projectId,
            title: payload.title.trim(),
            description: payload.description.trim(),
            risk: payload.risk,
            plannedStart: payload.plannedStart,
            plannedEnd: payload.plannedEnd,
            rollbackPlan: payload.rollbackPlan.trim(),
            ...(payload.contingencyPlan?.trim() ? { contingencyPlan: payload.contingencyPlan.trim() } : {}),
            relatedRequirementIds: [...new Set(payload.relatedRequirementIds)],
            relatedTaskIds: [...new Set(payload.relatedTaskIds)],
            status: 'draft',
            applicantId: r.user.id,
            assignedApproverId: payload.assignedApproverId,
            approvalRound: 0,
            createdAt: now,
            updatedAt: now,
            timeline: [{ at: now, from: null, to: 'draft', actorId: r.user.id, note: '创建申请' }],
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: payload.title.trim(), summary: `创建${payload.kind === 'release' ? '投产单' : '变更单'} ${id}：${payload.title.trim()}` }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),

    update: async (ctx: SessionContext, id: string, input: ReleaseUpdateInput): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.update', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:create', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        if (release.applicantId !== r.user.id) {
          this.deny(r, { ...fields, summary: '仅申请人可编辑申请', message: '只能编辑本人提交的申请' });
        }
        if (release.status !== 'draft' && release.status !== 'rejected') {
          this.conflict(r, fields, '仅草稿或已驳回的申请可以编辑');
        }
        const payload: ReleaseUpdateInput = { ...input, projectId: release.projectId, applicantId: release.applicantId };
        const validation = this.validateReleaseExtra(this.store.db, payload);
        if (Object.keys(validation.fieldErrors).length > 0) this.validationError(r, fields, validation);
        this.store.transact((draft) => {
          const target = draft.releases.find((x) => x.id === id)!;
          target.kind = payload.kind;
          target.title = payload.title.trim();
          target.description = payload.description.trim();
          target.risk = payload.risk;
          target.plannedStart = payload.plannedStart;
          target.plannedEnd = payload.plannedEnd;
          target.rollbackPlan = payload.rollbackPlan.trim();
          if (payload.contingencyPlan?.trim()) target.contingencyPlan = payload.contingencyPlan.trim();
          else delete target.contingencyPlan;
          target.relatedRequirementIds = [...new Set(payload.relatedRequirementIds)];
          target.relatedTaskIds = [...new Set(payload.relatedTaskIds)];
          target.assignedApproverId = payload.assignedApproverId;
          target.updatedAt = this.nowIso();
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `修改${target.kind === 'release' ? '投产单' : '变更单'} ${id}：${target.title}` }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),

    submit: async (ctx: SessionContext, id: string): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.submit', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:submit', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        if (release.applicantId !== r.user.id) {
          this.deny(r, { ...fields, summary: '仅申请人可提交申请', message: '只能提交本人创建的申请' });
        }
        if (release.status !== 'draft') this.conflict(r, fields, '仅草稿状态的申请可以提交审批');
        this.validateReleaseForSubmit(r, release, fields);
        const now = this.nowIso();
        const round = release.approvalRound + 1;
        const approvalId = nextIdFrom('APR', this.store.db.approvalTasks.map((x) => x.id), 3);
        this.store.transact((draft) => {
          const target = draft.releases.find((x) => x.id === id)!;
          target.status = 'pending_approval';
          target.approvalRound = round;
          target.submittedAt = now;
          target.updatedAt = now;
          target.timeline.push({ at: now, from: 'draft', to: 'pending_approval', actorId: r.user.id, note: `第 ${round} 轮提交审批` });
          draft.approvalTasks.push({
            id: approvalId,
            requestId: id,
            round,
            assigneeId: target.assignedApproverId,
            applicantId: target.applicantId,
            status: 'pending',
            createdAt: now,
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `提交审批 ${id}：${target.title}（第 ${round} 轮）`, detail: { round: String(round), approverId: target.assignedApproverId } }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),

    withdraw: async (ctx: SessionContext, id: string): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.withdraw', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:submit', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        if (release.applicantId !== r.user.id) this.deny(r, { ...fields, summary: '仅申请人可撤回申请', message: '只能撤回本人提交的申请' });
        if (release.status !== 'pending_approval') this.conflict(r, fields, '仅待审批状态的申请可以撤回');
        const now = this.nowIso();
        this.store.transact((draft) => {
          const target = draft.releases.find((x) => x.id === id)!;
          target.status = 'draft';
          target.updatedAt = now;
          target.timeline.push({ at: now, from: 'pending_approval', to: 'draft', actorId: r.user.id, note: '申请人撤回申请' });
          for (const task of draft.approvalTasks) {
            if (task.requestId === id && task.status === 'pending') {
              task.status = 'cancelled';
              task.actedAt = now;
              task.opinion = '申请人撤回申请';
            }
          }
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `撤回申请 ${id}：${target.title}` }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),

    cancel: async (ctx: SessionContext, id: string, note?: string): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.cancel', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:submit', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        if (release.applicantId !== r.user.id) this.deny(r, { ...fields, summary: '仅申请人可取消申请', message: '只能取消本人提交的申请' });
        if (!['draft', 'pending_approval', 'rejected'].includes(release.status)) {
          this.conflict(r, fields, '当前状态不允许取消申请');
        }
        if ((note ?? '').length > 500) this.validationError(r, fields, { fieldErrors: { note: '说明不能超过 500 个字符' } });
        const now = this.nowIso();
        this.store.transact((draft) => {
          const target = draft.releases.find((x) => x.id === id)!;
          const from = target.status;
          target.status = 'cancelled';
          target.updatedAt = now;
          target.timeline.push({ at: now, from, to: 'cancelled', actorId: r.user.id, ...(note?.trim() ? { note: note.trim() } : {}) });
          for (const task of draft.approvalTasks) {
            if (task.requestId === id && task.status === 'pending') {
              task.status = 'cancelled';
              task.actedAt = now;
              task.opinion = note?.trim() || '申请人取消申请';
            }
          }
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `取消申请 ${id}：${target.title}`, detail: { from, to: 'cancelled', ...(note?.trim() ? { reason: note.trim() } : {}) } }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),

    implement: async (ctx: SessionContext, id: string): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.implement', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:submit', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        if (release.applicantId !== r.user.id) this.deny(r, { ...fields, summary: '仅申请人可确认实施', message: '只能确认本人提交的申请已实施' });
        if (release.status !== 'approved') this.conflict(r, fields, '仅已通过的申请可以确认实施');
        const now = this.nowIso();
        this.store.transact((draft) => {
          const target = draft.releases.find((x) => x.id === id)!;
          target.status = 'implemented';
          target.updatedAt = now;
          target.timeline.push({ at: now, from: 'approved', to: 'implemented', actorId: r.user.id, note: '确认已实施并完成验证' });
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `确认实施 ${id}：${target.title}` }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),

    resubmit: async (ctx: SessionContext, id: string): Promise<ReleaseDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const release = this.store.db.releases.find((x) => x.id === id);
        const fields = { action: 'release.resubmit', objectType: 'release', objectId: id, objectLabel: release?.title ?? '投产/变更', projectId: release?.projectId };
        this.requirePermission(r, 'release:submit', fields);
        if (!release) throw new ApiError('NOT_FOUND', '未找到投产/变更申请');
        this.requireProjectAccess(r, release.projectId, fields);
        if (release.applicantId !== r.user.id) this.deny(r, { ...fields, summary: '仅申请人可重新提交', message: '只能重新提交本人创建的申请' });
        if (release.status !== 'rejected') this.conflict(r, fields, '仅已驳回的申请可以重新提交');
        this.validateReleaseForSubmit(r, release, fields);
        const now = this.nowIso();
        const round = release.approvalRound + 1;
        const approvalId = nextIdFrom('APR', this.store.db.approvalTasks.map((x) => x.id), 3);
        this.store.transact((draft) => {
          const target = draft.releases.find((x) => x.id === id)!;
          target.status = 'pending_approval';
          target.approvalRound = round;
          target.submittedAt = now;
          target.updatedAt = now;
          target.timeline.push({ at: now, from: 'rejected', to: 'pending_approval', actorId: r.user.id, note: `第 ${round} 轮重新提交` });
          draft.approvalTasks.push({
            id: approvalId,
            requestId: id,
            round,
            assigneeId: target.assignedApproverId,
            applicantId: target.applicantId,
            status: 'pending',
            createdAt: now,
          });
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.title, summary: `重新提交 ${id}：${target.title}（第 ${round} 轮）`, detail: { round: String(round), approverId: target.assignedApproverId } }));
        });
        return releaseDetail(this.store.db, this.store.db.releases.find((x) => x.id === id)!);
      }),
  } as DataSource['releases'];

  private validateReleaseForSubmit(r: Resolved, release: ReleaseRequest, fields: AuditFields): void {
    const db = this.store.db;
    const errors: Record<string, string> = {};
    if (release.assignedApproverId === release.applicantId) {
      this.deny(r, {
        ...fields,
        action: 'release.submit',
        code: 'SOD_VIOLATION',
        summary: '申请人与审批人不得为同一人（SOD-01）',
        message: '申请人与审批人不得为同一人',
      });
    }
    const approver = db.users.find((u) => u.id === release.assignedApproverId);
    if (!approver || approver.status !== 'active') {
      errors.assignedApproverId = '审批人不存在或已停用';
    } else {
      const approverPerms = resolvePermissionsFor(db, approver.roleCodes);
      if (!approverPerms.includes('approval:act')) errors.assignedApproverId = '审批人必须具备审批处理权限';
    }
    if (release.plannedEnd <= release.plannedStart) errors.plannedEnd = '计划结束日期必须晚于开始日期';
    if (!release.title.trim()) errors.title = '请填写标题';
    if (!release.description.trim()) errors.description = '请填写变更说明';
    if (!release.rollbackPlan.trim()) errors.rollbackPlan = '请填写回滚方案';
    for (const reqId of release.relatedRequirementIds) {
      const req = db.requirements.find((x) => x.id === reqId);
      if (!req || req.projectId !== release.projectId) {
        errors.relatedRequirementIds = '关联需求必须属于当前项目';
        break;
      }
    }
    for (const taskId of release.relatedTaskIds) {
      const task = db.tasks.find((x) => x.id === taskId);
      if (!task || task.projectId !== release.projectId) {
        errors.relatedTaskIds = '关联任务必须属于当前项目';
        break;
      }
    }
    if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
  }

  // ---------------- approvals ----------------

  approvals = {
    list: async (ctx: SessionContext, q: ApprovalQuery): Promise<PageResult<ApprovalTaskSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields = { action: 'approval.view', objectType: 'approval', objectId: 'list', objectLabel: '审批中心' };
        this.requirePermission(r, 'approval:view', fields);
        this.maybeFail('approvals.list');
        const db = this.store.db;
        const tab = q.tab ?? 'pending';
        const keyword = q.keyword?.trim().toLowerCase();
        let tasks = db.approvalTasks.filter((task) => {
          const release = db.releases.find((x) => x.id === task.requestId);
          if (!release || !r.ctx.accessibleProjectIds.includes(release.projectId)) return false;
          if (q.projectId && release.projectId !== q.projectId) return false;
          if (tab === 'pending') return task.assigneeId === r.user.id && task.status === 'pending';
          if (tab === 'processed') {
            return task.assigneeId === r.user.id && (task.status === 'approved' || task.status === 'rejected');
          }
          return true;
        });
        let summaries = tasks
          .map((task) => approvalTaskSummary(db, task))
          .filter((x): x is ApprovalTaskSummary => !!x);
        if (keyword) {
          summaries = summaries.filter((x) =>
            `${x.id} ${x.requestId} ${x.requestTitle} ${x.projectName}`.toLowerCase().includes(keyword),
          );
        }
        summaries.sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt));
        return paginate(summaries, q);
      }),

    get: async (ctx: SessionContext, id: string): Promise<ApprovalDetail> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const tasks = this.store.db.approvalTasks;
        const task = tasks.find((x) => x.id === id);
        const fields = { action: 'approval.view', objectType: 'approval', objectId: id, objectLabel: '审批任务' };
        this.requirePermission(r, 'approval:view', fields);
        if (!task) throw new ApiError('NOT_FOUND', '未找到审批任务');
        const release = this.store.db.releases.find((x) => x.id === task.requestId);
        if (!release) throw new ApiError('NOT_FOUND', '未找到审批任务');
        this.requireProjectAccess(r, release.projectId, { ...fields, projectId: release.projectId });
        return this.buildApprovalDetail(r, task.id);
      }),

    approve: async (ctx: SessionContext, id: string, input: OpinionInput): Promise<ApprovalDetail> =>
      this.run(() => this.actOnApproval(ctx, id, input, 'approved')),

    reject: async (ctx: SessionContext, id: string, input: OpinionInput): Promise<ApprovalDetail> =>
      this.run(() => this.actOnApproval(ctx, id, input, 'rejected')),
  } as DataSource['approvals'];

  private buildApprovalDetail(r: Resolved, taskId: string): ApprovalDetail {
    const db = this.store.db;
    const task = db.approvalTasks.find((x) => x.id === taskId);
    if (!task) throw new ApiError('NOT_FOUND', '未找到审批任务');
    const release = db.releases.find((x) => x.id === task.requestId);
    if (!release) throw new ApiError('NOT_FOUND', '未找到审批任务');
    const summary = approvalTaskSummary(db, task);
    if (!summary) throw new ApiError('NOT_FOUND', '未找到审批任务');
    const applicantIsSelf = task.applicantId === r.user.id;
    const assigneeIsSelf = task.assigneeId === r.user.id;
    const hasAct = hasPermission(r.ctx, 'approval:act');
    let blockReason: string | undefined;
    if (task.status !== 'pending') blockReason = '该审批任务已处理';
    else if (applicantIsSelf) blockReason = '申请人与审批人不得为同一人';
    else if (!assigneeIsSelf) blockReason = '仅被指派的审批人可以处理该任务';
    else if (!hasAct) blockReason = '当前身份没有审批处理权限';
    const canAct = blockReason === undefined;
    return {
      task: summary,
      request: releaseDetail(db, release),
      history: db.approvalTasks
        .filter((x) => x.requestId === release.id)
        .sort((a, b) => a.round - b.round || a.createdAt.localeCompare(b.createdAt))
        .map((x) => approvalTaskView(db, x)),
      canAct,
      ...(blockReason ? { blockReason } : {}),
    };
  }

  private actOnApproval(
    ctx: SessionContext,
    taskId: string,
    input: OpinionInput,
    decision: 'approved' | 'rejected',
  ): ApprovalDetail {
    const r = this.resolve(ctx);
    const db = this.store.db;
    const task = db.approvalTasks.find((x) => x.id === taskId);
    const release = task ? db.releases.find((x) => x.id === task.requestId) : undefined;
    const action = decision === 'approved' ? 'approval.approve' : 'approval.reject';
    const fields: AuditFields = {
      action,
      objectType: 'approval',
      objectId: taskId,
      objectLabel: release?.title ?? '审批任务',
      ...(release ? { projectId: release.projectId } : {}),
    };
    this.requirePermission(r, 'approval:act', fields);
    if (!task || !release) throw new ApiError('NOT_FOUND', '未找到审批任务');
    this.requireProjectAccess(r, release.projectId, fields);
    if (task.status !== 'pending') this.conflict(r, fields, '该审批任务已处理，请刷新后重试');
    if (task.assigneeId !== r.user.id) {
      this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '仅被指派的审批人可以处理该任务（SOD-02）', message: '仅被指派的审批人可以处理该任务' });
    }
    if (task.applicantId === r.user.id) {
      this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '申请人与审批人不得为同一人（SOD-01）', message: '申请人与审批人不得为同一人' });
    }
    const validation = validateOpinion(input);
    if (Object.keys(validation.fieldErrors).length > 0) this.validationError(r, fields, validation);
    const now = this.nowIso();
    const opinion = input.opinion.trim();
    this.store.transact((draft) => {
      const targetTask = draft.approvalTasks.find((x) => x.id === taskId)!;
      const targetRelease = draft.releases.find((x) => x.id === task.requestId)!;
      targetTask.status = decision;
      targetTask.opinion = opinion;
      targetTask.actedAt = now;
      targetRelease.status = decision;
      targetRelease.updatedAt = now;
      targetRelease.timeline.push({
        at: now,
        from: 'pending_approval',
        to: decision,
        actorId: r.user.id,
        note: opinion,
      });
      appendAuditToDb(draft, this.event(r, {
        ...fields,
        objectLabel: targetRelease.title,
        summary: `${decision === 'approved' ? '审批通过' : '审批驳回'} ${targetRelease.id}（第 ${targetTask.round} 轮）：${targetRelease.title}`,
        detail: { round: String(targetTask.round), requestId: targetRelease.id },
      }));
    });
    return this.buildApprovalDetail(r, taskId);
  }

  // ---------------- audit ----------------

  audit = {
    list: async (ctx: SessionContext, q: AuditQuery): Promise<PageResult<AuditEvent>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'audit:view', { action: 'auth.denied', objectType: 'audit', objectId: 'list', objectLabel: '审计证据' });
        this.maybeFail('audit.list');
        const items = filterAuditEvents(this.store.db, q);
        const page = paginate(items, q);
        return { ...page, items: deepClone(page.items) };
      }),

    get: async (ctx: SessionContext, id: string): Promise<{ event: AuditEvent; related: AuditEvent[] }> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'audit:view', { action: 'auth.denied', objectType: 'audit', objectId: id, objectLabel: '审计证据' });
        const db = this.store.db;
        const event = db.auditEvents.find((x) => x.id === id);
        if (!event) throw new ApiError('NOT_FOUND', '未找到审计证据');
        const related = db.auditEvents
          .filter((x) => x.id !== event.id && x.objectType === event.objectType && x.objectId === event.objectId)
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 20);
        return { event: deepClone(event), related: deepClone(related) };
      }),

    exportCsv: async (ctx: SessionContext, input: { filter: AuditQuery; reason: string }): Promise<ExportFile> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields: AuditFields = { action: 'audit.export', objectType: 'audit', objectId: 'export', objectLabel: '审计证据' };
        if (!hasPermission(r.ctx, 'audit:view') || !hasPermission(r.ctx, 'audit:export')) {
          this.deny(r, { ...fields, summary: '无审计导出权限' });
        }
        const validation = validateExportInput(input);
        if (Object.keys(validation.fieldErrors).length > 0) {
          this.failWithAudit(r, { ...fields, summary: '审计导出校验失败' }, new ApiError('VALIDATION_FAILED', '输入内容校验未通过', { fieldErrors: validation.fieldErrors }));
        }
        const maybeFail = this.injector.consume('audit.export', []);
        if (maybeFail) {
          this.failWithAudit(r, { ...fields, summary: '审计导出失败：服务暂时不可用' }, new ApiError('SERVICE_UNAVAILABLE', '服务暂时不可用，请稍后重试'));
        }
        const db = this.store.db;
        const events = filterAuditEvents(db, input.filter);
        const nowDate = this.store.now();
        const exportedAt = localIsoString(nowDate);
        const fileName = buildAuditExportFileName(nowDate);
        const reason = input.reason.trim();
        const content = buildAuditCsv({
          events,
          exporterName: r.user.name,
          exportedAt: nowDate,
          filter: input.filter,
          reason,
          modeLabel: '演示数据（本地 Mock，仅用于演示与测试）',
        });
        const recordId = nextIdFrom('EXP', db.auditExports.map((x) => x.id), 3);
        const record = {
          id: recordId,
          exporterId: r.user.id,
          exporterName: r.user.name,
          exportedAt,
          format: 'csv' as const,
          filter: filterSummaryRecord(input.filter),
          reason,
          recordCount: events.length,
          fileName,
        };
        this.store.transact((draft) => {
          draft.auditExports.push(record);
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectId: recordId,
            objectLabel: fileName,
            summary: `导出审计证据 ${events.length} 条，原因：${reason}`,
            detail: { recordCount: String(events.length), fileName, reason },
          }));
        });
        return {
          fileName,
          mimeType: 'text/csv;charset=utf-8',
          content,
          record: deepClone(record),
        };
      }),

    exports: async (ctx: SessionContext, q: { page?: number; pageSize?: number }): Promise<PageResult<AuditExportRecord>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'audit:view', { action: 'auth.denied', objectType: 'audit', objectId: 'exports', objectLabel: '导出记录' });
        const items = [...this.store.db.auditExports].sort((a, b) => b.exportedAt.localeCompare(a.exportedAt));
        const page = paginate(items, q);
        return { ...page, items: deepClone(page.items) };
      }),
  } as DataSource['audit'];

  // ---------------- reports ----------------

  reports = {
    summary: async (ctx: SessionContext, q: ReportQuery): Promise<ReportSummary> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'report:view', { action: 'auth.denied', objectType: 'project', objectId: 'reports', objectLabel: '报表' });
        const errors: Record<string, string> = {};
        if (q.projectId && q.projectSetId) errors.projectId = '项目与项目集只能二选一';
        if (q.from && !/^\d{4}-\d{2}-\d{2}$/.test(q.from)) errors.from = '开始日期格式应为 YYYY-MM-DD';
        if (q.to && !/^\d{4}-\d{2}-\d{2}$/.test(q.to)) errors.to = '结束日期格式应为 YYYY-MM-DD';
        if (!errors.from && !errors.to && q.from && q.to && q.from > q.to) errors.to = '结束日期不能早于开始日期';
        if (Object.keys(errors).length > 0) this.validationError(r, { action: 'auth.denied', objectType: 'project', objectId: 'reports', objectLabel: '报表' }, { fieldErrors: errors });
        if (q.projectId && !r.ctx.accessibleProjectIds.includes(q.projectId)) {
          this.deny(r, { action: 'auth.denied', objectType: 'project', objectId: q.projectId, objectLabel: '报表范围', summary: '拒绝访问未授权项目的报表' });
        }
        if (q.projectSetId && !r.ctx.accessibleProjectSetIds.includes(q.projectSetId)) {
          this.deny(r, { action: 'auth.denied', objectType: 'project', objectId: q.projectSetId, objectLabel: '报表范围', summary: '拒绝访问未授权项目集的报表' });
        }
        this.maybeFail('reports.summary');
        return aggregateReport(
          this.store.db,
          q,
          this.nowIso(),
          r.ctx.accessibleProjectIds,
          r.ctx.accessibleProjectSetIds,
        );
      }),
  } as DataSource['reports'];

  // ---------------- workbench ----------------

  workbench = {
    card: async (ctx: SessionContext, key: WorkbenchCardKey): Promise<WorkbenchCard> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'workbench:view', { action: 'auth.denied', objectType: 'auth', objectId: 'workbench', objectLabel: '工作台' });
        this.maybeFail(`workbench.${key}`, ['workbench']);
        const db = this.store.db;
        const now = this.nowIso();
        if (key === 'todo') {
          this.requirePermission(r, 'approval:view', { action: 'auth.denied', objectType: 'approval', objectId: 'todo', objectLabel: '待我审批' });
          const items = db.approvalTasks
            .filter((t) => t.assigneeId === r.user.id && t.status === 'pending')
            .map((t) => approvalTaskSummary(db, t))
            .filter((x): x is ApprovalTaskSummary => !!x)
            .sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt));
          return { key: 'todo', title: '待我审批', count: items.length, items };
        }
        if (key === 'tasks') {
          this.requirePermission(r, 'task:view', { action: 'auth.denied', objectType: 'task', objectId: 'workbench', objectLabel: '我的任务' });
          const all = db.tasks
            .filter((t) => t.assigneeId === r.user.id && t.projectId && r.ctx.accessibleProjectIds.includes(t.projectId))
            .filter((t) => t.status !== 'done' && t.status !== 'closed')
            .map((t) => taskSummary(db, t, now));
          return { key: 'tasks', title: '分配给我的任务', count: all.length, items: all.slice(0, 6) };
        }
        if (key === 'defects') {
          this.requirePermission(r, 'defect:view', { action: 'auth.denied', objectType: 'defect', objectId: 'workbench', objectLabel: '我的缺陷' });
          const all = db.defects
            .filter((d) => d.assigneeId === r.user.id && r.ctx.accessibleProjectIds.includes(d.projectId))
            .filter((d) => d.status !== 'closed')
            .map((d) => defectSummary(db, d, now));
          return { key: 'defects', title: '分配给我的缺陷', count: all.length, items: all.slice(0, 6) };
        }
        if (key === 'projects') {
          this.requirePermission(r, 'project:view', { action: 'auth.denied', objectType: 'project', objectId: 'workbench', objectLabel: '我的项目' });
          const all = db.projects
            .filter((p) => r.ctx.accessibleProjectIds.includes(p.id))
            .map((p) => projectSummary(db, p, r.user.id))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          return { key: 'projects', title: '我的项目', count: all.length, items: all.slice(0, 5) };
        }
        this.requirePermission(r, 'project:view', { action: 'auth.denied', objectType: 'project', objectId: 'workbench', objectLabel: '风险提示' });
        const risks: Array<{ id: string; label: string; detail: string; link: string; kind: 'overdue' | 'blocked' | 'critical-defect' | 'high-risk-release' }> = [];
        for (const task of db.tasks) {
          if (!r.ctx.accessibleProjectIds.includes(task.projectId)) continue;
          const summary = taskSummary(db, task, now);
          if (summary.overdue) {
            risks.push({
              id: `task-overdue-${task.id}`,
              label: `任务逾期：${task.title}`,
              detail: `${projectName(db, task.projectId)} · 截止 ${task.dueDate ?? '—'} · ${task.status}`,
              link: `/projects/${task.projectId}/tasks/${task.id}`,
              kind: 'overdue',
            });
          } else if (task.status === 'blocked') {
            risks.push({
              id: `task-blocked-${task.id}`,
              label: `任务阻塞：${task.title}`,
              detail: `${projectName(db, task.projectId)} · ${task.blockedReason ?? '未填写原因'}`,
              link: `/projects/${task.projectId}/tasks/${task.id}`,
              kind: 'blocked',
            });
          }
        }
        for (const defect of db.defects) {
          if (!r.ctx.accessibleProjectIds.includes(defect.projectId)) continue;
          if (defect.status === 'closed') continue;
          if (defect.severity === 'fatal' || defect.severity === 'serious') {
            const summary = defectSummary(db, defect, now);
            risks.push({
              id: `defect-${defect.id}`,
              label: `${defect.severity === 'fatal' ? '致命' : '严重'}缺陷：${defect.title}`,
              detail: `${projectName(db, defect.projectId)} · ${summary.overdue ? '已逾期 · ' : ''}${defect.status}`,
              link: `/projects/${defect.projectId}/defects/${defect.id}`,
              kind: 'critical-defect',
            });
          }
        }
        for (const release of db.releases) {
          if (!r.ctx.accessibleProjectIds.includes(release.projectId)) continue;
          if (release.status === 'pending_approval' && release.risk === 'high') {
            risks.push({
              id: `release-${release.id}`,
              label: `高风险待审批：${release.title}`,
              detail: `${projectName(db, release.projectId)} · 计划 ${release.plannedStart} 至 ${release.plannedEnd}`,
              link: `/projects/${release.projectId}/releases/${release.id}`,
              kind: 'high-risk-release',
            });
          }
        }
        return { key: 'risks', title: '风险与逾期提示', count: risks.length, items: risks.slice(0, 8) };
      }),
  } as DataSource['workbench'];

  // ---------------- admin ----------------

  admin = {
    users: async (ctx: SessionContext, q: AdminUserQuery): Promise<PageResult<AdminUserSummary>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:user', { action: 'auth.denied', objectType: 'admin', objectId: 'users', objectLabel: '用户管理' });
        const db = this.store.db;
        const keyword = q.keyword?.trim().toLowerCase();
        let users = [...db.users];
        if (keyword) {
          users = users.filter((u) => `${u.id} ${u.name} ${u.employeeNo} ${u.email} ${u.phone}`.toLowerCase().includes(keyword));
        }
        if (q.orgId) users = users.filter((u) => u.orgId === q.orgId);
        if (q.status) users = users.filter((u) => u.status === q.status);
        if (q.roleCode) users = users.filter((u) => u.roleCodes.includes(q.roleCode!));
        users.sort((a, b) => a.id.localeCompare(b.id));
        const page = paginate(users, q);
        return { ...page, items: page.items.map((u) => this.adminUserSummary(db, u)) };
      }),

    createUser: async (ctx: SessionContext, input: CreateUserInput): Promise<AdminUserSummary> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields: AuditFields = { action: 'admin.user.create', objectType: 'admin', objectId: 'new', objectLabel: input.name || '用户' };
        this.requirePermission(r, 'admin:user', fields);
        const db = this.store.db;
        const errors: Record<string, string> = {};
        if (!input.name.trim()) errors.name = '请填写姓名';
        if (!input.employeeNo.trim()) errors.employeeNo = '请填写工号';
        if (!input.phone.trim()) errors.phone = '请填写手机号';
        if (!input.email.trim()) errors.email = '请填写邮箱';
        if (!db.orgs.some((o) => o.id === input.orgId)) errors.orgId = '请选择有效的组织';
        if (!input.roleCodes || input.roleCodes.length === 0) errors.roleCodes = '至少选择一个角色';
        const allowedRoles = db.roles.filter((role) => role.domain === 'business').map((role) => role.code);
        if (input.roleCodes.some((code) => !allowedRoles.includes(code))) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '系统管理员不得分配管理角色（SOD-04）', message: '系统管理员只能分配业务角色' });
        }
        const sod08 = isSodEnabled(db.sodRules, 'SOD-08');
        if (hasMutuallyExclusiveRoles(input.roleCodes, sod08)) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '同一用户不得同时拥有研发人员与测试人员角色（SOD-08）', message: '不能同时分配研发人员与测试人员角色' });
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const now = this.nowIso();
        const id = nextIdFrom('u', db.users.map((u) => u.id), 3);
        const newUser: User = {
          id,
          name: input.name.trim(),
          employeeNo: input.employeeNo.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          orgId: input.orgId,
          roleCodes: [...input.roleCodes],
          status: 'active',
          dataScope: defaultDataScope(input.roleCodes),
        };
        this.store.transact((draft) => {
          draft.users.push(newUser);
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: newUser.name, summary: `创建用户 ${id}：${newUser.name}` }));
        });
        return this.adminUserSummary(this.store.db, newUser);
      }),

    updateUser: async (ctx: SessionContext, id: string, input: UserUpdateInput): Promise<AdminUserSummary> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const target = this.store.db.users.find((u) => u.id === id);
        const fields: AuditFields = { action: 'admin.user.update', objectType: 'admin', objectId: id, objectLabel: target?.name ?? '用户' };
        this.requirePermission(r, 'admin:user', fields);
        if (!target) throw new ApiError('NOT_FOUND', '未找到用户');
        if (target.id === r.user.id) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '不得修改自己的账号角色或状态（SOD-05）', message: '不得修改自己的账号角色、状态或权限归属' });
        }
        const targetIsAdmin = target.roleCodes.some((code) => {
          const role = this.store.db.roles.find((x) => x.code === code);
          return role ? role.domain !== 'business' : false;
        });
        if (targetIsAdmin) {
          this.deny(r, { ...fields, summary: '系统管理员不得修改管理角色账号（SOD-04）', message: '系统管理员不能修改管理角色账号，请由安全管理员处理管理角色成员' });
        }
        const validation = validateUserUpdateInput(input);
        const errors = { ...validation.fieldErrors };
        if (input.orgId && !this.store.db.orgs.some((o) => o.id === input.orgId)) errors.orgId = '请选择有效的组织';
        const allowedRoles = this.store.db.roles.filter((role) => role.domain === 'business').map((role) => role.code);
        if (input.roleCodes) {
          if (input.roleCodes.some((code) => !allowedRoles.includes(code))) {
            this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '系统管理员不得分配管理角色（SOD-04）', message: '系统管理员只能分配业务角色' });
          }
          const sod08 = isSodEnabled(this.store.db.sodRules, 'SOD-08');
          if (hasMutuallyExclusiveRoles(input.roleCodes, sod08)) {
            this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: '同一用户不得同时拥有研发人员与测试人员角色（SOD-08）', message: '不能同时分配研发人员与测试人员角色' });
          }
        }
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const disabling = input.status === 'disabled' && target.status !== 'disabled';
        this.store.transact((draft) => {
          const u = draft.users.find((x) => x.id === id)!;
          if (input.name !== undefined) u.name = input.name.trim();
          if (input.orgId !== undefined) u.orgId = input.orgId;
          if (input.status !== undefined) u.status = input.status;
          if (input.roleCodes !== undefined) {
            u.roleCodes = [...new Set(input.roleCodes)];
            u.dataScope = defaultDataScope(u.roleCodes);
          }
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            action: disabling ? 'admin.user.disable' : 'admin.user.update',
            objectLabel: u.name,
            summary: disabling ? `停用用户 ${id}：${u.name}` : `修改用户 ${id}：${u.name}`,
          }));
        });
        return this.adminUserSummary(this.store.db, this.store.db.users.find((u) => u.id === id)!);
      }),

    orgs: async (ctx: SessionContext): Promise<Array<{ id: string; name: string; parentId?: string }>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:org', { action: 'auth.denied', objectType: 'admin', objectId: 'orgs', objectLabel: '组织管理' });
        return deepClone(this.store.db.orgs);
      }),

    createOrg: async (ctx: SessionContext, input: OrgInput): Promise<{ id: string; name: string; parentId?: string }> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields: AuditFields = { action: 'admin.org.create', objectType: 'admin', objectId: 'new', objectLabel: input.name || '组织' };
        this.requirePermission(r, 'admin:org', fields);
        const errors: Record<string, string> = {};
        if (!input.name.trim()) errors.name = '请填写组织名称';
        if (input.parentId && !this.store.db.orgs.some((o) => o.id === input.parentId)) errors.parentId = '上级组织不存在';
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        const id = nextIdFrom('org', this.store.db.orgs.map((o) => o.id), 3);
        const org = { id, name: input.name.trim(), ...(input.parentId ? { parentId: input.parentId } : {}) };
        this.store.transact((draft) => {
          draft.orgs.push(org);
          appendAuditToDb(draft, this.event(r, { ...fields, objectId: id, objectLabel: org.name, summary: `创建组织 ${id}：${org.name}` }));
        });
        return { ...org };
      }),

    updateOrg: async (ctx: SessionContext, id: string, input: OrgInput): Promise<{ id: string; name: string; parentId?: string }> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const org = this.store.db.orgs.find((o) => o.id === id);
        const fields: AuditFields = { action: 'admin.org.update', objectType: 'admin', objectId: id, objectLabel: org?.name ?? '组织' };
        this.requirePermission(r, 'admin:org', fields);
        if (!org) throw new ApiError('NOT_FOUND', '未找到组织');
        const errors: Record<string, string> = {};
        if (!input.name.trim()) errors.name = '请填写组织名称';
        if (input.parentId === id) errors.parentId = '上级组织不能是自身';
        if (input.parentId && !this.store.db.orgs.some((o) => o.id === input.parentId)) errors.parentId = '上级组织不存在';
        if (Object.keys(errors).length > 0) this.validationError(r, fields, { fieldErrors: errors });
        this.store.transact((draft) => {
          const target = draft.orgs.find((o) => o.id === id)!;
          target.name = input.name.trim();
          if (input.parentId) target.parentId = input.parentId;
          else delete target.parentId;
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.name, summary: `修改组织 ${id}：${target.name}` }));
        });
        return deepClone(this.store.db.orgs.find((o) => o.id === id)!);
      }),

    adminProjects: async (ctx: SessionContext): Promise<ProjectSummary[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:project', { action: 'auth.denied', objectType: 'admin', objectId: 'projects', objectLabel: '项目基础配置' });
        return this.store.db.projects.map((p) => projectSummary(this.store.db, p, r.user.id));
      }),

    updateAdminProject: async (ctx: SessionContext, id: string, input: AdminProjectUpdateInput): Promise<ProjectSummary> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const project = this.store.db.projects.find((p) => p.id === id);
        const fields: AuditFields = { action: 'admin.project.update', objectType: 'admin', objectId: id, objectLabel: project?.name ?? '项目' };
        this.requirePermission(r, 'admin:project', fields);
        if (!project) throw new ApiError('NOT_FOUND', '未找到项目');
        const validation = this.validateProjectUpdateInput(input);
        if (Object.keys(validation.fieldErrors).length > 0) this.validationError(r, fields, validation);
        this.store.transact((draft) => {
          const target = draft.projects.find((p) => p.id === id)!;
          target.name = input.name.trim();
          target.description = input.description.trim();
          target.status = input.status;
          target.startDate = input.startDate;
          target.endDate = input.endDate;
          appendAuditToDb(draft, this.event(r, { ...fields, objectLabel: target.name, summary: `修改项目基础配置 ${id}：${target.name}` }));
        });
        return projectSummary(this.store.db, this.store.db.projects.find((p) => p.id === id)!, r.user.id);
      }),

    roles: async (ctx: SessionContext): Promise<RoleConfig[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:role', { action: 'auth.denied', objectType: 'admin', objectId: 'roles', objectLabel: '角色权限' });
        const db = this.store.db;
        return db.roles.map((role) => ({
          ...role,
          permissionCodes: [...role.permissionCodes],
          userCount: db.users.filter((u) => u.roleCodes.includes(role.code)).length,
        }));
      }),

    previewRoleChange: async (ctx: SessionContext, input: { roleId: string; permissionCodes: string[] }): Promise<ChangePreview> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:role', { action: 'auth.denied', objectType: 'admin', objectId: input.roleId, objectLabel: '角色权限' });
        return this.computeRoleChange(r, input, false);
      }),

    updateRole: async (ctx: SessionContext, input: RoleChangeInput): Promise<ChangePreview> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields: AuditFields = { action: 'admin.role.update', objectType: 'admin', objectId: input.roleId, objectLabel: '角色权限' };
        this.requirePermission(r, 'admin:role', fields);
        const reasonValidation = validateReason(input.reason);
        if (Object.keys(reasonValidation.fieldErrors).length > 0) this.validationError(r, fields, reasonValidation);
        const preview = this.computeRoleChange(r, { roleId: input.roleId, permissionCodes: input.permissionCodes }, false);
        if (preview.conflicts.length > 0) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: preview.conflicts.join('；'), message: preview.conflicts.join('；') });
        }
        this.store.transact((draft) => {
          const role = draft.roles.find((x) => x.id === input.roleId)!;
          role.permissionCodes = [...new Set(input.permissionCodes)];
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: role.name,
            summary: preview.summary,
            detail: { reason: input.reason.trim(), added: preview.addedPermissions.join(','), removed: preview.removedPermissions.join(',') },
          }));
        });
        return preview;
      }),

    sodRules: async (ctx: SessionContext): Promise<Array<{ id: string; name: string; description: string; enabled: boolean; configurable: boolean; lockedReason?: string }>> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:sod', { action: 'auth.denied', objectType: 'admin', objectId: 'sod', objectLabel: '职责分离规则' });
        return deepClone(this.store.db.sodRules);
      }),

    previewSodChange: async (ctx: SessionContext, input: { ruleId: string; enabled: boolean }): Promise<ChangePreview> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:sod', { action: 'auth.denied', objectType: 'admin', objectId: input.ruleId, objectLabel: '职责分离规则' });
        return this.computeSodChange(r, input);
      }),

    updateSodRule: async (ctx: SessionContext, input: SodChangeInput): Promise<ChangePreview> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields: AuditFields = { action: 'admin.sod.update', objectType: 'admin', objectId: input.ruleId, objectLabel: '职责分离规则' };
        this.requirePermission(r, 'admin:sod', fields);
        const reasonValidation = validateReason(input.reason);
        if (Object.keys(reasonValidation.fieldErrors).length > 0) this.validationError(r, fields, reasonValidation);
        const rule = this.store.db.sodRules.find((x) => x.id === input.ruleId);
        if (!rule) throw new ApiError('NOT_FOUND', '未找到职责分离规则');
        if (!rule.configurable) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: `${rule.id} 为基线锁定规则，不可更改`, message: '该规则为基线锁定规则，不可更改' });
        }
        if (rule.enabled === input.enabled) {
          return this.computeSodChange(r, input);
        }
        const preview = this.computeSodChange(r, input);
        if (preview.conflicts.length > 0) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: preview.conflicts.join('；'), message: preview.conflicts.join('；') });
        }
        this.store.transact((draft) => {
          const target = draft.sodRules.find((x) => x.id === input.ruleId)!;
          target.enabled = input.enabled;
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: `${target.id} ${target.name}`,
            summary: `${input.enabled ? '启用' : '关闭'}职责分离规则 ${target.id}：${target.name}`,
            detail: { ruleId: target.id, enabled: String(input.enabled), reason: input.reason.trim() },
          }));
        });
        return preview;
      }),

    adminRoleMembers: async (ctx: SessionContext, roleCode: string): Promise<AdminMemberSummary[]> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:role', { action: 'auth.denied', objectType: 'admin', objectId: roleCode, objectLabel: '管理角色成员' });
        const role = this.store.db.roles.find((x) => x.code === roleCode);
        if (!role || role.domain === 'business') throw new ApiError('VALIDATION_FAILED', '仅管理角色支持成员管理');
        return this.store.db.users
          .filter((u) => u.roleCodes.includes(roleCode))
          .map((u) => ({
            id: u.id,
            name: u.name,
            roleNames: roleNamesFor(this.store.db, u.roleCodes),
            status: u.status,
            orgName: this.store.db.orgs.find((o) => o.id === u.orgId)?.name ?? '—',
          }));
      }),

    previewAdminRoleChange: async (ctx: SessionContext, input: { roleCode: string; userIds: string[] }): Promise<ChangePreview> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.requirePermission(r, 'admin:role', { action: 'auth.denied', objectType: 'admin', objectId: input.roleCode, objectLabel: '管理角色成员' });
        return this.computeAdminRoleChange(r, input).preview;
      }),

    updateAdminRoleMembers: async (ctx: SessionContext, input: AdminRoleMembersInput): Promise<ChangePreview> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const fields: AuditFields = { action: 'admin.role.members', objectType: 'admin', objectId: input.roleCode, objectLabel: '管理角色成员' };
        this.requirePermission(r, 'admin:role', fields);
        const reasonValidation = validateReason(input.reason);
        if (Object.keys(reasonValidation.fieldErrors).length > 0) this.validationError(r, fields, reasonValidation);
        const { preview, blocking } = this.computeAdminRoleChange(r, input);
        if (blocking.length > 0) {
          this.deny(r, { ...fields, code: 'SOD_VIOLATION', summary: blocking.join('；'), message: blocking.join('；') });
        }
        const role = this.store.db.roles.find((x) => x.code === input.roleCode)!;
        const currentMembers = this.store.db.users.filter((u) => u.roleCodes.includes(input.roleCode)).map((u) => u.id);
        const added = input.userIds.filter((id) => !currentMembers.includes(id));
        const removed = currentMembers.filter((id) => !input.userIds.includes(id));
        this.store.transact((draft) => {
          for (const user of draft.users) {
            if (input.userIds.includes(user.id)) {
              if (!user.roleCodes.includes(input.roleCode)) {
                user.roleCodes = [input.roleCode];
                user.dataScope = 'org';
                user.status = 'active';
              }
            } else if (user.roleCodes.includes(input.roleCode)) {
              user.roleCodes = user.roleCodes.filter((code) => code !== input.roleCode);
              if (user.roleCodes.length === 0) user.status = 'disabled';
            }
          }
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            objectLabel: role.name,
            summary: `调整管理角色「${role.name}」成员：新增 ${added.length} 人、移除 ${removed.length} 人`,
            detail: { reason: input.reason.trim(), added: added.join(','), removed: removed.join(',') },
          }));
        });
        return preview;
      }),
  } as DataSource['admin'];

  private computeRoleChange(
    r: Resolved,
    input: { roleId: string; permissionCodes: string[] },
    _isUpdate: boolean,
  ): ChangePreview {
    const db = this.store.db;
    const role = db.roles.find((x) => x.id === input.roleId);
    if (!role) throw new ApiError('NOT_FOUND', '未找到角色');
    if (role.domain !== 'business' || role.lockedPermissions) {
      this.deny(
        r,
        {
          action: 'admin.role.update',
          objectType: 'admin',
          objectId: role.id,
          objectLabel: role.name,
          code: 'SOD_VIOLATION',
          summary: `三员角色「${role.name}」权限包为内置只读（SOD-04）`,
          message: '三员角色的管理域权限包为内置只读，不可修改',
        },
      );
    }
    const known = new Map(PERMISSIONS.map((p) => [p.code, p]));
    const next = [...new Set(input.permissionCodes)];
    const unknown = next.filter((code) => !known.has(code as never));
    if (unknown.length > 0) {
      this.validationError(
        r,
        { action: 'admin.role.update', objectType: 'admin', objectId: role.id, objectLabel: role.name },
        { fieldErrors: { permissionCodes: `包含未知权限：${unknown.join('、')}` } },
      );
    }
    const management = next.filter(MANAGEMENT_PERMISSION);
    if (management.length > 0) {
      this.deny(r, {
        action: 'admin.role.update',
        objectType: 'admin',
        objectId: role.id,
        objectLabel: role.name,
        code: 'SOD_VIOLATION',
        summary: '业务角色不得包含管理域或审计权限（SOD-05）',
        message: `业务角色不得包含管理域或审计权限：${management.map(permissionName).join('、')}`,
      });
    }
    const previous = new Set(role.permissionCodes);
    const added = next.filter((code) => !previous.has(code));
    const removed = role.permissionCodes.filter((code) => !next.includes(code));
    const affectedUsers = db.users
      .filter((u) => u.roleCodes.includes(role.code))
      .map((u) => ({ id: u.id, name: u.name }));
    return {
      title: `调整角色「${role.name}」权限`,
      summary: `新增 ${added.length} 项权限，移除 ${removed.length} 项权限，影响 ${affectedUsers.length} 名用户`,
      affectedUsers,
      addedPermissions: added,
      removedPermissions: removed,
      conflicts: [],
    };
  }

  private computeSodChange(r: Resolved, input: { ruleId: string; enabled: boolean }): ChangePreview {
    const db = this.store.db;
    const rule = db.sodRules.find((x) => x.id === input.ruleId);
    if (!rule) throw new ApiError('NOT_FOUND', '未找到职责分离规则');
    if (!rule.configurable) {
      this.deny(r, {
        action: 'admin.sod.update',
        objectType: 'admin',
        objectId: rule.id,
        objectLabel: rule.name,
        code: 'SOD_VIOLATION',
        summary: `${rule.id} 为基线锁定规则，不可更改`,
        message: '该规则为基线锁定规则，不可更改',
      });
    }
    const affectedUsers = db.users
      .filter((u) => u.roleCodes.includes('developer') || u.roleCodes.includes('tester'))
      .map((u) => ({ id: u.id, name: u.name }));
    const conflicts: string[] = [];
    if (rule.id === 'SOD-08' && input.enabled) {
      for (const user of db.users) {
        if (user.status === 'active' && user.roleCodes.includes('developer') && user.roleCodes.includes('tester')) {
          conflicts.push(`用户 ${user.name} 同时拥有研发人员与测试人员角色，启用前需先调整角色`);
        }
      }
    }
    return {
      title: `${input.enabled ? '启用' : '关闭'}职责分离规则 ${rule.id}`,
      summary: `${rule.name}：${input.enabled ? '启用' : '关闭'}`,
      affectedUsers,
      addedPermissions: [],
      removedPermissions: [],
      conflicts,
    };
  }

  private computeAdminRoleChange(
    r: Resolved,
    input: { roleCode: string; userIds: string[] },
  ): { preview: ChangePreview; blocking: string[] } {
    const db = this.store.db;
    const role = db.roles.find((x) => x.code === input.roleCode);
    if (!role || role.domain === 'business') {
      throw new ApiError('VALIDATION_FAILED', '仅管理角色支持成员管理', {
        fieldErrors: { roleCode: '请选择有效的管理角色' },
      });
    }
    const uniqueIds = [...new Set(input.userIds)];
    const missing = uniqueIds.filter((id) => !db.users.some((u) => u.id === id));
    if (missing.length > 0) {
      throw new ApiError('VALIDATION_FAILED', '包含不存在的用户', {
        fieldErrors: { userIds: `用户不存在：${missing.join('、')}` },
      });
    }
    const blocking: string[] = [];
    if (uniqueIds.includes(r.user.id) && !r.user.roleCodes.includes(role.code)) {
      blocking.push('任何管理员不得把自己加入其他管理角色（SOD-05）');
    }
    if (!uniqueIds.includes(r.user.id) && r.user.roleCodes.includes(role.code)) {
      blocking.push('任何管理员不得修改自己的管理角色归属（SOD-05）');
    }
    const currentMembers = db.users.filter((u) => u.roleCodes.includes(role.code)).map((u) => u.id);
    const added = uniqueIds.filter((id) => !currentMembers.includes(id));
    const removed = currentMembers.filter((id) => !uniqueIds.includes(id));
    const adminRoleCodes = db.roles.filter((x) => x.domain !== 'business').map((x) => x.code);

    // 最后管理员保护 & 多管理角色检查
    const finalAdminMembership = new Map<string, Set<string>>();
    for (const code of adminRoleCodes) {
      const members = new Set(
        db.users
          .filter((u) => u.status === 'active' && u.roleCodes.includes(code))
          .map((u) => u.id),
      );
      finalAdminMembership.set(code, members);
    }
    for (const id of removed) {
      for (const set of finalAdminMembership.values()) set.delete(id);
    }
    for (const id of uniqueIds) {
      for (const [code, set] of finalAdminMembership.entries()) {
        if (code !== role.code) set.delete(id);
      }
    }
    const targetSet = finalAdminMembership.get(role.code)!;
    for (const id of uniqueIds) targetSet.add(id);

    for (const code of adminRoleCodes) {
      const set = finalAdminMembership.get(code)!;
      if (set.size === 0) {
        const adminRole = db.roles.find((x) => x.code === code);
        blocking.push(`至少保留一名启用的${adminRole?.name ?? code}（SOD-07）`);
      }
    }
    for (const id of added) {
      const user = db.users.find((u) => u.id === id);
      if (!user) continue;
      if (user.roleCodes.includes('developer') && user.roleCodes.includes('tester')) {
        blocking.push(`用户 ${user.name} 同时拥有研发与测试角色，请先调整（SOD-08）`);
      }
    }
    const affectedUsers = [...new Set([...added, ...removed])].map((id) => ({
      id,
      name: db.users.find((u) => u.id === id)?.name ?? id,
    }));
    const preview: ChangePreview = {
      title: `调整管理角色「${role.name}」成员`,
      summary: `新增 ${added.length} 人、移除 ${removed.length} 人；管理员账号仅保留单一管理角色`,
      affectedUsers,
      addedPermissions: [],
      removedPermissions: [],
      conflicts: blocking,
    };
    return { preview, blocking };
  }

  // ---------------- sensitive ----------------

  sensitive = {
    reveal: async (
      ctx: SessionContext,
      entityType: 'user',
      entityId: string,
      field: SensitiveField,
      reason?: string,
    ): Promise<{ value: string }> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const target = this.store.db.users.find((u) => u.id === entityId);
        const fields: AuditFields = {
          action: 'sensitive.reveal',
          objectType: 'sensitive',
          objectId: entityId,
          objectLabel: target?.name ?? '用户',
        };
        if (entityType !== 'user') throw new ApiError('VALIDATION_FAILED', '不支持的敏感对象类型');
        if (!hasPermission(r.ctx, 'sensitive:view')) {
          this.deny(r, { ...fields, summary: '当前身份无敏感信息查看权限（SOD-04）' });
        }
        if (!target) throw new ApiError('NOT_FOUND', '未找到用户');
        if (!this.canRevealTarget(r, target)) {
          this.deny(r, { ...fields, summary: '超出敏感信息查看对象范围', message: '只能查看授权对象范围内的敏感信息' });
        }
        if (!['phone', 'email', 'employeeNo'].includes(field)) {
          throw new ApiError('VALIDATION_FAILED', '不支持的敏感字段');
        }
        const label = SENSITIVE_FIELD_LABELS[field];
        this.store.transact((draft) => {
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            summary: `查看敏感字段：${label}（对象 ${target.name}）`,
            detail: { field, ...(reason?.trim() ? { reason: reason.trim() } : {}) },
          }));
        });
        return { value: target[field] };
      }),

    copy: async (ctx: SessionContext, entityType: 'user', entityId: string, field: SensitiveField): Promise<void> =>
      this.run(() => {
        const r = this.resolve(ctx);
        const target = this.store.db.users.find((u) => u.id === entityId);
        const fields: AuditFields = {
          action: 'sensitive.copy',
          objectType: 'sensitive',
          objectId: entityId,
          objectLabel: target?.name ?? '用户',
        };
        if (entityType !== 'user') throw new ApiError('VALIDATION_FAILED', '不支持的敏感对象类型');
        if (!hasPermission(r.ctx, 'sensitive:view')) {
          this.deny(r, { ...fields, summary: '当前身份无敏感信息复制权限（SOD-04）' });
        }
        if (!target) throw new ApiError('NOT_FOUND', '未找到用户');
        if (!this.canRevealTarget(r, target)) {
          this.deny(r, { ...fields, summary: '超出敏感信息复制对象范围', message: '只能复制授权对象范围内的敏感信息' });
        }
        if (!['phone', 'email', 'employeeNo'].includes(field)) {
          throw new ApiError('VALIDATION_FAILED', '不支持的敏感字段');
        }
        const label = SENSITIVE_FIELD_LABELS[field];
        this.store.transact((draft) => {
          appendAuditToDb(draft, this.event(r, {
            ...fields,
            summary: `复制敏感字段：${label}（对象 ${target.name}）`,
            detail: { field },
          }));
        });
      }),
  } as DataSource['sensitive'];

  private canRevealTarget(r: Resolved, target: User): boolean {
    if (r.ctx.permissions.includes('admin:user')) return true;
    if (!r.ctx.permissions.includes('sensitive:view')) return false;
    // PMO 仅可查看其担任项目经理的授权项目成员
    const managedProjectIds = this.store.db.projectMembers
      .filter((m) => m.userId === r.user.id && m.projectRole === 'project_manager')
      .map((m) => m.projectId)
      .filter((pid) => r.ctx.accessibleProjectIds.includes(pid));
    return this.store.db.projectMembers.some(
      (m) => m.userId === target.id && managedProjectIds.includes(m.projectId),
    );
  }

  // ---------------- demo ----------------

  demo = {
    reset: async (ctx: SessionContext): Promise<void> =>
      this.run(() => {
        const r = this.resolve(ctx);
        this.store.reset({ id: r.user.id, name: r.user.name, role: r.ctx.roleNames.join('/') });
        this.injector.clear();
      }),

    injectFailure: async (ctx: SessionContext, target: MockFailureTarget): Promise<void> =>
      this.run(() => {
        this.resolve(ctx);
        this.injector.inject(target);
      }),
  } as DataSource['demo'];
}

function resolvePermissionsFor(db: MockDb, roleCodes: string[]): string[] {
  const set = new Set<string>();
  for (const code of roleCodes) {
    const role = db.roles.find((r) => r.code === code);
    if (role) role.permissionCodes.forEach((p) => set.add(p));
  }
  return [...set];
}
