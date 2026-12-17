import { useState } from 'react';
import { useDataSource } from '../../data/DataSourceContext';
import type { ChangePreview } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import type { SodRule } from '../../domain/types';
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

export default function SodPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const resource = useResource(() => dataSource.admin.sodRules(ctx!), []);

  const [target, setTarget] = useState<{ rule: SodRule; enabled: boolean } | null>(null);
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [reason, setReason] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const openToggle = async (rule: SodRule) => {
    if (!rule.configurable) return;
    const nextEnabled = !rule.enabled;
    setTarget({ rule, enabled: nextEnabled });
    setPreview(null);
    setReason('');
    setFieldErrors({});
    setDialogError(null);
    setBusy(true);
    try {
      const result = await dataSource.admin.previewSodChange(ctx!, { ruleId: rule.id, enabled: nextEnabled });
      setPreview(result);
    } catch (error) {
      setDialogError(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (busy) return;
    setTarget(null);
    setPreview(null);
  };

  const confirm = async () => {
    if (!target) return;
    if (!reason.trim()) {
      setFieldErrors({ reason: '请填写变更原因' });
      return;
    }
    setBusy(true);
    setFieldErrors({});
    setDialogError(null);
    try {
      await dataSource.admin.updateSodRule(ctx!, {
        ruleId: target.rule.id,
        enabled: target.enabled,
        reason: reason.trim(),
      });
      invalidateAll();
      pushToast(`职责分离规则 ${target.rule.id} 已${target.enabled ? '启用' : '关闭'}，操作已写入审计记录`);
      setTarget(null);
      setPreview(null);
    } catch (error) {
      const apiError = toApiError(error);
      setFieldErrors(apiError.fieldErrors ?? {});
      setDialogError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  const rules = resource.data ?? [];

  return (
    <div className="page">
      <PageHeader
        title="职责分离规则"
        description="安全管理员查看职责分离（SoD）规则并配置可开关项。基线锁定规则不可关闭；变更前必须预览影响、填写原因并确认，保存后立即生效并写入审计记录。"
      />

      {resource.loading && !resource.data && <LoadingState label="正在加载职责分离规则…" />}
      {resource.error && !resource.data && (
        <ErrorState title="职责分离规则加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          {rules.length === 0 ? (
            <EmptyState title="暂无职责分离规则" description="当前尚未配置职责分离规则。" />
          ) : (
            <DataTable
              caption="职责分离规则列表"
              rows={rules}
              getRowKey={(row) => row.id}
              minWidth={900}
              columns={[
                { key: 'id', header: '规则编号', render: (row) => row.id },
                { key: 'name', header: '规则', render: (row) => <span className="cell-title">{row.name}</span> },
                { key: 'description', header: '说明', render: (row) => <span className="cell-summary">{row.description}</span> },
                {
                  key: 'enabled',
                  header: '状态',
                  render: (row) => (
                    <StatusBadge
                      label={row.enabled ? '已启用' : '已关闭'}
                      tone={row.enabled ? 'success' : 'neutral'}
                    />
                  ),
                },
                {
                  key: 'configurable',
                  header: '可配置',
                  render: (row) =>
                    row.configurable ? (
                      <span className="tag tag--info">可配置</span>
                    ) : (
                      <span className="cell-stack">
                        <span className="tag tag--neutral">基线锁定</span>
                        <span className="inline-reason">{row.lockedReason ?? '不可更改'}</span>
                      </span>
                    ),
                },
                {
                  key: 'actions',
                  header: '操作',
                  render: (row) => {
                    const disabled = !row.configurable;
                    return (
                      <span className="cell-stack">
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={disabled}
                          title={disabled ? row.lockedReason ?? '基线锁定规则不可更改' : undefined}
                          onClick={() => void openToggle(row)}
                        >
                          {row.enabled ? '关闭规则' : '启用规则'}
                        </button>
                        {disabled && <span className="inline-reason">基线锁定，不可更改</span>}
                      </span>
                    );
                  },
                },
              ]}
            />
          )}
          <p className="inline-reason">
            三员分立规则（SOD-01～SOD-07）为基线锁定；SOD-08（研发与测试角色互斥）可配置。安全管理员不可操作业务数据、不可查看审计证据，也不可修改自己的角色或权限。
          </p>
        </>
      )}

      <Dialog
        open={target !== null}
        title={target ? `${target.enabled ? '启用' : '关闭'}职责分离规则 ${target.rule.id}` : ''}
        onClose={close}
        size="md"
        dismissible={!busy}
        footer={
          <>
            <button type="button" className="btn btn--secondary" onClick={close} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className={`btn ${target?.enabled ? 'btn--primary' : 'btn--danger'}`}
              onClick={confirm}
              disabled={busy || !preview || preview.conflicts.length > 0}
            >
              {busy ? '处理中…' : '确认保存并立即生效'}
            </button>
          </>
        }
      >
        {target && (
          <>
            <p className="inline-reason">规则：{target.rule.name}。{target.rule.description}</p>
            {busy && !preview && <p>正在生成影响预览…</p>}
            {preview && (
              <>
                <h3 className="dialog__subtitle">影响预览</h3>
                <p>{preview.summary}</p>
                <p>受影响用户：{preview.affectedUsers.length === 0 ? '无' : preview.affectedUsers.map((u) => `${u.name}（${u.id}）`).join('、')}</p>
                {preview.conflicts.length > 0 && (
                  <div className="error-summary" role="alert">
                    <p className="error-summary__title">存在阻断冲突</p>
                    <ul>
                      {preview.conflicts.map((conflict) => (
                        <li key={conflict}>{conflict}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
            <Field id="sod-reason" label="变更原因" required error={fieldErrors.reason}>
              <textarea
                {...fieldA11y('sod-reason', { required: true, error: fieldErrors.reason })}
                rows={3}
                maxLength={200}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            {dialogError && (
              <p className="form-error" role="alert">
                {dialogError}
              </p>
            )}
            <p className="inline-reason">保存后规则立即生效，并写入审计记录（含变更原因与影响范围）。</p>
          </>
        )}
      </Dialog>
    </div>
  );
}
