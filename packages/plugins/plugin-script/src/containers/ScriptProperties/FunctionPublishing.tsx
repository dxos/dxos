//
// Copyright 2024 DXOS.org
//

import { Octokit } from '@octokit/core';
import React, { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as SettingsOperation from '@dxos/app-toolkit/SettingsOperation';
import { Entity, Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { AccessToken } from '@dxos/link';
import { log } from '@dxos/log';
import { isManagedAccessToken } from '@dxos/protocols';
import { Form } from '@dxos/react-ui-form';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as SystemButton from '@dxos/react-ui/SystemButton';
import { kebabize } from '@dxos/util';

import { meta } from '#meta';
import { Script } from '#types';

export type FunctionPublishingProps = { object: Script.Script };

// TODO(burdon): Move to separate tab?
export const FunctionPublishing = ({ object }: FunctionPublishingProps) => {
  const { t } = UiHooks.useTranslation(meta.profile.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const db = Entity.getDatabase(object);

  // Gists belong to a person: an App connection's token is custodied by EDGE and cannot create one.
  const githubToken = useQuery(db, Filter.type(AccessToken.AccessToken, { source: 'github.com' })).find(
    ({ token }) => !isManagedAccessToken(token),
  );
  const gistKey = Entity.getMeta(object).keys.find(({ source }) => source === 'github.com');
  const [gistUrl, setGistUrl] = useState<string | undefined>();

  UiHooks.useAsyncEffect(async () => {
    const token = githubToken?.token;
    const gistId = gistKey?.id;
    if (!token || !gistId) {
      setGistUrl(undefined);
      return;
    }

    try {
      const octokit = new Octokit({ auth: githubToken.token });
      const response = await octokit.request('GET /gists/{gist_id}', {
        gist_id: gistId,
      });
      setGistUrl(response.data.html_url);
    } catch (err) {
      log.catch(err);
      setGistUrl(undefined);
    }
  }, [githubToken, gistKey]);

  const handleOpenTokenManager = useCallback(
    () =>
      invokePromise(SettingsOperation.Open, {
        plugin: 'org.dxos.plugin.token-manager',
      }),
    [invokePromise],
  );

  const [publishing, setPublishing] = useState(false);
  const handlePublish = useCallback(async () => {
    if (!githubToken) {
      return;
    }
    setPublishing(true);
    const octokit = new Octokit({ auth: githubToken.token });
    const source = Script.getText(object);
    if (!source) {
      setPublishing(false);
      return;
    }
    const filename = object.name ? kebabize(object.name) : 'composer-script';
    const files = { [`${filename}.ts`]: { content: source.content } };

    try {
      // TODO(wittjosiah): Factor out to intent.
      const meta = Entity.getMeta(object);
      const githubKey = meta.keys.find(({ source }) => source === 'github.com');
      const gistId = githubKey?.id;
      if (gistId) {
        await octokit.request('PATCH /gists/{gist_id}', {
          gist_id: gistId,
          files,
        });
      } else {
        const response = await octokit.request('POST /gists', {
          public: true,
          files,
        });
        const gistId = response.data.id;
        if (gistId) {
          Entity.update(object, (object) => {
            Entity.getMeta(object).keys.push({ source: 'github.com', id: gistId });
          });
        }
      }
    } finally {
      setPublishing(false);
    }
  }, [object, githubToken]);

  return (
    <Form.FieldSet label={t('script-publish-settings.label')} description={t('script-publish-settings.description')}>
      {!githubToken && (
        <Layout.Flex column classNames='py-form-gap'>
          <Banner.Root valence='info'>
            <Banner.Title>{t('no-github-token.label')}</Banner.Title>
          </Banner.Root>
          <Layout.Flex classNames='pt-form-gap'>
            <Button.Root onClick={handleOpenTokenManager}>{t('open-token-manager.label')}</Button.Root>
          </Layout.Flex>
        </Layout.Flex>
      )}

      {githubToken && (
        <Layout.Flex gap='sm' justify='end'>
          {gistUrl && <SystemButton.Clipboard iconOnly value={gistUrl} />}
          <Button.Root disabled={publishing} onClick={handlePublish}>
            {t('publish.label')}
          </Button.Root>
        </Layout.Flex>
      )}
    </Form.FieldSet>
  );
};

FunctionPublishing.displayName = 'FunctionPublishing';
