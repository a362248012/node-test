import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import type { AdminProjectUpdateInput, ProjectSummary } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  PROJECT_STATUS_LABELS,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import type { ProjectStatus } from '../../domain/types';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useToast } from '../../components/ToastProvider';
import {
  DataTable,
  EmptyState,
  ErrorSummary,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const STATUS_OPTIONS: ProjectStatus[] = ['planning', 'in_progress', 'paused', 'completed'];

function AdminProjectForm({
  open,
  project,
  onClose,
}: {
  open: boolean;
  project: ProjectSummary | null;
  onClose: () => void;
}) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const buildInitial = (): AdminProjectUpdateInput => ({
    name: project?.name ?? '',
    description: project?.description ?? '',
    status: project?.status ?? 'planning',
    startDate: project?.startDate ?? '',
    endDate: project?.endDate ?? '',
  });
  const [form, setForm] = useState<AdminProjectUpdateInput>(buildInitial);
  const [baseline, setBaseline] = useState<AdminProjectUpdateInput>(buildInitial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);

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
  }, [open, project?.id]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const visible = open && !confirmDiscard;

  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!project) return;
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    try {
      await dataSource.admin.updateAdminProject(ctx!, project.id, {
        ...form,
        name: form.name.trim(),
        description: form.description.trim(),
      });
      setBaseline(form);
      invalidateAll();
      pushToast('项目基础配置已保存，操作已写入审计记录');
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
      <UnsavedChangesGuard dirty={visible && dirty} description="项目基础配置表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={project ? `编辑项目基础配置：${project.name}` : '项目基础配置'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="admin-project-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="admin-project-form" onSubmit={handleSubmit} noValidate>
          <p className="inline-reason">
            仅维护项目基础配置摘要。系统管理员不具备业务项目访问权，不能查看或操作项目内业务数据。
          </p>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="admin-project-name" label="项目名称" required error={fieldErrors.name}>
            <input
              {...fieldA11y('admin-project-name', { required: true, error: fieldErrors.name })}
              type="text"
              value={form.name}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))}
            />
          </Field>
          <Field id="admin-project-description" label="项目说明" required error={fieldErrors.description}>
            <textarea
              {...fieldA11y('admin-project-description', { required: true, error: fieldErrors.description })}
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
            />
          </Field>
          <div className="form-row">
            <Field id="admin-project-status" label="项目状态" required error={fieldErrors.status}>
              <select
                {...fieldA11y('admin-project-status', { required: true, error: fieldErrors.status })}
                value={form.status}
                onChange={(event) => setForm((f) => ({ ...f, status: event.target.value as ProjectStatus }))}
              >
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {labelOf(PROJECT_STATUS_LABELS, status)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="admin-project-start" label="开始日期" required error={fieldErrors.startDate}>
              <input
                {...fieldA11y('admin-project-start', { required: true, error: fieldErrors.startDate })}
                type="date"
                value={form.startDate}
                onChange={(event) => setForm((f) => ({ ...f, startDate: event.target.value }))}
              />
            </Field>
            <Field id="admin-project-end" label="结束日期" required error={fieldErrors.endDate}>
              <input
                {...fieldA11y('admin-project-end', { required: true, error: fieldErrors.endDate })}
                type="date"
                value={form.endDate}
                onChange={(event) => setForm((f) => ({ ...f, endDate: event.target.value }))}
              />
            </Field>
          </div>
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
        <p>项目基础配置表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}

export default function AdminProjectsPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const resource = useResource(() => dataSource.admin.adminProjects(ctx!), []);
  const [editing, setEditing] = useState<ProjectSummary | null>(null);

  return (
    <div className="page">
      <PageHeader
        title="项目基础配置"
        description="系统管理员查看和维护项目基础信息（名称、说明、状态、周期）。不进入业务项目空间，不展示业务数据、审计证据或安全策略。"
      />

      {resource.loading && !resource.data && <LoadingState label="正在加载项目基础配置…" />}
      {resource.error && !resource.data && (
        <ErrorState title="项目基础配置加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          {resource.data.length === 0 ? (
            <EmptyState title="暂无项目" description="当前尚未配置任何项目。" />
          ) : (
            <DataTable
              caption="项目基础配置列表"
              rows={resource.data}
              getRowKey={(row) => row.id}
              minWidth={860}
              columns={[
                {
                  key: 'name',
                  header: '项目',
                  render: (row) => (
                    <div className="cell-stack">
                      <span className="cell-title">{row.name}</span>
                      <span className="cell-meta">{row.code}</span>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: '状态',
                  render: (row) => (
                    <StatusBadge label={labelOf(PROJECT_STATUS_LABELS, row.status)} tone={projectStatusTone(row.status)} />
                  ),
                },
                { key: 'period', header: '计划周期', render: (row) => `${row.startDate} ~ ${row.endDate}` },
                { key: 'sets', header: '项目集', render: (row) => row.setNames.join('、') || '—' },
                { key: 'members', header: '成员数', render: (row) => row.memberCount },
                {
                  key: 'actions',
                  header: '操作',
                  render: (row) => (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing(row)}>
                      编辑基础配置
                    </button>
                  ),
                },
              ]}
            />
          )}
          <p className="inline-reason">保存将写入审计记录；业务数据与审批须在项目空间内由对应业务角色操作。</p>
        </>
      )}

      <AdminProjectForm open={editing !== null} project={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
