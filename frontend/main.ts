import './styles/main.css';
import { isTauriRuntime } from './api/tauriBackend';
import { initPieceSets } from './pieces/sets';
import { initChessEngine } from './chess/engine';
import { initAppController } from './app/controller';

window.AVALOS_STANDALONE_HTML = false;
window.AVALOS_VERSION = typeof __AVALOS_VERSION__ !== 'undefined' ? __AVALOS_VERSION__ : '2.7.0';
window.__AVALOS_NATIVE_FULLSCREEN__ = isTauriRuntime();

initPieceSets();
initChessEngine();
initAppController();
