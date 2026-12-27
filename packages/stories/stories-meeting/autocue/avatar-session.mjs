//
// Copyright 2026 DXOS.org
//

/**
 * Mints the HeyGen LiveAvatar session tokens the Avatar demo story (`src/stories/DemoAvatar.stories.tsx`) joins its
 * talking head with, so the API key never enters the page:
 *
 *   set -a; . .secrets/heygen.env; set +a
 *   node packages/stories/stories-meeting/autocue/avatar-session.mjs
 *
 * Writes `tools/storybook-react/static/product-demo/avatar/session.json`, which is gitignored and which storybook
 * serves at `/product-demo/avatar/session.json`. A token starts one session and stops it, nothing else, and expires in
 * about three hours; the story starts each session itself, so nothing is metered until someone joins the call.
 *
 * LiveAvatar is HeyGen's realtime avatar product (docs.liveavatar.com). A HeyGen platform key reaches it through
 * `POST https://api.heygen.com/v3/live-avatar/sessions/token`; the key is refused by `api.liveavatar.com` itself, and
 * the gateway serves only the session routes (token, start, keep-alive, stop), so a context of our own cannot be made
 * with it.
 *
 * Options:
 *   --count <n>     Tokens to mint (default 4). A sandbox session ends after a minute, so the story takes the next
 *                   token when one ends.
 *   --paid          Not a sandbox session: any public avatar, no one-minute limit, billed per minute (2 LiveAvatar
 *                   credits a minute in FULL mode). Mints one token unless --count says otherwise.
 *   --avatar <id>   A public avatar's id (`GET https://api.liveavatar.com/v1/avatars/public`); sandbox sessions allow
 *                   only Wayne, the default.
 *   --name <name>   The name on the avatar's tile and row (default Wayne).
 *   --context <id>  A LiveAvatar context (the LLM's prompt). The default is the public one LiveAvatar's own docs use:
 *                   the story sends what the avatar should know with each turn instead.
 *   --out <path>    Where to write, instead of storybook's static directory.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEYGEN = 'https://api.heygen.com';

/** The only avatar a sandbox session may use. */
const SANDBOX_AVATAR = 'dd73ea75-1218-4ef3-92ce-606d5f7fbc0a';

/** The context LiveAvatar's docs start their demo session with: a plain conversational assistant. */
const PUBLIC_CONTEXT = '158f5d55-2d4f-11f1-8d28-066a7fa2e369';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const DEFAULT_OUT = resolve(REPO, 'tools/storybook-react/static/product-demo/avatar/session.json');

const option = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? undefined : process.argv[index + 1];
};

const key = process.env.HEYGEN_API_KEY;
if (!key) {
  console.error('HEYGEN_API_KEY is not set: run `set -a; . .secrets/heygen.env; set +a` first.');
  process.exit(1);
}

const paid = process.argv.includes('--paid');
const count = Number(option('count') ?? (paid ? 1 : 4));
const avatarId = option('avatar') ?? SANDBOX_AVATAR;
const name = option('name') ?? 'Wayne';
const contextId = option('context') ?? PUBLIC_CONTEXT;
const out = resolve(option('out') ?? DEFAULT_OUT);

if (!paid && avatarId !== SANDBOX_AVATAR) {
  console.error('A sandbox session allows only Wayne: add --paid to use another avatar.');
  process.exit(1);
}

const mint = async () => {
  const response = await fetch(`${HEYGEN}/v3/live-avatar/sessions/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({
      mode: 'FULL',
      is_sandbox: !paid,
      avatar_id: avatarId,
      avatar_persona: { language: 'en', context_id: contextId },
    }),
  });
  const body = await response.json().catch(() => undefined);
  const token = body?.data?.session_token;
  if (!response.ok || !token) {
    // The service's own message; it never echoes the key.
    throw new Error(`HeyGen refused the token (${response.status}): ${body?.message ?? body?.error?.message ?? ''}`);
  }
  return { id: body.data.session_id, token };
};

const sessions = [];
for (let index = 0; index < count; index++) {
  sessions.push(
    await mint().catch((error) => {
      console.error(error.message);
      process.exit(1);
    }),
  );
}

await mkdir(dirname(out), { recursive: true });
await writeFile(
  out,
  `${JSON.stringify({ created: new Date().toISOString(), sandbox: !paid, avatar: { id: avatarId, name }, sessions }, null, 2)}\n`,
  { mode: 0o600 },
);
console.log(`${sessions.length} ${paid ? 'paid' : 'sandbox'} session token(s) for ${name} written to ${out}`);
