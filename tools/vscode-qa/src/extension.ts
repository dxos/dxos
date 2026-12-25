//
// Copyright 2026 DXOS.org
//

import * as vscode from 'vscode';

import { type Annotation, annotateFlows, annotateTests } from './annotate.ts';
import { type Credentials, findCheckout, readSecrets, resolveCredentials } from './credentials.ts';
import { type HoverContext, formatAge } from './format.ts';
import { type Loaded, type ReadOptions, Results } from './Results.ts';
import { type SourceTest } from './source.ts';

const SECTION = 'dxosQa';
const TOKEN_KEY = 'dxosQa.token';
const MINUTE = 60_000;

/** How often it is checked whether the results are old, and the ages on screen are written again. */
const TICK = 5 * MINUTE;

const SOURCE_PATTERN = '**/*.{test.ts,test.tsx,spec.ts,spec.tsx,stories.ts,stories.tsx}';
const SPEC_PATTERN = '**/*.mdl';
const SELECTOR: vscode.DocumentSelector = [SOURCE_PATTERN, SPEC_PATTERN].map((pattern) => ({
  scheme: 'file',
  pattern,
}));

const settings = () => vscode.workspace.getConfiguration(SECTION);

type SourceModule = typeof import('./source.ts');

let sourceModule: Promise<SourceModule | undefined> | undefined;

/** The parser is native code that ships for some platforms only; specs are annotated without it. */
const loadSource = () => {
  sourceModule ??= import('./source.ts').catch((error: unknown) => {
    console.warn('[dxos-qa] oxc-parser is not available; tests get no annotations', error);
    return undefined;
  });
  return sourceModule;
};

const mark = (color: string, shape: string): vscode.Uri =>
  vscode.Uri.parse(
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="${color}" d="${shape}"/></svg>`,
    )}`,
  );

/** Two shapes, so that the two can be told apart without their color. */
const createMarks = () => ({
  failing: vscode.window.createTextEditorDecorationType({
    gutterIconPath: mark('#e5484d', 'M4 3l4 4 4-4 1 1-4 4 4 4-1 1-4-4-4 4-1-1 4-4-4-4z'),
    gutterIconSize: 'contain',
    overviewRulerColor: new vscode.ThemeColor('testing.iconFailed'),
    overviewRulerLane: vscode.OverviewRulerLane.Left,
  }),
  flaky: vscode.window.createTextEditorDecorationType({
    gutterIconPath: mark('#d9a514', 'M8 3l6 10H2z'),
    gutterIconSize: 'contain',
    overviewRulerColor: new vscode.ThemeColor('testing.iconQueued'),
    overviewRulerLane: vscode.OverviewRulerLane.Left,
  }),
});

const findCredentials = async (secrets: vscode.SecretStorage): Promise<Credentials | undefined> => {
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(({ uri }) => uri.scheme === 'file');
  const checkouts = await Promise.all(folders.map(({ uri }) => findCheckout(uri.fsPath)));
  const files = await Promise.all(
    [...new Set(checkouts.flatMap((checkout) => checkout ?? []))].map((checkout) => readSecrets(checkout)),
  );
  return resolveCredentials({
    url: settings().inspect<string>('url')?.globalValue?.trim(),
    token: await secrets.get(TOKEN_KEY),
    variables: [process.env, ...files.flat()],
  });
};

export const activate = (context: vscode.ExtensionContext) => {
  const changed = new vscode.EventEmitter<void>();
  const marks = createMarks();
  const statusItem = vscode.window.createStatusBarItem('dxosQa.status', vscode.StatusBarAlignment.Right, 90);
  statusItem.name = 'DXOS QA';

  const results = new Results({ directory: context.globalStorageUri.fsPath, onChange: () => update() });

  const readOptions = async (): Promise<ReadOptions> => ({
    credentials: await findCredentials(context.secrets),
    days: settings().get<number>('days', 30),
    branch: settings().get<string>('branch', '').trim(),
  });

  const refresh = async (force = false) => {
    const maxAge = force ? 0 : settings().get<number>('refreshMinutes', 30) * MINUTE;
    await results.refresh(await readOptions(), maxAge);
  };

  const hoverContext = ({ totals }: Loaded): HoverContext => ({
    days: settings().get<number>('days', 30),
    branch: settings().get<string>('branch', '').trim(),
    readAt: totals.readAt,
    now: Date.now(),
  });

  /** The last tests of a file that parsed, so that a line half typed does not take every annotation away. */
  const parsed = new WeakMap<vscode.TextDocument, readonly SourceTest[]>();
  const annotated = new WeakMap<
    vscode.TextDocument,
    { version: number; loaded: Loaded; annotations: Promise<Annotation[]> }
  >();

  const compute = async (document: vscode.TextDocument, loaded: Loaded): Promise<Annotation[]> => {
    const file = document.uri.fsPath;
    if (file.endsWith('.mdl')) {
      return annotateFlows({ file, text: document.getText() }, loaded);
    }
    const source = await loadSource();
    if (!source) {
      return [];
    }
    const tests = source.findTests(file, document.getText()) ?? parsed.get(document) ?? [];
    parsed.set(document, tests);
    return annotateTests({ file, tests, story: source.isStoryFile(file) }, loaded);
  };

  /** Shared by the lines, the hovers and the marks, which ask one after another. */
  const annotationsOf = async (document: vscode.TextDocument): Promise<Annotation[]> => {
    const { loaded } = results;
    if (!loaded || !vscode.languages.match(SELECTOR, document)) {
      return [];
    }
    const known = annotated.get(document);
    if (known?.version === document.version && known.loaded === loaded) {
      return known.annotations;
    }
    const annotations = compute(document, loaded);
    annotated.set(document, { version: document.version, loaded, annotations });
    return annotations;
  };

  const updateMarks = async (editor: vscode.TextEditor) => {
    const { version } = editor.document;
    const annotations = await annotationsOf(editor.document);
    if (editor.document.version !== version) {
      return;
    }
    const rangesOf = (state: Annotation['state']) =>
      annotations
        .filter((annotation) => annotation.state === state)
        .map(({ line }) => new vscode.Range(line, 0, line, 0));
    editor.setDecorations(marks.failing, rangesOf('failing'));
    editor.setDecorations(marks.flaky, rangesOf('flaky'));
  };

  const updateStatus = () => {
    const { status, loaded } = results;
    const age =
      loaded && `Results read ${formatAge(loaded.totals.readAt, Date.now())}, ${loaded.totals.tests.length} tests.`;
    switch (status.type) {
      case 'no-token':
        statusItem.text = '$(key) QA: no token';
        statusItem.tooltip = 'Tests are not annotated, because there is no token for the QA service. Click to set one.';
        statusItem.command = 'dxosQa.setToken';
        break;
      case 'failed':
        statusItem.text = '$(warning) QA';
        statusItem.tooltip = [status.message, age, 'Click to try again.'].filter(Boolean).join('\n');
        statusItem.command = 'dxosQa.refresh';
        break;
      case 'reading':
        statusItem.text = '$(sync~spin) QA';
        statusItem.tooltip = ['Reading results from the QA service.', age].filter(Boolean).join('\n');
        statusItem.command = undefined;
        break;
      case 'ready':
        statusItem.text = '$(beaker) QA';
        statusItem.tooltip = [
          age,
          loaded?.totals.truncated && 'There were more tests than one answer holds; the rest have no annotation.',
          'Click to read them again.',
        ]
          .filter(Boolean)
          .join('\n');
        statusItem.command = 'dxosQa.refresh';
        break;
    }
    statusItem.show();
  };

  const updateAllMarks = () => {
    for (const editor of vscode.window.visibleTextEditors) {
      void updateMarks(editor);
    }
  };

  const update = () => {
    updateStatus();
    changed.fire();
    updateAllMarks();
  };

  const timer = setInterval(() => {
    // A window nobody looks at has no use for new results, and reads them when it is in front again.
    if (vscode.window.state.focused) {
      changed.fire();
      void refresh();
    }
  }, TICK);

  context.subscriptions.push(
    changed,
    statusItem,
    marks.failing,
    marks.flaky,
    { dispose: () => clearInterval(timer) },
    vscode.languages.registerCodeLensProvider(SELECTOR, {
      onDidChangeCodeLenses: changed.event,
      provideCodeLenses: async (document) => {
        const { loaded } = results;
        if (!loaded || !settings().get<boolean>('codeLens', true)) {
          return [];
        }
        const hover = hoverContext(loaded);
        return (await annotationsOf(document)).map(
          ({ line, lens }) =>
            new vscode.CodeLens(new vscode.Range(line, 0, line, 0), { title: lens(hover), command: '' }),
        );
      },
    }),
    vscode.languages.registerHoverProvider(SELECTOR, {
      provideHover: async (document, position) => {
        const { loaded } = results;
        const annotation = (await annotationsOf(document)).find(({ line }) => line === position.line);
        return loaded && annotation
          ? new vscode.Hover(new vscode.MarkdownString(annotation.hover(hoverContext(loaded))))
          : undefined;
      },
    }),
    vscode.commands.registerCommand('dxosQa.refresh', () => refresh(true)),
    vscode.commands.registerCommand('dxosQa.setToken', async () => {
      const token = await vscode.window.showInputBox({
        title: 'DXOS QA: token',
        prompt: 'A token of the QA service with the scope "read". It is kept in the secret storage of VS Code.',
        password: true,
        ignoreFocusOut: true,
      });
      if (token?.trim()) {
        await context.secrets.store(TOKEN_KEY, token.trim());
      }
    }),
    vscode.commands.registerCommand('dxosQa.clearToken', () => context.secrets.delete(TOKEN_KEY)),
    // Also for a change made in another window.
    context.secrets.onDidChange(({ key }) => key === TOKEN_KEY && void refresh(true)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`${SECTION}.codeLens`)) {
        changed.fire();
      }
      if (['url', 'days', 'branch'].some((name) => event.affectsConfiguration(`${SECTION}.${name}`))) {
        void refresh();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => void refresh()),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      for (const editor of vscode.window.visibleTextEditors) {
        if (editor.document === document) {
          void updateMarks(editor);
        }
      }
    }),
    vscode.window.onDidChangeVisibleTextEditors(updateAllMarks),
    vscode.window.onDidChangeWindowState(({ focused }) => focused && void refresh()),
  );

  updateStatus();
  void refresh();
};

export const deactivate = () => {};
