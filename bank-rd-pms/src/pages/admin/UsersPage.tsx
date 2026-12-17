import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { AdminUserQuery, AdminUserSummary, CreateUserInput, UserUpdateInput } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import { DATA_SCOPE_LABELS, labelOf } from '../../domain/format';
import { ROLE_DEFINITIONS } from '../../domain/roles';
import type { UserStatus } from '../../domain/types';
import { hasPermission } from '../../domain/permissions';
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
  MaskedValue,
  PageHeader,
  Pagination,
  PermissionButton,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const BUSINESS_ROLES = ROLE_DEFINITIONS.filter((role) => role.domain === 'business');

interface UserFormState {
  name: string;
  employeeNo: string;
  phone: string;
  email: string;
  orgId: string;
  status: UserStatus;
  roleCodes: string[];
}

function UserForm({
  open,
  mode,
  initial,
  orgs,
  onClose,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  initial: AdminUserSummary | null;
  orgs: Array<{ id: string; name: string }>;
  onClose: () => void;
}) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const buildInitial = (): UserFormState =>
    initial
      ? {
          name: initial.name,
          employeeNo: '',
          phone: '',
          email: '',
          orgId: initial.orgId,
          status: initial.status,
          roleCodes: initial.roleCodes.filter((code) => BUSINESS_ROLES.some((r) => r.code === code)),
        }
      : {
          name: '',
          employeeNo: '',
          phone: '',
          email: '',
          orgId: orgs[0]?.id ?? '',
          status: 'active',
          roleCodes: ['viewer'],
        };
  const [form, setForm] = useState<UserFormState>(buildInitial);
  const [baseline, setBaseline] = useState<UserFormState>(buildInitial);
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
    try {
      if (mode === 'create') {
        const payload: CreateUserInput = {
          name: form.name.trim(),
          employeeNo: form.employeeNo.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          orgId: form.orgId,
          roleCodes: form.roleCodes,
        };
        const created = await dataSource.admin.createUser(ctx!, payload);
        setBaseline(form);
        invalidateAll();
        pushToast(`用户 ${created.name}（${created.id}）已创建，操作已写入审计记录`);
      } else {
        const payload: UserUpdateInput = {
          name: form.name.trim(),
          orgId: form.orgId,
          status: form.status,
          roleCodes: form.roleCodes,
        };
        await dataSource.admin.updateUser(ctx!, initial!.id, payload);
        setBaseline(form);
        invalidateAll();
        pushToast('用户信息已保存，操作已写入审计记录');
      }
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
      <UnsavedChangesGuard dirty={visible && dirty} description="用户表单有未保存的修改，离开后将丢失。" />
      <FormDrawer
        open={visible}
        title={mode === 'create' ? '新建用户' : `编辑用户：${initial?.name ?? ''}`}
        onClose={requestClose}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={requestClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="admin-user-form" className="btn btn--primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <form id="admin-user-form" onSubmit={handleSubmit} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          {mode === 'edit' && initial && (
            <p className="inline-reason">
              敏感字段（工号、手机号、邮箱）默认脱敏展示，仅在用户列表中经确认与留痕后查看完整值。本表单不修改敏感字段。
            </p>
          )}
          <Field id="user-name" label="姓名" required error={fieldErrors.name}>
            <input
              {...fieldA11y('user-name', { required: true, error: fieldErrors.name })}
              type="text"
              value={form.name}
              maxLength={50}
              onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))}
            />
          </Field>
          {mode === 'create' && (
            <>
              <Field id="user-employee-no" label="工号" required error={fieldErrors.employeeNo}>
                <input
                  {...fieldA11y('user-employee-no', { required: true, error: fieldErrors.employeeNo })}
                  type="text"
                  value={form.employeeNo}
                  placeholder="合成演示工号，如 E200001"
                  onChange={(event) => setForm((f) => ({ ...f, employeeNo: event.target.value }))}
                />
              </Field>
              <Field id="user-phone" label="手机号" required error={fieldErrors.phone}>
                <input
                  {...fieldA11y('user-phone', { required: true, error: fieldErrors.phone })}
                  type="text"
                  value={form.phone}
                  placeholder="合成演示号码"
                  onChange={(event) => setForm((f) => ({ ...f, phone: event.target.value }))}
                />
              </Field>
              <Field id="user-email" label="邮箱" required error={fieldErrors.email}>
                <input
                  {...fieldA11y('user-email', { required: true, error: fieldErrors.email })}
                  type="text"
                  value={form.email}
                  placeholder="合成演示邮箱"
                  onChange={(event) => setForm((f) => ({ ...f, email: event.target.value }))}
                />
              </Field>
            </>
          )}
          <Field id="user-org" label="所属组织" required error={fieldErrors.orgId}>
            <select
              {...fieldA11y('user-org', { required: true, error: fieldErrors.orgId })}
              value={form.orgId}
              onChange={(event) => setForm((f) => ({ ...f, orgId: event.target.value }))}
            >
              <option value="">请选择组织</option>
              {orgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="user-status" label="账号状态" required error={fieldErrors.status}>
            <select
              {...fieldA11y('user-status', { required: true, error: fieldErrors.status })}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value as UserStatus }))}
            >
              <option value="active">启用</option>
              <option value="disabled">停用</option>
            </select>
          </Field>
          <fieldset className="checkbox-fieldset">
            <legend>业务角色（仅可分配业务角色；管理角色由安全管理员管理）</legend>
            {BUSINESS_ROLES.map((role) => (
              <label key={role.code} className="checkbox-label">
                <input
                  type="checkbox"
                  checked={form.roleCodes.includes(role.code)}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      roleCodes: event.target.checked
                        ? [...f.roleCodes, role.code]
                        : f.roleCodes.filter((code) => code !== role.code),
                    }))
                  }
                />
                {role.name}
                {role.code === 'developer' || role.code === 'tester' ? (
                  <span className="inline-reason">（研发与测试角色互斥，受 SOD-08 约束）</span>
                ) : null}
              </label>
            ))}
            {fieldErrors.roleCodes && (
              <p className="field__error" role="alert">
                {fieldErrors.roleCodes}
              </p>
            )}
          </fieldset>
          <p className="inline-reason">
            系统管理员只能分配业务角色，不可创建或修改管理角色账号；不得修改自己的角色/状态；保存将写入审计记录。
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
        <p>用户表单有未保存的修改，关闭后这些修改将丢失。</p>
      </ConfirmDialog>
    </>
  );
}

export default function UsersPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const orgId = searchParams.get('orgId') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ keyword, status, orgId });
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUserSummary | null>(null);

  useEffect(() => {
    setForm({ keyword, status, orgId });
  }, [keyword, status, orgId]);

  const query: AdminUserQuery = {
    ...(keyword ? { keyword } : {}),
    ...(status ? { status: status as UserStatus } : {}),
    ...(orgId ? { orgId } : {}),
    page,
    pageSize,
  };
  const resource = useResource(
    () => dataSource.admin.users(ctx!, query),
    [keyword, status, orgId, page, pageSize],
  );
  const orgsResource = useResource(
    () => (hasPermission(ctx, 'admin:org') ? dataSource.admin.orgs(ctx!) : Promise.resolve([])),
    [],
  );

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: Record<string, string> = { page: '1', pageSize: String(pageSize) };
    if (form.keyword.trim()) next.keyword = form.keyword.trim();
    if (form.status) next.status = form.status;
    if (form.orgId) next.orgId = form.orgId;
    setSearchParams(next);
  };

  const clear = () => {
    setForm({ keyword: '', status: '', orgId: '' });
    setSearchParams({ page: '1', pageSize: String(pageSize) });
  };

  const hasFilters = Boolean(keyword || status || orgId);

  return (
    <div className="page">
      <PageHeader
        title="用户管理"
        description="系统管理员维护用户账号、组织归属、状态与业务角色。不可查看审计证据或安全策略；不可修改管理角色账号、自己的角色/状态，或分配管理角色。敏感联系方式默认脱敏。"
        actions={
          <PermissionButton
            allowed={hasPermission(ctx, 'admin:user')}
            reason="当前身份没有用户管理权限"
            className="btn btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            新建用户
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="用户筛选">
        <div className="filter-grid">
          <Field id="user-filter-keyword" label="关键字">
            <input
              {...fieldA11y('user-filter-keyword')}
              type="search"
              value={form.keyword}
              placeholder="搜索账号、姓名、工号、手机号或邮箱"
              onChange={(event) => setForm((f) => ({ ...f, keyword: event.target.value }))}
            />
          </Field>
          <Field id="user-filter-org" label="组织">
            <select
              {...fieldA11y('user-filter-org')}
              value={form.orgId}
              onChange={(event) => setForm((f) => ({ ...f, orgId: event.target.value }))}
            >
              <option value="">全部组织</option>
              {(orgsResource.data ?? []).map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="user-filter-status" label="账号状态">
            <select
              {...fieldA11y('user-filter-status')}
              value={form.status}
              onChange={(event) => setForm((f) => ({ ...f, status: event.target.value }))}
            >
              <option value="">全部状态</option>
              <option value="active">启用</option>
              <option value="disabled">停用</option>
            </select>
          </Field>
        </div>
        <div className="filter-actions">
          <button type="submit" className="btn btn--primary">
            查询
          </button>
          <button type="button" className="btn btn--secondary" onClick={clear}>
            清除筛选
          </button>
        </div>
      </form>

      {resource.loading && !resource.data && <LoadingState label="正在加载用户列表…" />}
      {resource.error && !resource.data && (
        <ErrorState title="用户列表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 名用户</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title="没有符合条件的用户"
              description="请调整筛选条件或清除筛选。"
              action={
                <button type="button" className="btn btn--primary" onClick={clear}>
                  清除筛选
                </button>
              }
            />
          ) : (
            <>
              <DataTable
                caption="用户列表"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1120}
                columns={[
                  {
                    key: 'name',
                    header: '用户',
                    render: (row) => (
                      <div className="cell-stack">
                        <span className="cell-title">{row.name}</span>
                        <span className="cell-meta">
                          {row.id}
                          {row.isAdmin ? ' · 管理角色账号' : ''}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: 'employeeNo',
                    header: '工号',
                    render: (row) => (
                      <MaskedValue entityId={row.id} field="employeeNo" masked={row.employeeNo} fieldLabel="工号" />
                    ),
                  },
                  {
                    key: 'phone',
                    header: '手机号',
                    render: (row) => (
                      <MaskedValue entityId={row.id} field="phone" masked={row.phone} fieldLabel="手机号" />
                    ),
                  },
                  {
                    key: 'email',
                    header: '邮箱',
                    render: (row) => (
                      <MaskedValue entityId={row.id} field="email" masked={row.email} fieldLabel="邮箱" allowCopy={false} />
                    ),
                  },
                  { key: 'org', header: '组织', render: (row) => row.orgName },
                  {
                    key: 'roles',
                    header: '角色',
                    render: (row) => (
                      <div className="cell-stack">
                        <span>{row.roleNames.join('、')}</span>
                        <span className="cell-meta">数据范围：{labelOf(DATA_SCOPE_LABELS, row.dataScope)}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: '状态',
                    render: (row) => (
                      <StatusBadge
                        label={row.status === 'active' ? '启用' : '已停用'}
                        tone={row.status === 'active' ? 'success' : 'neutral'}
                      />
                    ),
                  },
                  {
                    key: 'actions',
                    header: '操作',
                    render: (row) => {
                      const isSelf = row.id === ctx?.userId;
                      const reason = isSelf
                        ? '不得修改自己的账号角色或状态'
                        : row.isAdmin
                          ? '管理角色账号由安全管理员处理'
                          : '';
                      return (
                        <span className="cell-stack">
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={Boolean(reason)}
                            title={reason || undefined}
                            onClick={() => setEditing(row)}
                          >
                            编辑
                          </button>
                          {reason && <span className="inline-reason">{reason}</span>}
                        </span>
                      );
                    },
                  },
                ]}
              />
              <Pagination
                page={resource.data.page}
                pageSize={resource.data.pageSize}
                total={resource.data.total}
                onPageChange={(nextPage) => {
                  const next = new URLSearchParams(searchParams);
                  next.set('page', String(nextPage));
                  setSearchParams(next);
                }}
                onPageSizeChange={(nextSize) => {
                  const next = new URLSearchParams(searchParams);
                  next.set('page', '1');
                  next.set('pageSize', String(nextSize));
                  setSearchParams(next);
                }}
                ariaLabel="用户列表分页"
              />
            </>
          )}
        </>
      )}

      <UserForm
        open={createOpen}
        mode="create"
        initial={null}
        orgs={orgsResource.data ?? []}
        onClose={() => setCreateOpen(false)}
      />
      <UserForm
        open={editing !== null}
        mode="edit"
        initial={editing}
        orgs={orgsResource.data ?? []}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
