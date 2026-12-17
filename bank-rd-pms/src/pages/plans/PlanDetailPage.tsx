import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import type { PlanStatus } from '../../domain/types';
import {
  PLAN_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  formatDate,
  formatPercent,
  labelOf,
  planStatusTone,
  requirementStatusTone,
  taskStatusTone,
} from '../../domain/format';
import { hasPermission } from '../../domain/permissions';
import { planActions, type PlanAction, type TransitionDef } from '../../domain/stateMachines';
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
  StatusBadge,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';
import { PlanForm } from './PlanForm';

export default function PlanDetailPage() {
  const { projectId = '', planId = '' } = useParams<{ projectId: string; planId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.plans.get(ctx!, planId), [planId]);
  const canManage = hasPermission(ctx, 'plan:manage');
  const [editOpen, setEditOpen] = useState(false);
  const [transitionTarget, setTransitionTarget] = useState<TransitionDef<PlanStatus, PlanAction> | null>(null);
  const [note, setNote] = useState('');
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="计划查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载计划详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开计划/迭代"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to={`/projects/${projectId}/plans`} className="btn btn--secondary">
            返回计划列表
          </Link>
        }
      />
    );
  }

  const plan = resource.data;
  const transitions = planActions(plan.status);
  const remainingTasks = plan.tasks.filter((task) => task.status !== 'done' && task.status !== 'closed').length;
  const editable = canManage && (plan.status === 'planned' || plan.status === 'active');

  const handleTransition = async () => {
    if (!transitionTarget) return;
    if (transitionTarget.requiresNote && !note.trim()) {
      setTransitionError('请填写说明');
      return;
    }
    setBusy(true);
    setTransitionError(null);
    try {
      await dataSource.plans.transition(ctx!, planId, {
        action: transitionTarget.action,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      invalidateAll();
      pushToast(`计划状态已变更为「${labelOf(PLAN_STATUS_LABELS, transitionTarget.to)}」，操作已写入审计记录`);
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
        title={plan.name}
        breadcrumbs={<Link to={`/projects/${projectId}/plans`}>← 返回计划/迭代列表</Link>}
        description={`${plan.id} · 迭代详情、关联需求与任务进度`}
        actions={
          <>
            <PermissionButton
              allowed={editable}
              reason={
                !canManage
                  ? '当前身份没有计划管理权限'
                  : plan.status === 'completed' || plan.status === 'cancelled'
                    ? '已完成或已取消的计划不可编辑'
                    : ''
              }
              className="btn btn--secondary"
              onClick={() => setEditOpen(true)}
            >
              编辑计划
            </PermissionButton>
            <Link to={`/projects/${projectId}/plans`} className="btn btn--ghost">
              返回列表
            </Link>
          </>
        }
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>计划信息</h2>
          <div className="button-row">
            <StatusBadge label={labelOf(PLAN_STATUS_LABELS, plan.status)} tone={planStatusTone(plan.status)} />
            <span className="tag tag--info">{plan.id}</span>
          </div>
          <DescriptionList
            items={[
              { label: '计划目标', value: <p className="pre-line">{plan.goal}</p> },
              { label: '负责人', value: plan.ownerName },
              { label: '时间范围', value: `${formatDate(plan.startDate)} ~ ${formatDate(plan.endDate)}` },
              { label: '关联需求', value: `${plan.requirements.length} 个` },
              {
                label: '任务进度',
                value:
                  plan.progress.total === 0 ? (
                    '暂无任务'
                  ) : (
                    <span>
                      {formatPercent(plan.progress.percent)}（已完成/已关闭 {plan.progress.done}/{plan.progress.total}）
                    </span>
                  ),
              },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>状态流转</h2>
          <p className="inline-reason">计划/迭代按状态机流转；完成或取消要求确认并写入审计记录。</p>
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
                  title={!canManage ? '当前身份没有计划管理权限' : undefined}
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
            <p className="inline-reason">当前身份没有计划管理权限，不能执行状态变更。</p>
          )}
          {plan.progress.total > 0 && remainingTasks > 0 && (
            <p className="inline-reason">当前仍有 {remainingTasks} 个未完成任务；完成任务后计划进度会自动更新。</p>
          )}
        </section>
      </div>

      <section className="info-card">
        <h2>关联需求（{plan.requirements.length}）</h2>
        {plan.requirements.length === 0 ? (
          <p className="inline-reason">暂无关联需求。</p>
        ) : (
          <DataTable
            caption="计划关联需求"
            rows={plan.requirements}
            getRowKey={(row) => row.id}
            minWidth={640}
            columns={[
              {
                key: 'title',
                header: '需求',
                render: (row) => (
                  <Link to={`/projects/${projectId}/requirements/${row.id}`} className="cell-title">
                    {row.title}
                  </Link>
                ),
              },
              { key: 'id', header: '编号', render: (row) => row.id },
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
            ]}
          />
        )}
      </section>

      <section className="info-card">
        <h2>关联任务（{plan.tasks.length}）</h2>
        {plan.tasks.length === 0 ? (
          <p className="inline-reason">暂无关联任务；计划进度显示“暂无任务”。</p>
        ) : (
          <DataTable
            caption="计划关联任务"
            rows={plan.tasks}
            getRowKey={(row) => row.id}
            minWidth={720}
            columns={[
              {
                key: 'title',
                header: '任务',
                render: (row) => (
                  <Link to={`/projects/${projectId}/tasks/${row.id}`} className="cell-title">
                    {row.title}
                  </Link>
                ),
              },
              {
                key: 'status',
                header: '状态',
                render: (row) => (
                  <StatusBadge label={labelOf(TASK_STATUS_LABELS, row.status)} tone={taskStatusTone(row.status)} />
                ),
              },
              { key: 'assignee', header: '负责人', render: (row) => row.assigneeName ?? '未指派' },
              {
                key: 'due',
                header: '截止日期',
                render: (row) => (
                  <span>
                    {row.dueDate ?? '—'} {row.overdue && <span className="tag tag--danger">已逾期</span>}
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>

      <PlanForm
        open={editOpen}
        mode="edit"
        projectId={projectId}
        initial={plan}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={transitionTarget !== null}
        title="确认计划状态流转"
        confirmLabel="确认流转"
        danger={transitionTarget?.danger}
        busy={busy}
        onConfirm={handleTransition}
        onCancel={() => setTransitionTarget(null)}
        auditNote="状态流转将写入审计记录。"
        description={
          transitionTarget
            ? `计划 ${plan.id} 将从「${labelOf(PLAN_STATUS_LABELS, plan.status)}」变更为「${labelOf(PLAN_STATUS_LABELS, transitionTarget.to)}」。`
            : ''
        }
      >
        {transitionTarget && (
          <>
            {transitionTarget.action === 'complete' && remainingTasks > 0 && (
              <p className="inline-reason">
                当前仍有 {remainingTasks} 个未完成任务；完成计划不会自动关闭这些任务，仍可继续调整其状态。
              </p>
            )}
            <div className="field">
              <label htmlFor="plan-transition-note" className="field__label">
                说明{transitionTarget.requiresNote ? '（必填）' : '（可选）'}
              </label>
              <textarea
                id="plan-transition-note"
                rows={3}
                maxLength={500}
                value={note}
                aria-invalid={transitionError ? true : undefined}
                aria-describedby={transitionError ? 'plan-transition-note-error' : undefined}
                onChange={(event) => setNote(event.target.value)}
              />
              {transitionError && (
                <p id="plan-transition-note-error" className="field__error" role="alert">
                  {transitionError}
                </p>
              )}
            </div>
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
