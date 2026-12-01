import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateParams(params);
    setRuntimeInfo(engine.getRuntimeInfo());
  }, [params]);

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

      <main className="max-w-6xl w-full mx-auto px-4 py-5 pb-28 space-y-5 flex-1">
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

        <section
          aria-label="Controles principales de señal y entrada"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4"
        >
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

        <InputVuMeter isAudioOn={isAudioOn} getMeterReading={getMeterReading} />

        <section
          aria-label="Controles deslizantes de reverberación y ganancia"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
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
