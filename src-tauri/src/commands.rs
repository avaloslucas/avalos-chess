//! Comandos IPC de Tauri v2 (invoke + Channel) que exponen motores UCI y SQLite al frontend TS.

use crate::chess::{EngineSearchResult, ReviewResult};
use crate::engine_manager::{EngineInfoDto, EngineManager};
use crate::utils::db::{GameDatabase, GameRecord, GamesListResponse, ImportBulkResponse, NewGameRequest};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tauri::ipc::Channel;
use tauri::State;

#[derive(Clone)]
pub struct AppState {
    pub engines: EngineManager,
    pub db: Arc<GameDatabase>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppVersionInfo {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayRequest {
    pub engine_id: Option<String>,
    pub role: Option<String>,
    pub fen: Option<String>,
    #[serde(default)]
    pub moves: Vec<String>,
    pub movetime: Option<u64>,
    pub elo: Option<u32>,
    pub multipv: Option<u32>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareRequest {
    pub fen: Option<String>,
    #[serde(default)]
    pub moves: Vec<String>,
    pub movetime: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRequest {
    pub game_id: Option<i64>,
    pub fen: Option<String>,
    #[serde(default)]
    pub uci_moves: Vec<String>,
    #[serde(default)]
    pub san_moves: Vec<String>,
    pub engine_id: Option<String>,
    pub movetime_per_ply: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvalBarRequest {
    pub fen: Option<String>,
    pub depth: Option<u32>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisStreamRequest {
    pub engine_id: Option<String>,
    pub fen: Option<String>,
    #[serde(default)]
    pub moves: Vec<String>,
    pub multipv: Option<u32>,
    pub movetime: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateGameResponse {
    pub game: GameRecord,
    pub persisted: bool,
    pub storage_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteGameResponse {
    pub deleted: i64,
    pub persisted: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ReviewStreamEvent {
    Progress { current: usize, total: usize },
    Result { review: ReviewResult },
    Error { error: String },
}

#[tauri::command]
pub fn get_app_version() -> AppVersionInfo {
    AppVersionInfo {
        name: "Avalos Chess".to_string(),
        version: crate::APP_VERSION.to_string(),
    }
}

#[tauri::command]
pub fn list_engines(state: State<'_, AppState>) -> Vec<EngineInfoDto> {
    state.engines.list_engines()
}

#[tauri::command]
pub async fn engine_play(
    state: State<'_, AppState>,
    req: PlayRequest,
) -> Result<EngineSearchResult, String> {
    let engine_id = req.engine_id.as_deref().unwrap_or("stockfish");
    let role = req.role.as_deref().unwrap_or("play");
    let fen = req.fen.unwrap_or_else(|| "startpos".to_string());
    let movetime = req.movetime.unwrap_or(850).clamp(40, 15_000);
    let multipv = req.multipv.unwrap_or(1).clamp(1, 5);

    let res = state
        .engines
        .run_search(
            engine_id,
            role,
            fen,
            req.moves,
            multipv,
            Some(movetime),
            None,
            req.elo,
            None,
        )
        .await?;

    if role == "play" && !res.cancelled {
        let d = res.lines.first().map(|l| l.depth).unwrap_or(0);
        println!(
            "[play] motor={} ({}) elo={:?} movetime={}ms -> best={} (D{})",
            res.engine_name,
            res.engine_id,
            req.elo,
            movetime,
            res.best_move.as_deref().unwrap_or("-"),
            d
        );
    }

    Ok(res)
}

#[tauri::command]
pub async fn engine_compare(
    state: State<'_, AppState>,
    req: CompareRequest,
) -> Result<Vec<EngineSearchResult>, String> {
    let fen = req.fen.unwrap_or_else(|| "startpos".to_string());
    let movetime = req.movetime.unwrap_or(750).clamp(150, 3000);
    Ok(state.engines.compare_all(fen, req.moves, movetime).await)
}

#[tauri::command]
pub async fn engine_review(
    state: State<'_, AppState>,
    req: ReviewRequest,
) -> Result<ReviewResult, String> {
    let engine_id = req.engine_id.as_deref().unwrap_or("stockfish");
    let fen = req.fen.as_deref().unwrap_or("startpos");
    let movetime_per_ply = req.movetime_per_ply.unwrap_or(85);

    let review = state
        .engines
        .review_game(engine_id, fen, &req.uci_moves, &req.san_moves, movetime_per_ply)
        .await?;

    if !review.cancelled {
        if let Some(game_id) = req.game_id {
            if let Ok(json_str) = serde_json::to_string(&review) {
                let db = state.db.clone();
                let w_acc = review.white_accuracy;
                let b_acc = review.black_accuracy;
                let _ = tokio::task::spawn_blocking(move || {
                    db.save_review(game_id, w_acc, b_acc, &json_str)
                })
                .await;
            }
        }
    }

    Ok(review)
}

#[tauri::command]
pub async fn engine_review_stream(
    state: State<'_, AppState>,
    req: ReviewRequest,
    on_event: Channel<ReviewStreamEvent>,
) -> Result<ReviewResult, String> {
    let engine_id = req.engine_id.unwrap_or_else(|| "stockfish".to_string());
    let fen = req.fen.unwrap_or_else(|| "startpos".to_string());
    let movetime_per_ply = req.movetime_per_ply.unwrap_or(85);
    let game_id = req.game_id;

    let (prog_tx, mut prog_rx) = tokio::sync::mpsc::channel::<(usize, usize)>(32);
    let ch_prog = on_event.clone();

    let forwarder = tokio::spawn(async move {
        while let Some((current, total)) = prog_rx.recv().await {
            if ch_prog
                .send(ReviewStreamEvent::Progress { current, total })
                .is_err()
            {
                break;
            }
        }
    });

    let res = state
        .engines
        .review_game_with_progress(
            &engine_id,
            &fen,
            &req.uci_moves,
            &req.san_moves,
            movetime_per_ply,
            Some(prog_tx),
        )
        .await;

    let _ = forwarder.await;

    match res {
        Ok(review) => {
            if !review.cancelled {
                if let Some(gid) = game_id {
                    if let Ok(json_str) = serde_json::to_string(&review) {
                        let db = state.db.clone();
                        let w_acc = review.white_accuracy;
                        let b_acc = review.black_accuracy;
                        let _ = tokio::task::spawn_blocking(move || {
                            db.save_review(gid, w_acc, b_acc, &json_str)
                        })
                        .await;
                    }
                }
            }
            let _ = on_event.send(ReviewStreamEvent::Result {
                review: review.clone(),
            });
            Ok(review)
        }
        Err(err) => {
            let _ = on_event.send(ReviewStreamEvent::Error { error: err.clone() });
            Err(err)
        }
    }
}

#[tauri::command]
pub async fn cancel_game_review(state: State<'_, AppState>) -> Result<(), String> {
    state.engines.cancel_review().await;
    Ok(())
}

#[tauri::command]
pub async fn start_eval_bar(
    state: State<'_, AppState>,
    req: EvalBarRequest,
    on_event: Channel<serde_json::Value>,
) -> Result<(), String> {
    let fen = req.fen.unwrap_or_else(|| "startpos".to_string());
    let depth = req.depth.unwrap_or(18);
    let mut rx = state.engines.spawn_eval_bar_stream(fen, depth);

    tokio::spawn(async move {
        while let Some(val) = rx.recv().await {
            if on_event.send(val).is_err() {
                break;
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn stop_eval_bar(state: State<'_, AppState>) -> Result<(), String> {
    state.engines.cancel_role_all("evalbar").await;
    Ok(())
}

#[tauri::command]
pub async fn start_analysis_stream(
    state: State<'_, AppState>,
    req: AnalysisStreamRequest,
    on_event: Channel<serde_json::Value>,
) -> Result<(), String> {
    let engine_id = req.engine_id.unwrap_or_else(|| "stockfish".to_string());
    let fen = req.fen.unwrap_or_else(|| "startpos".to_string());
    let multipv = req.multipv.unwrap_or(3);
    let movetime = req.movetime.unwrap_or(1700);
    let mut rx = state
        .engines
        .spawn_analysis_stream(engine_id, fen, req.moves, multipv, movetime);

    tokio::spawn(async move {
        while let Some(val) = rx.recv().await {
            if on_event.send(val).is_err() {
                break;
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn stop_analysis_stream(state: State<'_, AppState>) -> Result<(), String> {
    state.engines.cancel_role_all("analysis").await;
    Ok(())
}

#[tauri::command]
pub async fn list_games(
    state: State<'_, AppState>,
    query: Option<String>,
    summary: Option<bool>,
) -> Result<GamesListResponse, String> {
    let db = state.db.clone();
    let q = query.unwrap_or_default();
    let use_summary = summary.unwrap_or(false);
    tokio::task::spawn_blocking(move || {
        if use_summary {
            db.list_games_summary(&q)
        } else {
            db.list_games(&q)
        }
    })
    .await
    .map_err(|e| format!("Error interno de tarea SQLite: {}", e))?
}

#[tauri::command]
pub async fn get_game(state: State<'_, AppState>, id: i64) -> Result<GameRecord, String> {
    let db = state.db.clone();
    let res = tokio::task::spawn_blocking(move || db.get_game(id))
        .await
        .map_err(|e| format!("Error interno de tarea SQLite: {}", e))??;
    res.ok_or_else(|| "Partida no encontrada".to_string())
}

#[tauri::command]
pub async fn create_game(
    state: State<'_, AppState>,
    req: NewGameRequest,
) -> Result<CreateGameResponse, String> {
    let db = state.db.clone();
    let game = tokio::task::spawn_blocking(move || db.insert_game(req))
        .await
        .map_err(|e| format!("Error interno de tarea SQLite: {}", e))??;
    Ok(CreateGameResponse {
        game,
        persisted: true,
        storage_warning: None,
    })
}

#[tauri::command]
pub async fn delete_game(
    state: State<'_, AppState>,
    id: i64,
) -> Result<DeleteGameResponse, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || db.delete_game(id))
        .await
        .map_err(|e| format!("Error interno de tarea SQLite: {}", e))??;
    Ok(DeleteGameResponse {
        deleted: id,
        persisted: true,
    })
}

#[tauri::command]
pub async fn import_bulk_pgn(
    state: State<'_, AppState>,
    pgn: String,
) -> Result<ImportBulkResponse, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || db.import_bulk_pgn(&pgn))
        .await
        .map_err(|e| format!("Error interno de tarea SQLite: {}", e))?
}
