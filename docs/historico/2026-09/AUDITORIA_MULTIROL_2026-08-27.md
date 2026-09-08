# Auditoría multi-rol del repositorio VinculaTerritorio — 27-08-2026

**Alcance:** todo el árbol `F:\Code\VT\requerimientos\` (63 archivos; exclusiones estándar no aplican: no hay node_modules/dist).
**Método:** Fase 0 inventario completo → tres auditores (UI/UX, BI, Backend/Datos) sobre la misma base documental → mesa cruzada. Los `.docx`/`.xlsx` fueron extraídos a texto y las verificaciones cuantitativas (conteos de requisitos, cobertura P0, IDs de trazabilidad, hashes SHA-256) se ejecutaron mecánicamente, no por lectura.
**Regla aplicada:** evidencia o silencio; la ausencia es el hallazgo (tipo VACÍO); cambio mínimo suficiente; ante contradicción se citan ambos documentos.

---

## Resumen ejecutivo (10 líneas)

1. La base documental es de calidad inusualmente alta: 367 requisitos trazables, 60 ADR, RTM verificada, freeze con hash — el diseño conceptual de backend (multi-tenancy, RLS, outbox, IAM, RAG seguro) está bien resuelto y verificado 13/13 contra el manifiesto SHA-256.
2. La cobertura P0 de backlog es real: los 156 requisitos P0 (152 P0 + 4 P0/P1) quedan cubiertos por VS-01 ∪ Backlog P0, verificado mecánicamente en esta auditoría; quedan 199 P1 + 4 P2 sin historia (las cifras "207" y "205" que circulan en dos documentos son inexactas).
3. El hallazgo estructural más grave es de **evidencia**: las migraciones, la RLS probada y los workflows CI que sustentan 5 condiciones 🟡 del checklist viven en `~/Desktop/vinculaterritorio-repo/` (una máquina macOS que no es ésta); desde este repositorio la cadena requisito→implementación→prueba→evidencia (bloqueador absoluto n.º 8) no es auditable.
4. **Ley 21.719**: sólo aparece en la cláusula del contrato del freelancer (A8/L-06). Ni el MRR, ni B4-Privacidad, ni la Retention Matrix pendiente mapean sus obligaciones; entra en vigencia el 01-12-2026, ~3 semanas después del día 85 del plan (12-11-2026).
5. **BI es el rol huérfano**: no existe ninguna pregunta de negocio escrita, ningún indicador con fórmula/denominador/exclusiones, ningún modelo dimensional, y ningún rol de analítica en los equipos de ejecución — pese a que el lema comercial es "impacto medible".
6. El prototipo C1 es sólido pero su autodeclaración es inexacta: el componente Checkbox (uno de los "21 implementados") no existe en el HTML; hay 5 campos/acciones del Paquete §III.5 ausentes; las filas de tabla no son operables por teclado; y aplicar una sugerencia IA tras editarla aplica el texto original, no el editado.
7. Contradicción UI↔backend concreta: WF-05 ofrece "Compartible con Secretaría Técnica" como confidencialidad, pero VS-01 sólo implementa `need.create`/`need.view` y excluye admisibilidad — ningún ES materializa ese nivel de visibilidad.
8. Los registros rectores no fueron conciliados: las 59 decisiones B3/B4 (VT-DEC-TECH/SECARCH) no están en ANX-03; A4-OI-001..007 siguen "Abiertos" pese a estar resueltos por la Architecture Baseline (HZ-005); 80/165 controles P0 de la RTM siguen "TC0 pendiente" sin reflejar el backlog P0 posterior.
9. Los bloqueos dominantes ya están correctamente diagnosticados por el propio proyecto (cuentas DV, dominios, Tech Lead humano, presupuesto/plan GitHub Team) y no se re-litigan aquí; se agrega que este mismo repositorio de documentos vive bajo la cuenta `vinculaterritorio` (no la Org `dv-cl`), en tensión con E1-WP01.
10. Nada de lo hallado exige rediseño; exige conciliación de registros, un dueño para BI/analítica, un mapeo 21.719 y consolidar la evidencia técnica en un solo lugar auditable.

---

## Fase 0 — Inventario

63 archivos, 17 directorios. Roles: **UI** = UX/Frontend · **BI** = Datos/Analítica · **BE** = Backend/Modelos · **—** = gobernanza/estrategia sin dueño técnico único.

| Ruta | Tipo | Tema | Rol dueño |
|---|---|---|---|
| `00_LEEME.md` | índice | mapa de la carpeta, reglas, pendientes | — |
| `DESHACER_reorganizacion.sh` | script | revierte reorganización (rutas macOS `/Users/mikha`) | — |
| `01_Estrategia/Estrategia_VinculaTerritorio_...1_0 10-8-26.docx` | spec estratégica | modelo de negocio, actores, indicadores §11.24-28 | — |
| `01_Estrategia/Universidades_Territorio_e_Impacto_2_0...docx` | antecedente | marco institucional CorÑuble | — |
| `02_Baseline_Controlado/Consolidación...DMR V1.0 Baseline.docx` | spec rectora | DMR: 13 módulos, 367 requisitos | los tres |
| `02_Baseline_Controlado/A2 — Master Requirements Register...docx` | spec | cierre de consolidación MRR | BE |
| `02_Baseline_Controlado/A5 Baseline Sign-Off Package.docx` | acta | sign-off del baseline | — |
| `02_Baseline_Controlado/~$ — Master Requirements Register...docx` | **residuo** | lock de Word **versionado en git** dentro del baseline congelado | — |
| `02_Baseline_Controlado/Arquitectura/Architecture Baseline V1.0...docx` | ADR/arquitectura | consolidación B1–B4, 60 ADR | BE |
| `02_Baseline_Controlado/Arquitectura/B1...docx` | arquitectura | principios fundacionales | BE |
| `02_Baseline_Controlado/Arquitectura/B2...docx` | arquitectura | stack: GCP, Next/NestJS, PostgreSQL 18, pgvector, Auth0 | BE |
| `02_Baseline_Controlado/Arquitectura/B3...docx` | arquitectura | módulos, contratos API, outbox, RAG, C4 | BE |
| `02_Baseline_Controlado/Arquitectura/B4...docx` | arquitectura | datos, IAM, seguridad, privacidad, IA, DR | BE |
| `02_.../Anexos/VinculaTerritorio_DMR_V1_0_Baseline_Annexes.zip` | paquete | ZIP original de distribución (DA-04) | — |
| `02_.../Anexos/.../ANX-00_...Indice_Maestro...xlsx` | registro | índice y reglas de control | — |
| `02_.../Anexos/.../ANX-01_...MRR...xlsx` | esquema de requisitos | 367 requisitos (152 P0 · 207 P1 · 4 P2 · 4 P0/P1) | los tres |
| `02_.../Anexos/.../ANX-02_...RTM...xlsx` | trazabilidad | RTM + PR/EX + Mapa E2E + Cobertura_P0 (165 filas) | los tres |
| `02_.../Anexos/.../ANX-03_...Decision_Log...xlsx` | registro | 171 decisiones (sin las 59 TECH/SECARCH de B3/B4) | BE |
| `02_.../Anexos/.../ANX-04_...Risk_Register...xlsx` | registro | 50 riesgos | — |
| `02_.../Anexos/.../ANX-05_...Open_Issues...xlsx` | registro | 22 open issues A4-OI-001..022 | — |
| `02_.../Anexos/.../ANX-06_...Exceptions...xlsx` | registro | 0 excepciones, 0 CR | — |
| `02_.../Anexos/.../ANX-07_...Matriz_P0_P3...xlsx` | registro | prioridades + criticidad TC0/TC1 (no existe ningún P3) | BE |
| `02_.../Anexos/.../ANX-08_...Catalogo_Modulos...xlsx` | catálogo | M01–M13, entidades clave por módulo | BE/BI |
| `02_.../Anexos/.../ANX-09_...Catalogo_Agentes_IA...xlsx` | catálogo | 11 agentes IA, HITL, guardrails | BE |
| `02_.../Anexos/.../ANX-10_...Catalogo_Integraciones...xlsx` | catálogo | integraciones INT-A/B/C | BE |
| `02_.../Anexos/.../ANX-11_...Security_Quality_Gates...xlsx` | registro | quality/security/AI gates, release blockers | BE |
| `02_.../Anexos/.../ANX-12_...Scope_Freeze_Certificate...docx` | acta | certificado de freeze | — |
| `02_.../Anexos/.../README_Baseline_Package.txt` | doc | instrucciones del paquete | — |
| `02_.../Anexos/.../validation_report.csv` | registro | validación (columna Bytes inexacta — HZ-006) | — |
| `02_.../Anexos/.../VinculaTerritorio_Baseline_SHA256_Manifest.txt` | manifiesto | hashes; **verificado 13/13 OK en esta auditoría** (hoy con CRLF) | — |
| `03_Ejecucion/PAQUETE COORDINADO DE ARRANQUE.docx` | spec de ejecución | VS-01, WF-01..10, épicas/stories, WP01–18, gates | los tres |
| `03_Ejecucion/Inicio paralelo C1 + D1 + E1 (Ejecusión).docx` | spec de ejecución | marco de los tres carriles, AI de navegación | los tres |
| `03_Ejecucion/La idea central...vertical slices.docx` | doc operativo | método por vertical slices | — |
| `03_Ejecucion/C1_Diseno/C1_Brief_WF01-WF10.md` | spec diseño | brief de materialización, trazabilidad por WF | UI |
| `03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html` | código/prototipo | 10 pantallas navegables, design system CSS/JS | UI |
| `03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/README.md` | doc | cobertura, trazabilidad, estado frente al gate | UI |
| `03_Ejecucion/D1_Backlog/D1_Backlog_VS-01.csv` | backlog | 51 elementos VS-01 (10 US, 26 ES, 15 TST) | BE/UI |
| `03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv` | backlog | 205 elementos para 136 P0 | BE |
| `03_Ejecucion/D1_Backlog/D1_Backlog_P0_Cobertura.csv` | trazabilidad | matriz requisito→elementos (136 filas) | BE |
| `03_Ejecucion/D1_Backlog/D1_Backlog_P0_README.md` | doc | convenciones y supuestos del backlog P0 | BE |
| `03_Ejecucion/D1_Backlog/D1_carga_github_issues.py` | código | carga a GitHub Issues (ruta fija a VS-01) | BE |
| `03_Ejecucion/E1_Fundacion/E1_Sprint0_Plan_Convenciones.md` | spec técnica | WP01–18 por día, monorepo, convenciones | BE |
| `03_Ejecucion/Gobernanza/GOBERNANZA_GO-TO-CODE_Checklist.md` | tablero | 36 condiciones A/B/C/D con evidencia | — |
| `03_Ejecucion/Gobernanza/GOBERNANZA_Registro_Dia0.md` | registro | HZ-001..006, DA-01..09, verificación de integridad | — |
| `03_Ejecucion/Gobernanza/GOBERNANZA_A4_GitHub_Org...md` | registro | requisitos G1–G8 de la Org GitHub | — |
| `03_Ejecucion/Gobernanza/GOBERNANZA_A8_Terceros...md` | registro | IP/NDA terceros, L-01..L-06 | — |
| `03_Ejecucion/Gobernanza/00_Informe_Alineacion_Inicial...docx` | doc | plan de arranque | — |
| `03_Ejecucion/Gobernanza/01_Bitacora_Consolidada...docx` | bitácora | relato del arranque (declara 39 condiciones — HZ-007) | — |
| `04_Planificacion/VinculaTerritorio_Evaluacion_Planificacion_V1.0.docx` | evaluación | dictamen del Master Plan; 7 hallazgos; piso de 103 días | — |
| `04_Planificacion/VT_Gate_G0/VinculaTerritorio_Actualizacion...G0_V1.1...docx` | paquete de gate | avance 4,9%, decisiones para Steering | — |
| `04_Planificacion/VT_Gate_G0/VinculaTerritorio_Master_Execution_Control_V1.1...xlsx` | plan | libro de control corregido (107/108 tareas) | — |
| `05_Presentaciones/Mapa_documental_VinculaTerritorio.pdf` | diagrama | mapa documental | — |
| `05_Presentaciones/VinculaTerritorio_Presentacion_Ejecutiva...pptx` | presentación | deck vigente, catálogo de 24 entradas | — |
| `99_Historico/` (10 archivos) | histórico | borradores, MRR A2/A3/A4 superados, deck archivado, prompt, PDFs | — (no fuente) |

**Huérfanos / duplicados / contradicciones de inventario:**

- **Huérfano referenciado e inexistente:** `~/Desktop/vinculaterritorio-repo/` — citado como archivo n.º 4 de los "cinco para desarrollar" (`00_LEEME.md` §1) y como evidencia de D2/D3/D8/D9/D11 del checklist; no existe en esta máquina (ruta macOS). Ver BE-02.
- **Huérfano ya actado:** `Informe_de_Vacios_y_Matriz_de_Intervenciones...docx` — retirado del inventario con acta firme (Registro Día 0 §6). Sin acción.
- **Duplicado controlado:** anexos como ZIP + carpeta descomprimida (resuelto por DA-04); deck vigente + deck archivado en `99_Historico` (resuelto por DA-06). Sin acción.
- **Residuo:** `02_Baseline_Controlado/~$ — Master Requirements Register...docx` (lock de Word) **versionado en git** dentro de la carpeta congelada. Ver BE-10.
- **Versiones que se contradicen:** el conteo de condiciones GO-TO-CODE (36 en checklist vs 39 en bitácora — HZ-007, abierto); la cifra de P1 sin backlog (207 en `D1_Backlog_P0_README.md` vs 205 en paquete G0 vs **199+4 P2 = 203** calculado aquí); "prototipo Figma" en presentación slide 2 y Paquete §X vs DA-07 (HTML sin Figma).

---

## Fase 1 — Hallazgos por rol

Formato: `ID | Evidencia | Observación | Impacto | Severidad | Acción mínima | Esfuerzo | Rol responsable`

### A1 — UI/UX, Frontend

| ID | Evidencia | Observación | Impacto si no se corrige | Sev. | Acción mínima | Esf. | Rol |
|---|---|---|---|---|---|---|---|
| UI-01 | `prototipo.html:250` — `<input type="text" id="clave" ... autocomplete="current-password">` | El campo de contraseña de WF-01 es `type="text"`. El README declara que los componentes "migran directo a `/packages/ui`" | Un patrón inseguro/no accesible se propaga al design system real; lectores de pantalla y gestores de contraseñas lo tratan mal | Media | Cambiar a `type="password"`; anotar en el README que la migración exige revisión campo a campo | S | UX + Frontend |
| UI-02 | `C1_Prototipo_VS-01/README.md` §"los 21 componentes" lista **Checkbox**; `grep -ci checkbox prototipo.html` = **0**. Checklist B3 = 🟢 "los 21 componentes implementados" | El componente Checkbox está declarado como implementado y no existe en el prototipo | La evidencia del gate B3 es inexacta; el gate C1-A se apoyaría en una autodeclaración falsa en un punto | Media | Implementar Checkbox montado en un flujo real (p.ej. consentimiento en WF-05) o corregir README/checklist a "20 de 21" | S | UX |
| UI-03 | Paquete §III.5 (WF-01 "recuperación de acceso"; WF-03 "tareas pendientes"; WF-05 "área o categoría", "datos de contacto/responsable"; WF-07 "archivar", "documentos futuros") vs `prototipo.html` (`grep`: 0 ocurrencias de recuperación/tareas/categor/contacto/archivar/documento) | Seis elementos exigidos por la spec rectora de los wireframes no están en el prototipo | El gate declara "WF-01..10 definidos 🟢" con omisiones no registradas; Ingeniería construirá desde el prototipo, no desde el Paquete | Media | Lista de desviaciones prototipo↔Paquete §III.5 con decisión explícita (incluir / diferir con nota) antes de la revisión humana del gate | S | UX + Product |
| UI-04 | `prototipo.html:813,821` — filas `<tr data-ir=...>` clicables sólo por mouse (sin `tabindex`, sin rol ni manejo de teclado); criterio C1-A "componentes principales operables con teclado" (Paquete §III.8) y VT-UX-ACC-001 (ANX-01) | En WF-03/WF-04 el acceso a un borrador desde la tabla no es operable por teclado | Contradice un criterio de aceptación del propio gate y la referencia AA; se replicaría en `/packages/ui` | Alta | Convertir la celda de título en enlace/botón o dar a la fila `tabindex=0` + Enter/Space + `aria` | S | UX + A11y |
| UI-05 | README §Combobox: "un territorio fuera del ecosistema activo aparece pero no es seleccionable" vs `prototipo.html:748-751`: sólo "Maule" tiene `inactiva:true`; con persona *Gestor institucional* (eco Biobío) los territorios de Ñuble siguen seleccionables | La regla de ecosistema del combobox es estática, no derivada del contexto activo | El caso crítico multi-contexto (el que el gate quiere demostrar) no queda demostrado para territorio; riesgo de que la regla se implemente igual de estática en producción | Media | Derivar la lista de territorios habilitados de `S.ctx.eco` en el prototipo; anotar la regla como requisito de la API de territorios | S | UX + IAM |
| UI-06 | `prototipo.html:845-853` — `Aplicar` inserta `s.v` (texto original de la sugerencia); `Editar` (854) reemplaza el `<p>` por un `<textarea>` cuyo contenido nunca se lee | Aplicar una sugerencia IA después de editarla aplica el texto **original**, descartando silenciosamente la edición | Contradice el principio "ninguna sugerencia se incorpora silenciosamente / el usuario decide" (WF-06) en el único flujo donde el usuario intervino el texto | Media | Al aplicar, leer el textarea si existe; registrar en historial "aplicada con edición" | S | UX |
| UI-07 | `C1_Brief_WF01-WF10.md` tabla "Trazabilidad": WF-01→`VT-VER-UX-IAM-001`, WF-03→`VT-VER-M01`, WF-10→`VT-VER-SEC-IAM-006` vs `C1_Prototipo/README.md` tabla: WF-01→`VT-INT-IAM-001 · VT-SEC-API-001`, etc. `VT-VER-M01` no existe como ID en ANX-01 (existen `VT-VER-M01-RF-001..010`) | El brief y el prototipo publican trazabilidades distintas para las mismas pantallas, y el brief mezcla Requirement IDs con Verification IDs e incluye un ID truncado | Dos fuentes de trazabilidad divergentes; el ID inexistente rompe la verificación mecánica | Baja | Declarar la tabla del prototipo (verificada contra ANX-01/02 por DA-08) como única; corregir o remitir el brief | S | Requirements Lead |
| UI-08 | Presentación vigente slide 2: "C1: prototipo **Figma**"; Paquete §X: "Materializar C1-A en **Figma**" vs DA-07 (Registro Día 0): C1-A en HTML, sin CR | Dos documentos ACTIVOS siguen ordenando Figma tras la decisión DA-07 | Un tercero que entre por la presentación o el Paquete ejecutará la instrucción superada | Baja | Nota de conciliación en el deck y en el checklist apuntando a DA-07 (el Paquete congelado no se edita; se anota en gobernanza) | S | Delivery |
| UI-09 | VACÍO — Paquete §III.3 promete a Secretaría Técnica "contexto y home inicial" en VS-01; ningún WF especifica qué ve ST en su home (WF-03 es genérico); "Administración" existe sólo como Permission State (`prototipo.html` sección admin) | La home del perfil ST y el contenido real de Administración están nombrados pero nunca especificados | Ingeniería improvisará la home ST o la dejará vacía; el perfil piloto clave (operador regional) queda sin experiencia definida | Media | Media página de spec: qué módulos/accesos ve ST en VS-01 (aunque sea "igual a gestor + pestaña Admin vacía con mensaje") | S | UX + Product |
| UI-10 | VACÍO — A4-OI-022 (ANX-05): estándar de accesibilidad y matriz de browsers "Fase C/F"; README prototipo: "Falta auditoría con lector de pantalla" | El estándar exacto (WCAG 2.1 AA vs equivalente) y la matriz de navegadores siguen sin fijarse mientras el design system ya se escribe | Retrabajo de componentes si el estándar se fija después; imposible cerrar B6 | Media | Fijar por decisión ligera: "WCAG 2.1 AA, últimos 2 majors de Chrome/Edge/Firefox/Safari" y registrar cierre de A4-OI-022 | S | A11y + UX |
| UI-11 | VACÍO — no existe guía de microcopy/contenido (tono, errores, vocabulario Need/necesidad/desafío) fuera de los textos incrustados en `prototipo.html` | El microcopy vive sólo como strings del prototipo | Inconsistencia terminológica al construir; traducción/i18n (VT-NFR-I18N-001) más cara después | Baja | Extraer los strings del prototipo a una tabla de contenidos como semilla de guía | S | UX |

### A2 — Análisis de Datos, BI

| ID | Evidencia | Observación | Impacto si no se corrige | Sev. | Acción mínima | Esf. | Rol |
|---|---|---|---|---|---|---|---|
| BI-01 | VACÍO — Estrategia §11.24–11.28 sólo **nombra** categorías ("Se medirán usuarios activos, organizaciones, desafíos…"); Estrategia §1.N promete "Matriz de indicadores estratégicos" que no está en el árbol; VT-M10-RF-001 exige "definiciones canónicas de indicadores" y ninguna definición (fórmula, denominador, exclusiones, ventana) existe en 63 archivos | Todas las métricas del proyecto están *mencionadas*; **ninguna** está *definida* | M10 se construirá inventando definiciones en el código; "impacto medible" (lema, Estrategia §2) no será demostrable; comparaciones Ñuble–Biobío (§11.29) sin base común | Alta | Documento semilla: las 10–15 métricas de la Estrategia con fórmula, denominador, exclusiones y fuente; convertirlo en el insumo de VT-M10-RF-001 | M | Product + Data (BI sin dueño — ver X-02) |
| BI-02 | VACÍO — ninguna sección de ningún documento lista las **preguntas de negocio** que los tableros deben responder; VT-M10-RF-005 ("tableros por perfil", P1) no tiene backlog (no está en cobertura P0 ni VS-01) | Los tableros por perfil están exigidos pero nadie escribió qué pregunta responde cada perfil (GORE, rector, ST, empresa) | Dashboards genéricos; el criterio de éxito "el valor justifica renovación" (Estrategia §11.30) sin instrumento de demostración | Alta | Una página por perfil: 3–5 preguntas que su tablero debe responder, trazadas a métricas de BI-01 | M | Product |
| BI-03 | VACÍO — VT-M10-RF-004 exige "ámbito temporal, institucional o regional"; VT-DAT-013 separa IndicatorDefinition/Measurement; no existe modelo dimensional ni jerarquías (territorio: el prototipo mezcla "Ñuble — Región" y comunas en una lista plana, `prototipo.html:748-751`; ANX-08 no define jerarquía org→unidad para agregación) | Granularidad, dimensiones y jerarquías de agregación no están definidas en ninguna parte | Agregaciones incompatibles (VT-M10-RF-006 las prohíbe) se descubrirán en runtime; retrabajo del esquema de mediciones | Media | ADR corto: dimensiones canónicas (tiempo, territorio con jerarquía comuna→región, organización→unidad, módulo) y regla de compatibilidad de agregación | M | Data Architect |
| BI-04 | B3 §77–84 define Search Service y proyecciones derivadas; B4 §89–90 exige agregación con umbrales small-N "según indicador y contexto"; **ningún** owner ni gate cierra esos umbrales (no aparecen en ANX-05 ni en P-06 del Registro Día 0) | El linaje fuente→tablero existe conceptualmente, pero la protección small-cell —que condiciona qué se puede mostrar— quedó sin dueño ni fecha | Un dashboard comparativo puede exponer datos de una institución por grupo pequeño; corregirlo post-lanzamiento es incidente de privacidad, no bugfix | Media | Registrar como open issue con owner (Privacy + Data) y criterio de cierre "umbral por indicador antes de habilitar comparaciones" | S | Privacy + Data |
| BI-05 | VT-NFR-PERF-005 fija p95 ≤5 s de **render**; ninguna exigencia de **frescura** de datos de tableros ni de proyecciones (B3 §83 flujo async sin SLA); la frescura sí existe para fuentes IA (B4 §116 "stale sources") y conectores (`lastSync`) | La latencia del dato (cuán viejo puede ser lo que el tablero muestra) no está exigida en ningún requisito | "Indicadores en tiempo real" implícitos vs proyecciones batch: expectativa institucional sin contrato; discusiones post-UAT | Media | Añadir al doc de métricas (BI-01) una columna "frescura aceptable" por métrica; default propuesto: 24 h salvo operacionales | S | Product + Data |
| BI-06 | B4 §27 define estados de calidad (Verified, AI Suggested…); VT-DAT-007 (duplicados, P1) y VT-INT-BI-001 (exportación analítica, P1) **sin backlog** (ambos en los 199 P1 sin historia) | Las reglas de validación por entidad y la vía de exportación analítica no tienen trabajo asociado | La calidad de datos se resolverá ad-hoc por módulo; BI extraerá de la base operacional (lo que VT-INT-BI-001 prohíbe) | Media | Incluir VT-DAT-007 y VT-INT-BI-001 en la primera ola del backlog P1 | S | Requirements Lead |
| BI-07 | Estrategia §11.27: distinguir "resultado atribuible, contribución y correlación"; ningún requisito del MRR ni entidad de ANX-08 modela la atribución | La distinción metodológica central del discurso de impacto no bajó a requisito ni a dato | Los informes de impacto no podrán sostener la distinción que la propia estrategia promete a GOREs y universidades | Media | Decidir: o se agrega campo/metodología de atribución a Outcome/IndicatorMeasurement (vía CR-VT si cambia semántica) o se documenta como limitación V1.0 | M | Product + Data |
| BI-08 | KPIs **del proyecto** (no del producto): VT-EVAL-V1.0 Hallazgo 7 — cap. 16 define 10 KPIs ejecutivos y el libro V1.0 no calculaba ninguno; G0 V1.1 §7 declara "los diez indicadores quedan instrumentados" en el libro V1.1 | Corregido en V1.1 según el paquete G0; no verificado aquí contra el xlsx celda a celda | Si la instrumentación V1.1 fuera parcial, el control del programa vuelve a ser narrativo | Baja | En la sesión G0, abrir el Dashboard y comprobar 3 KPIs con datos del corte (verificación de 10 minutos) | S | PMO |

### A3 — Backend, Modelos de Datos

| ID | Evidencia | Observación | Impacto si no se corrige | Sev. | Acción mínima | Esf. | Rol |
|---|---|---|---|---|---|---|---|
| BE-01 | VACÍO — A4-OI-005 (ANX-05): "modelo lógico/físico… Abierto"; B3 §170 dice que **B4** definiría "schemas; tenant columns; keys"; B4 no contiene ningún schema (define patrones y campos ilustrativos: FileAsset B3 §67, AuditRecord B3 §114); E1-WP10 lista 5 tablas mínimas sin atributos | En el árbol auditado no existe modelo de datos: ni ERD, ni catálogo de entidades con claves/FKs/índices, ni DDL | Cada ES de VS-01 (VT-ES-0008/0010/0016/0017) inventará el esquema en el momento; las decisiones de claves/índices quedarán sin revisión de Data Architect | Alta | Traer las 3 migraciones ya escritas al repositorio auditable (ver BE-02) y derivar de ellas un catálogo mínimo de entidades VS-01 (1 página); cerrar A4-OI-005 citándolo | M | Data Architect + Tech Lead |
| BE-02 | Checklist D2/D3/D8/D9/D11 = 🟡 con evidencia en `~/Desktop/vinculaterritorio-repo/` (Registro Día 0 §8: migraciones 0001–0003, suite cross-tenant 8/8, workflows, ADR); esa ruta no existe en esta máquina (Windows, usuario `herre`); `DESHACER_reorganizacion.sh:4` = `cd "/Users/mikha/Desktop/VinculaTerritorio"`; G0 V1.1 "NOTA SOBRE LAS FUENTES": archivos del 22-08 "no están en este equipo" | El trabajo del proyecto está fragmentado entre al menos dos máquinas; la evidencia técnica que sustenta 5 condiciones del gate no está en el repositorio versionado ni es verificable desde él | Bloqueador absoluto n.º 8 del propio checklist ("falta de trazabilidad requisito→implementación→prueba→evidencia"); riesgo de pérdida del único ejemplar de las migraciones/pruebas | **Bloqueante** | Subir `vinculaterritorio-repo` (o al menos `db/`, ADR y workflows) a un repositorio git accesible y referenciarlo desde el checklist; regla: ninguna evidencia de gate en carpeta local no versionada | S | Tech Lead + Sponsor |
| BE-03 | `GOBERNANZA_A8_Terceros...md` L-06 es la **única** mención vigente a la Ley 21.719 (cláusula del contrato del freelancer); MRR: 0 menciones; B4 Parte IV (Privacidad) no la nombra; VT-PRIV-* son 4 requisitos genéricos; proveedores US (OpenAI/Vertex/Auth0, B2) sin análisis de transferencia internacional; vigencia 01-12-2026 vs día 85 = 12-11-2026 (VT-EVAL §3) | No existe mapeo obligación-por-obligación de la 21.719 (derechos ARCOP+portabilidad, base de licitud por tratamiento, DPO/registro, notificación de brechas a la Agencia, transferencias internacionales) contra los requisitos y la arquitectura | El producto entraría a operación semanas antes/después de la vigencia sin saber qué le falta; A4-OI-011/012 (retención, roles de tratamiento) se cerrarían contra el estándar viejo | Alta | Encargar el mapeo 21.719→VT-PRIV/VT-SEC/B4 como entregable de A4-OI-012 con fecha anterior al primer contrato institucional; decidir vía CR-VT sólo lo que cambie semántica | M | Legal + Privacy + Security |
| BE-04 | B3 §27–33 define convenciones (versionado `/api/v1`, acciones explícitas, envelope de error) pero no existe ningún contrato OpenAPI ni especificación de endpoints/DTOs de Need/Challenge; VT-ES-0017/0018 sólo dicen "Crear Need API" / "Crear Challenge API" | El contrato concreto de la primera API (recursos, campos, códigos de error de VS-01) no está escrito; frontend (prototipo) y backend no comparten contrato verificable | Primer punto real de fricción C↔E en Sprint 0; el envelope de errores y los códigos VT_* se improvisarán | Media | Un `openapi.yaml` mínimo de VS-01 (auth/session, context, needs, challenges, audit) en `/packages/contracts` como parte de VT-ES-0017/0018; refinarlo con el Tech Lead | M | Tech Lead + Backend |
| BE-05 | A4-OI-006/007/008 abiertos; B2 §54 exige metadata de embeddings (provider, model, version, chunk strategy) sin fijar ninguno; B3 §87 chunk model conceptual; ningún documento decide modelo de embedding, dimensión, tipo de índice pgvector (HNSW/IVFFlat) ni estrategia de chunking; P-06 lo difiere a "Sprint 0" | La capa vectorial está bien encapsulada pero sin ninguna decisión concreta; VS-01 incluye AI-01 con "provider mock/adapter" (VT-ES-0021), lo que lo hace tolerable **sólo** para VS-01 | Si VS-02+ (matching semántico, M02/M04) arranca sin estas decisiones, la reindexación controlada (B2 §54) se probará por primera vez en caliente | Media | ADR de embeddings antes del cierre de VS-01: modelo+dimensión+índice+chunking inicial y golden set mínimo (A4-OI-008), aunque sea revisable | M | AI Architect + Data |
| BE-06 | HZ-004 (Registro Día 0, abierto desde 16-08): 4 requisitos con prioridad mixta "P0/P1" (VT-NFR-RES-001, VT-NFR-OBS-004, VT-NFR-MAIN-003, VT-TST-RES-AI-001); ANX-07 los lista con criticidad mixta | Cuatro requisitos no tienen definido si son release-blocking | Ambigüedad exactamente donde no puede haberla (release blockers); ANX-06 Regla 3 impide degradarlos por calendario una vez P0 | Media | Normalizar en refinamiento D1 (HZ-004 ya lo ordena); si alguno baja a P1, vía CR-VT | S | Requirements Lead |
| BE-07 | ANX-02 hoja Cobertura_P0: **80 de 165** filas = "test TC0 específico pendiente" (verificado mecánicamente); el Backlog P0 posterior (`D1_Backlog_P0.csv`, 104 tests) cubre 136/136 P0 pero sus `VT-TST-P0-*` no existen en ANX-02 | La RTM baseline y el backlog P0 no fueron conciliados: la RTM sigue diciendo "pendiente" para controles que ya tienen prueba definida | Dos fuentes de verdad sobre cobertura de pruebas P0; en Gate G/RC habrá que reconstruir la conciliación bajo presión | Media | Actualización viva de trazabilidad (permitida por ANX-00 Reglas_Control, sin CR): mapear VT-TST-P0-* a la columna "Test formal vinculado" de Cobertura_P0 | M | Requirements Lead + QA |
| BE-08 | ANX-03 = 171 decisiones, 0 con prefijo `VT-DEC-TECH`/`VT-DEC-SECARCH` (verificado); B3 §158 emite 29 y B4 §171 emite 30; HZ-005 (abierto): A4-OI-001..007 "materialmente resueltos" por la Architecture Baseline pero siguen Abiertos en ANX-05 | Los registros rectores (Decision Log, Open Issues) no reflejan las 59 decisiones de arquitectura ni los cierres que ellas producen | El Decision Log deja de ser el lugar donde se busca una decisión; los open issues "abiertos-pero-resueltos" ocultan los realmente abiertos (retención, DR region, evals) | Media | Ejecutar la conciliación que HZ-005 ya ordena: anexar las VT-DEC-TECH/SECARCH a ANX-03 (actualización de trazabilidad, sin CR) y cerrar A4-OI-001..007 citando ADR | M | Requirements Lead + Arquitectura |
| BE-09 | `D1_Backlog_P0_README.md`: "Quedan **207** requisitos P1 sin historia"; G0 V1.1 §2: "los **205** requisitos P1 y P2 siguen sin historia"; cálculo mecánico de esta auditoría: 367 − 164 cubiertos = **203** (199 P1 + 4 P2; 8 P1 ya están en VS-01) | Tres cifras distintas del mismo remanente en documentos vigentes | Métrica de cobertura (44,1% en G0) levemente inexacta; erosiona la confianza en los conteos | Baja | Publicar la cifra calculada (199 P1 + 4 P2) en el próximo corte y citar el método | S | Requirements Lead |
| BE-10 | `git ls-files` incluye `02_Baseline_Controlado/~$ — Master Requirements Register...docx` (lock de Word); no existe `.gitignore`; el manifiesto SHA-256 está hoy con CRLF (`file` = "ASCII text, with CRLF") — los 13 anexos verifican OK pero el archivo-manifiesto ya no es byte-idéntico al original macOS | Higiene de repositorio: residuo de Word versionado dentro del baseline congelado y normalización de line-endings tocando un artefacto de integridad | El lock revela edición local de un docx congelado; si el manifiesto se rehashea como artefacto, no coincidirá | Baja | `.gitignore` con `~$*`; `git rm --cached` del lock; marcar el manifiesto como binario en `.gitattributes` (`-text`) | S | Tech Lead |
| BE-11 | Verificación positiva (sin hallazgo): manifiesto **13/13 OK** re-ejecutado en esta auditoría; cobertura P0 **156/156** (VS-01 ∪ Backlog P0, intersección de 2 requisitos consistente); los 22 Requirement IDs citados por el prototipo existen en ANX-01; multi-tenancy/RLS/outbox/idempotencia/migración expand-migrate-contract correctamente diseñados (B3 §54–57, §142; B4 §10–17) | El diseño backend de los riesgos estructurales está resuelto y las verificaciones automáticas del proyecto se reproducen | — | — | — | — | — |

---

## Fase 2 — Mesa cruzada

### 1. Contradicciones entre roles

| ID | Contradicción | Evidencia (ambas fuentes) | Severidad |
|---|---|---|---|
| X-01 | **UI promete una visibilidad que el backend VS-01 no soporta.** WF-05 ofrece "Compartible con Secretaría Técnica" como confidencialidad inicial | `prototipo.html:390` (select `n-conf`) vs Paquete §V E1-WP12 (sólo `need.create`/`need.view`) y §I "Lo que no entra todavía: admisibilidad"; ningún VT-ES implementa ese nivel | Media — retirar la opción del prototipo VS-01 o marcarla "próximamente" (regla B5 del propio gate) |
| X-02 | **La estrategia promete impacto medible; ningún rol lo posee.** Estrategia §2/§11.24-28 vs ausencia total de rol BI/analítica en Paquete §III-V (roles C/D/E), Registro Día 0 §7 y tabla de recursos del Master Plan (cap. 12, según VT-EVAL) | UI diseña tableros que nadie especificó; Data Architect posee el esquema pero no las preguntas; Product posee M10 (P1) sin backlog | Alta — nombrar dueño de analítica (puede ser Product + Data compartido) antes de VS-03 |
| X-03 | **Documentos activos ordenan Figma; la decisión vigente es HTML.** Paquete §X y presentación slide 2 vs DA-07 | Ver UI-08 | Baja |
| X-04 | **El checklist y la bitácora cuentan condiciones distintas (36 vs 39).** HZ-007, abierto | `GOBERNANZA_GO-TO-CODE_Checklist.md` vs `01_Bitacora_Consolidada...docx` (declarado en G0 V1.1 §5) | Baja — ya tiene owner (Tech Lead + PMO), sólo falta ejecutar |
| X-05 | **La regla "nada fuera de cuentas DV" convive con este repositorio en una cuenta no-DV.** E1-WP01/RA-01 vs `git remote` = `github.com/vinculaterritorio/requerimientos` (cuenta `vinculaterritorio`, no la Org `dv-cl`); además el árbol incluye el baseline congelado completo | Si la carpeta documental es "activo crítico" (el baseline lo es), está fuera de la Org; si no lo es, conviene decirlo explícitamente | Media — decidir y registrar: migrar el repo a `dv-cl` cuando A4 cierre, o excepción documentada en ANX-06 |
| X-06 | **El prototipo cita IDs que la RTM asocia a otra cosa.** WF-01 usa `VT-INT-IAM-001` ("SSO no sustituye autorización interna") y `VT-SEC-API-001` como trazabilidad de la pantalla de login; ninguno especifica UX de login | ANX-01 (texto de ambos requisitos) vs `prototipo.html` pie WF-01 | Baja — trazabilidad "mejor esfuerzo" aceptable, pero conviene anotar que WF-01 no tiene requisito UX propio (vacío del MRR, no del prototipo) |

### 2. Vacíos sin dueño (lo que ningún rol reclamó)

| Vacío | Evidencia de ausencia | Riesgo | Propuesta de dueño |
|---|---|---|---|
| Definiciones de métricas y preguntas de negocio (BI-01/BI-02) | 63 archivos, 0 fórmulas | El sistema no podrá demostrar el valor que vende | Product, con Data |
| Umbrales small-N para analítica comparativa (BI-04) | B4 §90 los difiere sin owner ni entrada en ANX-05 | Fuga de privacidad por agregado pequeño | Privacy + Data |
| Mapeo Ley 21.719 (BE-03) | Sólo L-06 (contrato freelancer) | Cumplimiento normativo tardío en pleno go-live | Legal + Privacy |
| Home/experiencia de Secretaría Técnica en VS-01 (UI-09) | Prometida en Paquete §III.3, no especificada | Perfil piloto clave sin diseño | UX + Product |
| Guía de microcopy/contenido (UI-11) | Sólo strings del prototipo | Inconsistencia y costo i18n | UX |
| Consolidación de evidencia técnica multi-máquina (BE-02) | Evidencia en `~/Desktop` de otra máquina | Pérdida de trabajo; gates no auditables | Tech Lead + Sponsor |

### 3. Decisiones que exigen ADR antes de escribir código

1. **Modelo de embeddings + índice pgvector + chunking** (BE-05) — antes de VS-02; hoy sólo hay patrón, no decisión.
2. **Estándar de accesibilidad y matriz de browsers** (UI-10 / A4-OI-022) — antes de cerrar B6; el design system ya se escribe.
3. **Plan GitHub (Team vs alternativa)** — ya identificado por el proyecto (checklist A4, hallazgo G5): sin plan pago no hay branch protection en repos privados y la regla "suite cross-tenant como condición de merge" no es exigible. Es decisión de A10 (presupuesto), no técnica.
4. **Dimensiones y jerarquías canónicas de indicadores** (BI-03) — antes de M10; condiciona el esquema de mediciones.
5. **Retención/residencia bajo 21.719** (BE-03, A4-OI-011/012) — antes del primer contrato institucional.
6. **Ubicación definitiva del repositorio documental** (X-05) — al cerrar A4.

---

## Top 10 global (severidad × esfuerzo)

| # | ID | Hallazgo | Sev. | Esf. |
|---|---|---|---|---|
| 1 | BE-02 | Evidencia técnica de 5 condiciones de gate en carpeta local de otra máquina, no versionada ni auditable | Bloqueante | S |
| 2 | BE-03 | Sin mapeo de la Ley 21.719 pese a vigencia 01-12-2026, a semanas del go-live planificado | Alta | M |
| 3 | BI-01 | Cero métricas definidas (fórmula/denominador/exclusiones) en todo el corpus | Alta | M |
| 4 | BI-02 / X-02 | Preguntas de negocio de los tableros inexistentes y rol BI sin dueño | Alta | M |
| 5 | BE-01 | Modelo de datos lógico ausente del árbol auditado (A4-OI-005 abierto; migraciones fuera del repo) | Alta | M |
| 6 | UI-04 | Filas de tabla no operables por teclado — contradice criterio del propio gate C1-A | Alta | S |
| 7 | X-01 | WF-05 ofrece visibilidad "Compartible con ST" que VS-01 no implementa | Media | S |
| 8 | BE-07/BE-08 | RTM y Decision Log sin conciliar con el backlog P0 y las 59 decisiones B3/B4 | Media | M |
| 9 | UI-02/UI-03 | Autodeclaración inexacta del prototipo (Checkbox inexistente; 6 elementos del Paquete ausentes) | Media | S |
| 10 | BE-05 | Capa vectorial sin ninguna decisión concreta (modelo, dimensión, índice, chunking) | Media | M |

---

## Sospechas no verificadas

Cosas que no se pudieron anclar a evidencia dentro del árbol y quedan fuera de los hallazgos formales:

1. **Instrumentación real del libro V1.1** (`VT_Gate_G0/...xlsx`): el paquete G0 declara los 10 KPIs instrumentados; esta auditoría extrajo el texto de las hojas pero no evaluó las fórmulas celda a celda. Verificable en 10 minutos abriendo el Dashboard (BI-08).
2. **Estado del Gate G0** (sesión planificada para el lunes 24-08): no hay acta en el árbol al 27-08; se desconoce si sesionó.
3. **Contenido de `vinculaterritorio-repo`** (34 archivos, 10 ADR, 3 migraciones, workflows): descrito con detalle en Registro Día 0 §8 y checklist D2–D11, pero inaccesible desde esta máquina; su calidad no se pudo auditar (es parte del hallazgo BE-02).
4. **La copia gemela `~/Desktop/VinculaTerritorio-`** mencionada en `00_LEEME.md`: no existe en esta máquina; probablemente reside en el equipo macOS.
5. **`Mapa_documental_VinculaTerritorio.pdf` y los PDF de `99_Historico`**: no extraídos (binarios PDF); clasificados por nombre y catálogo del deck.

---

## Preguntas abiertas para el dueño del proyecto

1. ¿En qué máquina/repositorio vive hoy la copia canónica de `vinculaterritorio-repo` y cuándo se versiona en un remoto accesible? (BE-02 — condición para que los 🟡 del checklist sean verificables.)
2. ¿Sesionó el Gate G0 el 24-08? ¿Dónde queda el acta y qué se decidió sobre las tres decisiones del Steering (fecha, capacidad, roster de aprobadores)?
3. ¿Quién es el dueño de analítica/BI del producto (métricas, tableros, small-N)? ¿Se acepta que sea Product+Data compartido? (X-02)
4. ¿Se encarga el mapeo Ley 21.719 como parte de A4-OI-012, y a quién? ¿Antes de qué fecha, dado el 01-12-2026? (BE-03)
5. La opción "Compartible con Secretaría Técnica" de WF-05: ¿se retira del VS-01, o se adelanta la policy correspondiente? (X-01)
6. Este repositorio (`vinculaterritorio/requerimientos`, con el baseline congelado dentro): ¿migra a la Org `dv-cl` al cerrar A4, o se registra excepción en ANX-06? (X-05)
7. Las 4 prioridades mixtas P0/P1 (HZ-004): ¿cuándo se normalizan y quién firma si alguna baja a P1?
8. ¿Se autoriza la actualización viva de trazabilidad (sin CR) para conciliar ANX-02↔Backlog P0 y ANX-03↔decisiones B3/B4, según Reglas_Control de ANX-00? (BE-07/BE-08)
9. Para el estándar de accesibilidad (A4-OI-022): ¿se fija ya "WCAG 2.1 AA + matriz de browsers" o hay una restricción legal/cliente que impida decidirlo hoy?
10. ¿Cuál es la primera ola del backlog P1 (hoy 199 sin historia) y entran en ella VT-DAT-007, VT-INT-BI-001 y VT-M10-RF-001..005?

---

*Auditoría ejecutada el 27-08-2026 sobre el commit `157485f`. Verificaciones mecánicas reproducibles: conteo MRR (367 = 152 P0 + 207 P1 + 4 P2 + 4 P0/P1), cobertura P0 (156/156 vía VS-01 ∪ Backlog P0), manifiesto SHA-256 (13/13 OK, previo `tr -d '\r'`), IDs del prototipo contra ANX-01 (22/22 existentes), estado Cobertura_P0 (80 "TC0 pendiente" / 72 "con test vinculado" / 4 mixtos).*
