/**
 * Validación OAuth — VT-04, ADR-040 (TBD)
 *
 * Defensa en profundidad contra CSRF y token leakage:
 * 1. redirect_uri debe estar registrado (lista permitida)
 * 2. state debe ser no-reutilizable (one-time use)
 * 3. Validación de origen en múltiples capas
 *
 * RFC 6819 (OAuth 2.0 Threat Model) secciones:
 * - 4.4.1.4: Redirect URI validation
 * - 4.4.1.1: State parameter validation
 */

/**
 * Lista de orígenes permitidos para redirect_uri.
 * En producción, solo orígenes públicos conocidos.
 * En desarrollo, acepta localhost.
 */
export function getPermittedRedirectOrigins(): Set<string> {
  const origins = new Set<string>();

  // Origen de la aplicación pública (variable crítica)
  const appBase = process.env.APP_BASE_URL?.trim();
  if (appBase) {
    try {
      const url = new URL(appBase);
      origins.add(url.origin);
    } catch {
      // URL inválida: se rechaza en resolveOidcConfig() antes de llegar aquí
    }
  }

  // Orígenes adicionales permitidos (opcional, para SPA en subdominios, etc.)
  const additional = process.env.OIDC_ALLOWED_ORIGINS?.trim();
  if (additional) {
    additional.split(",").forEach((origin) => {
      const cleaned = origin.trim();
      if (cleaned) {
        try {
          const url = new URL(cleaned);
          origins.add(url.origin);
        } catch {
          console.warn(`OIDC_ALLOWED_ORIGINS: URL inválida descartada: ${cleaned}`);
        }
      }
    });
  }

  return origins;
}

/**
 * Validar que redirect_uri está en la lista de orígenes permitidos.
 * RFC 6819 §4.4.1.4: El servidor DEBE verificar que el redirect_uri
 * corresponde a uno de los registrados previamente.
 */
export function isValidRedirectUri(redirectUri: string): boolean {
  if (!redirectUri) return false;

  try {
    const url = new URL(redirectUri);
    const permitted = getPermittedRedirectOrigins();

    // El origen (scheme + host + port) debe estar en la lista permitida
    const isAllowed = permitted.has(url.origin);

    if (!isAllowed && process.env.NODE_ENV !== "production") {
      // En desarrollo, permitir localhost como fallback
      const isLocalhost =
        url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        url.hostname === "[::1]";
      if (isLocalhost && url.protocol === "http:") {
        return true;
      }
    }

    return isAllowed;
  } catch {
    // URL malformada: rechazar
    return false;
  }
}

/**
 * Validar longitud y formato de state.
 * RFC 6234 (PKCE): state debe ser criptográficamente aleatorio y no-reutilizable.
 * Recomendado: 43-128 caracteres alfanuméricos.
 */
export function isValidState(state: string | undefined): boolean {
  if (!state) return false;

  // Mínimo 32 caracteres (256 bits de entropía / 8 bits por carácter base64)
  // Máximo 500 caracteres (prudente, evita abuso)
  const length = state.length;
  if (length < 32 || length > 500) return false;

  // Solo caracteres alfanuméricos, guiones, subrayados (base64url-safe)
  // Esto permite lo que generan crearState() y PKCE y rechaza inyección
  return /^[a-zA-Z0-9_-]+$/.test(state);
}

/**
 * Reporte de validación para logging.
 */
export interface OAuthValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validar parámetros OAuth en la solicitud /login.
 */
export function validateOAuthLoginRequest(options: {
  redirectUri: string;
  state?: string;
}): OAuthValidationResult {
  // Validar redirect_uri
  if (!isValidRedirectUri(options.redirectUri)) {
    return {
      valid: false,
      reason: "redirect_uri no está en lista de orígenes permitidos (VT-04)",
    };
  }

  // Validar state si se proporciona (normalmente se genera en el servidor)
  if (options.state && !isValidState(options.state)) {
    return {
      valid: false,
      reason: "state tiene formato inválido o longitud fuera de rango (VT-04)",
    };
  }

  return { valid: true };
}

/**
 * Validar parámetros OAuth en el callback.
 * RFC 6819 §4.4.1.1: Debe verificar que el state no se reutiliza (one-time use).
 * Esto se implementa en LoginTransactionStore.consumir() que borra el estado
 * después de la primera validación.
 */
export function validateOAuthCallbackRequest(options: {
  state?: string;
  code?: string;
  error?: string;
}): OAuthValidationResult {
  // El state es crítico; debe estar presente (a menos que haya error del proveedor)
  if (!options.error && !options.state) {
    return {
      valid: false,
      reason: "state faltante en callback (VT-04)",
    };
  }

  // Validar formato del state
  if (options.state && !isValidState(options.state)) {
    return {
      valid: false,
      reason: "state tiene formato inválido (VT-04)",
    };
  }

  // Si hay error del proveedor, es válido (se comunica al usuario)
  if (options.error) {
    return { valid: true };
  }

  // Code es requerido si no hay error
  if (!options.code) {
    return {
      valid: false,
      reason: "code faltante en callback (VT-04)",
    };
  }

  // Code debe tener longitud razonable (típicamente 100-500 chars)
  if (options.code.length < 10 || options.code.length > 2000) {
    return {
      valid: false,
      reason: "code tiene longitud inválida (VT-04)",
    };
  }

  return { valid: true };
}
