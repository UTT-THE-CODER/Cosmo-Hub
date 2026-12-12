import { Canvas, useFrame } from '@react-three/fiber';
import { Billboard, Html, Line, OrbitControls, Stars } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { planets } from '../../data/planets';

/* -------------------------------------------------------------------------- */
/*  Planet configuration                                                      */
/*  size = sphere radius, orbitRadius = distance from sun, speed = orbit      */
/*  rad/s, spin = rotation rad/s (negative = retrograde), tilt = axial tilt,  */
/*  incl = orbital inclination, hit/marker = click + selection ring radii.    */
/* -------------------------------------------------------------------------- */
const PLANET_VISUALS = {
  mercury: { color: '#b8b4a9', size: 0.3, orbitRadius: 2.1, speed: 0.33, spin: 0.5, tilt: 0.03, incl: 0.1 },
  venus: {
    color: '#e6b980', size: 0.45, orbitRadius: 2.9, speed: 0.24, spin: -0.2, tilt: 3.09, incl: 0.06,
    atmosphere: { color: '#ffcf8a', scale: 1.1, intensity: 0.9 },
  },
  earth: {
    color: '#2eb3ff', size: 0.48, orbitRadius: 3.8, speed: 0.19, spin: 1.2, tilt: 0.41, incl: 0.0,
    atmosphere: { color: '#5ab4ff', scale: 1.13, intensity: 1.2 },
    moons: [{ size: 0.12, distance: 0.85, speed: 1.6, color: '#cfcfcf', incl: 0.09 }],
  },
  mars: {
    color: '#d96c4a', size: 0.36, orbitRadius: 4.7, speed: 0.155, spin: 1.1, tilt: 0.44, incl: 0.03,
    atmosphere: { color: '#ff9a6a', scale: 1.07, intensity: 0.5 },
  },
  jupiter: {
    color: '#d9b38c', size: 1.0, orbitRadius: 7.6, speed: 0.085, spin: 2.0, tilt: 0.05, incl: 0.02,
    atmosphere: { color: '#ffd9b0', scale: 1.05, intensity: 0.45 },
    moons: [
      { size: 0.09, distance: 1.45, speed: 2.4, color: '#d8c04a', incl: 0.02 },
      { size: 0.08, distance: 1.7, speed: 1.7, color: '#e8e2d6', incl: 0.04 },
      { size: 0.12, distance: 2.0, speed: 1.1, color: '#b9b2a6', incl: 0.0 },
      { size: 0.11, distance: 2.35, speed: 0.75, color: '#8d8478', incl: 0.05 },
    ],
  },
  saturn: {
    color: '#e7d3a2', size: 0.85, orbitRadius: 9.7, speed: 0.06, spin: 1.8, tilt: 0.47, incl: 0.04,
    rings: { inner: 1.3, outer: 2.4 },
    hit: 2.1, marker: 2.5,
    moons: [{ size: 0.1, distance: 2.9, speed: 0.6, color: '#d9a85c', incl: 0.1 }],
  },
  uranus: {
    color: '#99d6ef', size: 0.58, orbitRadius: 11.5, speed: 0.042, spin: -1.0, tilt: 1.71, incl: 0.01,
    atmosphere: { color: '#a5f0ff', scale: 1.1, intensity: 0.8 },
  },
  neptune: {
    color: '#3d7ae0', size: 0.56, orbitRadius: 13.1, speed: 0.033, spin: 1.0, tilt: 0.49, incl: 0.03,
    atmosphere: { color: '#4f7dff', scale: 1.1, intensity: 0.9 },
  },
};

const SUN_RADIUS = 1.0;

/* -------------------------------------------------------------------------- */
/*  Procedural texture helpers (no image files needed)                        */
/* -------------------------------------------------------------------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function samplePalette(palette, t) {
  const pos = Math.min(Math.max(t, 0), 1) * (palette.length - 1);
  const i = Math.floor(pos);
  const f = pos - i;
  const a = hexToRgb(palette[i]);
  const b = hexToRgb(palette[Math.min(i + 1, palette.length - 1)]);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

// Draw a shape and its wrapped copies so the texture has no visible seam.
function wrapDraw(w, x, fn) {
  fn(x);
  if (x < w * 0.25) fn(x + w);
  if (x > w * 0.75) fn(x - w);
}

function paintBands(ctx, w, h, palette, rng, turbulence = 1) {
  const phases = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
  const freqs = [0.045, 0.11, 0.26];
  for (let y = 0; y < h; y += 1) {
    const v =
      Math.sin(y * freqs[0] + phases[0]) * 0.5 +
      Math.sin(y * freqs[1] + phases[1]) * 0.3 +
      Math.sin(y * freqs[2] + phases[2]) * 0.2;
    ctx.fillStyle = samplePalette(palette, (v + 1) / 2);
    ctx.fillRect(0, y, w, 1);
  }
  const streaks = Math.floor(900 * turbulence);
  for (let i = 0; i < streaks; i += 1) {
    const y = rng() * h;
    const x = rng() * w;
    const len = 30 + rng() * 160;
    const thickness = 1 + rng() * 4;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${0.03 + rng() * 0.05})` : `rgba(0,0,0,${0.03 + rng() * 0.06})`;
    wrapDraw(w, x, (xx) => {
      ctx.beginPath();
      ctx.ellipse(xx, y, len, thickness, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function paintRocky(ctx, w, h, base, rng, craters = 60) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 15 + rng() * 75;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${0.025 + rng() * 0.04})` : `rgba(0,0,0,${0.03 + rng() * 0.05})`;
    wrapDraw(w, x, (xx) => {
      ctx.beginPath();
      ctx.arc(xx, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  for (let i = 0; i < craters; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 3 + Math.pow(rng(), 2) * 22;
    wrapDraw(w, x, (xx) => {
      const g = ctx.createRadialGradient(xx, y, 0, xx, y, r);
      g.addColorStop(0, 'rgba(0,0,0,0.30)');
      g.addColorStop(0.8, 'rgba(0,0,0,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0.18)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(xx, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function paintPolarCaps(ctx, w, h, size, alpha) {
  const top = ctx.createLinearGradient(0, 0, 0, size);
  top.addColorStop(0, `rgba(255,255,255,${alpha})`);
  top.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, size);
  const bottom = ctx.createLinearGradient(0, h, 0, h - size);
  bottom.addColorStop(0, `rgba(255,255,255,${alpha})`);
  bottom.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, h - size, w, size);
}

function buildPlanetMaps(id) {
  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(hashString(id));
  let clouds = null;

  switch (id) {
    case 'mercury':
      paintRocky(ctx, w, h, '#8d8982', rng, 140);
      break;
    case 'venus':
      paintBands(ctx, w, h, ['#d9b36c', '#e8c88b', '#c99a55', '#f0d9a6', '#d2a560'], rng, 0.8);
      break;
    case 'earth': {
      const ocean = ctx.createLinearGradient(0, 0, 0, h);
      ocean.addColorStop(0, '#0b3d7a');
      ocean.addColorStop(0.5, '#1565b0');
      ocean.addColorStop(1, '#0b3d7a');
      ctx.fillStyle = ocean;
      ctx.fillRect(0, 0, w, h);
      const landColors = ['#2f7a3a', '#3f8f45', '#8a9a4a', '#b79f6a'];
      for (let c = 0; c < 9; c += 1) {
        const cx = rng() * w;
        const cy = h * (0.22 + rng() * 0.56);
        for (let j = 0; j < 26; j += 1) {
          const ox = (rng() - 0.5) * 190;
          const oy = (rng() - 0.5) * 100;
          const r = 14 + rng() * 34;
          ctx.fillStyle = landColors[Math.floor(rng() * landColors.length)];
          wrapDraw(w, (((cx + ox) % w) + w) % w, (xx) => {
            ctx.beginPath();
            ctx.arc(xx, cy + oy, r, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
      paintPolarCaps(ctx, w, h, h * 0.1, 0.95);

      const cloudCanvas = createCanvas(w, h);
      const cctx = cloudCanvas.getContext('2d');
      for (let i = 0; i < 170; i += 1) {
        const x = rng() * w;
        const y = h * (0.1 + rng() * 0.8);
        cctx.fillStyle = `rgba(255,255,255,${0.12 + rng() * 0.28})`;
        wrapDraw(w, x, (xx) => {
          cctx.beginPath();
          cctx.ellipse(xx, y, 30 + rng() * 110, 4 + rng() * 12, (rng() - 0.5) * 0.3, 0, Math.PI * 2);
          cctx.fill();
        });
      }
      clouds = toTexture(cloudCanvas);
      break;
    }
    case 'mars': {
      paintRocky(ctx, w, h, '#b5593a', rng, 50);
      for (let i = 0; i < 14; i += 1) {
        ctx.fillStyle = 'rgba(107,51,36,0.35)';
        const x = rng() * w;
        const y = h * (0.3 + rng() * 0.4);
        const rx = 40 + rng() * 80;
        const ry = 14 + rng() * 30;
        wrapDraw(w, x, (xx) => {
          ctx.beginPath();
          ctx.ellipse(xx, y, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      paintPolarCaps(ctx, w, h, h * 0.06, 0.9);
      break;
    }
    case 'jupiter': {
      paintBands(ctx, w, h, ['#d9b38c', '#f0dcc0', '#b78560', '#e6c9a2', '#9c6b4a'], rng, 1.2);
      const gx = w * 0.62;
      const gy = h * 0.62;
      ctx.fillStyle = 'rgba(181,82,59,0.9)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, 38, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,220,192,0.5)';
      ctx.lineWidth = 4;
      ctx.stroke();
      break;
    }
    case 'saturn':
      paintBands(ctx, w, h, ['#e7d3a2', '#cdb584', '#f1e2bd', '#bfa574'], rng, 0.6);
      break;
    case 'uranus':
      paintBands(ctx, w, h, ['#9fdcee', '#8ad0e6', '#aee6f2'], rng, 0.2);
      break;
    case 'neptune': {
      paintBands(ctx, w, h, ['#2f5fd0', '#3d7ae0', '#2a4fb0'], rng, 0.5);
      ctx.fillStyle = 'rgba(15,30,100,0.6)';
      ctx.beginPath();
      ctx.ellipse(w * 0.3, h * 0.58, 34, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      ctx.fillStyle = '#888';
      ctx.fillRect(0, 0, w, h);
  }

  return { map: toTexture(canvas), clouds };
}

function buildRingTexture() {
  const w = 1024;
  const h = 8;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(42);
  for (let x = 0; x < w; x += 1) {
    const u = x / w;
    let a = 0;
    if (u < 0.08) a = 0.15; // faint inner C ring
    else if (u < 0.42) a = 0.7; // dense B ring
    else if (u < 0.47) a = 0.04; // Cassini division
    else if (u < 0.92) a = 0.45; // A ring
    a *= 0.75 + 0.25 * Math.sin(u * 260) * Math.sin(u * 93 + 1) + rng() * 0.2;
    a = Math.min(Math.max(a, 0), 1);
    const shade = rng();
    ctx.fillStyle = `rgba(${Math.round(205 + shade * 37)},${Math.round(185 + shade * 44)},${Math.round(143 + shade * 53)},${a})`;
    ctx.fillRect(x, 0, 1, h);
  }
  return toTexture(canvas);
}

function buildGlowTexture() {
  const canvas = createCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,230,160,1)');
  g.addColorStop(0.25, 'rgba(255,175,70,0.55)');
  g.addColorStop(0.6, 'rgba(255,120,30,0.12)');
  g.addColorStop(1, 'rgba(255,100,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return toTexture(canvas);
}

function buildSunTexture() {
  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(2024);
  ctx.fillStyle = '#ffb43c';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 6 + rng() * 30;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,122,24,${0.08 + rng() * 0.1})` : `rgba(255,236,150,${0.08 + rng() * 0.1})`;
    wrapDraw(w, x, (xx) => {
      ctx.beginPath();
      ctx.arc(xx, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  return toTexture(canvas);
}

/* -------------------------------------------------------------------------- */
/*  Atmosphere (fresnel rim glow)                                             */
/* -------------------------------------------------------------------------- */
const ATMOS_VERT = `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const ATMOS_FRAG = `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  void main() {
    float d = -dot(normalize(vNormal), vec3(0.0, 0.0, 1.0));
    float i = pow(clamp(d * 2.2, 0.0, 1.0), 2.0) * uIntensity;
    gl_FragColor = vec4(uColor * i, i);
  }
`;

function Atmosphere({ radius, color, intensity }) {
  const uniforms = useMemo(
    () => ({ uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity } }),
    [color, intensity],
  );
  return (
    <mesh scale={radius}>
      <sphereGeometry args={[1, 48, 48]} />
      <shaderMaterial
        vertexShader={ATMOS_VERT}
        fragmentShader={ATMOS_FRAG}
        uniforms={uniforms}
        side={THREE.BackSide}
        blending={THREE.AdditiveBlending}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

/* -------------------------------------------------------------------------- */
/*  Saturn's rings                                                            */
/* -------------------------------------------------------------------------- */
function PlanetRings({ planetSize, inner, outer }) {
  const texture = useMemo(() => buildRingTexture(), []);
  const geometry = useMemo(() => {
    const innerR = planetSize * inner;
    const outerR = planetSize * outer;
    const geo = new THREE.RingGeometry(innerR, outerR, 128, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - innerR) / (outerR - innerR), 0.5);
    }
    return geo;
  }, [planetSize, inner, outer]);

  useEffect(
    () => () => {
      texture.dispose();
      geometry.dispose();
    },
    [texture, geometry],
  );

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={geometry}>
      <meshStandardMaterial map={texture} transparent side={THREE.DoubleSide} depthWrite={false} roughness={0.9} metalness={0} />
    </mesh>
  );
}

/* -------------------------------------------------------------------------- */
/*  Moons                                                                     */
/* -------------------------------------------------------------------------- */
function Moon({ moon, phase, timeScale }) {
  const ref = useRef(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += Math.min(delta, 0.05) * moon.speed * timeScale;
  });
  return (
    <group ref={ref} rotation={[moon.incl || 0, phase, 0]}>
      <mesh position={[moon.distance, 0, 0]}>
        <sphereGeometry args={[moon.size, 20, 20]} />
        <meshStandardMaterial color={moon.color} roughness={1} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Orbit path                                                                */
/* -------------------------------------------------------------------------- */
function OrbitLine({ radius, selected }) {
  const points = useMemo(() => {
    const pts = [];
    for (let i = 0; i <= 180; i += 1) {
      const a = (i / 180) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
    return pts;
  }, [radius]);

  return (
    <Line
      points={points}
      color={selected ? '#8bfaff' : '#7fa6c9'}
      lineWidth={selected ? 1.6 : 1}
      transparent
      opacity={selected ? 0.85 : 0.2}
      depthWrite={false}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  One planet with its orbit                                                 */
/* -------------------------------------------------------------------------- */
function PlanetSystem({ planet, index, selected, onSelect, timeScale }) {
  const v = PLANET_VISUALS[planet.id];
  const orbitRef = useRef(null);
  const bodyRef = useRef(null);
  const spinRef = useRef(null);
  const cloudRef = useRef(null);
  const angle = useRef(index * 0.85 + 0.4);
  const [hovered, setHovered] = useState(false);

  const maps = useMemo(() => buildPlanetMaps(planet.id), [planet.id]);
  useEffect(
    () => () => {
      maps.map.dispose();
      if (maps.clouds) maps.clouds.dispose();
    },
    [maps],
  );

  useEffect(() => {
    document.body.style.cursor = hovered ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * timeScale;
    const slow = hovered ? 0.12 : 1; // gently pause the planet under the cursor
    angle.current += dt * v.speed * slow;
    if (orbitRef.current) orbitRef.current.rotation.y = angle.current;
    if (spinRef.current) spinRef.current.rotation.y += dt * v.spin * slow;
    if (cloudRef.current) cloudRef.current.rotation.y += dt * v.spin * 1.25 * slow;
    if (bodyRef.current) {
      const target = hovered ? 1.14 : selected ? 1.06 : 1;
      bodyRef.current.scale.setScalar(THREE.MathUtils.damp(bodyRef.current.scale.x, target, 8, Math.min(delta, 0.05)));
    }
  });

  const hitRadius = v.hit ?? Math.max(v.size * 1.4, 0.45);
  const markerRadius = v.marker ?? v.size * 1.5;

  return (
    <group rotation={[v.incl, 0, 0]}>
      <OrbitLine radius={v.orbitRadius} selected={selected} />

      <group ref={orbitRef}>
        <group position={[v.orbitRadius, 0, 0]}>
          <group ref={bodyRef}>
            {/* axial tilt */}
            <group rotation={[0, 0, v.tilt]}>
              <mesh ref={spinRef}>
                <sphereGeometry args={[v.size, 64, 64]} />
                <meshStandardMaterial
                  map={maps.map}
                  roughness={1}
                  metalness={0}
                  emissive={v.color}
                  emissiveIntensity={selected ? 0.14 : 0.02}
                />
              </mesh>

              {maps.clouds && (
                <mesh ref={cloudRef}>
                  <sphereGeometry args={[v.size * 1.012, 64, 64]} />
                  <meshStandardMaterial map={maps.clouds} transparent depthWrite={false} roughness={1} />
                </mesh>
              )}

              {v.atmosphere && <Atmosphere radius={v.size * v.atmosphere.scale} color={v.atmosphere.color} intensity={v.atmosphere.intensity} />}

              {v.rings && <PlanetRings planetSize={v.size} inner={v.rings.inner} outer={v.rings.outer} />}
            </group>
          </group>

          {v.moons?.map((moon, i) => (
            <Moon key={i} moon={moon} phase={i * 1.9} timeScale={timeScale} />
          ))}

          {/* generous invisible hit area so small planets are easy to click */}
          <mesh
            onPointerOver={(event) => {
              event.stopPropagation();
              setHovered(true);
            }}
            onPointerOut={(event) => {
              event.stopPropagation();
              setHovered(false);
            }}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(planet.id);
            }}
          >
            <sphereGeometry args={[hitRadius, 16, 16]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>

          {selected && (
            <Billboard>
              <mesh>
                <ringGeometry args={[markerRadius, markerRadius + 0.025, 96]} />
                <meshBasicMaterial color="#8bfaff" transparent opacity={0.9} toneMapped={false} />
              </mesh>
            </Billboard>
          )}

          <Html position={[0, -markerRadius - 0.15, 0]} center zIndexRange={[10, 0]}>
            <div className="planet-label">{planet.name}</div>
          </Html>
        </group>
      </group>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sun                                                                       */
/* -------------------------------------------------------------------------- */
function Sun() {
  const groupRef = useRef(null);
  const sunMap = useMemo(() => buildSunTexture(), []);
  const glow = useMemo(() => buildGlowTexture(), []);

  useEffect(
    () => () => {
      sunMap.dispose();
      glow.dispose();
    },
    [sunMap, glow],
  );

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y += delta * 0.03;
    groupRef.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 0.8) * 0.012);
  });

  const glowLayers = [
    { scale: 5.2, opacity: 0.6, color: '#ffc46b' },
    { scale: 10, opacity: 0.22, color: '#ff9a3a' },
    { scale: 20, opacity: 0.08, color: '#ff7a1a' },
  ];

  return (
    <group>
      <pointLight position={[0, 0, 0]} intensity={4} decay={0} color="#fff1d6" />
      <group ref={groupRef}>
        <mesh>
          <sphereGeometry args={[SUN_RADIUS, 64, 64]} />
          <meshBasicMaterial map={sunMap} toneMapped={false} />
        </mesh>
      </group>
      {glowLayers.map((layer) => (
        <sprite key={layer.scale} scale={[layer.scale, layer.scale, 1]}>
          <spriteMaterial
            map={glow}
            color={layer.color}
            transparent
            opacity={layer.opacity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      ))}
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Asteroid belt between Mars and Jupiter                                    */
/* -------------------------------------------------------------------------- */
function AsteroidBelt({ inner = 5.5, outer = 6.6, count = 900, timeScale }) {
  const meshRef = useRef(null);
  const groupRef = useRef(null);

  useLayoutEffect(() => {
    const rng = mulberry32(7);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const a = rng() * Math.PI * 2;
      const t = Math.min(Math.max(0.5 + (rng() + rng() - 1) * 0.5, 0), 1);
      const r = inner + (outer - inner) * t;
      dummy.position.set(Math.cos(a) * r, (rng() - 0.5) * 0.22, Math.sin(a) * r);
      dummy.rotation.set(rng() * 6, rng() * 6, rng() * 6);
      dummy.scale.setScalar(0.012 + Math.pow(rng(), 3) * 0.05);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [count, inner, outer]);

  useFrame((_, delta) => {
    if (groupRef.current) groupRef.current.rotation.y += Math.min(delta, 0.05) * 0.03 * timeScale;
  });

  return (
    <group ref={groupRef}>
      <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#8f867a" roughness={1} flatShading />
      </instancedMesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Scene                                                                     */
/* -------------------------------------------------------------------------- */
function StarSystem({ selectedPlanetId, onPlanetSelect, timeScale }) {
  const visiblePlanets = useMemo(() => planets.filter((planet) => PLANET_VISUALS[planet.id]), []);

  return (
    <group>
      <Sun />
      <AsteroidBelt timeScale={timeScale} />
      {visiblePlanets.map((planet, index) => (
        <PlanetSystem
          key={planet.id}
          planet={planet}
          index={index}
          selected={selectedPlanetId === planet.id}
          onSelect={onPlanetSelect}
          timeScale={timeScale}
        />
      ))}
    </group>
  );
}

export default function SolarSystemScene({ selectedPlanetId, onPlanetSelect }) {
  const timeScale = useMemo(
    () => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0.2 : 1),
    [],
  );

  return (
    <div className="solar-system-canvas-wrap">
      <Canvas camera={{ position: [0, 9, 19], fov: 42, near: 0.1, far: 220 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <color attach="background" args={['#02030a']} />
        <ambientLight intensity={0.22} />
        <Stars radius={120} depth={60} count={4000} factor={4} saturation={0} fade speed={0.4} />
        <StarSystem selectedPlanetId={selectedPlanetId} onPlanetSelect={onPlanetSelect} timeScale={timeScale} />
        <OrbitControls
          enablePan={false}
          enableDamping
          dampingFactor={0.06}
          rotateSpeed={0.6}
          minDistance={7}
          maxDistance={32}
          minPolarAngle={Math.PI / 6}
          maxPolarAngle={Math.PI / 1.75}
        />
      </Canvas>
    </div>
  );
}