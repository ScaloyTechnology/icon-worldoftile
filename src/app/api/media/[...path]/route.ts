import { NextRequest, NextResponse } from "next/server";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

import { findUploadedMediaFile, uploadedMediaContentType } from "@/server/media-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = Readonly<{ params: Promise<{ path: string[] }> }>;

async function serve(request: NextRequest, context: Context, includeBody: boolean) {
  const { path } = await context.params;
  const relative = path.join("/");
  const storageKey = `media/uploads/${relative}`;

  try {
    const media = await findUploadedMediaFile(storageKey);
    if (!media) return NextResponse.json({ error: "This media file is no longer available." }, { status: 404 });
    const headers = new Headers({
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Length": String(media.size),
      "Content-Type": uploadedMediaContentType(storageKey),
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
      "Last-Modified": media.modifiedAt.toUTCString(),
      "ETag": `W/"${media.size}-${media.modifiedAt.getTime()}"`,
    });
    if (request.headers.get("if-none-match") === headers.get("etag")) {
      headers.delete("Content-Length");
      return new NextResponse(null, { status: 304, headers });
    }
    let start = 0;
    let end = media.size - 1;
    let status = 200;
    const range = request.headers.get("range");
    const ifRange = request.headers.get("if-range");
    if (includeBody && range && (!ifRange || ifRange === headers.get("last-modified"))) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match && (match[1] || match[2])) {
        start = match[1] ? Number(match[1]) : Math.max(0, media.size - Number(match[2]));
        end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
      }
      if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= media.size) {
        headers.set("Content-Range", `bytes */${media.size}`);
        headers.set("Content-Length", "0");
        return new NextResponse(null, { status: 416, headers });
      }
      status = 206;
      headers.set("Content-Range", `bytes ${start}-${end}/${media.size}`);
      headers.set("Content-Length", String(end - start + 1));
    }
    if (!includeBody || !media.size) return new NextResponse(null, { status, headers });
    // Stream original bytes from the same persistent/legacy roots. HEAD and
    // conditional requests no longer read entire files into process memory.
    const stream = createReadStream(media.path, { start, end });
    const abort = () => stream.destroy();
    request.signal.addEventListener("abort", abort, { once: true });
    stream.once("close", () => request.signal.removeEventListener("abort", abort));
    if (request.signal.aborted) stream.destroy();
    return new NextResponse(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers });
  } catch (cause) {
    console.error("Uploaded media could not be served", cause);
    return NextResponse.json({ error: "This media file could not be loaded." }, { status: 500 });
  }
}

export async function GET(request: NextRequest, context: Context) {
  return serve(request, context, true);
}

export async function HEAD(request: NextRequest, context: Context) {
  return serve(request, context, false);
}
