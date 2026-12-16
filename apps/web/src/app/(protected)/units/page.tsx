/**
 * Estructura de la organización — VT-M01-RF-002 (P0), regla 5 de VT-US-0013:
 * «la estructura resultante es visible para quien tiene ámbito organizacional».
 *
 * Verla la puede cualquiera con contexto activo; ordenarla, sólo quien gestiona.
 * El control de verdad está en el guard del API (`unit.manage`): esconder el
 * formulario aquí es cortesía, para no ofrecer un botón que va a devolver 403.
 *
 * Las unidades DESACTIVADAS se pintan, tachadas y con la palabra «desactivada»
 * al lado. Ocultarlas dejaría ramas activas colgando de un hueco, y quien mira
 * no sabría por qué le falta un nivel. Y la palabra va escrita porque el color
 * solo no es un mensaje (WCAG 2.2 AA 1.4.1).
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, Input, RequiredLegend, Select } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { canManageUnits } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import {
  listUnits,
  createUnit,
  deactivateUnit,
  enArbol,
  type Unit,
  type UnitNode,
} from '@/services/units';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { PageHeader } from '@/components/PageHeader';
import { BloqueAlta } from '@/components/BloqueAlta';
import styles from '../needs/page.module.css';
import formStyles from '../needs/[id]/page.module.css';
import lista from '@/components/NeedsList.module.css';
import propio from './page.module.css';

function Rama({
  nodos,
  puedeGestionar,
  ocupado,
  onDesactivar,
  raiz = false,
}: {
  nodos: UnitNode[];
  puedeGestionar: boolean;
  ocupado: string | null;
  onDesactivar: (u: UnitNode) => void;
  /** Sólo la lista de fuera lleva nombre accesible; las anidadas cuelgan de su unidad. */
  raiz?: boolean;
}) {
  if (nodos.length === 0) return null;
  return (
    <ul className={propio.arbol} aria-label={raiz ? 'Unidades de la organización' : undefined}>
      {nodos.map((n) => (
        <li
          key={n.id}
          className={`${propio.nodo} ${n.status === 'inactive' ? propio.inactiva : ''}`}
        >
          <div className={propio.fila}>
            <span className={propio.nombre}>{n.name}</span>
            <span className={propio.nivel}>nivel {n.depth}</span>
            {n.status === 'inactive' && (
              <span className={propio.estado}>desactivada</span>
            )}
            {puedeGestionar && n.status === 'active' && (
              <Button
                variant="tertiary"
                size="compact"
                aria-label={`Desactivar ${n.name}`}
                disabled={ocupado === n.id}
                onClick={() => onDesactivar(n)}
              >
                Desactivar
              </Button>
            )}
          </div>
          <Rama
            nodos={n.children}
            puedeGestionar={puedeGestionar}
            ocupado={ocupado}
            onDesactivar={onDesactivar}
          />
        </li>
      ))}
    </ul>
  );
}

export default function UnitsPage() {
  const { session } = useSession();
  const org = workingOrganization(session);
  // Solo el rol, como el guard: `unit.manage` exige MEMBERSHIP_ADMIN_ROLES y no
  // mira `platformAdmin`. Pasarlo aquí era ofrecer gestión que el API rechaza.
  const puedeGestionar = canManageUnits(session?.activeContext?.role);

  const [filas, setFilas] = useState<Unit[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [altaAbierta, setAltaAbierta] = useState(false);
  /**
   * La estructura no se pudo leer. Es una RAMA, no un aviso encima (#310):
   * antes se pintaban a la vez el error y «Esta organización todavía no tiene
   * unidades», que es falso si no se pudo preguntar. `error` queda para lo que
   * falla al crear o desactivar.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [nombre, setNombre] = useState('');
  const [padre, setPadre] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    setCargando(true);
    try {
      setFilas(await listUnits());
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setOcupado('nueva');
    try {
      await createUnit({ name: nombre, parentId: padre || null });
      setNombre('');
      setPadre('');
      setAltaAbierta(false);
      setError(null);
      await recargar();
    } catch (err) {
      // El mensaje viene del API y ya está escrito para una persona: dice
      // «cinco niveles» o nombra la unidad repetida. Reescribirlo aquí lo
      // empobrecería.
      setError(err instanceof Error ? err.message : 'No se pudo crear la unidad.');
    } finally {
      setOcupado(null);
    }
  }

  async function desactivar(u: UnitNode) {
    setOcupado(u.id);
    try {
      await deactivateUnit(u.id);
      setError(null);
      await recargar();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo desactivar la unidad.',
      );
    } finally {
      setOcupado(null);
    }
  }

  const arbol = enArbol(filas);
  const activas = filas.filter((f) => f.status === 'active');

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org?.organizationName}
        titulo="Estructura"
        bajada="Las unidades de tu organización: facultad, departamento, laboratorio. Admite cinco niveles. Una unidad no se mueve de sitio y no se borra: se desactiva, y sólo cuando no cuelga nada activo de ella."
      />

      {error && (
        <p role="alert" className={formStyles.error}>
          {error}
        </p>
      )}

      {/* Lista primero; alta plegada debajo (estándar). */}
      {cargando ? (
        <Cargando>Cargando la estructura…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudo cargar la estructura de la organización."
          detalle={fallo.detalle}
          onReintentar={() => void recargar()}
        />
      ) : arbol.length === 0 ? (
        <EmptyState
          headingLevel={2}
          title="Esta organización todavía no tiene unidades"
          description={
            puedeGestionar
              ? 'Crea la primera con «Nueva unidad».'
              : 'Quien gestiona la organización puede crearlas.'
          }
        />
      ) : (
        <Rama
          raiz
          nodos={arbol}
          puedeGestionar={puedeGestionar}
          ocupado={ocupado}
          onDesactivar={desactivar}
        />
      )}

      {puedeGestionar && !fallo && (
        <>
          <div className={lista.toolbar}>
            <Button
              type="button"
              variant="primary"
              size="compact"
              aria-expanded={altaAbierta}
              onClick={() => setAltaAbierta((v) => !v)}
            >
              {altaAbierta ? 'Ocultar formulario' : '+ Nueva unidad'}
            </Button>
          </div>
          {altaAbierta && (
            <BloqueAlta
              obligatorios
              titulo="Nueva unidad"
              descripcion="Cuelga de otra unidad activa o nace como raíz. No se mueve después."
              onSubmit={crear}
              acciones={
                <Button type="submit" disabled={ocupado === 'nueva' || !nombre.trim()}>
                  Crear unidad
                </Button>
              }
            >
              <Input
                id="unidad-nombre"
                label="Nombre de la unidad"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
              />
              <Select
                id="unidad-padre"
                label="Cuelga de"
                value={padre}
                onChange={(e) => setPadre(e.target.value)}
                options={[
                  { value: '', label: '— es una raíz —' },
                  ...activas.map((u) => ({
                    value: u.id,
                    label: `${'· '.repeat(Math.max(0, u.depth - 1))}${u.name}`,
                  })),
                ]}
              />
            </BloqueAlta>
          )}
        </>
      )}
    </div>
  );
}
