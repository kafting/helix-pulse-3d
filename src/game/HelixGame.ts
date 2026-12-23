import * as THREE from 'three';
import { SoundEngine } from './audio';
import { HapticsEngine } from './haptics';
import { getBallSkinById, getThemeById } from './themes';
import type {
  BallSkin,
  GameCallbacks,
  GameState,
  SaveData,
  SegmentType,
  ThemeConfig,
} from './types';

const SLOTS_PER_RING = 12;
const SEGMENT_ARC = (Math.PI * 2) / SLOTS_PER_RING;
const GAP_FORGIVENESS = 0.068;

const PILLAR_RADIUS = 1.02;
const RING_INNER_RADIUS = 1.05;
const RING_OUTER_RADIUS = 2.68;
const RING_THICKNESS = 0.42;
const RING_SPACING = 2.55;

const BALL_ORBIT_Z = 1.88;
const BALL_RADIUS = 0.34;

const GRAVITY = -36;
const BOUNCE_VELOCITY = 11.4;
const MAX_FALL_SPEED = -27;
const DRAG_SENSITIVITY = 0.0095;
const INERTIA_DAMPING = 0.9;
const FEVER_THRESHOLD = 2;

const TWO_PI = Math.PI * 2;

function normalizeAngle(angle: number): number {
  let a = angle % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a;
}

interface RingData {
  index: number;
  y: number;
  group: THREE.Group;
  segments: SegmentType[];
  meshes: (THREE.Mesh | null)[];
  passed: boolean;
  shattered: boolean;
  rotSpeed: number;
  oscAmp: number;
  oscSpeed: number;
  oscPhase: number;
  gemMesh: THREE.Mesh | null;
  gemCollected: boolean;
  gemSlot: number;
}

interface ShardParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravityScale: number;
}

interface TrailParticle {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export class HelixGame {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private callbacks: GameCallbacks;
  private sound: SoundEngine;
  private haptics: HapticsEngine;
  private save: SaveData;

  private theme: ThemeConfig;
  private ballSkin: BallSkin;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.Fog;
  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private towerGroup: THREE.Group;
  private pillarMesh: THREE.Mesh;
  private finishGroup: THREE.Group;
  private ballGroup: THREE.Group;
  private ballMesh: THREE.Mesh;
  private ballLight: THREE.PointLight;
  private fxGroup: THREE.Group;
  private splashGroup: THREE.Group;

  // Shared geometries & materials
  private wedgeGeo: THREE.BufferGeometry;
  private edgeGeo: THREE.BufferGeometry;
  private gemGeo: THREE.BufferGeometry;
  private splashGeo: THREE.BufferGeometry;
  private confettiGeo: THREE.BufferGeometry;
  private trailGeo: THREE.BufferGeometry;

  private safeMat: THREE.MeshStandardMaterial;
  private safeEdgeMat: THREE.MeshStandardMaterial;
  private hazardMat: THREE.MeshStandardMaterial;
  private pillarMat: THREE.MeshStandardMaterial;
  private finishMat: THREE.MeshStandardMaterial;
  private finishAccentMat: THREE.MeshStandardMaterial;
  private gemMat: THREE.MeshStandardMaterial;
  private ballMat: THREE.MeshStandardMaterial;
  private splashMat: THREE.MeshBasicMaterial;

  // State
  private state: GameState = 'menu';
  private level = 1;
  private totalRings = 24;
  private score = 0;
  private combo = 0;
  private passedRings = 0;
  private isFever = false;

  private rings: RingData[] = [];
  private shards: ShardParticle[] = [];
  private trails: TrailParticle[] = [];
  private finishY = -50;

  // Ball physics
  private ballY = 1.6;
  private ballVy = 0;
  private squashTimer = 0;
  private trailSpawnTimer = 0;

  // Camera
  private cameraY = 4.6;
  private shakeIntensity = 0;

  // Input / Rotation
  private isDragging = false;
  private lastPointerX = 0;
  private rotVelocity = 0;
  private keys = { left: false, right: false };

  // Loop
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private disposed = false;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    save: SaveData,
    sound: SoundEngine,
    haptics: HapticsEngine,
    callbacks: GameCallbacks,
  ) {
    this.container = container;
    this.canvas = canvas;
    this.save = save;
    this.sound = sound;
    this.haptics = haptics;
    this.callbacks = callbacks;

    this.theme = getThemeById(save.selectedThemeId);
    this.ballSkin = getBallSkinById(save.selectedBallId);
    this.level = save.level;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    // Scene
    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(this.theme.fogColor, 18, 44);
    this.scene.fog = this.fog;

    // Camera
    this.camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.1, 80);
    this.camera.position.set(0, 4.6, 10.6);
    this.camera.lookAt(0, -1.6, 0);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x1a1e3c, 1.05);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.dirLight.position.set(5.5, 12, 8.5);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 36;
    const d = 6;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.001;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(this.theme.safeEdgeColor, 0.65);
    this.rimLight.position.set(-6, 4, -6);
    this.scene.add(this.rimLight);

    // Shared geometries
    this.wedgeGeo = this.createWedgeGeometry(RING_INNER_RADIUS, RING_OUTER_RADIUS, SEGMENT_ARC - 0.025, RING_THICKNESS);
    this.edgeGeo = this.createEdgeStripGeometry(RING_OUTER_RADIUS - 0.12, RING_OUTER_RADIUS + 0.015, SEGMENT_ARC - 0.025, 0.09);
    this.gemGeo = new THREE.OctahedronGeometry(0.28, 0);
    this.splashGeo = new THREE.CircleGeometry(0.42, 16);
    this.splashGeo.rotateX(-Math.PI / 2);
    this.confettiGeo = new THREE.BoxGeometry(0.16, 0.24, 0.06);
    this.trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.56, 10, 10);

    // Materials
    this.safeMat = new THREE.MeshStandardMaterial({
      color: this.theme.safeColor,
      roughness: 0.38,
      metalness: 0.22,
    });
    this.safeEdgeMat = new THREE.MeshStandardMaterial({
      color: this.theme.safeEdgeColor,
      emissive: this.theme.safeEdgeColor,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.3,
    });
    this.hazardMat = new THREE.MeshStandardMaterial({
      color: this.theme.hazardColor,
      emissive: this.theme.hazardEmissive,
      emissiveIntensity: 0.6,
      roughness: 0.28,
      metalness: 0.25,
    });
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: this.theme.pillarColor,
      emissive: this.theme.pillarEmissive,
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.2,
    });
    this.finishMat = new THREE.MeshStandardMaterial({
      color: this.theme.finishColor,
      emissive: this.theme.finishColor,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.4,
    });
    this.finishAccentMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.15,
    });
    this.gemMat = new THREE.MeshStandardMaterial({
      color: this.theme.gemColor,
      emissive: this.theme.gemColor,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.6,
    });
    this.ballMat = new THREE.MeshStandardMaterial({
      color: this.ballSkin.color,
      emissive: this.ballSkin.emissive,
      emissiveIntensity: this.ballSkin.emissiveIntensity,
      metalness: this.ballSkin.metalness,
      roughness: this.ballSkin.roughness,
    });
    this.splashMat = new THREE.MeshBasicMaterial({
      color: this.ballSkin.splashColor,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    // Groups
    this.towerGroup = new THREE.Group();
    this.scene.add(this.towerGroup);

    this.pillarMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, 1, 28),
      this.pillarMat,
    );
    this.pillarMesh.receiveShadow = true;
    this.towerGroup.add(this.pillarMesh);

    this.finishGroup = new THREE.Group();
    this.buildFinishPlatform();
    this.towerGroup.add(this.finishGroup);

    this.splashGroup = new THREE.Group();
    this.towerGroup.add(this.splashGroup);

    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);

    // Ball
    this.ballGroup = new THREE.Group();
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 28, 28), this.ballMat);
    this.ballMesh.castShadow = true;
    this.ballGroup.add(this.ballMesh);

    this.ballLight = new THREE.PointLight(this.ballSkin.emissive, 2.2, 6.5);
    this.ballLight.position.set(0, 0.25, 0.45);
    this.ballGroup.add(this.ballLight);

    this.ballGroup.position.set(0, this.ballY, BALL_ORBIT_Z);
    this.scene.add(this.ballGroup);

    // Initial theme & tower
    this.applyTheme(this.theme.id);
    this.buildLevel(this.level);

    // Events
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();

    // Start render loop
    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  private createWedgeGeometry(
    innerR: number,
    outerR: number,
    arcAngle: number,
    thickness: number,
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, arcAngle, false);
    shape.absarc(0, 0, innerR, arcAngle, 0, true);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 14,
    });
    // Maps (x, y, z) -> (x, -z, y): top face sits at y=0, extends down to y=-thickness
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  private createEdgeStripGeometry(
    innerR: number,
    outerR: number,
    arcAngle: number,
    thickness: number,
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, arcAngle, false);
    shape.absarc(0, 0, innerR, arcAngle, 0, true);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 14,
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  private buildFinishPlatform(): void {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(RING_OUTER_RADIUS + 0.18, RING_OUTER_RADIUS + 0.18, 0.55, 36),
      this.finishMat,
    );
    base.position.y = -0.275;
    base.receiveShadow = true;
    this.finishGroup.add(base);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(RING_OUTER_RADIUS * 0.72, 0.08, 12, 40),
      this.finishAccentMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    this.finishGroup.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(RING_OUTER_RADIUS * 0.48, 0.06, 10, 32),
      this.finishAccentMat,
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.02;
    this.finishGroup.add(innerRing);
  }

  private clearDynamicObjects(): void {
    for (const ring of this.rings) {
      this.towerGroup.remove(ring.group);
    }
    this.rings = [];

    while (this.splashGroup.children.length > 0) {
      this.splashGroup.remove(this.splashGroup.children[0]);
    }

    for (const s of this.shards) {
      this.fxGroup.remove(s.mesh);
    }
    this.shards = [];

    for (const t of this.trails) {
      this.fxGroup.remove(t.mesh);
    }
    this.trails = [];
  }

  private buildLevel(level: number): void {
    this.clearDynamicObjects();

    this.level = level;
    this.totalRings = 24 + Math.min((level - 1) * 3, 30);
    this.passedRings = 0;
    this.combo = 0;
    this.isFever = false;
    this.rotVelocity = 0;
    this.towerGroup.rotation.y = 0;

    // Position pillar & finish
    const towerHeight = this.totalRings * RING_SPACING + 16;
    this.finishY = -this.totalRings * RING_SPACING;
    this.pillarMesh.scale.set(1, towerHeight, 1);
    this.pillarMesh.position.y = this.finishY + towerHeight / 2 - 4;
    this.finishGroup.position.y = this.finishY;

    // Hazard probability scales gently with level
    const hazardChance = Math.min(0.16 + (level - 1) * 0.032, 0.42);
    const movingRingChance = level >= 3 ? Math.min(0.18 + (level - 3) * 0.05, 0.5) : 0;

    for (let i = 0; i < this.totalRings; i++) {
      const y = -i * RING_SPACING;
      const group = new THREE.Group();
      group.position.y = y;

      const segments = new Array<SegmentType>(SLOTS_PER_RING).fill('safe');

      if (i === 0) {
        // Guaranteed safe start directly under the ball (slot 3 = Math.PI/2..2*PI/3)
        // Put a generous 3-slot gap opposite/nearby so the player sees how to turn
        const gapStart = 6;
        segments[gapStart] = 'empty';
        segments[(gapStart + 1) % SLOTS_PER_RING] = 'empty';
        segments[(gapStart + 2) % SLOTS_PER_RING] = 'empty';
      } else {
        const gapCount = i < 4 ? 3 : Math.random() < 0.35 ? 2 : 3;
        const gapStart = Math.floor(Math.random() * SLOTS_PER_RING);
        for (let g = 0; g < gapCount; g++) {
          segments[(gapStart + g) % SLOTS_PER_RING] = 'empty';
        }

        // Occasional secondary gap for faster combo lines
        if (i >= 5 && Math.random() < 0.25) {
          const secondGap = (gapStart + 6) % SLOTS_PER_RING;
          segments[secondGap] = 'empty';
          segments[(secondGap + 1) % SLOTS_PER_RING] = 'empty';
        }

        // Place hazards ensuring at least 4 safe slots remain
        let safeCount = segments.filter((s) => s === 'safe').length;
        const maxHazards = Math.min(level >= 2 ? 3 : 2, Math.max(0, safeCount - 4));
        let hazardsPlaced = 0;

        for (let s = 0; s < SLOTS_PER_RING && hazardsPlaced < maxHazards; s++) {
          if (segments[s] === 'safe' && Math.random() < hazardChance) {
            segments[s] = 'hazard';
            hazardsPlaced++;
            safeCount--;
          }
        }
      }

      const meshes: (THREE.Mesh | null)[] = new Array(SLOTS_PER_RING).fill(null);

      for (let s = 0; s < SLOTS_PER_RING; s++) {
        const type = segments[s];
        if (type === 'empty') continue;

        const mesh = new THREE.Mesh(
          this.wedgeGeo,
          type === 'hazard' ? this.hazardMat : this.safeMat,
        );
        mesh.rotation.y = -s * SEGMENT_ARC;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        if (type === 'safe') {
          const edge = new THREE.Mesh(this.edgeGeo, this.safeEdgeMat);
          edge.position.y = 0.015;
          mesh.add(edge);
        }

        group.add(mesh);
        meshes[s] = mesh;
      }

      // Collectible gem hovering above a gap or safe slot
      let gemMesh: THREE.Mesh | null = null;
      let gemSlot = -1;
      if (i > 0 && i < this.totalRings - 1 && Math.random() < 0.34) {
        const emptySlots: number[] = [];
        for (let s = 0; s < SLOTS_PER_RING; s++) {
          if (segments[s] === 'empty') emptySlots.push(s);
        }
        if (emptySlots.length > 0) {
          gemSlot = emptySlots[Math.floor(Math.random() * emptySlots.length)];
          const angle = (gemSlot + 0.5) * SEGMENT_ARC;
          gemMesh = new THREE.Mesh(this.gemGeo, this.gemMat);
          gemMesh.position.set(
            Math.cos(angle) * BALL_ORBIT_Z,
            0.72,
            Math.sin(angle) * BALL_ORBIT_Z,
          );
          group.add(gemMesh);
        }
      }

      let rotSpeed = 0;
      let oscAmp = 0;
      let oscSpeed = 0;
      if (i >= 2 && Math.random() < movingRingChance) {
        if (Math.random() < 0.5) {
          rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.45);
        } else {
          oscAmp = 0.45 + Math.random() * 0.45;
          oscSpeed = 1.2 + Math.random() * 0.9;
        }
      }

      this.towerGroup.add(group);
      this.rings.push({
        index: i,
        y,
        group,
        segments,
        meshes,
        passed: false,
        shattered: false,
        rotSpeed,
        oscAmp,
        oscSpeed,
        oscPhase: Math.random() * TWO_PI,
        gemMesh,
        gemCollected: false,
        gemSlot,
      });
    }

    // Reset ball & camera
    this.ballY = 1.45;
    this.ballVy = 0;
    this.ballGroup.position.set(0, this.ballY, BALL_ORBIT_Z);
    this.ballGroup.scale.set(1, 1, 1);
    this.updateBallVisuals();

    this.cameraY = 4.55;
    this.shakeIntensity = 0;
    this.updateCamera(1);

    this.callbacks.onProgressChange(0, this.level);
  }

  private updateBallVisuals(): void {
    if (this.isFever) {
      this.ballMat.color.setHex(this.theme.feverColor);
      this.ballMat.emissive.setHex(this.theme.feverColor);
      this.ballMat.emissiveIntensity = this.theme.isLight ? 0.65 : 1.1;
      this.ballLight.color.setHex(this.theme.feverColor);
      this.ballLight.intensity = this.theme.isLight ? 2.4 : 4.2;
    } else {
      this.ballMat.color.setHex(this.ballSkin.color);
      this.ballMat.emissive.setHex(this.ballSkin.emissive);
      this.ballMat.emissiveIntensity = this.theme.isLight
        ? Math.min(this.ballSkin.emissiveIntensity, 0.22)
        : this.ballSkin.emissiveIntensity;
      this.ballLight.color.setHex(this.ballSkin.emissive);
      this.ballLight.intensity = this.theme.isLight ? 1.1 : 2.2;
    }
  }

  public applyTheme(themeId: string): void {
    this.theme = getThemeById(themeId);
    const isLight = Boolean(this.theme.isLight);
    document.body.classList.toggle('theme-light', isLight);

    this.fog.color.setHex(this.theme.fogColor);
    this.safeMat.color.setHex(this.theme.safeColor);
    this.safeMat.roughness = isLight ? 0.48 : 0.38;
    this.safeMat.metalness = isLight ? 0.06 : 0.22;

    this.safeEdgeMat.color.setHex(this.theme.safeEdgeColor);
    this.safeEdgeMat.emissive.setHex(this.theme.safeEdgeColor);
    this.safeEdgeMat.emissiveIntensity = isLight ? 0.12 : 0.55;

    this.hazardMat.color.setHex(this.theme.hazardColor);
    this.hazardMat.emissive.setHex(this.theme.hazardEmissive);
    this.hazardMat.emissiveIntensity = isLight ? 0.14 : 0.6;

    this.pillarMat.color.setHex(this.theme.pillarColor);
    this.pillarMat.emissive.setHex(this.theme.pillarEmissive);
    this.pillarMat.emissiveIntensity = isLight ? 0.04 : 0.25;
    this.pillarMat.roughness = isLight ? 0.6 : 0.45;
    this.pillarMat.metalness = isLight ? 0.04 : 0.2;

    this.finishMat.color.setHex(this.theme.finishColor);
    this.finishMat.emissive.setHex(this.theme.finishColor);
    this.finishMat.emissiveIntensity = isLight ? 0.12 : 0.35;

    this.gemMat.color.setHex(this.theme.gemColor);
    this.gemMat.emissive.setHex(this.theme.gemColor);
    this.gemMat.emissiveIntensity = isLight ? 0.2 : 0.55;

    if (isLight) {
      this.hemiLight.color.setHex(0xfffcf7);
      this.hemiLight.groundColor.setHex(0xd8c7b2);
      this.hemiLight.intensity = 1.45;
      this.dirLight.color.setHex(0xfff7eb);
      this.dirLight.intensity = 1.2;
      this.rimLight.color.setHex(0xf5dfc4);
      this.rimLight.intensity = 0.7;
    } else {
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x1a1e3c);
      this.hemiLight.intensity = 1.05;
      this.dirLight.color.setHex(0xffffff);
      this.dirLight.intensity = 1.35;
      this.rimLight.color.setHex(this.theme.safeEdgeColor);
      this.rimLight.intensity = 0.65;
    }

    this.updateBallVisuals();

    this.container.style.setProperty('--bg-top', this.theme.skyTop);
    this.container.style.setProperty('--bg-bottom', this.theme.skyBottom);
    this.container.style.setProperty('--accent', this.theme.accentHex);
    this.container.style.setProperty('--accent-2', this.theme.accent2Hex);
  }

  public applyBallSkin(skinId: string): void {
    this.ballSkin = getBallSkinById(skinId);
    this.ballMat.metalness = this.ballSkin.metalness;
    this.ballMat.roughness = this.ballSkin.roughness;
    this.splashMat.color.setHex(this.ballSkin.splashColor);
    this.updateBallVisuals();
  }

  public startNewGame(keepScore = false): void {
    this.sound.unlock();
    if (!keepScore) {
      this.score = 0;
      this.callbacks.onScoreChange(this.score);
    }
    this.buildLevel(this.level);
    this.setState('playing');
  }

  public startNextLevel(): void {
    this.sound.unlock();
    this.level = this.save.level;
    this.buildLevel(this.level);
    this.setState('playing');
  }

  public restartLevel(): void {
    this.sound.unlock();
    this.score = 0;
    this.callbacks.onScoreChange(this.score);
    this.buildLevel(this.level);
    this.setState('playing');
  }

  public goToMenu(): void {
    this.level = this.save.level;
    this.score = 0;
    this.callbacks.onScoreChange(this.score);
    this.buildLevel(this.level);
    this.setState('menu');
  }

  public pause(): void {
    if (this.state !== 'playing') return;
    this.isDragging = false;
    this.setState('paused');
  }

  public resume(): void {
    if (this.state !== 'paused') return;
    this.sound.unlock();
    this.lastFrameTime = performance.now();
    this.setState('playing');
  }

  public getState(): GameState {
    return this.state;
  }

  public syncSave(save: SaveData): void {
    this.save = save;
    this.level = save.level;
    this.applyTheme(save.selectedThemeId);
    this.applyBallSkin(save.selectedBallId);
  }

  private setState(next: GameState): void {
    this.state = next;
    this.callbacks.onStateChange(next);
  }

  private spawnSplash(ring: RingData, localAngle: number): void {
    const splash = new THREE.Mesh(this.splashGeo, this.splashMat);
    splash.position.set(
      Math.cos(localAngle) * BALL_ORBIT_Z,
      0.036,
      Math.sin(localAngle) * BALL_ORBIT_Z,
    );
    const scale = 0.78 + Math.random() * 0.38;
    splash.scale.set(scale, 1, scale);
    ring.group.add(splash);

    // Keep ring clean
    if (ring.group.children.length > SLOTS_PER_RING + 6) {
      const oldest = ring.group.children.find((c) => c instanceof THREE.Mesh && c.geometry === this.splashGeo);
      if (oldest) ring.group.remove(oldest);
    }
  }

  private shatterRing(ring: RingData, isSmash: boolean): void {
    if (ring.shattered) return;
    ring.shattered = true;
    ring.passed = true;

    const totalRot = this.towerGroup.rotation.y + ring.group.rotation.y;

    for (let s = 0; s < SLOTS_PER_RING; s++) {
      const mesh = ring.meshes[s];
      if (!mesh) continue;

      const worldPos = new THREE.Vector3();
      const worldQuat = new THREE.Quaternion();
      mesh.getWorldPosition(worldPos);
      mesh.getWorldQuaternion(worldQuat);

      ring.group.remove(mesh);
      ring.meshes[s] = null;

      mesh.position.copy(worldPos);
      mesh.quaternion.copy(worldQuat);
      this.fxGroup.add(mesh);

      const midAngle = normalizeAngle((s + 0.5) * SEGMENT_ARC - totalRot);
      const speed = isSmash ? 7.5 + Math.random() * 4 : 4.2 + Math.random() * 2.5;
      const vx = Math.cos(midAngle) * speed;
      const vz = Math.sin(midAngle) * speed;
      const vy = (isSmash ? 4.5 : 2.2) + Math.random() * 2.6;

      this.shards.push({
        mesh,
        vel: new THREE.Vector3(vx, vy, vz),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6,
        ),
        life: 0,
        maxLife: 0.72,
        gravityScale: 0.9,
      });
    }

    if (ring.gemMesh && !ring.gemCollected) {
      ring.gemCollected = true;
      ring.group.remove(ring.gemMesh);
      ring.gemMesh = null;
      this.addGem();
    }
  }

  private spawnConfetti(): void {
    const colors = [0x00f2fe, 0xffd166, 0xff2e63, 0x72efdd, 0xffffff, 0xc77dff];
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.position.set(0, this.finishY + 1.0, BALL_ORBIT_Z * 0.4);
      const angle = Math.random() * TWO_PI;
      const speed = 2.5 + Math.random() * 5.2;
      this.fxGroup.add(mesh);
      this.shards.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          6.5 + Math.random() * 6.5,
          Math.sin(angle) * speed,
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
        ),
        life: 0,
        maxLife: 1.9,
        gravityScale: 0.38,
      });
    }
  }

  private spawnTrail(): void {
    const mat = new THREE.MeshBasicMaterial({
      color: this.isFever ? this.theme.feverColor : this.ballSkin.splashColor,
      transparent: true,
      opacity: this.isFever ? 0.72 : 0.38,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.trailGeo, mat);
    mesh.position.copy(this.ballGroup.position);
    this.fxGroup.add(mesh);
    this.trails.push({ mesh, life: 0, maxLife: this.isFever ? 0.28 : 0.18 });
  }

  private addScore(points: number): void {
    this.score += points;
    this.callbacks.onScoreChange(this.score);
  }

  private addGem(): void {
    this.save.gems += 1;
    this.sound.playGem();
    this.haptics.light();
    this.callbacks.onGemCollected(this.save.gems);
  }

  private getSlotAtBall(ring: RingData): { slot: number; localAngle: number; type: SegmentType } {
    const totalRot = this.towerGroup.rotation.y + ring.group.rotation.y;
    const localAngle = normalizeAngle(Math.PI / 2 + totalRot);
    const exactSlot = localAngle / SEGMENT_ARC;
    const slot = Math.floor(exactSlot) % SLOTS_PER_RING;
    let type = ring.segments[slot];

    // Forgiving edge check near empty gaps
    const frac = exactSlot - Math.floor(exactSlot);
    const distFromStart = frac * SEGMENT_ARC;
    const distFromEnd = (1 - frac) * SEGMENT_ARC;
    if (type !== 'empty') {
      if (distFromStart < GAP_FORGIVENESS) {
        const prevSlot = (slot - 1 + SLOTS_PER_RING) % SLOTS_PER_RING;
        if (ring.segments[prevSlot] === 'empty') type = 'empty';
      } else if (distFromEnd < GAP_FORGIVENESS) {
        const nextSlot = (slot + 1) % SLOTS_PER_RING;
        if (ring.segments[nextSlot] === 'empty') type = 'empty';
      }
    }

    return { slot, localAngle, type };
  }

  private stepPhysics(dt: number): void {
    // Keyboard rotation support
    if (this.keys.left) this.rotVelocity -= 18 * dt;
    if (this.keys.right) this.rotVelocity += 18 * dt;

    if (!this.isDragging) {
      this.towerGroup.rotation.y += this.rotVelocity * dt;
      this.rotVelocity *= Math.pow(INERTIA_DAMPING, dt * 60);
      if (Math.abs(this.rotVelocity) < 0.004) this.rotVelocity = 0;
    }

    // Update moving rings & spin gems
    for (const ring of this.rings) {
      if (ring.shattered) continue;
      if (ring.rotSpeed !== 0) {
        ring.group.rotation.y += ring.rotSpeed * dt;
      } else if (ring.oscAmp !== 0) {
        ring.group.rotation.y = Math.sin(this.elapsedTime * ring.oscSpeed + ring.oscPhase) * ring.oscAmp;
      }
      if (ring.gemMesh && !ring.gemCollected) {
        ring.gemMesh.rotation.y += 2.6 * dt;
        ring.gemMesh.position.y = 0.72 + Math.sin(this.elapsedTime * 3.8 + ring.index) * 0.1;
      }
    }

    // Ball gravity
    const prevY = this.ballY;
    this.ballVy = Math.max(this.ballVy + GRAVITY * dt, MAX_FALL_SPEED);
    this.ballY += this.ballVy * dt;

    // Collect gems when near them
    for (const ring of this.rings) {
      if (ring.shattered || ring.gemCollected || !ring.gemMesh) continue;
      if (Math.abs(this.ballY - (ring.y + 0.72)) < 0.72) {
        const { localAngle } = this.getSlotAtBall(ring);
        const gemAngle = (ring.gemSlot + 0.5) * SEGMENT_ARC;
        const diff = Math.abs(Math.atan2(Math.sin(localAngle - gemAngle), Math.cos(localAngle - gemAngle)));
        if (diff < 0.42) {
          ring.gemCollected = true;
          ring.group.remove(ring.gemMesh);
          ring.gemMesh = null;
          this.addGem();
          this.addScore(25);
        }
      }
    }

    // Check ring collisions only when falling
    if (this.ballVy < 0) {
      const prevBottom = prevY - BALL_RADIUS;
      const currBottom = this.ballY - BALL_RADIUS;

      for (const ring of this.rings) {
        if (ring.shattered) continue;

        if (prevBottom >= ring.y - 0.12 && currBottom <= ring.y) {
          const { localAngle, type } = this.getSlotAtBall(ring);

          if (type === 'empty') {
            if (!ring.passed) {
              ring.passed = true;
              this.passedRings += 1;
              this.combo += 1;
              const wasFever = this.isFever;
              this.isFever = this.combo >= FEVER_THRESHOLD;
              if (this.isFever !== wasFever) {
                this.updateBallVisuals();
              }

              this.addScore(10 * this.level * this.combo);
              this.sound.playPass(this.combo);
              this.haptics.light();
              this.shatterRing(ring, false);
              this.callbacks.onProgressChange(
                Math.min(this.passedRings / this.totalRings, 1),
                this.level,
              );
              if (this.combo >= 2) {
                this.callbacks.onCombo(this.combo, false);
              }
            }
            continue;
          }

          // Hit a wedge!
          if (this.isFever) {
            // FEVER SMASH destroys the entire ring (even hazards!)
            this.isFever = false;
            this.combo = 0;
            this.updateBallVisuals();
            this.ballY = ring.y + BALL_RADIUS;
            this.ballVy = BOUNCE_VELOCITY * 1.04;
            this.squashTimer = 0.2;
            this.shakeIntensity = 0.34;
            this.passedRings += 1;
            this.addScore(35 * this.level);
            this.sound.playSmash();
            this.haptics.heavy();
            this.shatterRing(ring, true);
            this.callbacks.onCombo(0, true);
            this.callbacks.onProgressChange(
              Math.min(this.passedRings / this.totalRings, 1),
              this.level,
            );
            break;
          }

          if (type === 'hazard') {
            this.ballY = ring.y + BALL_RADIUS;
            this.sound.playHazard();
            this.haptics.error();
            this.shakeIntensity = 0.42;
            this.triggerGameOver();
            return;
          }

          // Normal safe bounce
          this.ballY = ring.y + BALL_RADIUS;
          this.ballVy = BOUNCE_VELOCITY;
          this.combo = 0;
          this.isFever = false;
          this.squashTimer = 0.16;
          this.sound.playBounce();
          this.haptics.light();
          this.spawnSplash(ring, localAngle);
          break;
        }
      }

      // Check finish platform
      if (currBottom <= this.finishY) {
        this.ballY = this.finishY + BALL_RADIUS;
        this.ballVy = 0;
        this.triggerLevelClear();
        return;
      }
    }

    // Update trail while falling fast or in fever
    if (this.ballVy < -5 || this.isFever) {
      this.trailSpawnTimer += dt;
      if (this.trailSpawnTimer >= (this.isFever ? 0.025 : 0.045)) {
        this.trailSpawnTimer = 0;
        this.spawnTrail();
      }
    }

    // Squash & stretch animation
    this.ballGroup.position.y = this.ballY;
    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const t = this.squashTimer / 0.16;
      const sx = 1 + 0.28 * t;
      const sy = 1 - 0.3 * t;
      this.ballGroup.scale.set(sx, sy, sx);
    } else {
      const stretch = Math.min(Math.abs(this.ballVy) / 55, 0.2);
      this.ballGroup.scale.set(1 - stretch * 0.45, 1 + stretch, 1 - stretch * 0.45);
    }

    // Downward-only smooth camera follow
    const desiredCamY = this.ballY + 3.45;
    if (desiredCamY < this.cameraY) {
      this.cameraY += (desiredCamY - this.cameraY) * Math.min(1, dt * 8.5);
    }
  }

  private triggerGameOver(): void {
    const progressPct = Math.round(Math.min(this.passedRings / this.totalRings, 1) * 100);
    const isNewRecord = this.score > this.save.bestScore;
    if (isNewRecord) {
      this.save.bestScore = this.score;
    }
    this.setState('gameover');
    this.callbacks.onGameOver({
      score: this.score,
      bestScore: this.save.bestScore,
      isNewRecord,
      progressPct,
      level: this.level,
    });
  }

  private triggerLevelClear(): void {
    const bonusGems = 20 + this.level * 5;
    this.save.gems += bonusGems;
    const completedLevel = this.level;
    this.save.level = completedLevel + 1;
    if (this.score > this.save.bestScore) {
      this.save.bestScore = this.score;
    }
    this.callbacks.onGemCollected(this.save.gems);
    this.callbacks.onProgressChange(1, completedLevel);
    this.sound.playLevelClear();
    this.haptics.success();
    this.spawnConfetti();
    this.setState('levelclear');
    this.callbacks.onLevelClear({
      score: this.score,
      bonusGems,
      completedLevel,
    });
  }

  private updateFx(dt: number): void {
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.fxGroup.remove(s.mesh);
        this.shards.splice(i, 1);
        continue;
      }
      s.vel.y += GRAVITY * s.gravityScale * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      s.mesh.rotation.z += s.rotVel.z * dt;
      const remain = 1 - s.life / s.maxLife;
      const scale = Math.max(0.05, remain);
      s.mesh.scale.setScalar(scale);
    }

    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.fxGroup.remove(t.mesh);
        (t.mesh.material as THREE.Material).dispose();
        this.trails.splice(i, 1);
        continue;
      }
      const remain = 1 - t.life / t.maxLife;
      t.mesh.scale.setScalar(Math.max(0.05, remain));
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = remain * 0.55;
    }
  }

  private updateCamera(dt: number): void {
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.001) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.84, dt * 60);
    } else {
      this.shakeIntensity = 0;
    }
    this.camera.position.set(shakeX, this.cameraY + shakeY, 10.6);
    this.camera.lookAt(0, this.cameraY - 5.4, 0);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.elapsedTime += dt;

    if (this.state === 'menu') {
      // Lively idle tower rotation & ball bounce preview
      this.towerGroup.rotation.y += 0.34 * dt;
      this.ballY = 0.34 + Math.abs(Math.sin(this.elapsedTime * 3.1)) * 1.45;
      this.ballGroup.position.y = this.ballY;
      this.ballGroup.scale.set(1, 1, 1);
      for (const ring of this.rings) {
        if (ring.gemMesh) ring.gemMesh.rotation.y += 2.2 * dt;
      }
      this.updateCamera(dt);
    } else if (this.state === 'playing') {
      this.stepPhysics(dt);
      this.updateFx(dt);
      this.updateCamera(dt);
    } else if (this.state === 'levelclear' || this.state === 'gameover') {
      this.updateFx(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.state !== 'playing') return;
    this.sound.unlock();
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.rotVelocity = 0;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging || this.state !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const delta = dx * DRAG_SENSITIVITY;
    this.towerGroup.rotation.y += delta;
    this.rotVelocity = delta * 52;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = true;
    if (e.code === 'Escape') {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  public resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Slightly widen FOV on very narrow screens so the ring always fits nicely
    this.camera.fov = width / height < 0.5 ? 50 : 45;
    this.camera.updateProjectionMatrix();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.dispose();
  }
}
