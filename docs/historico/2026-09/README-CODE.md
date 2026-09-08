# VinculaTerritorio — Plataforma de Gestión Territorial

Plataforma SaaS para conectar iniciativas territoriales entre industria, universidades y estado en la Región de Ñuble, Chile.

## 🎯 Propuesta de Valor

- **Para Industria:** Registra necesidades territoriales con contexto completo
- **Para Universidad:** Estructura, valida y dimensiona cada iniciativa
- **Para Estado:** Contextualiza recursos y conecta ecosistema

100% de iniciativas auditadas, trazables y públicas.

## 🚀 Inicio Rápido

### Requisitos
- Docker Desktop (PostgreSQL, API, Frontend corren en contenedores)
- Node.js 20+ y pnpm 9+
- Google OAuth (credenciales en `/f/Code/VT/.env`)

### Setup Local

```bash
# 1. Setup único (crea base de datos, migraciones)
pwsh docker-setup.ps1        # Windows PowerShell
# o
bash docker-setup.sh         # Linux/Mac

# 2. Instalar dependencias
pnpm install

# 3. Levantar stack
pnpm dev

# 4. Acceder
# Frontend: http://localhost:3000
# API: http://localhost:3001/api/v1
# Base de datos: localhost:55432
```

### Verificaciones Pre-Deploy

```bash
# Tests (143 deben pasar)
pnpm test

# TypeScript type-safe
pnpm run typecheck

# Boundaries arquitectónicos (ADR-001)
pnpm run boundaries

# Accesibilidad WCAG AA (39/39)
pnpm run check:contrast
```

## 📍 Rutas de Navegación

### Públicas
- `/` → Landing page profesional
- `/login` → OAuth con Google

### Autenticadas
- `/mi-trabajo` → Home del usuario (Mi trabajo)
- `/contexto` → Seleccionar contexto organizacional
- `/needs` → Listar necesidades registradas
- `/needs/new` → Registrar nueva necesidad
- `/challenges` → Listar desafíos (necesidades convertidas)
- `/indicators` → Indicadores operacionales
- `/admin/*` → Panel administrativo

## 🏗️ Arquitectura

**Stack Tecnológico:**
- **Frontend:** Next.js 16.3.4 + TypeScript + CSS Modules
- **Backend:** NestJS 10+ + TypeScript
- **BD:** PostgreSQL 18 + RLS (Row Level Security)
- **Autenticación:** OAuth2 PKCE (Google) + HttpOnly SameSite cookies
- **Desploy:** Vercel (Frontend) + Railway/Cloud Run (Backend, por configurar)

**Seguridad:**
- Multi-tenancy obligatorio (RLS en todas las tablas de dominio)
- RequestContext middleware para inyectar tenant
- PolicyGuard global para autorización
- Sesión BFF con cookies HttpOnly
- Helmet para headers de seguridad

**Observabilidad:**
- Logging JSON centralizado (correlationId, tenant, endpoint, status, latency)
- Audit events append-only para cambios de dominio
- Health endpoint: `/api/v1/health`

## 📊 Flujo Principal

1. **Industria registra necesidad** → Entra con contexto, documentos, descripción
2. **IA sugiere estructura** → Propone clasificación, dimensiones, indicadores
3. **Universidad valida** → Acepta, rechaza o edita sugerencias
4. **Necesidad → Desafío** → Se mapean recursos, alcance, responsables
5. **Auditoría completa** → Cada cambio registrado con quién, cuándo, por qué

## 🔐 Roles y Permisos

Tres roles principales en 3 capas de membership:

| Rol | Contexto | Permisos |
|-----|----------|----------|
| **Originante** | Industria | Crear necesidades, ver propias, no validar |
| **Estructurador** | Universidad | Crear/editar necesidades, validar, sugerir estructura |
| **Contextualizador** | Estado | Ver todas, mapear recursos, crear desafíos |

- Cambiar de contexto recalcula permisos (no otorga nuevos)
- RLS obligatorio en toda query de dominio
- PolicyGuard valida en cada endpoint

## 📝 Documentación

- `CLAUDE.md` → Instrucciones permanentes para desarrollo
- `DEPLOYMENT_PRODUCTION.md` → Guía de deployment a Vercel
- `/docs/adr/` → Architecture Decision Records
- `/packages/ui/src/styles/tokens.css` → Sistema visual centralizado

## 🚢 Deployment

### Ambiente Local
```bash
pnpm dev  # Levanta todo: PostgreSQL, API, Frontend
```

### Vercel (Automático)
1. Push a `main` en GitHub
2. GitHub Actions ejecuta: test → build → deploy Vercel
3. Frontend en `https://vinculaterritorio.vercel.app`

### API Producción (Por Configurar)
- Opciones: Railway, Cloud Run, Cloud SQL para BD
- Revisar `DEPLOYMENT_PRODUCTION.md` para pasos

## 🧪 Testing

- **Unitarios:** Vitest (servicios de dominio, adaptadores)
- **E2E:** Playwright (flujos completos OAuth, contexto, necesidades)
- **Cobertura:** 143 tests pasando
- Ejecutar: `pnpm test`

## 📦 Estructura de Carpetas

```
vinculaterritorio-repo/
├── apps/
│   ├── api/                 # NestJS backend
│   │   ├── src/
│   │   │   ├── controllers/ # HTTP endpoints
│   │   │   ├── services/    # Lógica de dominio
│   │   │   └── modules/     # Auth, Needs, Challenges, etc.
│   └── web/                 # Next.js frontend
│       ├── src/app/         # App router (rutas)
│       ├── src/components/  # UI components
│       ├── src/contexts/    # React contexts (Session, etc.)
│       └── src/services/    # API client, servicios
├── packages/
│   ├── auth/                # @vt/auth (SessionService, Guards)
│   └── ui/                  # @vt/ui (componentes, tokens CSS)
└── .github/workflows/       # CI/CD (test → build → deploy)
```

## 🎨 Sistema Visual

Fuente única de verdad: `packages/ui/src/styles/tokens.css`

- **Densidades:** comfortable (1440px+), compact (1024px+)
- **Temas:** light (default), dark
- **Tokens:** semánticos, espaciado, tipografía, movimiento
- **Accesibilidad:** WCAG AA (4.5:1 texto, 3:1 bordes)
- **Motion:** 100-250ms (sin entrada de datos)

## 📞 Contacto

Proyecto impulsado por la Región de Ñuble como iniciativa de transformación territorial.

---

**Status:** SaaS Production-Ready · Build 2026-09-06
