import { Channel, invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type {
  AnalysisStreamEvent,
  AnalysisStreamRequest,
  AppVersionInfo,
  CompareRequest,
  CreateGameResponse,
  DeleteGameResponse,
  EngineInfoDto,
  EngineSearchResult,
  EvalBarEvent,
  EvalBarRequest,
  GameRecord,
  GamesListResponse,
  ImportBulkResponse,
  NewGameRequest,
  PlayRequest,
  ReviewRequest,
  ReviewResult,
  ReviewStreamEvent,
  StreamHandle,
} from './types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function getAppVersion(): Promise<AppVersionInfo> {
  return invoke<AppVersionInfo>('get_app_version');
}

export async function listEngines(): Promise<EngineInfoDto[]> {
  return invoke<EngineInfoDto[]>('list_engines');
}

export async function enginePlay(req: PlayRequest): Promise<EngineSearchResult> {
  return invoke<EngineSearchResult>('engine_play', { req });
}

export async function engineCompare(req: CompareRequest): Promise<EngineSearchResult[]> {
  return invoke<EngineSearchResult[]>('engine_compare', { req });
}

export async function engineReview(req: ReviewRequest): Promise<ReviewResult> {
  return invoke<ReviewResult>('engine_review', { req });
}

export async function engineReviewStream(
  req: ReviewRequest,
  onProgress?: (current: number, total: number) => void,
): Promise<ReviewResult> {
  const channel = new Channel<ReviewStreamEvent>();
  channel.onmessage = (event) => {
    if (event.type === 'progress' && onProgress) {
      onProgress(event.current, event.total);
    }
  };
  return invoke<ReviewResult>('engine_review_stream', { req, onEvent: channel });
}

export async function cancelGameReview(): Promise<void> {
  try {
    await invoke<void>('cancel_game_review');
  } catch {
    // ignore if runtime unavailable
  }
}

export function startEvalBarStream(
  req: EvalBarRequest,
  onMessage: (event: EvalBarEvent) => void,
  onError?: (err: unknown) => void,
): StreamHandle {
  let closed = false;
  const channel = new Channel<EvalBarEvent>();
  channel.onmessage = (event) => {
    if (closed) return;
    onMessage(event);
  };

  invoke<void>('start_eval_bar', { req, onEvent: channel }).catch((err) => {
    if (!closed && onError) onError(err);
  });

  return {
    close() {
      if (closed) return;
      closed = true;
      invoke<void>('stop_eval_bar').catch(() => {});
    },
  };
}

export function startAnalysisStream(
  req: AnalysisStreamRequest,
  onMessage: (event: AnalysisStreamEvent) => void,
  onError?: (err: unknown) => void,
): StreamHandle {
  let closed = false;
  const channel = new Channel<AnalysisStreamEvent>();
  channel.onmessage = (event) => {
    if (closed) return;
    onMessage(event);
  };

  invoke<void>('start_analysis_stream', { req, onEvent: channel }).catch((err) => {
    if (!closed && onError) onError(err);
  });

  return {
    close() {
      if (closed) return;
      closed = true;
      invoke<void>('stop_analysis_stream').catch(() => {});
    },
  };
}

export async function listGames(query: string, summary = true): Promise<GamesListResponse> {
  return invoke<GamesListResponse>('list_games', { query, summary });
}

export async function getGame(id: number): Promise<GameRecord> {
  return invoke<GameRecord>('get_game', { id });
}

export async function createGame(req: NewGameRequest): Promise<CreateGameResponse> {
  return invoke<CreateGameResponse>('create_game', { req });
}

export async function deleteGame(id: number): Promise<DeleteGameResponse> {
  return invoke<DeleteGameResponse>('delete_game', { id });
}

export async function importBulkPgn(pgn: string): Promise<ImportBulkResponse> {
  return invoke<ImportBulkResponse>('import_bulk_pgn', { pgn });
}

export async function setNativeFullscreen(enabled: boolean): Promise<boolean> {
  const win = getCurrentWindow();
  await win.setFullscreen(enabled);
  return win.isFullscreen();
}

export async function initNativeFullscreenWatcher(
  onChange: (isFullscreen: boolean) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const win = getCurrentWindow();
  let lastFs = await win.isFullscreen().catch(() => false);
  const unlisten = await win.onResized(async () => {
    try {
      const currentFs = await win.isFullscreen();
      if (currentFs !== lastFs) {
        lastFs = currentFs;
        onChange(currentFs);
      }
    } catch {
      // ignore transient resize checks
    }
  });
  return unlisten;
}
