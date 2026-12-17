import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import type { Plan } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import { ErrorSummary, Field, fieldA11y } from '../../components/ui';

interface PlanFormState {
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  ownerId: string;
  requirementIds: string[];
}

export function PlanForm({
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
  initial?: Plan | null;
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

  const initialValues: PlanFormState = initial
    ? {
        name: initial.name,
        goal: initial.goal,
        startDate: initial.startDate,
        endDate: initial.endDate,
        ownerId: initial.ownerId,
        requirementIds: [...initial.requirementIds],
      }
    : { name: '', goal: '', startDate: '', endDate: '', ownerId: ctx?.userId ?? '', requirementIds: [] };

  const [form, setForm] = useState(initialValues);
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
      name: form.name.trim(),
      goal: form.goal.trim(),
      startDate: form.startDate,
      endDate: form.endDate,
      ownerId: form.ownerId,
      requirementIds: form.requirementIds,
    };
    try {
      const result =
        mode === 'create'
          ? await dataSource.plans.create(ctx!, { ...payload, projectId })
          : await dataSource.plans.update(ctx!, initial!.id, payload);
      setBaseline(form);
      invalidateAll();
      pushToast(mode === 'create' ? `计划 ${result.id} 已创建，操作已写入审计记录` : '计划已保存，操作已写入审计记录');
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
      <UnsavedChangesGuard dirty={visible && dirty} description="计划表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={mode === 'create' ? '新建计划/迭代' : '编辑计划/迭代'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="plan-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="plan-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="plan-name" label="计划名称" required error={fieldErrors.name}>
            <input
              {...fieldA11y('plan-name', { required: true, error: fieldErrors.name })}
              type="text"
              value={form.name}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))}
            />
          </Field>
          <Field id="plan-goal" label="计划目标" required error={fieldErrors.goal}>
            <textarea
              {...fieldA11y('plan-goal', { required: true, error: fieldErrors.goal })}
              rows={3}
              maxLength={1000}
              value={form.goal}
              onChange={(event) => setForm((f) => ({ ...f, goal: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="plan-start" label="开始日期" required error={fieldErrors.startDate}>
              <input
                {...fieldA11y('plan-start', { required: true, error: fieldErrors.startDate })}
                type="date"
                value={form.startDate}
                onChange={(event) => setForm((f) => ({ ...f, startDate: event.target.value }))}
              />
            </Field>
            <Field id="plan-end" label="结束日期" required error={fieldErrors.endDate}>
              <input
                {...fieldA11y('plan-end', { required: true, error: fieldErrors.endDate })}
                type="date"
                value={form.endDate}
                onChange={(event) => setForm((f) => ({ ...f, endDate: event.target.value }))}
              />
            </Field>
          </div>
          <Field id="plan-owner" label="计划负责人" required error={fieldErrors.ownerId}>
            <select
              {...fieldA11y('plan-owner', { required: true, error: fieldErrors.ownerId })}
              value={form.ownerId}
              onChange={(event) => setForm((f) => ({ ...f, ownerId: event.target.value }))}
            >
              <option value="">请选择负责人</option>
              {(membersResource.data ?? []).map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="plan-requirements"
            label="关联需求"
            error={fieldErrors.requirementIds}
            hint="可选；按住 Ctrl/Cmd 可多选，仅列出当前项目需求"
          >
            <select
              {...fieldA11y('plan-requirements', {
                error: fieldErrors.requirementIds,
                hint: '可选；按住 Ctrl/Cmd 可多选，仅列出当前项目需求',
              })}
              multiple
              size={5}
              value={form.requirementIds}
              onChange={(event) =>
                setForm((f) => ({
                  ...f,
                  requirementIds: Array.from(event.target.selectedOptions).map((option) => option.value),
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
          <p className="inline-reason">保存计划将写入审计记录；结束日期不能早于开始日期。</p>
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
        <p>计划表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}
