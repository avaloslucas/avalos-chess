//! Gestión, configuración y pool de procesos para motores UCI nativos en `./engines`.

pub mod uci;

use crate::chess::{
    build_eval_bar_payload, build_position, classify_game_review, inspect_position,
    material_diff_white_cp, normalize_fen, EngineLine, EngineSearchResult, EvalBarPayload, PlyEval,
    ReviewResult,
};
use futures_util::future::join_all;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use tokio::sync::{mpsc, watch, Mutex};
use uci::{UciProcess, UciSearchRequest};

/// Directorio por defecto donde se descargan y almacenan los motores externos.
pub const DEFAULT_ENGINES_DIR: &str = "engines";
pub const DEFAULT_CONFIG_PATH: &str = "config/engines.toml";

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct EngineConfig {
    pub id: String,
    pub name: String,
    pub short: String,
    pub pill: String,
    #[serde(default = "default_protocol")]
    pub protocol: String,
    pub path: String,
    #[serde(default = "default_avatar")]
    pub avatar: String,
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default)]
    pub rank: String,
    #[serde(default = "default_elo_max")]
    pub elo_max: u32,
    #[serde(default = "default_internal_max")]
    pub internal_max: u32,
    #[serde(default)]
    pub native_elo: bool,
    #[serde(default = "default_threads")]
    pub threads: u32,
    #[serde(default = "default_hash")]
    pub hash_mb: u32,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
}

fn default_protocol() -> String {
    "uci".to_string()
}
fn default_avatar() -> String {
    "engine".to_string()
}
fn default_color() -> String {
    "#3692e7".to_string()
}
fn default_elo_max() -> u32 {
    3200
}
fn default_internal_max() -> u32 {
    3600
}
fn default_threads() -> u32 {
    2
}
fn default_hash() -> u32 {
    128
}
fn default_enabled() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
struct EnginesTomlFile {
    #[serde(default)]
    engines: Vec<EngineConfig>,
}

/// DTO enviado al frontend en `GET /api/engines`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfoDto {
    pub id: String,
    pub name: String,
    pub short: String,
    pub pill: String,
    pub avatar: String,
    pub color: String,
    pub rank: String,
    pub elo_max: u32,
    pub internal_max: u32,
    pub native_elo: bool,
    pub available: bool,
}

struct EngineSlot {
    process: Mutex<Option<UciProcess>>,
    generation: AtomicU64,
    cancel_tx: watch::Sender<u64>,
}

impl EngineSlot {
    fn new() -> Self {
        let (cancel_tx, _) = watch::channel(0u64);
        Self {
            process: Mutex::new(None),
            generation: AtomicU64::new(0),
            cancel_tx,
        }
    }

    fn bump_generation(&self) -> (u64, watch::Receiver<u64>) {
        let next = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancel_tx.send_replace(next);
        let mut rx = self.cancel_tx.subscribe();
        rx.borrow_and_update();
        (next, rx)
    }
}

const EVAL_CACHE_CAPACITY: usize = 512;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct EvalCacheKey {
    engine_id: String,
    fen_key: String,
    multipv: u32,
}

#[derive(Debug, Clone)]
struct CachedEval {
    result: EngineSearchResult,
    depth: u32,
}

struct EvalCache {
    map: HashMap<EvalCacheKey, CachedEval>,
    order: VecDeque<EvalCacheKey>,
}

impl EvalCache {
    fn new() -> Self {
        Self {
            map: HashMap::with_capacity(EVAL_CACHE_CAPACITY),
            order: VecDeque::with_capacity(EVAL_CACHE_CAPACITY),
        }
    }

    fn get(&self, engine_id: &str, fen_key: &str, multipv: u32, min_depth: u32) -> Option<EngineSearchResult> {
        // Exact multipv hit or higher-multipv hit (e.g., multipv=3 satisfies multipv=1 or 2)
        for mpv in [multipv, multipv.max(2), multipv.max(3)] {
            let key = EvalCacheKey {
                engine_id: engine_id.to_string(),
                fen_key: fen_key.to_string(),
                multipv: mpv,
            };
            if let Some(entry) = self.map.get(&key) {
                if entry.depth >= min_depth && !entry.result.lines.is_empty() {
                    let mut cloned = entry.result.clone();
                    if cloned.lines.len() > multipv as usize {
                        cloned.lines.truncate(multipv as usize);
                    }
                    return Some(cloned);
                }
            }
        }
        None
    }

    fn put(&mut self, engine_id: &str, fen_key: &str, multipv: u32, result: EngineSearchResult) {
        if result.cancelled || result.lines.is_empty() {
            return;
        }
        let depth = result.lines.first().map(|l| l.depth).unwrap_or(0);
        if depth == 0 {
            return;
        }
        let key = EvalCacheKey {
            engine_id: engine_id.to_string(),
            fen_key: fen_key.to_string(),
            multipv,
        };
        if let Some(existing) = self.map.get(&key) {
            if existing.depth > depth {
                return;
            }
        } else {
            if self.map.len() >= EVAL_CACHE_CAPACITY {
                while let Some(oldest) = self.order.pop_front() {
                    if self.map.remove(&oldest).is_some() {
                        break;
                    }
                }
            }
            self.order.push_back(key.clone());
        }
        self.map.insert(key, CachedEval { result, depth });
    }
}

fn canonical_fen_cache_key(fen: &str) -> String {
    let parts: Vec<&str> = fen.split_whitespace().collect();
    if parts.len() >= 5 {
        let halfmove: u32 = parts[4].parse().unwrap_or(0);
        if halfmove < 80 {
            return format!("{} {} {} {}", parts[0], parts[1], parts[2], parts[3]);
        }
    }
    fen.to_string()
}

#[derive(Clone)]
pub struct EngineManager {
    base_dir: PathBuf,
    engines_dir: PathBuf,
    configs: Vec<EngineConfig>,
    slots: Arc<Mutex<HashMap<String, Arc<EngineSlot>>>>,
    eval_cache: Arc<std::sync::Mutex<EvalCache>>,
    review_generation: Arc<AtomicU64>,
}

impl std::fmt::Debug for EngineManager {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("EngineManager")
            .field("engines_dir", &self.engines_dir)
            .field("engines_count", &self.configs.len())
            .finish()
    }
}

impl Default for EngineManager {
    fn default() -> Self {
        Self::new(DEFAULT_ENGINES_DIR)
    }
}

impl EngineManager {
    pub fn new(engines_dir: impl Into<PathBuf>) -> Self {
        let engines_dir = engines_dir.into();
        let base_dir = PathBuf::from(".");
        let configs = Self::load_configs_from(&base_dir.join(DEFAULT_CONFIG_PATH))
            .unwrap_or_else(|_| Self::fallback_configs(&engines_dir));
        Self {
            base_dir,
            engines_dir,
            configs,
            slots: Arc::new(Mutex::new(HashMap::new())),
            eval_cache: Arc::new(std::sync::Mutex::new(EvalCache::new())),
            review_generation: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn from_workspace(base_dir: impl Into<PathBuf>) -> Self {
        let base_dir = base_dir.into();
        let engines_dir = base_dir.join(DEFAULT_ENGINES_DIR);
        let config_path = base_dir.join(DEFAULT_CONFIG_PATH);
        let configs = Self::load_configs_from(&config_path)
            .unwrap_or_else(|_| Self::fallback_configs(&engines_dir));
        Self {
            base_dir,
            engines_dir,
            configs,
            slots: Arc::new(Mutex::new(HashMap::new())),
            eval_cache: Arc::new(std::sync::Mutex::new(EvalCache::new())),
            review_generation: Arc::new(AtomicU64::new(0)),
        }
    }

    /// Pre-inicializa en segundo plano los procesos UCI principales (play + evalbar)
    /// para eliminar el retraso de arranque en frío en la primera jugada.
    pub fn warmup_defaults(&self) {
        let mgr = self.clone();
        tokio::spawn(async move {
            let Some(primary) = mgr.configs.first().cloned() else {
                return;
            };
            let bin = mgr.resolve_binary_path(&primary);
            if !bin.is_file() {
                return;
            }
            for (role, threads, hash_mb) in [
                ("play", primary.threads.max(1), primary.hash_mb.max(32)),
                ("evalbar", 1, 48),
            ] {
                let slot_key = format!("{}:{}", primary.id, role);
                let slot = mgr.get_slot(&slot_key).await;
                let mut guard = slot.process.lock().await;
                if guard.is_none() {
                    if let Ok(proc) = UciProcess::spawn(&bin, threads, hash_mb).await {
                        *guard = Some(proc);
                    }
                }
            }
        });
    }

    pub fn engines_dir(&self) -> &Path {
        &self.engines_dir
    }

    fn load_configs_from(path: &Path) -> Result<Vec<EngineConfig>, String> {
        let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
        let parsed: EnginesTomlFile = toml::from_str(&raw).map_err(|e| e.to_string())?;
        let enabled: Vec<EngineConfig> = parsed
            .engines
            .into_iter()
            .filter(|e| e.enabled)
            .collect();
        if enabled.is_empty() {
            return Err("No hay motores habilitados en engines.toml".to_string());
        }
        Ok(enabled)
    }

    fn fallback_configs(engines_dir: &Path) -> Vec<EngineConfig> {
        let p = |name: &str| engines_dir.join(name).to_string_lossy().to_string();
        vec![
            EngineConfig {
                id: "stockfish".into(),
                name: "Stockfish 19".into(),
                short: "Stockfish 19".into(),
                pill: "Stockfish".into(),
                protocol: "uci".into(),
                path: p("stockfish-linux-x86-64-universal-19"),
                avatar: "stockfish".into(),
                color: "#10b981".into(),
                rank: "#1".into(),
                elo_max: 3200,
                internal_max: 3640,
                native_elo: true,
                threads: 2,
                hash_mb: 128,
                enabled: true,
            },
            EngineConfig {
                id: "obsidian".into(),
                name: "Obsidian 16.0".into(),
                short: "Obsidian 16.0".into(),
                pill: "Obsidian".into(),
                protocol: "uci".into(),
                path: p("Obsidian"),
                avatar: "obsidian".into(),
                color: "#a855f7".into(),
                rank: "#2".into(),
                elo_max: 3200,
                internal_max: 3600,
                native_elo: false,
                threads: 2,
                hash_mb: 128,
                enabled: true,
            },
            EngineConfig {
                id: "plentychess".into(),
                name: "PlentyChess 8.0".into(),
                short: "PlentyChess 8.0".into(),
                pill: "Plenty".into(),
                protocol: "uci".into(),
                path: p("PlentyChess-8.0.0-linux-avx2"),
                avatar: "plentychess".into(),
                color: "#3b82f6".into(),
                rank: "#3".into(),
                elo_max: 3200,
                internal_max: 3580,
                native_elo: false,
                threads: 2,
                hash_mb: 128,
                enabled: true,
            },
            EngineConfig {
                id: "reckless".into(),
                name: "Reckless 0.9".into(),
                short: "Reckless 0.9".into(),
                pill: "Reckless".into(),
                protocol: "uci".into(),
                path: p("reckless-linux-avx2"),
                avatar: "reckless".into(),
                color: "#f59e0b".into(),
                rank: "#4".into(),
                elo_max: 3200,
                internal_max: 3550,
                native_elo: false,
                threads: 2,
                hash_mb: 128,
                enabled: true,
            },
        ]
    }

    pub fn resolve_binary_path(&self, cfg: &EngineConfig) -> PathBuf {
        let p = PathBuf::from(&cfg.path);
        if p.is_absolute() {
            p
        } else {
            self.base_dir.join(p)
        }
    }

    pub fn list_engines(&self) -> Vec<EngineInfoDto> {
        self.configs
            .iter()
            .map(|c| {
                let bin = self.resolve_binary_path(c);
                EngineInfoDto {
                    id: c.id.clone(),
                    name: c.name.clone(),
                    short: c.short.clone(),
                    pill: c.pill.clone(),
                    avatar: c.avatar.clone(),
                    color: c.color.clone(),
                    rank: c.rank.clone(),
                    elo_max: c.elo_max,
                    internal_max: c.internal_max,
                    native_elo: c.native_elo,
                    available: bin.is_file(),
                }
            })
            .collect()
    }

    /// Normaliza IDs (incluye compatibilidad con preferencias guardadas de la versión WASM).
    pub fn normalize_engine_id<'a>(&'a self, raw_id: &str) -> &'a EngineConfig {
        let lowered = raw_id.trim().to_lowercase();
        let mapped = match lowered.as_str() {
            "ethereal" => "obsidian",
            "weiss" => "plentychess",
            "rodent" => "reckless",
            other => other,
        };
        if let Some(cfg) = self.configs.iter().find(|c| c.id.eq_ignore_ascii_case(mapped)) {
            return cfg;
        }
        &self.configs[0]
    }

    async fn get_slot(&self, key: &str) -> Arc<EngineSlot> {
        let mut map = self.slots.lock().await;
        map.entry(key.to_string())
            .or_insert_with(|| Arc::new(EngineSlot::new()))
            .clone()
    }

    /// Cancela todas las búsquedas activas cuyo slot termine en `:{role}` (ej. `evalbar`, `analysis`).
    pub async fn cancel_role_all(&self, role: &str) {
        let suffix = format!(":{}", role);
        let slots: Vec<Arc<EngineSlot>> = {
            let map = self.slots.lock().await;
            map.iter()
                .filter(|(k, _)| k.ends_with(&suffix))
                .map(|(_, v)| v.clone())
                .collect()
        };
        for slot in slots {
            slot.bump_generation();
        }
    }

    /// Cancela inmediatamente cualquier revisión de partida en curso.
    pub async fn cancel_review(&self) {
        self.review_generation.fetch_add(1, Ordering::SeqCst);
        let slots: Vec<Arc<EngineSlot>> = {
            let map = self.slots.lock().await;
            map.iter()
                .filter(|(k, _)| k.contains(":review"))
                .map(|(_, v)| v.clone())
                .collect()
        };
        for slot in slots {
            slot.bump_generation();
        }
    }

    /// Detiene y cierra todos los procesos UCI activos al salir de la aplicación.
    pub async fn shutdown_all(&self) {
        self.review_generation.fetch_add(1, Ordering::SeqCst);
        let slots: Vec<Arc<EngineSlot>> = {
            let mut map = self.slots.lock().await;
            map.drain().map(|(_, v)| v).collect()
        };
        for slot in slots {
            slot.bump_generation();
            let mut guard = slot.process.lock().await;
            *guard = None;
        }
    }

    pub async fn run_search(
        &self,
        engine_id: &str,
        role: &str,
        fen: String,
        moves: Vec<String>,
        multipv: u32,
        movetime_ms: Option<u64>,
        depth: Option<u32>,
        elo: Option<u32>,
        on_info: Option<mpsc::Sender<Vec<EngineLine>>>,
    ) -> Result<EngineSearchResult, String> {
        let cfg = self.normalize_engine_id(engine_id).clone();
        let bin_path = self.resolve_binary_path(&cfg);
        if !bin_path.is_file() {
            return Err(format!(
                "Binario del motor '{}' no encontrado en {:?}",
                cfg.name, bin_path
            ));
        }

        let norm_role = match role {
            "analysis" | "evalbar" | "compare" => role,
            "hint" | "coach" => "coach",
            r if r.starts_with("review") => r,
            _ => "play",
        };
        let is_review_role = norm_role.starts_with("review");
        let cacheable_role = matches!(norm_role, "coach" | "evalbar" | "analysis") || is_review_role;
        let fen_cache_key = if cacheable_role && elo.is_none() {
            let pos_info = inspect_position(&normalize_fen(&fen), &moves);
            Some(canonical_fen_cache_key(&pos_info.fen))
        } else {
            None
        };

        // Fast-path cache lookup for coach & review (instant 0ms on revisited plies)
        if let Some(ref fkey) = fen_cache_key {
            if norm_role == "coach" || is_review_role {
                let min_d = if norm_role == "coach" { 10 } else { 10 };
                if let Ok(cache) = self.eval_cache.lock() {
                    if let Some(hit) = cache.get(&cfg.id, fkey, multipv.max(1), min_d) {
                        return Ok(hit);
                    }
                }
            }
        }

        let slot_key = format!("{}:{}", cfg.id, norm_role);
        let slot = self.get_slot(&slot_key).await;
        let (my_gen, mut cancel_rx) = slot.bump_generation();

        let mut proc_guard = slot.process.lock().await;
        // If superseded while waiting for the lock, exit immediately as cancelled
        if *cancel_rx.borrow() != my_gen {
            return Ok(EngineSearchResult {
                engine_id: cfg.id,
                engine_name: cfg.name,
                best_move: None,
                lines: vec![],
                terminal: false,
                cancelled: true,
            });
        }

        if proc_guard.is_none() {
            let threads = if norm_role == "evalbar"
                || norm_role == "compare"
                || norm_role == "coach"
                || is_review_role
            {
                1
            } else {
                cfg.threads.max(1)
            };
            let hash_mb = if norm_role == "evalbar" || norm_role == "coach" || is_review_role {
                48
            } else if norm_role == "compare" {
                64
            } else {
                cfg.hash_mb.max(32)
            };
            let spawned = UciProcess::spawn(&bin_path, threads, hash_mb).await?;
            *proc_guard = Some(spawned);
        }

        let req = UciSearchRequest {
            engine_id: cfg.id.clone(),
            engine_name: cfg.name.clone(),
            role: norm_role.to_string(),
            fen,
            moves,
            multipv,
            movetime_ms,
            depth,
            nodes: None,
            elo,
            elo_max: cfg.elo_max,
            internal_max: cfg.internal_max,
        };

        let proc = proc_guard.as_mut().unwrap();
        let res = proc.search(&req, &mut cancel_rx, my_gen, on_info.as_ref()).await;
        if res.is_err() {
            // Drop broken process so next request respawns cleanly
            *proc_guard = None;
        } else if let (Ok(ref ok_res), Some(ref fkey)) = (&res, &fen_cache_key) {
            if !ok_res.cancelled && !ok_res.lines.is_empty() {
                if let Ok(mut cache) = self.eval_cache.lock() {
                    cache.put(&cfg.id, fkey, multipv.max(1), ok_res.clone());
                }
            }
        }
        res
    }

    pub async fn compare_all(
        &self,
        fen: String,
        moves: Vec<String>,
        movetime_ms: u64,
    ) -> Vec<EngineSearchResult> {
        let futs = self.configs.iter().map(|cfg| {
            let mgr = self.clone();
            let id = cfg.id.clone();
            let name = cfg.name.clone();
            let fen_c = fen.clone();
            let moves_c = moves.clone();
            async move {
                match mgr
                    .run_search(
                        &id,
                        "compare",
                        fen_c,
                        moves_c,
                        2,
                        Some(movetime_ms.clamp(150, 2000)),
                        None,
                        None,
                        None,
                    )
                    .await
                {
                    Ok(r) => r,
                    Err(_) => EngineSearchResult {
                        engine_id: id,
                        engine_name: name,
                        best_move: None,
                        lines: vec![],
                        terminal: false,
                        cancelled: false,
                    },
                }
            }
        });
        join_all(futs).await
    }

    pub async fn review_game(
        &self,
        engine_id: &str,
        initial_fen: &str,
        uci_moves: &[String],
        san_moves: &[String],
        movetime_per_ply: u64,
    ) -> Result<ReviewResult, String> {
        self.review_game_with_progress(
            engine_id,
            initial_fen,
            uci_moves,
            san_moves,
            movetime_per_ply,
            None,
        )
        .await
    }

    pub async fn review_game_with_progress(
        &self,
        engine_id: &str,
        initial_fen: &str,
        uci_moves: &[String],
        san_moves: &[String],
        movetime_per_ply: u64,
        progress_tx: Option<mpsc::Sender<(usize, usize)>>,
    ) -> Result<ReviewResult, String> {
        let start_fen = normalize_fen(initial_fen);
        let movetime = movetime_per_ply.clamp(40, 400);

        // Compute material trajectory using shakmaty
        let mut mat_diffs = Vec::with_capacity(uci_moves.len() + 1);
        let mut computed_sans = Vec::with_capacity(uci_moves.len());
        if let Ok((mut pos, _)) = build_position(&start_fen, &[]) {
            mat_diffs.push(material_diff_white_cp(&pos));
            for uci_str in uci_moves {
                if let Ok(uci_mv) = uci_str.parse::<shakmaty::uci::UciMove>() {
                    if let Ok(mv) = uci_mv.to_move(&pos) {
                        let san = shakmaty::san::SanPlus::from_move(pos.clone(), &mv).to_string();
                        computed_sans.push(san);
                        shakmaty::Position::play_unchecked(&mut pos, &mv);
                        mat_diffs.push(material_diff_white_cp(&pos));
                        continue;
                    }
                }
                computed_sans.push(uci_str.clone());
                mat_diffs.push(*mat_diffs.last().unwrap_or(&0));
            }
        } else {
            mat_diffs.resize(uci_moves.len() + 1, 0);
        }

        let total_steps = uci_moves.len() + 1;
        let my_review_gen = self.review_generation.fetch_add(1, Ordering::SeqCst) + 1;

        let cpu_count = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(2);
        let worker_count = if total_steps <= 6 {
            1
        } else {
            (cpu_count / 2).clamp(1, 3)
        };

        let next_ply = Arc::new(AtomicUsize::new(0));
        let completed = Arc::new(AtomicUsize::new(0));
        let cancelled_flag = Arc::new(AtomicBool::new(false));
        let results_slot: Arc<std::sync::Mutex<Vec<Option<PlyEval>>>> =
            Arc::new(std::sync::Mutex::new(vec![None; total_steps]));
        let first_err: Arc<std::sync::Mutex<Option<String>>> =
            Arc::new(std::sync::Mutex::new(None));

        let mut worker_futs = Vec::with_capacity(worker_count);
        for worker_idx in 0..worker_count {
            let mgr = self.clone();
            let eng_id = engine_id.to_string();
            let start_fen_c = start_fen.clone();
            let uci_moves_c = uci_moves.to_vec();
            let next_ply_c = next_ply.clone();
            let completed_c = completed.clone();
            let cancelled_c = cancelled_flag.clone();
            let results_c = results_slot.clone();
            let err_c = first_err.clone();
            let prog_c = progress_tx.clone();
            let role_name = format!("review-{}", worker_idx);

            worker_futs.push(tokio::spawn(async move {
                loop {
                    if cancelled_c.load(Ordering::Relaxed)
                        || mgr.review_generation.load(Ordering::SeqCst) != my_review_gen
                    {
                        cancelled_c.store(true, Ordering::Relaxed);
                        break;
                    }
                    if let Some(ref tx) = prog_c {
                        if tx.is_closed() {
                            cancelled_c.store(true, Ordering::Relaxed);
                            break;
                        }
                    }
                    let ply = next_ply_c.fetch_add(1, Ordering::Relaxed);
                    if ply >= total_steps {
                        break;
                    }
                    let slice = uci_moves_c[..ply].to_vec();
                    match mgr
                        .run_search(
                            &eng_id,
                            &role_name,
                            start_fen_c.clone(),
                            slice,
                            2,
                            Some(movetime),
                            None,
                            None,
                            None,
                        )
                        .await
                    {
                        Ok(res) => {
                            if res.cancelled
                                || mgr.review_generation.load(Ordering::SeqCst) != my_review_gen
                            {
                                cancelled_c.store(true, Ordering::Relaxed);
                                break;
                            }
                            let top = res.lines.first();
                            let second = res.lines.get(1);
                            let eval = PlyEval {
                                white_cp: top.map(|l| l.white_cp).unwrap_or(0),
                                white_mate: top.and_then(|l| l.white_mate),
                                second_white_cp: second.map(|l| l.white_cp),
                                best_move: res
                                    .best_move
                                    .or_else(|| top.and_then(|l| l.first_move.clone())),
                            };
                            if let Ok(mut vec_guard) = results_c.lock() {
                                vec_guard[ply] = Some(eval);
                            }
                            let done_now = completed_c.fetch_add(1, Ordering::Relaxed) + 1;
                            if let Some(ref tx) = prog_c {
                                let _ = tx.try_send((done_now, total_steps));
                            }
                        }
                        Err(e) => {
                            if let Ok(mut eg) = err_c.lock() {
                                if eg.is_none() {
                                    *eg = Some(e);
                                }
                            }
                            cancelled_c.store(true, Ordering::Relaxed);
                            break;
                        }
                    }
                }
            }));
        }

        for h in worker_futs {
            let _ = h.await;
        }

        if let Ok(mut eg) = first_err.lock() {
            if let Some(err) = eg.take() {
                return Err(err);
            }
        }

        if cancelled_flag.load(Ordering::Relaxed)
            || self.review_generation.load(Ordering::SeqCst) != my_review_gen
        {
            return Ok(ReviewResult {
                cancelled: true,
                white_accuracy: 0.0,
                black_accuracy: 0.0,
                counts: Default::default(),
                moves: vec![],
            });
        }

        let ply_evals: Vec<PlyEval> = results_slot
            .lock()
            .map_err(|e| e.to_string())?
            .iter()
            .map(|opt| {
                opt.clone().unwrap_or(PlyEval {
                    white_cp: 0,
                    white_mate: None,
                    second_white_cp: None,
                    best_move: None,
                })
            })
            .collect();

        let final_sans = if san_moves.len() == uci_moves.len() {
            san_moves
        } else {
            &computed_sans
        };

        Ok(classify_game_review(
            &start_fen,
            uci_moves,
            final_sans,
            &ply_evals,
            &mat_diffs,
        ))
    }

    pub fn spawn_eval_bar_stream(
        &self,
        fen: String,
        depth: u32,
    ) -> mpsc::Receiver<serde_json::Value> {
        let (out_tx, out_rx) = mpsc::channel::<serde_json::Value>(32);
        let mgr = self.clone();

        tokio::spawn(async move {
            let clean_fen = normalize_fen(&fen);
            let pos_info = inspect_position(&clean_fen, &[]);
            if pos_info.is_over {
                let dummy_line = EngineLine {
                    multipv: 1,
                    depth: 0,
                    seldepth: 0,
                    nodes: 0,
                    nps: 0,
                    white_cp: 0,
                    white_mate: None,
                    first_move: None,
                    pv: vec![],
                };
                let payload =
                    build_eval_bar_payload(&dummy_line, pos_info.turn_is_black, Some(&pos_info));
                let _ = out_tx.send(serde_json::to_value(payload).unwrap()).await;
                let _ = out_tx.send(serde_json::json!({ "type": "done" })).await;
                return;
            }

            let target_depth = depth.clamp(8, 22);
            let fkey = canonical_fen_cache_key(&pos_info.fen);
            let cached_eval = mgr
                .eval_cache
                .lock()
                .ok()
                .and_then(|c| c.get("stockfish", &fkey, 1, target_depth.min(16)));
            if let Some(hit) = cached_eval {
                if let Some(top) = hit.lines.first() {
                    let payload = build_eval_bar_payload(top, pos_info.turn_is_black, None);
                    let _ = out_tx.send(serde_json::to_value(payload).unwrap()).await;
                    let _ = out_tx.send(serde_json::json!({ "type": "done" })).await;
                    return;
                }
            }

            let (info_tx, mut info_rx) = mpsc::channel::<Vec<EngineLine>>(32);
            let out_tx_stream = out_tx.clone();
            let turn_is_black = pos_info.turn_is_black;

            let forwarder = tokio::spawn(async move {
                while let Some(lines) = info_rx.recv().await {
                    if let Some(top) = lines.first() {
                        let payload: EvalBarPayload =
                            build_eval_bar_payload(top, turn_is_black, None);
                        if out_tx_stream
                            .send(serde_json::to_value(payload).unwrap())
                            .await
                            .is_err()
                        {
                            break;
                        }
                    }
                }
            });

            let res = mgr
                .run_search(
                    "stockfish",
                    "evalbar",
                    clean_fen,
                    vec![],
                    1,
                    Some(1800),
                    Some(target_depth),
                    None,
                    Some(info_tx),
                )
                .await;

            let _ = forwarder.await;

            if let Ok(final_res) = res {
                if !final_res.cancelled {
                    if let Some(top) = final_res.lines.first() {
                        let payload = build_eval_bar_payload(top, turn_is_black, None);
                        let _ = out_tx.send(serde_json::to_value(payload).unwrap()).await;
                    }
                    let _ = out_tx.send(serde_json::json!({ "type": "done" })).await;
                }
            }
        });

        out_rx
    }

    pub fn spawn_analysis_stream(
        &self,
        engine_id: String,
        fen: String,
        moves: Vec<String>,
        multipv: u32,
        movetime_ms: u64,
    ) -> mpsc::Receiver<serde_json::Value> {
        let (out_tx, out_rx) = mpsc::channel::<serde_json::Value>(32);
        let mgr = self.clone();

        tokio::spawn(async move {
            let norm_id = mgr.normalize_engine_id(&engine_id).id.clone();
            let eff_multipv = multipv.clamp(1, 5);
            let eff_movetime = movetime_ms.clamp(250, 8000);

            // Instant cache hit for previously analyzed positions
            let pos_info = inspect_position(&normalize_fen(&fen), &moves);
            let fkey = canonical_fen_cache_key(&pos_info.fen);
            let cached_hit = mgr
                .eval_cache
                .lock()
                .ok()
                .and_then(|c| c.get(&norm_id, &fkey, eff_multipv, 14));
            if let Some(hit) = cached_hit {
                let top_depth = hit.lines.first().map(|l| l.depth).unwrap_or(0);
                let _ = out_tx
                    .send(serde_json::json!({
                        "type": "info",
                        "engineId": norm_id,
                        "lines": hit.lines
                    }))
                    .await;
                if top_depth >= 18 && eff_movetime <= 2000 {
                    let mut val = serde_json::to_value(&hit).unwrap_or_default();
                    if let Some(obj) = val.as_object_mut() {
                        obj.insert("type".to_string(), serde_json::Value::String("done".into()));
                    }
                    let _ = out_tx.send(val).await;
                    return;
                }
            }

            let (info_tx, mut info_rx) = mpsc::channel::<Vec<EngineLine>>(32);
            let out_tx_stream = out_tx.clone();
            let id_for_stream = norm_id.clone();

            let forwarder = tokio::spawn(async move {
                while let Some(lines) = info_rx.recv().await {
                    let msg = serde_json::json!({
                        "type": "info",
                        "engineId": id_for_stream,
                        "lines": lines
                    });
                    if out_tx_stream.send(msg).await.is_err() {
                        break;
                    }
                }
            });

            let res = mgr
                .run_search(
                    &norm_id,
                    "analysis",
                    fen,
                    moves,
                    eff_multipv,
                    Some(eff_movetime),
                    None,
                    None,
                    Some(info_tx),
                )
                .await;

            let _ = forwarder.await;

            if let Ok(final_res) = res {
                if !final_res.cancelled {
                    let mut val = serde_json::to_value(&final_res).unwrap_or_default();
                    if let Some(obj) = val.as_object_mut() {
                        obj.insert("type".to_string(), serde_json::Value::String("done".into()));
                    }
                    let _ = out_tx.send(val).await;
                }
            }
        });

        out_rx
    }
}
