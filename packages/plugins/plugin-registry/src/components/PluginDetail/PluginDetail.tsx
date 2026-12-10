//
// Copyright 2025 DXOS.org
//

import React, { type ReactNode, useMemo } from 'react';

import type * as Plugin from '@dxos/app-framework/Plugin';
import type * as PluginManager from '@dxos/app-framework/PluginManager';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { MarkdownView } from '@dxos/react-ui-markdown';
import * as Button from '@dxos/react-ui/Button';
import * as Carousel from '@dxos/react-ui/Carousel';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Select from '@dxos/react-ui/Select';
import * as Util from '@dxos/react-ui/Util';

import { RegistryNamespace } from '../../namespace.ts';
import { Detail } from '../Detail/index.ts';
import { PluginFailureBadge } from '../PluginFailureBadge/index.ts';

export type PluginDetailProps = {
  plugin: Plugin.Plugin;
  /** Scope control for this one plugin, rendered under the enable switch. */
  scope?: ReactNode;
  enabled?: boolean;
  /** True while an in-flight install is running. Disables the install button. */
  installing?: boolean;
  /** True while an in-flight update is running. Disables the update button. */
  updating?: boolean;
  /** True when the catalog has a newer version than the one installed. */
  hasUpdate?: boolean;
  /** Currently installed version tag (used to mark the matching select option). */
  installedVersionTag?: string;
  /** Currently selected version tag in the picker. */
  selectedVersionTag?: string;
  /** Available versions of this plugin from the catalog. When non-empty, a version picker is shown. */
  versions?: readonly Plugin.Release[];
  /**
   * Ids of plugins this plugin declares as dependencies (direct only). Rendered
   * under a "Requires" heading so the user can see what enabling this plugin
   * will auto-enable.
   */
  dependencies?: readonly string[];
  /**
   * Ids of plugins that declare this plugin as a dependency (direct only).
   * Rendered under a "Required by" heading so the user understands the
   * downstream impact of disabling this plugin.
   */
  dependents?: readonly string[];
  /**
   * Failure record for this plugin, if any. When present a warning badge is
   * rendered next to the plugin name in the header.
   */
  failure?: PluginManager.PluginFailure;
  onEnabledChange?: (enabled: boolean) => void;
  /**
   * When provided, the plugin is not installed and an Install button is shown
   * in place of the enable Switch.
   */
  onInstall?: () => void;
  /**
   * Called when the user clicks Install on the version picker.
   */
  onInstallVersion?: () => void;
  /**
   * Called when the user activates a dependency / dependent chip. When
   * provided, chips are rendered as buttons that fire this handler with the
   * target plugin id; when omitted, chips are non-interactive labels.
   */
  onNavigateToPlugin?: (pluginId: string) => void;
  /**
   * Called when the user activates the in-app spec viewer link. When provided
   * (i.e. the plugin bundles its MDL via `Plugin.Meta.specContent`), a second
   * "View specification" link is rendered next to the external spec link.
   */
  onOpenSpec?: () => void;
  /**
   * Resolves a plugin id to its display name for dependency / dependent
   * chip labels. The component delegates the lookup to the parent so each
   * surface can decide how to source names (e.g. `Plugin.Meta.name` from the
   * registered plugin set). When omitted, chips render the raw id.
   */
  onResolvePluginName?: (pluginId: string) => string;
  /**
   * When provided, an Uninstall button is rendered. Leave undefined for core
   * or non-removable plugins.
   */
  onUninstall?: () => void;
  /**
   * When provided and the plugin is installed with a newer catalog version available,
   * an Update button is shown in place of the enable Switch.
   */
  onUpdate?: () => void;
  /**
   * Called when the user selects a different version in the picker.
   */
  onVersionChange?: (tag: string) => void;
};

export const PluginDetail = Util.composable<HTMLDivElement, PluginDetailProps>(
  (
    {
      plugin,
      scope,
      enabled,
      installing,
      updating,
      hasUpdate,
      installedVersionTag,
      selectedVersionTag,
      versions,
      dependencies,
      dependents,
      failure,
      onEnabledChange,
      onInstall,
      onInstallVersion,
      onNavigateToPlugin,
      onOpenSpec,
      onResolvePluginName,
      onUninstall,
      onUpdate,
      onVersionChange,
      ...props
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(RegistryNamespace.key);
    const themeMode = Hooks.useThemeMode();
    const layout = ToolkitHooks.useLayout();
    // On a phone the 4rem gutters would leave the content narrower than the gutters themselves.
    const isMobile = layout.mode === 'mobile';
    const { key: slug, name, author, description, homePage, source, screenshots, icon: rawIcon } = plugin.meta.profile;
    const iconKey = rawIcon?.key ?? 'ph--circle--regular';
    const iconHue = rawIcon?.hue ?? 'neutral';

    const versionItems = useMemo(
      () =>
        (versions ?? []).map(({ version }) => ({
          value: version,
          label: installedVersionTag === version ? `${version} (${t('installed.label')})` : version,
        })),
      [versions, installedVersionTag, t],
    );

    const resolvedScreenshots = (screenshots ?? [])
      .map((entry) => (themeMode === 'dark' ? (entry.dark ?? entry.light) : (entry.light ?? entry.dark)))
      .filter((url): url is string => typeof url === 'string' && url.length > 0);

    return (
      <Detail.Root {...Util.composableProps(props)} compact={isMobile} ref={forwardedRef}>
        <Detail.Header
          icon={iconKey}
          hue={iconHue}
          compact={isMobile}
          title={name}
          badge={failure && <PluginFailureBadge failure={failure} size='lg' />}
          action={
            onInstall ? (
              <Button.Root size='md' variant='primary' disabled={installing} onClick={onInstall}>
                {installing ? t('installing.label') : t('install.label')}
              </Button.Root>
            ) : (
              <Field.Root>
                <Input.Switch
                  classNames='self-center'
                  checked={enabled}
                  onCheckedChange={({ checked }) => onEnabledChange?.(checked)}
                />
              </Field.Root>
            )
          }
          subtitle={
            <>
              {slug}
              {author && (
                <span className='dx-tag dx-tag-inline' data-hue='info'>
                  {author}
                </span>
              )}
            </>
          }
        />

        {scope && <Detail.Section title={t('plugin-scope.section.title')}>{scope}</Detail.Section>}

        {description && (
          <Detail.Section title={t('description.label')}>
            <MarkdownView classNames='text-fg-muted' content={description} />
          </Detail.Section>
        )}

        {resolvedScreenshots.length > 0 && (
          <Detail.Section title={t('preview.label')}>
            <Carousel.Root count={resolvedScreenshots.length}>
              <Carousel.ItemGroup>
                {resolvedScreenshots.map((src, index) => (
                  <Carousel.Item key={src} index={index} src={src} alt={name} />
                ))}
              </Carousel.ItemGroup>
              <Carousel.IndicatorGroup />
            </Carousel.Root>
          </Detail.Section>
        )}

        <Detail.Section title={t('resources.label')}>
          <Layout.Flex gap='md' align='center'>
            {homePage && <Detail.Link href={homePage}>{t('home-page.label')}</Detail.Link>}
            {onOpenSpec && <Detail.Chip id={slug} name={t('open-spec.label')} onClick={onOpenSpec} />}
            {source && <Detail.Link href={source}>{t('source.label')}</Detail.Link>}
          </Layout.Flex>
        </Detail.Section>

        {dependencies && dependencies.length > 0 && (
          <Detail.Section title={t('dependencies.label')}>
            <Layout.Flex wrap gap='xs'>
              {dependencies.map((depId) => (
                <Detail.Chip
                  key={depId}
                  id={depId}
                  name={onResolvePluginName?.(depId) ?? depId}
                  onClick={onNavigateToPlugin}
                />
              ))}
            </Layout.Flex>
          </Detail.Section>
        )}

        {dependents && dependents.length > 0 && (
          <Detail.Section title={t('dependents.label')}>
            <Layout.Flex wrap gap='xs'>
              {dependents.map((dependentId) => (
                <Detail.Chip
                  key={dependentId}
                  id={dependentId}
                  name={onResolvePluginName?.(dependentId) ?? dependentId}
                  onClick={onNavigateToPlugin}
                />
              ))}
            </Layout.Flex>
          </Detail.Section>
        )}

        {versions && versions.length > 0 && (
          <Detail.Section title={t('versions.label')}>
            <Layout.Flex gap='sm' align='center'>
              <Select.Root
                items={versionItems}
                value={selectedVersionTag ? [selectedVersionTag] : []}
                onValueChange={({ value: [value] }) => value && onVersionChange?.(value)}
              >
                <Select.Trigger classNames='min-w-32' />
                <Select.Content>
                  {versionItems.map((item) => (
                    <Select.Item key={item.value} item={item} />
                  ))}
                </Select.Content>
              </Select.Root>
              {onInstallVersion && (
                <Button.Root
                  size='md'
                  variant='primary'
                  disabled={installing || selectedVersionTag === installedVersionTag}
                  onClick={onInstallVersion}
                >
                  {installing ? t('installing.label') : t('install-version.label')}
                </Button.Root>
              )}
            </Layout.Flex>
          </Detail.Section>
        )}

        {(onUninstall || (hasUpdate && onUpdate) || updating) && (
          <Layout.Flex gap='sm' classNames='col-start-2 col-span-2'>
            {updating ? (
              <Button.Root variant='primary' disabled>
                {t('updating.label')}
              </Button.Root>
            ) : hasUpdate && onUpdate ? (
              <Button.Root variant='primary' onClick={onUpdate}>
                {t('update.label')}
              </Button.Root>
            ) : null}
            {onUninstall && <Button.Root onClick={onUninstall}>{t('uninstall.label')}</Button.Root>}
          </Layout.Flex>
        )}
      </Detail.Root>
    );
  },
);

PluginDetail.displayName = 'PluginDetail';
