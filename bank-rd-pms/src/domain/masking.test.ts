import { describe, expect, it } from 'vitest';
import {
  containsSensitiveRaw,
  maskEmail,
  maskEmployeeNo,
  maskPhone,
  maskSensitive,
  revealRawField,
  toMaskedUser,
} from './masking';
import type { User } from './types';

const user: User = {
  id: 'u-test',
  name: '测试用户',
  employeeNo: 'E100021',
  phone: '13800001234',
  email: 'test.user@demo.bank.example',
  orgId: 'org-rd',
  roleCodes: ['developer'],
  status: 'active',
  dataScope: 'project',
};

describe('敏感字段脱敏', () => {
  it('手机号、邮箱、工号按默认规则脱敏', () => {
    expect(maskPhone('13800001234')).toBe('138****1234');
    expect(maskEmail('test.user@demo.bank.example')).toBe('t***@demo.bank.example');
    expect(maskEmployeeNo('E100021')).toBe('E1****21');
    expect(maskPhone('123')).toBe('****');
    expect(maskEmail('invalid')).toBe('***');
  });

  it('DTO 默认脱敏，不含原始明文', () => {
    const masked = toMaskedUser(user);
    const serialized = JSON.stringify(masked);
    expect(masked.phone).toBe('138****1234');
    expect(masked.email).toBe('t***@demo.bank.example');
    expect(masked.employeeNo).toBe('E1****21');
    expect(serialized).not.toContain('13800001234');
    expect(serialized).not.toContain('test.user@demo.bank.example');
    expect(serialized).not.toContain('E100021');
  });

  it('仅显式揭示接口返回原始值，并支持敏感明文检测', () => {
    expect(revealRawField(user, 'phone')).toBe('13800001234');
    expect(maskSensitive('email', user.email)).toBe('t***@demo.bank.example');
    expect(containsSensitiveRaw('联系 13800001234', [user.phone])).toBe(true);
    expect(containsSensitiveRaw('无敏感值', [user.phone, user.email, user.employeeNo])).toBe(false);
  });
});
