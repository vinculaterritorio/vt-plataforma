export * from "./ai.port";
export * from "./ai.registry";
// El adaptador de pruebas NO se reexporta (#297): fuera del módulo no hay razón
// para construirlo, y quien lo necesita en una suite lo importa de su fichero.
// El único que lo instancia es `ai.registry`, detrás de `adaptadorDePruebasPermitido`.
export * from "./gemini.adapter";
export * from "./usage.service";
export * from "./agentes.catalogo";
export * from "./agentes.service";
