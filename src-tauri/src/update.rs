//! The check for a newer release. It is the one request the app makes to
//! another machine, and only when the person asked: by pressing Check now, or
//! by switching the daily check on. It is made here and not in the page, whose
//! window refuses requests to other machines (the CSP in tauri.conf.json).

use std::time::Duration;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

/// GitHub's newest release of this app that is neither a draft nor a prerelease.
const LATEST: &str = "https://api.github.com/repos/Lammy23/type_card/releases/latest";

/// The tag a release is filed under, from GitHub's answer.
fn tag_of(answer: &str) -> Option<String> {
  let answer: serde_json::Value = serde_json::from_str(answer).ok()?;
  Some(answer.get("tag_name")?.as_str()?.to_owned())
}

/// The tag of the newest release. Nothing is sent but the request itself.
#[tauri::command(async)]
pub fn update_latest() -> Result<String, String> {
  // The system's own TLS and its own list of certificates, so no list of them ships with the app.
  let agent: ureq::Agent = ureq::Agent::config_builder()
    .tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build())
    .timeout_global(Some(Duration::from_secs(15)))
    .build()
    .into();
  let mut response = agent
    .get(LATEST)
    .header("User-Agent", "type-card")
    .header("Accept", "application/vnd.github+json")
    .call()
    .map_err(|error| match error {
      ureq::Error::StatusCode(404) => "There is no public release to see yet.".to_owned(),
      ureq::Error::StatusCode(403 | 429) => "GitHub is taking no more requests from here for now. Try again in an hour.".to_owned(),
      ureq::Error::StatusCode(code) => format!("GitHub answered with error {code}. Try again later."),
      _ => "GitHub could not be reached. Check the connection and try again.".to_owned(),
    })?;
  let answer = response.body_mut().read_to_string().map_err(|_| "GitHub's answer was cut off. Try again.".to_owned())?;
  tag_of(&answer).ok_or_else(|| "GitHub's answer named no release. Try again later.".to_owned())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn reads_the_tag_from_the_answer() {
    assert_eq!(tag_of(r#"{"tag_name":"v0.1.2","name":"x"}"#).as_deref(), Some("v0.1.2"));
  }

  #[test]
  fn finds_no_tag_in_anything_else() {
    assert_eq!(tag_of(r#"{"message":"Not Found"}"#), None);
    assert_eq!(tag_of(r#"{"tag_name":7}"#), None);
    assert_eq!(tag_of("<html>"), None);
  }
}
