//
// Copyright 2024 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schedule from 'effect/Schedule';

import type * as Capabilities from '@dxos/app-framework/Capabilities';
import * as ToolkitAccount from '@dxos/app-toolkit/Account';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { SubscriptionList, type Trigger } from '@dxos/async';
import { type Client } from '@dxos/client';
import { type Credential, DeviceType, type Identity } from '@dxos/client/halo';
import { Context } from '@dxos/context';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as Account from '@dxos/plugin-client/Account';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import hero from '@dxos/plugin-onboarding/assets/hero.webp?url';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import * as HelpOperation from '@dxos/plugin-support/HelpOperation';
import { osTranslations } from '@dxos/ui-theme';

import { AUTHORIZING_DEVICE_DIALOG, WELCOME_SCREEN } from './constants.ts';
import { bindTestAccount } from './credentials/index.ts';
import { OnboardingNamespace } from './namespace.ts';
import { PendingAccountBind } from './pending-account-bind.ts';
import { PendingSpaceInvitation } from './pending-space-invitation.ts';
import {
  isInvalidRecoveryToken,
  isPageVisible,
  queryAllCredentials,
  removeQueryParamByValue,
  whenPageVisible,
} from './util.ts';

export type OnboardingManagerProps = {
  invokePromise: Capabilities.OperationInvoker['invokePromise'];
  client: Client;
  firstRun?: Trigger;
  hubUrl?: string;
  token?: string;
  recoverIdentity?: boolean;
  deviceInvitationCode?: string;
  spaceInvitationCode?: string;
  /**
   * Account invitation code redeemed during signup. Drives the new account-gated
   * flow: identity is created locally only after the code validates, then the
   * code + identity + email are bound to a Hub Account.
   */
  accountInvitationCode?: string;
  /** Email associated with the new account; required when accountInvitationCode is set. */
  email?: string;
  /** Holds a space invitation across the welcome gate; defaults to `localStorage`. */
  pendingSpaceInvitation?: PendingSpaceInvitation;
  /** Holds a test-email account bind until the hub admits it; defaults to `localStorage`. */
  pendingAccountBind?: PendingAccountBind;
};

/** Backs off between boot-time binds the hub did not admit; the hub limits logins to five a minute per IP. */
const BIND_RETRY = { schedule: Schedule.exponential('5 seconds', 2), times: 5 };

export class OnboardingManager {
  private readonly _ctx = new Context();
  private readonly _subscriptions = new SubscriptionList();
  private readonly _invokePromise: Capabilities.OperationInvoker['invokePromise'];
  private readonly _client: Client;
  private readonly _hubUrl?: string;
  private readonly _skipAuth: boolean;
  private readonly _token?: string;
  private readonly _recoverIdentity?: boolean;
  private readonly _deviceInvitationCode?: string;
  private readonly _spaceInvitationCode?: string;
  private readonly _accountInvitationCode?: string;
  private readonly _email?: string;
  private readonly _pendingSpaceInvitation: PendingSpaceInvitation;
  private readonly _pendingAccountBind: PendingAccountBind;
  /** The gate-passing bind in flight, shared so the welcome screen and the identity subscription close it once. */
  private _accountBind?: Promise<boolean>;
  /** Set while this page runs a test-email sign-up: only that page holds the welcome open for the bind. */
  private _holdsAccountBind = false;

  private _identity: Identity | null = null;
  /**
   * Set by {@link destroy}. `initialize` checks this at every `await` boundary
   * so it bails out instead of mutating state after the manager has been torn
   * down. Necessary because `OnboardingCapabilities.Onboarding` contributes the
   * manager synchronously and runs `initialize()` as a fire-and-forget
   * background side-effect — `destroy()` can fire while async work is still
   * in flight.
   */
  private _destroyed = false;

  constructor({
    invokePromise,
    client,
    hubUrl,
    token,
    recoverIdentity,
    deviceInvitationCode,
    spaceInvitationCode,
    accountInvitationCode,
    email,
    pendingSpaceInvitation = new PendingSpaceInvitation(),
    pendingAccountBind = new PendingAccountBind(),
  }: OnboardingManagerProps) {
    this._ctx.onDispose(() => this._subscriptions.clear());

    this._invokePromise = invokePromise;
    this._client = client;
    this._hubUrl = hubUrl;
    this._skipAuth = !this._hubUrl;
    this._token = token;
    this._recoverIdentity = recoverIdentity || false;
    this._deviceInvitationCode = deviceInvitationCode;
    this._spaceInvitationCode = spaceInvitationCode;
    this._accountInvitationCode = accountInvitationCode;
    this._email = email;
    this._pendingSpaceInvitation = pendingSpaceInvitation;
    this._pendingAccountBind = pendingAccountBind;

    this._identity = this._client.halo.identity.get();

    const subscription = this._client.halo.identity.subscribe((identity) => {
      if (this._destroyed) {
        return;
      }
      const wasNull = this._identity === null;
      this._identity = identity;

      // The gate is identity-presence: the moment a local identity exists, dismiss the welcome dialog.
      // A test-email sign-up on this page is the exception: it binds first, since an identity left unbound
      // cannot use the account-gated services and nothing else would bind it.
      if (identity && wasNull) {
        if (this._holdsAccountBind) {
          this._pendingAccountBind.assign(identity.did);
          void this.completeAccountBind();
        } else {
          void this._passGate();
        }
      }
    });
    // Bound closure: a detached `subscription.unsubscribe` loses its receiver and throws on dispose.
    this._subscriptions.add(() => subscription.unsubscribe());
  }

  async initialize(): Promise<void> {
    // Helper used between every async step so a `destroy()` issued mid-flight
    // (e.g. plugin reset, HMR) short-circuits before any state mutation. We
    // can't actually cancel the in-flight RPC, but bailing here prevents
    // post-destroy writes to `this._identity` and stops the cascade of
    // dependent steps.
    const aborted = () => this._destroyed;

    // Gate: a local identity grants access. Account binding / authed-services access
    // is checked separately on the profile page (where users without an account see
    // a "no edge access" warning + request-access form).
    if (this._identity) {
      // A device invitation targets a different identity, so accepting it requires deleting this
      // one; confirm via the reset dialog rather than dropping the invitation silently. Stop
      // here — no recovery/agent provisioning for an identity the user may be about to abandon.
      if (this._deviceInvitationCode !== undefined) {
        await this._confirmJoinNewIdentity();
        return;
      }
      // The page went away before the hub admitted a test-email bind: the gate is already open, so bind
      // quietly, before the agent is created, since EDGE refuses an identity without an account.
      const accountBound = this._pendingAccountBind.peek() === undefined ? undefined : this._retryPendingAccountBind();
      // For users who already have a local identity but a fresh `?email=...`
      // URL param: hand it to the redeem endpoint, which is idempotent (the
      // server may auto-bind, return a login token, or reject -- we swallow
      // failures since the resulting state is what we wanted).
      if (this._email && this._hubUrl) {
        await this._bindExistingIdentityIfPossible();
        if (aborted()) {
          return;
        }
      }
      // Automatically start join space flow if already authed.
      if (this._spaceInvitationCode) {
        await this._openJoinSpace(this._spaceInvitationCode);
        removeQueryParamByValue(this._spaceInvitationCode);
        if (aborted()) {
          return;
        }
      } else {
        // A magic-link or OAuth tab can create the identity before this manager exists.
        void this._claimHeldInvitation();
      }
      // Ensure that recovery credential is present.
      await this._setupRecovery();
      if (aborted()) {
        return;
      }
      await accountBound;
      if (aborted()) {
        return;
      }
      // Ensure that agent is present.
      await this._createAgent();
      return;
    } else if (!this._skipAuth && this._deviceInvitationCode === undefined) {
      // Redeemed once the user is through the gate (`_passGate`), whichever tab that happens in.
      if (this._spaceInvitationCode) {
        this._pendingSpaceInvitation.stash(this._spaceInvitationCode);
        removeQueryParamByValue(this._spaceInvitationCode);
      }
      // No identity yet: show welcome. Skipped when a device invitation is pending, since both dialog
      // updates then race through the operation layer and a welcome landing second hides the join.
      // A `?token=...` param means a magic-link redemption is about to run: show the "authorizing"
      // dialog instead of the login form, so the multi-second server + HALO-replication wait doesn't
      // look like a stuck login gate.
      if (this._token) {
        await this._showAuthorizingDevice();
      } else {
        await this._showWelcome();
      }
      if (aborted()) {
        return;
      }
    }

    if (this._deviceInvitationCode !== undefined) {
      // If device invitation code is present, open join identity flow.
      await this._openJoinIdentity();
    } else if (this._recoverIdentity) {
      // If recovery flag is present, open recover identity flow.
      await this._openRecoverIdentity();
    } else if (!this._identity && this._email && this._accountInvitationCode) {
      // URL-driven signup: `?accountInvitationCode=...&email=...`. The user
      // landed here from the invitation email; redeem the code with the
      // emailed address.
      if (await this._redeemAccountInvitation()) {
        await this._setupRecovery();
        await this._startHelp();
        await this._createAgent();
      }
    } else if (!this._identity && this._skipAuth) {
      await this._startFreshIdentity();
    } else if (!this._identity && this._token) {
      // Login flow: redeem the recovery token from `/account/login` to restore
      // the existing identity. Awaiting `_login()` lets HALO finish replicating
      // any pre-existing IdentityRecovery credentials before `_setupRecovery`
      // checks them, so we don't prompt a user who already has a passkey.
      const result = await this._login();
      if (result === 'ok') {
        await this._setupRecovery();
      } else {
        // Fall back to the login form rather than leaving the user on the "authorizing" dialog forever.
        await this._showLoginFailedToast(result);
        await this._showWelcome();
      }
    }
    if (aborted()) {
      return;
    }

    if (this._skipAuth && this._spaceInvitationCode) {
      // If skipping auth and a space invitation code is present, open join space flow.
      await this._openJoinSpace(this._spaceInvitationCode);
      removeQueryParamByValue(this._spaceInvitationCode);
    }
  }

  /**
   * Picks up after the local identity was deleted in place. A plain logout (no `target`) lands where a
   * first run does — the welcome screen, or a fresh identity where auth is disabled; a `target` means
   * the caller already opened the join or recovery flow that brings the next identity in.
   */
  async onIdentityDeleted({ target }: { target?: string } = {}): Promise<void> {
    // Otherwise the next identity, however it arrives, would be bound to this email.
    this._pendingAccountBind.clear();
    if (this._destroyed || target !== undefined) {
      return;
    }
    if (this._skipAuth) {
      await this._startFreshIdentity();
    } else {
      await this._showWelcome();
    }
  }

  /** Holds `email` for binding to the identity about to be created (the test-email sign-up). */
  holdAccountBind(email: string): void {
    if (!this._hubUrl) {
      return;
    }
    this._holdsAccountBind = true;
    this._pendingAccountBind.stash({ email, hubUrl: this._hubUrl });
    const identity = this._client.halo.identity.get();
    if (identity) {
      this._pendingAccountBind.assign(identity.did);
    }
  }

  /** Drops a held bind whose identity was never created; one that exists still needs binding. */
  dropAccountBind(): void {
    this._holdsAccountBind = false;
    if (!this._client.halo.identity.get()) {
      this._pendingAccountBind.clear();
    }
  }

  /**
   * Binds the held email to the local identity and, once the hub admits it, lets the user through the welcome
   * gate. Resolves true when nothing is left to bind, false while the hub has not admitted the identity.
   */
  completeAccountBind(): Promise<boolean> {
    this._accountBind ??= (async () => {
      const outcome = await this._bindPendingAccount();
      // Nothing held means an earlier bind already admitted the identity and passed the gate.
      if (outcome === 'admitted' && !this._destroyed) {
        this._holdsAccountBind = false;
        await this._passGate();
      }
      return outcome !== 'failed';
    })().finally(() => {
      this._accountBind = undefined;
    });
    return this._accountBind;
  }

  async destroy(): Promise<void> {
    this._destroyed = true;
    await this._ctx.dispose();
  }

  /** Binds a held sign-up, retrying with backoff while the hub does not admit it and the page stays open. */
  private async _retryPendingAccountBind(): Promise<void> {
    const bind = Effect.promise(() => this._bindPendingAccount()).pipe(
      Effect.flatMap((outcome) => (outcome === 'failed' ? Effect.fail(outcome) : Effect.void)),
      Effect.retry(BIND_RETRY),
    );
    const exit = await Effect.runPromiseExit(bind, { signal: this._ctx.signal });
    if (Exit.isFailure(exit) && !Exit.hasInterrupts(exit)) {
      log.warn('hub did not admit the account bind; holding it for the next start');
    }
  }

  /**
   * Clears the held sign-up only once the hub admits the identity, so a later boot retries any other outcome. A held
   * sign-up for another hub or identity, or one whose identity was never recorded, is dropped: binding it would hand
   * the email to an identity the sign-up did not create.
   */
  private async _bindPendingAccount(): Promise<'admitted' | 'none' | 'failed'> {
    const held = this._pendingAccountBind.peek();
    if (held === undefined) {
      return 'none';
    }
    const identity = this._client.halo.identity.get();
    if (!identity || !this._hubUrl) {
      return 'failed';
    }
    // This page's own sign-up may not have recorded its identity yet; any other held sign-up must name it.
    const heldIdentityDid = held.identityDid ?? (this._holdsAccountBind ? identity.did : undefined);
    if (held.hubUrl !== this._hubUrl || heldIdentityDid !== identity.did) {
      log.info('dropping an account bind held for another identity or hub');
      this._pendingAccountBind.clear();
      return 'none';
    }
    const email = held.email;
    try {
      const admitted = await bindTestAccount({ hub: ToolkitAccount.createHubClient(this._hubUrl), email, identity });
      if (!admitted) {
        log.warn('hub did not admit the account bind; holding it for retry');
        return 'failed';
      }
      this._pendingAccountBind.clear();
      return 'admitted';
    } catch (error) {
      log.warn('account bind failed; holding it for retry', { error });
      return 'failed';
    }
  }

  private async _queryRecoveryCredentials(): Promise<Credential[]> {
    const credentials = await queryAllCredentials(this._client);
    return credentials.filter((credential) =>
      credential.subject?.assertion?.typeUrl.endsWith('dxos.halo.credentials.IdentityRecovery'),
    );
  }

  private async _setupRecovery(): Promise<void> {
    const credentials = await this._queryRecoveryCredentials();
    if (this._skipAuth || credentials.length > 0) {
      return;
    }

    await this._invokePromise(LayoutOperation.AddToast, {
      id: 'passkey-setup-toast',
      title: ['passkey-setup-toast.title', { ns: OnboardingNamespace.key }],
      description: ['passkey-setup-toast.description', { ns: OnboardingNamespace.key }],
      duration: Infinity,
      icon: 'ph--key--regular',
      closeLabel: ['close.label', { ns: osTranslations }],
      actionLabel: ['passkey-setup-toast-action.label', { ns: OnboardingNamespace.key }],
      actionAlt: ['passkey-setup-toast-action.alt', { ns: OnboardingNamespace.key }],
      onAction: async () => {
        await this._invokePromise(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(Account.id) });
        await this._invokePromise(LayoutOperation.Open, {
          subject: [GraphPath.getSpacePath(Account.id, Account.Security)],
        });
      },
    });
  }

  /** `invokePromise` resolves with `{ error }` rather than rejecting, so the result must be
   * inspected or a failed redemption is silently swallowed. */
  private async _login(): Promise<'ok' | 'invalid-token' | 'failed'> {
    invariant(this._token);
    const { error } = await this._invokePromise(ClientOperation.RedeemToken, { token: this._token });
    removeQueryParamByValue(this._token);
    removeQueryParamByValue('login');
    if (error) {
      log.warn('token redemption failed', { error });
      return isInvalidRecoveryToken(error) ? 'invalid-token' : 'failed';
    }
    return 'ok';
  }

  /**
   * Redeem an invitation code via `/account/invitation-code/redeem`. Create a
   * fresh local identity and bind it. Account restoration is intentionally not
   * supported on this path -- magic-link login (`/account/login`) handles
   * recovery for real emails, and test emails are always fresh (no restore).
   *
   * Resolves false when the signup did not complete — the email already has an
   * account (the welcome dialog stays open so the user can log in instead), the
   * probe was inconclusive, or identity creation / redemption failed; in the latter
   * cases the URL params are left intact so a reload retries the signup.
   */
  private async _redeemAccountInvitation(): Promise<boolean> {
    invariant(this._email);
    invariant(this._hubUrl, 'hubUrl required for redemption');

    const { _email: email, _accountInvitationCode: code } = this;
    const ensureIdentity = Effect.gen({ self: this }, function* () {
      yield* Effect.tryPromise(() => this._createIdentity());
      invariant(this._identity, 'identity should exist after create');
      return this._identity;
    });

    // Errors are mapped inside the Effect — `runPromise` rejects with a FiberFailure, so the
    // typed errors are not matchable from a catch block. The catch-all matters: `initialize()` is a
    // fire-and-forget background side-effect, so a rejection here would vanish unhandled.
    const outcome = await EffectEx.runPromise(
      ToolkitAccount.signUpWithEmail({
        hub: ToolkitAccount.createHubClient(this._hubUrl),
        email,
        code,
        ensureIdentity,
      }).pipe(
        Effect.map(() => 'redeemed' as const),
        Effect.catchTag('EmailProbeUnavailableError', () => Effect.succeed('probe-unavailable' as const)),
        Effect.catchTag('EmailAlreadyRegisteredError', () => Effect.succeed('email-registered' as const)),
        Effect.catch((error) =>
          Effect.sync(() => {
            log.warn('signup failed; leaving signup params for retry', {
              error: ToolkitAccount.accountErrorType(error) ?? String(error),
            });
            return 'failed' as const;
          }),
        ),
      ),
    );
    if (outcome === 'probe-unavailable' || outcome === 'failed') {
      log.warn('could not complete signup; leaving signup params for retry');
      return false;
    }
    if (outcome === 'email-registered') {
      log.info('signup email already registered; awaiting login');
      code && removeQueryParamByValue(code);
      removeQueryParamByValue(email);
      return false;
    }

    code && removeQueryParamByValue(code);
    removeQueryParamByValue(email);
    return true;
  }

  /**
   * Hand an already-existing local identity + a freshly-arrived email to the
   * redeem endpoint. Idempotent: if the server can't bind for whatever reason
   * we swallow the error since the resulting state is what we wanted.
   */
  private async _bindExistingIdentityIfPossible(): Promise<void> {
    invariant(this._email);
    invariant(this._identity);
    invariant(this._hubUrl);

    await EffectEx.runPromise(
      ToolkitAccount.redeemAccessCode({
        hub: ToolkitAccount.createHubClient(this._hubUrl),
        identity: this._identity,
        email: this._email,
        code: this._accountInvitationCode,
      }).pipe(
        Effect.catch((err) =>
          Effect.sync(() => {
            log.info('skipped binding existing identity', {
              error: ToolkitAccount.accountErrorType(err) ?? err.message,
            });
          }),
        ),
      ),
    );
    removeQueryParamByValue(this._email);
  }

  private async _showWelcome(): Promise<void> {
    // NOTE: Active parts cannot contain '/' characters currently.
    await this._invokePromise(LayoutOperation.UpdateDialog, {
      subject: WELCOME_SCREEN,
      type: 'alert',
      // Styled here rather than in the welcome screen: this manager runs in every tab to decide
      // whether onboarding is needed, and importing the screen for its styling would put the whole
      // onboarding UI in the resident set.
      overlayClasses: 'dark bg-neutral-950! bg-no-repeat bg-center',
      overlayStyle: { backgroundImage: `url(${hero})` },
    });
  }

  private async _closeWelcome(): Promise<void> {
    await this._invokePromise(LayoutOperation.UpdateDialog, { state: false });
  }

  private async _passGate(): Promise<void> {
    await this._closeWelcome();
    await this._claimHeldInvitation();
  }

  /**
   * Opens the join dialog for a space invitation opened behind the gate. Every open tab shares the identity, so a
   * hidden tab leaves the invitation to the one the user is looking at, and claims it only if they come back here first.
   */
  private async _claimHeldInvitation(): Promise<void> {
    // Eligibility is checked once the lock is granted. Hidden again by then: wait for the user to come back.
    // Signed out: the invitation waits for the next sign-in.
    let hidden = true;
    while (hidden && !this._destroyed) {
      hidden = false;
      await whenPageVisible(this._ctx);
      const code = await this._pendingSpaceInvitation.take(() => {
        hidden = !isPageVisible();
        return !hidden && !this._destroyed && this._identity !== null;
      });
      if (code && !this._destroyed) {
        await this._openJoinSpace(code);
      }
    }
  }

  /** Shown in place of the login form while a `?token=...` magic-link redemption is in flight. */
  private async _showAuthorizingDevice(): Promise<void> {
    await this._invokePromise(LayoutOperation.UpdateDialog, {
      subject: AUTHORIZING_DEVICE_DIALOG,
      type: 'alert',
      overlayClasses: 'dark bg-neutral-950! bg-no-repeat bg-center',
      overlayStyle: { backgroundImage: `url(${hero})` },
    });
  }

  private async _showLoginFailedToast(reason: 'invalid-token' | 'failed'): Promise<void> {
    const id = reason === 'invalid-token' ? 'login-link-expired-toast' : 'login-failed-toast';
    await this._invokePromise(LayoutOperation.AddToast, {
      id,
      title: [`${id}.title`, { ns: OnboardingNamespace.key }],
      description: [`${id}.description`, { ns: OnboardingNamespace.key }],
      icon: 'ph--warning--regular',
      closeLabel: ['close.label', { ns: osTranslations }],
    });
  }

  /** Auth disabled (e.g. integration tests): just bring up a fresh identity. */
  private async _startFreshIdentity(): Promise<void> {
    const aborted = () => this._destroyed;
    await this._createIdentity();
    if (aborted()) {
      return;
    }
    await this._setupRecovery();
    if (aborted()) {
      return;
    }
    await this._startHelp();
    if (aborted()) {
      return;
    }
    await this._createAgent();
  }

  private async _createIdentity(): Promise<void> {
    // `invokePromise` resolves with `{ error }` rather than rejecting, so rethrow it — otherwise a
    // failed creation only surfaces later as an invariant defect.
    const { error } = await this._invokePromise(ClientOperation.CreateIdentity, {});
    if (error) {
      throw error;
    }
  }

  private async _createAgent(): Promise<void> {
    const devices = this._client.halo.devices.get();
    const edgeAgent = devices.find(
      (device) => device.profile?.type === DeviceType.AGENT_MANAGED && device.profile?.os?.toUpperCase() === 'EDGE',
    );
    if (edgeAgent) {
      return;
    }

    await this._invokePromise(ClientOperation.CreateAgent);
  }

  /** The reset dialog carries the code into the join flow it opens once the identity is deleted. */
  private async _confirmJoinNewIdentity(): Promise<void> {
    invariant(this._deviceInvitationCode !== undefined);
    await this._invokePromise(ClientOperation.ResetStorage, {
      mode: 'join-new-identity',
      invitationCode: this._deviceInvitationCode,
    });
  }

  private async _openJoinIdentity(): Promise<void> {
    invariant(this._deviceInvitationCode !== undefined);

    await this._invokePromise(ClientOperation.JoinIdentity, { invitationCode: this._deviceInvitationCode });

    removeQueryParamByValue(this._deviceInvitationCode);
  }

  private async _openRecoverIdentity(): Promise<void> {
    await this._invokePromise(ClientOperation.RecoverIdentity);

    removeQueryParamByValue('true');
  }

  private async _openJoinSpace(invitationCode: string): Promise<void> {
    await this._invokePromise(SpaceOperation.Join, { invitationCode });
  }

  private async _startHelp(): Promise<void> {
    if (this._skipAuth) {
      return;
    }

    await this._invokePromise(HelpOperation.Start);
  }
}
