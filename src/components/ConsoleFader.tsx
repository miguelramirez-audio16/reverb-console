import { useEffect, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';

export interface FaderPreset {
  label: string;
  value: number;
}

interface ConsoleFaderProps {
  id: string;
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  secondaryValue?: string;
  accentColor?: string;
  disabled?: boolean;
  presets?: FaderPreset[];
  onChange: (value: number) => void;
}

export function ConsoleFader({
  id,
  label,
  description,
  value,
  min,
  max,
  step,
  displayValue,
  secondaryValue,
  accentColor = '#F59E0B',
  disabled = false,
  presets,
  onChange,
}: ConsoleFaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const pct = ((value - min) / (max - min)) * 100;
    el.style.setProperty('--slider-pct', `${Math.max(0, Math.min(100, pct))}%`);
    el.style.setProperty('--track-fill', disabled ? '#475569' : accentColor);
  }, [value, min, max, accentColor, disabled]);

  const handleStep = (direction: -1 | 1) => {
    const decimals = step < 1 ? 2 : 0;
    const next = Number(
      Math.min(max, Math.max(min, value + direction * step)).toFixed(decimals)
    );
    onChange(next);
  };

  return (
    <div
      className={`rounded-2xl bg-[#13171E] border border-[#232934] p-4 sm:p-5 transition-opacity ${
        disabled ? 'opacity-50' : 'opacity-100'
      }`}
    >
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          <label
            htmlFor={id}
            className="block text-base font-semibold text-slate-100 tracking-tight"
          >
            {label}
          </label>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{description}</p>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono-tabular text-lg sm:text-xl font-bold text-amber-400">
            {displayValue}
          </div>
          {secondaryValue && (
            <div className="font-mono-tabular text-xs text-slate-400">
              {secondaryValue}
            </div>
          )}
        </div>
      </div>

      {/* Tactile slider with large +/- buttons for accurate thumb adjustment */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          disabled={disabled || value <= min}
          aria-label={`Disminuir ${label}`}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#1A1F28] border border-[#2A313E] text-slate-200 hover:bg-[#232A36] active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none transition-transform focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Minus className="w-5 h-5" />
        </button>

        <div className="flex-1 px-1">
          <input
            ref={inputRef}
            id={id}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(parseFloat(e.target.value))}
            className="console-fader"
          />
        </div>

        <button
          type="button"
          onClick={() => handleStep(1)}
          disabled={disabled || value >= max}
          aria-label={`Aumentar ${label}`}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#1A1F28] border border-[#2A313E] text-slate-200 hover:bg-[#232A36] active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none transition-transform focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Quick Presets if provided */}
      {presets && presets.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-3">
          {presets.map((preset) => {
            const isActive = Math.abs(value - preset.value) < step * 0.6;
            return (
              <button
                key={preset.label}
                type="button"
                disabled={disabled}
                onClick={() => onChange(preset.value)}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap truncate focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  isActive
                    ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                    : 'bg-[#191E26] border-[#262D39] text-slate-300 hover:bg-[#212733]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
