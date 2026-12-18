import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getHeroVideoAsset } from "@/server/homepage/hero-video-asset";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function serve(request: NextRequest, body: boolean) {
  try {
    const asset = await getHeroVideoAsset();
    if (!asset) return new NextResponse(null, { status: 404 });
    const etag = `"hero-${asset.size}-${asset.modifiedAt.getTime()}"`;
    const headers = new Headers({
      "Content-Type": "video/mp4", "Accept-Ranges": "bytes",
      "Content-Length": String(asset.size), "Last-Modified": asset.modifiedAt.toUTCString(),
      "ETag": etag, "Cache-Control": "public, max-age=3600, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    });
    if (request.headers.get("if-none-match")?.split(",").some(value => value.trim() === etag || value.trim() === "*")) {
      headers.delete("Content-Length");
      return new NextResponse(null, { status: 304, headers });
    }
    let start = 0;
    let end = asset.size - 1;
    let status = 200;
    const range = request.headers.get("range");
    const ifRange = request.headers.get("if-range");
    if (body && range && (!ifRange || ifRange === etag || ifRange === headers.get("last-modified"))) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match && (match[1] || match[2])) {
        start = match[1] ? Number(match[1]) : Math.max(0, asset.size - Number(match[2]));
        end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
      }
      if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= asset.size) {
        headers.set("Content-Range", `bytes */${asset.size}`);
        headers.set("Content-Length", "0");
        return new NextResponse(null, { status: 416, headers });
      }
      status = 206;
      headers.set("Content-Range", `bytes ${start}-${end}/${asset.size}`);
      headers.set("Content-Length", String(end - start + 1));
    }
    if (!body) return new NextResponse(null, { status, headers });
    const stream = createReadStream(asset.filename, { start, end });
    const abort = () => { stream.destroy(); };
    request.signal.addEventListener("abort", abort, { once: true });
    stream.once("close", () => request.signal.removeEventListener("abort", abort));
    if (request.signal.aborted) stream.destroy();
    return new NextResponse(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers });
  } catch (error) {
    console.error("Homepage film could not be served", error);
    return new NextResponse(null, { status: 503 });
  }
}

export const GET = (request: NextRequest) => serve(request, true);
export const HEAD = (request: NextRequest) => serve(request, false);
