//! The tools a server listed last, kept in the person's folder with what it said at `initialize`
//! (ADR 0003): what `tools/list` gives before a project's server answers, or with no project.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Deserialize, PartialEq, Serialize)]
pub struct KeptTools {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub instructions: Option<String>,
    /// An array.
    pub tools: Value,
}

pub struct KeptToolsFile {
    file: PathBuf,
    /// Held while the file is written.
    writing: Mutex<()>,
}

impl KeptToolsFile {
    pub fn new(file: PathBuf) -> Self {
        Self {
            file,
            writing: Mutex::default(),
        }
    }

    pub fn read(&self) -> Option<KeptTools> {
        let text = fs::read_to_string(&self.file).ok()?;
        serde_json::from_str(&text)
            .ok()
            .filter(|kept: &KeptTools| kept.tools.is_array())
    }

    /// Keeps a server's list. A server the relay did not say `initialize` to (a stateless agent's)
    /// said no instructions: the kept ones stay.
    pub fn keep(&self, mut listed: KeptTools) {
        let _writing = self.writing.lock().unwrap();
        let kept = self.read();
        if listed.instructions.is_none() {
            listed.instructions = kept.as_ref().and_then(|kept| kept.instructions.clone());
        }
        if kept.as_ref() != Some(&listed) {
            // A list not kept is only a list the next folder without a project goes without.
            let _ = self.write(&listed);
        }
    }

    fn write(&self, kept: &KeptTools) -> std::io::Result<()> {
        if let Some(folder) = self.file.parent() {
            fs::create_dir_all(folder)?;
        }
        // Several relays keep the same list, and a server at its start: none reads half of one.
        let whole = self
            .file
            .with_extension(format!("{}.tmp", std::process::id()));
        fs::write(&whole, format!("{}\n", serde_json::to_string(kept)?))?;
        fs::rename(whole, &self.file)
    }
}
