import type { User } from './types';

export type SensitiveField = 'phone' | 'email' | 'employeeNo';

export const SENSITIVE_FIELDS: SensitiveField[] = ['employeeNo', 'phone', 'email'];

export const SENSITIVE_FIELD_LABELS: Record<SensitiveField, string> = {
  employeeNo: '工号',
  phone: '手机号',
  email: '邮箱',
};

export function maskPhone(raw: string): string {
  const digits = raw.trim();
  if (digits.length < 7) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

export function maskEmail(raw: string): string {
  const trimmed = raw.trim();
  const at = trimmed.indexOf('@');
  if (at <= 0) return '***';
  return `${trimmed.slice(0, 1)}***${trimmed.slice(at)}`;
}

export function maskEmployeeNo(raw: string): string {
  const value = raw.trim();
  if (value.length <= 4) return '****';
  return `${value.slice(0, 2)}****${value.slice(-2)}`;
}

export function maskSensitive(field: SensitiveField, raw: string): string {
  if (field === 'phone') return maskPhone(raw);
  if (field === 'email') return maskEmail(raw);
  return maskEmployeeNo(raw);
}

export type MaskedUser = Omit<User, 'phone' | 'email' | 'employeeNo'> & {
  employeeNo: string;
  phone: string;
  email: string;
};

/** 列表/详情 DTO 默认只返回脱敏后的敏感字段。 */
export function toMaskedUser(user: User): MaskedUser {
  return {
    ...user,
    employeeNo: maskEmployeeNo(user.employeeNo),
    phone: maskPhone(user.phone),
    email: maskEmail(user.email),
  };
}

export function revealRawField(user: User, field: SensitiveField): string {
  return user[field];
}

/** 检查文本中是否意外携带种子中的敏感明文（用于审计摘要与导出测试/防御性脱敏）。 */
export function containsSensitiveRaw(text: string, rawValues: string[]): boolean {
  return rawValues.some((raw) => raw.length > 0 && text.includes(raw));
}
