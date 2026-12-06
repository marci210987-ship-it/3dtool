import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { BedingungenPanel, bedingungenAnwenden, bedingungenBereinigen, type Bedingung, type RandSeiteX, type RandSeiteY } from "./bedingungen";
import { Ansicht3D, type BohrVorschau3D, type Drehhilfe, type StlKlickInfo } from "./ansicht3d";
import { DrehenPanel } from "./drehen";
import { hatDrehung } from "./dreh3d";
import { aussenmass3d, entwurfAnwenden, entwurfDrehpunkt, entwurfWirkt, teilBox, type Entwurf as DrehEntwurf } from "./drehung";
import type { AusrichtVorschau } from "./ausrichten_kern";
import { AusrichtenPanel } from "./ausrichten_panel";
import { DomPanel, ProfilPanel, SchraubenPanel, SenkPanel, SeitenlochPanel, TextPanel } from "./erweitert";
import { OptZahlfeld, Zahlfeld } from "./felder";
import { formatMm, formNummernAusFehler, MASS_MIN_MM } from "./masspruefung";
import { GrundkoerperLeiste } from "./grundkoerper";
import { BohrungPanel, LochkreisPanel, type BohrungVorschau, type LochkreisVorschau } from "./lochkreis_panel";
import { neueLeereSkizze, SkizzePanel } from "./skizze_panel";
import { teilMitSkizzeAktualisieren, type SkizzeDaten } from "./skizze";
import { KantenPanel } from "./kanten_panel";
import { HistoriePanel } from "./historie_panel";
import {
  IconAuswahl,
  IconBohrung,
  IconDrehen,
  IconDuplizieren,
  IconEinpassen,
  IconEllipse,
  IconExport,
  IconKante,
  IconKegel,
  IconKugel,
  IconLangloch,
  IconLochkreis,
  IconQuader,
  IconRedo,
  IconSpeichern,
  IconText,
  IconUndo,
  IconVerschieben,
  IconVieleck,
  IconVollbild,
  IconZylinder,
} from "./icons";
import { FlaecheDirektPanel } from "./flaeche_panel";
import { flaechenBezuegeAktualisieren, flaechenFormbezug, hatFesteFlaechenbearbeitungen } from "./flaechenbezug";
import { entwurfFehler, featureAusEntwurf, featureName, konturAusEntwurf, leererEntwurf, type FlaechenEntwurf, type PlanareFlaeche } from "./flaeche";
import { dateiText, type ImportErgebnis, leseDxf, leseSvg, zuFormen } from "./import";
import { leseStlBuffer } from "./stl_import";
import { stlBereichStrecken, stlBereichVerschieben, type Achse as StlAchse, type StlBereichBox } from "./stl_bereich";
import {
  aussenBox,
  aussenmass,
  bereinigen,
  type FangHalt,
  booleschKombinieren,
  flaecheSkizzeAnwenden,
  type FlaechenSkizze,
  MIN_MM,
  bohrungsWarnungen,
  ausrichten,
  type AusrichtModus,
  bezugsrahmen,
  einrasten,
  Eigenteil,
  abstandsvorschlag,
  fangpunkte,
  formAbhaengigkeitenAktualisieren,
  formAnzeigename,
  obersteTragForm,
  verloreneFormBezuege,
  formDrehen,
  formHatDrehachse,
  formMitte,
  formOberkante,
  formVerschieben3D,
  kopienNeuVerbinden,
  gitter,
  kopieren,
  kreismuster,
  type MassFeld,
  masseSetzen,
  masswertText,
  laesstSichDrehen,
  MAX_FORMEN,
  reihe,
  skalierenForm,
  skalierungFehler,
  bereinigenFein,
  spiegeln,
  type Seite,
  type Form as FormTyp,
  type KantenOperation,
  type KantenSignatur,
  gesamthoehe,
  hoehenanteil,
  Form,
  kreisAus,
  massangaben,
  meshStlBox,
  neuesTeil,
  polygonAus,
  textNormal,
  formBox,
  textMasse,
  langlochAus,
  traghoehe,
  gruppeBox,
  gruppeKopieren,
  gruppeSpiegeln,
  gruppeVerteilen,
  polygonSelbstschnitt,
  punktEinfuegen,
  punktLoeschen,
  punktVerschieben,
  Punkt,
  rechteckAus,
  rechteckMm,
  runden,
  teilDuplizieren,
  teilVerschieben3D,
  teilVonServer,
  VORLAGEN,
  neueTeilId,
  verschiebenMitFang,
  verschieben,
  istGedreht3d,
  istBestandsmass,
  bohrungsOberkante,
} from "./zeichnen";

type Werkzeug = "wahl" | "verschieben" | "drehen" | "stl_bereich" | "rechteck" | "kreis" | "bohrung" | "flaeche_skizze" | "skizze" | "kante_bearbeiten" | "lochkreis" | "langloch" | "polygon" | "text";
type AnsichtModus = "split" | "2d" | "3d";

interface Entwurf {
  typ: "rechteck" | "kreis" | "langloch";
  a: Punkt;
  b: Punkt;
}

interface Ziehen {
  index: number;
  start: Punkt;
  original: Form;
  /** Gruppe: alle gewählten Formen mit ihrer Ausgangslage (dann ist original die Gesamtbox als Rechteck) */
  gruppe?: Array<{ index: number; original: Form }>;
}

const WERKZEUGE: Array<{ id: Werkzeug; symbol: string; titel: string; hilfe: string }> = [
  { id: "wahl", symbol: "⌖", titel: "Auswählen", hilfe: "Form anklicken, ziehen zum Verschieben. Entf löscht." },
  { id: "rechteck", symbol: "▭", titel: "Platte / Rechteck", hilfe: "Mit gedrückter Maustaste von Ecke zu Ecke ziehen." },
  { id: "kreis", symbol: "◯", titel: "Zylinder / Kreis", hilfe: "Vom Mittelpunkt nach außen ziehen." },
  { id: "bohrung", symbol: "◎", titel: "Bohrung", hilfe: "Bohrung über Durchmesser und Lage ohne Koordinatenrechnen setzen." },
  { id: "lochkreis", symbol: "◌", titel: "Lochkreis", hilfe: "Mehrere Bohrungen gleichmäßig auf einem Teilkreis anordnen." },
  { id: "langloch", symbol: "⬭", titel: "Langloch", hilfe: "Von der Mitte des einen Endes zur Mitte des anderen Endes ziehen." },
  { id: "polygon", symbol: "⬠", titel: "Vieleck", hilfe: "Punkte anklicken. Klick auf ersten Punkt, Enter oder „Fertig“ schließt." },
  { id: "text", symbol: "T", titel: "Text", hilfe: "Auf das Blatt klicken, um den Text zu setzen." },
];

const RASTER_AUSWAHL = [0.1, 0.5, 1, 5, 10];

export interface Lageplan {
  breite: number;
  tiefe: number;
  platten: Array<{ links_mm: number; vorne_mm: number; breite_mm: number; tiefe_mm: number }>;
  boxen: Array<{ id: string; links_mm: number; vorne_mm: number; breite_mm: number; tiefe_mm: number }>;
}

export interface MeineVorlage {
  id: string;
  name: string;
  teil: Record<string, unknown>;
}

export function Zeichnen({
  teile,
  onChange: onChangeProp,
  fehler,
  lageplan = null,
  meineVorlagen = [],
  onVorlageSpeichern,
  onVorlageLoeschen,
  freecadPfad,
  projektName = "Projekt",
  onSpeichern,
  onWeiter,
  historieRef,
}: {
  teile: Eigenteil[];
  freecadPfad?: string;
  projektName?: string;
  onChange: (teile: Eigenteil[]) => void;
  fehler: string[];
  lageplan?: Lageplan | null;
  meineVorlagen?: MeineVorlage[];
  /** Gibt einen Fehlertext zurück oder null bei Erfolg. */
  onVorlageSpeichern?: (name: string, teil: Eigenteil) => Promise<string | null>;
  onVorlageLoeschen?: (id: string) => void;
  onSpeichern?: () => void;
  onWeiter?: (auswahlInfo?: { aktivTeilId: string; teilIds: string[] }) => void;
  historieRef?: React.MutableRefObject<{ vergangen: Eigenteil[][]; zukunft: Eigenteil[][] }>;
}) {
  const maskenId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [aktivId, setAktivId] = useState<string>(teile[0]?.id ?? "");
  const [werkzeug, setWerkzeug] = useState<Werkzeug>("wahl");
  const [loch, setLoch] = useState(false);
  const [raster, setRaster] = useState(1);
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null);
  const [polyPunkte, setPolyPunkte] = useState<Punkt[]>([]);
  const [zeiger, setZeiger] = useState<Punkt | null>(null);
  const [auswahl, setAuswahl] = useState<number | null>(null);
  const [ziehen, setZiehen] = useState<Ziehen | null>(null);
  const [masseAn, setMasseAn] = useState(true);
  const [musterMeldung, setMusterMeldung] = useState("");
  const [skalierMeldung, setSkalierMeldung] = useState("");
  const [vorlagenName, setVorlagenName] = useState("");
  const [vorlagenMeldung, setVorlagenMeldung] = useState("");
  const [masseEdit, setMasseEdit] = useState<{ index: number; feld: MassFeld; text: string; x: number; y: number } | null>(null);
  const [fangAn, setFangAn] = useState(true);
  const [relVersatz, setRelVersatz] = useState({ dx: "0", dy: "0", dz: "0" });
  const [relFehler, setRelFehler] = useState("");
  const [duplikatVersatz, setDuplikatVersatz] = useState({ dx: 10, dy: 0, dz: 0 });
  const [mitDuplikatVersatz, setMitDuplikatVersatz] = useState(true);
  const [ausrichtBezugIdx, setAusrichtBezugIdx] = useState<number>(0);
  const [ausrichtAbstand, setAusrichtAbstand] = useState("0");
  const [ausrichtDauerhaft, setAusrichtDauerhaft] = useState(false);
  const [umbenennen, setUmbenennen] = useState<{ index: number; text: string } | null>(null);
  const [teilUmbenennen, setTeilUmbenennen] = useState<{ id: string; text: string } | null>(null);
  const [kontext, setKontext] = useState<{ index: number; x: number; y: number } | null>(null);
  const [teilKontext, setTeilKontext] = useState<{ id: string; x: number; y: number } | null>(null);
  const [eingeklapptTeile, setEingeklapptTeile] = useState<Record<string, boolean>>({});
  const [auswahlTeile, setAuswahlTeile] = useState<string[]>([]);
  const ausrichtZiele = useMemo(() => auswahlTeile.slice(1), [auswahlTeile]);
  const [ausrichtVorschau, setAusrichtVorschau] = useState<AusrichtVorschau[]>([]);
  const [ausrichtenAbstand, setAusrichtenAbstand] = useState("5");
  const [boolFehler, setBoolFehler] = useState<string | null>(null);
  const [boolVorschauOp, setBoolVorschauOp] = useState<"vereinigen" | "abziehen" | "schnittmenge" | null>(null);
  const [boolVorschauStatus, setBoolVorschauStatus] = useState<{ laedt: boolean; ok?: boolean; volumenCm3?: number; fehler?: string } | null>(null);
  const [fremdZiele, setFremdZiele] = useState<Array<{ teilId: string; formIndex: number }>>([]);
  const [mehrOffen, setMehrOffen] = useState(false);
  // Eckpunkt eines gewählten Vielecks: gewählter Punkt und laufender Zug
  const [punktAuswahl, setPunktAuswahl] = useState<number | null>(null);
  const [punktZug, setPunktZug] = useState<number | null>(null);
  // Gruppe: mehrere gewählte Formen (Umschalt-Klick); dann ist auswahl leer
  const [mehr, setMehr] = useState<number[]>([]);
  // Werkzeug „Drehen“ (3D): Entwurf, der live in der 3D-Ansicht gezeigt wird, bis er bestätigt oder verworfen wird
  const [drehEntwurf, setDrehEntwurf] = useState<DrehEntwurf | null>(null);
  // Werkzeug Langloch und Text
  const [langlochBreite, setLanglochBreite] = useState(6);
  const [textEingabe, setTextEingabe] = useState("TEXT");
  const [schriftHoehe, setSchriftHoehe] = useState(7);
  const [textArt, setTextArt] = useState<"erhaben" | "vertieft">("erhaben");
  const [textTiefe, setTextTiefe] = useState(0.6);
  const [fangLinien, setFangLinien] = useState<{ x?: number; y?: number }>({});
  const [vollbild, setVollbild] = useState(false);
  const [ansichtModus, setAnsichtModus] = useState<AnsichtModus>("3d");
  const [status3d, setStatus3d] = useState<{ status: string; volumenCm3: number; volumenMm3?: number; fehlerText?: string; revision?: string; ohneWebGL?: boolean }>({ status: "leer", volumenCm3: 0 });
  const fehlerFormen = status3d.status === "fehler" ? formNummernAusFehler(status3d.fehlerText) : new Set<number>();
  const [historieFehler, setHistorieFehler] = useState("");
  const [gewaehlteKanten, setGewaehlteKanten] = useState<KantenSignatur[]>([]);
  const [kanteArt, setKanteArt] = useState<"rund" | "fase">("rund");
  const [kanteWertText, setKanteWertText] = useState("2");
  const [kanteAktiv, setKanteAktiv] = useState(true);
  const [bearbeiteKantenOpId, setBearbeiteKantenOpId] = useState<string | null>(null);
  const [bearbeiteSeitenlochIdx, setBearbeiteSeitenlochIdx] = useState<number | null>(null);
  const [cam, setCam] = useState<{ x0: number; y0: number; w: number; h: number }>({ x0: -10, y0: -10, w: 140, h: 120 });
  const [panZug, setPanZug] = useState<{ clientX: number; clientY: number; x0: number; y0: number } | null>(null);
  const [randSeiteX, setRandSeiteX] = useState<RandSeiteX>("links");
  const [randX, setRandX] = useState(10);
  const [randSeiteY, setRandSeiteY] = useState<RandSeiteY>("unten");
  const [randY, setRandY] = useState(10);
  const [erweitertOffen, setErweitertOffen] = useState(false);
  const [bohrVorgabe, setBohrVorgabe] = useState<{ flaeche: "oben" | Seite; x: number; y: number; z: number; key: number } | null>(null);
  const [bohrVorschau, setBohrVorschau] = useState<BohrungVorschau | null>(null);
  const [flaecheSkizze, setFlaecheSkizze] = useState<FlaechenSkizze>({
    flaeche: "oben",
    kontur: "rechteck",
    operation: "aufbauen",
    u_mm: 20,
    v_mm: 15,
    b_mm: 14,
    h_mm: 10,
    d_mm: 10,
    tiefe_mm: 6,
  });
  const [flaecheBlick, setFlaecheBlick] = useState<{ flaeche: "oben" | Seite; key: number } | null>(null);
  const [planareFlaeche, setPlanareFlaeche] = useState<PlanareFlaeche | null>(null);
  const [flaecheGebogen, setFlaecheGebogen] = useState("");
  const [flaecheZeichnet, setFlaecheZeichnet] = useState(false);
  const [flaecheEntwurf, setFlaecheEntwurf] = useState<FlaechenEntwurf>(() => leererEntwurf());
  const [flaecheDirektFehler, setFlaecheDirektFehler] = useState("");
  const [flaecheKamera, setFlaecheKamera] = useState<{ key: number; mitte: [number, number, number]; normal: [number, number, number]; oben: [number, number, number] } | null>(null);
  const [aktiveSkizze, setAktiveSkizze] = useState<SkizzeDaten>(() => neueLeereSkizze(1, "oben"));
  const [skizzeZeichenArt, setSkizzeZeichenArt] = useState<"wahl" | "linie" | "kreis" | "bogen" | "rechteck">("linie");
  const [skizzeStartPunkt, setSkizzeStartPunkt] = useState<Punkt | null>(null);
  const [importOffen, setImportOffen] = useState(false);
  const importDetailsRef = useRef<HTMLDetailsElement>(null);
  const [lochkreisVorschau, setLochkreisVorschau] = useState<LochkreisVorschau | null>(null);
  const [stlBereichBox, setStlBereichBox] = useState<StlBereichBox | null>(null);
  const [stlBereichRichtung, setStlBereichRichtung] = useState<"+x" | "-x" | "+y" | "-y" | "+z" | "-z">("+x");
  const [stlBereichDelta, setStlBereichDelta] = useState(5);
  const [stlPraeziseModus, setStlPraeziseModus] = useState(false);
  const [stlErsterPunkt, setStlErsterPunkt] = useState<{ punkt: [number, number, number]; info?: StlKlickInfo } | null>(null);
  const [stlUntermodus, setStlUntermodus] = useState<"auswaehlen" | "strecken" | "verschieben" | "ausrichten">("auswaehlen");
  const [stlVerschiebenRichtung, setStlVerschiebenRichtung] = useState<"+x" | "-x" | "+y" | "-y" | "+z" | "-z">("+x");
  const [stlVerschiebenAbstand, setStlVerschiebenAbstand] = useState(0);
  const [stlAusrichtenBuendig, setStlAusrichtenBuendig] = useState(true);
  const [stlAusrichtenAbstand, setStlAusrichtenAbstand] = useState(0);
  const [stlAusrichtenZiel, setStlAusrichtenZiel] = useState<{
    achse: StlAchse;
    seite: "min" | "max";
    koord: number;
    p1: [number, number, number];
    p2: [number, number, number];
    label: string;
  } | null>(null);
  const [stlBereichFehler, setStlBereichFehler] = useState<string | null>(null);
  const [stlAuswahlTris, setStlAuswahlTris] = useState<number[]>([]);
  const [stlFlaechenGruppen, setStlFlaechenGruppen] = useState<Array<{ tris: number[]; min: [number, number, number]; max: [number, number, number] }>>([]);
  const [stlMultiModus, setStlMultiModus] = useState(false);
  const [linksBreite, setLinksBreite] = useState(() => {
    const n = Number(typeof localStorage !== "undefined" ? localStorage.getItem("cadstudio_ui_links") : NaN);
    return Number.isFinite(n) && n >= 170 && n <= 340 ? n : 228;
  });
  const [rechtsBreite, setRechtsBreite] = useState(() => {
    const n = Number(typeof localStorage !== "undefined" ? localStorage.getItem("cadstudio_ui_rechts") : NaN);
    return Number.isFinite(n) && n >= 260 && n <= 480 ? n : 336;
  });
  const [splitAnteil, setSplitAnteil] = useState(() => {
    const n = Number(typeof localStorage !== "undefined" ? localStorage.getItem("cadstudio_ui_split") : NaN);
    return Number.isFinite(n) && n >= 0.25 && n <= 0.75 ? n : 0.56;
  });
  const [linksZu, setLinksZu] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("cadstudio_ui_links_zu") === "1");
  const [rechtsZu, setRechtsZu] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("cadstudio_ui_rechts_zu") === "1");
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarKompakt, setToolbarKompakt] = useState(false);
  const [mehrMenuOffen, setMehrMenuOffen] = useState(false);

  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const pruefen = () => {
      if (el.clientWidth > 0) setToolbarKompakt(el.clientWidth < 1360);
    };
    pruefen();
    const obs = new ResizeObserver(pruefen);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem("cadstudio_ui_links", String(Math.round(linksBreite)));
    localStorage.setItem("cadstudio_ui_rechts", String(Math.round(rechtsBreite)));
    localStorage.setItem("cadstudio_ui_split", String(Number(splitAnteil.toFixed(3))));
    localStorage.setItem("cadstudio_ui_links_zu", linksZu ? "1" : "0");
    localStorage.setItem("cadstudio_ui_rechts_zu", rechtsZu ? "1" : "0");
  }, [linksBreite, rechtsBreite, splitAnteil, linksZu, rechtsZu]);

  function starteTeiler(ziel: "links" | "rechts" | "split", e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const startX = e.clientX;
    const startLinks = linksBreite;
    const startRechts = rechtsBreite;
    const startSplit = splitAnteil;
    const mitteEl = e.currentTarget.parentElement;
    const mitteBreite = mitteEl ? mitteEl.getBoundingClientRect().width : 800;
    const ziehen = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (ziel === "links") setLinksBreite(Math.max(170, Math.min(340, startLinks + dx)));
      else if (ziel === "rechts") setRechtsBreite(Math.max(260, Math.min(480, startRechts - dx)));
      else setSplitAnteil(Math.max(0.25, Math.min(0.75, startSplit + dx / Math.max(300, mitteBreite))));
    };
    const ende = () => {
      window.removeEventListener("pointermove", ziehen);
      window.removeEventListener("pointerup", ende);
    };
    window.addEventListener("pointermove", ziehen);
    window.addEventListener("pointerup", ende);
  }

  const teil = teile.find((t) => t.id === aktivId) ?? teile[0] ?? null;

  useEffect(() => {
    if (werkzeug === "stl_bereich" && !teil?.mesh_stl) {
      setWerkzeug("wahl");
      setStlBereichBox(null);
      setStlPraeziseModus(false);
      setStlErsterPunkt(null);
      setStlAuswahlTris([]);
      setStlFlaechenGruppen([]);
      setStlMultiModus(false);
      setStlUntermodus("auswaehlen");
    }
  }, [werkzeug, teil?.mesh_stl]);

  // Verlauf für Rückgängig/Wiederholen: ganze Teilelisten als Schnappschüsse.
  const lokalHistorie = useRef<{ vergangen: Eigenteil[][]; zukunft: Eigenteil[][] }>({ vergangen: [], zukunft: [] });
  const historie = historieRef ?? lokalHistorie;
  const formMassZugStart = useRef<Eigenteil[] | null>(null);
  const [, setVerlaufVersion] = useState(0);
  const letzteEingabe = useRef(0);

  function merke(stand = teile) {
    historie.current.vergangen.push(stand);
    if (historie.current.vergangen.length > 100) historie.current.vergangen.shift();
    historie.current.zukunft = [];
  }

  function onChange(neu: Eigenteil[], art: "einmal" | "zug" | "tippen" = "einmal") {
    setHistorieFehler("");
    let ergebnis: Eigenteil[];
    try {
      ergebnis = neu.map((t) => {
        const aufgeloest = formAbhaengigkeitenAktualisieren(bedingungenAnwenden(bedingungenBereinigen(t)));
        return flaechenBezuegeAktualisieren(teile.find((alt) => alt.id === t.id), aufgeloest);
      });
    } catch (e) {
      // Eine Änderung (auch am Bezugsobjekt) würde eine Bedingung verletzen: nichts übernehmen, Konflikt melden (B4-04)
      setHistorieFehler(`Änderung nicht übernommen: ${(e as Error).message}`);
      return;
    }
    if (art === "einmal") {
      merke();
    } else if (art === "tippen") {
      const jetzt = Date.now();
      if (jetzt - letzteEingabe.current > 800) merke();
      letzteEingabe.current = jetzt;
    }
    onChangeProp(ergebnis);
  }

  function rueckgaengig() {
    const vor = historie.current.vergangen.pop();
    if (!vor) return;
    historie.current.zukunft.push(teile);
    onChangeProp(vor);
    setAuswahl(null);
    setDrehEntwurf(null);
    abbrechen();
  }

  function wiederholen() {
    const nach = historie.current.zukunft.pop();
    if (!nach) return;
    historie.current.vergangen.push(teile);
    onChangeProp(nach);
    setAuswahl(null);
    setDrehEntwurf(null);
    abbrechen();
  }

  function formMassZugAbbrechen() {
    const vor = formMassZugStart.current;
    formMassZugStart.current = null;
    if (vor) onChangeProp(vor);
  }

  const W = cam.w;
  const H = 0;

  function einpassen(zielTeil: Eigenteil | null = teil) {
    const liste = zielTeil?.formen ?? [];
    if (!liste.length) {
      setCam({ x0: -10, y0: -10, w: 140, h: 120 });
      return;
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const f of liste) {
      const [bx0, by0, bx1, by1] = formBox(f);
      x0 = Math.min(x0, bx0);
      y0 = Math.min(y0, by0);
      x1 = Math.max(x1, bx1);
      y1 = Math.max(y1, by1);
    }
    const spanX = Math.max(40, x1 - x0);
    const spanY = Math.max(40, y1 - y0);
    const rand = Math.max(12, Math.max(spanX, spanY) * 0.18);
    const w = Math.ceil((spanX + 2 * rand) / 10) * 10;
    const h = Math.ceil((spanY + 2 * rand) / 10) * 10;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    setCam({ x0: cx - w / 2, y0: cy - h / 2, w, h });
  }

  /** Setzt ein Teil aus einer Vorlage oder Datei ein. Ein leeres aktives Teil wird ersetzt statt ergänzt. */
  function einsetzen(inhalt: Partial<Eigenteil>) {
    const leer = teil !== null && teil.formen.length === 0 && (teil.profil?.length ?? 0) === 0 && !teil.mesh_stl;
    const id = leer && teil ? teil.id : neueTeilId(teile);
    const eintrag = { ...neuesTeil(teile), ...inhalt, id } as Eigenteil;
    onChange(leer && teil ? teile.map((t) => (t.id === teil.id ? eintrag : t)) : [...teile, eintrag]);
    setAktivId(id);
    setAuswahl(null);
    abbrechen();
    einpassen(eintrag);
  }

  function aendereTeil(fn: (t: Eigenteil) => Eigenteil, art: "einmal" | "zug" | "tippen" = "einmal") {
    if (!teil) return;
    onChange(teile.map((t) => (t.id === teil.id ? fn(t) : t)), art);
  }

  function formen(neu: Form[], art: "einmal" | "zug" | "tippen" = "einmal") {
    aendereTeil((t) => ({ ...t, formen: neu }), art);
  }

  const fangSchwelle = Math.max(raster, W / 55);
  const fangHalt = useRef<FangHalt>({});

  function welt(e: { clientX: number; clientY: number }, mitFang = true): Punkt {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const m = svg.getScreenCTM?.();
    if (!m) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    const gerastet: Punkt = [runden(p.x, raster), runden(-p.y, raster)];
    if (!mitFang || !fangAn || !teil) return gerastet;
    const ziel = einrasten(gerastet, fangpunkte(teil.formen, ziehen ? ziehen.index : null), fangSchwelle, fangHalt.current);
    fangHalt.current = { x: ziel.fangX, y: ziel.fangY };
    return ziel.punkt;
  }

  function radZoom(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    const faktor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const nw = Math.max(20, Math.min(1000, cam.w * faktor));
    const nh = Math.max(20, Math.min(1000, cam.h * faktor));
    const [px, py] = welt(e, false);
    const rx = (px - cam.x0) / cam.w;
    const ry = (py - cam.y0) / cam.h;
    setCam({ x0: px - rx * nw, y0: py - ry * nh, w: nw, h: nh });
  }

  useEffect(() => {
    if (auswahl !== null) setMehr([]);
  }, [auswahl]);

  const gruppe = auswahl === null && teil ? mehr.filter((i) => i < teil.formen.length) : [];
  const gruppeAktiv = gruppe.length > 1;

  // Ein Drehentwurf gilt nur für die gewählten Formen: bei anderer Auswahl, anderem Teil oder anderem Werkzeug wird er verworfen
  const drehAuswahlSchluessel = `${aktivId}|${auswahl ?? ""}|${mehr.join(",")}|${werkzeug}`;
  useEffect(() => {
    setDrehEntwurf(null);
  }, [drehAuswahlSchluessel]);

  // Live-Vorschau: derselbe Rechenweg wie beim Bestätigen (entwurfAnwenden); gebaut wird in FreeCAD vom Sidecar
  const drehVorschauTeil = useMemo(() => (teil && drehEntwurf && entwurfWirkt(drehEntwurf) ? entwurfAnwenden(teil, drehEntwurf) : null), [teil, drehEntwurf]);
  const drehhilfe: Drehhilfe | undefined = useMemo(() => {
    if (!teil || !drehEntwurf) return undefined;
    const box = teilBox(drehVorschauTeil ?? teil);
    const radius = box ? Math.max(12, Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) * 0.45) : 30;
    return {
      pivot: entwurfDrehpunkt(teil, drehEntwurf),
      radius,
      aktiv: drehEntwurf.achse,
      winkel: { x: drehEntwurf.x, y: drehEntwurf.y, z: drehEntwurf.z, w: drehEntwurf.w },
      kante: drehEntwurf.achse === "kante" ? drehEntwurf.kante : undefined,
      onWinkel: (achse, grad) => setDrehEntwurf((d) => (d ? (achse === "kante" ? { ...d, w: grad } : { ...d, [achse]: grad, achse }) : d)),
    };
  }, [teil, drehEntwurf, drehVorschauTeil]);

  function entwurfForm(e: Entwurf, mitLoch = loch): Form | null {
    if (e.typ === "rechteck") return rechteckAus(e.a, e.b, mitLoch);
    if (e.typ === "langloch") return langlochAus(e.a, e.b, langlochBreite, mitLoch);
    return kreisAus(e.a, e.b, mitLoch);
  }

  function textSetzen(p: Punkt) {
    if (!teil || !textEingabe.trim()) return;
    const oben = traghoehe(teil, p);
    const basis = { typ: "text" as const, x: p[0], y: p[1], text: textEingabe, schrift_mm: schriftHoehe };
    const form: Form =
      textArt === "erhaben"
        ? { ...basis, loch: false, z_mm: bereinigenFein(oben), h_mm: textTiefe }
        : { ...basis, loch: true, z_mm: bereinigenFein(Math.max(0, oben - textTiefe)), h_mm: bereinigenFein(textTiefe + 1) };
    formen([...teil.formen, form]);
    setAuswahl(teil.formen.length);
  }

  function polygonFertig() {
    if (!teil) return;
    const form = polygonAus(polyPunkte, loch);
    setPolyPunkte([]);
    if (form) {
      formen([...teil.formen, form]);
      setAuswahl(teil.formen.length);
    }
  }

  function abbrechen() {
    setEntwurf(null);
    setPolyPunkte([]);
    setZiehen(null);
  }

  function runter(e: React.PointerEvent<SVGSVGElement>) {
    if (!teil) return;
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      svgRef.current?.setPointerCapture(e.pointerId);
      setPanZug({ clientX: e.clientX, clientY: e.clientY, x0: cam.x0, y0: cam.y0 });
      return;
    }
    const p = welt(e);
    if (werkzeug === "rechteck" || werkzeug === "kreis" || werkzeug === "langloch") {
      svgRef.current?.setPointerCapture(e.pointerId);
      setEntwurf({ typ: werkzeug, a: p, b: p });
    } else if (werkzeug === "text") {
      textSetzen(p);
    } else if (werkzeug === "skizze" && skizzeZeichenArt === "linie") {
      if (!skizzeStartPunkt) {
        setSkizzeStartPunkt(p);
      } else if (Math.hypot(p[0] - skizzeStartPunkt[0], p[1] - skizzeStartPunkt[1]) >= 0.4) {
        const neueLinie = {
          id: crypto.randomUUID(),
          typ: "linie" as const,
          x1: skizzeStartPunkt[0],
          y1: skizzeStartPunkt[1],
          x2: p[0],
          y2: p[1],
        };
        setAktiveSkizze((prev) => ({ ...prev, elemente: [...prev.elemente, neueLinie] }));
        setSkizzeStartPunkt(p);
      }
    } else if (werkzeug === "polygon") {
      const erster = polyPunkte[0];
      if (erster && polyPunkte.length >= 3 && Math.hypot(p[0] - erster[0], p[1] - erster[1]) <= Math.max(raster, 2)) {
        polygonFertig();
      } else {
        setPolyPunkte([...polyPunkte, p]);
      }
    } else {
      setAuswahl(null);
      setMehr([]);
      setPunktAuswahl(null);
    }
  }

  function bewegt(e: React.PointerEvent<SVGSVGElement>) {
    if (panZug && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const dxMm = ((e.clientX - panZug.clientX) / rect.width) * cam.w;
        const dyMm = ((e.clientY - panZug.clientY) / rect.height) * cam.h;
        setCam({ ...cam, x0: panZug.x0 - dxMm, y0: panZug.y0 + dyMm });
      }
      return;
    }
    const p = welt(e, !ziehen);
    setZeiger(p);
    if (entwurf) {
      setEntwurf({ ...entwurf, b: p });
      const f = fangAn ? einrasten(p, fangpunkte(teil?.formen ?? []), fangSchwelle, fangHalt.current) : null;
      if (f) fangHalt.current = { x: f.fangX, y: f.fangY };
      setFangLinien({ x: f?.fangX, y: f?.fangY });
    }
    if (polyPunkte.length > 0 && fangAn) {
      const f = einrasten(p, fangpunkte(teil?.formen ?? []), fangSchwelle, fangHalt.current);
      fangHalt.current = { x: f.fangX, y: f.fangY };
      setFangLinien({ x: f.fangX, y: f.fangY });
    }
    if (punktZug !== null && teil && auswahl !== null) {
      const q = welt(e, false);
      const ziel = fangAn ? einrasten(q, fangpunkte(teil.formen, auswahl), fangSchwelle, fangHalt.current) : { punkt: q, fangX: undefined, fangY: undefined };
      if (fangAn) fangHalt.current = { x: ziel.fangX, y: ziel.fangY };
      setFangLinien({ x: ziel.fangX, y: ziel.fangY });
      formen(teil.formen.map((f, i) => (i === auswahl ? punktVerschieben(f, punktZug, ziel.punkt) : f)), "zug");
    }
    if (ziehen && teil) {
      let dx = p[0] - ziehen.start[0];
      let dy = p[1] - ziehen.start[1];
      const ids = new Set(ziehen.gruppe ? ziehen.gruppe.map((g) => g.index) : [ziehen.index]);
      if (fangAn) {
        const s = verschiebenMitFang(ziehen.original, dx, dy, teil.formen.filter((_, i) => !ids.has(i)), fangSchwelle, fangHalt.current);
        dx = s.dx;
        dy = s.dy;
        fangHalt.current = { x: s.fangX, y: s.fangY };
        setFangLinien({ x: s.fangX, y: s.fangY });
      }
      if (ziehen.gruppe) {
        const original = new Map(ziehen.gruppe.map((g) => [g.index, g.original]));
        formen(teil.formen.map((f, i) => (original.has(i) ? verschieben(original.get(i)!, dx, dy) : f)), "zug");
      } else {
        const neu = verschieben(ziehen.original, dx, dy);
        formen(teil.formen.map((f, i) => (i === ziehen.index ? neu : f)), "zug");
      }
    }
  }

  function hoch(e: React.PointerEvent<SVGSVGElement>) {
    if (panZug) {
      svgRef.current?.releasePointerCapture?.(e.pointerId);
      setPanZug(null);
      return;
    }
    fangHalt.current = {};
    setFangLinien({});
    if (ziehen) setZiehen(null);
    if (punktZug !== null) setPunktZug(null);
    if (!entwurf || !teil) return;
    const form = entwurfForm({ ...entwurf, b: welt(e) });
    setEntwurf(null);
    if (form) {
      formen([...teil.formen, form]);
      setAuswahl(teil.formen.length);
    }
  }

  function punktGedrueckt(e: React.PointerEvent, punkt: number) {
    if (!teil) return;
    e.stopPropagation();
    merke();
    svgRef.current?.setPointerCapture(e.pointerId);
    setPunktAuswahl(punkt);
    setPunktZug(punkt);
  }

  function kanteGedrueckt(e: React.PointerEvent, punkt: number) {
    if (!teil || auswahl === null) return;
    e.stopPropagation();
    merke();
    svgRef.current?.setPointerCapture(e.pointerId);
    formen(teil.formen.map((f, i) => (i === auswahl ? punktEinfuegen(f, punkt) : f)), "zug");
    setPunktAuswahl(punkt + 1);
    setPunktZug(punkt + 1);
  }

  function formGedrueckt(e: React.PointerEvent, index: number) {
    if ((werkzeug !== "wahl" && werkzeug !== "verschieben") || !teil) return;
    e.stopPropagation();
    if (e.shiftKey) {
      // Umschalt-Klick: Form zur Gruppe hinzufügen oder aus ihr nehmen
      const basis = auswahl !== null ? [auswahl] : gruppe;
      const neu = basis.includes(index) ? basis.filter((i) => i !== index) : [...basis, index];
      setPunktAuswahl(null);
      if (neu.length === 1) {
        setMehr([]);
        setAuswahl(neu[0]);
      } else {
        setAuswahl(null);
        setMehr(neu);
      }
      return;
    }
    if (gruppeAktiv && gruppe.includes(index)) {
      const box = gruppeBox(teil.formen, gruppe)!;
      merke();
      svgRef.current?.setPointerCapture(e.pointerId);
      fangHalt.current = {};
      setZiehen({
        index,
        start: welt(e, false),
        original: { typ: "rechteck", x: box[0], y: box[1], b: box[2] - box[0], t: box[3] - box[1], loch: false },
        gruppe: gruppe.map((i) => ({ index: i, original: teil.formen[i] })),
      });
      return;
    }
    if (index !== auswahl) setPunktAuswahl(null);
    merke();
    svgRef.current?.setPointerCapture(e.pointerId);
    fangHalt.current = {};
    setAuswahl(index);
    setZiehen({ index, start: welt(e, false), original: teil.formen[index] });
  }

  function dupliziereAuswahl(index: number | null = auswahl) {
    if (!teil || index === null || !teil.formen[index]) return;
    const orig = teil.formen[index];
    const basisName = formAnzeigename(orig, index, teil.formen).replace(/\s+\d+$/, "");
    let nr = 1;
    const vergeben = new Set(teil.formen.map((f, i) => formAnzeigename(f, i, teil.formen)));
    while (vergeben.has(`${basisName} ${nr}`)) nr += 1;
    const dx = mitDuplikatVersatz ? duplikatVersatz.dx : 0;
    const dy = mitDuplikatVersatz ? duplikatVersatz.dy : 0;
    const dz = mitDuplikatVersatz ? duplikatVersatz.dz : 0;
    const verschoben = formVerschieben3D(orig, dx, dy, dz);
    const kopie: Form = { ...verschoben, fid: crypto.randomUUID(), name: `${basisName} ${nr}` };
    const neu = [...teil.formen, kopie];
    formen(neu);
    setAuswahl(neu.length - 1);
    setMehr([]);
    setWerkzeug("verschieben");
  }

  function dupliziereTeil(zielTeil: Eigenteil | null = teil) {
    if (!zielTeil) return;
    const m = aussenmass(zielTeil.formen, zielTeil);
    const versatzX = mitDuplikatVersatz ? Math.max(20, (m?.breite ?? 40) + 10) : 0;
    const kopie = teilDuplizieren(zielTeil, teile, [versatzX, 0, 0]);
    onChange([...teile, kopie]);
    setAktivId(kopie.id);
    setAuswahl(null);
    setMehr([]);
    setAuswahlTeile([]);
    setWerkzeug("verschieben");
  }

  function dupliziereKontext() {
    if (gruppeAktiv && teil) {
      const dx = mitDuplikatVersatz ? duplikatVersatz.dx : 0;
      const dy = mitDuplikatVersatz ? duplikatVersatz.dy : 0;
      const dz = mitDuplikatVersatz ? duplikatVersatz.dz : 0;
      const geordnet = [...gruppe].filter((i) => teil.formen[i]).sort((a, b) => a - b);
      const kopien = kopienNeuVerbinden(
        geordnet.map((i) => teil.formen[i]),
        geordnet.map((i) => formVerschieben3D(teil.formen[i], dx, dy, dz)),
      );
      const neuFormen = [...teil.formen, ...kopien];
      formen(neuFormen);
      setMehr(kopien.map((_, k) => teil.formen.length + k));
      setWerkzeug("verschieben");
      return;
    }
    if (auswahl !== null && teil?.formen[auswahl]) {
      dupliziereAuswahl(auswahl);
      return;
    }
    if (teil) {
      dupliziereTeil(teil);
    }
  }

  function weltZuTeilDelta(t: Eigenteil, dx: number, dy: number): [number, number] {
    const gd = t.drehung ?? 0;
    if (gd % 360 === 0) return [dx, dy];
    const rad = (-gd * Math.PI) / 180;
    return [
      bereinigen(dx * Math.cos(rad) - dy * Math.sin(rad)),
      bereinigen(dx * Math.sin(rad) + dy * Math.cos(rad)),
    ];
  }

  function zieleVerschieben(dx: number, dy: number, dz: number) {
    if (!teil) return;
    if (fremdZiele.length > 1) {
      const nachTeil = new Map<string, Set<number>>();
      for (const z of fremdZiele) {
        if (!nachTeil.has(z.teilId)) nachTeil.set(z.teilId, new Set());
        nachTeil.get(z.teilId)!.add(z.formIndex);
      }
      onChange(
        teile.map((t) => {
          const menge = nachTeil.get(t.id);
          if (!menge || menge.size === 0) return t;
          const [ldx, ldy] = weltZuTeilDelta(t, dx, dy);
          const bezuege = new Set(t.formen.filter((_, i) => menge.has(i)).map((f) => f.fid).filter(Boolean) as string[]);
          return {
            ...t,
            formen: t.formen.map((f, i) => (menge.has(i) ? formVerschieben3D(f, ldx, ldy, dz, !!f.bezug_fid && bezuege.has(f.bezug_fid)) : f)),
          };
        }),
      );
      return;
    }
    if (auswahlTeile.length > 1) {
      const menge = new Set(auswahlTeile);
      onChange(teile.map((t) => (menge.has(t.id) ? teilVerschieben3D(t, dx, dy, dz) : t)));
      return;
    }
    if (gruppeAktiv) {
      // Abhängige Formen innerhalb der Auswahl nicht doppelt verschieben
      const [ldx, ldy] = weltZuTeilDelta(teil, dx, dy);
      const gewaehlteFids = new Set(gruppe.map((i) => teil.formen[i]?.fid).filter(Boolean) as string[]);
      const abhaengigeFids = new Set(
        (teil.bedingungen ?? [])
          .filter((b) => gewaehlteFids.has(b.quelle) && gewaehlteFids.has(b.ziel) && (b.art === "mittig" || b.art === "abstand" || b.art === "randabstand"))
          .map((b) => b.ziel),
      );
      const menge = new Set(gruppe);
      formen(teil.formen.map((f, i) => {
        if (!menge.has(i)) return f;
        if (f.fid && abhaengigeFids.has(f.fid)) {
          return dz !== 0 ? formVerschieben3D(f, 0, 0, dz) : f;
        }
        return formVerschieben3D(f, ldx, ldy, dz, !!f.bezug_fid && gewaehlteFids.has(f.bezug_fid));
      }));
      return;
    }
    if (auswahl !== null && teil.formen[auswahl]) {
      const [ldx, ldy] = weltZuTeilDelta(teil, dx, dy);
      formen(teil.formen.map((f, i) => (i === auswahl ? formVerschieben3D(f, ldx, ldy, dz) : f)));
      return;
    }
    aendereTeil((t) => teilVerschieben3D(t, dx, dy, dz));
  }

  function zieleDrehen(dGrad: number) {
    if (!teil) return;
    if (auswahl !== null && teil.formen[auswahl]) {
      formen(teil.formen.map((f, i) => (i === auswahl ? formDrehen(f, dGrad) : f)));
      return;
    }
    aendereTeil((t) => ({ ...t, drehung: bereinigen((((t.drehung ?? 0) + dGrad) % 360 + 360) % 360) }));
  }

  function gruppiereAuswahl(gruppieren: boolean) {
    if (!teil) return;
    if (auswahlTeile.length > 1) {
      const menge = new Set(auswahlTeile);
      const gid = gruppieren ? `G_${Date.now()}` : "";
      onChange(teile.map((t) => (menge.has(t.id) ? { ...t, gruppe_id: gid } : t)));
      return;
    }
    if (gruppeAktiv) {
      const menge = new Set(gruppe);
      const gid = gruppieren ? `G_${Date.now()}` : undefined;
      formen(teil.formen.map((f, i) => (menge.has(i) ? { ...f, gruppe_id: gid } : f)));
    }
  }

  function boolescheOperation(op: "vereinigen" | "abziehen" | "schnittmenge") {
    if (!teil) return;
    setBoolFehler(null);
    const res = booleschKombinieren(teile, teil.id, auswahlTeile, gruppeAktiv ? gruppe : [], op);
    if (!res.ok) {
      setBoolFehler(res.fehler);
      return;
    }
    onChange(res.teile);
    setAktivId(res.basisId);
    setAuswahlTeile([]);
    setMehr([]);
    setAuswahl(res.auswahlIndex);
    setBoolVorschauOp(null);
    setBoolVorschauStatus(null);
  }

  async function starteBoolVorschau(op: "vereinigen" | "abziehen" | "schnittmenge") {
    if (!teil) return;
    setBoolFehler(null);
    const res = booleschKombinieren(teile, teil.id, auswahlTeile, gruppeAktiv ? gruppe : [], op);
    if (!res.ok) {
      setBoolFehler(res.fehler);
      setBoolVorschauOp(null);
      setBoolVorschauStatus(null);
      return;
    }
    setBoolVorschauOp(op);
    setBoolVorschauStatus({ laedt: true });
    try {
      const antwort = await api<{
        ok?: boolean;
        fehler?: string[];
        ohne_freecad?: boolean;
        netze?: Array<{ teil: string; volumen_mm3: number }>;
      }>("vorschau", {
        projekt: {
          eigene: res.teile.filter((t) => t.sichtbar !== false).map((t) => ({ ...t, formen: t.formen.filter((f) => f.sichtbar !== false) })),
          nur_eigene: true,
        },
        teilIds: [res.basisId],
      });
      const r = antwort.result;
      if (!antwort.ok || (r && !r.ok)) {
        const errText = Array.isArray(r?.fehler) ? r.fehler[0] : antwort.fehler;
        setBoolVorschauStatus({ laedt: false, ok: false, fehler: errText || "Ungültige boolesche Geometrie." });
      } else {
        const netz = r?.netze?.find((n) => n.teil === res.basisId);
        const volCm3 = netz ? bereinigen(netz.volumen_mm3 / 1000) : undefined;
        setBoolVorschauStatus({ laedt: false, ok: true, volumenCm3: r?.ohne_freecad ? undefined : volCm3 });
      }
    } catch (e) {
      setBoolVorschauStatus({ laedt: false, ok: false, fehler: (e as Error).message });
    }
  }

  function ausrichtenAnBezug(aktion: "mittig-xy" | "links" | "rechts" | "vorne" | "hinten" | "aufsetzen" | "daneben-rechts" | "daneben-hinten") {
    if (!teil || auswahl === null) return;
    const fMitId = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
    const ziel = fMitId[auswahl];
    const bezugIdx = ausrichtBezugIdx !== auswahl && fMitId[ausrichtBezugIdx] ? ausrichtBezugIdx : fMitId.findIndex((f, i) => i !== auswahl && !f.loch);
    const bezug = bezugIdx >= 0 ? fMitId[bezugIdx] : undefined;
    if (!ziel || !bezug) return;
    const [bx0, by0, bx1, by1] = formBox(bezug);
    const [zx0, zy0, zx1, zy1] = formBox(ziel);
    const abstand = Number(ausrichtAbstand.replace(",", ".")) || 0;
    const bezugHoch = formOberkante(bezug, teil.hoehe_mm);

    // Dauerhafte parametrische Abhängigkeit speichern, sofern gewählt und unterstützt
    if (ausrichtDauerhaft && (bezug.typ === "rechteck" || bezug.typ === "kreis") && (ziel.typ === "rechteck" || ziel.typ === "kreis") && bezug.fid && ziel.fid) {
      const rest = (teil.bedingungen || []).filter((r) => !(r.ziel === ziel.fid && (r.art === "mittig" || r.art === "abstand" || r.art === "randabstand")));
      let regel: Bedingung | null = null;
      if (aktion === "mittig-xy") regel = { art: "mittig", quelle: bezug.fid, ziel: ziel.fid };
      else if (aktion === "links") regel = { art: "randabstand", quelle: bezug.fid, ziel: ziel.fid, seite_x: "links", abstand_x: 0, seite_y: "frei", abstand_y: 0 };
      else if (aktion === "rechts") regel = { art: "randabstand", quelle: bezug.fid, ziel: ziel.fid, seite_x: "rechts", abstand_x: 0, seite_y: "frei", abstand_y: 0 };
      else if (aktion === "vorne") regel = { art: "randabstand", quelle: bezug.fid, ziel: ziel.fid, seite_x: "frei", abstand_x: 0, seite_y: "unten", abstand_y: 0 };
      else if (aktion === "hinten") regel = { art: "randabstand", quelle: bezug.fid, ziel: ziel.fid, seite_x: "frei", abstand_x: 0, seite_y: "oben", abstand_y: 0 };
      else if (aktion === "daneben-rechts") {
        const zielBreite = zx1 - zx0;
        regel = { art: "randabstand", quelle: bezug.fid, ziel: ziel.fid, seite_x: "rechts", abstand_x: -(abstand + zielBreite), seite_y: "frei", abstand_y: 0 };
      } else if (aktion === "daneben-hinten") {
        const zielTiefe = zy1 - zy0;
        regel = { art: "randabstand", quelle: bezug.fid, ziel: ziel.fid, seite_x: "frei", abstand_x: 0, seite_y: "oben", abstand_y: -(abstand + zielTiefe) };
      }
      if (regel) {
        aendereTeil((t) => ({ ...t, formen: fMitId, bedingungen: [...rest, regel!] }));
        return;
      }
    }

    let dx = 0;
    let dy = 0;
    let dz = 0;
    if (aktion === "mittig-xy") {
      dx = (bx0 + bx1) / 2 - (zx0 + zx1) / 2;
      dy = (by0 + by1) / 2 - (zy0 + zy1) / 2;
    } else if (aktion === "links") {
      dx = bx0 - zx0;
    } else if (aktion === "rechts") {
      dx = bx1 - zx1;
    } else if (aktion === "vorne") {
      dy = by0 - zy0;
    } else if (aktion === "hinten") {
      dy = by1 - zy1;
    } else if (aktion === "aufsetzen") {
      dz = bezugHoch - (ziel.z_mm ?? 0);
    } else if (aktion === "daneben-rechts") {
      dx = bx1 + abstand - zx0;
    } else if (aktion === "daneben-hinten") {
      dy = by1 + abstand - zy0;
    }
    const neuForm = formVerschieben3D(ziel, dx, dy, dz);
    formen(fMitId.map((f, i) => (i === auswahl ? neuForm : f)));
  }

  function taste(e: React.KeyboardEvent) {
    const imEingabefeld =
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement ||
      (e.target as HTMLElement | null)?.isContentEditable;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) wiederholen();
      else rueckgaengig();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      wiederholen();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      onSpeichern?.();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      dupliziereKontext();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !imEingabefeld && teil) {
      e.preventDefault();
      const alleIdx = teil.formen.map((_, i) => i);
      if (alleIdx.length === 1) {
        setMehr([]);
        setAuswahl(alleIdx[0]);
      } else if (alleIdx.length > 1) {
        setAuswahl(null);
        setMehr(alleIdx);
      }
      return;
    }
    if (e.key === "Escape") {
      if (masseEdit) {
        setMasseEdit(null);
        return;
      }
      setKontext(null);
      setTeilKontext(null);
      setUmbenennen(null);
      setTeilUmbenennen(null);
      setMehrOffen(false);
      if (werkzeug !== "wahl") {
        if (werkzeug === "kante_bearbeiten") {
          if (gewaehlteKanten.length > 0) {
            setGewaehlteKanten([]);
            return;
          }
          setBearbeiteKantenOpId(null);
        }
        if (werkzeug === "flaeche_skizze") setBearbeiteSeitenlochIdx(null);
        if (werkzeug === "stl_bereich") {
          setStlBereichBox(null);
          setStlAuswahlTris([]);
          setStlFlaechenGruppen([]);
          setStlPraeziseModus(false);
          setStlErsterPunkt(null);
          setStlMultiModus(false);
          setStlAusrichtenZiel(null);
          setStlBereichFehler(null);
          setStlVerschiebenAbstand(0);
          setStlUntermodus("auswaehlen");
        }
        setWerkzeug("wahl");
        abbrechen();
      } else {
        abbrechen();
        setAuswahl(null);
        setMehr([]);
        setAuswahlTeile([]);
        setFremdZiele([]);
      }
      return;
    }
    if (imEingabefeld) return;

    const tasteKlein = e.key.toLowerCase();
    if (tasteKlein === "v") {
      e.preventDefault();
      setWerkzeug("wahl");
      abbrechen();
      return;
    }
    if (tasteKlein === "g") {
      e.preventDefault();
      setWerkzeug("verschieben");
      abbrechen();
      return;
    }
    if (tasteKlein === "r") {
      e.preventDefault();
      setWerkzeug("drehen");
      abbrechen();
      return;
    }
    if (tasteKlein === "f") {
      e.preventDefault();
      einpassen();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && gruppeAktiv && teil) {
      const weg = new Set(gruppe);
      formen(teil.formen.filter((_, i) => !weg.has(i)));
      setMehr([]);
    }
    else if (e.key === "Enter" && werkzeug === "polygon") polygonFertig();
    else if ((e.key === "Delete" || e.key === "Backspace") && auswahl !== null && teil && punktAuswahl !== null && teil.formen[auswahl]?.typ === "polygon") {
      const f = teil.formen[auswahl];
      if (f.typ === "polygon" && f.punkte.length > 3) {
        formen(teil.formen.map((g, i) => (i === auswahl ? punktLoeschen(g, punktAuswahl) : g)));
        setPunktAuswahl(null);
      }
    } else if ((e.key === "Delete" || e.key === "Backspace") && auswahl !== null && teil) {
      formen(teil.formen.filter((_, i) => i !== auswahl));
      setAuswahl(null);
    }
  }

  /** Skaliert die gewählte Form. Würde ein Maß unter die geometrische Mindestgröße fallen, bleibt alles unverändert und eine Meldung erscheint. */
  function skaliere(faktor: number) {
    if (!teil || auswahl === null || !teil.formen[auswahl]) return;
    const fehler = skalierungFehler(teil.formen[auswahl], faktor);
    setSkalierMeldung(fehler ?? "");
    if (fehler) return;
    formen(teil.formen.map((f, i) => (i === auswahl ? skalierenForm(f, faktor) : f)));
  }

  function setzeFeld(index: number, patch: Record<string, number | boolean | string | undefined>) {
    if (!teil) return;
    let zusatz: Record<string, number | undefined> = {};
    const f0 = teil.formen[index];
    if (f0?.bezug_fid && f0.bezug_tiefe_mm !== undefined && ("z_mm" in patch || "h_mm" in patch)) {
      // Eine gekoppelte Bohrung (Tiefe von der Oberkante der Bezugsform, B9-02): Eine neue Starthöhe oder Werkzeughöhe wird zur neuen
      // Tiefe unter der Oberkante der Bezugsform und bleibt gekoppelt. Ein geleertes Feld löst die Kopplung, damit die Lücke sichtbar bleibt
      // (Pflichtfeld) und nicht durch die Kopplung still wieder gefüllt wird.
      const ref = teil.formen.find((x) => x.fid === f0.bezug_fid);
      const leer = ("z_mm" in patch && patch.z_mm === undefined) || ("h_mm" in patch && patch.h_mm === undefined);
      if (leer || !ref) zusatz = { bezug_fid: undefined as unknown as number, bezug_tiefe_mm: undefined };
      else {
        const [mx, my] = formMitte(f0);
        const oben = bohrungsOberkante(teil, ref, mx, my);
        const tiefe = typeof patch.z_mm === "number" ? oben - patch.z_mm : (patch.h_mm as number) - 1;
        zusatz = { bezug_tiefe_mm: Math.max(0, bereinigenFein(tiefe)) };
      }
    }
    formen(teil.formen.map((f, i) => (i === index ? ({ ...f, ...patch, ...zusatz } as Form) : f)), "tippen");
  }

  // Mit 3D-Drehung: Außenmaß aus den gedrehten Umrissen (Schätzung), sonst die gezeichneten Maße
  const mass3d = teil ? aussenmass3d(teil) : null;
  const maß = mass3d ? { breite: mass3d.breite, tiefe: mass3d.tiefe } : teil ? aussenmass(teil.formen, teil) : null;
  const massHoehe = mass3d ? mass3d.hoehe : teil ? gesamthoehe(teil) : 0;
  const gewaehlt = teil && auswahl !== null ? teil.formen[auswahl] : null;
  const material = (teil?.formen ?? []).map((f, i) => ({ f, i })).filter((x) => !x.f.loch);
  const loecher = (teil?.formen ?? []).map((f, i) => ({ f, i })).filter((x) => x.f.loch);
  const lochWarn = useMemo(() => (teil ? bohrungsWarnungen(teil.formen) : { indizes: [], meldungen: [] }), [teil]);
  const gridMinX = Math.floor(cam.x0 / 10) * 10;
  const gridMaxX = Math.ceil((cam.x0 + cam.w) / 10) * 10;
  const gridMinY = Math.floor(cam.y0 / 10) * 10;
  const gridMaxY = Math.ceil((cam.y0 + cam.h) / 10) * 10;

  useEffect(() => {
    if (werkzeug !== "stl_bereich") return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setStlBereichBox(null);
      setStlAuswahlTris([]);
      setStlFlaechenGruppen([]);
      setStlPraeziseModus(false);
      setStlErsterPunkt(null);
      setStlMultiModus(false);
      setStlAusrichtenZiel(null);
      setStlBereichFehler(null);
      setStlVerschiebenAbstand(0);
      setStlUntermodus("auswaehlen");
      setWerkzeug("wahl");
      abbrechen();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [werkzeug]);

  return (
    <div
      className={vollbild ? "zeichnen cad-workbench vollbild" : "zeichnen cad-workbench"}
      data-testid="zeichnen"
      tabIndex={0}
      onKeyDown={taste}
      style={{
        "--links-w": `${linksBreite}px`,
        "--rechts-w": `${rechtsBreite}px`,
        "--split-2d": String(splitAnteil),
        "--split-3d": String(1 - splitAnteil),
      } as React.CSSProperties}
    >
      <div ref={toolbarRef} className="workbench-toolbar" role="toolbar" aria-label="Arbeitsbereich">
        <div className="ansicht-schalter" role="group" aria-label="Ansichtsmodus">
          <button type="button" className={ansichtModus === "3d" ? "aktiv" : ""} data-testid="ansicht-modus-3d" onClick={() => setAnsichtModus("3d")}>3D</button>
          <button type="button" className={ansichtModus === "split" ? "aktiv" : ""} data-testid="ansicht-modus-split" onClick={() => setAnsichtModus("split")}>Geteilt</button>
          <button type="button" className={ansichtModus === "2d" ? "aktiv" : ""} data-testid="ansicht-modus-2d" onClick={() => {
            formMassZugAbbrechen();
            setAnsichtModus("2d");
          }}>2D</button>
        </div>
        <div className="toolbar-gruppe" role="group" aria-label="Transformationswerkzeuge">
          {[
            { id: "wahl" as const, titel: "Auswählen", icon: <IconAuswahl size={17} />, hilfe: "Körper auswählen (V)" },
            { id: "verschieben" as const, titel: "Verschieben", icon: <IconVerschieben size={17} />, hilfe: "Ausgewählten Körper in 3D/2D verschieben (G)" },
            { id: "drehen" as const, titel: "Drehen", icon: <IconDrehen size={17} />, hilfe: "Ausgewählten Körper drehen (R)" },
          ].map((w) => (
            <button
              key={w.id}
              type="button"
              className={`toolbar-icon-btn${werkzeug === w.id ? " aktiv" : ""}`}
              data-testid={`werkzeug-${w.id}`}
              title={w.hilfe}
              onClick={() => { setWerkzeug(w.id); abbrechen(); }}
            >
              {w.icon}
              <span>{w.titel}</span>
            </button>
          ))}
          <button
            type="button"
            className="toolbar-icon-btn"
            data-testid="werkzeug-duplizieren"
            disabled={!teil}
            title="Ausgewählten Grundkörper oder Bauteil duplizieren (Strg+D)"
            onClick={dupliziereKontext}
          >
            <IconDuplizieren size={17} /><span>Duplizieren</span>
          </button>
          {teil?.mesh_stl && (
            <button
              type="button"
              className={`toolbar-icon-btn${werkzeug === "stl_bereich" ? " aktiv" : ""}`}
              data-testid="werkzeug-stl_bereich"
              title="Einen Bereich des STL-Modells in 3D auswählen und verbreitern/verlängern"
              onClick={() => {
                if (werkzeug === "stl_bereich") {
                  setStlBereichBox(null);
                  setWerkzeug("wahl");
                } else {
                  const mb = meshStlBox(teil);
                  if (mb) {
                    setStlBereichBox({
                      min: [bereinigen(mb[3] * 0.65), 0, 0],
                      max: [bereinigen(mb[3]), bereinigen(mb[4]), bereinigen(mb[5])],
                    });
                  }
                  setWerkzeug("stl_bereich");
                  abbrechen();
                }
              }}
            >
              <span>Bereich bearbeiten</span>
            </button>
          )}
        </div>
        <div className="toolbar-gruppe" role="group" aria-label="Konstruktionswerkzeuge">
          {[
            { id: "rechteck" as const, titel: "Quader", icon: <IconQuader size={17} />, hilfe: "Platte / Quader zeichnen" },
            { id: "kreis" as const, titel: "Zylinder", icon: <IconZylinder size={17} />, hilfe: "Zylinder / Kreis zeichnen" },
            { id: "bohrung" as const, titel: "Bohrung", icon: <IconBohrung size={17} />, hilfe: "Bohrung auf Fläche setzen" },
            { id: "flaeche_skizze" as const, titel: "Auf Fläche", icon: <IconQuader size={17} />, hilfe: "Auf 3D-Fläche zeichnen (Aufbauen / Ausschneiden)" },
            { id: "skizze" as const, titel: "Skizze", icon: <IconVieleck size={17} />, hilfe: "Freie Skizze mit Linien, Bögen und Bedingungen" },
            { id: "kante_bearbeiten" as const, titel: "Kanten", icon: <IconKante size={17} />, hilfe: "Einzelne Kanten verrunden oder fasen" },
            { id: "lochkreis" as const, titel: "Lochkreis", icon: <IconLochkreis size={17} />, hilfe: "Kreisförmiges Bohrmuster" },
            ...(toolbarKompakt ? [] : [
              { id: "langloch" as const, titel: "Langloch", icon: <IconLangloch size={17} />, hilfe: "Langloch / Nut" },
              { id: "polygon" as const, titel: "Vieleck", icon: <IconVieleck size={17} />, hilfe: "Freies Vieleck" },
              { id: "text" as const, titel: "Text", icon: <IconText size={17} />, hilfe: "Beschriftung" },
            ]),
          ].map((w) => (
            <button
              key={w.id}
              type="button"
              className={`toolbar-icon-btn${werkzeug === w.id ? " aktiv" : ""}`}
              data-testid={`werkzeug-${w.id}`}
              disabled={Boolean(teil?.mesh_stl)}
              title={teil?.mesh_stl ? "Bei importierten STL-Modellen nicht verfügbar – nutzen Sie Verschieben, Drehen, Skalieren oder Duplizieren." : w.hilfe}
              onClick={() => { setWerkzeug(w.id); abbrechen(); }}
            >
              {w.icon}
              <span>{w.titel}</span>
            </button>
          ))}
        </div>
        <button type="button" className="toolbar-icon-btn" data-testid="ansicht-einpassen" onClick={() => einpassen()} title="Gesamtes Bauteil einpassen (F)">
          <IconEinpassen size={15} /><span>Einpassen</span>
        </button>
        <button type="button" className="toolbar-icon-btn" data-testid="rueckgaengig" disabled={historie.current.vergangen.length === 0} onClick={rueckgaengig} title="Rückgängig (Strg+Z)">
          <IconUndo size={15} /><span>Rückgängig</span>
        </button>
        <button type="button" className="toolbar-icon-btn" data-testid="wiederholen" disabled={historie.current.zukunft.length === 0} onClick={wiederholen} title="Wiederholen (Strg+Y)">
          <IconRedo size={15} /><span>Wiederholen</span>
        </button>
        {!toolbarKompakt && (
          <>
            <label className="check">
              <input type="checkbox" data-testid="loch-modus" checked={loch} onChange={(e) => setLoch(e.target.checked)} />
              Als Loch
            </label>
            <label className="check">
              <input type="checkbox" data-testid="fang-an" checked={fangAn} onChange={(e) => setFangAn(e.target.checked)} />
              Einrasten
            </label>
            <label className="check">
              <input type="checkbox" data-testid="masse-an" checked={masseAn} onChange={(e) => setMasseAn(e.target.checked)} />
              Maße
            </label>
            <label className="check">
              Raster
              <select value={raster} onChange={(e) => setRaster(Number(e.target.value))}>
                {RASTER_AUSWAHL.map((r) => (
                  <option key={r} value={r}>{r} mm</option>
                ))}
              </select>
            </label>
            <button type="button" className="toolbar-icon-btn" data-testid="vollbild-an" onClick={() => setVollbild((v) => !v)} title="Vollbild umschalten">
              <IconVollbild size={15} /><span>{vollbild ? "Normal" : "Vollbild"}</span>
            </button>
          </>
        )}
        {toolbarKompakt && (
          <div className="toolbar-mehr-wrap">
            <button
              type="button"
              className={`toolbar-icon-btn${mehrMenuOffen ? " aktiv" : ""}`}
              data-testid="toolbar-mehr-knopf"
              aria-expanded={mehrMenuOffen}
              onClick={() => setMehrMenuOffen((o) => !o)}
            >
              <span>Mehr ▾</span>
            </button>
            {mehrMenuOffen && (
              <div className="toolbar-mehr-menu" data-testid="toolbar-mehr-menu">
                <p className="toolbar-mehr-titel">Weitere Formen</p>
                {[
                  { id: "langloch" as const, titel: "Langloch", icon: <IconLangloch size={16} /> },
                  { id: "polygon" as const, titel: "Vieleck", icon: <IconVieleck size={16} /> },
                  { id: "text" as const, titel: "Text", icon: <IconText size={16} /> },
                ].map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`toolbar-icon-btn${werkzeug === w.id ? " aktiv" : ""}`}
                    data-testid={`werkzeug-${w.id}`}
                    disabled={Boolean(teil?.mesh_stl)}
                    title={teil?.mesh_stl ? "Bei importierten STL-Modellen nicht verfügbar – nutzen Sie Verschieben, Drehen, Skalieren oder Duplizieren." : undefined}
                    onClick={() => { setWerkzeug(w.id); abbrechen(); setMehrMenuOffen(false); }}
                  >
                    {w.icon}<span>{w.titel}</span>
                  </button>
                ))}
                <p className="toolbar-mehr-titel">Hilfsmittel &amp; Ansicht</p>
                <label className="check">
                  <input type="checkbox" data-testid="loch-modus" checked={loch} onChange={(e) => setLoch(e.target.checked)} />
                  Als Loch
                </label>
                <label className="check">
                  <input type="checkbox" data-testid="fang-an" checked={fangAn} onChange={(e) => setFangAn(e.target.checked)} />
                  Einrasten
                </label>
                <label className="check">
                  <input type="checkbox" data-testid="masse-an" checked={masseAn} onChange={(e) => setMasseAn(e.target.checked)} />
                  Maße
                </label>
                <label className="check">
                  Raster
                  <select value={raster} onChange={(e) => setRaster(Number(e.target.value))}>
                    {RASTER_AUSWAHL.map((r) => (
                      <option key={r} value={r}>{r} mm</option>
                    ))}
                  </select>
                </label>
                <button type="button" className="toolbar-icon-btn" data-testid="vollbild-an" onClick={() => { setVollbild((v) => !v); setMehrMenuOffen(false); }}>
                  <IconVollbild size={15} /><span>{vollbild ? "Normal" : "Vollbild"}</span>
                </button>
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          className={`toolbar-icon-btn${importOffen ? " aktiv" : ""}`}
          data-testid="workbench-import-knopf"
          title="STL-, SVG- oder DXF-Datei importieren"
          onClick={() => {
            setLinksZu(false);
            setImportOffen(true);
            setTimeout(() => importDetailsRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }), 0);
          }}
        >
          <span>Import (STL/SVG/DXF)</span>
        </button>
        {onSpeichern && (
          <button type="button" className="toolbar-icon-btn" data-testid="workbench-speichern" onClick={onSpeichern} title="Speichern (Strg+S)">
            <IconSpeichern size={15} /><span>Speichern</span>
          </button>
        )}
        {onWeiter && (
          <button
            type="button"
            className="primaer toolbar-icon-btn"
            data-testid="weiter-export"
            style={{ marginLeft: "auto", flexShrink: 0 }}
            onClick={() => onWeiter({ aktivTeilId: teil?.id ?? "", teilIds: auswahlTeile.length > 0 ? auswahlTeile : teile.filter((t) => t.sichtbar !== false).map((t) => t.id) })}
          >
            <IconExport size={17} /><span>Exportieren</span>
          </button>
        )}
      </div>

      <div className="workbench-koerper">
      <aside className={`teileliste workbench-links${linksZu ? " eingeklappt" : ""}`}>
        <div className="panel-kopf">
          {!linksZu && <h2>Objektstruktur</h2>}
          <button
            type="button"
            className="klapp-knopf"
            data-testid="links-klappen"
            title={linksZu ? "Objektstruktur einblenden" : "Objektstruktur einklappen"}
            onClick={() => setLinksZu((z) => !z)}
          >
            {linksZu ? "▶" : "◀"}
          </button>
        </div>
        {!linksZu && (
          <>
        {werkzeug === "polygon" && polyPunkte.length >= 3 && (
          <button type="button" className="primaer" style={{ marginBottom: "0.5rem", width: "100%" }} onClick={polygonFertig}>Vieleck fertig</button>
        )}
        <h2>Projekt: {projektName}</h2>
        <div className="knopfzeile" style={{ marginBottom: "0.4rem" }}>
          <button
            type="button"
            data-testid="teil-neu"
            onClick={() => {
              const neu = neuesTeil(teile);
              onChange([...teile, neu]);
              setAktivId(neu.id);
              setAuswahl(null);
              setAuswahlTeile([]);
              abbrechen();
            }}
          >
            + Bauteil
          </button>
          {teil && (
            <button
              type="button"
              data-testid="teil-loeschen"
              onClick={() => {
                const rest = teile.filter((t) => t.id !== teil.id);
                onChange(rest);
                setAktivId(rest[0]?.id ?? "");
                setAuswahl(null);
                setAuswahlTeile([]);
              }}
            >
              Löschen
            </button>
          )}
        </div>
        <ul>
          {teile.map((t) => {
            const istAktiv = t.id === teil?.id;
            const istMulti = auswahlTeile.includes(t.id);
            const offen = !eingeklapptTeile[t.id];
            const sichtbar = t.sichtbar !== false;
            return (
              <li key={t.id}>
                <div className="baum-zeile">
                  <button
                    type="button"
                    className="baum-klapp"
                    aria-label={`${t.name} auf-/zuklappen`}
                    onClick={() => setEingeklapptTeile((alt) => ({ ...alt, [t.id]: !alt[t.id] }))}
                  >
                    {offen ? "▼" : "▶"}
                  </button>
                  {teilUmbenennen?.id === t.id ? (
                    <input
                      className="baum-umbenennen"
                      data-testid={`teil-umbenennen-${t.id}`}
                      autoFocus
                      value={teilUmbenennen.text}
                      onChange={(e) => setTeilUmbenennen({ id: t.id, text: e.target.value })}
                      onBlur={() => {
                        onChange(teile.map((x) => (x.id === t.id ? { ...x, name: teilUmbenennen.text.trim() || x.name } : x)));
                        setTeilUmbenennen(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          onChange(teile.map((x) => (x.id === t.id ? { ...x, name: teilUmbenennen.text.trim() || x.name } : x)));
                          setTeilUmbenennen(null);
                        } else if (e.key === "Escape") {
                          setTeilUmbenennen(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      title={`${t.id} · ${t.name}`}
                      className={`${istAktiv || istMulti ? "aktiv" : ""}${!sichtbar ? " versteckt" : ""}`}
                      onDoubleClick={() => setTeilUmbenennen({ id: t.id, text: t.name })}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setAktivId(t.id);
                        setAuswahl(null);
                        setTeilKontext({ id: t.id, x: e.clientX, y: e.clientY });
                      }}
                      onClick={(e) => {
                        setTeilKontext(null);
                        setFremdZiele([]);
                        if (e.ctrlKey || e.metaKey) {
                          const basis = auswahlTeile.length > 0 ? auswahlTeile : teil ? [teil.id] : [];
                          const neu = basis.includes(t.id) ? basis.filter((x) => x !== t.id) : [...basis, t.id];
                          setAuswahlTeile(neu);
                          if (neu.length > 0) setAktivId(neu[0]);
                          setAuswahl(null);
                          setMehr([]);
                        } else {
                          setAuswahlTeile([]);
                          setAktivId(t.id);
                          setAuswahl(null);
                          setMehr([]);
                          abbrechen();
                        }
                      }}
                    >
                      <span className="baum-text">{t.id} · {t.name}{t.gruppe_id ? " [G]" : ""}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="baum-auge"
                    data-testid={`teil-sichtbar-${t.id}`}
                    title={sichtbar ? "Bauteil ausblenden" : "Bauteil einblenden"}
                    onClick={() => onChange(teile.map((x) => (x.id === t.id ? { ...x, sichtbar: !sichtbar } : x)))}
                  >
                    {sichtbar ? "👁" : "◌"}
                  </button>
                </div>
                {offen && !istAktiv && t.formen.length > 0 && (
                  <ul className="baum-unterliste">
                    {t.formen.map((f, fi) => {
                      const istFremdAktiv = fremdZiele.some((z) => z.teilId === t.id && z.formIndex === fi);
                      return (
                      <li key={fi}>
                        <button
                          type="button"
                          className={istFremdAktiv ? "aktiv" : ""}
                          title={formAnzeigename(f, fi, t.formen)}
                          onClick={(e) => {
                            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                              const aktuelle = fremdZiele.length > 0
                                ? fremdZiele
                                : auswahl !== null && teil
                                  ? [{ teilId: teil.id, formIndex: auswahl }]
                                  : gruppe.map((i) => ({ teilId: teil?.id ?? "", formIndex: i }));
                              const existiert = aktuelle.some((z) => z.teilId === t.id && z.formIndex === fi);
                              const neu = existiert
                                ? aktuelle.filter((z) => !(z.teilId === t.id && z.formIndex === fi))
                                : [...aktuelle, { teilId: t.id, formIndex: fi }];
                              setAuswahlTeile([]);
                              setAuswahl(null);
                              setMehr([]);
                              setFremdZiele(neu);
                            } else {
                              setFremdZiele([]);
                              setAktivId(t.id);
                              setAuswahlTeile([]);
                              setMehr([]);
                              setAuswahl(fi);
                            }
                          }}
                        >
                          <span className="baum-icon">{formSymbol(f)}</span>
                          <span className="baum-text">{formAnzeigename(f, fi, t.formen)}</span>
                        </button>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {teilKontext && (
          <div
            className="baum-kontext"
            data-testid="teil-kontext"
            style={{ top: teilKontext.y, left: teilKontext.x }}
            onMouseLeave={() => setTeilKontext(null)}
          >
            <button type="button" onClick={() => { setAktivId(teilKontext.id); setAuswahl(null); setWerkzeug("verschieben"); setTeilKontext(null); }}>Bauteil verschieben</button>
            <button type="button" onClick={() => { const t = teile.find((x) => x.id === teilKontext.id); if (t) dupliziereTeil(t); setTeilKontext(null); }}>Bauteil duplizieren</button>
            <button type="button" onClick={() => { const t = teile.find((x) => x.id === teilKontext.id); if (t) setTeilUmbenennen({ id: t.id, text: t.name }); setTeilKontext(null); }}>Umbenennen</button>
            <button type="button" onClick={() => { const rest = teile.filter((x) => x.id !== teilKontext.id); onChange(rest); setAktivId(rest[0]?.id ?? ""); setAuswahl(null); setTeilKontext(null); }}>Löschen</button>
          </div>
        )}
        <div className="baum-kopf-zeile">
          <h2>{teil?.mesh_stl ? `STL-Modell (${teil.mesh_stl.dreiecke})` : `Formen (${teil?.formen.length ?? 0})`}</h2>
          {teil && teil.formen.length > 1 && (
            <div className="knopfzeile">
              <button
                type="button"
                className="mini-knopf"
                data-testid="alle-waehlen"
                title="Alle Formen dieses Bauteils auswählen"
                onClick={() => { setFremdZiele([]); setAuswahl(null); setMehr(teil.formen.map((_, i) => i)); }}
              >
                Alle
              </button>
              {(gruppeAktiv || auswahl !== null || fremdZiele.length > 0) && (
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid="auswahl-aufheben"
                  onClick={() => { setFremdZiele([]); setAuswahl(null); setMehr([]); setAuswahlTeile([]); }}
                >
                  Keine
                </button>
              )}
            </div>
          )}
        </div>
        {teil && teil.mesh_stl && (
          <ol className="formliste" data-testid="stl-baum-eintrag">
            <li className="aktiv">
              <button type="button" className="aktiv" onClick={() => setAuswahl(null)}>
                <span className="baum-icon">📦</span>
                <span className="baum-text">{teil.mesh_stl.dateiname ?? teil.name}</span>
              </button>
            </li>
          </ol>
        )}
        {teil && !teil.mesh_stl && teil.formen.length === 0 && <p className="leise">Noch keine Formen.</p>}
        {teil && teil.formen.some(istBestandsmass) && (
          <p className="leise" role="note" data-testid="bestand-hinweis">
            Dieses Bauteil enthält ein Bestandsmaß unterhalb der aktuellen Mindestgröße ({teil.formen.map((f, i) => (istBestandsmass(f) ? i + 1 : 0)).filter(Boolean).map((n) => `Form ${n}`).join(", ")}). Es bleibt zur Abwärtskompatibilität gültig; neue Eingaben müssen mindestens 0,05 mm betragen.
          </p>
        )}
        {teil && (
          <ol className="formliste" data-testid="formliste">
            {teil.formen.map((f, i) => {
              const fSichtbar = f.sichtbar !== false;
              const nameVoll = formAnzeigename(f, i, teil.formen);
              return (
                <li
                  key={i}
                  className={`${i === auswahl || (gruppeAktiv && gruppe.includes(i)) ? "aktiv" : ""}${fehlerFormen.has(i + 1) ? " fehlerhaft" : ""}`}
                  data-fehlerhaft={fehlerFormen.has(i + 1) ? "true" : undefined}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setAuswahl(i);
                    setMehr([]);
                    setKontext({ index: i, x: e.clientX, y: e.clientY });
                  }}
                >
                  {umbenennen?.index === i ? (
                    <input
                      className="baum-umbenennen"
                      data-testid={`form-umbenennen-${i}`}
                      autoFocus
                      value={umbenennen.text}
                      onChange={(e) => setUmbenennen({ index: i, text: e.target.value })}
                      onBlur={() => {
                        setzeFeld(i, { name: umbenennen.text.trim() || undefined });
                        setUmbenennen(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          setzeFeld(i, { name: umbenennen.text.trim() || undefined });
                          setUmbenennen(null);
                        } else if (e.key === "Escape") {
                          setUmbenennen(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      title={nameVoll}
                      className={!fSichtbar ? "versteckt" : undefined}
                      onDoubleClick={() => setUmbenennen({ index: i, text: nameVoll })}
                      onClick={(e) => {
                        setKontext(null);
                        setAuswahlTeile([]);
                        if (werkzeug !== "verschieben" && werkzeug !== "drehen") setWerkzeug("wahl");
                        if (e.shiftKey || e.ctrlKey || e.metaKey) {
                          const basis = auswahl !== null ? [auswahl] : gruppe;
                          const neu = basis.includes(i) ? basis.filter((k) => k !== i) : [...basis, i];
                          if (neu.length === 1) { setMehr([]); setAuswahl(neu[0]); } else { setAuswahl(null); setMehr(neu); }
                        } else {
                          setMehr([]);
                          setAuswahl(i);
                        }
                      }}
                    >
                      <span className="baum-icon">{formSymbol(f)}</span>
                      <span className="baum-text">{nameVoll}{istGedreht3d(f) && " ↻"}</span>
                      {f.gruppe_id ? " [G]" : ""}
                      {(teil.bedingungen ?? []).some((b) => b.ziel === f.fid) ? " 🔗" : ""}
                    </button>
                  )}
                  {fehlerFormen.has(i + 1) && (
                    <>
                      <span className="baum-fehler" role="img" aria-label="Fehlerhafte Operation" title={status3d.fehlerText} data-testid={`form-fehler-${i}`}>
                        ⚠
                      </span>
                      {f.aktiv !== false && (
                        <button
                          type="button"
                          data-testid={`form-ausschalten-${i}`}
                          title="Diese Operation ausschalten, ohne sie zu löschen"
                          onClick={() => setzeFeld(i, { aktiv: false })}
                        >
                          Ausschalten
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    className="baum-auge"
                    data-testid={`form-sichtbar-${i}`}
                    title={fSichtbar ? "Form ausblenden" : "Form einblenden"}
                    onClick={() => setzeFeld(i, { sichtbar: !fSichtbar })}
                  >
                    {fSichtbar ? "👁" : "◌"}
                  </button>
                  {i > 0 && (
                    <button
                      type="button"
                      aria-label={`Form ${i + 1} nach oben`}
                      title="Reihenfolge nach oben"
                      onClick={() => {
                        const neu = [...teil.formen];
                        [neu[i - 1], neu[i]] = [neu[i], neu[i - 1]];
                        formen(neu);
                        if (auswahl === i) setAuswahl(i - 1);
                        else if (auswahl === i - 1) setAuswahl(i);
                      }}
                    >
                      ↑
                    </button>
                  )}
                  {i < teil.formen.length - 1 && (
                    <button
                      type="button"
                      aria-label={`Form ${i + 1} nach unten`}
                      title="Reihenfolge nach unten"
                      onClick={() => {
                        const neu = [...teil.formen];
                        [neu[i], neu[i + 1]] = [neu[i + 1], neu[i]];
                        formen(neu);
                        if (auswahl === i) setAuswahl(i + 1);
                        else if (auswahl === i + 1) setAuswahl(i);
                      }}
                    >
                      ↓
                    </button>
                  )}
                  <button type="button" aria-label={`Form ${i + 1} löschen`} onClick={() => { formen(teil.formen.filter((_, j) => j !== i)); setAuswahl(null); }}>
                    ×
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {kontext && teil.formen[kontext.index] && (
          <div
            className="baum-kontext"
            data-testid="baum-kontext"
            style={{ top: kontext.y, left: kontext.x }}
            onMouseLeave={() => setKontext(null)}
          >
            <button type="button" onClick={() => { setAuswahl(kontext.index); setWerkzeug("wahl"); setKontext(null); }}>Bearbeiten</button>
            <button type="button" onClick={() => { setAuswahl(kontext.index); setWerkzeug("verschieben"); setKontext(null); }}>Verschieben</button>
            <button type="button" onClick={() => { dupliziereAuswahl(kontext.index); setKontext(null); }}>Duplizieren</button>
            <button type="button" onClick={() => { setUmbenennen({ index: kontext.index, text: formAnzeigename(teil.formen[kontext.index], kontext.index, teil.formen) }); setKontext(null); }}>Umbenennen</button>
            <button type="button" onClick={() => { formen(teil.formen.filter((_, j) => j !== kontext.index)); setAuswahl(null); setKontext(null); }}>Löschen</button>
          </div>
        )}
        <label style={{ marginTop: "0.5rem" }}>
          Aus Vorlage
          <select
            data-testid="vorlage"
            value=""
            onChange={(e) => {
              const eigene = e.target.value.startsWith("v:") ? meineVorlagen.find((m) => "v:" + m.id === e.target.value) : undefined;
              const vorlage = eigene ? undefined : VORLAGEN.find((v) => v.id === e.target.value);
              if (!vorlage && !eigene) return;
              einsetzen(
                eigene
                  ? { ...teilVonServer({ ...eigene.teil, id: "E" }), platziert: false, x_mm: 0, y_mm: 0, drehung: 0 }
                  : vorlage!.erzeuge(),
              );
            }}
          >
            <option value="">Vorlage wählen …</option>
            <optgroup label="Mitgelieferte Vorlagen">
              {VORLAGEN.map((v) => (
                <option key={v.id} value={v.id} title={v.text}>
                  {v.name}
                </option>
              ))}
            </optgroup>
            {meineVorlagen.length > 0 && (
              <optgroup label="Meine Vorlagen">
                {meineVorlagen.map((m) => (
                  <option key={m.id} value={"v:" + m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <details
          ref={importDetailsRef}
          className="erweitert-box"
          style={{ marginTop: "0.5rem" }}
          open={importOffen}
          onToggle={(e) => setImportOffen((e.target as HTMLDetailsElement).open)}
        >
          <summary>Import &amp; eigene Vorlagen</summary>
          <ImportPanel onEinfuegen={einsetzen} />
          {onVorlageSpeichern && teil && (
            <div className="vorlage-speichern" data-testid="vorlage-speichern">
              <label>
                Dieses Teil als Vorlage speichern
                <input
                  data-testid="vorlage-name"
                  value={vorlagenName}
                  placeholder="Name der Vorlage"
                  maxLength={60}
                  onChange={(e) => setVorlagenName(e.target.value)}
                />
              </label>
              <button
                type="button"
                data-testid="vorlage-sichern"
                disabled={!vorlagenName.trim()}
                onClick={async () => {
                  const fehlerText = await onVorlageSpeichern(vorlagenName, teil);
                  setVorlagenMeldung(fehlerText ?? `„${vorlagenName.trim()}“ gespeichert.`);
                  if (!fehlerText) setVorlagenName("");
                }}
              >
                Als Vorlage speichern
              </button>
              {vorlagenMeldung && <p className="leise" data-testid="vorlage-meldung">{vorlagenMeldung}</p>}
            </div>
          )}
          {meineVorlagen.length > 0 && onVorlageLoeschen && (
            <div className="meine-vorlagen">
              <ul>
                {meineVorlagen.map((m) => (
                  <li key={m.id}>
                    <span>{m.name}</span>
                    <button type="button" aria-label={`Vorlage ${m.name} löschen`} data-testid={`vorlage-loeschen-${m.id}`} onClick={() => onVorlageLoeschen(m.id)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </details>
          </>
        )}
      </aside>
      {!linksZu && <div className="resizer-v" data-testid="resizer-links" title="Breite anpassen" onPointerDown={(e) => starteTeiler("links", e)} />}

      {!teil && <p className="leise">Noch kein Teil. „Neues Teil“ anlegen und zeichnen.</p>}

      {teil && (
        <>
          <div className="workbench-mitte-wrap">
            <GrundkoerperLeiste
              teil={teil}
              auswahl={auswahl}
              onAnwenden={(neu, idx) => {
                onChange(teile.map((t) => (t.id === teil.id ? neu : t)));
                setWerkzeug("wahl");
                setAuswahl(idx);
                einpassen(neu);
              }}
            />
            {((werkzeug === "langloch" || werkzeug === "polygon" || werkzeug === "text") && ansichtModus === "3d") ? (
              <div className="bedienhinweis" data-testid="werkzeug-bedienhinweis">
                <span>Dieses Werkzeug benötigt die 2D- oder geteilte Ansicht.</span>
                <button type="button" className="mini-knopf" data-testid="hinweis-zu-2d" onClick={() => setAnsichtModus("split")}>
                  Geteilte Ansicht öffnen
                </button>
              </div>
            ) : (werkzeug === "verschieben" || werkzeug === "drehen") && auswahl === null && mehr.length === 0 && !teil.mesh_stl ? (
              <div className="bedienhinweis" data-testid="werkzeug-bedienhinweis">
                <span>Zuerst ein Bauteil oder eine Form in der 3D-/2D-Ansicht auswählen.</span>
              </div>
            ) : werkzeug === "bohrung" ? (
              <div className="bedienhinweis" data-testid="werkzeug-bedienhinweis">
                <span>Klicke auf eine Fläche im 3D-Modell oder passe die Bohrmaße rechts an.</span>
              </div>
            ) : werkzeug === "flaeche_skizze" ? (
              <div className="bedienhinweis" data-testid="werkzeug-bedienhinweis">
                <span>Klicke eine ebene Fläche am 3D-Modell an und wähle Aufbauen oder Ausschneiden.</span>
              </div>
            ) : werkzeug === "kante_bearbeiten" ? (
              <div className="bedienhinweis" data-testid="werkzeug-bedienhinweis">
                <span>Klicke Kanten am 3D-Modell an (Mehrfachauswahl möglich) und wähle Verrunden oder Fase. Escape hebt Auswahl auf.</span>
              </div>
            ) : werkzeug === "stl_bereich" && stlAuswahlTris.length === 0 ? (
              <div className="bedienhinweis" data-testid="werkzeug-bedienhinweis">
                <span>Klicke auf eine Fläche am STL-Modell, um den Bereich auszuwählen.</span>
              </div>
            ) : null}
          <div className={`zeichenflaeche workbench-mitte modus-${ansichtModus}`}>
            {ansichtModus !== "3d" && (
              <div className="flaeche-2d">
                {werkzeug === "langloch" && (
                  <label className="check">
                    Langloch-Breite (mm)
                    <input data-testid="langloch-breite" inputMode="decimal" size={4} value={String(langlochBreite)} onChange={(e) => { const z = Number(e.target.value.replace(",", ".")); if (Number.isFinite(z)) setLanglochBreite(z); }} />
                  </label>
                )}
                {werkzeug === "text" && (
                  <div className="knopfzeile">
                    <label className="check">Text <input data-testid="text-neu" size={14} maxLength={40} value={textEingabe} onChange={(e) => setTextEingabe(e.target.value)} /></label>
                    <label className="check">Höhe (mm) <input data-testid="text-neu-hoehe" inputMode="decimal" size={4} value={String(schriftHoehe)} onChange={(e) => { const z = Number(e.target.value.replace(",", ".")); if (Number.isFinite(z)) setSchriftHoehe(z); }} /></label>
                    <select data-testid="text-neu-art" value={textArt} onChange={(e) => setTextArt(e.target.value as "erhaben" | "vertieft")}>
                      <option value="erhaben">erhaben</option>
                      <option value="vertieft">vertieft</option>
                    </select>
                    <label className="check">Tiefe (mm) <input data-testid="text-neu-tiefe" inputMode="decimal" size={4} value={String(textTiefe)} onChange={(e) => { const z = Number(e.target.value.replace(",", ".")); if (Number.isFinite(z)) setTextTiefe(z); }} /></label>
                  </div>
                )}
                <div className="svg-wrap">
                  {masseEdit && (
                    <input
                      data-testid="masse-eingabe"
                      className="masse-eingabe"
                      autoFocus
                      inputMode="decimal"
                      value={masseEdit.text}
                      aria-label="Neues Maß in Millimetern"
                      style={masseEingabePosition(svgRef.current, masseEdit.x, -masseEdit.y)}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setMasseEdit({ ...masseEdit, text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setMasseEdit(null);
                        if (e.key === "Enter") {
                          const form = teil.formen[masseEdit.index];
                          const neu = form ? masseSetzen(form, masseEdit.feld, masseEdit.text) : null;
                          if (neu) {
                            const aktualisiert = teil.formen.map((f, i) => (i === masseEdit.index ? neu : f));
                            formen(aktualisiert);
                            setMasseEdit(null);
                            einpassen({ ...teil, formen: aktualisiert });
                          }
                        }
                      }}
                      onBlur={() => setMasseEdit(null)}
                    />
                  )}
                  <svg
                    ref={svgRef}
                    data-testid="zeichenblatt"
                    viewBox={`${cam.x0} ${-(cam.y0 + cam.h)} ${cam.w} ${cam.h}`}
                    tabIndex={0}
                    onPointerDown={runter}
                    onPointerMove={bewegt}
                    onPointerUp={hoch}
                    onWheel={radZoom}
                    onKeyDown={taste}
                    style={{ touchAction: "none", width: "100%", height: "100%", background: "var(--canvas-bg)", border: "1px solid var(--linie)", borderRadius: 8 }}
                  >
                    <defs>
                      <mask id={`m${maskenId}`} maskUnits="userSpaceOnUse" x={cam.x0} y={cam.y0} width={cam.w} height={cam.h}>
                        <rect x={cam.x0} y={cam.y0} width={cam.w} height={cam.h} fill="#fff" />
                        <g fill="#000">{loecher.map(({ f, i }) => (<g key={i}>{formElement(f)}</g>))}</g>
                      </mask>
                    </defs>
                    {Array.from({ length: Math.max(0, Math.round((gridMaxX - gridMinX) / 10) + 1) }, (_, idx) => {
                      const gx = gridMinX + idx * 10;
                      return <line key={`v${gx}`} x1={gx} y1={-(cam.y0 + cam.h)} x2={gx} y2={-cam.y0} stroke={gx % 50 === 0 ? "var(--grid-major)" : "var(--grid-minor)"} strokeWidth={gx % 50 === 0 ? cam.w / 320 : cam.w / 500} />;
                    })}
                    {Array.from({ length: Math.max(0, Math.round((gridMaxY - gridMinY) / 10) + 1) }, (_, idx) => {
                      const gy = gridMinY + idx * 10;
                      return <line key={`h${gy}`} x1={cam.x0} y1={-gy} x2={cam.x0 + cam.w} y2={-gy} stroke={gy % 50 === 0 ? "var(--grid-major)" : "var(--grid-minor)"} strokeWidth={gy % 50 === 0 ? cam.w / 320 : cam.w / 500} />;
                    })}
                    <g transform="scale(1 -1)">
                      {(teil.profil?.length ?? 0) > 0 && (
                        <circle cx={teil.dreh_x_mm ?? 0} cy={teil.dreh_y_mm ?? 0} r={Math.max(...(teil.profil ?? []).map((p) => p[0]))} fill="rgba(76, 130, 168, 0.18)" stroke="#4c82a8" strokeWidth={0.5} strokeDasharray="3 1.5" pointerEvents="none" data-testid="profil-umriss" />
                      )}
                      <g mask={`url(#m${maskenId})`} stroke="#1e293b" strokeWidth={0.5}>
                        {material.map(({ f, i }) => (
                          <g key={i} fill={i === auswahl ? "#0ea5e9" : "#64748b"} fillOpacity={0.82} onPointerDown={(e) => formGedrueckt(e, i)} style={{ cursor: werkzeug === "wahl" ? "move" : "crosshair" }} data-testid={`form-${i}`}>
                            {formElement(f)}
                          </g>
                        ))}
                      </g>
                      <g fill="rgba(231,163,168,0.25)" stroke="#b3434b" strokeWidth={0.5} strokeDasharray="2 1.5">
                        {loecher.map(({ f, i }) => (
                          <g
                            key={i}
                            stroke={lochWarn.indizes.includes(i) ? "#b42318" : "#b3434b"}
                            strokeWidth={lochWarn.indizes.includes(i) ? 1.0 : 0.5}
                            onPointerDown={(e) => formGedrueckt(e, i)}
                            style={{ cursor: werkzeug === "wahl" ? "move" : "crosshair" }}
                            data-testid={`form-${i}`}
                          >
                            {formElement(f)}
                          </g>
                        ))}
                      </g>
                {gewaehlt && (
                  <g fill="none" stroke="#0F1F3A" strokeWidth={0.9} pointerEvents="none">
                    {formElement(gewaehlt)}
                  </g>
                )}
                {werkzeug === "skizze" && (
                  <g data-testid="skizze-svg-ebene" pointerEvents="none" fill="none" stroke="#0284c7" strokeWidth={0.7}>
                    {aktiveSkizze.elemente.map((el) => {
                      if (el.typ === "linie") return <line key={el.id} x1={el.x1} y1={-el.y1} x2={el.x2} y2={-el.y2} />;
                      if (el.typ === "kreis") return <circle key={el.id} cx={el.cx} cy={-el.cy} r={el.r} />;
                      if (el.typ === "rechteck") return <rect key={el.id} x={el.x} y={-(el.y + el.t)} width={el.b} height={el.t} />;
                      return <circle key={el.id} cx={el.cx} cy={-el.cy} r={el.r} strokeDasharray="2 1.5" />;
                    })}
                    {skizzeStartPunkt && <circle cx={skizzeStartPunkt[0]} cy={-skizzeStartPunkt[1]} r={1.2} fill="#00ae42" />}
                  </g>
                )}
                {werkzeug === "lochkreis" && lochkreisVorschau && (
                  <g pointerEvents="none" data-testid="lochkreis-vorschau">
                    <circle
                      cx={lochkreisVorschau.mx}
                      cy={lochkreisVorschau.my}
                      r={lochkreisVorschau.teilkreisD / 2}
                      fill="none"
                      stroke="#0b84c6"
                      strokeWidth={0.6}
                      strokeDasharray="3 2"
                    />
                    {Array.from({ length: Math.min(100, lochkreisVorschau.anzahl) }, (_, k) => {
                      const grad = lochkreisVorschau.startWinkel + (360 * k) / lochkreisVorschau.anzahl;
                      const rad = (grad * Math.PI) / 180;
                      const lx = lochkreisVorschau.mx + (lochkreisVorschau.teilkreisD / 2) * Math.cos(rad);
                      const ly = lochkreisVorschau.my + (lochkreisVorschau.teilkreisD / 2) * Math.sin(rad);
                      return (
                        <circle
                          key={k}
                          cx={lx}
                          cy={ly}
                          r={lochkreisVorschau.bohrungD / 2}
                          fill="rgba(11, 132, 198, 0.22)"
                          stroke="#0b84c6"
                          strokeWidth={0.5}
                        />
                      );
                    })}
                  </g>
                )}
                {gruppeAktiv && (
                  <g fill="none" stroke="#0F1F3A" strokeWidth={0.9} pointerEvents="none" data-testid="gruppe-markierung">
                    {gruppe.map((i) => (<g key={i}>{formElement(teil.formen[i])}</g>))}
                  </g>
                )}
                {gewaehlt && gewaehlt.typ === "polygon" && werkzeug === "wahl" && (
                  <g data-testid="punkt-griffe">
                    {gewaehlt.punkte.map((p, i) => {
                      const q = gewaehlt.punkte[(i + 1) % gewaehlt.punkte.length];
                      const r = W / 130;
                      return (
                        <rect key={`k${i}`} x={(p[0] + q[0]) / 2 - r * 0.7} y={(p[1] + q[1]) / 2 - r * 0.7} width={r * 1.4} height={r * 1.4} fill="#fff" stroke="#00AE42" strokeWidth={0.4} style={{ cursor: "copy" }} onPointerDown={(e) => kanteGedrueckt(e, i)} data-testid={`kante-griff-${i}`} />
                      );
                    })}
                    {gewaehlt.punkte.map((p, i) => (
                      <circle key={`p${i}`} cx={p[0]} cy={p[1]} r={W / 110} fill={i === punktAuswahl ? "#d4572b" : "#0F1F3A"} stroke="#fff" strokeWidth={0.3} style={{ cursor: "grab" }} onPointerDown={(e) => punktGedrueckt(e, i)} data-testid={`punkt-griff-${i}`} />
                    ))}
                  </g>
                )}
                {gewaehlt && gewaehlt.typ === "kreis" && gewaehlt.loch && gewaehlt.senk_art && gewaehlt.senk_art !== "keine" && (gewaehlt.senk_d_mm ?? 0) > gewaehlt.r * 2 && (
                  <g fill="none" stroke="#b3434b" strokeWidth={0.4} strokeDasharray="1 1" pointerEvents="none" data-testid="senk-ring">
                    {gewaehlt.senk_art === "sechskant" ? (
                      <polygon points={Array.from({ length: 6 }, (_, k) => { const R = (gewaehlt.senk_d_mm ?? 0) / Math.sqrt(3); return `${gewaehlt.x + R * Math.cos((Math.PI / 3) * k)},${gewaehlt.y + R * Math.sin((Math.PI / 3) * k)}`; }).join(" ")} />
                    ) : (
                      <circle cx={gewaehlt.x} cy={gewaehlt.y} r={(gewaehlt.senk_d_mm ?? 0) / 2} />
                    )}
                  </g>
                )}
                {(fangLinien.x !== undefined || fangLinien.y !== undefined) && (
                  <g stroke="#d4572b" strokeWidth={0.35} strokeDasharray="1.5 1" pointerEvents="none" data-testid="fanglinien">
                    {fangLinien.x !== undefined && <line x1={fangLinien.x} y1={cam.y0} x2={fangLinien.x} y2={cam.y0 + cam.h} />}
                    {fangLinien.y !== undefined && <line x1={cam.x0} y1={fangLinien.y} x2={cam.x0 + cam.w} y2={fangLinien.y} />}
                    {fangLinien.x !== undefined && fangLinien.y !== undefined && (
                      <circle data-testid="fangpunkt" cx={fangLinien.x} cy={fangLinien.y} r={Math.max(0.8, W / 90)} fill="none" stroke="#d4572b" strokeWidth={0.7} />
                    )}
                  </g>
                )}
                {entwurf && (
                  <g fill="none" stroke="#0F1F3A" strokeDasharray="2 1" strokeWidth={0.6} pointerEvents="none">
                    {(() => { const f = entwurfForm(entwurf); return f ? formElement(f) : null; })()}
                  </g>
                )}
                {polyPunkte.length > 0 && (
                  <g fill="none" stroke="#0F1F3A" strokeWidth={0.6} pointerEvents="none">
                    <polyline points={[...polyPunkte, ...(zeiger ? [zeiger] : [])].map((p) => p.join(",")).join(" ")} />
                    {polyPunkte.map((p, i) => (<circle key={i} cx={p[0]} cy={p[1]} r={1.2} fill="#0F1F3A" />))}
                  </g>
                )}
              </g>
              {masseAn && (
                <g fontFamily="Segoe UI, sans-serif" fontSize={W / 38} pointerEvents="none" textAnchor="middle">
                  {[
                    ...teil.formen.map((f, i) => ({ f, aktiv: i === auswahl, index: i })),
                    ...(entwurf
                      ? [{ f: entwurfForm(entwurf), aktiv: true, index: -1 }]
                      : []),
                  ].flatMap(({ f, aktiv, index }, k) =>
                    f
                      ? massangaben(f, W / 40, aktiv).map((m, j) => (
                          <g key={`${k}-${j}`} data-testid="masse">
                            {m.linie && <line x1={m.linie[0]} y1={H - m.linie[1]} x2={m.linie[2]} y2={H - m.linie[3]} stroke={aktiv ? "#1c1915" : "#8a8272"} strokeWidth={0.3} />}
                            <text
                              x={m.x}
                              y={H - m.y + W / 110}
                              fill={aktiv ? "#1c1915" : "#6b6455"}
                              stroke="#fff"
                              strokeWidth={W / 150}
                              paintOrder="stroke"
                              data-testid={m.feld && index >= 0 ? `masse-${m.feld}` : undefined}
                              {...(m.feld && index >= 0 && !ziehen && !entwurf
                                ? {
                                    pointerEvents: "all" as const,
                                    style: { cursor: "text" },
                                    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
                                    onClick: () => {
                                      if (!m.feld) return;
                                      setAuswahl(index);
                                      setMasseEdit({ index, feld: m.feld, text: masswertText(f, m.feld), x: m.x, y: m.y });
                                    },
                                  }
                                : {})}
                            >
                              {m.text}
                            </text>
                          </g>
                        ))
                      : [],
                  )}
                </g>
              )}
                  </svg>
                </div>
                <p className="leise" data-testid="zeigerinfo">
                  {zeiger ? `Zeiger: ${zeiger[0]} / ${zeiger[1]} mm` : "Mausrad zoomt · Alt+Ziehen / mittlere Taste verschiebt · Maße in mm."}
                  {entwurf?.typ === "rechteck" && ` · ${formatMm(Math.abs(entwurf.b[0] - entwurf.a[0]))} × ${formatMm(Math.abs(entwurf.b[1] - entwurf.a[1]))} mm`}
                  {entwurf?.typ === "langloch" && ` · Länge ${formatMm(Math.hypot(entwurf.b[0] - entwurf.a[0], entwurf.b[1] - entwurf.a[1]))} mm, Breite ${langlochBreite} mm`}
                  {entwurf?.typ === "kreis" && ` · Ø ${formatMm(2 * Math.hypot(entwurf.b[0] - entwurf.a[0], entwurf.b[1] - entwurf.a[1]))} mm`}
                </p>
                {lochWarn.meldungen.length > 0 && (
                  <div className="alarm" role="alert" data-testid="geometrie-warnung">
                    {lochWarn.meldungen.map((m) => (<p key={m}>{m}</p>))}
                  </div>
                )}
              </div>
            )}
            {ansichtModus === "split" && (
              <div className="resizer-v" data-testid="resizer-split" title="2D/3D-Aufteilung anpassen" onPointerDown={(e) => starteTeiler("split", e)} />
            )}
            {ansichtModus !== "2d" && (
              <div className="flaeche-3d">
                <Ansicht3D
                  projekt={{
                    eigene: teile
                      .filter((t) => t.sichtbar !== false)
                      .map((t) => {
                        const base = { ...t, formen: t.formen.filter((f) => f.sichtbar !== false) };
                        if (t.id === teil.id && drehVorschauTeil) {
                          // Live-Vorschau des Drehentwurfs: Formindizes bleiben erhalten (unsichtbare Formen sind hier ohnehin nicht dabei)
                          return { ...drehVorschauTeil, formen: drehVorschauTeil.formen.filter((f) => f.sichtbar !== false) };
                        }
                        if (t.id !== teil.id || werkzeug !== "kante_bearbeiten" || gewaehlteKanten.length === 0) return base;
                        const w = Number(kanteWertText.replace(",", "."));
                        if (!Number.isFinite(w) || w <= 0) return base;
                        const vorhOps = base.kanten_ops ?? [];
                        const vorschauOp: KantenOperation = {
                          id: bearbeiteKantenOpId ?? "preview_kop",
                          art: kanteArt,
                          wert_mm: w,
                          aktiv: bearbeiteKantenOpId ? kanteAktiv : true,
                          kanten: gewaehlteKanten,
                        };
                        const kanten_ops = bearbeiteKantenOpId
                          ? vorhOps.map((op) => (op.id === bearbeiteKantenOpId ? { ...op, ...vorschauOp } : op))
                          : [...vorhOps, vorschauOp];
                        return { ...base, kanten_ops };
                      }),
                    nur_eigene: true,
                  }}
                  teilIds={teile.filter((t) => t.sichtbar !== false).map((t) => t.id)}
                  freecadPfad={freecadPfad}
                  titel="3D-Ansicht"
                  teile={teile}
                  aktivTeilId={teil.id}
                  kantenAuswahlAktiv={werkzeug === "kante_bearbeiten"}
                  drehhilfe={drehhilfe}
                  vorschauRevision={
                    werkzeug === "kante_bearbeiten"
                      ? (() => {
                          const w = Number(kanteWertText.replace(",", "."));
                          const nw = Number.isFinite(w) && w > 0 ? Math.round(w * 1000) / 1000 : 0;
                          return `${teil.id}|${kanteArt}|${nw}|${kanteAktiv}|${gewaehlteKanten.map((k) => k.id).join(",")}|${bearbeiteKantenOpId ?? ""}`;
                        })()
                      : undefined
                  }
                  gewaehlteKanten={werkzeug === "kante_bearbeiten" ? gewaehlteKanten : []}
                  onKanteWaehlen={(k) => {
                    setGewaehlteKanten((prev) =>
                      prev.some((x) => x.id === k.id) ? prev.filter((x) => x.id !== k.id) : [...prev, k],
                    );
                  }}
                  auswahlZiele={
                    werkzeug === "kante_bearbeiten" || werkzeug === "flaeche_skizze" || werkzeug === "skizze" || werkzeug === "bohrung" || werkzeug === "stl_bereich"
                      ? []
                      : fremdZiele.length > 1
                        ? fremdZiele
                        : auswahlTeile.length > 1
                          ? auswahlTeile.map((id) => ({ teilId: id, formIndex: null }))
                          : gruppeAktiv
                            ? gruppe.map((i) => ({ teilId: teil.id, formIndex: i }))
                            : auswahl !== null
                              ? [{ teilId: teil.id, formIndex: auswahl }]
                              : werkzeug === "verschieben" || werkzeug === "drehen"
                                ? [{ teilId: teil.id, formIndex: null }]
                                : []
                  }
                  formen={teil.formen}
                  teilHoehe={teil.hoehe_mm}
                  auswahl={auswahl}
                  formGriffeAktiv={werkzeug === "wahl"}
                  interaktionModus={
                    werkzeug === "bohrung" || werkzeug === "flaeche_skizze"
                      ? "flaeche"
                      : werkzeug === "verschieben"
                        ? "verschieben"
                        : werkzeug === "drehen" && !drehEntwurf
                          ? "drehen"
                          : "auswahl"
                  }
                  raster={raster}
                  fangAn={fangAn}
                  onStatusInfo={setStatus3d}
                  onZielWaehlen={(ziel, multi) => {
                    if (!ziel) {
                      setAuswahl(null);
                      setMehr([]);
                      setAuswahlTeile([]);
                      setFremdZiele([]);
                      return;
                    }
                    if (multi) {
                      if (ziel.formIndex !== null) {
                        const aktuelle = fremdZiele.length > 0
                          ? fremdZiele
                          : auswahl !== null
                            ? [{ teilId: teil.id, formIndex: auswahl }]
                            : gruppe.map((i) => ({ teilId: teil.id, formIndex: i }));
                        const existiert = aktuelle.some((z) => z.teilId === ziel.teilId && z.formIndex === ziel.formIndex);
                        const neu = existiert
                          ? aktuelle.filter((z) => !(z.teilId === ziel.teilId && z.formIndex === ziel.formIndex))
                          : [...aktuelle, { teilId: ziel.teilId, formIndex: ziel.formIndex }];
                        setAuswahlTeile([]);
                        const alleGleichTeil = neu.every((z) => z.teilId === teil.id);
                        if (neu.length === 1) {
                          setFremdZiele([]);
                          setMehr([]);
                          setAktivId(neu[0].teilId);
                          setAuswahl(neu[0].formIndex);
                        } else if (alleGleichTeil) {
                          setFremdZiele([]);
                          setAuswahl(null);
                          setMehr(neu.map((z) => z.formIndex));
                        } else {
                          setFremdZiele(neu);
                          setAuswahl(null);
                          setMehr([]);
                        }
                      } else {
                        setFremdZiele([]);
                        const basis = auswahlTeile.length > 0 ? auswahlTeile : [teil.id];
                        const neu = basis.includes(ziel.teilId)
                          ? basis.filter((id) => id !== ziel.teilId)
                          : [...basis, ziel.teilId];
                        setAuswahlTeile(neu);
                        setAuswahl(null);
                        setMehr([]);
                      }
                      return;
                    }
                    setFremdZiele([]);
                    setAuswahlTeile([]);
                    setMehr([]);
                    setAktivId(ziel.teilId);
                    setAuswahl(ziel.formIndex);
                  }}
                  ausrichtVorschau={ausrichtVorschau}
                  onZieleVerschieben={zieleVerschieben}
                  onZieleDrehen={zieleDrehen}
                  onFormWaehlen={(idx) => {
                    setMehr([]);
                    setAuswahl(idx);
                  }}
                  onFormVerschieben={(idx, dx, dy, dz) => {
                    formen(teil.formen.map((f, i) => (i === idx ? formVerschieben3D(f, dx, dy, dz) : f)));
                  }}
                  onFormDrehen={(idx, dGrad) => {
                    formen(teil.formen.map((f, i) => (i === idx ? formDrehen(f, dGrad) : f)));
                  }}
                  onFormMasseStart={() => { formMassZugStart.current = teile; }}
                  onFormMasse={(idx, feld, text, art = "einmal") => {
                    const start = art === "zug" ? formMassZugStart.current : null;
                    if (art === "zug" && !start) return false;
                    const basis = start?.find((t) => t.id === teil.id) ?? teil;
                    const f = basis.formen[idx];
                    const neu = f ? masseSetzen(f, feld, text) : null;
                    if (!neu) return false;
                    formen(basis.formen.map((x, i) => (i === idx ? neu : x)), art);
                    return true;
                  }}
                  onFormMasseEnd={(geaendert) => {
                    const vor = formMassZugStart.current;
                    formMassZugStart.current = null;
                    if (!vor) return;
                    if (geaendert) {
                      merke(vor);
                      setVerlaufVersion((version) => version + 1);
                    } else if (teile !== vor) {
                      onChangeProp(vor);
                    }
                  }}
                  onFormMasseCancel={formMassZugAbbrechen}
                  onFlaecheKlick={(flaeche, punkt) => {
                    if (flaeche === "unten") return;
                    if (werkzeug === "bohrung") {
                      setBohrVorgabe({ flaeche, x: punkt[0], y: punkt[1], z: punkt[2], key: Date.now() });
                    } else if (werkzeug === "flaeche_skizze") {
                      const u = flaeche === "links" || flaeche === "rechts" ? punkt[1] : punkt[0];
                      const v = flaeche === "oben" ? punkt[1] : Math.max(1, punkt[2]);
                      setFlaecheSkizze((prev) => ({ ...prev, flaeche, u_mm: bereinigen(u), v_mm: bereinigen(v) }));
                    }
                  }}
                  onKanteKlick={() => {
                    setAuswahl(null);
                    setMehr([]);
                    setWerkzeug("wahl");
                    setErweitertOffen(true);
                  }}
                  stlBereich={
                    werkzeug === "stl_bereich" && teil.mesh_stl && stlBereichBox
                      ? (() => {
                          if (stlUntermodus === "ausrichten" && stlAusrichtenZiel) {
                            const zai = stlAusrichtenZiel.achse === "x" ? 0 : stlAusrichtenZiel.achse === "y" ? 1 : 2;
                            const abst = stlAusrichtenBuendig ? 0 : Math.max(0, stlAusrichtenAbstand);
                            const zielKoord = stlAusrichtenZiel.seite === "max" ? stlAusrichtenZiel.koord - abst : stlAusrichtenZiel.koord + abst;
                            const aktKoord = stlAusrichtenZiel.seite === "max" ? stlBereichBox.max[zai] : stlBereichBox.min[zai];
                            const versatz = bereinigen(zielKoord - aktKoord);
                            return {
                              teilId: teil.id,
                              box: stlBereichBox,
                              richtung: `${versatz >= 0 ? "+" : "-"}${stlAusrichtenZiel.achse}` as "+x" | "-x" | "+y" | "-y" | "+z" | "-z",
                              deltaMm: Math.abs(versatz),
                              modus: "ausrichten" as const,
                              zielKante: { p1: stlAusrichtenZiel.p1, p2: stlAusrichtenZiel.p2 },
                            };
                          }
                          return {
                            teilId: teil.id,
                            box: stlBereichBox,
                            richtung: stlUntermodus === "verschieben" ? stlVerschiebenRichtung : stlBereichRichtung,
                            deltaMm: stlUntermodus === "verschieben" ? Math.abs(stlVerschiebenAbstand) : stlBereichDelta,
                            modus: stlUntermodus === "verschieben" ? ("verschieben" as const) : ("strecken" as const),
                            zielKante: null,
                          };
                        })()
                      : null
                  }
                  stlBereichKlickAktiv={werkzeug === "stl_bereich" && Boolean(teil.mesh_stl)}
                  stlAuswahlTris={werkzeug === "stl_bereich" ? stlAuswahlTris : []}
                  stlStreckenAktiv={werkzeug === "stl_bereich" && stlUntermodus === "strecken"}
                  stlVerschiebenAktiv={werkzeug === "stl_bereich" && stlUntermodus === "verschieben"}
                  stlPraeziseAktiv={werkzeug === "stl_bereich" && stlPraeziseModus}
                  bohrVorschau={(werkzeug === "bohrung" ? bohrVorschau : null) as BohrVorschau3D | null}
                  flaecheSkizzeVorschau={werkzeug === "flaeche_skizze" ? flaecheSkizze : null}
                  flaecheBlick={flaecheBlick}
                  flaecheDirekt={
                    werkzeug === "flaeche_skizze" && planareFlaeche
                      ? { flaeche: planareFlaeche, zeichnet: flaecheZeichnet, entwurf: flaecheEntwurf, fangAn, raster }
                      : null
                  }
                  onPlanareFlaeche={(ergebnis) => {
                    if ("gebogen" in ergebnis) {
                      setPlanareFlaeche(null);
                      setFlaecheGebogen(ergebnis.meldung);
                      setFlaecheZeichnet(false);
                      return;
                    }
                    setPlanareFlaeche(ergebnis);
                    setFlaecheGebogen("");
                    setFlaecheZeichnet(false);
                    setFlaecheEntwurf(leererEntwurf());
                    setFlaecheDirektFehler("");
                  }}
                  onFlaecheEntwurf={(neu) => {
                    setFlaecheEntwurf(neu);
                    setFlaecheDirektFehler("");
                  }}
                  flaecheKamera={flaecheKamera}
                  boolPreview={
                    boolVorschauOp
                      ? {
                          op: boolVorschauOp,
                          cutterZiele:
                            auswahlTeile.length >= 2
                              ? auswahlTeile.slice(1).map((id) => ({ teilId: id, formIndex: null }))
                              : gruppe.slice(1).map((idx) => ({ teilId: teil.id, formIndex: idx })),
                        }
                      : null
                  }
                  onStlDeltaChange={(v) => {
                    setStlBereichFehler(null);
                    if (stlUntermodus === "verschieben") setStlVerschiebenAbstand(Math.max(0, Math.abs(v)));
                    else setStlBereichDelta(v);
                  }}
                  onStlBereichBoxChange={(b) => {
                    setStlBereichFehler(null);
                    setStlBereichBox(b);
                  }}
                  onStlBereichPunkt={(tid, [lx, ly, lz], info) => {
                    const tObj = teile.find((x) => x.id === tid);
                    const mb = tObj ? meshStlBox(tObj) : null;
                    if (!mb) return;
                    const maxB = bereinigen(mb[3] - mb[0]);
                    const maxT = bereinigen(mb[4] - mb[1]);
                    const maxH = bereinigen(mb[5] - mb[2]);

                    // Im Ausrichten-Modus wählt ein Klick in 3D die Zielkante (nicht den Steg)
                    if (stlUntermodus === "ausrichten" && !stlPraeziseModus && info) {
                      const fb = info.flaechenBox ?? { min: [0, 0, 0] as [number, number, number], max: [maxB, maxT, maxH] as [number, number, number] };
                      let zAchse: StlAchse = info.achse;
                      let zSeite: "min" | "max" = info.vor > 0 ? "max" : "min";
                      let zKoord = 0;
                      let p1: [number, number, number] = [0, 0, maxH];
                      let p2: [number, number, number] = [0, 0, maxH];
                      if (info.achse === "z") {
                        // Auf Ober-/Unterseite: nächstgelegene Außenkante der Fläche in X oder Y ermitteln
                        const dMinX = Math.abs(lx - fb.min[0]);
                        const dMaxX = Math.abs(fb.max[0] - lx);
                        const dMinY = Math.abs(ly - fb.min[1]);
                        const dMaxY = Math.abs(fb.max[1] - ly);
                        const minD = Math.min(dMinX, dMaxX, dMinY, dMaxY);
                        if (minD === dMinX) {
                          zAchse = "x"; zSeite = "min"; zKoord = bereinigen(fb.min[0]);
                          p1 = [zKoord, fb.min[1], lz]; p2 = [zKoord, fb.max[1], lz];
                        } else if (minD === dMaxX) {
                          zAchse = "x"; zSeite = "max"; zKoord = bereinigen(fb.max[0]);
                          p1 = [zKoord, fb.min[1], lz]; p2 = [zKoord, fb.max[1], lz];
                        } else if (minD === dMinY) {
                          zAchse = "y"; zSeite = "min"; zKoord = bereinigen(fb.min[1]);
                          p1 = [fb.min[0], zKoord, lz]; p2 = [fb.max[0], zKoord, lz];
                        } else {
                          zAchse = "y"; zSeite = "max"; zKoord = bereinigen(fb.max[1]);
                          p1 = [fb.min[0], zKoord, lz]; p2 = [fb.max[0], zKoord, lz];
                        }
                      } else if (info.achse === "x") {
                        zKoord = bereinigen(zSeite === "max" ? fb.max[0] : fb.min[0]);
                        p1 = [zKoord, fb.min[1], fb.max[2]];
                        p2 = [zKoord, fb.max[1], fb.max[2]];
                      } else {
                        zKoord = bereinigen(zSeite === "max" ? fb.max[1] : fb.min[1]);
                        p1 = [fb.min[0], zKoord, fb.max[2]];
                        p2 = [fb.max[0], zKoord, fb.max[2]];
                      }
                      const kantenName =
                        zAchse === "x"
                          ? zSeite === "max" ? "Rechte Außenkante" : "Linke Außenkante"
                          : zAchse === "y"
                            ? zSeite === "max" ? "Hintere Außenkante" : "Vordere Außenkante"
                            : zSeite === "max" ? "Obere Kante" : "Untere Kante";
                      setStlBereichFehler(null);
                      setStlAusrichtenZiel({
                        achse: zAchse,
                        seite: zSeite,
                        koord: zKoord,
                        p1,
                        p2,
                        label: `${kantenName} (${zAchse.toUpperCase()} = ${zKoord} mm)`,
                      });
                      return;
                    }

                    if (info) {
                      setStlBereichRichtung(`${info.vor < 0 ? "-" : "+"}${info.achse}` as typeof stlBereichRichtung);
                    }
                    const achse = info?.achse ?? "x";
                    const vor = info?.vor ?? 1;
                    const tiefe = (maxVal: number) =>
                      info && info.wandDicke > 0.4 ? Math.min(maxVal, info.wandDicke) : Math.min(12, Math.max(4, maxVal * 0.25));

                    if (stlPraeziseModus) {
                      if (!stlErsterPunkt) {
                        setStlErsterPunkt({ punkt: [lx, ly, lz], info });
                        setStlAuswahlTris([]);
                        setStlFlaechenGruppen([]);
                        setStlBereichBox({
                          min: [bereinigen(Math.max(0, lx - 0.5)), bereinigen(Math.max(0, ly - 0.5)), bereinigen(Math.max(0, lz - 0.5))],
                          max: [bereinigen(Math.min(maxB, lx + 0.5)), bereinigen(Math.min(maxT, ly + 0.5)), bereinigen(Math.min(maxH, lz + 0.5))],
                        });
                        return;
                      }
                      const p1 = stlErsterPunkt.punkt;
                      let x0 = Math.min(p1[0], lx), x1 = Math.max(p1[0], lx);
                      let y0 = Math.min(p1[1], ly), y1 = Math.max(p1[1], ly);
                      let z0 = Math.min(p1[2], lz), z1 = Math.max(p1[2], lz);
                      if (achse === "x" && x1 - x0 < 1) {
                        const d = tiefe(maxB);
                        if (vor < 0) x1 = Math.min(maxB, x0 + d);
                        else x0 = Math.max(0, x1 - d);
                      } else if (achse === "y" && y1 - y0 < 1) {
                        const d = tiefe(maxT);
                        if (vor < 0) y1 = Math.min(maxT, y0 + d);
                        else y0 = Math.max(0, y1 - d);
                      } else if (achse === "z" && z1 - z0 < 1) {
                        const d = tiefe(maxH);
                        if (vor < 0) z1 = Math.min(maxH, z0 + d);
                        else z0 = Math.max(0, z1 - d);
                      }
                      setStlBereichBox({
                        min: [bereinigen(Math.max(0, x0)), bereinigen(Math.max(0, y0)), bereinigen(Math.max(0, z0))],
                        max: [bereinigen(Math.min(maxB, Math.max(x0 + 0.5, x1))), bereinigen(Math.min(maxT, Math.max(y0 + 0.5, y1))), bereinigen(Math.min(maxH, Math.max(z0 + 0.5, z1)))],
                      });
                      setStlErsterPunkt(null);
                      setStlPraeziseModus(false);
                      setStlUntermodus("strecken");
                      return;
                    }

                    const span = (pos: number, maxVal: number, half: number): [number, number] => [
                      bereinigen(Math.max(0, pos - half)),
                      bereinigen(Math.min(maxVal, pos + half)),
                    ];
                    const einseitig = (pos: number, maxVal: number): [number, number] => {
                      const d = tiefe(maxVal);
                      if (vor < 0) {
                        const x0 = Math.max(0, Math.min(maxVal - 0.5, pos));
                        return [bereinigen(x0), bereinigen(Math.min(maxVal, x0 + d))];
                      }
                      const x1 = Math.min(maxVal, Math.max(0.5, pos));
                      return [bereinigen(Math.max(0, x1 - d)), bereinigen(x1)];
                    };
                    const fb = info?.flaechenBox;
                    const [x0, x1] = achse === "x"
                      ? einseitig(lx, maxB)
                      : fb && fb.max[0] - fb.min[0] >= 0.4
                        ? [bereinigen(Math.max(0, fb.min[0])), bereinigen(Math.min(maxB, fb.max[0]))]
                        : span(lx, maxB, Math.max(6, maxB * 0.25));
                    const [y0, y1] = achse === "y"
                      ? einseitig(ly, maxT)
                      : fb && fb.max[1] - fb.min[1] >= 0.4
                        ? [bereinigen(Math.max(0, fb.min[1])), bereinigen(Math.min(maxT, fb.max[1]))]
                        : span(ly, maxT, Math.max(8, maxT * 0.25));
                    const [z0, z1] = achse === "z"
                      ? einseitig(lz, maxH)
                      : fb && fb.max[2] - fb.min[2] >= 0.4
                        ? [bereinigen(Math.max(0, fb.min[2])), bereinigen(Math.min(maxH, fb.max[2]))]
                        : [0, maxH];

                    const neueTris = info?.stegTris ?? info?.triIndices ?? [];
                    const istMulti = Boolean(stlMultiModus || info?.multi);
                    if (!istMulti && info?.stegBox) {
                      setStlBereichFehler(null);
                      setStlFlaechenGruppen([{ tris: neueTris, min: info.stegBox.min, max: info.stegBox.max }]);
                      setStlAuswahlTris(neueTris);
                      setStlBereichBox(info.stegBox);
                      return;
                    }
                    if (istMulti && neueTris.length > 0) {
                      const trefferSet = new Set(neueTris);
                      const existiert = stlFlaechenGruppen.some((g) => g.tris.some((t) => trefferSet.has(t)));
                      const naechsteGruppen = existiert
                        ? stlFlaechenGruppen.filter((g) => !g.tris.some((t) => trefferSet.has(t)))
                        : [...stlFlaechenGruppen, { tris: neueTris, min: [x0, y0, z0] as [number, number, number], max: [x1, y1, z1] as [number, number, number] }];
                      setStlFlaechenGruppen(naechsteGruppen);
                      const alleTris = [...new Set(naechsteGruppen.flatMap((g) => g.tris))];
                      setStlAuswahlTris(alleTris);
                      if (naechsteGruppen.length > 0) {
                        setStlBereichBox({
                          min: [
                            Math.min(...naechsteGruppen.map((g) => g.min[0])),
                            Math.min(...naechsteGruppen.map((g) => g.min[1])),
                            Math.min(...naechsteGruppen.map((g) => g.min[2])),
                          ],
                          max: [
                            Math.max(...naechsteGruppen.map((g) => g.max[0])),
                            Math.max(...naechsteGruppen.map((g) => g.max[1])),
                            Math.max(...naechsteGruppen.map((g) => g.max[2])),
                          ],
                        });
                      }
                    } else {
                      setStlFlaechenGruppen(neueTris.length ? [{ tris: neueTris, min: [x0, y0, z0], max: [x1, y1, z1] }] : []);
                      setStlAuswahlTris(neueTris);
                      setStlBereichBox({ min: [x0, y0, z0], max: [x1, y1, z1] });
                    }
                  }}
                />
              </div>
            )}
          </div>
        </div>

          {!rechtsZu && <div className="resizer-v" data-testid="resizer-rechts" title="Breite der Eigenschaftenleiste anpassen" onPointerDown={(e) => starteTeiler("rechts", e)} />}
          <div className={`eigenschaften workbench-rechts${rechtsZu ? " eingeklappt" : ""}`}>
            <div className="panel-kopf">
              <button
                type="button"
                className="klapp-knopf"
                data-testid="rechts-klappen"
                title={rechtsZu ? "Eigenschaften einblenden" : "Eigenschaften einklappen"}
                onClick={() => setRechtsZu((z) => !z)}
              >
                {rechtsZu ? "◀" : "▶"}
              </button>
              {!rechtsZu && <h2>Eigenschaften</h2>}
            </div>
            {!rechtsZu && (
              <>
            <div className="auswahl-karte" data-testid="auswahl-karte">
              <strong>{teil.name || "Eigenes Teil"}</strong>
              <span>
                {teil.mesh_stl
                  ? "Importiertes STL-Modell"
                  : gewaehlt
                    ? `Ausgewählt: ${gewaehlt.loch ? "Bohrung / Loch" : gewaehlt.typ === "text" ? `3D-Text „${gewaehlt.text}“` : gewaehlt.typ}`
                    : gruppe.length > 1
                      ? `${gruppe.length} Formen ausgewählt`
                      : "Keine einzelne Form ausgewählt"}
              </span>
            </div>
            {werkzeug === "drehen" && (
              <DrehenPanel
                teil={teil}
                auswahl={auswahl !== null ? [auswahl] : gruppe}
                entwurf={drehEntwurf}
                onEntwurf={setDrehEntwurf}
                onAnwenden={(neu) => aendereTeil(() => neu)}
              />
            )}
            {werkzeug === "bohrung" && (
              <BohrungPanel
                teil={teil}
                auswahl={auswahl}
                vorgabeFlaeche={bohrVorgabe}
                onAnwenden={(neu, idx) => {
                  onChange(teile.map((t) => (t.id === teil.id ? neu : t)));
                  setAuswahl(idx);
                  einpassen(neu);
                }}
                onVorschau={setBohrVorschau}
                onAbbrechen={() => setWerkzeug("wahl")}
              />
            )}
            {werkzeug === "flaeche_skizze" && (() => {
              const sk = flaecheSkizze;
              const box = aussenBox(teil) ?? [0, 0, 40, 40];
              const hTeil = gesamthoehe(teil);
              let skFehler: string | null = null;
              if (sk.kontur === "kreis" && (!Number.isFinite(sk.d_mm) || sk.d_mm < MASS_MIN_MM)) {
                skFehler = "Durchmesser muss mindestens 0,05 mm betragen.";
              } else if (sk.kontur === "rechteck" && (!Number.isFinite(sk.b_mm) || sk.b_mm < MASS_MIN_MM || !Number.isFinite(sk.h_mm) || sk.h_mm < MASS_MIN_MM)) {
                skFehler = "Breite und Höhe der Kontur müssen mindestens 0,05 mm betragen.";
              } else if (sk.operation === "aufbauen" && (!Number.isFinite(sk.tiefe_mm) || sk.tiefe_mm < MASS_MIN_MM)) {
                skFehler = "Extrusionshöhe muss mindestens 0,05 mm betragen.";
              } else if (sk.flaeche !== "oben") {
                const [uMin, uMax] = sk.flaeche === "vorne" || sk.flaeche === "hinten" ? [box[0], box[2]] : [box[1], box[3]];
                const wHalb = (sk.kontur === "kreis" ? sk.d_mm : sk.b_mm) / 2;
                const hHalb = (sk.kontur === "kreis" ? sk.d_mm : sk.h_mm) / 2;
                if (sk.u_mm - wHalb < uMin - 1e-6 || sk.u_mm + wHalb > uMax + 1e-6 || sk.v_mm - hHalb < -1e-6 || sk.v_mm + hHalb > hTeil + 1e-6) {
                  skFehler = "Die Kontur liegt außerhalb der ausgewählten Seitenfläche.";
                }
              }
              return (
                <>
                <FlaecheDirektPanel
                  flaeche={planareFlaeche}
                  gebogen={flaecheGebogen}
                  zeichnet={flaecheZeichnet}
                  entwurf={flaecheEntwurf}
                  fehler={flaecheDirektFehler}
                  features={teil.flaechen_features ?? []}
                  fangAn={fangAn}
                  raster={raster}
                  onZeichnen={() => {
                    setFlaecheZeichnet(true);
                    setFlaecheDirektFehler("");
                  }}
                  onKamera={() => {
                    if (!planareFlaeche) return;
                    setFlaecheKamera({
                      key: Date.now(),
                      mitte: planareFlaeche.netzMitte,
                      normal: planareFlaeche.netzNormal,
                      oben: planareFlaeche.netzOben,
                    });
                  }}
                  onEntwurf={(neu) => {
                    setFlaecheEntwurf(neu);
                    setFlaecheDirektFehler("");
                  }}
                  onBestaetigen={(neu) => {
                    const meldung = entwurfFehler(neu);
                    if (meldung || !planareFlaeche) {
                      setFlaecheDirektFehler(meldung || "Zuerst eine ebene Fläche wählen.");
                      return;
                    }
                    if (planareFlaeche.teilId !== teil.id) {
                      setFlaecheDirektFehler("Die gewählte Fläche gehört zu einem anderen Bauteil als das aktive. Wähle das Bauteil der Fläche oder die Fläche erneut.");
                      return;
                    }
                    const kontur = konturAusEntwurf(neu);
                    if (!kontur) return;
                    const vorhanden = teil.flaechen_features ?? [];
                    const feature = featureAusEntwurf(planareFlaeche, neu, crypto.randomUUID(), featureName(neu.operation, kontur, vorhanden.length + 1));
                    if (!feature) {
                      setFlaecheDirektFehler("Die Kontur lässt sich nicht übernehmen.");
                      return;
                    }
                    const bezug = flaechenFormbezug(teil, planareFlaeche);
                    aendereTeil((t) => {
                      if (!bezug) return { ...t, flaechen_features: [...(t.flaechen_features ?? []), feature] };
                      const formen = [...t.formen];
                      const form = formen[bezug.index];
                      const fid = form.fid ?? crypto.randomUUID();
                      if (!form.fid) formen[bezug.index] = { ...form, fid };
                      return {
                        ...t,
                        formen,
                        flaechen_features: [...(t.flaechen_features ?? []), { ...feature, formbezug: { ...bezug.seite, fid } }],
                      };
                    });
                    setPlanareFlaeche(null);
                    setFlaecheZeichnet(false);
                    setFlaecheEntwurf(leererEntwurf());
                    setFlaecheDirektFehler("");
                  }}
                  onAbbrechen={() => {
                    setFlaecheZeichnet(false);
                    setFlaecheEntwurf(leererEntwurf());
                    setFlaecheDirektFehler("");
                  }}
                  onFeatureLoeschen={(index) => {
                    aendereTeil((t) => ({ ...t, flaechen_features: (t.flaechen_features ?? []).filter((_, i) => i !== index) }));
                  }}
                />
                <div className="werkzeug-panel" data-testid="flaeche-skizze-panel">
                  <h3>Rechteck oder Kreis auf einer Seite</h3>
                  <div className="formular-kompakt">
                    <label>
                      Fläche
                      <select
                        data-testid="flaeche-skizze-seite"
                        value={sk.flaeche}
                        onChange={(e) => {
                          const fl = e.target.value as "oben" | Seite;
                          const uMitte = fl === "links" || fl === "rechts" ? (box[1] + box[3]) / 2 : (box[0] + box[2]) / 2;
                          const vMitte = fl === "oben" ? (box[1] + box[3]) / 2 : hTeil / 2;
                          setFlaecheSkizze({ ...sk, flaeche: fl, u_mm: bereinigen(uMitte), v_mm: bereinigen(vMitte) });
                        }}
                      >
                        <option value="oben">Oberseite</option>
                        <option value="vorne">Seitenwand vorne</option>
                        <option value="hinten">Seitenwand hinten</option>
                        <option value="links">Seitenwand links</option>
                        <option value="rechts">Seitenwand rechts</option>
                      </select>
                    </label>
                    <label>
                      Kontur
                      <select
                        data-testid="flaeche-skizze-kontur"
                        value={sk.kontur}
                        onChange={(e) => setFlaecheSkizze({ ...sk, kontur: e.target.value as "rechteck" | "kreis" })}
                      >
                        <option value="rechteck">Rechteck</option>
                        <option value="kreis">Kreis / Bohrung</option>
                      </select>
                    </label>
                    <label>
                      Aktion
                      <select
                        data-testid="flaeche-skizze-op"
                        value={sk.operation}
                        onChange={(e) => setFlaecheSkizze({ ...sk, operation: e.target.value as "aufbauen" | "abziehen" })}
                      >
                        <option value="aufbauen">Aufbauen / Extrudieren</option>
                        <option value="abziehen">Ausschneiden / Tasche</option>
                      </select>
                    </label>
                    <Zahlfeld label={sk.flaeche === "oben" ? "Position X (mm)" : "Position auf Wand (mm)"} wert={sk.u_mm} testid="flaeche-skizze-u" onChange={(v) => setFlaecheSkizze({ ...sk, u_mm: v })} />
                    <Zahlfeld label={sk.flaeche === "oben" ? "Position Y (mm)" : "Höhe Z (mm)"} wert={sk.v_mm} testid="flaeche-skizze-v" onChange={(v) => setFlaecheSkizze({ ...sk, v_mm: v })} />
                    {sk.kontur === "kreis" ? (
                      <Zahlfeld art="laenge" label="Durchmesser Ø (mm)" wert={sk.d_mm} testid="flaeche-skizze-d" onChange={(v) => setFlaecheSkizze({ ...sk, d_mm: v })} />
                    ) : (
                      <>
                        <Zahlfeld art="laenge" label="Kontur-Breite (mm)" wert={sk.b_mm} testid="flaeche-skizze-b" onChange={(v) => setFlaecheSkizze({ ...sk, b_mm: v })} />
                        <Zahlfeld art="laenge" label={sk.flaeche === "oben" ? "Kontur-Tiefe (mm)" : "Kontur-Höhe (mm)"} wert={sk.h_mm} testid="flaeche-skizze-h" onChange={(v) => setFlaecheSkizze({ ...sk, h_mm: v })} />
                      </>
                    )}
                    <Zahlfeld art={sk.operation === "aufbauen" ? "laenge" : "nichtnegativ"}
                      label={sk.operation === "aufbauen" ? "Extrusionshöhe (mm)" : "Schnitttiefe (mm, 0 = durch)"}
                      wert={sk.tiefe_mm}
                      testid="flaeche-skizze-tiefe"
                      onChange={(v) => setFlaecheSkizze({ ...sk, tiefe_mm: v })}
                    />
                  </div>
                  {skFehler && (
                    <p className="hinweis" data-testid="flaeche-skizze-fehler" style={{ color: "#dc2626" }}>
                      {skFehler}
                    </p>
                  )}
                  <div className="knopfzeile">
                    <button
                      type="button"
                      className="mini-knopf"
                      data-testid="flaeche-kamera-ausrichten"
                      onClick={() => setFlaecheBlick({ flaeche: sk.flaeche, key: Date.now() })}
                    >
                      Kamera zur Fläche
                    </button>
                    <button
                      type="button"
                      className="primaer"
                      data-testid="flaeche-skizze-anwenden"
                      disabled={Boolean(skFehler)}
                      onClick={() => {
                        if (bearbeiteSeitenlochIdx !== null && sk.flaeche !== "oben") {
                          const aktualisiert = {
                            seite: sk.flaeche,
                            art: sk.kontur === "kreis" ? ("rund" as const) : ("rechteck" as const),
                            operation: sk.operation,
                            pos_mm: sk.u_mm,
                            z_mm: sk.v_mm,
                            ...(sk.kontur === "kreis" ? { d_mm: sk.d_mm } : { b_mm: sk.b_mm, h_mm: sk.h_mm }),
                            tiefe_mm: sk.tiefe_mm,
                          };
                          onChange(
                            teile.map((t) =>
                              t.id === teil.id
                                ? {
                                    ...t,
                                    seitenloecher: (t.seitenloecher ?? []).map((sl, idx) =>
                                      idx === bearbeiteSeitenlochIdx ? { ...sl, ...aktualisiert } : sl,
                                    ),
                                  }
                                : t,
                            ),
                          );
                          setBearbeiteSeitenlochIdx(null);
                        } else {
                          const neu = flaecheSkizzeAnwenden(teil, sk);
                          onChange(teile.map((t) => (t.id === teil.id ? neu : t)));
                          if (sk.flaeche === "oben") setAuswahl(neu.formen.length - 1);
                        }
                        setWerkzeug("wahl");
                      }}
                    >
                      {bearbeiteSeitenlochIdx !== null ? "Änderung übernehmen" : "Fertig / Anwenden"}
                    </button>
                    <button
                      type="button"
                      className="mini-knopf"
                      data-testid="flaeche-zu-skizze"
                      onClick={() => {
                        setAktiveSkizze(neueLeereSkizze((teil.skizzen?.length ?? 0) + 1, sk.flaeche));
                        setSkizzeStartPunkt(null);
                        setWerkzeug("skizze");
                      }}
                    >
                      Freie Skizze öffnen
                    </button>
                    <button
                      type="button"
                      data-testid="flaeche-skizze-abbrechen"
                      onClick={() => {
                        setBearbeiteSeitenlochIdx(null);
                        setWerkzeug("wahl");
                      }}
                    >
                      Abbrechen
                    </button>
                  </div>
                </div>
                </>
              );
            })()}
            {werkzeug === "skizze" && (
              <SkizzePanel
                teil={teil}
                skizze={aktiveSkizze}
                zeichenArt={skizzeZeichenArt}
                onZeichenArt={setSkizzeZeichenArt}
                onSkizzeAendern={setAktiveSkizze}
                onAnwenden={(sk) => {
                  if (sk.flaeche === "oben") {
                    const istNeu = !(teil.skizzen ?? []).some((s) => s.id === sk.id);
                    const trag = istNeu && !sk.bezug_fid ? obersteTragForm(teil) : null;
                    const basisTeil = trag ? { ...teil, formen: trag.formen } : teil;
                    const zielSkizze = trag ? { ...sk, bezug_fid: trag.fid } : sk;
                    const res = teilMitSkizzeAktualisieren(basisTeil, zielSkizze, gesamthoehe(basisTeil));
                    if (!res.ok) {
                      if (res.fehler.length > 0) setHistorieFehler(res.fehler.join(" "));
                      return;
                    }
                    setHistorieFehler("");
                    onChange(teile.map((t) => (t.id === teil.id ? res.teil : t)));
                  } else {
                    const alteSlIds = new Set(sk.zielSeitenlochIds ?? []);
                    let akt: Eigenteil = {
                      ...teil,
                      seitenloecher: (teil.seitenloecher ?? []).filter((sl) => !sl.id || !alteSlIds.has(sl.id)),
                    };
                    const neueSlIds: string[] = [];
                    for (const el of sk.elemente) {
                      if (el.typ === "kreis") {
                        const slId = crypto.randomUUID();
                        neueSlIds.push(slId);
                        akt = flaecheSkizzeAnwenden(akt, {
                          flaeche: sk.flaeche,
                          kontur: "kreis",
                          operation: sk.operation,
                          u_mm: el.cx,
                          v_mm: el.cy,
                          b_mm: el.r * 2,
                          h_mm: el.r * 2,
                          d_mm: el.r * 2,
                          tiefe_mm: sk.tiefe_mm,
                        });
                        const slListe = akt.seitenloecher ?? [];
                        if (slListe.length > 0) slListe[slListe.length - 1] = { ...slListe[slListe.length - 1], id: slId };
                      } else if (el.typ === "rechteck") {
                        const slId = crypto.randomUUID();
                        neueSlIds.push(slId);
                        akt = flaecheSkizzeAnwenden(akt, {
                          flaeche: sk.flaeche,
                          kontur: "rechteck",
                          operation: sk.operation,
                          u_mm: el.x + el.b / 2,
                          v_mm: el.y + el.t / 2,
                          b_mm: el.b,
                          h_mm: el.t,
                          d_mm: el.b,
                          tiefe_mm: sk.tiefe_mm,
                        });
                        const slListe = akt.seitenloecher ?? [];
                        if (slListe.length > 0) slListe[slListe.length - 1] = { ...slListe[slListe.length - 1], id: slId };
                      }
                    }
                    const skMitIds = { ...sk, zielSeitenlochIds: neueSlIds };
                    const skizzenListe = [...(akt.skizzen ?? []).filter((x) => x.id !== sk.id), skMitIds];
                    onChange(teile.map((t) => (t.id === teil.id ? { ...akt, skizzen: skizzenListe } : t)));
                  }
                  setSkizzeStartPunkt(null);
                  setWerkzeug("wahl");
                }}
                onAbbrechen={() => {
                  setSkizzeStartPunkt(null);
                  setWerkzeug("wahl");
                }}
              />
            )}
            {werkzeug === "kante_bearbeiten" && (
              <KantenPanel
                gewaehlteKanten={gewaehlteKanten}
                art={kanteArt}
                wertText={kanteWertText}
                aktiv={kanteAktiv}
                bearbeiteOp={(teil.kanten_ops ?? []).find((op) => op.id === bearbeiteKantenOpId) ?? null}
                fehler={
                  gewaehlteKanten.length > 0 && status3d.status === "fehler" && status3d.fehlerText !== "Der Dienst antwortet nicht."
                    ? status3d.fehlerText || "Ungültige Kantenbearbeitung (z. B. Radius zu groß oder kollidierende Kanten)."
                    : null
                }
                validierungAusstehend={
                  gewaehlteKanten.length > 0 &&
                  (() => {
                    const w = Number(kanteWertText.replace(",", "."));
                    const nw = Number.isFinite(w) && w > 0 ? Math.round(w * 1000) / 1000 : 0;
                    const rev = `${teil.id}|${kanteArt}|${nw}|${kanteAktiv}|${gewaehlteKanten.map((k) => k.id).join(",")}|${bearbeiteKantenOpId ?? ""}`;
                    return status3d.status === "rechnet" || status3d.status !== "fertig" || status3d.revision !== rev;
                  })()
                }
                onArtChange={setKanteArt}
                onWertChange={setKanteWertText}
                onAktivChange={setKanteAktiv}
                onKantenLeeren={() => setGewaehlteKanten([])}
                onKanteEntfernen={(id) => setGewaehlteKanten((prev) => prev.filter((k) => k.id !== id))}
                onBestaetigen={() => {
                  const w = Number(kanteWertText.replace(",", "."));
                  if (!Number.isFinite(w) || w <= 0 || gewaehlteKanten.length === 0) return;
                  const vorh = teil.kanten_ops ?? [];
                  if (bearbeiteKantenOpId) {
                    onChange(
                      teile.map((t) =>
                        t.id === teil.id
                          ? {
                              ...t,
                              kanten_ops: vorh.map((op) =>
                                op.id === bearbeiteKantenOpId
                                  ? { ...op, art: kanteArt, wert_mm: w, aktiv: kanteAktiv, kanten: gewaehlteKanten }
                                  : op,
                              ),
                            }
                          : t,
                      ),
                    );
                  } else {
                    const neuOp: KantenOperation = {
                      id: `kop_${Date.now()}`,
                      name: `${kanteArt === "rund" ? "Verrundung" : "Fase"} ${vorh.length + 1}`,
                      art: kanteArt,
                      wert_mm: w,
                      aktiv: true,
                      kanten: gewaehlteKanten,
                    };
                    onChange(teile.map((t) => (t.id === teil.id ? { ...t, kanten_ops: [...vorh, neuOp] } : t)));
                  }
                  setGewaehlteKanten([]);
                  setBearbeiteKantenOpId(null);
                  setKanteAktiv(true);
                  setWerkzeug("wahl");
                }}
                onAbbrechen={() => {
                  setGewaehlteKanten([]);
                  setBearbeiteKantenOpId(null);
                  setKanteAktiv(true);
                  setWerkzeug("wahl");
                }}
                onLoeschen={
                  bearbeiteKantenOpId
                    ? () => {
                        onChange(
                          teile.map((t) =>
                            t.id === teil.id
                              ? { ...t, kanten_ops: (t.kanten_ops ?? []).filter((op) => op.id !== bearbeiteKantenOpId) }
                              : t,
                          ),
                        );
                        setGewaehlteKanten([]);
                        setBearbeiteKantenOpId(null);
                        setKanteAktiv(true);
                        setWerkzeug("wahl");
                      }
                    : undefined
                }
              />
            )}
            {werkzeug === "lochkreis" && (
              <LochkreisPanel
                teil={teil}
                auswahl={auswahl}
                onAnwenden={(neu, idx) => {
                  onChange(teile.map((t) => (t.id === teil.id ? neu : t)));
                  setAuswahl(idx);
                  einpassen(neu);
                }}
                onVorschau={setLochkreisVorschau}
                onAbbrechen={() => setWerkzeug("wahl")}
              />
            )}
            {werkzeug === "stl_bereich" && teil.mesh_stl && stlBereichBox && (() => {
              const achse = stlBereichRichtung.slice(1) as StlAchse;
              const richtung = stlBereichRichtung.startsWith("-") ? -1 : 1;
              const ai = achse === "x" ? 0 : achse === "y" ? 1 : 2;
              const richtungText = {
                "+x": "nach rechts (+X)",
                "-x": "nach links (-X)",
                "+y": "nach hinten (+Y)",
                "-y": "nach vorne (-Y)",
                "+z": "nach oben (+Z)",
                "-z": "nach unten (-Z)",
              }[stlBereichRichtung];
              const mb = meshStlBox(teil);
              const altB = mb ? bereinigen(mb[3] - mb[0]) : 0;
              const altT = mb ? bereinigen(mb[4] - mb[1]) : 0;
              const altH = mb ? bereinigen(mb[5] - mb[2]) : 0;
              const neuB = ai === 0 ? bereinigen(Math.max(MASS_MIN_MM, altB + stlBereichDelta)) : altB;
              const neuT = ai === 1 ? bereinigen(Math.max(MASS_MIN_MM, altT + stlBereichDelta)) : altT;
              const neuH = ai === 2 ? bereinigen(Math.max(MASS_MIN_MM, altH + stlBereichDelta)) : altH;
              const beendenOhneAenderung = () => {
                setStlBereichBox(null);
                setStlAuswahlTris([]);
                setStlFlaechenGruppen([]);
                setStlPraeziseModus(false);
                setStlErsterPunkt(null);
                setStlMultiModus(false);
                setStlAusrichtenZiel(null);
                setStlBereichFehler(null);
                setStlVerschiebenAbstand(0);
                setStlUntermodus("auswaehlen");
                setWerkzeug("wahl");
              };
              const istVerschieben = stlUntermodus === "verschieben";
              const istAusrichten = stlUntermodus === "ausrichten";
              const verschiebenAchse = stlVerschiebenRichtung.slice(1) as StlAchse;
              const verschiebenVor = stlVerschiebenRichtung.startsWith("-") ? -1 : 1;
              const verschiebenSignDelta = verschiebenVor * Math.abs(stlVerschiebenAbstand);
              const verschiebenText = {
                "+x": "nach Rechts (+X)",
                "-x": "nach Links (-X)",
                "+y": "nach Hinten (+Y)",
                "-y": "nach Vorne (-Y)",
                "+z": "nach Oben (+Z)",
                "-z": "nach Unten (-Z)",
              }[stlVerschiebenRichtung];
              const ausrichtenAbstandEff = stlAusrichtenBuendig ? 0 : Math.max(0, stlAusrichtenAbstand);
              const ausrichtenVersatz = stlAusrichtenZiel
                ? (() => {
                    const zai = stlAusrichtenZiel.achse === "x" ? 0 : stlAusrichtenZiel.achse === "y" ? 1 : 2;
                    const zielKoord =
                      stlAusrichtenZiel.seite === "max"
                        ? stlAusrichtenZiel.koord - ausrichtenAbstandEff
                        : stlAusrichtenZiel.koord + ausrichtenAbstandEff;
                    const aktKoord = stlAusrichtenZiel.seite === "max" ? stlBereichBox.max[zai] : stlBereichBox.min[zai];
                    return bereinigen(zielKoord - aktKoord);
                  })()
                : 0;
              const aktivDelta = istVerschieben
                ? Math.abs(stlVerschiebenAbstand)
                : istAusrichten
                  ? Math.abs(ausrichtenVersatz)
                  : stlBereichDelta;
              const kuerzungZuGross =
                !istVerschieben &&
                !istAusrichten &&
                stlBereichDelta < 0 &&
                -stlBereichDelta >= (stlBereichBox.max[ai] - stlBereichBox.min[ai]) - 0.2;
              return (
                <div className="prop-gruppe" data-testid="stl-bereich-panel">
                  <div className="baum-kopf-zeile" style={{ gridColumn: "1 / -1" }}>
                    <h2>STL bearbeiten</h2>
                    <button type="button" className="mini-knopf" data-testid="stl-bereich-beenden" onClick={beendenOhneAenderung}>
                      Beenden
                    </button>
                  </div>
                  <div className="knopfzeile" style={{ gridColumn: "1 / -1" }} role="group" aria-label="STL-Bearbeitungsmodus">
                    <button
                      type="button"
                      className={stlUntermodus === "auswaehlen" ? "primaer" : undefined}
                      data-testid="stl-modus-auswaehlen"
                      onClick={() => {
                        setStlBereichFehler(null);
                        setStlUntermodus("auswaehlen");
                      }}
                    >
                      1. Auswählen
                    </button>
                    <button
                      type="button"
                      className={stlUntermodus === "strecken" ? "primaer" : undefined}
                      data-testid="stl-modus-strecken"
                      onClick={() => {
                        setStlBereichFehler(null);
                        setStlUntermodus("strecken");
                      }}
                    >
                      2. Strecken
                    </button>
                    <button
                      type="button"
                      className={stlUntermodus === "verschieben" ? "primaer" : undefined}
                      data-testid="stl-modus-verschieben"
                      onClick={() => {
                        setStlBereichFehler(null);
                        setStlUntermodus("verschieben");
                      }}
                    >
                      3. Verschieben
                    </button>
                    <button
                      type="button"
                      className={stlUntermodus === "ausrichten" ? "primaer" : undefined}
                      data-testid="stl-modus-ausrichten"
                      onClick={() => {
                        setStlBereichFehler(null);
                        setStlUntermodus("ausrichten");
                      }}
                    >
                      4. Ausrichten
                    </button>
                  </div>
                  <p className="leise" style={{ gridColumn: "1 / -1" }}>
                    {stlUntermodus === "auswaehlen"
                      ? "Steg oder Fläche in 3D anklicken. Mit „Flächen hinzufügen / entfernen“ (oder Strg+Klick) lässt sich die Auswahl korrigieren."
                      : istVerschieben
                        ? "Richtung (Links/Rechts/Oben/Unten/Vorne/Hinten) und positiven Abstand wählen oder am grünen 3D-Pfeil ziehen."
                        : istAusrichten
                          ? "Auf eine Außenkante oder Seitenwand im 3D-Modell klicken, um den Steg daran auszurichten."
                          : "Richtung und Millimeter eingeben oder am grünen 3D-Pfeil ziehen."}
                  </p>
                  {!istAusrichten && (
                    <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                      <button
                        type="button"
                        className={stlMultiModus ? "primaer" : undefined}
                        data-testid="stl-auswahl-multi"
                        onClick={() => setStlMultiModus((m) => !m)}
                      >
                        {stlMultiModus ? "Flächen hinzufügen/entfernen: AN" : "Flächen hinzufügen / entfernen"}
                      </button>
                      {stlAuswahlTris.length > 0 && (
                        <button
                          type="button"
                          data-testid="stl-auswahl-leeren"
                          onClick={() => {
                            setStlAuswahlTris([]);
                            setStlFlaechenGruppen([]);
                            setStlBereichFehler(null);
                          }}
                        >
                          Auswahl leeren
                        </button>
                      )}
                    </div>
                  )}
                  {stlPraeziseModus && (
                    <p className="hinweis" data-testid="stl-bereich-punkt1-info" style={{ gridColumn: "1 / -1" }}>
                      {stlErsterPunkt
                        ? "Startpunkt gesetzt – jetzt zweiten Eckpunkt am Modell in 3D anklicken."
                        : "Jetzt ersten Eckpunkt des gewünschten Stegs/Bereichs in 3D anklicken."}
                    </p>
                  )}
                  {istVerschieben ? (
                    <>
                      <label>
                        Richtung
                        <select
                          data-testid="stl-verschieben-richtung"
                          value={stlVerschiebenRichtung}
                          onChange={(e) => {
                            setStlBereichFehler(null);
                            setStlVerschiebenRichtung(e.target.value as typeof stlVerschiebenRichtung);
                          }}
                        >
                          <option value="-x">Links (-X)</option>
                          <option value="+x">Rechts (+X)</option>
                          <option value="-y">Vorne (-Y)</option>
                          <option value="+y">Hinten (+Y)</option>
                          <option value="-z">Unten (-Z)</option>
                          <option value="+z">Oben (+Z)</option>
                        </select>
                      </label>
                      <Zahlfeld
                        label="Abstand (mm)"
                        wert={stlVerschiebenAbstand}
                        testid="stl-verschieben-delta"
                        onChange={(v) => {
                          setStlBereichFehler(null);
                          setStlVerschiebenAbstand(Math.max(0, v));
                        }}
                      />
                    </>
                  ) : istAusrichten ? (
                    <>
                      <label className="schalter" style={{ gridColumn: "1 / -1" }}>
                        <input
                          type="checkbox"
                          data-testid="stl-ausrichten-buendig"
                          checked={stlAusrichtenBuendig}
                          onChange={(e) => {
                            setStlBereichFehler(null);
                            setStlAusrichtenBuendig(e.target.checked);
                            if (e.target.checked) setStlAusrichtenAbstand(0);
                          }}
                        />
                        <span>Bündig (0 mm Abstand)</span>
                      </label>
                      <Zahlfeld
                        label="Abstand zur Kante (mm)"
                        wert={stlAusrichtenBuendig ? 0 : stlAusrichtenAbstand}
                        testid="stl-ausrichten-abstand"
                        onChange={(v) => {
                          setStlBereichFehler(null);
                          const posV = Math.max(0, v);
                          setStlAusrichtenAbstand(posV);
                          setStlAusrichtenBuendig(posV === 0);
                        }}
                      />
                      <p className="hinweis" data-testid="stl-ausrichten-ziel-info" style={{ gridColumn: "1 / -1" }}>
                        {stlAusrichtenZiel
                          ? `Zielkante: ${stlAusrichtenZiel.label} · Verschiebung ${ausrichtenVersatz >= 0 ? "+" : ""}${ausrichtenVersatz} mm`
                          : "Noch keine Zielkante gewählt – klicke in 3D auf eine Außenwand oder Kante."}
                      </p>
                    </>
                  ) : (
                    <>
                      <label>
                        Richtung
                        <select
                          data-testid="stl-bereich-richtung"
                          value={stlBereichRichtung}
                          onChange={(e) => {
                            setStlBereichFehler(null);
                            setStlBereichRichtung(e.target.value as typeof stlBereichRichtung);
                          }}
                        >
                          <option value="+x">Rechts (+X)</option>
                          <option value="-x">Links (-X)</option>
                          <option value="+y">Hinten (+Y)</option>
                          <option value="-y">Vorne (-Y)</option>
                          <option value="+z">Oben (+Z)</option>
                          <option value="-z">Unten (-Z)</option>
                        </select>
                      </label>
                      <Zahlfeld
                        label="Änderung (mm)"
                        wert={stlBereichDelta}
                        testid="stl-bereich-delta"
                        onChange={(v) => {
                          setStlBereichFehler(null);
                          setStlBereichDelta(v);
                        }}
                      />
                    </>
                  )}
                  {(kuerzungZuGross || stlBereichFehler) && (
                    <p className="alarm" data-testid="stl-bereich-fehler" style={{ gridColumn: "1 / -1" }}>
                      {stlBereichFehler ??
                        `Verkürzung ist größer als der ausgewählte Bereich (${bereinigen(stlBereichBox.max[ai] - stlBereichBox.min[ai])} mm).`}
                    </p>
                  )}
                  <div className="hinweis" data-testid="stl-bereich-vorschau" style={{ gridColumn: "1 / -1" }}>
                    <strong>Vorschau:</strong>{" "}
                    {stlAuswahlTris.length > 0 ? `${stlAuswahlTris.length} Dreiecke gewählt · ` : ""}
                    {istVerschieben ? (
                      <>
                        Bereich wird um <strong>{Math.abs(stlVerschiebenAbstand)} mm</strong> {verschiebenText} verschoben
                        (Abmessungen bleiben unverändert, grün in 3D markiert).
                      </>
                    ) : istAusrichten ? (
                      stlAusrichtenZiel ? (
                        <>
                          Bereich wird an <strong>{stlAusrichtenZiel.label}</strong>{" "}
                          {stlAusrichtenBuendig ? "bündig (0 mm)" : `mit ${ausrichtenAbstandEff} mm Abstand`} ausgerichtet
                          (Verschiebung {ausrichtenVersatz >= 0 ? `+${ausrichtenVersatz}` : ausrichtenVersatz} mm, grün in 3D markiert).
                        </>
                      ) : (
                        "Bitte Zielkante oder Außenfläche in 3D anklicken."
                      )
                    ) : (
                      <>
                        {achse.toUpperCase()}-Bereich {stlBereichBox.min[ai]}–{stlBereichBox.max[ai]} mm wird um{" "}
                        {stlBereichDelta >= 0 ? `+${stlBereichDelta}` : stlBereichDelta} mm {richtungText} verändert →{" "}
                        neue Größe <strong>{neuB} × {neuT} × {neuH} mm</strong> (grün in 3D markiert).
                      </>
                    )}
                  </div>
                  <details className="erweitert-box" data-testid="stl-bereich-erweitert" style={{ gridColumn: "1 / -1" }}>
                    <summary>Erweiterte Einstellungen (Präzisionsbox &amp; 2-Punkt-Auswahl)</summary>
                    <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                      <button
                        type="button"
                        className={stlPraeziseModus ? "primaer" : undefined}
                        data-testid="stl-bereich-praezise"
                        onClick={() => {
                          setStlPraeziseModus((p) => !p);
                          setStlErsterPunkt(null);
                        }}
                      >
                        {stlPraeziseModus ? "Präzise Auswahl aktiv (2 Punkte)" : "Präzise Auswahl (2 Punkte)"}
                      </button>
                    </div>
                    <Zahlfeld
                      label="X von (mm)"
                      wert={stlBereichBox.min[0]}
                      testid="stl-bereich-x0"
                      onChange={(v) => setStlBereichBox((b) => (b ? { ...b, min: [Math.max(0, v), b.min[1], b.min[2]] } : b))}
                    />
                    <Zahlfeld
                      label="X bis (mm)"
                      wert={stlBereichBox.max[0]}
                      testid="stl-bereich-x1"
                      onChange={(v) => setStlBereichBox((b) => (b ? { ...b, max: [Math.max(0, v), b.max[1], b.max[2]] } : b))}
                    />
                    <Zahlfeld
                      label="Y von (mm)"
                      wert={stlBereichBox.min[1]}
                      testid="stl-bereich-y0"
                      onChange={(v) => setStlBereichBox((b) => (b ? { ...b, min: [b.min[0], Math.max(0, v), b.min[2]] } : b))}
                    />
                    <Zahlfeld
                      label="Y bis (mm)"
                      wert={stlBereichBox.max[1]}
                      testid="stl-bereich-y1"
                      onChange={(v) => setStlBereichBox((b) => (b ? { ...b, max: [b.max[0], Math.max(0, v), b.max[2]] } : b))}
                    />
                    <Zahlfeld
                      label="Z von (mm)"
                      wert={stlBereichBox.min[2]}
                      testid="stl-bereich-z0"
                      onChange={(v) => setStlBereichBox((b) => (b ? { ...b, min: [b.min[0], b.min[1], Math.max(0, v)] } : b))}
                    />
                    <Zahlfeld
                      label="Z bis (mm)"
                      wert={stlBereichBox.max[2]}
                      testid="stl-bereich-z1"
                      onChange={(v) => setStlBereichBox((b) => (b ? { ...b, max: [b.max[0], b.max[1], Math.max(0, v)] } : b))}
                    />
                  </details>
                  <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                    <button
                      type="button"
                      className="primaer"
                      data-testid="stl-bereich-anwenden"
                      disabled={!aktivDelta || Math.abs(aktivDelta) < 0.1 || kuerzungZuGross || (istAusrichten && !stlAusrichtenZiel)}
                      onClick={() => {
                        if (!teil.mesh_stl || !stlBereichBox) return;
                        try {
                          if (istVerschieben || (istAusrichten && stlAusrichtenZiel)) {
                            const zielAchse = istAusrichten && stlAusrichtenZiel ? stlAusrichtenZiel.achse : verschiebenAchse;
                            const zielDelta = istAusrichten ? ausrichtenVersatz : verschiebenSignDelta;
                            const { meshStl: neuStl, verschobenBasis } = stlBereichVerschieben(
                              teil.mesh_stl,
                              stlBereichBox,
                              zielAchse,
                              zielDelta,
                            );
                            const vai = zielAchse === "x" ? 0 : zielAchse === "y" ? 1 : 2;
                            aendereTeil((t) => ({
                              ...t,
                              x_mm: bereinigen((t.x_mm ?? 0) + verschobenBasis[0]),
                              y_mm: bereinigen((t.y_mm ?? 0) + verschobenBasis[1]),
                              z_mm: bereinigen((t.z_mm ?? 0) + verschobenBasis[2]),
                              hoehe_mm: bereinigen(Math.max(MASS_MIN_MM, (neuStl.bbox_mm[5] - neuStl.bbox_mm[2]) * (neuStl.skala?.[2] ?? 1))),
                              mesh_stl: neuStl,
                            }));
                            const neuMin = [...stlBereichBox.min] as [number, number, number];
                            const neuMax = [...stlBereichBox.max] as [number, number, number];
                            neuMin[vai] = bereinigen(neuMin[vai] + zielDelta - verschobenBasis[vai]);
                            neuMax[vai] = bereinigen(neuMax[vai] + zielDelta - verschobenBasis[vai]);
                            setStlBereichBox({ min: neuMin, max: neuMax });
                            setStlVerschiebenAbstand(0);
                            setStlAusrichtenZiel(null);
                            setStlBereichFehler(null);
                          } else {
                            const { meshStl: neuStl, verschobenBasis } = stlBereichStrecken(
                              teil.mesh_stl,
                              stlBereichBox,
                              achse,
                              richtung,
                              stlBereichDelta,
                            );
                            aendereTeil((t) => ({
                              ...t,
                              x_mm: bereinigen((t.x_mm ?? 0) + verschobenBasis[0]),
                              y_mm: bereinigen((t.y_mm ?? 0) + verschobenBasis[1]),
                              z_mm: bereinigen((t.z_mm ?? 0) + verschobenBasis[2]),
                              hoehe_mm: bereinigen(Math.max(MASS_MIN_MM, (neuStl.bbox_mm[5] - neuStl.bbox_mm[2]) * (neuStl.skala?.[2] ?? 1))),
                              mesh_stl: neuStl,
                            }));
                            const neuMax = [...stlBereichBox.max] as [number, number, number];
                            neuMax[ai] = bereinigen(Math.max(stlBereichBox.min[ai] + 0.4, neuMax[ai] + stlBereichDelta));
                            setStlBereichBox({ ...stlBereichBox, max: neuMax });
                            setStlBereichFehler(null);
                          }
                        } catch (err) {
                          setStlBereichFehler(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      Übernehmen
                    </button>
                    <button type="button" data-testid="stl-bereich-abbrechen" onClick={beendenOhneAenderung}>
                      Abbrechen
                    </button>
                  </div>
                </div>
              );
            })()}
            {!gewaehlt && !gruppeAktiv && auswahlTeile.length <= 1 && fremdZiele.length <= 1 && werkzeug !== "bohrung" && werkzeug !== "lochkreis" && werkzeug !== "stl_bereich" && (
              <>
                <h2>Bauteil-Eigenschaften</h2>
                <label>
                  Name
                  <input data-testid="teil-name" value={teil.name} onChange={(e) => aendereTeil((t) => ({ ...t, name: e.target.value }), "tippen")} />
                </label>
                <Zahlfeld art="laenge" label="Dicke / Standardhöhe (mm)" wert={teil.hoehe_mm} testid="teil-hoehe" onChange={(v) => aendereTeil((t) => ({ ...t, hoehe_mm: v }), "tippen")} />
                <p className="leise" data-testid="teil-mass">
                  {maß ? `Außenmaß ${maß.breite} × ${maß.tiefe} × ${massHoehe} mm${mass3d ? " (gedreht, geschätzt)" : ""}` : "Noch keine Form, die Material hinzufügt."}
                  {volumenAnzeige(status3d) ? ` · ${volumenAnzeige(status3d)}` : ""}
                  {maß && (maß.breite > 256 || maß.tiefe > 256 || massHoehe > 256) && " · passt nicht aufs Druckbett (256 mm)"}
                </p>
                <div className="prop-gruppe">
                  <p className="prop-titel">Globale Lage (mm / °)</p>
                  <Zahlfeld label="X (mm)" wert={teil.x_mm} testid="teil-x" onChange={(v) => aendereTeil((t) => ({ ...t, x_mm: v }), "tippen")} />
                  <Zahlfeld label="Y (mm)" wert={teil.y_mm} testid="teil-y" onChange={(v) => aendereTeil((t) => ({ ...t, y_mm: v }), "tippen")} />
                  <Zahlfeld label="Z (mm)" wert={teil.z_mm ?? 0} testid="teil-z" onChange={(v) => aendereTeil((t) => ({ ...t, z_mm: v }), "tippen")} />
                  <Zahlfeld label="Drehung Z (°)" wert={teil.drehung ?? 0} testid="teil-drehung" onChange={(v) => aendereTeil((t) => ({ ...t, drehung: v }), "tippen")} />
                </div>
                {teil.mesh_stl && (
                  <>
                    <div className="prop-gruppe" data-testid="stl-skalierung">
                      <p className="prop-titel">STL-Skalierung ({teil.mesh_stl.dreiecke} Dreiecke)</p>
                      {(["X", "Y", "Z"] as const).map((achse, ai) => {
                        const sk = teil.mesh_stl?.skala ?? [1, 1, 1];
                        return (
                          <Zahlfeld
                            key={achse}
                            art="faktor"
                            label={`Faktor ${achse}`}
                            wert={sk[ai]}
                            testid={`stl-skala-${achse.toLowerCase()}`}
                            onChange={(v) => {
                              const f = v;
                              aendereTeil((t) => {
                                if (!t.mesh_stl) return t;
                                const neuSk = [...(t.mesh_stl.skala ?? [1, 1, 1])] as [number, number, number];
                                neuSk[ai] = f;
                                return { ...t, mesh_stl: { ...t.mesh_stl, skala: neuSk } };
                              }, "tippen");
                            }}
                          />
                        );
                      })}
                      <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                        <button
                          type="button"
                          data-testid="stl-skala-reset"
                          onClick={() => aendereTeil((t) => (t.mesh_stl ? { ...t, mesh_stl: { ...t.mesh_stl, skala: [1, 1, 1] } } : t))}
                        >
                          100 % (Original)
                        </button>
                      </div>
                    </div>
                    <div className="prop-gruppe">
                      <p className="prop-titel">STL-Bereich gezielt bearbeiten</p>
                      <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                        <button
                          type="button"
                          data-testid="stl-bereich-toggle"
                          onClick={() => {
                            const mb = meshStlBox(teil);
                            if (mb) {
                              setStlBereichBox({
                                min: [bereinigen(mb[3] * 0.65), 0, 0],
                                max: [bereinigen(mb[3]), bereinigen(mb[4]), bereinigen(mb[5])],
                              });
                            }
                            setWerkzeug("stl_bereich");
                            abbrechen();
                          }}
                        >
                          Bereich bearbeiten
                        </button>
                      </div>
                    </div>
                    <p className="leise" data-testid="stl-hinweis">
                      Importiertes STL-Dreiecksnetz: Auswählen, Verschieben, Drehen, Skalieren und Duplizieren sind verfügbar. 2D-Formen, Bohrungen und Kantenfasen gelten nur für selbst konstruierte Bauteile.
                    </p>
                  </>
                )}
                {!teil.mesh_stl && (
                <details className="erweitert-box" open={erweitertOffen} onToggle={(e) => setErweitertOffen(e.currentTarget.open)}>
                  <summary>Erweiterte Bauteil-Einstellungen</summary>
                  <Zahlfeld art="nichtnegativ" label="Boden unter Löchern (mm, 0 = durchgehend)" wert={teil.boden_mm} testid="teil-boden" onChange={(v) => aendereTeil((t) => ({ ...t, boden_mm: v }), "tippen")} />
                  <Zahlfeld art="laenge" label="Anzahl" wert={teil.anzahl} onChange={(v) => aendereTeil((t) => ({ ...t, anzahl: Math.max(1, Math.round(v)) }), "tippen")} />
                  <label>
                    Obere Kante
                    <select
                      data-testid="kante-art"
                      value={teil.kante_oben_art}
                      onChange={(e) => aendereTeil((t) => ({ ...t, kante_oben_art: e.target.value as Eigenteil["kante_oben_art"], kante_oben_mm: e.target.value === "keine" ? 0 : t.kante_oben_mm || 1 }))}
                    >
                      <option value="keine">scharfkantig</option>
                      <option value="fase">Fase</option>
                      <option value="rund">Rundung</option>
                    </select>
                  </label>
                  {teil.kante_oben_art !== "keine" && (
                    <Zahlfeld art="nichtnegativ" label="Größe obere Kante (mm)" wert={teil.kante_oben_mm} testid="kante-mm" onChange={(v) => aendereTeil((t) => ({ ...t, kante_oben_mm: Math.max(0, v) }), "tippen")} />
                  )}
                  <Zahlfeld art="nichtnegativ" label="Fase unten (mm, gegen Elefantenfuß)" wert={teil.kante_unten_mm} testid="kante-unten" onChange={(v) => aendereTeil((t) => ({ ...t, kante_unten_mm: Math.max(0, v) }), "tippen")} />
                  <BedingungenPanel teil={teil} onChange={(neu) => aendereTeil(() => neu)} />
                  <DomPanel teil={teil} onAdd={(neu) => { formen([...teil.formen, ...neu]); setAuswahl(teil.formen.length + neu.length - 1); }} />
                  <SeitenlochPanel teil={teil} onChange={(liste) => aendereTeil((t) => ({ ...t, seitenloecher: liste }))} />
                  <ProfilPanel teil={teil} onChange={(patch) => aendereTeil((t) => ({ ...t, ...patch }))} />
                </details>
                )}
              </>
            )}
            {(gewaehlt || gruppeAktiv || auswahlTeile.length > 1 || fremdZiele.length > 1) && (
              <p className="leise" data-testid="teil-mass" style={{ marginBottom: "0.4rem" }}>
                {maß ? `Außenmaß ${maß.breite} × ${maß.tiefe} × ${massHoehe} mm${mass3d ? " (gedreht, geschätzt)" : ""}` : ""}
              </p>
            )}
            {(gruppeAktiv || auswahlTeile.length > 1 || fremdZiele.length > 1) && (
              <div className="formular" data-testid="gruppe-panel">
                <p>
                  {fremdZiele.length > 1
                    ? `${fremdZiele.length} Formen (bauteilübergreifend) gewählt.`
                    : auswahlTeile.length > 1
                      ? `${auswahlTeile.length} Bauteile gewählt.`
                      : `${gruppe.length} Formen gewählt. Ziehen verschiebt alle gemeinsam, Entf löscht sie.`}
                </p>
                <div className="prop-gruppe" data-testid="koerper-kombinieren-panel">
                  <p className="prop-titel">Körper kombinieren</p>
                  {(() => {
                    const basisName =
                      auswahlTeile.length >= 2
                        ? (teile.find((t) => t.id === auswahlTeile[0])?.name ?? "Grundkörper")
                        : gruppe.length >= 2 && teil.formen[gruppe[0]]
                          ? formAnzeigename(teil.formen[gruppe[0]], gruppe[0], teil.formen)
                          : "Grundkörper";
                    const werkNames =
                      auswahlTeile.length >= 2
                        ? auswahlTeile.slice(1).map((id) => teile.find((t) => t.id === id)?.name ?? id)
                        : gruppe.slice(1).map((idx) => (teil.formen[idx] ? formAnzeigename(teil.formen[idx], idx, teil.formen) : `Form ${idx + 1}`));
                    const kannTauschen = (auswahlTeile.length === 2) || (gruppeAktiv && gruppe.length === 2);
                    return (
                      <>
                        <p className="leise" style={{ gridColumn: "1 / -1", margin: 0 }}>
                          Grundkörper (bleibt): <strong data-testid="bool-basis-name">{basisName}</strong>
                          {" · "}Werkzeug: <strong data-testid="bool-werkzeug-name">{werkNames.join(", ")}</strong>
                        </p>
                        {kannTauschen && (
                          <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                            <button
                              type="button"
                              className="mini-knopf"
                              data-testid="bool-tausch"
                              onClick={() => {
                                setBoolVorschauOp(null);
                                setBoolVorschauStatus(null);
                                if (auswahlTeile.length === 2) setAuswahlTeile([auswahlTeile[1], auswahlTeile[0]]);
                                else if (gruppeAktiv && gruppe.length === 2) setMehr([gruppe[1], gruppe[0]]);
                              }}
                            >
                              Grund- &amp; Schneidkörper tauschen
                            </button>
                          </div>
                        )}
                      </>
                    );
                  })()}
                  <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                    <button type="button" data-testid="bool-vereinigen" onClick={() => boolescheOperation("vereinigen")}>Vereinen</button>
                    <button type="button" data-testid="bool-subtrahieren" onClick={() => boolescheOperation("abziehen")}>Abziehen</button>
                    <button type="button" data-testid="bool-schnittmenge" onClick={() => boolescheOperation("schnittmenge")}>Schnittmenge</button>
                  </div>
                  <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                    <button type="button" className="mini-knopf" data-testid="bool-vorschau-vereinigen" onClick={() => starteBoolVorschau("vereinigen")}>
                      Vorschau: Vereinen
                    </button>
                    <button type="button" className="mini-knopf" data-testid="bool-vorschau-abziehen" onClick={() => starteBoolVorschau("abziehen")}>
                      Vorschau: Abziehen
                    </button>
                    <button type="button" className="mini-knopf" data-testid="bool-vorschau-schnittmenge" onClick={() => starteBoolVorschau("schnittmenge")}>
                      Vorschau: Schnittmenge
                    </button>
                  </div>
                  {boolVorschauOp && (
                    <div className="hinweis" data-testid="bool-vorschau-status" style={{ gridColumn: "1 / -1" }}>
                      {boolVorschauStatus?.laedt ? (
                        <span>Vorschau wird berechnet …</span>
                      ) : boolVorschauStatus?.ok === false ? (
                        <span style={{ color: "#dc2626" }}>{boolVorschauStatus.fehler}</span>
                      ) : (
                        <span>
                          Vorschau ({boolVorschauOp === "vereinigen" ? "Vereinen" : boolVorschauOp === "abziehen" ? "Abziehen" : "Schnittmenge"}) bereit
                          {boolVorschauStatus?.volumenCm3 !== undefined ? ` · Volumen ${boolVorschauStatus.volumenCm3} cm³` : ""}
                        </span>
                      )}
                      <div className="knopfzeile" style={{ marginTop: "0.35rem" }}>
                        <button
                          type="button"
                          className="primaer"
                          data-testid="bool-bestaetigen"
                          disabled={boolVorschauStatus?.laedt || boolVorschauStatus?.ok === false}
                          onClick={() => boolescheOperation(boolVorschauOp)}
                        >
                          Operation bestätigen
                        </button>
                        <button
                          type="button"
                          data-testid="bool-abbrechen"
                          onClick={() => { setBoolVorschauOp(null); setBoolVorschauStatus(null); }}
                        >
                          Abbrechen
                        </button>
                      </div>
                    </div>
                  )}
                  {boolFehler && (
                    <p className="hinweis" data-testid="bool-fehler" style={{ gridColumn: "1 / -1", color: "#dc2626", margin: 0 }}>
                      {boolFehler}
                    </p>
                  )}
                </div>
                <div className="prop-gruppe">
                  <p className="prop-titel">Organisation &amp; Kopie</p>
                  <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                    <button type="button" data-testid="gruppe-erstellen" onClick={() => gruppiereAuswahl(true)}>Gruppieren</button>
                    <button type="button" data-testid="gruppe-aufloesen" onClick={() => gruppiereAuswahl(false)}>Gruppierung aufheben</button>
                    <button type="button" data-testid="gruppe-duplizieren" onClick={dupliziereKontext}>Duplizieren</button>
                  </div>
                </div>
                {auswahlTeile.length >= 2 && (
                  <AusrichtenPanel
                    teile={teile}
                    referenzId={auswahlTeile[0]}
                    zielIds={ausrichtZiele}
                    onVorschau={setAusrichtVorschau}
                    abstandText={ausrichtenAbstand}
                    onAbstand={setAusrichtenAbstand}
                    onReferenzTauschen={auswahlTeile.length === 2 ? () => setAuswahlTeile([auswahlTeile[1], auswahlTeile[0]]) : undefined}
                    onAnwenden={(neu) => {
                      onChange(neu);
                      einpassen();
                    }}
                  />
                )}
                <div className="knopfzeile">
                  {gruppeAktiv && (
                    <>
                      <button
                        type="button"
                        data-testid="gruppe-kopieren"
                        onClick={() => {
                          const box = gruppeBox(teil.formen, gruppe)!;
                          const r = gruppeKopieren(teil.formen, gruppe, bereinigen(box[2] - box[0] + 5), 0);
                          formen(r.formen);
                          setMehr(r.neu);
                        }}
                      >
                        Daneben kopieren
                      </button>
                      <button type="button" data-testid="gruppe-spiegel-x" disabled={gruppe.some((i) => istGedreht3d(teil.formen[i]))} onClick={() => formen(gruppeSpiegeln(teil.formen, gruppe, "x", teil.hoehe_mm))}>
                        Spiegeln ↔
                      </button>
                      <button type="button" data-testid="gruppe-spiegel-y" disabled={gruppe.some((i) => istGedreht3d(teil.formen[i]))} onClick={() => formen(gruppeSpiegeln(teil.formen, gruppe, "y", teil.hoehe_mm))}>
                        Spiegeln ↕
                      </button>
                      {gruppe.length >= 3 && (
                        <>
                          <button type="button" data-testid="gruppe-verteilen-x" onClick={() => formen(gruppeVerteilen(teil.formen, gruppe, "x"))}>
                            Verteilen ↔
                          </button>
                          <button type="button" data-testid="gruppe-verteilen-y" onClick={() => formen(gruppeVerteilen(teil.formen, gruppe, "y"))}>
                            Verteilen ↕
                          </button>
                        </>
                      )}
                      <button type="button" data-testid="gruppe-loeschen" onClick={() => { const weg = new Set(gruppe); formen(teil.formen.filter((_, i) => !weg.has(i))); setMehr([]); }}>
                        Löschen
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => { setMehr([]); setAuswahlTeile([]); }}>Auswahl aufheben</button>
                </div>
                <p className="leise">Strg+Klick oder Umschalt-Klick fügt Objekte hinzu oder nimmt sie heraus.</p>
              </div>
            )}
            {gewaehlt && auswahl !== null && werkzeug !== "bohrung" && werkzeug !== "lochkreis" && (
              <div className="formular">
                <div className="prop-gruppe">
                  <p className="prop-titel">Abmessungen (mm)</p>
                  {gewaehlt.typ === "rechteck" && (
                    <>
                      <Zahlfeld art="laenge" label="Breite (mm)" wert={gewaehlt.b} onChange={(v) => setzeFeld(auswahl, { b: v })} />
                      <Zahlfeld art="laenge" label="Tiefe (mm)" wert={gewaehlt.t} onChange={(v) => setzeFeld(auswahl, { t: v })} />
                    </>
                  )}
                  {gewaehlt.typ === "kreis" && (
                    <Zahlfeld art="laenge" label="Durchmesser Ø (mm)" wert={bereinigenFein(gewaehlt.r * 2)} testid="form-durchmesser" onChange={(v) => setzeFeld(auswahl, { r: bereinigenFein(v / 2) })} />
                  )}
                  {gewaehlt.typ === "kugel" && (
                    <Zahlfeld art="laenge" label="Durchmesser Ø (mm)" wert={bereinigenFein(gewaehlt.r * 2)} testid="form-durchmesser" onChange={(v) => setzeFeld(auswahl, { r: bereinigenFein(v / 2) })} />
                  )}
                  {gewaehlt.typ === "kegel" && (
                    <>
                      <Zahlfeld art="laenge" label="Unten-Ø (mm)" wert={bereinigenFein(gewaehlt.r * 2)} testid="form-durchmesser" onChange={(v) => setzeFeld(auswahl, { r: bereinigenFein(v / 2) })} />
                      <Zahlfeld art="laengeOderNull" label="Oben-Ø (mm, 0 = spitz)" wert={bereinigenFein((gewaehlt.r2 ?? 0) * 2)} testid="form-durchmesser-oben" onChange={(v) => setzeFeld(auswahl, { r2: bereinigenFein(v / 2) })} />
                    </>
                  )}
                  {gewaehlt.typ === "ellipse" && (
                    <>
                      <Zahlfeld art="laenge" label="Breite Øx (mm)" wert={bereinigenFein(gewaehlt.rx * 2)} testid="form-rx" onChange={(v) => setzeFeld(auswahl, { rx: bereinigenFein(v / 2) })} />
                      <Zahlfeld art="laenge" label="Tiefe Øy (mm)" wert={bereinigenFein(gewaehlt.ry * 2)} testid="form-ry" onChange={(v) => setzeFeld(auswahl, { ry: bereinigenFein(v / 2) })} />
                    </>
                  )}
                  <OptZahlfeld art="laenge"
                    label={gewaehlt.loch ? "Lochtiefe (mm)" : "Höhe (mm)"}
                    wert={gewaehlt.h_mm}
                    pflicht={gewaehlt.sackloch ? "Das Sackloch braucht eine Lochtiefe. Gib einen Wert ein oder wähle eine Durchgangsbohrung." : undefined}
                    testid="form-h"
                    onChange={(v) => setzeFeld(auswahl, { h_mm: v })}
                  />
                </div>

                <div className="prop-gruppe">
                  <p className="prop-titel">Position (mm)</p>
                  {gewaehlt.typ === "rechteck" && (
                    <>
                      <Zahlfeld label="X (mm)" wert={gewaehlt.x} testid="form-x" onChange={(v) => setzeFeld(auswahl, { x: v })} />
                      <Zahlfeld label="Y (mm)" wert={gewaehlt.y} testid="form-y" onChange={(v) => setzeFeld(auswahl, { y: v })} />
                    </>
                  )}
                  {(gewaehlt.typ === "kreis" || gewaehlt.typ === "kugel" || gewaehlt.typ === "kegel" || gewaehlt.typ === "ellipse") && (
                    <>
                      <Zahlfeld label="X (mm)" wert={gewaehlt.x} testid="form-x" onChange={(v) => setzeFeld(auswahl, { x: v })} />
                      <Zahlfeld label="Y (mm)" wert={gewaehlt.y} testid="form-y" onChange={(v) => setzeFeld(auswahl, { y: v })} />
                    </>
                  )}
                  <OptZahlfeld
                    label="Z (mm)"
                    wert={gewaehlt.z_mm}
                    pflicht={gewaehlt.sackloch ? "Das Sackloch braucht eine Z-Position (Starthöhe des Lochbodens)." : undefined}
                    testid="form-z"
                    onChange={(v) => setzeFeld(auswahl, { z_mm: v })}
                  />
                </div>

                {werkzeug === "verschieben" && (
                  <div className="prop-gruppe" data-testid="verschieben-panel">
                    <p className="prop-titel">Relativ verschieben (mm)</p>
                    <label>
                      ΔX (mm)
                      <input data-testid="rel-dx" inputMode="decimal" value={relVersatz.dx} onChange={(e) => setRelVersatz({ ...relVersatz, dx: e.target.value })} />
                    </label>
                    <label>
                      ΔY (mm)
                      <input data-testid="rel-dy" inputMode="decimal" value={relVersatz.dy} onChange={(e) => setRelVersatz({ ...relVersatz, dy: e.target.value })} />
                    </label>
                    <label>
                      ΔZ (mm)
                      <input data-testid="rel-dz" inputMode="decimal" value={relVersatz.dz} onChange={(e) => setRelVersatz({ ...relVersatz, dz: e.target.value })} />
                    </label>
                    {relFehler && (
                      <p className="fehler" role="alert" data-testid="rel-fehler" style={{ gridColumn: "1 / -1" }}>
                        {relFehler}
                      </p>
                    )}
                    <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                      <button
                        type="button"
                        className="primaer"
                        data-testid="rel-anwenden"
                        onClick={() => {
                          const lesen = (t: string) => (t.trim() === "" ? 0 : Number(t.trim().replace(",", ".")));
                          const dx = lesen(relVersatz.dx);
                          const dy = lesen(relVersatz.dy);
                          const dz = lesen(relVersatz.dz);
                          if (![dx, dy, dz].every(Number.isFinite)) {
                            setRelFehler("Ungültiger Versatz: Bitte nur Zahlen eingeben (z. B. 2,5). Es wurde nichts verschoben.");
                            return;
                          }
                          setRelFehler("");
                          if (dx === 0 && dy === 0 && dz === 0) return;
                          formen(teil.formen.map((f, i) => (i === auswahl ? formVerschieben3D(f, dx, dy, dz) : f)));
                        }}
                      >
                        Verschieben anwenden
                      </button>
                      <label className="check">
                        <input type="checkbox" data-testid="duplikat-versatz-an" checked={mitDuplikatVersatz} onChange={(e) => setMitDuplikatVersatz(e.target.checked)} />
                        Versatz beim Duplizieren ({duplikatVersatz.dx} mm)
                      </label>
                    </div>
                  </div>
                )}

                {werkzeug === "drehen" && (
                  <div className="prop-gruppe" data-testid="drehen-panel">
                    <p className="prop-titel">Drehen (Z-Achse)</p>
                    {formHatDrehachse(gewaehlt) ? (
                      <>
                        {(gewaehlt.typ === "rechteck" || gewaehlt.typ === "ellipse") && (
                          <OptZahlfeld
                            label="Winkel (°)"
                            wert={gewaehlt.winkel}
                            testid="drehen-winkel"
                            onChange={(v) => setzeFeld(auswahl, { winkel: v })}
                          />
                        )}
                        <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                          <button type="button" data-testid="drehen-minus90" onClick={() => formen(teil.formen.map((f, i) => (i === auswahl ? formDrehen(f, -90) : f)))}>−90°</button>
                          <button type="button" data-testid="drehen-plus90" onClick={() => formen(teil.formen.map((f, i) => (i === auswahl ? formDrehen(f, 90) : f)))}>+90°</button>
                          <button type="button" data-testid="drehen-plus45" onClick={() => formen(teil.formen.map((f, i) => (i === auswahl ? formDrehen(f, 45) : f)))}>+45°</button>
                          <button type="button" data-testid="drehen-plus15" onClick={() => formen(teil.formen.map((f, i) => (i === auswahl ? formDrehen(f, 15) : f)))}>+15°</button>
                        </div>
                      </>
                    ) : (
                      <p className="leise" style={{ gridColumn: "1 / -1", margin: 0 }}>
                        Dieser Körpertyp ist um die Z-Achse rotationssymmetrisch oder fest ausgerichtet; Kippungen um X/Y werden vom parametrischen Modell nicht unterstützt.
                      </p>
                    )}
                  </div>
                )}

                {teil.formen.filter((f, i) => i !== auswahl && !f.loch).length > 0 && (
                  <div className="prop-gruppe" data-testid="koerper-ausrichten">
                    <p className="prop-titel">Ausrichten &amp; Stapeln</p>
                    <label style={{ gridColumn: "1 / -1" }}>
                      Bezugskörper
                      <select
                        data-testid="ausricht-bezug"
                        value={ausrichtBezugIdx !== auswahl && teil.formen[ausrichtBezugIdx] && !teil.formen[ausrichtBezugIdx].loch ? ausrichtBezugIdx : teil.formen.findIndex((f, i) => i !== auswahl && !f.loch)}
                        onChange={(e) => setAusrichtBezugIdx(Number(e.target.value))}
                      >
                        {teil.formen.map((f, i) =>
                          i !== auswahl && !f.loch ? (
                            <option key={i} value={i}>{formAnzeigename(f, i, teil.formen)}</option>
                          ) : null,
                        )}
                      </select>
                    </label>
                    <label>
                      Abstand (mm)
                      <input data-testid="ausricht-abstand" inputMode="decimal" value={ausrichtAbstand} onChange={(e) => setAusrichtAbstand(e.target.value)} />
                    </label>
                    <label className="check" style={{ alignSelf: "end" }}>
                      <input type="checkbox" data-testid="ausricht-dauerhaft" checked={ausrichtDauerhaft} onChange={(e) => setAusrichtDauerhaft(e.target.checked)} />
                      Parametrisch verknüpfen
                    </label>
                    <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                      <button type="button" data-testid="ausricht-mittig" onClick={() => ausrichtenAnBezug("mittig-xy")}>Mittig X/Y</button>
                      <button type="button" data-testid="ausricht-aufsetzen" onClick={() => ausrichtenAnBezug("aufsetzen")}>Aufsetzen (Z)</button>
                      <button type="button" data-testid="ausricht-links" onClick={() => ausrichtenAnBezug("links")}>Links</button>
                      <button type="button" data-testid="ausricht-rechts" onClick={() => ausrichtenAnBezug("rechts")}>Rechts</button>
                      <button type="button" data-testid="ausricht-vorne" onClick={() => ausrichtenAnBezug("vorne")}>Vorne</button>
                      <button type="button" data-testid="ausricht-hinten" onClick={() => ausrichtenAnBezug("hinten")}>Hinten</button>
                      <button type="button" data-testid="ausricht-daneben-rechts" onClick={() => ausrichtenAnBezug("daneben-rechts")}>Rechts daneben</button>
                      <button type="button" data-testid="ausricht-daneben-hinten" onClick={() => ausrichtenAnBezug("daneben-hinten")}>Dahinter</button>
                    </div>
                  </div>
                )}

                <div className="prop-gruppe">
                  <p className="prop-titel">Körperoperation</p>
                  <label>
                    Operation
                    <select
                      data-testid="form-operation"
                      value={gewaehlt.operation ?? (gewaehlt.loch ? "abziehen" : "vereinigen")}
                      onChange={(e) => {
                        const op = e.target.value as "vereinigen" | "abziehen" | "schnittmenge";
                        setzeFeld(auswahl, { operation: op, loch: op === "abziehen" });
                      }}
                    >
                      <option value="vereinigen">+ Material hinzufügen</option>
                      <option value="abziehen">− Material entfernen (Loch)</option>
                      <option value="schnittmenge">∩ Schnittmenge</option>
                    </select>
                  </label>
                </div>

                {gewaehlt.typ === "text" && <TextPanel form={gewaehlt} onChange={(patch) => setzeFeld(auswahl, patch)} />}
                {gewaehlt.typ === "polygon" && auswahl !== null && (
                  <>
                    <p className="leise">{gewaehlt.punkte.length} Punkte</p>
                    <Zahlfeld art="nichtnegativ" label="Eckenradius (mm, 0 = eckig)" wert={gewaehlt.radius ?? 0} testid="poly-radius" onChange={(v) => setzeFeld(auswahl, { radius: v > 0 ? v : undefined })} />
                    {polygonSelbstschnitt(gewaehlt.punkte) && <p style={{ color: "#b3434b" }} data-testid="polygon-selbstschnitt">Das Vieleck überschneidet sich selbst. Der Export lehnt es ab.</p>}
                    {punktAuswahl !== null && punktAuswahl < gewaehlt.punkte.length && (
                      <>
                        <Zahlfeld label={`Punkt ${punktAuswahl + 1} x`} wert={gewaehlt.punkte[punktAuswahl][0]} testid="punkt-x" onChange={(v) => formen(teil!.formen.map((g, i) => (i === auswahl ? punktVerschieben(g, punktAuswahl, [v, gewaehlt.punkte[punktAuswahl][1]]) : g)), "tippen")} />
                        <Zahlfeld label={`Punkt ${punktAuswahl + 1} y`} wert={gewaehlt.punkte[punktAuswahl][1]} testid="punkt-y" onChange={(v) => formen(teil!.formen.map((g, i) => (i === auswahl ? punktVerschieben(g, punktAuswahl, [gewaehlt.punkte[punktAuswahl][0], v]) : g)), "tippen")} />
                        <button type="button" disabled={gewaehlt.punkte.length <= 3} onClick={() => { formen(teil!.formen.map((g, i) => (i === auswahl ? punktLoeschen(g, punktAuswahl) : g))); setPunktAuswahl(null); }} data-testid="punkt-loeschen">Punkt löschen</button>
                      </>
                    )}
                  </>
                )}

                <details className="erweitert-box" style={{ gridColumn: "1 / -1" }}>
                  <summary>Erweiterte Einstellungen</summary>
                  <label>
                    Bezeichnung
                    <input data-testid="form-name" value={gewaehlt.name ?? ""} placeholder="Automatischer Name" onChange={(e) => setzeFeld(auswahl, { name: e.target.value })} />
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={gewaehlt.loch} onChange={(e) => setzeFeld(auswahl, { loch: e.target.checked, operation: e.target.checked ? "abziehen" : "vereinigen" })} />
                    Loch (schneidet Material weg)
                  </label>
                  {gewaehlt.typ === "rechteck" && (
                    <Zahlfeld art="nichtnegativ" label="Eckenradius (mm, 0 = eckig)" wert={gewaehlt.radius ?? 0} testid="form-radius" onChange={(v) => setzeFeld(auswahl, { radius: Math.max(0, v) })} />
                  )}
                  {gewaehlt.typ === "ellipse" && (
                    <OptZahlfeld label="Drehwinkel (°)" wert={gewaehlt.winkel} testid="form-winkel" onChange={(v) => setzeFeld(auswahl, { winkel: v })} />
                  )}
                  <div className="knopfzeile">
                    <button type="button" data-testid="skalieren-150" onClick={() => skaliere(1.5)}>×1,5 skalieren</button>
                    <button type="button" data-testid="skalieren-050" onClick={() => skaliere(0.5)}>×0,5 skalieren</button>
                  </div>
                  {skalierMeldung && <p className="feld-fehler" role="alert" data-testid="skalieren-meldung">{skalierMeldung}</p>}
                  {(gewaehlt.typ === "rechteck" || gewaehlt.typ === "kreis") && (
                    <div className="schnell-ausrichten" data-testid="schnell-ausrichten">
                      <span className="leise">Abhängigkeit an Bezugsform:</span>
                      <div className="knopfzeile">
                        <button
                          type="button"
                          data-testid="dauerhaft-mittig"
                          disabled={!teil.formen.some((f, i) => i !== auswahl && !f.loch && (f.typ === "rechteck" || f.typ === "kreis"))}
                          onClick={() => {
                            const fMitId = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
                            const ref = fMitId.find((f, i) => i !== auswahl && !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));
                            const ziel = fMitId[auswahl];
                            if (!ref?.fid || !ziel?.fid) return;
                            const rest = (teil.bedingungen || []).filter((r) => !(r.ziel === ziel.fid && (r.art === "mittig" || r.art === "abstand" || r.art === "randabstand")));
                            aendereTeil((t) => ({ ...t, formen: fMitId, bedingungen: [...rest, { art: "mittig", quelle: ref.fid!, ziel: ziel.fid! }] }));
                          }}
                        >
                          Dauerhaft mittig
                        </button>
                      </div>
                      <div className="knopfzeile">
                        <select data-testid="rand-seite-x" value={randSeiteX} onChange={(e) => setRandSeiteX(e.target.value as RandSeiteX)}>
                          <option value="links">von links</option>
                          <option value="rechts">von rechts</option>
                          <option value="mitte">Mitte X</option>
                          <option value="frei">X frei</option>
                        </select>
                        {randSeiteX !== "mitte" && randSeiteX !== "frei" && (
                          <input data-testid="rand-x" size={4} inputMode="decimal" value={String(randX)} onChange={(e) => setRandX(Number(e.target.value.replace(",", ".")) || 0)} />
                        )}
                        <select data-testid="rand-seite-y" value={randSeiteY} onChange={(e) => setRandSeiteY(e.target.value as RandSeiteY)}>
                          <option value="unten">von unten</option>
                          <option value="oben">von oben</option>
                          <option value="mitte">Mitte Y</option>
                          <option value="frei">Y frei</option>
                        </select>
                        {randSeiteY !== "mitte" && randSeiteY !== "frei" && (
                          <input data-testid="rand-y" size={4} inputMode="decimal" value={String(randY)} onChange={(e) => setRandY(Number(e.target.value.replace(",", ".")) || 0)} />
                        )}
                        <button
                          type="button"
                          data-testid="randabstand-anwenden"
                          disabled={!teil.formen.some((f, i) => i !== auswahl && !f.loch && (f.typ === "rechteck" || f.typ === "kreis"))}
                          onClick={() => {
                            const fMitId = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
                            const ref = fMitId.find((f, i) => i !== auswahl && !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));
                            const ziel = fMitId[auswahl];
                            if (!ref?.fid || !ziel?.fid) return;
                            const rest = (teil.bedingungen || []).filter((r) => !(r.ziel === ziel.fid && (r.art === "mittig" || r.art === "abstand" || r.art === "randabstand")));
                            const regel: Bedingung = { art: "randabstand", quelle: ref.fid!, ziel: ziel.fid!, seite_x: randSeiteX, abstand_x: randX, seite_y: randSeiteY, abstand_y: randY };
                            aendereTeil((t) => ({ ...t, formen: fMitId, bedingungen: [...rest, regel] }));
                          }}
                        >
                          Randabstand setzen
                        </button>
                      </div>
                    </div>
                  )}
                  {gewaehlt.typ === "kreis" && gewaehlt.loch && <SchraubenPanel form={gewaehlt} onChange={(patch) => setzeFeld(auswahl, patch)} />}
                  {gewaehlt.typ === "kreis" && gewaehlt.loch && <SenkPanel form={gewaehlt} onChange={(patch) => setzeFeld(auswahl, patch)} />}
                  <OptZahlfeld
                    label={gewaehlt.loch ? "Aufweitung / Senkung (mm)" : "Verjüngung nach oben (mm)"}
                    wert={gewaehlt.schraege_mm}
                    testid="form-schraege"
                    onChange={(v) => setzeFeld(auswahl, { schraege_mm: v })}
                  />
                  {gewaehlt.typ === "rechteck" && (
                    <>
                      <OptZahlfeld
                        label="Drehwinkel (°)"
                        wert={gewaehlt.winkel}
                        testid="form-winkel"
                        onChange={(v) => setzeFeld(auswahl, { winkel: v })}
                      />
                      <div className="knopfzeile">
                        <button type="button" data-testid="winkel-plus90" onClick={() => setzeFeld(auswahl, { winkel: (((gewaehlt.winkel ?? 0) + 90) % 360) || undefined })}>+90°</button>
                        <button type="button" data-testid="winkel-plus15" onClick={() => setzeFeld(auswahl, { winkel: (((gewaehlt.winkel ?? 0) + 15) % 360) || undefined })}>+15°</button>
                      </div>
                    </>
                  )}
                  {gewaehlt.typ === "rechteck" && !gewaehlt.loch && (
                    <OptZahlfeld
                      label="Keil (Höhenzuwachs mm)"
                      wert={gewaehlt.keil_mm}
                      testid="form-keil"
                      onChange={(v) => setzeFeld(auswahl, { keil_mm: v })}
                    />
                  )}
                  <div className="ausrichten" data-testid="ausrichten">
                    <span className="leise">Ausrichten am Außenmaß</span>
                    <div className="knopfzeile">
                      {(
                        [
                          ["mitte-x", "Mitte ↔"],
                          ["mitte-y", "Mitte ↕"],
                          ["links", "Links"],
                          ["rechts", "Rechts"],
                          ["unten", "Unten"],
                          ["oben", "Oben"],
                        ] as Array<[AusrichtModus, string]>
                      ).map(([modus, titel]) => (
                        <button
                          key={modus}
                          type="button"
                          data-testid={`ausrichten-${modus}`}
                          disabled={!bezugsrahmen(teil.formen, auswahl)}
                          onClick={() => formen(teil.formen.map((f, i) => (i === auswahl ? ausrichten(f, modus, bezugsrahmen(teil.formen, auswahl)) : f)))}
                        >
                          {titel}
                        </button>
                      ))}
                    </div>
                  </div>
                  <MusterPanel
                    key={`${teil.id}-${auswahl}`}
                    form={gewaehlt}
                    rahmen={bezugsrahmen(teil.formen, auswahl)}
                    teilHoehe={teil.hoehe_mm}
                    anzahlFormen={teil.formen.length}
                    meldung={musterMeldung}
                    onMeldung={setMusterMeldung}
                    onAdd={(neu) => {
                      formen([...teil.formen, ...neu]);
                      setAuswahl(teil.formen.length + neu.length - 1);
                    }}
                    onErsetzen={(neu) => formen(teil.formen.map((f, i) => (i === auswahl ? neu : f)))}
                  />
                  <label>
                    {gewaehlt.loch ? "Lochrand" : "Oberrand dieser Form"}
                    <select
                      data-testid="form-kante-art"
                      value={gewaehlt.kante_art ?? "keine"}
                      onChange={(e) => setzeFeld(auswahl, { kante_art: e.target.value, kante_mm: e.target.value === "keine" ? undefined : gewaehlt.kante_mm ?? 1 })}
                    >
                      <option value="keine">scharfkantig</option>
                      <option value="fase">Fase</option>
                      <option value="rund">Rundung</option>
                    </select>
                  </label>
                  {gewaehlt.kante_art && gewaehlt.kante_art !== "keine" && (
                    <OptZahlfeld art="nichtnegativ" label="Größe der Kante (mm)" wert={gewaehlt.kante_mm} testid="form-kante-mm" onChange={(v) => setzeFeld(auswahl, { kante_mm: v })} />
                  )}
                </details>
              </div>
            )}
            {!teil.mesh_stl && (
              <>
              {hatFesteFlaechenbearbeitungen(teil) && (
                <p className="hinweis" data-testid="flaeche-fester-bezug">
                  Flächenbearbeitungen bleiben fest im Bauteil. Nach Änderungen an Formen Lage und Öffnung prüfen.
                </p>
              )}
              {historieFehler && (
                <p className="fehler" role="alert" data-testid="historie-fehler" style={{ marginBottom: 6 }}>
                  {historieFehler}
                </p>
              )}
              {(() => {
                const verlorene = verloreneFormBezuege(teil);
                return verlorene.length > 0 ? (
                  <p className="fehler" role="alert" data-testid="bezug-warnung" style={{ marginBottom: 6 }}>
                    Referenz verloren: {verlorene.map((v) => v.name).join(", ")} (Vorgänger-Form gelöscht oder deaktiviert).
                  </p>
                ) : null;
              })()}
              <HistoriePanel
                teil={teil}
                auswahlForm={auswahl}
                aktivesSeitenlochIdx={werkzeug === "flaeche_skizze" ? bearbeiteSeitenlochIdx : null}
                aktiveSkizzeId={werkzeug === "skizze" ? aktiveSkizze.id : null}
                aktiveKantenOpId={werkzeug === "kante_bearbeiten" ? bearbeiteKantenOpId : null}
                kantenFehlerText={status3d.status === "fehler" ? status3d.fehlerText : undefined}
                onFormWaehlen={(idx) => {
                  setAuswahl(idx);
                  setMehr([]);
                  setWerkzeug("wahl");
                }}
                onFormToggleAktiv={(idx) => {
                  formen(
                    teil.formen.map((f, i) => (i === idx ? { ...f, aktiv: f.aktiv === false ? true : false } : f)),
                  );
                }}
                onFormLoeschen={(idx) => {
                  formen(teil.formen.filter((_, i) => i !== idx));
                  if (auswahl === idx) setAuswahl(null);
                }}
                onSkizzeOeffnen={(skizzeId) => {
                  const sk = (teil.skizzen ?? []).find((s) => s.id === skizzeId);
                  if (!sk) return;
                  setAktiveSkizze(sk);
                  setSkizzeStartPunkt(null);
                  setWerkzeug("skizze");
                }}
                onSkizzeToggleAktiv={(skizzeId) => {
                  const sk = (teil.skizzen ?? []).find((s) => s.id === skizzeId);
                  if (!sk) return;
                  const neuAktiv = sk.aktiv === false;
                  const zielFids = new Set(sk.zielFormFids ?? []);
                  const zielSlIds = new Set(sk.zielSeitenlochIds ?? []);
                  setHistorieFehler("");
                  onChange(
                    teile.map((t) =>
                      t.id === teil.id
                        ? {
                            ...t,
                            skizzen: (t.skizzen ?? []).map((s) => (s.id === skizzeId ? { ...s, aktiv: neuAktiv } : s)),
                            formen: t.formen.map((f) =>
                              (f.fid && zielFids.has(f.fid)) || f.fid?.startsWith(`${skizzeId}_`)
                                ? { ...f, aktiv: neuAktiv }
                                : f,
                            ),
                            seitenloecher: (t.seitenloecher ?? []).map((sl) =>
                              sl.id && zielSlIds.has(sl.id) ? { ...sl, aktiv: neuAktiv } : sl,
                            ),
                          }
                        : t,
                    ),
                  );
                }}
                onSkizzeLoeschen={(skizzeId) => {
                  const sk = (teil.skizzen ?? []).find((s) => s.id === skizzeId);
                  if (!sk) return;
                  const zielFids = new Set(sk.zielFormFids ?? []);
                  const zielSlIds = new Set(sk.zielSeitenlochIds ?? []);
                  setHistorieFehler("");
                  onChange(
                    teile.map((t) =>
                      t.id === teil.id
                        ? {
                            ...t,
                            skizzen: (t.skizzen ?? []).filter((s) => s.id !== skizzeId),
                            formen: t.formen.filter((f) => !(f.fid && zielFids.has(f.fid)) && !f.fid?.startsWith(`${skizzeId}_`)),
                            seitenloecher: (t.seitenloecher ?? []).filter((sl) => !sl.id || !zielSlIds.has(sl.id)),
                          }
                        : t,
                    ),
                  );
                }}
                onSeitenlochOeffnen={(idx) => {
                  const sl = (teil.seitenloecher ?? [])[idx];
                  if (!sl) return;
                  setFlaecheSkizze({
                    flaeche: sl.seite,
                    kontur: sl.art === "rund" ? "kreis" : "rechteck",
                    operation: sl.operation ?? "abziehen",
                    u_mm: sl.pos_mm,
                    v_mm: sl.z_mm,
                    b_mm: sl.b_mm ?? 10,
                    h_mm: sl.h_mm ?? 6,
                    d_mm: sl.d_mm ?? 6,
                    tiefe_mm: sl.tiefe_mm ?? 0,
                  });
                  setBearbeiteSeitenlochIdx(idx);
                  setWerkzeug("flaeche_skizze");
                }}
                onSeitenlochToggleAktiv={(idx) => {
                  onChange(
                    teile.map((t) =>
                      t.id === teil.id
                        ? {
                            ...t,
                            seitenloecher: (t.seitenloecher ?? []).map((sl, i) =>
                              i === idx ? { ...sl, aktiv: sl.aktiv === false ? true : false } : sl,
                            ),
                          }
                        : t,
                    ),
                  );
                }}
                onSeitenlochLoeschen={(idx) => {
                  onChange(
                    teile.map((t) =>
                      t.id === teil.id
                        ? { ...t, seitenloecher: (t.seitenloecher ?? []).filter((_, i) => i !== idx) }
                        : t,
                    ),
                  );
                  if (bearbeiteSeitenlochIdx === idx) setBearbeiteSeitenlochIdx(null);
                }}
                onKantenOpOeffnen={(opId) => {
                  const op = (teil.kanten_ops ?? []).find((x) => x.id === opId);
                  if (!op) return;
                  setBearbeiteKantenOpId(op.id);
                  setKanteArt(op.art);
                  setKanteWertText(String(op.wert_mm));
                  setKanteAktiv(op.aktiv);
                  setGewaehlteKanten(op.kanten);
                  setWerkzeug("kante_bearbeiten");
                }}
                onKantenOpToggleAktiv={(opId) => {
                  onChange(
                    teile.map((t) =>
                      t.id === teil.id
                        ? {
                            ...t,
                            kanten_ops: (t.kanten_ops ?? []).map((op) =>
                              op.id === opId ? { ...op, aktiv: !op.aktiv } : op,
                            ),
                          }
                        : t,
                    ),
                  );
                }}
                onKantenOpLoeschen={(opId) => {
                  onChange(
                    teile.map((t) =>
                      t.id === teil.id
                        ? { ...t, kanten_ops: (t.kanten_ops ?? []).filter((op) => op.id !== opId) }
                        : t,
                    ),
                  );
                  if (bearbeiteKantenOpId === opId) setBearbeiteKantenOpId(null);
                }}
              />
              </>
            )}
            {fehler.length > 0 && (
              <div className="alarm" role="alert" data-testid="zeichnen-fehler">
                {fehler.map((f) => (<p key={f}>{f}</p>))}
              </div>
            )}
              </>
            )}
          </div>
        </>
      )}
      </div>
      <footer className="workbench-statusleiste" data-testid="workbench-statusleiste">
        <span>Geometrie: <strong>{status3d.status === "fertig" ? "Aktuell" : status3d.status === "rechnet" ? "Rechnet …" : status3d.status === "fehler" ? "Prüfen" : "Bereit"}</strong></span>
        <span>Einheit: <strong>mm</strong></span>
        <span>Maße: <strong>{maß ? `${maß.breite} × ${maß.tiefe} × ${gesamthoehe(teil!)} mm` : "—"}</strong></span>
        <span>Volumen: <strong>{volumenAnzeige(status3d) || "—"}</strong></span>
        <span>Zeiger: <strong>{zeiger ? `${zeiger[0]} / ${zeiger[1]} mm` : "—"}</strong></span>
        <span>Raster: <strong>{raster} mm</strong></span>
      </footer>
    </div>
  );
}

/** Volumen für die Anzeige: ab 1 cm³ in cm³, darunter in mm³ (kleine Körper dürfen nicht als „0 cm³“ erscheinen). */
function volumenAnzeige(s: { volumenCm3: number; volumenMm3?: number }): string {
  const mm3 = s.volumenMm3 ?? 0;
  if (mm3 > 0 && mm3 < 1000) return `${formatMm(mm3, 1)} mm³`;
  return s.volumenCm3 > 0 ? `${s.volumenCm3} cm³` : "";
}

function formElement(f: Form) {
  if (f.typ === "rechteck") {
    return (
      <rect
        x={f.x}
        y={f.y}
        width={f.b}
        height={f.t}
        rx={f.radius || 0}
        ry={f.radius || 0}
        transform={f.winkel ? `rotate(${f.winkel} ${f.x + f.b / 2} ${f.y + f.t / 2})` : undefined}
      />
    );
  }
  if (f.typ === "kreis") return <circle cx={f.x} cy={f.y} r={f.r} />;
  if (f.typ === "kugel") return <g><circle cx={f.x} cy={f.y} r={f.r} /><ellipse cx={f.x} cy={f.y} rx={f.r} ry={f.r * 0.35} fill="none" strokeDasharray="2 1.5" /></g>;
  if (f.typ === "kegel") return <g><circle cx={f.x} cy={f.y} r={Math.max(f.r, f.r2 ?? 0)} />{(f.r2 ?? 0) > 0 && <circle cx={f.x} cy={f.y} r={f.r2} fill="none" strokeDasharray="2 1.5" />}</g>;
  if (f.typ === "ellipse") return <ellipse cx={f.x} cy={f.y} rx={f.rx} ry={f.ry} transform={f.winkel ? `rotate(${f.winkel} ${f.x} ${f.y})` : undefined} />;
  if (f.typ === "text") {
    // Vereinfachte Vorschau: das umschließende Rechteck mit der Schrift (der Export setzt die Pixelschrift)
    const { b, t } = textMasse(f.text, f.schrift_mm);
    return (
      <g>
        <rect x={f.x} y={f.y} width={b} height={t} />
        {!f.loch && <g transform={`translate(${f.x} ${f.y + t}) scale(1 -1)`}>
          <text x={0} y={t * 0.88} fontSize={t} textLength={b} lengthAdjust="spacingAndGlyphs" fontFamily="monospace" fill="#fff" stroke="none">{textNormal(f.text)}</text>
        </g>}
      </g>
    );
  }
  if (f.punkte.length < 3) return <polygon points="" />;
  if (f.radius && f.radius > 0) return <path d={gerundeterPfad(f.punkte, f.radius)} />;
  return <polygon points={f.punkte.map((p) => p.join(",")).join(" ")} />;
}

/** SVG-Pfad eines Vielecks mit Kreisbögen an den Ecken (wie im Export, Radius je Ecke begrenzt). */
function gerundeterPfad(punkte: Punkt[], radius: number): string {
  const n = punkte.length;
  const teile: string[] = [];
  const ecken = punkte.map((v, i) => {
    const p = punkte[(i + n - 1) % n];
    const q = punkte[(i + 1) % n];
    const a = [p[0] - v[0], p[1] - v[1]];
    const b = [q[0] - v[0], q[1] - v[1]];
    const la = Math.hypot(a[0], a[1]);
    const lb = Math.hypot(b[0], b[1]);
    const cos = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb)));
    const theta = Math.acos(cos);
    if (!(la > 0 && lb > 0) || theta < 1e-6 || theta > Math.PI - 1e-6) return { von: v, bis: v, r: 0, links: false };
    const tl = Math.min(radius / Math.tan(theta / 2), la / 2, lb / 2);
    const r = tl * Math.tan(theta / 2);
    const kreuz = a[0] * b[1] - a[1] * b[0];
    return {
      von: [v[0] + (a[0] / la) * tl, v[1] + (a[1] / la) * tl] as Punkt,
      bis: [v[0] + (b[0] / lb) * tl, v[1] + (b[1] / lb) * tl] as Punkt,
      r,
      links: kreuz < 0,
    };
  });
  ecken.forEach((e, i) => {
    teile.push(`${i === 0 ? "M" : "L"}${e.von[0]},${e.von[1]}`);
    if (e.r > 0) teile.push(`A${e.r},${e.r} 0 0 ${e.links ? 1 : 0} ${e.bis[0]},${e.bis[1]}`);
  });
  return teile.join(" ") + " Z";
}

function LageplanAnsicht({
  plan,
  teile,
  aktivId,
  onStart,
  onMove,
}: {
  plan: Lageplan;
  teile: Eigenteil[];
  aktivId: string;
  onStart: () => void;
  onMove: (x: number, y: number) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [zug, setZug] = useState<{ dx: number; dy: number } | null>(null);
  const aktiv = teile.find((t) => t.id === aktivId);

  function punkt(e: React.PointerEvent): [number, number] {
    const svg = ref.current;
    const m = svg?.getScreenCTM?.();
    if (!svg || !m) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    return [p.x, p.y];
  }

  return (
    <svg
      ref={ref}
      data-testid="lageplan"
      viewBox={`0 0 ${plan.breite} ${plan.tiefe}`}
      style={{ touchAction: "none", width: "100%", background: "var(--canvas-bg)", border: "1px solid var(--linie)", borderRadius: 8 }}
      onPointerMove={(e) => {
        if (!zug) return;
        const [px, py] = punkt(e);
        onMove(Math.max(0, Math.round(px - zug.dx)), Math.max(0, Math.round(py - zug.dy)));
      }}
      onPointerUp={() => setZug(null)}
    >
      <rect x={0} y={0} width={plan.breite} height={plan.tiefe} fill="#fff" stroke="#0F1F3A" strokeWidth={1.2} />
      {plan.platten.map((p, i) => (
        <rect key={i} x={p.links_mm} y={p.vorne_mm} width={p.breite_mm} height={p.tiefe_mm} fill="none" stroke="#00AE42" strokeWidth={0.8} />
      ))}
      {plan.boxen.map((b) => (
        <rect key={b.id} x={b.links_mm} y={b.vorne_mm} width={b.breite_mm} height={b.tiefe_mm} fill="#D9F5E5" fillOpacity={0.85} stroke="#0F1F3A" strokeWidth={0.5} />
      ))}
      {teile.map((t) => {
        const r = t.platziert ? rechteckMm(t) : null;
        if (!r) return null;
        const istAktiv = t.id === aktivId;
        return (
          <g key={t.id}>
            <rect
              x={r.x}
              y={r.y}
              width={r.b}
              height={r.t}
              fill={istAktiv ? "#00AE42" : "#E4E7EB"}
              stroke="#0F1F3A"
              strokeWidth={istAktiv ? 1.2 : 0.5}
              style={{ cursor: istAktiv ? "move" : "default" }}
              data-testid={istAktiv ? "lageplan-teil" : undefined}
              onPointerDown={(e) => {
                if (!istAktiv || !aktiv) return;
                onStart();
                e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                const [px, py] = punkt(e);
                setZug({ dx: px - aktiv.x_mm, dy: py - aktiv.y_mm });
              }}
            />
            <text x={r.x + 2} y={r.y + 8} fontSize={7} fill="#0F1F3A" pointerEvents="none">{t.id}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Hell bis dunkel je nach Oberkante der Form: höhere Formen erscheinen dunkler. */
function hoehenFarbe(anteil: number): string {
  const von = [232, 248, 238];
  const bis = [0, 140, 53];
  const mix = von.map((v, i) => Math.round(v + (bis[i] - v) * anteil));
  return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
}

function MusterPanel({
  form,
  rahmen,
  teilHoehe,
  anzahlFormen,
  meldung,
  onMeldung,
  onAdd,
  onErsetzen,
}: {
  form: FormTyp;
  rahmen: [number, number, number, number] | null;
  teilHoehe: number;
  anzahlFormen: number;
  meldung: string;
  onMeldung: (text: string) => void;
  onAdd: (neu: FormTyp[]) => void;
  onErsetzen: (neu: FormTyp) => void;
}) {
  const vorschlag = abstandsvorschlag(form);
  const mitteStart = rahmen ? ([(rahmen[0] + rahmen[2]) / 2, (rahmen[1] + rahmen[3]) / 2] as [number, number]) : formMitte(form);
  // Eingaben bleiben als Text stehen und werden erst beim Erzeugen ausgewertet.
  const [spalten, setSpalten] = useState("3");
  const [zeilen, setZeilen] = useState("1");
  const [abstandX, setAbstandX] = useState(String(vorschlag.x));
  const [abstandY, setAbstandY] = useState(String(vorschlag.y));
  const [anzahl, setAnzahl] = useState("6");
  const [winkel, setWinkel] = useState("360");
  const [mitteX, setMitteX] = useState(String(mitteStart[0]));
  const [mitteY, setMitteY] = useState(String(mitteStart[1]));
  const [ersetzen, setErsetzen] = useState(false);
  const setMeldung = onMeldung;

  function hinzufuegen(neu: FormTyp[], text: string) {
    if (neu.length === 0) {
      setMeldung("Es entstehen keine neuen Formen.");
      return;
    }
    if (anzahlFormen + neu.length > MAX_FORMEN) {
      setMeldung(`Zu viele Formen: höchstens ${MAX_FORMEN} je Teil.`);
      return;
    }
    onAdd(neu);
    setMeldung(`${neu.length} ${neu.length === 1 ? "Form" : "Formen"} ${text}.`);
  }

  const zahl = (wert: string, standard: number) => {
    const n = Number(wert.trim().replace(",", "."));
    return wert.trim() !== "" && Number.isFinite(n) ? n : standard;
  };
  const ganz = (wert: string, standard: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(zahl(wert, standard))));

  return (
    <details className="muster" data-testid="muster">
      <summary>Muster, Kopie und Spiegeln</summary>
      <div className="knopfzeile">
        <button type="button" data-testid="form-kopieren" onClick={() => hinzufuegen([kopieren(form, 5, 5)], "kopiert, um 5 / 5 mm versetzt")}>
          Form kopieren
        </button>
      </div>

      <h3>Reihe oder Gitter</h3>
      <div className="formular">
        <label>
          Spalten
          <input data-testid="muster-spalten" inputMode="numeric" value={spalten} onChange={(e) => setSpalten(e.target.value)} />
        </label>
        <label>
          Zeilen
          <input data-testid="muster-zeilen" inputMode="numeric" value={zeilen} onChange={(e) => setZeilen(e.target.value)} />
        </label>
        <label>
          Abstand X (mm, von Mitte zu Mitte)
          <input data-testid="muster-abstand-x" inputMode="decimal" value={abstandX} onChange={(e) => setAbstandX(e.target.value)} />
        </label>
        <label>
          Abstand Y (mm)
          <input data-testid="muster-abstand-y" inputMode="decimal" value={abstandY} onChange={(e) => setAbstandY(e.target.value)} />
        </label>
      </div>
      <button type="button" data-testid="muster-gitter" onClick={() => hinzufuegen(
            gitter(form, ganz(spalten, 3, 1, 50), ganz(zeilen, 1, 1, 50), zahl(abstandX, vorschlag.x), zahl(abstandY, vorschlag.y)),
            "als Gitter erzeugt",
          )}>
        Gitter erzeugen
      </button>

      <h3>Kreismuster</h3>
      {laesstSichDrehen(form) ? (
        <>
          <div className="formular">
            <label>
              Anzahl (mit Original)
              <input data-testid="kreis-anzahl" inputMode="numeric" value={anzahl} onChange={(e) => setAnzahl(e.target.value)} />
            </label>
            <label>
              Gesamtwinkel (360 = Vollkreis)
              <input data-testid="kreis-winkel" inputMode="decimal" value={winkel} onChange={(e) => setWinkel(e.target.value)} />
            </label>
            <label>
              Mitte x (mm)
              <input data-testid="kreis-mitte-x" inputMode="decimal" value={mitteX} onChange={(e) => setMitteX(e.target.value)} />
            </label>
            <label>
              Mitte y (mm)
              <input data-testid="kreis-mitte-y" inputMode="decimal" value={mitteY} onChange={(e) => setMitteY(e.target.value)} />
            </label>
          </div>
          <button type="button" data-testid="muster-kreis" onClick={() => hinzufuegen(
                kreismuster(form, [zahl(mitteX, mitteStart[0]), zahl(mitteY, mitteStart[1])], ganz(anzahl, 6, 2, 100), zahl(winkel, 360)),
                "im Kreis angeordnet",
              )}>
            Kreismuster erzeugen
          </button>
        </>
      ) : (
        <p className="leise">{istGedreht3d(form) ? "Eine in 3D gedrehte Form lässt sich nicht im Kreis anordnen. Erst die Drehung zurücksetzen." : "Ein Rechteck mit Keil lässt sich nicht drehen, daher gibt es dafür kein Kreismuster."}</p>
      )}

      <h3>Spiegeln</h3>
      <label className="check">
        <input type="checkbox" data-testid="spiegeln-ersetzen" checked={ersetzen} onChange={(e) => setErsetzen(e.target.checked)} />
        Original ersetzen (statt Spiegelkopie)
      </label>
      <p className="leise">{rahmen ? "Achse: Mitte der übrigen Formen." : "Achse: Mitte dieser Form."}</p>
      {istGedreht3d(form) && <p className="leise" data-testid="spiegeln-gedreht">Eine in 3D gedrehte Form lässt sich nicht spiegeln. Erst die Drehung zurücksetzen.</p>}
      <div className="knopfzeile">
        {(["x", "y"] as const).map((achse) => {
          const pos = achse === "x" ? (rahmen ? (rahmen[0] + rahmen[2]) / 2 : formMitte(form)[0]) : rahmen ? (rahmen[1] + rahmen[3]) / 2 : formMitte(form)[1];
          return (
            <button
              key={achse}
              type="button"
              data-testid={`spiegeln-${achse}`}
              disabled={istGedreht3d(form)}
              onClick={() => {
                const neu = spiegeln(form, achse, pos, teilHoehe);
                if (ersetzen) {
                  onErsetzen(neu);
                  setMeldung("Form gespiegelt.");
                } else {
                  hinzufuegen([neu], "gespiegelt kopiert");
                }
              }}
            >
              {achse === "x" ? "Links ↔ rechts spiegeln" : "Vorn ↔ hinten spiegeln"}
            </button>
          );
        })}
      </div>
      {meldung && <p className="leise" data-testid="muster-meldung">{meldung}</p>}
    </details>
  );
}

/** Position des Eingabefelds über dem Maß: Weltpunkt (x, y nach unten) in Pixel relativ zum Blatt. */
function masseEingabePosition(svg: SVGSVGElement | null, x: number, ySvg: number): React.CSSProperties {
  const basis: React.CSSProperties = { position: "absolute", width: 76, transform: "translate(-50%, -50%)", zIndex: 2, textAlign: "center" };
  const m = svg?.getScreenCTM?.();
  if (!svg || !m || !svg.parentElement) return { ...basis, left: "50%", top: 8 };
  const pt = svg.createSVGPoint();
  pt.x = x;
  pt.y = ySvg;
  const p = pt.matrixTransform(m);
  const rahmen = svg.parentElement.getBoundingClientRect();
  return { ...basis, left: p.x - rahmen.left, top: p.y - rahmen.top };
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function ImportPanel({ onEinfuegen }: { onEinfuegen: (neu: Partial<Eigenteil>) => void }) {
  const [datei, setDatei] = useState<{ name: string; ergebnis: ImportErgebnis } | null>(null);
  const [massstab, setMassstab] = useState("1");
  const [hoehe, setHoehe] = useState("10");
  const [fehler, setFehler] = useState("");
  const [stlFehler, setStlFehler] = useState("");
  const [stlInfo, setStlInfo] = useState("");

  async function einlesenStl(f?: File) {
    setStlFehler("");
    setStlInfo("");
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      const stl = leseStlBuffer(buf, f.name);
      const b = bereinigen(stl.bbox_mm[3] - stl.bbox_mm[0]);
      const t = bereinigen(stl.bbox_mm[4] - stl.bbox_mm[1]);
      const h = bereinigen(stl.bbox_mm[5] - stl.bbox_mm[2]);
      onEinfuegen({
        name: f.name.replace(/\.stl$/i, "").trim() || "STL-Modell",
        hoehe_mm: Math.max(MASS_MIN_MM, h),
        formen: [],
        mesh_stl: stl,
        x_mm: 0,
        y_mm: 0,
        z_mm: 0,
        drehung: 0,
      });
      setStlInfo(`${f.name} (${b} × ${t} × ${h} mm, ${stl.dreiecke} Dreiecke) eingefügt.`);
    } catch (err) {
      setStlFehler(err instanceof Error ? err.message : "Die STL-Datei ließ sich nicht lesen.");
    }
  }

  async function einlesen(file: File | undefined) {
    setFehler("");
    setDatei(null);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setFehler("Die Datei ist größer als 5 MB.");
      return;
    }
    try {
      const text = await dateiText(file);
      const dxf = /\.dxf$/i.test(file.name) || (!/\.svg$/i.test(file.name) && /^\s*0\s*\r?\n\s*SECTION/.test(text));
      const ergebnis = dxf ? leseDxf(text) : leseSvg(text);
      setDatei({ name: file.name, ergebnis });
      setMassstab(String(Math.round(ergebnis.einheitMm * 1e6) / 1e6).replace(".", ","));
    } catch {
      setFehler("Die Datei ließ sich nicht lesen.");
    }
  }

  const faktor = Number(massstab.trim().replace(",", "."));
  const hoeheMm = Number(hoehe.trim().replace(",", "."));
  const vorschau = datei ? zuFormen(datei.ergebnis, faktor) : null;
  const gueltig = Boolean(vorschau && vorschau.formen.some((f) => !f.loch) && Number.isFinite(hoeheMm) && hoeheMm >= MASS_MIN_MM && hoeheMm <= 256);

  return (
    <div className="import-panel" data-testid="import-panel">
      <label>
        Umriss importieren (SVG oder DXF)
        <input type="file" data-testid="import-datei" accept=".svg,.dxf,image/svg+xml" onChange={(e) => einlesen(e.target.files?.[0])} />
      </label>
      <label style={{ marginTop: "0.45rem" }}>
        3D-Modell importieren (STL)
        <input
          type="file"
          data-testid="import-stl-datei"
          accept=".stl,model/stl"
          onChange={(e) => {
            void einlesenStl(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {stlFehler && <p className="alarm" role="alert" data-testid="import-stl-fehler">{stlFehler}</p>}
      {stlInfo && <p className="leise" data-testid="import-stl-info">{stlInfo}</p>}
      {fehler && <p className="alarm" role="alert">{fehler}</p>}
      {datei && vorschau && (
        <div data-testid="import-vorschau">
          <p>
            <strong>{datei.name}</strong>
            <br />
            {vorschau.formen.length === 0
              ? "Keine Formen."
              : `${vorschau.formen.length} Formen, davon ${vorschau.anzahlLoecher} Löcher, ${vorschau.breite} × ${vorschau.tiefe} mm.`}
          </p>
          <label>
            Maßstab (mm je Einheit der Datei)
            <input data-testid="import-massstab" inputMode="decimal" value={massstab} onChange={(e) => setMassstab(e.target.value)} />
          </label>
          <label>
            Höhe des Teils (mm)
            <input data-testid="import-hoehe" inputMode="decimal" value={hoehe} onChange={(e) => setHoehe(e.target.value)} />
          </label>
          {vorschau.hinweise.length > 0 && (
            <ul className="leise" data-testid="import-hinweise">
              {vorschau.hinweise.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
          <div className="knopfzeile">
            <button
              type="button"
              className="primaer"
              data-testid="import-einfuegen"
              disabled={!gueltig}
              onClick={() => {
                onEinfuegen({ name: datei.name.replace(/\.[^.]+$/, "") || "Import", hoehe_mm: hoeheMm, formen: vorschau.formen });
                setDatei(null);
              }}
            >
              Als neues Teil einfügen
            </button>
            <button type="button" onClick={() => setDatei(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function formSymbol(f: Form) {
  if (f.typ === "rechteck") {
    if (f.radius && f.radius >= Math.min(f.b, f.t) / 2 - 1e-6) return <IconLangloch size={14} />;
    return <IconQuader size={14} />;
  }
  if (f.typ === "kreis") {
    if (f.lochkreis_id) return <IconLochkreis size={14} />;
    return f.loch ? <IconBohrung size={14} /> : <IconZylinder size={14} />;
  }
  if (f.typ === "kugel") return <IconKugel size={14} />;
  if (f.typ === "kegel") return <IconKegel size={14} />;
  if (f.typ === "ellipse") return <IconEllipse size={14} />;
  if (f.typ === "text") return <IconText size={14} />;
  return <IconVieleck size={14} />;
}
