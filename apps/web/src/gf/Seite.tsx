import { useMemo, useState } from 'react';
import { ArrowRight, Printer } from 'lucide-react';
import {
  gfVersorgung, parameterFuer, unternehmenssteuer, BUNDESLAENDER,
  ERDIENBAR_BIS_ALTER, ERDIENBAR_JAHRE, type GfEingaben,
} from '@renten/engine';
import { ZahlFeld, ProzentFeld, AuswahlFeld, Schalter, euro, euroGenau, prozent } from '../components/Feld';
import { RechtsLinks } from '../components/RechtsLinks';
import { EINLEITUNG, Hervor, KNOPF, KNOPF_KLEIN, Titel } from '../components/stil';
import {
  Kopf, Kasten, Kachel, Bon, Zeile, Notiz, Balken, Hinweiszeilen, Punkte, Nachschlagen,
  KARTE, KARTE_TITEL, ERKLAERUNG, FUSSNOTE, TABELLE_KOPF, TABELLE_ZEILE, TABELLE_DRUCK, ZELLE, KOPFZELLE,
} from '../arbeitgeber/bausteine';
import { FirmenkundeWahl, firmenWerteSetzer, useFirmenkunde } from '../arbeitgeber/Firmenkunde';

/**
 * ARBEITGEBER-SEITE „GESCHAEFTSFUEHRERVERSORGUNG“.
 *
 * Die Betriebsrente des Gesellschafter-Geschaeftsfuehrers: was die GmbH
 * aufwendet und als Betriebsausgabe absetzt, was es sie nach Steuern kostet,
 * was dasselbe Geld als Gehalt oder Ausschuettung braechte — und welche Wege
 * es ueber den steuerfreien Rahmen der Direktversicherung hinaus gibt
 * (Unterstuetzungskasse, Pensionszusage, Basisrente).
 *
 * Gerechnet wird fuer den Geschaeftsfuehrer OHNE Sozialversicherungspflicht
 * (`analyse/gf-versorgung.ts`); die Seite sagt das. Rechtsstand ist
 * mindestens 2027 — das Jahr, ab dem der Rahmen 708 € im Monat betraegt.
 *
 * Eigenes Bundle, nur mit Konto (Zugangsschranke in main.tsx). Die Rechnung
 * wird nicht gespeichert; ins Konto geht nur die Firma, fuer die gerechnet
 * wird (arbeitgeber/Firmenkunde.tsx).
 */

const p = parameterFuer(Math.max(new Date().getFullYear(), 2027), { indexRate: 0 });
/** Der Hebesatz, mit dem die Seite beginnt — der Wert, den die anderen Arbeitgeberseiten als „rund 30 %“ nennen. */
const HEBESATZ_VORGABE = 400;
const RAHMEN = Math.round((p.bbgRvJahr * 0.08) / 12);
/** Betraege, mit denen sich die Unterstuetzungskasse mit einem Klick dazurechnen laesst */
const UKASSE_SCHNELLWAHL = [500, 1000, 2000] as const;

export function Seite() {
  const [brutto, setBrutto] = useState(120_000);
  const [alter, setAlter] = useState(45);
  const [rentenalter, setRentenalter] = useState(67);
  const [beherrschend, setBeherrschend] = useState(true);
  const [privat, setPrivat] = useState(true);
  const [praemie, setPraemie] = useState(750);
  const [kvZuschuss, setKvZuschuss] = useState(true);
  const [bundesland, setBundesland] = useState<string>('Baden-Württemberg');
  const [verheiratet, setVerheiratet] = useState(false);
  const [kirchensteuer, setKirchensteuer] = useState(false);
  const [beitrag, setBeitrag] = useState(RAHMEN);
  const [finanzierung, setFinanzierung] = useState<GfEingaben['finanzierung']>('firma');
  const [ukasse, setUkasse] = useState(0);
  const [rendite, setRendite] = useState(0.04);
  const [hebesatz, setHebesatz] = useState(HEBESATZ_VORGABE);
  const [steuersatz, setSteuersatz] = useState(() => unternehmenssteuer(HEBESATZ_VORGABE, p.jahr, p).gesamt);
  const [umlagen, setUmlagen] = useState(0);

  // Fuer welche Firma gerechnet wird: Name und Logo fuer Kopf und Ausdruck, Sitz und Steuersatz aus ihrem Angebot.
  const kunde = useFirmenkunde({
    werte: { bundesland, steuersatz, umlagen },
    onWerte: firmenWerteSetzer({ bundesland: setBundesland, steuersatz: setSteuersatz, umlagen: setUmlagen }),
  });

  const eingaben = useMemo<GfEingaben>(() => ({
    jahresbrutto: brutto,
    beitragMonat: beitrag,
    finanzierung,
    ukasseMonat: ukasse,
    privatVersichert: privat,
    pkvPraemieMonat: privat ? praemie : 0,
    kinder: { hatKinder: false, kinderUnter25: 0 },
    kvZuschuss,
    unternehmensSteuersatz: steuersatz,
    alter,
    rentenalter,
    rendite,
    beherrschend,
  }), [brutto, beitrag, finanzierung, ukasse, privat, praemie, kvZuschuss, steuersatz, alter, rentenalter, rendite, beherrschend]);
  const steuerOpt = useMemo(
    () => ({ verheiratet, bundesland, kirchensteuerpflichtig: kirchensteuer }), [verheiratet, bundesland, kirchensteuer],
  );
  const r = useMemo(() => gfVersorgung(eingaben, steuerOpt, p), [eingaben, steuerOpt]);

  const u = unternehmenssteuer(hebesatz, p.jahr, p);
  // Steht der Steuersatz noch so, wie er sich aus dem Hebesatz ergibt? Dann laesst er sich in seine Teile zerlegen.
  const ausHebesatz = Math.abs(steuersatz - u.gesamt) < 0.0005;
  const f = r.firma;
  const g = r.gf;
  const w = r.wege;
  const b = r.basisrente;
  const kv = r.kv;
  const umwandlung = finanzierung === 'umwandlung';
  const zahltFirma = f.aufwandMonat > 0;
  const wegMax = Math.max(w.betriebsrenteMonat, 1);
  /*
    PRIVAT STATT GESETZLICH: Was die GmbH am Anteil zur Krankenversicherung
    spart, geht von den Kosten der Betriebsrente ab — aus diesem Geld laesst
    sie sich bezahlen. Gegengerechnet wird nur, wo die GmbH fuer die
    Versorgung auch etwas aufwendet.
  */
  const kvSpart = kv.ersparnisNettoMonat > 0.5;
  const gegenrechnen = zahltFirma && kvSpart;
  const kvHerleitung = `Die GmbH trägt die halbe Prämie: ${euro(kv.anteilMonat)} im Monat. Für einen gesetzlich Versicherten wären es `
    + `${euro(kv.anteilGesetzlichMonat)} — die Hälfte des Beitrags auf ${euro(Math.min(brutto, p.bbgKvJahr) / 12)} Gehalt. `
    + `Das sind ${euro(kv.ersparnisMonat)} weniger Aufwand, nach ${prozent(steuersatz)} Steuern ${euro(kv.ersparnisNettoMonat)}.`;

  return (
    <div className="min-h-screen bg-ui-flaeche text-ui-tinte print:min-h-0 print:bg-white">
      <Kopf kunde={kunde.kunde} />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 print:max-w-none print:px-0 print:py-2">
        {/* „Geschäftsführerversorgung“ ist am Telefon breiter als die Zeile — das Wort darf getrennt werden. */}
        <Titel gross klasse="hyphens-auto break-words print:text-xl">
          Geschäftsführerversorgung: <Hervor>{euro(r.vorsorgeMonat)} im Monat</Hervor> fürs Alter
        </Titel>
        <p className={`mt-3 ${EINLEITUNG} print:mt-1 print:text-[10px] print:leading-snug`}>
          Als Geschäftsführer Ihrer GmbH bauen Sie Ihre Altersversorgung über die Firma auf: Der Beitrag ist
          Betriebsausgabe und fließt unversteuert in den Vertrag. Ab {p.jahr} sind in der Direktversicherung
          {' '}{euro(r.rahmenSteuerfreiMonat)} im Monat steuerfrei. Die Seite zeigt, was das die GmbH nach Steuern
          kostet, was dasselbe Geld als Gehalt oder Ausschüttung brächte und welche Wege es darüber hinaus gibt.
        </p>

        <p className="mt-2 hidden text-xs leading-snug text-ui-schiefer print:block print:text-[10px]">
          Annahmen: Bruttogehalt {euro(brutto)} im Jahr, {alter} Jahre, Versorgung ab {rentenalter},
          {' '}{beherrschend ? 'beherrschender' : 'nicht beherrschender'} Gesellschafter, nicht sozialversicherungspflichtig,
          {' '}{privat ? `privat versichert (${euro(praemie)} Prämie)` : 'freiwillig gesetzlich versichert'}
          {kvZuschuss ? ', die GmbH trägt die Hälfte der Krankenversicherung' : ''}, {bundesland},
          {' '}{verheiratet ? 'verheiratet' : 'ledig'}, {kirchensteuer ? 'mit' : 'ohne'} Kirchensteuer. Direktversicherung
          {' '}{euro(beitrag)} im Monat ({umwandlung ? 'aus dem Gehalt' : 'von der GmbH'})
          {ukasse > 0 ? `, Unterstützungskasse ${euro(ukasse)}` : ''}. Unternehmenssteuer {prozent(steuersatz)},
          Wertentwicklung {prozent(rendite)}. Rechtsstand {p.jahr}.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6 print:mt-2 print:block">
          {/* --- Eingaben ---------------------------------------------------- */}
          <div className="space-y-4 lg:col-span-4 print:hidden">
            <FirmenkundeWahl kunde={kunde} />

            <Kasten titel="Geschäftsführer">
              <ZahlFeld label="Bruttogehalt im Jahr" wert={brutto} onChange={setBrutto} einheit="€" schritt={5000} min={0} />
              <div className="grid grid-cols-2 gap-3">
                <ZahlFeld label="Alter" wert={alter} onChange={setAlter} min={18} max={80} schritt={1} />
                <ZahlFeld label="Versorgung ab" wert={rentenalter} onChange={setRentenalter} min={60} max={75} schritt={1} />
              </div>
              <AuswahlFeld
                label="Beteiligung" wert={beherrschend ? 'ja' : 'nein'}
                onChange={(v) => setBeherrschend(v === 'ja')}
                optionen={[
                  { wert: 'ja', text: 'beherrschend (über 50 %)' },
                  { wert: 'nein', text: 'nicht beherrschend' },
                ]}
                hilfe="Beherrschend ist auch, wer mit anderen Gesellschaftern gleichgerichtete Interessen verfolgt."
              />
              <AuswahlFeld
                label="Krankenversicherung" wert={privat ? 'privat' : 'gesetzlich'}
                onChange={(v) => setPrivat(v === 'privat')}
                optionen={[{ wert: 'privat', text: 'privat' }, { wert: 'gesetzlich', text: 'freiwillig gesetzlich' }]}
              />
              {privat && (
                <ZahlFeld label="PKV-Prämie im Monat" wert={praemie} onChange={setPraemie} einheit="€" schritt={10} min={0} />
              )}
              <Schalter
                label="GmbH zahlt die Hälfte der Kranken- und Pflegeversicherung" wert={kvZuschuss} onChange={setKvZuschuss}
                info="Wie bei Arbeitnehmern: die halbe Prämie, höchstens der Anteil, den sie für einen gesetzlich Versicherten trüge. Für Geschäftsführer ohne Versicherungspflicht ist das eine Vereinbarung im Anstellungsvertrag; der Zuschuss ist dann steuerpflichtiger Arbeitslohn."
              />
              <AuswahlFeld
                label="Bundesland" wert={bundesland} onChange={setBundesland}
                optionen={BUNDESLAENDER.filter((l) => l !== 'Bund').map((l) => ({ wert: l as string, text: l }))}
              />
              <Schalter label="verheiratet" wert={verheiratet} onChange={setVerheiratet} />
              <Schalter label="kirchensteuerpflichtig" wert={kirchensteuer} onChange={setKirchensteuer} />
              <p className="text-xs leading-relaxed text-ui-schiefer">
                Gerechnet wird für Geschäftsführer ohne Sozialversicherungspflicht — in der Regel ab der Hälfte der
                Anteile oder mit Sperrminorität. Für versicherungspflichtige Geschäftsführer gelten die Regeln der
                Belegschaft: siehe <a href="/mitarbeiterberatung" className="underline underline-offset-2">Mitarbeiterberatung</a>.
              </p>
            </Kasten>

            <Kasten titel="Versorgung">
              <ZahlFeld
                label="Direktversicherung im Monat" wert={beitrag} onChange={setBeitrag} einheit="€" schritt={50} min={0}
                hilfe={`Steuerfrei bis ${euro(r.rahmenSteuerfreiMonat)} im Monat — 8 % der Beitragsbemessungsgrenze ${p.jahr}.`}
              />
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setBeitrag(RAHMEN)} className={KNOPF_KLEIN}>
                  Voller Rahmen: {euro(RAHMEN)}
                </button>
                <button type="button" onClick={() => setBeitrag(RAHMEN / 2)} className={KNOPF_KLEIN}>{euro(RAHMEN / 2)}</button>
              </div>
              <AuswahlFeld
                label="Wer zahlt die Direktversicherung?" wert={finanzierung} onChange={setFinanzierung}
                optionen={[
                  { wert: 'firma', text: 'die GmbH, zusätzlich zum Gehalt' },
                  { wert: 'umwandlung', text: 'der Geschäftsführer, aus dem Gehalt' },
                ]}
              />
              <ZahlFeld
                label="Unterstützungskasse im Monat" wert={ukasse} onChange={setUkasse} einheit="€" schritt={100} min={0}
                hilfe="Für Beträge über dem Rahmen. Zahlt immer die GmbH; kein Arbeitslohn, keine Obergrenze."
              />
              <div className="flex flex-wrap gap-1.5">
                {UKASSE_SCHNELLWAHL.map((betrag) => (
                  <button key={betrag} type="button" onClick={() => setUkasse(betrag)} className={KNOPF_KLEIN}
                    aria-label={`Unterstützungskasse ${euro(betrag)} im Monat`}>
                    {euro(betrag)}
                  </button>
                ))}
                <button type="button" onClick={() => setUkasse(0)} className={KNOPF_KLEIN} aria-label="Ohne Unterstützungskasse">ohne</button>
              </div>
              <ProzentFeld
                label="Wertentwicklung nach Kosten" wert={rendite} onChange={setRendite} min={0} max={10}
                hilfe="Annahme für das Kapital zum Rentenalter."
              />
            </Kasten>

            <Kasten titel="Unternehmen">
              <ZahlFeld
                label="Gewerbesteuer-Hebesatz der Gemeinde" wert={hebesatz} einheit="%" schritt={10} min={200} max={900}
                onChange={(h) => { setHebesatz(h); setSteuersatz(unternehmenssteuer(h, p.jahr, p).gesamt); }}
                hilfe="Steht im Gewerbesteuerbescheid. Setzt den Steuersatz darunter."
              />
              <ProzentFeld
                label="Steuersatz auf den Gewinn" wert={steuersatz} onChange={setSteuersatz} min={0} max={60}
                hilfe={ausHebesatz
                  ? `${prozent(u.koerperschaftsteuer, 0)} Körperschaftsteuer, ${prozent(u.soli, 2)} Solidaritätszuschlag, ${prozent(u.gewerbesteuer)} Gewerbesteuer.`
                  : 'Eigener Wert — weicht vom Satz aus dem Hebesatz ab.'}
              />
            </Kasten>
          </div>

          {/* --- Ergebnis ---------------------------------------------------- */}
          <div className="space-y-4 lg:col-span-8 print:space-y-2">
            <section className="grid gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
              <Kachel
                titel="GmbH zahlt netto" betrag={gegenrechnen ? f.nettoNachKvMonat : f.nettoMonat}
                unten={!zahltFirma ? 'nichts zusätzlich'
                  : gegenrechnen ? `${euro(f.nettoMonat)} für den Beitrag, abzüglich ${euro(kv.ersparnisNettoMonat)} gesparter Krankenversicherung`
                    : `für ${euro(f.aufwandMonat)} Beitrag im Monat`}
              />
              <Kachel
                titel="Geschäftsführer verzichtet netto auf" betrag={g.nettoAufwandMonat}
                unten={umwandlung ? `von ${euro(r.direkt.beitragMonat)} Umwandlung` : g.nettoAufwandMonat > 0.5 ? 'Steuer auf den Teil über dem Rahmen' : 'sein Netto bleibt gleich'}
              />
              <Kachel titel="In die Versorgung" betrag={r.vorsorgeMonat} unten={`${euro(r.vorsorgeMonat * 12)} im Jahr`} akzent />
            </section>

            <section className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-2 print:break-inside-avoid">
              <Bon titel="GmbH">
                {!umwandlung && r.direkt.beitragMonat > 0 && <Zeile text="Beitrag Direktversicherung" betrag={r.direkt.beitragMonat} />}
                {r.ukasseMonat > 0 && <Zeile text="Zuwendung Unterstützungskasse" betrag={r.ukasseMonat} />}
                {zahltFirma ? (
                  <>
                    <Zeile text="= Betriebsausgabe" betrag={f.aufwandMonat} summe />
                    <Zeile text={`− Steuerersparnis (${prozent(steuersatz)})`} betrag={f.steuerersparnisMonat} />
                    <Notiz klasse="pb-1 pl-3 text-xs leading-snug text-ui-schiefer print:pb-0 print:text-[9px]">
                      Im Jahr {euro(f.betriebsausgabeJahr)} Betriebsausgabe: Sie mindert den Gewinn und damit
                      Körperschaft- und Gewerbesteuer um {euro(f.steuerersparnisMonat * 12)}.
                    </Notiz>
                    <Zeile text="= kostet netto" betrag={f.nettoMonat} summe />
                    {gegenrechnen && (
                      <>
                        <Zeile text="− gespart bei der Krankenversicherung, nach Steuern" betrag={kv.ersparnisNettoMonat} />
                        <Notiz klasse="pb-1 pl-3 text-xs leading-snug text-ui-schiefer print:pb-0 print:text-[9px]">
                          Privat statt gesetzlich versichert. {kvHerleitung} Die Ersparnis entsteht durch die private
                          Versicherung, nicht durch die Betriebsrente — aus ihr lässt sich die Betriebsrente bezahlen.
                        </Notiz>
                        <Zeile text="= Betriebsrente abzüglich dieser Ersparnis" betrag={f.nettoNachKvMonat} summe />
                      </>
                    )}
                  </>
                ) : (
                  <Notiz klasse="text-sm leading-relaxed text-ui-schiefer print:text-[10px]">
                    Die GmbH wendet nichts zusätzlich auf: Der Beitrag kommt aus dem vereinbarten Gehalt. Betriebsausgabe
                    ist er wie das Gehalt, an dessen Stelle er tritt.
                    {kvSpart && ` Unabhängig davon spart sie bei der Krankenversicherung: privat statt gesetzlich versichert. ${kvHerleitung}`}
                    {kv.wenigerDurchUmwandlungMonat > 0.5
                      && ` Durch die Umwandlung sinkt ihr Anteil zur Krankenversicherung um ${euro(kv.wenigerDurchUmwandlungMonat)} im Monat.`}
                  </Notiz>
                )}
              </Bon>
              <Bon titel="Geschäftsführer">
                <Zeile text="Nettogehalt ohne Versorgung" betrag={g.nettoOhneMonat} />
                <Zeile text="Nettogehalt mit Versorgung" betrag={g.nettoMitMonat} />
                <Zeile text="= verzichtet netto auf" betrag={g.nettoAufwandMonat} summe />
                <Notiz klasse="pt-1 text-xs leading-snug text-ui-schiefer print:text-[9px]">
                  {umwandlung
                    ? `Er wandelt ${euro(r.direkt.beitragMonat)} um und spart darauf ${euro(g.ersparnisMonat)} an Steuer${privat ? '' : ' und Kassenbeitrag'}.`
                    : r.direkt.steuerpflichtigMonat > 0.5
                      ? `Bis ${euro(r.rahmenSteuerfreiMonat)} ist der Beitrag der GmbH für ihn steuerfrei; auf die ${euro(r.direkt.steuerpflichtigMonat)} darüber zahlt er Steuer.`
                      : 'Der Beitrag der GmbH ist für ihn steuerfrei (§ 3 Nr. 63 EStG); die Zuwendung an die Unterstützungskasse ist kein Arbeitslohn.'}
                  {' '}Sein Steuersatz auf den nächsten Euro: <span className="whitespace-nowrap">{prozent(g.grenzsteuersatz)}</span>.
                  {kv.anteilMonat > 0.5 && ` Im Netto enthalten: der Zuschuss der GmbH zur Krankenversicherung von ${euro(kv.anteilMonat)}, versteuert.`}
                </Notiz>
              </Bon>
            </section>

            {/*
              DIE BEIDEN WEGE NEBENEINANDER. Die Direktversicherung traegt den
              steuerfreien Rahmen; was ein Geschaeftsfuehrer darueber hinaus
              braucht, laeuft ueber die Unterstuetzungskasse. Die Karte steht immer
              da — ohne Betrag laedt sie ein, einen dazuzurechnen: Als blosses Feld
              in der Eingabespalte wurde die Kasse uebersehen.
            */}
            <section className={`${KARTE} print:break-inside-avoid`} data-karte="zwei-wege">
              <h2 className={KARTE_TITEL}>Direktversicherung und Unterstützungskasse</h2>
              <p className={ERKLAERUNG}>
                Die Direktversicherung trägt den steuerfreien Rahmen von {euro(r.rahmenSteuerfreiMonat)} im Monat. Was
                darüber hinaus fürs Alter gebraucht wird, läuft über die Unterstützungskasse — dort gibt es keine Obergrenze.
              </p>
              {r.ukasseMonat === 0 && (
                <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ui-tinte print:hidden">
                  <span>Noch ohne Unterstützungskasse gerechnet. Dazurechnen:</span>
                  {UKASSE_SCHNELLWAHL.map((betrag) => (
                    <button key={betrag} type="button" onClick={() => setUkasse(betrag)} className={KNOPF_KLEIN}
                      aria-label={`${euro(betrag)} im Monat in die Unterstützungskasse`}>
                      {euro(betrag)}
                    </button>
                  ))}
                </p>
              )}
              <table className={`mt-3 w-full text-[13px] sm:text-sm print:mt-1 ${TABELLE_DRUCK}`}>
                <thead>
                  <tr className={TABELLE_KOPF}>
                    <th className={`${KOPFZELLE} text-left font-normal`}><span className="sr-only">Posten</span></th>
                    <th className={`${KOPFZELLE} text-right font-normal`}>
                      <span className="sm:hidden print:hidden">Direktvers.</span><span className="hidden sm:inline print:inline">Direktversicherung</span>
                    </th>
                    <th className={`${KOPFZELLE} text-right font-normal`}>
                      <span className="sm:hidden print:hidden">U-Kasse</span><span className="hidden sm:inline print:inline">Unterstützungskasse</span>
                    </th>
                    <th className={`${KOPFZELLE} text-right font-medium text-ui-tinte`}>Zusammen</th>
                  </tr>
                </thead>
                <tbody className="text-ui-tinte">
                  {([
                    ['Beitrag im Monat', r.teile.direkt.beitragMonat, r.teile.ukasse.beitragMonat],
                    ['GmbH wendet auf', r.teile.direkt.firmaAufwandMonat, r.teile.ukasse.firmaAufwandMonat],
                    ['GmbH zahlt netto', r.teile.direkt.firmaNettoMonat, r.teile.ukasse.firmaNettoMonat],
                    [`Kapital mit ${rentenalter}`, r.teile.direkt.kapital, r.teile.ukasse.kapital],
                  ] as const).map(([text, direkt, kasse]) => (
                    <tr key={text} className={TABELLE_ZEILE}>
                      <th scope="row" className={`${ZELLE} pr-2 text-left font-normal`}>{text}</th>
                      <td className={`${ZELLE} whitespace-nowrap text-right tabular-nums`}>{euro(direkt)}</td>
                      <td className={`${ZELLE} whitespace-nowrap text-right tabular-nums`}>{euro(kasse)}</td>
                      <td className={`${ZELLE} whitespace-nowrap text-right font-medium tabular-nums`}>{euro(direkt + kasse)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 print:mt-2 print:grid-cols-2 print:gap-3">
                <div>
                  <h3 className="text-sm font-medium text-ui-tinte print:text-[11px]">Direktversicherung</h3>
                  <Punkte klasse="mt-2 print:mt-1">
                    <li>Bis {euro(r.rahmenSteuerfreiMonat)} im Monat <strong>steuerfrei</strong>, darüber Arbeitslohn.</li>
                    <li>Von der GmbH oder aus dem Gehalt; die Höhe lässt sich jedes Jahr ändern.</li>
                    <li>Der Vertrag lässt sich beim Ausscheiden oder beim Verkauf der GmbH mitnehmen.</li>
                    <li>Die Leistung im Alter ist voll zu versteuern.</li>
                  </Punkte>
                </div>
                <div>
                  <h3 className="text-sm font-medium text-ui-tinte print:text-[11px]">Unterstützungskasse</h3>
                  <Punkte klasse="mt-2 print:mt-1">
                    <li><strong>Keine Obergrenze:</strong> Die Zuwendung der GmbH ist kein Arbeitslohn.</li>
                    <li>Betriebsausgabe nach § 4d EStG — nur bei gleichbleibenden oder steigenden Beiträgen; kürzen geht nicht ohne Weiteres.</li>
                    <li>Eine Zusage der GmbH: Sie muss erdienbar und angemessen sein. Auch aus dem Gehalt möglich; hier ist sie von der GmbH bezahlt gerechnet.</li>
                    <li>Die Leistung im Alter ist als Arbeitslohn zu versteuern; bei einer Kapitalauszahlung kommt die Fünftelregelung in Betracht.</li>
                  </Punkte>
                </div>
              </div>
            </section>

            {/*
              DASSELBE GELD AUF DREI WEGEN — das Argument der Seite. Gemessen am
              Gewinn der GmbH vor Steuern: Was davon kommt an?
            */}
            <section className={`${KARTE} print:break-inside-avoid`}>
              <h2 className={KARTE_TITEL}>Dasselbe Geld auf drei Wegen</h2>
              <p className={ERKLAERUNG}>
                Was aus {euro(w.betragMonat)} Gewinn der GmbH im Monat wird, je nachdem, wie er den Geschäftsführer erreicht:
              </p>
              <div className="mt-4 space-y-3 print:mt-2 print:space-y-1.5">
                <Balken text="In die Betriebsrente — unversteuert im Vertrag" betrag={w.betriebsrenteMonat} max={wegMax} farbe="bg-ui-neu" />
                <Balken text="Als Gehalt — netto nach Steuer" betrag={w.gehaltNettoMonat} max={wegMax} farbe="bg-ui-tinte" />
                <Balken text="Als Gewinnausschüttung — netto nach beiden Steuern" betrag={w.ausschuettungNettoMonat} max={wegMax} farbe="bg-ui-daten-2" />
              </div>
              <p className={FUSSNOTE}>
                Gehalt: {euro(w.betragMonat)} mehr Brutto, davon bleiben nach Lohnsteuer {euro(w.gehaltNettoMonat)}.
                Ausschüttung: Erst zahlt die GmbH {prozent(steuersatz)} auf den Gewinn — es bleiben
                {' '}{euro(w.ausschuettungVorSteuerMonat)} —, dann der Gesellschafter Abgeltungsteuer. Die Betriebsrente
                wird erst bei der Auszahlung versteuert; dieser Teil der Rechnung fehlt hier.
              </p>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-2 print:break-inside-avoid">
              <div className={KARTE}>
                <h2 className={KARTE_TITEL}>Kapital mit {rentenalter}</h2>
                <dl className="mt-3 text-sm print:mt-1 print:text-xs">
                  <Zeile text={`Eingezahlt in ${r.kapital.jahre} Jahren`} betrag={r.kapital.eingezahlt} />
                  <Zeile text={`Wertzuwachs bei ${prozent(rendite)}`} betrag={Math.max(0, r.kapital.zumRentenalter - r.kapital.eingezahlt)} />
                  <Zeile text="= Kapital zum Rentenalter" betrag={r.kapital.zumRentenalter} summe />
                </dl>
                <p className={FUSSNOTE}>
                  Vor Steuern und Beiträgen im Alter. Leistungen aus der Direktversicherung sind voll zu versteuern;
                  gesetzlich Krankenversicherte zahlen darauf Beiträge.
                </p>
              </div>
              <div className={KARTE}>
                <h2 className={KARTE_TITEL}>Basisrente daneben</h2>
                {/*
                  WOHER DIE KUERZUNG KOMMT, steht in der Zeile selbst: Satz mal Grundlage. Als blosses
                  „Kürzung wegen Betriebsrente 19.753 €“ las sie sich wie die Hoehe der Betriebsrente.
                */}
                <dl className="mt-3 text-sm print:mt-1 print:text-xs">
                  <Zeile text={`Höchstbetrag ${p.jahr}${verheiratet ? ' (Ehepaar)' : ''}`} betrag={b.hoechstbetrag} />
                  {b.kuerzung > 0 && (
                    <Zeile
                      text={`− fiktiver Rentenbeitrag: ${prozent(b.kuerzungSatz)} von ${euro(b.kuerzungGrundlage)}`}
                      betrag={b.kuerzung}
                    />
                  )}
                  <Zeile text="= Rahmen im Jahr" betrag={b.rahmenJahr} summe />
                </dl>
                <p className={FUSSNOTE}>
                  {b.kuerzung > 0 ? (
                    <>
                      Der Abzug ist nicht die Betriebsrente und hängt nicht an ihrer Höhe. Wer nicht
                      rentenversicherungspflichtig ist und eine Betriebsrente hat, dem zieht das Finanzamt den Beitrag ab,
                      den ein Pflichtversicherter zusammen mit seinem Arbeitgeber in die Rentenversicherung zahlt:
                      {' '}{prozent(b.kuerzungSatz)} {b.kuerzungGrundlage < brutto
                        ? `der Beitragsbemessungsgrenze von ${euro(b.kuerzungGrundlage)}`
                        : `des Gehalts von ${euro(b.kuerzungGrundlage)}`}. Ohne Betriebsrente bliebe der volle Höchstbetrag.{' '}
                    </>
                  ) : 'Ohne Betriebsrente gibt es keinen Abzug: Der volle Höchstbetrag steht für die Basisrente bereit. '}
                  Wer den Rahmen ausschöpft, spart rund {euro(b.steuerersparnisJahr)} Steuer im Jahr.
                </p>
              </div>
            </section>

            <Hinweiszeilen hinweise={r.hinweise} />

            {/* Im Druck fliesst der Rest weiter, ohne erzwungenen Seitenwechsel — so bleibt es bei zwei Seiten. */}
            <div className="space-y-4 print:space-y-2">
              <p className="ui-titel hidden text-lg text-ui-tinte print:block print:break-after-avoid">Weitere Wege und Umsetzung</p>

              <section className={`${KARTE} print:break-inside-avoid`} data-karte="weitere-wege">
                <h2 className={KARTE_TITEL}>Weitere Wege für Geschäftsführer</h2>
                <p className={ERKLAERUNG}>
                  Was es neben Direktversicherung und Unterstützungskasse gibt — und was davon für einen Geschäftsführer
                  ohne Versicherungspflicht trägt:
                </p>
                <Punkte klasse="mt-3 print:mt-1">
                  <li>
                    <strong>Pensionszusage.</strong> Die GmbH sagt die Rente selbst zu und bildet dafür Rückstellungen
                    (§ 6a EStG); meist sichert sie sich über eine Rückdeckungsversicherung ab. Die Höhe ist frei, die
                    Verpflichtung steht aber in der Bilanz und erschwert Verkauf und Nachfolge. Die Rückstellung rechnet ein
                    Gutachter — diese Seite nicht.
                  </li>
                  <li>
                    <strong>Pensionskasse und Pensionsfonds.</strong> Sie teilen sich den steuerfreien Rahmen von
                    {' '}{euro(r.rahmenSteuerfreiMonat)} mit der Direktversicherung — einen zweiten Rahmen gibt es nicht. Der
                    Pensionsfonds dient häufig dazu, eine bestehende Pensionszusage auszulagern.
                  </li>
                  <li>
                    <strong>Einmalzahlung beim Ausscheiden.</strong> Aus Anlass des Ausscheidens kann die GmbH zusätzlich
                    steuerfrei einzahlen: 4 % der Beitragsbemessungsgrenze je Dienstjahr, höchstens zehn Jahre
                    (§ 3 Nr. 63 Satz 3 EStG) — {p.jahr} also bis {euro(p.bbgRvJahr * 0.04 * 10)}, etwa aus einer Abfindung.
                  </li>
                  <li>
                    <strong>Basisrente.</strong> Privat, als Sonderausgabe abziehbar — neben einer Betriebsrente aber nur noch
                    im gekürzten Rahmen von {euro(b.rahmenJahr)} im Jahr (ohne Betriebsrente {euro(b.rahmenOhneBavJahr)}).
                  </li>
                  <li>
                    <strong>Freiwillige Beiträge zur gesetzlichen Rente.</strong> Wer nicht versicherungspflichtig ist, kann
                    freiwillig einzahlen — {p.jahr} bis {euroGenau(r.freiwilligeRenteMaxMonat)} im Monat. Steuerlich zählen
                    die Beiträge in denselben gekürzten Rahmen wie die Basisrente.
                  </li>
                  <li>
                    <strong>Altersvorsorgedepot.</strong> Die Zulagenförderung ab 2027 steht Geschäftsführern, die nicht
                    rentenversicherungspflichtig sind und nur ihr Gehalt beziehen, in der Regel nicht selbst zu — möglich ist
                    sie über einen förderberechtigten Ehepartner. Im Einzelfall prüfen.
                  </li>
                  <li>
                    <strong>Zeitwertkonto.</strong> Gehalt ansparen und später als bezahlte Freistellung nehmen: Für
                    Fremdgeschäftsführer und Minderheitsgesellschafter erkennt die Finanzverwaltung das an, beim
                    beherrschenden Gesellschafter sieht sie eine verdeckte Gewinnausschüttung.
                  </li>
                  <li>
                    <strong>Vermögen in der GmbH.</strong> Gewinne in der GmbH lassen und dort anlegen: Es fällt zunächst nur
                    die Unternehmenssteuer an, die Abgeltungsteuer erst bei der Ausschüttung. Ob das günstiger ist als die
                    Betriebsrente, hängt an Anlage und Zeitpunkt — mit dem Steuerberater rechnen.
                  </li>
                </Punkte>
              </section>

              <section className={`${KARTE} print:break-inside-avoid`} data-karte="absicherung">
                <h2 className={KARTE_TITEL}>Absicherung neben der Rente</h2>
                <Punkte klasse="mt-3 print:mt-1">
                  <li>
                    <strong>Berufsunfähigkeit.</strong> Über die Betriebsrente (der Beitrag ist Betriebsausgabe, die Rente
                    voll steuerpflichtig) oder privat aus dem Netto (die Rente wird dann nur mit dem Ertragsanteil besteuert).
                  </li>
                  <li>
                    <strong>Hinterbliebene.</strong> Witwen-, Witwer- und Waisenrente lassen sich in die Zusage einschließen.
                  </li>
                  <li>
                    <strong>Krankheit.</strong> Gehaltsfortzahlung steht dem Geschäftsführer nur zu, soweit der
                    Anstellungsvertrag sie regelt; danach braucht es ein Krankentagegeld.
                  </li>
                  <li>
                    <strong>Ausfall für die GmbH.</strong> Fällt der Geschäftsführer aus, trifft es auch die Firma. Eine
                    Absicherung der Schlüsselkraft zahlt an die GmbH.
                  </li>
                  <li>
                    <strong>Gesundheit.</strong>{' '}
                    <a href="/bkv" className="inline-flex items-center gap-1 font-medium text-ui-tinte underline underline-offset-2 print:no-underline">
                      betriebliche Krankenversicherung <ArrowRight className="h-3.5 w-3.5 print:hidden" aria-hidden />
                    </a>
                  </li>
                </Punkte>
              </section>

              <Nachschlagen
                titel="Worauf das Finanzamt beim Geschäftsführer achtet"
                kurz="Erkennt es die Zusage nicht an, gelten die Beiträge als verdeckte Gewinnausschüttung — die Betriebsausgabe entfällt."
              >
                <Punkte klasse="mt-3 print:mt-1">
                  <li>
                    <strong>Klar und im Voraus vereinbart:</strong> schriftliche Zusage und Beschluss der Gesellschafterversammlung,
                    bevor der erste Beitrag fließt. Beim beherrschenden Gesellschafter ist das zwingend.
                  </li>
                  <li>
                    <strong>Erdienbar:</strong> Zwischen Zusage und Rentenalter liegen mindestens {ERDIENBAR_JAHRE} Jahre; beim
                    beherrschenden Gesellschafter wird sie vor dem {ERDIENBAR_BIS_ALTER}. Geburtstag erteilt. Hier:
                    {' '}{r.erdienbarkeit.jahreBisRente} Jahre im Alter von {alter}
                    {r.erdienbarkeit.noetig
                      ? r.erdienbarkeit.stand === 'erfuellt' ? ' — erfüllt.' : r.erdienbarkeit.stand === 'pruefen' ? ' — zu prüfen.' : ' — nicht erfüllt.'
                      : ' — bei einer Entgeltumwandlung nicht nötig.'}
                  </li>
                  <li>
                    <strong>Probezeit:</strong> in der Regel zwei bis drei Jahre nach Eintritt, bei einer neu gegründeten GmbH
                    etwa fünf Jahre. Bei einer Entgeltumwandlung ist sie in der Regel entbehrlich.
                  </li>
                  <li>
                    <strong>Angemessen:</strong> Gehalt und Versorgung zusammen müssen einem Fremdvergleich standhalten; die
                    Versorgung soll mit der gesetzlichen Rente rund 75 % der letzten Bezüge nicht übersteigen.
                  </li>
                  <li>
                    <strong>Abgesichert:</strong> Für beherrschende Gesellschafter greift der Pensions-Sicherungs-Verein nicht.
                    Bei der Direktversicherung ein unwiderrufliches Bezugsrecht einräumen, eine Rückdeckungsversicherung
                    verpfänden.
                  </li>
                  <li>
                    <strong>Körperschaftsteuer ab 2028:</strong> Der Satz sinkt bis 2032 von 15 % auf 10 %. Die Ersparnis der
                    GmbH je Euro Beitrag wird dann kleiner; der Abstand zur Ausschüttung auch.
                  </li>
                </Punkte>
              </Nachschlagen>

              <p className="text-xs leading-relaxed text-ui-schiefer print:text-[8px]">
                Modellrechnung zum Rechtsstand {p.jahr}, keine Steuer- oder Rechtsberatung. Nicht enthalten: die Besteuerung
                und Verbeitragung der späteren Leistungen, die Rückstellungen einer Pensionszusage. Die Ausgestaltung sollten
                Steuerberater und bAV-Spezialist prüfen.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 print:hidden">
              <button type="button" onClick={() => window.print()} className={KNOPF}>
                <Printer className="h-4 w-4" aria-hidden /> Für den Geschäftsführer drucken
              </button>
            </div>
            <RechtsLinks />
          </div>
        </div>
      </main>
    </div>
  );
}
