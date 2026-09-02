---
name: expertos-evaluacion-saas
description: Evalua el desarrollo de la plataforma SaaS con foco en autenticacion, carga de perfil, menu de superusuario y madurez operativa. Use when the user asks for an expert assessment, diagnostic, readiness review, hardening plan, or gap analysis for VT login, profile, menu options, RBAC, tenancy, UX consistency, and SaaS maturity.
disable-model-invocation: true
---

# Evaluacion Experta SaaS - VinculaTerritorio

Objetivo: entregar una evaluacion tecnica y de producto que detecte bloqueos reales, riesgos y plan de cierre para dejar la plataforma en estado SaaS maduro.

## Alcance minimo obligatorio

1. Inicio de sesion:
- Flujo OAuth2 PKCE y sesion por cookies HttpOnly.
- Manejo de estados: carga, error, reintento y expiracion.
- Revalidacion de permisos al cambiar contexto.

2. Carga de perfil:
- Datos minimos esperados despues de autenticar.
- Tolerancia a fallas parciales (perfil incompleto o servicios lentos).
- Contrato API/UI y mapeo de errores entendibles.

3. Menu y capacidades de superusuario:
- Visibilidad por rol sin exponer acciones no autorizadas.
- Verificacion server-side de cada accion sensible.
- Coherencia entre menu visible, permisos efectivos y auditoria.

4. Madurez SaaS:
- Multi-tenancy y RLS en consultas de dominio.
- Observabilidad minima (logs utiles sin PII, trazabilidad, metricas).
- Calidad de entrega (tests, evidencia, rollback y checklist operativo).

## Metodo de evaluacion (4 voces + contra)

Ejecuta la evaluacion con enfoque de concilio:

1. Backend/Data:
- Revisa autenticacion, autorizacion, sesiones, RLS y politicas.
- Detecta riesgos de seguridad, fuga de datos entre tenants y bypass de guardas.

2. Frontend/Producto:
- Revisa flujos de login, carga de perfil y menu segun rol.
- Verifica estados de UX (loading/error/empty), navegacion y continuidad de tareas.

3. UI/UX:
- Verifica accesibilidad, claridad de feedback y consistencia con tokens.
- Confirma que la interfaz no prometa permisos o datos no implementados.

4. BI/Analitica:
- Define metricas de salud del onboarding y uso de funcionalidades por rol.
- Revisa eventos para embudo de autenticacion y activacion de superusuario.

5. CONTRA obligatorio:
- Formula el mejor argumento tecnico contra cerrar el gate hoy.
- Si CONTRA no encuentra riesgos, exige evidencia ejecutable de todos los checks.

## Evidencia requerida

No aceptar declaraciones sin evidencia. Exigir:

1. Pruebas de flujo de login exitoso y fallido.
2. Prueba de carga de perfil con escenarios degradados.
3. Pruebas de menu por rol (incluido superusuario) y control server-side.
4. Evidencia de aislamiento tenant (RLS) en operaciones criticas.
5. Evidencia de accesibilidad teclado + contraste para pantallas tocadas.
6. Resumen de logs/eventos sin PII para trazabilidad de incidentes.

## Formato de salida obligatorio

Entregar en este orden:

1. Diagnostico ejecutivo (5-10 lineas):
- Estado actual.
- Principal bloqueo para produccion.
- Nivel de riesgo: alto/medio/bajo.

2. Hallazgos priorizados:
- Severidad: critica, alta, media, baja.
- Ubicacion: archivo, modulo o endpoint.
- Evidencia observada.
- Impacto de negocio.

3. Plan de cierre en olas:
- Ola 1 (bloqueantes): 24-72h.
- Ola 2 (estabilizacion): 1-2 semanas.
- Ola 3 (madurez): 1-2 sprints.

4. Checklist de gate:
- Cumple / No cumple por cada criterio.
- Decision propuesta: cerrar o no cerrar.

5. Acta CONTRA textual:
- Objecion principal.
- Condicion minima para levantar objecion.

## Reglas de rigor

1. Evidencia o silencio: no asumir implementaciones.
2. No confundir UI visible con permiso efectivo.
3. Si hay conflicto entre documentos, registrar conciliacion explicita.
4. No inventar datos de pruebas ni metricas.
5. Mantener WIP=1 cuando se ejecute plan de correccion.

## Uso recomendado

Activa esta skill cuando:
- El equipo no logra estabilizar login, perfil o menu por rol.
- Hay dudas sobre readiness SaaS para pasar de demo a operacion.
- Se requiere un diagnostico integral antes de abrir o cerrar un gate.
