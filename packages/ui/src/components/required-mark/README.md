# Marca de obligatorio (`RequiredMark`, `RequiredLegend`, `FieldLabel`)

Un solo mecanismo para decir que un campo es obligatorio (#223).

## Uso

```tsx
import { Input, RequiredLegend } from '@vt/ui';

<form>
  <RequiredLegend />          {/* una vez por formulario, antes del primer campo */}
  <Input id="t" label="Título" required />
  <Input id="r" label="Resumen" />
</form>
```

`required` en `Input`, `Textarea`, `Select` o `Combobox` hace dos cosas: pinta el
asterisco junto a la etiqueta y deja `required` en el control nativo, que es lo que
el lector de pantalla anuncia como «obligatorio». No se escriben asteriscos a mano
en la etiqueta: dentro del `<label>` el asterisco entra en el nombre accesible y se
lee «Título asterisco».

## Úsalo cuando… / no lo uses para…

- **Úsalo cuando** el API rechaza el campo vacío. Se lee el servicio del API antes
  de marcar, no se supone.
- **No lo uses** para un campo que el API acepta vacío: un borrador de necesidad
  sin título sigue siendo un borrador (S-005). Marcarlo sería prometer una regla
  que no existe.
- **No lo uses** en un desplegable sin opción vacía: no se puede dejar en blanco.
- **No lo uses** para errores: eso es la prop `error` del campo.
- Un requisito **condicional** («obligatorio salvo para declararlo admisible») no
  lleva asterisco: se dice en `helpText`.

## Estados, densidades, temas, responsive

- No interactivo: los cinco estados del DoD no aplican. La marca acompaña al campo
  también en `disabled` y `readOnly`.
- Hereda el cuerpo de la etiqueta, así que sigue a la densidad del campo
  (comfortable / compact).
- Color `--vt-sem-text-secondary` en claro y oscuro: el mismo par ya medido por
  `check:contrast`. El color no es el portador; lo son la forma y la leyenda.
- 1440 / 1024 / 390: sin cambios; va en línea con la etiqueta y no ocupa ancho
  propio.
