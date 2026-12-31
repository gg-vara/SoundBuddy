// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import { Ellipsis, ExternalLink, FolderOpen, Info, Power, ScrollText, Settings } from 'lucide';
import { createEffect, createMemo, Show } from 'solid-js';
import { animate } from '../animations';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Icon } from './Icon';

export function Header(props: { view: View }) {
  const data = () => loaded(props.view);
  const status = () => data().status;

  let words!: HTMLSpanElement;
  const text = createMemo(() => status().text);
  createEffect(
    text,
    () => {
      animate(words, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    },
    { defer: true },
  );

  return (
    <header>
      <div class="pill" data-state={status().connectivity} title={status().text}>
        <span class="dot" />
        <span class="pill-text" ref={words}>
          {status().text}
        </span>
      </div>
      <div class="spacer" />
      <Show when={data().app.debug}>
        <span class="badge">Debug</span>
      </Show>
      <button
        type="button"
        class="icon-button"
        title={t('My %1', data().app.platformName)}
        disabled={!data().canOpenPlatform}
        onClick={() => props.view.send({ type: 'ui.command', name: 'openPlatform' })}
      >
        <Icon icon={ExternalLink} />
      </button>
      <button
        type="button"
        class="icon-button"
        title={t('Preferences')}
        onClick={() => props.view.send({ type: 'ui.openPanel', panel: 'preferences' })}
      >
        <Icon icon={Settings} />
      </button>
      <Menu view={props.view} />
    </header>
  );
}

// a popover : the page closes it on a click beside it or Escape, and tells the state machine
function Menu(props: { view: View }) {
  const data = () => loaded(props.view);
  const open = createMemo(() => regionState(props.view.snapshot(), 'menu') === 'open');

  // the state machine closes it too, after a command
  let menu!: HTMLDivElement;
  createEffect(open, isOpen => {
    if (!isOpen && menu.matches(':popover-open')) menu.hidePopover();
  });

  // arrows go round the items
  const onKeyDown = (event: KeyboardEvent) => {
    const items = [...menu.querySelectorAll('button')];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const targets: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    items.at(target % items.length)?.focus();
  };

  const version = () => {
    const { app, searchingUpdates } = data();
    const searching = searchingUpdates ? ` — ${t('Searching for updates...')}` : '';
    return `${app.name} ${app.version}${searching}`;
  };

  const updateReady = () => data().updateResult?.kind === 'ready';

  return (
    <>
      <button
        type="button"
        class="icon-button menu-button"
        title={updateReady() ? `${t('More')} (${t('Update ready')})` : t('More')}
        popovertarget="menu"
        aria-haspopup="menu"
      >
        <Icon icon={Ellipsis} />
        <Show when={updateReady()}>
          <i />
        </Show>
      </button>
      <div
        id="menu"
        class="menu"
        role="menu"
        popover="auto"
        ref={menu}
        onToggle={event => {
          props.view.send(event.newState === 'open' ? { type: 'ui.openMenu' } : { type: 'ui.closeMenu' });
          if (event.newState === 'open') menu.querySelector('button')?.focus();
        }}
        onKeyDown={onKeyDown}
      >
        <button type="button" role="menuitem" onClick={() => props.view.send({ type: 'ui.openPanel', panel: 'log' })}>
          <Icon icon={ScrollText} />
          {t('Show the log')}
        </button>
        <button type="button" role="menuitem" onClick={() => props.view.send({ type: 'ui.command', name: 'openDataFolder' })}>
          <Icon icon={FolderOpen} />
          {t('Access upload data folder')}
        </button>
        <hr />
        <button type="button" role="menuitem" onClick={() => props.view.send({ type: 'ui.openPanel', panel: 'about' })}>
          <Icon icon={Info} />
          {t('About %1', data().app.name)}
          <Show when={updateReady()}>
            <span class="menu-badge">{t('Update ready')}</span>
          </Show>
        </button>
        <div class="menu-note">{version()}</div>
        <hr />
        <button type="button" role="menuitem" onClick={() => props.view.send({ type: 'ui.command', name: 'quit' })}>
          <Icon icon={Power} />
          {t('Quit')}
        </button>
      </div>
    </>
  );
}
