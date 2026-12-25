# Avalos Chess

Aplicación de ajedrez creada por el **Dr. Lucas Serafín Ávalos**, disponible en dos formatos:
- **Versión de escritorio para Linux (`.AppImage`)**: construida con **Rust + Tauri v2** y frontend modular en **TypeScript + Vite**, con base de datos **SQLite** embebida, comunicación IPC nativa y soporte para múltiples motores UCI (Stockfish, Obsidian, PlentyChess, Reckless).
- **Versión web autocontenida (HTML único)**: jugable directamente desde el navegador sin instalación.

🌐 **Probar versión web online:** [https://avaloslucas.github.io/avalos-chess/](https://avaloslucas.github.io/avalos-chess/)
📦 **Descargar `.AppImage` para Linux:** [Último Release](https://github.com/avaloslucas/avalos-chess/releases/latest)

## Características principales

- Tablero interactivo con 6 temas visuales, 7 sets de piezas SVG, audio WebAudio y detector de aperturas.
- Motor de reglas completo (FEN / SAN / UCI / PGN), barra de evaluación, estimación de ELO y revisión de partidas.
- Soporte para múltiples motores UCI nativos configurables en `config/engines.toml` y comparación Multi-Motor.
- Persistencia local en SQLite (`~/.local/share/avalos-chess/games/avalos.db`) y modo portable opcional.
- Versión web liviana en un solo archivo (`docs/index.html`) lista para uso offline u online.

## Instalación rápida (Linux `.AppImage`)

1. Descargá el archivo `.AppImage` desde la sección [Releases](https://github.com/avaloslucas/avalos-chess/releases).
2. Dale permisos de ejecución y abrilo:
   ```bash
   chmod +x avalos_chess.appimage
   ./avalos_chess.appimage
   ```
   *(Podés integrarlo al menú de tu sistema Linux usando [appimage-setup](https://github.com/avaloslucas/appimage-setup)).*

## Compilación desde el código fuente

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

> **Nota sobre motores UCI:** Por tamaño y licencias de terceros, los binarios de los motores UCI (`engines/`) no se incluyen en el código fuente del repositorio Git; se distribuyen empaquetados en el `.AppImage` de Releases o pueden colocarse manualmente según `config/engines.toml`.

## Apoyar el proyecto

Si este proyecto te resultó útil y querés colaborar con su desarrollo continuo, podés hacer una contribución voluntaria:

[![Contribuir con PayPal](https://img.shields.io/badge/Contribuir-PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/lavalos84)

## Licencia

© 2026 Dr. Lucas Serafín Ávalos. **Todos los derechos reservados.** Ver el archivo [LICENSE](LICENSE) para más detalles.
