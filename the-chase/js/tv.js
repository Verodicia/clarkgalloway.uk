import QRCode from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm';
import { chaseAudio } from './audio.js';
import { createChaseEngine } from './engine.js';
import { joinChaseRoom, generateRoomCode, normalizeRoomCode } from './realtime.js';

const $ = (id) => document.getElementById(id);

document.addEventListener('pointerdown', () => chaseAudio.unlock(), { once: true });

// Room Code & QR
const params = new URLSearchParams(location.search);
let roomCode = normalizeRoomCode(params.get('room') || sessionStorage.getItem('chase_room') || '');
if (!roomCode) roomCode = generateRoomCode(4);
sessionStorage.setItem('chase_room', roomCode);

function buildJoinUrl(extra = '') {
  const baseDir = location.pathname.endsWith('/')
    ? location.pathname
    : location.pathname.replace(/\/[^/]*$/, '/');
  return `${location.origin}${baseDir}play.html?room=${encodeURIComponent(roomCode)}${extra}`;
}

async function renderQr() {
  const url = buildJoinUrl();
  $('roomCodeBadge').textContent = `ROOM: ${roomCode}`;
  $('joinUrlText').textContent = url;
  try {
    $('qrImage').src = await QRCode.toDataURL(url, {
      margin: 1,
      width: 240,
      color: { dark: '#050a1c', light: '#ffffff' },
    });
  } catch (err) {
    console.warn('QR render error', err);
  }
}
renderQr();

$('copyHostBtn')?.addEventListener('click', async () => {
  const hostUrl = buildJoinUrl('&role=host');
  try {
    await navigator.clipboard.writeText(hostUrl);
    $('copyHostBtn').textContent = '✅ Copied!';
    setTimeout(() => { $('copyHostBtn').textContent = '📋 Copy Host Link'; }, 2000);
  } catch {
    prompt('Copy Host MC link:', hostUrl);
  }
});

let state = null;
let serverOffsetMs = 0;
let flashMap = new Map();
let room = null;
let lastTickSec = -1;

function applyLocalState(s) {
  state = s;
  serverOffsetMs = s.serverTime - Date.now();
  renderUI();
}

function handleEvent(ev) {
  const d = ev.data || ev;
  if (ev.event === 'sound') {
    if (d.name === 'intro') chaseAudio.playIntro();
    else if (d.name === 'buzz') chaseAudio.playBuzz();
    else if (d.name === 'correct') chaseAudio.playCorrect();
    else if (d.name === 'wrong') chaseAudio.playWrong();
    else if (d.name === 'lock') chaseAudio.playLockIn();
    else if (d.name === 'stepDown') chaseAudio.playStepDown();
    else if (d.name === 'chaserStep') chaseAudio.playChaserStep();
    else if (d.name === 'caught') chaseAudio.playCaught();
    else if (d.name === 'pushback') chaseAudio.playPushback();
    else if (d.name === 'victory') chaseAudio.playVictory();
  } else if (ev.event === 'testBuzz') {
    chaseAudio.playBuzz();
    if (d.playerId) {
      flashMap.set(d.playerId, Date.now() + 900);
      renderLobby();
    }
  }
}

const engine = createChaseEngine({
  onSendDirect(targetId, obj) {
    if (targetId === '__tv__') {
      if (obj.type === 'state') applyLocalState(obj);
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

room = joinChaseRoom(roomCode, {
  onCommand(fromClientId, msg) {
    engine.sendFromClient(fromClientId, msg);
  },
});

function send(msg) {
  engine.sendFromTv(msg);
}

applyLocalState(engine.getStateForRole('tv'));

// Top controls
$('muteBtn').addEventListener('click', () => {
  chaseAudio.setMuted(!chaseAudio.isMuted());
  $('muteBtn').textContent = chaseAudio.isMuted() ? '🔇' : '🔊';
});
$('fullscreenBtn').addEventListener('click', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
});
$('lobbyResetBtn').addEventListener('click', () => send({ type: 'back_to_lobby' }));

// Lobby settings
$('chaserSelect').addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { chaserId: e.target.value } });
});
document.querySelectorAll('.seg-group').forEach((grp) => {
  grp.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    const key = grp.dataset.setting;
    const val = key === 'cashSeconds' ? Number(btn.dataset.val) : btn.dataset.val;
    send({ type: 'update_settings', settings: { [key]: val } });
  });
});
$('quickModeCheck').addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { quickMode: e.target.checked } });
});
$('addLocalBtn').addEventListener('click', () => send({ type: 'add_local_player' }));
$('startShowBtn').addEventListener('click', () => {
  chaseAudio.unlock();
  send({ type: 'start_game' });
});
$('playAgainBtn').addEventListener('click', () => send({ type: 'start_game' }));
$('backLobbyBtn').addEventListener('click', () => send({ type: 'back_to_lobby' }));
$('tvStartCbBtn').addEventListener('click', () => send({ type: 'next' }));
$('tvCbPassBtn').addEventListener('click', () => send({ type: 'answer', choiceIndex: -1 }));
$('tvH2hNextBtn').addEventListener('click', () => send({ type: 'next' }));
$('tvStartFinalBtn').addEventListener('click', () => send({ type: 'next' }));
$('tvFinalBuzzBtn').addEventListener('click', () => send({ type: 'buzz' }));
$('tvFinalPassBtn').addEventListener('click', () => send({ type: 'answer', choiceIndex: -1 }));

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key.toLowerCase() === 'f') {
    $('fullscreenBtn').click();
  } else if (state && !state.hasHost) {
    const k = e.key.toLowerCase();
    if (k === 'a' || k === '1') send({ type: 'answer', choiceIndex: 0 });
    else if (k === 'b' || k === '2') send({ type: 'answer', choiceIndex: 1 });
    else if (k === 'c' || k === '3') send({ type: 'answer', choiceIndex: 2 });
    else if (k === 'p') send({ type: 'answer', choiceIndex: -1 });
    else if (e.code === 'Space' && state.phase === 'FINAL_TEAM') {
      e.preventDefault();
      send({ type: 'buzz' });
    }
  }
});

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtMoney(n) {
  const num = Number(n) || 0;
  return num < 0 ? `-£${Math.abs(num).toLocaleString()}` : `£${num.toLocaleString()}`;
}

function fmtMinSec(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function renderLobby() {
  if (!state) return;
  $('playerCount').textContent = `${state.players.length}/8`;
  $('hostPill').textContent = state.hasHost ? '🎤 Host Phone Connected' : 'No Host Phone';
  $('hostPill').classList.toggle('live', state.hasHost);
  $('chaserModePill').textContent = state.hasHumanChaser
    ? `🔥 Human Chaser: ${state.humanChaserName}`
    : `🤖 AI Chaser`;
  $('chaserSelect').value = state.settings.chaserId;
  $('quickModeCheck').checked = Boolean(state.settings.quickMode);
  document.querySelectorAll('.seg-group').forEach((grp) => {
    const key = grp.dataset.setting;
    grp.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', String(state.settings[key]) === String(b.dataset.val));
    });
  });
  document.querySelector('.settings-panel')?.classList.toggle('host-locked', state.hasHost);
  $('startShowBtn').classList.toggle('hidden', state.hasHost);
  $('tvHostNote').classList.toggle('hidden', !state.hasHost);

  const grid = $('lobbyTeamGrid');
  if (state.players.length === 0) {
    grid.innerHTML = `<div class="empty-msg">📱 Scan the QR code on phones to join the team, or add a couch player below!</div>`;
    return;
  }
  const now = Date.now();
  grid.innerHTML = state.players
    .map((p) => {
      const flash = (flashMap.get(p.id) || 0) > now ? 'buzz-flash' : '';
      return `<div class="player-card ${flash}" style="border-color:${p.color}">
        <span class="pc-av">${p.avatar}</span>
        <div>
          <div class="pc-name">${escapeHtml(p.name)}</div>
          <div class="pc-sub ${p.ready ? 'ready' : ''}">${p.isLocal ? 'Couch Player' : p.ready ? '✅ Ready!' : 'Joined'}</div>
        </div>
      </div>`;
    })
    .join('');
}

function renderChoices(containerEl, q, opts = {}) {
  if (!q) {
    containerEl.innerHTML = '';
    return;
  }
  const letters = ['A', 'B', 'C'];
  const rev = opts.reveal;
  containerEl.innerHTML = q.choices
    .map((txt, i) => {
      let cls = 'choice-btn';
      let badges = '';
      if (rev) {
        if (i === rev.correctIndex) cls += ' reveal-correct';
        else cls += ' reveal-wrong';
        if (rev.playerChoice === i) badges += `<span class="c-tag player">TEAM</span>`;
        if (rev.chaserChoice === i) badges += `<span class="c-tag chaser">CHASER</span>`;
      }
      const dis = opts.clickable ? '' : 'disabled';
      return `<button type="button" class="${cls}" data-cidx="${i}" ${dis}>
        <span class="choice-letter">${letters[i]}</span>
        <span>${escapeHtml(txt)}</span>
        <span class="choice-badges">${badges}</span>
      </button>`;
    })
    .join('');
  if (opts.clickable) {
    containerEl.querySelectorAll('button[data-cidx]').forEach((b) => {
      b.addEventListener('click', () => send({ type: 'answer', choiceIndex: Number(b.dataset.cidx) }));
    });
  }
}

function renderUI() {
  if (!state) return;
  const p = state.phase;
  const inLobby = p === 'LOBBY';
  const inGameOver = p === 'GAME_OVER';
  const inStage = !inLobby && !inGameOver;

  $('lobbyView').classList.toggle('hidden', !inLobby);
  $('stageView').classList.toggle('hidden', !inStage);
  $('gameOverView').classList.toggle('hidden', !inGameOver);
  $('stageHud').classList.toggle('hidden', !inStage);
  $('lobbyResetBtn').classList.toggle('hidden', inLobby || state.hasHost);

  if (inLobby) {
    renderLobby();
    return;
  }

  if (inGameOver) {
    const won = state.finalChase.winner === 'team';
    $('goTag').textContent = won ? '🏆 VICTORY!' : '🔥 CAUGHT!';
    $('goTitle').textContent = won ? 'YOU BEAT THE CHASER!' : `${state.chaser.name.toUpperCase()} WINS!`;
    const share = Math.round(state.prizePot / Math.max(1, state.finalChase.finalistIds.length));
    $('goSub').textContent = won
      ? `The team takes home ${fmtMoney(state.prizePot)} (${fmtMoney(share)} per finalist)!`
      : `Caught with ${(state.finalChase.timeRemainingMs / 1000).toFixed(1)}s remaining. "For you, the Chase is over!"`;
    $('goStats').innerHTML = `
      <div class="go-stat"><div class="cb-label">PRIZE POT</div><div class="cb-amount">${fmtMoney(state.prizePot)}</div></div>
      <div class="go-stat"><div class="cb-label">TEAM TARGET</div><div class="cb-amount">${state.finalChase.teamScore}</div></div>
      <div class="go-stat"><div class="cb-label">CHASER SCORE</div><div class="cb-amount">${state.finalChase.chaserScore}</div></div>
    `;
    $('playAgainBtn').classList.toggle('hidden', state.hasHost);
    $('backLobbyBtn').classList.toggle('hidden', state.hasHost);
    $('goHostNote').classList.toggle('hidden', !state.hasHost);
    return;
  }

  // Stage HUD
  $('hudPot').textContent = `POT: ${fmtMoney(state.prizePot)}`;
  $('hudPhase').textContent = p.replace(/_/g, ' ');
  $('hudChaser').textContent = `${state.chaser.avatar} ${state.chaser.name.toUpperCase()}`;
  $('hostLineText').textContent = state.hostLine || '';

  // Banner
  const bEl = $('stageBanner');
  if (state.banner && state.banner.expiresAt > Date.now() + serverOffsetMs) {
    bEl.className = `stage-banner ${state.banner.kind || ''}`;
    $('bannerTitle').textContent = state.banner.title;
    $('bannerSub').textContent = state.banner.subtitle || '';
  } else {
    bEl.classList.add('hidden');
  }

  // Hide all subviews first
  $('cashBuilderView').classList.add('hidden');
  $('offersView').classList.add('hidden');
  $('h2hView').classList.add('hidden');
  $('finalView').classList.add('hidden');

  const activePlayer = state.players.find((x) => x.id === state.activePlayerId);

  if (p === 'CASH_BUILDER_INTRO' || p === 'CASH_BUILDER') {
    $('cashBuilderView').classList.remove('hidden');
    $('cbPlayerAvatar').textContent = activePlayer?.avatar || '😎';
    $('cbPlayerName').textContent = activePlayer?.name || 'Contestant';
    $('cbAmount').textContent = fmtMoney(state.cashBuilt);
    const isIntro = p === 'CASH_BUILDER_INTRO';
    $('cbIntroBox').classList.toggle('hidden', !isIntro);
    $('cbQuestionBox').classList.toggle('hidden', isIntro);
    $('tvStartCbBtn').classList.toggle('hidden', state.hasHost);
    $('cbCouchActions').classList.toggle('hidden', state.hasHost);
    if (isIntro) {
      $('cbClock').textContent = `${(state.settings.cashSeconds || 60).toFixed(1)}`;
      $('cbIntroText').textContent = state.hasHost
        ? 'Waiting for the Host to start the Cash Builder clock…'
        : `Ready ${activePlayer?.name || ''}? £1,000 for every correct answer!`;
    } else if (state.question) {
      $('cbCategory').textContent = state.question.category;
      $('cbQuestionText').textContent = state.question.q;
      renderChoices($('cbChoices'), state.question, { clickable: !state.hasHost });
    }
  } else if (p === 'OFFERS' && state.offers) {
    $('offersView').classList.remove('hidden');
    $('offersChaserAvatar').textContent = state.chaser.avatar;
    $('offersChaserName').textContent = state.chaser.name.toUpperCase();
    $('offersChaserTag').textContent = state.chaser.tagline;
    const tiers = [state.offers.high, state.offers.middle, state.offers.low];
    $('offersGrid').innerHTML = tiers
      .map((o) => `<button type="button" class="offer-card ${o.tier}" data-tier="${o.tier}" ${state.hasHost ? 'disabled' : ''}>
        <div class="offer-tier">${o.tier.toUpperCase()} OFFER</div>
        <div class="offer-amt">${fmtMoney(o.amount)}</div>
        <div class="offer-step">${7 - o.startStep} steps to Home</div>
      </button>`)
      .join('');
    if (!state.hasHost) {
      $('offersGrid').querySelectorAll('button[data-tier]').forEach((b) => {
        b.addEventListener('click', () => send({ type: 'choose_offer', tier: b.dataset.tier }));
      });
    }
    $('adviceList').innerHTML = state.teamAdvice.length
      ? state.teamAdvice.map((a) => `<span class="advice-pill">${a.avatar} ${escapeHtml(a.playerName)}: ${escapeHtml(a.text)}</span>`).join('')
      : 'Teammates can tap advice on their phones!';
  } else if (p === 'H2H_QUESTION' || p === 'H2H_REVEAL' || p === 'H2H_OUTCOME') {
    $('h2hView').classList.remove('hidden');
    // Render 7-step board (0..7)
    const b = state.board;
    const amtStr = fmtMoney(state.selectedOffer?.amount || 0);
    const rows = [];
    for (let step = 0; step <= b.homeStep; step++) {
      let cls = 'board-step';
      let left = step === 0 ? `${state.chaser.avatar} CHASER` : step === b.homeStep ? '🏠 HOME & BANKED' : `STEP ${step}`;
      let right = '';
      if (step === b.homeStep) {
        cls += ' home-step';
        if (b.playerPos >= b.homeStep) right = `✅ ${amtStr}`;
      } else if (step <= b.chaserPos) {
        cls += ' chaser-zone';
        if (step === b.chaserPos) right = `${state.chaser.avatar} CHASER`;
      } else if (step === b.playerPos) {
        cls += ' player-here';
        right = `${activePlayer?.avatar || '💰'} ${amtStr}`;
      }
      rows.push(`<div class="${cls}"><span>${left}</span><span>${right}</span></div>`);
    }
    $('chaseBoard').innerHTML = rows.join('');

    const isOutcome = p === 'H2H_OUTCOME';
    $('h2hOutcomeBox').classList.toggle('hidden', !isOutcome);
    document.querySelector('.h2h-q-card')?.classList.toggle('hidden', isOutcome);
    document.querySelector('.h2h-lock-bar')?.classList.toggle('hidden', isOutcome);

    if (isOutcome && b.outcome) {
      $('h2hOutcomeTitle').textContent = b.outcome.result === 'banked' ? '🎉 HOME & BANKED!' : '🔥 YOU HAVE BEEN CAUGHT!';
      $('h2hOutcomeSub').textContent = b.outcome.result === 'banked'
        ? `${b.outcome.playerName} banked ${fmtMoney(b.outcome.amount)}! Team Prize Pot: ${fmtMoney(b.outcome.prizePot)}`
        : `${state.chaser.name} caught ${b.outcome.playerName}!`;
      $('tvH2hNextBtn').classList.toggle('hidden', state.hasHost);
    } else if (state.question) {
      $('h2hPlayerLock').textContent = `${activePlayer?.name || 'Player'}: ${b.playerLocked ? 'LOCKED IN ✓' : 'Thinking…'}`;
      $('h2hPlayerLock').classList.toggle('locked', b.playerLocked);
      $('h2hChaserLock').textContent = `${state.chaser.name}: ${b.chaserLocked ? 'LOCKED IN ✓' : 'Thinking…'}`;
      $('h2hChaserLock').classList.toggle('locked', b.chaserLocked);
      $('h2hCategory').textContent = state.question.category;
      $('h2hQuestionText').textContent = state.question.q;
      renderChoices($('h2hChoices'), state.question, {
        clickable: p === 'H2H_QUESTION' && !state.hasHost && !b.playerLocked,
        reveal: p === 'H2H_REVEAL' ? b.lastReveal : null,
      });
    }
  } else if (p.startsWith('FINAL_')) {
    $('finalView').classList.remove('hidden');
    const fc = state.finalChase;
    $('finalTeamNum').textContent = fc.teamScore;
    $('finalChaserNum').textContent = fc.chaserScore;
    $('finalClock').textContent = fmtMinSec(fc.timeRemainingMs);

    const maxCells = Math.max(16, fc.teamScore + 2);
    $('finalLadder').innerHTML = Array.from({ length: maxCells }, (_, i) => {
      const n = i + 1;
      const cls = n <= fc.chaserScore ? 'ladder-cell chaser-filled' : n <= fc.teamScore ? 'ladder-cell team-filled' : 'ladder-cell';
      return `<div class="${cls}">${n}</div>`;
    }).join('');

    const isIntro = p === 'FINAL_INTRO' || p === 'FINAL_CHASER_INTRO';
    $('finalIntroBox').classList.toggle('hidden', !isIntro);
    $('finalQBox').classList.toggle('hidden', isIntro);
    if (isIntro) {
      $('finalIntroTitle').textContent = p === 'FINAL_INTRO' ? 'THE FINAL CHASE' : `${state.chaser.name.toUpperCase()}'S TURN`;
      $('finalIntroSub').textContent = p === 'FINAL_INTRO'
        ? `Playing for ${fmtMoney(state.prizePot)} with a ${fc.teamScore}-step head start!`
        : `Target to beat: ${fc.teamScore} steps in 2 minutes!`;
      $('tvStartFinalBtn').classList.toggle('hidden', state.hasHost);
    } else if (state.question) {
      $('finalCategory').textContent = p === 'FINAL_PUSHBACK' ? '⚡ PUSHBACK OPPORTUNITY!' : state.question.category;
      $('finalQuestionText').textContent = state.question.q;
      const bz = state.players.find((pl) => pl.id === fc.buzzedPlayerId);
      $('finalBuzzedTag').classList.toggle('hidden', !bz);
      if (bz) $('finalBuzzedTag').textContent = `🔔 ${bz.avatar} ${bz.name.toUpperCase()} BUZZED!`;
      const canClickChoice = !state.hasHost && (p === 'FINAL_PUSHBACK' || (p === 'FINAL_TEAM' && Boolean(fc.buzzedPlayerId)));
      renderChoices($('finalChoices'), state.question, { clickable: canClickChoice });
      $('finalCouchActions').classList.toggle('hidden', state.hasHost || p !== 'FINAL_TEAM');
    }
  }

  // Team Strip
  $('teamStrip').innerHTML = state.players
    .map((pl) => {
      const cls = ['strip-pod', pl.id === state.activePlayerId ? 'active' : '', pl.status === 'banked' ? 'banked' : '', pl.status === 'caught' ? 'caught' : ''].filter(Boolean).join(' ');
      const tag = pl.status === 'banked' ? `✅ ${fmtMoney(pl.bankedAmount)}` : pl.status === 'caught' ? 'CAUGHT' : 'READY';
      return `<div class="${cls}"><span>${pl.avatar} ${escapeHtml(pl.name)}</span><span style="color:var(--gold)">${tag}</span></div>`;
    })
    .join('');
}

// Smooth 60fps clock + banner expiration loop
function tickLoop() {
  if (state) {
    const nowServer = Date.now() + serverOffsetMs;
    // Auto-hide expired banners immediately
    const bEl = $('stageBanner');
    if (bEl && !bEl.classList.contains('hidden')) {
      if (!state.banner || state.banner.expiresAt <= nowServer) bEl.classList.add('hidden');
    }

    if (state.phase === 'CASH_BUILDER' && state.timerEndsAt > 0) {
      const rem = Math.max(0, state.timerEndsAt - nowServer);
      const sec = rem / 1000;
      $('cbClock').textContent = sec.toFixed(1);
      $('cbClock').classList.toggle('urgent', sec <= 10);
      const whole = Math.ceil(sec);
      if (whole !== lastTickSec && whole <= 10 && whole > 0) {
        lastTickSec = whole;
        chaseAudio.playTick(true);
      }
    } else if (state.phase === 'H2H_QUESTION' && state.board?.lockEndsAt > 0) {
      const rem = Math.max(0, state.board.lockEndsAt - nowServer);
      $('h2hCountdown').classList.remove('hidden');
      $('h2hCountdown').textContent = `${(rem / 1000).toFixed(1)}s`;
    } else {
      $('h2hCountdown')?.classList.add('hidden');
    }
  }
  requestAnimationFrame(tickLoop);
}
requestAnimationFrame(tickLoop);

window.addEventListener('beforeunload', () => {
  try { engine.destroy(); } catch {}
  try { room?.close(); } catch {}
});
