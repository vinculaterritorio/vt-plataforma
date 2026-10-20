# medir-rama-medir.sh — la función `medir` de scripts/medir-rama.sh, aparte para poder probarla (#383, CONTRA H3).
#
# Se carga con `source`. Necesita de quien la carga: REGISTROS (carpeta de
# registros), FALLOS (entero), RESUMEN (array) y la función `en_el_aparte`.
#
#   medir "<rótulo>" "<regex que muestra>" "<regex que exige>" <orden…>
#
# Verde sólo si la orden sale 0 Y su salida contiene la línea que EXIGE: una
# suite que sale 0 sin decir cuántas pasaron, o con todo saltado, es rojo. Las
# exigencias se escriben con «[1-9][0-9]*»: «0 passed» o «N skipped» no valen.

medir() {
  local rotulo="$1" muestra="$2" exige="$3"; shift 3
  local log="$REGISTROS/medicion.log" estado=0 linea limpio
  echo "▸ $rotulo"
  en_el_aparte
  "$@" >"$log" 2>&1 || estado=$?
  limpio="$(sed 's/\x1b\[[0-9;]*m//g' "$log")"
  linea="$(printf '%s\n' "$limpio" | grep -E "$muestra" | sed 's/^ *//' | awk 'NR>1{printf " · "}{printf "%s", $0}' | cut -c1-200 || true)"
  if [ "$estado" = 0 ] && printf '%s\n' "$limpio" | grep -qE "$exige"; then
    echo "  ✓ $linea"
    RESUMEN+=("✓ $rotulo: $linea")
  else
    [ "$estado" != 0 ] || echo "  ✗ salió 0 pero no imprimió que pasara al menos una: no cuenta como verde"
    echo "  ✗ $rotulo (salida $estado) ${linea:+— $linea}"
    printf '%s\n' "$limpio" | grep -E '^ FAIL|^ +[×✘] |error TS|[0-9]+:[0-9]+ +error|ERR_|Error:' | cut -c1-180 | head -12 | sed 's/^/      /' || true
    RESUMEN+=("✗ $rotulo (salida $estado)")
    FALLOS=$((FALLOS + 1))
  fi
}
