/**
 * Las invitaciones a colaborar que la organización activa RECIBIÓ a un desafío
 * de otra, y su respuesta — migración 0089, #343.
 *
 * Hasta la 0089 la invitada no se enteraba: la empresa invitaba, su pantalla
 * decía «Invitación enviada» y a la universidad no le llegaba nada.
 *
 * Úsalo en la ficha de un desafío leído con `access === "invitation"`. No lo
 * uses para las invitaciones que la organización ENVIÓ: ésas son de
 * `ChallengeMatching`, donde quien invita anota la respuesta que le dieron.
 *
 * ───────────────────────────────────────── QUÉ SE PUEDE HACER LO DICE EL SERVIDOR
 *
 * No hay aquí ninguna lista de roles: `match.manage` lo tiene toda membresía
 * activa, y si un día deja de ser así el servidor responde 403 con su frase.
 * Se ofrece responder cuando la invitación viene `enviada`, y sólo entonces.
 * Tampoco se calcula aquí si venció: el navegador no es el reloj. Si el plazo
 * pasó con la ficha abierta, lo dice el servidor al responder.
 *
 * ─────────────────────────────────────────────────── GUARDAR ≠ PUBLICAR
 *
 * Responder comparte algo con otra organización. Antes de los botones se dice
 * en texto quién va a leer la respuesta y quién la nota, que NO son lo mismo.
 *
 * ─────────────────────────────────────────────────── QUIÉN LEE LA NOTA
 *
 * Contrastado con el API y el contrato el 13-10-2026 (#343):
 *  · la RESPUESTA (aceptada o rechazada) sí llega a quien invita: es el
 *    `invitationStatus` de su lista de candidatos, y su pantalla lo pinta;
 *  · la NOTA se guarda en `collaboration_invitation.response_note`, una fila
 *    de la organización que invita: el dato es suyo (RLS se la deja leer y
 *    `inventario-organizacion.ts` clasifica la tabla como servida en su copia
 *    de datos; que esa copia la entregue de punta a punta NO se midió aquí).
 *    Pero NINGUNA ruta se la entrega a una pantalla: `MatchCandidate` no trae
 *    `responseNote` y no hay `GET` de invitaciones;
 *  · la invitada la relee en esta ficha (`receivedInvitations[].responseNote`)
 *    sólo mientras su invitación siga vigente: si rechaza, deja de leerla.
 *
 * Por eso el campo se llama «Nota» y no «Nota para {quien invita}», y el texto
 * dice que esa pantalla todavía no la muestra. Prometer «la verá» haría que
 * alguien diera por comunicado algo que no llegó.
 *
 * TBD (decisión de producto, no de esta pantalla): ¿se le entrega la nota a
 * quien invita? Hace falta `invitationResponseNote` (y `invitationRespondedAt`)
 * en `MatchCandidate` —API y contrato— y pintarlos en `ChallengeMatching`. El
 * día que exista, este texto vuelve a ser la frase corta.
 *
 * ─────────────────────────────────────────── NO SE DICE QUIÉN RESPONDIÓ (C-3)
 *
 * Una invitación ya respondida se pinta como «Figura como aceptada», con su
 * «Respuesta registrada» y su «Nota registrada con la respuesta». No «{tu
 * organización} aceptó» ni «Nota de tu organización», que es lo que decía
 * hasta el 13-10-2026. Dos hechos del API lo impiden:
 *  · la fila no guarda QUIÉN respondió: `status`, `responded_at` y
 *    `response_note`, sin persona ni organización;
 *  · hay dos manos sobre ella. La invitada responde desde esta ficha, y la
 *    organización que invita conserva su ruta para anotar la respuesta que le
 *    dieron por otro medio (`ChallengeMatching`, sobre una invitación todavía
 *    pendiente). Lo que aquí figura como aceptado pudo escribirlo cualquiera de
 *    las dos, y la nota también.
 * Atribuírselo a la invitada sería afirmar un compromiso que quizá su
 * organización no tomó. Se dice lo que consta, y con quién aclararlo.
 *
 * Si la organización que invita debe conservar esa ruta es decisión del dueño;
 * no se toca desde aquí.
 *
 * ─────────────────────────────────────────────── ACEPTAR Y RECHAZAR NO PESAN IGUAL
 *
 * Aceptar es un clic. Rechazar no se deshace desde aquí y puede dejar a la
 * organización sin leer el desafío: pasa por `ConfirmarRechazoDeInvitacion`.
 *
 * Un envío a la vez: el candado es un `ref`, no el estado, porque dos clics
 * del mismo gesto llegan antes de que React vuelva a pintar.
 *
 * ─────────────────────────────────────────────── CÓMO SE COMPORTA, DECLARADO
 *
 * Estados: el bloque no tiene estados propios de puntero; los de sus controles
 * (rest, hover, active, focus-visible, disabled, loading, readonly) son los de
 * `Button` y `Textarea` de @vt/ui. Mientras se envía, la nota queda en sólo
 * lectura, el botón pulsado en `loading` y el otro deshabilitado.
 * Anchos: a 1440 y a 1024 cada dato va en dos columnas (rótulo y valor) dentro
 * de una tarjeta de dos medidas de formulario como máximo; bajo 768 px (390)
 * va en una columna y los dos botones se apilan a todo el ancho, con el alto
 * táctil de 44 px de `Button`.
 * Densidad y tema: sólo tokens semánticos y de espaciado; el alto de los
 * controles sigue la densidad activa por `Button` y `Textarea`.
 * Teclado: nota → «Aceptar» → «Rechazar…», en el orden en que se ven. Tras
 * responder, el foco va a la frase que dice qué pasó.
 * Pruebas: `InvitacionesRecibidas.test.tsx` (axe y teclado, a solas) y
 * `challenges/[id]/page.invitada.test.tsx` (montado en la ficha).
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Button, Textarea } from '@vt/ui';
import type { ReceivedInvitationStatus } from '@vt/contracts';
import type { ReceivedInvitation } from '@/services/challenges';
import { diaDeInstante, diaYHoraDeInstante } from '@/lib/fechaLegible';
import { conPunto, receivedInvitationStatusLabel } from '@/services/labels';
import type { RespuestaAInvitacion } from '@/services/matching';
import { Badge } from './Badge';
import { ConfirmarRechazoDeInvitacion } from './ConfirmarRechazoDeInvitacion';
import styles from './InvitacionesRecibidas.module.css';

/** Lo que la ficha le devuelve al componente para que lo diga junto al botón. */
export interface ResultadoDeResponder {
  /** Salió bien, o no hay nada más que hacer: se dice como estado. */
  aviso?: string;
  /** No se registró: qué pasó y qué hacer. */
  error?: string;
}

interface Props {
  invitaciones: ReceivedInvitation[];
  tituloDelDesafio: string;
  /** La organización que presenta el desafío e invita. */
  invita: string;
  /** La organización activa. */
  organizacion: string;
  /**
   * Envía la respuesta y revalida la ficha contra el servidor. Lo hace la
   * ficha, que es quien sabe releer; aquí sólo se pinta lo que devuelve. El
   * guion bajo de los parámetros es la convención del proyecto para los
   * nombres de un TIPO de función (`argsIgnorePattern: '^_'`).
   */
  onResponder: (
    _invitacion: ReceivedInvitation,
    _respuesta: RespuestaAInvitacion,
    _nota: string | undefined,
  ) => Promise<ResultadoDeResponder>;
}

/**
 * El tono de la insignia. El NOMBRE del estado no vive aquí: sale de
 * `receivedInvitationStatusLabel`, el mismo que usa el listado, para que las
 * dos pantallas digan lo mismo de la misma invitación.
 *
 * Tipado con los estados del contrato: si `@vt/contracts` añade uno a
 * `ReceivedInvitationStatus`, esto deja de compilar hasta que tenga tono. Lo
 * que el contrato no entrega cae al tono neutro, y su nombre lo pone
 * `receivedInvitationStatusLabel`: «Rechazada» o «Vencida» si es una de ésas,
 * y «Estado no reconocido» si es otra cosa. Nunca el código que llegó.
 */
const TONO: Record<ReceivedInvitationStatus, 'warning' | 'success'> = {
  enviada: 'warning',
  aceptada: 'success',
};
const tonoDe = (estado: string): 'warning' | 'success' | 'archived' =>
  (TONO as Record<string, 'warning' | 'success' | undefined>)[estado] ?? 'archived';

/**
 * Una fecha de la invitación, escrita para leerse. El valor de máquina va sólo
 * en `dateTime`.
 *
 * H-02 (#343). El día es el de la ZONA DEL NEGOCIO, no el del navegador: es el
 * mismo que dice «Mi trabajo» (`plazo`, que el API calcula en America/Santiago)
 * y el mismo que dice el listado. Hasta el 13-10-2026 esto era
 * `toLocaleString('es-CL')` a secas, que usa la zona de quien mira: una
 * invitación que vence a las 22:30 de Chile se leía «21 de octubre» desde
 * Madrid y «20 de octubre» en la bandeja.
 *
 * `conHora` es para el plazo mientras se puede responder: ahí el día solo no
 * basta. Va en 24 h y dice de dónde es la hora, porque no es la del reloj de
 * quien la lee si está fuera de Chile. Las demás fechas son de constancia —
 * cuándo se envió, cuándo se registró la respuesta— y llevan el día.
 */
function Fecha({ iso, conHora = false }: { iso: string; conHora?: boolean }) {
  const texto = conHora ? diaYHoraDeInstante(iso) : diaDeInstante(iso);
  // Lo que no es una fecha se pinta tal cual y sin <time>: un `dateTime` que no
  // es una fecha le miente a la máquina.
  if (!texto) return <span>{iso}</span>;
  return (
    <>
      <time dateTime={iso}>{texto}</time>
      {conHora && ' (hora de Chile)'}
    </>
  );
}

function Invitacion({
  invitacion,
  tituloDelDesafio,
  invita,
  organizacion,
  onResponder,
}: Omit<Props, 'invitaciones'> & { invitacion: ReceivedInvitation }) {
  const base = useId();
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState<RespuestaAInvitacion | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDeResponder | null>(null);
  const enVuelo = useRef(false);
  const mensajeRef = useRef<HTMLParagraphElement>(null);
  const botonRechazar = useRef<HTMLButtonElement>(null);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  // Tras responder, los botones pueden desaparecer: el foco va a la frase que
  // dice qué pasó, no a <body>.
  useEffect(() => {
    if (!resultado) return;
    mensajeRef.current?.scrollIntoView?.({ block: 'nearest' });
    mensajeRef.current?.focus();
  }, [resultado]);

  const pendiente = invitacion.status === 'enviada';
  // El contrato sólo entrega `enviada` y `aceptada` (las vigentes). Aquí se lee
  // como texto a propósito: si un servidor más nuevo manda otro estado, se
  // nombra y no se ofrece responder, en vez de caer en la rama de «aceptada».
  const estado: string = invitacion.status;
  const capacidad = invitacion.capabilityTitle?.trim() || 'Una capacidad de tu organización (sin título)';

  async function responder(respuesta: RespuestaAInvitacion) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(respuesta);
    setResultado(null);
    try {
      const r = await onResponder(invitacion, respuesta, nota.trim() || undefined);
      // Si la ficha dejó de leerse, este bloque ya no está: no hay nada que pintar.
      if (!montado.current) return;
      setConfirmando(false);
      if (r.aviso || r.error) setResultado(r);
      if (!r.error) setNota('');
    } finally {
      enVuelo.current = false;
      if (montado.current) setEnviando(null);
    }
  }

  return (
    <li className={styles.invitacion}>
      <p className={styles.estado}>
        <span className={styles.etiqueta}>Estado de la invitación:</span>{' '}
        <Badge status={tonoDe(invitacion.status)}>
          {receivedInvitationStatusLabel(invitacion.status)}
        </Badge>
      </p>

      <dl className={styles.datos}>
        <div className={styles.dato}>
          {/* «Te invitan por» se leía incompleto: ¿por qué medio, por qué
              motivo? Lo que va debajo es una capacidad de la propia
              organización, y el rótulo lo dice. */}
          <dt>Capacidad por la que te invitan</dt>
          <dd>{capacidad}</dd>
        </div>
        <div className={styles.dato}>
          <dt>{pendiente ? 'Se puede responder hasta' : 'El plazo para responder era'}</dt>
          <dd>
            <Fecha iso={invitacion.expiresAt} conHora={pendiente} />
          </dd>
        </div>
        <div className={styles.dato}>
          <dt>Enviada</dt>
          <dd>
            <Fecha iso={invitacion.sentAt} />
          </dd>
        </div>
        <div className={styles.dato}>
          <dt>Mensaje de {invita}</dt>
          <dd className={styles.textoLibre}>
            {invitacion.message?.trim() ? invitacion.message : 'No escribió ningún mensaje.'}
          </dd>
        </div>
        {/* NO SE DICE QUIÉN RESPONDIÓ NI DE QUIÉN ES LA NOTA: ver la cabecera. */}
        {!pendiente && invitacion.respondedAt && (
          <div className={styles.dato}>
            <dt>Respuesta registrada</dt>
            <dd>
              <Fecha iso={invitacion.respondedAt} />
            </dd>
          </div>
        )}
        {!pendiente && (
          <div className={styles.dato}>
            <dt>Nota registrada con la respuesta</dt>
            <dd className={styles.textoLibre}>
              {invitacion.responseNote?.trim()
                ? invitacion.responseNote
                : 'La respuesta se registró sin nota.'}
            </dd>
          </div>
        )}
      </dl>

      {resultado?.error && (
        <p ref={mensajeRef} tabIndex={-1} role="alert" className={styles.error}>
          {resultado.error}
        </p>
      )}
      {resultado?.aviso && !resultado.error && (
        <p ref={mensajeRef} tabIndex={-1} role="status" className={styles.aviso}>
          {resultado.aviso}
        </p>
      )}

      {pendiente ? (
        <form
          className={styles.respuesta}
          noValidate
          // Intro en un campo no responde por nadie: se responde con un botón.
          onSubmit={(e) => e.preventDefault()}
        >
          {/* «Nota», no «Nota para {invita}»: el rótulo no promete una entrega
              que hoy no ocurre. Ver QUIÉN LEE LA NOTA en la cabecera. */}
          <Textarea
            id={`${base}-nota`}
            label="Nota (opcional)"
            rows={3}
            value={nota}
            readOnly={enviando !== null}
            aria-describedby={`${base}-nota-quien`}
            onChange={(e) => setNota(e.target.value)}
          />
          {/* H-05 de ui-ux: la RESPUESTA primero. La pregunta es «quién la
              leerá», y lo primero que se lee es quién; el porqué y qué hacer
              van detrás. Antes empezaba por dónde queda guardada. */}
          <p id={`${base}-nota-quien`} className={styles.quienLoVe}>
            <strong>Quién leerá la nota:</strong> hoy, sólo las personas de{' '}
            {organizacion}, en esta ficha y mientras la invitación siga vigente.{' '}
            {invita} todavía no la ve en su pantalla, aunque queda guardada con su
            invitación. Si necesitas que la lea, escríbele por otro medio.
          </p>
          {/* Guardar ≠ publicar: quién lee lo que se va a enviar, antes de enviarlo. */}
          <p id={`${base}-quien`} className={styles.quienLoVe}>
            <strong>Quién verá tu respuesta:</strong> {invita}, que envió la
            invitación, verá en su desafío si {organizacion} la aceptó o la
            rechazó. También la ven las personas de {organizacion}. No se publica
            en ningún otro lugar.
          </p>
          <div className={styles.acciones}>
            <Button
              type="button"
              variant="primary"
              aria-describedby={`${base}-quien`}
              loading={enviando === 'aceptada'}
              disabled={enviando === 'rechazada'}
              onClick={() => void responder('aceptada')}
            >
              Aceptar la invitación
            </Button>
            <Button
              ref={botonRechazar}
              type="button"
              variant="secondary"
              aria-describedby={`${base}-quien`}
              // Los puntos suspensivos dicen a la vista que falta un paso; esto
              // se lo dice a quien no los ve: abre un diálogo, no rechaza.
              aria-haspopup="dialog"
              disabled={enviando !== null}
              onClick={() => setConfirmando(true)}
            >
              Rechazar…
            </Button>
          </div>
          <ConfirmarRechazoDeInvitacion
            open={confirmando}
            tituloDelDesafio={tituloDelDesafio}
            invita={invita}
            organizacion={organizacion}
            conNota={nota.trim() !== ''}
            enviando={enviando === 'rechazada'}
            onConfirmar={() => void responder('rechazada')}
            onCancelar={() => {
              setConfirmando(false);
              // El `<dialog>` nativo no garantiza la vuelta del foco.
              botonRechazar.current?.focus();
            }}
          />
        </form>
      ) : (
        <p className={styles.nota}>
          {estado === 'aceptada'
            ? `Figura como aceptada, y ${invita} lo ve así en su desafío. Sigues leyendo el desafío mientras esté publicado. No queda nada que responder aquí; si tu organización no la respondió, consúltalo con ${conPunto(invita)}`
            : estado === 'rechazada'
              ? 'Figura como rechazada. Esta invitación ya no admite respuesta.'
              : 'Esta invitación ya no admite respuesta.'}
        </p>
      )}
    </li>
  );
}

export function InvitacionesRecibidas({ invitaciones, ...resto }: Props) {
  const varias = invitaciones.length > 1;
  return (
    <section className={styles.seccion} aria-labelledby="invitacion-titulo">
      <h2 id="invitacion-titulo" className={styles.titulo}>
        {varias ? 'Las invitaciones de tu organización' : 'La invitación de tu organización'}
      </h2>
      {invitaciones.length === 0 ? (
        // No debería ocurrir: se lee POR una invitación vigente. Si ocurre, se dice.
        <p className={styles.nota}>
          El servidor no envió ninguna invitación vigente para este desafío. Vuelve
          a cargar la página; si sigue igual, consulta a {resto.invita}.
        </p>
      ) : (
        <ul className={styles.lista} aria-label="Invitaciones recibidas a este desafío">
          {invitaciones.map((inv) => (
            <Invitacion key={inv.id} invitacion={inv} {...resto} />
          ))}
        </ul>
      )}
    </section>
  );
}
