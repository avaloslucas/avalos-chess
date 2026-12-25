export interface AppVersionInfo {
  name: string;
  version: string;
}

export interface EngineInfoDto {
  id: string;
  name: string;
  short: string;
  pill: string;
  avatar: string;
  color: string;
  rank: string;
  eloMax: number;
  internalMax: number;
  nativeElo: boolean;
  available: boolean;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth: number;
  nodes: number;
  nps: number;
  whiteCp: number;
  whiteMate: number | null;
  firstMove: string | null;
  pv: string[];
}

export interface EngineSearchResult {
  engineId: string;
  engineName: string;
  bestMove: string | null;
  lines: EngineLine[];
  terminal: boolean;
  cancelled: boolean;
}

export interface EvalBarEvent {
  type: 'eval' | 'done';
  depth?: number;
  turno?: string;
  scoreType?: 'cp' | 'mate';
  rawScore?: number;
  scoreBlanco?: number;
  porcentajeBlanco?: number;
  textoScore?: string;
  whiteCp?: number;
  whiteMate?: number | null;
  terminalResult?: string | null;
}

export interface AnalysisStreamEvent {
  type: 'info' | 'done';
  engineId?: string;
  engineName?: string;
  bestMove?: string | null;
  lines?: EngineLine[];
  terminal?: boolean;
  cancelled?: boolean;
}

export interface MoveClassification {
  type: string;
  label: string;
  symbol: string;
  color: string;
  cpLoss: number;
  wpLoss: number;
  accuracy: number;
}

export interface MoveReview {
  ply: number;
  moveNumber: number;
  side: string;
  uci: string;
  san: string;
  whiteCp: number;
  whiteMate: number | null;
  bestMoveUci: string | null;
  classification: MoveClassification;
}

export interface SideCounts {
  brilliant: number;
  great: number;
  best: number;
  excellent: number;
  good: number;
  book: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface ReviewCounts {
  w: SideCounts;
  b: SideCounts;
}

export interface ReviewResult {
  cancelled: boolean;
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: ReviewCounts;
  moves: MoveReview[];
}

export type ReviewStreamEvent =
  | { type: 'progress'; current: number; total: number }
  | { type: 'result'; review: ReviewResult }
  | { type: 'error'; error: string };

export interface GameRecord {
  id: number;
  title: string;
  event: string;
  white: string;
  black: string;
  white_elo: number;
  black_elo: number;
  result: string;
  termination: string;
  eco: string;
  opening_name: string;
  time_control: string;
  engine_used: string;
  date_played: string;
  pgn: string;
  final_fen: string | null;
  white_accuracy: number | null;
  black_accuracy: number | null;
  review_json: string | null;
  has_review: boolean;
}

export interface NewGameRequest {
  title?: string;
  event?: string;
  white?: string;
  black?: string;
  white_elo?: number;
  black_elo?: number;
  result?: string;
  termination?: string;
  eco?: string;
  opening_name?: string;
  time_control?: string;
  engine_used?: string;
  date_played?: string;
  pgn?: string;
  final_fen?: string;
}

export interface GamesListResponse {
  totalCount: number;
  games: GameRecord[];
}

export interface CreateGameResponse {
  game: GameRecord;
  persisted: boolean;
  storageWarning: string | null;
}

export interface DeleteGameResponse {
  deleted: number;
  persisted: boolean;
}

export interface ImportBulkResponse {
  importedCount: number;
  totalCount: number;
  lastGame: GameRecord | null;
  persisted: boolean;
  storageWarning: string | null;
}

export interface PlayRequest {
  engineId?: string;
  role?: string;
  fen?: string;
  moves?: string[];
  movetime?: number;
  elo?: number;
  multipv?: number;
}

export interface CompareRequest {
  fen?: string;
  moves?: string[];
  movetime?: number;
}

export interface ReviewRequest {
  gameId?: number | null;
  fen?: string;
  uciMoves: string[];
  sanMoves: string[];
  engineId?: string;
  movetimePerPly?: number;
}

export interface EvalBarRequest {
  fen?: string;
  depth?: number;
}

export interface AnalysisStreamRequest {
  engineId?: string;
  fen?: string;
  moves?: string[];
  multipv?: number;
  movetime?: number;
}

export interface StreamHandle {
  close: () => void;
}
