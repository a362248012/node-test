import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  DEFECT_SEVERITY_LABELS,
  DEFECT_STATUS_LABELS,
  PRIORITY_LABELS,
  TEST_RESULT_LABELS,
  formatDateTime,
  labelOf,
} from '../../domain/format';
import type { DefectStatus } from '../../domain/types';
import { hasPermission } from '../../domain/permissions';
import { defectActions, type DefectAction, type TransitionDef } from '../../domain/stateMachines';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import {
  DataTable,
  DescriptionList,
  ErrorState,
  LoadingState,
  PageHeader,
  PermissionButton,
  PriorityBadge,
  SeverityBadge,
  StatusBadge,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';
import { DefectForm } from './DefectForm';

export default function DefectDetailPage() {
  const { projectId = '', defectId = '' } = useParams<{ projectId: string; defectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.defects.get(ctx!, defectId), [defectId]);
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const canManage = hasPermission(ctx, 'defect:manage');
  const [editOpen, setEditOpen] = useState(false);
  const [transitionTarget, setTransitionTarget] = useState<TransitionDef<DefectStatus, DefectAction> | null>(null);
  const [note, setNote] = useState('');
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const actorNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of membersResource.data ?? []) map.set(member.userId, member.name);
    return map;
  }, [membersResource.data]);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="缺陷查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载缺陷详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开缺陷"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to={`/projects/${projectId}/defects`} className="btn btn--secondary">
            返回缺陷列表
          </Link>
        }
      />
    );
  }

  const defect = resource.data;
  const transitions = defectActions(defect.status);
  const editable = canManage && defect.status !== 'closed';
  const linkedExecution = defect.testExecutionId
    ? defect.relatedExecutions.find((execution) => execution.id === defect.testExecutionId)
    : undefined;

  const handleTransition = async () => {
    if (!transitionTarget) return;
    if (transitionTarget.requiresNote && !note.trim()) {
      setTransitionError('请填写说明');
      return;
    }
    setBusy(true);
    setTransitionError(null);
    try {
      await dataSource.defects.transition(ctx!, defectId, {
        action: transitionTarget.action,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      invalidateAll();
      pushToast(`缺陷状态已变更为「${labelOf(DEFECT_STATUS_LABELS, transitionTarget.to)}」，操作已写入审计记录`);
      setTransitionTarget(null);
    } catch (error) {
      const apiError = toApiError(error);
      setTransitionError(apiError.fieldErrors?.note ?? apiError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={defect.title}
        breadcrumbs={<Link to={`/projects/${projectId}/defects`}>← 返回缺陷列表</Link>}
        description={`${defect.id} · ${defect.projectName} · 缺陷详情与关联执行`}
        actions={
          <>
            <PermissionButton
              allowed={editable}
              reason={
                !canManage
                  ? '当前身份没有缺陷管理权限'
                  : defect.status === 'closed'
                    ? '已关闭的缺陷不可直接编辑，需先重新打开'
                    : ''
              }
              className="btn btn--secondary"
              onClick={() => setEditOpen(true)}
            >
              编辑缺陷
            </PermissionButton>
            <Link to={`/projects/${projectId}/defects`} className="btn btn--ghost">
              返回列表
            </Link>
          </>
        }
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>缺陷信息</h2>
          <div className="button-row">
            <SeverityBadge severity={defect.severity} />
            <PriorityBadge priority={defect.priority} />
            <StatusBadge
              label={labelOf(DEFECT_STATUS_LABELS, defect.status)}
              tone={defect.status === 'closed' || defect.status === 'verified' ? 'success' : defect.status === 'reopened' ? 'danger' : 'warning'}
            />
            {defect.overdue && <span className="tag tag--danger">已逾期</span>}
          </div>
          <DescriptionList
            items={[
              { label: '负责人', value: defect.assigneeName ?? '未指派' },
              { label: '报告人', value: defect.reporterName },
              { label: '截止日期', value: defect.dueDate ?? '—' },
              {
                label: '关联需求',
                value: defect.requirementId ? (
                  <Link to={`/projects/${projectId}/requirements/${defect.requirementId}`}>
                    {defect.requirementTitle ?? defect.requirementId}
                  </Link>
                ) : (
                  '—'
                ),
              },
              {
                label: '关联任务',
                value: defect.taskId ? (
                  <Link to={`/projects/${projectId}/tasks/${defect.taskId}`}>
                    {defect.taskTitle ?? defect.taskId}
                  </Link>
                ) : (
                  '—'
                ),
              },
              {
                label: '关联测试执行',
                value: defect.testExecutionId ? (
                  <span>
                    {defect.testExecutionId}
                    {defect.testCaseTitle ? `（${defect.testCaseTitle}）` : ''}
                    {linkedExecution && (
                      <>
                        {' '}
                        <Link to={`/projects/${projectId}/testing/cases/${linkedExecution.caseId}`}>查看用例</Link>
                      </>
                    )}
                  </span>
                ) : (
                  '—'
                ),
              },
              { label: '缺陷描述', value: <p className="pre-line">{defect.description}</p> },
              { label: '复现步骤', value: <p className="pre-line">{defect.reproductionSteps}</p> },
              { label: '解决方案说明', value: defect.resolution ? <p className="pre-line">{defect.resolution}</p> : '—' },
              { label: '创建时间', value: formatDateTime(defect.createdAt) },
              { label: '最近更新', value: formatDateTime(defect.updatedAt) },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>状态流转与历史</h2>
          <p className="inline-reason">解决缺陷必须填写解决方案说明；关闭/重新打开需确认并写入审计记录。</p>
          {transitions.length === 0 ? (
            <p>当前状态为终态，不可继续流转。</p>
          ) : (
            <div className="button-row">
              {transitions.map((transition) => (
                <button
                  key={transition.action}
                  type="button"
                  className={`btn ${transition.danger ? 'btn--danger-outline' : 'btn--primary'}`}
                  disabled={!canManage}
                  title={!canManage ? '当前身份没有缺陷管理权限' : undefined}
                  onClick={() => {
                    setTransitionTarget(transition);
                    setNote('');
                    setTransitionError(null);
                  }}
                >
                  {transition.label}
                </button>
              ))}
            </div>
          )}
          {!canManage && transitions.length > 0 && (
            <p className="inline-reason">当前身份没有缺陷管理权限，不能执行状态变更。</p>
          )}
          <h3 className="subheading">状态历史</h3>
          <ol className="timeline">
            {[...defect.statusHistory].reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="timeline__item">
                <span className="timeline__time">{formatDateTime(entry.at)}</span>
                <span className="timeline__body">
                  <strong>
                    {entry.from ? `${labelOf(DEFECT_STATUS_LABELS, entry.from)} → ` : '创建为 '}
                    {labelOf(DEFECT_STATUS_LABELS, entry.to)}
                  </strong>
                  <span className="timeline__meta">
                    操作人：{actorNames.get(entry.actorId) ?? entry.actorId}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="info-card">
        <h2>关联测试执行（{defect.relatedExecutions.length}）</h2>
        {defect.relatedExecutions.length === 0 ? (
          <p className="inline-reason">暂无关联测试执行。</p>
        ) : (
          <DataTable
            caption="缺陷关联测试执行"
            rows={defect.relatedExecutions}
            getRowKey={(row) => row.id}
            minWidth={720}
            columns={[
              { key: 'id', header: '执行编号', render: (row) => row.id },
              {
                key: 'case',
                header: '用例',
                render: (row) => (
                  <Link to={`/projects/${projectId}/testing/cases/${row.caseId}`} className="cell-title">
                    {row.caseTitle}
                  </Link>
                ),
              },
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
              { key: 'time', header: '执行时间', render: (row) => formatDateTime(row.executedAt) },
            ]}
          />
        )}
      </section>

      <DefectForm
        open={editOpen}
        mode="edit"
        projectId={projectId}
        initial={defect}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={transitionTarget !== null}
        title="确认缺陷状态流转"
        confirmLabel="确认流转"
        danger={transitionTarget?.danger}
        busy={busy}
        onConfirm={handleTransition}
        onCancel={() => setTransitionTarget(null)}
        auditNote="状态流转将写入审计记录与缺陷状态历史。"
        description={
          transitionTarget
            ? `缺陷 ${defect.id} 将从「${labelOf(DEFECT_STATUS_LABELS, defect.status)}」变更为「${labelOf(DEFECT_STATUS_LABELS, transitionTarget.to)}」。`
            : ''
        }
      >
        {transitionTarget && (
          <div className="field">
            <label htmlFor="defect-transition-note" className="field__label">
              {transitionTarget.action === 'resolve'
                ? '解决方案说明（必填）'
                : `说明${transitionTarget.requiresNote ? '（必填）' : '（可选）'}`}
            </label>
            <textarea
              id="defect-transition-note"
              rows={3}
              maxLength={500}
              value={note}
              aria-invalid={transitionError ? true : undefined}
              aria-describedby={transitionError ? 'defect-transition-note-error' : undefined}
              onChange={(event) => setNote(event.target.value)}
            />
            {transitionError && (
              <p id="defect-transition-note-error" className="field__error" role="alert">
                {transitionError}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
