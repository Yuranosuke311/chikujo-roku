"use strict";

/**
 * 3Dシーン管理。CASTLES の定義を受け取り、段階建設できる城を組み立てる。
 * 部材の生成は castle-parts.js に分離。
 */
const Castle3D = (() => {
  let scene, camera, renderer, container;
  let root, castleHolder;
  let stageGroups = [], ghostLines = [], ghostFills = [], builtStage = -1;
  let liveRatio = null; // 出陣中、次の段階までどこまで進んだか（0〜1。出陣していなければ null）
  let petalPts, petalData = [];
  let rotY = 0.72, dragging = false, lastX = 0, spinPause = 0;
  let MAT, currentDef = null;
  let composer = null, manager = null, sunLight = null, lowPower = false, ready = false;
  let lastTime = 0, elapsed = 0;
  let camDist = 30, camLookY = 5, camDistT = 30, camLookYT = 5;
  let billboards = [];

  // ---------- 城の組み立て ----------
  function clearCastle() {
    while (castleHolder.children.length) {
      const c = castleHolder.children[0];
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      castleHolder.remove(c);
    }
    stageGroups = [];
    ghostLines = [];
    ghostFills = [];
    billboards = [];
    builtStage = -1;
  }

  /** 複数メッシュの形状を、各メッシュの位置・向きを焼き込んで1つにまとめる */
  function mergeGeometries(meshes) {
    let vCount = 0, iCount = 0;
    meshes.forEach((m) => {
      const g = m.geometry;
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    });
    const P = new Float32Array(vCount * 3), N = new Float32Array(vCount * 3), U = new Float32Array(vCount * 2);
    const I = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    let vo = 0, io = 0;
    meshes.forEach((m) => {
      const g = m.geometry;
      const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z;
        if (nor) {
          v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
          N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z;
        }
        if (uv) { U[(vo + i) * 2] = uv.getX(i); U[(vo + i) * 2 + 1] = uv.getY(i); }
      }
      // 鏡映（負の拡大）なら三角形の向きを裏返さないよう頂点順を入れ替える
      const flip = m.matrixWorld.determinant() < 0;
      const n = g.index ? g.index.count : pos.count;
      for (let k = 0; k < n; k += 3) {
        const a = g.index ? g.index.getX(k) : k;
        const b = g.index ? g.index.getX(k + 1) : k + 1;
        const c = g.index ? g.index.getX(k + 2) : k + 2;
        I[io + k] = vo + a;
        I[io + k + 1] = vo + (flip ? c : b);
        I[io + k + 2] = vo + (flip ? b : c);
      }
      vo += pos.count;
      io += n;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(P, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    out.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    out.setIndex(new THREE.BufferAttribute(I, 1));
    out.computeBoundingSphere();
    return out;
  }

  /**
   * 段階ひとつ分の部材を、素材（と影の設定）ごとに1つのメッシュへまとめる。
   * 描画命令が数百から数十に減り、部材を増やしても 60fps を保てる。
   * 段階ごとに束ねるので setStage の建ち上がり演出はそのまま。鯱など keepSeparate の枝は残す。
   */
  function mergeByMaterial(group) {
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const buckets = new Map();
    group.traverse((o) => {
      if (!o.isMesh) return;
      for (let p = o; p && p !== group; p = p.parent) if (p.userData.keepSeparate) return;
      const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(o);
    });
    const used = new Set();
    buckets.forEach((meshes) => {
      meshes.forEach((m) => m.matrixWorld.premultiply(inv)); // 段階の原点からの位置にする
      const merged = new THREE.Mesh(mergeGeometries(meshes), meshes[0].material);
      merged.castShadow = meshes[0].castShadow;
      merged.receiveShadow = meshes[0].receiveShadow;
      meshes.forEach((m) => {
        used.add(m.geometry);
        m.parent.remove(m);
      });
      group.add(merged);
    });
    used.forEach((g) => g.dispose());
  }

  /** 桜の木 */
  /**
   * 桜：幹から枝を張り、枝先に花房の板を重ねる。
   * 板は向きと大きさをばらして重ね、どの角度から見ても房の塊に見えるようにする。
   */
  let treeSeed = 1;
  function makeTree() {
    const rnd = CastleParts.mulberry(treeSeed++ * 97);
    const tree = new THREE.Group();
    const limb = (from, to, r0, r1) => {
      const dir = new THREE.Vector3().subVectors(to, from);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, dir.length(), 6, 1), MAT.trunk);
      m.position.copy(from).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      m.castShadow = true;
      tree.add(m);
    };
    const fork = new THREE.Vector3((rnd() - 0.5) * 0.4, 2.1, (rnd() - 0.5) * 0.4);
    limb(new THREE.Vector3(0, 0, 0), fork, 0.42, 0.3);
    const cards = new THREE.Group();
    const cardGeo = new THREE.PlaneGeometry(1, 1);
    const BRANCHES = 6;
    for (let i = 0; i < BRANCHES; i++) {
      const a = (i / BRANCHES) * Math.PI * 2 + rnd() * 0.6;
      const reach = 2.0 + rnd() * 1.3;
      const tip = new THREE.Vector3(fork.x + Math.cos(a) * reach, 3.6 + rnd() * 1.5, fork.z + Math.sin(a) * reach);
      limb(fork, tip, 0.22, 0.08);
      // 枝先の房：枝の先端を中心に、扁平な楕円体の中へ板を散らす
      for (let k = 0; k < 16; k++) {
        const c = new THREE.Mesh(cardGeo, MAT.sakura);
        const u = rnd() * Math.PI * 2, v = rnd() * 2 - 1, d = Math.cbrt(rnd());
        const h = Math.sqrt(1 - v * v);
        c.position.set(tip.x + Math.cos(u) * h * d * 1.5, tip.y + v * d * 0.8 + 0.2, tip.z + Math.sin(u) * h * d * 1.5);
        c.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
        c.scale.setScalar(1.2 + rnd() * 0.9);
        c.castShadow = true;
        cards.add(c);
      }
    }
    // 樹冠の中ほども埋める
    for (let k = 0; k < 26; k++) {
      const c = new THREE.Mesh(cardGeo, MAT.sakura);
      const u = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 2.4;
      c.position.set(fork.x + Math.cos(u) * d, 4.3 + rnd() * 1.6, fork.z + Math.sin(u) * d);
      c.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
      c.scale.setScalar(1.4 + rnd() * 1.0);
      c.castShadow = true;
      cards.add(c);
    }
    tree.add(cards);
    return tree;
  }

  /**
   * 本丸の構え：外周石垣・土塀・堀・隅櫓・大手門。
   * 城ごとの compound 定義から組み立てる（石垣の段階で一緒に成る）。
   */
  function buildCompound(def) {
    const cp = def.compound;
    if (!cp) return null;
    const P = CastleParts;
    const g = new THREE.Group();
    const R = cp.size / 2;
    const wallT = 2.2;
    const gateW = 6;
    // 外周石垣は天端の厚み topT、裾は batter だけ広がる（両面とも扇の勾配）
    const topT = wallT - 0.3;
    const batter = 0.5 + cp.wallH * 0.08;
    const fan = 1.6;

    // 外周石垣（南面は大手門の分を開ける）。coreLen は両端の勾配を除いた長さ
    const mkWall = (coreLen, x, z, rotY) => {
      const wall = P.stoneBlock(coreLen + topT, topT, cp.wallH, batter, fan, MAT.stone);
      wall.position.set(x, 0, z);
      wall.rotation.y = rotY;
      g.add(wall);
      const len = coreLen + topT;
      // 土塀（白い塀と瓦の笠木）
      const dobei = P.worldBlock(len, 0.5, 0.72, 0, 1, MAT.wallWhite, true);
      dobei.position.set(x, cp.wallH, z);
      dobei.rotation.y = rotY;
      dobei.castShadow = true;
      g.add(dobei);
      const kasagi = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.9), MAT.dark);
      kasagi.position.set(x, cp.wallH + 0.76, z);
      kasagi.rotation.y = rotY;
      g.add(kasagi);
    };
    const L = cp.size + wallT;
    mkWall(cp.size, 0, -R, 0);
    mkWall(cp.size, R, 0, Math.PI / 2);
    mkWall(cp.size, -R, 0, Math.PI / 2);
    const seg = (L - gateW) / 2;
    mkWall(seg - wallT, -(gateW / 2 + seg / 2), R, 0);
    mkWall(seg - wallT, gateW / 2 + seg / 2, R, 0);

    // 大手門（櫓門：石の袖・木の門扉・上に渡櫓）
    const gate = new THREE.Group();
    [-1, 1].forEach((s) => {
      const pier = P.stoneBlock(1.7, wallT + 0.4, cp.wallH + 0.7, 0.3, fan, MAT.stone);
      pier.position.set(s * (gateW / 2 + 0.85), 0, 0);
      gate.add(pier);
    });
    const doorH = Math.max(2.1, cp.wallH * 0.9);
    const door = P.worldBlock(gateW, 0.5, doorH, 0, 1, MAT.wood, false);
    gate.add(door);
    const towerY = cp.wallH + 0.7;
    const tower = P.worldBlock(gateW + 3.4, wallT + 1.2, 1.5, 0, 1, MAT.wall, true);
    tower.position.set(0, towerY, 0);
    gate.add(tower);
    const gRoof = P.makeTopRoof(Math.max(wallT + 3.2, 5.4), 0.8, MAT, wallT + 1.2);
    gRoof.scale.x = (gateW + 5) / Math.max(wallT + 3.2, 5.4);
    gRoof.position.y = towerY + 1.5;
    gate.add(gRoof);
    gate.position.set(0, 0, R);
    g.add(gate);

    // 隅櫓
    const corners = [[1, -1], [-1, -1], [1, 1], [-1, 1]].slice(0, cp.yagura || 0);
    corners.forEach(([sx, sz]) => {
      const y = new THREE.Group();
      y.add(P.stoneBlock(4.2, 4.2, cp.wallH, 0.45, fan, MAT.stone));
      const walls = P.makeWalls(3.2, 2.0, MAT, def.wall, def.pureWhite);
      walls.position.y = cp.wallH;
      y.add(walls);
      const roof = P.makeTopRoof(4.4, 0.85, MAT, 3.2);
      roof.position.y = cp.wallH + 2.0 - 0.1;
      y.add(roof);
      y.position.set(sx * R, 0, sz * R);
      g.add(y);
    });

    // 堀（水堀 or 空堀）
    if (cp.moat) {
      const mat = cp.moat === "water" ? MAT.water : MAT.dryMoat;
      const mW = cp.moatW;
      const outer = R + wallT / 2 + mW;
      const long = cp.size + wallT + mW * 2;
      const mk = (w, d, x, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), mat);
        m.position.set(x, -0.02, z);
        m.receiveShadow = true;
        g.add(m);
      };
      mk(long, mW, 0, -(outer - mW / 2 + 0.01));
      mk(long, mW, 0, outer - mW / 2 + 0.01);
      mk(mW, cp.size + wallT, -(outer - mW / 2 + 0.01), 0);
      mk(mW, cp.size + wallT, outer - mW / 2 + 0.01, 0);
      // 土橋（大手門へ渡る）
      const bridge = P.worldBlock(4, mW + 1.6, 0.3, 0, 1, MAT.plaza, true);
      bridge.position.set(0, -0.1, R + wallT / 2 + mW / 2);
      g.add(bridge);
    }
    return g;
  }

  function buildCastle(def) {
    treeSeed = 1;
    clearCastle();
    currentDef = def;
    MAT = CastleParts.materialsFor(def);
    const P = CastleParts;
    const st = def.stone;

    // 段階0：縄張り（敷地・広場・桜）
    const g0 = new THREE.Group();
    const cp = def.compound;
    const k = cp ? cp.size / 2 + 1.1 : st.wb / 2 + 2;
    const outline = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-k, 0.06, -k), new THREE.Vector3(k, 0.06, -k),
      new THREE.Vector3(k, 0.06, k), new THREE.Vector3(-k, 0.06, k),
      new THREE.Vector3(-k, 0.06, -k),
    ]);
    g0.add(new THREE.Line(outline, new THREE.LineBasicMaterial({ color: 0xf1ead9 })));
    const postGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.9, 6);
    [[-k, -k], [k, -k], [k, k], [-k, k]].forEach(([x, z]) => {
      const p = new THREE.Mesh(postGeo, MAT.trunk);
      p.position.set(x, 0.45, z);
      g0.add(p);
    });
    const plazaSize = cp ? cp.size - 0.5 : 27;
    const plaza = P.worldBlock(plazaSize, plazaSize, 0.14, 0, 1, MAT.plaza, true);
    g0.add(plaza);
    const treeR = (cp ? cp.size / 2 + (cp.moatW || 0) : 14) + 6;
    [[0.8, 0.7], [-0.75, 0.85], [0.7, -0.8], [-0.85, -0.65]].forEach(([nx, nz]) => {
      const tree = makeTree();
      tree.position.set(nx * treeR, 0, nz * treeR);
      g0.add(tree);
    });
    stageGroups.push({ group: g0, y: 0, top: 2, ghostW: 0, ghostH: 0 });

    // 段階1：天守台の石垣（curve>1 で武者返し）＋本丸の構え
    const g1 = new THREE.Group();
    g1.add(P.stoneBlock(st.wt, st.wt, st.h, (st.wb - st.wt) / 2, P.fanCurve(st.curve), MAT.stone));
    const daiTop = P.worldBlock(st.wt - 0.3, st.wt - 0.3, 0.03, 0, 1, MAT.plaza, true);
    daiTop.position.y = st.h;
    g1.add(daiTop);
    const compound = buildCompound(def);
    if (compound) g1.add(compound);
    stageGroups.push({ group: g1, y: 0, top: st.h + 1, ghostW: st.wb, ghostH: st.h });
    let cursorY = st.h;

    // 各重
    def.tiers.forEach((tier, i) => {
      const next = i + 1 < def.tiers.length ? def.tiers[i + 1] : def.top;
      const g = new THREE.Group();
      g.add(P.makeWalls(tier.w, tier.h, MAT, def.wall, def.pureWhite));
      const roof = P.makeRoof(tier.over, next.w * 1.04, 1.05, MAT, tier.w);
      roof.position.y = tier.h - 0.12;
      g.add(roof);
      P.addHafu(g, tier.hafu, tier.w, roof, MAT);
      stageGroups.push({
        group: g, y: cursorY, top: cursorY + tier.h + 0.95,
        ghostW: tier.over, ghostH: tier.h + 0.9,
      });
      cursorY += tier.h + 0.58;
    });

    // 最上重＋大屋根＋鯱（＋付櫓）
    const t = def.top;
    const gt = new THREE.Group();
    gt.add(P.makeWalls(t.w, t.h, MAT, def.wall, def.pureWhite));
    if (t.balcony) {
      const b = P.makeBalcony(t.w, MAT);
      b.position.y = 0.02;
      gt.add(b);
    }
    const topRoofH = 1.9;
    const topRoof = P.makeTopRoof(t.over, topRoofH, MAT, t.w);
    topRoof.position.y = t.h - 0.12;
    gt.add(topRoof);
    P.addHafu(gt, t.hafu, t.w, topRoof, MAT);
    // 鯱：大棟の両端に、頭を内に・尾を外の天へ（flip=true が -x 向き）
    const ridgeY = t.h - 0.12 + topRoofH + 0.24;
    const ridgeHalf = topRoof.userData.ridgeHalf;
    const sc = def.shachiScale || 1;
    const s1 = P.makeShachi(true, sc, MAT); s1.position.set(-ridgeHalf, ridgeY, 0);
    const s2 = P.makeShachi(false, sc, MAT); s2.position.set(ridgeHalf, ridgeY, 0);
    gt.add(s1, s2);
    if (def.annex) {
      const ax = def.annex;
      const annex = new THREE.Group();
      annex.add(P.stoneBlock(ax.w + 0.6, ax.w + 0.6, 1.1, 0.5, 1.6, MAT.stone));
      const walls = P.makeWalls(ax.w, ax.h, MAT, def.wall, def.pureWhite);
      walls.position.y = 1.1;
      annex.add(walls);
      if (ax.balcony) {
        const b = P.makeBalcony(ax.w, MAT);
        b.position.y = 1.12;
        annex.add(b);
      }
      const aroof = P.makeTopRoof(ax.over, 1.0, MAT, ax.w);
      aroof.position.y = 1.1 + ax.h - 0.1;
      annex.add(aroof);
      annex.position.set(ax.off, -cursorY, 0);
      gt.add(annex);
    }
    stageGroups.push({
      group: gt, y: cursorY, top: cursorY + t.h + topRoofH + 1.3,
      ghostW: t.over, ghostH: t.h + 2.2,
    });

    // 配置＋未建設段階の下絵
    stageGroups.forEach((s, i) => {
      mergeByMaterial(s.group);
      s.group.position.y = s.y;
      s.group.visible = false;
      castleHolder.add(s.group);
      if (i >= 1) {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(s.ghostW, s.ghostH, s.ghostW)),
          new THREE.LineBasicMaterial({ color: 0x7a7161, transparent: true, opacity: 0.35 })
        );
        edges.position.y = s.y + s.ghostH / 2;
        edges.visible = false;
        castleHolder.add(edges);
        ghostLines.push(edges);
        // 出陣中の普請：下絵の箱が、進んだ分だけ下から和紙色に満ちていく
        const fillGeo = new THREE.BoxGeometry(s.ghostW * 0.98, s.ghostH, s.ghostW * 0.98);
        fillGeo.translate(0, s.ghostH / 2, 0);
        const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
          color: 0xefe6d0, transparent: true, opacity: 0.28, depthWrite: false,
        }));
        fill.position.y = s.y;
        fill.visible = false;
        castleHolder.add(fill);
        ghostFills.push(fill);
      } else {
        ghostLines.push(null);
        ghostFills.push(null);
      }
    });

    // 写真鯱のビルボード（Y軸のみカメラへ向ける）を収集
    billboards = [];
    castleHolder.traverse((o) => {
      if (o.userData.billboardY) billboards.push(o);
    });
  }

  // ---------- 環境（一度だけ生成） ----------
  // 空と遠景は実写の HDRI（Poly Haven "Noon Grass", CC0）。地面に投影して、写真の草原の上に城を置く
  const SKY_FILE = "assets/sky/noon_grass_1k.hdr?v=6";      // 環境光・映り込み用（明るさの幅が広い HDR）
  const SKY_PHOTO = "assets/sky/noon_grass_4k.jpg?v=6";     // 背景に見せる写真（4k に縮小したもの）
  const SKY_H = 18;           // 撮影時のカメラ高さに当たる値。大きいほど足元の写真が引き伸ばされる
  const SKY_R = 900;
  const ENV_INTENSITY = 0.9;  // 空からの環境光
  const SUN_INTENSITY = 3.2;  // 影を落とす太陽（向きは HDRI の一番明るい点に合わせる）
  const GROUND_R = 220;       // 実写テクスチャの地面。縁はぼかして写真の地面へつなぐ

  /** 低性能端末（タッチ主体のスマホ・タブレット）は AO を切り、解像度を抑える */
  function isLowPower() {
    return window.matchMedia("(pointer: coarse) and (hover: none)").matches;
  }

  /**
   * 太陽は構図に合わせてカメラ側の斜め前に置く（正面の壁が逆光にならないように）。
   * その代わり HDRI の空と映り込みを回し、写真の太陽を同じ方角へ持ってくる。
   * 返り値は空を回す角度。仰角は写真の太陽から取り、30°〜45° に収める（高すぎると軒の影で壁が真っ暗になる）。
   */
  const SUN_AZ = 0.5; // 太陽の方位（x 軸から z 軸へ測る。カメラは 45° の方向にいる）
  function aimSunAt(tex) {
    const { data, width: w, height: h } = tex.image;
    const half = data instanceof Uint16Array;
    const val = (i) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
    let best = -1, bx = 0, by = 0;
    for (let y = 0; y < h / 2; y++) {       // 上半分（空）だけ探す
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const lum = val(i) * 0.2126 + val(i + 1) * 0.7152 + val(i + 2) * 0.0722;
        if (lum > best) { best = lum; bx = x; by = y; }
      }
    }
    // three.js の正距円筒の向き：u = atan(z, x)/2π + 0.5, v = asin(y)/π + 0.5（画像は上下反転して読まれる）
    const u = (bx + 0.5) / w, v = 1 - (by + 0.5) / h;
    const el = Math.min(45, Math.max(30, ((v - 0.5) * 180))) * (Math.PI / 180);
    const az = (u - 0.5) * Math.PI * 2;
    sunLight.position.set(Math.cos(el) * Math.cos(SUN_AZ), Math.sin(el), Math.cos(el) * Math.sin(SUN_AZ)).multiplyScalar(90);
    // 物体を y 軸で θ 回すと方位は θ だけ減るので、写真の太陽の方位 az を SUN_AZ に合わせる角度は az - SUN_AZ
    return az - SUN_AZ;
  }

  function loadSky(A) {
    if (!A.HDRLoader) return;
    new A.HDRLoader(manager).load(SKY_FILE, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const turn = aimSunAt(tex);
      scene.environment = tex;
      scene.environmentIntensity = ENV_INTENSITY;
      scene.environmentRotation.y = turn;
      if (A.GroundedSkybox) {
        const sky = new A.GroundedSkybox(tex, SKY_H, SKY_R);
        sky.position.y = SKY_H - 0.04;
        sky.rotation.y = turn;
        sky.userData.noAO = true;
        scene.add(sky);
        // 1k の HDR は背景にすると粗いので、同じ写真の 4k 版が読めたら貼り替える（HDR と同じ UV なので向きはそのまま）
        new THREE.TextureLoader(manager).load(SKY_PHOTO, (photo) => {
          photo.colorSpace = THREE.SRGBColorSpace;
          photo.anisotropy = renderer.capabilities.getMaxAnisotropy();
          sky.material.map = photo;
          sky.material.toneMapped = false; // 写真はすでに見た目の明るさに整えてあるので、二重にかけない
          sky.material.needsUpdate = true;
        });
      }
    });
  }

  /** 足元の地面。HDRI を地面に投影すると近くはにじむので、城の周りだけ実写の草地を敷く */
  function makeGround() {
    const mat = CastleParts.groundMaterial(GROUND_R);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(GROUND_R, 64), mat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.01;
    ground.receiveShadow = true;
    return ground;
  }

  function buildEnvironment(A) {
    sunLight = new THREE.DirectionalLight(0xfff4e6, SUN_INTENSITY);
    sunLight.position.set(40, 70, 25);
    sunLight.castShadow = true;
    const sh = sunLight.shadow;
    sh.mapSize.set(lowPower ? 2048 : 4096, lowPower ? 2048 : 4096);
    sh.bias = -0.0003;
    sh.normalBias = 0.03;
    sh.camera.left = -42; sh.camera.right = 42;
    sh.camera.top = 42; sh.camera.bottom = -42;
    sh.camera.near = 10; sh.camera.far = 200;
    scene.add(sunLight);
    scene.add(makeGround());
    loadSky(A);

    const N = 110;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 46;
      pos[i * 3 + 1] = Math.random() * 26;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 46;
      petalData.push({ vy: 0.6 + Math.random() * 0.9, ph: Math.random() * Math.PI * 2 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    petalPts = new THREE.Points(geo, new THREE.PointsMaterial({
      map: CastleParts.petalSprite(), size: 0.5, transparent: true, depthWrite: false,
    }));
    scene.add(petalPts);
    buildCrew();
  }

  // ---------- 普請の演出（職人と砂埃） ----------
  // 段階が上がると、職人が集まって砂埃が立ち、埃が晴れて職人が去ると一重増えている
  const CREW_N = 40;
  const DUST_N = 240;
  const CREW_SCALE = 1.5; // 遠目でも人だと分かるよう、実寸より少し大きく
  const SHOW = { arrive: 1.3, work: 3.2, reveal: 3.4, leave: 4.6, end: 6.2 };
  let crew = null;   // { parts, dust, dustData, workers }
  let show = null;   // 上演中の { t, stage, ring, y }

  function buildCrew() {
    _m = new THREE.Matrix4(); _w = new THREE.Matrix4(); _r = new THREE.Matrix4();
    _q = new THREE.Quaternion(); _p = new THREE.Vector3(); _s = new THREE.Vector3(); _e = new THREE.Euler();
    const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    // 部位：[形, 色, 腰からの位置, 上半身か]
    const defs = [
      [new THREE.BoxGeometry(0.2, 0.4, 0.13), 0x23242a, [0, -0.2, 0], false],         // 脚（股引）
      [new THREE.CylinderGeometry(0.13, 0.17, 0.5, 6), 0x2f3d63, [0, 0.25, 0], true],  // 胴（法被）
      [new THREE.SphereGeometry(0.1, 8, 6), 0xd2a77f, [0, 0.6, 0], true],              // 頭
      [new THREE.ConeGeometry(0.25, 0.12, 10), 0xc4aa72, [0, 0.72, 0], true],           // 菅笠
      [new THREE.BoxGeometry(0.62, 0.11, 0.13), 0x8a6a45, [0.12, 0.5, 0], true],        // 担いだ材木
    ];
    const parts = defs.map(([geo, color, off, upper]) => {
      const m = new THREE.InstancedMesh(geo, mat(color), CREW_N);
      m.castShadow = true;
      m.frustumCulled = false;
      m.visible = false;
      m.userData = { off: new THREE.Vector3(...off), upper };
      root.add(m);
      return m;
    });
    const workers = [];
    for (let i = 0; i < CREW_N; i++) {
      workers.push({
        a: (i / CREW_N) * Math.PI * 2 + Math.random() * 0.15,
        r: 0.62 + Math.random() * 0.36,
        delay: Math.random() * 0.5,
        ph: Math.random() * Math.PI * 2,
        carry: Math.random() < 0.35,
      });
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST_N * 3), 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      map: CastleParts.dustSprite(), size: 6.5, transparent: true, opacity: 0, depthWrite: false,
      color: 0xd9cfbb,
    }));
    dust.visible = false;
    dust.frustumCulled = false;
    root.add(dust);
    const dustData = [];
    for (let i = 0; i < DUST_N; i++) {
      dustData.push({ a: Math.random() * Math.PI * 2, r: Math.random(), vy: 0.4 + Math.random() * 1.1, t0: Math.random() * 2.4 });
    }
    crew = { parts, dust, dustData, workers };
  }

  /** 段階 idx の普請を上演する（その段階は埃が濃くなるまで隠しておく） */
  function startShow(idx) {
    finishShow();
    const s = stageGroups[idx];
    s.group.visible = false;
    show = { t: 0, stage: s, ring: Math.max(2, s.ghostW / 2), y: s.y };
    crew.parts.forEach((m) => (m.visible = true));
    crew.dust.visible = true;
  }

  /** 上演を打ち切って最終状態にする（城の切り替え・スナップショット時など） */
  function finishShow() {
    if (!show) return;
    show.stage.group.visible = true;
    show.stage.group.scale.set(1, 1, 1);
    show = null;
    crew.parts.forEach((m) => (m.visible = false));
    crew.dust.visible = false;
    liveCrewOn = false; // 出陣中なら、次のフレームで updateLiveCrew が職人を戻す
  }

  // 毎フレームの計算用（THREE はモジュール読み込み後に使えるので buildCrew で作る）
  let _m, _w, _r, _q, _p, _s, _e;

  function updateShow(dt, time) {
    if (!show) return;
    show.t += dt;
    const t = show.t;
    const { ring, y } = show;
    // 職人：外から集まり → 槌を振るう → 外へ去る
    crew.workers.forEach((w, i) => {
      const lt = Math.max(0, t - w.delay);
      let r = w.r, k = 1, walking = false;
      if (lt < SHOW.arrive) { const u = lt / SHOW.arrive; r = w.r * (1.6 - 0.6 * u); k = Math.min(1, u * 2); walking = true; }
      else if (lt > SHOW.leave) { const u = Math.min(1, (lt - SHOW.leave) / (SHOW.end - 0.6 - SHOW.leave)); r = w.r * (1 + 0.7 * u); k = 1 - u; walking = true; }
      const bob = walking ? Math.abs(Math.sin(time * 9 + w.ph)) * 0.06 : 0;
      const pitch = walking ? 0.08 : Math.max(0, Math.sin(time * 11 + w.ph)) * 0.55;
      _p.set(Math.cos(w.a) * r * ring, y + 0.42 * CREW_SCALE + bob, Math.sin(w.a) * r * ring);
      const face = lt > SHOW.leave ? -w.a + Math.PI / 2 : -w.a - Math.PI / 2; // 作業中は中心向き、去るときは外向き
      setWorker(i, w, face, k, pitch);
    });
    crew.parts.forEach((m) => (m.instanceMatrix.needsUpdate = true));
    // 砂埃：足元から湧いて広がり、上演の中ほどで最も濃くなる
    const pos = crew.dust.geometry.attributes.position;
    crew.dustData.forEach((d, i) => {
      const lt = (t + d.t0) % 2.4;
      const rr = ring * (0.5 + d.r * 0.75 + lt * 0.12);
      pos.setXYZ(i, Math.cos(d.a) * rr, y + 0.2 + lt * d.vy, Math.sin(d.a) * rr);
    });
    pos.needsUpdate = true;
    const env = t < SHOW.work ? Math.min(1, (t - 0.6) / (SHOW.work - 0.6)) : 1 - (t - SHOW.reveal) / (SHOW.end - SHOW.reveal);
    crew.dust.material.opacity = Math.max(0, Math.min(1, env)) * 0.5;
    // 埃が最も濃い瞬間に新しい重を出す（少し伸び上がって据わる）
    if (t >= SHOW.reveal && !show.stage.group.visible) {
      show.stage.group.visible = true;
      show.stage.group.scale.set(1, 0.6, 1);
    }
    if (show.stage.group.visible) {
      const u = Math.min(1, (t - SHOW.reveal) / 0.8);
      show.stage.group.scale.set(1, 0.6 + 0.4 * (1 - Math.pow(1 - u, 3)), 1);
    }
    if (t >= SHOW.end) finishShow();
  }

  /** 職人 i を _p の位置に、face の向き・大きさ k・上半身の傾き pitch で置く */
  function setWorker(i, w, face, k, pitch) {
    _q.setFromEuler(_e.set(0, face, 0));
    _w.compose(_p, _q, _s.setScalar(k * CREW_SCALE));
    crew.parts.forEach((m, pi) => {
      const { off, upper } = m.userData;
      _m.makeTranslation(off.x, off.y, off.z);
      if (upper) _m.premultiply(_r.makeRotationX(-pitch));
      if (pi === 4 && !w.carry) _m.scale(_s.setScalar(0.0001));
      m.setMatrixAt(i, _m.premultiply(_w));
    });
  }

  /**
   * 出陣中の普請：上演していない間、職人の三人に一人が次の段階の下絵の周りで槌を振るい続ける。
   * 出陣が終わる（liveRatio が null）か、天守が成って次の段階がなければ下がらせる
   */
  let liveCrewOn = false;
  function updateLiveCrew(time) {
    if (!crew || show) return;
    const next = stageGroups[builtStage + 1];
    const on = liveRatio != null && !!next;
    if (on !== liveCrewOn) {
      crew.parts.forEach((m) => (m.visible = on));
      liveCrewOn = on;
    }
    if (!on) return;
    const ring = Math.max(2, next.ghostW / 2);
    crew.workers.forEach((w, i) => {
      const k = i % 3 === 0 ? 1 : 0.0001;
      const pitch = Math.max(0, Math.sin(time * 7 + w.ph)) * 0.55;
      _p.set(Math.cos(w.a) * w.r * ring, next.y + 0.42 * CREW_SCALE, Math.sin(w.a) * w.r * ring);
      setWorker(i, w, -w.a - Math.PI / 2, k, pitch);
    });
    crew.parts.forEach((m) => (m.instanceMatrix.needsUpdate = true));
  }

  /** 後処理（AO）込みで1枚描く */
  function render() {
    renderer.info.reset(); // 後処理で何度も描くので、1フレーム分をまとめて数える
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function setupComposer(A) {
    if (!A.EffectComposer || lowPower) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    composer = new A.EffectComposer(renderer, rt);
    composer.addPass(new A.RenderPass(scene, camera));
    if (A.GTAOPass) {
      const gtao = new A.GTAOPass(scene, camera, container.clientWidth, container.clientHeight);
      gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 1.5, scale: 1.1, samples: 16 });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      gtao.blendIntensity = 1;
      // 空の球は AO の深度に入ると遠景が黒く潰れるので、AO の計算から外す
      const hideOthers = gtao._overrideVisibility.bind(gtao);
      gtao._overrideVisibility = function () {
        hideOthers();
        scene.traverse((o) => {
          const skip = o.userData.noAO || (o.material && o.material.userData && o.material.userData.noAO);
          if (skip && o.visible) { o.visible = false; this._visibilityCache.push(o); }
        });
      };
      composer.addPass(gtao);
    }
    composer.addPass(new A.OutputPass());
  }

  // ---------- 公開API ----------
  function init(el, def, stageIdx) {
    const A = window.THREE_ADDONS || {};
    container = el;
    lowPower = isLowPower();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb9cde0);

    camera = new THREE.PerspectiveCamera(38, el.clientWidth / el.clientHeight, 0.5, 2000);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.5 : 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    // 素材の読み込みが揃うまで画面を伏せ、揃ったらふわっと出す
    renderer.domElement.style.opacity = "0";
    renderer.domElement.style.transition = "opacity 0.6s";
    el.appendChild(renderer.domElement);
    const reveal = () => { ready = true; renderer.domElement.style.opacity = "1"; };
    manager = new THREE.LoadingManager(reveal, undefined, () => {});
    setTimeout(reveal, 6000); // 読み込みが止まっても画面は出す

    CastleParts.setup(renderer, manager);

    root = new THREE.Group();
    root.rotation.y = rotY;
    scene.add(root);
    castleHolder = new THREE.Group();
    root.add(castleHolder);

    buildEnvironment(A);
    buildCastle(def);
    setStage(stageIdx, false);
    setupComposer(A);

    el.addEventListener("pointerdown", (e) => {
      dragging = true; lastX = e.clientX; spinPause = 3;
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.008;
      lastX = e.clientX;
    });
    window.addEventListener("pointerup", () => { dragging = false; });
    window.addEventListener("resize", onResize);

    lastTime = performance.now();
    renderer.setAnimationLoop(tick);
  }

  /** 別の城に切り替える */
  function loadCastle(def, stageIdx) {
    finishShow();
    buildCastle(def);
    setStage(stageIdx, false);
  }

  /** 斜め上からの見下ろし。camRise は距離に対するカメラの高さの比（低めにして背景の木立を入れる） */
  let camRise = 0.26;
  function placeCamera() {
    camera.position.set(camDist * 0.78, camLookY + camDist * camRise, camDist * 0.78);
    camera.lookAt(0, camLookY, 0);
  }

  /** 構図を直接指定する（確認・デバッグ用） */
  function setView(dist, lookY, rise) {
    camDistT = dist;
    camLookYT = lookY;
    if (rise !== undefined) camRise = rise;
  }

  /** 演出を飛ばして1枚だけ描き、画像を返す（確認・デバッグ用） */
  function snapshot(quality, rot) {
    if (rot !== undefined) rotY = rot;
    finishShow();
    camDist = camDistT;
    camLookY = camLookYT;
    root.rotation.y = rotY;
    placeCamera();
    const yaw = Math.PI / 4 - root.rotation.y;
    for (const b of billboards) b.rotation.y = yaw;
    render();
    return renderer.domElement.toDataURL("image/jpeg", quality || 0.7);
  }

  /** 普請の演出をその時点で止めて1枚描く（確認・デバッグ用）。t 秒まで進める */
  function snapshotShow(stageIdx, t, quality) {
    setStage(stageIdx - 1, false);
    setStage(stageIdx, true);
    camDist = camDistT;
    camLookY = camLookYT;
    root.rotation.y = rotY;
    placeCamera();
    for (let s = 0; s < t; s += 1 / 30) updateShow(1 / 30, s);
    render();
    const url = renderer.domElement.toDataURL("image/jpeg", quality || 0.8);
    finishShow();
    return url;
  }

  function onResize() {
    if (!container || !container.clientWidth) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
    if (composer) composer.setSize(container.clientWidth, container.clientHeight);
  }

  function setStage(idx, animate) {
    idx = Math.min(idx, stageGroups.length - 1);
    const prev = builtStage;
    finishShow();
    for (let i = 0; i <= idx; i++) stageGroups[i].group.visible = true;
    for (let i = idx + 1; i < stageGroups.length; i++) stageGroups[i].group.visible = false;
    if (animate && idx > prev && idx >= 1) startShow(idx);
    ghostLines.forEach((gl, i) => { if (gl) gl.visible = i === idx + 1; });
    builtStage = idx;
    applyLive();
    const top = stageGroups[idx].top;
    const cp = currentDef && currentDef.compound;
    const compoundR = cp && idx >= 1 ? cp.size / 2 + (cp.moatW || 0) + 2 : 0;
    camLookYT = Math.max(4.5, top * 0.46);
    camDistT = Math.max(20, top * 1.35 + 8, compoundR * 1.35);
  }

  /**
   * 出陣中の普請の進み具合を見せる。ratio は次の段階までの割合（0〜1）、null で出陣前の姿に戻す。
   * 段階そのものを上げるのは setStage（出陣中に段階を越えたら、記録の前でも上げてよい）
   */
  function setLiveRatio(ratio) {
    liveRatio = ratio == null ? null : Math.max(0, Math.min(1, ratio));
    applyLive();
  }

  function applyLive() {
    const next = builtStage + 1;
    ghostFills.forEach((f, i) => {
      if (!f) return;
      const on = liveRatio != null && i === next;
      f.visible = on;
      if (on) f.scale.y = Math.max(0.02, liveRatio);
    });
    ghostLines.forEach((gl, i) => {
      if (gl) gl.material.opacity = liveRatio != null && i === next ? 0.35 + 0.45 * liveRatio : 0.35;
    });
  }

  function tick() {
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    elapsed += dt;
    if (!dragging) {
      if (spinPause > 0) spinPause -= dt;
      else rotY += dt * 0.09;
    }
    root.rotation.y += (rotY - root.rotation.y) * 0.12;

    camDist += (camDistT - camDist) * Math.min(1, dt * 1.6);
    camLookY += (camLookYT - camLookY) * Math.min(1, dt * 1.6);
    placeCamera();

    // 写真鯱は水平方向だけカメラに正対させる
    const yaw = Math.PI / 4 - root.rotation.y;
    for (const b of billboards) b.rotation.y = yaw;

    updateShow(dt, elapsed);
    updateLiveCrew(elapsed);

    const pos = petalPts.geometry.attributes.position;
    for (let i = 0; i < petalData.length; i++) {
      const p = petalData[i];
      let y = pos.getY(i) - p.vy * dt;
      if (y < 0) y = 24 + Math.random() * 3;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(elapsed * 1.4 + p.ph) * dt * 0.7);
    }
    pos.needsUpdate = true;

    render();
  }

  function debugInfo() {
    const ndc = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100];
    };
    const topY = stageGroups[stageGroups.length - 1].top;
    return {
      castle: currentDef ? currentDef.id : null,
      camPos: camera.position.toArray().map((v) => Math.round(v * 10) / 10),
      camDist, camLookY, builtStage, ready, lowPower,
      showing: !!show,
      ao: !!composer,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      stages: stageGroups.length,
      container: [container.clientWidth, container.clientHeight],
      ndcTop: ndc(0, topY, 0),
      ndcBaseL: ndc(-10, 0, 10),
      ndcBaseR: ndc(10, 0, -10),
    };
  }

  /** 確認・デバッグ用：AO の後処理を一時的に切り替える */
  function setAO(on) {
    if (on && !composer) setupComposer(window.THREE_ADDONS || {});
    else if (!on && composer) { composer.dispose(); composer = null; }
  }

  return { init, loadCastle, setStage, setLiveRatio, setView, snapshot, snapshotShow, onResize, debugInfo, setAO };
})();
