//! Forwarding one request to the configured agenthub server.
//!
//! Three details decide whether the workbench works at all:
//!
//! * the response body is a **stream**, never a buffered byte vector — the task
//!   event endpoints are server-sent events that stay open for minutes;
//! * `Set-Cookie` is rewritten before it reaches the WebView, because the
//!   session cookie is `HttpOnly` and, on a real deployment, `Secure`, and
//!   neither attribute survives a plain-http loopback origin;
//! * `Location` is rewritten when it points back at the server, so an OAuth
//!   round trip lands on the loopback origin instead of teleporting the user
//!   out of the app.

use std::borrow::Cow;
use std::sync::Arc;

use axum::body::{to_bytes, Body};
use axum::extract::Request;
use axum::http::header::{HeaderName, HeaderValue, CACHE_CONTROL, X_CONTENT_TYPE_OPTIONS};
use axum::http::{Response as HttpResponse, StatusCode};
use axum::response::{IntoResponse, Response};
use reqwest::cookie::{CookieStore, Jar};
use url::Url;

use super::{ProxyState, CONNECT_TIMEOUT, MAX_REQUEST_BODY};

/// Two clients, because "do not verify the certificate" is a build-time
/// property of a `reqwest::Client`. Both share one cookie jar so toggling the
/// setting never loses the session.
#[derive(Clone)]
pub struct Clients {
    pub verified: reqwest::Client,
    pub insecure: reqwest::Client,
}

impl Clients {
    pub fn new(jar: Arc<Jar>) -> Result<Self, reqwest::Error> {
        Ok(Clients {
            verified: build_client(false, jar.clone())?,
            insecure: build_client(true, jar)?,
        })
    }
}

fn build_client(accept_invalid_certs: bool, jar: Arc<Jar>) -> Result<reqwest::Client, reqwest::Error> {
    reqwest::Client::builder()
        .cookie_provider(jar)
        // Keep the bridge and the connection probe on the same path: both dial
        // the configured server directly instead of inheriting HTTP(S)_PROXY
        // from the host process (which breaks loopback servers on CI).
        .no_proxy()
        // SSE streams stay open for as long as the task runs, so there is no
        // overall request timeout; only the handshake is bounded.
        .connect_timeout(CONNECT_TIMEOUT)
        .danger_accept_invalid_certs(accept_invalid_certs)
        // Redirects belong to the WebView: a 302 to an OAuth provider has to be
        // followed by the browser, and a 302 back to the console has to be
        // rewritten to the loopback origin (see `rewrite_location`).
        .redirect(reqwest::redirect::Policy::none())
        .build()
}

/// Sends one request upstream and streams the answer back.
pub async fn forward(state: &ProxyState, req: Request) -> Response {
    let (base, insecure) = {
        let config = state.config.read().await;
        match config.server_url() {
            Some(base) => (base, config.accept_invalid_certs),
            None => return super::not_configured(),
        }
    };
    let client = if insecure {
        &state.clients.insecure
    } else {
        &state.clients.verified
    };

    let (parts, body) = req.into_parts();
    let Ok(url) = target_url(&base, parts.uri.path(), parts.uri.query()) else {
        return upstream_json(StatusCode::BAD_GATEWAY, "invalid_target");
    };
    let Ok(method) = reqwest::Method::from_bytes(parts.method.as_str().as_bytes()) else {
        return upstream_json(StatusCode::BAD_GATEWAY, "unsupported_method");
    };
    let Ok(body_bytes) = to_bytes(body, MAX_REQUEST_BODY).await else {
        return upstream_json(StatusCode::BAD_GATEWAY, "request_body_unreadable");
    };

    let mut out = reqwest::Request::new(method, url.clone());
    for (name, value) in parts.headers.iter() {
        if drop_request_header(name.as_str()) {
            continue;
        }
        // A native client authenticates to the proxy with the token, and the
        // token is the proxy's own secret: it has no meaning to the server, so
        // it must not travel with the request.
        if is_proxy_credential(state, name.as_str(), value.as_bytes()) {
            continue;
        }
        if let Some((name, value)) = header(name.as_str(), value.as_bytes()) {
            out.headers_mut().append(name, value);
        }
    }
    // Identity encoding keeps SSE readable: a compressed stream would arrive as
    // one compressed blob, which is the classic "events appear only at the end"
    // failure. reqwest is built without gzip/deflate, so whatever comes back is
    // passed through byte for byte.
    out.headers_mut()
        .insert(reqwest::header::ACCEPT_ENCODING, HeaderValue::from_static("identity"));
    if !body_bytes.is_empty() {
        *out.body_mut() = Some(reqwest::Body::from(body_bytes));
    }

    match client.execute(out).await {
        Ok(resp) => build_response(state, resp, &base),
        Err(err) => {
            let reason = classify(&err);
            // Never log the URL: it may carry credentials in its userinfo.
            eprintln!("agentbuddy desktop: upstream request failed ({reason})");
            upstream_json(StatusCode::BAD_GATEWAY, reason)
        }
    }
}

fn build_response(state: &ProxyState, resp: reqwest::Response, base: &str) -> Response {
    // A Set-Cookie from the server means the session changed (login, refresh,
    // or logout): mirror it to disk so the next launch resumes where this one
    // left off. Skipped when the server is not configured yet.
    if resp.headers().contains_key(reqwest::header::SET_COOKIE) {
        persist_session(state, base);
    }
    let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let mut builder = HttpResponse::builder().status(status);
    if let Some(headers) = builder.headers_mut() {
        for (name, value) in resp.headers().iter() {
            if drop_response_header(name.as_str()) {
                continue;
            }
            let is_set_cookie = name.as_str().eq_ignore_ascii_case("set-cookie");
            let is_location = name.as_str().eq_ignore_ascii_case("location");
            let value: Cow<'_, [u8]> = if is_set_cookie {
                match value.to_str() {
                    // `None` is a cookie the shell owns: the server does not get
                    // to write it.
                    Ok(raw) => match rewrite_set_cookie(raw) {
                        Some(cookie) => Cow::Owned(cookie.into_bytes()),
                        None => continue,
                    },
                    Err(_) => continue,
                }
            } else if is_location {
                match value.to_str() {
                    Ok(raw) => Cow::Owned(rewrite_location(raw, base, &state.self_url).into_bytes()),
                    Err(_) => continue,
                }
            } else {
                Cow::Borrowed(value.as_bytes())
            };
            if let Some((name, value)) = header(name.as_str(), value.as_ref()) {
                headers.append(name, value);
            }
        }
    }
    builder
        .body(Body::from_stream(resp.bytes_stream()))
        .unwrap_or_else(|_| upstream_json(StatusCode::BAD_GATEWAY, "response_unbuildable"))
}

/// Mirrors the current agenthub session to disk so a later launch can resume it.
///
/// The proxy's jar — not the WebView, whose cookie header is dropped upstream —
/// is the authority on the session, so we copy whatever the jar currently holds
/// for the server. When the cookie is cleared (logout or expiry) the jar returns
/// nothing and we drop the saved copy instead. The write is offloaded to a
/// detached thread because `build_response` runs on the proxy's request path.
fn persist_session(state: &ProxyState, base: &str) {
    if base.is_empty() {
        return;
    }
    let Ok(url) = Url::parse(base) else {
        return;
    };
    match state.jar.cookies(&url) {
        Some(value) => {
            if let Ok(cookie) = value.to_str() {
                let store = state.store.clone();
                let base = base.to_string();
                // reqwest accepts every Set-Cookie into the jar before the
                // response is built, including the ones we drop on the way out.
                // Never write those shell-owned names to the credential store.
                let cookie = persisted_cookies(cookie);
                std::thread::spawn(move || {
                    let _ = store.save_session(&base, &cookie);
                });
            }
        }
        None => {
            let store = state.store.clone();
            let base = base.to_string();
            std::thread::spawn(move || {
                let _ = store.save_session(&base, "");
            });
        }
    }
}

/// The upstream URL for one console request: the configured base plus the path
/// the console asked for, keeping any prefix the server is mounted under.
pub fn target_url(base: &str, path: &str, query: Option<&str>) -> Result<Url, url::ParseError> {
    let mut url = Url::parse(&format!("{base}{path}"))?;
    url.set_query(query);
    Ok(url)
}

/// Header names that must not travel: hop-by-hop framing, anything the proxy
/// itself decides, and anything that would identify the loopback origin.
pub fn drop_request_header(name: &str) -> bool {
    const DROP: [&str; 12] = [
        "host",
        "content-length",
        "connection",
        "keep-alive",
        "transfer-encoding",
        "te",
        "upgrade",
        "proxy-authorization",
        "proxy-authenticate",
        // The jar owns cookies; forwarding the WebView's (always empty) header
        // would only risk duplicating it.
        "cookie",
        // Both identify the loopback origin, which means nothing upstream, and
        // a strict server would reject the request for them.
        "origin",
        "referer",
    ];
    DROP.contains(&name.to_ascii_lowercase().as_str())
}

/// True when a header carries the proxy's own bearer token rather than a
/// credential meant for the server. Such a header is dropped, never forwarded:
/// the token admits a request to the loopback origin and nothing else.
fn is_proxy_credential(state: &ProxyState, name: &str, value: &[u8]) -> bool {
    if !name.eq_ignore_ascii_case("authorization") {
        return false;
    }
    let Some(auth) = state.auth.as_ref() else {
        return false;
    };
    let Ok(raw) = std::str::from_utf8(value) else {
        return false;
    };
    raw.strip_prefix("Bearer ").map(|token| token.trim() == auth.token()).unwrap_or(false)
}

/// Header names that must not come back: only the hop-by-hop framing the proxy
/// itself owns.
///
/// Security headers are deliberately forwarded. Dropping `content-security-policy`,
/// `x-frame-options` and `strict-transport-security` was the shell weakening a
/// policy the server had chosen for its own console — the exact opposite of what
/// a client should do with a policy it did not write. If the deployment wants a
/// CSP, the deployment gets a CSP; the shell adds its own on top (tauri.conf.json)
/// rather than removing the server's.
///
/// `alt-svc` still goes: it advertises a protocol the loopback origin does not
/// speak, and a browser that cached it would try to reach 127.0.0.1 over h3.
pub fn drop_response_header(name: &str) -> bool {
    const DROP: [&str; 5] = [
        "content-length",
        "transfer-encoding",
        "connection",
        "keep-alive",
        "alt-svc",
    ];
    DROP.contains(&name.to_ascii_lowercase().as_str())
}

/// Turns a `Set-Cookie` from the server into one the loopback origin will keep.
///
/// `Secure` has to go (the origin is plain http, even though it is localhost),
/// `Domain` has to go (it names the server, not 127.0.0.1), `SameSite=None`
/// becomes `Lax` (it would otherwise be rejected without `Secure`), and the
/// path is forced to `/` so the cookie rides along with every console request.
/// `HttpOnly` and `Max-Age`/`Expires` are left exactly as the server sent them.
///
/// `None` means the server tried to write a cookie that is not its to write; see
/// [`is_reserved_cookie`]. A nameless cookie is dropped for the same reason: it
/// is not a cookie, and the parser below would emit a header the browser
/// silently rejects, which is worse than saying so.
pub fn rewrite_set_cookie(raw: &str) -> Option<String> {
    if is_reserved_cookie(raw) {
        return None;
    }
    let mut out = String::new();
    let mut written = 0usize;
    for part in raw.split(';') {
        let attr = part.trim();
        if attr.is_empty() {
            continue;
        }
        if written == 0 {
            out.push_str(attr);
            written += 1;
            continue;
        }
        let lower = attr.to_ascii_lowercase();
        if lower == "secure" || lower.starts_with("domain=") || lower.starts_with("path=") {
            continue;
        }
        // SameSite=None is only accepted together with Secure, which we just
        // removed, so it has to become Lax; anything stricter is left alone.
        if let Some(value) = lower.strip_prefix("samesite=") {
            if value.trim() == "none" {
                out.push_str("; SameSite=Lax");
            } else {
                out.push_str("; ");
                out.push_str(attr);
            }
            continue;
        }
        out.push_str("; ");
        out.push_str(attr);
    }
    out.push_str("; Path=/");
    Some(out)
}

/// Whether a `Set-Cookie` belongs to the shell rather than to the server.
///
/// Two classes are dropped:
///
/// * `ab_proxy` — the admission token. Letting an upstream overwrite it would
///   at best sign the window out of its own proxy and at worst let a server the
///   user merely typed into the address field plant a value the shell then has
///   to decide about; neither is a decision a remote party should influence.
/// * `__Host-` / `__Secure-` — cookie *prefixes* the browser reads as a promise
///   that the cookie is `Secure` and host-bound. The loopback origin is plain
///   http and `Path=/`, so the promise cannot hold; forwarding one produces a
///   cookie the browser rejects with no explanation.
///
/// A nameless first segment is not a cookie either, so it is dropped.
fn is_reserved_cookie(raw: &str) -> bool {
    let name = raw
        .split(';')
        .next()
        .unwrap_or_default()
        .split('=')
        .next()
        .unwrap_or_default()
        .trim();
    if name.is_empty() {
        return true;
    }
    if name.eq_ignore_ascii_case(super::auth::COOKIE_NAME) {
        return true;
    }
    let lower = name.to_ascii_lowercase();
    lower.starts_with("__host-") || lower.starts_with("__secure-")
}

/// Strips shell-owned cookies from the jar before it is written to disk.
///
/// The jar is a `Cookie` header (`name=value; name=value`), not a `Set-Cookie`
/// header, so each pair is classified on its own. Anything reserved here is
/// either the proxy's admission token or a browser prefix the loopback origin
/// cannot honour; keeping it in the credential store would resurrect it on the
/// next launch through `seed_jar_from_store`.
fn persisted_cookies(raw: &str) -> String {
    raw.split(';')
        .map(str::trim)
        .filter(|pair| !pair.is_empty() && !is_reserved_cookie(pair))
        .collect::<Vec<_>>()
        .join("; ")
}

/// Sends a redirect that points back at the server through the loopback origin,
/// and leaves anything else (an OAuth provider, for instance) alone.
///
/// "Back at the server" is decided by **origin**, not by string prefix: a
/// `Location: https://hub.example.com.evil.test/x` shares the first 22 bytes
/// with the configured base, and a prefix test would rewrite it onto the
/// loopback origin — turning somebody else's host into a page of this app. The
/// rest of the URL (path, query, fragment) is carried over verbatim, so an OAuth
/// callback keeps its `code` and `state`.
pub fn rewrite_location(raw: &str, base: &str, self_url: &str) -> String {
    if base.is_empty() || self_url.is_empty() {
        return raw.to_string();
    }
    let (Ok(target), Ok(origin)) = (Url::parse(raw), Url::parse(base)) else {
        // A relative `Location` resolves against the loopback origin by itself,
        // and anything unparseable is left to the browser to reject.
        return raw.to_string();
    };
    if target.origin() != origin.origin() {
        return raw.to_string();
    }
    let mut out = self_url.trim_end_matches('/').to_string();
    out.push_str(target.path());
    if let Some(query) = target.query() {
        out.push('?');
        out.push_str(query);
    }
    if let Some(fragment) = target.fragment() {
        out.push('#');
        out.push_str(fragment);
    }
    out
}

/// Why an upstream request failed, as a machine-readable reason the connection
/// page can translate.
pub fn classify(err: &reqwest::Error) -> &'static str {
    classify_reason(&error_chain(err), err.is_timeout(), err.is_connect())
}

/// The decision half of [`classify`], so every reason can be reached without
/// having to build a real TLS failure.
///
/// `certificate` is matched against the whole source chain because rustls
/// reports it several layers down and the wording has changed between releases
/// ("invalid peer certificate", "unknown issuer", "self-signed certificate").
fn classify_reason(chain: &str, is_timeout: bool, is_connect: bool) -> &'static str {
    if is_timeout {
        return "timeout";
    }
    let chain = chain.to_ascii_lowercase();
    if chain.contains("certificate")
        || chain.contains("unknown issuer")
        || chain.contains("self-signed")
        || chain.contains("self signed")
    {
        return "certificate";
    }
    if is_connect {
        return "unreachable";
    }
    "unexpected"
}

fn error_chain(err: &reqwest::Error) -> String {
    let mut out = err.to_string();
    let mut source = std::error::Error::source(err);
    while let Some(err) = source {
        out.push(' ');
        out.push_str(&err.to_string());
        source = err.source();
    }
    out
}

/// A machine-code answer the shell itself wrote (a refusal, an unreachable
/// server, an unusable target).
///
/// It is never cacheable — these carry the state of the app (signed in or not,
/// configured or not) — and it must not be sniffed into something executable:
/// a body of `{"code":"…"}` served as `text/html` would be a way to turn an
/// error message into a document.
pub(crate) fn upstream_json(status: StatusCode, code: &str) -> Response {
    let body = serde_json::json!({ "code": code });
    let mut response = (status, axum::Json(body)).into_response();
    let headers = response.headers_mut();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    response
}

fn header(name: &str, value: &[u8]) -> Option<(HeaderName, HeaderValue)> {
    Some((HeaderName::from_bytes(name.as_bytes()).ok()?, HeaderValue::from_bytes(value).ok()?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_the_path_onto_the_configured_base() {
        let url = target_url("https://hub.example.com", "/api/tasks", None).unwrap();
        assert_eq!(url.as_str(), "https://hub.example.com/api/tasks");
    }

    #[test]
    fn keeps_a_prefix_the_server_is_mounted_under() {
        let url = target_url("https://example.com/agenthub", "/api/tasks", None).unwrap();
        assert_eq!(url.as_str(), "https://example.com/agenthub/api/tasks");
    }

    #[test]
    fn carries_the_query_string_through() {
        let url = target_url("https://hub.example.com", "/api/tasks/1/events", Some("since=7")).unwrap();
        assert_eq!(url.as_str(), "https://hub.example.com/api/tasks/1/events?since=7");
    }

    #[test]
    fn strips_secure_domain_and_the_original_path() {
        let rewritten =
            rewrite_set_cookie("sid=abc; Path=/api; Domain=hub.example.com; Secure; HttpOnly; SameSite=None")
                .expect("a session cookie is the server's to set");
        assert_eq!(rewritten, "sid=abc; HttpOnly; SameSite=Lax; Path=/");
    }

    #[test]
    fn leaves_a_plain_cookie_alone_but_pins_it_to_the_root() {
        assert_eq!(rewrite_set_cookie("sid=abc").as_deref(), Some("sid=abc; Path=/"));
        assert_eq!(
            rewrite_set_cookie("sid=abc; Max-Age=600; HttpOnly").as_deref(),
            Some("sid=abc; Max-Age=600; HttpOnly; Path=/")
        );
    }

    #[test]
    fn keeps_same_site_strict_as_it_is() {
        assert_eq!(
            rewrite_set_cookie("sid=abc; SameSite=Strict").as_deref(),
            Some("sid=abc; SameSite=Strict; Path=/")
        );
        assert_eq!(
            rewrite_set_cookie("sid=abc; SameSite=Lax").as_deref(),
            Some("sid=abc; SameSite=Lax; Path=/")
        );
    }

    /// The admission cookie is the proxy's own; an upstream that ships a
    /// `Set-Cookie` with that name must not be able to overwrite it.
    #[test]
    fn a_server_cannot_write_the_proxy_cookie() {
        for raw in [
            "ab_proxy=deadbeef; Path=/",
            "AB_Proxy=deadbeef",
            "ab_proxy=; Max-Age=0",
            // The shell's own lowercase/uppercase pair is not the only spelling.
            " ab_proxy = deadbeef ",
        ] {
            assert_eq!(rewrite_set_cookie(raw), None, "`{raw}` must be dropped");
        }
        // A lookalike is still a normal cookie.
        assert!(rewrite_set_cookie("ab_proxy_old=1").is_some());
        assert!(rewrite_set_cookie("xab_proxy=1").is_some());
    }

    /// `__Host-` / `__Secure-` are promises about `Secure` and a host-bound
    /// origin that the plain-http loopback origin cannot keep.
    #[test]
    fn prefixed_cookies_are_dropped() {
        for raw in ["__Host-sid=1; Secure; Path=/", "__Secure-sid=1", "__host-sid=1"] {
            assert_eq!(rewrite_set_cookie(raw), None, "`{raw}` must be dropped");
        }
    }

    #[test]
    fn a_nameless_cookie_is_dropped_instead_of_emitted() {
        assert_eq!(rewrite_set_cookie("=orphan; Path=/"), None);
        assert_eq!(rewrite_set_cookie("; Path=/"), None);
        assert_eq!(rewrite_set_cookie("   "), None);
    }

    /// The response side is not enough: reqwest stores every Set-Cookie in the
    /// jar before the header is dropped, and the jar is what gets mirrored to
    /// the credential store.
    #[test]
    fn the_jar_is_filtered_before_it_reaches_the_credential_store() {
        assert_eq!(
            persisted_cookies("sid=abc; ab_proxy=deadbeef; theme=dark; __Host-keep=1; __Secure-x=2; =orphan"),
            "sid=abc; theme=dark"
        );
        assert_eq!(persisted_cookies("AB_PROXY=deadbeef; __host-sid=1"), "");
        assert_eq!(persisted_cookies("   ;  ; "), "");
        // Lookalikes belong to the server and must survive.
        assert_eq!(persisted_cookies("ab_proxy_old=1; xab_proxy=2"), "ab_proxy_old=1; xab_proxy=2");
    }

    #[test]
    fn rewrites_redirects_that_land_back_on_the_server() {
        assert_eq!(
            rewrite_location("https://hub.example.com/", "https://hub.example.com", "http://127.0.0.1:1"),
            "http://127.0.0.1:1/"
        );
    }

    /// The OAuth round trip has to survive the rewrite, or the callback loses
    /// the very parameters it was called with.
    #[test]
    fn keeps_the_path_query_and_fragment_of_a_rewritten_redirect() {
        assert_eq!(
            rewrite_location(
                "https://hub.example.com/api/auth/oauth/callback?code=abc&state=xyz#top",
                "https://hub.example.com",
                "http://127.0.0.1:41000",
            ),
            "http://127.0.0.1:41000/api/auth/oauth/callback?code=abc&state=xyz#top"
        );
        // A server mounted under a prefix keeps it.
        assert_eq!(
            rewrite_location("https://example.com/agenthub/login", "https://example.com/agenthub", "http://127.0.0.1:1"),
            "http://127.0.0.1:1/agenthub/login"
        );
    }

    #[test]
    fn leaves_redirects_to_other_hosts_alone() {
        let raw = "https://github.com/login/oauth/authorize?x=1";
        assert_eq!(rewrite_location(raw, "https://hub.example.com", "http://127.0.0.1:1"), raw);
    }

    /// The reason the check moved from a string prefix to an origin: a host that
    /// merely *starts with* the configured base is somebody else's host.
    #[test]
    fn a_lookalike_host_is_not_rewritten_onto_the_loopback_origin() {
        for raw in [
            "https://hub.example.com.evil.test/steal",
            "https://hub.example.com@evil.test/steal",
            "http://hub.example.com/steal",
            "https://hub.example.com:8443/steal",
        ] {
            assert_eq!(
                rewrite_location(raw, "https://hub.example.com", "http://127.0.0.1:1"),
                raw,
                "`{raw}` must not be rewritten"
            );
        }
    }

    #[test]
    fn a_relative_or_unparseable_location_is_left_alone() {
        for raw in ["/api/login", "not a url", ""] {
            assert_eq!(rewrite_location(raw, "https://hub.example.com", "http://127.0.0.1:1"), raw);
        }
        // And with nothing configured there is no origin to compare against.
        assert_eq!(rewrite_location("https://h/x", "", "http://127.0.0.1:1"), "https://h/x");
        assert_eq!(rewrite_location("https://h/x", "https://h", ""), "https://h/x");
    }

    #[test]
    fn drops_the_headers_that_would_break_or_misidentify_the_request() {
        for name in ["host", "content-length", "cookie", "origin", "referer", "connection"] {
            assert!(drop_request_header(name), "{name} must not be forwarded");
        }
        for name in ["accept", "content-type", "authorization", "x-requested-with"] {
            assert!(!drop_request_header(name), "{name} must be forwarded");
        }
    }

    #[test]
    fn drops_the_headers_that_would_break_the_response() {
        for name in ["content-length", "transfer-encoding", "connection", "alt-svc"] {
            assert!(drop_response_header(name), "{name} must not come back");
        }
        for name in ["content-type", "cache-control", "content-disposition"] {
            assert!(!drop_response_header(name), "{name} must come back");
        }
    }

    /// The server's security policy is the server's to choose. The proxy only
    /// owns framing, so CSP / HSTS / X-Frame-Options pass through untouched.
    #[test]
    fn keeps_the_security_policy_the_server_chose() {
        for name in
            ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options"]
        {
            assert!(!drop_response_header(name), "{name} belongs to the server");
        }
    }
}

/// The forwarding path itself, over a real socket.
///
/// The pure functions above decide what a header or a cookie should become;
/// these cases check that the decision is actually wired into the request the
/// proxy sends and the response it hands back — the part that was previously
/// only reachable by starting the whole app.
#[cfg(test)]
mod forwarding {
    use super::*;
    use crate::config::{AppConfig, ConfigStore};
    use crate::proxy::ProxyState;
    use axum::body::Bytes;
    use axum::http::{HeaderMap, Method, Uri};
    use axum::routing::any;
    use axum::Router;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use tokio::sync::RwLock;

    static DIRS: AtomicU64 = AtomicU64::new(0);

    /// A scratch directory that removes itself, so a failing assertion does not
    /// leave a session file behind.
    struct Scratch(PathBuf);

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    async fn state_at(base: &str, self_url: &str) -> (ProxyState, Scratch) {
        let n = DIRS.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("agentbuddy-forward-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch dir");
        let store = Arc::new(ConfigStore::new(dir.clone()));
        let jar = Arc::new(Jar::default());
        let clients = Clients::new(jar.clone()).expect("the forwarding client builds");
        let mut config = AppConfig::default();
        config.server_url = base.to_string();
        let config = Arc::new(RwLock::new(config));
        let executor = Arc::new(crate::executor::Executor::new(store.clone(), config.clone()));
        let state = ProxyState {
            clients,
            config,
            store,
            self_url: self_url.to_string(),
            app: None,
            jar,
            executor,
            auth: None,
            unread: Arc::new(std::sync::Mutex::new(0)),
            upgrade: None,
        };
        (state, Scratch(dir))
    }

    /// Starts `router` on a loopback port and returns its base URL. The task is
    /// dropped with the test, which closes the listener.
    async fn serve(router: Router) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let addr = listener.local_addr().expect("addr");
        tokio::spawn(async move {
            let _ = axum::serve(listener, router).await;
        });
        format!("http://{addr}")
    }

    /// Reports what the server actually received, so the test can assert on the
    /// request instead of on the proxy's intentions.
    async fn echo(method: Method, uri: Uri, headers: HeaderMap, body: Bytes) -> Response {
        let text = |name: &str| {
            headers
                .get(name)
                .map(|value| value.to_str().unwrap_or("<binary>").to_string())
                .unwrap_or_default()
        };
        axum::Json(serde_json::json!({
            "method": method.as_str(),
            "uri": uri.to_string(),
            "body": String::from_utf8_lossy(&body),
            "accept_encoding": text("accept-encoding"),
            "host": text("host"),
            "cookie": text("cookie"),
            "origin": text("origin"),
            "authorization": text("authorization"),
        }))
        .into_response()
    }

    fn proxy_request(method: &str, path: &str, body: &str) -> Request {
        Request::builder()
            .method(method)
            .uri(path)
            .header("content-type", "application/json")
            // Belongs to the loopback origin, not to the server.
            .header("host", "127.0.0.1:1")
            .header("cookie", "ab_proxy=leaked; ab_session=leaked")
            .header("origin", "http://127.0.0.1:1")
            .header("referer", "http://127.0.0.1:1/")
            .header("authorization", "Bearer server-issued")
            .body(Body::from(body.to_string()))
            .expect("proxy request")
    }

    async fn decode(response: Response) -> (StatusCode, serde_json::Value) {
        let (parts, body) = response.into_parts();
        let bytes = to_bytes(body, 1 << 20).await.expect("body");
        (parts.status, serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null))
    }

    #[tokio::test]
    async fn forwards_the_request_with_the_headers_the_server_owns() {
        let base = serve(Router::new().route("/api/tasks", any(echo))).await;
        let (state, _scratch) = state_at(&base, "http://127.0.0.1:41000").await;

        let (status, body) =
            decode(forward(&state, proxy_request("POST", "/api/tasks?since=7", r#"{"a":1}"#)).await).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["method"], "POST");
        assert_eq!(body["uri"], "/api/tasks?since=7");
        assert_eq!(body["body"], r#"{"a":1}"#);
        // SSE only stays readable if the upstream is asked for identity.
        assert_eq!(body["accept_encoding"], "identity");
        // The server's own credential travels; the loopback origin's does not.
        assert_eq!(body["authorization"], "Bearer server-issued");
        assert_eq!(body["cookie"], "", "the jar owns cookies, not the WebView");
        assert_eq!(body["origin"], "", "the loopback origin means nothing upstream");
        assert_ne!(body["host"], "127.0.0.1:1", "the upstream host is the server's, not ours");
    }

    #[tokio::test]
    async fn answers_not_configured_without_trying_the_network() {
        let (state, _scratch) = state_at("", "http://127.0.0.1:41000").await;
        let response = forward(&state, proxy_request("GET", "/api/tasks", "")).await;
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
        let (_, body) = decode(response).await;
        assert_eq!(body["code"], "server_not_configured");
    }

    #[tokio::test]
    async fn reports_an_unreachable_server_as_a_machine_code() {
        // Port 1 is never a configured server on a machine running the suite.
        let (state, _scratch) = state_at("http://127.0.0.1:1", "http://127.0.0.1:41000").await;
        let response = forward(&state, proxy_request("GET", "/api/tasks", "")).await;
        assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
        // Never cacheable, never sniffable into a document.
        assert_eq!(response.headers().get("cache-control").unwrap().to_str().unwrap(), "no-store");
        assert_eq!(
            response.headers().get("x-content-type-options").unwrap().to_str().unwrap(),
            "nosniff"
        );
        let (_, body) = decode(response).await;
        assert_eq!(body["code"], "unreachable");
    }

    #[tokio::test]
    async fn refuses_a_body_past_the_ceiling_instead_of_buffering_it() {
        let (state, _scratch) = state_at("http://127.0.0.1:1", "http://127.0.0.1:41000").await;
        let oversized = vec![b'a'; crate::proxy::MAX_REQUEST_BODY + 1];
        let request = Request::builder()
            .method("POST")
            .uri("/api/tasks")
            .body(Body::from(oversized))
            .expect("request");
        let (status, body) = decode(forward(&state, request).await).await;
        assert_eq!(status, StatusCode::BAD_GATEWAY);
        assert_eq!(body["code"], "request_body_unreadable");
    }

    #[tokio::test]
    async fn rewrites_a_cookie_and_a_redirect_on_the_way_back() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let addr = listener.local_addr().expect("addr");
        let base = format!("http://{addr}");
        let location = format!("{base}/api/auth/oauth/callback?code=abc&state=xyz");
        let router = Router::new().route(
            "/login",
            any(move || {
                let location = location.clone();
                async move {
                    // Two Set-Cookie headers, as a login + session refresh really
                    // arrives; a builder appends where a tuple would overwrite.
                    HttpResponse::builder()
                        .status(StatusCode::FOUND)
                        .header("location", location)
                        .header("set-cookie", "sid=abc; Path=/api; Secure; HttpOnly")
                        .header("set-cookie", "ab_proxy=deadbeef; Path=/")
                        .body(Body::empty())
                        .expect("upstream response")
                }
            }),
        );
        tokio::spawn(async move {
            let _ = axum::serve(listener, router).await;
        });
        let (state, _scratch) = state_at(&base, "http://127.0.0.1:41000").await;
        // Nothing in the jar, so a `Secure` cookie over plain http is refused by
        // the jar and the saved session is cleared instead of written.
        let response = forward(&state, proxy_request("GET", "/login", "")).await;

        assert_eq!(response.status(), StatusCode::FOUND);
        assert_eq!(
            response.headers().get("location").map(|v| v.to_str().unwrap()),
            Some("http://127.0.0.1:41000/api/auth/oauth/callback?code=abc&state=xyz")
        );
        let cookies: Vec<_> = response
            .headers()
            .get_all("set-cookie")
            .iter()
            .map(|value| value.to_str().unwrap().to_string())
            .collect();
        assert_eq!(cookies, vec!["sid=abc; HttpOnly; Path=/".to_string()], "the proxy cookie is not the server's to write");
    }

    #[tokio::test]
    async fn keeps_a_header_value_it_cannot_read_as_text_out_of_the_answer() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let addr = listener.local_addr().expect("addr");
        let router = Router::new().route(
            "/raw",
            any(|| async {
                let mut headers = HeaderMap::new();
                // obs-text: legal on the wire, not UTF-8.
                headers.insert("set-cookie", HeaderValue::from_bytes(&[0x80, 0x81]).expect("obs-text"));
                headers.insert("location", HeaderValue::from_bytes(&[0x80]).expect("obs-text"));
                (headers, "ok")
            }),
        );
        tokio::spawn(async move {
            let _ = axum::serve(listener, router).await;
        });
        let base = format!("http://{addr}");
        let (state, _scratch) = state_at(&base, "http://127.0.0.1:41000").await;
        let response = forward(&state, proxy_request("GET", "/raw", "")).await;

        assert_eq!(response.status(), StatusCode::OK);
        assert!(response.headers().get("set-cookie").is_none());
        assert!(response.headers().get("location").is_none());
    }

    /// The four reasons the connection page has to tell apart. `classify`
    /// itself is only a wrapper over this decision plus the reqwest error that
    /// produced it (see the `unreachable` case above).
    #[test]
    fn names_every_reason_a_request_can_fail() {
        assert_eq!(classify_reason("", true, false), "timeout");
        assert_eq!(classify_reason("invalid peer certificate", false, true), "certificate");
        assert_eq!(classify_reason("unknown issuer", false, false), "certificate");
        assert_eq!(classify_reason("self-signed certificate", false, false), "certificate");
        assert_eq!(classify_reason("self signed cert", false, false), "certificate");
        assert_eq!(classify_reason("connection refused", false, true), "unreachable");
        assert_eq!(classify_reason("connection refused", false, false), "unexpected");
    }

    /// The admission token is the proxy's secret: a request may carry it to get
    /// past the proxy, but it must never reach the server.
    #[tokio::test]
    async fn never_forwards_the_proxy_token_itself() {
        let base = serve(Router::new().route("/api/tasks", any(echo))).await;
        let (mut state, _scratch) = state_at(&base, "http://127.0.0.1:41000").await;
        let auth = Arc::new(crate::proxy::auth::Auth::new());
        let token = auth.token().to_string();
        state.auth = Some(auth);

        let send = |authorization: HeaderValue| {
            Request::builder()
                .method("GET")
                .uri("/api/tasks")
                .header("authorization", authorization)
                .body(Body::empty())
                .expect("request")
        };
        let seen = |body: serde_json::Value| body["authorization"].as_str().unwrap_or_default().to_string();

        let (_, body) = decode(
            forward(&state, send(format!("Bearer {token}").parse().expect("bearer"))).await,
        )
        .await;
        assert_eq!(seen(body), "", "the proxy token stays in the proxy");

        let (_, body) = decode(forward(&state, send(HeaderValue::from_static("Bearer server-token"))).await).await;
        assert_eq!(seen(body), "Bearer server-token", "the server's own bearer travels");

        let (_, body) = decode(forward(&state, send(HeaderValue::from_static("Basic abc"))).await).await;
        assert_eq!(seen(body), "Basic abc", "only a bearer is ever the proxy's");

        // A value that is not UTF-8 cannot be compared, so it is not ours.
        let raw = HeaderValue::from_bytes(&[0x80, 0x81]).expect("obs-text");
        let (_, body) = decode(forward(&state, send(raw)).await).await;
        assert_eq!(seen(body), "<binary>");
    }

    /// The TLS opt-out is a second client, and using it is what a user who
    /// turned the setting on expects.
    #[tokio::test]
    async fn an_unverified_client_is_used_when_the_setting_is_on() {
        let base = serve(Router::new().route("/api/tasks", any(echo))).await;
        let (state, _scratch) = state_at(&base, "http://127.0.0.1:41000").await;
        state.config.write().await.accept_invalid_certs = true;
        let response = forward(&state, proxy_request("GET", "/api/tasks", "")).await;
        assert_eq!(response.status(), StatusCode::OK);
    }

    /// A base that cannot name an origin never writes a session: `forward` has
    /// already refused the request, and the two guards are what keep a partially
    /// configured install from saving a cookie under an empty server name.
    #[tokio::test]
    async fn an_unusable_base_writes_no_session() {
        let (state, _scratch) = state_at("", "http://127.0.0.1:41000").await;
        persist_session(&state, "");
        persist_session(&state, "not a url");
        assert_eq!(state.store.load_session_cookie(""), None);
    }

    #[test]
    fn an_empty_cookie_attribute_does_not_become_a_header() {
        // `sid=1;;Path=/` is what a hand-rolled Set-Cookie looks like; the empty
        // segment must not be emitted as `; ;`.
        assert_eq!(rewrite_set_cookie("sid=1;;Path=/").as_deref(), Some("sid=1; Path=/"));
    }
}
