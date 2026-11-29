import React from 'react';
import { Flag, X } from 'lucide-react';
import type { WindUnit } from '../hooks/useLocalWind';

export type DisplayTheme = 'night' | 'day';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  fleetMinutes: number;
  onChangeFleetMinutes: (mins: number) => void;
  hornEnabled: boolean;
  onToggleHorn: () => void;
  onTestSound: () => void;
  startFlashEnabled: boolean;
  onToggleStartFlash: () => void;
  windUnit: WindUnit;
  onChangeWindUnit: (unit: WindUnit) => void;
  theme: DisplayTheme;
  onChangeTheme: (theme: DisplayTheme) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  fleetMinutes,
  onChangeFleetMinutes,
  hornEnabled,
  onToggleHorn,
  onTestSound,
  startFlashEnabled,
  onToggleStartFlash,
  windUnit,
  onChangeWindUnit,
  theme,
  onChangeTheme,
}) => {
  if (!open) return null;

  const isDay = theme === 'day';
  const overlayCls = isDay ? 'bg-slate-900/50' : 'bg-black/80';
  const panelCls = isDay
    ? 'border-slate-300 bg-white text-slate-900'
    : 'border-neutral-800 bg-[#0b0f10] text-neutral-100';
  const dividerCls = isDay ? 'divide-slate-200 border-slate-200' : 'divide-neutral-800/80 border-neutral-800';
  const subCls = isDay ? 'text-slate-500' : 'text-neutral-400';
  const btnMutedCls = isDay
    ? 'border-slate-300 bg-slate-100 text-slate-800 active:bg-slate-200'
    : 'border-neutral-700 bg-neutral-900 text-neutral-200 active:bg-neutral-800';
  const segWrapCls = isDay ? 'border-slate-300 bg-slate-100' : 'border-neutral-700 bg-neutral-900';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 ${overlayCls}`}
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl ${panelCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`flex items-center justify-between border-b px-4 py-3.5 ${dividerCls}`}>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#18ff4d]/40 bg-[#18ff4d]/10 text-[#18ff4d]">
              <Flag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="m-0 text-base font-bold leading-tight">YachtRacing Timer</h2>
              <p className={`m-0 text-xs ${subCls}`}>Timer, sound, wind &amp; display setup</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${btnMutedCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Rows */}
        <div className={`divide-y px-4 ${dividerCls}`}>
          {/* Fleet countdown */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Fleet start warning</div>
              <div className={`text-xs ${subCls}`}>
                Countdown length for committee boat start.
              </div>
            </div>
            <select
              aria-label="Fleet start warning"
              value={fleetMinutes}
              onChange={(e) => onChangeFleetMinutes(Number(e.target.value))}
              className={`shrink-0 rounded-xl border px-3 py-2 text-sm font-semibold focus:outline-none ${
                isDay
                  ? 'border-emerald-600 bg-white text-slate-900'
                  : 'border-[#18ff4d]/70 bg-neutral-900 text-white'
              }`}
            >
              <option value={5}>5 min</option>
              <option value={4}>4 min</option>
              <option value={3}>3 min</option>
            </select>
          </div>

          {/* Horn + Test sound */}
          <div className="flex items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Horn</div>
              <div className={`text-xs ${subCls}`}>
                Audio signals at 4:00, 1:00, final 10s &amp; start gun.
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onTestSound}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${btnMutedCls}`}
              >
                Test
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={hornEnabled}
                aria-label="Toggle horn sound"
                onClick={onToggleHorn}
                className={`relative h-7 w-12 rounded-full transition-colors ${
                  hornEnabled ? 'bg-[#22c55e]' : isDay ? 'bg-slate-300' : 'bg-neutral-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                    hornEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Start flash */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Flash at start</div>
              <div className={`text-xs ${subCls}`}>
                Flash green START! for the 5-second start window.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={startFlashEnabled}
              aria-label="Toggle flash at start"
              onClick={onToggleStartFlash}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                startFlashEnabled ? 'bg-[#22c55e]' : isDay ? 'bg-slate-300' : 'bg-neutral-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                  startFlashEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Wind unit */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Wind speed unit</div>
              <div className={`text-xs ${subCls}`}>
                Local wind measured at your current position.
              </div>
            </div>
            <div className={`inline-flex shrink-0 rounded-xl border p-0.5 ${segWrapCls}`}>
              <button
                type="button"
                onClick={() => onChangeWindUnit('ms')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  windUnit === 'ms'
                    ? 'bg-[#22c55e] text-black'
                    : isDay
                    ? 'text-slate-600'
                    : 'text-neutral-300'
                }`}
              >
                m/s
              </button>
              <button
                type="button"
                onClick={() => onChangeWindUnit('kts')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  windUnit === 'kts'
                    ? 'bg-[#22c55e] text-black'
                    : isDay
                    ? 'text-slate-600'
                    : 'text-neutral-300'
                }`}
              >
                kts
              </button>
            </div>
          </div>

          {/* Display Night / Day */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Display</div>
              <div className={`text-xs ${subCls}`}>
                Night OLED black or high-contrast Day mode.
              </div>
            </div>
            <div className={`inline-flex shrink-0 rounded-xl border p-0.5 ${segWrapCls}`}>
              <button
                type="button"
                onClick={() => onChangeTheme('night')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  theme === 'night'
                    ? 'bg-[#22c55e] text-black'
                    : isDay
                    ? 'text-slate-600'
                    : 'text-neutral-300'
                }`}
              >
                Night
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('day')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  theme === 'day'
                    ? 'bg-[#22c55e] text-black'
                    : isDay
                    ? 'text-slate-600'
                    : 'text-neutral-300'
                }`}
              >
                Day
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
