import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import {
  PAPER_STOCK_OPTIONS,
  PRINT_SIZE_OPTIONS,
  type VinylCardData,
} from "../types/card";
import { renderCardFacesToCanvases } from "../utils/cardExporter";

interface VinylCard3DViewerProps {
  card: VinylCardData;
  zoomMode: "2d" | "3d";
  onZoomModeChange: (mode: "2d" | "3d") => void;
  onClose?: () => void;
  isDarkMode?: boolean;
}

type CameraPreset = "front-angle" | "front" | "back" | "side-spine";

const _vec3 = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createPaperGrainBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const n = 120 + Math.floor(Math.random() * 30);
      data[i] = n;
      data[i + 1] = n;
      data[i + 2] = n;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 8);
  tex.needsUpdate = true;
  return tex;
}

function createPlainPaperTexture(bgHex: string, subtleRuleHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = subtleRuleHex;
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 650; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.05,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, "rgba(25, 22, 18, 0.42)");
    grad.addColorStop(0.55, "rgba(25, 22, 18, 0.14)");
    grad.addColorStop(1, "rgba(25, 22, 18, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const VinylCard3DViewer: React.FC<VinylCard3DViewerProps> = ({
  card,
  zoomMode,
  onZoomModeChange,
  onClose,
  isDarkMode = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [foldDegrees, setFoldDegrees] = useState<number>(178);
  const [activePreset, setActivePreset] = useState<CameraPreset>("front-angle");
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [loadingTextures, setLoadingTextures] = useState(true);

  const targetFoldRef = useRef<number>(178);
  const targetCameraPosRef = useRef<THREE.Vector3 | null>(new THREE.Vector3(1.15, 0.18, 2.35));
  const targetLookAtRef = useRef<THREE.Vector3 | null>(new THREE.Vector3(0, 0, 0));
  const requestRenderRef = useRef<(() => void) | null>(null);
  const rebuildModelRef = useRef<((nextCard: VinylCardData) => Promise<void>) | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);

  useEffect(() => {
    targetFoldRef.current = foldDegrees;
    requestRenderRef.current?.();
  }, [foldDegrees]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const bgHex = isDarkMode ? "#18181A" : "#F2F2F7";
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 7, 16);
    requestRenderRef.current?.();
  }, [isDarkMode]);

  const applyCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const isUnfolded = targetFoldRef.current < 85;
    const centerY = isUnfolded ? 0.32 : 0;
    const dist = isUnfolded ? 3.2 : 2.55;

    if (preset === "front-angle") {
      targetCameraPosRef.current = new THREE.Vector3(1.12, centerY + 0.18, dist * 0.92);
      targetLookAtRef.current = new THREE.Vector3(0, centerY, 0);
    } else if (preset === "front") {
      targetCameraPosRef.current = new THREE.Vector3(0, centerY, dist);
      targetLookAtRef.current = new THREE.Vector3(0, centerY, 0);
    } else if (preset === "back") {
      targetCameraPosRef.current = new THREE.Vector3(0, isUnfolded ? centerY : 0.38, -dist * 0.92);
      targetLookAtRef.current = new THREE.Vector3(0, isUnfolded ? centerY : 0.36, 0);
    } else {
      // side-spine
      targetCameraPosRef.current = new THREE.Vector3(1.65, 0.72, 0.48);
      targetLookAtRef.current = new THREE.Vector3(0, 0.56, 0);
    }
    requestRenderRef.current?.();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const initialBg = isDarkMode ? "#18181A" : "#F2F2F7";
    scene.background = new THREE.Color(initialBg);
    scene.fog = new THREE.Fog(initialBg, 7, 16);

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
    camera.position.set(1.12, 0.18, 2.38);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.45;
    pmremGenerator.dispose();

    // 3-Point Archival Studio Lighting (warm key + cool fill + soft rim)
    const hemiLight = new THREE.HemisphereLight(0xf6f8fc, 0xd8cfc2, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e9, 1.45);
    keyLight.position.set(2.4, 3.2, 2.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2;
    keyLight.shadow.camera.right = 2;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -2.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const backFillLight = new THREE.DirectionalLight(0xf2f5fa, 1.05);
    backFillLight.position.set(-2.2, 1.8, -2.6);
    scene.add(backFillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 1.15;
    controls.maxDistance = 5.5;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI - 0.08;
    controls.target.set(0, 0, 0);

    controls.addEventListener("start", () => {
      targetCameraPosRef.current = null;
      targetLookAtRef.current = null;
    });
    controls.addEventListener("change", () => {
      requestRender();
    });

    // Grounded soft contact shadow plane
    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(2.3, 1.5);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.12, 0);
    scene.add(shadowPlane);

    const bumpTex = createPaperGrainBumpTexture();
    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    let backPivotGroup: THREE.Group | null = null;
    let currentFoldDeg = targetFoldRef.current;
    const disposableTextures: THREE.Texture[] = [shadowTex, bumpTex, envTex];
    const disposableMeshes: Array<{ geo: THREE.BufferGeometry; mats: THREE.Material[] }> = [];

    const clearAssembly = () => {
      while (assemblyGroup.children.length > 0) {
        assemblyGroup.remove(assemblyGroup.children[0]);
      }
      disposableMeshes.forEach(({ geo, mats }) => {
        geo.dispose();
        mats.forEach((m) => m.dispose());
      });
      disposableMeshes.length = 0;
      backPivotGroup = null;
    };

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const buildCardGeometry = async (targetCard: VinylCardData) => {
      setLoadingTextures(true);
      try {
        const { frontCanvas, backCanvas, barColor } = await renderCardFacesToCanvases(
          targetCard,
          3
        );
        const sizeSpec =
          PRINT_SIZE_OPTIONS[targetCard.printSize] ?? PRINT_SIZE_OPTIONS["95x210"];
        const stock =
          PAPER_STOCK_OPTIONS[targetCard.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];

        clearAssembly();

        const unitPerMm = 0.01; // 100mm = 1 unit
        const cardW = sizeSpec.widthMm * unitPerMm;
        const frontH = sizeSpec.frontHeightMm * unitPerMm;
        const backH = sizeSpec.backHeightMm * unitPerMm;
        const thickness = 0.0046;
        const creaseGap = 0.0032;

        shadowPlane.position.y = -(frontH / 2 + 0.16);

        const frontTex = new THREE.CanvasTexture(frontCanvas);
        frontTex.colorSpace = THREE.SRGBColorSpace;
        frontTex.anisotropy = maxAniso;
        frontTex.needsUpdate = true;

        const backTex = new THREE.CanvasTexture(backCanvas);
        backTex.colorSpace = THREE.SRGBColorSpace;
        backTex.anisotropy = maxAniso;
        backTex.needsUpdate = true;

        const plainPaperTex = createPlainPaperTexture(stock.bgHex, stock.subtleRuleHex);
        disposableTextures.push(frontTex, backTex, plainPaperTex);

        const edgeColor = new THREE.Color(stock.bgHex).multiplyScalar(0.88);
        const edgeMat = new THREE.MeshStandardMaterial({
          color: edgeColor,
          roughness: 0.92,
          metalness: 0.0,
        });
        const plainPaperMat = new THREE.MeshStandardMaterial({
          map: plainPaperTex,
          bumpMap: bumpTex,
          bumpScale: 0.0014,
          roughness: 0.84,
          metalness: 0.01,
        });
        const frontFaceMat = new THREE.MeshStandardMaterial({
          map: frontTex,
          bumpMap: bumpTex,
          bumpScale: 0.0011,
          roughness: 0.76,
          metalness: 0.02,
        });
        const backFaceMat = new THREE.MeshStandardMaterial({
          map: backTex,
          bumpMap: bumpTex,
          bumpScale: 0.0011,
          roughness: 0.76,
          metalness: 0.02,
        });

        // 1. Front Body Cardstock
        const frontGeo = new THREE.BoxGeometry(cardW, frontH, thickness);
        const frontMats = [edgeMat, edgeMat, edgeMat, edgeMat, frontFaceMat, plainPaperMat];
        const frontMesh = new THREE.Mesh(frontGeo, frontMats);
        frontMesh.castShadow = !isSoftwareGl;
        frontMesh.receiveShadow = !isSoftwareGl;
        assemblyGroup.add(frontMesh);
        disposableMeshes.push({ geo: frontGeo, mats: frontMats });

        // 2. Hinged Back Panel
        backPivotGroup = new THREE.Group();
        backPivotGroup.position.set(0, frontH / 2, 0);
        assemblyGroup.add(backPivotGroup);

        const backGeo = new THREE.BoxGeometry(cardW, backH, thickness);
        const backMats = [edgeMat, edgeMat, edgeMat, edgeMat, backFaceMat, plainPaperMat];
        const backMesh = new THREE.Mesh(backGeo, backMats);
        backMesh.position.set(0, backH / 2, 0);
        backMesh.rotation.z = Math.PI;
        backMesh.castShadow = !isSoftwareGl;
        backMesh.receiveShadow = !isSoftwareGl;
        backPivotGroup.add(backMesh);
        disposableMeshes.push({ geo: backGeo, mats: backMats });

        const rad = THREE.MathUtils.degToRad(currentFoldDeg);
        backPivotGroup.rotation.x = -rad;

        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }
        requestRender();
      } finally {
        setLoadingTextures(false);
      }
    };

    rebuildModelRef.current = buildCardGeometry;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const delta = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        let needsAnother = false;

        if (backPivotGroup && Math.abs(currentFoldDeg - targetFoldRef.current) > 0.08) {
          currentFoldDeg = THREE.MathUtils.damp(
            currentFoldDeg,
            targetFoldRef.current,
            9,
            delta
          );
          backPivotGroup.rotation.x = -THREE.MathUtils.degToRad(currentFoldDeg);
          needsAnother = true;
        } else if (backPivotGroup) {
          currentFoldDeg = targetFoldRef.current;
          backPivotGroup.rotation.x = -THREE.MathUtils.degToRad(currentFoldDeg);
        }

        if (targetCameraPosRef.current && targetLookAtRef.current) {
          camera.position.x = THREE.MathUtils.damp(
            camera.position.x,
            targetCameraPosRef.current.x,
            8,
            delta
          );
          camera.position.y = THREE.MathUtils.damp(
            camera.position.y,
            targetCameraPosRef.current.y,
            8,
            delta
          );
          camera.position.z = THREE.MathUtils.damp(
            camera.position.z,
            targetCameraPosRef.current.z,
            8,
            delta
          );
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            targetLookAtRef.current.x,
            8,
            delta
          );
          controls.target.y = THREE.MathUtils.damp(
            controls.target.y,
            targetLookAtRef.current.y,
            8,
            delta
          );
          controls.target.z = THREE.MathUtils.damp(
            controls.target.z,
            targetLookAtRef.current.z,
            8,
            delta
          );

          const distLeft = _vec3
            .copy(camera.position)
            .distanceTo(targetCameraPosRef.current);
          if (distLeft > 0.004) {
            needsAnother = true;
          } else {
            camera.position.copy(targetCameraPosRef.current);
            controls.target.copy(targetLookAtRef.current);
            targetCameraPosRef.current = null;
            targetLookAtRef.current = null;
          }
        }

        const controlsActive = controls.update();
        if (controlsActive) needsAnother = true;

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsAnother) {
            requestRender();
          }
        };
        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    requestRenderRef.current = requestRender;

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    void buildCardGeometry(card);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.dispose();
      clearAssembly();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      disposableTextures.forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      requestRenderRef.current = null;
      rebuildModelRef.current = null;
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void rebuildModelRef.current?.(card);
  }, [card]);

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Unobstructed Dedicated WebGL Viewport */}
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {loadingTextures && (
        <div className="am-glass-capsule pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
          正在生成 3D 实体卡纸贴图...
        </div>
      )}

      {/* Fully Collapsible Bottom Control Dock with 2D/3D Mode Switch & Close Button */}
      <div
        className={`absolute bottom-5 left-1/2 z-20 w-[min(840px,94vw)] -translate-x-1/2 transition-transform duration-300 ease-out ${
          dockCollapsed ? "translate-y-[calc(100%+24px)] pointer-events-none" : "translate-y-0"
        }`}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed(true)}
            className="am-glass-capsule inline-flex items-center gap-1 rounded-t-2xl !border-b-0 px-3.5 py-1 text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#AEAEB2] dark:hover:text-white"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            <span>收起控制栏</span>
          </button>
        </div>

        <div className="am-glass-capsule flex flex-wrap items-center justify-between gap-3 rounded-3xl px-4 py-2.5 sm:rounded-full">
          {/* Mode Switch & Camera Angle Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onZoomModeChange("2d")}
                className={`rounded-full px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                  zoomMode === "2d"
                    ? "am-glass-btn-contrast font-semibold"
                    : "am-glass-btn font-medium"
                }`}
              >
                平面高清
              </button>
              <button
                type="button"
                onClick={() => onZoomModeChange("3d")}
                className={`rounded-full px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                  zoomMode === "3d"
                    ? "am-glass-btn-contrast font-semibold"
                    : "am-glass-btn font-medium"
                }`}
              >
                3D 实体
              </button>
            </div>

            <div className="mx-0.5 h-4 w-px bg-black/[0.1] dark:bg-white/[0.14]" />

            {(
              [
                { id: "front-angle", label: "立体正面" },
                { id: "front", label: "正视" },
                { id: "back", label: "背面" },
                { id: "side-spine", label: "折脊" },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyCameraPreset(preset.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activePreset === preset.id
                    ? "am-glass-btn-contrast font-semibold"
                    : "am-glass-btn"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Fold Angle Slider + Quick Fold/Unfold Reset */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
              <span className="whitespace-nowrap">对折</span>
              <input
                type="range"
                min={0}
                max={179}
                value={foldDegrees}
                onChange={(e) => setFoldDegrees(Number(e.target.value))}
                className="h-1.5 w-24 accent-[#1D1D1F] dark:accent-[#F5F5F7]"
              />
              <span className="w-8 text-right font-mono text-[11px] text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                {foldDegrees}°
              </span>
            </label>

            <button
              type="button"
              onClick={() => {
                setFoldDegrees((prev) => (prev > 90 ? 0 : 178));
                setTimeout(() => applyCameraPreset("front-angle"), 20);
              }}
              className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3 text-[#6E6E73] dark:text-[#AEAEB2]" />
              <span>{foldDegrees > 90 ? "展开" : "对折"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* When dock is fully collapsed, show only a minimal expand button at bottom center */}
      {dockCollapsed && (
        <div className="absolute bottom-5 left-1/2 z-20 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setDockCollapsed(false)}
            className="am-glass-capsule inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            <ChevronUp className="h-4 w-4 text-[#1D1D1F] dark:text-[#F5F5F7]" />
            <span>展开 3D 控制栏</span>
          </button>
        </div>
      )}
    </div>
  );
};
