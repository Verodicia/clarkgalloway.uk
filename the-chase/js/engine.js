// Authoritative browser-side game engine for The Chase — Family Edition.
// Runs inside the TV tab and syncs to phones (Contestants, Human Chaser, Show Host MC)
// over Supabase Realtime Broadcast.
import { QUESTIONS, CHASERS } from '../shared/questions.js';

const PLAYER_COLORS = ['#38bdf8', '#facc15', '#4ade80', '#f472b6', '#c084fc', '#fb923c', '#2dd4bf', '#ff4d6d'];
const PLAYER_AVATARS = ['😎', '🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🤖', '🐯', '🐧', '🦖', '⭐'];

const HOME_STEP = 7; // 0 = Chaser start, 1..6 = board steps, 7 = Home & Banked
const H2H_LOCK_COUNTDOWN_MS = 5000;
const FINAL_DURATION_MS = 120000; // 2:00 Final Chase
const PUSHBACK_MS = 12000;

function randomHex(byteLen = 4) {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function randRange(min, max) {
  return min + Math.floor(Math.random() * Math.max(1, max - min));
}

export function createChaseEngine(options = {}) {
  const onSendDirect = typeof options.onSendDirect === 'function' ? options.onSendDirect : () => {};
  const onBroadcastState = typeof options.onBroadcastState === 'function' ? options.onBroadcastState : () => {};
  const onBroadcastEvent = typeof options.onBroadcastEvent === 'function' ? options.onBroadcastEvent : () => {};

  const clientMap = new Map(); // clientId -> { id, role, playerId, lastSeen, readyState }
  const players = new Map();   // playerId -> playerObj
  const tokenToPlayerId = new Map();
  const usedQuestionIds = new Set();

  let phaseTimer = null;
  let aiTimer = null;
  let clockInterval = null;

  const game = {
    phase: 'LOBBY',
    settings: {
      chaserId: 'random',   // 'random' | chaser.id
      pack: 'all',          // 'all' | 'easy' | 'christmas'
      cashSeconds: 60,      // 60 | 45
      quickMode: false,     // false = each player does Cash Builder + H2H; true = 1 shared Cash Builder + H2H
    },
    chaser: CHASERS[0],
    humanChaserName: null,
    humanChaserClientId: null,

    // Progression & pot
    prizePot: 0,
    turnOrder: [],          // array of playerIds
    currentTurnIdx: 0,
    activePlayerId: null,

    // Cash Builder
    cashBuilt: 0,
    cashCorrectCount: 0,
    timerEndsAt: 0,
    timerDurationMs: 0,

    // Offers
    offers: null,           // { high: { amount, step }, middle: { amount, step }, low: { amount, step } }
    teamAdvice: [],         // [{ playerName, avatar, text }]
    selectedOffer: null,    // { tier, amount, startStep }

    // Head-to-Head 7-step board
    playerPos: 3,
    chaserPos: 0,
    playerChoice: null,     // 0 | 1 | 2 | null
    chaserChoice: null,     // 0 | 1 | 2 | null
    h2hLockEndsAt: 0,
    h2hLastReveal: null,    // { correctIndex, playerChoice, chaserChoice, playerCorrect, chaserCorrect, outcome }
    h2hOutcome: null,       // { result: 'banked'|'caught', amount, playerName, isLazarus }

    // Active question (private answerIndex stripped for non-host until revealed)
    activeQuestion: null,

    // Final Chase
    finalistIds: [],
    isLazarus: false,
    finalTeamScore: 0,
    finalChaserScore: 0,
    finalTimeRemainingMs: FINAL_DURATION_MS,
    finalClockRunning: false,
    finalLastTickAt: 0,
    finalBuzzedPlayerId: null,
    pushbackQuestion: null,
    pushbackResult: null,   // { correct, text }
    finalWinner: null,      // 'team' | 'chaser'

    // Presentation
    hostLine: 'Welcome to The Chase! Scan the QR code to join the team!',
    banner: null,           // { id, kind, title, subtitle, expiresAt }
  };

  function clearTimers() {
    if (phaseTimer) { clearTimeout(phaseTimer); phaseTimer = null; }
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    if (clockInterval) { clearInterval(clockInterval); clockInterval = null; }
  }

  function setBanner(kind, title, subtitle = '', durationMs = 2200) {
    game.banner = {
      id: randomHex(3),
      kind,
      title,
      subtitle,
      expiresAt: Date.now() + durationMs,
    };
  }

  function getOrCreateClient(clientId, defaultRole = 'player') {
    let c = clientMap.get(clientId);
    if (!c) {
      c = { id: clientId, role: defaultRole, playerId: null, readyState: 1, lastSeen: Date.now() };
      clientMap.set(clientId, c);
    } else {
      c.readyState = 1;
      c.lastSeen = Date.now();
    }
    return c;
  }

  function hasConnectedHost() {
    for (const c of clientMap.values()) {
      if (c.role === 'host' && c.readyState === 1) return true;
    }
    return false;
  }

  function hasHumanChaser() {
    if (!game.humanChaserClientId) return false;
    const c = clientMap.get(game.humanChaserClientId);
    return Boolean(c && c.role === 'chaser' && c.readyState === 1);
  }

  function canControl(client) {
    if (hasConnectedHost()) return client.role === 'host';
    return client.role === 'host' || client.role === 'tv';
  }

  function pickQuestion() {
    let pool = QUESTIONS;
    if (game.settings.pack === 'easy') {
      const easy = QUESTIONS.filter((q) => q.difficulty === 'easy');
      if (easy.length >= 20) pool = easy;
    } else if (game.settings.pack === 'christmas') {
      const xmas = QUESTIONS.filter((q) => q.holiday === 'christmas');
      if (xmas.length >= 10) pool = xmas;
    }
    let avail = pool.filter((q) => !usedQuestionIds.has(q.id));
    if (avail.length === 0) {
      usedQuestionIds.clear();
      avail = pool;
    }
    const q = avail[Math.floor(Math.random() * avail.length)];
    usedQuestionIds.add(q.id);
    return q;
  }

  function pickChaser() {
    if (game.settings.chaserId === 'random') {
      return CHASERS[Math.floor(Math.random() * CHASERS.length)];
    }
    return CHASERS.find((c) => c.id === game.settings.chaserId) || CHASERS[0];
  }

  function buildPublicQuestion(q, revealAnswer = false) {
    if (!q) return null;
    return {
      id: q.id,
      q: q.q,
      choices: q.choices,
      category: q.category,
      difficulty: q.difficulty,
      answerIndex: revealAnswer ? q.answerIndex : null,
    };
  }

  function buildStateFor(role = 'tv', playerId = null) {
    const now = Date.now();
    const isHost = role === 'host';
    const revealAnswer = game.phase === 'H2H_REVEAL';
    const currentQ = game.phase === 'FINAL_PUSHBACK' ? game.pushbackQuestion : game.activeQuestion;

    const payload = {
      type: 'state',
      serverTime: now,
      phase: game.phase,
      settings: game.settings,
      hasHost: hasConnectedHost(),
      hasHumanChaser: hasHumanChaser(),
      humanChaserName: hasHumanChaser() ? game.humanChaserName : null,
      chaser: {
        id: game.chaser.id,
        name: hasHumanChaser() ? `${game.humanChaserName} (Chaser)` : game.chaser.name,
        avatar: game.chaser.avatar,
        tagline: game.chaser.tagline,
        color: game.chaser.color,
      },
      chasers: CHASERS.map((c) => ({ id: c.id, name: c.name, avatar: c.avatar, tagline: c.tagline })),
      players: Array.from(players.values())
        .sort((a, b) => a.seat - b.seat)
        .map((p) => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          color: p.color,
          seat: p.seat,
          isLocal: p.isLocal,
          connected: p.isLocal ? true : p.connected,
          ready: p.ready,
          status: p.status,
          cashBuilt: p.cashBuilt,
          bankedAmount: p.bankedAmount,
          finalCorrect: p.finalCorrect,
        })),
      youId: playerId,
      prizePot: game.prizePot,
      activePlayerId: game.activePlayerId,
      currentTurnIdx: game.currentTurnIdx,
      totalTurns: game.turnOrder.length,
      cashBuilt: game.cashBuilt,
      cashCorrectCount: game.cashCorrectCount,
      timerEndsAt: game.timerEndsAt,
      timerDurationMs: game.timerDurationMs,
      offers: game.offers,
      teamAdvice: game.teamAdvice.slice(-6),
      selectedOffer: game.selectedOffer,
      board: {
        homeStep: HOME_STEP,
        playerPos: game.playerPos,
        chaserPos: game.chaserPos,
        playerLocked: game.playerChoice !== null,
        chaserLocked: game.chaserChoice !== null,
        playerChoice: revealAnswer ? game.playerChoice : null,
        chaserChoice: revealAnswer ? game.chaserChoice : null,
        lockEndsAt: game.h2hLockEndsAt,
        lastReveal: game.h2hLastReveal,
        outcome: game.h2hOutcome,
      },
      question: buildPublicQuestion(currentQ, revealAnswer),
      finalChase: {
        finalistIds: game.finalistIds,
        isLazarus: game.isLazarus,
        teamScore: game.finalTeamScore,
        chaserScore: game.finalChaserScore,
        timeRemainingMs: Math.max(0, Math.round(game.finalTimeRemainingMs)),
        clockRunning: game.finalClockRunning,
        buzzedPlayerId: game.finalBuzzedPlayerId,
        pushbackResult: game.pushbackResult,
        winner: game.finalWinner,
      },
      hostLine: game.hostLine,
      banner: game.banner && game.banner.expiresAt > now ? game.banner : null,
      questionCount: QUESTIONS.length,
      christmasQuestionCount: QUESTIONS.filter((q) => q.holiday === 'christmas').length,
    };

    if (isHost && currentQ) {
      payload.hostSecret = {
        answerIndex: currentQ.answerIndex,
        answerText: currentQ.choices[currentQ.answerIndex],
        letter: ['A', 'B', 'C'][currentQ.answerIndex],
      };
    }
    return payload;
  }

  function broadcastState() {
    onBroadcastState('__tv__', buildStateFor('tv', null), 'tv');
    for (const c of clientMap.values()) {
      if (c.id === '__tv__' || c.readyState !== 1) continue;
      onBroadcastState(c.id, buildStateFor(c.role, c.playerId), c.role);
    }
  }

  function emitEvent(eventName, data = {}) {
    onBroadcastEvent({ type: 'event', event: eventName, data });
  }

  // -------------------- Game Flow --------------------

  function startGame() {
    if (players.size === 0) {
      addLocalPlayer('Team 1');
    }
    clearTimers();
    usedQuestionIds.clear();
    game.chaser = pickChaser();
    game.prizePot = 0;
    game.finalistIds = [];
    game.isLazarus = false;
    game.finalWinner = null;
    game.h2hOutcome = null;
    game.h2hLastReveal = null;

    const list = Array.from(players.values()).sort((a, b) => a.seat - b.seat);
    list.forEach((p) => {
      p.status = 'waiting';
      p.cashBuilt = 0;
      p.bankedAmount = 0;
      p.finalCorrect = 0;
    });
    game.turnOrder = game.settings.quickMode ? [list[0].id] : list.map((p) => p.id);
    game.currentTurnIdx = 0;
    emitEvent('sound', { name: 'intro' });
    startCashBuilderIntro();
  }

  function startCashBuilderIntro() {
    clearTimers();
    const pid = game.turnOrder[game.currentTurnIdx];
    const p = players.get(pid);
    if (!p) {
      prepareFinalChase();
      return;
    }
    p.status = 'playing';
    game.activePlayerId = pid;
    game.cashBuilt = 0;
    game.cashCorrectCount = 0;
    game.activeQuestion = null;
    game.offers = null;
    game.selectedOffer = null;
    game.teamAdvice = [];
    game.h2hLastReveal = null;
    game.h2hOutcome = null;
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    game.phase = 'CASH_BUILDER_INTRO';
    const secs = game.settings.cashSeconds || 60;
    game.hostLine = `${p.name}, step up to the podium! ${secs} seconds on the clock — £1,000 for every right answer!`;
    setBanner('intro', `${p.avatar} ${p.name.toUpperCase()}`, `Cash Builder — ${secs}s (£1,000 per question)`, 2600);
    broadcastState();
  }

  function beginCashBuilderClock() {
    if (game.phase !== 'CASH_BUILDER_INTRO') return;
    clearTimers();
    const secs = game.settings.cashSeconds || 60;
    const durMs = secs * 1000;
    game.phase = 'CASH_BUILDER';
    game.activeQuestion = pickQuestion();
    game.timerDurationMs = durMs;
    game.timerEndsAt = Date.now() + durMs;
    game.hostLine = 'Your time starts… NOW!';
    emitEvent('sound', { name: 'intro' });
    broadcastState();

    phaseTimer = setTimeout(() => {
      if (game.phase === 'CASH_BUILDER') {
        finishCashBuilder();
      }
    }, durMs);
  }

  function handleCashBuilderAnswer(choiceIndex) {
    if (game.phase !== 'CASH_BUILDER' || !game.activeQuestion) return;
    const p = players.get(game.activePlayerId);
    const isCorrect = choiceIndex === game.activeQuestion.answerIndex;
    if (isCorrect) {
      game.cashBuilt += 1000;
      game.cashCorrectCount += 1;
      if (p) p.cashBuilt = game.cashBuilt;
      emitEvent('sound', { name: 'correct' });
      setBanner('correct', '+£1,000!', `Total: £${game.cashBuilt.toLocaleString()}`, 900);
    } else {
      const rightTxt = game.activeQuestion.choices[game.activeQuestion.answerIndex];
      emitEvent('sound', { name: 'wrong' });
      setBanner('wrong', choiceIndex === -1 ? 'PASSED' : 'INCORRECT', `Answer: ${rightTxt}`, 1100);
    }
    game.activeQuestion = pickQuestion();
    broadcastState();
  }

  function finishCashBuilder() {
    clearTimers();
    const p = players.get(game.activePlayerId);
    if (p) p.cashBuilt = game.cashBuilt;
    const mid = Math.max(1000, game.cashBuilt);
    const high = Math.max(20000, mid * 3);
    const low = game.prizePot >= 4000 ? -1000 : Math.max(500, Math.round((mid * 0.25) / 500) * 500);
    game.offers = {
      high: { tier: 'high', amount: high, startStep: 2, label: 'HIGH OFFER (1 Step Closer to Chaser)' },
      middle: { tier: 'middle', amount: mid, startStep: 3, label: 'MIDDLE OFFER (Earned in Cash Builder)' },
      low: { tier: 'low', amount: low, startStep: 4, label: 'LOW OFFER (1 Step Closer to Home)' },
    };
    game.teamAdvice = [];
    game.activeQuestion = null;
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    game.phase = 'OFFERS';
    const cName = hasHumanChaser() ? game.humanChaserName : game.chaser.name;
    game.hostLine = `Time's up! You built £${game.cashBuilt.toLocaleString()}. ${cName} steps out with your offers — ask your team!`;
    setBanner('chaser', `${game.chaser.avatar} ${cName.toUpperCase()}`, `Offers: £${high.toLocaleString()} • £${mid.toLocaleString()} • ${low < 0 ? `-£${Math.abs(low).toLocaleString()}` : `£${low.toLocaleString()}`}`, 3000);
    emitEvent('sound', { name: 'chaserStep' });
    broadcastState();
  }

  function selectOffer(tier) {
    if (game.phase !== 'OFFERS' || !game.offers || !game.offers[tier]) return;
    const chosen = game.offers[tier];
    game.selectedOffer = chosen;
    game.playerPos = chosen.startStep;
    game.chaserPos = 0;
    const p = players.get(game.activePlayerId);
    const amtStr = chosen.amount < 0 ? `-£${Math.abs(chosen.amount).toLocaleString()}` : `£${chosen.amount.toLocaleString()}`;
    setBanner('intro', `${p?.name?.toUpperCase() || 'PLAYER'} TAKES ${amtStr}!`, 'The Chase is ON!', 2000);
    emitEvent('sound', { name: 'intro' });
    startH2HQuestion();
  }

  function startH2HQuestion() {
    clearTimers();
    game.phase = 'H2H_QUESTION';
    game.activeQuestion = pickQuestion();
    game.playerChoice = null;
    game.chaserChoice = null;
    game.h2hLockEndsAt = 0;
    game.h2hLastReveal = null;
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    const p = players.get(game.activePlayerId);
    game.hostLine = `${p?.name || 'Contestant'} vs ${hasHumanChaser() ? game.humanChaserName : game.chaser.name} — lock in A, B, or C!`;
    broadcastState();

    // Schedule AI Chaser answer if no Human Chaser is connected
    if (!hasHumanChaser()) {
      const [minD, maxD] = game.chaser.h2hDelayMs || [2200, 4400];
      const delay = randRange(minD, maxD);
      aiTimer = setTimeout(() => {
        if (game.phase !== 'H2H_QUESTION' || game.chaserChoice !== null || !game.activeQuestion) return;
        const right = game.activeQuestion.answerIndex;
        let pick = right;
        if (Math.random() > game.chaser.accuracy) {
          const wrongs = [0, 1, 2].filter((i) => i !== right);
          pick = wrongs[Math.floor(Math.random() * wrongs.length)];
        }
        lockH2HChoice('chaser', pick);
      }, delay);
    }
  }

  function lockH2HChoice(side, choiceIdx) {
    if (game.phase !== 'H2H_QUESTION') return;
    if (![0, 1, 2].includes(choiceIdx)) return;
    if (side === 'player') {
      if (game.playerChoice !== null) return;
      game.playerChoice = choiceIdx;
    } else {
      if (game.chaserChoice !== null) return;
      game.chaserChoice = choiceIdx;
    }
    emitEvent('sound', { name: 'lock' });

    if (game.playerChoice !== null && game.chaserChoice !== null) {
      resolveH2HQuestion();
      return;
    }

    // Start 5-second countdown for the other side
    if (!game.h2hLockEndsAt) {
      game.h2hLockEndsAt = Date.now() + H2H_LOCK_COUNTDOWN_MS;
      game.timerEndsAt = game.h2hLockEndsAt;
      game.timerDurationMs = H2H_LOCK_COUNTDOWN_MS;
      const otherLabel = side === 'player' ? 'The Chaser' : (players.get(game.activePlayerId)?.name || 'Contestant');
      game.hostLine = `Locked in! ${otherLabel} has 5 seconds to answer!`;
      phaseTimer = setTimeout(() => {
        if (game.phase === 'H2H_QUESTION') {
          resolveH2HQuestion();
        }
      }, H2H_LOCK_COUNTDOWN_MS);
    }
    broadcastState();
  }

  function resolveH2HQuestion() {
    clearTimers();
    if (!game.activeQuestion) return;
    const correctIndex = game.activeQuestion.answerIndex;
    const playerCorrect = game.playerChoice === correctIndex;
    const chaserCorrect = game.chaserChoice === correctIndex;

    if (playerCorrect) game.playerPos += 1;
    if (chaserCorrect && game.playerPos < HOME_STEP) game.chaserPos += 1;

    const banked = game.playerPos >= HOME_STEP;
    const caught = !banked && game.chaserPos >= game.playerPos;

    game.phase = 'H2H_REVEAL';
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    game.h2hLockEndsAt = 0;
    game.h2hLastReveal = {
      correctIndex,
      correctText: game.activeQuestion.choices[correctIndex],
      playerChoice: game.playerChoice,
      chaserChoice: game.chaserChoice,
      playerCorrect,
      chaserCorrect,
      outcome: banked ? 'banked' : caught ? 'caught' : 'continue',
    };

    if (banked) {
      emitEvent('sound', { name: 'victory' });
      game.hostLine = `CORRECT! You've made it HOME and banked the cash!`;
    } else if (caught) {
      emitEvent('sound', { name: 'caught' });
      game.hostLine = `CAUGHT BY THE CHASER! For you, the Chase is over!`;
    } else if (playerCorrect && chaserCorrect) {
      emitEvent('sound', { name: 'stepDown' });
      game.hostLine = `Both right! Both move down one step!`;
    } else if (playerCorrect) {
      emitEvent('sound', { name: 'correct' });
      game.hostLine = `YES! You pull a step further ahead of The Chaser!`;
    } else if (chaserCorrect) {
      emitEvent('sound', { name: 'chaserStep' });
      game.hostLine = `Ooh! The Chaser closes the gap by one step!`;
    } else {
      emitEvent('sound', { name: 'wrong' });
      game.hostLine = `Both missed! Nobody moves on the board!`;
    }
    broadcastState();

    if (!hasConnectedHost()) {
      phaseTimer = setTimeout(() => {
        if (game.phase === 'H2H_REVEAL') advanceFromH2HReveal();
      }, 3400);
    }
  }

  function advanceFromH2HReveal() {
    clearTimers();
    const out = game.h2hLastReveal?.outcome;
    const p = players.get(game.activePlayerId);
    if (out === 'banked') {
      const amt = game.selectedOffer?.amount || 0;
      game.prizePot = Math.max(0, game.prizePot + amt);
      if (p) {
        p.status = 'banked';
        p.bankedAmount = amt;
      }
      if (game.settings.quickMode) {
        // In Quick Mode, all team members advance together!
        players.forEach((pl) => { pl.status = 'banked'; });
      }
      game.phase = 'H2H_OUTCOME';
      game.h2hOutcome = {
        result: 'banked',
        amount: amt,
        playerName: p?.name || 'Player',
        prizePot: game.prizePot,
      };
      setBanner('correct', 'HOME & BANKED!', `Team Prize Pot: £${game.prizePot.toLocaleString()}`, 2800);
      game.hostLine = `${p?.name || 'Player'} is through to The Final Chase! Prize Pot: £${game.prizePot.toLocaleString()}!`;
      broadcastState();
      if (!hasConnectedHost()) {
        phaseTimer = setTimeout(() => {
          if (game.phase === 'H2H_OUTCOME') advanceAfterH2HOutcome();
        }, 3200);
      }
      return;
    }

    if (out === 'caught') {
      if (p) p.status = 'caught';
      game.phase = 'H2H_OUTCOME';
      game.h2hOutcome = {
        result: 'caught',
        amount: 0,
        playerName: p?.name || 'Player',
        prizePot: game.prizePot,
      };
      setBanner('wrong', 'CAUGHT!', `For ${p?.name || 'you'}, the Chase is over!`, 2800);
      game.hostLine = `The Chaser caught ${p?.name || 'the contestant'}!`;
      broadcastState();
      if (!hasConnectedHost()) {
        phaseTimer = setTimeout(() => {
          if (game.phase === 'H2H_OUTCOME') advanceAfterH2HOutcome();
        }, 3200);
      }
      return;
    }

    startH2HQuestion();
  }

  function advanceAfterH2HOutcome() {
    clearTimers();
    game.currentTurnIdx += 1;
    if (game.currentTurnIdx < game.turnOrder.length) {
      startCashBuilderIntro();
    } else {
      prepareFinalChase();
    }
  }

  // -------------------- Final Chase --------------------

  function prepareFinalChase() {
    clearTimers();
    const survivors = Array.from(players.values()).filter((p) => p.status === 'banked');
    if (survivors.length === 0) {
      // Classic Lazarus rule! Bring back 1 nominated player (seat 0) for £1,000 per team member
      const all = Array.from(players.values()).sort((a, b) => a.seat - b.seat);
      const lazarus = all[0];
      if (lazarus) {
        lazarus.status = 'banked';
        game.finalistIds = [lazarus.id];
      }
      game.isLazarus = true;
      game.prizePot = Math.max(1000, all.length * 1000);
    } else {
      game.finalistIds = survivors.map((p) => p.id);
      game.isLazarus = false;
    }
    game.finalTeamScore = game.finalistIds.length; // 1-step head start per finalist!
    game.finalChaserScore = 0;
    game.finalTimeRemainingMs = FINAL_DURATION_MS;
    game.finalClockRunning = false;
    game.finalBuzzedPlayerId = null;
    game.pushbackQuestion = null;
    game.pushbackResult = null;
    game.activeQuestion = null;
    game.phase = 'FINAL_INTRO';
    game.hostLine = game.isLazarus
      ? `LAZARUS FINAL CHASE! Playing for £${game.prizePot.toLocaleString()} with a ${game.finalTeamScore}-step head start!`
      : `THE FINAL CHASE! ${game.finalistIds.length} finalist(s) playing for £${game.prizePot.toLocaleString()} with a ${game.finalTeamScore}-step head start!`;
    setBanner('intro', 'THE FINAL CHASE!', `£${game.prizePot.toLocaleString()} • ${game.finalTeamScore}-Step Head Start`, 3200);
    emitEvent('sound', { name: 'intro' });
    broadcastState();
  }

  function startFinalTeam() {
    if (game.phase !== 'FINAL_INTRO') return;
    clearTimers();
    game.phase = 'FINAL_TEAM';
    game.finalTimeRemainingMs = FINAL_DURATION_MS;
    game.finalClockRunning = true;
    game.finalLastTickAt = Date.now();
    game.finalBuzzedPlayerId = null;
    game.activeQuestion = pickQuestion();
    game.hostLine = '2 MINUTES ON THE CLOCK! Buzz in on your phone to answer!';
    emitEvent('sound', { name: 'intro' });
    broadcastState();

    clockInterval = setInterval(() => {
      if (game.phase !== 'FINAL_TEAM' || !game.finalClockRunning) return;
      const now = Date.now();
      const dt = now - game.finalLastTickAt;
      game.finalLastTickAt = now;
      game.finalTimeRemainingMs = Math.max(0, game.finalTimeRemainingMs - dt);
      if (game.finalTimeRemainingMs <= 0) {
        finishFinalTeam();
      } else {
        broadcastState();
      }
    }, 250);
  }

  function handleFinalBuzz(playerId) {
    if (game.phase !== 'FINAL_TEAM') return;
    if (!game.finalistIds.includes(playerId)) return;
    if (game.finalBuzzedPlayerId) return;
    game.finalBuzzedPlayerId = playerId;
    const p = players.get(playerId);
    game.hostLine = `🔔 ${p?.name || 'Finalist'} buzzed in! Lock in A, B, or C!`;
    emitEvent('sound', { name: 'buzz' });
    broadcastState();
  }

  function handleFinalTeamAnswer(choiceIndex) {
    if (game.phase !== 'FINAL_TEAM' || !game.activeQuestion) return;
    const isCorrect = choiceIndex === game.activeQuestion.answerIndex;
    const p = players.get(game.finalBuzzedPlayerId);
    if (isCorrect) {
      game.finalTeamScore += 1;
      if (p) p.finalCorrect += 1;
      emitEvent('sound', { name: 'correct' });
      setBanner('correct', `STEP ${game.finalTeamScore}!`, `${p ? p.name : 'Team'} got it!`, 900);
    } else {
      const rightTxt = game.activeQuestion.choices[game.activeQuestion.answerIndex];
      emitEvent('sound', { name: 'wrong' });
      setBanner('wrong', choiceIndex === -1 ? 'PASSED' : 'WRONG', `Answer: ${rightTxt}`, 1100);
    }
    game.finalBuzzedPlayerId = null;
    game.activeQuestion = pickQuestion();
    game.hostLine = `Target: ${game.finalTeamScore} steps! Keep buzzing!`;
    broadcastState();
  }

  function finishFinalTeam() {
    clearTimers();
    game.finalClockRunning = false;
    game.finalBuzzedPlayerId = null;
    game.activeQuestion = null;
    game.phase = 'FINAL_CHASER_INTRO';
    const cName = hasHumanChaser() ? game.humanChaserName : game.chaser.name;
    game.hostLine = `Time's up! You set a target of ${game.finalTeamScore} steps. Can ${cName} catch you in 2 minutes?`;
    setBanner('chaser', `TARGET: ${game.finalTeamScore} STEPS`, `${cName} has 2:00 to catch you!`, 3200);
    emitEvent('sound', { name: 'chaserStep' });
    broadcastState();
  }

  function startFinalChaser() {
    if (game.phase !== 'FINAL_CHASER_INTRO') return;
    clearTimers();
    game.phase = 'FINAL_CHASER';
    game.finalChaserScore = 0;
    game.finalTimeRemainingMs = FINAL_DURATION_MS;
    game.finalClockRunning = true;
    game.finalLastTickAt = Date.now();
    game.pushbackQuestion = null;
    game.pushbackResult = null;
    game.activeQuestion = pickQuestion();
    const cName = hasHumanChaser() ? game.humanChaserName : game.chaser.name;
    game.hostLine = `${cName}'s 2 minutes start… NOW!`;
    emitEvent('sound', { name: 'intro' });
    broadcastState();

    startChaserClockLoop();
    scheduleAiFinalStep();
  }

  function startChaserClockLoop() {
    if (clockInterval) clearInterval(clockInterval);
    game.finalLastTickAt = Date.now();
    game.finalClockRunning = true;
    clockInterval = setInterval(() => {
      if (game.phase !== 'FINAL_CHASER' || !game.finalClockRunning) return;
      const now = Date.now();
      const dt = now - game.finalLastTickAt;
      game.finalLastTickAt = now;
      game.finalTimeRemainingMs = Math.max(0, game.finalTimeRemainingMs - dt);
      if (game.finalTimeRemainingMs <= 0) {
        finishGame('team');
      } else {
        broadcastState();
      }
    }, 250);
  }

  function scheduleAiFinalStep() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    if (game.phase !== 'FINAL_CHASER' || hasHumanChaser()) return;
    const [minP, maxP] = game.chaser.finalPaceMs || [3400, 5300];
    const delay = randRange(minP, maxP);
    aiTimer = setTimeout(() => {
      if (game.phase !== 'FINAL_CHASER' || !game.activeQuestion) return;
      const right = game.activeQuestion.answerIndex;
      const isRight = Math.random() <= game.chaser.accuracy;
      handleFinalChaserAnswer(isRight ? right : -1);
    }, delay);
  }

  function handleFinalChaserAnswer(choiceIndex) {
    if (game.phase !== 'FINAL_CHASER' || !game.activeQuestion) return;
    const isCorrect = choiceIndex === game.activeQuestion.answerIndex;
    if (isCorrect) {
      game.finalChaserScore += 1;
      emitEvent('sound', { name: 'chaserStep' });
      if (game.finalChaserScore >= game.finalTeamScore) {
        finishGame('chaser');
        return;
      }
      game.activeQuestion = pickQuestion();
      const needed = game.finalTeamScore - game.finalChaserScore;
      game.hostLine = `Chaser gets it! ${needed} more to catch the team!`;
      broadcastState();
      scheduleAiFinalStep();
    } else {
      // STOP THE CLOCK! PUSHBACK OPPORTUNITY!
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      game.finalClockRunning = false;
      game.phase = 'FINAL_PUSHBACK';
      game.pushbackQuestion = game.activeQuestion;
      game.pushbackResult = null;
      game.timerDurationMs = PUSHBACK_MS;
      game.timerEndsAt = hasConnectedHost() ? 0 : Date.now() + PUSHBACK_MS;
      emitEvent('sound', { name: 'wrong' });
      setBanner('pushback', 'STOP THE CLOCK!', 'PUSHBACK OPPORTUNITY! Team: answer on your phone!', 2600);
      game.hostLine = `CHASER MISSED! Clock stopped at ${(game.finalTimeRemainingMs / 1000).toFixed(1)}s — Team, answer for a PUSHBACK!`;
      broadcastState();

      if (!hasConnectedHost()) {
        phaseTimer = setTimeout(() => {
          if (game.phase === 'FINAL_PUSHBACK') {
            resolvePushback(-1);
          }
        }, PUSHBACK_MS);
      }
    }
  }

  function resolvePushback(choiceIndex) {
    if (game.phase !== 'FINAL_PUSHBACK' || !game.pushbackQuestion) return;
    if (phaseTimer) { clearTimeout(phaseTimer); phaseTimer = null; }
    const rightIdx = game.pushbackQuestion.answerIndex;
    const rightTxt = game.pushbackQuestion.choices[rightIdx];
    const isCorrect = choiceIndex === rightIdx;

    if (isCorrect) {
      if (game.finalChaserScore > 0) {
        game.finalChaserScore -= 1;
      } else {
        game.finalTeamScore += 1;
      }
      emitEvent('sound', { name: 'pushback' });
      setBanner('correct', 'PUSHBACK! ⬅️', `Correct (${rightTxt})! Chaser pushed back!`, 2200);
      game.hostLine = `PUSHBACK! Chaser pushed back to ${game.finalChaserScore}! Resuming clock…`;
    } else {
      emitEvent('sound', { name: 'wrong' });
      setBanner('wrong', 'NO PUSHBACK', `Answer was: ${rightTxt}`, 2000);
      game.hostLine = `No pushback! The answer was "${rightTxt}". Resuming clock…`;
    }

    game.pushbackQuestion = null;
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    game.phase = 'FINAL_CHASER';
    game.activeQuestion = pickQuestion();
    broadcastState();

    phaseTimer = setTimeout(() => {
      if (game.phase === 'FINAL_CHASER') {
        startChaserClockLoop();
        scheduleAiFinalStep();
      }
    }, 1500);
  }

  function finishGame(winner) {
    clearTimers();
    game.finalClockRunning = false;
    game.finalWinner = winner;
    game.phase = 'GAME_OVER';
    game.activeQuestion = null;
    game.pushbackQuestion = null;
    if (winner === 'team') {
      const share = Math.round(game.prizePot / Math.max(1, game.finalistIds.length));
      emitEvent('sound', { name: 'victory' });
      setBanner('correct', 'YOU BEAT THE CHASER!', `£${game.prizePot.toLocaleString()} WON (£${share.toLocaleString()} each!)`, 5000);
      game.hostLine = `CONGRATULATIONS! You beat ${game.chaser.name} and take home £${game.prizePot.toLocaleString()}!`;
    } else {
      emitEvent('sound', { name: 'caught' });
      setBanner('wrong', 'THE CHASER WINS!', 'For you, the Chase is over!', 5000);
      game.hostLine = `${game.chaser.name} caught you with ${(game.finalTimeRemainingMs / 1000).toFixed(1)}s to spare!`;
    }
    broadcastState();
  }

  function backToLobby() {
    clearTimers();
    game.phase = 'LOBBY';
    game.prizePot = 0;
    game.activeQuestion = null;
    game.pushbackQuestion = null;
    game.offers = null;
    game.selectedOffer = null;
    game.h2hLastReveal = null;
    game.h2hOutcome = null;
    game.finalWinner = null;
    game.banner = null;
    game.timerEndsAt = 0;
    game.timerDurationMs = 0;
    players.forEach((p) => {
      p.status = 'waiting';
      p.cashBuilt = 0;
      p.bankedAmount = 0;
      p.finalCorrect = 0;
      p.ready = Boolean(p.isLocal);
    });
    game.hostLine = 'Welcome back to The Chase! Ready for another showdown?';
    broadcastState();
  }

  function addLocalPlayer(nameInput) {
    if (players.size >= 8) return;
    const seat = players.size;
    const id = `local-${randomHex(3)}`;
    players.set(id, {
      id,
      name: String(nameInput || `Player ${seat + 1}`).trim().slice(0, 18),
      avatar: PLAYER_AVATARS[seat % PLAYER_AVATARS.length],
      color: PLAYER_COLORS[seat % PLAYER_COLORS.length],
      seat,
      isLocal: true,
      connected: true,
      ready: true,
      status: 'waiting',
      cashBuilt: 0,
      bankedAmount: 0,
      finalCorrect: 0,
    });
    broadcastState();
  }

  // -------------------- Command Router --------------------

  function handleCommand(client, msg) {
    const type = msg?.type;
    if (!type) return;

    if (type === 'hello') {
      const role = ['tv', 'host', 'chaser', 'player'].includes(msg.role) ? msg.role : 'player';
      client.role = role;
      if (role === 'chaser') {
        game.humanChaserClientId = client.id;
        game.humanChaserName = String(msg.name || 'Human Chaser').trim().slice(0, 18);
        onSendDirect(client.id, { type: 'joined_chaser', name: game.humanChaserName }, 'chaser');
      } else if (role === 'player' && msg.token && tokenToPlayerId.has(msg.token)) {
        const pid = tokenToPlayerId.get(msg.token);
        const p = players.get(pid);
        if (p) {
          client.playerId = pid;
          p.connected = true;
          onSendDirect(client.id, { type: 'joined', playerId: pid, token: msg.token }, 'player');
        }
      }
      broadcastState();
      return;
    }

    if (type === 'join') {
      if (players.size >= 8 && !tokenToPlayerId.has(msg.token)) {
        onSendDirect(client.id, { type: 'error', message: 'Team is full (max 8 players)!' }, 'player');
        return;
      }
      const token = String(msg.token || randomHex(6));
      let pid = tokenToPlayerId.get(token);
      let p = pid ? players.get(pid) : null;
      const name = String(msg.name || 'Player').trim().slice(0, 18) || 'Player';
      const avatar = PLAYER_AVATARS.includes(msg.avatar) ? msg.avatar : PLAYER_AVATARS[players.size % PLAYER_AVATARS.length];
      const color = PLAYER_COLORS.includes(msg.color) ? msg.color : PLAYER_COLORS[players.size % PLAYER_COLORS.length];

      if (!p) {
        pid = `p-${randomHex(4)}`;
        p = {
          id: pid,
          name,
          avatar,
          color,
          seat: players.size,
          isLocal: false,
          connected: true,
          ready: false,
          status: 'waiting',
          cashBuilt: 0,
          bankedAmount: 0,
          finalCorrect: 0,
        };
        players.set(pid, p);
        tokenToPlayerId.set(token, pid);
      } else {
        p.name = name;
        p.avatar = avatar;
        p.color = color;
        p.connected = true;
      }
      client.role = 'player';
      client.playerId = pid;
      onSendDirect(client.id, { type: 'joined', playerId: pid, token }, 'player');
      broadcastState();
      return;
    }

    if (type === 'toggle_ready') {
      const p = players.get(client.playerId);
      if (p) {
        p.ready = !p.ready;
        broadcastState();
      }
      return;
    }

    if (type === 'test_buzz') {
      emitEvent('testBuzz', { playerId: client.playerId });
      return;
    }

    if (type === 'add_local_player') {
      if (!canControl(client)) return;
      addLocalPlayer(msg.name);
      return;
    }

    if (type === 'update_settings') {
      if (!canControl(client) || game.phase !== 'LOBBY') return;
      const s = msg.settings || {};
      if (s.chaserId === 'random' || CHASERS.some((c) => c.id === s.chaserId)) game.settings.chaserId = s.chaserId;
      if (['all', 'easy', 'christmas'].includes(s.pack)) game.settings.pack = s.pack;
      if ([45, 60].includes(Number(s.cashSeconds))) game.settings.cashSeconds = Number(s.cashSeconds);
      if (typeof s.quickMode === 'boolean') game.settings.quickMode = s.quickMode;
      broadcastState();
      return;
    }

    if (type === 'start_game') {
      if (!canControl(client)) return;
      startGame();
      return;
    }

    if (type === 'back_to_lobby') {
      if (!canControl(client)) return;
      backToLobby();
      return;
    }

    if (type === 'next') {
      if (!canControl(client)) return;
      if (game.phase === 'CASH_BUILDER_INTRO') beginCashBuilderClock();
      else if (game.phase === 'H2H_REVEAL') advanceFromH2HReveal();
      else if (game.phase === 'H2H_OUTCOME') advanceAfterH2HOutcome();
      else if (game.phase === 'FINAL_INTRO') startFinalTeam();
      else if (game.phase === 'FINAL_CHASER_INTRO') startFinalChaser();
      return;
    }

    if (type === 'send_advice') {
      if (game.phase !== 'OFFERS') return;
      const p = players.get(client.playerId);
      const text = String(msg.text || '').trim().slice(0, 32);
      if (p && text) {
        game.teamAdvice.push({ playerName: p.name, avatar: p.avatar, text });
        broadcastState();
      }
      return;
    }

    if (type === 'choose_offer') {
      if (game.phase !== 'OFFERS') return;
      const allowed = client.playerId === game.activePlayerId || canControl(client);
      if (!allowed) return;
      selectOffer(msg.tier);
      return;
    }

    if (type === 'answer') {
      const idx = Number(msg.choiceIndex);
      if (game.phase === 'CASH_BUILDER') {
        const allowed = client.playerId === game.activePlayerId || canControl(client);
        if (allowed) handleCashBuilderAnswer(idx);
      } else if (game.phase === 'H2H_QUESTION') {
        if (client.role === 'chaser' && client.id === game.humanChaserClientId) {
          lockH2HChoice('chaser', idx);
        } else if (client.playerId === game.activePlayerId || (!hasConnectedHost() && client.role === 'tv')) {
          lockH2HChoice('player', idx);
        }
      } else if (game.phase === 'FINAL_TEAM') {
        const allowed = client.playerId === game.finalBuzzedPlayerId || canControl(client);
        if (allowed) handleFinalTeamAnswer(idx);
      } else if (game.phase === 'FINAL_CHASER') {
        if ((client.role === 'chaser' && client.id === game.humanChaserClientId) || canControl(client)) {
          handleFinalChaserAnswer(idx);
        }
      } else if (game.phase === 'FINAL_PUSHBACK') {
        const allowed = game.finalistIds.includes(client.playerId) || canControl(client);
        if (allowed) resolvePushback(idx);
      }
      return;
    }

    if (type === 'buzz') {
      if (game.phase === 'FINAL_TEAM') {
        const pid = client.role === 'tv' ? (msg.playerId || game.finalistIds[0]) : client.playerId;
        if (pid) handleFinalBuzz(pid);
      }
      return;
    }

    if (type === 'host_judge') {
      if (!canControl(client)) return;
      const isCorrect = msg.verdict === 'correct';
      const rightIdx = (game.phase === 'FINAL_PUSHBACK' ? game.pushbackQuestion : game.activeQuestion)?.answerIndex ?? 0;
      const choice = isCorrect ? rightIdx : -1;
      if (game.phase === 'CASH_BUILDER') handleCashBuilderAnswer(choice);
      else if (game.phase === 'FINAL_TEAM') handleFinalTeamAnswer(choice);
      else if (game.phase === 'FINAL_PUSHBACK') resolvePushback(choice);
      else if (game.phase === 'FINAL_CHASER') handleFinalChaserAnswer(choice);
    }
  }

  function disconnectClient(clientId) {
    const c = clientMap.get(clientId);
    if (!c) return;
    c.readyState = 0;
    clientMap.delete(clientId);
    if (c.id === game.humanChaserClientId) {
      game.humanChaserClientId = null;
      game.humanChaserName = null;
    }
    if (c.playerId) {
      const p = players.get(c.playerId);
      if (p && !p.isLocal) p.connected = false;
    }
    broadcastState();
  }

  const tvClient = getOrCreateClient('__tv__', 'tv');

  const heartbeatSweep = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [cid, c] of clientMap.entries()) {
      if (cid === '__tv__') continue;
      if (now - (c.lastSeen || 0) > 25000 && (c.role === 'host' || c.role === 'chaser')) {
        c.readyState = 0;
        clientMap.delete(cid);
        if (cid === game.humanChaserClientId) {
          game.humanChaserClientId = null;
          game.humanChaserName = null;
        }
        changed = true;
      }
    }
    if (changed) broadcastState();
  }, 8000);

  return {
    sendFromClient(clientId, msg) {
      if (msg?.type === 'ping') {
        const c = clientMap.get(clientId);
        if (c) c.lastSeen = Date.now();
        return;
      }
      if (msg?.type === 'leave_session') {
        disconnectClient(clientId);
        return;
      }
      const c = getOrCreateClient(clientId, msg?.role || 'player');
      handleCommand(c, msg);
    },
    sendFromTv(msg) {
      handleCommand(tvClient, msg);
    },
    getStateForRole(role = 'tv', playerId = null) {
      return buildStateFor(role, playerId);
    },
    destroy() {
      clearTimers();
      clearInterval(heartbeatSweep);
    },
  };
}
