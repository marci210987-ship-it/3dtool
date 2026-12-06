import { bedingungenAnwenden } from "./bedingungen";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { api, gesundheit, jobStatus, leereSchublade, Schublade } from "./api";
import { useSicherung } from "./sicherung";
import { Druckprofile } from "./druckprofile";
import { Ansicht3D } from "./ansicht3d";
import { Editor } from "./editor";
import { ErsatzArt, Ersatzteil, ErsatzteilAnsicht } from "./ersatzteile";
import { KabelArt, Kabelteil, KabelAnsicht, profilKopieren } from "./kabel";
import { GehaeuseAnsicht, GehaeuseDaten, Vorlage, gehaeuseZahlen } from "./gehaeuse";
import { Box, KATALOG } from "./layout";
import { Vorschau } from "./preview";
import {
  anProjekt,
  boxVonServer,
  type Ergebnis,
  ersatzStart,
  kabelStart,
  neuesErsatzteil,
  neuesKabelteil,
  parameterZahlen,
  type Plan,
} from "./projekt_mapper";
import { Einstellungen, ErgebnisAnsicht, Start } from "./start_ansichten";
import { Eigenteil, neuesTeil, teilVonServer } from "./zeichnen";
import { type MeineVorlage, Zeichnen } from "./zeichenblatt";

type Ansicht = "start" | "arbeit" | "einstellungen" | "ersatz" | "kabel" | "gehaeuse";
type Thema = "system" | "light" | "dark";

export function App() {
  const [thema, setThema] = useState<Thema>(() => {
    const gespeichert = typeof localStorage !== "undefined" ? localStorage.getItem("cadstudio_theme") : null;
    return gespeichert === "light" || gespeichert === "dark" || gespeichert === "system" ? gespeichert : "system";
  });
  const [ansicht, setAnsicht] = useState<Ansicht>("start");
  const [letzteAnsicht, setLetzteAnsicht] = useState<Exclude<Ansicht, "einstellungen">>("start");
  const [schritt, setSchritt] = useState(1);
  const [name, setName] = useState("Schublade");
  const [notiz, setNotiz] = useState("");
  const [schublade, setSchublade] = useState<Schublade>(leereSchublade());
  const [boxen, setBoxen] = useState<Box[]>([]);
  const [eigene, setEigene] = useState<Eigenteil[]>([]);
  const [nurEigene, setNurEigene] = useState(false);
  const [ersatzteile, setErsatzteile] = useState<Ersatzteil[]>([]);
  const [nurErsatz, setNurErsatz] = useState(false);
  const [ersatzKatalog, setErsatzKatalog] = useState<ErsatzArt[]>([]);
  const [ersatzAktiv, setErsatzAktiv] = useState<string | null>(null);
  const [ersatzFehler, setErsatzFehler] = useState<string[]>([]);
  const [ersatzSoll, setErsatzSoll] = useState<number[] | null>(null);
  const [kabel, setKabel] = useState<Kabelteil[]>([]);
  const [nurKabel, setNurKabel] = useState(false);
  const [kabelKatalog, setKabelKatalog] = useState<KabelArt[]>([]);
  const [kabelAktiv, setKabelAktiv] = useState<string | null>(null);
  const [kabelFehler, setKabelFehler] = useState<string[]>([]);
  const [kabelSoll, setKabelSoll] = useState<number[] | null>(null);
  const [kabelStuecke, setKabelStuecke] = useState(1);
  const [gehaeuse, setGehaeuse] = useState<GehaeuseDaten>({ oeffnungen: [] });
  const gehaeuseStandard = useRef<GehaeuseDaten | null>(null);
  const [nurGehaeuse, setNurGehaeuse] = useState(false);

  useEffect(() => {
    if (typeof localStorage !== "undefined") localStorage.setItem("cadstudio_theme", thema);
    const anwenden = () => {
      const dunkel =
        thema === "dark" ||
        (thema === "system" && typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches));
      document.documentElement.dataset.theme = dunkel ? "dark" : "light";
    };
    anwenden();
    if (thema !== "system" || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", anwenden);
    return () => mq.removeEventListener?.("change", anwenden);
  }, [thema]);
  const [vorlagen, setVorlagen] = useState<Record<string, Vorlage>>({});
  const [gehaeuseFehler, setGehaeuseFehler] = useState<string[]>([]);
  const [gehaeuseSoll, setGehaeuseSoll] = useState<{ korpus: number[]; deckel: number[] } | null>(null);
  const [meineVorlagen, setMeineVorlagen] = useState<MeineVorlage[]>([]);
  const [wuensche, setWuensche] = useState<Record<string, number>>({});
  // Zu jedem Wunsch: gewünschte Seite der Schublade und Gruppe (zusammen platzieren)
  const [wunschZusatz, setWunschZusatz] = useState<Record<string, { seite: string; gruppe: string }>>({});
  const [restFuellen, setRestFuellen] = useState(true);
  const [fuellstil, setFuellstil] = useState("einheitlich");
  const [plan, setPlan] = useState<Plan | null>(null);
  // Antworten von „plane“ können außer der Reihe eintreffen: nur die jüngste Anfrage darf den Plan setzen
  const planNr = useRef(0);
  const projektBegonnen = useRef(false);
  async function planAbrufen(projektDaten: Record<string, unknown>) {
    const nr = ++planNr.current;
    const antwort = await api<Plan>("plane", { projekt: projektDaten });
    return { antwort, aktuell: nr === planNr.current };
  }
  const [dienst, setDienst] = useState<boolean | null>(null);
  const [recent, setRecent] = useState<Array<{ pfad: string; name: string }>>([]);
  const [einstellungen, setEinstellungen] = useState<Record<string, unknown>>({});
  const [freecad, setFreecad] = useState<Record<string, unknown> | null>(null);
  const [speicherpfad, setSpeicherpfad] = useState("");
  const [meldung, setMeldung] = useState("");
  const [jobText, setJobText] = useState("");
  const [ergebnis, setErgebnis] = useState<Ergebnis | null>(null);
  const [rechnet, setRechnet] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [abbruch, setAbbruch] = useState(false);
  const [exportUmfang, setExportUmfang] = useState<"alle_sichtbaren" | "ausgewaehltes" | "ausgewaehlte" | "projekt">("alle_sichtbaren");
  const [exportKontext, setExportKontext] = useState<{ aktivTeilId: string; teilIds: string[] }>({ aktivTeilId: "", teilIds: [] });

  const exportEigene = useMemo(() => {
    if (!nurEigene) return eigene;
    if (exportUmfang === "ausgewaehltes") {
      const ziel = eigene.find((t) => t.id === exportKontext.aktivTeilId);
      return ziel ? [ziel] : [];
    }
    if (exportUmfang === "ausgewaehlte" && exportKontext.teilIds.length > 0) {
      const menge = new Set(exportKontext.teilIds);
      const gefiltert = eigene.filter((t) => menge.has(t.id));
      if (gefiltert.length > 0) return gefiltert;
    }
    if (exportUmfang === "alle_sichtbaren") {
      const sichtbar = eigene.filter((t) => t.sichtbar !== false);
      return sichtbar;
    }
    if (exportUmfang === "ausgewaehlte") return [];
    return eigene;
  }, [nurEigene, eigene, exportUmfang, exportKontext]);

  const exportProjekt = useMemo(
    () => anProjekt(name, schublade, boxen, exportEigene, nurEigene, ersatzteile, nurErsatz, kabel, nurKabel, gehaeuse, nurGehaeuse, notiz),
    [name, schublade, boxen, exportEigene, nurEigene, ersatzteile, nurErsatz, kabel, nurKabel, gehaeuse, nurGehaeuse, notiz],
  );

  const projekt = useMemo(
    () => anProjekt(name, schublade, boxen, eigene, nurEigene, ersatzteile, nurErsatz, kabel, nurKabel, gehaeuse, nurGehaeuse, notiz),
    [name, schublade, boxen, eigene, nurEigene, ersatzteile, nurErsatz, kabel, nurKabel, gehaeuse, nurGehaeuse, notiz],
  );

  useEffect(() => {
    if (schritt !== 5 || !nurEigene) return;
    let aktiv = true;
    void planAbrufen(exportProjekt)
      .then(({ antwort, aktuell }) => {
        if (aktiv && aktuell && antwort.result) setPlan(antwort.result);
      })
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [schritt, nurEigene, exportProjekt]);

  const sicherung = useSicherung(projekt, speicherpfad, ansicht !== "start" && ansicht !== "einstellungen");
  useEffect(() => { setErgebnis(null); }, [projekt]);
  const aktuellerProjektstand = useRef(projekt);
  aktuellerProjektstand.current = projekt;

  useEffect(() => {
    let aktiv = true;
    (async () => {
      for (let versuch = 0; versuch < 5 && aktiv; versuch += 1) {
        if (await gesundheit()) {
          if (aktiv) setDienst(true);
          return;
        }
        await new Promise((warten) => setTimeout(warten, 400));
      }
      if (aktiv) setDienst(false);
    })();
    api<Record<string, unknown>[]>("recent").then((r) => setRecent((r.result as Array<{ pfad: string; name: string }>) || [])).catch(() => undefined);
    api<Record<string, unknown>>("settings_get").then((r) => {
      if (r.result) {
        setEinstellungen(r.result);
        if (projektBegonnen.current) return;
        const neueSchublade = leereSchublade({
          ...schublade,
          spiel_mm: Number(r.result?.schubladenspiel_mm ?? schublade.spiel_mm),
          verbinder_spiel_mm: Number(r.result?.verbinder_spiel_mm ?? schublade.verbinder_spiel_mm),
          wandstaerke_mm: Number(r.result?.wandstaerke_mm ?? schublade.wandstaerke_mm),
          material: String(r.result?.material ?? schublade.material),
          nutzhoehe_mm: Number(r.result?.nutzhoehe_mm ?? schublade.nutzhoehe_mm),
          bauraum_mm: (r.result?.bauraum_mm as number[]) ?? schublade.bauraum_mm,
        });
        setSchublade(neueSchublade);
        sicherung.basisSetzen(anProjekt(name, neueSchublade, boxen, eigene, nurEigene, ersatzteile, nurErsatz, kabel, nurKabel, gehaeuse, nurGehaeuse, notiz));
      }
    }).catch(() => undefined);
    (async () => {
      for (let versuch = 0; versuch < 5 && aktiv; versuch += 1) {
        try {
          const r = await api<MeineVorlage[]>("vorlagen");
          if (aktiv) setMeineVorlagen((r.result as MeineVorlage[]) || []);
          return;
        } catch {
          await new Promise((warten) => setTimeout(warten, 400));
        }
      }
    })();
    api("detect", { probe: false }).then((r) => setFreecad((r.result as Record<string, unknown>) || null)).catch(() => undefined);
    api<ErsatzArt[]>("ersatz_katalog").then((r) => setErsatzKatalog(r.result || [])).catch(() => undefined);
    api<KabelArt[]>("kabel_katalog").then((r) => setKabelKatalog(r.result || [])).catch(() => undefined);
    api<{ vorlagen: Record<string, Vorlage>; standard: GehaeuseDaten }>("gehaeuse_vorlagen")
      .then((r) => {
        if (!r.result) return;
        setVorlagen(r.result.vorlagen || {});
        // Eine verspätete (zweite) Antwort darf Eingaben des Benutzers nicht auf die Standardwerte zurücksetzen
        gehaeuseStandard.current = r.result.standard;
        setGehaeuse((alt) => (alt.innen_b_mm ? alt : r.result!.standard));
      })
      .catch(() => undefined);
    return () => {
      aktiv = false;
    };
  }, []);

  async function rasterBerechnen(naechsterSchritt = true) {
    setMeldung("");
    const { antwort, aktuell } = await planAbrufen(projekt);
    if (!antwort.ok || !antwort.result) {
      setMeldung(antwort.fehler || "Das Raster konnte nicht berechnet werden.");
      return;
    }
    if (aktuell) setPlan(antwort.result);
    if (naechsterSchritt) setSchritt(2);
  }

  async function boxenAktualisieren(neu: Box[]) {
    setBoxen(neu);
    setErgebnis(null);
    const { antwort, aktuell } = await planAbrufen(anProjekt(name, schublade, neu, eigene, nurEigene));
    if (aktuell && antwort.result) setPlan(antwort.result);
  }

  async function vorlageSpeichern(vorlagenName: string, teil: Eigenteil): Promise<string | null> {
    const antwort = await api<MeineVorlage[]>("vorlage_save", { name: vorlagenName, teil });
    if (!antwort.ok) return antwort.fehler || "Die Vorlage ließ sich nicht speichern.";
    setMeineVorlagen((antwort.result as MeineVorlage[]) || []);
    return null;
  }

  async function vorlageLoeschen(id: string) {
    const antwort = await api<MeineVorlage[]>("vorlage_delete", { id });
    if (antwort.ok) setMeineVorlagen((antwort.result as MeineVorlage[]) || []);
  }

  async function eigeneAktualisieren(neu: Eigenteil[]) {
    setEigene(neu);
    setErgebnis(null);
    const { antwort, aktuell } = await planAbrufen(anProjekt(name, schublade, boxen, neu, nurEigene));
    if (aktuell && antwort.result) setPlan(antwort.result);
  }

  async function automatischFuellen(mitWuenschen = false) {
    setMeldung("");
    const liste = mitWuenschen
      ? Object.entries(wuensche)
          .filter(([, anzahl]) => anzahl > 0)
          .map(([sorte, anzahl]) => ({ sorte, anzahl, seite: wunschZusatz[sorte]?.seite || "egal", gruppe: wunschZusatz[sorte]?.gruppe || "" }))
      : [];
    const antwort = await api<{ neu: number; hinweise?: string[] }>("autofill", {
      projekt,
      max_zellen: 3,
      wuensche: liste,
      rest_fuellen: mitWuenschen ? restFuellen : true,
      stil: fuellstil,
    });
    if (!antwort.ok || !antwort.projekt) {
      setMeldung(antwort.fehler || "Die Schublade ließ sich nicht automatisch füllen.");
      return;
    }
    const roh = antwort.projekt as Record<string, unknown>;
    const neueBoxen = ((roh.boxen as Array<Record<string, unknown>>) || []).map(boxVonServer);
    await boxenAktualisieren(neueBoxen);
    const hinweise = (antwort.result?.hinweise || []).join(" ");
    setMeldung(`${antwort.result?.neu ?? 0} Boxen ergänzt. Vorhandene Boxen blieben unverändert. ${hinweise}`.trim());
  }

  const speicherSeq = useRef(0);
  const ladeSeq = useRef(0);
  const exportSeq = useRef(0);
  const speicherWarteschlange = useRef(Promise.resolve());
  const projektIdentitaet = useRef<{ id: string; pfad: string } | null>(null);
  const zeichenHistorieRef = useRef<{ vergangen: Eigenteil[][]; zukunft: Eigenteil[][] }>({ vergangen: [], zukunft: [] });

  function identitaet() {
    return projektIdentitaet.current ??= { id: crypto.randomUUID(), pfad: "" };
  }

  function projektWechseln(pfad = "") {
    projektIdentitaet.current = { id: crypto.randomUUID(), pfad };
    ladeSeq.current += 1;
    planNr.current += 1;
    exportSeq.current += 1;
    zeichenHistorieRef.current = { vergangen: [], zukunft: [] };
    setRechnet(false);
    setJobId(null);
    setJobText("");
    setAbbruch(false);
    setErgebnis(null);
  }

  function ladenBeginnen() {
    const seq = ++ladeSeq.current;
    const id = identitaet();
    const stand = projektBegonnen.current ? aktuellerProjektstand.current : null;
    return () => seq === ladeSeq.current && projektIdentitaet.current === id && (stand === null || aktuellerProjektstand.current === stand);
  }

  function speichern() {
    const seq = ++speicherSeq.current;
    const id = identitaet();
    const zielPfad = speicherpfad;
    const ersterSpeicherstand = !id.pfad;
    const zuSpeichern = projekt;
    const aktuell = () => projektIdentitaet.current === id && seq === speicherSeq.current;
    const schreiben = async () => {
      try {
        const sende = (ersetzen: boolean) => api("save", { path: zielPfad || (ersterSpeicherstand ? id.pfad : ""), projekt: zuSpeichern, speicher_id: id.id, speicher_folge: seq, eigener_pfad: id.pfad, ersetzen });
        let antwort = await sende(false);
        if (!antwort.ok && (antwort as { existiert?: boolean }).existiert) {
          if (window.confirm(`${antwort.fehler}
Soll sie überschrieben werden?`)) antwort = await sende(true);
        }
        if (antwort.ok && antwort.pfad) id.pfad = antwort.pfad;
        if (!aktuell()) return;
        if (!antwort.ok) {
          setMeldung(antwort.fehler || "Speichern fehlgeschlagen.");
          return;
        }
        sicherung.gespeichert(zuSpeichern);
        setSpeicherpfad(id.pfad);
        setMeldung(`Gespeichert: ${antwort.pfad}`);
        void api<Array<{ pfad: string; name: string }>>("recent").then((liste) => {
          if (aktuell()) setRecent(liste.result || []);
        }).catch(() => {});
      } catch {
        if (aktuell()) setMeldung("Speichern fehlgeschlagen. Der lokale Dienst antwortet nicht.");
      }
    };
    speicherWarteschlange.current = speicherWarteschlange.current.then(schreiben);
    return speicherWarteschlange.current;
  }

  async function oeffnen(pfad: string) {
    if (!sicherung.wechseln()) return;
    const aktuell = ladenBeginnen();
    try {
      const antwort = await api("load", { path: pfad });
      if (!aktuell()) return;
      if (!antwort.ok || !antwort.projekt) {
        setMeldung(antwort.fehler || "Projekt ließ sich nicht öffnen.");
        return;
      }
      await uebernehmen(antwort.projekt as Record<string, unknown>, antwort.pfad || pfad);
    } catch { if (aktuell()) setMeldung("Projekt konnte nicht geladen werden. Bitte Dienst prüfen."); }
  }

  async function uebernehmen(roh: Record<string, unknown>, pfad: string, wiederherstellung = false) {
    // Erst vollständig lesen und Bedingungen lösen, damit ein defekter Import nicht das offene Projekt ersetzt.
    const geladenName = String(roh.name || "Schublade");
    const geladenSchublade = leereSchublade(roh.schublade as Partial<Schublade>);
    const geladenBoxen = ((roh.boxen as Array<Record<string, unknown>>) || []).map(boxVonServer);
    // Eine gespeicherte Bedingung, die ein Maß unter die Mindestgröße bringt (B4-04), darf das Öffnen nicht verhindern und das Maß
    // nicht verändern: Das Bauteil bleibt wie gespeichert, der Konflikt wird gemeldet und lässt sich im Bedingungs-Panel korrigieren.
    const kopplungsKonflikte: string[] = [];
    const geladeneEigene = ((roh.eigene as Array<Record<string, unknown>>) || []).map((t) => {
      const teil = teilVonServer(t);
      try {
        return bedingungenAnwenden(teil);
      } catch (e) {
        kopplungsKonflikte.push(`${teil.name}: ${(e as Error).message}`);
        return teil;
      }
    });
    const geladenNurEigene = Boolean(roh.nur_eigene);
    const geladeneErsatz = ((roh.ersatzteile as Ersatzteil[]) || []).map((e) => ({ ...e, parameter: { ...(e.parameter || {}) } }));
    const geladenNurErsatz = Boolean(roh.nur_ersatz);
    const geladenesKabel = ((roh.kabel as Kabelteil[]) || []).map((e) => ({ ...e, parameter: { ...(e.parameter || {}) } }));
    const geladenNurKabel = Boolean(roh.nur_kabel);
    const geladenesGehaeuse = (roh.gehaeuse as GehaeuseDaten) || { oeffnungen: [] };
    const geladenNurGehaeuse = Boolean(roh.nur_gehaeuse);
    const geladeneNotiz = typeof roh.notiz === "string" ? roh.notiz : "";
    const normalisiert = anProjekt(geladenName, geladenSchublade, geladenBoxen, geladeneEigene, geladenNurEigene, geladeneErsatz, geladenNurErsatz, geladenesKabel, geladenNurKabel, geladenesGehaeuse, geladenNurGehaeuse, geladeneNotiz);

    projektWechseln(pfad);
    const id = projektIdentitaet.current;
    projektBegonnen.current = true;
    setName(geladenName);
    setNotiz(geladeneNotiz);
    setSchublade(geladenSchublade);
    setBoxen(geladenBoxen);
    setEigene(geladeneEigene);
    setNurEigene(geladenNurEigene);
    setErsatzteile(geladeneErsatz);
    setNurErsatz(geladenNurErsatz);
    setErsatzAktiv(geladeneErsatz[0]?.id ?? null);
    setKabel(geladenesKabel);
    setNurKabel(geladenNurKabel);
    setKabelAktiv(geladenesKabel[0]?.id ?? null);
    setGehaeuse({ ...geladenesGehaeuse, oeffnungen: geladenesGehaeuse.oeffnungen || [] });
    setNurGehaeuse(geladenNurGehaeuse);
    setSpeicherpfad(pfad);
    setErgebnis(null);
    setPlan(null);
    setSchritt(geladenNurEigene ? 4 : 1);
    setAnsicht(geladenNurGehaeuse ? "gehaeuse" : geladenNurKabel ? "kabel" : geladenNurErsatz ? "ersatz" : "arbeit");
    setMeldung(kopplungsKonflikte.length ? `Maßkonflikt in einer gespeicherten Bedingung (nichts wurde verändert): ${kopplungsKonflikte.join(" ")}` : "");
    if (!wiederherstellung) {
      sicherung.gespeichert(normalisiert);
      sicherung.verwerfen();
    }
    try {
      const { antwort, aktuell } = await planAbrufen(normalisiert);
      if (aktuell && antwort.result) setPlan(antwort.result);
    } catch {
      if (projektIdentitaet.current === id) setMeldung("Projekt geöffnet. Für die Planprüfung bitte den lokalen Dienst starten.");
    }
  }

  async function dateiOeffnen(file: File) {
    if (!sicherung.wechseln()) return;
    const aktuell = ladenBeginnen();
    try {
      const text = await file.text();
      if (!aktuell()) return;
      const roh = JSON.parse(text);
      if (roh?.format === "cadstudio.projekt" && (roh.version === undefined || (typeof roh.version === "number" && roh.version < 2))) {
        throw new Error("Diese Projektdatei stammt aus einer älteren CAD-Studio-Version und wird nicht mehr unterstützt. Bitte ein neues Projekt anlegen.");
      }
      if (roh?.format !== "cadstudio.projekt" || roh.version !== 2 || !roh.schublade || !Array.isArray(roh.boxen)) {
        throw new Error("Ungültiges Projektformat.");
      }
      // Die Dateiauswahl liefert keinen Speicherort. Der alte Pfad würde sonst überschrieben.
      const geladen = uebernehmen(roh, "");
      setMeldung("Projekt gelesen. Speichern legt eine neue Datei an.");
      await geladen;
    } catch (err) {
      if (aktuell()) setMeldung(err instanceof Error && err.message.includes("älteren CAD-Studio-Version") ? err.message : "Die Datei ließ sich nicht als CAD-Studio-Projekt öffnen.");
    }
  }

  useEffect(() => {
    if (!nurErsatz) return;
    const teil = ersatzteile.find((t) => t.id === ersatzAktiv) ?? ersatzteile[0];
    if (!teil) {
      setErsatzFehler(["Noch kein Ersatzteil ausgewählt."]);
      setErsatzSoll(null);
      return;
    }
    const timer = window.setTimeout(() => {
      api("ersatz_pruefen", { art: teil.art, parameter: parameterZahlen(teil.parameter) }).then((antwort) => {
        const daten = antwort as { ok?: boolean; fehler?: string[]; soll_mm?: number[] | null };
        setErsatzFehler(daten.ok ? [] : daten.fehler || ["Die Maße passen nicht."]);
        setErsatzSoll(daten.soll_mm || null);
      }).catch(() => setErsatzFehler(["Der lokale Dienst antwortet nicht."]));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [nurErsatz, ersatzteile, ersatzAktiv]);

  useEffect(() => {
    if (!nurKabel) return;
    const timer = window.setTimeout(() => {
      api("kabel_system", {
        teile: kabel.map((teil) => ({ ...teil, parameter: parameterZahlen(teil.parameter) })),
        aktiv: kabelAktiv,
      }).then((antwort) => {
        const daten = antwort as { ok?: boolean; fehler?: string[]; soll_mm?: number[] | null; stuecke?: number };
        setKabelFehler(daten.ok ? [] : daten.fehler || ["Die Maße passen nicht."]);
        setKabelSoll(daten.soll_mm || null);
        setKabelStuecke(daten.stuecke || 1);
      }).catch(() => setKabelFehler(["Der lokale Dienst antwortet nicht."]));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [nurKabel, kabel, kabelAktiv]);

  useEffect(() => {
    if (!nurGehaeuse || !gehaeuse.innen_b_mm) return;
    const timer = window.setTimeout(() => {
      api("gehaeuse_pruefen", { parameter: gehaeuseZahlen(gehaeuse) }).then((antwort) => {
        const daten = antwort as { ok?: boolean; fehler?: string[]; soll_mm?: { korpus: number[]; deckel: number[] } | null };
        setGehaeuseFehler(daten.ok ? [] : daten.fehler || ["Die Maße passen nicht."]);
        setGehaeuseSoll(daten.soll_mm || null);
      }).catch(() => setGehaeuseFehler(["Der lokale Dienst antwortet nicht."]));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [nurGehaeuse, gehaeuse]);

  async function erzeugen() {
    if (nurGehaeuse) {
      if (gehaeuseFehler.length) {
        setMeldung("Zuerst die markierten Maße korrigieren.");
        return;
      }
    } else if (nurKabel) {
      if (kabelFehler.length) {
        setMeldung("Zuerst die markierten Maße korrigieren.");
        return;
      }
    } else if (nurErsatz) {
      if (ersatzFehler.length) {
        setMeldung("Zuerst die markierten Maße korrigieren.");
        return;
      }
    } else if (!plan?.ok) {
      setMeldung("Zuerst die markierten Konflikte lösen. Ein Export mit Überlappung gilt nicht als erfolgreich.");
      return;
    }
    const seq = ++exportSeq.current;
    setRechnet(true);
    setAbbruch(false);
    setErgebnis(null);
    try {
      setJobText("FreeCAD startet …");
      const antwort = await api("generate", {
        projekt: nurEigene ? exportProjekt : projekt,
        freecad_pfad: String(einstellungen.freecad_pfad || ""),
      });
      if (seq !== exportSeq.current) return;
      if (!antwort.ok || !antwort.job) {
        setRechnet(false);
        setErgebnis({ ok: false, fehler: [antwort.fehler || "Der Auftrag wurde nicht gestartet."] });
        return;
      }
      const job = antwort.job;
      setJobId(job);
      for (;;) {
        await new Promise((r) => setTimeout(r, 800));
        if (seq !== exportSeq.current) return;
        const stand = await jobStatus(job);
        if (seq !== exportSeq.current) return;
        const fort = (stand.fortschritt || {}) as { teil?: string; schritt?: number; gesamt?: number };
        if (fort.teil) setJobText(`Teil ${fort.schritt} von ${fort.gesamt}: ${fort.teil}`);
        if (stand.status === "fertig" || stand.status === "fehler" || stand.status === "abgebrochen") {
          setJobId(null);
          setErgebnis((stand.ergebnis as Ergebnis) || { ok: false, fehler: ["Keine Rückmeldung."] });
          setRechnet(false);
          return;
        }
      }
    } catch {
      if (seq === exportSeq.current) {
        setErgebnis({ ok: false, fehler: ["Die Verbindung zum Exportdienst wurde unterbrochen. Der Auftrag kann im Hintergrund noch laufen."] });
      }
    } finally {
      if (seq === exportSeq.current) setRechnet(false);
    }
  }

  async function exportAbbrechen() {
    if (!jobId) return;
    const seq = exportSeq.current;
    setAbbruch(true);
    try {
      await api("cancel", { job: jobId });
      if (seq !== exportSeq.current) return;
      setJobText("Export wird abgebrochen …");
      // Auch nach einer unterbrochenen Statusabfrage bleibt der Abbruch erreichbar.
      if (!rechnet) setJobId(null);
    } catch {
      if (seq !== exportSeq.current) return;
      setAbbruch(false);
      setMeldung("Abbruch konnte nicht übermittelt werden. Bitte Verbindung zum Dienst prüfen.");
    }
  }

  const profilePanel = (<Druckprofile werte={einstellungen} onChange={setEinstellungen}
        onAnwenden={(p) => {
          const neu = { ...schublade, material: p.material, bauraum_mm: p.bauraum_mm, spiel_mm: p.schubladenspiel_mm, verbinder_spiel_mm: p.spiel_mm };
          setSchublade(neu);
          void planAbrufen({ ...projekt, schublade: neu }).then(({ antwort, aktuell }) => { if (aktuell && antwort.result) setPlan(antwort.result); }).catch(() => setMeldung("Profil übernommen; Plan konnte nicht aktualisiert werden. Bitte Dienst prüfen."));
          setKabel((liste) => liste.map((t) => ({ ...t, parameter: { ...t.parameter, spiel_mm: p.spiel_mm } })));
          setGehaeuse((g) => ({ ...g, spiel_mm: p.spiel_mm }));
          setMeldung(`Druckprofil „${p.name}“ übernommen.`);
        }}
        onKalibrieren={(teile) => {
          if (!sicherung.wechseln()) return;
          projektWechseln();
          setEigene(teile); setBoxen([]); setNurEigene(true); setNurErsatz(false); setNurKabel(false); setNurGehaeuse(false);
          setName("Passungskalibrierung"); setNotiz(""); setSpeicherpfad(""); setErgebnis(null); setPlan(null); setSchritt(4); setAnsicht("arbeit");
          void planAbrufen(anProjekt("Passungskalibrierung", schublade, [], teile, true)).then(({ antwort, aktuell }) => { if (aktuell && antwort.result) setPlan(antwort.result); });
        }} />
  );

  return (
    <div className="app" data-modus={nurGehaeuse ? "gehaeuse" : nurKabel ? "kabel" : nurErsatz ? "ersatz" : nurEigene ? "zeichnen" : "schublade"}>
      <header>
        <button type="button" className="marke" onClick={() => setAnsicht("start")}>
          <img src="/brand/frohnlabs-auf-dunkel.svg" alt="" className="wortmarke" />
          <span className="produkt">CAD Studio</span>
        </button>
        {ansicht !== "start" && (
          <button
            type="button"
            className="ghost"
            data-testid="zur-startseite"
            title="Zur Startseite (ungespeichertes Projekt bleibt erhalten)"
            onClick={() => setAnsicht("start")}
          >
            ← Startseite
          </button>
        )}
        <p>Präzise Bauteile für den 3D-Druck · Maße in mm</p>
        <div className="header-status">
          {sicherung.hinweis && <span role="status" className="header-badge">{sicherung.hinweis}</span>}
          {sicherung.schmutzig && <span className="header-badge schmutzig">Ungespeichert</span>}
        </div>
        <select
          className="theme-select"
          data-testid="theme-select"
          aria-label="Farbschema"
          value={thema}
          onChange={(e) => setThema(e.target.value as Thema)}
        >
          <option value="system">Design: System</option>
          <option value="light">Design: Hell</option>
          <option value="dark">Design: Dunkel</option>
        </select>
        <button
          type="button"
          className="ghost"
          data-testid="einstellungen-oeffnen"
          onClick={() => {
            if (ansicht !== "einstellungen") setLetzteAnsicht(ansicht);
            setAnsicht("einstellungen");
          }}
        >
          Einstellungen
        </button>
      </header>
      {sicherung.rettung && (
        <div className="rettung-overlay" role="dialog" aria-modal="true" aria-label="Projekt wiederherstellen">
          <div className="rettung-modal">
            <h2>Ungespeichertes Projekt gefunden</h2>
            <p>
              <strong>{String(sicherung.rettung.projekt.name)}</strong> · gesichert am {new Date(sicherung.rettung.zeit).toLocaleString("de-DE")}.
            </p>
            <div className="knopfzeile">
              <button type="button" className="primaer" onClick={async () => {
                const r = sicherung.rettung!;
                try {
                  await uebernehmen(r.projekt, r.pfad, true);
                  sicherung.verwerfen();
                } catch { setMeldung("Die Sicherung konnte nicht gelesen werden. Die Kopie wurde aufbewahrt."); }
              }}>Wiederherstellen</button>
              <button type="button" onClick={sicherung.verwerfen}>Sicherung verwerfen</button>
            </div>
          </div>
        </div>
      )}
      {meldung && ansicht !== "arbeit" && <p role="status" className="meldung">{meldung}</p>}
      {jobId && <div role="status" className="hinweis">
        <p>{jobText}</p>
        <button type="button" disabled={abbruch} onClick={exportAbbrechen}>{abbruch ? "Abbruch angefordert …" : "Export abbrechen"}</button>
      </div>}
      {dienst === false && (
        <div className="alarm" role="alert">
          Der lokale Dienst antwortet nicht. Zum Starten werden Python 3 und der Sidecar gebraucht (Port 47321). FreeCAD 1.1 wird zusätzlich für die Konstruktion gebraucht und nicht mitgeliefert.
        </div>
      )}

      {ansicht === "start" && projektBegonnen.current && <div className="fortsetzen"><button type="button" onClick={() => { ladeSeq.current += 1; setAnsicht(nurGehaeuse ? "gehaeuse" : nurKabel ? "kabel" : nurErsatz ? "ersatz" : "arbeit"); }}>Aktuelles Projekt fortsetzen</button></div>}
      {ansicht === "start" && (
        <Start
          recent={recent}
          onNeu={() => {
            if (!sicherung.wechseln()) return;
            projektWechseln();
            projektBegonnen.current = true;
            const neuSchublade = leereSchublade({
              spiel_mm: Number(einstellungen.schubladenspiel_mm ?? 1),
              verbinder_spiel_mm: Number(einstellungen.verbinder_spiel_mm ?? 0.2),
              wandstaerke_mm: Number(einstellungen.wandstaerke_mm ?? 1.2),
              material: String(einstellungen.material ?? "PLA"),
              nutzhoehe_mm: Number(einstellungen.nutzhoehe_mm ?? 80),
            });
            setName("Schublade"); setNotiz("");
            setSchublade(neuSchublade);
            setBoxen([]);
            setEigene([]);
            setNurEigene(false);
            setNurErsatz(false);
            setNurKabel(false);
            setNurGehaeuse(false);
            setErsatzteile([]);
            setErsatzAktiv(null);
            setKabel([]);
            setKabelAktiv(null);
            setGehaeuse(gehaeuseStandard.current ? { ...gehaeuseStandard.current, oeffnungen: [] } : { oeffnungen: [] });
            setPlan(null);
            setErgebnis(null);
            setSchritt(1);
            setSpeicherpfad("");
            sicherung.basisSetzen(anProjekt("Schublade", neuSchublade, []));
            setAnsicht("arbeit");
          }}
          onOeffnen={oeffnen}
          onDateiOeffnen={dateiOeffnen}
          onBereich={async (id) => {
            if (!sicherung.wechseln()) return;
            const aktuell = ladenBeginnen();
            projektBegonnen.current = true;
            if (id === "schublade") {
              projektWechseln(speicherpfad);
              setNurEigene(false);
              setNurErsatz(false);
              setNurKabel(false);
            setNurGehaeuse(false);
              setAnsicht("arbeit");
            }
            if (id === "ersatz") {
              let katalog = ersatzKatalog;
              if (!katalog.length) {
                const geladen = await api<ErsatzArt[]>("ersatz_katalog");
                katalog = geladen.result || [];
                setErsatzKatalog(katalog);
              }
              if (!aktuell()) return;
              projektWechseln();
              const start = ersatzStart(katalog);
              setName("Ersatzteil"); setNotiz("");
              setBoxen([]);
              setEigene([]);
              setNurEigene(false);
              setNurErsatz(true);
              setNurKabel(false);
            setNurGehaeuse(false);
              setErsatzteile(start);
              setErsatzAktiv(start[0]?.id ?? null);
              setErgebnis(null);
              setSpeicherpfad("");
              setAnsicht("ersatz");
            }
            if (id === "zeichnen") {
              projektWechseln();
              const start = [neuesTeil([])];
              setName("Eigene Teile"); setNotiz("");
              setBoxen([]);
              setEigene(start);
              setNurEigene(true);
              setNurErsatz(false);
              setNurKabel(false);
            setNurGehaeuse(false);
              setErgebnis(null);
              setSpeicherpfad("");
              setSchritt(4);
              setAnsicht("arbeit");
              const { antwort, aktuell } = await planAbrufen(anProjekt("Eigene Teile", schublade, [], start, true));
              if (aktuell && antwort.result) setPlan(antwort.result);
            }
            if (id === "kabel") {
              let katalog = kabelKatalog;
              if (!katalog.length) {
                const geladen = await api<KabelArt[]>("kabel_katalog");
                katalog = geladen.result || [];
                setKabelKatalog(katalog);
              }
              if (!aktuell()) return;
              projektWechseln();
              const start = kabelStart(katalog);
              setName("Kabelmanagement"); setNotiz("");
              setBoxen([]);
              setEigene([]);
              setNurEigene(false);
              setNurErsatz(false);
              setNurKabel(true);
              setNurGehaeuse(false);
              setKabel(start);
              setKabelAktiv(start[0]?.id ?? null);
              setErgebnis(null);
              setSpeicherpfad("");
              setAnsicht("kabel");
            }
            if (id === "gehaeuse") {
              projektWechseln();
              setName("Elektronikgehäuse"); setNotiz("");
              setBoxen([]);
              setEigene([]);
              setNurEigene(false);
              setNurErsatz(false);
              setNurKabel(false);
              setNurGehaeuse(true);
              setErgebnis(null);
              setSpeicherpfad("");
              setAnsicht("gehaeuse");
            }
          }}
        />
      )}
      {ansicht === "ersatz" && (
        <>
        <ErsatzteilAnsicht
          katalog={ersatzKatalog}
          teile={ersatzteile}
          aktivId={ersatzAktiv}
          fehler={ersatzFehler}
          soll={ersatzSoll}
          onWaehlen={setErsatzAktiv}
          onNeu={(art) => {
            const neu = neuesErsatzteil(ersatzKatalog, art, ersatzteile);
            if (!neu) return;
            setErsatzteile((alt) => [...alt, neu]);
            setErsatzAktiv(neu.id);
            setErgebnis(null);
          }}
          onParameter={(id, key, wert) => {
            setErsatzteile((alt) => alt.map((teil) => (teil.id === id ? { ...teil, parameter: { ...teil.parameter, [key]: wert } } : teil)));
            setErgebnis(null);
          }}
          onErzeugen={erzeugen}
          ergebnis={ergebnis}
          rechnet={rechnet || jobId !== null}
          jobText={jobText}
          speicherpfad={speicherpfad}
          onSpeicherpfad={setSpeicherpfad}
          onSpeichern={speichern}
        />
        <div className="ansicht3d-rahmen"><Ansicht3D projekt={projekt} modus="ersatz" freecadPfad={String(einstellungen.freecad_pfad || "")} titel="3D-Ansicht des Ersatzteils" /></div>
        </>
      )}
      {ansicht === "kabel" && (
        <>
        <KabelAnsicht
          katalog={kabelKatalog}
          teile={kabel}
          aktivId={kabelAktiv}
          fehler={kabelFehler}
          soll={kabelSoll}
          stuecke={kabelStuecke}
          onWaehlen={setKabelAktiv}
          onNeu={(art) => {
            const neu = neuesKabelteil(kabelKatalog, art, kabel, kabelAktiv);
            if (!neu) return;
            setKabel((alt) => [...alt, neu]);
            setKabelAktiv(neu.id);
            setErgebnis(null);
          }}
          onEntfernen={(id) => {
            setKabel((alt) => alt.filter((teil) => teil.id !== id));
            setKabelAktiv((bisher) => (bisher === id ? null : bisher));
            setErgebnis(null);
          }}
          onParameter={(id, key, wert) => {
            setKabel((alt) => alt.map((teil) => (teil.id === id ? { ...teil, parameter: { ...teil.parameter, [key]: wert } } : teil)));
            setErgebnis(null);
          }}
          onAngleichen={() => {
            if (!kabelAktiv) return;
            setKabel((alt) => profilKopieren(alt, kabelAktiv));
            setErgebnis(null);
          }}
          onErzeugen={erzeugen}
          ergebnis={ergebnis}
          rechnet={rechnet || jobId !== null}
          jobText={jobText}
          speicherpfad={speicherpfad}
          onSpeicherpfad={setSpeicherpfad}
          onSpeichern={speichern}
        />
        <div className="ansicht3d-rahmen"><Ansicht3D projekt={projekt} modus="kabel" freecadPfad={String(einstellungen.freecad_pfad || "")} titel="3D-Ansicht des Kabelteils" /></div>
        </>
      )}
      {ansicht === "gehaeuse" && (
        <>
        <GehaeuseAnsicht
          daten={gehaeuse}
          vorlagen={vorlagen}
          fehler={gehaeuseFehler}
          soll={gehaeuseSoll}
          onAendern={(key, wert) => {
            setGehaeuse((alt) => ({ ...alt, [key]: wert }));
            setErgebnis(null);
          }}
          onOeffnung={(index, key, wert) => {
            setGehaeuse((alt) => ({
              ...alt,
              oeffnungen: alt.oeffnungen.map((oeffnung, i) => (i === index ? { ...oeffnung, [key]: wert } : oeffnung)),
            }));
            setErgebnis(null);
          }}
          onOeffnungNeu={() => {
            setGehaeuse((alt) => ({
              ...alt,
              oeffnungen: [...alt.oeffnungen, { seite: "vorne", form: "rechteck", pos_mm: 40, unten_mm: 14, breite_mm: 12, hoehe_mm: 6 }],
            }));
            setErgebnis(null);
          }}
          onOeffnungWeg={(index) => {
            setGehaeuse((alt) => ({ ...alt, oeffnungen: alt.oeffnungen.filter((_, i) => i !== index) }));
            setErgebnis(null);
          }}
          onErzeugen={erzeugen}
          ergebnis={ergebnis}
          rechnet={rechnet || jobId !== null}
          jobText={jobText}
          speicherpfad={speicherpfad}
          onSpeicherpfad={setSpeicherpfad}
          onSpeichern={speichern}
        />
        <div className="ansicht3d-rahmen"><Ansicht3D projekt={projekt} modus="gehaeuse" freecadPfad={String(einstellungen.freecad_pfad || "")} titel="3D-Ansicht von Gehäuse und Deckel" /></div>
        </>
      )}
      {ansicht === "einstellungen" && (
        <main>
          <div className="knopfzeile" style={{ marginBottom: "0.75rem" }}>
            <button
              type="button"
              className="sekundaer"
              data-testid="einstellungen-zurueck"
              onClick={() => setAnsicht(letzteAnsicht !== "start" ? letzteAnsicht : projektBegonnen.current ? "arbeit" : "start")}
            >
              {letzteAnsicht !== "start" || projektBegonnen.current ? "← Zurück zum Projekt" : "← Zur Startseite"}
            </button>
          </div>
          <Einstellungen
            profile={profilePanel}
            werte={einstellungen}
            freecad={freecad}
            onChange={setEinstellungen}
            onSave={async () => {
              const antwort = await api("settings_set", { settings: einstellungen });
              if (antwort.result) setEinstellungen(antwort.result as Record<string, unknown>);
              setMeldung("Einstellungen gespeichert.");
            }}
            onPruefen={async () => {
              const antwort = await api("detect", { user_path: einstellungen.freecad_pfad || "", probe: true });
              setFreecad((antwort.result as Record<string, unknown>) || null);
            }}
          />
        </main>
      )}
      {ansicht === "arbeit" && (
        <main>
          {!(nurEigene && schritt === 4) && (
            <ol className="schritte">
              {["Vermessen", "Raster", "Boxen", "Eigene Teile", "Drucken"]
                .map((titel, index) => ({ titel, nr: index + 1 }))
                .filter((eintrag) => !nurEigene || eintrag.nr >= 4)
                .map(({ titel, nr }) => (
                  <li key={titel} className={schritt === nr ? "aktiv" : ""}>
                    <button type="button" onClick={() => setSchritt(nr)}>
                      {nr}. {titel}
                    </button>
                  </li>
                ))}
            </ol>
          )}
          {schritt === 1 && (
            <section>
              <h1>Schublade vermessen</h1>
              <p className="leise">Innenmaß der Schublade, dort wo die Platten stehen sollen. Nicht das Außenmaß des Möbels.</p>
              <div className="formular">
                <Feld label="Name" wert={name} onChange={setName} testid="name" />
                <Zahl label="Innenbreite" wert={schublade.innenbreite_mm} onChange={(v) => setSchublade({ ...schublade, innenbreite_mm: v })} testid="breite" />
                <Zahl label="Innentiefe" wert={schublade.innentiefe_mm} onChange={(v) => setSchublade({ ...schublade, innentiefe_mm: v })} testid="tiefe" />
                <Zahl label="Nutzbare Höhe" wert={schublade.nutzhoehe_mm} onChange={(v) => setSchublade({ ...schublade, nutzhoehe_mm: v })} testid="hoehe-schublade" />
                <Zahl label="Spiel zur Wand, je Seite" wert={schublade.spiel_mm} onChange={(v) => setSchublade({ ...schublade, spiel_mm: v })} testid="spiel" />
                <Zahl label="Verbinder-Spiel" wert={schublade.verbinder_spiel_mm} onChange={(v) => setSchublade({ ...schublade, verbinder_spiel_mm: v })} testid="verbinder" />
                <Zahl label="Extra-Rand links" wert={schublade.rand_links_mm} onChange={(v) => setSchublade({ ...schublade, rand_links_mm: v })} />
                <Zahl label="Extra-Rand rechts" wert={schublade.rand_rechts_mm} onChange={(v) => setSchublade({ ...schublade, rand_rechts_mm: v })} />
                <Zahl label="Extra-Rand vorn" wert={schublade.rand_vorne_mm} onChange={(v) => setSchublade({ ...schublade, rand_vorne_mm: v })} />
                <Zahl label="Extra-Rand hinten" wert={schublade.rand_hinten_mm} onChange={(v) => setSchublade({ ...schublade, rand_hinten_mm: v })} />
              </div>
              <p className="hinweis">
                Spiel zur Wand ({schublade.spiel_mm} mm) und Verbinder-Spiel ({schublade.verbinder_spiel_mm} mm) sind ungeprüfte Vorgaben. Am Drucker können sie zu straff oder zu lose sein.
              </p>
              <button type="button" className="primaer" data-testid="raster-berechnen" onClick={() => rasterBerechnen(true)}>
                Raster erzeugen
              </button>
            </section>
          )}
          {schritt === 2 && plan && (
            <section>
              <h1>Raster</h1>
              <p>
                {plan.einheiten_x} × {plan.einheiten_y} Felder à 42 mm. Nutzfläche {plan.nutz_x} × {plan.nutz_y} mm.
                Rest {plan.rest_x} mm in der Breite und {plan.rest_y} mm in der Tiefe, in die Außenplatten eingearbeitet, soweit der Bauraum das hergibt.
              </p>
              <ul className="plattenliste">
                {plan.platten.map((platte) => (
                  <li key={platte.id}>
                    <strong>{platte.id}</strong> {platte.einheiten_x}×{platte.einheiten_y}, {platte.breite_mm} × {platte.tiefe_mm} mm
                    {platte.passt_in_bauraum ? " · passt aufs Druckbett" : " · passt nicht aufs Druckbett"}
                  </li>
                ))}
              </ul>
              {plan.randstreifen.length > 0 && <div className="alarm">{plan.randstreifen_hinweis}</div>}
              {!plan.ok && (
                <div className="alarm" role="alert">
                  {plan.fehler.map((f) => (
                    <p key={f}>{f}</p>
                  ))}
                </div>
              )}
              <button type="button" className="primaer" onClick={() => setSchritt(3)} disabled={!plan.platten.length}>
                Boxen platzieren
              </button>
            </section>
          )}
          {schritt === 3 && plan && (
            <section>
              <h1>Boxen stellen</h1>
              <Editor breite={schublade.innenbreite_mm} tiefe={schublade.innentiefe_mm} plan={plan} boxen={boxen} onChange={boxenAktualisieren} />
              <details className="wunschliste" data-testid="wunschliste">
                <summary>Wunschliste: Was brauchst du?</summary>
                <p className="leise">Das Tool setzt die gewünschten Boxen zuerst an freie Stellen (größte zuerst, bei Bedarf gedreht) und füllt danach optional den Rest. Mit „Seite“ drängt es eine Sorte nach links, rechts, vorne oder hinten, Boxen derselben „Gruppe“ liegen beieinander. Es probiert mehrere Anordnungen und füllt den Rest mit möglichst wenigen Boxen. Vorhandene Boxen und platzierte eigene Teile bleiben unberührt.</p>
                <div className="formular">
                  {KATALOG.map((eintrag) => (
                    <div key={eintrag.id} className="wunschzeile">
                      <label>
                        {eintrag.name} <small>({eintrag.text})</small>
                        <input
                          data-testid={`wunsch-${eintrag.id}`}
                          inputMode="numeric"
                          value={String(wuensche[eintrag.id] ?? 0)}
                          onChange={(e) => {
                            const zahl = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0)));
                            setWuensche({ ...wuensche, [eintrag.id]: zahl });
                          }}
                        />
                      </label>
                      {(wuensche[eintrag.id] ?? 0) > 0 && (
                        <div className="wunsch-zusatz" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <label>
                            Seite
                            <select
                              data-testid={`wunsch-seite-${eintrag.id}`}
                              value={wunschZusatz[eintrag.id]?.seite || "egal"}
                              onChange={(e) => setWunschZusatz({ ...wunschZusatz, [eintrag.id]: { seite: e.target.value, gruppe: wunschZusatz[eintrag.id]?.gruppe || "" } })}
                            >
                              <option value="egal">egal</option>
                              <option value="links">links</option>
                              <option value="rechts">rechts</option>
                              <option value="vorne">vorne</option>
                              <option value="hinten">hinten</option>
                            </select>
                          </label>
                          <label>
                            Gruppe
                            <select
                              data-testid={`wunsch-gruppe-${eintrag.id}`}
                              value={wunschZusatz[eintrag.id]?.gruppe || ""}
                              onChange={(e) => setWunschZusatz({ ...wunschZusatz, [eintrag.id]: { seite: wunschZusatz[eintrag.id]?.seite || "egal", gruppe: e.target.value } })}
                            >
                              <option value="">keine</option>
                              <option value="A">A</option>
                              <option value="B">B</option>
                              <option value="C">C</option>
                            </select>
                          </label>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <label className="check">
                  <input type="checkbox" data-testid="wunsch-rest" checked={restFuellen} onChange={(e) => setRestFuellen(e.target.checked)} />
                  Übrige freie Felder danach automatisch füllen
                </label>
                <button type="button" className="primaer" data-testid="wuensche-platzieren" onClick={() => automatischFuellen(true)}>
                  Wünsche platzieren
                </button>
              </details>
              <Vorschau
                breite={schublade.innenbreite_mm}
                tiefe={schublade.innentiefe_mm}
                boxen={boxen}
                ursprungX={plan.ursprung_x_mm}
                ursprungY={plan.ursprung_y_mm}
                plattenhoehe={plan.plattenhoehe_mm}
                dateien={null}
              />
              <div className="knopfzeile">
                <label className="stil">
                  Füllstil
                  <select data-testid="fuellstil" value={fuellstil} onChange={(e) => setFuellstil(e.target.value)}>
                    <option value="einheitlich">Einheitliche Größe</option>
                    <option value="gross">Möglichst große Boxen</option>
                    <option value="klein">Kleine Boxen (1 × 1)</option>
                  </select>
                </label>
                <button type="button" data-testid="auto-fuellen" onClick={() => automatischFuellen(false)}>
                  Freie Felder automatisch füllen
                </button>
                <button type="button" onClick={() => setSchritt(4)}>
                  Eigene Teile zeichnen
                </button>
                <button type="button" className="primaer" data-testid="weiter-druck" onClick={() => setSchritt(5)}>
                  Weiter zur Konstruktion
                </button>
              </div>
            </section>
          )}
          {schritt === 4 && (
            <section className={nurEigene ? "workbench-host" : undefined}>
              {!nurEigene && (
                <>
                  <h1>Eigene Teile zeichnen</h1>
                  <p className="leise">Formen zeichnen, Höhe festlegen, als STL und FCStd ausgeben. Löcher schneiden Material weg.</p>
                </>
              )}
              <Zeichnen
                key={projektIdentitaet.current?.id}
                teile={eigene}
                projektName={name}
                onChange={eigeneAktualisieren}
                historieRef={zeichenHistorieRef}
                meineVorlagen={meineVorlagen}
                onVorlageSpeichern={vorlageSpeichern}
                onVorlageLoeschen={vorlageLoeschen}
                freecadPfad={String(einstellungen.freecad_pfad || "")}
                onSpeichern={speichern}
                onWeiter={(info) => {
                  if (info) setExportKontext(info);
                  setSchritt(5);
                }}
                fehler={
                  plan &&
                  !plan.ok &&
                  eigene.some((t) => t.formen.some((f) => !f.loch) || (t.profil?.length ?? 0) > 0 || Boolean(t.mesh_stl))
                    ? plan.fehler
                    : []
                }
                lageplan={
                  nurEigene || !plan
                    ? null
                    : {
                        breite: schublade.innenbreite_mm,
                        tiefe: schublade.innentiefe_mm,
                        platten: plan.platten.map((p) => p.lage),
                        boxen: plan.boxen_mm || [],
                      }
                }
              />
              {!nurEigene && (
                <button type="button" className="primaer" onClick={() => setSchritt(5)}>
                  Weiter zur Konstruktion
                </button>
              )}
            </section>
          )}
          {schritt === 5 && (
            <section data-testid="export-dialog">
              <h1>Export &amp; 3D-Druck ({name})</h1>
              <p className="leise">
                {nurEigene
                  ? exportEigene.length === 0
                    ? "Für den gewählten Umfang ist kein Bauteil vorhanden. Wähle einen anderen Umfang oder blende Bauteile ein."
                    : `${exportEigene.length} von ${eigene.length} Bauteil(en) bereit zur Geometrieprüfung und Ausgabe als 3MF, STL, STEP oder FCStd.`
                  : "Schubladenteile bereit zur Geometrieprüfung und Ausgabe."}
              </p>
              {nurEigene && eigene.length > 0 && (
                <label style={{ maxWidth: "24rem", marginBottom: "0.75rem" }}>
                  Exportumfang
                  <select data-testid="export-umfang" value={exportUmfang} onChange={(e) => { setExportUmfang(e.target.value as typeof exportUmfang); setErgebnis(null); }}>
                    <option value="alle_sichtbaren">Alle sichtbaren Bauteile ({eigene.filter((t) => t.sichtbar !== false).length})</option>
                    <option value="ausgewaehltes">Ausgewähltes Bauteil</option>
                    <option value="ausgewaehlte">Ausgewählte Objekte ({exportKontext.teilIds.length || 1})</option>
                    <option value="projekt">Gesamtes Projekt ({eigene.length})</option>
                  </select>
                </label>
              )}
              {plan && !plan.ok && (
                <div className="alarm" role="alert" data-testid="export-gesperrt">
                  {plan.fehler.map((f) => (
                    <p key={f}>{f}</p>
                  ))}
                </div>
              )}
              <div className="knopfzeile" style={{ marginBottom: "0.75rem" }}>
                <button type="button" className="primaer" data-testid="erzeugen" disabled={!plan?.ok || rechnet || jobId !== null} onClick={erzeugen}>
                  {rechnet ? "Berechnet …" : "Export berechnen & prüfen"}
                </button>
                {nurEigene && (
                  <button type="button" onClick={() => setSchritt(4)}>
                    ← Zurück zur Workbench
                  </button>
                )}
              </div>
              {jobText && rechnet && <p data-testid="fortschritt">{jobText}</p>}
              <Ansicht3D projekt={nurEigene ? exportProjekt : projekt} freecadPfad={String(einstellungen.freecad_pfad || "")} titel="3D-Exportvorschau" />
              {ergebnis && <ErgebnisAnsicht ergebnis={ergebnis} schublade={schublade} boxen={boxen} plan={nurEigene ? null : plan} />}
              <details className="erweitert-box" style={{ marginTop: "0.75rem" }}>
                <summary>Technische Export-Details</summary>
                <p className="leise">Die finale B-Rep-Geometrie, Mesh-Dichtheitsprüfung (FreeCAD + Python stlcheck) und 3MF/STL/STEP/FCStd-Dateien werden über den lokalen FreeCAD-1.1-Sidecar erzeugt.</p>
              </details>
              <div className="speichern">
                <label>
                  Projektdatei
                  <input data-testid="speicherpfad" value={speicherpfad} onChange={(e) => setSpeicherpfad(e.target.value)} placeholder="schublade.cadstudio.json" />
                </label>
                <button type="button" data-testid="speichern" onClick={speichern}>
                  Speichern
                </button>
                <label className="datei">
                  Öffnen
                  <input
                    data-testid="oeffnen"
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) dateiOeffnen(file);
                    }}
                  />
                </label>
              </div>
            </section>
          )}
          {meldung && <p className="meldung" data-testid="meldung">{meldung}</p>}
        </main>
      )}
    </div>
  );
}

function Feld({ label, wert, onChange, testid }: { label: string; wert: string; onChange: (v: string) => void; testid?: string }) {
  return (
    <label>
      {label}
      <input data-testid={testid} value={wert} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Zahl({ label, wert, onChange, testid }: { label: string; wert: number; onChange: (v: number) => void; testid?: string }) {
  const [text, setText] = useState(() => String(wert));
  const [fokus, setFokus] = useState(false);

  useEffect(() => {
    if (!fokus) setText(String(wert));
  }, [wert, fokus]);

  const norm = text.trim().replace(",", ".");
  const ungueltig = fokus && norm !== "" && norm !== "-" && !/^-?\d*\.?\d*$/.test(norm);

  return (
    <label>
      {label}
      <input
        data-testid={testid}
        className={ungueltig ? "eingabe-ungueltig" : undefined}
        aria-invalid={ungueltig || undefined}
        inputMode="decimal"
        value={fokus ? text : String(wert)}
        onFocus={(e) => {
          setFokus(true);
          setText(String(wert));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const roh = e.target.value;
          setText(roh);
          const n = roh.trim().replace(",", ".");
          if (n === "" || n === "-" || n.endsWith(".")) return;
          const zahl = Number(n);
          if (Number.isFinite(zahl)) onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          const zahl = Number(norm);
          if (norm !== "" && Number.isFinite(zahl)) onChange(zahl);
          else setText(String(wert));
        }}
      />
      <span>mm</span>
    </label>
  );
}
