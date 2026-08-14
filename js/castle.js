"use strict";

/**
 * 3Dシーン管理。CASTLES の定義を受け取り、段階建設できる城を組み立てる。
 * 部材の生成は castle-parts.js に分離。
 */
const Castle3D = (() => {
  let scene, camera, renderer, container;
  let root, castleHolder;
  let stageGroups = [], ghostLines = [], builtStage = -1, anims = [];
  let petalPts, petalData = [];
  let rotY = 0.72, dragging = false, lastX = 0, spinPause = 0;
  let clock, MAT, currentDef = null;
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
    anims = [];
    billboards = [];
    builtStage = -1;
  }

  /** 桜の木 */
  function makeTree() {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 3.4, 6), MAT.trunk);
    trunk.position.y = 1.7;
    trunk.castShadow = true;
    tree.add(trunk);
    for (let i = 0; i < 4; i++) {
      const r = 1.7 + Math.random() * 1.1;
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 8), MAT.sakura);
      s.position.set((Math.random() - 0.5) * 2.4, 3.6 + Math.random() * 1.6, (Math.random() - 0.5) * 2.4);
      s.castShadow = true;
      tree.add(s);
    }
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

    // 外周石垣（南面は大手門の分を開ける）
    const mkWall = (len, x, z, rotY) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, cp.wallH, wallT), MAT.stoneWall);
      wall.position.set(x, cp.wallH / 2, z);
      wall.rotation.y = rotY;
      wall.castShadow = true;
      wall.receiveShadow = true;
      g.add(wall);
      // 土塀（白い塀と瓦の笠木）
      const dobei = new THREE.Mesh(new THREE.BoxGeometry(len, 0.72, 0.5), MAT.wallWhite);
      dobei.position.set(x, cp.wallH + 0.36, z);
      dobei.rotation.y = rotY;
      dobei.castShadow = true;
      g.add(dobei);
      const kasagi = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.9), MAT.dark);
      kasagi.position.set(x, cp.wallH + 0.76, z);
      kasagi.rotation.y = rotY;
      g.add(kasagi);
    };
    const L = cp.size + wallT;
    mkWall(L, 0, -R, 0);
    mkWall(L, R, 0, Math.PI / 2);
    mkWall(L, -R, 0, Math.PI / 2);
    const seg = (L - gateW) / 2;
    mkWall(seg, -(gateW / 2 + seg / 2), R, 0);
    mkWall(seg, gateW / 2 + seg / 2, R, 0);

    // 大手門（櫓門：石の袖・木の門扉・上に渡櫓）
    const gate = new THREE.Group();
    [-1, 1].forEach((s) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.7, cp.wallH + 0.7, wallT + 0.4), MAT.stoneWall);
      pier.position.set(s * (gateW / 2 + 0.85), (cp.wallH + 0.7) / 2, 0);
      pier.castShadow = true;
      gate.add(pier);
    });
    const doorH = Math.max(2.1, cp.wallH * 0.9);
    const door = new THREE.Mesh(new THREE.BoxGeometry(gateW, doorH, 0.5), MAT.wood);
    door.position.set(0, doorH / 2, 0);
    gate.add(door);
    const towerY = cp.wallH + 0.7;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(gateW + 3.4, 1.5, wallT + 1.2), MAT.wall);
    tower.position.set(0, towerY + 0.75, 0);
    tower.castShadow = true;
    gate.add(tower);
    const gRoof = P.makeTopRoof(Math.max(wallT + 3.2, 5.4), 0.8, MAT);
    gRoof.scale.x = (gateW + 5) / Math.max(wallT + 3.2, 5.4);
    gRoof.position.y = towerY + 1.5;
    gate.add(gRoof);
    gate.position.set(0, 0, R);
    g.add(gate);

    // 隅櫓
    const corners = [[1, -1], [-1, -1], [1, 1], [-1, 1]].slice(0, cp.yagura || 0);
    corners.forEach(([sx, sz]) => {
      const y = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, cp.wallH, 4.2), MAT.stoneWall);
      base.position.y = cp.wallH / 2;
      base.castShadow = true;
      y.add(base);
      const walls = P.makeWalls(3.2, 2.0, MAT, def.wall, def.pureWhite);
      walls.position.y = cp.wallH;
      y.add(walls);
      const roof = P.makeTopRoof(4.4, 0.85, MAT);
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
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, mW + 1.6), MAT.plaza);
      bridge.position.set(0, 0.05, R + wallT / 2 + mW / 2);
      g.add(bridge);
    }
    return g;
  }

  function buildCastle(def) {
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
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(plazaSize, 0.24, plazaSize), MAT.plaza);
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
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
    g1.add(P.curvedFrustum(st.wb, st.wt, st.h, MAT.stone, st.curve));
    const compound = buildCompound(def);
    if (compound) g1.add(compound);
    stageGroups.push({ group: g1, y: 0, top: st.h + 1, ghostW: st.wb, ghostH: st.h });
    let cursorY = st.h;

    // 各重
    def.tiers.forEach((tier, i) => {
      const next = i + 1 < def.tiers.length ? def.tiers[i + 1] : def.top;
      const g = new THREE.Group();
      g.add(P.makeWalls(tier.w, tier.h, MAT, def.wall, def.pureWhite));
      const roof = P.makeRoof(tier.over, next.w * 1.04, 0.95, MAT);
      roof.position.y = tier.h - 0.12;
      g.add(roof);
      P.addHafu(g, tier.hafu, tier.w, tier.over, tier.h - 0.12, MAT);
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
    const topRoof = P.makeTopRoof(t.over, topRoofH, MAT);
    topRoof.position.y = t.h - 0.12;
    gt.add(topRoof);
    P.addHafu(gt, t.hafu, t.w, t.over, t.h - 0.12, MAT);
    // 鯱：頭を内に、尾を外の天へ（flip=true が -x 向き）
    const ridgeY = t.h - 0.12 + topRoofH + 0.24;
    const sc = def.shachiScale || 1;
    const s1 = P.makeShachi(true, sc, MAT); s1.position.set(-0.92, ridgeY, 0);
    const s2 = P.makeShachi(false, sc, MAT); s2.position.set(0.92, ridgeY, 0);
    gt.add(s1, s2);
    if (def.annex) {
      const ax = def.annex;
      const annex = new THREE.Group();
      annex.add(P.frustum(ax.w + 1.6, ax.w + 0.6, 1.1, MAT.stone));
      const walls = P.makeWalls(ax.w, ax.h, MAT, def.wall, def.pureWhite);
      walls.position.y = 1.1;
      annex.add(walls);
      if (ax.balcony) {
        const b = P.makeBalcony(ax.w, MAT);
        b.position.y = 1.12;
        annex.add(b);
      }
      const aroof = P.makeTopRoof(ax.over, 1.0, MAT);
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
      } else {
        ghostLines.push(null);
      }
    });

    // 写真鯱のビルボード（Y軸のみカメラへ向ける）を収集
    billboards = [];
    castleHolder.traverse((o) => {
      if (o.userData.billboardY) billboards.push(o);
    });
  }

  // ---------- 環境（一度だけ生成） ----------
  function buildEnvironment() {
    const grassMap = CastleParts.grassTexture();
    grassMap.wrapS = grassMap.wrapT = THREE.RepeatWrapping;
    grassMap.repeat.set(9, 9);
    const grass = new THREE.Mesh(
      new THREE.CircleGeometry(70, 40),
      new THREE.MeshStandardMaterial({ map: grassMap, roughness: 1 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    scene.add(grass);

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
      map: CastleParts.petalSprite(), size: 0.55, transparent: true, depthWrite: false,
    }));
    scene.add(petalPts);
  }

  // ---------- 公開API ----------
  function init(el, def, stageIdx) {
    container = el;
    scene = new THREE.Scene();
    scene.background = CastleParts.skyTexture();
    scene.fog = new THREE.Fog(0xe6d8bf, 75, 170);

    camera = new THREE.PerspectiveCamera(38, el.clientWidth / el.clientHeight, 0.1, 300);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement);

    // 環境反射（金鯱や瓦の艶に効く）
    CastleParts.setup(renderer);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(CastleParts.envTexture()).texture;
    pmrem.dispose();

    const sun = new THREE.DirectionalLight(0xfff0d8, 1.15);
    sun.position.set(32, 42, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.camera.left = -25; sun.shadow.camera.right = 25;
    sun.shadow.camera.top = 35; sun.shadow.camera.bottom = -10;
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xcfe0f0, 0x6b6152, 0.55));

    root = new THREE.Group();
    root.rotation.y = rotY;
    scene.add(root);
    castleHolder = new THREE.Group();
    root.add(castleHolder);

    buildEnvironment();
    buildCastle(def);
    setStage(stageIdx, false);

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

    clock = new THREE.Clock();
    renderer.setAnimationLoop(tick);
  }

  /** 別の城に切り替える */
  function loadCastle(def, stageIdx) {
    buildCastle(def);
    setStage(stageIdx, false);
  }

  /** 構図を直接指定する（確認・デバッグ用） */
  function setView(dist, lookY) {
    camDistT = dist;
    camLookYT = lookY;
  }

  /** タブ非表示でも1枚だけ描画して画像を返す（確認・デバッグ用） */
  function snapshot(quality, rot) {
    if (rot !== undefined) rotY = rot;
    camDist = camDistT;
    camLookY = camLookYT;
    root.rotation.y = rotY;
    camera.position.set(camDist * 0.78, camLookY + camDist * 0.34, camDist * 0.78);
    camera.lookAt(0, camLookY, 0);
    const yaw = Math.PI / 4 - root.rotation.y;
    for (const b of billboards) b.rotation.y = yaw;
    for (const a of anims) { a.obj.scale.set(1, 1, 1); }
    anims = [];
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/jpeg", quality || 0.7);
  }

  function onResize() {
    if (!container) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  }

  function setStage(idx, animate) {
    idx = Math.min(idx, stageGroups.length - 1);
    for (let i = 0; i <= idx; i++) {
      const s = stageGroups[i];
      if (!s.group.visible) {
        s.group.visible = true;
        if (animate && i === idx) {
          s.group.scale.set(0.01, 0.01, 0.01);
          anims.push({ obj: s.group, t: 0, dur: 1.1 });
        }
      }
    }
    for (let i = idx + 1; i < stageGroups.length; i++) stageGroups[i].group.visible = false;
    ghostLines.forEach((gl, i) => { if (gl) gl.visible = i === idx + 1; });
    builtStage = idx;
    const top = stageGroups[idx].top;
    const cp = currentDef && currentDef.compound;
    const compoundR = cp && idx >= 1 ? cp.size / 2 + (cp.moatW || 0) + 2 : 0;
    camLookYT = Math.max(4.5, top * 0.46);
    camDistT = Math.max(20, top * 1.35 + 8, compoundR * 1.35);
  }

  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!dragging) {
      if (spinPause > 0) spinPause -= dt;
      else rotY += dt * 0.09;
    }
    root.rotation.y += (rotY - root.rotation.y) * 0.12;

    camDist += (camDistT - camDist) * Math.min(1, dt * 1.6);
    camLookY += (camLookYT - camLookY) * Math.min(1, dt * 1.6);
    camera.position.set(camDist * 0.78, camLookY + camDist * 0.34, camDist * 0.78);
    camera.lookAt(0, camLookY, 0);

    // 写真鯱は水平方向だけカメラに正対させる
    const yaw = Math.PI / 4 - root.rotation.y;
    for (const b of billboards) b.rotation.y = yaw;

    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      a.t += dt / a.dur;
      const k = a.t >= 1 ? 1 : 1 - Math.pow(1 - a.t, 3);
      a.obj.scale.set(0.35 + 0.65 * k, k, 0.35 + 0.65 * k);
      if (a.t >= 1) { a.obj.scale.set(1, 1, 1); anims.splice(i, 1); }
    }

    const t = clock.elapsedTime;
    const pos = petalPts.geometry.attributes.position;
    for (let i = 0; i < petalData.length; i++) {
      const p = petalData[i];
      let y = pos.getY(i) - p.vy * dt;
      if (y < 0) y = 24 + Math.random() * 3;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(t * 1.4 + p.ph) * dt * 0.7);
    }
    pos.needsUpdate = true;

    renderer.render(scene, camera);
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
      camDist, camLookY, builtStage,
      stages: stageGroups.length,
      container: [container.clientWidth, container.clientHeight],
      ndcTop: ndc(0, topY, 0),
      ndcBaseL: ndc(-10, 0, 10),
      ndcBaseR: ndc(10, 0, -10),
    };
  }

  return { init, loadCastle, setStage, setView, snapshot, onResize, debugInfo };
})();
