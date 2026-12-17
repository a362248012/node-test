import type { AuditQuery } from '../data/contracts';
import type { AuditEvent } from './types';
import { AUDIT_RESULT_LABELS, auditActionLabel } from './format';

export const OBJECT_TYPE_LABELS: Record<string, string> = {
  auth: '登录会话',
  requirement: '需求',
  plan: '计划/迭代',
  task: '任务',
  defect: '缺陷',
  testcase: '测试用例',
  testexecution: '测试执行',
  release: '投产/变更',
  approval: '审批任务',
  audit: '审计证据',
  sensitive: '敏感信息',
  admin: '系统管理',
  project: '项目',
  demo: '演示数据',
};

export function objectTypeLabel(type: string): string {
  return OBJECT_TYPE_LABELS[type] ?? type;
}

/** 防止电子表格公式注入：对以 = + - @ 制表符/回车开头的单元格前置单引号。 */
export function neutralizeFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

/** RFC 4180 单元格转义 + 公式注入防护。 */
export function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = neutralizeFormula(raw);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function csvRow(values: Array<string | number | null | undefined>): string {
  return values.map(csvCell).join(',');
}

const pad = (n: number) => String(n).padStart(2, '0');

export function buildAuditExportFileName(now: Date): string {
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `audit-evidence_${date}-${time}.csv`;
}

export function filterSummaryText(filter: AuditQuery): string {
  const parts: string[] = [];
  if (filter.actorId) parts.push(`操作人=${filter.actorId}`);
  if (filter.action) parts.push(`动作=${auditActionLabel(filter.action)}(${filter.action})`);
  if (filter.objectType) parts.push(`对象类型=${objectTypeLabel(filter.objectType)}(${filter.objectType})`);
  if (filter.objectKeyword) parts.push(`对象关键字=${filter.objectKeyword}`);
  if (filter.result && filter.result.length > 0) {
    parts.push(`结果=${filter.result.map((r) => AUDIT_RESULT_LABELS[r]).join('/')}`);
  }
  if (filter.projectId) parts.push(`项目=${filter.projectId}`);
  if (filter.from) parts.push(`开始日期=${filter.from}`);
  if (filter.to) parts.push(`结束日期=${filter.to}`);
  return parts.length > 0 ? parts.join('；') : '全部授权审计记录';
}

export function filterSummaryRecord(filter: AuditQuery): Record<string, string> {
  const record: Record<string, string> = {};
  if (filter.actorId) record.actorId = filter.actorId;
  if (filter.action) record.action = filter.action;
  if (filter.objectType) record.objectType = filter.objectType;
  if (filter.objectKeyword) record.objectKeyword = filter.objectKeyword;
  if (filter.result && filter.result.length > 0) record.result = filter.result.join(',');
  if (filter.projectId) record.projectId = filter.projectId;
  if (filter.from) record.from = filter.from;
  if (filter.to) record.to = filter.to;
  return record;
}

export interface BuildAuditCsvParams {
  events: AuditEvent[];
  exporterName: string;
  exportedAt: Date;
  filter: AuditQuery;
  reason: string;
  modeLabel?: string;
}

export function buildAuditCsv(params: BuildAuditCsvParams): string {
  const { events, exporterName, exportedAt, filter, reason } = params;
  const padNum = (n: number) => String(n).padStart(2, '0');
  const time = `${exportedAt.getFullYear()}-${padNum(exportedAt.getMonth() + 1)}-${padNum(exportedAt.getDate())} ${padNum(exportedAt.getHours())}:${padNum(exportedAt.getMinutes())}:${padNum(exportedAt.getSeconds())}`;
  const rows: string[] = [];
  rows.push(csvRow(['导出人', exporterName]));
  rows.push(csvRow(['导出时间', time]));
  rows.push(csvRow(['筛选条件', filterSummaryText(filter)]));
  rows.push(csvRow(['记录数', events.length]));
  rows.push(csvRow(['数据源', params.modeLabel ?? '演示数据（本地 Mock，仅用于演示与测试）']));
  rows.push(csvRow(['导出原因', reason]));
  rows.push('');
  rows.push(csvRow(['序号', '时间', '操作人', '角色', '动作', '对象类型', '对象编号/名称', '项目', '结果', '摘要']));
  events.forEach((event, index) => {
    rows.push(
      csvRow([
        index + 1,
        event.at,
        event.actorName,
        event.actorRole,
        `${auditActionLabel(event.action)} (${event.action})`,
        objectTypeLabel(event.objectType),
        `${event.objectId} ${event.objectLabel}`.trim(),
        event.projectId ?? '',
        AUDIT_RESULT_LABELS[event.result],
        event.summary,
      ]),
    );
  });
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

export function csvRecordCount(content: string): number {
  const withoutBom = content.replace(/^\uFEFF/, '');
  const lines = withoutBom.split('\r\n').filter((line) => line.length > 0);
  return Math.max(0, lines.length - 7);
}
