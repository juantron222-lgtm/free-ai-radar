import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Lo que se marca como FAQPage se ve en la página.
 *
 * Hasta el 12 de diciembre de 2026 las cinco verticales (modelos, código,
 * audio, imagen y agentes) publicaban sus preguntas sólo en el JSON-LD. Google
 * pide que el contenido marcado sea visible, y el lector que llegaba con esa
 * pregunta no encontraba la respuesta. Esta prueba lee el código de cada página
 * que llama a `faqSchema` y exige que también pinte las preguntas.
 */
const paginas = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const ruta = join(dir, f);
    return statSync(ruta).isDirectory() ? paginas(ruta) : ruta.endsWith('.astro') ? [ruta] : [];
  });

describe('las preguntas frecuentes marcadas se ven', () => {
  const conFaq = paginas('src/pages').filter((p) => readFileSync(p, 'utf8').includes('faqSchema('));

  it('hay páginas con preguntas marcadas', () => {
    expect(conFaq.length).toBeGreaterThanOrEqual(5);
  });

  it.each(conFaq)('%s pinta lo que marca', (pagina) => {
    const codigo = readFileSync(pagina, 'utf8');
    const pinta = codigo.includes('<PreguntasFrecuentes') || /\{\s*(faq|p|f)\.(question|pregunta)\s*\}/.test(codigo);
    expect(pinta).toBe(true);
  });
});
