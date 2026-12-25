import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSource, EncodedPacketSink, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, QUALITY_HIGH, type VideoSample, VideoSampleSink } from 'mediabunny';
import type { Pixels } from './pixels';

/** The browser has no decoder for this kind of video. */
export class CannotDecode extends Error {}

export interface Frame { index: number; timestampMs: number; sample: VideoSample }

export interface Video {
  width: number;
  height: number;
  codec: string | null;
  /** Seconds, of the frames in the order shown. */
  times: number[];
  /** The caller closes the sample of each frame, or passes it to `pixelsOf`. */
  frames(from: number, to: number, step?: number): AsyncGenerator<Frame>;
  /** Ends the reading; frames cannot be asked for after it. */
  close(): void;
}

export async function openVideo(file: Blob): Promise<Video> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('No video track in this file');
  if (!await track.canDecode()) throw new CannotDecode(`This browser cannot decode ${track.codec ?? 'this video'}`);

  // Trimmed on the phone, a video still holds the frames before its start, with times
  // below zero. Players and OpenCV leave them out.
  const times: number[] = [];
  for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true }))
    if (packet.timestamp >= -0.0005) times.push(packet.timestamp);
  times.sort((a, b) => a - b);

  async function* frames(from: number, to: number, step = 1): AsyncGenerator<Frame> {
    const last = Math.min(to, times.length) - 1;
    if (from > last) return;
    let index = from;
    for await (const sample of new VideoSampleSink(track!).samples(Math.max(0, times[from]), times[last] + 0.0005)) {
      // The place in the video is that of the nearest time
      while (index < last && Math.abs(times[index + 1] - sample.timestamp) <= Math.abs(times[index] - sample.timestamp)) index++;
      const early = sample.timestamp < times[from] - 0.0005;
      if (early || (index - from) % step) { sample.close(); continue; }
      yield { index, timestampMs: sample.timestamp * 1000, sample };
    }
  }
  return { width: track.displayWidth, height: track.displayHeight, codec: track.codec, times, frames, close: () => input.dispose() };
}

/** Reads frames as pixels, over and over through one canvas. */
export function pixelReader(width: number, height: number) {
  // On the graphics card, not `willReadFrequently`: for a 10-bit HDR frame the
  // conversion took 15 ms there and 495 ms on the processor.
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  return {
    canvas,
    read(sample: VideoSample): Pixels {
      sample.draw(ctx, 0, 0, width, height);
      sample.close();
      return { width, height, data: ctx.getImageData(0, 0, width, height).data };
    },
  };
}

/** Largest size of the same shape with no side above the limit; even, as encoders want it. */
export function sizeWithin(width: number, height: number, limit: number) {
  const scale = Math.min(1, limit / Math.max(width, height));
  const even = (v: number) => Math.max(2, Math.round(v * scale / 2) * 2);
  return { width: even(width), height: even(height) };
}

/** An MP4 from pictures drawn one after another on the canvas. */
export async function videoWriter(canvas: OffscreenCanvas) {
  const { width, height } = canvas;
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height });
  if (!codec) throw new Error('This browser cannot encode video');
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(source);
  await output.start();
  return {
    add: (seconds: number, duration: number) => source.add(seconds, duration),
    async finish() {
      await output.finalize();
      return new Blob([target.buffer!], { type: 'video/mp4' });
    },
  };
}
