/**
 * AvisoDeUltimoContexto — por qué la aplicación NO abrió sola el último
 * contexto, dicho a la persona (#337).
 *
 * Al llegar sin contexto la aplicación abre el último que la persona usó, y
 * mientras lo hace dice «Abriendo tu último contexto…». Cuando NO lo abre por
 * algo que le pasó a ESE contexto, callar deja a la persona delante de «Elige
 * un contexto» sin saber por qué hoy no entró donde siempre. Y abrir otro en
 * su lugar —otra membresía de la misma organización— es el defecto que cerró
 * #337: se entraba con un rol que nadie había elegido.
 *
 * Tres motivos, los tres decididos por lo que contesta el servidor:
 *
 *   · al llegar, la membresía con la que trabajó la última vez ya no está
 *     vigente (revocada, suspendida o vencida);
 *   · al llegar, estaba disponible y abrirla falló;
 *   · a mitad de sesión, la membresía en la que ESTABA dejó de estar vigente.
 *     Ahí no se habla de «tu último contexto» —puede ser otro, usado en otra
 *     sesión, y seguir disponible—: se dice lo que le pasó a esta pantalla, y
 *     que no se abrió otro.
 *
 * QUÉ HACER depende de si queda algo que elegir: con otras membresías activas
 * se ofrece el selector, el mismo de la barra; sin ninguna, mandar a «elegir»
 * sería una instrucción que no se puede cumplir, y se dice a quién pedir acceso.
 *
 * Quien NUNCA activó un contexto no ve este aviso: no ha perdido nada, sólo
 * elige, y eso ya se lo dice cada pantalla.
 *
 * Se puede cerrar: quien administra la plataforma trabaja sin contexto en sus
 * pantallas y no tiene por qué llevarlo delante. Vuelve a salir si el motivo
 * cambia, y desaparece solo en cuanto hay un contexto activo.
 *
 * Úsalo cuando: la sesión está sin contexto porque el último no se abrió.
 * No lo uses para: «todavía no has elegido» (lo dice la pantalla), ni para lo
 * que el ingreso no pudo hacer (`AvisoDeIngreso`).
 */

'use client';

import { Alert } from '@vt/ui';
import { useSession, type MotivoSinAbrir } from '@/contexts/SessionContext';

interface Texto {
  titulo: string;
  /** Con otros contextos que elegir. */
  conOtros: string;
  /** Sin ninguno: no se manda a elegir lo que no existe. */
  sinOtros: string;
}

export const TEXTOS: Record<MotivoSinAbrir, Texto> = {
  'ya-no-disponible': {
    titulo: 'Tu último contexto ya no está disponible',
    conOtros:
      'La membresía con la que trabajaste la última vez ya no está vigente, así que no abrimos ningún contexto por ti. Elige con cuál quieres trabajar ahora.',
    sinOtros:
      'La membresía con la que trabajaste la última vez ya no está vigente y no tienes otra activa. Pide a quien administra la plataforma que te dé acceso a una organización.',
  },
  'no-se-pudo-abrir': {
    titulo: 'No pudimos abrir tu último contexto',
    conOtros:
      'Algo falló al abrirlo y no entramos a ningún contexto por ti. Elige con cuál quieres trabajar; si se repite, recarga la página.',
    sinOtros:
      'Algo falló al abrirlo y no entramos a ningún contexto por ti. Recarga la página; si se repite, avisa a quien administra la plataforma.',
  },
  'contexto-perdido': {
    titulo: 'El contexto en el que estabas ya no está disponible',
    conOtros:
      'La membresía con la que estabas trabajando dejó de estar vigente, así que esta pantalla quedó sin contexto y no abrimos otro por ti. Elige con cuál quieres seguir.',
    sinOtros:
      'La membresía con la que estabas trabajando dejó de estar vigente y no tienes otra activa. Pide a quien administra la plataforma que te dé acceso a una organización.',
  },
};

interface AvisoDeUltimoContextoProps {
  /** Abre el selector de contexto: el mismo que el chip de la barra. */
  onElegir: () => void;
}

export function AvisoDeUltimoContexto({ onElegir }: AvisoDeUltimoContextoProps) {
  const { session, ultimoContextoSinAbrir: motivo } = useSession();
  if (!motivo) return null;

  const texto = TEXTOS[motivo];
  // El conteo lo da el servidor. Sólo un CERO dicho por él quita la acción: si
  // no viene, no se afirma que no haya nada que elegir.
  const hayOtros = session?.availableContexts !== 0;

  return (
    <Alert
      // Otro motivo es otro aviso: si se cerró el anterior, éste vuelve a salir.
      key={motivo}
      variant="warning"
      role="alert"
      headingLevel={2}
      title={texto.titulo}
      description={hayOtros ? texto.conOtros : texto.sinOtros}
      {...(hayOtros ? { action: { label: 'Elegir contexto', onClick: onElegir } } : {})}
      dismissible
    />
  );
}
