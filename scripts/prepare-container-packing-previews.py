"""Render first-page web previews without modifying the packing PDFs.

Run manually with Python, PyMuPDF and Pillow; no runtime PDF renderer is needed.
"""

import io
import json
from pathlib import Path

import fitz
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "src/content/container-packing-documents.json"
PUBLIC = ROOT / "public"
OUTPUT = PUBLIC / "documents/container-packing/previews"


def main():
    documents = json.loads(MANIFEST.read_text(encoding="utf-8"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    for document in documents:
        source = PUBLIC / document["href"].lstrip("/")
        with fitz.open(source) as pdf:
            page = pdf[0]
            scale = 1000 / max(page.rect.width, page.rect.height)
            pixels = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
            image = Image.open(io.BytesIO(pixels.tobytes("png"))).convert("RGB")
            destination = OUTPUT / (source.stem + ".webp")
            image.save(destination, "WEBP", quality=85, method=6)
            document["previewSrc"] = "/" + destination.relative_to(PUBLIC).as_posix()
            document["previewWidth"], document["previewHeight"] = image.size
            total_bytes += destination.stat().st_size
            print(f"{source.name}: {image.width} x {image.height}", flush=True)

    MANIFEST.write_text(json.dumps(documents, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Prepared {len(documents)} first-page previews: {total_bytes / 1_000_000:.2f} MB total.")


if __name__ == "__main__":
    main()
