import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { RequirementQuery } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  PRIORITY_LABELS,
  REQUIREMENT_STATUS_LABELS,
  formatDateTime,
  labelOf,
  requirementStatusTone,
} from '../../domain/format';
import type { Priority, RequirementStatus } from '../../domain/types';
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
import { RequirementForm } from './RequirementForm';

const STATUS_OPTIONS = Object.keys(REQUIREMENT_STATUS_LABELS) as RequirementStatus[];
const PRIORITY_OPTIONS: Priority[] = ['P0', 'P1', 'P2', 'P3'];

export default function RequirementListPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const priority = searchParams.get('priority') ?? '';
  const ownerId = searchParams.get('ownerId') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, status, priority, ownerId });
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    setForm({ keyword, status, priority, ownerId });
  }, [keyword, status, priority, ownerId]);

  const query: RequirementQuery = {
    projectId,
    ...(keyword ? { keyword } : {}),
    ...(status ? { status: [status as RequirementStatus] } : {}),
    ...(priority ? { priority: [priority as Priority] } : {}),
    ...(ownerId ? { ownerId } : {}),
    page,
    pageSize,
  };
  const resource = useResource(() => dataSource.requirements.list(ctx!, query), [projectId, keyword, status, priority, ownerId, page, pageSize]);
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const canCreate = hasPermission(ctx, 'requirement:create');
  const hasFilters = Boolean(keyword || status || priority || ownerId);

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (form.keyword.trim()) next.set('keyword', form.keyword.trim());
    if (form.status) next.set('status', form.status);
    if (form.priority) next.set('priority', form.priority);
    if (form.ownerId) next.set('ownerId', form.ownerId);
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

  const changePage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(nextPage));
    setSearchParams(next);
  };

  const changePageSize = (nextSize: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', '1');
    next.set('pageSize', String(nextSize));
    setSearchParams(next);
  };

  return (
    <div className="page">
      <PageHeader
        title="需求"
        description="按状态、优先级、负责人筛选需求；需求与计划/任务、测试、缺陷、投产/变更的关联在详情中双向可见。"
        actions={
          <PermissionButton
            allowed={canCreate}
            reason="当前身份没有需求创建权限（只读或非产品角色）"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建需求
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="需求筛选">
        <div className="filter-grid">
          <Field id="req-filter-keyword" label="关键字">
            <input
              {...fieldA11y('req-filter-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索需求编号、标题或描述"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="req-filter-status" label="状态">
            <select
              {...fieldA11y('req-filter-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(REQUIREMENT_STATUS_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="req-filter-priority" label="优先级">
            <select
              {...fieldA11y('req-filter-priority')}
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
          <Field id="req-filter-owner" label="负责人">
            <select
              {...fieldA11y('req-filter-owner')}
              value={form.ownerId}
              onChange={(event) => setForm((f) => ({ ...f, ownerId: event.target.value }))}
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
        <div className="filter-actions">
          <button type="submit" className="btn btn--primary">
            查询
          </button>
          <button type="button" className="btn btn--secondary" onClick={clear}>
            清除筛选
          </button>
        </div>
      </form>

      {resource.loading && !resource.data && <LoadingState label="正在加载需求列表…" />}
      {resource.error && !resource.data && (
        <ErrorState title="需求列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 条需求</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的需求' : '暂无需求'}
              description={hasFilters ? '请调整筛选条件或清除筛选查看全部需求。' : '当前项目尚未创建需求。'}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : canCreate ? (
                  <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
                    新建需求
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="需求列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={980}
                columns={[
                  {
                    key: 'title',
                    header: '需求',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${projectId}/requirements/${row.id}`} className="cell-title">
                          {row.title}
                        </Link>
                        <span className="cell-meta">
                          {row.id}
                          {row.planName ? ` · 计划：${row.planName}` : ''}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <StatusBadge
                        label={labelOf(REQUIREMENT_STATUS_LABELS, row.status)}
                        tone={requirementStatusTone(row.status)}
                      />
                    ),
                  },
                  { key: 'priority', header: '优先级', render: (row) => <PriorityBadge priority={row.priority} /> },
                  { key: 'owner', header: '负责人', render: (row) => row.ownerName },
                  { key: 'updated', header: '最近更新', render: (row) => formatDateTime(row.updatedAt) },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <Link
                        to={`/projects/${projectId}/requirements/${row.id}`}
                        className="btn btn--secondary btn--sm"
                      >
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
                onPageChange={changePage}
                onPageSizeChange={changePageSize}
                ariaLabel="需求列表分页"
              />
            </>
          )}
        </>
      )}

      <RequirementForm
        open={createOpen}
        mode="create"
        projectId={projectId}
        onClose={() => setCreateOpen(false)}
      />
    </div>
  );
}
