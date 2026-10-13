#!/bin/bash
# POST-DEPLOY: Configura environment variables en Vercel
# Uso: DEPLOYMENT_URL=https://vt-web-xxx.vercel.app bash VERCEL_POST_DEPLOY.sh

set -e

DEPLOYMENT_URL="${DEPLOYMENT_URL:?DEPLOYMENT_URL no configurado}"
SCOPE="c4-all"

echo "🔧 Configurando Vercel environment variables..."
echo "📍 Deployment URL: $DEPLOYMENT_URL"

# Variables que cambian post-deploy
APP_BASE_URL="$DEPLOYMENT_URL"
OIDC_REDIRECT_URI="$DEPLOYMENT_URL/api/v1/auth/callback"

echo "✅ APP_BASE_URL=$APP_BASE_URL"
echo "✅ OIDC_REDIRECT_URI=$OIDC_REDIRECT_URI"

# Nota: vercel env add requiere interacción interactiva
# En CI/CD, usar Vercel API o dashboard manualmente
echo ""
echo "⚠️  Para actualizar env vars en Vercel:"
echo "   1. Ir a https://vercel.com/dashboard"
echo "   2. Seleccionar proyecto 'vinculaterritorio-repo'"
echo "   3. Settings → Environment Variables"
echo "   4. Editar:"
echo "      - APP_BASE_URL = $APP_BASE_URL"
echo "      - OIDC_REDIRECT_URI = $OIDC_REDIRECT_URI"
echo "   5. Presionar Redeploy"
echo ""
echo "✅ Script completado"
