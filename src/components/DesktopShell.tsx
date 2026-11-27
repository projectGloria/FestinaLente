import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  BookOpen,
  FolderOpen,
  GitBranch,
  Minus,
  Square,
  X,
} from "lucide-react";
import { GloriaInteractive } from "./GloriaInteractive";
import portrait from "../assets/gloria.png";

export function TitleBar() {
  return (
    <header className="titlebar">
      <div className="titlebar-left" data-tauri-drag-region>
        <div className="titlebar-avatar-wrap">
          <img className="titlebar-icon" src={portrait} alt="" />
        </div>
        <span className="titlebar-title" data-tauri-drag-region>
          GLORIA <span className="titlebar-slash">//</span> FESTINALENTE
        </span>
        <span className="titlebar-version">v0.1.0</span>
        <div className="telemetry-bars" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="titlebar-drag" data-tauri-drag-region />
      <div className="win-controls">
        <button
          className="win-btn"
          aria-label="Minimize"
          onClick={() => void getCurrentWindow().minimize()}
        >
          <Minus size={14} />
        </button>
        <button
          className="win-btn"
          aria-label="Maximize or restore"
          onClick={() => void getCurrentWindow().toggleMaximize()}
        >
          <Square size={12} />
        </button>
        <button
          className="win-btn close"
          aria-label="Close window"
          onClick={() => void getCurrentWindow().close()}
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
}

interface SidebarProps {
  workspace: boolean;
  select: (workspace: boolean) => void;
  root: string;
  branch: string;
  count: number;
  choose: () => void;
  disabled: boolean;
}
export function Sidebar({
  workspace,
  select,
  root,
  branch,
  count,
  choose,
  disabled,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <nav className="nav-list" aria-label="Main navigation">
        <div className="sidebar-section-label">Course navigation</div>
        <button
          className={"nav-item " + (!workspace ? "active" : "")}
          aria-current={!workspace ? "page" : undefined}
          onClick={() => select(false)}
        >
          <span className="nav-item-left">
            <BookOpen size={16} />
            Course outline
          </span>
          <span className="nav-badge">40</span>
        </button>
        <button
          className={"nav-item " + (workspace ? "active" : "")}
          aria-current={workspace ? "page" : undefined}
          onClick={() => select(true)}
        >
          <span className="nav-item-left">
            <FolderOpen size={16} />
            Workspace folders
          </span>
          <span className="nav-badge">{count}</span>
        </button>
      </nav>
      <div className="sidebar-gloria-stage" aria-hidden="true">
        <svg
          className="sidebar-gloria-reticle"
          viewBox="0 0 220 220"
          fill="none"
          stroke="currentColor"
        >
          <circle
            cx="110"
            cy="110"
            r="98"
            strokeDasharray="14 8 3 8"
            opacity=".45"
          />
          <circle
            cx="110"
            cy="110"
            r="82"
            strokeDasharray="36 22 6 22"
            opacity=".6"
          />
          <path d="M110 6v12 M110 202v12 M6 110h12 M202 110h12" />
        </svg>
        <GloriaInteractive />
        <div className="sidebar-gloria-floor" />
      </div>
      <div className="status-card">
        <div className="status-card-top">
          <span className="status-card-title">
            <GitBranch size={13} /> Course repository
          </span>
        </div>
        <p className="repo-path selectable" title={root}>
          {root || "Choose a local repository to start creating folders."}
        </p>
        {root && (
          <div className="status-kv">
            <span>Branch</span>
            <code>{branch || "—"}</code>
          </div>
        )}
        <button
          className="btn btn-sm repo-btn"
          onClick={choose}
          disabled={disabled}
        >
          <FolderOpen size={13} />
          {root ? "Change repository" : "Choose repository"}
        </button>
      </div>
    </aside>
  );
}
