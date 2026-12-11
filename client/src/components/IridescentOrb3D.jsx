import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const StaticOrbFallback = () => (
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
        width: '78%',
        height: '78%',
        borderRadius: '50%',
        background:
          'radial-gradient(circle at 30% 28%, rgba(255, 255, 255, 0.95) 0%, rgba(219, 234, 254, 0.85) 28%, rgba(196, 181, 253, 0.72) 58%, rgba(167, 243, 208, 0.6) 82%, rgba(226, 232, 240, 0.45) 100%)',
        boxShadow:
          'inset -18px -20px 40px rgba(147, 197, 253, 0.35), inset 14px 14px 32px rgba(255, 255, 255, 0.85), 0 24px 48px -18px rgba(99, 102, 241, 0.18)',
        border: '1px solid rgba(255, 255, 255, 0.75)',
      }}
    />
  </div>
);

/**
 * Animated 3D pearlescent/iridescent orb rendered on a transparent WebGL canvas.
 * Falls back gracefully to a static CSS orb if WebGL is unavailable, and stops
 * animation when `prefers-reduced-motion: reduce` is active.
 */
export const IridescentOrb3D = () => {
  const containerRef = useRef(null);
  const [webglSupported, setWebglSupported] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect WebGL support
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
    let orb;
    let rafId = null;
    let resizeObserver = null;

    try {
      const width = container.clientWidth || 380;
      const height = container.clientHeight || 380;

      scene = new THREE.Scene();

      camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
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
      renderer.toneMappingExposure = 1.08;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.outline = 'none';
      renderer.domElement.setAttribute('aria-hidden', 'true');

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Uniformly subdivided icosahedron avoids pole pinching during morphing
      geometry = new THREE.IcosahedronGeometry(1.42, 28);
      const posAttr = geometry.attributes.position;
      const basePositions = new Float32Array(posAttr.array);
      const baseNormals = new Float32Array(posAttr.count * 3);

      const v = new THREE.Vector3();
      for (let i = 0; i < posAttr.count; i++) {
        v.fromArray(basePositions, i * 3).normalize();
        baseNormals[i * 3] = v.x;
        baseNormals[i * 3 + 1] = v.y;
        baseNormals[i * 3 + 2] = v.z;
      }

      material = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#eef2ff'),
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        iridescence: 1.0,
        iridescenceIOR: 1.38,
        iridescenceThicknessRange: [180, 620],
        sheen: 0.9,
        sheenRoughness: 0.25,
        sheenColor: new THREE.Color('#c4b5fd'),
        transparent: true,
        opacity: 0.9,
      });

      orb = new THREE.Mesh(geometry, material);
      scene.add(orb);

      // Pastel blue, lavender, mint & silver lighting rig
      const ambient = new THREE.AmbientLight('#ffffff', 1.15);
      scene.add(ambient);

      const hemi = new THREE.HemisphereLight('#e0f2fe', '#ede9fe', 1.25);
      scene.add(hemi);

      const blueKey = new THREE.DirectionalLight('#93c5fd', 2.2);
      blueKey.position.set(4, 3.5, 4);
      scene.add(blueKey);

      const silverRim = new THREE.DirectionalLight('#f8fafc', 1.7);
      silverRim.position.set(-2, 5, -3);
      scene.add(silverRim);

      const lavenderFill = new THREE.PointLight('#c4b5fd', 3.4, 14);
      lavenderFill.position.set(-3.5, 2.2, 3.2);
      scene.add(lavenderFill);

      const mintBounce = new THREE.PointLight('#a7f3d0', 2.8, 14);
      mintBounce.position.set(2.8, -3.2, 3.4);
      scene.add(mintBounce);

      // Cursor-responsive tilt state
      const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
      const handlePointerMove = (e) => {
        if (prefersReducedMotion) return;
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        pointer.targetX = nx * 0.28;
        pointer.targetY = -ny * 0.22;
      };
      window.addEventListener('pointermove', handlePointerMove, { passive: true });

      const morphSurface = (time) => {
        const arr = posAttr.array;
        for (let i = 0; i < posAttr.count; i++) {
          const ix = i * 3;
          const bx = basePositions[ix];
          const by = basePositions[ix + 1];
          const bz = basePositions[ix + 2];

          const wave1 = Math.sin(bx * 1.9 + time * 0.65) * Math.cos(by * 1.7 - time * 0.5);
          const wave2 = Math.sin(bz * 2.3 + time * 0.55) * Math.cos(bx * 1.4 + by * 1.4);
          const disp = (wave1 * 0.048) + (wave2 * 0.032);

          arr[ix] = bx + baseNormals[ix] * disp;
          arr[ix + 1] = by + baseNormals[ix + 1] * disp;
          arr[ix + 2] = bz + baseNormals[ix + 2] * disp;
        }
        posAttr.needsUpdate = true;
        geometry.computeVertexNormals();
      };

      const clock = new THREE.Clock();

      const renderFrame = () => {
        const t = clock.getElapsedTime();

        if (!prefersReducedMotion) {
          morphSurface(t);

          pointer.x += (pointer.targetX - pointer.x) * 0.045;
          pointer.y += (pointer.targetY - pointer.y) * 0.045;

          orb.rotation.y = t * 0.16 + pointer.x * 0.65;
          orb.rotation.x = t * 0.08 + pointer.y * 0.55;
          orb.position.y = Math.sin(t * 0.9) * 0.06 + pointer.y * 0.12;
          orb.position.x = pointer.x * 0.14;
        }

        renderer.render(scene, camera);

        if (!prefersReducedMotion) {
          rafId = requestAnimationFrame(renderFrame);
        }
      };

      // Initial organic shape & render
      morphSurface(1.2);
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
    <div
      ref={containerRef}
      className="ls-hero-orb-wrap"
      aria-hidden="true"
    >
      {!webglSupported && <StaticOrbFallback />}
    </div>
  );
};
