# wait-for-docker.ps1 — Monitor Docker e inicio automático de docker-compose
# Ejecutar en background: powershell -NoProfile -ExecutionPolicy Bypass -File wait-for-docker.ps1

Write-Host "🐳 Aguardando Docker Desktop..." -ForegroundColor Cyan
Write-Host "   (Este proceso se puede dejar corriendo en background)" -ForegroundColor Gray

$maxWait = 600  # 10 minutos
$waited = 0
$dockerReady = $false

while ($waited -lt $maxWait) {
  try {
    docker ps 2>$null | Out-Null
    $dockerReady = $true
    break
  } catch {
    $waited += 10
    if ($waited % 60 -eq 0) {
      Write-Host "   ⏳ $([int]($waited/60)) minutos..." -ForegroundColor Gray
    }
    Start-Sleep -Seconds 10
  }
}

if ($dockerReady) {
  Write-Host "✅ Docker está listo!" -ForegroundColor Green
  Write-Host ""

  cd "F:\Code\VT"

  Write-Host "🚀 Levantando contenedores..." -ForegroundColor Cyan

  # Cargar variables
  if (Test-Path ".env.docker") {
    Get-Content .env.docker | ForEach-Object {
      if ($_ -match '^\s*([^#][^=]*?)=(.*)$') {
        $name = $matches[1].Trim()
        $value = $matches[2].Trim()
        [Environment]::SetEnvironmentVariable($name, $value, "Process")
      }
    }
  }

  # Ejecutar docker-compose
  docker-compose up -d

  Write-Host "⏳ Esperando que los servicios se estabilicen..." -ForegroundColor Yellow
  Start-Sleep -Seconds 30

  Write-Host ""
  Write-Host "✨ Todo listo!" -ForegroundColor Green
  Write-Host ""
  Write-Host "📊 Estado:" -ForegroundColor Cyan
  docker-compose ps

  Write-Host ""
  Write-Host "🌐 Acceso (abre en el navegador):" -ForegroundColor Green
  Write-Host "   http://localhost:3000" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "📝 Logs:" -ForegroundColor Yellow
  Write-Host "   docker-compose logs -f"

} else {
  Write-Host "❌ Docker no se pudo iniciar después de 10 minutos." -ForegroundColor Red
  Write-Host ""
  Write-Host "💡 Intenta:" -ForegroundColor Yellow
  Write-Host "   1. Abrir Docker Desktop manualmente"
  Write-Host "   2. Esperar a que esté completamente iniciado"
  Write-Host "   3. Ejecutar: cd F:\Code\VT && docker-compose up -d"
}
