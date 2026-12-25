use avalos_chess_lib::engine_manager::{EngineManager, DEFAULT_ENGINES_DIR};
use avalos_chess_lib::utils::db::{GameDatabase, NewGameRequest};
use std::path::{Path, PathBuf};

fn workspace_root() -> PathBuf {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest_dir
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or(manifest_dir)
}

fn open_temp_db(label: &str) -> GameDatabase {
    let tmp_db = std::env::temp_dir().join(format!(
        "avalos_chess_tauri_test_{}_{}.db",
        label,
        std::process::id()
    ));
    let _ = std::fs::remove_file(&tmp_db);
    GameDatabase::open(&tmp_db).expect("open temp sqlite db")
}

#[test]
fn default_engines_dir_is_engines() {
    let manager = EngineManager::default();
    assert_eq!(manager.engines_dir(), Path::new(DEFAULT_ENGINES_DIR));
}

#[test]
fn frontend_sources_and_all_four_native_engines_are_available() {
    let root = workspace_root();

    // Verificar estructura modular del frontend TS/HTML (sin legado WASM/HTTP)
    let html = std::fs::read_to_string(root.join("index.html")).expect("read index.html");
    let ctrl = std::fs::read_to_string(root.join("frontend/app/controller.ts"))
        .expect("read controller.ts");
    let bridge = std::fs::read_to_string(root.join("frontend/api/tauriBackend.ts"))
        .expect("read tauriBackend.ts");

    assert!(html.contains("id=\"avalosDropdownMenu\""));
    assert!(html.contains("id=\"shortcutsModal\""));
    assert!(html.contains("id=\"reviewProgressWrap\""));
    assert!(html.contains("id=\"settingsPopover\""));
    assert!(html.contains("id=\"inlinePromoPicker\""));
    assert!(html.contains("id=\"playCompactBar\""));
    assert!(html.contains("id=\"eloPresetsRow\""));
    assert!(html.contains("id=\"btnCancelReview\""));
    assert!(html.contains("id=\"pgnDropOverlay\""));
    assert!(ctrl.contains("const UI_ICONS ="));
    assert!(ctrl.contains("const AvalosDropdown ="));
    assert!(ctrl.contains("requestAppFullscreen(true)"));
    assert!(ctrl.contains("ensureEvalChartDom"));
    assert!(ctrl.contains("disarmResignButton"));
    assert!(ctrl.contains("formatUciPvToSanTokens"));
    assert!(ctrl.contains("preloadPieceTheme"));
    assert!(!ctrl.contains("fetch('/api/"));
    assert!(!ctrl.contains("new EventSource"));
    assert!(bridge.contains("engine_review_stream"));
    assert!(bridge.contains("start_eval_bar"));
    assert!(bridge.contains("start_analysis_stream"));

    // Verificar los 4 motores UCI nativos configurados
    let engines_mgr = EngineManager::from_workspace(&root);
    let engines = engines_mgr.list_engines();
    assert_eq!(engines.len(), 4);
    let ids: Vec<&str> = engines.iter().map(|e| e.id.as_str()).collect();
    assert_eq!(ids, vec!["stockfish", "obsidian", "plentychess", "reckless"]);
    for eng in engines {
        assert!(eng.available, "Engine missing: {:?}", eng);
    }
}

#[test]
fn sqlite_games_crud_and_pgn_bulk_import() {
    let db = open_temp_db("games");

    // 1. Seeded classic games exist
    let list = db.list_games("").expect("list games");
    assert_eq!(list.total_count, 6);

    // 1b. Lightweight summary listing omits heavy pgn/review_json payloads
    let summary_list = db.list_games_summary("").expect("list summary");
    assert_eq!(summary_list.total_count, 6);
    let first_summary = &summary_list.games[0];
    assert_eq!(first_summary.pgn, "");
    assert!(first_summary.review_json.is_none());

    // 1c. On-demand get_game returns full PGN
    let full_game = db
        .get_game(first_summary.id)
        .expect("get game")
        .expect("game exists");
    assert!(
        !full_game.pgn.is_empty(),
        "Expected non-empty PGN on full game fetch"
    );

    // 2. Insert a new game
    let created = db
        .insert_game(NewGameRequest {
            title: Some("Lucas vs Obsidian 16.0".into()),
            event: None,
            white: Some("Lucas".into()),
            black: Some("Obsidian 16.0".into()),
            white_elo: Some(2000),
            black_elo: Some(3200),
            result: Some("1-0".into()),
            termination: None,
            eco: Some("C50".into()),
            opening_name: Some("Apertura Italiana".into()),
            time_control: None,
            engine_used: Some("obsidian".into()),
            date_played: None,
            pgn: Some("1. e4 e5 2. Nf3 Nc6 3. Bc4 1-0".into()),
            final_fen: None,
        })
        .expect("insert game");

    // 3. Bulk import PGN
    let bulk_pgn = "[Event \"Test 1\"]\n[White \"A\"]\n[Black \"B\"]\n[Result \"1-0\"]\n\n1. e4 e5 1-0\n\n[Event \"Test 2\"]\n[White \"C\"]\n[Black \"D\"]\n[Result \"0-1\"]\n\n1. d4 d5 0-1";
    let imported = db.import_bulk_pgn(bulk_pgn).expect("bulk import");
    assert_eq!(imported.imported_count, 2);
    assert_eq!(imported.total_count, 9);

    // 4. Delete created game
    db.delete_game(created.id).expect("delete game");
    assert!(db.get_game(created.id).expect("get deleted").is_none());
}

#[tokio::test]
async fn all_four_native_engines_return_valid_moves_via_compare() {
    let engines = EngineManager::from_workspace(workspace_root());
    let comps = engines
        .compare_all(
            "startpos".to_string(),
            vec!["e2e4".into(), "e7e5".into()],
            250,
        )
        .await;
    assert_eq!(comps.len(), 4);
    for comp in comps {
        let bm = comp.best_move.as_deref().unwrap_or("");
        assert!(
            bm.len() >= 4,
            "Engine {} did not return a valid move: {:?}",
            comp.engine_id,
            comp
        );
    }
    engines.shutdown_all().await;
}

#[tokio::test]
async fn engine_play_elo_and_game_review_work_end_to_end() {
    let engines = EngineManager::from_workspace(workspace_root());

    // 1. Play with ELO limiting on Obsidian (softmax calibration)
    let play_res = engines
        .run_search(
            "obsidian",
            "play",
            "startpos".to_string(),
            vec!["e2e4".into()],
            1,
            Some(220),
            None,
            Some(1600),
            None,
        )
        .await
        .expect("obsidian play");
    assert!(play_res.best_move.as_deref().unwrap_or("").len() >= 4);

    // 1b. Coach search twice on same position hits LRU evaluation cache consistently
    let c1 = engines
        .run_search(
            "stockfish",
            "coach",
            "startpos".to_string(),
            vec!["e2e4".into(), "e7e5".into()],
            1,
            Some(150),
            None,
            None,
            None,
        )
        .await
        .expect("coach 1");
    let c2 = engines
        .run_search(
            "stockfish",
            "coach",
            "startpos".to_string(),
            vec!["e2e4".into(), "e7e5".into()],
            1,
            Some(150),
            None,
            None,
            None,
        )
        .await
        .expect("coach 2");
    assert_eq!(c1.best_move, c2.best_move);

    // 2. Short game review using native Stockfish 19 with progress channel
    let uci_moves: Vec<String> = vec!["e2e4".into(), "e7e5".into(), "g1f3".into(), "b8c6".into()];
    let san_moves: Vec<String> = vec!["e4".into(), "e5".into(), "Nf3".into(), "Nc6".into()];
    let (prog_tx, mut prog_rx) = tokio::sync::mpsc::channel::<(usize, usize)>(16);

    let rev = engines
        .review_game_with_progress(
            "stockfish",
            "startpos",
            &uci_moves,
            &san_moves,
            60,
            Some(prog_tx),
        )
        .await
        .expect("review game");
    assert!(!rev.cancelled);
    assert_eq!(rev.moves.len(), 4);
    assert!(rev.white_accuracy > 0.0);

    let mut progress_count = 0usize;
    while prog_rx.try_recv().is_ok() {
        progress_count += 1;
    }
    assert!(
        progress_count >= 4,
        "Expected per-ply progress events, got {}",
        progress_count
    );

    engines.shutdown_all().await;
}
