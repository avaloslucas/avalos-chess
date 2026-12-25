//! Base de datos SQLite para partidas guardadas, revisiones e importación PGN masiva.

use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const DEFAULT_DB_PATH: &str = "data/games/avalos.db";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameRecord {
    pub id: i64,
    pub title: String,
    pub event: String,
    pub white: String,
    pub black: String,
    pub white_elo: i64,
    pub black_elo: i64,
    pub result: String,
    pub termination: String,
    pub eco: String,
    pub opening_name: String,
    pub time_control: String,
    pub engine_used: String,
    pub date_played: String,
    pub pgn: String,
    pub final_fen: Option<String>,
    pub white_accuracy: Option<f64>,
    pub black_accuracy: Option<f64>,
    pub review_json: Option<String>,
    #[serde(default)]
    pub has_review: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewGameRequest {
    pub title: Option<String>,
    pub event: Option<String>,
    pub white: Option<String>,
    pub black: Option<String>,
    pub white_elo: Option<i64>,
    pub black_elo: Option<i64>,
    pub result: Option<String>,
    pub termination: Option<String>,
    pub eco: Option<String>,
    pub opening_name: Option<String>,
    pub time_control: Option<String>,
    pub engine_used: Option<String>,
    pub date_played: Option<String>,
    pub pgn: Option<String>,
    pub final_fen: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamesListResponse {
    pub total_count: usize,
    pub games: Vec<GameRecord>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBulkResponse {
    pub imported_count: usize,
    pub total_count: usize,
    pub last_game: Option<GameRecord>,
    pub persisted: bool,
    pub storage_warning: Option<String>,
}

pub struct GameDatabase {
    path: PathBuf,
    conn: Mutex<Connection>,
}

impl GameDatabase {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path_buf = path.as_ref().to_path_buf();
        if let Some(parent) = path_buf.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("No se pudo crear directorio de DB {:?}: {}", parent, e))?;
            }
        }
        let conn = Connection::open(&path_buf)
            .map_err(|e| format!("No se pudo abrir SQLite {:?}: {}", path_buf, e))?;

        let db = Self {
            path: path_buf,
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        db.seed_if_empty()?;
        Ok(db)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    fn init_schema(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;
             PRAGMA cache_size = -16000;
             CREATE TABLE IF NOT EXISTS games (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                event TEXT NOT NULL,
                white TEXT NOT NULL,
                black TEXT NOT NULL,
                white_elo INTEGER NOT NULL DEFAULT 1500,
                black_elo INTEGER NOT NULL DEFAULT 1500,
                result TEXT NOT NULL DEFAULT '*',
                termination TEXT NOT NULL DEFAULT '',
                eco TEXT NOT NULL DEFAULT 'A00',
                opening_name TEXT NOT NULL DEFAULT 'Apertura',
                time_control TEXT NOT NULL DEFAULT 'Clásico',
                engine_used TEXT NOT NULL DEFAULT 'stockfish',
                date_played TEXT NOT NULL DEFAULT '',
                pgn TEXT NOT NULL DEFAULT '',
                final_fen TEXT,
                white_accuracy REAL,
                black_accuracy REAL,
                review_json TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
             );
             CREATE INDEX IF NOT EXISTS idx_games_search ON games (white, black, eco, opening_name, event);",
        )
        .map_err(|e| format!("Error inicializando esquema SQLite: {}", e))?;
        Ok(())
    }

    fn seed_if_empty(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM games", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        if count > 0 {
            return Ok(());
        }

        let seeds = [
            (
                "Garry Kasparov vs Veselin Topalov (La Inmortal de Kasparov)",
                "Hoogovens Wijk aan Zee",
                "Garry Kasparov",
                "Veselin Topalov",
                2812,
                2700,
                "1-0",
                "Sacrificio brillante de torre en d4",
                "B07",
                "Defensa Pirc",
                "Clásico",
                "stockfish",
                "1999.01.20",
                "1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0",
                96.4,
                88.1,
            ),
            (
                "Paul Morphy vs Duque de Brunswick & Conde Isouard (La Partida de la Ópera)",
                "Ópera de París",
                "Paul Morphy",
                "Duque de Brunswick",
                2740,
                2150,
                "1-0",
                "Jaque mate clásico con sacrificio de dama",
                "C41",
                "Defensa Philidor",
                "Clásico",
                "stockfish",
                "1858.11.02",
                "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0",
                98.7,
                74.2,
            ),
            (
                "Donald Byrne vs Bobby Fischer (La Partida del Siglo)",
                "Rosenwald Memorial Nueva York",
                "Donald Byrne",
                "Bobby Fischer",
                2530,
                2660,
                "0-1",
                "Jaque mate tras sacrificio histórico de dama (17...Be6!!)",
                "D92",
                "Defensa Grünfeld",
                "Clásico",
                "plentychess",
                "1956.10.17",
                "1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1",
                83.5,
                97.2,
            ),
            (
                "Magnus Carlsen vs Ian Nepomniachtchi (Campeonato Mundial Juego 6)",
                "Campeonato Mundial FIDE Dubái",
                "Magnus Carlsen",
                "Ian Nepomniachtchi",
                2855,
                2782,
                "1-0",
                "Técnica magistral de final",
                "D02",
                "Apertura Catalana",
                "Clásico",
                "reckless",
                "2021.12.03",
                "1. d4 Nf6 2. Nf3 d5 3. g3 e6 4. Bg2 Be7 5. O-O O-O 6. b3 c5 7. dxc5 Bxc5 8. c4 dxc4 9. Qc2 Qe7 10. Nbd2 Nc6 11. Nxc4 b5 12. Nce5 Nb4 13. Qb2 Bb7 14. a3 Nc6 15. Nd3 Bb6 16. Bg5 Rfd8 17. Bxf6 gxf6 18. Rac1 Nd4 19. Nxd4 Bxd4 20. Qa2 Bxg2 21. Kxg2 Qb7+ 22. Kg1 Qe4 23. Qc2 a5 24. Rfd1 Kg7 25. Rd2 Rac8 26. Qxc8 Rxc8 27. Rxc8 Qd5 28. b4 a4 29. e3 Be5 30. h4 h5 31. Kh2 Bb2 32. Rc5 Qd6 33. Rd1 Bxa3 34. Rxb5 Qd7 35. Rc5 e5 36. Rc2 Qd5 37. Rdd2 Qb3 38. Ra2 e4 39. Nc5 Qxb4 40. Nxe4 Qb3 1-0",
                95.8,
                91.4,
            ),
            (
                "Adolf Anderssen vs Lionel Kieseritzky (La Partida Inmortal)",
                "Londres 1851",
                "Adolf Anderssen",
                "Lionel Kieseritzky",
                2600,
                2510,
                "1-0",
                "Doble sacrificio de torre y dama para mate con piezas menores",
                "C33",
                "Gambito de Rey Aceptado",
                "Clásico",
                "stockfish",
                "1851.06.21",
                "1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0",
                94.1,
                79.6,
            ),
            (
                "Gligoric vs Miguel Najdorf (La Inmortal Polaca / Argentina)",
                "Olimpiada de Dubrovnik",
                "Svetozar Gligoric",
                "Miguel Najdorf",
                2580,
                2640,
                "0-1",
                "Contraataque dinámico en la Defensa Siciliana Najdorf",
                "B90",
                "Defensa Siciliana Najdorf",
                "Clásico",
                "obsidian",
                "1950.08.25",
                "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be2 e5 7. Nb3 Be7 8. O-O O-O 9. Be3 Be6 10. f4 exf4 11. Rxf4 Nbd7 12. Nd4 Ne5 13. Nf5 Bxf5 14. exf5 d5 15. Bd4 Bd6 16. Rh4 Re8 17. Qd2 Ne4 18. Rxe4 dxe4 19. Nxe4 Nc6 20. Nxd6 Qxd6 21. Bf2 Rad8 0-1",
                87.3,
                95.9,
            ),
        ];

        for s in seeds {
            conn.execute(
                "INSERT INTO games (title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, pgn, white_accuracy, black_accuracy)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
                params![s.0, s.1, s.2, s.3, s.4, s.5, s.6, s.7, s.8, s.9, s.10, s.11, s.12, s.13, s.14, s.15],
            )
            .map_err(|e| format!("Error insertando partida semilla: {}", e))?;
        }
        Ok(())
    }

    fn row_to_game(row: &rusqlite::Row<'_>) -> rusqlite::Result<GameRecord> {
        let review_json: Option<String> = row.get(18)?;
        let has_review = review_json
            .as_deref()
            .map(|s| !s.is_empty() && s != "null")
            .unwrap_or(false);
        Ok(GameRecord {
            id: row.get(0)?,
            title: row.get(1)?,
            event: row.get(2)?,
            white: row.get(3)?,
            black: row.get(4)?,
            white_elo: row.get(5)?,
            black_elo: row.get(6)?,
            result: row.get(7)?,
            termination: row.get(8)?,
            eco: row.get(9)?,
            opening_name: row.get(10)?,
            time_control: row.get(11)?,
            engine_used: row.get(12)?,
            date_played: row.get(13)?,
            pgn: row.get(14)?,
            final_fen: row.get(15)?,
            white_accuracy: row.get(16)?,
            black_accuracy: row.get(17)?,
            review_json,
            has_review,
        })
    }

    fn row_to_game_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<GameRecord> {
        let has_review_int: i64 = row.get(16)?;
        Ok(GameRecord {
            id: row.get(0)?,
            title: row.get(1)?,
            event: row.get(2)?,
            white: row.get(3)?,
            black: row.get(4)?,
            white_elo: row.get(5)?,
            black_elo: row.get(6)?,
            result: row.get(7)?,
            termination: row.get(8)?,
            eco: row.get(9)?,
            opening_name: row.get(10)?,
            time_control: row.get(11)?,
            engine_used: row.get(12)?,
            date_played: row.get(13)?,
            pgn: String::new(),
            final_fen: None,
            white_accuracy: row.get(14)?,
            black_accuracy: row.get(15)?,
            review_json: None,
            has_review: has_review_int != 0,
        })
    }

    pub fn list_games_summary(&self, query: &str) -> Result<GamesListResponse, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let total_count: usize = conn
            .query_row("SELECT COUNT(*) FROM games", [], |row| row.get::<_, i64>(0))
            .map_err(|e| e.to_string())? as usize;

        let q = query.trim();
        let games = if q.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, white_accuracy, black_accuracy,
                            (review_json IS NOT NULL AND review_json != '' AND review_json != 'null') AS has_review
                     FROM games ORDER BY id DESC LIMIT 200",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], Self::row_to_game_summary)
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        } else {
            let pattern = format!("%{}%", q.to_lowercase());
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, white_accuracy, black_accuracy,
                            (review_json IS NOT NULL AND review_json != '' AND review_json != 'null') AS has_review
                     FROM games
                     WHERE lower(title) LIKE ?1
                        OR lower(event) LIKE ?1
                        OR lower(white) LIKE ?1
                        OR lower(black) LIKE ?1
                        OR lower(opening_name) LIKE ?1
                        OR lower(eco) LIKE ?1
                     ORDER BY id DESC LIMIT 200",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![pattern], Self::row_to_game_summary)
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        };

        Ok(GamesListResponse { total_count, games })
    }

    pub fn get_game(&self, id: i64) -> Result<Option<GameRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, pgn, final_fen, white_accuracy, black_accuracy, review_json
                 FROM games WHERE id = ?1",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query_map(params![id], Self::row_to_game)
            .map_err(|e| e.to_string())?;
        match rows.next() {
            Some(Ok(g)) => Ok(Some(g)),
            Some(Err(e)) => Err(e.to_string()),
            None => Ok(None),
        }
    }

    pub fn list_games(&self, query: &str) -> Result<GamesListResponse, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let total_count: usize = conn
            .query_row("SELECT COUNT(*) FROM games", [], |row| row.get::<_, i64>(0))
            .map_err(|e| e.to_string())? as usize;

        let q = query.trim();
        let games = if q.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, pgn, final_fen, white_accuracy, black_accuracy, review_json
                     FROM games ORDER BY id DESC LIMIT 200",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], Self::row_to_game)
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        } else {
            let pattern = format!("%{}%", q.to_lowercase());
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, pgn, final_fen, white_accuracy, black_accuracy, review_json
                     FROM games
                     WHERE lower(title) LIKE ?1
                        OR lower(event) LIKE ?1
                        OR lower(white) LIKE ?1
                        OR lower(black) LIKE ?1
                        OR lower(opening_name) LIKE ?1
                        OR lower(eco) LIKE ?1
                     ORDER BY id DESC LIMIT 200",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![pattern], Self::row_to_game)
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        };

        Ok(GamesListResponse { total_count, games })
    }

    pub fn insert_game(&self, req: NewGameRequest) -> Result<GameRecord, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let today = Utc::now().format("%Y.%m.%d").to_string();
        let white = req.white.unwrap_or_else(|| "Blancas".to_string());
        let black = req.black.unwrap_or_else(|| "Negras".to_string());
        let title = req
            .title
            .unwrap_or_else(|| format!("{} vs {}", white, black));
        let event = req
            .event
            .unwrap_or_else(|| "Partida Avalos Chess".to_string());
        let white_elo = req.white_elo.unwrap_or(1500);
        let black_elo = req.black_elo.unwrap_or(2000);
        let result = req.result.unwrap_or_else(|| "*".to_string());
        let termination = req
            .termination
            .unwrap_or_else(|| "Partida guardada".to_string());
        let eco = req.eco.unwrap_or_else(|| "A00".to_string());
        let opening_name = req
            .opening_name
            .unwrap_or_else(|| "Apertura".to_string());
        let time_control = req
            .time_control
            .unwrap_or_else(|| "Clásico".to_string());
        let engine_used = req
            .engine_used
            .unwrap_or_else(|| "stockfish".to_string());
        let date_played = req.date_played.unwrap_or(today);
        let pgn = req.pgn.unwrap_or_default();
        let final_fen = req.final_fen;

        conn.execute(
            "INSERT INTO games (title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, pgn, final_fen)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                title,
                event,
                white,
                black,
                white_elo,
                black_elo,
                result,
                termination,
                eco,
                opening_name,
                time_control,
                engine_used,
                date_played,
                pgn,
                final_fen
            ],
        )
        .map_err(|e| format!("Error guardando partida en SQLite: {}", e))?;

        let id = conn.last_insert_rowid();
        Ok(GameRecord {
            id,
            title,
            event,
            white,
            black,
            white_elo,
            black_elo,
            result,
            termination,
            eco,
            opening_name,
            time_control,
            engine_used,
            date_played,
            pgn,
            final_fen,
            white_accuracy: None,
            black_accuracy: None,
            review_json: None,
            has_review: false,
        })
    }

    pub fn delete_game(&self, id: i64) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute("DELETE FROM games WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(changed > 0)
    }

    pub fn save_review(
        &self,
        id: i64,
        white_accuracy: f64,
        black_accuracy: f64,
        review_json: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE games SET white_accuracy = ?1, black_accuracy = ?2, review_json = ?3 WHERE id = ?4",
            params![white_accuracy, black_accuracy, review_json, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn import_bulk_pgn(&self, raw_pgn: &str) -> Result<ImportBulkResponse, String> {
        let parsed = parse_multi_game_pgn(raw_pgn);
        if parsed.is_empty() {
            return Err("No se encontraron partidas válidas en el PGN".to_string());
        }

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut last_game: Option<GameRecord> = None;

        for g in &parsed {
            tx.execute(
                "INSERT INTO games (title, event, white, black, white_elo, black_elo, result, termination, eco, opening_name, time_control, engine_used, date_played, pgn)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![
                    g.title,
                    g.event,
                    g.white,
                    g.black,
                    g.white_elo,
                    g.black_elo,
                    g.result,
                    g.termination,
                    g.eco,
                    g.opening_name,
                    g.time_control,
                    g.engine_used,
                    g.date_played,
                    g.pgn
                ],
            )
            .map_err(|e| format!("Error importando PGN: {}", e))?;

            let mut rec = g.clone();
            rec.id = tx.last_insert_rowid();
            last_game = Some(rec);
        }

        tx.commit().map_err(|e| e.to_string())?;

        let total_count: usize = conn
            .query_row("SELECT COUNT(*) FROM games", [], |row| row.get::<_, i64>(0))
            .map_err(|e| e.to_string())? as usize;

        Ok(ImportBulkResponse {
            imported_count: parsed.len(),
            total_count,
            last_game,
            persisted: true,
            storage_warning: None,
        })
    }
}

fn split_pgn_chunks(raw: &str) -> Vec<String> {
    let cleaned = raw
        .trim_start_matches('\u{feff}')
        .replace("\r\n", "\n")
        .replace('\r', "\n");

    let mut chunks: Vec<String> = Vec::new();
    let mut current = String::new();
    let mut seen_moves = false;

    for line in cleaned.lines() {
        let trimmed = line.trim();
        let is_header = trimmed.starts_with('[') && trimmed.ends_with(']');
        if is_header && seen_moves && !current.trim().is_empty() {
            chunks.push(current.trim().to_string());
            current.clear();
            seen_moves = false;
        }
        if !is_header && !trimmed.is_empty() {
            seen_moves = true;
        }
        current.push_str(line);
        current.push('\n');
    }
    if !current.trim().is_empty() {
        chunks.push(current.trim().to_string());
    }
    chunks
}

fn parse_pgn_headers(chunk: &str) -> HashMap<String, String> {
    let mut headers = HashMap::new();
    for line in chunk.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            let inner = &trimmed[1..trimmed.len() - 1];
            if let Some(first_space) = inner.find(|c: char| c.is_whitespace()) {
                let key = inner[..first_space].trim();
                let val_part = inner[first_space..].trim();
                if val_part.starts_with('"') && val_part.ends_with('"') && val_part.len() >= 2 {
                    headers.insert(key.to_string(), val_part[1..val_part.len() - 1].to_string());
                }
            }
        }
    }
    headers
}

pub fn parse_multi_game_pgn(raw: &str) -> Vec<GameRecord> {
    if raw.trim().is_empty() {
        return Vec::new();
    }
    let today = Utc::now().format("%Y.%m.%d").to_string();
    let mut out = Vec::new();

    for chunk in split_pgn_chunks(raw) {
        let headers = parse_pgn_headers(&chunk);
        let has_moves = chunk
            .lines()
            .any(|l| {
                let t = l.trim();
                !t.is_empty() && !(t.starts_with('[') && t.ends_with(']'))
            });
        if !has_moves && headers.is_empty() {
            continue;
        }

        let white = headers
            .get("White")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Blancas".to_string());
        let black = headers
            .get("Black")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Negras".to_string());
        let result = headers
            .get("Result")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "*".to_string());
        let eco = headers
            .get("ECO")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "A00".to_string());
        let opening_name = headers
            .get("Opening")
            .or_else(|| headers.get("Variant"))
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| {
                if eco != "A00" {
                    format!("Apertura {}", eco)
                } else {
                    "Partida PGN".to_string()
                }
            });
        let event = headers
            .get("Event")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Base de Datos PGN".to_string());
        let date_played = headers
            .get("Date")
            .or_else(|| headers.get("UTCDate"))
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| today.clone());
        let white_elo = headers
            .get("WhiteElo")
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(1500);
        let black_elo = headers
            .get("BlackElo")
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(1500);
        let termination = headers
            .get("Termination")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| event.clone());
        let time_control = headers
            .get("TimeControl")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Clásico".to_string());

        out.push(GameRecord {
            id: 0,
            title: format!("{} vs {}", white, black),
            event,
            white,
            black,
            white_elo,
            black_elo,
            result,
            termination,
            eco,
            opening_name,
            time_control,
            engine_used: "stockfish".to_string(),
            date_played,
            pgn: chunk,
            final_fen: None,
            white_accuracy: None,
            black_accuracy: None,
            review_json: None,
            has_review: false,
        });
    }

    out
}
