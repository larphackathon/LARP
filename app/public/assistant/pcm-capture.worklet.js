// Saathi voice: copies microphone frames to the main thread in ~50 ms blocks. Nothing is stored.
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = [];
    this.size = 0;
    this.block = Math.round(sampleRate / 20);
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) {
      this.buf.push(new Float32Array(ch));
      this.size += ch.length;
      if (this.size >= this.block) {
        const out = new Float32Array(this.size);
        let o = 0;
        for (const b of this.buf) {
          out.set(b, o);
          o += b.length;
        }
        this.buf = [];
        this.size = 0;
        this.port.postMessage(out, [out.buffer]);
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);
