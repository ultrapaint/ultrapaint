//! A message of the agent's, as the relay reads it: whom to answer, what is asked, and the folder
//! and the link among a call's arguments. What the relay does not read goes on as it was written.

use std::borrow::Cow;
use std::collections::BTreeMap;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde::Serialize;
use serde_json::value::{RawValue, to_raw_value};
use serde_json::{Value, json};

use crate::link::project_of_link;

/// Where a stateless request names its revision, which a session's requests leave out.
pub const PROTOCOL_META: &str = "io.modelcontextprotocol/protocolVersion";

/// The argument every tool takes through the relay: the folder the agent works in, which says
/// which project the call is for (ADR 0003). MCP has no other way for a server to learn it once
/// roots are gone, and a relay shared by several agents (a hub) is started in one folder for all
/// of them. The relay adds it to each tool it lists and takes it off each call it passes on: the
/// server's tools never see it, nor do the editor's own agents, which reach the server directly.
pub const FOLDER_ARG: &str = "cwd";

/// An object of JSON, each value as it was written.
type Object = BTreeMap<String, Box<RawValue>>;

fn object(raw: &RawValue) -> Option<Object> {
    serde_json::from_str(raw.get()).ok()
}

fn string(raw: &RawValue) -> Option<String> {
    serde_json::from_str(raw.get()).ok()
}

pub struct Message {
    pub text: String,
    /// Null when the message says so; none for a notification.
    pub id: Option<Value>,
    pub method: Option<String>,
    params: Option<Object>,
}

impl Message {
    /// The message in a line, or none when it is no JSON-RPC message.
    pub fn read(text: &str) -> Option<Self> {
        let fields: Object = serde_json::from_str(text).ok()?;
        let id = match fields.get("id") {
            Some(raw) => Some(serde_json::from_str(raw.get()).ok()?),
            None => None,
        };
        if id
            .as_ref()
            .is_some_and(|id: &Value| !(id.is_string() || id.is_number() || id.is_null()))
        {
            return None;
        }
        let method = match fields.get("method") {
            Some(raw) => Some(string(raw)?),
            None => None,
        };
        Some(Self {
            id,
            method,
            params: fields.get("params").and_then(|raw| object(raw)),
            text: text.to_owned(),
        })
    }

    pub fn is(&self, method: &str) -> bool {
        self.method.as_deref() == Some(method)
    }

    fn param(&self, name: &str) -> Option<&RawValue> {
        self.params.as_ref()?.get(name).map(Box::as_ref)
    }

    /// A parameter that is a string.
    pub fn text_param(&self, name: &str) -> Option<String> {
        self.param(name).and_then(string)
    }

    /// The revision a stateless request names in its `_meta`.
    pub fn named_version(&self) -> Option<String> {
        string(object(self.param("_meta")?)?.get(PROTOCOL_META)?)
    }

    fn arguments(&self) -> Option<Object> {
        object(self.param("arguments")?)
    }

    /// The folder a call says its agent works in, if it says one.
    pub fn folder(&self) -> Option<String> {
        string(self.arguments()?.get(FOLDER_ARG)?).filter(|folder| !folder.is_empty())
    }

    /// The project a call names by an editor link among its arguments (ADR 0003): the link's
    /// folder, which the relay reaches that project's server by.
    pub fn linked_project(&self) -> Option<String> {
        strings_in(self.param("arguments")?.get()).find_map(|text| project_of_link(&text))
    }

    /// The message as the server takes it: a call without the folder, which was the relay's.
    pub fn without_folder(&self) -> Cow<'_, str> {
        self.rewritten()
            .map_or(Cow::Borrowed(&self.text), Cow::Owned)
    }

    fn rewritten(&self) -> Option<String> {
        let mut arguments = self.arguments()?;
        arguments.remove(FOLDER_ARG)?;
        let mut params = self.params.clone()?;
        params.insert("arguments".into(), to_raw_value(&arguments).ok()?);
        self.with_field("params", &params)
    }

    /// The same request under another id.
    pub fn with_id(&self, id: &str) -> Option<Self> {
        Self::read(&self.with_field("id", id)?)
    }

    fn with_field(&self, name: &str, value: &(impl Serialize + ?Sized)) -> Option<String> {
        let mut fields: Object = serde_json::from_str(&self.text).ok()?;
        fields.insert(name.into(), to_raw_value(value).ok()?);
        serde_json::to_string(&fields).ok()
    }

    /// The headers a stateless request repeats from its body: its method, and the name or URI it
    /// is routed by.
    pub fn routed_headers(&self) -> Vec<(&'static str, String)> {
        let Some(method) = &self.method else {
            return Vec::new();
        };
        let routed_by = match method.as_str() {
            "prompts/get" | "tools/call" => Some("name"),
            "resources/read" => Some("uri"),
            _ => None,
        };
        let mut headers = vec![("mcp-method", method.clone())];
        if let Some(name) = routed_by.and_then(|key| self.text_param(key)) {
            headers.push(("mcp-name", header_value(name)));
        }
        headers
    }
}

/// A header's value as the stateless revision writes it: as it is, or base64 between sentinels.
fn header_value(value: String) -> String {
    if value
        .bytes()
        .all(|byte| matches!(byte, b'\t' | b' '..=b'~'))
    {
        value
    } else {
        format!("=?base64?{}?=", BASE64.encode(value))
    }
}

/// The strings in a text of JSON, however deep, read one at a time: a string JSON takes and Rust
/// does not (half of a surrogate pair) hides no other.
fn strings_in(json: &str) -> impl Iterator<Item = String> {
    let mut rest = json;
    std::iter::from_fn(move || {
        loop {
            let from = &rest[rest.find('"')?..];
            let end = end_of_string(from)?;
            rest = &from[end..];
            if let Ok(text) = serde_json::from_str(&from[..end]) {
                return Some(text);
            }
        }
    })
}

/// Where the string a text starts with ends, its closing quote included.
fn end_of_string(from: &str) -> Option<usize> {
    let mut escaped = false;
    for (at, byte) in from.bytes().enumerate().skip(1) {
        match byte {
            _ if escaped => escaped = false,
            b'\\' => escaped = true,
            b'"' => return Some(at + 1),
            _ => {}
        }
    }
    None
}

/// An answer to a request, one line of JSON-RPC.
pub fn answer(id: Option<&Value>, result: &Value) -> String {
    json!({ "id": id, "jsonrpc": "2.0", "result": result }).to_string()
}

pub const INTERNAL_ERROR: i32 = -32_603;
pub const INVALID_PARAMS: i32 = -32_602;
pub const METHOD_NOT_FOUND: i32 = -32_601;
pub const PARSE_ERROR: i32 = -32_700;

/// An error answer to a request, in JSON-RPC's words.
pub fn error_answer(id: Option<&Value>, code: i32, message: &str) -> String {
    json!({ "error": { "code": code, "message": message }, "id": id, "jsonrpc": "2.0" }).to_string()
}

/// The tools a server listed last, as the agent is given them before a server answers.
///
/// Without their output schemas: an agent refuses an answer its tool's schema does not describe,
/// and the server that answers may be a newer version than the one that listed them.
pub fn from_kept(mut tools: Value) -> Value {
    for tool in tools.as_array_mut().into_iter().flatten() {
        if let Some(tool) = tool.as_object_mut() {
            tool.remove("outputSchema");
        }
    }
    with_folder(&mut tools);
    tools
}

/// A server's list of tools, each one taking the folder too, as the agent is given it.
///
/// The argument has no description: every agent reads it on every tool, and the name says it. One
/// that gives a relative path is told to give it whole.
pub fn with_folder(tools: &mut Value) {
    for tool in tools.as_array_mut().into_iter().flatten() {
        let Some(schema) = tool.get_mut("inputSchema").and_then(Value::as_object_mut) else {
            continue;
        };
        let properties = schema.entry("properties").or_insert_with(|| json!({}));
        if !properties.is_object() {
            *properties = json!({});
        }
        properties[FOLDER_ARG] = json!({ "type": "string" });
        let required = schema.entry("required").or_insert_with(|| json!([]));
        if !required.is_array() {
            *required = json!([]);
        }
        if let Some(required) = required.as_array_mut()
            && !required.iter().any(|name| name == FOLDER_ARG)
        {
            required.push(json!(FOLDER_ARG));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(value: &Value) -> Message {
        Message::read(&value.to_string()).expect("a message")
    }

    #[test]
    fn what_is_no_message_is_not_read() {
        for text in ["", "nonsense", "[]", "1", r#"{"id":{}}"#, r#"{"method":1}"#] {
            assert!(Message::read(text).is_none(), "{text}");
        }
    }

    #[test]
    fn a_call_goes_on_without_its_folder_and_otherwise_as_it_was_written() {
        let call = Message::read(
            r#"{"id":1,"jsonrpc":"2.0","params":{"arguments":{"cwd":"/a","half":"\ud83d","n":1.0},"name":"focus"}}"#,
        )
        .expect("a message");
        assert_eq!(call.folder().as_deref(), Some("/a"));
        assert_eq!(
            call.without_folder(),
            r#"{"id":1,"jsonrpc":"2.0","params":{"arguments":{"half":"\ud83d","n":1.0},"name":"focus"}}"#
        );
    }

    #[test]
    fn a_link_is_found_however_deep_among_the_arguments() {
        let link = "http://127.0.0.1:1/?route=/a&project=/work/shop";
        let call = message(&json!({
            "params": { "arguments": { "operations": [{ "at": "\\\"", "node": { "href": link } }] } }
        }));
        assert_eq!(call.linked_project().as_deref(), Some("/work/shop"));
        let elsewhere = message(&json!({ "params": { "name": link } }));
        assert_eq!(elsewhere.linked_project(), None);
    }

    #[test]
    fn a_stateless_request_repeats_its_method_and_name_in_headers() {
        let call = message(&json!({ "method": "tools/call", "params": { "name": "focus" } }));
        assert_eq!(
            call.routed_headers(),
            [
                ("mcp-method", "tools/call".into()),
                ("mcp-name", "focus".into())
            ]
        );
        let read = message(&json!({ "method": "resources/read", "params": { "uri": "é" } }));
        assert_eq!(read.routed_headers()[1].1, "=?base64?w6k=?=");
    }

    #[test]
    fn every_tool_takes_the_folder_once() {
        let mut tools = json!([
            { "name": "a", "inputSchema": { "properties": { "x": {} }, "required": ["x"] } },
            { "name": "b", "inputSchema": { "type": "object" } },
            { "name": "c", "inputSchema": { "properties": {}, "required": ["cwd"] } },
            { "name": "d" }
        ]);
        with_folder(&mut tools);
        assert_eq!(
            tools,
            json!([
                { "name": "a", "inputSchema": { "properties": { "x": {}, "cwd": { "type": "string" } }, "required": ["x", "cwd"] } },
                { "name": "b", "inputSchema": { "type": "object", "properties": { "cwd": { "type": "string" } }, "required": ["cwd"] } },
                { "name": "c", "inputSchema": { "properties": { "cwd": { "type": "string" } }, "required": ["cwd"] } },
                { "name": "d" }
            ])
        );
    }
}
