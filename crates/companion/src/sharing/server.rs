use super::*;
use crate::{map_routes, security_headers, static_asset, stream_session};
use axum::body::Body;
use axum::extract::{
    DefaultBodyLimit, Extension, WebSocketUpgrade,
    ws::{CloseFrame, Message},
};
use axum::http::{HeaderValue, Request};
use axum::middleware::{self, Next};
use axum::routing::{get, post};
use hyper_util::rt::TokioIo;
use hyper_util::service::TowerToHyperService;
use sha2::{Digest, Sha256};
use std::net::SocketAddr;
use tokio::net::TcpListener;
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use tokio_rustls::{
    TlsAcceptor,
    rustls::{ServerConfig, pki_types::PrivatePkcs8KeyDer},
};

const PORT: u16 = if cfg!(test) { 0 } else { 8765 };

pub(super) fn start(
    state: Arc<AppState>,
    adapter: Adapter,
    mission: String,
) -> Result<Arc<Host>, Failure> {
    let std_listener = std::net::TcpListener::bind((adapter.ip, PORT)).map_err(|_| {
        (
            StatusCode::CONFLICT,
            "Cannot listen on this address. Check TCP port 8765.",
        )
    })?;
    std_listener.set_nonblocking(true).map_err(|_| INTERNAL)?;
    let listener = TcpListener::from_std(std_listener).map_err(|_| INTERNAL)?;
    let origin = format!("https://{}", listener.local_addr().map_err(|_| INTERNAL)?);

    // Per-share, memory-only leaf certificate. No reusable private key ships in the mod.
    let mut params =
        rcgen::CertificateParams::new(vec![adapter.ip.to_string()]).map_err(|_| INTERNAL)?;
    params.distinguished_name = rcgen::DistinguishedName::new();
    params
        .distinguished_name
        .push(rcgen::DnType::CommonName, "cTab Web Companion");
    params.not_before = time::OffsetDateTime::now_utc() - time::Duration::minutes(10);
    params.not_after = params.not_before + time::Duration::days(7);
    params
        .extended_key_usages
        .push(rcgen::ExtendedKeyUsagePurpose::ServerAuth);
    let key = rcgen::KeyPair::generate().map_err(|_| INTERNAL)?;
    let cert = params.self_signed(&key).map_err(|_| INTERNAL)?;
    let certificate = cert.der().to_vec();
    let fingerprint = Sha256::digest(&certificate)
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(":");
    let config = ServerConfig::builder()
        .with_no_client_auth()
        .with_single_cert(
            vec![cert.der().clone()],
            PrivatePkcs8KeyDer::from(key.serialize_der()).into(),
        )
        .map_err(|_| INTERNAL)?;
    let host = Arc::new(Host {
        mission,
        adapter,
        fingerprint,
        certificate,
        access: Mutex::new(Access {
            invite: Some(Invitation::new(&origin)?),
            ..Access::default()
        }),
        origin,
        stop: state.sharing.shutdown.child_token(),
    });
    tokio::spawn(serve(
        state,
        host.clone(),
        listener,
        TlsAcceptor::from(Arc::new(config)),
    ));
    Ok(host)
}

async fn serve(state: Arc<AppState>, host: Arc<Host>, listener: TcpListener, tls: TlsAcceptor) {
    let _stop = host.stop.clone().drop_guard();
    let routes = map_routes()
        .route("/ws", get(socket))
        .route("/session", get(|| async { StatusCode::NO_CONTENT }))
        .route_layer(middleware::from_fn(authorize))
        .route("/pair", post(pair))
        .fallback(static_asset)
        .layer(DefaultBodyLimit::max(1024))
        .layer(middleware::from_fn(security_headers))
        .layer(middleware::from_fn(boundary))
        .layer(Extension(host.clone()))
        .with_state(state.clone());
    let mut tasks = JoinSet::new();
    let profile = host.clone();
    tasks.spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(3)).await;
            let current = tokio::time::timeout(Duration::from_secs(4), network::adapters()).await;
            if !current.is_ok_and(|list| list.contains(&profile.adapter)) {
                profile.stop.cancel();
                return;
            }
        }
    });
    loop {
        tokio::select! {
            biased;
            () = host.stop.cancelled() => break,
            Some(result) = tasks.join_next() => if result.is_err() { break; },
            incoming = listener.accept(), if tasks.len() <= 64 => {
                let Ok((stream, SocketAddr::V4(peer))) = incoming else {break};
                if !host.adapter.allows(*peer.ip()) { continue; }
                let service = TowerToHyperService::new(routes.clone().layer(Extension(*peer.ip())));
                let tls = tls.clone();
                tasks.spawn(async move {
                    let Ok(Ok(stream)) = tokio::time::timeout(Duration::from_secs(5),tls.accept(stream)).await else {return};
                    let connection = hyper::server::conn::http1::Builder::new()
                        .max_buf_size(16384)
                        .serve_connection(TokioIo::new(stream), service)
                        .with_upgrades();
                    // Upgraded sockets are separately limited and cancelled per device.
                    let _ = tokio::time::timeout(Duration::from_secs(60),connection).await;
                });
            }
        }
    }
    record_diagnostic(&state, "sharing_listener_closed");
}

async fn boundary(
    Extension(host): Extension<Arc<Host>>,
    request: Request<Body>,
    next: Next,
) -> Response {
    let headers = request.headers();
    let authority = &host.origin["https://".len()..];
    let origin = headers.get(header::ORIGIN);
    if host.stop.is_cancelled()
        || headers.get(header::HOST).is_none_or(|v| v != authority)
        || origin.is_some_and(|v| v != host.origin.as_str())
        || (matches!(request.uri().path(), "/ws" | "/pair") && origin.is_none())
        || headers
            .get("sec-fetch-site")
            .is_some_and(|v| v == "cross-site" && request.uri().path() != "/")
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    let csp = format!(
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' wss://{authority}; font-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    );
    response.headers_mut().insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_str(&csp).expect("numeric address"),
    );
    response
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Pair {
    code: String,
}

async fn pair(
    State(state): State<Arc<AppState>>,
    Extension(host): Extension<Arc<Host>>,
    Extension(peer): Extension<Ipv4Addr>,
    headers: HeaderMap,
    Json(input): Json<Pair>,
) -> Result<Response, Failure> {
    let ua = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let name = ["iPad", "iPhone", "Android", "Windows", "Macintosh", "Linux"]
        .into_iter()
        .find(|kind| ua.contains(kind))
        .unwrap_or("Browser");
    let key = host.access.lock().map_err(|_| INTERNAL)?.redeem(
        &input.code,
        peer,
        name,
        &host.stop,
        &host.origin,
    )?;
    record_diagnostic(&state, "viewer_paired");
    let cookie = format!("{COOKIE}={key}; Path=/; Secure; HttpOnly; SameSite=Strict");
    Ok((StatusCode::NO_CONTENT, [(header::SET_COOKIE, cookie)]).into_response())
}

#[derive(Clone)]
struct Viewer {
    revoke: CancellationToken,
    streams: Arc<Semaphore>,
}

async fn authorize(
    Extension(host): Extension<Arc<Host>>,
    Extension(peer): Extension<Ipv4Addr>,
    mut request: Request<Body>,
    next: Next,
) -> Result<Response, StatusCode> {
    let secret = request
        .headers()
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|value| {
            value
                .split(';')
                .filter_map(|s| s.trim().split_once('='))
                .find_map(|(name, val)| (name == COOKIE).then_some(val))
        })
        .ok_or(StatusCode::UNAUTHORIZED)?;
    let viewer = {
        let access = host.access.lock().map_err(|_| StatusCode::UNAUTHORIZED)?;
        let device = access
            .devices
            .iter()
            .find(|d| d.ip == peer && constant_time_equal(secret, &d.secret))
            .ok_or(StatusCode::UNAUTHORIZED)?;
        Viewer {
            revoke: device.revoke.clone(),
            streams: device.streams.clone(),
        }
    };
    let revoke = viewer.revoke.clone();
    request.extensions_mut().insert(viewer);
    tokio::select! {
        biased;
        () = revoke.cancelled() => Err(StatusCode::UNAUTHORIZED),
        response = next.run(request) => Ok(response),
    }
}

async fn socket(
    State(state): State<Arc<AppState>>,
    Extension(host): Extension<Arc<Host>>,
    Extension(viewer): Extension<Viewer>,
    ws: WebSocketUpgrade,
) -> Result<Response, StatusCode> {
    let permit = viewer
        .streams
        .try_acquire_owned()
        .map_err(|_| StatusCode::TOO_MANY_REQUESTS)?;
    Ok(ws.max_message_size(1024).max_frame_size(1024).on_upgrade(move |mut ws| async move {
        let _permit = permit;
        tokio::select! {
            biased;
            () = viewer.revoke.cancelled() => {
                let close = Message::Close(Some(CloseFrame {code:1008, reason:"sharing ended".into()}));
                let _ = tokio::time::timeout(Duration::from_secs(1),ws.send(close)).await;
            }
            () = stream_session(&mut ws, &state, Some(&host.mission)) => {}
        }
    }))
}
