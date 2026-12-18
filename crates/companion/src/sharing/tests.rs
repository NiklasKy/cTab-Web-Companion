use super::*;
use crate::{CompanionOptions, RunningCompanion, start};
use ctab_web_protocol::{BridgeFrame, BridgeMessage, synthetic_snapshot};
use reqwest::Client;
use tokio::io::AsyncWriteExt;
use tokio::net::windows::named_pipe::{ClientOptions, NamedPipeClient};

#[test]
fn pairing_rotates_both_credentials_and_limits_failures() {
    let stop = CancellationToken::new();
    let origin = "https://127.0.0.1:8765";
    let mut access = Access {
        invite: Some(Invitation::new(origin).unwrap()),
        ..Access::default()
    };
    let redeem =
        |a: &mut Access, key: &str| a.redeem(key, Ipv4Addr::LOCALHOST, "Tablet", &stop, origin);
    let code = access.invite.as_ref().unwrap().code.clone();
    for _ in 0..MAX_ATTEMPTS {
        assert!(redeem(&mut access, "bad").is_err());
    }
    assert!(access.invite.is_none());
    assert!(redeem(&mut access, &code).is_err());
    let invite = Invitation::new(origin).unwrap();
    let code = invite.code.clone();
    let key = invite.ticket.clone();
    access.invite = Some(invite);
    assert!(redeem(&mut access, &key).is_ok());
    assert!(redeem(&mut access, &code).is_err());
    assert!(redeem(&mut access, &key).is_err());
    let next = access.invite.as_ref().unwrap();
    assert!(next.ticket != key && next.code != code);
    let next_code = next.code.clone();
    assert!(redeem(&mut access, &next_code).is_ok());
    assert!(redeem(&mut access, &next_code).is_err());
    let revoke = access.devices[0].revoke.clone();
    access.revoke(None);
    assert!(revoke.is_cancelled() && access.devices.is_empty() && access.invite.is_none());
}

#[test]
fn only_capability_loss_ends_an_unchanged_mission() {
    let first = synthetic_snapshot();
    let mut next = first.clone();
    assert!(!lost_access(Some(&first), &next));
    for field in 0..3 {
        let TacticalMessage::SessionSnapshot(s) = &mut next.message else {
            unreachable!()
        };
        s.capabilities.map = field != 0;
        s.capabilities.bft = field != 1;
        s.capabilities.own_position = field != 2;
        assert!(lost_access(Some(&first), &next));
    }
}

struct Rig {
    host: RunningCompanion,
    local: String,
    pipe: NamedPipeClient,
    client: Client,
}

impl Rig {
    async fn new() -> Self {
        let pipe_name = format!(r"\\.\pipe\ctab-web-test-lan-{}", secret(8).unwrap());
        let host = start(CompanionOptions {
            pipe_name: pipe_name.clone(),
            pipe_token: "a".repeat(64),
            open_browser: false,
            arma_root: None,
        })
        .await
        .unwrap();
        let local = format!("http://{}", host.address);
        let pipe = tokio::time::timeout(Duration::from_secs(3), async {
            loop {
                if let Ok(p) = ClientOptions::new().open(&pipe_name) {
                    break p;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
        Self {
            host,
            local,
            pipe,
            client: Client::builder().no_proxy().build().unwrap(),
        }
    }

    async fn send(&mut self, message: BridgeMessage) {
        let frame = BridgeFrame {
            pipe_token: "a".repeat(64),
            message,
        };
        let payload = serde_json::to_vec(&frame).unwrap();
        self.pipe.write_u32_le(payload.len() as u32).await.unwrap();
        self.pipe.write_all(&payload).await.unwrap();
    }

    fn request(&self, body: Value) -> reqwest::RequestBuilder {
        self.client
            .post(format!("{}/sharing", self.local))
            .header(header::CONTENT_TYPE, "application/json")
            .body(body.to_string())
    }

    async fn control(&self, body: Value) -> Value {
        let res = self
            .request(body)
            .header(header::ORIGIN, &self.local)
            .bearer_auth(&self.host.browser_token)
            .send()
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        serde_json::from_slice(&res.bytes().await.unwrap()).unwrap()
    }

    async fn wait_status(&self, ready: bool, sharing: bool) {
        for _ in 0..80 {
            let status = self.control(json!({"action":"status"})).await;
            if status["ready"] == ready && status["active"].is_object() == sharing {
                return;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("sharing status did not converge");
    }

    async fn enable(&self) -> Value {
        self.control(json!({"action":"enable","ip":"127.0.0.1"}))
            .await["active"]
            .take()
    }
}

#[tokio::test]
async fn local_authorization_and_mission_lifetime() {
    let mut rig = Rig::new().await;
    rig.wait_status(false, false).await;
    for (origin, key, expected) in [
        (
            "https://example.invalid",
            rig.host.browser_token.as_str(),
            403,
        ),
        (rig.local.as_str(), "bad", 403),
        (rig.local.as_str(), rig.host.browser_token.as_str(), 409),
    ] {
        let res = rig
            .request(json!({"action":"enable","ip":"127.0.0.1"}))
            .header(header::ORIGIN, origin)
            .bearer_auth(key)
            .send()
            .await
            .unwrap();
        assert_eq!(res.status(), expected);
    }
    let mut snapshot = synthetic_snapshot();
    rig.send(BridgeMessage::Publish {
        envelope: snapshot.clone(),
    })
    .await;
    rig.wait_status(true, false).await;
    let res = rig
        .request(json!({"action":"enable","ip":"0.0.0.0"}))
        .header(header::ORIGIN, &rig.local)
        .bearer_auth(&rig.host.browser_token)
        .send()
        .await
        .unwrap();
    assert_eq!(res.status(), 400);
    rig.enable().await;
    rig.send(BridgeMessage::EndSession {
        session_id: "stale".into(),
    })
    .await;
    snapshot.sequence += 1;
    rig.send(BridgeMessage::Publish {
        envelope: snapshot.clone(),
    })
    .await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    rig.wait_status(true, true).await;
    snapshot.session_id = "next".into();
    rig.send(BridgeMessage::Publish {
        envelope: snapshot.clone(),
    })
    .await;
    rig.wait_status(true, false).await;
    rig.enable().await;
    snapshot.sequence += 1;
    let TacticalMessage::SessionSnapshot(s) = &mut snapshot.message else {
        unreachable!()
    };
    s.capabilities.bft = false;
    rig.send(BridgeMessage::Publish {
        envelope: snapshot.clone(),
    })
    .await;
    rig.wait_status(true, false).await;
    rig.enable().await;
    rig.send(BridgeMessage::EndSession {
        session_id: snapshot.session_id,
    })
    .await;
    rig.wait_status(false, false).await;
    rig.host.stop();
}

#[tokio::test]
async fn pairing_pauses_at_the_attempt_and_device_limits() {
    let mut rig = Rig::new().await;
    rig.send(BridgeMessage::Publish {
        envelope: synthetic_snapshot(),
    })
    .await;
    rig.wait_status(true, false).await;
    let active = rig.enable().await;
    let origin = active["origin"].as_str().unwrap();
    let cert: Vec<u8> = serde_json::from_value(active["certificate"].clone()).unwrap();
    let client = Client::builder()
        .no_proxy()
        .tls_certs_only([reqwest::Certificate::from_der(&cert).unwrap()])
        .build()
        .unwrap();
    let pair = |code: &str| {
        client
            .post(format!("{origin}/pair"))
            .header(header::ORIGIN, origin)
            .header(header::CONTENT_TYPE, "application/json")
            .body(json!({"code":code}).to_string())
    };
    for _ in 0..MAX_ATTEMPTS {
        assert_eq!(pair("bad").send().await.unwrap().status(), 403);
    }
    for action in ["status", "discover"] {
        let paused = rig.control(json!({"action":action})).await;
        assert!(paused["active"]["invite"].is_null());
    }
    let mut status = rig.control(json!({"action":"invite"})).await;
    assert!(status["active"]["invite"]["link"] != active["invite"]["link"]);
    for _ in 0..MAX_DEVICES {
        let code = status["active"]["invite"]["code"].as_str().unwrap();
        assert_eq!(pair(code).send().await.unwrap().status(), 204);
        status = rig.control(json!({"action":"status"})).await;
    }
    assert!(status["active"]["invite"].is_null());
    let id = &status["active"]["devices"][0]["id"];
    let reopened = rig.control(json!({"action":"disconnect", "id":id})).await;
    let last = reopened["active"]["invite"]["code"].as_str().unwrap();
    let reset = rig.control(json!({"action":"disconnect_all"})).await;
    assert!(reset["active"]["devices"].as_array().unwrap().is_empty());
    assert!(reset["active"]["invite"]["code"].is_string());
    assert_eq!(pair(last).send().await.unwrap().status(), 403);
    rig.host.stop();
}

#[tokio::test]
async fn tls_viewer_routes_require_a_valid_device_and_exclude_local_controls() {
    let mut rig = Rig::new().await;
    rig.send(BridgeMessage::Publish {
        envelope: synthetic_snapshot(),
    })
    .await;
    rig.wait_status(true, false).await;
    let active = rig.enable().await;
    let origin = active["origin"].as_str().unwrap();
    let cert: Vec<u8> = serde_json::from_value(active["certificate"].clone()).unwrap();
    let client = Client::builder()
        .no_proxy()
        .tls_certs_only([reqwest::Certificate::from_der(&cert).unwrap()])
        .build()
        .unwrap();
    for path in [
        "/session",
        "/ws",
        "/terrain/viewer/test/metadata",
        "/entity-icon/viewer/primary/test",
        "/marker-icon/viewer/test",
    ] {
        let response = client
            .get(format!("{origin}{path}"))
            .header(header::ORIGIN, origin)
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), 401, "{path}");
    }
    let pair = |from: &str| {
        client
            .post(format!("{origin}/pair"))
            .header(header::ORIGIN, from)
            .header(header::CONTENT_TYPE, "application/json")
            .body(json!({"code":active["invite"]["code"]}).to_string())
    };
    assert_eq!(pair(&rig.local).send().await.unwrap().status(), 403);
    let response = pair(origin).send().await.unwrap();
    assert_eq!(response.status(), 204);
    let cookie = response.headers()[header::SET_COOKIE].to_str().unwrap();
    assert!(cookie.contains("Path=/; Secure; HttpOnly; SameSite=Strict"));
    let cookie = cookie.split(';').next().unwrap();
    assert_eq!(pair(origin).send().await.unwrap().status(), 403);
    let session = || {
        client
            .get(format!("{origin}/session"))
            .header(header::COOKIE, cookie)
    };
    assert_eq!(session().send().await.unwrap().status(), 204);
    assert_eq!(
        session()
            .header(header::HOST, "wrong")
            .send()
            .await
            .unwrap()
            .status(),
        403
    );
    for path in ["/health", "/status/test", "/sharing"] {
        let response = client
            .get(format!("{origin}{path}"))
            .header(header::COOKIE, cookie)
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), 404);
    }
    use futures_util::StreamExt;
    use tokio_rustls::{
        TlsConnector,
        rustls::{
            ClientConfig, RootCertStore,
            pki_types::{CertificateDer, ServerName},
        },
    };
    use tokio_tungstenite::tungstenite::{Message, client::IntoClientRequest};
    let mut store = RootCertStore::empty();
    store.add(CertificateDer::from(cert)).unwrap();
    let config = ClientConfig::builder()
        .with_root_certificates(store)
        .with_no_client_auth();
    let stream = tokio::net::TcpStream::connect(&origin[8..]).await.unwrap();
    let tls = TlsConnector::from(Arc::new(config))
        .connect(ServerName::IpAddress(Ipv4Addr::LOCALHOST.into()), stream)
        .await
        .unwrap();
    let mut req = format!("wss://{}/ws", &origin[8..])
        .into_client_request()
        .unwrap();
    req.headers_mut()
        .insert(header::ORIGIN, origin.parse().unwrap());
    req.headers_mut()
        .insert(header::COOKIE, cookie.parse().unwrap());
    let (mut socket, _) = tokio_tungstenite::client_async(req, tls).await.unwrap();
    let snapshot = tokio::time::timeout(Duration::from_secs(2), socket.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert!(
        matches!(snapshot,Message::Text(text) if text.contains("session_snapshot") && !text.contains(&rig.host.browser_token))
    );
    let status = rig.control(json!({"action":"status"})).await;
    let next = &status["active"]["invite"];
    assert!(next["code"].is_string() && next["code"] != active["invite"]["code"]);
    assert!(next["link"] != active["invite"]["link"]);
    assert!(next.get("seconds").is_none());
    let refreshed = rig.control(json!({"action":"discover"})).await;
    assert!(refreshed["active"]["invite"] == *next);
    assert!(
        !status
            .to_string()
            .contains(cookie.split_once('=').unwrap().1)
    );
    rig.control(json!({"action":"disconnect", "id":status["active"]["devices"][0]["id"]}))
        .await;
    let close = tokio::time::timeout(Duration::from_secs(2), socket.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert!(matches!(close,Message::Close(Some(frame)) if u16::from(frame.code)==1008));
    assert_eq!(session().send().await.unwrap().status(), 401);
    rig.control(json!({"action":"disable"})).await;
    rig.wait_status(true, false).await;
    rig.host.stop();
}
