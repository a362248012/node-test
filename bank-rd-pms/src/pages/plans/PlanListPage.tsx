import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { PlanQuery } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  PLAN_STATUS_LABELS,
  formatDate,
  formatPercent,
  labelOf,
  planStatusTone,
} from '../../domain/format';
import type { PlanStatus } from '../../domain/types';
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
  StatusBadge,
  fieldA11y,
} from '../../components/ui';
import { PlanForm } from './PlanForm';

const STATUS_OPTIONS = Object.keys(PLAN_STATUS_LABELS) as PlanStatus[];

export default function PlanListPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;
  const [form, setForm] = useState({ keyword, status });
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    setForm({ keyword, status });
  }, [keyword, status]);

  const query: PlanQuery = {
    projectId,
    ...(keyword ? { keyword } : {}),
    ...(status ? { status: [status as PlanStatus] } : {}),
    page,
    pageSize,
  };
  const resource = useResource(() => dataSource.plans.list(ctx!, query), [projectId, keyword, status, page, pageSize]);
  const canManage = hasPermission(ctx, 'plan:manage');
  const hasFilters = Boolean(keyword || status);

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (form.keyword.trim()) next.set('keyword', form.keyword.trim());
    if (form.status) next.set('status', form.status);
    next.set('page', '1');
    next.set('pageSize', String(pageSize));
    setSearchParams(next);
  };

  const clear = () => {
    const next = new URLSearchParams();
    next.set('page', '1');
    next.set('pageSize', String(pageSize));
    setSearchParams(next);
  };

  return (
    <div className="page">
      <PageHeader
        title="计划/迭代"
        description="展示迭代名称、时间范围、状态、负责人、关联需求与任务进度；进度按未取消任务中已完成/已关闭数量计算，无任务时显示“暂无任务”。"
        actions={
          <PermissionButton
            allowed={canManage}
            reason="当前身份没有计划管理权限"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建计划/迭代
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="计划筛选">
        <div className="filter-grid">
          <Field id="plan-filter-keyword" label="关键字">
            <input
              {...fieldA11y('plan-filter-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索计划编号、名称或目标"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="plan-filter-status" label="状态">
            <select
              {...fieldA11y('plan-filter-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(PLAN_STATUS_LABELS, option)}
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

      {resource.loading && !resource.data && <LoadingState label="正在加载计划/迭代…" />}
      {resource.error && !resource.data && (
        <ErrorState title="计划列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 个计划/迭代</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的计划/迭代' : '暂无计划/迭代'}
              description={hasFilters ? '请调整筛选条件或清除筛选。' : '当前项目尚未创建计划/迭代。'}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : canManage ? (
                  <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
                    新建计划/迭代
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="计划/迭代列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={960}
                columns={[
                  {
                    key: 'name',
                    header: '计划/迭代',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${projectId}/plans/${row.id}`} className="cell-title">
                          {row.name}
                        </Link>
                        <span className="cell-meta">{row.id} · {row.goal}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <StatusBadge label={labelOf(PLAN_STATUS_LABELS, row.status)} tone={planStatusTone(row.status)} />
                    ),
                  },
                  {
                    key: 'period',
                    header: '时间范围',
                    render: (row) => `${formatDate(row.startDate)} ~ ${formatDate(row.endDate)}`,
                  },
                  { key: 'owner', header: '负责人', render: (row) => row.ownerName },
                  {
                    key: 'progress',
                    header: '任务进度',
                    render: (row) =>
                      row.progress.total === 0 ? (
                        <span className="inline-reason">暂无任务</span>
                      ) : (
                        <div className="progress-cell">
                          <progress
                            max={100}
                            value={row.progress.percent ?? 0}
                            aria-label={`${row.name} 任务进度`}
                          />
                          <span>
                            {formatPercent(row.progress.percent)}（{row.progress.done}/{row.progress.total}）
                          </span>
                        </div>
                      ),
                  },
                  { key: 'requirements', header: '关联需求', render: (row) => `${row.requirementIds.length} 个` },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <Link to={`/projects/${projectId}/plans/${row.id}`} className="btn btn--secondary btn--sm">
                        查看详情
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
                ariaLabel="计划列表分页"
              />
            </>
          )}
        </>
      )}

      <PlanForm open={createOpen} mode="create" projectId={projectId} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
