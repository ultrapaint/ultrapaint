//! Which project a message is for, and where its state and the person's folder are (ADR 0003,
//! ADR 0004). A server resolves the same in `apps/server/src/storage-resolve.ts`.

use std::collections::HashMap;
use std::env;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use serde::Deserialize;

use crate::facts::Facts;
use crate::message::{FOLDER_ARG, Message};

/// A project: the folder its configuration is in, and its state directory beside it.
#[derive(Clone)]
pub struct Project {
    pub dir: PathBuf,
    pub state_dir: PathBuf,
}

/// A path as it is from `folder`, without `.` and `..`.
pub fn resolve(folder: &Path, path: impl AsRef<Path>) -> PathBuf {
    let mut whole = PathBuf::new();
    for part in folder.join(path).components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                whole.pop();
            }
            part => whole.push(part),
        }
    }
    whole
}

/// The project whose configuration is found from a folder upwards, the nearest one.
pub fn project_at(folder: &Path, facts: &Facts) -> Option<Project> {
    folder
        .ancestors()
        .find(|dir| {
            facts
                .config_files
                .iter()
                .any(|name| dir.join(name).exists())
        })
        .map(|dir| Project {
            dir: dir.to_owned(),
            state_dir: dir.join(&facts.state_dir),
        })
}

/// Where the desktop app records the folder a moved person's folder is in (ADR 0004,
/// `packages/contracts/src/user-folder.ts`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UserFolderLocation {
    user_dir_in: PathBuf,
    version: u32,
}

/// The value of a variable, when it has one.
fn variable(name: &str) -> Option<PathBuf> {
    env::var_os(name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

/// The person's folder: in `--user-dir` as given, else where the desktop app moved it, else in
/// their home folder.
pub fn user_dir(given: Option<&Path>, cwd: &Path, facts: &Facts) -> PathBuf {
    let home = variable("HOME").or_else(env::home_dir).unwrap_or_default();
    let within = given
        .map(Path::to_owned)
        .or_else(|| moved_to(&home))
        .unwrap_or(home);
    resolve(cwd, within).join(&facts.state_dir)
}

fn moved_to(home: &Path) -> Option<PathBuf> {
    let config_folder = if cfg!(target_os = "macos") {
        home.join("Library/Application Support")
    } else {
        variable("XDG_CONFIG_HOME").unwrap_or_else(|| home.join(".config"))
    };
    let file = config_folder.join("Ultrapaint/user-folder.json");
    let location: UserFolderLocation =
        serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
    (location.version == 1 && !location.user_dir_in.as_os_str().is_empty())
        .then_some(location.user_dir_in)
}

/// Which project a message is for (ADR 0003): the one a link among its arguments names, else the
/// one a link from the same folder named last, else the one found from the folder its agent works
/// in upwards. The folder is the one the call names (`cwd`), or the one the command was started
/// in. A link is remembered for its folder alone: two agents sharing the command through a hub, in
/// two folders, do not turn each other's calls.
pub struct Routing {
    linked: Mutex<HashMap<PathBuf, PathBuf>>,
    /// The folder the command was started in: an agent's, or a hub's.
    started: PathBuf,
}

/// Where a message goes, or why there is no project for it.
pub type Routed = Result<Destination, String>;

pub enum Destination {
    /// The project of a link: its own folder, where its configuration should be.
    Linked(PathBuf),
    /// A folder to look for a project from, upwards.
    From(PathBuf),
}

impl Routing {
    pub fn new(started: PathBuf) -> Self {
        Self {
            linked: Mutex::default(),
            started,
        }
    }

    /// Asked of each message in the order they came, since a link turns the calls after it.
    pub fn route(&self, message: &Message) -> Routed {
        let named = message.folder().map(PathBuf::from);
        if let Some(folder) = named.as_ref().filter(|folder| folder.is_relative()) {
            return Err(format!(
                "{FOLDER_ARG} is \"{}\": give the absolute path of your working directory.",
                folder.display()
            ));
        }
        let from = named.unwrap_or_else(|| self.started.clone());
        let mut linked = self.linked.lock().unwrap();
        if let Some(project) = message.linked_project() {
            linked.insert(from.clone(), resolve(&self.started, project));
        }
        Ok(match linked.get(&from) {
            Some(project) => Destination::Linked(project.clone()),
            None => Destination::From(from),
        })
    }
}

impl Destination {
    pub fn project(&self, facts: &Facts) -> Result<Project, String> {
        match self {
            Self::Linked(dir) => project_at(dir, facts).ok_or_else(|| {
                format!(
                    "No Ultrapaint configuration in {}: in Ultrapaint, Settings › Sources › Save to file… writes it there.",
                    dir.display()
                )
            }),
            Self::From(folder) => project_at(&resolve(folder, ""), facts).ok_or_else(|| {
                format!(
                    "No Ultrapaint project in {}: no {} there or above. Give each tool your working directory as {FOLDER_ARG}, a project's folder or one inside it, or paste the link of an Ultrapaint page or node (Copy link in the editor) to work on its project.",
                    folder.display(),
                    facts.config_files.first().map_or("configuration", String::as_str),
                )
            }),
        }
    }
}
