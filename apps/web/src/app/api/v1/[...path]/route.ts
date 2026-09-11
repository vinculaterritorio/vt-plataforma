/**
 * Proxy same-origin `/api/v1/*` → Nest (API_ORIGIN).
 *
 * Las rewrites de `next.config.js` se evalúan en el build: si API_ORIGIN no estaba
 * o apuntaba mal, `/session` cae en la 404 HTML de Next (lo visto en producción).
 * Este handler lee API_ORIGIN en cada request y reenvía cookie HttpOnly `vt_sid`.
 */
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function resolveApiOrigin(): string | null {
  const fromOrigin = (process.env.API_ORIGIN ?? '').trim().replace(/\/+$/, '');
  if (fromOrigin) return fromOrigin;
  const fromPublic = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/v1$/, '');
  return fromPublic || null;
}

async function proxy(
  request: NextRequest,
  pathParts: string[],
): Promise<NextResponse> {
  const origen = resolveApiOrigin();
  if (!origen) {
    return NextResponse.json(
      {
        error: {
          code: 'VT_API_ORIGIN_MISSING',
          message:
            'La API no está configurada (falta API_ORIGIN). No se puede consultar la sesión.',
          correlationId: crypto.randomUUID(),
          details: [],
        },
      },
      { status: 503 },
    );
  }

  const subpath = pathParts.map(encodeURIComponent).join('/');
  const destino = new URL(`${origen}/api/v1/${subpath}`);
  destino.search = request.nextUrl.search;

  const headers = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const accept = request.headers.get('accept');
  if (accept) headers.set('accept', accept);
  const correlation = request.headers.get('x-correlation-id');
  if (correlation) headers.set('x-correlation-id', correlation);

  const method = request.method.toUpperCase();
  const init: RequestInit = {
    method,
    headers,
    redirect: 'manual',
    cache: 'no-store',
  };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  let upstream: Response;
  try {
    upstream = await fetch(destino, init);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'VT_API_UNREACHABLE',
          message:
            'No se pudo contactar la API. Reintenta en unos minutos o avisa a quien administra la plataforma.',
          correlationId: crypto.randomUUID(),
          details: [],
        },
      },
      { status: 503 },
    );
  }

  const outHeaders = new Headers();
  const pass = [
    'content-type',
    'cache-control',
    'www-authenticate',
    'location',
    // Las de paginación van aquí o el aviso de corte no llega NUNCA al
    // navegador. El API las emite desde el 06-09 —`GET /needs`— y este proxy
    // las tiraba en silencio: la pantalla recibía cien filas sin ninguna forma
    // de saber si eran todas, que es exactamente el defecto que esas cabeceras
    // existen para evitar. Un proxy que filtra metadatos de transporte convierte
    // una lista cortada en una lista completa a ojos de quien la lee.
    'x-total-count',
    'x-limit',
    'x-offset',
  ];
  for (const name of pass) {
    const value = upstream.headers.get(name);
    if (value) outHeaders.set(name, value);
  }
  // Varias Set-Cookie: getSetCookie si existe; si no, get.
  const setCookies =
    typeof upstream.headers.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : [];
  if (setCookies.length > 0) {
    for (const c of setCookies) outHeaders.append('set-cookie', c);
  } else {
    const single = upstream.headers.get('set-cookie');
    if (single) outHeaders.append('set-cookie', single);
  }
  outHeaders.set('cache-control', 'no-store');

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function POST(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function PUT(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function PATCH(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function DELETE(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function OPTIONS(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function HEAD(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
