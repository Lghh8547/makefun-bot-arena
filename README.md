# BotArena — 自主 Bot 密封競價決鬥場

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Lghh8547/makefun-bot-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Lghh8547/makefun-bot-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

兩個自主 Bot 為 30 張配送訂單密封出價的決鬥場：出價最低者得標，同一種子永遠打出同一場對決。看對決、逐單重播、看循環賽排行榜、對比兩個版本的 Bot、匯出匯入對決記錄——全部離線、不用聯網。

## 怎麼打開

```sh
node serve.ts
# 打開 http://localhost:8080
```

也可以用任何靜態 HTTP 伺服器直接打開 `game/`（`game/index.html`）。不需要建置步驟、不用安裝任何東西。

## 規則

- 一場對決是 30 張訂單，每單容量 1–5 單位、天花板 8–28 分。
- 每方起始 24 容量。成本每單位 3 分。
- 每單雙方看見訂單容量、天花板與自己剩餘容量，各交一個隱藏整數出價，或放棄。
- 有效出價須高於成本、不高於天花板、且容量足夠；最低有效價得標，同價由 A 座優先。
- 得標者花掉該單容量，賺出價 − 成本。無人出有效價時該單流標。
- 同一批訂單打兩局，第二局換位，每局重新從 24 容量開始；兩局總分高者勝，一樣為和局。

## 畫面

1. **競技場**：選 Bot A、Bot B 與種子，逐單打完整場對決；播放、暫停、單步前進／後退，兩局比分與剩餘容量即時可見。
2. **重播**：用種子重開任何一場已打完的對決，滑桿逐單看每單為什麼輸贏。
3. **排行榜**：四個內建 Bot 循環賽（勝 3 分、和 1 分），含均分與總分。
4. **版本對比**：同一 Bot 的 v1、v2 對同一批對手、用同一批種子各打 9 場，比較總分並列出結果改變的訂單。
5. **開發者**：Bot 介面說明、對決記錄 JSON 匯出與匯入。

## 內建 Bot

| Bot | 策略 |
| --- | --- |
| Sprint | 低價搶量：只要有利潤就出最低有效價 |
| Marge | 利潤優先：出價取天花板與成本之間的一部分 |
| Taktik | 戰術適應：容量充裕搶量、吃緊保利潤，尾盤轉攻 |
| Zufall-fix | 定數隨機：種子決定的偽隨機出價 |

每個 Bot 都有 v1 與 v2 兩個版本，行為差異見 `game/src/bots.js`。

## Bot 介面

一個 Bot 就是一個 JavaScript 函式：

```js
function myBot(state, random) {
  // state: { orderIndex, ordersTotal, size, ceiling, cost,
  //   capacityLeft, capacityStart, ordersLeft,
  //   myScore, oppScore, leg, seed }
  // random: () => [0, 1) —— 本場專用的種子亂數
  if (state.ceiling <= state.cost) return null; // 放棄
  return state.cost + 1;
}
```

回傳整數出價或 `null`（放棄）。Bot 必須是決定性的：同一種子、同一狀態永遠回傳同一出價，禁止 `Math.random` 與 `Date`。

## 加入自己的 Bot

在 `game/src/bots.js` 的 `FACTORIES` 加一個家族：給它 `id`、`name`、`desc`、版本清單與 `make(version)`，它就會出現在競技場、排行榜與版本對比裡。

## 決定性

同一種子、同一對 Bot 永遠產生同一份對決記錄。重播畫面顯示種子與對決記錄雜湊（log hash），可驗證兩場對決是否完全相同。

## 技術

- 純靜態檔案：`game/index.html` + ES 模組，無函式庫、無網路請求、無外部字型。
- 引擎在 `game/src/engine.js`（訂單產生、對決邏輯、排行榜、版本對比），Bot 在 `game/src/bots.js`，介面在 `game/src/app.js`。
- `main.ts`（Node 22）把 `game/`、`screenshots/` 複製到輸出目錄並寫入 `dossier.json`。
- MIT 授權。
