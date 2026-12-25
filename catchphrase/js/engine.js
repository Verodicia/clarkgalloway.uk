// Browser-side authoritative Catchphrase game engine (ported from server.js).
// Runs inside the TV screen tab and syncs to phones via Supabase Realtime Broadcast.
import { BUILTIN_PUZZLES, formatWordPattern } from '../shared/puzzles.js';
import { evaluateGuess } from '../shared/fuzzyMatch.js';

const CUSTOM_STORAGE_KEY = 'catchphrase_custom_puzzles_v1';

function randomHex(byteLen = 4) {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function loadCustomPuzzles() {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomPuzzles(list) {
  try {
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

const PLAYER_COLORS = [
  '#ff4d6d', '#38bdf8', '#facc15', '#4ade80',
  '#c084fc', '#fb923c', '#2dd4bf', '#f472b6',
];
const PLAYER_AVATARS = ['😎', '🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🤖', '🐯', '🐧', '🦖', '⭐'];

const PRESET_TEAMS = [
  { teamKey: 'team-red', name: 'Team Red', color: '#ff4d6d', avatar: '🔥' },
  { teamKey: 'team-blue', name: 'Team Blue', color: '#38bdf8', avatar: '⚡' },
  { teamKey: 'team-gold', name: 'Team Gold', color: '#facc15', avatar: '⭐' },
  { teamKey: 'team-green', name: 'Team Green', color: '#4ade80', avatar: '🍀' },
];

const ROUND_CONFIGS = {
  quick: [
    { round: 1, maxWindows: 9, starterPts: 100, bonusPts: 200 },
    { round: 2, maxWindows: 9, starterPts: 300, bonusPts: 500 },
  ],
  standard: [
    { round: 1, maxWindows: 9, starterPts: 100, bonusPts: 200 },
    { round: 2, maxWindows: 9, starterPts: 200, bonusPts: 500 },
    { round: 3, maxWindows: 9, starterPts: 500, bonusPts: 1000 },
  ],
};

// All 12 winning 5-in-a-row lines for the 5x5 (A-Y, 0..24) Super Catchphrase grid
const SUPER_LINES = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
  [0, 5, 10, 15, 20],
  [1, 6, 11, 16, 21],
  [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23],
  [4, 9, 14, 19, 24],
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];

const SUPER_LETTERS = Array.from({ length: 25 }, (_, i) => String.fromCharCode(65 + i));

const STARTER_MAX_MS = 20000;
const STARTER_FULL_PTS_MS = 5000;
const STARTER_ANIM_MS = 12000;
const BUZZ_ANSWER_MS = 15000;
const TOSSUP_BUZZ_ANSWER_MS = 12000;
const BONUS_GUESS_MS = 15000;
const BONUS_RANDOMIZER_MS = 8000;
const TOSSUP_TILE_INTERVAL_MS = 3500;
const TOSSUP_FINAL_WAIT_MS = 8000;
const ROUND_INTRO_MS = 3200;
const REVEAL_AUTO_MS = 4500;
const SUPER_INTRO_MS = 3500;
const SUPER_DURATION_MS = 60000;

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}


function sanitizeCustomPuzzle(body) {
  const answer = String(body?.answer || '').trim().toUpperCase();
  if (!answer || answer.length < 2) {
    throw new Error('Answer must be at least 2 characters.');
  }
  const accepted = Array.isArray(body?.accepted)
    ? body.accepted.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)
    : String(body?.accepted || '')
        .split(',')
        .map((x) => x.trim().toUpperCase())
        .filter(Boolean);
  const rawItems = Array.isArray(body?.customScene?.items) ? body.customScene.items.slice(0, 5) : [];
  const items = rawItems.map((it) => ({
    kind: ['emoji', 'text', 'chippy'].includes(it?.kind) ? it.kind : 'emoji',
    content: String(it?.content || '⭐').slice(0, 28),
    x: Math.max(40, Math.min(920, Number(it?.x) || 480)),
    y: Math.max(40, Math.min(500, Number(it?.y) || 270)),
    size: Math.max(32, Math.min(240, Number(it?.size) || 96)),
    color: /^#[0-9a-fA-F]{3,8}$/.test(String(it?.color || '')) ? String(it.color) : '#ffd94d',
    motion: ['none', 'bounce', 'float', 'spin', 'slide', 'pulse'].includes(it?.motion) ? it.motion : 'float',
  }));
  const themes = ['studio', 'sky', 'night', 'sunset', 'grass', 'space', 'ocean', 'warm', 'mint', 'room', 'christmas', 'hearth'];
  const theme = themes.includes(body?.customScene?.theme) ? body.customScene.theme : 'studio';
  const id = String(body?.id || `custom-${randomHex(4)}`).replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    id,
    answer,
    accepted,
    category: String(body?.category || 'Family Custom').trim().slice(0, 32),
    difficulty: ['easy', 'medium', 'tricky'].includes(body?.difficulty) ? body.difficulty : 'easy',
    tier: 'starter',
    hint: String(body?.hint || 'A custom family inside-joke puzzle!').trim().slice(0, 120),
    explain: String(body?.explain || answer).trim().slice(0, 180),
    sceneKey: 'custom',
    isCustom: true,
    customScene: { theme, items },
  };
}


export function createCatchphraseEngine(options = {}) {
  const fastTimers = Boolean(options.fastTimers);
  const onSendDirect = typeof options.onSendDirect === 'function' ? options.onSendDirect : () => {};
  const onBroadcastState = typeof options.onBroadcastState === 'function' ? options.onBroadcastState : () => {};
  const onBroadcastEvent = typeof options.onBroadcastEvent === 'function' ? options.onBroadcastEvent : () => {};

  const clientMap = new Map(); // clientId -> virtual ws session
  function getOrCreateClient(clientId, defaultRole = 'player') {
    let c = clientMap.get(clientId);
    if (!c) {
      c = {
        id: clientId,
        role: defaultRole,
        playerId: null,
        memberId: null,
        readyState: 1,
        lastSeen: Date.now(),
      };
      clientMap.set(clientId, c);
      clients.add(c);
    } else {
      c.readyState = 1;
      c.lastSeen = Date.now();
    }
    return c;
  }

  function disconnectClient(clientId) {
    const c = clientMap.get(clientId);
    if (!c) return;
    c.readyState = 0;
    clients.delete(c);
    clientMap.delete(clientId);
    if (c.role === 'player' && c.playerId) {
      const p = players.get(c.playerId);
      if (p) {
        if (Array.isArray(p.members) && c.memberId) {
          const m = p.members.find((mm) => mm.id === c.memberId);
          if (m) m.connected = false;
          p.connected = p.isLocal || p.members.some((mm) => mm.connected);
        } else {
          p.connected = Boolean(p.isLocal);
        }
        broadcastState();
      }
    } else if (c.role === 'host') {
      broadcastState();
    }
  }

  let customPuzzles = loadCustomPuzzles();
  const usedPuzzleIds = new Set();

  // Persistent game state
  const players = new Map(); // podiumId -> podiumObj (team or solo)
  const tokensToMember = new Map(); // playerToken -> { podiumId, memberId }
  const clients = new Set(); // active ws connections

  let nextTimer = null;
  let randomizerInterval = null;
  let tossupInterval = null;
  let superInterval = null;
  let starterTimeout = null;
  let photoFinishWindow = null;

  const game = {
    phase: 'LOBBY',
    settings: {
      gameLength: 'standard', // 'quick' | 'standard'
      answerMode: 'hybrid',   // 'hybrid' | 'voice'
      kidsHints: false,
      pack: 'all',            // 'all' | 'easy' | 'custom-mix'
      coopSuper: false,
    },
    roundIndex: 0,
    starterIndex: 0,
    roundPoints: { starter: 100, bonus: 200 },
    totalStartersInRound: 3,

    // Active puzzle references (private server objects — stripped before broadcasting!)
    activeStarter: null,
    activeBonus: null,
    bonusSolvedThisRound: false,

    // Timing & clue progression
    clueStartedAt: 0,
    accumulatedElapsedMs: 0,
    frozenElapsedMs: 0,
    starterTimerRunning: false,
    clueDurationMs: STARTER_ANIM_MS,
    timerEndsAt: 0,
    timerDurationMs: 0,

    // Buzzing & judging
    buzzedPlayerId: null,
    buzzedMember: null, // { id, name, avatar }
    buzzedAt: 0,
    secondBuzz: null, // { playerId, deltaMs }
    lockedOutIds: new Set(),
    lastGuessText: '',
    lastGuessResult: null, // 'correct' | 'close' | 'wrong'
    closeAttemptsUsed: new Set(),
    banner: null, // { id, kind, title, subtitle, expiresAt }
    chippyMood: 'happy',
    chippyLine: 'Welcome to Catchphrase! Scan the QR code to join!',

    // Bonus 3x3 board state
    bonusRevealedTiles: [],
    bonusTileOpenTimes: {},
    bonusControllerId: null,
    bonusRequestedTile: null,
    bonusSpotlightIdx: -1,
    bonusPassCount: 0,
    manualHintLevel: 0, // 0: none, 1: wordPattern, 2: pattern + hint
    superPaused: false,

    // Reveal data (only set during *_REVEAL and GAME_OVER)
    reveal: null, // { winnerId, winnerName, pointsAwarded, answer, explain, kind }

    // Super Catchphrase 5x5 Finale
    superFinalistId: null,
    superEligibleIds: [],
    superTimeRemainingMs: SUPER_DURATION_MS,
    superLastTickAt: 0,
    superCells: [], // 25 items: { index, letter, status: 'closed'|'solved'|'passed', puzzle }
    activeSuperCellIndex: null,
    superWinningLine: null,
    superCenterBonus: false,
    superWon: false,
    superJackpot: 0,
    superlatives: [],
  };

  function clearPhaseTimers() {
    if (nextTimer) { clearTimeout(nextTimer); nextTimer = null; }
    if (randomizerInterval) { clearInterval(randomizerInterval); randomizerInterval = null; }
    if (tossupInterval) { clearInterval(tossupInterval); tossupInterval = null; }
    if (superInterval) { clearInterval(superInterval); superInterval = null; }
    if (starterTimeout) { clearTimeout(starterTimeout); starterTimeout = null; }
    if (photoFinishWindow) { clearTimeout(photoFinishWindow); photoFinishWindow = null; }
  }

  function setBanner(kind, title, subtitle = '', durationMs = 2600) {
    game.banner = {
      id: randomHex(3),
      kind,
      title,
      subtitle,
      expiresAt: Date.now() + durationMs,
    };
  }

  function getRounds() {
    return ROUND_CONFIGS[game.settings.gameLength] || ROUND_CONFIGS.standard;
  }

  function allPuzzles() {
    return [...BUILTIN_PUZZLES, ...customPuzzles];
  }

  function filterPack(pool) {
    if (game.settings.pack === 'easy') {
      const easy = pool.filter((p) => p.difficulty === 'easy');
      return easy.length >= 6 ? easy : pool;
    }
    if (game.settings.pack === 'christmas') {
      const xmas = pool.filter((p) => p.holiday === 'christmas');
      return xmas.length >= 3 ? xmas : pool;
    }
    return pool;
  }

  function pickPuzzle(preferredTier, excludeIds = new Set()) {
    const full = allPuzzles();
    let pool = [];
    if (preferredTier === 'bonus') {
      pool = full.filter((p) => p.tier === 'bonus');
    } else if (preferredTier === 'super') {
      pool = full.filter((p) => p.tier === 'super' || p.tier === 'starter');
    } else {
      // starters: mix in custom puzzles first if custom-mix is selected
      const customs = customPuzzles.filter((p) => !excludeIds.has(p.id) && !usedPuzzleIds.has(p.id));
      if (game.settings.pack === 'custom-mix' && customs.length > 0) {
        const picked = customs[Math.floor(Math.random() * customs.length)];
        usedPuzzleIds.add(picked.id);
        return picked;
      }
      pool = full.filter((p) => p.tier === 'starter' || p.tier === 'super');
    }

    pool = filterPack(pool);

    let candidates = pool.filter((p) => !usedPuzzleIds.has(p.id) && !excludeIds.has(p.id));
    if (candidates.length === 0) {
      // Allow reuse from pool once exhausted, still respecting excludeIds
      candidates = pool.filter((p) => !excludeIds.has(p.id));
      if (candidates.length === 0) candidates = pool;
      // Clear only this tier's used IDs so fresh cycle feels clean
      pool.forEach((p) => usedPuzzleIds.delete(p.id));
    }

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    if (picked) usedPuzzleIds.add(picked.id);
    return picked;
  }

  function publicPuzzleInfo(puzzle, opts = {}) {
    if (!puzzle) return null;
    const elapsedMs = opts.elapsedMs ?? 0;
    const isSuper = Boolean(opts.isSuper);
    const hostMode = isHostControlled();
    const showPattern = hostMode
      ? (game.settings.kidsHints || isSuper || game.manualHintLevel >= 1)
      : (game.settings.kidsHints || isSuper || elapsedMs >= 10000);
    const showHint = hostMode
      ? (game.manualHintLevel >= 2)
      : (elapsedMs >= 17000);
    return {
      id: puzzle.id,
      sceneKey: puzzle.sceneKey,
      customScene: puzzle.customScene || null,
      category: puzzle.category,
      difficulty: puzzle.difficulty,
      tier: puzzle.tier,
      wordPattern: showPattern ? formatWordPattern(puzzle.answer) : null,
      hint: showHint ? puzzle.hint : null,
      isCustom: Boolean(puzzle.isCustom),
    };
  }

  function computeDecayingPoints(basePts, elapsedMs) {
    const base = Math.max(0, Number(basePts) || 0);
    if (base === 0) return 0;
    if (elapsedMs <= STARTER_FULL_PTS_MS) return base;
    const decayWindow = Math.max(1, STARTER_MAX_MS - STARTER_FULL_PTS_MS);
    const progress = Math.min(1, Math.max(0, (elapsedMs - STARTER_FULL_PTS_MS) / decayWindow));
    const multiplier = 1 - progress * 0.8; // Full points 0-5s, linear decay 5-20s down to 20%
    return Math.max(5, Math.round((base * multiplier) / 5) * 5);
  }

  function getElapsedClueMs() {
    if ((game.phase === 'STARTER_PLAYING' || game.phase === 'TIEBREAKER') && game.starterTimerRunning) {
      return Math.min(STARTER_MAX_MS, game.accumulatedElapsedMs + Math.max(0, Date.now() - game.clueStartedAt));
    }
    return Math.min(STARTER_MAX_MS, game.frozenElapsedMs || game.accumulatedElapsedMs);
  }

  function buildPlayersPayload() {
    return Array.from(players.values())
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        avatar: p.avatar,
        score: p.score,
        seat: p.seat,
        ready: p.ready,
        isLocal: p.isLocal,
        isTeam: Boolean(p.isTeam),
        teamKey: p.teamKey || null,
        members: Array.isArray(p.members)
          ? p.members.map((m) => ({
              id: m.id,
              name: m.name,
              avatar: m.avatar,
              connected: Boolean(m.connected),
              ready: Boolean(m.ready),
            }))
          : [],
        connected: p.isLocal ? true : p.connected,
        lockedOut: game.lockedOutIds.has(p.id),
        buzzed: game.buzzedPlayerId === p.id,
        stats: p.stats,
      }));
  }

  function buildAvailableTeamsPayload() {
    const map = new Map();
    for (const pt of PRESET_TEAMS) {
      map.set(pt.teamKey, {
        teamKey: pt.teamKey,
        name: pt.name,
        color: pt.color,
        avatar: pt.avatar,
        isCustom: false,
        members: [],
      });
    }
    for (const p of players.values()) {
      if (!p.isTeam || !p.teamKey) continue;
      const memberList = (p.members || []).map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        connected: Boolean(m.connected),
      }));
      if (map.has(p.teamKey)) {
        map.get(p.teamKey).members = memberList;
      } else {
        map.set(p.teamKey, {
          teamKey: p.teamKey,
          name: p.name,
          color: p.color,
          avatar: p.avatar,
          isCustom: true,
          members: memberList,
        });
      }
    }
    return Array.from(map.values());
  }

  function repackSeats() {
    let s = 0;
    for (const p of players.values()) p.seat = s++;
  }

  function removeMemberFromPodium(token, allowDeleteEmpty = true) {
    const ref = tokensToMember.get(token);
    if (!ref) return;
    tokensToMember.delete(token);
    const p = players.get(ref.podiumId);
    if (!p) return;
    if (Array.isArray(p.members)) {
      p.members = p.members.filter((m) => m.id !== ref.memberId && m.token !== token);
    }
    if ((!p.members || p.members.length === 0) && !p.isLocal && allowDeleteEmpty && game.phase === 'LOBBY') {
      players.delete(p.id);
      repackSeats();
    } else if (p.members && p.members.length > 0) {
      p.connected = p.isLocal || p.members.some((m) => m.connected);
      p.ready = p.isLocal || p.members.every((m) => m.ready);
    }
  }

  function hasConnectedHost() {
    for (const c of clients) {
      if (c.role === 'host' && c.readyState === 1) return true;
    }
    return false;
  }

  function isHostControlled() {
    return hasConnectedHost();
  }

  function canControlProgression(ws) {
    if (isHostControlled()) return ws.role === 'host';
    return ws.role === 'host' || ws.role === 'tv';
  }

  function buildStateForRole(role, playerId = null, memberId = null) {
    const now = Date.now();
    const isHost = role === 'host';
    const isBonusPhase = [
      'BONUS_PICK', 'BONUS_RANDOMIZER', 'BONUS_GUESS', 'BONUS_TOSSUP', 'BONUS_TOSSUP_BUZZED', 'BONUS_REVEAL',
    ].includes(game.phase);
    const isStarterPhase = [
      'STARTER_PLAYING', 'STARTER_BUZZED', 'STARTER_REVEAL', 'TIEBREAKER',
    ].includes(game.phase);

    const activePuzzle =
      game.phase === 'SUPER_PLAYING' && game.activeSuperCellIndex !== null
        ? game.superCells[game.activeSuperCellIndex]?.puzzle
        : isBonusPhase
          ? game.activeBonus
          : isStarterPhase
            ? game.activeStarter
            : null;

    const elapsedMs = isStarterPhase ? getElapsedClueMs() : isBonusPhase ? 12000 : 12000;
    const puzzlePublic = publicPuzzleInfo(activePuzzle, {
      elapsedMs,
      isSuper: game.phase === 'SUPER_PLAYING',
    });

    const isRevealed = ['STARTER_REVEAL', 'BONUS_REVEAL', 'GAME_OVER'].includes(game.phase);

    const payload = {
      type: 'state',
      serverTime: now,
      phase: game.phase,
      settings: game.settings,
      hasHost: hasConnectedHost(),
      players: buildPlayersPayload(),
      availableTeams: buildAvailableTeamsPayload(),
      youId: playerId,
      youMemberId: memberId,
      round: game.roundIndex + 1,
      totalRounds: getRounds().length,
      starterNumber: game.starterIndex + 1,
      totalStartersInRound: game.totalStartersInRound,
      roundPoints: game.roundPoints,
      activePuzzle: puzzlePublic,
      clueElapsedMs: elapsedMs,
      clueDurationMs: game.clueDurationMs,
      timerEndsAt: game.timerEndsAt,
      timerDurationMs: game.timerDurationMs,
      starterTimer: {
        maxMs: STARTER_MAX_MS,
        fullPtsMs: STARTER_FULL_PTS_MS,
        running: Boolean(isStarterPhase && game.starterTimerRunning),
        elapsedMs: isStarterPhase ? elapsedMs : 0,
        remainingMs: isStarterPhase ? Math.max(0, STARTER_MAX_MS - elapsedMs) : 0,
        basePoints: (game.phase === 'TIEBREAKER' || (game.superEligibleIds.length > 1 && game.roundIndex >= getRounds().length)) ? 100 : game.roundPoints.starter,
        currentPoints: isStarterPhase
          ? computeDecayingPoints(
              (game.phase === 'TIEBREAKER' || (game.superEligibleIds.length > 1 && game.roundIndex >= getRounds().length)) ? 100 : game.roundPoints.starter,
              elapsedMs
            )
          : game.roundPoints.starter,
      },
      buzzedPlayerId: game.buzzedPlayerId,
      buzzedMember: game.buzzedMember,
      secondBuzz: game.secondBuzz,
      lastGuessText: game.lastGuessText,
      lastGuessResult: game.lastGuessResult,
      banner: game.banner && game.banner.expiresAt > now ? game.banner : null,
      chippyMood: game.chippyMood,
      chippyLine: game.chippyLine,
      bonus: {
        revealedTiles: game.bonusRevealedTiles,
        tileOpenTimes: game.bonusTileOpenTimes,
        controllerId: game.bonusControllerId,
        requestedTile: game.bonusRequestedTile,
        spotlightIdx: game.bonusSpotlightIdx,
        solvedThisRound: game.bonusSolvedThisRound,
      },
      manualHintLevel: game.manualHintLevel,
      reveal: isRevealed ? game.reveal : null,
      superGame: {
        finalistId: game.superFinalistId,
        eligibleIds: game.superEligibleIds,
        timeRemainingMs: Math.max(0, Math.round(game.superTimeRemainingMs)),
        paused: Boolean(game.superPaused),
        activeCellIndex: game.activeSuperCellIndex,
        winningLine: game.superWinningLine,
        centerBonus: game.superCenterBonus,
        won: game.superWon,
        jackpot: game.superJackpot,
        cells: game.superCells.map((c) => ({
          index: c.index,
          letter: c.letter,
          status: c.status,
          category: c.puzzle?.category || '',
        })),
      },
      superlatives: game.phase === 'GAME_OVER' ? game.superlatives : [],
      builtinPuzzleCount: BUILTIN_PUZZLES.length,
      christmasPuzzleCount: BUILTIN_PUZZLES.filter((p) => p.holiday === 'christmas').length,
      customPuzzleCount: customPuzzles.length,
    };

    // ANTI-SPOILER: secret answer fields ONLY for dedicated Host MC role
    if (isHost && activePuzzle) {
      payload.hostSecret = {
        answer: activePuzzle.answer,
        accepted: activePuzzle.accepted || [],
        explain: activePuzzle.explain || '',
        hint: activePuzzle.hint || '',
      };
    }

    return payload;
  }

  function sendJson(ws, obj) {
    if (!ws || ws.readyState !== 1) return;
    onSendDirect(ws.id, obj, ws.role || 'tv');
  }

  function broadcastState() {
    // Always deliver TV state directly to the local TV screen
    onBroadcastState('__tv__', buildStateForRole('tv', null, null), 'tv');
    for (const ws of clients) {
      if (ws.id === '__tv__' || ws.readyState !== 1) continue;
      onBroadcastState(ws.id, buildStateForRole(ws.role || 'player', ws.playerId || null, ws.memberId || null), ws.role || 'player');
    }
  }

  function broadcastEvent(eventName, data = {}) {
    onBroadcastEvent({ type: 'event', event: eventName, data });
  }

  // -------------------- Flow & Phase Transitions --------------------

  function resetMatchAndStart() {
    clearPhaseTimers();
    for (const p of players.values()) {
      p.score = 0;
      p.ready = false;
      p.stats = {
        startersSolved: 0,
        bonusesSolved: 0,
        superSolved: 0,
        buzzWins: 0,
        buzzTotalMs: 0,
        closeCalls: 0,
        wrongGuesses: 0,
      };
    }
    game.roundIndex = 0;
    game.starterIndex = 0;
    game.bonusSolvedThisRound = false;
    game.superWinningLine = null;
    game.superWon = false;
    game.superCenterBonus = false;
    game.superJackpot = 0;
    game.superlatives = [];
    game.reveal = null;
    game.superFinalistId = null;
    game.superEligibleIds = [];
    game.activeSuperCellIndex = null;
    game.superCells = [];
    startRoundIntro(0);
  }

  function startRoundIntro(roundIdx) {
    clearPhaseTimers();
    const rounds = getRounds();
    if (roundIdx >= rounds.length) {
      beginFinaleOrTiebreaker();
      return;
    }
    const cfg = rounds[roundIdx];
    game.phase = 'ROUND_INTRO';
    game.roundIndex = roundIdx;
    game.starterIndex = 0;
    game.totalStartersInRound = cfg.maxWindows || 9;
    game.roundPoints = { starter: cfg.starterPts, bonus: cfg.bonusPts };
    game.activeBonus = pickPuzzle('bonus');
    game.bonusRevealedTiles = [];
    game.bonusTileOpenTimes = {};
    game.bonusControllerId = null;
    game.bonusRequestedTile = null;
    game.bonusSpotlightIdx = -1;
    game.bonusSolvedThisRound = false;
    game.manualHintLevel = 0;
    game.superPaused = false;
    game.reveal = null;
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.lockedOutIds.clear();
    game.chippyMood = 'cheering';
    game.chippyLine = `Round ${cfg.round}! Starters: ${cfg.starterPts} pts • Final Board: ${cfg.bonusPts} pts (1–9 windows)!`;
    setBanner('round', `ROUND ${cfg.round}`, `Starters: ${cfg.starterPts} pts  •  Final Catchphrase: ${cfg.bonusPts} pts`, isHostControlled() ? 3600 : ROUND_INTRO_MS);
    if (isHostControlled()) {
      game.timerEndsAt = 0;
      game.timerDurationMs = 0;
    } else {
      game.timerEndsAt = Date.now() + ROUND_INTRO_MS;
      game.timerDurationMs = ROUND_INTRO_MS;
    }
    broadcastEvent('sound', { name: 'intro' });
    broadcastState();

    if (!isHostControlled()) {
      const wait = fastTimers ? 250 : ROUND_INTRO_MS;
      nextTimer = setTimeout(() => startStarter(), wait);
    }
  }

  function startStarterCountdown() {
    if (game.phase !== 'STARTER_PLAYING' && game.phase !== 'TIEBREAKER') return;
    clearPhaseTimers();
    const isFreshReveal = game.accumulatedElapsedMs === 0;
    const remMs = Math.max(1000, STARTER_MAX_MS - game.accumulatedElapsedMs);
    game.starterTimerRunning = true;
    game.clueStartedAt = Date.now();
    game.timerEndsAt = Date.now() + remMs;
    game.timerDurationMs = STARTER_MAX_MS;
    if (isFreshReveal) {
      game.chippyMood = 'happy';
      game.chippyLine = 'Say what you see! Full points for the first 5s — buzz in fast!';
      broadcastEvent('sound', { name: 'tile' });
    } else if (game.chippyMood === 'thinking') {
      game.chippyLine = 'Clock is ticking! Other teams, buzz in now!';
    }
    broadcastState();

    starterTimeout = setTimeout(() => {
      if (game.phase === 'STARTER_PLAYING' || game.phase === 'TIEBREAKER') {
        finishStarterUnsolved();
      }
    }, fastTimers ? Math.min(remMs, 8000) : remMs);
    scheduleHintPings();
  }

  function startStarter(isTiebreaker = false) {
    clearPhaseTimers();
    game.phase = isTiebreaker ? 'TIEBREAKER' : 'STARTER_PLAYING';
    game.activeStarter = pickPuzzle('starter');
    game.clueStartedAt = 0;
    game.accumulatedElapsedMs = 0;
    game.frozenElapsedMs = 0;
    game.starterTimerRunning = false;
    game.clueDurationMs = STARTER_ANIM_MS;
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.secondBuzz = null;
    game.lockedOutIds.clear();
    game.closeAttemptsUsed.clear();
    game.lastGuessText = '';
    game.lastGuessResult = null;
    game.manualHintLevel = 0;
    game.reveal = null;
    game.chippyMood = 'happy';
    if (isHostControlled()) {
      game.timerEndsAt = 0;
      game.timerDurationMs = STARTER_MAX_MS;
      game.chippyLine = isTiebreaker
        ? 'SUDDEN-DEATH TIEBREAKER! Host: tap Start Question & 20s Timer!'
        : 'Eyes on the screen! Host: tap Start Question & 20s Timer to reveal!';
      broadcastState();
    } else {
      game.chippyLine = isTiebreaker
        ? 'SUDDEN-DEATH TIEBREAKER! First to buzz & solve goes to the Super Catchphrase!'
        : 'Say what you see! Full points for the first 5s — buzz in fast!';
      startStarterCountdown();
    }
  }

  function scheduleHintPings() {
    if (fastTimers) return;
    if (tossupInterval) clearInterval(tossupInterval);
    tossupInterval = setInterval(() => {
      if ((game.phase !== 'STARTER_PLAYING' && game.phase !== 'TIEBREAKER') || !game.starterTimerRunning) {
        clearInterval(tossupInterval);
        tossupInterval = null;
        return;
      }
      broadcastState();
    }, 1000);
  }

  function resumeStarterAfterWrong(wrongPlayerName = null) {
    clearPhaseTimers();
    const isTie = Boolean(game.superEligibleIds.length > 1 && game.roundIndex >= getRounds().length);
    game.phase = isTie ? 'TIEBREAKER' : 'STARTER_PLAYING';
    game.clueStartedAt = 0;
    game.starterTimerRunning = false;
    game.accumulatedElapsedMs = Math.min(STARTER_MAX_MS - 2000, game.frozenElapsedMs);
    game.frozenElapsedMs = game.accumulatedElapsedMs;
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.secondBuzz = null;
    game.lastGuessText = '';
    game.lastGuessResult = null;
    game.chippyMood = 'thinking';
    game.chippyLine = wrongPlayerName
      ? `${wrongPlayerName} missed and is locked out! Countdown continues — other teams, buzz in!`
      : 'Still up for grabs! Countdown continues — buzz in!';
    startStarterCountdown();
  }

  function finishStarterSolved(player) {
    clearPhaseTimers();
    const isTie = game.superEligibleIds.length > 1 && game.roundIndex >= getRounds().length;
    const basePts = isTie ? 100 : game.roundPoints.starter;
    const pts = computeDecayingPoints(basePts, game.frozenElapsedMs || getElapsedClueMs());
    game.starterTimerRunning = false;
    player.score += pts;
    player.stats.startersSolved += 1;
    game.phase = 'STARTER_REVEAL';
    game.reveal = {
      kind: isTie ? 'tiebreaker' : 'starter',
      winnerId: player.id,
      winnerName: player.name,
      pointsAwarded: pts,
      answer: game.activeStarter?.answer || '',
      explain: game.activeStarter?.explain || '',
    };
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.chippyMood = 'cheering';
    game.chippyLine = `YES! ${player.name} got it — "${game.reveal.answer}" (+${pts} pts)!`;
    setBanner('correct', `${player.name.toUpperCase()} GOT IT!`, `+${pts} PTS`, REVEAL_AUTO_MS);
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    broadcastEvent('sound', { name: 'correct' });
    broadcastState();

    if (!isHostControlled()) {
      nextTimer = setTimeout(() => {
        if (isTie) {
          beginSuperIntro(player.id, [player.id]);
        } else {
          startBonusPick(player.id);
        }
      }, fastTimers ? 300 : REVEAL_AUTO_MS);
    }
  }

  function finishStarterUnsolved() {
    clearPhaseTimers();
    game.starterTimerRunning = false;
    const isTie = game.superEligibleIds.length > 1 && game.roundIndex >= getRounds().length;
    game.phase = 'STARTER_REVEAL';
    game.reveal = {
      kind: isTie ? 'tiebreaker' : 'starter',
      winnerId: null,
      winnerName: null,
      pointsAwarded: 0,
      answer: game.activeStarter?.answer || '',
      explain: game.activeStarter?.explain || '',
    };
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.chippyMood = 'thinking';
    game.chippyLine = `Oooh, that one was "${game.reveal.answer}"!`;
    setBanner('reveal', 'UNSOLVED!', game.reveal.answer, REVEAL_AUTO_MS);
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    broadcastEvent('sound', { name: 'wrong' });
    broadcastState();

    if (!isHostControlled()) {
      nextTimer = setTimeout(() => {
        if (isTie) {
          startStarter(true);
        } else {
          startBonusPick(null);
        }
      }, fastTimers ? 300 : REVEAL_AUTO_MS);
    }
  }

  function advanceAfterBonusAttempt() {
    if (getClosedBonusTiles().length > 0) {
      game.starterIndex += 1;
      startStarter(false);
    } else {
      finishBonusUnsolved();
    }
  }

  function startBonusRandomizer() {
    if (randomizerInterval) {
      clearInterval(randomizerInterval);
      randomizerInterval = null;
    }
    const closed = getClosedBonusTiles();
    if (closed.length === 0) {
      game.bonusSpotlightIdx = -1;
      return;
    }
    game.bonusSpotlightIdx = closed[Math.floor(Math.random() * closed.length)];
    if (closed.length === 1) return;

    let step = 0;
    randomizerInterval = setInterval(() => {
      if (game.phase !== 'BONUS_PICK') {
        clearInterval(randomizerInterval);
        randomizerInterval = null;
        return;
      }
      const rem = getClosedBonusTiles();
      if (rem.length === 0) {
        clearInterval(randomizerInterval);
        randomizerInterval = null;
        return;
      }
      if (rem.length === 1) {
        game.bonusSpotlightIdx = rem[0];
        clearInterval(randomizerInterval);
        randomizerInterval = null;
        broadcastState();
        return;
      }
      const candidates = rem.filter((i) => i !== game.bonusSpotlightIdx);
      game.bonusSpotlightIdx = candidates[Math.floor(Math.random() * candidates.length)];
      broadcastEvent('sound', { name: 'blip', step: step++ });
      broadcastState();
    }, fastTimers ? 90 : 180);
  }

  function startBonusPick(controllerId) {
    clearPhaseTimers();
    const closed = getClosedBonusTiles();
    if (closed.length === 0) {
      if (controllerId === null) startBonusTossup();
      else finishBonusUnsolved();
      return;
    }
    game.phase = 'BONUS_PICK';
    game.bonusControllerId = controllerId;
    game.bonusRequestedTile = null;
    game.manualHintLevel = 0;
    game.lastGuessText = '';
    game.lastGuessResult = null;
    const ctrl = controllerId ? players.get(controllerId) : null;
    game.chippyMood = 'cheering';
    game.chippyLine = ctrl
      ? `${ctrl.name}, SLAM your buzzer to stop & remove a tile!`
      : 'Slam a buzzer to stop & remove a tile for the open-buzz guess!';

    startBonusRandomizer();

    if (isHostControlled()) {
      game.timerEndsAt = 0;
      game.timerDurationMs = 0;
      broadcastState();
      return;
    }

    game.timerEndsAt = Date.now() + BONUS_RANDOMIZER_MS;
    game.timerDurationMs = BONUS_RANDOMIZER_MS;
    broadcastState();
    nextTimer = setTimeout(() => {
      if (game.phase === 'BONUS_PICK') openBonusWindow(game.bonusSpotlightIdx);
    }, fastTimers ? 1200 : BONUS_RANDOMIZER_MS);
  }

  function getClosedBonusTiles() {
    const rev = new Set(game.bonusRevealedTiles);
    const out = [];
    for (let i = 0; i < 9; i++) {
      if (!rev.has(i)) out.push(i);
    }
    return out;
  }

  function revealBonusTile(tileIndex = null) {
    const closed = getClosedBonusTiles();
    if (closed.length === 0) return null;
    let idx = null;
    if (Number.isInteger(tileIndex) && closed.includes(tileIndex)) {
      idx = tileIndex;
    } else if (Number.isInteger(game.bonusRequestedTile) && closed.includes(game.bonusRequestedTile)) {
      idx = game.bonusRequestedTile;
    } else if (closed.includes(game.bonusSpotlightIdx)) {
      idx = game.bonusSpotlightIdx;
    } else {
      idx = closed[Math.floor(Math.random() * closed.length)];
    }
    game.bonusRevealedTiles.push(idx);
    game.bonusTileOpenTimes[idx] = Date.now();
    game.bonusRequestedTile = null;
    game.bonusSpotlightIdx = -1;
    broadcastEvent('sound', { name: 'tile' });
    return idx;
  }

  function openBonusWindow(tileIndex = null) {
    if (game.phase !== 'BONUS_PICK') return;
    clearPhaseTimers();
    const tileIdx = revealBonusTile(tileIndex);
    game.closeAttemptsUsed.clear();
    game.lastGuessText = '';
    game.lastGuessResult = null;
    game.manualHintLevel = 0;

    if (!game.bonusControllerId) {
      startBonusTossup({ skipAutoReveal: true, openedTileIdx: tileIdx });
      return;
    }

    game.phase = 'BONUS_GUESS';
    const ctrl = players.get(game.bonusControllerId);
    const openCount = game.bonusRevealedTiles.length;
    game.chippyMood = 'happy';
    game.chippyLine = `Window #${tileIdx !== null ? tileIdx + 1 : '?'} opened (${openCount}/9)! ${ctrl?.name || 'Player'}, guess the Final Catchphrase!`;
    setBanner('tile', `WINDOW #${tileIdx !== null ? tileIdx + 1 : '?'}`, `${openCount}/9 open — Guess the Final Catchphrase!`, 2200);

    if (isHostControlled()) {
      game.timerEndsAt = 0;
      game.timerDurationMs = 0;
      broadcastState();
      return;
    }

    game.timerEndsAt = Date.now() + BONUS_GUESS_MS;
    game.timerDurationMs = BONUS_GUESS_MS;
    broadcastState();
    nextTimer = setTimeout(() => {
      if (game.phase === 'BONUS_GUESS') {
        handleBonusMissOrPass();
      }
    }, fastTimers ? 5000 : BONUS_GUESS_MS);
  }

  function handleBonusMissOrPass() {
    if (getClosedBonusTiles().length === 0 && players.size > 1 && game.bonusControllerId) {
      // All 9 windows now open — give other teams one final open-buzz chance!
      const missedId = game.bonusControllerId;
      startBonusTossup({ keepLocks: true, lockOutId: missedId });
    } else {
      advanceAfterBonusAttempt();
    }
  }

  function finishBonusSolved(player) {
    clearPhaseTimers();
    // Open all remaining tiles dramatically
    const now = Date.now();
    for (let i = 0; i < 9; i++) {
      if (!game.bonusRevealedTiles.includes(i)) {
        game.bonusRevealedTiles.push(i);
        game.bonusTileOpenTimes[i] = now + i * 45;
      }
    }
    const pts = game.roundPoints.bonus;
    player.score += pts;
    player.stats.bonusesSolved += 1;
    game.bonusSolvedThisRound = true;
    game.phase = 'BONUS_REVEAL';
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.reveal = {
      kind: 'bonus',
      winnerId: player.id,
      winnerName: player.name,
      pointsAwarded: pts,
      answer: game.activeBonus?.answer || '',
      explain: game.activeBonus?.explain || '',
    };
    game.chippyMood = 'cheering';
    game.chippyLine = `JACKPOT! ${player.name} solved the Final Catchphrase for +${pts} PTS!`;
    setBanner('jackpot', `FINAL CATCHPHRASE!`, `${player.name} wins +${pts} PTS!`, REVEAL_AUTO_MS);
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    broadcastEvent('sound', { name: 'bonus' });
    broadcastState();

    if (!isHostControlled()) {
      nextTimer = setTimeout(() => {
        startRoundIntro(game.roundIndex + 1);
      }, fastTimers ? 350 : REVEAL_AUTO_MS);
    }
  }

  function finishBonusUnsolved() {
    clearPhaseTimers();
    const now = Date.now();
    for (let i = 0; i < 9; i++) {
      if (!game.bonusRevealedTiles.includes(i)) {
        game.bonusRevealedTiles.push(i);
        game.bonusTileOpenTimes[i] = now + i * 40;
      }
    }
    game.phase = 'BONUS_REVEAL';
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    game.reveal = {
      kind: 'bonus',
      winnerId: null,
      winnerName: null,
      pointsAwarded: 0,
      answer: game.activeBonus?.answer || '',
      explain: game.activeBonus?.explain || '',
    };
    game.chippyMood = 'thinking';
    game.chippyLine = `The Final Catchphrase was "${game.reveal.answer}"!`;
    setBanner('reveal', 'FINAL REVEAL', game.reveal.answer, REVEAL_AUTO_MS);
    broadcastEvent('sound', { name: 'wrong' });
    broadcastState();

    if (!isHostControlled()) {
      nextTimer = setTimeout(() => {
        startRoundIntro(game.roundIndex + 1);
      }, fastTimers ? 350 : REVEAL_AUTO_MS);
    }
  }

  function startBonusTossup(opts = {}) {
    clearPhaseTimers();
    game.phase = 'BONUS_TOSSUP';
    game.buzzedPlayerId = null;
    game.buzzedMember = null;
    game.secondBuzz = null;
    game.lockedOutIds.clear();
    if (opts.lockOutId) game.lockedOutIds.add(opts.lockOutId);
    game.lastGuessText = '';
    game.lastGuessResult = null;
    const openCount = game.bonusRevealedTiles.length;
    game.chippyMood = 'cheering';
    game.chippyLine = opts.openedTileIdx !== undefined && opts.openedTileIdx !== null
      ? `Window #${opts.openedTileIdx + 1} opened (${openCount}/9)! Open buzz — who knows the Final Catchphrase?`
      : `Final chance (${openCount}/9 open)! All remaining buzzers are LIVE!`;
    setBanner('tile', 'OPEN BUZZ!', `${openCount}/9 windows open — Final Catchphrase!`, 2400);

    if (isHostControlled()) {
      game.timerEndsAt = 0;
      game.timerDurationMs = 0;
      broadcastState();
      return;
    }

    const waitMs = fastTimers ? 900 : 10000;
    game.timerEndsAt = Date.now() + waitMs;
    game.timerDurationMs = waitMs;
    broadcastState();
    nextTimer = setTimeout(() => {
      if (game.phase === 'BONUS_TOSSUP') {
        advanceAfterBonusAttempt();
      }
    }, waitMs);
  }

  // -------------------- Finale & Super Catchphrase --------------------

  function beginFinaleOrTiebreaker() {
    clearPhaseTimers();
    const list = Array.from(players.values()).sort((a, b) => b.score - a.score);
    if (list.length === 0) {
      game.phase = 'LOBBY';
      broadcastState();
      return;
    }

    if (game.settings.coopSuper) {
      beginSuperIntro(list[0].id, list.map((p) => p.id));
      return;
    }

    const topScore = list[0].score;
    const leaders = list.filter((p) => p.score === topScore);
    if (leaders.length > 1) {
      game.superEligibleIds = leaders.map((p) => p.id);
      setBanner('round', 'TIEBREAKER!', `${leaders.map((p) => p.name).join(' vs ')}`, 2800);
      startStarter(true);
      return;
    }

    beginSuperIntro(leaders[0].id, [leaders[0].id]);
  }

  function beginSuperIntro(finalistId, eligibleIds) {
    clearPhaseTimers();
    game.phase = 'SUPER_INTRO';
    game.superFinalistId = finalistId;
    game.superEligibleIds = eligibleIds;
    game.superTimeRemainingMs = SUPER_DURATION_MS;
    game.activeSuperCellIndex = null;
    game.superWinningLine = null;
    game.superCenterBonus = false;
    game.superWon = false;
    game.superJackpot = 0;

    // Build 25 unique puzzles for A..Y
    const pickedIds = new Set();
    game.superCells = SUPER_LETTERS.map((letter, idx) => {
      const p = pickPuzzle('super', pickedIds);
      if (p) pickedIds.add(p.id);
      return { index: idx, letter, status: 'closed', puzzle: p };
    });

    const fin = players.get(finalistId);
    game.chippyMood = 'cheering';
    game.chippyLine = game.settings.coopSuper
      ? 'FAMILY CO-OP SUPER CATCHPHRASE! Connect 5 in a row in 60 seconds!'
      : `${fin?.name || 'Finalist'} advances to the SUPER CATCHPHRASE! 5 in a row wins!`;
    setBanner('jackpot', 'SUPER CATCHPHRASE!', '60 seconds • Connect 5 in a row (M = 2x!)', SUPER_INTRO_MS);
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    game.superPaused = false;
    broadcastEvent('sound', { name: 'bonus' });
    broadcastState();

    if (!isHostControlled()) {
      nextTimer = setTimeout(() => {
        startSuperPlaying();
      }, fastTimers ? 250 : SUPER_INTRO_MS);
    }
  }

  function startSuperPlaying() {
    clearPhaseTimers();
    game.phase = 'SUPER_PLAYING';
    game.superPaused = false;
    game.superLastTickAt = Date.now();
    game.lastGuessText = '';
    game.lastGuessResult = null;
    game.chippyMood = 'cheering';
    game.chippyLine = 'Pick a square A–Y! Go through center star M for DOUBLE JACKPOT!';
    broadcastState();

    superInterval = setInterval(() => {
      if (game.phase !== 'SUPER_PLAYING') {
        clearInterval(superInterval);
        superInterval = null;
        return;
      }
      const now = Date.now();
      if (game.superPaused) {
        game.superLastTickAt = now;
        return;
      }
      const dt = now - game.superLastTickAt;
      game.superLastTickAt = now;
      game.superTimeRemainingMs = Math.max(0, game.superTimeRemainingMs - dt);
      if (game.superTimeRemainingMs <= 0) {
        finishGameOver(false);
      } else {
        broadcastState();
      }
    }, 250);
  }

  function checkSuperWin() {
    for (const line of SUPER_LINES) {
      if (line.every((idx) => game.superCells[idx]?.status === 'solved')) {
        return line;
      }
    }
    return null;
  }

  function computeSuperlatives() {
    const list = Array.from(players.values());
    const awards = [];
    const withBuzz = list.filter((p) => p.stats.buzzWins > 0);
    if (withBuzz.length > 0) {
      const fastest = [...withBuzz].sort(
        (a, b) => a.stats.buzzTotalMs / a.stats.buzzWins - b.stats.buzzTotalMs / b.stats.buzzWins
      )[0];
      awards.push({ title: '⚡ Fastest Buzzer', winner: fastest.name, detail: `${fastest.stats.buzzWins} buzz win${fastest.stats.buzzWins === 1 ? '' : 's'}` });
    }
    const bonusTop = [...list].sort((a, b) => b.stats.bonusesSolved - a.stats.bonusesSolved)[0];
    if (bonusTop && bonusTop.stats.bonusesSolved > 0) {
      awards.push({ title: '🎁 Bonus Board Master', winner: bonusTop.name, detail: `${bonusTop.stats.bonusesSolved} Bonus solve${bonusTop.stats.bonusesSolved === 1 ? '' : 's'}` });
    }
    const closeTop = [...list].sort((a, b) => b.stats.closeCalls - a.stats.closeCalls)[0];
    if (closeTop && closeTop.stats.closeCalls > 0) {
      awards.push({ title: '🤏 So Close Award', winner: closeTop.name, detail: `${closeTop.stats.closeCalls} "Good, not right!"` });
    }
    const starterTop = [...list].sort((a, b) => b.stats.startersSolved - a.stats.startersSolved)[0];
    if (starterTop && starterTop.stats.startersSolved > 0) {
      awards.push({ title: '🔥 Starter Ace', winner: starterTop.name, detail: `${starterTop.stats.startersSolved} solved` });
    }
    return awards;
  }

  function finishGameOver(superWon, winningLine = null) {
    clearPhaseTimers();
    game.phase = 'GAME_OVER';
    game.superWon = superWon;
    game.superWinningLine = winningLine;
    game.activeSuperCellIndex = null;

    if (superWon && winningLine) {
      const includesCenter = winningLine.includes(12);
      game.superCenterBonus = includesCenter;
      const jackpot = includesCenter ? 5000 : 2500;
      game.superJackpot = jackpot;
      const recipients = game.settings.coopSuper
        ? Array.from(players.values())
        : [players.get(game.superFinalistId)].filter(Boolean);
      recipients.forEach((p) => { p.score += jackpot; });
      game.chippyMood = 'cheering';
      game.chippyLine = includesCenter
        ? `SUPER STAR JACKPOT!! +${jackpot.toLocaleString()} PTS!!`
        : `FIVE IN A ROW!! +${jackpot.toLocaleString()} PTS!!`;
      setBanner('jackpot', 'SUPER CATCHPHRASE WINNER!', `+${jackpot.toLocaleString()} PTS`, 6000);
      broadcastEvent('sound', { name: 'superWin' });
    } else {
      game.chippyMood = 'happy';
      game.chippyLine = 'What a fantastic family show! Play again for brand-new puzzles!';
      broadcastEvent('sound', { name: 'bonus' });
    }

    game.superlatives = computeSuperlatives();
    broadcastState();
  }

  // -------------------- Judging Logic --------------------

  function applyVerdict(verdict, guessText = '') {
    const cleanText = String(guessText || '').trim();
    if (cleanText) game.lastGuessText = cleanText;

    if (game.phase === 'STARTER_BUZZED' || game.phase === 'BONUS_TOSSUP_BUZZED') {
      const p = players.get(game.buzzedPlayerId);
      if (!p) return;
      const isBonusToss = game.phase === 'BONUS_TOSSUP_BUZZED';
      if (verdict === 'correct') {
        game.lastGuessResult = 'correct';
        if (isBonusToss) finishBonusSolved(p);
        else finishStarterSolved(p);
      } else if (verdict === 'close') {
        game.lastGuessResult = 'close';
        p.stats.closeCalls += 1;
        game.closeAttemptsUsed.add(p.id);
        game.chippyMood = 'shocked';
        game.chippyLine = `"It's good, but it's not right!" One more try, ${p.name}!`;
        setBanner('close', "IT'S GOOD, BUT IT'S NOT RIGHT!", `${p.name} — try one more time!`, 2600);
        broadcastEvent('sound', { name: 'close' });
        broadcastState();
      } else {
        // wrong
        game.lastGuessResult = 'wrong';
        p.stats.wrongGuesses += 1;
        game.lockedOutIds.add(p.id);
        broadcastEvent('sound', { name: 'wrong' });
        setBanner('wrong', 'NOT QUITE!', `${p.name} locked out — other teams can answer!`, 1800);
        if (isBonusToss) {
          const remainingToss = Array.from(players.values()).filter((pl) => !game.lockedOutIds.has(pl.id));
          if (remainingToss.length > 0) {
            clearPhaseTimers();
            game.phase = 'BONUS_TOSSUP';
            game.buzzedPlayerId = null;
            game.buzzedMember = null;
            game.chippyMood = 'thinking';
            game.chippyLine = 'Who else knows the Final Catchphrase?';
            if (isHostControlled()) {
              game.timerEndsAt = 0;
              game.timerDurationMs = 0;
              broadcastState();
            } else {
              const waitMs = fastTimers ? 900 : 10000;
              game.timerEndsAt = Date.now() + waitMs;
              game.timerDurationMs = waitMs;
              broadcastState();
              nextTimer = setTimeout(() => {
                if (game.phase === 'BONUS_TOSSUP') advanceAfterBonusAttempt();
              }, waitMs);
            }
          } else {
            advanceAfterBonusAttempt();
          }
        } else {
          // Starter wrong: check if any eligible players remain
          const eligible = getEligibleStarterPlayers();
          const remaining = eligible.filter((pl) => !game.lockedOutIds.has(pl.id));
          if (remaining.length > 0) {
            resumeStarterAfterWrong(p.name);
          } else {
            finishStarterUnsolved();
          }
        }
      }
      return;
    }

    if (game.phase === 'BONUS_GUESS') {
      const p = players.get(game.bonusControllerId);
      if (!p) return;
      if (verdict === 'correct') {
        game.lastGuessResult = 'correct';
        finishBonusSolved(p);
      } else if (verdict === 'close') {
        game.lastGuessResult = 'close';
        p.stats.closeCalls += 1;
        game.chippyMood = 'shocked';
        game.chippyLine = `"It's good, but it's not right!" Try again, ${p.name}!`;
        setBanner('close', "IT'S GOOD, BUT IT'S NOT RIGHT!", 'Quick second try!', 2400);
        broadcastEvent('sound', { name: 'close' });
        broadcastState();
      } else {
        game.lastGuessResult = 'wrong';
        p.stats.wrongGuesses += 1;
        broadcastEvent('sound', { name: 'wrong' });
        setBanner('wrong', 'MOVING ON!', 'Windows stay open for the next clue!', 2000);
        handleBonusMissOrPass();
      }
      return;
    }

    if (game.phase === 'SUPER_PLAYING' && game.activeSuperCellIndex !== null) {
      const cell = game.superCells[game.activeSuperCellIndex];
      if (!cell) return;
      if (verdict === 'correct') {
        cell.status = 'solved';
        const scorer = players.get(game.superFinalistId);
        if (scorer) {
          scorer.score += 250;
          scorer.stats.superSolved += 1;
        }
        game.lastGuessText = '';
        game.lastGuessResult = 'correct';
        game.activeSuperCellIndex = null;
        broadcastEvent('sound', { name: 'correct' });
        setBanner('correct', `SQUARE ${cell.letter}!`, '+250 PTS', 1500);
        const winLine = checkSuperWin();
        if (winLine) {
          finishGameOver(true, winLine);
        } else {
          game.chippyLine = `Boom! Square ${cell.letter} solved! Pick your next letter!`;
          broadcastState();
        }
      } else if (verdict === 'close') {
        game.lastGuessResult = 'close';
        setBanner('close', "IT'S GOOD, BUT IT'S NOT RIGHT!", 'Keep going!', 1400);
        broadcastEvent('sound', { name: 'close' });
        broadcastState();
      } else {
        game.lastGuessResult = 'wrong';
        broadcastEvent('sound', { name: 'wrong' });
        setBanner('wrong', 'TRY AGAIN OR PASS!', '', 1200);
        broadcastState();
      }
    }
  }

  function getEligibleStarterPlayers() {
    const all = Array.from(players.values());
    if (game.phase === 'TIEBREAKER' || (game.superEligibleIds.length > 1 && game.roundIndex >= getRounds().length)) {
      return all.filter((p) => game.superEligibleIds.includes(p.id));
    }
    return all;
  }

  function handleBuzz(playerId, memberId = null) {
    const player = players.get(playerId);
    if (!player) return;

    const member = Array.isArray(player.members)
      ? player.members.find((m) => m.id === memberId) || null
      : null;

    if (game.phase === 'STARTER_BUZZED' || game.phase === 'BONUS_TOSSUP_BUZZED') {
      // Check photo finish if within 600ms
      if (playerId !== game.buzzedPlayerId && !game.secondBuzz && Date.now() - game.buzzedAt <= 600) {
        const runnerName = member && player.isTeam ? `${member.name} (${player.name})` : player.name;
        game.secondBuzz = { playerId, playerName: runnerName, deltaMs: Date.now() - game.buzzedAt };
        broadcastState();
      }
      return;
    }

    if (game.phase === 'BONUS_PICK') {
      if (!game.bonusControllerId || playerId === game.bonusControllerId) {
        broadcastEvent('sound', { name: 'buzz', seat: player.seat });
        openBonusWindow(game.bonusSpotlightIdx);
      }
      return;
    }

    if (game.phase !== 'STARTER_PLAYING' && game.phase !== 'TIEBREAKER' && game.phase !== 'BONUS_TOSSUP') {
      return;
    }
    // Wait until Host reveals the question and starts the countdown timer
    if (
      (game.phase === 'STARTER_PLAYING' || game.phase === 'TIEBREAKER') &&
      isHostControlled() &&
      !game.starterTimerRunning &&
      game.accumulatedElapsedMs === 0
    ) {
      return;
    }
    if (game.lockedOutIds.has(playerId)) return;
    if (game.phase === 'TIEBREAKER' && !game.superEligibleIds.includes(playerId)) return;

    const isTossup = game.phase === 'BONUS_TOSSUP';
    const frozenMs = isTossup ? 12000 : getElapsedClueMs();
    clearPhaseTimers();

    game.frozenElapsedMs = frozenMs;
    game.accumulatedElapsedMs = frozenMs;
    game.starterTimerRunning = false;
    game.buzzedPlayerId = playerId;
    game.buzzedMember = member
      ? { id: member.id, name: member.name, avatar: member.avatar }
      : { id: player.id, name: player.name, avatar: player.avatar };
    game.buzzedAt = Date.now();
    game.secondBuzz = null;
    game.lastGuessText = '';
    game.lastGuessResult = null;
    game.phase = isTossup ? 'BONUS_TOSSUP_BUZZED' : 'STARTER_BUZZED';
    const answerMs = isTossup ? TOSSUP_BUZZ_ANSWER_MS : BUZZ_ANSWER_MS;
    if (isHostControlled()) {
      game.timerEndsAt = 0;
      game.timerDurationMs = 0;
    } else {
      game.timerEndsAt = Date.now() + answerMs;
      game.timerDurationMs = answerMs;
    }

    player.stats.buzzWins += 1;
    player.stats.buzzTotalMs += Math.max(200, frozenMs);

    const buzzLabel = member && player.isTeam
      ? `${member.avatar} ${member.name.toUpperCase()} (${player.name.toUpperCase()}) BUZZED!`
      : `${player.avatar} ${player.name.toUpperCase()} BUZZED!`;
    const buzzSpeech = member && player.isTeam
      ? `${member.name} buzzed in for ${player.name}! Say what you see!`
      : `${player.name} buzzed in! Say what you see!`;

    game.chippyMood = 'shocked';
    game.chippyLine = buzzSpeech;
    setBanner('buzz', buzzLabel, isHostControlled() ? 'Waiting for Host verdict!' : '15 seconds to answer!', 1600);
    broadcastEvent('sound', { name: 'buzz', seat: player.seat });
    broadcastState();

    if (!isHostControlled()) {
      nextTimer = setTimeout(() => {
        if (game.phase === 'STARTER_BUZZED' || game.phase === 'BONUS_TOSSUP_BUZZED') {
          applyVerdict('wrong', '');
        }
      }, fastTimers ? 6000 : answerMs);
    }
  }

  function handleMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const type = msg?.type;

    if (type === 'hello') {
      const role = ['tv', 'host', 'player'].includes(msg.role) ? msg.role : 'tv';
      ws.role = role;

      if (role === 'player') {
        const token = String(msg.token || '').trim() || randomHex(12);
        ws.playerToken = token;
        const ref = tokensToMember.get(token);
        if (ref && players.has(ref.podiumId)) {
          const p = players.get(ref.podiumId);
          const m = Array.isArray(p.members) ? p.members.find((x) => x.id === ref.memberId) : null;
          if (m) {
            m.connected = true;
            p.connected = true;
            ws.playerId = p.id;
            ws.memberId = m.id;
            sendJson(ws, {
              type: 'joined',
              playerId: p.id,
              memberId: m.id,
              token,
              profile: { name: m.name, color: p.color, avatar: m.avatar, teamName: p.name, isTeam: p.isTeam },
            });
          }
        }
      }
      sendJson(ws, buildStateForRole(ws.role, ws.playerId || null, ws.memberId || null));
      return;
    }

    if (type === 'join') {
      const name = String(msg.name || '').trim().slice(0, 18) || `Player ${players.size + 1}`;
      const token = String(msg.token || ws.playerToken || randomHex(12));
      const rawTeamKey = String(msg.teamKey || 'solo').trim();
      const avatar = msg.avatar ? String(msg.avatar) : PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)];
      ws.role = 'player';
      ws.playerToken = token;

      const isJoiningTeam = rawTeamKey && rawTeamKey !== 'solo';

      let teamKey = null;
      let teamName = null;
      let teamColor = null;
      let teamAvatar = null;

      if (isJoiningTeam) {
        const preset = PRESET_TEAMS.find((t) => t.teamKey === rawTeamKey);
        if (preset) {
          teamKey = preset.teamKey;
          teamName = preset.name;
          teamColor = preset.color;
          teamAvatar = preset.avatar;
        } else if (rawTeamKey === 'custom' || rawTeamKey.startsWith('custom:')) {
          const customLabel = String(msg.customTeamName || '').trim().slice(0, 18) || `${name}'s Team`;
          const slug = rawTeamKey.startsWith('custom:')
            ? rawTeamKey.slice(7).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
            : customLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          teamKey = `custom:${slug || randomHex(2)}`;
          teamName = customLabel;
          teamColor = msg.color || PLAYER_COLORS[players.size % PLAYER_COLORS.length];
          teamAvatar = avatar;
        }
      }

      const prevRef = tokensToMember.get(token);

      if (teamKey) {
        let existingTeam = Array.from(players.values()).find((p) => p.isTeam && p.teamKey === teamKey);
        if (prevRef && (!existingTeam || prevRef.podiumId !== existingTeam.id)) {
          removeMemberFromPodium(token, true);
        }
        existingTeam = Array.from(players.values()).find((p) => p.isTeam && p.teamKey === teamKey);

        if (!existingTeam) {
          if (players.size >= 8) {
            sendJson(ws, { type: 'error', message: 'Game is full (max 8 podiums/teams).' });
            return;
          }
          const seat = players.size;
          const id = `t-${randomHex(4)}`;
          existingTeam = {
            id,
            name: teamName,
            color: teamColor || PLAYER_COLORS[seat % PLAYER_COLORS.length],
            avatar: teamAvatar || '👥',
            score: 0,
            seat,
            ready: false,
            isLocal: false,
            isTeam: true,
            teamKey,
            members: [],
            connected: true,
            stats: {
              startersSolved: 0, bonusesSolved: 0, superSolved: 0,
              buzzWins: 0, buzzTotalMs: 0, closeCalls: 0, wrongGuesses: 0,
            },
          };
          players.set(id, existingTeam);
        }

        let member = existingTeam.members.find((m) => m.token === token || (prevRef && m.id === prevRef.memberId));
        if (member) {
          member.name = name;
          member.avatar = avatar;
          member.connected = true;
        } else {
          if (existingTeam.members.length >= 8) {
            sendJson(ws, { type: 'error', message: `${existingTeam.name} is full (max 8 players per team).` });
            return;
          }
          member = {
            id: `m-${randomHex(4)}`,
            token,
            name,
            avatar,
            connected: true,
            ready: false,
          };
          existingTeam.members.push(member);
        }

        existingTeam.connected = true;
        existingTeam.ready = existingTeam.members.length > 0 && existingTeam.members.every((m) => m.ready);
        tokensToMember.set(token, { podiumId: existingTeam.id, memberId: member.id });
        ws.playerId = existingTeam.id;
        ws.memberId = member.id;
        sendJson(ws, {
          type: 'joined',
          playerId: existingTeam.id,
          memberId: member.id,
          token,
          profile: { name: member.name, color: existingTeam.color, avatar: member.avatar, teamName: existingTeam.name, isTeam: true },
        });
        broadcastEvent('sound', { name: 'tile' });
        broadcastState();
        return;
      }

      if (prevRef && players.has(prevRef.podiumId) && !players.get(prevRef.podiumId).isTeam) {
        const p = players.get(prevRef.podiumId);
        p.name = name;
        if (msg.color) p.color = String(msg.color);
        if (msg.avatar) p.avatar = String(msg.avatar);
        p.connected = true;
        const m = p.members?.[0];
        if (m) {
          m.name = name;
          m.avatar = p.avatar;
          m.connected = true;
          ws.memberId = m.id;
        }
        ws.playerId = p.id;
        sendJson(ws, {
          type: 'joined',
          playerId: p.id,
          memberId: ws.memberId,
          token,
          profile: { name: p.name, color: p.color, avatar: p.avatar, teamName: p.name, isTeam: false },
        });
        broadcastState();
        return;
      }

      if (prevRef) {
        removeMemberFromPodium(token, true);
      }

      if (players.size >= 8) {
        sendJson(ws, { type: 'error', message: 'Game is full (max 8 players/teams).' });
        return;
      }

      const seat = players.size;
      const id = `p-${randomHex(4)}`;
      const memberId = `m-${randomHex(4)}`;
      const player = {
        id,
        name,
        color: msg.color || PLAYER_COLORS[seat % PLAYER_COLORS.length],
        avatar: msg.avatar || PLAYER_AVATARS[seat % PLAYER_AVATARS.length],
        score: 0,
        seat,
        ready: false,
        isLocal: false,
        isTeam: false,
        teamKey: null,
        members: [{ id: memberId, token, name, avatar: msg.avatar || PLAYER_AVATARS[seat % PLAYER_AVATARS.length], connected: true, ready: false }],
        connected: true,
        stats: {
          startersSolved: 0, bonusesSolved: 0, superSolved: 0,
          buzzWins: 0, buzzTotalMs: 0, closeCalls: 0, wrongGuesses: 0,
        },
      };
      players.set(id, player);
      tokensToMember.set(token, { podiumId: id, memberId });
      ws.playerId = id;
      ws.memberId = memberId;
      sendJson(ws, {
        type: 'joined',
        playerId: id,
        memberId,
        token,
        profile: { name: player.name, color: player.color, avatar: player.avatar, teamName: player.name, isTeam: false },
      });
      broadcastEvent('sound', { name: 'tile' });
      broadcastState();
      return;
    }

    if (type === 'leave_team') {
      if (game.phase !== 'LOBBY') return;
      const token = ws.playerToken || msg.token;
      if (token) {
        removeMemberFromPodium(token, true);
      }
      ws.playerId = null;
      ws.memberId = null;
      sendJson(ws, { type: 'left_team' });
      broadcastState();
      return;
    }

    if (type === 'add_local_player') {
      if (players.size >= 8) return;
      const seat = players.size;
      const id = `local-${randomHex(3)}`;
      const label = String(msg.name || `Couch ${seat + 1}`).trim().slice(0, 18);
      players.set(id, {
        id,
        name: label,
        color: PLAYER_COLORS[seat % PLAYER_COLORS.length],
        avatar: PLAYER_AVATARS[seat % PLAYER_AVATARS.length],
        score: 0,
        seat,
        ready: true,
        isLocal: true,
        connected: true,
        stats: {
          startersSolved: 0, bonusesSolved: 0, superSolved: 0,
          buzzWins: 0, buzzTotalMs: 0, closeCalls: 0, wrongGuesses: 0,
        },
      });
      broadcastState();
      return;
    }

    if (type === 'remove_player') {
      const targetId = String(msg.playerId || '');
      if (players.has(targetId) && game.phase === 'LOBBY') {
        players.delete(targetId);
        // Re-pack seats
        let s = 0;
        for (const p of players.values()) p.seat = s++;
        broadcastState();
      }
      return;
    }

    if (type === 'test_buzz') {
      const pid = ws.playerId || msg.playerId;
      const p = players.get(pid);
      if (!p) return;
      broadcastEvent('testBuzz', { playerId: p.id, name: p.name, avatar: p.avatar, seat: p.seat });
      return;
    }

    if (type === 'react') {
      const pid = ws.playerId;
      const p = players.get(pid);
      const emoji = ['👏', '😂', '😱', '🔥', '🎉', '😮'].includes(msg.emoji) ? msg.emoji : '👏';
      broadcastEvent('reaction', { playerId: pid || null, name: p?.name || 'Crowd', emoji });
      return;
    }

    if (type === 'toggle_ready') {
      const p = players.get(ws.playerId);
      if (!p) return;
      if (Array.isArray(p.members) && ws.memberId) {
        const m = p.members.find((x) => x.id === ws.memberId);
        if (m) m.ready = !m.ready;
        p.ready = p.members.length > 0 && p.members.every((x) => x.ready);
      } else {
        p.ready = !p.ready;
      }
      broadcastState();
      return;
    }

    if (type === 'update_settings') {
      if (!canControlProgression(ws)) return;
      const s = msg.settings || {};
      if (['quick', 'standard'].includes(s.gameLength)) game.settings.gameLength = s.gameLength;
      if (['hybrid', 'voice'].includes(s.answerMode)) game.settings.answerMode = s.answerMode;
      if (typeof s.kidsHints === 'boolean') game.settings.kidsHints = s.kidsHints;
      if (['all', 'christmas', 'easy', 'custom-mix'].includes(s.pack)) game.settings.pack = s.pack;
      if (typeof s.coopSuper === 'boolean') game.settings.coopSuper = s.coopSuper;
      broadcastState();
      return;
    }

    if (type === 'start_game') {
      if (!canControlProgression(ws)) return;
      if (players.size === 0) {
        // Friendly fallback: auto-create Player 1 if someone hits Start solo on TV
        players.set('local-solo', {
          id: 'local-solo',
          name: 'Family Team',
          color: PLAYER_COLORS[0],
          avatar: PLAYER_AVATARS[0],
          score: 0,
          seat: 0,
          ready: true,
          isLocal: true,
          connected: true,
          stats: {
            startersSolved: 0, bonusesSolved: 0, superSolved: 0,
            buzzWins: 0, buzzTotalMs: 0, closeCalls: 0, wrongGuesses: 0,
          },
        });
      }
      resetMatchAndStart();
      return;
    }

    if (type === 'back_to_lobby') {
      if (!canControlProgression(ws)) return;
      clearPhaseTimers();
      game.phase = 'LOBBY';
      game.reveal = null;
      game.banner = null;
      game.chippyMood = 'happy';
      game.chippyLine = 'Welcome back! Ready for another round of Catchphrase?';
      broadcastState();
      return;
    }

    if (type === 'buzz') {
      // Allow phone self-buzz OR TV local keyboard buzz (with playerId)
      const pid = ws.role === 'tv' || ws.role === 'host' ? (msg.playerId || ws.playerId) : ws.playerId;
      if (pid) handleBuzz(pid, ws.memberId || null);
      return;
    }

    if (type === 'submit_guess') {
      const pid = ws.role === 'tv' ? msg.playerId : ws.playerId;
      const guess = String(msg.guess || '').trim();
      if (!guess) return;

      let activePuzzle = null;
      if (game.phase === 'STARTER_BUZZED' && pid === game.buzzedPlayerId) {
        activePuzzle = game.activeStarter;
      } else if (game.phase === 'BONUS_TOSSUP_BUZZED' && pid === game.buzzedPlayerId) {
        activePuzzle = game.activeBonus;
      } else if (game.phase === 'BONUS_GUESS' && pid === game.bonusControllerId) {
        activePuzzle = game.activeBonus;
      } else if (game.phase === 'SUPER_PLAYING' && game.activeSuperCellIndex !== null) {
        if (game.settings.coopSuper || pid === game.superFinalistId) {
          activePuzzle = game.superCells[game.activeSuperCellIndex]?.puzzle;
        }
      }
      if (!activePuzzle) return;

      if (isHostControlled()) {
        // Host decides exclusively — preview the typed guess on the Host screen without auto-judging
        game.lastGuessText = guess;
        game.lastGuessResult = 'pending';
        broadcastState();
        return;
      }

      const evalRes = evaluateGuess(guess, activePuzzle.answer, activePuzzle.accepted);
      applyVerdict(evalRes.result, guess);
      return;
    }

    if (type === 'pick_bonus_tile' || type === 'stop_randomizer') {
      if (game.phase !== 'BONUS_PICK') return;
      const rawIdx = type === 'pick_bonus_tile' && Number.isInteger(Number(msg.tileIndex))
        ? Number(msg.tileIndex)
        : null;
      const closed = getClosedBonusTiles();
      const validIdx = rawIdx !== null && closed.includes(rawIdx) ? rawIdx : null;

      if (isHostControlled()) {
        if (ws.role === 'host') {
          openBonusWindow(validIdx !== null ? validIdx : game.bonusSpotlightIdx);
        } else if (type === 'stop_randomizer' && (!game.bonusControllerId || ws.playerId === game.bonusControllerId)) {
          openBonusWindow(game.bonusSpotlightIdx);
        } else if (ws.playerId === game.bonusControllerId && validIdx !== null) {
          // Player can request a window number, Host approves/opens it!
          game.bonusRequestedTile = validIdx;
          game.bonusSpotlightIdx = validIdx;
          broadcastState();
        }
        return;
      }

      if (ws.role === 'tv' || ws.role === 'host' || ws.playerId === game.bonusControllerId) {
        openBonusWindow(validIdx);
      }
      return;
    }

    if (type === 'pass_bonus') {
      if (game.phase !== 'BONUS_GUESS') return;
      if (isHostControlled()) {
        if (ws.role !== 'host') return;
      } else if (ws.role !== 'tv' && ws.role !== 'host' && ws.playerId !== game.bonusControllerId) {
        return;
      }
      setBanner('reveal', 'PASSED!', 'Windows stay open for the next clue!', 1800);
      handleBonusMissOrPass();
      return;
    }

    if (type === 'select_super_cell') {
      if (game.phase !== 'SUPER_PLAYING') return;
      const allowed = ws.role === 'host'
        || (!isHostControlled() && ws.role === 'tv')
        || game.settings.coopSuper
        || ws.playerId === game.superFinalistId;
      if (!allowed) return;
      const idx = Number(msg.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= 25) return;
      if (game.superCells[idx].status === 'solved') return;
      game.activeSuperCellIndex = idx;
      game.lastGuessText = '';
      game.lastGuessResult = null;
      broadcastEvent('sound', { name: 'tile' });
      broadcastState();
      return;
    }

    if (type === 'pass_super_cell') {
      if (game.phase !== 'SUPER_PLAYING' || game.activeSuperCellIndex === null) return;
      if (isHostControlled()) {
        if (ws.role !== 'host') return;
      } else if (ws.role !== 'tv' && ws.role !== 'host' && !game.settings.coopSuper && ws.playerId !== game.superFinalistId) {
        return;
      }
      const cell = game.superCells[game.activeSuperCellIndex];
      if (cell && cell.status !== 'solved') cell.status = 'passed';
      game.activeSuperCellIndex = null;
      game.lastGuessText = '';
      game.lastGuessResult = null;
      broadcastState();
      return;
    }

    if (type === 'start_starter_timer') {
      if (!canControlProgression(ws)) return;
      if ((game.phase === 'STARTER_PLAYING' || game.phase === 'TIEBREAKER') && !game.starterTimerRunning) {
        startStarterCountdown();
      }
      return;
    }

    if (type === 'reveal_hint') {
      if (!canControlProgression(ws)) return;
      if (game.manualHintLevel < 2) {
        game.manualHintLevel += 1;
        broadcastState();
      }
      return;
    }

    if (type === 'toggle_super_pause') {
      if (!canControlProgression(ws)) return;
      if (game.phase === 'SUPER_PLAYING') {
        game.superPaused = !game.superPaused;
        game.superLastTickAt = Date.now();
        broadcastState();
      }
      return;
    }

    if (type === 'judge') {
      const canJudge = isHostControlled()
        ? ws.role === 'host'
        : (ws.role === 'host' || ws.role === 'tv' || game.settings.answerMode === 'voice');
      if (!canJudge) return;
      const verdict = msg.verdict;
      if (['correct', 'close', 'wrong'].includes(verdict)) {
        applyVerdict(verdict, msg.guess || '');
      }
      return;
    }

    if (type === 'next' || type === 'skip') {
      if (!canControlProgression(ws)) return;
      if (game.phase === 'ROUND_INTRO') startStarter(false);
      else if (game.phase === 'STARTER_PLAYING' || game.phase === 'TIEBREAKER') {
        if (type === 'skip') {
          finishStarterUnsolved();
        } else if (!game.starterTimerRunning) {
          startStarterCountdown();
        }
      }
      else if (game.phase === 'STARTER_REVEAL') {
        clearPhaseTimers();
        if (game.reveal?.kind === 'tiebreaker') {
          if (game.reveal.winnerId) beginSuperIntro(game.reveal.winnerId, [game.reveal.winnerId]);
          else startStarter(true);
        } else {
          startBonusPick(game.reveal?.winnerId || null);
        }
      } else if (game.phase === 'BONUS_PICK') openBonusWindow(null);
      else if (game.phase === 'BONUS_GUESS') handleBonusMissOrPass();
      else if (game.phase === 'BONUS_TOSSUP') {
        if (type === 'skip' && msg.forceReveal) finishBonusUnsolved();
        else advanceAfterBonusAttempt();
      } else if (game.phase === 'BONUS_REVEAL') {
        clearPhaseTimers();
        startRoundIntro(game.roundIndex + 1);
      } else if (game.phase === 'SUPER_INTRO') {
        startSuperPlaying();
      } else if (game.phase === 'SUPER_PLAYING') {
        if (game.activeSuperCellIndex !== null) {
          const cell = game.superCells[game.activeSuperCellIndex];
          if (cell && cell.status !== 'solved') cell.status = 'passed';
          game.activeSuperCellIndex = null;
          game.lastGuessText = '';
          game.lastGuessResult = null;
          broadcastState();
        } else if (type === 'skip') {
          finishGameOver(false);
        }
      }
      return;
    }

    if (type === 'adjust_score') {
      if (!canControlProgression(ws)) return;
      const p = players.get(String(msg.playerId || ''));
      if (p) {
        p.score = Math.max(0, p.score + (Number(msg.delta) || 0));
        broadcastState();
      }
    }
  }


  // Register virtual TV client so the TV screen always gets role='tv' state updates.
  const tvClient = getOrCreateClient('__tv__', 'tv');

  // Periodically expire silent Host/player heartbeats (>25s without ping)
  const heartbeatSweep = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [cid, c] of clientMap.entries()) {
      if (cid === '__tv__') continue;
      if (now - (c.lastSeen || 0) > 25000) {
        if (c.role === 'host') {
          c.readyState = 0;
          clients.delete(c);
          clientMap.delete(cid);
          changed = true;
        }
      }
    }
    if (changed) broadcastState();
  }, 8000);

  return {
    sendFromClient(clientId, msg) {
      if (msg && msg.type === 'ping') {
        const c = clientMap.get(clientId);
        if (c) c.lastSeen = Date.now();
        return;
      }
      if (msg && msg.type === 'leave_session') {
        disconnectClient(clientId);
        return;
      }
      const c = getOrCreateClient(clientId, msg?.role || 'player');
      handleMessage(c, JSON.stringify(msg));
    },
    sendFromTv(msg) {
      handleMessage(tvClient, JSON.stringify(msg));
    },
    getStateForRole(role = 'tv', playerId = null, memberId = null) {
      return buildStateForRole(role, playerId, memberId);
    },
    getCustomPuzzles() {
      return [...customPuzzles];
    },
    saveCustomPuzzle(body) {
      const sanitized = sanitizeCustomPuzzle(body);
      const idx = customPuzzles.findIndex((p) => p.id === sanitized.id);
      if (idx >= 0) customPuzzles[idx] = sanitized;
      else customPuzzles.push(sanitized);
      saveCustomPuzzles(customPuzzles);
      broadcastState();
      return sanitized;
    },
    deleteCustomPuzzle(id) {
      customPuzzles = customPuzzles.filter((p) => p.id !== id);
      saveCustomPuzzles(customPuzzles);
      broadcastState();
    },
    destroy() {
      clearPhaseTimers();
      clearInterval(heartbeatSweep);
    },
  };
}
