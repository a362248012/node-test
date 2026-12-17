import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { ReleaseQuery } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  RELEASE_KIND_LABELS,
  RELEASE_STATUS_LABELS,
  RISK_LABELS,
  formatDateTime,
  labelOf,
  releaseStatusTone,
  riskTone,
} from '../../domain/format';
import type { ReleaseKind, ReleaseStatus, RiskLevel } from '../../domain/types';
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
  RiskBadge,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';
import { ReleaseForm } from './ReleaseForm';

const KIND_OPTIONS = Object.keys(RELEASE_KIND_LABELS) as ReleaseKind[];
const STATUS_OPTIONS = Object.keys(RELEASE_STATUS_LABELS) as ReleaseStatus[];
const RISK_OPTIONS = Object.keys(RISK_LABELS) as RiskLevel[];

export default function ReleaseListPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const kind = searchParams.get('kind') ?? '';
  const status = searchParams.get('status') ?? '';
  const risk = searchParams.get('risk') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, kind, status, risk });
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    setForm({ keyword, kind, status, risk });
  }, [keyword, kind, status, risk]);

  const query: ReleaseQuery = {
    projectId,
    ...(keyword ? { keyword } : {}),
    ...(kind ? { kind: kind as ReleaseKind } : {}),
    ...(status ? { status: [status as ReleaseStatus] } : {}),
    ...(risk ? { risk: [risk as RiskLevel] } : {}),
    page,
    pageSize,
  };
  const resource = useResource(
    () => dataSource.releases.list(ctx!, query),
    [projectId, keyword, kind, status, risk, page, pageSize],
  );
  const canCreate = hasPermission(ctx, 'release:create');
  const hasFilters = Boolean(keyword || kind || status || risk);

  const buildParams = (overrides: Record<string, string | undefined>) => {
    const base: Record<string, string> = { page: String(page), pageSize: String(pageSize) };
    if (keyword) base.keyword = keyword;
    if (kind) base.kind = kind;
    if (status) base.status = status;
    if (risk) base.risk = risk;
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
      ...(form.kind ? { kind: form.kind } : {}),
      ...(form.status ? { status: form.status } : {}),
      ...(form.risk ? { risk: form.risk } : {}),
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
        title="投产/变更"
        description="投产单与变更单申请、审批与实施跟踪。提交前确认摘要并生成审批任务；被驳回后可编辑并重新提交。"
        actions={
          <PermissionButton
            allowed={canCreate}
            reason="当前身份没有投产/变更创建权限"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建投产/变更
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="投产变更筛选">
        <div className="filter-grid">
          <Field id="release-filter-keyword" label="关键字">
            <input
              {...fieldA11y('release-filter-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索编号、标题或说明"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="release-filter-kind" label="类型">
            <select
              {...fieldA11y('release-filter-kind')}
              value={form.kind}
              onChange={(event) => setForm((f) => ({ ...f, kind: event.target.value }))}
            >
              <option value="">全部类型</option>
              {KIND_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(RELEASE_KIND_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="release-filter-status" label="状态">
            <select
              {...fieldA11y('release-filter-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(RELEASE_STATUS_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="release-filter-risk" label="风险等级">
            <select
              {...fieldA11y('release-filter-risk')}
              value={form.risk}
              onChange={(event) => setForm((f) => ({ ...f, risk: event.target.value }))}
            >
              <option value="">全部风险</option>
              {RISK_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(RISK_LABELS, option)}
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

      {resource.loading && !resource.data && <LoadingState label="正在加载投产/变更列表…" />}
      {resource.error && !resource.data && (
        <ErrorState title="投产/变更列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 条申请</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的申请' : '暂无投产/变更申请'}
              description={hasFilters ? '请调整筛选条件或清除筛选。' : '当前项目尚未创建投产单或变更单。'}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : canCreate ? (
                  <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
                    新建投产/变更
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="投产变更申请列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1040}
                columns={[
                  {
                    key: 'title',
                    header: '申请',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${projectId}/releases/${row.id}`} className="cell-title">
                          {row.title}
                        </Link>
                        <span className="cell-meta">
                          {row.id} · {labelOf(RELEASE_KIND_LABELS, row.kind)}
                        </span>
                      </div>
                    ),
                  },
                  { key: 'risk', header: '风险', render: (row) => <RiskBadge risk={row.risk} /> },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <StatusBadge
                        label={labelOf(RELEASE_STATUS_LABELS, row.status)}
                        tone={releaseStatusTone(row.status)}
                      />
                    ),
                  },
                  { key: 'applicant', header: '申请人', render: (row) => row.applicantName },
                  { key: 'approver', header: '审批人', render: (row) => row.approverName },
                  {
                    key: 'window',
                    header: '计划窗口',
                    render: (row) => `${row.plannedStart} ~ ${row.plannedEnd}`,
                  },
                  { key: 'updated', header: '最近更新', render: (row) => formatDateTime(row.updatedAt) },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <Link to={`/projects/${projectId}/releases/${row.id}`} className="btn btn--secondary btn--sm">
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
                onPageChange={(nextPage) => setSearchParams(buildParams({ page: String(nextPage) }))}
                onPageSizeChange={(nextSize) => setSearchParams(buildParams({ page: '1', pageSize: String(nextSize) }))}
                ariaLabel="投产变更列表分页"
              />
            </>
          )}
        </>
      )}

      <ReleaseForm
        open={createOpen}
        mode="create"
        projectId={projectId}
        onClose={() => setCreateOpen(false)}
        onSaved={(id) => navigate(`/projects/${projectId}/releases/${id}`)}
      />
    </div>
  );
}
