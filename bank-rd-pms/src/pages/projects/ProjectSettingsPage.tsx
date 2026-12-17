import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_ROLE_LABELS,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import type { ProjectStatus } from '../../domain/types';
import { hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import { useProjectContext } from '../../hooks/useProjectContext';
import { useToast } from '../../components/ToastProvider';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import {
  DescriptionList,
  ErrorSummary,
  Field,
  PageHeader,
  PermissionButton,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const STATUS_OPTIONS: ProjectStatus[] = ['planning', 'in_progress', 'paused', 'completed'];

export default function ProjectSettingsPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const projectCtx = useProjectContext();
  const project = projectCtx?.project;
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const canManage = hasPermission(ctx, 'project:manage');

  const initial = useMemo(
    () => ({
      name: project?.name ?? '',
      description: project?.description ?? '',
      status: (project?.status ?? 'planning') as ProjectStatus,
      startDate: project?.startDate ?? '',
      endDate: project?.endDate ?? '',
    }),
    [project?.name, project?.description, project?.status, project?.startDate, project?.endDate],
  );

  const [form, setForm] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(initial);
    setBaseline(initial);
  }, [initial]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);

  if (!project) {
    return <p>项目信息加载中…</p>;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    try {
      await dataSource.projects.update(ctx!, projectId, form);
      const next = {
        ...form,
        name: form.name.trim(),
        description: form.description.trim(),
      };
      setForm(next);
      setBaseline(next);
      invalidateAll();
      pushToast('项目信息已保存，操作已写入审计记录');
    } catch (error) {
      const apiError = toApiError(error);
      setFieldErrors(apiError.fieldErrors ?? {});
      setFormError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setForm(baseline);
    setFieldErrors({});
    setFormError(null);
  };

  return (
    <div className="page">
      <PageHeader
        title="项目设置"
        description="查看项目基本信息；拥有项目管理权限的身份可编辑项目名称、说明、状态与计划周期。"
      />
      <UnsavedChangesGuard dirty={canManage && dirty} />

      <div className="info-grid">
        <section className="info-card">
          <h2>基本信息</h2>
          <DescriptionList
            items={[
              { label: '项目编号', value: project.code },
              {
                label: '当前状态',
                value: (
                  <StatusBadge
                    label={labelOf(PROJECT_STATUS_LABELS, project.status)}
                    tone={projectStatusTone(project.status)}
                  />
                ),
              },
              { label: '我的项目角色', value: project.myProjectRole ? labelOf(PROJECT_ROLE_LABELS, project.myProjectRole) : '项目集授权只读' },
              { label: '所属项目集', value: project.setNames.join('、') || '—' },
              { label: '成员数', value: `${project.memberCount} 人` },
              { label: '说明', value: project.description },
            ]}
          />
        </section>

        <section className="info-card">
          <h2>编辑项目信息</h2>
          {!canManage && (
            <p className="inline-reason" id="settings-readonly-reason">
              当前身份没有项目管理权限，表单为只读状态。如需调整，请使用具备项目管理权限的演示身份。
            </p>
          )}
          <form onSubmit={handleSubmit} noValidate aria-describedby={!canManage ? 'settings-readonly-reason' : undefined}>
            <ErrorSummary errors={fieldErrors} />
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <Field id="settings-name" label="项目名称" required error={fieldErrors.name}>
              <input
                {...fieldA11y('settings-name', { required: true, error: fieldErrors.name })}
                type="text"
                value={form.name}
                maxLength={100}
                disabled={!canManage}
                onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))}
              />
            </Field>
            <Field id="settings-description" label="项目说明" required error={fieldErrors.description}>
              <textarea
                {...fieldA11y('settings-description', { required: true, error: fieldErrors.description })}
                rows={4}
                value={form.description}
                maxLength={2000}
                disabled={!canManage}
                onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
              />
            </Field>
            <div className="form-row">
              <Field id="settings-status" label="项目状态" required error={fieldErrors.status}>
                <select
                  {...fieldA11y('settings-status', { required: true, error: fieldErrors.status })}
                  value={form.status}
                  disabled={!canManage}
                  onChange={(event) => setForm((f) => ({ ...f, status: event.target.value as ProjectStatus }))}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {labelOf(PROJECT_STATUS_LABELS, status)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="form-row">
              <Field id="settings-start" label="开始日期" required error={fieldErrors.startDate}>
                <input
                  {...fieldA11y('settings-start', { required: true, error: fieldErrors.startDate })}
                  type="date"
                  value={form.startDate}
                  disabled={!canManage}
                  onChange={(event) => setForm((f) => ({ ...f, startDate: event.target.value }))}
                />
              </Field>
              <Field id="settings-end" label="结束日期" required error={fieldErrors.endDate}>
                <input
                  {...fieldA11y('settings-end', { required: true, error: fieldErrors.endDate })}
                  type="date"
                  value={form.endDate}
                  disabled={!canManage}
                  onChange={(event) => setForm((f) => ({ ...f, endDate: event.target.value }))}
                />
              </Field>
            </div>
            <div className="button-row">
              <PermissionButton
                type="submit"
                allowed={canManage && dirty}
                reason={!canManage ? '当前身份没有项目管理权限' : '尚未修改任何内容'}
                className="btn btn--primary"
                busy={busy}
              >
                保存修改
              </PermissionButton>
              <button type="button" className="btn btn--secondary" onClick={reset} disabled={!dirty || busy || !canManage}>
                放弃修改
              </button>
            </div>
            <p className="inline-reason">保存项目信息将写入审计记录；服务层会再次校验权限与字段合法性。</p>
          </form>
        </section>
      </div>
    </div>
  );
}
