# GitHub CLI wrapper for Windows PowerShell. Mirrors scripts/gh-vt.sh without Git Bash.
# Reads the sole credential source (.env root), scopes GH_TOKEN to this process,
# verifies the official account, and never prints the token.
[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $GhArgs
)

$ErrorActionPreference = 'Stop'
$expectedLogin = 'vinculaterritorio'
$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot '.env'
$exitCode = 0
$previousToken = $env:GH_TOKEN
$hadPreviousToken = Test-Path Env:\GH_TOKEN

try {
    if (-not (Test-Path -LiteralPath $envPath -PathType Leaf)) {
        throw 'gh-vt: no existe el .env raíz (única fuente de variables).'
    }

    $tokenLine = Get-Content -LiteralPath $envPath | Where-Object { $_ -match '^GITHUB_TOKEN_CLASIC=' } | Select-Object -First 1
    if (-not $tokenLine) {
        throw 'gh-vt: GITHUB_TOKEN_CLASIC no está configurado en el .env raíz.'
    }

    $token = $tokenLine.Substring('GITHUB_TOKEN_CLASIC='.Length).Trim()
    if ($token.Length -ge 2 -and $token.StartsWith('"') -and $token.EndsWith('"')) {
        $token = $token.Substring(1, $token.Length - 2)
    }
    if ([string]::IsNullOrWhiteSpace($token)) {
        throw 'gh-vt: GITHUB_TOKEN_CLASIC está vacío.'
    }
    if (-not $GhArgs -or $GhArgs.Count -eq 0) {
        throw 'Uso: .\scripts\gh-vt.ps1 <orden gh> [argumentos]'
    }

    $gh = Get-Command gh.exe -CommandType Application -ErrorAction Stop
    $env:GH_TOKEN = $token
    $identity = (& $gh.Source api user --jq .login | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $identity -ne $expectedLogin) {
        [Console]::Error.WriteLine("gh-vt: la credencial no identifica a '$expectedLogin'; no se ejecuta la orden.")
        $exitCode = 3
    }
    else {
        & $gh.Source @GhArgs
        $exitCode = $LASTEXITCODE
    }
}
catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    $exitCode = 2
}
finally {
    if ($hadPreviousToken) {
        $env:GH_TOKEN = $previousToken
    }
    else {
        Remove-Item Env:\GH_TOKEN -ErrorAction SilentlyContinue
    }
}

exit $exitCode
