import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const StaticKnotFallback = () => (
  <div
    aria-hidden="true"
    style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    <svg viewBox="0 0 220 220" width="84%" height="84%" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ls-knot-fallback" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1d4ed8" />
          <stop offset="50%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <path
        d="M110 26 C158 26, 188 64, 172 108 C156 152, 92 190, 56 160 C20 130, 38 62, 88 52 C138 42, 182 88, 166 138 C150 188, 86 186, 62 142"
        fill="none"
        stroke="url(#ls-knot-fallback)"
        strokeWidth="22"
        strokeLinecap="round"
        opacity="0.88"
      />
    </svg>
  </div>
);

/**
 * Custom parametric asymmetric Möbius (2,3) knot curve with smooth intertwined loops.
 */
class AsymmetricMobiusKnotCurve extends THREE.Curve {
  constructor(scale = 0.72) {
    super();
    this.scale = scale;
  }

  getPoint(t, optionalTarget = new THREE.Vector3()) {
    const u = t * Math.PI * 2;
    const asym = 1.0 + 0.14 * Math.sin(u + 0.55) + 0.06 * Math.cos(2 * u);
    const r = (1.18 + 0.44 * Math.cos(3 * u)) * asym;

    const x = r * Math.cos(2 * u);
    const y = r * Math.sin(2 * u) * 0.92;
    const z = 0.52 * Math.sin(3 * u) + 0.14 * Math.cos(u - 0.4);

    return optionalTarget.set(x, y, z).multiplyScalar(this.scale);
  }
}

/**
 * High-contrast studio environment map with dark navy contrast panels, crisp pearl
 * specular strips, and cobalt/teal/emerald bounce lighting for rich pearlescent depth.
 */
function createEnterpriseStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0c192c');

  const panelGeo = new THREE.PlaneGeometry(12, 12);

  // Bright pearl specular strip overhead for sharp, non-plastic highlights
  const topStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff'), side: THREE.DoubleSide })
  );
  topStrip.position.set(1.5, 6.5, 2.5);
  topStrip.lookAt(0, 0, 0);
  envScene.add(topStrip);

  // Rich cobalt blue left key panel
  const leftPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#2563eb'), side: THREE.DoubleSide })
  );
  leftPanel.position.set(-7, 1.5, 2);
  leftPanel.rotation.y = Math.PI / 2;
  envScene.add(leftPanel);

  // Deep teal right fill panel
  const rightPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#0d9488'), side: THREE.DoubleSide })
  );
  rightPanel.position.set(7, -0.5, 2);
  rightPanel.rotation.y = -Math.PI / 2;
  envScene.add(rightPanel);

  // Subtle emerald lower bounce
  const bottomPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#059669'), side: THREE.DoubleSide })
  );
  bottomPanel.position.set(0, -7, 1);
  bottomPanel.rotation.x = -Math.PI / 2;
  envScene.add(bottomPanel);

  // Secondary pearl rim strip for crisp silhouette separation
  const rimStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 2.0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0f2fe'), side: THREE.DoubleSide })
  );
  rimStrip.position.set(-3, 4.5, -5.5);
  rimStrip.lookAt(0, 0, 0);
  envScene.add(rimStrip);

  const renderTarget = pmrem.fromScene(envScene, 0.035);
  panelGeo.dispose();
  topStrip.geometry.dispose();
  rimStrip.geometry.dispose();
  envScene.traverse((obj) => {
    if (obj.material) obj.material.dispose();
  });
  pmrem.dispose();

  return renderTarget;
}

/**
 * Sculptural, asymmetric 3D Möbius knot with cobalt blue, deep teal, and subtle emerald
 * pearlescent reflections. Respects `prefers-reduced-motion` and falls back to static SVG.
 */
export const IridescentOrb3D = () => {
  const containerRef = useRef(null);
  const [webglSupported, setWebglSupported] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!gl) {
      setWebglSupported(false);
      return;
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;

    let renderer;
    let scene;
    let camera;
    let geometry;
    let material;
    let knotMesh;
    let envTarget;
    let rafId = null;
    let resizeObserver = null;

    try {
      const width = container.clientWidth || 330;
      const height = container.clientHeight || 330;

      scene = new THREE.Scene();

      camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
      camera.position.set(0, 0, 5.1);

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.outline = 'none';
      renderer.domElement.setAttribute('aria-hidden', 'true');

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      envTarget = createEnterpriseStudioEnv(renderer);
      scene.environment = envTarget.texture;

      // Build smooth, intertwined asymmetric Möbius knot tube
      const tubularSegments = 240;
      const radialSegments = 44;
      const curve = new AsymmetricMobiusKnotCurve(0.74);
      geometry = new THREE.TubeGeometry(curve, tubularSegments, 0.22, radialSegments, true);

      // Apply smooth elliptical Möbius ribbon twist + rich cobalt/teal/emerald vertex gradient
      const posAttr = geometry.attributes.position;
      const vertexCount = posAttr.count;
      const colors = new Float32Array(vertexCount * 3);

      const cCobaltDeep = new THREE.Color('#1e40af');
      const cCobaltBright = new THREE.Color('#2563eb');
      const cTealDeep = new THREE.Color('#0f766e');
      const cEmerald = new THREE.Color('#059669');
      const tmpColor = new THREE.Color();
      const centerPt = new THREE.Vector3();
      const offsetVec = new THREE.Vector3();

      const ringStride = radialSegments + 1;
      for (let i = 0; i <= tubularSegments; i++) {
        const t = i / tubularSegments;
        curve.getPointAt(t, centerPt);

        // Smooth asymmetric ribbon thickness modulation along the knot
        const ribbonScale = 0.88 + 0.18 * Math.sin(t * Math.PI * 4 + 0.5);

        // Gradient cycle: Deep Cobalt -> Deep Teal -> Subtle Emerald -> Luminous Cobalt
        const phase = t * 4;
        const seg = Math.floor(phase) % 4;
        const frac = phase - Math.floor(phase);
        const palette = [cCobaltDeep, cTealDeep, cEmerald, cCobaltBright];
        tmpColor.copy(palette[seg]).lerp(palette[(seg + 1) % 4], frac);

        for (let j = 0; j < ringStride; j++) {
          const idx = i * ringStride + j;
          if (idx >= vertexCount) continue;

          offsetVec.fromBufferAttribute(posAttr, idx).sub(centerPt);
          // Elliptical Möbius flattening & gentle twist
          const vAngle = (j / radialSegments) * Math.PI * 2 + t * Math.PI * 3;
          const squeeze = 1.0 + 0.22 * Math.cos(2 * vAngle);
          offsetVec.multiplyScalar(ribbonScale * squeeze).add(centerPt);

          posAttr.setXYZ(idx, offsetVec.x, offsetVec.y, offsetVec.z);

          colors[idx * 3] = tmpColor.r;
          colors[idx * 3 + 1] = tmpColor.g;
          colors[idx * 3 + 2] = tmpColor.b;
        }
      }

      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.computeVertexNormals();

      material = new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        color: new THREE.Color('#ffffff'),
        roughness: 0.16,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 0.78,
        iridescenceIOR: 1.4,
        iridescenceThicknessRange: [220, 460],
        sheen: 0.45,
        sheenRoughness: 0.25,
        sheenColor: new THREE.Color('#e0f2fe'),
        envMapIntensity: 1.45,
      });

      knotMesh = new THREE.Mesh(geometry, material);
      knotMesh.rotation.set(0.35, -0.45, 0.2);
      scene.add(knotMesh);

      // Crisp studio lighting for depth and pearlescent edge contrast
      const ambient = new THREE.AmbientLight('#e2e8f0', 0.45);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight('#ffffff', 1.85);
      keyLight.position.set(4.5, 5, 4.5);
      scene.add(keyLight);

      const cobaltRim = new THREE.PointLight('#3b82f6', 3.2, 16);
      cobaltRim.position.set(-4, 2.5, 3);
      scene.add(cobaltRim);

      const tealFill = new THREE.PointLight('#14b8a6', 2.8, 16);
      tealFill.position.set(3.5, -3.0, 3.2);
      scene.add(tealFill);

      const emeraldBack = new THREE.DirectionalLight('#10b981', 0.9);
      emeraldBack.position.set(-2, -4, -3.5);
      scene.add(emeraldBack);

      // Subtle cursor-responsive tilt
      const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
      const handlePointerMove = (e) => {
        if (prefersReducedMotion) return;
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        pointer.targetX = nx * 0.22;
        pointer.targetY = -ny * 0.16;
      };
      window.addEventListener('pointermove', handlePointerMove, { passive: true });

      const clock = new THREE.Clock();

      const renderFrame = () => {
        const t = clock.getElapsedTime();

        if (!prefersReducedMotion) {
          pointer.x += (pointer.targetX - pointer.x) * 0.04;
          pointer.y += (pointer.targetY - pointer.y) * 0.04;

          knotMesh.rotation.y = -0.45 + t * 0.14 + pointer.x * 0.5;
          knotMesh.rotation.x = 0.35 + Math.sin(t * 0.35) * 0.1 + pointer.y * 0.4;
          knotMesh.rotation.z = 0.2 + Math.cos(t * 0.25) * 0.06;
          knotMesh.position.y = Math.sin(t * 0.85) * 0.06 + pointer.y * 0.07;
          knotMesh.position.x = pointer.x * 0.08;
        }

        renderer.render(scene, camera);

        if (!prefersReducedMotion) {
          rafId = requestAnimationFrame(renderFrame);
        }
      };

      renderFrame();

      const handleMotionChange = (e) => {
        prefersReducedMotion = e.matches;
        if (prefersReducedMotion && rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        } else if (!prefersReducedMotion && !rafId) {
          clock.getDelta();
          rafId = requestAnimationFrame(renderFrame);
        }
      };
      motionQuery.addEventListener('change', handleMotionChange);

      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = entry.contentRect.width;
          const h = entry.contentRect.height;
          if (w > 0 && h > 0) {
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
            if (prefersReducedMotion) {
              renderer.render(scene, camera);
            }
          }
        }
      });
      resizeObserver.observe(container);

      return () => {
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('pointermove', handlePointerMove);
        motionQuery.removeEventListener('change', handleMotionChange);
        if (resizeObserver) resizeObserver.disconnect();
        if (envTarget) envTarget.dispose();
        if (geometry) geometry.dispose();
        if (material) material.dispose();
        if (renderer) {
          renderer.dispose();
          if (renderer.domElement && renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement);
          }
        }
      };
    } catch {
      setWebglSupported(false);
      return undefined;
    }
  }, []);

  return (
    <div ref={containerRef} className="ls-hero-orb-wrap" aria-hidden="true">
      {!webglSupported && <StaticKnotFallback />}
    </div>
  );
};
