// Settings: sections down the left, one page at a time on the right. Defaults is the one page that
// waits for Save changes, and it can't be left before its changes are saved or undone.

import { useEffect, useState, type ReactNode } from "react";
import type { SavedMatch, TokenStatus } from "@/types";
import { defaultChanges, type Defaults } from "@shared/defaults";
import { errorText } from "@utils/errorText";
import ClearableInput from "@components/ui/ClearableInput";
import Dialog from "@components/ui/Dialog";
import AboutSection from "./AboutSection";
import DefaultsSection from "./DefaultsSection";
import UninstallSection from "./UninstallSection";

interface SettingsDialogProps {
  status: TokenStatus;
  onClose: () => void;
  onChanged: () => void;
  onLocksChanged: () => void;
  /** What every folder and file starts with, as saved. */
  defaults: Defaults;
  onDefaults: (next: Defaults) => void;
}

const TMDB_API_PAGE = "https://www.themoviedb.org/settings/api";

const SECTIONS = [
  { id: "tmdb", label: "TMDB access" },
  { id: "defaults", label: "Defaults" },
  { id: "locks", label: "Locked files" },
  { id: "matches", label: "Saved matches" },
  { id: "about", label: "About" },
  { id: "uninstall", label: "Uninstall" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const SettingsDialog = ({
  status,
  onClose,
  onChanged,
  onLocksChanged,
  defaults,
  onDefaults,
}: SettingsDialogProps) => {
  const [section, setSection] = useState<SectionId>("tmdb");

  // ---- Defaults: changed here first, saved together ----
  const [draft, setDraft] = useState(defaults);
  const [isSavedNote, setSavedNote] = useState(false);
  const unsaved = defaultChanges(defaults, draft);
  /** Where the user was headed when unsaved changes stopped them. */
  const [leavingTo, setLeavingTo] = useState<SectionId | "close">();
  const go = (to: SectionId | "close") => {
    setLeavingTo(undefined);
    setSavedNote(false);
    if (to === "close") onClose();
    else setSection(to);
  };
  const leave = (to: SectionId | "close") => {
    if (to === section) return;
    if (unsaved.length) setLeavingTo(to);
    else go(to);
  };
  const saveDefaults = () => {
    onDefaults(draft);
    setSavedNote(true);
    if (leavingTo) go(leavingTo);
  };
  const undoDefaults = () => {
    setDraft(defaults);
    if (leavingTo) go(leavingTo);
  };
  useEffect(() => {
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) leave("close");
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  });

  const [locks, setLocks] = useState<number>();
  const [lockMessage, setLockMessage] = useState<{
    isOk: boolean;
    text: string;
  }>();
  useEffect(() => void window.api.lockCount().then(setLocks), []);
  const [saved, setSaved] = useState<SavedMatch[]>();
  useEffect(() => void window.api.listMappings().then(setSaved), []);
  const forget = async (title: string) => {
    await window.api.removeMapping(title);
    setSaved(await window.api.listMappings());
  };

  const exportLocks = async () => {
    try {
      const n = await window.api.exportLocks();
      if (n !== undefined)
        setLockMessage({
          isOk: true,
          text: `Saved ${n} lock${n === 1 ? "" : "s"}.`,
        });
    } catch (err) {
      setLockMessage({ isOk: false, text: errorText(err) });
    }
  };

  const importLocks = async () => {
    try {
      const res = await window.api.importLocks();
      if (!res) return;
      setLocks(res.total);
      setLockMessage({
        isOk: true,
        text: `Added ${res.added} lock${res.added === 1 ? "" : "s"}. ${res.total} in total.`,
      });
      onLocksChanged();
    } catch (err) {
      setLockMessage({ isOk: false, text: errorText(err) });
    }
  };

  const [token, setToken] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<{ isOk: boolean; text: string }>();

  const save = async () => {
    if (!token.trim()) {
      setMessage({ isOk: false, text: "Paste your token first." });
      return;
    }
    setIsBusy(true);
    const res = await window.api.saveToken(token);
    setIsBusy(false);
    if (res.isOk) {
      setToken("");
      setMessage({ isOk: true, text: "Token works and is saved." });
      onChanged();
    } else {
      setMessage({
        isOk: false,
        text: res.error ?? "Could not save the token.",
      });
    }
  };

  const remove = async () => {
    await window.api.clearToken();
    setMessage({ isOk: true, text: "Token removed from this computer." });
    onChanged();
  };

  const pages: Record<SectionId, ReactNode> = {
    tmdb: (
      <>
        <p className="muted">
          The app looks up titles on TMDB, which needs a free token. Copy the{" "}
          <strong>API Read Access Token</strong> (the long one) from your{" "}
          <a
            href={TMDB_API_PAGE}
            onClick={(e) => {
              e.preventDefault();
              void window.api.openExternal(TMDB_API_PAGE);
            }}
          >
            TMDB API settings
          </a>
          .
        </p>
        <ul className="setting-rows">
          <li className="setting-row">
            <div>
              <div className="setting-name">
                {status.hasToken ? "Token saved" : "No token yet"}
              </div>
              <p className="muted small">
                Encrypted on this computer and only ever sent to TMDB.
              </p>
            </div>
            {status.hasToken && (
              <button type="button" className="btn danger" onClick={remove}>
                Remove
              </button>
            )}
          </li>
          <li>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <label className="setting-name" htmlFor="tmdb-token">
                {status.hasToken ? "Replace the token" : "Add your token"}
              </label>
              <div className="setting-field">
                <ClearableInput
                  id="tmdb-token"
                  type="password"
                  wrapClassName="grow"
                  value={token}
                  onChange={(v) => {
                    setToken(v);
                    setMessage(undefined);
                  }}
                  placeholder="eyJhbGciOi…"
                  autoFocus={!status.hasToken}
                  spellCheck={false}
                />
                <button type="submit" className="btn primary" disabled={isBusy}>
                  {isBusy ? "Checking…" : "Save"}
                </button>
              </div>
              {message && (
                <p
                  role="status"
                  className={message.isOk ? "text-ok small" : "text-bad small"}
                >
                  {message.text}
                </p>
              )}
            </form>
          </li>
        </ul>
        <p className="muted small">
          This product uses the TMDB API but is not endorsed or certified by
          TMDB.
        </p>
      </>
    ),
    defaults: (
      <>
        <DefaultsSection
          value={draft}
          onChange={(next) => {
            setDraft(next);
            setSavedNote(false);
          }}
        />
        {isSavedNote && (
          <p role="status" className="text-ok small defaults-more">
            Saved. The folder you have open keeps what it started with.
          </p>
        )}
      </>
    ),
    locks: (
      <>
        <p className="muted">
          Locked files are never renamed or changed.{" "}
          {locks === undefined
            ? "Counting…"
            : `You have ${locks} locked file${locks === 1 ? "" : "s"}.`}
        </p>
        <ul className="setting-rows">
          <li className="setting-row">
            <div>
              <div className="setting-name">Export</div>
              <p className="muted small">
                Save a copy as a backup or for another computer.
              </p>
            </div>
            <button
              type="button"
              className="btn"
              disabled={!locks}
              onClick={exportLocks}
            >
              Export…
            </button>
          </li>
          <li className="setting-row">
            <div>
              <div className="setting-name">Import</div>
              <p className="muted small">
                Add locks from a copy. The ones you have now are kept.
              </p>
            </div>
            <button type="button" className="btn" onClick={importLocks}>
              Import…
            </button>
          </li>
        </ul>
        {lockMessage && (
          <p
            role="status"
            className={lockMessage.isOk ? "text-ok small" : "text-bad small"}
          >
            {lockMessage.text}
          </p>
        )}
      </>
    ),
    matches: (
      <>
        <p className="muted">
          Files with these names get this match on every scan. Add one by
          ticking "Remember this" in Change match.
        </p>
        {saved?.length ? (
          <ul className="setting-rows">
            {saved.map((m) => (
              <li key={m.title} className="setting-row">
                <div>
                  <div className="setting-name">{m.title}</div>
                  <p className="muted small">
                    {m.name}
                    {m.season !== undefined ? `, season ${m.season}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn"
                  aria-label={`Remove ${m.title}`}
                  onClick={() => void forget(m.title)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">
            {saved ? "No saved matches yet." : "Loading…"}
          </p>
        )}
      </>
    ),
    about: <AboutSection />,
    uninstall: (
      <UninstallSection locks={locks ?? 0} savedMatches={saved?.length ?? 0} />
    ),
  };

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      // A token typed but not saved isn't thrown away by a stray click.
      onMouseDown={(e) =>
        e.target === e.currentTarget && !token && leave("close")
      }
    >
      <div className="dialog settings">
        <nav className="settings-nav" aria-label="Settings sections">
          <h2>Settings</h2>
          {SECTIONS.map((x) => (
            <button
              key={x.id}
              type="button"
              className={section === x.id ? "on" : ""}
              aria-current={section === x.id ? "page" : undefined}
              // Puts the keyboard in the dialog. Without a token, its box takes the focus instead.
              autoFocus={status.hasToken && x.id === "tmdb"}
              onClick={() => leave(x.id)}
            >
              {x.label}
            </button>
          ))}
        </nav>
        <div className="settings-main">
          <div className="settings-page">
            <header>
              <h2>{SECTIONS.find((x) => x.id === section)!.label}</h2>
              <button
                type="button"
                className="settings-close"
                aria-label="Close settings"
                onClick={() => leave("close")}
              >
                ×
              </button>
            </header>
            {pages[section]}
          </div>
          {unsaved.length > 0 && (
            <footer className="save-bar">
              <span role="status">
                {unsaved.length} unsaved change{unsaved.length === 1 ? "" : "s"}
              </span>
              <span>
                <button type="button" className="btn" onClick={undoDefaults}>
                  Undo
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={saveDefaults}
                >
                  Save changes
                </button>
              </span>
            </footer>
          )}
        </div>
      </div>
      {leavingTo && (
        // Escape here only closes this question, not Settings behind it.
        <div onKeyDown={(e) => e.key === "Escape" && e.preventDefault()}>
          <Dialog
            title="Save your changes?"
            onClose={() => setLeavingTo(undefined)}
            footer={
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setLeavingTo(undefined)}
                >
                  Keep editing
                </button>
                <button type="button" className="btn" onClick={undoDefaults}>
                  Undo
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={saveDefaults}
                >
                  Save changes
                </button>
              </>
            }
          >
            <p>You changed your defaults and haven't saved yet:</p>
            <ul className="save-changes">
              {unsaved.map((c) => (
                <li key={c.name}>
                  {c.name}: from "{c.from}" to "{c.to}"
                </li>
              ))}
            </ul>
          </Dialog>
        </div>
      )}
    </div>
  );
};

export default SettingsDialog;
