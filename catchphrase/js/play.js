import { gameshowAudio } from './audio.js';
import { joinRealtimeRoom, makeClientId, normalizeRoomCode } from './realtime.js';

const $ = (id) => document.getElementById(id);

document.addEventListener('pointerdown', () => gameshowAudio.unlock(), { once: true });

// Prevent iOS Safari double-tap / rapid-tap zoom on buttons while firing every tap immediately
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

{
  let touchStartX = 0;
  let touchStartY = 0;
  let pressedBtn = null;

  document.addEventListener('touchstart', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) {
      pressedBtn = null;
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    pressedBtn = btn;
    btn.classList.add('is-pressed');
  }, { passive: true });

  document.addEventListener('touchcancel', () => {
    if (pressedBtn) {
      pressedBtn.classList.remove('is-pressed');
      pressedBtn = null;
    }
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    const btn = pressedBtn;
    pressedBtn = null;
    if (!btn) return;
    btn.classList.remove('is-pressed');
    if (btn.disabled) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const moved = Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY);
    // Only intercept quick taps (< 14px drag) so vertical scrolling still works smoothly
    if (moved < 14) {
      e.preventDefault();
      btn.click();
    }
  }, { passive: false });
}

const COLORS = ['#ff4d6d', '#38bdf8', '#facc15', '#4ade80', '#c084fc', '#fb923c', '#2dd4bf', '#f472b6'];
const AVATARS = ['😎', '🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🤖', '🐯', '🐧', '🦖', '⭐'];

let selectedColor = COLORS[Math.floor(Math.random() * COLORS.length)];
let selectedAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
let selectedTeamKey = 'team-red';
let playerToken = localStorage.getItem('cp_token') || '';
if (!playerToken) {
  playerToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('cp_token', playerToken);
}

const params = new URLSearchParams(location.search);
let role = params.get('role') === 'host' ? 'host' : 'player';
let myId = null;
let myMemberId = null;
let ws = null;
let state = null;
let serverOffsetMs = 0;

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function defaultTeams() {
  return [
    { teamKey: 'team-red', name: 'Team Red', color: '#ff4d6d', avatar: '🔥', members: [] },
    { teamKey: 'team-blue', name: 'Team Blue', color: '#38bdf8', avatar: '⚡', members: [] },
    { teamKey: 'team-gold', name: 'Team Gold', color: '#facc15', avatar: '⭐', members: [] },
    { teamKey: 'team-green', name: 'Team Green', color: '#4ade80', avatar: '🍀', members: [] },
  ];
}

function updateJoinButtonLabel() {
  const btn = $('joinBtn');
  if (!btn) return;
  const teams = state?.availableTeams?.length ? state.availableTeams : defaultTeams();
  if (selectedTeamKey === 'solo') {
    btn.textContent = '🔔 JOIN SOLO';
  } else if (selectedTeamKey === 'custom') {
    const customName = $('customTeamInput')?.value.trim();
    btn.textContent = customName ? `🔔 CREATE "${customName.toUpperCase()}"` : '🔔 CREATE & JOIN TEAM';
  } else {
    const t = teams.find((x) => x.teamKey === selectedTeamKey);
    btn.textContent = t ? `🔔 JOIN ${t.name.toUpperCase()}` : '🔔 JOIN AS PLAYER';
  }
  $('customTeamFields')?.classList.toggle('hidden', selectedTeamKey !== 'custom');
  $('colorPickerBlock')?.classList.toggle('hidden', selectedTeamKey !== 'custom' && selectedTeamKey !== 'solo');
}

function renderTeamPicker() {
  const grid = $('teamPickerGrid');
  if (!grid) return;
  const teams = state?.availableTeams?.length ? state.availableTeams : defaultTeams();
  const options = [
    ...teams.map((t) => ({
      teamKey: t.teamKey,
      name: t.name,
      color: t.color,
      avatar: t.avatar,
      roster: t.members && t.members.length > 0
        ? t.members.map((m) => `${m.avatar} ${m.name}`).join(', ')
        : 'Open — be first!',
    })),
    { teamKey: 'custom', name: 'New Team', color: '#c084fc', avatar: '➕', roster: 'Create custom team' },
    { teamKey: 'solo', name: 'Play Solo', color: '#94a3b8', avatar: '👤', roster: 'Your own podium' },
  ];

  // Keep selectedTeamKey valid if a custom team vanished
  if (!options.some((o) => o.teamKey === selectedTeamKey)) {
    selectedTeamKey = 'team-red';
  }

  grid.innerHTML = options
    .map((o) => `<button type="button" class="team-card ${o.teamKey === selectedTeamKey ? 'selected' : ''}" data-tk="${escapeHtml(o.teamKey)}" style="--t-color:${o.color}">
      <span class="tc-top"><span class="tc-dot"></span><span>${o.avatar} ${escapeHtml(o.name)}</span></span>
      <span class="tc-roster">${escapeHtml(o.roster)}</span>
    </button>`)
    .join('');

  grid.querySelectorAll('.team-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectedTeamKey = card.dataset.tk;
      renderTeamPicker();
      updateJoinButtonLabel();
    });
  });
  updateJoinButtonLabel();
}

// Keep phone screen awake while playing if supported
if ('wakeLock' in navigator) {
  navigator.wakeLock.request('screen').catch(() => {});
}

function vibrate(pattern) {
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch {}
  }
}

// ---------------- Pickers ----------------
const colorPicker = $('colorPicker');
colorPicker.innerHTML = COLORS.map((c) => `<button type="button" class="swatch ${c === selectedColor ? 'selected' : ''}" data-c="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('');
colorPicker.addEventListener('click', (e) => {
  const b = e.target.closest('.swatch');
  if (!b) return;
  selectedColor = b.dataset.c;
  colorPicker.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('selected', s === b));
});

const avatarPicker = $('avatarPicker');
avatarPicker.innerHTML = AVATARS.map((a) => `<button type="button" class="av-btn ${a === selectedAvatar ? 'selected' : ''}" data-a="${a}">${a}</button>`).join('');
avatarPicker.addEventListener('click', (e) => {
  const b = e.target.closest('.av-btn');
  if (!b) return;
  selectedAvatar = b.dataset.a;
  avatarPicker.querySelectorAll('.av-btn').forEach((s) => s.classList.toggle('selected', s === b));
});

$('customTeamInput')?.addEventListener('input', updateJoinButtonLabel);
renderTeamPicker();

// ---------------- Supabase Realtime Connection ----------------
let roomCode = normalizeRoomCode(params.get('room') || localStorage.getItem('cp_last_room') || '');
const clientId = makeClientId('p');
let room = null;
let roomReady = false;
let heartbeatTimer = null;

function handleIncomingMsg(msg) {
  if (!msg) return;
  if (msg.type === 'joined') {
    myId = msg.playerId;
    myMemberId = msg.memberId || null;
    role = 'player';
    if (msg.token) {
      playerToken = msg.token;
      localStorage.setItem('cp_token', playerToken);
    }
    if (state) renderUI();
  } else if (msg.type === 'left_team') {
    myId = null;
    myMemberId = null;
    if (state) renderUI();
  } else if (msg.type === 'state') {
    state = msg;
    serverOffsetMs = msg.serverTime - Date.now();
    if (msg.youId !== undefined) myId = msg.youId;
    if (msg.youMemberId !== undefined) myMemberId = msg.youMemberId;
    renderUI();
  } else if (msg.type === 'error') {
    alert(msg.message || 'Could not join.');
  }
}

function connectToRoom(code) {
  const clean = normalizeRoomCode(code);
  if (!clean) {
    $('roomCodeBox')?.classList.remove('hidden');
    $('connPill').textContent = 'Enter Code';
    $('connPill').className = 'conn-pill err';
    return;
  }
  roomCode = clean;
  localStorage.setItem('cp_last_room', roomCode);
  if ($('roomCodeInput')) $('roomCodeInput').value = roomCode;
  if (params.get('room')) {
    $('roomCodeBox')?.classList.add('hidden');
  } else {
    $('roomCodeBox')?.classList.remove('hidden');
  }

  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (room) room.close();
  roomReady = false;
  $('connPill').textContent = 'Connecting…';
  $('connPill').className = 'conn-pill';

  room = joinRealtimeRoom(roomCode, {
    clientId,
    onState: handleIncomingMsg,
    onDirect: handleIncomingMsg,
    onStatus(status) {
      if (status === 'SUBSCRIBED') {
        roomReady = true;
        $('connPill').textContent = `Room ${roomCode}`;
        $('connPill').className = 'conn-pill ok';
        send({ type: 'hello', role, token: playerToken });
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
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

$('roomCodeInput')?.addEventListener('change', (e) => {
  const next = normalizeRoomCode(e.target.value);
  if (next.length >= 4 && next !== roomCode) connectToRoom(next);
});

window.addEventListener('beforeunload', () => {
  try { send({ type: 'leave_session' }); } catch {}
  try { room?.close(); } catch {}
});

connectToRoom(roomCode);

function send(obj) {
  if (room && roomReady) room.sendCommand(clientId, obj);
}

// ---------------- Join Handlers ----------------
$('joinBtn').addEventListener('click', () => {
  const name = $('nameInput').value.trim() || 'Player';
  const customTeamName = selectedTeamKey === 'custom' ? ($('customTeamInput')?.value.trim() || `${name}'s Team`) : '';
  vibrate(30);
  send({
    type: 'join',
    name,
    color: selectedColor,
    avatar: selectedAvatar,
    teamKey: selectedTeamKey,
    customTeamName,
    token: playerToken,
  });
});

$('switchTeamBtn')?.addEventListener('click', () => {
  send({ type: 'leave_team' });
});

$('joinHostBtn').addEventListener('click', () => {
  role = 'host';
  send({ type: 'hello', role: 'host' });
  renderUI();
});

$('switchToPlayerBtn').addEventListener('click', () => {
  role = 'player';
  send({ type: 'hello', role: 'player', token: playerToken });
  renderUI();
});

// ---------------- Player Action Handlers ----------------
$('testBuzzBtn').addEventListener('click', () => {
  gameshowAudio.unlock();
  const me = state?.players?.find((p) => p.id === myId);
  gameshowAudio.playBuzzIn(me?.seat || 0);
  vibrate([35, 30, 50]);
  send({ type: 'test_buzz' });
});
$('readyBtn').addEventListener('click', () => send({ type: 'toggle_ready' }));
document.querySelectorAll('.react-btn').forEach((b) => {
  b.addEventListener('click', () => {
    vibrate(15);
    send({ type: 'react', emoji: b.dataset.emoji });
  });
});

$('buzzBtn').addEventListener('click', () => {
  gameshowAudio.unlock();
  const me = state?.players?.find((p) => p.id === myId);
  gameshowAudio.playBuzzIn(me?.seat || 0);
  vibrate(65);
  send({ type: 'buzz' });
});

$('pRandomWindowBtn')?.addEventListener('click', () => {
  vibrate(50);
  send({ type: 'stop_randomizer' });
});

$('guessForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const val = $('guessInput').value.trim();
  if (!val) return;
  vibrate(25);
  send({ type: 'submit_guess', guess: val });
  $('guessInput').value = '';
});

$('passBonusBtn').addEventListener('click', () => send({ type: 'pass_bonus' }));
$('sjCorrect').addEventListener('click', () => send({ type: 'judge', verdict: 'correct' }));
$('sjWrong').addEventListener('click', () => send({ type: 'judge', verdict: 'wrong' }));

$('superGuessForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const val = $('superGuessInput').value.trim();
  if (!val) return;
  vibrate(25);
  send({ type: 'submit_guess', guess: val });
  $('superGuessInput').value = '';
});
$('passSuperBtn').addEventListener('click', () => send({ type: 'pass_super_cell' }));

// ---------------- Host Remote Handlers ----------------
document.querySelectorAll('.hl-seg').forEach((grp) => {
  grp.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    send({ type: 'update_settings', settings: { [grp.dataset.hset]: btn.dataset.val } });
  });
});
$('hKidsHintsCheck')?.addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { kidsHints: e.target.checked } });
});
$('hCoopSuperCheck')?.addEventListener('change', (e) => {
  send({ type: 'update_settings', settings: { coopSuper: e.target.checked } });
});
$('hStartGameBtn')?.addEventListener('click', () => {
  vibrate(50);
  send({ type: 'start_game' });
});
$('hBackLobbyBtn')?.addEventListener('click', () => {
  vibrate(25);
  $('exitConfirmModal')?.classList.remove('hidden');
});
$('exitCancelBtn')?.addEventListener('click', () => {
  $('exitConfirmModal')?.classList.add('hidden');
});
$('exitConfirmBtn')?.addEventListener('click', () => {
  vibrate(45);
  $('exitConfirmModal')?.classList.add('hidden');
  send({ type: 'back_to_lobby' });
});
$('exitConfirmModal')?.addEventListener('click', (e) => {
  if (e.target === $('exitConfirmModal')) {
    $('exitConfirmModal').classList.add('hidden');
  }
});

// ---------------- Render ----------------
function renderUI() {
  if (!state) return;

  if (role === 'host') {
    $('joinView').classList.add('hidden');
    $('playerView').classList.add('hidden');
    $('hostView').classList.remove('hidden');
    renderHost();
    return;
  }

  const me = state.players.find((p) => p.id === myId);
  if (!me) {
    $('joinView').classList.remove('hidden');
    $('playerView').classList.add('hidden');
    $('hostView').classList.add('hidden');
    renderTeamPicker();
    return;
  }

  $('joinView').classList.add('hidden');
  $('hostView').classList.add('hidden');
  $('playerView').classList.remove('hidden');

  const myMember = Array.isArray(me.members) ? me.members.find((m) => m.id === myMemberId) : null;
  $('playerBadge').style.setProperty('--p-color', me.color);
  $('myAvatar').textContent = myMember ? myMember.avatar : me.avatar;
  $('myName').textContent = me.isTeam && myMember
    ? `${myMember.name} • ${me.avatar} ${me.name}`
    : me.name;
  $('myScore').textContent = me.score.toLocaleString();

  const tmRow = $('myTeammatesRow');
  if (me.isTeam && Array.isArray(me.members) && me.members.length > 0) {
    tmRow.classList.remove('hidden');
    tmRow.innerHTML = me.members
      .map((m) => `<span class="tm-badge">${m.avatar} ${escapeHtml(m.name)}${m.ready ? ' ✓' : ''}</span>`)
      .join('');
  } else {
    tmRow.classList.add('hidden');
  }

  // Hide all sub-panels
  ['pLobby', 'pBuzzer', 'pAnswer', 'pWindowPicker', 'pSuper', 'pWait'].forEach((id) => $(id).classList.add('hidden'));

  const p = state.phase;
  $('myPhaseHint').textContent = p.replace(/_/g, ' ');

  if (p === 'LOBBY') {
    $('pLobby').classList.remove('hidden');
    const isMyReady = myMember ? Boolean(myMember.ready) : Boolean(me.ready);
    $('readyBtn').classList.toggle('ready-on', isMyReady);
    $('readyBtn').textContent = isMyReady ? '✅ Ready! (Tap to cancel)' : "✅ I'm Ready!";
    return;
  }

  if (p === 'STARTER_PLAYING' || p === 'TIEBREAKER' || p === 'BONUS_TOSSUP') {
    $('pBuzzer').classList.remove('hidden');
    const awaitingReveal =
      (p === 'STARTER_PLAYING' || p === 'TIEBREAKER') &&
      Boolean(state.hasHost) &&
      state.starterTimer &&
      !state.starterTimer.running &&
      (state.starterTimer.elapsedMs || 0) === 0;
    const canBuzz = !awaitingReveal && !me.lockedOut && (p !== 'TIEBREAKER' || state.superGame.eligibleIds.includes(me.id));
    $('buzzBtn').disabled = !canBuzz;
    $('buzzBtn').innerHTML = '<span>BUZZ!</span>';
    $('buzzerStatusText').textContent = awaitingReveal
      ? '👀 EYES ON THE TV — WAITING FOR HOST!'
      : me.lockedOut
        ? 'LOCKED OUT — wait for next clue!'
        : p === 'BONUS_TOSSUP'
          ? 'BONUS TOSS-UP — BUZZ LIVE!'
          : 'SAY WHAT YOU SEE — BUZZ IN!';
    $('buzzerStatusText').classList.toggle('active', canBuzz);
    return;
  }

  if (p === 'STARTER_BUZZED' || p === 'BONUS_TOSSUP_BUZZED') {
    if (state.buzzedPlayerId === me.id) {
      $('pAnswer').classList.remove('hidden');
      const bm = state.buzzedMember;
      const iBuzzed = !bm || !myMemberId || bm.id === myMemberId;
      $('answerPrompt').textContent = state.lastGuessResult === 'pending' && state.hasHost
        ? '📣 Sent to Host — waiting for verdict!'
        : state.lastGuessResult === 'close'
          ? "GOOD, BUT NOT RIGHT! Try again!"
          : iBuzzed
            ? 'YOU BUZZED FIRST! ⚡'
            : `${bm.avatar} ${bm.name.toUpperCase()} BUZZED FOR YOUR TEAM! Help answer!`;
      $('passBonusBtn').classList.add('hidden');
      $('selfJudgeRow').classList.toggle('hidden', !(state.settings.answerMode === 'voice' && !state.hasHost));
    } else {
      const bz = state.players.find((x) => x.id === state.buzzedPlayerId);
      const bzName = bz && bz.isTeam && state.buzzedMember
        ? `${state.buzzedMember.name} (${bz.name})`
        : (bz?.name || 'Someone');
      $('pWait').classList.remove('hidden');
      $('pWaitMsg').textContent = `${bzName} buzzed in! Stay ready in case they miss!`;
    }
    return;
  }

  if (p === 'BONUS_PICK') {
    const canStop = state.bonus.controllerId === me.id || !state.bonus.controllerId;
    if (canStop) {
      $('pBuzzer').classList.remove('hidden');
      $('buzzBtn').disabled = false;
      $('buzzBtn').innerHTML = '<span>STOP!</span>';
      $('buzzerStatusText').textContent = state.bonus.controllerId === me.id
        ? '🎯 PRESS YOUR BUZZER TO REMOVE A TILE!'
        : '🎯 ANYONE: PRESS BUZZER TO REMOVE A TILE!';
      $('buzzerStatusText').classList.add('active');
    } else {
      const ctrl = state.players.find((x) => x.id === state.bonus.controllerId);
      $('pWait').classList.remove('hidden');
      $('pWaitMsg').textContent = ctrl
        ? `${ctrl.name} is pressing their buzzer to stop the Final Board…`
        : 'Watch the TV — stopping on a window for an open-buzz guess!';
    }
    return;
  }

  if (p === 'BONUS_GUESS') {
    if (state.bonus.controllerId === me.id) {
      $('pAnswer').classList.remove('hidden');
      $('answerPrompt').textContent = state.lastGuessResult === 'pending' && state.hasHost
        ? '📣 Sent to Host — waiting for verdict!'
        : `FINAL CATCHPHRASE (${state.bonus.revealedTiles.length}/9 open) — FREE GUESS!`;
      $('passBonusBtn').classList.toggle('hidden', Boolean(state.hasHost));
      $('selfJudgeRow').classList.toggle('hidden', !(state.settings.answerMode === 'voice' && !state.hasHost));
    } else {
      const ctrl = state.players.find((x) => x.id === state.bonus.controllerId);
      $('pWait').classList.remove('hidden');
      $('pWaitMsg').textContent = `${ctrl?.name || 'Winner'} is guessing the Final Catchphrase…`;
    }
    return;
  }

  if (p === 'SUPER_PLAYING') {
    const canPlay = state.settings.coopSuper || state.superGame.finalistId === me.id;
    if (canPlay) {
      $('pSuper').classList.remove('hidden');
      $('pSuperClock').textContent = (state.superGame.timeRemainingMs / 1000).toFixed(1);
      const activeIdx = state.superGame.activeCellIndex;
      if (activeIdx === null) {
        $('pSuperGrid').classList.remove('hidden');
        $('pSuperAnswer').classList.add('hidden');
        $('pSuperGrid').innerHTML = state.superGame.cells
          .map((c) => {
            const cls = ['psg-btn', c.index === 12 ? 'center' : '', c.status === 'solved' ? 'solved' : '', c.status === 'passed' ? 'passed' : ''].filter(Boolean).join(' ');
            return `<button type="button" class="${cls}" data-idx="${c.index}" ${c.status === 'solved' ? 'disabled' : ''}>${c.index === 12 && c.status === 'closed' ? '★M' : c.status === 'solved' ? '✓' : c.letter}</button>`;
          })
          .join('');
        $('pSuperGrid').querySelectorAll('.psg-btn').forEach((b) => {
          b.addEventListener('click', () => {
            vibrate(25);
            send({ type: 'select_super_cell', index: Number(b.dataset.idx) });
          });
        });
      } else {
        $('pSuperGrid').classList.add('hidden');
        $('pSuperAnswer').classList.remove('hidden');
        const cell = state.superGame.cells[activeIdx];
        $('pSuperCellTitle').textContent = state.lastGuessResult === 'pending' && state.hasHost
          ? `Square ${cell?.letter || ''} — Sent to Host!`
          : `Square ${cell?.letter || ''} — ${cell?.category || ''}`;
        $('passSuperBtn').classList.toggle('hidden', Boolean(state.hasHost));
      }
    } else {
      $('pWait').classList.remove('hidden');
      $('pWaitMsg').textContent = 'Cheer on the Super Catchphrase finalist!';
    }
    return;
  }

  if (p === 'GAME_OVER') {
    $('pWait').classList.remove('hidden');
    $('pWaitMsg').textContent = `Final Score: ${me.score.toLocaleString()} PTS! Watch the TV for awards!`;
    return;
  }

  // Round intro / reveals
  $('pWait').classList.remove('hidden');
  $('pWaitMsg').textContent = state.chippyLine || 'Eyes on the TV screen!';
}

function renderHost() {
  const p = state.phase;
  const openCount = state.bonus?.revealedTiles?.length || 0;
  $('hostPhaseLabel').textContent = p.replace(/_/g, ' ');
  const bz = state.players.find((pl) => pl.id === state.buzzedPlayerId);
  const bzLabel = bz
    ? (bz.isTeam && state.buzzedMember ? `${state.buzzedMember.name} (${bz.name})` : bz.name)
    : null;
  $('hostBuzzInfo').textContent = bzLabel
    ? `🔔 ${bzLabel} buzzed in!`
    : p === 'LOBBY'
      ? `${state.players.length} Podium(s) ready`
      : `Round ${state.round}/${state.totalRounds} • ${openCount}/9 windows open`;

  // Lobby settings card
  const inLobby = p === 'LOBBY';
  $('hostLobbyCard').classList.toggle('hidden', !inLobby);
  $('hBackLobbyBtn').classList.toggle('hidden', inLobby);
  if (inLobby) {
    document.querySelectorAll('.hl-seg').forEach((grp) => {
      const key = grp.dataset.hset;
      grp.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('active', state.settings[key] === b.dataset.val);
      });
    });
    const allB = document.querySelector('.hl-seg[data-hset="pack"] button[data-val="all"]');
    if (allB) allB.textContent = `All (${state.builtinPuzzleCount || 162})`;
    const xmB = document.querySelector('.hl-seg[data-hset="pack"] button[data-val="christmas"]');
    if (xmB) xmB.textContent = `🎄 Xmas (${state.christmasPuzzleCount || 42})`;
    $('hKidsHintsCheck').checked = Boolean(state.settings.kidsHints);
    $('hCoopSuperCheck').checked = Boolean(state.settings.coopSuper);
  }

  // Secret answer card
  if (state.hostSecret) {
    $('hostSecretCard').classList.remove('hidden');
    $('hostSecretAnswer').textContent = state.hostSecret.answer;
    $('hostSecretExplain').textContent = state.hostSecret.explain || '';
    const lg = $('hostLastGuess');
    if (state.lastGuessText) {
      lg.classList.remove('hidden');
      lg.textContent = `💬 Typed: "${state.lastGuessText}"`;
    } else lg.classList.add('hidden');
  } else {
    $('hostSecretCard').classList.add('hidden');
  }

  // Host Final Board Randomizer Status (BONUS_PICK — player stops via their own buzzer)
  const inPick = p === 'BONUS_PICK';
  $('hostWindowCard').classList.toggle('hidden', !inPick);
  if (inPick) {
    const ctrl = state.players.find((x) => x.id === state.bonus.controllerId);
    $('hostWindowPrompt').textContent = ctrl
      ? `🎯 Random selector running — waiting for ${ctrl.name} to press their buzzer!`
      : '🎯 Random selector running — waiting for a player to press their buzzer!';
  }

  // Host 5x5 Super Catchphrase grid card
  const showHostSuper = p === 'SUPER_PLAYING' && state.superGame.activeCellIndex === null;
  $('hostSuperCard').classList.toggle('hidden', !showHostSuper);
  if (showHostSuper) {
    $('hSuperClock').textContent = (state.superGame.timeRemainingMs / 1000).toFixed(1);
    $('hostSuperGrid').innerHTML = state.superGame.cells
      .map((c) => {
        const cls = ['psg-btn', c.index === 12 ? 'center' : '', c.status === 'solved' ? 'solved' : '', c.status === 'passed' ? 'passed' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-hsidx="${c.index}" ${c.status === 'solved' ? 'disabled' : ''}>${c.index === 12 && c.status === 'closed' ? '★M' : c.status === 'solved' ? '✓' : c.letter}</button>`;
      })
      .join('');
    $('hostSuperGrid').querySelectorAll('.psg-btn:not(:disabled)').forEach((b) => {
      b.addEventListener('click', () => {
        vibrate(25);
        send({ type: 'select_super_cell', index: Number(b.dataset.hsidx) });
      });
    });
  }

  // Context-aware Host action buttons
  const actionsEl = $('hostDynamicActions');
  const btns = [];
  if (p === 'ROUND_INTRO') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ Show Catchphrase #1</button>`);
  } else if (p === 'STARTER_PLAYING' || p === 'TIEBREAKER') {
    const st = state.starterTimer;
    const isCovered = Boolean(st && !st.running && (st.elapsedMs || 0) <= 0);
    if (st && !st.running) {
      const remSec = Math.ceil((st.remainingMs ?? st.maxMs) / 1000);
      const tLabel = isCovered
        ? `▶ Start Question & 20s Timer (${st.currentPoints} PTS)`
        : `▶ Resume ${remSec}s Timer (${st.currentPoints} PTS)`;
      btns.push(`<button class="h-btn h-gold h-span-2" data-ha="start_timer">${tLabel}</button>`);
    } else if (st && st.running) {
      const remSec = ((st.remainingMs ?? 0) / 1000).toFixed(1);
      btns.push(`<button id="hLiveTimerBtn" class="h-btn h-green h-span-2" type="button" disabled>⏱ ${remSec}s left • ${st.currentPoints} PTS</button>`);
    }
    if (!isCovered) {
      const hintLabel = (state.manualHintLevel || 0) === 0
        ? '💡 Show Letter Boxes'
        : (state.manualHintLevel || 0) === 1
          ? '💡 Show Text Hint'
          : '💡 All Hints Shown';
      btns.push(`<button class="h-btn h-blue h-span-2" data-ha="hint" ${(state.manualHintLevel || 0) >= 2 ? 'disabled' : ''}>${hintLabel}</button>`);
    }
  } else if (p === 'STARTER_BUZZED' || p === 'BONUS_TOSSUP_BUZZED') {
    btns.push(`<button class="h-btn h-green" data-ha="correct">✅ CORRECT!</button>`);
    btns.push(`<button class="h-btn h-amber" data-ha="close">🤏 GOOD, NOT RIGHT!</button>`);
    btns.push(`<button class="h-btn h-red" data-ha="wrong">❌ WRONG (Lock Out)</button>`);
  } else if (p === 'STARTER_REVEAL') {
    const label = state.reveal?.winnerId ? '▶ Start Final Board Randomizer' : '▶ Start Final Board Randomizer (Open Buzz)';
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">${label}</button>`);
  } else if (p === 'BONUS_GUESS') {
    btns.push(`<button class="h-btn h-green" data-ha="correct">✅ CORRECT! (Final Catchphrase!)</button>`);
    btns.push(`<button class="h-btn h-amber" data-ha="close">🤏 GOOD, NOT RIGHT!</button>`);
    btns.push(`<button class="h-btn h-blue" data-ha="pass_bonus">${openCount < 9 ? '▶ Pass / Next Catchphrase' : '▶ End Guess'}</button>`);
  } else if (p === 'BONUS_TOSSUP') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">${openCount < 9 ? '▶ Next Catchphrase (Keep Windows Open)' : '⏭ Reveal Final Answer'}</button>`);
    if (openCount < 9) {
      btns.push(`<button class="h-btn h-slate h-span-2" data-ha="force_reveal">⏭ Reveal Final Answer Now</button>`);
    }
  } else if (p === 'BONUS_REVEAL') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ Continue to Next Round / Finale</button>`);
  } else if (p === 'SUPER_INTRO') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="next">▶ START 60s SUPER CLOCK!</button>`);
  } else if (p === 'SUPER_PLAYING') {
    if (state.superGame.activeCellIndex !== null) {
      btns.push(`<button class="h-btn h-green" data-ha="correct">✅ CORRECT! (+250)</button>`);
      btns.push(`<button class="h-btn h-amber" data-ha="close">🤏 GOOD, NOT RIGHT</button>`);
      btns.push(`<button class="h-btn h-slate" data-ha="pass_super">↩ PASS / Grid</button>`);
    }
    btns.push(`<button class="h-btn h-blue h-span-2" data-ha="pause">${state.superGame.paused ? '▶ Resume 60s Clock' : '⏸ Pause 60s Clock'}</button>`);
  } else if (p === 'GAME_OVER') {
    btns.push(`<button class="h-btn h-gold h-span-2" data-ha="start">🎬 Play Again (Fresh Puzzles)</button>`);
  }
  actionsEl.classList.toggle('hidden', btns.length === 0);
  actionsEl.innerHTML = btns.join('');
  actionsEl.querySelectorAll('button[data-ha]').forEach((b) => {
    b.addEventListener('click', () => {
      const a = b.dataset.ha;
      vibrate(35);
      if (a === 'correct' || a === 'close' || a === 'wrong') send({ type: 'judge', verdict: a });
      else if (a === 'next') send({ type: 'next' });
      else if (a === 'force_reveal') send({ type: 'skip', forceReveal: true });
      else if (a === 'hint') send({ type: 'reveal_hint' });
      else if (a === 'start_timer') send({ type: 'start_starter_timer' });
      else if (a === 'pass_bonus') send({ type: 'pass_bonus' });
      else if (a === 'pass_super') send({ type: 'pass_super_cell' });
      else if (a === 'pause') send({ type: 'toggle_super_pause' });
      else if (a === 'start') send({ type: 'start_game' });
    });
  });

  $('hostPlayersList').innerHTML = state.players
    .map((pl) => {
      const roster = pl.isTeam && pl.members?.length
        ? `<div class="hp-members">${pl.members.map((m) => `${m.avatar} ${escapeHtml(m.name)}`).join(' • ')}</div>`
        : '';
      return `<div class="hp-row"><div><div>${pl.avatar} ${escapeHtml(pl.name)}</div>${roster}</div><span>${pl.score.toLocaleString()} pts</span></div>`;
    })
    .join('');
}

// Smooth answer countdown bar & live Host starter timer
setInterval(() => {
  if (!state) return;
  const nowServer = Date.now() + serverOffsetMs;
  if (state.starterTimer && (state.phase === 'STARTER_PLAYING' || state.phase === 'TIEBREAKER' || state.phase === 'STARTER_BUZZED')) {
    const st = state.starterTimer;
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
    const hBtn = $('hLiveTimerBtn');
    if (hBtn && st.running) {
      const inFull = elapsedMs <= (st.fullPtsMs || 5000);
      hBtn.textContent = `⏱ ${(remMs / 1000).toFixed(1)}s left • ${inFull ? 'FULL ' : ''}${pts} PTS`;
    }
    if (state.phase === 'STARTER_BUZZED' && state.timerEndsAt > 0 && state.timerDurationMs > 0) {
      const rem = Math.max(0, state.timerEndsAt - nowServer);
      $('pTimerFill').style.width = `${Math.min(100, (rem / state.timerDurationMs) * 100)}%`;
    }
  } else if (state.timerEndsAt > 0 && state.timerDurationMs > 0) {
    const rem = Math.max(0, state.timerEndsAt - nowServer);
    $('pTimerFill').style.width = `${Math.min(100, (rem / state.timerDurationMs) * 100)}%`;
  }
}, 120);
