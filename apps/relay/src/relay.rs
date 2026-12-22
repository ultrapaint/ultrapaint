//! The relay behind `ultrapaint mcp` (ADR 0003): each message of the agent's goes to the `/mcp` of
//! its project's server, and the answers go back. It holds no tools of its own.
//!
//! `initialize` goes to the project's server when one runs. When none does, the relay answers it
//! itself, as that server would, and starts the server meanwhile: an agent's client gives a server
//! seconds to answer it, and a server takes longer to start. `server/discover`, the stateless
//! revision's first call, is answered the same way. Until the server answers, `tools/list` gives
//! the tools a server listed last, and the agent is told when the server's own differ.
//!
//! Over HTTP a message carries what stdio does not: the project's token, the revision a stateless
//! request names in its `_meta` (or the one `initialize` agreed), and the session the server gave
//! an older revision's `initialize`. Each project's server has a session of its own: it is told
//! `initialize` before the first call that needs one, as the agent first said it, and again when it
//! restarted and forgot it.

use std::collections::HashMap;
use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use std::thread;

use serde::Deserialize;
use serde_json::value::RawValue;
use serde_json::{Value, json};

use crate::facts::Facts;
use crate::http::{Answer, Client, Unanswered};
use crate::kept_tools::{KeptTools, KeptToolsFile};
use crate::log;
use crate::message::{INTERNAL_ERROR, Message, PARSE_ERROR, answer, error_answer, with_folder};
use crate::project::{Destination, Routed, Routing};
use crate::server::{Serve, Target, Way};

const INITIALIZE: &str = "initialize";
const INITIALIZED: &str = "notifications/initialized";
const TOOLS_LIST: &str = "tools/list";
const SESSION_HEADER: &str = "mcp-session-id";

/// The id of the relay's own `tools/list`, which it asks the server it started.
const RELAY_LIST_ID: &str = "ultrapaint-relay";

pub struct Relay {
    pub client: Arc<Client>,
    pub facts: Facts,
    pub kept_tools: KeptToolsFile,
    pub routing: Routing,
    pub serve: Arc<Serve>,
    pub state: State,
}

#[derive(Default)]
pub struct State {
    /// What `initialize` asked, to say it to each server that has not heard it.
    initialize: Mutex<Option<Arc<Message>>>,
    /// The projects the agent called, by their folders.
    reached: Mutex<HashMap<PathBuf, Arc<Reached>>>,
    /// Held while an answer is written: each is a line of its own.
    saying: Mutex<()>,
    /// The start the relay began on `initialize`, which the first call to that project waits for.
    starting: Mutex<Option<Arc<Start>>>,
}

/// A project the agent called: the way to its server, and the session it has there.
struct Reached {
    /// Held while the server is told `initialize`: two calls at once would make two sessions.
    opening: Mutex<()>,
    session: Mutex<Session>,
    way: Way,
}

impl Reached {
    fn session(&self) -> Session {
        self.session.lock().unwrap().clone()
    }
}

/// An older revision's session with a server.
#[derive(Clone, Default)]
struct Session {
    /// The server that took `initialize`; none until one did.
    at: Option<String>,
    id: Option<String>,
    /// What the server answered `initialize` with, kept beside its tools.
    instructions: Option<String>,
    /// The revision it agreed, for the calls after it.
    protocol_version: Option<String>,
}

/// A server being started: where it is once it answers, or why it did not start.
struct Start {
    done: Condvar,
    ended: Mutex<Option<Result<Target, String>>>,
    reached: Arc<Reached>,
}

impl Start {
    fn wait(&self) -> Result<Target, String> {
        let ended = self.ended.lock().unwrap();
        let ended = self
            .done
            .wait_while(ended, |ended| ended.is_none())
            .unwrap();
        ended.clone().expect("the start has ended")
    }

    fn end(&self, how: Result<Target, String>) {
        *self.ended.lock().unwrap() = Some(how);
        self.done.notify_all();
    }

    fn ended(&self) -> bool {
        self.ended.lock().unwrap().is_some()
    }
}

/// What a server's answer to `initialize` says.
#[derive(Deserialize)]
struct Agreed {
    result: AgreedResult,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgreedResult {
    instructions: Option<String>,
    protocol_version: String,
}

/// A server's response, and the session the message was sent in.
struct Response {
    answer: Answer,
    session_id: Option<String>,
}

impl Relay {
    /// Relays the lines the agent writes, until it writes no more and each is answered.
    pub fn run(&'static self, lines: impl Iterator<Item = String>) {
        thread::scope(|calls| {
            for line in lines {
                if let Some((message, to)) = self.take(&line) {
                    calls.spawn(move || self.handle(&message, to));
                }
            }
        });
    }

    /// Reads one line, in the order they came: what the relay answers alone is answered, and the
    /// rest is given back with where it goes.
    fn take(&self, line: &str) -> Option<(Arc<Message>, Routed)> {
        if line.trim().is_empty() {
            return None;
        }
        let Some(message) = Message::read(line) else {
            self.say(&error_answer(None, PARSE_ERROR, "Not a JSON-RPC message"));
            return None;
        };
        // The relay says it to each server after `initialize` (`initialize_at`).
        if message.is(INITIALIZED) {
            return None;
        }
        // The relay is the server the agent speaks to: it answers that it is there.
        if message.is("ping") && message.id.is_some() {
            self.say(&answer(message.id.as_ref(), &json!({})));
            return None;
        }
        let message = Arc::new(message);
        if message.is(INITIALIZE) {
            *self.state.initialize.lock().unwrap() = Some(message.clone());
            // The agent begins anew: so does its session with each server.
            for reached in self.state.reached.lock().unwrap().values() {
                *reached.session.lock().unwrap() = Session::default();
            }
        }
        let to = self.routing.route(&message);
        Some((message, to))
    }

    /// One message passed on, its answers passed back, failures said as answers.
    fn handle(&'static self, message: &Message, to: Routed) {
        match to.and_then(|to| self.reached(&to)) {
            Err(why) => {
                let kept = self.kept_tools.read();
                if let Some(line) = self.facts.without_project(message, &why, kept) {
                    self.say(&line);
                }
            }
            Ok(reached) => {
                let Err(why) = self.pass_on(&reached, message) else {
                    return;
                };
                if let Some(id) = &message.id {
                    self.say(&error_answer(Some(id), INTERNAL_ERROR, &why));
                } else {
                    // A notification has no answer to carry the failure.
                    log(&why);
                }
            }
        }
    }

    fn reached(&self, to: &Destination) -> Result<Arc<Reached>, String> {
        let project = to.project(&self.facts)?;
        let mut all = self.state.reached.lock().unwrap();
        let reached = all.entry(project.dir.clone()).or_insert_with(|| {
            Arc::new(Reached {
                opening: Mutex::default(),
                session: Mutex::default(),
                way: Way::new(project, self.client.clone(), self.serve.clone()),
            })
        });
        Ok(reached.clone())
    }

    /// One line for the agent.
    fn say(&self, line: &str) {
        let _saying = self.state.saying.lock().unwrap();
        let mut out = io::stdout();
        if writeln!(out, "{line}").and_then(|()| out.flush()).is_err() {
            // The agent is gone.
            std::process::exit(0);
        }
    }

    fn pass_on(&'static self, to: &Arc<Reached>, message: &Message) -> Result<(), String> {
        if message.is(INITIALIZE) {
            return self.initialize(to, message);
        }
        if message.is("server/discover") {
            let own = |kept: Option<&str>| self.facts.discover(message, kept);
            return self.pass_on_or_answer(to, message, own).map(|_| ());
        }
        if message.is(TOOLS_LIST) && self.list_kept(message) {
            return Ok(());
        }
        let mut target = self.first_target(to)?;
        let mut response = match self.send(to, &target, message) {
            // The port moved, or the server went: where it is now, and once more.
            Err(Unanswered::Refused) => {
                target = to.way.reach_again(&target)?;
                self.send(to, &target, message)
            }
            sent => sent,
        }
        .map_err(|why| unanswered(&target, why))?;
        if response.answer.status() == 404
            && let Some(forgotten) = &response.session_id
            && self.open_anew(to, &target, forgotten)?
        {
            response = self
                .post(to, &target, message)
                .map_err(|why| unanswered(&target, why))?;
        }
        self.answer(to, response.answer, message)
    }

    /// A message sent to a server, in a session opened first when it needs one. A session not
    /// opened is the message not taken.
    fn send(&self, to: &Reached, at: &Target, message: &Message) -> Result<Response, Unanswered> {
        self.ready(to, at, message)
            .map_err(|_| Unanswered::Refused)?;
        self.post(to, at, message)
    }

    /// Where a message's server is: for the project the relay began starting on `initialize`, that
    /// start's server, waited for, or why it did not start, said once (a call after it starts it
    /// anew); else the way's own answer.
    fn first_target(&self, to: &Arc<Reached>) -> Result<Target, String> {
        let starting = &self.state.starting;
        let start = starting.lock().unwrap().clone();
        let Some(start) = start.filter(|start| Arc::ptr_eq(&start.reached, to)) else {
            return to.way.reach();
        };
        let ended = start.wait();
        starting
            .lock()
            .unwrap()
            .take_if(|now| Arc::ptr_eq(now, &start));
        ended
    }

    /// `initialize`, passed on or answered here; a server that answered is told the agent's
    /// `notifications/initialized`, and one gone before it heard this is told `initialize` again
    /// by the next call, which waits until this one is through.
    fn initialize(&'static self, to: &Arc<Reached>, message: &Message) -> Result<(), String> {
        let _opening = to.opening.lock().unwrap();
        let own = |kept: Option<&str>| self.facts.initialize(message, kept);
        if let Some(target) = self.pass_on_or_answer(to, message, own)?
            && self.initialized(to, &target).is_ok()
        {
            to.session.lock().unwrap().at = Some(target.url);
        }
        Ok(())
    }

    /// `initialize` or `server/discover`, passed to the server running for the project, which
    /// answers it as it would the agent directly; with none running, or one that answers no more,
    /// answered here (`own`, given the kept instructions) and a server started. The server, when
    /// it is the one that took it.
    fn pass_on_or_answer(
        &'static self,
        to: &Arc<Reached>,
        message: &Message,
        own: impl Fn(Option<&str>) -> String,
    ) -> Result<Option<Target>, String> {
        if let Some(target) = to.way.running()?
            && let Ok(response) = self.post(to, &target, message)
        {
            let took = response.answer.ok();
            self.answer(to, response.answer, message)?;
            return Ok(took.then_some(target));
        }
        let start = Arc::new(Start {
            done: Condvar::new(),
            ended: Mutex::default(),
            reached: to.clone(),
        });
        // Set before the answer is said: the agent's next message comes after it.
        *self.state.starting.lock().unwrap() = Some(start.clone());
        thread::spawn(move || start.end(start.reached.way.reach()));
        let kept = self.kept_tools.read().and_then(|kept| kept.instructions);
        self.say(&own(kept.as_deref()));
        Ok(None)
    }

    /// `tools/list` while the server the relay started has not answered yet: the tools a server
    /// listed last, and later the agent told if the server's own differ. Nothing kept: the server
    /// is waited for, since an empty list would read as Ultrapaint having no tools.
    fn list_kept(&'static self, message: &Message) -> bool {
        let start = self.state.starting.lock().unwrap().clone();
        let Some(start) = start.filter(|start| !start.ended()) else {
            return false;
        };
        let Some(KeptTools { tools: given, .. }) = self.kept_tools.read() else {
            return false;
        };
        let mut tools = given.clone();
        with_folder(&mut tools);
        let listed = json!({ "tools": tools });
        let listed = self.facts.in_its_revision(message, listed);
        self.say(&answer(message.id.as_ref(), &listed));
        // Asked as the agent asked it, in its revision.
        let Some(asked) = message.with_id(RELAY_LIST_ID) else {
            return true;
        };
        thread::spawn(move || {
            // A list not compared is only a notification not sent: the agent's next `tools/list`
            // reaches the server, and a failed start is said on the first call.
            if self
                .listed_at(&start, &asked)
                .is_ok_and(|listed| listed.is_some_and(|own| own != given))
            {
                let changed =
                    json!({ "jsonrpc": "2.0", "method": "notifications/tools/list_changed" });
                self.say(&changed.to_string());
            }
        });
        true
    }

    /// The tools the server the relay started lists, once it answers, kept.
    fn listed_at(&self, start: &Start, asked: &Message) -> Result<Option<Value>, String> {
        let target = start.wait()?;
        let response = self
            .send(&start.reached, &target, asked)
            .map_err(|why| unanswered(&target, why))?;
        let mut listed = None;
        for text in messages_in(response.answer) {
            if let Ok(mut said) = serde_json::from_str::<Value>(&text?) {
                self.keep(&start.reached, &said);
                listed = said
                    .pointer_mut("/result/tools")
                    .map(Value::take)
                    .or(listed);
            }
        }
        Ok(listed)
    }

    /// Keeps the tools in a server's answer to `tools/list`, with what it said at `initialize`.
    fn keep(&self, from: &Reached, said: &Value) {
        if let Some(tools) = said
            .pointer("/result/tools")
            .filter(|tools| tools.is_array())
        {
            self.kept_tools.keep(KeptTools {
                instructions: from.session().instructions,
                tools: tools.clone(),
            });
        }
    }

    /// An older revision's calls go in a session, which is the server's: a server the relay has
    /// not said `initialize` to is told it first. A stateless call needs none.
    fn ready(&self, to: &Reached, target: &Target, message: &Message) -> Result<(), String> {
        if message.named_version().is_some() {
            return Ok(());
        }
        let _opening = to.opening.lock().unwrap();
        if to.session().at.as_ref() != Some(&target.url) {
            self.open(to, target)?;
        }
        Ok(())
    }

    /// Whether a server that forgot a session has a new one, which another call may have opened.
    fn open_anew(&self, to: &Reached, target: &Target, forgotten: &str) -> Result<bool, String> {
        let _opening = to.opening.lock().unwrap();
        if to.session().id.as_deref() == Some(forgotten) {
            self.open(to, target)
        } else {
            Ok(true)
        }
    }

    /// Opens a session with a server: says `initialize` to it, as the agent first did. It forgot
    /// the one it had, or was not told yet, the relay having answered the agent itself or the call
    /// being the first to its project. Whether the server took it.
    fn open(&self, to: &Reached, target: &Target) -> Result<bool, String> {
        let Some(initialize) = self.state.initialize.lock().unwrap().clone() else {
            return Ok(false);
        };
        *to.session.lock().unwrap() = Session::default();
        let response = self
            .post(to, target, &initialize)
            .map_err(|why| unanswered(target, why))?;
        let took = response.answer.ok();
        for text in messages_in(response.answer) {
            agree(to, &text?);
        }
        self.initialized(to, target)?;
        if took {
            to.session.lock().unwrap().at = Some(target.url.clone());
        }
        Ok(took)
    }

    /// Tells a server its `initialize` was answered, as the agent told the relay.
    fn initialized(&self, to: &Reached, target: &Target) -> Result<(), String> {
        let said = json!({ "jsonrpc": "2.0", "method": INITIALIZED }).to_string();
        let said = Message::read(&said).expect("the relay's own message");
        self.post(to, target, &said)
            .map(|_| ())
            .map_err(|why| unanswered(target, why))
    }

    /// One POST of a message.
    fn post(
        &self,
        to: &Reached,
        target: &Target,
        message: &Message,
    ) -> Result<Response, Unanswered> {
        let known = to.session();
        let named = message.named_version();
        let session_id = known.id.filter(|_| named.is_none());
        let mut headers = vec![
            ("accept", "application/json, text/event-stream".to_owned()),
            ("content-type", "application/json".to_owned()),
            ("x-ultrapaint-token", target.token.clone()),
        ];
        if named.is_some() {
            // A stateless request says in its headers what its body says.
            headers.extend(message.routed_headers());
        }
        if let Some(version) = named.or(known.protocol_version) {
            headers.push(("mcp-protocol-version", version));
        }
        if let Some(id) = &session_id {
            headers.push((SESSION_HEADER, id.clone()));
        }
        let answer = self
            .client
            .post(&target.url, &headers, &message.without_folder())?;
        if message.is(INITIALIZE)
            && let Some(given) = answer.header(SESSION_HEADER)
        {
            to.session.lock().unwrap().id = Some(given.to_owned());
        }
        Ok(Response { answer, session_id })
    }

    /// The answers in a response, each said as one line.
    fn answer(&self, from: &Reached, response: Answer, message: &Message) -> Result<(), String> {
        if response.is_events() {
            for text in messages_in(response) {
                self.pass_back(from, &text?, message);
            }
            return Ok(());
        }
        let status = response.status();
        let ok = response.ok();
        let body = response.text().map_err(broke_off)?;
        let refused = |why: String| match message.id {
            Some(_) => Err(why),
            None => Ok(()),
        };
        if body.trim().is_empty() {
            return if ok {
                Ok(())
            } else {
                refused(format!("Ultrapaint answered {status}"))
            };
        }
        if let Ok(several) = serde_json::from_str::<Vec<&RawValue>>(&body) {
            for one in several {
                self.pass_back(from, one.get(), message);
            }
        } else if serde_json::from_str::<&RawValue>(&body).is_ok() {
            self.pass_back(from, &body, message);
        } else {
            let start: String = body.chars().take(200).collect();
            return refused(format!("Ultrapaint answered {status}: {start}"));
        }
        Ok(())
    }

    /// One answer of a server's, for the agent: as the server wrote it, but for a list of tools,
    /// where each is given the folder its agent works in among its arguments.
    fn pass_back(&self, from: &Reached, text: &str, message: &Message) {
        // The revision `initialize` agreed goes on every call after it.
        if message.is(INITIALIZE) {
            agree(from, text);
        }
        if message.is(TOOLS_LIST)
            && let Ok(mut listed) = serde_json::from_str::<Value>(text)
        {
            self.keep(from, &listed);
            if let Some(tools) = listed.pointer_mut("/result/tools") {
                with_folder(tools);
            }
            self.say(&listed.to_string());
            return;
        }
        // One line each: JSON has line breaks only between its values.
        self.say(&text.replace(['\r', '\n'], ""));
    }
}

/// A server's answer to `initialize`: the revision the calls after it name, and its words.
fn agree(with: &Reached, text: &str) {
    if let Ok(Agreed { result }) = serde_json::from_str(text) {
        let mut session = with.session.lock().unwrap();
        session.instructions = result.instructions;
        session.protocol_version = Some(result.protocol_version);
    }
}

/// Why a message has no answer, for the agent. One a server took is not sent again: a change could
/// be made twice.
fn unanswered(target: &Target, why: Unanswered) -> String {
    match why {
        Unanswered::Refused => format!("Nothing answers at {}", target.url),
        Unanswered::Lost => "Ultrapaint stopped before it answered. The call may have been carried out: look at what it was to change before you make it again.".to_owned(),
    }
}

/// The messages in a response: a JSON answer, or each event's.
fn messages_in(response: Answer) -> Box<dyn Iterator<Item = Result<String, String>>> {
    if response.is_events() {
        Box::new(response.events().map(|event| event.map_err(broke_off)))
    } else {
        Box::new(std::iter::once_with(|| response.text().map_err(broke_off)))
    }
}

fn broke_off(_: io::Error) -> String {
    "The server's answer broke off".to_owned()
}
