import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface MarketScene3DProps {
  className?: string;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function createFloorGridTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070910';
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric rings
  const cx = size / 2;
  const cy = size / 2;
  ctx.strokeStyle = 'rgba(124, 58, 237, 0.14)';
  ctx.lineWidth = 1.5;
  for (let r = 80; r < 500; r += 70) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Orthogonal institutional grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let x = 0; x <= size; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Orange mid-price equilibrium axis
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 64);
  ctx.lineTo(cx, size - 64);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function MarketScene3D({ className = '' }: MarketScene3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) {
        setFallbackActive(true);
        return;
      }
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setFallbackActive(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06070c);
    scene.fog = new THREE.FogExp2(0x06070c, 0.042);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 720;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    camera.position.set(0, 6.4, 15.6);
    camera.lookAt(0, 1.3, 0);

    // Three-point institutional studio lighting + subtle violet ambient
    const hemiLight = new THREE.HemisphereLight(0x8b7ff0, 0x0b0f1c, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffcf99, 2.2);
    keyLight.position.set(10, 14, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7c3aed, 1.9);
    rimLight.position.set(-12, 8, -10);
    scene.add(rimLight);

    const accentPoint = new THREE.PointLight(0xf97316, 12, 22, 1.6);
    accentPoint.position.set(0, 3.2, 2.4);
    scene.add(accentPoint);

    // Floor plane with procedural grid texture
    const gridTexture = createFloorGridTexture();
    gridTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const floorGeo = new THREE.PlaneGeometry(46, 46);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTexture,
      roughness: 0.42,
      metalness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    scene.add(floor);

    // Central Composite Matching-Engine Core Sculpture (multi-part THREE.Group)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 0, 0);
    scene.add(coreGroup);

    const basePlinthMat = new THREE.MeshStandardMaterial({
      color: 0x101420,
      metalness: 0.85,
      roughness: 0.28,
    });
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.05, 0.26, 48), basePlinthMat);
    basePlinth.position.y = 0.13;
    basePlinth.receiveShadow = true;
    basePlinth.castShadow = true;
    coreGroup.add(basePlinth);

    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x1d2336,
      metalness: 0.92,
      roughness: 0.18,
    });
    const innerCollar = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.0, 0.34, 36), collarMat);
    innerCollar.position.y = 0.43;
    coreGroup.add(innerCollar);

    const ringOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 0.7,
      metalness: 0.75,
      roughness: 0.22,
    });
    const eqRing = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.045, 16, 84), ringOrangeMat);
    eqRing.rotation.x = Math.PI / 2;
    eqRing.position.y = 0.31;
    coreGroup.add(eqRing);

    const gyroOuterMat = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      metalness: 0.95,
      roughness: 0.2,
    });
    const gyroOuter = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.055, 20, 90), gyroOuterMat);
    gyroOuter.position.y = 2.65;
    coreGroup.add(gyroOuter);

    const gyroInnerMat = new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.25,
    });
    const gyroInner = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.04, 18, 72), gyroInnerMat);
    gyroInner.position.y = 2.65;
    coreGroup.add(gyroInner);

    const crystalGeo = new THREE.OctahedronGeometry(0.88, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xc4b5fd,
      metalness: 0.25,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.55 : 0.82,
      transmission: isSoftwareGl ? 0 : 0.65,
      ior: 1.75,
      thickness: 1.4,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.38,
    });
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.y = 2.65;
    coreGroup.add(crystal);

    // Instanced Order-Book Depth Columns (Bids on -X, Asks on +X)
    const colsPerSide = 48;
    const totalBars = colsPerSide * 2;
    const barGeo = new THREE.BoxGeometry(0.46, 1, 0.46);
    barGeo.translate(0, 0.5, 0); // pivot at bottom-center so bars sit flush on floor
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.72,
      roughness: 0.28,
      emissive: 0x0a0d14,
      emissiveIntensity: 0.2,
    });
    const bookMesh = new THREE.InstancedMesh(barGeo, barMat, totalBars);
    bookMesh.castShadow = !isSoftwareGl;
    bookMesh.receiveShadow = true;
    bookMesh.frustumCulled = false;

    interface BarMeta {
      x: number;
      z: number;
      baseHeight: number;
      phase: number;
      speed: number;
      isBid: boolean;
    }
    const barMetas: BarMeta[] = [];
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const isBid = sideIdx === 0;
      const sign = isBid ? -1 : 1;
      for (let i = 0; i < colsPerSide; i++) {
        const row = Math.floor(i / 8); // 6 depth rows in Z
        const col = i % 8; // 8 price levels outward from spread
        const x = sign * (3.1 + col * 0.76);
        const z = -2.2 + row * 0.88;
        const depthFactor = 0.55 + (col / 8) * 2.75 + Math.sin(row * 0.9 + col * 0.6) * 0.55;
        const baseHeight = Math.max(0.28, depthFactor);
        barMetas.push({
          x,
          z,
          baseHeight,
          phase: i * 0.43 + sideIdx * 1.4,
          speed: 0.8 + ((i * 17) % 10) * 0.08,
          isBid,
        });

        const idx = sideIdx * colsPerSide + i;
        if (isBid) {
          _color.setHSL(0.44 + col * 0.008, 0.72, 0.34 + (1 - col / 10) * 0.14);
        } else {
          _color.setHSL(0.96 - col * 0.015, 0.78, 0.38 + (1 - col / 10) * 0.14);
        }
        bookMesh.setColorAt(idx, _color);
      }
    }
    if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
    scene.add(bookMesh);

    // Floating illuminated price trajectory ribbon
    const curvePoints: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const x = -9.5 + t * 19;
      const y = 1.65 + Math.sin(t * Math.PI * 3.1) * 0.75 + t * 1.4;
      const z = -2.8 + Math.cos(t * Math.PI * 2) * 1.1;
      curvePoints.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 96, 0.036, 10, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.5,
    });
    const priceRibbon = new THREE.Mesh(tubeGeo, tubeMat);
    scene.add(priceRibbon);

    // Instanced subtle ambient microstructure dust / order packets
    const packetCount = 90;
    const packetGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.6,
      roughness: 0.3,
      metalness: 0.4,
    });
    const packetMesh = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
    packetMesh.frustumCulled = false;
    const packetSeeds = Array.from({ length: packetCount }, (_, i) => ({
      angle: (i / packetCount) * Math.PI * 2,
      radius: 3.4 + (i % 7) * 1.25,
      height: 0.7 + ((i * 31) % 45) * 0.12,
      speed: 0.12 + ((i * 11) % 9) * 0.028,
    }));
    scene.add(packetMesh);

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerRef.current.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function updateScene(elapsed: number, dt: number) {
      // Smooth interactive camera parallax
      const targetX = pointerRef.current.x * 2.2 + Math.sin(elapsed * 0.18) * 0.6;
      const targetY = 6.2 - pointerRef.current.y * 0.85;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 2.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 2.2, dt);
      camera.lookAt(0, 1.45, 0);

      // Core mechanical rotation
      gyroOuter.rotation.y = elapsed * 0.35;
      gyroOuter.rotation.x = Math.sin(elapsed * 0.25) * 0.45 + 0.35;
      gyroInner.rotation.y = -elapsed * 0.55;
      gyroInner.rotation.z = elapsed * 0.3;
      crystal.rotation.y = elapsed * 0.42;
      crystal.position.y = 2.65 + Math.sin(elapsed * 1.1) * 0.14;

      // Animate order-book depth monoliths smoothly
      for (let i = 0; i < totalBars; i++) {
        const m = barMetas[i];
        const wave = Math.sin(elapsed * m.speed + m.phase) * 0.32 + Math.cos(elapsed * 0.5 + m.x * 0.4) * 0.16;
        const h = Math.max(0.2, m.baseHeight + wave);
        _dummy.position.set(m.x, 0, m.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, h, 1);
        _dummy.updateMatrix();
        bookMesh.setMatrixAt(i, _dummy.matrix);
      }
      bookMesh.instanceMatrix.needsUpdate = true;

      // Orbiting order packets
      for (let i = 0; i < packetCount; i++) {
        const s = packetSeeds[i];
        const ang = s.angle + elapsed * s.speed;
        _dummy.position.set(
          Math.cos(ang) * s.radius,
          s.height + Math.sin(elapsed * 0.8 + i) * 0.25,
          Math.sin(ang) * s.radius * 0.58
        );
        _dummy.rotation.set(elapsed * 0.5 + i, elapsed * 0.4, 0);
        _dummy.scale.setScalar(0.85 + Math.sin(elapsed + i) * 0.2);
        _dummy.updateMatrix();
        packetMesh.setMatrixAt(i, _dummy.matrix);
      }
      packetMesh.instanceMatrix.needsUpdate = true;
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 8);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta() || 0.016);
      const elapsed = clock.getElapsedTime();
      updateScene(elapsed, dt);
      renderer.render(scene, camera);
      if (prefersReduced) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      gridTexture.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      barGeo.dispose();
      barMat.dispose();
      tubeGeo.dispose();
      tubeMat.dispose();
      packetGeo.dispose();
      packetMat.dispose();
      crystalGeo.dispose();
      crystalMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        className={`relative overflow-hidden bg-[#06070c] ${className}`}
        aria-hidden="true"
      >
        <div
          className="absolute inset-0 opacity-80"
          style={{
            backgroundImage:
              'radial-gradient(60% 50% at 50% 42%, rgba(124, 58, 237, 0.24), transparent 70%), radial-gradient(40% 35% at 50% 60%, rgba(249, 115, 22, 0.14), transparent 72%)',
          }}
        />
        <svg viewBox="0 0 1200 600" className="absolute inset-0 w-full h-full opacity-45">
          <g stroke="rgba(148,163,184,0.14)" strokeWidth="1">
            {Array.from({ length: 12 }).map((_, i) => (
              <line key={`h-${i}`} x1="0" y1={i * 55} x2="1200" y2={i * 55} />
            ))}
            {Array.from({ length: 16 }).map((_, i) => (
              <line key={`v-${i}`} x1={i * 80} y1="0" x2={i * 80} y2="600" />
            ))}
          </g>
          <path
            d="M 40 430 Q 260 320 440 370 T 790 250 T 1160 190"
            fill="none"
            stroke="#f97316"
            strokeWidth="2.5"
          />
          {Array.from({ length: 18 }).map((_, i) => {
            const h = 45 + (i % 6) * 28;
            return (
              <rect
                key={`b-${i}`}
                x={80 + i * 24}
                y={520 - h}
                width="16"
                height={h}
                fill="rgba(16,185,129,0.28)"
              />
            );
          })}
          {Array.from({ length: 18 }).map((_, i) => {
            const h = 45 + ((i + 2) % 6) * 28;
            return (
              <rect
                key={`a-${i}`}
                x={680 + i * 24}
                y={520 - h}
                width="16"
                height={h}
                fill="rgba(244,63,94,0.28)"
              />
            );
          })}
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className={`w-full h-full ${className}`} aria-hidden="true" />;
}
