//! Lets `dx` run against this app: `DX_HOST=composer dx …`.
//!
//! The client services live in the main window's page, which cannot listen, so the shell accepts WebSockets on a unix
//! socket and relays their messages. It does not look into them; see `packages/sdk/host-bridge` for both ends.
//!
//! The socket's directory is only accessible to the user, which is what authorizes a client: such a process can read
//! the app's storage already.

use std::collections::HashMap;
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use futures_util::stream::{SplitSink, SplitStream};
use futures_util::{SinkExt, StreamExt};
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody, Request};
use tauri::{Manager, Runtime, State};
use tokio::net::{UnixListener, UnixStream};
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::WebSocketStream;

use crate::channel::ReleaseChannel;

/// Header that names the connection a `dx_host_send` body belongs to.
const CONNECTION_HEADER: &str = "dx-host-connection";

type Reader = SplitStream<WebSocketStream<UnixStream>>;
type Writer = SplitSink<WebSocketStream<UnixStream>, Message>;

struct Connection {
    /// Taken when the page accepts the connection.
    reader: Option<Reader>,
    writer: Arc<tokio::sync::Mutex<Writer>>,
    /// Ends the relay task, and with it the page's channel.
    relay: Option<tauri::async_runtime::JoinHandle<()>>,
}

#[derive(Default)]
struct Inner {
    next_id: u32,
    /// Announces connections to the page; absent until its services are ready.
    page: Option<Channel<u32>>,
    connections: HashMap<u32, Connection>,
}

/// Connections from `dx`, and the page that serves them.
#[derive(Default)]
pub struct DxHostState(Mutex<Inner>);

impl DxHostState {
    /// No critical section can leave the maps half-updated, so a poisoned lock is still good.
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Registers a connection. One that arrives before the page does waits for it, since the app may be starting.
    fn add(&self, socket: WebSocketStream<UnixStream>) {
        let (writer, reader) = socket.split();
        let mut inner = self.lock();
        let id = inner.next_id;
        inner.next_id += 1;
        inner.connections.insert(
            id,
            Connection {
                reader: Some(reader),
                writer: Arc::new(tokio::sync::Mutex::new(writer)),
                relay: None,
            },
        );
        if let Some(page) = &inner.page {
            if let Err(error) = page.send(id) {
                log::warn!("dx host: connection not announced: {error}");
            }
        }
    }

    /// Makes a (re)loaded page the one that serves, and hands it the connections still waiting for one.
    fn listen(&self, page: Channel<u32>) -> tauri::Result<()> {
        let mut inner = self.lock();
        // The page that served the others is gone, and its rpc state with it.
        inner.connections.retain(|_, connection| {
            if let Some(relay) = &connection.relay {
                relay.abort();
            }
            connection.reader.is_some()
        });
        let mut waiting: Vec<u32> = inner.connections.keys().copied().collect();
        waiting.sort_unstable();
        for id in waiting {
            page.send(id)?;
        }
        inner.page = Some(page);
        Ok(())
    }

    fn writer(&self, id: u32) -> Option<Arc<tokio::sync::Mutex<Writer>>> {
        self.lock()
            .connections
            .get(&id)
            .map(|connection| connection.writer.clone())
    }

    fn remove(&self, id: u32) -> Option<Connection> {
        self.lock().connections.remove(&id)
    }
}

/// Socket name, which is also what `DX_HOST` is set to. Every channel installs as its own app, so each has its own.
fn socket_name(identifier: &str) -> String {
    if cfg!(debug_assertions) {
        return "composer-local".into();
    }
    match ReleaseChannel::from_identifier(identifier) {
        ReleaseChannel::Production => "composer".into(),
        channel => format!("composer-{}", channel.label()),
    }
}

/// `DX_STATE` in `@dxos/client-protocol`, where `dx` looks for the socket.
fn socket_path(home: &Path, identifier: &str) -> PathBuf {
    home.join(".local/state/dx/run")
        .join(format!("{}.sock", socket_name(identifier)))
}

/// Binds the socket, replacing one that a crashed app left behind.
async fn bind(path: &Path) -> io::Result<UnixListener> {
    if UnixStream::connect(path).await.is_ok() {
        return Err(io::Error::new(
            io::ErrorKind::AddrInUse,
            "another instance is listening",
        ));
    }
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    }
    match std::fs::remove_file(path) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
        _ => {}
    }
    UnixListener::bind(path)
}

/// Rpc messages carry whole blobs, and the peer is the user's own process.
fn socket_config() -> WebSocketConfig {
    WebSocketConfig::default()
        .max_message_size(None)
        .max_frame_size(None)
}

async fn serve<F>(listener: UnixListener, on_socket: F)
where
    F: Fn(WebSocketStream<UnixStream>) + Clone + Send + 'static,
{
    loop {
        match listener.accept().await {
            Ok((stream, _)) => {
                let on_socket = on_socket.clone();
                tauri::async_runtime::spawn(async move {
                    match tokio_tungstenite::accept_async_with_config(stream, Some(socket_config()))
                        .await
                    {
                        Ok(socket) => on_socket(socket),
                        // Also a second app probing whether this one is alive.
                        Err(error) => log::debug!("dx host: handshake failed: {error}"),
                    }
                });
            }
            Err(error) => {
                log::warn!("dx host: accept failed: {error}");
                // Out of file descriptors, most likely, which retrying at once would not cure.
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            }
        }
    }
}

/// Starts listening for `dx`. A failure only costs that feature, so it is logged and the app goes on.
pub fn start<R: Runtime>(app: &tauri::AppHandle<R>) {
    let path = match app.path().home_dir() {
        Ok(home) => socket_path(&home, &app.config().identifier),
        Err(error) => return log::warn!("dx host: no home directory: {error}"),
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        match bind(&path).await {
            Ok(listener) => {
                log::info!("dx host: listening on {}", path.display());
                serve(listener, move |socket| {
                    app.state::<DxHostState>().add(socket)
                })
                .await;
            }
            Err(error) => log::warn!("dx host: cannot listen on {}: {error}", path.display()),
        }
    });
}

/// Relays messages until either end is gone. An empty message, which rpc never sends, tells the page that it has ended.
async fn relay(mut reader: Reader, on_message: Channel<InvokeResponseBody>) {
    while let Some(Ok(message)) = reader.next().await {
        match message {
            Message::Binary(data) if !data.is_empty() => {
                if on_message
                    .send(InvokeResponseBody::Raw(data.into()))
                    .is_err()
                {
                    return;
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
    let _ = on_message.send(InvokeResponseBody::Raw(Vec::new()));
}

/// Called by the page once its client services are ready, and again after every reload.
#[tauri::command]
pub fn dx_host_listen(
    state: State<'_, DxHostState>,
    on_connection: Channel<u32>,
) -> Result<(), String> {
    state
        .listen(on_connection)
        .map_err(|error| error.to_string())
}

/// Starts passing a connection's messages to the page.
#[tauri::command]
pub fn dx_host_accept<R: Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, DxHostState>,
    id: u32,
    on_message: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    let mut inner = state.lock();
    let connection = inner.connections.get_mut(&id).ok_or("no such connection")?;
    let reader = connection
        .reader
        .take()
        .ok_or("connection already accepted")?;
    connection.relay = Some(tauri::async_runtime::spawn(async move {
        relay(reader, on_message).await;
        app.state::<DxHostState>().remove(id);
    }));
    Ok(())
}

/// Sends one message to `dx`. The body is raw because a JSON array of bytes is several times the size.
#[tauri::command]
pub async fn dx_host_send(
    state: State<'_, DxHostState>,
    request: Request<'_>,
) -> Result<(), String> {
    let id = request
        .headers()
        .get(CONNECTION_HEADER)
        .and_then(|value| value.to_str().ok()?.parse().ok())
        .ok_or("no connection header")?;
    let body = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        // Tauri falls back to JSON where the webview cannot post a binary body.
        InvokeBody::Json(value) => {
            serde_json::from_value(value.clone()).map_err(|error| error.to_string())?
        }
    };
    let writer = state.writer(id).ok_or("connection is closed")?;
    let result = writer.lock().await.send(Message::Binary(body.into())).await;
    result.map_err(|error| error.to_string())
}

/// Ends a connection from the page's side.
#[tauri::command]
pub async fn dx_host_close(state: State<'_, DxHostState>, id: u32) -> Result<(), String> {
    if let Some(connection) = state.remove(id) {
        // Best effort: `dx` may be gone already.
        let _ = connection
            .writer
            .lock()
            .await
            .send(Message::Close(None))
            .await;
        if let Some(relay) = connection.relay {
            relay.abort();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    const TIMEOUT: Duration = Duration::from_secs(5);

    /// A socket in a directory of its own, removed with the test.
    struct TempSocket(PathBuf);

    impl TempSocket {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("dx-host-{}-{name}", std::process::id()));
            Self(dir.join("run/composer.sock"))
        }
    }

    impl Drop for TempSocket {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(self.0.ancestors().nth(2).expect("two parents"));
        }
    }

    async fn dial(path: &Path) -> WebSocketStream<UnixStream> {
        let stream = UnixStream::connect(path).await.expect("connect");
        let (socket, _) =
            tokio_tungstenite::client_async("ws://localhost/.well-known/dx-host?role=cli", stream)
                .await
                .expect("handshake");
        socket
    }

    /// A page's channel, whose messages arrive in the receiver.
    fn page_channel<T>() -> (Channel<T>, mpsc::Receiver<InvokeResponseBody>) {
        let (sender, receiver) = mpsc::channel();
        let channel = Channel::new(move |body| {
            let _ = sender.send(body);
            Ok(())
        });
        (channel, receiver)
    }

    fn raw(body: InvokeResponseBody) -> Vec<u8> {
        match body {
            InvokeResponseBody::Raw(bytes) => bytes,
            InvokeResponseBody::Json(json) => json.into_bytes(),
        }
    }

    #[test]
    fn names_the_socket_dx_looks_for() {
        assert_eq!(
            socket_path(Path::new("/home/user"), "org.dxos.composer"),
            Path::new("/home/user/.local/state/dx/run/composer-local.sock"),
        );
    }

    #[tokio::test]
    async fn binds_a_private_socket_and_replaces_a_stale_one() {
        let socket = TempSocket::new("bind");
        let listener = bind(&socket.0).await.expect("bind");
        let dir = socket.0.parent().expect("parent");
        assert_eq!(
            std::fs::metadata(dir)
                .expect("metadata")
                .permissions()
                .mode()
                & 0o777,
            0o700
        );

        let taken = bind(&socket.0).await.expect_err("in use");
        assert_eq!(taken.kind(), io::ErrorKind::AddrInUse);

        // Dropping the listener leaves the file, as a crash does.
        drop(listener);
        assert!(socket.0.exists());
        bind(&socket.0).await.expect("bind over a stale socket");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn relays_messages_between_dx_and_the_page() {
        let socket = TempSocket::new("relay");
        let state = Arc::new(DxHostState::default());
        let listener = bind(&socket.0).await.expect("bind");
        let server = tokio::spawn(serve(listener, {
            let state = state.clone();
            move |socket| state.add(socket)
        }));

        // `dx` connects and speaks before the page is up.
        let mut dx = dial(&socket.0).await;
        dx.send(Message::binary(vec![1, 2, 3])).await.expect("send");
        while state.lock().connections.is_empty() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }

        let (page, announced) = page_channel::<u32>();
        state.listen(page).expect("listen");
        assert_eq!(
            raw(announced.recv_timeout(TIMEOUT).expect("announced")),
            b"0"
        );

        let reader = state
            .lock()
            .connections
            .get_mut(&0)
            .and_then(|connection| connection.reader.take());
        let (channel, received) = page_channel::<InvokeResponseBody>();
        let task = tokio::spawn(relay(reader.expect("reader"), channel));
        assert_eq!(
            raw(received.recv_timeout(TIMEOUT).expect("message")),
            [1, 2, 3]
        );

        let writer = state.writer(0).expect("writer");
        writer
            .lock()
            .await
            .send(Message::binary(vec![4, 5]))
            .await
            .expect("reply");
        assert_eq!(
            dx.next()
                .await
                .expect("reply")
                .expect("message")
                .into_data()
                .as_ref(),
            [4, 5]
        );

        dx.close(None).await.expect("close");
        assert!(raw(received.recv_timeout(TIMEOUT).expect("end")).is_empty());
        task.await.expect("relay");
        server.abort();
    }

    #[tokio::test]
    async fn a_reloaded_page_drops_the_connections_of_the_last_one() {
        let socket = TempSocket::new("reload");
        let state = Arc::new(DxHostState::default());
        let listener = bind(&socket.0).await.expect("bind");
        let server = tokio::spawn(serve(listener, {
            let state = state.clone();
            move |socket| state.add(socket)
        }));

        let _served = dial(&socket.0).await;
        let _waiting = dial(&socket.0).await;
        while state.lock().connections.len() < 2 {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        state
            .lock()
            .connections
            .get_mut(&0)
            .expect("connection")
            .reader
            .take();

        let (page, announced) = page_channel::<u32>();
        state.listen(page).expect("listen");
        assert_eq!(
            raw(announced.recv_timeout(TIMEOUT).expect("announced")),
            b"1"
        );
        assert_eq!(
            state.lock().connections.keys().copied().collect::<Vec<_>>(),
            [1]
        );
        server.abort();
    }
}
