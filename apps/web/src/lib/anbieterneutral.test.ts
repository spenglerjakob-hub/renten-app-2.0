import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * WAECHTER: DER RECHNER NENNT KEINEN VERSICHERER.
 *
 * Ausserhalb der bAV-Mitarbeiterberatung (die ihre Antraege und Unterlagen
 * bewusst fuer einen Versicherer fuehrt) ist die Anwendung anbieterneutral:
 * Vertraege tragen nur ihre Art, Angebote die Zahlen, die der Berater
 * eintraegt, und Beispielwerte heissen Beispiel. Im Dezember 2026 standen
 * trotzdem Spuren im Code — die Beratungsanfrage der Depot-Seite ging an
 * eine feste Adresse eines Vermittlers. Das ist bereinigt; dieser Test haelt
 * es so. Die bKV-Seite nennt weiterhin den Tarif eines Versicherers als
 * Beispiel — eine bewusste Entscheidung, deshalb unten ausgenommen.
 *
 * Geprueft werden die TEXTE (Zeichenketten, Vorlagen, JSX-Text) — also alles,
 * was ein Nutzer sehen oder was in einen Link geraten kann. Kommentare duerfen
 * sagen, woran eine Rechnung gemessen wurde.
 */

const WURZEL = fileURLToPath(new URL('../../../../', import.meta.url));
const ORDNER = ['packages/engine/src', 'packages/schema/src', 'apps/web/src'];

/** Die Mitarbeiterberatung und was nur ihr dient — dort steht der Versicherer mit Absicht. */
const AUSGENOMMEN = [
  /^apps\/web\/src\/mitarbeiter\//,
  /^apps\/web\/src\/lib\/(unterschrift-link|bav-[\w-]+)\.ts$/,
  /^apps\/web\/src\/unterschrift\//,
  /^packages\/schema\/src\/bav-[\w-]+\.ts$/,
  // Die Rechtstexte beschreiben, was in der Mitarbeiterberatung verarbeitet wird — samt dem Antrag des Versicherers.
  /^apps\/web\/src\/recht\/Seite\.tsx$/,
  // Die bKV-Seite zeigt auf Wunsch des Betreibers die Beispielbeitraege EINES Tarifs — mit Namen und als Beispiel ausgewiesen.
  /^apps\/web\/src\/bkv\/Seite\.tsx$/,
  // Die Liste der gesetzlichen Krankenkassen: Namen von Kassen, keine Produktempfehlung.
  /^apps\/web\/src\/features\/krankenkassen\.ts$/,
];

/** Der Versicherer der Mitarbeiterberatung — und die grossen Namen, die als „z. B.“ in ein Feld geraten koennten. */
const VERSICHERER = /\b(axa|allianz|generali|zurich|debeka|ergo|hdi|r\+v|signal iduna|alte leipziger|swiss life|nürnberger|gothaer|continentale|württembergische|volkswohl bund|canada life|stuttgarter leben)\b/i;

function* dateien(ordner: string): Generator<string> {
  for (const name of readdirSync(ordner)) {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) {
      if (name !== 'legacy' && name !== 'node_modules' && name !== 'dist') yield* dateien(pfad);
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith('.d.ts')) {
      yield pfad;
    }
  }
}

function texte(pfad: string): { zeile: number; text: string }[] {
  const quelle = ts.createSourceFile(pfad, readFileSync(pfad, 'utf8'), ts.ScriptTarget.Latest, true,
    pfad.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const liste: { zeile: number; text: string }[] = [];
  const besuche = (k: ts.Node) => {
    if (ts.isStringLiteral(k) || ts.isNoSubstitutionTemplateLiteral(k) || ts.isJsxText(k)
      || k.kind === ts.SyntaxKind.TemplateHead || k.kind === ts.SyntaxKind.TemplateMiddle || k.kind === ts.SyntaxKind.TemplateTail) {
      liste.push({ zeile: quelle.getLineAndCharacterOfPosition(k.getStart()).line + 1, text: (k as ts.LiteralLikeNode).text });
    }
    ts.forEachChild(k, besuche);
  };
  besuche(quelle);
  return liste;
}

describe('anbieterneutral', () => {
  it('außerhalb der Mitarbeiterberatung nennt kein Text einen Versicherer', () => {
    const funde: string[] = [];
    for (const ordner of ORDNER) {
      for (const pfad of dateien(join(WURZEL, ordner))) {
        const rel = relative(WURZEL, pfad).replace(/\\/g, '/');
        if (AUSGENOMMEN.some((a) => a.test(rel))) continue;
        for (const t of texte(pfad)) if (VERSICHERER.test(t.text)) funde.push(`${rel}:${t.zeile}: ${t.text.trim().slice(0, 80)}`);
      }
    }
    expect(funde).toEqual([]);
  });

  it('der Test findet, was er sucht', () => {
    const selbst = texte(join(WURZEL, 'apps/web/src/mitarbeiter/axa-antrag.tsx'));
    expect(selbst.some((t) => VERSICHERER.test(t.text))).toBe(true);
  });
});
