import { useMemo, useState } from 'react';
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
  releaseStatusTone,
} from '../../domain/format';
import { hasPermission } from '../../domain/permissions';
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
  RiskBadge,
  StatusBadge,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';
import { ReleaseForm } from './ReleaseForm';

type ReleaseAction = 'submit' | 'resubmit' | 'withdraw' | 'cancel' | 'implement';

const ACTION_TITLES: Record<ReleaseAction, string> = {
  submit: '确认提交审批',
  resubmit: '确认重新提交审批',
  withdraw: '确认撤回申请',
  cancel: '确认取消申请',
  implement: '确认已实施',
};

const ACTION_LABELS: Record<ReleaseAction, string> = {
  submit: '提交审批',
  resubmit: '重新提交审批',
  withdraw: '撤回申请',
  cancel: '取消申请',
  implement: '确认已实施',
};

export default function ReleaseDetailPage() {
  const { projectId = '', releaseId = '' } = useParams<{ projectId: string; releaseId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.releases.get(ctx!, releaseId), [releaseId]);
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const canCreate = hasPermission(ctx, 'release:create');
  const canSubmit = hasPermission(ctx, 'release:submit');
  const canViewApprovals = hasPermission(ctx, 'approval:view');

  const [editOpen, setEditOpen] = useState(false);
  const [action, setAction] = useState<ReleaseAction | null>(null);
  const [note, setNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const actorNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of membersResource.data ?? []) map.set(member.userId, member.name);
    const release = resource.data;
    if (release) {
      map.set(release.applicantId, release.applicantName);
      map.set(release.assignedApproverId, release.approverName);
      for (const task of release.approvalTasks) {
        map.set(task.assigneeId, task.assigneeName);
        map.set(task.applicantId, task.applicantName);
      }
    }
    return map;
  }, [membersResource.data, resource.data]);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="投产/变更查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载投产/变更详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开投产/变更申请"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to={`/projects/${projectId}/releases`} className="btn btn--secondary">
            返回投产/变更列表
          </Link>
        }
      />
    );
  }

  const release = resource.data;
  const isApplicant = release.applicantId === ctx?.userId;
  const editable = canCreate && isApplicant && (release.status === 'draft' || release.status === 'rejected');
  const actionBlockReason = !isApplicant
    ? '仅申请人可以提交、撤回、取消或确认实施本人创建的申请'
    : !canSubmit
      ? '当前身份没有投产/变更提交权限'
      : '';
  const pendingTask = release.approvalTasks.find((task) => task.status === 'pending');

  const availableActions: ReleaseAction[] = [];
  if (release.status === 'draft') availableActions.push('submit', 'cancel');
  if (release.status === 'rejected') availableActions.push('resubmit', 'cancel');
  if (release.status === 'pending_approval') availableActions.push('withdraw', 'cancel');
  if (release.status === 'approved') availableActions.push('implement');

  const openAction = (next: ReleaseAction) => {
    setAction(next);
    setNote('');
    setActionError(null);
  };

  const handleAction = async () => {
    if (!action) return;
    setBusy(true);
    setActionError(null);
    try {
      if (action === 'submit') await dataSource.releases.submit(ctx!, releaseId);
      else if (action === 'resubmit') await dataSource.releases.resubmit(ctx!, releaseId);
      else if (action === 'withdraw') await dataSource.releases.withdraw(ctx!, releaseId);
      else if (action === 'cancel') await dataSource.releases.cancel(ctx!, releaseId, note.trim() || undefined);
      else await dataSource.releases.implement(ctx!, releaseId);
      invalidateAll();
      pushToast(`${ACTION_LABELS[action]}成功，操作已写入审计记录`);
      setAction(null);
    } catch (error) {
      setActionError(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const actionDescription = (() => {
    if (!action) return '';
    if (action === 'submit') return '提交后将生成审批任务并进入审批中心，申请人不得审批本人申请。';
    if (action === 'resubmit') return '重新提交将生成新的审批轮次并进入审批中心。';
    if (action === 'withdraw') return '撤回后申请回到草稿状态，当前待处理审批任务将被取消。';
    if (action === 'cancel') return '取消后申请进入终态，不可恢复。';
    return '确认投产/变更已实施完成后进入已实施状态。';
  })();

  return (
    <div className="page">
      <PageHeader
        title={release.title}
        breadcrumbs={<Link to={`/projects/${projectId}/releases`}>← 返回投产/变更列表</Link>}
        description={`${release.id} · ${release.projectName} · 投产/变更详情与审批时间线`}
        actions={
          <>
            <PermissionButton
              allowed={editable}
              reason={
                !isApplicant
                  ? '仅申请人可以编辑本人创建的申请'
                  : !canCreate
                    ? '当前身份没有投产/变更创建权限'
                    : '仅草稿或已驳回的申请可以编辑'
              }
              className="btn btn--secondary"
              onClick={() => setEditOpen(true)}
            >
              编辑申请
            </PermissionButton>
            <Link to={`/projects/${projectId}/releases`} className="btn btn--ghost">
              返回列表
            </Link>
          </>
        }
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>申请信息</h2>
          <div className="button-row">
            <StatusBadge
              label={labelOf(RELEASE_STATUS_LABELS, release.status)}
              tone={releaseStatusTone(release.status)}
            />
            <RiskBadge risk={release.risk} />
            <span className="tag tag--info">{labelOf(RELEASE_KIND_LABELS, release.kind)}</span>
            {release.approvalRound > 0 && <span className="tag">审批轮次：第 {release.approvalRound} 轮</span>}
          </div>
          <DescriptionList
            items={[
              { label: '申请人', value: release.applicantName },
              { label: '审批人', value: release.approverName },
              { label: '计划窗口', value: `${release.plannedStart} ~ ${release.plannedEnd}` },
              { label: '变更说明', value: <p className="pre-line">{release.description}</p> },
              { label: '回滚方案', value: <p className="pre-line">{release.rollbackPlan}</p> },
              { label: '应急方案', value: <p className="pre-line">{release.contingencyPlan ?? '—'}</p> },
              { label: '创建时间', value: formatDateTime(release.createdAt) },
              { label: '提交时间', value: formatDateTimeSeconds(release.submittedAt) },
              { label: '最近更新', value: formatDateTime(release.updatedAt) },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>操作</h2>
          {availableActions.length === 0 ? (
            <p>当前状态为终态，无可用操作。</p>
          ) : (
            <div className="button-row">
              {availableActions.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`btn ${item === 'cancel' ? 'btn--danger-outline' : item === 'implement' ? 'btn--primary' : 'btn--secondary'}`}
                  disabled={Boolean(actionBlockReason)}
                  title={actionBlockReason || undefined}
                  onClick={() => openAction(item)}
                >
                  {ACTION_LABELS[item]}
                </button>
              ))}
            </div>
          )}
          {availableActions.length > 0 && actionBlockReason && (
            <p className="inline-reason">{actionBlockReason}</p>
          )}
          {release.status === 'draft' && (
            <p className="inline-reason">提交审批前请确认标题、类型、风险、窗口、关联对象、回滚/应急方案与审批人。</p>
          )}
          {release.status === 'rejected' && (
            <p className="inline-reason">申请已被驳回：可编辑后重新提交（生成新审批轮次），或取消申请。</p>
          )}
          {release.status === 'pending_approval' && pendingTask && (
            <p className="inline-reason">
              当前待审批任务：{pendingTask.id}，审批人 {pendingTask.assigneeName}。
              {canViewApprovals && (
                <>
                  {' '}
                  <Link to={`/approvals/${pendingTask.id}`}>前往审批详情</Link>
                </>
              )}
              {!canViewApprovals && ' 当前身份无审批中心访问权限，由指派的审批人处理。'}
            </p>
          )}
          {!isApplicant && <p className="inline-reason">当前身份不是本申请的申请人，仅可查看，不可执行申请操作。</p>}
        </section>
      </div>

      <section className="info-card">
        <h2>关联对象</h2>
        <h3 className="subheading">关联需求（{release.requirements.length}）</h3>
        {release.requirements.length === 0 ? (
          <p className="inline-reason">未关联需求。</p>
        ) : (
          <ul className="simple-list">
            {release.requirements.map((req) => (
              <li key={req.id}>
                <Link to={`/projects/${projectId}/requirements/${req.id}`}>
                  {req.id} {req.title}
                </Link>
                <span className="cell-meta"> · 状态：{req.status}</span>
              </li>
            ))}
          </ul>
        )}
        <h3 className="subheading">关联任务（{release.tasks.length}）</h3>
        {release.tasks.length === 0 ? (
          <p className="inline-reason">未关联任务。</p>
        ) : (
          <ul className="simple-list">
            {release.tasks.map((task) => (
              <li key={task.id}>
                <Link to={`/projects/${projectId}/tasks/${task.id}`}>
                  {task.id} {task.title}
                </Link>
                <span className="cell-meta">
                  {' '}
                  · 状态：{task.status}
                  {task.assigneeName ? ` · 负责人：${task.assigneeName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="info-card">
        <h2>审批历史</h2>
        {release.approvalTasks.length === 0 ? (
          <p className="inline-reason">尚未提交审批，暂无审批任务。</p>
        ) : (
          <DataTable
            caption="审批任务历史"
            rows={release.approvalTasks}
            getRowKey={(row) => row.id}
            minWidth={820}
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
        )}

        <h3 className="subheading">申请时间线</h3>
        <ol className="timeline">
          {[...release.timeline].reverse().map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="timeline__item">
              <span className="timeline__time">{formatDateTimeSeconds(entry.at)}</span>
              <span className="timeline__body">
                <strong>
                  {entry.from ? `${labelOf(RELEASE_STATUS_LABELS, entry.from)} → ` : '创建为 '}
                  {labelOf(RELEASE_STATUS_LABELS, entry.to)}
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

      <ReleaseForm
        open={editOpen}
        mode="edit"
        projectId={projectId}
        initial={release}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={action !== null}
        title={action ? ACTION_TITLES[action] : ''}
        confirmLabel={action ? ACTION_LABELS[action] : '确认'}
        danger={action === 'cancel'}
        busy={busy}
        onConfirm={handleAction}
        onCancel={() => setAction(null)}
        auditNote="本操作将写入审计记录。"
        description={actionDescription}
      >
        {action === 'submit' || action === 'resubmit' ? (
          <div className="confirm-summary">
            <p>
              <strong>标题：</strong>
              {release.title}
            </p>
            <p>
              <strong>类型：</strong>
              {labelOf(RELEASE_KIND_LABELS, release.kind)} · <strong>风险：</strong>
              {release.risk === 'high' ? '高风险' : release.risk === 'medium' ? '中风险' : '低风险'}
            </p>
            <p>
              <strong>计划窗口：</strong>
              {release.plannedStart} ~ {release.plannedEnd}
            </p>
            <p>
              <strong>审批人：</strong>
              {release.approverName}（申请人：{release.applicantName}）
            </p>
            <p>
              <strong>关联对象：</strong>需求 {release.requirements.length} 项、任务 {release.tasks.length} 项
            </p>
            <p>
              <strong>回滚方案：</strong>
              {release.rollbackPlan}
            </p>
            {release.contingencyPlan && (
              <p>
                <strong>应急方案：</strong>
                {release.contingencyPlan}
              </p>
            )}
          </div>
        ) : action === 'cancel' ? (
          <div className="field">
            <label htmlFor="release-cancel-note" className="field__label">
              取消说明（可选）
            </label>
            <textarea
              id="release-cancel-note"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        ) : (
          <p>
            申请「{release.title}」当前状态为「{labelOf(RELEASE_STATUS_LABELS, release.status)}」。
          </p>
        )}
        {actionError && (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
