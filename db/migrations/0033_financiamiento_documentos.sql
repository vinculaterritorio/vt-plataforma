-- =============================================================================
-- 0033 — La mitad de DOCUMENTOS de VT-M13-RF-009 «Gestionar checklist y
-- documentos» (ANX-08, hoja 4, M13, P1).
--
-- ------------------------------------------------------- QUÉ FALTABA Y DÓNDE
--
-- `funding_application_item.file_id uuid REFERENCES file_asset(id)` existe desde
-- 0018 y hasta hoy no lo escribía ni lo leía NADIE: ni el servicio, ni el
-- controlador, ni la pantalla. La checklist se marcaba y se desmarcaba —eso
-- funcionaba— pero el documento que el ítem pide no se podía adjuntar. Media
-- funcionalidad con una columna preparada para la otra media.
--
-- Lo único que hace falta en el motor es esto: el CHECK de `file_asset` no
-- admitía todavía el valor. Medido el 06-09-2026 sobre vt_w1 antes de esta
-- migración:
--
--   file_asset_subject_type_check | CHECK (subject_type IS NULL OR subject_type
--     = ANY (ARRAY['meeting','project','challenge','agreement']))
--
-- Sin ampliarlo, el INSERT del servicio revienta con 23514 y el adjunto sale
-- como «fallo del servidor», que es exactamente lo que NO es.
--
-- ------------------------------------------- POR QUÉ EL SUJETO ES EL ÍTEM
--
-- Y no la postulación. El requisito dice «el documento que el ítem pide»: la
-- carta de compromiso pertenece a la línea «carta de compromiso», no a la
-- postulación entera. Con `subject_id = funding_application.id` habría que
-- inventar en qué columna se anota a cuál de los ocho ítems corresponde cada
-- archivo, y `file_id` —que ya existe— quedaría otra vez sin uso.
--
-- Consecuencia buscada: el `AND subject_id = <itemId>` de la descarga separa dos
-- ítems de la MISMA postulación y dos postulaciones de la MISMA universidad. RLS
-- no hace ni lo uno ni lo otro: su política sólo compara `organization_id`.
--
-- ------------------------------------------------ QUÉ NO CAMBIA ESTA MIGRACIÓN
--
-- No se toca `file_asset_un_solo_dueno`, que sigue exigiendo `need_id` NULL con
-- `subject_type`/`subject_id` puestos. Es la razón por la que el servicio de
-- financiamiento escribe su propio INSERT en vez de reusar
-- `db/file-asset.repository.ts`, igual que hizo el de convenios en 0017.
--
-- No se añade UPDATE ni DELETE sobre `file_asset`: sigue siendo append-only
-- (0007). Sustituir el documento de un ítem reapunta `file_id` —el runtime sí
-- tiene UPDATE sobre `funding_application_item` desde 0018— y el archivo
-- anterior se queda donde está. El orden de carga sigue siendo el historial.
--
-- No se pone `done` a `true` al adjuntar, ni aquí ni en el servicio: adjuntar no
-- es cumplir. Quien marca el ítem es una persona que miró el archivo.
-- =============================================================================

BEGIN;

-- Los ítems de checklist entran como sujeto válido de archivo (extiende el
-- CHECK de 0016, que 0017 ya amplió una vez para los convenios).
ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_subject_type_check;
ALTER TABLE file_asset ADD CONSTRAINT file_asset_subject_type_check
  CHECK (subject_type IS NULL
         OR subject_type = ANY (ARRAY['meeting','project','challenge','agreement',
                                      'funding_application_item']));

-- La descarga busca por (subject_type, subject_id) y el listado de la checklist
-- hace LEFT JOIN por `file_id`. Lo primero ya lo cubre `file_asset_subject_idx`
-- de 0016; lo segundo va por la PK de file_asset. No hace falta índice nuevo.

COMMIT;
