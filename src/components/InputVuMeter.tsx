import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { MeterReading } from '../audio/reverbEngine';

interface InputVuMeterProps {
  isAudioOn: boolean;
  getMeterReading: () => MeterReading;
}

const SEGMENT_COUNT = 20;
const MIN_DB = -48;
const MAX_DB = 0;

const SCALE_MARKS = [-48, -36, -24, -18, -12, -6, -3, 0];

function getSegmentClass(index: number, isPeakCapable: string) {
  const ratio = (index + 1) / SEGMENT_COUNT;
  if (ratio > 0.85) {
    return `active ${isPeakCapable === 'true' ? 'bg-red-500 data-peak:bg-red-300' : 'bg-red-500/80 data-peak:bg-red-400'}`;
  }
  if (ratio > 0.65) {
    return `active ${isPeakCapable === 'true' ? 'bg-amber-400 data-peak:bg-amber-200' : 'bg-amber-400/80 data-peak:bg-amber-300'}`;
  }
  return `active ${isPeakCapable === 'true' ? 'bg-emerald-400 data-peak:bg-emerald-200' : 'bg-emerald-400/80 data-peak:bg-emerald-300'}`;
}

export function InputVuMeter({ isAudioOn, getMeterReading }: InputVuMeterProps) {
  const segmentRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dbReadoutRef = useRef<HTMLSpanElement | null>(null);
  const peakStateRef = useRef<{ index: number; timestamp: number }>({
    index: -1,
    timestamp: 0,
  });
  const clipTimerRef = useRef<number | null>(null);
  const [isClipping, setIsClipping] = useState(false);

  useEffect(() => {
    if (!isAudioOn) {
      segmentRefs.current.forEach((el) => {
        if (el) {
          el.dataset.active = 'false';
          el.dataset.peak = 'false';
        }
      });
      if (dbReadoutRef.current) {
        dbReadoutRef.current.textContent = '-- dBFS';
      }
      peakStateRef.current = { index: -1, timestamp: 0 };
      setIsClipping(false);
      return;
    }

    let animationFrameId = 0;
    let lastTextUpdate = 0;

    const renderFrame = (now: number) => {
      const reading = getMeterReading();

      const combinedDb = Math.max(reading.rmsDb, reading.peakDb - 3);
      const normalized = Math.max(
        0,
        Math.min(1, (combinedDb - MIN_DB) / (MAX_DB - MIN_DB))
      );

      const litCount = Math.round(normalized * SEGMENT_COUNT);

      const peakDb = Math.max(
        MIN_DB,
        Math.min(MAX_DB, reading.peakDb)
      );
      const peakNorm = (peakDb - MIN_DB) / (MAX_DB - MIN_DB);
      const peakIndex = Math.min(
        SEGMENT_COUNT - 1,
        Math.max(0, Math.floor(peakNorm * SEGMENT_COUNT))
      );

      if (
        peakNorm > 0.02 &&
        (peakIndex >= peakStateRef.current.index ||
          now - peakStateRef.current.timestamp > 1100)
      ) {
        peakStateRef.current = { index: peakIndex, timestamp: now };
      } else if (now - peakStateRef.current.timestamp > 1400) {
        peakStateRef.current = { index: -1, timestamp: now };
      }

      for (let i = 0; i < SEGMENT_COUNT; i++) {
        const el = segmentRefs.current[i];
        if (!el) continue;
        el.dataset.active = i < litCount ? 'true' : 'false';
        el.dataset.peak =
          peakStateRef.current.index >= 0 && i === peakStateRef.current.index ? 'true' : 'false';
      }

      if (now - lastTextUpdate > 75 && dbReadoutRef.current) {
        lastTextUpdate = now;
        if (peakDb <= MIN_DB + 0.5) {
          dbReadoutRef.current.textContent = '-∞ dBFS';
        } else {
          dbReadoutRef.current.textContent = `${peakDb.toFixed(1)} dBFS`;
        }
      }

      if (reading.clipping) {
        setIsClipping(true);
        if (clipTimerRef.current !== null) {
          window.clearTimeout(clipTimerRef.current);
        }
        clipTimerRef.current = window.setTimeout(() => {
          setIsClipping(false);
          clipTimerRef.current = null;
        }, 1600);
      }

      animationFrameId = window.requestAnimationFrame(renderFrame);
    };

    animationFrameId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      if (clipTimerRef.current !== null) {
        window.clearTimeout(clipTimerRef.current);
        clipTimerRef.current = null;
      }
    };
  }, [isAudioOn, getMeterReading]);

  return (
    <section
      aria-label="Vúmetro de nivel de entrada"
      className="rounded-2xl bg-[#11151d] border border-white/10 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 whitespace-nowrap">
          Nivel de Entrada
        </h2>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            ref={dbReadoutRef}
            className="font-mono-tech tabular-nums whitespace-nowrap inline-block w-[84px] text-right text-xs font-medium text-slate-300"
          >
            -- dBFS
          </span>

          <div
            role="status"
            aria-live="polite"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold tracking-wide shrink-0 transition-opacity ${
              isClipping
                ? 'bg-red-500/20 border-red-400/50 text-red-300 opacity-100'
                : 'bg-white/[0.03] border-white/10 text-slate-500 opacity-60'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">CLIP</span>
          </div>
        </div>
      </div>

      {/* Segmented LED VU Bar */}
      <div
        aria-hidden="true"
        className="mt-3 grid grid-cols-20 gap-1 p-1.5 rounded-xl bg-[#090c10] border border-white/5"
      >
        {Array.from({ length: SEGMENT_COUNT }).map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              segmentRefs.current[i] = el;
            }}
            data-active="false"
            data-peak="false"
            className={`h-4 rounded-sm transition-opacity duration-75 ${getSegmentClass(i, 'true')}`}
          />
        ))}
      </div>

      {/* dBFS Scale */}
      <div
        aria-hidden="true"
        className="mt-1.5 flex items-center justify-between px-1 text-[10px] font-mono-tech tabular-nums text-slate-500"
      >
        {SCALE_MARKS.map((mark) => (
          <span key={mark}>{mark}</span>
        ))}
      </div>
    </section>
  );
}
