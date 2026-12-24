import type { PingType } from "@/lib/tacticalMap";

// Âm thanh tự tổng hợp bằng Web Audio, không dùng file của Riot Games
let ctx: AudioContext | null = null;

/** Phải gọi trong một thao tác bấm/chạm thì trình duyệt mới cho phát tiếng. */
export function unlockAudio() {
  ctx ??= new AudioContext();
  void ctx.resume();
}

const TONES: Record<PingType, { wave: OscillatorType; notes: number[] }> = {
  ATTACK: { wave: "square", notes: [660, 990] },
  RETREAT: { wave: "sawtooth", notes: [520, 390, 520, 390] },
  DEFEND: { wave: "triangle", notes: [220, 220] },
  MOVE: { wave: "sine", notes: [590, 880] },
};

export function playPing(type: PingType) {
  if (!ctx || ctx.state !== "running") return;
  const { wave, notes } = TONES[type];
  notes.forEach((freq, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    const at = ctx!.currentTime + i * 0.12;
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(at);
    osc.stop(at + 0.12);
  });
}
