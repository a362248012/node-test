import { Link, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { useResource } from '../../data-hooks/useResource';
import type { AuditExportRecord } from '../../domain/types';
import { formatDateTimeSeconds } from '../../domain/format';
import { useAuth } from '../../session/AuthProvider';
import {
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
} from '../../components/ui';
import { ForbiddenPage } from '../errors/Errors';

function filterText(record: AuditExportRecord): string {
  const entries = Object.entries(record.filter);
  if (entries.length === 0) return '全部授权审计记录';
  return entries.map(([key, value]) => `${key}=${value}`).join('；');
}

export default function AuditExportsPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize = Number(searchParams.get('pageSize') ?? '10') || 10;

  const resource = useResource(() => dataSource.audit.exports(ctx!, { page, pageSize }), [page, pageSize]);

  if (resource.error && resource.error.code === 'FORBIDDEN') {
    return <ForbiddenPage requiredName="审计导出记录查看权限" />;
  }

  return (
    <div className="page">
      <PageHeader
        title="审计导出记录"
        description="只读查看审计证据导出记录：导出人、导出时间、筛选条件、记录数、原因与文件名。导出记录不可修改或删除。"
        actions={
          <Link to="/admin/audit" className="btn btn--secondary">
            返回审计证据
          </Link>
        }
      />

      {resource.loading && !resource.data && <LoadingState label="正在加载导出记录…" />}
      {resource.error && !resource.data && (
        <ErrorState title="导出记录加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {resource.data && (
        <>
          {resource.data.items.length === 0 ? (
            <EmptyState title="暂无导出记录" description="执行审计证据导出后，将在此展示导出记录。" />
          ) : (
            <>
              <DataTable
                caption="审计导出记录（只读）"
                rows={resource.data.items}
                getRowKey={(row) => row.id}
                minWidth={1040}
                columns={[
                  { key: 'id', header: '导出编号', render: (row) => row.id },
                  { key: 'exporter', header: '导出人', render: (row) => row.exporterName },
                  { key: 'time', header: '导出时间', render: (row) => formatDateTimeSeconds(row.exportedAt) },
                  { key: 'format', header: '格式', render: (row) => row.format.toUpperCase() },
                  { key: 'filter', header: '筛选条件', render: (row) => filterText(row) },
                  { key: 'count', header: '记录数', render: (row) => row.recordCount },
                  { key: 'reason', header: '导出原因', render: (row) => row.reason },
                  { key: 'fileName', header: '文件名', render: (row) => <code>{row.fileName}</code> },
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
                ariaLabel="导出记录分页"
              />
            </>
          )}
          <p className="inline-reason">
            导出文件包含导出人、导出时间、筛选条件、记录数与记录内容；审计事件与导出内容不包含敏感字段明文或令牌。
          </p>
        </>
      )}
    </div>
  );
}
