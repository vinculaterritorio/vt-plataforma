/**
 * Portada pública — VinculaTerritorio.
 *
 * Úsala cuando: alguien llega sin sesión y necesita saber qué es el producto,
 * quién hace qué y cómo se entra. No la uses para: cifras de impacto que el
 * producto no mide (cero dato sintético), promesas que el código no sostiene, ni
 * para atar la marca a una región: VinculaTerritorio es multi-territorio y Ñuble
 * es el piloto en curso.
 *
 * Quien ya tiene sesión no la ve: middleware.ts lo manda a su trabajo cuando trae
 * la cookie de sesión. Es componente de servidor: sin estado ni efectos, no manda
 * JavaScript propio al navegador.
 *
 * Estilos en page.module.css (solo tokens semánticos). Pruebas:
 * e2e/portada.spec.ts (axe WCAG 2.2 AA en claro y oscuro, recorrido de teclado,
 * 44 px a 390) y src/app/portada.test.ts (contenido y tokens).
 */
import Link from 'next/link';
import styles from './page.module.css';

/** Lo que el producto hace hoy, en el orden en que ocurre (S-005, S-007, S-008). */
const PASOS = [
  {
    titulo: 'Registrar la necesidad',
    texto:
      'Quien representa a una empresa describe lo que necesita. Nace como borrador privado de su organización.',
  },
  {
    titulo: 'Estructurar',
    texto: 'El borrador se completa y se ordena antes de convertirlo, dentro de la organización que lo creó.',
  },
  {
    titulo: 'Convertir en desafío',
    texto: 'La necesidad estructurada pasa a ser un desafío con objetivo y alcance definidos.',
  },
  {
    titulo: 'Dejar historial',
    texto: 'Cada cambio queda en el historial de la necesidad: qué cambió y cuándo.',
  },
] as const;

/*
 * Los tres roles, con la MISMA etiqueta que verá quien entre.
 *
 * Esto es copy público y no una fuente de verdad —la autoridad es el CHECK de
 * `membership.role` (migración 0001) y las etiquetas viven en
 * `services/roles.ts`—. Pero decía «Gestión institucional» donde el producto
 * dice «Gestor institucional», y una portada que nombra los roles distinto de
 * como aparecen dentro es una promesa que se rompe en el primer login.
 *
 * No se importa `ROLE_LABELS` a propósito: esta página es un componente de
 * servidor sin sesión y no debe arrastrar el módulo de roles del área
 * autenticada. Lo que se garantiza es que las etiquetas COINCIDAN, y de eso se
 * encarga una prueba (`portada.test.ts`).
 */
const ROLES = [
  {
    nombre: 'Representante empresarial',
    texto: 'Registra las necesidades de su empresa.',
  },
  {
    nombre: 'Gestor institucional',
    texto: 'Estructura necesidades y las convierte en desafíos desde su institución.',
  },
  {
    nombre: 'Gestor regional',
    texto: 'Trabaja desde el contexto de la organización que coordina el territorio.',
  },
] as const;

export default function LandingPage() {
  return (
    <div className={styles.pagina}>
      <a href="#contenido" className={styles.saltar}>
        Saltar al contenido
      </a>

      <header className={styles.cabecera}>
        <Link href="/" className={styles.marca}>
          VinculaTerritorio
        </Link>
        <nav aria-label="Acceso">
          <Link href="/login" className={styles.accion}>
            Iniciar sesión
          </Link>
        </nav>
      </header>

      <main id="contenido" className={styles.principal}>
        <section className={styles.portada} aria-labelledby="titulo-portada">
          <div className={styles.contenedor}>
            <p className={styles.antetitulo}>Vinculación entre universidad y territorio</p>
            <h1 id="titulo-portada" className={styles.titulo}>
              Las necesidades del territorio, convertidas en desafíos
            </h1>
            <p className={styles.bajada}>
              Empresas, universidades y organizaciones del territorio registran necesidades, las estructuran y las
              convierten en desafíos, cada una desde su propia organización.
            </p>
            <div className={styles.acciones}>
              <Link href="/login" className={styles.accion}>
                Iniciar sesión
              </Link>
              <a href="#como-funciona" className={styles.enlace}>
                Ver cómo funciona
              </a>
            </div>
          </div>
        </section>

        <section id="como-funciona" className={styles.seccion} aria-labelledby="titulo-pasos">
          <div className={styles.contenedor}>
            <h2 id="titulo-pasos" className={styles.subtitulo}>
              Cómo funciona
            </h2>
            <ol className={styles.pasos}>
              {PASOS.map((paso, i) => (
                <li key={paso.titulo} className={styles.paso}>
                  <span className={styles.numero} aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className={styles.pasoTitulo}>{paso.titulo}</h3>
                  <p className={styles.texto}>{paso.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={styles.seccionSuave} aria-labelledby="titulo-privacidad">
          <div className={styles.contenedor}>
            <div className={styles.regla}>
              <h2 id="titulo-privacidad" className={styles.subtitulo}>
                Guardar no es publicar
              </h2>
              <p className={styles.texto}>
                Una necesidad nace como borrador privado: solo la ven las personas con membresía en tu organización.
                Entre organizaciones no se comparte nada por defecto.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.seccion} aria-labelledby="titulo-roles">
          <div className={styles.contenedor}>
            <h2 id="titulo-roles" className={styles.subtitulo}>
              Quién hace qué
            </h2>
            <dl className={styles.roles}>
              {ROLES.map((rol) => (
                <div key={rol.nombre} className={styles.rol}>
                  <dt className={styles.rolNombre}>{rol.nombre}</dt>
                  <dd className={styles.rolTexto}>{rol.texto}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className={`${styles.seccionSuave} ${styles.acceso}`} aria-labelledby="titulo-acceso">
          <div className={styles.contenedor}>
            <h2 id="titulo-acceso" className={styles.subtitulo}>
              Cómo se entra
            </h2>
            <p className={styles.texto}>
              Entras con tu cuenta de Google. Lo que puedes ver y hacer lo define la membresía que te asigna tu
              organización; sin membresía, la cuenta no ve datos de ninguna organización.
            </p>
            <div className={styles.acciones}>
              <Link href="/login" className={styles.accion}>
                Iniciar sesión
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.pie}>
        <p>© 2026 VinculaTerritorio · Piloto en curso en la Región de Ñuble.</p>
      </footer>
    </div>
  );
}
