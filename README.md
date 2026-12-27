<div align="center">
  <img src="assets/banner.svg" alt="Avalos Chess" width="100%" />

  <br/><br/>

  [![Español](https://img.shields.io/badge/🇪🇸_Español-Activo-d97706?style=for-the-badge)](README.md)
  [![English](https://img.shields.io/badge/🇬🇧_English-Read_in_English-1e293b?style=for-the-badge)](README.en.md)
  [![Jugar online](https://img.shields.io/badge/🌐_Jugar_online-0284c7?style=for-the-badge)](https://avaloslucas.github.io/avalos-chess/)
  [![Descargar Linux](https://img.shields.io/badge/📦_Descargar_Linux-16a34a?style=for-the-badge)](https://github.com/avaloslucas/avalos-chess/releases/latest)

  <br/>
  <a href="https://github.com/avaloslucas/avalos-chess/releases/latest"><img src="https://img.shields.io/github/v/release/avaloslucas/avalos-chess?style=flat-square&color=d97706&label=release" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Web_&_Linux-.AppImage-0284c7?style=flat-square" alt="Web & Linux" />
  <img src="https://img.shields.io/badge/Motores-UCI_Multi--Engine-334155?style=flat-square" alt="UCI Multi-Engine" />
</div>

---

# Avalos Chess

Aplicación de ajedrez creada por el **Dr. Lucas Serafín Ávalos** para **jugar, estudiar aperturas y analizar tus partidas** con motores de élite — disponible tanto en **versión web sin instalación** como en **app de escritorio para Linux (`.AppImage`)**.

## ¿Qué ofrece?

- **Tablero moderno y personalizable:** 6 temas visuales, 7 sets de piezas SVG, audio nativo y detector automático de aperturas.
- **Análisis profundo:** barra de evaluación, estimación de ELO, revisión de partidas y soporte completo para FEN / SAN / UCI / PGN.
- **Comparación Multi-Motor (Linux):** ejecutá y compará motores UCI de primer nivel (Stockfish, Obsidian, PlentyChess, Reckless) configurables en `config/engines.toml`.
- **Tu historial siempre local:** base de datos SQLite en tu computadora (o modo portable opcional), sin cuentas ni servidores externos.

## Cómo empezar

- **🌐 En el navegador (sin instalar nada):** abrí **[avaloslucas.github.io/avalos-chess](https://avaloslucas.github.io/avalos-chess/)** y jugá al instante.
- **🐧 En escritorio Linux (`.AppImage`):**
  1. Descargá el último `.AppImage` desde **[Releases](https://github.com/avaloslucas/avalos-chess/releases/latest)**.
  2. Dale permisos de ejecución y abrilo:
     ```bash
     chmod +x avalos_chess.appimage
     ./avalos_chess.appimage
     ```
  3. Opcionalmente integralo al menú del sistema usando **[appimage-setup](https://github.com/avaloslucas/appimage-setup)**.

<details>
<summary><b>🛠️ Compilación desde el código fuente (desarrolladores)</b></summary>

```bash
# Instalar dependencias
npm install

# Ejecutar en modo desarrollo (Vite + Tauri v2)
npm run tauri dev

# Verificar tipos y compilar frontend
npm run build

# Ejecutar pruebas Rust
cargo test --manifest-path src-tauri/Cargo.toml

# Empaquetar .AppImage (colocar los binarios UCI configurados en ./engines/)
npm run appimage
```

> **Nota sobre motores UCI:** Por tamaño y licencias de terceros, los binarios de los motores UCI (`engines/`) no se incluyen en el código fuente Git; vienen empaquetados en el `.AppImage` de Releases o pueden agregarse manualmente según `config/engines.toml`.

</details>

## ❤️ Apoyar el proyecto

Si este proyecto te resultó útil y querés colaborar con su desarrollo continuo, podés hacer una contribución voluntaria:

[![Contribuir con PayPal](https://img.shields.io/badge/Contribuir_con_PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/lavalos84)

## Licencia

© 2026 Dr. Lucas Serafín Ávalos. **Todos los derechos reservados.** Ver el archivo [LICENSE](LICENSE) para más detalles.
