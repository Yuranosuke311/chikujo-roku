"use strict";

/**
 * 状態管理と永続化（localStorage）
 * 石高は総石高（生涯獲得）と城ごとの普請進捗を分けて持つ。
 */
const Store = (() => {
  const KEY = "kokura-castle-v1";
  const KOKU_PER_MIN = 10;
  // 出陣したときに合戦（石高二倍）となる確率。おおよそ十回に一度
  const BATTLE_CHANCE = 0.1;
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

  // 初めの科目。本人が足したり名前を変えたりした後の科目は state.subjects にある
  const DEFAULT_SUBJECTS = [
    { name: "国語", color: "#a63c2e" },
    { name: "数学", color: "#32485e" },
    { name: "英語", color: "#5a6b45" },
    { name: "理科", color: "#9c7c34" },
    { name: "社会", color: "#6d4a68" },
    { name: "その他", color: "#4c453b" },
  ];
  // 科目に選べる色（和紙に墨・朱の画面になじむ色）
  const SUBJECT_COLORS = [
    "#a63c2e", "#32485e", "#5a6b45", "#9c7c34", "#6d4a68",
    "#4c453b", "#2f6f73", "#b3672b", "#7a3b52", "#5b6f8f",
  ];
  const NAME_MAX = 20;
  const SUBJECT_NAME_MAX = 12;
  const SUBJECTS_MAX = 12;
  const MEMO_MAX = 500;
  const FALLBACK_COLOR = "#4c453b";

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

  /**
   * 初陣の巡見：はじめの一城を FIRST_CASTLES から引き、その城の普請から始める。
   * まだ何も記録していない人にだけ一度引ける。引いた城と日時は効果測定のために残す
   * （firstCastle がある人＝初陣の巡見で始めた人。以前からの人は小倉城で始めていて、この項目がない）。
   * 引けなかったら null
   */
  function drawFirstCastle(rand = Math.random) {
    if (state.firstCastle || state.sessions.length || state.koku) return null;
    const id = FIRST_CASTLES[Math.floor(rand() * FIRST_CASTLES.length)];
    state.currentCastle = id;
    state.blueprints = [id];
    state.castleProgress = { [id]: 0 };
    state.firstCastle = id;
    state.firstDrawAt = new Date().toISOString();
    save();
    return id;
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
    if (!Array.isArray(state.subjects) || !state.subjects.length) {
      state.subjects = DEFAULT_SUBJECTS.map((x) => ({ ...x }));
    }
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

  /** 名乗りを改める。空なら何もしない（戻り値：改めたか） */
  function setName(name) {
    const v = String(name || "").trim().slice(0, NAME_MAX);
    if (!v) return false;
    state.name = v;
    save();
    return true;
  }

  function subjectColor(name) {
    const s = state.subjects.find((x) => x.name === name);
    return s ? s.color : FALLBACK_COLOR;
  }

  /**
   * 科目を定め直す。list は [{ name, color, from }]。from は編む前の名前（足した科目は空）。
   * 名前を変えた科目は、これまでの記録の科目名も変える。消した科目の記録はそのまま残す。
   * 戻り値：問題があればその説明、なければ null（そのときだけ保存する）
   */
  function setSubjects(list) {
    const next = list.map((x) => ({
      name: String(x.name || "").trim(),
      color: SUBJECT_COLORS.includes(x.color) ? x.color : FALLBACK_COLOR,
      from: x.from || "",
    }));
    if (!next.length) return "科目を一つは残されよ";
    if (next.length > SUBJECTS_MAX) return `科目は${SUBJECTS_MAX}までとする`;
    if (next.some((x) => !x.name)) return "名のない科目がある";
    if (next.some((x) => x.name.length > SUBJECT_NAME_MAX)) return `科目の名は${SUBJECT_NAME_MAX}字までとする`;
    if (new Set(next.map((x) => x.name)).size !== next.length) return "同じ名の科目が二つある";
    const renames = new Map(next.filter((x) => x.from && x.from !== x.name).map((x) => [x.from, x.name]));
    for (const s of state.sessions) {
      if (renames.has(s.subject)) s.subject = renames.get(s.subject);
    }
    state.subjects = next.map(({ name, color }) => ({ name, color }));
    save();
    return null;
  }

  /** 日誌の記録の科目・覚え書きを直す（時間と石高は変えない） */
  function updateSession(id, subject, memo) {
    const s = state.sessions.find((x) => x.id === id);
    if (!s) return;
    s.subject = String(subject || "").trim() || s.subject;
    s.memo = String(memo || "").trim().slice(0, MEMO_MAX);
    save();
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

  /** extra は出陣中にまだ記録していない石高（出陣中の普請を先に見せるため） */
  function stageIndexFor(castleId, extra = 0) {
    const stages = stagesFor(castleId);
    const p = progressOf(castleId) + extra;
    let idx = 0;
    for (let i = 0; i < stages.length; i++) if (p >= stages[i].koku) idx = i;
    return idx;
  }

  function stageProgressFor(castleId, extra = 0) {
    const stages = stagesFor(castleId);
    const p = progressOf(castleId) + extra;
    const idx = stageIndexFor(castleId, extra);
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
      ...(battle ? { battleBy: "chance" } : {}),   // 偶然の合戦（以前は本人が選べた。その記録には付かない）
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
    setName, setSubjects, subjectColor, updateSession,
    get state() { return state; },
    get revision() { return revision; },
    get subjects() { return state.subjects; },
    TITLES, BATTLE_CHANCE, DEFAULT_SUBJECTS, SUBJECT_COLORS, KOKU_PER_MIN, NAME_MAX, SUBJECT_NAME_MAX, MEMO_MAX,
    dateKey, kokuFor, addSession, deleteSession, titleFor, drawFirstCastle,
    stagesFor, progressOf, stageIndexFor, stageProgressFor, isComplete,
    minutesOn, sessionsOn, weekMinutes, streak, subjectTotals, visualCompare,
  };
})();
