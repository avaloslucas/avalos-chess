//! Comunicación asíncrona con motores de ajedrez nativos mediante el protocolo UCI (stdin/stdout).

use crate::chess::{
    build_terminal_result, inspect_position, normalize_fen, pick_calibrated_softmax_move,
    EngineLine, EngineSearchResult, START_FEN,
};
use std::collections::BTreeMap;
use std::path::Path;
use std::process::Stdio;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::{mpsc, watch};

#[derive(Debug, Clone, Default)]
pub struct UciCapabilities {
    pub id_name: String,
    pub has_limit_strength: bool,
    pub has_uci_elo: bool,
    pub uci_elo_min: u32,
    pub uci_elo_max: u32,
    pub has_multipv: bool,
    pub has_threads: bool,
    pub has_hash: bool,
}

#[derive(Debug, Clone)]
pub struct UciSearchRequest {
    pub engine_id: String,
    pub engine_name: String,
    pub role: String,
    pub fen: String,
    pub moves: Vec<String>,
    pub multipv: u32,
    pub movetime_ms: Option<u64>,
    pub depth: Option<u32>,
    pub nodes: Option<u64>,
    pub elo: Option<u32>,
    pub elo_max: u32,
    pub internal_max: u32,
}

pub struct UciProcess {
    _child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    pub caps: UciCapabilities,
    last_multipv: u32,
    last_limit_strength: Option<bool>,
    last_uci_elo: Option<u32>,
}

impl UciProcess {
    pub async fn spawn(
        binary_path: &Path,
        threads: u32,
        hash_mb: u32,
    ) -> Result<Self, String> {
        let mut cmd = Command::new(binary_path);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Error iniciando motor {:?}: {}", binary_path, e))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "No se pudo abrir stdin del motor UCI".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "No se pudo abrir stdout del motor UCI".to_string())?;

        let mut proc = Self {
            _child: child,
            stdin,
            stdout: BufReader::new(stdout),
            caps: UciCapabilities {
                uci_elo_min: 1320,
                uci_elo_max: 3190,
                ..Default::default()
            },
            last_multipv: 1,
            last_limit_strength: None,
            last_uci_elo: None,
        };

        proc.send_line("uci").await?;
        proc.read_until_uciok(Duration::from_secs(8)).await?;

        if proc.caps.has_threads && threads > 0 {
            proc.send_line(&format!("setoption name Threads value {}", threads))
                .await?;
        }
        if proc.caps.has_hash && hash_mb > 0 {
            proc.send_line(&format!("setoption name Hash value {}", hash_mb))
                .await?;
        }
        proc.is_ready(Duration::from_secs(8)).await?;

        Ok(proc)
    }

    pub async fn send_line(&mut self, line: &str) -> Result<(), String> {
        self.stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("Error escribiendo en stdin UCI: {}", e))?;
        self.stdin
            .write_all(b"\n")
            .await
            .map_err(|e| format!("Error escribiendo newline UCI: {}", e))?;
        self.stdin
            .flush()
            .await
            .map_err(|e| format!("Error haciendo flush UCI: {}", e))?;
        Ok(())
    }

    async fn read_until_uciok(&mut self, timeout: Duration) -> Result<(), String> {
        let deadline = Instant::now() + timeout;
        let mut buf = String::new();
        loop {
            buf.clear();
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err("Timeout esperando uciok del motor".to_string());
            }
            let n = tokio::time::timeout(remaining, self.stdout.read_line(&mut buf))
                .await
                .map_err(|_| "Timeout leyendo respuesta uciok".to_string())?
                .map_err(|e| format!("Error leyendo stdout UCI: {}", e))?;
            if n == 0 {
                return Err("El motor UCI terminó inesperadamente antes de uciok".to_string());
            }
            let trimmed = buf.trim();
            if let Some(rest) = trimmed.strip_prefix("id name ") {
                self.caps.id_name = rest.trim().to_string();
            } else if trimmed.starts_with("option name ") {
                self.parse_option_line(trimmed);
            } else if trimmed == "uciok" {
                return Ok(());
            }
        }
    }

    fn parse_option_line(&mut self, line: &str) {
        let lower = line.to_lowercase();
        if lower.contains("option name uci_limitstrength ") {
            self.caps.has_limit_strength = true;
        } else if lower.contains("option name uci_elo ") {
            self.caps.has_uci_elo = true;
            let tokens: Vec<&str> = line.split_whitespace().collect();
            for i in 0..tokens.len().saturating_sub(1) {
                if tokens[i] == "min" {
                    if let Ok(v) = tokens[i + 1].parse::<u32>() {
                        self.caps.uci_elo_min = v;
                    }
                } else if tokens[i] == "max" {
                    if let Ok(v) = tokens[i + 1].parse::<u32>() {
                        self.caps.uci_elo_max = v;
                    }
                }
            }
        } else if lower.contains("option name multipv ") {
            self.caps.has_multipv = true;
        } else if lower.contains("option name threads ") {
            self.caps.has_threads = true;
        } else if lower.contains("option name hash ") {
            self.caps.has_hash = true;
        }
    }

    pub async fn is_ready(&mut self, timeout: Duration) -> Result<(), String> {
        self.send_line("isready").await?;
        let deadline = Instant::now() + timeout;
        let mut buf = String::new();
        loop {
            buf.clear();
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err("Timeout esperando readyok del motor".to_string());
            }
            let n = tokio::time::timeout(remaining, self.stdout.read_line(&mut buf))
                .await
                .map_err(|_| "Timeout esperando readyok".to_string())?
                .map_err(|e| format!("Error leyendo stdout UCI: {}", e))?;
            if n == 0 {
                return Err("El motor UCI se cerró esperando readyok".to_string());
            }
            if buf.trim() == "readyok" {
                return Ok(());
            }
        }
    }

    pub async fn search(
        &mut self,
        req: &UciSearchRequest,
        cancel_rx: &mut watch::Receiver<u64>,
        my_gen: u64,
        on_info: Option<&mpsc::Sender<Vec<EngineLine>>>,
    ) -> Result<EngineSearchResult, String> {
        let norm_fen = normalize_fen(&req.fen);
        let pos_info = inspect_position(&norm_fen, &req.moves);
        if pos_info.is_over {
            return Ok(build_terminal_result(
                &req.engine_id,
                &req.engine_name,
                &pos_info,
            ));
        }

        // Determine strength / MultiPV strategy
        let is_play = req.role == "play";
        let target_elo = if is_play { req.elo } else { None };
        let limit_active = target_elo
            .map(|e| e < req.elo_max && e < req.internal_max)
            .unwrap_or(false);

        let mut use_softmax = false;
        let mut eff_multipv = req.multipv.max(1);
        let mut eff_depth = req.depth;
        let mut eff_nodes = req.nodes;
        let mut eff_movetime = req.movetime_ms;

        if limit_active {
            let elo = target_elo.unwrap().clamp(800, req.elo_max);
            if self.caps.has_limit_strength && self.caps.has_uci_elo {
                let clamped = elo.clamp(self.caps.uci_elo_min, self.caps.uci_elo_max);
                if self.last_limit_strength != Some(true) {
                    self.send_line("setoption name UCI_LimitStrength value true")
                        .await?;
                    self.last_limit_strength = Some(true);
                }
                if self.last_uci_elo != Some(clamped) {
                    self.send_line(&format!("setoption name UCI_Elo value {}", clamped))
                        .await?;
                    self.last_uci_elo = Some(clamped);
                }
                if elo < self.caps.uci_elo_min {
                    use_softmax = true;
                    eff_multipv = eff_multipv.max(5);
                    eff_movetime = Some(eff_movetime.unwrap_or(450).min(450));
                }
            } else {
                // Engine without native UCI_LimitStrength (Obsidian, PlentyChess, Reckless)
                if elo < 2400 {
                    use_softmax = true;
                    eff_multipv = eff_multipv.max(5);
                    let scaled_depth = 3 + ((elo.saturating_sub(800)) * 11 / 1600);
                    eff_depth = Some(eff_depth.map(|d| d.min(scaled_depth)).unwrap_or(scaled_depth));
                    eff_movetime = Some(eff_movetime.unwrap_or(650).max(400));
                } else {
                    let ratio = ((elo - 2400) as f64 / (req.elo_max.saturating_sub(2400).max(1) as f64))
                        .clamp(0.0, 1.0);
                    let scaled_nodes = (25_000.0 * (60.0_f64).powf(ratio)) as u64;
                    eff_nodes = Some(scaled_nodes);
                    eff_movetime = Some(eff_movetime.unwrap_or(950).max(500));
                }
            }
        } else if self.caps.has_limit_strength && self.last_limit_strength != Some(false) {
            self.send_line("setoption name UCI_LimitStrength value false")
                .await?;
            self.last_limit_strength = Some(false);
        }

        if self.caps.has_multipv && self.last_multipv != eff_multipv {
            self.send_line(&format!("setoption name MultiPV value {}", eff_multipv))
                .await?;
            self.last_multipv = eff_multipv;
        }

        self.is_ready(Duration::from_secs(5)).await?;

        // Build position command
        let pos_cmd = if norm_fen == START_FEN {
            if req.moves.is_empty() {
                "position startpos".to_string()
            } else {
                format!("position startpos moves {}", req.moves.join(" "))
            }
        } else if req.moves.is_empty() {
            format!("position fen {}", norm_fen)
        } else {
            format!("position fen {} moves {}", norm_fen, req.moves.join(" "))
        };
        self.send_line(&pos_cmd).await?;

        // Build go command
        let mut go_parts = vec!["go".to_string()];
        if let Some(d) = eff_depth {
            go_parts.push("depth".to_string());
            go_parts.push(d.to_string());
        }
        if let Some(n) = eff_nodes {
            go_parts.push("nodes".to_string());
            go_parts.push(n.to_string());
        }
        if let Some(ms) = eff_movetime {
            go_parts.push("movetime".to_string());
            go_parts.push(ms.max(20).to_string());
        }
        if go_parts.len() == 1 {
            go_parts.push("movetime".to_string());
            go_parts.push("800".to_string());
        }
        self.send_line(&go_parts.join(" ")).await?;

        let mut lines_by_pv: BTreeMap<u32, EngineLine> = BTreeMap::new();
        let best_move: Option<String>;
        let mut cancelled = false;
        let mut stop_sent = false;
        let mut last_emit = Instant::now() - Duration::from_secs(1);
        let mut line_buf = String::new();
        let hard_deadline =
            Instant::now() + Duration::from_millis(eff_movetime.unwrap_or(12_000) + 12_000);

        loop {
            line_buf.clear();

            if !cancelled && *cancel_rx.borrow() != my_gen {
                cancelled = true;
                if !stop_sent {
                    let _ = self.send_line("stop").await;
                    stop_sent = true;
                }
            }

            let timeout_dur = if stop_sent {
                Duration::from_millis(1500)
            } else {
                hard_deadline.saturating_duration_since(Instant::now())
            };
            if timeout_dur.is_zero() {
                if !stop_sent {
                    let _ = self.send_line("stop").await;
                    stop_sent = true;
                } else {
                    return Err("Timeout esperando bestmove del motor UCI".to_string());
                }
            }

            let read_res = if !stop_sent {
                tokio::select! {
                    biased;
                    _ = cancel_rx.changed() => {
                        if *cancel_rx.borrow() != my_gen {
                            cancelled = true;
                            let _ = self.send_line("stop").await;
                            stop_sent = true;
                        }
                        continue;
                    }
                    r = tokio::time::timeout(timeout_dur, self.stdout.read_line(&mut line_buf)) => r,
                }
            } else {
                tokio::time::timeout(timeout_dur, self.stdout.read_line(&mut line_buf)).await
            };

            let bytes = match read_res {
                Ok(Ok(n)) => n,
                Ok(Err(e)) => return Err(format!("Error leyendo stdout UCI: {}", e)),
                Err(_) => {
                    if !stop_sent {
                        let _ = self.send_line("stop").await;
                        stop_sent = true;
                        continue;
                    }
                    return Err("Timeout agotado esperando bestmove".to_string());
                }
            };

            if bytes == 0 {
                return Err("El proceso UCI cerró stdout inesperadamente".to_string());
            }

            let trimmed = line_buf.trim();
            if trimmed.starts_with("bestmove ") {
                let bm = trimmed
                    .split_whitespace()
                    .nth(1)
                    .filter(|m| *m != "(none)" && *m != "0000")
                    .map(|s| s.to_string());
                best_move = bm;
                break;
            } else if trimmed.starts_with("info ") && !cancelled {
                if let Some(parsed) = parse_uci_info_line(trimmed, pos_info.turn_is_black) {
                    let prev_depth = lines_by_pv.get(&parsed.multipv).map(|l| l.depth).unwrap_or(0);
                    let is_bound = trimmed.contains(" lowerbound") || trimmed.contains(" upperbound");
                    if !is_bound || parsed.depth > prev_depth || !lines_by_pv.contains_key(&parsed.multipv) {
                        lines_by_pv.insert(parsed.multipv, parsed);
                    }

                    if let Some(tx) = on_info {
                        if last_emit.elapsed() >= Duration::from_millis(65) {
                            let snapshot: Vec<EngineLine> = lines_by_pv.values().cloned().collect();
                            if tx.try_send(snapshot).is_err() {
                                // Receiver closed (SSE client disconnected) -> cancel search immediately!
                                if tx.is_closed() {
                                    cancelled = true;
                                    if !stop_sent {
                                        let _ = self.send_line("stop").await;
                                        stop_sent = true;
                                    }
                                }
                            } else {
                                last_emit = Instant::now();
                            }
                        }
                    }
                }
            }
        }

        if cancelled {
            return Ok(EngineSearchResult {
                engine_id: req.engine_id.clone(),
                engine_name: req.engine_name.clone(),
                best_move: None,
                lines: vec![],
                terminal: false,
                cancelled: true,
            });
        }

        let lines: Vec<EngineLine> = lines_by_pv.into_values().collect();
        let final_best = if use_softmax {
            pick_calibrated_softmax_move(
                &lines,
                pos_info.turn_is_black,
                target_elo.unwrap_or(1500),
                best_move.clone(),
            )
        } else {
            best_move.or_else(|| lines.first().and_then(|l| l.first_move.clone()))
        };

        Ok(EngineSearchResult {
            engine_id: req.engine_id.clone(),
            engine_name: req.engine_name.clone(),
            best_move: final_best,
            lines,
            terminal: false,
            cancelled: false,
        })
    }
}

pub fn parse_uci_info_line(line: &str, turn_is_black: bool) -> Option<EngineLine> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.first().copied() != Some("info") {
        return None;
    }

    let mut depth: u32 = 0;
    let mut seldepth: u32 = 0;
    let mut multipv: u32 = 1;
    let mut nodes: u64 = 0;
    let mut nps: u64 = 0;
    let mut score_cp: Option<i32> = None;
    let mut score_mate: Option<i32> = None;
    let mut pv: Vec<String> = Vec::new();

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i] {
            "depth" if i + 1 < tokens.len() => {
                depth = tokens[i + 1].parse().unwrap_or(depth);
                i += 2;
            }
            "seldepth" if i + 1 < tokens.len() => {
                seldepth = tokens[i + 1].parse().unwrap_or(seldepth);
                i += 2;
            }
            "multipv" if i + 1 < tokens.len() => {
                multipv = tokens[i + 1].parse().unwrap_or(1).max(1);
                i += 2;
            }
            "nodes" if i + 1 < tokens.len() => {
                nodes = tokens[i + 1].parse().unwrap_or(nodes);
                i += 2;
            }
            "nps" if i + 1 < tokens.len() => {
                nps = tokens[i + 1].parse().unwrap_or(nps);
                i += 2;
            }
            "score" if i + 2 < tokens.len() => {
                match tokens[i + 1] {
                    "cp" => {
                        score_cp = tokens[i + 2].parse::<i32>().ok();
                    }
                    "mate" => {
                        score_mate = tokens[i + 2].parse::<i32>().ok();
                    }
                    _ => {}
                }
                i += 3;
            }
            "pv" => {
                pv = tokens[i + 1..].iter().map(|s| s.to_string()).collect();
                break;
            }
            _ => {
                i += 1;
            }
        }
    }

    if score_cp.is_none() && score_mate.is_none() {
        return None;
    }

    let sign = if turn_is_black { -1 } else { 1 };
    let (white_cp, white_mate) = if let Some(m) = score_mate {
        let wm = m * sign;
        let cp_equiv = if wm > 0 {
            (10_000 - wm.abs() * 10).max(5_000)
        } else if wm < 0 {
            (-10_000 + wm.abs() * 10).min(-5_000)
        } else {
            // mate 0 means side to move is checkmated
            if turn_is_black { 10_000 } else { -10_000 }
        };
        (cp_equiv, Some(wm))
    } else {
        (score_cp.unwrap_or(0) * sign, None)
    };

    let first_move = pv.first().cloned();

    Some(EngineLine {
        multipv,
        depth,
        seldepth,
        nodes,
        nps,
        white_cp,
        white_mate,
        first_move,
        pv,
    })
}
