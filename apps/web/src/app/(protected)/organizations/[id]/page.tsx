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
 * La pantalla se pinta ENTERA aunque la ficha no llegue: lo que la sección de
 * financiamiento necesita es el id de la ruta. Si el nombre fuera condición, la
 * pre-evaluación desaparecería cuando fallara una consulta de apoyo.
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
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../../needs/[id]/page.module.css';

/** Los del catálogo que mantienen la ficha, los mismos que el guard del API. */
const ROLES_QUE_MANTIENEN = ['gestor_institucional', 'gestor_regional'];

export default function OrganizationDetailPage() {
  const params = useParams() as { id: string };
  const [ficha, setFicha] = useState<OrganizationFicha | null>(null);
  const [recarga, setRecarga] = useState(0);
  const { session } = useSession();
  const contexto = workingOrganization(session);
  /*
   * La MISMA compuerta que el guard del servidor: esta organización es la del
   * contexto activo Y el rol la gestiona. Sin ella se pintaría el formulario a
   * quien va a recibir un 403, y el fallo aparecería después de escribirlo todo.
   */
  const puedeMantener =
    Boolean(contexto) &&
    contexto?.organizationId === params.id &&
    ROLES_QUE_MANTIENEN.includes(contexto?.role ?? '');

  useEffect(() => {
    // Se pide ESTA organización, no el listado entero. Antes se llamaba al
    // directorio y se buscaba el id dentro, y ese listado corta: a partir de la
    // número 51 la ficha mostraba el rótulo genérico como si fuera el nombre.
    //
    // Que falle no debe impedir pre-evaluar —es información de apoyo—, pero
    // tampoco puede disfrazarse: si no se sabe el nombre, la pantalla lo dice.
    void obtenerOrganizacion(params.id)
      .then(setFicha)
      .catch(() => setFicha(null));
  }, [params.id, recarga]);

  const nombre = ficha?.legalName ?? null;

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        <Link href="/organizations">Organizaciones</Link>
      </p>
      <h1 className={styles.title}>{nombre ?? 'Organización del ecosistema'}</h1>
      <p className={styles.caption}>
        {ficha?.comuna
          ? `${ficha.comuna}, ${ficha.region ?? ''} · ${ficha.kind}`
          : ficha?.region
            ? `${ficha.region} · ${ficha.kind}`
            : /*
               * Se DICE que no declara territorio en vez de callar. Con el
               * catálogo de la migración 0057 puesto, una organización sin comuna
               * es una que no aparece en el mapa, y eso es información: quien lea
               * esta ficha puede ir a ponérsela.
               */
              'Sin territorio declarado: no aparece en el mapa.'}
      </p>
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
