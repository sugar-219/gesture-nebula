import * as THREE from "/vendor/three/three.module.js";
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const vertexShader = `
  uniform float uTime;
  uniform float uPointScale;
  uniform float uViewportScale;
  uniform float uExpansion;
  uniform float uFocus;
  uniform float uVictoryStrength;
  uniform float uSurfaceDeform;
  uniform float uAtmosphereDeform;
  attribute float aSize;
  attribute float aGlow;
  attribute float aPhase;
  varying float vGlow;
  varying float vShade;
  varying float vRim;
  varying float vFeature;

  void main() {
    vec3 direction = normalize(position);
    vec3 transformed = position;
    float baseRadius = length(position);

    if (uSurfaceDeform > 0.5) {
      float latitudeWave = sin(direction.y * 15.0 + uTime * 1.4) * 0.025;
      float dualWave =
        uVictoryStrength *
        sin(uTime * 2.4 + direction.x * 8.0 - direction.z * 8.0) * 0.06;
      float radius = (baseRadius + latitudeWave + dualWave) * uExpansion;
      float twist = uFocus * sin(direction.y * 9.0 + uTime * 2.0) * 0.08;
      float cosTwist = cos(twist);
      float sinTwist = sin(twist);
      transformed = vec3(
        direction.x * cosTwist - direction.z * sinTwist,
        direction.y,
        direction.x * sinTwist + direction.z * cosTwist
      ) * radius;
    } else if (uAtmosphereDeform > 0.5) {
      float drift = sin(uTime * 0.85 + aPhase * 3.1) * 0.045;
      float atmosphereExpansion = 0.35 + uExpansion * 0.65;
      transformed = direction * (baseRadius + drift) * atmosphereExpansion;
    }

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vec3 viewNormal = normalize(normalMatrix * direction);
    vec3 viewDirection = normalize(-mvPosition.xyz);
    float diffuse = max(dot(viewNormal, normalize(vec3(-0.42, 0.34, 0.84))), 0.0);
    float twinkle = 0.8 + sin(uTime * 1.55 + aPhase) * 0.2;
    vGlow = aGlow;
    vShade = 0.32 + diffuse * 0.68;
    vRim = pow(1.0 - max(dot(viewNormal, viewDirection), 0.0), 2.2);
    vec3 stormCenter = normalize(vec3(0.72, 0.24, 0.62));
    vec3 riftCenter = normalize(vec3(-0.58, -0.42, 0.69));
    float storm = pow(max(dot(direction, stormCenter), 0.0), 18.0);
    float rift = pow(max(dot(direction, riftCenter), 0.0), 24.0);
    vFeature = storm + rift * 0.7;
    float worldScale = length(modelMatrix[0].xyz);
    gl_PointSize = aSize * twinkle * (uPointScale / -mvPosition.z) * worldScale * uViewportScale;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  uniform vec3 uBlue;
  uniform vec3 uViolet;
  uniform float uOpacity;
  uniform float uSurfaceDeform;
  varying float vGlow;
  varying float vShade;
  varying float vRim;
  varying float vFeature;

  void main() {
    float d = distance(gl_PointCoord, vec2(0.5));
    float halo = 1.0 - smoothstep(0.05, 0.5, d);
    float core = 1.0 - smoothstep(0.0, 0.13, d);
    vec3 color = mix(uBlue, uViolet, vGlow);
    color *= vShade + vRim * 0.48;
    color += uViolet * vRim * 0.24;
    color += mix(uBlue, vec3(1.0), 0.62) * vFeature * 0.72;
    float alpha =
      (halo * (0.34 + vRim * 0.18 + vFeature * 0.2) + core) * uOpacity;
    // 表面掠射角处粒子叠加最多，压低边缘亮度并保留独立光点。
    alpha *= 1.0 - uSurfaceDeform * smoothstep(0.2, 1.0, vRim) * 0.72;
    if (alpha < 0.012) discard;
    gl_FragColor = vec4(color, alpha);
  }
`;

const coreVertexShader = `
  varying vec3 vLocalPosition;
  varying vec3 vViewNormal;
  varying vec3 vViewDirection;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vLocalPosition = position;
    vViewNormal = normalize(normalMatrix * normal);
    vViewDirection = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const coreFragmentShader = `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uFistStrength;
  uniform vec3 uDeep;
  uniform vec3 uBright;
  uniform vec3 uAccent;
  varying vec3 vLocalPosition;
  varying vec3 vViewNormal;
  varying vec3 vViewDirection;

  void main() {
    vec3 normal = normalize(vViewNormal);
    float light = max(dot(normal, normalize(vec3(-0.38, 0.32, 0.87))), 0.0);
    float longitude = atan(vLocalPosition.z, vLocalPosition.x);
    float current =
      sin(longitude * 7.0 + vLocalPosition.y * 5.0 - uTime * 0.22) * 0.5 +
      sin(longitude * 13.0 - vLocalPosition.y * 9.0 + uTime * 0.13) * 0.25;
    float bands = smoothstep(0.05, 0.78, current * 0.5 + 0.5);
    vec3 localDirection = normalize(vLocalPosition);
    float storm = pow(
      max(dot(localDirection, normalize(vec3(0.72, 0.24, 0.62))), 0.0),
      13.0
    );
    float rift = pow(
      max(dot(localDirection, normalize(vec3(-0.58, -0.42, 0.69))), 0.0),
      19.0
    );
    float rim = pow(1.0 - max(dot(normal, normalize(vViewDirection)), 0.0), 2.6);
    vec3 color = mix(uDeep, uBright, light * 0.62 + bands * (0.08 + uEnergy * 0.08));
    color += uAccent * rim * (0.32 + uEnergy * 0.28);
    color += uBright * storm * (0.32 + uEnergy * 0.2);
    color += uAccent * rift * 0.28;
    color += uBright * pow(max(light, 0.0), 4.0) * uEnergy * 0.12;
    color = mix(
      color,
      uDeep * 0.32 + uAccent * rim * 0.045,
      uFistStrength * 0.88
    );
    gl_FragColor = vec4(color, 1.0);
  }
`;

const rimVertexShader = `
  varying vec3 vNormal;
  varying vec3 vViewDirection;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDirection = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const rimFragmentShader = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDirection;

  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDirection))), 2.4);
    gl_FragColor = vec4(uColor, fresnel * uOpacity);
  }
`;

function randomGaussian() {
  return (
    Math.sqrt(-2 * Math.log(Math.max(Math.random(), 0.0001))) *
    Math.cos(TAU * Math.random())
  );
}

function smoothing(rate, delta) {
  return 1 - Math.exp(-rate * delta);
}

function smoothStep01(value) {
  const progress = THREE.MathUtils.clamp(value, 0, 1);
  return progress * progress * (3 - 2 * progress);
}

function createPointMaterial(options = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBlue: { value: new THREE.Color(options.blue ?? "#57c7ff") },
      uViolet: { value: new THREE.Color(options.violet ?? "#b36dff") },
      uOpacity: { value: options.opacity ?? 0.8 },
      uTime: { value: 0 },
      uPointScale: { value: options.pointScale ?? 52 },
      uViewportScale: { value: 1 },
      uExpansion: { value: 1 },
      uFocus: { value: 0 },
      uVictoryStrength: { value: 0 },
      uSurfaceDeform: { value: options.surface ? 1 : 0 },
      uAtmosphereDeform: { value: options.atmosphere ? 1 : 0 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
}

export class Nebula {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(47, 1, 0.1, 100);
    this.camera.position.z = 8.8;
    this.targetCameraZ = 8.8;
    this.cameraZ = 8.8;
    this.cameraKick = 0;
    this.cameraShake = 0;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x010107, 0);
    this.maxPixelRatio = Math.min(window.devicePixelRatio, 1.8);
    this.quality = "auto";
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.pixelRatio = Math.min(this.maxPixelRatio, 1.65);
    this.renderer.setPixelRatio(this.pixelRatio);
    container.appendChild(this.renderer.domElement);

    this.clock = new THREE.Clock();
    this.running = false;
    this.animationFrame = 0;
    this.frameSampleStartedAt = performance.now();
    this.frameSampleCount = 0;
    this.fastFrameSamples = 0;
    this.targetRotation = new THREE.Vector2(0.08, 0);
    this.rotation = new THREE.Vector2(0.08, 0);
    this.rotationMomentum = new THREE.Vector2();
    this.planetSpinAngle = 0;
    this.animationTime = 0;
    this.motionTime = 0;
    this.targetExpansion = 1;
    this.expansion = 1;
    this.targetScale = 1;
    this.planetScale = 1;
    this.targetEnergy = 0.45;
    this.energy = 0.45;
    this.targetFocus = 0;
    this.focus = 0;
    this.mode = "move";
    this.lastMode = "move";
    this.pointEffectStartedAt = -10;
    this.pointCollapse = 0;
    this.pointSplit = 0;
    this.pointBurstAmount = 0;
    this.pointEntryCollapse = 0;
    this.pointEntrySplit = 0;
    this.pointFreshEntry = true;
    this.pointShellStartedAt = -10;
    this.pointShellOpacity = 0;
    this.modeWeights = {
      fist: 0,
      point: 0,
      thumb: 0,
      victory: 0,
    };
    this.pulses = [];
    this.palettes = {
      move: {
        blue: new THREE.Color("#63c9f5"),
        violet: new THREE.Color("#aa82ec"),
        glow: new THREE.Color("#625cce"),
        core: new THREE.Color("#6d66dc"),
      },
      fist: {
        blue: new THREE.Color("#372153"),
        violet: new THREE.Color("#a23e78"),
        glow: new THREE.Color("#4d2869"),
        core: new THREE.Color("#742d5b"),
      },
      point: {
        blue: new THREE.Color("#58ddf4"),
        violet: new THREE.Color("#d9bb72"),
        glow: new THREE.Color("#4ec9ef"),
        core: new THREE.Color("#f4e0a8"),
      },
      thumb: {
        blue: new THREE.Color("#fff0bd"),
        violet: new THREE.Color("#ed9857"),
        glow: new THREE.Color("#efbd68"),
        core: new THREE.Color("#f8e8b4"),
      },
      victory: {
        blue: new THREE.Color("#59dcec"),
        violet: new THREE.Color("#da61d6"),
        glow: new THREE.Color("#966ee0"),
        core: new THREE.Color("#eadcf5"),
      },
    };
    this.gravityPalette = {
      blue: new THREE.Color("#647cff"),
      violet: new THREE.Color("#ff3f91"),
    };

    this.planetScene = new THREE.Group();
    this.planetControl = new THREE.Group();
    this.planetScene.add(this.planetControl);
    this.scene.add(this.planetScene);

    this.createCore();
    this.createSurface();
    this.createInnerDust();
    this.createAtmosphere();
    this.createOrbitSystem();
    this.createSpecialEffects();
    this.createBackgroundStars();
    this.resize();

    window.addEventListener("resize", () => this.resize());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.pause();
      } else {
        this.animate();
      }
    });
  }

  createCore() {
    const coreGeometry = new THREE.SphereGeometry(2.47, 48, 32);
    this.coreMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.45 },
        uFistStrength: { value: 0 },
        uDeep: { value: new THREE.Color("#03040f") },
        uBright: { value: new THREE.Color("#193b78") },
        uAccent: { value: new THREE.Color("#745bff") },
      },
      vertexShader: coreVertexShader,
      fragmentShader: coreFragmentShader,
      depthWrite: true,
    });
    this.darkCore = new THREE.Mesh(coreGeometry, this.coreMaterial);
    this.planetControl.add(this.darkCore);

    const wireMaterial = new THREE.MeshBasicMaterial({
      color: 0x6f8cff,
      transparent: true,
      opacity: 0.055,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.gridSphere = new THREE.Mesh(
      new THREE.SphereGeometry(2.58, 36, 24),
      wireMaterial,
    );
    this.planetControl.add(this.gridSphere);

    this.rimMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color("#6ea8ff") },
        uOpacity: { value: 0.48 },
      },
      vertexShader: rimVertexShader,
      fragmentShader: rimFragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rimShell = new THREE.Mesh(
      new THREE.SphereGeometry(2.66, 56, 36),
      this.rimMaterial,
    );
    this.planetControl.add(this.rimShell);

    const texture = this.makeGlowTexture();
    const makeGlow = (color, opacity, scale) => {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(scale, scale, 1);
      this.planetScene.add(sprite);
      return sprite;
    };

    this.planetGlow = makeGlow(0x5b52e8, 0.24, 8.8);
    this.blueGlow = makeGlow(0x2e9dff, 0.15, 6.4);
    this.blueGlow.position.x = -0.45;
    this.violetGlow = makeGlow(0x9a52ff, 0.14, 6);
    this.violetGlow.position.x = 0.48;
    this.coreGlow = makeGlow(0xe9f3ff, 0.22, 1.6);
  }

  createSurface() {
    const count = 34000;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const glows = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      const y = 1 - (2 * (i + 0.5)) / count;
      const horizontalRadius = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = i * GOLDEN_ANGLE + randomGaussian() * 0.025;
      const x = Math.cos(angle) * horizontalRadius;
      const z = Math.sin(angle) * horizontalRadius;
      const ridge =
        Math.sin(angle * 5 + y * 8) * 0.045 +
        Math.sin(angle * 11 - y * 5) * 0.022;
      const radius = 2.58 + ridge + randomGaussian() * 0.018;

      positions[i3] = x * radius;
      positions[i3 + 1] = y * radius;
      positions[i3 + 2] = z * radius;
      sizes[i] = 0.7 + Math.random() * 2.4;
      glows[i] = THREE.MathUtils.clamp(
        0.25 + Math.random() * 0.55 + (y + 1) * 0.1,
        0,
        1,
      );
      phases[i] = Math.random() * TAU;
    }

    this.surfaceGeometry = new THREE.BufferGeometry();
    this.surfaceGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
    this.surfaceGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(sizes, 1),
    );
    this.surfaceGeometry.setAttribute(
      "aGlow",
      new THREE.BufferAttribute(glows, 1),
    );
    this.surfaceGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(phases, 1),
    );

    this.surfaceMaterial = createPointMaterial({
      blue: "#50c9ff",
      violet: "#bd78ff",
      opacity: 0.92,
      pointScale: 38,
      surface: true,
    });
    this.surfacePoints = new THREE.Points(
      this.surfaceGeometry,
      this.surfaceMaterial,
    );
    this.planetControl.add(this.surfacePoints);
  }

  createInnerDust() {
    const count = 6000;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const glows = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const radius = Math.cbrt(Math.random()) * 2.35;
      const theta = Math.random() * TAU;
      const phi = Math.acos(2 * Math.random() - 1);
      const i3 = i * 3;
      positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = radius * Math.cos(phi);
      positions[i3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      sizes[i] = 0.45 + Math.random() * 1.8;
      glows[i] = Math.random();
      phases[i] = Math.random() * TAU;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aGlow", new THREE.BufferAttribute(glows, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    this.innerMaterial = createPointMaterial({
      blue: "#b8e8ff",
      violet: "#7655ff",
      opacity: 0.34,
      pointScale: 42,
    });
    this.innerDust = new THREE.Points(geometry, this.innerMaterial);
    this.planetControl.add(this.innerDust);
  }

  createAtmosphere() {
    const count = 8200;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const glows = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const horizontalRadius = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = i * GOLDEN_ANGLE * 1.013;
      const x = Math.cos(angle) * horizontalRadius;
      const z = Math.sin(angle) * horizontalRadius;
      const radius = 2.72 + Math.pow(Math.random(), 2.2) * 0.7;
      const i3 = i * 3;

      positions[i3] = x * radius;
      positions[i3 + 1] = y * radius;
      positions[i3 + 2] = z * radius;
      sizes[i] = 0.4 + Math.random() * 1.65;
      glows[i] = 0.3 + Math.random() * 0.7;
      phases[i] = Math.random() * TAU;
    }

    this.atmosphereGeometry = new THREE.BufferGeometry();
    this.atmosphereGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
    this.atmosphereGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(sizes, 1),
    );
    this.atmosphereGeometry.setAttribute(
      "aGlow",
      new THREE.BufferAttribute(glows, 1),
    );
    this.atmosphereGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(phases, 1),
    );

    this.atmosphereMaterial = createPointMaterial({
      blue: "#46a7ff",
      violet: "#8d59ff",
      opacity: 0.32,
      pointScale: 46,
      atmosphere: true,
    });
    this.atmospherePoints = new THREE.Points(
      this.atmosphereGeometry,
      this.atmosphereMaterial,
    );
    this.planetControl.add(this.atmospherePoints);
  }

  createOrbitSystem() {
    const count = 2600;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const glows = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * TAU;
      const radius = 3.2 + randomGaussian() * 0.22;
      const i3 = i * 3;
      positions[i3] = Math.cos(angle) * radius;
      positions[i3 + 1] = randomGaussian() * 0.075;
      positions[i3 + 2] = Math.sin(angle) * radius;
      sizes[i] = 0.5 + Math.random() * 1.9;
      glows[i] = Math.random();
      phases[i] = Math.random() * TAU;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aGlow", new THREE.BufferAttribute(glows, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    this.orbitMaterial = createPointMaterial({
      blue: "#71cfff",
      violet: "#c094ff",
      opacity: 0.5,
      pointScale: 42,
    });
    this.orbitParticles = new THREE.Points(geometry, this.orbitMaterial);
    this.orbitParticles.rotation.set(1.08, 0.22, 0.28);
    this.planetScene.add(this.orbitParticles);

    const vortexCount = 6200;
    const vortexPositions = new Float32Array(vortexCount * 3);
    const vortexSizes = new Float32Array(vortexCount);
    const vortexGlows = new Float32Array(vortexCount);
    const vortexPhases = new Float32Array(vortexCount);

    for (let i = 0; i < vortexCount; i += 1) {
      const arm = i % 4;
      const progress = Math.pow(Math.random(), 0.72);
      const radius = 1.55 + progress * 5.25 + randomGaussian() * 0.09;
      const angle =
        progress * 6.4 +
        arm * (TAU / 4) + Math.sin(progress * 8 + arm) * 0.13 +
        randomGaussian() * (0.07 + progress * 0.09);
      const spread = 0.04 + progress * 0.1;
      const i3 = i * 3;

      vortexPositions[i3] = Math.cos(angle) * radius;
      vortexPositions[i3 + 1] = randomGaussian() * spread + Math.sin(angle * 2 + progress * 3) * progress * 0.16;
      vortexPositions[i3 + 2] = Math.sin(angle) * radius;
      vortexSizes[i] = 0.6 + progress * 1.35 + Math.random() * 0.85;
      vortexGlows[i] = 0.4 + progress * 0.6;
      vortexPhases[i] = Math.random() * TAU;
    }

    const vortexGeometry = new THREE.BufferGeometry();
    vortexGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(vortexPositions, 3),
    );
    vortexGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(vortexSizes, 1),
    );
    vortexGeometry.setAttribute(
      "aGlow",
      new THREE.BufferAttribute(vortexGlows, 1),
    );
    vortexGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(vortexPhases, 1),
    );
    this.gravityMaterial = createPointMaterial({
      blue: "#647cff",
      violet: "#ff3f91",
      opacity: 0,
      pointScale: 60,
    });
    this.gravityVortex = new THREE.Points(
      vortexGeometry,
      this.gravityMaterial,
    );
    this.gravityVortex.rotation.set(1.08, 0.22, 0.18);
    this.planetScene.add(this.gravityVortex);
  }

  createSpecialEffects() {
    const haloCount = 2100;
    const haloPositions = new Float32Array(haloCount * 3);
    const haloSizes = new Float32Array(haloCount);
    const haloGlows = new Float32Array(haloCount);
    const haloPhases = new Float32Array(haloCount);

    for (let i = 0; i < haloCount; i += 1) {
      const arc = i % 5;
      const progress = Math.random();
      const angle = arc * 1.24 + progress * (0.42 + (arc % 3) * 0.09);
      const arch = Math.pow(Math.sin(progress * Math.PI), 0.8);
      const radius = 2.67 + arch * (0.32 + (arc % 3) * 0.13);
      const inclination = Math.sin(arc * 2.1) * 0.32;
      const i3 = i * 3;

      haloPositions[i3] = Math.cos(angle) * radius + randomGaussian() * 0.045;
      haloPositions[i3 + 1] = Math.sin(angle) * radius + randomGaussian() * 0.045;
      haloPositions[i3 + 2] = Math.sin(angle) * inclination + randomGaussian() * 0.08;
      haloSizes[i] = 0.4 + Math.random() * 1.05;
      haloGlows[i] = 0.18 + arch * 0.55 + Math.random() * 0.18;
      haloPhases[i] = Math.random() * TAU;
    }

    const haloGeometry = new THREE.BufferGeometry();
    haloGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(haloPositions, 3),
    );
    haloGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(haloSizes, 1),
    );
    haloGeometry.setAttribute(
      "aGlow",
      new THREE.BufferAttribute(haloGlows, 1),
    );
    haloGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(haloPhases, 1),
    );
    this.solarHaloMaterial = createPointMaterial({
      blue: "#fff2a6",
      violet: "#ff8b39",
      opacity: 0,
      pointScale: 45,
    });
    this.solarHalo = new THREE.Points(
      haloGeometry,
      this.solarHaloMaterial,
    );
    this.solarHalo.rotation.set(0.12, 0.08, -0.22);
    this.planetScene.add(this.solarHalo);

    const burstCount = 2200;
    const burstPositions = new Float32Array(burstCount * 3);
    const burstSizes = new Float32Array(burstCount);
    const burstGlows = new Float32Array(burstCount);
    const burstPhases = new Float32Array(burstCount);

    for (let i = 0; i < burstCount; i += 1) {
      const theta = Math.random() * TAU;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 0.72 + Math.pow(Math.random(), 2.2) * 0.28;
      const i3 = i * 3;

      burstPositions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      burstPositions[i3 + 1] = radius * Math.cos(phi);
      burstPositions[i3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      burstSizes[i] = 0.65 + Math.random() * 2.65;
      burstGlows[i] = Math.random();
      burstPhases[i] = Math.random() * TAU;
    }

    const burstGeometry = new THREE.BufferGeometry();
    burstGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(burstPositions, 3),
    );
    burstGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(burstSizes, 1),
    );
    burstGeometry.setAttribute(
      "aGlow",
      new THREE.BufferAttribute(burstGlows, 1),
    );
    burstGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(burstPhases, 1),
    );
    this.starburstMaterial = createPointMaterial({
      blue: "#62e9ff",
      violet: "#ffd875",
      opacity: 0,
      pointScale: 64,
    });
    this.starburst = new THREE.Points(
      burstGeometry,
      this.starburstMaterial,
    );
    this.starburst.visible = false;
    this.planetScene.add(this.starburst);

    const fragmentCount = 3000;
    const fragmentPositions = new Float32Array(fragmentCount * 3);
    const fragmentSizes = new Float32Array(fragmentCount);
    const fragmentGlows = new Float32Array(fragmentCount);
    const fragmentPhases = new Float32Array(fragmentCount);

    for (let i = 0; i < fragmentCount; i += 1) {
      const shellParticle = i < fragmentCount * 0.78;
      const radius = shellParticle
        ? 0.96 + randomGaussian() * 0.035
        : Math.cbrt(Math.random()) * 0.9;
      const theta = Math.random() * TAU;
      const phi = Math.acos(2 * Math.random() - 1);
      const i3 = i * 3;

      fragmentPositions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      fragmentPositions[i3 + 1] = radius * Math.cos(phi);
      fragmentPositions[i3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      fragmentSizes[i] = shellParticle
        ? 0.65 + Math.random() * 2.2
        : 0.45 + Math.random() * 1.65;
      fragmentGlows[i] = shellParticle
        ? 0.28 + Math.random() * 0.72
        : Math.random() * 0.62;
      fragmentPhases[i] = Math.random() * TAU;
    }

    const fragmentGeometry = new THREE.BufferGeometry();
    fragmentGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(fragmentPositions, 3),
    );
    fragmentGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(fragmentSizes, 1),
    );
    fragmentGeometry.setAttribute(
      "aGlow",
      new THREE.BufferAttribute(fragmentGlows, 1),
    );
    fragmentGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(fragmentPhases, 1),
    );

    const fragmentSpecs = [
      {
        anchor: [-0.2, 0.15, 1.15],
        scale: 0.46,
        blue: "#59f0ff",
        violet: "#327dff",
      },
      {
        anchor: [1.15, 2.0, -1.1],
        scale: 0.55,
        blue: "#7ba6ff",
        violet: "#5941ff",
      },
      {
        anchor: [-1.1, 1.95, 0.5],
        scale: 0.76,
        blue: "#b49aff",
        violet: "#7445dc",
      },
      {
        anchor: [-2.3, -0.15, -0.85],
        scale: 0.66,
        blue: "#ff91e8",
        violet: "#c33dba",
      },
      {
        anchor: [-1.15, -2.0, 0.9],
        scale: 0.58,
        blue: "#fff2a8",
        violet: "#ffb43d",
      },
      {
        anchor: [1.15, -1.85, -0.7],
        scale: 0.85,
        blue: "#ffb48b",
        violet: "#ff5574",
      },
      {
        anchor: [2.3, 0.2, 1.05],
        scale: 0.48,
        blue: "#efffff",
        violet: "#72d9ff",
      },
    ];

    const fragmentGlowTexture = this.makeGlowTexture();
    this.fragmentField = new THREE.Group();
    this.fragmentField.visible = false;
    this.planetScene.add(this.fragmentField);
    this.starFragments = fragmentSpecs.map((spec, index) => {
      const group = new THREE.Group();
      const material = createPointMaterial({
        blue: spec.blue,
        violet: spec.violet,
        opacity: 0,
        pointScale: 58,
      });
      const particles = new THREE.Points(fragmentGeometry, material);
      group.add(particles);

      const glowMaterial = new THREE.SpriteMaterial({
        map: fragmentGlowTexture,
        color: spec.violet,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glow = new THREE.Sprite(glowMaterial);
      glow.scale.set(2.55, 2.55, 1);
      group.add(glow);

      group.scale.setScalar(0.04);
      this.fragmentField.add(group);

      return {
        group,
        particles,
        material,
        glow,
        anchor: new THREE.Vector3(...spec.anchor),
        scale: spec.scale,
        phase: index * 0.93,
        spin: 0.22 + index * 0.035,
      };
    });

    const makeBinaryStar = (blue, violet, ringColor) => {
      const group = new THREE.Group();
      const count = 1200;
      const positions = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const glows = new Float32Array(count);
      const phases = new Float32Array(count);

      for (let i = 0; i < count; i += 1) {
        const coreParticle = i < count * 0.28;
        const radius = coreParticle
          ? 0.06 + Math.pow(Math.random(), 0.65) * 0.3
          : 0.18 + Math.pow(Math.random(), 1.8) * 0.72;
        const theta = Math.random() * TAU;
        const phi = Math.acos(2 * Math.random() - 1);
        const flatten = coreParticle ? 1 : 0.46 + Math.random() * 0.28;
        const i3 = i * 3;
        positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
        positions[i3 + 1] = radius * Math.cos(phi) * flatten;
        positions[i3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
        sizes[i] = coreParticle
          ? 0.8 + Math.random() * 1.6
          : 0.5 + Math.random() * 1.8;
        glows[i] = coreParticle ? 0.15 + Math.random() * 0.35 : Math.random();
        phases[i] = Math.random() * TAU;
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(positions, 3),
      );
      geometry.setAttribute(
        "aSize",
        new THREE.BufferAttribute(sizes, 1),
      );
      geometry.setAttribute(
        "aGlow",
        new THREE.BufferAttribute(glows, 1),
      );
      geometry.setAttribute(
        "aPhase",
        new THREE.BufferAttribute(phases, 1),
      );
      const pointMaterial = createPointMaterial({
        blue,
        violet,
        opacity: 0,
        pointScale: 58,
      });
      const particles = new THREE.Points(geometry, pointMaterial);
      group.add(particles);

      const ringMaterial = new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.014, 6, 120),
        ringMaterial,
      );
      const innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.43, 0.008, 6, 100),
        ringMaterial.clone(),
      );
      outerRing.rotation.x = 1.12;
      innerRing.rotation.set(0.55, 1.1, -0.34);
      group.add(outerRing, innerRing);

      const glowMaterial = new THREE.SpriteMaterial({
        map: this.makeGlowTexture(),
        color: ringColor,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glow = new THREE.Sprite(glowMaterial);
      glow.scale.set(2.2, 2.2, 1);
      group.add(glow);

      const tailCount = 280;
      const tailPositions = new Float32Array(tailCount * 3);
      const tailSizes = new Float32Array(tailCount);
      const tailGlows = new Float32Array(tailCount);
      const tailPhases = new Float32Array(tailCount);
      for (let i = 0; i < tailCount; i += 1) {
        const progress = i / tailCount;
        const spread = (1 - progress) * 0.22;
        const i3 = i * 3;
        tailPositions[i3] = -0.15 - progress * 1.65;
        tailPositions[i3 + 1] = randomGaussian() * spread;
        tailPositions[i3 + 2] = randomGaussian() * spread;
        tailSizes[i] = 0.45 + (1 - progress) * 1.7;
        tailGlows[i] = progress;
        tailPhases[i] = Math.random() * TAU;
      }
      const tailGeometry = new THREE.BufferGeometry();
      tailGeometry.setAttribute(
        "position",
        new THREE.BufferAttribute(tailPositions, 3),
      );
      tailGeometry.setAttribute(
        "aSize",
        new THREE.BufferAttribute(tailSizes, 1),
      );
      tailGeometry.setAttribute(
        "aGlow",
        new THREE.BufferAttribute(tailGlows, 1),
      );
      tailGeometry.setAttribute(
        "aPhase",
        new THREE.BufferAttribute(tailPhases, 1),
      );
      const tailMaterial = createPointMaterial({
        blue,
        violet,
        opacity: 0,
        pointScale: 46,
      });
      const tail = new THREE.Points(tailGeometry, tailMaterial);
      group.add(tail);

      this.planetScene.add(group);
      return {
        group,
        particles,
        material: pointMaterial,
        outerRing,
        innerRing,
        glow,
        tail,
        tailMaterial,
      };
    };

    this.cyanBinary = makeBinaryStar("#7be9ff", "#24dfff", 0x40efff);
    this.magentaBinary = makeBinaryStar("#f397df", "#ff3dcc", 0xff48d8);

    this.binaryXAxis = new THREE.Vector3(1, 0, 0);
    this.cyanTangent = new THREE.Vector3();
    this.magentaTangent = new THREE.Vector3();
  }

  createBackgroundStars() {
    const count = 1200;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const glows = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 12;
      positions[i * 3 + 2] = -3 - Math.random() * 8;
      sizes[i] = 0.3 + Math.random() * 1.45;
      glows[i] = Math.random();
      phases[i] = Math.random() * TAU;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aGlow", new THREE.BufferAttribute(glows, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    this.starMaterial = createPointMaterial({
      blue: "#aee3ff",
      violet: "#d1c0ff",
      opacity: 0.34,
      pointScale: 42,
    });
    this.stars = new THREE.Points(geometry, this.starMaterial);
    this.scene.add(this.stars);
  }

  makeGlowTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, "rgba(248, 251, 255, 0.96)");
    gradient.addColorStop(0.08, "rgba(174, 210, 255, 0.7)");
    gradient.addColorStop(0.24, "rgba(105, 90, 236, 0.34)");
    gradient.addColorStop(0.62, "rgba(65, 42, 166, 0.09)");
    gradient.addColorStop(1, "rgba(10, 8, 42, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }

  setInteraction({ x, y, mode = "move" }) {
    const nextY = THREE.MathUtils.clamp(x * 4.4, -2.85, 2.85);
    const nextX = THREE.MathUtils.clamp(-y * 3.15, -1.42, 1.42);
    this.rotationMomentum.x = THREE.MathUtils.lerp(
      this.rotationMomentum.x,
      nextX - this.targetRotation.x,
      0.34,
    );
    this.rotationMomentum.y = THREE.MathUtils.lerp(
      this.rotationMomentum.y,
      nextY - this.targetRotation.y,
      0.34,
    );
    this.targetRotation.set(nextX, nextY);
    this.mode = mode;

    if (mode === "point") {
      this.targetExpansion = 1.02;
      this.targetScale = 1.01;
      this.targetEnergy = 0.82;
      this.targetFocus = 0.18;
    } else if (mode === "fist") {
      this.targetExpansion = 0.2;
      this.targetScale = 0.86;
      this.targetEnergy = 0.5;
      this.targetFocus = 0.62;
    } else if (mode === "thumb") {
      this.targetExpansion = 0.98;
      this.targetScale = 1.02;
      this.targetEnergy = 0.86;
      this.targetFocus = 0.12;
    } else if (mode === "victory") {
      this.targetExpansion = 1.04;
      this.targetScale = 1.04;
      this.targetEnergy = 0.88;
      this.targetFocus = 0.46;
    } else {
      this.targetExpansion = 1;
      this.targetScale = 1;
      this.targetEnergy = 0.5;
      this.targetFocus = 0;
    }

    if (mode !== this.lastMode) {
      if (mode === "fist") this.emitPulse("implode", 0xc477ff);
      if (mode === "point") {
        this.pointEffectStartedAt = this.animationTime;
        this.pointEntryCollapse = this.pointCollapse;
        this.pointEntrySplit = this.pointSplit;
        this.pointFreshEntry = this.pointCollapse < 0.01 && this.pointSplit < 0.01;
        if (this.pointFreshEntry) this.pointShellStartedAt = this.animationTime;
      }
      if (mode === "thumb") this.emitPulse("awaken", 0xffd66e);
      if (mode === "victory") this.emitPulse("split", 0xff55dc);
      this.cameraKick =
        mode === "fist"
          ? 0.22
          : mode === "point"
            ? -0.14
            : mode === "thumb"
              ? -0.08
              : mode === "victory"
                ? -0.07
                : 0;
      this.cameraShake =
        mode === "point" ? 0.04 : mode === "fist" ? 0.03 : 0.018;
      this.lastMode = mode;
    }
  }

  emitPulse(type, color) {
    if (this.motionPreference.matches) return;
    const geometry = new THREE.SphereGeometry(2.9, 20, 12);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.28,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    const initialScale = type === "implode" ? 1.85 : 0.72;
    mesh.scale.setScalar(initialScale);
    this.planetScene.add(mesh);
    this.pulses.push({ mesh, age: 0, type });
  }

  updatePulses(delta) {
    for (let i = this.pulses.length - 1; i >= 0; i -= 1) {
      const pulse = this.pulses[i];
      pulse.age += delta;
      const progress = pulse.age / 1.2;
      let scale;

      if (pulse.type === "implode") {
        scale = 1.85 - progress * 1.55;
      } else if (pulse.type === "awaken") {
        scale = 0.78 + progress * 2.15;
        pulse.mesh.rotation.y += delta * 2.4;
      } else if (pulse.type === "split") {
        scale = 0.7 + Math.sin(progress * Math.PI) * 0.8;
        pulse.mesh.rotation.z += delta * 3.2;
      } else {
        scale = 0.72 + progress * 1.65;
      }

      pulse.mesh.scale.setScalar(Math.max(0.08, scale));
      pulse.mesh.material.opacity = Math.max(0, (1 - progress) * 0.24);

      if (progress >= 1) {
        this.planetScene.remove(pulse.mesh);
        pulse.mesh.geometry.dispose();
        pulse.mesh.material.dispose();
        this.pulses.splice(i, 1);
      }
    }
  }

  animate() {
    if (this.running || document.hidden) return;
    this.running = true;
    this.clock.getDelta();
    this.frameSampleStartedAt = performance.now();
    this.frameSampleCount = 0;
    this.renderFrame();
  }

  pause() {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
  }

  renderFrame() {
    if (!this.running) return;

    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.animationTime += delta;
    const reducedMotion = this.motionPreference.matches;
    const motionDelta = delta * (reducedMotion ? 0.25 : 1);
    this.motionTime += motionDelta;
    const elapsed = this.motionTime;
    const motionBlend = smoothing(3.4, delta);
    const effectBlend = smoothing(3.2, delta);
    const colorBlend = smoothing(2.9, delta);
    this.rotation.lerp(this.targetRotation, smoothing(6.2, delta));
    this.rotationMomentum.multiplyScalar(Math.exp(-5.2 * delta));
    this.expansion = THREE.MathUtils.lerp(
      this.expansion,
      this.targetExpansion,
      motionBlend,
    );
    this.planetScale = THREE.MathUtils.lerp(
      this.planetScale,
      this.targetScale,
      motionBlend,
    );
    this.energy = THREE.MathUtils.lerp(
      this.energy,
      this.targetEnergy,
      smoothing(3.2, delta),
    );
    this.focus = THREE.MathUtils.lerp(
      this.focus,
      this.targetFocus,
      motionBlend,
    );

    for (const key of Object.keys(this.modeWeights)) {
      this.modeWeights[key] = THREE.MathUtils.lerp(
        this.modeWeights[key],
        this.mode === key ? 1 : 0,
        effectBlend,
      );
    }

    this.updatePulses(delta);

    const fistWeight = this.modeWeights.fist;
    const pointWeight = this.modeWeights.point;
    const thumbWeight = this.modeWeights.thumb;
    const victoryWeight = this.modeWeights.victory;

    for (const material of [this.surfaceMaterial, this.atmosphereMaterial]) {
      material.uniforms.uExpansion.value = this.expansion;
      material.uniforms.uFocus.value = this.focus;
      material.uniforms.uVictoryStrength.value = victoryWeight;
    }

    const pointAge = Math.max(0, this.animationTime - this.pointEffectStartedAt);
    const collapseProgress = smoothStep01(pointAge / 0.36);
    const burstLinear = THREE.MathUtils.clamp((pointAge - 0.48) / 0.38, 0, 1);
    const burstProgress = 1 - Math.pow(1 - burstLinear, 3);
    this.pointCollapse = this.mode === "point"
      ? THREE.MathUtils.lerp(this.pointEntryCollapse, 1, collapseProgress)
      : THREE.MathUtils.lerp(this.pointCollapse, 0, effectBlend);
    this.pointSplit = this.mode === "point"
      ? THREE.MathUtils.lerp(this.pointEntrySplit, 1, burstProgress)
      : THREE.MathUtils.lerp(this.pointSplit, 0, effectBlend);
    const splitWeight = this.pointSplit;
    const burstAccent = this.pointFreshEntry && !reducedMotion ? 1 : 0;
    this.pointBurstAmount = this.mode === "point" && burstAccent
      ? Math.sin(burstLinear * Math.PI)
      : THREE.MathUtils.lerp(this.pointBurstAmount, 0, effectBlend);
    const splitSpread =
      splitWeight +
      this.pointBurstAmount * splitWeight * 0.38;
    const collapseWeight = this.pointCollapse;
    const mainBodyScale = Math.max(0, 1 - collapseWeight * 1.08);
    const burstFlash =
      this.mode === "point"
        ? Math.exp(-Math.pow((pointAge - 0.5) / 0.075, 2)) * burstAccent
        : 0;
    const burstShellProgress = THREE.MathUtils.clamp(
      (this.animationTime - this.pointShellStartedAt - 0.47) / 0.62, 0, 1,
    );
    const burstShellEase = 1 - Math.pow(1 - burstShellProgress, 2);
    const burstShellOpacity =
      this.mode === "point"
        ? Math.pow(Math.sin(burstShellProgress * Math.PI), 1.35) * (this.pointFreshEntry ? 1 : 0) * (reducedMotion ? 0.18 : 1)
        : 0;
    this.cameraKick = Math.min(this.cameraKick, -burstFlash * 0.24);
    this.cameraShake = Math.max(this.cameraShake, burstFlash * 0.085);

    this.pointShellOpacity = THREE.MathUtils.lerp(this.pointShellOpacity, burstShellOpacity, smoothing(20, delta));
    this.starburst.visible = this.pointShellOpacity > 0.008;
    if (this.starburst.visible) {
      this.starburst.scale.setScalar(0.18 + burstShellEase * 4.55);
      this.starburst.rotation.x = elapsed * 0.54;
      this.starburst.rotation.y = -elapsed * 0.42;
      this.starburstMaterial.uniforms.uTime.value = elapsed;
      this.starburstMaterial.uniforms.uOpacity.value =
        this.pointShellOpacity * pointWeight * 0.72;
    }

    this.fragmentField.visible = splitWeight > 0.004;
    if (this.fragmentField.visible) {
      this.fragmentField.rotation.x =
        0.06 + this.rotation.x * 0.035 + Math.sin(elapsed * 0.22) * 0.045;
      this.fragmentField.rotation.y =
        -0.05 + this.rotation.y * 0.025 +
        Math.sin(elapsed * 0.16) * 0.05;
      this.fragmentField.rotation.z =
        elapsed * 0.105 + Math.sin(elapsed * 0.18) * 0.045;

      for (let i = 0; i < this.starFragments.length; i += 1) {
        const fragment = this.starFragments[i];
        const driftX =
          Math.sin(elapsed * (0.4 + i * 0.015) + fragment.phase) *
          (0.09 + (i % 3) * 0.015) *
          splitWeight;
        const driftY =
          Math.cos(elapsed * (0.46 + i * 0.012) + fragment.phase * 1.3) *
          (0.075 + (i % 2) * 0.02) *
          splitWeight;
        const driftZ =
          Math.sin(elapsed * (0.32 + i * 0.01) - fragment.phase) *
          0.28 *
          splitWeight;
        const pulse =
          1 +
          Math.sin(elapsed * 1.6 + fragment.phase) * 0.035 * splitWeight +
          this.pointBurstAmount * 0.2;

        fragment.group.position.set(
          fragment.anchor.x * splitSpread + driftX,
          fragment.anchor.y * splitSpread + driftY,
          fragment.anchor.z * splitSpread + driftZ,
        );
        fragment.group.scale.setScalar(
          fragment.scale * splitWeight * pulse,
        );
        fragment.particles.rotation.x =
          elapsed * fragment.spin * (i % 2 === 0 ? 1 : -1);
        fragment.particles.rotation.y =
          -elapsed * (fragment.spin * 0.72) + fragment.phase;
        fragment.material.uniforms.uTime.value = elapsed;
        fragment.material.uniforms.uOpacity.value = THREE.MathUtils.lerp(
          fragment.material.uniforms.uOpacity.value,
          splitWeight * (0.62 + (i % 3) * 0.055) *
            (0.88 + fragment.group.position.z * 0.1),
          effectBlend,
        );
        fragment.glow.material.opacity = THREE.MathUtils.lerp(
          fragment.glow.material.opacity,
          splitWeight * (0.09 + (i % 2) * 0.025),
          effectBlend,
        );
      }
    }

    this.planetControl.rotation.x =
      this.rotation.x + this.rotationMomentum.x * 0.24;
    const planetSpin =
      0.068 +
      fistWeight * 0.02 +
      pointWeight * 0.055 -
      thumbWeight * 0.025 +
      victoryWeight * 0.038;
    this.planetSpinAngle += motionDelta * planetSpin;
    this.planetControl.rotation.y =
      this.rotation.y + this.rotationMomentum.y * 0.24 + this.planetSpinAngle;
    this.planetControl.rotation.z = Math.sin(elapsed * 0.18) * 0.035;
    this.planetControl.visible = mainBodyScale > 0.006;
    const effectRadius =
      2.9 + fistWeight * 4.3 + pointWeight * 0.35 + victoryWeight * 2.0;
    this.planetScene.scale.setScalar(
      (this.baseScale / effectRadius) * this.planetScale,
    );
    this.darkCore.scale.setScalar(
      Math.max(
        THREE.MathUtils.lerp(0.28, 0.14, fistWeight),
        this.expansion * 0.97,
      ) * mainBodyScale,
    );
    this.surfacePoints.scale.setScalar(mainBodyScale);
    this.gridSphere.scale.setScalar(
      Math.max(
        THREE.MathUtils.lerp(0.3, 0.15, fistWeight),
        this.expansion,
      ) * mainBodyScale,
    );
    this.rimShell.scale.setScalar(
      Math.max(
        THREE.MathUtils.lerp(0.32, 0.16, fistWeight),
        this.expansion,
      ) * mainBodyScale,
    );
    this.innerDust.scale.setScalar((1 + fistWeight * 0.12) * mainBodyScale);
    this.atmospherePoints.scale.setScalar(
      (1 + fistWeight * 2.05) * mainBodyScale,
    );

    if (reducedMotion) {
      this.cameraKick = 0;
      this.cameraShake = 0;
    }
    this.cameraKick = THREE.MathUtils.lerp(
      this.cameraKick,
      0,
      smoothing(2.9, delta),
    );
    this.cameraShake = THREE.MathUtils.lerp(
      this.cameraShake,
      0,
      smoothing(5.5, delta),
    );
    this.cameraZ = THREE.MathUtils.lerp(
      this.cameraZ,
      this.targetCameraZ + this.cameraKick,
      smoothing(4.4, delta),
    );
    this.camera.position.z = this.cameraZ;
    this.camera.position.x =
      Math.sin(elapsed * 31.0) * this.cameraShake +
      Math.sin(elapsed * 18.0) * this.cameraShake * 0.35;
    this.camera.position.y =
      Math.cos(elapsed * 27.0) * this.cameraShake * 0.62;

    this.innerDust.rotation.y = -elapsed * 0.11;
    this.innerDust.rotation.x = elapsed * 0.035;
    this.atmospherePoints.rotation.y +=
      motionDelta * (0.022 + pointWeight * 0.026 + victoryWeight * 0.014);
    this.gridSphere.rotation.y = -elapsed * 0.035;
    this.orbitParticles.rotation.z += motionDelta * (0.085 + fistWeight * 0.48);
    this.solarHaloMaterial.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      this.solarHaloMaterial.uniforms.uOpacity.value,
      thumbWeight * 0.5,
      effectBlend,
    );
    this.solarHalo.visible = this.solarHaloMaterial.uniforms.uOpacity.value > 0.002;
    if (this.solarHalo.visible) {
      this.solarHalo.rotation.z = -0.22 + elapsed * 0.16;
      const haloPulse = 1 + thumbWeight * (0.04 + Math.sin(elapsed * 2.8) * 0.025);
      this.solarHalo.scale.setScalar(haloPulse);
      this.solarHaloMaterial.uniforms.uTime.value = elapsed;
    }

    const orbitScale =
      1 +
      fistWeight * 1.05 +
      thumbWeight * 0.12 +
      victoryWeight * 0.2;
    const orbitOpacity =
      (0.12 +
        this.energy * 0.11 +
        fistWeight * 0.32 +
        victoryWeight * 0.26 +
        thumbWeight * 0.1) *
      (1 - pointWeight * 0.78);
    this.orbitParticles.scale.setScalar(
      THREE.MathUtils.lerp(
        this.orbitParticles.scale.x,
        orbitScale,
        effectBlend,
      ),
    );
    this.orbitMaterial.uniforms.uOpacity.value = orbitOpacity;
    this.gravityMaterial.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      this.gravityMaterial.uniforms.uOpacity.value,
      fistWeight * 0.82,
      effectBlend,
    );
    this.gravityVortex.visible = this.gravityMaterial.uniforms.uOpacity.value > 0.002;
    if (this.gravityVortex.visible) {
      this.gravityVortex.rotation.y -= motionDelta * (0.08 + fistWeight * 0.46);
      this.gravityVortex.scale.setScalar(1 + fistWeight * 0.18);
      this.gravityMaterial.uniforms.uTime.value = elapsed;
    }

    const binaryVisible =
      this.mode === "victory" ||
      victoryWeight > 0.002 ||
      this.cyanBinary.material.uniforms.uOpacity.value > 0.002;
    this.cyanBinary.group.visible = binaryVisible;
    this.magentaBinary.group.visible = binaryVisible;
    if (binaryVisible) {
      const satelliteAngle = elapsed * 0.92;
      const satelliteX = Math.cos(satelliteAngle) * 4.5;
      const satelliteY = Math.sin(satelliteAngle) * 4.15;
      const satelliteZ = Math.sin(satelliteAngle) * 1.0;
      this.cyanBinary.group.position.set(
        satelliteX,
        satelliteY,
        satelliteZ,
      );
      this.magentaBinary.group.position.set(
        -satelliteX,
        -satelliteY,
        -satelliteZ,
      );

      this.cyanTangent
        .set(
        -Math.sin(satelliteAngle) * 4.5,
        Math.cos(satelliteAngle) * 4.15,
        Math.cos(satelliteAngle) * 1.0,
        )
        .normalize();
      this.magentaTangent.copy(this.cyanTangent).negate();
      this.cyanBinary.tail.quaternion.setFromUnitVectors(
        this.binaryXAxis,
        this.cyanTangent,
      );
      this.magentaBinary.tail.quaternion.setFromUnitVectors(
        this.binaryXAxis,
        this.magentaTangent,
      );

      for (const binary of [this.cyanBinary, this.magentaBinary]) {
        binary.material.uniforms.uOpacity.value = THREE.MathUtils.lerp(
          binary.material.uniforms.uOpacity.value,
          victoryWeight * 0.62,
          effectBlend,
        );
        binary.tailMaterial.uniforms.uOpacity.value = THREE.MathUtils.lerp(
          binary.tailMaterial.uniforms.uOpacity.value,
          victoryWeight * 0.42,
          effectBlend,
        );
        binary.outerRing.material.opacity = THREE.MathUtils.lerp(
          binary.outerRing.material.opacity,
          victoryWeight * 0.5,
          effectBlend,
        );
        binary.innerRing.material.opacity = THREE.MathUtils.lerp(
          binary.innerRing.material.opacity,
          victoryWeight * 0.34,
          effectBlend,
        );
        binary.glow.material.opacity = THREE.MathUtils.lerp(
          binary.glow.material.opacity,
          victoryWeight * 0.3,
          effectBlend,
        );
        binary.material.uniforms.uTime.value = elapsed;
        binary.tailMaterial.uniforms.uTime.value = elapsed;
        binary.particles.rotation.y += motionDelta * 0.64;
        binary.particles.rotation.z -= motionDelta * 0.31;
        binary.outerRing.rotation.z += motionDelta * 1.5;
        binary.innerRing.rotation.x -= motionDelta * 1.1;
        const binaryPulse =
          0.82 + victoryWeight * (0.18 + Math.sin(elapsed * 4.8) * 0.06);
        binary.group.scale.setScalar(binaryPulse);
      }
    }

    this.planetGlow.scale.setScalar(
      8 +
        this.energy * 2.4 +
        fistWeight * 1.4 +
        pointWeight * 1.8 +
        burstFlash * 3.2,
    );
    this.planetGlow.material.opacity =
      0.12 +
      this.energy * 0.17 -
      fistWeight * 0.16 -
      pointWeight * 0.16 +
      burstFlash * 0.22;
    this.blueGlow.material.opacity =
      0.08 +
      this.energy * 0.1 -
      fistWeight * 0.1 -
      pointWeight * 0.08 +
      burstFlash * 0.12;
    this.violetGlow.material.opacity =
      0.07 +
      this.energy * 0.09 -
      fistWeight * 0.09 -
      pointWeight * 0.07 +
      burstFlash * 0.1;
    const coreGlowBaseScale =
      1.55 - fistWeight * 0.4 + thumbWeight * 0.82;
    const coreGlowBaseOpacity =
      0.22 + this.energy * 0.16 - fistWeight * 0.3 - thumbWeight * 0.1;
    this.coreGlow.scale.setScalar(THREE.MathUtils.lerp(this.coreGlow.scale.x,
      this.mode === "point"
        ? 0.12 + burstFlash * 2.4
        : coreGlowBaseScale * (1 - pointWeight),
      effectBlend,
    ));
    this.coreGlow.material.opacity = THREE.MathUtils.lerp(this.coreGlow.material.opacity,
      this.mode === "point"
        ? burstFlash * 0.48
        : Math.max(0, coreGlowBaseOpacity * (1 - pointWeight)),
      effectBlend,
    );
    this.gridSphere.material.opacity =
      (0.01 + this.energy * 0.008 + victoryWeight * 0.01) * (1 - thumbWeight * 0.9);

    const palette = this.palettes[this.mode] ?? this.palettes.move;
    this.surfaceMaterial.uniforms.uBlue.value.lerp(palette.blue, colorBlend);
    this.surfaceMaterial.uniforms.uViolet.value.lerp(
      palette.violet,
      colorBlend,
    );
    this.atmosphereMaterial.uniforms.uBlue.value.lerp(
      palette.blue,
      colorBlend,
    );
    this.atmosphereMaterial.uniforms.uViolet.value.lerp(
      palette.violet,
      colorBlend,
    );
    this.orbitMaterial.uniforms.uBlue.value.lerp(palette.blue, colorBlend);
    this.orbitMaterial.uniforms.uViolet.value.lerp(
      palette.violet,
      colorBlend,
    );
    this.gravityMaterial.uniforms.uBlue.value.lerp(
      this.gravityPalette.blue,
      colorBlend,
    );
    this.gravityMaterial.uniforms.uViolet.value.lerp(
      this.gravityPalette.violet,
      colorBlend,
    );
    this.planetGlow.material.color.lerp(palette.glow, colorBlend);
    this.blueGlow.material.color.lerp(palette.blue, colorBlend);
    this.violetGlow.material.color.lerp(palette.violet, colorBlend);
    this.coreGlow.material.color.lerp(palette.core, colorBlend);
    this.coreMaterial.uniforms.uBright.value.lerp(palette.blue, colorBlend);
    this.coreMaterial.uniforms.uAccent.value.lerp(
      palette.violet,
      colorBlend,
    );
    this.rimMaterial.uniforms.uColor.value.lerp(palette.blue, colorBlend);
    this.coreMaterial.uniforms.uTime.value = elapsed;
    this.coreMaterial.uniforms.uEnergy.value = this.energy;
    this.coreMaterial.uniforms.uFistStrength.value = fistWeight;
    this.rimMaterial.uniforms.uOpacity.value =
      0.12 + this.energy * 0.1 - fistWeight * 0.1 - pointWeight * 0.1;

    this.surfaceMaterial.uniforms.uOpacity.value =
      (0.4 + this.energy * 0.18 - fistWeight * 0.26) *
      (1 - pointWeight * 0.86);
    this.innerMaterial.uniforms.uOpacity.value =
      (0.26 - fistWeight * 0.03) * (1 - pointWeight * 0.84);
    this.atmosphereMaterial.uniforms.uOpacity.value =
      (0.25 + fistWeight * 0.26 + thumbWeight * 0.03) *
      (1 - pointWeight * 0.82);
    this.surfaceMaterial.uniforms.uTime.value = elapsed;
    this.innerMaterial.uniforms.uTime.value = elapsed;
    this.atmosphereMaterial.uniforms.uTime.value = elapsed;
    this.orbitMaterial.uniforms.uTime.value = elapsed;
    this.starMaterial.uniforms.uTime.value = elapsed;
    this.stars.rotation.y = elapsed * 0.0015;

    this.renderer.render(this.scene, this.camera);
    this.updatePerformance();
    this.animationFrame = requestAnimationFrame(() => this.renderFrame());
  }

  updatePerformance() {
    this.frameSampleCount += 1;
    const now = performance.now();
    const duration = now - this.frameSampleStartedAt;
    if (duration < 2200) return;

    const fps = (this.frameSampleCount * 1000) / duration;
    let nextPixelRatio = this.pixelRatio;
    const minimumRatio = Math.min(0.75, this.maxPixelRatio);
    if (fps < 48 && this.pixelRatio > minimumRatio) {
      nextPixelRatio = Math.max(minimumRatio, this.pixelRatio - 0.12);
      this.fastFrameSamples = 0;
    } else if (fps > 58 && this.pixelRatio < this.maxPixelRatio) {
      this.fastFrameSamples += 1;
      if (this.fastFrameSamples >= 3) {
        nextPixelRatio = Math.min(this.maxPixelRatio, this.pixelRatio + 0.06);
        this.fastFrameSamples = 0;
      }
    } else {
      this.fastFrameSamples = 0;
    }

    if (nextPixelRatio !== this.pixelRatio) {
      this.pixelRatio = nextPixelRatio;
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.setSize(
        this.container.clientWidth,
        this.container.clientHeight,
        false,
      );
      this.updateDetail();
    }

    this.frameSampleStartedAt = now;
    this.frameSampleCount = 0;
  }

  setQuality(quality) {
    this.quality = quality;
    this.maxPixelRatio = Math.min(window.devicePixelRatio, quality === "low" ? 1 : 1.8);
    this.pixelRatio = Math.min(this.maxPixelRatio, quality === "low" ? 0.85 : 1.65);
    this.fastFrameSamples = 0;
    this.frameSampleCount = 0;
    this.frameSampleStartedAt = performance.now();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.updateDetail();
    this.resize();
  }

  updateDetail() {
    const ratio = this.quality === "low" || this.pixelRatio <= 0.9 ? 0.6 : 1;
    for (const points of [this.stars, this.innerDust, this.atmospherePoints, this.orbitParticles, this.gravityVortex]) {
      points.geometry.setDrawRange(0, Math.floor(points.geometry.attributes.position.count * ratio));
    }
  }

  resize() {
    const { clientWidth, clientHeight } = this.container;
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight, false);

    const bounds = document.querySelector(".scene-bounds");
    const left = bounds.offsetLeft;
    const top = bounds.offsetTop;
    const width = bounds.offsetWidth;
    const height = bounds.offsetHeight;
    const right = left + width;
    const bottom = top + height;
    this.camera.setViewOffset(
      clientWidth,
      clientHeight,
      clientWidth / 2 - (left + right) / 2,
      clientHeight / 2 - (top + bottom) / 2,
      clientWidth,
      clientHeight,
    );
    // 预留近侧粒子的透视放大和切换时的轻微镜头推进。
    const worldHeight =
      2 * this.targetCameraZ * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.baseScale = (Math.min(width, height) / clientHeight) * worldHeight * 0.48;
    this.scene.traverse((object) => {
      const viewportScale = object.material?.uniforms?.uViewportScale;
      if (viewportScale) viewportScale.value = clientHeight / 900;
    });
  }
}
