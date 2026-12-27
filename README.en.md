<div align="center">
  <img src="assets/banner.svg" alt="Avalos Chess" width="100%" />

  <br/><br/>

  [![Español](https://img.shields.io/badge/🇪🇸_Español-Leer_en_Español-1e293b?style=for-the-badge)](README.md)
  [![English](https://img.shields.io/badge/🇬🇧_English-Active-d97706?style=for-the-badge)](README.en.md)
  [![Play Online](https://img.shields.io/badge/🌐_Play_Online-0284c7?style=for-the-badge)](https://avaloslucas.github.io/avalos-chess/)
  [![Download Linux](https://img.shields.io/badge/📦_Download_Linux-16a34a?style=for-the-badge)](https://github.com/avaloslucas/avalos-chess/releases/latest)

  <br/>
  <a href="https://github.com/avaloslucas/avalos-chess/releases/latest"><img src="https://img.shields.io/github/v/release/avaloslucas/avalos-chess?style=flat-square&color=d97706&label=release" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Web_&_Linux-.AppImage-0284c7?style=flat-square" alt="Web & Linux" />
  <img src="https://img.shields.io/badge/Engines-Multi--UCI-334155?style=flat-square" alt="Multi-UCI" />
</div>

---

# Avalos Chess

A chess application created by **Dr. Lucas Serafín Ávalos** to **play, study openings, and analyze your games** with elite engines — available both as a **zero-install web version** and as a **Linux desktop app (`.AppImage`)**.

## Key Features

- **Clean, customizable board:** 6 board themes, 7 SVG piece sets, built-in WebAudio sound, and automatic opening detection.
- **Deep game analysis:** live evaluation bar, ELO estimation, game review, and full FEN / SAN / UCI / PGN support.
- **Multi-Engine comparison (Linux):** run and compare top native UCI engines (Stockfish, Obsidian, PlentyChess, Reckless) configured via `config/engines.toml`.
- **100% local game archive:** embedded SQLite database on your machine (plus optional portable mode) — no accounts or tracking.

## Quick Start

- **🌐 In your browser (no install):** open **[avaloslucas.github.io/avalos-chess](https://avaloslucas.github.io/avalos-chess/)** and start playing right away.
- **🐧 On Linux desktop (`.AppImage`):**
  1. Download the latest `.AppImage` from **[Releases](https://github.com/avaloslucas/avalos-chess/releases/latest)**.
  2. Make it executable and launch it:
     ```bash
     chmod +x avalos_chess.appimage
     ./avalos_chess.appimage
     ```
  3. Optionally add it to your desktop menu with **[appimage-setup](https://github.com/avaloslucas/appimage-setup/blob/main/README.en.md)**.

<details>
<summary><b>🛠️ Build from source (developers)</b></summary>

```bash
# Install dependencies
npm install

# Run in dev mode (Vite + Tauri v2)
npm run tauri dev

# Type-check and build frontend
npm run build

# Run Rust tests
cargo test --manifest-path src-tauri/Cargo.toml

# Package .AppImage (place configured UCI binaries in ./engines/)
npm run appimage
```

> **Note on UCI engines:** Due to size and third-party licenses, UCI engine binaries (`engines/`) are not committed to Git; they are bundled in the Release `.AppImage` or can be placed locally according to `config/engines.toml`.

</details>

## ❤️ Support the Project

If you enjoy Avalos Chess and would like to support ongoing development, you can make a voluntary contribution:

[![Support via PayPal](https://img.shields.io/badge/Support_via_PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/lavalos84)

## License

© 2026 Dr. Lucas Serafín Ávalos. **All rights reserved.** See [LICENSE](LICENSE) for details.
