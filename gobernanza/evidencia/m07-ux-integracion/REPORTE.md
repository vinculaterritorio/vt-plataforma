# M07 UX e integración — reporte (revisión punta 11c386b)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Alcance:** 3 puntos de la revisión sobre `11c386b`. Sin merge / sin despliegue.

---

## 1. Propuesta del asistente (prosa usable o error)

**Antes:** relleno con corchetes `[persona]`/`[organización]`, fechas ISO, «sin datos personales» e instrucciones al redactor (vía `prosaBorradorDeSeccion` en producción).

**Ahora:**
- Eliminada la red de seguridad que inventaba relleno en `informes-ia.service.ts`.
- `mapearSugerenciasABorradores` + `esBorradorUsable`: si el texto no es prosa usable → `VT_AI_PROVIDER_UNAVAILABLE` («No se pudo generar una propuesta usable…»). La UI deja el informe como estaba.
- Anonimización (`sinIdentidades`) solo hacia el modelo (prompt); la propuesta no pasa por ella.
- Arnés mock: prosa natural sin corchetes, sin ISO, sin tipos internos ni instrucciones.
- Pruebas que fallan si hay `[`, `]`, «sin datos personales» o `AAAA-MM-DD`.

**Captura:** `despues/b4-borrador-ia.png`

## 2. Meta «Firmado» encima de formulario vacío

**Caso:** no es el mismo informe. Hay un informe **ya firmado de la universidad** y el editor abre un **nuevo borrador** de la universidad (otro documento de la misma práctica).

**Corrección:**
- Cada línea de meta dice de quién es: «de la universidad» / «de la empresa».
- Con editor de alta (`informe === null`): aviso «Nuevo borrador de la universidad (…). Los informes firmados de arriba son otros documentos…».

**Captura:** `despues/b3-formulario-informe.png`

## 3. Puerta dual con entorno igualado

Mismo entorno en ambos: `COMPOSE_PROJECT_NAME=vt`, `PGPORT_APP=55432`, `PSQL_BIN='docker exec -i vt_postgres psql'`. La puerta crea `vt_ci*` desde migraciones (no usa la base de desarrollo sucia).

| Árbol | Exit | Pasos en rojo |
|---|---|---|
| Rama | **2** | guiones · **0138** |
| `origin/main` `9ffefcac` | **9** | esquema · huella · SQL · guiones · inventarios · **0138** · lint · suite-vs-base |

### Por qué falla main (código de main, no base local)

Evidencia en `comparacion/EXPECTATIVAS-CODIGO.txt` y logs:

1. **`TABLAS_ESPERADAS=88` en main** mientras las migraciones **0137 y 0138 ya están en `origin/main`** y crean `internship_policy` + `internship_framework` → el esquema aplicado cuenta **90** tablas → `esquema-completo.log`: «90 tablas, esperaba 88».
2. **`db/huella-rls.txt` de main** no lista esas dos tablas → huella RLS en rojo.
3. **Lint en main:** `UseGuards` sin usar en `internships.controller.ts` (preexistente en main).
4. **0138** idéntico en rama y main (falta `SET LOCAL row_security = off` / comentario `rls-no-aplica`).

La rama ya alinea huella y `TABLAS_ESPERADAS=90` (commits previos de la misma rama); por eso sale con **2** rojos (solo guiones + 0138) frente a los **9** de main. **La rama no agrega el fallo 0138.**

Logs: `comparacion/GATE-rama.log`, `GATE-main.log`, `main-esquema-completo.log`, `main-huella-rls.log`.

---

## Artefactos

- `/opt/cursor/artifacts/m07-b4-borrador-ia.png`
- `/opt/cursor/artifacts/m07-b3-formulario-informe.png`
- `/opt/cursor/artifacts/m07-b4-borrador-ia-390.png`
