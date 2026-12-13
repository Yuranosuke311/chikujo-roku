"use strict";

/**
 * 状態管理と永続化（localStorage）
 * 石高は総石高（生涯獲得）と城ごとの普請進捗を分けて持つ。
 */
const Store = (() => {
  const KEY = "kokura-castle-v1";
  const KOKU_PER_MIN = 10;
  const KANJI = ["一", "二", "三", "四", "五", "六"];
  // 3D の見た目の版。上げると、切り替えた日が visualHistory に残る（効果測定用）
  const VISUAL_VERSION = 2;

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
  let revision = 0;          // 記録が変わるたびに増える（送信中に変わったかを見分ける）
  const saveListeners = [];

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
      birthday: "",                 // 生誕の日 "MM-DD"（空なら祝いの演出は出さない）
      createdAt: new Date().toISOString(),
    };
  }

  function load() {
    let isNew = true;
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? Object.assign(defaults(), JSON.parse(raw)) : defaults();
      isNew = !raw;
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
    recordVisualVersion(isNew);
    recordOpenDay();
    return state;
  }

  /**
   * アプリを開いた日を残す（修練した日の手前の先行指標）。
   * 開いたのに修練しなかった日が多ければ、入口（見た目・演出）より中身の側を疑う。
   */
  const OPEN_DAYS_MAX = 400;
  function recordOpenDay() {
    if (!Array.isArray(state.openDays)) state.openDays = [];
    const key = dateKey(new Date());
    if (state.openDays[state.openDays.length - 1] === key) return;
    state.openDays.push(key);
    if (state.openDays.length > OPEN_DAYS_MAX) state.openDays.splice(0, state.openDays.length - OPEN_DAYS_MAX);
    save(true);
  }

  /**
   * 見た目の版と切り替えた日を記録する。版の記録がない既存データは、
   * 作り始めた日から第1版を使っていたとみなす。切り替えた日を確定させるためその場で保存する。
   */
  function recordVisualVersion(isNew) {
    if (!Array.isArray(state.visualHistory)) {
      state.visualHistory = isNew ? [] : [{ version: 1, since: state.createdAt }];
    }
    const last = state.visualHistory[state.visualHistory.length - 1];
    if (!last || last.version !== VISUAL_VERSION) {
      state.visualHistory.push({ version: VISUAL_VERSION, since: new Date().toISOString() });
      save(true);
    }
  }

  /**
   * 端末に保存する。記録の変更なら「未送信の変更あり」（dirty）にして、クラウド同期に知らせる。
   * silent=true は開いた日などの自動の記帳：別端末の新しい記録を上書きしないよう、変更扱いにしない。
   */
  function save(silent) {
    if (!silent) {
      state.dirty = true;
      revision++;
    }
    localStorage.setItem(KEY, JSON.stringify(state));
    if (!silent) saveListeners.forEach((fn) => fn());
  }

  function onSave(fn) {
    saveListeners.push(fn);
  }

  /** 保存データを丸ごと差し替える（クラウドの記録を採るとき）。画面は呼び出し側で読み直す */
  function replaceState(next) {
    localStorage.setItem(KEY, JSON.stringify(next));
  }

  /** この端末の記録を消す（ログアウト時。クラウドには残っている） */
  function clearLocal() {
    localStorage.removeItem(KEY);
  }

  /** まだ何も記録していないか（クラウドの記録をそのまま採ってよいか） */
  function isEmpty() {
    return !state.sessions.length && !state.koku;
  }

  /** 記録の要約（同期で食い違ったとき、どちらを残すか選ぶ材料） */
  function summarize(st) {
    const sessions = (st && st.sessions) || [];
    const last = sessions.reduce((a, x) => (x.at > a ? x.at : a), "");
    return {
      name: (st && st.name) || "",
      sessions: sessions.length,
      koku: (st && st.koku) || 0,
      totalMinutes: (st && st.totalMinutes) || 0,
      lastAt: last || null,
    };
  }

  /** 生誕の日を定める（"MM-DD" か空文字） */
  function setBirthday(md) {
    state.birthday = /^\d{2}-\d{2}$/.test(md || "") ? md : "";
    save();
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

  /** from から n 日のうち、days（日付キーの集合）に含まれる日の数 */
  function activeDaysIn(days, from, n) {
    const d = new Date(from);
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (days.has(dateKey(d))) count++;
      d.setDate(d.getDate() + 1);
    }
    return count;
  }

  /**
   * 今の見た目に切り替えた日の前後で、修練した日数を同じ日数ずつ比べる。
   * 切り替え前の記録がない（はじめから今の版）なら null。
   */
  function visualCompare() {
    const hist = state.visualHistory || [];
    if (hist.length < 2) return null;
    const cur = hist[hist.length - 1];
    const start = new Date(cur.since);
    start.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const span = Math.round((today - start) / 86400000) + 1; // 切り替えた日を含む
    const beforeStart = new Date(start);
    beforeStart.setDate(beforeStart.getDate() - span);
    const days = new Set(state.sessions.map((s) => dateKey(s.at)));
    // 修練した日は開いた日でもある（開いた日の記録を始める前の日も取りこぼさない）
    const opened = new Set([...(state.openDays || []), ...days]);
    return {
      version: cur.version,
      since: dateKey(start),
      span,
      after: activeDaysIn(days, start, span),
      before: activeDaysIn(days, beforeStart, span),
      openedAfter: activeDaysIn(opened, start, span),
    };
  }

  function subjectTotals() {
    const map = {};
    for (const s of state.sessions) {
      map[s.subject] = (map[s.subject] || 0) + s.minutes;
    }
    return map;
  }

  return {
    load, save, onSave, replaceState, clearLocal, isEmpty, summarize, setBirthday,
    get state() { return state; },
    get revision() { return revision; },
    TITLES, SUBJECTS, KOKU_PER_MIN,
    dateKey, kokuFor, addSession, deleteSession, titleFor,
    stagesFor, progressOf, stageIndexFor, stageProgressFor, isComplete,
    minutesOn, sessionsOn, weekMinutes, streak, subjectTotals, visualCompare,
  };
})();
