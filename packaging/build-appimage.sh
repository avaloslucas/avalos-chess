#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Leer versión directamente desde [package] en src-tauri/Cargo.toml (única fuente de verdad)
APP_VERSION="$(python3 -c '
import re, pathlib
text = pathlib.Path("src-tauri/Cargo.toml").read_text(encoding="utf-8")
m = re.search(r"(?ms)^\[package\].*?^version\s*=\s*\"([^\"]+)\"", text)
if not m:
    raise SystemExit("No se encontró version en [package] de src-tauri/Cargo.toml")
print(m.group(1))
')"

ARCH="x86_64"
BUILD_DIR="$ROOT_DIR/build"
APPDIR="$BUILD_DIR/AppDir"
DIST_DIR="$ROOT_DIR/dist"
TOOLS_DIR="$ROOT_DIR/packaging/tools"
OUTPUT_APPIMAGE="$DIST_DIR/Avalos_Chess-${APP_VERSION}-${ARCH}.AppImage"

REQUIRED_ENGINES=(
  "engines/stockfish-linux-x86-64-universal-19"
  "engines/Obsidian"
  "engines/PlentyChess-8.0.0-linux-avx2"
  "engines/reckless-linux-avx2"
)

echo "==> Avalos Chess v${APP_VERSION} (Rust + Tauri v2 + TypeScript/HTML) — Generador de AppImage (${ARCH})"

# 1. Validar recursos requeridos
if [[ ! -f "config/engines.toml" ]]; then
  echo "ERROR: Falta config/engines.toml" >&2
  exit 1
fi

for eng in "${REQUIRED_ENGINES[@]}"; do
  if [[ ! -f "$eng" ]]; then
    echo "ERROR: Falta el motor requerido: $eng" >&2
    exit 1
  fi
done

if [[ ! -d "node_modules" ]]; then
  echo "ERROR: Falta node_modules/. Ejecutá 'npm install' primero." >&2
  exit 1
fi

# 2. Asegurar íconos actualizados desde SVG (AppImage + src-tauri/icons)
if [[ ! -f "packaging/icons/avalos-chess.png" || ! -f "src-tauri/icons/icon.png" || "packaging/icons/avalos-chess.svg" -nt "packaging/icons/avalos-chess.png" ]]; then
  echo "==> Generando íconos desde packaging/icons/avalos-chess.svg..."
  python3 packaging/render_icons.py
fi

# 3. Compilar frontend TypeScript + HTML/CSS (Vite -> dist-web/)
echo "==> Compilando frontend TypeScript + HTML/CSS (Vite)..."
npm run build

# 4. Compilar binario release de Tauri v2 (con dist-web embebido vía custom-protocol)
echo "==> Compilando binario Tauri v2 --release (v${APP_VERSION})..."
cargo build --release --manifest-path src-tauri/Cargo.toml --features custom-protocol

# 5. Ensamblar AppDir
echo "==> Ensamblando AppDir en $APPDIR..."
rm -rf "$APPDIR"
mkdir -p \
  "$APPDIR/usr/bin" \
  "$APPDIR/usr/lib" \
  "$APPDIR/usr/share/applications" \
  "$APPDIR/usr/share/icons/hicolor/256x256/apps" \
  "$APPDIR/usr/share/icons/hicolor/scalable/apps" \
  "$APPDIR/usr/share/avalos-chess/config" \
  "$APPDIR/usr/share/avalos-chess/engines"

cp "src-tauri/target/release/avalos-chess" "$APPDIR/usr/bin/avalos-chess"
chmod 755 "$APPDIR/usr/bin/avalos-chess"
if command -v strip >/dev/null 2>&1; then
  strip --strip-unneeded "$APPDIR/usr/bin/avalos-chess" || true
fi

# Copiar motores UCI y configuración
cp "config/engines.toml" "$APPDIR/usr/share/avalos-chess/config/engines.toml"
for eng in "${REQUIRED_ENGINES[@]}"; do
  base="$(basename "$eng")"
  cp "$eng" "$APPDIR/usr/share/avalos-chess/engines/$base"
  chmod 755 "$APPDIR/usr/share/avalos-chess/engines/$base"
done

# Empaquetar libnuma.so.1 requerida por PlentyChess 8.0
LIBNUMA_SRC="$(ldd engines/PlentyChess-8.0.0-linux-avx2 2>/dev/null | awk '/libnuma\.so\.1/ {print $3; exit}')"
if [[ -z "$LIBNUMA_SRC" ]]; then
  for candidate in /lib64/libnuma.so.1 /usr/lib64/libnuma.so.1 /usr/lib/x86_64-linux-gnu/libnuma.so.1; do
    if [[ -e "$candidate" ]]; then
      LIBNUMA_SRC="$candidate"
      break
    fi
  done
fi
if [[ -n "$LIBNUMA_SRC" && -e "$LIBNUMA_SRC" ]]; then
  cp -L "$LIBNUMA_SRC" "$APPDIR/usr/lib/libnuma.so.1"
  chmod 755 "$APPDIR/usr/lib/libnuma.so.1"
  echo "  + Empaquetada librería auxiliar: libnuma.so.1 (desde $LIBNUMA_SRC)"
else
  echo "ADVERTENCIA: No se encontró libnuma.so.1; PlentyChess dependerá de la librería del sistema." >&2
fi

# Copiar AppRun, .desktop (con X-AppImage-Version) e íconos
cp "packaging/AppRun" "$APPDIR/AppRun"
chmod 755 "$APPDIR/AppRun"

{
  cat "packaging/avalos-chess.desktop"
  printf '\nX-AppImage-Version=%s\n' "$APP_VERSION"
} > "$APPDIR/avalos-chess.desktop"
cp "$APPDIR/avalos-chess.desktop" "$APPDIR/usr/share/applications/avalos-chess.desktop"

cp "packaging/icons/avalos-chess.png" "$APPDIR/avalos-chess.png"
ln -sf "avalos-chess.png" "$APPDIR/.DirIcon"
cp "packaging/icons/avalos-chess.png" "$APPDIR/usr/share/icons/hicolor/256x256/apps/avalos-chess.png"
cp "packaging/icons/avalos-chess.svg" "$APPDIR/usr/share/icons/hicolor/scalable/apps/avalos-chess.svg"

# 6. Ubicar o descargar appimagetool y type2-runtime (con soporte FUSE3 estático)
mkdir -p "$TOOLS_DIR"
APPIMAGETOOL_BIN=""
if command -v appimagetool >/dev/null 2>&1; then
  APPIMAGETOOL_BIN="$(command -v appimagetool)"
else
  CACHED_TOOL="$TOOLS_DIR/appimagetool-${ARCH}.AppImage"
  if [[ ! -x "$CACHED_TOOL" ]]; then
    URL="https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${ARCH}.AppImage"
    echo "==> Descargando appimagetool oficial desde $URL..."
    curl -fsSL -o "$CACHED_TOOL" "$URL"
    chmod +x "$CACHED_TOOL"
  fi
  APPIMAGETOOL_BIN="$CACHED_TOOL"
fi

RUNTIME_FILE="$TOOLS_DIR/runtime-${ARCH}"
if [[ ! -s "$RUNTIME_FILE" ]]; then
  RUNTIME_URL="https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-${ARCH}"
  echo "==> Descargando type2-runtime oficial desde $RUNTIME_URL..."
  curl -fsSL -o "$RUNTIME_FILE" "$RUNTIME_URL"
fi

# 7. Empaquetar el AppImage final
mkdir -p "$DIST_DIR"
rm -f "$OUTPUT_APPIMAGE"

echo "==> Empaquetando $OUTPUT_APPIMAGE..."
ARCH="$ARCH" APPIMAGE_EXTRACT_AND_RUN=1 "$APPIMAGETOOL_BIN" --no-appstream --runtime-file "$RUNTIME_FILE" "$APPDIR" "$OUTPUT_APPIMAGE"
chmod +x "$OUTPUT_APPIMAGE"

SIZE_HUMAN="$(du -h "$OUTPUT_APPIMAGE" | awk '{print $1}')"
SHA256="$(sha256sum "$OUTPUT_APPIMAGE" | awk '{print $1}')"

echo ""
echo "================================================================"
echo " AppImage (Tauri v2) generado correctamente:"
echo "   Archivo : $OUTPUT_APPIMAGE"
echo "   Versión : v${APP_VERSION}"
echo "   Tamaño  : ${SIZE_HUMAN}"
echo "   SHA-256 : ${SHA256}"
echo "================================================================"
echo "Ejecución:"
echo "  \"$OUTPUT_APPIMAGE\""
echo "  \"$OUTPUT_APPIMAGE\" --version"
echo "  \"$OUTPUT_APPIMAGE\" --data-dir /ruta/personalizada"
