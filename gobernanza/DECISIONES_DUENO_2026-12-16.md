# Decisiones del dueño — 16-12-2026

## D1 — Conexión institucional (actualizada tarde)

**Pregunta:** ¿cómo se conecta Academia–Industria–Gobierno para prácticas?

**Elegido (tarde 16-12):** canales **A + B + C coexisten**, todos **configurables desde el panel de súper administrador** (`platform_admin`).

| Flag / pieza | Default | Orden |
|---|---|---|
| B — Universidad postula | **ON** | Ya desplegado en tip `dc3b9eb7` |
| C — Empresa registra alumno ya tomado | **ON** (a construir) | Pendiente issue |
| A — Alumno solicita en plataforma | **OFF** hasta activar en admin | Pendiente issue |
| Marco convenio univ↔empresa vs empresa abierta | Sí | Pendiente issue |
| Políticas en `/admin/practicas` | Obligatorio | Pendiente issue |

Empresas: sin cobro por registrarse ni por recibir el servicio; basta estar abiertas a prácticas.

**Fuente:** sesión del dueño 16-12-2026 (acomodar solicitud multicanal + admin). Sustituye la equivalencia monomodo B←D14 como *única* forma; B permanece como default ON.

Registro de detalle: `gobernanza/propuestas/TARJETA_D1_MODO_CONEXION_2026-12-16.md`.
Issues: #475 (Issue 0), #476 (Issue 1 B), más issues de políticas/marco/C/A.

## Historial de la mañana

Equivalencia D14→B para desbloquear Issue 1 (despliegue apply universidad). Sigue válida como **default del flag B**, no como exclusión de A/C.
