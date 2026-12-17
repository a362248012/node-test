import { useEffect, useState, type FormEvent } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import type { OrgInput } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import type { Organization } from '../../domain/types';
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
  PermissionButton,
  fieldA11y,
} from '../../components/ui';

function OrgForm({
  open,
  editing,
  orgs,
  onClose,
}: {
  open: boolean;
  editing: Organization | null;
  orgs: Organization[];
  onClose: () => void;
}) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const buildInitial = (): OrgInput => ({ name: editing?.name ?? '', parentId: editing?.parentId ?? '' });
  const [form, setForm] = useState<OrgInput>(buildInitial);
  const [baseline, setBaseline] = useState<OrgInput>(buildInitial);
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
  }, [open, editing?.id]);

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
    const payload: OrgInput = {
      name: form.name.trim(),
      ...(form.parentId ? { parentId: form.parentId } : {}),
    };
    try {
      if (editing) {
        await dataSource.admin.updateOrg(ctx!, editing.id, payload);
        pushToast('组织信息已保存，操作已写入审计记录');
      } else {
        await dataSource.admin.createOrg(ctx!, payload);
        pushToast('组织已创建，操作已写入审计记录');
      }
      setBaseline(form);
      invalidateAll();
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
      <UnsavedChangesGuard dirty={visible && dirty} description="组织表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={editing ? `编辑组织：${editing.name}` : '新建组织'}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="org-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="org-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="org-name" label="组织名称" required error={fieldErrors.name}>
            <input
              {...fieldA11y('org-name', { required: true, error: fieldErrors.name })}
              type="text"
              value={form.name}
              maxLength={100}
              onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))}
            />
          </Field>
          <Field id="org-parent" label="上级组织" error={fieldErrors.parentId}>
            <select
              {...fieldA11y('org-parent', { error: fieldErrors.parentId })}
              value={form.parentId ?? ''}
              onChange={(event) => setForm((f) => ({ ...f, parentId: event.target.value }))}
            >
              <option value="">无上级组织</option>
              {orgs
                .filter((org) => org.id !== editing?.id)
                .map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
            </select>
          </Field>
          <p className="inline-reason">保存组织将写入审计记录；仅系统管理员可维护组织。</p>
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
        <p>组织表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}

export default function OrgsPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const resource = useResource(() => dataSource.admin.orgs(ctx!), []);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Organization | null>(null);

  const orgs = resource.data ?? [];
  const nameById = new Map(orgs.map((org) => [org.id, org.name]));

  return (
    <div className="page">
      <PageHeader
        title="组织管理"
        description="系统管理员维护总行科技部及下属研发、测试、运维中心等组织信息。"
        actions={
          <PermissionButton
            allowed={true}
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建组织
          </PermissionButton>
        }
      />

      {resource.loading && !resource.data && <LoadingState label="正在加载组织…" />}
      {resource.error && !resource.data && (
        <ErrorState title="组织加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          {orgs.length === 0 ? (
            <EmptyState title="暂无组织" description="当前尚未配置任何组织。" />
          ) : (
            <DataTable
              caption="组织列表"
              rows={orgs}
              getRowKey={(row) => row.id}
              minWidth={640}
              columns={[
                { key: 'id', header: '组织编号', render: (row) => row.id },
                { key: 'name', header: '组织名称', render: (row) => <span className="cell-title">{row.name}</span> },
                {
                  key: 'parent',
                  header: '上级组织',
                  render: (row) => (row.parentId ? nameById.get(row.parentId) ?? row.parentId : '—'),
                },
                {
                  key: 'actions',
                  header: '操作',
                  render: (row) => (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing(row)}>
                      编辑
                    </button>
                  ),
                },
              ]}
            />
          )}
          <p className="inline-reason">组织调整将写入审计记录；系统管理员不能查看安全策略或审计证据。</p>
        </>
      )}

      <OrgForm open={createOpen} editing={null} orgs={orgs} onClose={() => setCreateOpen(false)} />
      <OrgForm open={editing !== null} editing={editing} orgs={orgs} onClose={() => setEditing(null)} />
    </div>
  );
}
