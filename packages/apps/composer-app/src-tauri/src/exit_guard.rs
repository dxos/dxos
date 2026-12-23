//! Holds an exit until the page has saved the changes only it holds.
//!
//! The page keeps edits in memory until the client worker writes them to disk, so an exit that does
//! not ask first can lose them. On an exit request (any Quit, closing the window, logout) the shell
//! holds the exit and emits [`EXIT_REQUESTED_EVENT`]; the page answers with `confirm_exit`, or with
//! `defer_exit` while it saves and then `confirm_exit` or `cancel_exit`. Every request has a
//! deadline — [`GRACE_PERIOD`] to answer, [`DEFER_LIMIT`] to finish once deferred — after which the
//! shell exits, so a page that died or hung can never make the app unquittable.
//!
//! On macOS, Cmd+Q, the app menu's and Dock's Quit and logout go through `NSApp terminate:`, which
//! tao ends without raising `ExitRequested`; the `terminate` module asks the same question there.
//! A force quit, a kill and a power loss give no notice, so nothing here can cover them.

use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime};

/// The event the page listens for.
pub const EXIT_REQUESTED_EVENT: &str = "composer://exit-requested";

/// How long the shell waits for the page to answer a request.
const GRACE_PERIOD: Duration = Duration::from_secs(3);
/// How long the shell waits for a page that is saving: past the page's own 30 s save timeout, so
/// only a page that stopped answering mid-save reaches it.
const DEFER_LIMIT: Duration = Duration::from_secs(35);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Idle,
    Asked(u64),
    Deferred(u64),
    Confirmed,
}

#[derive(Debug, PartialEq, Eq)]
enum Decision {
    /// Let the exit through.
    Exit,
    /// Hold the exit and ask the page, under this request id.
    Ask(u64),
    /// Hold the exit: the page is already answering an earlier request.
    Wait,
}

/// The answer to AppKit's `applicationShouldTerminate:`, as an `NSApplicationTerminateReply`.
#[cfg(target_os = "macos")]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(usize)]
enum TerminateReply {
    /// Drop this termination; the guard exits the app itself once the page confirms.
    Cancel = 0,
    Now = 1,
    /// Keep the termination waiting for `replyToApplicationShouldTerminate:`.
    Later = 2,
}

/// One exit request at a time, identified so a deadline outliving its request cannot end a later one.
struct ExitState {
    phase: Phase,
    last_id: u64,
    /// Whether AppKit is waiting for the outcome of a termination answered with `Later`.
    reply_owed: bool,
}

impl ExitState {
    const fn new() -> Self {
        Self {
            phase: Phase::Idle,
            last_id: 0,
            reply_owed: false,
        }
    }

    fn request(&mut self) -> Decision {
        match self.phase {
            Phase::Confirmed => Decision::Exit,
            Phase::Asked(_) | Phase::Deferred(_) => Decision::Wait,
            Phase::Idle => {
                self.last_id += 1;
                self.phase = Phase::Asked(self.last_id);
                Decision::Ask(self.last_id)
            }
        }
    }

    /// Returns the request whose deadline is now [`DEFER_LIMIT`].
    fn defer(&mut self) -> Option<u64> {
        let Phase::Asked(id) = self.phase else {
            return None;
        };
        self.phase = Phase::Deferred(id);
        Some(id)
    }

    /// Returns whether AppKit is owed the news. An exit already confirmed cannot be cancelled, and keeps
    /// its reply for [`leave`].
    fn cancel(&mut self) -> bool {
        if self.phase == Phase::Confirmed {
            return false;
        }
        self.phase = Phase::Idle;
        self.take_reply()
    }

    fn confirm(&mut self) {
        self.phase = Phase::Confirmed;
    }

    /// Answers a termination the guard does or does not hold. A quit is dropped, because AppKit runs a
    /// modal loop that ignores input while one waits; a logout waits, because dropping it cancels the
    /// logout for every app.
    #[cfg(target_os = "macos")]
    fn answer_terminate(&mut self, held: bool, session_ending: bool) -> TerminateReply {
        match (held, session_ending) {
            (false, _) => TerminateReply::Now,
            (true, false) => TerminateReply::Cancel,
            (true, true) => {
                self.reply_owed = true;
                TerminateReply::Later
            }
        }
    }

    /// Whether AppKit is owed a reply, which is then considered given.
    fn take_reply(&mut self) -> bool {
        std::mem::take(&mut self.reply_owed)
    }

    /// Whether request `id` is still waiting in the phase its deadline was set for; if so, it exits.
    fn expire(&mut self, id: u64, deferred: bool) -> bool {
        let waiting = if deferred {
            Phase::Deferred(id)
        } else {
            Phase::Asked(id)
        };
        if self.phase != waiting {
            return false;
        }
        self.phase = Phase::Confirmed;
        true
    }
}

static STATE: Mutex<ExitState> = Mutex::new(ExitState::new());

fn state() -> MutexGuard<'static, ExitState> {
    STATE
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Called on an exit or main-window close request. Returns whether it must be prevented.
pub fn on_exit_requested<R: Runtime>(app: &AppHandle<R>, window_label: &str) -> bool {
    let Some(window) = app.get_webview_window(window_label) else {
        return false;
    };
    let id = match state().request() {
        Decision::Exit => return false,
        Decision::Wait => return true,
        Decision::Ask(id) => id,
    };
    if let Err(error) = window.emit(EXIT_REQUESTED_EVENT, ()) {
        log::warn!("could not ask the page before exiting: {error}");
        state().confirm();
        return false;
    }
    expire_after(app, id, false, GRACE_PERIOD);
    true
}

fn expire_after<R: Runtime>(app: &AppHandle<R>, id: u64, deferred: bool, after: Duration) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(after);
        if state().expire(id, deferred) {
            log::warn!("page did not finish answering the exit request; exiting");
            leave(&app);
        }
    });
}

/// Ends the app, through the termination AppKit is holding if there is one.
fn leave<R: Runtime>(app: &AppHandle<R>) {
    if state().take_reply() {
        reply_to_terminate(app, true);
    } else {
        app.exit(0);
    }
}

#[cfg(target_os = "macos")]
use terminate::reply as reply_to_terminate;

/// Only macOS holds a termination open.
#[cfg(not(target_os = "macos"))]
fn reply_to_terminate<R: Runtime>(_app: &AppHandle<R>, _terminate: bool) {}

#[cfg(target_os = "macos")]
pub use terminate::install as guard_terminate;

/// Routes `NSApp terminate:` through the guard.
#[cfg(target_os = "macos")]
mod terminate {
    use std::ffi::CStr;
    use std::sync::OnceLock;

    use tauri::{AppHandle, Runtime};
    use tauri_nspanel::objc2::ffi::class_addMethod;
    use tauri_nspanel::objc2::rc::Retained;
    use tauri_nspanel::objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
    use tauri_nspanel::objc2::{class, msg_send, sel};

    use super::state;

    /// `kAEQuitReason`: set on the quit event of a logout, restart or shutdown, and on no other.
    const QUIT_REASON: u32 = u32::from_be_bytes(*b"why?");
    /// `NSApplicationTerminateReply applicationShouldTerminate:(NSApplication *)`.
    const TYPES: &CStr = c"Q@:@";

    static HOLD: OnceLock<Box<dyn Fn() -> bool + Send + Sync>> = OnceLock::new();

    /// Adds `applicationShouldTerminate:` to tao's app delegate, which leaves it out. `hold` returns
    /// whether the exit must be prevented. Must run on the main thread, once the delegate is set.
    pub fn install(hold: impl Fn() -> bool + Send + Sync + 'static) {
        if HOLD.set(Box::new(hold)).is_err() {
            return;
        }
        let added = unsafe {
            let app: Retained<AnyObject> = msg_send![class!(NSApplication), sharedApplication];
            let delegate: Option<Retained<AnyObject>> = msg_send![&*app, delegate];
            delegate.is_some_and(|delegate| {
                let class: *const AnyClass = delegate.class();
                let method: extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject) -> usize = should_terminate;
                let added = class_addMethod(
                    class.cast_mut(),
                    sel!(applicationShouldTerminate:),
                    std::mem::transmute::<_, Imp>(method),
                    TYPES.as_ptr(),
                );
                added.as_bool()
            })
        };
        if !added {
            log::error!("could not guard app termination: Cmd+Q and logout will not wait for unsaved changes");
        }
    }

    extern "C-unwind" fn should_terminate(_this: &AnyObject, _cmd: Sel, _sender: *mut AnyObject) -> usize {
        let held = HOLD.get().is_some_and(|hold| hold());
        let session_ending = is_session_ending();
        let reply = state().answer_terminate(held, session_ending);
        log::info!("termination requested (session ending: {session_ending}): {reply:?}");
        reply as usize
    }

    fn is_session_ending() -> bool {
        unsafe {
            let manager: Retained<AnyObject> = msg_send![class!(NSAppleEventManager), sharedAppleEventManager];
            let event: Option<Retained<AnyObject>> = msg_send![&*manager, currentAppleEvent];
            event.is_some_and(|event| {
                let reason: Option<Retained<AnyObject>> = msg_send![&*event, attributeDescriptorForKeyword: QUIT_REASON];
                reason.is_some()
            })
        }
    }

    /// Tells AppKit how the termination it is holding ends.
    pub fn reply<R: Runtime>(app: &AppHandle<R>, terminate: bool) {
        let result = app.run_on_main_thread(move || unsafe {
            let app: Retained<AnyObject> = msg_send![class!(NSApplication), sharedApplication];
            let _: () = msg_send![&*app, replyToApplicationShouldTerminate: Bool::new(terminate)];
        });
        if let Err(error) = result {
            log::error!("could not answer the pending termination: {error}");
        }
    }
}

/// The page is saving or asking the user; wait for its answer instead of the grace period.
#[tauri::command]
pub fn defer_exit<R: Runtime>(app: AppHandle<R>) {
    if let Some(id) = state().defer() {
        expire_after(&app, id, true, DEFER_LIMIT);
    }
}

/// The page has nothing left to lose: exit.
#[tauri::command]
pub fn confirm_exit<R: Runtime>(app: AppHandle<R>) {
    state().confirm();
    leave(&app);
}

/// The page could not save and the user stays: forget the request.
#[tauri::command]
pub fn cancel_exit<R: Runtime>(app: AppHandle<R>) {
    let reply_owed = state().cancel();
    if reply_owed {
        reply_to_terminate(&app, false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_unanswered_request_expires() {
        let mut state = ExitState::new();
        assert_eq!(state.request(), Decision::Ask(1));
        assert_eq!(state.request(), Decision::Wait);
        assert!(state.expire(1, false));
        assert_eq!(state.request(), Decision::Exit);
    }

    #[test]
    fn a_deferred_request_outlives_the_grace_period_but_not_its_limit() {
        let mut state = ExitState::new();
        assert_eq!(state.request(), Decision::Ask(1));
        assert_eq!(state.defer(), Some(1));
        assert!(!state.expire(1, false));
        assert!(state.expire(1, true));
    }

    #[test]
    fn a_cancelled_request_deadline_does_not_end_the_next_request() {
        let mut state = ExitState::new();
        assert_eq!(state.request(), Decision::Ask(1));
        assert_eq!(state.defer(), Some(1));
        state.cancel();
        assert_eq!(state.request(), Decision::Ask(2));
        assert!(!state.expire(1, false));
        assert!(!state.expire(1, true));
        assert!(state.expire(2, false));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_held_quit_is_dropped_and_owes_no_reply() {
        let mut state = ExitState::new();
        assert_eq!(state.answer_terminate(true, false), TerminateReply::Cancel);
        assert!(!state.take_reply());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_held_logout_waits_for_exactly_one_reply() {
        let mut state = ExitState::new();
        assert_eq!(state.answer_terminate(true, true), TerminateReply::Later);
        assert!(state.take_reply());
        assert!(!state.take_reply());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn cancelling_a_held_logout_takes_its_reply() {
        let mut state = ExitState::new();
        assert_eq!(state.request(), Decision::Ask(1));
        assert_eq!(state.answer_terminate(true, true), TerminateReply::Later);
        assert!(state.cancel());
        assert!(!state.take_reply());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_cancel_after_the_deadline_leaves_the_logout_its_reply() {
        let mut state = ExitState::new();
        assert_eq!(state.request(), Decision::Ask(1));
        assert_eq!(state.answer_terminate(true, true), TerminateReply::Later);
        assert!(state.expire(1, false));
        assert!(!state.cancel());
        assert!(state.take_reply());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_termination_the_guard_does_not_hold_goes_through() {
        let mut state = ExitState::new();
        assert_eq!(state.answer_terminate(false, true), TerminateReply::Now);
        assert_eq!(state.answer_terminate(false, false), TerminateReply::Now);
        assert!(!state.take_reply());
    }
}
