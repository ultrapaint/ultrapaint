//! `ultrapaint mcp` (ADR 0003): the editor's MCP server for an agent outside the editor, over
//! stdio. An agent registers it once, directly or through a hub that shares one for all its
//! agents. Each call names the folder its agent works in, and the folder says which project, by
//! the configuration found from there upwards; a link among a call's arguments names another
//! project. Every message is passed to that project's server: the one running, or one started
//! without a window.
//!
//! It is a program of its own, in Rust, since every session of every agent keeps one: it takes
//! 2 MB and answers at once, where the server's runtime takes tens of MB and a moment to start.

mod facts;
mod http;
mod kept_tools;
mod link;
mod message;
mod project;
mod relay;
mod server;

use std::env;
use std::ffi::{OsStr, OsString};
use std::io::{self, BufRead, Write};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use rustix::fs::{OFlags, fcntl_getfl, fcntl_setfl};
use serde_json::json;

use crate::facts::Facts;
use crate::http::Client;
use crate::kept_tools::KeptToolsFile;
use crate::project::{Destination, Routing, resolve, user_dir};
use crate::relay::{Relay, State};
use crate::server::{Serve, Way};

/// How the server is told to start when none runs, from the `ultrapaint` command.
const SERVE_ENV: &str = "ULTRAPAINT_SERVE";
const USER_DIR_ENV: &str = "ULTRAPAINT_USER_DIR";

const USAGE: &str =
    "it takes --serve <the server's command, as a JSON array> and --user-dir <folder>, no more";

/// A line of the program's log: on stderr, since stdout is the agent's.
fn log(line: &str) {
    let _ = writeln!(io::stderr(), "[ultrapaint] {line}");
}

#[derive(Default)]
struct Arguments {
    command: Vec<OsString>,
    facts: Option<PathBuf>,
    serve: Option<OsString>,
    user_dir: Option<PathBuf>,
}

fn arguments(mut given: impl Iterator<Item = OsString>) -> Result<Arguments, String> {
    let mut read = Arguments::default();
    while let Some(argument) = given.next() {
        // Bytes, as a path may be anything.
        let whole = argument.as_bytes();
        if !whole.starts_with(b"--") {
            read.command.push(argument);
            continue;
        }
        let mut parts = whole.splitn(2, |byte| *byte == b'=');
        let flag = String::from_utf8_lossy(parts.next().unwrap_or_default());
        let value = parts.next().map(|value| OsStr::from_bytes(value).into());
        let value = value.or_else(|| given.next());
        let value = value.ok_or_else(|| format!("{flag} says nothing: {USAGE}"))?;
        match &*flag {
            "--facts" => read.facts = Some(value.into()),
            "--serve" => read.serve = Some(value),
            "--user-dir" => read.user_dir = Some(value.into()),
            _ => return Err(format!("{flag} is no flag of this command: {USAGE}")),
        }
    }
    Ok(read)
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            log(&why);
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), String> {
    let given = arguments(env::args_os().skip(1))?;
    let facts = given
        .facts
        .ok_or("the ultrapaint command runs this, with --facts <relay.json>")?;
    let facts = Facts::read(&facts)
        .map_err(|error| format!("{} does not read: {error}", facts.display()))?;
    let cwd = env::current_dir().map_err(|error| format!("no working folder: {error}"))?;
    let variable = |name| env::var_os(name).filter(|value| !value.is_empty());
    let serve = Arc::new(Serve {
        argv: given
            .serve
            .or_else(|| variable(SERVE_ENV))
            .map(|argv| argv.to_string_lossy().into_owned()),
        // From where the program was started, not from each project's folder.
        user_dir: given
            .user_dir
            .or_else(|| variable(USER_DIR_ENV).map(PathBuf::from))
            .map(|dir| resolve(&cwd, dir)),
    });
    let client = Arc::new(Client::new());
    blocking();
    let mut command = given.command.iter();
    match (
        command.next().and_then(|name| name.to_str()),
        command.next(),
        command.next(),
    ) {
        (Some("mcp"), None, None) => {
            let kept_tools =
                user_dir(serve.user_dir.as_deref(), &cwd, &facts).join("mcp-tools.json");
            // What the relay does in the background (a server started, a list compared) ends with
            // the program.
            let relay = Box::leak(Box::new(Relay {
                client,
                facts,
                kept_tools: KeptToolsFile::new(kept_tools),
                routing: Routing::new(cwd),
                serve,
                state: State::default(),
            }));
            relay.run(lines());
            Ok(())
        }
        (Some("locate"), Some(folder), None) => {
            locate(Path::new(folder), &cwd, &facts, client, serve);
            Ok(())
        }
        _ => Err(USAGE.to_owned()),
    }
}

/// Says where the server of a folder's project is, one started when none runs, or why there is
/// none, in one line; and holds it until stdin ends: `ultrapaint check` asks for it, so that it
/// measures the server an agent would reach.
fn locate(folder: &Path, cwd: &Path, facts: &Facts, client: Arc<Client>, serve: Arc<Serve>) {
    let found = Destination::From(resolve(cwd, folder))
        .project(facts)
        .and_then(|project| Way::new(project, client, serve).reach());
    let line = match found {
        Ok(target) => json!({ "token": target.token, "url": target.url }),
        Err(why) => json!({ "error": why }),
    };
    if writeln!(io::stdout(), "{line}").is_ok() {
        lines().for_each(drop);
    }
}

/// The lines on stdin, until it ends.
fn lines() -> impl Iterator<Item = String> {
    io::stdin()
        .lock()
        .split(b'\n')
        .map_while(Result::ok)
        .map(|line| String::from_utf8_lossy(&line).into_owned())
}

/// Makes stdin and stdout wait: an agent may give a pipe it made not to.
fn blocking() {
    for stream in [rustix::stdio::stdin(), rustix::stdio::stdout()] {
        if let Ok(flags) = fcntl_getfl(stream) {
            let _ = fcntl_setfl(stream, flags - OFlags::NONBLOCK);
        }
    }
}
