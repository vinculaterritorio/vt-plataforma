# Tarjeta D1 — Conexión institucional M07 (multicanal + súper admin)

**Actualizada:** 2026-12-16 · orden del dueño: acomodar alumno/convenio/empresa y **todo configurable** desde el panel de súper administrador.

**Firma vigente (defaults):** canales **B y C encendidos**; **A apagado** hasta habilitarlo en admin; distinción **con convenio / sin convenio** como marco de prácticas. No es “elige una sola letra”: A/B/C **coexisten** bajo flags.

## Canales (flags independientes)

| Flag | Quién actúa | Default | Notas |
|---|---|---|---|
| `allow_university_apply` (**B**) | Universidad postula con `enrollmentId` + consentimiento | **ON** | Ya en tip prod (`PostulacionCerrada` + Oleada B) |
| `allow_company_register` (**C**) | Empresa registra alumno ya tomado → assignment/informe | **ON** (construir) | Alta fuera de marketplace |
| `allow_student_apply` (**A**) | Alumno solicita a empresa con o sin convenio | **OFF** | Requiere acceso estudiante + RLS; no romper privacidad Ñuble |
| `open_market_without_framework` | Empresas **sin** convenio visibles en mercado abierto | **ON** (propuesto) | Empresa registrada, abierta, sin cobro |
| `require_framework_for_directed_slots` | Cupos “regulares” / dirigidos exigen marco univ↔empresa | **ON** (propuesto) | Universidad asigna destacados bajo convenio |
| D7 cierre | Solo publicador (API+UI) | UI ON; API pendiente | Issue 2+ |

## Marco convenio vs abierta

| Tipo de empresa | Comportamiento |
|---|---|
| **Con marco** (`internship_framework` o convenio tipo prácticas) | Cupos dirigidos; universidad puede asignar; alumno (si A ON) y univ (B) pueden apuntar a esas oportunidades |
| **Sin marco** (solo registrada / abierta) | Visible si `open_market_without_framework`; no exige pago; recibe solicitudes según flags A/B |

## Panel súper admin

Pantalla `/admin/practicas` (solo `platform_admin`): edita los flags anteriores. La API **lee flags en cada `apply`/alta/informe** (no solo la UI). Reversa = apagar flag.

## Fuera de esta tarjeta (issues)

1. Políticas M07 (tabla + API + `/admin/practicas`)
2. Marco convenio univ↔empresa
3. Modo C — empresa registra elegido
4. Modo A — alumno solicita (flag OFF hasta activar)

## Historial

- 16-12 mañana: recomendación monomodo B; A fuera de fase (pilar).
- 16-12 tarde: dueño amplía visión → **multicanal + admin**; A vuelve como flag OFF.
