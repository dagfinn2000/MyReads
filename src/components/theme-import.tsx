"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Link,
  Moon,
  Pencil,
  Share2,
  Sun,
  X,
} from "lucide-react";
import { MAX_OWN_THEMES, ownThemeMode, readingChecks, type OwnTheme } from "@/lib/own-themes";
import {
  MAX_SHARED_TEXT,
  addSharedThemes,
  canAdd,
  planImport,
  readSharedThemes,
  themeFile,
  themeFileName,
  themeShareCode,
  themeShareLink,
  wordList,
  type FoundTheme,
  type ImportChoice,
  type SharedTheme,
} from "@/lib/theme-sharing";
import { downloadPicture } from "@/lib/picture-share";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemePreview, useDraftOnPage } from "@/components/theme-studio";

/** The most files read in one go. */
const MAX_FILES = 20;

/** Saves themes as a file of their own (lib/theme-sharing.ts themeFile). */
export function saveThemesFile(themes: SharedTheme[]): void {
  downloadPicture(new Blob([themeFile(themes)], { type: "application/json" }), themeFileName(themes));
}

/**
 * The menu each of the reader's own themes shares from: its code, a link
 * to it, a file, or the device's share sheet where there is one. Says
 * what it copied, on the button and to a screen reader.
 */
export function ThemeShareMenu({ theme }: { theme: OwnTheme }) {
  const [done, setDone] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  useEffect(() => () => clearTimeout(timer.current), []);

  function say(words: string) {
    setDone(words);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(null), 2500);
  }

  async function copy(text: string, words: string) {
    try {
      await navigator.clipboard.writeText(text);
      say(words);
    } catch {
      say("Couldn’t copy here: try Save as a file");
    }
  }

  const link = () => themeShareLink(theme, location.origin);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title={done ?? "Share it"}
            aria-label={`Share ${theme.name}`}
          >
            {done ? <Check /> : <Share2 />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => copy(themeShareCode(theme), `Copied ${theme.name}’s code`)}>
            <Copy />
            <span className="grid">
              Copy its code
              <span className="text-xs text-muted-foreground">To paste into any MyReads</span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(link(), `Copied a link to ${theme.name}`)}>
            <Link />
            <span className="grid">
              Copy a link
              <span className="text-xs text-muted-foreground">Opens it here, ready to add</span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              saveThemesFile([theme]);
              say(`Saved ${theme.name} as a file`);
            }}
          >
            <Download />
            <span className="grid">
              Save as a file
              <span className="text-xs text-muted-foreground">{themeFileName([theme])}</span>
            </span>
          </DropdownMenuItem>
          {canShare && (
            <DropdownMenuItem
              onSelect={() => {
                navigator.share({ title: `${theme.name}, a MyReads theme`, url: link() }).catch(() => {
                  // Cancelled, or the other app said no.
                });
              }}
            >
              <Share2 />
              Share…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <span role="status" className="sr-only">
        {done ?? ""}
      </span>
    </>
  );
}

type ReadFile = { name: string; text: string | null };

/** Files as text, the big ones left unread. */
async function readFiles(list: FileList | File[]): Promise<ReadFile[]> {
  const files = [...list].slice(0, MAX_FILES);
  return Promise.all(
    files.map(async (f) => ({ name: f.name, text: f.size > MAX_SHARED_TEXT ? null : await f.text().catch(() => "") })),
  );
}

/**
 * Add from a code or file (Look > Theme > Your own themes): codes, links
 * and theme files pasted, chosen or dropped, each theme read shown as it
 * will look, with what it is beside the reader's own (theirs already,
 * renamed, things left behind, hard to read), to try on the page, change
 * in the studio first, or tick and add. Nothing is added until the reader
 * says.
 */
export function ThemeImport({
  themes,
  start,
  dropped,
  onAdd,
  onChangeFirst,
  onClose,
}: {
  /** The reader's own themes. */
  themes: OwnTheme[];
  /** Text to start from: a code from a link that opened the page. */
  start: string;
  /** Files dropped on Your own themes, to read as if dropped here. */
  dropped: File[] | null;
  onAdd: (next: OwnTheme[], added: OwnTheme[]) => void;
  onChangeFirst: (theme: SharedTheme) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(start);
  const [files, setFiles] = useState<ReadFile[]>([]);
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [trying, setTrying] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const boxId = useId();
  const hintId = useId();

  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  async function takeFiles(list: FileList | File[]) {
    if (!list.length) return;
    const read = await readFiles(list);
    setFiles((was) => [...was, ...read].slice(-MAX_FILES));
    setPicked(null);
    setTrying(null);
  }

  // Files dropped on Your own themes, outside this panel.
  useEffect(() => {
    if (!dropped?.length) return;
    let live = true;
    void readFiles(dropped).then((read) => {
      if (!live) return;
      setFiles((was) => [...was, ...read].slice(-MAX_FILES));
      setPicked(null);
    });
    return () => {
      live = false;
    };
  }, [dropped]);

  const { found, problems } = useMemo(() => {
    const readings = [
      readSharedThemes(text),
      ...files.map((f) => (f.text === null ? { found: [], problems: [`${f.name}: That’s too big to be themes.`] } : readSharedThemes(f.text, f.name))),
    ];
    return {
      found: readings.flatMap((r) => r.found) as FoundTheme[],
      problems: readings.flatMap((r) => r.problems),
    };
  }, [text, files]);

  const room = Math.max(0, MAX_OWN_THEMES - themes.length);
  // At first, every theme that can be added, as many as there's room for.
  const chosen = useMemo(() => {
    if (picked) return picked;
    const first = planImport(found, themes);
    return new Set(first.flatMap((c, i) => (canAdd(c) ? [i] : [])).slice(0, room));
  }, [picked, found, themes, room]);
  const plan = useMemo(() => planImport(found, themes, chosen), [found, themes, chosen]);
  const roomLeft = room - chosen.size;

  useDraftOnPage(trying !== null && plan[trying] ? plan[trying].theme : (plan[0]?.theme ?? STAND_IN), trying !== null && !!plan[trying]);

  function toggle(i: number) {
    const next = new Set(chosen);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setPicked(next);
  }

  function add() {
    const { themes: next, added } = addSharedThemes(
      themes,
      plan.filter((_, i) => chosen.has(i)),
    );
    setTrying(null);
    if (added.length) onAdd(next, added);
  }

  const count = found.length;
  const manySources = new Set(found.map((f) => f.from)).size > 1;
  const yours = plan.filter((c) => c.already).length;
  const twice = plan.filter((c) => c.repeat).length;
  const leftOut = [
    yours ? `${yours === 1 ? "One" : yours} you have already` : "",
    twice ? `${twice === 1 ? "one" : twice} came twice` : "",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (c) => c.toUpperCase());
  const addable = plan.filter(canAdd).length;

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label="Add themes"
      className={cn(
        "grid scroll-mt-20 gap-3 rounded-xl border bg-card p-3 shadow-sm transition-colors sm:p-4",
        dragging ? "border-primary bg-primary/5" : "border-border",
      )}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        void takeFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex items-start gap-3">
        <FileUp className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h4 className="font-heading text-base font-semibold">Add themes someone shared</h4>
          <p className="text-xs text-muted-foreground">
            Paste their codes or links, or choose or drop theme files. You’ll see each one first; nothing is added until
            you say.
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close adding themes">
          <X />
        </Button>
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={boxId} className="sr-only">
          Codes or links
        </label>
        <Textarea
          id={boxId}
          value={text}
          rows={3}
          spellCheck={false}
          autoComplete="off"
          aria-describedby={hintId}
          placeholder="MYREADS-THEME-3:… or a link to a theme"
          className="min-h-20 font-mono text-xs break-all"
          onChange={(e) => {
            setText(e.target.value);
            setPicked(null);
            setTrying(null);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <FileUp />
            Choose files
          </Button>
          <p id={hintId} className="text-xs text-muted-foreground">
            {dragging ? "Drop them to read the themes in them." : "Theme files end in .json. Drop them here too."}
          </p>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".json,.txt,application/json,text/plain"
            className="hidden"
            onChange={(e) => {
              const list = e.target.files ? [...e.target.files] : [];
              e.target.value = "";
              void takeFiles(list);
            }}
          />
        </div>
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Files read">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-full border border-border py-0.5 pr-1 pl-2.5 text-xs">
                {f.name}
                <button
                  type="button"
                  aria-label={`Leave out ${f.name}`}
                  className="grid size-5 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setFiles((was) => was.filter((_, j) => j !== i));
                    setPicked(null);
                    setTrying(null);
                  }}
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {problems.length > 0 && (
        <ul className="grid gap-1 text-xs text-destructive-strong">
          {problems.map((p) => (
            <li key={p} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      <p role="status" className={cn("text-sm font-medium", count === 0 && "sr-only")}>
        {count === 0 ? "" : `Found ${count === 1 ? "one theme" : `${count} themes`}.`}
        {addable < count && <span className="font-normal text-muted-foreground"> {leftOut}.</span>}
      </p>

      {count > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plan.map((c, i) => (
            <FoundTile
              key={i}
              choice={c}
              showFrom={manySources}
              picked={chosen.has(i)}
              full={roomLeft <= 0 && !chosen.has(i)}
              trying={trying === i}
              onToggle={() => toggle(i)}
              onTry={() => setTrying(trying === i ? null : i)}
              onChangeFirst={() => {
                setTrying(null);
                onChangeFirst({ ...c.theme, name: c.name });
              }}
            />
          ))}
        </ul>
      )}

      {count > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <Button type="button" size="sm" onClick={add} disabled={chosen.size === 0}>
            <Check />
            {chosen.size === 1 ? "Add it" : chosen.size === 0 ? "Add" : `Add ${chosen.size} themes`}
          </Button>
          <p className="text-xs text-muted-foreground">
            {room === 0
              ? `You have ${MAX_OWN_THEMES} themes, the most there can be. Delete one to add another.`
              : roomLeft <= 0
                ? `That’s all there’s room for: ${MAX_OWN_THEMES} themes at most.`
                : `Room for ${roomLeft} more.`}
          </p>
        </div>
      )}
    </div>
  );
}

/** What the try-on hook is given while nothing is tried on. */
const STAND_IN: SharedTheme = { name: "", page: "#ffffff", card: "#ffffff", text: "#000000", accent: "#000000" };

/** One theme read: how it looks, what it is beside the reader's own, and
 *  what can be done with it. */
function FoundTile({
  choice: c,
  showFrom,
  picked,
  full,
  trying,
  onToggle,
  onTry,
  onChangeFirst,
}: {
  choice: ImportChoice;
  /** Whether to say where it came from: when what was read came from
   *  more than one place. */
  showFrom: boolean;
  picked: boolean;
  full: boolean;
  trying: boolean;
  onToggle: () => void;
  onTry: () => void;
  onChangeFirst: () => void;
}) {
  const id = useId();
  const mode = ownThemeMode(c.theme);
  const addable = canAdd(c);
  const short = readingChecks(c.theme).filter((s) => s.ratio < s.needed);
  const notes: { words: string; warn?: boolean }[] = [];
  if (c.already) notes.push({ words: c.already === c.theme.name ? "You have it already." : `You have it already, as “${c.already}”.` });
  else if (c.repeat) notes.push({ words: "It came twice; this one is left out." });
  else if (c.name !== c.theme.name) notes.push({ words: `Added as “${c.name}”, as you have a theme of that name.` });
  if (c.from && showFrom) notes.push({ words: `From ${c.from}.` });
  if (c.dropped.length) notes.push({ words: `Couldn’t come along: ${wordList(c.dropped)}.`, warn: true });
  if (short.length)
    notes.push({
      words: `${c.theme.contrast === "off" ? "Kept exactly as picked, so some" : "Some"} is hard to read: ${wordList(short.slice(0, 2).map((s) => `${s.label.toLowerCase()} ${s.ratio.toFixed(1)}:1`))}.`,
      warn: true,
    });

  return (
    <li
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border bg-card transition-[border-color,box-shadow]",
        picked ? "border-primary ring-1 ring-primary" : "border-border",
      )}
    >
      <div className={cn("relative h-36 overflow-hidden border-b border-border", !addable && "opacity-60 grayscale-[0.4]")}>
        <ThemePreview look={c.theme} className="rounded-none border-0 shadow-none [zoom:0.62]" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
          <input
            id={id}
            type="checkbox"
            checked={picked}
            disabled={!addable || full}
            onChange={onToggle}
            className="size-4 shrink-0 accent-primary"
          />
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground">
            {mode === "light" ? <Sun className="size-3" aria-hidden /> : <Moon className="size-3" aria-hidden />}
            {mode === "light" ? "Light" : "Dark"}
          </span>
        </label>
        {notes.map((n) => (
          <p key={n.words} className={cn("flex gap-1.5 text-xs leading-snug", n.warn ? "text-destructive-strong" : "text-muted-foreground")}>
            {n.warn && <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />}
            <span>{n.words}</span>
          </p>
        ))}
        <div className="mt-auto flex flex-wrap gap-1 pt-1">
          <Button type="button" size="xs" variant={trying ? "secondary" : "outline"} aria-pressed={trying} onClick={onTry}>
            {trying ? <EyeOff /> : <Eye />}
            {trying ? "Take it off" : "Try it on"}
          </Button>
          {addable && (
            <Button type="button" size="xs" variant="ghost" onClick={onChangeFirst}>
              <Pencil />
              Change it first
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
