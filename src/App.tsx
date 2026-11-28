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
  if (error instanceof Error && error.message) {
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
