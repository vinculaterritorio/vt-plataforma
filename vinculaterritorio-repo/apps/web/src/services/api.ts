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

/**
 * Una clave de idempotencia por INTENTO de envío — VT-INT-ARCH-004.
 *
 * El mecanismo del servidor se escribió el 06-09 y **se desplegaba apagado**:
 * ningún cliente mandaba la cabecera, así que el interceptor devolvía el control
 * sin hacer nada y el requisito P0 estaba entregado sobre el papel. Lo señaló una
 * revisión adversarial el 07-09.
 *
 * La forma es la que admite el CHECK de la migración 0041: de 8 a 200
 * caracteres y sin espacios. Un uuid la cumple.
 *
 * POR INTENTO, y eso tiene consecuencias que conviene decir: protege del doble
 * clic y del reintento del navegador —dos envíos del mismo clic comparten la
 * petición, y por tanto la clave—, y NO protege de que alguien pulse otra vez
 * diez segundos después. Eso son dos intenciones distintas, y el producto no
 * puede distinguirlas de dos necesidades que se parecen.
 *
 * Una clave por FORMULARIO sí cubriría ese caso, pero exige que cada pantalla la
 * cree al montarse y la mantenga viva, y además una decisión de producto sobre
 * qué cuenta como «el mismo hecho». Queda anotado, no hecho.
 */
function claveDeIdempotencia(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // Sólo por si alguna prueba corre sin `crypto` global. No es compatibilidad:
  // los navegadores que este producto soporta lo tienen todos.
  return 'k' + Math.random().toString(36).slice(2) + Date.now().toString(36);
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
      headers: { 'Idempotency-Key': claveDeIdempotencia() },
    });
  }

  async postForm<T>(path: string, form: FormData): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      body: form,
      credentials: 'include',
      headers: { 'Idempotency-Key': claveDeIdempotencia() },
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
