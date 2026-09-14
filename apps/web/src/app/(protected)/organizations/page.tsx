/**
 * Directorio de organizaciones del ecosistema.
 *
 * `GET /organizations` existía desde que M05 necesitó elegir una contraparte
 * (`services/organizations.ts`) y sólo lo llamaba un selector dentro de la ficha
 * de un proyecto: no había ninguna pantalla donde se pudiera ver quién participa
 * en el ecosistema sin ser administrador de plataforma.
 *
 * Existe aquí porque VT-M13-RF-005 la necesita: «matching con empresas» no es
 * operable si no hay forma de llegar a la ficha de una empresa. Es la misma
 * razón por la que nació el endpoint —una pantalla que pide un uuid escrito a
 * mano no es una pantalla—.
 *
 * El endpoint corta en 50 filas y no pagina (`MAXIMO` en
 * organizations.controller.ts). Por eso hay buscador y por eso el corte se dice
 * en la pantalla: una lista truncada en silencio hace creer que el ecosistema
 * tiene 50 organizaciones.
 */

'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { ListaCortada } from '@/components/ListaCortada';
import Link from 'next/link';
import { Button, Input } from '@vt/ui';
import {
  listarDirectorio,
  type OrganizationOption,
} from '@/services/organizations';
import styles from '../needs/page.module.css';
import lista from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';
// `needs/page.module.css` NO tiene `.subtitle` —lo usan otras pantallas y
// resuelve a `undefined`, sin clase—, así que el buscador reutiliza el de
// ChallengeMatching, que sí existe y ya alinea campo y botón.
import propio from '@/components/ChallengeMatching.module.css';

/** El mismo tope que impone el API. Repetirlo aquí es para poder AVISAR. */
const TOPE_DEL_API = 50;

export default function OrganizationsDirectoryPage() {
  const [filas, setFilas] = useState<OrganizationOption[]>([]);
  // `null` = no consta. No es cero, y no se pinta como si lo fuera.
  const [total, setTotal] = useState<number | null>(null);
  const [texto, setTexto] = useState('');
  const [consulta, setConsulta] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const d = await listarDirectorio(
          consulta ? { q: consulta, limite: TOPE_DEL_API } : { limite: TOPE_DEL_API },
        );
        setFilas(d.filas);
        setTotal(d.total);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar el directorio.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [consulta]);

  return (
    <div className={styles.page}>
      {/*
        * Sin línea de sitio, y es deliberado: este directorio NO pertenece a una
        * organización —es la única pantalla del producto que mira el ecosistema
        * entero—. Escribir «UnACh · Organizaciones» prometería un alcance que la
        * pantalla no tiene.
        */}
      <PageHeader
        titulo="Organizaciones"
        bajada="Quién participa en el ecosistema. Nombre legal y nada más: lo que cada organización tiene dentro sigue siendo suyo."
      />

      <form
        className={propio.buscador}
        onSubmit={(e) => {
          e.preventDefault();
          setConsulta(texto.trim());
        }}
      >
        <Input
          id="org-buscar"
          label="Buscar por nombre"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {error && (
        <div className={lista.error} role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className={styles.loading}>Cargando organizaciones…</div>
      ) : filas.length === 0 ? (
        <p className={formStyles.caption}>
          No hay ninguna organización que coincida.
        </p>
      ) : (
        <>
          <ul>
            {filas.map((o) => (
              <li key={o.id} className={formStyles.caption}>
                <Link href={`/organizations/${o.id}`}>{o.legalName}</Link>
              </li>
            ))}
          </ul>
          {/* Mismo aviso que el resto de la aplicación, con la salida que ESTA
              pantalla sí tiene. Antes llevaba su propia redacción —«el listado
              corta en 50»— y eran dos formas de decir lo mismo en sitios
              distintos. La pista se conserva porque aquí no es adorno: es lo
              único que puede hacer quien no encuentra su organización. */}
          <ListaCortada
            mostradas={filas.length}
            total={total}
            tope={TOPE_DEL_API}
            sugerencia="Si la que buscas no está, búscala por nombre."
          />
        </>
      )}
    </div>
  );
}
