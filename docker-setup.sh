#!/bin/bash
# docker-setup.sh — Setup inicial para Docker Compose
# Uso: ./docker-setup.sh

set -e

echo "🐳 VinculaTerritorio — Docker Setup"
echo "===================================="
echo ""

# Verificar Docker
if ! command -v docker &> /dev/null; then
  echo "❌ Docker no está instalado."
  echo "📥 Descargar: https://www.docker.com/products/docker-desktop"
  exit 1
fi

if ! docker compose version > /dev/null 2>&1; then
  echo "❌ Docker Compose v2 no está disponible."
  echo "   Abre Docker Desktop y espera a que termine de iniciar."
  exit 1
fi

echo "✅ Docker encontrado: $(docker --version)"
echo ""

# Cargar variables de .env.docker
if [ -f .env.docker ]; then
  echo "📁 Cargando variables de .env.docker..."
  set -a
  # shellcheck disable=SC1091
  . ./.env.docker
  set +a
  echo "✅ Variables cargadas"
else
  echo "⚠️  .env.docker no encontrado. Usando valores por defecto."
fi

echo ""
echo "🚀 Levantando contenedores..."
if [ -f .env.docker ]; then
  docker compose --env-file .env.docker up -d
else
  docker compose up -d
fi

echo ""
echo "⏳ Esperando a que PostgreSQL esté listo..."
docker compose exec -T postgres pg_isready -U vt_migrator -d vt_dev > /dev/null 2>&1 || {
  echo "Aguardando conexión..."
  sleep 10
}

if ! docker compose exec -T postgres psql -U vt_app -d vt_dev -c "SELECT 1" > /dev/null 2>&1; then
  echo "❌ vt_app no pudo conectar a vt_dev. Revisa bootstrap de roles."
  exit 1
fi

echo "✅ PostgreSQL listo"
echo "✅ Conexión de aplicación validada (vt_app)."
echo ""
echo "📊 Estado de contenedores:"
docker compose ps

echo ""
echo "🌐 Acceso:"
echo "   Frontend:  http://localhost:3000"
echo "   API:       http://localhost:3001/api/v1"
echo "   Postgres:  localhost:55432"
echo ""
echo "📝 Logs:"
echo "   docker compose logs -f"
echo ""
echo "✨ Setup completado. Abre http://localhost:3000 en el navegador."
