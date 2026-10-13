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
 * LA NOTA CRUZA DE ORGANIZACIÓN, y el texto junto al campo lo dice (Q-1 del
 * CONTRA, 13-10-2026). Contrastado con el API y con la 0089:
 *  · la RESPUESTA (aceptada o rechazada) llega a quien invita: es el
 *    `invitationStatus` de su lista de candidatos, y su pantalla lo pinta;
 *  · la NOTA se guarda en `collaboration_invitation.response_note`, una fila
 *    de la organización que invita. El dato es suyo: RLS se la deja leer y
 *    sale en la descarga de los datos de su organización
 *    (`GET /mi-organizacion/datos`; `inventario-organizacion.ts` sirve la tabla
 *    y sólo le quita `responded_by`). El supervisor lo dio por medido el 13-10;
 *    desde la web sólo se leyó el código;
 *  · su PANTALLA del desafío no la muestra: `MatchCandidate` no trae
 *    `responseNote` y no hay `GET` de invitaciones;
 *  · la invitada la relee en esta ficha (`receivedInvitations[].responseNote`)
 *    sólo mientras su invitación siga vigente: si rechaza, deja de leerla.
 *
 * Dos errores opuestos tuvo este texto. Primero prometía una entrega que la
 * pantalla de quien invita no hace («Nota para {quien invita}», «la verá»):
 * alguien daba por comunicado algo que no llegó. Al corregirlo pasó a decir
 * «hoy, sólo las personas de {tu organización}», que le hacía creer a quien
 * escribe que la nota no salía de casa. La verdad son las dos cosas: la otra
 * organización PUEDE leerla, y su pantalla del desafío TODAVÍA NO la muestra.
 * Por eso el campo se sigue llamando «Nota» y no «Nota para…», y por eso se le
 * dice a quien escribe que, si corre prisa, avise también por otro medio.
 *
 * TBD — decisión abierta #357, no de esta pantalla: quién debe leer la nota.
 * Si se decide entregarla en pantalla hace falta `invitationResponseNote` (y
 * `invitationRespondedAt`) en `MatchCandidate` —API y contrato— y pintarlos en
 * `ChallengeMatching`; si se decide que no cruce, hay que sacarla de la
 * descarga. En los dos casos este texto cambia con ello.
 *
 * ─────────────────────────────────── DE QUÉ LADO VINO LA RESPUESTA (C-3, P8)
 *
 * Hay dos manos sobre una invitación. La invitada la responde desde esta
 * ficha, y la organización que invita conserva su ruta para anotar la
 * respuesta que le dieron por otro medio (`ChallengeMatching`, sobre una
 * invitación todavía pendiente). Lo que aquí figura como aceptado pudo
 * escribirlo cualquiera de las dos, y la nota también.
 *
 * Desde el 13-10-2026 (concilio, P8) la invitación guarda de qué lado vino, la
 * base lo comprueba contra quien escribe, y el API lo entrega a las dos partes
 * en `respondedBy`. La pantalla lo dice:
 *
 *   invited   «La aceptó {su organización}», «Quién respondió: Tu
 *             organización», «Nota de tu organización».
 *   inviter   EL CASO QUE IMPORTA: la invitación figura aceptada sin que nadie
 *             de la organización invitada la haya aceptado en la plataforma.
 *             Se dice de frente, en un aviso con su rótulo escrito —no con un
 *             color—, y con quién aclararlo.
 *   sin dato  `null`, ausente (un API anterior: la web se despliega antes que
 *             él) o un código que esta web no conoce. No se sabe, y entonces
 *             se CALLA: «Figura como aceptada», sin atribuirla. Así estaba
 *             para todos los casos entre el 13-10 por la mañana y este cambio;
 *             antes de eso decía «{su organización} aceptó» de todas, que era
 *             afirmar un compromiso que quizá no tomó.
 *
 * Con `inviter` se dice «quien invita», el LADO, y no «{la organización dueña
 * del desafío} la registró»: quién gestiona el matching puede dejar de ser la
 * dueña (decisión del dueño del 13-10, #351), y el código de #343 no debe
 * darlo por hecho. El nombre de esa organización sí se da como a quién
 * consultar.
 *
 * NO SE NOMBRA A NINGUNA PERSONA. La base guarda quién fue; por el API no sale
 * por ninguna ruta, y la pantalla no tiene de dónde decirlo ni debe.
 *
 * NI SE OFRECE NADA NUEVO. Qué puede hacer la invitada ante una respuesta que
 * no dio —pedir que se retire, responder otra cosa— sigue sin decidir, igual
 * que si quien invita debe conservar esa ruta. La pantalla informa; no añade
 * ninguna acción.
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
import { ladoQueRespondio } from '@/services/ladoDeLaRespuesta';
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
  // De qué lado vino la respuesta, si se sabe. Sin respuesta no hay lado: una
  // pendiente no dice nada de quién respondió, traiga lo que traiga el campo.
  const lado = pendiente ? null : ladoQueRespondio(invitacion.respondedBy);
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
        {!pendiente && invitacion.respondedAt && (
          <div className={styles.dato}>
            <dt>Respuesta registrada</dt>
            <dd>
              <Fecha iso={invitacion.respondedAt} />
            </dd>
          </div>
        )}
        {/* DE QUÉ LADO VINO, cuando se sabe (ver la cabecera). El lado, nunca
            una persona. Sin el dato no hay fila: no se pinta «no se sabe». */}
        {lado && (
          <div className={styles.dato}>
            <dt>Quién respondió</dt>
            <dd>{lado === 'inviter' ? 'Quien invita, no tu organización' : 'Tu organización'}</dd>
          </div>
        )}
        {!pendiente && (
          <div className={styles.dato}>
            {/* La nota se escribe en el mismo acto que la respuesta: es de
                quien respondió. Sin saber quién fue, no se dice de quién es. */}
            <dt>
              {lado === 'inviter'
                ? 'Nota que dejó quien invita'
                : lado === 'invited'
                  ? 'Nota de tu organización'
                  : 'Nota registrada con la respuesta'}
            </dt>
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
          {/* «Nota», no «Nota para {invita}»: el rótulo no promete que se la
              entreguen en su pantalla, que hoy no ocurre. Quién la lee de
              verdad lo dice el párrafo de debajo, que es la descripción del
              campo. Ver QUIÉN LEE LA NOTA en la cabecera. */}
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
              leerá», y lo primero que se lee es quién; el dónde y qué hacer
              van detrás.
              Q-1 del CONTRA (13-10-2026): quien primero la lee es la OTRA
              organización. Hasta ese día decía «hoy, sólo las personas de
              {organizacion}», y la nota cruza: ver la cabecera. */}
          <p id={`${base}-nota-quien`} className={styles.quienLoVe}>
            <strong>Quién leerá la nota:</strong> {invita}, que te invitó, y las
            personas de {conPunto(organizacion)} La nota queda guardada con la
            invitación y sale en la descarga de los datos de {invita}, aunque su
            pantalla del desafío todavía no la muestra. Si necesitas que la lean
            pronto, escríbeles también por otro medio.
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
      ) : lado === 'inviter' && (estado === 'aceptada' || estado === 'rechazada') ? (
        // LA RESPUESTA NO ES DE ESTA ORGANIZACIÓN. Se dice con su rótulo
        // escrito, que es lo que la distingue; el borde sólo acompaña. No es un
        // `role="alert"`: no es algo que acabe de pasar, es lo que consta.
        <p className={styles.atribucion}>
          <strong>Respuesta registrada por quien invita.</strong>{' '}
          {estado === 'aceptada'
            ? `Figura como aceptada, pero no la aceptó nadie de ${organizacion}: la respuesta la registró quien invita. Sigues leyendo el desafío mientras esté publicado. Si no era lo acordado, consúltalo con ${conPunto(invita)}`
            : `Figura como rechazada: la registró quien invita, no tu organización. Esta invitación ya no admite respuesta. Si no era lo acordado, consúltalo con ${conPunto(invita)}`}
        </p>
      ) : (
        <p className={styles.nota}>
          {estado === 'aceptada'
            ? lado === 'invited'
              ? `La aceptó ${organizacion}, y ${invita} lo ve así en su desafío. Sigues leyendo el desafío mientras esté publicado. No queda nada que responder aquí.`
              : // Sin saber de qué lado vino, no se le atribuye a nadie.
                `Figura como aceptada, y ${invita} lo ve así en su desafío. Sigues leyendo el desafío mientras esté publicado. No queda nada que responder aquí; si tu organización no la respondió, consúltalo con ${conPunto(invita)}`
            : estado === 'rechazada'
              ? lado === 'invited'
                ? `La rechazó ${organizacion}. Esta invitación ya no admite respuesta.`
                : 'Figura como rechazada. Esta invitación ya no admite respuesta.'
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
