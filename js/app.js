"use strict";

/**
 * 画面の配線（タブ・タイマーUI・モーダル・演出）
 */
(() => {
  // ★ 妹の誕生日（MM-DD）。当日に祝いの演出が出る
  const CONFIG = {
    BIRTHDAY: "09-27",
    GIFT_MESSAGE: "生誕の日を祝し、この城を贈る。\n学びの日々が、そなたの天守を築くことを願って。",
  };

  let pending = null; // 記入待ちのセッション { minutes, battle, retreated }
  let selectedMin = 25;
  let currentStage = -1;

  const $ = (id) => document.getElementById(id);

  // ---------- 効果音（WebAudio・外部ファイル不要） ----------
  function playBell() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const t = ctx.currentTime;
      [[660, 0.0, 1.6], [990, 0.05, 1.2], [1320, 0.1, 0.8]].forEach(([f, delay, dur]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.001, t + delay);
        g.gain.exponentialRampToValueAtTime(0.12, t + delay + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
        o.connect(g).connect(ctx.destination);
        o.start(t + delay);
        o.stop(t + delay + dur);
      });
    } catch (e) { /* 音は出なくても支障なし */ }
  }

  // ---------- 演出トースト（複数は順番に出す） ----------
  const toastQueue = [];
  let toastActive = false;

  function queueToast(title, sub) {
    toastQueue.push([title, sub]);
    if (!toastActive) nextToast();
  }

  function nextToast() {
    const t = toastQueue.shift();
    if (!t) { toastActive = false; return; }
    toastActive = true;
    $("build-toast-title").textContent = t[0];
    $("build-toast-sub").textContent = t[1];
    $("build-toast").classList.remove("hidden");
    setTimeout(() => {
      $("build-toast").classList.add("hidden");
      setTimeout(nextToast, 250);
    }, 2500);
  }

  // ---------- 表示更新 ----------
  function updateHeader() {
    const st = Store.state;
    $("user-name").textContent = st.name || "－";
    $("user-title").textContent = Store.titleFor(st.totalMinutes);
    $("koku").textContent = st.koku.toLocaleString();
  }

  function updateStageUI() {
    const cid = Store.state.currentCastle;
    const p = Store.stageProgressFor(cid);
    $("stage-castle").textContent = CASTLE_MAP[cid].name;
    $("stage-name").textContent = p.stages[p.idx].name;
    $("stage-next").textContent = p.remain > 0
      ? `次まで ${p.remain.toLocaleString()}石`
      : "天守は成った";
    $("stage-fill").style.width = `${Math.round(p.ratio * 100)}%`;
  }

  function updateTodayStrip() {
    const key = Store.dateKey();
    $("today-min").textContent = Store.minutesOn(key);
    $("streak-days").textContent = Store.streak();
    $("today-sessions").textContent = Store.sessionsOn(key);
  }

  function updateAll() {
    updateHeader();
    updateStageUI();
    updateTodayStrip();
  }

  /** 石高の変化を城に反映。段階が上がれば築城演出、完成なら巡見状を授ける */
  function syncCastle(animate) {
    const cid = Store.state.currentCastle;
    const idx = Store.stageIndexFor(cid);
    const stages = Store.stagesFor(cid);
    const isLast = idx === stages.length - 1;
    if (idx !== currentStage) {
      Castle3D.setStage(idx, animate);
      if (animate && idx > currentStage) {
        queueToast(stages[idx].toast, isLast
          ? `見事なり。${CASTLE_MAP[cid].name}、ここに成る`
          : "城が育っている");
        playBell();
      }
      currentStage = idx;
    }
    if (isLast && !Store.state.completed.includes(cid)) {
      Store.state.completed.push(cid);
      if (animate) {
        Store.state.tickets += 3;
        queueToast("巡見状を三枚授かる", "図鑑から次の名城を探しに行ける");
      }
      Store.save();
    }
  }

  // ---------- タイマーUI ----------
  function showSetup() {
    $("timer-setup").classList.remove("hidden");
    $("timer-running").classList.add("hidden");
  }

  function showRunning() {
    $("timer-setup").classList.add("hidden");
    $("timer-running").classList.remove("hidden");
  }

  Timer.onTick = (remainMs, session) => {
    const sec = Math.ceil(remainMs / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    $("timer-display").textContent = `${m}:${String(s).padStart(2, "0")}`;
    const total = session.minutes * 60;
    $("timer-fill").style.width = `${Math.round(((total - sec) / total) * 100)}%`;
    const reward = Store.kokuFor(session.minutes, session.battle);
    $("timer-reward").textContent =
      `${session.battle ? "合戦モード　" : ""}此度の戦果 ${reward.toLocaleString()}石`;
    $("running-label").textContent = session.battle ? "合戦の陣" : "集中の陣";
    document.title = `${m}:${String(s).padStart(2, "0")} 集中中 — 城普請`;
  };

  Timer.onComplete = (minutes, session, retreated) => {
    document.title = "小倉城天守再建之記";
    showSetup();
    if (navigator.vibrate) navigator.vibrate([80, 60, 200]);
    if (minutes < 1) {
      queueToast("戦果なし", "一分に満たぬ出陣であった");
      return;
    }
    playBell();
    pending = { minutes, battle: session.battle, retreated };
    $("session-title").textContent = retreated ? "撤退なり" : "一戦、見事なり";
    $("session-stamp").textContent = retreated ? "退" : "完";
    $("session-sub").textContent =
      `${minutes}分の修練 ／ ${Store.kokuFor(minutes, session.battle).toLocaleString()}石を得た`;
    $("session-memo").value = "";
    buildChips("subject-chips");
    $("session-modal").classList.remove("hidden");
    const stamp = $("session-stamp");
    stamp.classList.remove("stamp-in");
    void stamp.offsetWidth;
    stamp.classList.add("stamp-in");
  };

  // ---------- 科目チップ ----------
  function buildChips(containerId) {
    const box = $(containerId);
    box.innerHTML = Store.SUBJECTS.map((s, i) =>
      `<button class="chip-btn ${i === Store.SUBJECTS.length - 1 ? "selected" : ""}" data-subject="${s.name}">${s.name}</button>`
    ).join("");
    box.querySelectorAll(".chip-btn").forEach((b) => {
      b.addEventListener("click", () => {
        box.querySelectorAll(".chip-btn").forEach((x) => x.classList.remove("selected"));
        b.classList.add("selected");
      });
    });
  }

  function selectedSubject(containerId) {
    const sel = $(containerId).querySelector(".chip-btn.selected");
    return sel ? sel.dataset.subject : "その他";
  }

  // ---------- 記録の確定 ----------
  function afterRecord(result) {
    updateAll();
    syncCastle(true);
    if (result.promotedTo) {
      queueToast(`出世せり ─ ${result.promotedTo}`, "巡見状を一枚授かる");
    }
    Diary.renderDiary();
  }

  function commitSession(subject, memo) {
    if (!pending) return;
    const result = Store.addSession(pending.minutes, subject, memo, pending.battle);
    pending = null;
    $("session-modal").classList.add("hidden");
    afterRecord(result);
  }

  // ---------- 城の切り替え ----------
  function handleSwitch(id) {
    currentStage = Store.stageIndexFor(id);
    Castle3D.loadCastle(CASTLE_MAP[id], currentStage);
    updateAll();
    switchTab("honmaru");
    queueToast(`${CASTLE_MAP[id].name}`, Store.isComplete(id)
      ? "完成した天守を眺める"
      : "ここより普請を始める");
  }

  // ---------- 初期化 ----------
  function initSplash() {
    if (!Store.state.name) {
      $("splash").classList.remove("hidden");
      $("splash-btn").addEventListener("click", () => {
        const name = $("splash-name").value.trim() || "そなた";
        Store.state.name = name;
        Store.save();
        $("splash").classList.add("hidden");
        updateHeader();
        checkBirthday();
      });
    } else {
      checkBirthday();
    }
  }

  function checkBirthday() {
    if (!CONFIG.BIRTHDAY) return;
    const now = new Date();
    const md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (md !== CONFIG.BIRTHDAY) return;
    if (Store.state.birthdayShownYear === now.getFullYear()) return;
    $("birthday-text").textContent = `${Store.state.name}殿、本日はそなたの生誕の日なり`;
    $("birthday-msg").textContent = CONFIG.GIFT_MESSAGE;
    $("birthday").classList.remove("hidden");
    $("birthday-btn").addEventListener("click", () => {
      $("birthday").classList.add("hidden");
      Store.state.birthdayShownYear = now.getFullYear();
      Store.save();
    });
    playBell();
  }

  /** 刻限の設定（1〜600分の数値入力のみ） */
  function setDuration(min) {
    selectedMin = Math.max(1, Math.min(600, Math.round(min) || 25));
    $("duration-num").value = selectedMin;
  }

  function initTimerControls() {
    $("duration-num").addEventListener("change", (e) => setDuration(Number(e.target.value)));
    setDuration(25);
    $("start-btn").addEventListener("click", () => {
      setDuration(Number($("duration-num").value));
      Timer.start(selectedMin, $("battle-mode").checked);
      showRunning();
    });
    $("retreat-btn").addEventListener("click", () => {
      if (confirm("陣を退くか？（経過した分の石高は持ち帰れる）")) Timer.retreat();
    });
  }

  function initModals() {
    $("session-save").addEventListener("click", () =>
      commitSession(selectedSubject("subject-chips"), $("session-memo").value.trim()));
    $("session-skip").addEventListener("click", () => commitSession("その他", ""));

    $("manual-add-btn").addEventListener("click", () => {
      buildChips("manual-chips");
      $("manual-memo").value = "";
      $("manual-min").value = 30;
      $("manual-modal").classList.remove("hidden");
    });
    $("manual-cancel").addEventListener("click", () => $("manual-modal").classList.add("hidden"));
    $("manual-save").addEventListener("click", () => {
      const min = Math.max(1, Math.min(600, Number($("manual-min").value) || 0));
      const result = Store.addSession(min, selectedSubject("manual-chips"), $("manual-memo").value.trim(), false);
      $("manual-modal").classList.add("hidden");
      afterRecord(result);
    });

    $("diary-list").addEventListener("click", (e) => {
      if (!e.target.classList.contains("diary-del")) return;
      const entry = e.target.closest(".diary-entry");
      if (entry && confirm("この記録を消すか？（石高も戻る）")) {
        Store.deleteSession(entry.dataset.id);
        updateAll();
        currentStage = Store.stageIndexFor(Store.state.currentCastle);
        Castle3D.setStage(currentStage, false);
        Diary.renderDiary();
      }
    });
  }

  function switchTab(tab) {
    document.querySelectorAll(".tab-btn").forEach((x) =>
      x.classList.toggle("active", x.dataset.tab === tab));
    ["honmaru", "nisshi", "zukan", "senseki"].forEach((t) => {
      $(`tab-${t}`).classList.toggle("hidden", t !== tab);
    });
    if (tab === "nisshi") Diary.renderDiary();
    if (tab === "zukan") Gacha.render();
    if (tab === "senseki") Diary.renderStats();
    if (tab === "honmaru") Castle3D.onResize();
  }

  function initTabs() {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.dataset.tab));
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      Store.load();
      const cid = Store.state.currentCastle;
      currentStage = Store.stageIndexFor(cid);
      Castle3D.init($("castle-canvas"), CASTLE_MAP[cid], currentStage);
      syncCastle(false);
      updateAll();
      initSplash();
      initTimerControls();
      initModals();
      initTabs();
      Gacha.init({ onSwitch: handleSwitch });
      if (Timer.resume()) showRunning();
    } catch (e) {
      window.__initError = (e && e.stack) || String(e);
      console.error("起動に失敗:", e);
    }
  });
})();
