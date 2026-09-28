# Evidencia #235 — auto-dismiss del Toast determinista (28-09-2026)

Rama `fix/235-toast-determinista`, cortada de `origin/main` en `666c336`.
Producto sin tocar: `toast.tsx` y `toast.module.css` no cambian; sólo
`packages/ui/src/components/toast/toast.test.tsx`.

## Causa

La prueba «auto-dismisses after duration» usaba temporizadores reales: un
`setTimeout` de 100 ms en el componente y `waitFor(…, { timeout: 300 })` en la
prueba. `waitFor` con reloj real sólo vuelve a comprobar en su intervalo de
50 ms o cuando muta el DOM, y llamar a `onDismiss` (un `vi.fn`) no lo muta. Al
vencer el tope de 300 ms rechaza con el último error **sin comprobar otra vez**.

Si el hilo de la prueba queda congelado ≥300 ms justo después de arrancar
`waitFor` —CPU compartida con la suite web, recolección de basura, el
planificador de Windows—, al despertar libuv ejecuta los temporizadores
vencidos en orden de vencimiento:

1. intervalo de `waitFor` (50 ms): comprueba, `onDismiss` aún sin llamar, falla
   y se reprograma a «ahora + 50»;
2. temporizador del Toast (100 ms): llama a `onDismiss`;
3. tope de `waitFor` (300 ms): rechaza con el error del paso 1.

## Reproducción determinista

`reproduccion-toast.test.tsx` congela el hilo 350 ms dentro de la primera
comprobación de `waitFor`. No es parte de la suite: se copia, se ejecuta y se
borra. Desde la raíz:

```
cp gobernanza/evidencia/toast-235-20260928/reproduccion-toast.test.tsx packages/ui/src/components/toast/reproduccion-toast.test.tsx
pnpm --dir packages/ui exec vitest run src/components/toast/reproduccion-toast.test.tsx
rm packages/ui/src/components/toast/reproduccion-toast.test.tsx
```

Resultado esperado y obtenido (`reproduccion.log`): el caso ANTES falla con
`expected "spy" to be called with arguments: [ 'test-1' ] / Number of calls: 0`
desde `Timeout.checkRealTimersCallback`; el caso DESPUÉS pasa con la misma
congelación. Sale con código 1 a propósito.

## Arreglo

`describe("auto-dismiss")` con `vi.useFakeTimers()` / `vi.useRealTimers()`:

- 99 ms → ningún cierre; +1 ms → exactamente un cierre con `"test-1"`;
  +1000 ms → sigue en uno;
- `duration=0` → 60 s sin cierre;
- nuevo: desmontar antes de tiempo cancela el cierre.

Ninguna aserción retirada, ningún `skip`, ningún umbral ampliado.

Mutaciones de control sobre `toast.tsx` (revertidas; el diff final no lo toca):

| Mutación | Pruebas que fallan |
|---|---|
| `setTimeout(…, duration - 1)` | auto-dismisses after duration (llamada a los 99 ms) |
| cleanup sin `clearTimeout` | cancela el cierre automatico al desmontarse |
| `setInterval` en vez de `setTimeout` | auto-dismisses after duration (11 llamadas) |

## 20 corridas UI en paralelo con web

`repetir-ui-con-web.mjs` lanza en cada corrida `pnpm --dir apps/web test` y
`pnpm --dir packages/ui test` a la vez y espera a ambas. Una corrida UI sin
línea `Tests` cuenta como fallo.

```
git checkout df51355c530f4299fb6c13f09dd5274f3d74219b
node gobernanza/evidencia/toast-235-20260928/repetir-ui-con-web.mjs 20 <dir-salida>
```

Resultado: ver `corridas-20.log` (resumen por corrida) y la sección
`## Evidencia` del PR.
