"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, FactPicker, factsReady, Photo, PhotoButton, Qr, qrText, Question, Stepper } from "@/components/parts";
import { backend } from "@/lib/backend";
import { VERY_CLOSE } from "@/lib/match";
import { addPhoto } from "@/lib/photo";
import type { Bag, Entry, Facts, Match, Water } from "@/lib/types";

type Step = "bag" | "photo" | "match" | "which" | "facts" | "count" | "tag";
type Draft = { ref: string; photo: string; preview: string; matches: Match[]; type: Match | null; design: Match | null };
type Done = { entry_id: number; code: string; name: string };
const EMPTY: Facts = { piece: null, shelf: null, pearl: null, colour: null, shape: null, size: null };

const factsOf = (m: Match): Facts => ({
  piece: m.item.piece_id, shelf: m.item.shelf_id, pearl: m.item.pearl_id, colour: m.item.colour_id, shape: m.item.shape_id, size: Number(m.item.size_mm),
});

/** The cataloger's whole job: bag, photo, "do we have this?", how many, tag. One question at a time. */
export default function AddPieces() {
  const { t, label, me, vendors, reload, problem } = useApp();
  const [step, setStep] = useState<Step | null>(null);
  const [bag, setBag] = useState<Bag | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [facts, setFacts] = useState<Facts>(EMPTY);
  const [qty, setQty] = useState(1);
  const [itemNo, setItemNo] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const last = useRef<Facts>(EMPTY);

  useEffect(() => {
    backend().from("bags").select("id, vendor_id, water, opened_at").eq("opened_by", me.user_id).is("closed_at", null).order("id", { ascending: false }).limit(1)
      .then((r) => { try { const open = (must(r) as Bag[])[0]; setBag(open ?? null); setStep(open ? "photo" : "bag"); } catch (e) { problem(e); setStep("bag"); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (error) { problem(error); }
    setBusy(false);
  };

  const photo = (file: File) => run(async () => {
    const { id, matches } = await addPhoto(file);
    setDraft({ ref: crypto.randomUUID(), photo: id, preview: URL.createObjectURL(file), matches, type: null, design: null });
    setQty(1);
    setItemNo("");
    if (matches.length) return setStep("match");
    setFacts(last.current);
    setStep("facts");
  });

  const isNew = () => {
    const best = draft!.matches[0];
    // Guess from the closest piece if it is close, else from the piece before: bags are usually alike.
    setFacts(best && best.likeness > 0.55 ? factsOf(best) : last.current);
    setDraft({ ...draft!, type: null, design: null });
    setStep("facts");
  };
  const otherColour = (m: Match) => {
    setDraft({ ...draft!, type: null, design: m });
    setFacts({ ...factsOf(m), colour: null });
    setStep("facts");
  };

  const save = () => run(async () => {
    const d = draft!;
    const args = d.type ? { p_type: d.type.type_id } : {
      p_design: d.design?.design_id ?? null, p_shelf: facts.shelf, p_piece: facts.piece,
      p_pearl: bag!.water === "salt" ? facts.pearl : null, p_colour: facts.colour, p_shape: facts.shape, p_size: facts.size,
    };
    const rows = must(await backend().rpc("add_piece", { p_ref: d.ref, p_bag: bag!.id, p_photo: d.photo, p_qty: qty, p_item_no: itemNo.replace(/[^A-Za-z0-9]+$/, "") || null, ...args })) as Done[];
    last.current = d.type ? factsOf(d.type) : facts;
    setDone(rows[0]);
    setStep("tag");
  });

  const tagNo = itemNo.replace(/[^A-Za-z0-9]+$/, "");
  const vendor = vendors.find((v) => v.id === bag?.vendor_id);
  if (!step) return null;

  if (step === "bag") return <StartBag onStart={(b) => { setBag(b); last.current = EMPTY; setStep("photo"); }} vendors={vendors} reload={reload} />;

  if (step === "photo") return (
    <main className="flow">
      <Question title={t("putOnCard")} />
      <p className="bagline"><b>{vendor?.code}</b> {t(bag!.water)}</p>
      <PhotoButton className="solid shutter" onPhoto={photo} busy={busy}><Icon name="camera" size={72} />{t("takePhoto")}</PhotoButton>
      {busy && <p role="status" className="soft middle">{t("looking")}</p>}
      <Today key={done?.entry_id ?? 0} />
      <button disabled={busy} onClick={() => run(async () => {
        must(await backend().from("bags").update({ closed_at: new Date().toISOString() }).eq("id", bag!.id));
        setBag(null);
        setStep("bag");
      })}>{t("finishBag")}</button>
    </main>
  );

  if (step === "match" || step === "which") {
    const picking = step === "which";
    return (
      <main className="flow">
        <Question title={t(picking ? "whichDesign" : "haveThis")} onBack={() => setStep(picking ? "match" : "photo")} />
        <div className="row"><span className="thumb mine"><Mine src={draft!.preview} /></span><span className="soft">{t("yourPhoto")}</span></div>
        {draft!.matches.map((m) => (
          <button key={m.design_id} className="match" onClick={() => {
            if (picking) return otherColour(m);
            setDraft({ ...draft!, type: m, design: null });
            setItemNo(m.item.item_no ?? "");
            setStep("count");
          }}>
            <span className="thumb"><Photo id={m.photo_id} alt="" /></span>
            <span className="grow"><b>{label(m.item.shelf_id)} {m.item.number}</b><span>{label(m.item.colour_id)}, {Number(m.item.size_mm)} mm</span>{m.likeness >= VERY_CLOSE ? <b className="close">{t("veryClose")}</b> : <span className="soft">{m.item.stock} {t("inStock")}</span>}</span>
            <span className="chip">{t("same")}</span>
          </button>
        ))}
        {!picking && <div className="pair push">
          <button onClick={() => (draft!.matches.length === 1 ? otherColour(draft!.matches[0]) : setStep("which"))}>{t("otherColour")}</button>
          <button className="solid" onClick={isNew}>{t("isNew")}</button>
        </div>}
      </main>
    );
  }

  if (step === "facts") return (
    <main className="flow">
      <Question title={t("isCorrect")} onBack={() => setStep(draft!.matches.length ? "match" : "photo")} />
      {draft!.design && <div className="row"><span className="thumb mine"><Mine src={draft!.preview} /></span><b>{label(draft!.design.item.shelf_id)} {draft!.design.item.number}</b></div>}
      <FactPicker facts={facts} water={bag!.water} set={setFacts} only={draft!.design ? ["pearl", "colour", "shape", "size"] : undefined} />
      <button className="solid push stick" disabled={!factsReady(facts, bag!.water, !draft!.design)} onClick={() => setStep("count")}>{t("allCorrect")}</button>
    </main>
  );

  if (step === "count") return (
    <main className="flow">
      <Question title={t("howMany")} onBack={() => setStep(draft!.type ? "match" : "facts")} />
      <span className="hero"><Mine src={draft!.preview} /></span>
      <Stepper value={qty} onChange={setQty} name={t("howMany")} />
      <div className="tiles four">{[2, 5, 10, 12].map((n) => <button key={n} className="tile short" aria-pressed={qty === n} onClick={() => setQty(n)}>{n}</button>)}</div>
      <CardNumber value={itemNo} onChange={setItemNo} />
      <button className="solid push" disabled={busy || qty < 1} onClick={save}>{busy ? <span className="spin" /> : t("next")}</button>
    </main>
  );

  return (
    <main className="flow">
      <Question title={t("stickTag")} />
      <Qr code={qrText(done!.code, tagNo)} size={190} />
      <p className="code">{done!.code}{tagNo && <span>{tagNo}</span>}</p>
      <p className="soft middle">{qty} {t(qty === 1 ? "onePiece" : "pieces")}</p>
      <Link className="button" href={`/labels?code=${encodeURIComponent(done!.code)}&n=${qty}&no=${encodeURIComponent(tagNo)}`} target="_blank"><Icon name="print" size={24} />{t("printTags")} ({qty})</Link>
      <button className="solid push" onClick={() => { if (draft) URL.revokeObjectURL(draft.preview); setDraft(null); setStep("photo"); }}>{t("nextPiece")}</button>
    </main>
  );
}

/** The photo just taken, shown from the phone itself: no waiting for the network. */
function Mine({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a local photo
  return <img className="photo" src={src} alt="" />;
}

function StartBag({ vendors, onStart, reload }: { vendors: { id: number; code: string; name: string; active: boolean }[]; onStart: (b: Bag) => void; reload: () => Promise<void> }) {
  const { t, problem } = useApp();
  const [vendor, setVendor] = useState<number | null>(null);
  const [water, setWater] = useState<Water | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (e) { problem(e); } setBusy(false); };

  if (adding) return (
    <main className="flow">
      <Question title={t("newVendor")} onBack={() => setAdding(false)} />
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        void run(async () => {
          const code = String(form.get("code")).trim().toUpperCase();
          const known = vendors.find((v) => v.code === code);
          if (known) setVendor(known.id);
          else {
            const row = must(await backend().from("vendors").insert({ code, name: String(form.get("name")).trim() }).select().single()) as { id: number };
            await reload();
            setVendor(row.id);
          }
          setAdding(false);
        });
      }}>
        <label>{t("shortName")}<input name="code" required maxLength={6} pattern="[A-Za-z0-9]{1,6}" autoCapitalize="characters" /></label>
        <label>{t("fullName")}<input name="name" required maxLength={120} /></label>
        <button className="solid" disabled={busy}>{t("save")}</button>
      </form>
    </main>
  );
  return (
    <main className="flow">
      <Question title={t("whoSent")} />
      <div className="tiles two">
        {vendors.filter((v) => v.active).map((v) => <button key={v.id} className="tile vendor" aria-pressed={vendor === v.id} onClick={() => setVendor(v.id)}><b>{v.code}</b>{v.name}</button>)}
        <button className="tile vendor dashed" onClick={() => setAdding(true)}><Icon name="plus" size={26} />{t("newVendor")}</button>
      </div>
      <h2>{t("whatInside")}</h2>
      <div className="tiles two">
        {(["fresh", "salt"] as const).map((w) => <button key={w} className="tile vendor" aria-pressed={water === w} onClick={() => setWater(w)}><span className="pearl" style={{ "--c": w === "fresh" ? "#f7f5ef" : "#dfb862" } as React.CSSProperties} />{t(w)}</button>)}
      </div>
      <button className="solid push stick" disabled={!vendor || !water || busy} onClick={() => run(async () => {
        onStart(must(await backend().from("bags").insert({ vendor_id: vendor, water }).select("id, vendor_id, water, opened_at").single()) as Bag);
      })}>{t("startBag")}</button>
    </main>
  );
}

function Today() {
  const { t, me } = useApp();
  const [rows, setRows] = useState<Entry[]>([]);
  const load = useCallback(async () => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    const { data } = await backend().from("entries").select("id, qty, status, photo_id, created_at").eq("created_by", me.user_id).gte("created_at", day.toISOString()).order("id", { ascending: false }).limit(200);
    setRows((data as Entry[]) ?? []);
  }, [me.user_id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the network answers
  useEffect(() => { void load(); }, [load]);
  if (!rows.length) return null;
  return (
    <section>
      <h2>{t("today")}: {rows.reduce((n, r) => n + (r.status === "rejected" ? 0 : r.qty), 0)} {t("pieces")}</h2>
      <div className="strip">
        {rows.slice(0, 30).map((r) => <figure key={r.id}><Photo id={r.photo_id} alt="" /><figcaption className={r.status === "rejected" ? "bad" : ""}>{r.qty} · {t(r.status)}</figcaption></figure>)}
      </div>
    </section>
  );
}
