import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { ApprovalQuery, ApprovalTab } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  APPROVAL_STATUS_LABELS,
  RELEASE_KIND_LABELS,
  formatDateTime,
  labelOf,
} from '../../domain/format';
import { useAuth } from '../../session/AuthProvider';
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
  RiskBadge,
  StatusBadge,
  Tabs,
  fieldA11y,
} from '../../components/ui';

const TAB_OPTIONS: Array<{ key: ApprovalTab; label: string }> = [
  { key: 'pending', label: '待我审批' },
  { key: 'processed', label: '已处理' },
  { key: 'all', label: '全部（授权范围）' },
];

export default function ApprovalListPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: ApprovalTab = rawTab === 'processed' || rawTab === 'all' ? rawTab : 'pending';
  const keyword = searchParams.get('keyword') ?? '';
  const projectId = searchParams.get('projectId') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, projectId });

  useEffect(() => {
    setForm({ keyword, projectId });
  }, [keyword, projectId]);

  const query: ApprovalQuery = {
    tab,
    ...(keyword ? { keyword } : {}),
    ...(projectId ? { projectId } : {}),
    page,
    pageSize,
  };
  const resource = useResource(
    () => dataSource.approvals.list(ctx!, query),
    [tab, keyword, projectId, page, pageSize],
  );
  const projectsResource = useResource(
    () => dataSource.projects.list(ctx!, { page: 1, pageSize: 50 }),
    [],
  );
  const hasFilters = Boolean(keyword || projectId);

  const changeTab = (next: string) => {
    setSearchParams({
      tab: next,
      ...(next === tab && keyword ? { keyword } : {}),
      ...(next === tab && projectId ? { projectId } : {}),
      page: '1',
      pageSize: String(pageSize),
    });
  };

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchParams({
      tab,
      ...(form.keyword.trim() ? { keyword: form.keyword.trim() } : {}),
      ...(form.projectId ? { projectId: form.projectId } : {}),
      page: '1',
      pageSize: String(pageSize),
    });
  };

  const clear = () => {
    setSearchParams({ tab, page: '1', pageSize: String(pageSize) });
  };

  const emptyTitle =
    tab === 'pending' ? '暂无待我审批的申请' : tab === 'processed' ? '暂无已处理的审批' : '授权范围内暂无审批任务';
  const emptyDescription =
    tab === 'pending'
      ? hasFilters
        ? '请调整筛选条件或清除筛选；也可以查看“全部”了解授权范围内的其他审批任务。'
        : '当前没有指派给你的待审批任务。审批中心仅显示被指派的待办。'
      : tab === 'processed'
        ? '当前没有由你处理过的审批任务。'
        : '当前身份可访问的项目范围内没有审批任务。';

  return (
    <div className="page">
      <PageHeader
        title="审批中心"
        description="待我审批仅显示指派给当前身份且待处理的任务；已处理显示本人已通过/驳回的任务；全部显示授权项目范围内的审批任务。审批人必须与申请人不同。"
      />

      <Tabs
        ariaLabel="审批任务视图"
        value={tab}
        onChange={changeTab}
        items={TAB_OPTIONS.map((option) => ({ key: option.key, label: option.label }))}
      />

      <form className="filter-card" onSubmit={apply} aria-label="审批筛选">
        <div className="filter-grid">
          <Field id="approval-keyword" label="关键字">
            <input
              {...fieldA11y('approval-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索申请标题、编号或项目"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="approval-project" label="项目">
            <select
              {...fieldA11y('approval-project')}
              value={form.projectId}
              onChange={(event) => setForm((f) => ({ ...f, projectId: event.target.value }))}
            >
              <option value="">全部授权项目</option>
              {(projectsResource.data?.items ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} {project.name}
                </option>
              ))}
            </select>
          </Field>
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

      {resource.loading && !resource.data && <LoadingState label="正在加载审批任务…" />}
      {resource.error && !resource.data && (
        <ErrorState title="审批列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 条审批任务</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={emptyTitle}
              description={emptyDescription}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : tab === 'pending' ? (
                  <button type="button" className="btn btn--secondary" onClick={() => changeTab('all')}>
                    查看全部审批任务
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="审批任务列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1040}
                columns={[
                  {
                    key: 'title',
                    header: '申请',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/approvals/${row.id}`} className="cell-title">
                          {row.requestTitle}
                        </Link>
                        <span className="cell-meta">
                          {row.id} · {row.requestId} · {labelOf(RELEASE_KIND_LABELS, row.requestKind)}
                        </span>
                      </div>
                    ),
                  },
                  { key: 'project', header: '项目', render: (row) => row.projectName },
                  { key: 'applicant', header: '申请人', render: (row) => row.applicantName },
                  { key: 'assignee', header: '审批人', render: (row) => row.assigneeName },
                  { key: 'risk', header: '风险', render: (row) => <RiskBadge risk={row.risk} /> },
                  { key: 'submitted', header: '提交时间', render: (row) => formatDateTime(row.submittedAt) },
                  {
                    key: 'status',
                    header: '任务状态',
                    render: (row) => (
                      <StatusBadge
                        label={labelOf(APPROVAL_STATUS_LABELS, row.status)}
                        tone={
                          row.status === 'approved'
                            ? 'success'
                            : row.status === 'rejected'
                              ? 'danger'
                              : row.status === 'pending'
                                ? 'warning'
                                : 'neutral'
                        }
                      />
                    ),
                  },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <Link to={`/approvals/${row.id}`} className="btn btn--secondary btn--sm">
                        {row.status === 'pending' && row.assigneeId === ctx?.userId ? '处理审批' : '查看详情'}
                      </Link>
                    ),
                  },
                ]}
              />
              <Pagination
                page={resource.data.page}
                pageSize={resource.data.pageSize}
                total={resource.data.total}
                onPageChange={(nextPage) => {
                  const next = new URLSearchParams(searchParams);
                  next.set('page', String(nextPage));
                  setSearchParams(next);
                }}
                onPageSizeChange={(nextSize) => {
                  const next = new URLSearchParams(searchParams);
                  next.set('page', '1');
                  next.set('pageSize', String(nextSize));
                  setSearchParams(next);
                }}
                ariaLabel="审批任务分页"
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
