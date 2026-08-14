"use strict";

/**
 * 城の部材ジェネレータ（テクスチャ・形状）
 * すべて手続き生成。外部アセットなし。
 * 質感の要：バンプマップ・環境反射・隅棟と鬼瓦・格子窓・魚形の鯱
 */
const CastleParts = (() => {
  const texCache = new Map();
  let maxAniso = 1;

  function setup(renderer) {
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }

  function canvasTex(key, w, h, draw) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = maxAniso;
    texCache.set(key, t);
    return t;
  }

  /** バンプ用（色空間変換なし） */
  function bumpTex(key, w, h, draw) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = maxAniso;
    texCache.set(key, t);
    return t;
  }

  // ---------- テクスチャ ----------
  /** 石をひとつ塗る（radial gradientで立体感） */
  function fillStone(g, cx, cy, bw, bh, forBump, flat) {
    const base = flat ? 128 + Math.floor(Math.random() * 18) : 100 + Math.floor(Math.random() * 60);
    if (forBump) {
      const grad = g.createRadialGradient(cx, cy, 4, cx, cy, Math.max(bw, bh) / 2);
      grad.addColorStop(0, "#e8e8e8");
      grad.addColorStop(flat ? 0.9 : 0.75, "#9a9a9a");
      grad.addColorStop(1, "#222");
      g.fillStyle = grad;
    } else {
      const grad = g.createRadialGradient(cx - bw * 0.18, cy - bh * 0.2, 4, cx, cy, Math.max(bw, bh) * 0.72);
      const warm = Math.random() * 14 - 7;
      grad.addColorStop(0, `rgb(${base + 26 + warm},${base + 18},${base + 4})`);
      grad.addColorStop(0.72, `rgb(${base + warm},${base - 8},${base - 20})`);
      grad.addColorStop(1, `rgb(${base - 42},${base - 48},${base - 54})`);
      g.fillStyle = grad;
    }
  }

  /**
   * 石垣テクスチャ。積み方3様式を描き分ける。
   * - nozura   野面積み：自然石そのまま。丸みと不揃いな目地
   * - uchikomi 打込接：粗く整形した石。直線的だが不揃い、間詰石入り
   * - kirikomi 切込接：精密に切った石。整然とした布積み、細い目地
   * 石垣は外周が高さの10倍以上あるため縦長に描いて貼り付け時に補正する。
   */
  function drawStones(g, w, h, forBump, style) {
    g.fillStyle = forBump ? "#2a2a2a" : "#4a453e";
    g.fillRect(0, 0, w, h);

    if (style === "kirikomi") {
      // 布積み（等間隔・半分ずらし・細い目地）
      const rows = 4;
      const rowH = h / rows;
      const cols = 7;
      const bw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * bw * 0.5;
        for (let c = -1; c < cols + 1; c++) {
          const x = c * bw + off;
          fillStone(g, x + bw / 2, r * rowH + rowH / 2, bw, rowH, forBump, true);
          g.fillRect(x + 1.5, r * rowH + 1.5, bw - 3, rowH - 3);
        }
      }
    } else {
      const rough = style !== "uchikomi";
      let y = 0;
      while (y < h) {
        const rowH = rough ? h * (0.30 + Math.random() * 0.16) : h * (0.24 + Math.random() * 0.09);
        let x = -14;
        while (x < w) {
          const bw = rough ? w * (0.062 + Math.random() * 0.05) : w * (0.075 + Math.random() * 0.045);
          fillStone(g, x + bw / 2, y + rowH / 2, bw, rowH, forBump, false);
          g.beginPath();
          const jig = rough ? 5 : 2;
          const r = rough ? bw * 0.22 + Math.random() * bw * 0.1 : bw * 0.07;
          const x0 = x + 3, y0 = y + 6, x1 = x + bw - 4, y1 = y + rowH - 8;
          g.moveTo(x0 + r, y0 + (Math.random() * jig - jig / 2));
          g.lineTo(x1 - r, y0 + (Math.random() * jig - jig / 2));
          g.quadraticCurveTo(x1, y0, x1 + (Math.random() * jig - jig / 2), y0 + r);
          g.lineTo(x1 + (Math.random() * jig - jig / 2), y1 - r);
          g.quadraticCurveTo(x1, y1, x1 - r, y1 + (Math.random() * jig - jig / 2));
          g.lineTo(x0 + r, y1 + (Math.random() * jig - jig / 2));
          g.quadraticCurveTo(x0, y1, x0 - (Math.random() * jig - jig / 2), y1 - r);
          g.lineTo(x0 - (Math.random() * jig - jig / 2), y0 + r);
          g.quadraticCurveTo(x0, y0, x0 + r, y0);
          g.closePath();
          g.fill();
          // 打込接は隙間に間詰石
          if (!rough && !forBump && Math.random() < 0.5) {
            g.fillStyle = `rgb(${90 + Math.random() * 40},${84 + Math.random() * 30},${70 + Math.random() * 25})`;
            g.fillRect(x1 + 1, y0 + Math.random() * (rowH - 20), 5 + Math.random() * 6, 8 + Math.random() * 10);
          }
          x += bw + (rough ? 3 : 2);
        }
        y += rowH + (rough ? 3 : 2);
      }
    }

    if (!forBump && style !== "kirikomi") {
      // 苔と汚し（下部ほど濃く）
      for (let i = 0; i < 500; i++) {
        const py = h * (0.4 + Math.random() * 0.6);
        g.fillStyle = `rgba(86,98,58,${0.05 + Math.random() * 0.10})`;
        g.beginPath();
        g.ellipse(Math.random() * w, py, 3 + Math.random() * 7, 2 + Math.random() * 4, 0, 0, Math.PI * 2);
        g.fill();
      }
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = `rgba(18,16,12,${Math.random() * 0.14})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }
    if (!forBump && style === "kirikomi") {
      for (let i = 0; i < 700; i++) {
        g.fillStyle = `rgba(20,18,14,${Math.random() * 0.08})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }
  }

  function stoneTexture(style) {
    const t = canvasTex("stone-" + style, 1024, 1024, (g, w, h) => drawStones(g, w, h, false, style));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.5, 1);
    return t;
  }
  function stoneBump(style) {
    const t = bumpTex("stoneB-" + style, 512, 512, (g, w, h) => drawStones(g, w, h, true, style));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.5, 1);
    return t;
  }

  /** 白漆喰。微かな塗りむらと下端の雨だれ */
  function plasterTexture() {
    return canvasTex("plaster", 512, 512, (g, w, h) => {
      g.fillStyle = "#f2eee3";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) {
        const v = 224 + Math.floor(Math.random() * 26);
        g.fillStyle = `rgba(${v},${v - 3},${v - 11},0.45)`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      for (let x = 0; x < w; x += 6) {
        g.fillStyle = `rgba(190,182,162,${Math.random() * 0.08})`;
        g.fillRect(x, 0, 2, h);
      }
      for (let i = 0; i < 40; i++) {
        const x = Math.random() * w;
        g.fillStyle = "rgba(150,140,118,0.10)";
        g.fillRect(x, h - 40 - Math.random() * 30, 2, 70);
      }
    });
  }

  /** 黒漆の下見板。板の重なりと艶むら */
  function blackWoodTexture() {
    return canvasTex("blackwood", 512, 512, (g, w, h) => {
      g.fillStyle = "#191612";
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 26) {
        g.fillStyle = "rgba(0,0,0,0.5)";
        g.fillRect(0, y, w, 4);
        g.fillStyle = "rgba(120,104,76,0.10)";
        g.fillRect(0, y + 4, w, 2);
        for (let x = 0; x < w; x += 3) {
          g.fillStyle = `rgba(${60 + Math.random() * 40},${52 + Math.random() * 30},${36 + Math.random() * 20},${Math.random() * 0.08})`;
          g.fillRect(x, y + 6, 2, 18);
        }
      }
      for (let x = 0; x < w; x += 90 + Math.random() * 40) {
        g.fillStyle = "rgba(0,0,0,0.35)";
        g.fillRect(x, 0, 3, h);
      }
    });
  }

  /** 本瓦葺き：丸瓦の列＋軒丸瓦 */
  function drawTiles(g, w, h, base, forBump) {
    g.fillStyle = forBump ? "#555" : base;
    g.fillRect(0, 0, w, h);
    const rowH = 26;
    for (let y = 0; y < h; y += rowH) {
      if (!forBump) {
        const grad = g.createLinearGradient(0, y, 0, y + rowH);
        grad.addColorStop(0, "rgba(255,255,255,0.13)");
        grad.addColorStop(0.55, "rgba(0,0,0,0)");
        grad.addColorStop(1, "rgba(0,0,0,0.42)");
        g.fillStyle = grad;
        g.fillRect(0, y, w, rowH);
      } else {
        const grad = g.createLinearGradient(0, y, 0, y + rowH);
        grad.addColorStop(0, "#888");
        grad.addColorStop(1, "#333");
        g.fillStyle = grad;
        g.fillRect(0, y, w, rowH);
      }
      // 丸瓦（縦の畝）
      for (let x = 0; x < w; x += 32) {
        if (forBump) {
          const gr = g.createLinearGradient(x, 0, x + 10, 0);
          gr.addColorStop(0, "#333");
          gr.addColorStop(0.5, "#ddd");
          gr.addColorStop(1, "#333");
          g.fillStyle = gr;
        } else {
          const gr = g.createLinearGradient(x, 0, x + 10, 0);
          gr.addColorStop(0, "rgba(0,0,0,0.35)");
          gr.addColorStop(0.5, "rgba(255,255,255,0.14)");
          gr.addColorStop(1, "rgba(0,0,0,0.35)");
          g.fillStyle = gr;
        }
        g.fillRect(x, y, 10, rowH);
      }
      // 瓦の継ぎ目
      g.fillStyle = forBump ? "#222" : "rgba(8,10,12,0.55)";
      g.fillRect(0, y + rowH - 2, w, 2);
      // 軒丸瓦（各行下端の円）
      for (let x = 5; x < w; x += 32) {
        g.beginPath();
        g.arc(x, y + rowH - 2, 4.6, 0, Math.PI * 2);
        g.fillStyle = forBump ? "#ccc" : "rgba(210,214,220,0.30)";
        g.fill();
        if (!forBump) {
          g.beginPath();
          g.arc(x, y + rowH - 2, 2.4, 0, Math.PI * 2);
          g.fillStyle = "rgba(30,33,38,0.7)";
          g.fill();
        }
      }
    }
    if (!forBump) {
      for (let i = 0; i < 1200; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }
  }

  function roofTexture(base) {
    return canvasTex("roof-" + base, 512, 512, (g, w, h) => drawTiles(g, w, h, base, false));
  }
  function roofBump() {
    return bumpTex("roofB", 512, 512, (g, w, h) => drawTiles(g, w, h, "#555", true));
  }

  /** 格子窓 */
  function latticeTexture() {
    return canvasTex("lattice", 64, 64, (g, w, h) => {
      g.fillStyle = "#15120e";
      g.fillRect(0, 0, w, h);
      for (let x = 6; x < w; x += 13) {
        g.fillStyle = "#8d7b57";
        g.fillRect(x, 3, 5, h - 6);
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.fillRect(x, 3, 2, h - 6);
      }
      g.strokeStyle = "#6e5f43";
      g.lineWidth = 4;
      g.strokeRect(1, 1, w - 2, h - 2);
    });
  }

  /** 鯱の鱗（バンプ） */
  function scaleBump() {
    return bumpTex("scaleB", 128, 128, (g, w, h) => {
      g.fillStyle = "#777";
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h + 10; y += 10) {
        const off = (y / 10) % 2 === 0 ? 0 : 8;
        for (let x = -8; x < w + 8; x += 16) {
          const grad = g.createRadialGradient(x + off, y, 1, x + off, y, 9);
          grad.addColorStop(0, "#e5e5e5");
          grad.addColorStop(0.8, "#888");
          grad.addColorStop(1, "#404040");
          g.fillStyle = grad;
          g.beginPath();
          g.arc(x + off, y, 9, 0, Math.PI);
          g.fill();
        }
      }
    });
  }

  function grassTexture() {
    return canvasTex("grass", 256, 256, (g, w, h) => {
      g.fillStyle = "#5d6c44";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3400; i++) {
        const v = Math.random();
        g.fillStyle = v > 0.5 ? "rgba(70,84,48,0.5)" : "rgba(112,126,78,0.4)";
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2 + Math.random() * 3);
      }
    });
  }

  function skyTexture() {
    return canvasTex("sky", 16, 256, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#a9c3d9");
      grad.addColorStop(0.55, "#d7d3c2");
      grad.addColorStop(1, "#ecd9ba");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
  }

  /** 環境マップ用の空（金属の映り込みに使う） */
  function envTexture() {
    if (texCache.has("env")) return texCache.get("env");
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "#dceafc");
    grad.addColorStop(0.48, "#f4e8cd");
    grad.addColorStop(0.55, "#c9bda2");
    grad.addColorStop(1, "#55503f");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    const sun = g.createRadialGradient(176, 30, 2, 176, 30, 34);
    sun.addColorStop(0, "rgba(255,252,238,1)");
    sun.addColorStop(0.25, "rgba(255,240,200,0.75)");
    sun.addColorStop(1, "rgba(255,240,200,0)");
    g.fillStyle = sun;
    g.fillRect(0, 0, 256, 128);
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    texCache.set("env", t);
    return t;
  }

  function petalSprite() {
    return canvasTex("petal", 32, 32, (g) => {
      g.fillStyle = "rgba(236,180,198,0.95)";
      g.beginPath();
      g.ellipse(16, 16, 9, 6, 0.6, 0, Math.PI * 2);
      g.fill();
    });
  }

  // ---------- 素材一式 ----------
  function materialsFor(def) {
    const white = def.wall === "white";
    const wallMap = white ? plasterTexture() : blackWoodTexture();
    const masonry = def.masonry || "nozura";
    // 外周石垣（長い壁）用：石が伸びないよう横に細かく繰り返す
    const wallStoneMap = stoneTexture(masonry).clone();
    wallStoneMap.needsUpdate = true;
    wallStoneMap.repeat.set(1.6, 0.55);
    const wallStoneBump = stoneBump(masonry).clone();
    wallStoneBump.needsUpdate = true;
    wallStoneBump.repeat.set(1.6, 0.55);
    const M = {
      stone: new THREE.MeshStandardMaterial({
        map: stoneTexture(masonry), bumpMap: stoneBump(masonry), bumpScale: 0.05,
        roughness: 0.92, envMapIntensity: 0.25,
      }),
      stoneWall: new THREE.MeshStandardMaterial({
        map: wallStoneMap, bumpMap: wallStoneBump, bumpScale: 0.05,
        roughness: 0.92, envMapIntensity: 0.25,
      }),
      water: new THREE.MeshStandardMaterial({
        color: 0x33565f, roughness: 0.22, metalness: 0.1, envMapIntensity: 0.45,
      }),
      dryMoat: new THREE.MeshStandardMaterial({ color: 0x77664a, roughness: 1 }),
      wall: new THREE.MeshStandardMaterial({
        map: wallMap, roughness: white ? 0.85 : 0.55,
        envMapIntensity: white ? 0.25 : 0.5,
      }),
      wallWhite: new THREE.MeshStandardMaterial({
        map: plasterTexture(), roughness: 0.85, envMapIntensity: 0.25,
      }),
      wood: new THREE.MeshStandardMaterial({ color: 0x33291f, roughness: 0.85, envMapIntensity: 0.2 }),
      roof: new THREE.MeshStandardMaterial({
        map: roofTexture(def.roofColor), bumpMap: roofBump(), bumpScale: 0.035,
        roughness: 0.58, metalness: 0.12, envMapIntensity: 0.5,
      }),
      eave: white
        ? new THREE.MeshStandardMaterial({ color: 0xe4ddc9, roughness: 0.9, envMapIntensity: 0.2 })
        : new THREE.MeshStandardMaterial({ color: 0x1d1a16, roughness: 0.8, envMapIntensity: 0.3 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x24211d, roughness: 0.75, envMapIntensity: 0.35 }),
      window: new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.8 }),
      gold: new THREE.MeshStandardMaterial({
        color: 0xcf9a2f, roughness: 0.3, metalness: 0.92, envMapIntensity: 1.0,
      }),
      goldScale: new THREE.MeshStandardMaterial({
        color: 0xcf9a2f, roughness: 0.34, metalness: 0.92,
        bumpMap: scaleBump(), bumpScale: 0.012, envMapIntensity: 1.0,
      }),
      rail: new THREE.MeshStandardMaterial({ color: 0x7e3324, roughness: 0.6, envMapIntensity: 0.4 }),
      trunk: new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 }),
      sakura: new THREE.MeshStandardMaterial({ color: 0xd79cb2, roughness: 0.95, envMapIntensity: 0.15 }),
      plaza: new THREE.MeshStandardMaterial({ color: 0x99907c, roughness: 1 }),
    };
    return M;
  }

  // ---------- 形状 ----------
  function squareLathe(profile, mat) {
    const pts = profile.map((p) => new THREE.Vector2(p.r * Math.SQRT2, p.y));
    const geo = new THREE.LatheGeometry(pts, 4);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = Math.PI / 4;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function frustum(wBottom, wTop, h, mat) {
    return squareLathe([{ r: wBottom / 2, y: 0 }, { r: wTop / 2, y: h }], mat);
  }

  function curvedFrustum(wBottom, wTop, h, mat, curve, steps) {
    const n = steps || 7;
    const prof = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const r = wTop / 2 + (wBottom / 2 - wTop / 2) * Math.pow(1 - t, curve);
      prof.push({ r, y: t * h });
    }
    return squareLathe(prof, mat);
  }

  /** 隅棟（四隅の降り棟）と鬼瓦 */
  function addHips(group, wBottom, wTop, h, MAT) {
    const rb = wBottom / 2, rt = wTop / 2;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
      const B = new THREE.Vector3(sx * rb, 0.10, sz * rb);
      const T = new THREE.Vector3(sx * (rt + 0.12), h + 0.02, sz * (rt + 0.12));
      const len = B.distanceTo(T);
      const hip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, len), MAT.dark);
      hip.position.copy(B).lerp(T, 0.5);
      hip.lookAt(T);
      hip.castShadow = true;
      group.add(hip);
      const oni = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.16), MAT.dark);
      oni.position.copy(B).add(new THREE.Vector3(0, 0.05, 0));
      oni.lookAt(T);
      group.add(oni);
    });
  }

  /** 反りのある屋根＋軒裏＋隅棟 */
  function makeRoof(overW, topW, h, MAT) {
    const g = new THREE.Group();
    g.add(curvedFrustum(overW, topW, h, MAT.roof, 1.45, 8));
    const eave = frustum(overW * 0.99, overW * 0.985, 0.14, MAT.eave);
    eave.position.y = 0.0;
    g.add(eave);
    addHips(g, overW, topW, h, MAT);
    return g;
  }

  /** 大屋根（最上部）＋大棟＋鬼瓦 */
  function makeTopRoof(overW, h, MAT) {
    const g = new THREE.Group();
    g.add(curvedFrustum(overW, 0.9, h, MAT.roof, 1.5, 9));
    const eave = frustum(overW * 0.99, overW * 0.985, 0.14, MAT.eave);
    g.add(eave);
    addHips(g, overW, 0.9, h, MAT);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.26, 0.6), MAT.dark);
    ridge.position.y = h + 0.07;
    ridge.castShadow = true;
    g.add(ridge);
    [1, -1].forEach((s) => {
      const oni = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.5), MAT.dark);
      oni.position.set(s * 0.95, h + 0.1, 0);
      g.add(oni);
    });
    return g;
  }

  /** 千鳥破風 */
  function makeChidori(w, h, MAT) {
    const g = new THREE.Group();
    const tri = new THREE.Shape();
    tri.moveTo(-w / 2, 0); tri.lineTo(0, h); tri.lineTo(w / 2, 0); tri.closePath();
    const face = new THREE.Mesh(
      new THREE.ExtrudeGeometry(tri, { depth: 0.55, bevelEnabled: false }), MAT.wall
    );
    const back = new THREE.Mesh(
      new THREE.ExtrudeGeometry(tri, { depth: 0.42, bevelEnabled: false }), MAT.roof
    );
    back.scale.set(1.14, 1.12, 1);
    back.position.z = -0.06;
    // 破風板（三角の縁）
    const edge = new THREE.Mesh(
      new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: false }), MAT.eave
    );
    edge.scale.set(1.06, 1.05, 1);
    edge.position.z = 0.5;
    face.castShadow = true;
    g.add(back, face, edge);
    return g;
  }

  /** 唐破風 */
  function makeKara(w, h, MAT) {
    const g = new THREE.Group();
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.quadraticCurveTo(-w / 2 + w * 0.18, h * 0.05, -w * 0.16, h * 0.55);
    s.quadraticCurveTo(0, h * 1.05, w * 0.16, h * 0.55);
    s.quadraticCurveTo(w / 2 - w * 0.18, h * 0.05, w / 2, 0);
    s.closePath();
    const face = new THREE.Mesh(
      new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }), MAT.wall
    );
    const back = new THREE.Mesh(
      new THREE.ExtrudeGeometry(s, { depth: 0.38, bevelEnabled: false }), MAT.roof
    );
    back.scale.set(1.12, 1.16, 1);
    back.position.z = -0.05;
    const edge = new THREE.Mesh(
      new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), MAT.eave
    );
    edge.scale.set(1.05, 1.06, 1);
    edge.position.z = 0.46;
    face.castShadow = true;
    g.add(back, face, edge);
    return g;
  }

  function addHafu(group, kinds, tierW, roofOver, roofBaseY, MAT) {
    if (!kinds || kinds.length === 0) return;
    const n = kinds.length;
    kinds.forEach((kind, i) => {
      const w = tierW * (n > 1 ? 0.34 : 0.44);
      const h = w * 0.5;
      const offX = n > 1 ? (i - (n - 1) / 2) * tierW * 0.42 : 0;
      const z = roofOver / 2 * 0.58;
      [1, -1].forEach((side) => {
        const hafu = kind === "kara" ? makeKara(w, h, MAT) : makeChidori(w, h, MAT);
        hafu.position.set(offX, roofBaseY + 0.14, side * z - (side > 0 ? 0 : 0.55));
        if (side < 0) hafu.rotation.y = Math.PI;
        group.add(hafu);
      });
    });
  }

  /** 壁一重分：漆喰 or 黒下見板＋格子窓＋長押 */
  function makeWalls(w, h, MAT, style, pureWhite) {
    const g = new THREE.Group();
    const body = frustum(w, w * 0.965, h, MAT.wall);
    g.add(body);
    if (style === "white") {
      const skirtH = h * 0.28;
      const skirt = frustum(w * 1.015, w * 1.0, skirtH, pureWhite ? MAT.wallWhite : MAT.wood);
      g.add(skirt);
    } else {
      const bandH = h * 0.22;
      const band = frustum(w * 0.975, w * 0.955, bandH, MAT.wallWhite);
      band.position.y = h - bandH;
      g.add(band);
    }
    const n = Math.max(2, Math.round(w / 3.4));
    const winGeo = new THREE.BoxGeometry(0.72, h * 0.27, 0.1);
    for (let f = 0; f < 4; f++) {
      for (let i = 0; i < n; i++) {
        const win = new THREE.Mesh(winGeo, MAT.window);
        const off = (i - (n - 1) / 2) * (w / (n + 0.6));
        const d = w / 2 - 0.01;
        if (f === 0) win.position.set(off, h * 0.55, d);
        if (f === 1) win.position.set(off, h * 0.55, -d);
        if (f === 2) { win.position.set(d, h * 0.55, off); win.rotation.y = Math.PI / 2; }
        if (f === 3) { win.position.set(-d, h * 0.55, off); win.rotation.y = Math.PI / 2; }
        g.add(win);
      }
    }
    return g;
  }

  /** 廻縁と高欄 */
  function makeBalcony(w, MAT) {
    const g = new THREE.Group();
    const floor = frustum(w * 1.22, w * 1.22, 0.14, MAT.wood);
    g.add(floor);
    const railW = w * 1.22;
    const railGeo = new THREE.BoxGeometry(railW, 0.07, 0.07);
    [0, 1].forEach((axis) => {
      [1, -1].forEach((side) => {
        const rail = new THREE.Mesh(railGeo, MAT.rail);
        rail.position.y = 0.62;
        if (axis === 0) rail.position.z = side * railW / 2;
        else { rail.rotation.y = Math.PI / 2; rail.position.x = side * railW / 2; }
        g.add(rail);
      });
    });
    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.62, 5);
    const k = railW / 2;
    [[-k, -k], [k, -k], [k, k], [-k, k], [0, -k], [0, k], [-k, 0], [k, 0]].forEach(([x, z]) => {
      const p = new THREE.Mesh(postGeo, MAT.rail);
      p.position.set(x, 0.35, z);
      g.add(p);
    });
    return g;
  }

  // ---------- 鯱 ----------
  // 実写（名古屋城金鯱・Wikimedia Commons, Gnsin, CC BY-SA 3.0 を切り抜き加工）を
  // Y軸ビルボードの板で載せる。読み込み失敗時は3D造形にフォールバック。
  let shachiTex = null;
  let shachiFailed = false;
  const shachiInstances = [];

  function getShachiTexture() {
    if (!shachiTex && !shachiFailed) {
      shachiTex = new THREE.TextureLoader().load(
        "assets/shachi.png?v=4",
        (t) => { t.encoding = THREE.sRGBEncoding; t.anisotropy = maxAniso; },
        undefined,
        () => {
          shachiFailed = true;
          shachiInstances.forEach((inst) => {
            inst.plane.visible = false;
            inst.fish.visible = true;
          });
        }
      );
    }
    return shachiTex;
  }

  /** 鯱（写真ビルボード＋フォールバック3D）。photo: 頭が左向き */
  function makeShachi(flip, scale, MAT) {
    const g = new THREE.Group();
    const hgt = 1.5 * (scale || 1);
    const wid = hgt * (512 / 507);
    const geo = new THREE.PlaneGeometry(wid, hgt);
    geo.translate(0, hgt / 2 - 0.06, 0);
    const mat = new THREE.MeshBasicMaterial({
      map: getShachiTexture(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(geo, mat);
    // 写真は頭が左向き＝棟の右端用。左端は反転する
    if (flip) plane.scale.x = -1;
    plane.userData.billboardY = true;
    plane.visible = !shachiFailed;
    g.add(plane);
    const fish = makeShachiMesh(flip, scale, MAT);
    fish.visible = shachiFailed;
    g.add(fish);
    shachiInstances.push({ plane, fish });
    return g;
  }

  /**
   * 鯱（3D造形・フォールバック）：頭を下に大棟を噛み、体を弓なりに反らせて尾を天に開く。
   */
  function makeShachiMesh(flip, scale, MAT) {
    const g = new THREE.Group();
    const dir = flip ? -1 : 1;

    const spine = new THREE.CubicBezierCurve3(
      new THREE.Vector3(dir * -0.10, 0.10, 0),
      new THREE.Vector3(dir * -0.16, 0.52, 0),
      new THREE.Vector3(dir * 0.10, 0.86, 0),
      new THREE.Vector3(dir * 0.40, 1.06, 0)
    );

    // 胴体（横に扁平な断面の連なり）
    const N = 11;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const p = spine.getPoint(t);
      const r = 0.185 * (1 - 0.66 * t);
      const seg = new THREE.Mesh(new THREE.SphereGeometry(Math.max(r, 0.045), 12, 10), MAT.goldScale);
      seg.position.copy(p);
      seg.scale.set(1, 1.3, 0.6);
      seg.castShadow = true;
      g.add(seg);
    }

    // 頭（口を開けて棟を噛む）
    const headP = spine.getPoint(0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), MAT.gold);
    head.position.copy(headP).add(new THREE.Vector3(0, -0.02, 0));
    head.scale.set(1.25, 1.0, 0.72);
    head.castShadow = true;
    g.add(head);
    const jawGeo = new THREE.ConeGeometry(0.09, 0.3, 8);
    const upperJaw = new THREE.Mesh(jawGeo, MAT.gold);
    upperJaw.position.copy(headP).add(new THREE.Vector3(dir * -0.2, 0.02, 0));
    upperJaw.rotation.z = dir * Math.PI / 2 * 0.92;
    const lowerJaw = new THREE.Mesh(jawGeo, MAT.gold);
    lowerJaw.position.copy(headP).add(new THREE.Vector3(dir * -0.17, -0.12, 0));
    lowerJaw.rotation.z = dir * Math.PI / 2 * 1.25;
    g.add(upperJaw, lowerJaw);

    // 眼
    [1, -1].forEach((s) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x14100a, roughness: 0.25, metalness: 0.2 }));
      eye.position.copy(headP).add(new THREE.Vector3(dir * -0.10, 0.09, s * 0.135));
      g.add(eye);
    });

    // 尾びれ（二叉に開き、外側の天へ反る）
    const tailP = spine.getPoint(1);
    const lobe = (rot, len) => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.quadraticCurveTo(dir * len * 0.15, len * 0.42, dir * len * 0.32, len);
      s.quadraticCurveTo(dir * len * 0.42, len * 0.6, dir * len * 0.24, len * 0.18);
      s.quadraticCurveTo(dir * len * 0.14, 0.02, 0, 0);
      s.closePath();
      const m = new THREE.Mesh(
        new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: false }), MAT.gold
      );
      m.position.copy(tailP);
      m.rotation.z = dir * rot;
      m.castShadow = true;
      return m;
    };
    g.add(lobe(-0.1, 0.5));
    g.add(lobe(-0.75, 0.4));

    // 背びれ（棘の列）
    for (let i = 0; i < 5; i++) {
      const t = 0.22 + i * 0.15;
      const p = spine.getPoint(t);
      const tan = spine.getTangent(t);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.17, 6), MAT.gold);
      fin.position.set(p.x - dir * tan.y * 0.16, p.y + Math.abs(tan.x) * 0.16 + 0.12, p.z);
      fin.rotation.z = dir * -0.5 - i * 0.12;
      fin.scale.z = 0.5;
      g.add(fin);
    }

    // 胸びれ
    [1, -1].forEach((s) => {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 6), MAT.gold);
      fin.position.copy(headP).add(new THREE.Vector3(dir * 0.05, 0.06, s * 0.14));
      fin.rotation.set(s * 0.9, 0, dir * 2.2);
      g.add(fin);
    });

    g.scale.setScalar((scale || 1) * 1.25);
    return g;
  }

  return {
    setup, materialsFor, grassTexture, skyTexture, envTexture, petalSprite,
    squareLathe, frustum, curvedFrustum,
    makeRoof, makeTopRoof, makeChidori, makeKara, addHafu,
    makeWalls, makeBalcony, makeShachi,
  };
})();
