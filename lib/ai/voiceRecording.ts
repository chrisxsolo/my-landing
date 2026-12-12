// Raw mono samples let the server determine billable duration independently
// of browser codecs, timestamps and untrusted container metadata.
const SAMPLE_RATE = 16_000;
const BYTES_PER_SECOND = SAMPLE_RATE * 2;

export async function voiceSamples(recording: Blob): Promise<Blob> {
  const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await decoder.decodeAudioData(await recording.arrayBuffer());
  const channel = audio.getChannelData(0);
  const pcm = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i++) {
    pcm[i] = Math.round(Math.max(-1, Math.min(1, channel[i])) * 32767);
  }
  return new Blob([pcm], { type: "audio/pcm" });
}

export function whisperRecording(audio: Blob) {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const bytes = new Uint8Array(header);
  const tag = (offset: number, name: string) => bytes.set(new TextEncoder().encode(name), offset);
  tag(0, "RIFF");
  view.setUint32(4, audio.size + 36, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, BYTES_PER_SECOND, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, audio.size, true);
  // Whisper-1 costs $0.006/minute. Charge each started second conservatively.
  return { file: new Blob([header, audio], { type: "audio/wav" }), micros: Math.ceil(audio.size / BYTES_PER_SECOND) * 100 };
}
