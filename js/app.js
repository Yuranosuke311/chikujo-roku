"use strict";

/**
 * 画面の配線（タブ・タイマーUI・モーダル・演出）
 */
(() => {
  // 生誕の日の祝いの言葉。日付は本人が拝命の儀か戦績タブで定める（Store.state.birthday）
  const CONFIG = {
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

  /** extra は出陣中にまだ記録していない石高（出陣中は普請の進みを先に見せる） */
  function updateStageUI(extra = 0) {
    const cid = Store.state.currentCastle;
    const p = Store.stageProgressFor(cid, extra);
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

  // ---------- 出陣中の普請 ----------
  // 出陣中は、経過した分の石高（退いても持ち帰れる分）で城を先に建てて見せる。
  // 段階を越えたら職人の普請を上演し、記録したときに祝いのトーストと鐘を出す（集中を乱さないよう出陣中は鳴らさない）
  let liveCastle = null;   // 出陣中の普請を見せている城
  let liveShown = -1;      // 出陣中に見せている段階

  function liveExtra(session) {
    const elapsedMin = Math.floor((Date.now() - session.startAt) / 60000);
    return elapsedMin >= 1 ? Store.kokuFor(Math.min(elapsedMin, session.minutes), session.battle) : 0;
  }

  function updateLiveBuild(session) {
    const cid = Store.state.currentCastle;
    if (cid !== liveCastle) {
      liveCastle = cid;
      liveShown = currentStage;
    }
    const extra = liveExtra(session);
    const p = Store.stageProgressFor(cid, extra);
    if (p.idx > liveShown) {
      // 一段だけ上がるときは普請を上演する（復帰直後などで何段も越えたら、そのまま見せる）
      Castle3D.setStage(p.idx, p.idx === liveShown + 1);
      liveShown = p.idx;
    }
    Castle3D.setLiveRatio(p.idx >= p.stages.length - 1 ? null : p.ratio);
    updateStageUI(extra);
  }

  function endLiveBuild() {
    liveCastle = null;
    liveShown = -1;
    Castle3D.setLiveRatio(null);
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
      `${session.battle ? "合戦　" : ""}此度の戦果 ${reward.toLocaleString()}石`;
    $("running-label").textContent = session.battle ? "合戦の陣" : "集中の陣";
    document.title = `${m}:${String(s).padStart(2, "0")} 集中中 — 築城録`;
    updateLiveBuild(session);
  };

  Timer.onComplete = (minutes, session, retreated) => {
    document.title = "築城録";
    if (minutes >= 1) useBattleDraw();   // 記録が残る出陣で、引いた合戦を使い切る
    setBattleLook(false);
    showSetup();
    endLiveBuild();   // 見せた段階は、記録すると石高で確かになる（syncCastle で祝う）
    if (navigator.vibrate) navigator.vibrate([80, 60, 200]);
    if (minutes < 1) {
      Castle3D.setStage(currentStage, false);
      updateStageUI();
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
  /**
   * 科目のチップを並べる。selected を選んだ状態にする（省略時は最後の科目）。
   * 今の科目にない名（消した科目の古い記録）を選ぶときは、その名のチップも足す。
   */
  function buildChips(containerId, selected) {
    const box = $(containerId);
    const names = Store.subjects.map((x) => x.name);
    if (selected && !names.includes(selected)) names.push(selected);
    const pick = selected || names[names.length - 1];
    box.innerHTML = names.map((name) => {
      const e = Diary.esc(name);
      return `<button class="chip-btn ${name === pick ? "selected" : ""}" data-subject="${e}">${e}</button>`;
    }).join("");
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

  // ---------- 生誕の日の入力 ----------
  /** 月・日の選択肢を作り、"MM-DD" を選んだ状態にする（未選択は「－」） */
  function fillBirthdaySelects(monthId, dateId, md) {
    const [m, d] = (md || "").split("-");
    const opts = (n) => ['<option value="">－</option>']
      .concat(Array.from({ length: n }, (_, i) => {
        const v = String(i + 1).padStart(2, "0");
        return `<option value="${v}">${i + 1}</option>`;
      })).join("");
    $(monthId).innerHTML = opts(12);
    $(dateId).innerHTML = opts(31);
    $(monthId).value = m || "";
    $(dateId).value = d || "";
  }

  function readBirthday(monthId, dateId) {
    const m = $(monthId).value, d = $(dateId).value;
    return m && d ? `${m}-${d}` : "";
  }

  // ---------- 初期化 ----------
  function initSplash() {
    fillBirthdaySelects("splash-bmonth", "splash-bdate", "");
    if (!Store.state.name) {
      $("splash").classList.remove("hidden");
      $("splash-btn").addEventListener("click", () => {
        Store.setName($("splash-name").value || "そなた");
        Store.setBirthday(readBirthday("splash-bmonth", "splash-bdate"));
        $("splash").classList.add("hidden");
        $("set-name").value = Store.state.name;
        updateHeader();
        renderBirthdaySetting();
        // 初陣の巡見：はじめの一城を引いてから普請を始める（まだ何も記録していない人だけ）
        const first = Store.drawFirstCastle();
        if (!first) return checkBirthday();
        Gacha.showFirstDraw(first, (id) => {
          currentStage = Store.stageIndexFor(id);
          Castle3D.loadCastle(CASTLE_MAP[id], currentStage);
          updateAll();
          queueToast(CASTLE_MAP[id].name, "ここより普請を始める");
          checkBirthday();
        });
      });
      $("splash-login").addEventListener("click", () => Cloud.signIn());
    } else {
      checkBirthday();
    }
  }

  // ---------- 名乗り ----------
  function initNameSetting() {
    $("set-name").value = Store.state.name;
    $("name-save").addEventListener("click", () => {
      if (!Store.setName($("set-name").value)) {
        queueToast("名乗り", "名を記されよ");
        $("set-name").value = Store.state.name;
        return;
      }
      $("set-name").value = Store.state.name;
      updateHeader();
      queueToast("名乗り", `${Store.state.name}殿と改めた`);
    });
  }

  // ---------- 日誌の科目を編む ----------
  let subjectDraft = [];

  function renderSubjectPreview() {
    $("subject-preview").innerHTML = Store.subjects.map((x) =>
      `<span class="subject-chip" style="color:${x.color}">${Diary.esc(x.name)}</span>`).join("");
  }

  function renderSubjectRows() {
    $("subject-rows").innerHTML = subjectDraft.map((x, i) => `
      <div class="subject-row" data-i="${i}">
        <button class="subject-color" data-act="color" style="background:${x.color}" aria-label="色を変える"></button>
        <input class="subject-name" data-act="name" value="${Diary.esc(x.name)}" maxlength="${Store.SUBJECT_NAME_MAX}" aria-label="科目の名">
        <button class="subject-move" data-act="up" aria-label="上へ" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="subject-move" data-act="down" aria-label="下へ" ${i === subjectDraft.length - 1 ? "disabled" : ""}>↓</button>
        <button class="subject-move" data-act="del" aria-label="消す">×</button>
      </div>`).join("");
  }

  function showSubjectError(msg) {
    $("subject-error").textContent = msg || "";
    $("subject-error").classList.toggle("hidden", !msg);
  }

  function initSubjectEditor() {
    renderSubjectPreview();
    $("subject-edit-btn").addEventListener("click", () => {
      subjectDraft = Store.subjects.map((x) => ({ ...x, from: x.name }));
      showSubjectError("");
      renderSubjectRows();
      $("subject-modal").classList.remove("hidden");
    });
    $("subject-rows").addEventListener("input", (e) => {
      if (e.target.dataset.act !== "name") return;
      subjectDraft[Number(e.target.closest(".subject-row").dataset.i)].name = e.target.value;
    });
    $("subject-rows").addEventListener("click", (e) => {
      const act = e.target.dataset.act;
      if (!act || act === "name") return;
      const i = Number(e.target.closest(".subject-row").dataset.i);
      const colors = Store.SUBJECT_COLORS;
      if (act === "color") {
        const x = subjectDraft[i];
        x.color = colors[(colors.indexOf(x.color) + 1) % colors.length];
        e.target.style.background = x.color;
        return;
      }
      if (act === "up" && i > 0) subjectDraft.splice(i - 1, 0, subjectDraft.splice(i, 1)[0]);
      if (act === "down" && i < subjectDraft.length - 1) subjectDraft.splice(i + 1, 0, subjectDraft.splice(i, 1)[0]);
      if (act === "del") subjectDraft.splice(i, 1);
      renderSubjectRows();
    });
    $("subject-add").addEventListener("click", () => {
      const used = new Set(subjectDraft.map((x) => x.color));
      const color = Store.SUBJECT_COLORS.find((c) => !used.has(c)) || Store.SUBJECT_COLORS[0];
      subjectDraft.push({ name: "", color, from: "" });
      renderSubjectRows();
      const inputs = $("subject-rows").querySelectorAll(".subject-name");
      inputs[inputs.length - 1].focus();
    });
    $("subject-cancel").addEventListener("click", () => $("subject-modal").classList.add("hidden"));
    $("subject-save").addEventListener("click", () => {
      const err = Store.setSubjects(subjectDraft);
      if (err) return showSubjectError(err);
      $("subject-modal").classList.add("hidden");
      renderSubjectPreview();
      Diary.renderStats();
      queueToast("日誌の科目", "しかと定めた");
    });
  }

  // ---------- 日誌の記録を直す ----------
  let editingId = null;

  function openEntryEditor(id) {
    const s = Store.state.sessions.find((x) => x.id === id);
    if (!s) return;
    editingId = id;
    const d = new Date(s.at);
    $("entry-info").textContent =
      `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}・${s.minutes}分` +
      (s.battle ? "（合戦）" : "") + "　時間と石高は変わらない";
    buildChips("entry-chips", s.subject);
    $("entry-memo").value = s.memo || "";
    $("entry-modal").classList.remove("hidden");
  }

  function closeEntryEditor() {
    editingId = null;
    $("entry-modal").classList.add("hidden");
  }

  function initEntryEditor() {
    $("diary-list").addEventListener("click", (e) => {
      if (!e.target.classList.contains("diary-edit")) return;
      const entry = e.target.closest(".diary-entry");
      if (entry) openEntryEditor(entry.dataset.id);
    });
    $("entry-cancel").addEventListener("click", closeEntryEditor);
    $("entry-save").addEventListener("click", () => {
      Store.updateSession(editingId, selectedSubject("entry-chips"), $("entry-memo").value);
      closeEntryEditor();
      Diary.renderDiary();
    });
    $("entry-delete").addEventListener("click", () => {
      if (!confirm("この記録を消すか？（石高も戻る）")) return;
      Store.deleteSession(editingId);
      closeEntryEditor();
      updateAll();
      currentStage = Store.stageIndexFor(Store.state.currentCastle);
      Castle3D.setStage(currentStage, false);
      Diary.renderDiary();
    });
  }

  function renderBirthdaySetting() {
    fillBirthdaySelects("set-bmonth", "set-bdate", Store.state.birthday);
  }

  function initBirthdaySetting() {
    renderBirthdaySetting();
    $("bday-save").addEventListener("click", () => {
      Store.setBirthday(readBirthday("set-bmonth", "set-bdate"));
      queueToast("生誕の日", Store.state.birthday ? "しかと定めた" : "空けておく");
    });
  }

  // ---------- 記録の預け先（クラウド保存） ----------
  function fmtDateTime(iso) {
    if (!iso) return "なし";
    const d = new Date(iso);
    return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function summaryText(sum) {
    return `${sum.name || "名なし"}殿・出陣 ${sum.sessions}回・${sum.koku.toLocaleString()}石\n最後の修練 ${fmtDateTime(sum.lastAt)}`;
  }

  /** 食い違ったとき、どちらの記録で続けるかを選んでもらう */
  function askConflict(local, cloud) {
    $("sync-local-sum").textContent = summaryText(local);
    $("sync-cloud-sum").textContent = summaryText(cloud);
    $("sync-modal").classList.remove("hidden");
    return new Promise((resolve) => {
      const done = (choice) => {
        $("sync-modal").classList.add("hidden");
        resolve(choice);
      };
      $("sync-cloud").onclick = () => done("cloud");
      $("sync-local").onclick = () => done("local");
    });
  }

  function renderAccount(st) {
    const show = (id, on) => $(id).classList.toggle("hidden", !on);
    $("splash-login").classList.toggle("hidden", !(st.configured && !st.user));
    if (!st.configured) {
      $("account-status").textContent = "記録はこの端末にだけ保存されている";
      $("account-note").textContent = "クラウド保存は未設定（js/cloud-config.js）";
      show("login-btn", false); show("logout-btn", false); show("delete-cloud-btn", false);
    } else if (!st.user) {
      $("account-status").textContent = "記録はこの端末にだけ保存されている";
      $("account-note").textContent = "ログインすると記録を預けられ、別の端末でも続きから始められる。預かるのは名前と修練の記録だけ";
      show("login-btn", true); show("logout-btn", false); show("delete-cloud-btn", false);
    } else {
      const who = st.user.email || st.user.name || "ログイン中";
      const when = st.syncing ? "送受信中…" : st.lastSync ? `最後の同期 ${fmtDateTime(st.lastSync.toISOString())}` : "同期待ち";
      $("account-status").textContent = `${who} に預けている（${when}）`;
      $("account-note").textContent = "ログアウトすると、この端末の記録は消える（預けた記録は残り、ログインし直せば戻る）";
      show("login-btn", false); show("logout-btn", true); show("delete-cloud-btn", true);
    }
    $("account-error").textContent = st.error ? `うまく送受信できなかった（${st.error}）` : "";
    show("account-error", !!st.error);
  }

  function initAccount() {
    if (!window.Cloud) return; // 同期の部品が読めなくても、端末内保存だけで動かす
    $("login-btn").addEventListener("click", () => Cloud.signIn());
    $("logout-btn").addEventListener("click", async () => {
      if (!confirm("ログアウトするか？\nこの端末の記録は消える（預けた記録は残る）")) return;
      if (!(await Cloud.signOut())) alert("まだ送れていない記録があるため、ログアウトをやめた。通信のよい所でもう一度試されよ");
    });
    $("delete-cloud-btn").addEventListener("click", async () => {
      if (!confirm("預けた記録を消して、ログアウトするか？\nこの端末の記録は残る。消した記録は元に戻せない")) return;
      if (await Cloud.deleteCloud()) queueToast("預けた記録を消した", "この端末の記録は残っている");
    });
    Cloud.onChange(renderAccount);
    Cloud.init({ askConflict, reload: () => location.reload() });
  }

  function checkBirthday() {
    if (!Store.state.birthday) return;
    const now = new Date();
    const md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (md !== Store.state.birthday) return;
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

  // ---------- 合戦（偶然の石高二倍） ----------
  // 次の出陣が合戦かは、引いた結果を記録が残るまで取っておく（すぐ退いて引き直せないように）
  const BATTLE_DRAW_KEY = "kokura-castle-next-battle";

  function drawBattle(rand = Math.random) {
    let v = localStorage.getItem(BATTLE_DRAW_KEY);
    if (v !== "1" && v !== "0") {
      v = rand() < Store.BATTLE_CHANCE ? "1" : "0";
      localStorage.setItem(BATTLE_DRAW_KEY, v);
    }
    return v === "1";
  }

  function useBattleDraw() {
    localStorage.removeItem(BATTLE_DRAW_KEY);
  }

  function setBattleLook(battle) {
    $("timer-running").classList.toggle("is-battle", !!battle);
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
      const battle = drawBattle();
      Timer.start(selectedMin, battle);
      setBattleLook(battle);
      showRunning();
      if (battle) {
        queueToast("敵襲！", "これより合戦。此度の石高は二倍");
        playBell();
        if (navigator.vibrate) navigator.vibrate([60, 40, 60, 40, 120]);
      }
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
      initNameSetting();
      initSubjectEditor();
      initEntryEditor();
      initBirthdaySetting();
      initAccount();
      Gacha.init({ onSwitch: handleSwitch });
      if (Timer.resume()) { setBattleLook(Timer.current() && Timer.current().battle); showRunning(); }
    } catch (e) {
      window.__initError = (e && e.stack) || String(e);
      console.error("起動に失敗:", e);
    }
  });
})();
