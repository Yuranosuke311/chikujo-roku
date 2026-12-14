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
  function buildMap() {
    const NS = "http://www.w3.org/2000/svg";
    const land = document.getElementById("jp-land");
    land.innerHTML = "";
    JAPAN_MAP.paths.forEach((d) => {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      land.appendChild(p);
    });
    const layer = document.getElementById("map-markers");
    layer.innerHTML = "";
    CASTLES.forEach((c) => {
      const [px, py] = JAPAN_MAP.project(c.lonlat[0], c.lonlat[1]);
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "map-marker locked");
      g.setAttribute("transform", `translate(${px.toFixed(1)},${py.toFixed(1)})`);
      g.dataset.id = c.id;

      const ping = document.createElementNS(NS, "circle");
      ping.setAttribute("class", "ping-ring");
      ping.setAttribute("r", "7");
      g.appendChild(ping);

      const sel = document.createElementNS(NS, "circle");
      sel.setAttribute("class", "sel-ring");
      sel.setAttribute("r", "11.5");
      g.appendChild(sel);

      const icon = document.createElementNS(NS, "path");
      icon.setAttribute("class", "marker-icon");
      icon.setAttribute("d", GLYPH);
      icon.setAttribute("transform", "scale(0.85)");
      g.appendChild(icon);

      const q = document.createElementNS(NS, "text");
      q.setAttribute("class", "marker-q");
      q.setAttribute("y", "4");
      q.textContent = "？";
      g.appendChild(q);

      const label = document.createElementNS(NS, "text");
      label.setAttribute("class", "marker-name");
      label.setAttribute("y", "17");
      label.textContent = c.name;
      g.appendChild(label);

      const hit = document.createElementNS(NS, "circle");
      hit.setAttribute("class", "marker-hit");
      hit.setAttribute("r", "9.5");
      g.appendChild(hit);

      g.addEventListener("click", () => {
        selectedId = c.id;
        render();
      });
      layer.appendChild(g);
    });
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

  return { init, render };
})();
