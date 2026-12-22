//! What the relay says of its own, as a server of its build says it (ADR 0003). The server's build
//! writes it into `relay.json` from the server's own modules (`apps/server/src/relay-facts.ts`), so
//! that nothing said is written twice.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Deserialize;
use serde_json::value::RawValue;
use serde_json::{Map, Value, json};

use crate::kept_tools::KeptTools;
use crate::message::{
    INVALID_PARAMS, METHOD_NOT_FOUND, Message, answer, error_answer, with_folder,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Facts {
    /// The names a project's configuration is found by, the one that wins first.
    pub config_files: Vec<String>,
    /// The person's folder's name, and the one of a project's state beside its configuration.
    pub state_dir: String,
    /// What the server answers to `server/discover`, without its instructions.
    discover: Map<String, Value>,
    /// What the server tells an agent that connects.
    instructions: String,
    /// What the server answers to `initialize` in each revision it agrees, the newest first,
    /// without its instructions.
    sessions: Vec<Map<String, Value>>,
    /// The design skill's answers, read when one is asked for.
    skill: Box<RawValue>,
    without_project: WithoutProject,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WithoutProject {
    capabilities: Map<String, Value>,
    /// What the stateless revision adds to each result.
    stateless: Map<String, Value>,
    server_info: Value,
    supported_versions: Value,
}

/// What a request about the design skill is answered with, by its method.
#[derive(Deserialize)]
#[serde(untagged)]
enum SkillAnswer {
    ByUri {
        #[serde(rename = "byUri")]
        by_uri: BTreeMap<String, Value>,
    },
    Whole {
        result: Value,
    },
}

impl Facts {
    pub fn read(file: &Path) -> Result<Self, String> {
        let text = std::fs::read_to_string(file).map_err(|error| error.to_string())?;
        serde_json::from_str(&text).map_err(|error| error.to_string())
    }

    /// The answer to `initialize` in a project's folder, as that project's server gives it: the
    /// revision it would agree, what it can do, and its instructions, the kept ones when a server
    /// left them.
    pub fn initialize(&self, message: &Message, kept: Option<&str>) -> String {
        let offered = message.text_param("protocolVersion");
        let agreed = |session: &&Map<String, Value>| {
            offered.is_some() && session["protocolVersion"].as_str() == offered.as_deref()
        };
        let session = self.sessions.iter().find(agreed);
        let session = session.or(self.sessions.first()).cloned();
        self.instructed(message, session.unwrap_or_default(), kept)
    }

    /// The answer to `server/discover` in a project's folder, as that project's server gives it.
    pub fn discover(&self, message: &Message, kept: Option<&str>) -> String {
        self.instructed(message, self.discover.clone(), kept)
    }

    /// An answer with the instructions in it.
    fn instructed(
        &self,
        message: &Message,
        mut result: Map<String, Value>,
        kept: Option<&str>,
    ) -> String {
        let instructions = kept.unwrap_or(&self.instructions);
        result.insert("instructions".into(), instructions.into());
        answer(message.id.as_ref(), &result.into())
    }

    /// The answer to a message with no project to send it to (a folder with none, and no link
    /// naming one yet): the command connects all the same, and says why, since an agent registered
    /// once starts it in every folder. It offers the tools a project's server last listed, so that
    /// a link pasted in the chat (which names its project) can be used from here too, and the
    /// design skill, which is whole without a project. A notification has no answer.
    pub fn without_project(
        &self,
        message: &Message,
        why: &str,
        kept: Option<KeptTools>,
    ) -> Option<String> {
        let id = message.id.as_ref()?;
        let own = &self.without_project;
        let capabilities = || {
            let mut capabilities = own.capabilities.clone();
            if kept.is_some() {
                capabilities.insert("tools".into(), json!({}));
            }
            capabilities
        };
        let method = message.method.as_deref().unwrap_or_default();
        let result = match method {
            "initialize" => {
                // The one it offers: what is said here is the same in each.
                let version = message.text_param("protocolVersion").map(Value::from);
                let newest = || self.sessions.first()?.get("protocolVersion").cloned();
                let result = json!({
                    "capabilities": capabilities(),
                    "instructions": why,
                    "protocolVersion": version.or_else(newest),
                    "serverInfo": own.server_info,
                });
                return Some(answer(Some(id), &result));
            }
            "server/discover" => json!({
                "capabilities": capabilities(),
                "instructions": why,
                "supportedVersions": own.supported_versions,
            }),
            "tools/list" => {
                let mut tools = kept.map_or_else(|| json!([]), |kept| kept.tools);
                with_folder(&mut tools);
                json!({ "tools": tools })
            }
            "prompts/list" => json!({ "prompts": [] }),
            _ => {
                let uri = message.text_param("uri");
                match self.skill_answer(method, uri.as_deref()) {
                    Some(result) => result,
                    // A skill other than the design skill is unknown with or without a project.
                    None if method == "skills/get" => {
                        let missing =
                            format!("Skill '{}' not found", uri.as_deref().unwrap_or_default());
                        return Some(error_answer(Some(id), INVALID_PARAMS, &missing));
                    }
                    None => return Some(error_answer(Some(id), METHOD_NOT_FOUND, why)),
                }
            }
        };
        Some(answer(Some(id), &self.in_its_revision(message, result)))
    }

    /// A result as the request's revision gives it: the stateless one says who answers, and that
    /// the result is whole and kept by nobody but the client.
    pub fn in_its_revision(&self, message: &Message, result: Value) -> Value {
        match result {
            Value::Object(result) if message.named_version().is_some() => {
                let mut stateless = self.without_project.stateless.clone();
                stateless.extend(result);
                stateless.into()
            }
            result => result,
        }
    }

    fn skill_answer(&self, method: &str, uri: Option<&str>) -> Option<Value> {
        let mut answers: BTreeMap<String, SkillAnswer> =
            serde_json::from_str(self.skill.get()).ok()?;
        match answers.remove(method)? {
            SkillAnswer::Whole { result } => Some(result),
            SkillAnswer::ByUri { mut by_uri } => by_uri.remove(uri?),
        }
    }
}
