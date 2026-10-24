/**
 * Live input level of one audio track: the RMS of the waveform, 0 (silence) to about 0.3 (loud
 * speech). Built on an AudioContext the caller created during a tap, because browsers keep a
 * context made outside a user gesture suspended, and a suspended context only ever reads silence.
 */
export function levelMeter(ctx: AudioContext, track: MediaStreamTrack) {
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  return {
    read(): number {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      return Math.sqrt(sum / data.length);
    },
    stop() {
      source.disconnect();
    },
  };
}
