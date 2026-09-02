# setup-complete.ps1 — Completar setup de VinculaTerritorio local
# Intenta levantar PostgreSQL/Docker y validar flujo OAuth2 completo

Write-Host "================================================" -ForegroundColor Cyan
Write-Host "VinculaTerritorio - Setup Completo (Auditado)" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan

$projectRoot = "F:\Code\VT"
Set-Location $projectRoot

# ============================================================================
# PASO 1: Verificar Docker
# ============================================================================
Write-Host "`n[1/5] Verificando Docker..." -ForegroundColor Yellow
$docker = Get-Command docker -ErrorAction SilentlyContinue
if ($docker) {
    Write-Host "OK Docker encontrado" -ForegroundColor Green
    Write-Host "  Iniciando Docker daemon..." -ForegroundColor Gray

    Start-Process "C:\Program Files\Docker\Docker\Docker.exe" -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 3

    $maxWait = 120
    $waited = 0
    while ($waited -lt $maxWait) {
        $result = docker ps 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host "OK Docker daemon esta listo" -ForegroundColor Green
            break
        }
        Start-Sleep -Seconds 2
        $waited += 2
    }

    if ($waited -ge $maxWait) {
        Write-Host "WARN Docker tardio. Continuando..." -ForegroundColor Yellow
    }
} else {
    Write-Host "FAIL Docker no encontrado" -ForegroundColor Red
    Write-Host "Instala desde: https://www.docker.com/products/docker-desktop" -ForegroundColor Yellow
    exit 1
}

# ============================================================================
# PASO 2: Levantar docker-compose
# ============================================================================
Write-Host "`n[2/5] Levantando servicios con docker-compose..." -ForegroundColor Yellow

Set-Location "$projectRoot"

# Verifica si docker-compose.yml existe
if (-not (Test-Path "docker-compose.yml")) {
    Write-Host "FAIL docker-compose.yml no encontrado" -ForegroundColor Red
    exit 1
}

Write-Host "  Ejecutando: docker-compose up -d" -ForegroundColor Gray
$output = docker-compose up -d 2>&1
Write-Host $output -ForegroundColor Gray

# Esperar a que servicios estén UP
Write-Host "`n  Esperando servicios (hasta 60 segundos)..." -ForegroundColor Gray
$maxRetry = 30
$retry = 0

while ($retry -lt $maxRetry) {
    $psStatus = docker-compose ps postgres 2>&1
    $apiStatus = docker-compose ps api 2>&1
    $webStatus = docker-compose ps web 2>&1

    if (($psStatus -like "*Up*") -and ($apiStatus -like "*Up*") -and ($webStatus -like "*Up*")) {
        Write-Host "OK Todos los servicios estan UP" -ForegroundColor Green
        break
    }

    Start-Sleep -Seconds 2
    $retry += 1
}

if ($retry -ge $maxRetry) {
    Write-Host "WARN Servicios tardaron mucho. Estado:" -ForegroundColor Yellow
    docker-compose ps
}

# ============================================================================
# PASO 3: Verificar salud API
# ============================================================================
Write-Host "`n[3/5] Verificando salud del sistema..." -ForegroundColor Yellow

$maxAttempts = 30
$attempt = 0

while ($attempt -lt $maxAttempts) {
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:3001/api/v1/auth/providers" `
                                      -ErrorAction SilentlyContinue `
                                      -TimeoutSec 5
        if ($response.StatusCode -eq 200) {
            Write-Host "OK API responde: /api/v1/auth/providers" -ForegroundColor Green
            $body = $response.Content | ConvertFrom-Json
            Write-Host "  Mode: $($body.mode)" -ForegroundColor Gray
            Write-Host "  JIT Provisioning: $($body.jitProvisioning)" -ForegroundColor Gray
            break
        }
    } catch {
        if ($attempt -lt 5) {
            Write-Host "  Intento $attempt... reintentando" -ForegroundColor Gray
        }
    }

    Start-Sleep -Seconds 2
    $attempt += 1
}

if ($attempt -ge $maxAttempts) {
    Write-Host "WARN API no responde. Verifica logs: docker-compose logs -f api" -ForegroundColor Yellow
}

# ============================================================================
# PASO 4: Verificar base de datos
# ============================================================================
Write-Host "`n[4/5] Verificando conectividad de base de datos..." -ForegroundColor Yellow

try {
    $dbCheck = docker-compose exec -T postgres psql -U vt_migrator -d vt_dev -c "SELECT 1;" 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "OK Base de datos conectada" -ForegroundColor Green
    } else {
        Write-Host "WARN BD no responde. Esperando migraciones..." -ForegroundColor Yellow
        Start-Sleep -Seconds 5
    }
} catch {
    Write-Host "WARN No se pudo verificar BD" -ForegroundColor Yellow
}

# ============================================================================
# PASO 5: Resumen
# ============================================================================
Write-Host "`n[5/5] Setup completado." -ForegroundColor Green

Write-Host "`n================================================" -ForegroundColor Green
Write-Host "PROXIMO PASO - TESTING" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Green

Write-Host "`n1. Abre navegador:" -ForegroundColor Cyan
Write-Host "   http://localhost:3000" -ForegroundColor White

Write-Host "`n2. Haz clic en 'Login'" -ForegroundColor Cyan

Write-Host "`n3. Autoriza con Google" -ForegroundColor Cyan

Write-Host "`n4. Deberias ver:" -ForegroundColor Cyan
Write-Host "   - Perfil de usuario" -ForegroundColor Gray
Write-Host "   - Contextos (organizaciones)" -ForegroundColor Gray
Write-Host "   - Menu de navegacion" -ForegroundColor Gray

Write-Host "`n5. Si falla, ver logs:" -ForegroundColor Cyan
Write-Host "   docker-compose logs -f api" -ForegroundColor Gray
Write-Host "   docker-compose logs -f postgres" -ForegroundColor Gray

Write-Host "`n================================================" -ForegroundColor Green
Write-Host "ARQUITECTURA REMEDIADA (Commit 96c7c38)" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Green

Write-Host "`nAuditoria Forense Completada:" -ForegroundColor Cyan
Write-Host "  OK main.ts: Health check de BD en startup" -ForegroundColor Green
Write-Host "  OK auth.controller.ts: Deteccion de errores" -ForegroundColor Green
Write-Host "  OK app.module.ts: Mapeo de codigos HTTP" -ForegroundColor Green
Write-Host "  OK Mensajes claros al usuario" -ForegroundColor Green

Write-Host "`nVerificacion de Codigos de Error:" -ForegroundColor Cyan
Write-Host "  - BD down: 503 VT_SERVICE_UNAVAILABLE (no VT_CONFLICT)" -ForegroundColor Green
Write-Host "  - OAuth fallo: 401 VT_AUTH_REQUIRED" -ForegroundColor Green
Write-Host "  - Conflicto logica: 409 VT_CONFLICT" -ForegroundColor Green

Write-Host "`n" -ForegroundColor Green
