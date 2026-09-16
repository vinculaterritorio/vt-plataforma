# Resumen ejecutivo — evaluación SAST de VinculaTerritorio

`CH-SAST-2026-VT-001` · commit `ad9390ae` · rama `main` · 2026-09-15 · CHSecurity

---

```
SAST SECURITY GATE
Repository:               F:\Code\VT
Commit:                   ad9390ae517d2bd2e25cb5fc968e2e77116334bf
Branch:                   main
Critical:                 0
High:                     1
Medium:                   7
Low:                      4
Info:                     1
False Positives Rejected: 41
Security Gate:            FAIL
```

**FAIL por un solo hallazgo**, y por uno que no se arregla tocando código: dos credenciales
con su valor completo dentro de un archivo versionado, pendientes de rotar. En cuanto se
roten, el estado pasa a **PASS WITH OBSERVATIONS**. Ningún otro hallazgo justifica bloquear
la versión.

Conviene decirlo junto: **el código de esta plataforma está bien defendido.** De 52
resultados brutos de herramienta, 41 no sobrevivieron a la validación. No hay inyección SQL,
no hay open redirect, no hay SSRF, no hay confusión de algoritmo en los JWT, y el
aislamiento entre organizaciones es RLS de verdad que falla cerrado. Los hallazgos que
quedan están concentrados en el perímetro —secretos, contenedores, cabeceras, arranque— y no
en la lógica de dominio.

---

## Los 5 riesgos más importantes

### 1. Un secreto de firma de JWT y una contraseña de base de datos, en claro y versionados — `VT-SAST-001` · HIGH

`docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md:30-31`. El `SUPABASE_JWT_SECRET` completo
permite **forjar cualquier token** de ese proyecto, incluido `service_role`; junto a él, la
contraseña del pooler de la base.

Lo relevante no es el descuido: es que el equipo ya vivió este incidente el 09-09-2026, lo
documentó bien y limpió **ese mismo archivo** — pero sólo las dos credenciales que tenían
prefijo reconocible. Estas dos no lo tienen y siguen ahí.

Atenuantes reales: el repositorio es **privado** (verificado), y `git grep supabase` no
devuelve ni una referencia en el código de la aplicación, así que Supabase parece un stack
ya abandonado. Agravante: no se puede saber quién clonó en estos meses, y comprobar si ese
proyecto sigue vivo exige tocarlo, lo que está fuera de alcance.

### 2. La puerta de secretos no puede ver las formas que se escaparon — `VT-SAST-002` · MEDIUM

`scripts/check-secretos.mjs` sólo reconoce credenciales por prefijo (`GOCSPX-`, `AKIA`,
`ghp_`…). Su argumento —«no intenta adivinar una contraseña»— es correcto, pero deja fuera
dos formas que **sí** son inequívocas: un base64 largo asignado a una variable `*SECRET*`, y
una URL de conexión con contraseña embebida. Son exactamente las dos del riesgo 1. Mientras
no se cierre, el mismo fallo puede repetirse y volverá a pasar en verde.

### 3. La administración de la plataforma se toma por orden de llegada — `VT-SAST-006` + `VT-SAST-007` · MEDIUM

`POST /admin/platform/actions/claim` no declara `@RequirePolicy`: cualquier sesión válida
—sin membresía, sin rol, sin invitación— se queda con el control **cross-tenant** si nadie lo
ha reclamado aún. Y `GET /admin/platform` le dice a cualquiera con sesión si esa ventana
sigue abierta.

Encadena con el segundo: el alta automática de identidades está implementada **dos veces con
defaults opuestos**, y la implementación permisiva se activa sola cuando `NODE_ENV` no es
`production` — que es justo lo que fija el `docker-compose.yml`. Alta automática activa +
`claim` sin política = cualquier cuenta de Google puede reclamar una instancia nueva.

Importa sobre todo en instancias recreadas desde cero: staging, demos, restauraciones.
El repositorio **ya tiene** el mecanismo correcto (`platform_admin_pendiente`, migración
0052, con correo verificado); `claim` es un camino paralelo más débil hacia el mismo sitio.

### 4. Las imágenes borran el lockfile, y las cuatro corren como root — `VT-SAST-003` + `VT-SAST-004` · MEDIUM

`Dockerfile.api:19` y `Dockerfile.web:19` hacen `rm -f pnpm-lock.yaml && pnpm install`: cada
build resuelve contra el registry del momento, así que una versión comprometida de cualquier
dependencia transitiva entra sola, y los cuatro overrides de seguridad quedan anulados dentro
de la imagen. Ninguno de los cuatro Dockerfile declara `USER`, de modo que cualquier
ejecución de código que se consiga arranca ya como root en el contenedor.

*La imagen de producción sí usa `--frozen-lockfile`; el problema del lockfile es sólo de las
de desarrollo. Lo de root afecta a las cuatro, producción incluida.*

### 5. La aplicación web se sirve sin ninguna cabecera de seguridad — `VT-SAST-005` · MEDIUM

`helmet` está bien puesto… en la API, que responde JSON. El origen que pinta HTML y guarda la
cookie de sesión —`apps/web`— no emite CSP, ni `X-Frame-Options`, ni HSTS. La aplicación se
puede embeber en un iframe de cualquier origen, y no hay ninguna contención si algún día
aparece un XSS.

---

## Acciones prioritarias

### Sólo lo puede hacer el dueño — esta semana

1. **Rotar antes que limpiar.** Comprobar si el proyecto Supabase `xqhynzwcbzbzjwbokkym`
   existe. Si existe: rotar el JWT secret y la contraseña de la base. **Si no se usa,
   eliminarlo** — es la rotación definitiva y cierra el asunto de raíz.
2. **Cerrar las dos rotaciones que ya estaban pendientes**: `AUTH0_CLIENT_SECRET` (desde el
   09-09) y `GEMINI_API_KEY` (desde el 13-09). Están declaradas como pendientes en
   `SECRETO-FILTRADO.md` y siguen abiertas.

### Cambios de código — por orden de retorno

3. Sustituir los dos valores por marcadores y **corregir `SECRETO-FILTRADO.md`**: hoy afirma
   que se comprobó el resto del repositorio, y esa frase es la razón por la que nadie volvió
   a mirar. De paso, corregir también que el secreto «sigue siendo público»: el repositorio
   es privado.
4. **Dos patrones más en `check-secretos.mjs`** (base64 largo en variable `*SECRET*`; URL con
   contraseña), con su caso de prueba y un caso **negativo** con marcador de documentación,
   para que el arreglo no acabe siendo borrar las guías.
5. **`@RequirePolicy` explícita en `claim`**, aunque sea una política que sólo exija sesión:
   que el hueco sea una decisión escrita y no una omisión, y que la cobertura vuelva a ser
   medible al 1:1. Mejor aún: retirar el endpoint y sembrar el primer administrador por
   `platform_admin_pendiente`.
6. **Una sola función para el alta automática**, con el valor por defecto seguro en todos los
   entornos. Deducirlo de `NODE_ENV` convierte una variable de empaquetado en un control de
   acceso.
7. **`USER node`** en los cuatro Dockerfile, y `--frozen-lockfile` en `Dockerfile.api` y
   `Dockerfile.web`.
8. **`headers()` en `next.config.js`**, empezando en `Content-Security-Policy-Report-Only`
   para medir qué rompe antes de imponerla. El script de apariencia necesita **nonce**, no
   `unsafe-inline`.

### Dependencias

9. Bajar el umbral local a `--audit-level=moderate`. El umbral `high` es la razón por la que
   14 vulnerabilidades llevan tiempo pasando en verde.
10. Overrides para `qs`, `body-parser` y `file-type` ya; subir NestJS a 11.1.18+ en rama
    aparte (es salto de major).
11. **Antes** de subir pnpm a ≥10 para activar las defensas de cadena de suministro, mover
    `pnpm.overrides` a `pnpm-workspace.yaml`: si no, las cuatro remediaciones existentes
    desaparecen sin que nada falle.

---

## Nota sobre la herramienta

La primera ejecución del módulo SAST de CHSecurity devolvió **`PASS — No se encontraron
vulnerabilidades`**. Ese verde era falso: el módulo no encontró semgrep en el PATH y degradó
al motor de expresiones regulares sin declararlo. Con el PATH corregido produjo hallazgos.

Se deja escrito por dos razones. La primera es que un control que puede pasar porque su motor
no arrancó no protege de nada. La segunda es que ese mismo módulo asigna severidad por el
**nombre de la regla**: llamó «crítico, CVSS 9.0» a la ausencia de `USER` en un Dockerfile y
«alto, 7.5» a código de referencia dentro de `docs/` que no se empaqueta. Las severidades de
este informe son las de la validación manual y difieren a propósito; la salida cruda se
conserva para que la diferencia sea auditable.

---

## Cómo repetir esto

```powershell
git checkout ad9390ae
.\security\run-sast.ps1            # 0 = PASS · 1 = FAIL · 2 = ERROR DE EJECUCIÓN
.\security\run-sast.ps1 -Offline   # sin red; declara qué capítulos NO se ejecutaron
```

Todo local. Cero GitHub Actions, cero workflows, cero despliegue, cero minutos de CI.

---

> Este resultado representa el estado del código evaluado en el commit `ad9390ae`, con el
> alcance y la metodología del informe completo. **No es una garantía de seguridad**, y la
> ausencia de hallazgos en un área no demuestra que no existan vulnerabilidades en ella.

*Detalle completo: `security/SAST_REPORT.md` · catálogo: `security/SAST_FINDINGS.json`*
