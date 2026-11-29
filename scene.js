/* ════════════════════════════════════════════════════════════════════
   OnlyChismosas — the 3D scene behind the page.
   A teacup made of glowing particles, with steam rising out of it.
   As you scroll past the intro, the cup dissolves into a slow drifting
   cloud of whispers that stays behind the feed.
   window.OCScene.burst("spill" | "hot" | "iced") makes the cloud react.
   ════════════════════════════════════════════════════════════════════ */
(() => {
  "use strict";

  const canvas = document.getElementById("scene");
  const noop = { burst() {} };
  window.OCScene = noop;
  if (!canvas || !window.THREE) { document.documentElement.classList.add("no-scene"); return; }

  const THREE = window.THREE;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "low-power" });
  } catch (e) {
    document.documentElement.classList.add("no-scene");
    return;
  }
  const PR = Math.min(window.devicePixelRatio || 1, small ? 1.6 : 1.8);
  renderer.setPixelRatio(PR);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 0, 7);

  // ── Build the particles ────────────────────────────────────────────
  const N = small || coarse ? 7000 : 15000;
  const cup = new Float32Array(N * 3);   // where each particle sits in the teacup
  const neb = new Float32Array(N * 3);   // where it drifts to in the cloud
  const col = new Float32Array(N * 3);
  const rnd = new Float32Array(N * 4);   // delay, phase, size, isSteam

  const C = (hex) => new THREE.Color(hex);
  const porcelainTop = C("#ffeaf2"), porcelainLow = C("#ff6f9f");
  const gold = C("#ffcf7a"), teaDeep = C("#d9741f"), teaLight = C("#ffb554");
  const saucerIn = C("#ff4f8b"), saucerOut = C("#9b3cff");
  const steam = C("#ffd8e6");
  const tmp = new THREE.Color();

  // Cup wall radius at height y (0 = base, 1 = rim)
  const wall = (y) => 0.42 + 0.5 * (1 - Math.pow(1 - y, 2.2));
  const R = Math.random;

  function put(i, x, y, z, c) {
    cup[i * 3] = x; cup[i * 3 + 1] = y; cup[i * 3 + 2] = z;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }

  for (let i = 0; i < N; i++) {
    const pick = R();
    let isSteam = 0;
    const th = R() * Math.PI * 2;
    if (pick < 0.44) {                       // cup wall
      const y = Math.pow(R(), 0.85);
      const r = wall(y) + (R() - 0.5) * 0.02;
      tmp.copy(porcelainLow).lerp(porcelainTop, Math.pow(y, 0.7));
      put(i, Math.cos(th) * r, y, Math.sin(th) * r, tmp);
    } else if (pick < 0.50) {                // gold rim
      const r = wall(1) + (R() - 0.5) * 0.03;
      put(i, Math.cos(th) * r, 1 + (R() - 0.5) * 0.02, Math.sin(th) * r, gold);
    } else if (pick < 0.60) {                // tea surface
      const r = Math.sqrt(R()) * wall(0.86) * 0.96;
      tmp.copy(teaDeep).lerp(teaLight, r / wall(0.86));
      put(i, Math.cos(th) * r, 0.86, Math.sin(th) * r, tmp);
    } else if (pick < 0.66) {                // handle
      const a = (R() - 0.5) * 3.8, b = R() * Math.PI * 2, minor = 0.065;
      const rr = 0.3 + minor * Math.cos(b);
      put(i, 0.9 + rr * Math.cos(a), 0.55 + rr * Math.sin(a), minor * Math.sin(b), gold);
    } else if (pick < 0.84) {                // saucer
      const r = 0.3 + Math.sqrt(R()) * 1.15;
      const lift = 0.09 * Math.pow(Math.max(0, (r - 1.0) / 0.45), 2);
      tmp.copy(saucerIn).lerp(saucerOut, (r - 0.3) / 1.15);
      put(i, Math.cos(th) * r, -0.05 + lift, Math.sin(th) * r, tmp);
    } else {                                 // steam (moved by the shader)
      isSteam = 1;
      const r = Math.sqrt(R()) * 0.5;
      put(i, Math.cos(th) * r, 0, Math.sin(th) * r, steam);
    }

    // The cloud of whispers: a wide, lazy spiral
    const a = R() * Math.PI * 2;
    const rad = 1.2 + Math.pow(R(), 0.65) * 6.5;
    neb[i * 3] = Math.cos(a) * rad * 1.35;
    neb[i * 3 + 1] = (R() - 0.5) * 6 + Math.sin(a * 2 + rad) * 0.7;
    neb[i * 3 + 2] = Math.sin(a) * rad * 0.7 - 2.5;

    rnd[i * 4] = R();
    rnd[i * 4 + 1] = R();
    rnd[i * 4 + 2] = Math.pow(R(), 3);   // mostly small, a few bright ones
    rnd[i * 4 + 3] = isSteam;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(cup, 3));
  geo.setAttribute("aNeb", new THREE.BufferAttribute(neb, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aR", new THREE.BufferAttribute(rnd, 4));

  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 0 },
    uPR: { value: PR },
    uCupOffset: { value: new THREE.Vector3() },
    uCupScale: { value: 1 },
    uCupRot: { value: 0 },
    uDim: { value: 0.5 },
    uBurst: { value: 99 },
    uBurstAmp: { value: 0 },
    uBurstColor: { value: new THREE.Color("#ff4f8b") },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aNeb;
      attribute vec3 color;
      attribute vec4 aR;
      uniform float uTime, uMix, uPR, uCupScale, uCupRot, uDim, uBurst, uBurstAmp;
      uniform vec3 uCupOffset, uBurstColor;
      varying vec3 vColor;
      varying float vAlpha;

      vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

      void main() {
        float m = smoothstep(aR.x * 0.45, aR.x * 0.45 + 0.55, uMix);
        vec3 c = position;
        float alpha = 0.55 + 0.45 * sin(uTime * 1.6 + aR.y * 40.0);

        if (aR.w > 0.5) {
          // Steam: rise, widen and curl, then start again
          float h = fract(uTime * 0.16 + aR.y * 4.0 + aR.x);
          float curl = sin(h * 5.5 + aR.y * 6.283) * 0.22 * h;
          c = vec3(position.x * (0.6 + h * 1.6) + curl,
                   0.92 + h * 2.1,
                   position.z * (0.6 + h * 1.2) + cos(h * 4.5 + aR.x * 6.283) * 0.16 * h);
          alpha *= sin(h * 3.14159) * 0.55;
        }

        c.xz = rot(c.xz, uCupRot);
        c = c * uCupScale + uCupOffset;

        vec3 n = aNeb;
        n.xz = rot(n.xz, uTime * 0.025);
        n.y += sin(uTime * 0.3 + aR.y * 6.283) * 0.15;

        vec3 p = mix(c, n, m);
        p += 0.03 * vec3(sin(uTime * 0.7 + aR.y * 10.0), cos(uTime * 0.6 + aR.x * 9.0), 0.0);

        // A burst ripples out from the bottom of the screen and lifts up
        float b = uBurst < 50.0 ? exp(-uBurst * 1.5) * uBurstAmp * smoothstep(0.0, 0.08, uBurst) : 0.0;
        vec3 away = normalize(p - vec3(0.0, -3.5, -1.0));
        p += away * b * (0.5 + aR.z * 2.0) + vec3(0.0, b * (0.4 + aR.x), 0.0);

        vColor = mix(color, uBurstColor, clamp(b * 0.9, 0.0, 0.85));
        vAlpha = alpha * mix(1.0, uDim, m) * (1.0 + b);

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.3 + aR.z * 4.0) * uPR * (7.0 / -mv.z) * 1.25;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = pow(smoothstep(0.5, 0.0, d), 1.7);
        gl_FragColor = vec4(vColor, a * vAlpha);
      }`,
  });
  scene.add(new THREE.Points(geo, mat));

  // Far-away stars
  const SN = small ? 600 : 1200;
  const sp = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) {
    sp[i * 3] = (R() - 0.5) * 60; sp[i * 3 + 1] = (R() - 0.5) * 36; sp[i * 3 + 2] = -18 - R() * 10;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xf6d7e4, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false }));
  scene.add(stars);

  // ── Layout: where the cup sits for this screen ─────────────────────
  let halfH = 1, halfW = 1;
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    halfH = Math.tan((camera.fov / 2) * Math.PI / 180) * camera.position.z;
    halfW = halfH * camera.aspect;
    if (w >= 900) {
      // Desktop: the cup floats to the right of the title
      const s = Math.min(1.35, halfW * 0.22);
      uniforms.uCupScale.value = s;
      uniforms.uCupOffset.value.set(halfW * 0.5, -0.55 * s, 0);
    } else {
      // Phones and tablets: above the title
      const s = Math.min(1.0, (halfW * 0.82) / 1.45);
      uniforms.uCupScale.value = s;
      uniforms.uCupOffset.value.set(0, halfH * 0.27 - 0.35 * s, 0);
    }
    needsFrame = true;
  }

  // ── Scroll: 0 = teacup, 1 = cloud ──────────────────────────────────
  const hero = document.getElementById("hero");
  let targetMix = 0, needsFrame = true;
  function onScroll() {
    const span = hero && !hero.hidden && hero.offsetHeight ? hero.offsetHeight * 0.85 : 1;
    const p = Math.min(1, Math.max(0, window.scrollY / span));
    targetMix = p * p * (3 - 2 * p);
    needsFrame = true;
  }

  // ── Pointer parallax (desktop only) ────────────────────────────────
  let px = 0, py = 0;
  if (!coarse && !reduced) {
    window.addEventListener("pointermove", (e) => {
      px = (e.clientX / window.innerWidth - 0.5) * 2;
      py = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
  }

  // ── Bursts when people spill or vote ───────────────────────────────
  let burstAt = -1;
  const BURST = {
    spill: { color: "#ff4f8b", amp: 1.0 },
    hot: { color: "#ffb554", amp: 0.45 },
    iced: { color: "#9fdcf5", amp: 0.35 },
  };
  window.OCScene = {
    burst(kind) {
      const b = BURST[kind] || BURST.spill;
      uniforms.uBurstColor.value.set(b.color);
      uniforms.uBurstAmp.value = reduced ? 0 : b.amp;
      burstAt = clock;
      needsFrame = true;
    },
  };

  // ── Render loop ────────────────────────────────────────────────────
  let clock = 0, last = performance.now(), lastDraw = 0, mix = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reduced) clock += dt;

    mix += (targetMix - mix) * (reduced ? 1 : Math.min(1, dt * 3.2));
    const bursting = burstAt >= 0 && clock - burstAt < 3;
    const settled = Math.abs(targetMix - mix) < 0.001;

    // Deep in the feed the cloud only drifts, so draw it less often to save battery
    const fps = reduced ? 0 : (mix > 0.98 && !bursting ? (coarse ? 20 : 30) : 60);
    if (reduced && !needsFrame && settled) return;
    if (fps && now - lastDraw < 1000 / fps - 2 && !needsFrame) return;
    lastDraw = now;
    needsFrame = false;

    uniforms.uTime.value = clock;
    uniforms.uMix.value = mix;
    uniforms.uCupRot.value = Math.sin(clock * 0.22) * 0.45 - 0.35;
    uniforms.uBurst.value = burstAt >= 0 ? clock - burstAt : 99;
    camera.position.x += (px * 0.35 - camera.position.x) * 0.04;
    camera.position.y += (-py * 0.2 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);
    stars.rotation.z = clock * 0.004;
    renderer.render(scene, camera);
  }

  window.addEventListener("resize", () => { layout(); onScroll(); }, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  layout();
  onScroll();
  mix = targetMix;
  requestAnimationFrame(frame);
  document.documentElement.classList.add("has-scene");
})();
