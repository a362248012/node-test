import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import { PROJECT_ROLE_LABELS, labelOf } from '../../domain/format';
import type { ProjectRole } from '../../domain/types';
import type { ProjectMemberView } from '../../data/contracts';
import { hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import { ConfirmDialog, FormDrawer } from '../../components/Dialog';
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
  PermissionButton,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const ROLE_OPTIONS: ProjectRole[] = ['project_manager', 'product', 'developer', 'tester', 'release', 'viewer'];

export default function ProjectMembersPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const canManage = hasPermission(ctx, 'project:manage');

  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);
  const candidatesResource = useResource(
    () => (canManage ? dataSource.projects.candidates(ctx!, projectId) : Promise.resolve([])),
    [projectId, canManage],
  );

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<{ userId: string; projectRole: ProjectRole }>({
    userId: '',
    projectRole: 'developer',
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<ProjectMemberView | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!addOpen) {
      setForm({ userId: '', projectRole: 'developer' });
      setFieldErrors({});
      setFormError(null);
    }
  }, [addOpen]);

  const candidates = candidatesResource.data ?? [];
  const members = membersResource.data ?? [];
  const managerCount = members.filter((m) => m.projectRole === 'project_manager').length;

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!form.userId) errors.userId = '请选择要添加的用户';
    if (!ROLE_OPTIONS.includes(form.projectRole)) errors.projectRole = '请选择项目角色';
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    try {
      await dataSource.projects.addMember(ctx!, projectId, form);
      invalidateAll();
      setAddOpen(false);
      pushToast('已添加项目成员，操作已写入审计记录');
    } catch (error) {
      const apiError = toApiError(error);
      setFieldErrors(apiError.fieldErrors ?? {});
      setFormError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      await dataSource.projects.removeMember(ctx!, projectId, removeTarget.userId);
      invalidateAll();
      pushToast(`已移除项目成员 ${removeTarget.name}，操作已写入审计记录`);
      setRemoveTarget(null);
    } catch (error) {
      const apiError = toApiError(error);
      setRemoveError(apiError.message);
    } finally {
      setRemoveBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="项目成员"
        description="维护项目成员与项目角色。成员敏感联系方式默认脱敏，仅授权角色可在确认后查看完整值并留痕。"
        actions={
          <PermissionButton
            allowed={canManage}
            reason="当前身份没有项目管理权限，不能添加成员"
            className="btn btn--primary"
            onClick={() => setAddOpen(true)}
          >
            添加成员
          </PermissionButton>
        }
      />

      {membersResource.loading && !membersResource.data && <LoadingState label="正在加载项目成员…" />}
      {membersResource.error && !membersResource.data && (
        <ErrorState title="项目成员加载失败" error={membersResource.error} onRetry={membersResource.reload} />
      )}

      {membersResource.data && (
        <>
          {members.length === 0 ? (
            <EmptyState title="暂无项目成员" description="当前项目尚未配置成员。" />
          ) : (
            <DataTable
              caption="项目成员列表"
              rows={members}
              getRowKey={(row) => row.userId}
              minWidth={1000}
              columns={[
                {
                  key: 'name',
                  header: '姓名',
                  render: (row) => (
                    <div className="cell-stack">
                      <span className="cell-title">{row.name}</span>
                      <span className="cell-meta">账号 {row.userId} · {row.roleNames.join('、')}</span>
                    </div>
                  ),
                },
                {
                  key: 'projectRole',
                  header: '项目角色',
                  render: (row) => <StatusBadge label={labelOf(PROJECT_ROLE_LABELS, row.projectRole)} tone="info" />,
                },
                { key: 'org', header: '组织', render: (row) => row.orgName },
                {
                  key: 'employeeNo',
                  header: '工号',
                  render: (row) => (
                    <MaskedValue entityId={row.userId} field="employeeNo" masked={row.employeeNo} fieldLabel="工号" />
                  ),
                },
                {
                  key: 'phone',
                  header: '手机号',
                  render: (row) => (
                    <MaskedValue entityId={row.userId} field="phone" masked={row.phone} fieldLabel="手机号" />
                  ),
                },
                {
                  key: 'email',
                  header: '邮箱',
                  render: (row) => (
                    <MaskedValue entityId={row.userId} field="email" masked={row.email} fieldLabel="邮箱" allowCopy={false} />
                  ),
                },
                {
                  key: 'status',
                  header: '账号状态',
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
                    const isSelf = row.userId === ctx?.userId;
                    const isLastManager = row.projectRole === 'project_manager' && managerCount <= 1;
                    const reason = isSelf
                      ? '不得移除自己'
                      : isLastManager
                        ? '不得移除项目最后一名负责人'
                        : !canManage
                          ? '当前身份没有项目管理权限'
                          : '';
                    const blocked = Boolean(reason);
                    return (
                      <span className="cell-stack">
                        <button
                          type="button"
                          className="btn btn--danger-outline btn--sm"
                          disabled={blocked}
                          aria-describedby={blocked ? `remove-reason-${row.userId}` : undefined}
                          onClick={() => {
                            setRemoveError(null);
                            setRemoveTarget(row);
                          }}
                        >
                          移除
                        </button>
                        {blocked && (
                          <span id={`remove-reason-${row.userId}`} className="inline-reason">
                            {reason}
                          </span>
                        )}
                      </span>
                    );
                  },
                },
              ]}
            />
          )}
          <p className="inline-reason">
            保护规则：不得移除项目最后一名项目经理；不得移除自己；移除成员与角色调整均写入审计记录。
          </p>
        </>
      )}

      <FormDrawer
        open={addOpen}
        title="添加项目成员"
        onClose={() => setAddOpen(false)}
        busy={busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={() => setAddOpen(false)} disabled={busy}>
              取消
            </button>
            <button type="submit" form="add-member-form" className="btn btn--primary" disabled={busy}>
              {busy ? '处理中…' : '确认添加'}
            </button>
          </>
        }
      >
        <form id="add-member-form" onSubmit={handleAdd} noValidate>
          <ErrorSummary errors={fieldErrors} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <Field id="member-user" label="用户" required error={fieldErrors.userId}>
            <select
              {...fieldA11y('member-user', { required: true, error: fieldErrors.userId })}
              value={form.userId}
              onChange={(event) => setForm((f) => ({ ...f, userId: event.target.value }))}
            >
              <option value="">请选择可添加的用户</option>
              {candidates.map((candidate) => (
                <option key={candidate.userId} value={candidate.userId}>
                  {candidate.name}（{candidate.roleNames.join('、')} · {candidate.orgName}）
                </option>
              ))}
            </select>
          </Field>
          {candidates.length === 0 && !candidatesResource.loading && (
            <p className="inline-reason">当前没有可添加的业务用户（管理员账号不能加入业务项目）。</p>
          )}
          <Field id="member-role" label="项目角色" required error={fieldErrors.projectRole}>
            <select
              {...fieldA11y('member-role', { required: true, error: fieldErrors.projectRole })}
              value={form.projectRole}
              onChange={(event) => setForm((f) => ({ ...f, projectRole: event.target.value as ProjectRole }))}
            >
              {ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {labelOf(PROJECT_ROLE_LABELS, role)}
                </option>
              ))}
            </select>
          </Field>
          <p className="inline-reason">添加成员将写入审计记录；管理员账号不能加入业务项目。</p>
        </form>
      </FormDrawer>

      <ConfirmDialog
        open={removeTarget !== null}
        title="移除项目成员"
        danger
        confirmLabel="确认移除"
        busy={removeBusy}
        onConfirm={handleRemove}
        onCancel={() => {
          setRemoveTarget(null);
          setRemoveError(null);
        }}
        auditNote="移除项目成员将写入审计记录。"
        description={removeTarget ? `将成员「${removeTarget.name}」从本项目移除。` : ''}
      >
        {removeError && (
          <p className="form-error" role="alert">
            {removeError}
          </p>
        )}
        <p>移除后该用户将失去对本项目的访问权限（若其不是其他项目的成员或项目集负责人）。</p>
      </ConfirmDialog>
    </div>
  );
}
