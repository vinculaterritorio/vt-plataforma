# ADR-063 — Embeddings, indice vectorial y chunking

**Estado:** Propuesto con valores pendientes (firma: AI Architect + Data — A4-OI-006/007/008; hallazgo BE-05) · **Fecha:** 2026-08-27

## Lo decidido por el baseline (no se re-decide)
pgvector sobre Cloud SQL como unico vector store V1.0 (ADR-014, B2 §29); indice derivado y reconstruible (B2 §30); metadata obligatoria por embedding: provider, model, version, fecha, source, chunk strategy (B2 §54); chunks con tenant/visibility/sensitivity/embedding_version (B3 §87); filtrado pre y post retrieval (B4 §113-114).

## Lo que falta decidir (VACIO — no se inventa)
- `[VACIO: modelo de embeddings y dimension | AI Architect, con golden set A4-OI-008 | BE-05]`
- `[VACIO: tipo de indice pgvector (HNSW vs IVFFlat) y parametros | Data + AI | BE-05]`
- `[VACIO: estrategia de chunking inicial (tamano/overlap/por-campo) | AI Architect | BE-05]`

## Restriccion de calendario
VS-01 usa provider mock (VT-ES-0021): estas decisiones NO bloquean VS-01, pero SI el cierre de VS-01 segun la auditoria (accion minima BE-05) porque VS-02 (matching semantico M02/M04) las consume. Fecha limite: antes del gate de cierre VS-01.

## Verificacion
Test de reindexacion controlada (cambiar version de embedding y reconstruir sin tocar objetos fuente — B2 §54).
