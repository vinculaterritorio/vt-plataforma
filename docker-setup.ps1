# docker-setup.ps1 — Setup inicial para Docker Compose (Windows)
# Uso: powershell.exe -ExecutionPolicy Bypass -File docker-setup.ps1

Write-Host "🐳 VinculaTerritorio — Docker Setup (Windows)" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

# Verificar Docker
try {
  $dockerVersion = docker --version
  Write-Host "✅ Docker encontrado: $dockerVersion" -ForegroundColor Green
} catch {
  Write-Host "❌ Docker no está instalado." -ForegroundColor Red
  Write-Host "📥 Descargar: https://www.docker.com/products/docker-desktop" -ForegroundColor Yellow
  exit 1
}

Write-Host ""

# Cargar variables de .env.docker
if (Test-Path ".env.docker") {
  Write-Host "📁 Cargando variables de .env.docker..." -ForegroundColor Yellow
  Get-Content .env.docker | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*?)=(.*)$') {
      $name = $matches[1].Trim()
      $value = $matches[2].Trim()
      [Environment]::SetEnvironmentVariable($name, $value, "Process")
      Write-Host "  ✓ $name" -ForegroundColor Gray
    }
  }
  Write-Host "✅ Variables cargadas" -ForegroundColor Green
} else {
  Write-Host "⚠️  .env.docker no encontrado. Usando valores por defecto." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "🚀 Levantando contenedores..." -ForegroundColor Cyan
docker-compose up -d

Write-Host ""
Write-Host "⏳ Esperando a que PostgreSQL esté listo..." -ForegroundColor Yellow
$maxWait = 30
$waited = 0
while ($waited -lt $maxWait) {
  try {
    docker-compose exec -T postgres pg_isready -U vt_migrator -d vt_dev 2>$null | Out-Null
    if ($?) { break }
  } catch {}
  Start-Sleep -Seconds 1
  $waited += 1
}

Write-Host "✅ PostgreSQL listo" -ForegroundColor Green
Write-Host ""

Write-Host "📊 Estado de contenedores:" -ForegroundColor Cyan
docker-compose ps

Write-Host ""
Write-Host "🌐 Acceso:" -ForegroundColor Green
Write-Host "   Frontend:  http://localhost:3000"
Write-Host "   API:       http://localhost:3001/api/v1"
Write-Host "   Postgres:  localhost:55432"

Write-Host ""
Write-Host "📝 Logs:" -ForegroundColor Yellow
Write-Host "   docker-compose logs -f"

Write-Host ""
Write-Host "✨ Setup completado. Abre http://localhost:3000 en el navegador." -ForegroundColor Green
