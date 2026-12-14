"use strict";

/**
 * 巡見（ガチャ）と天下絵図
 * 日本地図上に名城の在り処を示す。巡見を引くと該当地が波紋で光り、
 * 城が絵図に現れる（普請前はシルエット、完成で金色）。
 */
const Gacha = (() => {
  const DUPE_BONUS = 1500;
  const GLYPH =
    "M-8,6 H8 V3.4 H5.6 L4,-0.6 H2.2 L0.9,-3.6 H-0.9 L-2.2,-0.6 H-4 L-5.6,3.4 H-8 Z " +
    "M-1.7,-3.9 L0,-6.8 L1.7,-3.9 Z";
  let onSwitch = null;
  let lastResult = null;
  let selectedId = "kokura";
  let pullBusy = false;

  function init(handlers) {
    onSwitch = handlers.onSwitch;
    selectedId = Store.state.currentCastle;
    buildMap();
    document.getElementById("gacha-pull-btn").addEventListener("click", pull);
    document.getElementById("gacha-close").addEventListener("click", () => {
      document.getElementById("gacha-modal").classList.add("hidden");
      render();
    });
    document.getElementById("gacha-build").addEventListener("click", () => {
      document.getElementById("gacha-modal").classList.add("hidden");
      if (lastResult && !lastResult.dupe) switchTo(lastResult.castle.id);
    });
    document.getElementById("castle-detail").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-build]");
      if (btn) switchTo(btn.dataset.build);
    });
  }

  function switchTo(id) {
    Store.state.currentCastle = id;
    Store.save();
    selectedId = id;
    render();
    if (onSwitch) onSwitch(id);
  }

  // ---------- 絵図（実測地形＋しるし） ----------
  const NS = "http://www.w3.org/2000/svg";

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text) el.textContent = text;
    return el;
  }

  function drawLand(landId) {
    const land = document.getElementById(landId);
    land.innerHTML = "";
    JAPAN_MAP.paths.forEach((d) => land.appendChild(svgEl("path", { d })));
  }

  /** 城のしるし（波紋・選択の輪・城の形・名）。cls は g に付けるクラス */
  function makeMarker(c, cls) {
    const [px, py] = JAPAN_MAP.project(c.lonlat[0], c.lonlat[1]);
    const g = svgEl("g", { class: cls, transform: `translate(${px.toFixed(1)},${py.toFixed(1)})` });
    g.dataset.id = c.id;
    g.appendChild(svgEl("circle", { class: "ping-ring", r: "7" }));
    g.appendChild(svgEl("circle", { class: "sel-ring", r: "11.5" }));
    g.appendChild(svgEl("path", { class: "marker-icon", d: GLYPH, transform: "scale(0.85)" }));
    return g;
  }

  function buildMap() {
    drawLand("jp-land");
    const layer = document.getElementById("map-markers");
    layer.innerHTML = "";
    CASTLES.forEach((c) => {
      const g = makeMarker(c, "map-marker locked");
      g.appendChild(svgEl("text", { class: "marker-q", y: "4" }, "？"));
      g.appendChild(svgEl("text", { class: "marker-name", y: "17" }, c.name));
      g.appendChild(svgEl("circle", { class: "marker-hit", r: "9.5" }));
      g.addEventListener("click", () => {
        selectedId = c.id;
        render();
      });
      layer.appendChild(g);
    });
  }

  // ---------- 初陣の巡見（はじめの一城） ----------
  /**
   * 候補の城を順に灯し、だんだん遅くして引いた城（id）で止める。
   * 波紋のあとに札を見せ、「普請を始める」で onStart を呼ぶ
   */
  function showFirstDraw(id, onStart) {
    drawLand("first-land");
    const layer = document.getElementById("first-markers");
    layer.innerHTML = "";
    const pts = FIRST_CASTLES.map((cid) => JAPAN_MAP.project(...CASTLE_MAP[cid].lonlat));
    const marks = FIRST_CASTLES.map((cid, k) => {
      const g = makeMarker(CASTLE_MAP[cid], "first-marker");
      // 近くに別の候補があれば（犬山と彦根）、名はそれと反対の横に出して重ならないようにする
      const [x, y] = pts[k];
      const near = pts.find(([x2, y2], j) => j !== k && Math.hypot(x2 - x, y2 - y) < 30);
      const label = near
        ? { x: near[0] < x ? "11" : "-11", y: "3", style: `text-anchor:${near[0] < x ? "start" : "end"}` }
        : { y: "18" };
      g.appendChild(svgEl("text", { class: "marker-name", ...label }, CASTLE_MAP[cid].name));
      layer.appendChild(g);
      return g;
    });
    const result = document.getElementById("first-result");
    result.classList.add("hidden");
    result.classList.remove("card-in");
    document.getElementById("first-sub").textContent = "そなたが築く城を占う";
    document.getElementById("first-modal").classList.remove("hidden");

    const target = FIRST_CASTLES.indexOf(id);
    const steps = FIRST_CASTLES.length * 3 + target;   // 三巡して、引いた城で止まる
    let i = 0, delay = 70;
    const step = () => {
      marks.forEach((m, k) => m.classList.toggle("lit", k === i % marks.length));
      if (i >= steps) return settle();
      i += 1;
      delay *= 1.13;
      setTimeout(step, delay);
    };
    const settle = () => {
      marks[target].classList.remove("lit");
      marks[target].classList.add("chosen");
      const c = CASTLE_MAP[id];
      setTimeout(() => {
        document.getElementById("first-sub").textContent = "そなたが築く城は";
        document.getElementById("first-rarity").textContent = RARITY_LABEL[c.rarity];
        document.getElementById("first-rarity").style.color = RARITY_COLOR[c.rarity];
        document.getElementById("first-kuni").textContent = c.kuni;
        document.getElementById("first-name").textContent = c.name;
        document.getElementById("first-desc").textContent = c.desc;
        result.classList.remove("hidden");
        void result.offsetWidth;
        result.classList.add("card-in");
      }, 1100);
    };
    document.getElementById("first-start").onclick = () => {
      document.getElementById("first-modal").classList.add("hidden");
      selectedId = id;
      if (onStart) onStart(id);
    };
    setTimeout(step, 400);
  }

  // ---------- 抽選 ----------
  function pull() {
    const st = Store.state;
    if (st.tickets < 1 || pullBusy) return;
    pullBusy = true;
    st.tickets -= 1;

    const roll = Math.random();
    let rarity = "R";
    let acc = 0;
    for (const [r, rate] of Object.entries(GACHA_RATES)) {
      acc += rate;
      if (roll < acc) { rarity = r; break; }
    }
    const pool = CASTLES.filter((c) => c.rarity === rarity);
    const castle = pool[Math.floor(Math.random() * pool.length)];

    const dupe = st.blueprints.includes(castle.id);
    if (dupe) {
      st.koku += DUPE_BONUS;
      st.castleProgress[st.currentCastle] =
        (st.castleProgress[st.currentCastle] || 0) + DUPE_BONUS;
    } else {
      st.blueprints.push(castle.id);
      if (st.castleProgress[castle.id] === undefined) st.castleProgress[castle.id] = 0;
    }
    Store.save();
    lastResult = { castle, dupe };

    // 該当地が波紋で光ってから、城が姿を現す
    document.getElementById("ticket-count").textContent = st.tickets;
    const marker = document.querySelector(`.map-marker[data-id="${castle.id}"]`);
    if (marker) {
      marker.classList.remove("pinging");
      void marker.getBoundingClientRect();
      marker.classList.add("pinging");
      marker.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setTimeout(() => {
      selectedId = castle.id;
      showReveal(castle, dupe);
      render();
      pullBusy = false;
    }, 1500);
  }

  function showReveal(castle, dupe) {
    const modal = document.getElementById("gacha-modal");
    const card = document.getElementById("gacha-card");
    // 幻の札は墨地に金。色は CSS（.maboroshi）に任せる
    const maboroshi = castle.rarity === "幻";
    card.classList.toggle("maboroshi", maboroshi);
    card.style.borderColor = maboroshi ? "" : RARITY_COLOR[castle.rarity];
    document.getElementById("gacha-rarity").textContent = RARITY_LABEL[castle.rarity];
    document.getElementById("gacha-rarity").style.color = maboroshi ? "" : RARITY_COLOR[castle.rarity];
    document.getElementById("gacha-kuni").textContent = castle.kuni;
    document.getElementById("gacha-name").textContent = castle.name;
    document.getElementById("gacha-desc").textContent = castle.desc;
    document.getElementById("gacha-note").textContent = dupe
      ? `既に縄張図を持っている。代わりに資材 ${DUPE_BONUS.toLocaleString()}石を得た`
      : "新たな縄張図を手に入れた！絵図にその名が刻まれる";
    document.getElementById("gacha-build").classList.toggle("hidden", dupe);
    modal.classList.remove("hidden");
    card.classList.remove("card-in");
    void card.offsetWidth;
    card.classList.add("card-in");
  }

  // ---------- 状態 ----------
  function castleStatus(c) {
    const st = Store.state;
    if (!st.blueprints.includes(c.id)) return "locked";
    if (Store.isComplete(c.id)) return "done";
    if (st.currentCastle === c.id) return "building";
    if (Store.progressOf(c.id) > 0) return "paused";
    return "owned";
  }

  const STATUS_TEXT = {
    done: "天守完成",
    building: "普請中",
    paused: "普請を中断中",
    owned: "縄張図あり・未普請",
    locked: "未発見",
  };

  // ---------- 描画 ----------
  function renderDetail() {
    const c = CASTLE_MAP[selectedId];
    const box = document.getElementById("castle-detail");
    const status = castleStatus(c);
    const color = RARITY_COLOR[c.rarity];
    const maboroshi = c.rarity === "幻";
    // 幻は格の文字だけ金にする（墨の文字は地の文と見分けにくいため）
    const labelColor = maboroshi ? "var(--kin)" : color;
    if (status === "locked") {
      box.innerHTML = `<div class="detail-card locked">
        <div class="detail-head">
          <span class="detail-rarity" style="color:${labelColor}">${c.rarity} ${RARITY_LABEL[c.rarity]}</span>
          <span class="detail-kuni">${c.kuni}</span>
        </div>
        <p class="detail-name">？？？</p>
        <p class="detail-desc">${maboroshi
          ? "焼けて失われた天守の噂を聞く。巡見で縄張図を探し出せ。"
          : "この地に名城があると噂に聞く。巡見で縄張図を探し出せ。"}</p>
      </div>`;
      return;
    }
    const pct = Math.min(100, Math.round((Store.progressOf(c.id) / c.cost) * 100));
    const canBuild = status === "owned" || status === "paused";
    box.innerHTML = `<div class="detail-card" style="border-color:${status === "building" ? color : "var(--line)"}">
      <div class="detail-head">
        <span class="detail-rarity" style="color:${labelColor}">${c.rarity} ${RARITY_LABEL[c.rarity]}</span>
        <span class="detail-kuni">${c.kuni}</span>
      </div>
      <p class="detail-name">${c.name}</p>
      <p class="detail-desc">${c.desc}</p>
      <div class="detail-status-row">
        <span>${STATUS_TEXT[status]}${status !== "done" ? ` ${pct}%` : ""}</span>
        <span>総費用 ${c.cost.toLocaleString()}石</span>
      </div>
      <div class="castle-card-bar"><div style="width:${pct}%;background:${color}"></div></div>
      ${canBuild ? `<button class="btn btn-small" data-build="${c.id}">この城を普請する</button>` : ""}
      ${status === "done" ? `<button class="btn btn-small" data-build="${c.id}">完成した城を眺める</button>` : ""}
    </div>`;
  }

  function render() {
    const st = Store.state;
    document.getElementById("ticket-count").textContent = st.tickets;
    const pullBtn = document.getElementById("gacha-pull-btn");
    pullBtn.disabled = st.tickets < 1 || pullBusy;
    pullBtn.classList.toggle("btn-disabled", st.tickets < 1);

    CASTLES.forEach((c) => {
      const m = document.querySelector(`.map-marker[data-id="${c.id}"]`);
      if (!m) return;
      const status = castleStatus(c);
      m.setAttribute("class",
        `map-marker ${status}${selectedId === c.id ? " selected" : ""}` +
        (m.classList.contains("pinging") ? " pinging" : ""));
    });

    const doneCount = CASTLES.filter((c) => Store.isComplete(c.id)).length;
    document.getElementById("tenka-progress").textContent =
      doneCount >= CASTLES.length ? "天下統一、成る" : `天下統一まで ${CASTLES.length - doneCount}城`;

    renderDetail();
  }

  return { init, render, showFirstDraw };
})();
