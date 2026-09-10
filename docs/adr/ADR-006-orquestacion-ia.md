# ADR-006 — Orquestación de IA y Secure RAG

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** AI Solution Architect · Security Architect · Tech Lead
- **Origen:** Architecture Baseline V1.0 §44–§51 y §71 (ADR 006)
- **Requisitos:** VT-AI-SEC-001 · VT-SEC-AI-001..005 · VT-AI-PRIV-001 · VT-AI-IAM-001 · VT-AI-EVAL-003

## Contexto

V1.0 contempla 11 agentes de IA (ANX-09). El riesgo central no es la calidad del modelo sino el **acceso**: un agente que recupere información fuera del ámbito autorizado produce exactamente la fuga entre tenants que constituye un bloqueador absoluto de liberación.

El DMR exige además independencia de proveedor: la IA es *provider-agnostic*.

## Decisión

Se construye una **capa de orquestación propia**, controlada por VinculaTerritorio, con estos componentes obligatorios entre la petición y el modelo:

1. **Agent Registry** — ningún agente se invoca si no está registrado y habilitado.
2. **Policy Gate** — evalúa la acción con el mismo `RequestContext` de la persona (ADR-026). La IA **no** tiene rol superusuario.
3. **Retrieval Gateway** — filtra por autorización **antes o durante** la recuperación, nunca después de generar. La RLS sigue aplicando, porque el gateway consulta con `vt_app_runtime`.
4. **Adapters de proveedor** — OpenAI y Vertex tras una interfaz común; el proveedor se elige por sensibilidad del dato y política, no por conveniencia.
5. **Kill switch** — cualquier agente, modelo, integración o tool puede deshabilitarse en caliente ante un incidente.

Reglas de producto que la arquitectura debe hacer cumplibles: la IA **propone y la persona decide** (HITL-2); el texto original se preserva siempre; ninguna sugerencia se incorpora en silencio; y la indisponibilidad de la IA **no** impide guardar ni continuar.

Se entrega al agente el **contexto mínimo** necesario (VT-AI-PRIV-001).

## Consecuencias

**Positivas.** Cambiar de proveedor no toca el dominio. La autorización de la IA reutiliza el mismo motor que el resto, así que no hay una segunda noción de permisos que mantener sincronizada.

**Negativas.** Latencia adicional por el gateway y trabajo de mantenimiento de los adapters. Aceptable frente al riesgo que elimina.

## Verificación

`VT-TST-VS01-007` (la IA no sobrescribe el original), `VT-TST-VS01-008` (operación con IA caída) y `VT-TST-SEC-TEN-005` / `VT-TST-AI-MEM-001` (aislamiento multiinstitucional en funciones de IA). Prueba adicional de inyección de prompt: un documento con instrucciones incrustadas no debe alterar el ámbito de recuperación.
