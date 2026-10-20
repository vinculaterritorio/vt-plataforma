# Concilio 15-10-2026 (tarde) — decisiones pendientes

**Orden del dueño:** «cada decisión pendiente, resolver en concilio» (15-10). Mandato previo (L-234): el concilio decide también lo humano.
**Orden posterior del dueño, que manda sobre D1 y D2:** «No empujes, no despliegues, no migres producción y no preguntes si puedes». Lo que el concilio dice de D1 y D2 es la recomendación para cuando el dueño dé la orden; hoy no se ejecuta.
**No se reabren:** #355 → I-29 y #314 grupo 2 → I-30 (`CONCILIO_2026-10-15_ACTA_355_314.md`).

**Método (LEARN-067):**
- Etapa 1: opiniones independientes de `backend`, `frontend`, `bi`, `ui-ux` y `qa` en CONTRA, en sólo lectura.
- Etapa 2: revisión cruzada anónima. Las opiniones circularon como A…E, reordenadas y sin rol.
- Etapa 3: síntesis de quien preside (Claude, Opus 5.5), que no opina.

Brief y opiniones anonimizadas: en el scratchpad de la sesión, sin versionar.

**Orden de la etapa 2 (1.º = mejor):**

| Revisor | 1.º | 2.º | 3.º | 4.º | 5.º |
|---|---|---|---|---|---|
| backend | A | D | E | B | C |
| qa | E | D | B | A | C |
| bi | A | D | B | E | C |
| ui-ux | A | E | B | C | D |
| frontend | D | A | E | B | C |

A quedó primera en tres de cinco. C quedó última en cuatro de cinco.

## Resoluciones

| # | Resolución | Votos (etapa 2) |
|---|---|---|
| **D1** Empujar `main` | **Se recomienda empujar** con dos condiciones: un fetch con token justo antes, que dé 0 commits detrás (si no, se mezcla y se vuelve a pasar la puerta), y `pnpm vigilar` después. El rojo «API ≠ main» es esperado. **No se ejecuta: el dueño ordenó no empujar.** | 5/5 |
| **D2** Retenidas 0099–0111 y API | **Por tramos**, cada uno con orden del dueño:<br>• **T0**: todos los pasos 0 (D3–D10), en sólo lectura.<br>• **T1**: 0099–0101 con el API de #352/#353/#368.<br>• **T2**: 0102–0106, en ventana sin tráfico, con el API que traduce `VT_NEED_ALREADY_CONVERTED`; antes de la 0103, P-03 escribe que M-06 mide la primera conversión.<br>• **T3**: 0107–0109.<br>• **0110** tras ratificar I-28; **0111** tras ratificar I-30.<br>Todos los tramos se ensayan sobre una copia fiel con el API de HEAD encima, y el API de cada tramo traduce sus errores nuevos (nunca un 500). Si el ensayo muestra que el API de `main` necesita la 0102 o posteriores, T1 y T2 no se separan. Una fila que aborta (I-25) se nombra y queda como exclusión declarada de la métrica afectada. **No se ejecuta: orden del dueño.** | 5/5 (cuatro cambiaron hacia la composición de A) |
| **D3** #384 | **Opción B ahora.** La lista corta, la invitación, la bitácora y «Mi trabajo» dicen con texto que quien propone es también la oferente; la bitácora lleva además un código de lista blanca en `audit_event.detail`. **La opción C es condición previa obligatoria** antes de designar operadora a una organización con capacidades. Pasa a **C de inmediato** si una medición en sólo lectura encuentra capacidades en la organización operadora de producción. No contradice el «sin regla por ahora» del 13-10: B no prohíbe nada. Construcción: queda fuera del ciclo actual por orden del dueño. | 5/5 |
| **D4** #314 grupo 2 | **El 403 se mantiene.** Quién postula queda **en manos del dueño**: depende de si existe el actor «estudiante» y con qué base legal (P-04, NNA). Si se elige la vía del esquema (`gestor_institucional` a nombre de la estudiante, `0019:15-29`), antes tienen que estar la finalidad escrita en `data/privacidad.md` y la 0111 en producción. **Desde ya:** ninguna pantalla ofrece «Postular» mientras la ruta responda 403, y el estado vacío dice que postular no está habilitado. | 5/5 |
| **D4** #314 grupos 3 y 4 | • **Lecciones:** pantalla en `/knowledge`, detrás de la 0105.<br>• **Firma de indicador:** pantalla mínima en `/admin`, porque P-03 manda firmar desde el producto. Antes, `firmarDefinicion` tiene que exigir los seis campos (hoy sólo exige numerador y ventana, `indicator.service.ts:406-414`, comprobado por tres revisores); esa regla es `PROPUESTA` hasta que firme el dueño.<br>• **Taxonomía y edición de instrumento:** operación de administración sin pantalla **sólo** con la guarda `platform.admin` probada por HTTP; si no, pantalla mínima en `/admin`. Nunca en el menú general. | lecciones 5/5 · firma 5/5 · taxonomía e instrumento 4/5 |
| **D5** #348 | **Acotar.** Los puntos 1 a 3 (el set al día con su denominador, cinco roles en local, aislamiento) se construyen ya. El punto 4 espera la credencial del dueño. **No se crean cuentas de prueba en producción** desde la administración: sería un acto de producción, chocaría con «cero dato sintético» (contaría en `/network`, en M-14 y en los agregados con k = 5) y no acredita el OIDC real. El concilio especifica la cuenta: una organización de prueba aislada, excluida de las métricas y sin datos reales. | 5/5 |
| **D6** Interinas | Ver la tabla de abajo. **Ratificar no autoriza ninguna migración retenida.** | — |

### D6 — interinas

| Resolución | Interinas | Votos |
|---|---|---|
| **Ratificadas por el concilio** (el dueño puede revertirlas) | I-1, I-2, I-3, I-7, I-8, I-9, I-10, I-12; I-13 a I-16 en la forma del concilio del 09-10; I-17, I-18; I-20, I-21, I-22, I-24, I-25, I-26, I-27 | 5/5 |
| **Ratificada con condición** | I-11: k = 5 y grano región; ninguna comparación entre organizaciones fuera de `small-n.ts` | 5/5 |
| **Ratificada en su regla** | I-4: la regla vale para las altas nuevas; las 4 membresías que hoy no encajan siguen siendo decisión del dueño (D-6) | 3–2 (`backend` y `frontend` la dejaban interina) |
| **Siguen interinas** | I-23, hasta que P-03 escriba que M-06 mide la primera conversión | 5/5 |
| | I-28: salió por desempate, y ratificarla sería la única llave de la 0110 | 4–1 (`ui-ux` la ratificaba) |
| | I-29: 0 filas en producción hasta que haya un gobierno regional real | 5/5 |
| | I-30: depende de D4 | 5/5 |
| **Nota** | I-19 ya estaba ratificada (cierre de #357). Con D3, la pantalla dice cuándo quien invita y quien es invitada son la misma organización | — |

## CONTRA textual (etapa 2, `qa`)

> «Agrupar 0102–0109 en una sola ventana amplía el tiempo con ACCESS EXCLUSIVE y lo que se pierde si algo aborta.»
> «"Sin pantalla" sólo sería admisible con una guarda platform.admin probada por HTTP, y nadie la ha medido.»
> «I-28 […] ratificarla sería la única llave de la 0110. Es justo el riesgo […] ("ratificar ≠ autorizar").»

## Para el dueño

- **Orden de empuje (D1) y orden por tramos (D2):** quedan preparadas.
- **Quién postula (D4, grupo 2):** decisión del dueño. Pregunta nueva: ¿existe el actor «estudiante», y con qué base legal? (P-04).
- **Cuenta de prueba (#348, punto 4):** la tiene que dar el dueño.
- **Aviso:** la aceptación del riesgo de `braces` (#319) vence el **19-10-2026**. Ese día el paso de la auditoría se pone rojo solo.
- **Hallazgo para construcción:** `firmarDefinicion` permite firmar una definición sin denominador, exclusiones, frescura ni fuente (`apps/api/src/modules/indicators/indicator.service.ts:406-414`).
