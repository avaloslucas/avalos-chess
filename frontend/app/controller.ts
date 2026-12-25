// @ts-nocheck
import {
  cancelGameReview,
  createGame,
  deleteGame,
  engineCompare,
  enginePlay,
  engineReview,
  engineReviewStream,
  getGame,
  importBulkPgn,
  initNativeFullscreenWatcher,
  isTauriRuntime,
  listEngines,
  listGames,
  setNativeFullscreen,
  startAnalysisStream as startTauriAnalysisStream,
  startEvalBarStream,
} from '../api/tauriBackend';

export function initAppController(): void {
// Avalos Chess — Main Application Controller (v__AVALOS_VERSION__)
// Handles Dual Game/Analysis Contexts, 4 Native UCI Engines (Rust), 6 UI Themes, Custom Dropdowns, Immersive Fullscreen & SQLite DB
(function () {
  const APP_VERSION = window.AVALOS_VERSION || '__AVALOS_VERSION__';
  window.AVALOS_VERSION = APP_VERSION;
  const { idxToSq, sqToCoords, FILES, RANKS, START_FEN } = window.AvalosCoords;

  const VALID_UI_THEMES = ['auto', 'dark', 'light', 'neon', 'kids', 'classic'];
  const VALID_PIECE_THEMES = ['merida', 'cburnett', 'alpha', 'leipzig', 'staunton', 'kids', 'fritz'];
  const VALID_BOARD_THEMES = ['walnut', 'mahogany', 'emerald', 'fide', 'marble', 'parchment', 'slate', 'neon', 'kids', 'fritz'];
  const SPECIAL_PIECE_THEMES = new Set(['fritz', 'kids']);
  const SPECIAL_BOARD_THEMES = new Set(['fritz', 'neon', 'kids']);

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function safeHexColor(val, fallback = '#4d8b2a') {
    return (typeof val === 'string' && /^#[0-9a-f]{3,8}$/i.test(val.trim())) ? val.trim() : fallback;
  }

  function syncMetaThemeColor() {
    const meta = document.getElementById('metaThemeColor');
    if (!meta) return;
    const map = {
      dark: '#1d1b18',
      light: '#e2dfdc',
      neon: '#070a14',
      kids: '#ffffff',
      classic: '#ffffff'
    };
    let color = map[state.uiColorScheme];
    if (!color) {
      const isSysLight = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
      color = isSysLight ? '#e2dfdc' : '#1d1b18';
    }
    meta.setAttribute('content', color);

  }

  function triggerKidsConfetti() {
    if (state.uiColorScheme !== 'kids' || prefersReducedMotion()) return;
    const layer = document.getElementById('kidsConfettiLayer');
    if (!layer) return;
    layer.innerHTML = '';
    const palette = ['#facc15', '#3b82f6', '#22c55e', '#f97316', '#ec4899', '#a855f7'];
    for (let i = 0; i < 28; i++) {
      const piece = document.createElement('span');
      piece.className = 'kids-confetti-piece';
      piece.style.left = `${Math.round(Math.random() * 96 + 2)}%`;
      piece.style.background = palette[i % palette.length];
      piece.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
      piece.style.setProperty('--fall-dur', `${(1.5 + Math.random() * 0.9).toFixed(2)}s`);
      piece.style.setProperty('--drift-x', `${Math.round((Math.random() - 0.5) * 140)}px`);
      layer.appendChild(piece);
    }
    layer.classList.add('active');
    setTimeout(() => {
      layer.classList.remove('active');
      layer.innerHTML = '';
    }, 2400);
  }

  const UI_ICONS = {"play": "<svg class=\"ui-ico filled\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polygon points=\"6,4 20,12 6,20\"/></svg>", "analysis": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 17l6-6 4 4 8-8\"/><path d=\"M14 7h7v7\"/></svg>", "soundOn": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polygon points=\"11 5 6 9 2 9 2 15 6 15 11 19 11 5\"/><path d=\"M15.5 8.5a5 5 0 0 1 0 7\"/><path d=\"M19 5a9.5 9.5 0 0 1 0 14\"/></svg>", "soundOff": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polygon points=\"11 5 6 9 2 9 2 15 6 15 11 19 11 5\"/><line x1=\"22\" y1=\"9\" x2=\"16\" y2=\"15\"/><line x1=\"16\" y1=\"9\" x2=\"22\" y2=\"15\"/></svg>", "flag": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 21V4\"/><path d=\"M5 4h12l-2.5 4.5L17 13H5\"/></svg>", "close": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/></svg>", "bolt": "<svg class=\"ui-ico filled\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polygon points=\"13,2 4,14 11,14 10,22 20,10 13,10\"/></svg>", "copy": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"9\" y=\"9\" width=\"11\" height=\"11\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1\"/></svg>", "move": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20\"/></svg>", "trash": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polyline points=\"3 6 5 6 21 6\"/><path d=\"M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2\"/><path d=\"M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6\"/></svg>", "check": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polyline points=\"20 6 9 17 4 12\"/></svg>", "search": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><line x1=\"21\" y1=\"21\" x2=\"16.65\" y2=\"16.65\"/></svg>", "spinner": "<svg class=\"ui-ico ui-ico-spin\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M21 12a9 9 0 1 1-6.2-8.56\"/></svg>", "target": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1.5\" fill=\"currentColor\" stroke=\"none\"/></svg>", "user": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5\"/></svg>", "whiteKing": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 2v4M10 4h4\"/><path d=\"M5 18h14l1-9-4.5 3L12 7l-3.5 5L4 9l1 9z\"/><path d=\"M5 21h14\"/></svg>", "blackKing": "<svg class=\"ui-ico filled\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M11 2h2v4h-2zM9 4h6v2H9zM5 18h14l1.2-9-4.7 3.2L12 7l-3.5 5.2L3.8 9 5 18zm0 2h14v2H5v-2z\"/></svg>", "trophy": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 4h12v5a6 6 0 0 1-12 0V4z\"/><path d=\"M6 6H3v2a3 3 0 0 0 3 3M18 6h3v2a3 3 0 0 1-3 3\"/><path d=\"M12 15v4M8 21h8\"/></svg>", "handshake": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 12h8M8 15h8\"/></svg>", "clock": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><polyline points=\"12 7 12 12 15.5 14\"/></svg>", "swords": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M14.5 17.5L3 6V3h3l11.5 11.5\"/><path d=\"M13 19l6-6M16 16l4 4M19 21l2-2\"/><path d=\"M9.5 6.5L18 3h3v3l-8.5 8.5\"/><path d=\"M5 14l4 4M7 17l-3 3\"/></svg>", "stockfish": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 12c3.2-4.2 7.4-6 12-5.5L21 4l-1.5 5c1 1 1.5 2 1.5 3s-.5 2-1.5 3L21 20l-6-2.5c-4.6.5-8.8-1.3-12-5.5z\"/><circle cx=\"8.5\" cy=\"10.8\" r=\"1\" fill=\"currentColor\" stroke=\"none\"/></svg>", "obsidian": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polygon points=\"12 2 20 8.5 16.5 21 7.5 21 4 8.5\"/><polyline points=\"4 8.5 12 12 20 8.5\"/><line x1=\"12\" y1=\"12\" x2=\"12\" y2=\"21\"/></svg>", "plentychess": "<svg class=\"ui-ico filled\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><polygon points=\"13,2 4,14 11,14 10,22 20,10 13,10\"/></svg>", "reckless": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 2c2.5 3.2 6 5.5 6 10.5a6 6 0 0 1-12 0c0-2.4 1.1-4.5 2.5-6 .2 1.7 1.2 2.5 2 2.5-.5-2.5.5-5 1.5-7z\"/></svg>", "engine": "<svg class=\"ui-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"2\"/><path d=\"M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4\"/></svg>"};
  const THEME_ICONS = {
    auto: '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none"/></svg>',
    dark: '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    light: '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
    neon: '<svg class="ui-ico filled" viewBox="0 0 24 24" aria-hidden="true"><polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/></svg>',
    kids: '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15 8.5 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 9 8.5 12 2"/></svg>',
    classic: '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>'
  };
  function uiIcon(name) {
    return UI_ICONS[name] || UI_ICONS.engine || '';
  }
  function engineIconSvg(eng) {
    if (!eng) return uiIcon('engine');
    if (UI_ICONS[eng.avatar]) return UI_ICONS[eng.avatar];
    if (UI_ICONS[eng.id]) return UI_ICONS[eng.id];
    return uiIcon('engine');
  }

  const LEGACY_ENGINE_ALIAS = { ethereal: 'obsidian', weiss: 'plentychess', rodent: 'reckless' };

  // Native UCI engines loaded dynamically from config/engines.toml via /api/engines
  let ENGINE_LIST = [
    { id: 'stockfish', name: 'Stockfish 19', short: 'Stockfish 19', pill: 'Stockfish', color: '#10b981', avatar: 'stockfish', rank: '#1', eloMax: 3200, internalMax: 3640, available: true },
    { id: 'obsidian', name: 'Obsidian 16.0', short: 'Obsidian 16.0', pill: 'Obsidian', color: '#a855f7', avatar: 'obsidian', rank: '#2', eloMax: 3200, internalMax: 3600, available: true },
    { id: 'plentychess', name: 'PlentyChess 8.0', short: 'PlentyChess 8.0', pill: 'Plenty', color: '#3b82f6', avatar: 'plentychess', rank: '#3', eloMax: 3200, internalMax: 3580, available: true },
    { id: 'reckless', name: 'Reckless 0.9', short: 'Reckless 0.9', pill: 'Reckless', color: '#f59e0b', avatar: 'reckless', rank: '#4', eloMax: 3200, internalMax: 3550, available: true }
  ];

  const ENGINE_INFO = {};
  function rebuildEngineInfoMap() {
    for (const k of Object.keys(ENGINE_INFO)) delete ENGINE_INFO[k];
    for (const eng of ENGINE_LIST) {
      ENGINE_INFO[eng.id] = eng;
    }
  }
  rebuildEngineInfoMap();

  function defaultSecondaryEngineId() {
    return (ENGINE_LIST[1] && ENGINE_LIST[1].id) || (ENGINE_LIST[0] && ENGINE_LIST[0].id) || 'stockfish';
  }

  function normalizeEng(id) {
    const mapped = LEGACY_ENGINE_ALIAS[id] || id;
    if (mapped && ENGINE_INFO[mapped]) return mapped;
    return (ENGINE_LIST[0] && ENGINE_LIST[0].id) || 'stockfish';
  }

  // Converts the slider value into the strength value each engine understands
  function engineEloFor(engineId, sliderElo) {
    const eng = ENGINE_INFO[normalizeEng(engineId)] || ENGINE_LIST[0];
    const e = Math.max(800, Math.min(eng.eloMax, sliderElo || 2000));
    if (e >= eng.eloMax) return eng.internalMax;
    return e;
  }

  function renderDynamicEngineControls() {
    const cardsHost = document.getElementById('playEngineCards');
    if (cardsHost) {
      cardsHost.innerHTML = '';
      ENGINE_LIST.forEach((eng, idx) => {
        const card = document.createElement('div');
        const isSel = eng.id === state.playEngineId;
        card.className = 'engine-card' + (isSel ? ' selected' : '');
        card.dataset.engine = eng.id;
        card.setAttribute('role', 'radio');
        card.setAttribute('aria-checked', String(isSel));
        card.tabIndex = 0;
        card.title = `${eng.name}${eng.available === false ? ' (no encontrado)' : ' (UCI Nativo)'}`;
        if (eng.available === false) card.style.opacity = '0.55';
        card.innerHTML = `
          <div class="engine-card-title">
            <span class="engine-card-name">${engineIconSvg(eng)} ${escapeHtml(eng.short)}</span>
            <span style="color:${escapeHtml(eng.color)};">${escapeHtml(eng.rank || ('#' + (idx + 1)))}</span>
          </div>
        `;
        const selectCard = () => {
          const prevEng = ENGINE_INFO[state.playEngineId] || ENGINE_LIST[0];
          const wasAtMax = state.playElo >= prevEng.eloMax;
          cardsHost.querySelectorAll('.engine-card').forEach((c) => {
            const sel = c === card;
            c.classList.toggle('selected', sel);
            c.setAttribute('aria-checked', String(sel));
          });
          state.playEngineId = eng.id;
          syncEloSliderToEngine(wasAtMax);
          updatePlayerBarsUI();
          saveUserPreferences();
        };
        card.onclick = selectCard;
        card.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            selectCard();
          }
        };
        cardsHost.appendChild(card);
      });
    }

    const pillsHost = document.getElementById('analysisEnginePills');
    if (pillsHost) {
      pillsHost.innerHTML = '';
      ENGINE_LIST.forEach((eng) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary-btn btn-compact' + (eng.id === state.analysisEngineId ? ' active-engine-pill' : '');
        btn.dataset.engine = eng.id;
        btn.textContent = eng.pill || eng.short;
        btn.onclick = () => {
          state.analysisEngineId = eng.id;
          updateAnalysisEnginePillUI();
          saveUserPreferences();
          evaluateCurrentMoveInAnalysis();
          startAnalysisStream();
        };
        pillsHost.appendChild(btn);
      });
    }

    const cmpBtn = document.getElementById('btnCompareAll3');
    if (cmpBtn) {
      cmpBtn.innerHTML = `${uiIcon('bolt')} ${ENGINE_LIST.length}`;
      cmpBtn.title = `Comparar los ${ENGINE_LIST.length} motores`;
    }
    const aboutSummary = document.getElementById('aboutEnginesSummary');
    if (aboutSummary) {
      aboutSummary.textContent = ENGINE_LIST.map((e) => e.name).join(' • ') + ' (UCI Nativo + Rust)';
    }
  }

  async function loadEnginesFromBackend() {
    try {
      const engines = await listEngines();
      if (Array.isArray(engines) && engines.length > 0) {
        ENGINE_LIST = engines;
        rebuildEngineInfoMap();
        state.playEngineId = normalizeEng(state.playEngineId);
        state.analysisEngineId = normalizeEng(state.analysisEngineId);
        renderDynamicEngineControls();
        syncEloSliderToEngine(false);
        updateAnalysisEnginePillUI();
        updatePlayerBarsUI();
      }
    } catch (e) {}
  }

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Application State
  const state = {
    activeTab: 'play', // 'play' | 'analysis' | 'review'
    immersiveMode: false, // Optional Zen / Immersive Fullscreen Board Mode
    immersiveHideEval: false, // Optional hide Eval Bar inside Immersive Mode
    showPlayEvalBar: true, // Optional hide Eval Bar in Play mode to avoid tactical spoilers
    autoQueen: false, // Auto-promote to Queen unless Shift is held
    showCoords: true, // Show board file/rank coordinates
    playSetupExpanded: false, // Expand match settings while game is in progress
    premove: null, // { fromIdx, toIdx } queued while engine is thinking
    premoveSelectedSq: null,
    nativeFullscreen: false,
    manualWindowedImmersive: false,
    boardSizePx: 600,
    uiColorScheme: 'auto', // 'auto' | 'dark' | 'light' | 'neon' | 'kids' | 'classic'
    pieceTheme: 'merida',
    boardTheme: 'walnut',
    prevModernPieceTheme: 'merida',
    prevModernBoardTheme: 'walnut',
    flipped: false,

    // Active Play Session State
    playGame: new window.AvalosChess(),
    playHistoryFull: [],
    playViewPly: 0,
    playEngineId: 'stockfish',
    playElo: 2000,
    playerColor: 'w', // 'w' | 'b' | 'human'
    gameActive: true,
    gameEndedReason: null, // null | 'checkmate' | 'stalemate' | 'draw' | 'resign' | 'timeout' | 'timeout_insufficient' | 'repetition' | 'fifty_move' | 'insufficient'
    engineThinking: false,
    pendingPromotion: false,

    // Clocks (seconds) & per-ply snapshots so Undo never inflates increment
    timeControlBase: 600,
    timeControlInc: 0,
    whiteTime: 600,
    blackTime: 600,
    playClockSnapshots: [],
    clockPaused: false,
    clockInterval: null,

    // Independent Analysis / Review Board State
    analysisGame: new window.AvalosChess(),
    analysisHistoryFull: [],
    analysisViewPly: 0,
    analysisDetached: false, // true when user clicks "Nuevo Análisis" or loads custom FEN/PGN
    analysisModifiedByUser: false, // true when user moves pieces, navigates plies, or edits board in Analysis
    analysisEngineId: 'obsidian',
    analysisStream: null,
    multiPvLines: [],
    currentWhiteCp: 20,
    currentWhiteMate: null,

    // Game Review Data (strictly scoped to Analysis/Review tabs; separate eval curves per context)
    currentReview: null,
    reviewRunning: false,
    currentDbGameId: null,
    playEvalCurve: [20],
    analysisEvalCurve: [20],

    // Board Interaction & Animated Drag-and-Drop State
    selectedSq: null,
    legalForSelected: [],
    pendingSlideAnimation: null, // { fromIdx, toIdx, isDrop }
    drag: {
      active: false,
      moved: false,
      isTouch: false,
      touchId: null,
      fromIdx: null,
      piece: null,
      startX: 0,
      startY: 0,
      hoverSqIdx: null,
      isEditor: false
    },
    userArrows: [],
    userHighlights: new Set(),
    rightClickStartSq: null,

    // Visual Position Setup / Board Editor State
    boardEditorActive: false,
    adoptAnalysisIntoPlay: false,
    editorTool: { mode: 'piece', color: 'w', type: 'q' }, // 'piece' | 'move' | 'erase'
    editorTurn: 'w'
  };

  // DOM Elements
  const el = {
    boardWrapper: document.getElementById('boardWrapper'),
    chessboardGrid: document.getElementById('chessboardGrid'),
    boardArrowsSvg: document.getElementById('boardArrowsSvg'),
    dragGhostPiece: document.getElementById('dragGhostPiece'),
    evalBarContainer: document.getElementById('evalBarContainer'),
    evalBarWhite: document.getElementById('evalBarWhite'),
    evalTopLabel: document.getElementById('evalTopLabel'),
    evalBottomLabel: document.getElementById('evalBottomLabel'),
    topPlayerName: document.getElementById('topPlayerName'),
    topPlayerElo: document.getElementById('topPlayerElo'),
    topPlayerAvatar: document.getElementById('topPlayerAvatar'),
    topPlayerCaptures: document.getElementById('topPlayerCaptures'),
    topPlayerMatDiff: document.getElementById('topPlayerMatDiff'),
    topClock: document.getElementById('topClock'),
    bottomPlayerName: document.getElementById('bottomPlayerName'),
    bottomPlayerElo: document.getElementById('bottomPlayerElo'),
    bottomPlayerAvatar: document.getElementById('bottomPlayerAvatar'),
    bottomPlayerCaptures: document.getElementById('bottomPlayerCaptures'),
    bottomPlayerMatDiff: document.getElementById('bottomPlayerMatDiff'),
    bottomClock: document.getElementById('bottomClock'),
    ecoCodePill: document.getElementById('ecoCodePill'),
    openingNameLabel: document.getElementById('openingNameLabel'),
    modeStatusBadge: document.getElementById('modeStatusBadge'),
    moveSheet: document.getElementById('moveSheet'),
    moveCoachFeedback: document.getElementById('moveCoachFeedback'),
    evalChartSvg: document.getElementById('evalChartSvg'),
    multiPvContainer: document.getElementById('multiPvContainer'),
    analysisEngineStatus: document.getElementById('analysisEngineStatus'),
    analysisMetrics: document.getElementById('analysisMetrics'),
    returnToGameBanner: document.getElementById('returnToGameBanner'),
    analysisSyncLabel: document.getElementById('analysisSyncLabel'),
    analysisLastMoveEval: document.getElementById('analysisLastMoveEval'),
    analysisCustomInput: document.getElementById('analysisCustomInput'),
    compare3Container: document.getElementById('compare3Container'),
    compare3Grid: document.getElementById('compare3Grid'),
    dbGamesList: document.getElementById('dbGamesList'),
    dbSearchInput: document.getElementById('dbSearchInput'),
    dropdownMenu: document.getElementById('avalosDropdownMenu'),
    settingsPopover: document.getElementById('settingsPopover'),
    settingsPopoverBtn: document.getElementById('settingsPopoverBtn'),
    inlinePromoPicker: document.getElementById('inlinePromoPicker'),
    behindLiveBanner: document.getElementById('behindLiveBanner'),
    behindLiveText: document.getElementById('behindLiveText'),
    playCompactBar: document.getElementById('playCompactBar'),
    playSetupWrap: document.getElementById('playSetupWrap'),
    playCompactEngine: document.getElementById('playCompactEngine'),
    playCompactMeta: document.getElementById('playCompactMeta'),
    eloLevelTag: document.getElementById('eloLevelTag'),
    pgnDropOverlay: document.getElementById('pgnDropOverlay')
  };

  // ============================================================================
  // 0. CUSTOM ACCESSIBLE DROPDOWN CONTROLLER (Theme-Perfect, Zero-Clip Portal)
  // ============================================================================
  const DD_CHEVRON_SVG = '<svg class="avalos-dd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
  const DD_CHECK_SVG = '<svg class="avalos-dd-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  const BOARD_SWATCH_COLORS = {
    walnut: ['#f0d9b5', '#b58863'],
    mahogany: ['#f3dcb3', '#8c3b2b'],
    emerald: ['#eeeed2', '#769656'],
    fide: ['#f5f0dc', '#3d6b48'],
    marble: ['#ebe9e2', '#6b7872'],
    parchment: ['#f4ebd9', '#9c7a54'],
    slate: ['#dee3e6', '#7893a3'],
    neon: ['#1e2942', '#ffe600'],
    kids: ['#fff8dc', '#4ade80'],
    fritz: ['#ffffff', '#000000']
  };

  const UI_THEME_SWATCH_COLORS = {
    auto: ['#1d1b18', '#edebe9'],
    dark: ['#1d1b18', '#3692e7'],
    light: ['#ffffff', '#1f6cb5'],
    neon: ['#04060c', '#ffe600'],
    kids: ['#e6f4ff', '#fbbf24'],
    classic: ['#ffffff', '#000000']
  };

  const COLOR_SELECT_SWATCHES = {
    w: { fill: '#f8fafc', border: '#64748b' },
    b: { fill: '#18181b', border: '#94a3b8' },
    random: { fill: 'linear-gradient(135deg, #f8fafc 50%, #18181b 50%)', border: '#64748b' },
    human: { fill: '#3692e7', border: '#1d4ed8' }
  };

  const TIME_SELECT_SWATCHES = {
    '60|0': { fill: '#f97316', border: '#ea580c' },
    '180|2': { fill: '#eab308', border: '#ca8a04' },
    '300|0': { fill: '#facc15', border: '#ca8a04' },
    '600|0': { fill: '#22c55e', border: '#15803d' },
    '900|10': { fill: '#3b82f6', border: '#1d4ed8' },
    '0|0': { fill: '#94a3b8', border: '#64748b' }
  };

  function buildDropdownSwatchHtml(selectId, value) {
    if (selectId === 'boardThemeSelect' || selectId === 'immBoardSelect') {
      const pair = BOARD_SWATCH_COLORS[value];
      if (pair) return `<span class="avalos-dd-swatch-board" style="--sw-l:${pair[0]};--sw-d:${pair[1]};" aria-hidden="true"></span>`;
    } else if (selectId === 'uiColorSchemeSelect') {
      const pair = UI_THEME_SWATCH_COLORS[value];
      if (pair) return `<span class="avalos-dd-swatch-theme" style="--sw-a:${pair[0]};--sw-b:${pair[1]};" aria-hidden="true"></span>`;
    } else if (selectId === 'playerColorSelect') {
      const sw = COLOR_SELECT_SWATCHES[value];
      if (sw) return `<span class="avalos-dd-swatch-dot" style="--sw-fill:${sw.fill};--sw-border:${sw.border};" aria-hidden="true"></span>`;
    } else if (selectId === 'timeControlSelect') {
      const sw = TIME_SELECT_SWATCHES[value];
      if (sw) return `<span class="avalos-dd-swatch-dot" style="--sw-fill:${sw.fill};--sw-border:${sw.border};" aria-hidden="true"></span>`;
    }
    return '';
  }

  const AvalosDropdown = {
    instances: new Map(),
    active: null,
    focusedIdx: -1,
    closeTimer: null,

    enhance(selectId, variant = 'pill') {
      const selectEl = document.getElementById(selectId);
      if (!selectEl || this.instances.has(selectId)) return;

      selectEl.classList.add('avalos-native-select');
      selectEl.tabIndex = -1;
      selectEl.setAttribute('aria-hidden', 'true');

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'avalos-dd-trigger' + (variant === 'panel' ? ' avalos-dd-trigger--panel' : (variant === 'imm' ? ' avalos-dd-trigger--imm' : ''));
      trigger.setAttribute('role', 'combobox');
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-controls', 'avalosDropdownMenu');
      const ariaLbl = selectEl.getAttribute('aria-label') || selectEl.title;
      if (ariaLbl) trigger.setAttribute('aria-label', ariaLbl);
      if (selectEl.title) trigger.title = selectEl.title;

      const showTriggerSwatch = variant === 'panel' || selectId === 'immBoardSelect' || selectId === 'boardThemeSelect';
      trigger.innerHTML = `<span class="avalos-dd-trigger-main"><span class="avalos-dd-swatch-host"></span><span class="avalos-dd-label"></span></span>${DD_CHEVRON_SVG}`;
      selectEl.insertAdjacentElement('afterend', trigger);

      const inst = {
        id: selectId,
        selectEl,
        trigger,
        variant,
        showTriggerSwatch,
        swatchHost: trigger.querySelector('.avalos-dd-swatch-host'),
        labelEl: trigger.querySelector('.avalos-dd-label'),
        pillEl: selectEl.closest('.theme-selector-pill')
      };

      trigger.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (this.active === inst) this.close(false);
        else this.open(inst);
      });

      trigger.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ev.stopPropagation();
          if (this.active !== inst) {
            this.open(inst);
          } else if (ev.key === 'ArrowDown') {
            this.moveFocus(1);
          } else if (ev.key === 'ArrowUp') {
            this.moveFocus(-1);
          }
        }
      });

      // Clicking label for panel selects focuses/toggles custom trigger
      const assocLabel = document.querySelector(`label[for="${selectId}"]`);
      if (assocLabel) {
        assocLabel.addEventListener('click', (ev) => {
          ev.preventDefault();
          trigger.focus();
          this.open(inst);
        });
      }

      this.instances.set(selectId, inst);
      this.sync(selectId);
    },

    sync(selectId) {
      const inst = this.instances.get(selectId);
      if (!inst) return;
      const opt = inst.selectEl.options[inst.selectEl.selectedIndex];
      const text = opt ? opt.textContent : '';
      const val = opt ? opt.value : '';
      if (inst.labelEl.textContent !== text) inst.labelEl.textContent = text;
      if (inst.showTriggerSwatch && inst.swatchHost) {
        const swHtml = buildDropdownSwatchHtml(selectId, val);
        if (inst.swatchHost.innerHTML !== swHtml) inst.swatchHost.innerHTML = swHtml;
        inst.swatchHost.style.display = swHtml ? 'inline-flex' : 'none';
      } else if (inst.swatchHost) {
        inst.swatchHost.style.display = 'none';
      }
    },

    syncAll() {
      for (const id of this.instances.keys()) this.sync(id);
    },

    isOpen() {
      return !!this.active;
    },

    open(inst) {
      const menu = el.dropdownMenu;
      if (!menu) return;
      if (this.closeTimer) {
        clearTimeout(this.closeTimer);
        this.closeTimer = null;
      }
      if (this.active && this.active !== inst) {
        this.active.trigger.setAttribute('aria-expanded', 'false');
        if (this.active.pillEl) this.active.pillEl.classList.remove('dd-open');
      }

      this.active = inst;
      inst.trigger.setAttribute('aria-expanded', 'true');
      if (inst.pillEl) inst.pillEl.classList.add('dd-open');

      const opts = Array.from(inst.selectEl.options);
      const frag = document.createDocumentFragment();
      this.focusedIdx = Math.max(0, inst.selectEl.selectedIndex);

      opts.forEach((opt, idx) => {
        const isSel = idx === inst.selectEl.selectedIndex;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'avalos-dd-item' + (isSel ? ' selected focused' : '');
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(isSel));
        btn.dataset.idx = String(idx);
        const swatch = buildDropdownSwatchHtml(inst.id, opt.value);
        btn.innerHTML = `<span class="avalos-dd-item-left">${swatch}<span class="avalos-dd-item-text">${escapeHtml(opt.textContent)}</span></span>${DD_CHECK_SVG}`;
        btn.addEventListener('mouseenter', () => this.setFocusedIdx(idx, false));
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectIndex(idx);
        });
        frag.appendChild(btn);
      });

      menu.innerHTML = '';
      menu.appendChild(frag);
      menu.classList.remove('open', 'open-up');
      menu.hidden = false;

      // Viewport-aware positioning (never clipped by parent overflow:hidden)
      const anchorEl = inst.pillEl || inst.trigger;
      const rect = anchorEl.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const desiredMinW = Math.max(156, Math.round(rect.width));
      menu.style.minWidth = `${Math.min(desiredMinW, vw - 16)}px`;

      const menuRect = menu.getBoundingClientRect();
      const spaceBelow = vh - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      const openUp = spaceBelow < menuRect.height && spaceAbove > spaceBelow;

      let left = rect.left;
      if (left + menuRect.width > vw - 8) {
        left = Math.max(8, rect.right - menuRect.width);
      }
      left = Math.max(8, Math.min(left, vw - menuRect.width - 8));

      const top = openUp
        ? Math.max(8, rect.top - menuRect.height - 5)
        : Math.min(vh - menuRect.height - 8, rect.bottom + 5);

      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
      menu.classList.toggle('open-up', openUp);

      requestAnimationFrame(() => {
        if (this.active === inst) {
          menu.classList.add('open');
          const selItem = menu.querySelector('.avalos-dd-item.selected');
          if (selItem && selItem.scrollIntoView) {
            selItem.scrollIntoView({ block: 'nearest' });
          }
        }
      });
    },

    setFocusedIdx(idx, scroll = true) {
      const menu = el.dropdownMenu;
      if (!menu || !this.active) return;
      const items = menu.querySelectorAll('.avalos-dd-item');
      if (!items.length) return;
      const clamped = (idx + items.length) % items.length;
      if (this.focusedIdx >= 0 && items[this.focusedIdx]) {
        items[this.focusedIdx].classList.remove('focused');
      }
      this.focusedIdx = clamped;
      items[clamped].classList.add('focused');
      if (scroll && items[clamped].scrollIntoView) {
        items[clamped].scrollIntoView({ block: 'nearest' });
      }
    },

    moveFocus(delta) {
      this.setFocusedIdx(this.focusedIdx + delta, true);
    },

    selectIndex(idx) {
      const inst = this.active;
      if (!inst) return;
      const opt = inst.selectEl.options[idx];
      if (!opt) return;
      const changed = inst.selectEl.value !== opt.value;
      inst.selectEl.value = opt.value;
      this.sync(inst.id);
      this.close(true);
      if (changed) {
        if (typeof inst.selectEl.onchange === 'function') {
          inst.selectEl.onchange({ target: inst.selectEl });
        } else {
          inst.selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    },

    close(restoreFocus = false) {
      const inst = this.active;
      const menu = el.dropdownMenu;
      if (!inst) return;
      this.active = null;
      this.focusedIdx = -1;
      inst.trigger.setAttribute('aria-expanded', 'false');
      if (inst.pillEl) inst.pillEl.classList.remove('dd-open');
      if (menu) {
        menu.classList.remove('open');
        if (this.closeTimer) clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(() => {
          this.closeTimer = null;
          if (!this.active) menu.hidden = true;
        }, 115);
      }
      if (restoreFocus && typeof inst.trigger.focus === 'function') {
        try { inst.trigger.focus({ preventScroll: true }); } catch (e) {}
      }
    },

    initAll() {
      this.enhance('uiColorSchemeSelect', 'panel');
      this.enhance('pieceThemeSelect', 'panel');
      this.enhance('boardThemeSelect', 'panel');
      this.enhance('immPieceSelect', 'imm');
      this.enhance('immBoardSelect', 'imm');
      this.enhance('timeControlSelect', 'panel');
      this.enhance('playerColorSelect', 'panel');

      document.addEventListener('mousedown', (ev) => {
        if (!this.active) return;
        if (el.dropdownMenu?.contains(ev.target)) return;
        const anchor = this.active.pillEl || this.active.trigger;
        if (anchor && anchor.contains(ev.target)) return;
        this.close(false);
      });
      window.addEventListener('blur', () => this.close(false));
      window.addEventListener('resize', () => this.close(false));
      let typeAheadBuf = '';
      let typeAheadTimer = null;
      document.addEventListener('keydown', (ev) => {
        if (!this.active) return;
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          ev.stopPropagation();
          this.moveFocus(1);
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          ev.stopPropagation();
          this.moveFocus(-1);
        } else if (ev.key === 'Home') {
          ev.preventDefault();
          ev.stopPropagation();
          this.setFocusedIdx(0, true);
        } else if (ev.key === 'End') {
          ev.preventDefault();
          ev.stopPropagation();
          this.setFocusedIdx(this.active.selectEl.options.length - 1, true);
        } else if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ev.stopPropagation();
          if (this.focusedIdx >= 0) this.selectIndex(this.focusedIdx);
        } else if (ev.key === 'Tab') {
          this.close(false);
        } else if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          ev.preventDefault();
          ev.stopPropagation();
          const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
          typeAheadBuf += norm(ev.key);
          if (typeAheadTimer) clearTimeout(typeAheadTimer);
          typeAheadTimer = setTimeout(() => { typeAheadBuf = ''; typeAheadTimer = null; }, 600);
          const opts = Array.from(this.active.selectEl.options);
          let matchIdx = opts.findIndex((o) => norm(o.textContent).startsWith(typeAheadBuf));
          if (matchIdx < 0 && typeAheadBuf.length > 1) {
            typeAheadBuf = norm(ev.key);
            matchIdx = opts.findIndex((o) => norm(o.textContent).startsWith(typeAheadBuf));
          }
          if (matchIdx >= 0) this.setFocusedIdx(matchIdx, true);
        }
      }, true);
    }
  };

  function getActiveGame() {
    return state.activeTab === 'play' ? state.playGame : state.analysisGame;
  }

  function getActiveHistory() {
    return state.activeTab === 'play' ? state.playHistoryFull : state.analysisHistoryFull;
  }

  function getActiveViewPly() {
    return state.activeTab === 'play' ? state.playViewPly : state.analysisViewPly;
  }

  function getActiveEvalCurve() {
    return state.activeTab === 'play' ? state.playEvalCurve : state.analysisEvalCurve;
  }

  function getActiveReview() {
    return state.activeTab === 'play' ? null : state.currentReview;
  }

  let lastFocusedBeforeModal = null;
  function openAccessibleModal(modalEl) {
    if (!modalEl) return;
    lastFocusedBeforeModal = document.activeElement;
    modalEl.classList.add('open');
    const focusable = modalEl.querySelector('button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])');
    if (focusable && typeof focusable.focus === 'function') {
      try { focusable.focus({ preventScroll: true }); } catch (e) { focusable.focus(); }
    }
  }

  function closeAccessibleModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.remove('open');
    if (lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal) && typeof lastFocusedBeforeModal.focus === 'function') {
      const target = lastFocusedBeforeModal;
      lastFocusedBeforeModal = null;
      try { target.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  let toastTimer = null;
  function showToast(message, durationMs = 2300) {
    const toast = document.getElementById('avalosToast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, durationMs);
  }

  async function copyTextToClipboard(text, successMsg = '✓ Copiado al portapapeles') {
    let copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (e) {}
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('aria-hidden', 'true');
        ta.style.userSelect = 'text';
        ta.style.webkitUserSelect = 'text';
        ta.style.fontSize = '16px';
        ta.style.position = 'fixed';
        ta.style.left = '0';
        ta.style.top = '0';
        ta.style.width = '2em';
        ta.style.height = '2em';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        try {
          ta.focus({ preventScroll: true });
        } catch (err) {
          ta.focus();
        }
        ta.select();
        try {
          ta.setSelectionRange(0, ta.value.length);
        } catch (err) {}
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) {}
    }
    if (successMsg) {
      showToast(copied ? successMsg : '! No se pudo copiar automáticamente');
    }
    return copied;
  }

  // ============================================================================
  // 1. CHESSBOARD RENDERING & INTERACTION (Persistent 64-Cell Pool, Zero Flicker)
  // ============================================================================
  let boardCellsPool = null;
  let boardDelegatesBound = false;
  let lastBoardWheelMs = 0;

  function ensureBoardCellsInitialized() {
    if (boardCellsPool && boardCellsPool.length === 64 && el.chessboardGrid.childElementCount === 64) {
      return boardCellsPool;
    }
    el.chessboardGrid.innerHTML = '';
    boardCellsPool = [];
    const frag = document.createDocumentFragment();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sqDiv = document.createElement('div');
        sqDiv.className = 'board-sq';
        sqDiv.setAttribute('role', 'button');

        let rankEl = null;
        if (col === 0) {
          rankEl = document.createElement('span');
          rankEl.className = 'coord-rank';
          rankEl.setAttribute('aria-hidden', 'true');
          sqDiv.appendChild(rankEl);
        }
        let fileEl = null;
        if (row === 7) {
          fileEl = document.createElement('span');
          fileEl.className = 'coord-file';
          fileEl.setAttribute('aria-hidden', 'true');
          sqDiv.appendChild(fileEl);
        }

        frag.appendChild(sqDiv);
        boardCellsPool.push({
          row,
          col,
          sqIdx: -1,
          sqName: '',
          sqDiv,
          rankEl,
          fileEl,
          pieceWrap: null,
          pieceImg: null,
          pieceKey: '',
          activeAnim: null,
          legalEl: null,
          badgeEl: null
        });
      }
    }
    el.chessboardGrid.appendChild(frag);

    if (!boardDelegatesBound) {
      boardDelegatesBound = true;
      const resolveSq = (ev) => {
        const sqDiv = ev.target && ev.target.closest ? ev.target.closest('.board-sq') : null;
        if (!sqDiv || !el.chessboardGrid.contains(sqDiv)) return null;
        return { idx: parseInt(sqDiv.dataset.idx, 10), sq: sqDiv.dataset.sq };
      };
      el.chessboardGrid.addEventListener('mousedown', (ev) => {
        const hit = resolveSq(ev);
        if (hit) onSquareMouseDown(ev, hit.idx, hit.sq);
      });
      el.chessboardGrid.addEventListener('mouseup', (ev) => {
        const hit = resolveSq(ev);
        if (hit) onSquareMouseUp(ev, hit.idx, hit.sq);
      });
      el.chessboardGrid.addEventListener('touchstart', (ev) => {
        if (ev.touches && ev.touches.length === 1) {
          const hit = resolveSq(ev);
          if (!hit) return;
          const activeEl = document.activeElement;
          if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') && typeof activeEl.blur === 'function') {
            activeEl.blur();
          }
          ev.preventDefault();
          const t = ev.touches[0];
          onSquareMouseDown(
            { button: 0, clientX: t.clientX, clientY: t.clientY, isTouch: true, touchId: t.identifier },
            hit.idx,
            hit.sq
          );
        }
      }, { passive: false });
      el.chessboardGrid.addEventListener('contextmenu', (ev) => ev.preventDefault());

      // Smooth mouse-wheel history scrubbing over the board
      el.boardWrapper.addEventListener('wheel', (ev) => {
        if (state.drag.active || state.boardEditorActive || state.pendingPromotion) return;
        const history = getActiveHistory();
        if (!history.length || Math.abs(ev.deltaY) < 4) return;
        ev.preventDefault();
        const now = performance.now();
        if (now - lastBoardWheelMs < 55) return;
        lastBoardWheelMs = now;
        goToPly(getActiveViewPly() + (ev.deltaY > 0 ? 1 : -1));
      }, { passive: false });
    }
    return boardCellsPool;
  }

  function buildSlideSpecs(anim) {
    if (!anim) return [];
    const specs = [];
    if (anim.toIdx !== null && anim.toIdx !== undefined) {
      specs.push({ fromIdx: anim.fromIdx, toIdx: anim.toIdx, isDrop: !!anim.isDrop });
    }
    if (anim.extraSlide && anim.extraSlide.toIdx !== null && anim.extraSlide.toIdx !== undefined) {
      specs.push({ fromIdx: anim.extraSlide.fromIdx, toIdx: anim.extraSlide.toIdx, isDrop: false });
    }
    return specs;
  }

  const boardCellBySqIdx = new Array(64);
  let lastArrowsSvg = '';

  function renderBoard() {
    const game = getActiveGame();
    const history = getActiveHistory();
    const viewPly = getActiveViewPly();
    const lastMove = viewPly > 0 ? history[viewPly - 1] : null;

    let moveClassBadge = null;
    const activeRev = getActiveReview();
    if (activeRev && activeRev.moves && viewPly > 0) {
      const revMove = activeRev.moves[viewPly - 1];
      if (revMove && revMove.classification) {
        moveClassBadge = {
          sq: (revMove.uci || '').slice(2, 4),
          symbol: revMove.classification.symbol,
          color: safeHexColor(revMove.classification.color),
          label: revMove.classification.label
        };
      }
    }

    const cells = ensureBoardCellsInitialized();
    const reduceMotion = prefersReducedMotion();
    const PIECE_ES = { p: 'Peón', n: 'Caballo', b: 'Alfil', r: 'Torre', q: 'Dama', k: 'Rey' };
    const slideSpecs = reduceMotion ? [] : buildSlideSpecs(state.pendingSlideAnimation);
    const pendingAnimsToStart = [];

    // Precompute check status & legal destination map ONCE instead of inside the 64-square loop
    const checkedColor = game.inCheck(game.turn) ? game.turn : null;
    let legalByDest = null;
    if (state.legalForSelected.length > 0) {
      legalByDest = new Map();
      for (let k = 0; k < state.legalForSelected.length; k++) {
        const lm = state.legalForSelected[k];
        if (!legalByDest.has(lm.to)) legalByDest.set(lm.to, lm);
      }
    }

    for (let i = 0; i < 64; i++) {
      const cell = cells[i];
      const { row, col, sqDiv, rankEl, fileEl } = cell;
      const r = state.flipped ? row : 7 - row;
      const f = state.flipped ? 7 - col : col;
      const sqIdx = r * 8 + f;
      const sqName = idxToSq(sqIdx);
      const isLight = (r + f) % 2 === 1;
      const piece = game.board[sqIdx];

      cell.sqIdx = sqIdx;
      cell.sqName = sqName;
      boardCellBySqIdx[sqIdx] = cell;
      if (sqDiv.dataset.sq !== sqName) sqDiv.dataset.sq = sqName;
      const idxStr = String(sqIdx);
      if (sqDiv.dataset.idx !== idxStr) sqDiv.dataset.idx = idxStr;

      const isLastFrom = !!(lastMove && lastMove.from === sqIdx);
      const isLastTo = !!(lastMove && lastMove.to === sqIdx);
      const isInCheckKing = !!(checkedColor && piece && piece.type === 'k' && piece.color === checkedColor);
      const isDraggingOrigin = !!(state.drag.active && state.drag.moved && state.drag.fromIdx === sqIdx);
      const isPremoveSq = !!(state.activeTab === 'play' && state.premove && (state.premove.fromIdx === sqIdx || state.premove.toIdx === sqIdx));

      sqDiv.classList.toggle('light', isLight);
      sqDiv.classList.toggle('dark', !isLight);
      sqDiv.classList.toggle('last-move', isLastFrom || isLastTo);
      sqDiv.classList.toggle('last-move-from', isLastFrom);
      sqDiv.classList.toggle('last-move-to', isLastTo);
      sqDiv.classList.toggle('selected', state.selectedSq === sqIdx || state.premoveSelectedSq === sqIdx);
      sqDiv.classList.toggle('premove-sq', isPremoveSq);
      sqDiv.classList.toggle('user-highlight', state.userHighlights.has(sqName));
      sqDiv.classList.toggle('in-check-king', isInCheckKing);
      sqDiv.classList.toggle('dragging-origin', isDraggingOrigin);
      sqDiv.classList.remove('drag-hover-sq');

      const nextAria = piece
        ? `${sqName}, ${PIECE_ES[piece.type] || 'Pieza'} ${piece.color === 'w' ? 'Blanco' : 'Negro'}`
        : `${sqName}, vacía`;
      if (cell.lastAria !== nextAria) {
        sqDiv.setAttribute('aria-label', nextAria);
        cell.lastAria = nextAria;
      }

      if (rankEl && rankEl.textContent !== RANKS[r]) rankEl.textContent = RANKS[r];
      if (fileEl && fileEl.textContent !== FILES[f]) fileEl.textContent = FILES[f];

      // Update piece only if changed (prevents SVG flicker and preserves composited layers)
      const nextKey = piece ? `${state.pieceTheme}:${piece.color}:${piece.type}` : '';
      if (cell.pieceKey !== nextKey) {
        if (cell.activeAnim) {
          try { cell.activeAnim.cancel(); } catch (e) {}
          cell.activeAnim = null;
          sqDiv.classList.remove('animating-piece-sq');
        }
        if (piece) {
          if (!cell.pieceWrap) {
            cell.pieceWrap = document.createElement('div');
            const img = document.createElement('img');
            img.className = 'piece-img';
            img.alt = '';
            img.draggable = false;
            img.decoding = 'sync';
            cell.pieceWrap.appendChild(img);
            cell.pieceImg = img;
            sqDiv.appendChild(cell.pieceWrap);
          }
          cell.pieceWrap.className = `piece-svg-wrap ${piece.color === 'b' ? 'piece-black' : 'piece-white'}`;
          cell.pieceImg.src = window.AvalosPieces.getPieceImgUrl(state.pieceTheme, piece.color, piece.type);
        } else if (cell.pieceWrap) {
          cell.pieceWrap.remove();
          cell.pieceWrap = null;
          cell.pieceImg = null;
        }
        cell.pieceKey = nextKey;
      }

      if (piece && cell.pieceWrap && slideSpecs.length > 0) {
        const spec = slideSpecs.find((s) => s.toIdx === sqIdx);
        if (spec) {
          pendingAnimsToStart.push({ cell, row, col, sqIdx, spec });
        }
      }

      // Legal move indicator (O(1) lookup)
      const legalMove = legalByDest ? legalByDest.get(sqIdx) : null;
      if (legalMove) {
        const desiredCls = (piece || legalMove.isEp) ? 'legal-capture-ring' : 'legal-dot';
        if (!cell.legalEl) {
          cell.legalEl = document.createElement('div');
          sqDiv.appendChild(cell.legalEl);
        }
        if (cell.legalEl.className !== desiredCls) cell.legalEl.className = desiredCls;
      } else if (cell.legalEl) {
        cell.legalEl.remove();
        cell.legalEl = null;
      }

      // Move classification badge (Review tab)
      if (moveClassBadge && moveClassBadge.sq === sqName) {
        if (!cell.badgeEl) {
          cell.badgeEl = document.createElement('div');
          cell.badgeEl.className = 'sq-class-badge';
          sqDiv.appendChild(cell.badgeEl);
        }
        cell.badgeEl.style.background = moveClassBadge.color;
        cell.badgeEl.title = moveClassBadge.label;
        cell.badgeEl.textContent = moveClassBadge.symbol;
      } else if (cell.badgeEl) {
        cell.badgeEl.remove();
        cell.badgeEl = null;
      }
    }

    // Launch GPU-composited pixel-accurate animations on already-mounted DOM cells
    if (pendingAnimsToStart.length > 0) {
      const sqSizePx = (state.boardSizePx || el.chessboardGrid.clientWidth || 480) / 8;
      for (const item of pendingAnimsToStart) {
        const { cell, row, col, sqIdx, spec } = item;
        const wrap = cell.pieceWrap;
        if (!wrap || !wrap.animate) continue;
        if (cell.activeAnim) {
          try { cell.activeAnim.cancel(); } catch (e) {}
          cell.activeAnim = null;
        }
        cell.sqDiv.classList.add('animating-piece-sq');
        let animObj = null;
        if (spec.isDrop) {
          animObj = wrap.animate(
            [
              { transform: 'translate3d(0, 0, 0) scale(1.10)' },
              { transform: 'translate3d(0, 0, 0) scale(1)' }
            ],
            { duration: 110, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        } else if (spec.fromIdx !== null && spec.fromIdx !== undefined && spec.fromIdx !== sqIdx) {
          const fromR = Math.floor(spec.fromIdx / 8);
          const fromF = spec.fromIdx % 8;
          const fromCol = state.flipped ? 7 - fromF : fromF;
          const fromRow = state.flipped ? fromR : 7 - fromR;
          const dxPx = (fromCol - col) * sqSizePx;
          const dyPx = (fromRow - row) * sqSizePx;
          const distSquares = Math.hypot(fromCol - col, fromRow - row);
          const durMs = Math.round(Math.min(220, Math.max(135, 115 + distSquares * 18)));
          animObj = wrap.animate(
            [
              { transform: `translate3d(${dxPx.toFixed(1)}px, ${dyPx.toFixed(1)}px, 0)` },
              { transform: 'translate3d(0, 0, 0)' }
            ],
            { duration: durMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        }
        if (animObj) {
          cell.activeAnim = animObj;
          const cleanup = () => {
            if (cell.activeAnim === animObj) {
              cell.activeAnim = null;
              cell.sqDiv.classList.remove('animating-piece-sq');
            }
          };
          animObj.onfinish = cleanup;
          animObj.oncancel = cleanup;
        } else {
          cell.sqDiv.classList.remove('animating-piece-sq');
        }
      }
    }

    state.pendingSlideAnimation = null;
    renderArrowsOverlay();
    updatePlayersAndMaterial();
    updateOpeningBanner();
  }

  const dirtySelectionCells = new Set();

  function updateSelectionInDom() {
    const game = getActiveGame();
    ensureBoardCellsInitialized();
    let legalByDest = null;
    if (state.legalForSelected.length > 0) {
      legalByDest = new Map();
      for (let k = 0; k < state.legalForSelected.length; k++) {
        const lm = state.legalForSelected[k];
        if (!legalByDest.has(lm.to)) legalByDest.set(lm.to, lm);
      }
    }

    const nextDirty = new Set();
    const markCell = (idx) => {
      if (idx !== null && idx !== undefined && boardCellBySqIdx[idx]) {
        nextDirty.add(boardCellBySqIdx[idx]);
      }
    };

    markCell(state.selectedSq);
    markCell(state.premoveSelectedSq);
    if (state.activeTab === 'play' && state.premove) {
      markCell(state.premove.fromIdx);
      markCell(state.premove.toIdx);
    }
    if (legalByDest) {
      for (const destIdx of legalByDest.keys()) markCell(destIdx);
    }
    if (state.userHighlights.size > 0) {
      for (const sqName of state.userHighlights) {
        const c = sqToCoords(sqName);
        if (c && Number.isFinite(c.idx)) markCell(c.idx);
      }
    }

    // Clear previously dirty cells not in nextDirty
    for (const cell of dirtySelectionCells) {
      if (!nextDirty.has(cell)) {
        cell.sqDiv.classList.remove('selected', 'user-highlight', 'premove-sq');
        if (cell.legalEl) {
          cell.legalEl.remove();
          cell.legalEl = null;
        }
      }
    }
    dirtySelectionCells.clear();

    for (const cell of nextDirty) {
      dirtySelectionCells.add(cell);
      const idx = cell.sqIdx;
      const sqName = cell.sqName;
      const isPremoveSq = !!(state.activeTab === 'play' && state.premove && (state.premove.fromIdx === idx || state.premove.toIdx === idx));
      cell.sqDiv.classList.toggle('selected', state.selectedSq === idx || state.premoveSelectedSq === idx);
      cell.sqDiv.classList.toggle('premove-sq', isPremoveSq);
      cell.sqDiv.classList.toggle('user-highlight', state.userHighlights.has(sqName));
      const legalMove = legalByDest ? legalByDest.get(idx) : null;
      if (legalMove) {
        const piece = game.board[idx];
        const desiredCls = (piece || legalMove.isEp) ? 'legal-capture-ring' : 'legal-dot';
        if (!cell.legalEl) {
          cell.legalEl = document.createElement('div');
          cell.sqDiv.appendChild(cell.legalEl);
        }
        if (cell.legalEl.className !== desiredCls) cell.legalEl.className = desiredCls;
      } else if (cell.legalEl) {
        cell.legalEl.remove();
        cell.legalEl = null;
      }
    }
    renderArrowsOverlay();
  }

  function sqToSvgCenter(sqName) {
    const { r, f } = sqToCoords(sqName);
    const col = state.flipped ? 7 - f : f;
    const row = state.flipped ? r : 7 - r;
    return {
      x: col * 100 + 50,
      y: row * 100 + 50
    };
  }

  function createSvgArrow(fromSq, toSq, color, opacity = 0.82, width = 18) {
    if (!fromSq || !toSq || fromSq.length < 2 || toSq.length < 2) return '';
    const p1 = sqToSvgCenter(fromSq.slice(0, 2));
    const p2 = sqToSvgCenter(toSq.slice(0, 2));
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 10) return '';

    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    const headLen = 36;
    const headWidth = 42;
    const neckX = p2.x - ux * headLen;
    const neckY = p2.y - uy * headLen;
    const startX = p1.x + ux * 16;
    const startY = p1.y + uy * 16;

    const hw = width / 2;
    const hhw = headWidth / 2;

    const points = [
      `${startX + px * hw},${startY + py * hw}`,
      `${neckX + px * hw},${neckY + py * hw}`,
      `${neckX + px * hhw},${neckY + py * hhw}`,
      `${p2.x},${p2.y}`,
      `${neckX - px * hhw},${neckY - py * hhw}`,
      `${neckX - px * hw},${neckY - py * hw}`,
      `${startX - px * hw},${startY - py * hw}`
    ].join(' ');

    return `<polygon points="${points}" fill="${color}" fill-opacity="${opacity}" />`;
  }

  function renderArrowsOverlay() {
    if (state.boardEditorActive) {
      if (lastArrowsSvg !== '') {
        lastArrowsSvg = '';
        el.boardArrowsSvg.innerHTML = '';
      }
      return;
    }
    const scheme = state.uiColorScheme;
    const isClassic = scheme === 'classic';
    const isNeon = scheme === 'neon';
    const isKids = scheme === 'kids';
    let svgContent = '';

    if (state.activeTab === 'analysis') {
      const colors = isClassic
        ? ['#000000', '#000000', '#000000']
        : (isNeon
          ? ['#ffe600', '#00f0ff', '#ff3b6b']
          : (isKids ? ['#16a34a', '#2563eb', '#f97316'] : ['#81b64c', '#3b82f6', '#f59e0b']));
      const widths = [20, 15, 12];
      const opacities = isClassic ? [0.85, 0.55, 0.35] : [0.85, 0.65, 0.5];
      for (let i = Math.min(2, state.multiPvLines.length - 1); i >= 0; i--) {
        const line = state.multiPvLines[i];
        if (line && line.firstMove && line.firstMove.length >= 4) {
          svgContent += createSvgArrow(
            line.firstMove.slice(0, 2),
            line.firstMove.slice(2, 4),
            colors[i],
            opacities[i],
            widths[i]
          );
        }
      }
    } else if (state.activeTab === 'review' && state.currentReview && state.analysisViewPly > 0) {
      const rev = state.currentReview.moves[state.analysisViewPly - 1];
      if (rev && rev.bestMoveUci && rev.bestMoveUci !== rev.uci) {
        svgContent += createSvgArrow(
          rev.bestMoveUci.slice(0, 2),
          rev.bestMoveUci.slice(2, 4),
          isClassic ? '#000000' : (isNeon ? '#facc15' : '#81b64c'),
          0.85,
          19
        );
      }
    }

    const userArrowColor = isClassic ? '#000000' : (isNeon ? '#fde047' : (isKids ? '#f97316' : '#f59e0b'));
    for (const arr of state.userArrows) {
      svgContent += createSvgArrow(arr.fromSq, arr.toSq, userArrowColor, 0.82, 18);
    }

    if (lastArrowsSvg !== svgContent) {
      lastArrowsSvg = svgContent;
      el.boardArrowsSvg.innerHTML = svgContent;
    }
  }

  function syncEditorFenPreview() {
    const g = state.analysisGame;
    g.turn = state.editorTurn;
    g.castling = {
      K: !!(g.board[4]?.color === 'w' && g.board[4]?.type === 'k' && g.board[7]?.color === 'w' && g.board[7]?.type === 'r'),
      Q: !!(g.board[4]?.color === 'w' && g.board[4]?.type === 'k' && g.board[0]?.color === 'w' && g.board[0]?.type === 'r'),
      k: !!(g.board[60]?.color === 'b' && g.board[60]?.type === 'k' && g.board[63]?.color === 'b' && g.board[63]?.type === 'r'),
      q: !!(g.board[60]?.color === 'b' && g.board[60]?.type === 'k' && g.board[56]?.color === 'b' && g.board[56]?.type === 'r')
    };
    g.epSquare = null;
    g.halfMoves = 0;
    g.fullMoves = 1;
    g.fenSyntaxError = null;
    el.analysisCustomInput.value = g.toFen();
    if (window.AvalosLocalEngine && window.AvalosLocalEngine.evaluateBoardStatic) {
      updateEvalBar(window.AvalosLocalEngine.evaluateBoardStatic(g, 'stockfish'), null);
    }
  }

  let dragBoardRect = null;
  let dragLegalDestSet = null;
  let dragHoverCellEl = null;
  let dragOriginCellEl = null;

  function getSquareIdxFromClientPoint(clientX, clientY, cachedRect = null) {
    const rect = cachedRect || el.chessboardGrid.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX >= rect.right ||
      clientY < rect.top ||
      clientY >= rect.bottom
    ) {
      return null;
    }
    const col = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const row = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    const r = state.flipped ? row : 7 - row;
    const f = state.flipped ? 7 - col : col;
    return r * 8 + f;
  }

  let dragGhostHalfW = 32;
  let dragGhostHalfH = 32;
  let dragRafId = 0;
  let pendingDragPos = null;

  function applyDragGhostTransform(clientX, clientY, scale = 1) {
    const ghost = el.dragGhostPiece;
    if (!ghost) return;
    const x = Math.round(clientX - dragGhostHalfW);
    const y = Math.round(clientY - dragGhostHalfH);
    ghost.style.transform = scale === 1
      ? `translate3d(${x}px, ${y}px, 0)`
      : `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  }

  function updateDragGhostPosition(clientX, clientY) {
    pendingDragPos = { x: clientX, y: clientY };
    if (!dragRafId) {
      dragRafId = requestAnimationFrame(() => {
        dragRafId = 0;
        if (pendingDragPos && state.drag.active && state.drag.moved) {
          applyDragGhostTransform(pendingDragPos.x, pendingDragPos.y, 1);
        }
      });
    }
  }

  let snapBackTimer = null;

  function clearSnapBackTimer() {
    if (snapBackTimer) {
      clearTimeout(snapBackTimer);
      snapBackTimer = null;
    }
    if (dragRafId) {
      cancelAnimationFrame(dragRafId);
      dragRafId = 0;
    }
    pendingDragPos = null;
  }

  function clearDragVisualMarkers() {
    if (dragHoverCellEl) {
      dragHoverCellEl.classList.remove('drag-hover-sq');
      dragHoverCellEl = null;
    }
    if (dragOriginCellEl) {
      dragOriginCellEl.classList.remove('dragging-origin');
      dragOriginCellEl = null;
    }
  }

  function snapBackDragGhost(fromIdx) {
    clearSnapBackTimer();
    const ghost = el.dragGhostPiece;
    const sqEl = boardCellBySqIdx[fromIdx]?.sqDiv;
    if (!ghost || !sqEl || !ghost.classList.contains('active')) {
      if (ghost) ghost.classList.remove('active', 'snap-back');
      clearDragVisualMarkers();
      renderBoard();
      return;
    }
    const rect = sqEl.getBoundingClientRect();
    const targetX = rect.left + rect.width / 2;
    const targetY = rect.top + rect.height / 2;
    ghost.classList.add('snap-back');
    requestAnimationFrame(() => {
      applyDragGhostTransform(targetX, targetY, 0.78);
    });
    snapBackTimer = setTimeout(() => {
      snapBackTimer = null;
      if (state.drag.active) return;
      ghost.classList.remove('active', 'snap-back');
      clearDragVisualMarkers();
    }, 155);
  }

  function onGlobalMouseMove(ev) {
    if (!state.drag.active) return;
    const dist = Math.hypot(ev.clientX - state.drag.startX, ev.clientY - state.drag.startY);
    const ghost = el.dragGhostPiece;
    const visualY = (state.drag.isTouch || ev.isTouch) ? (ev.clientY - 28) : ev.clientY;

    if (!state.drag.moved && dist >= 3) {
      clearSnapBackTimer();
      state.drag.moved = true;
      // Cache board bounding box & legal destinations ONCE at drag lift (zero layout thrash per mousemove)
      dragBoardRect = el.chessboardGrid.getBoundingClientRect();
      dragLegalDestSet = (state.drag.isEditor || state.drag.isPremove) ? null : new Set(state.legalForSelected.map((m) => m.to));
      if (ghost && state.drag.piece) {
        const boardW = dragBoardRect.width || state.boardSizePx || 480;
        const ghostSize = (boardW / 8) * 1.14;
        dragGhostHalfW = ghostSize / 2;
        dragGhostHalfH = ghostSize / 2;
        ghost.classList.remove('snap-back');
        ghost.classList.toggle('piece-black', state.drag.piece.color === 'b');
        ghost.classList.toggle('piece-white', state.drag.piece.color === 'w');
        let gImg = ghost.firstElementChild;
        if (!gImg || gImg.tagName !== 'IMG') {
          gImg = document.createElement('img');
          gImg.className = 'piece-img';
          gImg.alt = '';
          gImg.draggable = false;
          gImg.decoding = 'sync';
          ghost.innerHTML = '';
          ghost.appendChild(gImg);
        }
        gImg.src = window.AvalosPieces.getPieceImgUrl(
          state.pieceTheme,
          state.drag.piece.color,
          state.drag.piece.type
        );
        applyDragGhostTransform(ev.clientX, visualY, 1);
        ghost.classList.add('active');
      }
      if (dragOriginCellEl) dragOriginCellEl.classList.remove('dragging-origin');
      dragOriginCellEl = boardCellBySqIdx[state.drag.fromIdx]?.sqDiv || null;
      if (dragOriginCellEl) dragOriginCellEl.classList.add('dragging-origin');
    }

    if (state.drag.moved) {
      updateDragGhostPosition(ev.clientX, visualY);
      const hoverIdx = getSquareIdxFromClientPoint(ev.clientX, visualY, dragBoardRect);
      if (hoverIdx !== state.drag.hoverSqIdx) {
        state.drag.hoverSqIdx = hoverIdx;
        if (dragHoverCellEl) {
          dragHoverCellEl.classList.remove('drag-hover-sq');
          dragHoverCellEl = null;
        }
        if (hoverIdx !== null) {
          const isTargetLegal = state.drag.isEditor || state.drag.isPremove || (dragLegalDestSet && dragLegalDestSet.has(hoverIdx));
          if (isTargetLegal) {
            const sqEl = boardCellBySqIdx[hoverIdx]?.sqDiv;
            if (sqEl) {
              sqEl.classList.add('drag-hover-sq');
              dragHoverCellEl = sqEl;
            }
          }
        }
      }
    }
  }

  function onGlobalMouseUp(ev) {
    if (!state.drag.active) return;
    // Right-click during drag cancels drag instead of executing the move
    if (!ev.isTouch && typeof ev.button === 'number' && ev.button !== 0) {
      cancelActiveDrag();
      return;
    }
    clearSnapBackTimer();
    const cachedRect = dragBoardRect;
    dragBoardRect = null;
    dragLegalDestSet = null;
    const dragInfo = { ...state.drag };
    state.drag.active = false;
    state.drag.moved = false;
    state.drag.isTouch = false;
    state.drag.touchId = null;
    state.drag.hoverSqIdx = null;

    const ghost = el.dragGhostPiece;
    if (dragHoverCellEl) {
      dragHoverCellEl.classList.remove('drag-hover-sq');
      dragHoverCellEl = null;
    }

    const dropY = (dragInfo.moved && (dragInfo.isTouch || ev.isTouch)) ? (ev.clientY - 28) : ev.clientY;
    const dropSqIdx = getSquareIdxFromClientPoint(ev.clientX, dropY, cachedRect);

    if (dragInfo.isEditor) {
      if (ghost) ghost.classList.remove('active', 'snap-back');
      clearDragVisualMarkers();
      const g = state.analysisGame;
      if (dropSqIdx !== null && dropSqIdx !== dragInfo.fromIdx && g.board[dragInfo.fromIdx]) {
        const movingPiece = g.board[dragInfo.fromIdx];
        const destRank = Math.floor(dropSqIdx / 8);
        if (movingPiece.type === 'p' && (destRank === 0 || destRank === 7)) {
          showToast('! No se pueden colocar peones en la fila 1 ni en la fila 8');
        } else {
          g.board[dropSqIdx] = movingPiece;
          g.board[dragInfo.fromIdx] = null;
          state.selectedSq = null;
          window.AvalosAudio.play('move');
          syncEditorFenPreview();
        }
      }
      renderBoard();
      return;
    }

    if (dragInfo.isPremove) {
      if (ghost) ghost.classList.remove('active', 'snap-back');
      clearDragVisualMarkers();
      if (dropSqIdx !== null && dropSqIdx !== dragInfo.fromIdx && state.engineThinking) {
        state.premove = { fromIdx: dragInfo.fromIdx, toIdx: dropSqIdx };
        state.premoveSelectedSq = null;
        updateSelectionInDom();
      } else if (dragInfo.moved) {
        state.premoveSelectedSq = null;
        updateSelectionInDom();
      }
      return;
    }

    if (dropSqIdx !== null && dropSqIdx !== dragInfo.fromIdx) {
      const candidateMoves = state.legalForSelected.filter((m) => m.to === dropSqIdx);
      if (candidateMoves.length > 0) {
        if (ghost) ghost.classList.remove('active', 'snap-back');
        clearDragVisualMarkers();
        handlePlayerMoveAttempt(dragInfo.fromIdx, dropSqIdx, candidateMoves, true, !!ev.shiftKey);
        return;
      }
    }

    if (dragInfo.moved) {
      snapBackDragGhost(dragInfo.fromIdx);
    } else {
      if (ghost) ghost.classList.remove('active', 'snap-back');
      clearDragVisualMarkers();
    }
  }

  function cancelActiveDrag() {
    clearSnapBackTimer();
    dragBoardRect = null;
    dragLegalDestSet = null;
    if (!state.drag.active) return;
    state.drag.active = false;
    state.drag.moved = false;
    state.drag.isTouch = false;
    state.drag.touchId = null;
    state.drag.hoverSqIdx = null;
    if (el.dragGhostPiece) el.dragGhostPiece.classList.remove('active', 'snap-back');
    clearDragVisualMarkers();
  }

  function findTrackedTouch(touchList, targetId) {
    if (!touchList || !touchList.length) return null;
    if (targetId === null || targetId === undefined) return touchList[0];
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === targetId) return touchList[i];
    }
    return null;
  }

  window.addEventListener('mousemove', onGlobalMouseMove);
  window.addEventListener('mouseup', onGlobalMouseUp);
  window.addEventListener('blur', cancelActiveDrag);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelActiveDrag();
  });
  window.addEventListener('touchmove', (ev) => {
    if (!state.drag.active || !ev.touches || !ev.touches.length) return;
    const t = findTrackedTouch(ev.touches, state.drag.touchId);
    if (!t) return;
    ev.preventDefault();
    onGlobalMouseMove({ clientX: t.clientX, clientY: t.clientY, isTouch: true });
  }, { passive: false });
  window.addEventListener('touchend', (ev) => {
    if (!state.drag.active) return;
    const t = findTrackedTouch(ev.changedTouches, state.drag.touchId);
    if (!t) return;
    onGlobalMouseUp({ clientX: t.clientX, clientY: t.clientY, isTouch: state.drag.isTouch });
  });
  window.addEventListener('touchcancel', cancelActiveDrag);

  function onSquareMouseDown(ev, sqIdx, sqName) {
    // Handle Visual Board Editor clicks & dragging when active
    if (state.boardEditorActive && state.activeTab === 'analysis') {
      const g = state.analysisGame;
      if (ev.button === 2) {
        g.board[sqIdx] = null;
        state.selectedSq = null;
        syncEditorFenPreview();
        renderBoard();
        return;
      }
      if (ev.button !== 0) return;

      const tool = state.editorTool;
      if (tool.mode === 'erase') {
        g.board[sqIdx] = null;
        state.selectedSq = null;
      } else if (tool.mode === 'move') {
        if (state.selectedSq !== null && g.board[state.selectedSq] && state.selectedSq !== sqIdx) {
          const movingPiece = g.board[state.selectedSq];
          const destRank = Math.floor(sqIdx / 8);
          if (movingPiece.type === 'p' && (destRank === 0 || destRank === 7)) {
            showToast('! No se pueden colocar peones en la fila 1 ni en la fila 8');
            state.selectedSq = null;
          } else {
            g.board[sqIdx] = movingPiece;
            g.board[state.selectedSq] = null;
            window.AvalosAudio.play('move');
            state.selectedSq = null;
          }
        } else if (g.board[sqIdx]) {
          state.selectedSq = sqIdx;
          state.drag = {
            active: true,
            moved: false,
            isTouch: !!ev.isTouch,
            touchId: ev.touchId ?? null,
            fromIdx: sqIdx,
            piece: g.board[sqIdx],
            startX: ev.clientX,
            startY: ev.clientY,
            hoverSqIdx: sqIdx,
            isEditor: true
          };
        }
      } else if (tool.mode === 'piece') {
        const cur = g.board[sqIdx];
        if (cur && cur.color === tool.color && cur.type === tool.type) {
          g.board[sqIdx] = null;
        } else {
          const destRank = Math.floor(sqIdx / 8);
          if (tool.type === 'p' && (destRank === 0 || destRank === 7)) {
            showToast('! No se pueden colocar peones en la fila 1 ni en la fila 8');
            return;
          }
          if (tool.type === 'k') {
            for (let i = 0; i < 64; i++) {
              if (g.board[i] && g.board[i].color === tool.color && g.board[i].type === 'k') {
                g.board[i] = null;
              }
            }
          }
          g.board[sqIdx] = { color: tool.color, type: tool.type };
          window.AvalosAudio.play('move');
        }
      }
      syncEditorFenPreview();
      if (state.drag.active && tool.mode === 'move') {
        updateSelectionInDom();
      } else {
        renderBoard();
      }
      return;
    }

    if (ev.button === 2) {
      if (state.premove || state.premoveSelectedSq !== null) {
        state.premove = null;
        state.premoveSelectedSq = null;
        updateSelectionInDom();
        return;
      }
      state.rightClickStartSq = sqName;
      return;
    }
    if (ev.button !== 0) return;

    if (state.pendingPromotion) {
      closePromotionModal(true);
      return;
    }

    if (state.userArrows.length || state.userHighlights.size) {
      state.userArrows = [];
      state.userHighlights.clear();
    }

    const game = getActiveGame();

    // If in Play tab and viewing an earlier ply (via ←), automatically snap back to the live game
    // position AND re-render the board so DOM matches logic before piece selection!
    // Never resurrect games that explicitly ended by resignation or timeout (`state.gameEndedReason`).
    if (state.activeTab === 'play') {
      if (!state.gameActive || state.gameEndedReason) {
        return;
      }
      if (state.playViewPly < state.playHistoryFull.length) {
        game.reset(game.initialFen || START_FEN);
        for (let i = 0; i < state.playHistoryFull.length; i++) {
          game.makeMove(state.playHistoryFull[i].uci);
        }
        state.playViewPly = state.playHistoryFull.length;
        state.selectedSq = null;
        state.legalForSelected = [];
        syncReturnToLiveIndicator();
        renderBoard();
        renderMoveSheet();
        renderEvalChart();
      }
      // Premove queueing while engine is thinking
      if (state.engineThinking && state.playerColor !== 'human') {
        const p = game.board[sqIdx];
        if (state.premoveSelectedSq !== null && state.premoveSelectedSq !== sqIdx) {
          state.premove = { fromIdx: state.premoveSelectedSq, toIdx: sqIdx };
          state.premoveSelectedSq = null;
          updateSelectionInDom();
          return;
        }
        if (p && p.color === state.playerColor) {
          state.premoveSelectedSq = sqIdx;
          state.premove = null;
          state.drag = {
            active: true,
            moved: false,
            isTouch: !!ev.isTouch,
            touchId: ev.touchId ?? null,
            fromIdx: sqIdx,
            piece: p,
            startX: ev.clientX,
            startY: ev.clientY,
            hoverSqIdx: sqIdx,
            isEditor: false,
            isPremove: true
          };
          updateSelectionInDom();
        } else {
          state.premove = null;
          state.premoveSelectedSq = null;
          updateSelectionInDom();
        }
        return;
      }
    }

    // If a piece is already selected and user clicks a legal destination square -> slide-move!
    if (state.selectedSq !== null && state.selectedSq !== sqIdx) {
      const candidateMoves = state.legalForSelected.filter((m) => m.to === sqIdx);
      if (candidateMoves.length > 0) {
        handlePlayerMoveAttempt(state.selectedSq, sqIdx, candidateMoves, false, !!ev.shiftKey);
        return;
      }
    }

    const piece = game.board[sqIdx];
    if (piece && piece.color === game.turn) {
      if (state.activeTab === 'play') {
        if (!state.gameActive || state.gameEndedReason || state.engineThinking) return;
        if (state.playerColor !== 'human' && piece.color !== state.playerColor) return;
      }
      state.selectedSq = sqIdx;
      state.legalForSelected = game.getLegalMoves(sqIdx);
      state.drag = {
        active: true,
        moved: false,
        isTouch: !!ev.isTouch,
        touchId: ev.touchId ?? null,
        fromIdx: sqIdx,
        piece,
        startX: ev.clientX,
        startY: ev.clientY,
        hoverSqIdx: sqIdx,
        isEditor: false
      };
      updateSelectionInDom();
    } else {
      state.selectedSq = null;
      state.legalForSelected = [];
      updateSelectionInDom();
    }
  }

  function onSquareMouseUp(ev, sqIdx, sqName) {
    if (ev.button === 2 && state.rightClickStartSq) {
      if (state.rightClickStartSq === sqName) {
        if (state.userHighlights.has(sqName)) state.userHighlights.delete(sqName);
        else state.userHighlights.add(sqName);
      } else {
        const existingIdx = state.userArrows.findIndex(
          (a) => a.fromSq === state.rightClickStartSq && a.toSq === sqName
        );
        if (existingIdx >= 0) state.userArrows.splice(existingIdx, 1);
        else state.userArrows.push({ fromSq: state.rightClickStartSq, toSq: sqName });
      }
      state.rightClickStartSq = null;
      updateSelectionInDom();
    }
  }

  function handlePlayerMoveAttempt(fromIdx, toIdx, candidateMoves, isDrop = false, shiftKey = false) {
    if (candidateMoves.some((m) => m.promotion)) {
      if (state.autoQueen && !shiftKey) {
        executeBoardMove({ from: fromIdx, to: toIdx, promotion: 'q' }, isDrop);
        return;
      }
      openPromotionModal(fromIdx, toIdx, candidateMoves[0].color, isDrop);
      return;
    }
    executeBoardMove({ from: fromIdx, to: toIdx }, isDrop);
  }

  let promoActionByKey = null;

  function closePromotionModal(shouldRender = true) {
    const picker = el.inlinePromoPicker;
    if (picker) {
      picker.classList.remove('open');
      picker.innerHTML = '';
    }
    const modal = document.getElementById('promotionModal');
    if (modal && modal.classList.contains('open')) {
      closeAccessibleModal(modal);
    }
    promoActionByKey = null;
    state.pendingPromotion = false;
    state.selectedSq = null;
    state.legalForSelected = [];
    if (shouldRender) renderBoard();
  }

  function openPromotionModal(fromIdx, toIdx, color, isDrop = false) {
    const picker = el.inlinePromoPicker;
    const openSession = playSessionSeq;
    state.pendingPromotion = true;
    const labels = { q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo' };
    const keyHints = { q: 'Q', r: 'R', b: 'B', n: 'N' };
    const numKeys = { q: '1', r: '2', b: '3', n: '4' };
    promoActionByKey = {};

    const toR = Math.floor(toIdx / 8);
    const toF = toIdx % 8;
    const col = state.flipped ? 7 - toF : toF;
    const row = state.flipped ? toR : 7 - toR;
    const fromTop = row <= 3;
    const order = fromTop ? ['q', 'r', 'b', 'n'] : ['n', 'b', 'r', 'q'];

    if (picker) {
      picker.innerHTML = '';
      picker.style.left = `${col * 12.5}%`;
      if (fromTop) {
        picker.style.top = '0%';
        picker.style.bottom = 'auto';
      } else {
        picker.style.top = 'auto';
        picker.style.bottom = '0%';
      }

      for (const pType of order) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inline-promo-btn';
        btn.title = `${labels[pType]} (${keyHints[pType]})`;
        btn.setAttribute('aria-label', `Coronar a ${labels[pType]}`);
        const uri = window.AvalosPieces.getPieceImgUrl(state.pieceTheme, color, pType);
        btn.innerHTML = `<img alt="" draggable="false" src="${uri}" />`;
        const pick = () => {
          picker.classList.remove('open');
          picker.innerHTML = '';
          promoActionByKey = null;
          state.pendingPromotion = false;
          if (state.activeTab === 'play' && (openSession !== playSessionSeq || !state.gameActive || state.gameEndedReason)) {
            return;
          }
          executeBoardMove({ from: fromIdx, to: toIdx, promotion: pType }, isDrop);
        };
        btn.onclick = (e) => {
          e.stopPropagation();
          pick();
        };
        promoActionByKey[pType] = pick;
        promoActionByKey[numKeys[pType]] = pick;
        picker.appendChild(btn);
      }
      picker.classList.add('open');
      const firstBtn = picker.querySelector('button');
      if (firstBtn && typeof firstBtn.focus === 'function') {
        try { firstBtn.focus({ preventScroll: true }); } catch (e) {}
      }
      return;
    }

    // Fallback accessible modal if inline picker is unavailable
    const modal = document.getElementById('promotionModal');
    const container = document.getElementById('promoChoicesContainer');
    container.innerHTML = '';
    for (const pType of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      const uri = window.AvalosPieces.getPieceImgUrl(state.pieceTheme, color, pType);
      btn.innerHTML = `
        <div style="width:48px;height:48px;"><img class="piece-img" alt="" draggable="false" src="${uri}" /></div>
        <span>${labels[pType]}</span>
        <span class="promo-kbd">${keyHints[pType]}</span>
      `;
      const pick = () => {
        closeAccessibleModal(modal);
        promoActionByKey = null;
        state.pendingPromotion = false;
        if (state.activeTab === 'play' && (openSession !== playSessionSeq || !state.gameActive || state.gameEndedReason)) {
          return;
        }
        executeBoardMove({ from: fromIdx, to: toIdx, promotion: pType }, isDrop);
      };
      btn.onclick = pick;
      promoActionByKey[pType] = pick;
      promoActionByKey[numKeys[pType]] = pick;
      container.appendChild(btn);
    }
    const cancelBtn = document.getElementById('btnCancelPromotion');
    if (cancelBtn) {
      cancelBtn.onclick = () => closePromotionModal(true);
    }
    openAccessibleModal(modal);
  }

  function playMoveSound(moveRecord, suppressTerminal = false) {
    if (!moveRecord) return;
    if (moveRecord.isCheckmate) {
      if (!suppressTerminal) window.AvalosAudio.play('checkmate');
    } else if (moveRecord.inCheck) window.AvalosAudio.play('check');
    else if (moveRecord.promotion) window.AvalosAudio.play('promote');
    else if (moveRecord.isCastle) window.AvalosAudio.play('castle');
    else if (moveRecord.captured) window.AvalosAudio.play('capture');
    else window.AvalosAudio.play('move');
  }

  let playSessionSeq = 0;

  function executeBoardMove(moveInput, isDrop = false, targetMode = null, fromEngine = false) {
    const isPlay = targetMode ? targetMode === 'play' : state.activeTab === 'play';
    if (isPlay && (!state.gameActive || state.gameEndedReason)) return null;
    const game = isPlay ? state.playGame : state.analysisGame;
    const isVisibleBoard = (isPlay && state.activeTab === 'play') || (!isPlay && state.activeTab !== 'play');

    if (isPlay && !fromEngine) {
      playSessionSeq++;
    }

    if (isPlay && state.playViewPly < state.playHistoryFull.length) {
      if (fromEngine) {
        game.reset(game.initialFen || START_FEN);
        for (let i = 0; i < state.playHistoryFull.length; i++) {
          game.makeMove(state.playHistoryFull[i].uci);
        }
        state.playViewPly = state.playHistoryFull.length;
      } else {
        state.playHistoryFull = state.playHistoryFull.slice(0, state.playViewPly);
        state.playEvalCurve = state.playEvalCurve.slice(0, state.playViewPly + 1);
        state.playClockSnapshots = state.playClockSnapshots.slice(0, state.playViewPly);
      }
    } else if (!isPlay && state.analysisViewPly < state.analysisHistoryFull.length) {
      state.analysisHistoryFull = state.analysisHistoryFull.slice(0, state.analysisViewPly);
      state.analysisEvalCurve = state.analysisEvalCurve.slice(0, state.analysisViewPly + 1);
    }

    const preMoveClock = isPlay ? { w: state.whiteTime, b: state.blackTime } : null;
    const rec = game.makeMove(moveInput);
    if (!rec) return null;

    if (isVisibleBoard) {
      state.selectedSq = null;
      state.legalForSelected = [];
      let extraSlide = null;
      if (rec.isCastle) {
        const rankBase = Math.floor(rec.to / 8) * 8;
        if (rec.to - rec.from === 2) {
          extraSlide = { fromIdx: rankBase + 7, toIdx: rankBase + 5 };
        } else if (rec.from - rec.to === 2) {
          extraSlide = { fromIdx: rankBase, toIdx: rankBase + 3 };
        }
      }
      state.pendingSlideAnimation = {
        fromIdx: rec.from,
        toIdx: rec.to,
        isDrop: !!isDrop,
        extraSlide
      };
    }

    if (isPlay) {
      state.playClockSnapshots.push(preMoveClock);
      state.playHistoryFull = [...game.history];
      state.playViewPly = state.playHistoryFull.length;
      if (state.timeControlBase > 0 && state.timeControlInc > 0) {
        if (rec.color === 'w') state.whiteTime += state.timeControlInc;
        else state.blackTime += state.timeControlInc;
      }
      if (rec.promotion && !fromEngine && state.uiColorScheme === 'kids') {
        triggerKidsConfetti();
        showToast('★ ¡Genial! ¡Tu peón se coronó!', 2400);
      }
    } else {
      state.analysisModifiedByUser = true;
      state.currentReview = null;
      state.currentDbGameId = null;
      state.loadedDbGameMeta = null;
      state.analysisHistoryFull = [...game.history];
      state.analysisViewPly = state.analysisHistoryFull.length;
      el.analysisCustomInput.value = rec.san;
    }

    const status = isPlay ? game.getGameStatus() : null;

    if (isVisibleBoard) {
      disarmResignButton();
      playMoveSound(rec, !!(status && status.over));
      syncReturnToLiveIndicator();
      if (isPlay) syncPlaySetupUI();
      renderBoard();
      renderMoveSheet();
      if (isPlay) syncClockTimerState();
      if (!status || !status.over) {
        updateLivePlayEval(game, getActiveViewPly());
      }
    }

    if (isPlay) {
      if (status.over) {
        state.premove = null;
        state.premoveSelectedSq = null;
        syncPlaySetupUI();
        if (isVisibleBoard) {
          StockfishEvalBarController.showTerminalResult(status);
        }
        handleGameOver(status, isVisibleBoard);
        return rec;
      }
      if (fromEngine && state.premove && state.playerColor !== 'human' && game.turn === state.playerColor) {
        const queued = state.premove;
        state.premove = null;
        state.premoveSelectedSq = null;
        const legalCands = game.getLegalMoves(queued.fromIdx).filter((m) => m.to === queued.toIdx);
        if (legalCands.length > 0) {
          requestAnimationFrame(() => {
            if (!state.gameActive || state.gameEndedReason || state.engineThinking) return;
            executeBoardMove({ from: queued.fromIdx, to: queued.toIdx, promotion: 'q' }, false, 'play', false);
          });
          return rec;
        }
        if (isVisibleBoard) updateSelectionInDom();
      }
      if (state.playerColor !== 'human' && game.turn !== state.playerColor) {
        triggerEnginePlayMove();
      }
    } else {
      evaluateCurrentMoveInAnalysis();
      startAnalysisStream();
    }

    return rec;
  }

  // ============================================================================
  // 2. ENGINE PLAY, REAL-TIME MULTI-PV STREAMING & MOVE EVALUATION
  // ============================================================================
  function computePlayMovetimeMs() {
    const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
    const effElo = Math.max(800, Math.min(eng.eloMax, state.playElo || 2000));
    const eloFactor = 0.35 + 0.65 * ((effElo - 800) / Math.max(1, eng.eloMax - 800));

    if (state.timeControlBase > 0) {
      const liveTurn = getLivePlayTurn();
      const remSec = liveTurn === 'w' ? state.whiteTime : state.blackTime;
      const baseMs = (remSec * 1000) / 30 + (state.timeControlInc || 0) * 480;
      const scaled = Math.round(baseMs * eloFactor);
      return Math.max(95, Math.min(1300, scaled));
    }
    return Math.round(160 + 990 * eloFactor);
  }

  function syncEloSliderToEngine(keepAtMax = false) {
    const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
    const slider = document.getElementById('eloSlider');
    const valLbl = document.getElementById('eloSliderValue');
    if (slider) {
      slider.max = String(eng.eloMax);
    }
    if (keepAtMax || state.playElo > eng.eloMax) {
      state.playElo = eng.eloMax;
    } else if (state.playElo < 800) {
      state.playElo = 800;
    }
    if (slider) {
      slider.value = String(state.playElo);
    }
    const isMax = state.playElo >= eng.eloMax;
    if (valLbl) {
      valLbl.textContent = isMax ? 'Máx' : String(state.playElo);
    }
    if (el.eloLevelTag) {
      let lvl = 'Novato';
      if (isMax) lvl = 'Fuerza Total';
      else if (state.playElo >= 2700) lvl = 'GM';
      else if (state.playElo >= 2300) lvl = 'Maestro';
      else if (state.playElo >= 1800) lvl = 'Avanzado';
      else if (state.playElo >= 1300) lvl = 'Club';
      el.eloLevelTag.textContent = `• ${lvl}`;
    }
    document.querySelectorAll('#eloPresetsRow .elo-preset-btn').forEach((btn) => {
      const target = btn.dataset.elo === 'max' ? eng.eloMax : parseInt(btn.dataset.elo, 10);
      btn.classList.toggle('active', state.playElo === target);
    });
    syncPlaySetupUI();
  }

  function syncPlaySetupUI() {
    if (!el.playCompactBar || !el.playSetupWrap) return;
    const inProgress = state.activeTab === 'play' && state.gameActive && state.playHistoryFull.length > 0;
    const collapsed = inProgress && !state.playSetupExpanded;
    el.playCompactBar.classList.toggle('visible', inProgress);
    el.playSetupWrap.classList.toggle('collapsed', collapsed);
    const toggleBtn = document.getElementById('btnTogglePlaySetup');
    if (toggleBtn) {
      toggleBtn.textContent = collapsed ? 'Cambiar' : 'Ocultar';
    }
    if (inProgress) {
      const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
      const tcSel = document.getElementById('timeControlSelect');
      const tcLabel = tcSel && tcSel.options[tcSel.selectedIndex] ? tcSel.options[tcSel.selectedIndex].textContent : '10 min';
      if (state.playerColor === 'human') {
        if (el.playCompactEngine) el.playCompactEngine.textContent = '2 Jugadores';
        if (el.playCompactMeta) el.playCompactMeta.textContent = `• ${tcLabel}`;
      } else {
        const eloTxt = state.playElo >= eng.eloMax ? 'Máx' : `${state.playElo} ELO`;
        if (el.playCompactEngine) el.playCompactEngine.textContent = eng.short;
        if (el.playCompactMeta) el.playCompactMeta.textContent = `• ${eloTxt} • ${tcLabel}`;
      }
    }
  }

  function applyBoardPreferencesUI() {
    if (el.boardWrapper) {
      el.boardWrapper.classList.toggle('hide-coords', !state.showCoords);
    }
    const hidePlayEval = state.activeTab === 'play' && !state.immersiveMode && !state.showPlayEvalBar;
    document.body.classList.toggle('hide-play-eval', hidePlayEval);
    const chkEval = document.getElementById('optShowEvalBar');
    const chkAutoQ = document.getElementById('optAutoQueen');
    const chkCoords = document.getElementById('optShowCoords');
    if (chkEval) chkEval.checked = !!state.showPlayEvalBar;
    if (chkAutoQ) chkAutoQ.checked = !!state.autoQueen;
    if (chkCoords) chkCoords.checked = !!state.showCoords;
  }

  function updateEngineThinkingUI() {
    const topBar = document.getElementById('topPlayerBar');
    const botBar = document.getElementById('bottomPlayerBar');
    if (!topBar || !botBar) return;
    const isThinkingInPlay = !!(state.engineThinking && state.activeTab === 'play' && state.gameActive && state.playerColor !== 'human');
    if (!isThinkingInPlay) {
      topBar.classList.remove('thinking');
      botBar.classList.remove('thinking');
      return;
    }
    const engineColor = state.playerColor === 'w' ? 'b' : 'w';
    const topIsBlack = !state.flipped;
    const engineOnTop = (topIsBlack && engineColor === 'b') || (!topIsBlack && engineColor === 'w');
    topBar.classList.toggle('thinking', engineOnTop);
    botBar.classList.toggle('thinking', !engineOnTop);
  }

  async function triggerEnginePlayMove() {
    if (!state.gameActive || state.engineThinking) return;
    const mySession = playSessionSeq;
    state.engineThinking = true;
    updateEngineThinkingUI();
    const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
    const targetElo = engineEloFor(state.playEngineId, state.playElo);
    const targetMovetime = computePlayMovetimeMs();

    if (state.activeTab === 'play') {
      el.modeStatusBadge.textContent = `${eng.short}...`;
      updateImmersiveStatusLabel();
    }

    try {
      const liveSnap = buildLivePlayBoardSnapshot();
      const uciMoves = liveSnap.history.map((m) => m.uci);
      const data = await enginePlay({
        engineId: state.playEngineId,
        fen: liveSnap.initialFen || 'startpos',
        moves: uciMoves,
        movetime: targetMovetime,
        elo: targetElo
      });
      if (mySession !== playSessionSeq) {
        updateEngineThinkingUI();
        return;
      }
      if (data.cancelled) {
        state.engineThinking = false;
        updateEngineThinkingUI();
        return;
      }
      if (!data.bestMove && !liveSnap.getGameStatus().over) {
        throw new Error('No bestMove returned');
      }
      state.engineThinking = false;
      updateEngineThinkingUI();
      if (state.activeTab === 'play') {
        const d = data.lines?.[0]?.depth || 0;
        el.modeStatusBadge.textContent = 'Tu turno';
        el.modeStatusBadge.title = `${data.engineName || eng.name}${d ? ` • Prof. ${d}` : ''} • ELO ${state.playElo >= eng.eloMax ? 'Máx' : state.playElo}`;
        updateImmersiveStatusLabel();
      }

      if (data.bestMove && state.gameActive && getLivePlayTurn() !== state.playerColor) {
        executeBoardMove(data.bestMove, false, 'play', true);
      }
    } catch (err) {
      if (mySession !== playSessionSeq) return;
      state.engineThinking = false;
      updateEngineThinkingUI();
      console.error('Error del motor nativo:', err);
      showToast(`! Error consultando ${eng.short}: ${err.message || 'fallo UCI'}`, 3500);
      if (state.activeTab === 'play') {
        el.modeStatusBadge.textContent = 'Error motor';
        updateImmersiveStatusLabel();
      }
    }
  }

  /**
   * Chess.com-style Stockfish Evaluation Bar Controller (Rules 1–5):
   * 1. On each new FEN: aborts prior calculation (`stop`), loads `position fen <FEN_ACTUAL>`, runs `go depth 18`.
   * 2. Reads real-time UCI `info` lines (`depth`, `score cp <val>` / `score mate <val>`), discarding `depth < lastDepth`.
   * 3. Normalizes to White from FEN turn (`w` -> `scoreBlanco = score`, `b` -> `scoreBlanco = -score`).
   * 4. Computes Chess.com Sigmoid: `porcentajeBlanco = (1 / (1 + 10 ** (-scoreBlanco / 400))) * 100` (or 100%/0% on mate)
   *    and `textoScore` (`+1.4`, `-0.8`, `M3`).
   * 5. Exposes `porcentajeBlanco` and `textoScore` and binds them directly to `#evalBarWhite`, `#evalBottomLabel`, `#evalTopLabel`.
   */
  const StockfishEvalBarController = {
    currentStream: null,
    currentFen: '',
    lastDepth: 0,
    porcentajeBlanco: 50,
    textoScore: '0.0',
    scoreBlanco: 0,
    terminalResult: null,

    // Rule 3 & 4: Normalize score to White from FEN turn and apply Chess.com Sigmoid formula
    calculateFromUciScore(scoreType, rawScore, fen) {
      const fenParts = (fen || START_FEN).trim().split(/\s+/);
      const turno = fenParts[1] === 'b' ? 'b' : 'w';
      const scoreBlanco = turno === 'b' ? -rawScore : rawScore;

      let porcentajeBlanco = 50;
      let textoScore = '0.0';
      let terminalResult = null;

      if (scoreType === 'mate') {
        if (rawScore === 0) {
          const whiteWon = turno === 'b';
          porcentajeBlanco = whiteWon ? 100 : 0;
          textoScore = whiteWon ? '1-0' : '0-1';
          terminalResult = textoScore;
          return { turno, scoreBlanco: whiteWon ? 10000 : -10000, porcentajeBlanco, textoScore, terminalResult };
        }
        porcentajeBlanco = scoreBlanco > 0 ? 100 : 0;
        textoScore = `M${Math.abs(scoreBlanco)}`;
      } else {
        porcentajeBlanco = (1 / (1 + (10 ** (-scoreBlanco / 400)))) * 100;
        const pawns = (scoreBlanco / 100).toFixed(1);
        textoScore = scoreBlanco > 0 ? `+${pawns}` : `${pawns}`;
      }

      return { turno, scoreBlanco, porcentajeBlanco, textoScore, terminalResult };
    },

    // Rule 1 & 2: Lifecycle on every move / new FEN (`stop` -> `position fen <FEN_ACTUAL>` -> `go depth 18`)
    stop() {
      if (this.currentStream) {
        this.currentStream.close();
        this.currentStream = null;
      }
    },

    // Final game result: full bar to the winner (1-0 / 0-1) or 50% on draws (½-½)
    showTerminalResult(status) {
      this.stop();
      this.lastDepth = 999;
      if (status && status.winner === 'w') {
        this.terminalResult = { pct: 100, text: '1-0', cp: 10000 };
        this.applyToBar(100, '1-0', 10000, null, true);
      } else if (status && status.winner === 'b') {
        this.terminalResult = { pct: 0, text: '0-1', cp: -10000 };
        this.applyToBar(0, '0-1', -10000, null, true);
      } else {
        this.terminalResult = { pct: 50, text: '½-½', cp: 0 };
        this.applyToBar(50, '½-½', 0, null, true);
      }
    },

    refreshDisplay() {
      if (this.terminalResult) {
        this.applyToBar(this.terminalResult.pct, this.terminalResult.text, this.terminalResult.cp, null, true);
      } else {
        updateEvalBar(state.currentWhiteCp, state.currentWhiteMate);
      }
    },

    onFenChange(fen, plyIdx = null) {
      const targetFen = (!fen || fen === 'startpos') ? START_FEN : fen.trim();
      this.currentFen = targetFen;
      this.lastDepth = 0;
      this.terminalResult = null;

      // 1. Abort any previous calculation immediately
      this.stop();

      const g = getActiveGame();
      if (g && !state.boardEditorActive) {
        const st = g.getGameStatus();
        if (st.over) {
          this.showTerminalResult(st);
          return;
        }
      }

      // Instant O(64) non-blocking static estimate while native Stockfish SSE arrives (~10ms)
      if (!state.boardEditorActive && g && window.AvalosLocalEngine && window.AvalosLocalEngine.evaluateBoardStatic) {
        const staticCp = window.AvalosLocalEngine.evaluateBoardStatic(g);
        const pct = (1 / (1 + (10 ** (-staticCp / 400)))) * 100;
        const pawns = (staticCp / 100).toFixed(1);
        const txt = staticCp > 0 ? `+${pawns}` : `${pawns}`;
        this.applyToBar(pct, txt, staticCp, null);
        if (plyIdx !== null) {
          getActiveEvalCurve()[plyIdx] = staticCp;
          renderEvalChart();
        }
      }

      // 2. Connect to dedicated Stockfish stream via Tauri Channel (`stop` -> `position fen` -> `go depth 18`)
      if (state.activeTab === 'analysis') return;

      const evalTargetCurve = getActiveEvalCurve();
      let es = null;
      es = startEvalBarStream(
        { fen: targetFen, depth: 18 },
        (msg) => {
          try {
            if (msg.type === 'eval') {
              if (msg.terminalResult) {
                const winner = msg.terminalResult === '1-0' ? 'w' : (msg.terminalResult === '0-1' ? 'b' : null);
                this.showTerminalResult({ over: true, winner, result: msg.terminalResult });
                return;
              }
              if (msg.depth < this.lastDepth) return;
              this.lastDepth = msg.depth;

              const calc = this.calculateFromUciScore(msg.scoreType, msg.rawScore, targetFen);
              if (calc.terminalResult) {
                const winner = calc.terminalResult === '1-0' ? 'w' : 'b';
                this.showTerminalResult({ over: true, winner, result: calc.terminalResult });
                return;
              }
              const whiteMate = msg.scoreType === 'mate' ? calc.scoreBlanco : null;
              this.applyToBar(calc.porcentajeBlanco, calc.textoScore, calc.scoreBlanco, whiteMate);

              if (plyIdx !== null) {
                evalTargetCurve[plyIdx] = msg.whiteCp ?? calc.scoreBlanco;
                renderEvalChart();
              }
            } else if (msg.type === 'done') {
              if (this.currentStream === es) this.currentStream = null;
            }
          } catch (e) {}
        },
        () => {
          if (this.currentStream === es) this.currentStream = null;
        }
      );
      this.currentStream = es;
    },

    // Rule 5: GPU-composited scaleY update with zero layout reflow or getComputedStyle
    applyToBar(porcentajeBlanco, textoScore, scoreBlanco = 0, whiteMate = null, preserveTerminal = false) {
      if (!preserveTerminal) this.terminalResult = null;
      this.porcentajeBlanco = porcentajeBlanco;
      this.textoScore = textoScore;
      this.scoreBlanco = scoreBlanco;
      state.currentWhiteCp = scoreBlanco;
      state.currentWhiteMate = whiteMate;

      const scaleY = Math.max(0, Math.min(1, porcentajeBlanco / 100));
      const whiteAdvantage = scoreBlanco >= 0;

      if (el.evalBarContainer) {
        el.evalBarContainer.classList.toggle('flipped', !!state.flipped);
        el.evalBarContainer.title = `Stockfish Eval: ${textoScore} (${porcentajeBlanco.toFixed(1)}% Blancas)`;
      }
      el.evalBarWhite.style.transform = `scaleY(${scaleY.toFixed(4)})`;

      const topText = state.flipped ? (whiteAdvantage ? textoScore : '') : (whiteAdvantage ? '' : textoScore);
      const botText = state.flipped ? (whiteAdvantage ? '' : textoScore) : (whiteAdvantage ? textoScore : '');
      if (el.evalTopLabel.textContent !== topText) el.evalTopLabel.textContent = topText;
      if (el.evalBottomLabel.textContent !== botText) el.evalBottomLabel.textContent = botText;
    }
  };

  window.AvalosEvalBarController = StockfishEvalBarController;

  function updateLivePlayEval(targetGame = null, targetPly = null) {
    const g = targetGame || getActiveGame();
    const plyIdx = targetPly !== null ? targetPly : g.history.length;
    StockfishEvalBarController.onFenChange(g.toFen(), plyIdx);
  }

  let evalMoveSeq = 0;

  // Evaluates the move that led to the current analysis position sequentially on the same engine
  // (avoids concurrent worker self-cancellation and uses theme-aware contrast colors)
  async function evaluateCurrentMoveInAnalysis() {
    const mySeq = ++evalMoveSeq;
    const ply = state.analysisViewPly;
    if (ply <= 0 || !state.analysisHistoryFull[ply - 1]) {
      el.analysisLastMoveEval.textContent = 'Posición inicial — realiza o escribe una jugada para analizarla.';
      if (state.activeTab === 'analysis') el.moveCoachFeedback.textContent = '';
      return;
    }

    const lastMove = state.analysisHistoryFull[ply - 1];
    const initParts = (state.analysisGame.initialFen || START_FEN).trim().split(/\s+/);
    const startBlackOffset = initParts[1] === 'b' ? 1 : 0;
    const baseMoveNum = parseInt(initParts[5] || '1', 10) || 1;
    const moveNumber = baseMoveNum + Math.floor(((ply - 1) + startBlackOffset) / 2);
    const moveNotation = `${moveNumber}${lastMove.color === 'w' ? '.' : '...'} ${lastMove.san}`;
    el.analysisLastMoveEval.textContent = `Analizando jugada ${moveNotation}...`;

    if (lastMove.isCheckmate) {
      const mateScore = lastMove.color === 'w' ? '1-0' : '0-1';
      el.analysisLastMoveEval.innerHTML = `Jugada <strong>${moveNotation}</strong> (${mateScore}): <span style="color:var(--verdict-best);font-weight:700;">★ ¡Jaque Mate!</span>`;
      if (state.activeTab === 'analysis') {
        el.moveCoachFeedback.style.color = 'var(--verdict-best)';
        el.moveCoachFeedback.textContent = `${moveNotation}: ★ ¡Jaque Mate!`;
      }
      return;
    }

    const movesBefore = state.analysisHistoryFull.slice(0, ply - 1).map((m) => m.uci);
    const movesAfter = state.analysisHistoryFull.slice(0, ply).map((m) => m.uci);
    const baseFen = state.analysisGame.initialFen === START_FEN ? 'startpos' : state.analysisGame.initialFen;
    const engineId = state.analysisEngineId;

    const fetchCoachEval = async (movesArr) => {
      const cacheKey = `${engineId}|${baseFen}|${movesArr.join(' ')}`;
      if (coachEvalCache.has(cacheKey)) {
        return coachEvalCache.get(cacheKey);
      }
      const res = await enginePlay({
        engineId,
        role: 'coach',
        fen: baseFen,
        moves: movesArr,
        movetime: 190
      });
      if (res && !res.cancelled && res.lines && res.lines.length) {
        if (coachEvalCache.size >= 200) {
          const oldest = coachEvalCache.keys().next().value;
          if (oldest !== undefined) coachEvalCache.delete(oldest);
        }
        coachEvalCache.set(cacheKey, res);
      }
      return res;
    };

    try {
      const beforeRes = await fetchCoachEval(movesBefore);
      if (mySeq !== evalMoveSeq || state.activeTab !== 'analysis') return;

      const afterRes = await fetchCoachEval(movesAfter);
      if (mySeq !== evalMoveSeq || state.activeTab !== 'analysis') return;

      const bestBeforeUci = beforeRes.bestMove || '';
      const bestBeforeSan = bestBeforeUci ? formatUciToSanOnPosition(baseFen, movesBefore, bestBeforeUci) : '';
      const cpBefore = beforeRes.lines?.[0]?.whiteCp ?? 0;
      const cpAfter = afterRes.lines?.[0]?.whiteCp ?? 0;
      const mateAfter = afterRes.lines?.[0]?.whiteMate ?? null;
      const sign = lastMove.color === 'w' ? 1 : -1;
      const cpLoss = Math.max(0, (cpBefore - cpAfter) * sign);
      const evalFormatted = (mateAfter !== null && mateAfter !== undefined)
        ? `${mateAfter > 0 ? '+' : '-'}M${Math.abs(mateAfter)}`
        : `${cpAfter >= 0 ? '+' : ''}${(cpAfter / 100).toFixed(2)}`;

      const isKids = state.uiColorScheme === 'kids';
      let verdict = isKids ? '★ ¡Súper jugada!' : '★ Mejor jugada';
      let color = 'var(--verdict-best)';
      if (bestBeforeUci && bestBeforeUci !== lastMove.uci) {
        if (cpLoss <= 20) { verdict = isKids ? '★ ¡Excelente!' : '✓ Excelente'; color = 'var(--verdict-best)'; }
        else if (cpLoss <= 50) { verdict = isKids ? '✓ ¡Muy bien!' : '○ Buena'; color = 'var(--verdict-good)'; }
        else if (cpLoss <= 100) { verdict = isKids ? `★ ¡Casi! Probá ${bestBeforeSan}` : `?! Imprecisión (Mejor era ${bestBeforeSan})`; color = 'var(--verdict-inacc)'; }
        else if (cpLoss <= 210) { verdict = isKids ? `¡Ojo! Era mejor ${bestBeforeSan}` : `? Error (Mejor era ${bestBeforeSan})`; color = 'var(--verdict-mistake)'; }
        else { verdict = isKids ? `¡A practicar! Mejor era ${bestBeforeSan}` : `?? Error Grave (Mejor era ${bestBeforeSan})`; color = 'var(--verdict-blunder)'; }
      }

      el.analysisLastMoveEval.innerHTML = `Jugada <strong>${escapeHtml(moveNotation)}</strong> (${escapeHtml(evalFormatted)}): <span style="color:${color};font-weight:700;">${escapeHtml(verdict)}</span>`;
      if (state.activeTab === 'analysis') {
        el.moveCoachFeedback.style.color = color;
        el.moveCoachFeedback.textContent = `${moveNotation}: ${verdict}`;
      }
    } catch (e) {
      if (mySeq === evalMoveSeq && state.activeTab === 'analysis') {
        el.analysisLastMoveEval.textContent = `Jugada actual: ${moveNotation}`;
      }
    }
  }

  let analysisStreamRaf = 0;

  function startAnalysisStream() {
    if (analysisStreamRaf) {
      cancelAnimationFrame(analysisStreamRaf);
      analysisStreamRaf = 0;
    }
    if (state.analysisStream) {
      state.analysisStream.close();
      state.analysisStream = null;
    }

    const uciMoves = state.analysisHistoryFull.slice(0, state.analysisViewPly).map((m) => m.uci);
    const baseFen = (!state.analysisGame.initialFen || state.analysisGame.initialFen === START_FEN)
      ? 'startpos'
      : state.analysisGame.initialFen;
    const engineId = state.analysisEngineId;
    const engInfo = ENGINE_INFO[engineId] || ENGINE_INFO.stockfish;
    el.analysisEngineStatus.textContent = `${engInfo.short}...`;

    // The analysis engine becomes the single source for the eval bar in this tab
    StockfishEvalBarController.stop();
    let barDepth = 0;
    let pendingLines = null;
    let es = null;

    const flushAnalysisFrame = () => {
      analysisStreamRaf = 0;
      if (state.analysisStream !== es || !pendingLines) return;
      const lines = pendingLines;
      pendingLines = null;
      state.multiPvLines = lines;
      const top = lines[0];
      if ((top.depth || 0) >= barDepth) {
        barDepth = top.depth || 0;
        updateEvalBar(top.whiteCp, top.whiteMate);
      }
      const npsStr = top.nps > 1000000
        ? `${(top.nps / 1000000).toFixed(2)}M nps`
        : `${Math.round(top.nps / 1000)}k nps`;
      el.analysisMetrics.textContent = `D${top.depth} • ${npsStr}`;
      renderMultiPvLines();
      renderArrowsOverlay();
    };

    es = startTauriAnalysisStream(
      { engineId, fen: baseFen, moves: uciMoves, multipv: 3, movetime: 1700 },
      (msg) => {
        try {
          if (msg.lines && msg.lines.length > 0) {
            pendingLines = msg.lines;
            if (!analysisStreamRaf) {
              analysisStreamRaf = requestAnimationFrame(flushAnalysisFrame);
            }
          }
          if (msg.type === 'done') {
            if (pendingLines) {
              if (analysisStreamRaf) {
                cancelAnimationFrame(analysisStreamRaf);
                analysisStreamRaf = 0;
              }
              flushAnalysisFrame();
            }
            el.analysisEngineStatus.textContent = `✓ ${engInfo.short}`;
            if (state.analysisStream === es) state.analysisStream = null;
          }
        } catch (e) {}
      },
      () => {
        if (state.analysisStream !== es) return;
        state.analysisStream = null;
        const localRes = window.AvalosLocalEngine.searchRoot({
          fen: baseFen,
          moves: uciMoves,
          engineId,
          timeLimitMs: 180,
          multiPv: 3
        });
        if (localRes.lines && localRes.lines.length) {
          state.multiPvLines = localRes.lines;
          const top = localRes.lines[0];
          updateEvalBar(top.whiteCp, top.whiteMate);
          el.analysisMetrics.textContent = `D${top.depth} • ${Math.round(top.nps / 1000)}k nps`;
          el.analysisEngineStatus.textContent = `✓ ${engInfo.short}`;
          renderMultiPvLines();
          renderArrowsOverlay();
        }
      }
    );
    state.analysisStream = es;
  }

  const coachEvalCache = new Map();
  const pvSanMemo = new Map();

  function formatPvTokensFromGame(gameObj, pvList, maxPlies = 8) {
    if (!Array.isArray(pvList) || !pvList.length || !gameObj) return [];
    const fen = gameObj.toFen();
    const key = `${fen}|${maxPlies}|${pvList.slice(0, maxPlies).join(' ')}`;
    const cached = pvSanMemo.get(key);
    if (cached) return cached;
    const tokens = typeof gameObj.formatUciPvToSanTokens === 'function'
      ? gameObj.formatUciPvToSanTokens(pvList, maxPlies)
      : pvList.slice(0, maxPlies).map((u) => ({ uci: u, text: u }));
    if (pvSanMemo.size >= 256) {
      const firstKey = pvSanMemo.keys().next().value;
      if (firstKey !== undefined) pvSanMemo.delete(firstKey);
    }
    pvSanMemo.set(key, tokens);
    return tokens;
  }

  function formatPvToSanFromFen(currentFen, pvList, maxPlies = 8) {
    if (!Array.isArray(pvList) || !pvList.length) return '';
    const key = `${currentFen || START_FEN}|${maxPlies}|${pvList.slice(0, maxPlies).join(' ')}`;
    const cached = pvSanMemo.get(key);
    if (cached) return cached.map((t) => t.text).join(' ');
    try {
      const tmp = new window.AvalosChess(currentFen || START_FEN);
      const tokens = formatPvTokensFromGame(tmp, pvList, maxPlies);
      return tokens.length ? tokens.map((t) => t.text).join(' ') : pvList.slice(0, maxPlies).join(' ');
    } catch (e) {
      return pvList.slice(0, maxPlies).join(' ');
    }
  }

  function formatPvToSan(baseFen, priorMoves, pvList, maxPlies = 8) {
    if (!Array.isArray(pvList) || !pvList.length) return '';
    try {
      const tmp = new window.AvalosChess(baseFen === 'startpos' ? START_FEN : baseFen);
      for (const mv of priorMoves) tmp.makeMove(mv);
      return formatPvToSanFromFen(tmp.toFen(), pvList, maxPlies);
    } catch (e) {
      return pvList.slice(0, maxPlies).join(' ');
    }
  }

  let pvRowPool = null;
  let lastMultiPvSig = '';

  function ensurePvRowPool() {
    if (pvRowPool && el.multiPvContainer.children.length === 3) return pvRowPool;
    el.multiPvContainer.innerHTML = '';
    pvRowPool = [];
    for (let i = 0; i < 3; i++) {
      const row = document.createElement('div');
      row.className = 'pv-row';
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      const dot = document.createElement('span');
      dot.className = 'pv-dot';
      dot.style.cssText = 'width:10px;height:10px;border-radius:50%;display:inline-block;flex-shrink:0;';
      const pill = document.createElement('span');
      pill.className = 'pv-eval-pill white-adv';
      const movesWrap = document.createElement('span');
      movesWrap.className = 'pv-moves-text';
      row.append(dot, pill, movesWrap);
      const entry = { row, dot, pill, movesWrap, pvUcis: [], lastTokensKey: '' };
      const triggerFirst = () => {
        if (state.activeTab === 'analysis' && entry.pvUcis[0]) {
          executeBoardMove(entry.pvUcis[0]);
        }
      };
      row.onclick = (ev) => {
        const tokEl = ev.target && ev.target.closest ? ev.target.closest('.pv-move-tok') : null;
        if (tokEl && state.activeTab === 'analysis') {
          ev.stopPropagation();
          const stepIdx = parseInt(tokEl.dataset.step, 10);
          if (Number.isFinite(stepIdx) && stepIdx >= 0) {
            const seq = entry.pvUcis.slice(0, stepIdx + 1);
            for (const uci of seq) {
              if (!executeBoardMove(uci)) break;
            }
            return;
          }
        }
        triggerFirst();
      };
      row.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerFirst();
        }
      };
      el.multiPvContainer.appendChild(row);
      pvRowPool.push(entry);
    }
    return pvRowPool;
  }

  function renderMultiPvLines() {
    const isNeon = state.uiColorScheme === 'neon';
    const isKids = state.uiColorScheme === 'kids';
    const colors = isNeon
      ? ['#facc15', '#38bdf8', '#e879f9']
      : (isKids ? ['#16a34a', '#2563eb', '#f97316'] : ['#81b64c', '#3b82f6', '#f59e0b']);
    const lines = state.multiPvLines.slice(0, 3);
    const sig = `${state.uiColorScheme}|${state.analysisGame.toFen()}|` + lines.map((l) => `${l.whiteCp}:${l.whiteMate ?? ''}:${(l.pv || []).slice(0, 8).join(',')}`).join(';');
    if (sig === lastMultiPvSig && pvRowPool) return;
    lastMultiPvSig = sig;

    const pool = ensurePvRowPool();
    for (let idx = 0; idx < 3; idx++) {
      const entry = pool[idx];
      const line = lines[idx];
      if (!line) {
        entry.row.style.display = 'none';
        entry.pvUcis = [];
        continue;
      }
      entry.row.style.display = '';
      entry.dot.style.background = colors[idx];
      const isWhiteAdv = line.whiteCp >= 0;
      const scoreText = (line.whiteMate !== null && line.whiteMate !== undefined)
        ? `${line.whiteMate > 0 ? '+' : '-'}M${Math.abs(line.whiteMate)}`
        : `${line.whiteCp >= 0 ? '+' : ''}${(line.whiteCp / 100).toFixed(2)}`;
      if (entry.pill.textContent !== scoreText) entry.pill.textContent = scoreText;
      const pillCls = `pv-eval-pill ${isWhiteAdv ? 'white-adv' : 'black-adv'}`;
      if (entry.pill.className !== pillCls) entry.pill.className = pillCls;

      const tokens = formatPvTokensFromGame(state.analysisGame, line.pv || [], 8);
      entry.pvUcis = tokens.map((t) => t.uci);
      const tokKey = tokens.map((t) => t.text).join(' ');
      if (entry.lastTokensKey !== tokKey) {
        entry.lastTokensKey = tokKey;
        const frag = document.createDocumentFragment();
        tokens.forEach((tok, stepIdx) => {
          const sp = document.createElement('span');
          sp.className = 'pv-move-tok';
          sp.dataset.step = String(stepIdx);
          sp.textContent = tok.text;
          sp.title = stepIdx === 0 ? 'Clic para jugar esta jugada' : `Clic para jugar esta línea hasta ${tok.text}`;
          frag.appendChild(sp);
          if (stepIdx < tokens.length - 1) frag.appendChild(document.createTextNode(' '));
        });
        entry.movesWrap.innerHTML = '';
        entry.movesWrap.appendChild(frag);
      }
      entry.row.title = 'Clic en cualquier jugada para reproducir la variante en el tablero';
    }
  }

  let compareSeq = 0;

  function formatUciToSanOnPosition(baseFen, priorMoves, uciMove) {
    if (!uciMove || uciMove.length < 4) return uciMove || '-';
    try {
      const tmp = new window.AvalosChess(baseFen === 'startpos' ? START_FEN : baseFen);
      for (const mv of priorMoves) tmp.makeMove(mv);
      const rec = tmp.makeMove(uciMove);
      return rec ? rec.san : uciMove;
    } catch (e) {
      return uciMove;
    }
  }

  async function compareAllThreeEngines() {
    const myCompareSeq = ++compareSeq;
    el.compare3Container.style.display = 'block';
    el.compare3Grid.innerHTML = `<div style="grid-column:span 2; text-align:center; padding:8px; color:var(--accent-primary); font-weight:700;">${uiIcon('spinner')} Consultando los ${ENGINE_LIST.length} motores...</div>`;

    const uciMoves = state.analysisHistoryFull.slice(0, state.analysisViewPly).map((m) => m.uci);
    const baseFen = (!state.analysisGame.initialFen || state.analysisGame.initialFen === START_FEN)
      ? 'startpos'
      : state.analysisGame.initialFen;

    try {
      const comparisons = await engineCompare({ fen: baseFen, moves: uciMoves, movetime: 750 });
      if (myCompareSeq !== compareSeq) return;
      el.compare3Grid.innerHTML = '';

      for (const comp of comparisons || []) {
        const info = ENGINE_INFO[comp.engineId] || ENGINE_INFO.stockfish;
        const top = (comp.lines && comp.lines[0]) || { whiteCp: 0, whiteMate: null, depth: 1, pv: [] };
        let scoreStr;
        if (top.whiteMate !== null && top.whiteMate !== undefined) {
          const mateSide = top.whiteMate > 0 ? 'Blancas' : 'Negras';
          const signTxt = top.whiteMate > 0 ? '+' : '-';
          scoreStr = `${signTxt}M${Math.abs(top.whiteMate)} (${mateSide})`;
        } else {
          scoreStr = `${top.whiteCp >= 0 ? '+' : ''}${(top.whiteCp / 100).toFixed(2)}`;
        }
        const bestSan = formatUciToSanOnPosition(baseFen, uciMoves, comp.bestMove);
        const pvSan = formatPvToSan(baseFen, uciMoves, top.pv || [], 5);

        const card = document.createElement('div');
        card.className = 'compare-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.style.borderTop = `3px solid ${info.color}`;
        card.title = comp.bestMove ? `Haz clic para jugar ${bestSan} en el tablero de análisis` : '';
        card.innerHTML = `
          <div style="font-weight:800; color:var(--text-strong); display:flex; justify-content:space-between; gap:4px;">
            <span>${escapeHtml(info.short)}</span>
            <span class="compare-card-score" style="color:${info.color};">${escapeHtml(scoreStr)}</span>
          </div>
          <div style="margin-top:3px; font-size:10.5px; color:var(--text-secondary);">
            Mejor: <strong style="color:var(--text-strong);">${escapeHtml(bestSan)}</strong> (Prof. ${top.depth})
          </div>
          <div style="margin-top:2px; font-family:monospace; font-size:10px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${escapeHtml(pvSan)}
          </div>
        `;
        if (comp.bestMove) {
          const playComp = () => {
            if (state.activeTab === 'analysis') executeBoardMove(comp.bestMove);
          };
          card.onclick = playComp;
          card.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playComp(); } };
        }
        el.compare3Grid.appendChild(card);
      }
    } catch (e) {
      if (myCompareSeq === compareSeq) {
        el.compare3Grid.innerHTML = `<div style="grid-column:span 2; color:var(--accent-red);">Error al comparar motores</div>`;
      }
    }
  }

  // ============================================================================
  // 3. EXACT GAME-TO-ANALYSIS SYNC & CUSTOM MOVE / FEN / PGN INPUT
  // ============================================================================
  function resetCompareGrid() {
    compareSeq++;
    if (el.compare3Container) el.compare3Container.style.display = 'none';
    if (el.compare3Grid) el.compare3Grid.innerHTML = '';
  }

  function syncPlayGameToAnalysis(targetPly = null) {
    resetPendingReviewState();
    state.clockPaused = true;
    state.analysisDetached = false;
    state.analysisModifiedByUser = false;
    state.loadedDbGameMeta = null;
    state.currentDbGameId = null;
    state.currentReview = null;
    state.boardEditorActive = false;
    resetCompareGrid();
    document.getElementById('boardEditorPanel')?.classList.remove('open');

    const sourceMoves = state.playHistoryFull;
    const plyToCopy = targetPly !== null ? targetPly : state.playViewPly;
    if (targetPly !== null && targetPly !== state.playHistoryFull.length) {
      state.analysisModifiedByUser = true;
    }

    state.analysisGame.reset(state.playGame.initialFen || START_FEN);
    for (let i = 0; i < sourceMoves.length; i++) {
      state.analysisGame.makeMove(sourceMoves[i].uci);
    }
    state.analysisHistoryFull = [...state.analysisGame.history];

    // Position the analysis board at the exact targetPly
    state.analysisGame.reset(state.playGame.initialFen || START_FEN);
    for (let i = 0; i < plyToCopy; i++) {
      state.analysisGame.makeMove(sourceMoves[i].uci);
    }
    state.analysisViewPly = plyToCopy;

    if (plyToCopy > 0 && state.analysisHistoryFull[plyToCopy - 1]) {
      el.analysisCustomInput.value = state.analysisHistoryFull[plyToCopy - 1].san;
    } else {
      el.analysisCustomInput.value = '';
    }

    if (state.analysisEngineId === state.playEngineId) {
      state.analysisEngineId = state.playEngineId === 'stockfish' ? defaultSecondaryEngineId() : 'stockfish';
      updateAnalysisEnginePillUI();
    }

    el.returnToGameBanner.style.display = 'flex';
    el.analysisSyncLabel.textContent = `Partida sincronizada (${plyToCopy} ${plyToCopy === 1 ? 'jugada' : 'jugadas'})`;
  }

  function jumpToSimultaneousAnalysis(targetPly = null) {
    syncPlayGameToAnalysis(targetPly);
    switchTab('analysis', true);
  }

  function startNewCleanAnalysis() {
    resetPendingReviewState();
    state.analysisDetached = true;
    state.analysisModifiedByUser = true;
    state.loadedDbGameMeta = null;
    state.currentDbGameId = null;
    state.currentReview = null;
    state.analysisEvalCurve = [20];
    state.boardEditorActive = false;
    resetCompareGrid();
    document.getElementById('boardEditorPanel')?.classList.remove('open');
    state.analysisGame.reset(START_FEN);
    state.analysisHistoryFull = [];
    state.analysisViewPly = 0;
    state.multiPvLines = [];
    el.analysisCustomInput.value = '';
    el.moveCoachFeedback.textContent = '';
    const isTouchOrStacked = !!(window.matchMedia?.('(pointer: coarse)').matches || document.documentElement.dataset.layout === 'stacked');
    if (!isTouchOrStacked && el.analysisCustomInput.focus) {
      try {
        el.analysisCustomInput.focus({ preventScroll: true });
      } catch (e) {
        el.analysisCustomInput.focus();
      }
    }
    el.analysisSyncLabel.textContent = 'Modo Análisis Libre (Independiente)';
    el.analysisLastMoveEval.textContent = 'Mueve piezas libremente en el tablero, usa "Acomodar Piezas" o pega FEN/PGN.';
    el.returnToGameBanner.style.display = 'flex';
    renderBoard();
    renderMoveSheet();
    renderEvalChart();
    startAnalysisStream();
  }

  function applyCustomAnalysisInput() {
    const raw = el.analysisCustomInput.value.trim();
    if (!raw) return;

    state.analysisDetached = true;

    // 1. Check if it's a FEN string (supports full 6-field and short 2-field FENs)
    if (!raw.startsWith('[') && raw.includes('/') && /\s+[wb](\s|$)/i.test(raw)) {
      const testGame = new window.AvalosChess(raw);
      const v = testGame.validateCustomPosition ? testGame.validateCustomPosition() : { ok: true };
      if (!v.ok) {
        showToast(`! ${v.error}`, 3400);
        return;
      }
      resetPendingReviewState();
      resetCompareGrid();
      state.boardEditorActive = false;
      document.getElementById('boardEditorPanel')?.classList.remove('open');
      state.currentReview = null;
      state.currentDbGameId = null;
      state.loadedDbGameMeta = null;
      state.analysisEvalCurve = [20];
      el.moveCoachFeedback.textContent = '';
      state.analysisGame.reset(raw);
      state.analysisHistoryFull = [];
      state.analysisViewPly = 0;
      state.analysisModifiedByUser = true;
      el.analysisSyncLabel.textContent = 'Posición FEN Cargada';
      el.analysisLastMoveEval.textContent = 'Analizando posición FEN personalizada...';
      renderBoard();
      renderMoveSheet();
      renderEvalChart();
      startAnalysisStream();
      showToast('Posición FEN cargada');
      return;
    }

    // 2. Try playing as a single move (SAN or UCI) on the current analysis board first!
    const singleToken = !raw.includes(' ') && !raw.includes('\n');
    if (singleToken) {
      const moved = executeBoardMove(raw);
      if (moved) {
        resetPendingReviewState();
        return;
      }
    }

    // 3. If full PGN with headers (including optional [FEN "..."]), use loadPgn directly
    if (raw.includes('[') && raw.includes(']')) {
      const tmpPgn = new window.AvalosChess();
      const loaded = tmpPgn.loadPgn(raw);
      if (!loaded) {
        showToast('! No se pudieron leer jugadas válidas en ese PGN', 3000);
        return;
      }
      resetPendingReviewState();
      resetCompareGrid();
      state.boardEditorActive = false;
      document.getElementById('boardEditorPanel')?.classList.remove('open');
      state.currentReview = null;
      state.currentDbGameId = null;
      state.loadedDbGameMeta = null;
      state.analysisEvalCurve = [20];
      el.moveCoachFeedback.textContent = '';
      state.analysisGame = tmpPgn;
      state.analysisHistoryFull = [...state.analysisGame.history];
      state.analysisViewPly = state.analysisHistoryFull.length;
      state.analysisModifiedByUser = true;
      renderBoard();
      renderMoveSheet();
      renderEvalChart();
      evaluateCurrentMoveInAnalysis();
      startAnalysisStream();
      showToast(`✓ PGN cargado (${state.analysisHistoryFull.length} medios movimientos)`);
      return;
    }

    // 4. Otherwise parse as a sequence of moves from current position (or initial position)
    let body = raw
      .replace(/\{[\s\S]*?\}/g, ' ')
      .replace(/;[^\n]*/g, ' ');
    while (/\([^()]*\)/.test(body)) {
      body = body.replace(/\([^()]*\)/g, ' ');
    }
    body = body
      .replace(/\$\d+/g, ' ')
      .replace(/\d+\.(\.\.)?/g, ' ')
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ');
    const tokens = body.trim().split(/\s+/).filter(Boolean);

    if (tokens.length > 0) {
      let appliedCount = 0;
      const tryCurrent = state.analysisGame.makeMove(tokens[0]);
      if (tryCurrent) {
        appliedCount = 1;
        for (let i = 1; i < tokens.length; i++) {
          if (!state.analysisGame.makeMove(tokens[i])) break;
          appliedCount++;
        }
      } else {
        const fresh = new window.AvalosChess(START_FEN);
        for (const tok of tokens) {
          if (!fresh.makeMove(tok)) break;
          appliedCount++;
        }
        if (appliedCount > 0) {
          state.analysisGame = fresh;
        }
      }
      if (appliedCount === 0) {
        showToast('! Jugada, FEN o PGN no reconocido en esta posición', 3000);
        return;
      }
      resetPendingReviewState();
      resetCompareGrid();
      state.boardEditorActive = false;
      document.getElementById('boardEditorPanel')?.classList.remove('open');
      state.currentReview = null;
      state.currentDbGameId = null;
      state.loadedDbGameMeta = null;
      state.analysisEvalCurve = [20];
      el.moveCoachFeedback.textContent = '';
      state.analysisModifiedByUser = true;
      state.analysisHistoryFull = [...state.analysisGame.history];
      state.analysisViewPly = state.analysisHistoryFull.length;
      renderBoard();
      renderMoveSheet();
      renderEvalChart();
      evaluateCurrentMoveInAnalysis();
      startAnalysisStream();
    } else {
      showToast('! Ingresa una jugada válida (ej: Nf3), PGN o código FEN', 2800);
    }
  }

  function renderEditorPalette() {
    const whiteRow = document.getElementById('editorPaletteWhite');
    const blackRow = document.getElementById('editorPaletteBlack');
    if (!whiteRow || !blackRow) return;

    const pieces = ['k', 'q', 'r', 'b', 'n', 'p'];
    const names = { k: 'Rey', q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo', p: 'Peón' };

    const buildRow = (container, color, extraTool) => {
      container.innerHTML = '';
      for (const pType of pieces) {
        const btn = document.createElement('button');
        const isSelected =
          state.editorTool.mode === 'piece' &&
          state.editorTool.color === color &&
          state.editorTool.type === pType;
        btn.className = `palette-piece-btn ${isSelected ? 'active-tool' : ''}`;
        btn.title = `Colocar ${names[pType]} ${color === 'w' ? 'Blanco' : 'Negro'}`;
        btn.innerHTML = window.AvalosPieces.getPieceSvg(state.pieceTheme, color, pType);
        btn.onclick = () => {
          state.editorTool = { mode: 'piece', color, type: pType };
          state.selectedSq = null;
          renderEditorPalette();
        };
        container.appendChild(btn);
      }

      const extBtn = document.createElement('button');
      const isExtSelected = state.editorTool.mode === extraTool.mode;
      extBtn.className = `palette-piece-btn ${isExtSelected ? 'active-tool' : ''}`;
      extBtn.title = extraTool.title;
      extBtn.innerHTML = extraTool.label;
      extBtn.onclick = () => {
        state.editorTool = { mode: extraTool.mode };
        state.selectedSq = null;
        renderEditorPalette();
      };
      container.appendChild(extBtn);
    };

    buildRow(whiteRow, 'w', { mode: 'move', label: `${uiIcon('move')} Mover`, title: 'Mover piezas ya puestas en el tablero' });
    buildRow(blackRow, 'b', { mode: 'erase', label: `${uiIcon('trash')} Borrar`, title: 'Borrar casilla (o clic derecho sobre el tablero)' });

    const btnW = document.getElementById('btnEditorTurnW');
    const btnB = document.getElementById('btnEditorTurnB');
    if (btnW && btnB) {
      btnW.classList.toggle('active-turn-choice', state.editorTurn === 'w');
      btnB.classList.toggle('active-turn-choice', state.editorTurn === 'b');
    }
  }

  function openBoardEditor() {
    if (state.analysisStream) {
      state.analysisStream.close();
      state.analysisStream = null;
    }
    state.boardEditorActive = true;
    state.analysisDetached = true;
    state.selectedSq = null;
    state.legalForSelected = [];
    state.editorTurn = state.analysisGame.turn || 'w';
    document.getElementById('boardEditorPanel')?.classList.add('open');
    el.returnToGameBanner.style.display = 'flex';
    el.analysisSyncLabel.textContent = 'Editor de Tablero';
    el.analysisLastMoveEval.textContent = 'Clic: colocar • Clic der.: borrar';
    renderEditorPalette();
    syncEditorFenPreview();
    renderBoard();
  }

  function finishBoardEditorAndAnalyze() {
    const g = state.analysisGame;
    syncEditorFenPreview();
    if (g.validateCustomPosition) {
      const check = g.validateCustomPosition();
      if (!check.ok) {
        showToast(`! ${check.error}`, 3600);
        return false;
      }
    }

    const customFen = g.toFen();
    resetPendingReviewState();
    resetCompareGrid();
    state.boardEditorActive = false;
    state.adoptAnalysisIntoPlay = true;
    state.loadedDbGameMeta = null;
    state.currentDbGameId = null;
    state.currentReview = null;
    state.analysisEvalCurve = [20];
    el.moveCoachFeedback.textContent = '';
    state.selectedSq = null;
    state.legalForSelected = [];
    document.getElementById('boardEditorPanel')?.classList.remove('open');

    state.analysisGame.reset(customFen);
    state.analysisHistoryFull = [];
    state.analysisViewPly = 0;

    el.returnToGameBanner.style.display = 'flex';
    el.analysisSyncLabel.textContent = `FEN (${state.editorTurn === 'w' ? 'Blancas' : 'Negras'})`;
    el.analysisLastMoveEval.textContent = 'Analizando...';

    renderBoard();
    renderMoveSheet();
    renderEvalChart();
    startAnalysisStream();
    return true;
  }

  function updateAnalysisEnginePillUI() {
    document.querySelectorAll('#analysisEnginePills button').forEach((btn) => {
      const isSel = btn.dataset.engine === state.analysisEngineId;
      btn.classList.toggle('active-engine-pill', isSel);
    });
  }

  // ============================================================================
  // 4. EVAL BAR (DYNAMIC WIN PROBABILITY %), MOVE SHEET, ADVANTAGE GRAPH & CLOCKS
  // ============================================================================
  function updateEvalBar(whiteCp, whiteMate = null) {
    const scoreBlanco = Number.isFinite(whiteCp) ? whiteCp : 0;
    let porcentajeBlanco = 50;
    let textoScore = '0.0';

    if (whiteMate !== null && whiteMate !== undefined) {
      porcentajeBlanco = whiteMate > 0 ? 100 : (whiteMate < 0 ? 0 : 50);
      textoScore = `M${Math.abs(whiteMate)}`;
    } else {
      // Exact Chess.com Sigmoid Formula: porcentajeBlanco = (1 / (1 + 10 ** (-scoreBlanco / 400))) * 100
      porcentajeBlanco = (1 / (1 + (10 ** (-scoreBlanco / 400)))) * 100;
      const pawns = (scoreBlanco / 100).toFixed(1);
      textoScore = scoreBlanco > 0 ? `+${pawns}` : `${pawns}`;
    }

    StockfishEvalBarController.applyToBar(porcentajeBlanco, textoScore, scoreBlanco, whiteMate);
  }

  let lastMoveSheetSig = '';
  let lastMoveSheetMeta = null;
  let moveSheetCellByPly = new Map();
  let lastActiveMoveCell = null;
  let moveSheetScrollRaf = 0;

  function scrollMoveCellIntoView(activeCell, activePly) {
    if (moveSheetScrollRaf) cancelAnimationFrame(moveSheetScrollRaf);
    moveSheetScrollRaf = requestAnimationFrame(() => {
      moveSheetScrollRaf = 0;
      const sheet = el.moveSheet;
      if (!sheet) return;
      if (activeCell && activeCell.offsetParent) {
        const cellTop = activeCell.offsetTop;
        const cellBottom = cellTop + activeCell.offsetHeight;
        const viewTop = sheet.scrollTop;
        const viewBottom = viewTop + sheet.clientHeight;
        if (cellTop < viewTop) {
          sheet.scrollTop = Math.max(0, cellTop - 4);
        } else if (cellBottom > viewBottom) {
          sheet.scrollTop = cellBottom - sheet.clientHeight + 4;
        }
      } else if (activePly === 0) {
        sheet.scrollTop = 0;
      } else {
        sheet.scrollTop = sheet.scrollHeight;
      }
    });
  }

  function renderMoveSheet() {
    const history = getActiveHistory();
    const activePly = getActiveViewPly();
    const game = getActiveGame();
    const activeRev = getActiveReview();
    const lastUci = history.length ? history[history.length - 1].uci : '';
    const firstUci = history.length ? history[0].uci : '';
    const revSig = activeRev && activeRev.moves ? `${activeRev.moves.length}:${activeRev.whiteAccuracy}:${activeRev.blackAccuracy}` : '';
    const baseCtxSig = `${state.activeTab}|${game.initialFen || ''}|${firstUci}|${revSig}`;
    const sheetSig = `${baseCtxSig}|${history.length}|${lastUci}`;

    // O(1) fast path 1: only activePly changed (stepping ←/→)
    if (sheetSig === lastMoveSheetSig && history.length > 0 && moveSheetCellByPly.size > 0) {
      const nextCell = moveSheetCellByPly.get(activePly) || null;
      if (lastActiveMoveCell !== nextCell) {
        if (lastActiveMoveCell) lastActiveMoveCell.classList.remove('active-ply');
        if (nextCell) nextCell.classList.add('active-ply');
        lastActiveMoveCell = nextCell;
      }
      scrollMoveCellIntoView(nextCell, activePly);
      return;
    }

    // O(1) fast path 2: exactly 1 new ply appended to the same game (no review change)
    if (
      lastMoveSheetMeta &&
      !revSig &&
      lastMoveSheetMeta.baseCtxSig === baseCtxSig &&
      history.length === lastMoveSheetMeta.len + 1 &&
      history.length > 1 &&
      lastMoveSheetMeta.lastRow
    ) {
      const newIdx = history.length - 1;
      const newMove = history[newIdx];
      const newPly = history.length;
      const needsBlackCell = lastMoveSheetMeta.expectBlack;
      let targetCell;
      if (needsBlackCell && lastMoveSheetMeta.lastBlackCell) {
        const bCell = lastMoveSheetMeta.lastBlackCell;
        bCell.textContent = '';
        const sp = document.createElement('span');
        sp.textContent = newMove.san;
        bCell.appendChild(sp);
        bCell.onclick = () => goToPly(newPly);
        if (lastMoveSheetMeta.lastJumpBtn) {
          lastMoveSheetMeta.lastJumpBtn.onclick = (e) => {
            e.stopPropagation();
            if (state.activeTab === 'play') jumpToSimultaneousAnalysis(newPly);
            else goToPly(newPly);
          };
        }
        targetCell = bCell;
        lastMoveSheetMeta.expectBlack = false;
      } else {
        const moveNum = ++lastMoveSheetMeta.lastMoveNum;
        const row = document.createElement('div');
        row.className = 'move-pair-row';
        const numSpan = document.createElement('span');
        numSpan.className = 'move-num';
        numSpan.textContent = `${moveNum}.`;
        const wCell = document.createElement('div');
        wCell.className = 'ply-cell';
        const sp = document.createElement('span');
        sp.textContent = newMove.san;
        wCell.appendChild(sp);
        wCell.onclick = () => goToPly(newPly);
        const bCell = document.createElement('div');
        bCell.className = 'ply-cell';
        const jumpBtn = document.createElement('button');
        jumpBtn.className = 'row-analyze-btn';
        jumpBtn.title = 'Analizar esta jugada en simultáneo con otro motor';
        jumpBtn.innerHTML = uiIcon('bolt');
        jumpBtn.onclick = (e) => {
          e.stopPropagation();
          if (state.activeTab === 'play') jumpToSimultaneousAnalysis(newPly);
          else goToPly(newPly);
        };
        row.append(numSpan, wCell, bCell, jumpBtn);
        el.moveSheet.appendChild(row);
        lastMoveSheetMeta.lastRow = row;
        lastMoveSheetMeta.lastBlackCell = bCell;
        lastMoveSheetMeta.lastJumpBtn = jumpBtn;
        lastMoveSheetMeta.expectBlack = true;
        targetCell = wCell;
      }
      moveSheetCellByPly.set(newPly, targetCell);
      if (lastActiveMoveCell) lastActiveMoveCell.classList.remove('active-ply');
      const activeCell = moveSheetCellByPly.get(activePly) || targetCell;
      if (activeCell) activeCell.classList.add('active-ply');
      lastActiveMoveCell = activeCell;
      lastMoveSheetMeta.len = history.length;
      lastMoveSheetSig = sheetSig;
      scrollMoveCellIntoView(activeCell, activePly);
      return;
    }

    lastMoveSheetSig = sheetSig;
    lastMoveSheetMeta = null;
    moveSheetCellByPly = new Map();
    lastActiveMoveCell = null;

    if (!history.length) {
      el.moveSheet.innerHTML = `<div class="move-sheet-empty"><div>Mueve una pieza</div></div>`;
      return;
    }

    const initParts = (game.initialFen || START_FEN).trim().split(/\s+/);
    const startBlack = initParts[1] === 'b';
    const baseMoveNum = parseInt(initParts[5] || '1', 10) || 1;

    const buildBadge = (idx) => {
      const rev = activeRev && activeRev.moves ? activeRev.moves[idx] : null;
      if (!rev || !rev.classification) return '';
      const bg = safeHexColor(rev.classification.color);
      const lbl = escapeHtml(rev.classification.label || '');
      const sym = escapeHtml(rev.classification.symbol || '');
      return `<span class="ply-badge" style="background:${bg}" title="${lbl}">${sym}</span>`;
    };

    const frag = document.createDocumentFragment();
    let idx = 0;
    let moveNum = baseMoveNum;
    let lastRow = null;
    let lastBlackCell = null;
    let lastJumpBtn = null;
    let lastHadBlack = false;
    while (idx < history.length) {
      const row = document.createElement('div');
      row.className = 'move-pair-row';

      const wIdx = (idx === 0 && startBlack) ? -1 : idx;
      const wMove = wIdx >= 0 ? history[wIdx] : null;
      if (wIdx >= 0) idx++;

      const bIdx = idx < history.length ? idx : -1;
      const bMove = bIdx >= 0 ? history[bIdx] : null;
      if (bIdx >= 0) idx++;

      const numSpan = document.createElement('span');
      numSpan.className = 'move-num';
      numSpan.textContent = `${moveNum}.`;

      const wCell = document.createElement('div');
      const isWActive = wIdx >= 0 && activePly === wIdx + 1;
      wCell.className = isWActive ? 'ply-cell active-ply' : 'ply-cell';
      if (wMove) {
        wCell.innerHTML = `<span>${wMove.san}</span>${buildBadge(wIdx)}`;
        const plyTargetW = wIdx + 1;
        wCell.onclick = () => goToPly(plyTargetW);
        moveSheetCellByPly.set(plyTargetW, wCell);
        if (isWActive) lastActiveMoveCell = wCell;
      } else {
        wCell.innerHTML = '<span style="color:var(--text-muted);">...</span>';
      }

      const bCell = document.createElement('div');
      const isBActive = bIdx >= 0 && activePly === bIdx + 1;
      bCell.className = isBActive ? 'ply-cell active-ply' : 'ply-cell';
      if (bMove) {
        bCell.innerHTML = `<span>${bMove.san}</span>${buildBadge(bIdx)}`;
        const plyTargetB = bIdx + 1;
        bCell.onclick = () => goToPly(plyTargetB);
        moveSheetCellByPly.set(plyTargetB, bCell);
        if (isBActive) lastActiveMoveCell = bCell;
      }

      const jumpBtn = document.createElement('button');
      jumpBtn.className = 'row-analyze-btn';
      jumpBtn.title = 'Analizar esta jugada en simultáneo con otro motor';
      jumpBtn.innerHTML = uiIcon('bolt');
      const targetPly = bIdx >= 0 ? bIdx + 1 : wIdx + 1;
      jumpBtn.onclick = (e) => {
        e.stopPropagation();
        if (state.activeTab === 'play') {
          jumpToSimultaneousAnalysis(targetPly);
        } else {
          goToPly(targetPly);
        }
      };

      row.appendChild(numSpan);
      row.appendChild(wCell);
      row.appendChild(bCell);
      row.appendChild(jumpBtn);
      frag.appendChild(row);
      lastRow = row;
      lastBlackCell = bCell;
      lastJumpBtn = jumpBtn;
      lastHadBlack = bIdx >= 0;
      moveNum++;
    }

    el.moveSheet.innerHTML = '';
    el.moveSheet.appendChild(frag);
    lastMoveSheetMeta = {
      baseCtxSig,
      len: history.length,
      lastRow,
      lastBlackCell,
      lastJumpBtn,
      lastMoveNum: moveNum - 1,
      expectBlack: !lastHadBlack
    };
    scrollMoveCellIntoView(lastActiveMoveCell, activePly);
  }

  let evalChartDom = null;
  let evalChartPts = [];
  let evalChartCurveSig = '';

  function ensureEvalChartDom() {
    if (evalChartDom) return evalChartDom;
    const ns = 'http://www.w3.org/2000/svg';
    const w = 400;
    const h = 66;
    const midY = h / 2;
    const mk = (tag, attrs) => {
      const node = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    };
    const bg = mk('rect', { x: 0, y: 0, width: w, height: h, fill: 'var(--bg-panel-sub)' });
    const mid = mk('line', { x1: 0, y1: midY, x2: w, y2: midY, stroke: 'var(--border-strong)', 'stroke-dasharray': '3,3', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' });
    const poly = mk('polygon', { points: '', fill: 'var(--accent-soft)' });
    const line = mk('polyline', { points: '', fill: 'none', stroke: 'var(--accent-primary)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
    const cursorLine = mk('line', { x1: 0, y1: 0, x2: 0, y2: h, stroke: 'var(--accent-blue)', 'stroke-width': 1.6, 'stroke-opacity': 0.85, 'vector-effect': 'non-scaling-stroke' });
    const cursorDot = mk('circle', { cx: 0, cy: midY, r: 3.2, fill: 'var(--accent-primary)', stroke: 'var(--bg-panel)', 'stroke-width': 1.2 });

    el.evalChartSvg.innerHTML = '';
    el.evalChartSvg.append(bg, mid, poly, line, cursorLine, cursorDot);
    el.evalChartSvg.onclick = (ev) => {
      if (evalChartPts.length < 2) return;
      const rect = el.evalChartSvg.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const ply = Math.round(ratio * (evalChartPts.length - 1));
      goToPly(ply);
    };
    evalChartDom = { poly, line, cursorLine, cursorDot };
    return evalChartDom;
  }

  function renderEvalChart() {
    const dom = ensureEvalChartDom();
    const activeRev = getActiveReview();
    const rawCurve = activeRev && activeRev.moves
      ? [20, ...activeRev.moves.map((m) => m.whiteCp)]
      : getActiveEvalCurve().slice(0, getActiveHistory().length + 1);

    const curve = [];
    let lastValidCp = 20;
    for (let i = 0; i < (rawCurve ? rawCurve.length : 0); i++) {
      const val = rawCurve[i];
      if (Number.isFinite(val)) lastValidCp = val;
      curve.push(lastValidCp);
    }

    const w = 400;
    const h = 66;
    const midY = h / 2;

    if (curve.length < 2) {
      evalChartPts = [];
      evalChartCurveSig = '';
      dom.poly.setAttribute('points', '');
      dom.line.setAttribute('points', '');
      dom.cursorLine.style.display = 'none';
      dom.cursorDot.style.display = 'none';
      return;
    }

    const curveSig = curve.join(',');
    if (curveSig !== evalChartCurveSig) {
      evalChartCurveSig = curveSig;
      evalChartPts = curve.map((cp, idx) => {
        const x = (idx / Math.max(1, curve.length - 1)) * w;
        const clamped = Math.max(-700, Math.min(700, cp));
        const y = midY - (clamped / 700) * (midY - 5);
        return { x, y };
      });
      const coords = evalChartPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      dom.poly.setAttribute('points', `0,${midY} ${coords.join(' ')} ${w},${midY}`);
      dom.line.setAttribute('points', coords.join(' '));
    }

    const activePly = getActiveViewPly();
    const cursorIdx = Math.min(activePly, evalChartPts.length - 1);
    const pt = evalChartPts[cursorIdx];
    const cxStr = (pt ? pt.x : 0).toFixed(1);
    const cyStr = (pt ? pt.y : midY).toFixed(1);
    dom.cursorLine.style.display = '';
    dom.cursorDot.style.display = '';
    dom.cursorLine.setAttribute('x1', cxStr);
    dom.cursorLine.setAttribute('x2', cxStr);
    dom.cursorDot.setAttribute('cx', cxStr);
    dom.cursorDot.setAttribute('cy', cyStr);
  }

  let plyEngineDebounceTimer = null;

  function syncReturnToLiveIndicator() {
    const btnLast = document.getElementById('btnLastMove');
    const isBehindLive = state.activeTab === 'play' && state.gameActive && state.playViewPly < state.playHistoryFull.length;
    if (btnLast) {
      btnLast.classList.toggle('return-live-pulse', isBehindLive);
      btnLast.title = isBehindLive ? 'Volver a la posición en vivo (↓)' : 'Final (↓)';
    }
    if (el.behindLiveBanner) {
      el.behindLiveBanner.classList.toggle('visible', isBehindLive);
      if (isBehindLive && el.behindLiveText) {
        el.behindLiveText.textContent = `Viendo jugada ${state.playViewPly} / ${state.playHistoryFull.length}`;
      }
    }
  }

  function goToPly(targetPly) {
    cancelActiveDrag();
    const isPlay = state.activeTab === 'play';
    const history = getActiveHistory();
    const prevPly = getActiveViewPly();
    const clamped = Math.max(0, Math.min(history.length, targetPly));
    if (clamped === prevPly && state.selectedSq === null) return;

    const game = getActiveGame();
    // O(1) incremental step when scrubbing ±1 ply; full replay only on arbitrary jumps
    if (clamped === prevPly + 1 && history[prevPly] && game.history.length === prevPly) {
      game.makeMove(history[prevPly].uci);
    } else if (clamped === prevPly - 1 && game.history.length === prevPly) {
      game.undoMove();
    } else {
      game.reset(game.initialFen || START_FEN);
      for (let i = 0; i < clamped; i++) {
        game.makeMove(history[i].uci);
      }
    }

    if (clamped === prevPly + 1 && history[clamped - 1]) {
      const m = history[clamped - 1];
      let extraSlide = null;
      if (m.isCastle) {
        const rankBase = Math.floor(m.to / 8) * 8;
        if (m.to - m.from === 2) extraSlide = { fromIdx: rankBase + 7, toIdx: rankBase + 5 };
        else if (m.from - m.to === 2) extraSlide = { fromIdx: rankBase, toIdx: rankBase + 3 };
      }
      state.pendingSlideAnimation = { fromIdx: m.from, toIdx: m.to, isDrop: false, extraSlide };
    } else if (clamped === prevPly - 1 && history[prevPly - 1]) {
      const m = history[prevPly - 1];
      let extraSlide = null;
      if (m.isCastle) {
        const rankBase = Math.floor(m.to / 8) * 8;
        if (m.to - m.from === 2) extraSlide = { fromIdx: rankBase + 5, toIdx: rankBase + 7 };
        else if (m.from - m.to === 2) extraSlide = { fromIdx: rankBase + 3, toIdx: rankBase };
      }
      state.pendingSlideAnimation = { fromIdx: m.to, toIdx: m.from, isDrop: false, extraSlide };
    }

    if (plyEngineDebounceTimer) {
      clearTimeout(plyEngineDebounceTimer);
      plyEngineDebounceTimer = null;
    }

    if (isPlay) {
      state.playViewPly = clamped;
    } else {
      compareSeq++;
      state.analysisViewPly = clamped;
      if (state.activeTab === 'analysis') {
        state.analysisModifiedByUser = true;
      }
    }

    const activeRev = getActiveReview();
    if (activeRev && activeRev.moves && clamped > 0) {
      const rm = activeRev.moves[clamped - 1];
      if (rm) {
        StockfishEvalBarController.stop();
        updateEvalBar(rm.whiteCp, rm.whiteMate);
        const verdictVarMap = {
          brilliant: 'var(--accent-cyan)',
          great: 'var(--accent-primary)',
          best: 'var(--verdict-best)',
          excellent: 'var(--verdict-best)',
          good: 'var(--verdict-good)',
          book: 'var(--text-secondary)',
          inaccuracy: 'var(--verdict-inacc)',
          mistake: 'var(--verdict-mistake)',
          blunder: 'var(--verdict-blunder)'
        };
        el.moveCoachFeedback.style.color = verdictVarMap[rm.classification?.type] || safeHexColor(rm.classification?.color);
        let bestStr = '';
        if (rm.bestMoveUci && rm.bestMoveUci !== rm.uci) {
          const priorMoves = history.slice(0, clamped - 1).map((m) => m.uci);
          const bestSan = formatUciToSanOnPosition(game.initialFen || START_FEN, priorMoves, rm.bestMoveUci);
          bestStr = ` (Mejor: ${bestSan})`;
        }
        el.moveCoachFeedback.textContent = `${rm.san}: ${rm.classification.symbol} ${rm.classification.label}${bestStr}`;
      }
    } else if (!state.reviewRunning) {
      if (clamped === 0 && state.activeTab !== 'analysis') el.moveCoachFeedback.textContent = '';
      // Debounce engine/SSE queries by 90ms so rapid ←/→ or mouse-wheel scrubbing stays 60fps
      plyEngineDebounceTimer = setTimeout(() => {
        plyEngineDebounceTimer = null;
        if (state.activeTab === 'analysis') {
          evaluateCurrentMoveInAnalysis();
          startAnalysisStream();
        } else {
          updateLivePlayEval(getActiveGame(), getActiveViewPly());
        }
      }, 90);
    }

    syncReturnToLiveIndicator();
    renderBoard();
    renderMoveSheet();
    renderEvalChart();
  }

  let lastPlayerBarsSig = '';
  let lastCapturesSig = '';
  let lastOpeningSig = '';

  function updatePlayerBarsUI() {
    const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
    let whiteMeta;
    let blackMeta;

    if (state.activeTab === 'review' && state.loadedDbGameMeta) {
      const m = state.loadedDbGameMeta;
      whiteMeta = {
        name: m.white || 'Blancas',
        elo: m.white_elo ? `(${m.white_elo} ELO)` : '',
        avatarSvg: uiIcon('whiteKing')
      };
      blackMeta = {
        name: m.black || 'Negras',
        elo: m.black_elo ? `(${m.black_elo} ELO)` : '',
        avatarSvg: uiIcon('blackKing')
      };
    } else if (state.playerColor === 'human') {
      whiteMeta = { name: 'Blancas', elo: '2P', avatarSvg: uiIcon('user') };
      blackMeta = { name: 'Negras', elo: '2P', avatarSvg: uiIcon('user') };
    } else if (state.playerColor === 'b') {
      whiteMeta = { name: eng.name, elo: state.playElo >= eng.eloMax ? 'Máx' : `${state.playElo}`, avatarSvg: engineIconSvg(eng) };
      blackMeta = { name: 'Tú', elo: 'Negras', avatarSvg: uiIcon('user') };
    } else {
      whiteMeta = { name: 'Tú', elo: 'Blancas', avatarSvg: uiIcon('user') };
      blackMeta = { name: eng.name, elo: state.playElo >= eng.eloMax ? 'Máx' : `${state.playElo}`, avatarSvg: engineIconSvg(eng) };
    }

    const topIsBlack = !state.flipped;
    const topMeta = topIsBlack ? blackMeta : whiteMeta;
    const botMeta = topIsBlack ? whiteMeta : blackMeta;
    const sig = `${topMeta.name}|${topMeta.elo}|${botMeta.name}|${botMeta.elo}|${topIsBlack}|${state.playEngineId}`;
    if (sig === lastPlayerBarsSig) return;
    lastPlayerBarsSig = sig;

    el.topPlayerName.textContent = topMeta.name;
    el.topPlayerElo.textContent = topMeta.elo;
    el.topPlayerAvatar.innerHTML = topMeta.avatarSvg;
    el.bottomPlayerName.textContent = botMeta.name;
    el.bottomPlayerElo.textContent = botMeta.elo;
    el.bottomPlayerAvatar.innerHTML = botMeta.avatarSvg;
  }

  function renderCapturedMiniSvgs(typesList, capturedColor) {
    if (!typesList || !typesList.length) return '';
    const groups = [];
    for (const pt of ['q', 'r', 'b', 'n', 'p']) {
      const count = typesList.filter((x) => x === pt).length;
      if (!count) continue;
      const uri = window.AvalosPieces.getPieceImgUrl(state.pieceTheme, capturedColor, pt);
      let html = '<span class="captures-svg-group">';
      for (let i = 0; i < count; i++) {
        html += `<span class="cap-piece-mini ${capturedColor === 'b' ? 'piece-black' : 'piece-white'}"><img class="piece-img" alt="" draggable="false" src="${uri}" /></span>`;
      }
      html += '</span>';
      groups.push(html);
    }
    return groups.join('');
  }

  function updatePlayersAndMaterial() {
    updatePlayerBarsUI();
    const game = getActiveGame();
    const mat = game.getMaterialAndCaptures();
    const topIsBlack = !state.flipped;
    const capSig = `${state.pieceTheme}|${topIsBlack}|${mat.diffW}|${mat.capturedByWhite.join('')}|${mat.capturedByBlack.join('')}`;
    if (capSig === lastCapturesSig) return;
    lastCapturesSig = capSig;

    const wCapsHtml = renderCapturedMiniSvgs(mat.capturedByWhite, 'b');
    const bCapsHtml = renderCapturedMiniSvgs(mat.capturedByBlack, 'w');

    if (topIsBlack) {
      el.topPlayerCaptures.innerHTML = bCapsHtml;
      el.bottomPlayerCaptures.innerHTML = wCapsHtml;
      el.topPlayerMatDiff.textContent = mat.diffW < 0 ? `+${Math.abs(mat.diffW)}` : '';
      el.bottomPlayerMatDiff.textContent = mat.diffW > 0 ? `+${mat.diffW}` : '';
    } else {
      el.topPlayerCaptures.innerHTML = wCapsHtml;
      el.bottomPlayerCaptures.innerHTML = bCapsHtml;
      el.topPlayerMatDiff.textContent = mat.diffW > 0 ? `+${mat.diffW}` : '';
      el.bottomPlayerMatDiff.textContent = mat.diffW < 0 ? `+${Math.abs(mat.diffW)}` : '';
    }
  }

  function updateImmersiveStatusLabel() {
    const immStatus = document.getElementById('immStatusText');
    if (!immStatus) return;
    const eco = el.ecoCodePill?.textContent || 'A00';
    const opName = el.openingNameLabel?.textContent || 'Posición Inicial';
    const modeTxt = el.modeStatusBadge?.textContent || 'Modo Juego';
    const nextTxt = `${eco} ${opName} • ${modeTxt}`;
    if (immStatus.textContent !== nextTxt) immStatus.textContent = nextTxt;
  }

  function updateOpeningBanner() {
    const game = getActiveGame();
    if (game && game.initialFen && game.initialFen !== START_FEN) {
      const fenSig = `FEN|${game.initialFen}`;
      if (lastOpeningSig !== fenSig) {
        lastOpeningSig = fenSig;
        el.ecoCodePill.textContent = 'FEN';
        el.openingNameLabel.textContent = 'Posición Personalizada';
      }
      updateImmersiveStatusLabel();
      return;
    }
    const viewPly = getActiveViewPly();
    const history = getActiveHistory();
    const lastMoveUci = viewPly > 0 && history[viewPly - 1] ? history[viewPly - 1].uci : '';
    const openSig = `${state.activeTab}|${viewPly}|${lastMoveUci}`;
    if (lastOpeningSig !== openSig) {
      lastOpeningSig = openSig;
      const uciList = history.slice(0, viewPly).map((m) => m.uci);
      const op = window.AvalosPieces.detectOpening(uciList);
      el.ecoCodePill.textContent = op.eco;
      el.openingNameLabel.textContent = op.name;
    }
    updateImmersiveStatusLabel();
  }

  function formatClock(sec) {
    if (state.timeControlBase === 0) return '∞';
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function getLivePlayTurn() {
    const initTurnIsBlack = (state.playGame.initialFen || START_FEN).trim().split(/\s+/)[1] === 'b';
    const plyCount = state.playHistoryFull.length;
    if (initTurnIsBlack) return (plyCount % 2 === 0) ? 'b' : 'w';
    return (plyCount % 2 === 0) ? 'w' : 'b';
  }

  function buildFullGameSnapshot(isPlayContext = true) {
    const baseGame = isPlayContext ? state.playGame : state.analysisGame;
    const fullHistory = isPlayContext ? state.playHistoryFull : state.analysisHistoryFull;
    const viewPly = isPlayContext ? state.playViewPly : state.analysisViewPly;
    if (viewPly === fullHistory.length) return baseGame;
    const snap = new window.AvalosChess(baseGame.initialFen || START_FEN);
    for (let i = 0; i < fullHistory.length; i++) {
      snap.makeMove(fullHistory[i].uci);
    }
    return snap;
  }

  function buildLivePlayBoardSnapshot() {
    return buildFullGameSnapshot(true);
  }

  const lastClockCache = { topTxt: '', botTxt: '', topAct: null, botAct: null, topLow: null, botLow: null };

  function updateClockUI() {
    const topIsBlack = !state.flipped;
    const topSec = topIsBlack ? state.blackTime : state.whiteTime;
    const botSec = topIsBlack ? state.whiteTime : state.blackTime;

    const topTxt = formatClock(topSec);
    const botTxt = formatClock(botSec);
    if (lastClockCache.topTxt !== topTxt) {
      el.topClock.textContent = topTxt;
      lastClockCache.topTxt = topTxt;
    }
    if (lastClockCache.botTxt !== botTxt) {
      el.bottomClock.textContent = botTxt;
      lastClockCache.botTxt = botTxt;
    }

    const turn = getLivePlayTurn();
    const topActive = state.gameActive && !state.clockPaused && ((topIsBlack && turn === 'b') || (!topIsBlack && turn === 'w'));
    const botActive = state.gameActive && !state.clockPaused && ((topIsBlack && turn === 'w') || (!topIsBlack && turn === 'b'));
    const topLow = state.timeControlBase > 0 && topSec <= 20;
    const botLow = state.timeControlBase > 0 && botSec <= 20;

    if (lastClockCache.topAct !== topActive) {
      el.topClock.classList.toggle('active-turn', topActive);
      lastClockCache.topAct = topActive;
    }
    if (lastClockCache.botAct !== botActive) {
      el.bottomClock.classList.toggle('active-turn', botActive);
      lastClockCache.botAct = botActive;
    }
    if (lastClockCache.topLow !== topLow) {
      el.topClock.classList.toggle('low-time', topLow);
      lastClockCache.topLow = topLow;
    }
    if (lastClockCache.botLow !== botLow) {
      el.bottomClock.classList.toggle('low-time', botLow);
      lastClockCache.botLow = botLow;
    }
  }

  function adjudicateTimeout(flaggedColor) {
    const oppColor = flaggedColor === 'w' ? 'b' : 'w';
    const liveBoard = buildLivePlayBoardSnapshot();
    // FIDE Art. 6.9: if opponent lacks sufficient material to deliver checkmate, timeout is a draw
    if (liveBoard.hasMatingMaterial && !liveBoard.hasMatingMaterial(oppColor)) {
      StockfishEvalBarController.showTerminalResult({ over: true, winner: null, result: '1/2-1/2' });
      handleGameOver({
        over: true,
        reason: 'timeout_insufficient',
        winner: null,
        result: '1/2-1/2',
        title: 'Tablas (Tiempo Agotado • Material Insuficiente)'
      });
      return;
    }
    const winRes = oppColor === 'w' ? '1-0' : '0-1';
    StockfishEvalBarController.showTerminalResult({ over: true, winner: oppColor, result: winRes });
    handleGameOver({
      over: true,
      reason: 'timeout',
      winner: oppColor,
      result: winRes,
      title: '¡Tiempo Agotado!'
    });
  }

  let lastClockTickMs = 0;

  function shouldClockTick() {
    return !!(
      state.gameActive &&
      !state.clockPaused &&
      state.activeTab === 'play' &&
      state.timeControlBase > 0 &&
      state.playHistoryFull.length > 0
    );
  }

  function stopClockTimer() {
    if (state.clockInterval) {
      clearInterval(state.clockInterval);
      state.clockInterval = null;
    }
    lastClockTickMs = 0;
  }

  function syncClockTimerState() {
    updateClockUI();
    if (!shouldClockTick()) {
      stopClockTimer();
      return;
    }
    if (state.clockInterval) return;
    lastClockTickMs = performance.now();
    state.clockInterval = setInterval(() => {
      if (!shouldClockTick()) {
        stopClockTimer();
        updateClockUI();
        return;
      }
      const now = performance.now();
      const dtSec = Math.max(0, Math.min(1.5, (now - lastClockTickMs) / 1000));
      lastClockTickMs = now;
      const liveTurn = getLivePlayTurn();
      if (liveTurn === 'w') {
        state.whiteTime = Math.max(0, state.whiteTime - dtSec);
        if (state.whiteTime <= 0) {
          stopClockTimer();
          adjudicateTimeout('w');
        }
      } else {
        state.blackTime = Math.max(0, state.blackTime - dtSec);
        if (state.blackTime <= 0) {
          stopClockTimer();
          adjudicateTimeout('b');
        }
      }
      updateClockUI();
    }, 200);
  }

  function startClockLoop() {
    stopClockTimer();
    syncClockTimerState();
  }

  // ============================================================================
  // 5. NEW GAME, PREFERENCES PERSISTENCE & CHECKMATE MODAL
  // ============================================================================
  const PREFS_STORAGE_KEY = 'avalos_chess_prefs_v1';

  function syncSoundIconsUI() {
    const enabled = !!(window.AvalosAudio && window.AvalosAudio.enabled);
    const iconHtml = enabled ? uiIcon('soundOn') : uiIcon('soundOff');
    const s1 = document.getElementById('soundIcon');
    const s2 = document.getElementById('immSoundIcon');
    const b1 = document.getElementById('soundToggleBtn');
    const b2 = document.getElementById('btnImmSound');
    if (s1) s1.innerHTML = iconHtml;
    if (s2) s2.innerHTML = iconHtml;
    if (b1) b1.setAttribute('aria-pressed', String(enabled));
    if (b2) b2.setAttribute('aria-pressed', String(enabled));
  }

  function isNativeFullscreenSupported() {
    return isTauriRuntime();
  }

  function isAppFullscreen() {
    if (isNativeFullscreenSupported()) return !!state.nativeFullscreen;
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function syncFullscreenButtonUI() {
    const btn = document.getElementById('btnImmFullscreen');
    if (!btn) return;
    const isFs = isAppFullscreen();
    btn.classList.toggle('active-pill', isFs);
    btn.setAttribute('aria-pressed', String(isFs));
    btn.title = isFs ? 'Salir de pantalla completa (F11)' : 'Pantalla completa (F11)';
  }

  async function requestAppFullscreen(enabled) {
    const target = !!enabled;
    if (isNativeFullscreenSupported()) {
      try {
        state.nativeFullscreen = target;
        syncFullscreenButtonUI();
        const actual = await setNativeFullscreen(target);
        state.nativeFullscreen = actual;
        syncFullscreenButtonUI();
      } catch (e) {}
      return;
    }
    try {
      const rootEl = document.documentElement;
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      if (target && !isFs) {
        const reqFs = rootEl?.requestFullscreen || rootEl?.webkitRequestFullscreen;
        if (typeof reqFs === 'function') await reqFs.call(rootEl);
      } else if (!target && isFs) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      }
    } catch (e) {}
    syncFullscreenButtonUI();
  }

  window.__avalosOnNativeFullscreenChange = (isFs) => {
    const nextFs = !!isFs;
    state.nativeFullscreen = nextFs;
    syncFullscreenButtonUI();
    if (!nextFs && state.immersiveMode && !state.manualWindowedImmersive) {
      setImmersiveMode(false, true);
      return;
    }
    scheduleLayoutAdjust();
    setTimeout(() => scheduleLayoutAdjust(), 90);
  };

  initNativeFullscreenWatcher((isFs) => {
    window.__avalosOnNativeFullscreenChange?.(isFs);
  }).catch(() => {});

  function applyImmersiveDOMState() {
    if (document.body && document.body.classList) {
      document.body.classList.toggle('immersive-mode', !!state.immersiveMode);
      document.body.classList.toggle('immersive-hide-eval', !!(state.immersiveMode && state.immersiveHideEval));
    }
    const evalBtn = document.getElementById('btnImmToggleEval');
    if (evalBtn) {
      evalBtn.classList.toggle('active-pill', !state.immersiveHideEval);
      evalBtn.setAttribute('aria-pressed', String(!state.immersiveHideEval));
    }
    syncFullscreenButtonUI();
    updateImmersiveStatusLabel();
    autoAdjustLayout();
  }

  function setImmersiveMode(enabled, silent = false) {
    cancelActiveDrag();
    AvalosDropdown.close(false);
    const next = !!enabled;
    state.manualWindowedImmersive = false;
    if (next && state.activeTab !== 'play') {
      switchTab('play');
    }
    state.immersiveMode = next;
    applyImmersiveDOMState();
    if (next) {
      window.scrollTo(0, 0);
      requestAppFullscreen(true);
    } else if (isAppFullscreen()) {
      requestAppFullscreen(false);
    }
    scheduleLayoutAdjust();
    setTimeout(() => scheduleLayoutAdjust(), 110);
    StockfishEvalBarController.refreshDisplay();
    renderBoard();
    saveUserPreferences();
    if (!silent) {
      showToast(
        state.immersiveMode
          ? 'Modo Inmersivo en pantalla completa (Z, F11 o Esc para salir)'
          : 'Vista Clásica restaurada'
      );
    }
  }

  function syncThemeControlsUI() {
    const uiIconEl = document.getElementById('uiThemePillIcon');
    if (uiIconEl) uiIconEl.innerHTML = THEME_ICONS[state.uiColorScheme] || THEME_ICONS.auto;

    const u1 = document.getElementById('uiColorSchemeSelect');
    if (u1) u1.value = state.uiColorScheme;

    const p1 = document.getElementById('pieceThemeSelect');
    const p2 = document.getElementById('immPieceSelect');
    if (p1) p1.value = state.pieceTheme;
    if (p2) p2.value = state.pieceTheme;

    const b1 = document.getElementById('boardThemeSelect');
    const b2 = document.getElementById('immBoardSelect');
    if (b1) b1.value = state.boardTheme;
    if (b2) b2.value = state.boardTheme;
    if (el.boardWrapper) {
      el.boardWrapper.className = `board-wrapper board-theme-${state.boardTheme}${state.showCoords ? '' : ' hide-coords'}`;
    }
    AvalosDropdown.syncAll();
  }

  function saveUserPreferences() {
    const prefs = {
      uiColorScheme: state.uiColorScheme || 'auto',
      pieceTheme: state.pieceTheme || 'merida',
      boardTheme: state.boardTheme || 'walnut',
      prevModernPieceTheme: state.prevModernPieceTheme || 'merida',
      prevModernBoardTheme: state.prevModernBoardTheme || 'walnut',
      soundEnabled: window.AvalosAudio ? !!window.AvalosAudio.enabled : true,
      immersiveMode: !!state.immersiveMode,
      immersiveHideEval: !!state.immersiveHideEval,
      showPlayEvalBar: !!state.showPlayEvalBar,
      autoQueen: !!state.autoQueen,
      showCoords: !!state.showCoords,
      playEngineId: state.playEngineId || 'stockfish',
      playElo: state.playElo || 2000,
      timeControl: document.getElementById('timeControlSelect')?.value || '600|0',
      playerColorSelect: document.getElementById('playerColorSelect')?.value || 'w',
      analysisEngineId: state.analysisEngineId || defaultSecondaryEngineId()
    };
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch (e) {}
  }

  function loadUserPreferences() {
    let prefs = null;
    try {
      const saved = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (saved) prefs = JSON.parse(saved);
    } catch (e) {}
    if (!prefs || typeof prefs !== 'object') return;

    if (prefs.uiColorScheme && VALID_UI_THEMES.includes(prefs.uiColorScheme)) {
      state.uiColorScheme = prefs.uiColorScheme;
      document.documentElement.setAttribute('data-theme', state.uiColorScheme);
      const sel = document.getElementById('uiColorSchemeSelect');
      if (sel) sel.value = state.uiColorScheme;
    }
    syncMetaThemeColor();

    if (prefs.pieceTheme && VALID_PIECE_THEMES.includes(prefs.pieceTheme)) {
      state.pieceTheme = prefs.pieceTheme;
    }
    if (prefs.prevModernPieceTheme && VALID_PIECE_THEMES.includes(prefs.prevModernPieceTheme) && !SPECIAL_PIECE_THEMES.has(prefs.prevModernPieceTheme)) {
      state.prevModernPieceTheme = prefs.prevModernPieceTheme;
    } else if (!SPECIAL_PIECE_THEMES.has(state.pieceTheme)) {
      state.prevModernPieceTheme = state.pieceTheme;
    }

    if (prefs.boardTheme && VALID_BOARD_THEMES.includes(prefs.boardTheme)) {
      state.boardTheme = prefs.boardTheme;
    }
    if (prefs.prevModernBoardTheme && VALID_BOARD_THEMES.includes(prefs.prevModernBoardTheme) && !SPECIAL_BOARD_THEMES.has(prefs.prevModernBoardTheme)) {
      state.prevModernBoardTheme = prefs.prevModernBoardTheme;
    } else if (!SPECIAL_BOARD_THEMES.has(state.boardTheme)) {
      state.prevModernBoardTheme = state.boardTheme;
    }
    syncThemeControlsUI();

    if (typeof prefs.soundEnabled === 'boolean' && window.AvalosAudio) {
      window.AvalosAudio.enabled = prefs.soundEnabled;
      syncSoundIconsUI();
    }

    if (typeof prefs.immersiveHideEval === 'boolean') {
      state.immersiveHideEval = prefs.immersiveHideEval;
    }
    if (typeof prefs.showPlayEvalBar === 'boolean') {
      state.showPlayEvalBar = prefs.showPlayEvalBar;
    }
    if (typeof prefs.autoQueen === 'boolean') {
      state.autoQueen = prefs.autoQueen;
    }
    if (typeof prefs.showCoords === 'boolean') {
      state.showCoords = prefs.showCoords;
    }
    applyBoardPreferencesUI();

    const normPlay = normalizeEng(prefs.playEngineId);
    if (normPlay && ENGINE_INFO[normPlay]) {
      state.playEngineId = normPlay;
      document.querySelectorAll('#playEngineCards .engine-card').forEach((c) => {
        const isSel = c.dataset.engine === state.playEngineId;
        c.classList.toggle('selected', isSel);
        c.setAttribute('aria-checked', String(isSel));
      });
    }

    if (typeof prefs.playElo === 'number' && prefs.playElo >= 800 && prefs.playElo <= 3640) {
      state.playElo = prefs.playElo;
    }
    syncEloSliderToEngine(false);

    if (prefs.timeControl) {
      const tcSel = document.getElementById('timeControlSelect');
      if (tcSel && [...tcSel.options].some((o) => o.value === prefs.timeControl)) {
        tcSel.value = prefs.timeControl;
      }
    }

    if (prefs.playerColorSelect) {
      const colSel = document.getElementById('playerColorSelect');
      if (colSel && [...colSel.options].some((o) => o.value === prefs.playerColorSelect)) {
        colSel.value = prefs.playerColorSelect;
      }
    }
    AvalosDropdown.syncAll();

    const normAn = normalizeEng(prefs.analysisEngineId);
    if (normAn && ENGINE_INFO[normAn]) {
      state.analysisEngineId = normAn;
      updateAnalysisEnginePillUI();
    }
  }

  function startNewPlayGame() {
    playSessionSeq++;
    cancelActiveDrag();
    closePromotionModal(false);
    resetPendingReviewState();
    const colorSel = document.getElementById('playerColorSelect').value;
    if (colorSel === 'random') {
      state.playerColor = Math.random() < 0.5 ? 'w' : 'b';
    } else {
      state.playerColor = colorSel;
    }

    state.flipped = state.playerColor === 'b';
    const tcVal = document.getElementById('timeControlSelect').value.split('|');
    state.timeControlBase = parseInt(tcVal[0], 10);
    state.timeControlInc = parseInt(tcVal[1], 10);
    state.whiteTime = state.timeControlBase;
    state.blackTime = state.timeControlBase;
    state.playClockSnapshots = [];
    state.clockPaused = false;

    state.playGame.reset();
    state.playHistoryFull = [];
    state.playViewPly = 0;
    state.analysisDetached = false;
    state.analysisModifiedByUser = false;
    state.loadedDbGameMeta = null;
    state.currentReview = null;
    state.playEvalCurve = [20];
    state.gameActive = true;
    state.gameEndedReason = null;
    state.engineThinking = false;
    state.premove = null;
    state.premoveSelectedSq = null;
    state.playSetupExpanded = false;
    document.getElementById('btnNewGame')?.classList.remove('has-pending-change');
    disarmResignButton();
    updateEngineThinkingUI();
    syncReturnToLiveIndicator();
    syncPlaySetupUI();
    StockfishEvalBarController.terminalResult = null;
    el.modeStatusBadge.textContent = state.playerColor === 'human' ? '2P' : 'Activo';

    updatePlayerBarsUI();

    document.getElementById('liveGameDot').classList.add('visible');
    window.AvalosAudio.play('move');
    updateLivePlayEval(state.playGame, 0);
    renderBoard();
    renderMoveSheet();
    renderEvalChart();
    startClockLoop();

    if (state.playerColor === 'b') {
      triggerEnginePlayMove();
    }
  }

  function getGameParticipantsMeta(isPlayContext = true) {
    if (!isPlayContext && state.loadedDbGameMeta) {
      return {
        white: state.loadedDbGameMeta.white || 'Blancas',
        black: state.loadedDbGameMeta.black || 'Negras',
        whiteElo: state.loadedDbGameMeta.white_elo || 1500,
        blackElo: state.loadedDbGameMeta.black_elo || 1500
      };
    }
    const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
    if (state.playerColor === 'human') {
      return { white: 'Jugador 1', black: 'Jugador 2', whiteElo: 1500, blackElo: 1500 };
    }
    if (state.playerColor === 'b') {
      return { white: eng.short, black: 'Jugador', whiteElo: state.playElo, blackElo: 1500 };
    }
    return { white: 'Jugador', black: eng.short, whiteElo: 1500, blackElo: state.playElo };
  }

  async function handleGameOver(status, showModal = true) {
    playSessionSeq++;
    cancelActiveDrag();
    closePromotionModal(false);
    state.gameActive = false;
    state.gameEndedReason = status.reason || 'ended';
    state.engineThinking = false;
    disarmResignButton();
    updateEngineThinkingUI();
    syncClockTimerState();
    syncReturnToLiveIndicator();
    if (state.activeTab === 'play') {
      el.modeStatusBadge.textContent = 'Finalizada';
      updateImmersiveStatusLabel();
    }
    document.getElementById('liveGameDot')?.classList.remove('visible');
    window.AvalosAudio.play(status.winner ? 'checkmate' : 'draw');

    const meta = getGameParticipantsMeta(true);
    const whiteName = meta.white;
    const blackName = meta.black;
    const liveSnap = buildLivePlayBoardSnapshot();
    const totalMoves = Math.ceil(liveSnap.history.length / 2);
    const isKids = state.uiColorScheme === 'kids';
    const humanWon = !!(status.winner && (state.playerColor === 'human' || status.winner === state.playerColor));

    if (isKids && humanWon) {
      triggerKidsConfetti();
    }

    const iconEl = document.getElementById('gameOverIcon');
    if (iconEl) {
      if (!status.winner) iconEl.innerHTML = uiIcon('handshake');
      else if (status.reason === 'resign') iconEl.innerHTML = uiIcon('flag');
      else if (status.reason === 'timeout') iconEl.innerHTML = uiIcon('clock');
      else if (humanWon) iconEl.innerHTML = uiIcon('trophy');
      else iconEl.innerHTML = uiIcon('swords');
    }

    const titleText = isKids
      ? (humanWon ? '¡Súper Victoria!' : (!status.winner ? '¡Gran Empate!' : '★ ¡Muy bien jugado!'))
      : (status.title || '¡Partida Finalizada!');
    const subText = isKids
      ? (humanWon
          ? `¡Increíble! Ganaron las ${status.winner === 'w' ? 'Blancas' : 'Negras'} en ${totalMoves} jugadas.`
          : (!status.winner
              ? `¡Empate muy parejo (${status.result}) en ${totalMoves} jugadas!`
              : `¡Gran intento en ${totalMoves} jugadas! Cada partida te hace más fuerte.`))
      : (status.winner
          ? `Victoria de las ${status.winner === 'w' ? 'Blancas' : 'Negras'} en ${totalMoves} jugadas`
          : `Partida empatada (${status.result}) en ${totalMoves} jugadas`);

    document.getElementById('gameOverTitle').textContent = titleText;
    document.getElementById('gameOverSubtitle').textContent = subText;
    document.getElementById('modalWhitePlayer').textContent = whiteName;
    document.getElementById('modalBlackPlayer').textContent = blackName;
    document.getElementById('modalResultScore').textContent = status.result;
    if (showModal) {
      openAccessibleModal(document.getElementById('gameOverModal'));
    } else {
      showToast(`${titleText} (${status.result})`, 3200);
    }

    await saveGameToDatabase({
      white: whiteName,
      black: blackName,
      whiteElo: meta.whiteElo,
      blackElo: meta.blackElo,
      result: status.result,
      termination: status.title,
      gameObj: liveSnap
    });
  }

  // ============================================================================
  // 6. GAME REVIEW & SQLITE DATABASE
  // ============================================================================
  let reviewSeq = 0;
  let reviewAbortCtrl = null;
  let dbSearchSeq = 0;
  let dbSearchTimer = null;
  const DB_PAGE_SIZE = 60;

  function setReviewProgressUI(visible, current = 0, total = 0) {
    const wrap = document.getElementById('reviewProgressWrap');
    const txt = document.getElementById('reviewProgressText');
    const pctEl = document.getElementById('reviewProgressPct');
    const fill = document.getElementById('reviewProgressFill');
    if (!wrap) return;
    wrap.classList.toggle('active', !!visible);
    if (!visible) return;
    const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
    const pct = Math.round(ratio * 100);
    if (txt) txt.textContent = total > 0 ? `Evaluando posición ${current} / ${total}` : 'Iniciando Stockfish...';
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
  }

  function resetPendingReviewState() {
    reviewSeq++;
    if (reviewAbortCtrl) {
      try { reviewAbortCtrl.abort(); } catch (e) {}
      reviewAbortCtrl = null;
    }
    if (state.reviewRunning) {
      cancelGameReview();
    }
    state.reviewRunning = false;
    setReviewProgressUI(false);
    const btn = document.getElementById('btnRunGameReview');
    if (btn) {
      btn.innerHTML = `${uiIcon('search')} Revisar`;
      btn.disabled = false;
    }
  }

  async function executeFullGameReview(forceRestart = false) {
    if (state.reviewRunning && !forceRestart) return;
    const activeGame = state.activeTab === 'play' ? state.playGame : state.analysisGame;
    const history = state.activeTab === 'play' ? state.playHistoryFull : state.analysisHistoryFull;
    if (!history.length) {
      showToast('Realiza o carga al menos una jugada para revisar la partida');
      return;
    }

    if (reviewAbortCtrl) {
      try { reviewAbortCtrl.abort(); } catch (e) {}
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    reviewAbortCtrl = ctrl;

    const myReviewSeq = ++reviewSeq;
    if (!state.loadedDbGameMeta) {
      const meta = getGameParticipantsMeta(state.activeTab === 'play');
      const wNameEl = document.getElementById('revWhiteName');
      const bNameEl = document.getElementById('revBlackName');
      if (wNameEl) wNameEl.textContent = meta.white;
      if (bNameEl) bNameEl.textContent = meta.black;
    }

    const btn = document.getElementById('btnRunGameReview');
    const origHtml = `${uiIcon('search')} Revisar`;
    btn.innerHTML = `${uiIcon('spinner')} Revisando...`;
    btn.disabled = true;
    state.reviewRunning = true;
    StockfishEvalBarController.stop();
    setReviewProgressUI(true, 0, history.length + 1);

    try {
      const uciMoves = history.map((m) => m.uci);
      const sanMoves = history.map((m) => m.san);
      const initialFen = (!activeGame.initialFen || activeGame.initialFen === START_FEN)
        ? 'startpos'
        : activeGame.initialFen;
      const reviewReq = {
        gameId: state.currentDbGameId,
        fen: initialFen,
        uciMoves,
        sanMoves,
        engineId: 'stockfish',
        movetimePerPly: 85
      };

      let review = null;
      try {
        review = await engineReviewStream(reviewReq, (current, total) => {
          if (myReviewSeq === reviewSeq) {
            setReviewProgressUI(true, current, total);
          }
        });
      } catch (streamErr) {
        if (myReviewSeq !== reviewSeq) return;
        review = await engineReview(reviewReq);
      }

      if (myReviewSeq !== reviewSeq || !review || review.cancelled) return;
      applyReviewToUI(review);
      await loadDatabaseGames();
      if (myReviewSeq !== reviewSeq) return;
      showToast(`✓ Revisión lista: ${review.whiteAccuracy}% Blancas / ${review.blackAccuracy}% Negras`);
    } catch (e) {
      if (e && e.name !== 'AbortError') console.error(e);
    } finally {
      if (myReviewSeq === reviewSeq) {
        if (reviewAbortCtrl === ctrl) reviewAbortCtrl = null;
        state.reviewRunning = false;
        setReviewProgressUI(false);
        btn.innerHTML = origHtml;
        btn.disabled = false;
      }
    }
  }

  function applyReviewToUI(review) {
    if (!review) return;
    state.currentReview = review;
    document.getElementById('revWhiteAcc').textContent = `${review.whiteAccuracy}%`;
    document.getElementById('revBlackAcc').textContent = `${review.blackAccuracy}%`;

    const cW = review.counts?.w || {};
    const cB = review.counts?.b || {};
    const sum = (k) => (cW[k] || 0) + (cB[k] || 0);

    document.getElementById('cntBrilliant').textContent = sum('brilliant');
    document.getElementById('cntGreat').textContent = sum('great');
    document.getElementById('cntBest').textContent = sum('best') + sum('excellent');
    document.getElementById('cntInacc').textContent = sum('inaccuracy');
    document.getElementById('cntMistake').textContent = sum('mistake');
    document.getElementById('cntBlunder').textContent = sum('blunder');
    const catCounts = {
      brilliant: sum('brilliant'),
      great: sum('great'),
      best: sum('best') + sum('excellent'),
      inaccuracy: sum('inaccuracy'),
      mistake: sum('mistake'),
      blunder: sum('blunder')
    };
    document.querySelectorAll('#reviewCountsGrid .review-count-chip').forEach((chip) => {
      const cnt = catCounts[chip.dataset.revCat] || 0;
      chip.classList.toggle('has-items', cnt > 0);
    });

    if (state.activeTab !== 'play' && review.moves && review.moves.length > 0 && state.analysisViewPly > 0) {
      const rm = review.moves[state.analysisViewPly - 1];
      if (rm) {
        StockfishEvalBarController.stop();
        updateEvalBar(rm.whiteCp, rm.whiteMate);
      }
    }

    renderMoveSheet();
    renderEvalChart();
    renderBoard();
  }

  async function loadDatabaseGames() {
    const myDbSeq = ++dbSearchSeq;
    const q = el.dbSearchInput.value.trim();
    try {
      const data = await listGames(q, true);
      if (myDbSeq !== dbSearchSeq) return;
      el.dbGamesList.innerHTML = '';

      const totalCount = data.totalCount ?? (data.games ? data.games.length : 0);
      const countLbl = document.getElementById('dbTotalCountLabel');
      if (countLbl) {
        countLbl.textContent = `Base (${totalCount.toLocaleString('es-AR')})`;
      }

      const gamesList = data.games || [];
      if (!gamesList.length) {
        el.dbGamesList.innerHTML = `<div style="padding:14px; text-align:center; font-size:11.5px; color:var(--text-muted);">No se encontraron partidas${q ? ` para "${escapeHtml(q)}"` : ''}.</div>`;
        return;
      }

      const buildDbItem = (g) => {
        const item = document.createElement('div');
        item.className = 'db-game-item';
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        const hasAcc = g.white_accuracy !== null && g.white_accuracy !== undefined && g.white_accuracy !== '';
        const accBadge = hasAcc
          ? `<span style="color:var(--accent-primary); font-size:11px; font-weight:700; white-space:nowrap;">${uiIcon('target')} ${escapeHtml(g.white_accuracy)}% / ${escapeHtml(g.black_accuracy)}%</span>`
          : '';
        item.innerHTML = `
          <div style="min-width:0; flex:1;">
            <div style="font-size:12px; font-weight:800; color:var(--text-strong); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(g.white)} vs ${escapeHtml(g.black)} <span style="color:var(--accent-gold);">(${escapeHtml(g.result)})</span></div>
            <div style="font-size:10.5px; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              <span style="color:var(--accent-primary); font-weight:700;">${escapeHtml(g.eco)}</span> ${escapeHtml(g.opening_name)} • ${escapeHtml(g.date_played)}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            ${accBadge}
            <span style="font-size:11px; background:var(--bg-hover); color:var(--text-primary); border:1px solid var(--border-subtle); padding:3px 7px; border-radius:4px;">Cargar ${uiIcon('play')}</span>
            <button type="button" class="db-delete-btn" data-del-id="${escapeHtml(g.id)}" title="Eliminar partida de la base de datos" aria-label="Eliminar partida">${uiIcon('close')}</button>
          </div>
        `;
        item.onclick = () => loadGameFromDbRecord(g);
        item.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); loadGameFromDbRecord(g); } };
        const delBtn = item.querySelector('.db-delete-btn');
        if (delBtn) {
          delBtn.onclick = async (ev) => {
            ev.stopPropagation();
            try {
              await deleteGame(g.id);
              if (state.currentDbGameId === g.id) state.currentDbGameId = null;
              await loadDatabaseGames();
              showToast('✓ Partida eliminada');
            } catch (err) {}
          };
        }
        return item;
      };

      let renderedCount = 0;
      const appendNextPage = () => {
        const oldMore = el.dbGamesList.querySelector('.db-load-more-btn');
        if (oldMore) oldMore.remove();
        const slice = gamesList.slice(renderedCount, renderedCount + DB_PAGE_SIZE);
        const frag = document.createDocumentFragment();
        for (const g of slice) frag.appendChild(buildDbItem(g));
        renderedCount += slice.length;
        if (renderedCount < gamesList.length) {
          const remaining = gamesList.length - renderedCount;
          const moreBtn = document.createElement('button');
          moreBtn.type = 'button';
          moreBtn.className = 'db-load-more-btn';
          moreBtn.textContent = `Mostrar más (${remaining} restantes)`;
          moreBtn.onclick = appendNextPage;
          frag.appendChild(moreBtn);
        }
        el.dbGamesList.appendChild(frag);
      };
      appendNextPage();
    } catch (e) {}
  }

  async function loadGameFromDbRecord(g) {
    if (g && g.id && !g.pgn) {
      try {
        const fullGame = await getGame(g.id);
        if (fullGame) g = fullGame;
      } catch (e) {}
    }
    resetPendingReviewState();
    resetCompareGrid();
    state.boardEditorActive = false;
    document.getElementById('boardEditorPanel')?.classList.remove('open');
    if (state.analysisStream) {
      state.analysisStream.close();
      state.analysisStream = null;
    }
    state.currentDbGameId = g.id;
    state.loadedDbGameMeta = {
      white: g.white,
      black: g.black,
      white_elo: g.white_elo,
      black_elo: g.black_elo
    };
    state.analysisDetached = true;
    state.analysisModifiedByUser = true;
    state.analysisEvalCurve = [20];
    el.moveCoachFeedback.textContent = '';
    state.analysisGame.loadPgn(g.pgn);
    state.analysisHistoryFull = [...state.analysisGame.history];
    state.analysisViewPly = state.analysisHistoryFull.length;

    document.getElementById('revWhiteName').textContent = g.white;
    document.getElementById('revBlackName').textContent = g.black;

    if (g.review_json && g.review_json !== 'null') {
      try {
        applyReviewToUI(JSON.parse(g.review_json));
      } catch (e) {
        state.currentReview = null;
        updateLivePlayEval(state.analysisGame, state.analysisViewPly);
      }
    } else {
      state.currentReview = null;
      const hasW = g.white_accuracy !== null && g.white_accuracy !== undefined && g.white_accuracy !== '';
      const hasB = g.black_accuracy !== null && g.black_accuracy !== undefined && g.black_accuracy !== '';
      document.getElementById('revWhiteAcc').textContent = hasW ? `${g.white_accuracy}%` : '--%';
      document.getElementById('revBlackAcc').textContent = hasB ? `${g.black_accuracy}%` : '--%';
      updateLivePlayEval(state.analysisGame, state.analysisViewPly);
      executeFullGameReview(true);
    }

    renderBoard();
    renderMoveSheet();
    renderEvalChart();
  }

  async function saveGameToDatabase({ white, black, whiteElo, blackElo, result, termination, gameObj }) {
    const g = gameObj || buildFullGameSnapshot(state.activeTab === 'play');
    const uciList = g.history.map((m) => m.uci);
    const op = (g.initialFen && g.initialFen !== START_FEN)
      ? { eco: 'FEN', name: 'Posición Personalizada' }
      : window.AvalosPieces.detectOpening(uciList);
    const pgn = g.toPgn({ White: white, Black: black, Result: result || '*' });

    const fallbackMeta = getGameParticipantsMeta(state.activeTab === 'play');
    const whiteEloSaved = whiteElo ?? fallbackMeta.whiteElo;
    const blackEloSaved = blackElo ?? fallbackMeta.blackElo;

    try {
      const data = await createGame({
        title: `${white} vs ${black}`,
        white,
        black,
        white_elo: whiteEloSaved,
        black_elo: blackEloSaved,
        result: result || '*',
        termination: termination || 'Partida guardada',
        eco: op.eco,
        opening_name: op.name,
        engine_used: state.playEngineId,
        pgn,
        final_fen: g.toFen()
      });
      if (data.game) state.currentDbGameId = data.game.id;
      await loadDatabaseGames();
      return true;
    } catch (e) {
      showToast(`! No se pudo guardar la partida${e?.message ? `: ${e.message}` : ''}`, 3200);
      return false;
    }
  }

  // ============================================================================
  // 7. TAB NAVIGATION & EVENT LISTENERS
  // ============================================================================
  function syncAnalysisPositionToPlayIfNeeded() {
    // If Board Editor was left open, close it safely and adopt only if position is valid
    if (state.boardEditorActive) {
      const g = state.analysisGame;
      syncEditorFenPreview();
      state.boardEditorActive = false;
      document.getElementById('boardEditorPanel')?.classList.remove('open');
      if (!g.validateCustomPosition || g.validateCustomPosition().ok) {
        const customFen = g.toFen();
        state.analysisGame.reset(customFen);
        state.analysisHistoryFull = [];
        state.analysisViewPly = 0;
        state.adoptAnalysisIntoPlay = true;
      }
    }

    const analysisStatus = state.analysisGame.getGameStatus();
    const hasActivePlayGame = state.gameActive && state.playHistoryFull.length > 0;
    const isBrowsingDb = !!state.loadedDbGameMeta;

    // Never silently overwrite an active Play match just because the user viewed a DB game or Free Analysis!
    // Adopt only when coming from Board Editor (explicit custom setup) or when Play has no active match
    // and the user isn't merely browsing a historical DB record.
    const shouldAdopt = !analysisStatus.over && (
      state.adoptAnalysisIntoPlay ||
      (!isBrowsingDb && !hasActivePlayGame && (state.analysisDetached || state.analysisModifiedByUser))
    );

    if (shouldAdopt) {
      playSessionSeq++;
      state.engineThinking = false;
      state.gameEndedReason = null;
      state.gameActive = true;
      StockfishEvalBarController.terminalResult = null;
      const baseFen = state.analysisGame.initialFen || START_FEN;
      const activeMoves = state.analysisHistoryFull.slice(0, state.analysisViewPly);
      state.playGame.reset(baseFen);
      for (let i = 0; i < activeMoves.length; i++) {
        state.playGame.makeMove(activeMoves[i].uci);
      }
      state.playHistoryFull = [...state.playGame.history];
      state.playViewPly = state.playHistoryFull.length;
      state.playClockSnapshots = [];
      state.playEvalCurve = [20];
      state.currentReview = null;
      state.analysisDetached = false;
      state.analysisModifiedByUser = false;
      state.adoptAnalysisIntoPlay = false;
    } else {
      state.adoptAnalysisIntoPlay = false;
      // Restore playGame to its latest live move if user had stepped back with ←
      if (state.playViewPly < state.playHistoryFull.length) {
        state.playGame.reset(state.playGame.initialFen || START_FEN);
        for (let i = 0; i < state.playHistoryFull.length; i++) {
          state.playGame.makeMove(state.playHistoryFull[i].uci);
        }
        state.playViewPly = state.playHistoryFull.length;
      }
    }
  }

  function switchTab(tabId, alreadySynced = false) {
    const previousTab = state.activeTab;
    state.activeTab = tabId;

    // Automatically restore Classic View & exit fullscreen when entering Analysis or Database
    if (tabId !== 'play' && state.immersiveMode) {
      state.immersiveMode = false;
      state.manualWindowedImmersive = false;
      applyImmersiveDOMState();
      if (isAppFullscreen()) requestAppFullscreen(false);
      saveUserPreferences();
    }

    // Clean up any active drag, promotion modal, or selection when switching tabs
    cancelActiveDrag();
    closePromotionModal(false);
    state.selectedSq = null;
    state.legalForSelected = [];

    document.querySelectorAll('.tab-btn').forEach((b) => {
      const isAct = b.dataset.tab === tabId;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', String(isAct));
    });
    document.querySelectorAll('.tab-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `pane-${tabId}`);
    });

    if (tabId === 'play') {
      state.clockPaused = false;
      if (el.moveCoachFeedback) {
        el.moveCoachFeedback.textContent = '';
      }
      if (state.analysisStream) {
        state.analysisStream.close();
        state.analysisStream = null;
      }
      if (previousTab === 'analysis' || previousTab === 'review') {
        syncAnalysisPositionToPlayIfNeeded();
      }

      const playStatus = state.playGame.getGameStatus();
      if (!playStatus.over && !state.gameEndedReason) {
        state.gameActive = true;
        document.getElementById('liveGameDot')?.classList.add('visible');
        el.modeStatusBadge.textContent = state.playerColor === 'human' ? '2P' : 'Activo';
        updateLivePlayEval(state.playGame, state.playViewPly);
        if (state.playerColor !== 'human' && state.playGame.turn !== state.playerColor && !state.engineThinking) {
          triggerEnginePlayMove();
        }
      } else {
        state.gameActive = false;
        document.getElementById('liveGameDot')?.classList.remove('visible');
        el.modeStatusBadge.textContent = 'Finalizada';
        if (StockfishEvalBarController.terminalResult) {
          StockfishEvalBarController.refreshDisplay();
        }
      }
    } else if (tabId === 'analysis') {
      state.clockPaused = true;
      el.modeStatusBadge.textContent = 'Análisis';
      // Copy the current Play game only if analysis is not detached into an independent FEN/DB/custom analysis
      if (!alreadySynced && !state.analysisDetached && (previousTab === 'play' || !state.analysisModifiedByUser)) {
        syncPlayGameToAnalysis(state.playViewPly);
      }
      evaluateCurrentMoveInAnalysis();
      startAnalysisStream();
    } else if (tabId === 'review') {
      state.clockPaused = true;
      state.boardEditorActive = false;
      document.getElementById('boardEditorPanel')?.classList.remove('open');
      if (state.analysisStream) {
        state.analysisStream.close();
        state.analysisStream = null;
      }
      el.modeStatusBadge.textContent = 'Base';
      if (previousTab === 'play' && state.playHistoryFull.length > 0) {
        syncPlayGameToAnalysis(state.playHistoryFull.length);
      }
      loadDatabaseGames();
    }

    disarmResignButton();
    updateEngineThinkingUI();
    syncClockTimerState();
    syncReturnToLiveIndicator();
    syncPlaySetupUI();
    applyBoardPreferencesUI();
    scheduleLayoutAdjust();
    renderBoard();
    renderMoveSheet();
    renderEvalChart();
  }

  let resignArmTimer = null;
  let resignArmed = false;

  function disarmResignButton() {
    if (resignArmTimer) {
      clearTimeout(resignArmTimer);
      resignArmTimer = null;
    }
    if (!resignArmed) return;
    resignArmed = false;
    const btn = document.getElementById('btnResignGame');
    if (btn) {
      btn.classList.remove('armed');
      btn.innerHTML = `${uiIcon('flag')}<span>Rendirse</span>`;
      btn.title = 'Rendirse (doble clic para confirmar)';
    }
  }

  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    const applyPieceChoice = (val) => {
      if (!VALID_PIECE_THEMES.includes(val)) return;
      state.pieceTheme = val;
      if (window.AvalosPieces && window.AvalosPieces.preloadPieceTheme) {
        window.AvalosPieces.preloadPieceTheme(val);
      }
      if (!SPECIAL_PIECE_THEMES.has(val)) state.prevModernPieceTheme = val;
      syncThemeControlsUI();
      saveUserPreferences();
      renderBoard();
      if (state.boardEditorActive) renderEditorPalette();
    };

    const applyBoardChoice = (val) => {
      if (!VALID_BOARD_THEMES.includes(val)) return;
      state.boardTheme = val;
      if (!SPECIAL_BOARD_THEMES.has(val)) state.prevModernBoardTheme = val;
      syncThemeControlsUI();
      saveUserPreferences();
    };

    const uiColorSchemeSelect = document.getElementById('uiColorSchemeSelect');
    if (uiColorSchemeSelect) {
      uiColorSchemeSelect.onchange = (ev) => {
        const nextScheme = ev.target.value;
        if (!VALID_UI_THEMES.includes(nextScheme)) return;
        const prevScheme = state.uiColorScheme;
        if (!SPECIAL_PIECE_THEMES.has(state.pieceTheme)) state.prevModernPieceTheme = state.pieceTheme;
        if (!SPECIAL_BOARD_THEMES.has(state.boardTheme)) state.prevModernBoardTheme = state.boardTheme;

        state.uiColorScheme = nextScheme;
        document.documentElement.setAttribute('data-theme', state.uiColorScheme);

        // Auto-pair signature board & pieces for Classic, Neon Yellow, and Kids; restore user's modern choices when leaving
        if (nextScheme === 'classic' && prevScheme !== 'classic') {
          state.pieceTheme = 'fritz';
          state.boardTheme = 'fritz';
        } else if (nextScheme === 'neon' && prevScheme !== 'neon') {
          if (SPECIAL_PIECE_THEMES.has(state.pieceTheme)) state.pieceTheme = state.prevModernPieceTheme || 'merida';
          state.boardTheme = 'neon';
        } else if (nextScheme === 'kids' && prevScheme !== 'kids') {
          state.pieceTheme = 'kids';
          state.boardTheme = 'kids';
        } else if (nextScheme !== 'classic' && nextScheme !== 'neon' && nextScheme !== 'kids') {
          if (SPECIAL_PIECE_THEMES.has(state.pieceTheme)) state.pieceTheme = state.prevModernPieceTheme || 'merida';
          if (SPECIAL_BOARD_THEMES.has(state.boardTheme)) state.boardTheme = state.prevModernBoardTheme || 'walnut';
        }

        syncThemeControlsUI();
        syncMetaThemeColor();
        renderBoard();
        if (state.boardEditorActive) renderEditorPalette();
        saveUserPreferences();
        StockfishEvalBarController.refreshDisplay();
        renderArrowsOverlay();
        renderEvalChart();
        requestAnimationFrame(() => autoAdjustLayout());
      };
    }
    if (window.matchMedia) {
      try {
        window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
          syncMetaThemeColor();
          StockfishEvalBarController.refreshDisplay();
          renderEvalChart();
        });
      } catch (e) {}
    }

    document.getElementById('pieceThemeSelect').onchange = (ev) => applyPieceChoice(ev.target.value);
    const immPieceSel = document.getElementById('immPieceSelect');
    if (immPieceSel) immPieceSel.onchange = (ev) => applyPieceChoice(ev.target.value);

    document.getElementById('boardThemeSelect').onchange = (ev) => applyBoardChoice(ev.target.value);
    const immBoardSel = document.getElementById('immBoardSelect');
    if (immBoardSel) immBoardSel.onchange = (ev) => applyBoardChoice(ev.target.value);

    const toggleSoundSetting = () => {
      window.AvalosAudio.enabled = !window.AvalosAudio.enabled;
      syncSoundIconsUI();
      saveUserPreferences();
    };
    document.getElementById('soundToggleBtn').onclick = toggleSoundSetting;
    const btnImmSound = document.getElementById('btnImmSound');
    if (btnImmSound) btnImmSound.onclick = toggleSoundSetting;

    const btnImmToggle = document.getElementById('immersiveToggleBtn');
    if (btnImmToggle) {
      btnImmToggle.onclick = () => setImmersiveMode(!state.immersiveMode);
    }
    const btnExitImm = document.getElementById('btnExitImmersive');
    if (btnExitImm) {
      btnExitImm.onclick = () => setImmersiveMode(false);
    }
    const btnImmToggleEval = document.getElementById('btnImmToggleEval');
    if (btnImmToggleEval) {
      btnImmToggleEval.onclick = () => {
        state.immersiveHideEval = !state.immersiveHideEval;
        applyImmersiveDOMState();
        saveUserPreferences();
      };
    }
    const btnImmFullscreen = document.getElementById('btnImmFullscreen');
    if (btnImmFullscreen) {
      const rootEl = document.documentElement;
      const reqFs = rootEl?.requestFullscreen || rootEl?.webkitRequestFullscreen;
      const fsEnabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
      const canBrowserFs = !!(fsEnabled && typeof reqFs === 'function');
      const canFullscreen = isNativeFullscreenSupported() || canBrowserFs;
      if (!canFullscreen) {
        btnImmFullscreen.style.display = 'none';
      } else {
        const onBrowserFullscreenChange = () => {
          const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
          syncFullscreenButtonUI();
          if (!isFs && state.immersiveMode && !state.manualWindowedImmersive && !isNativeFullscreenSupported()) {
            setImmersiveMode(false, true);
            return;
          }
          scheduleLayoutAdjust();
        };
        document.addEventListener('fullscreenchange', onBrowserFullscreenChange);
        document.addEventListener('webkitfullscreenchange', onBrowserFullscreenChange);
        btnImmFullscreen.onclick = async () => {
          const currentlyFs = isAppFullscreen();
          state.manualWindowedImmersive = currentlyFs;
          await requestAppFullscreen(!currentlyFs);
          scheduleLayoutAdjust();
        };
        syncFullscreenButtonUI();
      }
    }

    const aboutModalEl = document.getElementById('aboutModal');
    const shortcutsModalEl = document.getElementById('shortcutsModal');
    const openAbout = () => openAccessibleModal(aboutModalEl);
    document.getElementById('aboutBtn').onclick = openAbout;
    const shortcutsBtn = document.getElementById('shortcutsBtn');
    if (shortcutsBtn && shortcutsModalEl) {
      shortcutsBtn.onclick = () => openAccessibleModal(shortcutsModalEl);
    }

    // Settings / Appearance Popover
    const toggleSettingsPopover = (forceOpen = null) => {
      const pop = el.settingsPopover;
      const btn = el.settingsPopoverBtn;
      if (!pop || !btn) return;
      const isOpen = !pop.hidden;
      const next = forceOpen === null ? !isOpen : !!forceOpen;
      if (!next) AvalosDropdown.close(false);
      pop.hidden = !next;
      btn.setAttribute('aria-expanded', String(next));
      if (next) {
        const rect = btn.getBoundingClientRect();
        pop.style.top = `${Math.round(rect.bottom + 6)}px`;
        pop.style.right = `${Math.max(10, Math.round((window.innerWidth || 1280) - rect.right))}px`;
      }
    };
    if (el.settingsPopoverBtn) {
      el.settingsPopoverBtn.onclick = (ev) => {
        ev.stopPropagation();
        toggleSettingsPopover();
      };
    }
    const btnCloseSettings = document.getElementById('btnCloseSettingsPopover');
    if (btnCloseSettings) btnCloseSettings.onclick = () => toggleSettingsPopover(false);
    document.addEventListener('mousedown', (ev) => {
      if (!el.settingsPopover || el.settingsPopover.hidden) return;
      if (el.settingsPopover.contains(ev.target)) return;
      if (el.settingsPopoverBtn?.contains(ev.target)) return;
      if (el.dropdownMenu?.contains(ev.target)) return;
      toggleSettingsPopover(false);
    });

    const optShowEvalBar = document.getElementById('optShowEvalBar');
    if (optShowEvalBar) {
      optShowEvalBar.onchange = () => {
        state.showPlayEvalBar = !!optShowEvalBar.checked;
        applyBoardPreferencesUI();
        saveUserPreferences();
        scheduleLayoutAdjust();
      };
    }
    const optAutoQueen = document.getElementById('optAutoQueen');
    if (optAutoQueen) {
      optAutoQueen.onchange = () => {
        state.autoQueen = !!optAutoQueen.checked;
        saveUserPreferences();
        showToast(state.autoQueen ? 'Auto-coronación a Dama activada (Shift para elegir)' : 'Selector de coronación activado');
      };
    }
    const optShowCoords = document.getElementById('optShowCoords');
    if (optShowCoords) {
      optShowCoords.onchange = () => {
        state.showCoords = !!optShowCoords.checked;
        applyBoardPreferencesUI();
        saveUserPreferences();
      };
    }
    document.getElementById('btnCloseAboutModal').onclick = () => {
      closeAccessibleModal(aboutModalEl);
    };
    const btnOpenShortcuts = document.getElementById('btnOpenShortcutsFromAbout');
    if (btnOpenShortcuts && shortcutsModalEl) {
      btnOpenShortcuts.onclick = () => {
        closeAccessibleModal(aboutModalEl);
        openAccessibleModal(shortcutsModalEl);
      };
    }
    const closeShortcuts = () => closeAccessibleModal(shortcutsModalEl);
    const btnCloseShortcuts = document.getElementById('btnCloseShortcutsModal');
    const btnAcceptShortcuts = document.getElementById('btnAcceptShortcutsModal');
    if (btnCloseShortcuts) btnCloseShortcuts.onclick = closeShortcuts;
    if (btnAcceptShortcuts) btnAcceptShortcuts.onclick = closeShortcuts;

    const eloSlider = document.getElementById('eloSlider');
    eloSlider.oninput = () => {
      state.playElo = parseInt(eloSlider.value, 10);
      syncEloSliderToEngine(false);
      updatePlayerBarsUI();
      saveUserPreferences();
    };
    document.querySelectorAll('#eloPresetsRow .elo-preset-btn').forEach((btn) => {
      btn.onclick = () => {
        const eng = ENGINE_INFO[state.playEngineId] || ENGINE_INFO.stockfish;
        state.playElo = btn.dataset.elo === 'max' ? eng.eloMax : parseInt(btn.dataset.elo, 10);
        syncEloSliderToEngine(false);
        updatePlayerBarsUI();
        saveUserPreferences();
      };
    });

    const btnTogglePlaySetup = document.getElementById('btnTogglePlaySetup');
    if (btnTogglePlaySetup) {
      btnTogglePlaySetup.onclick = () => {
        state.playSetupExpanded = !state.playSetupExpanded;
        syncPlaySetupUI();
      };
    }
    const btnQuickNewGame = document.getElementById('btnQuickNewGame');
    if (btnQuickNewGame) {
      btnQuickNewGame.onclick = () => {
        saveUserPreferences();
        startNewPlayGame();
      };
    }
    const btnReturnLiveNow = document.getElementById('btnReturnLiveNow');
    if (btnReturnLiveNow) {
      btnReturnLiveNow.onclick = () => goToPly(state.playHistoryFull.length);
    }

    const timeControlSelect = document.getElementById('timeControlSelect');
    if (timeControlSelect) {
      timeControlSelect.onchange = () => {
        saveUserPreferences();
        if (state.playHistoryFull.length === 0) {
          startNewPlayGame();
        } else {
          document.getElementById('btnNewGame')?.classList.add('has-pending-change');
          showToast('Nuevo tiempo listo — clic en «Nueva» para iniciar');
        }
      };
    }

    const playerColorSelect = document.getElementById('playerColorSelect');
    if (playerColorSelect) {
      playerColorSelect.onchange = () => {
        saveUserPreferences();
        if (state.playHistoryFull.length === 0) {
          startNewPlayGame();
        } else {
          document.getElementById('btnNewGame')?.classList.add('has-pending-change');
          showToast('Nuevo color listo — clic en «Nueva» para iniciar');
        }
      };
    }

    const startNewFromBtn = () => {
      saveUserPreferences();
      startNewPlayGame();
    };
    document.getElementById('btnNewGame').onclick = startNewFromBtn;
    const btnImmNewGame = document.getElementById('btnImmNewGame');
    if (btnImmNewGame) btnImmNewGame.onclick = startNewFromBtn;

    const performPlayUndo = () => {
      if (state.activeTab !== 'play' || state.playHistoryFull.length === 0) return;
      playSessionSeq++;
      cancelActiveDrag();
      closePromotionModal(false);
      state.engineThinking = false;
      state.gameEndedReason = null;
      state.premove = null;
      state.premoveSelectedSq = null;
      StockfishEvalBarController.terminalResult = null;
      state.selectedSq = null;
      state.legalForSelected = [];
      state.userArrows = [];
      state.userHighlights.clear();
      // Always restore to live game ply before undoing so viewing a past ply with ← never truncates extra moves
      if (state.playViewPly < state.playHistoryFull.length) {
        state.playGame.reset(state.playGame.initialFen || START_FEN);
        for (let i = 0; i < state.playHistoryFull.length; i++) {
          state.playGame.makeMove(state.playHistoryFull[i].uci);
        }
      }
      state.gameActive = true;
      el.modeStatusBadge.textContent = state.playerColor === 'human' ? '2P' : 'Activo';
      document.getElementById('liveGameDot')?.classList.add('visible');
      state.playGame.undoMove();
      if (state.playerColor !== 'human' && state.playGame.turn !== state.playerColor && state.playGame.history.length > 0) {
        state.playGame.undoMove();
      }
      const newLen = state.playGame.history.length;
      if (state.timeControlBase > 0) {
        const snap = state.playClockSnapshots[newLen];
        if (snap) {
          state.whiteTime = snap.w;
          state.blackTime = snap.b;
        }
        if (state.whiteTime <= 0) state.whiteTime = Math.min(state.timeControlBase, 10);
        if (state.blackTime <= 0) state.blackTime = Math.min(state.timeControlBase, 10);
      }
      state.playClockSnapshots = state.playClockSnapshots.slice(0, newLen);
      state.playHistoryFull = [...state.playGame.history];
      state.playViewPly = state.playHistoryFull.length;
      state.playEvalCurve = state.playEvalCurve.slice(0, state.playViewPly + 1);
      disarmResignButton();
      updateEngineThinkingUI();
      syncReturnToLiveIndicator();
      syncPlaySetupUI();
      renderBoard();
      renderMoveSheet();
      renderEvalChart();
      syncClockTimerState();
      updateLivePlayEval(state.playGame, state.playViewPly);
      // If playing Black and undoing back to ply 0 (White engine's turn), trigger engine move instead of freezing!
      if (state.playerColor !== 'human' && state.playGame.turn !== state.playerColor && !state.playGame.getGameStatus().over) {
        triggerEnginePlayMove();
      }
    };
    document.getElementById('btnUndoPlayMove').onclick = performPlayUndo;
    const btnImmUndo = document.getElementById('btnImmUndo');
    if (btnImmUndo) btnImmUndo.onclick = performPlayUndo;

    document.getElementById('btnHintMove').onclick = async () => {
      if (state.activeTab !== 'play' || !state.gameActive || state.engineThinking) return;
      // Snap back to live game ply before computing hint
      if (state.playViewPly < state.playHistoryFull.length) {
        goToPly(state.playHistoryFull.length);
      }
      if (state.playGame.getGameStatus().over) return;
      if (state.playerColor !== 'human' && state.playGame.turn !== state.playerColor) return;
      const myHintSession = playSessionSeq;
      const startPly = state.playGame.history.length;
      const uciMoves = state.playGame.history.map((m) => m.uci);
      const baseFen = state.playGame.initialFen || 'startpos';
      const showHint = (bestMove) => {
        const san = formatUciToSanOnPosition(state.playGame.initialFen || START_FEN, uciMoves, bestMove) || bestMove;
        state.userArrows = [{ fromSq: bestMove.slice(0, 2), toSq: bestMove.slice(2, 4) }];
        renderArrowsOverlay();
        showToast(`★ Sugerencia: ${san} (${bestMove.slice(0, 2)} → ${bestMove.slice(2, 4)})`);
      };
      try {
        const data = await enginePlay({
          engineId: 'stockfish',
          role: 'hint',
          fen: baseFen,
          moves: uciMoves,
          movetime: 700,
          elo: 3640
        });
        if (data.cancelled) return;
        if (myHintSession !== playSessionSeq || state.activeTab !== 'play' || state.playGame.history.length !== startPly) return;
        if (data.bestMove) {
          showHint(data.bestMove);
        }
      } catch (e) {
        const localRes = window.AvalosLocalEngine.searchRoot({
          fen: state.playGame.initialFen || START_FEN,
          moves: uciMoves,
          engineId: 'stockfish',
          multiPv: 1,
          timeLimitMs: 320
        });
        if (localRes.bestMove && myHintSession === playSessionSeq && state.activeTab === 'play' && state.playGame.history.length === startPly) {
          showHint(localRes.bestMove);
        }
      }
    };

    const btnImmHint = document.getElementById('btnImmHint');
    if (btnImmHint) {
      btnImmHint.onclick = () => document.getElementById('btnHintMove').onclick();
    }

    const btnResign = document.getElementById('btnResignGame');
    btnResign.onclick = () => {
      if (!state.gameActive) return;
      if (!resignArmed) {
        resignArmed = true;
        btnResign.classList.add('armed');
        btnResign.textContent = '¿Seguro?';
        btnResign.title = 'Haz clic otra vez para confirmar la rendición';
        if (resignArmTimer) clearTimeout(resignArmTimer);
        resignArmTimer = setTimeout(() => disarmResignButton(), 3500);
        return;
      }
      disarmResignButton();
      playSessionSeq++;
      state.engineThinking = false;
      updateEngineThinkingUI();
      const winColor = state.playerColor === 'human'
        ? (getLivePlayTurn() === 'w' ? 'b' : 'w')
        : (state.playerColor === 'b' ? 'w' : 'b');
      handleGameOver({
        over: true,
        reason: 'resign',
        winner: winColor,
        result: winColor === 'w' ? '1-0' : '0-1',
        title: 'Partida Finalizada por Rendición'
      });
    };

    // Quick Simultaneous Analysis & Analysis Tab Toolbar
    document.getElementById('btnQuickAnalyze').onclick = () => jumpToSimultaneousAnalysis();
    document.getElementById('btnReturnToGame').onclick = () => {
      // Do NOT clear boardEditorActive prematurely: switchTab('play') -> syncAnalysisPositionToPlayIfNeeded() validates & adopts it
      switchTab('play');
    };
    document.getElementById('btnSyncFromGame').onclick = () => {
      syncPlayGameToAnalysis(state.playViewPly);
      renderBoard();
      renderMoveSheet();
      evaluateCurrentMoveInAnalysis();
      startAnalysisStream();
    };
    document.getElementById('btnNewCleanAnalysis').onclick = () => startNewCleanAnalysis();

    // Visual Board Editor Controls ("Acomodar Piezas")
    const btnToggleEditor = document.getElementById('btnToggleBoardEditor');
    if (btnToggleEditor) {
      btnToggleEditor.onclick = () => {
        if (state.boardEditorActive) {
          finishBoardEditorAndAnalyze();
        } else {
          openBoardEditor();
        }
      };
    }

    const btnEditorKingsOnly = document.getElementById('btnEditorKingsOnly');
    if (btnEditorKingsOnly) {
      btnEditorKingsOnly.onclick = () => {
        state.analysisGame.board.fill(null);
        state.analysisGame.board[4] = { color: 'w', type: 'k' };
        state.analysisGame.board[60] = { color: 'b', type: 'k' };
        state.analysisGame.halfMoves = 0;
        state.analysisGame.fullMoves = 1;
        state.analysisGame.fenSyntaxError = null;
        state.analysisHistoryFull = [];
        state.analysisViewPly = 0;
        state.selectedSq = null;
        state.editorTool = { mode: 'piece', color: 'w', type: 'q' };
        renderEditorPalette();
        syncEditorFenPreview();
        renderBoard();
      };
    }

    const btnEditorPlayFromHere = document.getElementById('btnEditorPlayFromHere');
    if (btnEditorPlayFromHere) {
      btnEditorPlayFromHere.onclick = () => {
        if (finishBoardEditorAndAnalyze()) {
          switchTab('play');
          showToast('✓ Posición personalizada lista para jugar');
        }
      };
    }

    const btnEditorEmpty = document.getElementById('btnEditorEmptyBoard');
    if (btnEditorEmpty) {
      btnEditorEmpty.onclick = () => {
        state.analysisGame.board.fill(null);
        state.analysisGame.halfMoves = 0;
        state.analysisGame.fullMoves = 1;
        state.analysisGame.fenSyntaxError = null;
        state.analysisHistoryFull = [];
        state.analysisViewPly = 0;
        state.selectedSq = null;
        // Default tool to White King so user can place kings & pieces right away
        state.editorTool = { mode: 'piece', color: 'w', type: 'k' };
        renderEditorPalette();
        syncEditorFenPreview();
        renderBoard();
      };
    }

    const btnEditorStart = document.getElementById('btnEditorStartBoard');
    if (btnEditorStart) {
      btnEditorStart.onclick = () => {
        state.analysisGame.reset(START_FEN);
        state.analysisHistoryFull = [];
        state.analysisViewPly = 0;
        state.selectedSq = null;
        syncEditorFenPreview();
        renderBoard();
      };
    }

    const btnTurnW = document.getElementById('btnEditorTurnW');
    const btnTurnB = document.getElementById('btnEditorTurnB');
    if (btnTurnW && btnTurnB) {
      btnTurnW.onclick = () => {
        state.editorTurn = 'w';
        renderEditorPalette();
        syncEditorFenPreview();
      };
      btnTurnB.onclick = () => {
        state.editorTurn = 'b';
        renderEditorPalette();
        syncEditorFenPreview();
      };
    }

    const btnEditorDone = document.getElementById('btnEditorDoneAnalyze');
    if (btnEditorDone) {
      btnEditorDone.onclick = () => finishBoardEditorAndAnalyze();
    }

    document.getElementById('btnCopyAnalysisFen').onclick = () => {
      const fen = state.analysisGame.toFen();
      el.analysisCustomInput.value = fen;
      copyTextToClipboard(fen, '✓ Código FEN copiado al portapapeles');
    };
    document.getElementById('btnApplyAnalysisInput').onclick = () => applyCustomAnalysisInput();
    el.analysisCustomInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        applyCustomAnalysisInput();
      }
    });

    document.getElementById('btnCompareAll3').onclick = () => compareAllThreeEngines();

    // Board Navigation Buttons
    const performFlipBoard = () => {
      cancelActiveDrag();
      state.flipped = !state.flipped;
      StockfishEvalBarController.refreshDisplay();
      updateEngineThinkingUI();
      renderBoard();
      updateClockUI();
    };
    document.getElementById('btnFirstMove').onclick = () => goToPly(0);
    document.getElementById('btnPrevMove').onclick = () => goToPly(getActiveViewPly() - 1);
    document.getElementById('btnNextMove').onclick = () => goToPly(getActiveViewPly() + 1);
    document.getElementById('btnLastMove').onclick = () => goToPly(getActiveHistory().length);
    const btnImmPrev = document.getElementById('btnImmPrev');
    const btnImmNext = document.getElementById('btnImmNext');
    if (btnImmPrev) btnImmPrev.onclick = () => goToPly(getActiveViewPly() - 1);
    if (btnImmNext) btnImmNext.onclick = () => goToPly(getActiveViewPly() + 1);
    document.getElementById('btnFlipBoard').onclick = performFlipBoard;
    const btnImmFlip = document.getElementById('btnImmFlip');
    if (btnImmFlip) btnImmFlip.onclick = performFlipBoard;

    // Close modals when clicking or tapping outside the card (backdrop click / touch)
    ['gameOverModal', 'pgnModal', 'aboutModal', 'shortcutsModal', 'promotionModal'].forEach((modalId) => {
      const modalEl = document.getElementById(modalId);
      if (modalEl) {
        let touchStartedOnBackdrop = false;
        const closeModal = () => {
          if (modalId === 'promotionModal') closePromotionModal();
          else closeAccessibleModal(modalEl);
        };
        modalEl.addEventListener('mousedown', (ev) => {
          if (ev.target === modalEl) closeModal();
        });
        modalEl.addEventListener('touchstart', (ev) => {
          touchStartedOnBackdrop = (ev.target === modalEl);
        }, { passive: true });
        modalEl.addEventListener('touchend', (ev) => {
          if (touchStartedOnBackdrop && ev.target === modalEl) {
            ev.preventDefault();
            closeModal();
          }
          touchStartedOnBackdrop = false;
        });
        modalEl.addEventListener('touchcancel', () => {
          touchStartedOnBackdrop = false;
        });
      }
    });

    // Keyboard Shortcuts & Accessible Modal Focus Trap
    window.addEventListener('keydown', (ev) => {
      const openModalEl = ['promotionModal', 'gameOverModal', 'pgnModal', 'aboutModal', 'shortcutsModal']
        .map((id) => document.getElementById(id))
        .find((m) => m && m.classList.contains('open'));

      if (promoActionByKey && state.pendingPromotion && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        const fn = promoActionByKey[ev.key.toLowerCase()];
        if (fn) {
          ev.preventDefault();
          fn();
          return;
        }
      }

      if (ev.key === 'Tab' && openModalEl) {
        const focusables = Array.from(
          openModalEl.querySelectorAll('button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter((node) => node.offsetParent !== null);
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (ev.shiftKey && document.activeElement === first) {
            ev.preventDefault();
            last.focus();
          } else if (!ev.shiftKey && document.activeElement === last) {
            ev.preventDefault();
            first.focus();
          }
        }
        return;
      }

      if (ev.key === 'F11') {
        ev.preventDefault();
        setImmersiveMode(!state.immersiveMode);
        return;
      }

      if (ev.key === 'Escape') {
        if (AvalosDropdown.isOpen()) {
          AvalosDropdown.close(true);
          return;
        }
        if (el.settingsPopover && !el.settingsPopover.hidden) {
          toggleSettingsPopover(false);
          return;
        }
        if (state.pendingPromotion || document.getElementById('promotionModal')?.classList.contains('open')) {
          closePromotionModal();
          return;
        }
        if (state.premove || state.premoveSelectedSq !== null) {
          state.premove = null;
          state.premoveSelectedSq = null;
          updateSelectionInDom();
          return;
        }
        let hadOpenModal = false;
        ['aboutModal', 'shortcutsModal', 'pgnModal', 'gameOverModal'].forEach((id) => {
          const m = document.getElementById(id);
          if (m && m.classList.contains('open')) {
            hadOpenModal = true;
            closeAccessibleModal(m);
          }
        });
        if (state.drag.active) {
          cancelActiveDrag();
          return;
        }
        if (!hadOpenModal && state.immersiveMode) {
          setImmersiveMode(false);
        }
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const tag = ev.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.target?.isContentEditable) return;
      if (openModalEl || state.boardEditorActive) return;

      if (ev.key === 'ArrowLeft') { ev.preventDefault(); goToPly(getActiveViewPly() - 1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); goToPly(getActiveViewPly() + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); goToPly(0); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); goToPly(getActiveHistory().length); }
      else if (ev.key === 'f' || ev.key === 'F') {
        performFlipBoard();
      } else if (ev.key === 'a' || ev.key === 'A') {
        if (state.activeTab === 'play') {
          jumpToSimultaneousAnalysis();
        } else if (state.activeTab === 'review') {
          switchTab('analysis', true);
        }
      } else if (ev.key === 'z' || ev.key === 'Z') {
        setImmersiveMode(!state.immersiveMode);
      } else if (ev.key === 'h' || ev.key === 'H') {
        if (state.activeTab === 'play') document.getElementById('btnHintMove')?.onclick();
      } else if (ev.key === 'u' || ev.key === 'U') {
        if (state.activeTab === 'play') performPlayUndo();
      } else if (ev.key === '?') {
        ev.preventDefault();
        openAccessibleModal(shortcutsModalEl);
      }
    });

    // Review & Database Controls
    document.getElementById('btnRunGameReview').onclick = () => executeFullGameReview();
    const btnCancelReview = document.getElementById('btnCancelReview');
    if (btnCancelReview) {
      btnCancelReview.onclick = () => {
        resetPendingReviewState();
        showToast('Revisión cancelada');
      };
    }
    document.querySelectorAll('#reviewCountsGrid .review-count-chip').forEach((chip) => {
      chip.onclick = () => {
        const rev = state.currentReview;
        if (!rev || !Array.isArray(rev.moves) || !rev.moves.length) {
          showToast('Ejecutá «Revisar» primero para navegar momentos clave');
          return;
        }
        const cat = chip.dataset.revCat;
        const matches = [];
        for (let i = 0; i < rev.moves.length; i++) {
          const t = rev.moves[i]?.classification?.type;
          if (cat === 'best' ? (t === 'best' || t === 'excellent') : t === cat) {
            matches.push(i + 1);
          }
        }
        if (!matches.length) {
          showToast('No hay jugadas en esta categoría');
          return;
        }
        const cur = getActiveViewPly();
        const nextPly = matches.find((p) => p > cur) ?? matches[0];
        goToPly(nextPly);
      };
    });
    document.getElementById('btnSaveCurrentToDb').onclick = async () => {
      const isPlayCtx = state.activeTab === 'play';
      const g = buildFullGameSnapshot(isPlayCtx);
      const st = g.getGameStatus();
      const meta = getGameParticipantsMeta(isPlayCtx);
      const savedOk = await saveGameToDatabase({
        white: meta.white,
        black: meta.black,
        whiteElo: meta.whiteElo,
        blackElo: meta.blackElo,
        result: st.over ? st.result : '*',
        termination: st.over ? st.title : 'Guardado manual',
        gameObj: g
      });
      if (savedOk) {
        showToast('✓ Partida guardada en la Base de Datos');
      }
    };
    el.dbSearchInput.oninput = () => {
      if (dbSearchTimer) clearTimeout(dbSearchTimer);
      dbSearchTimer = setTimeout(() => loadDatabaseGames(), 150);
    };

    // PGN File Upload & Drag-and-Drop (Supports massive multi-game PGN files automatically saved in SQLite/local DB)
    const pgnFileInput = document.getElementById('pgnFileInput');
    const btnUploadPgnFile = document.getElementById('btnUploadPgnFile');
    const importPgnFileObject = async (file) => {
      if (!file) return;
      const origHtml = btnUploadPgnFile ? btnUploadPgnFile.innerHTML : '';
      if (btnUploadPgnFile) {
        btnUploadPgnFile.innerHTML = uiIcon('spinner');
        btnUploadPgnFile.disabled = true;
      }
      try {
        const rawText = (await file.text()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        const rawGames = /\[Event\s+"/.test(rawText)
          ? rawText.split(/\n(?=\[Event\s+")/g).filter((s) => s.trim())
          : [rawText];
        const batchSize = 2500;
        let lastLoadedGame = null;
        let totalImported = 0;

        for (let i = 0; i < rawGames.length; i += batchSize) {
          const chunkText = rawGames.slice(i, i + batchSize).join('\n\n');
          const data = await importBulkPgn(chunkText);
          totalImported += (data.importedCount || 0);
          if (data.lastGame) lastLoadedGame = data.lastGame;
        }

        switchTab('review', true);
        await loadDatabaseGames();
        if (lastLoadedGame) {
          await loadGameFromDbRecord(lastLoadedGame);
        }
        showToast(`✓ ${totalImported} partida(s) importada(s) correctamente`);
      } catch (err) {
        console.error('Error importing PGN file:', err);
        showToast(`! Error importando PGN: ${err.message || 'archivo inválido'}`, 3500);
      } finally {
        if (btnUploadPgnFile) {
          btnUploadPgnFile.innerHTML = origHtml;
          btnUploadPgnFile.disabled = false;
        }
        if (pgnFileInput) pgnFileInput.value = '';
      }
    };
    if (btnUploadPgnFile && pgnFileInput) {
      btnUploadPgnFile.onclick = () => pgnFileInput.click();
      pgnFileInput.onchange = (ev) => importPgnFileObject(ev.target.files && ev.target.files[0]);
    }

    let dragFileDepth = 0;
    window.addEventListener('dragenter', (ev) => {
      if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files')) {
        ev.preventDefault();
        dragFileDepth++;
        el.pgnDropOverlay?.classList.add('active');
      }
    });
    window.addEventListener('dragover', (ev) => {
      if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files')) {
        ev.preventDefault();
      }
    });
    window.addEventListener('dragleave', () => {
      if (dragFileDepth > 0) {
        dragFileDepth--;
        if (dragFileDepth === 0) el.pgnDropOverlay?.classList.remove('active');
      }
    });
    window.addEventListener('drop', (ev) => {
      dragFileDepth = 0;
      el.pgnDropOverlay?.classList.remove('active');
      const file = ev.dataTransfer?.files?.[0];
      if (file && /\.(pgn|txt)$/i.test(file.name)) {
        ev.preventDefault();
        importPgnFileObject(file);
      }
    });

    // PGN Modal
    const pgnModalEl = document.getElementById('pgnModal');
    document.getElementById('btnOpenPgnModal').onclick = () => {
      const isPlayCtx = state.activeTab === 'play';
      const g = buildFullGameSnapshot(isPlayCtx);
      const st = g.getGameStatus();
      const meta = getGameParticipantsMeta(isPlayCtx);
      document.getElementById('pgnTextarea').value = g.toPgn({
        White: meta.white,
        Black: meta.black,
        Result: st.over ? st.result : '*'
      });
      openAccessibleModal(pgnModalEl);
    };
    document.getElementById('btnClosePgnModal').onclick = () => {
      closeAccessibleModal(pgnModalEl);
    };
    document.getElementById('btnCopyPgn').onclick = () => {
      const txt = document.getElementById('pgnTextarea').value;
      copyTextToClipboard(txt, '✓ PGN copiado al portapapeles');
    };
    document.getElementById('btnImportPgn').onclick = async () => {
      const txt = document.getElementById('pgnTextarea').value.trim();
      if (!txt) return;
      try {
        const data = await importBulkPgn(txt);
        closeAccessibleModal(pgnModalEl);
        switchTab('review', true);
        await loadDatabaseGames();
        if (data.lastGame) {
          loadGameFromDbRecord(data.lastGame);
        }
        showToast(`✓ ${data.importedCount || 1} partida(s) importada(s)`);
      } catch (e) {
        state.analysisDetached = true;
        state.analysisGame.loadPgn(txt);
        state.analysisHistoryFull = [...state.analysisGame.history];
        state.analysisViewPly = state.analysisHistoryFull.length;
        closeAccessibleModal(pgnModalEl);
        switchTab('review', true);
        showToast('✓ PGN cargado en el tablero');
      }
    };

    // Checkmate Modal Buttons
    const gameOverModalEl = document.getElementById('gameOverModal');
    document.getElementById('modalBtnClose').onclick = () => {
      closeAccessibleModal(gameOverModalEl);
    };
    document.getElementById('modalBtnRematch').onclick = () => {
      closeAccessibleModal(gameOverModalEl);
      startNewPlayGame();
    };
    document.getElementById('modalBtnAnalyzePos').onclick = () => {
      closeAccessibleModal(gameOverModalEl);
      jumpToSimultaneousAnalysis();
    };
    document.getElementById('modalBtnReviewGame').onclick = () => {
      closeAccessibleModal(gameOverModalEl);
      syncPlayGameToAnalysis(state.playHistoryFull.length);
      switchTab('review', true);
      executeFullGameReview();
    };
  }

  // Snap board size to multiples of 8px so every chess square (1/8) has crisp integer pixel dimensions
  function snapBoardTo8(rawPx, minPx, maxPx) {
    const clamped = Math.max(minPx, Math.min(maxPx, Math.floor(rawPx)));
    const snapped = Math.floor(clamped / 8) * 8;
    return Math.max(minPx, snapped);
  }

  const cssVarCache = {};
  function setRootVar(name, val) {
    if (cssVarCache[name] !== val) {
      document.documentElement.style.setProperty(name, val);
      cssVarCache[name] = val;
    }
  }

  let layoutRafId = 0;
  function scheduleLayoutAdjust() {
    if (layoutRafId) return;
    layoutRafId = requestAnimationFrame(() => {
      layoutRafId = 0;
      autoAdjustLayout();
    });
  }

  // Multi-resolution proportional layout engine (320px Mobile → Landscape Phone → Split-Screen → Laptop → FHD → 2K/4K)
  function autoAdjustLayout() {
    const rootEl = document.documentElement;
    const vvScale = window.visualViewport?.scale || 1;
    const rawW = rootEl.clientWidth > 0 ? Math.min(rootEl.clientWidth, window.innerWidth || rootEl.clientWidth) : (window.visualViewport?.width || window.innerWidth || 1280);
    const rawH = (vvScale > 1.02 || !window.visualViewport?.height)
      ? (window.innerHeight || 800)
      : window.visualViewport.height;
    const vw = Math.max(320, Math.floor(rawW));
    const vh = Math.max(320, Math.floor(rawH));

    const activeTag = document.activeElement?.tagName;
    const isInputFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
    const isCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const wasStacked = rootEl.getAttribute('data-layout') === 'stacked';
    const existingBoardSize = cssVarCache['--board-size'] || rootEl.style.getPropertyValue('--board-size');
    if (!state.immersiveMode && isInputFocused && (isCoarsePointer || wasStacked || vw <= 860) && existingBoardSize) {
      return;
    }

    // Read layout measurements BEFORE writing any :root CSS custom properties (zero layout thrash)
    const hudEl = state.immersiveMode ? document.getElementById('immersiveHudBar') : null;
    const measuredHudH = hudEl && hudEl.offsetHeight > 0 ? hudEl.offsetHeight : (vw <= 1040 ? 64 : 36);
    const headerEl = !state.immersiveMode ? document.querySelector('.top-header') : null;
    const measuredHeaderH = headerEl && headerEl.offsetHeight > 0 ? headerEl.offsetHeight : 0;

    // 1. Scale bar, gap & padding metrics smoothly with viewport dimensions
    let evalBarW = 26;
    let evalGap = 6;
    if (vw < 480) {
      evalBarW = 18;
      evalGap = 4;
    } else if (vw < 900 || vh <= 540) {
      evalBarW = 22;
      evalGap = 5;
    } else if (vw >= 2100 && vh >= 1100) {
      evalBarW = 32;
      evalGap = 8;
    }

    let playerBarH = 40;
    let quickBarH = 28;
    let stageGap = 5;
    let headerH = 44;
    let padY = 6;

    if (vh <= 540) {
      playerBarH = 28;
      quickBarH = 24;
      stageGap = 3;
      headerH = 36;
      padY = 3;
    } else if (vh <= 780) {
      playerBarH = 35;
      quickBarH = 26;
      stageGap = 4;
      headerH = 40;
      padY = 5;
    } else if (vh <= 960) {
      playerBarH = 39;
      quickBarH = 28;
      stageGap = 5;
      headerH = 44;
      padY = 6;
    } else if (vh <= 1200) {
      playerBarH = 42;
      quickBarH = 30;
      stageGap = 5;
      headerH = 46;
      padY = 8;
    } else {
      playerBarH = 46;
      quickBarH = 32;
      stageGap = 6;
      headerH = 50;
      padY = 10;
    }

    const padX = vw < 480 ? 8 : (vw < 960 ? 12 : (vw >= 2100 ? 28 : 16));
    const workspaceGap = vw < 960 ? 10 : (vw >= 2100 ? 26 : 18);
    const stageExtraH = playerBarH * 2 + stageGap * 2;
    const hideEvalForLayout = (state.immersiveMode && state.immersiveHideEval) || (state.activeTab === 'play' && !state.immersiveMode && !state.showPlayEvalBar);
    const stageExtraW = hideEvalForLayout ? 0 : (evalBarW + evalGap);

    setRootVar('--eval-bar-w', `${evalBarW}px`);
    setRootVar('--eval-gap', `${evalGap}px`);
    setRootVar('--stage-extra-w', `${stageExtraW}px`);
    setRootVar('--player-bar-h', `${playerBarH}px`);
    setRootVar('--quick-bar-h', `${quickBarH}px`);
    setRootVar('--stage-gap', `${stageGap}px`);
    setRootVar('--stage-extra-height', `${stageExtraH}px`);
    setRootVar('--header-h', `${headerH}px`);
    setRootVar('--workspace-pad-y', `${padY}px`);
    setRootVar('--workspace-pad-x', `${padX}px`);
    setRootVar('--workspace-gap', `${workspaceGap}px`);
    setRootVar('--board-optical-shift', '0px');

    // 2. IMMERSIVE / ZEN MODE: Maximize board across full viewport without overlapping HUD or clocks
    if (state.immersiveMode) {
      if (rootEl.getAttribute('data-layout') !== 'side-by-side') rootEl.setAttribute('data-layout', 'side-by-side');
      const hudTotalH = measuredHudH + 6;
      const maxImmHeight = vh - hudTotalH - padY * 2 - stageExtraH - 4;
      const maxImmWidth = vw - padX * 2 - stageExtraW - 4;
      const immBoard = snapBoardTo8(Math.min(maxImmHeight, maxImmWidth), 208, 1600);
      state.boardSizePx = immBoard;
      setRootVar('--board-size', `${immBoard}px`);
      rootEl.setAttribute('data-compact-board', immBoard < 440 ? 'true' : 'false');
      return;
    }

    // 3. Determine Stacked (Portrait / Phone / Short Landscape) vs Side-by-Side (Desktop / Laptop / Tablet Landscape)
    const fallbackHeaderH = vw <= 480 ? 112 : (vw <= 680 ? 84 : headerH);
    const actualHeaderH = measuredHeaderH > 0 ? measuredHeaderH : fallbackHeaderH;
    const sideBySideAvailH = vh - actualHeaderH - padY * 2 - stageExtraH - 4;
    const isStacked = vw < 640 || (vw <= 860 && vh >= vw) || vh <= 460 || sideBySideAvailH < 240;
    const nextLayout = isStacked ? 'stacked' : 'side-by-side';
    if (rootEl.getAttribute('data-layout') !== nextLayout) rootEl.setAttribute('data-layout', nextLayout);

    if (isStacked) {
      const maxByWidth = vw - padX * 2 - stageExtraW - 4;
      const maxByHeight = Math.max(224, Math.min(vh - actualHeaderH - stageExtraH - 18, Math.floor(vh * 0.68)));
      const stackedBoard = snapBoardTo8(Math.min(maxByWidth, maxByHeight), 224, 760);
      state.boardSizePx = stackedBoard;
      setRootVar('--board-size', `${stackedBoard}px`);
      rootEl.setAttribute('data-compact-board', stackedBoard < 440 ? 'true' : 'false');
      return;
    }

    // 4. SIDE-BY-SIDE MODE: Imposing Board + Sleek Console Panel + Optical Centering on Wide Screens
    let minPanelW = 340;
    let maxPanelW = 420;
    if (vw < 900) {
      minPanelW = 276;
      maxPanelW = 324;
    } else if (vw < 1180) {
      minPanelW = 310;
      maxPanelW = 370;
    } else if (vw < 1600) {
      minPanelW = 344;
      maxPanelW = 416;
    } else if (vw < 2100) {
      minPanelW = 376;
      maxPanelW = 460;
    } else {
      minPanelW = 420;
      maxPanelW = 540;
    }

    const availRowW = vw - padX * 2 - workspaceGap - 4;
    const preferredPanelW = Math.min(maxPanelW, Math.max(minPanelW, Math.round(availRowW * 0.29)));
    const maxByHeight = sideBySideAvailH;
    const maxByWidth = availRowW - preferredPanelW - stageExtraW;

    const idealBoard = snapBoardTo8(Math.min(maxByHeight, maxByWidth), 224, 1320);
    state.boardSizePx = idealBoard;

    const remainingForPanel = availRowW - (idealBoard + stageExtraW);
    const proportionalCap = vh <= 540 ? maxPanelW : Math.max(minPanelW, Math.round(idealBoard * 0.76));
    const idealPanelW = Math.max(minPanelW, Math.min(maxPanelW, proportionalCap, remainingForPanel));

    const totalUsedW = idealBoard + stageExtraW + workspaceGap + idealPanelW;
    const spareHorizontalW = Math.max(0, (vw - padX * 2) - totalUsedW);
    const desiredCenterShift = vw >= 1240 ? Math.round((idealPanelW + workspaceGap) * 0.36) : 0;
    const opticalShift = Math.max(0, Math.min(Math.floor(spareHorizontalW * 0.78), desiredCenterShift));

    setRootVar('--board-size', `${idealBoard}px`);
    setRootVar('--panel-width', `${idealPanelW}px`);
    setRootVar('--board-optical-shift', `${opticalShift}px`);
    rootEl.setAttribute('data-compact-board', idealBoard < 440 ? 'true' : 'false');
  }

  window.addEventListener('resize', scheduleLayoutAdjust);
  window.addEventListener('orientationchange', scheduleLayoutAdjust);
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', () => {
      if ((window.visualViewport.scale || 1) > 1.02) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      scheduleLayoutAdjust();
    });
  }
  if (typeof ResizeObserver !== 'undefined') {
    const headerNode = document.querySelector('.top-header');
    const hudNode = document.getElementById('immersiveHudBar');
    if (headerNode || hudNode) {
      const ro = new ResizeObserver(() => scheduleLayoutAdjust());
      if (headerNode) ro.observe(headerNode);
      if (hudNode) ro.observe(hudNode);
    }
  }

  window.openAvalosAbout = function () {
    openAccessibleModal(document.getElementById('aboutModal'));
  };

  AvalosDropdown.initAll();
  autoAdjustLayout();
  loadUserPreferences();
  syncThemeControlsUI();
  renderDynamicEngineControls();
  scheduleLayoutAdjust();
  syncEloSliderToEngine(false);
  updateAnalysisEnginePillUI();
  bindEvents();
  startNewPlayGame();
  if (window.AvalosPieces && window.AvalosPieces.preloadPieceTheme) {
    window.AvalosPieces.preloadPieceTheme(state.pieceTheme);
  }
  loadEnginesFromBackend();
  setTimeout(() => loadDatabaseGames(), 350);
})();

}
