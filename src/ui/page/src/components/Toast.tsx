// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Tells for a moment what a click did, when nothing else on the page shows it
import { Check, ExternalLink, FolderOpen, type IconNode, Info, TriangleAlert } from 'lucide';
import { createEffect, createMemo } from 'solid-js';
import { animate, settle } from '../animations';
import { t } from '../i18n';
import type { Notice } from '../state';
import { loaded, type View } from '../view';
import { Icon } from './Icon';

const shownMs = 3500;

function wordsOf(notice: Notice): { icon: IconNode; text: string } {
  switch (notice.kind) {
    case 'unchanged':
      return { icon: Check, text: t('Checked again: nothing changed') };
    case 'copied':
      return notice.title === null
        ? { icon: TriangleAlert, text: t("Couldn't copy the title") }
        : { icon: Check, text: t('Copied: %1', notice.title) };
    case 'sameFailure':
      return { icon: TriangleAlert, text: t('Tried again: same problem') };
    case 'opened': {
      const isBrowser = notice.target === 'browser';
      switch (notice.outcome) {
        case 'opened':
          return isBrowser ? { icon: ExternalLink, text: t('Opened in your browser') } : { icon: FolderOpen, text: t('Folder opened') };
        case 'failed':
          return { icon: TriangleAlert, text: isBrowser ? t("Couldn't open your browser") : t("Couldn't open the folder") };
        case 'isolated':
          return { icon: Info, text: t('Trial copy: nothing opens outside of it') };
      }
    }
  }
}

export function Toast(props: { view: View }) {
  const notice = createMemo(() => loaded(props.view).notice);
  const words = createMemo(() => {
    const told = notice();
    return told ? wordsOf(told) : { icon: Info, text: '' };
  });

  let toast!: HTMLDivElement;
  let home: HTMLElement | null = null;
  createEffect(
    notice,
    told => {
      if (!told) return;
      // above the sheet open, and in it : what is outside is not read aloud
      home ??= toast.parentElement;
      (document.querySelector('dialog[open]') ?? home)?.append(toast);
      if (!toast.matches(':popover-open')) toast.showPopover();
      animate(toast, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1 }], { duration: 260, easing: settle });

      const timer = setTimeout(() => {
        const leaving = animate(toast, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in' });
        const hide = () => {
          if (toast.matches(':popover-open')) toast.hidePopover();
        };
        leaving.finished.then(hide, () => {});
      }, shownMs);
      return () => clearTimeout(timer);
    },
    { defer: true },
  );

  return (
    <div class="toast" popover="manual" role="status" ref={toast}>
      <Icon icon={words().icon} />
      {words().text}
    </div>
  );
}
