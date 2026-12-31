// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What is running, and whether a newer version exists
import { Code, ExternalLink, FolderOpen, Monitor, RefreshCw } from 'lucide';
import { createMemo, Show } from 'solid-js';
import appIcon from '../../../../../resources/icons/svg/app.svg?inline';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Icon } from './Icon';
import { Setting } from './Setting';
import { Sheet } from './Sheet';

export function AboutSheet(props: { view: View }) {
  const data = () => loaded(props.view);
  const app = () => data().app;
  const open = createMemo(() => regionState(props.view.snapshot(), 'panel') === 'about');

  const updateStatus = () => {
    const { searchingUpdates, updateResult } = data();
    if (searchingUpdates) return t('Searching for updates...');

    switch (updateResult?.kind) {
      case undefined:
        return '';
      case 'ready':
        return t('Version %1 is ready : it will be installed at the next launch.', updateResult.version);
      case 'upToDate':
        return t('Up to date.');
      case 'notInstalled':
        return t('Updates are only available for installed versions of %1.', app().name);
      case 'failed':
        return `${t('Error while checking updates')} : ${updateResult.error}`;
    }
  };

  // may break after each folder, rather than anywhere
  const dataFolder = () => app().dataFolder.replace(/[\\/]/g, '$&\u200b');

  const close = () => props.view.send({ type: 'ui.closePanel' });

  return (
    <Sheet
      open={open()}
      title={app().name}
      lead={<img src={appIcon} alt="" />}
      note={
        <p>
          {`${t('Version')} ${app().version}`}
          <Show when={app().debug}>
            <span class="count">{t('Debug')}</span>
          </Show>
        </p>
      }
      onClose={close}
    >
      <div>
        <Setting icon={RefreshCw} title={t('Updates')} hint={updateStatus()} failed={data().updateResult?.kind === 'failed'}>
          <button
            type="button"
            class="button"
            disabled={data().searchingUpdates}
            onClick={() => props.view.send({ type: 'ui.command', name: 'checkUpdates' })}
          >
            {t('Check')}
          </button>
        </Setting>
        <Setting icon={FolderOpen} title={t('Data folder')} hint={dataFolder()}>
          <button type="button" class="button" onClick={() => props.view.send({ type: 'ui.command', name: 'openDataFolder' })}>
            {t('Open')}
          </button>
        </Setting>
        <Setting icon={Code} title={t('Source code')} hint="GPL-3.0-or-later">
          <button type="button" class="button" onClick={() => props.view.send({ type: 'ui.command', name: 'openRepository' })}>
            <Icon icon={ExternalLink} />
            {t('View on GitHub')}
          </button>
        </Setting>
        <Setting icon={Monitor} title={t('System')} hint={app().system} />
      </div>
      <p class="about-note">{app().copyright}</p>
    </Sheet>
  );
}
