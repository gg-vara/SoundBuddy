// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Modal sheet : a native <dialog>, shown by the state machine. The page closes it on Escape or a click on its
// backdrop, and tells the state machine; focus stays inside while it is open
import type { JSX } from '@solidjs/web';
import { X } from 'lucide';
import { createEffect, createMemo, createUniqueId } from 'solid-js';
import { resize } from '../animations';
import { t } from '../i18n';
import { Icon } from './Icon';

// "content" names what it shows, when it changes while open : its height follows.
// "lead" and "note" stand before and below the title, on a band of the wall
export function Sheet(props: {
  open: boolean;
  title: string;
  content?: string;
  lead?: JSX.Element;
  note?: JSX.Element;
  wide?: boolean;
  onClose: () => void;
  children: JSX.Element;
}) {
  const titleId = createUniqueId();
  let dialog!: HTMLDialogElement;
  let height = 0;

  createEffect(
    () => props.open,
    open => {
      if (open && !dialog.open) dialog.showModal();
      if (!open && dialog.open) dialog.close();
      height = dialog.offsetHeight;
    },
  );
  const content = createMemo(() => props.content);
  createEffect(
    content,
    () => {
      resize(dialog, 'height', height);
      height = dialog.offsetHeight;
    },
    { defer: true },
  );

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard closes it natively, with Escape
    <dialog
      class={['sheet', { wide: props.wide }]}
      aria-labelledby={titleId}
      ref={dialog}
      // closed by the page : Escape, or a click on the backdrop (the dialog itself, outside its content)
      onClose={() => props.onClose()}
      onClick={event => {
        if (event.target === dialog) dialog.close();
      }}
    >
      <div class="sheet-content">
        <div class={['sheet-head', { banner: props.lead !== undefined }]}>
          {props.lead}
          <div class="sheet-title">
            <h2 id={titleId}>{props.title}</h2>
            {props.note}
          </div>
          <button type="button" class="icon-button" title={t('Close')} onClick={() => dialog.close()}>
            <Icon icon={X} />
          </button>
        </div>
        {props.children}
      </div>
    </dialog>
  );
}
