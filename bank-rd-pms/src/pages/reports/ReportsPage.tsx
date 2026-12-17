import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDataSource } from '../../data/DataSourceContext';
import type { ReportQuery } from '../../data/contracts';
import { useResource } from '../../data-hooks/useResource';
import {
  DEFECT_SEVERITY_LABELS,
  DEFECT_STATUS_LABELS,
  PLAN_STATUS_LABELS,
  PRIORITY_LABELS,
  RELEASE_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  formatHours,
  formatPercent,
  labelOf,
} from '../../domain/format';
import { useAuth } from '../../session/AuthProvider';
import {
  ChartWithTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  fieldA11y,
} from '../../components/ui';

interface BarDatum {
  label: string;
  value: number;
}

function BarChart({ data, total }: { data: BarDatum[]; total: number }) {
  return (
    <ul className="bar-chart">
      {data.map((item) => {
        const percent = total > 0 ? Math.round((item.value / total) * 1000) / 10 : 0;
        return (
          <li key={item.label} className="bar-chart__row">
            <span className="bar-chart__label">{item.label}</span>
            <span className="bar-chart__track">
              <span className="bar-chart__fill" style={{ width: `${percent}%` }} />
            </span>
            <span className="bar-chart__value">
              {item.value}（{percent}%）
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function toBars(counts: Record<string, number>, labels: Record<string, string>): BarDatum[] {
  return Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => ({ label: labels[key] ?? key, value }));
}

export default function ReportsPage() {
  const { ctx } = useAuth();
  const dataSource = useDataSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') ?? '';
  const projectSetId = searchParams.get('projectSetId') ?? '';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';

  const scopeValue = projectId ? `project:${projectId}` : projectSetId ? `set:${projectSetId}` : 'all';
  const [form, setForm] = useState({ scope: scopeValue, from, to });

  useEffect(() => {
    setForm({ scope: scopeValue, from, to });
  }, [scopeValue, from, to]);

  const query: ReportQuery = {
    ...(projectId ? { projectId } : {}),
    ...(!projectId && projectSetId ? { projectSetId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
  const resource = useResource(
    () => dataSource.reports.summary(ctx!, query),
    [projectId, projectSetId, from, to],
  );
  const projectsResource = useResource(() => dataSource.projects.list(ctx!, { page: 1, pageSize: 50 }), []);
  const setsResource = useResource(() => dataSource.projectSets.list(ctx!), []);

  const hasFilters = Boolean(projectId || projectSetId || from || to);

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.scope.startsWith('project:')) next.projectId = form.scope.slice('project:'.length);
    else if (form.scope.startsWith('set:')) next.projectSetId = form.scope.slice('set:'.length);
    if (form.from) next.from = form.from;
    if (form.to) next.to = form.to;
    setSearchParams(next);
  };

  const clear = () => {
    setForm({ scope: 'all', from: '', to: '' });
    setSearchParams({});
  };

  const summary = resource.data;

  const requirementChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="需求状态分布"
        summary={`需求共 ${summary.requirements.total} 条；${toBars(summary.requirements.byStatus, REQUIREMENT_STATUS_LABELS)
          .map((item) => `${item.label} ${item.value} 条`)
          .join('、') || '暂无分布数据'}。`}
        chart={<BarChart data={toBars(summary.requirements.byStatus, REQUIREMENT_STATUS_LABELS)} total={summary.requirements.total} />}
        table={{
          caption: '需求状态分布数据表',
          columns: ['状态', '数量'],
          rows: Object.entries(summary.requirements.byStatus).map(([key, value]) => [
            labelOf(REQUIREMENT_STATUS_LABELS, key),
            value,
          ]),
        }}
      />
    );
  }, [summary]);

  const priorityChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="需求优先级分布"
        summary={`需求共 ${summary.requirements.total} 条；${toBars(summary.requirements.byPriority, PRIORITY_LABELS)
          .map((item) => `${item.label} ${item.value} 条`)
          .join('、') || '暂无分布数据'}。`}
        chart={<BarChart data={toBars(summary.requirements.byPriority, PRIORITY_LABELS)} total={summary.requirements.total} />}
        table={{
          caption: '需求优先级分布数据表',
          columns: ['优先级', '数量'],
          rows: Object.entries(summary.requirements.byPriority).map(([key, value]) => [
            labelOf(PRIORITY_LABELS, key),
            value,
          ]),
        }}
      />
    );
  }, [summary]);

  const planChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="计划/迭代状态分布"
        summary={`计划/迭代共 ${summary.plans.total} 个；${toBars(summary.plans.byStatus, PLAN_STATUS_LABELS)
          .map((item) => `${item.label} ${item.value} 个`)
          .join('、') || '暂无分布数据'}。`}
        chart={<BarChart data={toBars(summary.plans.byStatus, PLAN_STATUS_LABELS)} total={summary.plans.total} />}
        table={{
          caption: '计划状态分布数据表',
          columns: ['状态', '数量'],
          rows: Object.entries(summary.plans.byStatus).map(([key, value]) => [
            labelOf(PLAN_STATUS_LABELS, key),
            value,
          ]),
        }}
      />
    );
  }, [summary]);

  const taskChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="任务状态分布"
        summary={`任务共 ${summary.tasks.total} 条，完成率 ${formatPercent(summary.tasks.completionRate)}，逾期 ${summary.tasks.overdue} 条，阻塞 ${summary.tasks.blocked} 条。`}
        chart={<BarChart data={toBars(summary.tasks.byStatus, TASK_STATUS_LABELS)} total={summary.tasks.total} />}
        table={{
          caption: '任务状态分布数据表',
          columns: ['状态', '数量'],
          rows: Object.entries(summary.tasks.byStatus).map(([key, value]) => [
            labelOf(TASK_STATUS_LABELS, key),
            value,
          ]),
        }}
      />
    );
  }, [summary]);

  const defectChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="缺陷严重程度分布"
        summary={`缺陷共 ${summary.defects.total} 条，未关闭 ${summary.defects.open} 条，逾期 ${summary.defects.overdue} 条。`}
        chart={<BarChart data={toBars(summary.defects.bySeverity, DEFECT_SEVERITY_LABELS)} total={summary.defects.total} />}
        table={{
          caption: '缺陷严重程度分布数据表',
          columns: ['严重程度', '数量'],
          rows: Object.entries(summary.defects.bySeverity).map(([key, value]) => [
            labelOf(DEFECT_SEVERITY_LABELS, key),
            value,
          ]),
        }}
      />
    );
  }, [summary]);

  const testChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="测试执行结果分布"
        summary={`测试执行共 ${summary.testing.executions} 次（通过 ${summary.testing.passed}、失败 ${summary.testing.failed}、阻塞 ${summary.testing.blocked}），通过率 ${formatPercent(summary.testing.passRate)}；测试用例 ${summary.testing.cases} 个。`}
        chart={
          <BarChart
            data={[
              { label: '通过', value: summary.testing.passed },
              { label: '失败', value: summary.testing.failed },
              { label: '阻塞', value: summary.testing.blocked },
            ]}
            total={summary.testing.executions}
          />
        }
        table={{
          caption: '测试执行结果数据表',
          columns: ['结果', '数量'],
          rows: [
            ['通过', summary.testing.passed],
            ['失败', summary.testing.failed],
            ['阻塞', summary.testing.blocked],
          ],
        }}
      />
    );
  }, [summary]);

  const releaseChart = useMemo(() => {
    if (!summary) return null;
    return (
      <ChartWithTable
        title="投产/变更状态分布"
        summary={`投产/变更共 ${summary.releases.total} 条，待审批 ${summary.releases.pendingApprovals} 条，已通过（含已实施）${summary.releases.approved} 条，已驳回 ${summary.releases.rejected} 条，平均审批时长 ${formatHours(summary.releases.avgApprovalHours)}。`}
        chart={<BarChart data={toBars(summary.releases.byStatus, RELEASE_STATUS_LABELS)} total={summary.releases.total} />}
        table={{
          caption: '投产变更状态分布数据表',
          columns: ['状态', '数量'],
          rows: Object.entries(summary.releases.byStatus).map(([key, value]) => [
            labelOf(RELEASE_STATUS_LABELS, key),
            value,
          ]),
        }}
      />
    );
  }, [summary]);

  return (
    <div className="page">
      <PageHeader
        title="报表统计"
        description="按授权项目/项目集与时间范围展示需求、计划、任务、缺陷、测试与投产/审批指标。所有数字与明细列表使用同一数据源和统计口径；无数据时不显示零值图表或假趋势。"
      />

      <form className="filter-card" onSubmit={apply} aria-label="报表筛选">
        <div className="filter-grid">
          <Field id="report-scope" label="统计范围">
            <select
              {...fieldA11y('report-scope')}
              value={form.scope}
              onChange={(event) => setForm((f) => ({ ...f, scope: event.target.value }))}
            >
              <option value="all">全部授权项目</option>
              {(projectsResource.data?.items ?? []).length > 0 && (
                <optgroup label="按项目">
                  {(projectsResource.data?.items ?? []).map((project) => (
                    <option key={project.id} value={`project:${project.id}`}>
                      {project.code} {project.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {(setsResource.data ?? []).length > 0 && (
                <optgroup label="按项目集">
                  {(setsResource.data ?? []).map((set) => (
                    <option key={set.id} value={`set:${set.id}`}>
                      {set.code} {set.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          <Field id="report-from" label="开始日期" error={undefined}>
            <input
              {...fieldA11y('report-from')}
              type="date"
              value={form.from}
              onChange={(event) => setForm((f) => ({ ...f, from: event.target.value }))}
            />
          </Field>
          <Field id="report-to" label="结束日期">
            <input
              {...fieldA11y('report-to')}
              type="date"
              value={form.to}
              onChange={(event) => setForm((f) => ({ ...f, to: event.target.value }))}
            />
          </Field>
        </div>
        <div className="filter-actions">
          <button type="submit" className="btn btn--primary">
            应用筛选
          </button>
          <button type="button" className="btn btn--secondary" onClick={clear}>
            清除筛选
          </button>
        </div>
        <p className="inline-reason">
          时间归属：需求/计划/任务/缺陷/投产按创建时间；测试执行按执行时间；平均审批时长按审批完成时间与提交时间之差计算。
        </p>
      </form>

      {resource.loading && !resource.data && <LoadingState label="正在生成报表汇总…" />}
      {resource.error && !resource.data && (
        <ErrorState title="报表加载失败" error={resource.error} onRetry={resource.reload} />
      )}

      {summary && (
        <>
          <div className="result-summary">
            <span>
              范围：{summary.scopeLabel}
              {summary.from || summary.to
                ? ` · 时间：${summary.from ?? '不限'} ~ ${summary.to ?? '不限'}`
                : ' · 时间：不限'}
            </span>
          </div>
          {!summary.hasData ? (
            <EmptyState
              title="该范围内暂无数据"
              description="当前筛选范围内没有需求、计划、任务、缺陷、测试或投产记录。为避免误导，不显示零值图表或假趋势。"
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
              <div className="metric-grid">
                <div className="metric-card">
                  <span className="metric-card__label">需求总数</span>
                  <strong className="metric-card__value">{summary.requirements.total}</strong>
                  <span className="metric-card__hint">按创建时间与授权范围统计</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">任务完成率</span>
                  <strong className="metric-card__value">{formatPercent(summary.tasks.completionRate)}</strong>
                  <span className="metric-card__hint">
                    共 {summary.tasks.total} 条 · 逾期 {summary.tasks.overdue} · 阻塞 {summary.tasks.blocked}
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">缺陷未关闭</span>
                  <strong className="metric-card__value">{summary.defects.open}</strong>
                  <span className="metric-card__hint">共 {summary.defects.total} 条 · 逾期 {summary.defects.overdue}</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">测试通过率</span>
                  <strong className="metric-card__value">{formatPercent(summary.testing.passRate)}</strong>
                  <span className="metric-card__hint">
                    执行 {summary.testing.executions} 次 · 用例 {summary.testing.cases} 个
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">投产/变更待审批</span>
                  <strong className="metric-card__value">{summary.releases.pendingApprovals}</strong>
                  <span className="metric-card__hint">共 {summary.releases.total} 条</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">平均审批时长</span>
                  <strong className="metric-card__value">{formatHours(summary.releases.avgApprovalHours)}</strong>
                  <span className="metric-card__hint">无审批完成记录时显示“无数据”</span>
                </div>
              </div>

              <div className="chart-grid">
                {summary.requirements.total > 0 ? (
                  <>
                    {requirementChart}
                    {priorityChart}
                  </>
                ) : (
                  <section className="chart-card">
                    <h3>需求</h3>
                    <p className="inline-reason">该范围内暂无需求数据。</p>
                  </section>
                )}
                {summary.plans.total > 0 ? planChart : (
                  <section className="chart-card">
                    <h3>计划/迭代</h3>
                    <p className="inline-reason">该范围内暂无计划/迭代数据。</p>
                  </section>
                )}
                {summary.tasks.total > 0 ? taskChart : (
                  <section className="chart-card">
                    <h3>任务</h3>
                    <p className="inline-reason">该范围内暂无任务数据。</p>
                  </section>
                )}
                {summary.defects.total > 0 ? defectChart : (
                  <section className="chart-card">
                    <h3>缺陷</h3>
                    <p className="inline-reason">该范围内暂无缺陷数据。</p>
                  </section>
                )}
                {summary.testing.executions > 0 ? testChart : (
                  <section className="chart-card">
                    <h3>测试执行</h3>
                    <p className="inline-reason">该范围内暂无测试执行数据。</p>
                  </section>
                )}
                {summary.releases.total > 0 ? releaseChart : (
                  <section className="chart-card">
                    <h3>投产/变更</h3>
                    <p className="inline-reason">该范围内暂无投产/变更数据。</p>
                  </section>
                )}
              </div>
              <p className="inline-reason">
                报表统计为演示临时口径（GAP-07）；每个图表均提供文字摘要与可切换的数据表替代，图表与数据表同源。
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
