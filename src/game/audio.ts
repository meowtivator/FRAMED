export type GameAudioCue = "transition" | "switch" | "pickup" | "rec" | "static";

type AudioEnabledListener = (enabled: boolean) => void;

let context: AudioContext | undefined;
let master: GainNode | undefined;
let ambientStarted = false;
let gameStarted = false;
let enabled = true;
const listeners = new Set<AudioEnabledListener>();

function getAudioContext(): AudioContext | undefined {
  if (context) return context;
  const AudioContextClass = window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return undefined;

  try {
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = enabled ? 1 : 0;
    master.connect(context.destination);
    return context;
  } catch {
    return undefined;
  }
}

function resume(audioContext: AudioContext): void {
  if (audioContext.state === "suspended") void audioContext.resume().catch(() => undefined);
}

function rampMaster(target: number): void {
  if (!context || !master) return;
  const now = context.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(master.gain.value, now);
  master.gain.linearRampToValueAtTime(target, now + 0.04);
}

function startAmbient(audioContext: AudioContext): void {
  if (ambientStarted || !master) return;
  ambientStarted = true;

  [46, 69].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.value = index === 0 ? 0.012 : 0.005;
    oscillator.connect(gain).connect(master!);
    oscillator.start();
  });
}

function playTone(
  audioContext: AudioContext,
  startFrequency: number,
  endFrequency: number,
  duration: number,
  volume: number,
  type: OscillatorType
): void {
  if (!master) return;
  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(startFrequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain).connect(master);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.01);
}

function playStatic(audioContext: AudioContext): void {
  if (!master) return;
  const sampleCount = Math.ceil(audioContext.sampleRate * 0.045);
  const buffer = audioContext.createBuffer(1, sampleCount, audioContext.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 1729;
  for (let index = 0; index < samples.length; index += 1) {
    seed = (seed * 48271) % 0x7fffffff;
    samples[index] = (seed / 0x7fffffff) * 2 - 1;
  }
  const source = audioContext.createBufferSource();
  const gain = audioContext.createGain();
  source.buffer = buffer;
  gain.gain.value = 0.018;
  source.connect(gain).connect(master);
  source.start();
}

export function startGameAudio(): void {
  gameStarted = true;
  if (!enabled) return;
  const audioContext = getAudioContext();
  if (!audioContext) return;
  resume(audioContext);
  startAmbient(audioContext);
  rampMaster(1);
}

export function playGameCue(cue: GameAudioCue): void {
  if (!gameStarted || !enabled) return;
  const audioContext = getAudioContext();
  if (!audioContext) return;
  resume(audioContext);
  startAmbient(audioContext);

  if (cue === "static") {
    playStatic(audioContext);
    return;
  }

  const cueSettings: Record<Exclude<GameAudioCue, "static">, [number, number, number, number, OscillatorType]> = {
    transition: [92, 164, 0.26, 0.028, "sine"],
    switch: [240, 105, 0.22, 0.045, "square"],
    pickup: [410, 680, 0.18, 0.035, "sine"],
    rec: [720, 860, 0.08, 0.025, "square"]
  };
  playTone(audioContext, ...cueSettings[cue]);
}

export function isGameAudioEnabled(): boolean {
  return enabled;
}

export function setGameAudioEnabled(nextEnabled: boolean): void {
  if (enabled === nextEnabled) return;
  enabled = nextEnabled;
  if (enabled && gameStarted) {
    const audioContext = getAudioContext();
    if (audioContext) {
      resume(audioContext);
      startAmbient(audioContext);
    }
  }
  rampMaster(enabled ? 1 : 0);
  listeners.forEach((listener) => listener(enabled));
}

export function toggleGameAudio(): boolean {
  setGameAudioEnabled(!enabled);
  return enabled;
}

export function subscribeToGameAudio(listener: AudioEnabledListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
