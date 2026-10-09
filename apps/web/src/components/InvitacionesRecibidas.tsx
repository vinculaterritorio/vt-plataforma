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
 * en texto quién va a leer la respuesta y la nota.
 *
 * ─────────────────────────────────────────────── ACEPTAR Y RECHAZAR NO PESAN IGUAL
 *
 * Aceptar es un clic. Rechazar no se deshace desde aquí y puede dejar a la
 * organización sin leer el desafío: pasa por `ConfirmarRechazoDeInvitacion`.
 *
 * Un envío a la vez: el candado es un `ref`, no el estado, porque dos clics
 * del mismo gesto llegan antes de que React vuelva a pintar.
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Button, Textarea } from '@vt/ui';
import type { ReceivedInvitation } from '@/services/challenges';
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

const ESTADO: Record<string, { texto: string; tono: 'warning' | 'success' }> = {
  enviada: { texto: 'Por responder', tono: 'warning' },
  aceptada: { texto: 'Aceptada', tono: 'success' },
};

/** Día y hora, en castellano de Chile. El valor de máquina va en `dateTime`. */
function Fecha({ iso }: { iso: string }) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return <span>{iso}</span>;
  return (
    <time dateTime={iso}>
      {d.toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })}
    </time>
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
  const estado = ESTADO[invitacion.status] ?? { texto: invitacion.status, tono: 'warning' as const };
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
        <Badge status={estado.tono}>{estado.texto}</Badge>
      </p>

      <dl className={styles.datos}>
        <div className={styles.dato}>
          <dt>Te invitan por</dt>
          <dd>{capacidad}</dd>
        </div>
        <div className={styles.dato}>
          <dt>{pendiente ? 'Se puede responder hasta' : 'El plazo para responder era'}</dt>
          <dd>
            <Fecha iso={invitacion.expiresAt} />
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
            <dt>Respondida</dt>
            <dd>
              <Fecha iso={invitacion.respondedAt} />
            </dd>
          </div>
        )}
        {!pendiente && (
          <div className={styles.dato}>
            <dt>Nota de tu organización</dt>
            <dd className={styles.textoLibre}>
              {invitacion.responseNote?.trim() ? invitacion.responseNote : 'Se respondió sin nota.'}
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
          <Textarea
            id={`${base}-nota`}
            label={`Nota para ${invita} (opcional)`}
            rows={3}
            value={nota}
            readOnly={enviando !== null}
            onChange={(e) => setNota(e.target.value)}
          />
          {/* Guardar ≠ publicar: quién lee lo que se va a enviar, antes de enviarlo. */}
          <p id={`${base}-quien`} className={styles.quienLoVe}>
            <strong>Quién verá tu respuesta:</strong> {invita}, que envió la
            invitación, y las personas de {organizacion}. La respuesta y la nota no
            se publican en ningún otro lugar.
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
          {invitacion.status === 'aceptada'
            ? `${organizacion} aceptó esta invitación y ${invita} lo ve. Sigues leyendo el desafío mientras esté publicado. No queda nada que responder aquí.`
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
