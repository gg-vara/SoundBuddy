// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What the last check of the library says, and what to do next : check, send, then open the platform
import { CloudUpload, ExternalLink, type IconNode, LogIn, RotateCw, ScanSearch } from 'lucide';
import { createMemo, Show } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Icon } from './Icon';
import { Shelf } from './Shelf';

export function Library(props: { view: View }) {
  const data = () => loaded(props.view);
  const library = () => data().library;
  const musicApp = () => data().app.musicApp;
  const busy = createMemo(() => regionState(props.view.snapshot(), 'feeder') !== 'idle');
  const number = createMemo(() => new Intl.NumberFormat(data().app.language));
  const count = (value: number) => number().format(value);
  const check = () => props.view.send({ type: 'ui.check' });

  const lastMessage = () => data().logs.feeder.at(-1);
  // why the last run failed
  const issue = () => (!busy() && lastMessage()?.kind === 'issue' ? lastMessage()?.text : undefined);

  const headline = () => {
    const read = library();
    if (!read) return t("Let's see what's in your %1", musicApp());
    if (read.sent) return t('%1 tracks are online', count(read.tracks));
    if (read.leftOut === 0) return t('%1 tracks are ready', count(read.tracks));
    return read.leftOut === 1 ? t("1 track can't go yet") : t("%1 tracks can't go yet", count(read.leftOut));
  };

  const details = () => {
    const read = library();
    if (!read) return t('Checking stays on this computer. Nothing is sent.');
    if (read.leftOut === 0) return t('Not a single detail missing. Bon appétit!');
    if (read.sent) return t('%1 stayed behind, for want of the details below.', count(read.leftOut));
    return t('Fix them in %1, or send the other %2 now.', musicApp(), count(read.tracks));
  };

  return (
    <section class="panel library">
      <div class="say">
        <div class="say-text" aria-live="polite">
          <h1>{headline()}</h1>
          <p class={{ failed: issue() !== undefined }}>{busy() ? (lastMessage()?.text ?? '') : (issue() ?? details())}</p>
        </div>
        <Show when={library()}>
          <button type="button" class="link" disabled={busy()} onClick={check}>
            <Icon icon={RotateCw} />
            <span>{t('Check again')}</span>
          </button>
        </Show>
        <NextStep view={props.view} busy={busy()} count={count} onCheck={check} />
      </div>
      <Shelf
        report={library() ? props.view.snapshot().context.report : []}
        checked={library() !== null}
        musicApp={musicApp()}
        language={data().app.language}
      />
    </section>
  );
}

// the one button to press now
function NextStep(props: { view: View; busy: boolean; count: (value: number) => string; onCheck: () => void }) {
  const data = () => loaded(props.view);

  const step = (): { icon: IconNode; label: string; run: () => void } => {
    const { library, canOpenPlatform, app } = data();
    if (!library) return { icon: ScanSearch, label: t('Check my library'), run: props.onCheck };
    if (!canOpenPlatform) {
      return { icon: LogIn, label: t('Log in to send'), run: () => props.view.send({ type: 'ui.openPanel', panel: 'preferences' }) };
    }
    if (library.sent) {
      return {
        icon: ExternalLink,
        label: t('Open %1', app.platformName),
        run: () => props.view.send({ type: 'ui.command', name: 'openPlatform' }),
      };
    }
    return {
      icon: CloudUpload,
      label: t('Send %1 tracks', props.count(library.tracks)),
      run: () => props.view.send({ type: 'ui.start', tab: 'feeder' }),
    };
  };

  return (
    <button type="button" class={['button', 'primary', { busy: props.busy }]} disabled={props.busy} onClick={() => step().run()}>
      <span class="spinner" />
      <Icon icon={step().icon} />
      {step().label}
    </button>
  );
}
