#!/bin/bash

# 🚀 Setup Automatizado Infraestructura Producción - VinculaTerritorio
# Uso: bash setup-infra.sh

set -e

echo "╔════════════════════════════════════════════════════════════╗"
echo "║  🚀 Setup Producción - VinculaTerritorio                  ║"
echo "╚════════════════════════════════════════════════════════════╝"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 1. Verifica que tienes las herramientas
echo -e "${BLUE}[1/7]${NC} Verificando herramientas instaladas..."
command -v psql &> /dev/null || echo "⚠️  psql no instalado (necesario para BD)"
command -v railway &> /dev/null || echo "⚠️  railway CLI no instalado"
command -v vercel &> /dev/null || echo "⚠️  vercel CLI no instalado"
echo ""

# 2. Crear archivo .env.production
echo -e "${BLUE}[2/7]${NC} Creando archivo de variables de entorno..."
cat > .env.production.local <<'EOF'
# 🔴 REEMPLAZA ESTO CON TUS VALORES REALES

# Base de Datos (Neon)
DATABASE_URL=postgresql://USER:PASSWORD@HOSTNAME/DATABASE?sslmode=require
DATABASE_RUNTIME_ROLE=vt_app_runtime
PGSSLMODE=require

# Google OAuth2
AUTH0_DOMAIN=https://accounts.google.com
AUTH0_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com
AUTH0_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
AUTH0_GOOGLE_CONNECTION=google-oauth2
AUTH0_SCOPE=openid profile email
AUTH0_POST_LOGIN_PATH=/
OIDC_REDIRECT_URI=https://api.vinculaterritorio.cl/api/v1/auth/callback

# Frontend
APP_BASE_URL=https://vinculaterritorio.cl
API_ORIGIN=https://api.vinculaterritorio.cl
NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1

# Node
NODE_ENV=production
PORT=3000

# Sesión
SESSION_IDLE_TTL_SECONDS=3600
SESSION_ABSOLUTE_TTL_SECONDS=43200
LOGIN_TRANSACTION_TTL_SECONDS=600

# IA (Opcional)
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=gemini-2.5-flash
VT_AI_PROVIDER=gemini
EOF

echo -e "${GREEN}✓${NC} Creado: .env.production.local"
echo -e "${YELLOW}⚠️  IMPORTANTE: Edita .env.production.local con tus valores reales${NC}"
echo ""

# 3. Instruir sobre BD
echo -e "${BLUE}[3/7]${NC} Configurar Base de Datos (Neon)..."
echo "Pasos:"
echo "  1. Ir a https://console.neon.tech"
echo "  2. Crear proyecto 'VinculaTerritorio'"
echo "  3. Copiar DATABASE_URL → .env.production.local"
echo "  4. Ejecutar migraciones:"
echo ""
echo "    export DATABASE_URL='tu_url_aqui'"
echo "    psql \$DATABASE_URL -f vinculaterritorio-repo/db/migrations/0001_identity_core.sql"
echo "    psql \$DATABASE_URL -f vinculaterritorio-repo/db/migrations/0002_need_challenge_audit.sql"
echo "    psql \$DATABASE_URL -f vinculaterritorio-repo/db/migrations/0003_roles_rls.sql"
echo ""

# 4. Instruir sobre Railway
echo -e "${BLUE}[4/7]${NC} Configurar Backend (Railway)..."
echo "Pasos:"
echo "  1. npm install -g @railway/cli"
echo "  2. railway login"
echo "  3. railway init (seleccionar Node.js)"
echo "  4. Agregar variables a Railway Dashboard:"
echo "    - Todas las del .env.production.local"
echo "    - Railway auto-deploya desde main branch"
echo ""

# 5. Instruir sobre Google OAuth
echo -e "${BLUE}[5/7]${NC} Configurar Google OAuth2..."
echo "Pasos:"
echo "  1. Ir a https://console.cloud.google.com"
echo "  2. Crear proyecto 'VinculaTerritorio'"
echo "  3. OAuth Consent Screen → Agregar scopes"
echo "  4. Credenciales → OAuth 2.0 Client ID (Web Application)"
echo "  5. Authorized redirect URIs:"
echo "    - https://api.vinculaterritorio.cl/api/v1/auth/callback"
echo "    - http://localhost:3001/api/v1/auth/callback"
echo "  6. Copiar CLIENT_ID y CLIENT_SECRET → .env.production.local"
echo ""

# 6. Instruir sobre Vercel
echo -e "${BLUE}[6/7]${NC} Actualizar Vercel..."
echo "Pasos:"
echo "  1. Vercel Dashboard → Settings → Environment Variables"
echo "  2. Agregar variables del .env.production.local"
echo "  3. Redeploy: vercel deploy --prod"
echo ""

# 7. Validación
echo -e "${BLUE}[7/7]${NC} Validar Setup..."
echo "Tests:"
echo "  1. curl -I https://vinculaterritorio.cl"
echo "  2. curl https://api.vinculaterritorio.cl/api/v1/health"
echo "  3. pnpm test:e2e -- build-validation.spec.ts"
echo ""

echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✓ Script de setup completado${NC}"
echo ""
echo "Próximo paso: Edita .env.production.local con tus valores reales"
echo ""
echo "Documentación detallada: SETUP_PRODUCCION_AUTOMATIZADO.md"
echo ""
