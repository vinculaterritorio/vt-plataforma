/**
 * El selector Región→Comuna en cascada (#296), extraído de `NeedForm` (#005,
 * T011) para que lo reutilicen el formulario de la necesidad y el formulario
 * breve del canal territorial sin duplicar la lógica.
 *
 * Lo que se GUARDA como territorio es el CÓDIGO de la comuna (CUT): el
 * selector lo entrega en `communeCut` y el servidor deriva el nombre oficial.
 * En modo `edicion` precarga lo guardado por ese código, y un texto anterior al
 * catálogo que coincida exactamente con una comuna se concilia (se propone su
 * código y se dice). En modo `alta` no hay nada que precargar: arranca vacío.
 * Aquí no se adivina ninguna comuna.
 *
 * La región no se guarda: se deduce de la comuna (FR-014). La cascada es la
 * misma en los dos modos: elegir región carga sus comunas; cambiar de región
 * anula la comuna elegida, porque lo que se ve es lo que se guarda.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Combobox } from '@vt/ui';
import { getComunas, getComunasParaCombobox, getRegiones } from '@/services/territorio';
import styles from './SelectorRegionComuna.module.css';

export interface ValorDeTerritorio {
  /** Nombre de la comuna elegida, o el texto libre anterior al catálogo. */
  territory: string | null;
  /**
   * Código de la comuna elegida (#296). `undefined` = no se sabe (territorio
   * antiguo en texto libre, aún sin casar con el catálogo): no se manda.
   */
  communeCut?: string | null;
}

export interface SelectorRegionComunaProps {
  /** Prefijo de los ids y de `aria-describedby`: «need» o «canal». */
  id: string;
  value: ValorDeTerritorio;
  onCambio: (_parcial: Partial<ValorDeTerritorio>) => void;
  /**
   * `edicion` precarga y concilia lo guardado (NeedForm al editar una
   * necesidad); `alta` arranca vacío (el canal siempre registra algo nuevo).
   */
  modo: 'alta' | 'edicion';
  /**
   * Si es true, los rótulos no dicen «(opcional)» y el formulario que lo usa
   * exige comuna (canal territorial). Si es false/omitido, región y comuna
   * quedan opcionales —necesidades de plataforma, ficha de organización—.
   */
  comunaObligatoria?: boolean;
  /** Campo que el servidor rechazó (`error.details[0].field`), si lo hubo (#219). */
  campoRechazado?: string | null;
}

/** Lo que dice el campo que el servidor rechazó; el detalle va en el aviso de arriba (#219). */
export const AVISO_DEL_CAMPO_RECHAZADO = 'Este campo no se guardó. Revisa el aviso de arriba.';

type Opcion = { value: string; label: string };

const igual = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), 'es', { sensitivity: 'base' }) === 0;

export function SelectorRegionComuna({
  id,
  value,
  onCambio,
  modo,
  comunaObligatoria = false,
  campoRechazado = null,
}: SelectorRegionComunaProps) {
  const [regiones, setRegiones] = useState<Opcion[]>([]);
  const [comunas, setComunas] = useState<Opcion[]>([]);
  const [region, setRegion] = useState('');
  /** La comuna elegida: CUT para el combobox, nombre para lo que se guarda. */
  const [elegida, setElegida] = useState<{ cut: string; nombre: string } | null>(null);
  const [cargandoRegiones, setCargandoRegiones] = useState(true);
  const [cargandoComunas, setCargandoComunas] = useState(false);
  const [sinCatalogo, setSinCatalogo] = useState(false);
  /**
   * Las comunas de la región elegida no se pudieron leer. Antes el fallo
   * dejaba `[]` y el desplegable se apagaba sin decir nada: quien había elegido
   * región no sabía por qué no podía elegir comuna.
   */
  const [sinComunas, setSinComunas] = useState(false);
  /** El territorio guardado no es el nombre de una comuna (texto libre antiguo). */
  const [fueraDeCatalogo, setFueraDeCatalogo] = useState(false);
  /**
   * El territorio guardado era texto sin código y resultó ser exactamente una
   * comuna: se propone su código y se DICE, porque guardar lo va a registrar.
   */
  const [conciliada, setConciliada] = useState(false);
  /**
   * No se pudo leer el catálogo para situar lo guardado. No es lo mismo que
   * «no coincide con ninguna comuna»: eso sólo se afirma si el catálogo respondió.
   */
  const [sinPrecarga, setSinPrecarga] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  useEffect(() => {
    getRegiones()
      .then((data) => {
        if (!vivo.current) return;
        setRegiones(data.map((r) => ({ value: r.codigo, label: r.nombreCorto || r.nombre })));
      })
      .catch(() => {
        if (vivo.current) setSinCatalogo(true);
      })
      .finally(() => {
        if (vivo.current) setCargandoRegiones(false);
      });
  }, []);

  useEffect(() => {
    setSinComunas(false);
    if (!region) {
      setComunas([]);
      return;
    }
    let vigente = true;
    setCargandoComunas(true);
    getComunasParaCombobox(region)
      .then((data) => {
        if (vigente) setComunas(data.map((c) => ({ value: c.cut, label: c.nombre })));
      })
      .catch(() => {
        if (!vigente) return;
        setComunas([]);
        setSinComunas(true);
      })
      .finally(() => {
        if (vigente) setCargandoComunas(false);
      });
    return () => {
      vigente = false;
    };
  }, [region]);

  /*
   * La precarga es de `edicion` (modo del formulario viejo): al crear no hay
   * nada guardado que situar. Dos casos:
   *
   * 1. La necesidad TIENE código (`communeCut`, #296): se busca ESE código en
   *    el catálogo. No se busca el nombre: el código es el dato.
   *
   * 2. La necesidad sólo tiene texto (anterior al catálogo): se busca el nombre.
   *    Si es exactamente una comuna, se propone su código —`onCambio` lo sube
   *    para que «lo que se ve es lo que se guarda»— y se dice. Si no está, o
   *    está más de una vez, no se adivina: se dice cuál es el territorio
   *    guardado y se conserva mientras no se elija otra comuna.
   */
  const territorio = value.territory ?? '';
  const cutGuardado = value.communeCut || '';
  const cutElegido = elegida?.cut ?? '';
  const nombreElegido = elegida?.nombre ?? '';
  // `onCambio` suele ser una función nueva en cada render de la página: en una
  // referencia no vuelve a disparar la precarga.
  const subir = useRef(onCambio);
  useEffect(() => {
    subir.current = onCambio;
  });
  useEffect(() => {
    setSinPrecarga(false);
    if (modo === 'alta' || (!territorio && !cutGuardado)) {
      setFueraDeCatalogo(false);
      return;
    }
    if (cutGuardado ? cutElegido === cutGuardado : nombreElegido && igual(nombreElegido, territorio)) {
      return;
    }
    let vigente = true;
    getComunas()
      .then((todas) => {
        if (!vigente) return;
        const candidatas = cutGuardado
          ? todas.filter((c) => c.cut === cutGuardado)
          : todas.filter((c) => igual(c.nombre, territorio));
        if (candidatas.length === 1) {
          setRegion(candidatas[0]!.region);
          setElegida({ cut: candidatas[0]!.cut, nombre: candidatas[0]!.nombre });
          setFueraDeCatalogo(false);
          if (!cutGuardado) {
            setConciliada(true);
            // Sólo el código: el texto no se toca aquí (el nombre oficial lo
            // pone el servidor al guardar), así que esto no cuenta como edición.
            subir.current({ communeCut: candidatas[0]!.cut });
          }
        } else {
          setFueraDeCatalogo(true);
        }
      })
      .catch(() => {
        if (vigente) setSinPrecarga(true);
      });
    return () => {
      vigente = false;
    };
  }, [modo, territorio, cutGuardado, cutElegido, nombreElegido]);

  function alCambiarRegion(codigo: string) {
    if (codigo === region) return;
    setRegion(codigo);
    // Una comuna de la región anterior ya no vale: lo que se ve es lo que se guarda.
    if (elegida) {
      setElegida(null);
      setConciliada(false);
      onCambio({ territory: null, communeCut: null });
    }
  }

  function alCambiarComuna(cut: string) {
    const opcion = comunas.find((c) => c.value === cut);
    if (!opcion) return;
    setElegida({ cut, nombre: opcion.label });
    setFueraDeCatalogo(false);
    setConciliada(false);
    onCambio({ territory: opcion.label, communeCut: cut });
  }

  function quitarTerritorio() {
    setElegida(null);
    setRegion('');
    setFueraDeCatalogo(false);
    setConciliada(false);
    onCambio({ territory: null, communeCut: null });
  }

  return (
    <div className={styles.territorio}>
      <div className={styles.campo}>
        <Combobox
          id={`${id}-region`}
          label={comunaObligatoria ? 'Región' : 'Región (opcional)'}
          placeholder="Selecciona una región"
          value={region}
          onValueChange={alCambiarRegion}
          options={regiones}
          disabled={cargandoRegiones || sinCatalogo}
          aria-describedby={`${id}-region-ayuda`}
        />
        <p id={`${id}-region-ayuda`} className={styles.ayuda}>
          {sinCatalogo
            ? comunaObligatoria
              ? 'No se pudo cargar el listado de regiones. Reinténtalo antes de enviar.'
              : 'No se pudo cargar el listado de regiones. Puedes guardar igual y elegir el territorio más tarde.'
            : 'Elige la región para poder elegir la comuna.'}
        </p>
      </div>
      <div className={styles.campo}>
        <Combobox
          id={`${id}-commune`}
          label={comunaObligatoria ? 'Comuna' : 'Comuna (opcional)'}
          placeholder={region ? 'Selecciona una comuna' : 'Elige antes la región'}
          value={elegida?.cut ?? ''}
          onValueChange={alCambiarComuna}
          options={comunas}
          disabled={!region || cargandoComunas || comunas.length === 0}
          // El servidor rechaza la comuna como `communeCut` (código que no
          // está en el catálogo) o como `territory` (texto con marcas).
          error={
            campoRechazado === 'territory' || campoRechazado === 'communeCut'
              ? AVISO_DEL_CAMPO_RECHAZADO
              : undefined
          }
          aria-describedby={`${id}-commune-ayuda`}
        />
        <p id={`${id}-commune-ayuda`} className={styles.ayuda}>
          {sinComunas
            ? 'No se pudo cargar el listado de comunas de esa región. Puedes guardar igual y elegir la comuna más tarde, o volver a elegir la región para intentarlo de nuevo.'
            : sinPrecarga && territorio
              ? `Territorio guardado: «${territorio}». No se pudo cargar el listado de comunas para mostrarlo aquí; se conserva tal cual si guardas.`
              : fueraDeCatalogo && territorio
                ? `Territorio guardado: «${territorio}». No coincide con una comuna del listado; se conserva hasta que elijas otra.`
                : conciliada && territorio
                  ? `«${territorio}» estaba escrito como texto libre y coincide con una comuna del listado: se guarda con su código oficial.`
                  : 'La comuna se guarda con su código oficial: así la necesidad aparece en el territorio correcto.'}
        </p>
      </div>
      {territorio && (
        <div className={styles.quitar}>
          <Button type="button" variant="tertiary" size="compact" onClick={quitarTerritorio}>
            Quitar el territorio
          </Button>
        </div>
      )}
    </div>
  );
}
