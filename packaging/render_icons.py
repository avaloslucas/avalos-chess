#!/usr/bin/env python3
"""Renderiza packaging/icons/avalos-chess.svg a PNG (256x256) y RGBA crudo (64x64).

Usa librsvg-2.so.2 + libcairo.so.2 del sistema vía ctypes (sin paquetes Python externos).
"""

import ctypes
import os
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SVG_PATH = ROOT / "packaging" / "icons" / "avalos-chess.svg"
PNG_OUT = ROOT / "packaging" / "icons" / "avalos-chess.png"
RGBA_OUT = ROOT / "assets" / "icon_64x64.rgba"
TAURI_ICONS_DIR = ROOT / "src-tauri" / "icons"

CAIRO_FORMAT_ARGB32 = 0


class RsvgRectangle(ctypes.Structure):
    _fields_ = [
        ("x", ctypes.c_double),
        ("y", ctypes.c_double),
        ("width", ctypes.c_double),
        ("height", ctypes.c_double),
    ]


def load_libs():
    cairo = ctypes.CDLL("libcairo.so.2")
    rsvg = ctypes.CDLL("librsvg-2.so.2")
    gobject = ctypes.CDLL("libgobject-2.0.so.0")

    cairo.cairo_image_surface_create.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int]
    cairo.cairo_image_surface_create.restype = ctypes.c_void_p
    cairo.cairo_create.argtypes = [ctypes.c_void_p]
    cairo.cairo_create.restype = ctypes.c_void_p
    cairo.cairo_surface_flush.argtypes = [ctypes.c_void_p]
    cairo.cairo_image_surface_get_data.argtypes = [ctypes.c_void_p]
    cairo.cairo_image_surface_get_data.restype = ctypes.c_void_p
    cairo.cairo_image_surface_get_stride.argtypes = [ctypes.c_void_p]
    cairo.cairo_image_surface_get_stride.restype = ctypes.c_int
    cairo.cairo_destroy.argtypes = [ctypes.c_void_p]
    cairo.cairo_surface_destroy.argtypes = [ctypes.c_void_p]

    rsvg.rsvg_handle_new_from_file.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_void_p)]
    rsvg.rsvg_handle_new_from_file.restype = ctypes.c_void_p
    rsvg.rsvg_handle_render_document.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.POINTER(RsvgRectangle),
        ctypes.POINTER(ctypes.c_void_p),
    ]
    rsvg.rsvg_handle_render_document.restype = ctypes.c_int

    gobject.g_object_unref.argtypes = [ctypes.c_void_p]

    return cairo, rsvg, gobject


def render_svg_to_rgba(svg_path: Path, size: int) -> bytes:
    cairo, rsvg, gobject = load_libs()
    err = ctypes.c_void_p(0)
    handle = rsvg.rsvg_handle_new_from_file(os.fsencode(svg_path), ctypes.byref(err))
    if not handle:
        raise RuntimeError(f"No se pudo cargar el SVG: {svg_path}")

    surface = cairo.cairo_image_surface_create(CAIRO_FORMAT_ARGB32, size, size)
    cr = cairo.cairo_create(surface)
    viewport = RsvgRectangle(0.0, 0.0, float(size), float(size))
    ok = rsvg.rsvg_handle_render_document(handle, cr, ctypes.byref(viewport), ctypes.byref(err))
    if not ok:
        cairo.cairo_destroy(cr)
        cairo.cairo_surface_destroy(surface)
        gobject.g_object_unref(handle)
        raise RuntimeError(f"Falló rsvg_handle_render_document para {svg_path}")

    cairo.cairo_surface_flush(surface)
    stride = cairo.cairo_image_surface_get_stride(surface)
    data_ptr = cairo.cairo_image_surface_get_data(surface)
    raw_bgra = ctypes.string_at(data_ptr, stride * size)

    cairo.cairo_destroy(cr)
    cairo.cairo_surface_destroy(surface)
    gobject.g_object_unref(handle)

    # Cairo ARGB32 en little-endian es BGRA premultiplicado -> convertir a RGBA sin premultiplicar
    out = bytearray(size * size * 4)
    dst = 0
    for y in range(size):
        row_off = y * stride
        for x in range(size):
            i = row_off + x * 4
            b = raw_bgra[i]
            g = raw_bgra[i + 1]
            r = raw_bgra[i + 2]
            a = raw_bgra[i + 3]
            if a == 0:
                out[dst] = 0
                out[dst + 1] = 0
                out[dst + 2] = 0
                out[dst + 3] = 0
            elif a == 255:
                out[dst] = r
                out[dst + 1] = g
                out[dst + 2] = b
                out[dst + 3] = 255
            else:
                out[dst] = min(255, (r * 255 + a // 2) // a)
                out[dst + 1] = min(255, (g * 255 + a // 2) // a)
                out[dst + 2] = min(255, (b * 255 + a // 2) // a)
                out[dst + 3] = a
            dst += 4
    return bytes(out)


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def write_png(path: Path, width: int, height: int, rgba: bytes) -> None:
    raw = bytearray()
    row_len = width * 4
    for y in range(height):
        raw.append(0)  # Filter type 0 (None)
        start = y * row_len
        raw.extend(rgba[start : start + row_len])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png_data = (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", zlib.compress(bytes(raw), level=9))
        + png_chunk(b"IEND", b"")
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png_data)


def main() -> int:
    if not SVG_PATH.is_file():
        print(f"ERROR: No existe {SVG_PATH}", file=sys.stderr)
        return 1

    rgba_256 = render_svg_to_rgba(SVG_PATH, 256)
    write_png(PNG_OUT, 256, 256, rgba_256)
    write_png(TAURI_ICONS_DIR / "icon.png", 256, 256, rgba_256)
    write_png(TAURI_ICONS_DIR / "128x128@2x.png", 256, 256, rgba_256)

    rgba_128 = render_svg_to_rgba(SVG_PATH, 128)
    write_png(TAURI_ICONS_DIR / "128x128.png", 128, 128, rgba_128)

    rgba_32 = render_svg_to_rgba(SVG_PATH, 32)
    write_png(TAURI_ICONS_DIR / "32x32.png", 32, 32, rgba_32)

    rgba_64 = render_svg_to_rgba(SVG_PATH, 64)
    RGBA_OUT.parent.mkdir(parents=True, exist_ok=True)
    RGBA_OUT.write_bytes(rgba_64)

    print(f"Generado {PNG_OUT} ({PNG_OUT.stat().st_size} bytes)")
    print(f"Generados iconos Tauri en {TAURI_ICONS_DIR}")
    print(f"Generado {RGBA_OUT} ({RGBA_OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
