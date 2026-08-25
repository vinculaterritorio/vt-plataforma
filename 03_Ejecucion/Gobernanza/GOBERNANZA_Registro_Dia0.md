# Registro de Gobernanza — Día 0 (2026-08-16)

Registro operativo de arranque. No reemplaza los anexos controlados (ANX-03 Decision Log, ANX-04 Risk Register, ANX-05 Open Issues): los hallazgos que impliquen cambio semántico entran por CR-VT-XXXX; el resto se concilia como actualización viva según Reglas_Control de ANX-00.

## 1. Verificación de integridad realizada

| Verificación | Resultado | Fecha |
|---|---|---|
| SHA-256 de ANX-01..ANX-12 contra `VinculaTerritorio_Baseline_SHA256_Manifest.txt` | **13/13 OK** — paquete íntegro | 2026-08-16 |
| `validation_report.csv` | 13/13 `Valid=True` | 2026-08-16 |
| Conteo MRR (ANX-01, hoja MRR_Baseline) | 367 requisitos: 152 P0 · 207 P1 · 4 P2 · 4 P0/P1 — consistente con presentación ("8 restantes") | 2026-08-16 |
| Conteo Risk Register (ANX-04) | 50 riesgos | 2026-08-16 |
| Conteo Open Issues (ANX-05) | 22 asuntos abiertos (A4-OI-001..022) | 2026-08-16 |
| Catálogo agentes IA (ANX-09) | 11 agentes | 2026-08-16 |
| **ZIP original de distribución localizado** en `~/Downloads/VinculaTerritorio/` y restaurado a la carpeta del proyecto (16 archivos, 363.737 B, fecha 2026-08-15 06:09) | **13/13 OK** contra manifiesto · SHA-256 del ZIP original: `5141ee279a21bd5132d97c3e0cce29a6c979fcfbd29398082ff3df8876433488` | 2026-08-17 |
| Comparación byte a byte del contenido del ZIP original contra la carpeta descomprimida del proyecto (16 de 16 archivos, incluidos README, manifiesto y validación) | **16/16 idénticos** — la carpeta de trabajo es copia fiel del paquete controlado | 2026-08-17 |
| Búsqueda exhaustiva de `Informe_de_Vacios_y_Matriz_de_Intervenciones_VinculaTerritorio.docx`: `find` sobre todo el directorio de usuario, Spotlight por nombre y por contenido, iCloud Drive, Papelera y copia de la carpeta en Downloads | **No existe en el sistema** — ver HZ-001 | 2026-08-17 |

## 2. Hallazgos documentales (para conciliación, no reabren decisiones)

| ID | Hallazgo | Evidencia | Acción propuesta | Owner sugerido |
|---|---|---|---|---|
| HZ-001 | `Informe_de_Vacios_y_Matriz_de_Intervenciones_VinculaTerritorio.docx` figura en el catálogo de la presentación (slide 16) pero **no está en la carpeta** | Listado de carpeta 2026-08-16; búsqueda exhaustiva 2026-08-17 | **CERRADO 2026-08-17.** Retiro **confirmado por el Sponsor/PO** y aplicado al catálogo (slide 16: clasificación "RETIRADO DEL INVENTARIO", nota de no localizable). Acta en §6 | Delivery Manager |
| HZ-002 | `Conversacion_ChatGPT_Plataforma_VTTECH.docx` está en la carpeta pero **no aparece en el catálogo de 23 archivos** | Slides 14–18 vs listado de carpeta | **CERRADO 2026-08-17.** Incorporado al catálogo como entrada 24 (slide 18, "Catálogo de archivos 21–24") con clasificación HISTÓRICO · NO ENTREGAR COMO FUENTE | Delivery Manager |
| HZ-003 | Los anexos están como **carpeta descomprimida**, no como el ZIP que la presentación ordena entregar sin modificar | Slide 19: "ENTREGAR EL ZIP SIN MODIFICAR" | **RESUELTO 2026-08-17 con el ZIP ORIGINAL.** El original apareció en `~/Downloads/VinculaTerritorio/` (SHA-256 `5141ee27…433488`, 2026-08-15) y se restauró a la carpeta del proyecto; su contenido es byte a byte idéntico a la carpeta descomprimida (16/16) y verifica 13/13 contra el manifiesto. El ZIP que se había regenerado el 2026-08-17 fue **descartado** por el original, conforme a la regla registrada ese mismo día. Artefacto de distribución vigente: el ZIP original, sin modificar | Delivery Manager |
| HZ-004 | 4 requisitos del MRR tienen prioridad mixta **"P0/P1"** | ANX-01 MRR_Baseline | Normalizar a prioridad única en refinamiento D1; si cambia semántica, vía CR-VT | Requirements Lead |
| HZ-005 | Open Issues A4-OI-001..007 (arquitectura, cloud, multi-tenancy, IAM, datos, search, proveedores IA) quedaron **materialmente resueltos por Architecture Baseline V1.0** pero siguen abiertos en ANX-05 | ADR 001–060 vs ANX-05 | Conciliar estados citando ADR correspondiente (A5 ya lo anticipa: "conciliar saldo tras la arquitectura") | Requirements Lead + Arquitectura |
| HZ-006 | La columna `Bytes` de `validation_report.csv` **no coincide con el tamaño real** de 5 anexos (ANX-00, 01, 02, 03 y 12; diferencia de 42 a 198 B, siempre por exceso) | CSV: ANX-00 = 11.774 B vs real 11.615 B, etc. Presente por igual en el ZIP original y en la carpeta | Defecto menor de reporte, **no de integridad**: el control rector es SHA-256 y verifica 13/13. Corregir el CSV en la próxima emisión del paquete; no requiere CR | Requirements Lead |

## 3. Decisiones pendientes que bloquean gates (no son hallazgos: están documentadas como pendientes)

| # | Decisión | Bloquea | Fuente |
|---|---|---|---|
| P-01 | Designación formal del Tech Lead | Gate Gobernanza, estimación D1, ADR E1 | Paquete §VII.A; presentación slide 12 |
| P-02 | Creación de cuentas Digital Ventures: GitHub Org, GCP Org/Billing, Auth0, OpenAI/Vertex, dominios | E1-WP01 → todo E1; carga D1 | Paquete §V.WP01, §X |
| P-03 | Responsables C1 (UX Lead) y D1 (Senior PM / Requirements Lead) | Gates C1-A y D1-A | Inicio paralelo C1+D1+E1 |
| P-04 | Presupuesto y proveedores | Provisión GCP/Auth0/IA/Figma | Presentación slide 12 |
| P-05 | Contratos IP/confidencialidad de terceros — **ACTIVADA 2026-08-24**: confirmada la participación de terceros (DA-09). Deja de ser condicional; requiere cesión de IP + NDA firmados antes de cualquier alta en el repositorio | Acceso al repositorio; condición A8 del Gate de Gobernanza | Paquete §VII.A; A4-OI-018/019 |
| P-06 | Decisiones técnicas diferidas a Sprint 0: duración sesiones/tokens, email/malware scanning, Cloud Armor thresholds, región DR secundaria, retención legal/residencia, modelos y evals IA, sizing/límites/cuotas | Cierres dentro de Sprint 0, no del arranque | Presentación slide 12; Architecture Baseline §§31,36,58,66; A4-OI-007/008/011 |

## 4. Riesgos de arranque (extracto operativo; registro rector: ANX-04)

| ID | Riesgo | Mitigación inmediata |
|---|---|---|
| RA-01 | Activos críticos creados en cuentas personales por presión de avance | Regla dura E1-WP01: nada se crea fuera de cuentas DV; checklist A4–A7 antes de cualquier `git init` remoto |
| RA-02 | Arranque sin Tech Lead formal degrada calidad de ADR y estimaciones | No aprobar Gate D1-A/E1-A sin Tech Lead (condición A9) |
| RA-03 | Reapertura de decisiones congeladas usando borradores/históricos | Jerarquía documental publicada; cambios sólo vía CR-VT-XXXX |
| RA-04 | Deriva de alcance en el prototipo (diseñar más allá de VS-01) | C1-A limita a WF-01..10; verificado: el prototipo no presenta áreas futuras como operativas (condición B5) |
| RA-05 | Postergación de pruebas cross-tenant al final del Sprint 0 | Suite VT-TST-VS01-011..015 se construye junto con RLS (WP13/WP18), no después |

## 5. Registro de decisiones de arranque (Día 0)

| ID | Decisión | Sustento |
|---|---|---|
| DA-01 | Se adopta el calendario de 10 días del Paquete Coordinado §II como plan rector del primer ciclo | Paquete Coordinado (ACTIVO · NÚCLEO) |
| DA-02 | El backlog VS-01 se prepara offline (CSV + script) para carga inmediata cuando exista la GitHub Org de DV | Desbloquea C6 sin esperar P-02 |
| DA-03 | Los artefactos de esta carpeta son material de trabajo, no documentos controlados; la fuente rectora sigue siendo el baseline | ANX-00 Reglas_Control |
| DA-04 | El **ZIP original** localizado el 2026-08-17 es el artefacto de distribución vigente; se descarta la regeneración propia | HZ-003; regla registrada el 2026-08-17 |
| DA-05 | **Retiro del inventario del Informe de Vacíos: CONFIRMADO** por el Sponsor/PO el 2026-08-17 y aplicado al catálogo | HZ-001; acta §6 |
| DA-07 | **C1-A se materializa en HTML/CSS, no en Figma**, por instrucción del Sponsor/PO. Verificado que Figma aparece 0 veces en el DMR V1.0 y 0 veces en los 13 anexos controlados: sólo figura en el Paquete Coordinado (Nivel 2). El cambio es de herramienta, no de alcance → **no requiere CR-VT**. Los criterios sustantivos del Gate C1-A se mantienen sin modificación | DMR/ANX sin mención de Figma; ANX-00 Reglas_Control |
| DA-08 | La trazabilidad del backlog D1 queda **verificada contra los anexos controlados**: 30 Requirement IDs y 30 Verification IDs existen en ANX-01, y los 51 pares coinciden con ANX-02. Se corrigió un desajuste en VT-ES-0025 | Cierra la condición C5 del checklist GO-TO-CODE |
| DA-06 | El catálogo se actualizó primero en una versión nueva del deck, para no sobrescribir el archivo mientras PowerPoint lo tenía abierto. Cerrado PowerPoint, **la versión actualizada pasó a ocupar el nombre canónico** `VinculaTerritorio_Presentacion_Ejecutiva_Proyecto_y_Entrega_Desarrollo.pptx` (SHA-256 `cdc6f94a…4ccc`) y el deck superado se archivó en esta carpeta como `ARCHIVO_Presentacion_Ejecutiva_V1_0_superada_2026-08-17.pptx` (SHA-256 `48b6f588…ee3e`) | Control de versiones: la carpeta del proyecto conserva sólo los archivos catalogados; el histórico queda fuera del inventario |
| DA-09 | **Participarán terceros en VS-01**, confirmado el 2026-08-24. En consecuencia la condición A8 del Gate de Gobernanza es **plenamente aplicable**: ningún tercero recibe acceso al repositorio antes de firmar cesión de IP y acuerdo de confidencialidad a favor de Digital Ventures. **Figura confirmada el 2026-08-24: freelancer individual** contratado directamente por DV, sin agencia ni subcontratación. Requisitos de cobertura, secuencia de firma y registro de firmantes en `GOBERNANZA_A8_Terceros_Requisitos_y_Registro.md`. **Ley aplicable: Chile** (Ley N° 17.336). Pendiente de Sponsor/Legal: identidad del freelancer, formalidad de la transferencia, vigencia de la confidencialidad y emisión del contrato | Paquete §VII.A; A4-OI-018/019; riesgo RA-01 |

## 6. Acta de retiro documental — Informe de Vacíos (HZ-001)

**Documento:** `Informe_de_Vacios_y_Matriz_de_Intervenciones_VinculaTerritorio.docx`
**Clasificación en el catálogo:** CONTROL DE INTEGRIDAD · ARCHIVO (presentación ejecutiva, slide 16, inventario 3 de 5)
**Contenido declarado:** auditoría de omisiones del extracto de chat y matriz de intervenciones para reconstrucción
**Estado:** RETIRADO DEL INVENTARIO — no localizable
**Fecha del acta:** 2026-08-17 · **Levantada por:** equipo técnico de implementación · **Confirmada por:** Sponsor/PO el 2026-08-17 · **Estado del acta:** FIRME Y APLICADA AL CATÁLOGO

### 6.1 Búsqueda realizada (agotada)

| Método | Alcance | Resultado |
|---|---|---|
| `find` por nombre | Todo el directorio de usuario (`/Users/mikha`), excluyendo librerías del sistema | Sin coincidencias |
| Spotlight (`mdfind`) por nombre | Índice completo del equipo: "Vacios", "Vacíos", "Intervenciones" | Sin coincidencias |
| Spotlight por **contenido** | Frase "Matriz de Intervenciones" en el índice completo | 7 archivos, todos distintos: la presentación, los artefactos de este equipo y documentos que sólo la mencionan |
| Copia paralela del proyecto | `~/Downloads/VinculaTerritorio/` (24 elementos, origen de la carpeta de trabajo) | No está |
| iCloud Drive | `~/Library/Mobile Documents/com~apple~CloudDocs` | Sin coincidencias |
| Papelera | `~/.Trash` | Sin coincidencias |

Conclusión: el archivo no existe en este equipo. Su ausencia no es un extravío de la carpeta de trabajo, ya que tampoco está en la copia original descargada.

### 6.2 Análisis de impacto

| Dimensión | Evaluación |
|---|---|
| Jerarquía documental | Nivel 4 — Antecedentes. No es fuente de verdad ni paquete de ejecución. Por regla del prompt y de la presentación, los antecedentes **no pueden reemplazar ni modificar** decisiones del baseline vigente |
| Requisitos que aporta | Ninguno vigente. Los 367 requisitos residen en el DMR V1.0 y ANX-01/ANX-02, íntegros y verificados |
| Decisiones que aporta | Ninguna. Las decisiones vigentes están en ANX-03 (Decision Log) y en los 60 ADR de la Architecture Baseline |
| Función original | Auditar omisiones del extracto de chat (`Desarrollo Chat VT.docx`) y guiar su reconstrucción — trabajo ya **superado**: la reconstrucción culminó en el DMR V1.0 Baseline con Scope Freeze y Gate A5 aprobado |
| Efecto sobre gates | **Ninguno.** No es condición de C1-A, D1-A, E1-A ni del gate de gobernanza |
| Efecto sobre trazabilidad | **Ninguno.** La trazabilidad requisito→prueba→evidencia se sostiene en ANX-01, ANX-02 y el manifiesto SHA-256, los tres verificados |
| Riesgo residual | Bajo. Se pierde evidencia histórica del proceso de auditoría intermedia, no capacidad de construir ni de verificar V1.0 |

### 6.3 Resolución — CONFIRMADA Y EJECUTADA (2026-08-17)

| # | Acción | Estado |
|---|---|---|
| 1 | Marcar el documento como **RETIRADO DEL INVENTARIO** en el catálogo (slide 16), con la nota "No localizable: retirado el 17-08-2026" | ✅ Aplicado en `..._V1_1.pptx` |
| 2 | Incorporar `Conversacion_ChatGPT_Plataforma_VTTECH.docx` como entrada 24 del catálogo (slide 18, título "Catálogo de archivos 21–24"), clasificación HISTÓRICO · NO ENTREGAR COMO FUENTE | ✅ Aplicado (cierra HZ-002) |
| 3 | **No** abrir CR-VT: el documento no forma parte del baseline controlado (ANX-00..12) ni altera requisitos, decisiones ni alcance. Corrección de inventario de antecedentes, admisible como actualización viva según Reglas_Control de ANX-00 | ✅ Sin CR |
| 4 | Si el archivo aparece más adelante, reincorporarlo como HISTÓRICO · ARCHIVO sin efecto sobre el baseline | Regla permanente |

**Conteos tras la actualización:** el catálogo pasa a tener **24 entradas**, de las cuales **23 corresponden a archivos presentes** en la carpeta y 1 queda registrada como retirada. Las cifras de las diapositivas 1 ("23 archivos") y 2 ("11 archivos de trabajo; 12 restantes como archivo") **siguen siendo exactas**: el Informe de Vacíos pertenecía al grupo de conservación y su lugar lo ocupa ahora `Conversacion_ChatGPT_Plataforma_VTTECH.docx`.

### 6.4 Cambios aplicados al deck

Archivo vigente: `VinculaTerritorio_Presentacion_Ejecutiva_Proyecto_y_Entrega_Desarrollo.pptx` (nombre canónico, 19 diapositivas, SHA-256 `cdc6f94a…4ccc`). El deck previo se conserva archivado en esta carpeta como `ARCHIVO_Presentacion_Ejecutiva_V1_0_superada_2026-08-17.pptx`; ver DA-06.

| Diapositiva | Cambio |
|---|---|
| 16 | Fila del Informe de Vacíos: clasificación `CONTROL DE INTEGRIDAD · ARCHIVO` → `RETIRADO DEL INVENTARIO`, en el gris apagado `667085` del propio sistema de diseño (los verdes/azules denotan vigencia); celda de contenido con la nota de no localizable y fecha |
| 18 | Nueva fila 24 con `Conversacion_ChatGPT_Plataforma_VTTECH.docx`, replicando la geometría y el estilo de las filas existentes; título `21–23` → `21–24` |

Verificación: XML válido en ambas diapositivas, identificadores de forma únicos, y revisión visual del layout renderizado (sin desbordes de texto, sin solapamientos, alineación y alternancia de fondos conservadas).

## 7. Asignación de roles y su límite de gobernanza (2026-08-17)

El Sponsor/PO asignó al asistente de IA los frentes de **Tech Lead, C1 (UX) y D1 (Backlog)**, y asumió personalmente la creación de las cuentas de Digital Ventures.

### 7.1 Lo que esta asignación sí cubre

Producción y mantenimiento de artefactos: especificaciones, prototipo navegable, sistema de diseño, backlog con trazabilidad, ADR técnicos, esquemas de datos y políticas, infraestructura como código, convenciones, pruebas y evidencia. Todo ello con referencia explícita a archivo, sección, Requirement ID, Verification ID, ADR o gate.

### 7.2 Lo que no puede cubrir, y por qué

El propio baseline exige, en el checklist de gobierno del Paquete Coordinado §VII.A, un **"Tech Lead humano designado"**, y lo repite en §X: *"Formalizar al Tech Lead humano responsable"*. No es una formalidad: el rol implica responsabilidad legal y contractual, propiedad de credenciales y cuentas, y firma de aprobación de gates.

Esto es coherente con los principios rectores del propio producto, que serían contradictorios si se ignoraran en su construcción:

- DMR §9: *Human-in-the-loop para decisiones relevantes*; §32 fija HITL-2 (la IA propone, un humano confirma) y HITL-3 (decisión humana obligatoria) para acciones críticas.
- `VT-AI-SEC-001` (P0): la IA no tiene rol de superusuario y actúa bajo contexto de autorización.
- E1-WP01: ningún activo crítico puede depender de una cuenta que no esté bajo control de Digital Ventures, con administradores nominados.

En consecuencia: **la aprobación de los gates C1-A, D1-A, E1-A y de gobernanza requiere firma humana.** Un artefacto puede estar terminado y verificado sin que el gate esté aprobado; son cosas distintas.

### 7.3 Arreglo de trabajo adoptado

| Función | Quién |
|---|---|
| Producción de artefactos de C1, D1 y arquitectura técnica | Asistente de IA (este registro documenta cada entrega y su trazabilidad) |
| Revisión y aprobación de gates; firma de sign-off | Persona designada — **pendiente** |
| Propiedad de cuentas, credenciales y activos | Digital Ventures (Sponsor/PO en ejecución) |
| Responsabilidad legal, contractual y de IP | Sponsor/PO y Digital Ventures |

Mientras no exista la designación humana, la condición A9 del checklist GO-TO-CODE permanece en rojo. Si el Sponsor/PO asume además la función de aprobación técnica, conviene registrarlo como excepción en ANX-06, dejando constancia de que se acumulan las funciones de patrocinio y aprobación técnica en una sola persona.

## 8. Sprint 0 anticipado — ADR y código para el primer push (2026-08-17)

Trabajo ejecutable realizado **sin cuentas**, para que su creación se traduzca en avance inmediato. Todo vive en `~/Desktop/vinculaterritorio-repo/`; nada se creó en cuentas personales ni en servicios externos (E1-WP01 intacto).

### 8.1 ADR formalizados

Diez de las 60 decisiones del Architecture Baseline convertidas en ADR técnicos completos, según ordena su §75. Se priorizaron las que gobiernan VS-01: ADR-001 estilo de arquitectura, ADR-003 multi-tenancy, ADR-006 orquestación de IA, ADR-022 monorepo, ADR-026 RequestContext, ADR-027 autorización, ADR-042 RLS, ADR-043 roles de base de datos, ADR-045 identidad canónica y ADR-054 memoria de IA.

Cada uno declara **cómo se verifica en CI**: una decisión que nadie puede comprobar no está tomada.

### 8.2 Verificación ejecutada, no sólo escrita

| Qué | Cómo se comprobó | Resultado |
|---|---|---|
| Migraciones 0001–0003 | Aplicadas en una instancia PostgreSQL 14 efímera, creada en `/tmp` con autenticación de confianza y sólo socket local | 3/3 sin error |
| Aislamiento multi-tenant | `db/tests/cross-tenant.sql` ejecutada como `vt_app_runtime` | **8/8 en verde** |
| Que las pruebas no fueran falsos positivos | **Control negativo:** se desactivó RLS y se repitió la lectura cruzada | La fuga **fue detectada** → la suite es efectiva |
| Rol de la aplicación | Consulta a `pg_roles` | `vt_app_runtime`, `rolbypassrls=false`, incapaz de desactivar RLS |
| Regla de fronteras ADR-001 | Se introdujo una infracción deliberada y luego se revirtió | Detectada (salida 1) y verde tras revertir |

Los controles cubren: denegación por defecto sin contexto, lectura cruzada por identificador directo en Need y en Challenge, el caso legítimo (que la política no rompa el acceso propio), inserción atribuida a otra organización rechazada por `WITH CHECK`, y `UPDATE`/`DELETE` sobre filas ajenas sin efecto.

La instancia efímera se detuvo y se eliminó. **La base de datos local del equipo no fue modificada en ningún momento**; no se solicitaron ni utilizaron sus credenciales.

### 8.3 Alcance de esta verificación

Se probó la **lógica de aislamiento en PostgreSQL 14 local**. No sustituye a la verificación sobre Cloud SQL con PostgreSQL 18 en staging, que sigue siendo condición del Gate E1-A. Lo demostrado es que las políticas son correctas y que la suite detecta su ruptura.
