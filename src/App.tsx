import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Cable,
  Mic,
  Power,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AudioDeviceOption,
  EngineRuntimeInfo,
  ReverbAudioEngine,
  ReverbParams,
  RoutingMode,
} from './audio/reverbEngine';
import { ConsoleFader } from './components/ConsoleFader';
import { InputVuMeter } from './components/InputVuMeter';

const DEFAULT_PARAMS: ReverbParams = {
  mode: 'direct-mic',
  wetLevel: 45,
  decaySeconds: 1.2,
  highPassHz: 100,
  outputGain: 100,
  muted: false,
};

function formatGainDb(percent: number): string {
  if (percent <= 0) return '-∞ dB';
  const db = 20 * Math.log10(percent / 100);
  const sign = db > 0.05 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

function describeRoomSize(seconds: number): string {
  if (seconds <= 0.7) return 'Sala Chica';
  if (seconds <= 1.55) return 'Estudio';
  return 'Hall Amplio';
}

function mapMicErrorToSpanish(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Permiso de micrófono denegado. Habilita el acceso al micrófono en la configuración de tu navegador e inténtalo de nuevo.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No se detectó ningún micrófono conectado en este dispositivo.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'El micrófono está siendo utilizado por otra aplicación. Ciérrala e intenta nuevamente.';
    }
  }
  if (error instanceof Error && error.message) {import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Cable,
  Mic,
  Power,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AudioDeviceOption,
  EngineRuntimeInfo,
  ReverbAudioEngine,
  ReverbParams,
  RoutingMode,
} from './audio/reverbEngine';
import { ConsoleFader } from './components/ConsoleFader';
import { InputVuMeter } from './components/InputVuMeter';

const DEFAULT_PARAMS: ReverbParams = {
  mode: 'direct-mic',
  wetLevel: 45,
  decaySeconds: 1.2,
  highPassHz: 100,
  outputGain: 100,
  muted: false,
};

function formatGainDb(percent: number): string {
  if (percent <= 0) return '-∞ dB';
  const db = 20 * Math.log10(percent / 100);
  const sign = db > 0.05 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

function formatDecaySeconds(seconds: number): string {
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  return `${seconds.toFixed(2)} s`;
}

function mapMicErrorToMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Permiso de micrófono denegado. Habilitá el acceso en la configuración de tu navegador o sistema.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No se detectó ningún micrófono conectado en este dispositivo.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'El micrófono está siendo utilizado por otra aplicación. Cerrala e intentá nuevamente.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'No se pudo inicializar el procesador de audio. Verificá los permisos del micrófono.';
}

export default function App() {
  const engineRef = useRef<ReverbAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ReverbAudioEngine();
  }

  const [params, setParams] = useState<ReverbParams>(DEFAULT_PARAMS);
  const [isAudioOn, setIsAudioOn] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [runtimeInfo, setRuntimeInfo] = useState<EngineRuntimeInfo>({
    sampleRate: 48000,
    baseLatencyMs: 0,
    outputLatencyMs: 0,
    impulseSeconds: DEFAULT_PARAMS.decaySeconds,
    activeDeviceLabel: '',
  });

  // Sync parameter changes directly into Web Audio DSP nodes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateParams(params);
    setRuntimeInfo(engine.getRuntimeInfo());
  }, [params]);

  // Clean up audio engine on unmount
  useEffect(() => {
    return () => {
      void engineRef.current?.stop();
    };
  }, []);

  const refreshDevices = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const list = await engine.listInputDevices();
    setDevices(list);
    if (list.length > 0) {
      setSelectedDeviceId((prev) => {
        if (prev && list.some((d) => d.deviceId === prev)) return prev;
        return list[0].deviceId;
      });
    }
  }, []);

  const handleToggleAudio = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isAudioOn) {
      await engine.stop();
      setIsAudioOn(false);
      setIsStarting(false);
      return;
    }

    setIsStarting(true);
    setErrorMessage(null);
    try {
      const info = await engine.start(params, selectedDeviceId || undefined);
      setRuntimeInfo(info);
      setIsAudioOn(true);
      await refreshDevices();
    } catch (err) {
      setIsAudioOn(false);
      setErrorMessage(mapMicErrorToMessage(err));
    } finally {
      setIsStarting(false);
    }
  }, [isAudioOn, params, refreshDevices, selectedDeviceId]);

  const handleDeviceChange = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      setErrorMessage(null);
      if (!isAudioOn || !engineRef.current) return;

      setIsStarting(true);
      try {
        const info = await engine.switchInputDevice(deviceId, params);
        setRuntimeInfo(info);
      } catch (err) {
        setErrorMessage(mapMicErrorToMessage(err));
      } finally {
        setIsStarting(false);
      }
    },
    [isAudioOn, params]
  );

  const handleRoutingModeChange = useCallback((mode: RoutingMode) => {
    setParams((prev) => {
      // If switching to wet-only and wetLevel is 0, boost to a sensible default
      const nextWet = mode === 'wet-only' && prev.wetLevel === 0 ? 65 : prev.wetLevel;
      return { ...prev, mode, wetLevel: nextWet };
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setParams((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handleResetParams = useCallback(() => {
    setParams((prev) => ({
      ...DEFAULT_PARAMS,
      mode: prev.mode,
      muted: false,
    }));
  }, []);

  const getMeterReading = useCallback(() => {
    return (
      engineRef.current?.getMeterReading() ?? {
        rmsDb: -100,
        peakDb: -100,
        clipping: false,
      }
    );
  }, []);

  // Keyboard shortcut 'M' for instant Mute on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) {
          return;
        }
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleMute]);

  const routingSummary = useMemo(() => {
    if (params.mode === 'wet-only') {
      return {
        badge: '100% WET',
        title: 'Solo Efecto Reverb (Sin Señal Directa)',
        description: 'Ideal para envíos auxiliares o mezclas donde solo querés sumar la cola de reverb.',
      };
    }
    return {
      badge: 'DRY + WET',
      title: 'Modo Micrófono Directo (Dry/Wet)',
      description: 'Mezcla la señal original limpia del micrófono con el efecto de reverberación en tiempo real.',
    };
  }, [params.mode]);

  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-100 flex flex-col justify-between selection:bg-sky-500/30 selection:text-sky-200">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-20 backdrop-blur-md bg-[#0b0e14]/90 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-indigo-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Cable className="w-4 h-4 text-sky-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
                  Reverb Console
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono-tech uppercase tracking-wider bg-white/[0.05] text-slate-400 border border-white/10 whitespace-nowrap shrink-0">
                  WebAudio DSP
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Procesador de reverberación en tiempo real para entrada de micrófono
              </p>
            </div>
          </div>

          {/* Live Engine Status Pill */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap shrink-0 ${
                isAudioOn
                  ? params.muted
                    ? 'bg-amber-500/10 border-amber-400/30 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                  : 'bg-white/[0.03] border-white/10 text-slate-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isAudioOn
                    ? params.muted
                      ? 'bg-amber-400'
                      : 'bg-emerald-400 animate-pulse'
                    : 'bg-slate-500'
                }`}
              />
              <span className="whitespace-nowrap">
                {isStarting
                  ? 'Iniciando...'
                  : isAudioOn
                  ? params.muted
                    ? 'Audio Activo · Muteado'
                    : 'Audio Activo'
                  : 'Audio Detenido'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleResetParams}
              title="Restablecer parámetros de consola"
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.12] border border-white/10 text-slate-300 transition-colors shrink-0"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span className="sr-only">Restablecer parámetros</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Console Body */}
      <main className="max-w-6xl w-full mx-auto px-4 py-5 pb-28 space-y-5 flex-1">
        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl bg-red-950/50 border border-red-500/40 p-4 flex items-start gap-3 text-red-200"
          >
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 text-sm">
              <p className="font-semibold text-red-100">Aviso del sistema de audio</p>
              <p className="text-red-200/90 mt-0.5">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 font-medium whitespace-nowrap shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Top Control Strip: Power + Routing + Device */}
        <section
          aria-label="Controles principales de señal y entrada"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4"
        >
          {/* Primary Hardware Power Action */}
          <div className="lg:col-span-4 rounded-2xl bg-[#11151d] border border-white/10 p-4 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Control Principal
                </span>
                <h2 className="text-sm font-semibold text-white mt-0.5">
                  {isAudioOn ? 'Motor de Audio Encendido' : 'Encender Procesador de Audio'}
                </h2>
              </div>
              <span className="text-[11px] font-mono-tech text-slate-400 bg-white/[0.04] px-2 py-1 rounded-lg border border-white/10 whitespace-nowrap shrink-0">
                {(runtimeInfo.sampleRate / 1000).toFixed(1)} kHz
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleAudio}
              disabled={isStarting}
              aria-pressed={isAudioOn}
              className={`w-full py-3.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-lg whitespace-nowrap ${
                isAudioOn
                  ? 'bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white shadow-rose-950/50 border border-rose-400/30'
                  : 'bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-slate-950 shadow-sky-950/50 border border-sky-300/40'
              } disabled:opacity-60 disabled:cursor-not-allowed`}
            >
              <Power className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">
                {isStarting
                  ? 'Conectando micrófono...'
                  : isAudioOn
                  ? 'Apagar Audio'
                  : 'Encender Audio'}
              </span>
            </button>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Tip: usá auriculares para evitar acoples (feedback) al monitorear el micrófono en vivo.
            </p>
          </div>

          {/* Routing Mode Selector (Direct Mic Dry/Wet vs Wet Only) */}
          <div className="lg:col-span-5 rounded-2xl bg-[#11151d] border border-white/10 p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Ruteo de Señal
                </span>
                <h2 className="text-sm font-semibold text-white mt-0.5">
                  Modo de Conexión
                </h2>
              </div>
              <span className="text-[11px] font-mono-tech px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/30 whitespace-nowrap shrink-0">
                {routingSummary.badge}
              </span>
            </div>

            <div
              role="group"
              aria-label="Modo de conexión de señal"
              className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#090c10] border border-white/10"
            >
              <button
                type="button"
                onClick={() => handleRoutingModeChange('direct-mic')}
                aria-pressed={params.mode === 'direct-mic'}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  params.mode === 'direct-mic'
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Micrófono Directo</span>
              </button>

              <button
                type="button"
                onClick={() => handleRoutingModeChange('wet-only')}
                aria-pressed={params.mode === 'wet-only'}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  params.mode === 'wet-only'
                    ? 'bg-indigo-500 text-white shadow'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span className="whitespace-nowrap">Solo Efecto (100% Wet)</span>
              </button>
            </div>

            <div className="rounded-xl bg-white/[0.02] border border-white/5 px-3 py-2">
              <p className="text-xs font-medium text-slate-200">{routingSummary.title}</p>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                {routingSummary.description}
              </p>
            </div>
          </div>

          {/* Microphone Input Selector */}
          <div className="lg:col-span-3 rounded-2xl bg-[#11151d] border border-white/10 p-4 flex flex-col justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Hardware de Entrada
              </span>
              <label
                htmlFor="mic-device-select"
                className="block text-sm font-semibold text-white mt-0.5"
              >
                Micrófono
              </label>
            </div>

            <div className="space-y-2">
              <select
                id="mic-device-select"
                value={selectedDeviceId}
                onChange={(e) => void handleDeviceChange(e.target.value)}
                className="w-full rounded-xl bg-[#090c10] border border-white/15 px-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
              >
                {devices.length === 0 ? (
                  <option value="">Micrófono predeterminado del sistema</option>
                ) : (
                  devices.map((device, idx) => (
                    <option key={device.deviceId || idx} value={device.deviceId}>
                      {device.label || `Micrófono ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>

              <button
                type="button"
                onClick={() => void refreshDevices()}
                className="w-full py-2 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-medium text-slate-300 transition-colors whitespace-nowrap"
              >
                Actualizar lista de micrófonos
              </button>
            </div>

            <p className="text-[11px] text-slate-400 truncate" title={runtimeInfo.activeDeviceLabel}>
              {runtimeInfo.activeDeviceLabel
                ? `Activo: ${runtimeInfo.activeDeviceLabel}`
                : 'Sin dispositivo activo'}
            </p>
          </div>
        </section>

        {/* Input Level VU Meter */}
        <InputVuMeter isAudioOn={isAudioOn} getMeterReading={getMeterReading} />

        {/* Main Console Faders Grid */}
        <section
          aria-label="Controles deslizantes de reverberación y ganancia"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {/* 1. Wet Level */}
          <ConsoleFader
            id="fader-wet-level"
            label="Nivel de Reverb (Wet)"
            description={
              params.mode === 'wet-only'
                ? 'Nivel de salida de la señal procesada (100% efecto)'
                : 'Cantidad de reverberación mezclada sobre la voz directa'
            }
            value={params.wetLevel}
            min={0}
            max={100}
            step={1}
            displayValue={`${params.wetLevel}%`}
            secondaryValue={formatGainDb(params.wetLevel)}
            accentColor="sky"
            onChange={(val) => setParams((prev) => ({ ...prev, wetLevel: val }))}
            presets={[
              { label: 'Off (0%)', value: 0 },
              { label: 'Sutil (25%)', value: 25 },
              { label: 'Studio (45%)', value: 45 },
              { label: 'Hall (80%)', value: 80 },
            ]}
          />

          {/* 2. Reverb Decay / Room Size */}
          <ConsoleFader
            id="fader-decay-time"
            label="Tamaño de Sala / Cola"
            description="Duración de la reverberación desde cuarto pequeño hasta gran sala"
            value={params.decaySeconds}
            min={0.2}
            max={5.0}
            step={0.05}
            displayValue={formatDecaySeconds(params.decaySeconds)}
            secondaryValue={`${params.decaySeconds.toFixed(2)}s RT60`}
            accentColor="indigo"
            onChange={(val) => setParams((prev) => ({ ...prev, decaySeconds: val }))}
            presets={[
              { label: 'Sala Chic (0.6s)', value: 0.6 },
              { label: 'Club (1.2s)', value: 1.2 },
              { label: 'Teatro (2.4s)', value: 2.4 },
              { label: 'Catedral (4.2s)', value: 4.2 },
            ]}
          />

          {/* 3. High-Pass Filter */}
          <ConsoleFader
            id="fader-high-pass"
            label="Filtro Pasa-Altos (Low-Cut)"
            description="Elimina retumbos graves, golpes de micrófono y zumbidos antes del efecto"
            value={params.highPassHz}
            min={20}
            max={400}
            step={5}
            displayValue={`${params.highPassHz} Hz`}
            secondaryValue={params.highPassHz <= 60 ? 'Grave amplio' : 'Voz limpia'}
            accentColor="emerald"
            onChange={(val) => setParams((prev) => ({ ...prev, highPassHz: val }))}
            presets={[
              { label: 'Flat (20 Hz)', value: 20 },
              { label: 'Voz (100 Hz)', value: 100 },
              { label: 'Locución (160 Hz)', value: 160 },
              { label: 'Limpio (250 Hz)', value: 250 },
            ]}
          />

          {/* 4. Master Output Gain */}
          <ConsoleFader
            id="fader-output-gain"
            label="Volumen General de Salida"
            description="Nivel maestro de salida de auriculares o línea de consola"
            value={params.outputGain}
            min={0}
            max={150}
            step={1}
            displayValue={`${params.outputGain}%`}
            secondaryValue={formatGainDb(params.outputGain)}
            accentColor="amber"
            onChange={(val) => setParams((prev) => ({ ...prev, outputGain: val }))}
            presets={[
              { label: '-6 dB (50%)', value: 50 },
              { label: '0 dB (100%)', value: 100 },
              { label: '+3.5 dB (150%)', value: 150 },
            ]}
          />
        </section>
      </main>

      {/* Sticky Bottom Quick-Action Bar for Fast Live Control */}
      <footer className="sticky bottom-0 z-20 backdrop-blur-md bg-[#0b0e14]/95 border-t border-white/10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-400 font-mono-tech min-w-0">
            <span className="whitespace-nowrap">
              MODO: <strong className="text-slate-200">{routingSummary.badge}</strong>
            </span>
            <span className="whitespace-nowrap">
              WET: <strong className="text-slate-200">{params.wetLevel}%</strong>
            </span>
            <span className="whitespace-nowrap">
              COLA: <strong className="text-slate-200">{formatDecaySeconds(params.decaySeconds)}</strong>
            </span>
            <span className="whitespace-nowrap">
              SALIDA: <strong className="text-slate-200">{params.outputGain}%</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-pressed={params.muted}
              className={`flex-1 sm:flex-initial py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border transition-all whitespace-nowrap ${
                params.muted
                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg shadow-amber-950/40'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-100 border-white/15'
              }`}
            >
              {params.muted ? (
                <>
                  <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">MUTE ACTIVO (Desmutear)</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">MUTE EFECTO</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

    return error.message;
  }
  return 'No se pudo inicializar el procesador de audio. Verifica los permisos del micrófono.';
}

export default function App() {
  const engineRef = useRef<ReverbAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ReverbAudioEngine();
  }

  const [params, setParams] = useState<ReverbParams>(DEFAULT_PARAMS);
  const [isAudioOn, setIsAudioOn] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [runtimeInfo, setRuntimeInfo] = useState<EngineRuntimeInfo | null>(null);
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  // Sync parameter changes directly into Web Audio DSP nodes
  useEffect(() => {
    if (isAudioOn) {
      engineRef.current?.updateParams(params);
    }
  }, [params, isAudioOn]);

  // Clean up audio engine on unmount
  useEffect(() => {
    return () => {
      void engineRef.current?.stop();
    };
  }, []);

  const handleToggleAudio = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isAudioOn) {
      await engine.stop();
      setIsAudioOn(false);
      setRuntimeInfo(null);
      setErrorMessage(null);
      return;
    }

    setIsStarting(true);
    setErrorMessage(null);
    try {
      const result = await engine.start(
        params,
        selectedDeviceId || undefined
      );
      setRuntimeInfo(result.info);
      setDevices(result.devices);
      if (result.activeDeviceId) {
        setSelectedDeviceId(result.activeDeviceId);
      }
      setIsAudioOn(true);
    } catch (err) {
      setIsAudioOn(false);
      setRuntimeInfo(null);
      setErrorMessage(mapMicErrorToSpanish(err));
    } finally {
      setIsStarting(false);
    }
  }, [isAudioOn, params, selectedDeviceId]);

  const handleDeviceChange = async (newDeviceId: string) => {
    setSelectedDeviceId(newDeviceId);
    if (!isAudioOn || !engineRef.current) return;

    setIsStarting(true);
    setErrorMessage(null);
    try {
      const result = await engineRef.current.start(params, newDeviceId);
      setRuntimeInfo(result.info);
      setDevices(result.devices);
      setIsAudioOn(true);
    } catch (err) {
      setIsAudioOn(false);
      setRuntimeInfo(null);
      setErrorMessage(mapMicErrorToSpanish(err));
    } finally {
      setIsStarting(false);
    }
  };

  const handleModeChange = (mode: RoutingMode) => {
    setParams((prev) => ({
      ...prev,
      mode,
      // When switching to Console Send (100% Wet), ensure wet level isn't accidentally left at 0
      wetLevel: mode === 'console-send' && prev.wetLevel === 0 ? 85 : prev.wetLevel,
    }));
  };

  const handleToggleMute = useCallback(() => {
    setParams((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handleResetParams = () => {
    setParams((prev) => ({
      ...DEFAULT_PARAMS,
      mode: prev.mode,
      muted: false,
    }));
  };

  const getMeterReading = useCallback(() => {
    return (
      engineRef.current?.getMeterReading() ?? {
        rmsDb: -60,
        peakDb: -60,
        rmsLinear: 0,
        peakLinear: 0,
        clipping: false,
      }
    );
  }, []);

  // Keyboard shortcut 'M' for instant Mute on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'm' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleMute]);

  const signalSummary = useMemo(() => {
    if (params.muted) {
      return params.mode === 'console-send'
        ? 'Efecto silenciado · Salida en silencio total (Envío Consola)'
        : 'Efecto silenciado · Solo voz directa limpia';
    }
    if (params.mode === 'console-send') {
      return `Solo efecto (${params.wetLevel}% Wet) · Voz directa bloqueada (0% Dry)`;
    }
    return `Voz directa (100% Dry) + Reverberación (${params.wetLevel}% Wet)`;
  }, [params.mode, params.muted, params.wetLevel]);

  return (
    <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex flex-col">
      {/* Compact Console Top Header */}
      <header className="border-b border-[#1E232D] bg-[#0E1116]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-50 truncate">
              Reverb Console
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 mt-0.5">
              <span>Procesador vocal en tiempo real</span>
              {runtimeInfo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-emerald-400">
                    {(runtimeInfo.sampleRate / 1000).toFixed(1)} kHz
                  </span>
                  {runtimeInfo.baseLatencyMs !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-slate-300">
                        {runtimeInfo.baseLatencyMs} ms base
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetParams}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#161B23] border border-[#262D3A] text-xs font-semibold text-slate-300 hover:text-slate-100 hover:bg-[#1D232D] active:scale-[0.98] transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restablecer</span>
          </button>
        </div>
      </header>

      {/* Main Console Surface */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-28 md:pb-10">
        {errorMessage && (
          <div
            role="alert"
            className="mb-5 rounded-2xl bg-red-950/50 border border-red-500/50 p-4 flex items-start gap-3 text-red-100"
          >
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <p className="text-sm leading-relaxed">{errorMessage}</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Master Power, Mute, VU Meter & Routing Mode */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            {/* Primary Hardware Action Pads */}
            <section
              aria-label="Control principal de audio y silencio"
              className="rounded-2xl bg-[#13171E] border border-[#232934] p-4 sm:p-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                {/* 1. Big Power On/Off Button */}
                <button
                  type="button"
                  onClick={handleToggleAudio}
                  disabled={isStarting}
                  aria-pressed={isAudioOn}
                  className={`min-h-[72px] w-full px-5 py-4 rounded-2xl border font-semibold text-left flex items-center justify-between gap-4 transition-all active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    isAudioOn
                      ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-100 shadow-[0_0_24px_rgba(16,185,129,0.14)]'
                      : 'bg-amber-500 border-amber-400 text-slate-950 hover:bg-amber-400 shadow-[0_6px_24px_rgba(245,158,11,0.22)]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                        isAudioOn
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-950/15 text-slate-950'
                      }`}
                    >
                      <Power className="w-6 h-6 stroke-[2.4]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base sm:text-lg font-bold leading-tight">
                        {isStarting
                          ? 'Conectando...'
                          : isAudioOn
                            ? 'Apagar Audio'
                            : 'Encender Audio'}
                      </div>
                      <div
                        className={`text-xs mt-0.5 truncate ${
                          isAudioOn ? 'text-emerald-300' : 'text-slate-900/80'
                        }`}
                      >
                        {isAudioOn
                          ? 'Micrófono activo · Baja latencia'
                          : 'Captura sin cancelación de eco'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-md shrink-0 ${
                      isAudioOn
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-slate-950/15 text-slate-950'
                    }`}
                  >
                    {isAudioOn ? 'ON' : 'OFF'}
                  </span>
                </button>

                {/* 4. Big Instant MUTE Effect Button */}
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-pressed={params.muted}
                  className={`min-h-[72px] w-full px-5 py-4 rounded-2xl border font-semibold text-left flex items-center justify-between gap-4 transition-all active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-red-400 ${
                    params.muted
                      ? 'bg-red-600 border-red-400 text-white shadow-[0_0_28px_rgba(239,68,68,0.35)]'
                      : 'bg-[#191E27] border-[#2C3442] text-slate-100 hover:bg-[#202632]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                        params.muted
                          ? 'bg-white/20 text-white'
                          : 'bg-[#10141B] text-slate-300 border border-[#2A313E]'
                      }`}
                    >
                      {params.muted ? (
                        <VolumeX className="w-6 h-6 stroke-[2.4]" />
                      ) : (
                        <Volume2 className="w-6 h-6" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-base sm:text-lg font-bold leading-tight">
                        {params.muted ? 'MUTE ACTIVO (Efecto Cortado)' : 'MUTE EFECTO'}
                      </div>
                      <div
                        className={`text-xs mt-0.5 truncate ${
                          params.muted ? 'text-red-100' : 'text-slate-400'
                        }`}
                      >
                        {params.muted
                          ? 'Toca para reactivar la reverberación'
                          : 'Corta la reverberación al instante'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-md shrink-0 ${
                      params.muted
                        ? 'bg-black/25 text-white'
                        : 'bg-[#10141B] text-slate-400'
                    }`}
                  >
                    {params.muted ? 'MUTE' : 'ACTIVO'}
                  </span>
                </button>
              </div>

              {/* Microphone Device Picker (appears when devices are enumerated) */}
              {devices.length > 0 && (
                <div className="mt-4 pt-4 border-t border-[#1F2530]">
                  <label
                    htmlFor="mic-device-select"
                    className="flex items-center gap-2 text-xs font-medium text-slate-400 mb-2"
                  >
                    <Mic className="w-3.5 h-3.5 text-slate-400" />
                    <span>Entrada de Micrófono</span>
                  </label>
                  <select
                    id="mic-device-select"
                    value={selectedDeviceId}
                    onChange={(e) => void handleDeviceChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D1015] border border-[#262D3A] text-sm text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    {devices.map((device) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {device.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </section>

            {/* 5. Input VU Meter */}
            <InputVuMeter
              isAudioOn={isAudioOn}
              getMeterReading={getMeterReading}
            />

            {/* 2. Connection Mode Selector */}
            <section
              aria-label="Selector de modo de conexión"
              className="rounded-2xl bg-[#13171E] border border-[#232934] p-4 sm:p-5"
            >
              <div className="flex items-center gap-2 mb-3">
                <Cable className="w-4 h-4 text-amber-400 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100 tracking-tight">
                  Modo de Conexión
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleModeChange('console-send')}
                  aria-pressed={params.mode === 'console-send'}
                  className={`min-h-[60px] w-full text-left px-4 py-3 rounded-xl border transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.mode === 'console-send'
                      ? 'bg-amber-500/15 border-amber-500 text-slate-50'
                      : 'bg-[#181D25] border-[#262D39] text-slate-300 hover:bg-[#1E242E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm sm:text-base font-semibold">
                      Modo Envío Consola (100% Wet)
                    </span>
                    <span
                      className={`font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded ${
                        params.mode === 'console-send'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#11151C] text-slate-400'
                      }`}
                    >
                      FX RETURN
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Solo deja pasar la señal con efecto, sin voz directa. Ideal para conectar a un canal auxiliar de consola.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleModeChange('direct-mic')}
                  aria-pressed={params.mode === 'direct-mic'}
                  className={`min-h-[60px] w-full text-left px-4 py-3 rounded-xl border transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.mode === 'direct-mic'
                      ? 'bg-amber-500/15 border-amber-500 text-slate-50'
                      : 'bg-[#181D25] border-[#262D39] text-slate-300 hover:bg-[#1E242E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm sm:text-base font-semibold">
                      Modo Micrófono Directo (Dry/Wet)
                    </span>
                    <span
                      className={`font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded ${
                        params.mode === 'direct-mic'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#11151C] text-slate-400'
                      }`}
                    >
                      DRY + WET
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Mezcla tu voz original limpia con el efecto de reverberación para salir directo a parlantes o audífonos.
                  </p>
                </button>
              </div>

              {/* Active Signal Flow Summary */}
              <div className="mt-3 pt-3 border-t border-[#1F2530] text-xs text-slate-400 flex items-center justify-between gap-2">
                <span className="truncate">{signalSummary}</span>
                <span className="font-mono-tabular text-slate-300 shrink-0">
                  HPF {params.highPassHz} Hz
                </span>
              </div>
            </section>
          </div>

          {/* Right Column: 4 Tactile DSP Faders */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <ConsoleFader
              id="wet-level-fader"
              label="Nivel de Reverb (Wet)"
              description={
                params.mode === 'console-send'
                  ? 'Nivel de retorno de efecto hacia la consola (voz directa en 0%)'
                  : 'Cantidad de reverberación mezclada sobre la voz original'
              }
              value={params.wetLevel}
              min={0}
              max={100}
              step={1}
              displayValue={`${params.wetLevel}%`}
              secondaryValue={params.muted ? 'Silenciado' : undefined}
              accentColor={params.muted ? '#EF4444' : '#F59E0B'}
              onChange={(wetLevel) =>
                setParams((prev) => ({ ...prev, wetLevel }))
              }
              presets={[
                { label: 'Sutil · 25%', value: 25 },
                { label: 'Vocal · 50%', value: 50 },
                { label: 'Máximo · 100%', value: 100 },
              ]}
            />

            <ConsoleFader
              id="decay-fader"
              label="Tamaño de Sala / Cola (Decay)"
              description="Duración de la reverberación desde cuarto pequeño hasta salón amplio"
              value={params.decaySeconds}
              min={0.4}
              max={2.5}
              step={0.05}
              displayValue={`${params.decaySeconds.toFixed(2)} s`}
              secondaryValue={describeRoomSize(params.decaySeconds)}
              accentColor="#F59E0B"
              onChange={(decaySeconds) =>
                setParams((prev) => ({ ...prev, decaySeconds }))
              }
              presets={[
                { label: 'Sala Chica · 0.4s', value: 0.4 },
                { label: 'Estudio · 1.2s', value: 1.2 },
                { label: 'Hall · 2.5s', value: 2.5 },
              ]}
            />

            <ConsoleFader
              id="highpass-fader"
              label="Filtro de Graves (High-Pass)"
              description="Elimina retumbes, golpes de micrófono y zumbidos graves antes del efecto"
              value={params.highPassHz}
              min={80}
              max={250}
              step={5}
              displayValue={`${params.highPassHz} Hz`}
              secondaryValue="Corte bajo 12 dB/oct"
              accentColor="#38BDF8"
              onChange={(highPassHz) =>
                setParams((prev) => ({ ...prev, highPassHz }))
              }
              presets={[
                { label: '80 Hz · Cálido', value: 80 },
                { label: '120 Hz · Voz', value: 120 },
                { label: '200 Hz · Limpio', value: 200 },
              ]}
            />

            <ConsoleFader
              id="output-gain-fader"
              label="Ganancia de Salida"
              description="Nivel maestro de salida hacia auriculares o línea de consola"
              value={params.outputGain}
              min={0}
              max={200}
              step={5}
              displayValue={`${params.outputGain}%`}
              secondaryValue={formatGainDb(params.outputGain)}
              accentColor="#10B981"
              onChange={(outputGain) =>
                setParams((prev) => ({ ...prev, outputGain }))
              }
              presets={[
                { label: '75% (-2.5 dB)', value: 75 },
                { label: '100% (0 dB)', value: 100 },
                { label: '140% (+3 dB)', value: 140 },
              ]}
            />
          </div>
        </div>
      </main>

      {/* Mobile Sticky Quick-Action Thumb Bar (< 15% height) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0D1016]/95 backdrop-blur-md border-t border-[#232934] px-3 py-2.5">
        <div className="grid grid-cols-2 gap-2.5 max-w-lg mx-auto">
          <button
            type="button"
            onClick={handleToggleAudio}
            disabled={isStarting}
            className={`min-h-[48px] px-3 py-2 rounded-xl border font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.97] ${
              isAudioOn
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                : 'bg-amber-500 border-amber-400 text-slate-950'
            }`}
          >
            <Power className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {isStarting ? 'Conectando' : isAudioOn ? 'Apagar' : 'Encender'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`min-h-[48px] px-3 py-2 rounded-xl border font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.97] ${
              params.muted
                ? 'bg-red-600 border-red-400 text-white'
                : 'bg-[#1A202A] border-[#2D3544] text-slate-100'
            }`}
          >
            {params.muted ? (
              <VolumeX className="w-4 h-4 shrink-0" />
            ) : (
              <Volume2 className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">
              {params.muted ? 'MUTE ACTIVO' : 'MUTE EFECTO'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
