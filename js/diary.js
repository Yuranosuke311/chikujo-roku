"use strict";

/**
 * 陣中日誌タブと戦績タブの描画
 */
const Diary = (() => {
  const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

  function subjectColor(name) {
    const s = Store.SUBJECTS.find((x) => x.name === name);
    return s ? s.color : "#4c453b";
  }

  function fmtDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
    const thisYear = new Date().getFullYear();
    return (y !== thisYear ? `${y}年 ` : "") + `${m}月${d}日（${wd}）`;
  }

  function fmtTime(iso) {
    const d = new Date(iso);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function esc(s) {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function renderDiary() {
    const list = document.getElementById("diary-list");
    const sessions = Store.state.sessions.slice().reverse();
    if (sessions.length === 0) {
      list.innerHTML = `<p class="diary-empty">まだ記録がない<br>本丸より出陣されよ</p>`;
      return;
    }
    const byDay = new Map();
    for (const s of sessions) {
      const key = Store.dateKey(s.at);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(s);
    }
    let html = "";
    for (const [key, entries] of byDay) {
      const total = entries.reduce((a, s) => a + s.minutes, 0);
      html += `<div class="diary-day">
        <div class="diary-date"><span>${fmtDate(key)}</span>
        <span class="diary-date-total">計 ${total}分</span></div>`;
      for (const s of entries) {
        html += `<div class="diary-entry" data-id="${s.id}">
          <span class="diary-time">${fmtTime(s.at)}</span>
          <div class="diary-body">
            <div class="diary-tags">
              <span class="subject-chip" style="color:${subjectColor(s.subject)}">${esc(s.subject)}</span>
              ${s.battle ? '<span class="chip-battle">合戦</span>' : ""}
            </div>
            ${s.memo ? `<p class="diary-memo">${esc(s.memo)}</p>` : ""}
          </div>
          <span class="diary-min">${s.minutes}分</span>
          <button class="diary-del" aria-label="この記録を消す">×</button>
        </div>`;
      }
      html += `</div>`;
    }
    list.innerHTML = html;
  }

  function renderStats() {
    const st = Store.state;
    const totalH = st.totalMinutes / 60;
    document.getElementById("stat-total-h").textContent =
      totalH >= 10 ? Math.round(totalH) : totalH.toFixed(1);
    document.getElementById("stat-sessions").textContent = st.sessions.length;
    document.getElementById("stat-week-h").textContent = (Store.weekMinutes() / 60).toFixed(1);
    document.getElementById("stat-best-streak").textContent = st.bestStreak;

    // 科目別の内訳
    const totals = Store.subjectTotals();
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const max = entries.length ? entries[0][1] : 1;
    const bars = document.getElementById("subject-bars");
    if (entries.length === 0) {
      bars.innerHTML = `<p class="diary-empty">記録が集まると内訳が現れる</p>`;
    } else {
      bars.innerHTML = entries.map(([name, min]) => `
        <div class="subject-bar-row">
          <span class="subject-bar-name">${esc(name)}</span>
          <div class="subject-bar-track">
            <div class="subject-bar-fill" style="width:${Math.round((min / max) * 100)}%;background:${subjectColor(name)}"></div>
          </div>
          <span class="subject-bar-min">${min}分</span>
        </div>`).join("");
    }

    // 出世の道
    const road = document.getElementById("title-road");
    const cur = Store.titleFor(st.totalMinutes);
    road.innerHTML = Store.TITLES.map((t) => {
      const reached = st.totalMinutes >= t.min;
      const isCur = t.name === cur;
      return `<div class="title-step ${reached ? "reached" : ""} ${isCur ? "current" : ""}">
        <span class="title-step-marker"></span>
        <span class="title-step-name">${t.name}</span>
        <span class="title-step-req">${t.min > 0 ? `${Math.round(t.min / 60)}時間〜` : "はじまり"}</span>
      </div>`;
    }).join("");
  }

  return { renderDiary, renderStats };
})();
