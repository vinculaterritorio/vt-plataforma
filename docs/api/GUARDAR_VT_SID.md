# Guardar VT_SID fuera del repo (smoke autenticado)

No pegues la cookie en el chat ni en el ledger.

## Windows (PowerShell)

1. Inicia sesión en https://www.vinculaterritorio.cl
2. DevTools → Application → Cookies → `vt_sid` → copia el valor
3. Guarda (crea la carpeta si no existe):

```powershell
New-Item -ItemType Directory -Force F:\Code\VT-backups | Out-Null
# Pega SOLO el valor de la cookie cuando lo pida:
Read-Host 'vt_sid' | Set-Content -NoNewline F:\Code\VT-backups\vt_sid.txt
```

4. Corre el smoke:

```powershell
$env:VT_SID = (Get-Content -Raw F:\Code\VT-backups\vt_sid.txt).Trim()
$env:SMOKE_MODE = 'tras_redeploy'
node F:\Code\VT\scripts\smoke-prod-burp-set.mjs
```

`F:\Code\VT-backups\` está fuera del monorepo a propósito. No la commits.
