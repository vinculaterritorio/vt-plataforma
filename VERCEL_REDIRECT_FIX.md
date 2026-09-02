# SOLUCIÓN: Loop de Redirecciones en https://vinculaterritorio.cl

## 🚨 Problema Diagnosticado

El sitio está en un **loop infinito de redirecciones** (>10 redirects).

**Causa raíz:** En Vercel, falta configurar la variable de entorno `API_ORIGIN`.

---

## 🔧 Solución Inmediata

### 1. **En el Dashboard de Vercel:**

Ir a: **Settings** → **Environment Variables**

Agregar estas variables:

```
API_ORIGIN=https://api.vinculaterritorio.cl  (o donde esté deployado el API)
NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1
APP_BASE_URL=https://vinculaterritorio.cl
```

### 2. **Verificar que existan:**

```env
# Frontend (apps/web)
NODE_ENV=production
NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1
API_ORIGIN=https://api.vinculaterritorio.cl

# Backend (apps/api) - si está en Railway/Vercel
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://...
AUTH0_CLIENT_ID=<tu-client-id>
AUTH0_CLIENT_SECRET=<tu-secret>
AUTH0_DOMAIN=https://accounts.google.com
APP_BASE_URL=https://vinculaterritorio.cl
OIDC_REDIRECT_URI=https://vinculaterritorio.cl/api/v1/auth/callback
```

### 3. **Redeploy:**

```bash
vercel deploy --prod
```

---

## ✅ Cómo Funciona

**`next.config.js` línea 14-17:**

```typescript
async rewrites() {
  const origenApi = process.env.API_ORIGIN;
  if (!origenApi) return [];  // ← SIN API_ORIGIN, NO HAY REESCRITURA
  return [{ source: '/api/v1/:path*', destination: `${origenApi}/api/v1/:path*` }];
}
```

**Sin `API_ORIGIN`:**
1. `/api/v1/auth/login` → No se reescribe
2. Vercel intenta servir esa ruta localmente
3. No existe → Vercel redirige a `/login`
4. `/login` → Intenta acceder a `/api/v1/auth/status`
5. **Loop infinito**

**Con `API_ORIGIN`:**
1. `/api/v1/auth/login` → Se reescribe a `https://api.vinculaterritorio.cl/api/v1/auth/login`
2. Vercel proxea la solicitud al API real
3. API retorna respuesta normal
4. ✅ No hay loop

---

## 📋 Checklist

- [ ] Verificar que `API_ORIGIN` está en Vercel (Settings → Environment Variables)
- [ ] Verificar que `NEXT_PUBLIC_API_BASE_URL` apunta a API productiva
- [ ] Verificar que `APP_BASE_URL` es el dominio correcto (sin trailing slash)
- [ ] Redeploy: `vercel deploy --prod`
- [ ] Esperar ~3-5 minutos para que Vercel compile
- [ ] Acceder a https://vinculaterritorio.cl y verificar que NO redirige

---

## 🔍 Verificación Post-Fix

```bash
# Verificar que /login se carga
curl -L https://vinculaterritorio.cl/login -I

# Esperado: HTTP/1.1 200 OK (después de 1-2 redirects máximo)
# No esperado: >10 redirects
```

---

## 📞 Si sigue fallando:

1. **Verificar logs de Vercel:** Dashboard → Deployments → Logs
2. **Verificar que API está en línea:** `curl https://api.vinculaterritorio.cl/api/v1/health`
3. **Verificar DNS:** `nslookup vinculaterritorio.cl` debe apuntar a Vercel
4. **Revisar certificado SSL:** `openssl s_client -connect vinculaterritorio.cl:443`

---

**Generado:** 2026-09-02  
**Código:** F:\Code\VT\vinculaterritorio-repo  
**Rama:** main
