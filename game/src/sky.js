// UPFALL r4 cosmic sky: the island hangs in a galaxy, not an empty night. A ringed
// planet, a moon, aurora curtains, drifting asteroids, shooting stars, constellations,
// a dense starfield and a glowing cosmic sea with little boats below the landmass.
// Everything is code-drawn on canvases or built from primitives — no image files.
const THREE = window.THREE;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function radialTex(inner, outer) {
  return canvasTex(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, outer);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

export function initSky(scene) {
  const root = new THREE.Group();
  root.name = 'cosmic-sky';
  scene.add(root);

  // ------------------------------------------------------------ nebula backdrop
  const nebulaTex = canvasTex(1024, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const blobs = [
      ['rgba(120,60,220,0.42)', 200, 140, 260],
      ['rgba(40,180,220,0.28)', 720, 200, 300],
      ['rgba(220,60,160,0.20)', 520, 360, 220],
      ['rgba(90,80,240,0.28)', 860, 420, 240],
      ['rgba(40,200,190,0.16)', 300, 400, 200],
    ];
    for (const [col, x, y, r] of blobs) {
      const grad = g.createRadialGradient(x, y, 8, x, y, r);
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }
  });
  const nebula = new THREE.Mesh(
    new THREE.SphereGeometry(305, 32, 20),
    new THREE.MeshBasicMaterial({
      map: nebulaTex, side: THREE.BackSide, transparent: true, opacity: 0.7,
      depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    }),
  );
  root.add(nebula);

  // ------------------------------------------------------------ starfield
  const STAR_N = 2400;
  const pos = new Float32Array(STAR_N * 3);
  const col = new Float32Array(STAR_N * 3);
  const palette = [
    [1, 1, 1], [0.72, 0.95, 1], [1, 0.86, 0.72], [0.86, 0.8, 1], [0.7, 1, 0.9],
  ];
  for (let i = 0; i < STAR_N; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = 285;
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * s * r;
    pos[i * 3 + 1] = u * r;
    pos[i * 3 + 2] = Math.sin(a) * s * r;
    const p = palette[(Math.random() * palette.length) | 0];
    const b = 0.55 + Math.random() * 0.45;
    col[i * 3] = p[0] * b; col[i * 3 + 1] = p[1] * b; col[i * 3 + 2] = p[2] * b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 1.65, sizeAttenuation: true, vertexColors: true, transparent: true,
    opacity: 0.95, depthWrite: false, fog: false,
  }));
  root.add(stars);

  // ------------------------------------------------------------ constellations
  const constGroup = new THREE.Group();
  const starGeoSmall = new THREE.SphereGeometry(0.9, 6, 4);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xbff3ff, transparent: true, opacity: 0.9 });
  const lineMat = new THREE.LineBasicMaterial({ color: 0x86d8ff, transparent: true, opacity: 0.4 });
  const shapes = [
    { c: [-190, 150, -190], pts: [[0, 0], [12, 6], [24, 2], [30, 14], [44, 16], [54, 6]] },
    { c: [180, 180, -160], pts: [[0, 0], [8, 14], [18, 10], [26, 22], [38, 18]] },
    { c: [-140, 190, 180], pts: [[0, 0], [10, -8], [20, 2], [30, -6], [40, 4], [50, -2]] },
  ];
  for (const sh of shapes) {
    const [cx, cy, cz] = sh.c;
    const verts = [];
    for (const [px, py] of sh.pts) {
      const s = new THREE.Mesh(starGeoSmall, starMat);
      s.position.set(cx + px, cy + py, cz);
      constGroup.add(s);
      verts.push(new THREE.Vector3(cx + px, cy + py, cz));
    }
    const lines = new THREE.BufferGeometry().setFromPoints(verts);
    constGroup.add(new THREE.Line(lines, lineMat));
  }
  root.add(constGroup);

  // ------------------------------------------------------------ ringed planet
  const planet = new THREE.Group();
  planet.position.set(150, 165, -120);
  const planetBody = new THREE.Mesh(
    new THREE.SphereGeometry(21, 28, 20),
    new THREE.MeshBasicMaterial({ color: 0xd9a86e }),
  );
  // banding built from a canvas, so the planet is not a flat circle
  planetBody.material.map = canvasTex(128, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e6c088');
    grad.addColorStop(0.3, '#c98f5c');
    grad.addColorStop(0.5, '#f0d7a8');
    grad.addColorStop(0.72, '#b97a4e');
    grad.addColorStop(1, '#e3c79a');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.25;
    g.fillStyle = '#7a4a2e';
    for (let i = 0; i < 9; i++) g.fillRect(0, Math.random() * h, w, 2 + Math.random() * 5);
  });
  planet.add(planetBody);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(28, 46, 64),
    new THREE.MeshBasicMaterial({
      color: 0xf3d9a6, side: THREE.DoubleSide, transparent: true, opacity: 0.62,
      depthWrite: false, fog: false,
    }),
  );
  ring.rotation.x = Math.PI / 2.35;
  ring.rotation.y = 0.35;
  planet.add(ring);
  const ring2 = ring.clone();
  ring2.scale.setScalar(0.72);
  ring2.material = ring.material.clone();
  ring2.material.color.setHex(0xc9a6ff);
  ring2.material.opacity = 0.28;
  planet.add(ring2);
  root.add(planet);

  // ------------------------------------------------------------ moon
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(9, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xcfe3ff }),
  );
  moon.position.set(-130, 120, 130);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTex('rgba(200,230,255,0.7)', 'rgba(120,170,255,0.18)'),
    transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  moonGlow.scale.set(46, 46, 1);
  moonGlow.position.copy(moon.position);
  root.add(moon, moonGlow);

  // ------------------------------------------------------------ aurora curtains
  const auroraTex = canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 42; i++) {
      const x = (i / 42) * w;
      const hh = 30 + Math.sin(i * 0.45) * 26 + Math.random() * 20;
      const grad = g.createLinearGradient(0, h, 0, h - hh);
      grad.addColorStop(0, 'rgba(70,255,200,0)');
      grad.addColorStop(0.35, i % 2 ? 'rgba(70,255,200,0.30)' : 'rgba(140,90,255,0.30)');
      grad.addColorStop(1, 'rgba(120,255,230,0)');
      g.fillStyle = grad;
      g.fillRect(x, h - hh, w / 42 + 1.5, hh);
    }
  });
  const auroras = [];
  const auroraSpots = [
    { x: 0, y: 150, z: -215, ry: 0, w: 260, h: 90 },
    { x: -180, y: 130, z: 60, ry: 1.2, w: 220, h: 80 },
    { x: 170, y: 145, z: 90, ry: -1.1, w: 230, h: 85 },
  ];
  for (const a of auroraSpots) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(a.w, a.h),
      new THREE.MeshBasicMaterial({
        map: auroraTex, transparent: true, opacity: 0.6, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }),
    );
    m.position.set(a.x, a.y, a.z);
    m.rotation.y = a.ry;
    root.add(m);
    auroras.push(m);
  }

  // ------------------------------------------------------------ asteroids
  const rocks = [];
  const rockMat = new THREE.MeshBasicMaterial({ color: 0x4a4060 });
  const rockMat2 = new THREE.MeshBasicMaterial({ color: 0x6a5a7a });
  for (let i = 0; i < 18; i++) {
    const r = 1.4 + Math.random() * 3.6;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), i % 3 ? rockMat : rockMat2);
    const ang = Math.random() * Math.PI * 2;
    const dist = 95 + Math.random() * 110;
    m.position.set(Math.cos(ang) * dist, 45 + Math.random() * 130, Math.sin(ang) * dist);
    m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    m.userData = { spin: (Math.random() - 0.5) * 0.35, drift: 0.02 + Math.random() * 0.05, ang };
    root.add(m);
    rocks.push(m);
  }

  // ------------------------------------------------------------ shooting stars
  const shootTex = canvasTex(64, 8, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.7, 'rgba(200,240,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
  const shooters = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 1.6),
      new THREE.MeshBasicMaterial({
        map: shootTex, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
      }),
    );
    root.add(m);
    shooters.push({ mesh: m, t: -Math.random() * 9, dur: 1.1, start: new THREE.Vector3(), end: new THREE.Vector3() });
  }
  function resetShooter(s) {
    const a = Math.random() * Math.PI * 2;
    const y = 120 + Math.random() * 100;
    s.start.set(Math.cos(a) * 220, y, Math.sin(a) * 220);
    s.end.set(s.start.x - 70, y - 50, s.start.z - 40);
    s.t = -Math.random() * 6;
    s.mesh.position.copy(s.start);
  }
  shooters.forEach(resetShooter);

  // ------------------------------------------------------------ cosmic sea + boats
  const seaTex = canvasTex(512, 512, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w / 1.6);
    grad.addColorStop(0, '#1a1b5a');
    grad.addColorStop(0.45, '#27357e');
    grad.addColorStop(0.7, '#3c2a86');
    grad.addColorStop(1, '#0b0d24');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.globalAlpha = 0.1 + Math.random() * 0.22;
      g.fillStyle = ['#6fe8ff', '#b07bff', '#ff8ee0', '#7dffd1'][(Math.random() * 4) | 0];
      const y = Math.random() * h;
      g.fillRect(Math.random() * w, y, 20 + Math.random() * 60, 1.5);
    }
    g.globalAlpha = 1;
  });
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700),
    new THREE.MeshBasicMaterial({
      map: seaTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(48, 4.5, 48);
  root.add(sea);

  const boatGroup = new THREE.Group();
  const boats = [];
  for (const [x, z, ang, size] of [
    [24, 20, 0.3, 1.2], [72, 16, -0.5, 1], [12, 66, 1.7, 1.1], [86, 76, 0.8, 1.3], [44, 86, 2.2, 0.9],
  ]) {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.4 * size, 0.7 * size, 1.2 * size),
      new THREE.MeshBasicMaterial({ color: 0x2c3a52 }),
    );
    const mast = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.6 * size, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x8a7f6a }),
    );
    mast.position.y = 1.4 * size;
    const sail = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6 * size, 1.8 * size),
      new THREE.MeshBasicMaterial({ color: 0xe9f4ff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    sail.position.set(0.35 * size, 1.6 * size, 0);
    sail.rotation.y = 0.25;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: radialTex('rgba(255,220,150,0.8)', 'rgba(255,170,80,0.2)'),
      transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    glow.scale.set(2.2 * size, 2.2 * size, 1);
    glow.position.y = 0.7;
    b.add(hull, mast, sail, glow);
    b.position.set(x, 5.2, z);
    b.rotation.y = ang;
    boatGroup.add(b);
    boats.push({ g: b, phase: Math.random() * 6, baseY: 5.2, x, z });
  }
  root.add(boatGroup);

  // ------------------------------------------------------------ orbit dust
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 40 + Math.random() * 70;
    dustPos[i * 3] = 48 + Math.cos(a) * r;
    dustPos[i * 3 + 1] = 20 + Math.random() * 170;
    dustPos[i * 3 + 2] = 48 + Math.sin(a) * r;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0x9fd8ff, size: 0.7, transparent: true, opacity: 0.5, depthWrite: false, fog: false,
  }));
  root.add(dust);

  // Everything out here is scenery: keep it out of the fog so a distant planet
  // stays a planet instead of dissolving into the island's haze.
  root.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) m.fog = false;
  });

  return {
    update(dt, t) {
      stars.rotation.y = t * 0.004;
      constGroup.rotation.y = t * 0.002;
      planet.rotation.y = t * 0.05;
      planet.position.y = 165 + Math.sin(t * 0.12) * 2.5;
      moon.rotation.y = t * 0.06;
      moonGlow.position.copy(moon.position);

      for (let i = 0; i < auroras.length; i++) {
        const a = auroras[i];
        a.material.opacity = 0.42 + Math.sin(t * 0.5 + i * 1.7) * 0.18;
        a.position.x += Math.sin(t * 0.15 + i) * dt * 0.5;
        a.scale.x = 1 + Math.sin(t * 0.24 + i) * 0.03;
      }

      for (const m of rocks) {
        m.rotation.x += m.userData.spin * dt;
        m.rotation.y += m.userData.spin * dt * 0.7;
        m.userData.ang += m.userData.drift * dt;
        const d = Math.hypot(m.position.x, m.position.z);
        m.position.x = Math.cos(m.userData.ang) * d;
        m.position.z = Math.sin(m.userData.ang) * d;
      }

      for (const s of shooters) {
        s.t += dt;
        if (s.t < 0) { s.mesh.material.opacity = 0; continue; }
        const k = s.t / s.dur;
        if (k > 1) { resetShooter(s); continue; }
        s.mesh.position.lerpVectors(s.start, s.end, k);
        s.mesh.material.opacity = Math.sin(Math.min(1, k) * Math.PI) * 0.9;
        s.mesh.rotation.z = -0.53;
      }

      for (const b of boats) {
        b.g.position.y = b.baseY + Math.sin(t * 0.9 + b.phase) * 0.18;
        b.g.rotation.z = Math.sin(t * 0.8 + b.phase) * 0.05;
      }
      sea.material.map.offset.x = Math.sin(t * 0.02) * 0.01;
      dust.rotation.y = t * 0.01;
      nebula.rotation.y = t * 0.003;
    },
  };
}
