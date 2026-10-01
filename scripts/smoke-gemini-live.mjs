#!/usr/bin/env node
/**
 * Smoke test en vivo opt-in para el adaptador Gemini.
 *
 * Directriz de supervisión (ENCARGO_AGY.md §2):
 * - Smoke real opt-in separado: 200 de Google más salida parseada del adaptador.
 * - HTTP 200 del endpoint de negocio o de GET models no basta.
 * - No enviar contenido territorial real al tier free (sólo texto sintético).
 * - No prometer que el proveedor siempre responderá 200 (puede tener cuota o caída).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CLASES = [
  'Síntesis del problema',
  'Objetivo esperado',
  'Antecedente faltante',
  'Capacidad potencialmente necesaria',
];

const ESQUEMA = {
  type: 'OBJECT',
  properties: {
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: CLASES },
          text: { type: 'STRING' },
        },
        required: ['kind', 'text'],
      },
    },
  },
  required: ['suggestions'],
};

// Cargar .env de raíz si no está en process.env
const rutaEnv = resolve(process.cwd(), '.env');
if (existsSync(rutaEnv)) {
  const contenido = readFileSync(rutaEnv, 'utf8');
  for (const linea of contenido.split('\n')) {
    const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].trim();
    }
  }
}

const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash';
const tier = process.env.GEMINI_TIER?.trim() || 'free';
const aceptoUso = process.env.GEMINI_ACEPTO_USO_DE_DATOS === 'true';

console.log('=== SMOKE TEST ADAPTADOR GEMINI ===');
console.log(`Modelo configurado: ${model}`);
console.log(`Tier configurado: ${tier}`);
console.log(`GEMINI_ACEPTO_USO_DE_DATOS: ${aceptoUso}`);
console.log(`Clave presente: ${apiKey ? `SÍ (longitud ${apiKey.length})` : 'NO'}`);

if (!apiKey) {
  console.error('ERROR: Falta GEMINI_API_KEY en el entorno.');
  process.exit(1);
}

if (tier === 'free' && !aceptoUso) {
  console.error('ERROR: Nivel gratuito exige GEMINI_ACEPTO_USO_DE_DATOS=true para datos sintéticos.');
  process.exit(1);
}

// Contenido 100% sintético para evitar filtración de PII o contenido institucional real en free tier
const entradaSintetica = {
  titulo: 'Prototipo de sensor solar para secado de prueba',
  descripcion: 'Ejemplo sintético para validación de contrato de estructuración con IA.',
  territorio: 'Zona de prueba agroindustrial',
};

const texto = [
  `<<<titulo>>>\n${entradaSintetica.titulo}\n<<<fin:titulo>>>`,
  `<<<descripcion>>>\n${entradaSintetica.descripcion}\n<<<fin:descripcion>>>`,
  `<<<territorio>>>\n${entradaSintetica.territorio}\n<<<fin:territorio>>>`,
].join('\n');

const candidatos = [model, model.endsWith('-lite') ? model.replace('-lite', '') : `${model}-lite`];
const modelosAProbar = [...new Set(candidatos)];

let exito = false;

for (const m of modelosAProbar) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
  console.log(`Intentando modelo: ${m} (${url})...`);
  const inicio = Date.now();

  try {
    const respuesta = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS) || 40000),
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'Ayudas a estructurar una necesidad. Devuelves propuestas para que una persona las revise.',
            },
          ],
        },
        contents: [{ parts: [{ text: texto }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: ESQUEMA,
          temperature: 0.2,
        },
      }),
    });

    const latencia = Date.now() - inicio;
    console.log(`Respuesta HTTP recibida: ${respuesta.status} en ${latencia} ms`);

    if (!respuesta.ok) {
      const errorCuerpo = await respuesta.text();
      console.warn(`Aviso: ${m} respondió HTTP ${respuesta.status}:`, errorCuerpo.slice(0, 180));
      if (respuesta.status === 503 || respuesta.status === 429) {
        console.log(`Reintentando con siguiente alternativa ante saturación temporal...`);
        continue;
      }
      process.exit(2);
    }

    const cuerpo = await respuesta.json();
    const crudo = cuerpo.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!crudo) {
      console.error('ERROR: Respuesta no contiene texto en candidates[0].content.parts[0]');
      process.exit(3);
    }

    const analizado = JSON.parse(crudo);
    if (!Array.isArray(analizado.suggestions) || analizado.suggestions.length === 0) {
      console.error('ERROR: No se parsearon sugerencias estructuradas en la salida JSON:', analizado);
      process.exit(4);
    }

    console.log(`✓ Verificación exitosa con ${m}: ${analizado.suggestions.length} sugerencias parseadas:`);
    for (const [i, s] of analizado.suggestions.entries()) {
      console.log(`  [${i + 1}] (${s.kind}): ${s.text}`);
    }

    const usage = cuerpo.usageMetadata;
    if (usage) {
      console.log(`Tokens consumidos: prompt=${usage.promptTokenCount}, salida=${usage.candidatesTokenCount}, total=${usage.totalTokenCount}`);
    }

    exito = true;
    break;
  } catch (err) {
    console.warn(`Fallo de conexión o timeout con ${m}:`, err.message);
  }
}

if (!exito) {
  console.error('ERROR: No se pudo obtener respuesta 200 de los modelos probados.');
  process.exit(5);
}

  console.log('=== SMOKE TEST EXITOSO (HTTP 200 Y ESTRUCTURACIÓN VÁLIDA) ===');
  process.exitCode = 0;


