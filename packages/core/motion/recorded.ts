/** When a video was recorded, as the camera wrote it into the file (MP4 and MOV: the movie header, in UTC). */
const FROM_1904 = 2_082_844_800;   // seconds from 1904, where the clock of these files starts, to 1970

export async function recordedAt(file: Blob): Promise<string | null> {
  const movie = await box(file, 0, file.size, 'moov');
  const header = movie && await box(file, movie.from, movie.to, 'mvhd');
  if (!header || header.to - header.from < 12) return null;
  const view = new DataView(await file.slice(header.from, header.from + 12).arrayBuffer());
  const seconds = (view.getUint8(0) === 1 ? Number(view.getBigUint64(4)) : view.getUint32(4)) - FROM_1904;
  // A file made anew by a program often says nothing (0) or the start of its clock
  return seconds > 946_684_800 && seconds * 1000 < Date.now() + 86_400_000 ? new Date(seconds * 1000).toISOString() : null;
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
