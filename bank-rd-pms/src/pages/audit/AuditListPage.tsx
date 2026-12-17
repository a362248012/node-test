import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { AuditQuery } from '../../data/contracts';
import { toApiError } from '../../data/errors';
import { useResources } from '../../data-hooks/ResourceProvider';
import { useResource } from '../../data-hooks/useResource';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_RESULT_LABELS,
  auditActionLabel,
  auditResultTone,
  formatDateTimeSeconds,
  labelOf,
} from '../../domain/format';
import { OBJECT_TYPE_LABELS, filterSummaryText, objectTypeLabel } from '../../domain/auditCsv';
import type { AuditResult } from '../../domain/types';
import { hasPermission } from '../../domain/permissions';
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
  Pagination,
  PermissionButton,
  StatusBadge,
  fieldA11y,
} from '../../components/ui';

const RESULT_OPTIONS = Object.keys(AUDIT_RESULT_LABELS) as AuditResult[];

function downloadCsv(fileName: string, content: string, mimeType: string) {
  try {
    if (typeof URL.createObjectURL !== 'function') return;
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // 下载环境不可用时仍已生成导出记录与审计事件
  }
}

export default function AuditListPage() {
  const { ctx, identities } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const actorId = searchParams.get('actorId') ?? '';
  const action = searchParams.get('action') ?? '';
  const objectType = searchParams.get('objectType') ?? '';
  const objectKeyword = searchParams.get('objectKeyword') ?? '';
  const result = searchParams.get('result') ?? '';
  const projectId = searchParams.get('projectId') ?? '';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const [form, setForm] = useState({ actorId, action, objectType, objectKeyword, result, projectId, from, to });
  const [exportOpen, setExportOpen] = useState(false);
  const [exportStep, setExportStep] = useState<1 | 2>(1);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    setForm({ actorId, action, objectType, objectKeyword, result, projectId, from, to });
  }, [actorId, action, objectType, objectKeyword, result, projectId, from, to]);

  const baseFilter = {
    ...(actorId ? { actorId } : {}),
    ...(action ? { action } : {}),
    ...(objectType ? { objectType } : {}),
    ...(objectKeyword ? { objectKeyword } : {}),
    ...(result ? { result: [result as AuditResult] } : {}),
    ...(projectId ? { projectId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
  const query: AuditQuery = { ...baseFilter, page, pageSize };
  const resource = useResource(
    () => dataSource.audit.list(ctx!, query),
    [actorId, action, objectType, objectKeyword, result, projectId, from, to, page, pageSize],
  );
  const canExport = hasPermission(ctx, 'audit:export');
  const hasFilters = Boolean(actorId || action || objectType || objectKeyword || result || projectId || from || to);

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.actorId) next.actorId = form.actorId;
    if (form.action) next.action = form.action;
    if (form.objectType) next.objectType = form.objectType;
    if (form.objectKeyword.trim()) next.objectKeyword = form.objectKeyword.trim();
    if (form.result) next.result = form.result;
    if (form.projectId.trim()) next.projectId = form.projectId.trim();
    if (form.from) next.from = form.from;
    if (form.to) next.to = form.to;
    next.page = '1';
    next.pageSize = String(pageSize);
    setSearchParams(next);
  };

  const clear = () => {
    setForm({ actorId: '', action: '', objectType: '', objectKeyword: '', result: '', projectId: '', from: '', to: '' });
    setSearchParams({ page: '1', pageSize: String(pageSize) });
  };

  const openExport = () => {
    setExportStep(1);
    setReason('');
    setReasonError(null);
    setExportError(null);
    setExportOpen(true);
  };

  const nextStep = () => {
    if (!reason.trim()) {
      setReasonError('请填写导出原因（必填，不超过 200 字）');
      return;
    }
    if (reason.trim().length > 200) {
      setReasonError('导出原因不能超过 200 个字符');
      return;
    }
    setReasonError(null);
    setExportError(null);
    setExportStep(2);
  };

  const confirmExport = async () => {
    setExportBusy(true);
    setExportError(null);
    try {
      const file = await dataSource.audit.exportCsv(ctx!, {
        filter: baseFilter,
        reason: reason.trim(),
      });
      downloadCsv(file.fileName, file.content, file.mimeType);
      invalidateAll();
      pushToast(`审计证据已导出（${file.record.recordCount} 条），文件 ${file.fileName}，导出操作已写入审计记录`);
      setExportOpen(false);
    } catch (error) {
      setExportError(toApiError(error).message);
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="审计证据"
        description="只读检索审计证据：按操作人、动作、对象类型/关键字、结果、项目与时间范围筛选，查看详情与时间线，并按筛选范围导出 CSV。页面不提供编辑或删除入口。"
        actions={
          <PermissionButton
            allowed={canExport}
            reason="当前身份没有审计证据导出权限"
            className="btn btn--primary"
            onClick={openExport}
          >
            导出 CSV
          </PermissionButton>
        }
      />

      <form className="filter-card" onSubmit={apply} aria-label="审计证据筛选">
        <div className="filter-grid filter-grid--wide">
          <Field id="audit-actor" label="操作人">
            <select
              {...fieldA11y('audit-actor')}
              value={form.actorId}
              onChange={(event) => setForm((f) => ({ ...f, actorId: event.target.value }))}
            >
              <option value="">全部操作人</option>
              {identities.map((identity) => (
                <option key={identity.userId} value={identity.userId}>
                  {identity.name}（{identity.roleName}）
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-action" label="动作">
            <select
              {...fieldA11y('audit-action')}
              value={form.action}
              onChange={(event) => setForm((f) => ({ ...f, action: event.target.value }))}
            >
              <option value="">全部动作</option>
              {Object.keys(AUDIT_ACTION_LABELS).map((key) => (
                <option key={key} value={key}>
                  {AUDIT_ACTION_LABELS[key]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-object-type" label="对象类型">
            <select
              {...fieldA11y('audit-object-type')}
              value={form.objectType}
              onChange={(event) => setForm((f) => ({ ...f, objectType: event.target.value }))}
            >
              <option value="">全部对象类型</option>
              {Object.entries(OBJECT_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-object-keyword" label="对象关键字">
            <input
              {...fieldA11y('audit-object-keyword')}
              type="search"
              value={form.objectKeyword}
              placeholder="对象编号、名称或事件编号"
              onChange={(event) => setForm((f) => ({ ...f, objectKeyword: event.target.value }))}
            />
          </Field>
          <Field id="audit-result" label="结果">
            <select
              {...fieldA11y('audit-result')}
              value={form.result}
              onChange={(event) => setForm((f) => ({ ...f, result: event.target.value }))}
            >
              <option value="">全部结果</option>
              {RESULT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {labelOf(AUDIT_RESULT_LABELS, option)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-project" label="项目编号">
            <input
              {...fieldA11y('audit-project')}
              type="text"
              value={form.projectId}
              placeholder="如 PRJ-001"
              onChange={(event) => setForm((f) => ({ ...f, projectId: event.target.value }))}
            />
          </Field>
          <Field id="audit-from" label="开始日期">
            <input
              {...fieldA11y('audit-from')}
              type="date"
              value={form.from}
              onChange={(event) => setForm((f) => ({ ...f, from: event.target.value }))}
            />
          </Field>
          <Field id="audit-to" label="结束日期">
            <input
              {...fieldA11y('audit-to')}
              type="date"
              value={form.to}
              onChange={(event) => setForm((f) => ({ ...f, to: event.target.value }))}
            />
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

      {resource.loading && !resource.data && <LoadingState label="正在加载审计证据…" />}
      {resource.error && !resource.data && (
        <ErrorState title="审计证据加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          <div className="result-summary">
            <span>共 {resource.data.total} 条审计记录</span>
            {hasFilters && <span className="tag tag--info">已应用筛选</span>}
            <span className="tag tag--neutral">只读</span>
          </div>
          {resource.data.items.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有符合条件的审计证据' : '暂无审计证据'}
              description={hasFilters ? '请调整筛选条件或清除筛选。' : '当前范围内尚未产生审计事件。'}
              action={
                hasFilters ? (
                  <button type="button" className="btn btn--primary" onClick={clear}>
                    清除筛选
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                caption="审计证据列表（只读，不支持编辑或删除）"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1180}
                columns={[
                  { key: 'time', header: '时间', render: (row) => formatDateTimeSeconds(row.at) },
                  {
                    key: 'actor',
                    header: '操作人',
                    render: (row) => (
                      <div className="cell-stack">
                        <span className="cell-title">{row.actorName}</span>
                        <span className="cell-meta">{row.actorRole}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'action',
                    header: '动作',
                    render: (row) => (
                      <div className="cell-stack">
                        <span>{auditActionLabel(row.action)}</span>
                        <span className="cell-meta">{row.action}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'object',
                    header: '对象',
                    render: (row) => (
                      <div className="cell-stack">
                        <span>
                          {objectTypeLabel(row.objectType)} · {row.objectId}
                        </span>
                        <span className="cell-meta">{row.objectLabel}</span>
                      </div>
                    ),
                  },
                  { key: 'project', header: '项目', render: (row) => row.projectId ?? '—' },
                  {
                    key: 'result',
                    header: '结果',
                    render: (row) => (
                      <StatusBadge label={labelOf(AUDIT_RESULT_LABELS, row.result)} tone={auditResultTone(row.result)} />
                    ),
                  },
                  { key: 'summary', header: '摘要', render: (row) => <span className="cell-summary">{row.summary}</span> },
                  {
                    key: 'detail',
                    header: '操作',
                    render: (row) => (
                      <Link to={`/admin/audit/${row.id}`} className="btn btn--secondary btn--sm">
                        查看详情
                      </Link>
                    ),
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
                ariaLabel="审计证据分页"
              />
            </>
          )}
        </>
      )}

      <Dialog
        open={exportOpen}
        title="导出审计证据"
        onClose={() => {
          if (!exportBusy) setExportOpen(false);
        }}
        size="md"
        dismissible={!exportBusy}
        footer={
          exportStep === 1 ? (
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setExportOpen(false)}>
                取消
              </button>
              <button type="button" className="btn btn--primary" onClick={nextStep}>
                下一步：确认导出范围
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setExportStep(1)} disabled={exportBusy}>
                返回修改
              </button>
              <button type="button" className="btn btn--primary" onClick={confirmExport} disabled={exportBusy}>
                {exportBusy ? '正在生成…' : '确认导出 CSV'}
              </button>
            </>
          )
        }
      >
        <p className="inline-reason">
          导出将生成 CSV 文件（UTF-8 BOM），包含导出人、导出时间、筛选条件、记录数与脱敏后的记录内容；写入导出记录与审计记录。
        </p>
        <dl className="description-list">
          <div className="description-list__item">
            <dt>导出人</dt>
            <dd>{ctx?.displayName}</dd>
          </div>
          <div className="description-list__item">
            <dt>筛选条件</dt>
            <dd>{filterSummaryText(baseFilter)}</dd>
          </div>
          <div className="description-list__item">
            <dt>预计记录数</dt>
            <dd>{resource.data?.total ?? 0} 条</dd>
          </div>
          <div className="description-list__item">
            <dt>数据源</dt>
            <dd>演示数据（Mock，本地生成）</dd>
          </div>
        </dl>

        {exportStep === 1 ? (
          <Field id="audit-export-reason" label="导出原因" required error={reasonError ?? undefined}>
            <textarea
              {...fieldA11y('audit-export-reason', { required: true, error: reasonError ?? undefined })}
              rows={3}
              maxLength={200}
              value={reason}
              placeholder="请说明导出目的（必填，不超过 200 字）"
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
        ) : (
          <div className="confirm-summary">
            <p>
              <strong>导出原因：</strong>
              {reason}
            </p>
            <p>
              请再次确认：将按上述筛选范围与原因生成 {resource.data?.total ?? 0} 条记录的 CSV 文件，并写入导出记录与审计事件。
            </p>
            {exportError && (
              <p className="form-error" role="alert">
                {exportError}。输入内容已保留，可重试或取消；失败不会生成文件或导出记录。
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
