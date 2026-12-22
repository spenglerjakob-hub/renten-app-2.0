import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * DIE TERMINBUCHUNG (public/termin/) laeuft nicht durch den Build: index.html
 * und die Bibliothek werden unveraendert ausgeliefert. Diese Pruefungen
 * stellen sicher, was sonst der Build leistet.
 *
 * DIE BIBLIOTHEK ist supabase-js und qrcode-generator in einer Datei
 * (window.TerminLib). Der Server haelt .js-Dateien ein Jahr im Cache
 * (public/.htaccess) — bei Vite aendert sich mit dem Inhalt der Name. Hier
 * muss der Name deshalb von Hand mitwandern: Er traegt den Anfang der
 * SHA-256-Summe. Wie die Datei gebaut wird, steht in der README
 * (Abschnitt Terminbuchung).
 */
const ORDNER = new URL('../../public/termin/', import.meta.url);
const seite = readFileSync(new URL('index.html', ORDNER), 'utf8');
const skripte = readdirSync(ORDNER).filter((n) => n.endsWith('.js'));

describe('Terminbuchung: die ausgelieferten Dateien', () => {
  it('genau eine Bibliothek, ihr Name trägt den Anfang ihrer SHA-256-Summe', () => {
    expect(skripte).toHaveLength(1);
    const name = skripte[0]!;
    expect(name).toMatch(/^lib\.[0-9a-f]{8}\.js$/);
    const summe = createHash('sha256').update(readFileSync(new URL(name, ORDNER))).digest('hex');
    expect(name).toBe(`lib.${summe.slice(0, 8)}.js`);
  });

  it('die Seite lädt genau diese Datei', () => {
    expect(seite).toContain(`const BIBLIOTHEK = '${skripte[0]}';`);
    // kein fester Name daneben — der bliebe ein Jahr im Cache der Browser
    expect(seite).not.toMatch(/['"`](?:termin\/)?lib\.js['"`]/);
  });

  it('die Bibliothek stellt createClient und qrcode bereit', () => {
    const lib = readFileSync(new URL(skripte[0]!, ORDNER), 'utf8');
    expect(lib).toMatch(/window\.TerminLib=\{createClient:\w+,qrcode:\w+\}/);
  });

  it('nie in Suchmaschinen, kein Referrer an verlinkte Seiten', () => {
    expect(seite).toContain('<meta name="robots" content="noindex">');
    expect(seite).toContain('<meta name="referrer" content="no-referrer">');
    expect(readFileSync(new URL('.htaccess', ORDNER), 'utf8')).toContain('Header set X-Robots-Tag "noindex, nofollow"');
  });

  it('nur der öffentliche Schlüssel steht in der Seite', () => {
    expect(seite).toMatch(/const SB_KEY = 'sb_publishable_[A-Za-z0-9_-]+';/);
    expect(seite).not.toMatch(/sb_secret_|service_role|eyJhbGciOi/);
    expect(seite).toMatch(/const SB_URL = 'https:\/\/[a-z0-9]+\.supabase\.co';/);
  });

  it('Impressum, Datenschutz und Preise sind die der eigenen Adresse', () => {
    // Auf der Testseite die der Testseite; nach einem Umzug die der neuen Adresse.
    expect(seite).toContain('const APP_URL = location.origin;');
  });

  it('auf der Testseite steht das Band Testversion', () => {
    expect(seite).toContain("if (/^test\\./i.test(location.hostname))");
    expect(seite).toContain('TESTVERSION');
  });

  it('Texte von Kunden und Beratern landen nie als HTML im Dokument', () => {
    // innerHTML nur fuer die festen Zeichnungen (BILDER) — sonst createTextNode.
    expect(seite.match(/innerHTML/g)).toHaveLength(1);
    expect(seite).toContain('svg.innerHTML = BILDER[name];');
    expect(seite).not.toMatch(/insertAdjacentHTML|outerHTML|document\.write/);
  });

  it('keine unsichtbaren Sonderzeichen', () => {
    expect(seite).not.toMatch(/[\u00a0\u00ad\u200b-\u200f\u2028\u2029\u202f\u2060\ufeff]/);
  });
});
