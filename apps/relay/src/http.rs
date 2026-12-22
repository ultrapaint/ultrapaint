//! HTTP to a project's server on this machine.

use std::io::{self, BufRead, BufReader, Read};
use std::time::Duration;

use ureq::Agent;
use ureq::http::{HeaderMap, Response};

pub struct Client(Agent);

/// Why a message posted has no answer.
#[derive(Clone, Copy)]
pub enum Unanswered {
    /// Nothing took it: nothing listens there.
    Refused,
    /// The connection went before the answer came: what listened may have taken it.
    Lost,
}

/// An answer whose status and headers came: its body is read as it comes.
pub struct Answer(Response<ureq::Body>);

impl Client {
    pub fn new() -> Self {
        Self(
            Agent::config_builder()
                .http_status_as_error(false)
                // A connection kept for later is one the server closes in the meantime.
                .max_idle_connections(0)
                // A project's server is on this machine: no proxy leads to it.
                .proxy(None)
                .build()
                .new_agent(),
        )
    }

    /// Posts a message, for as long as the server takes to answer it: a tool may wait for the
    /// person.
    pub fn post(
        &self,
        url: &str,
        headers: &[(&str, String)],
        body: &str,
    ) -> Result<Answer, Unanswered> {
        let mut request = self.0.post(url);
        for (name, value) in headers {
            request = request.header(*name, value);
        }
        request.send(body).map(Answer).map_err(|error| match error {
            ureq::Error::Io(error) if error.kind() == io::ErrorKind::ConnectionRefused => {
                Unanswered::Refused
            }
            _ => Unanswered::Lost,
        })
    }

    /// What an address answers, when it does within `timeout`.
    pub fn get(&self, url: &str, timeout: Duration) -> Option<String> {
        let request = self.0.get(url).config().timeout_global(Some(timeout));
        let answer = Answer(request.build().call().ok()?);
        answer.ok().then(|| answer.text().ok()).flatten()
    }
}

impl Answer {
    pub fn header(&self, name: &str) -> Option<&str> {
        let headers: &HeaderMap = self.0.headers();
        headers.get(name)?.to_str().ok()
    }

    pub fn status(&self) -> u16 {
        self.0.status().as_u16()
    }

    pub fn ok(&self) -> bool {
        self.0.status().is_success()
    }

    /// Whether the body is an event stream, each event a message.
    pub fn is_events(&self) -> bool {
        self.header("content-type")
            .is_some_and(|kind| kind.contains("text/event-stream"))
    }

    pub fn text(self) -> io::Result<String> {
        let mut bytes = Vec::new();
        self.0.into_body().into_reader().read_to_end(&mut bytes)?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    /// The messages of an event stream, each as it comes.
    pub fn events(self) -> impl Iterator<Item = io::Result<String>> {
        events_in(BufReader::new(self.0.into_body().into_reader()))
    }
}

/// The messages an event stream carries: each event's `data` lines, joined. An event ends at a
/// blank line, the last one at the stream's end too.
fn events_in(mut stream: impl BufRead) -> impl Iterator<Item = io::Result<String>> {
    let mut ended = false;
    std::iter::from_fn(move || {
        let mut data: Option<String> = None;
        while !ended {
            let mut line = Vec::new();
            match stream.read_until(b'\n', &mut line) {
                Ok(0) => ended = true,
                Ok(_) => {}
                Err(error) => {
                    ended = true;
                    return Some(Err(error));
                }
            }
            let line = String::from_utf8_lossy(&line);
            let line = line.trim_end_matches(['\r', '\n']);
            if let Some(more) = line.strip_prefix("data:") {
                let more = more.trim_start();
                match &mut data {
                    Some(data) => {
                        data.push('\n');
                        data.push_str(more);
                    }
                    None => data = Some(more.to_owned()),
                }
            } else if line.is_empty() && data.is_some() {
                break;
            }
        }
        data.map(Ok)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn events(stream: &str) -> Vec<String> {
        events_in(stream.as_bytes())
            .collect::<io::Result<_>>()
            .expect("the stream reads")
    }

    #[test]
    fn an_event_ends_at_a_blank_line_or_with_the_stream() {
        assert_eq!(
            events("event: message\ndata: {\"a\":1}\n\n\nid: 2\r\ndata:{\"b\":2}\r\n\r\ndata: 3"),
            [r#"{"a":1}"#, r#"{"b":2}"#, "3"]
        );
        assert_eq!(events(": only a comment\n\n"), [""; 0]);
    }

    #[test]
    fn an_events_data_may_run_over_several_lines() {
        assert_eq!(events("data: {\ndata: \"a\": 1 }\n\n"), ["{\n\"a\": 1 }"]);
    }

    #[test]
    fn a_stream_that_breaks_off_says_so() {
        struct Broken;
        impl Read for Broken {
            fn read(&mut self, _: &mut [u8]) -> io::Result<usize> {
                Err(io::ErrorKind::ConnectionReset.into())
            }
        }
        let mut events = events_in(BufReader::new("data: 1\n\n".as_bytes().chain(Broken)));
        assert_eq!(events.next().and_then(Result::ok).as_deref(), Some("1"));
        assert!(events.next().is_some_and(|event| event.is_err()));
        assert!(events.next().is_none());
    }
}
