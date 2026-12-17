import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { TestExecutionView } from '../../data/contracts';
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
import type { TestResult } from '../../domain/types';
import { hasAnyPermission, hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import {
  DataTable,
  DescriptionList,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  PermissionButton,
  PriorityBadge,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';
import { DefectForm } from '../defects/DefectForm';
import { ForbiddenPage } from '../errors/Errors';
import { TestCaseForm } from './TestCaseForm';

export default function TestCaseDetailPage() {
  const { projectId = '', caseId = '' } = useParams<{ projectId: string; caseId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.testing.getCase(ctx!, caseId), [caseId]);
  const defectsResource = useResource(
    () => dataSource.defects.list(ctx!, { projectId, page: 1, pageSize: 100 }),
    [projectId],
  );
  const canManageTest = hasPermission(ctx, 'test:manage');
  const canCreateDefect = hasPermission(ctx, 'defect:manage');
  const canLinkDefect = hasAnyPermission(ctx, ['test:manage', 'defect:manage']);

  const [editOpen, setEditOpen] = useState(false);
  const [result, setResult] = useState<TestResult>('passed');
  const [note, setNote] = useState('');
  const [executeErrors, setExecuteErrors] = useState<Record<string, string>>({});
  const [executeFormError, setExecuteFormError] = useState<string | null>(null);
  const [executeBusy, setExecuteBusy] = useState(false);

  const [linkTarget, setLinkTarget] = useState<TestExecutionView | null>(null);
  const [linkDefectId, setLinkDefectId] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  const [defectPrefill, setDefectPrefill] = useState<{
    testExecutionId?: string;
    requirementId?: string;
    title?: string;
  } | null>(null);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="测试查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载测试用例…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开测试用例"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to={`/projects/${projectId}/testing`} className="btn btn--secondary">
            返回测试管理
          </Link>
        }
      />
    );
  }

  const testCase = resource.data;
  const archived = testCase.status === 'archived';

  const handleExecute = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if ((result === 'failed' || result === 'blocked') && !note.trim()) {
      errors.note = '失败或阻塞的执行必须填写说明';
    }
    if (Object.keys(errors).length > 0) {
      setExecuteErrors(errors);
      return;
    }
    setExecuteBusy(true);
    setExecuteErrors({});
    setExecuteFormError(null);
    try {
      const execution = await dataSource.testing.execute(ctx!, caseId, {
        result,
        note: note.trim(),
      });
      invalidateAll();
      pushToast(`测试执行 ${execution.id} 已记录（${labelOf(TEST_RESULT_LABELS, result)}），操作已写入审计记录`);
      setNote('');
      setResult('passed');
    } catch (error) {
      const apiError = toApiError(error);
      setExecuteErrors(apiError.fieldErrors ?? {});
      setExecuteFormError(apiError.message);
    } finally {
      setExecuteBusy(false);
    }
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

  return (
    <div className="page">
      <PageHeader
        title={testCase.title}
        breadcrumbs={<Link to={`/projects/${projectId}/testing?tab=executions`}>← 返回测试管理</Link>}
        description={`${testCase.id} · 测试用例详情、步骤与执行记录`}
        actions={
          <>
            <PermissionButton
              allowed={canManageTest}
              reason="当前身份没有测试管理权限"
              className="btn btn--secondary"
              onClick={() => setEditOpen(true)}
            >
              编辑用例
            </PermissionButton>
            <Link to={`/projects/${projectId}/testing`} className="btn btn--ghost">
              返回测试管理
            </Link>
          </>
        }
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>用例信息</h2>
          <div className="button-row">
            <StatusBadge
              label={labelOf(TEST_CASE_STATUS_LABELS, testCase.status)}
              tone={testCase.status === 'active' ? 'success' : 'neutral'}
            />
            <PriorityBadge priority={testCase.priority} />
            {testCase.latestResult ? (
              <StatusBadge
                label={`最近执行：${labelOf(TEST_RESULT_LABELS, testCase.latestResult)}`}
                tone={testCase.latestResult === 'passed' ? 'success' : testCase.latestResult === 'failed' ? 'danger' : 'warning'}
              />
            ) : (
              <span className="tag tag--neutral">未执行</span>
            )}
          </div>
          <DescriptionList
            items={[
              { label: '用例负责人', value: testCase.ownerName },
              {
                label: '关联需求',
                value: testCase.requirementId ? (
                  <Link to={`/projects/${projectId}/requirements/${testCase.requirementId}`}>
                    {testCase.requirementTitle ?? testCase.requirementId}
                  </Link>
                ) : (
                  '—'
                ),
              },
              { label: '执行次数', value: `${testCase.executionCount} 次` },
              { label: '前置条件', value: <p className="pre-line">{testCase.precondition || '—'}</p> },
              { label: '创建时间', value: formatDateTime(testCase.createdAt) },
              { label: '最近更新', value: formatDateTime(testCase.updatedAt) },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>记录测试执行</h2>
          {archived && (
            <p className="inline-reason" id="execution-blocked-reason">
              该用例已归档，不可新增执行记录。如需执行，请先编辑用例状态为“启用”。
            </p>
          )}
          {!canManageTest && (
            <p className="inline-reason" id="execution-permission-reason">
              当前身份没有测试管理权限，不能记录测试执行。
            </p>
          )}
          <form onSubmit={handleExecute} noValidate aria-describedby={archived ? 'execution-blocked-reason' : !canManageTest ? 'execution-permission-reason' : undefined}>
            {executeFormError && (
              <p className="form-error" role="alert">
                {executeFormError}
              </p>
            )}
            <Field id="execution-result" label="执行结果" required error={executeErrors.result}>
              <select
                {...fieldA11y('execution-result', { required: true, error: executeErrors.result })}
                value={result}
                disabled={archived || !canManageTest}
                onChange={(event) => setResult(event.target.value as TestResult)}
              >
                {(['passed', 'failed', 'blocked'] as TestResult[]).map((option) => (
                  <option key={option} value={option}>
                    {labelOf(TEST_RESULT_LABELS, option)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="execution-note"
              label="执行说明"
              required={result === 'failed' || result === 'blocked'}
              hint="失败或阻塞必须填写说明；通过时可填写观察结论"
              error={executeErrors.note}
            >
              <textarea
                {...fieldA11y('execution-note', {
                  required: result === 'failed' || result === 'blocked',
                  error: executeErrors.note,
                  hint: '失败或阻塞必须填写说明；通过时可填写观察结论',
                })}
                rows={3}
                maxLength={1000}
                value={note}
                disabled={archived || !canManageTest}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <div className="button-row">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={archived || !canManageTest || executeBusy}
              >
                {executeBusy ? '记录中…' : '记录执行结果'}
              </button>
            </div>
            <p className="inline-reason">执行记录为追加式保存，不可编辑或删除；每次执行都会写入审计记录。</p>
          </form>
        </section>
      </div>

      <section className="info-card">
        <h2>测试步骤与预期结果</h2>
        {testCase.steps.length === 0 ? (
          <p className="inline-reason">暂未填写测试步骤。</p>
        ) : (
          <DataTable
            caption="测试用例步骤"
            rows={testCase.steps.map((step, index) => ({ ...step, index: index + 1 }))}
            getRowKey={(row) => String(row.index)}
            minWidth={560}
            columns={[
              { key: 'index', header: '步骤', render: (row) => row.index },
              { key: 'step', header: '操作步骤', render: (row) => row.step },
              { key: 'expected', header: '预期结果', render: (row) => row.expected },
            ]}
          />
        )}
      </section>

      <section className="info-card">
        <h2>执行记录（{testCase.executions.length}）</h2>
        {testCase.executions.length === 0 ? (
          <p className="inline-reason">该用例尚未执行，当前结果为“未执行”。</p>
        ) : (
          <DataTable
            caption="测试用例执行记录"
            rows={testCase.executions}
            getRowKey={(row) => row.id}
            minWidth={1080}
            columns={[
              { key: 'id', header: '执行编号', render: (row) => row.id },
              {
                key: 'result',
                header: '结果',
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
                render: (row) =>
                  row.result === 'failed' && !row.defectId ? (
                    <div className="cell-stack">
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        disabled={!canCreateDefect}
                        title={!canCreateDefect ? '当前身份没有缺陷管理权限' : undefined}
                        onClick={() =>
                          setDefectPrefill({
                            testExecutionId: row.id,
                            ...(testCase.requirementId ? { requirementId: testCase.requirementId } : {}),
                            title: `${testCase.title} 执行失败`,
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
                      {!canCreateDefect && (
                        <span className="inline-reason">需要缺陷管理权限才能创建或关联缺陷</span>
                      )}
                    </div>
                  ) : (
                    <span className="inline-reason">—</span>
                  ),
              },
            ]}
          />
        )}
      </section>

      <TestCaseForm
        open={editOpen}
        mode="edit"
        projectId={projectId}
        initial={testCase}
        onClose={() => setEditOpen(false)}
      />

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
        <Field id="link-defect-select-detail" label="缺陷" required error={linkError ?? undefined}>
          <select
            {...fieldA11y('link-defect-select-detail', { required: true, error: linkError ?? undefined })}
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
