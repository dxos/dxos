//
// Copyright 2024 DXOS.org
//

import * as Effect from 'effect/Effect';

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
import { OnboardingNamespace } from './namespace.ts';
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
  /** Whether the local identity has an account. */
  getAccountStatus?: () => Promise<ToolkitAccount.AccountStatus>;
};

/** Why a sign-up did not complete. */
export type SignUpFailure = 'account-exists' | 'email-check-unavailable' | 'invitation-invalid' | 'signup';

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
  private readonly _getAccountStatus: () => Promise<ToolkitAccount.AccountStatus>;

  private _identity: Identity | null = null;
  /**
   * Keeps the gate shut although there is an identity, because its account is still being created. EDGE replicates no
   * space for an identity without one, so a space joined before then would open empty.
   */
  private _gateHeld = false;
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
    getAccountStatus = async () => 'unknown',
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
    this._getAccountStatus = getAccountStatus;

    this._identity = this._client.halo.identity.get();

    const subscription = this._client.halo.identity.subscribe((identity) => {
      if (this._destroyed) {
        return;
      }
      const wasNull = this._identity === null;
      this._identity = identity;

      // The gate is identity-presence, except during a sign-up, which opens it once the account exists.
      if (identity && wasNull && !this._gateHeld) {
        void this._passGate();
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
      // For users who already have a local identity but a fresh `?email=...`
      // URL param: hand it to the redeem endpoint, which is idempotent (the
      // server may auto-bind, return a login token, or reject -- we swallow
      // failures since the resulting state is what we wanted).
      if (this._invitation) {
        // The sender typed the address, so an account is only ever made with one its owner has confirmed.
        if ((await this._getAccountStatus()) === 'missing') {
          if (!aborted()) {
            this._gateHeld = true;
            this._pendingSpaceInvitation.stash(this._invitation.spaceCode);
            await this._showWelcome();
          }
          return;
        }
        this._clearInvitationParams();
        if (aborted()) {
          return;
        }
      } else if (this._email && this._hubUrl) {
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
      // Ensure that agent is present.
      await this._createAgent();
      return;
    } else if (!this._skipAuth && this._deviceInvitationCode === undefined) {
      // Redeemed once the user is through the gate (`_passGate`), whichever tab that happens in.
      if (this._spaceInvitationCode) {
        this._pendingSpaceInvitation.stash(this._spaceInvitationCode);
        // Kept until sign-up completes: without it, a reload would read the rest of the link as one Hub emailed.
        if (!this._invitation) {
          removeQueryParamByValue(this._spaceInvitationCode);
        }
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
    } else if (!this._identity && this._email && this._accountInvitationCode && !this._invitation) {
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
   * Creates an account, and the identity it belongs to if there is none, then lets the user in. After a failure the
   * welcome screen stays up, even if the identity was created, so that the user can try again.
   */
  async signUp({ email, code }: { email: string; code: string }): Promise<SignUpFailure | undefined> {
    invariant(this._hubUrl, 'hubUrl required for sign-up');
    const hub = ToolkitAccount.createHubClient(this._hubUrl);
    this._gateHeld = true;

    const attempt = Effect.gen({ self: this }, function* () {
      // Checked before the identity is created, since a spent code would leave it without an account.
      if (!this._identity) {
        const { valid } = yield* Effect.tryPromise(() =>
          hub.validateInvitationCode(this._ctx, { code: ToolkitAccount.normalizeAccessCode(code) }),
        );
        if (!valid) {
          return 'invitation-invalid' as const;
        }
      }
      yield* ToolkitAccount.signUpWithEmail({
        hub,
        email,
        code,
        ensureIdentity: this._ensureIdentity({ displayName: email.split('@')[0] }),
      });
      return undefined;
    });
    const failure = await EffectEx.runPromise(
      attempt.pipe(
        Effect.catchTag('EmailProbeUnavailableError', () => Effect.succeed('email-check-unavailable' as const)),
        Effect.catchTag('EmailAlreadyRegisteredError', () => Effect.succeed('account-exists' as const)),
        Effect.catch((error) => Effect.sync(() => signUpFailure(error))),
      ),
    );

    // An earlier attempt can have created the account without its response arriving.
    if (failure && !(this._identity && (await this._getAccountStatus()) === 'present')) {
      // With no identity yet, another way of logging in still has to open the gate.
      this._gateHeld = this._identity !== null;
      return failure;
    }

    await this._openGate();
    await this._setupRecovery();
    await this._createAgent();
    return undefined;
  }

  /** Lets a user who has an identity in without an account. */
  async skipSignUp(): Promise<void> {
    invariant(this._identity);
    await this._openGate();
  }

  /** Runs a sign-up that is driven from elsewhere, opening the gate when it ends rather than when the identity appears. */
  holdGate<A, E, R>(signUp: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> {
    return Effect.suspend(() => {
      this._gateHeld = true;
      return signUp;
    }).pipe(
      Effect.ensuring(
        Effect.promise(async () => {
          this._gateHeld = false;
          if (this._identity) {
            await this._openGate();
          }
        }),
      ),
    );
  }

  /**
   * Picks up after the local identity was deleted in place. A plain logout (no `target`) lands where a
   * first run does — the welcome screen, or a fresh identity where auth is disabled; a `target` means
   * the caller already opened the join or recovery flow that brings the next identity in.
   */
  async onIdentityDeleted({ target }: { target?: string } = {}): Promise<void> {
    if (this._destroyed || target !== undefined) {
      return;
    }
    if (this._skipAuth) {
      await this._startFreshIdentity();
    } else {
      await this._showWelcome();
    }
  }

  async destroy(): Promise<void> {
    this._destroyed = true;
    await this._ctx.dispose();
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
    // Errors are mapped inside the Effect — `runPromise` rejects with a FiberFailure, so the
    // typed errors are not matchable from a catch block. The catch-all matters: `initialize()` is a
    // fire-and-forget background side-effect, so a rejection here would vanish unhandled.
    const outcome = await EffectEx.runPromise(
      ToolkitAccount.signUpWithEmail({
        hub: ToolkitAccount.createHubClient(this._hubUrl),
        email,
        code,
        ensureIdentity: this._ensureIdentity(),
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

  private _ensureIdentity(profile: { displayName?: string } = {}) {
    return Effect.gen({ self: this }, function* () {
      if (!this._identity) {
        yield* Effect.tryPromise(() => this._createIdentity(profile));
      }
      // Read from the client, since the subscription can deliver the identity after the operation returns.
      const identity = this._client.halo.identity.get();
      invariant(identity, 'identity should exist after create');
      return identity;
    });
  }

  /** The two halves of a link that invites someone to a space and to an account at once. */
  private get _invitation(): { spaceCode: string; accountCode: string; email: string } | undefined {
    const { _spaceInvitationCode: spaceCode, _accountInvitationCode: accountCode, _email: email } = this;
    return !this._skipAuth && spaceCode && accountCode && email ? { spaceCode, accountCode, email } : undefined;
  }

  private _clearInvitationParams(): void {
    if (this._invitation) {
      Object.values(this._invitation).forEach(removeQueryParamByValue);
    }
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
      props: this._invitation && {
        invitation: { email: this._invitation.email, code: this._invitation.accountCode },
      },
    });
  }

  private async _closeWelcome(): Promise<void> {
    await this._invokePromise(LayoutOperation.UpdateDialog, { state: false });
  }

  private async _openGate(): Promise<void> {
    this._gateHeld = false;
    await this._passGate();
  }

  private async _passGate(): Promise<void> {
    this._clearInvitationParams();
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

  private async _createIdentity(profile: { displayName?: string } = {}): Promise<void> {
    // `invokePromise` resolves with `{ error }` rather than rejecting, so rethrow it — otherwise a
    // failed creation only surfaces later as an invariant defect.
    const { error } = await this._invokePromise(ClientOperation.CreateIdentity, profile);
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

const signUpFailure = (error: unknown): SignUpFailure => {
  const type = ToolkitAccount.accountErrorType(error);
  log.warn('sign-up failed', { error: type ?? error });
  switch (type) {
    // Another sign-up can take the address between the check and the redemption.
    case 'email_already_registered':
      return 'account-exists';
    case 'invitation_code_invalid':
    case 'invitation_code_already_redeemed':
    case 'invitation_code_revoked':
      return 'invitation-invalid';
    default:
      return 'signup';
  }
};
