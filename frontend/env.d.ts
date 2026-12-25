declare const __AVALOS_VERSION__: string;

interface Window {
  AVALOS_STANDALONE_HTML?: boolean;
  AVALOS_VERSION?: string;
  __AVALOS_NATIVE_FULLSCREEN__?: boolean;
  __avalosOnNativeFullscreenChange?: (isFs: boolean) => void;
  AvalosPieces?: any;
  AvalosChess?: any;
  AvalosAudio?: any;
  AvalosCoords?: {
    sqToCoords: (sq: string) => { r: number; f: number; idx: number };
    idxToSq: (idx: number) => string;
    FILES: string[];
    RANKS: string[];
    START_FEN: string;
  };
  AvalosLocalEngine?: {
    evaluateBoardStatic: (...args: any[]) => number;
    searchRoot: (opts: any) => any;
  };
  AvalosEvalBarController?: any;
  webkitAudioContext?: typeof AudioContext;
}

interface Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
}

interface HTMLElement {
  webkitRequestFullscreen?: () => Promise<void>;
}
