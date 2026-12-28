"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { getPlyTexture } from "./plyTexture";

const STORY_ANGLES = [0, 45, -45, 90, 90, -45, 45, 0];

function StorySceneContent({ progressRef }: { progressRef: React.MutableRefObject<number> }) {
  const groupRef = useRef<THREE.Group>(null);
  const plyRefs = useRef<(THREE.Mesh | null)[]>([]);

  const plyGeometry = useMemo(() => new THREE.BoxGeometry(3.0, 0.1, 2.0), []);
  const midPlaneEdges = useMemo(() => new THREE.EdgesGeometry(new THREE.PlaneGeometry(3.35, 2.3)), []);
  const plyMaterials = useMemo(
    () =>
      STORY_ANGLES.map(
        (ang) =>
          new THREE.MeshStandardMaterial({
            map: getPlyTexture(ang),
            roughness: 0.28,
            metalness: 0.35,
          })
      ),
    []
  );

  useEffect(() => {
    return () => {
      plyGeometry.dispose();
      midPlaneEdges.dispose();
      plyMaterials.forEach((m) => m.dispose());
    };
  }, [plyGeometry, midPlaneEdges, plyMaterials]);

  useFrame(() => {
    const p = progressRef.current;
    const explodePhase = p < 0.3 ? p / 0.3 : Math.max(0, 1 - (p - 0.3) / 0.25);
    const spacing = 0.11 + explodePhase * 0.42;

    plyRefs.current.forEach((mesh, idx) => {
      if (mesh) {
        mesh.position.y = (idx - 3.5) * spacing;
      }
    });

    if (groupRef.current) {
      groupRef.current.rotation.y = -0.5 + p * 1.4;
    }
  });

  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight color="#f97316" intensity={0.85} position={[4, 7, 5]} />
      <directionalLight color="#06b6d4" intensity={0.75} position={[-4, -3, 4]} />
      <group ref={groupRef} rotation={[0.38, -0.5, 0.05]}>
        {STORY_ANGLES.map((ang, i) => (
          <mesh
            key={`${ang}-${i}`}
            ref={(el) => {
              plyRefs.current[i] = el;
            }}
            geometry={plyGeometry}
            material={plyMaterials[i]}
            position={[0, (i - 3.5) * 0.11, 0]}
          />
        ))}
        <lineSegments geometry={midPlaneEdges} rotation={[Math.PI / 2, 0, 0]}>
          <lineBasicMaterial color="#f4f4f5" transparent opacity={0.42} />
        </lineSegments>
      </group>
    </>
  );
}

export function StoryExplosionCanvas({
  progressRef,
}: {
  progressRef: React.MutableRefObject<number>;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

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
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={wrapperRef} className="absolute inset-0 w-full h-full">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={isVisible ? "always" : "demand"}
        camera={{ position: [0, 0.5, 7.6], fov: 42, near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <StorySceneContent progressRef={progressRef} />
      </Canvas>
    </div>
  );
}
