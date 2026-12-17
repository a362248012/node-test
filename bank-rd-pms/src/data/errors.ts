export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SOD_VIOLATION'
  | 'VALIDATION_FAILED'
  | 'SERVICE_UNAVAILABLE';

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fieldErrors?: Record<string, string>;
    details?: Record<string, string>;
  };
}

export interface ApiErrorInit {
  fieldErrors?: Record<string, string>;
  details?: Record<string, string>;
  status?: number;
  cause?: unknown;
}

const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: '登录状态已失效，请重新登录',
  FORBIDDEN: '没有执行该操作的权限',
  NOT_FOUND: '未找到对应数据',
  CONFLICT: '当前状态不允许该操作，请刷新后重试',
  SOD_VIOLATION: '操作违反职责分离规则',
  VALIDATION_FAILED: '输入内容校验未通过',
  SERVICE_UNAVAILABLE: '服务暂时不可用，请稍后重试',
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly fieldErrors?: Record<string, string>;
  readonly details?: Record<string, string>;
  readonly status: number;

  constructor(code: ErrorCode, message?: string, init: ApiErrorInit = {}) {
    super(message ?? DEFAULT_MESSAGES[code]);
    this.name = 'ApiError';
    this.code = code;
    this.fieldErrors = init.fieldErrors;
    this.details = init.details;
    this.status = init.status ?? httpStatusForCode(code);
  }

  toBody(): ApiErrorBody {
    const error: ApiErrorBody['error'] = { code: this.code, message: this.message };
    if (this.fieldErrors && Object.keys(this.fieldErrors).length > 0) error.fieldErrors = this.fieldErrors;
    if (this.details && Object.keys(this.details).length > 0) error.details = this.details;
    return { error };
  }
}

export function httpStatusForCode(code: ErrorCode): number {
  switch (code) {
    case 'UNAUTHENTICATED':
      return 401;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'CONFLICT':
    case 'SOD_VIOLATION':
      return 409;
    case 'VALIDATION_FAILED':
      return 422;
    case 'SERVICE_UNAVAILABLE':
      return 503;
  }
}

export function codeForHttpStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 422:
      return 'VALIDATION_FAILED';
    default:
      return 'SERVICE_UNAVAILABLE';
  }
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return (
    value === 'UNAUTHENTICATED' ||
    value === 'FORBIDDEN' ||
    value === 'NOT_FOUND' ||
    value === 'CONFLICT' ||
    value === 'SOD_VIOLATION' ||
    value === 'VALIDATION_FAILED' ||
    value === 'SERVICE_UNAVAILABLE'
  );
}

export function errorFromResponse(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object' && 'error' in body) {
    const raw = (body as { error?: unknown }).error;
    if (raw && typeof raw === 'object') {
      const candidate = raw as {
        code?: unknown;
        message?: unknown;
        fieldErrors?: Record<string, string>;
        details?: Record<string, string>;
      };
      const code = isErrorCode(candidate.code) ? candidate.code : codeForHttpStatus(status);
      const message =
        typeof candidate.message === 'string' && candidate.message.trim()
          ? candidate.message
          : DEFAULT_MESSAGES[code];
      return new ApiError(code, message, {
        fieldErrors: candidate.fieldErrors,
        details: candidate.details,
        status,
      });
    }
  }
  const code = codeForHttpStatus(status);
  return new ApiError(code, DEFAULT_MESSAGES[code], { status });
}

/** 安全展示文案：服务异常不暴露内部细节。 */
export function toSafeMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SERVICE_UNAVAILABLE') return DEFAULT_MESSAGES.SERVICE_UNAVAILABLE;
    return error.message || DEFAULT_MESSAGES[error.code];
  }
  return DEFAULT_MESSAGES.SERVICE_UNAVAILABLE;
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError('SERVICE_UNAVAILABLE', DEFAULT_MESSAGES.SERVICE_UNAVAILABLE, { cause: error });
}
