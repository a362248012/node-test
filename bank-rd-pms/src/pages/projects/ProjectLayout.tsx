import { NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import { useResource } from '../../data-hooks/useResource';
import { useAuth } from '../../session/AuthProvider';
import { ProjectContext } from '../../hooks/useProjectContext';
import {
  PROJECT_ROLE_LABELS,
  PROJECT_STATUS_LABELS,
  labelOf,
  projectStatusTone,
} from '../../domain/format';
import { ErrorState, LoadingState, StatusBadge } from '../../components/ui';

const PROJECT_MODULES = [
  { key: 'overview', label: '概览' },
  { key: 'requirements', label: '需求' },
  { key: 'plans', label: '计划/迭代' },
  { key: 'tasks', label: '任务' },
  { key: 'defects', label: '缺陷' },
  { key: 'testing', label: '测试' },
  { key: 'releases', label: '投产/变更' },
  { key: 'members', label: '成员' },
  { key: 'settings', label: '设置' },
];

export default function ProjectLayout() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const navigate = useNavigate();
  const location = useLocation();

  const projectResource = useResource(
    () => dataSource.projects.get(ctx!, projectId),
    [projectId],
  );
  const projectsResource = useResource(
    () => dataSource.projects.list(ctx!, { page: 1, pageSize: 50 }),
    [],
  );

  if (projectResource.loading && !projectResource.data) {
    return <LoadingState label="正在加载项目上下文…" />;
  }
  if (projectResource.error || !projectResource.data) {
    return (
      <ErrorState
        title="无法打开项目"
        error={projectResource.error}
        onRetry={projectResource.reload}
        action={
          <a className="btn btn--secondary" href="#/projects">
            返回项目列表
          </a>
        }
      />
    );
  }

  const project = projectResource.data;
  const segments = location.pathname.split('/').filter(Boolean);
  const currentModule = segments[2] && PROJECT_MODULES.some((m) => m.key === segments[2]) ? segments[2] : 'overview';

  const handleSwitch = (nextProjectId: string) => {
    if (!nextProjectId || nextProjectId === projectId) return;
    navigate(`/projects/${nextProjectId}/${currentModule}`);
  };

  return (
    <ProjectContext.Provider value={{ projectId, projectName: project.name, project }}>
      <div className="project-layout">
        <div className="project-context">
          <div className="breadcrumbs" aria-label="面包屑">
            <a href="#/projects">项目</a>
            <span aria-hidden="true"> / </span>
            <span>{project.name}</span>
          </div>
          <div className="project-context__row">
            <div className="project-context__main">
              <span className="project-context__name">{project.name}</span>
              <span className="project-context__code">{project.code}</span>
              <StatusBadge
                label={labelOf(PROJECT_STATUS_LABELS, project.status)}
                tone={projectStatusTone(project.status)}
              />
              <span className="project-context__meta">
                我的项目角色：
                {project.myProjectRole ? labelOf(PROJECT_ROLE_LABELS, project.myProjectRole) : '项目集授权只读'}
              </span>
              {project.setNames.length > 0 && (
                <span className="project-context__meta">所属项目集：{project.setNames.join('、')}</span>
              )}
            </div>
            <label className="project-switcher">
              <span>切换项目</span>
              <select
                value={projectId}
                onChange={(event) => handleSwitch(event.target.value)}
                aria-label="切换项目"
              >
                {projectId && !projectsResource.data?.items.some((p) => p.id === projectId) && (
                  <option value={projectId}>{project.name}</option>
                )}
                {(projectsResource.data?.items ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <nav className="project-nav" aria-label="项目次级导航">
            {PROJECT_MODULES.map((module) => (
              <NavLink
                key={module.key}
                to={`/projects/${projectId}/${module.key}`}
                className={({ isActive }) => `project-nav__link ${isActive ? 'project-nav__link--active' : ''}`}
              >
                {module.label}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="project-layout__content">
          <Outlet />
        </div>
      </div>
    </ProjectContext.Provider>
  );
}
