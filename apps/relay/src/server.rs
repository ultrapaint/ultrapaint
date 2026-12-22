//! The way to a project's server (ADR 0003): the one running, by its run file and the token
//! beside it, or, with none running, one started for it.

use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::Duration;

use rustix::process::{Pid, test_kill_process};
use serde::Deserialize;

use crate::http::Client;
use crate::log;
use crate::project::Project;

/// Where a server answers MCP, under its address.
const MCP_PATH: &str = "/mcp";
/// Where a server this program starts writes its log, in the project's state directory: not this
/// program's stderr, which over SSH is the session's, and which a server outliving it (an editor
/// connected to it) would hold open, and the agent's session with it.
const SERVER_LOG: &str = "mcp-server.log";

const HEALTH_TIMEOUT: Duration = Duration::from_secs(2);
const START_TIMEOUT: Duration = Duration::from_mins(2);

/// Where the project's server answers MCP, and the token it asks for.
#[derive(Clone)]
pub struct Target {
    pub token: String,
    /// The server's `/mcp`.
    pub url: String,
}

/// How a server is started when none runs.
pub struct Serve {
    /// The program and its arguments, as a JSON array (`ULTRAPAINT_SERVE`): the `ultrapaint`
    /// command says how it runs the server.
    pub argv: Option<String>,
    /// `--user-dir` as this program was given it, absolute: the server started is given it too.
    pub user_dir: Option<PathBuf>,
}

/// The way to one project's server.
pub struct Way {
    client: Arc<Client>,
    /// Held while the server is looked for or started: calls that come meanwhile wait for it.
    known: Mutex<Option<Target>>,
    project: Project,
    serve: Arc<Serve>,
}

/// What a server's run file says (`apps/server/src/run-file.ts`).
#[derive(Deserialize)]
struct Run {
    pid: i32,
    token: String,
    url: String,
}

#[derive(Deserialize)]
struct Health {
    token: Option<String>,
}

/// The line a server prints once it answers (`--ready-json`).
#[derive(Deserialize)]
struct Ready {
    url: String,
}

impl Way {
    pub fn new(project: Project, client: Arc<Client>, serve: Arc<Serve>) -> Self {
        Self {
            client,
            known: Mutex::default(),
            project,
            serve,
        }
    }

    /// Where the server is, one started when none runs.
    pub fn reach(&self) -> Result<Target, String> {
        let mut known = self.known.lock().unwrap();
        if let Some(target) = &*known {
            return Ok(target.clone());
        }
        let url = match self.live_run() {
            Some(run) => run.url,
            None => self.start()?,
        };
        let target = self.target(&url)?;
        *known = Some(target.clone());
        Ok(target)
    }

    /// Where the server is now that nothing answers at `gone`.
    pub fn reach_again(&self, gone: &Target) -> Result<Target, String> {
        // Another call may have found the server's new place already.
        self.known
            .lock()
            .unwrap()
            .take_if(|known| known.url == gone.url);
        self.reach()
    }

    /// The server running for the project now, if one is: none is started for it. Read anew, and
    /// not behind a start in progress, which takes as long as the start does.
    pub fn running(&self) -> Result<Option<Target>, String> {
        self.live_run().map(|run| self.target(&run.url)).transpose()
    }

    fn target(&self, url: &str) -> Result<Target, String> {
        let token =
            fs::read_to_string(self.project.state_dir.join("mcp-token")).unwrap_or_default();
        let token = token.trim();
        if token.is_empty() {
            return Err(format!(
                "The Ultrapaint server for {} offers no MCP: it was started with --no-mcp, or is older than ultrapaint mcp.",
                self.project.dir.display()
            ));
        }
        Ok(Target {
            token: token.to_owned(),
            url: format!("{url}{MCP_PATH}"),
        })
    }

    /// The server running for this state directory: its run file is there, its process is alive,
    /// and the server on its port says it is that run. Anything else is a run file left behind.
    fn live_run(&self) -> Option<Run> {
        let file = fs::read_to_string(self.project.state_dir.join("run.json")).ok()?;
        let run: Run = serde_json::from_str(&file).ok()?;
        if !alive(run.pid) {
            return None;
        }
        let health = self
            .client
            .get(&format!("{}/api/health", run.url), HEALTH_TIMEOUT)?;
        let health: Health = serde_json::from_str(&health).ok()?;
        (health.token.as_ref() == Some(&run.token)).then_some(run)
    }

    /// Starts the project's server, and says its address once it answers. It stops when the pipe
    /// on its stdin closes, which is when this program goes, unless an editor is still connected
    /// to it (`--linger`), as when the desktop app attached to it meanwhile.
    fn start(&self) -> Result<String, String> {
        let dir = self.project.dir.display();
        let argv: Vec<String> = self
            .serve
            .argv
            .as_deref()
            .and_then(|argv| serde_json::from_str(argv).ok())
            .unwrap_or_default();
        let Some((program, first)) = argv.split_first() else {
            return Err(format!(
                "Ultrapaint isn't running for {dir}: open it in Ultrapaint, or run `ultrapaint` there."
            ));
        };
        log(&format!("starting Ultrapaint for {dir}"));
        let mut server = Command::new(program);
        server
            .args(first)
            .args([
                "--port",
                "0",
                "--ready-json",
                "--stop-with-stdin",
                "--linger",
            ])
            .current_dir(&self.project.dir)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // Its own group: a Ctrl-C meant for this program is not the server's.
            .process_group(0);
        if let Some(user_dir) = &self.serve.user_dir {
            server.arg("--user-dir").arg(user_dir);
        }
        let log_file = self.project.state_dir.join(SERVER_LOG);
        let (says, ready) = mpsc::channel();
        let stdin = fs::create_dir_all(&self.project.state_dir)
            .and_then(|()| File::create(&log_file))
            .and_then(|file| spawn(server.stderr(file), says))
            .map_err(|error| format!("Ultrapaint could not be started for {dir}: {error}"))?;
        match ready.recv_timeout(START_TIMEOUT) {
            Ok(url) => {
                // Open for as long as this program runs.
                std::mem::forget(stdin);
                Ok(url)
            }
            // Its stdin closes with this: should it start after all, it stops.
            Err(mpsc::RecvTimeoutError::Timeout) => {
                Err(format!("Ultrapaint took too long to start for {dir}."))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => Err(format!(
                "Ultrapaint did not start for {dir}.{}",
                last_lines(&log_file)
            )),
        }
    }
}

/// Starts a server, and says its address once it prints it. What it prints after that is read for
/// as long as it runs: a pipe nobody reads fills, and stops it.
fn spawn(server: &mut Command, says: mpsc::Sender<String>) -> std::io::Result<Option<ChildStdin>> {
    let mut child = server.spawn()?;
    let stdin = child.stdin.take();
    thread::spawn(move || {
        let mut says = Some(says);
        for line in child
            .stdout
            .take()
            .into_iter()
            .flat_map(|out| BufReader::new(out).split(b'\n'))
        {
            let Ok(line) = line else { break };
            if let Ok(ready) = serde_json::from_slice::<Ready>(&line)
                && let Some(says) = says.take()
            {
                // Nobody waits any more when it took too long.
                let _ = says.send(ready.url);
            }
        }
        drop(says);
        let _ = child.wait();
    });
    Ok(stdin)
}

/// Whether the process is there. One of another user's answers that it may not be signalled, which
/// still means it is there.
fn alive(pid: i32) -> bool {
    Pid::from_raw(pid).is_some_and(
        |pid| !matches!(test_kill_process(pid), Err(error) if error != rustix::io::Errno::PERM),
    )
}

/// The last lines a server that did not start wrote, to say why.
fn last_lines(log_file: &Path) -> String {
    let text = fs::read(log_file).unwrap_or_default();
    let text = String::from_utf8_lossy(&text);
    let lines: Vec<&str> = text.trim().lines().collect();
    let last = lines[lines.len().saturating_sub(5)..].join("\n");
    if last.is_empty() {
        last
    } else {
        format!(" Its log ({}) ends:\n{last}", log_file.display())
    }
}
