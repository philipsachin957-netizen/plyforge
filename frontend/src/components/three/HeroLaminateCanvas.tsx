"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { getPlyTexture } from "./plyTexture";
import { useTheme } from "@/components/ThemeProvider";

const HERO_ANGLES = [0, 45, -45, 90, 90, -45, 45, 0];

const VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uLight;
  uniform vec2 uMouse;
  varying vec2 vUv;
  void main() {
    vec2 uv = vUv;
    float wave = sin(uv.x * 5.0 + uTime * 0.45) * 0.05 + cos(uv.x * 9.0 - uTime * 0.3) * 0.025;
    float horizon = uv.y + wave + uMouse.y * 0.04;

    // Dark Mode: obsidian + cobalt + thermal horizon
    vec3 deepNight = vec3(0.035, 0.035, 0.055);
    vec3 cobalt = vec3(0.05, 0.14, 0.28);
    vec3 amber = vec3(0.95, 0.42, 0.10);
    vec3 coral = vec3(0.96, 0.36, 0.46);
    vec3 cyan = vec3(0.04, 0.68, 0.82);

    vec3 darkCol = mix(deepNight, cobalt, smoothstep(0.55, 0.95, horizon));
    float band = exp(-pow((horizon - 0.42) * 5.2, 2.0));
    darkCol += mix(amber, coral, smoothstep(0.2, 0.85, uv.x)) * band * 0.95;
    float glow2 = exp(-pow((horizon - 0.56) * 7.5, 2.0));
    darkCol += cyan * glow2 * 0.28;
    darkCol *= smoothstep(0.02, 0.34, uv.y);

    // Light Mode: warm alabaster daylight sky + sandstone thermal horizon ribbon
    vec3 alabaster = vec3(0.965, 0.961, 0.945); // #F6F5F1
    vec3 warmSky = vec3(0.91, 0.915, 0.935);
    vec3 apricot = vec3(0.96, 0.58, 0.22);
    vec3 terracotta = vec3(0.86, 0.36, 0.22);
    vec3 mistSky = vec3(0.45, 0.72, 0.84);

    vec3 lightCol = mix(alabaster, warmSky, smoothstep(0.45, 0.95, horizon));
    lightCol = mix(lightCol, mix(apricot, terracotta, smoothstep(0.2, 0.85, uv.x)), band * 0.34);
    lightCol = mix(lightCol, mistSky, glow2 * 0.12);

    gl_FragColor = vec4(mix(darkCol, lightCol, uLight), 1.0);
  }
`;

function HeroSceneContent({
  mouseRef,
  isLight,
}: {
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  isLight: boolean;
}) {
  const laminateRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const shaderUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uLight: { value: isLight ? 1 : 0 },
      uMouse: { value: new THREE.Vector2(0, 0) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const plyGeometries = useMemo(() => new THREE.BoxGeometry(3.2, 0.09, 2.2), []);
  const plyMaterials = useMemo(
    () =>
      HERO_ANGLES.map(
        (ang) =>
          new THREE.MeshStandardMaterial({
            map: getPlyTexture(ang),
            roughness: 0.32,
            metalness: 0.45,
          })
      ),
    []
  );

  const particleGeo = useMemo(() => {
    const pCount = 110;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 45.164) * 43758.5453;
      pPos[i * 3] = (s1 - Math.floor(s1) - 0.5) * 14;
      pPos[i * 3 + 1] = (s2 - Math.floor(s2) - 0.5) * 8;
      pPos[i * 3 + 2] = (s3 - Math.floor(s3) - 0.5) * 6 - 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      plyGeometries.dispose();
      plyMaterials.forEach((m) => m.dispose());
      particleGeo.dispose();
    };
  }, [plyGeometries, plyMaterials, particleGeo]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    shaderUniforms.uTime.value = t;
    shaderUniforms.uLight.value = THREE.MathUtils.lerp(
      shaderUniforms.uLight.value,
      isLight ? 1 : 0,
      0.08
    );
    shaderUniforms.uMouse.value.set(mouseRef.current.x, mouseRef.current.y);

    if (laminateRef.current) {
      laminateRef.current.position.y = 0.35 + Math.sin(t * 1.1) * 0.14;
      laminateRef.current.rotation.y +=
        (-0.45 + mouseRef.current.x * 0.35 - laminateRef.current.rotation.y) * 0.04;
      laminateRef.current.rotation.x +=
        (0.32 - mouseRef.current.y * 0.2 - laminateRef.current.rotation.x) * 0.04;
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y = t * 0.03;
    }
  });

  return (
    <>
      <mesh position={[0, 0, -9]}>
        <planeGeometry args={[36, 22]} />
        <shaderMaterial
          uniforms={shaderUniforms}
          vertexShader={VERTEX_SHADER}
          fragmentShader={FRAGMENT_SHADER}
          depthWrite={false}
        />
      </mesh>

      <ambientLight intensity={isLight ? 1.1 : 0.7} />
      <directionalLight color="#f97316" intensity={isLight ? 1.45 : 1.3} position={[5, 6, 4]} />
      <directionalLight
        color={isLight ? "#e4e4e7" : "#06b6d4"}
        intensity={isLight ? 1.1 : 1.0}
        position={[-5, -3, 3]}
      />

      <group ref={laminateRef} position={[0.15, 0.35, 0]} rotation={[0.32, -0.45, 0.08]}>
        {HERO_ANGLES.map((ang, i) => (
          <mesh
            key={`${ang}-${i}`}
            geometry={plyGeometries}
            material={plyMaterials[i]}
            position={[0, (i - 3.5) * 0.22, 0]}
          />
        ))}
      </group>

      <points ref={particlesRef} geometry={particleGeo}>
        <pointsMaterial
          color={isLight ? "#3f3f46" : "#f4f4f5"}
          size={0.035}
          transparent
          opacity={isLight ? 0.32 : 0.55}
        />
      </points>
    </>
  );
}

export function HeroLaminateCanvas() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const [isVisible, setIsVisible] = useState(true);
  const { theme } = useTheme();
  const isLight = theme === "light";

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.02 }
    );
    observer.observe(el);

    const onMove = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseRef.current.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="absolute inset-0 w-full h-full">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={isVisible ? "always" : "demand"}
        camera={{ position: [0, 0.6, 7.2], fov: 45, near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      >
        <HeroSceneContent mouseRef={mouseRef} isLight={isLight} />
      </Canvas>
    </div>
  );
}
