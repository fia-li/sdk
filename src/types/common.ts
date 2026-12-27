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
