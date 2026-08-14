"use strict";

/**
 * 集中タイマー。実時刻ベースで動くのでタブが眠っても正確。
 * 進行中のセッションは localStorage に保存し、リロード後も継続する。
 */
const Timer = (() => {
  const KEY = "kokura-castle-active";
  let active = null;
  let intervalId = null;
  let wakeLock = null;
  let onTick = null;
  let onComplete = null;

  function save() {
    if (active) localStorage.setItem(KEY, JSON.stringify(active));
    else localStorage.removeItem(KEY);
  }

  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator) {
        wakeLock = await navigator.wakeLock.request("screen");
      }
    } catch (e) { /* 画面ロック抑止は任意機能 */ }
  }

  function releaseWakeLock() {
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  }

  function start(minutes, battle) {
    const now = Date.now();
    active = { startAt: now, endAt: now + minutes * 60000, minutes, battle: !!battle };
    save();
    requestWakeLock();
    intervalId = setInterval(tick, 500);
    tick();
  }

  /** リロード時の復帰。進行中なら true を返す */
  function resume() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      active = JSON.parse(raw);
    } catch (e) { return false; }
    if (Date.now() >= active.endAt) {
      finish();
      return false;
    }
    requestWakeLock();
    intervalId = setInterval(tick, 500);
    tick();
    return true;
  }

  function tick() {
    if (!active) return;
    const remain = active.endAt - Date.now();
    if (remain <= 0) { finish(); return; }
    if (onTick) onTick(remain, active);
  }

  function finish() {
    const done = active;
    stopInternal();
    if (onComplete) onComplete(done.minutes, done, false);
  }

  /** 途中撤退。経過した分数だけ持ち帰る */
  function retreat() {
    if (!active) return;
    const elapsedMin = Math.floor((Date.now() - active.startAt) / 60000);
    const done = active;
    stopInternal();
    if (onComplete) onComplete(elapsedMin, done, true);
  }

  function stopInternal() {
    active = null;
    save();
    releaseWakeLock();
    if (intervalId) { clearInterval(intervalId); intervalId = null; }
  }

  function isRunning() { return !!active; }
  function current() { return active; }

  return {
    start, resume, retreat, isRunning, current,
    set onTick(fn) { onTick = fn; },
    set onComplete(fn) { onComplete = fn; },
  };
})();
