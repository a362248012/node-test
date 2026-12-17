import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { useResource } from '../../data-hooks/useResource';
import {
  PROJECT_STATUS_LABELS,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import { useAuth } from '../../session/AuthProvider';
import {
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../../components/ui';

function ProjectSetDetailPanel({ setId }: { setId: string }) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const resource = useResource(() => dataSource.projectSets.get(ctx!, setId), [setId]);

  if (resource.loading && !resource.data) return <LoadingState label="正在加载项目集汇总…" />;
  if (resource.error && !resource.data) {
    return <ErrorState title="项目集加载失败" error={resource.error} onRetry={resource.reload} />;
  }
  if (!resource.data) return null;
  const detail = resource.data;
  return (
    <>
      <div className="info-grid">
        <section className="info-card">
          <h2>项目集信息</h2>
          <dl className="description-list">
            <div className="description-list__item">
              <dt>项目集</dt>
              <dd>
                {detail.code} {detail.name}
              </dd>
            </div>
            <div className="description-list__item">
              <dt>负责人</dt>
              <dd>{detail.managerName}</dd>
            </div>
            <div className="description-list__item">
              <dt>说明</dt>
              <dd>{detail.description}</dd>
            </div>
            <div className="description-list__item">
              <dt>成员项目</dt>
              <dd>
                共 {detail.projectCount} 个，其中当前身份可访问 {detail.accessibleProjectCount} 个
              </dd>
            </div>
          </dl>
        </section>
        <section className="info-card">
          <h2>跨项目只读汇总（授权范围内）</h2>
          <div className="metric-grid metric-grid--compact">
            <div className="metric-card">
              <span className="metric-card__label">需求</span>
              <strong className="metric-card__value">{detail.stats.requirements}</strong>
            </div>
            <div className="metric-card">
              <span className="metric-card__label">任务</span>
              <strong className="metric-card__value">{detail.stats.tasks}</strong>
            </div>
            <div className="metric-card">
              <span className="metric-card__label">缺陷</span>
              <strong className="metric-card__value">{detail.stats.defects}</strong>
            </div>
            <div className="metric-card">
              <span className="metric-card__label">投产/变更</span>
              <strong className="metric-card__value">{detail.stats.releases}</strong>
            </div>
          </div>
          <p className="inline-reason">汇总仅统计当前身份有权访问的成员项目，与各项目明细使用同一数据源。</p>
        </section>
      </div>

      <DataTable
        caption="项目集成员项目"
        rows={detail.projects}
        getRowKey={(row) => row.id}
        minWidth={640}
        columns={[
          {
            key: 'name',
            header: '项目',
            render: (row) =>
              row.accessible ? (
                <Link to={`/projects/${row.id}/overview`} className="cell-title">
                  {row.code} {row.name}
                </Link>
              ) : (
                <span className="cell-stack">
                  <span className="cell-title">{row.code} {row.name}</span>
                  <span className="inline-reason">无访问权限，不展示项目详情</span>
                </span>
              ),
          },
          {
            key: 'status',
            header: '项目状态',
            render: (row) => (
              <StatusBadge label={labelOf(PROJECT_STATUS_LABELS, row.status)} tone={projectStatusTone(row.status)} />
            ),
          },
          {
            key: 'access',
            header: '访问权限',
            render: (row) =>
              row.accessible ? (
                <span className="tag tag--success">可访问</span>
              ) : (
                <span className="tag tag--neutral">无访问权限</span>
              ),
          },
          {
            key: 'action',
            header: '操作',
            render: (row) =>
              row.accessible ? (
                <Link to={`/projects/${row.id}/overview`} className="btn btn--secondary btn--sm">
                  进入项目
                </Link>
              ) : (
                <button type="button" className="btn btn--secondary btn--sm" disabled title="当前身份无权访问该项目">
                  不可进入
                </button>
              ),
          },
        ]}
      />
    </>
  );
}

export default function ProjectSetsPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const setsResource = useResource(() => dataSource.projectSets.list(ctx!), []);
  const requestedId = searchParams.get('setId') ?? '';
  const sets = setsResource.data ?? [];
  const activeId = sets.some((set) => set.id === requestedId) ? requestedId : (sets[0]?.id ?? '');

  useEffect(() => {
    if (activeId && activeId !== requestedId) {
      const next = new URLSearchParams(searchParams);
      next.set('setId', activeId);
      setSearchParams(next, { replace: true });
    }
  }, [activeId, requestedId, searchParams, setSearchParams]);

  return (
    <div className="page">
      <PageHeader
        title="项目集协作"
        description="阶段 1 最小能力：项目集入口与切换、成员项目列表、跨项目只读汇总。不扩展为完整项目组合管理，不提供预算、资源池或跨项目排期编辑。"
      />
      {setsResource.loading && !setsResource.data && <LoadingState label="正在加载项目集…" />}
      {setsResource.error && !setsResource.data && (
        <ErrorState title="项目集列表加载失败" error={setsResource.error} onRetry={setsResource.reload} />
      )}
      {setsResource.data && sets.length === 0 && (
        <EmptyState title="暂无可访问的项目集" description="当前身份未被授权访问任何项目集。" />
      )}
      {sets.length > 0 && (
        <>
          <div className="filter-card">
            <div className="filter-grid">
              <label className="field" htmlFor="project-set-select">
                <span className="field__label">切换项目集</span>
                <select
                  id="project-set-select"
                  value={activeId}
                  onChange={(event) => {
                    const next = new URLSearchParams(searchParams);
                    next.set('setId', event.target.value);
                    setSearchParams(next, { replace: true });
                  }}
                >
                  {sets.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.code} {set.name}（{set.accessibleProjectCount}/{set.projectCount} 个可访问项目）
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="inline-reason">项目集与成员项目按当前身份授权范围裁剪；无权限项目仅显示不可进入状态，不出现死链。</p>
          </div>
          {activeId && <ProjectSetDetailPanel setId={activeId} />}
        </>
      )}
    </div>
  );
}
