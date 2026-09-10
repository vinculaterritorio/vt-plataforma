# ADR-027 — Autorización: Policy Engine con RBAC y ABAC

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Tech Lead · IAM Architect · Security Architect
- **Origen:** Architecture Baseline V1.0 §26 y §73 (ADR 027)
- **Requisitos:** VT-SEC-API-001 · VT-IAM-RF-011 · VT-SEC-TEN-003 · VT-AI-IAM-001

## Contexto

Los permisos dependen del rol **y** de atributos del objeto: organización propietaria, visibilidad, ecosistema, estado del ciclo de vida y existencia de una colaboración autorizada. Sólo con roles no se puede expresar «un gestor puede ver este desafío porque su organización fue invitada a colaborar en él».

El DMR separa además autenticación de autorización: que un proveedor externo autentique **no** determina lo que la persona puede hacer (VT-INT-IAM-001).

## Alternativas consideradas

| Alternativa | A favor | En contra | Descartada porque |
|---|---|---|---|
| Sólo RBAC | Simple de razonar | No expresa reglas dependientes del objeto | Insuficiente para colaboración y visibilidad |
| Motor externo de políticas (p. ej. OPA) | Políticas declarativas y auditables | Un componente más que operar y una latencia adicional; requiere ADR de infraestructura propio | No se justifica en V1.0; puede incorporarse después sin romper la interfaz |
| **Policy Engine propio, RBAC + ABAC, en proceso** | Sin salto de red; políticas versionadas con el código y probadas en la misma suite | Requiere disciplina para que no se disperse la lógica | **Elegida** |

## Decisión

Toda acción del dominio se autoriza mediante una llamada explícita a `policy.assert(ctx, accion, recurso)`. La decisión combina el **rol** de la membresía activa con los **atributos** del recurso.

Reglas invariables:

1. **Denegar por defecto.** Una acción sin política declarada se deniega.
2. La autorización se evalúa en el **servidor**, nunca en el cliente; ocultar un botón no es un control.
3. Las **tools de IA** verifican autorización por sí mismas, con independencia de lo que proponga el modelo (VT-SEC-AI-003). La IA opera bajo el contexto de la persona y **no** dispone de rol superusuario (VT-AI-SEC-001).
4. La colaboración concede acceso **al objeto**, no al tenant.

## Consecuencias

**Positivas.** Un punto único donde auditar cada decisión de acceso. Las políticas se prueban como código.

**Negativas.** Riesgo de que la lógica se filtre hacia los servicios. Se mitiga prohibiendo en revisión cualquier condición de permiso fuera del motor.

## Verificación

Pruebas unitarias por política, más `VT-TST-VS01-013` y `014` (denegación por defecto). En CI se comprueba que ningún handler de la API accede al repositorio sin una aserción de política previa.
