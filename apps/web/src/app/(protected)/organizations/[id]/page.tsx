/**
 * Ficha de una organización del ecosistema — hoy, sólo su financiamiento.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * VT-M13-RF-005 dice «matching con empresas, proyectos o desafíos». El API
 * acepta los tres sujetos desde la migración 0018 y el producto ofrecía uno: la
 * pre-evaluación sólo se montaba dentro de la ficha de un proyecto. Un desafío
 * al menos tenía ficha donde ponerla; una EMPRESA no tenía ninguna. El único
 * sitio donde se listaban organizaciones era `/admin`, que exige
 * `platform.admin` —capacidad de plataforma, C-16— y que un gestor institucional
 * no puede abrir. Sin esta pantalla, el tercio «empresas» del requisito seguía
 * siendo curl.
 *
 * ─── Qué NO es ──────────────────────────────────────────────────────────────
 *
 * No es un perfil de organización ni un mantenedor. El directorio devuelve id y
 * nombre legal y nada más (ADR-045: `organization` es plano de identidad global,
 * sin RLS; lo protegido es todo lo que cuelga de ella). Inventar aquí una ficha
 * con datos que el API no da sería pintar campos vacíos.
 *
 * ─── El nombre es adorno, el id es el sujeto ────────────────────────────────
 *
 * Si la ficha FALLA (servidor, red), la sección de financiamiento se pinta
 * igual: lo que necesita es el id de la ruta, y si el nombre fuera condición la
 * pre-evaluación desaparecería cuando fallara una consulta de apoyo.
 *
 * ─── Cuatro estados, no una ficha para todo (#310) ──────────────────────────
 *
 * Hasta el 01-10-2026 el fallo guardaba `null` y la pantalla pintaba una ficha
 * «válida» —«Organización del ecosistema», «Sin territorio declarado: no
 * aparece en el mapa»— MIENTRAS cargaba, cuando el servidor fallaba y cuando la
 * organización no existía. Tres afirmaciones falsas sobre el territorio de
 * alguien. Ahora:
 *
 *   · cargando  → se dice que se está cargando, y nada más;
 *   · no existe → sólo un 404 del API. Mensaje en sitio, como las fichas
 *                 vecinas de necesidad, desafío y proyecto, y SIN sección de
 *                 financiamiento: no se estima sobre una organización que no hay;
 *   · falló     → «no se pudo cargar» con reintento, sin afirmar nada del
 *                 territorio; la pre-evaluación sigue estando;
 *   · ficha     → lo de siempre.
 *
 * ESTE ENCABEZADO DECÍA «no hay GET /organizations/:id» hasta el 19-09-2026, y
 * era falso: la ruta existe y el cuerpo de este archivo la llama desde que se
 * corrigió aquello. Un encabezado que contradice a su propio archivo cuesta una
 * hora a quien lo lea creyéndoselo.
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { obtenerOrganizacion, type OrganizationFicha } from '@/services/organizations';
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import { FichaDeMiOrganizacion } from '@/components/FichaDeMiOrganizacion';
import { CoberturaTerritorial } from '@/components/CoberturaTerritorial';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../../needs/[id]/page.module.css';

type Resultado =
  | { id: string; tipo: 'ficha'; ficha: OrganizationFicha }
  | { id: string; tipo: 'no-existe' }
  | { id: string; tipo: 'fallo'; detalle: string | null };

export default function OrganizationDetailPage() {
  const params = useParams() as { id: string };
  /**
   * Lo que se sabe de la organización `id`. Sin resultado para el id de la
   * ruta, se está cargando: por eso lleva el id dentro, para que navegar de una
   * ficha a otra no enseñe un instante los datos de la anterior.
   */
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [recarga, setRecarga] = useState(0);
  const { session } = useSession();
  const contexto = workingOrganization(session);
  /*
   * Desde #342 (decisión del dueño L-196): ningún rol de organización administra
   * su propia organización (`organization.manage`). Editar la ficha y cobertura
   * queda reservado a la administración de la plataforma (`platformAdmin`).
   */
  const esLaMia = Boolean(contexto) && contexto?.organizationId === params.id;
  const puedeMantener = esLaMia && Boolean(session?.platformAdmin);

  useEffect(() => {
    // Se pide ESTA organización, no el listado entero. Antes se llamaba al
    // directorio y se buscaba el id dentro, y ese listado corta: a partir de la
    // número 51 la ficha mostraba el rótulo genérico como si fuera el nombre.
    //
    // Que falle no debe impedir pre-evaluar —es información de apoyo—, pero
    // tampoco puede disfrazarse: si no se sabe el nombre, la pantalla lo dice.
    const id = params.id;
    let vigente = true;
    void obtenerOrganizacion(id)
      .then((f) => {
        if (vigente) setResultado({ id, tipo: 'ficha', ficha: f });
      })
      .catch((err) => {
        if (!vigente) return;
        // Sólo un 404 del API es «no existe». Lo demás es «no lo sé».
        if ((err as { status?: number })?.status === 404) {
          setResultado({ id, tipo: 'no-existe' });
          return;
        }
        // Si la ficha ya estaba en pantalla y lo que falló fue RELEERLA tras
        // guardar, se conserva: quitarla desmontaría el formulario con su aviso.
        setResultado((previo) =>
          previo?.id === id && previo.tipo === 'ficha'
            ? previo
            : { id, tipo: 'fallo', detalle: detalleDelFallo(err) },
        );
      });
    return () => {
      vigente = false;
    };
  }, [params.id, recarga]);

  const estado = resultado?.id === params.id ? resultado : null;
  const ficha = estado?.tipo === 'ficha' ? estado.ficha : null;

  if (estado === null) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/organizations">Organizaciones</Link>
        </p>
        <Cargando>Cargando organización…</Cargando>
      </div>
    );
  }

  if (estado.tipo === 'no-existe') {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/organizations">Organizaciones</Link>
        </p>
        <PageHeader
          organizacion={contexto?.organizationName}
          titulo="Organización no encontrada"
        />
        <div className={styles.error} role="alert">
          Esta organización no existe en el directorio del ecosistema. Vuelve al
          directorio y búscala por su nombre.
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        <Link href="/organizations">Organizaciones</Link>
      </p>
      <PageHeader
        organizacion={contexto?.organizationName}
        titulo={ficha?.legalName ?? 'Organización del ecosistema'}
        bajada={
          estado.tipo === 'fallo'
            ? undefined
            : ficha?.comuna
              ? `${ficha.comuna}, ${ficha.region ?? ''} · ${ficha.kind}`
              : ficha?.region
                ? `${ficha.region} · ${ficha.kind}`
                : /*
                   * Se DICE que no declara territorio en vez de callar. Con el
                   * catálogo de la migración 0057 puesto, una organización sin comuna
                   * es una que no aparece en el mapa, y eso es información: quien lea
                   * esta ficha puede ir a ponérsela.
                   */
                  'Sin territorio declarado: no aparece en el mapa.'
        }
      />
      {estado.tipo === 'fallo' ? (
        // Nada sobre su territorio: no se sabe. Se dice qué pasó y cómo salir.
        <FalloDeCarga
          que="No se pudo cargar la ficha de esta organización."
          detalle={estado.detalle}
          onReintentar={() => setRecarga((n) => n + 1)}
        />
      ) : null}
      <p className={styles.caption}>
        Directorio del ecosistema. Lo que cada organización tiene dentro no se ve
        desde aquí.
      </p>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Con qué se podría financiar</h2>
        {/* Encuadre, no el P0: la sección lo dice dos veces por su cuenta —en
            su cabecera y en cada fila— y decirlo una tercera aquí lo convierte
            en ruido que se salta al leer. El verbo sí es el del requisito: se
            REGISTRA. */}
        <p className={styles.caption}>
          Convocatorias del catálogo contra las que se ha estimado si esto
          encaja. Registrar una estimación no pide nada a nadie.
        </p>
        <SubjectFundingPrescreens subjectType="organization" subjectId={params.id} />
      </section>

      {puedeMantener && ficha && (
        <section className={styles.section}>
          <FichaDeMiOrganizacion ficha={ficha} alGuardar={() => setRecarga((n) => n + 1)} />
        </section>
      )}

      {/*
        Quien es de esta organización y NO la mantiene (#342). Hasta el
        07-10-2026 una gestora veía aquí el formulario; quitárselo sin decir
        nada la dejaba buscando dónde se fue. Se dice de quién es y a quién
        pedírselo. A quien mira la ficha de OTRA organización no se le dice:
        no es algo que le toque pedir.
      */}
      {esLaMia && !puedeMantener && ficha && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Quién mantiene esta ficha</h2>
          <p className={styles.caption}>
            La ficha de {ficha.legalName} la mantiene la administración de
            VinculaTerritorio: abreviatura, correo, sitio web, descripción, comuna
            y dónde opera. Si un dato falta o está mal, pídeselo.
          </p>
        </section>
      )}

      {/*
        La cobertura va DEBAJO de la ficha y en su propia sección: la comuna de
        arriba es el domicilio —una— y esto es dónde opera —muchas—. Juntarlas
        invitaría a confundirlas (ADR-075).

        Bajo la misma condición que la ficha: declarar dónde opera tu
        organización es mantenerla, así que lo ve quien puede mantenerla.
      */}
      {puedeMantener && ficha && (
        <section className={styles.section}>
          <CoberturaTerritorial />
        </section>
      )}
    </div>
  );
}
