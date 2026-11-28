export type RoutingMode = 'console-send' | 'direct-mic';

export interface ReverbParams {
  mode: RoutingMode;
  wetLevel: number; // 0 to 100 (%)
  decaySeconds: number; // 0.4 to 2.5 (s)
  highPassHz: number; // 80 to 250 (Hz)
  outputGain: number; // 0 to 200 (%, where 100% = 0 dB unity)
  muted: boolean;
}

export interface MeterReading {
  rmsDb: number; // -60 to 0
  peakDb: number; // -60 to 0
  rmsLinear: number; // 0 to 1
  peakLinear: number; // 0 to 1
  clipping: boolean;
}

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export interface EngineRuntimeInfo {
  sampleRate: number;
  baseLatencyMs: number | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function linearToDb(linear: number): number {
  if (linear <= 0.00001) return -60;
  return clamp(20 * Math.log10(linear), -60, 0);
}

/**
 * Generates a realistic, warm stereo Impulse Response buffer for Web Audio ConvolverNode.
 * Combines subtle early reflections with an exponentially decaying, HF-damped diffuse tail.
 */
function buildStereoImpulseResponse(
  ctx: BaseAudioContext,
  decaySeconds: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const clampedDecay = clamp(decaySeconds, 0.25, 4.0);
  // Total buffer covers full RT60 tail + slight safety margin
  const length = Math.max(1, Math.floor(sampleRate * (clampedDecay + 0.12)));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Room size factor scales early reflection spread and HF damping slightly
  const sizeNorm = clamp((clampedDecay - 0.4) / (2.5 - 0.4), 0, 1);
  const earlyWindowSamples = Math.floor(sampleRate * (0.018 + sizeNorm * 0.042));

  // Discrete early reflections (stereo-decorrelated taps)
  const tapCount = 14;
  for (let t = 0; t < tapCount; t++) {
    const progress = (t + 1) / tapCount;
    const samplePos = Math.min(
      length - 1,
      Math.floor(earlyWindowSamples * Math.pow(progress, 1.35))
    );
    const tapGain = 0.22 * (1 - progress * 0.65);
    const pan = (t % 2 === 0 ? 1 : -1) * (0.35 + (t % 3) * 0.2);
    left[samplePos] += tapGain * (1 - Math.max(0, pan) * 0.5);
    right[samplePos] += tapGain * (1 - Math.max(0, -pan) * 0.5);
  }

  // Diffuse tail with RT60 exponential decay (-6.907755 = ln(0.001))
  const decayRate = 6.907755 / clampedDecay;
  const fadeInSamples = Math.floor(sampleRate * 0.008); // 8ms smooth onset
  const fadeOutSamples = Math.floor(sampleRate * 0.04);

  // One-pole low-pass smoothing states for warm studio tail (avoids harsh white-noise hiss)
  let lpL = 0;
  let lpR = 0;
  // Slightly warmer damping for larger halls
  const baseCutoffAlpha = 0.46 - sizeNorm * 0.14;

  for (let i = 0; i < length; i++) {
    const timeSec = i / sampleRate;
    const env = Math.exp(-decayRate * timeSec);

    // Gentle onset envelope so direct transient doesn't spike harshly
    const onset = i < fadeInSamples ? i / fadeInSamples : 1;
    // Smooth tail end to zero
    const remaining = length - 1 - i;
    const tailFade = remaining < fadeOutSamples ? remaining / fadeOutSamples : 1;

    // Sum two uniform randoms for smoother Gaussian-like density
    const whiteL = (Math.random() * 2 - 1 + (Math.random() * 2 - 1)) * 0.5;
    const whiteR = (Math.random() * 2 - 1 + (Math.random() * 2 - 1)) * 0.5;

    // Progressive HF damping as reverb tail decays
    const alpha = Math.max(0.14, baseCutoffAlpha * (1 - (i / length) * 0.45));
    lpL = lpL + alpha * (whiteL - lpL);
    lpR = lpR + alpha * (whiteR - lpR);

    const amp = env * onset * tailFade * 0.68;
    left[i] += lpL * amp;
    right[i] += lpR * amp;
  }

  return buffer;
}

export class ReverbAudioEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private highPassFilter: BiquadFilterNode | null = null;

  private dryGain: GainNode | null = null;
  private wetInputGain: GainNode | null = null;
  private convolverA: ConvolverNode | null = null;
  private convolverB: ConvolverNode | null = null;
  private convolverAGain: GainNode | null = null;
  private convolverBGain: GainNode | null = null;
  private activeConvolver: 'A' | 'B' = 'A';

  private wetLevelGain: GainNode | null = null;
  private wetMuteGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;

  private meterBuffer: Float32Array<ArrayBuffer> | null = null;
  private byteMeterBuffer: Uint8Array<ArrayBuffer> | null = null;
  private decayDebounceTimer: number | null = null;
  private currentDecaySeconds = 1.2;

  public isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public async start(
    params: ReverbParams,
    preferredDeviceId?: string
  ): Promise<{ info: EngineRuntimeInfo; devices: AudioDeviceOption[]; activeDeviceId: string | null }> {
    await this.stop();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Este navegador no soporta captura de micrófono con Web Audio API.'
      );
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) {
      throw new Error('Web Audio API no está disponible en este dispositivo.');
    }

    // Request low-latency microphone capture disabling browser speech DSP
    const baseConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };

    if (preferredDeviceId) {
      baseConstraints.deviceId = { exact: preferredDeviceId };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: baseConstraints,
        video: false,
      });
    } catch (err) {
      // Retry without exact deviceId if selected device is unavailable, keeping raw audio flags
      if (preferredDeviceId) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        });
      } else {
        throw err;
      }
    }

    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.ctx = ctx;
    this.stream = stream;
    this.currentDecaySeconds = params.decaySeconds;

    const micSource = ctx.createMediaStreamSource(stream);
    const inputAnalyser = ctx.createAnalyser();
    inputAnalyser.fftSize = 1024;
    inputAnalyser.smoothingTimeConstant = 0.2;

    const highPassFilter = ctx.createBiquadFilter();
    highPassFilter.type = 'highpass';
    highPassFilter.Q.value = 0.707;
    highPassFilter.frequency.value = clamp(params.highPassHz, 80, 250);

    const dryGain = ctx.createGain();
    const wetInputGain = ctx.createGain();

    const convolverA = ctx.createConvolver();
    const convolverB = ctx.createConvolver();
    convolverA.normalize = true;
    convolverB.normalize = true;

    const initialIR = buildStereoImpulseResponse(ctx, params.decaySeconds);
    convolverA.buffer = initialIR;
    convolverB.buffer = initialIR;

    const convolverAGain = ctx.createGain();
    const convolverBGain = ctx.createGain();
    convolverAGain.gain.value = 1;
    convolverBGain.gain.value = 0;
    this.activeConvolver = 'A';

    const wetLevelGain = ctx.createGain();
    const wetMuteGain = ctx.createGain();
    const masterGain = ctx.createGain();

    // Transparent safety limiter at -1.5 dBFS to protect speakers/headphones from accidental feedback peaks
    const safetyLimiter = ctx.createDynamicsCompressor();
    safetyLimiter.threshold.value = -1.5;
    safetyLimiter.knee.value = 3;
    safetyLimiter.ratio.value = 16;
    safetyLimiter.attack.value = 0.002;
    safetyLimiter.release.value = 0.08;

    // Wire DSP graph:
    // Mic -> InputAnalyser (raw input metering)
    // Mic -> HighPassFilter -> DryGain -> MasterGain
    // Mic -> HighPassFilter -> WetInputGain -> ConvolverA/B -> WetLevelGain -> WetMuteGain -> MasterGain
    // MasterGain -> SafetyLimiter -> Destination
    micSource.connect(inputAnalyser);
    micSource.connect(highPassFilter);

    highPassFilter.connect(dryGain);
    dryGain.connect(masterGain);

    highPassFilter.connect(wetInputGain);
    wetInputGain.connect(convolverA);
    wetInputGain.connect(convolverB);
    convolverA.connect(convolverAGain);
    convolverB.connect(convolverBGain);
    convolverAGain.connect(wetLevelGain);
    convolverBGain.connect(wetLevelGain);
    wetLevelGain.connect(wetMuteGain);
    wetMuteGain.connect(masterGain);

    masterGain.connect(safetyLimiter);
    safetyLimiter.connect(ctx.destination);

    this.micSource = micSource;
    this.inputAnalyser = inputAnalyser;
    this.highPassFilter = highPassFilter;
    this.dryGain = dryGain;
    this.wetInputGain = wetInputGain;
    this.convolverA = convolverA;
    this.convolverB = convolverB;
    this.convolverAGain = convolverAGain;
    this.convolverBGain = convolverBGain;
    this.wetLevelGain = wetLevelGain;
    this.wetMuteGain = wetMuteGain;
    this.masterGain = masterGain;
    this.safetyLimiter = safetyLimiter;

    this.meterBuffer = new Float32Array(new ArrayBuffer(inputAnalyser.fftSize * 4));
    this.byteMeterBuffer = new Uint8Array(new ArrayBuffer(inputAnalyser.fftSize));

    this.applyParamsImmediate(params);

    const activeTrack = stream.getAudioTracks()[0];
    const activeSettings = activeTrack?.getSettings();
    const activeDeviceId = activeSettings?.deviceId || null;

    const devices = await this.listInputDevices();
    const baseLatencyMs =
      typeof ctx.baseLatency === 'number' && !Number.isNaN(ctx.baseLatency)
        ? Math.round(ctx.baseLatency * 1000 * 10) / 10
        : null;

    return {
      info: {
        sampleRate: ctx.sampleRate,
        baseLatencyMs,
      },
      devices,
      activeDeviceId,
    };
  }

  public async listInputDevices(): Promise<AudioDeviceOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all
        .filter((d) => d.kind === 'audioinput')
        .map((d, index) => ({
          deviceId: d.deviceId,
          label: d.label || `Micrófono ${index + 1}`,
        }));
    } catch {
      return [];
    }
  }

  public async stop(): Promise<void> {
    if (this.decayDebounceTimer !== null) {
      window.clearTimeout(this.decayDebounceTimer);
      this.decayDebounceTimer = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch {
        // Ignore close errors if already closed
      }
      this.ctx = null;
    }

    this.micSource = null;
    this.inputAnalyser = null;
    this.highPassFilter = null;
    this.dryGain = null;
    this.wetInputGain = null;
    this.convolverA = null;
    this.convolverB = null;
    this.convolverAGain = null;
    this.convolverBGain = null;
    this.wetLevelGain = null;
    this.wetMuteGain = null;
    this.masterGain = null;
    this.safetyLimiter = null;
    this.meterBuffer = null;
    this.byteMeterBuffer = null;
  }

  private applyParamsImmediate(params: ReverbParams): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const dryTarget = params.mode === 'direct-mic' ? 1.0 : 0.0;
    const wetTarget = clamp(params.wetLevel / 100, 0, 1);
    const outputTarget = clamp(params.outputGain / 100, 0, 2);
    const muteTarget = params.muted ? 0.0 : 1.0;

    this.dryGain?.gain.setValueAtTime(dryTarget, now);
    this.wetLevelGain?.gain.setValueAtTime(wetTarget, now);
    this.wetMuteGain?.gain.setValueAtTime(muteTarget, now);
    this.wetInputGain?.gain.setValueAtTime(muteTarget, now);
    this.masterGain?.gain.setValueAtTime(outputTarget, now);
    this.highPassFilter?.frequency.setValueAtTime(
      clamp(params.highPassHz, 80, 250),
      now
    );
  }

  public updateParams(params: ReverbParams): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const dryTarget = params.mode === 'direct-mic' ? 1.0 : 0.0;
    const wetTarget = clamp(params.wetLevel / 100, 0, 1);
    const outputTarget = clamp(params.outputGain / 100, 0, 2);
    const muteTarget = params.muted ? 0.0 : 1.0;

    // 12ms smooth ramp prevents zipper noise while feeling instant
    this.dryGain?.gain.setTargetAtTime(dryTarget, now, 0.012);
    this.wetLevelGain?.gain.setTargetAtTime(wetTarget, now, 0.012);
    this.masterGain?.gain.setTargetAtTime(outputTarget, now, 0.012);
    this.highPassFilter?.frequency.setTargetAtTime(
      clamp(params.highPassHz, 80, 250),
      now,
      0.015
    );

    // 4ms ultra-fast anti-click cut for MUTE button
    this.wetMuteGain?.gain.setTargetAtTime(muteTarget, now, 0.004);
    this.wetInputGain?.gain.setTargetAtTime(muteTarget, now, 0.004);

    if (Math.abs(params.decaySeconds - this.currentDecaySeconds) > 0.015) {
      this.scheduleDecayUpdate(params.decaySeconds);
    }
  }

  private scheduleDecayUpdate(decaySeconds: number): void {
    this.currentDecaySeconds = decaySeconds;
    if (this.decayDebounceTimer !== null) {
      window.clearTimeout(this.decayDebounceTimer);
    }
    this.decayDebounceTimer = window.setTimeout(() => {
      this.decayDebounceTimer = null;
      this.crossfadeConvolverDecay(this.currentDecaySeconds);
    }, 65);
  }

  private crossfadeConvolverDecay(decaySeconds: number): void {
    if (
      !this.ctx ||
      !this.convolverA ||
      !this.convolverB ||
      !this.convolverAGain ||
      !this.convolverBGain
    ) {
      return;
    }

    const nextIR = buildStereoImpulseResponse(this.ctx, decaySeconds);
    const now = this.ctx.currentTime;
    const fadeDuration = 0.045;

    if (this.activeConvolver === 'A') {
      this.convolverB.buffer = nextIR;
      this.convolverAGain.gain.setTargetAtTime(0, now, fadeDuration / 3);
      this.convolverBGain.gain.setTargetAtTime(1, now, fadeDuration / 3);
      this.activeConvolver = 'B';
    } else {
      this.convolverA.buffer = nextIR;
      this.convolverBGain.gain.setTargetAtTime(0, now, fadeDuration / 3);
      this.convolverAGain.gain.setTargetAtTime(1, now, fadeDuration / 3);
      this.activeConvolver = 'A';
    }
  }

  public getMeterReading(): MeterReading {
    if (!this.inputAnalyser) {
      return {
        rmsDb: -60,
        peakDb: -60,
        rmsLinear: 0,
        peakLinear: 0,
        clipping: false,
      };
    }

    let sumSquares = 0;
    let peak = 0;

    if (
      this.meterBuffer &&
      typeof this.inputAnalyser.getFloatTimeDomainData === 'function'
    ) {
      this.inputAnalyser.getFloatTimeDomainData(this.meterBuffer);
      const len = this.meterBuffer.length;
      for (let i = 0; i < len; i++) {
        const absVal = Math.abs(this.meterBuffer[i]);
        if (absVal > peak) peak = absVal;
        sumSquares += absVal * absVal;
      }
      const rms = Math.sqrt(sumSquares / len);
      return {
        rmsDb: linearToDb(rms),
        peakDb: linearToDb(peak),
        rmsLinear: clamp(rms, 0, 1),
        peakLinear: clamp(peak, 0, 1),
        clipping: peak >= 0.96,
      };
    }

    if (this.byteMeterBuffer) {
      this.inputAnalyser.getByteTimeDomainData(this.byteMeterBuffer);
      const len = this.byteMeterBuffer.length;
      for (let i = 0; i < len; i++) {
        const normalized = (this.byteMeterBuffer[i] - 128) / 128;
        const absVal = Math.abs(normalized);
        if (absVal > peak) peak = absVal;
        sumSquares += absVal * absVal;
      }
      const rms = Math.sqrt(sumSquares / len);
      return {
        rmsDb: linearToDb(rms),
        peakDb: linearToDb(peak),
        rmsLinear: clamp(rms, 0, 1),
        peakLinear: clamp(peak, 0, 1),
        clipping: peak >= 0.96,
      };
    }

    return {
      rmsDb: -60,
      peakDb: -60,
      rmsLinear: 0,
      peakLinear: 0,
      clipping: false,
    };
  }
}
