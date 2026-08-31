# Conectar Gemini a la asistencia de IA

La pantalla de necesidades tiene un panel que propone una estructuración del texto
(S-006). Hasta ahora devolvía un texto fijo. Esta guía conecta un modelo de verdad.

---

## Antes de nada: el nivel gratuito se paga con los datos

La API de Gemini tiene dos superficies con **términos de datos distintos**, y esto no
es letra pequeña:

| | Nivel gratuito (Google AI Studio) | Nivel de pago / Vertex AI |
|---|---|---|
| Coste | 0 | Por token |
| Qué hace Google con lo que envías | **Lo usa para mejorar sus productos** | **No lo usa** |
| Apto para necesidades reales de una institución | **No** | Sí |

Lo dice la propia documentación de precios de Google. Para VinculaTerritorio importa
más de lo normal: una «necesidad» describe un problema real de un territorio y puede
traer volúmenes, nombres de programas, actores locales o datos económicos que la
institución no ha publicado. Enviarlos a un servicio que puede usarlos para entrenar
contradice `data/privacidad.md` y VT-AI-PRIV-001, y **una vez enviados no se deshace**.

Por eso el adaptador **se niega a arrancar** en nivel gratuito salvo que alguien lo
declare a propósito con `GEMINI_ACEPTO_USO_DE_DATOS=true`.

**Regla práctica:** gratuito para desarrollo con los datos sembrados, que son
sintéticos. Para cualquier cosa real, nivel de pago o **Vertex AI**, que además es el
adaptador que ADR-006 ya contempla.

---

## Paso a paso

### 1. Obtener la clave

1. Entra a <https://aistudio.google.com/apikey> con tu cuenta de Google.
2. **Create API key**. Si te pide proyecto, usa el mismo de la configuración de acceso
   (`vinculaterritorio-auth`) o crea otro; da igual para esto.
3. Copia la clave. Empieza por `AIza…` y es un secreto: no se commitea, no lleva
   prefijo `NEXT_PUBLIC_`, no viaja al navegador.

### 2. Configurar

En `apps/api/.env`:

```bash
AI_PROVIDER=gemini
GEMINI_API_KEY=AIza…
GEMINI_MODEL=gemini-2.5-flash-lite
GEMINI_TIER=free
GEMINI_ACEPTO_USO_DE_DATOS=true    # sólo con datos sintéticos
```

Reinicia la API. Si algo falta, la asistencia queda **deshabilitada** y lo dice en el
log; la API arranca igual y guardar sigue funcionando.

Para el nivel de pago, activa la facturación en AI Studio y pon `GEMINI_TIER=paid`;
entonces `GEMINI_ACEPTO_USO_DE_DATOS` deja de hacer falta.

### 3. Comprobar

```bash
# Con una sesión abierta y una necesidad creada:
curl -s -b /tmp/ck.txt -X POST \
  "http://localhost:3000/api/v1/needs/<ID>/actions/structure-with-ai" | head -c 400
```

Debe devolver `suggestions` con textos que hablen de **tu** necesidad, no de
frambuesas del secano interior — ese es el mock.

El evento queda en la auditoría con `performed_by_ai=true` y el linaje del modelo:

```sql
SELECT event_type, performed_by_ai, detail
  FROM audit_event WHERE event_type LIKE 'Ai%';
-- AiAssistanceRequested | t | {"subjectId":"…","provider":"gemini","model":"…"}
```

### 4. Apagarlo

```bash
AI_KILL_SWITCH=true
```

Corta la asistencia sin desplegar (ADR-006 §5). También sirve `AI_PROVIDER=mock`.

---

## Qué hace y qué no hace esta integración

**Hace:**

- Habla con el modelo detrás de la interfaz `AsistenteDeEstructuracion` (ADR-006 §4):
  cambiar a Vertex o a otro proveedor no toca el dominio.
- Envía **contexto mínimo** (VT-AI-PRIV-001): título, descripción y territorio de esa
  necesidad. Ni identidad, ni organización, ni correo. Hay una prueba que lo comprueba
  sobre el cuerpo real de la petición.
- Lee la necesidad **antes** de llamar al modelo, de modo que RLS ya decidió si
  existe: nunca se pide asistencia sobre algo de otra organización.
- Pide salida estructurada con esquema, y **numera las sugerencias por su cuenta**: el
  identificador con el que la persona aplica o descarta no puede venir del modelo.
- Convierte cualquier fallo —HTTP, red, JSON inválido, cero sugerencias— en
  indisponibilidad, sin propagar el detalle del proveedor a la pantalla.
- Deja constancia también cuando **no** se pudo: `AiAssistanceUnavailable`. El
  historial no miente por omisión.

**No hace:**

- **No recupera nada.** No hay RAG. El Retrieval Gateway de ADR-006 §3 es otra pieza y
  no existe todavía; hasta que exista, la IA no ve más que el texto que se le pasa.
- **No decide.** Propone; la persona aplica, edita o descarta (HITL-2). Aplicar tras
  editar guarda el texto de la persona, no el del modelo.
- **No toca `original_text`.** Es inmutable en la base (VT-AI-01-001), pase lo que pase.
- **No impide guardar** si el proveedor está caído (VT-AI-ARCH-003).

---

## Lo que queda abierto

- **La elección de proveedor y modelo no está ratificada.** S-006 dice que es materia
  de ADR-063, que sigue `Propuesto con valores pendientes`. Esta integración habilita
  Gemini; **no lo declara el proveedor del producto**.
- **Vertex AI no está implementado.** ADR-006 lo nombra junto a OpenAI como adaptador
  previsto. Para datos reales es el camino, y hoy no hay código.
- **Google como subencargado.** `data/privacidad.md` ya lo registra por el acceso con
  cuenta de Google; usar Gemini amplía a qué datos accede, y el mapa de flujos CL-2/CL-3
  sigue pendiente antes del Gate H.
