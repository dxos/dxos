//
// Copyright 2026 DXOS.org
//

// Types of the launcher for TypeScript callers (`composer-e2e`), limited to the members they use.

export type TauriLocator = {
  getByTestId(id: string): TauriLocator;
  locator(selector: string, options?: { hasText?: string }): TauriLocator;
  first(): TauriLocator;
  count(): Promise<number>;
  isVisible(): Promise<boolean>;
  innerText(options?: { timeout?: number }): Promise<string>;
  waitFor(options?: { state?: 'visible' | 'attached' | 'detached' | 'hidden'; timeout?: number }): Promise<void>;
  click(options?: { timeout?: number; button?: 'left' | 'middle' | 'right' }): Promise<void>;
  hover(options?: { timeout?: number }): Promise<void>;
  fill(value: string, options?: { timeout?: number }): Promise<void>;
  pressSequentially(value: string, options?: { delay?: number; timeout?: number }): Promise<void>;
};

export type TauriPage = {
  url(): string;
  evaluate<Result>(fn: () => Result): Promise<Awaited<Result>>;
  evaluate<Result, Arg>(fn: (arg: Arg) => Result, arg: Arg): Promise<Awaited<Result>>;
  waitForFunction<Arg>(
    fn: (arg: Arg) => unknown,
    arg: Arg,
    options?: { timeout?: number; polling?: number },
  ): Promise<unknown>;
  waitForURL(url: RegExp | string, options?: { timeout?: number }): Promise<void>;
  screenshot(options?: { path?: string }): Promise<Buffer>;
  locator(selector: string, options?: { hasText?: string }): TauriLocator;
  getByTestId(id: string): TauriLocator;
  keyboard: { press(chord: string): Promise<void> };
};

export type LaunchTauriOptions = {
  app: string;
  width: number;
  height: number;
  scale: number;
  theme: 'dark' | 'light';
  port: number;
  headed: boolean;
  proxy?: string;
  log?: string;
  fresh?: boolean;
  onExit: (reason: string) => void;
};

export declare const launchTauri: (options: LaunchTauriOptions) => Promise<{
  page: TauriPage;
  close: () => Promise<void>;
}>;
