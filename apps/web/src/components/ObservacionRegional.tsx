/**
 * «Observa las necesidades convertidas de su región» — #355, pieza (c) de la
 * interina I-29 (acta `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`,
 * §1). Sección de la ficha de administración de una organización.
 *
 * Úsalo cuando quien administra la plataforma mira la ficha de UNA
 * organización del Estado (`/admin/organizations/[id]` con `kind = 'estado'`):
 * es lo único que la monta. No lo uses para otros tipos (sólo un organismo del
 * Estado observa; la ficha no la monta), en la ficha pública de la
 * organización ni para nadie sin `platform.admin` (el API responde 403).
 *
 * Qué hace. Lee del servidor si la organización observa (la relación vigente)
 * y qué región fijaría (`declaredRegion`), y ofrece UN botón real:
 *   · «Marcar como gobierno regional», si no observa. Sólo se habilita si la
 *     organización declara región; si no, el botón queda deshabilitado y el
 *     texto de al lado dice por qué y quién puede escribirla hoy.
 *   · «Dejar de observar», si observa.
 * Cada uno abre una confirmación EN LÍNEA —no un modal: ninguno de los dos es
 * irreversible, se otorga y se revoca otra vez— que dice qué abre o qué corta.
 * Lo ya leído no se deshace, y la confirmación de marcar lo dice.
 *
 * Qué NO hace. No elige la región: la fija el servidor con la que la
 * organización declara. No avisa a las empresas: hoy nadie les dice que el
 * gobierno regional las lee (pendiente del acta), y el texto lo reconoce en vez
 * de prometerlo. No deduce nada del tipo para habilitar más de lo que el
 * servidor acepta: si el servidor rechaza (409), se pinta su frase y se relee.
 *
 * Teclado: el botón abre la confirmación y el foco entra en su texto; «Cancelar»
 * la cierra y devuelve el foco al botón; al confirmar, el foco va al aviso que
 * dice qué se hizo. Bajo 768 px los botones se apilan a todo el ancho.
 */
'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { Button } from '@vt/ui';
import {
  getRegionalObservation,
  grantRegionalObservation,
  revokeRegionalObservation,
  type RegionalObservationStatus,
} from '@/services/platform';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './ObservacionRegional.module.css';

export interface ObservacionRegionalProps {
  organizationId: string;
  /** El nombre de la organización, para las frases. */
  organizacion: string;
}

type Acto = 'otorgar' | 'revocar';

/** La fecha de una relación, legible y sin hora: basta para saber desde cuándo. */
function fecha(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? 'fecha no disponible'
    : d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Lo que pasó, en palabras, según el código del API. El 409 trae la frase del
 * servidor, que ya dice qué hacer (no declara región, ya observa, otro organismo
 * ya observa esa región, no hay nada que revocar), y se usa tal cual, sin
 * añadirle nada (H4 del CONTRA: «recarga» del servidor y «abajo se muestra»
 * de aquí se contradecían). Tras un 409 la sección relee el estado sola.
 */
export function mensajeDelRechazo(err: unknown, acto: Acto): string {
  const status = (err as { status?: number } | null)?.status;
  const delServidor = err instanceof Error && err.message.trim() !== '' ? err.message : null;
  if (status === 403) {
    return 'Tu sesión ya no tiene la administración de la plataforma, así que no se cambió nada. Recarga la página; si sigue igual, vuelve a iniciar sesión.';
  }
  if (status === 404) {
    return 'Esta organización ya no está en el directorio, así que no se cambió nada. Vuelve al listado de organizaciones y elígela de nuevo.';
  }
  if (status === 409) {
    return delServidor ?? 'El estado de la relación cambió mientras mirabas. Abajo se muestra el estado actual.';
  }
  return (
    delServidor ??
    (acto === 'otorgar'
      ? 'No se pudo marcar la organización. Revisa tu conexión e inténtalo de nuevo.'
      : 'No se pudo dejar de observar. Revisa tu conexión e inténtalo de nuevo.')
  );
}

export function ObservacionRegional({ organizationId, organizacion }: ObservacionRegionalProps) {
  const base = useId();
  const idTitulo = `${base}-titulo`;
  const idMotivo = `${base}-motivo`;

  /** `undefined` = cargando; `null` = no se pudo leer, que no es «no observa». */
  const [estado, setEstado] = useState<RegionalObservationStatus | null | undefined>(undefined);
  const [detalleDeCarga, setDetalleDeCarga] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<Acto | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const boton = useRef<HTMLButtonElement>(null);
  const textoDeConfirmacion = useRef<HTMLParagraphElement>(null);
  const refAviso = useRef<HTMLParagraphElement>(null);
  const refError = useRef<HTMLDivElement>(null);

  const leer = useCallback(async () => {
    try {
      setEstado(await getRegionalObservation(organizationId));
      setDetalleDeCarga(null);
    } catch (err) {
      setEstado(null);
      setDetalleDeCarga(detalleDelFallo(err));
    }
  }, [organizationId]);

  useEffect(() => {
    setEstado(undefined);
    void leer();
  }, [leer]);

  useEffect(() => {
    if (confirmando) textoDeConfirmacion.current?.focus();
  }, [confirmando]);
  useEffect(() => {
    if (aviso) refAviso.current?.focus();
  }, [aviso]);
  useEffect(() => {
    if (error) refError.current?.focus();
  }, [error]);

  const abrir = (acto: Acto) => {
    setError(null);
    setAviso(null);
    setConfirmando(acto);
  };

  const cancelar = () => {
    setConfirmando(null);
    // El foco vuelve al botón que abrió la confirmación.
    requestAnimationFrame(() => boton.current?.focus());
  };

  const confirmar = async () => {
    if (!confirmando || enviando) return;
    const acto = confirmando;
    setEnviando(true);
    setError(null);
    try {
      if (acto === 'otorgar') {
        const r = await grantRegionalObservation(organizationId);
        setAviso(
          `${organizacion} observa ahora ${r.region}: puede leer, sin cambiar, el título, el estado y la región de las necesidades convertidas de las empresas de esa región.`,
        );
      } else {
        const r = await revokeRegionalObservation(organizationId);
        setAviso(
          `${organizacion} dejó de observar ${r.region}. Desde ahora no lee ninguna necesidad de otra organización por esta vía.`,
        );
      }
      setConfirmando(null);
      await leer();
    } catch (err) {
      setConfirmando(null);
      setError(mensajeDelRechazo(err, acto));
      // Tras un 409 el estado cambió: se relee para enseñar el de verdad.
      await leer();
    } finally {
      setEnviando(false);
    }
  };

  let cuerpo: ReactNode;
  if (estado === undefined) {
    cuerpo = <Cargando variante="linea">Cargando si observa su región…</Cargando>;
  } else if (estado === null) {
    cuerpo = (
      <FalloDeCarga
        tono="nota"
        que="No se pudo saber si esta organización observa su región, así que ahora no se puede marcar ni desmarcar."
        detalle={detalleDeCarga}
        onReintentar={() => {
          setEstado(undefined);
          void leer();
        }}
      />
    );
  } else if (estado.current) {
    const region = estado.current.region;
    cuerpo = (
      <>
        <p className={styles.estado}>
          <Eye aria-hidden="true" focusable="false" className={styles.icono} />
          <span>
            <strong>Observa {region}</strong> desde el {fecha(estado.current.grantedAt)}. Lee, sin
            poder cambiarlas, el título, el estado y la región de las necesidades convertidas de
            las empresas de {region}.
          </span>
        </p>
        {confirmando === 'revocar' ? (
          <div className={styles.confirmacion}>
            <p ref={textoDeConfirmacion} tabIndex={-1} className={styles.confirmacionTexto}>
              <strong>¿Dejar de observar {region}?</strong> {organizacion} deja de leer esas
              necesidades en el acto. Lo que ya leyó no se puede deshacer. Se puede volver a marcar
              después.
            </p>
            <div className={styles.acciones}>
              <Button type="button" variant="primary" loading={enviando} onClick={() => void confirmar()}>
                Sí, dejar de observar
              </Button>
              <Button type="button" variant="secondary" disabled={enviando} onClick={cancelar}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.acciones}>
            <Button
              ref={boton}
              type="button"
              variant="secondary"
              onClick={() => abrir('revocar')}
            >
              Dejar de observar
            </Button>
          </div>
        )}
      </>
    );
  } else {
    const region = estado.declaredRegion?.trim() || null;
    /*
     * H3 del CONTRA: el motivo nombra la vía real. La región que se fija es el
     * texto `organization.region`; elegir una comuna no la escribe, y ninguna
     * pantalla la edita hoy.
     */
    const motivo =
      region === null
        ? 'Esta organización no declara región, y la relación observa la región que ella declara. Ninguna pantalla permite escribirla hoy (elegir una comuna no la fija): sólo la administración de la plataforma puede cargarla, por el API. Cuando esté cargada, vuelve a esta ficha.'
        : null;
    cuerpo = (
      <>
        <p className={styles.estado}>
          <span>
            <strong>No observa.</strong> Hoy {organizacion} no lee necesidades de otras
            organizaciones por esta vía.
          </span>
        </p>
        {confirmando === 'otorgar' && region ? (
          <div className={styles.confirmacion}>
            <p ref={textoDeConfirmacion} tabIndex={-1} className={styles.confirmacionTexto}>
              <strong>¿Marcar a {organizacion} como gobierno regional?</strong> Podrá leer, sin
              cambiar, las necesidades convertidas de empresas de {region}: título, estado y
              región. Nada más: ni su texto, ni sus documentos, ni de quién son.
            </p>
            <p className={styles.confirmacionNota}>
              La región queda fijada en {region}: si después cambia la de la ficha, lo que observa
              no cambia. Lo que lea mientras observa no se puede deshacer al desmarcar. Las empresas
              de {region} todavía no ven en su pantalla que el gobierno regional las lee.
            </p>
            <div className={styles.acciones}>
              <Button type="button" variant="primary" loading={enviando} onClick={() => void confirmar()}>
                Sí, observar {region}
              </Button>
              <Button type="button" variant="secondary" disabled={enviando} onClick={cancelar}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.acciones}>
            <Button
              ref={boton}
              type="button"
              variant="secondary"
              disabled={motivo !== null}
              aria-describedby={motivo ? idMotivo : undefined}
              onClick={() => abrir('otorgar')}
            >
              Marcar como gobierno regional
            </Button>
            {motivo && (
              <p id={idMotivo} className={styles.motivo}>
                {motivo}
              </p>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <section className={styles.seccion} aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className={styles.titulo}>
        Observa las necesidades convertidas de su región
      </h2>
      <p className={styles.ayuda}>
        Un gobierno regional marcado aquí lee, en sólo lectura, el título, el estado y la región de
        las necesidades ya convertidas de las empresas que declaran su misma región. Ningún otro
        organismo del Estado lee nada por esta vía.
      </p>
      {error && (
        <div ref={refError} tabIndex={-1} role="alert" className={styles.error}>
          {error}
        </div>
      )}
      {aviso && (
        <p ref={refAviso} tabIndex={-1} role="status" className={styles.aviso}>
          {aviso}
        </p>
      )}
      {cuerpo}
    </section>
  );
}
