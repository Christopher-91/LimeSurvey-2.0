import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const StaticRingFallback = () => (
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
    <div
      style={{
        width: '74%',
        height: '74%',
        borderRadius: '50%',
        background:
          'conic-gradient(from 140deg, rgba(96, 165, 250, 0.92), rgba(167, 139, 250, 0.9), rgba(52, 211, 153, 0.85), rgba(224, 242, 254, 0.95), rgba(96, 165, 250, 0.92))',
        WebkitMask: 'radial-gradient(farthest-side, transparent 54%, #000 55%)',
        mask: 'radial-gradient(farthest-side, transparent 54%, #000 55%)',
        boxShadow: '0 20px 45px -15px rgba(79, 70, 229, 0.22)',
        transform: 'rotate(-14deg) scaleY(0.88)',
      }}
    />
  </div>
);

/**
 * Creates a soft studio environment texture for realistic glass & iridescent reflections
 * using icy blue, pearl white, soft lavender, subtle mint, and faint navy depth.
 */
function createSoftStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#dbeafe');

  const panelGeo = new THREE.PlaneGeometry(12, 12);

  // Soft pearl highlight overhead
  const topPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#f8fafc'), side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 7, 1);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  // Rich sky blue left fill
  const leftPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#60a5fa'), side: THREE.DoubleSide })
  );
  leftPanel.position.set(-7, 1, 2);
  leftPanel.rotation.y = Math.PI / 2;
  envScene.add(leftPanel);

  // Soft lavender / indigo right fill
  const rightPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#a78bfa'), side: THREE.DoubleSide })
  );
  rightPanel.position.set(7, 0.5, 2);
  rightPanel.rotation.y = -Math.PI / 2;
  envScene.add(rightPanel);

  // LimeSurvey emerald-mint lower bounce
  const bottomPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#34d399'), side: THREE.DoubleSide })
  );
  bottomPanel.position.set(0, -7, 1);
  bottomPanel.rotation.x = -Math.PI / 2;
  envScene.add(bottomPanel);

  // Faint navy accent strip for crisp glass edge contrast
  const navyStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 2.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#1e3a8a'), side: THREE.DoubleSide })
  );
  navyStrip.position.set(-2, -3.5, -6);
  navyStrip.lookAt(0, 0, 0);
  envScene.add(navyStrip);

  const renderTarget = pmrem.fromScene(envScene, 0.04);
  panelGeo.dispose();
  navyStrip.geometry.dispose();
  envScene.traverse((obj) => {
    if (obj.material) obj.material.dispose();
  });
  pmrem.dispose();

  return renderTarget;
}

/**
 * Softly twisted iridescent glass ring/torus rendered on a transparent WebGL canvas.
 * Falls back gracefully to a static CSS ring if WebGL is unavailable, and stops
 * animation when `prefers-reduced-motion: reduce` is active.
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
    let ringMesh;
    let envTarget;
    let rafId = null;
    let resizeObserver = null;

    try {
      const width = container.clientWidth || 380;
      const height = container.clientHeight || 380;

      scene = new THREE.Scene();

      camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
      camera.position.set(0, 0, 5.4);

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.outline = 'none';
      renderer.domElement.setAttribute('aria-hidden', 'true');

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      envTarget = createSoftStudioEnv(renderer);
      scene.environment = envTarget.texture;

      // Build a high-resolution torus and sculpt it into a softly twisted elliptical glass ring
      const majorRadius = 1.15;
      const tubeRadius = 0.36;
      const radialSegments = 72;
      const tubularSegments = 160;

      geometry = new THREE.TorusGeometry(majorRadius, tubeRadius, radialSegments, tubularSegments);
      const posAttr = geometry.attributes.position;
      const vertexCount = posAttr.count;

      // Precompute parametric ring angles (u along major circle, v around tube cross-section)
      const uAngles = new Float32Array(vertexCount);
      const vAngles = new Float32Array(vertexCount);
      const colors = new Float32Array(vertexCount * 3);

      const cBlue = new THREE.Color('#93c5fd');
      const cLavender = new THREE.Color('#c4b5fd');
      const cMint = new THREE.Color('#6ee7b7');
      const cIndigo = new THREE.Color('#a5b4fc');
      const tmpColor = new THREE.Color();

      for (let i = 0; i < vertexCount; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const z = posAttr.getZ(i);

        const u = Math.atan2(y, x);
        const radialDist = Math.sqrt(x * x + y * y) - majorRadius;
        const v = Math.atan2(z, radialDist);

        uAngles[i] = u;
        vAngles[i] = v;

        // Smooth, cohesive color blend around the ring: blue -> lavender -> mint -> indigo
        const phase = ((u + Math.PI) / (2 * Math.PI)) * 4;
        const seg = Math.floor(phase) % 4;
        const frac = phase - Math.floor(phase);
        const palette = [cBlue, cLavender, cMint, cIndigo];
        tmpColor.copy(palette[seg]).lerp(palette[(seg + 1) % 4], frac);

        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const sculptTwistedTorus = (time) => {
        const arr = posAttr.array;
        const breathe = 1 + Math.sin(time * 0.75) * 0.025;

        for (let i = 0; i < vertexCount; i++) {
          const u = uAngles[i];
          const v = vAngles[i];

          // Gentle organic wave along the ring path
          const ringR = majorRadius + Math.cos(2 * u + time * 0.35) * 0.055;
          const waveZ = Math.sin(3 * u - time * 0.4) * 0.085;

          // Smooth elliptical cross-section twisted 1.5x around the ring
          const twist = u * 1.5 + time * 0.22;
          const tubeMod =
            tubeRadius *
            breathe *
            (0.86 + 0.24 * Math.cos(2 * (v + twist)) + 0.05 * Math.sin(u * 2 + time * 0.5));

          const localR = tubeMod * Math.cos(v);
          const localZ = tubeMod * Math.sin(v);

          const totalR = ringR + localR;
          const ix = i * 3;
          arr[ix] = totalR * Math.cos(u);
          arr[ix + 1] = totalR * Math.sin(u);
          arr[ix + 2] = localZ + waveZ;
        }
        posAttr.needsUpdate = true;
        geometry.computeVertexNormals();
      };

      material = new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        color: new THREE.Color('#ffffff'),
        roughness: 0.12,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 0.92,
        iridescenceIOR: 1.33,
        iridescenceThicknessRange: [200, 520],
        sheen: 0.85,
        sheenRoughness: 0.25,
        sheenColor: new THREE.Color('#a78bfa'),
        envMapIntensity: 1.35,
        transparent: true,
        opacity: 0.9,
      });

      ringMesh = new THREE.Mesh(geometry, material);
      ringMesh.rotation.set(0.42, -0.35, 0.18);
      scene.add(ringMesh);

      // Cohesive lighting: pearl white, icy blue, soft lavender, emerald-mint, faint navy
      const ambient = new THREE.AmbientLight('#f8fafc', 0.65);
      scene.add(ambient);

      const hemi = new THREE.HemisphereLight('#bae6fd', '#ddd6fe', 0.85);
      scene.add(hemi);

      const icyKey = new THREE.DirectionalLight('#60a5fa', 1.65);
      icyKey.position.set(4, 4, 4);
      scene.add(icyKey);

      const lavenderFill = new THREE.PointLight('#a78bfa', 2.8, 14);
      lavenderFill.position.set(-3.5, 2.2, 3.5);
      scene.add(lavenderFill);

      const mintAccent = new THREE.PointLight('#34d399', 2.4, 14);
      mintAccent.position.set(2.8, -3.2, 3.2);
      scene.add(mintAccent);

      const navyDepth = new THREE.DirectionalLight('#1e3a8a', 0.55);
      navyDepth.position.set(-2, -4, -3);
      scene.add(navyDepth);

      // Subtle cursor-responsive movement
      const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
      const handlePointerMove = (e) => {
        if (prefersReducedMotion) return;
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        pointer.targetX = nx * 0.24;
        pointer.targetY = -ny * 0.18;
      };
      window.addEventListener('pointermove', handlePointerMove, { passive: true });

      const clock = new THREE.Clock();

      const renderFrame = () => {
        const t = clock.getElapsedTime();

        if (!prefersReducedMotion) {
          sculptTwistedTorus(t);

          pointer.x += (pointer.targetX - pointer.x) * 0.04;
          pointer.y += (pointer.targetY - pointer.y) * 0.04;

          ringMesh.rotation.y = -0.35 + t * 0.14 + pointer.x * 0.55;
          ringMesh.rotation.x = 0.42 + Math.sin(t * 0.35) * 0.12 + pointer.y * 0.45;
          ringMesh.rotation.z = 0.18 + Math.cos(t * 0.28) * 0.08;
          ringMesh.position.y = Math.sin(t * 0.85) * 0.065 + pointer.y * 0.08;
          ringMesh.position.x = pointer.x * 0.1;
        }

        renderer.render(scene, camera);

        if (!prefersReducedMotion) {
          rafId = requestAnimationFrame(renderFrame);
        }
      };

      // Sculpt initial static frame
      sculptTwistedTorus(0.8);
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
      {!webglSupported && <StaticRingFallback />}
    </div>
  );
};
