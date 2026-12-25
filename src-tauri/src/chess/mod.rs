//! Lógica central del ajedrez: validación de posiciones, normalización de evaluaciones,
//! calibración ELO y clasificación de jugadas para revisión de partidas.

use rand::Rng;
use serde::{Deserialize, Serialize};
use shakmaty::{
    fen::Fen, san::SanPlus, uci::UciMove, CastlingMode, Chess, Color, EnPassantMode, Outcome,
    Position, Role,
};
use std::collections::HashMap;

pub const START_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

#[derive(Debug, Clone)]
pub struct PositionInfo {
    pub fen: String,
    pub turn_is_black: bool,
    pub fullmove_number: u32,
    pub is_over: bool,
    pub is_checkmate: bool,
    pub winner: Option<Color>,
    pub material_diff_w_cp: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineLine {
    pub multipv: u32,
    pub depth: u32,
    pub seldepth: u32,
    pub nodes: u64,
    pub nps: u64,
    pub white_cp: i32,
    pub white_mate: Option<i32>,
    pub first_move: Option<String>,
    pub pv: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSearchResult {
    pub engine_id: String,
    pub engine_name: String,
    pub best_move: Option<String>,
    pub lines: Vec<EngineLine>,
    #[serde(default)]
    pub terminal: bool,
    #[serde(default)]
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvalBarPayload {
    #[serde(rename = "type")]
    pub msg_type: String,
    pub depth: u32,
    pub turno: String,
    pub score_type: String,
    pub raw_score: i32,
    pub score_blanco: i32,
    pub porcentaje_blanco: f64,
    pub texto_score: String,
    pub white_cp: i32,
    pub white_mate: Option<i32>,
    pub terminal_result: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveClassification {
    #[serde(rename = "type")]
    pub kind: String,
    pub label: String,
    pub symbol: String,
    pub color: String,
    pub cp_loss: f64,
    pub wp_loss: f64,
    pub accuracy: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveReview {
    pub ply: usize,
    pub move_number: u32,
    pub side: String,
    pub uci: String,
    pub san: String,
    pub white_cp: i32,
    pub white_mate: Option<i32>,
    pub best_move_uci: Option<String>,
    pub classification: MoveClassification,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SideCounts {
    pub brilliant: u32,
    pub great: u32,
    pub best: u32,
    pub excellent: u32,
    pub good: u32,
    pub book: u32,
    pub inaccuracy: u32,
    pub mistake: u32,
    pub blunder: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ReviewCounts {
    pub w: SideCounts,
    pub b: SideCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewResult {
    pub cancelled: bool,
    pub white_accuracy: f64,
    pub black_accuracy: f64,
    pub counts: ReviewCounts,
    pub moves: Vec<MoveReview>,
}

#[derive(Debug, Clone)]
pub struct PlyEval {
    pub white_cp: i32,
    pub white_mate: Option<i32>,
    pub second_white_cp: Option<i32>,
    pub best_move: Option<String>,
}

pub fn normalize_fen(fen: &str) -> String {
    let trimmed = fen.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("startpos") {
        START_FEN.to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn material_diff_white_cp(pos: &Chess) -> i32 {
    let board = pos.board();
    let mut diff = 0i32;
    for (_, piece) in board.iter() {
        let val = match piece.role {
            Role::Pawn => 100,
            Role::Knight => 300,
            Role::Bishop => 300,
            Role::Rook => 500,
            Role::Queen => 900,
            Role::King => 0,
        };
        if piece.color == Color::White {
            diff += val;
        } else {
            diff -= val;
        }
    }
    diff
}

pub fn build_position(fen: &str, uci_moves: &[String]) -> Result<(Chess, Vec<String>), String> {
    let norm = normalize_fen(fen);
    let parsed: Fen = norm
        .parse()
        .map_err(|e| format!("FEN inválido '{}': {}", norm, e))?;
    let mut pos: Chess = parsed
        .into_position(CastlingMode::Standard)
        .map_err(|e| format!("Posición FEN inválida: {}", e))?;
    let mut sans = Vec::with_capacity(uci_moves.len());

    for mv_str in uci_moves {
        let trimmed = mv_str.trim();
        if trimmed.is_empty() {
            continue;
        }
        let uci: UciMove = trimmed
            .parse()
            .map_err(|e| format!("Jugada UCI inválida '{}': {}", trimmed, e))?;
        let mv = uci
            .to_move(&pos)
            .map_err(|e| format!("Jugada ilegal '{}': {}", trimmed, e))?;
        let san = SanPlus::from_move(pos.clone(), &mv).to_string();
        sans.push(san);
        pos.play_unchecked(&mv);
    }

    Ok((pos, sans))
}

pub fn inspect_position(fen: &str, uci_moves: &[String]) -> PositionInfo {
    if let Ok((pos, _)) = build_position(fen, uci_moves) {
        let outcome = pos.outcome();
        let is_over = outcome.is_some();
        let is_checkmate = pos.is_checkmate();
        let winner = match outcome {
            Some(Outcome::Decisive { winner }) => Some(winner),
            _ => None,
        };
        let fullmove_number = u32::from(pos.fullmoves());
        let turn_is_black = pos.turn() == Color::Black;
        let final_fen = Fen::from_position(pos.clone(), EnPassantMode::Legal).to_string();
        let material_diff_w_cp = material_diff_white_cp(&pos);
        PositionInfo {
            fen: final_fen,
            turn_is_black,
            fullmove_number,
            is_over,
            is_checkmate,
            winner,
            material_diff_w_cp,
        }
    } else {
        // Fallback minimal FEN parser if position has minor non-standard flags
        let norm = normalize_fen(fen);
        let parts: Vec<&str> = norm.split_whitespace().collect();
        let base_black = parts.get(1).copied() == Some("b");
        let turn_is_black = if uci_moves.len() % 2 == 1 {
            !base_black
        } else {
            base_black
        };
        let fullmove_number = parts
            .get(5)
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(1);
        PositionInfo {
            fen: norm,
            turn_is_black,
            fullmove_number,
            is_over: false,
            is_checkmate: false,
            winner: None,
            material_diff_w_cp: 0,
        }
    }
}

pub fn build_terminal_result(
    engine_id: &str,
    engine_name: &str,
    info: &PositionInfo,
) -> EngineSearchResult {
    let (white_cp, white_mate) = if info.is_checkmate {
        match info.winner {
            Some(Color::White) => (10000, Some(0)),
            Some(Color::Black) => (-10000, Some(0)),
            None => (0, None),
        }
    } else {
        (0, None)
    };
    EngineSearchResult {
        engine_id: engine_id.to_string(),
        engine_name: engine_name.to_string(),
        best_move: None,
        lines: vec![EngineLine {
            multipv: 1,
            depth: 0,
            seldepth: 0,
            nodes: 0,
            nps: 0,
            white_cp,
            white_mate,
            first_move: None,
            pv: vec![],
        }],
        terminal: true,
        cancelled: false,
    }
}

pub fn build_eval_bar_payload(
    top: &EngineLine,
    turn_is_black: bool,
    terminal_info: Option<&PositionInfo>,
) -> EvalBarPayload {
    let turno = if turn_is_black { "b" } else { "w" }.to_string();

    if let Some(info) = terminal_info {
        if info.is_over {
            if info.is_checkmate {
                let white_won = info.winner == Some(Color::White);
                let result = if white_won { "1-0" } else { "0-1" }.to_string();
                let score = if white_won { 10000 } else { -10000 };
                return EvalBarPayload {
                    msg_type: "eval".to_string(),
                    depth: top.depth,
                    turno,
                    score_type: "mate".to_string(),
                    raw_score: 0,
                    score_blanco: score,
                    porcentaje_blanco: if white_won { 100.0 } else { 0.0 },
                    texto_score: result.clone(),
                    white_cp: score,
                    white_mate: None,
                    terminal_result: Some(result),
                };
            } else {
                return EvalBarPayload {
                    msg_type: "eval".to_string(),
                    depth: top.depth,
                    turno,
                    score_type: "cp".to_string(),
                    raw_score: 0,
                    score_blanco: 0,
                    porcentaje_blanco: 50.0,
                    texto_score: "½-½".to_string(),
                    white_cp: 0,
                    white_mate: None,
                    terminal_result: Some("½-½".to_string()),
                };
            }
        }
    }

    let (score_type, raw_score) = if let Some(wm) = top.white_mate {
        ("mate".to_string(), if turn_is_black { -wm } else { wm })
    } else {
        (
            "cp".to_string(),
            if turn_is_black {
                -top.white_cp
            } else {
                top.white_cp
            },
        )
    };

    let score_blanco = if turn_is_black { -raw_score } else { raw_score };
    let porcentaje_blanco = if score_type == "mate" {
        if score_blanco > 0 {
            100.0
        } else if score_blanco < 0 {
            0.0
        } else if turn_is_black {
            100.0
        } else {
            0.0
        }
    } else {
        (1.0 / (1.0 + 10.0_f64.powf(-(score_blanco as f64) / 400.0))) * 100.0
    };

    let texto_score = if score_type == "mate" {
        if score_blanco == 0 {
            if turn_is_black {
                "1-0".to_string()
            } else {
                "0-1".to_string()
            }
        } else {
            format!("M{}", score_blanco.abs())
        }
    } else {
        let pawns = (score_blanco as f64) / 100.0;
        if score_blanco > 0 {
            format!("+{:.1}", pawns)
        } else {
            format!("{:.1}", pawns)
        }
    };

    let terminal_result = if score_type == "mate" && score_blanco == 0 {
        Some(texto_score.clone())
    } else {
        None
    };

    EvalBarPayload {
        msg_type: "eval".to_string(),
        depth: top.depth,
        turno,
        score_type,
        raw_score,
        score_blanco,
        porcentaje_blanco,
        texto_score,
        white_cp: top.white_cp,
        white_mate: if terminal_result.is_some() {
            None
        } else {
            top.white_mate
        },
        terminal_result,
    }
}

pub fn win_prob_from_mover_score(mover_cp: i32, mover_mate: Option<i32>) -> f64 {
    if let Some(m) = mover_mate {
        return if m > 0 { 100.0 } else { 0.0 };
    }
    let clamped = (mover_cp as f64).clamp(-2000.0, 2000.0);
    50.0 + 50.0 * (2.0 / (1.0 + (-0.00368208 * clamped).exp()) - 1.0)
}

/// Calibrated softmax move selection over MultiPV candidates for engines without native UCI_Elo.
/// Tuned so 2000+ ELO plays tactically sharp chess without hanging material, while lower ELOs
/// introduce realistic, gradual human-like inaccuracies.
pub fn pick_calibrated_softmax_move(
    lines: &[EngineLine],
    turn_is_black: bool,
    elo: u32,
    best_move: Option<String>,
) -> Option<String> {
    if lines.len() < 2 || elo >= 2400 {
        return best_move;
    }
    let sign = if turn_is_black { -1 } else { 1 };
    let mut by_move: HashMap<String, &EngineLine> = HashMap::new();
    for ln in lines {
        if let Some(fm) = &ln.first_move {
            let replace = match by_move.get(fm) {
                None => true,
                Some(prev) => ln.depth > prev.depth,
            };
            if replace {
                by_move.insert(fm.clone(), ln);
            }
        }
    }

    let mut sorted: Vec<&EngineLine> = by_move.into_values().collect();
    sorted.sort_by(|a, b| (b.white_cp * sign).cmp(&(a.white_cp * sign)));
    if sorted.len() < 2 {
        return best_move;
    }

    // Normalized weakness t in [0.0 (2400 ELO), 1.0 (800 ELO)]
    // At 2000 ELO (t = 0.25): temp_wp ≈ 0.9%, max_wp_loss ≈ 3.1% (~30 cp) -> solid expert play
    // At 1600 ELO (t = 0.50): temp_wp ≈ 3.7%, max_wp_loss ≈ 9.6% (~95 cp) -> club player
    // At 1200 ELO (t = 0.75): temp_wp ≈ 9.4%, max_wp_loss ≈ 19.8% (~210 cp) -> casual
    // At  800 ELO (t = 1.00): temp_wp ≈ 18.0%, max_wp_loss ≈ 34.0% (~400 cp) -> beginner
    let t = ((2400.0 - (elo.max(800) as f64)) / 1600.0).clamp(0.0, 1.0);
    let temp_wp = (18.0 * t.powf(2.25)).max(0.45);
    let max_wp_loss = 0.6 + 33.4 * t.powf(1.85);

    let top = sorted[0];
    let top_wp = win_prob_from_mover_score(top.white_cp * sign, top.white_mate.map(|m| m * sign));
    let bm_wp = best_move
        .as_ref()
        .and_then(|bm| sorted.iter().find(|ln| ln.first_move.as_deref() == Some(bm.as_str())))
        .map(|ln| win_prob_from_mover_score(ln.white_cp * sign, ln.white_mate.map(|m| m * sign)))
        .unwrap_or(top_wp);

    let effective_top_wp = top_wp.max(bm_wp);
    let eff_max_loss = if effective_top_wp >= 95.0 && elo >= 1600 {
        max_wp_loss.min(if elo >= 2000 { 1.2 } else { 4.5 })
    } else {
        max_wp_loss
    };

    let scored: Vec<(&EngineLine, f64)> = sorted
        .into_iter()
        .map(|ln| {
            let wp = win_prob_from_mover_score(ln.white_cp * sign, ln.white_mate.map(|m| m * sign));
            (ln, (effective_top_wp - wp).max(0.0))
        })
        .collect();

    let mut pool: Vec<(&EngineLine, f64)> = scored
        .iter()
        .copied()
        .filter(|(_, wp_loss)| *wp_loss <= eff_max_loss)
        .collect();
    if pool.is_empty() {
        pool.push(scored[0]);
    }

    let weights: Vec<f64> = pool
        .iter()
        .map(|(_, wp_loss)| (-wp_loss / temp_wp).exp())
        .collect();
    let sum_w: f64 = weights.iter().sum();
    let mut pick: f64 = rand::thread_rng().gen::<f64>() * sum_w;

    for (idx, (ln, _)) in pool.iter().enumerate() {
        pick -= weights[idx];
        if pick <= 0.0 {
            if let Some(fm) = &ln.first_move {
                return Some(fm.clone());
            }
        }
    }

    pool[0].0.first_move.clone().or(best_move)
}

fn review_win_pct(cp: f64) -> f64 {
    let clamped = cp.clamp(-2500.0, 2500.0);
    50.0 + 50.0 * (2.0 / (1.0 + (-0.00368208 * clamped).exp()) - 1.0)
}

pub fn classify_game_review(
    initial_fen: &str,
    uci_moves: &[String],
    san_moves: &[String],
    ply_evals: &[PlyEval],
    mat_diffs: &[i32],
) -> ReviewResult {
    let norm_fen = normalize_fen(initial_fen);
    let root_info = inspect_position(&norm_fen, &[]);
    let start_turn_is_black = root_info.turn_is_black;
    let start_full_move = root_info.fullmove_number;

    let mut counts = ReviewCounts::default();
    let mut acc_w: Vec<f64> = Vec::new();
    let mut acc_b: Vec<f64> = Vec::new();
    let mut move_reviews: Vec<MoveReview> = Vec::with_capacity(uci_moves.len());
    let mut still_in_book = norm_fen == START_FEN;

    for i in 0..uci_moves.len() {
        if i + 1 >= ply_evals.len() {
            break;
        }
        let prev = &ply_evals[i];
        let curr = &ply_evals[i + 1];
        let is_w = if start_turn_is_black {
            i % 2 != 0
        } else {
            i % 2 == 0
        };
        let sign = if is_w { 1.0 } else { -1.0 };
        let sign_i = if is_w { 1 } else { -1 };

        let eval_before = (prev.white_cp as f64) * sign;
        let eval_after = (curr.white_cp as f64) * sign;
        let wp_before = review_win_pct(eval_before);
        let wp_after = review_win_pct(eval_after);
        let wp_loss = (wp_before - wp_after).max(0.0);
        let cp_loss = (eval_before - eval_after).max(0.0);

        let prev_mate_mover = prev.white_mate.map(|m| m * sign_i);
        let after_mate_mover = curr.white_mate.map(|m| m * sign_i);
        let missed_forced_mate = matches!(prev_mate_mover, Some(m) if m > 0)
            && !matches!(after_mate_mover, Some(m) if m > 0);
        let walked_into_mate = !matches!(prev_mate_mover, Some(m) if m < 0)
            && matches!(after_mate_mover, Some(m) if m < 0);

        let mut effective_wp_loss = wp_loss;
        if walked_into_mate {
            effective_wp_loss = effective_wp_loss.max(if eval_before > -400.0 { 38.0 } else { 18.0 });
        } else if missed_forced_mate {
            effective_wp_loss = effective_wp_loss.max(if eval_after < 350.0 {
                35.0
            } else if eval_after < 850.0 {
                18.0
            } else {
                9.0
            });
        } else if cp_loss >= 400.0 {
            effective_wp_loss = effective_wp_loss.max((16.0 + (cp_loss - 400.0) * 0.03).min(45.0));
        } else if cp_loss >= 200.0 {
            effective_wp_loss = effective_wp_loss.max(10.0 + (cp_loss - 200.0) * 0.03);
        }

        let move_acc = (103.1668 * (-0.04354 * effective_wp_loss).exp() - 3.1669).clamp(0.0, 100.0);

        let next_mat_gain_opp = if i + 2 < mat_diffs.len() {
            (mat_diffs[i] - mat_diffs[i + 2]) * sign_i
        } else {
            0
        };
        let is_sacrifice = next_mat_gain_opp >= 200 && eval_after >= 80.0;
        let second_best_gap = prev
            .second_white_cp
            .map(|sc| ((prev.white_cp as f64) * sign - (sc as f64) * sign).max(0.0));

        if still_in_book
            && !(i < 6
                && cp_loss <= 22.0
                && eval_before.abs() <= 95.0
                && eval_after.abs() <= 95.0
                && curr.white_mate.is_none())
        {
            still_in_book = false;
        }

        let is_clean_top = prev.best_move.as_deref() == Some(uci_moves[i].as_str())
            && !walked_into_mate
            && !(missed_forced_mate && eval_after < 500.0)
            && cp_loss < 140.0;

        let mk = |kind: &str, label: &str, symbol: &str, color: &str, cpl: f64, wpl: f64, acc: f64| {
            MoveClassification {
                kind: kind.to_string(),
                label: label.to_string(),
                symbol: symbol.to_string(),
                color: color.to_string(),
                cp_loss: cpl,
                wp_loss: wpl,
                accuracy: acc,
            }
        };

        let cls = if still_in_book && i < 6 && !walked_into_mate && !missed_forced_mate {
            mk("book", "Teoría", "T", "#8d6e52", cp_loss, wp_loss, 100.0)
        } else if is_clean_top {
            if is_sacrifice && second_best_gap.map(|g| g >= 35.0).unwrap_or(true) {
                mk("brilliant", "Brillante", "!!", "#0f8c87", 0.0, 0.0, 100.0)
            } else if second_best_gap.map(|g| g >= 150.0).unwrap_or(false)
                && eval_before.abs() < 750.0
                && eval_after >= -60.0
            {
                mk("great", "Gran Jugada", "!", "#2b6cb0", 0.0, 0.0, 100.0)
            } else {
                mk("best", "Mejor Jugada", "★", "#4d8b2a", 0.0, 0.0, 100.0)
            }
        } else if walked_into_mate {
            if eval_before > -400.0 {
                mk("blunder", "Error Grave", "??", "#ca3431", cp_loss, effective_wp_loss, move_acc)
            } else {
                mk("mistake", "Error", "?", "#d97706", cp_loss, effective_wp_loss, move_acc)
            }
        } else if missed_forced_mate {
            if eval_after < 350.0 {
                mk("blunder", "Error Grave", "??", "#ca3431", cp_loss, effective_wp_loss, move_acc)
            } else if eval_after < 850.0 {
                mk("mistake", "Error", "?", "#d97706", cp_loss, effective_wp_loss, move_acc)
            } else {
                mk("inaccuracy", "Imprecisión", "?!", "#b45309", cp_loss, effective_wp_loss, move_acc)
            }
        } else if (wp_loss <= 2.0 && cp_loss <= 30.0) || cp_loss <= 12.0 {
            mk("excellent", "Excelente", "✓", "#5c8f29", cp_loss, wp_loss, 100.0)
        } else if (wp_loss <= 5.5 && cp_loss <= 90.0) || cp_loss <= 35.0 {
            mk("good", "Buena", "○", "#5a7d52", cp_loss, wp_loss, move_acc)
        } else if (wp_loss <= 11.5 && cp_loss <= 200.0) || cp_loss <= 85.0 {
            mk("inaccuracy", "Imprecisión", "?!", "#b45309", cp_loss, wp_loss, move_acc)
        } else if (wp_loss <= 22.0 && cp_loss <= 380.0) || cp_loss <= 180.0 {
            mk("mistake", "Error", "?", "#d97706", cp_loss, wp_loss, move_acc)
        } else {
            mk("blunder", "Error Grave", "??", "#ca3431", cp_loss, effective_wp_loss, move_acc)
        };

        let side_counts = if is_w { &mut counts.w } else { &mut counts.b };
        match cls.kind.as_str() {
            "brilliant" => side_counts.brilliant += 1,
            "great" => side_counts.great += 1,
            "best" => side_counts.best += 1,
            "excellent" => side_counts.excellent += 1,
            "good" => side_counts.good += 1,
            "book" => side_counts.book += 1,
            "inaccuracy" => side_counts.inaccuracy += 1,
            "mistake" => side_counts.mistake += 1,
            _ => side_counts.blunder += 1,
        }

        if is_w {
            acc_w.push(cls.accuracy);
        } else {
            acc_b.push(cls.accuracy);
        }

        let offset = if start_turn_is_black { 1 } else { 0 };
        let move_number = start_full_move + ((i + offset) / 2) as u32;
        let san = san_moves
            .get(i)
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| uci_moves[i].clone());

        move_reviews.push(MoveReview {
            ply: i + 1,
            move_number,
            side: if is_w { "w" } else { "b" }.to_string(),
            uci: uci_moves[i].clone(),
            san,
            white_cp: curr.white_cp,
            white_mate: curr.white_mate,
            best_move_uci: prev.best_move.clone(),
            classification: cls,
        });
    }

    let avg = |arr: &[f64]| -> f64 {
        if arr.is_empty() {
            100.0
        } else {
            let sum: f64 = arr.iter().sum();
            ((sum / arr.len() as f64) * 10.0).round() / 10.0
        }
    };

    ReviewResult {
        cancelled: false,
        white_accuracy: avg(&acc_w),
        black_accuracy: avg(&acc_b),
        counts,
        moves: move_reviews,
    }
}
