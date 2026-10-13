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
 * QUÉ HACER depende de si queda algo que elegir, y de quién lo lee:
 *
 *   · con otras membresías activas se ofrece el selector, el mismo de la barra;
 *   · sin ninguna, mandar a «elegir» sería una instrucción que no se puede
 *     cumplir: se dice a quién pedir acceso, que es la administración de la
 *     plataforma (L-196: nadie más da membresías);
 *   · sin ninguna y siendo ELLA quien administra la plataforma (H8 del CONTRA
 *     de #337), «pide a quien administra la plataforma» es mandarla a pedírselo
 *     a sí misma. A ella se le dice lo que sí puede hacer —sus pantallas de
 *     Administración no necesitan contexto— y adónde ir si quiere trabajar
 *     dentro de una organización: el directorio de personas, con un enlace de
 *     verdad. Y no como alerta: no hay nada roto que tenga que arreglar ya, y
 *     para ella estar sin contexto es lo normal. Es información (`status`).
 *
 * Quien NUNCA activó un contexto no ve este aviso: no ha perdido nada, sólo
 * elige, y eso ya se lo dice cada pantalla.
 *
 * Se puede cerrar. Vuelve a salir si el motivo cambia, y desaparece solo en
 * cuanto hay un contexto activo. NO recuerda que se cerró: en la carga
 * siguiente vuelve a salir mientras el servidor siga diciendo lo mismo.
 * Recordarlo pide guardar algo en el navegador ligado a la persona, y eso es
 * una decisión que este componente no toma.
 *
 * EL TÍTULO NO ES UN ENCABEZADO (`headingLevel="none"`). El aviso se pinta en
 * el `Shell` ANTES del contenido, es decir, antes del `<h1>` de la página: con
 * un `h2` quedaba un apartado por delante del título de la pantalla. `axe` no
 * lo marcaba; lo afirma `AvisoDeUltimoContexto.test.tsx`.
 *
 * Úsalo cuando: la sesión está sin contexto porque el último no se abrió al
 * llegar, o porque la pantalla perdió el que tenía.
 * No lo uses para: «todavía no has elegido» (lo dice la pantalla), ni para lo
 * que el ingreso no pudo hacer (`AvisoDeIngreso`).
 */

'use client';

import Link from 'next/link';
import { Alert, buttonLinkProps } from '@vt/ui';
import { useSession, type MotivoSinAbrir } from '@/contexts/SessionContext';

interface Texto {
  titulo: string;
  /** Con otros contextos que elegir. */
  conOtros: string;
  /** Sin ninguno: no se manda a elegir lo que no existe. */
  sinOtros: string;
  /** Sin ninguno, y quien lo lee administra la plataforma: no se la manda a pedírselo a sí misma. */
  sinOtrosEnPlataforma: string;
}

/** Lo que sí puede hacer quien administra la plataforma sin membresías, y qué le falta para lo otro. */
const EN_PLATAFORMA =
  'Las pantallas de Administración no necesitan contexto; para trabajar dentro de una organización hace falta una membresía en ella, que se asigna desde el directorio de personas.';

export const TEXTOS: Record<MotivoSinAbrir, Texto> = {
  'ya-no-disponible': {
    titulo: 'Tu último contexto ya no está disponible',
    conOtros:
      'La membresía con la que trabajaste la última vez ya no está vigente, así que no abrimos ningún contexto por ti. Elige con cuál quieres trabajar ahora.',
    sinOtros:
      'La membresía con la que trabajaste la última vez ya no está vigente y no tienes otra activa. Pide a quien administra la plataforma que te dé acceso a una organización.',
    sinOtrosEnPlataforma: `La membresía con la que trabajaste la última vez ya no está vigente y no tienes otra activa. ${EN_PLATAFORMA}`,
  },
  'no-se-pudo-abrir': {
    titulo: 'No pudimos abrir tu último contexto',
    conOtros:
      'Algo falló al abrirlo y no entramos a ningún contexto por ti. Elige con cuál quieres trabajar; si se repite, recarga la página.',
    sinOtros:
      'Algo falló al abrirlo y no entramos a ningún contexto por ti. Recarga la página; si se repite, avisa a quien administra la plataforma.',
    sinOtrosEnPlataforma: `Algo falló al abrirlo y no entramos a ningún contexto por ti. ${EN_PLATAFORMA}`,
  },
  'contexto-perdido': {
    titulo: 'El contexto en el que estabas ya no está disponible',
    conOtros:
      'La membresía con la que estabas trabajando dejó de estar vigente, así que esta pantalla quedó sin contexto y no abrimos otro por ti. Elige con cuál quieres seguir.',
    sinOtros:
      'La membresía con la que estabas trabajando dejó de estar vigente y no tienes otra activa. Pide a quien administra la plataforma que te dé acceso a una organización.',
    sinOtrosEnPlataforma: `La membresía con la que estabas trabajando dejó de estar vigente y no tienes otra activa. ${EN_PLATAFORMA}`,
  },
};

/** Donde se asignan membresías: el directorio de personas de la administración. */
const DIRECTORIO_DE_PERSONAS = '/admin/users';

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

  // H8: `platformAdmin` lo emite el servidor en la sesión; no es un rol.
  if (!hayOtros && session?.platformAdmin === true) {
    return (
      <Alert
        key={motivo}
        variant="info"
        role="status"
        headingLevel="none"
        title={texto.titulo}
        description={texto.sinOtrosEnPlataforma}
        dismissible
      >
        {/* Enlace y no botón: LLEVA a otra pantalla. El `div` evita que la
            columna del aviso lo estire a todo el ancho. */}
        <div>
          <Link href={DIRECTORIO_DE_PERSONAS} {...buttonLinkProps({ variant: 'tertiary' })}>
            Ir al directorio de personas
          </Link>
        </div>
      </Alert>
    );
  }

  return (
    <Alert
      // Otro motivo es otro aviso: si se cerró el anterior, éste vuelve a salir.
      key={motivo}
      variant="warning"
      role="alert"
      // Va ANTES del `<h1>` de la página: su título no puede ser un encabezado.
      headingLevel="none"
      title={texto.titulo}
      description={hayOtros ? texto.conOtros : texto.sinOtros}
      {...(hayOtros ? { action: { label: 'Elegir contexto', onClick: onElegir } } : {})}
      dismissible
    />
  );
}
