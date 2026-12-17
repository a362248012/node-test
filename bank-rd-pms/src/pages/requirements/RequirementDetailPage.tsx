import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  DEFECT_STATUS_LABELS,
  RELEASE_KIND_LABELS,
  RELEASE_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  TEST_RESULT_LABELS,
  TASK_STATUS_LABELS,
  formatDateTime,
  labelOf,
  requirementStatusTone,
  taskStatusTone,
} from '../../domain/format';
import { hasPermission } from '../../domain/permissions';
import type { RequirementStatus } from '../../domain/types';
import { requirementActions, type RequirementAction, type TransitionDef } from '../../domain/stateMachines';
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
import { RequirementForm } from './RequirementForm';

export default function RequirementDetailPage() {
  const { projectId = '', requirementId = '' } = useParams<{ projectId: string; requirementId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const resource = useResource(() => dataSource.requirements.get(ctx!, requirementId), [requirementId]);
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const canEdit = hasPermission(ctx, 'requirement:edit');
  const canTransition = hasPermission(ctx, 'requirement:transition');
  const [editOpen, setEditOpen] = useState(false);

  const [transitionTarget, setTransitionTarget] = useState<TransitionDef<
    RequirementStatus,
    RequirementAction
  > | null>(null);
  const [note, setNote] = useState('');
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);

  const actorNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of membersResource.data ?? []) map.set(member.userId, member.name);
    return map;
  }, [membersResource.data]);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="需求查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载需求详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开需求"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to={`/projects/${projectId}/requirements`} className="btn btn--secondary">
            返回需求列表
          </Link>
        }
      />
    );
  }

  const req = resource.data;
  const transitions = requirementActions(req.status);

  const openTransition = (transition: (typeof transitions)[number]) => {
    setTransitionTarget(transition);
    setNote('');
    setTransitionError(null);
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
      await dataSource.requirements.transition(ctx!, requirementId, {
        action: transitionTarget.action,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      invalidateAll();
      pushToast(`需求状态已变更为「${labelOf(REQUIREMENT_STATUS_LABELS, transitionTarget.to)}」，操作已写入审计记录`);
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
        title={req.title}
        breadcrumbs={
          <Link to={`/projects/${projectId}/requirements`}>← 返回需求列表</Link>
        }
        description={`${req.id} · 需求详情与关联追踪`}
        actions={
          <>
            <PermissionButton
              allowed={canEdit && req.status !== 'closed' && req.status !== 'cancelled'}
              reason={
                !canEdit
                  ? '当前身份没有需求编辑权限'
                  : req.status === 'closed' || req.status === 'cancelled'
                    ? '已关闭或已作废的需求不可编辑'
                    : ''
              }
              className="btn btn--secondary"
              onClick={() => setEditOpen(true)}
            >
              编辑需求
            </PermissionButton>
            <Link to={`/projects/${projectId}/requirements`} className="btn btn--ghost">
              返回列表
            </Link>
          </>
        }
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>需求信息</h2>
          <div className="button-row">
            <StatusBadge
              label={labelOf(REQUIREMENT_STATUS_LABELS, req.status)}
              tone={requirementStatusTone(req.status)}
            />
            <PriorityBadge priority={req.priority} />
          </div>
          <DescriptionList
            items={[
              { label: '需求负责人', value: req.ownerName },
              {
                label: '关联计划/迭代',
                value: req.planId ? (
                  <Link to={`/projects/${projectId}/plans/${req.planId}`}>{req.planName ?? req.planId}</Link>
                ) : (
                  '—'
                ),
              },
              { label: '创建时间', value: formatDateTime(req.createdAt) },
              { label: '最近更新', value: formatDateTime(req.updatedAt) },
              { label: '需求描述', value: <p className="pre-line">{req.description}</p> },
              { label: '验收口径', value: <p className="pre-line">{req.acceptanceCriteria}</p> },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>状态流转</h2>
          <p className="inline-reason">按需求状态机执行；关键状态变更需要确认并写入审计记录与状态历史。</p>
          {transitions.length === 0 ? (
            <p>当前状态为终态，不可继续流转。</p>
          ) : (
            <div className="button-row">
              {transitions.map((transition) => (
                <button
                  key={transition.action}
                  type="button"
                  className={`btn ${transition.danger ? 'btn--danger-outline' : 'btn--primary'}`}
                  disabled={!canTransition}
                  title={!canTransition ? '当前身份没有需求流转权限' : undefined}
                  onClick={() => openTransition(transition)}
                >
                  {transition.label}
                </button>
              ))}
            </div>
          )}
          {!canTransition && transitions.length > 0 && (
            <p className="inline-reason">当前身份没有需求流转权限，不能执行状态变更。</p>
          )}
          <h3 className="subheading">状态历史</h3>
          <ol className="timeline">
            {[...req.statusHistory].reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="timeline__item">
                <span className="timeline__time">{formatDateTime(entry.at)}</span>
                <span className="timeline__body">
                  <strong>
                    {entry.from ? `${labelOf(REQUIREMENT_STATUS_LABELS, entry.from)} → ` : '创建为 '}
                    {labelOf(REQUIREMENT_STATUS_LABELS, entry.to)}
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
        <h2>关联任务（{req.relatedTasks.length}）</h2>
        {req.relatedTasks.length === 0 ? (
          <p className="inline-reason">暂无关联任务。</p>
        ) : (
          <DataTable
            caption="需求关联任务"
            rows={req.relatedTasks}
            getRowKey={(row) => row.id}
            minWidth={640}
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

      <section className="info-card">
        <h2>关联测试用例与缺陷</h2>
        <h3 className="subheading">测试用例（{req.relatedTestCases.length}）</h3>
        {req.relatedTestCases.length === 0 ? (
          <p className="inline-reason">暂无关联测试用例。</p>
        ) : (
          <DataTable
            caption="需求关联测试用例"
            rows={req.relatedTestCases}
            getRowKey={(row) => row.id}
            minWidth={560}
            columns={[
              {
                key: 'title',
                header: '用例',
                render: (row) => (
                  <Link to={`/projects/${projectId}/testing/cases/${row.id}`} className="cell-title">
                    {row.title}
                  </Link>
                ),
              },
              { key: 'id', header: '编号', render: (row) => row.id },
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
                    '未执行'
                  ),
              },
            ]}
          />
        )}
        <h3 className="subheading">缺陷（{req.relatedDefects.length}）</h3>
        {req.relatedDefects.length === 0 ? (
          <p className="inline-reason">暂无关联缺陷。</p>
        ) : (
          <DataTable
            caption="需求关联缺陷"
            rows={req.relatedDefects}
            getRowKey={(row) => row.id}
            minWidth={620}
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
                  <StatusBadge
                    label={labelOf(DEFECT_STATUS_LABELS, row.status)}
                    tone={row.status === 'closed' || row.status === 'verified' ? 'success' : 'warning'}
                  />
                ),
              },
            ]}
          />
        )}
      </section>

      <section className="info-card">
        <h2>关联投产/变更（{req.relatedReleases.length}）</h2>
        {req.relatedReleases.length === 0 ? (
          <p className="inline-reason">暂无关联投产/变更申请。</p>
        ) : (
          <DataTable
            caption="需求关联投产变更"
            rows={req.relatedReleases}
            getRowKey={(row) => row.id}
            minWidth={640}
            columns={[
              {
                key: 'title',
                header: '申请',
                render: (row) => (
                  <Link to={`/projects/${projectId}/releases/${row.id}`} className="cell-title">
                    {row.title}
                  </Link>
                ),
              },
              { key: 'kind', header: '类型', render: (row) => labelOf(RELEASE_KIND_LABELS, row.kind) },
              {
                key: 'status',
                header: '状态',
                render: (row) => (
                  <StatusBadge
                    label={labelOf(RELEASE_STATUS_LABELS, row.status)}
                    tone={row.status === 'pending_approval' ? 'warning' : row.status === 'rejected' ? 'danger' : 'info'}
                  />
                ),
              },
              { key: 'applicant', header: '申请人', render: (row) => row.applicantName },
            ]}
          />
        )}
      </section>

      <RequirementForm
        open={editOpen}
        mode="edit"
        projectId={projectId}
        initial={req}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={transitionTarget !== null}
        title="确认需求状态流转"
        confirmLabel="确认流转"
        danger={transitionTarget?.danger}
        busy={transitionBusy}
        onConfirm={handleTransition}
        onCancel={() => setTransitionTarget(null)}
        auditNote="状态流转将写入审计记录与需求状态历史。"
        description={
          transitionTarget
            ? `需求 ${req.id} 将从「${labelOf(REQUIREMENT_STATUS_LABELS, req.status)}」变更为「${labelOf(REQUIREMENT_STATUS_LABELS, transitionTarget.to)}」。`
            : ''
        }
      >
        {transitionTarget && (
          <>
            <p>{transitionTarget.label}</p>
            <div className="field">
              <label htmlFor="transition-note" className="field__label">
                说明{transitionTarget.requiresNote ? '（必填）' : '（可选）'}
              </label>
              <textarea
                id="transition-note"
                rows={3}
                maxLength={500}
                value={note}
                aria-invalid={transitionError ? true : undefined}
                aria-describedby={transitionError ? 'transition-note-error' : undefined}
                onChange={(event) => setNote(event.target.value)}
              />
              {transitionError && (
                <p id="transition-note-error" className="field__error" role="alert">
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
