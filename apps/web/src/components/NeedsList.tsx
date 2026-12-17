/**
 * NeedsList — S-004. Una fila = un enlace real al detalle (nunca onclick en tr).
 * En viewport estrecho la tabla se apila; no se duplica el título en tarjetas (TQA-F2).
 *
 * #329. El listado ya no es «las de mi organización»: desde #327 el API le
 * sirve a una universidad, además, las convertidas de empresas de su región.
 * Cada fila dice de qué organización es y si es la tuya, con texto. Lo decide
 * `ownedByActiveOrganization`, que manda el servidor, y falla cerrado
 * (`lib/propiedad.ts`): sin `true` explícito la fila no se trata como propia.
 *
 * #355 (interina I-29). Al gobierno regional con la relación de observación
 * vigente el API le sirve, además, las convertidas de empresas de su región
 * como FICHA MÍNIMA (`observada: true`): título, estado y región, sin fechas,
 * sin territorio y sin de quién es. La fila lleva la marca «Observada · sólo
 * lectura» y no inventa lo que no llegó. Lo decide `observada` del servidor,
 * nunca el tipo de la organización activa.
 */

'use client';

import Link from 'next/link';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { listNeeds, TOPE_DEL_LISTADO } from '@/services/needs';
import type { Need, TipoDeTerritorio } from '@/services/needs';
import { listChallenges, type Challenge } from '@/services/challenges';
import { lecturaDeQuienRevisa, needStatusLabel, quienVeLaNecesidad } from '@/services/labels';
import { esObservada, esPropia, propiedadDe, type Propiedad } from '@/lib/propiedad';
import { SegmentedFilter } from '@vt/ui';
import { Download } from 'lucide-react';
import { EnlaceAccion } from './EnlaceAccion';
import { Badge } from './Badge';
import { ListaCortada } from './ListaCortada';
import { CabeceraOrdenable, puestoEnCiclo, useOrden, type ColumnaOrdenable } from './TablaOrdenable';
import styles from './NeedsList.module.css';
import { Cargando } from './Cargando';
import { MarcaObservada } from './MarcaObservada';

interface NeedsListProps {
  status?: 'draft' | 'structured' | 'converted' | 'archived';
  canRegister?: boolean;
  /**
   * ¿Se le ofrece descargar el catálogo entero? Lo decide quien monta la lista,
   * con `canExportCatalogue`, que es el espejo de `EXPORT_ROLES` del guard.
   */
  canExport?: boolean;
  /**
   * Cómo se llama esta lista en la pantalla donde va.
   *
   * Nace de conducir el producto el 09-09-2026: en «Mi trabajo», `WorkQueue`
   * escribe «Pendientes · No hay nada pendiente en esta organización» y justo
   * debajo esta tabla enseñaba una necesidad. Leído seguido, contradice. No lo
   * era —son dos listas distintas— pero nada lo decía.
   *
   * Es opcional a propósito: en `/needs` el `<h1>` ya dice «Necesidades» y un
   * segundo encabezado repitiéndolo sería ruido. Sin título no se pinta ningún
   * encabezado, pero la tabla SIEMPRE lleva nombre accesible: una tabla sin
   * nombre, en una pantalla con dos, no se distingue de la otra para quien
   * navega con lector de pantalla. axe no lo marca; se entiende mal igual.
   */
  titulo?: string;
  /**
   * ¿Esta lista deja filtrar por estado en pantalla? (dirección 40, sección 06)
   *
   * Va como opción y no siempre: `NeedsList` también se usa dentro de «Mi
   * trabajo», donde la lista ya viene acotada por la bandeja y un segundo juego
   * de filtros al lado del primero invita a combinarlos sin decir cómo se
   * combinan. En `/needs`, que es «todas las de la organización», el filtro es
   * justo lo que falta.
   */
  conFiltroDeEstado?: boolean;
  /**
   * ¿Se ofrece el filtro de territorio? (#355) El API lo rechaza con 400 para
   * cualquier organización `estado` (`need.service.ts`, `condicionesDeListado`):
   * su lectura no se filtra por comuna ni por territorio. Lo decide quien monta
   * la lista con el tipo de la organización activa, que manda el servidor; no
   * concede nada, sólo deja de ofrecer lo que se rechaza. Por defecto, sí.
   */
  conFiltroDeTerritorio?: boolean;
}

/**
 * Los estados que se pueden filtrar, con el rótulo que ya usa el resto del
 * producto. `archived` no entra: `needStatusLabel` lo traduce, pero hoy ninguna
 * pantalla archiva nada, y un filtro que siempre devuelve cero enseña una
 * función que no existe.
 */
const ESTADOS_FILTRABLES = ['draft', 'structured', 'converted'] as const;

/**
 * El filtro de territorio (#296). No es una lista de comunas —son 346 y eso es
 * un buscador, no un filtro de botones—: son las tres situaciones en que puede
 * estar el territorio de una necesidad. La que importa es «Texto sin comuna»:
 * es la bandeja de las necesidades escritas antes de que la comuna se eligiera
 * de la lista y que la conciliación no pudo casar. A cada una le falta que una
 * persona abra la ficha y elija la comuna; sin este filtro no había cómo
 * encontrarlas.
 */
const TERRITORIOS_FILTRABLES: { value: TipoDeTerritorio; label: string }[] = [
  { value: 'comuna', label: 'Con comuna' },
  { value: 'texto', label: 'Texto sin comuna' },
  { value: 'ninguno', label: 'Sin territorio' },
];

/**
 * El estado se ordena por el CICLO DE VIDA, no alfabéticamente: «Borrador,
 * Convertida, Estructurada» —lo que da el abecedario— no es un orden que nadie
 * use. Un estado desconocido no tiene puesto y va al final.
 */
const CICLO_DE_LA_NECESIDAD = ['draft', 'structured', 'converted', 'archived'] as const;

type ColumnaDeNecesidades = 'title' | 'organization' | 'status' | 'territory' | 'updated';

/**
 * De quién es la fila, dicho con palabras (#329). Va bajo el nombre de la
 * organización, en su propia línea: es texto, no una insignia de color. «Sólo
 * lectura» se anuncia aquí, antes de abrir la ficha, para que nadie entre a
 * una necesidad ajena esperando poder trabajarla.
 */
const ROTULO_DE_PROPIEDAD: Record<Propiedad, string> = {
  propia: 'Tu organización',
  ajena: 'Otra organización · sólo lectura',
  'sin-confirmar': 'Sin confirmar · sólo lectura',
};

/**
 * «Quién puede verlo» de una fila que NO es propia. Lo que la web sabe con
 * certeza es poco y se dice sólo eso: la ve su organización, y desde la activa
 * se lee sin cambiarla. Quién más la lee lo deciden reglas que esta pantalla
 * no conoce (la lista de desafíos que consulta es la de la organización
 * activa, no la de la dueña), así que no se enumera.
 */
const QUIEN_VE_LA_QUE_NO_ES_PROPIA: Record<Exclude<Propiedad, 'propia'>, string> = {
  ajena: 'Su organización; desde la tuya se lee sin poder cambiarla',
  'sin-confirmar': 'No se pudo confirmar de quién es; se muestra en sólo lectura',
};

/** #355. La observada: quién más la lee no se sabe aquí, y no se enumera. */
const QUIEN_VE_LA_OBSERVADA =
  'Su organización; la tuya la lee porque observa su región, sin poder cambiarla';

/**
 * La fecha de una fila, o una raya. La ficha observada no trae fechas (#355):
 * sin esto la celda decía «Invalid Date».
 */
function fechaDeFila(iso: string | undefined): string {
  if (!iso) return '—';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '—';
  return fecha.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * El orden por defecto es «Actualizado, más reciente primero», que es el
 * `ORDER BY updated_at DESC` de `need.service.ts`: al entrar se ve la primera
 * página del servidor tal cual llegó.
 */
const COLUMNAS_DE_NECESIDADES: Record<ColumnaDeNecesidades, ColumnaOrdenable<Need>> = {
  title: { valor: (n) => n.title },
  // Sin nombre va al final, como todo «no hay dato» (ver `TablaOrdenable`).
  organization: { valor: (n) => n.organizationName },
  status: { valor: (n) => puestoEnCiclo(CICLO_DE_LA_NECESIDAD, n.status) },
  territory: { valor: (n) => n.territory ?? n.region },
  // Sin fecha (la ficha observada no la trae, #355) va al final, como todo «no hay dato».
  updated: {
    valor: (n) => (n.updatedAt ? new Date(n.updatedAt).getTime() : null),
    primera: 'desc',
  },
};

export function NeedsList({
  status,
  canRegister = false,
  canExport = false,
  titulo,
  conFiltroDeEstado = false,
  conFiltroDeTerritorio = true,
}: NeedsListProps) {
  const idTitulo = useId();
  /**
   * El estado elegido EN PANTALLA. Arranca en el que venga por prop —así una
   * pantalla puede abrir ya filtrada— y a partir de ahí manda la persona.
   *
   * `undefined` es «todas», no un estado más: es lo que `listNeeds` traduce a no
   * mandar el parámetro. Un valor centinela tipo 'all' obligaría a acordarse de
   * convertirlo en cada sitio.
   */
  const [estado, setEstado] = useState<NeedsListProps['status']>(status);
  /** La clase de territorio elegida en pantalla; `undefined` es «cualquiera». */
  const [territorio, setTerritorio] = useState<TipoDeTerritorio | undefined>(undefined);
  const [needs, setNeeds] = useState<Need[]>([]);
  /**
   * Los desafíos de la organización, para decir quién lee cada necesidad
   * convertida: si su desafío ya no es un borrador, la lee también la
   * Secretaría Técnica. `null` = no se pidieron o no se pudieron leer, que no
   * es «no hay»: entonces la celda dice de qué depende, no promete privacidad.
   */
  const [desafios, setDesafios] = useState<Challenge[] | null>(null);
  /**
   * Cuántas hay EN TOTAL, no cuántas se ven. `null` significa «no lo sé» —el API
   * no mandó la cabecera—, y entonces no se afirma ningún número.
   */
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { filas: ordenadas, orden, alternar } = useOrden(needs, COLUMNAS_DE_NECESIDADES, {
    clave: 'updated',
    direccion: 'desc',
  });

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        // Los dos filtros los resuelve el SERVIDOR (ver más abajo por qué).
        const { items, total: cuantas } = territorio
          ? await listNeeds(estado, { territorio })
          : await listNeeds(estado);
        /*
         * Sólo se pregunta si alguna pudo dar origen a un desafío, y ANTES de
         * pintar: la celda «Quién puede verlo» no debe cambiar de texto con la
         * tabla ya a la vista. Que falle no tumba la lista.
         */
        let deLaOrganizacion: Challenge[] | null = null;
        // Sólo por las PROPIAS (#329): el desafío de una ajena no está en la
        // lista de la organización activa, y preguntar por él no dice nada.
        if (
          items.some(
            (n) => esPropia(n) && (n.status === 'converted' || n.status === 'archived'),
          )
        ) {
          try {
            deLaOrganizacion = await listChallenges();
          } catch {
            deLaOrganizacion = null;
          }
        }
        setDesafios(deLaOrganizacion);
        setNeeds(items);
        setTotal(cuantas);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las necesidades. Revisa tu conexión e intenta de nuevo.',
        );
        setNeeds([]);
        setTotal(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [estado, territorio]);

  /** Los filtros puestos, como consulta: la descarga se lleva lo que se está mirando. */
  const consultaDeFiltros = new URLSearchParams({
    ...(estado ? { status: estado } : {}),
    ...(territorio ? { territorio } : {}),
  }).toString();

  /*
   * La barra va en una constante y no escrita en su sitio porque hace falta en
   * DOS ramas: con filas y sin ellas.
   *
   * Medido al conducirlo: al filtrar por «Estructurada» sin ninguna estructurada,
   * la rama vacía salía ANTES y se llevaba por delante el propio filtro. Quedaba
   * un callejón sin salida —para volver a «Todas» había que recargar la página—
   * y el mensaje decía «No hay necesidades aún», que es falso: hay siete, ninguna
   * en ese estado. Un filtro que se esconde cuando no encuentra nada es peor que
   * no tener filtro.
   */
  const barraDeFiltro = conFiltroDeEstado ? (
    <>
      {/*
        EL FILTRO DE ESTADO — dirección 40, sección 06.
        El API ya aceptaba `?status=`; lo que no había era por dónde pedirlo. Con
        una lista de once filas da igual; con doscientas, «¿cuáles me faltan por
        estructurar?» no se responde leyendo.

        Botones con `aria-pressed` y no un desplegable: son cuatro opciones
        excluyentes, siempre visibles, y así se ve CUÁL está aplicada sin abrir
        nada. El grupo lleva nombre, que es lo que convierte cuatro botones
        sueltos en un control para quien usa lector de pantalla.

        El filtro lo resuelve el SERVIDOR, no un `.filter()` sobre lo ya
        traído: con el listado cortado en el tope, filtrar en el cliente
        buscaría sólo dentro de la primera página y diría «no hay» de lo que sí
        hay.
      */}
      <div className={styles.filtros}>
          <SegmentedFilter
            label="Filtrar por estado"
            allLabel="Todas"
            options={ESTADOS_FILTRABLES.map((e) => ({ value: e, label: needStatusLabel(e) }))}
            value={estado ?? null}
            onChange={(v) => setEstado(v ?? undefined)}
          />
          {/*
            #355. Quien observa no filtra por territorio: el API responde 400
            («no se filtra por comuna ni por territorio»), porque su ficha no
            enseña comuna. Un filtro que siempre falla no se ofrece.
          */}
          {!conFiltroDeTerritorio || needs.some(esObservada) ? null : (
            <SegmentedFilter
              label="Filtrar por territorio"
              allLabel="Cualquier territorio"
              options={TERRITORIOS_FILTRABLES}
              value={territorio ?? null}
              onChange={(v) => setTerritorio(v ?? undefined)}
            />
          )}
          {/*
            El recuento sale de `X-Total-Count` cuando el API lo manda, y sólo
            entonces. Si no llegó, se cuenta lo que hay en pantalla y se dice
            «visibles», que es lo único cierto en ese caso. `aria-live` porque
            cambia al filtrar y quien no mira la tabla necesita oírlo.

            #329. `X-Total-Count` suma las ajenas que el API sirve (#327). Por
            eso el número NO se rotula como de la organización, y cuando hay
            alguna fila que no es propia se dice que las cuenta. Es un solo
            total: no se desglosa en propias y ajenas ni por organización, que
            con pocas empresas en una región sería un conteo de pocos casos
            (small-N, k = 5).
          */}
          {/* Con error no hay recuento: «0 visibles» afirmaría algo que no se leyó. */}
          <span className={styles.recuento} aria-live="polite">
            {error
              ? ''
              : total !== null
                ? `${total} ${total === 1 ? 'necesidad' : 'necesidades'}`
                : `${needs.length} ${needs.length === 1 ? 'necesidad visible' : 'necesidades visibles'}`}
            {!error && needs.some((n) => !esPropia(n)) ? ', contando las de otras organizaciones' : ''}
          </span>
          {/*
            LA DESCARGA SE LLEVA EL FILTRO QUE SE ESTÁ MIRANDO.

            El API acepta `?status=` en la exportación desde el principio, y sin
            pasárselo el archivo traería TODO mientras la pantalla enseña una
            parte: quien filtró por «Borrador» y descarga esperando eso se lleva
            el catálogo entero sin enterarse. Exportar lo que se ve es lo que
            cualquiera supone, y suponer mal aquí saca datos de más.

            Es `EnlaceAccion` con `descarga` --un <a>, no un <Link>-- porque
            /api/v1/... no es una ruta de esta aplicación: el router de Next se
            comería el clic y enseñaría su 404.
          */}
          {canExport ? (
            <EnlaceAccion
              href={`/api/v1/exports/needs.csv${consultaDeFiltros ? `?${consultaDeFiltros}` : ''}`}
              descarga
            >
              <Download aria-hidden="true" focusable="false" />
              Descargar CSV
            </EnlaceAccion>
          ) : null}
        </div>
    </>
  ) : null;

  /*
   * Mientras recarga (filtro, territorio), el encabezado y el SegmentedFilter
   * se quedan montados: si se desmontan, Espacio/Enter dejan el foco en BODY
   * (~22 ms) porque el botón que lo tenía deja de existir. Misma pauta que
   * `/funding`: el estado de carga vive sólo en el cuerpo de la lista.
   * Un solo return mantiene toolbar + filtros en posición estable del árbol
   * para que React no remonte el SegmentedFilter al pasar a «Cargando».
   */
  const porFiltro = estado !== undefined || territorio !== undefined;
  const rotuloDeTerritorio = TERRITORIOS_FILTRABLES.find((t) => t.value === territorio)?.label;

  let cuerpo: ReactNode;
  if (loading) {
    cuerpo = <Cargando>Cargando necesidades…</Cargando>;
  } else if (error) {
    /*
     * Los filtros se pintan también aquí (#355, H1 del CONTRA): un filtro que
     * el API rechaza dejaba la pantalla sin salida, porque esta rama no los
     * pintaba y para volver a «Todas» había que recargar.
     */
    cuerpo = (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  } else if (needs.length === 0) {
    /*
     * VACÍO POR FILTRO ≠ VACÍO DE VERDAD, y decirlo importa.
     *
     * «No hay necesidades aún» con un filtro puesto es falso: puede haber siete
     * y ninguna en ese estado. Quien lo lea concluye que la organización no ha
     * registrado nada y se va. El filtro se pinta también aquí, así que la
     * salida está siempre a un clic.
     */
    cuerpo = (
      <div className={styles.empty}>
        {porFiltro ? (
          territorio === undefined && estado !== undefined ? (
            <>
              <p>{`Ninguna necesidad en estado «${needStatusLabel(estado)}»`}</p>
              <p className={styles.emptyHint}>
                Puede haber otras en los demás estados: pulsa «Todas» para verlas.
              </p>
            </>
          ) : (
            <>
              <p>
                {estado === undefined
                  ? `Ninguna necesidad con el filtro «${rotuloDeTerritorio}»`
                  : `Ninguna necesidad en estado «${needStatusLabel(estado)}» con el filtro «${rotuloDeTerritorio}»`}
              </p>
              <p className={styles.emptyHint}>
                Puede haber otras: pulsa «Cualquier territorio»
                {estado === undefined ? '' : ' o «Todas»'} para verlas.
              </p>
            </>
          )
        ) : (
          <>
            <p>No hay necesidades aún</p>
            {canRegister ? (
              <Link href="/needs/new" className={styles.cta}>
                Registrar primera necesidad
              </Link>
            ) : (
              <p className={styles.emptyHint}>
                No hay ninguna de tu organización ni de otras que puedas leer. El ingreso lo
                hace un representante empresarial de una empresa del territorio.
              </p>
            )}
          </>
        )}
      </div>
    );
  } else {
    cuerpo = (
      <>
        {/*
          EL CORTE SE DICE. Hasta el 08-09-2026 esta lista se cortaba en el tope
          del API y no lo avisaba: con 213 necesidades se veían 200 y la pantalla
          se leía igual que si hubiera 200 en total. Una lista truncada en
          silencio no es una lista incompleta, es una lista que MIENTE.

          El número es el de verdad —`X-Total-Count`, que el API ya emitía y el
          cliente tiraba—, no un «hay más». Es la misma decisión que ya había
          tomado la pantalla de organizaciones, que dice su corte; aquí se puede
          decir mejor porque el total viaja.

          Las dos condiciones importan y se prueban por separado:
           · `total !== null` — sin cabecera no se afirma ningún número;
           · `total > needs.length` — un aviso permanente se deja de leer, así que
             sólo aparece cuando de verdad falta algo por ver.
        */}
        <ListaCortada mostradas={needs.length} total={total} tope={TOPE_DEL_LISTADO} />
        {titulo && (
          <h2 id={idTitulo} className={styles.titulo}>
            {titulo}
          </h2>
        )}
        <table
          className={styles.table}
          {...(titulo ? { 'aria-labelledby': idTitulo } : { 'aria-label': 'Necesidades' })}
        >
          <thead>
            <tr>
              <CabeceraOrdenable clave="title" orden={orden} alternar={alternar}>
                Título
              </CabeceraOrdenable>
              {/* #329. De quién es cada fila. Va junto al título: es lo que decide
                  si la fila se puede trabajar o sólo leer. */}
              <CabeceraOrdenable clave="organization" orden={orden} alternar={alternar}>
                Organización
              </CabeceraOrdenable>
              <CabeceraOrdenable clave="status" orden={orden} alternar={alternar}>
                Estado
              </CabeceraOrdenable>
              {/* Territorio — lo pide la dirección 40 y el dato ya viajaba:
                  `comoNecesidadDeListado` lo devuelve y el tipo `Need` lo declara.
                  Era una columna de datos que nadie pintaba. En un producto cuyo
                  objeto es la vinculación con el TERRITORIO, ocultarlo en la lista
                  y enseñarlo sólo al abrir la ficha es esconder el eje. */}
              <CabeceraOrdenable clave="territory" orden={orden} alternar={alternar}>
                Territorio
              </CabeceraOrdenable>
              <CabeceraOrdenable clave="updated" orden={orden} alternar={alternar}>
                Actualizado
              </CabeceraOrdenable>
              <th scope="col">Quién puede verlo</th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((need) => {
              const propiedad = propiedadDe(need);
              const observada = esObservada(need);
              return (
                <tr key={need.id}>
                  <td data-label="Título">
                    <Link href={`/needs/${need.id}`} className={styles.titleLink}>
                      {need.title || 'Sin título'}
                    </Link>
                  </td>
                  <td data-label="Organización" className={styles.organizacion}>
                    {/* El nombre lo manda el servidor. Sin él no se inventa uno ni
                        se pone el de la organización activa. */}
                    {observada ? (
                      <>
                        {/* La ficha observada no dice de quién es (#355): no se pinta
                            «Sin dato», que se leería como un fallo de carga. */}
                        No se muestra
                        <span className={styles.propiedad}>
                          <MarcaObservada />
                        </span>
                      </>
                    ) : (
                      <>
                        {need.organizationName?.trim() || 'Sin dato'}
                        <span className={styles.propiedad}>{ROTULO_DE_PROPIEDAD[propiedad]}</span>
                      </>
                    )}
                  </td>
                  <td data-label="Estado">
                    <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
                      {needStatusLabel(need.status)}
                    </Badge>
                  </td>
                  <td data-label="Territorio" className={styles.territorio}>
                    {/* Sin territorio se escribe una raya y no se deja en blanco:
                        una celda vacía se lee como «no cargó», y esto es «no se
                        indicó». El campo es opcional en `need`. */}
                    {/* La observada trae la región, no la comuna (#355). */}
                    {(observada ? need.region?.trim() : need.territory?.trim()) || '—'}
                    {/* #296. Un territorio SIN código es texto escrito antes de que
                        la comuna se eligiera de la lista: los indicadores no lo
                        cuentan como comuna. Se dice con palabras —no con color— y
                        sólo cuando el API afirma que no hay código (`null`); si el
                        campo no viene, no se afirma nada. */}
                    {need.territory?.trim() && need.communeCut === null ? (
                      <span className={styles.sinCodigo}>texto sin comuna</span>
                    ) : null}
                  </td>
                  <td data-label="Actualizado" className={styles.date}>
                    {fechaDeFila(need.updatedAt)}
                  </td>
                  <td data-label="Quién puede verlo" className={styles.visibility}>
                    {/* No el valor guardado, sino quién la lee de verdad. De una
                        fila que no es propia no se dice «tu organización» (#329). */}
                    {observada
                      ? QUIEN_VE_LA_OBSERVADA
                      : propiedad === 'propia'
                        ? quienVeLaNecesidad(
                            need,
                            lecturaDeQuienRevisa(
                              need,
                              desafios,
                              desafios !== null && desafios.length < TOPE_DEL_LISTADO,
                            ),
                          )
                        : QUIEN_VE_LA_QUE_NO_ES_PROPIA[propiedad]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>
    );
  }

  return (
    <div className={styles.list}>
      {/*
        La misma acción que ofrece el estado vacío, también con la lista llena.
        `canRegister` se calculaba en la página y sólo se consumía en la rama
        vacía: en cuanto había UNA necesidad, la pantalla «Necesidades» se
        quedaba sin ningún sitio por donde registrar la siguiente, y el
        representante empresarial —el único rol que puede— tenía que saberse el
        atajo por «Mi trabajo». El primer eslabón de la cadena no puede depender
        de eso. Medido el 05-09-2026 con la sesión de Rodrigo en /needs: siete
        filas y ni un enlace a /needs/new.
      */}
      {canRegister && (
        <p className={styles.toolbar}>
          <Link href="/needs/new" className={styles.cta}>
            Registrar necesidad
          </Link>
        </p>
      )}
      {barraDeFiltro}
      {cuerpo}
    </div>
  );
}
