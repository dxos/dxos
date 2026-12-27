//! Composer Tauri application entry point.

#[cfg(target_os = "ios")]
mod audio_input;
mod asset_cache;
pub mod channel;
#[cfg(all(desktop, unix))]
mod dx_host;
#[cfg(desktop)]
mod exit_guard;
#[cfg(desktop)]
mod last_url;
#[cfg(desktop)]
mod oauth;
#[cfg(desktop)]
mod window_state;
#[cfg(all(desktop, unix))]
mod xattr_cmd;
#[cfg(target_os = "macos")]
mod menubar;
#[cfg(any(target_os = "macos", target_os = "ios"))]
mod passkey;
#[cfg(target_os = "macos")]
mod spotlight;
mod web_process;
#[cfg(target_os = "linux")]
mod webkit_features;

#[cfg(desktop)]
use oauth::OAuthServerState;
#[cfg(desktop)]
use window_state::WindowState;

const MAIN_WINDOW_LABEL: &str = "main";

/// A bare WKWebView omits `Version/… Safari/…` from its user agent, and mediasoup-client (inside Cloudflare RealtimeKit)
/// picks its WebRTC handler from it, so calls fail with "device not supported". Safari 18 is the WebKit of the oldest
/// macOS the app supports; Safari itself freezes the OS version at 10_15_7.
#[cfg(target_os = "macos")]
const SAFARI_USER_AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

#[cfg(target_os = "macos")]
static RELOAD_ON_FOCUS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Port the desktop webview loads the app from: the Vite dev server in development, and in release the
/// asset-server port this build's release channel owns.
#[cfg(desktop)]
pub fn webview_port(identifier: &str) -> u16 {
    if cfg!(debug_assertions) {
        channel::DEV_SERVER_PORT
    } else {
        channel::ReleaseChannel::from_identifier(identifier).localhost_port()
    }
}

/// Root of the app the desktop webview loads.
#[cfg(desktop)]
fn app_root_url(identifier: &str) -> tauri::Url {
    format!("http://localhost:{}", webview_port(identifier)).parse().expect("app root URL is valid")
}

/// Whether the asset server can still claim this channel's port. `tauri-plugin-localhost` only panics
/// on a background thread when its bind fails, leaving the webview to load whatever else answers there
/// — so the port is probed before the plugin is registered rather than after it has failed.
///
/// Every address `localhost` resolves to has to be free, not merely the first: the plugin binds whichever
/// one it reaches first while the webview resolves the name itself, so a port held on the other address
/// family would still hand the window foreign content.
#[cfg(all(not(debug_assertions), desktop))]
fn port_available(port: u16) -> bool {
    use std::net::{TcpListener, ToSocketAddrs};

    match ("localhost", port).to_socket_addrs() {
        Ok(addresses) => addresses.into_iter().all(|address| TcpListener::bind(address).is_ok()),
        // A resolver failure is no evidence the port is taken; leave the verdict to the plugin's own bind.
        Err(_) => true,
    }
}

/// Navigates a webview whose WebContent process died back to its page. `reload()` would run as a
/// back/forward load that accepts stale cached HTML, and wry's `url()` unwraps `WKWebView.URL`, which can
/// be nil once the process is gone, so that case falls back to the app root.
#[cfg(target_os = "macos")]
fn recover_webview<R: tauri::Runtime>(webview: &tauri::Webview<R>) -> tauri::Result<()> {
    use tauri::Manager;

    let current = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| webview.url()))
        .ok()
        .and_then(Result::ok);
    let url = match current {
        Some(url) => url,
        None => app_root_url(&webview.app_handle().config().identifier),
    };
    webview.navigate(url)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    web_process::mark_host_start();

    // Installed before anything can panic; the message reaches the log once `setup` has registered it.
    let default_panic_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log::error!("panic: {info}");
        default_panic_hook(info);
    }));

    // `tauri.conf.json` is compiled in, so the identifier here is the one `.github/actions/cn-config`
    // rewrote for this channel — the only thing a running build knows about which channel it is.
    let context = tauri::generate_context!();

    // App data and WebKit storage are keyed by the identifier, so an automation build under a shipped
    // channel's identifier would drive that channel's real profile.
    #[cfg(feature = "webdriver")]
    assert_eq!(
        channel::ReleaseChannel::from_identifier(&context.config().identifier),
        channel::ReleaseChannel::Test,
        "the webdriver feature needs the test identifier (`--config src-tauri/tauri.test.conf.json`), not {}",
        context.config().identifier,
    );

    #[cfg(all(not(debug_assertions), desktop))]
    let release_channel = channel::ReleaseChannel::from_identifier(&context.config().identifier);
    #[cfg(all(not(debug_assertions), desktop))]
    let localhost_port = release_channel.localhost_port();
    #[cfg(all(not(debug_assertions), desktop))]
    let port_taken = !port_available(localhost_port);

    #[cfg(target_os = "macos")]
    let native_passkeys = passkey::available(&context.config().identifier);
    #[cfg(target_os = "ios")]
    let native_passkeys = passkey::ios::bridge::available();

    let builder = tauri::Builder::default()
        .manage(asset_cache::AssetCacheState::default())
        // Custom URI scheme: serves cached third-party plugin assets so plugins keep
        // working offline. Same scheme on desktop and mobile to share Rust code.
        .register_asynchronous_uri_scheme_protocol(asset_cache::URI_SCHEME, |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                let response = asset_cache::handle_uri(&app, &request);
                responder.respond(response);
            });
        });

    // Serve bundled assets via localhost plugin on desktop only (needed for SharedWorker support).
    // Mobile uses Tauri's default asset protocol instead.
    #[cfg(all(not(debug_assertions), desktop))]
    let builder = if port_taken {
        builder
    } else {
        builder.plugin(
            tauri_plugin_localhost::Builder::new(localhost_port)
                // `no-cache` still lets WebKit store the page, and a crash reload serves it stale (an older
                // build whose chunks this binary answers with index.html). No validators are sent, so no
                // load reuses the cache today.
                .on_request(|_request, response| response.add_header("Cache-Control", "no-store"))
                .build(),
        )
    };

    // Listens on `TAURI_WEBDRIVER_PORT` (default 4445) on loopback.
    #[cfg(feature = "webdriver")]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());

    // Only include updater plugin for non-mobile targets.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // Meeting detection and system-audio capture for plugin-meeting-recorder.
        .plugin(tauri_plugin_meeting_capture::init());

    // Initialize tauri-nspanel plugin for macOS spotlight panel.
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_nspanel::init());

    #[cfg(any(target_os = "macos", target_os = "ios"))]
    let builder = builder.plugin(passkey::init(native_passkeys));

    // Unregistered, a stray `invoke` fails at once instead of opening a sheet that never returns.
    #[cfg(target_os = "macos")]
    let builder = if native_passkeys {
        builder.plugin(tauri_plugin_macos_passkey::init())
    } else {
        builder
    };

    // Initialize haptics plugin for mobile platforms.
    // Initialize web-auth plugin for mobile (ASWebAuthenticationSession on iOS, Custom Tabs on Android).
    #[cfg(mobile)]
    let builder = builder
        .plugin(tauri_plugin_haptics::init())
        .plugin(tauri_plugin_web_auth::init());

    // NOTE: iOS keyboard handling is done via KeyboardPlugin.swift which uses UIApplication.didBecomeActiveNotification
    // to find the WKWebView and initialize the KeyboardObserver. No Rust registration needed.

    // Configure plugins and spotlight shortcut.
    let builder = {
        let builder = builder
            .plugin(tauri_plugin_os::init())
            .plugin(tauri_plugin_opener::init())
            .plugin(tauri_plugin_shell::init())
            .plugin(tauri_plugin_deep_link::init())
            .plugin(tauri_plugin_dialog::init())
            .plugin(tauri_plugin_fs::init())
            .plugin(tauri_plugin_http::init());

        // Spotlight panel and global shortcut are macOS-only.
        #[cfg(target_os = "macos")]
        {
            use spotlight::{toggle_spotlight, SpotlightConfig};
            use tauri_plugin_global_shortcut::ShortcutState;

            let spotlight_config = SpotlightConfig::default();
            let config_for_shortcut = spotlight_config.clone();

            builder.plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_shortcuts([spotlight_config.shortcut.as_str()])
                    .unwrap()
                    .with_handler(move |app, _shortcut, event| {
                        if event.state == ShortcutState::Pressed {
                            if let Err(e) = toggle_spotlight(app, &config_for_shortcut) {
                                eprintln!("[spotlight] Error toggling spotlight: {}", e);
                            }
                        }
                    })
                    .build(),
            )
        }
        #[cfg(not(target_os = "macos"))]
        {
            builder
        }
    };

    // Configure invoke handler with platform-specific commands.
    #[cfg(desktop)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        asset_cache::cache_plugin_assets,
        asset_cache::evict_plugin,
        asset_cache::resolve_cached_url,
        asset_cache::list_cached_plugins,
        oauth::start_oauth_server,
        oauth::stop_oauth_server,
        oauth::get_oauth_result,
        oauth::get_oauth_recovery_result,
        oauth::initiate_oauth_flow,
        #[cfg(unix)]
        xattr_cmd::get_xattr,
        #[cfg(unix)]
        xattr_cmd::set_xattr,
        #[cfg(unix)]
        xattr_cmd::remove_xattr,
        #[cfg(unix)]
        dx_host::dx_host_listen,
        #[cfg(unix)]
        dx_host::dx_host_accept,
        #[cfg(unix)]
        dx_host::dx_host_send,
        #[cfg(unix)]
        dx_host::dx_host_close,
        #[cfg(target_os = "macos")]
        spotlight::hide_spotlight,
        web_process::take_web_process_terminations,
        exit_guard::defer_exit,
        exit_guard::confirm_exit,
        exit_guard::cancel_exit,
    ]);

    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        asset_cache::cache_plugin_assets,
        asset_cache::evict_plugin,
        asset_cache::resolve_cached_url,
        asset_cache::list_cached_plugins,
        #[cfg(target_os = "ios")]
        audio_input::list_audio_inputs,
        #[cfg(target_os = "ios")]
        audio_input::set_preferred_audio_input,
        #[cfg(target_os = "ios")]
        audio_input::start_microphone_bridge,
        #[cfg(target_os = "ios")]
        audio_input::stop_microphone_bridge,
        #[cfg(target_os = "ios")]
        passkey::ios::bridge::login_passkey,
        #[cfg(target_os = "ios")]
        passkey::ios::bridge::register_passkey,
        web_process::take_web_process_terminations,
    ]);

    #[cfg(desktop)]
    let builder = builder.manage(OAuthServerState::new());

    #[cfg(all(desktop, unix))]
    let builder = builder.manage(dx_host::DxHostState::default());

    // Tauri's default handler reloads unconditionally. WebKit kills WebContent under memory pressure
    // whatever the scheduling policy, so a hidden main window waits for focus rather than rebooting
    // into that pressure; on macOS 13, where `background_throttling` below is ignored, the hidden
    // reload would also run suspended.
    #[cfg(target_os = "macos")]
    let builder = builder.on_web_content_process_terminate(|webview| {
        let window = webview.window();
        let visible = window.is_visible().unwrap_or(true) && !window.is_minimized().unwrap_or(false);
        log::warn!("web process terminated ({}, visible={visible})", webview.label());
        web_process::record(webview.label(), visible);
        if webview.label() != MAIN_WINDOW_LABEL || visible {
            if let Err(error) = recover_webview(webview) {
                log::error!("reload after web process termination failed ({}): {error}", webview.label());
            }
        } else {
            log::warn!("main window web process terminated while hidden; reloading on next focus");
            RELOAD_ON_FOCUS.store(true, std::sync::atomic::Ordering::SeqCst);
        }
    });

    builder
        .setup(move |app| {
            // Every build logs, iOS included, since the host sees failures the page cannot report. The
            // default 40 KB single file would lose the failed session's record as soon as the app restarts.
            app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log::LevelFilter::Info)
                    .max_file_size(5_000_000)
                    .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                    .build(),
            )?;

            #[cfg(target_os = "macos")]
            if !native_passkeys {
                log::warn!(
                    "native passkeys disabled: the signed application identifier does not name {}",
                    app.config().identifier
                );
            }
            #[cfg(target_os = "ios")]
            if !native_passkeys {
                log::warn!("native passkeys disabled: the passkey bridge is not built into this app");
            }

            // Desktop: create window pointing at localhost plugin (production) or Vite dev server (dev).
            // SharedWorker requires HTTP origin, so desktop uses External URL.
            #[cfg(desktop)]
            {
                use tauri::WebviewWindowBuilder;

                // Something else already answers on this channel's port, so the window would render that
                // process's build as if it were ours. Report it and quit rather than create the window.
                #[cfg(not(debug_assertions))]
                if port_taken {
                    let message = format!(
                        "Composer's {} channel serves its app from port {}, which another program is already using — most often a second copy of Composer that is still running.\n\nQuit it and open Composer again.",
                        release_channel.label(),
                        localhost_port,
                    );
                    log::error!("{}", message);
                    eprintln!("[composer] {}", message);

                    // `blocking_show` deadlocks on the main thread, and the dialog is the only UI this
                    // failure has — no window is created.
                    let handle = app.handle().clone();
                    std::thread::spawn(move || {
                        use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
                        handle
                            .dialog()
                            .message(message)
                            .title("Composer cannot start")
                            .kind(MessageDialogKind::Error)
                            .blocking_show();
                        handle.exit(1);
                    });

                    return Ok(());
                }

                // Not in an automation build, which must not offer its throwaway profile to the user's `dx`.
                #[cfg(all(unix, not(feature = "webdriver")))]
                dx_host::start(app.handle());

                let root = app_root_url(&app.config().identifier);
                let url = last_url::initial_url(app.handle(), root.clone());
                let window_builder = WebviewWindowBuilder::new(app, MAIN_WINDOW_LABEL, tauri::WebviewUrl::External(url))
                    .title("Composer")
                    .inner_size(1600.0, 1200.0)
                    .resizable(true)
                    .fullscreen(false);
                // The overlay title bar is an NSWindow style; the builder has no such methods elsewhere.
                #[cfg(target_os = "macos")]
                let window_builder = window_builder
                    .hidden_title(true)
                    .title_bar_style(tauri::TitleBarStyle::Overlay)
                    .user_agent(SAFARI_USER_AGENT);
                // An unbundled binary shares WebKit's container (named after the executable) with every other
                // one, so an automation build keeps its web storage in a store of its own that a reset can
                // delete: `WebsiteDataStore/6175746f-6375-6500-0000-000000000001` there.
                #[cfg(all(feature = "webdriver", target_os = "macos"))]
                let window_builder = window_builder.data_store_identifier([
                    0x61, 0x75, 0x74, 0x6f, 0x63, 0x75, 0x65, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
                ]);
                // `TAURI_WEBDRIVER_PROXY` (an `http://host:port` CONNECT proxy) carries all of the webview's traffic, so a
                // driver can keep a take off the network.
                #[cfg(all(feature = "webdriver", target_os = "macos"))]
                let window_builder = match std::env::var("TAURI_WEBDRIVER_PROXY") {
                    Ok(proxy) => window_builder.proxy_url(proxy.parse().expect("TAURI_WEBDRIVER_PROXY is a URL")),
                    Err(_) => window_builder,
                };
                // `TAURI_WEBDRIVER_SPACE` names the Space (a SkyLight managed space id) the window opens on, so a
                // driven take never lands on whichever desktop the user is looking at: hidden until it has moved there.
                #[cfg(all(feature = "webdriver", target_os = "macos"))]
                let space = std::env::var("TAURI_WEBDRIVER_SPACE")
                    .ok()
                    .map(|space| space.parse::<u64>().expect("TAURI_WEBDRIVER_SPACE is a space id"));
                #[cfg(all(feature = "webdriver", target_os = "macos"))]
                let window_builder = window_builder.visible(space.is_none());
                // `TAURI_WEBDRIVER_INIT_SCRIPT` names a script that runs before the page's own, e.g. a probe that has
                // to be installed before the bundle loads.
                #[cfg(feature = "webdriver")]
                let window_builder = match std::env::var("TAURI_WEBDRIVER_INIT_SCRIPT") {
                    Ok(path) => window_builder.initialization_script(
                        std::fs::read_to_string(&path).expect("TAURI_WEBDRIVER_INIT_SCRIPT is a readable file"),
                    ),
                    Err(_) => window_builder,
                };
                let main_window = window_builder
                    // Disable the native drag-drop handler so HTML5 drag events (dragover, dragenter, drop)
                    // reach page JavaScript. Without this, WKWebView's NSDraggingDestination intercepts
                    // all drag events after dragstart, breaking pragmatic-drag-and-drop drop targets.
                    // Tradeoff: native file drop from Finder into the webview is disabled for now.
                    .disable_drag_drop_handler()
                    // The default WKInactiveSchedulingPolicy suspends, then terminates, the WebContent
                    // process of a hidden (Cmd+H) window. `Disabled` = WKInactiveSchedulingPolicyNone;
                    // macOS 14+/iOS 17+, ignored elsewhere.
                    // TODO(wittjosiah): Support suspension instead of opting out of it. Opting out trades
                    // battery for the app not crashing, which is the right trade today, but a hidden app
                    // should be able to suspend and resume cleanly: `Throttle` or the default policy, with
                    // the app surviving the reload and the workers reconnecting.
                    .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
                    .devtools(true)
                    .build()?;

                // A covered window otherwise stops rendering and reports itself hidden, which stalls a driven
                // take whenever another window is in front. WKWebView SPI; skipped where WebKit lacks it.
                #[cfg(all(feature = "webdriver", target_os = "macos"))]
                main_window.with_webview(|webview| unsafe {
                    use std::ffi::{c_char, c_void};
                    extern "C" {
                        fn sel_registerName(name: *const c_char) -> *const c_void;
                        fn objc_msgSend();
                    }
                    let view = webview.inner();
                    let responds: unsafe extern "C" fn(*mut c_void, *const c_void, *const c_void) -> bool =
                        std::mem::transmute(objc_msgSend as *const ());
                    let set: unsafe extern "C" fn(*mut c_void, *const c_void, bool) =
                        std::mem::transmute(objc_msgSend as *const ());
                    let selector = sel_registerName(c"_setWindowOcclusionDetectionEnabled:".as_ptr());
                    if responds(view, sel_registerName(c"respondsToSelector:".as_ptr()), selector) {
                        set(view, selector, false);
                    }
                })?;

                // Before anything runs in the page: the client opens its storage during boot.
                #[cfg(target_os = "linux")]
                main_window.with_webview(|webview| {
                    use webkit2gtk::WebViewExt;
                    let view = webview.inner();
                    webkit_features::enable(&view);
                    // Through WebKit, not `navigate`, which dispatches to this (main) thread and would wait on itself.
                    view.reload();
                    // Tauri's termination hook is macOS-only; without this a dead WebContent process freezes the window.
                    const COOLDOWN: std::time::Duration = std::time::Duration::from_secs(60);
                    let last_reload = std::rc::Rc::new(std::cell::Cell::new(None::<std::time::Instant>));
                    view.connect_web_process_terminated(move |view, reason| {
                        web_process::record(MAIN_WINDOW_LABEL, true);
                        // At most one reload a minute: a page that dies straight after its reload would crash-loop.
                        let wait = last_reload.get().map_or(std::time::Duration::ZERO, |at| COOLDOWN.saturating_sub(at.elapsed()));
                        log::warn!("web process terminated ({reason:?}); reloading in {}s", wait.as_secs());
                        let (view, last_reload) = (view.clone(), last_reload.clone());
                        glib::timeout_add_local_once(wait, move || {
                            last_reload.set(Some(std::time::Instant::now()));
                            view.reload();
                        });
                    });
                })?;

                if let Some(saved_state) = WindowState::load(&app.handle()) {
                    if let Err(e) = saved_state.apply_to_window(&main_window) {
                        log::warn!("Failed to restore window state: {}", e);
                    }
                }
                window_state::setup_window_state_tracking(&main_window);

                // After the restore, which could otherwise carry the window onto another display's Space.
                #[cfg(all(feature = "webdriver", target_os = "macos"))]
                if let Some(space) = space {
                    move_to_space(&main_window, space)?;
                    main_window.show()?;
                }

                // Saved on blur as well as close, so a crash or force quit still reopens a recent page.
                {
                    let window = main_window.clone();
                    main_window.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Focused(false)) {
                            last_url::save(&window, &root);
                        }
                    });
                }

                // Closing the window ends the page and then the app, so the page is asked first, as on the tray's Quit.
                {
                    let window = main_window.clone();
                    main_window.on_window_event(move |event| {
                        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                            use tauri::Manager;
                            if exit_guard::on_exit_requested(window.app_handle(), MAIN_WINDOW_LABEL) {
                                api.prevent_close();
                            }
                        }
                    });
                }

                #[cfg(target_os = "macos")]
                {
                    let window = main_window.clone();
                    main_window.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::Focused(true))
                            && RELOAD_ON_FOCUS.swap(false, std::sync::atomic::Ordering::SeqCst)
                        {
                            if let Err(error) = recover_webview(AsRef::<tauri::Webview<_>>::as_ref(&window)) {
                                log::error!("deferred reload after web process termination failed: {error}");
                            }
                        }
                    });
                }
            }

            // Mobile: create window using Tauri's default asset protocol.
            // No localhost plugin needed — single window with main thread coordinator.
            #[cfg(mobile)]
            {
                use tauri::WebviewWindowBuilder;
                let _main_window = WebviewWindowBuilder::new(app, MAIN_WINDOW_LABEL, tauri::WebviewUrl::App("index.html".into()))
                    // Same rationale as the desktop window above: WKWebView suspends, then
                    // terminates, the WebContent process of a hidden/backgrounded view.
                    // `Disabled` = WKInactiveSchedulingPolicyNone, iOS 17+, ignored elsewhere.
                    .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
                    .build()?;
            }

            #[cfg(target_os = "macos")]
            {
                let handle = app.handle().clone();
                exit_guard::guard_terminate(move || hold_exit(&handle));
            }

            // Initialize menu bar (macOS only).
            #[cfg(target_os = "macos")]
            {
                let spotlight_config = spotlight::SpotlightConfig::default();
                if let Err(e) = menubar::init_menubar(app.handle(), spotlight_config) {
                    log::error!("Failed to initialize menu bar: {}", e);
                }
            }

            Ok(())
        })
        .build(context)
        .expect("error while building tauri application")
        .run(|_app, _event| {
            // The tray's Quit and the updater's relaunch exit without closing the window first.
            #[cfg(desktop)]
            if let tauri::RunEvent::ExitRequested { api, .. } = _event {
                if hold_exit(_app) {
                    api.prevent_exit();
                }
            }
        });
}

/// Saves the page's URL and asks it about unsaved changes. Returns whether the exit must be prevented.
#[cfg(desktop)]
fn hold_exit(app: &tauri::AppHandle) -> bool {
    use tauri::Manager;

    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        last_url::save(&window, &app_root_url(&app.config().identifier));
    }
    exit_guard::on_exit_requested(app, MAIN_WINDOW_LABEL)
}

/// Moves the window to a Space through SkyLight SPI, which a process may use on its own windows, and fails unless it
/// is there: shown anywhere else, it would land on whichever Space the user is looking at.
#[cfg(all(feature = "webdriver", target_os = "macos"))]
fn move_to_space(window: &tauri::WebviewWindow, space: u64) -> anyhow::Result<()> {
    use core_foundation::{
        array::{CFArray, CFArrayRef},
        base::TCFType,
        number::CFNumber,
    };
    use std::ffi::{c_char, c_int, c_void};
    extern "C" {
        fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
        fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
        fn sel_registerName(name: *const c_char) -> *const c_void;
        fn objc_msgSend();
    }
    unsafe {
        let skylight = dlopen(c"/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight".as_ptr(), 2);
        anyhow::ensure!(!skylight.is_null(), "SkyLight is unavailable");
        let connection = dlsym(skylight, c"SLSMainConnectionID".as_ptr());
        let move_windows = dlsym(skylight, c"SLSMoveWindowsToManagedSpace".as_ptr());
        let copy_spaces = dlsym(skylight, c"SLSCopySpacesForWindows".as_ptr());
        anyhow::ensure!(
            !connection.is_null() && !move_windows.is_null() && !copy_spaces.is_null(),
            "SkyLight lacks the Space calls"
        );
        let connection: unsafe extern "C" fn() -> c_int = std::mem::transmute(connection);
        let move_windows: unsafe extern "C" fn(c_int, *const c_void, u64) = std::mem::transmute(move_windows);
        let copy_spaces: unsafe extern "C" fn(c_int, c_int, *const c_void) -> CFArrayRef =
            std::mem::transmute(copy_spaces);
        let window_number: unsafe extern "C" fn(*mut c_void, *const c_void) -> isize =
            std::mem::transmute(objc_msgSend as *const ());
        let number = window_number(window.ns_window()?, sel_registerName(c"windowNumber".as_ptr()));
        let windows = CFArray::from_CFTypes(&[CFNumber::from(number as i64)]);
        move_windows(connection(), windows.as_concrete_TypeRef() as *const c_void, space);
        // 0x7: every kind of Space the window is on.
        let found = copy_spaces(connection(), 0x7, windows.as_concrete_TypeRef() as *const c_void);
        anyhow::ensure!(!found.is_null(), "SkyLight reports no Spaces for the window");
        let found: Vec<i64> = CFArray::<CFNumber>::wrap_under_create_rule(found)
            .iter()
            .filter_map(|id| id.to_i64())
            .collect();
        anyhow::ensure!(found.contains(&(space as i64)), "the window is on Spaces {found:?}, not {space}");
    }
    Ok(())
}
