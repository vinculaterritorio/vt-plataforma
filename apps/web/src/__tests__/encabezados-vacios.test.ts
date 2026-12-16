// @vitest-environment node
/**
 * #279 — el nivel del encabezado de cada `EmptyState` es el que su documento pide.
 *
 * `EmptyState` ya no tiene nivel por defecto (el tipo lo exige), pero el
 * compilador no sabe qué encabezado tiene encima cada vacío. Eso lo sabe esta
 * tabla, escrita mirando la página que aloja a cada uno:
 *
 *   · bajo el `<h1>` de la página (PageHeader o un `<h1>` propio), sin ningún
 *     `<h2>` en medio → 2;
 *   · bajo un `<h2>` de sección (`/training`: «Brechas formativas», «Oferta
 *     formativa») → 3.
 *
 * Con el 3 por defecto, diez de los doce vacíos saltaban h1 → h3; `/funding`
 * vacío fue el que axe cazó. Las pruebas de axe de página (funding-encabezados,
 * SinContexto) miden el caso de verdad; ésta cubre al resto, que se renderiza
 * dentro de su página y no en su prueba de componente, donde el primer
 * encabezado de un fragmento suelto nunca es un salto.
 *
 * Si aparece un `EmptyState` en un fichero que la tabla no conoce, falla: hay
 * que mirar su página y escribirlo aquí.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';

const RAIZ = resolve(__dirname, '..');

/* Sólo se leen fuentes del propio repositorio, con rutas armadas aquí. */
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');

function fuentes(dir: string): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(p).isDirectory()) return n === '__tests__' ? [] : fuentes(p);
    return /\.tsx$/.test(n) && !/\.test\.tsx$/.test(n) ? [p] : [];
  });
}

/** Fichero (relativo a src, con `/`) → nivel que deben llevar TODOS sus vacíos. */
const ESPERADO: Record<string, 2 | 3> = {
  'app/(protected)/admin/organizations/page.tsx': 2, // <h1>Organizaciones</h1>
  'app/(protected)/canal-territorial/candidatas/page.tsx': 2, // PageHeader
  'app/(protected)/canal-territorial/validacion/page.tsx': 3, // <h2>Pendientes de decidir</h2>
  'app/(protected)/funding/page.tsx': 2, // PageHeader
  'app/(protected)/indicators/page.tsx': 2, // PageHeader
  'app/(protected)/memberships/page.tsx': 2, // PageHeader
  'app/(protected)/mi-trabajo/page.tsx': 2, // PageHeader
  'app/(protected)/organizations/page.tsx': 2, // PageHeader
  'app/(protected)/units/page.tsx': 2, // PageHeader
  'components/AgreementsList.tsx': 2, // /agreements: PageHeader
  'components/CapabilitiesSearch.tsx': 2, // /capabilities: PageHeader
  'components/CifrasDelTerritorio.tsx': 2, // /territorio/cifras: PageHeader
  'components/ChallengesList.tsx': 2, // /challenges: <h1>Desafíos</h1>
  'components/InternshipsList.tsx': 2, // /internships: PageHeader
  'components/SubjectInternships.tsx': 3, // bajo <h2>Prácticas y tesis asociadas</h2>
  'components/KnowledgeRepository.tsx': 2, // /knowledge: PageHeader
  'components/ProjectsList.tsx': 2, // /projects: PageHeader
  'components/ProcesosObservadosList.tsx': 2, // /procesos: PageHeader
  'components/SinContexto.tsx': 2, // su propio PageHeader
  'components/TrainingGaps.tsx': 3, // /training: <h2>Brechas formativas</h2>
  'components/TrainingOffers.tsx': 3, // /training: <h2>Oferta formativa</h2>
};

/**
 * Cada `<EmptyState …>` con su `headingLevel`, o `null` si no lo declara. Se
 * busca entre la apertura y el `title=`, que todos llevan: las props pueden traer
 * JSX dentro (`icon={<Building2 … />}`), así que cortar en el primer `>` no vale.
 */
const niveles = (texto: string) =>
  texto
    .split(/<EmptyState\b/)
    .slice(1)
    .map((trozo) => {
      const n = /headingLevel=\{(\d)\}/.exec(trozo.slice(0, trozo.search(/\btitle=/)));
      return n ? Number(n[1]) : null;
    });

const USOS = Object.fromEntries(
  fuentes(RAIZ)
    .map((p) => [relative(RAIZ, p).split('\\').join('/'), niveles(leer(p))] as const)
    .filter(([, n]) => n.length > 0),
);

describe('#279 · cada vacío declara el nivel que su página pide', () => {
  it('la tabla conoce todos los ficheros con EmptyState, y sólo esos', () => {
    expect(Object.keys(USOS).sort()).toEqual(Object.keys(ESPERADO).sort());
  });

  for (const [fichero, nivel] of Object.entries(ESPERADO)) {
    it(`${fichero}: h${nivel}`, () => {
      const n = USOS[fichero] ?? [];
      expect(n.length).toBeGreaterThan(0);
      expect(n).toEqual(n.map(() => nivel));
    });
  }

  it('el lector de niveles muerde', () => {
    expect(niveles('<EmptyState\n  headingLevel={3}\n  title="x"\n/>')).toEqual([3]);
    expect(niveles('<EmptyState title="x" />')).toEqual([null]);
  });
});
