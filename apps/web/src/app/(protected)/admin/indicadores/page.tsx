/**
 * Firma de indicadores — #314 G4c (interina I-31), la última pieza.
 *
 * ─────────────────────────────────────────────────────────── QUIÉN Y DÓNDE
 *
 * Firmar es `POST /indicators/definitions/:code/actions/sign` con
 * `x-vt-policy: platform.admin` (`indicators-m10.controller.ts`): es de quien
 * administra la plataforma, porque una fórmula acordada lo es para todo el
 * ecosistema. Por eso la pantalla vive en `/admin` y el menú sólo la ofrece a
 * `session.platformAdmin` (cortesía; el control es el guard del API).
 *
 * LEER el catálogo es otra ruta, `GET /indicators/definitions`, con
 * `indicator.view` y CONTEXTO DE ORGANIZACIÓN (`exigirContexto`). Firmar no lo
 * pide; listar sí. La pantalla no lo disimula: sin contexto dice que hay que
 * elegir uno para ver la lista, y no pide nada, porque un 401
 * `VT_CONTEXT_INVALID` del cliente HTTP manda a la puerta de acceso como si la
 * sesión hubiera caducado.
 *
 * ──────────────────────────────────────────────────────── QUÉ SE VE DE CADA UNA
 *
 *   · propuesta: las seis piezas que el API exige (numerador y ventana, de la
 *     0015; denominador, exclusiones, frescura y fuente, de I-31), cada una con
 *     icono de forma distinta Y la palabra «escrita» / «falta». Completa →
 *     «Firmar la fórmula», que abre el modal de lo irreversible. Incompleta →
 *     no hay botón, y se dice qué falta;
 *   · firmada: sin acción, con su fecha; la firma no se rehace;
 *   · retirada: sin acción, y dice que es final.
 *
 * Tras firmar —salga bien o mal— la lista se vuelve a pedir al servidor: lo que
 * se pinta después es lo que el servidor tiene, no lo que esta pantalla supone.
 *
 * ───────────────────────────────────────────────── LO QUE NO PROMETE (X-01)
 *
 * Ninguna ruta del API edita ni retira una definición. Así que la pantalla no
 * ofrece «completar» ni «retirar», y cuando falta una pieza lo dice sin señalar
 * una puerta que no existe. Quién firmó tampoco viaja (`signed_by` no sale en
 * la respuesta): se enseña la fecha y nada más.
 *
 * Responsive: tarjetas en rejilla `auto-fill` de 20rem —tres columnas a 1440,
 * dos a 1024, una a 390—; el botón usa `--vt-density-control`, que bajo 768 vale
 * 44 px en las dos densidades.
 */

'use client';

import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { CircleCheck, CircleDashed } from 'lucide-react';
import { Alert, Button } from '@vt/ui';
import { Badge } from '@/components/Badge';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import {
  enumerarPiezas,
  firmarDefinicion,
  listDefinitions,
  PIEZAS_DE_LA_FIRMA,
  piezaEscrita,
  piezasDelRechazo,
  piezasQueFaltan,
  type IndicatorDefinition,
} from '@/services/indicator-catalog';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { ConfirmarFirmaDeIndicador } from '@/components/ConfirmarFirmaDeIndicador';
import { IndicatorCatalog } from '@/components/IndicatorCatalog';
import { useAvisoConFoco } from '@/components/memberships/useAvisoConFoco';
import styles from '../../needs/page.module.css';
import formStyles from '../../needs/[id]/page.module.css';
import propio from './page.module.css';

const TITULO = 'Firma de indicadores';

/** Lo que sale de un intento de firma, ya redactado para la persona. */
interface Aviso {
  tono: 'success' | 'danger' | 'warning';
  titulo: string;
  texto: string;
  /** Sólo en el 409 sin caso claro: recargar es lo que hay que hacer. */
  conRecarga?: boolean;
}

const ORDEN: Record<IndicatorDefinition['status'], number> = {
  propuesta: 0,
  firmada: 1,
  retirada: 2,
};

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : null;

function estadoDelError(err: unknown): number | undefined {
  return (err as { status?: number } | null)?.status;
}

export default function FirmaDeIndicadoresPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311): cambiar de contexto no desmonta.
  if (loading && !session) {
    return <Cargando />;
  }

  if (!session?.platformAdmin) {
    // Lo que el guard del API respondería (403 a `platform.admin`), dicho con
    // qué hacer y sin pedir nada al servidor.
    return (
      <div className={styles.page}>
        <PageHeader
          titulo={TITULO}
          bajada={
            <>
              No tienes permiso para firmar indicadores. Firmar una fórmula es de quien
              administra la plataforma, porque queda acordada para todo el ecosistema.
              Si necesitas ese acceso, pídeselo a quien la administra. Las cifras del
              día a día están en{' '}
              <Link href="/indicators">Cifras de operación</Link>.
            </>
          }
        />
      </div>
    );
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <div className={styles.page}>
        <PageHeader
          titulo={TITULO}
          bajada="Para ver el catálogo de indicadores necesitas un contexto de trabajo: el servidor sólo entrega la lista dentro de una organización. Firmar no depende de ella; la firma lleva tu identidad, no la de la organización."
        />
        <p className={styles.subtitle}>
          <Link href="/contexto">Elegir contexto</Link>
        </p>
      </div>
    );
  }

  return (
    <CatalogoParaFirmar
      firmante={session.displayName}
      organizacionId={org.organizationId}
      organizacionNombre={org.organizationName}
    />
  );
}

function CatalogoParaFirmar({
  firmante,
  organizacionId,
  organizacionNombre,
}: {
  firmante: string;
  organizacionId: string;
  organizacionNombre?: string;
}) {
  const [defs, setDefs] = useState<IndicatorDefinition[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [abierta, setAbierta] = useState<IndicatorDefinition | null>(null);
  const [firmando, setFirmando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const { avisoRef, enfocarAviso } = useAvisoConFoco<HTMLDivElement>();
  const base = useId();

  /** Pide la lista. Devuelve la nueva o `null` si falló (y lo deja dicho). */
  const cargar = useCallback(async (): Promise<IndicatorDefinition[] | null> => {
    setCargando(true);
    try {
      const lista = await listDefinitions();
      setDefs(lista);
      setFallo(null);
      return lista;
    } catch (err) {
      // Lo que ya se veía se conserva y se avisa de que puede no estar al día:
      // vaciarlo se leería «no hay definiciones» (#310).
      setFallo({ detalle: detalleDelFallo(err) });
      return null;
    } finally {
      setCargando(false);
    }
  }, []);

  // Cambiar de contexto recalcula: se vuelve a leer, no se asume la lista.
  useEffect(() => {
    void cargar();
  }, [cargar, organizacionId]);

  const cancelar = useCallback(() => {
    if (firmando) return;
    setAbierta(null);
  }, [firmando]);

  async function confirmar() {
    const def = abierta;
    if (!def || firmando) return;
    setFirmando(true);
    let siguiente: Aviso;
    let estado: number | undefined;
    let error: unknown = null;
    try {
      await firmarDefinicion(def.code);
      siguiente = {
        tono: 'success',
        titulo: `Firmada: «${def.name}»`,
        texto:
          'La fórmula queda acordada para todo el ecosistema. La lista de abajo es la que el servidor tiene ahora.',
      };
    } catch (err) {
      error = err;
      estado = estadoDelError(err);
      siguiente = { tono: 'danger', titulo: '', texto: '' };
    }

    // Revalidar SIEMPRE contra el servidor, haya salido bien o mal.
    const lista = await cargar();
    setFirmando(false);
    setAbierta(null);

    if (error) siguiente = traducir(def, estado, error, lista);
    setAviso(siguiente);
    enfocarAviso();
  }

  if (cargando && !defs) {
    return (
      <Marco organizacion={organizacionNombre}>
        <Cargando>Cargando el catálogo de indicadores…</Cargando>
      </Marco>
    );
  }

  if (fallo && !defs) {
    return (
      <Marco organizacion={organizacionNombre}>
        <FalloDeCarga
          que="No se pudo cargar el catálogo de indicadores."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      </Marco>
    );
  }

  const lista = [...(defs ?? [])].sort((a, b) => ORDEN[a.status] - ORDEN[b.status]);
  const propuestas = lista.filter((d) => d.status === 'propuesta');
  const listas = propuestas.filter((d) => piezasQueFaltan(d).length === 0).length;
  const firmadas = lista.filter((d) => d.status === 'firmada').length;
  const retiradas = lista.filter((d) => d.status === 'retirada').length;

  return (
    <Marco organizacion={organizacionNombre}>
      <div ref={avisoRef} tabIndex={-1} className={propio.aviso}>
        {aviso && (
          <Alert
            variant={aviso.tono}
            role={aviso.tono === 'success' ? 'status' : 'alert'}
            headingLevel={2}
            title={aviso.titulo}
            description={aviso.texto}
            action={
              aviso.conRecarga
                ? { label: 'Recargar el catálogo', onClick: () => void cargar() }
                : undefined
            }
            dismissible
            onDismiss={() => setAviso(null)}
          />
        )}
      </div>

      {fallo && (
        <FalloDeCarga
          tono="nota"
          que="No se pudo volver a cargar el catálogo: lo de abajo puede no estar al día."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      )}

      {lista.length === 0 ? (
        <p className={formStyles.caption}>
          El catálogo no tiene definiciones de indicadores: no hay nada que firmar.
        </p>
      ) : (
        <>
          <p className={propio.resumen}>
            {`De ${lista.length} definiciones: ${propuestas.length} propuestas (${listas} con sus seis piezas, listas para firmar), ${firmadas} firmadas y ${retiradas} retiradas.`}
          </p>
          <ul className={propio.rejilla}>
            {lista.map((d) => (
              <Tarjeta
                key={d.code}
                def={d}
                idBase={`${base}-${d.code}`}
                onFirmar={() => {
                  setAviso(null);
                  setAbierta(d);
                }}
              />
            ))}
          </ul>
        </>
      )}

      {/*
       * El diálogo queda montado y sólo cambia `open`. Montarlo al abrir
       * (`{abierta && …}`) bajo StrictMode de `next dev` (el arnés e2e)
       * dispara el `close` del desmontaje y cancela la firma al instante.
       * Misma forma que el otorgar de `/memberships`.
       */}
      {lista.length > 0 && (
        <ConfirmarFirmaDeIndicador
          open={abierta !== null}
          definicion={abierta ?? lista[0]!}
          firmante={firmante}
          firmando={firmando}
          onConfirmar={() => void confirmar()}
          onCancelar={cancelar}
        />
      )}

      <div className={styles.header}>
        <h2 className={styles.title}>Catálogo y mediciones</h2>
        <p className={formStyles.caption}>
          Definiciones M-0x (propuestas o firmadas) y registro de mediciones. No
          forma parte del tablero operativo de cada organización.
        </p>
      </div>
      <IndicatorCatalog />
    </Marco>
  );
}

/** Cabecera común: qué es esta pantalla, quién ve el resultado. */
function Marco({
  organizacion,
  children,
}: {
  organizacion?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={organizacion}
        titulo={TITULO}
        bajada="Firmar fija la fórmula de un indicador para todo el ecosistema: sólo quien administra la plataforma lo hace, y la firma lleva su identidad, no la de una organización. Quién lo ve: el estado «firmada» y su fecha aparecen en el catálogo de indicadores de todas las organizaciones; el nombre de quien firmó no se muestra ahí."
      />
      {children}
    </div>
  );
}

function Tarjeta({
  def,
  idBase,
  onFirmar,
}: {
  def: IndicatorDefinition;
  idBase: string;
  onFirmar: () => void;
}) {
  const faltan = def.status === 'propuesta' ? piezasQueFaltan(def) : [];
  const escritas = PIEZAS_DE_LA_FIRMA.length - faltan.length;
  const tituloId = `${idBase}-nombre`;

  return (
    <li className={propio.tarjeta} data-testid={`firma-${def.code}`}>
      <div className={propio.cabecera}>
        {/* El código técnico (M-01…) no se muestra: es jerga interna. data-testid lo conserva para las pruebas. */}
        {def.status === 'propuesta' && <Badge status="warning">Propuesta, sin firmar</Badge>}
        {def.status === 'firmada' && (
          <Badge status="converted">
            {fecha(def.signedAt) ? `Firmada el ${fecha(def.signedAt)}` : 'Firmada'}
          </Badge>
        )}
        {def.status === 'retirada' && <Badge status="archived">Retirada</Badge>}
      </div>

      <h2 id={tituloId} className={propio.nombre}>
        {def.name}
      </h2>

      {def.status === 'propuesta' && (
        <>
          <p className={propio.cuenta}>
            {`Piezas para firmar: ${escritas} de ${PIEZAS_DE_LA_FIRMA.length} escritas.`}
          </p>
          <ul className={propio.piezas} aria-label={`Piezas de «${def.name}»`}>
            {PIEZAS_DE_LA_FIRMA.map((p) => {
              const ok = piezaEscrita(def, p.campo);
              const Icono = ok ? CircleCheck : CircleDashed;
              return (
                <li key={p.campo} className={ok ? propio.escrita : propio.falta}>
                  <Icono className={propio.icono} aria-hidden="true" focusable="false" />
                  <span>{p.rotulo}</span>
                  <span className={propio.estadoPieza}>{ok ? 'escrita' : 'falta'}</span>
                </li>
              );
            })}
          </ul>
          {faltan.length === 0 ? (
            <div className={propio.accion}>
              <Button
                type="button"
                variant="primary"
                aria-label={`Firmar la fórmula de ${def.name}`}
                onClick={onFirmar}
              >
                Firmar la fórmula
              </Button>
            </div>
          ) : (
            <p className={propio.nota}>
              {`Todavía no se puede firmar: le falta ${enumerarPiezas(faltan)}. Hay que completar antes su definición; esta pantalla no edita definiciones.`}
            </p>
          )}
        </>
      )}

      {def.status === 'firmada' && (
        <p className={propio.nota}>
          Fórmula acordada para todo el ecosistema. Una firma no se rehace: no hay nada
          que hacer aquí.
        </p>
      )}

      {def.status === 'retirada' && (
        <p className={propio.nota}>
          Retirada: es final. No se vuelve a firmar ni a editar; si hace falta medirla
          otra vez, se registra una definición nueva con otro código.
        </p>
      )}
    </li>
  );
}

/**
 * El fallo de una firma, en «qué pasó y qué hacer». Nunca el código del error.
 * El 409 es el mismo código para tres casos; los distingue el estado que el
 * servidor tiene AHORA (la lista recién pedida).
 */
function traducir(
  def: IndicatorDefinition,
  estado: number | undefined,
  err: unknown,
  lista: IndicatorDefinition[] | null,
): Aviso {
  const nombre = `«${def.name}»`;
  if (estado === 400) {
    const piezas = piezasDelRechazo((err as { details?: unknown })?.details);
    const que =
      piezas.length > 0
        ? `Al servidor le falta ${enumerarPiezas(piezas)}.`
        : (detalleDelFallo(err) ?? 'El servidor la encontró incompleta.');
    return {
      tono: 'danger',
      titulo: `No se firmó ${nombre}: está incompleta`,
      texto: `${que} Hay que completar esas piezas en su definición mientras sea propuesta y volver a firmarla. La lista ya muestra lo que el servidor tiene.`,
    };
  }
  if (estado === 409) {
    const ahora = lista?.find((d) => d.code === def.code);
    if (ahora?.status === 'firmada') {
      return {
        tono: 'warning',
        titulo: `${nombre} ya estaba firmada`,
        texto:
          'Alguien la firmó antes, quizá mientras tenías abierta la confirmación. Una firma no se rehace: la lista muestra su estado actual y no hay nada más que hacer.',
      };
    }
    if (ahora?.status === 'retirada') {
      return {
        tono: 'warning',
        titulo: `${nombre} está retirada`,
        texto:
          'Una definición retirada es final y no se vuelve a firmar. Si hace falta medirla otra vez, se registra una definición nueva con otro código.',
      };
    }
    return {
      tono: 'warning',
      titulo: `${nombre} cambió mientras se firmaba`,
      texto:
        'Ya no era una propuesta cuando llegó la firma, y no se firmó. Recarga el catálogo y mira su estado antes de volver a intentarlo.',
      conRecarga: true,
    };
  }
  if (estado === 404) {
    return {
      tono: 'danger',
      titulo: `${nombre} no existe en el catálogo`,
      texto:
        'El servidor no la encontró, así que no se firmó nada. La lista se volvió a cargar: revisa si sigue ahí.',
    };
  }
  if (estado === 403) {
    return {
      tono: 'danger',
      titulo: 'No tienes permiso para firmar',
      texto:
        'El servidor dice que tu sesión ya no administra la plataforma, y no se firmó nada. Si te acaban de quitar o dar ese acceso, recarga la página; si lo necesitas, pídeselo a quien administra la plataforma.',
    };
  }
  return {
    tono: 'danger',
    titulo: `No se firmó ${nombre}`,
    texto: `${detalleDelFallo(err) ?? 'Algo falló al firmar.'} No se firmó nada: inténtalo de nuevo.`,
  };
}
