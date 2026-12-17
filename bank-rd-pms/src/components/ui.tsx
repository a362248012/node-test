import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import type { ApiError } from '../data/errors';
import { toSafeMessage } from '../data/errors';
import { useDataSource } from '../data/DataSourceContext';
import { useResources } from '../data-hooks/ResourceProvider';
import { hasPermission } from '../domain/permissions';
import type { DefectSeverity, Priority, RiskLevel } from '../domain/types';
import {
  DEFECT_SEVERITY_LABELS,
  PRIORITY_LABELS,
  RISK_LABELS,
  labelOf,
  type Tone,
} from '../domain/format';
import { useAuth } from '../session/AuthProvider';
import { useProjectContext } from '../hooks/useProjectContext';
import { ConfirmDialog } from './Dialog';
import { useToast } from './ToastProvider';

const TONE_SYMBOL: Record<Tone, string> = {
  neutral: '·',
  info: 'i',
  success: '✓',
  warning: '!',
  danger: '✕',
};

export function StatusBadge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  return (
    <span className={`badge badge--${tone}`}>
      <span className="badge__icon" aria-hidden="true">
        {TONE_SYMBOL[tone]}
      </span>
      {label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: DefectSeverity }) {
  const tone: Tone =
    severity === 'fatal' ? 'danger' : severity === 'serious' ? 'warning' : severity === 'normal' ? 'info' : 'neutral';
  return <StatusBadge label={labelOf(DEFECT_SEVERITY_LABELS, severity)} tone={tone} />;
}

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const tone: Tone = risk === 'high' ? 'danger' : risk === 'medium' ? 'warning' : 'info';
  return <StatusBadge label={labelOf(RISK_LABELS, risk)} tone={tone} />;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const tone: Tone = priority === 'P0' ? 'danger' : priority === 'P1' ? 'warning' : priority === 'P2' ? 'info' : 'neutral';
  return <StatusBadge label={labelOf(PRIORITY_LABELS, priority)} tone={tone} />;
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
}) {
  const project = useProjectContext();
  useEffect(() => {
    document.title = `${title}${project?.projectName ? ` - ${project.projectName}` : ''} - 银行版研发项目管理系统`;
  }, [title, project?.projectName]);
  return (
    <div className="page-header">
      {breadcrumbs && <div className="breadcrumbs">{breadcrumbs}</div>}
      <div className="page-header__row">
        <div>
          <h1 className="page-header__title">{title}</h1>
          {description && <div className="page-header__description">{description}</div>}
        </div>
        {actions && <div className="page-header__actions">{actions}</div>}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="state state--empty">
      <div className="state__icon" aria-hidden="true">
        ○
      </div>
      <p className="state__title">{title}</p>
      {description && <div className="state__description">{description}</div>}
      {action && <div className="state__action">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = '加载失败',
  action,
  description,
}: {
  error?: ApiError | Error | null;
  onRetry?: () => void;
  title?: string;
  action?: ReactNode;
  description?: ReactNode;
}) {
  const message = description ?? (error ? toSafeMessage(error) : '发生未知错误，请稍后重试');
  return (
    <div className="state state--error" role="alert">
      <div className="state__icon" aria-hidden="true">
        !
      </div>
      <p className="state__title">{title}</p>
      <p className="state__description">{message}</p>
      <div className="state__action">
        {onRetry && (
          <button type="button" className="btn btn--secondary" onClick={onRetry}>
            重试
          </button>
        )}
        {action}
      </div>
    </div>
  );
}

export function LoadingState({ label = '加载中…' }: { label?: string }) {
  return (
    <div className="state state--loading" role="status" aria-busy="true">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
  narrow?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  caption,
  empty,
  minWidth = 720,
}: {
  columns: Array<Column<T>>;
  rows: T[];
  getRowKey: (row: T) => string;
  caption: string;
  empty?: ReactNode;
  minWidth?: number;
}) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={`${caption}（可横向滚动）`}>
      <table className="data-table" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.className}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="data-table__empty">
                {empty ?? '暂无数据'}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={getRowKey(row)}>
                {columns.map((column) => (
                  <td key={column.key} className={column.className}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  ariaLabel = '分页',
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  ariaLabel?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className="pagination" aria-label={ariaLabel}>
      <span className="pagination__info">
        共 {total} 条，第 {page} / {totalPages} 页
      </span>
      <div className="pagination__controls">
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => onPageChange(1)}
          disabled={page <= 1}
        >
          首页
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          上一页
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
        >
          下一页
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => onPageChange(totalPages)}
          disabled={page >= totalPages}
        >
          末页
        </button>
        {onPageSizeChange && (
          <label className="pagination__size">
            每页
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              aria-label="每页条数"
            >
              {[10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            条
          </label>
        )}
      </div>
    </nav>
  );
}

export interface TabItem {
  key: string;
  label: string;
  count?: number;
}

export function Tabs({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: TabItem[];
  value: string;
  onChange: (key: string) => void;
  ariaLabel: string;
}) {
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const container = event.currentTarget.parentElement;
    if (!container) return;
    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const currentIndex = tabs.indexOf(event.currentTarget);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    const next = tabs[nextIndex];
    if (next) {
      next.focus();
      onChange(items[nextIndex]?.key ?? value);
    }
  };

  return (
    <div className="tabs" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={item.key === value}
          tabIndex={item.key === value ? 0 : -1}
          className={`tab ${item.key === value ? 'tab--active' : ''}`}
          onClick={() => onChange(item.key)}
          onKeyDown={handleKeyDown}
        >
          {item.label}
          {typeof item.count === 'number' && <span className="tab__count">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

export interface FieldA11y {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
  'aria-required'?: true;
}

export function fieldA11y(
  id: string,
  opts: { required?: boolean; error?: string; hint?: string } = {},
): FieldA11y {
  const describedBy: string[] = [];
  if (opts.hint) describedBy.push(`${id}-hint`);
  if (opts.error) describedBy.push(`${id}-error`);
  return {
    id,
    ...(opts.error ? { 'aria-invalid': true as const } : {}),
    ...(describedBy.length > 0 ? { 'aria-describedby': describedBy.join(' ') } : {}),
    ...(opts.required ? { 'aria-required': true as const } : {}),
  };
}

export function Field({
  id,
  label,
  required,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        {label}
        {required && (
          <span className="field__required" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="field__hint">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function ErrorSummary({
  errors,
  title = '请修正以下问题',
}: {
  errors: Record<string, string>;
  title?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const entries = Object.entries(errors);
  const signature = entries.map(([k, v]) => `${k}:${v}`).join('|');

  useEffect(() => {
    if (entries.length > 0) ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (entries.length === 0) return null;
  return (
    <div ref={ref} className="error-summary" role="alert" tabIndex={-1}>
      <p className="error-summary__title">{title}</p>
      <ul>
        {entries.map(([field, message]) => (
          <li key={field}>
            <a href={`#${field}`}>{message}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DescriptionList({ items }: { items: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="description-list">
      {items.map((item) => (
        <div key={item.label} className="description-list__item">
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ChartWithTable({
  title,
  summary,
  chart,
  table,
}: {
  title: string;
  summary: string;
  chart: ReactNode;
  table: { columns: string[]; rows: Array<Array<string | number>>; caption: string };
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <section className="chart-card" aria-label={title}>
      <div className="chart-card__header">
        <h3>{title}</h3>
        <div className="chart-card__views" role="group" aria-label={`${title} 视图切换`}>
          <button
            type="button"
            className={`btn btn--sm ${view === 'chart' ? 'btn--primary' : 'btn--secondary'}`}
            aria-pressed={view === 'chart'}
            onClick={() => setView('chart')}
          >
            图表
          </button>
          <button
            type="button"
            className={`btn btn--sm ${view === 'table' ? 'btn--primary' : 'btn--secondary'}`}
            aria-pressed={view === 'table'}
            onClick={() => setView('table')}
          >
            数据表
          </button>
        </div>
      </div>
      <p className="chart-card__summary">{summary}</p>
      {view === 'chart' ? (
        <div className="chart-card__chart" role="img" aria-label={summary}>
          {chart}
        </div>
      ) : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={`${title} 数据表（可横向滚动）`}>
          <table className="data-table">
            <caption className="sr-only">{table.caption}</caption>
            <thead>
              <tr>
                {table.columns.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function MaskedValue({
  entityType = 'user',
  entityId,
  field,
  masked,
  fieldLabel,
  allowCopy = true,
}: {
  entityType?: 'user';
  entityId: string;
  field: 'phone' | 'email' | 'employeeNo';
  masked: string;
  fieldLabel: string;
  allowCopy?: boolean;
}) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const { invalidateAll } = useResources();
  const { pushToast } = useToast();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'reveal' | 'copy' | null>(null);
  const [busy, setBusy] = useState(false);
  const reasonId = useId();
  const allowed =
    hasPermission(ctx, 'sensitive:view') && (ctx?.permissions.includes('admin:user') || ctx?.permissions.includes('sensitive:view'));

  const doReveal = async () => {
    if (!ctx) return;
    setBusy(true);
    try {
      const result = await dataSource.sensitive.reveal(ctx, entityType, entityId, field);
      setRevealed(result.value);
      setDialog(null);
      invalidateAll();
      pushToast(`已查看完整${fieldLabel}，本操作已写入审计记录`);
    } catch (error) {
      pushToast(toSafeMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const doCopy = async () => {
    if (!ctx || revealed === null) return;
    setBusy(true);
    try {
      await dataSource.sensitive.copy(ctx, entityType, entityId, field);
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(revealed);
      } catch {
        // 浏览器未授权剪贴板时仍已记录复制审计事件
      }
      setDialog(null);
      pushToast(`已复制完整${fieldLabel}，本操作已写入审计记录`);
    } catch (error) {
      pushToast(toSafeMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="masked-value">
      <span className="masked-value__value">{revealed ?? masked}</span>
      {revealed === null ? (
        <>
          <button
            type="button"
            className="btn btn--link btn--xs"
            onClick={() => setDialog('reveal')}
            disabled={!allowed}
            aria-describedby={!allowed ? reasonId : undefined}
          >
            查看完整值
          </button>
          {!allowed && (
            <span id={reasonId} className="inline-reason">
              当前身份无查看完整{fieldLabel}权限
            </span>
          )}
        </>
      ) : (
        <>
          {allowCopy && (
            <button type="button" className="btn btn--link btn--xs" onClick={() => setDialog('copy')}>
              复制
            </button>
          )}
          <button type="button" className="btn btn--link btn--xs" onClick={() => setRevealed(null)}>
            隐藏
          </button>
        </>
      )}
      <ConfirmDialog
        open={dialog === 'reveal'}
        title="查看完整敏感信息"
        confirmLabel="确认查看"
        busy={busy}
        onConfirm={doReveal}
        onCancel={() => setDialog(null)}
        auditNote="查看完整敏感信息将写入审计记录，且仅在当前页面临时展示。"
        description={`字段：${fieldLabel}。请确认确有业务需要。`}
      />
      <ConfirmDialog
        open={dialog === 'copy'}
        title="复制完整敏感信息"
        confirmLabel="确认复制"
        busy={busy}
        onConfirm={doCopy}
        onCancel={() => setDialog(null)}
        auditNote="复制完整敏感信息将写入审计记录。"
        description={`字段：${fieldLabel}。复制后请妥善保管，不要粘贴到不受控位置。`}
      />
    </span>
  );
}

export function ProjectLinks({ projectId }: { projectId: string }) {
  return <span>{projectId}</span>;
}

export function PermissionButton({
  allowed,
  reason,
  children,
  onClick,
  className = 'btn btn--primary',
  disabled = false,
  busy = false,
  type = 'button',
  ariaLabel,
}: {
  allowed: boolean;
  reason?: string;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  disabled?: boolean;
  busy?: boolean;
  type?: 'button' | 'submit';
  ariaLabel?: string;
}) {
  const id = useId();
  const isDisabled = disabled || busy || !allowed;
  return (
    <span className="permission-action">
      <button
        type={type}
        className={className}
        onClick={onClick}
        disabled={isDisabled}
        aria-label={ariaLabel}
        aria-describedby={!allowed ? `${id}-reason` : undefined}
      >
        {busy ? '处理中…' : children}
      </button>
      {!allowed && (
        <span id={`${id}-reason`} className="inline-reason">
          {reason || '当前身份无权执行该操作'}
        </span>
      )}
    </span>
  );
}
