import {
  BUNDESLAENDER, BESOLDUNGSGRUPPEN, parameterFuer, durchschnittlicherZusatzbeitrag,
  type ProjektionsErgebnis,
} from '@renten/engine';
import { RotateCcw, Target } from 'lucide-react';
import { Posten } from '../components/stil';
import { useAnsprache } from '../components/Ansprache';
import { useSzenario, regelaltersgrenzeText } from '../store/szenario';
import { Rentenschaetzer } from './Rentenschaetzer';
import { PkvFelder } from './PkvFelder';
import { KvdrHinweis } from './KvdrHinweis';
import { EinkommenFelder } from './EinkommenFelder';
import {
  ZahlFeld, ProzentFeld, NamenFelder, DatumFeld, AuswahlFeld, Schalter, Abschnitt, InfoPunkt, euro, prozent,
} from '../components/Feld';
import { JA_NEIN, Wahl, Zaehler } from '../components/Frage';
import { KinderZeilen, KinderHinweisText } from '../components/KinderFelder';
import { personName, personNameAus } from './personen';
import { mitName, namensTeile } from '../lib/namen';
import { KRANKENKASSEN, KASSEN_STAND, kasseNach } from './krankenkassen';
import { useFehlt } from './useFehlt';
import { nettoHeuteMonat as nettoHeute } from './bezug';

/**
 * Faustregel fuer das Ziel: 80 % des heutigen Nettos, auf 50 EUR gerundet.
 * Nur ein VORSCHLAG mit einem Klick — das Ziel bleibt die Entscheidung des
 * Mandanten.
 */
const FAUSTREGEL_ZIEL = 0.8;

const laenderOptionen = BUNDESLAENDER.map((l) => ({ wert: l as string, text: l }));

/** Dieselben Bezeichnungen wie im Ausdruck — zwei Woerter fuer dieselbe Sache
    verwirren mehr, als sie erklaeren. */
const KV_TEXT = {
  kvdr: 'gesetzlich pflichtversichert (KVdR)',
  freiwillig: 'gesetzlich freiwillig versichert',
  pkv: 'privat versichert',
} as const;

/**
 * Teile der Basisdaten. Das Formular zeigt alle untereinander, der
 * Assistent je Schritt einen — es sind dieselben Felder auf denselben
 * Speicher, keine zweite Fassung.
 */
export type BasisTeil = 'ziel' | 'haushalt' | 'einkommen' | 'personen';

export function Basisdaten({ ergebnis, onEhepartnerDialog, teil, ohneNamen = false }: {
  ergebnis?: ProjektionsErgebnis | null;
  onEhepartnerDialog?: () => void;
  /**
   * Nur diesen Teil zeigen, ohne Einklappen — fuer den Assistenten. Ohne
   * Angabe: das ganze Formular „auf einen Blick“; den Wechsel zum Assistenten
   * traegt der Umschalter darueber (App), kein zweiter Hinweis hier.
   */
  teil?: BasisTeil;
  /** Ohne Vor- und Nachname — die Vertragspruefung fragt sie in ihrem eigenen Abschnitt ab */
  ohneNamen?: boolean;
} = {}) {
  const zeige = (t: BasisTeil) => teil === undefined || teil === t;
  const einklappbar = teil === undefined;
  const s = useSzenario((x) => x.szenario);
  const t = useAnsprache();
  const { setzeHaushalt, setzeEinkommen, setzePerson, partnerHinzufuegen } = useSzenario();
  const setzeEinkommenPartner = useSzenario((x) => x.setzeEinkommenPartner);
  const setzeEinkommenGetrennt = useSzenario((x) => x.setzeEinkommenGetrennt);
  const rentenbeginnZuruecksetzen = useSzenario((x) => x.rentenbeginnZuruecksetzen);
  const setzeKinderAnzahl = useSzenario((x) => x.setzeKinderAnzahl);
  const setzeKind = useSzenario((x) => x.setzeKind);
  const setzeZielAnteil = useSzenario((x) => x.setzeZielAnteil);
  /*
    Ein neuer Fall gibt nichts vor, was dem Mandanten gehoert: Solange eine
    Angabe fehlt, steht ihr Feld leer (`features/vorbelegung.ts`).
  */
  const angabe = useFehlt();
  const zielFehlt = angabe('haushalt.zielNettoHeute').leer;

  // Die Altersgrenzen 18 und 25 stehen im Rechtsstand, nicht im Markup.
  const jetzt = new Date().getFullYear();
  const avdParam = parameterFuer(Math.max(jetzt, 2027), { indexRate: s.annahmen.tarifIndex }).avd;

  const nameVon = (id: string) => personNameAus(s.personen, id);
  // Dieselbe Auswahl, die auch der Rechenkern trifft: Person B bleibt beim
  // Umschalten auf "Single" erhalten, wird aber nicht mitgerechnet.
  const gerechnetePersonen = s.personen.filter((p) => p.id === 'A' || s.haushalt.verheiratet);
  const paar = s.haushalt.verheiratet && gerechnetePersonen.length > 1;
  const selbststaendig = s.einkommenHeute.modus === 'selbststaendig';

  /*
    Das heutige Haushaltsnetto als Bezugsgroesse fuer das Zielnetto.

    `zeilen[0]` ist immer das laufende Kalenderjahr (die Zeitachse beginnt
    in timeline.ts bei `jetzt.jahr`), also steht dort das Netto von heute —
    und `zielNettoHeute` ist ausdruecklich in heutiger Kaufkraft angegeben.
    Der Vergleich ist damit sauber, ohne Abzinsung.

    Er unterbleibt, sobald er etwas anderes behaupten wuerde, als er sagt:
    ohne Ergebnis, ohne Einkommen, und wenn der Ruhestand bereits begonnen
    hat — dann ist `zeilen[0]` kein Erwerbsjahr mehr.
  */
  const nettoHeuteMonat = nettoHeute(ergebnis);
  const zielAnteil =
    nettoHeuteMonat > 0 ? s.haushalt.zielNettoHeute / nettoHeuteMonat : null;
  const zielVorschlag = nettoHeuteMonat > 0
    ? Math.round((nettoHeuteMonat * FAUSTREGEL_ZIEL) / 50) * 50
    : null;

  return (
    <div className="space-y-4">
      {/*
        Person B nur zeigen, solange sie auch gerechnet wird. Der Rechenkern
        filtert seit jeher genauso (timeline.ts, projiziere); die Karte blieb
        aber stehen, wenn man auf "Single" zurueckschaltete — mit Feldern, die
        nichts mehr bewirkten. Geloescht wird nichts: schaltet man wieder auf
        "Verheiratet", sind alle Eingaben von Person B noch da.
      */}
      {zeige('personen') && s.personen.filter((p) => p.id === 'A' || s.haushalt.verheiratet).map((p) => (
        <Abschnitt key={p.id} titel={personName(p)} einklappbar={einklappbar}>
          <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
            {!ohneNamen && (
              <NamenFelder {...namensTeile(p.name, p.vorname, p.nachname)}
                onChange={(teile) => setzePerson(p.id, mitName(teile))} />
            )}
            <DatumFeld label="Geburtsdatum" wert={p.geburtsdatum}
              onChange={(v) => setzePerson(p.id, { geburtsdatum: v })}
              {...angabe(`personen.${p.id}.geburtsdatum`)} />
            {/* Ohne Geburtsdatum gibt es noch keinen Rentenbeginn — das Feld fuellt sich mit ihm. */}
            <DatumFeld
              label="Rentenbeginn"
              wert={p.rentenbeginn}
              onChange={(v) => setzePerson(p.id, { rentenbeginn: v })}
              leer={angabe(`personen.${p.id}.geburtsdatum`).leer && !p.rentenbeginnManuell}
              info={<>
                Ergibt sich aus dem Geburtsdatum: die Regelaltersgrenze
                {angabe(`personen.${p.id}.geburtsdatum`).leer ? '' : `, ${regelaltersgrenzeText(p.geburtsdatum) ?? '67 Jahre'}`}.
                Wer früher oder später in Rente geht, trägt das Datum von Hand ein.
              </>}
              zusatz={p.rentenbeginnManuell ? (
                <button
                  type="button"
                  onClick={() => rentenbeginnZuruecksetzen(p.id)}
                  className="mt-1 flex items-center gap-1 text-xs font-medium text-ui-tinte underline-offset-2 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden /> Auf Regelaltersgrenze zurücksetzen
                </button>
              ) : null}
            />
            {/*
              ZWEI ANTWORTEN, ZWEI KNOEPFE: Beide stehen da, ein Tipp genuegt —
              statt einer Auswahlliste, die man erst aufklappen muss. Nach
              Geburtsdatum und Rentenbeginn, direkt vor dem Betrag, den die
              Antwort bestimmt (Rentenanspruch oder Ruhegehaltssatz).
            */}
            {/* „Auf einen Blick“ sind die Spalten schmal: Dort bekommen die beiden Knoepfe die ganze Zeile. */}
            <div className={einklappbar ? 'sm:col-span-2' : undefined}>
              <Wahl label="Altersversorgung" wert={p.art}
                onChange={(v) => setzePerson(p.id, { art: v })}
                optionen={[{ wert: 'grv', text: 'Gesetzliche Rente' }, { wert: 'pension', text: 'Beamtenpension' }]} />
            </div>
            {p.art === 'grv' ? (
              <>
                <ZahlFeld label="Heutiger Rentenanspruch monatlich" wert={p.grvBruttoHeute}
                  onChange={(n) => setzePerson(p.id, { grvBruttoHeute: n })} einheit="€" tausenderpunkte
                  info={<>Der Betrag aus der Renteninformation der Deutschen Rentenversicherung, dort unter <em>„Höhe Ihrer künftigen Regelaltersrente“</em>.</>}
                  {...angabe(`personen.${p.id}.grvBruttoHeute`)} />
                <Rentenschaetzer personId={p.id} />
              </>
            ) : (
              <>
                <AuswahlFeld label="End-Besoldungsgruppe" wert={p.besoldungsgruppe}
                  onChange={(v) => setzePerson(p.id, { besoldungsgruppe: v })}
                  optionen={BESOLDUNGSGRUPPEN.map((g) => ({ wert: g as string, text: g }))} />
                <ZahlFeld label="Ruhegehaltssatz" wert={p.ruhegehaltssatz}
                  onChange={(n) => setzePerson(p.id, { ruhegehaltssatz: n })} max={71.75} einheit="%"
                  info="Steht in der Versorgungsauskunft. Höchstens 71,75 % (§ 14 BeamtVG)." />
              </>
            )}
          </div>

          {/*
            ABWEICHEND VERSICHERT — nur bei Paaren, und nur auf Wunsch.

            Der Regelfall ist, dass beide gleich versichert sind; dann steht
            die Angabe einmal oben und nicht zweimal hier. Wer abweicht, ist
            aber kein Randfall: Beamter und Angestellte, Selbststaendiger und
            Arbeitnehmerin. Fuer die war bis hierher gar kein Platz.
          */}
          {s.haushalt.verheiratet && (
            <div className="mt-3 border-t border-ui-linie pt-3">
              <Schalter
                label="Abweichend krankenversichert"
                wert={p.kvStatus !== undefined}
                onChange={(b) => setzePerson(p.id, b
                  ? { kvStatus: s.haushalt.kvStatus }
                  : { kvStatus: undefined, kvErwerb: undefined, zusatzbeitrag: undefined,
                      krankenkasse: undefined, pkv: undefined })}
                info={<>
                  Ohne Haken gilt die Angabe des Haushalts: {KV_TEXT[s.haushalt.kvStatus]}. Mit Haken bekommt{' '}
                  {personName(p)} einen eigenen Status, eine eigene Kasse und einen eigenen Beitrag — etwa bei
                  Beamtem und Angestellter.
                </>}
              />

              {p.kvStatus !== undefined && (
                <>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <AuswahlFeld
                      label="Krankenversicherung im Ruhestand"
                      wert={p.kvStatus}
                      onChange={(v) => setzePerson(p.id, { kvStatus: v })}
                      optionen={[
                        { wert: 'kvdr', text: 'Gesetzlich pflichtversichert (KVdR)' },
                        { wert: 'freiwillig', text: 'Gesetzlich freiwillig versichert' },
                        { wert: 'pkv', text: 'Privat versichert' },
                      ]}
                    />
                    {p.kvStatus !== 'pkv' && KRANKENKASSEN.length > 0 && (
                      <AuswahlFeld
                        label="Krankenkasse"
                        wert={p.krankenkasse ?? ''}
                        onChange={(name) => {
                          const k = kasseNach(name);
                          setzePerson(p.id, k
                            ? { krankenkasse: k.name, zusatzbeitrag: k.zusatzbeitrag }
                            : { krankenkasse: undefined });
                        }}
                        info={`${KASSEN_STAND}.`}
                        optionen={[
                          { wert: '', text: 'Wie der Haushalt' },
                          ...KRANKENKASSEN.map((k) => ({
                            wert: k.name, text: `${k.name} — ${prozent(k.zusatzbeitrag, 2)}`,
                          })),
                        ]}
                      />
                    )}
                  </div>
                  {p.kvStatus === 'pkv' && (
                    <PkvFelder
                      titel={`Private Krankenversicherung von ${personName(p)}`}
                      wert={p.pkv ?? s.haushalt.pkv}
                      onChange={(neu) => setzePerson(p.id, { pkv: neu })}
                    />
                  )}
                </>
              )}
            </div>
          )}
        </Abschnitt>
      ))}

      {/*
        VERHEIRATET steht bei den Personen, nicht mehr im Haushalt: Die
        Angaben beginnen mit der Person, und dieser Schalter entscheidet,
        ob es eine zweite gibt. Frueher stand hier nur der Hinweis, ihn
        „oben“ zu setzen.
      */}
      {zeige('personen') && (
        <div className="max-w-md">
          <Wahl
            label="Verheiratet oder in eingetragener Lebenspartnerschaft?"
            wert={s.haushalt.verheiratet ? 'ja' : 'nein'}
            optionen={JA_NEIN}
            onChange={(v) => {
              const b = v === 'ja';
              // Ein zweiter Tipp auf dieselbe Antwort aendert nichts — und oeffnet das Fenster des Partners nicht noch einmal.
              if (b === s.haushalt.verheiratet) return;
              setzeHaushalt({ verheiratet: b });
              if (b) { partnerHinzufuegen(); onEhepartnerDialog?.(); }
            }}
            info="Mit Ehepartner wird mit dem Splittingtarif gerechnet, und der Planer fragt auch dessen Angaben ab."
          />
        </div>
      )}

      {/* Einklappbar: Der Block wird einmal ausgefuellt und danach selten
          wieder angefasst — offen kostet er jedes Mal eine halbe
          Bildschirmlaenge auf dem Weg zum Einkommen und zum Ziel darunter. */}
      {zeige('haushalt') && <Abschnitt titel="Haushalt" einklappbar={einklappbar}>
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
          {/* Kurze Beschriftung: Die lange brach um, und das Feld stand tiefer als sein Nachbar. */}
          <AuswahlFeld
            label="Bundesland"
            wert={s.haushalt.bundesland}
            onChange={(v) => setzeHaushalt({ bundesland: v })}
            optionen={laenderOptionen}
          />
          {/* Neben dem Bundesland: Es bestimmt den Satz (8 oder 9 %), diese Antwort, ob er anfaellt. */}
          <Wahl
            label="Kirchensteuerpflichtig?"
            wert={s.haushalt.kirchensteuer ? 'ja' : 'nein'}
            optionen={JA_NEIN}
            onChange={(v) => setzeHaushalt({ kirchensteuer: v === 'ja' })}
          />
          {/*
            ZWEI FRAGEN, nicht eine. Bis hierher galt die Angabe fuer beide
            Phasen — das ist bei Selbststaendigen regelmaessig falsch: wer
            heute freiwillig gesetzlich versichert ist, kommt im Ruhestand in
            die KVdR, und dort gilt eine ganz andere Rechnung.
          */}
          <AuswahlFeld
            label="Krankenversicherung im Ruhestand"
            wert={s.haushalt.kvStatus}
            onChange={(v) => setzeHaushalt({ kvStatus: v })}
            info={selbststaendig
              ? undefined
              : 'Gilt auch für die Erwerbsphase: Aus der privaten Krankenversicherung führt praktisch kein Weg zurück in die gesetzliche.'}
            optionen={[
              { wert: 'kvdr', text: 'Gesetzlich pflichtversichert (KVdR)' },
              { wert: 'freiwillig', text: 'Gesetzlich freiwillig versichert' },
              { wert: 'pkv', text: 'Privat versichert' },
            ]}
          />

          {/*
            Nur bei Selbststaendigen. Bei Angestellten und Beamten ist die
            Erwerbsphase aus dem Ruhestandsstatus eindeutig — ein zweites Feld
            braechte dort keine Information, nur eine weitere Gelegenheit,
            sich zu widersprechen. Die Ableitung steht im Rechenkern.
          */}
          {selbststaendig && (
            <AuswahlFeld
              label="Krankenversicherung in der Erwerbsphase"
              wert={s.haushalt.kvErwerb}
              onChange={(v) => setzeHaushalt({ kvErwerb: v })}
              info={`Als Selbstständiger ${t.w('trägst du', 'tragt ihr')} den gesetzlichen Beitrag allein — einen Arbeitgeberanteil gibt es nicht.`}
              optionen={[
                { wert: 'gesetzlich', text: 'Gesetzlich freiwillig versichert' },
                { wert: 'pkv', text: 'Privat versichert' },
              ]}
            />
          )}
          {/*
            Die Kasse waehlen, statt ihren Satz zu suchen: Die wenigsten
            kennen ihn auswendig, und die Spanne ist gross — 2,18 % bis
            4,39 %. Die Auswahl SCHREIBT den Satz ins Feld darunter; gerechnet
            wird danach mit der Zahl, nicht mit der Kasse. Sonst aenderte sich
            ein ausgedrucktes Gutachten rueckwirkend, sobald die Kasse erhoeht.
          */}
          {KRANKENKASSEN.length > 0 && (
            <AuswahlFeld
              label="Krankenkasse"
              wert={s.haushalt.krankenkasse ?? ''}
              onChange={(name) => {
                const k = kasseNach(name);
                setzeHaushalt(k
                  ? { krankenkasse: k.name, zusatzbeitrag: k.zusatzbeitrag }
                  : { krankenkasse: undefined });
              }}
              optionen={[
                { wert: '', text: 'Keine Angabe — Satz selbst eintragen' },
                ...KRANKENKASSEN.map((k) => ({
                  wert: k.name,
                  text: `${k.name} — ${prozent(k.zusatzbeitrag, 2)}`,
                })),
              ]}
            />
          )}
          {/*
            Der individuelle Zusatzbeitrag. Vorbelegt mit dem gesetzlichen
            Durchschnitt des Rechtsstands — wer seine Kasse kennt, traegt
            ihren Satz ein; ein Punkt Unterschied sind auf 60.000 EUR Brutto
            rund 300 EUR im Jahr.

            ZWEI Nachkommastellen: Die Kassen weisen den Satz so aus (2,29 %),
            und auf eine Stelle gerundet stuende hier ein Satz, den es nicht
            gibt.
          */}
          <ProzentFeld
            label={`Zusatzbeitrag ${t.dein('er')} Krankenkasse`}
            wert={s.haushalt.zusatzbeitrag ?? durchschnittlicherZusatzbeitrag(jetzt)}
            /*
              Von Hand geaendert heisst: Es ist nicht mehr der Satz der
              gewaehlten Kasse. Der Name muss weg, sonst behauptet der
              Ausdruck eine Kasse, deren Satz gar nicht mehr dasteht.
            */
            onChange={(n) => setzeHaushalt({
              zusatzbeitrag: n,
              krankenkasse: kasseNach(s.haushalt.krankenkasse ?? '')?.zusatzbeitrag === n
                ? s.haushalt.krankenkasse
                : undefined,
            })}
            max={10}
            stellen={2}
            info={`Die Auswahl der Krankenkasse trägt ihren Satz hier ein (${KASSEN_STAND}). Findet sich ${t.dein('e')} Kasse nicht, den Satz von Hand eintragen. Der gesetzliche Durchschnitt liegt bei ${prozent(durchschnittlicherZusatzbeitrag(jetzt), 2)}${s.haushalt.zusatzbeitrag === undefined ? ' — damit ist das Feld vorbelegt' : ''}.`}
          />
          {/*
            „Heute" ist hier woertlich zu nehmen: Die Abschlaege enden mit dem
            25. Geburtstag, und die Rechnung laesst sie mit den Geburtsjahren
            darunter auslaufen. Ohne diesen Zusatz sah es aus, als senke ein
            heute kleines Kind den Beitrag bis ans Lebensende.
          */}
          {/* Minus und Plus statt eines Zahlenfelds: Es sind selten mehr als drei. */}
          <Zaehler
            label="Kinder unter 25 (heute)"
            wert={s.haushalt.kinderUnter25}
            onChange={setzeKinderAnzahl}
            max={15}
            weniger="Ein Kind weniger"
            mehr="Ein Kind mehr"
            info="Ab dem 2. Kind sinkt der Pflegeversicherungsbeitrag — bis zum 25. Geburtstag des Kindes. Danach steigt er wieder; die Rechnung berücksichtigt das über die Geburtsjahre."
          />
        </div>

        {selbststaendig
          && s.haushalt.kvErwerb === 'gesetzlich'
          && s.haushalt.kvStatus === 'kvdr'
          && <KvdrHinweis szenario={s} />}

        {/* Die Praemie wird gebraucht, sobald EINE der beiden Phasen privat
            ist — sonst koennte man sie bei getrennten Angaben nicht eintragen. */}
        {(s.haushalt.kvStatus === 'pkv' || s.haushalt.kvErwerb === 'pkv') && (
          <PkvFelder beitrag={angabe('haushalt.pkv')} />
        )}

        {s.haushalt.kinder.length > 0 && (
          <div className="ui-innen mt-4 p-3 sm:p-4">
            <p className="flex items-center text-xs font-medium text-ui-tinte">
              Für die Kinderzulage des Altersvorsorgedepots
              <InfoPunkt titel="Kinderzulage des Altersvorsorgedepots"><KinderHinweisText a={avdParam} /></InfoPunkt>
            </p>
            <KinderZeilen
              kinder={s.haushalt.kinder}
              onKind={setzeKind}
              a={avdParam}
              jetzt={jetzt}
            />
          </div>
        )}
        {/*
          DIE STEUERKLASSE fragt der Rechner bewusst nicht ab: Er rechnet die
          Jahressteuer, und an der aendert die Steuerklasse nichts — sie
          verteilt nur den Lohnsteuerabzug uebers Jahr. Weil Berater sie aus
          jedem anderen Rechner kennen, steht hier, warum sie fehlt.
        */}
        <p className="mt-3 flex items-center text-xs text-ui-schiefer">
          Ohne Steuerklasse
          <InfoPunkt titel="Warum keine Steuerklasse?">
            Gerechnet wird die Jahressteuer, bei Verheirateten mit Splitting. Die Steuerklasse regelt nur, wie viel
            Lohnsteuer monatlich einbehalten wird — an der Steuer des Jahres ändert sie nichts.
          </InfoPunkt>
        </p>
      </Abschnitt>}

      {/*
        Einklappbar wie der Haushalt darueber, und aus demselben Grund: Die
        Bloecke werden einmal ausgefuellt und danach selten wieder angefasst,
        stehen aber jedes Mal zwischen den Personen oben und dem Ziel unten.
        Offen als Vorgabe — wer Platz will, klappt zu.

        ACHTUNG beim Aendern: Der Schalter „Einkommen je Partner getrennt
        erfassen" steht IN diesem Block und entscheidet, ob es einen Block fuer
        Person B ueberhaupt gibt. Zugeklappt ist er mit weg. Das ist
        hinnehmbar, solange der Block offen startet.
      */}
      {zeige('einkommen') && <Abschnitt
        titel={s.einkommenGetrennt ? `Einkommen — ${nameVon('A')}` : 'Heutiges Einkommen'}
        einklappbar={einklappbar}
      >
        <EinkommenFelder wert={s.einkommenHeute} onChange={setzeEinkommen} artAlsKnoepfe
          betrag={angabe('einkommenHeute.betrag')} />

        {s.haushalt.verheiratet && (
          <div className="mt-4 border-t border-ui-linie pt-3">
            <Schalter
              label="Einkommen je Partner getrennt erfassen"
              wert={s.einkommenGetrennt}
              onChange={setzeEinkommenGetrennt}
              info="Mit Haken rechnet der Planer die Sozialabgaben je Person mit eigener Beitragsbemessungsgrenze. Ohne Haken verteilt er den Haushaltsbetrag dafür hälftig auf beide."
            />
          </div>
        )}
      </Abschnitt>}

      {zeige('einkommen') && s.haushalt.verheiratet && s.einkommenGetrennt && (
        <Abschnitt titel={`Einkommen — ${nameVon('B')}`} einklappbar={einklappbar}>
          <EinkommenFelder wert={s.einkommenPartner} onChange={setzeEinkommenPartner} artAlsKnoepfe
            betrag={angabe('einkommenPartner.betrag')} />
        </Abschnitt>
      )}

      {/*
        Das Zielnetto steht AM ENDE und in einem eigenen Kasten — in
        derselben Reihenfolge wie Schritt fuer Schritt: erst wer, dann der
        Haushalt, das Einkommen, zuletzt das Ziel. Dort hat es seine
        Bezugsgroesse: Der Anteil am heutigen Netto und die Faustregel
        brauchen das Einkommen darueber. An dieser Zahl misst sich alles
        Weitere: der Bedarf, die Versorgungsluecke, die noetige Sparrate.
      */}
      {/*
        Im Formular in der Innenflaeche, damit es aus dem Raster faellt; im
        Assistenten ist der Schritt selbst das Ziel — dort ohne Kasten und
        ohne zweiten Titel.
      */}
      {zeige('ziel') && <section className={einklappbar ? 'ui-innen p-4 sm:p-5' : ''}>
        {einklappbar && (
          <h3 className="mb-3 flex items-center gap-2 text-base font-medium text-ui-tinte">
            <Target className="h-4 w-4 text-ui-schiefer" aria-hidden /> {t.Dein()} Ziel
          </h3>
        )}
        {/*
          BEI PAAREN ZWEI FELDER, darunter die Summe.

          Erfasst wird, welchen Anteil am gemeinsamen Ziel jeder beansprucht;
          das Haushaltsziel ist ihr Ergebnis und kein Eingabefeld mehr. Eine
          Zahl, die man nicht aendern kann, soll auch nicht wie ein Feld
          aussehen — deshalb steht sie darunter als Zeile und nicht als
          gesperrtes Eingabefeld.

          Alleinstehende sehen unveraendert das eine Feld: Ein Anteil an
          nichts waere dort nur eine Rechenstufe ohne Aussage.
        */}
        {paar ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {gerechnetePersonen.map((p) => (
                <ZahlFeld
                  key={p.id}
                  label={`Zielnetto ${personName(p)}`}
                  wert={Math.round(p.zielAnteilHeute ?? s.haushalt.zielNettoHeute / 2)}
                  onChange={(n) => setzeZielAnteil(p.id, n)}
                  einheit="€" tausenderpunkte
                  info={<>
                    An dieser Zahl misst sich alles Weitere: Bedarf, Versorgungslücke und die Sparrate, die nötig wäre,
                    um sie zu schließen. Die beiden Beträge sind <strong>Anteile am gemeinsamen Budget</strong>; in der
                    Einzelbetrachtung gilt jeder unverändert als Ziel der jeweiligen Person.
                  </>}
                  // Beide Anteile stehen leer, bis einer eingetragen ist — der andere beginnt dann bei 0.
                  leer={zielFehlt}
                />
              ))}
            </div>
            {/* Die Summe unter einer Linie in Tinte, wie in den Aufstellungen der Beratung. */}
            <dl className="mt-3 text-sm">
              <Posten summe text="Haushaltsziel gesamt" wert={euro(s.haushalt.zielNettoHeute)} />
            </dl>
          </>
        ) : (
          <ZahlFeld
            label="Zielnetto im Alter (Kaufkraft heute)"
            wert={s.haushalt.zielNettoHeute}
            onChange={(n) => setzeHaushalt({ zielNettoHeute: n })}
            einheit="€" tausenderpunkte
            gross
            info="Im Monat, in heutiger Kaufkraft — die Preissteigerung bis zum Ruhestand rechnet der Planer selbst hinzu. An dieser Zahl misst sich alles Weitere: Bedarf, Versorgungslücke und die Sparrate, die nötig wäre, um sie zu schließen."
            {...angabe('haushalt.zielNettoHeute')}
          />
        )}
        {zielAnteil !== null && !zielFehlt && (
          <p className="mt-2 text-xs leading-relaxed text-ui-schiefer">
            Das sind <strong className="font-medium text-ui-tinte">{prozent(zielAnteil, 0)}</strong> {t.dein('es')}{' '}
            heutigen Haushaltsnettos von {euro(nettoHeuteMonat)}.
          </p>
        )}
        {/*
          Ein Vorschlag, kein Automatismus: Wer ihn uebernimmt, hat das Ziel
          bewusst gesetzt. Bei Paaren entfaellt er — dort ist das Ziel die
          Summe zweier Anteile, und welcher Anteil wie gross sein soll, sagt
          keine Faustregel.
        */}
        {!paar && zielVorschlag !== null && zielVorschlag > 0 && (zielFehlt || zielVorschlag !== s.haushalt.zielNettoHeute) && (
          <button
            type="button"
            onClick={() => setzeHaushalt({ zielNettoHeute: zielVorschlag })}
            className="mt-3 inline-flex items-center rounded-full border border-ui-zweit-rand bg-ui-karte px-3 py-1.5 text-left text-xs font-medium text-ui-tinte transition-colors hover:bg-ui-hover print:hidden"
          >
            Faustregel {prozent(FAUSTREGEL_ZIEL, 0)} des heutigen Nettos: {euro(zielVorschlag)} übernehmen
          </button>
        )}
      </section>}
    </div>
  );
}
