import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { TaskQuery } from '../../data/contracts';
import { useResource as useResourceHook } from '../../data-hooks/useResource';
import {
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  formatDateTime,
  labelOf,
  taskStatusTone,
} from '../../domain/format';
import type { Priority, TaskStatus } from '../../domain/types';
import { hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
  PermissionButton,
  PriorityBadge,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';
import { TaskForm } from './TaskForm';

const STATUS_OPTIONS = Object.keys(TASK_STATUS_LABELS) as TaskStatus[];
const PRIORITY_OPTIONS: Priority[] = ['P0', 'P1', 'P2', 'P3'];

export default function TaskListPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const assigneeId = searchParams.get('assigneeId') ?? '';
  const planId = searchParams.get('planId') ?? '';
  const priority = searchParams.get('priority') ?? '';
  const overdue = searchParams.get('overdue') === '1';
  const blocked = searchParams.get('blocked') === '1';
  const view = searchParams.get('view') === 'board' ? 'board' : 'table';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({
    keyword,
    status,
    assigneeId,
    planId,
    priority,
    overdue,
    blocked,
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string } | null>(null);

  useEffect(() => {
    setForm({ keyword, status, assigneeId, planId, priority, overdue, blocked });
  }, [keyword, status, assigneeId, planId, priority, overdue, blocked]);

  const query: TaskQuery = {
    projectId,
    ...(keyword ? { keyword } : {}),
    ...(status ? { status: [status as TaskStatus] } : {}),
    ...(assigneeId ? { assigneeId } : {}),
    ...(planId ? { planId } : {}),
    ...(priority ? { priority: [priority as Priority] } : {}),
    ...(overdue ? { overdue: true } : {}),
    ...(blocked ? { blocked: true } : {}),
    ...(view === 'board' ? { view: 'board' } : {}),
    page,
    pageSize,
  };
  const resource = useResourceHook(
    () => dataSource.tasks.list(ctx!, query),
    [projectId, keyword, status, assigneeId, planId, priority, overdue, blocked, view, page, pageSize],
  );
  const membersResource = useResourceHook(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const plansResource = useResourceHook(
    () => dataSource.plans.list(ctx!, { projectId, page: 1, pageSize: 50 }),
    [projectId],
  );
  const canManage = hasPermission(ctx, 'task:manage');
  const hasFilters = Boolean(keyword || status || assigneeId || planId || priority || overdue || blocked);
  const editingTask = editing ? resource.data?.items.find((task) => task.id === editing.id) ?? null : null;

  const buildParams = (overrides: Record<string, string | undefined>) => {
    const base: Record<string, string> = {};
    if (keyword) base.keyword = keyword;
    if (status) base.status = status;
    if (assigneeId) base.assigneeId = assigneeId;
    if (planId) base.planId = planId;
    if (priority) base.priority = priority;
    if (overdue) base.overdue = '1';
    if (blocked) base.blocked = '1';
    if (view === 'board') base.view = 'board';
    base.page = String(page);
    base.pageSize = String(pageSize);
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined || value === '') delete base[key];
      else base[key] = value;
    }
    return base;
  };

  const setParams = (overrides: Record<string, string | undefined>) => {
    setSearchParams(buildParams(overrides));
  };

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchParams({
      ...(form.keyword.trim() ? { keyword: form.keyword.trim() } : {}),
      ...(form.status ? { status: form.status } : {}),
      ...(form.assigneeId ? { assigneeId: form.assigneeId } : {}),
      ...(form.planId ? { planId: form.planId } : {}),
      ...(form.priority ? { priority: form.priority } : {}),
      ...(form.overdue ? { overdue: '1' } : {}),
      ...(form.blocked ? { blocked: '1' } : {}),
      ...(view === 'board' ? { view: 'board' } : {}),
      page: '1',
      pageSize: String(pageSize),
    });
  };

  const clear = () => {
    setSearchParams({
      ...(view === 'board' ? { view: 'board' } : {}),
      page: '1',
      pageSize: String(pageSize),
    });
  };

  const switchView = (next: 'table' | 'board') => {
    setSearchParams(buildParams({ view: next === 'board' ? 'board' : undefined, page: '1' }));
  };

  return (
    <div className="page">
      <PageHeader
        title="任务"
        description="支持表格与看板两种视图。逾期由截止日期与未完成状态派生，阻塞必须填写原因；任务与需求、计划、缺陷关联在详情中双向可见。"
        actions={
          <PermissionButton
            allowed={canManage}
            reason="当前身份没有任务管理权限"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建任务
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="任务筛选">
        <div className="filter-grid">
          <Field id="task-filter-keyword" label="关键字">
            <input
              {...fieldA11y('task-filter-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索任务编号、标题或说明"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="task-filter-status" label="状态">
            <select
              {...fieldA11y('task-filter-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(TASK_STATUS_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="task-filter-assignee" label="负责人">
            <select
              {...fieldA11y('task-filter-assignee')}
              value={form.assigneeId}
              onChange={(event) => setForm((f) => ({ ...f, assigneeId: event.target.value }))}
            >
              <option value="">全部负责人</option>
              {(membersResource.data ?? []).map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="task-filter-plan" label="计划/迭代">
            <select
              {...fieldA11y('task-filter-plan')}
              value={form.planId}
              onChange={(event) => setForm((f) => ({ ...f, planId: event.target.value }))}
            >
              <option value="">全部计划</option>
              {(plansResource.data?.items ?? []).map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="task-filter-priority" label="优先级">
            <select
              {...fieldA11y('task-filter-priority')}
              value={form.priority}
              onChange={(event) => setForm((f) => ({ ...f, priority: event.target.value }))}
            >
              <option value="">全部优先级</option>
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(PRIORITY_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="filter-checks">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.overdue}
              onChange={(event) => setForm((f) => ({ ...f, overdue: event.target.checked }))}
            />
            仅看逾期任务
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.blocked}
              onChange={(event) => setForm((f) => ({ ...f, blocked: event.target.checked }))}
            />
            仅看阻塞任务
          </label>
        </div>
        <div className="filter-actions">
          <button type="submit" className="btn btn--primary">
            查询
          </button>
          <button type="button" className="btn btn--secondary" onClick={clear}>
            清除筛选
          </button>
          <div className="view-switch" role="group" aria-label="任务视图切换">
            <button
              type="button"
              className={`btn btn--sm ${view === 'table' ? 'btn--primary' : 'btn--secondary'}`}
              aria-pressed={view === 'table'}
              onClick={() => switchView('table')}
            >
              表格视图
            </button>
            <button
              type="button"
              className={`btn btn--sm ${view === 'board' ? 'btn--primary' : 'btn--secondary'}`}
              aria-pressed={view === 'board'}
              onClick={() => switchView('board')}
            >
              看板视图
            </button>
          </div>
        </div>
      </form>

      {resource.loading && !resource.data && <LoadingState label="正在加载任务列表…" />}
      {resource.error && !resource.data && (
        <ErrorState title="任务列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 条任务</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
            <span className="inline-reason">当前视图：{view === 'table' ? '表格' : '看板'}</span>
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的任务' : '暂无任务'}
              description={hasFilters ? '请调整筛选条件或清除筛选查看全部任务。' : '当前项目尚未创建任务。'}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : canManage ? (
                  <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
                    新建任务
                  </button>
                ) : undefined
              }
            />
          ) : view === 'table' ? (
            <>
              <DataTable
                caption="任务列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1040}
                columns={[
                  {
                    key: 'title',
                    header: '任务',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${projectId}/tasks/${row.id}`} className="cell-title">
                          {row.title}
                        </Link>
                        <span className="cell-meta">
                          {row.id}
                          {row.requirementTitle ? ` · 需求：${row.requirementTitle}` : ''}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <div className="cell-stack">
                        <StatusBadge label={labelOf(TASK_STATUS_LABELS, row.status)} tone={taskStatusTone(row.status)} />
                        {row.overdue && <span className="tag tag--danger">已逾期</span>}
                        {row.status === 'blocked' && <span className="tag tag--warning">阻塞：{row.blockedReason ?? '未填写原因'}</span>}
                      </div>
                    ),
                  },
                  { key: 'priority', header: '优先级', render: (row) => <PriorityBadge priority={row.priority} /> },
                  { key: 'assignee', header: '负责人', render: (row) => row.assigneeName ?? '未指派' },
                  { key: 'plan', header: '计划/迭代', render: (row) => row.planName ?? '—' },
                  { key: 'due', header: '截止日期', render: (row) => row.dueDate ?? '—' },
                  { key: 'updated', header: '最近更新', render: (row) => formatDateTime(row.updatedAt) },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => {
                      const stateBlocked = row.status === 'done' || row.status === 'closed';
                      const reason = !canManage
                        ? '当前身份没有任务管理权限'
                        : stateBlocked
                          ? '已完成或已关闭的任务需先重新打开再编辑'
                          : '';
                      return (
                        <span className="cell-stack">
                          <Link to={`/projects/${projectId}/tasks/${row.id}`} className="btn btn--secondary btn--sm">
                            查看详情
                          </Link>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={Boolean(reason)}
                            title={reason || undefined}
                            onClick={() => setEditing({ id: row.id })}
                          >
                            编辑
                          </button>
                          {reason && <span className="inline-reason">{reason}</span>}
                        </span>
                      );
                    },
                  },
                ]}
              />
              <Pagination
                page={resource.data.page}
                pageSize={resource.data.pageSize}
                total={resource.data.total}
                onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
                onPageSizeChange={(nextSize) => setParams({ page: '1', pageSize: String(nextSize) })}
                ariaLabel="任务列表分页"
              />
            </>
          ) : (
            <>
              <div className="board" role="region" aria-label="任务看板">
                {STATUS_OPTIONS.map((statusKey) => {
                  const columnTasks = resource.data!.items.filter((task) => task.status === statusKey);
                  return (
                    <section key={statusKey} className="board-column" aria-label={`${labelOf(TASK_STATUS_LABELS, statusKey)}任务`}>
                      <header className="board-column__header">
                        <h2>{labelOf(TASK_STATUS_LABELS, statusKey)}</h2>
                        <span className="tag">{columnTasks.length}</span>
                      </header>
                      <div className="board-column__body">
                        {columnTasks.length === 0 ? (
                          <p className="inline-reason">暂无任务</p>
                        ) : (
                          columnTasks.map((task) => (
                            <article key={task.id} className="board-card">
                              <Link to={`/projects/${projectId}/tasks/${task.id}`} className="board-card__title">
                                {task.title}
                              </Link>
                              <div className="board-card__meta">
                                <PriorityBadge priority={task.priority} />
                                {task.overdue && <span className="tag tag--danger">已逾期</span>}
                                {task.status === 'blocked' && <span className="tag tag--warning">阻塞</span>}
                              </div>
                              <div className="board-card__meta">
                                <span>{task.assigneeName ?? '未指派'}</span>
                                <span>截止 {task.dueDate ?? '—'}</span>
                              </div>
                              <span className="cell-meta">{task.id}</span>
                            </article>
                          ))
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
              <Pagination
                page={resource.data.page}
                pageSize={resource.data.pageSize}
                total={resource.data.total}
                onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
                onPageSizeChange={(nextSize) => setParams({ page: '1', pageSize: String(nextSize) })}
                ariaLabel="任务看板分页"
              />
            </>
          )}
        </>
      )}

      <TaskForm open={createOpen} mode="create" projectId={projectId} onClose={() => setCreateOpen(false)} />
      <TaskForm
        open={editingTask !== null}
        mode="edit"
        projectId={projectId}
        initial={editingTask}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
