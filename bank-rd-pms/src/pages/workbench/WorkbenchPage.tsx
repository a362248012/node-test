import { Link } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { WorkbenchCardKey } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  DATA_SCOPE_LABELS,
  PROJECT_STATUS_LABELS,
  RELEASE_KIND_LABELS,
  TASK_STATUS_LABELS,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import { hasPermission } from '../../domain/permissions';
import { useAuth } from '../../session/AuthProvider';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  PriorityBadge,
  SeverityBadge,
  StatusBadge,
} from '../../components/ui';
import { taskStatusTone } from '../../domain/format';

function WorkbenchCardPanel({
  cardKey,
  title,
  link,
  linkLabel,
  accent,
}: {
  cardKey: WorkbenchCardKey;
  title: string;
  link?: string;
  linkLabel?: string;
  accent: string;
}) {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const resource = useResource(() => dataSource.workbench.card(ctx!, cardKey), [cardKey]);

  return (
    <section className={`workbench-card workbench-card--${accent}`} aria-label={title}>
      <header className="workbench-card__header">
        <h2>{resource.data?.title ?? title}</h2>
        {resource.data && <span className="workbench-card__count" aria-label={`共 ${resource.data.count} 条`}>{resource.data.count}</span>}
      </header>
      <div className="workbench-card__body">
        {resource.loading && !resource.data && <LoadingState label="卡片加载中…" />}
        {resource.error && !resource.data && (
          <ErrorState title={`${title}加载失败`} error={resource.error} onRetry={resource.reload} />
        )}
        {resource.data && resource.data.count === 0 && (
          <EmptyState title="暂无数据" description="当前范围内没有需要处理的事项。" />
        )}
        {resource.data && resource.data.count > 0 && (
          <ul className="workbench-list">
            {resource.data.key === 'todo' &&
              resource.data.items.map((item) => (
                <li key={item.id}>
                  <Link to={`/approvals/${item.id}`} className="workbench-list__title">
                    {item.requestTitle}
                  </Link>
                  <span className="workbench-list__meta">
                    {item.projectName} · {labelOf(RELEASE_KIND_LABELS, item.requestKind)} · 提交于{' '}
                    {item.submittedAt?.slice(0, 10) ?? '—'}
                  </span>
                </li>
              ))}
            {resource.data.key === 'tasks' &&
              resource.data.items.map((item) => (
                <li key={item.id}>
                  <Link to={`/projects/${item.projectId}/tasks/${item.id}`} className="workbench-list__title">
                    {item.title}
                  </Link>
                  <span className="workbench-list__meta">
                    <StatusBadge label={labelOf(TASK_STATUS_LABELS, item.status)} tone={taskStatusTone(item.status)} />
                    {item.overdue && <span className="tag tag--danger">已逾期</span>}
                    <span>截止 {item.dueDate ?? '—'}</span>
                  </span>
                </li>
              ))}
            {resource.data.key === 'defects' &&
              resource.data.items.map((item) => (
                <li key={item.id}>
                  <Link to={`/projects/${item.projectId}/defects/${item.id}`} className="workbench-list__title">
                    {item.title}
                  </Link>
                  <span className="workbench-list__meta">
                    <SeverityBadge severity={item.severity} />
                    {item.overdue && <span className="tag tag--danger">已逾期</span>}
                    <span>截止 {item.dueDate ?? '—'}</span>
                  </span>
                </li>
              ))}
            {resource.data.key === 'projects' &&
              resource.data.items.map((item) => (
                <li key={item.id}>
                  <Link to={`/projects/${item.id}/overview`} className="workbench-list__title">
                    {item.code} {item.name}
                  </Link>
                  <span className="workbench-list__meta">
                    <StatusBadge
                      label={labelOf(PROJECT_STATUS_LABELS, item.status)}
                      tone={projectStatusTone(item.status)}
                    />
                    <span>{item.memberCount} 名成员</span>
                    <span>{item.setNames.join('、') || '未加入项目集'}</span>
                  </span>
                </li>
              ))}
            {resource.data.key === 'risks' &&
              resource.data.items.map((item) => (
                <li key={item.id}>
                  <Link to={item.link} className="workbench-list__title">
                    {item.label}
                  </Link>
                  <span className="workbench-list__meta">
                    <StatusBadge
                      label={
                        item.kind === 'overdue'
                          ? '逾期'
                          : item.kind === 'blocked'
                            ? '阻塞'
                            : item.kind === 'critical-defect'
                              ? '严重缺陷'
                              : '高风险审批'
                      }
                      tone={item.kind === 'blocked' || item.kind === 'critical-defect' ? 'danger' : 'warning'}
                    />
                    <span>{item.detail}</span>
                  </span>
                </li>
              ))}
          </ul>
        )}
      </div>
      {link && (
        <footer className="workbench-card__footer">
          <Link to={link}>{linkLabel ?? '查看全部'}</Link>
        </footer>
      )}
    </section>
  );
}

export default function WorkbenchPage() {
  const { ctx } = useAuth();
  if (!ctx) return null;
  const canApprove = hasPermission(ctx, 'approval:view');
  const canTask = hasPermission(ctx, 'task:view');
  const canDefect = hasPermission(ctx, 'defect:view');
  const canProject = hasPermission(ctx, 'project:view');

  return (
    <div className="page">
      <PageHeader
        title="工作台"
        description={
          <>
            当前身份：{ctx.displayName}（{ctx.roleNames.join('、')}） · 数据范围：
            {labelOf(DATA_SCOPE_LABELS, ctx.dataScope)}。卡片与对应列表使用同一 Mock/接口数据源与同一统计口径；每张卡片独立加载、
            独立失败重试。
          </>
        }
      />
      <div className="workbench-grid">
        {canApprove && (
          <WorkbenchCardPanel
            cardKey="todo"
            title="待我审批"
            link="/approvals?tab=pending"
            linkLabel="进入审批中心"
            accent="blue"
          />
        )}
        {canTask && (
          <WorkbenchCardPanel
            cardKey="tasks"
            title="分配给我的任务"
            link="/projects"
            linkLabel="前往项目空间"
            accent="teal"
          />
        )}
        {canDefect && (
          <WorkbenchCardPanel
            cardKey="defects"
            title="分配给我的缺陷"
            link="/projects"
            linkLabel="前往项目空间"
            accent="amber"
          />
        )}
        {canProject && (
          <WorkbenchCardPanel
            cardKey="projects"
            title="我的项目"
            link="/projects"
            linkLabel="查看全部项目"
            accent="indigo"
          />
        )}
        {canProject && (
          <WorkbenchCardPanel
            cardKey="risks"
            title="风险与逾期提示"
            link="/projects"
            linkLabel="前往项目处理"
            accent="red"
          />
        )}
      </div>
      <p className="inline-reason">
        提示：工作台为演示数据聚合视图；权限与数据范围由服务层按当前会话解析，单张卡片失败不会影响其他卡片。
      </p>
    </div>
  );
}
