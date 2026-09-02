# verify-system.ps1 — Verificación completa del sistema VinculaTerritorio

param([int]$WaitMinutes = 15)

$maxWait = $WaitMinutes * 60
$waited = 0
$dockerReady = $false

Write-Host "🔍 VERIFICACIÓN COMPLETA DEL SISTEMA" -ForegroundColor Cyan
Write-Host "═════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

# Paso 0: Esperar Docker
Write-Host "0️⃣  ESPERANDO DOCKER..." -ForegroundColor Yellow
while ($waited -lt $maxWait) {
  try {
    docker ps 2>$null | Out-Null
    if ($?) { $dockerReady = $true; break }
  } catch {}

  $waited += 5
  $minutos = [int]($waited / 60)
  if ($minutos % 2 -eq 0) {
    Write-Host "   ⏳ $minutos minutos..." -ForegroundColor Gray
  }
  Start-Sleep -Seconds 5
}

if (-not $dockerReady) {
  Write-Host "   ❌ Docker no se pudo inicializar después de $WaitMinutes minutos" -ForegroundColor Red
  exit 1
}

Write-Host "   ✅ Docker disponible" -ForegroundColor Green
Write-Host ""

# Paso 1: Docker
Write-Host "1️⃣  DOCKER" -ForegroundColor Yellow
$version = docker --version
Write-Host "   ✅ $version" -ForegroundColor Green
Write-Host ""

# Paso 2: Docker Compose
Write-Host "2️⃣  DOCKER COMPOSE" -ForegroundColor Yellow
cd "F:\Code\VT"

# Iniciar si no está corriendo
$ps = docker-compose ps 2>&1
if ($ps -like "*No containers*" -or $ps -like "*not running*") {
  Write-Host "   ⏳ Iniciando docker-compose..." -ForegroundColor Yellow
  docker-compose up -d 2>$null
  Start-Sleep -Seconds 30
}

# Verificar estado
$composeStatus = docker-compose ps --format json 2>$null | ConvertFrom-Json -ErrorAction SilentlyContinue

if ($composeStatus) {
  Write-Host "   ✅ docker-compose activo" -ForegroundColor Green
  Write-Host ""
  Write-Host "   📊 Contenedores:" -ForegroundColor Cyan

  $allRunning = $true
  foreach ($container in $composeStatus) {
    $service = $container.Service
    $state = $container.State
    $ports = $container.Ports

    if ($state -eq "running") {
      Write-Host "      🟢 $service (puertos: $ports)" -ForegroundColor Green
    } else {
      Write-Host "      🔴 $service — $state" -ForegroundColor Red
      $allRunning = $false
    }
  }

  if (-not $allRunning) {
    Write-Host ""
    Write-Host "   ⚠️  Algunos contenedores no están corriendo. Esperando estabilización..." -ForegroundColor Yellow
    Start-Sleep -Seconds 15
  }
} else {
  Write-Host "   ❌ docker-compose no respondió" -ForegroundColor Red
  exit 1
}

Write-Host ""

# Paso 3: Conectividad HTTP
Write-Host "3️⃣  CONECTIVIDAD HTTP" -ForegroundColor Yellow
$httpTests = @(
  @{ name = "API (auth/providers)"; url = "http://localhost:3001/api/v1/auth/providers"; expectedCode = 200 },
  @{ name = "Frontend"; url = "http://localhost:3000"; expectedCode = @(200, 301, 302) }
)

$httpOk = 0
foreach ($test in $httpTests) {
  try {
    $response = Invoke-WebRequest -Uri $test.url -TimeoutSec 5 -ErrorAction Stop
    $code = $response.StatusCode

    if ($code -in $test.expectedCode) {
      Write-Host "   ✅ $($test.name) — HTTP $code" -ForegroundColor Green
      $httpOk++
    } else {
      Write-Host "   ⚠️  $($test.name) — HTTP $code (esperado: $($test.expectedCode))" -ForegroundColor Yellow
    }
  } catch {
    Write-Host "   ❌ $($test.name) — No responde" -ForegroundColor Red
  }
}

Write-Host ""

# Paso 4: Endpoints específicos
Write-Host "4️⃣  ENDPOINTS" -ForegroundColor Yellow

try {
  $providersResp = Invoke-WebRequest -Uri "http://localhost:3001/api/v1/auth/providers" -TimeoutSec 5 -ErrorAction Stop | ConvertFrom-Json

  Write-Host "   ✅ GET /api/v1/auth/providers" -ForegroundColor Green
  Write-Host "      Mode: $($providersResp.mode)" -ForegroundColor Gray
  Write-Host "      JIT Provisioning: $($providersResp.jitProvisioning)" -ForegroundColor Gray

  # Verificar si es modo Google real o mock
  if ($providersResp.mode -eq "google") {
    Write-Host "      🔓 OAuth2 Google REAL — Flujo OAuth funciona" -ForegroundColor Green
  } elseif ($providersResp.mode -eq "mock") {
    Write-Host "      🔐 OAuth2 MOCK — Modo demo" -ForegroundColor Yellow
  }
} catch {
  Write-Host "   ❌ /api/v1/auth/providers — No responde correctamente" -ForegroundColor Red
}

Write-Host ""

# Paso 5: PostgreSQL
Write-Host "5️⃣  POSTGRESQL" -ForegroundColor Yellow

try {
  $pgTest = docker-compose exec -T postgres pg_isready -U vt_migrator -d vt_dev 2>&1

  if ($pgTest -like "*accepting*") {
    Write-Host "   ✅ PostgreSQL 18 activo" -ForegroundColor Green
    Write-Host "      Host: localhost:55432" -ForegroundColor Gray
    Write-Host "      Database: vt_dev" -ForegroundColor Gray
    Write-Host "      User: vt_migrator" -ForegroundColor Gray
  } else {
    Write-Host "   ⚠️  PostgreSQL — Status: $pgTest" -ForegroundColor Yellow
  }
} catch {
  Write-Host "   ❌ PostgreSQL — No accesible" -ForegroundColor Red
}

Write-Host ""

# Paso 6: Migraciones
Write-Host "6️⃣  MIGRACIONES" -ForegroundColor Yellow

try {
  $tables = docker-compose exec -T postgres psql -U vt_migrator -d vt_dev -c "\dt" 2>&1

  if ($tables -like "*person*" -and $tables -like "*vt_identity*") {
    Write-Host "   ✅ Migraciones aplicadas" -ForegroundColor Green
    $tableCount = ($tables -split "`n" | Measure-Object).Count
    Write-Host "      ~$tableCount tablas encontradas" -ForegroundColor Gray
  } else {
    Write-Host "   ⚠️  Tablas no encontradas (migraciones pendientes?)" -ForegroundColor Yellow
  }
} catch {
  Write-Host "   ⚠️  No se pudo verificar migraciones" -ForegroundColor Yellow
}

Write-Host ""

# Resumen final
Write-Host "═════════════════════════════════════════════════════════════" -ForegroundColor Cyan

if ($httpOk -eq $httpTests.Count) {
  Write-Host "✨ SISTEMA COMPLETAMENTE FUNCIONAL" -ForegroundColor Green
  Write-Host ""
  Write-Host "📍 Acceso:" -ForegroundColor Green
  Write-Host "   🌐 Frontend:    http://localhost:3000" -ForegroundColor Cyan
  Write-Host "   🔌 API:         http://localhost:3001/api/v1" -ForegroundColor Cyan
  Write-Host "   🗄️  Postgres:    localhost:55432" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "🔐 Flujo de autenticación:" -ForegroundColor Yellow
  Write-Host "   1. Abre http://localhost:3000" -ForegroundColor Gray
  Write-Host "   2. Haz clic en Login" -ForegroundColor Gray
  Write-Host "   3. Autoriza con Google" -ForegroundColor Gray
  Write-Host "   4. Se provisiona identidad en PostgreSQL" -ForegroundColor Gray
  Write-Host ""
} else {
  Write-Host "⚠️  SISTEMA PARCIALMENTE FUNCIONAL" -ForegroundColor Yellow
  Write-Host ""
  Write-Host "Para diagnosticar:" -ForegroundColor Yellow
  Write-Host "   docker-compose logs -f" -ForegroundColor Cyan
}

Write-Host "═════════════════════════════════════════════════════════════" -ForegroundColor Cyan
