/**
 * When the recording of a video began, by the time its camera wrote into the file (MP4 and MOV). An iPhone says it by a
 * name of its own, which stays when the video is trimmed or exported, while the movie header is then of that day. Android's
 * own writer (MPEG4Writer) makes the header as the recording ends.
 */
const FROM_1904 = 2_082_844_800;   // seconds from 1904, where the clock of these files starts, to 1970

export async function recordedAt(file: Blob): Promise<string | null> {
  const movie = await box(file, 0, file.size, 'moov');
  const named = movie && await metadata(file, movie);
  const camera = named?.get('com.apple.quicktime.creationdate');
  // As 2022-04-28T18:01:08+0200, a zone without a colon, which not every browser reads
  const said = camera ? Date.parse(camera.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) : NaN;
  if (likely(said / 1000)) return new Date(said).toISOString();
  const header = movie && await box(file, movie.from, movie.to, 'mvhd');
  if (!header || header.to - header.from < 20) return null;
  const view = new DataView(await file.slice(header.from, Math.min(header.to, header.from + 32)).arrayBuffer());
  const long = view.getUint8(0) === 1;
  if (long && view.byteLength < 32) return null;
  const written = (long ? Number(view.getBigUint64(4)) : view.getUint32(4)) - FROM_1904;
  const [scale, length] = long ? [view.getUint32(20), Number(view.getBigUint64(24))] : [view.getUint32(12), view.getUint32(16)];
  const seconds = written - (scale && [...named!.keys()].some(k => k.startsWith('com.android.')) ? Math.round(length / scale) : 0);
  // A file made anew by a program often says nothing (0) or the start of its clock
  return likely(seconds) ? new Date(seconds * 1000).toISOString() : null;
}
const likely = (seconds: number) => seconds > 946_684_800 && seconds * 1000 < Date.now() + 86_400_000;

const MOST = 1 << 20;   // bytes of metadata read; a picture among it may be larger
/** What the movie says by names of its maker's choice: a list of the names, and a box of each value with the number of its name. */
async function metadata(file: Blob, movie: { from: number; to: number }): Promise<Map<string, string>> {
  const found = new Map<string, string>(), at = await box(file, movie.from, movie.to, 'meta');
  if (!at) return found;
  // In an MP4 a version stands before the boxes, in a MOV nothing
  const inner = async (kind: string) => await box(file, at.from, at.to, kind) ?? await box(file, at.from + 4, at.to, kind);
  const [names, values] = [await inner('keys'), await inner('ilst')];
  if (!names) return found;
  const read = async ({ from, to }: { from: number; to: number }) => new DataView(await file.slice(from, Math.min(to, from + MOST)).arrayBuffer());
  const text = (v: DataView, from: number, to: number) => new TextDecoder().decode(new Uint8Array(v.buffer, from, Math.max(0, Math.min(to, v.byteLength) - from)));
  const list = await read(names), keys: string[] = [];
  for (let p = 8; p + 8 <= list.byteLength && list.getUint32(p) >= 8; p += list.getUint32(p)) keys.push(text(list, p + 8, p + list.getUint32(p)));
  keys.forEach(k => found.set(k, ''));
  const data = values && await read(values);
  // A box: its size, the number of the name; in it 'data' with its size, kind, language, and the value
  if (data) for (let p = 0; p + 24 <= data.byteLength && data.getUint32(p) >= 24; p += data.getUint32(p)) {
    const key = keys[data.getUint32(p + 4) - 1];
    if (key) found.set(key, text(data, p + 24, p + data.getUint32(p)));
  }
  return found;
}

/** The first box of a kind between two places of the file, without its head. The boxes before it are stepped over, not read. */
async function box(file: Blob, from: number, to: number, kind: string): Promise<{ from: number; to: number } | null> {
  for (let at = from; at + 8 <= to;) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const name = String.fromCharCode(...[4, 5, 6, 7].map(i => head.getUint8(i)));
    const short = head.getUint32(0), long = short === 1 && head.byteLength === 16;
    const size = short === 0 ? to - at : long ? Number(head.getBigUint64(8)) : short;
    if (size < 8) return null;
    if (name === kind) return { from: at + (long ? 16 : 8), to: Math.min(to, at + size) };
    at += size;
  }
  return null;
}
