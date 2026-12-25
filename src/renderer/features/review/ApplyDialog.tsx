// Shown from the moment changes are confirmed until the user dismisses it. It covers the window,
// so nothing can be edited while files are written, folders move and the folder is read again.

import { useState } from "react";
import type { ApplyItem, ApplyStep, FolderMove } from "@/types";
import { groupProblems, reportTitle } from "@shared/applyReport";
import Dialog from "@components/ui/Dialog";
import type { ItemStep } from "@utils/describeItem";

export type ApplyPhase = "applying" | "extras" | "rescanning" | "done";

/** A file that isn't as it should be. */
export interface ApplyProblem {
  name: string;
  /** Its path in the list, if it's there. */
  openPath?: string;
  /** What's wrong and what to do about it. */
  error: string;
  /** Reported as done, but not all there when it was read back. */
  isMissing: boolean;
  /** Trying again won't help until something about the file is changed. */
  needsFix: boolean;
  parts: { id: ApplyStep; isDone: boolean }[];
}

export interface ApplyReport {
  /** Every file that was to be updated, over all tries. */
  total: number;
  /** What was done, one line each, e.g. "4 files renamed". */
  changes: string[];
  problems: ApplyProblem[];
  /** What's left for another try. */
  retry: ApplyItem[];
  /** Files not updated because the user stopped. */
  stopped: number;
  /** Smaller things, such as a .nfo that was left alone. */
  notes: string[];
  /** Each folder moved as a whole, and how many videos the rescan found in it at its new path. */
  folders: (FolderMove & { found: number })[];
  /** The folder (or files) shown after the rescan, when it's different from before. */
  nowShowing?: string;
}

/** The video being updated now, and how far each part of it is. */
export interface CurrentFile {
  index: number;
  name: string;
  steps: (ItemStep & { state: "todo" | "done" | "failed" })[];
}

interface ApplyDialogProps {
  phase: ApplyPhase;
  progress: { done: number; total: number };
  /** Folders moved so far, as they happen. */
  folders: FolderMove[];
  current?: CurrentFile;
  isStopping: boolean;
  /** Lets go of the file in progress (left unchanged), skips the rest, then the folder is read again. */
  onStop: () => void;
  report?: ApplyReport;
  /** Applies what's left. */
  onRetry: () => void;
  /** Closes this and shows the file, to fix what's in the way. */
  onOpenFile: (path: string) => void;
  onClose: () => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const lastPart = (p: string) =>
  p
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() ?? p;
/** The folder a path sits in, as written. */
const parentOf = (p: string) =>
  p.replace(/[\\/]+$/, "").replace(/[\\/][^\\/]*$/, "");
/** A folder that changed parent was moved; otherwise it was only renamed. */
const isMoved = (f: FolderMove) =>
  parentOf(f.from).toLowerCase() !== parentOf(f.to).toLowerCase();
const describeFolder = (f: FolderMove) =>
  isMoved(f)
    ? `Folder moved into ${lastPart(parentOf(f.to))} as ${lastPart(f.to)}`
    : `Folder renamed to ${lastPart(f.to)}`;

type LineState = "done" | "failed" | "doing" | "todo";
const MARKS: Record<Exclude<LineState, "doing">, string> = {
  done: "✓",
  failed: "!",
  todo: "",
};

/** One task: a check mark once it's done, a spinner while it's happening. */
const TaskLine = ({ state, text }: { state: LineState; text: string }) => (
  <li className={`task ${state}`}>
    <span className="task-mark" aria-hidden="true">
      {state === "doing" ? <span className="spinner small" /> : MARKS[state]}
    </span>
    <span>{text}</span>
  </li>
);

const PART_LABELS: Record<ApplyStep, { done: string; todo: string }> = {
  details: { done: "Details written", todo: "Details not written" },
  rename: { done: "Renamed", todo: "Not renamed" },
  move: { done: "Moved", todo: "Not moved" },
  nfo: { done: ".nfo written", todo: ".nfo not written" },
};

/** Names listed under a shared problem before "Show all". */
const SHOWN_NAMES = 5;

/** One problem, with every file that has it. */
const Problem = ({
  group,
  total,
  onOpenFile,
}: {
  group: ApplyProblem[];
  total: number;
  onOpenFile: (path: string) => void;
}) => {
  const [isShowingAll, setIsShowingAll] = useState(false);
  const [first] = group;
  const isOne = group.length === 1;
  const shown = isShowingAll ? group : group.slice(0, SHOWN_NAMES);
  const names = shown.map((p, at) => (
    // Two folders can each have a file with this name.
    <div key={at} className="problem-file">
      <span className="mono">{p.name}</span>
      {p.needsFix && p.openPath && (
        <button
          type="button"
          className="btn small"
          onClick={() => onOpenFile(p.openPath!)}
        >
          Open file
        </button>
      )}
    </div>
  ));
  return (
    <li>
      {isOne ? (
        names
      ) : (
        <div className="problem-count">
          {group.length === total ? `All ${total} files` : `${group.length} files`}
        </div>
      )}
      <div className="small">{first.error}</div>
      {!first.isMissing &&
        (first.parts.some((p) => p.isDone) ? (
          <div className="small">
            {first.parts.map((p, i) => (
              <span key={p.id}>
                {i > 0 && " · "}
                <span className={p.isDone ? "text-ok" : "text-warn"}>
                  {PART_LABELS[p.id][p.isDone ? "done" : "todo"]}
                </span>
              </span>
            ))}
          </div>
        ) : (
          <div className="small muted">
            {isOne
              ? "Nothing was changed in this file."
              : "Nothing was changed in these files."}
          </div>
        ))}
      {!isOne && <div className="problem-names">{names}</div>}
      {shown.length < group.length && (
        <button
          type="button"
          className="link-btn"
          onClick={() => setIsShowingAll(true)}
        >
          Show all {group.length} files
        </button>
      )}
    </li>
  );
};

const Progress = ({
  phase,
  progress,
  folders,
  current,
  isStopping,
  onStop,
}: ApplyDialogProps) => {
  const title =
    phase === "applying" && isStopping
      ? "Stopping…"
      : phase === "applying"
        ? // The file being worked on, counting from 1, so the number and the name below always agree.
          `Updating ${current ? current.index + 1 : Math.min(progress.done + 1, progress.total)} of ${plural(progress.total, "file")}`
        : phase === "extras"
          ? "Copying theme music and backdrops…"
          : "Reading the folder again…";
  // The first part that isn't done is the one happening now.
  const doing = current?.steps.findIndex((s) => s.state === "todo");
  return (
    <Dialog
      title={title}
      icon={<span className="spinner" aria-hidden="true" />}
      isBusy
      footer={
        phase === "applying" && (
          <button className="btn" onClick={onStop} disabled={isStopping}>
            {isStopping ? "Stopping…" : "Stop"}
          </button>
        )
      }
    >
      {phase === "applying" && progress.total > 0 && (
        <div className="progress-bar" aria-hidden="true">
          <span
            style={{
              width: `${Math.round((progress.done / progress.total) * 100)}%`,
            }}
          />
        </div>
      )}
      {folders.length > 0 && (
        <ul className="tasks">
          {folders.map((f) => (
            <TaskLine key={f.from} state="done" text={describeFolder(f)} />
          ))}
        </ul>
      )}
      {phase === "applying" && current && !isStopping && (
        <div aria-live="polite">
          <div className="mono task-file">{current.name}</div>
          <ul className="tasks">
            {current.steps.map((s, i) => {
              const state = i === doing ? "doing" : s.state;
              return (
                <TaskLine
                  key={s.id}
                  state={state}
                  text={
                    state === "failed"
                      ? `${s.doing} failed`
                      : state === "done"
                        ? s.done
                        : state === "doing"
                          ? s.doing
                          : s.todo
                  }
                />
              );
            })}
          </ul>
        </div>
      )}
      {isStopping && phase === "applying" && (
        <p className="small muted">
          The file in progress is left as it was, and the rest won't be started.
        </p>
      )}
    </Dialog>
  );
};

const Report = ({
  report: { total, changes, problems, retry, stopped, notes, folders, nowShowing },
  onRetry,
  onOpenFile,
  onClose,
}: {
  report: ApplyReport;
  onRetry: () => void;
  onOpenFile: (path: string) => void;
  onClose: () => void;
}) => {
  const lost = folders.filter((f) => !f.found);
  const partly = problems.filter(
    (p) => p.isMissing || p.parts.some((x) => x.isDone),
  ).length;
  const notUpdated = problems.length - partly;
  const title = reportTitle({
    total,
    notUpdated,
    partly,
    stopped,
    notes: notes.length + lost.length,
  });
  const isNoneUpdated = total > 0 && notUpdated === total;
  const hasProblems =
    problems.length > 0 || notes.length > 0 || lost.length > 0;
  const mark = isNoneUpdated
    ? "done-mark failed"
    : hasProblems || stopped
      ? "done-mark bad"
      : "done-mark";
  const canRetry = retry.length > 0;
  const retryLabel =
    stopped && total > 1
      ? `Update the other ${retry.length === 1 ? "file" : retry.length}`
      : retry.length < problems.length
        ? `Try again (${retry.length})`
        : "Try again";
  return (
    <Dialog
      title={title}
      icon={
        <span className={mark} aria-hidden="true">
          {stopped ? "■" : isNoneUpdated ? "×" : hasProblems ? "!" : "✓"}
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button
            className={canRetry ? "btn" : "btn primary"}
            onClick={onClose}
            autoFocus={!canRetry}
          >
            Done
          </button>
          {canRetry && (
            <button className="btn primary" onClick={onRetry} autoFocus>
              {retryLabel}
            </button>
          )}
        </>
      }
    >
      {problems.length > 0 && (
        <ul className="problem-list">
          {groupProblems(problems).map((group, i) => (
            <Problem
              key={i}
              group={group}
              total={total}
              onOpenFile={onOpenFile}
            />
          ))}
        </ul>
      )}
      {changes.length || folders.length ? (
        <div>
          {problems.length > 0 && (
            <div className="small muted updated-label">Updated</div>
          )}
          <ul className="tasks">
            {changes.map((c) => (
              <TaskLine key={c} state="done" text={c} />
            ))}
            {folders.map((f) => (
              <TaskLine
                key={f.from}
                state={f.found ? "done" : "failed"}
                text={describeFolder(f)}
              />
            ))}
          </ul>
        </div>
      ) : (
        !hasProblems && !stopped && (
          <p className="muted">No files were changed.</p>
        )
      )}
      {stopped > 0 && (
        <p className="small muted">
          {total === 1
            ? "It wasn't updated, and nothing in it was changed."
            : `${plural(stopped, "file")} ${stopped === 1 ? "wasn't" : "weren't"} updated because you stopped.`}
        </p>
      )}
      {lost.map((f) => (
        <p key={f.to} className="small text-warn">
          No videos were found in {f.to} afterwards. Choose the folder to check
          it.
        </p>
      ))}
      {notes.map((w) => (
        <p key={w} className="small text-warn">
          {w}
        </p>
      ))}
      {nowShowing && (
        <p className="small muted">
          The list now shows <span className="mono">{nowShowing}</span>
        </p>
      )}
    </Dialog>
  );
};

const ApplyDialog = (props: ApplyDialogProps) =>
  props.phase === "done" && props.report ? (
    <Report
      report={props.report}
      onRetry={props.onRetry}
      onOpenFile={props.onOpenFile}
      onClose={props.onClose}
    />
  ) : (
    <Progress {...props} />
  );

export default ApplyDialog;
