# ADR-054 — Memoria de IA desactivada por defecto

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** AI Solution Architect · Privacy · Security Architect
- **Origen:** Architecture Baseline V1.0 §54 y §74 (ADR 054)
- **Requisitos:** VT-AI-MEM-001 (P0) · VT-AI-PRIV-001 · VT-PRIV-001

## Contexto

Una memoria persistente entre conversaciones mejora la asistencia, pero en una plataforma multiinstitucional es un canal de fuga difícil de auditar: lo aprendido con una organización puede reaparecer al asistir a otra, sin que ninguna consulta lo delate.

## Decisión

La memoria de IA está **desactivada por defecto**. Cada invocación parte del contexto mínimo de esa petición.

Si en el futuro se habilita, deberá cumplir sin excepción: aislamiento por usuario, proyecto, institución y ecosistema autorizado (VT-AI-MEM-001); activación explícita y auditable; y posibilidad de inspección y borrado por la organización propietaria.

Los datos sensibles no se envían a proveedores externos sin evaluación de sensibilidad previa (VT-SEC-AI-004).

## Consecuencias

**Positivas.** Elimina de raíz una vía de fuga cruzada difícil de detectar. Simplifica el cumplimiento de privacidad y la respuesta ante incidentes.

**Negativas.** La asistencia no acumula aprendizaje entre sesiones y el contexto se reconstruye cada vez, con algún coste de tokens. Es una pérdida de comodidad, no de capacidad: la información pertinente se recupera vía Retrieval Gateway con las autorizaciones vigentes.

## Verificación

`VT-TST-AI-MEM-001`: dos sesiones de organizaciones distintas sobre el mismo agente no comparten contexto. Chequeo en CI de que la configuración de memoria está en `false` en todos los ambientes salvo activación explícita y registrada.
