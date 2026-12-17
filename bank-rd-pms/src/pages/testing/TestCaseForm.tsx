import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import { PRIORITY_LABELS, labelOf } from '../../domain/format';
import type { Priority, TestCase, TestStep } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import { ErrorSummary, Field, fieldA11y } from '../../components/ui';

interface TestCaseFormState {
  title: string;
  precondition: string;
  priority: Priority;
  requirementId: string;
  ownerId: string;
  status: 'active' | 'archived';
  steps: TestStep[];
}

export function TestCaseForm({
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
  initial?: TestCase | null;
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

  const buildInitial = (): TestCaseFormState =>
    initial
      ? {
          title: initial.title,
          precondition: initial.precondition,
          priority: initial.priority,
          requirementId: initial.requirementId ?? '',
          ownerId: initial.ownerId,
          status: initial.status,
          steps: initial.steps.length > 0 ? initial.steps.map((s) => ({ ...s })) : [{ step: '', expected: '' }],
        }
      : {
          title: '',
          precondition: '',
          priority: 'P2',
          requirementId: '',
          ownerId: ctx?.userId ?? '',
          status: 'active',
          steps: [{ step: '', expected: '' }],
        };

  const [form, setForm] = useState<TestCaseFormState>(buildInitial);
  const [baseline, setBaseline] = useState<TestCaseFormState>(buildInitial);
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
  }, [open, initial?.id]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const visible = open && !confirmDiscard;

  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const updateStep = (index: number, key: keyof TestStep, value: string) => {
    setForm((f) => ({
      ...f,
      steps: f.steps.map((step, i) => (i === index ? { ...step, [key]: value } : step)),
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    const payload = {
      title: form.title.trim(),
      precondition: form.precondition.trim(),
      steps: form.steps.map((step) => ({ step: step.step.trim(), expected: step.expected.trim() })),
      priority: form.priority,
      ...(form.requirementId ? { requirementId: form.requirementId } : {}),
      ownerId: form.ownerId,
      status: form.status,
    };
    try {
      const result =
        mode === 'create'
          ? await dataSource.testing.createCase(ctx!, { ...payload, projectId })
          : await dataSource.testing.updateCase(ctx!, initial!.id, payload);
      setBaseline(form);
      invalidateAll();
      pushToast(mode === 'create' ? `测试用例 ${result.id} 已创建，操作已写入审计记录` : '测试用例已保存，操作已写入审计记录');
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
      <UnsavedChangesGuard dirty={visible && dirty} description="测试用例表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={mode === 'create' ? '新建测试用例' : '编辑测试用例'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="testcase-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="testcase-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="tc-title" label="用例标题" required error={fieldErrors.title}>
            <input
              {...fieldA11y('tc-title', { required: true, error: fieldErrors.title })}
              type="text"
              value={form.title}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, title: event.target.value }))}
            />
          </Field>
          <Field id="tc-precondition" label="前置条件" error={fieldErrors.precondition}>
            <textarea
              {...fieldA11y('tc-precondition', { error: fieldErrors.precondition })}
              rows={2}
              maxLength={1000}
              value={form.precondition}
              onChange={(event) => setForm((f) => ({ ...f, precondition: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="tc-priority" label="优先级" required error={fieldErrors.priority}>
              <select
                {...fieldA11y('tc-priority', { required: true, error: fieldErrors.priority })}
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
            <Field id="tc-owner" label="用例负责人" required error={fieldErrors.ownerId}>
              <select
                {...fieldA11y('tc-owner', { required: true, error: fieldErrors.ownerId })}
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
          </div>
          <div className="form-row">
            <Field id="tc-requirement" label="关联需求" error={fieldErrors.requirementId}>
              <select
                {...fieldA11y('tc-requirement', { error: fieldErrors.requirementId })}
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
            <Field id="tc-status" label="用例状态" error={fieldErrors.status}>
              <select
                {...fieldA11y('tc-status', { error: fieldErrors.status })}
                value={form.status}
                onChange={(event) => setForm((f) => ({ ...f, status: event.target.value as 'active' | 'archived' }))}
              >
                <option value="active">启用</option>
                <option value="archived">已归档（不可新执行）</option>
              </select>
            </Field>
          </div>

          <div className="field">
            <span className="field__label" id="tc-steps-label">
              测试步骤与预期结果
            </span>
            {fieldErrors.steps && (
              <p className="field__error" role="alert">
                {fieldErrors.steps}
              </p>
            )}
            <ol className="step-editor">
              {form.steps.map((step, index) => (
                <li key={index} className="step-editor__row">
                  <span className="step-editor__index">第 {index + 1} 步</span>
                  <div className="step-editor__inputs">
                    <div className="field">
                      <label htmlFor={`tc-step-${index}`} className="field__label">
                        操作步骤
                      </label>
                      <input
                        id={`tc-step-${index}`}
                        type="text"
                        value={step.step}
                        aria-invalid={fieldErrors[`steps.${index}.step`] ? true : undefined}
                        aria-describedby={fieldErrors[`steps.${index}.step`] ? `tc-step-${index}-error` : undefined}
                        onChange={(event) => updateStep(index, 'step', event.target.value)}
                      />
                      {fieldErrors[`steps.${index}.step`] && (
                        <p id={`tc-step-${index}-error`} className="field__error" role="alert">
                          {fieldErrors[`steps.${index}.step`]}
                        </p>
                      )}
                    </div>
                    <div className="field">
                      <label htmlFor={`tc-expected-${index}`} className="field__label">
                        预期结果
                      </label>
                      <input
                        id={`tc-expected-${index}`}
                        type="text"
                        value={step.expected}
                        aria-invalid={fieldErrors[`steps.${index}.expected`] ? true : undefined}
                        aria-describedby={fieldErrors[`steps.${index}.expected`] ? `tc-expected-${index}-error` : undefined}
                        onChange={(event) => updateStep(index, 'expected', event.target.value)}
                      />
                      {fieldErrors[`steps.${index}.expected`] && (
                        <p id={`tc-expected-${index}-error`} className="field__error" role="alert">
                          {fieldErrors[`steps.${index}.expected`]}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={form.steps.length <= 1}
                    onClick={() => setForm((f) => ({ ...f, steps: f.steps.filter((_, i) => i !== index) }))}
                  >
                    删除此步
                  </button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setForm((f) => ({ ...f, steps: [...f.steps, { step: '', expected: '' }] }))}
            >
              添加步骤
            </button>
          </div>
          <p className="inline-reason">保存测试用例将写入审计记录；至少填写一个步骤及其预期结果。</p>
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
        <p>测试用例表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}
