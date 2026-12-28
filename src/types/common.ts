export interface ApiSuccessResponse<T> {
  status: 1;
  data: T;
}

export interface ValidationErrorDetails {
  on: string;
  fields?: Record<string, string>;
}

export interface ApiErrorResponse {
  status: 0;
  error: {
    code: number;
    message: string;
    details?: ValidationErrorDetails | string | Record<string, unknown>;
  };
}

export type ApiResult<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
}

export interface PageQuery {
  page?: number;
  limit?: number;
}

export interface ListResponse<T> {
  items: T[];
}

export interface MessageResponse {
  message: string;
}

export interface LimitUsage {
  used: number;
  /** What your plan allows; -1: no limit */
  limit: number;
}

/** A limit that begins anew */
export interface RenewedLimitUsage extends LimitUsage {
  /** ISO 8601, UTC */
  resetsAt: string;
}
