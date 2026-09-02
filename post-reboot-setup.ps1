$ScriptPath = "F:\Code\VT\post-reboot-setup.ps1"

# Esperar a que Windows se estabilice
Start-Sleep -Seconds 30

Write-Host "Post-Reboot Setup iniciado..." -ForegroundColor Cyan

# Verificar Docker
$maxWait = 300  # 5 minutos
$waited = 0
while ($waited -lt $maxWait) {
    try {
        $null = docker ps 2>
        if ($?) {
            Write-Host "✓ Docker disponible!" -ForegroundColor Green
            break
        }
    } catch {}
    Start-Sleep -Seconds 2
    $waited += 2
    if ($waited % 30 -eq 0) {
        Write-Host "  Esperando Docker... ($waited/$maxWait segundos)" -ForegroundColor Gray
    }
}

# Navegar al proyecto
cd "F:\Code\VT\vinculaterritorio-repo"

# Levantar docker-compose
if ($waited -lt $maxWait) {
    Write-Host "
Levantando docker-compose..." -ForegroundColor Cyan
    docker-compose up -d
    
    # Esperar a que servicios estén UP
    Start-Sleep -Seconds 30
    docker-compose ps
} else {
    Write-Host "⚠ Docker no disponible incluso después de 5 minutos" -ForegroundColor Yellow
    Write-Host "Intenta manualmente: docker-compose up -d" -ForegroundColor Yellow
}
