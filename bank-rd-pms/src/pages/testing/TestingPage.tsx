import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { ExecutionQuery, TestCaseQuery, TestExecutionView } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  PRIORITY_LABELS,
  TEST_CASE_STATUS_LABELS,
  TEST_RESULT_LABELS,
  formatDateTime,
  labelOf,
} from '../../domain/format';
import type { TestCaseStatus, TestResult } from '../../domain/types';
import { hasAnyPermission, hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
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
  Tabs,
  fieldA11y,
} from '../../components/ui';
import { DefectForm } from '../defects/DefectForm';
import { TestCaseForm } from './TestCaseForm';

const CASE_STATUS_OPTIONS: TestCaseStatus[] = ['active', 'archived'];
const RESULT_OPTIONS: TestResult[] = ['passed', 'failed', 'blocked'];

export default function TestingPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = searchParams.get('tab') === 'executions' ? 'executions' : 'cases';
  const keyword = searchParams.get('keyword') ?? '';
  const caseStatus = searchParams.get('status') ?? '';
  const requirementId = searchParams.get('requirementId') ?? '';
  const result = searchParams.get('result') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, caseStatus, requirementId, result });
  const [createOpen, setCreateOpen] = useState(false);
  const [defectPrefill, setDefectPrefill] = useState<{
    testExecutionId?: string;
    requirementId?: string;
    title?: string;
  } | null>(null);
  const [linkTarget, setLinkTarget] = useState<TestExecutionView | null>(null);
  const [linkDefectId, setLinkDefectId] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  useEffect(() => {
    setForm({ keyword, caseStatus, requirementId, result });
  }, [keyword, caseStatus, requirementId, result]);

  const caseQuery: TestCaseQuery = {
    projectId,
    ...(keyword ? { keyword } : {}),
    ...(caseStatus ? { status: caseStatus as TestCaseStatus } : {}),
    ...(requirementId ? { requirementId } : {}),
    page,
    pageSize,
  };
  const executionQuery: ExecutionQuery = {
    projectId,
    ...(result ? { result: [result as TestResult] } : {}),
    page,
    pageSize,
  };

  const casesResource = useResource(
    () => (tab === 'cases' ? dataSource.testing.cases(ctx!, caseQuery) : Promise.resolve(null)),
    [projectId, tab, keyword, caseStatus, requirementId, page, pageSize],
  );
  const executionsResource = useResource(
    () => (tab === 'executions' ? dataSource.testing.executions(ctx!, executionQuery) : Promise.resolve(null)),
    [projectId, tab, result, page, pageSize],
  );
  const requirementsResource = useResource(
    () => (tab === 'cases' ? dataSource.requirements.list(ctx!, { projectId, page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [projectId, tab],
  );
  const defectsResource = useResource(
    () =>
      tab === 'executions'
        ? dataSource.defects.list(ctx!, { projectId, page: 1, pageSize: 100 })
        : Promise.resolve(null),
    [projectId, tab],
  );

  const canManageTest = hasPermission(ctx, 'test:manage');
  const canCreateDefect = hasPermission(ctx, 'defect:manage');
  const canLinkDefect = hasAnyPermission(ctx, ['test:manage', 'defect:manage']);

  const setParams = (next: Record<string, string | undefined>) => {
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(next)) {
      if (value) params[key] = value;
    }
    setSearchParams(params);
  };

  const switchTab = (nextTab: string) => {
    setSearchParams({
      tab: nextTab,
      ...(nextTab === 'executions' && result ? { result } : {}),
      pageSize: String(pageSize),
    });
  };

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchParams({
      tab,
      ...(tab === 'cases'
        ? {
            ...(form.keyword.trim() ? { keyword: form.keyword.trim() } : {}),
            ...(form.caseStatus ? { status: form.caseStatus } : {}),
            ...(form.requirementId ? { requirementId: form.requirementId } : {}),
          }
        : { ...(form.result ? { result: form.result } : {}) }),
      page: '1',
      pageSize: String(pageSize),
    });
  };

  const clear = () => {
    setSearchParams({ tab, page: '1', pageSize: String(pageSize) });
  };

  const openLinkDialog = (execution: TestExecutionView) => {
    setLinkTarget(execution);
    setLinkDefectId('');
    setLinkError(null);
  };

  const handleLinkDefect = async () => {
    if (!linkTarget) return;
    if (!linkDefectId) {
      setLinkError('请选择要关联的缺陷');
      return;
    }
    setLinkBusy(true);
    setLinkError(null);
    try {
      await dataSource.testing.linkDefect(ctx!, linkTarget.id, linkDefectId);
      invalidateAll();
      pushToast(`测试执行 ${linkTarget.id} 已关联缺陷 ${linkDefectId}，操作已写入审计记录`);
      setLinkTarget(null);
    } catch (error) {
      setLinkError(toApiError(error).message);
    } finally {
      setLinkBusy(false);
    }
  };

  const activeResource = tab === 'cases' ? casesResource : executionsResource;
  const data = tab === 'cases' ? casesResource.data : executionsResource.data;
  const hasFilters = tab === 'cases' ? Boolean(keyword || caseStatus || requirementId) : Boolean(result);

  return (
    <div className="page">
      <PageHeader
        title="测试"
        description="测试用例维护与测试执行记录。执行记录追加式保存，不可编辑/删除；失败执行可创建缺陷或关联既有缺陷，并在用例、执行与缺陷详情间双向可见。"
        actions={
          <PermissionButton
            allowed={canManageTest}
            reason="当前身份没有测试管理权限"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建测试用例
          </PermissionButton>
        }
      />

      <Tabs
        ariaLabel="测试管理视图"
        value={tab}
        onChange={switchTab}
        items={[
          { key: 'cases', label: '测试用例' },
          { key: 'executions', label: '测试执行' },
        ]}
      />

      <form className="filter-card" onSubmit={apply} aria-label="测试筛选">
        <div className="filter-grid">
          {tab === 'cases' ? (
            <>
              <Field id="testing-keyword" label="关键字">
                <input
                  {...fieldA11y('testing-keyword')}
                  type="search"
                  value={form.keyword}
                  placeholder="搜索用例编号或标题"
                  onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
                />
              </Field>
              <Field id="testing-status" label="用例状态">
                <select
                  {...fieldA11y('testing-status')}
                  value={form.caseStatus}
                  onChange={(event) => setForm((f) => ({ ...f, caseStatus: event.target.value }))}
                >
                  <option value="">全部状态</option>
                  {CASE_STATUS_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {labelOf(TEST_CASE_STATUS_LABELS, option)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="testing-requirement" label="关联需求">
                <select
                  {...fieldA11y('testing-requirement')}
                  value={form.requirementId}
                  onChange={(event) => setForm((f) => ({ ...f, requirementId: event.target.value }))}
                >
                  <option value="">全部需求</option>
                  {(requirementsResource.data?.items ?? []).map((req) => (
                    <option key={req.id} value={req.id}>
                      {req.id} {req.title}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          ) : (
            <Field id="testing-result" label="执行结果">
              <select
                {...fieldA11y('testing-result')}
                value={form.result}
                onChange={(event) => setForm((f) => ({ ...f, result: event.target.value }))}
              >
                <option value="">全部结果</option>
                {RESULT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {labelOf(TEST_RESULT_LABELS, option)}
                  </option>
                ))}
              </select>
            </Field>
          )}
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

      {activeResource.loading && !data && (
        <LoadingState label={tab === 'cases' ? '正在加载测试用例…' : '正在加载测试执行…'} />
      )}
      {activeResource.error && !data && (
        <ErrorState title="测试数据加载失败" error={activeResource.error} onRetry={activeResource.reload} />
      )}

      {data && (
        <>
          <div className="result-summary">
            <span>共 {data.total} 条记录</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的记录' : tab === 'cases' ? '暂无测试用例' : '暂无测试执行记录'}
              description={
                hasFilters
                  ? '请调整筛选条件或清除筛选。'
                  : tab === 'cases'
                    ? '当前项目尚未编写测试用例。'
                    : '当前项目尚未记录测试执行。'
              }
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : tab === 'cases' && canManageTest ? (
                  <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
                    新建测试用例
                  </button>
                ) : undefined
              }
            />
          ) : tab === 'cases' && casesResource.data ? (
            <>
              <DataTable
                caption="测试用例列表"
                rows={casesResource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1000}
                columns={[
                  {
                    key: 'title',
                    header: '用例',
                    render: (row) => (
                      <div className="cell-stack">
                        <Link to={`/projects/${projectId}/testing/cases/${row.id}`} className="cell-title">
                          {row.title}
                        </Link>
                        <span className="cell-meta">
                          {row.id}
                          {row.requirementTitle ? ` · 需求：${row.requirementTitle}` : ''}
                        </span>
                      </div>
                    ),
                  },
                  { key: 'priority', header: '优先级', render: (row) => <PriorityBadge priority={row.priority} /> },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <StatusBadge
                        label={labelOf(TEST_CASE_STATUS_LABELS, row.status)}
                        tone={row.status === 'active' ? 'success' : 'neutral'}
                      />
                    ),
                  },
                  {
                    key: 'latest',
                    header: '最近执行结果',
                    render: (row) =>
                      row.latestResult ? (
                        <StatusBadge
                          label={labelOf(TEST_RESULT_LABELS, row.latestResult)}
                          tone={row.latestResult === 'passed' ? 'success' : row.latestResult === 'failed' ? 'danger' : 'warning'}
                        />
                      ) : (
                        <span className="tag tag--neutral">未执行</span>
                      ),
                  },
                  { key: 'count', header: '执行次数', render: (row) => row.executionCount },
                  { key: 'owner', header: '负责人', render: (row) => row.ownerName },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <Link to={`/projects/${projectId}/testing/cases/${row.id}`} className="btn btn--secondary btn--sm">
                        查看详情
                      </Link>
                    ),
                  },
                ]}
              />
              <Pagination
                page={casesResource.data.page}
                pageSize={casesResource.data.pageSize}
                total={casesResource.data.total}
                onPageChange={(nextPage) => setParams({ tab, ...(keyword ? { keyword } : {}), ...(caseStatus ? { status: caseStatus } : {}), ...(requirementId ? { requirementId } : {}), page: String(nextPage), pageSize: String(pageSize) })}
                onPageSizeChange={(nextSize) => setParams({ tab, ...(keyword ? { keyword } : {}), ...(caseStatus ? { status: caseStatus } : {}), ...(requirementId ? { requirementId } : {}), page: '1', pageSize: String(nextSize) })}
                ariaLabel="测试用例分页"
              />
            </>
          ) : executionsResource.data ? (
            <>
              <DataTable
                caption="测试执行列表"
                rows={executionsResource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1080}
                columns={[
                  { key: 'id', header: '执行编号', render: (row) => row.id },
                  {
                    key: 'case',
                    header: '测试用例',
                    render: (row) => (
                      <Link to={`/projects/${projectId}/testing/cases/${row.caseId}`} className="cell-title">
                        {row.caseTitle}
                      </Link>
                    ),
                  },
                  {
                    key: 'result',
                    header: '执行结果',
                    render: (row) => (
                      <StatusBadge
                        label={labelOf(TEST_RESULT_LABELS, row.result)}
                        tone={row.result === 'passed' ? 'success' : row.result === 'failed' ? 'danger' : 'warning'}
                      />
                    ),
                  },
                  { key: 'note', header: '说明', render: (row) => row.note || '—' },
                  { key: 'executor', header: '执行人', render: (row) => row.executorName },
                  { key: 'time', header: '执行时间', render: (row) => formatDateTime(row.executedAt) },
                  {
                    key: 'defect',
                    header: '关联缺陷',
                    render: (row) =>
                      row.defectId ? (
                        <Link to={`/projects/${projectId}/defects/${row.defectId}`} className="cell-title">
                          {row.defectId} {row.defectTitle ?? ''}
                        </Link>
                      ) : (
                        <span className="inline-reason">未关联</span>
                      ),
                  },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => (
                      <div className="cell-stack">
                        {row.result === 'failed' && !row.defectId && (
                          <>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              disabled={!canCreateDefect}
                              title={!canCreateDefect ? '当前身份没有缺陷管理权限' : undefined}
                              onClick={() =>
                                setDefectPrefill({
                                  testExecutionId: row.id,
                                  ...(row.requirementId ? { requirementId: row.requirementId } : {}),
                                  title: `${row.caseTitle} 执行失败`,
                                })
                              }
                            >
                              创建缺陷
                            </button>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              disabled={!canLinkDefect}
                              title={!canLinkDefect ? '当前身份没有关联缺陷权限' : undefined}
                              onClick={() => openLinkDialog(row)}
                            >
                              关联已有缺陷
                            </button>
                          </>
                        )}
                        {!canCreateDefect && row.result === 'failed' && !row.defectId && (
                          <span className="inline-reason">需要缺陷管理权限才能创建缺陷</span>
                        )}
                        <Link to={`/projects/${projectId}/testing/cases/${row.caseId}`} className="btn btn--link btn--sm">
                          查看用例
                        </Link>
                      </div>
                    ),
                  },
                ]}
              />
              <Pagination
                page={executionsResource.data.page}
                pageSize={executionsResource.data.pageSize}
                total={executionsResource.data.total}
                onPageChange={(nextPage) => setParams({ tab, ...(result ? { result } : {}), page: String(nextPage), pageSize: String(pageSize) })}
                onPageSizeChange={(nextSize) => setParams({ tab, ...(result ? { result } : {}), page: '1', pageSize: String(nextSize) })}
                ariaLabel="测试执行分页"
              />
            </>
          ) : null}
        </>
      )}

      <TestCaseForm open={createOpen} mode="create" projectId={projectId} onClose={() => setCreateOpen(false)} />

      <DefectForm
        open={defectPrefill !== null}
        mode="create"
        projectId={projectId}
        {...(defectPrefill ? { prefill: defectPrefill } : {})}
        onClose={() => setDefectPrefill(null)}
        onSaved={() => {
          setDefectPrefill(null);
          invalidateAll();
        }}
      />

      <Dialog
        open={linkTarget !== null}
        title="关联已有缺陷"
        onClose={() => setLinkTarget(null)}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={() => setLinkTarget(null)} disabled={linkBusy}>
              取消
            </button>
            <button type="button" className="btn btn--primary" onClick={handleLinkDefect} disabled={linkBusy}>
              {linkBusy ? '处理中…' : '确认关联'}
            </button>
          </>
        }
      >
        <p className="inline-reason">
          将测试执行 {linkTarget?.id} 与当前项目既有缺陷关联，并写回双向关联与审计记录。
        </p>
        <Field id="link-defect-select" label="缺陷" required error={linkError ?? undefined}>
          <select
            {...fieldA11y('link-defect-select', { required: true, error: linkError ?? undefined })}
            value={linkDefectId}
            onChange={(event) => setLinkDefectId(event.target.value)}
          >
            <option value="">请选择缺陷</option>
            {(defectsResource.data?.items ?? []).map((defect) => (
              <option key={defect.id} value={defect.id}>
                {defect.id} {defect.title}
              </option>
            ))}
          </select>
        </Field>
      </Dialog>
    </div>
  );
}
