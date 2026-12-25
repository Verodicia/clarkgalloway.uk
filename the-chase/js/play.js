import { chaseAudio } from './audio.js';
import { joinChaseRoom, makeClientId, normalizeRoomCode } from './realtime.js';

const $ = (id) => document.getElementById(id);

document.addEventListener('pointerdown', () => chaseAudio.unlock(), { once: true });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

// Anti-zoom rapid-tap handler for mobile Safari / Chrome
{
  let sx = 0, sy = 0, btn = null;
  document.addEventListener('touchstart', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) { btn = null; return; }
    const t = e.touches[0];
    if (!t) return;
    sx = t.clientX; sy = t.clientY; btn = b;
    b.classList.add('is-pressed');
  }, { passive: true });
  document.addEventListener('touchcancel', () => {
    if (btn) btn.classList.remove('is-pressed');
    btn = null;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!btn) return;
    const b = btn; btn = null;
    b.classList.remove('is-pressed');
    const t = e.changedTouches[0];
    if (!t) return;
    if (Math.hypot(t.clientX - sx, t.clientY - sy) < 14 && !b.disabled) {
      e.preventDefault();
      b.click();
    }
  }, { passive: false });
}

function vibrate(ms) {
  try { navigator.vibrate?.(ms); } catch {}
}

const AVATARS = ['😎', '🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🤖', '🐯', '🐧', '🦖', '⭐'];
let selectedAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];

let playerToken = localStorage.getItem('chase_token') || '';
if (!playerToken) {
  playerToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('chase_token', playerToken);
}

const params = new URLSearchParams(location.search);
let role = ['host', 'chaser'].includes(params.get('role')) ? params.get('role') : 'player';
let roomCode = normalizeRoomCode(params.get('room') || localStorage.getItem('chase_last_room') || '');
const clientId = makeClientId('cp');
let myId = null;
let myChaserName = null;
let state = null;
let room = null;
let roomReady = false;
let heartbeat = null;
let myLockedQuestionId = null;

// Render avatar picker
const avEl = $('avatarPicker');
avEl.innerHTML = AVATARS.map((a) => `<button type="button" class="av-btn ${a === selectedAvatar ? 'selected' : ''}" data-a="${a}">${a}</button>`).join('');
avEl.addEventListener('click', (e) => {
  const b = e.target.closest('.av-btn');
  if (!b) return;
  selectedAvatar = b.dataset.a;
  avEl.querySelectorAll('.av-btn').forEach((x) => x.classList.toggle('selected', x === b));
});

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtMoney(n) {
  const num = Number(n) || 0;
  return num < 0 ? `-£${Math.abs(num).toLocaleString()}` : `£${num.toLocaleString()}`;
}

function send(msg) {
  if (room && roomReady) room.sendCommand(clientId, msg);
}

function handleMsg(msg) {
  if (!msg) return;
  if (msg.type === 'joined') {
    myId = msg.playerId;
    role = 'player';
    if (msg.token) {
      playerToken = msg.token;
      localStorage.setItem('chase_token', playerToken);
    }
    if (state) renderUI();
  } else if (msg.type === 'joined_chaser') {
    role = 'chaser';
    myChaserName = msg.name || 'Human Chaser';
    if (state) renderUI();
  } else if (msg.type === 'state') {
    state = msg;
    if (msg.youId !== undefined && role === 'player') myId = msg.youId;
    renderUI();
  } else if (msg.type === 'error') {
    alert(msg.message || 'Could not join.');
  }
}

function connectRoom(code) {
  const clean = normalizeRoomCode(code);
  if (!clean) {
    $('roomCodeBox').classList.remove('hidden');
    $('connPill').textContent = 'Enter Code';
    $('connPill').className = 'conn-pill err';
    return;
  }
  roomCode = clean;
  localStorage.setItem('chase_last_room', roomCode);
  $('roomCodeInput').value = roomCode;
  $('roomCodeBox').classList.toggle('hidden', Boolean(params.get('room')));

  if (heartbeat) clearInterval(heartbeat);
  if (room) room.close();
  roomReady = false;
  $('connPill').textContent = 'Connecting…';
  $('connPill').className = 'conn-pill';

  room = joinChaseRoom(roomCode, {
    clientId,
    onState: handleMsg,
    onDirect: handleMsg,
    onStatus(status) {
      if (status === 'SUBSCRIBED') {
        roomReady = true;
        $('connPill').textContent = `Room ${roomCode}`;
        $('connPill').className = 'conn-pill ok';
        send({ type: 'hello', role, token: playerToken });
        if (heartbeat) clearInterval(heartbeat);
        heartbeat = setInterval(() => {
          if (roomReady) send({ type: 'ping' });
        }, 10000);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        roomReady = false;
        $('connPill').textContent = 'Reconnecting…';
        $('connPill').className = 'conn-pill err';
      }
    },
  });
}

$('roomCodeInput').addEventListener('change', (e) => {
  const next = normalizeRoomCode(e.target.value);
  if (next.length >= 4 && next !== roomCode) connectRoom(next);
});

connectRoom(roomCode);

window.addEventListener('beforeunload', () => {
  try { send({ type: 'leave_session' }); } catch {}
  try { room?.close(); } catch {}
});

// Join actions
$('joinTeamBtn').addEventListener('click', () => {
  const name = $('nameInput').value.trim() || 'Player';
  vibrate(30);
  send({ type: 'join', name, avatar: selectedAvatar, token: playerToken });
});
$('joinChaserBtn').addEventListener('click', () => {
  const name = $('nameInput').value.trim() || 'Human Chaser';
  role = 'chaser';
  vibrate(35);
  send({ type: 'hello', role: 'chaser', name });
});
$('joinHostBtn').addEventListener('click', () => {
  role = 'host';
  vibrate(30);
  send({ type: 'hello', role: 'host' });
});

// Player actions
$('testBuzzBtn').addEventListener('click', () => {
  chaseAudio.unlock();
  chaseAudio.playBuzz();
  vibrate([35, 30, 50]);
  send({ type: 'test_buzz' });
});
$('readyBtn').addEventListener('click', () => send({ type: 'toggle_ready' }));
$('buzzBtn').addEventListener('click', () => {
  chaseAudio.unlock();
  chaseAudio.playBuzz();
  vibrate(65);
  send({ type: 'buzz' });
});
$('kpPassBtn').addEventListener('click', () => {
  vibrate(30);
  send({ type: 'answer', choiceIndex: -1 });
});
document.querySelectorAll('.adv-btn').forEach((b) => {
  b.addEventListener('click', () => {
    vibrate(25);
    send({ type: 'send_advice', text: b.dataset.adv });
    b.textContent = '✅ Sent!';
    setTimeout(() => { b.textContent = b.dataset.adv; }, 1400);
  });
});

// Host actions
$('hChaserSelect').addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { chaserId: e.target.value } });
});
document.querySelectorAll('.hl-seg').forEach((grp) => {
  grp.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-val]');
    if (!b) return;
    const key = grp.dataset.hset;
    const val = key === 'cashSeconds' ? Number(b.dataset.val) : b.dataset.val;
    send({ type: 'update_settings', settings: { [key]: val } });
  });
});
$('hQuickModeCheck').addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { quickMode: e.target.checked } });
});
$('hStartBtn').addEventListener('click', () => {
  vibrate(40);
  send({ type: 'start_game' });
});
$('hExitBtn').addEventListener('click', () => {
  vibrate(25);
  $('exitModal').classList.remove('hidden');
});
$('exitCancelBtn').addEventListener('click', () => $('exitModal').classList.add('hidden'));
$('exitConfirmBtn').addEventListener('click', () => {
  vibrate(45);
  $('exitModal').classList.add('hidden');
  send({ type: 'back_to_lobby' });
});
$('exitModal').addEventListener('click', (e) => {
  if (e.target === $('exitModal')) $('exitModal').classList.add('hidden');
});
$('switchPlayerBtn').addEventListener('click', () => {
  role = 'player';
  send({ type: 'hello', role: 'player', token: playerToken });
  renderUI();
});

function renderKeypad(promptText, q, allowPass = false, locked = false) {
  $('pKeypad').classList.remove('hidden');
  $('keypadPrompt').textContent = promptText;
  $('keypadQuestion').textContent = q ? q.q : '';
  $('kpPassBtn').classList.toggle('hidden', !allowPass);
  const letters = ['A', 'B', 'C'];
  $('keypadChoices').innerHTML = (q?.choices || [])
    .map((txt, i) => `<button type="button" class="kp-btn ${locked ? 'locked' : ''}" data-ki="${i}" ${locked ? 'disabled' : ''}>
      <span class="kp-letter">${letters[i]}</span>
      <span>${escapeHtml(txt)}</span>
    </button>`)
    .join('');
  if (!locked) {
    $('keypadChoices').querySelectorAll('button[data-ki]').forEach((b) => {
      b.addEventListener('click', () => {
        vibrate(40);
        if (q) myLockedQuestionId = q.id;
        send({ type: 'answer', choiceIndex: Number(b.dataset.ki) });
      });
    });
  }
}

function renderHost() {
  const p = state.phase;
  $('hostPhase').textContent = p.replace(/_/g, ' ');
  $('hostInfo').textContent = `Pot: ${fmtMoney(state.prizePot)} • ${state.players.length} Player(s) • ${state.chaser.name}`;

  const inLobby = p === 'LOBBY';
  $('hostLobbyCard').classList.toggle('hidden', !inLobby);
  $('hExitBtn').classList.toggle('hidden', inLobby);
  if (inLobby) {
    $('hChaserSelect').value = state.settings.chaserId;
    $('hQuickModeCheck').checked = Boolean(state.settings.quickMode);
    document.querySelectorAll('.hl-seg').forEach((grp) => {
      const k = grp.dataset.hset;
      grp.querySelectorAll('button').forEach((b) => b.classList.toggle('active', String(state.settings[k]) === String(b.dataset.val)));
    });
  }

  // Secret Answer Card
  if (state.hostSecret && state.question) {
    $('hostSecretCard').classList.remove('hidden');
    $('hostSecretAns').textContent = `[${state.hostSecret.letter}] ${state.hostSecret.answerText}`;
  } else {
    $('hostSecretCard').classList.add('hidden');
  }

  // Context-only Host actions
  const actEl = $('hostActions');
  const btns = [];
  if (p === 'CASH_BUILDER_INTRO') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ Start Cash Builder Clock</button>`);
  } else if (p === 'CASH_BUILDER') {
    btns.push(`<button class="h-btn h-green" data-ha="judge_correct">✅ Correct (+£1,000)</button>`);
    btns.push(`<button class="h-btn h-red" data-ha="judge_wrong">❌ Wrong / Pass</button>`);
  } else if (p === 'OFFERS' && state.offers) {
    btns.push(`<button class="h-btn h-red h-span-2" data-ha="offer_high">🔥 High: ${fmtMoney(state.offers.high.amount)}</button>`);
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="offer_middle">💰 Middle: ${fmtMoney(state.offers.middle.amount)}</button>`);
    btns.push(`<button class="h-btn h-green h-span-2" data-ha="offer_low">🛡️ Low: ${fmtMoney(state.offers.low.amount)}</button>`);
  } else if (p === 'H2H_REVEAL') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ Next Question</button>`);
  } else if (p === 'H2H_OUTCOME') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ Continue</button>`);
  } else if (p === 'FINAL_INTRO') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ Start Team 2:00 Clock</button>`);
  } else if (p === 'FINAL_TEAM') {
    btns.push(`<button class="h-btn h-green" data-ha="judge_correct">✅ Correct (+1 Step)</button>`);
    btns.push(`<button class="h-btn h-red" data-ha="judge_wrong">❌ Wrong / Pass</button>`);
  } else if (p === 'FINAL_CHASER_INTRO') {
    btns.push(`<button class="h-btn h-red h-span-2" data-ha="next">▶ Start Chaser 2:00 Clock</button>`);
  } else if (p === 'FINAL_PUSHBACK') {
    btns.push(`<button class="h-btn h-green" data-ha="judge_correct">✅ PUSHBACK!</button>`);
    btns.push(`<button class="h-btn h-red" data-ha="judge_wrong">❌ No Pushback</button>`);
  } else if (p === 'GAME_OVER') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="start">🎬 Play Again</button>`);
  }

  actEl.classList.toggle('hidden', btns.length === 0);
  actEl.innerHTML = btns.join('');
  actEl.querySelectorAll('button[data-ha]').forEach((b) => {
    b.addEventListener('click', () => {
      const a = b.dataset.ha;
      vibrate(35);
      if (a === 'next') send({ type: 'next' });
      else if (a === 'start') send({ type: 'start_game' });
      else if (a === 'judge_correct') send({ type: 'host_judge', verdict: 'correct' });
      else if (a === 'judge_wrong') send({ type: 'host_judge', verdict: 'wrong' });
      else if (a.startsWith('offer_')) send({ type: 'choose_offer', tier: a.replace('offer_', '') });
    });
  });

  $('hostRoster').innerHTML = state.players
    .map((pl) => `<div class="hr-row"><span>${pl.avatar} ${escapeHtml(pl.name)}</span><span style="color:#ffd94d">${pl.status.toUpperCase()}</span></div>`)
    .join('');
}

function renderUI() {
  if (!state) return;
  const p = state.phase;

  if (role === 'host') {
    $('joinView').classList.add('hidden');
    $('playerView').classList.add('hidden');
    $('hostView').classList.remove('hidden');
    renderHost();
    return;
  }
  $('hostView').classList.add('hidden');

  if (role === 'chaser') {
    $('joinView').classList.add('hidden');
    $('playerView').classList.remove('hidden');
    $('meAvatar').textContent = state.chaser.avatar;
    $('meName').textContent = myChaserName || 'Human Chaser';
    $('meStatus').textContent = 'THE CHASER';
    $('mePot').textContent = fmtMoney(state.prizePot);

    ['pLobby', 'pOffers', 'pAdvice', 'pBuzzer', 'pKeypad', 'pWait'].forEach((id) => $(id).classList.add('hidden'));
    if (p === 'H2H_QUESTION' && state.question) {
      renderKeypad(state.board.chaserLocked ? 'LOCKED IN ✓ — Waiting for reveal…' : '🔥 CHASER: LOCK IN A, B, OR C!', state.question, false, state.board.chaserLocked);
    } else if (p === 'FINAL_CHASER' && state.question) {
      renderKeypad(`🔥 FINAL CHASE (${state.finalChase.chaserScore}/${state.finalChase.teamScore})`, state.question, true, false);
    } else {
      $('pWait').classList.remove('hidden');
      $('pWaitMsg').textContent = state.hostLine || 'Wait for your turn to hunt down the team!';
    }
    return;
  }

  const me = state.players.find((x) => x.id === myId);
  if (!me) {
    $('joinView').classList.remove('hidden');
    $('playerView').classList.add('hidden');
    return;
  }

  $('joinView').classList.add('hidden');
  $('playerView').classList.remove('hidden');
  $('meAvatar').textContent = me.avatar;
  $('meName').textContent = me.name;
  $('meStatus').textContent = p.replace(/_/g, ' ');
  $('mePot').textContent = fmtMoney(state.prizePot);

  ['pLobby', 'pOffers', 'pAdvice', 'pBuzzer', 'pKeypad', 'pWait'].forEach((id) => $(id).classList.add('hidden'));

  const isActive = state.activePlayerId === me.id;
  const isFinalist = state.finalChase.finalistIds.includes(me.id);

  if (p === 'LOBBY') {
    $('pLobby').classList.remove('hidden');
    $('readyBtn').classList.toggle('ready-on', me.ready);
    $('readyBtn').textContent = me.ready ? '✅ Ready! (Tap to cancel)' : "✅ I'm Ready!";
    return;
  }

  if (p === 'CASH_BUILDER' && isActive && state.question) {
    renderKeypad(`💰 CASH BUILDER (${fmtMoney(state.cashBuilt)})`, state.question, true, false);
    return;
  }

  if (p === 'OFFERS' && state.offers) {
    if (isActive) {
      $('pOffers').classList.remove('hidden');
      const tiers = [state.offers.high, state.offers.middle, state.offers.low];
      $('pOfferBtns').innerHTML = tiers
        .map((o) => `<button type="button" class="offer-btn ${o.tier}" data-ot="${o.tier}">${o.tier.toUpperCase()}: ${fmtMoney(o.amount)}<small>${7 - o.startStep} steps to Home</small></button>`)
        .join('');
      $('pOfferBtns').querySelectorAll('button[data-ot]').forEach((b) => {
        b.addEventListener('click', () => {
          vibrate(45);
          send({ type: 'choose_offer', tier: b.dataset.ot });
        });
      });
    } else {
      $('pAdvice').classList.remove('hidden');
    }
    return;
  }

  if (p === 'H2H_QUESTION' && isActive && state.question) {
    const locked = state.board.playerLocked;
    renderKeypad(locked ? 'LOCKED IN ✓ — Waiting for reveal…' : '⚡ LOCK IN A, B, OR C!', state.question, false, locked);
    return;
  }

  if (p === 'FINAL_TEAM' && isFinalist) {
    if (state.finalChase.buzzedPlayerId === me.id && state.question) {
      renderKeypad('🔔 YOU BUZZED IN! ANSWER NOW!', state.question, true, false);
    } else if (!state.finalChase.buzzedPlayerId) {
      $('pBuzzer').classList.remove('hidden');
      $('buzzBtn').disabled = false;
      $('buzzerStatus').textContent = `FINAL CHASE (STEP ${state.finalChase.teamScore}) — BUZZ TO ANSWER!`;
    } else {
      const bz = state.players.find((x) => x.id === state.finalChase.buzzedPlayerId);
      $('pWait').classList.remove('hidden');
      $('pWaitMsg').textContent = `🔔 ${bz?.name || 'Teammate'} buzzed in!`;
    }
    return;
  }

  if (p === 'FINAL_PUSHBACK' && isFinalist && state.question) {
    renderKeypad('⚡ PUSHBACK! ANSWER TO PUSH CHASER BACK!', state.question, false, false);
    return;
  }

  $('pWait').classList.remove('hidden');
  $('pWaitMsg').textContent = state.hostLine || 'Watch the TV screen!';
}
