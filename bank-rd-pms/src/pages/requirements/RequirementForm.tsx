import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import { PRIORITY_LABELS, labelOf } from '../../domain/format';
import type { Priority, Requirement } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import { ErrorSummary, Field, fieldA11y } from '../../components/ui';

interface RequirementFormState {
  title: string;
  description: string;
  acceptanceCriteria: string;
  priority: Priority;
  ownerId: string;
  planId: string;
}

const EMPTY: RequirementFormState = {
  title: '',
  description: '',
  acceptanceCriteria: '',
  priority: 'P2',
  ownerId: '',
  planId: '',
};

export function RequirementForm({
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
  initial?: Requirement | null;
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

  const initialValues: RequirementFormState = initial
    ? {
        title: initial.title,
        description: initial.description,
        acceptanceCriteria: initial.acceptanceCriteria,
        priority: initial.priority,
        ownerId: initial.ownerId,
        planId: initial.planId ?? '',
      }
    : { ...EMPTY, ownerId: ctx?.userId ?? '' };

  const [form, setForm] = useState<RequirementFormState>(initialValues);
  const [baseline, setBaseline] = useState<RequirementFormState>(initialValues);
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
  const drawerVisible = open && !confirmDiscard;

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
      acceptanceCriteria: form.acceptanceCriteria.trim(),
      priority: form.priority,
      ownerId: form.ownerId,
      ...(form.planId ? { planId: form.planId } : {}),
    };
    try {
      const result =
        mode === 'create'
          ? await dataSource.requirements.create(ctx!, { ...payload, projectId })
          : await dataSource.requirements.update(ctx!, initial!.id, payload);
      const next: RequirementFormState = {
        ...form,
        title: payload.title,
        description: payload.description,
        acceptanceCriteria: payload.acceptanceCriteria,
      };
      setBaseline(next);
      setForm(next);
      invalidateAll();
      pushToast(mode === 'create' ? `需求 ${result.id} 已创建，操作已写入审计记录` : '需求已保存，操作已写入审计记录');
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

  const members = membersResource.data ?? [];
  const plans = plansResource.data?.items ?? [];

  return (
    <>
      <UnsavedChangesGuard dirty={drawerVisible && dirty} description="需求表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={drawerVisible}
        title={mode === 'create' ? '新建需求' : '编辑需求'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="requirement-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="requirement-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="req-title" label="需求标题" required error={fieldErrors.title}>
            <input
              {...fieldA11y('req-title', { required: true, error: fieldErrors.title })}
              type="text"
              value={form.title}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, title: event.target.value }))}
            />
          </Field>
          <Field id="req-description" label="需求描述" required error={fieldErrors.description}>
            <textarea
              {...fieldA11y('req-description', { required: true, error: fieldErrors.description })}
              rows={4}
              maxLength={2000}
              value={form.description}
              onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
            />
          </Field>
          <Field id="req-acceptance" label="验收口径" required error={fieldErrors.acceptanceCriteria}>
            <textarea
              {...fieldA11y('req-acceptance', { required: true, error: fieldErrors.acceptanceCriteria })}
              rows={4}
              maxLength={2000}
              value={form.acceptanceCriteria}
              onChange={(event) => setForm((f) => ({ ...f, acceptanceCriteria: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="req-priority" label="优先级" required error={fieldErrors.priority}>
              <select
                {...fieldA11y('req-priority', { required: true, error: fieldErrors.priority })}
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
            <Field id="req-owner" label="需求负责人" required error={fieldErrors.ownerId}>
              <select
                {...fieldA11y('req-owner', { required: true, error: fieldErrors.ownerId })}
                value={form.ownerId}
                onChange={(event) => setForm((f) => ({ ...f, ownerId: event.target.value }))}
              >
                <option value="">请选择负责人</option>
                {members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field id="req-plan" label="关联计划/迭代" error={fieldErrors.planId} hint="可选；仅列出当前项目的计划/迭代">
            <select
              {...fieldA11y('req-plan', { error: fieldErrors.planId, hint: '可选；仅列出当前项目的计划/迭代' })}
              value={form.planId}
              onChange={(event) => setForm((f) => ({ ...f, planId: event.target.value }))}
            >
              <option value="">不关联计划</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.id} {plan.name}
                </option>
              ))}
            </select>
          </Field>
          <p className="inline-reason">保存需求将写入审计记录；服务层会再次校验权限、字段与关联对象所属项目。</p>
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
        <p>需求表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}
