// Collect a single utterance. Keep a short lead-in for soft consonants,
// require sustained sound to trigger, and allow pauses between words.
class Utterance extends AudioWorkletProcessor {
  constructor() {
    super();
    this.audio = new Float32Array(16 * sampleRate);
    this.offset = this.onset = this.lastVoice = this.active = 0;
    this.floor = 0.003;
  }

  process(inputs) {
    const frame = inputs[0][0];
    if (!frame) return true;
    const n = frame.length;
    this.audio.set(frame, this.offset);
    this.offset += n;
    let power = 0;
    for (const value of frame) power += value * value;
    const rms = Math.sqrt(power / n);
    const threshold = Math.max(0.008, this.floor * 3);
    if (rms > threshold) {
      this.active += n;
      this.lastVoice = this.offset;
      if (!this.onset && this.active >= sampleRate * 0.08) this.onset = this.offset;
    } else {
      if (!this.onset) this.floor += (rms - this.floor) * 0.02;
      this.active = Math.max(0, this.active - n / 2);
    }
    const quiet = this.onset && this.offset - this.lastVoice > 1.15 * sampleRate;
    if (!quiet && this.offset < sampleRate * (this.onset ? 15 : 9)) return true;
    const audio = this.onset
      ? this.audio.slice(Math.max(0, this.onset - 0.4 * sampleRate), this.lastVoice + 0.25 * sampleRate)
      : new Float32Array();
    this.port.postMessage(audio, [audio.buffer]);
    return false;
  }
}

registerProcessor("utterance", Utterance);
