import QRCode from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm';
import { gameshowAudio } from './audio.js';
import {
  STAGE_W,
  STAGE_H,
  drawChippy,
  renderPuzzleScene,
  renderBonusGridOverlay,
} from './puzzleRenderer.js';
import { createCatchphraseEngine } from './engine.js';
import { joinRealtimeRoom, generateRoomCode, normalizeRoomCode } from './realtime.js';

const $ = (id) => document.getElementById(id);

const stageCanvas = $('stageCanvas');
const stageCtx = stageCanvas.getContext('2d');
const screenFrame = document.querySelector('.screen-frame');
const chippyCanvas = $('chippyCanvas');
const chippyCtx = chippyCanvas.getContext('2d');
const builderCanvas = $('builderPreviewCanvas');
const builderCtx = builderCanvas.getContext('2d');

let ws = null;
let state = null;
let stateReceivedAt = performance.now();
let serverOffsetMs = 0;
let lastFlashIds = new Map();
let customDraft = {
  answer: '',
  accepted: '',
  hint: '',
  theme: 'studio',
  items: [
    { kind: 'emoji', content: '😄', x: 480, y: 200, size: 120, color: '#ffd94d', motion: 'bounce' },
    { kind: 'text', content: 'WORD', x: 480, y: 365, size: 78, color: '#ffd94d', motion: 'pulse' },
  ],
};

// ---------------- Audio unlock & mute ----------------
document.addEventListener('pointerdown', () => gameshowAudio.unlock(), { once: true });
$('soundBtn').addEventListener('click', () => {
  gameshowAudio.unlock();
  const next = !gameshowAudio.isMuted();
  gameshowAudio.setMuted(next);
  $('soundBtn').textContent = next ? '🔇 Muted' : '🔊 Sound On';
});

// ---------------- Fullscreen Controls ----------------
function getFullscreenEl() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function updateFullscreenButtons() {
  const fsEl = getFullscreenEl();
  const appFs = fsEl === document.documentElement;
  const stageFs = fsEl === screenFrame || screenFrame.classList.contains('stage-maximized');
  const fsBtn = $('fullscreenBtn');
  if (fsBtn) fsBtn.textContent = appFs ? '⤡ Exit Fullscreen' : '⛶ Fullscreen';
  const stageBtn = $('stageFsBtn');
  if (stageBtn) stageBtn.textContent = stageFs ? '⤡ Exit Fullscreen' : '⛶ Fullscreen Board';
}

async function toggleAppFullscreen() {
  gameshowAudio.unlock();
  if (getFullscreenEl()) {
    try {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) await exit.call(document);
    } catch {}
    updateFullscreenButtons();
    return;
  }
  screenFrame.classList.remove('stage-maximized');
  try {
    const req = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
    if (req) {
      await Promise.race([
        Promise.resolve(req.call(document.documentElement)),
        new Promise((r) => setTimeout(r, 250)),
      ]);
    }
  } catch (err) {
    console.warn('App fullscreen unavailable:', err);
  }
  updateFullscreenButtons();
}

async function toggleStageFullscreen() {
  gameshowAudio.unlock();
  if (screenFrame.classList.contains('stage-maximized')) {
    screenFrame.classList.remove('stage-maximized');
    updateFullscreenButtons();
    return;
  }
  const fsEl = getFullscreenEl();
  if (fsEl === screenFrame) {
    try {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) await exit.call(document);
    } catch {}
    updateFullscreenButtons();
    return;
  }
  try {
    const req = screenFrame.requestFullscreen || screenFrame.webkitRequestFullscreen;
    if (req) {
      await Promise.race([
        Promise.resolve(req.call(screenFrame)),
        new Promise((r) => setTimeout(r, 250)),
      ]);
      if (getFullscreenEl() === screenFrame) {
        updateFullscreenButtons();
        return;
      }
    }
  } catch {
    // Fallback to fixed viewport maximize below
  }
  screenFrame.classList.add('stage-maximized');
  updateFullscreenButtons();
}

$('fullscreenBtn').addEventListener('click', toggleAppFullscreen);
$('stageFsBtn').addEventListener('click', toggleStageFullscreen);
stageCanvas.addEventListener('dblclick', toggleStageFullscreen);
document.addEventListener('fullscreenchange', updateFullscreenButtons);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtons);

document.querySelectorAll('[data-fs-act]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.fsAct;
    if (act === 'correct' || act === 'close' || act === 'wrong') {
      send({ type: 'judge', verdict: act });
    } else if (act === 'stop') {
      send({ type: 'stop_randomizer' });
    } else if (act === 'next') {
      send({ type: 'next' });
    }
  });
});

// ---------------- Network & QR setup ----------------
// ---------------- Serverless Room & Supabase Realtime Engine ----------------
const urlParams = new URLSearchParams(location.search);
let roomCode = normalizeRoomCode(urlParams.get('room') || sessionStorage.getItem('cp_room') || '');
if (!roomCode) {
  roomCode = generateRoomCode(4);
}
sessionStorage.setItem('cp_room', roomCode);

function buildJoinUrl(extraQuery = '') {
  const baseDir = location.pathname.endsWith('/')
    ? location.pathname
    : location.pathname.replace(/\/[^/]*$/, '/');
  return `${location.origin}${baseDir}play.html?room=${encodeURIComponent(roomCode)}${extraQuery}`;
}

async function renderRoomQr() {
  const joinUrl = buildJoinUrl();
  const badge = $('roomCodeBadge');
  if (badge) badge.textContent = `ROOM: ${roomCode}`;
  $('joinUrlText').textContent = joinUrl;
  try {
    const dataUrl = await QRCode.toDataURL(joinUrl, {
      margin: 1,
      width: 240,
      color: { dark: '#0b1026', light: '#ffffff' },
    });
    $('qrImage').src = dataUrl;
  } catch (err) {
    console.warn('QR render error', err);
  }
}
renderRoomQr();

$('copyHostLinkBtn')?.addEventListener('click', async () => {
  const hostUrl = buildJoinUrl('&role=host');
  try {
    await navigator.clipboard.writeText(hostUrl);
    $('copyHostLinkBtn').textContent = '✅ Copied!';
    setTimeout(() => { $('copyHostLinkBtn').textContent = '📋 Copy Host Link'; }, 2000);
  } catch {
    prompt('Copy this Host MC link:', hostUrl);
  }
});

let room = null;
function applyLocalState(msg) {
  state = msg;
  stateReceivedAt = performance.now();
  serverOffsetMs = msg.serverTime - Date.now();
  renderUI();
}

const engine = createCatchphraseEngine({
  onSendDirect(targetId, obj) {
    if (targetId === '__tv__') {
      if (obj.type === 'state') applyLocalState(obj);
      else if (obj.type === 'event') handleEvent(obj);
      return;
    }
    room?.sendDirect(targetId, obj);
  },
  onBroadcastState(targetId, obj) {
    if (targetId === '__tv__') {
      applyLocalState(obj);
      return;
    }
    room?.sendState(targetId, obj);
  },
  onBroadcastEvent(ev) {
    handleEvent(ev);
    room?.sendEvent(ev);
  },
});

room = joinRealtimeRoom(roomCode, {
  onCommand(fromClientId, msg) {
    engine.sendFromClient(fromClientId, msg);
  },
  onStatus(status) {
    if (status === 'SUBSCRIBED') {
      console.log(`Catchphrase room ${roomCode} live on Supabase Realtime`);
    }
  },
});

// Initialize TV UI immediately with local engine state
applyLocalState(engine.getStateForRole('tv'));

function send(obj) {
  engine.sendFromTv(obj);
}

window.addEventListener('beforeunload', () => {
  try { engine.destroy(); } catch {}
  try { room?.close(); } catch {}
});

function handleEvent(ev) {
  const payload = ev.data || ev;
  if (ev.event === 'sound') {
    if (payload.name === 'intro') gameshowAudio.playIntroFanfare();
    else if (payload.name === 'buzz') gameshowAudio.playBuzzIn(payload.seat || 0);
    else if (payload.name === 'blip') gameshowAudio.playRandomizerBlip(payload.step || 0);
    else if (payload.name === 'tile') gameshowAudio.playTileReveal();
    else if (payload.name === 'correct') gameshowAudio.playCorrect();
    else if (payload.name === 'bonus') gameshowAudio.playBonusJackpot();
    else if (payload.name === 'close') gameshowAudio.playCloseMiss();
    else if (payload.name === 'wrong') gameshowAudio.playWrong();
    else if (payload.name === 'superWin') gameshowAudio.playSuperWin();
  } else if (ev.event === 'testBuzz') {
    gameshowAudio.playBuzzIn(payload.seat || 0);
    lastFlashIds.set(payload.playerId, Date.now() + 900);
    renderLobbyPlayers();
  } else if (ev.event === 'reaction') {
    spawnReaction(payload.emoji || '👏');
  }
}

function spawnReaction(emoji) {
  const el = document.createElement('div');
  el.className = 'float-reaction';
  el.textContent = emoji;
  el.style.left = `${12 + Math.random() * 76}%`;
  $('reactionLayer').appendChild(el);
  setTimeout(() => el.remove(), 2300);
}

// ---------------- Lobby Controls ----------------
document.querySelectorAll('.seg-group').forEach((grp) => {
  grp.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    const key = grp.dataset.setting;
    const val = btn.dataset.val;
    send({ type: 'update_settings', settings: { [key]: val } });
  });
});

$('kidsHintsCheck').addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { kidsHints: e.target.checked } });
});
$('coopSuperCheck').addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { coopSuper: e.target.checked } });
});

$('addLocalBtn').addEventListener('click', () => send({ type: 'add_local_player' }));
$('startShowBtn').addEventListener('click', () => {
  gameshowAudio.unlock();
  send({ type: 'start_game' });
});
$('lobbyResetBtn').addEventListener('click', () => send({ type: 'back_to_lobby' }));
$('playAgainBtn').addEventListener('click', () => send({ type: 'start_game' }));
$('backLobbyBtn').addEventListener('click', () => send({ type: 'back_to_lobby' }));

// Couch Bar Controls
$('judgeCorrectBtn').addEventListener('click', () => send({ type: 'judge', verdict: 'correct' }));
$('judgeCloseBtn').addEventListener('click', () => send({ type: 'judge', verdict: 'close' }));
$('judgeWrongBtn').addEventListener('click', () => send({ type: 'judge', verdict: 'wrong' }));
$('stopRandBtn').addEventListener('click', () => send({ type: 'stop_randomizer' }));
$('nextBtn').addEventListener('click', () => send({ type: 'next' }));

// Keyboard Shortcuts for Couch Play
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape' && screenFrame.classList.contains('stage-maximized')) {
    screenFrame.classList.remove('stage-maximized');
    updateFullscreenButtons();
    return;
  }
  if (k === 'f') {
    toggleAppFullscreen();
    return;
  }
  if (k === 'v' && state && state.phase !== 'LOBBY' && state.phase !== 'GAME_OVER') {
    toggleStageFullscreen();
    return;
  }
  if (!state) return;
  if (state.phase === 'BONUS_PICK' && !state.hasHost) {
    if (/^[1-9]$/.test(k)) {
      send({ type: 'pick_bonus_tile', tileIndex: Number(k) - 1 });
      return;
    }
    if (k === ' ') {
      e.preventDefault();
      send({ type: 'pick_bonus_tile', tileIndex: 'random' });
      return;
    }
  }
  if (['1', '2', '3', '4'].includes(k)) {
    const idx = Number(k) - 1;
    const target = state.players[idx];
    if (target) send({ type: 'buzz', playerId: target.id });
    return;
  }
  // When a Show Host is connected, ignore TV progression/judging shortcuts
  if (state.hasHost) return;
  if (k === ' ') {
    e.preventDefault();
    if (state.phase === 'BONUS_PICK') send({ type: 'pick_bonus_tile', tileIndex: 'random' });
  } else if (k === 'c') send({ type: 'judge', verdict: 'correct' });
  else if (k === 'g') send({ type: 'judge', verdict: 'close' });
  else if (k === 'x') send({ type: 'judge', verdict: 'wrong' });
  else if (k === 'n') send({ type: 'next' });
});

// Direct click on 3x3 Bonus Windows on TV (when no Host Phone is connected)
stageCanvas.addEventListener('click', (e) => {
  if (!state || state.phase !== 'BONUS_PICK' || state.hasHost) return;
  const rect = stageCanvas.getBoundingClientRect();
  const col = Math.min(2, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * 3)));
  const row = Math.min(2, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * 3)));
  send({ type: 'pick_bonus_tile', tileIndex: row * 3 + col });
});

// ---------------- UI Rendering ----------------
function renderLobbyPlayers() {
  if (!state) return;
  const grid = $('lobbyPlayerGrid');
  const hasTeams = state.players.some((p) => p.isTeam);
  const totalMembers = state.players.reduce((sum, p) => sum + (p.members?.length || 1), 0);
  $('playerCount').textContent = hasTeams
    ? `${state.players.length} ${state.players.length === 1 ? 'Podium' : 'Podiums'} • ${totalMembers} ${totalMembers === 1 ? 'Player' : 'Players'}`
    : `${state.players.length}/8`;
  if (state.players.length === 0) {
    grid.innerHTML = `<div class="empty-players">
      <p>📱 Scan the QR code from your phones to join!</p>
      <p class="small">Or add couch keyboard players below (buzz with keys 1–4).</p>
    </div>`;
    return;
  }
  const now = Date.now();
  grid.innerHTML = state.players
    .map((p, i) => {
      const flashing = (lastFlashIds.get(p.id) || 0) > now ? 'flash' : '';
      const roleTag = p.isLocal ? `Key ${i + 1}` : p.isTeam ? `${p.members?.length || 0} in Co-op` : p.connected ? 'Phone Connected' : 'Reconnecting…';
      const membersHtml = p.isTeam && Array.isArray(p.members) && p.members.length > 0
        ? `<div class="team-members-list">${p.members.map((m) => `<span class="tm-pill">${m.avatar} ${escapeHtml(m.name)}${m.ready ? ' ✓' : ''}</span>`).join('')}</div>`
        : '';
      return `<div class="player-chip ${flashing}" style="--p-color:${p.color}">
        <button class="pc-remove" data-remove="${p.id}" title="Remove">×</button>
        <div class="pc-avatar">${p.avatar}</div>
        <div class="pc-name">${escapeHtml(p.name)}</div>
        <div class="pc-meta">${roleTag}${!p.isTeam && p.ready ? ' • ✅ Ready' : p.isTeam && p.ready ? ' • All Ready!' : ''}</div>
        ${membersHtml}
      </div>`;
    })
    .join('');

  grid.querySelectorAll('.pc-remove').forEach((btn) => {
    btn.addEventListener('click', () => send({ type: 'remove_player', playerId: btn.dataset.remove }));
  });
}

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderUI() {
  if (!state) return;
  const p = state.phase;
  const inLobby = p === 'LOBBY';
  const inGameOver = p === 'GAME_OVER';
  const inStage = !inLobby && !inGameOver;

  const hostActive = Boolean(state.hasHost);
  $('lobbyView').classList.toggle('hidden', !inLobby);
  $('stageView').classList.toggle('hidden', !inStage);
  $('gameOverView').classList.toggle('hidden', !inGameOver);
  $('roundHud').classList.toggle('hidden', !inStage);
  $('lobbyResetBtn').classList.toggle('hidden', inLobby || hostActive);
  $('couchBar').classList.toggle('hidden', !inStage || hostActive);
  const fsActs = document.querySelector('#stageFsHud .fs-hud-actions');
  if (fsActs) fsActs.classList.toggle('hidden', hostActive);
  document.querySelector('.lobby-settings')?.classList.toggle('host-locked', hostActive);
  $('startShowBtn')?.classList.toggle('hidden', hostActive);
  $('tvHostLobbyNote')?.classList.toggle('hidden', !hostActive);
  $('playAgainBtn')?.classList.toggle('hidden', hostActive);
  $('backLobbyBtn')?.classList.toggle('hidden', hostActive);
  $('tvHostGameOverNote')?.classList.toggle('hidden', !hostActive);

  // Sync lobby settings UI
  document.querySelectorAll('.seg-group').forEach((grp) => {
    const key = grp.dataset.setting;
    grp.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', state.settings[key] === btn.dataset.val);
    });
  });
  const allPackBtn = document.querySelector('.seg-group[data-setting="pack"] button[data-val="all"]');
  if (allPackBtn) {
    allPackBtn.textContent = `All (${state.builtinPuzzleCount || 162})`;
  }
  const xmasPackBtn = document.querySelector('.seg-group[data-setting="pack"] button[data-val="christmas"]');
  if (xmasPackBtn) {
    xmasPackBtn.textContent = `🎄 Xmas (${state.christmasPuzzleCount || 42})`;
  }
  $('kidsHintsCheck').checked = Boolean(state.settings.kidsHints);
  $('coopSuperCheck').checked = Boolean(state.settings.coopSuper);
  const hostPill = $('hostStatusPill');
  hostPill.textContent = state.hasHost ? '🎤 Host Phone Connected' : 'No Host Phone — Auto Judge ON';
  hostPill.classList.toggle('live', Boolean(state.hasHost));

  if (inLobby) {
    renderLobbyPlayers();
    return;
  }

  if (inGameOver) {
    renderGameOver();
    return;
  }

  // HUD
  const isSuper = p === 'SUPER_INTRO' || p === 'SUPER_PLAYING';
  const openCount = state.bonus?.revealedTiles?.length || 0;
  $('hudRound').textContent = isSuper ? 'FINALE' : `ROUND ${state.round} / ${state.totalRounds}`;
  const phaseNames = {
    ROUND_INTRO: 'ROUND INTRO',
    STARTER_PLAYING: `CATCHPHRASE #${state.starterNumber} • ${openCount}/9 OPEN`,
    STARTER_BUZZED: 'BUZZED IN!',
    STARTER_REVEAL: 'ANSWER REVEAL',
    BONUS_PICK: `STOP THE BOARD! (${openCount}/9 OPEN)`,
    BONUS_GUESS: `FINAL BOARD • ${openCount}/9 OPEN`,
    BONUS_TOSSUP: `OPEN BUZZ • ${openCount}/9 OPEN`,
    BONUS_TOSSUP_BUZZED: 'FINAL BUZZ!',
    BONUS_REVEAL: 'FINAL REVEAL',
    TIEBREAKER: 'TIEBREAKER!',
    SUPER_INTRO: 'SUPER CATCHPHRASE',
    SUPER_PLAYING: 'SUPER CATCHPHRASE',
  };
  $('hudPhase').textContent = phaseNames[p] || p;
  const isBonus = p.startsWith('BONUS_');
  $('hudWorth').textContent = isSuper
    ? 'JACKPOT: 2,500 / 5,000'
    : `${isBonus ? state.roundPoints.bonus : state.roundPoints.starter} PTS`;

  // Chippy line & last guess
  $('chippyBubble').textContent = state.chippyLine || 'Say what you see!';
  if (state.lastGuessText) {
    $('lastGuessBox').classList.remove('hidden');
    $('lastGuessText').textContent = `"${state.lastGuessText}"`;
  } else {
    $('lastGuessBox').classList.add('hidden');
  }

  // Title cover curtain: hides the Catchphrase until Host starts the question & timer
  const awaitingHostReveal =
    p === 'ROUND_INTRO' ||
    ((p === 'STARTER_PLAYING' || p === 'TIEBREAKER') &&
      Boolean(state.hasHost) &&
      state.starterTimer &&
      !state.starterTimer.running &&
      (state.starterTimer.elapsedMs || 0) === 0);
  const titleCoverEl = $('titleCover');
  if (titleCoverEl) {
    titleCoverEl.classList.toggle('hidden', !awaitingHostReveal);
    if (awaitingHostReveal) {
      const basePts = state.starterTimer?.basePoints || state.roundPoints?.starter || 100;
      $('titleCoverMeta').textContent = p === 'TIEBREAKER'
        ? `TIEBREAKER • ${basePts} PTS • 20s CLOCK`
        : `ROUND ${state.round} • CATCHPHRASE #${state.starterNumber} • ${basePts} PTS`;
      $('titleCoverStatus').textContent = p === 'ROUND_INTRO'
        ? '🎬 Get ready to say what you see!'
        : '🎤 Waiting for Host to reveal & start 20s timer…';
    }
  }

  // Clue bar (hide spoilers while title curtain is covering the screen)
  $('clueCategory').textContent = awaitingHostReveal
    ? 'GET READY'
    : (state.activePuzzle?.category || (isSuper ? 'PICK A LETTER A–Y' : 'GET READY'));
  $('cluePattern').textContent = awaitingHostReveal ? '' : (state.activePuzzle?.wordPattern || '');
  $('clueHint').textContent = (!awaitingHostReveal && state.activePuzzle?.hint) ? `💡 Hint: ${state.activePuzzle.hint}` : '';

  // Mirror compact status into Fullscreen Stage HUD
  $('fsHudPhase').textContent = awaitingHostReveal ? 'CATCHPHRASE' : (phaseNames[p] || p);
  $('fsHudPattern').textContent = awaitingHostReveal ? '' : (state.activePuzzle?.wordPattern || '');
  const buzzedPlayer = state.players.find((pl) => pl.id === state.buzzedPlayerId);
  const fsBuzzed = $('fsHudBuzzed');
  if (buzzedPlayer) {
    fsBuzzed.classList.remove('hidden');
    fsBuzzed.textContent = `🔔 ${buzzedPlayer.avatar} ${buzzedPlayer.name}`;
  } else {
    fsBuzzed.classList.add('hidden');
  }

  // Stage banner
  const banner = $('stageBanner');
  if (state.banner && state.banner.expiresAt > Date.now() + serverOffsetMs) {
    banner.className = `stage-banner ${state.banner.kind || ''}`;
    $('bannerTitle').textContent = state.banner.title;
    $('bannerSubtitle').textContent = state.banner.subtitle || '';
  } else {
    banner.classList.add('hidden');
  }

  // Photo-finish toast
  const pf = $('photoFinishToast');
  if (state.secondBuzz) {
    pf.classList.remove('hidden');
    pf.textContent = `📸 Photo Finish! ${state.secondBuzz.playerName} missed by ${state.secondBuzz.deltaMs}ms`;
  } else {
    pf.classList.add('hidden');
  }

  // Reveal card
  const rc = $('revealCard');
  if (state.reveal) {
    rc.classList.remove('hidden');
    $('revealLabel').textContent = state.reveal.winnerName
      ? `${state.reveal.winnerName.toUpperCase()} (+${state.reveal.pointsAwarded} PTS)`
      : 'ANSWER REVEAL';
    $('revealAnswer').textContent = state.reveal.answer;
    $('revealExplain').textContent = state.reveal.explain || '';
  } else {
    rc.classList.add('hidden');
  }

  // Super 5x5 grid overlay (only visible when no cell is actively open)
  const showSuperGrid = p === 'SUPER_PLAYING' && state.superGame.activeCellIndex === null;
  $('superGridOverlay').classList.toggle('hidden', !showSuperGrid);
  if (showSuperGrid) {
    const fin = state.players.find((pl) => pl.id === state.superGame.finalistId);
    $('superFinalistTag').textContent = state.settings.coopSuper
      ? 'FAMILY CO-OP FINALE'
      : `${fin?.name?.toUpperCase() || 'FINALIST'} — SUPER CATCHPHRASE`;
    const cellsEl = $('superGridCells');
    const winSet = new Set(state.superGame.winningLine || []);
    cellsEl.innerHTML = state.superGame.cells
      .map((c) => {
        const cls = [
          'sg-cell',
          c.index === 12 ? 'center' : '',
          c.status === 'solved' ? 'solved' : '',
          c.status === 'passed' ? 'passed' : '',
          winSet.has(c.index) ? 'win-line' : '',
        ].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-idx="${c.index}">${c.index === 12 && c.status === 'closed' ? '★ M' : c.status === 'solved' ? '✓' : c.letter}</button>`;
      })
      .join('');
    cellsEl.querySelectorAll('.sg-cell').forEach((btn) => {
      btn.addEventListener('click', () => send({ type: 'select_super_cell', index: Number(btn.dataset.idx) }));
    });
  }

  // Podium strip
  $('podiumStrip').innerHTML = state.players
    .map((pl, idx) => {
      const cls = [
        'podium',
        pl.buzzed ? 'buzzed' : '',
        pl.lockedOut ? 'locked' : '',
      ].filter(Boolean).join(' ');
      const membersLine = pl.isTeam && Array.isArray(pl.members) && pl.members.length > 0
        ? `<div class="pod-members">${pl.members.map((m) => `${m.avatar} ${escapeHtml(m.name)}`).join(' • ')}</div>`
        : '';
      return `<div class="${cls}" style="--p-color:${pl.color}">
        <span class="pod-avatar">${pl.avatar}</span>
        <div class="pod-info">
          <div class="pod-name">${escapeHtml(pl.name)}</div>
          ${membersLine}
          <div class="pod-score">${pl.score.toLocaleString()}</div>
          <div class="pod-key">${pl.isLocal ? `KEY ${idx + 1}` : pl.lockedOut ? 'LOCKED OUT' : pl.buzzed ? 'BUZZED!' : 'READY'}</div>
        </div>
      </div>`;
    })
    .join('');
}

function renderGameOver() {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const top = sorted[0];
  $('gameOverTag').textContent = state.superGame.won ? '🏆 SUPER CATCHPHRASE CHAMPION!' : 'SHOW COMPLETE!';
  $('gameOverHeading').textContent = top ? `${top.avatar} ${top.name} Wins!` : 'Great Game!';
  $('gameOverSub').textContent = state.superGame.won
    ? `Five in a row${state.superGame.centerBonus ? ' THROUGH CENTER STAR M (2× JACKPOT!)' : ''} for +${state.superGame.jackpot.toLocaleString()} PTS!`
    : 'Awesome family showdown! Click Play Again for fresh puzzles.';

  $('finalStandings').innerHTML = sorted
    .map((p, i) => {
      const roster = p.isTeam && p.members?.length
        ? ` <span class="standing-members">(${p.members.map((m) => `${m.avatar} ${escapeHtml(m.name)}`).join(', ')})</span>`
        : '';
      return `<div class="standing-row ${i === 0 ? 'winner' : ''}">
        <span>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`} ${p.avatar} ${escapeHtml(p.name)}${roster}</span>
        <span>${p.score.toLocaleString()} PTS</span>
      </div>`;
    })
    .join('');

  $('superlativesRow').innerHTML = (state.superlatives || [])
    .map((s) => `<div class="sup-badge"><strong>${escapeHtml(s.title)}</strong><br/>${escapeHtml(s.winner)} • ${escapeHtml(s.detail)}</div>`)
    .join('');
}

// ---------------- 60fps Canvas Loop ----------------
let lastTickSec = -1;
function computeLocalStarterStatus(nowServer) {
  const st = state?.starterTimer;
  if (!st || !st.maxMs) return null;
  const elapsedExtra = st.running ? Math.max(0, nowServer - (state.serverTime || nowServer)) : 0;
  const elapsedMs = Math.min(st.maxMs, (st.elapsedMs || 0) + elapsedExtra);
  const remMs = Math.max(0, st.maxMs - elapsedMs);
  const base = st.basePoints || 100;
  let pts = base;
  if (elapsedMs > (st.fullPtsMs || 5000)) {
    const decayWin = Math.max(1, st.maxMs - (st.fullPtsMs || 5000));
    const prog = Math.min(1, (elapsedMs - (st.fullPtsMs || 5000)) / decayWin);
    pts = Math.max(5, Math.round((base * (1 - prog * 0.8)) / 5) * 5);
  }
  return {
    running: Boolean(st.running),
    elapsedMs,
    remMs,
    maxMs: st.maxMs,
    fullPtsMs: st.fullPtsMs || 5000,
    pts,
    base,
  };
}

function frameLoop(nowMs) {
  const t = nowMs / 1000;

  // Chippy stage-right mascot
  chippyCtx.clearRect(0, 0, chippyCanvas.width, chippyCanvas.height);
  drawChippy(chippyCtx, 110, 130, {
    scale: 0.92,
    mood: state?.chippyMood || 'happy',
    t,
  });

  // Main stage canvas
  if (state && state.phase !== 'LOBBY' && state.phase !== 'GAME_OVER') {
    const p = state.phase;
    const isBonus = p.startsWith('BONUS_');
    const isStarter = p.startsWith('STARTER_') || p === 'TIEBREAKER';

    let revealProg = 1;
    if (p === 'STARTER_PLAYING' || p === 'TIEBREAKER') {
      const liveElapsed = (state.clueElapsedMs || 0) + Math.max(0, nowMs - stateReceivedAt);
      revealProg = Math.min(1, 0.25 + liveElapsed / 2200);
    } else if (p === 'STARTER_BUZZED') {
      revealProg = Math.min(1, 0.25 + (state.clueElapsedMs || 0) / 2200);
    } else if (p === 'STARTER_REVEAL' || p === 'BONUS_REVEAL') {
      revealProg = 1;
    }

    renderPuzzleScene(stageCtx, state.activePuzzle, t, revealProg);

    if (isBonus) {
      renderBonusGridOverlay(stageCtx, {
        revealedTiles: state.bonus.revealedTiles || [],
        tileOpenTimes: state.bonus.tileOpenTimes || {},
        nowMs: Date.now() + serverOffsetMs,
        spotlightIdx: p === 'BONUS_PICK'
          ? (Number.isInteger(state.bonus.requestedTile) ? state.bonus.requestedTile : state.bonus.spotlightIdx)
          : -1,
      }, t);
    }

    // Timer fill bar & live decaying points readout
    const nowServer = Date.now() + serverOffsetMs;
    // Auto-hide expired stage banners immediately (even when no new WS state arrives)
    const bannerEl = $('stageBanner');
    if (bannerEl && !bannerEl.classList.contains('hidden')) {
      if (!state.banner || state.banner.expiresAt <= nowServer) {
        bannerEl.classList.add('hidden');
      }
    }
    let fillPct = '100%';
    const isStarterActive = p === 'STARTER_PLAYING' || p === 'STARTER_BUZZED' || p === 'TIEBREAKER';
    const hudWorthEl = $('hudWorth');
    const fsPtsEl = $('fsHudPoints');
    if (p === 'SUPER_PLAYING') {
      const sec = Math.max(0, state.superGame.timeRemainingMs / 1000);
      $('superClock').textContent = sec.toFixed(1);
      $('superClock').classList.toggle('urgent', sec < 12);
      fillPct = `${Math.min(100, (sec / 60) * 100)}%`;
      hudWorthEl.classList.remove('decay', 'urgent');
      if (fsPtsEl) fsPtsEl.classList.add('hidden');
      const whole = Math.ceil(sec);
      if (whole !== lastTickSec && whole <= 10 && whole > 0) {
        lastTickSec = whole;
        gameshowAudio.playTick(true);
      }
    } else if (isStarterActive && state.starterTimer) {
      const s = computeLocalStarterStatus(nowServer);
      if (s) {
        const sec = s.remMs / 1000;
        const inFull = s.elapsedMs <= s.fullPtsMs;
        const isUrgent = s.running && sec <= 5;
        const label = s.running
          ? `${inFull ? 'FULL ' : ''}${s.pts} PTS • ${sec.toFixed(1)}s`
          : (s.elapsedMs > 0 ? `PAUSED • ${s.pts} PTS • ${sec.toFixed(1)}s` : `${s.base} PTS • 20.0s`);
        hudWorthEl.textContent = label;
        hudWorthEl.classList.toggle('decay', !inFull && !isUrgent);
        hudWorthEl.classList.toggle('urgent', isUrgent);
        if (fsPtsEl) {
          fsPtsEl.classList.remove('hidden');
          fsPtsEl.textContent = label;
          fsPtsEl.classList.toggle('decay', !inFull && !isUrgent);
          fsPtsEl.classList.toggle('urgent', isUrgent);
        }
        fillPct = `${Math.min(100, (s.remMs / s.maxMs) * 100)}%`;
        const whole = Math.ceil(sec);
        if (s.running && p !== 'STARTER_BUZZED' && whole !== lastTickSec && whole <= 5 && whole > 0) {
          lastTickSec = whole;
          gameshowAudio.playTick(true);
        }
      }
    } else if (state.timerEndsAt > 0 && state.timerDurationMs > 0) {
      const rem = Math.max(0, state.timerEndsAt - nowServer);
      fillPct = `${Math.min(100, (rem / state.timerDurationMs) * 100)}%`;
      hudWorthEl.classList.remove('decay', 'urgent');
      if (fsPtsEl) fsPtsEl.classList.add('hidden');
      const whole = Math.ceil(rem / 1000);
      if ((p === 'STARTER_BUZZED' || p === 'BONUS_GUESS') && whole !== lastTickSec && whole <= 5 && whole > 0) {
        lastTickSec = whole;
        gameshowAudio.playTick(true);
      }
    } else {
      hudWorthEl.classList.remove('decay', 'urgent');
      if (fsPtsEl) fsPtsEl.classList.add('hidden');
    }
    $('timerFill').style.width = fillPct;
    const fsFill = $('fsTimerFill');
    if (fsFill) fsFill.style.width = fillPct;
  } else {
    renderPuzzleScene(stageCtx, { sceneKey: 'head-over-heels' }, t, 1);
  }

  // Live preview inside Custom Builder Modal
  if (!$('builderModal').classList.contains('hidden')) {
    renderPuzzleScene(builderCtx, {
      sceneKey: 'custom',
      customScene: { theme: customDraft.theme, items: customDraft.items },
    }, t, 1);
  }

  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);

// ---------------- Custom Family Puzzle Builder ----------------
$('openBuilderBtn').addEventListener('click', () => {
  $('builderModal').classList.remove('hidden');
  renderBuilderItems();
  refreshSavedCustomList();
});
$('closeBuilderBtn').addEventListener('click', () => $('builderModal').classList.add('hidden'));

$('custTheme').addEventListener('change', (e) => { customDraft.theme = e.target.value; });
$('addEmojiItemBtn').addEventListener('click', () => {
  if (customDraft.items.length >= 5) return;
  customDraft.items.push({ kind: 'emoji', content: '🎉', x: 480, y: 240, size: 110, color: '#ffd94d', motion: 'bounce' });
  renderBuilderItems();
});
$('addTextItemBtn').addEventListener('click', () => {
  if (customDraft.items.length >= 5) return;
  customDraft.items.push({ kind: 'text', content: 'TEXT', x: 480, y: 340, size: 78, color: '#ffd94d', motion: 'pulse' });
  renderBuilderItems();
});
$('addChippyItemBtn').addEventListener('click', () => {
  if (customDraft.items.length >= 5) return;
  customDraft.items.push({ kind: 'chippy', content: 'happy', x: 240, y: 310, size: 100, color: '#ffd94d', motion: 'float' });
  renderBuilderItems();
});

function renderBuilderItems() {
  const el = $('builderItems');
  el.innerHTML = customDraft.items
    .map((it, i) => `<div class="b-item-row" data-i="${i}">
      <select class="bi-kind">
        <option value="emoji" ${it.kind === 'emoji' ? 'selected' : ''}>Emoji</option>
        <option value="text" ${it.kind === 'text' ? 'selected' : ''}>Text</option>
        <option value="chippy" ${it.kind === 'chippy' ? 'selected' : ''}>Chippy</option>
      </select>
      <input class="bi-content" type="text" value="${escapeHtml(it.content)}" />
      <input class="bi-x" type="number" min="40" max="920" value="${it.x}" title="X" />
      <input class="bi-y" type="number" min="40" max="500" value="${it.y}" title="Y" />
      <select class="bi-motion">
        <option value="float" ${it.motion === 'float' ? 'selected' : ''}>Float</option>
        <option value="bounce" ${it.motion === 'bounce' ? 'selected' : ''}>Bounce</option>
        <option value="pulse" ${it.motion === 'pulse' ? 'selected' : ''}>Pulse</option>
        <option value="slide" ${it.motion === 'slide' ? 'selected' : ''}>Slide</option>
        <option value="spin" ${it.motion === 'spin' ? 'selected' : ''}>Spin</option>
        <option value="none" ${it.motion === 'none' ? 'selected' : ''}>Still</option>
      </select>
      <button type="button" class="mini-btn bi-del">×</button>
    </div>`)
    .join('');

  el.querySelectorAll('.b-item-row').forEach((row) => {
    const i = Number(row.dataset.i);
    row.querySelector('.bi-kind').addEventListener('change', (e) => { customDraft.items[i].kind = e.target.value; });
    row.querySelector('.bi-content').addEventListener('input', (e) => { customDraft.items[i].content = e.target.value; });
    row.querySelector('.bi-x').addEventListener('input', (e) => { customDraft.items[i].x = Number(e.target.value) || 480; });
    row.querySelector('.bi-y').addEventListener('input', (e) => { customDraft.items[i].y = Number(e.target.value) || 270; });
    row.querySelector('.bi-motion').addEventListener('change', (e) => { customDraft.items[i].motion = e.target.value; });
    row.querySelector('.bi-del').addEventListener('click', () => {
      customDraft.items.splice(i, 1);
      renderBuilderItems();
    });
  });
}

async function refreshSavedCustomList() {
  const list = engine.getCustomPuzzles();
  const el = $('savedCustomList');
  if (!Array.isArray(list) || list.length === 0) {
    el.innerHTML = `<div class="saved-item">No custom puzzles saved yet — create your first inside joke!</div>`;
    return;
  }
  el.innerHTML = list
    .map((p) => `<div class="saved-item">
      <span><strong>${escapeHtml(p.answer)}</strong> (${p.customScene?.items?.length || 0} items)</span>
      <button type="button" class="mini-btn del-cust" data-id="${escapeHtml(p.id)}">Delete</button>
    </div>`)
    .join('');
  el.querySelectorAll('.del-cust').forEach((btn) => {
    btn.addEventListener('click', () => {
      engine.deleteCustomPuzzle(btn.dataset.id);
      refreshSavedCustomList();
    });
  });
}

$('saveCustomBtn').addEventListener('click', () => {
  const answer = $('custAnswer').value.trim();
  if (!answer) {
    $('builderStatus').textContent = 'Enter a secret Catchphrase first!';
    return;
  }
  engine.saveCustomPuzzle({
    answer,
    accepted: $('custAccepted').value,
    hint: $('custHint').value,
    customScene: { theme: customDraft.theme, items: customDraft.items },
  });
  $('builderStatus').textContent = '✅ Saved on this device!';
  $('custAnswer').value = '';
  $('custAccepted').value = '';
  $('custHint').value = '';
  refreshSavedCustomList();
  setTimeout(() => { $('builderStatus').textContent = ''; }, 2400);
});
