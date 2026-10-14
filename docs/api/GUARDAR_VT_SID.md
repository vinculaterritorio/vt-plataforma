# Humo autenticado: sesiones y matriz de roles (#67 / #348)

El runner lee `vt_sid` desde archivos externos y nunca imprime la cookie. No la pegues en el chat, el LEDGER, logs compartidos ni commits. La cuenta dedicada y sus sesiones las crea el dueño.

## Matriz completa

Crea un archivo externo por perfil: universidad gestora, representante de empresa, gestor regional ST, gestor regional GORE y administrador de plataforma. El runner valida cada cookie contra `GET /session`.

```powershell
$env:VT_SID_FILE_UNIVERSIDAD_GESTORA = '<archivo externo universidad>'
$env:VT_SID_FILE_EMPRESA_REPRESENTANTE = '<archivo externo empresa>'
$env:VT_SID_FILE_ST_REGIONAL = '<archivo externo ST>'
$env:VT_SID_FILE_GORE_REGIONAL = '<archivo externo GORE>'
$env:VT_SID_FILE_PLATFORM_ADMIN = '<archivo externo admin plataforma>'
$env:SMOKE_PROFILE = 'all'
$env:SMOKE_MODE = 'tras_redeploy'
node F:\Code\VT\scripts\smoke-prod-burp-set.mjs
```

`all` exige exactamente los cinco archivos y corre cada perfil secuencialmente en un proceso separado. No hereda una cookie genérica. El estado 0 sólo acredita una matriz completa cuando todas las operaciones detectadas están en el set y cada perfil pasa. El estado 1 significa fallo HTTP o cobertura incompleta; 2 significa NO MEDIDO, por ejemplo si falta una cookie o el origen no responde. Una ejecución de un perfil (`SMOKE_PROFILE=<id>`) es parcial.

El perfil `platform_admin` cubre una cuenta sin contexto activo; no mide aislamiento tenant. El criterio de 404 indistinguible requiere probar un recurso ajeno conocido y uno inexistente bajo cada contexto pertinente. No se debe simular esa evidencia con estados esperados estáticos.

## Entornos

No ejecutes contra servicios compartidos ni cambies el `.env` raíz. Una medición local requiere un API y base desechables propios, con variables de entorno y fixtures propios. La producción sólo se consulta con autorización específica del dueño y cuenta dedicada. No despliegues API ni migres producción como parte de este humo.

La evidencia publicada incluye resumen/estados y SHA del API evaluado; excluye cookies, datos personales y cuerpos sensibles.
