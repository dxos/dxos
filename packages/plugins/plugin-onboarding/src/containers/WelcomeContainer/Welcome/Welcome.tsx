//
// Copyright 2023 DXOS.org
//

import '@fontsource/poiret-one';

import React, {
  ComponentProps,
  type KeyboardEvent,
  PropsWithChildren,
  type ReactNode,
  Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import * as Account from '@dxos/app-toolkit/Account';
import * as NativeOAuth from '@dxos/app-toolkit/NativeOAuth';
import * as NativePasskey from '@dxos/app-toolkit/NativePasskey';
import { DXOSHorizontalType } from '@dxos/brand';
import { log } from '@dxos/log';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { OnboardingNamespace } from '../../../namespace.ts';
import { OAUTH_RECOVERY_REDIRECT_PATH } from '../../../operations/shared.ts';
import { type WelcomeError, type WelcomeScreenProps, WelcomeState, validEmail } from './types.ts';

const supportsPasskeys = NativePasskey.getPasskeySupport() !== 'none';

/** Ceiling on the OAuth wait, since a user who closes the provider's page reports nothing. */
const OAUTH_PENDING_TIMEOUT = 5 * 60 * 1000;

/** OAuth provider backing the "Atmosphere account" option (atproto / Bluesky). */
const ATMOSPHERE_PROVIDER = 'atproto';

const errorMessageKeys: Record<WelcomeError, string> = {
  'email': 'email-error.message',
  'account-exists': 'account-exists-error.message',
  'email-check-unavailable': 'email-check-unavailable-error.message',
  'oauth': 'oauth-error.message',
  'signup': 'signup-error.message',
  'invitation-invalid': 'invitation-invalid-error.message',
  'passkey-dismissed': 'passkey-dismissed-error.message',
  'passkey-rejected': 'passkey-rejected-error.message',
  'passkey-failed': 'passkey-failed-error.message',
};

/**
 * Variants used when a passkey is the only permitted login method: the default messages send the user
 * to email or another device, which aren't on offer there.
 */
const passkeyOnlyErrorMessageKeys: Partial<Record<WelcomeError, string>> = {
  'passkey-rejected': 'passkey-rejected-passkey-only-error.message',
  'passkey-failed': 'passkey-failed-passkey-only-error.message',
};

/** Message for a passkey failure; drops the "try another method" advice when there is no other method. */
const passkeyErrorKey = (error: WelcomeError, passkeyOnly: boolean): string =>
  (passkeyOnly ? passkeyOnlyErrorMessageKeys[error] : undefined) ?? errorMessageKeys[error];

// Flat, full-width tabs with a bottom border that highlights the active one.
const tabClassNames =
  'flex-1 h-auto rounded-none shadow-none bg-transparent hover:bg-transparent px-4 py-2 text-sm font-normal -mb-px ' +
  'border-b-2 border-transparent text-fg-muted transition-colors hover:text-white ' +
  'aria-selected:border-white aria-selected:text-white';

const ComposerLogoMark = ({ classNames }: Util.ThemedClassName) => (
  <span className={mx('font-["Poiret One"]', classNames)} style={{ fontFamily: 'Poiret One' }}>
    composer
  </span>
);

type Tab = 'login' | 'signup';
type LoginMethod = 'passkey' | 'email' | 'atproto';
type SignupMode = 'code' | 'waitlist';
type SignupStep = 'collect' | 'auth';

export const Welcome = ({
  state,
  error,
  identity,
  onEmailLogin,
  onPasskey,
  onJoinIdentity,
  onRecoverIdentity,
  onRecoverWithOAuth,
  onValidateInvitationCode,
  onCreateAccount,
  onCreateAccountWithOAuth,
  onSkipAccount,
  onJoinWaitlist,
  invitation,
}: WelcomeScreenProps) => {
  const { t } = Hooks.useTranslation(OnboardingNamespace.key);

  // Default primary login method: prefer passkey when supported, then email, then the Atmosphere form.
  const defaultLoginPrimary: LoginMethod =
    supportsPasskeys && onPasskey ? 'passkey' : onEmailLogin ? 'email' : 'atproto';

  // A sign-up mode is offered only when its handlers can complete it: a code needs both a validator
  // and a creation path, and the screen supplies the waitlist alone once an identity exists. With
  // neither (the iOS app) the screen collapses to the login form with no tablist.
  const codeSignupEnabled = !!onValidateInvitationCode && (!!onCreateAccount || !!onCreateAccountWithOAuth);
  const waitlistEnabled = !!onJoinWaitlist;
  // The invitation brings its own code, so confirming the address is all that is left.
  const invitationEnabled = !!invitation && (!!onCreateAccount || !!onCreateAccountWithOAuth);
  const signupEnabled = codeSignupEnabled || waitlistEnabled || invitationEnabled;
  const loginEnabled = !!onEmailLogin || !!onPasskey || !!onJoinIdentity || !!onRecoverIdentity || !!onRecoverWithOAuth;
  const initialSignupStep: SignupStep = invitationEnabled ? 'auth' : 'collect';
  const defaultSignupMode: SignupMode = codeSignupEnabled ? 'code' : 'waitlist';

  // Tab + sub-state. Live in component state since they're transient UI.
  const [tab, setTab] = useState<Tab>(invitationEnabled ? 'signup' : 'login');
  const [loginPrimary, setLoginPrimary] = useState<LoginMethod>(defaultLoginPrimary);
  const [signupMode, setSignupMode] = useState<SignupMode>(defaultSignupMode);
  const [signupStep, setSignupStep] = useState<SignupStep>(initialSignupStep);

  // Inputs.
  const rootRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const waitlistEmailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState(invitation?.email ?? '');
  const [code, setCode] = useState(invitation?.code ?? '');
  const [waitlistEmail, setWaitlistEmail] = useState('');
  // atproto handle (e.g. `you.bsky.social`) forwarded to the OAuth flow as a login hint.
  const [atmosphereHandle, setAtmosphereHandle] = useState('');
  const [pending, setPending] = useState(false);
  // Narrower than `pending`: whatever else the form waits for, the user can leave without an account.
  const [entering, setEntering] = useState(false);
  // Separate from `pending`, whose call resolves as soon as the provider's page opens — this stays
  // set for the part the user actually waits on.
  const [oauthPending, setOauthPending] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  // OAuth leaves the app, so without this the other methods stay live and a competing attempt can
  // start against a flow already in progress.
  const formPending = pending || oauthPending;

  // Nothing reports success: the flow completes by navigating this screen away.
  useEffect(() => {
    if (error) {
      setOauthPending(false);
    }
  }, [error]);

  useEffect(() => {
    if (!oauthPending) {
      return;
    }
    const timeout = setTimeout(() => setOauthPending(false), OAUTH_PENDING_TIMEOUT);
    return () => clearTimeout(timeout);
  }, [oauthPending]);

  // On desktop the wait ends when the callback lands, whatever it says: finalizing navigates this
  // screen away, and a failure is reported only as a toast, which would otherwise leave the form
  // locked until the ceiling above. The browser path reloads instead, so it never gets here.
  useEffect(() => {
    if (!oauthPending || !NativeOAuth.supportsNativeOAuth()) {
      return;
    }
    let unlisten: (() => void) | undefined;
    let stopped = false;
    void NativeOAuth.listenForNativeOAuthCallback(OAUTH_RECOVERY_REDIRECT_PATH, () => setOauthPending(false)).then(
      (fn) => {
        unlisten = fn;
        if (stopped) {
          fn();
        }
      },
      (error) => log.warn('failed to listen for OAuth callback', { error }),
    );
    return () => {
      stopped = true;
      unlisten?.();
    };
  }, [oauthPending]);

  const focusPrimaryField = useCallback(() => {
    if (state !== WelcomeState.INIT) {
      return;
    }

    if (tab === 'login' && loginPrimary === 'email') {
      emailRef.current?.focus();
    } else if (tab === 'signup') {
      if (signupStep === 'collect' && signupMode === 'code') {
        codeRef.current?.focus();
      } else if (signupStep === 'collect' && signupMode === 'waitlist') {
        waitlistEmailRef.current?.focus();
      } else if (signupStep === 'auth') {
        emailRef.current?.focus();
      }
    }
  }, [state, tab, loginPrimary, signupStep, signupMode]);

  useEffect(() => {
    focusPrimaryField();
  }, [focusPrimaryField]);

  //
  // Login handlers
  //

  // Holds `pending` for the whole WebAuthn ceremony so a second click can't open a duplicate prompt.
  const handlePasskey = useCallback(async () => {
    if (pending) {
      return;
    }
    setPending(true);
    try {
      await onPasskey?.();
    } finally {
      setPending(false);
    }
  }, [pending, onPasskey]);

  const handleSendSignInLink = useCallback(async () => {
    if (!validEmail(email)) {
      emailRef.current?.focus();
      return;
    }
    setPending(true);
    try {
      await onEmailLogin?.(email);
    } finally {
      setPending(false);
    }
  }, [email, onEmailLogin]);

  const handleEmailKeyDown = useCallback(
    (ev: KeyboardEvent<HTMLInputElement>) => {
      if (ev.key === 'Enter') {
        void handleSendSignInLink();
      }
    },
    [handleSendSignInLink],
  );

  //
  // Signup handlers
  //

  const handleValidateCode = useCallback(async () => {
    if (!Account.isValidAccessCodeFormat(code)) {
      setCodeError(t('invitation-code-format-error.message'));
      codeRef.current?.focus();
      return;
    }
    setCodeError(null);
    setPending(true);
    try {
      const ok = (await onValidateInvitationCode?.(code)) ?? false;
      if (!ok) {
        setCodeError(t('invitation-code-invalid-error.message'));
        codeRef.current?.focus();
        return;
      }
      setSignupStep('auth');
    } finally {
      setPending(false);
    }
  }, [code, onValidateInvitationCode, t]);

  const handleCreateAccount = useCallback(async () => {
    if (formPending) {
      return;
    }
    if (!validEmail(email)) {
      emailRef.current?.focus();
      return;
    }
    setPending(true);
    setEntering(true);
    try {
      await onCreateAccount?.({ code, email });
    } finally {
      setPending(false);
      setEntering(false);
    }
  }, [formPending, code, email, onCreateAccount]);

  const handleSkipAccount = useCallback(async () => {
    setPending(true);
    setEntering(true);
    try {
      await onSkipAccount?.();
    } finally {
      setPending(false);
      setEntering(false);
    }
  }, [onSkipAccount]);

  // Signup-specific failures report under the signup email field rather than as a
  // generic delivery error.
  const signupEmailError =
    error === 'signup' ||
    error === 'account-exists' ||
    error === 'email-check-unavailable' ||
    error === 'invitation-invalid'
      ? t(
          error === 'account-exists' && !loginEnabled
            ? 'account-exists-no-login-error.message'
            : errorMessageKeys[error],
        )
      : null;

  const handleSwitchToEmailLogin = useCallback(() => {
    setTab('login');
    setLoginPrimary('email');
  }, []);

  const handleJoinWaitlist = useCallback(async () => {
    if (!validEmail(waitlistEmail)) {
      return;
    }
    setPending(true);
    try {
      await onJoinWaitlist?.(waitlistEmail);
    } finally {
      setPending(false);
    }
  }, [waitlistEmail, onJoinWaitlist]);

  // Held past the call's own resolution, which lands when the provider's page opens rather than
  // when the user is done with it.
  const handleCreateAccountWithOAuth = useCallback(
    async (args: { code: string; provider: string; loginHint?: string }) => {
      if (formPending) {
        return;
      }
      setOauthPending(true);
      await onCreateAccountWithOAuth?.(args);
    },
    [formPending, onCreateAccountWithOAuth],
  );

  const handleRecoverWithOAuth = useCallback(
    async (provider: string, loginHint?: string) => {
      if (formPending) {
        return;
      }
      setOauthPending(true);
      await onRecoverWithOAuth?.(provider, loginHint);
    },
    [formPending, onRecoverWithOAuth],
  );

  const handleCodeKeyDown = useCallback(
    (ev: KeyboardEvent<HTMLInputElement>) => {
      if (ev.key === 'Enter') {
        void handleValidateCode();
      }
    },
    [handleValidateCode],
  );

  const handleAuthEmailKeyDown = useCallback(
    (ev: KeyboardEvent<HTMLInputElement>) => {
      if (ev.key === 'Enter') {
        void handleCreateAccount();
      }
    },
    [handleCreateAccount],
  );

  const handleWaitlistEmailKeyDown = useCallback(
    (ev: KeyboardEvent<HTMLInputElement>) => {
      if (ev.key === 'Enter') {
        void handleJoinWaitlist();
      }
    },
    [handleJoinWaitlist],
  );

  //
  // Render
  //

  // Shared by both layouts: the login form renders inside the tablist when sign-up is available and
  // on its own when it isn't.
  const loginTab = (
    <LoginTab
      identity={identity}
      primary={loginPrimary}
      setPrimary={setLoginPrimary}
      emailValue={email}
      setEmailValue={setEmail}
      emailRef={emailRef}
      error={error}
      pending={formPending}
      oauthPending={oauthPending}
      onPasskey={onPasskey ? handlePasskey : undefined}
      onSendSignInLink={onEmailLogin ? handleSendSignInLink : undefined}
      onEmailKeyDown={handleEmailKeyDown}
      onJoinIdentity={onJoinIdentity}
      onRecoverIdentity={onRecoverIdentity}
      onRecoverWithOAuth={onRecoverWithOAuth ? handleRecoverWithOAuth : undefined}
    />
  );

  return (
    <Layout.Grid
      ref={rootRef}
      cols={1}
      classNames={[
        'relative md:w-[37rem] max-w-[37rem] h-full md:h-[675px] overflow-hidden',
        'border-2 border-sky-950 rounded-xl lg:translate-x-[-40%]',
        '[--dx-control-inset:0px] [--dx-control-size:var(--dx-block-size)]',
      ]}
      style={{
        backgroundImage: 'radial-gradient(circle farthest-corner at 50% 50%, #2d6fff80, var(--color-neutral-950))',
      }}
    >
      <Layout.Flex column gap='2xl' classNames='z-10 p-8 md:px-16'>
        <ComposerLogoMark classNames='text-[80px] leading-[1.5]' />

        {state === WelcomeState.INIT &&
          !signupEnabled &&
          (loginEnabled || !invitation ? loginTab : <h2 className='text-2xl'>{t('signup-invitation.title')}</h2>)}

        {state === WelcomeState.INIT && signupEnabled && (
          <Tabs.Root
            orientation='horizontal'
            classNames='flex flex-col gap-6'
            value={loginEnabled ? tab : 'signup'}
            onValueChange={(value) => {
              const next = value as Tab;
              setTab(next);
              if (next === 'signup') {
                setSignupStep(initialSignupStep);
                setSignupMode(defaultSignupMode);
              }
            }}
          >
            {loginEnabled && (
              <Tabs.List classNames='p-0 gap-1 border-b border-neutral-700'>
                <Tabs.Trigger value='login' classNames={tabClassNames}>
                  {t('login-tab.label')}
                </Tabs.Trigger>
                <Tabs.Trigger value='signup' classNames={tabClassNames}>
                  {t('signup-tab.label')}
                </Tabs.Trigger>
              </Tabs.List>
            )}

            <Tabs.Content value='login'>{loginTab}</Tabs.Content>

            <Tabs.Content value='signup'>
              {signupStep === 'collect' && signupMode === 'code' && codeSignupEnabled && (
                <Layout.Flex column gap='xl'>
                  <Layout.Container gap='md' gutter='none'>
                    <h2 className='text-2xl'>{t('signup-code.title')}</h2>
                    <p className='text-fg-muted'>{t('signup-code.description')}</p>
                  </Layout.Container>
                  <InlineForm
                    inputProps={{
                      ref: codeRef,
                      classNames: 'font-mono uppercase tracking-widest',
                      placeholder: 'XXXX-XXXX',
                      value: code,
                      onChange: (ev) => setCode(ev.target.value.trim()),
                      onKeyDown: handleCodeKeyDown,
                    }}
                    submitLabel={t('continue-button.label')}
                    submitDisabled={!Account.isValidAccessCodeFormat(code) || formPending}
                    onSubmit={handleValidateCode}
                    validation={codeError}
                  />
                  {waitlistEnabled && (
                    <SwapLink onClick={() => setSignupMode('waitlist')}>{t('no-invitation-code-link.label')}</SwapLink>
                  )}
                </Layout.Flex>
              )}

              {signupStep === 'collect' && signupMode === 'waitlist' && waitlistEnabled && (
                <Layout.Flex column gap='xl'>
                  <Layout.Container gap='md' gutter='none'>
                    <h2 className='text-2xl'>{t('waitlist.title')}</h2>
                    <p className='text-fg-muted'>{t('waitlist.description')}</p>
                  </Layout.Container>
                  <InlineForm
                    inputProps={{
                      ref: waitlistEmailRef,
                      placeholder: t('email-input.placeholder'),
                      value: waitlistEmail,
                      onChange: (ev) => setWaitlistEmail(ev.target.value.trim()),
                      onKeyDown: handleWaitlistEmailKeyDown,
                    }}
                    submitLabel={t('waitlist-submit-button.label')}
                    submitDisabled={!validEmail(waitlistEmail) || formPending}
                    onSubmit={handleJoinWaitlist}
                  />
                  {codeSignupEnabled && (
                    <SwapLink onClick={() => setSignupMode('code')}>{t('have-invitation-code-link.label')}</SwapLink>
                  )}
                </Layout.Flex>
              )}

              {signupStep === 'auth' && (
                <Layout.Flex column gap='xl'>
                  <Layout.Container gap='md' gutter='none'>
                    <h2 className='text-2xl'>
                      {t(invitationEnabled ? 'signup-invitation.title' : 'signup-auth.title')}
                    </h2>
                    <p className='text-fg-muted'>
                      {t(invitationEnabled ? 'signup-invitation.description' : 'signup-auth.description')}
                    </p>
                  </Layout.Container>
                  {onCreateAccount && (
                    <>
                      <InlineForm
                        inputProps={{
                          ref: emailRef,
                          placeholder: t('email-input.placeholder'),
                          value: email,
                          onChange: (ev) => setEmail(ev.target.value.trim()),
                          onKeyDown: handleAuthEmailKeyDown,
                        }}
                        submitLabel={t('continue-button.label')}
                        submitDisabled={!validEmail(email) || formPending}
                        onSubmit={handleCreateAccount}
                        validation={signupEmailError}
                      />
                      {error === 'account-exists' && onEmailLogin && (
                        <SwapLink onClick={handleSwitchToEmailLogin}>{t('log-in-instead-link.label')}</SwapLink>
                      )}
                    </>
                  )}
                  {onCreateAccountWithOAuth && (
                    <>
                      {onCreateAccount && <OrDivider>{t('or-divider.label')}</OrDivider>}
                      <Layout.Container gap='md' gutter='none'>
                        <p className='text-fg-muted'>{t('atmosphere-account-button.label')}</p>
                        <InlineForm
                          inputProps={{
                            placeholder: t('atmosphere-handle-input.placeholder'),
                            value: atmosphereHandle,
                            onChange: (ev) => setAtmosphereHandle(ev.target.value.trim()),
                            onKeyDown: (ev) => {
                              if (ev.key === 'Enter' && atmosphereHandle && !formPending) {
                                void handleCreateAccountWithOAuth({
                                  code,
                                  provider: ATMOSPHERE_PROVIDER,
                                  loginHint: atmosphereHandle,
                                });
                              }
                            },
                          }}
                          submitLabel={oauthPending ? t('oauth-pending.label') : t('continue-button.label')}
                          submitDisabled={!atmosphereHandle || pending}
                          pending={oauthPending}
                          onSubmit={() =>
                            handleCreateAccountWithOAuth({
                              code,
                              provider: ATMOSPHERE_PROVIDER,
                              loginHint: atmosphereHandle,
                            })
                          }
                          validation={error === 'oauth' ? t(errorMessageKeys.oauth) : null}
                        />
                      </Layout.Container>
                    </>
                  )}
                  {codeSignupEnabled && (!invitationEnabled || error === 'invitation-invalid') && (
                    <SwapLink onClick={() => setSignupStep('collect')}>{t('use-different-code-link.label')}</SwapLink>
                  )}
                </Layout.Flex>
              )}
            </Tabs.Content>
          </Tabs.Root>
        )}

        {(state === WelcomeState.EMAIL_SENT || state === WelcomeState.LOGIN_SENT) && (
          <Layout.Flex column gap='2xl'>
            <Layout.Container gap='md' gutter='none'>
              <h1 className='text-2xl'>{t('check-email.title')}</h1>
              <p className='text-fg-muted'>
                {state === WelcomeState.EMAIL_SENT
                  ? t('request-access-email.description')
                  : t('check-email.description')}
              </p>
            </Layout.Container>
          </Layout.Flex>
        )}

        {state === WelcomeState.WAITLIST_SUBMITTED && (
          <Layout.Flex column gap='2xl'>
            <Layout.Container gap='md' gutter='none'>
              <h1 className='text-2xl'>{t('waitlist-submitted.title')}</h1>
              <p className='text-fg-muted'>{t('waitlist-submitted.description')}</p>
            </Layout.Container>
          </Layout.Flex>
        )}

        {/* Outside every step: with an identity and a shut gate, it can be the only way on. */}
        {onSkipAccount && !entering && <SwapLink onClick={handleSkipAccount}>{t('skip-account-link.label')}</SwapLink>}

        <Layout.Flex column classNames='z-[11] mt-auto'>
          <a href='https://dxos.org' target='_blank' rel='noreferrer'>
            <Layout.Flex gap='xs' center classNames='text-sm pr-3 pb-1 opacity-70'>
              <span className='text-fg-muted'>Powered by</span>
              <DXOSHorizontalType className='fill-white w-[80px]' />
            </Layout.Flex>
          </a>
        </Layout.Flex>
      </Layout.Flex>
    </Layout.Grid>
  );
};

//
// Sub-components
//

/**
 * Small "swap" link used at the bottom of forms to switch between alternative
 * modes within the same view (e.g. invitation code <-> waitlist). Replaces the
 * older nested back-button pattern.
 */
const SwapLink = ({ onClick, children }: PropsWithChildren<{ onClick: () => void }>) => (
  <button
    type='button'
    onClick={onClick}
    className='self-center text-xs text-fg-muted hover:text-white underline underline-offset-4'
  >
    {children}
  </button>
);

type LoginTabProps = {
  identity?: ReturnType<typeof Object> | null;
  primary: LoginMethod;
  setPrimary: (method: LoginMethod) => void;
  emailValue: string;
  setEmailValue: (value: string) => void;
  emailRef: React.Ref<HTMLInputElement>;
  error?: WelcomeError | null;
  pending: boolean;
  /** An OAuth flow is waiting on the provider page, which the user completes outside this window. */
  oauthPending: boolean;
  onPasskey?: () => unknown;
  onSendSignInLink?: () => void;
  onEmailKeyDown: (ev: KeyboardEvent<HTMLInputElement>) => void;
  onJoinIdentity?: () => unknown;
  onRecoverIdentity?: () => unknown;
  onRecoverWithOAuth?: (provider: string, loginHint?: string) => unknown;
};

/**
 * Login tab. The "primary" auth method (passkey or email) renders at the top;
 * other options live under "More ways to log in":
 *
 * - Picking the *other* primary method (passkey ↔ email ↔ atmosphere) swaps it to primary.
 * - Picking `From another device` or `Recovery code` invokes their handler
 *   directly (those open dedicated dialogs and don't need a primary form).
 *
 * A method is offered only when its handler is supplied, so a caller can narrow the tab to a single
 * method (the iOS app permits passkeys alone).
 */
const LoginTab = ({
  identity,
  primary,
  setPrimary,
  emailValue,
  setEmailValue,
  emailRef,
  error,
  pending,
  oauthPending,
  onPasskey,
  onSendSignInLink,
  onEmailKeyDown,
  onJoinIdentity,
  onRecoverIdentity,
  onRecoverWithOAuth,
}: LoginTabProps) => {
  const { t } = Hooks.useTranslation(OnboardingNamespace.key);
  const atmosphereRef = useRef<HTMLInputElement>(null);
  const [atmosphereHandle, setAtmosphereHandle] = useState('');
  const pendingPrimaryFocus = useRef<LoginMethod | null>(null);

  const focusEmailRef = useCallback(() => {
    if (emailRef && typeof emailRef === 'object') {
      emailRef.current?.focus();
    }
  }, [emailRef]);

  const focusAtmosphereRef = useCallback(() => {
    atmosphereRef.current?.focus();
  }, []);

  const handleMoreMenuCloseAutoFocus = useCallback(() => {
    setTimeout(() => {
      const pending = pendingPrimaryFocus.current;
      pendingPrimaryFocus.current = null;
      if (pending === 'email') {
        focusEmailRef();
      } else if (pending === 'atproto') {
        focusAtmosphereRef();
      }
    }, 0);
  }, [focusAtmosphereRef, focusEmailRef]);

  // Which methods this caller permits; also decides whether the primary form can render at all.
  const methodAvailable: Record<LoginMethod, boolean> = {
    passkey: supportsPasskeys && !!onPasskey,
    email: !!onSendSignInLink,
    atproto: !!onRecoverWithOAuth,
  };

  type MoreOption = {
    key: string;
    icon: string;
    label: string;
    classNames?: string;
    description: string;
    onClick: () => void;
  };
  const moreOptions: MoreOption[] = [];
  // Passkey as menu item only if it's not currently primary AND it's supported.
  if (primary !== 'passkey' && methodAvailable.passkey && onPasskey) {
    moreOptions.push({
      key: 'passkey',
      icon: 'ph--key--regular',
      label: t('login-passkey.label'),
      classNames: 'text-pink-500',
      description: t('login-passkey.description'),
      onClick: () => setPrimary('passkey'),
    });
  }
  // Email as menu item only if it's not currently primary AND it's permitted.
  if (primary !== 'email' && methodAvailable.email) {
    moreOptions.push({
      key: 'email',
      icon: 'ph--envelope-simple--regular',
      label: t('login-email.label'),
      classNames: 'text-rose-500',
      description: t('login-email.description'),
      onClick: () => {
        pendingPrimaryFocus.current = 'email';
        setPrimary('email');
      },
    });
  }
  // Atmosphere: swaps to primary like email/passkey do so only one form is shown at a time.
  if (primary !== 'atproto' && onRecoverWithOAuth) {
    moreOptions.push({
      key: 'atproto',
      icon: 'ph--butterfly--regular',
      label: t('login-atmosphere.label'),
      classNames: 'text-blue-500',
      description: t('login-atmosphere.description'),
      onClick: () => {
        pendingPrimaryFocus.current = 'atproto';
        setPrimary('atproto');
      },
    });
  }
  // Device + recovery: always direct-invoke (open their own dialogs) rather than
  // swapping to primary like passkey/email/atmosphere.
  // TODO(wittjosiah): Integrate the device-invitation and recovery-code flows into
  //   this Welcome layout (so they render as primary forms here instead of opening
  //   separate dialogs). Their UI is some of the oldest in Composer and should be
  //   modernized to match the rest of the auth surface.
  if (onJoinIdentity) {
    moreOptions.push({
      key: 'device',
      icon: 'ph--qr-code--regular',
      label: t('login-device.label'),
      classNames: 'text-neutral-500',
      description: t('login-device.description'),
      onClick: () => onJoinIdentity(),
    });
  }
  if (onRecoverIdentity) {
    moreOptions.push({
      key: 'recovery',
      icon: 'ph--receipt--regular',
      classNames: 'text-green-500',
      label: t('login-recovery.label'),
      description: t('login-recovery.description'),
      onClick: () => onRecoverIdentity(),
    });
  }

  return (
    <Layout.Flex column gap='xl'>
      <h2 className='text-2xl'>{identity ? t('existing-identity.title') : t('welcome-back.title')}</h2>
      {/* Primary method */}
      {primary === 'passkey' && methodAvailable.passkey && onPasskey && (
        <Layout.Container gap='md' gutter='none'>
          <Button.Root
            variant='primary'
            classNames='w-full justify-center gap-2 disabled:bg-neutral-800'
            disabled={pending}
            onClick={onPasskey}
          >
            <Icon.Icon icon='ph--key--regular' size='lg' />
            <span>{pending ? t('passkey-pending.label') : t('sign-in-with-passkey-button.label')}</span>
          </Button.Root>
          {error?.startsWith('passkey-') && (
            <Field.Root invalid>
              <ValidationMessage>{t(passkeyErrorKey(error, moreOptions.length === 0))}</ValidationMessage>
            </Field.Root>
          )}
        </Layout.Container>
      )}
      {primary === 'email' && onSendSignInLink && (
        <Layout.Container gap='md' gutter='none'>
          <p className='text-sm text-fg-muted'>{t('login-email.description')}</p>
          <InlineForm
            inputProps={{
              ref: emailRef,
              placeholder: t('email-input.placeholder'),
              value: emailValue,
              onChange: (ev) => setEmailValue(ev.target.value.trim()),
              onKeyDown: onEmailKeyDown,
            }}
            submitLabel={t('send-link-button.label')}
            submitDisabled={!validEmail(emailValue) || pending}
            onSubmit={onSendSignInLink}
            validation={error === 'email' ? t(errorMessageKeys.email) : null}
          />
        </Layout.Container>
      )}
      {primary === 'atproto' && onRecoverWithOAuth && (
        <Layout.Container gap='md' gutter='none'>
          <p className='text-sm text-fg-muted'>{t('login-atmosphere.description')}</p>
          <InlineForm
            inputProps={{
              ref: atmosphereRef,
              placeholder: t('atmosphere-handle-input.placeholder'),
              value: atmosphereHandle,
              onChange: (ev) => setAtmosphereHandle(ev.target.value.trim()),
              onKeyDown: (ev) => {
                if (ev.key === 'Enter' && atmosphereHandle && !pending) {
                  void onRecoverWithOAuth(ATMOSPHERE_PROVIDER, atmosphereHandle);
                }
              },
            }}
            submitLabel={oauthPending ? t('oauth-pending.label') : t('continue-button.label')}
            submitDisabled={!atmosphereHandle || pending}
            pending={oauthPending}
            onSubmit={() => onRecoverWithOAuth(ATMOSPHERE_PROVIDER, atmosphereHandle)}
            validation={error === 'oauth' ? t(errorMessageKeys.oauth) : null}
          />
        </Layout.Container>
      )}
      {!methodAvailable[primary] && moreOptions.length === 0 && (
        <Field.Root invalid>
          <ValidationMessage>{t('login-unavailable.message')}</ValidationMessage>
        </Field.Root>
      )}
      {moreOptions.length > 0 && (
        <Menu.Root
          positioning={{ placement: 'bottom', gutter: 8, overflowPadding: 16 }}
          onOpenChange={({ open }) => !open && handleMoreMenuCloseAutoFocus()}
        >
          <Menu.Trigger asChild>
            <button
              type='button'
              className='flex items-center justify-center gap-1 text-sm text-fg-muted hover:text-white underline underline-offset-4 outline-none'
            >
              <span>{t('more-ways-to-sign-in.label')}</span>
              <Icon.Icon icon='ph--caret-down--regular' size='md' />
            </button>
          </Menu.Trigger>
          <Menu.Content classNames='!w-80'>
            {moreOptions.map((opt) => (
              <Menu.Item
                key={opt.key}
                item={{ value: opt.key, label: opt.label, icon: opt.icon }}
                onSelect={opt.onClick}
                classNames='gap-3 h-auto'
              >
                <Menu.ItemIcon size='xl' classNames={mx(opt.classNames)} />
                <Layout.Container gap='sm' gutter='none'>
                  <Menu.ItemText />
                  <span className='text-xs text-fg-muted font-normal'>{opt.description}</span>
                </Layout.Container>
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Root>
      )}
    </Layout.Flex>
  );
};

/**
 * Joined input + submit button. Vertical stack on narrow screens, joined row on
 * `sm` and up (input takes flex-1 with right corners squared, button shrinks to
 * its label with left corners squared). The validation slot only renders when
 * there's a message, so the form has no phantom whitespace below it -- the form
 * will shift slightly when an error first appears, which is preferable to
 * permanent extra padding.
 */
const InlineForm = ({
  inputProps,
  submitLabel,
  submitDisabled,
  pending,
  validation,
  onSubmit,
}: {
  inputProps: Omit<ComponentProps<typeof Input.Root>, 'classNames' | 'ref'> & {
    classNames?: string;
    ref?: Ref<HTMLInputElement>;
  };
  submitLabel: string;
  submitDisabled?: boolean;
  /** Waiting on a step the user takes elsewhere; the field is locked so its value still describes it. */
  pending?: boolean;
  validation?: ReactNode;
  onSubmit: () => void;
}) => {
  const { classNames: inputClasses, ref, ...rest } = inputProps;
  return (
    <Field.Root invalid={!!validation}>
      <div className='flex flex-col md:gap-1 flex-row gap-0 sm:items-stretch'>
        <Input.Root
          {...rest}
          disabled={pending || rest.disabled}
          classNames={mx('bg-deck-surface flex-1 sm:rounded-r-none', inputClasses)}
          ref={ref}
        />
        <Button.Root
          variant='primary'
          classNames='disabled:bg-neutral-800 sm:rounded-l-none'
          disabled={submitDisabled}
          onClick={onSubmit}
        >
          {submitLabel}
        </Button.Root>
      </div>
      {validation && <ValidationMessage>{validation}</ValidationMessage>}
    </Field.Root>
  );
};

/**
 * Error text under a login control. Shared with {@link InlineForm} so a failure reads the same
 * whether it came from a field (email, invitation code) or a button (passkey). Callers outside
 * `InlineForm` must supply their own `Field.Root` — it is context only and renders no markup.
 */
const ValidationMessage = ({ children }: PropsWithChildren) => (
  <Field.ErrorText classNames='flex px-2 pt-2 text-error-text'>{children}</Field.ErrorText>
);

/** Horizontal "or" separator between alternative auth methods. */
const OrDivider = ({ children }: PropsWithChildren) => (
  <Layout.Flex gap='md' align='center' classNames='text-xs text-fg-muted'>
    <div className='flex-1 border-t border-neutral-700' />
    <span className='uppercase tracking-widest'>{children}</span>
    <div className='flex-1 border-t border-neutral-700' />
  </Layout.Flex>
);

export default Welcome;
