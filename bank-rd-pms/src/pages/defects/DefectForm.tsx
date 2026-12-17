import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  DEFECT_SEVERITY_LABELS,
  PRIORITY_LABELS,
  labelOf,
} from '../../domain/format';
import type { Defect, DefectSeverity, Priority } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import { ErrorSummary, Field, fieldA11y } from '../../components/ui';

interface DefectFormState {
  title: string;
  description: string;
  reproductionSteps: string;
  severity: DefectSeverity;
  priority: Priority;
  assigneeId: string;
  dueDate: string;
  requirementId: string;
  taskId: string;
  testExecutionId: string;
}

export function DefectForm({
  open,
  mode,
  projectId,
  initial,
  prefill,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  projectId: string;
  initial?: Defect | null;
  prefill?: { testExecutionId?: string; requirementId?: string; taskId?: string; title?: string };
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

  const buildInitial = (): DefectFormState => {
    if (initial) {
      return {
        title: initial.title,
        description: initial.description,
        reproductionSteps: initial.reproductionSteps,
        severity: initial.severity,
        priority: initial.priority,
        assigneeId: initial.assigneeId ?? '',
        dueDate: initial.dueDate ?? '',
        requirementId: initial.requirementId ?? '',
        taskId: initial.taskId ?? '',
        testExecutionId: initial.testExecutionId ?? '',
      };
    }
    return {
      title: prefill?.title ?? '',
      description: '',
      reproductionSteps: '',
      severity: 'normal',
      priority: 'P2',
      assigneeId: '',
      dueDate: '',
      requirementId: prefill?.requirementId ?? '',
      taskId: prefill?.taskId ?? '',
      testExecutionId: prefill?.testExecutionId ?? '',
    };
  };

  const [form, setForm] = useState<DefectFormState>(buildInitial);
  const [baseline, setBaseline] = useState<DefectFormState>(buildInitial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (open) {
      const next = buildInitial();
      setForm(next);
      setBaseline(next);
      setFieldErrors({});
      setFormError(null);
      setConfirmDiscard(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial?.id, prefill?.testExecutionId]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const visible = open && !confirmDiscard;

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
      title: form.title.trim(),
      description: form.description.trim(),
      reproductionSteps: form.reproductionSteps.trim(),
      severity: form.severity,
      priority: form.priority,
      ...(form.assigneeId ? { assigneeId: form.assigneeId } : {}),
      ...(form.dueDate ? { dueDate: form.dueDate } : {}),
      ...(form.requirementId ? { requirementId: form.requirementId } : {}),
      ...(form.taskId ? { taskId: form.taskId } : {}),
      ...(mode === 'create' && form.testExecutionId ? { testExecutionId: form.testExecutionId } : {}),
    };
    try {
      const result =
        mode === 'create'
          ? await dataSource.defects.create(ctx!, { ...payload, projectId })
          : await dataSource.defects.update(ctx!, initial!.id, payload);
      const next = {
        ...form,
        title: payload.title,
        description: payload.description,
        reproductionSteps: payload.reproductionSteps,
      };
      setForm(next);
      setBaseline(next);
      invalidateAll();
      pushToast(mode === 'create' ? `缺陷 ${result.id} 已创建，操作已写入审计记录` : '缺陷已保存，操作已写入审计记录');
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
      <UnsavedChangesGuard dirty={visible && dirty} description="缺陷表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={mode === 'create' ? '新建缺陷' : '编辑缺陷'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="defect-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="defect-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          {form.testExecutionId && (
            <p className="inline-reason">本缺陷将关联测试执行 {form.testExecutionId}；保存后将在测试执行与缺陷详情间双向可见。</p>
          )}
          <Field id="defect-title" label="缺陷标题" required error={fieldErrors.title}>
            <input
              {...fieldA11y('defect-title', { required: true, error: fieldErrors.title })}
              type="text"
              value={form.title}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, title: event.target.value }))}
            />
          </Field>
          <Field id="defect-description" label="缺陷描述" required error={fieldErrors.description}>
            <textarea
              {...fieldA11y('defect-description', { required: true, error: fieldErrors.description })}
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
            />
          </Field>
          <Field id="defect-steps" label="复现步骤" required error={fieldErrors.reproductionSteps}>
            <textarea
              {...fieldA11y('defect-steps', { required: true, error: fieldErrors.reproductionSteps })}
              rows={3}
              maxLength={2000}
              value={form.reproductionSteps}
              onChange={(event) => setForm((f) => ({ ...f, reproductionSteps: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="defect-severity" label="严重程度" required error={fieldErrors.severity}>
              <select
                {...fieldA11y('defect-severity', { required: true, error: fieldErrors.severity })}
                value={form.severity}
                onChange={(event) => setForm((f) => ({ ...f, severity: event.target.value as DefectSeverity }))}
              >
                {(['fatal', 'serious', 'normal', 'minor'] as DefectSeverity[]).map((severity) => (
                  <option key={severity} value={severity}>
                    {labelOf(DEFECT_SEVERITY_LABELS, severity)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="defect-priority" label="优先级" required error={fieldErrors.priority}>
              <select
                {...fieldA11y('defect-priority', { required: true, error: fieldErrors.priority })}
                value={form.priority}
                onChange={(event) => setForm((f) => ({ ...f, priority: event.target.value as Priority }))}
              >
                {(['P0', 'P1', 'P2', 'P3'] as Priority[]).map((priority) => (
                  <option key={priority} value={priority}>
                    {labelOf(PRIORITY_LABELS, priority)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field id="defect-assignee" label="负责人" error={fieldErrors.assigneeId}>
              <select
                {...fieldA11y('defect-assignee', { error: fieldErrors.assigneeId })}
                value={form.assigneeId}
                onChange={(event) => setForm((f) => ({ ...f, assigneeId: event.target.value }))}
              >
                <option value="">暂不指派</option>
                {(membersResource.data ?? []).map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="defect-due" label="截止日期" error={fieldErrors.dueDate}>
              <input
                {...fieldA11y('defect-due', { error: fieldErrors.dueDate })}
                type="date"
                value={form.dueDate}
                onChange={(event) => setForm((f) => ({ ...f, dueDate: event.target.value }))}
              />
            </Field>
          </div>
          <div className="form-row">
            <Field id="defect-requirement" label="关联需求" error={fieldErrors.requirementId}>
              <select
                {...fieldA11y('defect-requirement', { error: fieldErrors.requirementId })}
                value={form.requirementId}
                onChange={(event) => setForm((f) => ({ ...f, requirementId: event.target.value }))}
              >
                <option value="">不关联需求</option>
                {(requirementsResource.data?.items ?? []).map((req) => (
                  <option key={req.id} value={req.id}>
                    {req.id} {req.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="defect-task" label="关联任务" error={fieldErrors.taskId}>
              <select
                {...fieldA11y('defect-task', { error: fieldErrors.taskId })}
                value={form.taskId}
                onChange={(event) => setForm((f) => ({ ...f, taskId: event.target.value }))}
              >
                <option value="">不关联任务</option>
                {(tasksResource.data?.items ?? []).map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.id} {task.title}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="inline-reason">保存缺陷将写入审计记录；严重缺陷（致命/严重）在列表中同时以文字与图标标识。</p>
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
        <p>缺陷表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}
