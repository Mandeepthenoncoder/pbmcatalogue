"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { backend } from "@/lib/backend";
import { Problem, searchPhoto } from "@/lib/photo";
import type { Kind, Lang, Match, Me, Option, Vendor } from "@/lib/types";
import { isWord, say, type Word } from "@/lib/words";
import { Icon } from "./icon";
import { PhotoButton, PieceCard } from "./parts";

type App = {
  me: Me; lang: Lang; t: (w: Word) => string; label: (id: number | null) => string;
  options: Option[]; of: (kind: Kind) => Option[]; vendors: Vendor[];
  reload: () => Promise<void>; speak: (text: string) => void; problem: (error: unknown) => void;
};
const Context = createContext<App | null>(null);
export const useApp = () => useContext(Context)!;

const VOICE: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", te: "te-IN" };
export const LANGUAGES: [Lang, string][] = [["en", "English"], ["hi", "हिन्दी"], ["te", "తెలుగు"]];

/** Supabase-style results: throw the error so one catch handles everything. */
export function must<T>(result: { data: T | null; error: { message: string; status?: number } | null }): T {
  if (result.error) throw new Problem(result.error.message);
  return result.data as T;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [found, setFound] = useState<Match[] | null>(null);
  const [searching, setSearching] = useState(false);

  const reload = useCallback(async () => {
    const [o, v] = await Promise.all([
      backend().from("options").select("*").order("sort").order("id"),
      backend().from("vendors").select("*").order("code"),
    ]);
    setOptions(must(o) as Option[]);
    setVendors(must(v) as Vendor[]);
  }, []);

  const start = useCallback(async () => {
    try {
      const { data, error } = await backend().auth.getSession();
      if (error) throw error;
      if (!data.session) return router.replace("/login");
      const mine = must(await backend().from("staff").select("*").eq("user_id", data.session.user.id).maybeSingle()) as Me | null;
      if (!mine?.active) return router.replace("/login?problem=NOT_STAFF");
      await reload();
      setMe(mine);
    } catch {
      setFailed(true);
    }
  }, [reload, router]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the network answers
  useEffect(() => { void start(); }, [start]);

  const lang = me?.language ?? "en";
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(timer);
  }, [note]);

  const app = useMemo<App | null>(() => me && {
    me, lang, options, vendors, reload,
    t: (w) => say(lang, w),
    of: (kind) => options.filter((o) => o.kind === kind && o.active),
    label: (id) => {
      const o = options.find((x) => x.id === id);
      return o ? (lang === "hi" ? o.label_hi : lang === "te" ? o.label_te : null) || o.label_en : "";
    },
    speak: (text) => {
      if (!("speechSynthesis" in window)) return;
      speechSynthesis.cancel();
      const line = new SpeechSynthesisUtterance(text);
      line.lang = VOICE[lang];
      line.voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === VOICE[lang]) ?? null;
      line.rate = 0.9;
      speechSynthesis.speak(line);
    },
    problem: (error) => {
      const code = error instanceof Error ? error.message : "";
      if (code === "SIGNED_OUT") router.replace("/login?problem=SIGNED_OUT");
      setNote(say(lang, isWord(code) ? code : /fetch|network/i.test(code) ? "OFFLINE" : "FAILED"));
    },
  }, [me, lang, options, vendors, reload, router]);

  if (failed) return <main className="centre"><p>{say(lang, "OFFLINE")}</p><button className="solid" onClick={() => { setFailed(false); void start(); }}>{say(lang, "tryAgain")}</button></main>;
  if (!app) return <main className="centre"><span className="pearl-wait" role="status" aria-label="Please wait" /></main>;

  const { t } = app;
  const role = app.me.role;
  const tabs = [
    { href: "/", icon: "camera", text: t("add"), show: true },
    { href: "/review", icon: "eye", text: t("check"), show: role !== "cataloger" },
    { href: "/stock", icon: "boxes", text: t("stock"), show: true },
    { href: "/lists", icon: "lists", text: "Lists", show: role === "admin" },
    { href: "/people", icon: "people", text: "People", show: role === "admin" },
    { href: "/billing", icon: "bill", text: "Billing", show: role === "admin" },
  ].filter((x) => x.show);

  const search = async (file: File) => {
    setSearching(true);
    try {
      const answer = await searchPhoto(file);
      if (answer.code) router.push(`/piece/${encodeURIComponent(answer.code)}`);
      else setFound(answer.matches);
    } catch (error) { app.problem(error); }
    setSearching(false);
  };

  return (
    <Context.Provider value={app}>
      <header className="top">
        <Link href="/" className="brand">{t("brand")}</Link>
        <PhotoButton className="quiet" onPhoto={search} busy={searching}><Icon name="photoSearch" size={24} /><span>{t("search")}</span></PhotoButton>
        <select aria-label="Language" value={lang} onChange={async (e) => {
          const language = e.target.value as Lang;
          setMe({ ...app.me, language });
          await backend().rpc("set_my_language", { p_language: language });
        }}>{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>
        <button className="quiet round" aria-label={t("signOut")} title={t("signOut")} onClick={async () => { await backend().auth.signOut(); router.replace("/login"); }}><Icon name="out" size={22} /></button>
      </header>
      <nav className="tabs" aria-label="Main">
        {tabs.map((x) => <Link key={x.href} href={x.href} aria-current={path === x.href ? "page" : undefined}><Icon name={x.icon} size={26} />{x.text}</Link>)}
      </nav>
      <div className="page">{children}</div>
      {note && <p className="note" role="alert">{note}</p>}
      {found && (
        <div className="cover" role="dialog" aria-modal="true" aria-label={t("search")}>
          <div className="sheet">
            <div className="row between"><h2>{t("search")}</h2><button className="quiet round" aria-label={t("back")} onClick={() => setFound(null)}><Icon name="close" size={22} /></button></div>
            {found.length === 0 && <p>{t("nothingFound")}</p>}
            <div className="cards">{found.map((m) => <PieceCard key={m.type_id} item={m.item} photo={m.photo_id} onClick={() => setFound(null)} />)}</div>
          </div>
        </div>
      )}
    </Context.Provider>
  );
}
