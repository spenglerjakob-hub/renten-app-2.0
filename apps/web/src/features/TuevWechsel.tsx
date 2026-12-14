import type { ReactNode } from 'react';
import { parseDatum, type Vertrag } from '@renten/engine';
import {
  LOESUNG_KURZ, beitragsfreiArt, loesungWie, neuerVertragRechenbar, type TuevPosition,
} from './tuev-berechnung';
import {
  BISHER_KUENFTIG_KOPF, WECHSEL_KOPF, WECHSEL_VORBEHALT, bisherKuenftigSatz, bisherKuenftigZeilen, bisherText,
  neuerVertragName, wechselUrteil, wechselZeilen, type VergleichsZeile,
} from './tuev-wechsel-texte';
import type { SzenarioParsed } from '../store/szenario';
import { AuswahlFeld, ProzentFeld, Schalter, TextFeld, ZahlFeld, euro } from '../components/Feld';
import { Hinweis, WegZeile } from './TuevTeile';

/**
 * EIN LAUFENDER VERTRAG IM VERTRAGS-TUEV — drei Fragen, die sich erst stellen,
 * wenn schon Jahre eingezahlt sind:
 *
 *   1. Der Beitrag ist gestiegen. Was wurde bisher wirklich gezahlt? — der
 *      Beitrag zu Beginn; dazwischen steigt er gleichmaessig, und die Dynamik
 *      gilt nur noch fuer die Zukunft.
 *   2. Was hat das bisher Gezahlte gebracht, und was bringt jeder weitere
 *      Euro? — die beitragsfreie Rente aus der Standmitteilung.
 *   3. Waere der kuenftige Beitrag in einem neuen Vertrag besser aufgehoben?
 *      — beitragsfrei stellen und neu abschliessen.
 *
 * Die Felder stehen in Spalte 1 der Pruefkarte (`LaufenderVertragFelder`),
 * die beiden Tabellen bei den Kennzahlen (`BisherKuenftig`, `WechselVergleich`).
 * Gerechnet wird in `tuevPositionen`, die Zeilen und Saetze stehen in
 * `tuev-wechsel-texte.ts` — dieselben wie im Gutachten.
 */

type TuevEintrag = SzenarioParsed['tuev'][number];
type NeuerVertrag = NonNullable<TuevEintrag['neuerVertrag']>;

const LOESUNGEN = (Object.keys(LOESUNG_KURZ) as NeuerVertrag['loesung'][])
  .map((id) => ({ wert: id, text: LOESUNG_KURZ[id] }));

const auf2 = (n: number) => Math.round(n * 100) / 100;

/** Hat der Vertrag schon mindestens einen Jahreswechsel hinter sich? Erst dann kann der Beitrag gestiegen sein. */
export function laeuftSeitVorjahr(t: Pick<TuevEintrag, 'beginnDatum' | 'beginnJahr'>, heute = new Date()): boolean {
  return (parseDatum(t.beginnDatum)?.jahr ?? t.beginnJahr) < heute.getFullYear();
}

/**
 * Die Angaben zu einem laufenden Vertrag — unter „Beginn" in Spalte 1.
 * Nichts davon erscheint bei einem Vertrag, der erst beginnt.
 */
export function LaufenderVertragFelder({ t, v, pos, aendern }: {
  t: TuevEintrag;
  v: Vertrag;
  pos: TuevPosition;
  aendern: (p: Partial<TuevEintrag>) => void;
}) {
  const teilung = pos.ergebnis.teilung;
  if (pos.kind || !teilung || teilung.bisher.monate <= 0) return null;

  // Der Schalter steht nur bei einem Vertrag, der schon einen Jahreswechsel hinter sich hat — das Feld ebenso.
  const kannSteigen = laeuftSeitVorjahr(t);
  const mitAnfang = kannSteigen && t.anfangsbeitragMonat !== undefined;
  const art = beitragsfreiArt(v);
  const voll = art === 'rente' ? v.brutto : art === 'kapital' ? (v.kapitalAlternative ?? 0) : 0;
  const n = t.neuerVertrag;
  const istBav = v.typ.startsWith('bav');
  const setzeNeu = (p: Partial<NeuerVertrag>) => { if (n) aendern({ neuerVertrag: { ...n, ...p } }); };
  const bisher = bisherText(pos);

  return (
    <div className="space-y-3 border-t border-ui-linie pt-3">
      {kannSteigen && (
        <Schalter
          label="Der Beitrag ist seit Beginn gestiegen"
          wert={mitAnfang}
          // Vorbelegt mit dem heutigen Beitrag: Bis der Anfangsbeitrag eingetragen ist, aendert sich keine Zahl.
          onChange={(b) => aendern({ anfangsbeitragMonat: b ? t.beitragMonat : undefined })}
          info={(
            <>
              Für Verträge mit Dynamik. Der Beitrag oben ist dann der <strong>heutige</strong>; von Beginn bis heute
              steigt er gleichmäßig. Die Beitragsdynamik gilt nur noch für die Zukunft — 0 %, wenn die Rente des
              Versicherers für den heutigen Beitrag gerechnet ist.
            </>
          )}
        />
      )}
      {mitAnfang && (
        <ZahlFeld
          label="Beitrag zu Beginn"
          wert={t.anfangsbeitragMonat ?? 0}
          onChange={(x) => aendern({ anfangsbeitragMonat: x })}
          einheit="€" tausenderpunkte
          hilfe={istBav
            ? 'Gesamtbeitrag im ersten Jahr, mit Arbeitgeberanteil. Der Anteil des Arbeitgebers steigt im selben Verhältnis mit.'
            : 'Im ersten Jahr des Vertrags.'}
        />
      )}
      {bisher && (
        <p className="text-xs leading-relaxed text-ui-schiefer">
          {bisher}{istBav ? ' Mit Arbeitgeberanteil.' : ''}
        </p>
      )}

      {art && (
        <>
          <ZahlFeld
            label={art === 'rente' ? 'Beitragsfreie Rente (brutto, monatlich)' : 'Beitragsfreies Kapital (brutto)'}
            wert={t.beitragsfrei ?? 0}
            onChange={(x) => aendern({ beitragsfrei: x > 0 ? x : undefined })}
            einheit="€" tausenderpunkte leerBeiNull
            hilfe="Aus der Standmitteilung: was der Vertrag zahlt, wenn ab heute kein Beitrag mehr fließt."
            info={(
              <>
                Damit bewertet der TÜV getrennt, was das <strong>bisher</strong> Gezahlte gebracht hat und was jeder{' '}
                <strong>künftige</strong> Beitrag noch bringt. Am Vertrag {art === 'rente' ? 'steht die Rente' : 'steht das Kapital'}{' '}
                bei Weiterzahlung: {euro(voll)}{art === 'rente' ? ' im Monat' : ''}.
              </>
            )}
          />
          {(t.beitragsfrei ?? 0) > voll + 0.005 && (
            <p className="text-xs leading-relaxed text-rose-700">
              Das ist mehr als {art === 'rente' ? 'die Rente' : 'das Kapital'} bei Weiterzahlung ({euro(voll)}) — gerechnet
              wird dann, als brächte die Weiterzahlung nichts.
            </p>
          )}

          <Schalter
            label="Mit einem neuen Vertrag vergleichen"
            wert={n !== undefined}
            onChange={(b) => aendern({
              neuerVertrag: b ? {
                loesung: loesungWie(v.typ),
                name: '',
                // Derselbe eigene Beitrag wie heute — so vergleichen sich beide Wege bei gleichem Geld.
                beitragMonat: auf2(Math.max(0, t.beitragMonat - (istBav ? t.agZuschussMonat : 0))),
                agZuschussMonat: istBav ? t.agZuschussMonat : 0,
                dynamik: t.dynamik,
                renteMonat: 0,
              } : undefined,
            })}
            info={(
              <>
                <strong>Beitragsfrei stellen und neu abschließen:</strong> Der alte Vertrag zahlt dann nur noch die
                beitragsfreie Rente, und der Beitrag fließt in einen neuen. Der TÜV stellt beide Wege nebeneinander.
              </>
            )}
          />
          {n && (
            <div className="space-y-2 rounded-[10px] border border-ui-linie bg-ui-karte p-3">
              <span className="block text-xs font-medium text-ui-tinte">Der neue Vertrag</span>
              <AuswahlFeld
                label="Art"
                wert={n.loesung}
                optionen={LOESUNGEN}
                onChange={(loesung) => setzeNeu({ loesung })}
              />
              <TextFeld
                label="Anbieter und Tarif"
                wert={n.name}
                onChange={(name) => setzeNeu({ name })}
                platzhalter={LOESUNG_KURZ[n.loesung]}
                maxLaenge={120}
              />
              <div className="grid grid-cols-2 gap-2">
                <ZahlFeld
                  label="Beitrag monatlich"
                  wert={n.beitragMonat}
                  onChange={(beitragMonat) => setzeNeu({ beitragMonat })}
                  einheit="€" tausenderpunkte
                />
                <ProzentFeld
                  label="Dynamik p. a."
                  wert={n.dynamik}
                  onChange={(dynamik) => setzeNeu({ dynamik })}
                  max={10}
                />
              </div>
              {n.loesung === 'bav' && (
                <ZahlFeld
                  label="AG-Zuschuss monatlich"
                  wert={n.agZuschussMonat}
                  onChange={(agZuschussMonat) => setzeNeu({ agZuschussMonat })}
                  einheit="€" tausenderpunkte
                  hilfe="Kommt zum Beitrag dazu."
                />
              )}
              <ZahlFeld
                label="Rente laut Angebot (brutto, monatlich)"
                wert={n.renteMonat}
                onChange={(renteMonat) => setzeNeu({ renteMonat })}
                einheit="€" tausenderpunkte leerBeiNull
                hilfe="Zum Rentenbeginn, für diesen Beitrag gerechnet."
              />
              {!pos.wechsel && (
                <p className="text-xs leading-relaxed text-ui-schiefer">
                  {(t.beitragsfrei ?? 0) <= 0
                    ? `Für den Vergleich fehlt oben ${art === 'rente' ? 'die beitragsfreie Rente' : 'das beitragsfreie Kapital'} — sonst ist offen, was vom alten Vertrag bleibt.`
                    : !neuerVertragRechenbar(n)
                      ? 'Für den Vergleich fehlen noch Beitrag und Rente des neuen Vertrags.'
                      : 'Der neue Vertrag lässt sich so nicht rechnen.'}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Eine Gegenueberstellung mit zwei Spalten — dieselbe Aufmachung wie „Rente gegen Kapital". */
function Gegenueber({ titel, kopf, zeilen, children }: {
  titel: string;
  kopf: readonly [string, string];
  zeilen: readonly VergleichsZeile[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-[8px] border border-ui-linie">
      <div className="border-b border-ui-linie bg-ui-innen px-3 py-2 text-xs font-medium text-ui-schiefer">{titel}</div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-ui-linie text-ui-schiefer">
            <td className="px-3 py-1.5" />
            <th className="whitespace-nowrap px-2 py-1.5 text-right font-medium">{kopf[0]}</th>
            <th className="whitespace-nowrap px-3 py-1.5 text-right font-medium">{kopf[1]}</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {zeilen.map((z) => (
            <WegZeile
              key={z.text}
              text={z.text}
              rente={z.links}
              kapital={z.rechts}
              hervor={z.stark === 'links' ? 'rente' : z.stark === 'rechts' ? 'kapital' : undefined}
            />
          ))}
        </tbody>
      </table>
      <p className="border-t border-ui-linie bg-ui-innen px-3 py-2 text-xs leading-relaxed text-ui-schiefer [&_strong]:font-medium [&_strong]:text-ui-tinte">
        {children}
      </p>
    </div>
  );
}

/** Bisher und kuenftig getrennt bewertet — sobald die beitragsfreie Leistung dasteht. */
export function BisherKuenftig({ pos }: { pos: TuevPosition }) {
  if (!pos.beitragsfrei) return null;
  return (
    <Gegenueber titel="Bisher und künftig — getrennt bewertet" kopf={BISHER_KUENFTIG_KOPF} zeilen={bisherKuenftigZeilen(pos)}>
      {bisherKuenftigSatz(pos)}
    </Gegenueber>
  );
}

/** Weiterzahlen gegen beitragsfrei stellen und neu abschliessen — mit dem Vorbehalt darunter. */
export function WechselVergleich({ pos }: { pos: TuevPosition }) {
  if (!pos.beitragsfrei || !pos.wechsel) return null;
  return (
    <>
      <Gegenueber
        titel={`Weiterzahlen oder neu abschließen — ${neuerVertragName(pos)}`}
        kopf={WECHSEL_KOPF}
        zeilen={wechselZeilen(pos)}
      >
        <strong>Ergebnis:</strong> {wechselUrteil(pos)}
      </Gegenueber>
      <Hinweis>{WECHSEL_VORBEHALT}</Hinweis>
    </>
  );
}
