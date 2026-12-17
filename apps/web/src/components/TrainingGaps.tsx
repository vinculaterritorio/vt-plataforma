/**
 * Brechas formativas y su agrupación — M08.
 *
 * La regla de esta pantalla: **agrupar una brecha es decisión de quien la
 * registró**. Si su dueña no la compartió con el ecosistema, el botón no está, y
 * la fila dice por qué en vez de dejar que alguien lo descubra con un error.
 *
 * Tampoco se ofrece agrupar cuando todavía no hay ningún grupo: un botón que no
 * puede llevar a ninguna parte es peor que no tenerlo.
 *
 * Y la instrucción tiene ahora el botón que le faltaba. Durante todo M08 esta
 * pantalla decía «para agruparla hay que marcarla como del ecosistema» y no
 * existía forma alguna de hacerlo: ni endpoint ni control. Una orden sin manera
 * de cumplirla es peor que no decir nada, porque manda a buscar lo que no está.
 *
 * La excepción es la brecha que habla de OTRA organización: esa no sale al
 * ecosistema y el botón no aparece, porque publicar «esa empresa no sabe hacer
 * X» lo decide ella y no quien lo escribió. La base lo impone y aquí no se
 * ofrece lo que va a rechazar.
 *
 * ------------------------------------------------------------ RETIRAR
 *
 * Y compartir tiene ahora su vuelta: una decisión que sólo se puede tomar en un
 * sentido no es una decisión. Retirar arrastra las agrupaciones que OTRAS
 * organizaciones hicieron con esa brecha —agruparon porque estaba publicada—, y
 * eso hay que DECIRLO: sin el aviso, el botón borraría en silencio lo que otras
 * construyeron. Lo que se dice es cuántas, nunca de quién: esos grupos son
 * suyos y la pantalla no los ve.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { MIN_TITULO_BRECHA, MIN_TITULO_GRUPO } from '@vt/contracts';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select } from '@vt/ui';
import { GraduationCap } from 'lucide-react';
import {
  listGaps,
  createGap,
  listClusters,
  createCluster,
  addToCluster,
  listClusterMembers,
  removeFromCluster,
  shareGap,
  withdrawGap,
  type TrainingGap,
  type TrainingCluster,
} from '@/services/training';
import { gapScopeLabel } from '@/services/labels';
import { Badge } from './Badge';
import { ListFilters } from './ListFilters';
import { BloqueAlta } from './BloqueAlta';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';

/** Decía «1 personas» en todas las brechas, y además nunca se podía poner otro número. */
const personas = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`;

/**
 * La brecha señala a un tercero: ámbito empresa y la empresa no es la que la
 * registró. Compartirla publicaría información comercial de alguien que no
 * decidió publicarla, así que ni el API ni la base la dejan salir.
 */
const señalaATercero = (b: TrainingGap) =>
  b.scopeType === 'empresa' && b.scopeOrganizationId !== b.organizationId;

export function TrainingGaps({ organizationId }: { organizationId: string }) {
  const [brechas, setBrechas] = useState<TrainingGap[]>([]);
  /** Cuantos hay en total. `null` es «no lo se», y no es cero. */
  const [totalBrechas, setTotalBrechas] = useState<number | null>(null);
  /**
   * `null` = no se pudieron leer (#310). Con `[]` el selector de grupo y el
   * botón «Agrupar» desaparecían en silencio, como si no existiera ningún grupo.
   */
  const [grupos, setGrupos] = useState<TrainingCluster[] | null>([]);
  const [grupoElegido, setGrupoElegido] = useState('');
  /**
   * Qué hay dentro del grupo elegido. `undefined` = todavía no sé, `null` = no
   * se pudo leer. Ninguno de los dos es «este grupo no tiene brechas dentro».
   */
  const [miembros, setMiembros] = useState<TrainingGap[] | null | undefined>(undefined);
  /** La carga de la lista falló: ni lista ni vacío. */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [ambito, setAmbito] = useState('sector');
  const [etiqueta, setEtiqueta] = useState('');
  const [cuantas, setCuantas] = useState('1');
  const [compartir, setCompartir] = useState('institucional');
  const [tituloGrupo, setTituloGrupo] = useState('');
  const [altaBrechaAbierta, setAltaBrechaAbierta] = useState(false);
  const [altaGrupoAbierta, setAltaGrupoAbierta] = useState(false);
  /** Sube con cada acción; es lo que hace releer los miembros del grupo. */
  const [version, setVersion] = useState(0);
  /**
   * Lo que hay que contarle a quien acaba de retirar una brecha. No es un error
   * —va en `role="status"` y no en el `role="alert"` de arriba— pero tampoco es
   * decoración: es la consecuencia de su acción sobre datos de terceros.
   */
  const [nota, setNota] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    const [bs, g] = await Promise.all([listGaps(), listClusters().catch(() => null)]);
    const b = bs.brechas;
    setTotalBrechas(bs.total);
    setBrechas(b);
    setGrupos(g);
    setGrupoElegido((actual) => actual || (g?.[0]?.id ?? ''));
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Los miembros van aparte porque dependen del grupo elegido, no de la carga
  // general. `vivo` evita pintar la respuesta de un grupo que ya no está
  // seleccionado, que es lo que pasa al cambiar de grupo dos veces seguidas.
  useEffect(() => {
    if (!grupoElegido) {
      setMiembros(undefined);
      return;
    }
    let vivo = true;
    listClusterMembers(grupoElegido)
      .then((m) => {
        if (vivo) setMiembros(m);
      })
      .catch(() => {
        if (vivo) setMiembros(null);
      });
    return () => {
      vivo = false;
    };
  }, [grupoElegido, version]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    setNota(null);
    try {
      await fn();
      await recargar();
      setVersion((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <Cargando>Cargando brechas…</Cargando>;

  const gruposLeidos = grupos ?? [];

  /*
   * Qué falta para poder registrar. Se calcula una vez y lo usan el `disabled`
   * del botón y el texto que dice por qué: escribirlo dos veces es cómo se
   * llega a un botón apagado cuya explicación ya no es cierta.
   */
  // Los mínimos de título son los del API, leídos del contrato compartido (#274).
  const tituloBrechaCorto = titulo.trim().length < MIN_TITULO_BRECHA;
  const tituloGrupoCorto = tituloGrupo.trim().length < MIN_TITULO_GRUPO;
  const brechaLista =
    !tituloBrechaCorto &&
    (ambito === 'empresa' || etiqueta.trim() !== '') &&
    Number.isInteger(Number(cuantas)) &&
    Number(cuantas) >= 1;

  return (
    <div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {nota && (
        <p className={propio.fundamento} role="status">
          {nota}
        </p>
      )}

      {grupos === null && (
        <FalloDeCarga
          tono="nota"
          que="No se pudieron cargar los grupos de brechas, así que ahora no se puede agrupar."
          onReintentar={() => void cargar()}
        />
      )}

      {gruposLeidos.length > 0 && (
        <ListFilters etiqueta="Grupo de brechas en el que se trabaja">
          <Select
            id="grupo-destino"
            label="Agrupar en"
            size="compact"
            value={grupoElegido}
            onChange={(e) => setGrupoElegido(e.target.value)}
            options={gruposLeidos.map((g) => ({
              value: g.id,
              label: `${g.title} (${g.members})`,
            }))}
          />
        </ListFilters>
      )}

      {/* Qué contiene el grupo. Sin esto sólo se veía el número de miembros y
          agrupar mal no tenía vuelta atrás, aunque la base concediera el
          borrado justo para eso. */}
      {grupoElegido &&
        (miembros === undefined ? (
          <Cargando variante="linea">Cargando las brechas del grupo…</Cargando>
        ) : miembros === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudo leer qué brechas tiene este grupo."
            onReintentar={() => setVersion((v) => v + 1)}
          />
        ) : miembros.length === 0 ? (
          <p className={propio.fundamento}>Este grupo todavía no tiene brechas dentro.</p>
        ) : (
          <ul className={propio.lista}>
            {miembros.map((m) => (
              <li key={m.id} className={propio.fila} data-testid={`member-${m.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{m.title}</span>
                  <span className={propio.meta}>
                    {m.organizationName} · {gapScopeLabel(m.scopeType)}
                    {m.scopeLabel ? `: ${m.scopeLabel}` : ''} · {personas(m.headcount)}
                  </span>
                </span>
                <span className={propio.acciones}>
                  <Button
                    variant="tertiary"
                    onClick={() => accion(() => removeFromCluster(grupoElegido, m.id))}
                  >
                    Sacar del grupo
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ))}

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las brechas formativas."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : brechas.length === 0 ? (
        <EmptyState
          headingLevel={3}
          icon={<GraduationCap aria-hidden="true" focusable="false" />}
          title="No hay brechas formativas"
          description="Una brecha dice qué no se sabe hacer y a cuántas personas afecta. Compartirla con el ecosistema permite agruparla con las de otras instituciones; sin compartirla, se queda dentro. Usa «+ Nueva brecha» para registrarla."
        />
      ) : (
        <>
        <ListaCortada mostradas={brechas.length} total={totalBrechas} tope={TOPE_DEL_LISTADO} />
        <ul className={propio.lista}>
          {brechas.map((b) => {
            const mia = b.organizationId === organizationId;
            return (
              <li key={b.id} className={propio.fila} data-testid={`gap-${b.id}`}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{b.title}</span>
                  <span className={propio.meta}>
                    {b.organizationName} · {gapScopeLabel(b.scopeType)}
                    {b.scopeLabel ? `: ${b.scopeLabel}` : ''} · {personas(b.headcount)}
                  </span>
                  {/* Decir qué falta, en vez de dejar que lo descubra el 400. */}
                  {mia && !b.clusterable && !señalaATercero(b) && (
                    <span className={propio.fundamento}>
                      Sin compartir: para agruparla con las de otras instituciones
                      hay que marcarla como del ecosistema.
                    </span>
                  )}
                  {mia && !b.clusterable && señalaATercero(b) && (
                    <span className={propio.fundamento}>
                      Esta brecha habla de otra organización, así que se queda dentro:
                      publicar que a alguien le falta una capacidad lo decide esa
                      organización, no quien lo anotó.
                    </span>
                  )}
                </span>

                <span className={propio.acciones}>
                  <Badge status={b.clusterable ? 'converted' : 'draft'}>
                    {b.clusterable ? 'Del ecosistema' : 'Interna'}
                  </Badge>
                  {mia && !b.clusterable && !señalaATercero(b) && (
                    <Button
                      variant="secondary"
                      onClick={() => accion(() => shareGap(b.id))}
                    >
                      Marcar como del ecosistema
                    </Button>
                  )}
                  {mia && b.clusterable && (
                    <Button
                      variant="tertiary"
                      onClick={() =>
                        accion(async () => {
                          const r = await withdrawGap(b.id);
                          setNota(
                            r.groupingsUndone === 0
                              ? 'Retirada del ecosistema. No estaba en ningún grupo.'
                              : `Retirada del ecosistema. Se deshicieron ${
                                  r.groupingsUndone === 1
                                    ? '1 agrupación que otra organización había hecho'
                                    : `${r.groupingsUndone} agrupaciones que otras organizaciones habían hecho`
                                } con ella: agruparon porque estaba compartida.`,
                          );
                        })
                      }
                    >
                      Retirar del ecosistema
                    </Button>
                  )}
                  {b.clusterable && gruposLeidos.length > 0 && grupoElegido && (
                    <Button
                      variant="tertiary"
                      onClick={() => accion(() => addToCluster(grupoElegido, b.id))}
                    >
                      Agrupar
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        </>
      )}

      <div className={styles.toolbar}>
        <Button
          type="button"
          variant="primary"
          size="compact"
          aria-expanded={altaBrechaAbierta}
          onClick={() => setAltaBrechaAbierta((v) => !v)}
        >
          {altaBrechaAbierta ? 'Ocultar formulario' : '+ Nueva brecha'}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="compact"
          aria-expanded={altaGrupoAbierta}
          onClick={() => setAltaGrupoAbierta((v) => !v)}
        >
          {altaGrupoAbierta ? 'Ocultar grupo' : '+ Nuevo grupo'}
        </Button>
      </div>
      {altaBrechaAbierta && (
      <BloqueAlta
        obligatorios
        titulo="Nueva brecha formativa"
        descripcion="Queda dentro de tu institución salvo que la compartas con el ecosistema. Compartirla es lo que permite que otras la agrupen con las suyas."
        onSubmit={(e) => {
          e.preventDefault();
          if (tituloBrechaCorto) {
            setError(
              `El título de la brecha necesita al menos ${MIN_TITULO_BRECHA} caracteres. Escríbelo más largo y vuelve a registrarla.`,
            );
            return;
          }
          void accion(async () => {
            await createGap({
              title: titulo.trim(),
              scopeType: ambito,
              headcount: Number(cuantas),
              visibility: compartir,
              ...(ambito === 'empresa'
                ? { scopeOrganizationId: organizationId }
                : { scopeLabel: etiqueta.trim() }),
            });
            setTitulo('');
            setEtiqueta('');
            setCuantas('1');
            setAltaBrechaAbierta(false);
          });
        }}
        nota={
          !brechaLista && (
            <p id="gap-registrar-motivo">
              Falta por rellenar: el título de la brecha (al menos {MIN_TITULO_BRECHA}{' '}
              caracteres)
              {ambito !== 'empresa' ? ', a qué sector o territorio se refiere' : ''} y
              a cuántas personas afecta (un número entero, uno o más).
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="primary"
            disabled={!brechaLista}
            aria-describedby={!brechaLista ? 'gap-registrar-motivo' : undefined}
          >
            Registrar brecha
          </Button>
        }
      >
        <Input
          id="gap-titulo"
          required
          label="Qué no se sabe hacer"
          // La nota, que dice el mínimo, se ata también al CAMPO (#276).
          aria-describedby={tituloBrechaCorto ? 'gap-registrar-motivo' : undefined}
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="gap-ambito"
          label="Ámbito"
          value={ambito}
          onChange={(e) => setAmbito(e.target.value)}
          options={['sector', 'territorio', 'empresa'].map((k) => ({
            value: k,
            label: gapScopeLabel(k),
          }))}
        />
        {/* Sector y territorio piden etiqueta; empresa no la admite. La base lo
            impone y aquí no se ofrece lo que va a rechazar. */}
        {ambito !== 'empresa' && (
          <Input
            id="gap-etiqueta"
            required
            label={ambito === 'sector' ? 'Qué sector' : 'Qué territorio'}
            value={etiqueta}
            onChange={(e) => setEtiqueta(e.target.value)}
          />
        )}
        {/* El formulario no lo preguntaba nunca, así que el API ponía su 1 por
            defecto y TODAS las brechas afectaban a una persona. El dato que
            dice si vale la pena montar un curso es justo éste. */}
        <Input
          id="gap-headcount"
          required
          label="A cuántas personas afecta"
          type="number"
          min={1}
          value={cuantas}
          onChange={(e) => setCuantas(e.target.value)}
        />
        <Select
          id="gap-compartir"
          label="Visibilidad"
          value={compartir}
          onChange={(e) => setCompartir(e.target.value)}
          options={[
            { value: 'institucional', label: 'Sólo mi institución' },
            { value: 'ecosistema', label: 'Compartida con el ecosistema' },
          ]}
        />
      </BloqueAlta>
      )}

      {altaGrupoAbierta && (
      <BloqueAlta
        titulo="Nuevo grupo de brechas"
        descripcion="Un grupo junta brechas parecidas de varias instituciones para que una misma oferta formativa las atienda. Sólo entran las que sus dueñas compartieron."
        onSubmit={(e) => {
          e.preventDefault();
          if (tituloGrupoCorto) {
            setError(
              `El nombre del grupo necesita al menos ${MIN_TITULO_GRUPO} caracteres. Escríbelo más largo y vuelve a crearlo.`,
            );
            return;
          }
          void accion(async () => {
            await createCluster(tituloGrupo.trim());
            setTituloGrupo('');
            setAltaGrupoAbierta(false);
          });
        }}
        nota={
          tituloGrupoCorto && (
            <p id="grupo-crear-motivo">
              Escribe un nombre de al menos {MIN_TITULO_GRUPO} caracteres para poder
              crear el grupo.
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="secondary"
            disabled={tituloGrupoCorto}
            aria-describedby={tituloGrupoCorto ? 'grupo-crear-motivo' : undefined}
          >
            Crear grupo
          </Button>
        }
      >
        <Input
          id="grupo-titulo"
          required
          label="Nombre del grupo"
          // La nota del mínimo se ata también al CAMPO (#276).
          aria-describedby={tituloGrupoCorto ? 'grupo-crear-motivo' : undefined}
          value={tituloGrupo}
          onChange={(e) => setTituloGrupo(e.target.value)}
        />
      </BloqueAlta>
      )}
    </div>
  );
}
