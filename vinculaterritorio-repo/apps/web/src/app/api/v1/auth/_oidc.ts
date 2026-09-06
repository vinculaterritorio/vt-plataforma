import { createHash, randomBytes } from 'crypto';

const COOKIE_PKCE = 'vt_login';

export function oidcListo(): boolean {
  const id = process.env.AUTH0_CLIENT_ID?.trim() ?? '';
  const secreto = process.env.AUTH0_CLIENT_SECRET?.trim() ?? '';
  const dominio = process.env.AUTH0_DOMAIN?.trim() ?? '';
  if (!id || !secreto || !dominio) return false;
  if (id === 'vt-local-dev') return false;
  if (dominio.includes('localhost') || dominio.includes('127.0.0.1')) return false;
  return true;
}

export function issuerBase(): string {
  const raw = (process.env.AUTH0_DOMAIN ?? 'https://accounts.google.com').trim();
  if (raw.startsWith('http')) return raw.replace(/\/+$/, '');
  return `https://${raw.replace(/\/+$/, '')}`;
}

export function redirectUri(requestUrl: string): string {
  const explicit = process.env.OIDC_REDIRECT_URI?.trim();
  if (explicit) return explicit;

  const appBase = process.env.APP_BASE_URL?.trim();
  if (appBase) {
    const normalized = appBase.includes('://') ? appBase : `https://${appBase}`;
    return `${normalized.replace(/\/+$/, '')}/api/v1/auth/callback`;
  }

  const origen = new URL(requestUrl).origin;
  return `${origen}/api/v1/auth/callback`;
}

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generarPkce(): { verifier: string; challenge: string; state: string } {
  const verifier = b64url(randomBytes(96));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const state = b64url(randomBytes(32));
  return { verifier, challenge, state };
}

export function cookiePkce(valor: string, maxAge = 600): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_PKCE}=${valor}; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function leerPkce(cookieHeader: string | null): { state: string; verifier: string } | null {
  if (!cookieHeader) return null;
  const parte = cookieHeader.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE_PKCE}=`));
  if (!parte) return null;
  const crudo = decodeURIComponent(parte.slice(COOKIE_PKCE.length + 1));
  const [state, verifier] = crudo.split('.', 2);
  if (!state || !verifier) return null;
  return { state, verifier };
}

export function serializarPkce(state: string, verifier: string): string {
  return `${state}.${verifier}`;
}

export async function discovery(base: string): Promise<{
  authorization_endpoint: string;
  token_endpoint: string;
}> {
  const res = await fetch(`${base}/.well-known/openid-configuration`, { cache: 'no-store' });
  if (!res.ok) throw new Error('oidc_discovery');
  const doc = (await res.json()) as {
    authorization_endpoint?: string;
    token_endpoint?: string;
  };
  if (!doc.authorization_endpoint || !doc.token_endpoint) throw new Error('oidc_discovery');
  return { authorization_endpoint: doc.authorization_endpoint, token_endpoint: doc.token_endpoint };
}
