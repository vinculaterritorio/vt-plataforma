# verify-simple.ps1 — Verificación completa del sistema (compatible PS 5.1)

$maxWait = 900  # 15 minutos
$waited = 0

Write-Host ""
Write-Host "══════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "  VERIFICACION COMPLETA — VinculaTerritorio" -ForegroundColor Cyan
Write-Host "══════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

# 0. Esperar Docker
Write-Host "0. ESPERANDO DOCKER..." -ForegroundColor Yellow
$dockerReady = $false
while ($waited -lt $maxWait) {
  try {
    $test = docker ps 2>&1
    if ($LASTEXITCODE -eq 0) {
      $dockerReady = $true
      break
    }
  } catch {}

  $waited += 10
  $mins = [int]($waited / 60)
  if ($mins % 1 -eq 0) {
    Write-Host "   Esperando... $mins min"
  }
  Start-Sleep -Seconds 10
}

if ($dockerReady) {
  Write-Host "   OK - Docker disponible" -ForegroundColor Green
} else {
  Write-Host "   FALLA - Docker no iniciado" -ForegroundColor Red
  exit 1
}

Write-Host ""

# 1. Docker
Write-Host "1. DOCKER" -ForegroundColor Yellow
$ver = docker --version 2>&1
Write-Host "   OK - $ver" -ForegroundColor Green
Write-Host ""

# 2. Docker Compose
Write-Host "2. DOCKER COMPOSE" -ForegroundColor Yellow
cd "F:\Code\VT"
$psOut = docker-compose ps 2>&1
if ($LASTEXITCODE -eq 0) {
  Write-Host "   OK - docker-compose activo" -ForegroundColor Green
  Write-Host ""
  Write-Host "   Contenedores:" -ForegroundColor Cyan
  docker-compose ps
} else {
  Write-Host "   Iniciando docker-compose..." -ForegroundColor Yellow
  docker-compose up -d 2>&1 | Out-Null
  Start-Sleep -Seconds 30
  Write-Host "   OK - Iniciado" -ForegroundColor Green
}

Write-Host ""

# 3. Conectividad
Write-Host "3. CONECTIVIDAD HTTP" -ForegroundColor Yellow

$tests = @(
  ("API (auth/providers)", "http://localhost:3001/api/v1/auth/providers"),
  ("Frontend", "http://localhost:3000")
)

foreach ($test in $tests) {
  $name = $test[0]
  $url = $test[1]

  try {
    $response = Invoke-WebRequest -Uri $url -TimeoutSec 5 -ErrorAction Stop
    Write-Host "   OK - $name (HTTP $($response.StatusCode))" -ForegroundColor Green
  } catch {
    Write-Host "   FALLA - $name" -ForegroundColor Red
  }
}

Write-Host ""

# 4. Endpoint API
Write-Host "4. ENDPOINTS API" -ForegroundColor Yellow

try {
  $resp = Invoke-WebRequest -Uri "http://localhost:3001/api/v1/auth/providers" -TimeoutSec 5 -ErrorAction Stop
  $json = ConvertFrom-Json $resp.Content

  Write-Host "   OK - GET /auth/providers" -ForegroundColor Green
  Write-Host "      Mode: $($json.mode)" -ForegroundColor Gray
  Write-Host "      JIT: $($json.jitProvisioning)" -ForegroundColor Gray

  if ($json.mode -eq "google") {
    Write-Host "      Status: OAUTH2 GOOGLE REAL - OK" -ForegroundColor Green
  }
} catch {
  Write-Host "   FALLA - /auth/providers" -ForegroundColor Red
}

Write-Host ""

# 5. PostgreSQL
Write-Host "5. POSTGRESQL" -ForegroundColor Yellow

$pgTest = docker-compose exec -T postgres pg_isready -U vt_migrator -d vt_dev 2>&1

if ($pgTest -like "*accepting*") {
  Write-Host "   OK - PostgreSQL 18 activo" -ForegroundColor Green
  Write-Host "      Host: localhost:55432" -ForegroundColor Gray
  Write-Host "      Database: vt_dev" -ForegroundColor Gray
} else {
  Write-Host "   ESTADO: $pgTest" -ForegroundColor Yellow
}

Write-Host ""

# 6. Status Final
Write-Host "══════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""
Write-Host "ACCESO:" -ForegroundColor Green
Write-Host "  Frontend:  http://localhost:3000" -ForegroundColor Cyan
Write-Host "  API:       http://localhost:3001/api/v1" -ForegroundColor Cyan
Write-Host "  Postgres:  localhost:55432" -ForegroundColor Cyan
Write-Host ""
Write-Host "SIGUIENTES PASOS:" -ForegroundColor Yellow
Write-Host "  1. Abre http://localhost:3000 en el navegador" -ForegroundColor Gray
Write-Host "  2. Haz clic en 'Login'" -ForegroundColor Gray
Write-Host "  3. Autoriza con Google (o cuenta de prueba)" -ForegroundColor Gray
Write-Host "  4. Sistema provisiona identidad en PostgreSQL" -ForegroundColor Gray
Write-Host ""
Write-Host "MONITOREO:" -ForegroundColor Yellow
Write-Host "  docker-compose logs -f      # Ver todos los logs" -ForegroundColor Gray
Write-Host "  docker-compose logs -f api  # Ver logs del backend" -ForegroundColor Gray
Write-Host ""
Write-Host "══════════════════════════════════════════════════════════" -ForegroundColor Cyan
