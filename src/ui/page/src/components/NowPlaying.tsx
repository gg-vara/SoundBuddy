// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What the music app plays, always at the bottom of the window : a new title springs in, the position goes on while playing
import { CircleStop, Music, Radio } from 'lucide';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { animate, settle } from '../animations';
import { t } from '../i18n';
import { regionState } from '../machine';
import { clock, isTrack, sourceFor, trackProgress, trackTime } from '../state';
import { loaded, type View } from '../view';
import { Badge } from './Badge';
import { Icon } from './Icon';

export function NowPlaying(props: { view: View }) {
  const data = () => loaded(props.view);
  const worker = createMemo(() => regionState(props.view.snapshot(), 'shout'));
  const waiting = () => worker() === 'starting' || worker() === 'stopping';
  const sharing = createMemo(() => worker() === 'running' || worker() === 'stopping');
  const shout = createMemo(() => (sharing() ? data().nowPlaying : null));

  const title = createMemo(() => {
    const played = shout();
    if (isTrack(played)) return played.name;
    return sharing() ? t('Nothing playing') : t('Not sharing what you play');
  });
  const details = () => {
    const played = shout();
    if (isTrack(played)) return [played.artist, played.album].filter(Boolean).join(', ');
    // what it waits for, or why it stopped
    const last = data().logs.shout.at(-1);
    return last && (sharing() || last.kind === 'issue') ? last.text : '';
  };
  const playing = createMemo(() => {
    const played = shout();
    return isTrack(played) && played.playerState === true;
  });

  // time since the last shout, ticking while playing
  const [now, setNow] = createSignal(0);
  const receivedAt = createMemo(() => (shout() ? Date.now() : 0));
  // known along with the shout : a new track never shows the time of the last one
  const elapsed = createMemo(() => Math.max(0, now() - receivedAt()));
  createEffect(
    () => [receivedAt(), playing()] as const,
    ([, isPlaying]) => {
      if (!isPlaying) return;
      const timer = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(timer);
    },
  );

  // goes on smoothly, but starts again at once for another track
  const progress = createMemo<{ position: number; back: boolean }>(previous => {
    const position = trackProgress(shout(), elapsed());
    return { position, back: position < (previous?.position ?? 0) };
  });

  const times = createMemo(() => {
    const time = trackTime(shout(), elapsed());
    return time && `${clock(time.position)} / ${clock(time.duration)}`;
  });

  // only the arrival of a new title animates : the content is never left hidden
  let meta!: HTMLDivElement;
  createEffect(
    title,
    () => {
      animate(
        meta,
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, easing: settle },
      );
    },
    { defer: true },
  );

  return (
    <footer
      class={['now', { quiet: !isTrack(shout()) }]}
      title={isTrack(shout()) ? `${title()} — ${t(playing() ? 'playing' : 'paused')}` : ''}
    >
      <div class="progress">
        <div class={{ back: progress().back }} style={{ transform: `scaleX(${progress().position.toFixed(4)})` }} />
      </div>
      <Icon icon={Music} />
      <div class="meta" ref={meta}>
        <strong>{title()}</strong> <span class="details">{details()}</span>
      </div>
      <Show when={times()}>
        <span class="times">{times()}</span>
      </Show>
      <Show when={isTrack(shout())}>
        <Badge kind="source" name={sourceFor(data(), 'listening')} title={t('Via %1', sourceFor(data(), 'listening'))} />
      </Show>
      <button
        type="button"
        class="link"
        disabled={waiting()}
        onClick={() => props.view.send(worker() === 'running' ? { type: 'ui.stop', tab: 'shout' } : { type: 'ui.start', tab: 'shout' })}
      >
        <Icon icon={sharing() ? CircleStop : Radio} />
        <span>{sharing() ? t('Stop sharing') : t('Share what I play')}</span>
      </button>
    </footer>
  );
}
