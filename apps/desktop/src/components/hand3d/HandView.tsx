import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { HandModel } from "./HandModel";
import { frameToHandPose, type MappingParams } from "./JointMapper";
import type { SensorFrame } from "../../types/frame";
import "./HandView.css";

const DEFAULT_CAM_POS = new THREE.Vector3(2.5, 1.5, 3.5);
const DEFAULT_TARGET = new THREE.Vector3(0, 1, 0);

const FOV_HALF_TAN = Math.tan(20 * Math.PI / 180);
const FILL_FACTOR = 1.75;

const TIP_NAMES = ["R_ThumbTip", "R_IndexTip", "R_MiddleTip", "R_RingTip", "R_LittleTip"];

const VIEW_PRESETS: { label: string; dir: [number, number, number] }[] = [
  { label: "Front", dir: [0, 0, 1] },
  { label: "Back", dir: [0, 0, -1] },
  { label: "Left", dir: [-1, 0, 0] },
  { label: "Right", dir: [1, 0, 0] },
  { label: "Top", dir: [0, 1, 0] },
  { label: "Bottom", dir: [0, -1, 0] },
  { label: "Home", dir: [1, 0.5, 1] },
];

// --- Camera transition helpers ---
function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function getPositionFromDirection(
  center: THREE.Vector3,
  dir: [number, number, number],
  radius: number,
  out: THREE.Vector3,
): void {
  const len = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
  out.set(
    center.x + (dir[0] / len) * radius,
    center.y + (dir[1] / len) * radius,
    center.z + (dir[2] / len) * radius,
  );
}

export interface HandViewHandle {
  updateFromFrame: (frame: SensorFrame, mapping?: MappingParams) => void;
  updateAngles: (angles: number[]) => void;
  resetCamera: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  saveView: () => void;
  toggleLabels: () => void;
}

const HandView = forwardRef<HandViewHandle, object>(function HandView(_props, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const latestAnglesRef = useRef<number[]>([]);
  const labelsVisibleRef = useRef(true);
  const handCenterRef = useRef(new THREE.Vector3(0, 1, 0));
  const camRadiusRef = useRef(2.0);
  const bboxSizeRef = useRef(new THREE.Vector3(0, 0, 0));
  const transitionRef = useRef({
    active: false,
    startTime: 0,
    duration: 400,
    fromPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
  });
  const [showViewPalette, setShowViewPalette] = useState(false);
  const ctxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    labelRenderer: CSS2DRenderer;
    controls: OrbitControls;
    hand: HandModel;
    labels: CSS2DObject[];
  } | null>(null);

  function getViewDistance(dir: [number, number, number]): number {
    const size = bboxSizeRef.current;
    if (size.x === 0 && size.y === 0 && size.z === 0) return 2.0;
    const hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
    const len = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
    const dx = dir[0] / len, dy = dir[1] / len, dz = dir[2] / len;

    const cornerLenSq = hx * hx + hy * hy + hz * hz;
    let maxPerpDistSq = 0;

    for (let i = 0; i < 8; i++) {
      const sx = (i & 1) ? 1 : -1;
      const sy = (i & 2) ? 1 : -1;
      const sz = (i & 4) ? 1 : -1;
      const dot = sx * hx * dx + sy * hy * dy + sz * hz * dz;
      const perpSq = cornerLenSq - dot * dot;
      if (perpSq > maxPerpDistSq) maxPerpDistSq = perpSq;
    }

    const projectedSize = 2 * Math.sqrt(maxPerpDistSq);
    return projectedSize / (2 * FOV_HALF_TAN * FILL_FACTOR);
  }

  function startTransition(
    ctx: { camera: THREE.PerspectiveCamera; controls: OrbitControls },
    toPos: THREE.Vector3,
    toTarget: THREE.Vector3,
  ): void {
    const tr = transitionRef.current;
    tr.fromPos.copy(ctx.camera.position);
    tr.fromTarget.copy(ctx.controls.target);
    tr.toPos.copy(toPos);
    tr.toTarget.copy(toTarget);
    tr.startTime = performance.now();
    tr.duration = 400;
    ctx.controls.enableDamping = false;
    tr.active = true;
  }

  useImperativeHandle(ref, () => ({
    updateFromFrame(frame: SensorFrame, mapping?: MappingParams) {
      const ctx = ctxRef.current;
      if (!ctx) return;
      const pose = frameToHandPose(frame, mapping);
      ctx.hand.updatePose(pose);
    },
    updateAngles(angles: number[]) {
      latestAnglesRef.current = angles;
    },
    resetCamera() {
      const ctx = ctxRef.current;
      if (!ctx) return;
      const center = handCenterRef.current;
      const toPos = new THREE.Vector3();
      getPositionFromDirection(center, [1, 0.5, 1], getViewDistance([1, 0.5, 1]), toPos);
      startTransition(ctx, toPos, center.clone());
    },
    zoomIn() {
      const ctx = ctxRef.current;
      if (!ctx) return;
      ctx.camera.position.multiplyScalar(0.8);
      ctx.controls.update();
    },
    zoomOut() {
      const ctx = ctxRef.current;
      if (!ctx) return;
      ctx.camera.position.multiplyScalar(1.25);
      ctx.controls.update();
    },
    saveView() {
      const ctx = ctxRef.current;
      if (!ctx) return;
      const pos = ctx.camera.position;
      const target = ctx.controls.target;
      localStorage.setItem("hand3d_cam_pos", JSON.stringify({ x: pos.x, y: pos.y, z: pos.z }));
      localStorage.setItem("hand3d_cam_target", JSON.stringify({ x: target.x, y: target.y, z: target.z }));
    },
    toggleLabels() {
      const ctx = ctxRef.current;
      if (!ctx) return;
      labelsVisibleRef.current = !labelsVisibleRef.current;
      ctx.labels.forEach((l) => (l.visible = labelsVisibleRef.current));
    },
  }));

  // Init Three.js once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const w = container.clientWidth || 600;
    const h = container.clientHeight || 400;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1d23);

    // Camera
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.copy(DEFAULT_CAM_POS);

    // WebGL Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    // CSS2D Renderer (overlay for floating angle labels)
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(w, h);
    labelRenderer.domElement.style.position = "absolute";
    labelRenderer.domElement.style.top = "0";
    labelRenderer.domElement.style.pointerEvents = "none";

    container.style.position = "relative";
    container.appendChild(renderer.domElement);
    container.appendChild(labelRenderer.domElement);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.update();

    const onControlsStart = () => {
      const tr = transitionRef.current;
      if (tr.active) {
        tr.active = false;
        controls.enableDamping = true;
        controls.update();
      }
    };
    controls.addEventListener('start', onControlsStart);

    // Restore saved camera position (survives page navigation)
    let restored = false;
    const savedPos = localStorage.getItem("hand3d_cam_pos");
    const savedTarget = localStorage.getItem("hand3d_cam_target");
    if (savedPos && savedTarget) {
      try {
        const p = JSON.parse(savedPos);
        const t = JSON.parse(savedTarget);
        if (isFinite(p.x) && isFinite(p.y) && isFinite(p.z) &&
            isFinite(t.x) && isFinite(t.y) && isFinite(t.z)) {
          camera.position.set(p.x, p.y, p.z);
          controls.target.set(t.x, t.y, t.z);
          controls.update();
          restored = true;
        }
      } catch { /* ignore corrupt data */ }
    }

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x8888ff, 0.4);
    fillLight.position.set(-3, 2, -5);
    scene.add(fillLight);

    // Ground grid for spatial reference
    const gridHelper = new THREE.GridHelper(8, 8, 0x444444, 0x333333);
    gridHelper.position.y = -0.5;
    scene.add(gridHelper);

    // Load hand model
    const hand = new HandModel();
    hand.load("/models/RightHand.glb");
    scene.add(hand.scene);

    // Create CSS2D labels — positioned via mesh vertex scan + per-frame world update
    const labels: CSS2DObject[] = [];
    const labelEls: HTMLDivElement[] = [];
    // Per-finger bone ref + bind-pose offset for computing world position each frame
    const tipData: ({ bone: THREE.Bone; boneLocalOffset: THREE.Vector3 } | undefined)[] = [];
    let mounted = true;
    for (let f = 0; f < 5; f++) {
      const div = document.createElement("div");
      div.className = "finger-label";
      div.textContent = "0°";
      const label = new CSS2DObject(div);
      scene.add(label); // parent directly to scene
      labels.push(label);
      labelEls.push(div);
      tipData.push(undefined);
    }

    hand.loaded.then(() => {
      if (!mounted) return;

      // --- Vertex scanning: find fingertip mesh vertices for label positioning ---
      const skeleton = hand.getSkeleton();
      if (skeleton) {
        const meshes: THREE.SkinnedMesh[] = [];
        hand.scene.traverse((child) => {
          if (child instanceof THREE.SkinnedMesh) meshes.push(child);
        });
        const mesh = meshes[0];
        if (mesh) {
          const geom = mesh.geometry;
          const position = geom.attributes.position;
          const skinIndex = geom.attributes.skinIndex;
          const skinWeight = geom.attributes.skinWeight;
          if (position && skinIndex && skinWeight) {
            const boneNameToIdx = new Map<string, number>();
            for (let i = 0; i < skeleton.bones.length; i++) {
              boneNameToIdx.set(skeleton.bones[i].name, i);
            }
            const vec3 = new THREE.Vector3();
            for (let f = 0; f < TIP_NAMES.length; f++) {
              const boneIdx = boneNameToIdx.get(TIP_NAMES[f]);
              if (boneIdx === undefined) continue;
              let bestVertex: THREE.Vector3 | null = null;
              let bestScore = -1;
              for (let v = 0; v < position.count; v++) {
                vec3.fromBufferAttribute(position, v);
                const b0 = skinIndex.array[v * 4];
                const b1 = skinIndex.array[v * 4 + 1];
                const b2 = skinIndex.array[v * 4 + 2];
                const b3 = skinIndex.array[v * 4 + 3];
                const w0 = skinWeight.array[v * 4];
                const w1 = skinWeight.array[v * 4 + 1];
                const w2 = skinWeight.array[v * 4 + 2];
                const w3 = skinWeight.array[v * 4 + 3];
                let weight = 0;
                if (b0 === boneIdx) weight = w0;
                else if (b1 === boneIdx) weight = w1;
                else if (b2 === boneIdx) weight = w2;
                else if (b3 === boneIdx) weight = w3;
                if (weight > 0.01) {
                  const score = weight * vec3.lengthSq();
                  if (score > bestScore) {
                    bestScore = score;
                    bestVertex = vec3.clone();
                  }
                }
              }
              if (bestVertex) {
                const boneLocalOffset = new THREE.Vector3().copy(bestVertex).applyMatrix4(skeleton.boneInverses[boneIdx]);
                tipData[f] = { bone: skeleton.bones[boneIdx], boneLocalOffset };
              }
            }
          }
        }
        // Fallback: label at bone origin if skinned mesh not available
        if (!mesh || !mesh.geometry.attributes.position) {
          for (let i = 0; i < skeleton.bones.length; i++) {
            const tipIdx = TIP_NAMES.indexOf(skeleton.bones[i].name);
            if (tipIdx < 0) continue;
            tipData[tipIdx] = { bone: skeleton.bones[i], boneLocalOffset: new THREE.Vector3(0, 0, 0) };
          }
        }
      }

      // --- Compute world-space hand center from loaded model ---
      hand.scene.updateWorldMatrix(true, true);
      const hcBbox = new THREE.Box3().setFromObject(hand.scene);
      const hcSize = hcBbox.getSize(new THREE.Vector3());
      if (!hcBbox.isEmpty()) {
        const hcCenter = hcBbox.getCenter(new THREE.Vector3());
        const hs = Math.max(hcSize.x, hcSize.y, hcSize.z);
        hcCenter.y = hcBbox.min.y + hcSize.y * 0.65; // aim above the geometric center (fingers extend upward)
        handCenterRef.current.copy(hcCenter);
        bboxSizeRef.current.copy(hcSize);
        camRadiusRef.current = hs / (2 * FOV_HALF_TAN * FILL_FACTOR);
      }
      if (!restored) {
        controls.target.copy(handCenterRef.current);
        // Move camera to computed center for a correct initial view
        const hd: [number, number, number] = [1, 0.5, 1];
        const dist = getViewDistance(hd);
        const hlen = Math.sqrt(hd[0] * hd[0] + hd[1] * hd[1] + hd[2] * hd[2]);
        camera.position.set(
          handCenterRef.current.x + (hd[0] / hlen) * dist,
          handCenterRef.current.y + (hd[1] / hlen) * dist,
          handCenterRef.current.z + (hd[2] / hlen) * dist,
        );
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = true;
      }
    });

    // Space key toggles view palette
    function onKeyDown(e: KeyboardEvent) {
      if (e.code === "Space" && containerRef.current?.contains(e.target as Node)) {
        e.preventDefault();
        setShowViewPalette((v) => !v);
      }
    }
    document.addEventListener("keydown", onKeyDown);

    // Animation loop (capped at 30fps to save GPU)
    const FPS = 30;
    const FRAME_INTERVAL = 1000 / FPS;
    let lastFrameTime = performance.now();
    let animId = requestAnimationFrame(function animate(now: number) {
      const elapsed = now - lastFrameTime;
      if (elapsed < FRAME_INTERVAL) {
        animId = requestAnimationFrame(animate);
        return;
      }
      lastFrameTime = now - (elapsed % FRAME_INTERVAL);
      animId = requestAnimationFrame(animate);

      // Update label positions to follow fingertip bones
      const angles = latestAnglesRef.current;
      for (let i = 0; i < 5; i++) {
        const td = tipData[i];
        if (td) {
          td.bone.updateWorldMatrix(true, false);
          labels[i].position.copy(td.boneLocalOffset).applyMatrix4(td.bone.matrixWorld);
        }
        if (angles && angles.length >= 5) {
          labelEls[i].textContent = angles[i].toFixed(1) + "°";
        }
      }

      // Smooth camera transition
      const tr = transitionRef.current;
      if (tr.active) {
        const elapsed = now - tr.startTime;
        const t = Math.min(elapsed / tr.duration, 1);
        const e = easeInOutCubic(t);
        camera.position.lerpVectors(tr.fromPos, tr.toPos, e);
        controls.target.lerpVectors(tr.fromTarget, tr.toTarget, e);
        if (t >= 1) {
          tr.active = false;
          controls.enableDamping = true;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    });

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw > 0 && ch > 0) {
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
        labelRenderer.setSize(cw, ch);
      }
    });
    resizeObserver.observe(container);

    ctxRef.current = { scene, camera, renderer, labelRenderer, controls, hand, labels };

    return () => {
      mounted = false;
      document.removeEventListener("keydown", onKeyDown);
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      renderer.dispose();
      labelRenderer.domElement.remove();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      // Save camera position before unmount (survives page navigation)
      try {
        localStorage.setItem("hand3d_cam_pos", JSON.stringify({ x: camera.position.x, y: camera.position.y, z: camera.position.z }));
        localStorage.setItem("hand3d_cam_target", JSON.stringify({ x: controls.target.x, y: controls.target.y, z: controls.target.z }));
      } catch { /* ignore */ }
      ctxRef.current = null;
    };
  }, []);

  return (
    <div className="hand-view" ref={containerRef}>
      <div className="hand-toolbar">
        <button className="hand-toolbar-btn" onClick={() => {
          const ctx = ctxRef.current;
          if (ctx) { ctx.camera.position.multiplyScalar(0.8); ctx.controls.update(); }
        }} title="Zoom In">+</button>
        <button className="hand-toolbar-btn" onClick={() => {
          const ctx = ctxRef.current;
          if (ctx) { ctx.camera.position.multiplyScalar(1.25); ctx.controls.update(); }
        }} title="Zoom Out">&minus;</button>
        <span className="hand-toolbar-sep" />
        <button className="hand-toolbar-btn" onClick={() => {
          const ctx = ctxRef.current;
          if (!ctx) return;
          const p = ctx.camera.position;
          const t = ctx.controls.target;
          localStorage.setItem("hand3d_cam_pos", JSON.stringify({ x: p.x, y: p.y, z: p.z }));
          localStorage.setItem("hand3d_cam_target", JSON.stringify({ x: t.x, y: t.y, z: t.z }));
        }} title="Save Current View">Save</button>
        <button className="hand-toolbar-btn" onClick={() => {
          const ctx = ctxRef.current;
          if (!ctx) return;
          const center = handCenterRef.current;
          const toPos = new THREE.Vector3();
          getPositionFromDirection(center, [1, 0.5, 1], getViewDistance([1, 0.5, 1]), toPos);
          startTransition(ctx, toPos, center.clone());
        }} title="Reset View">Reset</button>
        <span className="hand-toolbar-sep" />
        <button className="hand-toolbar-btn" onClick={() => {
          labelsVisibleRef.current = !labelsVisibleRef.current;
          const ctx = ctxRef.current;
          if (ctx) ctx.labels.forEach((l) => (l.visible = labelsVisibleRef.current));
        }} title="Toggle Labels">
          {labelsVisibleRef.current ? "Labels" : "Hide"}
        </button>
        <span className="hand-toolbar-sep" />
        <button className="hand-toolbar-btn" onClick={() => setShowViewPalette(true)} title="Select View (Space)">
          Views
        </button>
      </div>

      {showViewPalette && (
        <div className="view-palette-overlay" onClick={() => setShowViewPalette(false)}>
          <div className="view-palette" onClick={(e) => e.stopPropagation()}>
            <div className="view-palette-grid">
              {VIEW_PRESETS.map((v) => (
                <button
                  key={v.label}
                  className="view-palette-btn"
                  onClick={() => {
                    const ctx = ctxRef.current;
                    if (!ctx) return;
                    const center = handCenterRef.current;
                    const dist = getViewDistance(v.dir);
                    const toPos = new THREE.Vector3();
                    getPositionFromDirection(center, v.dir, dist, toPos);
                    startTransition(ctx, toPos, center.clone());
                    setShowViewPalette(false);
                  }}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

export default HandView;
