# Backlog P0 — VinculaTerritorio V1.0

Historias, historias de ingeniería y pruebas para los **136 requisitos P0 del MRR
que no tenían backlog**. Complementa a `D1_Backlog_VS-01.csv`, que cubre los 26
requisitos del primer vertical slice.

## Archivos

| Archivo | Contenido |
|---|---|
| `D1_Backlog_P0.csv` | 205 elementos: 20 historias de usuario, 81 de ingeniería, 104 pruebas |
| `D1_Backlog_P0_Cobertura.csv` | Matriz requisito → elementos, para el RTM |

## Cobertura verificada

- 136 de 136 requisitos P0 con al menos un elemento — **sin huecos**
- 136 de 136 con al menos una prueba directa
- Promedio de 2,07 elementos por requisito
- Historias de usuario con 4,7 criterios de aceptación en promedio
- Sin colisión de identificadores con `D1_Backlog_VS-01.csv`

## Convenciones aplicadas

Se continúa la numeración existente, sin reutilizar identificadores:

- Historias de usuario: `VT-US-0011` en adelante (VS-01 llegó a `VT-US-0010`)
- Historias de ingeniería: `VT-ES-0027` en adelante (VS-01 llegó a `VT-ES-0026`)
- Pruebas: `VT-TST-P0-001` en adelante. Se usa el prefijo `P0` porque estos
  elementos cruzan varios slices, a diferencia de `VT-TST-VS01-###`
- `Verification` se deriva del Requirement ID según la convención del MRR
  (`VT-IAM-RF-005` → `VT-VER-IAM-RF-005`)
- Los criterios de aceptación se separan con `;`, igual que en VS-01

## Decisiones de contenido

**No todo requisito P0 es una historia de usuario.** De los 136, la mayoría son
controles transversales: seguridad y privacidad (22), IA (22), quality gates (19),
gobierno de requisitos (11), integraciones (10) y no funcionales (9). Por eso el
resultado se inclina a historias de ingeniería y pruebas. Sólo lo que una persona
ve o hace quedó como historia de usuario.

**Los requisitos `VT-TST-*` se tradujeron a pruebas, no a historias.** Son
especificaciones de verificación; su implementación es el caso de prueba.

**Los requisitos `VT-REQ-*` de gobierno se tradujeron a controles automatizables**
—verificaciones de trazabilidad, revisión obligatoria, bloqueo de release— más
verificaciones por evidencia cuando la comprobación es documental y no de software.

**Un elemento puede cubrir varios requisitos** cuando expresan el mismo control
desde ángulos distintos. Por ejemplo `VT-SEC-IAM-003` y `VT-SEC-AUTH-001` son
ambos la exigencia de MFA y se resuelven con una historia, una historia de
ingeniería y una prueba.

## Supuestos que conviene confirmar

1. **Numeración de épicas.** VS-01 usa `VT-EP-001` a `VT-EP-005`, `016`, `019` y
   `020`, dejando huecos. Se completaron los intermedios siguiendo el catálogo de
   módulos ANX-08: `EP-007` Matching & Teams, `EP-014` Repository & Knowledge,
   `EP-015` Funding & Fomento, `EP-017` Integrations, `EP-018` Data Architecture.
   Se agregó `VT-EP-021 Delivery Governance & Traceability`, que no existía y
   hacía falta para los requisitos `VT-REQ-*`.
2. **Features nuevas** desde `VT-FEAT-015` en adelante. Si ya existe una
   numeración reservada en otro documento, hay que reconciliarla antes de cargar.
3. **Umbrales no fijados.** Varios criterios dicen "dentro del plazo comprometido"
   —propagación de revocación, actualización de índice semántico. Los valores
   concretos deben salir del Architecture Baseline o fijarse en refinamiento.
4. **Los criterios describen comportamiento, no diseño.** No prescriben tabla,
   endpoint ni componente: eso se decide en refinamiento con el Tech Lead.

## Carga a GitHub

El CSV usa exactamente el mismo esquema de columnas que `D1_Backlog_VS-01.csv` y
los tres tipos que `D1_carga_github_issues.py` reconoce, así que es compatible.
Ese script tiene la ruta fija a `D1_Backlog_VS-01.csv`; para cargar este backlog
hay que parametrizarla o duplicar el script apuntando al archivo nuevo, y cambiar
el milestone de `VS-01` al que corresponda.

## Qué falta después de esto

Este backlog cubre los **P0**. Quedan **207 requisitos P1** sin historia, que son
los que completan el alcance comprometido de V1.0.
