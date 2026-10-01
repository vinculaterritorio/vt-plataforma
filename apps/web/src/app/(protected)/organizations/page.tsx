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
 *
 * ──────────────────────────────── POR QUÉ DEJÓ DE SER UNA LISTA DE ENLACES
 *
 * Hasta el 14-09-2026 esto era un `<ul>` de `<Link>` con la clase `.caption`
 * —la de los pies de campo— prestada de la pantalla de detalle de necesidad. En
 * pantalla eran viñetas con texto azul subrayado: la forma que tiene una lista
 * de decir «esto es un índice de documentos», no «esto es el directorio de
 * organizaciones con las que puedes trabajar». El dueño lo señaló mirando
 * producción, y tenía razón.
 *
 * Ahora usa la misma tabla que `NeedsList` y `ProjectsList` —fila con área de
 * pulsación de verdad, enlace real en la celda de título (nunca `onclick` sobre
 * el `<tr>`), y en móvil la propia hoja la convierte en tarjetas—. No se
 * inventa una quinta plantilla: se consume la que ya existe.
 *
 * UNA SOLA COLUMNA, Y ES A PROPÓSITO. `GET /organizations` devuelve `id` y
 * `legalName`, nada más —verificado contra la API en marcha—. Añadir «Tipo» o
 * «Territorio» exigiría que el endpoint los emitiera; inventarlos en el cliente
 * sería dato fabricado. La bajada ya lo dice con todas las letras.
 */

'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { ListaCortada } from '@/components/ListaCortada';
import { ListFilters } from '@/components/ListFilters';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { Button, EmptyState, Input } from '@vt/ui';
import {
  listarDirectorio,
  type OrganizationOption,
} from '@/services/organizations';
import styles from '../needs/page.module.css';
// La plantilla de listado de la casa: `.filtros`, `.recuento`, `.table`,
// `.titleLink`, `.error`. La misma que consume `ProjectsList`.
import lista from '@/components/NeedsList.module.css';

/** El mismo tope que impone el API. Repetirlo aquí es para poder AVISAR. */
const TOPE_DEL_API = 50;

/*
 * Lo más corto que se acepta buscar aquí, y por qué existe esta constante.
 *
 * Desde que el directorio busca por índice GIN, un texto más corto no acota a
 * «todo» sino a NADA: el API responde `WHERE false`. Preguntar igual y enseñar
 * el cero le hacía decir a la pantalla «no hay ninguna que contenga «u»» cuando
 * hay cuatro y nadie había buscado. Así que por debajo de esto NO se pregunta:
 * se dice qué falta. Es el mismo mínimo del buscador global y la misma frase que
 * usa el selector de persona sustituta.
 */
const MINIMO_DEL_BUSCADOR = 2;

export default function OrganizationsDirectoryPage() {
  const [filas, setFilas] = useState<OrganizationOption[]>([]);
  // `null` = no consta. No es cero, y no se pinta como si lo fuera.
  const [total, setTotal] = useState<number | null>(null);
  const [texto, setTexto] = useState('');
  const [consulta, setConsulta] = useState('');
  // Texto escrito pero demasiado corto para buscar: no se pregunta, se explica.
  const [muyCorto, setMuyCorto] = useState(false);
  const [loading, setLoading] = useState(true);
  /**
   * La consulta falló. Es una RAMA, no un aviso encima de la lista (#310):
   * antes se pintaban a la vez «no se pudo cargar» y «el directorio del
   * ecosistema está vacío», y la segunda frase era falsa.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  /** Sube con «Reintentar»: vuelve a lanzar la misma consulta. */
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const d = await listarDirectorio(
          consulta ? { q: consulta, limite: TOPE_DEL_API } : { limite: TOPE_DEL_API },
        );
        setFilas(d.filas);
        setTotal(d.total);
        setFallo(null);
      } catch (err) {
        setFallo({ detalle: detalleDelFallo(err) });
      } finally {
        setLoading(false);
      }
    })();
  }, [consulta, intento]);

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

      {/*
        * La barra de filtros compartida. Antes era `lista.filtros`, que alinea
        * al CENTRO: el campo lleva su etiqueta encima y el botón no, así que
        * «Buscar» quedaba a media altura del campo en vez de sobre su misma
        * línea. Es literalmente lo que el dueño señaló mirando producción.
        */}
      <ListFilters
        etiqueta="Buscar en el directorio"
        onSubmit={(e) => {
          e.preventDefault();
          const limpio = texto.trim();
          if (limpio.length > 0 && limpio.length < MINIMO_DEL_BUSCADOR) {
            setMuyCorto(true);
            return; // no se pregunta: el API respondería cero y la pantalla mentiría
          }
          setMuyCorto(false);
          setConsulta(limpio);
        }}
        acciones={
          <Button type="submit" variant="secondary">
            Buscar
          </Button>
        }
      >
        <Input
          id="org-buscar"
          label="Buscar por nombre"
          type="search"
          size="compact"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </ListFilters>

      {muyCorto && (
        <p role="status" className={lista.recuento}>
          Escribe al menos dos letras del nombre para buscar.
        </p>
      )}

      {/* Rama única: cargando / fallo / vacío / datos. Nunca dos a la vez. */}
      {loading ? (
        <Cargando>Cargando organizaciones…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudo cargar el directorio de organizaciones."
          detalle={fallo.detalle}
          onReintentar={() => setIntento((n) => n + 1)}
        />
      ) : filas.length === 0 ? (
        /*
         * El vacío distingue los dos casos, porque la salida no es la misma:
         * con búsqueda puesta, lo que hay que hacer es cambiarla; sin búsqueda,
         * el directorio está realmente vacío y no hay nada que la persona pueda
         * hacer desde aquí. Dar de alta una organización es capacidad de
         * plataforma (C-16), así que NO se ofrece un botón: un llamado a la
         * acción que termina en 403 es el defecto que esta pantalla evita.
         */
        <EmptyState
          headingLevel={2}
          icon={<Building2 aria-hidden="true" focusable="false" />}
          title={
            consulta
              ? 'Ninguna organización coincide con esa búsqueda'
              : 'El directorio del ecosistema está vacío'
          }
          description={
            consulta
              ? `Ninguna organización tiene «${consulta}» entre las palabras de su nombre legal, ni empieza por ahí. El buscador va por palabras completas o por su comienzo, no por trozos sueltos dentro de una palabra: prueba con otra palabra del nombre.`
              : 'Todavía no hay ninguna organización dada de alta. Las da de alta quien administra la plataforma; en cuanto exista la primera, aparecerá aquí.'
          }
        >
          {consulta && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setTexto('');
                setConsulta('');
              }}
            >
              Ver todas
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <p className={lista.recuento}>
            {filas.length === 1
              ? '1 organización'
              : `${filas.length} organizaciones`}
          </p>
          <div className={lista.list}>
            <table className={lista.table}>
              <thead>
                <tr>
                  <th scope="col">Organización</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((o) => (
                  <tr key={o.id}>
                    <td data-label="Organización">
                      {/* El enlace va DENTRO de la celda de título y es un
                          enlace de verdad. Nunca `onclick` sobre el `<tr>`. */}
                      <Link className={lista.titleLink} href={`/organizations/${o.id}`}>
                        {o.legalName}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
