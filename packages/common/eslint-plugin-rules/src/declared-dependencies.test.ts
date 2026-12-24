//
// Copyright 2026 DXOS.org
//

import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';

import rule from '../rules/declared-dependencies.js';

// The rule reads the manifests above the linted file, so the file has to sit inside the fixture workspace.
const file = (rel: string) => new URL(`./__fixtures__/declared-dependencies/package/${rel}`, import.meta.url).pathname;

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    parser: await import('@typescript-eslint/parser'),
  },
});

const shipped = file('src/index.ts');

describe('declared-dependencies', () => {
  it('limits shipped source to production dependencies', () => {
    ruleTester.run('declared-dependencies', rule, {
      valid: [
        { filename: shipped, code: "import { a } from '@scope/runtime/subpath';" },
        { filename: shipped, code: "import { a } from 'peer-lib';" },
        { filename: shipped, code: "import type { A } from 'typed';" },
        { filename: shipped, code: "import { a } from '@fixture/declared-dependencies/self';" },
        {
          filename: shipped,
          code: "import a from './a.ts'; import b from '#b'; import fs from 'fs'; import p from 'node:path';",
        },
        { filename: shipped, code: 'const load = (name) => import(name);' },
      ],
      invalid: [
        { filename: shipped, code: "import { a } from 'dev-lib';", errors: [{ messageId: 'devOnly' }] },
        { filename: shipped, code: "import type { A } from 'dev-lib';", errors: [{ messageId: 'devOnly' }] },
        { filename: shipped, code: "export * from 'dev-lib/subpath';", errors: [{ messageId: 'devOnly' }] },
        { filename: shipped, code: "const load = () => import('missing');", errors: [{ messageId: 'undeclared' }] },
        // The root manifest serves tests and stories only.
        { filename: shipped, code: "import { a } from 'shared-tool';", errors: [{ messageId: 'undeclared' }] },
      ],
    });
  });

  it('lets tests, stories and scripts use dev dependencies of the package and the root', () => {
    const devFiles = [
      'src/a.test.ts',
      'src/A.stories.tsx',
      'src/A.solid-stories.tsx',
      'src/testing/a.ts',
      'vite.config.ts',
    ];
    ruleTester.run('declared-dependencies', rule, {
      valid: devFiles.map((name) => ({
        filename: file(name),
        code: "import { a } from 'dev-lib'; import { b } from 'shared-tool';",
      })),
      invalid: [
        {
          filename: file('src/a.test.ts'),
          code: "import { a } from 'missing';",
          errors: [{ messageId: 'undeclared' }],
        },
      ],
    });
  });

  it('honors the allowDev and baseline options', () => {
    ruleTester.run('declared-dependencies', rule, {
      valid: [
        { filename: shipped, code: "import { a } from 'dev-lib';", options: [{ allowDev: true }] },
        { filename: shipped, code: "import { a } from 'known-lib';", options: [{ baseline: 'baseline.json' }] },
      ],
      invalid: [
        { filename: shipped, code: "import { a } from 'known-lib';", errors: [{ messageId: 'devOnly' }] },
        {
          filename: shipped,
          code: "import { a } from 'dev-lib';",
          options: [{ baseline: 'baseline.json' }],
          errors: [{ messageId: 'devOnly' }],
        },
      ],
    });
  });
});
