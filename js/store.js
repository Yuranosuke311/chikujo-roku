"use strict";

/**
 * 状態管理と永続化（localStorage）
 * 石高は総石高（生涯獲得）と城ごとの普請進捗を分けて持つ。
 */
const Store = (() => {
  const KEY = "kokura-castle-v1";
  const KOKU_PER_MIN = 10;
  const KANJI = ["一", "二", "三", "四", "五", "六"];

  // 称号（総修練分数しきい値）。出世の道は険しい
  const TITLES = [
    { min: 0, name: "足軽" },
    { min: 600, name: "足軽組頭" },
    { min: 1500, name: "侍大将" },
    { min: 3000, name: "家老" },
    { min: 5400, name: "城代" },
    { min: 9000, name: "城主" },
    { min: 15000, name: "大名" },
    { min: 24000, name: "天下人" },
  ];

  const SUBJECTS = [
    { name: "国語", color: "#a63c2e" },
    { name: "数学", color: "#32485e" },
    { name: "英語", color: "#5a6b45" },
    { name: "理科", color: "#9c7c34" },
    { name: "社会", color: "#6d4a68" },
    { name: "その他", color: "#4c453b" },
  ];

  let state = null;

  function defaults() {
    return {
      name: "",
      koku: 0,
      totalMinutes: 0,
      sessions: [],
      bestStreak: 0,
      birthdayShownYear: 0,
      currentCastle: "kokura",
      blueprints: ["kokura"],
      completed: [],
      tickets: 0,
      castleProgress: { kokura: 0 },
      createdAt: new Date().toISOString(),
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? Object.assign(defaults(), JSON.parse(raw)) : defaults();
    } catch (e) {
      state = defaults();
    }
    // 旧データ（単一城時代）からの引き継ぎ
    if (!state.castleProgress) state.castleProgress = {};
    if (state.castleProgress.kokura === undefined) state.castleProgress.kokura = state.koku;
    if (!state.blueprints || !state.blueprints.length) state.blueprints = ["kokura"];
    if (!state.currentCastle) state.currentCastle = "kokura";
    if (!state.completed) state.completed = [];
    if (state.tickets === undefined) state.tickets = 0;
    return state;
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
  }

  function dateKey(d) {
    const dt = d ? new Date(d) : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function kokuFor(minutes, battle) {
    return Math.round(minutes * KOKU_PER_MIN * (battle ? 2 : 1));
  }

  // ---------- 城ごとの築城段階 ----------
  /** 城定義から段階しきい値を組み立てる（石垣10%・以降は各重で均等割り） */
  function stagesFor(castleId) {
    const def = CASTLE_MAP[castleId];
    const n = def.tiers.length + 1; // 各重＋最上重
    const stages = [
      { koku: 0, name: "縄張り", toast: "縄張り、定まる" },
      { koku: Math.round(def.cost * 0.1), name: "石垣", toast: "石垣、成る" },
    ];
    for (let i = 0; i < def.tiers.length; i++) {
      const frac = 0.1 + 0.9 * ((i + 1) / n);
      stages.push({
        koku: Math.round(def.cost * frac),
        name: `${KANJI[i]}重目`,
        toast: `${KANJI[i]}重目、成る`,
      });
    }
    stages.push({ koku: def.cost, name: "天守完成", toast: "天守、完成せり" });
    return stages;
  }

  function progressOf(castleId) {
    return state.castleProgress[castleId] || 0;
  }

  function stageIndexFor(castleId) {
    const stages = stagesFor(castleId);
    const p = progressOf(castleId);
    let idx = 0;
    for (let i = 0; i < stages.length; i++) if (p >= stages[i].koku) idx = i;
    return idx;
  }

  function stageProgressFor(castleId) {
    const stages = stagesFor(castleId);
    const p = progressOf(castleId);
    const idx = stageIndexFor(castleId);
    if (idx >= stages.length - 1) return { idx, ratio: 1, remain: 0, stages };
    const cur = stages[idx].koku;
    const next = stages[idx + 1].koku;
    return { idx, ratio: (p - cur) / (next - cur), remain: next - p, stages };
  }

  function isComplete(castleId) {
    return progressOf(castleId) >= CASTLE_MAP[castleId].cost;
  }

  // ---------- 記録 ----------
  /** 記録を追加。称号が上がったら巡見状を1枚授ける */
  function addSession(minutes, subject, memo, battle) {
    const before = titleFor(state.totalMinutes);
    const earned = kokuFor(minutes, battle);
    const entry = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      at: new Date().toISOString(),
      minutes,
      subject: subject || "その他",
      memo: memo || "",
      battle: !!battle,
      koku: earned,
      castle: state.currentCastle,
    };
    state.sessions.push(entry);
    state.koku += earned;
    state.castleProgress[state.currentCastle] =
      (state.castleProgress[state.currentCastle] || 0) + earned;
    state.totalMinutes += minutes;
    state.bestStreak = Math.max(state.bestStreak, streak());
    const after = titleFor(state.totalMinutes);
    let promotedTo = null;
    if (after !== before) {
      promotedTo = after;
      state.tickets += 1;
    }
    save();
    return { entry, promotedTo };
  }

  function deleteSession(id) {
    const i = state.sessions.findIndex((s) => s.id === id);
    if (i < 0) return;
    const s = state.sessions[i];
    state.koku = Math.max(0, state.koku - s.koku);
    state.totalMinutes = Math.max(0, state.totalMinutes - s.minutes);
    const cid = s.castle || state.currentCastle;
    if (state.castleProgress[cid] !== undefined) {
      state.castleProgress[cid] = Math.max(0, state.castleProgress[cid] - s.koku);
    }
    state.sessions.splice(i, 1);
    save();
  }

  function titleFor(totalMinutes) {
    let t = TITLES[0].name;
    for (const x of TITLES) if (totalMinutes >= x.min) t = x.name;
    return t;
  }

  // ---------- 集計 ----------
  function minutesOn(key) {
    return state.sessions
      .filter((s) => dateKey(s.at) === key)
      .reduce((a, s) => a + s.minutes, 0);
  }

  function sessionsOn(key) {
    return state.sessions.filter((s) => dateKey(s.at) === key).length;
  }

  function weekMinutes() {
    const now = Date.now();
    return state.sessions
      .filter((s) => now - new Date(s.at).getTime() < 7 * 86400000)
      .reduce((a, s) => a + s.minutes, 0);
  }

  function streak() {
    const days = new Set(state.sessions.map((s) => dateKey(s.at)));
    let n = 0;
    const d = new Date();
    if (!days.has(dateKey(d))) d.setDate(d.getDate() - 1);
    while (days.has(dateKey(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  function subjectTotals() {
    const map = {};
    for (const s of state.sessions) {
      map[s.subject] = (map[s.subject] || 0) + s.minutes;
    }
    return map;
  }

  return {
    load, save,
    get state() { return state; },
    TITLES, SUBJECTS, KOKU_PER_MIN,
    dateKey, kokuFor, addSession, deleteSession, titleFor,
    stagesFor, progressOf, stageIndexFor, stageProgressFor, isComplete,
    minutesOn, sessionsOn, weekMinutes, streak, subjectTotals,
  };
})();
