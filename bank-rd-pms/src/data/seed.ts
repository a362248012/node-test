import { SOD_RULE_DEFS } from '../domain/sod';
import { ROLE_DEFINITIONS } from '../domain/roles';
import type {
  ApprovalTask,
  AuditEvent,
  AuditExportRecord,
  Defect,
  MockDb,
  Plan,
  Priority,
  Project,
  ProjectMember,
  ReleaseRequest,
  Requirement,
  RequirementStatus,
  StatusHistoryEntry,
  Task,
  TaskStatus,
  TestCase,
  TestExecution,
  TestResult,
  User,
} from '../domain/types';

export const SCHEMA_VERSION = 1;
export const SEED_VERSION = 1;

const pad = (n: number) => String(n).padStart(2, '0');

export function offsetDate(baseDate: string, days: number): string {
  const date = new Date(`${baseDate}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function offsetIso(baseDate: string, days: number, time = '09:00:00'): string {
  return `${offsetDate(baseDate, days)}T${time}`;
}

function at<T>(arr: T[], index: number): T {
  const value = arr[index];
  if (value === undefined) throw new Error('seed index out of range');
  return value;
}

const ORGS = [
  { id: 'org-hq', name: '总行科技部' },
  { id: 'org-rd', name: '研发中心', parentId: 'org-hq' },
  { id: 'org-qa', name: '测试中心', parentId: 'org-hq' },
  { id: 'org-ops', name: '运维中心', parentId: 'org-hq' },
];

const USERS: User[] = [
  { id: 'u-pm', name: '陈产品', employeeNo: 'E100001', phone: '13800000001', email: 'chen.chanpin@demo.bank.example', orgId: 'org-rd', roleCodes: ['product_manager'], status: 'active', dataScope: 'project' },
  { id: 'u-pmo', name: '周项目', employeeNo: 'E100002', phone: '13800000002', email: 'zhou.xiangmu@demo.bank.example', orgId: 'org-rd', roleCodes: ['pmo'], status: 'active', dataScope: 'project_set' },
  { id: 'u-dev1', name: '李研发', employeeNo: 'E100003', phone: '13800000003', email: 'li.yanfa@demo.bank.example', orgId: 'org-rd', roleCodes: ['developer'], status: 'active', dataScope: 'project' },
  { id: 'u-dev2', name: '王研发', employeeNo: 'E100004', phone: '13800000004', email: 'wang.yanfa@demo.bank.example', orgId: 'org-rd', roleCodes: ['developer'], status: 'active', dataScope: 'project' },
  { id: 'u-qa1', name: '赵测试', employeeNo: 'E100005', phone: '13800000005', email: 'zhao.ceshi@demo.bank.example', orgId: 'org-qa', roleCodes: ['tester'], status: 'active', dataScope: 'project' },
  { id: 'u-rel1', name: '孙投产', employeeNo: 'E100006', phone: '13800000006', email: 'sun.touchan@demo.bank.example', orgId: 'org-ops', roleCodes: ['release_manager'], status: 'active', dataScope: 'project' },
  { id: 'u-rel2', name: '钱审批', employeeNo: 'E100007', phone: '13800000007', email: 'qian.shenpi@demo.bank.example', orgId: 'org-ops', roleCodes: ['release_manager'], status: 'active', dataScope: 'project' },
  { id: 'u-sys', name: '吴系统', employeeNo: 'E100008', phone: '13800000008', email: 'wu.xitong@demo.bank.example', orgId: 'org-ops', roleCodes: ['sys_admin'], status: 'active', dataScope: 'org' },
  { id: 'u-sec', name: '郑安全', employeeNo: 'E100009', phone: '13800000009', email: 'zheng.anquan@demo.bank.example', orgId: 'org-ops', roleCodes: ['sec_admin'], status: 'active', dataScope: 'org' },
  { id: 'u-audit1', name: '冯审计', employeeNo: 'E100010', phone: '13800000010', email: 'feng.shenji@demo.bank.example', orgId: 'org-ops', roleCodes: ['audit_admin'], status: 'active', dataScope: 'org' },
  { id: 'u-audit2', name: '蒋审计', employeeNo: 'E100011', phone: '13800000011', email: 'jiang.shenji@demo.bank.example', orgId: 'org-ops', roleCodes: ['audit_admin'], status: 'active', dataScope: 'org' },
  { id: 'u-viewer', name: '陈访客', employeeNo: 'E100012', phone: '13800000012', email: 'chen.fangke@demo.bank.example', orgId: 'org-rd', roleCodes: ['viewer'], status: 'active', dataScope: 'project' },
];

const PROJECTS: Project[] = [
  { id: 'PRJ-001', code: 'PRJ-001', name: '核心系统升级', description: '核心账务与柜面系统升级改造，覆盖接口适配、账务切换与数据迁移。', status: 'in_progress', managerId: 'u-pmo', setIds: ['PS-001'], startDate: '', endDate: '', createdAt: '' },
  { id: 'PRJ-002', code: 'PRJ-002', name: '手机银行 6.0', description: '手机银行客户端与后端服务升级，覆盖登录、转账、推送与适老化。', status: 'in_progress', managerId: 'u-pmo', setIds: ['PS-001'], startDate: '', endDate: '', createdAt: '' },
  { id: 'PRJ-003', code: 'PRJ-003', name: '数据中台', description: '数据中台指标口径、实时链路与数据质量能力建设。', status: 'in_progress', managerId: 'u-pmo', setIds: ['PS-002'], startDate: '', endDate: '', createdAt: '' },
  { id: 'PRJ-004', code: 'PRJ-004', name: '国际结算改造', description: '国际结算报文转换与跨境支付合规校验改造（当前暂停）。', status: 'paused', managerId: 'u-pmo', setIds: ['PS-002'], startDate: '', endDate: '', createdAt: '' },
  { id: 'PRJ-005', code: 'PRJ-005', name: '新核心外围适配', description: '新核心外围系统适配筹备项目，用于演示无业务数据空态。', status: 'planning', managerId: 'u-pmo', setIds: ['PS-002'], startDate: '', endDate: '', createdAt: '' },
];

const MEMBERS: ProjectMember[] = [
  ...['u-pm', 'u-pmo', 'u-dev1', 'u-dev2', 'u-qa1', 'u-rel1', 'u-rel2', 'u-viewer'].map((userId) => ({
    projectId: 'PRJ-001',
    userId,
    projectRole:
      userId === 'u-pm'
        ? ('product' as const)
        : userId === 'u-pmo'
          ? ('project_manager' as const)
          : userId === 'u-dev1' || userId === 'u-dev2'
            ? ('developer' as const)
            : userId === 'u-qa1'
              ? ('tester' as const)
              : userId === 'u-rel1' || userId === 'u-rel2'
                ? ('release' as const)
                : ('viewer' as const),
  })),
  ...['u-pm', 'u-pmo', 'u-dev2', 'u-qa1', 'u-rel1', 'u-rel2'].map((userId) => ({
    projectId: 'PRJ-002',
    userId,
    projectRole:
      userId === 'u-pm'
        ? ('product' as const)
        : userId === 'u-pmo'
          ? ('project_manager' as const)
          : userId === 'u-dev2'
            ? ('developer' as const)
            : userId === 'u-qa1'
              ? ('tester' as const)
              : ('release' as const),
  })),
  ...['u-pm', 'u-pmo', 'u-dev1', 'u-qa1', 'u-rel1'].map((userId) => ({
    projectId: 'PRJ-003',
    userId,
    projectRole:
      userId === 'u-pm'
        ? ('product' as const)
        : userId === 'u-pmo'
          ? ('project_manager' as const)
          : userId === 'u-dev1'
            ? ('developer' as const)
            : userId === 'u-qa1'
              ? ('tester' as const)
              : ('release' as const),
  })),
  { projectId: 'PRJ-004', userId: 'u-pm', projectRole: 'product' },
  { projectId: 'PRJ-004', userId: 'u-pmo', projectRole: 'project_manager' },
  { projectId: 'PRJ-005', userId: 'u-pm', projectRole: 'product' },
  { projectId: 'PRJ-005', userId: 'u-pmo', projectRole: 'project_manager' },
];

const REQ_SEED: Array<{
  projectId: string;
  title: string;
  priority: Priority;
  status: RequirementStatus;
  planId?: string;
  offset: number;
}> = [
  { projectId: 'PRJ-001', title: '核心系统接口适配', priority: 'P0', status: 'in_progress', planId: 'PLAN-001', offset: -70 },
  { projectId: 'PRJ-001', title: '交易幂等与防重控制', priority: 'P0', status: 'testing', planId: 'PLAN-001', offset: -64 },
  { projectId: 'PRJ-001', title: '客户信息脱敏展示', priority: 'P1', status: 'approved', planId: 'PLAN-001', offset: -58 },
  { projectId: 'PRJ-001', title: '批量对账任务优化', priority: 'P1', status: 'submitted', planId: 'PLAN-002', offset: -52 },
  { projectId: 'PRJ-001', title: '核心账务日终切换', priority: 'P0', status: 'draft', planId: 'PLAN-002', offset: -46 },
  { projectId: 'PRJ-001', title: '限额校验规则升级', priority: 'P1', status: 'released', planId: 'PLAN-001', offset: -72 },
  { projectId: 'PRJ-001', title: '存量数据迁移校验', priority: 'P2', status: 'in_progress', planId: 'PLAN-002', offset: -40 },
  { projectId: 'PRJ-001', title: '异常交易监控指标', priority: 'P2', status: 'rejected', planId: 'PLAN-001', offset: -56 },
  { projectId: 'PRJ-001', title: '柜面交互兼容性改造', priority: 'P2', status: 'closed', planId: 'PLAN-001', offset: -78 },
  { projectId: 'PRJ-001', title: '旧版接口下线评估', priority: 'P3', status: 'cancelled', planId: 'PLAN-002', offset: -50 },
  { projectId: 'PRJ-002', title: '手机银行登录体验优化', priority: 'P1', status: 'in_progress', planId: 'PLAN-003', offset: -60 },
  { projectId: 'PRJ-002', title: '生物识别风控接入', priority: 'P0', status: 'testing', planId: 'PLAN-003', offset: -55 },
  { projectId: 'PRJ-002', title: '转账流程简化', priority: 'P1', status: 'approved', planId: 'PLAN-003', offset: -48 },
  { projectId: 'PRJ-002', title: '消息推送合规改造', priority: 'P1', status: 'submitted', planId: 'PLAN-004', offset: -42 },
  { projectId: 'PRJ-002', title: '适老化界面适配', priority: 'P2', status: 'draft', planId: 'PLAN-004', offset: -36 },
  { projectId: 'PRJ-002', title: '鸿蒙客户端适配评估', priority: 'P2', status: 'draft', planId: 'PLAN-004', offset: -30 },
  { projectId: 'PRJ-002', title: '灰度发布开关能力', priority: 'P1', status: 'released', planId: 'PLAN-003', offset: -66 },
  { projectId: 'PRJ-003', title: '数据中台指标口径统一', priority: 'P1', status: 'in_progress', planId: 'PLAN-005', offset: -58 },
  { projectId: 'PRJ-003', title: '实时数据链路扩容', priority: 'P0', status: 'testing', planId: 'PLAN-005', offset: -54 },
  { projectId: 'PRJ-003', title: '数据质量稽核规则', priority: 'P2', status: 'approved', planId: 'PLAN-005', offset: -44 },
  { projectId: 'PRJ-003', title: '报表查询性能优化', priority: 'P2', status: 'submitted', planId: 'PLAN-006', offset: -38 },
  { projectId: 'PRJ-003', title: '数据资产目录补充', priority: 'P3', status: 'draft', planId: 'PLAN-006', offset: -32 },
  { projectId: 'PRJ-004', title: '国际结算报文转换', priority: 'P1', status: 'draft', planId: 'PLAN-007', offset: -34 },
  { projectId: 'PRJ-004', title: '跨境支付合规校验', priority: 'P2', status: 'in_progress', planId: 'PLAN-007', offset: -28 },
];

const PLAN_SEED: Array<{
  id: string;
  projectId: string;
  name: string;
  goal: string;
  startOffset: number;
  endOffset: number;
  status: Plan['status'];
  ownerId: string;
  requirementIds: string[];
}> = [
  { id: 'PLAN-001', projectId: 'PRJ-001', name: '核心迭代一', goal: '完成接口适配、幂等控制与限额规则升级', startOffset: -30, endOffset: 15, status: 'active', ownerId: 'u-pmo', requirementIds: ['REQ-001', 'REQ-002', 'REQ-003', 'REQ-006', 'REQ-008', 'REQ-009'] },
  { id: 'PLAN-002', projectId: 'PRJ-001', name: '核心迭代二', goal: '完成日终切换、对账优化与数据迁移校验', startOffset: 5, endOffset: 45, status: 'planned', ownerId: 'u-pmo', requirementIds: ['REQ-004', 'REQ-005', 'REQ-007', 'REQ-010'] },
  { id: 'PLAN-003', projectId: 'PRJ-002', name: '手机银行迭代一', goal: '完成登录优化、生物识别与转账流程简化', startOffset: -25, endOffset: 20, status: 'active', ownerId: 'u-pmo', requirementIds: ['REQ-011', 'REQ-012', 'REQ-013', 'REQ-017'] },
  { id: 'PLAN-004', projectId: 'PRJ-002', name: '手机银行迭代二', goal: '完成消息推送合规、适老化与鸿蒙适配评估', startOffset: 10, endOffset: 50, status: 'planned', ownerId: 'u-pmo', requirementIds: ['REQ-014', 'REQ-015', 'REQ-016'] },
  { id: 'PLAN-005', projectId: 'PRJ-003', name: '数据中台迭代一', goal: '统一指标口径并扩容实时数据链路', startOffset: -20, endOffset: 25, status: 'active', ownerId: 'u-pmo', requirementIds: ['REQ-018', 'REQ-019', 'REQ-020'] },
  { id: 'PLAN-006', projectId: 'PRJ-003', name: '数据中台迭代二', goal: '优化报表查询性能并补充数据资产目录', startOffset: 8, endOffset: 40, status: 'planned', ownerId: 'u-pmo', requirementIds: ['REQ-021', 'REQ-022'] },
  { id: 'PLAN-007', projectId: 'PRJ-004', name: '国际结算迭代一', goal: '完成报文转换与跨境支付合规校验（项目暂停）', startOffset: -15, endOffset: 30, status: 'planned', ownerId: 'u-pmo', requirementIds: ['REQ-023', 'REQ-024'] },
  { id: 'PLAN-008', projectId: 'PRJ-001', name: '核心迭代三（规划中）', goal: '核心系统后续优化与外围适配规划', startOffset: 20, endOffset: 60, status: 'planned', ownerId: 'u-pmo', requirementIds: [] },
];

const ASSIGNEE_POOL: Record<string, string[]> = {
  'PRJ-001': ['u-dev1', 'u-dev2', 'u-pm', 'u-qa1', 'u-rel1'],
  'PRJ-002': ['u-dev2', 'u-qa1', 'u-rel1', 'u-pm'],
  'PRJ-003': ['u-dev1', 'u-qa1', 'u-rel1', 'u-pm'],
  'PRJ-004': ['u-pm', 'u-pmo'],
};

const TASK_TITLES = [
  '接口契约评审与字段映射',
  '核心逻辑编码与单元测试',
  '联调环境验证与缺陷修复',
  '数据迁移脚本编写与校验',
  '性能压测与容量评估',
  '安全合规检查与整改',
  '操作手册与投产文档编写',
  '灰度验证与回滚演练',
];

function buildSeedUsers(): User[] {
  return USERS.map((u) => ({ ...u, roleCodes: [...u.roleCodes] }));
}

export function createSeedDb(baseDate: string): MockDb {
  const projects: Project[] = PROJECTS.map((p, idx) => ({
    ...p,
    startDate: offsetDate(baseDate, -120 + idx * 15),
    endDate: offsetDate(baseDate, 90 - idx * 5),
    createdAt: offsetIso(baseDate, -140 + idx * 10, '09:00:00'),
  }));

  const requirements: Requirement[] = REQ_SEED.map((seed, index) => {
    const id = `REQ-${String(index + 1).padStart(3, '0')}`;
    const createdAt = offsetIso(baseDate, seed.offset, '10:00:00');
    const updatedAt = offsetIso(baseDate, seed.offset + 2 + (index % 5), '15:30:00');
    const history: StatusHistoryEntry[] = [
      { at: createdAt, from: null, to: 'draft', actorId: 'u-pm' },
    ];
    if (seed.status !== 'draft') {
      history.push({ at: updatedAt, from: 'draft', to: seed.status, actorId: 'u-pm', note: '按流程推进需求状态' });
    }
    return {
      id,
      projectId: seed.projectId,
      title: seed.title,
      description: `${seed.title}：按银行研发规范完成需求分析、实现与验证，确保与关联系统兼容。`,
      acceptanceCriteria: `1. ${seed.title}功能通过评审；2. 相关接口与边界场景验证通过；3. 上线前完成回滚与监控确认。`,
      priority: seed.priority,
      status: seed.status,
      ownerId: 'u-pm',
      creatorId: 'u-pm',
      ...(seed.planId ? { planId: seed.planId } : {}),
      createdAt,
      updatedAt,
      statusHistory: history,
    };
  });

  const plans: Plan[] = PLAN_SEED.map((seed, index) => ({
    id: seed.id,
    projectId: seed.projectId,
    name: seed.name,
    goal: seed.goal,
    startDate: offsetDate(baseDate, seed.startOffset),
    endDate: offsetDate(baseDate, seed.endOffset),
    status: seed.status,
    ownerId: seed.ownerId,
    requirementIds: [...seed.requirementIds],
    createdAt: offsetIso(baseDate, -80 + index * 4, '11:00:00'),
    updatedAt: offsetIso(baseDate, -10 + index, '16:00:00'),
  }));

  const tasks: Task[] = [];
  const taskConfig: Array<{ projectId: string; count: number }> = [
    { projectId: 'PRJ-001', count: 42 },
    { projectId: 'PRJ-002', count: 30 },
    { projectId: 'PRJ-003', count: 22 },
    { projectId: 'PRJ-004', count: 16 },
  ];
  let taskCounter = 0;
  for (const config of taskConfig) {
    const projectPlans = plans.filter((p) => p.projectId === config.projectId);
    const projectReqs = requirements.filter((r) => r.projectId === config.projectId);
    const assignees = ASSIGNEE_POOL[config.projectId] ?? ['u-pmo'];
    for (let j = 0; j < config.count; j += 1) {
      taskCounter += 1;
      const id = `TASK-${String(taskCounter).padStart(3, '0')}`;
      const plan = at(projectPlans, j % projectPlans.length);
      const req = at(projectReqs, j % projectReqs.length);
      const assigneeId = at(assignees, j % assignees.length);
      let status: TaskStatus;
      const mod = j % 8;
      if (mod === 1 || mod === 2) status = 'done';
      else if (mod === 3) status = 'closed';
      else if (mod === 4) status = 'todo';
      else if (mod === 0) status = 'blocked';
      else if (mod === 7) status = 'todo';
      else status = 'in_progress';
      const isOverdue = j % 6 === 0 && status !== 'done' && status !== 'closed';
      const dueOffset = status === 'done' || status === 'closed' ? -(5 + (j % 10)) : isOverdue ? -(2 + (j % 3)) : 6 + (j % 14);
      const createdAt = offsetIso(baseDate, -(85 - (j % 55)), '09:30:00');
      const updatedAt = offsetIso(baseDate, -(40 - (j % 35)), '17:20:00');
      const history: StatusHistoryEntry[] = [
        { at: createdAt, from: null, to: 'todo', actorId: 'u-pmo' },
      ];
      if (status !== 'todo') {
        history.push({
          at: updatedAt,
          from: 'todo',
          to: status,
          actorId: assigneeId,
          ...(status === 'blocked' ? { note: '等待外部接口联调环境就绪' } : {}),
        });
      }
      tasks.push({
        id,
        projectId: config.projectId,
        planId: plan.id,
        requirementId: req.id,
        title: `${at(TASK_TITLES, j % TASK_TITLES.length)}（${id}）`,
        description: `围绕「${req.title}」完成${at(TASK_TITLES, j % TASK_TITLES.length)}，并留存验证记录。`,
        assigneeId,
        status,
        priority: at<Priority>(['P0', 'P1', 'P2', 'P3'] as Priority[], j % 4),
        dueDate: offsetDate(baseDate, dueOffset),
        ...(status === 'blocked' ? { blockedReason: '等待外部接口联调环境就绪' } : {}),
        createdAt,
        updatedAt,
        statusHistory: history,
      });
    }
  }

  const testCases: TestCase[] = [];
  const tcConfig = [
    { projectId: 'PRJ-001', count: 7 },
    { projectId: 'PRJ-002', count: 4 },
    { projectId: 'PRJ-003', count: 3 },
    { projectId: 'PRJ-004', count: 2 },
  ];
  let caseCounter = 0;
  const tcOwners: Record<string, string> = {
    'PRJ-001': 'u-qa1',
    'PRJ-002': 'u-qa1',
    'PRJ-003': 'u-qa1',
    'PRJ-004': 'u-qa1',
  };
  for (const config of tcConfig) {
    const reqs = requirements.filter((r) => r.projectId === config.projectId);
    for (let j = 0; j < config.count; j += 1) {
      caseCounter += 1;
      const id = `TC-${String(caseCounter).padStart(3, '0')}`;
      const req = at(reqs, j % reqs.length);
      testCases.push({
        id,
        projectId: config.projectId,
        requirementId: req.id,
        title: `${req.title} - 验证场景 ${j + 1}`,
        precondition: '已准备测试环境与合成测试数据，相关服务已部署。',
        steps: [
          { step: '进入对应业务页面并选择测试数据', expected: '页面正常展示，数据加载完成' },
          { step: '执行核心操作并提交', expected: '操作成功，状态与审计记录正确' },
          { step: '检查边界条件与异常提示', expected: '异常被拦截并给出可理解提示' },
        ],
        priority: at<Priority>(['P0', 'P1', 'P2', 'P3'] as Priority[], j % 4),
        status: id === 'TC-016' ? 'archived' : 'active',
        ownerId: tcOwners[config.projectId] ?? 'u-qa1',
        createdAt: offsetIso(baseDate, -50 + j * 2, '10:15:00'),
        updatedAt: offsetIso(baseDate, -30 + j, '14:40:00'),
      });
    }
  }

  const testExecutions: TestExecution[] = [];
  const resultCycle: TestResult[] = ['passed', 'failed', 'passed', 'blocked', 'passed', 'failed', 'passed'];
  let executionCounter = 0;
  const failedExecutionIds: string[] = [];
  for (const testCase of testCases) {
    const execCount = testCase.projectId === 'PRJ-004' || testCase.status === 'archived' ? 1 : 2;
    for (let k = 0; k < execCount; k += 1) {
      executionCounter += 1;
      const id = `TE-${String(executionCounter).padStart(3, '0')}`;
      const result = at(resultCycle, (executionCounter - 1) % resultCycle.length);
      const execution: TestExecution = {
        id,
        caseId: testCase.id,
        projectId: testCase.projectId,
        ...(testCase.requirementId ? { requirementId: testCase.requirementId } : {}),
        result,
        note:
          result === 'passed'
            ? '执行结果符合预期，关键字段与状态校验通过。'
            : result === 'failed'
              ? `第 ${executionCounter} 次执行失败：结果与预期不一致，需研发定位。`
              : `第 ${executionCounter} 次执行阻塞：依赖环境暂不可用。`,
        executorId: 'u-qa1',
        executedAt: offsetIso(baseDate, -(30 - (executionCounter % 26)), '16:10:00'),
      };
      testExecutions.push(execution);
      if (result === 'failed') failedExecutionIds.push(id);
    }
  }

  const defects: Defect[] = [];
  const defectConfig = [
    { projectId: 'PRJ-001', count: 11 },
    { projectId: 'PRJ-002', count: 7 },
    { projectId: 'PRJ-003', count: 4 },
    { projectId: 'PRJ-004', count: 2 },
  ];
  const usedExecutions = new Set<string>();
  let defectCounter = 0;
  const severityCycle: Defect['severity'][] = ['fatal', 'serious', 'normal', 'minor', 'serious', 'normal', 'fatal', 'minor'];
  const defectStatusCycle: Defect['status'][] = ['open', 'in_progress', 'resolved', 'verified', 'closed', 'reopened', 'open', 'in_progress'];
  for (const config of defectConfig) {
    const projectTasks = tasks.filter((t) => t.projectId === config.projectId);
    const projectReqs = requirements.filter((r) => r.projectId === config.projectId);
    const assignees = (ASSIGNEE_POOL[config.projectId] ?? ['u-pmo']).filter((id) => id !== 'u-pm');
    for (let j = 0; j < config.count; j += 1) {
      defectCounter += 1;
      const id = `DEF-${String(defectCounter).padStart(3, '0')}`;
      const severity = at(severityCycle, j % severityCycle.length);
      const status = at(defectStatusCycle, j % defectStatusCycle.length);
      const req = at(projectReqs, j % projectReqs.length);
      const task = at(projectTasks, (j * 3) % projectTasks.length);
      const failedId = failedExecutionIds.find((execId) => {
        if (usedExecutions.has(execId)) return false;
        const execution = testExecutions.find((e) => e.id === execId);
        return execution?.projectId === config.projectId;
      });
      if (failedId) usedExecutions.add(failedId);
      const createdAt = offsetIso(baseDate, -(28 - (defectCounter % 22)), '11:20:00');
      const updatedAt = offsetIso(baseDate, -(20 - (defectCounter % 16)), '15:00:00');
      const overdue = j % 4 === 0 && status !== 'closed';
      const history: StatusHistoryEntry[] = [
        { at: createdAt, from: null, to: 'open', actorId: 'u-qa1' },
      ];
      if (status !== 'open') {
        history.push({ at: updatedAt, from: 'open', to: status, actorId: 'u-dev1', note: '按缺陷流程推进处理' });
      }
      const defect: Defect = {
        id,
        projectId: config.projectId,
        requirementId: req.id,
        taskId: task.id,
        ...(failedId ? { testExecutionId: failedId } : {}),
        title: `${req.title} - ${severity === 'fatal' ? '交易结果异常' : '边界场景缺陷'}（${id}）`,
        description: `在「${req.title}」相关场景中发现与预期不一致的行为，需要确认影响范围并修复。`,
        reproductionSteps: '1. 使用合成测试数据进入对应功能；2. 按正常流程提交；3. 观察返回结果与状态展示。',
        severity,
        priority: at<Priority>(['P0', 'P1', 'P2', 'P3'] as Priority[], j % 4),
        status,
        assigneeId: at(assignees, j % assignees.length),
        reporterId: 'u-qa1',
        dueDate: offsetDate(baseDate, overdue ? -2 - (j % 3) : 5 + (j % 10)),
        ...(status === 'resolved' || status === 'verified' || status === 'closed' || status === 'reopened'
          ? { resolution: '已定位根因并完成修复，提交回归验证。' }
          : {}),
        createdAt,
        updatedAt,
        statusHistory: history,
      };
      defects.push(defect);
      if (failedId) {
        const execution = testExecutions.find((e) => e.id === failedId);
        if (execution) execution.defectId = id;
      }
    }
  }

  // 未关联到缺陷的失败执行保留 defectId 为空，供“创建/关联缺陷”演示。
  const pickReqIds = (projectId: string, count: number): string[] =>
    requirements
      .filter((r) => r.projectId === projectId)
      .slice(0, count)
      .map((r) => r.id);
  const pickTaskIds = (projectId: string, count: number): string[] =>
    tasks
      .filter((t) => t.projectId === projectId)
      .slice(0, count)
      .map((t) => t.id);
  const pickCaseIds = (projectId: string, count: number): string[] =>
    testCases
      .filter((c) => c.projectId === projectId)
      .slice(0, count)
      .map((c) => c.id);

  interface ReleaseSeed {
    id: string;
    kind: ReleaseRequest['kind'];
    projectId: string;
    title: string;
    risk: ReleaseRequest['risk'];
    status: ReleaseRequest['status'];
    applicantId: string;
    approverId: string;
    round: number;
    submittedOffset?: number;
    createdOffset: number;
    startOffset: number;
    endOffset: number;
    description: string;
    rollback: string;
    contingency?: string;
  }

  const releaseSeeds: ReleaseSeed[] = [
    { id: 'REL-001', kind: 'release', projectId: 'PRJ-001', title: '核心系统升级一期投产', risk: 'high', status: 'pending_approval', applicantId: 'u-dev1', approverId: 'u-rel2', round: 1, submittedOffset: -1, createdOffset: -4, startOffset: 3, endOffset: 4, description: '核心系统升级一期接口适配与幂等控制上线，涉及核心账务链路。', rollback: '按版本包回退至上一稳定版本，并回滚数据库变更脚本。', contingency: '若窗口内未完成验证，立即中止投产并启动回滚。' },
    { id: 'REL-002', kind: 'change', projectId: 'PRJ-001', title: '网关限流配置变更', risk: 'medium', status: 'pending_approval', applicantId: 'u-pmo', approverId: 'u-rel2', round: 1, submittedOffset: -2, createdOffset: -5, startOffset: 1, endOffset: 1, description: '调整网关限流阈值以应对核心系统升级期间的流量波动。', rollback: '恢复原限流配置并观察 30 分钟。' },
    { id: 'REL-003', kind: 'release', projectId: 'PRJ-002', title: '手机银行 6.0 灰度发布', risk: 'high', status: 'pending_approval', applicantId: 'u-rel1', approverId: 'u-pmo', round: 1, submittedOffset: -1, createdOffset: -6, startOffset: 2, endOffset: 3, description: '手机银行 6.0 首批灰度用户发布，包含登录与转账流程优化。', rollback: '关闭灰度开关，回退客户端配置至上一版本。', contingency: '灰度期间监控登录成功率与交易失败率，异常时立即回滚。' },
    { id: 'REL-004', kind: 'change', projectId: 'PRJ-001', title: '核心库索引调整', risk: 'medium', status: 'rejected', applicantId: 'u-dev1', approverId: 'u-rel2', round: 2, submittedOffset: -3, createdOffset: -9, startOffset: 4, endOffset: 4, description: '对核心交易表新增组合索引，优化批量对账查询性能。', rollback: '删除新增索引并回退执行计划。' },
    { id: 'REL-005', kind: 'release', projectId: 'PRJ-001', title: '限额校验规则升级投产', risk: 'medium', status: 'approved', applicantId: 'u-dev1', approverId: 'u-rel2', round: 2, submittedOffset: -3, createdOffset: -12, startOffset: 5, endOffset: 6, description: '上线新的限额校验规则并完成配置核对。', rollback: '关闭新规则开关并恢复原规则配置。' },
    { id: 'REL-006', kind: 'release', projectId: 'PRJ-003', title: '数据中台指标口径补丁', risk: 'low', status: 'implemented', applicantId: 'u-dev1', approverId: 'u-pmo', round: 2, submittedOffset: -9, createdOffset: -15, startOffset: -5, endOffset: -4, description: '修复指标口径计算偏差并补充稽核规则。', rollback: '恢复上一版本指标计算配置。' },
    { id: 'REL-007', kind: 'change', projectId: 'PRJ-002', title: '消息推送通道调整', risk: 'low', status: 'draft', applicantId: 'u-rel1', approverId: 'u-rel2', round: 0, createdOffset: -2, startOffset: 7, endOffset: 7, description: '调整消息推送通道优先级，尚未提交审批。', rollback: '恢复原通道优先级配置。' },
    { id: 'REL-008', kind: 'change', projectId: 'PRJ-003', title: '报表查询超时参数调整', risk: 'low', status: 'draft', applicantId: 'u-dev1', approverId: 'u-rel2', round: 0, createdOffset: -1, startOffset: 8, endOffset: 8, description: '调整报表查询超时参数，草稿待完善。', rollback: '恢复原超时参数。' },
    { id: 'CHG-001', kind: 'change', projectId: 'PRJ-001', title: '核心系统紧急配置变更', risk: 'medium', status: 'pending_approval', applicantId: 'u-rel2', approverId: 'u-rel1', round: 1, submittedOffset: -1, createdOffset: -3, startOffset: 1, endOffset: 1, description: '由投产/变更负责人钱审批提交的紧急配置变更，用于演示申请人与审批人分离。', rollback: '恢复原配置文件并重启相关服务。' },
    { id: 'CHG-002', kind: 'release', projectId: 'PRJ-002', title: '证书轮换窗口调整', risk: 'medium', status: 'cancelled', applicantId: 'u-rel1', approverId: 'u-rel2', round: 1, submittedOffset: -6, createdOffset: -8, startOffset: 2, endOffset: 2, description: '调整证书轮换窗口，因窗口冲突已取消。', rollback: '沿用原证书轮换计划。' },
    { id: 'CHG-003', kind: 'change', projectId: 'PRJ-001', title: '核心系统网络策略调整', risk: 'high', status: 'pending_approval', applicantId: 'u-dev1', approverId: 'u-pmo', round: 1, submittedOffset: -2, createdOffset: -4, startOffset: 2, endOffset: 2, description: '调整核心系统与外围系统之间的网络访问策略。', rollback: '恢复原网络策略并验证连通性。' },
    { id: 'CHG-004', kind: 'change', projectId: 'PRJ-004', title: '暂停项目环境回收', risk: 'low', status: 'rejected', applicantId: 'u-pmo', approverId: 'u-rel2', round: 1, submittedOffset: -8, createdOffset: -10, startOffset: 1, endOffset: 1, description: '回收国际结算改造项目暂停期间的空闲环境资源。', rollback: '保留快照，必要时重新拉起环境。' },
    { id: 'REL-009', kind: 'release', projectId: 'PRJ-001', title: '柜面交互兼容性补丁', risk: 'low', status: 'implemented', applicantId: 'u-pmo', approverId: 'u-rel2', round: 1, submittedOffset: -20, createdOffset: -22, startOffset: -18, endOffset: -17, description: '柜面交互兼容性修复补丁，已完成投产实施。', rollback: '回退补丁包至上一版本。' },
    { id: 'CHG-005', kind: 'change', projectId: 'PRJ-002', title: '灰度开关默认值调整', risk: 'low', status: 'approved', applicantId: 'u-rel1', approverId: 'u-pmo', round: 2, submittedOffset: -4, createdOffset: -10, startOffset: 3, endOffset: 3, description: '调整灰度开关默认值，已通过审批待实施。', rollback: '恢复原默认值配置。' },
  ];

  const releases: ReleaseRequest[] = [];
  const approvalTasks: ApprovalTask[] = [];
  let approvalCounter = 0;

  for (const seed of releaseSeeds) {
    const createdAt = offsetIso(baseDate, seed.createdOffset, '10:30:00');
    const timeline: StatusHistoryEntry[] = [
      { at: createdAt, from: null, to: 'draft', actorId: seed.applicantId, note: '创建申请' },
    ];
    let submittedAt: string | undefined;
    if (seed.submittedOffset !== undefined) {
      submittedAt = offsetIso(baseDate, seed.submittedOffset - (seed.round > 1 ? 4 : 0), '14:00:00');
      timeline.push({ at: submittedAt, from: 'draft', to: 'pending_approval', actorId: seed.applicantId, note: `第 1 轮提交审批` });
      let currentSubmitted = submittedAt;
      for (let round = 1; round <= seed.round; round += 1) {
        if (round > 1) {
          currentSubmitted = offsetIso(baseDate, seed.submittedOffset ?? 0, '14:00:00');
          timeline.push({ at: currentSubmitted, from: 'rejected', to: 'pending_approval', actorId: seed.applicantId, note: `第 ${round} 轮重新提交` });
        }
        approvalCounter += 1;
        const finalRound = round === seed.round;
        let taskStatus: ApprovalTask['status'];
        let opinion: string | undefined;
        let actedAt: string | undefined;
        if (!finalRound) {
          taskStatus = 'rejected';
          opinion = '回滚方案与关联任务说明不完整，请补充后重新提交。';
          actedAt = offsetIso(baseDate, (seed.submittedOffset ?? 0) - 1, '10:20:00');
        } else if (seed.status === 'pending_approval') {
          taskStatus = 'pending';
        } else if (seed.status === 'approved' || seed.status === 'implemented') {
          taskStatus = 'approved';
          opinion = '风险可控，同意按计划窗口实施。';
          actedAt = offsetIso(baseDate, (seed.submittedOffset ?? 0) + 1, '11:00:00');
        } else if (seed.status === 'rejected') {
          taskStatus = 'rejected';
          opinion = '回滚验证与关联任务不完整，请补充后重新提交。';
          actedAt = offsetIso(baseDate, (seed.submittedOffset ?? 0) + 1, '11:00:00');
        } else {
          taskStatus = 'cancelled';
          opinion = '申请人已取消申请。';
          actedAt = offsetIso(baseDate, (seed.submittedOffset ?? 0) + 1, '09:30:00');
        }
        const approvalId = `APR-${String(approvalCounter).padStart(3, '0')}`;
        approvalTasks.push({
          id: approvalId,
          requestId: seed.id,
          round,
          assigneeId: seed.approverId,
          applicantId: seed.applicantId,
          status: taskStatus,
          ...(opinion ? { opinion } : {}),
          ...(actedAt ? { actedAt } : {}),
          createdAt: currentSubmitted,
        });
        if (taskStatus === 'rejected') {
          timeline.push({ at: actedAt ?? currentSubmitted, from: 'pending_approval', to: 'rejected', actorId: seed.approverId, note: opinion });
        } else if (taskStatus === 'approved') {
          timeline.push({ at: actedAt ?? currentSubmitted, from: 'pending_approval', to: 'approved', actorId: seed.approverId, note: opinion });
        } else if (taskStatus === 'cancelled') {
          timeline.push({ at: actedAt ?? currentSubmitted, from: 'pending_approval', to: 'cancelled', actorId: seed.applicantId, note: opinion });
        }
      }
      if (seed.status === 'implemented') {
        timeline.push({
          at: offsetIso(baseDate, seed.endOffset, '18:00:00'),
          from: 'approved',
          to: 'implemented',
          actorId: seed.applicantId,
          note: '确认已实施并完成验证',
        });
      }
    }
    const updatedAt = timeline[timeline.length - 1]?.at ?? createdAt;
    releases.push({
      id: seed.id,
      kind: seed.kind,
      projectId: seed.projectId,
      title: seed.title,
      description: seed.description,
      risk: seed.risk,
      plannedStart: offsetDate(baseDate, seed.startOffset),
      plannedEnd: offsetDate(baseDate, seed.endOffset),
      rollbackPlan: seed.rollback,
      ...(seed.contingency ? { contingencyPlan: seed.contingency } : {}),
      relatedRequirementIds: pickReqIds(seed.projectId, 2),
      relatedTaskIds: pickTaskIds(seed.projectId, 2),
      status: seed.status,
      applicantId: seed.applicantId,
      assignedApproverId: seed.approverId,
      approvalRound: seed.round,
      ...(submittedAt ? { submittedAt } : {}),
      createdAt,
      updatedAt,
      timeline,
    });
  }

  // 演示用缺陷与测试用例的引用集合保持双向可见。
  void pickCaseIds;

  const users = buildSeedUsers();
  const roleNameByUser = new Map(
    users.map((u) => [u.id, ROLE_DEFINITIONS.find((r) => r.code === u.roleCodes[0])?.name ?? '—']),
  );
  const eventsDraft: Array<Omit<AuditEvent, 'id'>> = [];
  const actor = (userId: string) => {
    const user = users.find((u) => u.id === userId);
    return { actorId: userId, actorName: user?.name ?? '系统', actorRole: roleNameByUser.get(userId) ?? '系统' };
  };
  const pushEvent = (event: Omit<AuditEvent, 'id'>) => eventsDraft.push(event);

  // 登录与身份切换审计
  users.forEach((user, index) => {
    if (user.roleCodes.some((c) => ['sys_admin', 'sec_admin', 'audit_admin'].includes(c))) {
      if (index % 2 === 0) {
        pushEvent({
          ...actor(user.id),
          at: offsetIso(baseDate, -25 + index, '08:45:00'),
          action: 'auth.login',
          objectType: 'auth',
          objectId: user.id,
          objectLabel: user.name,
          result: 'success',
          summary: `登录系统（${user.name}）`,
        });
      }
    } else {
      pushEvent({
        ...actor(user.id),
        at: offsetIso(baseDate, -28 + index, '08:50:00'),
        action: 'auth.login',
        objectType: 'auth',
        objectId: user.id,
        objectLabel: user.name,
        result: 'success',
        summary: `登录系统（${user.name}）`,
      });
    }
  });
  pushEvent({
    ...actor('u-pmo'),
    at: offsetIso(baseDate, -10, '09:10:00'),
    action: 'auth.denied',
    objectType: 'auth',
    objectId: 'u-pmo',
    objectLabel: 'u-pmo',
    result: 'denied',
    summary: '拒绝访问审计证据（无审计权限）',
  });
  pushEvent({
    ...actor('u-sec'),
    at: offsetIso(baseDate, -9, '10:20:00'),
    action: 'auth.switch',
    objectType: 'auth',
    objectId: 'u-sys',
    objectLabel: '吴系统',
    result: 'success',
    summary: '身份切换：郑安全 → 吴系统（演示）',
    detail: { fromUserId: 'u-sec', toUserId: 'u-sys' },
  });
  pushEvent({
    ...actor('u-sys'),
    at: offsetIso(baseDate, -8, '11:00:00'),
    action: 'auth.denied',
    objectType: 'audit',
    objectId: 'AUD',
    objectLabel: '审计证据',
    result: 'denied',
    summary: '系统管理员尝试访问审计证据，被三员分立规则拒绝',
  });
  pushEvent({
    ...actor('u-audit1'),
    at: offsetIso(baseDate, -7, '14:20:00'),
    action: 'sensitive.reveal',
    objectType: 'sensitive',
    objectId: 'u-pm',
    objectLabel: '陈产品',
    result: 'denied',
    summary: '审计管理员尝试查看敏感字段，被最小权限规则拒绝',
  });
  pushEvent({
    ...actor('u-audit1'),
    at: offsetIso(baseDate, -2, '15:00:00'),
    action: 'audit.export',
    objectType: 'audit',
    objectId: 'AUD',
    objectLabel: '审计证据',
    result: 'failure',
    summary: '审计导出失败：服务暂时不可用',
  });

  // 需求审计
  for (const req of requirements) {
    pushEvent({
      ...actor(req.creatorId),
      at: req.createdAt,
      action: 'requirement.create',
      objectType: 'requirement',
      objectId: req.id,
      objectLabel: req.title,
      projectId: req.projectId,
      result: 'success',
      summary: `创建需求 ${req.id}：${req.title}`,
    });
    if (req.status !== 'draft') {
      pushEvent({
        ...actor('u-pm'),
        at: req.updatedAt,
        action: 'requirement.transition',
        objectType: 'requirement',
        objectId: req.id,
        objectLabel: req.title,
        projectId: req.projectId,
        result: 'success',
        summary: `需求 ${req.id} 状态更新为 ${req.status}`,
        detail: { to: req.status },
      });
    }
  }
  // 任务审计（抽样保持数据量适中）
  tasks.forEach((task, index) => {
    if (index % 2 === 0) {
      pushEvent({
        ...actor('u-pmo'),
        at: task.createdAt,
        action: 'task.create',
        objectType: 'task',
        objectId: task.id,
        objectLabel: task.title,
        projectId: task.projectId,
        result: 'success',
        summary: `创建任务 ${task.id}：${task.title}`,
      });
    }
    if (index % 5 === 0 && task.status !== 'todo') {
      pushEvent({
        ...actor(task.assigneeId ?? 'u-dev1'),
        at: task.updatedAt,
        action: 'task.transition',
        objectType: 'task',
        objectId: task.id,
        objectLabel: task.title,
        projectId: task.projectId,
        result: 'success',
        summary: `任务 ${task.id} 状态更新为 ${task.status}`,
        detail: { to: task.status },
      });
    }
  });
  // 缺陷/测试审计
  defects.forEach((defect, index) => {
    pushEvent({
      ...actor('u-qa1'),
      at: defect.createdAt,
      action: 'defect.create',
      objectType: 'defect',
      objectId: defect.id,
      objectLabel: defect.title,
      projectId: defect.projectId,
      result: 'success',
      summary: `创建缺陷 ${defect.id}：${defect.title}`,
    });
    if (index % 2 === 0 && defect.status !== 'open') {
      pushEvent({
        ...actor('u-dev1'),
        at: defect.updatedAt,
        action: 'defect.transition',
        objectType: 'defect',
        objectId: defect.id,
        objectLabel: defect.title,
        projectId: defect.projectId,
        result: 'success',
        summary: `缺陷 ${defect.id} 状态更新为 ${defect.status}`,
        detail: { to: defect.status },
      });
    }
  });
  testCases.forEach((testCase, index) => {
    if (index % 2 === 0) {
      pushEvent({
        ...actor(testCase.ownerId),
        at: testCase.createdAt,
        action: 'testcase.create',
        objectType: 'testcase',
        objectId: testCase.id,
        objectLabel: testCase.title,
        projectId: testCase.projectId,
        result: 'success',
        summary: `创建测试用例 ${testCase.id}：${testCase.title}`,
      });
    }
  });
  testExecutions.forEach((execution, index) => {
    if (index % 3 === 0) {
      pushEvent({
        ...actor(execution.executorId),
        at: execution.executedAt,
        action: 'testexecution.create',
        objectType: 'testexecution',
        objectId: execution.id,
        objectLabel: execution.caseId,
        projectId: execution.projectId,
        result: 'success',
        summary: `记录测试执行 ${execution.id}：${execution.result}`,
        ...(execution.defectId ? { detail: { defectId: execution.defectId } } : {}),
      });
    }
  });
  // 投产与审批审计
  releases.forEach((release) => {
    const seed = releaseSeeds.find((s) => s.id === release.id);
    if (!seed) return;
    pushEvent({
      ...actor(release.applicantId),
      at: release.createdAt,
      action: 'release.create',
      objectType: 'release',
      objectId: release.id,
      objectLabel: release.title,
      projectId: release.projectId,
      result: 'success',
      summary: `创建${release.kind === 'release' ? '投产单' : '变更单'} ${release.id}：${release.title}`,
    });
    if (release.submittedAt) {
      pushEvent({
        ...actor(release.applicantId),
        at: release.submittedAt,
        action: 'release.submit',
        objectType: 'release',
        objectId: release.id,
        objectLabel: release.title,
        projectId: release.projectId,
        result: 'success',
        summary: `提交审批 ${release.id}：${release.title}`,
        detail: { approverId: release.assignedApproverId, round: String(release.approvalRound) },
      });
    }
    for (const task of approvalTasks.filter((t) => t.requestId === release.id)) {
      if (task.status === 'approved' || task.status === 'rejected') {
        pushEvent({
          ...actor(task.assigneeId),
          at: task.actedAt ?? task.createdAt,
          action: task.status === 'approved' ? 'approval.approve' : 'approval.reject',
          objectType: 'approval',
          objectId: release.id,
          objectLabel: release.title,
          projectId: release.projectId,
          result: 'success',
          summary: `${task.status === 'approved' ? '审批通过' : '审批驳回'} ${release.id}（第 ${task.round} 轮）`,
          detail: { round: String(task.round) },
        });
      }
    }
    if (release.status === 'implemented') {
      pushEvent({
        ...actor(release.applicantId),
        at: release.updatedAt,
        action: 'release.implement',
        objectType: 'release',
        objectId: release.id,
        objectLabel: release.title,
        projectId: release.projectId,
        result: 'success',
        summary: `确认实施 ${release.id}：${release.title}`,
      });
    }
    if (release.status === 'cancelled') {
      pushEvent({
        ...actor(release.applicantId),
        at: release.updatedAt,
        action: 'release.cancel',
        objectType: 'release',
        objectId: release.id,
        objectLabel: release.title,
        projectId: release.projectId,
        result: 'success',
        summary: `取消申请 ${release.id}：${release.title}`,
      });
    }
  });

  // 审计导出记录与审计事件
  const auditExports: AuditExportRecord[] = [
    {
      id: 'EXP-001',
      exporterId: 'u-audit1',
      exporterName: '冯审计',
      exportedAt: offsetIso(baseDate, -5, '15:00:00'),
      format: 'csv',
      filter: { result: 'success', from: offsetDate(baseDate, -30), to: offsetDate(baseDate, -5) },
      reason: '月度审计抽样核查',
      recordCount: 42,
      fileName: 'audit-evidence_20260101-150000.csv',
    },
    {
      id: 'EXP-002',
      exporterId: 'u-audit2',
      exporterName: '蒋审计',
      exportedAt: offsetIso(baseDate, -2, '10:30:00'),
      format: 'csv',
      filter: { result: 'denied' },
      reason: '越权访问事件复核',
      recordCount: 5,
      fileName: 'audit-evidence_20260104-103000.csv',
    },
  ];
  auditExports.forEach((record) => {
    pushEvent({
      ...actor(record.exporterId),
      at: record.exportedAt,
      action: 'audit.export',
      objectType: 'audit',
      objectId: 'AUD',
      objectLabel: '审计证据',
      result: 'success',
      summary: `导出审计证据 ${record.recordCount} 条，原因：${record.reason}`,
      detail: { recordCount: String(record.recordCount), fileName: record.fileName },
    });
  });

  eventsDraft.sort((a, b) => a.at.localeCompare(b.at) || a.action.localeCompare(b.action));
  const auditEvents: AuditEvent[] = eventsDraft.map((event, index) => ({
    ...event,
    id: `AUD-${String(index + 1).padStart(4, '0')}`,
  }));

  return {
    meta: {
      schemaVersion: SCHEMA_VERSION,
      seedVersion: SEED_VERSION,
      baseDate,
    },
    users,
    roles: ROLE_DEFINITIONS.map((role) => ({ ...role, permissionCodes: [...role.permissionCodes] })),
    sodRules: SOD_RULE_DEFS.map((rule) => ({ ...rule })),
    orgs: ORGS.map((org) => ({ ...org })),
    projectSets: [
      { id: 'PS-001', code: 'PS-001', name: '零售金融项目集', description: '零售金融条线核心系统与手机银行相关项目。', managerId: 'u-pmo', projectIds: ['PRJ-001', 'PRJ-002'] },
      { id: 'PS-002', code: 'PS-002', name: '公司金融项目集', description: '公司金融条线数据中台、国际结算及外围适配项目。', managerId: 'u-rel1', projectIds: ['PRJ-003', 'PRJ-004', 'PRJ-005'] },
    ],
    projects,
    projectMembers: MEMBERS.map((m) => ({ ...m })),
    requirements,
    plans,
    tasks,
    defects,
    testCases,
    testExecutions,
    releases,
    approvalTasks,
    auditEvents,
    auditExports,
    sessions: [],
  };
}
