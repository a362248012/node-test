import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { DefectQuery } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  DEFECT_SEVERITY_LABELS,
  DEFECT_STATUS_LABELS,
  PRIORITY_LABELS,
  labelOf,
} from '../../domain/format';
import type { DefectSeverity, DefectStatus, Priority } from '../../domain/types';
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
  SeverityBadge,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';
import { DefectForm } from './DefectForm';

const SEVERITY_OPTIONS = Object.keys(DEFECT_SEVERITY_LABELS) as DefectSeverity[];
const STATUS_OPTIONS = Object.keys(DEFECT_STATUS_LABELS) as DefectStatus[];

export default function DefectListPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const severity = searchParams.get('severity') ?? '';
  const status = searchParams.get('status') ?? '';
  const assigneeId = searchParams.get('assigneeId') ?? '';
  const overdue = searchParams.get('overdue') === '1';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, severity, status, assigneeId, overdue });
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    setForm({ keyword, severity, status, assigneeId, overdue });
  }, [keyword, severity, status, assigneeId, overdue]);

  const query: DefectQuery = {
    projectId,
    ...(keyword ? { keyword } : {}),
    ...(severity ? { severity: [severity as DefectSeverity] } : {}),
    ...(status ? { status: [status as DefectStatus] } : {}),
    ...(assigneeId ? { assigneeId } : {}),
    ...(overdue ? { overdue: true } : {}),
    page,
    pageSize,
  };
  const resource = useResource(
    () => dataSource.defects.list(ctx!, query),
    [projectId, keyword, severity, status, assigneeId, overdue, page, pageSize],
  );
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const canManage = hasPermission(ctx, 'defect:manage');
  const hasFilters = Boolean(keyword || severity || status || assigneeId || overdue);
  const editingDefect = editingId ? resource.data?.items.find((item) => item.id === editingId) ?? null : null;

  const buildParams = (overrides: Record<string, string | undefined>) => {
    const base: Record<string, string> = { page: String(page), pageSize: String(pageSize) };
    if (keyword) base.keyword = keyword;
    if (severity) base.severity = severity;
    if (status) base.status = status;
    if (assigneeId) base.assigneeId = assigneeId;
    if (overdue) base.overdue = '1';
    for (const [key, value] of Object.entries(overrides)) {
      if (!value) delete base[key];
      else base[key] = value;
    }
    return base;
  };

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchParams({
      ...(form.keyword.trim() ? { keyword: form.keyword.trim() } : {}),
      ...(form.severity ? { severity: form.severity } : {}),
      ...(form.status ? { status: form.status } : {}),
      ...(form.assigneeId ? { assigneeId: form.assigneeId } : {}),
      ...(form.overdue ? { overdue: '1' } : {}),
      page: '1',
      pageSize: String(pageSize),
    });
  };

  const clear = () => {
    setSearchParams({ page: '1', pageSize: String(pageSize) });
  };

  return (
    <div className="page">
      <PageHeader
        title="缺陷"
        description="按严重程度、状态、负责人与逾期筛选缺陷；致命/严重缺陷和逾期在列表中以文字与图标标识。缺陷与需求、任务、测试执行双向关联。"
        actions={
          <PermissionButton
            allowed={canManage}
            reason="当前身份没有缺陷管理权限"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建缺陷
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="缺陷筛选">
        <div className="filter-grid">
          <Field id="defect-filter-keyword" label="关键字">
            <input
              {...fieldA11y('defect-filter-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索缺陷编号、标题或描述"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="defect-filter-severity" label="严重程度">
            <select
              {...fieldA11y('defect-filter-severity')}
              value={form.severity}
              onChange={(event) => setForm((f) => ({ ...f, severity: event.target.value }))}
            >
              <option value="">全部严重程度</option>
              {SEVERITY_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(DEFECT_SEVERITY_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="defect-filter-status" label="状态">
            <select
              {...fieldA11y('defect-filter-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(DEFECT_STATUS_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="defect-filter-assignee" label="负责人">
            <select
              {...fieldA11y('defect-filter-assignee')}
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
        </div>
        <div className="filter-checks">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.overdue}
              onChange={(event) => setForm((f) => ({ ...f, overdue: event.target.checked }))}
            />
            仅看逾期缺陷
          </label>
        </div>
        <div className="filter-actions">
          <button type="submit" className="btn btn--primary">
            查询
          </button>
          <button type="button" className="btn btn--secondary" onClick={clear}>
            清除筛选
          </button>
        </div>
      </form>

      {resource.loading && !resource.data && <LoadingState label="正在加载缺陷列表…" />}
      {resource.error && !resource.data && (
        <ErrorState title="缺陷列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 条缺陷</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的缺陷' : '暂无缺陷'}
              description={hasFilters ? '请调整筛选条件或清除筛选查看全部缺陷。' : '当前项目尚未创建缺陷。'}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : canManage ? (
                  <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
                    新建缺陷
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="缺陷列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1080}
                columns={[
                  {
                    key: 'title',
                    header: '缺陷',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${projectId}/defects/${row.id}`} className="cell-title">
                          {row.title}
                        </Link>
                        <span className="cell-meta">
                          {row.id}
                          {row.requirementTitle ? ` · 需求：${row.requirementTitle}` : ''}
                          {row.taskTitle ? ` · 任务：${row.taskTitle}` : ''}
                        </span>
                      </div>
                    ),
                  },
                  { key: 'severity', header: '严重程度', render: (row) => <SeverityBadge severity={row.severity} /> },
                  { key: 'priority', header: '优先级', render: (row) => <PriorityBadge priority={row.priority} /> },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <div className="cell-stack">
                        <StatusBadge
                          label={labelOf(DEFECT_STATUS_LABELS, row.status)}
                          tone={row.status === 'closed' || row.status === 'verified' ? 'success' : row.status === 'reopened' ? 'danger' : 'warning'}
                        />
                        {row.overdue && <span className="tag tag--danger">已逾期</span>}
                      </div>
                    ),
                  },
                  { key: 'assignee', header: '负责人', render: (row) => row.assigneeName ?? '未指派' },
                  { key: 'reporter', header: '报告人', render: (row) => row.reporterName },
                  { key: 'due', header: '截止日期', render: (row) => row.dueDate ?? '—' },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => {
                      const reason = !canManage
                        ? '当前身份没有缺陷管理权限'
                        : row.status === 'closed'
                          ? '已关闭的缺陷不可直接编辑'
                          : '';
                      return (
                        <span className="cell-stack">
                          <Link to={`/projects/${projectId}/defects/${row.id}`} className="btn btn--secondary btn--sm">
                            查看详情
                          </Link>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={Boolean(reason)}
                            title={reason || undefined}
                            onClick={() => setEditingId(row.id)}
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
                onPageChange={(nextPage) => setSearchParams(buildParams({ page: String(nextPage) }))}
                onPageSizeChange={(nextSize) => setSearchParams(buildParams({ page: '1', pageSize: String(nextSize) }))}
                ariaLabel="缺陷列表分页"
              />
            </>
          )}
        </>
      )}

      <DefectForm open={createOpen} mode="create" projectId={projectId} onClose={() => setCreateOpen(false)} />
      <DefectForm
        open={editingDefect !== null}
        mode="edit"
        projectId={projectId}
        initial={editingDefect}
        onClose={() => setEditingId(null)}
      />
    </div>
  );
}
