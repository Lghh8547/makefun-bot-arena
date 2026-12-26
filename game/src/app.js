// app.js — BotArena UI: arena, replay, leaderboard, version comparison
// and the developer page. All state is computed synchronously from the
// seed and the two bots, so the same URL always renders the same screen
// (this is what the screenshots capture).
//
// URL parameters (deep links for screenshots and sharing):
//   ?screen=arena|replay|board|compare|dev
//   ?seed=BOT-2026&botA=sprint&botB=marge&step=14&auto=1
// A duel has 60 steps: steps 1-30 are leg 1, steps 31-60 are leg 2
// (seats swapped). Step 0 is the start, step 60 is the finished duel.

import {
  ORDERS_PER_DUEL, CAPACITY_START, playDuel, roundRobin,
  compareVersions, explainStep,
} from './engine.js';
import { builtinBots, makeBot, botCatalog } from './bots.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const BOTS = builtinBots();
const CATALOG = botCatalog();

function botOptions(select, selectedId) {
  select.innerHTML = '';
  for (const b of BOTS) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = `${b.name} · ${botDesc(b.id)}`;
    if (b.id === selectedId) opt.selected = true;
    select.appendChild(opt);
  }
}

function botDesc(id) {
  const c = CATALOG.find((x) => x.id === id);
  return c ? c.desc.split('：')[0] : '';
}

function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}

// ---- shared duel state -------------------------------------------------

const state = {
  botA: botById(params.get('botA') || 'taktik'),
  botB: botById(params.get('botB') || 'zufall'),
  seed: params.get('seed') || 'BOT-2026',
  step: Math.min(60, Math.max(0, Number(params.get('step') || 0) || 0)),
  viewLeg: 0, // which leg's table the arena shows (0 or 1)
  timer: null,
  importedDuel: null,
};

function currentDuel() {
  if (state.importedDuel) return state.importedDuel;
  return playDuel(state.botA, state.botB, state.seed);
}

/** Score and capacity of each bot after `step` steps of the duel. */
function stateAt(duel, step) {
  const leg1 = duel.legs[0];
  const leg2 = duel.legs[1];
  if (step <= 0) {
    return { leg: 0, orderInLeg: 0, scoreA: 0, scoreB: 0, capA: CAPACITY_START, capB: CAPACITY_START };
  }
  if (step <= ORDERS_PER_DUEL) {
    const s = leg1.steps[step - 1];
    return { leg: 0, orderInLeg: step, scoreA: s.scoreAAfter, scoreB: s.scoreBAfter, capA: s.capAAfter, capB: s.capBAfter };
  }
  const n = step - ORDERS_PER_DUEL;
  const s = leg2.steps[n - 1];
  // Leg 2 swaps seats: seat A is botB, seat B is botA.
  return {
    leg: 1, orderInLeg: n,
    scoreA: leg1.scoreA + s.scoreBAfter,
    scoreB: leg1.scoreB + s.scoreAAfter,
    capA: s.capBAfter, capB: s.capAAfter,
  };
}

function stepLabel(step) {
  if (step <= 0) return '第 1 局 · 訂單 0 / 30';
  if (step <= ORDERS_PER_DUEL) return `第 1 局 · 訂單 ${step} / 30`;
  return `第 2 局 · 訂單 ${step - ORDERS_PER_DUEL} / 30`;
}

// ---- screen switching ---------------------------------------------------

function showScreen(name) {
  for (const btn of document.querySelectorAll('#tabs button')) {
    btn.classList.toggle('active', btn.dataset.screen === name);
  }
  for (const sec of document.querySelectorAll('main section')) {
    sec.classList.toggle('active', sec.id === `screen-${name}`);
  }
  if (name === 'board') renderBoard();
  if (name === 'compare') renderCompare();
}

document.querySelectorAll('#tabs button').forEach((btn) => {
  btn.addEventListener('click', () => showScreen(btn.dataset.screen));
});

// ---- arena ---------------------------------------------------------------

function renderArena() {
  const duel = currentDuel();
  const at = stateAt(duel, state.step);
  $('arena-seed-big').textContent = duel.seed;
  $('arena-hash-big').textContent = `#${duel.logHash}`;
  $('arena-name-a').textContent = `${state.botA.name}`;
  $('arena-name-b').textContent = `${state.botB.name}`;
  $('arena-ver-a').textContent = `${state.botA.version} · 座位 A`;
  $('arena-ver-b').textContent = `${state.botB.version} · 座位 B`;
  $('arena-score-a').textContent = at.scoreA;
  $('arena-score-b').textContent = at.scoreB;
  $('arena-cap-a').textContent = `${at.capA} / ${CAPACITY_START}`;
  $('arena-cap-b').textContent = `${at.capB} / ${CAPACITY_START}`;
  $('arena-capbar-a').style.width = `${(at.capA / CAPACITY_START) * 100}%`;
  $('arena-capbar-b').style.width = `${(at.capB / CAPACITY_START) * 100}%`;
  $('arena-step-label').textContent = stepLabel(state.step);
  $('arena-result').textContent = state.step >= 60
    ? (duel.winner === null
      ? `平手 ${duel.totalA} : ${duel.totalB} —— 兩局總分相同`
      : `${duel.winner === 'A' ? state.botA.name : state.botB.name} 獲勝 ${duel.totalA} : ${duel.totalB}`)
    : '';
  // Leg tabs follow the step; the user can also flip them by hand.
  state.viewLeg = at.leg;
  $('leg-tab-1').classList.toggle('active', state.viewLeg === 0);
  $('leg-tab-2').classList.toggle('active', state.viewLeg === 1);
  renderOrderTable($('arena-table').querySelector('tbody'), duel, state.viewLeg, state.step);
}

function renderOrderTable(tbody, duel, legIndex, globalStep) {
  const leg = duel.legs[legIndex];
  const seatAName = legIndex === 0 ? state.botA.name : state.botB.name;
  const seatBName = legIndex === 0 ? state.botB.name : state.botA.name;
  const playedThrough = globalStep <= legIndex * ORDERS_PER_DUEL
    ? 0
    : Math.min(ORDERS_PER_DUEL, globalStep - legIndex * ORDERS_PER_DUEL);
  tbody.innerHTML = '';
  for (const s of leg.steps) {
    const tr = document.createElement('tr');
    const played = s.orderIndex < playedThrough;
    const current = s.orderIndex === playedThrough && playedThrough < ORDERS_PER_DUEL;
    if (current) tr.classList.add('current');
    if (!played && !current) tr.classList.add('future');
    const winnerCell = !played ? '—' : s.winner === null ? '流標' : (s.winner === 'A' ? seatAName : seatBName);
    const cell = (v) => `<td>${played ? v : '—'}</td>`;
    tr.innerHTML = `<td>${s.orderIndex + 1}</td><td>${s.size}</td><td>${s.ceiling}</td><td>${s.cost}</td>`
      + `${cell(s.bidA === null ? '放棄' : s.bidA)}${cell(s.bidB === null ? '放棄' : s.bidB)}`
      + `<td class="${played ? (s.winner === 'A' ? 'win' : s.winner === 'B' ? 'lose' : '') : ''}">${winnerCell}</td>`
      + `<td style="text-align:left">${played ? s.reason : '—'}</td>`
      + `${cell(s.capAAfter)}${cell(s.capBAfter)}${cell(s.scoreAAfter)}${cell(s.scoreBAfter)}`;
    tbody.appendChild(tr);
  }
}

function stopPlay() {
  if (state.timer !== null) { clearInterval(state.timer); state.timer = null; }
  $('arena-play').disabled = false;
}

function stepArena(delta) {
  stopPlay();
  state.step = Math.min(60, Math.max(0, state.step + delta));
  renderArena();
  renderReplay();
}

$('arena-start').addEventListener('click', () => {
  stopPlay();
  state.importedDuel = null;
  state.botA = botById($('arena-bot-a').value);
  state.botB = botById($('arena-bot-b').value);
  state.seed = $('arena-seed').value.trim() || 'BOT-2026';
  state.step = 0;
  renderArena();
  renderReplay();
});
$('arena-play').addEventListener('click', () => {
  if (state.step >= 60) state.step = 0;
  $('arena-play').disabled = true;
  state.timer = setInterval(() => {
    state.step += 1;
    renderArena();
    if (state.step >= 60) stopPlay();
  }, 650);
});
$('arena-pause').addEventListener('click', stopPlay);
$('arena-prev').addEventListener('click', () => stepArena(-1));
$('arena-next').addEventListener('click', () => stepArena(1));
$('leg-tab-1').addEventListener('click', () => { state.viewLeg = 0; renderArena(); });
$('leg-tab-2').addEventListener('click', () => { state.viewLeg = 1; renderArena(); });

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if (e.code === 'Space') { e.preventDefault(); $('arena-play').click(); }
  if (e.code === 'ArrowLeft') stepArena(-1);
  if (e.code === 'ArrowRight') stepArena(1);
});

// ---- replay ---------------------------------------------------------------

function renderReplay() {
  const duel = currentDuel();
  const at = stateAt(duel, state.step);
  $('replay-seed-big').textContent = duel.seed;
  $('replay-hash-big').textContent = `#${duel.logHash}`;
  $('replay-slider').value = String(state.step);
  $('replay-step-label').textContent = stepLabel(state.step);
  const leg = duel.legs[at.leg];
  renderOrderTable($('replay-table').querySelector('tbody'), duel, at.leg, state.step);
  const box = $('replay-explain');
  if (state.step === 0) {
    box.textContent = '對決尚未開始：拖動滑桿或按「下一單」，逐單看每張訂單是怎麼輸贏的。';
    return;
  }
  const s = leg.steps[at.orderInLeg - 1];
  const seatAName = at.leg === 0 ? state.botA.name : state.botB.name;
  const seatBName = at.leg === 0 ? state.botB.name : state.botA.name;
  const prefix = `第 ${at.leg + 1} 局 · 第 ${s.orderIndex + 1} 單（容量 ${s.size}，上限 ${s.ceiling}，成本 ${s.cost}）：`;
  box.textContent = `${prefix} ${explainStep(s, seatAName, seatBName)}`
    + ` 此時 ${state.botA.name} ${at.scoreA} 分、剩 ${at.capA} 容量；${state.botB.name} ${at.scoreB} 分、剩 ${at.capB} 容量。`;
}

$('replay-load').addEventListener('click', () => {
  stopPlay();
  state.importedDuel = null;
  state.botA = botById($('replay-bot-a').value);
  state.botB = botById($('replay-bot-b').value);
  state.seed = $('replay-seed').value.trim() || 'BOT-2026';
  state.step = 0;
  renderArena();
  renderReplay();
});
$('replay-slider').addEventListener('input', () => {
  state.step = Number($('replay-slider').value);
  renderReplay();
});
$('replay-prev').addEventListener('click', () => { state.step = Math.max(0, state.step - 1); renderReplay(); });
$('replay-next').addEventListener('click', () => { state.step = Math.min(60, state.step + 1); renderReplay(); });

// ---- leaderboard -----------------------------------------------------------

function renderBoard() {
  const rows = roundRobin(BOTS, 'LEAGUE-2026');
  const tbody = $('board-table').querySelector('tbody');
  tbody.innerHTML = '';
  rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i + 1}</td><td class="name">${r.name}</td><td>${r.wins}</td>`
      + `<td>${r.draws}</td><td>${r.losses}</td><td><strong>${r.points}</strong></td>`
      + `<td>${r.avgScore}</td><td>${r.totalScore}</td>`;
    tbody.appendChild(tr);
  });
}

// ---- version comparison ------------------------------------------------------

function renderCompare() {
  const familyId = $('compare-family').value;
  const vx = $('compare-vx').value;
  const vy = $('compare-vy').value;
  const box = $('compare-result');
  if (vx === vy) {
    box.innerHTML = '<p class="note">兩個版本相同，請選不同的版本來對比。</p>';
    return;
  }
  const opponents = BOTS.filter((b) => b.id !== familyId);
  const seeds = ['CMP-11', 'CMP-22', 'CMP-33'];
  const res = compareVersions(makeBot, familyId, vx, vy, opponents, seeds);
  const familyName = CATALOG.find((c) => c.id === familyId).name;
  const [rx, ry] = res.rows;
  const delta = res.totalDelta;
  const deltaText = delta > 0
    ? `<span class="delta-up">${familyName} ${vy} 比 ${vx} 多 ${delta} 分</span>`
    : delta < 0
      ? `<span class="delta-down">${familyName} ${vy} 比 ${vx} 少 ${-delta} 分</span>`
      : '兩個版本總分相同';
  let html = `<p style="font-size:17px">${deltaText}（各打 9 場：3 對手 × 3 種子）</p>`
    + '<table><thead><tr><th class="name">版本</th><th>勝</th><th>和</th><th>負</th><th>總分</th></tr></thead><tbody>'
    + `<tr><td class="name">${familyName} ${rx.version}</td><td>${rx.wins}</td><td>${rx.draws}</td><td>${rx.losses}</td><td>${rx.totalScore}</td></tr>`
    + `<tr><td class="name">${familyName} ${ry.version}</td><td>${ry.wins}</td><td>${ry.draws}</td><td>${ry.losses}</td><td>${ry.totalScore}</td></tr>`
    + '</tbody></table>';
  html += `<h3>結果改變的訂單（${res.changedOrders.length} 單）</h3>`;
  if (res.changedOrders.length === 0) {
    html += '<p class="note">沒有任何一單的結果改變：兩個版本在這 9 場裡的每一單輸贏都一樣。</p>';
  } else {
    html += '<table><thead><tr><th>對手</th><th>種子</th><th>局</th><th>訂單</th><th>容量</th><th>上限</th>'
      + `<th>${vx} 出價</th><th>${vy} 出價</th><th>結果變化</th></tr></thead><tbody>`;
    for (const c of res.changedOrders.slice(0, 40)) {
      const change = !c.wonX && c.wonY ? `${vx} 落敗 → ${vy} 得標`
        : `${vx} 得標 → ${vy} 落敗`;
      html += `<tr><td class="name">${botById(c.opponentId).name}</td><td>${c.seed}</td>`
        + `<td>${c.leg}</td><td>${c.orderIndex + 1}</td><td>${c.size}</td><td>${c.ceiling}</td>`
        + `<td>${c.bidX === null ? '放棄' : c.bidX}</td><td>${c.bidY === null ? '放棄' : c.bidY}</td>`
        + `<td>${change}</td></tr>`;
    }
    html += '</tbody></table>';
    if (res.changedOrders.length > 40) html += `<p class="note">只列出前 40 單，共 ${res.changedOrders.length} 單。</p>`;
  }
  box.innerHTML = html;
}

$('compare-run').addEventListener('click', renderCompare);

// ---- developer page ----------------------------------------------------------

$('dev-export').addEventListener('click', () => {
  const duel = currentDuel();
  $('dev-json').value = JSON.stringify(duel, null, 2);
  $('dev-status').textContent = `已匯出：種子 ${duel.seed}，${duel.botA.name} 對 ${duel.botB.name}，記錄雜湊 #${duel.logHash}。`;
});
$('dev-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('dev-json').value);
    $('dev-status').textContent = '已複製到剪貼簿。';
  } catch {
    $('dev-status').textContent = '複製失敗：請手動全選複製。';
  }
});
$('dev-import').addEventListener('click', () => {
  try {
    const duel = JSON.parse($('dev-json').value);
    if (!duel || typeof duel.seed !== 'string' || !Array.isArray(duel.orders)
      || !Array.isArray(duel.legs) || duel.legs.length !== 2) {
      throw new Error('bad shape');
    }
    state.importedDuel = duel;
    state.seed = duel.seed;
    state.step = 0;
    $('replay-seed').value = duel.seed;
    showScreen('replay');
    renderArena();
    renderReplay();
    $('dev-status').textContent = `已匯入：種子 ${duel.seed}，請到重播頁逐單查看。`;
  } catch {
    $('dev-status').textContent = '匯入失敗：這不是一筆有效的對決記錄 JSON。';
  }
});

// ---- init --------------------------------------------------------------------

botOptions($('arena-bot-a'), 'taktik');
botOptions($('arena-bot-b'), 'zufall');
botOptions($('replay-bot-a'), 'taktik');
botOptions($('replay-bot-b'), 'zufall');
$('arena-seed').value = state.seed;
$('replay-seed').value = state.seed;
const familySelect = $('compare-family');
for (const c of CATALOG) {
  const opt = document.createElement('option');
  opt.value = c.id;
  opt.textContent = `${c.name} — ${c.desc}`;
  if (c.id === 'taktik') opt.selected = true;
  familySelect.appendChild(opt);
}
familySelect.addEventListener('change', renderCompare);
$('compare-vx').addEventListener('change', renderCompare);
$('compare-vy').addEventListener('change', renderCompare);

renderArena();
renderReplay();
renderBoard();
renderCompare();
const initialScreen = params.get('screen') || location.hash.replace('#', '') || 'arena';
if (['arena', 'replay', 'board', 'compare', 'dev'].includes(initialScreen)) showScreen(initialScreen);
if (params.get('auto') === '1') $('arena-play').click();
