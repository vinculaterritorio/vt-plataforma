/**
 * Cargar un listado de organizaciones — la pantalla de la ingesta masiva.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * `POST /admin/organizations/import` existe desde el 19-09-2026 y hasta esta
 * pantalla sólo se podía usar con `curl`. Una ruta a la que nadie llega desde el
 * producto es exactamente lo que significa «demo»: el alta seguía siendo de una en
 * una, tecleando el nombre, y así no se abre un país.
 *
 * ──────────────────────────────────── EL ENSAYO NO ES UN PASO OPCIONAL: ES EL FLUJO
 *
 * Primero se lee el archivo y se PIDE EL INFORME sin escribir nada. Sólo si el
 * informe no trae ni una fila rechazada aparece el botón de aplicar. No es un
 * adorno de seguridad: el servidor rechaza la carga entera si hay una fila mala, así
 * que ofrecer «aplicar» antes de saberlo sería ofrecer un botón que va a fallar.
 *
 * Y la cuenta de lo que va a pasar se enseña ANTES: cuántas se crearían, cuántas ya
 * existen —volver a subir el mismo archivo es lo normal cuando se corrigen tres
 * filas— y cuántas se quedarían sin comuna, que es lo mismo que decir «fuera del
 * mapa».
 *
 * ────────────────────────────────────────── LAS FILAS MALAS, CON SU NÚMERO
 *
 * Quien corrige tiene la planilla abierta en una hoja de cálculo. Un informe que
 * dijera «12 filas con errores» le obliga a buscarlas una por una; por eso cada
 * rechazo viaja con el número de fila —la 1 es la primera de datos, como en Excel—
 * y el motivo en castellano.
 */
'use client';

import { useState } from 'react';
import { Button } from '@vt/ui';
import {
  importarOrganizaciones,
  type InformeDeImportacion,
} from '@/services/platform';
import styles from './ImportarOrganizaciones.module.css';

/** Lo que se enseña cuando aún no se ha elegido archivo. */
const PLANTILLA = 'nombre_legal,tipo,comuna';

export function ImportarOrganizaciones({
  alAplicar,
}: {
  /** Para que la tabla de arriba se entere de que ya no es la misma lista. */
  alAplicar?: () => void;
}) {
  const [csv, setCsv] = useState<string | null>(null);
  const [nombreArchivo, setNombreArchivo] = useState<string | null>(null);
  const [informe, setInforme] = useState<InformeDeImportacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const pedir = async (texto: string, aplicar: boolean) => {
    setOcupado(true);
    setError(null);
    try {
      const r = await importarOrganizaciones(texto, aplicar);
      setInforme(r);
      if (r.aplicado) alAplicar?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el listado.');
      setInforme(null);
    } finally {
      setOcupado(false);
    }
  };

  const rechazadas = informe?.veredictos.filter((v) => v.estado === 'rechazada') ?? [];
  /*
   * Aplicar sólo cuando el ensayo salió limpio Y hay algo que crear. Sin lo
   * segundo, un archivo cuyas filas ya existen todas ofrecería un botón que no
   * haría nada, y «no pasó nada» es indistinguible de «falló» para quien mira.
   */
  const sePuedeAplicar =
    informe !== null &&
    !informe.aplicado &&
    informe.problemas.length === 0 &&
    informe.rechazadas === 0 &&
    informe.nuevas > 0;

  return (
    <section className={styles.bloque} aria-labelledby="importar-titulo">
      <h2 id="importar-titulo" className={styles.titulo}>
        Cargar un listado
      </h2>
      <p className={styles.explica}>
        Un archivo CSV con una organización por línea. La primera línea son las
        cabeceras: <code>{PLANTILLA}</code>. La comuna es opcional, pero sin ella la
        organización no aparece en el mapa.
      </p>
      {/*
        Esto NO sobra. La columna aceptaba sólo el código de 5 dígitos, y nadie se
        sabe los 346: quien no lo supiera daba por imposible la carga con territorio
        o subía el archivo sin comuna. Decir que vale el nombre es la mitad de la
        función; la otra mitad es que se cumpla, y se cumple.
      */}
      <p className={styles.explica}>
        En la columna <code>comuna</code> puedes escribir el <strong>nombre</strong>
        {' '}—«Chillán», «los angeles»: dan igual las tildes y las mayúsculas— o su
        código de 5 dígitos. Lo que no se hace es adivinar: si un nombre no está en
        el catálogo del Estado, esa fila se rechaza y se dice cuál era.
      </p>

      <label className={styles.archivo}>
        <span className={styles.archivoTexto}>
          {nombreArchivo ?? 'Elige el archivo…'}
        </span>
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          className={styles.archivoInput}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setNombreArchivo(f.name);
            setInforme(null);
            setError(null);
            const texto = await f.text();
            setCsv(texto);
            // El ensayo sale solo: es el paso que dice qué pasaría, y hacerlo
            // pedir un clic más sólo invita a saltárselo.
            await pedir(texto, false);
          }}
        />
      </label>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {informe && (
        <div className={styles.informe} role="status">
          {informe.problemas.length > 0 ? (
            <>
              <p className={styles.problema}>
                No se leyó ninguna fila. El archivo tiene un problema de forma:
              </p>
              <ul className={styles.motivos}>
                {informe.problemas.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className={styles.resumen}>
                {informe.aplicado ? 'Se cargaron' : 'Se cargarían'}{' '}
                <strong>{informe.nuevas}</strong> de <strong>{informe.leidas}</strong>{' '}
                filas leídas
                {informe.yaExistian > 0 && (
                  <>
                    {' · '}
                    <strong>{informe.yaExistian}</strong> ya existían y no se tocan
                  </>
                )}
                {informe.rechazadas > 0 && (
                  <>
                    {' · '}
                    <strong>{informe.rechazadas}</strong> con errores
                  </>
                )}
                .
              </p>

              {/*
                * Se dice aunque no sea un error, porque es la diferencia entre estar
                * en el producto y estar en el mapa. Callarlo deja que alguien cargue
                * el país entero y no entienda por qué la coropleta sigue vacía.
                */}
              {informe.sinTerritorio > 0 && (
                <p className={styles.aviso}>
                  {informe.sinTerritorio}{' '}
                  {informe.sinTerritorio === 1 ? 'quedaría' : 'quedarían'} sin comuna,
                  o sea fuera del mapa. Se {informe.sinTerritorio === 1 ? 'le' : 'les'}{' '}
                  puede asignar después desde su ficha.
                </p>
              )}

              {informe.rechazadas > 0 && (
                <>
                  <p className={styles.problema}>
                    Con una sola fila con errores no se carga ninguna. Corrige estas y
                    vuelve a subir el archivo:
                  </p>
                  <table className={styles.tabla}>
                    <thead>
                      <tr>
                        <th scope="col">Fila</th>
                        <th scope="col">Nombre</th>
                        <th scope="col">Qué pasa</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rechazadas.map((v) => (
                        <tr key={v.fila.numero}>
                          <td data-label="Fila">{v.fila.numero}</td>
                          <td data-label="Nombre">{v.fila.nombreLegal || '—'}</td>
                          <td data-label="Qué pasa">{v.motivo}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </>
          )}

          {sePuedeAplicar && csv && (
            <div className={styles.acciones}>
              <Button
                type="button"
                loading={ocupado}
                onClick={() => pedir(csv, true)}
              >
                Cargar las {informe.nuevas}
              </Button>
            </div>
          )}

          {informe.aplicado && (
            <p className={styles.hecho}>
              Hecho. Quedan dadas de alta y sin membresías: dar de alta una
              institución no mete a nadie dentro.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
