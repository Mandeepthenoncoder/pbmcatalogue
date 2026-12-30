"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, FactPicker, factsReady, Grams, Photo, PhotoButton, Qr, Question, Stepper } from "@/components/parts";
import { backend } from "@/lib/backend";
import { VERY_CLOSE } from "@/lib/match";
import { addPhoto } from "@/lib/photo";
import { sizeText } from "@/lib/size";
import { gramsOf, labelsLink, qrText, tagLines, type Tag } from "@/lib/tag";
import type { Bag, Entry, Facts, Item, Match, Water } from "@/lib/types";

type Step = "bag" | "photo" | "match" | "which" | "facts" | "count" | "tag";
type Draft = { photo: string; preview: string; matches: Match[]; type: Match | null; design: Match | null };
/** One colour (or one existing type) of the design in hand, with its own count and its own QR. */
type Line = { ref: string; type: Item | null; colour: number; size: string; qty: number; grams: string[] };
type Done = Tag & { entry_id: number; colour: number };
const EMPTY: Facts = { piece: null, shelf: null, pearl: null, colour: null, shape: null, size: null, sizeTo: null };

const factsOf = (m: Match): Facts => ({
  piece: m.item.piece_id, shelf: m.item.shelf_id, pearl: m.item.pearl_id, colour: m.item.colour_id, shape: m.item.shape_id, size: Number(m.item.size_mm), sizeTo: m.item.size_to == null ? null : Number(m.item.size_to),
});

/** The cataloger's whole job: bag, photo, "do we have this?", how many, tag. One question at a time. */
export default function AddPieces() {
  const { t, of, label, me, options, vendors, reload, problem } = useApp();
  const [step, setStep] = useState<Step | null>(null);
  const [bag, setBag] = useState<Bag | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [facts, setFacts] = useState<Facts>(EMPTY);
  const [colours, setColours] = useState<number[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [itemNo, setItemNo] = useState("");
  const [malaNo, setMalaNo] = useState("");
  const [done, setDone] = useState<Done[]>([]);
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

  const guess = (f: Facts) => {
    // The closest piece may be from the other water: its pearl type does not fit this bag.
    const fits = options.find((o) => o.id === f.pearl)?.water === bag!.water;
    setFacts({ ...f, pearl: fits ? f.pearl : null }); setColours(f.colour ? [f.colour] : []);
  };

  const photo = (file: File) => run(async () => {
    const { id, matches } = await addPhoto(file);
    setDraft({ photo: id, preview: URL.createObjectURL(file), matches, type: null, design: null });
    setItemNo("");
    setMalaNo("");
    if (matches.length) return setStep("match");
    guess(last.current);
    setStep("facts");
  });

  const isNew = () => {
    const best = draft!.matches[0];
    // Guess from the closest piece if it is close, else from the piece before: bags are usually alike.
    guess(best && best.likeness > 0.55 ? factsOf(best) : last.current);
    setDraft({ ...draft!, type: null, design: null });
    setStep("facts");
  };
  const otherColour = (m: Match) => {
    setDraft({ ...draft!, type: null, design: m });
    guess({ ...factsOf(m), colour: null });
    setStep("facts");
  };

  const end = (v: string) => v.replace(/[^A-Za-z0-9]+$/, "");
  const tagNo = end(itemNo);
  const weighed = !!options.find((o) => o.id === (draft?.type ? draft.type.item.piece_id : facts.piece))?.weighed;

  /** "Same": the design is known. If it has several colours, ask how many of each, from 0: the photo does not tell the colour surely. */
  const same = (m: Match) => run(async () => {
    const types = must(await backend().from("catalogue").select("*").eq("design_id", m.design_id).order("id")) as Item[];
    setDraft({ ...draft!, type: m, design: null });
    setFacts(factsOf(m)); // a new colour added on the next screen is like this one in everything else
    setItemNo(m.item.item_no ?? "");
    setLines(types.map((x) => ({ ref: crypto.randomUUID(), type: x, colour: x.colour_id, size: sizeText(x.size_mm, x.size_to), qty: types.length === 1 ? 1 : 0, grams: [] })));
    setStep("count");
  });
  const count = () => {
    // Going back and forth keeps the counts of colours that are still chosen.
    setLines(colours.map((colour) => lines.find((l) => !l.type && l.colour === colour) ?? { ref: crypto.randomUUID(), type: null, colour, size: "", qty: 1, grams: [] }).map((l) => ({ ...l, size: sizeText(facts.size, facts.sizeTo) })));
    setStep("count");
  };

  /** One more pearl colour of the design in hand, straight from the quantity screen. */
  const addColour = (colour: number) => {
    setLines([...lines, { ref: crypto.randomUUID(), type: null, colour, size: sizeText(facts.size, facts.sizeTo), qty: 1, grams: [] }]);
    if (!draft!.type) setColours([...colours, colour]);
  };

  const save = () => run(async () => {
    const d = draft!, saved: Done[] = [];
    let design = (d.design ?? d.type)?.design_id ?? null;
    // One after another: the first colour makes the design, the others join it. Each line keeps
    // its ref, so trying again after a lost connection never adds a colour twice.
    for (const line of lines.filter((l) => l.qty > 0)) {
      const no = line.type && lines.length > 1 ? line.type.item_no ?? "" : tagNo;
      const grams = weighed ? gramsOf(line.grams, line.qty) : null;
      const rows = must(await backend().rpc("add_piece", {
        p_ref: line.ref, p_bag: bag!.id, p_photo: d.photo, p_qty: line.qty, p_item_no: no || null, p_grams: grams, p_tag_no: (weighed && end(malaNo)) || null,
        ...(line.type ? { p_type: line.type.id } : {
          p_design: design, p_shelf: facts.shelf, p_piece: facts.piece, p_pearl: facts.pearl,
          p_colour: line.colour, p_shape: facts.shape, p_size: facts.size, p_size_to: facts.sizeTo,
        }),
      })) as { entry_id: number; code: string }[];
      const tag = { entry_id: rows[0].entry_id, code: rows[0].code, item: no, colour: line.colour };
      if (grams) saved.push(...grams.map((g) => ({ ...tag, grams: g, no: end(malaNo), n: 1 })));
      else saved.push({ ...tag, n: line.qty });
      if (!line.type && !design) design = (must(await backend().rpc("find_code", { p_code: rows[0].code })) as Item[])[0].design_id;
    }
    last.current = d.type ? factsOf(d.type) : { ...facts, colour: colours[0] };
    setDone(saved);
    setLines([]);
    setStep("tag");
  });

  const vendor = vendors.find((v) => v.id === bag?.vendor_id);
  if (!step) return null;

  if (step === "bag") return <StartBag onStart={(b) => { setBag(b); last.current = EMPTY; setStep("photo"); }} vendors={vendors} reload={reload} />;

  if (step === "photo") return (
    <main className="flow">
      <Question title={t("putOnCard")} />
      <p className="bagline"><b>{vendor?.code}</b> {t(bag!.water)}</p>
      <PhotoButton className="solid shutter" onPhoto={photo} busy={busy}><Icon name="camera" size={72} />{t("takePhoto")}</PhotoButton>
      {busy && <p role="status" className="soft middle">{t("looking")}</p>}
      <Today key={done[0]?.entry_id ?? 0} />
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
            void same(m);
          }} disabled={busy}>
            <span className="thumb"><Photo id={m.photo_id} alt="" /></span>
            <span className="grow"><b>{label(m.item.shelf_id)} {m.item.number}</b><span>{label(m.item.colour_id)}, {sizeText(m.item.size_mm, m.item.size_to)}</span>{m.likeness >= VERY_CLOSE ? <b className="close">{t("veryClose")}</b> : <span className="soft">{m.item.stock} {t("inStock")}</span>}</span>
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
      <FactPicker facts={facts} water={bag!.water} set={setFacts} colours={colours} setColours={setColours} only={draft!.design ? ["pearl", "colour", "shape", "size"] : undefined} />
      <button className="solid push stick" disabled={!factsReady({ ...facts, colour: colours[0] ?? null }, !draft!.design)} onClick={count}>{t("allCorrect")}</button>
    </main>
  );

  if (step === "count") {
    const change = (ref: string, part: Partial<Line>) => setLines(lines.map((l) => (l.ref === ref ? { ...l, ...part } : l)));
    const setQty = (ref: string, qty: number) => change(ref, { qty });
    const others = of("colour").filter((o) => !lines.some((l) => l.colour === o.id));
    const counted = lines.filter((l) => l.qty > 0);
    const ready = !weighed || counted.every((l) => gramsOf(l.grams, l.qty) && (tagNo || l.type?.item_no));
    const one = lines.length === 1 ? lines[0] : null, total = lines.reduce((n, l) => n + l.qty, 0);
    return (
      <main className="flow">
        <Question title={t(one ? "howMany" : "howManyEach")} onBack={() => setStep(draft!.type ? "match" : "facts")} />
        <span className="hero small"><Mine src={draft!.preview} /></span>
        {one ? (
          <>
            <Stepper value={one.qty} onChange={(n) => setQty(one.ref, n)} name={t("howMany")} />
            <div className="tiles four">{[2, 5, 10, 12].map((n) => <button key={n} className="tile short" aria-pressed={one.qty === n} onClick={() => setQty(one.ref, n)}>{n}</button>)}</div>
            {weighed && one.qty > 0 && <Grams qty={one.qty} value={one.grams} onChange={(grams) => change(one.ref, { grams })} />}
          </>
        ) : (
          <ul className="each">{lines.map((l) => (
            <li key={l.ref} className={l.qty ? "" : "none"}>
              <Dot id={l.colour} />
              <span className="grow"><b>{label(l.colour)}</b><span className="soft">{l.size}{l.type?.item_no ? ` · ${l.type.item_no}` : ""}</span></span>
              <Stepper value={l.qty} min={0} onChange={(n) => setQty(l.ref, n)} name={label(l.colour)} />
              {weighed && l.qty > 0 && <Grams qty={l.qty} value={l.grams} onChange={(grams) => change(l.ref, { grams })} />}
            </li>
          ))}</ul>
        )}
        {others.length > 0 && (
          <section className="others">
            <h2>{t("otherPearls")}</h2>
            <div className="tiles">{others.map((o) => <button key={o.id} className="tile" onClick={() => addColour(o.id)}><span className="pearl" style={{ "--c": o.hex } as React.CSSProperties} />{o.label_en}</button>)}</div>
          </section>
        )}
        {(one || lines.some((l) => !l.type)) && <CardNumber value={itemNo} onChange={setItemNo} />}
        {weighed && <CardNumber value={malaNo} onChange={setMalaNo} label={t("tagNumber")} />}
        {!ready && total > 0 && <p className="soft">{t("malaNeeds")}</p>}
        {draft!.type && !one && <button onClick={() => otherColour(draft!.type!)}>{t("otherSize")}</button>}
        <button className="solid push stick" disabled={busy || total < 1 || !ready} onClick={save}>{busy ? <span className="spin" /> : t("next")}</button>
      </main>
    );
  }

  const total = done.reduce((n, d) => n + d.n, 0);
  return (
    <main className="flow">
      <Question title={t(done.length > 1 ? "stickTags" : "stickTag")} />
      {done.length === 1 ? (
        <>
          <Qr code={qrText(done[0])} size={190} />
          <p className={done[0].grams ? "code even" : "code"}>{tagLines(done[0]).map((line) => <span key={line}>{line}</span>)}</p>
          <p className="soft middle">{total} {t(total === 1 ? "onePiece" : "pieces")}</p>
        </>
      ) : (
        <ul className="each">{done.map((d, i) => (
          <li key={i}><Qr code={qrText(d)} size={84} /><span className="grow"><b className="row"><Dot id={d.colour} />{label(d.colour)}</b>{tagLines(d).map((line) => <span key={line}>{line}</span>)}{!d.grams && <span className="soft">{d.n} {t(d.n === 1 ? "onePiece" : "pieces")}</span>}</span></li>
        ))}</ul>
      )}
      <Link className="button" href={labelsLink(done)} target="_blank"><Icon name="print" size={24} />{t("printTags")} ({total})</Link>
      <button className="solid push" onClick={() => { if (draft) URL.revokeObjectURL(draft.preview); setDraft(null); setStep("photo"); }}>{t("nextPiece")}</button>
    </main>
  );
}

function Dot({ id }: { id: number }) {
  const { options } = useApp();
  return <span className="pearl" style={{ "--c": options.find((o) => o.id === id)?.hex ?? "#eee" } as React.CSSProperties} />;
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
