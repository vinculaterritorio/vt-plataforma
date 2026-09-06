import { cookiePkce, discovery, issuerBase, leerPkce, oidcListo, redirectUri } from '../_oidc';

export const dynamic = 'force-dynamic';

function fallo(request: Request, reason: string): Response {
  const url = new URL('/login', request.url);
  url.searchParams.set('reason', reason);
  return new Response(null, {
    status: 302,
    headers: {
      Location: url.toString(),
      'Set-Cookie': cookiePkce('', 0),
    },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);

  if (!oidcListo()) {
    const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim();
    if (apiBase) {
      const apiCallback = new URL(
        `${apiBase.replace(/\/+$/, '').replace(/\/api\/v1$/, '')}/api/v1/auth/callback`,
      );
      apiCallback.search = url.search;
      return Response.redirect(apiCallback, 302);
    }
    return fallo(request, 'VT_AUTH_PROVIDER_ERROR');
  }

  if (url.searchParams.get('error')) return fallo(request, 'VT_AUTH_PROVIDER_ERROR');

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return fallo(request, 'VT_AUTH_STATE_INVALID');

  const pkce = leerPkce(request.headers.get('cookie'));
  if (!pkce || pkce.state !== state) return fallo(request, 'VT_AUTH_STATE_INVALID');

  try {
    const doc = await discovery(issuerBase());
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.AUTH0_CLIENT_ID!.trim(),
      client_secret: process.env.AUTH0_CLIENT_SECRET!.trim(),
      code,
      code_verifier: pkce.verifier,
      redirect_uri: redirectUri(request.url),
    });
    const tokenRes = await fetch(doc.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!tokenRes.ok) return fallo(request, 'VT_AUTH_FAILED');

    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokens.id_token) return fallo(request, 'VT_AUTH_FAILED');

    const info = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`,
      { cache: 'no-store' },
    );
    if (!info.ok) return fallo(request, 'VT_AUTH_FAILED');
    const claims = (await info.json()) as { aud?: string; email?: string };
    if (claims.aud !== process.env.AUTH0_CLIENT_ID?.trim()) return fallo(request, 'VT_AUTH_FAILED');

    // Identidad verificada. Sin plano de datos (membresías en PostgreSQL) no hay
    // contexto que activar — P-26: el acceso lo concede una membresía.
    void claims.email;
    return fallo(request, 'VT_AUTH_NO_MEMBERSHIP');
  } catch {
    return fallo(request, 'VT_AUTH_PROVIDER_ERROR');
  }
}
