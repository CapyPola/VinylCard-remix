import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  getEffectiveCardDimensions,
  PAPER_STOCK_OPTIONS,
  type VinylCardData,
} from "../types/card";
import { renderCardFacesToCanvases } from "../utils/cardExporter";
import type { ZoomCameraPreset } from "./ZoomControlDock";

interface VinylCard3DViewerProps {
  card: VinylCardData;
  foldDegrees: number;
  cameraCommand: { preset: ZoomCameraPreset; seq: number };
  isDarkMode?: boolean;
  isActive?: boolean;
}

type CameraPreset = ZoomCameraPreset;

const _vec3 = new THREE.Vector3();
const yieldFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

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
  const size = 128;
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
  tex.repeat.set(8, 16);
  tex.needsUpdate = true;
  return tex;
}

function createPlainPaperTexture(bgHex: string, subtleRuleHex: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = subtleRuleHex;
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 12);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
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
  foldDegrees,
  cameraCommand,
  isDarkMode = false,
  isActive = true,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loadingTextures, setLoadingTextures] = useState(true);

  const isActiveRef = useRef<boolean>(isActive);
  isActiveRef.current = isActive;
  const latestCardRef = useRef<VinylCardData>(card);
  latestCardRef.current = card;
  const lastBuiltCardRef = useRef<VinylCardData | null>(null);

  const targetFoldRef = useRef<number>(foldDegrees);
  const targetCameraPosRef = useRef<THREE.Vector3 | null>(new THREE.Vector3(1.15, 0.18, 2.35));
  const targetLookAtRef = useRef<THREE.Vector3 | null>(new THREE.Vector3(0, 0, 0));
  const requestRenderRef = useRef<(() => void) | null>(null);
  const handleResizeRef = useRef<(() => void) | null>(null);
  const rebuildModelRef = useRef<((nextCard: VinylCardData) => Promise<void>) | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const dimsRef = useRef(getEffectiveCardDimensions(card));
  dimsRef.current = getEffectiveCardDimensions(card);

  useEffect(() => {
    targetFoldRef.current = foldDegrees;
    requestRenderRef.current?.();
  }, [foldDegrees]);

  useEffect(() => {
    if (isActive) {
      handleResizeRef.current?.();
      requestRenderRef.current?.();
      if (rebuildModelRef.current && lastBuiltCardRef.current !== latestCardRef.current) {
        void rebuildModelRef.current(latestCardRef.current);
      }
    }
  }, [isActive]);

  const applyCameraPreset = (preset: CameraPreset, foldDegOverride?: number) => {
    const dims = dimsRef.current;
    const scaleRatio = dims.isCd ? dims.frontHeightMm / 188 : 1;
    const isUnfolded = (foldDegOverride ?? targetFoldRef.current) < 85;
    const centerY = (isUnfolded ? 0.32 : 0) * scaleRatio;
    const dist = (isUnfolded ? 3.2 : 2.55) * scaleRatio;
    const spineZOffset = dims.isTrifold ? -(dims.spineHeightMm * 0.01) / 2 : 0;

    if (preset === "front-angle") {
      targetCameraPosRef.current = new THREE.Vector3(
        1.12 * scaleRatio,
        centerY + 0.18 * scaleRatio,
        dist * 0.92
      );
      targetLookAtRef.current = new THREE.Vector3(0, centerY, spineZOffset);
    } else if (preset === "front") {
      targetCameraPosRef.current = new THREE.Vector3(0, centerY, dist);
      targetLookAtRef.current = new THREE.Vector3(0, centerY, 0);
    } else if (preset === "back") {
      targetCameraPosRef.current = new THREE.Vector3(
        0,
        isUnfolded ? centerY : 0.38 * scaleRatio,
        -dist * 0.92
      );
      targetLookAtRef.current = new THREE.Vector3(
        0,
        isUnfolded ? centerY : 0.36 * scaleRatio,
        spineZOffset * 2
      );
    } else {
      // side-spine
      targetCameraPosRef.current = new THREE.Vector3(
        1.65 * scaleRatio,
        0.72 * scaleRatio,
        0.48 * scaleRatio
      );
      targetLookAtRef.current = new THREE.Vector3(
        0,
        0.56 * scaleRatio,
        spineZOffset
      );
    }
    requestRenderRef.current?.();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let initTimer = 0;
    let cleanupScene: (() => void) | null = null;

    const initThree = async () => {
      if (disposed || !container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      await yieldFrame();
      if (disposed) return;

      const scene = new THREE.Scene();
      sceneRef.current = scene;

      const width = Math.max(320, container.clientWidth);
      const height = Math.max(320, container.clientHeight);
      const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
      const initScaleRatio = dimsRef.current.isCd ? dimsRef.current.frontHeightMm / 188 : 1;
      camera.position.set(1.12 * initScaleRatio, 0.18 * initScaleRatio, 2.38 * initScaleRatio);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);

      await yieldFrame();
      if (disposed) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        return;
      }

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
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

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

    let spinePivotGroup: THREE.Group | null = null;
    let backPivotGroup: THREE.Group | null = null;
    let activeIsTrifold = false;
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
      spinePivotGroup = null;
      backPivotGroup = null;
      activeIsTrifold = false;
    };

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const applyFoldRotation = (deg: number) => {
      const rad = THREE.MathUtils.degToRad(deg);
      if (activeIsTrifold && spinePivotGroup && backPivotGroup) {
        spinePivotGroup.rotation.x = -rad / 2;
        backPivotGroup.rotation.x = -rad / 2;
      } else if (backPivotGroup) {
        backPivotGroup.rotation.x = -rad;
      }
    };

    const buildCardGeometry = async (targetCard: VinylCardData) => {
      if (disposed) return;
      if (!isActiveRef.current) return;
      if (lastBuiltCardRef.current === targetCard) return;

      setLoadingTextures(true);
      try {
        if (typeof document !== "undefined" && document.fonts?.ready) {
          await document.fonts.ready;
        }
        await yieldFrame();
        if (disposed) return;

        const { frontCanvas, backCanvas, spineCanvas } = await renderCardFacesToCanvases(
          targetCard,
          isSoftwareGl ? 2 : 2.25
        );
        if (disposed) return;
        await yieldFrame();
        if (disposed) return;

        const dims = getEffectiveCardDimensions(targetCard);
        const stock =
          PAPER_STOCK_OPTIONS[targetCard.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];

        clearAssembly();

        const unitPerMm = 0.01; // 100mm = 1 unit
        const cardW = dims.widthMm * unitPerMm;
        const frontH = dims.frontHeightMm * unitPerMm;
        const backH = dims.backHeightMm * unitPerMm;
        const spineH = dims.spineHeightMm * unitPerMm;
        const thickness = 0.0046;

        shadowPlane.position.y = -(frontH / 2 + (dims.isCd ? 0.11 : 0.16));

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

        if (dims.isTrifold && spineCanvas && spineH > 0) {
          activeIsTrifold = true;

          const spineTex = new THREE.CanvasTexture(spineCanvas);
          spineTex.colorSpace = THREE.SRGBColorSpace;
          spineTex.anisotropy = maxAniso;
          spineTex.needsUpdate = true;
          disposableTextures.push(spineTex);

          const spineFaceMat = new THREE.MeshStandardMaterial({
            map: spineTex,
            bumpMap: bumpTex,
            bumpScale: 0.0011,
            roughness: 0.76,
            metalness: 0.02,
          });

          // 2A. Hinged CD Top Spine Panel
          spinePivotGroup = new THREE.Group();
          spinePivotGroup.position.set(0, frontH / 2, 0);
          assemblyGroup.add(spinePivotGroup);

          const spineGeo = new THREE.BoxGeometry(cardW, spineH, thickness);
          const spineMats = [edgeMat, edgeMat, edgeMat, edgeMat, spineFaceMat, plainPaperMat];
          const spineMesh = new THREE.Mesh(spineGeo, spineMats);
          spineMesh.position.set(0, spineH / 2, 0);
          spineMesh.castShadow = !isSoftwareGl;
          spineMesh.receiveShadow = !isSoftwareGl;
          spinePivotGroup.add(spineMesh);
          disposableMeshes.push({ geo: spineGeo, mats: spineMats });

          // 2B. Hinged Back Panel attached to top edge of Spine
          backPivotGroup = new THREE.Group();
          backPivotGroup.position.set(0, spineH, 0);
          spinePivotGroup.add(backPivotGroup);

          const backGeo = new THREE.BoxGeometry(cardW, backH, thickness);
          const backMats = [edgeMat, edgeMat, edgeMat, edgeMat, backFaceMat, plainPaperMat];
          const backMesh = new THREE.Mesh(backGeo, backMats);
          backMesh.position.set(0, backH / 2, 0);
          backMesh.rotation.z = Math.PI;
          backMesh.castShadow = !isSoftwareGl;
          backMesh.receiveShadow = !isSoftwareGl;
          backPivotGroup.add(backMesh);
          disposableMeshes.push({ geo: backGeo, mats: backMats });
        } else {
          // 2. Standard 2-Panel Hinged Back Panel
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
        }

        applyFoldRotation(currentFoldDeg);
        lastBuiltCardRef.current = targetCard;

        await yieldFrame();
        if (disposed) return;

        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }
        requestRender();
      } finally {
        if (!disposed) {
          setLoadingTextures(false);
        }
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
      if (disposed || !isActiveRef.current) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed || !isActiveRef.current) {
          renderBusy = false;
          renderDirty = false;
          return;
        }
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
          applyFoldRotation(currentFoldDeg);
          needsAnother = true;
        } else if (backPivotGroup) {
          currentFoldDeg = targetFoldRef.current;
          applyFoldRotation(currentFoldDeg);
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
          if (!disposed && isActiveRef.current && (renderDirty || needsAnother)) {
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
      if (disposed || !container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    handleResizeRef.current = handleResize;

    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    cleanupScene = () => {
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
      handleResizeRef.current = null;
      rebuildModelRef.current = null;
      sceneRef.current = null;
    };

    void buildCardGeometry(latestCardRef.current);
  };

  initTimer = window.setTimeout(() => {
    void initThree();
  }, 220);

  return () => {
    disposed = true;
    window.clearTimeout(initTimer);
    cleanupScene?.();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

useEffect(() => {
  if (isActiveRef.current) {
    void rebuildModelRef.current?.(card);
  }
}, [card]);

  useEffect(() => {
    if (cameraCommand.seq === 0) return;
    applyCameraPreset(cameraCommand.preset, foldDegrees);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraCommand]);

  return (
    <div className="relative h-full w-full touch-none overflow-hidden select-none">
      {/* Unobstructed Dedicated WebGL Viewport */}
      <div ref={mountRef} className="h-full w-full touch-none cursor-grab active:cursor-grabbing" />

      {loadingTextures && (
        <div className="am-glass-dropdown pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 rounded-xl px-4 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
          正在生成 3D 实体卡纸贴图...
        </div>
      )}
    </div>
  );
};
