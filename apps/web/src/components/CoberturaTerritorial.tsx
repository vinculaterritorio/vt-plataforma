/**
 * Dónde OPERA mi organización — ADR-075, paso 3 del plan.
 *
 * ───────────────────────────────────────────── POR QUÉ ES UNA SECCIÓN APARTE
 *
 * La comuna de la ficha es el DOMICILIO: dónde está la sede, una sola. Esto es
 * la COBERTURA: dónde trabaja, que pueden ser muchas comunas o regiones
 * enteras. Ponerlas juntas invitaría a confundirlas, y confundirlas es lo que
 * hace caro el cambio siguiente —habría que adivinar cuál de las N es la sede—.
 *
 * ──────────────────────────────────── POR QUÉ SE GUARDA ENTERA Y NO FILA A FILA
 *
 * El API reemplaza la lista completa. Aquí se edita en memoria y se manda una
 * vez: así lo que se ve en pantalla y lo que hay en la base no pueden quedar a
 * medias si una fila falla. Y mandar lo mismo dos veces no cambia nada.
 *
 * ────────────────────────────────────── LO QUE EL SERVIDOR DESCARTA, SE ENSEÑA
 *
 * Declarar Ñuble entera y además Chillán no dice más que declarar Ñuble, y el
 * servidor quita la comuna. Si eso pasara en silencio, quien lo escribió
 * pensaría que guardó algo que no está. Por eso se avisa con nombres, no con un
 * contador.
 */
'use client';

import { useEffect, useState } from 'react';
import { Button, Select } from '@vt/ui';
import {
  fijarCobertura,
  getCobertura,
  type EntradaDeCobertura,
} from '@/services/organizations';
import { getComunas, getRegiones } from '@/services/territorio';

/** La región entera, como valor del desplegable de comuna. */
const TODA_LA_REGION = '';

type Catalogo = 'cargando' | 'listo' | 'fallo';

const mismaEntrada = (a: EntradaDeCobertura, b: EntradaDeCobertura) =>
  a.regionCodigo === b.regionCodigo && a.comunaCut === b.comunaCut;

export function CoberturaTerritorial() {
  const [cobertura, setCobertura] = useState<EntradaDeCobertura[]>([]);
  const [regiones, setRegiones] = useState<{ value: string; label: string }[]>([]);
  const [comunas, setComunas] = useState<{ cut: string; nombre: string; region: string }[]>([]);
  /*
   * Cargando y fallo son estados distintos: mientras el catálogo viaja, decir
   * «no se pudo cargar» es falso durante ese medio segundo y enseña a
   * desconfiar del aviso cuando sí es verdad.
   */
  const [catalogo, setCatalogo] = useState<Catalogo>('cargando');
  const [region, setRegion] = useState('');
  const [comuna, setComuna] = useState(TODA_LA_REGION);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([getRegiones(), getComunas(), getCobertura()])
      .then(([rs, cs, actual]) => {
        setRegiones(rs.map((r) => ({ value: r.codigo, label: r.nombre })));
        setComunas(cs.map((c) => ({ cut: c.cut, nombre: c.nombre, region: c.region })));
        setCobertura(actual.cobertura);
        setCatalogo('listo');
      })
      .catch(() => setCatalogo('fallo'));
  }, []);

  const nombreRegion = (codigo: string) =>
    regiones.find((r) => r.value === codigo)?.label ?? codigo;
  const nombreComuna = (cut: string) => comunas.find((c) => c.cut === cut)?.nombre ?? cut;

  const comunasDe = (codigo: string) =>
    comunas
      .filter((c) => c.cut.startsWith(codigo))
      .map((c) => ({ value: c.cut, label: c.nombre }));

  const describir = (e: EntradaDeCobertura) =>
    e.comunaCut === null
      ? `${nombreRegion(e.regionCodigo)} (toda la región)`
      : `${nombreComuna(e.comunaCut)}, ${nombreRegion(e.regionCodigo)}`;

  function anadir() {
    setError(null);
    setAviso(null);
    if (!region) {
      setError('Elige una región.');
      return;
    }
    const nueva: EntradaDeCobertura = {
      regionCodigo: region,
      comunaCut: comuna === TODA_LA_REGION ? null : comuna,
    };
    if (cobertura.some((e) => mismaEntrada(e, nueva))) {
      setError('Eso ya está en la lista.');
      return;
    }
    setCobertura([...cobertura, nueva]);
    setComuna(TODA_LA_REGION);
  }

  function quitar(entrada: EntradaDeCobertura) {
    setAviso(null);
    setCobertura(cobertura.filter((e) => !mismaEntrada(e, entrada)));
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const r = await fijarCobertura(cobertura);
      setCobertura(r.cobertura);
      setAviso(
        r.subsumidas.length === 0
          ? 'Cobertura guardada.'
          : `Cobertura guardada. Se quitó ${r.subsumidas
              .map(describir)
              .join(', ')}: ya estaba incluida en la región completa.`,
      );
    } catch (e) {
      setError((e as Error).message || 'No se pudo guardar la cobertura.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section aria-labelledby="cobertura-titulo">
      <h2 id="cobertura-titulo">Dónde opera</h2>
      <p>
        No es lo mismo que la comuna de arriba: ésa dice dónde <strong>está</strong> tu
        organización, y ésta dónde <strong>trabaja</strong>. Es lo que hace que te
        encuentre quien busca en su territorio.
      </p>

      {catalogo === 'fallo' && (
        <p role="alert">No se pudo cargar el catálogo territorial. Recarga la página.</p>
      )}

      <ul aria-label="cobertura declarada">
        {cobertura.map((e) => (
          <li key={`${e.regionCodigo}|${e.comunaCut ?? ''}`}>
            {describir(e)}{' '}
            <Button
              type="button"
              variant="secondary"
              onClick={() => quitar(e)}
              aria-label={`Quitar ${describir(e)}`}
            >
              Quitar
            </Button>
          </li>
        ))}
      </ul>

      {cobertura.length === 0 && catalogo === 'listo' && (
        <p>
          Todavía no has declarado dónde operas. Sin esto, no apareces cuando alguien
          busca en su comuna.
        </p>
      )}

      <Select
        id="cobertura-region"
        label="Región"
        options={regiones}
        value={region}
        onChange={(e) => {
          setRegion(e.target.value);
          setComuna(TODA_LA_REGION);
        }}
      />
      <Select
        id="cobertura-comuna"
        label="Comuna"
        options={[{ value: TODA_LA_REGION, label: 'Toda la región' }, ...comunasDe(region)]}
        value={comuna}
        onChange={(e) => setComuna(e.target.value)}
        disabled={!region}
      />
      <Button type="button" onClick={anadir} disabled={catalogo !== 'listo'}>
        Añadir
      </Button>

      {error && <p role="alert">{error}</p>}
      {aviso && <p role="status">{aviso}</p>}

      <Button type="button" onClick={() => void guardar()} disabled={guardando}>
        {guardando ? 'Guardando…' : 'Guardar cobertura'}
      </Button>
    </section>
  );
}
