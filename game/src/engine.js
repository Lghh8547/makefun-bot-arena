// engine.js — BotArena duel engine: deterministic sealed-bid delivery duels.
//
// Rules (from the bounty brief):
// - A duel is 30 delivery orders. Each order needs 1-5 capacity units and
//   pays at most 8-28 points (price ceiling).
// - Each bot starts with 24 capacity units.
// - On every order both bots see the order size, the price ceiling and their
//   own remaining capacity. Each submits one hidden integer bid, or passes.
// - A bid is valid only if it is above the bot's cost (3 points per capacity
//   unit) and not above the price ceiling, and the bot has enough capacity left.
// - The lowest valid bid wins the order. On equal bids a fixed seat priority
//   decides: seat A (the first seat) wins ties. This is fixed and shown.
// - The winner spends the capacity and earns its own bid minus its cost.
// - Every order sequence is played twice with the seats swapped, each bot
//   starting again with 24 capacity units. The higher total score wins the
//   duel; equal totals are a draw.
// - An order on which no valid bid is made goes to nobody.
//
// Determinism: the same seed string and the same two bots always produce
// exactly the same duel log. No Math.random, no Date, no wall clock anywhere
// in this file: every random draw comes from a mulberry32 stream seeded from
// the duel seed.

export const ORDERS_PER_DUEL = 30;
export const CAPACITY_START = 24;
export const COST_PER_UNIT = 3;
export const CEILING_MIN = 8;
export const CEILING_MAX = 28;

/** FNV-1a 32-bit hash of a string, returned as an unsigned 32-bit integer. */
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small deterministic PRNG. Seed is a uint32. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Short hash of a duel log, 8 hex characters, for the replay screen. */
export function logHash(log) {
  return hashString(JSON.stringify(log)).toString(16).padStart(8, '0').toUpperCase();
}

/** Generate the 30 orders of a duel from a seed string. */
export function generateOrders(seed) {
  const rng = mulberry32(hashString(`orders:${seed}`));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5); // 1-5 capacity units
    const ceiling = CEILING_MIN + Math.floor(rng() * (CEILING_MAX - CEILING_MIN + 1)); // 8-28
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

/** Check a bid against the rules. Returns { valid, reason }. */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not-an-integer' };
  if (bid <= order.cost) return { valid: false, reason: 'at-or-below-cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
  if (order.size > capacityLeft) return { valid: false, reason: 'not-enough-capacity' };
  return { valid: true, reason: '' };
}

/**
 * Play one leg of a duel (one pass over the 30 orders, fixed seats).
 * botA and botB are bot objects { id, name, bid(state, random) }.
 * Returns the leg record with one step per order.
 */
export function playLeg(orders, botA, botB, seed, legIndex) {
  let capA = CAPACITY_START;
  let capB = CAPACITY_START;
  let scoreA = 0;
  let scoreB = 0;
  const steps = [];
  for (const order of orders) {
    const ordersLeft = ORDERS_PER_DUEL - order.index;
    // Each bot gets its own deterministic random stream for this order.
    const rngA = mulberry32(hashString(`duel:${seed}:leg${legIndex}:order${order.index}:seatA`));
    const rngB = mulberry32(hashString(`duel:${seed}:leg${legIndex}:order${order.index}:seatB`));
    const stateA = {
      orderIndex: order.index, ordersTotal: ORDERS_PER_DUEL,
      size: order.size, ceiling: order.ceiling, cost: order.cost,
      capacityLeft: capA, capacityStart: CAPACITY_START,
      ordersLeft, myScore: scoreA, oppScore: scoreB, leg: legIndex, seed,
    };
    const stateB = {
      orderIndex: order.index, ordersTotal: ORDERS_PER_DUEL,
      size: order.size, ceiling: order.ceiling, cost: order.cost,
      capacityLeft: capB, capacityStart: CAPACITY_START,
      ordersLeft, myScore: scoreB, oppScore: scoreA, leg: legIndex, seed,
    };
    let bidA = null;
    let bidB = null;
    try { bidA = botA.bid(stateA, rngA); } catch { bidA = null; }
    try { bidB = botB.bid(stateB, rngB); } catch { bidB = null; }
    const checkA = validateBid(bidA, order, capA);
    const checkB = validateBid(bidB, order, capB);
    // Lowest valid bid wins; on equal bids seat A has priority (fixed rule).
    let winner = null;
    let reason = '';
    if (!checkA.valid && !checkB.valid) {
      winner = null;
      reason = checkA.reason === 'pass' && checkB.reason === 'pass'
        ? '雙方都放棄'
        : '沒有有效出價';
    } else if (checkA.valid && !checkB.valid) {
      winner = 'A';
      reason = `只有 ${botA.name} 出了有效價`;
    } else if (!checkA.valid && checkB.valid) {
      winner = 'B';
      reason = `只有 ${botB.name} 出了有效價`;
    } else if (bidA < bidB) {
      winner = 'A';
      reason = `${botA.name} 出價較低`;
    } else if (bidB < bidA) {
      winner = 'B';
      reason = `${botB.name} 出價較低`;
    } else {
      winner = 'A';
      reason = '出價相同，A 座優先';
    }
    if (winner === 'A') {
      capA -= order.size;
      scoreA += bidA - order.cost;
    } else if (winner === 'B') {
      capB -= order.size;
      scoreB += bidB - order.cost;
    }
    steps.push({
      orderIndex: order.index,
      size: order.size, ceiling: order.ceiling, cost: order.cost,
      bidA: checkA.valid ? bidA : null, bidB: checkB.valid ? bidB : null,
      rawBidA: bidA, rawBidB: bidB,
      validA: checkA.valid, validB: checkB.valid,
      reasonA: checkA.reason, reasonB: checkB.reason,
      winner, reason,
      capAAfter: capA, capBAfter: capB,
      scoreAAfter: scoreA, scoreBAfter: scoreB,
    });
  }
  return { legIndex, steps, scoreA, scoreB, capA, capB };
}

/**
 * Play a full duel: the same 30 orders twice, seats swapped in leg 2.
 * botA/botB are bot objects. Returns the full duel record with its log.
 */
export function playDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1);
  const leg2 = playLeg(orders, botB, botA, seed, 2);
  // Leg 2 is played with seats swapped: leg2.scoreA belongs to botB.
  const totalA = leg1.scoreA + leg2.scoreB;
  const totalB = leg1.scoreB + leg2.scoreA;
  const winner = totalA > totalB ? 'A' : totalB > totalA ? 'B' : null;
  const duel = {
    seed,
    botA: { id: botA.id, name: botA.name, version: botA.version || 'v1' },
    botB: { id: botB.id, name: botB.name, version: botB.version || 'v1' },
    orders,
    legs: [leg1, leg2],
    totalA, totalB, winner,
    tiePriority: 'seat-A',
  };
  duel.logHash = logHash({ seed, orders, legs: duel.legs });
  return duel;
}

/** Human-readable explanation of one step, for the replay screen. */
export function explainStep(step, botAName, botBName) {
  const costText = `成本 ${step.cost}（${step.size} 單位 × 3）`;
  if (step.winner === null) {
    const whyA = step.validA ? '' : describeInvalid(step.reasonA, botAName);
    const whyB = step.validB ? '' : describeInvalid(step.reasonB, botBName);
    const parts = [whyA, whyB].filter(Boolean);
    if (step.bidA === null && step.bidB === null && step.reasonA === 'pass' && step.reasonB === 'pass') {
      return `雙方都放棄：天花板 ${step.ceiling}，${costText}，無利可圖。`;
    }
    return `無人得標：${parts.join('；')}。`;
  }
  const winnerName = step.winner === 'A' ? botAName : botBName;
  const winBid = step.winner === 'A' ? step.bidA : step.bidB;
  const loseBid = step.winner === 'A' ? step.bidB : step.bidA;
  const profit = winBid - step.cost;
  if (step.winner === 'A' && step.bidA === step.bidB) {
    return `${winnerName} 以 ${winBid} 得標（雙方同價，A 座優先），淨賺 ${profit} 分。`;
  }
  if (loseBid === null) {
    return `${winnerName} 以 ${winBid} 得標（對手未出有效價），淨賺 ${profit} 分。`;
  }
  return `${winnerName} 以 ${winBid} 得標，比對手低 ${loseBid - winBid}，淨賺 ${profit} 分。`;
}

function describeInvalid(reason, name) {
  switch (reason) {
    case 'pass': return `${name}放棄`;
    case 'at-or-below-cost': return `${name}出價不高於成本`;
    case 'above-ceiling': return `${name}出價高於天花板`;
    case 'not-enough-capacity': return `${name}容量不足`;
    case 'not-an-integer': return `${name}出價不是整數`;
    default: return `${name}未出價`;
  }
}

/**
 * Round-robin leaderboard of the given bots (each pair, one duel each;
 * the duel itself already plays both seat orders). Fixed seeds per pairing
 * so the table is deterministic.
 */
export function roundRobin(bots, seedBase) {
  const table = new Map();
  for (const b of bots) {
    table.set(b.id, { id: b.id, name: b.name, wins: 0, draws: 0, losses: 0, points: 0, totalScore: 0, duels: 0 });
  }
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i];
      const b = bots[j];
      const duel = playDuel(a, b, `${seedBase}:${a.id}-vs-${b.id}`);
      const rowA = table.get(a.id);
      const rowB = table.get(b.id);
      rowA.duels += 1;
      rowB.duels += 1;
      rowA.totalScore += duel.totalA;
      rowB.totalScore += duel.totalB;
      if (duel.winner === 'A') { rowA.wins += 1; rowA.points += 3; rowB.losses += 1; }
      else if (duel.winner === 'B') { rowB.wins += 1; rowB.points += 3; rowA.losses += 1; }
      else { rowA.draws += 1; rowB.draws += 1; rowA.points += 1; rowB.points += 1; }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r,
    avgScore: r.duels ? Math.round((r.totalScore / r.duels) * 10) / 10 : 0,
  }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return rows;
}

/**
 * Version comparison: run version X and version Y of one bot family against
 * the same opponents on the same seeds, and list the orders where the
 * per-order result changed between the two versions.
 * Returns { versionX, versionY, opponents, seeds, rows, changedOrders }.
 */
export function compareVersions(makeBot, familyId, versionX, versionY, opponents, seeds) {
  const runSide = (version) => {
    const bot = makeBot(familyId, version);
    const perDuel = [];
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let totalScore = 0;
    for (const opp of opponents) {
      for (const seed of seeds) {
        const duel = playDuel(bot, opp, seed);
        perDuel.push({ opponentId: opp.id, seed, duel });
        totalScore += duel.totalA;
        if (duel.winner === 'A') wins += 1;
        else if (duel.winner === 'B') losses += 1;
        else draws += 1;
      }
    }
    return { version, perDuel, wins, draws, losses, totalScore };
  };
  const sideX = runSide(versionX);
  const sideY = runSide(versionY);
  const changedOrders = [];
  for (let d = 0; d < sideX.perDuel.length; d++) {
    const dx = sideX.perDuel[d];
    const dy = sideY.perDuel[d];
    for (let leg = 0; leg < 2; leg++) {
      for (let s = 0; s < ORDERS_PER_DUEL; s++) {
        const sx = dx.duel.legs[leg].steps[s];
        const sy = dy.duel.legs[leg].steps[s];
        // Compare from the tested bot's seat: in leg 1 the tested bot is seat
        // A, in leg 2 it is seat B. The "result" of an order for the tested
        // bot is whether it won that order.
        const wonX = leg === 0 ? sx.winner === 'A' : sx.winner === 'B';
        const wonY = leg === 0 ? sy.winner === 'A' : sy.winner === 'B';
        if (wonX !== wonY) {
          changedOrders.push({
            opponentId: dx.opponentId,
            seed: dx.seed,
            leg: leg + 1,
            orderIndex: s,
            size: sx.size,
            ceiling: sx.ceiling,
            bidX: leg === 0 ? sx.bidA : sx.bidB,
            bidY: leg === 0 ? sy.bidA : sy.bidB,
            wonX, wonY,
          });
        }
      }
    }
  }
  return {
    familyId, versionX, versionY, seeds,
    rows: [
      { version: versionX, ...sideX, perDuel: undefined },
      { version: versionY, ...sideY, perDuel: undefined },
    ],
    changedOrders,
    totalDelta: sideY.totalScore - sideX.totalScore,
  };
}
