# docker-setup.ps1 - Setup inicial para Docker Compose (Windows)
# Uso: powershell.exe -ExecutionPolicy Bypass -File docker-setup.ps1

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

Write-Host "VinculaTerritorio - Docker Setup (Windows)" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Host "[ERROR] Docker no esta instalado o no esta en PATH." -ForegroundColor Red
  Write-Host "Descargar: https://www.docker.com/products/docker-desktop" -ForegroundColor Yellow
  exit 1
}

$dockerVersion = docker --version
Write-Host "[OK] Docker encontrado: $dockerVersion" -ForegroundColor Green

try {
  docker compose version | Out-Null
} catch {
  Write-Host "[ERROR] Docker Compose v2 no esta disponible." -ForegroundColor Red
  Write-Host "Abre Docker Desktop y espera a que termine de iniciar." -ForegroundColor Yellow
  exit 1
}

Write-Host ""

if (Test-Path ".env.docker") {
  Write-Host "Cargando variables de .env.docker..." -ForegroundColor Yellow
  Get-Content ".env.docker" | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $parts = $line.Split("=", 2)
      $name = $parts[0].Trim()
      $value = $parts[1].Trim()
      [Environment]::SetEnvironmentVariable($name, $value, "Process")
      Write-Host "  [VAR] $name" -ForegroundColor Gray
    }
  }
  Write-Host "[OK] Variables cargadas" -ForegroundColor Green
} else {
  Write-Host "[WARN] .env.docker no encontrado. Usando valores por defecto." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Levantando contenedores..." -ForegroundColor Cyan
if (Test-Path ".env.docker") {
  docker compose --env-file .env.docker up -d
} else {
  docker compose up -d
}
if ($LASTEXITCODE -ne 0) {
  Write-Host "[ERROR] No se pudieron levantar los contenedores. Verifica Docker Desktop en ejecucion." -ForegroundColor Red
  exit 1
}

Write-Host ""
Write-Host "Validando PostgreSQL..." -ForegroundColor Yellow
# Se ESPERA, no se comprueba una vez. `docker compose up -d` vuelve cuando el
# contenedor arranca, no cuando PostgreSQL acepta conexiones: entre las dos cosas
# hay varios segundos, asi que una sola comprobacion aqui fallaba casi siempre y
# el mensaje culpaba a la base de un problema de tiempos. El bucle de espera
# estaba en HEAD y el merge del 07-09-2026 se lo llevo; se restaura.
$maxWait = 30
$waited = 0
$listo = $false
while ($waited -lt $maxWait) {
  docker compose exec -T postgres pg_isready -U vt_migrator -d vt_dev 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) { $listo = $true; break }
  Start-Sleep -Seconds 1
  $waited += 1
}
if (-not $listo) {
  Write-Host "[ERROR] PostgreSQL no esta listo tras $maxWait s en el contenedor." -ForegroundColor Red
  exit 1
}
Write-Host "  PostgreSQL listo tras $waited s." -ForegroundColor Green
docker compose exec -T postgres psql -U vt_app -d vt_dev -c "SELECT 1 AS ok;" | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "[ERROR] vt_app no pudo conectar a vt_dev. Revisa bootstrap de roles." -ForegroundColor Red
  exit 1
}
Write-Host "[OK] Conexion de aplicacion validada (vt_app)." -ForegroundColor Green

Write-Host ""
Write-Host "Estado de contenedores:" -ForegroundColor Cyan
docker compose ps
if ($LASTEXITCODE -ne 0) {
  Write-Host "[ERROR] No se pudo consultar el estado de contenedores." -ForegroundColor Red
  exit 1
}

Write-Host ""
Write-Host "Acceso:" -ForegroundColor Green
Write-Host "   Frontend:  http://localhost:3000"
Write-Host "   API:       http://localhost:3001/api/v1"
Write-Host "   Postgres:  localhost:55432"

Write-Host ""
Write-Host "Logs:" -ForegroundColor Yellow
Write-Host "   docker compose logs -f"

Write-Host ""
Write-Host "[OK] Setup completado. Abre http://localhost:3000 en el navegador." -ForegroundColor Green
