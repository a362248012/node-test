import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { useResource } from '../../data-hooks/useResource';
import {
  AUDIT_RESULT_LABELS,
  auditActionLabel,
  auditResultTone,
  formatDateTimeSeconds,
  labelOf,
} from '../../domain/format';
import { OBJECT_TYPE_LABELS, objectTypeLabel } from '../../domain/auditCsv';
import { useAuth } from '../../session/AuthProvider';
import {
  DescriptionList,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';

export default function AuditDetailPage() {
  const { eventId = '' } = useParams<{ eventId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const resource = useResource(() => dataSource.audit.get(ctx!, eventId), [eventId]);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="审计证据查看权限" />;
  }
  if (resource.loading && !resource.data) return <LoadingState label="正在加载审计证据详情…" />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="无法打开审计证据"
        error={resource.error}
        onRetry={resource.reload}
        action={
          <Link to="/admin/audit" className="btn btn--secondary">
            返回审计证据列表
          </Link>
        }
      />
    );
  }

  const { event, related } = resource.data;
  const detailEntries = Object.entries(event.detail ?? {});

  return (
    <div className="page">
      <PageHeader
        title="审计证据详情"
        breadcrumbs={<Link to="/admin/audit">← 返回审计证据列表</Link>}
        description={`${event.id} · 只读审计记录；不可编辑或删除。`}
      />

      <div className="info-grid">
        <section className="info-card">
          <h2>结构化字段</h2>
          <div className="button-row">
            <StatusBadge label={labelOf(AUDIT_RESULT_LABELS, event.result)} tone={auditResultTone(event.result)} />
            <span className="tag tag--neutral">只读</span>
          </div>
          <DescriptionList
            items={[
              { label: '事件编号', value: event.id },
              { label: '时间', value: formatDateTimeSeconds(event.at) },
              { label: '操作人', value: `${event.actorName}（${event.actorRole}）` },
              {
                label: '动作',
                value: (
                  <span>
                    {auditActionLabel(event.action)}（<code>{event.action}</code>）
                  </span>
                ),
              },
              {
                label: '对象',
                value: `${objectTypeLabel(event.objectType)}（${event.objectType}）· ${event.objectId} · ${event.objectLabel}`,
              },
              { label: '项目', value: event.projectId ?? '—' },
              { label: '摘要', value: event.summary },
              ...detailEntries.map(([key, value]) => ({ label: `明细 ${key}`, value })),
            ]}
          />
        </section>

        <section className="info-card">
          <h2>同对象时间线（{related.length}）</h2>
          <p className="inline-reason">
            展示同一对象类型与对象编号的其他审计事件（最多 20 条），用于只读追溯。
          </p>
          {related.length === 0 ? (
            <p className="inline-reason">该对象暂无其他审计事件。</p>
          ) : (
            <ol className="timeline">
              {related.map((item) => (
                <li key={item.id} className="timeline__item">
                  <span className="timeline__time">{formatDateTimeSeconds(item.at)}</span>
                  <span className="timeline__body">
                    <Link to={`/admin/audit/${item.id}`}>
                      <strong>
                        {auditActionLabel(item.action)}（{item.id}）
                      </strong>
                    </Link>
                    <span className="timeline__meta">
                      {item.actorName}（{item.actorRole}）· {labelOf(AUDIT_RESULT_LABELS, item.result)} · {item.summary}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="info-card">
        <h2>对象类型说明</h2>
        <p className="inline-reason">
          {Object.entries(OBJECT_TYPE_LABELS)
            .map(([key, label]) => `${label}（${key}）`)
            .join('、')}
        </p>
        <p className="inline-reason">
          审计记录不包含敏感字段明文、口令或令牌；导出 CSV 仅包含脱敏字段并做公式注入防护。
        </p>
      </section>
    </div>
  );
}
