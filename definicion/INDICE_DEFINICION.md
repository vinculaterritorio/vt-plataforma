# Índice de `definicion/` — base documental congelada

Clasificación heredada de la Fase 0 de `AUDITORIA_MULTIROL_2026-08-27.md`. Este índice es el **único archivo nuevo** dentro de `definicion/` (declarado en LEDGER L-007); todo lo demás se movió intacto desde la raíz (commit F0.1), nombres exactos preservados.

**Estados:** `congelado` = baseline con hash/sign-off, no se toca · `vigente` = documento operativo activo · `superado` = contradicho por decisión posterior (se concilia, no se edita) · `histórico` = archivo, no fuente · `residuo` = no versionado.

**Roles:** UI = UX/Frontend · BI = Datos/Analítica · BE = Backend/Modelos · — = gobernanza/estrategia.

| Ruta | Tipo | Tema | Rol | Estado |
|---|---|---|---|---|
| `README.md` (ex `00_LEEME.md`, renombrado upstream en `32080c8`) | índice | mapa de la carpeta, reglas, pendientes | — | vigente (rutas pre-F0 superadas) |
| `DESHACER_reorganizacion.sh` | script | revierte reorganización macOS (`/Users/mikha`) | — | histórico |
| `01_Estrategia/Estrategia_VinculaTerritorio_Version_Definitiva_Consolidada_1_0 10-8-26.docx` | spec estratégica | modelo de negocio, actores, indicadores §11.24-28 | — | congelado |
| `01_Estrategia/Universidades_Territorio_e_Impacto_2_0_Revision_Institucional 5-8-26.docx` | antecedente | marco institucional CorÑuble | — | congelado |
| `02_Baseline_Controlado/Consolidación Definitiva … DMR V1.0 Baseline.docx` | spec rectora | DMR: 13 módulos, 367 requisitos | UI/BI/BE | congelado |
| `02_Baseline_Controlado/A2 — Master Requirements Register … Cierre de Consolidación.docx` | spec | cierre de consolidación MRR | BE | congelado |
| `02_Baseline_Controlado/A5 Baseline Sign-Off Package.docx` | acta | sign-off del baseline | — | congelado |
| `02_Baseline_Controlado/~$ — Master Requirements Register ….docx` | residuo | lock de Word (des-versionado en F0.2, BE-10) | — | residuo |
| `02_Baseline_Controlado/Arquitectura/Architecture Baseline V1.0 — VinculaTerritorio.docx` | arquitectura | consolidación B1–B4, 60 ADR | BE | congelado |
| `02_Baseline_Controlado/Arquitectura/B1 — MARCO Y DECISIONES FUNDACIONALES….docx` | arquitectura | principios fundacionales | BE | congelado |
| `02_Baseline_Controlado/Arquitectura/B2 — Selección del Stack Tecnológico….docx` | arquitectura | GCP, Next/NestJS, PostgreSQL 18, pgvector, Auth0 | BE | congelado |
| `02_Baseline_Controlado/Arquitectura/B3 — Arquitectura Técnica Detallada.docx` | arquitectura | módulos, contratos API, outbox, RAG, C4 | BE | congelado |
| `02_Baseline_Controlado/Arquitectura/B4 — Arquitectura Detallada de Datos, IAM, Seguridad….docx` | arquitectura | datos, IAM, seguridad, privacidad, IA, DR | BE | congelado |
| `02_Baseline_Controlado/Anexos/VinculaTerritorio_DMR_V1_0_Baseline_Annexes.zip` | paquete | ZIP original de distribución (DA-04) | — | congelado |
| `02_…/Anexos/…/ANX-00_…Indice_Maestro_Control_Documental….xlsx` | registro | índice y reglas de control | — | congelado |
| `02_…/Anexos/…/ANX-01_…MRR….xlsx` | requisitos | 367 requisitos (152 P0 · 207 P1 · 4 P2 · 4 P0/P1) | UI/BI/BE | congelado |
| `02_…/Anexos/…/ANX-02_…RTM….xlsx` | trazabilidad | RTM + Cobertura_P0 (165 filas; 80 "TC0 pendiente" → conciliación C-01) | UI/BI/BE | congelado |
| `02_…/Anexos/…/ANX-03_…Decision_Log….xlsx` | registro | 171 decisiones (sin las 59 TECH/SECARCH → C-02) | BE | congelado |
| `02_…/Anexos/…/ANX-04_…Risk_Register….xlsx` | registro | 50 riesgos | — | congelado |
| `02_…/Anexos/…/ANX-05_…Open_Issues….xlsx` | registro | 22 open issues A4-OI-001..022 | — | congelado |
| `02_…/Anexos/…/ANX-06_…Exceptions….xlsx` | registro | 0 excepciones, 0 CR | — | congelado |
| `02_…/Anexos/…/ANX-07_…Matriz_P0_P3….xlsx` | registro | prioridades + criticidad TC0/TC1 | BE | congelado |
| `02_…/Anexos/…/ANX-08_…Catalogo_Modulos….xlsx` | catálogo | M01–M13, entidades clave | BE/BI | congelado |
| `02_…/Anexos/…/ANX-09_…Catalogo_Agentes_IA….xlsx` | catálogo | 11 agentes IA, HITL, guardrails | BE | congelado |
| `02_…/Anexos/…/ANX-10_…Catalogo_Integraciones….xlsx` | catálogo | integraciones INT-A/B/C | BE | congelado |
| `02_…/Anexos/…/ANX-11_…Security_Quality_Gates….xlsx` | registro | quality/security/AI gates, release blockers | BE | congelado |
| `02_…/Anexos/…/ANX-12_…Scope_Freeze_Certificate….docx` | acta | certificado de freeze | — | congelado |
| `02_…/Anexos/…/README_Baseline_Package.txt` | doc | instrucciones del paquete | — | congelado |
| `02_…/Anexos/…/validation_report.csv` | registro | validación (columna Bytes inexacta — HZ-006) | — | congelado |
| `02_…/Anexos/…/VinculaTerritorio_Baseline_SHA256_Manifest.txt` | manifiesto | hashes de los 13 anexos — verificado 13/13 pre y post F0.1; protegido con `.gitattributes -text` | — | congelado |
| `03_Ejecucion/PAQUETE COORDINADO DE ARRANQUE.docx` | spec ejecución | VS-01, WF-01..10, épicas/stories, WP01–18, gates | UI/BI/BE | vigente |
| `03_Ejecucion/Inicio paralelo C1 + D1 + E1 (Ejecusión).docx` | spec ejecución | marco de los tres carriles | UI/BI/BE | vigente |
| `03_Ejecucion/La idea central desde ahora trabajamos por vertical slices.docx` | doc operativo | método por vertical slices | — | vigente |
| `03_Ejecucion/C1_Diseno/C1_Brief_WF01-WF10.md` | spec diseño | brief de materialización (trazabilidad divergente — UI-07) | UI | vigente |
| `03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html` | prototipo | 10 pantallas navegables, design system CSS/JS | UI | vigente |
| `03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/README.md` | doc | cobertura y trazabilidad del prototipo (autodeclaración inexacta — UI-02) | UI | vigente |
| `03_Ejecucion/D1_Backlog/D1_Backlog_VS-01.csv` | backlog | 51 elementos VS-01 (10 US, 26 ES, 15 TST) | BE/UI | vigente |
| `03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv` | backlog | 205 elementos para 136 P0 | BE | vigente |
| `03_Ejecucion/D1_Backlog/D1_Backlog_P0_Cobertura.csv` | trazabilidad | matriz requisito→elementos (136 filas) | BE | vigente |
| `03_Ejecucion/D1_Backlog/D1_Backlog_P0_README.md` | doc | convenciones del backlog P0 (cifra "207 P1" → C-03) | BE | vigente |
| `03_Ejecucion/D1_Backlog/D1_carga_github_issues.py` | código | carga a GitHub Issues | BE | vigente |
| `03_Ejecucion/E1_Fundacion/E1_Sprint0_Plan_Convenciones.md` | spec técnica | WP01–18, monorepo, convenciones de código y commits | BE | vigente |
| `03_Ejecucion/Gobernanza/GOBERNANZA_GO-TO-CODE_Checklist.md` | tablero | 36 condiciones A/B/C/D con evidencia | — | vigente |
| `03_Ejecucion/Gobernanza/GOBERNANZA_Registro_Dia0.md` | registro | HZ-001..006, DA-01..09 | — | vigente |
| `03_Ejecucion/Gobernanza/GOBERNANZA_A4_GitHub_Org_Requisitos_y_Verificacion.md` | registro | requisitos G1–G8 de la Org GitHub | — | vigente |
| `03_Ejecucion/Gobernanza/GOBERNANZA_A8_Terceros_Requisitos_y_Registro.md` | registro | IP/NDA terceros, L-01..L-06 (única mención Ley 21.719 — BE-03) | — | vigente |
| `03_Ejecucion/Gobernanza/00_Informe_Alineacion_Inicial_y_Plan_Arranque.docx` | doc | plan de arranque | — | vigente |
| `03_Ejecucion/Gobernanza/01_Bitacora_Consolidada_Sesion_Arranque.docx` | bitácora | relato del arranque (39 condiciones — HZ-007 → C-05) | — | vigente |
| `04_Planificacion/VinculaTerritorio_Evaluacion_Planificacion_V1.0.docx` | evaluación | dictamen del Master Plan; 7 hallazgos; piso 103 días | — | vigente |
| `04_Planificacion/VT_Gate_G0/VinculaTerritorio_Actualizacion…G0_V1.1…22-08-2026.docx` | paquete gate | avance 4,9%, decisiones para Steering | — | vigente |
| `04_Planificacion/VT_Gate_G0/VinculaTerritorio_Master_Execution_Control_V1.1_22-08-2026.xlsx` | plan | libro de control corregido (107/108 tareas) | — | vigente |
| `05_Presentaciones/Mapa_documental_VinculaTerritorio.pdf` | diagrama | mapa documental | — | vigente |
| `05_Presentaciones/VinculaTerritorio_Presentacion_Ejecutiva….pptx` | presentación | deck vigente (slide 2 "Figma" superada por DA-07 → C-06) | — | vigente |
| `99_Historico/ARCHIVO_Presentacion_Ejecutiva_V1_0_superada_2026-08-17.pptx` | histórico | deck archivado (DA-06) | — | histórico |
| `99_Historico/BORRADOR ARQUITECTURA TECNOLÓGICA DE VINCULATERRITORIO V1.0 14-8-26.docx` | histórico | borrador de arquitectura | — | histórico |
| `99_Historico/BORRADOR PLATAFORMA VTTECH.docx` | histórico | borrador inicial | — | histórico |
| `99_Historico/Conversacion_ChatGPT_Plataforma_VTTECH.docx` | histórico | conversación exploratoria | — | histórico |
| `99_Historico/Proyectos IA - Plataforma VTTECH.pdf` | histórico | material previo | — | histórico |
| `99_Historico/VinculaTerritorio_MRR_RTM_Registros_A4_V1_0.xlsx` | histórico | MRR/RTM A4 superado por baseline | — | histórico |
| `99_Historico/VinculaTerritorio_MRR_RTM_V1_0_A3.xlsx` | histórico | MRR/RTM A3 superado | — | histórico |
| `99_Historico/VinculaTerritorio_MRR_V1_0_A2.xlsx` | histórico | MRR A2 superado | — | histórico |
| `99_Historico/Vinculaterritorio V1.0.pdf` | histórico | documento previo | — | histórico |
| `99_Historico/prompt.docx` | histórico | prompt de trabajo previo | — | histórico |

**Huérfanos/contradicciones ya actados:** ver `AUDITORIA_MULTIROL_2026-08-27.md` §Fase 0 y `gobernanza/CONCILIACIONES.md`.
