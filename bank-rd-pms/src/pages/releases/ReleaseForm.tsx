import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  RELEASE_KIND_LABELS,
  RISK_LABELS,
  labelOf,
} from '../../domain/format';
import type { ReleaseKind, ReleaseRequest, RiskLevel } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import { ErrorSummary, Field, fieldA11y } from '../../components/ui';

interface ReleaseFormState {
  kind: ReleaseKind;
  title: string;
  description: string;
  risk: RiskLevel;
  plannedStart: string;
  plannedEnd: string;
  rollbackPlan: string;
  contingencyPlan: string;
  relatedRequirementIds: string[];
  relatedTaskIds: string[];
  assignedApproverId: string;
}

export function ReleaseForm({
  open,
  mode,
  projectId,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  projectId: string;
  initial?: ReleaseRequest | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const membersResource = useResource(
    () => (open ? dataSource.projects.members(ctx!, projectId) : Promise.resolve([])),
    [projectId, open],
  );
  const requirementsResource = useResource(
    () => (open ? dataSource.requirements.list(ctx!, { projectId, page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [projectId, open],
  );
  const tasksResource = useResource(
    () => (open ? dataSource.tasks.list(ctx!, { projectId, page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [projectId, open],
  );

  const initialValues: ReleaseFormState = initial
    ? {
        kind: initial.kind,
        title: initial.title,
        description: initial.description,
        risk: initial.risk,
        plannedStart: initial.plannedStart,
        plannedEnd: initial.plannedEnd,
        rollbackPlan: initial.rollbackPlan,
        contingencyPlan: initial.contingencyPlan ?? '',
        relatedRequirementIds: [...initial.relatedRequirementIds],
        relatedTaskIds: [...initial.relatedTaskIds],
        assignedApproverId: initial.assignedApproverId,
      }
    : {
        kind: 'release',
        title: '',
        description: '',
        risk: 'medium',
        plannedStart: '',
        plannedEnd: '',
        rollbackPlan: '',
        contingencyPlan: '',
        relatedRequirementIds: [],
        relatedTaskIds: [],
        assignedApproverId: '',
      };

  const [form, setForm] = useState<ReleaseFormState>(initialValues);
  const [baseline, setBaseline] = useState<ReleaseFormState>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(initialValues);
      setBaseline(initialValues);
      setFieldErrors({});
      setFormError(null);
      setConfirmDiscard(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial?.id]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const visible = open && !confirmDiscard;

  const approverCandidates = useMemo(() => {
    const members = membersResource.data ?? [];
    const candidates = members.filter((member) => {
      if (member.userId === ctx?.userId) return false;
      return member.roleCodes.some((code) => code === 'pmo' || code === 'release_manager');
    });
    if (initial && !candidates.some((c) => c.userId === initial.assignedApproverId)) {
      const existing = members.find((m) => m.userId === initial.assignedApproverId);
      if (existing) return [...candidates, existing];
    }
    return candidates;
  }, [membersResource.data, ctx?.userId, initial]);

  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    const payload = {
      kind: form.kind,
      title: form.title.trim(),
      description: form.description.trim(),
      risk: form.risk,
      plannedStart: form.plannedStart,
      plannedEnd: form.plannedEnd,
      rollbackPlan: form.rollbackPlan.trim(),
      ...(form.contingencyPlan.trim() ? { contingencyPlan: form.contingencyPlan.trim() } : {}),
      relatedRequirementIds: form.relatedRequirementIds,
      relatedTaskIds: form.relatedTaskIds,
      assignedApproverId: form.assignedApproverId,
      applicantId: initial?.applicantId ?? ctx!.userId,
    };
    try {
      const result =
        mode === 'create'
          ? await dataSource.releases.create(ctx!, { ...payload, projectId })
          : await dataSource.releases.update(ctx!, initial!.id, { ...payload, projectId });
      setBaseline(form);
      invalidateAll();
      pushToast(
        mode === 'create'
          ? `${result.kind === 'release' ? '投产单' : '变更单'} ${result.id} 已保存为草稿，操作已写入审计记录`
          : '申请已保存，操作已写入审计记录',
      );
      onSaved?.(result.id);
      onClose();
    } catch (error) {
      const apiError = toApiError(error);
      setFieldErrors(apiError.fieldErrors ?? {});
      setFormError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <UnsavedChangesGuard dirty={visible && dirty} description="投产/变更表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={mode === 'create' ? '新建投产/变更申请' : '编辑投产/变更申请'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="release-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存为草稿'}
            </button>
          </>
        }
      >
        <form id="release-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <div className="form-row">
            <Field id="release-kind" label="单据类型" required error={fieldErrors.kind}>
              <select
                {...fieldA11y('release-kind', { required: true, error: fieldErrors.kind })}
                value={form.kind}
                onChange={(event) => setForm((f) => ({ ...f, kind: event.target.value as ReleaseKind }))}
              >
                {(['release', 'change'] as ReleaseKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {labelOf(RELEASE_KIND_LABELS, kind)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="release-risk" label="风险等级" required error={fieldErrors.risk}>
              <select
                {...fieldA11y('release-risk', { required: true, error: fieldErrors.risk })}
                value={form.risk}
                onChange={(event) => setForm((f) => ({ ...f, risk: event.target.value as RiskLevel }))}
              >
                {(['low', 'medium', 'high'] as RiskLevel[]).map((risk) => (
                  <option key={risk} value={risk}>
                    {labelOf(RISK_LABELS, risk)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field id="release-title" label="标题" required error={fieldErrors.title}>
            <input
              {...fieldA11y('release-title', { required: true, error: fieldErrors.title })}
              type="text"
              value={form.title}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, title: event.target.value }))}
            />
          </Field>
          <Field id="release-description" label="变更说明" required error={fieldErrors.description}>
            <textarea
              {...fieldA11y('release-description', { required: true, error: fieldErrors.description })}
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="release-start" label="计划开始日期" required error={fieldErrors.plannedStart}>
              <input
                {...fieldA11y('release-start', { required: true, error: fieldErrors.plannedStart })}
                type="date"
                value={form.plannedStart}
                onChange={(event) => setForm((f) => ({ ...f, plannedStart: event.target.value }))}
              />
            </Field>
            <Field id="release-end" label="计划结束日期" required error={fieldErrors.plannedEnd}>
              <input
                {...fieldA11y('release-end', { required: true, error: fieldErrors.plannedEnd })}
                type="date"
                value={form.plannedEnd}
                onChange={(event) => setForm((f) => ({ ...f, plannedEnd: event.target.value }))}
              />
            </Field>
          </div>
          <Field id="release-approver" label="审批人" required error={fieldErrors.assignedApproverId} hint="申请人与审批人不得为同一人">
            <select
              {...fieldA11y('release-approver', { required: true, error: fieldErrors.assignedApproverId, hint: '申请人与审批人不得为同一人' })}
              value={form.assignedApproverId}
              onChange={(event) => setForm((f) => ({ ...f, assignedApproverId: event.target.value }))}
            >
              <option value="">请选择审批人</option>
              {approverCandidates.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name}（{member.roleNames.join('、')}）
                </option>
              ))}
            </select>
          </Field>
          {approverCandidates.length === 0 && (
            <p className="inline-reason">当前项目成员中没有可与申请人分离的审批人候选，请先调整项目成员。</p>
          )}
          <Field id="release-rollback" label="回滚方案" required error={fieldErrors.rollbackPlan}>
            <textarea
              {...fieldA11y('release-rollback', { required: true, error: fieldErrors.rollbackPlan })}
              rows={3}
              maxLength={1000}
              value={form.rollbackPlan}
              onChange={(event) => setForm((f) => ({ ...f, rollbackPlan: event.target.value }))}
            />
          </Field>
          <Field id="release-contingency" label="应急方案" error={fieldErrors.contingencyPlan}>
            <textarea
              {...fieldA11y('release-contingency', { error: fieldErrors.contingencyPlan })}
              rows={2}
              maxLength={1000}
              value={form.contingencyPlan}
              onChange={(event) => setForm((f) => ({ ...f, contingencyPlan: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="release-requirements" label="关联需求" error={fieldErrors.relatedRequirementIds} hint="可选；按住 Ctrl/Cmd 多选">
              <select
                {...fieldA11y('release-requirements', { error: fieldErrors.relatedRequirementIds, hint: '可选；按住 Ctrl/Cmd 多选' })}
                multiple
                size={4}
                value={form.relatedRequirementIds}
                onChange={(event) =>
                  setForm((f) => ({
                    ...f,
                    relatedRequirementIds: Array.from(event.target.selectedOptions).map((option) => option.value),
                  }))
                }
              >
                {(requirementsResource.data?.items ?? []).map((req) => (
                  <option key={req.id} value={req.id}>
                    {req.id} {req.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="release-tasks" label="关联任务" error={fieldErrors.relatedTaskIds} hint="可选；按住 Ctrl/Cmd 多选">
              <select
                {...fieldA11y('release-tasks', { error: fieldErrors.relatedTaskIds, hint: '可选；按住 Ctrl/Cmd 多选' })}
                multiple
                size={4}
                value={form.relatedTaskIds}
                onChange={(event) =>
                  setForm((f) => ({
                    ...f,
                    relatedTaskIds: Array.from(event.target.selectedOptions).map((option) => option.value),
                  }))
                }
              >
                {(tasksResource.data?.items ?? []).map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.id} {task.title}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="inline-reason">
            保存将写入审计记录；提交审批前还需在详情页确认摘要。审批人必须具备审批处理权限且不能与申请人相同。
          </p>
        </form>
      </FormDrawer>
      <ConfirmDialog
        open={confirmDiscard}
        title="放弃未保存的修改？"
        danger
        confirmLabel="放弃修改并关闭"
        cancelLabel="继续编辑"
        auditNote={null}
        onConfirm={() => {
          setConfirmDiscard(false);
          setForm(baseline);
          onClose();
        }}
        onCancel={() => setConfirmDiscard(false)}
      >
        <p>投产/变更表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}
