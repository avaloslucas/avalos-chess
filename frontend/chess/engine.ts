// @ts-nocheck
export function initChessEngine(): void {
// Avalos Chess - Complete Rules Engine (FEN, SAN, UCI, PGN Parser, Legal Moves) & Acoustic Sound Engine
(function () {
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  function sqToCoords(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = RANKS.indexOf(sq[1]);
    return { r, f, idx: r * 8 + f };
  }

  function idxToSq(idx) {
    const r = Math.floor(idx / 8);
    const f = idx % 8;
    return FILES[f] + RANKS[r];
  }

  class AvalosChess {
    constructor(fen = START_FEN) {
      this.reset(fen);
    }

    reset(fen = START_FEN) {
      this.board = new Array(64).fill(null); // { color: 'w'|'b', type: 'p'|'n'|'b'|'r'|'q'|'k' }
      this.turn = 'w';
      this.castling = { K: true, Q: true, k: true, q: true };
      this.epSquare = null; // index 0..63 or null
      this.halfMoves = 0;
      this.fullMoves = 1;
      this.history = []; // Array of move records with state snapshots
      this.initialFen = fen;
      this.loadFen(fen);
    }

    loadFen(fen) {
      this.board.fill(null);
      this.fenSyntaxError = null;
      const rawFen = (fen || START_FEN).trim();
      const parts = rawFen.split(/\s+/);
      const rows = parts[0] ? parts[0].split('/') : [];

      const failFen = (msg) => {
        this.fenSyntaxError = msg;
        this.board.fill(null);
        this.turn = 'w';
        this.castling = { K: false, Q: false, k: false, q: false };
        this.epSquare = null;
        this.halfMoves = 0;
        this.fullMoves = 1;
        this.positionCounts = new Map();
        return false;
      };

      if (parts.length < 2 || rows.length !== 8) {
        return failFen('FEN inválido: debe contener exactamente 8 filas separadas por "/".');
      }
      if (parts[1] !== 'w' && parts[1] !== 'b') {
        return failFen('FEN inválido: el turno debe ser exactamente "w" o "b" en minúscula.');
      }
      if (parts[2] && parts[2] !== '-' && !/^[KQkq]+$/.test(parts[2])) {
        return failFen('FEN inválido: derechos de enroque inválidos.');
      }
      if (parts[3] && parts[3] !== '-' && !/^[a-h][36]$/.test(parts[3])) {
        return failFen('FEN inválido: casilla al paso inválida.');
      }

      for (let r = 7; r >= 0; r--) {
        const rowStr = rows[7 - r] || '';
        let f = 0;
        for (const ch of rowStr) {
          if (ch >= '1' && ch <= '8') {
            f += parseInt(ch, 10);
          } else if ('pnbrqkPNBRQK'.includes(ch)) {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            const type = ch.toLowerCase();
            if (f < 8) this.board[r * 8 + f] = { color, type };
            f++;
          } else {
            return failFen(`FEN inválido: carácter de pieza desconocido "${ch}".`);
          }
        }
        if (f !== 8) {
          return failFen(`FEN inválido: la fila ${8 - r} no suma 8 casillas.`);
        }
      }

      this.turn = parts[1];
      const cast = parts[2] || '-';
      const hasWK = this.board[4]?.color === 'w' && this.board[4]?.type === 'k';
      const hasBK = this.board[60]?.color === 'b' && this.board[60]?.type === 'k';
      this.castling = {
        K: cast.includes('K') && hasWK && this.board[7]?.color === 'w' && this.board[7]?.type === 'r',
        Q: cast.includes('Q') && hasWK && this.board[0]?.color === 'w' && this.board[0]?.type === 'r',
        k: cast.includes('k') && hasBK && this.board[63]?.color === 'b' && this.board[63]?.type === 'r',
        q: cast.includes('q') && hasBK && this.board[56]?.color === 'b' && this.board[56]?.type === 'r'
      };
      this.epSquare = null;
      if (parts[3] && parts[3] !== '-' && /^[a-h][36]$/.test(parts[3])) {
        const candIdx = sqToCoords(parts[3]).idx;
        const candR = Math.floor(candIdx / 8);
        if (
          this.turn === 'w' && candR === 5 &&
          !this.board[candIdx] && !this.board[candIdx + 8] &&
          this.board[candIdx - 8]?.color === 'b' && this.board[candIdx - 8]?.type === 'p'
        ) {
          this.epSquare = candIdx;
        } else if (
          this.turn === 'b' && candR === 2 &&
          !this.board[candIdx] && !this.board[candIdx - 8] &&
          this.board[candIdx + 8]?.color === 'w' && this.board[candIdx + 8]?.type === 'p'
        ) {
          this.epSquare = candIdx;
        }
      }
      if (parts[4] !== undefined && !/^\d+$/.test(parts[4])) {
        return failFen('FEN inválido: contador de medias jugadas debe ser un entero >= 0.');
      }
      if (parts[5] !== undefined && (!/^\d+$/.test(parts[5]) || parseInt(parts[5], 10) < 1)) {
        return failFen('FEN inválido: número de jugada debe ser un entero >= 1.');
      }
      this.halfMoves = parts[4] !== undefined ? parseInt(parts[4], 10) : 0;
      this.fullMoves = parts[5] !== undefined ? parseInt(parts[5], 10) : 1;
      const initCounts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
      for (const p of this.board) {
        if (p && p.type !== 'k') initCounts[p.color][p.type]++;
      }
      this.initialPieceCounts = initCounts;
      this.positionCounts = new Map();
      this.positionCounts.set(this.getPositionKey(), 1);
      return true;
    }

    hasLegalEpCapture() {
      if (this.epSquare === null) return false;
      const epR = Math.floor(this.epSquare / 8);
      const epF = this.epSquare % 8;
      const us = this.turn;
      const srcR = us === 'w' ? epR - 1 : epR + 1;
      if (srcR < 0 || srcR > 7) return false;
      for (const df of [-1, 1]) {
        const srcF = epF + df;
        if (srcF < 0 || srcF > 7) continue;
        const fromIdx = srcR * 8 + srcF;
        const p = this.board[fromIdx];
        if (p && p.color === us && p.type === 'p') {
          const copy = this.board.slice();
          this.applyMoveOnBoard({ from: fromIdx, to: this.epSquare, piece: 'p', color: us, captured: 'p', isEp: true }, copy);
          if (!this.inCheck(us, copy)) return true;
        }
      }
      return false;
    }

    // FIDE Art. 9.2.2: include en passant square in repetition key ONLY if a legal en passant capture exists
    getPositionKey() {
      const fen = this.toFen();
      const parts = fen.split(' ');
      const epEffective = (this.epSquare !== null && this.hasLegalEpCapture()) ? parts[3] : '-';
      return `${parts[0]} ${parts[1]} ${parts[2]} ${epEffective}`;
    }


    toFen() {
      let rows = [];
      for (let r = 7; r >= 0; r--) {
        let empty = 0;
        let rowStr = '';
        for (let f = 0; f < 8; f++) {
          const p = this.board[r * 8 + f];
          if (!p) {
            empty++;
          } else {
            if (empty > 0) { rowStr += empty; empty = 0; }
            rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
          }
        }
        if (empty > 0) rowStr += empty;
        rows.push(rowStr);
      }
      let cast = '';
      if (this.castling.K) cast += 'K';
      if (this.castling.Q) cast += 'Q';
      if (this.castling.k) cast += 'k';
      if (this.castling.q) cast += 'q';
      if (!cast) cast = '-';
      const ep = this.epSquare !== null ? idxToSq(this.epSquare) : '-';
      return `${rows.join('/')} ${this.turn} ${cast} ${ep} ${this.halfMoves} ${this.fullMoves}`;
    }

    cloneState() {
      return {
        board: this.board.map((p) => (p ? { ...p } : null)),
        turn: this.turn,
        castling: { ...this.castling },
        epSquare: this.epSquare,
        halfMoves: this.halfMoves,
        fullMoves: this.fullMoves
      };
    }

    restoreState(st) {
      this.board = st.board.map((p) => (p ? { ...p } : null));
      this.turn = st.turn;
      this.castling = { ...st.castling };
      this.epSquare = st.epSquare;
      this.halfMoves = st.halfMoves;
      this.fullMoves = st.fullMoves;
    }

    findKing(color, boardArr = this.board) {
      for (let i = 0; i < 64; i++) {
        const p = boardArr[i];
        if (p && p.color === color && p.type === 'k') return i;
      }
      return -1;
    }

    isSquareAttacked(sqIdx, byColor, boardArr = this.board) {
      const tr = Math.floor(sqIdx / 8);
      const tf = sqIdx % 8;

      // Pawn attacks
      const pawnRow = byColor === 'w' ? tr - 1 : tr + 1;
      if (pawnRow >= 0 && pawnRow < 8) {
        for (const df of [-1, 1]) {
          const pf = tf + df;
          if (pf >= 0 && pf < 8) {
            const p = boardArr[pawnRow * 8 + pf];
            if (p && p.color === byColor && p.type === 'p') return true;
          }
        }
      }

      // Knight attacks
      const kMoves = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
      for (const [dr, df] of kMoves) {
        const nr = tr + dr, nf = tf + df;
        if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const p = boardArr[nr * 8 + nf];
          if (p && p.color === byColor && p.type === 'n') return true;
        }
      }

      // King attacks
      for (let dr = -1; dr <= 1; dr++) {
        for (let df = -1; df <= 1; df++) {
          if (!dr && !df) continue;
          const nr = tr + dr, nf = tf + df;
          if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
            const p = boardArr[nr * 8 + nf];
            if (p && p.color === byColor && p.type === 'k') return true;
          }
        }
      }

      // Rook / Queen orthogonal
      const ortho = [[-1,0],[1,0],[0,-1],[0,1]];
      for (const [dr, df] of ortho) {
        let nr = tr + dr, nf = tf + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const p = boardArr[nr * 8 + nf];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
            break;
          }
          nr += dr; nf += df;
        }
      }

      // Bishop / Queen diagonal
      const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
      for (const [dr, df] of diag) {
        let nr = tr + dr, nf = tf + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const p = boardArr[nr * 8 + nf];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
            break;
          }
          nr += dr; nf += df;
        }
      }
      return false;
    }

    inCheck(color = this.turn, boardArr = this.board) {
      const kSq = this.findKing(color, boardArr);
      if (kSq === -1) return false;
      const opp = color === 'w' ? 'b' : 'w';
      return this.isSquareAttacked(kSq, opp, boardArr);
    }

    generatePseudoMoves() {
      const moves = [];
      const us = this.turn;
      const them = us === 'w' ? 'b' : 'w';

      for (let i = 0; i < 64; i++) {
        const p = this.board[i];
        if (!p || p.color !== us) continue;
        const r = Math.floor(i / 8);
        const f = i % 8;

        if (p.type === 'p') {
          const dir = us === 'w' ? 1 : -1;
          const startRank = us === 'w' ? 1 : 6;
          const promoRank = us === 'w' ? 6 : 1;
          const nr = r + dir;

          if (nr >= 0 && nr < 8) {
            // Forward 1
            const fwd1 = nr * 8 + f;
            if (!this.board[fwd1]) {
              if (r === promoRank) {
                for (const pr of ['q', 'r', 'b', 'n']) {
                  moves.push({ from: i, to: fwd1, piece: p.type, color: us, promotion: pr });
                }
              } else {
                moves.push({ from: i, to: fwd1, piece: p.type, color: us });
                // Forward 2
                if (r === startRank) {
                  const fwd2 = (r + 2 * dir) * 8 + f;
                  if (!this.board[fwd2]) {
                    moves.push({ from: i, to: fwd2, piece: p.type, color: us, isDoublePawn: true });
                  }
                }
              }
            }
            // Captures
            for (const df of [-1, 1]) {
              const nf = f + df;
              if (nf >= 0 && nf < 8) {
                const capSq = nr * 8 + nf;
                const target = this.board[capSq];
                if (target && target.color === them) {
                  if (r === promoRank) {
                    for (const pr of ['q', 'r', 'b', 'n']) {
                      moves.push({ from: i, to: capSq, piece: p.type, color: us, captured: target.type, promotion: pr });
                    }
                  } else {
                    moves.push({ from: i, to: capSq, piece: p.type, color: us, captured: target.type });
                  }
                } else if (capSq === this.epSquare) {
                  moves.push({ from: i, to: capSq, piece: p.type, color: us, captured: 'p', isEp: true });
                }
              }
            }
          }
        } else if (p.type === 'n') {
          const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
          for (const [dr, df] of jumps) {
            const nr = r + dr, nf = f + df;
            if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
              const to = nr * 8 + nf;
              const target = this.board[to];
              if (!target) moves.push({ from: i, to, piece: p.type, color: us });
              else if (target.color === them) moves.push({ from: i, to, piece: p.type, color: us, captured: target.type });
            }
          }
        } else if (p.type === 'k') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let df = -1; df <= 1; df++) {
              if (!dr && !df) continue;
              const nr = r + dr, nf = f + df;
              if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
                const to = nr * 8 + nf;
                const target = this.board[to];
                if (!target) moves.push({ from: i, to, piece: p.type, color: us });
                else if (target.color === them) moves.push({ from: i, to, piece: p.type, color: us, captured: target.type });
              }
            }
          }
          // Castling (strictly verify king + rook presence and unattacked transit squares)
          if (!this.inCheck(us)) {
            if (us === 'w' && i === 4) {
              if (this.castling.K && this.board[7]?.color === 'w' && this.board[7]?.type === 'r' &&
                  !this.board[5] && !this.board[6] &&
                  !this.isSquareAttacked(5, 'b') && !this.isSquareAttacked(6, 'b')) {
                moves.push({ from: 4, to: 6, piece: 'k', color: 'w', isCastle: 'K' });
              }
              if (this.castling.Q && this.board[0]?.color === 'w' && this.board[0]?.type === 'r' &&
                  !this.board[3] && !this.board[2] && !this.board[1] &&
                  !this.isSquareAttacked(3, 'b') && !this.isSquareAttacked(2, 'b')) {
                moves.push({ from: 4, to: 2, piece: 'k', color: 'w', isCastle: 'Q' });
              }
            } else if (us === 'b' && i === 60) {
              if (this.castling.k && this.board[63]?.color === 'b' && this.board[63]?.type === 'r' &&
                  !this.board[61] && !this.board[62] &&
                  !this.isSquareAttacked(61, 'w') && !this.isSquareAttacked(62, 'w')) {
                moves.push({ from: 60, to: 62, piece: 'k', color: 'b', isCastle: 'k' });
              }
              if (this.castling.q && this.board[56]?.color === 'b' && this.board[56]?.type === 'r' &&
                  !this.board[59] && !this.board[58] && !this.board[57] &&
                  !this.isSquareAttacked(59, 'w') && !this.isSquareAttacked(58, 'w')) {
                moves.push({ from: 60, to: 58, piece: 'k', color: 'b', isCastle: 'q' });
              }
            }
          }
        } else {
          const dirs = p.type === 'b'
            ? [[-1,-1],[-1,1],[1,-1],[1,1]]
            : p.type === 'r'
              ? [[-1,0],[1,0],[0,-1],[0,1]]
              : [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
          for (const [dr, df] of dirs) {
            let nr = r + dr, nf = f + df;
            while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
              const to = nr * 8 + nf;
              const target = this.board[to];
              if (!target) {
                moves.push({ from: i, to, piece: p.type, color: us });
              } else {
                if (target.color === them) {
                  moves.push({ from: i, to, piece: p.type, color: us, captured: target.type });
                }
                break;
              }
              nr += dr; nf += df;
            }
          }
        }
      }
      return moves;
    }

    applyMoveOnBoard(m, boardArr) {
      const p = boardArr[m.from];
      boardArr[m.from] = null;
      if (m.isEp) {
        const capIdx = m.color === 'w' ? m.to - 8 : m.to + 8;
        boardArr[capIdx] = null;
      }
      if (m.isCastle) {
        if (m.to === 6) { boardArr[5] = boardArr[7]; boardArr[7] = null; }
        else if (m.to === 2) { boardArr[3] = boardArr[0]; boardArr[0] = null; }
        else if (m.to === 62) { boardArr[61] = boardArr[63]; boardArr[63] = null; }
        else if (m.to === 58) { boardArr[59] = boardArr[56]; boardArr[56] = null; }
      }
      boardArr[m.to] = {
        color: m.color,
        type: m.promotion ? m.promotion : p.type
      };
    }

    getLegalMoves(fromFilter = null, tacticalOnly = false) {
      const pseudo = this.generatePseudoMoves();
      const legal = [];

      for (const m of pseudo) {
        if (fromFilter !== null && m.from !== fromFilter) continue;
        if (tacticalOnly && !m.captured && !m.promotion) continue;
        const copy = this.board.slice();
        this.applyMoveOnBoard(m, copy);
        if (!this.inCheck(this.turn, copy)) {
          m.fromSq = idxToSq(m.from);
          m.toSq = idxToSq(m.to);
          m.uci = m.fromSq + m.toSq + (m.promotion || '');
          legal.push(m);
        }
      }
      return legal;
    }

    computeSan(m, allLegal) {
      if (m.isCastle === 'K' || m.isCastle === 'k') return 'O-O';
      if (m.isCastle === 'Q' || m.isCastle === 'q') return 'O-O-O';

      let san = '';
      if (m.piece !== 'p') {
        san += m.piece.toUpperCase();
        const ambiguous = allLegal.filter(
          (o) => o !== m && o.piece === m.piece && o.to === m.to && o.from !== m.from
        );
        if (ambiguous.length > 0) {
          const sameFile = ambiguous.some((o) => (o.from % 8) === (m.from % 8));
          const sameRank = ambiguous.some((o) => Math.floor(o.from / 8) === Math.floor(m.from / 8));
          if (!sameFile) san += FILES[m.from % 8];
          else if (!sameRank) san += RANKS[Math.floor(m.from / 8)];
          else san += idxToSq(m.from);
        }
      } else if (m.captured) {
        san += FILES[m.from % 8];
      }

      if (m.captured) san += 'x';
      san += idxToSq(m.to);
      if (m.promotion) san += '=' + m.promotion.toUpperCase();
      return san;
    }

    makeMove(moveInput) {
      const allLegal = this.getLegalMoves();
      let chosen = null;

      if (typeof moveInput === 'string') {
        const clean = moveInput.trim();
        // Match strict lowercase UCI first (NEVER lowercase uppercase SAN like "B1d2" into "b1d2"!)
        if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(clean)) {
          chosen = allLegal.find((m) => m.uci === clean);
        }
        if (!chosen) {
          // Match SAN (strip +, #, !, ?, e.p.; normalize 0-0 and promotions like e8Q or e8=q)
          const stripped = clean
            .replace(/\s*e\.p\.$/i, '')
            .replace(/[+#!?]+$/g, '')
            .replace(/0-0-0/g, 'O-O-O')
            .replace(/0-0/g, 'O-O')
            .replace(/^([a-h](?:x[a-h])?[18])=?([QRBN])$/i, (_, sq, pr) => `${sq}=${pr.toUpperCase()}`);
          for (const m of allLegal) {
            const sanBase = this.computeSan(m, allLegal);
            if (sanBase === stripped || sanBase.replace('x', '') === stripped) {
              chosen = m;
              break;
            }
          }
          // Fallback: parse general/over-disambiguated SAN (e.g. Nge2 when c3 is pinned, Ng1f3, R1a3)
          if (!chosen) {
            const sanMatch = stripped.match(/^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/);
            if (sanMatch) {
              const pType = sanMatch[1] ? sanMatch[1].toLowerCase() : 'p';
              const fromFile = sanMatch[2] || null;
              const fromRank = sanMatch[3] || null;
              const destIdx = sqToCoords(sanMatch[5]).idx;
              const promo = sanMatch[6] ? sanMatch[6].toLowerCase() : null;
              const cands = allLegal.filter((m) => {
                if (m.piece !== pType || m.to !== destIdx) return false;
                if ((m.promotion || null) !== promo) return false;
                if (fromFile && FILES[m.from % 8] !== fromFile) return false;
                if (fromRank && RANKS[Math.floor(m.from / 8)] !== fromRank) return false;
                return true;
              });
              if (cands.length === 1) chosen = cands[0];
            }
          }
        }
      } else if (moveInput && typeof moveInput === 'object') {
        const fromIdx = typeof moveInput.from === 'string' ? sqToCoords(moveInput.from).idx : moveInput.from;
        const toIdx = typeof moveInput.to === 'string' ? sqToCoords(moveInput.to).idx : moveInput.to;
        const promo = (moveInput.promotion || 'q').toLowerCase();
        chosen = allLegal.find(
          (m) => m.from === fromIdx && m.to === toIdx && (!m.promotion || m.promotion === promo)
        );
      }

      if (!chosen) return null;

      const snapshot = this.cloneState();
      let san = this.computeSan(chosen, allLegal);

      this.applyMoveOnBoard(chosen, this.board);

      // Update castling rights
      if (chosen.from === 4 || chosen.to === 4) { this.castling.K = false; this.castling.Q = false; }
      if (chosen.from === 7 || chosen.to === 7) this.castling.K = false;
      if (chosen.from === 0 || chosen.to === 0) this.castling.Q = false;
      if (chosen.from === 60 || chosen.to === 60) { this.castling.k = false; this.castling.q = false; }
      if (chosen.from === 63 || chosen.to === 63) this.castling.k = false;
      if (chosen.from === 56 || chosen.to === 56) this.castling.q = false;

      this.epSquare = chosen.isDoublePawn ? (chosen.from + chosen.to) / 2 : null;
      if (chosen.piece === 'p' || chosen.captured) this.halfMoves = 0;
      else this.halfMoves++;

      if (this.turn === 'b') this.fullMoves++;
      this.turn = this.turn === 'w' ? 'b' : 'w';

      const oppInCheck = this.inCheck(this.turn);
      const oppLegal = this.getLegalMoves();
      if (oppInCheck) {
        san += oppLegal.length === 0 ? '#' : '+';
      }

      const fenAfter = this.toFen();
      const posKey = this.getPositionKey();
      if (this.positionCounts) {
        this.positionCounts.set(posKey, (this.positionCounts.get(posKey) || 0) + 1);
      }

      const record = {
        ...chosen,
        san,
        fenAfter,
        posKey,
        inCheck: oppInCheck,
        isCheckmate: oppInCheck && oppLegal.length === 0,
        isStalemate: !oppInCheck && oppLegal.length === 0,
        snapshot
      };
      this.history.push(record);
      return record;
    }

    // Fast-path PV formatter: skips FEN serialization, positionCounts & unnecessary oppLegal when not in check
    formatUciPvToSanTokens(pvList, maxPlies = 8) {
      if (!Array.isArray(pvList) || !pvList.length) return [];
      const saved = this.cloneState();
      const tokens = [];
      try {
        const limit = Math.min(maxPlies, pvList.length);
        for (let i = 0; i < limit; i++) {
          const uci = pvList[i];
          if (!uci || uci.length < 4) break;
          const fromIdx = sqToCoords(uci.slice(0, 2)).idx;
          const toIdx = sqToCoords(uci.slice(2, 4)).idx;
          const promo = uci.length >= 5 ? uci[4].toLowerCase() : null;
          const allLegal = this.getLegalMoves();
          const chosen = allLegal.find(
            (m) => m.from === fromIdx && m.to === toIdx && (!m.promotion || m.promotion === (promo || 'q'))
          );
          if (!chosen) break;
          const turnBefore = this.turn;
          const mNum = this.fullMoves || 1;
          let san = this.computeSan(chosen, allLegal);
          this.applyMoveOnBoard(chosen, this.board);
          if (chosen.from === 4 || chosen.to === 4) { this.castling.K = false; this.castling.Q = false; }
          if (chosen.from === 7 || chosen.to === 7) this.castling.K = false;
          if (chosen.from === 0 || chosen.to === 0) this.castling.Q = false;
          if (chosen.from === 60 || chosen.to === 60) { this.castling.k = false; this.castling.q = false; }
          if (chosen.from === 63 || chosen.to === 63) this.castling.k = false;
          if (chosen.from === 56 || chosen.to === 56) this.castling.q = false;
          this.epSquare = chosen.isDoublePawn ? (chosen.from + chosen.to) / 2 : null;
          if (this.turn === 'b') this.fullMoves++;
          this.turn = this.turn === 'w' ? 'b' : 'w';
          if (this.inCheck(this.turn)) {
            const hasReply = this.getLegalMoves().length > 0;
            san += hasReply ? '+' : '#';
          }
          const prefix = turnBefore === 'w' ? `${mNum}.` : (i === 0 ? `${mNum}...` : '');
          tokens.push({ uci, text: `${prefix}${san}` });
        }
      } finally {
        this.restoreState(saved);
      }
      return tokens;
    }

    undoMove() {
      if (!this.history.length) return null;
      const last = this.history.pop();
      if (last.posKey && this.positionCounts) {
        const cnt = (this.positionCounts.get(last.posKey) || 1) - 1;
        if (cnt <= 0) this.positionCounts.delete(last.posKey);
        else this.positionCounts.set(last.posKey, cnt);
      }
      this.restoreState(last.snapshot);
      return last;
    }

    getGameStatus() {
      const legal = this.getLegalMoves();
      const chk = this.inCheck(this.turn);
      if (legal.length === 0) {
        if (chk) {
          return {
            over: true,
            reason: 'checkmate',
            winner: this.turn === 'w' ? 'b' : 'w',
            result: this.turn === 'w' ? '0-1' : '1-0',
            title: '¡Jaque Mate!'
          };
        }
        return {
          over: true,
          reason: 'stalemate',
          winner: null,
          result: '1/2-1/2',
          title: 'Tablas por Rey Ahogado'
        };
      }
      if ((this.positionCounts?.get(this.getPositionKey()) || 0) >= 3) {
        return {
          over: true,
          reason: 'repetition',
          winner: null,
          result: '1/2-1/2',
          title: 'Tablas por Triple Repetición'
        };
      }
      if (this.halfMoves >= 100) {
        return {
          over: true,
          reason: 'fifty_move',
          winner: null,
          result: '1/2-1/2',
          title: 'Tablas por Regla de 50 Movimientos'
        };
      }
      // Insufficient material check (K vs K, KN vs K, KB vs K, or only bishops on the same square color e.g. K+B vs K+B or K+B+B vs K)
      const nonKings = [];
      for (let idx = 0; idx < 64; idx++) {
        const p = this.board[idx];
        if (p && p.type !== 'k') nonKings.push({ ...p, idx });
      }
      if (
        nonKings.length === 0 ||
        (nonKings.length === 1 && (nonKings[0].type === 'n' || nonKings[0].type === 'b'))
      ) {
        return {
          over: true,
          reason: 'insufficient',
          winner: null,
          result: '1/2-1/2',
          title: 'Tablas por Material Insuficiente'
        };
      }
      if (nonKings.length >= 2 && nonKings.every((p) => p.type === 'b')) {
        const sqColors = new Set(nonKings.map((p) => (Math.floor(p.idx / 8) + (p.idx % 8)) % 2));
        if (sqColors.size === 1) {
          return {
            over: true,
            reason: 'insufficient',
            winner: null,
            result: '1/2-1/2',
            title: 'Tablas por Material Insuficiente'
          };
        }
      }
      return { over: false, inCheck: chk };
    }

    // FIDE Art. 6.9: checks whether `color` can checkmate the opponent by ANY legal sequence of moves
    hasMatingMaterial(color) {
      const opp = color === 'w' ? 'b' : 'w';
      let pawns = 0, rooks = 0, queens = 0, knights = 0;
      const bishopColors = new Set();
      let oppPawns = 0, oppRooks = 0, oppQueens = 0, oppKnights = 0;
      const oppBishopColors = new Set();
      for (let idx = 0; idx < 64; idx++) {
        const p = this.board[idx];
        if (!p || p.type === 'k') continue;
        const sqCol = (Math.floor(idx / 8) + (idx % 8)) % 2;
        if (p.color === color) {
          if (p.type === 'p') pawns++;
          else if (p.type === 'r') rooks++;
          else if (p.type === 'q') queens++;
          else if (p.type === 'n') knights++;
          else if (p.type === 'b') bishopColors.add(sqCol);
        } else if (p.color === opp) {
          if (p.type === 'p') oppPawns++;
          else if (p.type === 'r') oppRooks++;
          else if (p.type === 'q') oppQueens++;
          else if (p.type === 'n') oppKnights++;
          else if (p.type === 'b') oppBishopColors.add(sqCol);
        }
      }
      if (pawns > 0 || rooks > 0 || queens > 0) return true;
      if (knights >= 2) return true;
      if (knights >= 1 && bishopColors.size >= 1) return true;
      if (bishopColors.size >= 2) return true;
      // Single knight can checkmate against any opponent non-king piece (except lone king)
      if (knights === 1 && (oppPawns + oppRooks + oppQueens + oppKnights + oppBishopColors.size) > 0) return true;
      // Single bishop can checkmate if opponent has a pawn, knight, rook, or opposite-color bishop
      if (bishopColors.size === 1) {
        const myBCol = Array.from(bishopColors)[0];
        if (oppPawns > 0 || oppKnights > 0 || oppRooks > 0 || oppBishopColors.has(1 - myBCol)) return true;
      }
      return false;
    }

    // Validates custom/edited positions before sending to UCI engines
    validateCustomPosition() {
      if (this.fenSyntaxError) {
        return { ok: false, error: this.fenSyntaxError };
      }
      let wKings = 0, bKings = 0, wkIdx = -1, bkIdx = -1;
      for (let i = 0; i < 64; i++) {
        const p = this.board[i];
        if (!p) continue;
        const r = Math.floor(i / 8);
        if (p.type === 'p' && (r === 0 || r === 7)) {
          return { ok: false, error: 'Posición inválida: no puede haber peones en la fila 1 ni en la fila 8.' };
        }
        if (p.type === 'k') {
          if (p.color === 'w') { wKings++; wkIdx = i; }
          else { bKings++; bkIdx = i; }
        }
      }
      if (wKings !== 1 || bKings !== 1) {
        return { ok: false, error: 'Posición inválida: debe haber exactamente un Rey Blanco y un Rey Negro.' };
      }
      const dr = Math.abs(Math.floor(wkIdx / 8) - Math.floor(bkIdx / 8));
      const df = Math.abs((wkIdx % 8) - (bkIdx % 8));
      if (dr <= 1 && df <= 1) {
        return { ok: false, error: 'Posición inválida: los dos reyes no pueden estar en casillas adyacentes.' };
      }
      const notToMove = this.turn === 'w' ? 'b' : 'w';
      if (this.inCheck(notToMove)) {
        return {
          ok: false,
          error: `Posición inválida: el Rey ${notToMove === 'w' ? 'Blanco' : 'Negro'} ya está en jaque cuando no le toca mover.`
        };
      }
      return { ok: true };
    }

    getMaterialAndCaptures() {
      const startCounts = this.initialPieceCounts || { w: { p: 8, n: 2, b: 2, r: 2, q: 1 }, b: { p: 8, n: 2, b: 2, r: 2, q: 1 } };
      const current = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
      let scoreW = 0, scoreB = 0;

      for (const p of this.board) {
        if (!p || p.type === 'k') continue;
        current[p.color][p.type] = (current[p.color][p.type] || 0) + 1;
        if (p.color === 'w') scoreW += PIECE_VALUES[p.type];
        else scoreB += PIECE_VALUES[p.type];
      }

      const capturedByWhite = []; // Black pieces missing relative to initial position
      const capturedByBlack = []; // White pieces missing relative to initial position
      for (const t of ['q', 'r', 'b', 'n', 'p']) {
        const missB = Math.max(0, (startCounts.b[t] || 0) - (current.b[t] || 0));
        for (let i = 0; i < missB; i++) capturedByWhite.push(t);
        const missW = Math.max(0, (startCounts.w[t] || 0) - (current.w[t] || 0));
        for (let i = 0; i < missW; i++) capturedByBlack.push(t);
      }

      return {
        scoreW,
        scoreB,
        diffW: scoreW - scoreB,
        capturedByWhite,
        capturedByBlack
      };
    }

    toPgn(headers = {}) {
      const hdrs = {
        Event: headers.Event || 'Avalos Chess Match',
        Site: headers.Site || 'Avalos Chess',
        Date: headers.Date || new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
        White: headers.White || 'Blancas',
        Black: headers.Black || 'Negras',
        Result: headers.Result || '*'
      };
      if (this.initialFen && this.initialFen !== START_FEN) {
        hdrs.SetUp = '1';
        hdrs.FEN = this.initialFen;
      }
      let out = '';
      for (const [k, v] of Object.entries(hdrs)) {
        out += `[${k} "${v}"]\n`;
      }
      out += '\n';
      let movesStr = '';
      const startBlackOffset = this.initialFen && this.initialFen.split(/\s+/)[1] === 'b' ? 1 : 0;
      const baseMoveNum = this.initialFen ? (parseInt(this.initialFen.split(/\s+/)[5] || '1', 10) || 1) : 1;
      for (let i = 0; i < this.history.length; i++) {
        const shifted = i + startBlackOffset;
        const moveNum = baseMoveNum + Math.floor(shifted / 2);
        if (i === 0 && startBlackOffset === 1) {
          movesStr += `${moveNum}... `;
        } else if (shifted % 2 === 0) {
          movesStr += `${moveNum}. `;
        }
        movesStr += `${this.history[i].san} `;
      }
      movesStr += hdrs.Result;
      return out + movesStr.trim();
    }

    loadPgn(pgnText) {
      if (!pgnText || !pgnText.trim()) {
        this.reset();
        return false;
      }
      const normalized = pgnText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const headers = {};
      const moveLines = [];
      for (const line of normalized.split('\n')) {
        const hdrMatch = line.match(/^\s*\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/);
        if (hdrMatch) {
          headers[hdrMatch[1]] = hdrMatch[2].replace(/\\"/g, '"');
        } else {
          moveLines.push(line);
        }
      }
      const hasCustomFen = !!(headers.FEN && headers.FEN.includes('/'));
      this.reset(hasCustomFen ? headers.FEN : START_FEN);

      let body = moveLines.join('\n')
        .replace(/\{[\s\S]*?\}/g, ' ')
        .replace(/;[^\n]*/g, ' ');
      while (/\([^()]*\)/.test(body)) {
        body = body.replace(/\([^()]*\)/g, ' ');
      }
      body = body
        .replace(/\$\d+/g, ' ')
        .replace(/\be\.p\./gi, ' ')
        .replace(/\d+\.(\.\.)?/g, ' ')
        .replace(/\.{2,}/g, ' ')
        .replace(/(^|\s)(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/g, ' ');

      const tokens = body.trim().split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        if (!this.makeMove(tok)) break;
      }
      return Boolean(this.history.length > 0 || hasCustomFen);
    }
  }

  // Acoustic Chess Sound Synthesizer (Web Audio API - zero latency, works 100% offline)
  class AvalosAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this._gestureSeen = false;
      this._listenersInstalled = false;
      this._unlockHandler = () => this.unlock();
      this._installUnlockListeners();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && this.ctx && this.ctx.state !== 'running') {
            this._installUnlockListeners();
            try {
              const p = this.ctx.resume();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (e) {}
          }
        });
      }
    }

    _installUnlockListeners() {
      if (this._listenersInstalled || typeof document === 'undefined') return;
      this._listenersInstalled = true;
      const events = ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'keydown'];
      for (const evt of events) {
        document.addEventListener(evt, this._unlockHandler, { capture: true, passive: true });
      }
    }

    _removeUnlockListeners() {
      if (!this._listenersInstalled || typeof document === 'undefined') return;
      this._listenersInstalled = false;
      const events = ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'keydown'];
      for (const evt of events) {
        document.removeEventListener(evt, this._unlockHandler, { capture: true });
      }
    }

    unlock() {
      this._gestureSeen = true;
      this.ensureCtx(true);
      if (!this.ctx) return;
      try {
        if (this.ctx.state !== 'running') {
          const p = this.ctx.resume();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (this.ctx && this.ctx.state === 'running') {
                this._removeUnlockListeners();
              }
            }).catch(() => {});
          }
        }
        // Play a 1-sample silent buffer to unlock iOS/mobile Web Audio on first touch gesture
        const buf = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
        if (this.ctx.state === 'running') {
          this._removeUnlockListeners();
        }
      } catch (e) {}
    }

    ensureCtx(allowCreate = false) {
      if (!this.ctx) {
        const hasGesture = allowCreate || this._gestureSeen || (typeof navigator !== 'undefined' && navigator.userActivation?.isActive);
        if (!hasGesture) return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.ctx.onstatechange = () => {
            if (this.ctx && this.ctx.state !== 'running') {
              this._installUnlockListeners();
            }
          };
        }
      }
      if (this.ctx && this.ctx.state !== 'running') {
        try {
          const p = this.ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (e) {}
      }
    }

    playWoodTap(freq = 145, duration = 0.07, gainVal = 0.32) {
      if (!this.enabled) return;
      this.ensureCtx();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + duration);

      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playRetroBeep(notes) {
      if (!this.enabled) return;
      this.ensureCtx();
      if (!this.ctx) return;
      let offset = 0;
      for (const [freq, dur] of notes) {
        setTimeout(() => {
          if (!this.ctx) return;
          const t = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.085, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + dur);
          osc.connect(g);
          g.connect(this.ctx.destination);
          osc.start(t);
          osc.stop(t + dur);
        }, offset);
        offset += Math.round(dur * 1000) + 12;
      }
    }

    play(type) {
      if (!this.enabled) return;
      this.ensureCtx();
      if (!this.ctx) return;

      // Retro MS-DOS PC Speaker sound profile when Fritz 1 Classic theme is active
      const activeTheme = typeof document !== 'undefined' ? document.documentElement?.getAttribute('data-theme') : '';
      if (activeTheme === 'classic') {
        if (type === 'move') this.playRetroBeep([[660, 0.032]]);
        else if (type === 'capture') this.playRetroBeep([[880, 0.028], [440, 0.042]]);
        else if (type === 'castle') this.playRetroBeep([[523.25, 0.032], [659.25, 0.038]]);
        else if (type === 'check') this.playRetroBeep([[987.77, 0.04], [1318.5, 0.06]]);
        else if (type === 'promote') this.playRetroBeep([[523.25, 0.04], [659.25, 0.04], [1046.5, 0.07]]);
        else if (type === 'draw') this.playRetroBeep([[523.25, 0.06], [523.25, 0.09]]);
        else if (type === 'checkmate' || type === 'gameover') this.playRetroBeep([[523.25, 0.055], [659.25, 0.055], [783.99, 0.055], [1046.5, 0.14]]);
        return;
      }

      // Cheerful soft xylophone chimes on celebration events when Infantil (kids) theme is active
      if (activeTheme === 'kids' && (type === 'promote' || type === 'checkmate')) {
        const notes = type === 'promote'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((f, idx) => {
          setTimeout(() => {
            if (!this.ctx) return;
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.22, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.2);
          }, idx * 72);
        });
        return;
      }

      const now = this.ctx.currentTime;

      if (type === 'move') {
        this.playWoodTap(150, 0.065, 0.35);
      } else if (type === 'capture') {
        this.playWoodTap(220, 0.055, 0.45);
        setTimeout(() => this.playWoodTap(115, 0.075, 0.4), 18);
      } else if (type === 'castle') {
        this.playWoodTap(155, 0.06, 0.32);
        setTimeout(() => this.playWoodTap(135, 0.065, 0.32), 85);
      } else if (type === 'check') {
        this.playWoodTap(180, 0.05, 0.3);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now); // D5
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.18); // A5
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.24);
      } else if (type === 'promote') {
        [523.25, 659.25, 783.99].forEach((f, idx) => {
          setTimeout(() => {
            if (!this.ctx) return;
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.2, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.16);
          }, idx * 65);
        });
      } else if (type === 'draw') {
        [392, 392].forEach((f, idx) => {
          setTimeout(() => {
            if (!this.ctx) return;
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.16, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.18);
          }, idx * 140);
        });
      } else if (type === 'checkmate' || type === 'gameover') {
        [440, 554.37, 659.25, 880].forEach((f, idx) => {
          setTimeout(() => {
            if (!this.ctx) return;
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.24, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.38);
          }, idx * 90);
        });
      }
    }
  }

  // ============================================================================
  // LIGHTWEIGHT STATIC EVALUATOR & EMERGENCY FALLBACK (when WASM/Server unavailable)
  // ============================================================================
  const FALLBACK_VALS = { p: 100, n: 320, b: 335, r: 500, q: 930, k: 0 };
  const FALLBACK_CENTER = [0, 1, 2, 3, 3, 2, 1, 0];
  const FALLBACK_PASSED = [0, 12, 20, 36, 62, 100, 155, 0];

  function evaluateBoardStatic(game) {
    const b = game.board;
    let score = 0;
    let wBishops = 0;
    let bBishops = 0;
    const wMaxR = new Int8Array(8).fill(-1);
    const bMinR = new Int8Array(8).fill(8);

    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const r = i >> 3;
      const f = i & 7;
      if (p.type === "p") {
        if (p.color === "w") { if (r > wMaxR[f]) wMaxR[f] = r; }
        else { if (r < bMinR[f]) bMinR[f] = r; }
      } else if (p.type === "b") {
        if (p.color === "w") wBishops++; else bBishops++;
      }
    }

    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const r = i >> 3;
      const f = i & 7;
      const isW = p.color === "w";
      const adv = isW ? r : 7 - r;
      let val = FALLBACK_VALS[p.type] || 0;
      if (p.type === "p") {
        val += adv * 8 + FALLBACK_CENTER[f] * 3;
        let passed = true;
        for (let df = -1; df <= 1; df++) {
          const nf = f + df;
          if (nf < 0 || nf > 7) continue;
          if (isW ? (bMinR[nf] > r && bMinR[nf] < 8) : (wMaxR[nf] < r && wMaxR[nf] >= 0)) {
            passed = false;
            break;
          }
        }
        if (passed) val += FALLBACK_PASSED[adv];
      } else if (p.type === "n" || p.type === "b") {
        val += (FALLBACK_CENTER[r] + FALLBACK_CENTER[f]) * 6;
      } else if (p.type === "r") {
        val += adv === 6 ? 24 : FALLBACK_CENTER[f] * 3;
      } else if (p.type === "q") {
        val += (FALLBACK_CENTER[r] + FALLBACK_CENTER[f]) * 2;
      }
      score += isW ? val : -val;
    }

    if (wBishops >= 2) score += 35;
    if (bBishops >= 2) score -= 35;
    return Math.round(score);
  }

  function fallbackSearchRoot({ fen = START_FEN, moves = [], engineId = "stockfish", multiPv = 1, timeLimitMs = 150 } = {}) {
    const t0 = Date.now();
    const g = new AvalosChess((!fen || fen === "startpos") ? START_FEN : fen.trim());
    for (let i = 0; i < (moves ? moves.length : 0); i++) g.makeMove(moves[i]);
    const sideToMove = g.turn;
    const sign = sideToMove === "w" ? 1 : -1;
    const legal = g.getLegalMoves();
    if (!legal.length) {
      const inChk = g.inCheck(sideToMove);
      const whiteCp = inChk ? -10000 * sign : 0;
      return {
        engineId,
        bestMove: null,
        completedDepth: 1,
        nodes: 1,
        nps: 1000,
        time: 1,
        sideToMove,
        lines: [{ depth: 1, seldepth: 1, multipv: 1, nodes: 1, nps: 1000, time: 1, whiteCp, whiteMate: inChk ? -1 * sign : null, pv: [], firstMove: null }]
      };
    }

    let nodes = 0;
    const deadline = t0 + Math.max(40, Math.min(350, timeLimitMs || 150));
    const scored = [];

    for (const mv of legal) {
      const rec = g.makeMove(mv);
      if (!rec) continue;
      nodes++;
      let whiteCp;
      let whiteMate = null;
      const replies = g.getLegalMoves();
      if (!replies.length) {
        if (g.inCheck(g.turn)) {
          whiteMate = sign;
          whiteCp = 9990 * sign;
        } else {
          whiteCp = 0;
        }
      } else if (Date.now() < deadline && legal.length <= 45) {
        // 1-ply opponent reply lookahead to avoid hanging pieces
        let worstForMover = Infinity;
        for (const rep of replies) {
          const r2 = g.makeMove(rep);
          if (!r2) continue;
          nodes++;
          const sc = evaluateBoardStatic(g) * sign;
          g.undoMove();
          if (sc < worstForMover) worstForMover = sc;
        }
        whiteCp = worstForMover * sign;
      } else {
        whiteCp = evaluateBoardStatic(g);
      }
      g.undoMove();
      scored.push({ uci: rec.uci, whiteCp, whiteMate, moverSc: whiteCp * sign });
    }

    scored.sort((a, b) => b.moverSc - a.moverSc);
    const elapsed = Math.max(1, Date.now() - t0);
    const nps = Math.round((nodes * 1000) / elapsed);
    const lines = scored.slice(0, Math.max(1, Math.min(5, multiPv))).map((s, idx) => ({
      depth: 2,
      seldepth: 2,
      multipv: idx + 1,
      nodes,
      nps,
      time: elapsed,
      whiteCp: s.whiteCp,
      whiteMate: s.whiteMate,
      pv: [s.uci],
      firstMove: s.uci
    }));
    return {
      engineId,
      bestMove: lines[0]?.firstMove || null,
      completedDepth: 2,
      nodes,
      nps,
      time: elapsed,
      sideToMove,
      lines
    };
  }

  window.AvalosChess = AvalosChess;
  window.AvalosAudio = new AvalosAudio();
  window.AvalosCoords = { sqToCoords, idxToSq, FILES, RANKS, START_FEN };
  window.AvalosLocalEngine = {
    evaluateBoardStatic,
    searchRoot: fallbackSearchRoot
  };
})();

}
