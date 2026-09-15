<#
.SYNOPSIS
    Puerta SAST local de VinculaTerritorio. Sin GitHub Actions, sin CI, sin despliegue.

.DESCRIPTION
    Repite localmente el analisis de CH-SAST-2026-VT-001 sobre el arbol de trabajo
    actual y vuelve a decidir la puerta con los mismos umbrales. Todo se ejecuta en
    esta maquina: ni una linea de codigo fuente sale de aqui.

    Lo unico que sale a la red:
      - semgrep descarga sus REGLAS del registry (--metrics=off, telemetria apagada);
      - pnpm audit consulta el registry npm con el arbol de dependencias.
    Con -Offline se saltan los dos y el informe lo dice, en vez de fingir cobertura.

.PARAMETER Offline
    No toca la red. Se salta semgrep y pnpm audit, y marca esos capitulos como
    NO EJECUTADOS. Ausencia de hallazgos no es ausencia de vulnerabilidades.

.PARAMETER SoloSemgrep
    Solo la capa semgrep. Util para iterar sobre una regla.

.EXAMPLE
    .\security\run-sast.ps1
    .\security\run-sast.ps1 -Offline

.OUTPUTS
    Codigo de salida:
      0 = PASS / PASS WITH OBSERVATIONS
      1 = FAIL  (Critical o High confirmados sin mitigar)
      2 = ERROR DE EJECUCION (una herramienta fallo; el resultado NO es opinable)
#>
[CmdletBinding()]
param(
    [switch]$Offline,
    [switch]$SoloSemgrep
)

# Un fallo de herramienta NO puede leerse como "sin hallazgos". Por eso 2, y no 0.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RAIZ      = Split-Path -Parent $PSScriptRoot
$EVIDENCIA = Join-Path $PSScriptRoot 'SAST_EVIDENCE'
$SEMGREP   = 'F:\C4A\chsecurity\.venv\Scripts\semgrep.exe'   # venv de CHSecurity

# Reglas fijadas: las mismas que produjeron el informe. Cambiarlas cambia el
# resultado, asi que se cambian aqui, a la vista, y no en la linea de comando.
$REGLAS = @(
    'p/default', 'p/owasp-top-ten', 'p/secrets',
    'p/react', 'p/sql-injection', 'p/javascript', 'p/typescript', 'p/docker'
)
$EXCLUIR = @('node_modules', 'dist', '.next', '.turbo', 'test-results', '.vercel', '.tmp', 'definicion', 'security')

function Escribir([string]$texto, [string]$color = 'Gray') { Write-Host $texto -ForegroundColor $color }
function Titulo([string]$t) { Escribir ''; Escribir "-- $t" 'Cyan' }

<#
.SYNOPSIS
    Ejecuta un binario externo capturando stderr, SIN que stderr aborte el script.

.DESCRIPTION
    EXISTE POR UN DEFECTO MEDIDO, NO POR ESTILO.

    En Windows PowerShell 5.1, redirigir el stderr de un ejecutable NATIVO con `2>`
    envuelve cada linea en un NativeCommandError. Con $ErrorActionPreference='Stop'
    ese error es TERMINANTE, asi que el script muere aunque el programa haya salido
    con codigo 0.

    Medido el 15-09-2026: la primera version de este script hacia
    `& $SEMGREP @args 2> semgrep.stderr.log`. Semgrep escribe su tabla de estado por
    stderr, escribio el SARIF entero (2,28 MB, exit 0) y AUN ASI el script salio con
    2 (ERROR DE EJECUCION) y dejo el log de stderr vacio, porque PowerShell se quedo
    las lineas como ErrorRecord en vez de escribirlas al archivo. Lo mismo le pasaba
    a `pnpm audit`, que emite un WARN por stderr.

    El modo -Offline no lo detecto nunca: salta exactamente esos dos pasos.

    Start-Process no tiene ese comportamiento: separa los flujos de verdad y el
    codigo de salida es el del proceso, no una opinion de PowerShell.
#>
function Invoke-Externo {
    param(
        [Parameter(Mandatory)][string]$Ruta,
        [Parameter(Mandatory)][string[]]$Argumentos,
        [Parameter(Mandatory)][string]$ArchivoSalida,
        [Parameter(Mandatory)][string]$ArchivoError,
        [string]$DirectorioTrabajo = $PWD
    )
    $p = Start-Process -FilePath $Ruta -ArgumentList $Argumentos `
        -WorkingDirectory $DirectorioTrabajo -NoNewWindow -Wait -PassThru `
        -RedirectStandardOutput $ArchivoSalida -RedirectStandardError $ArchivoError
    return $p.ExitCode
}

$fallos   = New-Object System.Collections.Generic.List[string]
$saltados = New-Object System.Collections.Generic.List[string]
$commit   = 'desconocido'
$rama     = 'desconocida'

try {
    if (-not (Test-Path $EVIDENCIA)) { New-Item -ItemType Directory -Path $EVIDENCIA | Out-Null }

    # ------------------------------------------------------------ 1. BASELINE
    Titulo 'Baseline reproducible'
    Push-Location $RAIZ
    try {
        $commit = (& git rev-parse HEAD).Trim()
        $rama   = (& git rev-parse --abbrev-ref HEAD).Trim()
        $sucio  = @(& git status --porcelain)
    }
    finally { Pop-Location }
    $fecha = (Get-Date).ToString('o')

    Escribir "  commit : $commit"
    Escribir "  rama   : $rama"
    Escribir "  fecha  : $fecha"
    if ($sucio.Count -gt 0) {
        Escribir "  AVISO  : $($sucio.Count) entradas sin commitear. Lo analizado NO es $commit exacto." 'Yellow'
    }
    @("commit=$commit", "rama=$rama", "fecha=$fecha", "entradas_sin_commitear=$($sucio.Count)") |
        Set-Content -Path (Join-Path $EVIDENCIA 'baseline-run.txt') -Encoding utf8

    # ------------------------------------------------------------- 2. SEMGREP
    Titulo 'Semgrep (SARIF)'
    if ($Offline) {
        Escribir '  [SALTADO] modo -Offline' 'Yellow'
        $saltados.Add('semgrep (modo offline: sin reglas del registry)')
    }
    elseif (-not (Test-Path $SEMGREP)) {
        throw "semgrep no encontrado en $SEMGREP. Instalalo o corre con -Offline."
    }
    else {
        $argumentos = @('--metrics=off')
        foreach ($r in $REGLAS)  { $argumentos += @('--config', $r) }
        foreach ($e in $EXCLUIR) { $argumentos += @('--exclude', $e) }
        $salida = Join-Path $EVIDENCIA 'semgrep.sarif.json'
        $argumentos += @('--timeout', '120', '--max-target-bytes', '1500000', '--sarif', '-o', $salida, '.')

        # UTF-8 obligatorio: la consola de esta maquina es cp1252 y semgrep muere
        # escribiendo el SARIF (UnicodeEncodeError) con el scan ya completo detras.
        $env:PYTHONUTF8 = '1'
        $env:PYTHONIOENCODING = 'utf-8'
        $codigo = Invoke-Externo -Ruta $SEMGREP -Argumentos $argumentos -DirectorioTrabajo $RAIZ `
            -ArchivoSalida (Join-Path $EVIDENCIA 'semgrep.stdout.log') `
            -ArchivoError  (Join-Path $EVIDENCIA 'semgrep.stderr.log')

        # 0 = sin hallazgos, 1 = con hallazgos, cualquier otro = fallo real.
        # En particular: 7 = configuracion invalida (p.ej. un ruleset que ya no existe
        # en el registry; `p/express` devuelve 404 y aborta el scan entero).
        if ($codigo -gt 1) {
            throw "semgrep fallo con codigo $codigo. Revisa $EVIDENCIA\semgrep.stderr.log"
        }
        # ConvertFrom-Json de 5.1 se atraganta con SARIF grandes; basta contar
        # ocurrencias de "ruleId", que aparece una vez por resultado.
        $crudo = Get-Content $salida -Raw -Encoding utf8
        if ([string]::IsNullOrWhiteSpace($crudo)) {
            throw "semgrep salio con $codigo pero el SARIF esta vacio. Un scan sin salida no es un scan sin hallazgos."
        }
        $n = ([regex]::Matches($crudo, '"ruleId"')).Count
        Escribir "  $n coincidencias brutas (sin deduplicar ni validar)"
    }

    if (-not $SoloSemgrep) {
        # --------------------------------------------------------- 3. ESLINT
        Titulo 'ESLint + eslint-plugin-security'
        $eslint = Join-Path $RAIZ 'node_modules\.bin\eslint.cmd'
        if (-not (Test-Path $eslint)) { throw "eslint no instalado. Corre 'pnpm install' primero." }
        Push-Location $RAIZ
        try {
            & $eslint apps/api/src -f json -o (Join-Path $EVIDENCIA 'eslint-api.json') --no-error-on-unmatched-pattern
            & $eslint apps/web/src apps/web/e2e -f json -o (Join-Path $EVIDENCIA 'eslint-web.json') --no-error-on-unmatched-pattern
            & $eslint packages/auth/src packages/contracts/src packages/ui/src -f json -o (Join-Path $EVIDENCIA 'eslint-packages.json') --no-error-on-unmatched-pattern
        }
        finally { Pop-Location }

        $errores = 0
        foreach ($f in @('eslint-api.json', 'eslint-web.json', 'eslint-packages.json')) {
            $j = Get-Content (Join-Path $EVIDENCIA $f) -Raw -Encoding utf8 | ConvertFrom-Json
            foreach ($arch in $j) { $errores += $arch.errorCount }
        }
        Escribir "  errores: $errores"
        if ($errores -gt 0) { $fallos.Add("ESLint reporta $errores errores") }

        # ------------------------------------ 4. SECRETOS EN LO VERSIONADO
        #
        # DOS FASES, Y LA SEGUNDA ES LA QUE IMPORTA.
        #
        # La primera version de esto tenia una sola fase y produjo 14 avisos de los
        # que UNO era real: los otros trece eran marcadores de documentacion
        # (USER:PASSWORD@host, vt_app:vt_password_dev, neon_user:PASSWORD) y un
        # fixture de prueba. Es exactamente el defecto contra el que avisa
        # scripts/check-secretos.mjs en su propia cabecera: una puerta ruidosa se
        # apaga, y una puerta apagada no protege de nada. Asi que se filtra por
        # FORMA, igual que hace esa: un marcador no tiene forma de secreto.
        #
        # La forma que se exige a una contrasena real: >=12 caracteres, con al
        # menos una minuscula, una mayuscula y un digito. 'NGFSXOlpjc4kPjUD' la
        # cumple; 'PASSWORD', 'vt_password_dev' y 'neon_user' no. No es infalible
        # -una contrasena real en minusculas se escaparia- y por eso NO sustituye
        # a la revision manual: sustituye a no mirar nada.
        Titulo 'Secretos en archivos versionados'

        function Tiene-FormaDeSecreto([string]$valor) {
            if ($valor.Length -lt 12) { return $false }
            return ($valor -cmatch '[a-z]') -and ($valor -cmatch '[A-Z]') -and ($valor -match '[0-9]')
        }

        # Patrones que identifican la credencial por si solos: cualquier coincidencia
        # es un hallazgo, sin segunda fase.
        $patronesDirectos = @(
            'GOCSPX-[A-Za-z0-9_-]{20,}',
            'AKIA[0-9A-Z]{16}',
            'ghp_[A-Za-z0-9]{36}',
            'BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY'
        )
        # Las dos formas SIN prefijo que check-secretos.mjs no puede ver por diseno, y
        # que son exactamente las que sobrevivieron al 09-09-2026. Estas SI pasan por
        # la segunda fase, porque su forma amplia atrapa marcadores.
        $patronSecretoB64 = '(SECRET|JWT_SECRET)[ ]*[:=][ ]*.?[A-Za-z0-9+/]{40,}={0,2}'
        $patronUrlConClave = '(postgres|postgresql|mysql|mongodb|redis|amqp)://[^:/@ ]+:[^@ ]+@'

        # scripts/pruebas/ queda fuera por el mismo motivo por el que
        # check-secretos.mjs se autoexcluye: sus fixtures DESCRIBEN las formas que se
        # buscan, asi que se encontrarian a si mismos.
        $rutas = @('--', ':!pnpm-lock.yaml', ':!security/', ':!scripts/pruebas/')

        $hallados = 0
        Push-Location $RAIZ
        try {
            foreach ($p in $patronesDirectos) {
                foreach ($linea in @(& git grep -nE $p @rutas 2>$null)) {
                    $partes = $linea -split ':', 3
                    # NUNCA se imprime el valor: solo archivo y linea. Un informe que copia
                    # el secreto lo reenvia a un sitio mas del que habria que sacarlo.
                    Escribir "  SECRETO  $($partes[0]):$($partes[1])  [prefijo reconocible, valor no impreso]" 'Red'
                    $hallados++
                }
            }

            foreach ($linea in @(& git grep -nE $patronSecretoB64 @rutas 2>$null)) {
                $partes = $linea -split ':', 3
                if ($partes[2] -cmatch '[:=][ ]*.?([A-Za-z0-9+/]{40,}={0,2})') {
                    if (Tiene-FormaDeSecreto $Matches[1]) {
                        Escribir "  SECRETO  $($partes[0]):$($partes[1])  [base64 en variable *SECRET*, $($Matches[1].Length) chars, valor no impreso]" 'Red'
                        $hallados++
                    }
                }
            }

            foreach ($linea in @(& git grep -nE $patronUrlConClave @rutas 2>$null)) {
                $partes = $linea -split ':', 3
                if ($partes[2] -cmatch '://[^:/@ ]+:([^@ ]+)@') {
                    if (Tiene-FormaDeSecreto $Matches[1]) {
                        Escribir "  SECRETO  $($partes[0]):$($partes[1])  [contrasena en URL de conexion, valor no impreso]" 'Red'
                        $hallados++
                    }
                }
            }
        }
        finally { Pop-Location }
        if ($hallados -gt 0) { $fallos.Add("$hallados credenciales con forma de secreto en archivos versionados") }
        else { Escribir '  ninguna con las formas vigiladas (los marcadores de documentacion pasan, como deben)' }

        # ------------------------------------------------ 5. DEPENDENCIAS (SCA)
        Titulo 'Dependencias (SCA)'
        if ($Offline) {
            Escribir '  [SALTADO] modo -Offline' 'Yellow'
            $saltados.Add('pnpm audit (modo offline: sin datos de vulnerabilidad actualizados)')
        }
        else {
            # EL SHIM .cmd, Y NO `pnpm` A SECAS.
            #
            # En esta maquina `Get-Command pnpm` resuelve a
            # C:\Users\herre\AppData\Roaming\npm\pnpm, que es un script de shell sin
            # extension. Start-Process no lo ejecuta y falla con "%1 no es una
            # aplicacion Win32 valida" -medido el 15-09-2026, ese fue el segundo
            # exit 2 de este script-. El shim que Windows si sabe lanzar es el .cmd.
            $pnpm = (Get-Command 'pnpm.cmd' -ErrorAction SilentlyContinue)
            if (-not $pnpm) { $pnpm = (Get-Command 'pnpm.exe' -ErrorAction SilentlyContinue) }
            if (-not $pnpm) { throw "No se encontro pnpm.cmd ni pnpm.exe en el PATH." }
            # Mismo motivo que en semgrep: pnpm emite un WARN por stderr y `2>` lo
            # convertiria en error terminante.
            $codigoAudit = Invoke-Externo -Ruta $pnpm.Source -Argumentos @('audit', '--json') -DirectorioTrabajo $RAIZ `
                -ArchivoSalida (Join-Path $EVIDENCIA 'pnpm-audit.json') `
                -ArchivoError  (Join-Path $EVIDENCIA 'pnpm-audit.stderr.log')
            # pnpm audit devuelve != 0 cuando HAY vulnerabilidades: eso es un
            # resultado, no un fallo. Lo que si es fallo es no producir JSON.
            $crudoAudit = Get-Content (Join-Path $EVIDENCIA 'pnpm-audit.json') -Raw -Encoding utf8
            if ([string]::IsNullOrWhiteSpace($crudoAudit)) {
                throw "pnpm audit salio con $codigoAudit y no produjo JSON. Revisa $EVIDENCIA\pnpm-audit.stderr.log"
            }
            $audit = $crudoAudit | ConvertFrom-Json
            $v = $audit.metadata.vulnerabilities
            Escribir "  critical=$($v.critical) high=$($v.high) moderate=$($v.moderate) low=$($v.low)"
            if ($v.critical -gt 0 -or $v.high -gt 0) {
                $fallos.Add("dependencias: $($v.critical) critical, $($v.high) high")
            }
        }
    }

    # --------------------------------------------------------------- 6. PUERTA
    Titulo 'SAST SECURITY GATE'
    Escribir "  Repository : $RAIZ"
    Escribir "  Commit     : $commit"
    Escribir "  Branch     : $rama"
    foreach ($s in $saltados) { Escribir "  NO EJECUTADO: $s" 'Yellow' }

    if ($fallos.Count -gt 0) {
        foreach ($f in $fallos) { Escribir "  [X] $f" 'Red' }
        Escribir '  Security Gate: FAIL' 'Red'
        Escribir ''
        Escribir '  Esta puerta decide sobre umbrales automaticos. El informe de' 'DarkGray'
        Escribir '  certificacion decide sobre hallazgos VALIDADOS a mano: no son' 'DarkGray'
        Escribir '  lo mismo y ninguno sustituye al otro.' 'DarkGray'
        exit 1
    }

    if ($saltados.Count -gt 0) {
        Escribir '  Security Gate: PASS WITH OBSERVATIONS (cobertura incompleta)' 'Yellow'
    }
    else {
        Escribir '  Security Gate: PASS (umbrales automaticos)' 'Green'
    }
    Escribir ''
    Escribir '  Que no haya hallazgos no demuestra que no haya vulnerabilidades.' 'DarkGray'
    exit 0
}
catch {
    Escribir ''
    Escribir "  ERROR DE EJECUCION: $($_.Exception.Message)" 'Red'
    Escribir '  El resultado NO es PASS. Una herramienta que no corrio no aprueba nada.' 'Red'
    exit 2
}
