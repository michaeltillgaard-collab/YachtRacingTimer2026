import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Clock, Flag, RefreshCw, Volume2 } from 'lucide-react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

type StartMode = 'fleet' | 'clock';
type SetupScreen = 'choose' | 'fleet-setup' | 'clock-setup';

const START_SHOWN_MS = 5000;
const BEEP_LAST_SEC = 5;
const HOLD_CANCEL_MS = 900;
const FLEET_PRESETS = [5, 4, 3] as const;

const STORE = {
  last: 'racetimer.last',
  target: 'racetimer.target',
  mode: 'racetimer.mode',
  fleetMin: 'racetimer.fleetMin',
} as const;

const pad = (n: number) => String(n).padStart(2, '0');

const formatClock = (d: Date) =>
  `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const formatTimer = (totalSec: number, withPlus: boolean) => {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const t = h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  return withPlus ? `+${t}` : t;
};

const saveStorage = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted environments
  }
};

const loadStorage = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

function getDigitSizeClass(length: number): string {
  if (length <= 5) return 'text-[min(29.6vw,48vh)]';
  if (length === 6) return 'text-[min(24.7vw,48vh)]';
  if (length <= 8) return 'text-[min(18.5vw,48vh)]';
  return 'text-[min(16.4vw,48vh)]';
}

/**
 * Isolated live clock so setup inputs never re-render every 50ms while typing.
 */
const LiveClock: React.FC = () => {
  const [clockText, setClockText] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const update = () => setClockText(formatClock(new Date()));
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex items-baseline justify-center gap-3">
      <span className="text-[0.95rem] text-[#9a9a9a]">Time now</span>
      <span className="font-mono text-[min(8.5vw,7.5vh)] leading-none font-bold text-[#ff2a1f] tabular-nums">
        {clockText}
      </span>
    </div>
  );
};

export default function App() {
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [seconds, setSeconds] = useState('');
  const [error, setError] = useState('');

  const [fleetMinutes, setFleetMinutes] = useState<number>(() => {
    const saved = Number(loadStorage(STORE.fleetMin));
    return saved === 3 || saved === 4 || saved === 5 ? saved : 5;
  });

  const [activeMode, setActiveMode] = useState<StartMode>(() => {
    const savedMode = loadStorage(STORE.mode);
    return savedMode === 'fleet' ? 'fleet' : 'clock';
  });

  const [setupScreen, setSetupScreen] = useState<SetupScreen>('choose');

  const [target, setTarget] = useState<number | null>(() => {
    const storedTarget = Number(loadStorage(STORE.target));
    if (storedTarget && storedTarget > Date.now() - 10 * 60 * 1000) {
      return storedTarget;
    }
    saveStorage(STORE.target, null);
    return null;
  });

  const [countdownNowMs, setCountdownNowMs] = useState(() => Date.now());
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported] = useState(() => 'wakeLock' in navigator);
  const [soundReady, setSoundReady] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [canFullscreen] = useState(
    () => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen
  );
  const [holdingCancel, setHoldingCancel] = useState(false);

  const hourRef = useRef<HTMLInputElement>(null);
  const minuteRef = useRef<HTMLInputElement>(null);
  const secondRef = useRef<HTMLInputElement>(null);
  const freshFocusRef = useRef<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const scheduledRef = useRef<Set<string>>(new Set());
  const activeNodesRef = useRef<OscillatorNode[]>([]);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFleetTriggerRef = useRef<number>(0);

  // Restore last entered clock start time on mount
  useEffect(() => {
    const last = loadStorage(STORE.last);
    if (last) {
      const parts = last.split(':');
      if (parts[0]) setHours(parts[0]);
      if (parts[1]) setMinutes(parts[1]);
      if (parts[2]) setSeconds(parts[2]);
    }
  }, []);

  const syncAudioStatus = useCallback(() => {
    const ctx = audioCtxRef.current;
    setSoundReady(!!ctx && ctx.state === 'running');
  }, []);

  const ensureAudioReady = useCallback(() => {
    try {
      if (!audioCtxRef.current) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        const ctx = new AC();
        ctx.onstatechange = syncAudioStatus;
        audioCtxRef.current = ctx;
      }
      const ctx = audioCtxRef.current;
      if (ctx.state !== 'running') {
        ctx.resume().then(syncAudioStatus).catch(() => {});
      }
      syncAudioStatus();
      return ctx;
    } catch {
      syncAudioStatus();
      return null;
    }
  }, [syncAudioStatus]);

  const playBeep = useCallback((at: number, duration: number, freq: number, vol: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.005);
    gain.gain.setValueAtTime(vol, at + duration - 0.01);
    gain.gain.linearRampToValueAtTime(0, at + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
    activeNodesRef.current.push(osc);
    osc.onended = () => {
      activeNodesRef.current = activeNodesRef.current.filter((n) => n !== osc);
    };
  }, []);

  const stopAllAudio = useCallback(() => {
    activeNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // Ignore already stopped oscillators
      }
    });
    activeNodesRef.current = [];
    scheduledRef.current.clear();
  }, []);

  const scheduleAudio = useCallback(
    (now: number, currentTarget: number, mode: StartMode) => {
      const ctx = audioCtxRef.current;
      if (!ctx || ctx.state !== 'running') return;
      const latency =
        (ctx as AudioContext & { outputLatency?: number }).outputLatency ||
        ctx.baseLatency ||
        0;

      const cues: Array<{ sec: number; duration: number; freq: number; vol: number }> = [];

      if (mode === 'fleet') {
        cues.push(
          { sec: 240, duration: 0.35, freq: 880, vol: 0.55 },
          { sec: 60, duration: 0.35, freq: 880, vol: 0.55 },
          { sec: 50, duration: 0.12, freq: 1000, vol: 0.4 },
          { sec: 40, duration: 0.12, freq: 1000, vol: 0.4 },
          { sec: 30, duration: 0.12, freq: 1000, vol: 0.45 },
          { sec: 20, duration: 0.12, freq: 1000, vol: 0.45 },
          { sec: 10, duration: 0.15, freq: 1000, vol: 0.5 }
        );
      }

      for (let n = BEEP_LAST_SEC; n >= 1; n--) {
        cues.push({ sec: n, duration: 0.12, freq: 1000, vol: 0.5 });
      }
      cues.push({ sec: 0, duration: 1.0, freq: 1500, vol: 0.7 });

      for (const cue of cues) {
        const key = `${currentTarget}:${cue.sec}`;
        const dt = currentTarget - cue.sec * 1000 - now;
        if (dt < -80 || dt > 400 || scheduledRef.current.has(key)) continue;
        scheduledRef.current.add(key);
        const at = Math.max(ctx.currentTime, ctx.currentTime + dt / 1000 - latency);
        playBeep(at, cue.duration, cue.freq, cue.vol);
      }
    },
    [playBeep]
  );

  const requestWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) {
      setWakeLockActive(false);
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
    } catch {
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  const syncFullscreen = useCallback(() => {
    const active =
      !!document.fullscreenElement ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches;
    setFullscreenActive(active);
  }, []);

  const goFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // Fullscreen may be blocked outside user gesture or in iframe
    }
    syncFullscreen();
  }, [syncFullscreen]);

  // Lifecycle listeners: wake lock, audio resume on tap, fullscreen change, context menu
  useEffect(() => {
    requestWakeLock();
    syncFullscreen();

    const onPointerUp = () => {
      if (!audioCtxRef.current || audioCtxRef.current.state !== 'running') {
        ensureAudioReady();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
        if (audioCtxRef.current && audioCtxRef.current.state !== 'running') {
          audioCtxRef.current.resume().then(syncAudioStatus).catch(() => {});
        }
      }
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('contextmenu', onContextMenu);

    return () => {
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('contextmenu', onContextMenu);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
      }
    };
  }, [ensureAudioReady, requestWakeLock, syncAudioStatus, syncFullscreen]);

  // High-frequency tick loop (50ms) ONLY while a countdown is active
  useEffect(() => {
    if (target === null) return;
    const id = setInterval(() => {
      const now = Date.now();
      setCountdownNowMs(now);
      scheduleAudio(now, target, activeMode);
    }, 50);
    return () => clearInterval(id);
  }, [activeMode, scheduleAudio, target]);

  const startFleetCountdown = useCallback(
    (mins: number) => {
      const now = Date.now();
      if (now - lastFleetTriggerRef.current < 300) return;
      lastFleetTriggerRef.current = now;

      ensureAudioReady();
      goFullscreen();
      requestWakeLock();

      const durationSec = mins * 60;
      const nextTarget = now + durationSec * 1000;

      stopAllAudio();
      scheduledRef.current.add(`${nextTarget}:${durationSec}`);

      saveStorage(STORE.mode, 'fleet');
      saveStorage(STORE.target, String(nextTarget));
      setActiveMode('fleet');
      setSetupScreen('fleet-setup');
      setError('');
      setTarget(nextTarget);
      setCountdownNowMs(now);
    },
    [ensureAudioReady, goFullscreen, requestWakeLock, stopAllAudio]
  );

  const startClockCountdown = useCallback(() => {
    const paddedH = hours.length === 1 ? `0${hours}` : hours;
    const paddedM = minutes.length === 1 ? `0${minutes}` : minutes;
    const paddedS = seconds.length === 1 ? `0${seconds}` : seconds;
    if (paddedH !== hours) setHours(paddedH);
    if (paddedM !== minutes) setMinutes(paddedM);
    if (paddedS !== seconds) setSeconds(paddedS);

    const values = [paddedH.trim(), paddedM.trim(), paddedS.trim()];
    if (values.some((x) => !/^\d{2}$/.test(x))) {
      setError('Fill in hours, minutes and seconds (two digits each).');
      return;
    }

    const [h, m, s] = values.map(Number);
    if (h > 23 || m > 59 || s > 59) {
      setError('Invalid time.');
      return;
    }

    const d = new Date();
    d.setHours(h, m, s, 0);
    if (d.getTime() <= Date.now()) {
      setError(`That time has already passed – it is now ${formatClock(new Date())}.`);
      return;
    }

    ensureAudioReady();
    goFullscreen();
    requestWakeLock();

    const nextTarget = d.getTime();
    stopAllAudio();
    saveStorage(STORE.mode, 'clock');
    saveStorage(STORE.last, values.join(':'));
    saveStorage(STORE.target, String(nextTarget));
    setActiveMode('clock');
    setSetupScreen('clock-setup');
    setError('');
    setTarget(nextTarget);
    setCountdownNowMs(Date.now());
  }, [ensureAudioReady, goFullscreen, hours, minutes, requestWakeLock, seconds, stopAllAudio]);

  const cancelCountdown = useCallback(() => {
    setTarget(null);
    saveStorage(STORE.target, null);
    stopAllAudio();
    setHoldingCancel(false);
    setSetupScreen(activeMode === 'fleet' ? 'fleet-setup' : 'clock-setup');
  }, [activeMode, stopAllAudio]);

  const chooseMode = (mode: StartMode) => {
    ensureAudioReady();
    setError('');
    setActiveMode(mode);
    saveStorage(STORE.mode, mode);
    setSetupScreen(mode === 'fleet' ? 'fleet-setup' : 'clock-setup');
  };

  const handleFieldFocus = (idx: 0 | 1 | 2, el: HTMLInputElement) => {
    freshFocusRef.current = idx;
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      // Some input types/devices may ignore setSelectionRange
    }
  };

  const handleFieldChange = (
    idx: 0 | 1 | 2,
    raw: string,
    prevVal: string,
    setter: React.Dispatch<React.SetStateAction<string>>,
    nextRef?: React.RefObject<HTMLInputElement | null>
  ) => {
    let clean = raw.replace(/\D/g, '');

    // If user just focused a filled 2-digit box and mobile keyboard appended instead of replacing
    if (freshFocusRef.current === idx && prevVal.length === 2 && clean.length > 2) {
      if (clean.startsWith(prevVal)) {
        clean = clean.slice(prevVal.length);
      } else if (clean.endsWith(prevVal)) {
        clean = clean.slice(0, clean.length - prevVal.length);
      } else {
        clean = clean.slice(-1);
      }
    }

    freshFocusRef.current = null;
    clean = clean.slice(0, 2);
    setter(clean);
    setError('');

    if (clean.length === 2) {
      if (idx < 2 && nextRef?.current) {
        nextRef.current.focus();
      } else {
        secondRef.current?.blur();
      }
    }
  };

  const handleFieldBlur = (
    rawVal: string,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => {
    freshFocusRef.current = null;
    const clean = rawVal.replace(/\D/g, '');
    if (clean.length === 1) setter(`0${clean}`);
  };

  const handleFieldKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    val: string,
    prevRef?: React.RefObject<HTMLInputElement | null>
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      startClockCountdown();
    } else if (e.key === 'Backspace' && val === '' && prevRef?.current) {
      prevRef.current.focus();
    }
  };

  const handleTestSound = () => {
    const ctx = ensureAudioReady();
    if (!ctx) return;
    (ctx.state === 'running' ? Promise.resolve() : ctx.resume())
      .then(() => {
        playBeep(ctx.currentTime + 0.05, 0.12, 1000, 0.5);
        playBeep(ctx.currentTime + 0.6, 1.0, 1500, 0.7);
      })
      .catch(() => {});
  };

  const handleStopPointerDown = () => {
    setHoldingCancel(true);
    holdTimerRef.current = setTimeout(() => {
      setHoldingCancel(false);
      cancelCountdown();
    }, HOLD_CANCEL_MS);
  };

  const handleStopPointerClear = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingCancel(false);
  };

  // Compute display state for countdown screen
  let displayText = '00:00';
  let timerPhase: 'countdown' | 'go' | 'after' = 'countdown';
  let remainingMs = 0;
  if (target !== null) {
    remainingMs = target - countdownNowMs;
    if (remainingMs > 0) {
      displayText = formatTimer(Math.ceil(remainingMs / 1000), false);
      timerPhase = 'countdown';
    } else if (-remainingMs < START_SHOWN_MS) {
      displayText = 'START!';
      timerPhase = 'go';
    } else {
      displayText = formatTimer(Math.floor(-remainingMs / 1000), true);
      timerPhase = 'after';
    }
  }

  const isFlashing = target !== null && timerPhase === 'go';

  return (
    <div
      className={`relative flex h-full w-full flex-col font-sans ${
        isFlashing ? 'flash-bg' : 'bg-black'
      }`}
    >
      {/* Top Status Bar */}
      <header className="z-10 flex shrink-0 items-center gap-1.5 px-3 pt-[calc(env(safe-area-inset-top,0px)+4px)] pb-1 text-[12px] sm:gap-2 sm:text-[13px]">
        <button
          type="button"
          onClick={requestWakeLock}
          className={`inline-flex min-h-[38px] items-center gap-1.5 bg-transparent px-1 py-1.5 text-left whitespace-nowrap font-inherit ${
            wakeLockActive ? 'text-[#9a9a9a]' : 'text-[#ffb020]'
          }`}
        >
          <span
            className={`h-[9px] w-[9px] shrink-0 rounded-full ${
              wakeLockActive ? 'bg-[#18ff4d]' : 'bg-[#ffb020]'
            }`}
          />
          <span>
            {!wakeLockSupported
              ? 'No wake lock'
              : wakeLockActive
              ? 'Screen stays on'
              : 'Screen may turn off'}
          </span>
        </button>

        <button
          type="button"
          onClick={ensureAudioReady}
          className={`inline-flex min-h-[38px] items-center gap-1.5 bg-transparent px-1 py-1.5 text-left whitespace-nowrap font-inherit ${
            soundReady ? 'text-[#9a9a9a]' : 'text-[#ffb020]'
          }`}
        >
          <span
            className={`h-[9px] w-[9px] shrink-0 rounded-full ${
              soundReady ? 'bg-[#18ff4d]' : 'bg-[#ffb020]'
            }`}
          />
          <span>{soundReady ? 'Sound ready' : 'Sound: tap'}</span>
        </button>

        {target === null && setupScreen !== 'choose' && (
          <button
            type="button"
            onClick={() => setSetupScreen('choose')}
            aria-label="Change start mode"
            title="Change start mode"
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-neutral-800 bg-black px-2 text-[#9a9a9a] transition hover:text-white active:bg-neutral-900"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <PWAInstallButton />
          {!fullscreenActive && canFullscreen && (
            <button
              type="button"
              onClick={goFullscreen}
              className="min-h-[38px] bg-transparent px-1.5 py-1.5 text-[12px] whitespace-nowrap text-[#9a9a9a] sm:text-[13px]"
            >
              Fullscreen
            </button>
          )}
        </div>
      </header>

      {/* Active Countdown Screen */}
      {target !== null ? (
        <main className="flex min-h-0 flex-1 flex-col justify-between px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
            <div className="mb-[1vh] text-[1rem] text-[#9a9a9a]">
              {activeMode === 'fleet'
                ? `Fleet start · ${formatClock(new Date(target))}`
                : `Start ${formatClock(new Date(target))}`}
            </div>
            <div
              className={`text-center font-mono leading-none font-bold whitespace-nowrap tabular-nums ${getDigitSizeClass(
                displayText.length
              )} ${
                timerPhase === 'go'
                  ? 'flash-txt text-[#18ff4d]'
                  : timerPhase === 'after'
                  ? 'text-[#18ff4d]'
                  : 'text-[#ff2a1f] [text-shadow:0_0_0.1em_rgba(255,42,31,0.55)]'
              }`}
            >
              {displayText}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {activeMode === 'fleet' && remainingMs > 0 && (
              <div className="flex gap-3">
                <button
                  type="button"
                  onPointerDown={() => startFleetCountdown(4)}
                  className="inline-flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-[14px] border-2 border-[#ffb020]/70 bg-black px-3 text-[1rem] font-semibold text-[#ffb020] active:bg-[#2a1c05]"
                >
                  <RefreshCw className="h-4 w-4" />
                  Sync 4:00
                </button>
                <button
                  type="button"
                  onPointerDown={() => startFleetCountdown(1)}
                  className="inline-flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-[14px] border-2 border-[#ffb020]/70 bg-black px-3 text-[1rem] font-semibold text-[#ffb020] active:bg-[#2a1c05]"
                >
                  <RefreshCw className="h-4 w-4" />
                  Sync 1:00
                </button>
              </div>
            )}

            <button
              type="button"
              onPointerDown={handleStopPointerDown}
              onPointerUp={handleStopPointerClear}
              onPointerLeave={handleStopPointerClear}
              onPointerCancel={handleStopPointerClear}
              className="relative min-h-[76px] overflow-hidden rounded-[14px] border-2 border-[#555] bg-black px-[18px] text-[1.1rem] font-semibold text-[#9a9a9a]"
            >
              <span
                className={`pointer-events-none absolute inset-0 origin-left bg-white/30 ${
                  holdingCancel
                    ? 'scale-x-100 transition-transform duration-[900ms] ease-linear'
                    : 'scale-x-0 transition-none'
                }`}
              />
              <span className="relative z-10">Hold to cancel</span>
            </button>
          </div>
        </main>
      ) : setupScreen === 'choose' ? (
        /* Screen 1: Start Mode Selector */
        <main className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-4 pt-3 pb-[calc(14px+env(safe-area-inset-bottom,0px))]">
          <div className="my-auto flex flex-col gap-3.5">
            <LiveClock />

            <p className="m-0 text-center text-[0.9rem] font-medium tracking-wide text-[#9a9a9a] uppercase">
              Select start mode
            </p>

            <button
              type="button"
              onClick={() => chooseMode('fleet')}
              className="flex min-h-[88px] items-center gap-4 rounded-2xl border-2 border-[#ff2a1f] bg-[#ff2a1f] px-5 py-3.5 text-left text-black transition active:bg-[#ff6a60]"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/15">
                <Flag className="h-6 w-6 text-black" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[1.15rem] font-bold leading-tight">
                  Fleet Start (5 min signal)
                </div>
                <div className="mt-1 text-[0.88rem] leading-snug text-black/80">
                  All boats start together on committee boat signal
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => chooseMode('clock')}
              className="flex min-h-[88px] items-center gap-4 rounded-2xl border-2 border-[#ff2a1f] bg-black px-5 py-3.5 text-left text-[#ff2a1f] transition active:bg-[#2a0805]"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#ff2a1f]/40 bg-[#ff2a1f]/10">
                <Clock className="h-6 w-6 text-[#ff2a1f]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[1.15rem] font-bold leading-tight">
                  Staggered Start (Clock time)
                </div>
                <div className="mt-1 text-[0.88rem] leading-snug text-[#9a9a9a]">
                  Pursuit / individual start at fixed hh:mm:ss
                </div>
              </div>
            </button>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleTestSound}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] border-2 border-[#555] bg-black px-[18px] text-[1rem] font-semibold text-[#9a9a9a] active:bg-[#2a0805]"
            >
              <Volume2 className="h-4 w-4" />
              Test sound
            </button>

            <p className="m-0 text-center text-[0.8rem] leading-[1.35] text-[#777]">
              Install as app for fullscreen without the address bar and full offline readiness.
            </p>
          </div>
        </main>
      ) : setupScreen === 'fleet-setup' ? (
        /* Screen 2: Fleet Start (5-4-1-0 Committee Boat Signal) */
        <main className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-4 pt-3 pb-[calc(14px+env(safe-area-inset-bottom,0px))]">
          <div className="my-auto flex flex-col gap-4">
            <LiveClock />

            <div>
              <p className="mb-2 text-center text-[0.9rem] text-[#9a9a9a]">
                Fleet countdown length
              </p>
              <div className="flex gap-3">
                {FLEET_PRESETS.map((mins) => {
                  const selected = fleetMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setFleetMinutes(mins);
                        saveStorage(STORE.fleetMin, String(mins));
                      }}
                      className={`min-h-[50px] flex-1 rounded-[14px] border-2 font-mono text-[1.2rem] font-bold transition ${
                        selected
                          ? 'border-[#ff2a1f] bg-[#ff2a1f]/20 text-[#ff2a1f]'
                          : 'border-[#444] bg-black text-[#9a9a9a]'
                      }`}
                    >
                      {mins}:00
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onPointerDown={() => startFleetCountdown(fleetMinutes)}
              onClick={() => startFleetCountdown(fleetMinutes)}
              className="min-h-[96px] rounded-2xl border-2 border-[#ff2a1f] bg-[#ff2a1f] px-5 text-[1.55rem] font-extrabold tracking-wide text-black active:bg-[#ff6a60]"
            >
              START {fleetMinutes}:00 NOW
            </button>

            <p className="m-0 text-center text-[0.84rem] leading-[1.4] text-[#9a9a9a]">
              Triggers immediately on touch. Signals at 4:00, 1:00, every 10s in final minute, last 5s &amp; start gun.
            </p>
          </div>

          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={handleTestSound}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[14px] border-2 border-[#555] bg-black px-[18px] text-[1rem] font-semibold text-[#9a9a9a] active:bg-[#2a0805]"
            >
              <Volume2 className="h-4 w-4" />
              Test sound
            </button>
          </div>
        </main>
      ) : (
        /* Screen 3: Staggered Start (Clock time hh:mm:ss) */
        <main className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-4 pt-3 pb-[calc(14px+env(safe-area-inset-bottom,0px))]">
          <div className="my-auto flex flex-col gap-3">
            <LiveClock />

            <p className="m-0 text-center text-[0.95rem] text-[#9a9a9a]">
              Start time (hh:mm:ss)
            </p>

            <div className="flex items-center justify-center gap-[1.5vw] font-mono font-bold text-[#ff2a1f]">
              <input
                ref={hourRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="--"
                aria-label="Hour"
                value={hours}
                onFocus={(e) => handleFieldFocus(0, e.currentTarget)}
                onChange={(e) =>
                  handleFieldChange(0, e.target.value, hours, setHours, minuteRef)
                }
                onBlur={(e) => handleFieldBlur(e.currentTarget.value, setHours)}
                onKeyDown={(e) => handleFieldKeyDown(e, hours)}
                className="w-[26vw] max-w-[175px] select-text rounded-xl border-2 border-[#ff2a1f] bg-black py-[0.04em] text-center font-mono text-[min(14vw,19vh)] font-bold text-[#ff2a1f] caret-[#ff2a1f] focus:outline-3 focus:outline-offset-2 focus:outline-white"
              />
              <span className="text-[min(10vw,14vh)]">:</span>
              <input
                ref={minuteRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="--"
                aria-label="Minute"
                value={minutes}
                onFocus={(e) => handleFieldFocus(1, e.currentTarget)}
                onChange={(e) =>
                  handleFieldChange(1, e.target.value, minutes, setMinutes, secondRef)
                }
                onBlur={(e) => handleFieldBlur(e.currentTarget.value, setMinutes)}
                onKeyDown={(e) => handleFieldKeyDown(e, minutes, hourRef)}
                className="w-[26vw] max-w-[175px] select-text rounded-xl border-2 border-[#ff2a1f] bg-black py-[0.04em] text-center font-mono text-[min(14vw,19vh)] font-bold text-[#ff2a1f] caret-[#ff2a1f] focus:outline-3 focus:outline-offset-2 focus:outline-white"
              />
              <span className="text-[min(10vw,14vh)]">:</span>
              <input
                ref={secondRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="--"
                aria-label="Second"
                value={seconds}
                onFocus={(e) => handleFieldFocus(2, e.currentTarget)}
                onChange={(e) =>
                  handleFieldChange(2, e.target.value, seconds, setSeconds)
                }
                onBlur={(e) => handleFieldBlur(e.currentTarget.value, setSeconds)}
                onKeyDown={(e) => handleFieldKeyDown(e, seconds, minuteRef)}
                className="w-[26vw] max-w-[175px] select-text rounded-xl border-2 border-[#ff2a1f] bg-black py-[0.04em] text-center font-mono text-[min(14vw,19vh)] font-bold text-[#ff2a1f] caret-[#ff2a1f] focus:outline-3 focus:outline-offset-2 focus:outline-white"
              />
            </div>

            <p role="alert" className="m-0 min-h-[1.2em] text-center text-sm text-white">
              {error}
            </p>

            <button
              type="button"
              onClick={startClockCountdown}
              className="min-h-[56px] rounded-[14px] border-2 border-[#ff2a1f] bg-[#ff2a1f] px-[18px] text-[1.15rem] font-semibold text-black active:bg-[#ff6a60]"
            >
              Start countdown
            </button>
          </div>

          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={handleTestSound}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[14px] border-2 border-[#555] bg-black px-[18px] text-[1rem] font-semibold text-[#9a9a9a] active:bg-[#2a0805]"
            >
              <Volume2 className="h-4 w-4" />
              Test sound
            </button>
          </div>
        </main>
      )}

      <OfflineIndicator />
    </div>
  );
}
