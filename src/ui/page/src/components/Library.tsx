// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What the last check of the library says, and what to do next : check, log in, send, then open the platform
import { CloudUpload, ExternalLink, type IconNode, LogIn, RotateCw, ScanSearch } from 'lucide';
import { createEffect, createMemo, onSettled, Show } from 'solid-js';
import { animate, resize, settle } from '../animations';
import { t } from '../i18n';
import { regionState } from '../machine';
import { type LibraryStep, sourceFor } from '../state';
import { loaded, type View } from '../view';
import { Icon } from './Icon';
import { Shelf } from './Shelf';
import { Sources } from './Sources';
import { Swap } from './Swap';

interface Said {
  headline: string;
  details: string;
  failed: boolean;
}

interface Step {
  icon: IconNode;
  label: string;
  run: () => void;
  checks: boolean; // the library again
}

export function Library(props: { view: View }) {
  const data = () => loaded(props.view);
  const library = () => data().library;
  const progress = createMemo(() => regionState(props.view.snapshot(), 'progress'));
  const busy = createMemo(() => regionState(props.view.snapshot(), 'feeder') !== 'idle' || progress() !== 'hidden');
  const telling = createMemo(() => progress() === 'shown' || progress() === 'ending');
  const number = createMemo(() => new Intl.NumberFormat(data().app.language));
  const count = (value: number) => number().format(value);
  const check = () => props.view.send({ type: 'ui.check' });

  // the last one stays told until the end, however soon it was done
  const running = createMemo<LibraryStep>(previous => data().libraryRun.step ?? previous ?? 'reading');

  const say = (): Said => {
    const { app, libraryRun } = data();
    const read = library();
    if (telling()) {
      return running() === 'sending'
        ? { headline: t('Sending %1 tracks', count(read?.tracks ?? 0)), details: t('On their way to %1.', app.platformName), failed: false }
        : { headline: t('Reading your library'), details: t('Looking for missing details.'), failed: false };
    }
    if (libraryRun.failedStep) {
      const headline = libraryRun.failedStep === 'sending' ? t("Couldn't send your library") : t("Couldn't read your library");
      return { headline, details: libraryRun.failure, failed: true };
    }
    if (!read) {
      return {
        headline: t("Let's see what's in your library"),
        details: t('Checking stays on this computer. Nothing is sent.'),
        failed: false,
      };
    }
    return { headline: result(read), details: advice(read), failed: false };
  };

  const result = ({ tracks, leftOut, sent }: { tracks: number; leftOut: number; sent: boolean }) => {
    if (sent) return t('%1 tracks are online', count(tracks));
    if (leftOut === 0) return t('%1 tracks are ready', count(tracks));
    return leftOut === 1 ? t('1 track is incomplete') : t('%1 tracks are incomplete', count(leftOut));
  };

  const advice = ({ tracks, leftOut, sent }: { tracks: number; leftOut: number; sent: boolean }) => {
    if (leftOut === 0) return t('Not a single detail missing. Bon appétit!');
    if (sent) {
      return leftOut === 1
        ? t('1 incomplete track stayed on this computer.')
        : t('%1 incomplete tracks stayed on this computer.', count(leftOut));
    }
    if (tracks === 0) return t('Fix them in %1, then check again.', sourceFor(data(), 'library'));
    const source = sourceFor(data(), 'library');
    return data().canOpenPlatform
      ? t('Fix them in %1, or send the other %2 now.', source, count(tracks))
      : t('Fix them in %1, or log in to send the other %2.', source, count(tracks));
  };

  // until a run is worth telling, what was said stands : its result may come right away
  const said = createMemo<Said>(previous => (previous && busy() && !telling() ? previous : say()));

  const nextStep = (): Step => {
    const { canOpenPlatform, app, libraryRun } = data();
    const read = library();
    if (!read) return { icon: ScanSearch, label: t('Check my library'), run: check, checks: true };
    // nothing to send, or nothing sure
    if (read.tracks === 0 || libraryRun.failedStep === 'reading') {
      return { icon: RotateCw, label: t('Check again'), run: check, checks: true };
    }
    if (!canOpenPlatform) {
      return {
        icon: LogIn,
        label: t('Log in to send'),
        run: () => props.view.send({ type: 'ui.openPanel', panel: 'login' }),
        checks: false,
      };
    }
    if (read.sent) {
      return {
        icon: ExternalLink,
        label: t('Open %1', app.platformName),
        run: () => props.view.send({ type: 'ui.command', name: 'openPlatform' }),
        checks: false,
      };
    }
    return {
      icon: CloudUpload,
      label: t('Send %1 tracks', count(read.tracks)),
      run: () => props.view.send({ type: 'ui.start', tab: 'feeder' }),
      checks: false,
    };
  };

  // the button keeps its words for as long as it works
  const step = createMemo<Step>(previous => (previous && busy() ? previous : nextStep()));

  // more or fewer lines said : what is below follows, rather than jumping
  let words!: HTMLDivElement;
  let below!: HTMLDivElement;
  onSettled(() => {
    let last: DOMRect | undefined;
    const observer = new ResizeObserver(() => {
      const now = words.getBoundingClientRect();
      if (last && last.width === now.width && last.height !== now.height) {
        animate(below, [{ transform: `translateY(${last.height - now.height}px)` }, { transform: 'none' }], {
          duration: 260,
          easing: settle,
        });
      }
      last = now;
    });
    observer.observe(words);
    return () => observer.disconnect();
  });

  return (
    <section class="panel library">
      <div class="library-content">
        <div class="say" ref={words}>
          <div class="say-text" aria-live="polite">
            <h1>
              <Swap text={said().headline} />
            </h1>
            <p class={{ failed: said().failed }}>
              <Swap text={said().details} named />
            </p>
          </div>
          <div class="say-actions">
            <Show when={library() && !step().checks}>
              <CheckAgain busy={busy()} onCheck={check} />
            </Show>
            <NextStep step={step()} busy={busy()} telling={telling()} />
          </div>
        </div>
        <div class="below" ref={below}>
          <Sources view={props.view} />
          <Shelf
            report={props.view.snapshot().context.report}
            exported={props.view.snapshot().context.exported}
            onShowExported={() => props.view.send({ type: 'ui.showExported' })}
            onCopied={title => props.view.send({ type: 'ui.copied', title })}
            library={library()}
            working={telling()}
            outdated={said().failed && data().libraryRun.failedStep === 'reading'}
            language={data().app.language}
            source={sourceFor(data(), 'library')}
          />
        </div>
      </div>
    </section>
  );
}

function CheckAgain(props: { busy: boolean; onCheck: () => void }) {
  let link!: HTMLButtonElement;
  onSettled(() => {
    animate(link, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  });

  return (
    <button
      type="button"
      class="link"
      title={t('Check again')}
      aria-disabled={props.busy ? 'true' : 'false'}
      onClick={() => !props.busy && props.onCheck()}
      ref={link}
    >
      <Icon icon={RotateCw} />
      <span class="if-room">{t('Check again')}</span>
    </button>
  );
}

// the one button to press now. Never "disabled", which would lose the keyboard's focus at each step
function NextStep(props: { step: Step; busy: boolean; telling: boolean }) {
  let button!: HTMLButtonElement;
  let width = 0;
  const label = createMemo(() => props.step.label);
  createEffect(label, () => {
    resize(button, 'width', width);
    width = button.offsetWidth;
  });

  return (
    <button
      type="button"
      class={['button', 'primary', { busy: props.telling }]}
      aria-disabled={props.busy ? 'true' : 'false'}
      // a double click is for this step, not for the next one, which would send
      onClick={event => !props.busy && event.detail < 2 && props.step.run()}
      ref={button}
    >
      <span class="button-icon">
        <span class="spinner" />
        <Icon icon={props.step.icon} />
      </span>
      <Swap text={props.step.label} />
    </button>
  );
}
