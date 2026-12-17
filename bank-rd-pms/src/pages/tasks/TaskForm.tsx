import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import { PRIORITY_LABELS, labelOf } from '../../domain/format';
import type { Priority, Task } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import { ErrorSummary, Field, fieldA11y } from '../../components/ui';

interface TaskFormState {
  title: string;
  description: string;
  assigneeId: string;
  priority: Priority;
  dueDate: string;
  planId: string;
  requirementId: string;
}

export function TaskForm({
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
  initial?: Task | null;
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
  const plansResource = useResource(
    () => (open ? dataSource.plans.list(ctx!, { projectId, page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [projectId, open],
  );
  const requirementsResource = useResource(
    () => (open ? dataSource.requirements.list(ctx!, { projectId, page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [projectId, open],
  );

  const initialValues: TaskFormState = initial
    ? {
        title: initial.title,
        description: initial.description,
        assigneeId: initial.assigneeId ?? '',
        priority: initial.priority,
        dueDate: initial.dueDate ?? '',
        planId: initial.planId ?? '',
        requirementId: initial.requirementId ?? '',
      }
    : {
        title: '',
        description: '',
        assigneeId: '',
        priority: 'P2',
        dueDate: '',
        planId: '',
        requirementId: '',
      };

  const [form, setForm] = useState<TaskFormState>(initialValues);
  const [baseline, setBaseline] = useState(initialValues);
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
      priority: form.priority,
      ...(form.assigneeId ? { assigneeId: form.assigneeId } : {}),
      ...(form.dueDate ? { dueDate: form.dueDate } : {}),
      ...(form.planId ? { planId: form.planId } : {}),
      ...(form.requirementId ? { requirementId: form.requirementId } : {}),
    };
    try {
      const result =
        mode === 'create'
          ? await dataSource.tasks.create(ctx!, { ...payload, projectId })
          : await dataSource.tasks.update(ctx!, initial!.id, payload);
      setBaseline(form);
      invalidateAll();
      pushToast(mode === 'create' ? `任务 ${result.id} 已创建，操作已写入审计记录` : '任务已保存，操作已写入审计记录');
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
      <UnsavedChangesGuard dirty={visible && dirty} description="任务表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={mode === 'create' ? '新建任务' : '编辑任务'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="task-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="task-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="task-title" label="任务标题" required error={fieldErrors.title}>
            <input
              {...fieldA11y('task-title', { required: true, error: fieldErrors.title })}
              type="text"
              value={form.title}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, title: event.target.value }))}
            />
          </Field>
          <Field id="task-description" label="任务说明" required error={fieldErrors.description}>
            <textarea
              {...fieldA11y('task-description', { required: true, error: fieldErrors.description })}
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="task-assignee" label="负责人" error={fieldErrors.assigneeId}>
              <select
                {...fieldA11y('task-assignee', { error: fieldErrors.assigneeId })}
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
            <Field id="task-priority" label="优先级" required error={fieldErrors.priority}>
              <select
                {...fieldA11y('task-priority', { required: true, error: fieldErrors.priority })}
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
            <Field id="task-due" label="截止日期" error={fieldErrors.dueDate}>
              <input
                {...fieldA11y('task-due', { error: fieldErrors.dueDate })}
                type="date"
                value={form.dueDate}
                onChange={(event) => setForm((f) => ({ ...f, dueDate: event.target.value }))}
              />
            </Field>
            <Field id="task-plan" label="关联计划/迭代" error={fieldErrors.planId}>
              <select
                {...fieldA11y('task-plan', { error: fieldErrors.planId })}
                value={form.planId}
                onChange={(event) => setForm((f) => ({ ...f, planId: event.target.value }))}
              >
                <option value="">不关联计划</option>
                {(plansResource.data?.items ?? []).map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.id} {plan.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field id="task-requirement" label="关联需求" error={fieldErrors.requirementId}>
            <select
              {...fieldA11y('task-requirement', { error: fieldErrors.requirementId })}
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
          <p className="inline-reason">保存任务将写入审计记录；负责人必须是项目成员；已完成/已关闭任务需先重新打开才能编辑。</p>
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
        <p>任务表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}
