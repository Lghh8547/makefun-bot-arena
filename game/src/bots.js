// bots.js — the four built-in reference bots of BotArena.
//
// Every bot is a deterministic function: bid(state, random) returns one
// hidden integer bid, or null to pass. `random` is a seeded stream handed to
// the bot for this order only, so the same duel seed always gives the same
// bids. Bots never use Math.random, Date or any other outside input.
//
// The visible state a bot receives:
//   orderIndex, ordersTotal, size, ceiling, cost,
//   capacityLeft, capacityStart, ordersLeft,
//   myScore, oppScore, leg, seed
//
// A bid is valid only when it is above cost (3 points per capacity unit),
// not above the ceiling, and the bot has enough capacity left. An invalid
// bid counts as a pass.

function lowestValid(state) {
  // The cheapest bid that is still above cost.
  return state.cost + 1;
}

/** Sprint — bids low to win volume. */
function sprintBid(state, _random, version) {
  const low = lowestValid(state);
  if (low > state.ceiling) return null; // no margin at all
  if (state.size > state.capacityLeft) return null;
  if (version === 'v2') {
    // v2 saves capacity when it is scarce: pass small-margin orders late.
    const scarce = state.capacityLeft < state.ordersLeft * 1.5;
    if (scarce && state.ceiling - state.cost <= 2) return null;
  }
  return low;
}

/** Marge — bids for margin. */
function margeBid(state, _random, version) {
  const headroom = state.ceiling - state.cost;
  if (headroom <= 0) return null;
  if (state.size > state.capacityLeft) return null;
  // v1 takes 60% of the headroom as margin; v2 takes 40% (wins more often).
  const share = version === 'v2' ? 0.4 : 0.6;
  const bid = state.cost + Math.max(1, Math.ceil(headroom * share));
  return bid <= state.ceiling ? bid : null;
}

/** Taktik — adapts to remaining capacity and orders left. */
function taktikBid(state, _random, version) {
  const headroom = state.ceiling - state.cost;
  if (headroom <= 0) return null;
  if (state.size > state.capacityLeft) return null;
  const perOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
  if (version === 'v2') {
    // v2: endgame aggression — in the last 5 orders, go for volume.
    if (state.ordersLeft <= 5) return lowestValid(state);
    if (perOrder >= 1.5) return lowestValid(state);
    return state.cost + Math.max(1, Math.ceil(headroom * 0.35));
  }
  // v1: plentiful capacity -> volume; scarce capacity -> margin.
  if (perOrder >= 2) return lowestValid(state);
  return state.cost + Math.max(1, Math.ceil(headroom * 0.5));
}

/** Zufall-fix — seeded pseudo-random bids. */
function zufallBid(state, random, version) {
  const headroom = state.ceiling - state.cost;
  if (headroom <= 0) return null;
  if (state.size > state.capacityLeft) return null;
  if (version === 'v2') {
    // v2: random in the lower half of the headroom (biased to win).
    return state.cost + 1 + Math.floor(random() * Math.max(1, Math.floor(headroom / 2)));
  }
  return state.cost + 1 + Math.floor(random() * headroom);
}

const FACTORIES = {
  sprint: {
    name: 'Sprint',
    desc: '低價搶量：只要有利潤就出最低有效價，靠數量取勝。',
    versions: ['v1', 'v2'],
    make: (version) => ({
      id: 'sprint', name: 'Sprint', version,
      bid: (state, random) => sprintBid(state, random, version),
    }),
  },
  marge: {
    name: 'Marge',
    desc: '利潤優先：出價取天花板與成本之間的一部分，賺一單算一單。',
    versions: ['v1', 'v2'],
    make: (version) => ({
      id: 'marge', name: 'Marge', version,
      bid: (state, random) => margeBid(state, random, version),
    }),
  },
  taktik: {
    name: 'Taktik',
    desc: '戰術適應：容量充裕時搶量，容量吃緊時保利潤，尾盤轉攻。',
    versions: ['v1', 'v2'],
    make: (version) => ({
      id: 'taktik', name: 'Taktik', version,
      bid: (state, random) => taktikBid(state, random, version),
    }),
  },
  zufall: {
    name: 'Zufall-fix',
    desc: '定數隨機：用種子決定的偽隨機出價，同一種子永遠出同一手。',
    versions: ['v1', 'v2'],
    make: (version) => ({
      id: 'zufall', name: 'Zufall-fix', version,
      bid: (state, random) => zufallBid(state, random, version),
    }),
  },
};

/** All built-in bots at their default (v1) version, in display order. */
export function builtinBots() {
  return Object.keys(FACTORIES).map((id) => makeBot(id, 'v1'));
}

/** Build one bot by family id and version ('v1' or 'v2'). */
export function makeBot(familyId, version) {
  const factory = FACTORIES[familyId];
  if (!factory) throw new Error(`unknown bot family: ${familyId}`);
  const v = factory.versions.includes(version) ? version : 'v1';
  return factory.make(v);
}

/** Metadata for the developer page: every family, its versions and docs. */
export function botCatalog() {
  return Object.entries(FACTORIES).map(([id, f]) => ({
    id, name: f.name, desc: f.desc, versions: f.versions,
  }));
}
