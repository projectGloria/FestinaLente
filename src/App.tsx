import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GitCommitHorizontal,
  ListChecks,
  MonitorPlay,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import course from "./data/course.json";
import { CyberspaceBg } from "./components/CyberspaceBg";
import { Sidebar, TitleBar } from "./components/DesktopShell";
import { MiniTerminal, type Target } from "./components/MiniTerminal";
import "./styles/course.css";

interface State {
  existing: string[];
  dirty: string[];
  pending: string[];
  branch: string;
}
const empty: State = { existing: [], dirty: [], pending: [], branch: "" };
const key = "festinalente.courseRoot";
const inspect = (root: string) => invoke<State>("inspect", { root });
const total = course.reduce((n, s) => n + s.lessons.length, 0);
const icons = {
  Video: MonitorPlay,
  Article: FileText,
  Quiz: ListChecks,
  Exercise: Code2,
};

export default function App() {
  const [root, setRoot] = useState(() => localStorage.getItem(key) || "");
  const [state, setState] = useState<State>(empty);
  const [workspace, setWorkspace] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [detail, setDetail] = useState("");
  const [query, setQueryText] = useState("");
  const [searchExpanded, setSearchExpanded] = useState<string[]>([]);
  function setQuery(value: string) {
    setQueryText(value);
    const term = value.trim().toLowerCase();
    setSearchExpanded(
      term
        ? course
            .filter(
              (s) =>
                !s.title.toLowerCase().includes(term) &&
                s.lessons.some((l) => l.title.toLowerCase().includes(term)),
            )
            .map((s) => s.folder)
        : [],
    );
  }
  const [target, setTarget] = useState<Target | null>(null);
  const [error, setError] = useState("");
  const [scanError, setScanError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const version = useRef(0);
  const activeRoot = useRef(root);
  const refresh = useCallback(async () => {
    const current = activeRoot.current;
    if (!current) return;
    const token = ++version.current;
    try {
      const data = await inspect(current);
      if (token === version.current) {
        setState(data);
        setScanError("");
      }
    } catch (e) {
      if (token === version.current) {
        setScanError(String(e));
        setState(empty);
      }
    }
  }, []);
  useEffect(() => {
    void refresh();
    let timer: number;
    let stopped = false;
    async function poll() {
      if (!document.hidden && !lock.current) await refresh();
      if (!stopped) timer = window.setTimeout(poll, 6500);
    }
    timer = window.setTimeout(poll, 6500);
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  async function action(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const choose = () =>
    void action(async () => {
      const path = await open({
        directory: true,
        multiple: false,
        title: "Choose your existing course repository",
        defaultPath: root || undefined,
      });
      if (!path) return;
      const data = await inspect(path);
      version.current++;
      activeRoot.current = path;
      localStorage.setItem(key, path);
      setRoot(path);
      setState(data);
      setScanError("");
    });
  const existing = new Set(state.existing);
  const dirty = new Set(state.dirty);
  const pending = new Set(state.pending);
  const needle = query.trim().toLowerCase();
  function actions(row: string, label: string, parent?: string) {
    const exists = existing.has(row);
    const canCommit = dirty.has(row),
      canPush = pending.has(row);
    return (
      <div className="row-actions">
        {exists ? (
          <button
            className="btn btn-sm"
            disabled={busy}
            onClick={() =>
              void action(() => invoke("open_folder", { root, row }))
            }
          >
            <FolderOpen size={13} />
            Open in explorer
          </button>
        ) : (
          <button
            className="btn btn-sm"
            disabled={
              busy ||
              !root ||
              !!scanError ||
              (!!parent && !existing.has(parent))
            }
            title={
              !root
                ? "Choose a repository first"
                : parent && !existing.has(parent)
                  ? "Create the section folder first"
                  : undefined
            }
            onClick={() =>
              void action(async () => {
                await invoke("create_folder", { root, row });
                await refresh();
              })
            }
          >
            <FolderPlus size={13} />
            Create folder
          </button>
        )}
        {(canCommit || canPush) && (
          <button
            className="btn btn-sm btn-primary"
            disabled={busy}
            onClick={() =>
              setTarget({
                row,
                message: parent ? "Update " + label : "Create " + label,
                pushOnly: !canCommit,
              })
            }
          >
            <GitCommitHorizontal size={13} />
            Commit and Push
          </button>
        )}
      </div>
    );
  }

  const sections = course
    .map((section, index) => {
      const matches = section.title.toLowerCase().includes(needle);
      const lessons = section.lessons
        .map((lesson, i) => ({
          ...lesson,
          index: i,
          row: section.folder + "/" + lesson.folder,
        }))
        .filter(
          (l) =>
            (!workspace ||
              existing.has(l.row) ||
              dirty.has(l.row) ||
              pending.has(l.row)) &&
            (matches || l.title.toLowerCase().includes(needle)),
        );
      if (
        (!matches && !lessons.length) ||
        (workspace &&
          !existing.has(section.folder) &&
          !lessons.length &&
          !dirty.has(section.folder) &&
          !pending.has(section.folder))
      )
        return null;
      const isOpen = (needle ? searchExpanded : expanded).includes(
        section.folder,
      );
      return (
        <section
          key={section.folder}
          className={"course-section " + (isOpen ? "expanded" : "")}
        >
          <div className="course-row">
            <button
              className="section-toggle"
              aria-expanded={isOpen}
              onClick={() =>
                (needle ? setSearchExpanded : setExpanded)((old) =>
                  old.includes(section.folder)
                    ? old.filter((x) => x !== section.folder)
                    : [...old, section.folder],
                )
              }
            >
              <span className="section-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="row-title">
                <strong>{section.title}</strong>
                <small>
                  {section.lessons.length} entries <span>·</span>{" "}
                  {section.duration}
                </small>
              </span>
              {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
            {actions(
              section.folder,
              "Section " + (index + 1) + " — " + section.title,
            )}
          </div>
          {isOpen && (
            <div className="lessons">
              {lessons.map((l) => {
                const Icon = icons[l.kind as keyof typeof icons] || BookOpen;
                return (
                  <div key={l.row} className="lesson">
                    <div className="course-row lesson-row">
                      <button
                        className="lesson-toggle"
                        aria-expanded={detail === l.row}
                        onClick={() => setDetail(detail === l.row ? "" : l.row)}
                      >
                        <span className="lesson-index">
                          {index + 1}.{String(l.index + 1).padStart(2, "0")}
                        </span>
                        <Icon size={14} />
                        <span className="row-title">
                          <strong>{l.title}</strong>
                          <small>
                            {l.kind}
                            {l.duration ? " · " + l.duration : ""}
                          </small>
                        </span>
                      </button>
                      {actions(
                        l.row,
                        "Section " +
                          (index + 1) +
                          ", lesson " +
                          (l.index + 1) +
                          " — " +
                          l.title,
                        section.folder,
                      )}
                    </div>
                    {detail === l.row && (
                      <div className="lesson-detail selectable">
                        {l.description && <p>{l.description}</p>}
                        <span>
                          <Folder size={12} />
                          {l.row}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      );
    })
    .filter(Boolean);

  return (
    <>
      <CyberspaceBg />
      <div className="app-shell">
        <TitleBar />
        <div className="workspace-body">
          <Sidebar
            workspace={workspace}
            select={(v) => {
              setWorkspace(v);
              setQuery("");
            }}
            root={root}
            branch={state.branch}
            count={existing.size}
            choose={choose}
            disabled={busy}
          />
          <main className="main-pane">
            <div className="course-heading">
              <div>
                <p className="eyebrow">Maximilian Schwarzmüller</p>
                <h1>
                  {workspace ? "Workspace folders" : "React course outline"}
                </h1>
                <p className="summary">
                  {workspace
                    ? existing.size + " folders in your course repository"
                    : "40 sections · 727 lectures · 47 activities · 71h 21m"}
                </p>
              </div>
              {root && (
                <button
                  className="btn btn-sm"
                  onClick={() => void action(refresh)}
                  disabled={busy}
                >
                  <RefreshCw size={13} />
                  Refresh
                </button>
              )}
            </div>
            {(error || scanError) && (
              <div className="notice" role="alert">
                <span>{error || scanError}</span>
                <button
                  aria-label="Dismiss error"
                  onClick={() => {
                    setError("");
                    setScanError("");
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            )}
            <div className="catalog-tools">
              <label className="search">
                <Search size={15} />
                <input
                  placeholder="Find a section or lesson…"
                  aria-label="Find a section or lesson"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </label>
              <span>
                {needle
                  ? sections.length + " matching sections"
                  : workspace
                    ? "On disk"
                    : total + " entries"}
              </span>
            </div>
            <div className="catalog-scroll" key={workspace ? "disk" : "all"}>
              {sections.length ? (
                sections
              ) : (
                <div className="empty">
                  {needle
                    ? "No matching sections or lessons."
                    : root
                      ? "Your course folders will appear here as you create them."
                      : "Choose a course repository to see its folders."}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
      {target && (
        <MiniTerminal
          target={target}
          root={root}
          close={() => setTarget(null)}
          refresh={refresh}
        />
      )}
    </>
  );
}
