import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { ProjectQuery } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  PROJECT_ROLE_LABELS,
  PROJECT_STATUS_LABELS,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import type { ProjectRole, ProjectStatus } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const STATUS_OPTIONS: ProjectStatus[] = ['planning', 'in_progress', 'paused', 'completed'];
const ROLE_OPTIONS: ProjectRole[] = ['project_manager', 'product', 'developer', 'tester', 'release', 'viewer'];

export default function ProjectListPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const myProjectRole = searchParams.get('myProjectRole') ?? '';
  const projectSetId = searchParams.get('projectSetId') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, status, myProjectRole, projectSetId });

  useEffect(() => {
    setForm({ keyword, status, myProjectRole, projectSetId });
  }, [keyword, status, myProjectRole, projectSetId]);

  const query: ProjectQuery = {
    ...(keyword ? { keyword } : {}),
    ...(status ? { status: [status as ProjectStatus] } : {}),
    ...(myProjectRole ? { myProjectRole: myProjectRole as ProjectRole } : {}),
    ...(projectSetId ? { projectSetId } : {}),
    page,
    pageSize,
  };
  const resource = useResource(() => dataSource.projects.list(ctx!, query), [keyword, status, myProjectRole, projectSetId, page, pageSize]);
  const setsResource = useResource(() => dataSource.projectSets.list(ctx!), []);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (form.keyword.trim()) next.set('keyword', form.keyword.trim());
    if (form.status) next.set('status', form.status);
    if (form.myProjectRole) next.set('myProjectRole', form.myProjectRole);
    if (form.projectSetId) next.set('projectSetId', form.projectSetId);
    next.set('page', '1');
    next.set('pageSize', String(pageSize));
    setSearchParams(next);
  };

  const clearFilters = () => {
    setForm({ keyword: '', status: '', myProjectRole: '', projectSetId: '' });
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

  const hasFilters = Boolean(keyword || status || myProjectRole || projectSetId);

  return (
    <div className="page">
      <PageHeader
        title="项目"
        description={`仅展示当前身份可访问的项目（${ctx?.roleNames.join('、') ?? ''}）。项目集协作为阶段 1 最小能力，仅提供入口、切换与只读汇总。`}
        actions={
          <Link className="btn btn--secondary" to="/project-sets">
            项目集协作（阶段 1 最小能力）
          </Link>
        }
      />

      <form className="filter-card" onSubmit={applyFilters} aria-label="项目筛选">
        <div className="filter-grid">
          <Field id="project-keyword" label="关键字">
            <input
              {...fieldA11y('project-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索项目编号、名称或描述"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="project-status" label="项目状态">
            <select
              {...fieldA11y('project-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(PROJECT_STATUS_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="project-role" label="我的项目角色">
            <select
              {...fieldA11y('project-role')}
              value={form.myProjectRole}
              onChange={(event) => setForm((f) => ({ ...f, myProjectRole: event.target.value }))}
            >
              <option value="">全部角色</option>
              {ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(PROJECT_ROLE_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="project-set" label="所属项目集">
            <select
              {...fieldA11y('project-set')}
              value={form.projectSetId}
              onChange={(event) => setForm((f) => ({ ...f, projectSetId: event.target.value }))}
            >
              <option value="">全部项目集</option>
              {(setsResource.data ?? []).map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="filter-actions">
          <button type="submit" className="btn btn--primary">
            查询
          </button>
          <button type="button" className="btn btn--secondary" onClick={clearFilters}>
            清除筛选
          </button>
        </div>
      </form>

      {resource.loading && !resource.data && <LoadingState label="正在加载项目列表…" />}
      {resource.error && !resource.data && (
        <ErrorState title="项目列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 个可访问项目</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的项目' : '暂无可访问项目'}
              description={
                hasFilters
                  ? '请调整搜索关键字或筛选条件，或清除筛选查看全部授权项目。'
                  : '当前身份未被加入任何项目，且未负责任何项目集。'
              }
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clearFilters}>
                    清除筛选
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="项目列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                columns={[
                  {
                    key: 'name',
                    header: '项目',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${row.id}/overview`} className="cell-title">
                          {row.name}
                        </Link>
                        <span className="cell-meta">{row.code}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <StatusBadge label={labelOf(PROJECT_STATUS_LABELS, row.status)} tone={projectStatusTone(row.status)} />
                    ),
                  },
                  {
                    key: 'role',
                    header: '我的项目角色',
                    render: (row) =>
                      row.myProjectRole ? labelOf(PROJECT_ROLE_LABELS, row.myProjectRole) : '项目集授权只读',
                  },
                  { key: 'members', header: '成员数', render: (row) => row.memberCount },
                  {
                    key: 'sets',
                    header: '项目集',
                    render: (row) => row.setNames.join('、') || '—',
                  },
                  {
                    key: 'period',
                    header: '起止日期',
                    render: (row) => `${row.startDate} ~ ${row.endDate}`,
                  },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <Link to={`/projects/${row.id}/overview`} className="btn btn--secondary btn--sm">
                        查看概览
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
                ariaLabel="项目列表分页"
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
