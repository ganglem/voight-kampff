// The terminal's entire audio signal is generated locally. No microphone input.
let ctx: AudioContext;
let output: GainNode;
let room: DelayNode;
let noise: AudioBuffer;
let suspendTimer: number | undefined;
let enabled = false, lastHover = -1;

function gain(node: AudioNode, level: number, target?: AudioNode) {
  const g = ctx.createGain();
  g.gain.value = level;
  node.connect(g);
  if (target) g.connect(target);
  return g;
}

function oscillator(type: OscillatorType, frequency: number) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  return osc;
}

function modulate(param: AudioParam, hz: number, depth: number) {
  const lfo = oscillator('sine', hz);
  gain(lfo, depth).connect(param);
  lfo.start();
}

function air(frequency: number, q: number) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;
  source.connect(filter);
  return { source, filter };
}

function setup() {
  const Audio = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) throw new Error("Web Audio unavailable");
  ctx = new Audio();
  output = ctx.createGain();
  output.gain.value = 0;
  output.connect(ctx.destination);

  // Dark, short tape echo, fed only by pitched cues and scanner sweeps.
  room = ctx.createDelay();
  room.delayTime.value = 0.184;
  const damping = ctx.createBiquadFilter();
  damping.frequency.value = 1250;
  room.connect(damping);
  gain(damping, 0.22, room);
  gain(damping, 0.19, output);

  noise = ctx.createBuffer(1, 96000, 24000);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const fan = air(330, 0.82);
  modulate(fan.filter.frequency, 0.081, 56);
  gain(fan.filter, 0.054, output);
  fan.source.start();
  const hiss = air(1750, 0.68);
  gain(hiss.filter, 0.008, output);
  hiss.source.start();

  // Slowly beating transformers, with a drifting open fifth above them.
  for (const [hz, level, rate] of [[55, .024, .061], [110.3, .019, .13],
                                   [164.81, .009, .044], [219.68, .005, .103]] as const) {
    const osc = oscillator(hz === 55 ? 'triangle' : 'sine', hz);
    const volume = gain(osc, level, output);
    modulate(volume.gain, rate, level * .38);
    modulate(osc.frequency, rate * .8, hz * .0014);
    osc.start();
  }
}

function envelope(node: AudioNode, start: number, duration: number, level: number, attack: number, echo: boolean) {
  const g = gain(node, 0, output);
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(level, start + attack);
  g.gain.exponentialRampToValueAtTime(.00001, start + duration);
  if (echo) g.connect(room);
}

function tone(t: number, from: number, to: number, duration: number, level: number, attack = .003, echo = false, type: OscillatorType = 'sine') {
  const osc = oscillator(type, from);
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + duration * .7);
  envelope(osc, t, duration, level, attack, echo);
  osc.start(t);
  osc.stop(t + duration);
}

function sweep(t: number, from: number, to: number, duration: number, level: number, q = 1, attack = .002) {
  const { source, filter } = air(from, q);
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + duration * .76);
  envelope(filter, t, duration, level, attack, duration > .18);
  source.start(t);
  source.stop(t + duration);
}

function updatePower() {
  if (!ctx) return;
  clearTimeout(suspendTimer);
  const on = enabled && !document.hidden;
  if (on) ctx.resume().catch(() => {});
  output.gain.cancelScheduledValues(ctx.currentTime);
  output.gain.setTargetAtTime(on ? .77 : 0, ctx.currentTime, on ? .025 : .009);
  if (!on) {
    // Let the gain fade finish before freezing the audio graph.
    suspendTimer = window.setTimeout(() => {
      if (!enabled || document.hidden) ctx.suspend().catch(() => {});
    }, 65);
  }
}

function audible() {
  return enabled && !document.hidden && ctx;
}

document.addEventListener('visibilitychange', updatePower);
window.addEventListener('pageshow', updatePower);

export const sfx = {
  setEnabled(value: boolean) {
    if (value && !ctx) {
      try { setup(); } catch { return false; }
    }
    const starting = value && !enabled;
    enabled = Boolean(value);
    updatePower();
    if (starting && audible()) {
      const t = ctx.currentTime;
      sweep(t, 130, 1800, .66, .095, 3.2, .14);
      tone(t, 68, 110, 1.15, .076, .17, true, 'triangle');
      tone(t + .17, 440, 440, .33, .044, .014, true);
      tone(t + .25, 660, 659, .45, .033, .018, true);
    }
    return enabled;
  },
  hover() {
    if (!audible()) return;
    const t = ctx.currentTime;
    if (t - lastHover < .085) return;
    lastHover = t;
    sweep(t, 2400, 900, .041, .095);
    tone(t, 880, 873, .075, .027);
  },
  press() {
    if (!audible()) return;
    const t = ctx.currentTime;
    sweep(t, 2450, 340, .085, .27, .7);
    tone(t, 206, 75, .185, .135, .002, false, 'triangle');
    sweep(t + .058, 1170, 420, .055, .18);
    tone(t + .058, 440, 436, .2, .051, .007, true);
  },
  scan() {
    if (!audible()) return;
    const t = ctx.currentTime;
    sweep(t, 380, 2400, .5, .15, 5, .11);
    tone(t, 166, 335, .39, .037, .065, true, 'triangle');
    tone(t + .22, 659, 659, .29, .039, .01, true);
  },
  camera() {
    if (!audible()) return;
    const t = ctx.currentTime;
    sweep(t, 1400, 180, .39, .2, 3, .06);
    tone(t + .13, 554, 554, .14, .04);
    tone(t + .21, 831, 831, .23, .037, .01, true);
  },
  pulse() {
    if (!audible()) return;
    const t = ctx.currentTime;
    tone(t, 108, 65, .21, .023, .014);
    tone(t + .13, 96, 70, .16, .011, .012);
    tone(t, 880, 880, .125, .008, .015);
  },
  finish() {
    if (!audible()) return;
    const t = ctx.currentTime;
    sweep(t, 1240, 170, 1.35, .117, 2.4, .145);
    [110, 164.81, 261.63, 329.63, 493.88].forEach((hz, i) => {
      tone(t + i * .093, hz * .99, hz, 3.2, .085 / (1 + i * .45), .29, true, 'triangle');
    });
  }
};
