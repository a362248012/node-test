import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  DEFECT_STATUS_LABELS,
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  formatDateTime,
  labelOf,
  taskStatusTone,
} from '../../domain/format';
import type { TaskStatus } from '../../domain/types';
import { hasPermission } from '../../domain/permissions';
import { taskActions, type TaskAction, type TransitionDef } from '../../domain/stateMachines';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog } from '../../components/Dialog';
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
  SeverityBadge,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';
import { TaskForm } from './TaskForm';

export default function TaskDetailPage() {
  const { projectId = '', taskId = '' } = useParams<{ projectId: string; taskId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.tasks.get(ctx!, taskId), [taskId]);
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const canManage = hasPermission(ctx, 'task:manage');

  const [editOpen, setEditOpen] = useState(false);
  const [assignValue, setAssignValue] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [transitionTarget, setTransitionTarget] = useState<TransitionDef<TaskStatus, TaskAction> | null>(null);
  const [note, setNote] = useState('');
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);

  const actorNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of membersResource.data ?? []) map.set(member.userId, member.name);
    return map;
  }, [membersResource.data]);

  useEffect(() => {
    if (resource.data) setAssignValue(resource.data.assigneeId ?? '');
  }, [resource.data?.assigneeId]);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="任务查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载任务详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开任务"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to={`/projects/${projectId}/tasks`} className="btn btn--secondary">
            返回任务列表
          </Link>
        }
      />
    );
  }

  const task = resource.data;
  const transitions = taskActions(task.status);
  const editable = canManage && task.status !== 'done' && task.status !== 'closed';

  const saveAssign = async () => {
    setAssignBusy(true);
    setAssignError(null);
    try {
      await dataSource.tasks.assign(ctx!, taskId, assignValue ? { assigneeId: assignValue } : {});
      invalidateAll();
      pushToast(`任务已指派给 ${assignValue ? actorNames.get(assignValue) ?? assignValue : '未指派'}，操作已写入审计记录`);
    } catch (error) {
      setAssignError(toApiError(error).message);
    } finally {
      setAssignBusy(false);
    }
  };

  const handleTransition = async () => {
    if (!transitionTarget) return;
    if (transitionTarget.requiresNote && !note.trim()) {
      setTransitionError('请填写说明');
      return;
    }
    setTransitionBusy(true);
    setTransitionError(null);
    try {
      await dataSource.tasks.transition(ctx!, taskId, {
        action: transitionTarget.action,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      invalidateAll();
      pushToast(`任务状态已变更为「${labelOf(TASK_STATUS_LABELS, transitionTarget.to)}」，操作已写入审计记录`);
      setTransitionTarget(null);
    } catch (error) {
      const apiError = toApiError(error);
      setTransitionError(apiError.fieldErrors?.note ?? apiError.message);
    } finally {
      setTransitionBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={task.title}
        breadcrumbs={<Link to={`/projects/${projectId}/tasks`}>← 返回任务列表</Link>}
        description={`${task.id} · ${task.projectName} · 任务详情`}
        actions={
          <>
            <PermissionButton
              allowed={editable}
              reason={
                !canManage
                  ? '当前身份没有任务管理权限'
                  : task.status === 'done' || task.status === 'closed'
                    ? '已完成或已关闭的任务需先重新打开再编辑'
                    : ''
              }
              className="btn btn--secondary"
              onClick={() => setEditOpen(true)}
            >
              编辑任务
            </PermissionButton>
            <Link to={`/projects/${projectId}/tasks`} className="btn btn--ghost">
              返回列表
            </Link>
          </>
        }
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>任务信息</h2>
          <div className="button-row">
            <StatusBadge label={labelOf(TASK_STATUS_LABELS, task.status)} tone={taskStatusTone(task.status)} />
            <PriorityBadge priority={task.priority} />
            {task.overdue && <span className="tag tag--danger">已逾期</span>}
            {task.status === 'blocked' && <span className="tag tag--warning">已阻塞</span>}
          </div>
          <DescriptionList
            items={[
              { label: '负责人', value: task.assigneeName ?? '未指派' },
              { label: '截止日期', value: task.dueDate ?? '—' },
              {
                label: '关联计划/迭代',
                value: task.planId ? (
                  <Link to={`/projects/${projectId}/plans/${task.planId}`}>{task.planName ?? task.planId}</Link>
                ) : (
                  '—'
                ),
              },
              {
                label: '关联需求',
                value: task.requirementId ? (
                  <Link to={`/projects/${projectId}/requirements/${task.requirementId}`}>
                    {task.requirementTitle ?? task.requirementId}
                  </Link>
                ) : (
                  '—'
                ),
              },
              {
                label: '阻塞原因',
                value: task.status === 'blocked' ? task.blockedReason ?? '—' : '—',
              },
              { label: '任务说明', value: <p className="pre-line">{task.description}</p> },
              { label: '创建时间', value: formatDateTime(task.createdAt) },
              { label: '最近更新', value: formatDateTime(task.updatedAt) },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>指派与状态流转</h2>
          <div className="inline-form">
            <Field id="task-assign-select" label="负责人">
              <select
                {...fieldA11y('task-assign-select')}
                value={assignValue}
                disabled={!canManage || task.status === 'closed'}
                onChange={(event) => setAssignValue(event.target.value)}
              >
                <option value="">暂不指派</option>
                {(membersResource.data ?? []).map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
              </select>
            </Field>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!canManage || task.status === 'closed' || assignBusy}
              onClick={saveAssign}
            >
              {assignBusy ? '处理中…' : '保存指派'}
            </button>
          </div>
          {!canManage && <p className="inline-reason">当前身份没有任务管理权限，不能指派或流转。</p>}
          {task.status === 'closed' && <p className="inline-reason">已关闭的任务不可指派或流转。</p>}
          {assignError && (
            <p className="form-error" role="alert">
              {assignError}
            </p>
          )}

          <h3 className="subheading">状态流转</h3>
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
                  title={!canManage ? '当前身份没有任务管理权限' : undefined}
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

          <h3 className="subheading">状态历史</h3>
          <ol className="timeline">
            {[...task.statusHistory].reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="timeline__item">
                <span className="timeline__time">{formatDateTime(entry.at)}</span>
                <span className="timeline__body">
                  <strong>
                    {entry.from ? `${labelOf(TASK_STATUS_LABELS, entry.from)} → ` : '创建为 '}
                    {labelOf(TASK_STATUS_LABELS, entry.to)}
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
        <h2>关联缺陷（{task.relatedDefects.length}）</h2>
        {task.relatedDefects.length === 0 ? (
          <p className="inline-reason">暂无关联缺陷。</p>
        ) : (
          <DataTable
            caption="任务关联缺陷"
            rows={task.relatedDefects}
            getRowKey={(row) => row.id}
            minWidth={640}
            columns={[
              {
                key: 'title',
                header: '缺陷',
                render: (row) => (
                  <Link to={`/projects/${projectId}/defects/${row.id}`} className="cell-title">
                    {row.title}
                  </Link>
                ),
              },
              { key: 'severity', header: '严重程度', render: (row) => <SeverityBadge severity={row.severity} /> },
              {
                key: 'status',
                header: '状态',
                render: (row) => (
                  <StatusBadge label={labelOf(DEFECT_STATUS_LABELS, row.status)} tone="info" />
                ),
              },
              { key: 'assignee', header: '负责人', render: (row) => row.assigneeName ?? '未指派' },
            ]}
          />
        )}
      </section>

      <TaskForm
        open={editOpen}
        mode="edit"
        projectId={projectId}
        initial={task}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={transitionTarget !== null}
        title="确认任务状态流转"
        confirmLabel="确认流转"
        danger={transitionTarget?.danger}
        busy={transitionBusy}
        onConfirm={handleTransition}
        onCancel={() => setTransitionTarget(null)}
        auditNote="状态流转将写入审计记录与任务状态历史。"
        description={
          transitionTarget
            ? `任务 ${task.id} 将从「${labelOf(TASK_STATUS_LABELS, task.status)}」变更为「${labelOf(TASK_STATUS_LABELS, transitionTarget.to)}」。`
            : ''
        }
      >
        {transitionTarget && (
          <div className="field">
            <label htmlFor="task-transition-note" className="field__label">
              说明{transitionTarget.requiresNote ? '（必填）' : '（可选）'}
            </label>
            <textarea
              id="task-transition-note"
              rows={3}
              maxLength={500}
              value={note}
              aria-invalid={transitionError ? true : undefined}
              aria-describedby={transitionError ? 'task-transition-note-error' : undefined}
              onChange={(event) => setNote(event.target.value)}
            />
            {transitionError && (
              <p id="task-transition-note-error" className="field__error" role="alert">
                {transitionError}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
