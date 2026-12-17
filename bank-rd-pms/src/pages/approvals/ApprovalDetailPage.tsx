import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  APPROVAL_STATUS_LABELS,
  RELEASE_KIND_LABELS,
  RELEASE_STATUS_LABELS,
  formatDateTime,
  formatDateTimeSeconds,
  labelOf,
} from '../../domain/format';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import {
  DataTable,
  DescriptionList,
  ErrorState,
  LoadingState,
  PageHeader,
  RiskBadge,
  StatusBadge,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';

export default function ApprovalDetailPage() {
  const { approvalId = '' } = useParams<{ approvalId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.approvals.get(ctx!, approvalId), [approvalId]);
  const [opinion, setOpinion] = useState('');
  const [opinionError, setOpinionError] = useState<string | null>(null);
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="审批任务访问权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载审批详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开审批任务"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to="/approvals" className="btn btn--secondary">
            返回审批中心
          </Link>
        }
      />
    );
  }

  const detail = resource.data;
  const { task, request } = detail;
  const pending = task.status === 'pending';

  const startDecision = (next: 'approve' | 'reject') => {
    if (!opinion.trim()) {
      setOpinionError('请填写审批意见（通过或驳回均需填写）');
      return;
    }
    setOpinionError(null);
    setDialogError(null);
    setDecision(next);
  };

  const confirmDecision = async () => {
    if (!decision) return;
    setBusy(true);
    setDialogError(null);
    try {
      if (decision === 'approve') await dataSource.approvals.approve(ctx!, approvalId, { opinion: opinion.trim() });
      else await dataSource.approvals.reject(ctx!, approvalId, { opinion: opinion.trim() });
      invalidateAll();
      pushToast(decision === 'approve' ? '审批已通过，操作已写入审计记录' : '审批已驳回，操作已写入审计记录');
      setDecision(null);
      setOpinion('');
    } catch (error) {
      setDialogError(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="审批详情"
        breadcrumbs={<Link to="/approvals">← 返回审批中心</Link>}
        description={`审批任务 ${task.id} · ${request.title} · ${task.projectName}`}
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>审批任务</h2>
          <div className="button-row">
            <StatusBadge
              label={labelOf(APPROVAL_STATUS_LABELS, task.status)}
              tone={
                task.status === 'approved'
                  ? 'success'
                  : task.status === 'rejected'
                    ? 'danger'
                    : task.status === 'pending'
                      ? 'warning'
                      : 'neutral'
              }
            />
            <RiskBadge risk={task.risk} />
            <span className="tag tag--info">{labelOf(RELEASE_KIND_LABELS, task.requestKind)}</span>
            <span className="tag">第 {task.round} 轮</span>
          </div>
          <DescriptionList
            items={[
              { label: '申请', value: <Link to={`/projects/${task.projectId}/releases/${request.id}`}>{request.title}</Link> },
              { label: '申请人', value: task.applicantName },
              { label: '审批人', value: task.assigneeName },
              { label: '提交时间', value: formatDateTime(task.submittedAt) },
              { label: '申请状态', value: labelOf(RELEASE_STATUS_LABELS, request.status) },
              { label: '计划窗口', value: `${request.plannedStart} ~ ${request.plannedEnd}` },
              { label: '变更说明', value: <p className="pre-line">{request.description}</p> },
              { label: '回滚方案', value: <p className="pre-line">{request.rollbackPlan}</p> },
              { label: '应急方案', value: <p className="pre-line">{request.contingencyPlan ?? '—'}</p> },
              ...(task.opinion ? [{ label: '处理意见', value: task.opinion }] : []),
              ...(task.actedAt ? [{ label: '处理时间', value: formatDateTimeSeconds(task.actedAt) }] : []),
            ]}
          />
        </section>

        <section className="info-card">
          <h2>审批操作</h2>
          {pending ? (
            <>
              {!detail.canAct && (
                <p className="inline-reason" id="approval-block-reason" role="alert">
                  {detail.blockReason ?? '当前身份不能处理该审批任务'}
                </p>
              )}
              <div className="field">
                <label htmlFor="approval-opinion" className="field__label">
                  审批意见（必填）
                </label>
                <textarea
                  id="approval-opinion"
                  rows={4}
                  maxLength={500}
                  value={opinion}
                  disabled={!detail.canAct}
                  aria-invalid={opinionError ? true : undefined}
                  aria-describedby={
                    [opinionError ? 'approval-opinion-error' : '', !detail.canAct ? 'approval-block-reason' : '']
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  onChange={(event) => setOpinion(event.target.value)}
                />
                {opinionError && (
                  <p id="approval-opinion-error" className="field__error" role="alert">
                    {opinionError}
                  </p>
                )}
              </div>
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!detail.canAct}
                  onClick={() => startDecision('approve')}
                >
                  通过
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  disabled={!detail.canAct}
                  onClick={() => startDecision('reject')}
                >
                  驳回
                </button>
              </div>
              <p className="inline-reason">
                通过或驳回均需填写意见；操作前确认并写入审计记录。申请人与审批人不得为同一人，非指派审批人无权处理。
              </p>
            </>
          ) : (
            <>
              <p>
                该审批任务已处理，当前状态为「{labelOf(APPROVAL_STATUS_LABELS, task.status)}」。
                {task.opinion ? ` 处理意见：${task.opinion}` : ''}
              </p>
              <p className="inline-reason">已处理的审批任务不可重复处理；如申请被驳回，申请人可编辑并重新提交新的审批轮次。</p>
            </>
          )}
        </section>
      </div>

      <section className="info-card">
        <h2>关联对象</h2>
        <h3 className="subheading">关联需求（{request.requirements.length}）</h3>
        {request.requirements.length === 0 ? (
          <p className="inline-reason">未关联需求。</p>
        ) : (
          <ul className="simple-list">
            {request.requirements.map((req) => (
              <li key={req.id}>
                <Link to={`/projects/${task.projectId}/requirements/${req.id}`}>
                  {req.id} {req.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <h3 className="subheading">关联任务（{request.tasks.length}）</h3>
        {request.tasks.length === 0 ? (
          <p className="inline-reason">未关联任务。</p>
        ) : (
          <ul className="simple-list">
            {request.tasks.map((relatedTask) => (
              <li key={relatedTask.id}>
                <Link to={`/projects/${task.projectId}/tasks/${relatedTask.id}`}>
                  {relatedTask.id} {relatedTask.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="info-card">
        <h2>审批历史</h2>
        <DataTable
          caption="审批历史"
          rows={detail.history}
          getRowKey={(row) => row.id}
          minWidth={760}
          columns={[
            { key: 'round', header: '轮次', render: (row) => `第 ${row.round} 轮` },
            { key: 'id', header: '任务编号', render: (row) => row.id },
            { key: 'assignee', header: '审批人', render: (row) => row.assigneeName },
            {
              key: 'status',
              header: '状态',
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
            { key: 'opinion', header: '意见', render: (row) => row.opinion ?? '—' },
            { key: 'actedAt', header: '处理时间', render: (row) => formatDateTimeSeconds(row.actedAt) },
          ]}
        />
        <h3 className="subheading">申请时间线</h3>
        <ol className="timeline">
          {[...request.timeline].reverse().map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="timeline__item">
              <span className="timeline__time">{formatDateTimeSeconds(entry.at)}</span>
              <span className="timeline__body">
                <strong>
                  {entry.from ? `${labelOf(RELEASE_STATUS_LABELS, entry.from)} → ` : '创建为 '}
                  {labelOf(RELEASE_STATUS_LABELS, entry.to)}
                </strong>
                <span className="timeline__meta">
                  {entry.note ?? ''}（操作人：{entry.actorId}）
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <ConfirmDialog
        open={decision !== null}
        title={decision === 'approve' ? '确认通过审批' : '确认驳回审批'}
        confirmLabel={decision === 'approve' ? '确认通过' : '确认驳回'}
        danger={decision === 'reject'}
        busy={busy}
        onConfirm={confirmDecision}
        onCancel={() => setDecision(null)}
        auditNote="审批结果、意见与时间将写入审计记录，并同步更新申请状态与待办。"
        description={`将${decision === 'approve' ? '通过' : '驳回'}申请「${request.title}」（第 ${task.round} 轮）。`}
      >
        <p>
          <strong>审批意见：</strong>
          {opinion}
        </p>
        {task.risk === 'high' && (
          <p className="inline-reason">该申请为高风险，请确认已核对回滚方案、应急方案与关联对象。</p>
        )}
        {decision === 'reject' && <p className="inline-reason">驳回后申请人可编辑并重新提交新的审批轮次。</p>}
        {dialogError && (
          <p className="form-error" role="alert">
            {dialogError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
