// @vitest-environment node
/**
 * Los mínimos de longitud que la pantalla anuncia son los que el API impone (#274, #277).
 *
 * Las pruebas de componente fijan que cada formulario lee su mínimo de
 * `@vt/contracts`. Ésta fija el otro lado: que los servicios del API comparen
 * contra LA MISMA constante y no contra un número escrito a mano. Si alguien
 * vuelve a escribir `title.length < 3` en el servicio, el API y la pantalla
 * quedan otra vez con dos números, y uno de los dos acabará cambiando solo.
 *
 * #277 amplió el universo a funding.service.ts (`exigirNombre` y `agregarItem`,
 * que eran `v.length < 3` y `label.length < 3`) y a las pantallas que los
 * anuncian, y endureció la regla del número suelto: ya no mira sólo `title` y
 * `label`, sino cualquier `.length <` contra un literal en estos ficheros.
 *
 * #280 metió los que quedaban: preevaluación, candidato de matching, convenios,
 * prácticas, reuniones, proyectos, indicadores y los otros dos de conocimiento
 * (razón de publicación/retiro y aprendizaje). En las pantallas, además, prohíbe
 * «al menos N caracteres» con el número escrito y `minLength={N}`: la nota tiene
 * que leer la constante, o dice un número que puede no ser el del API. Y los
 * servicios de la web (`services/*.ts`) ya no pueden declarar su propio mínimo.
 *
 * Segunda pasada de #280 (02-10-2026): quedaban dos fuera porque no se llamaban
 * `MIN_*` ni vivían en uno de esos nueve servicios. `MINIMO_DE_MOTIVO = 10` de
 * challenge.service.ts, que ChallengeLifecycle copiaba a mano y con los botones
 * encendidos desde el campo vacío; y el `2` del nombre legal en
 * platform-admin.controller.ts, con «Dar de alta organización» encendido desde
 * el primer carácter. El API no se tocó en esa pasada, así que no importaba la
 * constante: eran ESPEJOS, y aquí se comprobaba que el número que el API tenía
 * escrito fuera el del contrato.
 *
 * Tercera pasada (02-10-2026): el API ya IMPORTA las dos. Dejaron de ser
 * espejos y pasaron a la tabla de CASOS, que es lo que la segunda pasada dejó
 * escrito que había que hacer. La lista de espejos se borró: vacía, sería sitio
 * libre para el siguiente número a mano.
 */
import { describe, it, expect } from 'vitest';
import * as contrato from '@vt/contracts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * Un solo sitio que lee del disco. Las rutas se arman con `resolve` a partir de
 * literales de este fichero, así que el aviso de
 * `detect-non-literal-fs-filename` no tiene arreglo y se calla aquí, como en
 * `conversion-retirada.test.ts`: sólo se leen fuentes del propio repositorio.
 */
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');
const API = (ruta: string) => leer(resolve(__dirname, '../../../api/src/modules', ruta));
const WEB = (ruta: string) => leer(resolve(__dirname, '..', ruta));

const FUENTE = {
  knowledge: API('knowledge/knowledge.service.ts'),
  training: API('training/training.service.ts'),
  funding: API('funding/funding.service.ts'),
  matching: API('matching/match.service.ts'),
  agreements: API('agreements/agreement.service.ts'),
  internships: API('internships/internship.service.ts'),
  oferta: API('internships/oferta.service.ts'),
  estudiantes: API('internships/estudiantes.service.ts'),
  meetings: API('meetings/meeting.service.ts'),
  projects: API('projects/project.service.ts'),
  indicators: API('indicators/indicator.service.ts'),
  // Tercera pasada de #280: los dos que eran espejos.
  challenges: API('challenges/challenge.service.ts'),
  'platform-admin.controller': API('../controllers/platform-admin.controller.ts'),
} as const;

/** Las pantallas que anuncian esos mínimos, con la constante que deben leer. */
const PANTALLAS: Array<{ ruta: string; constantes: string[] }> = [
  { ruta: 'components/KnowledgeRepository.tsx', constantes: ['MIN_TITULO_ACTIVO'] },
  { ruta: 'components/TrainingGaps.tsx', constantes: ['MIN_TITULO_BRECHA', 'MIN_TITULO_GRUPO'] },
  {
    ruta: 'components/TrainingOffers.tsx',
    constantes: ['MIN_TITULO_OFERTA', 'MIN_NOMBRE_INSCRIPCION'],
  },
  { ruta: 'components/FundingChecklist.tsx', constantes: ['MIN_ETIQUETA_ITEM_POSTULACION'] },
  { ruta: 'app/(protected)/funding/page.tsx', constantes: ['MIN_NOMBRE_FINANCIAMIENTO'] },
  // #280
  { ruta: 'components/FundingPrescreenForm.tsx', constantes: ['MIN_FUNDAMENTO_PREEVALUACION'] },
  {
    ruta: 'components/ChallengeMatching.tsx',
    constantes: ['MIN_FUNDAMENTO_CANDIDATO', 'MIN_MOTIVO_DESCARTE_CANDIDATO'],
  },
  { ruta: 'components/KnowledgeRepository.tsx', constantes: ['MIN_TITULO_ACTIVO', 'MIN_RAZON_ACTIVO'] },
  { ruta: 'components/AgreementsList.tsx', constantes: ['MIN_MOTIVO_TERMINO_CONVENIO'] },
  {
    ruta: 'components/InternshipsList.tsx',
    constantes: ['MIN_MOTIVO_DESCARTE_POSTULACION', 'MIN_NOMBRE_CARRERA', 'MIN_NOMBRE_ESTUDIANTE'],
  },
  { ruta: 'components/ProjectMeetings.tsx', constantes: ['MIN_ACUERDO', 'MIN_ACTA'] },
  { ruta: 'components/IndicatorCatalog.tsx', constantes: ['MIN_FUENTE_MEDICION'] },
  { ruta: 'app/(protected)/projects/[id]/page.tsx', constantes: ['MIN_NOTA_CIERRE_PROYECTO'] },
  // #280, segunda pasada: los dos espejos.
  { ruta: 'components/ChallengeLifecycle.tsx', constantes: ['MIN_MOTIVO_DESAFIO'] },
  {
    ruta: 'app/(protected)/admin/organizations/page.tsx',
    constantes: ['MIN_NOMBRE_LEGAL_ORGANIZACION'],
  },
];

/**
 * Los servicios de la web: antes llevaban su copia (`MIN_FUNDAMENTO = 20` en
 * services/funding.ts, `MIN_RAZON = 20` en services/knowledge.ts). No importan
 * nada, pero tampoco pueden declarar un mínimo propio.
 */
const SERVICIOS_WEB = ['services/funding.ts', 'services/knowledge.ts'];

/** Los nombres que el fichero importa de `@vt/contracts` (comillas simples o dobles). */
const importados = (fuente: string) =>
  [...fuente.matchAll(/import \{([^}]*)\} from ["']@vt\/contracts["']/g)]
    .flatMap((m) => m[1]!.split(','))
    .map((n) => n.trim())
    .filter(Boolean);

/**
 * Una comparación de longitud contra un número escrito a mano: `x.length < 3`,
 * `x.trim().length <= 2`. `> 0` no cuenta: es «no vacío», no un mínimo de
 * contrato, y aparece en listas (`condiciones.length > 0`).
 */
const NUMERO_SUELTO = /\.length\s*<=?\s*\d/;
/** Un mínimo declarado localmente con su número: `const MIN_ETIQUETA = 3;`. */
const MINIMO_LOCAL = /\bconst\s+MIN(?:IMO)?_[A-Z_]+\s*=\s*\d/;
/**
 * En pantalla, el número escrito en la nota o en el atributo nativo: «en al
 * menos 10 caracteres» (projects/[id] hasta #280) o `minLength={3}`
 * (IndicatorCatalog hasta #280).
 */
const NOTA_A_MANO = /al menos \d+\s+caracteres|minLength=\{\d|\(\d+-\d+ caracteres\)/;

const CASOS: Array<{ servicio: keyof typeof FUENTE; constante: string; mensaje: string }> = [
  { servicio: 'knowledge', constante: 'MIN_TITULO_ACTIVO', mensaje: 'El activo necesita un título' },
  { servicio: 'training', constante: 'MIN_TITULO_BRECHA', mensaje: 'La brecha necesita un título' },
  { servicio: 'training', constante: 'MIN_TITULO_GRUPO', mensaje: 'El grupo necesita un título' },
  { servicio: 'training', constante: 'MIN_TITULO_OFERTA', mensaje: 'La oferta necesita un título' },
  {
    servicio: 'training',
    constante: 'MIN_NOMBRE_INSCRIPCION',
    mensaje: 'a nombre de quién va la inscripción',
  },
  {
    servicio: 'funding',
    constante: 'MIN_NOMBRE_FINANCIAMIENTO',
    mensaje: 'necesita un nombre de al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres',
  },
  {
    servicio: 'funding',
    constante: 'MIN_ETIQUETA_ITEM_POSTULACION',
    mensaje: 'El ítem necesita un nombre de al menos ${MIN_ETIQUETA_ITEM_POSTULACION} caracteres',
  },
  // #280 — cada mensaje dice el mínimo leyendo la constante.
  {
    servicio: 'funding',
    constante: 'MIN_FUNDAMENTO_PREEVALUACION',
    mensaje: 'El fundamento necesita al menos ${MIN_FUNDAMENTO_PREEVALUACION} caracteres',
  },
  {
    servicio: 'matching',
    constante: 'MIN_FUNDAMENTO_CANDIDATO',
    mensaje: 'El fundamento necesita al menos ${MIN_FUNDAMENTO_CANDIDATO} caracteres',
  },
  {
    servicio: 'matching',
    constante: 'MIN_MOTIVO_DESCARTE_CANDIDATO',
    mensaje: 'Descartar necesita un motivo de al menos ${MIN_MOTIVO_DESCARTE_CANDIDATO} caracteres',
  },
  {
    servicio: 'knowledge',
    constante: 'MIN_RAZON_ACTIVO',
    mensaje: 'Publicar necesita una razón de al menos ${MIN_RAZON_ACTIVO} caracteres',
  },
  {
    servicio: 'knowledge',
    constante: 'MIN_APRENDIZAJE',
    mensaje: 'Un aprendizaje necesita al menos ${MIN_APRENDIZAJE} caracteres',
  },
  {
    servicio: 'agreements',
    constante: 'MIN_MOTIVO_TERMINO_CONVENIO',
    mensaje: 'Terminar un convenio necesita un motivo de al menos ${MIN_MOTIVO_TERMINO_CONVENIO} ',
  },
  {
    servicio: 'oferta',
    constante: 'MIN_NOMBRE_CARRERA',
    mensaje: 'El nombre de la carrera necesita al menos ${MIN_NOMBRE_CARRERA} caracteres',
  },
  {
    servicio: 'estudiantes',
    constante: 'MIN_NOMBRE_ESTUDIANTE',
    mensaje: 'Indica el nombre de la estudiante (al menos ${MIN_NOMBRE_ESTUDIANTE} caracteres).',
  },
  {
    servicio: 'internships',
    constante: 'MIN_AREA_EMPRESA_PRACTICA',
    mensaje:
      'El área de la empresa debe tener entre ${MIN_AREA_EMPRESA_PRACTICA} y 120 caracteres',
  },
  {
    servicio: 'internships',
    constante: 'MIN_MOTIVO_DESCARTE_POSTULACION',
    mensaje: 'Descartar necesita un motivo de al menos ${MIN_MOTIVO_DESCARTE_POSTULACION} caracteres',
  },
  {
    servicio: 'internships',
    constante: 'MIN_NOTA_CIERRE_PRACTICA',
    mensaje: 'Cerrar una práctica necesita decir cómo terminó, en al menos ${MIN_NOTA_CIERRE_PRACTICA} ',
  },
  {
    servicio: 'internships',
    constante: 'MIN_RESUMEN_SEGUIMIENTO',
    mensaje: 'en al menos ${MIN_RESUMEN_SEGUIMIENTO} caracteres',
  },
  {
    servicio: 'meetings',
    constante: 'MIN_ACUERDO',
    mensaje: 'El acuerdo necesita al menos ${MIN_ACUERDO} caracteres',
  },
  {
    servicio: 'meetings',
    constante: 'MIN_ACTA',
    mensaje: 'El acta necesita contenido: al menos ${MIN_ACTA} caracteres',
  },
  {
    servicio: 'meetings',
    constante: 'MIN_ETIQUETA_PARTICIPANTE',
    mensaje: '${MIN_ETIQUETA_PARTICIPANTE} caracteres',
  },
  {
    servicio: 'projects',
    constante: 'MIN_NOTA_CIERRE_PROYECTO',
    mensaje: 'El cierre necesita una nota de al menos ${MIN_NOTA_CIERRE_PROYECTO} caracteres',
  },
  {
    servicio: 'indicators',
    constante: 'MIN_FUENTE_MEDICION',
    mensaje: 'en al menos ${MIN_FUENTE_MEDICION} ',
  },
  // #280, tercera pasada — eran espejos hasta que el API los importó.
  {
    servicio: 'challenges',
    constante: 'MIN_MOTIVO_DESAFIO',
    mensaje: 'con al menos ${MIN_MOTIVO_DESAFIO} caracteres',
  },
  {
    servicio: 'platform-admin.controller',
    constante: 'MIN_NOMBRE_LEGAL_ORGANIZACION',
    mensaje: '(entre ${MIN_NOMBRE_LEGAL_ORGANIZACION} y 200 caracteres)',
  },
];

describe('#274/#277 · el API mide con la constante compartida', () => {
  for (const { servicio, constante, mensaje } of CASOS) {
    it(`${constante} en ${servicio}`, () => {
      const fuente = FUENTE[servicio];
      // Se lee el servicio de verdad: si la ruta o el mensaje se movieran, esto lo dice.
      expect(fuente).toContain(mensaje);
      expect(importados(fuente)).toContain(constante);
      expect(fuente).toContain(`.length < ${constante}`);
    });
  }

  it('ninguna longitud de esos servicios se mide contra un número escrito a mano', () => {
    const aMano = Object.entries(FUENTE).flatMap(([s, texto]) =>
      texto
        .split('\n')
        .filter((l) => NUMERO_SUELTO.test(l) || MINIMO_LOCAL.test(l))
        .map((l) => `${s}: ${l.trim()}`),
    );
    expect(aMano).toEqual([]);
  });

  it('#280 · toda constante MIN_* de minimos.ts la usa algún servicio del API', () => {
    // Un mínimo que el contrato publica y ningún servicio compara es un número
    // que la pantalla anuncia y el API no impone.
    const contrato = leer(resolve(__dirname, '../../../../packages/contracts/src/minimos.ts'));
    const nombres = [...contrato.matchAll(/export const (MIN_[A-Z_]+) =/g)].map((m) => m[1]!);
    expect(nombres.length).toBeGreaterThanOrEqual(21);
    const todo = Object.values(FUENTE).join('\n');
    const sinUso = nombres.filter((n) => !todo.includes(`.length < ${n}`));
    expect(sinUso).toEqual([]);
  });

  it('#280 · las dos comparaciones del nombre legal (alta y corrección) leen la constante', () => {
    // Una sola daría por buena la otra con el número a mano en otra forma.
    const veces = FUENTE['platform-admin.controller'].split('.length < MIN_NOMBRE_LEGAL_ORGANIZACION').length - 1;
    expect(veces).toBe(2);
    expect(typeof contrato.MIN_NOMBRE_LEGAL_ORGANIZACION).toBe('number');
  });
});

describe('#277 · la pantalla lee el mismo número, no uno propio', () => {
  for (const { ruta, constantes } of PANTALLAS) {
    it(`${ruta} importa ${constantes.join(', ')} y no escribe un mínimo a mano`, () => {
      const texto = WEB(ruta);
      for (const c of constantes) expect(importados(texto)).toContain(c);
      const aMano = texto
        .split('\n')
        .filter((l) => NUMERO_SUELTO.test(l) || MINIMO_LOCAL.test(l) || NOTA_A_MANO.test(l))
        .map((l) => l.trim());
      expect(aMano).toEqual([]);
    });
  }

  for (const ruta of SERVICIOS_WEB) {
    it(`#280 · ${ruta} no declara un mínimo propio`, () => {
      const aMano = WEB(ruta)
        .split('\n')
        .filter((l) => MINIMO_LOCAL.test(l) || /export const MIN_/.test(l));
      expect(aMano).toEqual([]);
    });
  }
});

describe('#277 · la regla del número suelto muerde', () => {
  // Sin esto, un regex roto (que no casa nada) dejaría la suite en verde.
  it.each([
    'if (v.length < 3) validacion("…");',
    'if (label.length <3) validacion("…");',
    'disabled={etiqueta.trim().length <= 2}',
  ])('detecta «%s»', (linea) => {
    expect(NUMERO_SUELTO.test(linea)).toBe(true);
  });
  it('detecta un mínimo declarado con su número', () => {
    expect(MINIMO_LOCAL.test('const MIN_ETIQUETA = 3;')).toBe(true);
    expect(MINIMO_LOCAL.test('export const MIN_FUNDAMENTO = 20;')).toBe(true);
    // El que se escapó a la primera pasada: no se llamaba `MIN_`.
    expect(MINIMO_LOCAL.test('const MINIMO_DE_MOTIVO = 10;')).toBe(true);
  });
  it('detecta el rango escrito en la leyenda del formulario', () => {
    expect(NOTA_A_MANO.test('Nombre legal (2-200 caracteres), tipo')).toBe(true);
  });
  it.each(['Cómo terminó el proyecto, en al menos 10 caracteres.', 'minLength={3}'])(
    'detecta la nota o el atributo con el número escrito: «%s»',
    (linea) => {
      expect(NOTA_A_MANO.test(linea)).toBe(true);
    },
  );
  it('no confunde la nota que lee la constante', () => {
    expect(NOTA_A_MANO.test('en al menos {MIN_NOTA_CIERRE_PROYECTO} caracteres.')).toBe(false);
  });
  it.each(['if (v.length < MIN_NOMBRE_FINANCIAMIENTO) {', 'condiciones.length > 0'])(
    'no confunde «%s» con un número suelto',
    (linea) => {
      expect(NUMERO_SUELTO.test(linea)).toBe(false);
    },
  );
});
