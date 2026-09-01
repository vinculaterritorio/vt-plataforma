/**
 * API client — base fetch wrapper
 * Contracts: specs/001-vs01/contracts/openapi.yaml (S-001..S-009)
 */

const API_BASE = '/api/v1';

export interface ApiError {
  error: {
    code: string;
    message: string;
    correlationId: string;
    details?: Array<Record<string, unknown>>;
  };
}

class ApiClient {
  private baseUrl = API_BASE;

  private async request<T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      credentials: 'include', // Send vt_sid cookie
    });

    if (!response.ok) {
      const errorData = (await response.json()) as ApiError;
      const error = new Error(errorData.error.message);
      (error as any).code = errorData.error.code;
      (error as any).status = response.status;
      throw error;
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  async get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'GET' });
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async postForm<T>(path: string, form: FormData): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      body: form,
      credentials: 'include',
    });
    if (!response.ok) {
      const errorData = (await response.json()) as ApiError;
      const error = new Error(errorData.error.message);
      (error as { code?: string; status?: number }).code = errorData.error.code;
      (error as { code?: string; status?: number }).status = response.status;
      throw error;
    }
    return response.json() as Promise<T>;
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }
}

export const apiClient = new ApiClient();
