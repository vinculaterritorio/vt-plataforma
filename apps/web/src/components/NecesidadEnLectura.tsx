/**
 * Una necesidad, en SÓLO LECTURA, con sus documentos descargables.
 *
 * ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Enviar un desafío a revisión de admisibilidad lo comparte con quien revisa:
 * desde ese momento la Secretaría Técnica puede leer el desafío, la necesidad
 * de origen y sus documentos (decisión del dueño ratificada el 07-10-2026, migración
 * 0081). Para decidir tiene que LEER la necesidad, y hasta hoy la única forma de
 * pintar una necesidad era `NeedForm`, que es un formulario: habla de guardar,
 * de adjuntar y de «sólo tu organización lo ve», que aquí sería falso.
 *
 * Úsalo cuando la persona mira una necesidad de OTRA organización: la que le
 * llegó por un desafío enviado a su revisión o, si es de una universidad, la
 * que una empresa ya convirtió (decisión del dueño del 02-10-2026).
 * No lo uses para la necesidad de la propia organización: ésa se trabaja con
 * `NeedForm`, aunque esté bloqueada.
 *
 * No escribe nada y no ofrece ningún control de escritura: lo que quien revisa
 * no puede hacer, no se muestra. Lo único accionable es descargar.
 *
 * ─────────────────────────────────────────────────────────────── DOS MODOS (#329)
 *
 *   `origen` (por defecto) — dentro de la ficha de un DESAFÍO, para quien
 *     revisa su admisibilidad: la necesidad «de origen», con sus documentos
 *     descargables. Sin ellos no se puede decidir.
 *   `ficha` — la ficha `/needs/[id]` de una necesidad que NO es de la
 *     organización activa (o que no se pudo confirmar que lo sea). Quién la
 *     registró lo dice la cabecera de la ficha, así que aquí no se repite.
 *     Concilio del 13-10-2026, segunda ronda:
 *       · D1 — los documentos SE MUESTRAN en sólo lectura, listar y descargar,
 *         como le anuncia a la empresa `AVISO_LECTURA_AL_CONVERTIR` y como los
 *         sirve el API. Se pasan en `documentos`; sin esa propiedad (la
 *         necesidad «sin confirmar») no se pinta ni el encabezado.
 *       · D2, interina — a quien lee por región el API le manda
 *         `originalText: null`. No se deja un hueco ni se dice «sin texto»: se
 *         dice que aquí no se muestra. El texto es NEUTRO a propósito (H4 del
 *         CONTRA): `null` es también lo que recibe quien revisa la
 *         admisibilidad cuando la necesidad de verdad no tiene texto original,
 *         y el contrato de `Need` no dice por qué se lee. «No se comparte»
 *         sería falso en ese caso; «aquí no se muestra» es cierto en los dos.
 */

'use client';

import { useState } from 'react';
import { Button } from '@vt/ui';
import type { Need } from '@/services/needs';
import { downloadNeedDocument, type NeedDocument } from '@/services/documents';
import { conPunto } from '@/services/labels';
import { pesoLegible } from '@/lib/adjuntos';
import { FalloDeCarga } from './FalloDeCarga';
import styles from './NecesidadEnLectura.module.css';

interface PropsComunes {
  need: Need;
  /** Nivel del encabezado del bloque, según dónde se monte. */
  nivel?: 2 | 3;
  /** Identificador del encabezado: tiene que ser único en la pantalla. */
  idTitulo?: string;
}

interface PropsDeOrigen extends PropsComunes {
  modo?: 'origen';
  /** `null` = no se pudieron leer, que no es «no hay documentos» (#310). */
  documentos: NeedDocument[] | null;
  onReintentarDocumentos: () => void;
}

/** En la ficha los documentos son opcionales: sin la propiedad no se ofrecen. */
interface PropsDeFicha extends PropsComunes {
  modo: 'ficha';
  /** `null` = no se pudieron leer (#310); ausente = esta lectura no los ofrece. */
  documentos?: NeedDocument[] | null;
  onReintentarDocumentos?: () => void;
}

type Props = PropsDeOrigen | PropsDeFicha;

export function NecesidadEnLectura(props: Props) {
  const { need, nivel = 2, idTitulo = 'necesidad-origen-titulo' } = props;
  const enFicha = props.modo === 'ficha';
  const { documentos, onReintentarDocumentos } = props;
  const conDocumentos = documentos !== undefined;
  const [descargando, setDescargando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const Titulo = nivel === 2 ? 'h2' : 'h3';
  const Subtitulo = nivel === 2 ? 'h3' : 'h4';
  const original = need.originalText?.trim() ?? '';
  // El texto original sólo se enseña si dice algo distinto de la descripción:
  // repetido, son dos párrafos iguales que hay que comparar a ojo.
  const hayOriginalDistinto = original !== '' && original !== (need.description ?? '').trim();
  /*
   * #329, D2. En la ficha de una necesidad AJENA el API manda el texto original
   * nulo a quien lee por región. `null` exacto y `false` exacto: lo dice el
   * contrato, no una suposición. La pantalla no sabe si es nulo porque no se
   * comparte o porque no existe, así que no afirma ninguna de las dos cosas.
   * En el modo `origen` no se pinta: ahí nunca se pintó un original ausente.
   */
  const originalNoCompartido =
    enFicha && need.ownedByActiveOrganization === false && need.originalText === null;

  const descargar = async (doc: NeedDocument) => {
    setDescargando(doc.id);
    setError(null);
    try {
      await downloadNeedDocument(need.id, doc);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el documento. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      setDescargando(null);
    }
  };

  return (
    <section className={styles.bloque} aria-labelledby={idTitulo}>
      <Titulo id={idTitulo} className={styles.encabezado}>
        {enFicha ? 'Lo que se registró' : 'Necesidad de origen'}
      </Titulo>
      {!enFicha && (
        <p className={styles.explicacion}>
          {need.organizationName
            ? `La registró ${conPunto(need.organizationName)} `
            : 'La registró la organización que presenta el desafío. '}
          Puedes leerla y descargar sus documentos; no se puede modificar desde aquí.
        </p>
      )}

      <dl className={styles.campos}>
        <dt>Título</dt>
        <dd>{need.title || 'Sin título'}</dd>
        <dt>Descripción</dt>
        <dd>{need.description?.trim() ? need.description : 'Sin descripción.'}</dd>
        {need.territory && (
          <>
            <dt>Territorio</dt>
            <dd>{need.territory}</dd>
          </>
        )}
        {hayOriginalDistinto && (
          <>
            <dt>Texto con el que se registró</dt>
            <dd>{original}</dd>
          </>
        )}
        {originalNoCompartido && (
          <>
            <dt>Texto con el que se registró</dt>
            <dd>Aquí no se muestra el texto con el que se registró la necesidad.</dd>
          </>
        )}
      </dl>

      {/* Sin la propiedad `documentos` no hay ni encabezado: un «Documentos»
          vacío prometería algo que esa lectura no da (#329). */}
      {!conDocumentos ? null : (
        <>
          <Subtitulo className={styles.subencabezado}>Documentos</Subtitulo>
          {documentos === null ? (
            <FalloDeCarga
              tono="nota"
              que="No se pudieron leer los documentos de esta necesidad."
              onReintentar={onReintentarDocumentos}
            />
          ) : documentos.length === 0 ? (
            <p className={styles.vacio}>Esta necesidad no tiene documentos adjuntos.</p>
          ) : (
            <ul
              className={styles.documentos}
              aria-label={enFicha ? 'Documentos de la necesidad' : 'Documentos de la necesidad de origen'}
            >
              {documentos.map((doc) => (
                <li key={doc.id} className={styles.documento}>
                  <span className={styles.nombre}>
                    {doc.fileName}{' '}
                    <span className={styles.peso}>({pesoLegible(doc.sizeBytes)})</span>
                  </span>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="compact"
                    loading={descargando === doc.id}
                    aria-label={`Descargar ${doc.fileName}`}
                    onClick={() => void descargar(doc)}
                  >
                    Descargar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
