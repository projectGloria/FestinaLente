import { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { Play, Terminal, X } from "lucide-react";

export interface Target {
  row: string;
  message: string;
  pushOnly: boolean;
}
interface Props {
  root: string;
  target: Target;
  close: () => void;
  refresh: () => Promise<void>;
}

export function MiniTerminal({ root, target, close, refresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLPreElement>(null);
  const [message, setMessage] = useState(target.message);
  const [lines, setLines] = useState<string[]>([]);
  const [phase, setPhase] = useState<"edit" | "running" | "done" | "error">(
    "edit",
  );
  const active = useRef(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);

  async function run() {
    if (active.current) return;
    active.current = true;
    setPhase("running");
    const output = new Channel<string>();
    output.onmessage = (line) => setLines((previous) => [...previous, line]);
    try {
      await invoke("publish", {
        root,
        row: target.row,
        message,
        pushOnly: target.pushOnly,
        output,
      });
      setPhase("done");
    } catch (error) {
      setLines((previous) => [...previous, String(error)]);
      setPhase("error");
    } finally {
      await refresh();
      active.current = false;
    }
  }

  return (
    <dialog
      className="terminal-dialog"
      ref={dialog}
      aria-labelledby="terminal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (phase !== "running") close();
      }}
    >
      <div className="terminal-head">
        <h2 id="terminal-title">
          <Terminal size={18} />
          Mini terminal
        </h2>
        <button
          className="win-btn"
          aria-label="Close terminal"
          disabled={phase === "running"}
          onClick={close}
        >
          <X size={15} />
        </button>
      </div>
      <div className="terminal-body">
        <div className="terminal-path selectable">{target.row}</div>
        {target.pushOnly ? (
          <p>The commit is saved locally. Run to push the branch.</p>
        ) : (
          <label className="commit-label">
            Commit message
            <textarea
              autoFocus
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={phase !== "edit"}
            />
          </label>
        )}
        <pre
          ref={log}
          className="terminal-output"
          role="log"
          aria-live="polite"
        >
          {lines.length ? lines.join("\n") : "Ready to run."}
        </pre>
        <footer className="terminal-footer">
          <span role="status">
            {phase === "done"
              ? "Push complete"
              : phase === "error"
                ? "Git action stopped"
                : phase === "running"
                  ? "Running Git…"
                  : ""}
          </span>
          <button
            className="btn"
            onClick={close}
            disabled={phase === "running"}
          >
            {phase === "edit" ? "Cancel" : "Close"}
          </button>
          {phase === "edit" && (
            <button
              className="btn btn-primary"
              disabled={!target.pushOnly && !message.trim()}
              onClick={() => void run()}
            >
              <Play size={13} />
              Run
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
