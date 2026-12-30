import { defineModule, useEffect, useRef, useState } from '@echox/plugin';

/**
 * 霓虹疾跑 3D（Neon Rush）—— 全程 TypeScript + Three.js（内联内置 three.min.js，全局 THREE）
 * - 3 车道跑酷：点屏幕左 / 右变道，点中间（或上滑 / 空格）跳跃；也支持键盘 ← → ↑
 * - 橙色矮栏可跳过，粉色高墙必须换道；金色能量块 +25 分
 * - 账号：echox.authorize() 走 APP 一键授权，昵称显示在 HUD，最高分按账号存本机
 * - 在模块工坊「插件信息」里勾选「内置 Three.js」才会在编译时内联 THREE（模板已自动带上）
 */

type GameUser = { id: number; nickname: string; username: string; avatar?: string; vip_level?: number };
type Screen = 'menu' | 'playing' | 'over';
type RunResult = { score: number; coins: number; dist: number };

const USER_KEY = 'echox.neonrush.user.v2';
const BEST_KEY = (uid: number | null) => 'echox.neonrush.best.' + (uid == null ? 'guest' : 'u' + uid);
const LANES = [-2.25, 0, 2.25];
const BASE_Y = 0.62;
const START_SPEED = 15;
const MAX_SPEED = 38;

function loadUser(): GameUser | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw);
    return u && typeof u.id === 'number' ? (u as GameUser) : null;
  } catch (e) {
    return null;
  }
}

function saveUser(u: GameUser | null) {
  try {
    if (u) window.localStorage.setItem(USER_KEY, JSON.stringify(u));
    else window.localStorage.removeItem(USER_KEY);
  } catch (e) {
    // 忽略存储异常
  }
}

function readBest(u: GameUser | null): number {
  try {
    const raw = window.localStorage.getItem(BEST_KEY(u ? u.id : null));
    const v = raw ? parseInt(raw, 10) : 0;
    return isFinite(v) && v > 0 ? v : 0;
  } catch (e) {
    return 0;
  }
}

function writeBest(u: GameUser | null, score: number) {
  try {
    window.localStorage.setItem(BEST_KEY(u ? u.id : null), String(score));
  } catch (e) {
    // 忽略存储异常
  }
}

type EngineCallbacks = {
  hud: (score: number, coins: number) => void;
  over: (res: { score: number; coins: number; dist: number }) => void;
};

function createEngine(stage: HTMLElement) {
  const cb: EngineCallbacks = {
    hud: function () {},
    over: function () {},
  };

  const getW = () => stage.clientWidth || window.innerWidth || 390;
  const getH = () => stage.clientHeight || window.innerHeight || 844;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060916);
  scene.fog = new THREE.Fog(0x060916, 26, 88);

  const camera = new THREE.PerspectiveCamera(62, getW() / Math.max(1, getH()), 0.1, 240);
  camera.position.set(0, 5.3, 8.4);
  camera.lookAt(0, 1.4, -10);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(getW(), getH());
  if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.domElement.className = 'nr-canvas';
  stage.appendChild(renderer.domElement);

  // ---------------- 灯光 ----------------
  const hemi = new THREE.HemisphereLight(0x9db4ff, 0x0a0a1e, 0.95);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 0.85);
  key.position.set(5, 14, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff4fa3, 0.55);
  rim.position.set(-7, 5, -12);
  scene.add(rim);

  // ---------------- 地面 / 网格 / 护栏 / 远景 ----------------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 190),
    new THREE.MeshStandardMaterial({ color: 0x070c22, roughness: 0.88, metalness: 0.16 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -74);
  scene.add(ground);

  const grid = new THREE.GridHelper(160, 80, 0x818cf8, 0x3730a3);
  grid.position.set(0, 0.012, -60);
  const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
  gridMats.forEach(function (m: any) {
    m.transparent = true;
    m.opacity = 0.72;
  });
  scene.add(grid);

  const railMat = new THREE.MeshStandardMaterial({
    color: 0x7c3aed,
    emissive: 0x6d28d9,
    emissiveIntensity: 0.9,
    roughness: 0.4,
    metalness: 0.3,
  });
  const railGeo = new THREE.BoxGeometry(0.1, 0.14, 170);
  const railL = new THREE.Mesh(railGeo, railMat);
  railL.position.set(-3.75, 0.09, -70);
  const railR = new THREE.Mesh(railGeo, railMat);
  railR.position.set(3.75, 0.09, -70);
  scene.add(railL);
  scene.add(railR);

  // 两侧霓虹柱（固定装饰，增加纵深）
  const pillarMatA = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 });
  const pillarMatB = new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.5 });
  const pillarGeo = new THREE.BoxGeometry(0.12, 3.4, 0.12);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const p = new THREE.Mesh(pillarGeo, side < 0 ? pillarMatA : pillarMatB);
    p.position.set(side * (5.2 + (i % 3) * 1.4), 1.7 + (i % 4) * 0.5, 6 - i * 9);
    scene.add(p);
  }

  // 远景落日
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(17, 48),
    new THREE.MeshBasicMaterial({ color: 0xff5fa2, transparent: true, opacity: 0.22, fog: false }),
  );
  sun.position.set(0, 9, -128);
  scene.add(sun);

  // 星空
  const starPos = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 110;
    starPos[i * 3 + 1] = 10 + Math.random() * 40;
    starPos[i * 3 + 2] = -20 - Math.random() * 110;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xc7d2fe, size: 0.24, transparent: true, opacity: 0.75, fog: false }),
  );
  scene.add(stars);

  // ---------------- 玩家 ----------------
  const player = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(0.82, 0.82, 0.82);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0891b2,
    emissiveIntensity: 1.15,
    roughness: 0.32,
    metalness: 0.35,
  });
  const cube = new THREE.Mesh(bodyGeo, bodyMat);
  player.add(cube);
  const edgeGeo = new THREE.EdgesGeometry(bodyGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xcffafe });
  const edges = new THREE.LineSegments(edgeGeo, edgeMat);
  edges.scale.setScalar(1.02);
  player.add(edges);
  // 尾焰：后面一小块发光片
  const flame = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.2, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x99f6ff, transparent: true, opacity: 0.85 }),
  );
  flame.position.set(0, 0, 0.47);
  player.add(flame);
  player.position.set(0, BASE_Y, 0);
  scene.add(player);

  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 24),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.22 }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.02, 0);
  scene.add(blob);

  // ---------------- 障碍物 / 能量块（共享几何与材质） ----------------
  const barGeo = new THREE.BoxGeometry(1.9, 0.62, 0.55);
  const barMat = new THREE.MeshStandardMaterial({
    color: 0xff9f1c,
    emissive: 0xff7300,
    emissiveIntensity: 0.95,
    roughness: 0.35,
    metalness: 0.25,
  });
  const wallGeo = new THREE.BoxGeometry(1.9, 2.5, 0.7);
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xff2d7a,
    emissive: 0xc9185f,
    emissiveIntensity: 0.9,
    roughness: 0.4,
    metalness: 0.2,
  });
  const coinGeo = new THREE.OctahedronGeometry(0.36, 0);
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xffb703,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.55,
  });

  type Item = { mesh: any; kind: 'bar' | 'wall' | 'coin'; lane: number };
  const items: Item[] = [];

  function removeItem(item: Item) {
    scene.remove(item.mesh);
    const idx = items.indexOf(item);
    if (idx >= 0) items.splice(idx, 1);
  }

  function clearItems() {
    for (let i = items.length - 1; i >= 0; i--) {
      scene.remove(items[i].mesh);
    }
    items.length = 0;
  }

  function addItem(kind: 'bar' | 'wall' | 'coin', lane: number, z: number) {
    let mesh: any;
    if (kind === 'bar') {
      mesh = new THREE.Mesh(barGeo, barMat);
      mesh.position.set(LANES[lane], 0.31, z);
    } else if (kind === 'wall') {
      mesh = new THREE.Mesh(wallGeo, wallMat);
      mesh.position.set(LANES[lane], 1.25, z);
    } else {
      mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.position.set(LANES[lane], 1.05, z);
      mesh.rotation.x = 0.35;
    }
    scene.add(mesh);
    items.push({ mesh: mesh, kind: kind, lane: lane });
  }

  // ---------------- 游戏状态 ----------------
  const st = {
    running: false,
    lane: 1,
    x: 0,
    yOff: 0,
    vy: 0,
    speed: START_SPEED,
    dist: 0,
    coins: 0,
    spawnIn: 13,
    lastHud: 0,
    lastScore: -1,
    lastCoins: -1,
    shake: 0,
  };

  function scoreNow() {
    return Math.floor(st.dist) + st.coins * 25;
  }

  function spawnPattern() {
    const roll = Math.random();
    if (roll < 0.28) {
      // 一串能量块
      const lane = Math.floor(Math.random() * 3);
      const count = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) addItem('coin', lane, -72 - i * 2.1);
      return;
    }
    if (roll < 0.48 && st.dist > 260) {
      // 两堵墙封两路，留一条空道
      const free = Math.floor(Math.random() * 3);
      for (let l = 0; l < 3; l++) {
        if (l !== free) addItem('wall', l, -72);
      }
      return;
    }
    const lane = Math.floor(Math.random() * 3);
    const kind = Math.random() < 0.48 ? 'bar' : 'wall';
    addItem(kind, lane, -72);
  }

  function input(kind: 'left' | 'right' | 'jump') {
    if (!st.running) return;
    if (kind === 'left') {
      if (st.lane > 0) st.lane -= 1;
    } else if (kind === 'right') {
      if (st.lane < 2) st.lane += 1;
    } else if (st.yOff <= 0.02) {
      st.vy = 8.6;
    }
  }

  function start() {
    clearItems();
    st.running = true;
    st.lane = 1;
    st.x = 0;
    st.yOff = 0;
    st.vy = 0;
    st.speed = START_SPEED;
    st.dist = 0;
    st.coins = 0;
    st.spawnIn = 13;
    st.lastHud = 0;
    st.lastScore = -1;
    st.lastCoins = -1;
    st.shake = 0;
    player.position.set(0, BASE_Y, 0);
    player.rotation.set(0, 0, 0);
  }

  function stop() {
    st.running = false;
  }

  function endRun() {
    if (!st.running) return;
    st.running = false;
    st.shake = 0.32;
    cb.over({ score: scoreNow(), coins: st.coins, dist: Math.floor(st.dist) });
  }

  // ---------------- 输入（指针 / 键盘） ----------------
  let downX = 0;
  let downY = 0;
  let downT = 0;
  let tracking = false;

  function onDown(e: PointerEvent) {
    tracking = true;
    downX = e.clientX;
    downY = e.clientY;
    downT = performance.now();
  }

  function onUp(e: PointerEvent) {
    if (!tracking) return;
    tracking = false;
    if (!st.running) return;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    const dur = performance.now() - downT;
    if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      input(dx < 0 ? 'left' : 'right');
      return;
    }
    if (dur > 520) return;
    if (Math.abs(dx) < 16 && Math.abs(dy) < 16) {
      const w = stage.clientWidth || window.innerWidth;
      const x = e.clientX - (stage.getBoundingClientRect().left || 0);
      if (x < w * 0.36) input('left');
      else if (x > w * 0.64) input('right');
      else input('jump');
    }
  }

  function onKey(e: KeyboardEvent) {
    if (!st.running) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input('left');
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input('right');
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') {
      input('jump');
      e.preventDefault();
    }
  }

  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);

  function onResize() {
    const w = getW();
    const h = Math.max(1, getH());
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);

  // ---------------- 主循环 ----------------
  let raf = 0;
  let last = performance.now();
  let disposed = false;

  function frame(now: number) {
    if (disposed) return;
    raf = window.requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (!isFinite(dt) || dt <= 0) dt = 0.016;
    if (dt > 0.05) dt = 0.05;

    const speed = st.running ? st.speed : 5.5;

    // 网格滚动
    grid.position.z += speed * dt;
    if (grid.position.z > -58) grid.position.z -= 2;

    if (st.running) {
      st.dist += speed * dt;
      st.speed = Math.min(MAX_SPEED, START_SPEED + st.dist * 0.0062);

      // 变道插值
      const targetX = LANES[st.lane];
      st.x += (targetX - st.x) * Math.min(1, dt * 13);
      const tilt = Math.max(-0.5, Math.min(0.5, (targetX - st.x) * 0.34));

      // 跳跃
      if (st.yOff > 0 || st.vy > 0) {
        st.vy -= 24 * dt;
        st.yOff += st.vy * dt;
        if (st.yOff <= 0) {
          st.yOff = 0;
          st.vy = 0;
        }
      }

      // 生成
      st.spawnIn -= speed * dt;
      if (st.spawnIn <= 0) {
        spawnPattern();
        st.spawnIn = speed * (0.56 + Math.random() * 0.36);
      }

      // 障碍推进 + 碰撞
      const py = BASE_Y + st.yOff;
      let i = items.length - 1;
      for (; i >= 0; i--) {
        const item = items[i];
        item.mesh.position.z += speed * dt;
        if (item.kind === 'coin') item.mesh.rotation.y += dt * 4.2;
        if (item.mesh.position.z > 10) {
          removeItem(item);
          continue;
        }
        if (Math.abs(item.mesh.position.z) < 0.64 && Math.abs(item.mesh.position.x - st.x) < 1.02) {
          if (item.kind === 'coin') {
            removeItem(item);
            st.coins += 1;
          } else if (item.kind === 'bar') {
            // 矮栏：跳起来（脚底高于栏顶）就能过
            if (py - 0.41 < 0.5) {
              endRun();
              break;
            }
          } else {
            endRun();
            break;
          }
        }
      }

      player.position.x = st.x;
      player.position.y = py + Math.sin(now * 0.012) * 0.02;
      player.rotation.z = -tilt;
      player.rotation.x = Math.min(0.3, st.vy * 0.03);
      flame.scale.set(1 + Math.sin(now * 0.03) * 0.18, 1, 1);

      blob.position.x = st.x;
      const shrink = Math.max(0.45, 1 - st.yOff * 0.38);
      blob.scale.set(shrink, shrink, 1);
      (blob.material as any).opacity = 0.22 * shrink;

      if (now - st.lastHud > 85 && (st.lastScore !== scoreNow() || st.lastCoins !== st.coins)) {
        st.lastHud = now;
        st.lastScore = scoreNow();
        st.lastCoins = st.coins;
        cb.hud(scoreNow(), st.coins);
      }

      camera.position.x = st.x * 0.55;
      camera.lookAt(st.x * 0.32, 1.5, -12);
    } else {
      // 菜单 / 结算时的待机动画
      st.x += (0 - st.x) * Math.min(1, dt * 4);
      player.position.x = st.x + Math.sin(now * 0.0016) * 0.35;
      player.position.y = BASE_Y + 0.08 + Math.sin(now * 0.0024) * 0.1;
      player.rotation.y += dt * 0.55;
      player.rotation.z = Math.sin(now * 0.0018) * 0.12;
      player.rotation.x = 0;
      blob.position.x = player.position.x;
      camera.position.x += (0 - camera.position.x) * Math.min(1, dt * 3);
      camera.lookAt(0, 1.4, -10);
    }

    // 撞击抖动
    if (st.shake > 0) {
      st.shake = Math.max(0, st.shake - dt);
      const amp = st.shake * 0.55;
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y = 5.3 + (Math.random() - 0.5) * amp;
    } else {
      camera.position.y += (5.3 - camera.position.y) * Math.min(1, dt * 6);
    }

    stars.rotation.y += dt * 0.012;
    renderer.render(scene, camera);
  }

  raf = window.requestAnimationFrame(frame);

  return {
    setCallbacks: function (next: Partial<EngineCallbacks>) {
      if (next.hud) cb.hud = next.hud;
      if (next.over) cb.over = next.over;
    },
    start: start,
    stop: stop,
    input: input,
    dispose: function () {
      disposed = true;
      window.cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      clearItems();
      try {
        renderer.dispose();
        if (renderer.domElement && renderer.domElement.parentNode === stage) stage.removeChild(renderer.domElement);
      } catch (e) {
        // 忽略
      }
    },
  };
}

type Engine = ReturnType<typeof createEngine>;

export default defineModule({
  name: '霓虹疾跑 3D',
  css: `
    .nr-root { position: fixed; inset: 0; overflow: hidden; background: #060916; color: #e5e7eb; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; touch-action: none; user-select: none; -webkit-user-select: none; }
    .nr-stage { position: absolute; inset: 0; touch-action: none; }
    .nr-canvas { display: block; width: 100%; height: 100%; }

    .nr-hud { position: absolute; left: 0; right: 0; top: 0; padding: 14px 16px 0; display: flex; align-items: flex-start; justify-content: space-between; pointer-events: none; z-index: 3; }
    .nr-score-card { background: rgba(9, 13, 34, .62); border: 1px solid rgba(103, 232, 249, .28); border-radius: 14px; padding: 7px 13px; backdrop-filter: blur(8px); }
    .nr-score-label { font-size: 10px; letter-spacing: 1.5px; color: #7dd3fc; font-weight: 700; }
    .nr-score-val { font-size: 26px; font-weight: 800; line-height: 1.1; color: #f0f9ff; font-variant-numeric: tabular-nums; text-shadow: 0 0 14px rgba(56, 189, 248, .55); }
    .nr-right-hud { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .nr-coin-card { display: flex; align-items: center; gap: 6px; background: rgba(9, 13, 34, .62); border: 1px solid rgba(253, 224, 71, .35); border-radius: 999px; padding: 5px 12px; font-size: 13px; font-weight: 800; color: #fde68a; backdrop-filter: blur(8px); }
    .nr-coin-dot { width: 10px; height: 10px; border-radius: 3px; transform: rotate(45deg); background: #fbbf24; box-shadow: 0 0 10px rgba(251, 191, 36, .8); }
    .nr-user-chip { display: flex; align-items: center; gap: 6px; background: rgba(9, 13, 34, .58); border: 1px solid rgba(167, 139, 250, .35); border-radius: 999px; padding: 4px 10px 4px 5px; font-size: 11.5px; color: #ddd6fe; backdrop-filter: blur(8px); }
    .nr-avatar { width: 20px; height: 20px; border-radius: 50%; background: linear-gradient(135deg, #8b5cf6, #22d3ee); color: #fff; font-size: 11px; font-weight: 800; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .nr-avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .nr-hint { position: absolute; left: 0; right: 0; bottom: 18px; text-align: center; font-size: 11px; color: rgba(226, 232, 240, .62); letter-spacing: .4px; pointer-events: none; z-index: 3; }

    .nr-overlay { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 26px 20px; background: radial-gradient(circle at 50% 28%, rgba(76, 29, 149, .42), rgba(6, 9, 22, .88) 62%); backdrop-filter: blur(3px); overflow-y: auto; }
    .nr-kicker { font-size: 11px; letter-spacing: 4px; font-weight: 800; color: #67e8f9; margin-bottom: 6px; }
    .nr-title { margin: 0; font-size: 38px; line-height: 1.08; font-weight: 900; letter-spacing: -1px; text-align: center; color: #fff; text-shadow: 0 0 22px rgba(236, 72, 153, .65), 0 0 46px rgba(56, 189, 248, .35); }
    .nr-title-sub { font-size: 12px; letter-spacing: 3px; color: #f0abfc; font-weight: 700; margin-top: 4px; }
    .nr-desc { margin: 12px 0 0; font-size: 12.5px; line-height: 1.7; color: #c7d2fe; text-align: center; max-width: 300px; }

    .nr-best { margin-top: 16px; display: flex; gap: 10px; }
    .nr-stat { min-width: 96px; background: rgba(15, 23, 55, .72); border: 1px solid rgba(99, 102, 241, .35); border-radius: 14px; padding: 9px 14px; text-align: center; }
    .nr-stat-label { font-size: 10px; letter-spacing: 1.4px; color: #a5b4fc; font-weight: 700; }
    .nr-stat-val { font-size: 22px; font-weight: 800; color: #fff; line-height: 1.15; font-variant-numeric: tabular-nums; }
    .nr-stat.new { border-color: rgba(250, 204, 21, .6); box-shadow: 0 0 18px rgba(250, 204, 21, .22); }
    .nr-new-tag { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: #facc15; color: #422006; font-size: 9px; font-weight: 800; vertical-align: middle; }

    .nr-account { margin-top: 16px; width: 100%; max-width: 300px; display: flex; flex-direction: column; gap: 8px; }
    .nr-account-card { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 14px; background: rgba(15, 23, 55, .72); border: 1px solid rgba(139, 92, 246, .4); }
    .nr-account-avatar { width: 34px; height: 34px; border-radius: 50%; background: linear-gradient(135deg, #8b5cf6, #22d3ee); color: #fff; font-size: 15px; font-weight: 800; display: flex; align-items: center; justify-content: center; flex: 0 0 auto; overflow: hidden; }
    .nr-account-avatar .nr-avatar-img { border-radius: 50%; }
    .nr-account-info { flex: 1; min-width: 0; }
    .nr-account-name { font-size: 13px; font-weight: 700; color: #f5f3ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .nr-account-sub { font-size: 10.5px; color: #a5b4fc; margin-top: 1px; }
    .nr-account-out { border: 0; background: transparent; color: #c4b5fd; font-size: 11.5px; font-weight: 700; padding: 6px 8px; border-radius: 8px; }
    .nr-account-out:active { background: rgba(139, 92, 246, .2); }

    .nr-btn { height: 48px; padding: 0 22px; border: 0; border-radius: 14px; font-size: 14.5px; font-weight: 800; letter-spacing: .3px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: transform .12s ease, opacity .15s ease; }
    .nr-btn:active { transform: scale(.96); opacity: .88; }
    .nr-btn-main { margin-top: 18px; min-width: 230px; color: #06121f; background: linear-gradient(135deg, #67e8f9 0%, #38bdf8 45%, #c084fc 100%); box-shadow: 0 10px 28px rgba(56, 189, 248, .38); font-size: 16px; }
    .nr-btn-auth { width: 100%; color: #fff; background: linear-gradient(135deg, #7c3aed, #db2777); box-shadow: 0 8px 22px rgba(124, 58, 237, .36); }
    .nr-btn-ghost { width: 100%; height: 42px; font-size: 13px; color: #dbeafe; background: rgba(30, 41, 90, .6); border: 1px solid rgba(148, 163, 184, .35); }
    .nr-auth-hint { font-size: 11px; line-height: 1.55; color: #94a3b8; text-align: center; }

    .nr-over-top { margin-top: 4px; font-size: 13px; letter-spacing: 2px; color: #fca5a5; font-weight: 800; }
    .nr-over-title { margin: 4px 0 0; font-size: 30px; font-weight: 900; color: #fff; text-shadow: 0 0 18px rgba(244, 63, 94, .5); }
    .nr-over-actions { margin-top: 18px; width: 100%; max-width: 300px; display: flex; flex-direction: column; gap: 10px; }
    .nr-over-actions .nr-btn-main { margin-top: 0; width: 100%; min-width: 0; }

    .nr-fade { animation: nr-rise .28s ease both; }
    @keyframes nr-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  `,

  render() {
    const [screen, setScreen] = useState<Screen>('menu');
    const [hud, setHud] = useState({ score: 0, coins: 0 });
    const [best, setBest] = useState<number>(() => readBest(loadUser()));
    const [user, setUser] = useState<GameUser | null>(() => loadUser());
    const [authBusy, setAuthBusy] = useState(false);
    const [lastRun, setLastRun] = useState({ score: 0, coins: 0, newBest: false });
    // 头像加载失败（过期链接 / 非图片）时回退显示昵称首字
    const [avatarFailed, setAvatarFailed] = useState('');

    const gameRef = useRef<Engine | null>(null);
    const userRef = useRef<GameUser | null>(user);
    const screenRef = useRef<Screen>(screen);
    const overRef = useRef<(res: RunResult) => void>(function () {});
    const startRef = useRef<() => void>(function () {});

    userRef.current = user;
    screenRef.current = screen;

    function startGame() {
      setLastRun({ score: 0, coins: 0, newBest: false });
      setHud({ score: 0, coins: 0 });
      setScreen('playing');
      if (gameRef.current) gameRef.current.start();
    }

    function backToMenu() {
      if (gameRef.current) gameRef.current.stop();
      setBest(readBest(userRef.current));
      setScreen('menu');
    }

    function handleOver(res: RunResult) {
      const u = userRef.current;
      const prev = readBest(u);
      const isNew = res.score > prev;
      if (isNew) writeBest(u, res.score);
      setBest(Math.max(prev, res.score));
      setLastRun({ score: res.score, coins: res.coins, newBest: isNew && res.score > 0 });
      setScreen('over');
      if (isNew && res.score > 0) echox.toast('新纪录！' + res.score + ' 分');
    }

    overRef.current = handleOver;
    startRef.current = startGame;

    function authorize() {
      if (authBusy) return;
      setAuthBusy(true);
      echox
        .authorize({ reason: '保存你的昵称与最高分' })
        .then(function (res: any) {
          setAuthBusy(false);
          if (res && res.ok && res.user) {
            const u = res.user as GameUser;
            // 把游客最高分同步给账号（取高的那个）
            const guestBest = readBest(null);
            if (guestBest > readBest(u)) writeBest(u, guestBest);
            saveUser(u);
            setUser(u);
            setBest(readBest(u));
            echox.toast('已授权登录：' + (u.nickname || u.username));
          } else {
            const err = res && res.error;
            const msg = err === 'not_logged_in' ? '请先在 APP 登录账号，再回来授权' : (res && res.message) || '未完成授权';
            echox.toast(msg);
          }
        })
        .catch(function () {
          setAuthBusy(false);
          echox.toast('授权失败，请重试');
        });
    }

    function logout() {
      saveUser(null);
      setUser(null);
      setBest(readBest(null));
      echox.toast('已退出账号');
    }

    useEffect(function () {
      const stage = document.getElementById('nr-stage');
      if (!stage) return;
      const engine = createEngine(stage);
      gameRef.current = engine;
      engine.setCallbacks({
        hud: function (score: number, coins: number) {
          setHud({ score: score, coins: coins });
        },
        over: function (res: RunResult) {
          overRef.current(res);
        },
      });
      const onKey = function (e: KeyboardEvent) {
        if (e.key === 'Enter' && screenRef.current !== 'playing') {
          e.preventDefault();
          startRef.current();
        }
      };
      window.addEventListener('keydown', onKey);
      return function () {
        window.removeEventListener('keydown', onKey);
        engine.dispose();
        gameRef.current = null;
      };
    }, []);

    const avatarText = user ? (user.nickname || user.username || '?').slice(0, 1).toUpperCase() : '';
    const avatarUrl = user && user.avatar && user.avatar !== avatarFailed ? user.avatar : '';

    return (
      <div class="nr-root">
        <div id="nr-stage" class="nr-stage"></div>

        <div class="nr-hud">
          {screen === 'playing' ? (
            <div class="nr-score-card">
              <div class="nr-score-label">SCORE</div>
              <div class="nr-score-val">{hud.score}</div>
            </div>
          ) : (
            <div></div>
          )}
          <div class="nr-right-hud">
            {screen === 'playing' ? (
              <div class="nr-coin-card">
                <span class="nr-coin-dot"></span>
                <span>{hud.coins}</span>
              </div>
            ) : null}
            {user ? (
              <div class="nr-user-chip">
                <span class="nr-avatar">
                  {avatarUrl ? <img class="nr-avatar-img" src={avatarUrl} onError={() => setAvatarFailed(avatarUrl)} /> : avatarText}
                </span>
                <span>{user.nickname || user.username}</span>
              </div>
            ) : null}
          </div>
        </div>

        {screen === 'playing' ? (
          <div key="hint" class="nr-hint">点左 / 右两侧变道 · 点中间跳跃 · 也可左右滑动</div>
        ) : null}

        {screen === 'menu' ? (
          <div key="menu" class="nr-overlay">
            <div class="nr-fade">
              <div class="nr-kicker">ECHOX ARCADE</div>
              <h1 class="nr-title">霓虹疾跑 3D</h1>
              <div class="nr-title-sub">NEON RUSH</div>
              <p class="nr-desc">Three.js 实时 3D。躲开粉色高墙，跳过橙色矮栏，多吃金色能量块。</p>
              <div class="nr-best">
                <div class="nr-stat">
                  <div class="nr-stat-label">最高分</div>
                  <div class="nr-stat-val">{best}</div>
                </div>
                <div class="nr-stat">
                  <div class="nr-stat-label">账号</div>
                  <div class="nr-stat-val">{user ? '已授权' : '游客'}</div>
                </div>
              </div>

              <div class="nr-account">
                {user ? (
                  <div class="nr-account-card">
                    <div class="nr-account-avatar">
                      {avatarUrl ? <img class="nr-avatar-img" src={avatarUrl} onError={() => setAvatarFailed(avatarUrl)} /> : avatarText}
                    </div>
                    <div class="nr-account-info">
                      <div class="nr-account-name">{user.nickname || user.username}</div>
                      <div class="nr-account-sub">ID {user.id} · 成绩已存到账号</div>
                    </div>
                    <button type="button" class="nr-account-out" onClick={logout}>退出</button>
                  </div>
                ) : (
                  <button type="button" class="nr-btn nr-btn-auth" onClick={authorize} disabled={authBusy}>
                    {authBusy ? '等待 APP 授权…' : 'APP 一键授权登录'}
                  </button>
                )}
                {!user ? <div class="nr-auth-hint">授权后昵称会显示在游戏里，最高分按账号分别保存（游客成绩也会带过去）。</div> : null}
              </div>

              <div>
                <button type="button" class="nr-btn nr-btn-main" onClick={startGame}>开始游戏</button>
              </div>
            </div>
          </div>
        ) : null}

        {screen === 'over' ? (
          <div key="over" class="nr-overlay">
            <div class="nr-fade">
              <div class="nr-over-top">GAME OVER</div>
              <h2 class="nr-over-title">撞车了！</h2>
              <div class="nr-best">
                <div class={'nr-stat' + (lastRun.newBest ? ' new' : '')}>
                  <div class="nr-stat-label">本次得分</div>
                  <div class="nr-stat-val">
                    {lastRun.score}
                    {lastRun.newBest ? <span class="nr-new-tag">NEW</span> : null}
                  </div>
                </div>
                <div class="nr-stat">
                  <div class="nr-stat-label">最高分</div>
                  <div class="nr-stat-val">{best}</div>
                </div>
              </div>
              <div class="nr-auth-hint">能量块 {lastRun.coins} 个 · {user ? '已存到 ' + (user.nickname || user.username) + ' 的账号' : '游客成绩（授权登录后按账号保存）'}</div>

              <div class="nr-over-actions">
                <button type="button" class="nr-btn nr-btn-main" onClick={startGame}>再玩一次</button>
                {!user ? (
                  <button type="button" class="nr-btn nr-btn-auth" onClick={authorize} disabled={authBusy}>
                    {authBusy ? '等待 APP 授权…' : 'APP 一键授权登录'}
                  </button>
                ) : null}
                <button type="button" class="nr-btn nr-btn-ghost" onClick={backToMenu}>返回首页</button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  },
});
