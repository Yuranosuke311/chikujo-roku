"use strict";

/**
 * 城の部材ジェネレータ（素材・形状）
 * 形はすべて手続き生成。素材は実写由来の PBR テクスチャ（Poly Haven, CC0）を
 * 実寸基準の UV で貼る：色・法線・AO/粗さ（ORM 1枚に詰めたもの）の3枚1組。
 */
const CastleParts = (() => {
  const texCache = new Map();
  let maxAniso = 1;
  let manager = null;

  const TEX_NAMES = ["roof", "planks", "plaster", "stone_kiri", "stone_nozura", "gravel", "grass"];

  /**
   * レンダラーと読み込み管理を受け取り、全テクスチャを先読みする。
   * 城を切り替えたときに未読の石材があると、読み終わるまで黒く映るため。
   * 全部の読み込み完了は manager.onLoad で分かる。
   */
  function setup(renderer, loadingManager) {
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    manager = loadingManager;
    for (const n of TEX_NAMES) {
      imageTex(`${n}_c.jpg`, true);
      imageTex(`${n}_n.jpg`, false);
      imageTex(`${n}_orm.jpg`, false);
    }
  }

  function canvasTex(key, w, h, draw) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    texCache.set(key, t);
    return t;
  }

  /** 画像テクスチャ（繰り返し・異方性つき）。srgb は色の画像だけ true */
  function imageTex(file, srgb) {
    if (texCache.has(file)) return texCache.get(file);
    const t = new THREE.TextureLoader(manager || undefined).load(`assets/tex/${file}?v=6`);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    texCache.set(file, t);
    return t;
  }

  /**
   * PBR 素材ひとつ。name は assets/tex/{name}_c|_n|_orm.jpg。
   * uvSize はテクスチャ1枚が覆う実寸 [横, 縦]（形状側が world UV をこれで割る）。
   */
  function pbr(name, uvSize, opts) {
    const orm = imageTex(`${name}_orm.jpg`, false);
    const m = new THREE.MeshStandardMaterial(Object.assign({
      map: imageTex(`${name}_c.jpg`, true),
      normalMap: imageTex(`${name}_n.jpg`, false),
      aoMap: orm,
      roughnessMap: orm,
      roughness: 1,
      metalness: 0,
    }, opts || {}));
    m.userData.uvSize = uvSize;
    return m;
  }

  // ---------- 小物のテクスチャ（描画） ----------
  /** 格子窓 */
  function latticeTexture() {
    return canvasTex("lattice", 64, 64, (g, w, h) => {
      g.fillStyle = "#15120e";
      g.fillRect(0, 0, w, h);
      for (let x = 6; x < w; x += 13) {
        g.fillStyle = "#6f5f43";
        g.fillRect(x, 3, 5, h - 6);
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.fillRect(x, 3, 2, h - 6);
      }
      g.strokeStyle = "#4e4230";
      g.lineWidth = 4;
      g.strokeRect(1, 1, w - 2, h - 2);
    });
  }

  /** 鯱の鱗（バンプ・3D造形のフォールバック用） */
  function scaleBump() {
    if (texCache.has("scaleB")) return texCache.get("scaleB");
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#777";
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 138; y += 10) {
      const off = (y / 10) % 2 === 0 ? 0 : 8;
      for (let x = -8; x < 136; x += 16) {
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
    const t = new THREE.CanvasTexture(c);
    texCache.set("scaleB", t);
    return t;
  }

  /** 砂埃・花びらの粒 */
  function softSprite(key, color) {
    return canvasTex(key, 64, 64, (g) => {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, color(0.9));
      grad.addColorStop(0.5, color(0.45));
      grad.addColorStop(1, color(0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    });
  }

  function petalSprite() {
    return canvasTex("petal", 32, 32, (g) => {
      g.fillStyle = "rgba(236,180,198,0.95)";
      g.beginPath();
      g.ellipse(16, 16, 9, 6, 0.6, 0, Math.PI * 2);
      g.fill();
    });
  }

  /** 桜の花房（透明な地に小さな五弁花を密に描く。板に貼って枝先に重ねる） */
  function blossomTexture() {
    const t = canvasTex("blossom", 256, 256, (g, w, h) => {
      const rnd = mulberry(7);
      const petals = (x, y, r, col) => {
        g.fillStyle = col;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + x;
          g.beginPath();
          g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.36, a, 0, Math.PI * 2);
          g.fill();
        }
      };
      for (let i = 0; i < 420; i++) {
        // 中心ほど密、外ほど疎にして房の輪郭を不揃いにする
        const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.7) * w * 0.47;
        const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * 0.85;
        if (rnd() < d / (w * 0.6)) continue;
        const shade = rnd();
        const col = shade < 0.15 ? "#c98aa0" : shade < 0.5 ? "#eebfcd" : shade < 0.85 ? "#f6dbe3" : "#fbf0f2";
        petals(x, y, 5 + rnd() * 5, col);
        if (rnd() < 0.3) { g.fillStyle = "#b5546f"; g.fillRect(x - 1, y - 1, 2, 2); }
      }
    });
    return t;
  }

  /** 再現性のある乱数（同じ桜が毎回同じ形になるように） */
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function dustSprite() {
    return softSprite("dust", (a) => `rgba(205,192,168,${a * 0.6})`);
  }

  // ---------- 素材一式 ----------
  /**
   * 石垣の積み方ごとの素材と、テクスチャ1枚の実寸。
   * 野面積みは自然石の小ぶりな石、打込接・切込接は加工石。切込接は目地が細かく見えるよう大きめに貼る。
   */
  const STONE = {
    nozura: { tex: "stone_nozura", uv: [3.2, 3.2] },
    uchikomi: { tex: "stone_kiri", uv: [2.6, 2.6] },
    kirikomi: { tex: "stone_kiri", uv: [3.4, 3.4] },
  };

  /** 縁がぼけて透ける草地（半径 r の円盤用。UV は円盤全体で 0〜1） */
  function groundMaterial(r) {
    const TILE = 14; // テクスチャ1枚が覆う実寸（小さいと繰り返しが目立つ）
    const m = pbr("grass", [TILE, TILE], { color: 0x86c070, transparent: true });
    for (const key of ["map", "normalMap", "aoMap"]) {
      // 地面だけ繰り返し回数が違うので、共有テクスチャを複製して設定する
      m[key] = m[key].clone();
      m[key].repeat.set((r * 2) / TILE, (r * 2) / TILE);
    }
    m.roughnessMap = m.aoMap;
    m.alphaMap = canvasTex("groundFade", 256, 256, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grad.addColorStop(0, "#fff");
      grad.addColorStop(0.5, "#fff");
      grad.addColorStop(0.97, "#000");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
    m.alphaMap.colorSpace = THREE.NoColorSpace;
    m.depthWrite = false;
    return m;
  }

  function materialsFor(def) {
    const white = def.wall === "white";
    const masonry = STONE[def.masonry] ? def.masonry : "nozura";
    // 漆喰は空の青を拾って灰青に見えやすいので、ほんの少し暖色に寄せる
    const plaster = () => pbr("plaster", [2.4, 2.4], { color: 0xfff6ea, normalScale: new THREE.Vector2(0.6, 0.6) });
    const planks = (color) => pbr("planks", [1.8, 1.8], { color });
    // 黒漆の下見板：真っ黒にすると木目も陰影も消えるので、暗い焦茶にとどめる
    const blackBoard = () => { const m = planks(0x7a7068); m.roughness = 0.75; return m; };
    // 黒漆塗りの銅板張り（江戸城）：板目を浅くし、塗った金属らしい鈍いつやを足す
    const copperBoard = () => {
      const m = planks(0x5e5650);
      m.normalScale = new THREE.Vector2(0.35, 0.35);
      m.roughness = 0.55;
      m.metalness = 0.35;
      return m;
    };
    const darkWall = def.copperWall ? copperBoard : blackBoard;
    const M = {
      stone: pbr(STONE[masonry].tex, STONE[masonry].uv),
      // 堀の水：深い緑で、空と木立を鈍く映す
      water: new THREE.MeshStandardMaterial({ color: 0x1c2a24, roughness: 0.06, metalness: 0.0 }),
      dryMoat: pbr("gravel", [3, 3], { color: 0x9a8566 }),
      wall: white ? plaster() : darkWall(),
      wallWhite: plaster(),
      wood: planks(0x6a5038),
      roof: pbr("roof", [ROOF_TILE, ROOF_TILE], { color: new THREE.Color(def.roofColor).multiplyScalar(1.6) }),
      eave: white ? plaster() : darkWall(),
      dark: new THREE.MeshStandardMaterial({ color: 0x2c2d30, roughness: 0.7 }),
      window: new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.85 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.25, metalness: 1.0 }),
      goldScale: new THREE.MeshStandardMaterial({
        color: 0xd9a441, roughness: 0.3, metalness: 1.0, bumpMap: scaleBump(), bumpScale: 0.6,
      }),
      rail: new THREE.MeshStandardMaterial({ color: 0x7e3324, roughness: 0.6 }),
      trunk: planks(0x4a3d34),
      sakura: new THREE.MeshStandardMaterial({
        map: blossomTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9,
      }),
      plaza: pbr("gravel", [3, 3], { color: 0xa39783 }),
    };
    // 花房の板は AO の深度に入ると四角い陰が出るので、AO の計算から外す
    M.sakura.userData.noAO = true;
    return M;
  }

  // ---------- 形状ヘルパ ----------
  /** 頂点を積んで BufferGeometry にする小さな組み立て器 */
  function geoBuilder() {
    const pos = [], uv = [], idx = [];
    return {
      v(x, y, z, u, w) {
        pos.push(x, y, z);
        uv.push(u, w);
        return pos.length / 3 - 1;
      },
      /** rows[r][c]：r は上（奥）へ、c は外から見て右へ進む頂点番号の格子。外向きに面を張る */
      grid(rows) {
        for (let r = 0; r + 1 < rows.length; r++) {
          for (let c = 0; c + 1 < rows[r].length; c++) {
            const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c + 1], e = rows[r + 1][c];
            idx.push(a, b, d, a, d, e);
          }
        }
      },
      build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      },
    };
  }

  /** 面 k（0:+z 1:+x 2:-z 3:-x）の局所座標（along=外から見て右、out=外向き）を世界の x,z へ */
  function sideXZ(k, along, out) {
    if (k === 0) return [along, out];
    if (k === 1) return [out, -along];
    if (k === 2) return [-along, -out];
    return [-out, along];
  }

  const SIDE_ROT = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

  function shadowed(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** ShapeGeometry の UV（形状の座標そのもの）を縮めて、テクスチャを実寸に合わせる */
  function shapeGeo(pts, uvScale) {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    s.closePath();
    const g = new THREE.ShapeGeometry(s);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale);
    return g;
  }

  function extrudeGeo(pts, depth) {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  }

  /** 上下で幅の違う角柱（壁・床・塀）。実寸 UV なので素材の模様が伸びない */
  function frustum(wBottom, wTop, h, mat) {
    return worldBlock(wTop, wTop, h, (wBottom - wTop) / 2, 1, mat);
  }

  // ---------- 石垣 ----------
  /** 石垣の反り（data の curve）を扇の勾配の指数へ。1.0 でもはっきり裾が開く */
  function fanCurve(curve) {
    return 1.5 + ((curve || 1) - 1) * 2;
  }

  /**
   * 角柱の塊。天端が wx×wz、下へ行くほど最大 batter だけ裾が広がる。
   * 指数 curve>1 で上ほど立ち、下ほど寝る（石垣の扇の勾配）。原点は底面の中心。
   * UV は実寸基準（material.userData.uvSize）なので、どの大きさでも模様の寸法が揃う。
   * cap=true で天端も張る（砂利敷きの広場や塀の上面）。
   */
  function worldBlock(wx, wz, h, batter, curve, mat, cap) {
    const [tw, th] = mat.userData.uvSize || [2, 2];
    const N = batter > 0 && curve !== 1 ? 12 : 1;
    const B = geoBuilder();
    for (let k = 0; k < 4; k++) {
      const along0 = (k % 2 === 0 ? wx : wz) / 2;
      const out0 = (k % 2 === 0 ? wz : wx) / 2;
      const rows = [];
      let len = 0, prevB = batter;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const b = batter * Math.pow(1 - t, curve);
        if (i > 0) len += Math.hypot(prevB - b, h / N);
        prevB = b;
        const a = along0 + b;
        const row = [];
        [-a, a].forEach((al) => {
          const [x, z] = sideXZ(k, al, out0 + b);
          row.push(B.v(x, t * h, z, (al + k * 3.1) / tw, len / th));
        });
        rows.push(row);
      }
      B.grid(rows);
    }
    if (cap) {
      const row = (z) => [-wx / 2, wx / 2].map((x) => B.v(x, h, z, x / tw, -z / th));
      B.grid([row(wz / 2), row(-wz / 2)]);
    }
    return shadowed(new THREE.Mesh(B.build(), mat));
  }

  /** 石垣（扇の勾配つき） */
  function stoneBlock(wx, wz, h, batter, curve, mat) {
    return worldBlock(wx, wz, h, batter, curve, mat, true);
  }

  // ---------- 屋根 ----------
  /**
   * 反り屋根の形。軒の半幅 R から大棟（x 方向の半長 G・z 方向の半幅 rz）まで、
   * 上ほど急になる曲面で葺く。軒先は隅ほど持ち上がり（隅反り）外へ張り出す。
   * gable=true なら入母屋：±x 面は v0 で止まり、その上は妻（破風）になる。
   * v は軒(0)→棟(1) の媒介変数。±z 面と ±x 面が隅で同じ点を共有するように組む。
   */
  function roofForm(R, G, rz, h, gable) {
    const v0 = gable ? (R - G) / (R - rz) : 1;
    const A = 0.45;            // 0 で直線、大きいほど軒先が寝て棟側が立つ
    const lift = R * 0.055;    // 隅の反り上がり
    const ext = 0.05;          // 隅の張り出し（比率）
    return {
      R, G, rz, h, v0,
      y: (v) => h * ((1 - A) * v + A * v * v),
      outZ: (v) => R + (rz - R) * v,
      outX: (v) => (v < v0 ? R + (G - R) * (v / v0) : G),
      warp(s, v) {
        const e = Math.max(0, 1 - v / 0.42);
        const k = (0.25 * s * s + 0.75 * s * s * s * s) * e * e;
        return { dy: lift * k, sc: 1 + ext * k };
      },
    };
  }

  /** 屋根面上の点。k=面、s=-1..1（外から見て左→右）、v=軒→棟 */
  function roofPoint(F, k, s, v) {
    const zType = k % 2 === 0;
    const alongHalf = zType ? F.outX(v) : F.outZ(v);
    const out = zType ? F.outZ(v) : F.outX(v);
    const w = F.warp(s, v);
    const [x, z] = sideXZ(k, s * alongHalf * w.sc, out * w.sc);
    return [x, F.y(v) + w.dy, z];
  }

  /** 面 k の v の刻み（軒先を細かく。入母屋の折れ目 v0 は必ず通る） */
  function roofVs(F, k) {
    const vs = [];
    const n1 = 9;
    for (let i = 0; i <= n1; i++) vs.push(F.v0 * Math.pow(i / n1, 1.25));
    if (k % 2 === 0 && F.v0 < 1) {
      for (let i = 1; i <= 4; i++) vs.push(F.v0 + (1 - F.v0) * (i / 4));
    }
    return vs;
  }

  const ROOF_TILE = 2.2; // 瓦テクスチャ1枚が覆う実寸
  const ROOF_COLS = 20;

  function roofSurfaceGeo(F) {
    const B = geoBuilder();
    for (let k = 0; k < 4; k++) {
      const rows = [];
      let len = 0, prev = null;
      roofVs(F, k).forEach((v) => {
        const mid = roofPoint(F, k, 0, v);
        if (prev) len += Math.hypot(mid[0] - prev[0], mid[1] - prev[1], mid[2] - prev[2]);
        prev = mid;
        const alongHalf = k % 2 === 0 ? F.outX(v) : F.outZ(v);
        const row = [];
        for (let j = 0; j <= ROOF_COLS; j++) {
          const s = -1 + (2 * j) / ROOF_COLS;
          const p = roofPoint(F, k, s, v);
          row.push(B.v(p[0], p[1], p[2], (s * alongHalf + k * 1.7) / ROOF_TILE, len / ROOF_TILE));
        }
        rows.push(row);
      });
      B.grid(rows);
    }
    return B.build();
  }

  /** 軒の厚み（鼻先の帯）と軒裏。軒裏は壁の上端 innerHalf / innerY へ向かって上がる */
  function eaveGeo(F, t, innerHalf, innerY) {
    const B = geoBuilder();
    for (let k = 0; k < 4; k++) {
      const top = [], bot = [], inner = [], under = [];
      for (let j = 0; j <= ROOF_COLS; j++) {
        const s = -1 + (2 * j) / ROOF_COLS;
        const p = roofPoint(F, k, s, 0);
        top.push(B.v(p[0], p[1], p[2], s, 1));
        bot.push(B.v(p[0], p[1] - t, p[2], s, 0));
        const [x, z] = sideXZ(k, s * innerHalf, innerHalf);
        inner.push(B.v(x, innerY, z, s, 0));
        under.push(B.v(p[0], p[1] - t, p[2], s, 1));
      }
      B.grid([bot, top]);
      B.grid([inner, under]);
    }
    return B.build();
  }

  /** 隅棟：軒の隅から反りに沿って登る棟と、先端の鬼瓦 */
  function addHips(group, F, MAT) {
    const r = Math.min(0.11, 0.05 + F.R * 0.007);
    for (let k = 0; k < 4; k++) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const v = -0.025 + (F.v0 + 0.025) * (i / 10);
        const p = roofPoint(F, k, 1, v);
        pts.push(new THREE.Vector3(p[0], p[1] + r * 0.6, p[2]));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const hip = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, r, 5, false), MAT.dark);
      hip.castShadow = true;
      group.add(hip);
      const oni = new THREE.Mesh(new THREE.BoxGeometry(r * 2.6, r * 3.2, r * 1.6), MAT.dark);
      oni.position.copy(pts[0]).add(new THREE.Vector3(0, r * 0.8, 0));
      oni.lookAt(pts[2].clone().setY(oni.position.y));
      group.add(oni);
    }
  }

  function roofMeshes(F, MAT, wallW) {
    const g = new THREE.Group();
    g.add(shadowed(new THREE.Mesh(roofSurfaceGeo(F), MAT.roof)));
    const t = 0.12 + F.R * 0.012;
    const eave = shadowed(new THREE.Mesh(eaveGeo(F, t, wallW * 0.483, 0.1), MAT.eave));
    g.add(eave);
    addHips(g, F, MAT);
    g.userData.form = F;
    return g;
  }

  /**
   * 各重の屋根（寄棟。上端は上の重の壁に隠れる）
   * overW: 軒の出を含む幅, topW: 上端の幅, wallW: その重の壁幅（軒裏の付け根）
   */
  function makeRoof(overW, topW, h, MAT, wallW) {
    const F = roofForm(overW / 2, topW / 2, topW / 2, h, false);
    const g = roofMeshes(F, MAT, wallW || overW * 0.8);
    // 上の重がまだ無い段階でも中が覗かないよう天端を塞ぐ
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(topW, topW), MAT.dark);
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = h - 0.01;
    g.add(cap);
    g.userData.innerOut = topW / 2 / 1.04 - 0.4;
    return g;
  }

  /** 入母屋の妻：漆喰の三角面、破風板、懸魚 */
  function addGables(group, F, MAT) {
    const n = 8;
    const edge = [];
    for (let i = 0; i <= n; i++) {
      const v = F.v0 + (1 - F.v0) * (i / n);
      edge.push([F.outZ(v), F.y(v)]);
    }
    const outline = (dy) => [
      ...edge.map(([z, y]) => [-z, y + dy]),
      ...edge.slice().reverse().map(([z, y]) => [z, y + dy]),
    ];
    const bw = 0.12 + F.R * 0.025;
    const plateGeo = shapeGeo(outline(0), 1 / MAT.wall.userData.uvSize[0]);
    const bargeGeo = extrudeGeo([...outline(0.04), ...outline(-bw).reverse()], 0.16);
    [1, -1].forEach((side) => {
      const plate = new THREE.Mesh(plateGeo, MAT.wall);
      plate.rotation.y = side * Math.PI / 2;
      plate.position.x = side * (F.G - 0.03);
      plate.castShadow = true;
      plate.receiveShadow = true;
      group.add(plate);
      const barge = new THREE.Mesh(bargeGeo, MAT.eave);
      barge.rotation.y = side * Math.PI / 2;
      barge.position.x = side * (F.G - 0.04);
      barge.castShadow = true;
      group.add(barge);
      const gegyo = new THREE.Mesh(new THREE.BoxGeometry(0.06, bw * 2.2, bw * 1.8), MAT.gold);
      gegyo.position.set(side * (F.G + 0.14), F.h - bw * 2.1, 0);
      group.add(gegyo);
    });
  }

  /** 最上重などの大屋根（入母屋）＋大棟＋鬼瓦。userData.ridgeHalf に大棟の半長 */
  function makeTopRoof(overW, h, MAT, wallW) {
    const R = overW / 2;
    const G = R * 0.37;
    const F = roofForm(R, G, 0.12, h, true);
    const g = roofMeshes(F, MAT, wallW || overW * 0.8);
    addGables(g, F, MAT);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(2 * G + 0.3, 0.28, 0.5), MAT.dark);
    ridge.position.y = h + 0.06;
    ridge.castShadow = true;
    g.add(ridge);
    [1, -1].forEach((s) => {
      const oni = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.56), MAT.dark);
      oni.position.set(s * (G + 0.12), h + 0.12, 0);
      g.add(oni);
    });
    g.userData.ridgeHalf = G;
    g.userData.innerOut = F.rz + 0.3;
    return g;
  }

  // ---------- 破風 ----------
  /** 破風の輪郭 [x,y]。千鳥破風は直線の山形、唐破風は中央が膨らみ裾が反る弓形 */
  function hafuProfile(kind, hw, H, oh) {
    const X = hw + oh;
    if (kind !== "kara") return [[-X, -H * oh / hw], [0, H], [X, -H * oh / hw]];
    const pts = [];
    const n = 24;
    for (let i = 0; i <= n; i++) {
      const x = -X + (2 * X * i) / n;
      const s = Math.abs(x) / hw;
      const y = s <= 1 ? H * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * s), 1.25) : -(s - 1) * hw * 0.1;
      pts.push([x, y]);
    }
    return pts;
  }

  /** 破風の屋根板：輪郭を奥へ掃引する（上面は瓦、下面は軒裏） */
  function hafuSlab(pts, zFront, zBack, thick, MAT, sharpApex) {
    const top = geoBuilder(), bottom = geoBuilder();
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const half = cum[cum.length - 1] / 2;
    const segs = sharpApex ? [[0, 1], [1, 2]] : [[0, pts.length - 1]];
    segs.forEach(([i0, i1]) => {
      const tf = [], tb = [], bf = [], bb = [];
      for (let i = i0; i <= i1; i++) {
        const [x, y] = pts[i];
        const v = (half - Math.abs(cum[i] - half)) / ROOF_TILE;
        tf.push(top.v(x, y, zFront, zFront / ROOF_TILE, v));
        tb.push(top.v(x, y, zBack, zBack / ROOF_TILE, v));
        bf.push(bottom.v(x, y - thick, zFront, 0, 0));
        bb.push(bottom.v(x, y - thick, zBack, 0, 0));
      }
      top.grid([tf, tb]);
      bottom.grid([bf.reverse(), bb.reverse()]);
    });
    const g = new THREE.Group();
    g.add(shadowed(new THREE.Mesh(top.build(), MAT.roof)));
    g.add(new THREE.Mesh(bottom.build(), MAT.eave));
    return g;
  }

  /**
   * 破風ひとつ。正面（妻面）が局所 z=0、母屋の屋根面との接点が y=0。
   * 屋根板は前へ oh だけ張り出し、奥へ depth だけ母屋に食い込む。
   */
  function makeHafu(kind, W, H, depth, MAT) {
    const g = new THREE.Group();
    const hw = W / 2;
    const oh = 0.25 + W * 0.03;
    const bw = 0.1 + W * 0.022;
    const pts = hafuProfile(kind, hw, H, oh);
    g.add(hafuSlab(pts, oh, -depth, 0.1, MAT, kind !== "kara"));
    // 妻面（下は母屋の屋根の中まで伸ばして隙間を作らない）
    const drop = 0.7;
    const inner = pts.filter(([x]) => Math.abs(x) <= hw + 1e-6);
    if (kind !== "kara") inner.splice(0, inner.length, [-hw, 0], [0, H], [hw, 0]);
    const faceGeo = shapeGeo([[-hw, -drop], ...inner, [hw, -drop]], 1 / MAT.wall.userData.uvSize[0]);
    const face = new THREE.Mesh(faceGeo, MAT.wall);
    face.castShadow = true;
    face.receiveShadow = true;
    g.add(face);
    const back = new THREE.Mesh(faceGeo, MAT.wall);
    back.rotation.y = Math.PI;
    back.position.z = -depth;
    g.add(back);
    // 破風板（輪郭に沿った帯）と懸魚
    const up = pts.map(([x, y]) => [x, y + 0.03]);
    const down = pts.map(([x, y]) => [x, y - bw]).reverse();
    const barge = new THREE.Mesh(extrudeGeo([...up, ...down], 0.14), MAT.eave);
    barge.position.z = oh - 0.1;
    barge.castShadow = true;
    g.add(barge);
    const gegyo = new THREE.Mesh(new THREE.BoxGeometry(bw * 2, bw * 2.4, 0.05), MAT.gold);
    gegyo.position.set(0, H - bw * 2.2, oh + 0.05);
    g.add(gegyo);
    return g;
  }

  /**
   * 破風を屋根に載せる。list は城定義の hafu：
   *   "chidori" | "kara" または { type, sides: "fb"(前後・既定) | "lr"(左右) | "all", size }
   * 同じ面に複数あれば横に並べる。roof は makeRoof / makeTopRoof の戻り値（位置決め済み）。
   */
  function addHafu(group, list, tierW, roof, MAT) {
    if (!list || list.length === 0) return;
    const F = roof.userData.form;
    const items = list.map((x) => (typeof x === "string" ? { type: x } : x));
    const n = items.length;
    items.forEach((it, i) => {
      const kara = it.type === "kara";
      const W = tierW * (it.size || 1) * (kara ? (n > 1 ? 0.28 : 0.36) : (n > 1 ? 0.3 : 0.4));
      const H = W * (kara ? 0.26 : 0.42);
      const offX = n > 1 ? (i - (n - 1) / 2) * tierW * 0.42 : 0;
      const sides = it.sides === "all" ? [0, 1, 2, 3] : it.sides === "lr" ? [1, 3] : [0, 2];
      sides.forEach((k) => {
        const xType = k % 2 === 1;
        const outAt = (v) => (xType ? F.outX(v) : F.outZ(v));
        const vMax = xType ? F.v0 : 1;
        const vF = kara ? 0.1 : 0.35;
        const yF = F.y(vF);
        // 奥行き：母屋の屋根が破風の頂より高くなるところまで。届かなければ上の重の壁の内側まで
        let vB = vF;
        while (vB < vMax && F.y(vB) < yF + H + 0.25) vB += 0.02;
        const outB = Math.max(roof.userData.innerOut, outAt(Math.min(vB, vMax)));
        const hafu = makeHafu(it.type, W, H, Math.max(0.6, outAt(vF) - outB), MAT);
        hafu.position.set(offX, yF + 0.02, outAt(vF));
        const pivot = new THREE.Group();
        pivot.rotation.y = SIDE_ROT[k];
        pivot.position.y = roof.position.y;
        pivot.add(hafu);
        group.add(pivot);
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
        (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; },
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
    g.userData.keepSeparate = true; // ビルボードと表示切替があるので一括化しない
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
    setup, materialsFor, groundMaterial, petalSprite, dustSprite, mulberry,
    frustum, worldBlock, fanCurve, stoneBlock,
    makeRoof, makeTopRoof, addHafu,
    makeWalls, makeBalcony, makeShachi,
  };
})();
