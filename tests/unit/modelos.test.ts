import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { baseDe, buscadoEn, citaDe } from '@lib/domain/evidencia';
import { getAllTools } from '@lib/data/catalog';
import { decideFilters } from '@lib/data/category-page';
import {
  CANDIDATE_FILTERS,
  MIN_BLOQUE,
  MODEL_CAPABILITIES,
  conApiGratis,
  conPesosAbiertos,
  enChatGratis,
  modelCapabilityCount,
  modelTools,
  pequenosEnLocal,
  parSinHerencia,
  porApi,
  respuestaCorta,
  withCapability,
} from '@lib/data/modelos';

/**
 * Lo que /modelos promete, como afirmaciones ejecutables.
 *
 * Dos reglas cargan con casi todo el peso aquí, y las dos son sobre no
 * heredar: una forma de acceso no dice nada de las demás, y «pesos abiertos»
 * no dice nada sobre la licencia.
 */

const modelos = modelTools();
const bySlug = new Map(getAllTools().map((t) => [t.slug, t]));

/*
 * Antes había que leer `src/data/tools-v2.json` a mano para comprobar las
 * citas: `evidence` no pasaba por el esquema y la ficha hidratada no la
 * llevaba, así que una prueba sobre el objeto publicado aprobaba siempre.
 * Desde la fase de cobertura de datos la evidencia es parte de la ficha, y
 * esto se comprueba sobre lo que de verdad se publica.
 */

describe('qué entra en /modelos', () => {
  it('sólo modelos, no lo que sirve para ejecutarlos', () => {
    /*
     * Ollama es la forma de ejecutar un modelo; LM Studio, una aplicación;
     * Hugging Face Spaces, un hub. Los tres vivían en `modelos-open-source` y
     * ninguno es un modelo. Es el error que esta vertical existía para cometer.
     */
    const slugs = new Set(modelos.map((t) => t.slug));
    for (const ajeno of ['ollama', 'lm-studio', 'hugging-face-spaces', 'gemini-cli']) {
      expect(slugs.has(ajeno), `${ajeno} no es un modelo`).toBe(false);
    }
  });

  it('todo lo que entra es kind model y genera texto', () => {
    for (const tool of modelos) {
      expect(tool.kind, tool.slug).toBe('model');
      expect(tool.capabilities, tool.slug).toContain('text-generation');
    }
  });

  it('los modelos de las otras verticales se quedan en las suyas', () => {
    /*
     * Whisper transcribe, Kokoro habla, Wan 2.2 genera vídeo. Son modelos, y
     * `kind` lo dice, pero no responden a lo que se viene a preguntar aquí.
     */
    const slugs = new Set(modelos.map((t) => t.slug));
    for (const otro of ['whisper', 'kokoro', 'f5-tts', 'audiocraft', 'wan-2-2', 'ltx-video']) {
      expect(slugs.has(otro), `${otro} pertenece a otra vertical`).toBe(false);
    }
  });
});

describe('las tres puertas no se heredan', () => {
  it('tener pesos abiertos no implica capa gratuita de API', () => {
    /*
     * Las dos puertas conviven —Gemma 4 tiene pesos Apache 2.0 y además sale
     * con «Free Tier: Available» en la tabla de precios de Gemini— pero una no
     * se deduce de la otra. Lo que esto vigila es que la mayoría de los
     * descargables NO tenga capa gratuita de API, que es lo que pasaría si
     * alguien decidiera rellenar el campo por analogía.
     */
    const descargables = conPesosAbiertos(modelos);
    const conAmbas = descargables.filter((t) => t.access.apiFree === 'yes');
    expect(descargables.length).toBeGreaterThan(0);
    expect(conAmbas.length, 'las dos puertas a la vez son la excepción').toBeLessThan(
      descargables.length / 2
    );

    for (const tool of conAmbas) {
      expect(tool.evidence.length, `${tool.slug} afirma las dos: hace falta cita`).toBeGreaterThan(0);
    }
  });

  it('la capa gratuita se decide por modelo, no por fabricante', () => {
    /*
     * El caso que lo demuestra, y son dos filas de la misma tabla: Gemini
     * Flash dice «Free Tier: Available» y Gemini Pro dice «Not available».
     */
    expect(bySlug.get('gemini-3-flash')!.access.apiFree).toBe('yes');
    expect(bySlug.get('gemini-3-pro')!.access.apiFree).toBe('no');
  });

  it('una puerta sin comprobar nunca se convierte en un no', () => {
    for (const tool of modelos) {
      for (const puerta of ['chat', 'chatFree', 'api', 'apiFree', 'weights'] as const) {
        expect(['yes', 'no', 'partial', 'unverified'], `${tool.slug}.${puerta}`).toContain(
          tool.access[puerta]
        );
      }
    }
  });

  it('el bloque de gratis en la nube sólo lleva capa gratuita de API', () => {
    for (const tool of conApiGratis(modelos)) {
      expect(tool.access.apiFree, tool.slug).toBe('yes');
    }
  });

  it('el de chat gratis exige las dos cosas: que haya chat y que sea gratis', () => {
    for (const tool of enChatGratis(modelos)) {
      expect(tool.access.chat, tool.slug).toBe('yes');
      expect(tool.access.chatFree, tool.slug).toBe('yes');
    }
  });
});

describe('pesos abiertos no es open source', () => {
  it('los de licencia propia no se declaran OSI', () => {
    for (const slug of ['llama-4', 'kimi-k2', 'qwen3-max', 'glm-5']) {
      const tool = bySlug.get(slug)!;
      expect(tool.openSource, slug).toBe('weights');
      expect(tool.access.weights, slug).toBe('yes');
    }
  });

  it('los permisivos de verdad sí', () => {
    /*
     * GLM salió de esta lista el 17 de octubre de 2026. GLM-5.2 era MIT; GLM-5.3
     * (25 de agosto) trae licencia propia, casi MIT pero con una revisión de
     * seguridad obligatoria para negocios de modelo como servicio de más de
     * 10.000 millones. Una condición así ya no es OSI, por pequeña que sea.
     */
    for (const slug of ['qwen3-27b', 'phi-4', 'deepseek-v4-pro', 'gemma-4']) {
      expect(bySlug.get(slug)!.openSource, slug).toBe('yes');
    }
  });

  it('la condición de GLM-5.3 está citada de su licencia', () => {
    const glm = bySlug.get('glm-5')!;
    const ev = glm.evidence.find((e) => e.field === 'freePlan.commercialUse');
    expect(ev?.outcome).toBe('stated');
    expect(ev?.quote).toMatch(/sell copies/);
    expect(ev?.quote).toMatch(/security review/);
    expect(glm.freePlan.commercialUse).toBe('partial');
  });

  it('la misma familia puede tener dos licencias, y se distingue', () => {
    /*
     * Qwen publica el 27B con Apache 2.0 y el grande con una licencia propia
     * llamada «qwen3.8-max». Decir «Qwen es open source» sería falso para uno
     * de los dos.
     */
    expect(bySlug.get('qwen3-27b')!.licence).toBe('Apache-2.0');
    expect(bySlug.get('qwen3-max')!.licence).toMatch(/no OSI/);
  });

  it('todo lo que dice tener pesos abiertos declara su licencia', () => {
    for (const tool of conPesosAbiertos(modelos)) {
      expect(tool.licence ?? tool.licences.weights, tool.slug).toBeTruthy();
    }
  });

  it('las condiciones de las licencias propias están citadas', () => {
    /*
     * Una licencia propia que restringe el uso comercial es una afirmación
     * fuerte sobre un fabricante: tiene que ir con la frase que la sostiene,
     * no con un resumen nuestro.
     */
    for (const slug of ['llama-4', 'kimi-k2']) {
      const tool = bySlug.get(slug)!;
      const cita = tool.evidence.find((e) => e.field === 'freePlan.limits')?.quote;
      expect(cita, `${slug} restringe el uso comercial sin citar la licencia`).toBeTruthy();
      expect(tool.freePlan.commercialUse, slug).toBe('partial');
    }
  });
});

describe('bloques', () => {
  it('ninguno se levanta con menos de tres', () => {
    for (const [nombre, lista] of [
      ['código', withCapability(modelos, 'code-generation')],
      ['razonamiento', withCapability(modelos, 'reasoning')],
      ['multimodal', withCapability(modelos, 'vision')],
      ['pequeños', pequenosEnLocal(modelos)],
      ['api', porApi(modelos)],
      ['gratis por API', conApiGratis(modelos)],
    ] as const) {
      expect(lista.length, `${nombre} necesita ${MIN_BLOQUE}`).toBeGreaterThanOrEqual(MIN_BLOQUE);
    }
  });

  it('«gratis en un chat» se cuenta en la página, con su número y su plural', () => {
    /*
     * No llegaba a bloque y la página lo explicaba con una cifra. El 17 de
     * octubre de 2026 pasó a tres —Sonnet 5.5 y Haiku 5.5 en claude.ai,
     * Mistral Large en Le Chat—: la tabla de planes de Claude da al gratuito
     * las gamas Sonnet y Haiku. Que haya bloque propio es una decisión de
     * diseño pendiente; lo que no puede pasar es que la frase diga «3
     * confirmado».
     */
    const n = enChatGratis(modelos).length;
    expect(n).toBeGreaterThan(0);
    for (const t of enChatGratis(modelos)) expect(t.access.chatWhere, t.slug).toBeTruthy();
    const pagina = readFileSync(new URL('../../src/pages/modelos.astro', import.meta.url), 'utf8');
    expect(pagina).toContain("chatGratis.length === 1 ? 'confirmado' : 'confirmados'");
  });

  it('cada bloque contiene sólo lo que su título dice', () => {
    for (const cap of ['code-generation', 'reasoning', 'vision'] as const) {
      for (const tool of withCapability(modelos, cap)) {
        expect(tool.capabilities, `${tool.slug} / ${cap}`).toContain(cap);
      }
    }
    for (const tool of pequenosEnLocal(modelos)) {
      expect(tool.hosting, tool.slug).not.toBe('cloud');
      expect(tool.startEffort, tool.slug).toBe('install');
    }
  });
});

describe('sin ranking de inteligencia', () => {
  it('ninguna capacidad viene de un adjetivo de marketing', () => {
    const marketing = /frontier|state of the art|más inteligente|mejor modelo/i;
    for (const tool of modelos) {
      for (const ev of tool.evidence) {
        if (ev.field !== 'capabilities' || !ev.quote) continue;
        expect(ev.quote, `${tool.slug}: la cita no puede ser un eslogan`).not.toMatch(
          /^(the )?(most|best) /i
        );
      }
      expect(tool.tagline, tool.slug).not.toMatch(marketing);
    }
  });

  it('las capacidades que se enseñan están en el vocabulario de la vertical', () => {
    for (const tool of modelos) {
      const visibles = tool.capabilities.filter((c) =>
        (MODEL_CAPABILITIES as readonly string[]).includes(c)
      );
      expect(modelCapabilityCount(tool), tool.slug).toBe(visibles.length);
    }
  });

  it('cada modelo enseña al menos una capacidad', () => {
    for (const tool of modelos) {
      expect(modelCapabilityCount(tool), tool.slug).toBeGreaterThan(0);
    }
  });
});

describe('filtros de modelos', () => {
  const decisions = decideFilters(modelos, CANDIDATE_FILTERS);

  it('cada filtro escondido dice por qué', () => {
    for (const d of decisions.filter((x) => !x.shown)) {
      expect(d.reason, d.filter.id).not.toBe('');
    }
  });

  it('ninguno enseñado deja la lista vacía', () => {
    for (const d of decisions.filter((x) => x.shown)) {
      expect(modelos.filter(d.filter.matches).length, d.filter.id).toBeGreaterThan(0);
    }
  });

  it('no enseña dos filtros que hoy seleccionan lo mismo', () => {
    const sets = decisions
      .filter((d) => d.shown)
      .map((d) => modelos.filter(d.filter.matches).map((t) => t.slug).sort().join('|'));
    expect(new Set(sets).size).toBe(sets.length);
  });
});

describe('la verificación de modelos', () => {
  it('lo que no se pudo leer se queda sin afirmar, no en no', () => {
    /*
     * OpenAI y xAI devuelven 403 a toda lectura automática de sus páginas de
     * consumo, así que no se puede saber qué modelo sirve su plan gratuito.
     * Eso es `unverified`; ponerlo en `no` sería afirmar algo que no se ha
     * comprobado, y en la dirección contraria a la que nos beneficia.
     */
    expect(bySlug.get('gpt-5-6')!.access.chatFree).toBe('unverified');
    expect(bySlug.get('grok-4')!.access.chatFree).toBe('unverified');
  });

  it('lo que sí se leyó se afirma con su cita', () => {
    for (const slug of ['gemini-3-flash', 'gemini-3-pro', 'deepseek-v4-pro', 'qwen3-27b']) {
      const ev = bySlug.get(slug)!.evidence;
      expect(ev.length, slug).toBeGreaterThan(0);
      for (const prueba of ev) {
        expect(prueba.sourceUrl, slug).toMatch(/^https:\/\//);
        expect(citaDe(prueba) ?? baseDe(prueba) ?? buscadoEn(prueba), slug).toBeTruthy();
      }
    }
  });

  it('ningún modelo de pago se disfraza de gratuito', () => {
    for (const slug of ['gpt-5-6', 'gemini-3-pro', 'grok-4']) {
      expect(bySlug.get(slug)!.freeModel, slug).toBe('paid_only');
    }
    /*
     * Claude Opus pasó de «de pago» a «sólo prueba» el 17 de octubre de 2026:
     * la API da «a small amount of free credits» a las cuentas nuevas. Prueba
     * no es capa gratuita, y eso es lo que se exige.
     *
     * El 5 de diciembre de 2026 volvió a «de pago»: la documentación dice que
     * las cuentas nuevas «don’t include free credits».
     */
    const opus = bySlug.get('claude-opus-5')!;
    expect(opus.freeModel).toBe('paid_only');
    expect(opus.freePlan.creditReset).toBe('none');
    expect(opus.access.apiFree).toBe('no');
  });

  it('el precio, cuando se enseña, dice de qué versión es', () => {
    for (const slug of ['gpt-5-6', 'claude-opus-5', 'gemini-3-pro']) {
      const limites = bySlug.get(slug)!.freePlan.limits.join(' ');
      expect(limites, slug).toMatch(/\$|\/M/);
    }
  });
});

describe('la respuesta corta de /modelos', () => {
  const tools = modelTools();
  const corta = respuestaCorta(tools);

  it('sus tres cifras son las de las tres puertas, sin escribir nada a mano', () => {
    expect(corta.chat).toEqual(enChatGratis(tools));
    expect(corta.api).toEqual(conApiGratis(tools));
    expect(corta.pesos).toEqual(conPesosAbiertos(tools));
  });

  it('la fecha es la de la revisión más reciente, no la de hoy', () => {
    const max = tools.map((t) => t.lastVerifiedAt).sort().at(-1);
    expect(corta.revisadaEl).toBe(max);
  });

  it('los últimos añadidos van del más nuevo al más viejo', () => {
    expect(corta.recientes).toHaveLength(3);
    const fechas = corta.recientes.map((t) => t.detectedAt);
    expect([...fechas].sort().reverse()).toEqual(fechas);
  });

  it('el ejemplo de «no se hereda» sale de dos modelos de la misma página con respuestas distintas', () => {
    const par = parSinHerencia(tools);
    expect(par).not.toBeNull();
    const [libre, otro] = par!;
    expect(libre.officialUrl).toBe(otro.officialUrl);
    expect(libre.access.apiFree).toBe('yes');
    expect(otro.access.apiFree).toBe('no');
  });

  it('la página ya no lleva versiones de modelo escritas a mano', () => {
    const pagina = readFileSync('src/pages/modelos.astro', 'utf8');
    expect(pagina).not.toMatch(/Gemini \d/);
    expect(pagina).not.toMatch(/devuelven 403/);
  });
});
