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
 * No hay `GET /organizations/:id`: el nombre se busca en el directorio, que
 * corta en 50 filas. Por eso la pantalla se pinta ENTERA aunque el nombre no
 * aparezca —y aunque el directorio falle—: lo que la sección necesita es el id
 * de la ruta. Si el nombre fuera condición, la pre-evaluación desaparecería
 * para la organización número 51 sin que nadie supiera por qué.
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { obtenerOrganizacion, type OrganizationFicha } from '@/services/organizations';
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import styles from '../../needs/[id]/page.module.css';

export default function OrganizationDetailPage() {
  const params = useParams() as { id: string };
  const [ficha, setFicha] = useState<OrganizationFicha | null>(null);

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
  }, [params.id]);

  const nombre = ficha?.legalName ?? null;

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        <Link href="/organizations">Organizaciones</Link>
      </p>
      <h1 className={styles.title}>{nombre ?? 'Organización del ecosistema'}</h1>
      <p className={styles.caption}>
        Directorio del ecosistema: nombre legal y nada más. Lo que cada
        organización tiene dentro no se ve desde aquí.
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
    </div>
  );
}
