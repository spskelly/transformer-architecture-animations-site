// Synchronized local narration audio controller for both classic (Series 1-3)
// and interactive (Series 4-6) players. Zero dependencies; safe no-op in Node/unit tests
// and gracefully handles browser autoplay blocks or missing audio files.

export const VOICE_KEY = 'taa.voice';

function readStoredVoice(storage) {
  try {
    const v = storage ? storage.getItem(VOICE_KEY) : null;
    if (v === 'off') return false;
    if (v === 'on') return true;
  } catch { /* blocked storage */ }
  return true;
}

function writeStoredVoice(storage, on) {
  if (!storage) return;
  try { storage.setItem(VOICE_KEY, on ? 'on' : 'off'); } catch { /* ignore */ }
}

function noopController() {
  return {
    get enabled() { return false; },
    get blocked() { return false; },
    get missing() { return true; },
    sync() {},
    seek() {},
    setTrack() {},
    toggle() { return false; },
    stop() {},
    dispose() {},
  };
}

/**
 * Create a synchronized <audio> controller for `site/audio/<sceneId>-<track>.mp3`.
 * `audioBase` should be a URL (or string) pointing to `site/audio/`.
 */
export function createNarration({
  sceneId,
  track = 'plain',
  audioBase = null,
  storage = null,
  enabled: initialEnabled = null,
  onChange = () => {},
} = {}) {
  if (typeof Audio === 'undefined' || !sceneId) return noopController();

  const base = audioBase
    ? new URL(audioBase, typeof location !== 'undefined' ? location.href : 'http://localhost/')
    : new URL('../site/audio/', import.meta.url);

  let curTrack = track === 'detail' ? 'detail' : 'plain';
  let enabled = initialEnabled !== null ? Boolean(initialEnabled) : readStoredVoice(storage);
  let blocked = false;
  let missing = false;
  let disposed = false;
  let loadedSrc = '';
  let pendingSeek = null;

  const audio = new Audio();
  audio.preload = 'none';

  const emit = () => {
    if (!disposed) onChange({ enabled, blocked, missing });
  };

  const urlFor = (tr) => new URL(`${sceneId}-${tr}.mp3`, base).href;

  const ensureSrc = (tr) => {
    const target = urlFor(tr);
    if (loadedSrc === target) return;
    loadedSrc = target;
    missing = false;
    audio.src = target;
  };

  audio.addEventListener('error', () => {
    if (!loadedSrc) return;
    missing = true;
    blocked = false;
    emit();
  });

  audio.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(Math.max(0, pendingSeek), Math.max(0, audio.duration - 0.05));
      pendingSeek = null;
    }
  });

  const safeSeek = (t) => {
    const target = Math.max(0, Number(t) || 0);
    if (audio.readyState >= 1 && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(target, Math.max(0, audio.duration - 0.05));
      pendingSeek = null;
    } else {
      pendingSeek = target;
    }
  };

  const tryPlay = (t) => {
    if (disposed || !enabled || missing) return;
    ensureSrc(curTrack);
    if (pendingSeek === null && audio.readyState >= 1 && Math.abs(audio.currentTime - t) > 0.30) {
      safeSeek(t);
    } else if (audio.readyState < 1) {
      pendingSeek = Math.max(0, Number(t) || 0);
    }
    if (!audio.paused) return;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(
        () => {
          if (blocked) { blocked = false; emit(); }
        },
        (err) => {
          if (err && err.name === 'NotAllowedError') {
            blocked = true;
            emit();
          }
        },
      );
    }
  };

  const stop = () => {
    if (!audio.paused) audio.pause();
  };

  emit();

  return {
    get enabled() { return enabled; },
    get blocked() { return blocked; },
    get missing() { return missing; },
    sync({ playing, t, track: nextTrack } = {}) {
      if (disposed) return;
      if (nextTrack && nextTrack !== curTrack) {
        curTrack = nextTrack === 'detail' ? 'detail' : 'plain';
        if (loadedSrc) {
          const wasPlaying = !audio.paused;
          ensureSrc(curTrack);
          safeSeek(t);
          if (playing && enabled && !missing) tryPlay(t);
          else if (wasPlaying) stop();
        }
      }
      if (!playing || !enabled || missing) {
        stop();
        return;
      }
      if (blocked) return; // Wait for explicit user gesture (toggle or play click)
      tryPlay(t);
    },
    seek(t, playing = false) {
      if (disposed) return;
      if (loadedSrc || (enabled && playing)) {
        ensureSrc(curTrack);
        safeSeek(t);
        if (playing && enabled && !missing) {
          blocked = false;
          tryPlay(t);
        }
      }
    },
    /** Called directly inside a user gesture (Play click / Space) to clear any autoplay block. */
    unlock(t, playing = true) {
      if (disposed) return;
      if (blocked) {
        blocked = false;
        emit();
      }
      if (playing && enabled && !missing) {
        ensureSrc(curTrack);
        safeSeek(t);
        tryPlay(t);
      } else {
        stop();
      }
    },
    setTrack(nextTrack, t, playing = false) {
      if (disposed) return;
      const norm = nextTrack === 'detail' ? 'detail' : 'plain';
      if (norm === curTrack) return;
      curTrack = norm;
      missing = false;
      if (loadedSrc || (enabled && playing)) {
        stop();
        ensureSrc(curTrack);
        safeSeek(t);
        if (playing && enabled) {
          blocked = false;
          tryPlay(t);
        }
      }
      emit();
    },
    toggle(t, playing = false) {
      if (disposed) return enabled;
      if (blocked && enabled) {
        // First click when browser blocked autoplay unmutes instead of turning off!
        blocked = false;
        if (playing && !missing) {
          ensureSrc(curTrack);
          safeSeek(t);
          tryPlay(t);
        }
        emit();
        return enabled;
      }
      enabled = !enabled;
      blocked = false;
      writeStoredVoice(storage, enabled);
      if (enabled && playing && !missing) {
        ensureSrc(curTrack);
        safeSeek(t);
        tryPlay(t);
      } else {
        stop();
      }
      emit();
      return enabled;
    },
    stop,
    dispose() {
      disposed = true;
      stop();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}
