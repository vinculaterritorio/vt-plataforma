/**
 * Convenios — M06.
 *
 * **Se muestra `effectiveStatus`, no `status`.** Un convenio caducado tiene
 * `status: 'vigente'` en la base —«vencido» no se guarda, se calcula— así que
 * pintar el guardado diría que vale algo que no vale. Sería el fallo exacto que
 * el diseño del módulo evita, cometido en la última capa.
 *
 * Y los que vencen pronto van ARRIBA, antes de la lista. Un aviso que hay que ir
 * a buscar no es un aviso.
 */

'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Select } from '@vt/ui';
import {
  listAgreements,
  listExpiring,
  createAgreement,
  activateAgreement,
  terminateAgreement,
  type Agreement,
} from '@/services/agreements';
import { agreementStatusLabel, agreementKindLabel } from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

/** Sólo `vigente` y `por_comenzar` son estados en los que el convenio sirve. */
const EN_PIE = new Set(['vigente', 'por_comenzar']);

export function AgreementsList() {
  const [convenios, setConvenios] = useState<Agreement[]>([]);
  const [avisos, setAvisos] = useState<Agreement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('marco');
  const [activando, setActivando] = useState<string | null>(null);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const recargar = async () => {
    setConvenios(await listAgreements());
    // El aviso puede fallar sin que la lista deje de servir.
    setAvisos(await listExpiring().catch(() => []));
  };

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los convenios.');
        setConvenios([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      // El mensaje del API explica la regla —«necesita desde cuándo y hasta
      // cuándo»— mejor de lo que puede hacerlo esta pantalla.
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <div className={styles.loading}>Cargando convenios…</div>;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {avisos.length > 0 && (
        // «Requieren atención» y no «vencen pronto»: la consulta incluye los que
        // YA vencieron, y esos son más urgentes, no menos. Llamarlos «vencen
        // pronto» sería inexacto justo en el aviso que existe para que nadie se
        // sorprenda. Cada uno dice si venció o si vence.
        <div className={styles.empty} data-testid="avisos">
          <p>
            {avisos.length === 1
              ? 'Un convenio requiere atención'
              : `${avisos.length} convenios requieren atención`}
          </p>
          <p className={styles.emptyHint}>
            {avisos
              .map(
                (a) =>
                  `${a.title} — ${
                    a.effectiveStatus === 'vencido' ? 'venció' : 'vence'
                  } el ${fecha(a.validUntil)}`,
              )
              .join(' · ')}
          </p>
        </div>
      )}

      {convenios.length === 0 ? (
        <div className={styles.empty}>
          <p>No hay convenios registrados</p>
          <p className={styles.emptyHint}>
            Un convenio ampara lo que un proyecto puede hacer con otra institución.
            Se registra primero y se pone en vigencia después, con sus fechas.
          </p>
        </div>
      ) : (
        <ul className={propio.lista}>
          {convenios.map((c) => (
            <li key={c.id} className={propio.fila} data-testid={`ag-${c.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {c.title} · {agreementKindLabel(c.kind)}
                </span>
                <span className={propio.meta}>
                  {/* Sólo se prometen fechas cuando las hay. Un borrador sin
                      vigencia no dice «hasta». */}
                  {c.validFrom && c.validUntil
                    ? `Del ${fecha(c.validFrom)} al ${fecha(c.validUntil)}`
                    : 'Sin vigencia definida'}
                  {c.signedOn ? ` · firmado el ${fecha(c.signedOn)}` : ''}
                </span>
                {c.terminationNote && (
                  <span className={propio.fundamento}>{c.terminationNote}</span>
                )}
              </span>

              <span className={propio.acciones}>
                <Badge status={EN_PIE.has(c.effectiveStatus) ? 'converted' : 'draft'}>
                  {agreementStatusLabel(c.effectiveStatus)}
                </Badge>

                {c.status === 'borrador' && (
                  <Button variant="secondary" onClick={() => setActivando(c.id)}>
                    Poner en vigencia
                  </Button>
                )}
                {c.status === 'vigente' && (
                  <Button
                    variant="tertiary"
                    onClick={() => {
                      const motivo = window.prompt(
                        'Por qué se termina. Queda en el registro y explica por qué dejó de valer.',
                      );
                      if (motivo) void accion(() => terminateAgreement(c.id, motivo));
                    }}
                  >
                    Terminar
                  </Button>
                )}
              </span>

              {activando === c.id && (
                <span className={propio.formulario}>
                  <Input
                    id={`desde-${c.id}`}
                    label="Vigente desde"
                    type="date"
                    size="compact"
                    value={desde}
                    onChange={(e) => setDesde(e.target.value)}
                  />
                  <Input
                    id={`hasta-${c.id}`}
                    label="Hasta"
                    type="date"
                    size="compact"
                    value={hasta}
                    onChange={(e) => setHasta(e.target.value)}
                  />
                  <Button
                    variant="secondary"
                    disabled={!desde || !hasta}
                    onClick={() =>
                      accion(async () => {
                        await activateAgreement(c.id, desde, hasta);
                        setActivando(null);
                        setDesde('');
                        setHasta('');
                      })
                    }
                  >
                    Confirmar vigencia
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className={propio.buscador}>
        <Input
          id="conv-titulo"
          label="Nuevo convenio"
          size="compact"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="conv-tipo"
          label="Tipo"
          size="compact"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['marco', 'especifico', 'carta_intencion', 'memorandum'].map((k) => ({
            value: k,
            label: agreementKindLabel(k),
          }))}
        />
        <Button
          variant="secondary"
          disabled={!titulo}
          onClick={() =>
            accion(async () => {
              await createAgreement({ title: titulo, kind: tipo });
              setTitulo('');
            })
          }
        >
          Registrar convenio
        </Button>
      </div>
    </div>
  );
}
