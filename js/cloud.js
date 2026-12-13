/**
 * クラウド保存（Supabase）。Google でログインすると、保存データを1ユーザー1行で預ける。
 *
 * - js/cloud-config.js に URL と公開用キーがなければ何もしない（端末内保存だけで動く）
 * - 記録が変わると少し待って送る。送れなかった分は次の保存・通信回復・画面を離れるときに送り直す
 * - ログイン時、預けてある記録とこの端末の記録が食い違えば、どちらで続けるかを本人に選んでもらう
 *
 * 同期の判断に使う端末だけの印（クラウドへは送らない）：
 *   cloudUser … この端末の記録を預けているアカウント
 *   syncedAt  … 最後に送った／受け取ったときのクラウド側の更新時刻
 *   dirty     … まだ送っていない記録の変更がある
 */
const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
const TABLE = "castle_saves";
const LOCAL_ONLY = ["cloudUser", "syncedAt", "dirty"];
const PUSH_DELAY_MS = 2000;

let client = null;
let user = null;
let handlers = null;
let pushTimer = null;
let pushing = null;
const listeners = [];
const status = { configured: false, user: null, syncing: false, lastSync: null, error: null };

function emit() {
  listeners.forEach((fn) => fn(status));
}

function setError(where, error) {
  status.error = `${where}: ${(error && error.message) || error}`;
  console.warn("[cloud]", status.error);
  emit();
}

/** 送る形にする（端末だけの印を外す） */
function payloadState() {
  const st = Object.assign({}, Store.state);
  LOCAL_ONLY.forEach((k) => delete st[k]);
  return st;
}

function earliestSessionAt(st) {
  const ats = (st.sessions || []).map((x) => x.at).filter(Boolean).sort();
  return ats[0] || null;
}

/** 今の記録を送る。成功したら true */
async function push() {
  if (!client || !user) return false;
  clearTimeout(pushTimer);
  if (pushing) await pushing; // 送信が重ならないよう、前の送信を待つ
  const rev = Store.revision;
  const now = new Date().toISOString();
  status.syncing = true;
  emit();
  pushing = client.from(TABLE).upsert({
    user_id: user.id,
    state: payloadState(),
    updated_at: now,
    last_seen_at: now,
    first_session_at: earliestSessionAt(Store.state),
  }).select("updated_at").single();
  const { data, error } = await pushing;
  pushing = null;
  status.syncing = false;
  if (error) { setError("送信", error); return false; }
  const st = Store.state;
  st.cloudUser = user.id;
  st.syncedAt = data.updated_at;
  st.dirty = Store.revision !== rev; // 送信中に記録が変わっていたら、まだ未送信
  Store.save(true);
  status.lastSync = new Date();
  status.error = null;
  emit();
  if (st.dirty) schedulePush();
  return true;
}

function schedulePush() {
  if (!client || !user) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, PUSH_DELAY_MS);
}

/** 開いた時刻だけを残す（記録は変えない） */
async function touch() {
  const { error } = await client.from(TABLE).update({ last_seen_at: new Date().toISOString() }).eq("user_id", user.id);
  if (error) setError("更新", error);
}

/** 預けてある記録を採る。この端末で開いた日は合わせて残す */
function adopt(row) {
  const next = Object.assign({}, row.state);
  const days = new Set([...(row.state.openDays || []), ...(Store.state.openDays || [])]);
  next.openDays = [...days].sort();
  next.cloudUser = user.id;
  next.syncedAt = row.updated_at;
  next.dirty = false;
  Store.replaceState(next);
  handlers.reload();
}

/** ログインした直後（読み込み時にログイン済みだった場合も）に、どちらの記録で続けるかを決める */
async function syncOnLogin() {
  status.syncing = true;
  emit();
  const { data: row, error } = await client.from(TABLE).select("state, updated_at").eq("user_id", user.id).maybeSingle();
  status.syncing = false;
  if (error) { setError("受信", error); return; }
  const st = Store.state;
  if (!row) { await push(); return; }                         // 初めて預ける
  const linked = st.cloudUser === user.id;
  if (linked && row.updated_at === st.syncedAt) {               // クラウド側は前回から変わっていない
    if (st.dirty) await push();
    else { await touch(); status.lastSync = new Date(); emit(); }
    return;
  }
  if (linked && !st.dirty) { adopt(row); return; }              // 別の端末で進んだ分を受け取る
  if (!linked && Store.isEmpty()) { adopt(row); return; }       // この端末はまっさら
  const choice = await handlers.askConflict(
    Store.summarize(st), Store.summarize(row.state), row.updated_at);
  if (choice === "cloud") adopt(row);
  else await push();
}

async function handleAuth(session) {
  const u = session && session.user;
  if (!u) {
    user = null;
    status.user = null;
    emit();
    return;
  }
  if (user && user.id === u.id) return; // トークン更新などで呼ばれても同期し直さない
  user = u;
  const meta = u.user_metadata || {};
  status.user = { id: u.id, email: u.email || "", name: meta.full_name || meta.name || "" };
  emit();
  await syncOnLogin();
}

async function start(c) {
  client = c;
  status.configured = true;
  emit();
  Store.onSave(schedulePush);
  window.addEventListener("online", () => { if (Store.state.dirty) push(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && Store.state.dirty) push();
  });
  // コールバックの中で Supabase を呼ぶと詰まることがあるので、一拍おいて処理する
  client.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => handleAuth(session).catch((e) => setError("同期", e)), 0);
  });
}

const Cloud = {
  get status() { return status; },

  onChange(fn) {
    listeners.push(fn);
    fn(status);
  },

  /** app.js から一度だけ呼ぶ。h = { askConflict(local, cloud, cloudUpdatedAt) → "cloud"|"local", reload() } */
  async init(h) {
    handlers = h;
    const cfg = window.CLOUD_CONFIG || {};
    if (!cfg.url || !cfg.key) { emit(); return; }
    try {
      const { createClient } = await import(SUPABASE_JS);
      await start(createClient(cfg.url, cfg.key, {
        auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce" },
      }));
    } catch (e) {
      setError("読み込み", e);
    }
  },

  /** Google のログイン画面へ移る（戻ってくると自動で同期する） */
  async signIn() {
    if (!client) return;
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error) setError("ログイン", error);
  },

  /**
   * ログアウトして、この端末の記録を消す（共用の端末に記録を残さないため）。
   * 未送信の変更が送れなかったときは消さずにやめる。戻り値は成否。
   */
  async signOut() {
    if (!client || !user) return false;
    if (Store.state.dirty && !(await push())) return false;
    await client.auth.signOut();
    user = null;
    status.user = null;
    Store.clearLocal();
    handlers.reload();
    return true;
  },

  /** 預けてある記録を消してログアウトする。この端末の記録は残し、預け先の印だけ外す */
  async deleteCloud() {
    if (!client || !user) return false;
    const { error } = await client.from(TABLE).delete().eq("user_id", user.id);
    if (error) { setError("削除", error); return false; }
    await client.auth.signOut();
    user = null;
    status.user = null;
    const st = Store.state;
    LOCAL_ONLY.forEach((k) => delete st[k]);
    Store.save(true);
    emit();
    return true;
  },

  /** 確認用：本物の代わりの Supabase クライアントを差し込む */
  async _useClient(fake, h) {
    handlers = h || handlers;
    await start(fake);
  },
};

window.Cloud = Cloud;
