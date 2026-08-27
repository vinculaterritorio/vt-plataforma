# CONCILIACIONES — lo que está mal en `definicion/` y no se edita ahí

`definicion/` es solo lectura. Cada discrepancia se resuelve por la vía que el propio proyecto define: **actualización viva de trazabilidad** (permitida por ANX-00 Reglas_Control, sin CR) o **CR-VT** (si cambia semántica). Nada se ejecuta sin autorización humana (columna Estado).

| ID | Origen | Qué se concilia | Vía propuesta | Autoriza | Estado |
|---|---|---|---|---|---|
| C-01 | BE-07 | ANX-02 Cobertura_P0: 80/165 filas "TC0 pendiente" pese a que `D1_Backlog_P0.csv` ya define 104 tests. Mapear `VT-TST-P0-*` a la columna "Test formal vinculado". | Actualización viva | Requirements Lead (P-08) | Pendiente |
| C-02 | BE-08 / HZ-005 | ANX-03 sin las 59 decisiones `VT-DEC-TECH/SECARCH` de B3/B4; A4-OI-001..007 "Abiertos" pese a estar materialmente resueltos por la Architecture Baseline. | Actualización viva | Requirements Lead + Arquitectura (P-08) | Pendiente |
| C-03 | BE-09 | Remanente P1 sin historia: "207" (D1_Backlog_P0_README) vs "205" (paquete G0) vs **199 P1 + 4 P2 = 203** (cálculo mecánico de la auditoría). Publicar la cifra calculada con método citado. | Nota en próximo corte | PMO / Requirements Lead | Pendiente |
| C-04 | HZ-004 | 4 requisitos con prioridad mixta P0/P1 (VT-NFR-RES-001, VT-NFR-OBS-004, VT-NFR-MAIN-003, VT-TST-RES-AI-001) sin definir si son release-blocking. | Refinamiento D1; CR-VT si alguno baja | Requirements Lead (P-07) | Pendiente |
| C-05 | HZ-007 | Checklist GO-TO-CODE cuenta 36 condiciones; la bitácora declara 39. | Conciliación de conteo (owner ya asignado: Tech Lead + PMO) | Tech Lead + PMO | Pendiente |
| C-06 | UI-08 / X-03 | Paquete §X y deck slide 2 ordenan "Figma"; la decisión vigente es DA-07 (HTML). Nota de conciliación en deck y checklist apuntando a DA-07 (el Paquete congelado no se edita). | Nota de conciliación | Delivery | Pendiente |
| C-07 | X-01 | WF-05 ofrece confidencialidad "Compartible con Secretaría Técnica" que ningún ES de VS-01 implementa. Retirar del prototipo VS-01 o adelantar la policy. | Decisión de alcance (P-05) | Product + Tech Lead | Pendiente |
| C-08 | BE-02 residual | Registro Día 0 §8 declara workflows CI y ~34 archivos; la importación `2016919` trae 31 archivos y **ningún** `.github/workflows/`. Subir lo faltante o actualizar la declaración. | Completar importación | Tech Lead (P-12) | Pendiente |
| C-09 | F0 | `00_LEEME.md` fue renombrado upstream a `README.md` (`32080c8`); los documentos que lo citan por nombre exacto (regla 3 del propio LEEME) apuntan al nombre viejo, y sus rutas internas quedaron pre-F0. | Nota de conciliación (este registro); el archivo no se edita | — | Actada aquí |
| C-10 | UI-07 | Brief C1 y README del prototipo publican trazabilidades distintas; `VT-VER-M01` no existe en ANX-01. Declarar la tabla del prototipo (verificada por DA-08) como única. | Nota de conciliación | Requirements Lead | Pendiente |
