import { useEffect, useState } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import type { ChangePreview, RoleConfig } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import { PERMISSIONS, ROLE_DEFINITIONS, permissionName } from '../../domain/roles';
import { useAuth } from '../../session/AuthProvider';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const DOMAIN_LABELS: Record<string, string> = {
  business: '业务域',
  system: '系统管理域',
  security: '安全管理域',
  audit: '审计管理域',
};

const ADMIN_ROLE_CODES = ['sys_admin', 'sec_admin', 'audit_admin'];
const BUSINESS_PERMISSIONS = PERMISSIONS.filter(
  (permission) => !permission.code.startsWith('admin:') && !permission.code.startsWith('audit:'),
);

export default function RolesPage() {
  const { ctx, identities } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();

  const rolesResource = useResource(() => dataSource.admin.roles(ctx!), []);

  const [editingRole, setEditingRole] = useState<RoleConfig | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [rolePreview, setRolePreview] = useState<ChangePreview | null>(null);
  const [roleReason, setRoleReason] = useState('');
  const [roleFieldErrors, setRoleFieldErrors] = useState<Record<string, string>>({});
  const [roleDialogError, setRoleDialogError] = useState<string | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);

  const [adminRoleCode, setAdminRoleCode] = useState('sec_admin');
  const [adminUserIds, setAdminUserIds] = useState<string[]>([]);
  const [adminPreview, setAdminPreview] = useState<ChangePreview | null>(null);
  const [adminReason, setAdminReason] = useState('');
  const [adminFieldErrors, setAdminFieldErrors] = useState<Record<string, string>>({});
  const [adminDialogError, setAdminDialogError] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);

  const membersResource = useResource(
    () => dataSource.admin.adminRoleMembers(ctx!, adminRoleCode),
    [adminRoleCode],
  );

  useEffect(() => {
    setAdminUserIds((membersResource.data ?? []).map((member) => member.id));
    setAdminPreview(null);
    setAdminDialogError(null);
  }, [membersResource.data, adminRoleCode]);

  const roles = rolesResource.data ?? [];

  const openRoleDialog = (role: RoleConfig) => {
    setEditingRole(role);
    setSelectedPermissions([...role.permissionCodes]);
    setRolePreview(null);
    setRoleReason('');
    setRoleFieldErrors({});
    setRoleDialogError(null);
  };

  const closeRoleDialog = () => {
    if (roleBusy) return;
    setEditingRole(null);
    setRolePreview(null);
  };

  const togglePermission = (code: string, checked: boolean) => {
    setSelectedPermissions((prev) => (checked ? [...prev, code] : prev.filter((item) => item !== code)));
    setRolePreview(null);
  };

  const previewRole = async () => {
    if (!editingRole) return;
    setRoleBusy(true);
    setRoleFieldErrors({});
    setRoleDialogError(null);
    try {
      const result = await dataSource.admin.previewRoleChange(ctx!, {
        roleId: editingRole.id,
        permissionCodes: selectedPermissions,
      });
      setRolePreview(result);
    } catch (error) {
      const apiError = toApiError(error);
      setRoleFieldErrors(apiError.fieldErrors ?? {});
      setRoleDialogError(apiError.message);
      setRolePreview(null);
    } finally {
      setRoleBusy(false);
    }
  };

  const saveRole = async () => {
    if (!editingRole || !rolePreview) return;
    if (!roleReason.trim()) {
      setRoleFieldErrors({ reason: '请填写变更原因' });
      return;
    }
    setRoleBusy(true);
    setRoleFieldErrors({});
    setRoleDialogError(null);
    try {
      await dataSource.admin.updateRole(ctx!, {
        roleId: editingRole.id,
        permissionCodes: selectedPermissions,
        reason: roleReason.trim(),
      });
      invalidateAll();
      pushToast(`角色「${editingRole.name}」权限已更新并立即生效，操作已写入审计记录`);
      setEditingRole(null);
      setRolePreview(null);
    } catch (error) {
      const apiError = toApiError(error);
      setRoleFieldErrors(apiError.fieldErrors ?? {});
      setRoleDialogError(apiError.message);
    } finally {
      setRoleBusy(false);
    }
  };

  const toggleAdminUser = (userId: string, checked: boolean) => {
    setAdminUserIds((prev) => (checked ? [...prev, userId] : prev.filter((id) => id !== userId)));
    setAdminPreview(null);
  };

  const previewAdminMembers = async () => {
    setAdminBusy(true);
    setAdminFieldErrors({});
    setAdminDialogError(null);
    try {
      const result = await dataSource.admin.previewAdminRoleChange(ctx!, {
        roleCode: adminRoleCode,
        userIds: adminUserIds,
      });
      setAdminPreview(result);
    } catch (error) {
      const apiError = toApiError(error);
      setAdminFieldErrors(apiError.fieldErrors ?? {});
      setAdminDialogError(apiError.message);
      setAdminPreview(null);
    } finally {
      setAdminBusy(false);
    }
  };

  const saveAdminMembers = async () => {
    if (!adminPreview) return;
    if (!adminReason.trim()) {
      setAdminFieldErrors({ reason: '请填写变更原因' });
      return;
    }
    setAdminBusy(true);
    setAdminFieldErrors({});
    setAdminDialogError(null);
    try {
      await dataSource.admin.updateAdminRoleMembers(ctx!, {
        roleCode: adminRoleCode,
        userIds: adminUserIds,
        reason: adminReason.trim(),
      });
      invalidateAll();
      pushToast('管理角色成员已更新并立即生效，操作已写入审计记录');
      setAdminPreview(null);
      setAdminReason('');
    } catch (error) {
      const apiError = toApiError(error);
      setAdminFieldErrors(apiError.fieldErrors ?? {});
      setAdminDialogError(apiError.message);
    } finally {
      setAdminBusy(false);
    }
  };

  const currentAdminRole = roles.find((role) => role.code === adminRoleCode);
  const currentAdminRoleName = currentAdminRole?.name ?? ROLE_DEFINITIONS.find((r) => r.code === adminRoleCode)?.name ?? adminRoleCode;

  return (
    <div className="page">
      <PageHeader
        title="角色权限"
        description="安全管理员配置业务角色权限、管理管理角色成员。三员角色的管理域权限包为内置只读；业务角色不得包含管理域或审计权限；所有变更需预览影响、填写原因、确认并留痕。"
      />

      {rolesResource.loading && !rolesResource.data && <LoadingState label="正在加载角色权限…" />}
      {rolesResource.error && !rolesResource.data && (
        <ErrorState title="角色权限加载失败" error={rolesResource.error} onRetry={rolesResource.reload} />
      )}

      {rolesResource.data && (
        <>
          {roles.length === 0 ? (
            <EmptyState title="暂无角色" description="当前尚未配置角色。" />
          ) : (
            <DataTable
              caption="角色权限列表"
              rows={roles}
              getRowKey={(row) => row.code}
              minWidth={980}
              columns={[
                {
                  key: 'name',
                  header: '角色',
                  render: (row) => (
                    <div className="cell-stack">
                      <span className="cell-title">{row.name}</span>
                      <span className="cell-meta">
                        {row.code} · {DOMAIN_LABELS[row.domain] ?? row.domain}
                      </span>
                    </div>
                  ),
                },
                { key: 'users', header: '用户数', render: (row) => row.userCount },
                {
                  key: 'permissions',
                  header: '权限清单',
                  render: (row) => (
                    <span className="cell-summary">
                      {row.permissionCodes.length === 0
                        ? '—'
                        : row.permissionCodes.map((code) => permissionName(code)).join('、')}
                    </span>
                  ),
                },
                {
                  key: 'type',
                  header: '类型',
                  render: (row) =>
                    row.domain === 'business' ? (
                      <span className="tag tag--info">业务角色（可配置）</span>
                    ) : (
                      <StatusBadge label="内置只读" tone="neutral" />
                    ),
                },
                {
                  key: 'actions',
                  header: '操作',
                  render: (row) => {
                    const locked = row.domain !== 'business' || row.lockedPermissions;
                    return (
                      <span className="cell-stack">
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={locked}
                          title={locked ? '三员角色权限包为内置只读' : undefined}
                          onClick={() => openRoleDialog(row)}
                        >
                          配置权限
                        </button>
                        {locked && <span className="inline-reason">三员角色权限包为内置只读</span>}
                      </span>
                    );
                  },
                },
              ]}
            />
          )}

          <section className="info-card">
            <h2>管理角色成员</h2>
            <p className="inline-reason">
              管理员账号仅保留单一管理角色。新增成员将把该用户角色调整为所选管理角色；被移除且无其他角色的账号将停用。不得把自己加入其他管理角色或修改自己的管理角色归属；至少保留一名启用的系统/安全/审计管理员。
            </p>
            <div className="filter-grid">
              <Field id="admin-role-select" label="管理角色">
                <select
                  id="admin-role-select"
                  value={adminRoleCode}
                  onChange={(event) => {
                    setAdminRoleCode(event.target.value);
                    setAdminPreview(null);
                    setAdminDialogError(null);
                  }}
                >
                  {ADMIN_ROLE_CODES.map((code) => (
                    <option key={code} value={code}>
                      {roles.find((r) => r.code === code)?.name ?? code}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {membersResource.loading && !membersResource.data && <LoadingState label="正在加载管理角色成员…" />}
            {membersResource.error && !membersResource.data && (
              <ErrorState title="管理角色成员加载失败" error={membersResource.error} onRetry={membersResource.reload} />
            )}
            {membersResource.data && (
              <>
                <h3 className="subheading">当前成员（{membersResource.data.length}）</h3>
                {membersResource.data.length === 0 ? (
                  <p className="inline-reason">当前角色暂无成员。</p>
                ) : (
                  <ul className="simple-list">
                    {membersResource.data.map((member) => (
                      <li key={member.id}>
                        <strong>{member.name}</strong>
                        <span className="cell-meta">
                          （{member.id}）· {member.orgName} · {member.status === 'active' ? '启用' : '已停用'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            <h3 className="subheading">调整成员</h3>
            <fieldset className="checkbox-fieldset">
              <legend>勾选后点击“预览影响”查看受影响用户与阻断冲突</legend>
              {identities.map((identity) => (
                <label key={identity.userId} className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={adminUserIds.includes(identity.userId)}
                    onChange={(event) => toggleAdminUser(identity.userId, event.target.checked)}
                  />
                  {identity.name}（{identity.userId} · {identity.roleName}）
                </label>
              ))}
            </fieldset>
            {adminPreview && (
              <div className="preview-card">
                <p>
                  <strong>{adminPreview.title}</strong>
                </p>
                <p>{adminPreview.summary}</p>
                <p>
                  受影响用户：
                  {adminPreview.affectedUsers.length === 0
                    ? '无'
                    : adminPreview.affectedUsers.map((user) => `${user.name}（${user.id}）`).join('、')}
                </p>
                {adminPreview.conflicts.length > 0 && (
                  <div className="error-summary" role="alert">
                    <p className="error-summary__title">存在阻断冲突</p>
                    <ul>
                      {adminPreview.conflicts.map((conflict) => (
                        <li key={conflict}>{conflict}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <Field id="admin-members-reason" label="变更原因" required error={adminFieldErrors.reason}>
              <textarea
                {...fieldA11y('admin-members-reason', { required: true, error: adminFieldErrors.reason })}
                rows={2}
                maxLength={200}
                value={adminReason}
                onChange={(event) => setAdminReason(event.target.value)}
              />
            </Field>
            {adminDialogError && (
              <p className="form-error" role="alert">
                {adminDialogError}
              </p>
            )}
            <div className="button-row">
              <button type="button" className="btn btn--secondary" onClick={previewAdminMembers} disabled={adminBusy}>
                {adminBusy ? '处理中…' : '预览影响'}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={saveAdminMembers}
                disabled={adminBusy || !adminPreview || adminPreview.conflicts.length > 0 || adminUserIds.length === 0}
              >
                确认保存并立即生效
              </button>
            </div>
          </section>

          <p className="inline-reason">
            业务角色可调整权限但不含管理域/审计权限；变更保存后权限与菜单立即按新角色权限生效，并写入审计记录。
          </p>
        </>
      )}

      <Dialog
        open={editingRole !== null}
        title={editingRole ? `配置角色权限：${editingRole.name}` : ''}
        onClose={closeRoleDialog}
        size="lg"
        dismissible={!roleBusy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={closeRoleDialog} disabled={roleBusy}>
              取消
            </button>
            <button type="button" className="btn btn--secondary" onClick={previewRole} disabled={roleBusy}>
              {roleBusy ? '处理中…' : '预览影响'}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={saveRole}
              disabled={roleBusy || !rolePreview || rolePreview.conflicts.length > 0}
            >
              确认保存并立即生效
            </button>
          </>
        }
      >
        {editingRole && (
          <>
            <p className="inline-reason">
              当前角色：{editingRole.name}（{editingRole.code}）。业务角色不得包含管理域或审计权限；保存后权限立即生效并写入审计记录。
            </p>
            <fieldset className="checkbox-fieldset">
              <legend>业务权限清单</legend>
              {BUSINESS_PERMISSIONS.map((permission) => (
                <label key={permission.code} className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedPermissions.includes(permission.code)}
                    onChange={(event) => togglePermission(permission.code, event.target.checked)}
                  />
                  <span>
                    <strong>{permission.name}</strong>
                    <span className="cell-meta">（{permission.code}）</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {rolePreview && (
              <div className="preview-card">
                <p>
                  <strong>{rolePreview.title}</strong>
                </p>
                <p>{rolePreview.summary}</p>
                <p>
                  新增权限：
                  {rolePreview.addedPermissions.length === 0
                    ? '无'
                    : rolePreview.addedPermissions.map((code) => permissionName(code)).join('、')}
                </p>
                <p>
                  移除权限：
                  {rolePreview.removedPermissions.length === 0
                    ? '无'
                    : rolePreview.removedPermissions.map((code) => permissionName(code)).join('、')}
                </p>
                <p>
                  受影响用户：
                  {rolePreview.affectedUsers.length === 0
                    ? '无'
                    : rolePreview.affectedUsers.map((user) => `${user.name}（${user.id}）`).join('、')}
                </p>
                {rolePreview.conflicts.length > 0 && (
                  <div className="error-summary" role="alert">
                    <p className="error-summary__title">存在阻断冲突</p>
                    <ul>
                      {rolePreview.conflicts.map((conflict) => (
                        <li key={conflict}>{conflict}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <Field id="role-change-reason" label="变更原因" required error={roleFieldErrors.reason}>
              <textarea
                {...fieldA11y('role-change-reason', { required: true, error: roleFieldErrors.reason })}
                rows={2}
                maxLength={200}
                value={roleReason}
                onChange={(event) => setRoleReason(event.target.value)}
              />
            </Field>
            {roleDialogError && (
              <p className="form-error" role="alert">
                {roleDialogError}
              </p>
            )}
            <p className="inline-reason">
              当前为「{currentAdminRoleName}」管理角色成员配置；三员角色权限包不可修改。
            </p>
          </>
        )}
      </Dialog>
    </div>
  );
}
