// Smart family-friendly answer matcher for Catchphrase ("Say What You See!")

const NUMBER_WORDS = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  '1st': 'first',
  '2nd': 'second',
  '3rd': 'third',
  '4th': 'fourth',
  '5th': 'fifth',
  '9th': 'ninth',
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'is', 'it', 'its', 'are', 'be',
  'and', 'or', 'for', 'with', 'from', 'by', 'as', 'that', 'this', 'pron',
]);

const POSSESSIVES = new Set(['my', 'your', 'his', 'her', 'our', 'their', 'ones', 'someones']);

export function normalizeText(raw = '') {
  return String(raw)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => NUMBER_WORDS[tok] || tok)
    .join(' ')
    .trim();
}

export function normalizeLoose(raw = '') {
  let s = normalizeText(raw);
  // Strip common leading phrases/articles
  s = s.replace(/^(it is|its|to|a|an|the)\s+/g, '');
  s = s.replace(/^(a|an|the)\s+/g, '');
  // Normalize possessives so "your stomach" matches "my stomach"
  s = s
    .split(' ')
    .map((tok) => (POSSESSIVES.has(tok) ? 'pron' : tok))
    .join(' ');
  return s.trim();
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function contentTokens(normalizedLoose) {
  const toks = normalizedLoose.split(' ').filter(Boolean);
  const nonStop = toks.filter((t) => !STOP_WORDS.has(t));
  return nonStop.length > 0 ? nonStop : toks;
}

function tokensClose(guessToks, targetToks) {
  if (targetToks.length === 0) return false;
  if (guessToks.length < Math.max(1, targetToks.length - 1)) return false;

  const remaining = [...guessToks];
  let matched = 0;
  for (const t of targetToks) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = levenshtein(remaining[i], t);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const allowed = t.length <= 3 ? 0 : t.length <= 7 ? 1 : 2;
    if (bestIdx !== -1 && bestDist <= allowed) {
      matched++;
      remaining.splice(bestIdx, 1);
    }
  }
  return matched === targetToks.length;
}

function maxAllowedDistance(len) {
  if (len <= 4) return 0;
  if (len <= 11) return 1;
  if (len <= 20) return 2;
  return 3;
}

function scoreSingleTarget(guessNorm, guessLoose, targetRaw) {
  const targetNorm = normalizeText(targetRaw);
  const targetLoose = normalizeLoose(targetRaw);
  if (!targetNorm) return { result: 'wrong', similarity: 0 };

  if (guessNorm === targetNorm || guessLoose === targetLoose) {
    return { result: 'correct', similarity: 1 };
  }

  // Handle simple pluralization difference or concatenated vs spaced words
  const gCompact = guessLoose.replace(/\s+/g, '');
  const tCompact = targetLoose.replace(/\s+/g, '');
  if (gCompact === tCompact && gCompact.length >= 3) {
    return { result: 'correct', similarity: 0.99 };
  }

  const distFull = levenshtein(guessLoose, targetLoose);
  const maxLen = Math.max(guessLoose.length, targetLoose.length);
  const similarity = maxLen > 0 ? 1 - distFull / maxLen : 0;

  const gToks = contentTokens(guessLoose);
  const tToks = contentTokens(targetLoose);

  // Fuzzy whole-string match: require core content words to align
  const allowed = maxAllowedDistance(targetLoose.length);
  if (distFull <= allowed && tokensClose(gToks, tToks)) {
    return { result: 'correct', similarity };
  }

  // Also allow minor typo inside compact form if word count matches or is within 1
  const distCompact = levenshtein(gCompact, tCompact);
  const compactSim = Math.max(gCompact.length, tCompact.length) > 0
    ? 1 - distCompact / Math.max(gCompact.length, tCompact.length)
    : 0;
  if (
    distCompact <= maxAllowedDistance(tCompact.length) &&
    Math.abs(gToks.length - tToks.length) <= 1 &&
    tokensClose(gToks, tToks)
  ) {
    return { result: 'correct', similarity: Math.max(similarity, compactSim) };
  }

  // Close match detection ("It's good, but it's not right!")
  const rawLen = guessNorm.length;
  if (rawLen >= 3) {
    // Token overlap ratio (matching target content words)
    let matchedTargetTokens = 0;
    const gPool = [...gToks];
    for (const t of tToks) {
      const idx = gPool.findIndex((g) => {
        if (g === t) return true;
        if (t.length >= 4 && g.length >= 4 && levenshtein(g, t) <= 1) return true;
        if (t.length >= 5 && (g === t + 's' || t === g + 's' || g === t + 'ing' || t === g + 'ing')) return true;
        return false;
      });
      if (idx !== -1) {
        matchedTargetTokens++;
        gPool.splice(idx, 1);
      }
    }
    const overlap = tToks.length > 0 ? matchedTargetTokens / tToks.length : 0;

    // Also detect single distinctive keyword hit for multi-word phrases (e.g. "eggshells" for "walking on eggshells")
    const distinctiveHit =
      tToks.length >= 2 &&
      gToks.some((g) =>
        tToks.some((t) => t.length >= 7 && (g === t || levenshtein(g, t) <= 1))
      );

    // Substring match if substantial
    const substantialSubstring =
      rawLen >= 5 &&
      (targetLoose.includes(guessLoose) || (guessLoose.length >= 5 && guessLoose.includes(targetLoose)));

    if (overlap >= 0.6 || similarity >= 0.72 || compactSim >= 0.74 || distinctiveHit || substantialSubstring) {
      return {
        result: 'close',
        similarity: Math.max(similarity, compactSim, overlap, distinctiveHit ? 0.75 : 0),
      };
    }
  }

  return { result: 'wrong', similarity: Math.max(similarity, compactSim) };
}

/**
 * Evaluates a player's guess against a canonical answer and optional accepted variants.
 * @returns {{ result: 'correct' | 'close' | 'wrong', similarity: number }}
 */
export function evaluateGuess(rawGuess, canonicalAnswer, acceptedVariants = []) {
  const guessNorm = normalizeText(rawGuess);
  const guessLoose = normalizeLoose(rawGuess);

  if (!guessNorm) {
    return { result: 'wrong', similarity: 0 };
  }

  const targets = [canonicalAnswer, ...(Array.isArray(acceptedVariants) ? acceptedVariants : [])].filter(Boolean);
  let best = { result: 'wrong', similarity: 0 };

  for (const target of targets) {
    const scored = scoreSingleTarget(guessNorm, guessLoose, target);
    if (scored.result === 'correct') return scored;
    if (scored.result === 'close') {
      if (best.result !== 'close' || scored.similarity > best.similarity) {
        best = scored;
      }
    } else if (best.result === 'wrong' && scored.similarity > best.similarity) {
      best = scored;
    }
  }

  return best;
}
