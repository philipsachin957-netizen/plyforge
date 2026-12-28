"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useTheme } from "@/components/ThemeProvider";

export interface TensorSphereBgProps {
  isOptimizing?: boolean;
  className?: string;
}

const SPHERE_VERTEX_SHADER = `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SPHERE_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uPulse;
  uniform float uLight;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);

    float fresnel = pow(1.0 - ndotv, 2.3);
    float outerRim = pow(1.0 - ndotv, 4.1);

    vec3 keyDir = normalize(vec3(0.28, 0.72, 0.58));
    float keyLight = pow(max(dot(N, keyDir), 0.0), 3.0);

    // Crisp aerospace latitude/longitude micro-contours
    float latLine = smoothstep(0.968, 1.0, abs(sin(vLocalPos.y * 14.0)));
    float lonLine = smoothstep(0.988, 1.0, abs(sin(atan(vLocalPos.z, vLocalPos.x) * 12.0)));
    float contour = (latLine + lonLine * 0.7) * 0.11 * (0.35 + fresnel);

    float pulseFactor = 1.0 + uPulse * 0.32 * (0.5 + 0.5 * sin(uTime * 3.0));

    // Dark Mode: obsidian core + copper/amber Fresnel rim
    vec3 obsidianCore = vec3(0.022, 0.022, 0.032);
    vec3 copperBand = vec3(0.706, 0.325, 0.035);
    vec3 amberRim = vec3(0.976, 0.451, 0.086);
    vec3 hotSpec = vec3(0.996, 0.78, 0.48);

    vec3 darkColor = obsidianCore;
    darkColor = mix(darkColor, copperBand, fresnel * 0.85 * pulseFactor);
    darkColor += amberRim * outerRim * (1.0 + 0.35 * keyLight) * pulseFactor;
    darkColor += hotSpec * pow(outerRim, 1.55) * keyLight * 0.5;
    darkColor += amberRim * contour;

    // Light Mode: brushed warm pearl/slate sphere + burnt-copper contour & amber rim
    vec3 pearlBase = vec3(0.87, 0.855, 0.825);
    vec3 pearlShade = vec3(0.71, 0.695, 0.665);
    vec3 burntCopper = vec3(0.72, 0.30, 0.04);
    vec3 warmAmber = vec3(0.85, 0.46, 0.03);

    vec3 lightColor = mix(pearlShade, pearlBase, clamp(0.35 + 0.65 * keyLight, 0.0, 1.0));
    lightColor = mix(lightColor, burntCopper, fresnel * 0.5 * pulseFactor);
    lightColor += warmAmber * outerRim * (0.68 + 0.25 * keyLight) * pulseFactor;
    lightColor -= vec3(0.16, 0.13, 0.10) * contour;

    gl_FragColor = vec4(mix(darkColor, lightColor, clamp(uLight, 0.0, 1.0)), 1.0);
  }
`;

const FILAMENT_VERTEX_SHADER = `
  attribute float aSize;
  attribute float aSeed;
  varying float vSeed;
  varying float vRim;

  void main() {
    vSeed = aSeed;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vec3 viewDir = normalize(-mvPos.xyz);
    vec3 worldNorm = normalize(normalMatrix * normalize(position));
    vRim = pow(1.0 - clamp(dot(worldNorm, viewDir), 0.0, 1.0), 1.4);
    gl_PointSize = aSize * (220.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FILAMENT_FRAGMENT_SHADER = `
  uniform float uPulse;
  uniform float uLight;
  varying float vSeed;
  varying float vRim;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float dist = length(centered);
    if (dist > 0.5) discard;
    float alpha = smoothstep(0.5, 0.05, dist);

    vec3 darkAmber = vec3(0.976, 0.451, 0.086);
    vec3 darkIvory = vec3(0.94, 0.94, 0.96);
    vec3 darkCol = mix(darkAmber, darkIvory, step(0.76, vSeed));

    vec3 lightCopper = vec3(0.74, 0.28, 0.04);
    vec3 lightInk = vec3(0.18, 0.20, 0.24);
    vec3 lightCol = mix(lightCopper, lightInk, step(0.72, vSeed));

    vec3 col = mix(darkCol, lightCol, uLight);
    float baseVis = mix(0.2 + 0.58 * vRim, 0.16 + 0.46 * vRim, uLight);
    float visibility = alpha * baseVis * (1.0 + uPulse * 0.25);
    gl_FragColor = vec4(col, visibility);
  }
`;

function CenteredSculpturalSphere({
  isOptimizing = false,
  isLight,
}: {
  isOptimizing?: boolean;
  isLight: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const latticeRef = useRef<THREE.LineSegments>(null);
  const filamentRef = useRef<THREE.Points>(null);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const pointerRef = useRef({ x: 0, y: 0 });
  const { camera } = useThree();

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  const sphereMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SPHERE_VERTEX_SHADER,
        fragmentShader: SPHERE_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uPulse: { value: 0 },
          uLight: { value: isLight ? 1 : 0 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Diameter ~4.10 units at camera z=7.6 (fov 42°) -> ~70% viewport height, perfectly centered
  const coreGeometry = useMemo(() => new THREE.SphereGeometry(2.05, 80, 80), []);

  const latticeGeometry = useMemo(() => {
    const ico = new THREE.IcosahedronGeometry(2.085, 3);
    const edges = new THREE.EdgesGeometry(ico, 1);
    ico.dispose();
    return edges;
  }, []);

  const latticeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: new THREE.Color("#f59e0b"),
        transparent: true,
        opacity: 0.22,
      }),
    []
  );

  const ringData = useMemo(
    () => [
      {
        radius: 2.3,
        tube: 0.0042,
        rot: [Math.PI * 0.44, 0.08, 0] as [number, number, number],
        darkColor: "#f97316",
        lightColor: "#b45309",
        opacity: 0.34,
        speed: 0.04,
      },
      {
        radius: 2.42,
        tube: 0.0036,
        rot: [Math.PI * 0.22, Math.PI * 0.25, 0.2] as [number, number, number],
        darkColor: "#e4e4e7",
        lightColor: "#334155",
        opacity: 0.2,
        speed: -0.032,
      },
      {
        radius: 2.54,
        tube: 0.0036,
        rot: [-Math.PI * 0.26, -Math.PI * 0.24, -0.15] as [number, number, number],
        darkColor: "#f59e0b",
        lightColor: "#c2410c",
        opacity: 0.26,
        speed: 0.028,
      },
      {
        radius: 2.66,
        tube: 0.0032,
        rot: [Math.PI * 0.06, Math.PI * 0.48, 0] as [number, number, number],
        darkColor: "#a1a1aa",
        lightColor: "#475569",
        opacity: 0.16,
        speed: -0.022,
      },
    ],
    []
  );

  const ringGeometries = useMemo(
    () => ringData.map((r) => new THREE.TorusGeometry(r.radius, r.tube, 8, 200)),
    [ringData]
  );

  const ringMaterials = useMemo(
    () =>
      ringData.map(
        (r) =>
          new THREE.MeshBasicMaterial({
            color: r.darkColor,
            transparent: true,
            opacity: r.opacity,
          })
      ),
    [ringData]
  );

  useEffect(() => {
    latticeMaterial.color.set(isLight ? "#b45309" : "#f59e0b");
    latticeMaterial.opacity = isLight ? 0.25 : 0.2;
    ringMaterials.forEach((mat, i) => {
      mat.color.set(isLight ? ringData[i].lightColor : ringData[i].darkColor);
      mat.opacity = isLight ? ringData[i].opacity * 1.15 : ringData[i].opacity;
    });
  }, [isLight, latticeMaterial, ringData, ringMaterials]);

  const { filamentGeometry, filamentMaterial } = useMemo(() => {
    const count = 2000;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const phi = Math.acos(1 - 2 * t);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 2.13 + (i % 7) * 0.01;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      sizes[i] = 0.65 + ((i * 17) % 10) * 0.11;
      seeds[i] = ((i * 31) % 100) / 100;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: FILAMENT_VERTEX_SHADER,
      fragmentShader: FILAMENT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uPulse: { value: 0 },
        uLight: { value: isLight ? 1 : 0 },
      },
    });

    return { filamentGeometry: geo, filamentMaterial: mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      coreGeometry.dispose();
      sphereMaterial.dispose();
      latticeGeometry.dispose();
      latticeMaterial.dispose();
      ringGeometries.forEach((g) => g.dispose());
      ringMaterials.forEach((m) => m.dispose());
      filamentGeometry.dispose();
      filamentMaterial.dispose();
    };
  }, [
    coreGeometry,
    sphereMaterial,
    latticeGeometry,
    latticeMaterial,
    ringGeometries,
    ringMaterials,
    filamentGeometry,
    filamentMaterial,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const targetPulse = isOptimizing ? 1.0 : 0.0;
    const targetLight = isLight ? 1.0 : 0.0;

    sphereMaterial.uniforms.uTime.value = t;
    sphereMaterial.uniforms.uPulse.value = THREE.MathUtils.lerp(
      sphereMaterial.uniforms.uPulse.value,
      targetPulse,
      0.06
    );
    sphereMaterial.uniforms.uLight.value = THREE.MathUtils.lerp(
      sphereMaterial.uniforms.uLight.value,
      targetLight,
      0.08
    );

    filamentMaterial.uniforms.uPulse.value = sphereMaterial.uniforms.uPulse.value;
    filamentMaterial.uniforms.uLight.value = sphereMaterial.uniforms.uLight.value;

    const rateScale = isOptimizing ? 1.45 : 1.0;

    if (rootRef.current) {
      rootRef.current.rotation.y += dt * 0.032 * rateScale;
      const targetRotX = pointerRef.current.y * 0.04;
      const targetRotZ = -pointerRef.current.x * 0.035;
      rootRef.current.rotation.x = THREE.MathUtils.lerp(
        rootRef.current.rotation.x,
        targetRotX,
        0.025
      );
      rootRef.current.rotation.z = THREE.MathUtils.lerp(
        rootRef.current.rotation.z,
        targetRotZ,
        0.025
      );
    }

    if (latticeRef.current) {
      latticeRef.current.rotation.y -= dt * 0.018 * rateScale;
    }
    if (filamentRef.current) {
      filamentRef.current.rotation.y += dt * 0.015 * rateScale;
    }

    ringRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      mesh.rotation.z += dt * ringData[idx].speed * rateScale;
    });

    camera.position.x = THREE.MathUtils.lerp(
      camera.position.x,
      pointerRef.current.x * 0.1,
      0.025
    );
    camera.position.y = THREE.MathUtils.lerp(
      camera.position.y,
      -pointerRef.current.y * 0.08,
      0.025
    );
    camera.lookAt(0, 0, 0);
  });

  return (
    <group ref={rootRef} position={[0, 0, 0]}>
      <mesh geometry={coreGeometry} material={sphereMaterial} />
      <lineSegments ref={latticeRef} geometry={latticeGeometry} material={latticeMaterial} />
      <points ref={filamentRef} geometry={filamentGeometry} material={filamentMaterial} />
      {ringData.map((r, i) => (
        <mesh
          key={i}
          ref={(el) => {
            ringRefs.current[i] = el;
          }}
          geometry={ringGeometries[i]}
          material={ringMaterials[i]}
          rotation={r.rot}
        />
      ))}
    </group>
  );
}

export function TensorSphereBg({
  isOptimizing = false,
  className = "",
}: TensorSphereBgProps) {
  const { theme } = useTheme();
  const isLight = theme === "light";

  return (
    <div
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {/* Crisp Thermal-Horizon Halo Behind Centered Sphere */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: isLight
            ? "radial-gradient(circle 48% at 50% 50%, rgba(217, 119, 6, 0.12) 0%, rgba(180, 83, 9, 0.04) 45%, rgba(246, 245, 241, 0) 76%)"
            : "radial-gradient(circle 48% at 50% 50%, rgba(249, 115, 22, 0.13) 0%, rgba(180, 83, 9, 0.04) 45%, rgba(6, 6, 9, 0) 76%)",
        }}
      />

      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 7.6], fov: 42, near: 0.1, far: 40 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        style={{ width: "100%", height: "100%", background: "transparent" }}
      >
        <CenteredSculpturalSphere isOptimizing={isOptimizing} isLight={isLight} />
      </Canvas>

      {/* Subtle Outer Framing Vignette Keeping Center Sphere Razor Crisp */}
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? "radial-gradient(circle at 50% 50%, rgba(246,245,241,0) 58%, rgba(246,245,241,0.52) 100%)"
            : "radial-gradient(circle at 50% 50%, rgba(9,9,11,0) 58%, rgba(9,9,11,0.58) 100%)",
        }}
      />
    </div>
  );
}
