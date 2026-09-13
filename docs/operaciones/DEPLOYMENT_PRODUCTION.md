# Deployment a Producción — VinculaTerritorio

## Estado Actual (Actualizado)
- ✅ Sistema funcional (Docker local: postgresql, api, web)
- ✅ Landing page profesional con diseño Ñuble (/ → landing pública)
- ✅ CI/CD automático (.github/workflows/ci.yml → Vercel en push a main)
- ✅ Google OAuth configurado en `/f/Code/VT/.env`
- ✅ 143 tests pasando (API + E2E)
- ✅ TypeScript type-safe
- ✅ Boundaries arquitectónicos verificados (ADR-001)
- ✅ WCAG AA contrast (39/39 verificados)

## Acción 1: Google Cloud Console (Humano)

**URL:** https://console.cloud.google.com

1. Ir a **APIs & Services** → **Credentials**
2. Seleccionar OAuth 2.0 Client ID: `1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428`
3. En **Authorized redirect URIs**, agregar:
   ```
   https://vinculaterritorio.vercel.app/api/v1/auth/callback
   ```
4. **GUARDAR**

## Acción 2: Vercel Dashboard (Humano)

**URL:** https://vercel.com/vinculaterritorio/requerimientos

1. Ir a **Settings** → **Environment Variables**
2. Agregar estas variables (copiar de `/f/Code/VT/.env`):

   ```
   AUTH0_CLIENT_ID=1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428.apps.googleusercontent.com
   AUTH0_CLIENT_SECRET=«REVOCADO-Y-PENDIENTE-DE-ROTAR»  # el valor real estuvo aquí hasta el 09-09-2026; ver docs/operaciones/SECRETO-FILTRADO.md
   AUTH0_DOMAIN=https://accounts.google.com
   AUTH0_GOOGLE_CONNECTION=google-oauth2
   AUTH0_SCOPE=openid profile email
   AUTH_ALLOW_JIT_PROVISIONING=true
   APP_BASE_URL=https://vinculaterritorio.vercel.app
   OIDC_REDIRECT_URI=https://vinculaterritorio.vercel.app/api/v1/auth/callback
   AUTH0_POST_LOGIN_PATH=/
   GEMINI_API_KEY=«REVOCADA-Y-PENDIENTE-DE-ROTAR — el valor real estuvo aquí hasta el 13-09-2026; ver docs/operaciones/SECRETO-FILTRADO.md»
   GEMINI_MODEL=gemini-2.5-flash
   VT_AI_PROVIDER=gemini
   NODE_ENV=production
   ```

3. Verificar que `DATABASE_URL` está configurada (puede ser Cloud SQL, Railway, etc.)
4. **GUARDAR y REDEPLOY**

## Acción 3: CI/CD Automático (Ya configurado)

- Push a `main` activa `.github/workflows/ci.yml`
- Ejecuta: test → build → Vercel deploy
- **No requiere intervención**

## Navegación Post-Deployment

**Rutas públicas:**
- `/` → Landing page (profesional, minimalista, enfoque Ñuble)
- `/login` → OAuth redirect a Google

**Rutas protegidas (requieren autenticación):**
- `/mi-trabajo` → Home del usuario (nuevo en esta release)
- `/(protected)/` → Raíz técnica de rutas protegidas
- `/contexto` → Selección de contexto organizacional
- `/needs` → Lista de necesidades registradas
- `/challenges` → Lista de desafíos
- `/indicators` → Indicadores operacionales
- `/admin/*` → Panel de administración (solo para role admin)

## Verificación

Una vez completadas Acciones 1-2:

```bash
# En local, verificar que funciona
pnpm test  # 143 tests deben pasar
pnpm run typecheck  # Verificar tipos
pnpm run boundaries  # Verificar arquitectura
pnpm run check:contrast  # Verificar accesibilidad (WCAG AA)
pnpm run dev  # Levanta stack local

# En navegador
http://localhost:3000 → Ver landing page
→ Click "Iniciar sesión" → OAuth mock debería funcionar
→ Redirect a /mi-trabajo (home del usuario)
```

## URLs Finales (Post-deployment)

- **Producción Frontend:** https://vinculaterritorio.vercel.app
- **Producción API:** (Railway/Cloud Run — por configurar en P-25)
- **Health Check:** https://vinculaterritorio.vercel.app/api/v1/health

## Notas

- `AUTH0_CLIENT_SECRET` no se commitea (está en .gitignore)
- Vercel lee las variables del dashboard, no del .env
- DATABASE_URL para producción: decidir host (Cloud SQL / Railway / otro) — P-25
