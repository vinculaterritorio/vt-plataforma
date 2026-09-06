import {
  cookiePkce,
  discovery,
  generarPkce,
  issuerBase,
  oidcListo,
  redirectUri,
  serializarPkce,
} from '../_oidc';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const destino = url.searchParams.get('redirect_to');

  if (!oidcListo()) {
    const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim();
    if (apiBase) {
      const apiLogin = new URL(
        `${apiBase.replace(/\/+$/, '').replace(/\/api\/v1$/, '')}/api/v1/auth/login`,
      );
      if (destino) apiLogin.searchParams.set('redirect_to', destino);
      return Response.redirect(apiLogin, 302);
    }
    return Response.redirect(new URL('/login?reason=VT_AUTH_PROVIDER_ERROR', request.url), 302);
  }

  const pkce = generarPkce();
  const doc = await discovery(issuerBase());
  const auth = new URL(doc.authorization_endpoint);
  auth.searchParams.set('client_id', process.env.AUTH0_CLIENT_ID!.trim());
  auth.searchParams.set('response_type', 'code');
  auth.searchParams.set('scope', 'openid email profile');
  auth.searchParams.set('redirect_uri', redirectUri(request.url));
  auth.searchParams.set('code_challenge', pkce.challenge);
  auth.searchParams.set('code_challenge_method', 'S256');
  auth.searchParams.set('state', pkce.state);
  auth.searchParams.set('prompt', 'select_account');
  void destino;

  return new Response(null, {
    status: 302,
    headers: {
      Location: auth.toString(),
      'Set-Cookie': cookiePkce(serializarPkce(pkce.state, pkce.verifier)),
    },
  });
}
