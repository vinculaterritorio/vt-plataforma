/**
 * Mantener la ficha de la propia organización — VT-M01-RF-002.
 *
 * ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Editar una ficha exigía administrar la PLATAFORMA. Es decir: una universidad no
 * podía corregir su propio correo, ni su web, ni poner la comuna que le falta.
 * Cada cambio de cada institución del país era una petición al dueño de
 * VinculaTerritorio —una cola de soporte con forma de producto—.
 *
 * Y la comuna era peor que un trámite: ninguna ruta sabía cambiarla, así que una
 * organización creada sin ella se quedaba en «sin ubicar» del mapa nacional para
 * siempre. Esta misma pantalla lleva meses diciendo «Sin territorio declarado: no
 * aparece en el mapa» sin ofrecer ningún sitio adonde ir.
 *
 * ───────────────────────────────────────────── LO QUE NO SE EDITA, Y SE DICE
 *
 * El nombre legal y el tipo. Se dice en voz alta en vez de esconder los campos:
 * quien busca cambiarlos tiene que saber que se puede y por dónde, o concluirá
 * que el producto no sabe hacerlo.
 *
 * Y desde #391 (I-32, migración 0115) tampoco la COMUNA: la leen el
 * emparejamiento (afinidad territorial) y el directorio por territorio, y pasó a
 * ser de autoridad, como la región. Se enseña cuál es y se dice dónde se cambia
 * —el mantenedor de organizaciones de la plataforma—, con un enlace.
 */

'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { Button, Input, Textarea } from '@vt/ui';
import {
  actualizarMiOrganizacion,
  type CambiosDeFicha,
  type OrganizationFicha,
} from '@/services/organizations';

interface Props {
  ficha: OrganizationFicha;
  /** Para que la pantalla de arriba repinte con lo que quedó guardado. */
  alGuardar: () => void;
}

/** Vacío en un formulario es «no hay», y el servidor lo entiende como borrar. */
const oNulo = (v: string): string | null => (v.trim() === '' ? null : v.trim());

export function FichaDeMiOrganizacion({ ficha, alGuardar }: Props) {
  const [abreviatura, setAbreviatura] = useState(ficha.abbreviation ?? '');
  const [correo, setCorreo] = useState(ficha.email ?? '');
  const [web, setWeb] = useState(ficha.website ?? '');
  const [descripcion, setDescripcion] = useState(ficha.description ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function onGuardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    setGuardando(true);
    try {
      /*
       * Se mandan las cuatro claves SIEMPRE, incluidas las vacías. Mandar sólo lo
       * que cambió obligaría a comparar aquí contra la ficha cargada, y esa
       * comparación se desincroniza si alguien más la editó mientras tanto:
       * el formulario enseña lo que hay y es lo que se guarda.
       */
      const cambios: CambiosDeFicha = {
        abbreviation: oNulo(abreviatura),
        email: oNulo(correo),
        website: oNulo(web),
        description: oNulo(descripcion),
      };
      await actualizarMiOrganizacion(cambios);
      setAviso('Ficha guardada.');
      alGuardar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la ficha.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={onGuardar} aria-labelledby="ficha-propia-titulo">
      <h2 id="ficha-propia-titulo">Mantener esta ficha</h2>
      <p>
        Mantienes esta ficha como administración de la plataforma, desde tu
        membresía en esta organización. El <strong>nombre legal</strong> y el{' '}
        <strong>tipo</strong> no se cambian desde aquí: se cambian en el mantenedor
        de organizaciones de la plataforma, porque dos organizaciones pueden
        llamarse igual y el tipo decide con quién se la empareja.
      </p>
      {/*
        Guardar no es publicar, y aquí guardar SÍ publica: la ficha la lee el
        directorio, que exige `organization.view` --contexto activo con membresía
        real, de CUALQUIER organización--. Quien corrige su correo tiene que saber
        que lo está poniendo a la vista de todas las demás.
      */}
      <p>
        Lo que guardes aquí lo ve en el directorio <strong>cualquier persona con
        acceso a VinculaTerritorio</strong>, sea de la organización que sea.
      </p>

      <Input
        id="ficha-abreviatura"
        label="Abreviatura"
        value={abreviatura}
        maxLength={32}
        onChange={(e) => setAbreviatura(e.target.value)}
        placeholder="UnACh"
      />
      <Input
        id="ficha-correo"
        label="Correo de contacto"
        type="email"
        value={correo}
        maxLength={254}
        onChange={(e) => setCorreo(e.target.value)}
        placeholder="contacto@institucion.cl"
      />
      <Input
        id="ficha-web"
        label="Sitio web"
        value={web}
        maxLength={400}
        onChange={(e) => setWeb(e.target.value)}
        placeholder="https://www.institucion.cl"
      />
      <Textarea
        id="ficha-descripcion"
        label="Descripción"
        rows={3}
        value={descripcion}
        maxLength={2000}
        onChange={(e) => setDescripcion(e.target.value)}
        placeholder="Qué hace esta organización, en una o dos frases."
      />

      <h3 id="ficha-comuna-titulo">Comuna</h3>
      <p>
        {ficha.comuna ? (
          <>
            Comuna declarada: <strong>{ficha.comuna}</strong>.
          </>
        ) : (
          <>Sin comuna declarada: esta organización no aparece en el mapa.</>
        )}{' '}
        La comuna no se cambia desde esta ficha: la leen el emparejamiento y el
        directorio por territorio, así que, como la región, la cambia la
        administración de la plataforma en el{' '}
        <Link href={`/admin/organizations/${encodeURIComponent(ficha.id)}`}>
          mantenedor de organizaciones
        </Link>
        .
      </p>

      {error && <p role="alert">{error}</p>}
      {aviso && <p role="status">{aviso}</p>}

      <Button type="submit" disabled={guardando}>
        {guardando ? 'Guardando…' : 'Guardar ficha'}
      </Button>
    </form>
  );
}
