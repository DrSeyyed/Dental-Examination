import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { safeAudioPath, type Recording } from './audio';
import { fail } from './security';
import { byteRange } from '../utils/http-range';

/** Called only after the route has checked recording ownership/read permission. */
export async function audioResponse(recording: Recording, request: Request) {
  if (recording.deleted_at) fail(410, 'DELETED', 'The file has been deleted.');
  const path = safeAudioPath(recording.file_path);
  const info = await stat(path);
  const etag = `"${recording.id}-${info.size}"`;
  const headers = new Headers({
    'Content-Type': recording.mime_type,
    'Content-Disposition': 'inline; filename="recording.ogg"',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    ETag: etag,
  });
  const ifRange = request.headers.get('if-range');
  const range =
    request.method === 'HEAD' || (ifRange && ifRange !== etag)
      ? null
      : byteRange(request.headers.get('range'), info.size);
  if (range === 'invalid') {
    headers.set('Content-Range', `bytes */${info.size}`);
    headers.set('Content-Length', '0');
    return new Response(null, { status: 416, headers });
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? info.size - 1;
  headers.set('Content-Length', String(Math.max(0, end - start + 1)));
  if (range) headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`);
  const body =
    request.method === 'HEAD' || !info.size
      ? null
      : (Readable.toWeb(
          createReadStream(path, { start, end }),
        ) as ReadableStream<Uint8Array>);
  return new Response(body, { status: range ? 206 : 200, headers });
}
