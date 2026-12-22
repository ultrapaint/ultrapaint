//! The project an editor link names (ADR 0003). `packages/shared/src/node-ref.ts` reads the whole
//! link; both are tested on the links in `packages/shared/src/editor-links.json`.

/// The folder of the project a text names, when the text is an editor link that names one: a link
/// to a page (`route`, or `page` for one without a URL) or to a node.
pub fn project_of_link(text: &str) -> Option<String> {
    let text = text.trim();
    let address = ["https://", "http://", "ultrapaint://"]
        .iter()
        .find_map(|scheme| text.strip_prefix(scheme))?;
    if text.contains(char::is_whitespace) {
        return None;
    }
    let (address, rest) = address.split_once('?')?;
    if address.is_empty() || address.contains('#') {
        return None;
    }
    let query = rest.split('#').next()?;
    let (mut names_page, mut node, mut project) = (false, None, None);
    for pair in query.split('&') {
        let mut parts = pair.split('=');
        let key = decoded(parts.next().unwrap_or_default())?;
        let value = decoded(parts.next().unwrap_or_default())?;
        match key.as_str() {
            "page" | "route" => names_page = true,
            "node" => node = Some(value),
            "project" => project = Some(value),
            _ => {}
        }
    }
    let names_node = node.is_some();
    if node.is_some_and(|id| !is_node_id(&id)) || !(names_node || names_page) {
        return None;
    }
    project.filter(|folder| !folder.is_empty())
}

fn is_node_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
}

/// A part of a query, decoded; none when an escape is malformed.
fn decoded(part: &str) -> Option<String> {
    let mut bytes = Vec::with_capacity(part.len());
    let mut rest = part.bytes();
    while let Some(byte) = rest.next() {
        bytes.push(match byte {
            b'+' => b' ',
            b'%' => {
                let mut digit = || char::from(rest.next()?).to_digit(16);
                u8::try_from(digit()? * 16 + digit()?).ok()?
            }
            other => other,
        });
    }
    String::from_utf8(bytes).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn a_link_names_its_project_as_the_editor_reads_it() {
        let links: Value = serde_json::from_str(include_str!(
            "../../../packages/shared/src/editor-links.json"
        ))
        .expect("the links");
        for (link, project) in links.as_object().expect("an object") {
            assert_eq!(project_of_link(link).as_deref(), project.as_str(), "{link}");
        }
    }
}
