import { Link, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { useResource } from '../../data-hooks/useResource';
import {
  PROJECT_ROLE_LABELS,
  PROJECT_STATUS_LABELS,
  formatPercent,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import { hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import { useProjectContext } from '../../hooks/useProjectContext';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../../components/ui';

export default function ProjectOverviewPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const projectCtx = useProjectContext();

  const reportResource = useResource(
    () => dataSource.reports.summary(ctx!, { projectId }),
    [projectId],
  );
  const membersResource = useResource(() => dataSource.projects.members(ctx!, projectId), [projectId]);

  const quickLinks = [
    { to: 'requirements', label: '需求', desc: '需求列表、验收口径与关联追踪', perm: 'requirement:view' },
    { to: 'plans', label: '计划/迭代', desc: '迭代时间范围、目标与进度', perm: 'plan:view' },
    { to: 'tasks', label: '任务', desc: '表格/看板、指派、逾期与阻塞', perm: 'task:view' },
    { to: 'defects', label: '缺陷', desc: '严重程度、流转与关联测试执行', perm: 'defect:view' },
    { to: 'testing', label: '测试', desc: '测试用例、执行记录与失败建缺陷', perm: 'test:view' },
    { to: 'releases', label: '投产/变更', desc: '投产单/变更单与审批流转', perm: 'release:view' },
    { to: 'members', label: '成员', desc: '项目成员、项目角色与脱敏联系方式', perm: 'project:view' },
    { to: 'settings', label: '设置', desc: '项目基本信息与基础配置', perm: 'project:view' },
  ].filter((item) => hasPermission(ctx, item.perm));

  return (
    <div className="page">
      <PageHeader
        title="项目概览"
        description="项目状态、成员角色、关键统计与快捷入口。统计与项目内列表、工作台和报表使用同一数据源与筛选口径。"
      />

      {reportResource.loading && !reportResource.data && <LoadingState label="正在加载项目统计…" />}
      {reportResource.error && !reportResource.data && (
        <ErrorState title="项目统计加载失败" error={reportResource.error} onRetry={reportResource.reload} />
      )}

      {reportResource.data && !reportResource.data.hasData && (
        <EmptyState
          title="该项目暂无业务数据"
          description="可以通过下方入口查看项目成员与设置，或在有权限时创建需求、计划与任务。"
        />
      )}

      {reportResource.data && reportResource.data.hasData && (
        <>
          <div className="metric-grid">
            <Link to={`/projects/${projectId}/requirements`} className="metric-card metric-card--link">
              <span className="metric-card__label">需求总数</span>
              <strong className="metric-card__value">{reportResource.data.requirements.total}</strong>
              <span className="metric-card__hint">开发中/测试中/待评审等状态见需求列表</span>
            </Link>
            <Link to={`/projects/${projectId}/tasks`} className="metric-card metric-card--link">
              <span className="metric-card__label">任务总数</span>
              <strong className="metric-card__value">{reportResource.data.tasks.total}</strong>
              <span className="metric-card__hint">
                完成率 {formatPercent(reportResource.data.tasks.completionRate)} · 逾期 {reportResource.data.tasks.overdue}{' '}
                · 阻塞 {reportResource.data.tasks.blocked}
              </span>
            </Link>
            <Link to={`/projects/${projectId}/defects`} className="metric-card metric-card--link">
              <span className="metric-card__label">缺陷总数</span>
              <strong className="metric-card__value">{reportResource.data.defects.total}</strong>
              <span className="metric-card__hint">
                未关闭 {reportResource.data.defects.open} · 逾期 {reportResource.data.defects.overdue}
              </span>
            </Link>
            <Link to={`/projects/${projectId}/testing`} className="metric-card metric-card--link">
              <span className="metric-card__label">测试执行</span>
              <strong className="metric-card__value">{reportResource.data.testing.executions}</strong>
              <span className="metric-card__hint">
                用例 {reportResource.data.testing.cases} · 通过率 {formatPercent(reportResource.data.testing.passRate)}
              </span>
            </Link>
            <Link to={`/projects/${projectId}/releases`} className="metric-card metric-card--link">
              <span className="metric-card__label">投产/变更</span>
              <strong className="metric-card__value">{reportResource.data.releases.total}</strong>
              <span className="metric-card__hint">待审批 {reportResource.data.releases.pendingApprovals}</span>
            </Link>
          </div>

          <section className="info-card">
            <h2>项目状态</h2>
            <div className="button-row">
              {projectCtx && (
                <StatusBadge
                  label={labelOf(PROJECT_STATUS_LABELS, projectCtx.project.status)}
                  tone={projectStatusTone(projectCtx.project.status)}
                />
              )}
              <span className="inline-reason">
                范围：{reportResource.data.scopeLabel}；统计口径与项目内各列表一致。
              </span>
            </div>
            {projectCtx && (
              <dl className="description-list">
                <div className="description-list__item">
                  <dt>项目说明</dt>
                  <dd>{projectCtx.project.description}</dd>
                </div>
                <div className="description-list__item">
                  <dt>计划周期</dt>
                  <dd>
                    {projectCtx.project.startDate} ~ {projectCtx.project.endDate}
                  </dd>
                </div>
                <div className="description-list__item">
                  <dt>所属项目集</dt>
                  <dd>{projectCtx.project.setNames.join('、') || '—'}</dd>
                </div>
              </dl>
            )}
          </section>
        </>
      )}

      <section className="info-card">
        <h2>快捷入口</h2>
        <div className="quick-grid">
          {quickLinks.map((item) => (
            <Link key={item.to} to={`/projects/${projectId}/${item.to}`} className="quick-card">
              <strong>{item.label}</strong>
              <span>{item.desc}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="info-card">
        <div className="section-header">
          <h2>项目成员</h2>
          <Link to={`/projects/${projectId}/members`} className="btn btn--link">
            查看全部成员
          </Link>
        </div>
        {membersResource.loading && !membersResource.data && <LoadingState label="正在加载成员…" />}
        {membersResource.error && !membersResource.data && (
          <ErrorState title="成员加载失败" error={membersResource.error} onRetry={membersResource.reload} />
        )}
        {membersResource.data && membersResource.data.length === 0 && (
          <EmptyState title="暂无项目成员" description="当前项目尚未配置成员。" />
        )}
        {membersResource.data && membersResource.data.length > 0 && (
          <>
            <ul className="member-chip-list">
              {membersResource.data.slice(0, 8).map((member) => (
                <li key={member.userId} className="member-chip">
                  <span className="member-chip__name">{member.name}</span>
                  <span className="member-chip__role">{labelOf(PROJECT_ROLE_LABELS, member.projectRole)}</span>
                  <span className="member-chip__meta">{member.orgName}</span>
                </li>
              ))}
            </ul>
            {membersResource.data.length > 8 && (
              <p className="inline-reason">仅展示前 8 名成员，共 {membersResource.data.length} 名。</p>
            )}
            <p className="inline-reason">
              项目负责人：
              {membersResource.data
                .filter((m) => m.projectRole === 'project_manager')
                .map((m) => m.name)
                .join('、') || '—'}
              。成员敏感联系方式默认脱敏，需授权并确认后查看。
            </p>
          </>
        )}
      </section>
    </div>
  );
}
