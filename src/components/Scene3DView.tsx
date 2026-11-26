import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  RotateCcw,
} from "lucide-react";
import { DecisionItem, MeetingRecord, TaskItem } from "../types";

interface Scene3DViewProps {
  tasks: TaskItem[];
  decisions: DecisionItem[];
  history: MeetingRecord[];
}

type CameraPreset = "overview" | "core" | "aerial";

interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraPreset, CameraPose> = {
  overview: {
    position: new THREE.Vector3(7.4, 5.1, 8.8),
    target: new THREE.Vector3(0, 1.35, 0),
  },
  core: {
    position: new THREE.Vector3(3.6, 2.7, 4.1),
    target: new THREE.Vector3(0, 1.7, 0),
  },
  aerial: {
    position: new THREE.Vector3(0.4, 11.8, 5.2),
    target: new THREE.Vector3(0, 0.4, 0),
  },
};

function createGridFloorTexture(
  isDaylight: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = isDaylight ? "#dce4f0" : "#121a2a";
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural tile seams
  ctx.strokeStyle = isDaylight
    ? "rgba(71, 85, 105, 0.16)"
    : "rgba(148, 163, 184, 0.12)";
  ctx.lineWidth = 2;
  const step = size / 8;
  for (let i = 0; i <= 8; i++) {
    const pos = i * step;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // Fine accent crosshairs at intersections
  ctx.fillStyle = isDaylight
    ? "rgba(37, 99, 235, 0.25)"
    : "rgba(96, 165, 250, 0.28)";
  for (let x = 0; x <= 8; x += 2) {
    for (let y = 0; y <= 8; y += 2) {
      ctx.fillRect(x * step - 2, y * step - 2, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    4,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, "rgba(0, 0, 0, 0.55)");
  grad.addColorStop(0.55, "rgba(0, 0, 0, 0.22)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function createBrushedMetalRoughness(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#888888";
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const shade = 110 + Math.floor(Math.sin(y * 0.45) * 18 + (y % 5) * 4);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export const Scene3DView: React.FC<Scene3DViewProps> = ({
  tasks,
  decisions,
  history,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<CameraPreset>("overview");
  const [explode, setExplode] = useState(0);
  const [daylight, setDaylight] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  const openTasks = tasks.filter((t) => !t.done).length;
  const doneTasks = tasks.filter((t) => t.done).length;
  const decisionCount = decisions.length;
  const meetingCount = history.length;

  // Live metrics pushed into refs so React updates never tear down the WebGL context
  const liveStateRef = useRef({
    openTasks,
    doneTasks,
    decisionCount,
    meetingCount,
    explode: 0,
    daylight: false,
  });

  liveStateRef.current.openTasks = openTasks;
  liveStateRef.current.doneTasks = doneTasks;
  liveStateRef.current.decisionCount = decisionCount;
  liveStateRef.current.meetingCount = meetingCount;
  liveStateRef.current.explode = explode;
  liveStateRef.current.daylight = daylight;

  const cameraGoalRef = useRef<CameraPose | null>(null);
  const applyThemeRef = useRef<((isDay: boolean) => void) | null>(null);

  const selectPreset = (next: CameraPreset) => {
    setPreset(next);
    cameraGoalRef.current = {
      position: CAMERA_PRESETS[next].position.clone(),
      target: CAMERA_PRESETS[next].target.clone(),
    };
  };

  useEffect(() => {
    applyThemeRef.current?.(daylight);
  }, [daylight]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL guard
    let isSoftwareGl = false;
    try {
      const probe = document.createElement("canvas");
      const glProbe = probe.getContext("webgl2") || probe.getContext("webgl");
      if (glProbe) {
        const dbg = glProbe.getExtension("WEBGL_debug_renderer_info");
        const r = dbg
          ? String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
          : "";
        isSoftwareGl =
          /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(r);
      }
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 540;
    renderer.setSize(width, height);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const darkHorizon = new THREE.Color(0x0b1220);
    const dayHorizon = new THREE.Color(0xcbd7e8);
    scene.background = darkHorizon.clone();
    scene.fog = new THREE.FogExp2(darkHorizon.getHex(), 0.032);

    // RoomEnvironment IBL on every device so metallic materials stay rich
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    camera.position.copy(CAMERA_PRESETS.overview.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(CAMERA_PRESETS.overview.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.update();

    const cancelGoal = () => {
      cameraGoalRef.current = null;
    };
    controls.addEventListener("start", cancelGoal);

    // Warm key + cool hemisphere fill + subtle rim
    const hemiLight = new THREE.HemisphereLight(0xcbe0ff, 0x263147, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
    keyLight.position.set(8.5, 13.5, 7.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 36;
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0004;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.75);
    rimLight.position.set(-7, 5, -8);
    scene.add(rimLight);

    // Procedural materials & textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const darkFloorTex = createGridFloorTexture(false, maxAniso);
    const dayFloorTex = createGridFloorTexture(true, maxAniso);
    const roughnessTex = createBrushedMetalRoughness();
    const contactShadowTex = createContactShadowTexture();

    const floorMat = new THREE.MeshStandardMaterial({
      map: darkFloorTex,
      roughness: 0.78,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(28, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.34,
      metalness: 0.82,
      roughnessMap: roughnessTex,
    });
    const brushedAlloyMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.88,
      roughnessMap: roughnessTex,
    });
    const ceramicDeckMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.52,
      metalness: 0.25,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.3,
    });
    const amberGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.35,
    });
    const emeraldGlowMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.35,
    });
    const cobaltGlowMat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      emissive: 0x2563eb,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.4,
    });

    const addContactShadow = (
      parent: THREE.Object3D,
      radius: number,
      yOffset = 0.008
    ) => {
      const mat = new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = yOffset;
      parent.add(disc);
    };

    // --- Composite Model 1: Central Holo-Command Table Hub (10 parts, bottom-center pivot y=0) ---
    const commandHub = new THREE.Group();
    addContactShadow(commandHub, 2.75);

    const hubBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.95, 2.15, 0.24, 32),
      darkMetalMat
    );
    hubBase.position.y = 0.12;
    hubBase.castShadow = true;
    hubBase.receiveShadow = true;
    commandHub.add(hubBase);

    const hubCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.85, 0.28, 32),
      ceramicDeckMat
    );
    hubCollar.position.y = 0.38;
    hubCollar.castShadow = true;
    commandHub.add(hubCollar);

    const hubLowerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.045, 14, 48),
      cyanGlowMat
    );
    hubLowerRing.rotation.x = Math.PI / 2;
    hubLowerRing.position.y = 0.54;
    commandHub.add(hubLowerRing);

    // 4 architectural struts supporting the upper console ring
    const strutsGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.85, 0.34),
        brushedAlloyMat
      );
      strut.position.set(
        Math.cos(angle) * 1.25,
        0.9,
        Math.sin(angle) * 1.25
      );
      strut.rotation.y = -angle;
      strut.castShadow = true;
      strutsGroup.add(strut);
    }
    commandHub.add(strutsGroup);

    const tableDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(1.88, 1.72, 0.18, 36),
      darkMetalMat
    );
    tableDeck.position.y = 1.32;
    tableDeck.castShadow = true;
    tableDeck.receiveShadow = true;
    commandHub.add(tableDeck);

    const tableTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1.86, 0.04, 14, 56),
      brushedAlloyMat
    );
    tableTrim.rotation.x = Math.PI / 2;
    tableTrim.position.y = 1.42;
    commandHub.add(tableTrim);

    // Central telemetry core spire
    const corePedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.62, 0.36, 24),
      brushedAlloyMat
    );
    corePedestal.position.y = 1.59;
    corePedestal.castShadow = true;
    commandHub.add(corePedestal);

    const coreSpire = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.54, 0),
      cobaltGlowMat
    );
    coreSpire.position.y = 2.38;
    coreSpire.castShadow = true;
    commandHub.add(coreSpire);

    const orbitalRingA = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.032, 12, 48),
      cyanGlowMat
    );
    orbitalRingA.position.y = 2.38;
    commandHub.add(orbitalRingA);

    const orbitalRingB = new THREE.Mesh(
      new THREE.TorusGeometry(1.34, 0.024, 12, 48),
      brushedAlloyMat
    );
    orbitalRingB.position.y = 2.38;
    commandHub.add(orbitalRingB);

    scene.add(commandHub);

    // --- Composite Models 2-4: Live Metric Pillars (5 parts each, bottom-center pivot y=0) ---
    interface MetricPillar {
      group: THREE.Group;
      column: THREE.Mesh;
      crown: THREE.Mesh;
      crystal: THREE.Mesh;
      currentHeight: number;
    }

    const createMetricPillar = (
      x: number,
      z: number,
      glowMat: THREE.Material
    ): MetricPillar => {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      addContactShadow(group, 1.05);

      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.88, 0.22, 6),
        darkMetalMat
      );
      plinth.position.y = 0.11;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      group.add(plinth);

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.58, 0.68, 0.18, 6),
        brushedAlloyMat
      );
      collar.position.y = 0.31;
      collar.castShadow = true;
      group.add(collar);

      // Unit-height column scaled along Y dynamically from live workspace counts
      const columnGeo = new THREE.CylinderGeometry(0.38, 0.42, 1.0, 6);
      columnGeo.translate(0, 0.5, 0);
      const column = new THREE.Mesh(columnGeo, glowMat);
      column.position.y = 0.4;
      column.castShadow = true;
      group.add(column);

      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.42, 0.14, 6),
        darkMetalMat
      );
      crown.position.y = 1.6;
      crown.castShadow = true;
      group.add(crown);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        glowMat
      );
      crystal.position.y = 2.05;
      group.add(crystal);

      scene.add(group);
      return { group, column, crown, crystal, currentHeight: 1.2 };
    };

    const pillarRadius = 4.15;
    const openTasksPillar = createMetricPillar(
      Math.cos(-Math.PI * 0.72) * pillarRadius,
      Math.sin(-Math.PI * 0.72) * pillarRadius,
      amberGlowMat
    );
    const doneTasksPillar = createMetricPillar(
      Math.cos(-Math.PI * 0.28) * pillarRadius,
      Math.sin(-Math.PI * 0.28) * pillarRadius,
      emeraldGlowMat
    );
    const decisionsPillar = createMetricPillar(
      0,
      pillarRadius * 0.96,
      cobaltGlowMat
    );

    // --- InstancedMesh: 48 Architectural Perimeter Nodes ---
    const nodeCount = 48;
    const nodeGeo = new THREE.BoxGeometry(0.14, 0.55, 0.22);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.4,
      metalness: 0.75,
    });
    const ringNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, nodeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < nodeCount; i++) {
      const angle = (i / nodeCount) * Math.PI * 2;
      const r = 6.2;
      dummy.position.set(Math.cos(angle) * r, 0.275, Math.sin(angle) * r);
      dummy.rotation.set(0, -angle, 0);
      dummy.scale.set(1, i % 4 === 0 ? 1.85 : 0.75, 1);
      dummy.updateMatrix();
      ringNodes.setMatrixAt(i, dummy.matrix);
    }
    ringNodes.instanceMatrix.needsUpdate = true;
    ringNodes.computeBoundingSphere();
    scene.add(ringNodes);

    // Theme updater without re-creating scene
    applyThemeRef.current = (isDay: boolean) => {
      const targetColor = isDay ? dayHorizon : darkHorizon;
      scene.background = targetColor.clone();
      scene.fog = new THREE.FogExp2(targetColor.getHex(), isDay ? 0.022 : 0.032);
      floorMat.map = isDay ? dayFloorTex : darkFloorTex;
      floorMat.needsUpdate = true;
      hemiLight.intensity = isDay ? 0.95 : 0.65;
      keyLight.intensity = isDay ? 2.45 : 2.1;
      scene.environmentIntensity = isDay ? 0.95 : 0.72;
    };
    applyThemeRef.current(liveStateRef.current.daylight);

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Frame pacing loop (software GL fenceSync guard vs GPU rAF)
    let stopped = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let currentExplode = 0;

    const afterDraw = (next: () => void) => {
      if (stopped) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(next);
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        timerId = window.setTimeout(next, 90);
        return;
      }
      gl.flush();
      const poll = () => {
        if (stopped) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED) {
          timerId = window.setTimeout(poll, 16);
        } else {
          gl.deleteSync(sync);
          timerId = window.setTimeout(next, 80);
        }
      };
      poll();
    };

    const updatePillar = (
      pillar: MetricPillar,
      count: number,
      dt: number,
      phase: number
    ) => {
      const targetHeight = Math.min(3.8, 0.75 + count * 0.34);
      pillar.currentHeight = THREE.MathUtils.damp(
        pillar.currentHeight,
        targetHeight,
        4.5,
        dt
      );
      pillar.column.scale.y = pillar.currentHeight;
      const topY = 0.4 + pillar.currentHeight;
      pillar.crown.position.y = topY + 0.07;
      pillar.crystal.position.y =
        topY + 0.52 + Math.sin(elapsed * 2.1 + phase) * 0.09;
      pillar.crystal.rotation.y = elapsed * 0.9 + phase;
    };

    const tick = () => {
      if (stopped) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const state = liveStateRef.current;

      // Smooth exploded-view separation of the command hub layers
      currentExplode = THREE.MathUtils.damp(
        currentExplode,
        state.explode,
        6,
        dt
      );
      hubCollar.position.y = 0.38 + currentExplode * 0.35;
      hubLowerRing.position.y = 0.54 + currentExplode * 0.55;
      strutsGroup.position.y = currentExplode * 0.85;
      tableDeck.position.y = 1.32 + currentExplode * 1.15;
      tableTrim.position.y = 1.42 + currentExplode * 1.35;
      corePedestal.position.y = 1.59 + currentExplode * 1.55;
      const spireBaseY = 2.38 + currentExplode * 2.05;
      coreSpire.position.y = spireBaseY + Math.sin(elapsed * 1.8) * 0.08;
      coreSpire.rotation.y = elapsed * 0.65;
      coreSpire.rotation.x = Math.sin(elapsed * 0.5) * 0.16;

      orbitalRingA.position.y = spireBaseY;
      orbitalRingA.rotation.x = Math.PI * 0.34 + elapsed * 0.45;
      orbitalRingA.rotation.y = elapsed * 0.6;

      orbitalRingB.position.y = spireBaseY;
      orbitalRingB.rotation.x = -Math.PI * 0.28 - elapsed * 0.3;
      orbitalRingB.rotation.z = elapsed * 0.42;

      // Smooth metric-driven pillar heights
      updatePillar(openTasksPillar, state.openTasks, dt, 0);
      updatePillar(doneTasksPillar, state.doneTasks, dt, 2.1);
      updatePillar(decisionsPillar, state.decisionCount + state.meetingCount, dt, 4.2);

      // Smooth camera preset damping
      if (cameraGoalRef.current) {
        const goal = cameraGoalRef.current;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.position.x, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.position.y, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.position.z, 5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, 5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, 5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, 5, dt);

        if (
          camera.position.distanceTo(goal.position) < 0.03 &&
          controls.target.distanceTo(goal.target) < 0.03
        ) {
          cameraGoalRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    tick();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", cancelGoal);
      controls.dispose();
      envTarget.dispose();
      pmrem.dispose();
      darkFloorTex.dispose();
      dayFloorTex.dispose();
      roughnessTex.dispose();
      contactShadowTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const shellClass = fullscreen
    ? "fixed inset-0 z-50 bg-[#0B1220]"
    : "relative w-full h-[640px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0B1220]";

  return (
    <div className={shellClass}>
      {/* Isolated WebGL Canvas Mount — zero React children inside */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Corner Legend (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 flex flex-wrap items-center gap-3">
        <div
          className="px-3.5 py-2 rounded-lg text-xs text-slate-100 border border-slate-700/80"
          style={{ backgroundColor: "rgba(15, 23, 42, 0.88)" }}
        >
          <div className="font-semibold tracking-tight">
            3D Execution Command Room
          </div>
          <div className="text-[11px] text-slate-300 font-mono tabular-nums mt-0.5">
            Amber: {openTasks} open · Emerald: {doneTasks} done · Cobalt:{" "}
            {decisionCount} decisions
          </div>
        </div>
      </div>

      {/* Top-Right Fullscreen Toggle */}
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFullscreen((f) => !f)}
          aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-100 border border-slate-700/80 hover:border-slate-500 transition-colors"
          style={{ backgroundColor: "rgba(15, 23, 42, 0.88)" }}
        >
          {fullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              Exit
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" />
              Fullscreen
            </>
          )}
        </button>
      </div>

      {/* Unified Collapsible Bottom Control Dock (<=15% viewport, solid rgba, zero backdrop-filter) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-2xl">
        <div
          className="rounded-xl border border-slate-700/90 text-slate-100 shadow-2xl"
          style={{ backgroundColor: "rgba(15, 23, 42, 0.92)" }}
        >
          <div className="px-4 py-2 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-300">
              Drag to orbit · Scroll to zoom · Live workspace towers
            </span>
            <button
              type="button"
              onClick={() => setDockOpen((o) => !o)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-200 hover:text-white px-2 py-1 rounded-md hover:bg-slate-800 transition-colors"
            >
              {dockOpen ? (
                <>
                  Hide Controls
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Show Controls
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>

          {dockOpen && (
            <div className="px-4 pb-3 pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-4">
              {/* Camera Presets */}
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "overview", label: "Overview" },
                    { id: "core", label: "Command Core" },
                    { id: "aerial", label: "Aerial" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectPreset(item.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      preset === item.id
                        ? "bg-blue-600 text-white"
                        : "bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Exploded View Slider */}
              <label className="flex items-center gap-2.5 text-xs text-slate-300">
                <span className="whitespace-nowrap">Explode Hub</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={explode}
                  onChange={(e) => setExplode(parseFloat(e.target.value))}
                  className="w-24 accent-blue-500"
                />
                <span className="font-mono tabular-nums w-8 text-right text-slate-400">
                  {Math.round(explode * 100)}%
                </span>
              </label>

              {/* Lighting + Reset */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDaylight((d) => !d)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  {daylight ? (
                    <>
                      <Moon className="w-3.5 h-3.5" />
                      Studio
                    </>
                  ) : (
                    <>
                      <Sun className="w-3.5 h-3.5" />
                      Daylight
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExplode(0);
                    selectPreset("overview");
                  }}
                  aria-label="Reset camera and exploded view"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
