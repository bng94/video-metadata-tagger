import { useEffect, useRef, useState } from "react";
import {
  CONTAINER_NOTES,
  FIELD_GROUPS,
  supports,
  type FieldId,
} from "@shared/fields";
import {
  DEFAULT_PATTERN,
  NAME_STYLES,
  PATTERN_TOKENS,
  stylesFor,
} from "@shared/naming";
import {
  baseName,
  inLayout,
  inPlace,
  parentDir,
  seasonFolderName,
  type MoveOptions,
  type MoveTarget,
} from "@shared/library";
import { isSameSpot, type Placement } from "@shared/nfo";
import type { Problem } from "@shared/problems";
import type { FolderMovePlan, MediaFile, NfoPreview } from "@/types";
import {
  canWriteField,
  episodeCode,
  episodeOf,
  finalName,
  hasCleanNfoTitle,
  idsApply,
  matchKey,
  moveTarget,
  nfoData,
  nfoKind,
  ownMoveTarget,
  seasonOf,
  styleChoice,
  withPattern,
  withStyle,
  withTypedName,
  type FileEdit,
  type StyleChoice,
  type LookupState,
} from "@utils/edits";
import { folderStatusText, placeName, type FolderState } from "@utils/folders";
import { isStraySpecial } from "@utils/specials";
import Labeled from "@components/ui/Labeled";
import Segmented from "@components/ui/Segmented";
import SettingRow from "@components/ui/SettingRow";
import Tip from "@components/ui/Tip";
import ViewButton from "@components/ui/ViewButton";
import Warning from "@components/ui/Warning";
import ClearableInput from "@components/ui/ClearableInput";
import RenumberDialog, { type EpisodeNumber } from "./RenumberDialog";
import NfoView from "./NfoView";
import PatternField, { PATTERN_KEY } from "@features/folder-panel/PatternField";

interface DetailPaneProps {
  file: MediaFile;
  /** What's off about this file, if anything. */
  problem?: Problem;
  lookup?: LookupState;
  edit?: FileEdit;
  /** Locked files are shown read-only; the app won't rename or retag them. */
  isLocked: boolean;
  onLock: (shouldLock: boolean) => void;
  /** Drops this file's own name or field choices, so it goes by its folder again. */
  onFollowFolder: (what: "name" | "fields") => void;
  onChange: (change: (e: FileEdit) => FileEdit) => void;
  /** Other checked parts of multi-part episodes in this folder that still need an .nfo. */
  partsLeft: number;
  /** Turns .nfo on for this file and those parts. */
  onNfoForParts: () => void;
  /** Where the file's folder stands against the layout. Folders are moved and renamed in the folder panel. */
  folderStatus?: FolderState;
  moveOpts: MoveOptions;
  /** Checked videos in this file's folder that will move, this one included when it does. */
  movingHere: { path: string; move: MoveTarget }[];
  /** Move or Don't move. The same answer as the folder's makes the file follow it again. */
  onMoving: (isMoving: boolean) => void;
  /** Hides the tip under Folder and leaves the file where it is. */
  onDismissTip: () => void;
  /** Hides "Not found on TMDB" until the next rescan. */
  onDismissNoMatch: () => void;
  onChangeMatch: () => void;
  onRetry: () => void;
}

type Tab = "details" | "nfo";
/** "keep" until a spot is picked, so an existing .nfo keeps its own. */
type SpecialMode = "keep" | "none" | "start" | "before" | "after";

const LONG_FIELDS: FieldId[] = ["comment"];

const DetailPane = (props: DetailPaneProps) => {
  const {
    file,
    problem,
    lookup,
    edit,
    isLocked: locked,
    onLock,
    onFollowFolder,
    onChange,
    partsLeft,
    onNfoForParts,
    folderStatus,
    moveOpts,
    movingHere,
    onMoving,
    onDismissTip,
    onDismissNoMatch,
    onChangeMatch,
    onRetry,
  } = props;
  const match = lookup?.status === "done" ? lookup.match : undefined;
  const isMatched = !!match && match.confidence !== "none";
  const naming = match?.naming;
  const ext = file.ext.replace(".", "").toUpperCase();
  const [tab, setTab] = useState<Tab>("details");
  const [isRenumbering, setIsRenumbering] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);

  const facts = [
    file.info.duration,
    file.info.resolution,
    file.info.frameRate,
    file.info.audio,
    file.info.size,
    file.info.created && `Created ${file.info.created}`,
  ].filter(Boolean);

  // Formats that can't hold tags still list the fields when a .nfo will be written.
  const showTable = file.container !== "none" || !!edit?.shouldWriteNfo;
  const fieldCount = edit
    ? Object.entries(edit.fields).filter(
        ([id, f]) => f?.isOn && canWriteField(file, edit, id as FieldId),
      ).length
    : 0;

  // ---- .nfo preview: built in the main process, so it includes any .nfo already on disk ----
  const data = edit ? nfoData({ file, edit, match }) : undefined;
  const newName =
    edit?.shouldRename && edit.rename.trim()
      ? finalName(file, edit)
      : undefined;
  const dataKey = JSON.stringify([data, newName]);
  const [loaded, setLoaded] = useState<{ path: string; preview: NfoPreview }>();
  useEffect(() => {
    if (tab !== "nfo") {
      setLoaded(undefined);
      return;
    }
    let isLive = true;
    const t = setTimeout(() => {
      window.api
        .nfoPreview({ path: file.path, newName, data })
        .then((p) => isLive && setLoaded({ path: file.path, preview: p }));
    }, 150);
    return () => {
      isLive = false;
      clearTimeout(t);
    };
    // dataKey stands in for data and newName. file changes after applying, when the .nfo may have too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, file, dataKey]);

  // Never another video's .nfo while this one's is still being read.
  const preview = loaded?.path === file.path ? loaded.preview : undefined;
  /** The video has a .nfo now. The scan already knows; the preview has just read it. */
  const hasNfo = preview ? preview.current !== undefined : !!file.hasNfo;

  /** A release group's info sheet, say, which the app never writes over. */
  const isForeignNfo = hasNfo && !!data && preview?.status === "skip";
  const nfoHint = isForeignNfo
    ? "This .nfo wasn't made for Jellyfin or Kodi, so the app leaves it alone."
    : hasNfo
      ? "This video already has one. Everything not marked below is kept."
      : "This video doesn't have one yet. Jellyfin and Kodi read their details from it.";

  const dir = parentDir(file.path) ?? "";
  // Same words as the file list.
  const folderNote = folderStatusText(folderStatus);

  // ---- Move: where this file goes, and whether its folder goes with it ----
  /** Where it belongs by its own number. A special left with its season goes there only when Move is picked. */
  const ownTarget = edit
    ? ownMoveTarget({ edit, match, opts: moveOpts })
    : undefined;
  const target = edit?.shouldMove
    ? moveTarget({ edit, match, opts: moveOpts })
    : ownTarget;
  const isInPlace = !!ownTarget && inPlace(file.path, ownTarget);
  const isStray =
    !!edit && isStraySpecial({ path: file.path, edit, match, opts: moveOpts });
  const isLeftSpecial =
    isStray && !!edit?.isSpecialLeft && edit.moveChoice !== "move";
  const [movePlan, setMovePlan] = useState<FolderMovePlan>();
  // Planned with the other videos leaving this folder: a folder only moves as a whole when all of them do.
  const moveItems = !target
    ? []
    : movingHere.some((i) => i.path === file.path)
      ? movingHere
      : [{ path: file.path, move: target }];
  const moveKey = JSON.stringify([dir, moveItems]);
  useEffect(() => {
    setMovePlan(undefined);
    if (!moveItems.length) return;
    let isLive = true;
    const t = setTimeout(() => {
      void window.api
        .folderMovePreview({ dir, items: moveItems })
        .then((p) => isLive && setMovePlan(p));
    }, 150);
    return () => {
      isLive = false;
      clearTimeout(t);
    };
    // moveKey stands in for dir and moveItems.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveKey]);
  const goesTo = movePlan?.groups?.find((g) => g.paths.includes(file.path))?.to;
  /** Picked for this file, or its tip dismissed: nothing more to suggest. */
  const isSettled =
    edit?.moveChoice === "stay" || (isLeftSpecial && !!edit?.isTipDismissed);
  const moveNote =
    !ownTarget || isInPlace
      ? undefined
      : edit?.moveChoice === "stay"
        ? "stays here, set for this file"
        : edit?.moveChoice
          ? "set for this file"
          : isLeftSpecial
            ? "stays with its season"
            : "same as its folder";
  // A folder that's out of place as a whole is moved in its own panel, so only a stray file gets a tip.
  const isStrayFile =
    folderStatus?.status === "partly" &&
    !!ownTarget &&
    !inLayout(file.path, ownTarget);
  const hasTip =
    !isSettled &&
    (isLeftSpecial || (!edit?.shouldMove && (isStray || isStrayFile)));
  const tipText = isStray
    ? `${isLeftSpecial ? "Optional" : "Recommended"}: Special episode, move it to Season 00 to match Jellyfin's preferred layout.`
    : `Recommend: Move it to ${ownTarget?.kind === "tv" ? seasonFolderName(ownTarget) : "its movie folder"} to match Jellyfin's preferred layout.`;

  if (locked) {
    const now = FIELD_GROUPS.flatMap((g) => g.fields).filter((f) =>
      file.current[f.id]?.trim(),
    );
    return (
      <div className="pane">
        <header className="dp-head">
          <div className="dp-head-text">
            <div className="dp-kicker">Locked</div>
            <h2 className="dp-title">
              {file.current.title?.trim() || file.name}
            </h2>
          </div>
          <div className="dp-head-actions">
            <ViewButton path={file.path} kind="file" />
            <button className="btn small" onClick={() => onLock(false)}>
              Unlock
            </button>
          </div>
        </header>
        <p className="muted small">
          The app won't rename or retag this file until you unlock it. The lock
          is saved in the app's settings, not next to the video.
        </p>
        <section className="dp-section">
          <div className="dp-label">Filename</div>
          <div className="name-box">{file.name}</div>
        </section>
        {facts.length > 0 && <p className="dp-facts">{facts.join("  ·  ")}</p>}
        <div className="dp-label locked-now">On the file now</div>
        {now.length ? (
          <table className="fields readonly">
            <tbody>
              {now.map(({ id, label }) => (
                <tr key={id}>
                  <td className="col-name">{label}</td>
                  <td className="col-value">{file.current[id]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small">No details fields are filled in.</p>
        )}
      </div>
    );
  }

  const setField = (
    id: FieldId,
    change: Partial<{ isOn: boolean; value: string }>,
  ) =>
    onChange((e) => {
      const cur = e.fields[id] ?? { isOn: false, value: "" };
      const next = { ...cur, ...change, isOwn: true };
      // Typing in a field turns it on.
      if (change.value !== undefined && change.isOn === undefined)
        next.isOn = true;
      return { ...e, fields: { ...e.fields, [id]: next } };
    });

  /** Ticks every field with a value, or unticks them all. Only this file. */
  const setAllFields = (isOn: boolean) =>
    onChange((e) => ({
      ...e,
      fields: Object.fromEntries(
        Object.entries(e.fields).map(([id, f]) => {
          // Keep a planned clear (e.g. an old Subtitle) ticked too.
          const isClearing =
            !!match?.clear?.includes(id as FieldId) &&
            !!file.current[id as FieldId];
          const isWorth = !!f && (f.value.trim() !== "" || isClearing);
          return [
            id,
            f &&
              (isWorth ? { ...f, isOwn: true, isOn } : { ...f, isOn: false }),
          ];
        }),
      ),
    }));

  /** A custom pattern starts from the one used here before, then the last one used for a folder. */
  const setStyle = (style: StyleChoice) =>
    onChange((x) => ({
      ...withStyle({
        file,
        edit: x,
        match,
        style,
        pattern:
          style === "pattern"
            ? (x.pattern ??
              localStorage.getItem(PATTERN_KEY) ??
              DEFAULT_PATTERN)
            : undefined,
      }),
      isNameOwn: true,
    }));
  const hasOwnFields =
    !!edit && Object.values(edit.fields).some((f) => f?.isOwn);

  const isNameSame = !!edit && finalName(file, edit) === file.name;

  const kind = edit ? nfoKind({ file, edit, match }) : match?.type;
  const isSpecial = !!edit && kind === "tv" && seasonOf(edit, match) === "0";
  /** The .nfo on disk lists this special both after a season and before one. */
  const spotConflict = isSpecial ? file.nfoSpotConflict : undefined;
  const setPlacement = (placement: Placement | null) =>
    onChange((e) => ({
      ...e,
      placement,
      isSpotPicked: true,
      // Picking one of two spots only helps once the .nfo is written.
      shouldWriteNfo: e.shouldWriteNfo || !!spotConflict,
    }));

  // Where a special is listed. The four spots are the ones Jellyfin and Kodi both understand.
  const spot = edit?.placement;
  const specialMode: SpecialMode =
    spot === undefined
      ? "keep"
      : !spot
        ? "none"
        : spot.episode !== undefined
          ? "before"
          : spot.isSeasonStart
            ? "start"
            : "after";
  const setSpecialMode = (mode: SpecialMode) => {
    const season = spot?.season ?? match?.placement?.season ?? 1;
    if (mode === "none") setPlacement(null);
    else if (mode === "after") setPlacement({ season });
    else if (mode === "start") setPlacement({ season, isSeasonStart: true });
    else if (mode === "before")
      setPlacement({
        season,
        episode: spot?.episode ?? match?.placement?.episode ?? 1,
      });
  };
  const isSuggestedSpot = isSameSpot(spot, match?.placement);
  const suggested = match?.values.season === "0" ? match.placement : undefined;
  const describeSpot = (p: Placement) =>
    p.episode !== undefined
      ? `before ${episodeCode(p.season, p.episode)}`
      : `${p.isSeasonStart ? "before" : "after"} season ${p.season}`;
  /** The spot's neighbours, e.g. ["S06 E03", "S06 E04"]. */
  const neighbours = (p: Placement): [string, string] => {
    if (p.episode !== undefined)
      return [
        p.episode > 1
          ? episodeCode(p.season, p.episode - 1)
          : `Start of season ${p.season}`,
        episodeCode(p.season, p.episode),
      ];
    if (p.isSeasonStart)
      return [
        p.season > 1 ? `End of season ${p.season - 1}` : "Start of the show",
        episodeCode(p.season, 1),
      ];
    return [`End of season ${p.season}`, `Season ${p.season + 1}`];
  };

  /** Gives the file a new number, in or out of Specials. A new special starts out where it was numbered before; one that already was keeps its spot. */
  const renumber = ({ season, episode }: EpisodeNumber) => {
    const oldSeason = Number(seasonOf(edit!, match)) || 1;
    const oldEpisode = Number(episodeOf(edit!, match)) || 0;
    onChange((x) => ({
      ...x,
      placement:
        season !== "0"
          ? null
          : isSpecial
            ? x.placement
            : { season: oldSeason, episode: oldEpisode + 1 },
      fields: {
        ...x.fields,
        season: { isOn: true, value: season, isOwn: true },
        episode: { isOn: true, value: episode, isOwn: true },
      },
    }));
    setIsRenumbering(false);
  };
  const matchedCode =
    match?.type === "tv" && match.values.season && match.values.episode
      ? episodeCode(match.values.season, match.values.episode)
      : undefined;
  const isRenumbered = !!edit && !!matchedCode && !idsApply(edit, match);
  /** Back to the season, episode and spot TMDB has. */
  const useMatchedNumber = () =>
    onChange((x) => ({
      ...x,
      placement:
        match!.values.season === "0" ? (match!.placement ?? null) : undefined,
      fields: {
        ...x.fields,
        season: { isOn: true, value: match!.values.season! },
        episode: { isOn: true, value: match!.values.episode! },
      },
    }));
  /** Shown under the number once it's no longer the one TMDB matched. */
  const mismatchNote = isRenumbered && (
    <div className="note">
      TMDB has this video as {matchedCode}. The .nfo leaves out its IDs and air
      date.{" "}
      <button className="link-btn" onClick={useMatchedNumber}>
        Go back to {matchedCode}
      </button>
    </div>
  );

  const listedAs =
    edit && seasonOf(edit, match) && episodeOf(edit, match)
      ? episodeCode(seasonOf(edit, match)!, episodeOf(edit, match)!)
      : undefined;
  /** The number this video has, and the one way to change it here. */
  const numberLine = (
    <SettingRow
      name="Episode number"
      detail={listedAs ?? "No number yet"}
      control={
        <button className="btn small" onClick={() => setIsRenumbering(true)}>
          Change number…
        </button>
      }
    >
      {mismatchNote}
    </SettingRow>
  );

  /** One group of the Details table, every field in order, ticked or not. */
  const renderGroup = (g: (typeof FIELD_GROUPS)[number]) => {
    const rows = g.fields.filter((f) => canWriteField(file, edit, f.id));
    if (!rows.length) return null;
    return (
      <tbody key={g.name}>
        <tr className="group">
          <td colSpan={4}>{g.name}</td>
        </tr>
        {rows.map(({ id, label }) => {
          const f = edit?.fields[id];
          const now = file.current[id];
          const isNfoOnly = !supports(file.container, id);
          const placeholder = !edit
            ? ""
            : f?.isOn && now
              ? "Will be cleared"
              : "Nothing found";
          return (
            <tr key={id} className={f?.isOn ? "" : "off"}>
              <td className="col-check">
                <input
                  type="checkbox"
                  aria-label={`Write ${label}`}
                  checked={!!f?.isOn}
                  disabled={!edit}
                  onChange={(e) => setField(id, { isOn: e.target.checked })}
                />
              </td>
              <td className="col-name">
                {label}
                {isNfoOnly && <span className="tag">.nfo only</span>}
              </td>
              <td
                className="col-now"
                title={
                  isNfoOnly ? `${ext} files can't hold this field` : undefined
                }
              >
                {isNfoOnly ? (
                  <span className="muted">n/a</span>
                ) : (
                  now || <span className="muted">empty</span>
                )}
              </td>
              <td>
                <ClearableInput
                  isWrapping={!LONG_FIELDS.includes(id)}
                  rows={LONG_FIELDS.includes(id) ? 3 : undefined}
                  value={f?.value ?? ""}
                  disabled={!edit}
                  placeholder={placeholder}
                  aria-label={`New ${label}`}
                  onChange={(v) => setField(id, { value: v })}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    );
  };

  // ---- Header: what this file was matched to ----
  // A special by the match, or by a Season of 0 typed on the Details tab (for things TMDB doesn't have).
  const title =
    lookup?.status === "loading"
      ? "Looking up…"
      : lookup?.status === "error"
        ? "Couldn't look this up"
        : !isMatched
          ? "No match"
          : match!.type === "tv"
            ? (naming?.episodeTitle ?? match!.label)
            : match!.label;
  const kicker =
    match?.type === "tv" && naming
      ? `${naming.base} · ${naming.code}${isSpecial ? " · Special" : ""}`
      : match?.type === "movie"
        ? "Movie"
        : "";

  // ---- Warning: what settles it is in its box, and back in the header once it's gone ----
  /** A file in the wrong folder has its tip in the Folder row. */
  const warning = problem?.kind === "folder" ? undefined : problem;
  const isMatchWarning = !!warning && warning.kind !== "spot";
  /** There's an episode or movie to keep. */
  const canKeep =
    isMatched &&
    isMatchWarning &&
    warning.kind !== "number" &&
    warning.kind !== "missing";
  const keepMatch = () =>
    onChange((x) => ({
      ...x,
      keptMatch: matchKey(match!),
      isIncluded: true,
      isCheckPicked: true,
    }));
  /** Kept, or dismissed without one. */
  const isSettledMatch =
    !!match && (!isMatched || edit?.keptMatch === matchKey(match));
  const openNfoTab = () => {
    setTab("nfo");
    // Once the tab is drawn, so there's room to scroll to it.
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView());
  };
  const matchButtons = (
    <>
      {lookup?.status === "error" && (
        <button className="btn small" onClick={onRetry}>
          Try again
        </button>
      )}
      {lookup && lookup.status !== "loading" && (
        <button className="btn small" onClick={onChangeMatch}>
          {isMatched ? "Change match" : "Search manually"}
        </button>
      )}
    </>
  );

  return (
    <div className="pane">
      <header className="dp-head">
        <div className="dp-head-text">
          {kicker && <div className="dp-kicker">{kicker}</div>}
          <h2 className={isMatched ? "dp-title" : "dp-title muted"}>{title}</h2>
          {lookup?.status === "error" && !problem && (
            <div className="text-bad small">{lookup.error}</div>
          )}
        </div>
        <div className="dp-head-actions">
          {!isMatchWarning && matchButtons}
          <ViewButton path={file.path} kind="file" />
          <button
            className="btn small ghost"
            title="Stops the app from changing this file."
            onClick={() => onLock(true)}
          >
            Lock
          </button>
        </div>
      </header>
      {warning && (
        <Warning
          title={warning.text}
          icon={warning.isBad ? "error" : "warning"}
          isBad={warning.isBad}
          onDismiss={warning.kind === "none" ? onDismissNoMatch : undefined}
          actions={
            isMatchWarning ? (
              <>
                {canKeep && (
                  <button className="btn small" onClick={keepMatch}>
                    Keep this match
                  </button>
                )}
                {matchButtons}
              </>
            ) : (
              tab !== "nfo" && (
                <button className="btn small" onClick={openNfoTab}>
                  Open .nfo tab
                </button>
              )
            )
          }
        >
          <p>{warning.detail}</p>
        </Warning>
      )}
      {/* A note on a match that's fine otherwise. Once an uncertain one is kept or dismissed, its note is settled too. */}
      {match?.note && !warning && !isSettledMatch && (
        <div className="note">{match.note}</div>
      )}
      {naming?.part && edit && !hasCleanNfoTitle(file) && (
        <div className="note part-note">
          <span>
            {`Part ${naming.part.number} of a multi-part episode. Jellyfin shows TMDB's title, "${naming.part.tmdbTitle}", unless this file has an .nfo.`}
            {edit.shouldWriteNfo &&
              ` With the .nfo on, it reads "${naming.episodeTitle}" once you apply and refresh the show.`}
          </span>
          {partsLeft > 0 ? (
            <button
              className="btn small"
              title="The other checked parts in this folder have no .nfo either."
              onClick={onNfoForParts}
            >
              {edit.shouldWriteNfo
                ? `Turn on for the other ${partsLeft === 1 ? "part" : `${partsLeft} parts`} too`
                : `Turn on .nfo for all ${partsLeft + 1} parts`}
            </button>
          ) : (
            !edit.shouldWriteNfo && (
              <button
                className="btn small"
                onClick={() =>
                  onChange((x) => ({ ...x, shouldWriteNfo: true }))
                }
              >
                Turn on .nfo
              </button>
            )
          )}
        </div>
      )}

      <div className="panel-rows">
        <SettingRow
          name="Filename"
          detail={
            !edit || edit.shouldRename
              ? undefined
              : isNameSame
                ? "Already has this name."
                : "Not renamed."
          }
        >
          <div className="labeled">
            <Labeled label="Current name">
              <div className="name-box">{file.name}</div>
            </Labeled>
            <Labeled label="New name">
              <div
                className={
                  edit?.shouldRename
                    ? "filename-field on"
                    : edit && !isNameSame
                      ? "filename-field kept"
                      : "filename-field"
                }
              >
                <ClearableInput
                  isWrapping
                  className="filename-input"
                  wrapClassName="grow"
                  value={edit?.rename ?? ""}
                  disabled={!edit}
                  placeholder={
                    lookup?.status === "loading" ? "Looking up…" : ""
                  }
                  onChange={(v) =>
                    onChange((x) => ({
                      ...withTypedName({ file, edit: x, name: v }),
                      isNameOwn: true,
                    }))
                  }
                  spellCheck={false}
                  aria-label="New filename, without extension"
                />
                <span
                  className="filename-ext"
                  title="The file keeps its extension"
                >
                  {file.ext}
                </span>
              </div>
            </Labeled>
            {edit && (
              <Labeled label="Name style">
                <select
                  aria-label="Name style"
                  value={styleChoice(edit)}
                  onChange={(e) => setStyle(e.target.value as StyleChoice)}
                >
                  <option value="keep">Keep current filename</option>
                  {naming &&
                    stylesFor(naming, file.name).map((id) => (
                      <option key={id} value={id}>
                        {NAME_STYLES.find((s) => s.id === id)!.label}
                      </option>
                    ))}
                  {naming && <option value="pattern">Custom pattern</option>}
                  {styleChoice(edit) === "custom" && (
                    <option value="custom">Typed by hand</option>
                  )}
                </select>
              </Labeled>
            )}
            {edit && styleChoice(edit) === "pattern" && (
              <Labeled label="Pattern">
                <PatternField
                  value={edit.pattern ?? ""}
                  onChange={(pattern) =>
                    onChange((x) => ({
                      ...withPattern({ file, edit: x, match, pattern }),
                      isNameOwn: true,
                    }))
                  }
                  tokens={PATTERN_TOKENS}
                  label="Filename pattern"
                />
              </Labeled>
            )}
          </div>
          {edit?.isNameOwn && (
            <p className="setting-detail">
              Set for this file, so the folder's Filenames setting doesn't
              change it.{" "}
              <button
                className="link-btn"
                onClick={() => onFollowFolder("name")}
              >
                Same as folder
              </button>
            </p>
          )}
        </SettingRow>

        {edit && (
          <SettingRow
            name="Folder"
            note={moveNote}
            detail={
              isInPlace
                ? "Already in its Jellyfin folder."
                : !ownTarget && folderNote
                  ? `${folderNote}.`
                  : undefined
            }
            control={
              ownTarget && (
                <Segmented
                  label="Move this file"
                  value={edit.shouldMove && !isLeftSpecial ? "move" : "stay"}
                  onChange={(id) => onMoving(id === "move")}
                  options={[
                    // Its folder is set to move, and the special goes along to the same season folder.
                    {
                      id: "stay",
                      label:
                        isLeftSpecial && edit.shouldMove
                          ? "With its season"
                          : "Don't move",
                    },
                    {
                      id: "move",
                      label: "Move",
                      isDisabled: isInPlace,
                      title: isInPlace
                        ? "Already in its Jellyfin folder."
                        : undefined,
                    },
                  ]}
                />
              )
            }
          >
            <div className="labeled">
              <Labeled label="Now in">
                <span className="mono">{baseName(dir)}</span>
              </Labeled>
              {!isInPlace && target && !isSettled && (
                <Labeled
                  label={
                    edit.shouldMove
                      ? "Moves to"
                      : isLeftSpecial
                        ? "Could go in"
                        : "Belongs in"
                  }
                >
                  <span className={edit.shouldMove ? "mono text-ok" : "mono"}>
                    {goesTo ? placeName(goesTo, target.kind === "tv") : "…"}
                  </span>
                </Labeled>
              )}
            </div>
            {edit.shouldMove && movePlan?.isWholeFolder && (
              <p className="setting-detail">
                Everything in this folder goes with it, because no other video
                stays here.
              </p>
            )}
            {edit.shouldMove && movePlan?.error && (
              <p className="text-bad small">{movePlan.error}</p>
            )}
            {hasTip && (
              <Tip
                text={tipText}
                isOptional={isLeftSpecial}
                onAction={onDismissTip}
              />
            )}
          </SettingRow>
        )}
      </div>

      {facts.length > 0 && (
        <p className="dp-facts" title="Read from the file">
          {facts.join("  ·  ")}
        </p>
      )}

      <div
        ref={tabsRef}
        className="tabs"
        role="tablist"
        aria-label="What gets written"
      >
        <button
          role="tab"
          aria-selected={tab === "details"}
          className="tab"
          onClick={() => setTab("details")}
        >
          Details <span className="tab-count">{fieldCount}</span>
        </button>
        <button
          role="tab"
          aria-selected={tab === "nfo"}
          className="tab"
          onClick={() => setTab("nfo")}
        >
          .nfo{" "}
          <span className={edit?.shouldWriteNfo ? "tab-state on" : "tab-state"}>
            {edit?.shouldWriteNfo ? "On" : "Off"}
          </span>
        </button>
        <span className="spacer" />
        {tab === "details" && edit && showTable && (
          <span className="field-actions">
            <button
              className="btn small ghost"
              title="Ticks every field that has a new value. Empty fields stay unticked."
              onClick={() => setAllFields(true)}
            >
              Check all
            </button>
            <button
              className="btn small ghost"
              onClick={() => setAllFields(false)}
            >
              Uncheck all
            </button>
          </span>
        )}
      </div>

      {tab === "details" && (
        <div role="tabpanel">
          {hasOwnFields && showTable && (
            <p className="setting-detail own-fields">
              The fields you changed here are set for this file, so the folder's
              Fields to write doesn't change them.{" "}
              <button
                className="link-btn"
                onClick={() => onFollowFolder("fields")}
              >
                Same as folder
              </button>
            </p>
          )}
          {CONTAINER_NOTES[file.container] && (
            <div className="note">{CONTAINER_NOTES[file.container]}</div>
          )}
          {showTable && (
            <table className="fields">
              <thead>
                <tr>
                  <th className="col-check" aria-label="Write" />
                  <th className="col-name">Field</th>
                  <th className="col-now">Now</th>
                  <th>New value</th>
                </tr>
              </thead>
              {FIELD_GROUPS.map(renderGroup)}
            </table>
          )}
        </div>
      )}

      {tab === "nfo" && (
        <div role="tabpanel" className="nfo-panel">
          <div className="nfo-toggle">
            <button
              role="switch"
              aria-checked={!!edit?.shouldWriteNfo}
              aria-label={
                hasNfo ? "Update the .nfo file" : "Create a .nfo file"
              }
              className="switch"
              disabled={!edit || (isForeignNfo && !edit.shouldWriteNfo)}
              onClick={() =>
                onChange((x) => ({ ...x, shouldWriteNfo: !x.shouldWriteNfo }))
              }
            />
            <div>
              <div>
                {isForeignNfo
                  ? "Can't update this .nfo file"
                  : hasNfo
                    ? "Update the .nfo file"
                    : "Create a .nfo file"}
              </div>
              <div className="muted small">{nfoHint}</div>
            </div>
          </div>

          {edit && !match?.type && (
            <div className="placement">
              <div className="dp-label">Write it as</div>
              <div
                className="segmented"
                role="radiogroup"
                aria-label="Write the .nfo as"
              >
                {(["tv", "movie"] as const).map((k) => (
                  <button
                    key={k}
                    role="radio"
                    aria-checked={kind === k}
                    className={kind === k ? "on" : ""}
                    onClick={() => onChange((x) => ({ ...x, kind: k }))}
                  >
                    {k === "tv" ? "Episode" : "Movie"}
                  </button>
                ))}
              </div>
              {kind === "tv" && !isSpecial && (
                <p className="muted small">
                  For a special, use Change number and set Season to 0, with an
                  episode number the show's other specials don't use.
                </p>
              )}
            </div>
          )}

          {edit && kind === "tv" && (
            <div className="panel-rows">
              {numberLine}
              {isSpecial && (
                <SettingRow
                  name="Show in Jellyfin"
                  detail={
                    specialMode === "keep"
                      ? "No spot picked. If the .nfo already has one, it's kept."
                      : "Where it's listed among the regular episodes."
                  }
                  control={
                    <Segmented
                      label="Where this special is listed"
                      value={specialMode}
                      onChange={setSpecialMode}
                      options={[
                        { id: "none", label: "Specials only" },
                        { id: "start", label: "Before season" },
                        { id: "before", label: "Before episode" },
                        { id: "after", label: "After season" },
                      ]}
                    />
                  }
                >
                  {spotConflict && (
                    <div className="spot-conflict" role="note">
                      <div>
                        <strong>This .nfo has two spots, and only one can stay</strong>
                        <p>
                          {edit.isSpotPicked
                            ? `Keeps "${spot ? describeSpot(spot) : "specials only"}". The rest is removed when you apply.`
                            : `It says both "${describeSpot(spotConflict[0])}" and "${describeSpot(spotConflict[1])}". Pick the one to keep.`}
                        </p>
                      </div>
                      <div className="spot-choices">
                        {spotConflict.map((p) => (
                          <button
                            key={describeSpot(p)}
                            type="button"
                            className="btn small"
                            aria-pressed={
                              !!edit.isSpotPicked && isSameSpot(spot, p)
                            }
                            onClick={() => setPlacement(p)}
                          >
                            Keep {describeSpot(p)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </SettingRow>
              )}
              {isSpecial && spot && (
                <>
                  <SettingRow
                    name="Position"
                    detail={
                      isSuggestedSpot ? "Suggested by its air date." : undefined
                    }
                    control={
                      <div className="spot-numbers">
                        <label>
                          Season
                          <input
                            className="num tiny"
                            type="number"
                            min={1}
                            value={spot.season}
                            onChange={(e) =>
                              setPlacement({
                                ...spot,
                                season: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                          />
                        </label>
                        {spot.episode !== undefined && (
                          <label>
                            Episode
                            <input
                              className="num tiny"
                              type="number"
                              min={1}
                              value={spot.episode}
                              onChange={(e) =>
                                setPlacement({
                                  ...spot,
                                  episode: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                })
                              }
                            />
                          </label>
                        )}
                      </div>
                    }
                  />
                  {/* Where it lands, drawn instead of explained. */}
                  <SettingRow
                    name="Plays between"
                    control={
                      <div className="place-strip">
                        <span className="place-chip">{neighbours(spot)[0]}</span>
                        <span className="place-arrow">›</span>
                        <span className="place-chip special">
                          {naming?.episodeTitle || "This special"}
                        </span>
                        <span className="place-arrow">›</span>
                        <span className="place-chip">{neighbours(spot)[1]}</span>
                      </div>
                    }
                  />
                </>
              )}
              {isSpecial && suggested && !isSuggestedSpot && (
                <div className="panel-row">
                  <Tip
                    text={`Optional: Its air date suggests ${describeSpot(suggested)}.`}
                    isOptional
                    action="Use this"
                    onAction={() => setPlacement(suggested)}
                  />
                </div>
              )}
            </div>
          )}

          {!data && edit && (
            <p className="muted small">
              Pick Episode or Movie above, so the .nfo knows what it describes.
            </p>
          )}
          {preview && (preview.xml || preview.current !== undefined) && (
            <NfoView
              key={file.path}
              preview={preview}
              isOn={!!edit?.shouldWriteNfo}
              isKindUnknown={!data}
            />
          )}
        </div>
      )}

      {edit && isRenumbering && (
        <RenumberDialog
          file={file}
          match={match}
          start={{
            season: seasonOf(edit, match) ?? "",
            episode: episodeOf(edit, match) ?? "",
          }}
          onCancel={() => setIsRenumbering(false)}
          onConfirm={renumber}
        />
      )}
    </div>
  );
};

export default DetailPane;
