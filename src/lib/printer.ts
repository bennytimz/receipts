// A soft thermal-printer sound, synthesised (no audio files): short filtered
// noise ticks, one per printed line. Off unless the user turns it on.
let ctx: AudioContext | null = null;

export function tick(volume = 0.05) {
  try {
    ctx ??= new AudioContext();
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2 * (i % 90 < 45 ? 1 : 0.4);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  } catch {
    /* audio unavailable */
  }
}
