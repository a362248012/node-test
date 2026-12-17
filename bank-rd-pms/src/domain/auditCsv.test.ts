import { describe, expect, it } from 'vitest';
import {
  buildAuditCsv,
  buildAuditExportFileName,
  csvCell,
  csvRecordCount,
  csvRow,
  filterSummaryRecord,
  filterSummaryText,
  neutralizeFormula,
  objectTypeLabel,
} from './auditCsv';
import type { AuditEvent } from './types';

function event(partial: Partial<AuditEvent>): AuditEvent {
  return {
    id: 'AUD-0001',
    at: '2026-03-10T09:00:00',
    actorId: 'u-audit1',
    actorName: '冯审计',
    actorRole: '审计管理员',
    action: 'auth.login',
    objectType: 'auth',
    objectId: 'u-audit1',
    objectLabel: '冯审计',
    result: 'success',
    summary: '登录系统',
    ...partial,
  };
}

describe('CSV 单元格转义与公式注入防护', () => {
  it.each(['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=1', '\r=1'])('危险前缀 %s 前置单引号', (value) => {
    expect(neutralizeFormula(value).startsWith("'")).toBe(true);
    expect(csvCell(value)).toMatch(/^"?'/);
  });

  it('普通文本不变，引号/逗号/换行按 RFC 4180 处理', () => {
    expect(csvCell('普通文本')).toBe('普通文本');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvRow(['x', 1, null, undefined])).toBe('x,1,,');
  });
});

describe('审计导出文件生成', () => {
  const events = [
    event({ id: 'AUD-0001' }),
    event({
      id: 'AUD-0002',
      at: '2026-03-10T10:00:00',
      action: 'requirement.create',
      objectType: 'requirement',
      objectId: 'REQ-001',
      objectLabel: '=SUM(A1:A2)',
      projectId: 'PRJ-001',
      summary: '=SUM(A1:A2)',
    }),
    event({
      id: 'AUD-0003',
      at: '2026-03-10T11:00:00',
      actorName: '赵测试',
      action: 'sensitive.reveal',
      objectType: 'sensitive',
      result: 'denied',
      summary: '查看敏感字段被拒绝',
    }),
  ];

  const filter = { result: ['denied' as const], from: '2026-03-01', to: '2026-03-31' };

  it('包含 UTF-8 BOM、元信息、表头、记录与公式注入防护', () => {
    const csv = buildAuditCsv({
      events,
      exporterName: '冯审计',
      exportedAt: new Date(2026, 2, 10, 12, 30, 45),
      filter,
      reason: '月度审计抽样',
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('导出人,冯审计');
    expect(csv).toContain('导出时间,2026-03-10 12:30:45');
    expect(csv).toContain('记录数,3');
    expect(csv).toContain('导出原因,月度审计抽样');
    expect(csv).toContain('序号,时间,操作人,角色,动作,对象类型,对象编号/名称,项目,结果,摘要');
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain('结果=已拒绝');
    expect(csv).toContain('开始日期=2026-03-01');
    expect(csvRecordCount(csv)).toBe(3);
    expect(csv).not.toContain('13800000001');
    expect(csv).not.toContain('@demo.bank.example');
  });

  it('文件名与筛选条件摘要稳定可读', () => {
    expect(buildAuditExportFileName(new Date(2026, 2, 10, 12, 30, 45))).toBe('audit-evidence_20260310-123045.csv');
    expect(filterSummaryText({})).toBe('全部授权审计记录');
    expect(filterSummaryText(filter)).toContain('结果=已拒绝');
    expect(filterSummaryRecord(filter)).toEqual({
      result: 'denied',
      from: '2026-03-01',
      to: '2026-03-31',
    });
    expect(objectTypeLabel('requirement')).toBe('需求');
    expect(objectTypeLabel('unknown')).toBe('unknown');
  });
});
