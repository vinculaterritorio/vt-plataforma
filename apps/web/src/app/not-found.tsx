/**
 * Dirección que no existe, o cosa que no puedes ver. No existía: esta es la
 * primera.
 *
 * El texto NO distingue «no existe» de «no tienes permiso», y es deliberado: la
 * API contesta 404 a la necesidad de otra organización precisamente para no
 * confirmar que existe (B3 §33). Si esta pantalla dijera «no tienes permiso»,
 * desharía esa decisión en la última línea del recorrido.
 */
import { EnlaceAccion } from '@/components/EnlaceAccion';
import { ErrorAccionable } from '@/components/ErrorAccionable';

export default function NoEncontrado() {
  return (
    <ErrorAccionable
      titulo="Aquí no hay nada"
      tranquilizador="La dirección es correcta como dirección; lo que no hay es contenido que mostrarte en ella."
      quePaso="O la página no existe, o lo que pides pertenece a otra organización. La plataforma responde igual en los dos casos a propósito: decirte cuál de los dos es confirmaría lo que hay dentro de organizaciones que no son la tuya."
      queHacer="Comprueba el enlace. Si venías siguiendo algo de tu organización, cambia al contexto correcto desde la barra superior y vuelve a entrar."
      acciones={
        <EnlaceAccion href="/mi-trabajo" variante="primario">
          Ir a Mi trabajo
        </EnlaceAccion>
      }
    />
  );
}
