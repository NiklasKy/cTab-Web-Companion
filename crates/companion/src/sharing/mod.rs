//! Optional, mission-scoped HTTPS viewer. Only the loopback router mounts manage().
mod network;
mod server;
#[cfg(test)]
mod tests;

use super::{AppState, constant_time_equal, random_hex, record_diagnostic};
use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use ctab_web_protocol::{Envelope, TacticalCapabilities, TacticalMessage};
use qrcode::{Color, QrCode};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::net::Ipv4Addr;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio_util::sync::CancellationToken;

const MAX_DEVICES: usize = 8;
const MAX_ATTEMPTS: u8 = 8;
const COOKIE: &str = "__Host-cTabViewer";

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Adapter {
    name: String,
    ip: Ipv4Addr,
    private: bool,
    #[serde(skip)]
    id: String,
    #[serde(skip)]
    mask: Ipv4Addr,
}

#[derive(Default)]
pub(super) struct Sharing {
    active: Mutex<Option<Arc<Host>>>,
    pub(super) shutdown: CancellationToken,
}

impl std::fmt::Debug for Sharing {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Sharing").finish_non_exhaustive()
    }
}

impl Sharing {
    pub(super) fn stop(&self) {
        if let Some(host) = self.active.lock().unwrap_or_else(|e| e.into_inner()).take() {
            host.stop.cancel();
        }
    }
}

struct Host {
    mission: String,
    adapter: Adapter,
    origin: String,
    fingerprint: String,
    certificate: Vec<u8>,
    access: Mutex<Access>,
    stop: CancellationToken,
}

#[derive(Default)]
struct Access {
    invite: Option<Invitation>,
    devices: Vec<Device>,
}

struct Invitation {
    ticket: String,
    code: String,
    link: String,
    qr: Vec<String>,
    failures: u8,
}

struct Device {
    id: String,
    name: &'static str,
    ip: Ipv4Addr,
    secret: String,
    revoke: CancellationToken,
    streams: Arc<tokio::sync::Semaphore>,
}

type Failure = (StatusCode, &'static str);
const INTERNAL: Failure = (
    StatusCode::INTERNAL_SERVER_ERROR,
    "Could not start secure sharing.",
);
const OFF: Failure = (
    StatusCode::CONFLICT,
    "Sharing is off. Reopen network sharing.",
);

fn secret(bytes: usize) -> Result<String, Failure> {
    random_hex(bytes).map_err(|_| INTERNAL)
}

impl Invitation {
    fn new(origin: &str) -> Result<Self, Failure> {
        let ticket = secret(32)?;
        let link = format!("{origin}/#pair={ticket}");
        let matrix = QrCode::new(link.as_bytes()).map_err(|_| INTERNAL)?;
        let qr = matrix
            .to_colors()
            .chunks(matrix.width())
            .map(|row| {
                row.iter()
                    .map(|pixel| if *pixel == Color::Dark { '1' } else { '0' })
                    .collect()
            })
            .collect();
        Ok(Self {
            ticket,
            code: secret(6)?,
            link,
            qr,
            failures: 0,
        })
    }
}

impl Access {
    fn redeem(
        &mut self,
        input: &str,
        peer: Ipv4Addr,
        name: &'static str,
        stop: &CancellationToken,
        origin: &str,
    ) -> Result<String, Failure> {
        let rejected = (
            StatusCode::FORBIDDEN,
            "Pairing unavailable. Check the current code on the game PC.",
        );
        if self.devices.len() >= MAX_DEVICES || stop.is_cancelled() {
            return Err(rejected);
        }
        let invite = self.invite.as_mut().ok_or(rejected)?;
        if !constant_time_equal(&invite.ticket, input) && !constant_time_equal(&invite.code, input)
        {
            invite.failures += 1;
            if invite.failures >= MAX_ATTEMPTS {
                // Only an explicit action on the game PC can resume pairing.
                self.invite = None;
            }
            return Err(rejected);
        }
        // Replace both credentials under the same lock as device admission.
        let next = Invitation::new(origin)?;
        let key = secret(32)?;
        self.devices.push(Device {
            id: secret(12)?,
            name,
            ip: peer,
            secret: key.clone(),
            revoke: stop.child_token(),
            streams: Arc::new(tokio::sync::Semaphore::new(4)),
        });
        self.invite = Some(next);
        Ok(key)
    }

    fn revoke(&mut self, id: Option<&str>) {
        self.devices.retain(|d| {
            if id.is_none_or(|id| id == d.id) {
                d.revoke.cancel();
                false
            } else {
                true
            }
        });
        if id.is_none() {
            self.invite = None;
        }
    }
}

fn capabilities(env: &Envelope) -> Option<TacticalCapabilities> {
    match &env.message {
        TacticalMessage::SessionSnapshot(s) => Some(s.capabilities),
        _ => None,
    }
}

pub(super) fn lost_access(current: Option<&Envelope>, next: &Envelope) -> bool {
    let before = current.and_then(capabilities).unwrap_or_default();
    let after = capabilities(next).unwrap_or_default();
    !after.map || (before.bft && !after.bft) || (before.own_position && !after.own_position)
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub(super) enum Command {
    Discover {},
    Status {},
    Enable { ip: Ipv4Addr },
    Disable {},
    Invite {},
    Disconnect { id: String },
    DisconnectAll {},
}

pub(super) async fn manage(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(command): Json<Command>,
) -> Result<Response, Failure> {
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let bearer = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or_default();
    if origin != Some(state.expected_origin.as_str())
        || !constant_time_equal(bearer, &state.browser_token)
    {
        return Err((StatusCode::FORBIDDEN, "Reopen cWEB from Arma."));
    }
    let adapters = if matches!(command, Command::Discover {} | Command::Enable { .. }) {
        Some(network::adapters().await)
    } else {
        None
    };
    // Lock in the same order as snapshot replacement. Enabling cannot race a
    // mission transition or leave a listener behind after equipment loss.
    let snapshot = state.current_snapshot.read().await;
    let ready = snapshot
        .as_ref()
        .and_then(capabilities)
        .is_some_and(|c| c.map);
    let mut slot = state.sharing.active.lock().map_err(|_| INTERNAL)?;
    if slot.as_ref().is_some_and(|h| h.stop.is_cancelled()) {
        *slot = None;
    }
    match command {
        Command::Enable { ip } => {
            if !ready || slot.is_some() || state.sharing.shutdown.is_cancelled() {
                return Err((
                    StatusCode::CONFLICT,
                    "Check the mission and current sharing status.",
                ));
            }
            let adapter = adapters
                .as_ref()
                .and_then(|a| a.iter().find(|a| a.private && a.ip == ip))
                .ok_or((
                    StatusCode::BAD_REQUEST,
                    "Select an adapter on a private Windows network.",
                ))?;
            let mission = snapshot.as_ref().ok_or(OFF)?.session_id.clone();
            *slot = Some(server::start(state.clone(), adapter.clone(), mission)?);
            record_diagnostic(&state, "sharing_started");
        }
        Command::Disable {} => {
            if let Some(host) = slot.take() {
                host.stop.cancel();
            }
            record_diagnostic(&state, "sharing_stopped");
        }
        Command::Discover {} | Command::Status {} => {}
        _ => {
            let host = slot.as_ref().ok_or(OFF)?;
            let mut access = host.access.lock().map_err(|_| INTERNAL)?;
            match command {
                Command::Invite {} if access.devices.len() < MAX_DEVICES => {
                    access.invite = Some(Invitation::new(&host.origin)?);
                }
                Command::Invite {} => {
                    return Err((StatusCode::CONFLICT, "Disconnect a device first."));
                }
                Command::Disconnect { id } => access.revoke(Some(&id)),
                Command::DisconnectAll {} => {
                    access.revoke(None);
                    access.invite = Some(Invitation::new(&host.origin)?);
                }
                _ => unreachable!(),
            }
        }
    }
    let active = slot.as_ref().map(|host| host.status()).transpose()?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({
            "ready":ready, "adapters":adapters, "active":active, "limit":MAX_DEVICES
        })),
    )
        .into_response())
}

impl Host {
    fn status(&self) -> Result<Value, Failure> {
        let access = self.access.lock().map_err(|_| INTERNAL)?;
        let devices: Vec<_> = access.devices.iter().map(|d| json!({
            "name": d.name, "id": d.id, "ip": d.ip, "online": d.streams.available_permits() < 4
        })).collect();
        let invite = access
            .invite
            .as_ref()
            .filter(|_| access.devices.len() < MAX_DEVICES)
            .map(|i| json!({"link": i.link, "code": i.code, "qr": i.qr}));
        Ok(json!({
            "ip": self.adapter.ip, "origin": self.origin, "fingerprint": self.fingerprint,
            "certificate": self.certificate, "devices": devices, "invite": invite
        }))
    }
}
