use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus, Stdio};
use std::sync::{Mutex, OnceLock};

type Result<T> = std::result::Result<T, String>;
static WRITE_LOCK: Mutex<()> = Mutex::new(());

#[derive(Deserialize)]
struct CourseFolder {
    folder: String,
    #[serde(default)]
    lessons: Vec<CourseFolder>,
}

fn folders() -> &'static BTreeMap<String, bool> {
    static ITEMS: OnceLock<BTreeMap<String, bool>> = OnceLock::new();
    ITEMS.get_or_init(|| {
        let sections: Vec<CourseFolder> =
            serde_json::from_str(include_str!("../../src/data/course.json"))
                .expect("valid bundled curriculum");
        let mut result = BTreeMap::new();
        for section in sections {
            for lesson in section.lessons {
                result.insert(format!("{}/{}", section.folder, lesson.folder), false);
            }
            result.insert(section.folder, true);
        }
        result
    })
}

fn cmd(root: &Path) -> Command {
    let mut cmd = Command::new("git");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.current_dir(root)
        .arg("--literal-pathspecs")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null());
    cmd
}

fn git(root: &Path, args: &[&str]) -> Result<String> {
    let output = cmd(root)
        .args(args)
        .output()
        .map_err(|e| format!("Could not run Git: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn repository(root: &Path) -> Result<()> {
    let top = git(root, &["rev-parse", "--show-toplevel"])
        .map_err(|e| format!("Choose an existing Git working repository. {e}"))?;
    if fs::canonicalize(top.trim()).ok() != Some(fs::canonicalize(root).map_err(|e| e.to_string())?)
    {
        return Err("Choose the repository’s top-level folder.".into());
    }
    Ok(())
}

fn is_redirect(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        meta.file_type().is_symlink()
    }
}

fn selection(root: &Path, row: &str) -> Result<(PathBuf, String)> {
    let section = folders().get(row).ok_or("Unknown course entry.")?;
    let mut folder = root.to_owned();
    for part in row.split('/') {
        folder.push(part);
        match fs::symlink_metadata(&folder) {
            Ok(m) if is_redirect(&m) || !m.is_dir() => {
                return Err("A course folder is occupied by a file or link.".into())
            }
            Ok(_) if folder.join(".git").exists() => {
                return Err("This folder contains a separate Git repository.".into())
            }
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    let scope = if *section {
        format!("{row}/.gitkeep")
    } else {
        row.to_owned()
    };
    Ok((folder, scope))
}

pub fn create(root: &Path, row: &str) -> Result<()> {
    let _lock = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    repository(root)?;
    let (folder, _) = selection(root, row)?;
    if !folder.parent().is_some_and(Path::is_dir) {
        return Err("Create the section folder first.".into());
    }
    if !folder.is_dir() {
        fs::create_dir(&folder).map_err(|e| e.to_string())?;
    }
    match fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(folder.join(".gitkeep"))
    {
        Ok(_) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn explore(root: &Path, row: &str) -> Result<()> {
    repository(root)?;
    let (folder, _) = selection(root, row)?;
    if !folder.is_dir() {
        return Err("Create the folder first.".into());
    }
    Command::new("explorer.exe")
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct Snapshot {
    branch: String,
    existing: Vec<String>,
    dirty: HashSet<String>,
    pending: HashSet<String>,
}

fn row_for(path: &str) -> Option<String> {
    let mut parts = path.split('/');
    let section = parts.next()?;
    let child = parts.next()?;
    if child == ".gitkeep" && parts.next().is_none() {
        return folders().contains_key(section).then(|| section.to_owned());
    }
    let row = format!("{section}/{child}");
    folders().contains_key(&row).then_some(row)
}

struct Destination {
    remote: String,
    branch: String,
    tracking: String,
}

fn destination(root: &Path, branch: &str) -> Result<Destination> {
    if branch.is_empty() {
        return Err("Check out a branch before pushing.".into());
    }
    let config = |key: &str| {
        git(
            root,
            &["config", "--get", &format!("branch.{branch}.{key}")],
        )
        .unwrap_or_default()
        .trim()
        .to_owned()
    };
    let remotes = git(root, &["remote"])?;
    let candidates: Vec<_> = remotes.lines().collect();
    let configured = config("remote");
    let remote = if !configured.is_empty() {
        if !candidates.contains(&configured.as_str()) {
            return Err("The configured upstream remote is unavailable. Check the repository’s Git configuration.".into());
        }
        configured
    } else if candidates.contains(&"origin") {
        "origin".into()
    } else if candidates.len() == 1 {
        candidates[0].to_owned()
    } else {
        return Err("Set an upstream remote for this branch before pushing.".into());
    };
    let merge = config("merge");
    let dest_branch = merge
        .strip_prefix("refs/heads/")
        .unwrap_or(branch)
        .to_owned();
    let tracking = format!("refs/remotes/{remote}/{dest_branch}");
    Ok(Destination {
        remote,
        branch: dest_branch,
        tracking,
    })
}

fn current_branch(root: &Path) -> String {
    git(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
        .unwrap_or_default()
        .trim()
        .to_owned()
}

fn dirty_rows(root: &Path) -> Result<HashSet<String>> {
    let raw = git(
        root,
        &[
            "--no-optional-locks",
            "status",
            "--porcelain=v1",
            "--no-renames",
            "-z",
            "--untracked-files=all",
        ],
    )?;
    Ok(raw
        .split('\0')
        .filter_map(|s| s.get(3..))
        .filter_map(row_for)
        .collect())
}

fn pending_rows(root: &Path, branch: &str) -> Result<HashSet<String>> {
    if git(root, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_err() {
        return Ok(HashSet::new());
    }
    let target = destination(root, branch).ok();
    let mut args = vec![
        "log",
        "--format=",
        "--name-only",
        "--no-renames",
        "-z",
        "HEAD",
    ];
    let range;
    if let Some(target) = &target {
        if git(root, &["show-ref", "--verify", "--quiet", &target.tracking]).is_ok() {
            range = format!("^{}", target.tracking);
            args.push(&range);
        }
    } else {
        args.extend(["--not", "--remotes"]);
    }
    Ok(git(root, &args)?
        .split('\0')
        .filter_map(|name| row_for(name.trim_start_matches('\n')))
        .collect())
}

pub fn snapshot(root: &Path) -> Result<Snapshot> {
    repository(root)?;
    let branch = current_branch(root);
    let existing = folders()
        .keys()
        .filter(|row| root.join(row).is_dir())
        .cloned()
        .collect();
    Ok(Snapshot {
        dirty: dirty_rows(root)?,
        pending: pending_rows(root, &branch)?,
        branch,
        existing,
    })
}

fn show_arg(arg: &str) -> String {
    if arg
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "-_/.:=".contains(c))
    {
        arg.into()
    } else {
        format!("'{}'", arg.replace('\'', "''"))
    }
}

fn run(root: &Path, args: &[&str], log: &(impl Fn(String) + Sync)) -> Result<()> {
    log(format!(
        "> git --literal-pathspecs {}",
        args.iter()
            .map(|a| show_arg(a))
            .collect::<Vec<_>>()
            .join(" ")
    ));
    let mut child = cmd(root)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let read = |stream: Box<dyn std::io::Read + Send>| {
        for line in BufReader::new(stream).split(b'\n').map_while(|s| s.ok()) {
            log(String::from_utf8_lossy(&line)
                .trim_end_matches('\r')
                .to_owned());
        }
    };
    let status: ExitStatus = std::thread::scope(|s| {
        s.spawn(|| read(Box::new(stdout)));
        s.spawn(|| read(Box::new(stderr)));
        child.wait()
    })
    .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err(format!("Git stopped with {status}. See the output above."));
    }
    Ok(())
}

pub fn publish(
    root: &Path,
    row: &str,
    message: &str,
    push_only: bool,
    log: impl Fn(String) + Sync,
) -> Result<()> {
    let _lock = WRITE_LOCK
        .try_lock()
        .map_err(|_| "Another Git or folder action is running.")?;
    repository(root)?;
    let (_, scope) = selection(root, row)?;
    let branch = current_branch(root);
    let dest = destination(root, &branch)?;
    let gitdir = PathBuf::from(git(root, &["rev-parse", "--absolute-git-dir"])?.trim());
    for name in [
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "rebase-merge",
        "rebase-apply",
        "sequencer",
    ] {
        if gitdir.join(name).exists() {
            return Err("Finish the active Git operation before committing or pushing.".into());
        }
    }
    if push_only {
        if !pending_rows(root, &branch)?.contains(row) {
            return Err("This entry has no commits waiting to push.".into());
        }
    } else {
        if message.trim().is_empty() {
            return Err("Enter a commit message.".into());
        }
        if !dirty_rows(root)?.contains(row) {
            return Err("This entry has no changes to commit. Refresh the outline.".into());
        }
        let status = git(
            root,
            &[
                "status",
                "--porcelain=v1",
                "--no-renames",
                "-z",
                "--untracked-files=all",
                "--",
                &scope,
            ],
        )?;
        // A staged deletion can remove the last path from both the index and disk.
        // Commit it directly; git add would reject the now-absent pathspec.
        if status
            .split('\0')
            .any(|entry| entry.as_bytes().get(1).is_some_and(|code| *code != b' '))
        {
            run(root, &["add", "-A", "--", &scope], &log)?;
        }
        run(
            root,
            &["commit", "--only", "-m", message.trim(), "--", &scope],
            &log,
        )?;
    }
    if current_branch(root) != branch {
        return Err("The current branch changed. Refresh before pushing.".into());
    }
    let refspec = format!("refs/heads/{branch}:refs/heads/{}", dest.branch);
    run(
        root,
        &["push", "--set-upstream", "--", &dest.remote, &refspec],
        &log,
    )
}
