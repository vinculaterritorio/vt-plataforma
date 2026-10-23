/**
 * La carga por archivo del canal territorial (#005, US3, T023).
 *
 * Quien tiene el mandato del piloto sube aquí la planilla del diagnóstico: una
 * fila por necesidad, las mismas columnas del formulario (carga.md). La página
 * NO decide quién puede cargar: monta con contexto activo, y lo que cada
 * sesión puede hacer lo dice el servidor —sin mandato el POST y el informe
 * responden 404 indistinguible y la pantalla lo muestra como lo que es: un
 * error, sin fugar que el canal existe. Mismo criterio que `validacion`
 * (T017): la decisión vive en la base (canal_validador, 0122), no en la
 * sesión, así que aquí no hay chequeo de rol ni de tipo.
 *
 * ENSAYO POR DEFECTO, como la ingesta de organizaciones: el conmutador arranca
 * en «Ensayo» —valida y reporta sin escribir— y «Aplicar» exige elegirlo
 * explícitamente. El informe CUADRA siempre (SC-004): creadas + rechazadas +
 * candidatas = filas, y la tabla fila a fila dice el resultado de cada una con
 * su motivo. El lote se persiste en ambos modos (0125), así que después del
 * resumen la página trae el informe completo con `obtenerInformeDeLaCarga` —
 * también sirve para volver a ver un lote anterior por su `importId`.
 *
 * ──────────────────────────────────────── DÓNDE SE ENLACE (y por qué en ninguna)
 *
 * Igual que `nueva` y `validacion`: sin entrada de navegación. El SideNav
 * condiciona a lo que la sesión expone (rol y tipo) y el mandato no se expone;
 * un enlace condicionado no tendría fuente de verdad y uno incondicional sería
 * muerto para casi todas las sesiones. Se llega por URL directa.
 */

'use client';

import { FormEvent, useState } from 'react';
import { notFound } from 'next/navigation';
import { Button, Input, Radio, RadioGroup, Textarea } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import { Cargando } from '@/components/Cargando';
import { detalleDelFallo } from '@/components/FalloDeCarga';
import {
  cargarArchivoDelCanal,
  obtenerInformeDeLaCarga,
} from '@/services/canal-territorial';
import type {
  InformeDeLaCargaDelCanal,
  ResultadoDeLaCarga,
} from '@vt/contracts';
import styles from './page.module.css';

const ETIQUETAS_DEL_RESULTADO: Record<ResultadoDeLaCarga, string> = {
  creada: 'Creada',
  rechazada: 'Rechazada',
  candidata: 'Candidata a fusionar',
};

export default function CargaDelCanalPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311), mismo criterio que `nueva`.
  if (loading && !session) {
    return <Cargando>Cargando la carga del canal…</Cargando>;
  }

  const org = workingOrganization(session);
  if (!org) {
    // Sin contexto la vista no se ofrece: el API respondería VT_CONTEXT_INVALID.
    notFound();
  }

  return <CargadorDelCanal organizacion={org.organizationName} />;
}

function CargadorDelCanal({ organizacion }: { organizacion: string }) {
  const [csv, setCsv] = useState('');
  const [aplicar, setAplicar] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [informe, setInforme] = useState<InformeDeLaCargaDelCanal | null>(null);
  const [importIdPrevio, setImportIdPrevio] = useState('');
  const [leyendoInforme, setLeyendoInforme] = useState(false);

  async function alElegirArchivo(seleccionado: File | null) {
    setArchivo(seleccionado);
    setAviso(null);
    if (!seleccionado) return;
    try {
      setCsv(await seleccionado.text());
    } catch {
      setAviso('No se pudo leer el archivo elegido. Inténtalo de nuevo.');
      setArchivo(null);
    }
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault();
    if (cargando || csv.trim() === '') return;
    setCargando(true);
    setAviso(null);
    setInforme(null);
    try {
      // El resumen del POST da el importId; el informe fila a fila se lee con
      // el GET — el lote se persiste en ensayo y en aplicado (0125).
      const resumen = await cargarArchivoDelCanal(csv, aplicar);
      setInforme(await obtenerInformeDeLaCarga(resumen.importId));
    } catch (err) {
      setInforme(null);
      setAviso(
        detalleDelFallo(err) ?? 'No se pudo cargar el archivo. Inténtalo de nuevo.',
      );
    } finally {
      setCargando(false);
    }
  }

  async function alVerInformePrevio(e: FormEvent) {
    e.preventDefault();
    const id = importIdPrevio.trim();
    if (leyendoInforme || id === '') return;
    setLeyendoInforme(true);
    setAviso(null);
    setInforme(null);
    try {
      setInforme(await obtenerInformeDeLaCarga(id));
    } catch (err) {
      setInforme(null);
      setAviso(
        detalleDelFallo(err) ??
          'No se pudo leer ese informe: revisa el identificador.',
      );
    } finally {
      setLeyendoInforme(false);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={organizacion}
        titulo="Carga por archivo del canal territorial"
        bajada="La planilla del diagnóstico entra aquí: una fila por necesidad, las mismas columnas del formulario. El ensayo valida y reporta sin escribir; aplicar crea los borradores."
      />

      {aviso && (
        <div className={styles.aviso} role="alert">
          {aviso}
        </div>
      )}

      <form className={styles.formulario} onSubmit={(e) => void alEnviar(e)}>
        <Textarea
          id="csv-del-canal"
          label="Contenido del archivo (CSV)"
          value={csv}
          rows={10}
          helpText={
            'Pega el contenido de la planilla o elige el archivo. La primera línea son las ' +
            'cabeceras: communeCut, sectorCode, title, description, contactEmail, consent, beneficiaryKind, urgency…'
          }
          onChange={(e) => {
            setCsv(e.target.value);
            setArchivo(null);
          }}
        />

        <div className={styles.filaArchivo}>
          {/* El archivo se lee como texto y va al mismo campo: lo que se manda
              es siempre el textarea, así no hay dos fuentes de verdad. */}
          <input
            id="archivo-del-canal"
            name="archivo-del-canal"
            type="file"
            accept=".csv,text/csv,text/plain"
            className={styles.archivo}
            aria-label="Elegir archivo CSV"
            onChange={(e) => void alElegirArchivo(e.target.files?.[0] ?? null)}
          />
          {archivo && (
            <span className={styles.nombreArchivo}>
              {archivo.name} — listo para cargar
            </span>
          )}
        </div>

        <RadioGroup
          legend="Modo de la carga"
          helperText="El ensayo valida y reporta sin crear nada. Aplicar crea un borrador por fila válida: elige explícitamente."
        >
          <Radio
            id="modo-ensayo"
            name="modo-de-la-carga"
            value="ensayo"
            label="Ensayo (no escribe)"
            checked={!aplicar}
            disabled={cargando}
            onChange={() => setAplicar(false)}
          />
          <Radio
            id="modo-aplicar"
            name="modo-de-la-carga"
            value="aplicar"
            label="Aplicar (crea los borradores)"
            checked={aplicar}
            disabled={cargando}
            onChange={() => setAplicar(true)}
          />
        </RadioGroup>

        <div className={styles.botones}>
          <Button
            type="submit"
            variant="primary"
            loading={cargando}
            disabled={cargando || csv.trim() === ''}
          >
            {aplicar ? 'Cargar y crear borradores' : 'Ensayar la carga'}
          </Button>
        </div>
      </form>

      <form
        className={styles.previo}
        onSubmit={(e) => void alVerInformePrevio(e)}
        aria-label="Ver un informe anterior"
      >
        <Input
          id="import-id-previo"
          label="Informe anterior (importId)"
          value={importIdPrevio}
          onChange={(e) => setImportIdPrevio(e.target.value)}
          placeholder="El identificador que devolvió la carga"
        />
        <Button
          type="submit"
          variant="secondary"
          loading={leyendoInforme}
          disabled={leyendoInforme || importIdPrevio.trim() === ''}
        >
          Ver informe
        </Button>
      </form>

      {informe && <InformeDeLaCarga informe={informe} />}
    </div>
  );
}

/** El informe que cuadra (SC-004): totales y, fila a fila, qué pasó con cada
 *  una. Ninguna fila válida se pierde en silencio: cada una tiene veredicto. */
function InformeDeLaCarga({ informe }: { informe: InformeDeLaCargaDelCanal }) {
  return (
    <section className={styles.informe} aria-labelledby="informe-titulo">
      <h2 id="informe-titulo" className={styles.seccionTitulo}>
        Informe de la carga{informe.ensayo ? ' (ensayo)' : ''}
      </h2>

      <p className={styles.totales} role="status">
        {informe.filas} {informe.filas === 1 ? 'fila' : 'filas'}: {informe.creadas}{' '}
        {informe.creadas === 1 ? 'creada' : 'creadas'} · {informe.rechazadas}{' '}
        {informe.rechazadas === 1 ? 'rechazada' : 'rechazadas'} · {informe.candidatas}{' '}
        {informe.candidatas === 1 ? 'candidata' : 'candidatas'}
        {informe.creadas + informe.rechazadas + informe.candidatas === informe.filas
          ? ' — el informe cuadra'
          : ' — el informe NO cuadra: avísale a quien administra la plataforma'}
      </p>

      <table className={styles.tabla}>
        <caption className={styles.soloLectura}>
          Resultado fila a fila del archivo
        </caption>
        <thead>
          <tr>
            <th scope="col">Fila</th>
            <th scope="col">Resultado</th>
            <th scope="col">Motivo</th>
            <th scope="col">Borrador</th>
            <th scope="col">Resolución</th>
          </tr>
        </thead>
        <tbody>
          {informe.items.map((item) => (
            <tr key={item.nroFila}>
              <td className={styles.nroFila}>{item.nroFila}</td>
              <td>
                <span className={`${styles.resultado} ${styles[item.resultado]}`}>
                  {ETIQUETAS_DEL_RESULTADO[item.resultado]}
                </span>
              </td>
              <td>{item.motivo ?? (item.resultado === 'candidata' ? 'Coincide en comuna y sector con un borrador existente.' : '—')}</td>
              <td>
                {item.needId ?? ''}
                {item.candidataDe && <>candidata de {item.candidataDe}</>}
              </td>
              <td>{item.resolucion ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
