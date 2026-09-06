/**
 * API client — base fetch wrapper
 * Contracts: specs/001-vs01/contracts/openapi.yaml (S-001..S-009)
 */

const API_BASE = '/api/v1';

/** Manda a /login con el motivo y el destino, sin apilar redirecciones. */
function redirigirAPuertaUnica(): void {
  const actual = `${window.location.pathname}${window.location.search}`;
  if (window.location.pathname === '/login') return;
  const destino = new URL('/login', window.location.origin);
  destino.searchParams.set('reason', 'expirada');
  destino.searchParams.set('redirect_to', actual);
  window.location.assign(destino.toString());
}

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

      // Un 401 en cualquier punto significa lo mismo: la sesión ya no vale. En vez de
      // dejar el error suelto para que cada pantalla lo interprete a su manera, se
      // vuelve a la puerta única con el motivo y con la ruta a la que se iba, que es
      // lo que pide S-001 («expiración dirige a WF-01 con mensaje de sesión
      // expirada»). GET /session queda fuera: es la llamada que *pregunta* si hay
      // sesión, y responder 401 es una respuesta válida, no una expulsión.
      if (response.status === 401 && typeof window !== 'undefined' && path !== '/session') {
        redirigirAPuertaUnica();
      }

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

  /**
   * Era el único verbo que faltaba, y su ausencia se pagó dos veces: tanto
   * `services/training.ts` como `services/agreements.ts` acabaron con una copia
   * local de doce líneas repitiendo el envelope de error, la cookie y el 204,
   * cada una con su comentario diciendo que añadir esto se había pedido aparte.
   * Dos apaños del mismo hueco es el momento de tapar el hueco.
   *
   * El 401 lo maneja `request`, igual que los demás verbos: una sesión caducada
   * al borrar vuelve a la puerta única en vez de dejar un error suelto que cada
   * pantalla interprete a su manera.
   */
  async delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }
}

export const apiClient = new ApiClient();
