import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { LIVE_ADRESSE, LIVE_DOMAIN } from './src/lib/adressen';
import { MARKE } from './src/lib/marke';

const hier = fileURLToPath(new URL('.', import.meta.url));

/**
 * TESTSEITE (TEST_ADRESSE in src/lib/adressen.ts). Baut der Deploy-Lauf fuer die
 * Testseite (`VITE_UMGEBUNG=test`), bekommt JEDE Seite ein Band
 * "Testversion", ein noindex und "[Test]" im Titel — so verwechselt niemand
 * die Tabs, und Suchmaschinen bleiben draussen. Die Live-Seite baut ohne.
 */
function testkennzeichen(): Plugin {
  return {
    name: 'testkennzeichen',
    transformIndexHtml: (html) => ({
      html: html.replace('<title>', '<title>[Test] '),
      tags: [
        { tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' },
        { tag: 'style', children: '@media print{#testversion{display:none}}', injectTo: 'head' },
        {
          tag: 'div',
          attrs: {
            id: 'testversion',
            role: 'note',
            style: 'background:#f59e0b;color:#111827;font:600 12px/1.5 system-ui,sans-serif;'
              + 'text-align:center;padding:3px 12px',
          },
          children: `TESTVERSION — Änderungen hier sind noch nicht live. Die Live-Seite ist ${LIVE_DOMAIN}.`,
          injectTo: 'body-prepend',
        },
      ],
    }),
  };
}

const URHEBERHINWEIS = `/*! ${MARKE} — (c) ${new Date().getFullYear()} Betreiber laut ${LIVE_ADRESSE}/impressum.
 * Alle Rechte vorbehalten. Urheberrechtlich geschuetzt (§§ 69a ff. UrhG). Kopieren, Bearbeiten,
 * Zurueckentwickeln und Weiterverwenden des Programmcodes und der Rechenlogik nur nach den
 * Nutzungsbedingungen: ${LIVE_ADRESSE}/nutzungsbedingungen */`;

export default defineConfig({
  plugins: [react(), ...(process.env.VITE_UMGEBUNG === 'test' ? [testkennzeichen()] : [])],
  // Der Web Worker (Projektion im Hintergrund) wird getrennt gebaut — er
  // traegt die ganze Engine und bekommt denselben Hinweis.
  worker: { rollupOptions: { output: { banner: URHEBERHINWEIS } } },
  build: {
    target: 'es2022',
    // Statisches Bundle, ausgeliefert ueber ein CDN. Die Berechnung laeuft im
    // Browser — die Serverlast ist damit unabhaengig von der Nutzerzahl.
    rollupOptions: {
      // Einstiegspunkte: der Rechner, die Landingpage zum
      // Altersvorsorgedepot, der Vorsorge-Check, die drei
      // Arbeitgeber-Seiten (Matching-Modell, Zuschussmodell, Festbetrag) sowie
      // Impressum, Datenschutz und Nutzungsbedingungen (ein Bundle, drei Seiten). Die Landingpages sollen
      // schnell laden und nicht das ganze Bundle des Rechners mitziehen;
      // Rollup trennt sie deshalb und teilt nur, was wirklich gemeinsam
      // gebraucht wird.
      input: {
        index: resolve(hier, 'index.html'),
        altersvorsorgedepot: resolve(hier, 'altersvorsorgedepot.html'),
        check: resolve(hier, 'vorsorge-check.html'),
        zuschuss: resolve(hier, 'zuschussmodell.html'),
        festbetrag: resolve(hier, 'festbetrag.html'),
        // Das individuelle Modell: Stufen fester Zuschuesse und ein Anteil der Umwandlung, frei kombiniert.
        individuell: resolve(hier, 'individuelles-modell.html'),
        bkv: resolve(hier, 'bkv.html'),
        // Die Versorgung des Gesellschafter-Geschaeftsfuehrers — mit Anmeldung, Paket Arbeitgeber-Vorsorgemodelle.
        geschaeftsfuehrer: resolve(hier, 'geschaeftsfuehrer-versorgung.html'),
        impressum: resolve(hier, 'impressum.html'),
        datenschutz: resolve(hier, 'datenschutz.html'),
        nutzungsbedingungen: resolve(hier, 'nutzungsbedingungen.html'),
        // Die Preisseite des Abos — oeffentlich, auf dem Weg zum neuen Konto; vorerst noindex.
        preise: resolve(hier, 'preise.html'),
        // Die Schnellrechnung ohne Anmeldung — oeffentlich, vorerst noindex.
        schnellrechnung: resolve(hier, 'schnellrechnung.html'),
        // Die Vertragspruefung — mit Anmeldung, Paket Rente: Vertraege und Kinderpolicen ohne Gutachten.
        vertragspruefung: resolve(hier, 'vertragspruefung.html'),
        // Bausparvertrag oder Altersvorsorgedepot — mit Anmeldung, Paket Rente: der Vergleich der beiden gefoerderten Wege.
        bausparen: resolve(hier, 'bausparen-oder-depot.html'),
        // Die Startseite — ENTWURF, nur auf der Testseite wirksam (src/start/main.tsx).
        start: resolve(hier, 'start.html'),
        // Die bAV-Mitarbeiterberatung — mit Anmeldung, Paket Arbeitgeber-Vorsorgemodelle.
        mitarbeiterberatung: resolve(hier, 'mitarbeiterberatung.html'),
        // Unterschrift per Link — fuer den Mitarbeiter, ohne Konto, nur mit Link und Code.
        unterschrift: resolve(hier, 'unterschrift.html'),
      },
      output: {
        manualChunks: { engine: ['@renten/engine'] },
        // Urheberhinweis am Anfang jeder ausgelieferten JS-Datei. Wer die
        // Programmdateien herunterlaedt, sieht als Erstes, dass sie geschuetzt
        // sind und wo die Bedingungen stehen. `/*!` haelt der Minifier stehen.
        banner: URHEBERHINWEIS,
      },
    },
  },
});
