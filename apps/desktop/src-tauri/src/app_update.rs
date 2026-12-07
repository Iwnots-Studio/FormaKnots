//! Pure, UI-free logic for the in-app updater (ADR-007).
//!
//! Everything here depends on `std` and `serde` only, so it can be unit-tested without the Tauri
//! toolchain. The actual check/download/install calls live in `main.rs`.

use serde::Serialize;
use std::sync::Mutex;

/// Machine-readable error codes returned to the frontend. The frontend maps each to a bilingual text.
pub const ERR_BUSY: &str = "busy";
pub const ERR_NOT_CONFIGURED: &str = "not_configured";
pub const ERR_UNSUPPORTED_INSTALL: &str = "unsupported_install";
pub const ERR_NO_UPDATE: &str = "no_update";
pub const ERR_VERSION_MISMATCH: &str = "version_mismatch";
pub const ERR_NETWORK: &str = "network";
pub const ERR_SIGNATURE: &str = "signature";
pub const ERR_FAILED: &str = "failed";

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Idle,
    Checking,
    Downloading,
    Installing,
    Error,
}

#[derive(Serialize, Clone, Debug)]
pub struct Progress {
    pub phase: Phase,
    pub downloaded: u64,
    pub total: Option<u64>,
    pub error: Option<String>,
}

impl Default for Progress {
    fn default() -> Self {
        Progress { phase: Phase::Idle, downloaded: 0, total: None, error: None }
    }
}

/// Shared progress, polled by the frontend. A poisoned lock is recovered because the data is plain.
#[derive(Default)]
pub struct UpdateState(Mutex<Progress>);

impl UpdateState {
    pub fn snapshot(&self) -> Progress {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Claims the updater. Returns `false` when a check/download/install is already running.
    pub fn try_begin(&self) -> bool {
        let mut g = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if matches!(g.phase, Phase::Checking | Phase::Downloading | Phase::Installing) {
            return false;
        }
        *g = Progress { phase: Phase::Checking, ..Progress::default() };
        true
    }

    pub fn set_phase(&self, phase: Phase) {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).phase = phase;
    }

    pub fn add_chunk(&self, len: u64, total: Option<u64>) {
        let mut g = self.0.lock().unwrap_or_else(|e| e.into_inner());
        g.phase = Phase::Downloading;
        g.downloaded = g.downloaded.saturating_add(len);
        if total.is_some() {
            g.total = total;
        }
    }

    pub fn fail(&self, code: &str) {
        let mut g = self.0.lock().unwrap_or_else(|e| e.into_inner());
        g.phase = Phase::Error;
        g.error = Some(code.to_string());
    }
}

/// `v0.3.1` and `0.3.1` are the same version; anything else (pre-release suffixes, extra parts) never matches.
pub fn version_matches(expected: &str, actual: &str) -> bool {
    fn norm(s: &str) -> Option<(u64, u64, u64)> {
        let s = s.trim().strip_prefix('v').unwrap_or(s.trim());
        let mut it = s.split('.');
        let a = it.next()?.parse().ok()?;
        let b = it.next()?.parse().ok()?;
        let c = it.next()?.parse().ok()?;
        if it.next().is_some() {
            return None;
        }
        Some((a, b, c))
    }
    match (norm(expected), norm(actual)) {
        (Some(x), Some(y)) => x == y,
        _ => false,
    }
}

/// A minisign public key as written by `tauri signer generate` is a base64 blob. Empty or the
/// documented placeholder means "updater not configured", so the app must never attempt an install.
pub fn pubkey_configured(pubkey: &str) -> bool {
    let k = pubkey.trim();
    k.len() >= 40
        && !k.to_ascii_uppercase().contains("REPLACE")
        && k.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '/' | '=' | '\n' | '\r'))
}

/// Maps an updater error message to a stable code. Matching on text keeps this independent of the
/// plugin's error enum, which changes between minor versions.
pub fn classify_error(message: &str) -> &'static str {
    let m = message.to_ascii_lowercase();
    if m.contains("signature") || m.contains("minisign") || m.contains("public key") {
        ERR_SIGNATURE
    } else if m.contains("error sending request")
        || m.contains("network")
        || m.contains("dns")
        || m.contains("connect")
        || m.contains("timed out")
        || m.contains("timeout")
    {
        ERR_NETWORK
    } else {
        ERR_FAILED
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_matching_is_exact_and_strict() {
        assert!(version_matches("0.3.1", "0.3.1"));
        assert!(version_matches("v0.3.1", "0.3.1"));
        assert!(version_matches(" 0.3.1 ", "v0.3.1"));
        assert!(!version_matches("0.3.1", "0.3.2"));
        assert!(!version_matches("0.3.1", "0.3.1-beta.1"));
        assert!(!version_matches("0.3.1", "0.3.1.0"));
        assert!(!version_matches("0.3", "0.3.0"));
        assert!(!version_matches("", ""));
        assert!(!version_matches("a.b.c", "a.b.c"));
    }

    #[test]
    fn pubkey_gate_rejects_empty_and_placeholder() {
        assert!(!pubkey_configured(""));
        assert!(!pubkey_configured("   "));
        assert!(!pubkey_configured("REPLACE_WITH_PUBLIC_KEY"));
        assert!(!pubkey_configured("short"));
        let long_placeholder = "REPLACE_WITH_PUBLIC_KEY_REPLACE_WITH_PUBLIC_KEY_xx";
        assert!(!pubkey_configured(long_placeholder));
        let real = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEFBQUFBQUFBQUFBQUFBQUEK";
        assert!(pubkey_configured(real));
        assert!(!pubkey_configured(&format!("{real}<script>")));
    }

    #[test]
    fn error_classification() {
        assert_eq!(classify_error("Signature verification failed"), ERR_SIGNATURE);
        assert_eq!(classify_error("minisign: invalid"), ERR_SIGNATURE);
        assert_eq!(classify_error("error sending request for url"), ERR_NETWORK);
        assert_eq!(classify_error("operation timed out"), ERR_NETWORK);
        assert_eq!(classify_error("disk full"), ERR_FAILED);
    }

    #[test]
    fn state_machine_blocks_concurrent_runs_and_recovers_after_error() {
        let s = UpdateState::default();
        assert!(s.try_begin());
        assert!(!s.try_begin(), "second start while checking must be refused");
        s.add_chunk(10, Some(100));
        s.add_chunk(5, None);
        let p = s.snapshot();
        assert_eq!((p.phase, p.downloaded, p.total), (Phase::Downloading, 15, Some(100)));
        assert!(!s.try_begin());
        s.set_phase(Phase::Installing);
        assert!(!s.try_begin());
        s.fail(ERR_FAILED);
        assert_eq!(s.snapshot().phase, Phase::Error);
        assert_eq!(s.snapshot().error.as_deref(), Some(ERR_FAILED));
        assert!(s.try_begin(), "after an error the user may retry");
        let p = s.snapshot();
        assert_eq!((p.phase, p.downloaded, p.error), (Phase::Checking, 0, None));
    }

    #[test]
    fn downloaded_counter_saturates() {
        let s = UpdateState::default();
        s.add_chunk(u64::MAX, None);
        s.add_chunk(10, None);
        assert_eq!(s.snapshot().downloaded, u64::MAX);
    }
}
