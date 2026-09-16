/**
 * «No puedes desde aquí, pero sí desde allá».
 *
 * ─────────────────────────────────────────────── POR QUÉ EXISTE ESTE COMPONENTE
 *
 * Medido el 09-09-2026 recorriendo el producto con una sesión de verdad. María
 * Fuentes tiene TRES contextos: representante empresarial en la Universidad
 * Adventista, gestora institucional en la MISMA universidad, y gestora regional
 * en la Secretaría Técnica de Ñuble. Con el primero activo, la pantalla de
 * membresías le decía:
 *
 *     «Tu rol no permite administrar membresías.
 *      Pídeselo a un gestor de Universidad Adventista de Chile.»
 *
 * Ella ES la gestora de esa universidad. La interfaz la mandaba a pedirse
 * permiso a sí misma, y el camino que sí funciona —cambiar de contexto, un
 * clic— no aparecía por ningún sitio.
 *
 * Es la misma familia que el aviso de lista cortada: **la ausencia de
 * información se lee como información**. «No puedes» se entiende como «nadie
 * con tu cuenta puede», que es falso, y manda a la persona a un callejón.
 *
 * ──────────────────────────────────────────────────────── LOS TRES ESTADOS
 *
 * Se pintan los tres a propósito, y el tercero es el que suele faltar:
 *
 *   · **algún contexto lo permite** — se dice cuál, con su rol y su
 *     organización, y se ofrece ir. Es la única salida real;
 *   · **ninguno lo permite** — se dice también, porque cerrar la puerta con
 *     claridad ahorra la búsqueda. Aquí sí toca pedírselo a alguien;
 *   · **no se pudo comprobar** — si `/contexts` falla, NO se afirma que no hay
 *     ninguno. Sería el mismo defecto de `.catch(() => [])`: un fallo
 *     disfrazado de buena noticia. Se dice que no se sabe.
 *
 * Y mientras se comprueba no se afirma nada: un «ninguno» que aparece medio
 * segundo y luego se desmiente es peor que esperar.
 *
 * ─────────────────────────────────────────────────────── LO QUE NO HACE
 *
 * No sustituye al control: el guard del API sigue siendo quien decide, y esto
 * es cortesía de interfaz. Y NO se pone en las pantallas de administración de
 * plataforma —`/admin/users`, `/admin/dashboard`—, porque ahí no hay contexto
 * que valga: ser administrador de plataforma no es una membresía y ningún
 * cambio de contexto lo consigue. Ofrecer una salida que no existe sería
 * cambiar una mentira por otra.
 */
'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
import { getContexts, type ContextOption } from '@/services/session';
import { getRoleLabel } from '@/services/roles';
import { Button } from '@vt/ui';
import styles from './OtroContextoLoPermite.module.css';

interface OtroContextoLoPermiteProps {
  /** Los roles del catálogo que sí pueden hacerlo. */
  rolesQuePermiten: readonly string[];
  /** Qué es lo que no se puede hacer, en infinitivo: «administrar membresías». */
  accion: string;
}

/** `undefined` es «todavía no se sabe»; `null` es «no se pudo averiguar». */
type Contextos = ContextOption[] | null | undefined;

export function OtroContextoLoPermite({
  rolesQuePermiten,
  accion,
}: OtroContextoLoPermiteProps) {
  const { session, activateContext } = useSession();
  const [contextos, setContextos] = useState<Contextos>(undefined);
  const [yendoA, setYendoA] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    getContexts()
      .then((cs) => vigente && setContextos(cs))
      // `null` y no `[]`: no se sabe, que no es lo mismo que no hay.
      .catch(() => vigente && setContextos(null));
    return () => {
      vigente = false;
    };
  }, []);

  if (contextos === undefined) return null;

  if (contextos === null) {
    return (
      <p className={styles.aviso} role="status">
        No se pudo comprobar si alguno de tus otros contextos permite {accion}.
      </p>
    );
  }

  const activo = session?.activeContext?.membershipId;
  const sirven = contextos.filter(
    (c) => c.membershipId !== activo && rolesQuePermiten.includes(c.role),
  );

  if (sirven.length === 0) {
    return (
      <p className={styles.aviso} role="status">
        Ninguno de tus contextos permite {accion}.
      </p>
    );
  }

  return (
    <div className={styles.aviso} role="status">
      <p className={styles.texto}>
        Sí puedes {accion} desde {sirven.length === 1 ? 'otro contexto tuyo' : 'otros contextos tuyos'}:
      </p>
      <ul className={styles.lista}>
        {sirven.map((c) => (
          <li key={c.membershipId}>
            <Button
              variant="secondary"
              size="compact"
              loading={yendoA === c.membershipId}
              disabled={yendoA !== null}
              onClick={async () => {
                setFallo(null);
                setYendoA(c.membershipId);
                try {
                  await activateContext(c.membershipId);
                } catch (e) {
                  // Si el cambio falla se DICE. Dejar el botón como si nada
                  // sería la tercera versión del mismo defecto.
                  setFallo(
                    e instanceof Error ? e.message : 'No se pudo cambiar de contexto.',
                  );
                  setYendoA(null);
                }
              }}
            >
              {getRoleLabel(c.role)} en {c.organizationName}
            </Button>
          </li>
        ))}
      </ul>
      {fallo && (
        <p className={styles.fallo} role="alert">
          {fallo}
        </p>
      )}
    </div>
  );
}
