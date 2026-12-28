"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { getPlyColor, getPlyTexture } from "./plyTexture";
import { useTheme } from "@/components/ThemeProvider";
import { FINAL_LOCK_SHEEN_SEC, getFabricationDurationSec } from "@/lib/fabrication";

const FINAL_SHEEN_SEC = FINAL_LOCK_SHEEN_SEC;
const PLY_WIDTH = 2.8;
const PLY_DEPTH = 1.9;
const BEAM_COUNT = 4;
const UP_VEC = new THREE.Vector3(0, 1, 0);

const LASER_BEAM_VERTEX = `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const LASER_BEAM_FRAGMENT = `
  uniform float uAlpha;
  uniform vec3 uPlyColor;
  uniform float uIsLight;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    float centerCore = pow(abs(dot(N, V)), 1.5);

    // Brighter near focal contact end (vUv.y = 0) tapering subtly up to emitter (vUv.y = 1)
    float axialProfile = mix(1.0, 0.52, smoothstep(0.0, 1.0, vUv.y));
    float endSoft = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.92, vUv.y);

    vec3 amber = vec3(0.976, 0.451, 0.086);
    vec3 cyan = vec3(0.133, 0.827, 0.933);
    vec3 whiteHot = vec3(1.0, 0.93, 0.84);

    vec3 haloColor = mix(amber, mix(cyan, uPlyColor, 0.5), 0.35);
    vec3 darkCol = mix(haloColor, whiteHot, centerCore * 0.85);
    vec3 lightCol = mix(vec3(0.82, 0.32, 0.04), mix(vec3(0.02, 0.56, 0.72), amber, 0.5), centerCore);

    vec3 col = mix(darkCol, lightCol, uIsLight);
    float alpha = (0.35 + 0.65 * centerCore) * axialProfile * endSoft * uAlpha;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
  }
`;

const FOCAL_DOT_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FOCAL_DOT_FRAGMENT = `
  uniform float uAlpha;
  uniform vec3 uPlyColor;
  uniform float uIsLight;
  varying vec2 vUv;

  void main() {
    float dist = length(vUv - vec2(0.5)) * 2.0;
    if (dist > 1.0) discard;

    float core = exp(-dist * dist * 16.0);
    float halo = exp(-dist * dist * 4.5);

    vec3 amber = vec3(0.976, 0.451, 0.086);
    vec3 hotCore = mix(vec3(1.0, 0.95, 0.86), amber, uIsLight * 0.35);
    vec3 haloCol = mix(amber, uPlyColor, 0.35);

    vec3 col = mix(haloCol, hotCore, core);
    float alpha = (core * 0.95 + halo * 0.45) * uAlpha;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

export interface Studio3DViewportProps {
  angles: number[];
  explodeVal: number;
  warpedView: boolean;
  selectedPlyIdx: number;
  hoveredPlyIdx?: number | null;
  onSelectPly?: (idx: number) => void;
  onHoverPly?: (idx: number | null) => void;
  fabricationRunId?: number;
  isFabricating?: boolean;
  onFabricationProgress?: (plyIdx: number, elapsedSec: number, totalSec: number) => void;
  onFabricationComplete?: () => void;
}

function LaminateStackMesh({
  angles,
  explodeVal,
  warpedView,
  selectedPlyIdx,
  hoveredPlyIdx,
  onSelectPly,
  onHoverPly,
  fabricationRunId = 0,
  isFabricating = false,
  onFabricationProgress,
  onFabricationComplete,
  isLight,
  userInteractingRef,
}: Studio3DViewportProps & {
  isLight: boolean;
  userInteractingRef: React.MutableRefObject<boolean>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);

  // Overhead multi-beam laser assembly refs
  const emitterGroupRef = useRef<THREE.Group>(null);
  const emitterMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const beamMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const focalDotRefs = useRef<(THREE.Mesh | null)[]>([]);
  const sinterLineRef = useRef<THREE.Mesh>(null);
  const sinterMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const finishSheenRef = useRef<THREE.LineSegments>(null);
  const finishSheenMatRef = useRef<THREE.LineBasicMaterial>(null);

  // Scratch vectors to avoid per-frame GC allocations
  const startVec = useMemo(() => new THREE.Vector3(), []);
  const endVec = useMemo(() => new THREE.Vector3(), []);
  const dirVec = useMemo(() => new THREE.Vector3(), []);
  const midVec = useMemo(() => new THREE.Vector3(), []);
  const quatScratch = useMemo(() => new THREE.Quaternion(), []);

  const fabElapsedRef = useRef(0);
  const fabCompletedRef = useRef(false);
  const lastReportedPlyRef = useRef(-1);
  const lastReportedTenthRef = useRef(-1);

  const n = angles.length;
  const plyThick = n > 16 ? 0.042 : 0.078;
  const totalDurationSec = useMemo(() => getFabricationDurationSec(n), [n]);
  const plyBuildTotalSec = Math.max(8.0, totalDurationSec - FINAL_SHEEN_SEC);
  const perPlySec = plyBuildTotalSec / Math.max(1, n);

  const baseGap = n > 16 ? 0.05 : 0.095;
  const maxExtra = n > 16 ? 0.1 : 0.28;
  const spacing = baseGap + (explodeVal / 100) * maxExtra;

  // Reset fabrication timeline cleanly whenever a new build starts
  useEffect(() => {
    fabElapsedRef.current = 0;
    fabCompletedRef.current = false;
    lastReportedPlyRef.current = -1;
    lastReportedTenthRef.current = -1;
  }, [fabricationRunId, angles]);

  const geometries = useMemo(() => {
    return angles.map(() => {
      const geo = new THREE.BoxGeometry(PLY_WIDTH, plyThick, PLY_DEPTH, 14, 1, 14);
      if (warpedView) {
        const pos = geo.attributes.position;
        for (let v = 0; v < pos.count; v++) {
          const x = pos.getX(v);
          const z = pos.getZ(v);
          const y = pos.getY(v);
          pos.setY(v, y + 0.14 * (x * x - z * z));
        }
        geo.computeVertexNormals();
      }
      return geo;
    });
  }, [angles, plyThick, warpedView]);

  const activeHighlight =
    hoveredPlyIdx !== null && hoveredPlyIdx !== undefined ? hoveredPlyIdx : selectedPlyIdx;

  const materials = useMemo(() => {
    return angles.map(
      (ang) =>
        new THREE.MeshStandardMaterial({
          map: getPlyTexture(ang),
          roughness: 0.28,
          metalness: 0.35,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 1,
        })
    );
  }, [angles]);

  const midPlaneEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.PlaneGeometry(3.25, 2.25)),
    []
  );

  const midCenterLineGeo = useMemo(() => {
    const pts = [new THREE.Vector3(-1.75, 0, 0), new THREE.Vector3(1.75, 0, 0)];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  const buildPlateEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(2.96, 0.03, 2.06)),
    []
  );

  const finishSheenGeo = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(2.96, 0.06, 2.06)),
    []
  );

  // Sleek overhead optical emitter gantry + tapered unit cylinder beam
  const emitterBarGeo = useMemo(() => new THREE.BoxGeometry(2.55, 0.042, 0.085), []);
  const emitterNozzleGeo = useMemo(() => new THREE.CylinderGeometry(0.018, 0.024, 0.045, 10), []);
  const beamGeo = useMemo(() => new THREE.CylinderGeometry(0.0045, 0.0095, 1.0, 10, 1, true), []);
  const focalDotGeo = useMemo(() => new THREE.PlaneGeometry(0.11, 0.11), []);
  const sinterLineGeo = useMemo(() => new THREE.BoxGeometry(1.0, 0.012, 0.016), []);

  const beamMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: LASER_BEAM_VERTEX,
        fragmentShader: LASER_BEAM_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uAlpha: { value: 0 },
          uPlyColor: { value: new THREE.Color("#f97316") },
          uIsLight: { value: 0 },
        },
      }),
    []
  );

  const focalDotMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: FOCAL_DOT_VERTEX,
        fragmentShader: FOCAL_DOT_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uAlpha: { value: 0 },
          uPlyColor: { value: new THREE.Color("#f97316") },
          uIsLight: { value: 0 },
        },
      }),
    []
  );

  // Keep blending and contrast crisp across Dark & Light modes
  useEffect(() => {
    const mode = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    beamMat.blending = mode;
    beamMat.uniforms.uIsLight.value = isLight ? 1 : 0;
    beamMat.needsUpdate = true;

    focalDotMat.blending = mode;
    focalDotMat.uniforms.uIsLight.value = isLight ? 1 : 0;
    focalDotMat.needsUpdate = true;
  }, [isLight, beamMat, focalDotMat]);

  useEffect(() => {
    return () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      midPlaneEdges.dispose();
      midCenterLineGeo.dispose();
      buildPlateEdges.dispose();
      finishSheenGeo.dispose();
      emitterBarGeo.dispose();
      emitterNozzleGeo.dispose();
      beamGeo.dispose();
      focalDotGeo.dispose();
      sinterLineGeo.dispose();
      beamMat.dispose();
      focalDotMat.dispose();
      document.body.style.cursor = "auto";
    };
  }, [
    geometries,
    materials,
    midPlaneEdges,
    midCenterLineGeo,
    buildPlateEdges,
    finishSheenGeo,
    emitterBarGeo,
    emitterNozzleGeo,
    beamGeo,
    focalDotGeo,
    sinterLineGeo,
    beamMat,
    focalDotMat,
  ]);

  const stackTopY = ((n - 1) / 2) * spacing + plyThick * 0.5;
  const emitterY = stackTopY + 1.8;
  const nozzleOffsetsX = useMemo(
    () => [-0.38 * PLY_WIDTH, -0.13 * PLY_WIDTH, 0.13 * PLY_WIDTH, 0.38 * PLY_WIDTH],
    []
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    if (groupRef.current && !userInteractingRef.current) {
      const rotSpeed = isFabricating ? 0.16 : 0.1;
      groupRef.current.rotation.y += dt * rotSpeed;
    }

    if (!isFabricating) {
      // Settled inspection mode: full scale & resting positions
      for (let i = 0; i < n; i++) {
        const mesh = meshRefs.current[i];
        const mat = materials[i];
        if (!mesh || !mat) continue;
        mesh.visible = true;
        mesh.position.set(0, (i - (n - 1) / 2) * spacing, 0);
        const isSel = i === activeHighlight;
        mesh.scale.set(isSel ? 1.03 : 1, isSel ? 1.08 : 1, isSel ? 1.03 : 1);
        mat.emissive.setHex(isSel ? 0x3b3b42 : 0x000000);
        mat.emissiveIntensity = 1;
      }
      if (emitterGroupRef.current) emitterGroupRef.current.visible = false;
      for (let b = 0; b < BEAM_COUNT; b++) {
        const beam = beamMeshRefs.current[b];
        const dot = focalDotRefs.current[b];
        if (beam) beam.visible = false;
        if (dot) dot.visible = false;
      }
      if (sinterLineRef.current) sinterLineRef.current.visible = false;
      if (finishSheenRef.current) finishSheenRef.current.visible = false;
      return;
    }

    // Active Multi-Beam SLS / Laser Consolidation Fabrication Timeline
    fabElapsedRef.current = Math.min(totalDurationSec, fabElapsedRef.current + dt);
    const t = fabElapsedRef.current;

    const currentPlyIdx = Math.min(n - 1, Math.floor(t / perPlySec));
    const currentTenth = Math.floor(t * 10);

    if (
      currentPlyIdx !== lastReportedPlyRef.current ||
      currentTenth !== lastReportedTenthRef.current
    ) {
      lastReportedPlyRef.current = currentPlyIdx;
      lastReportedTenthRef.current = currentTenth;
      onFabricationProgress?.(currentPlyIdx, t, totalDurationSec);
    }

    // Update every ply's in-place X -> Y -> Z progression
    let activePhase: "A" | "B" | "C" = "A";
    let activePosX = 0;
    let activePosY = 0;
    let activePosZ = 0;
    let activeSx = 1;
    let activeSy = 1;
    let activeSz = 1;
    let activePhaseProgress = 0;
    let hasActivePly = false;

    for (let i = 0; i < n; i++) {
      const mesh = meshRefs.current[i];
      const mat = materials[i];
      if (!mesh || !mat) continue;

      const restY = (i - (n - 1) / 2) * spacing;
      const plyStart = i * perPlySec;
      const plyEnd = (i + 1) * perPlySec;

      if (t < plyStart) {
        mesh.visible = false;
      } else if (t <= plyEnd) {
        mesh.visible = true;
        const u = Math.max(0, Math.min(1, (t - plyStart) / perPlySec));

        let sx = 1;
        let sy = 1;
        let sz = 1;
        let phase: "A" | "B" | "C" = "A";
        let phaseP = 0;
        let cureGlow = 0;

        if (u < 0.4) {
          // Phase A: X-axis extension from (-W/2, -D/2) anchor
          phase = "A";
          const rawA = u / 0.4;
          phaseP = 1 - Math.pow(1 - rawA, 2.2);
          sx = 0.02 + 0.98 * phaseP;
          sy = 0.12;
          sz = 0.35;
          cureGlow = 0.48;
        } else if (u < 0.85) {
          // Phase B: Y-axis (local Z) sweeping fill across full width
          phase = "B";
          const rawB = (u - 0.4) / 0.45;
          phaseP = rawB < 0.5 ? 2 * rawB * rawB : 1 - Math.pow(-2 * rawB + 2, 2) / 2;
          sx = 1.0;
          sy = 0.12 + 0.88 * phaseP;
          sz = 0.35;
          cureGlow = 0.44;
        } else {
          // Phase C: Z-axis (local Y) thermal consolidation & layer lock
          phase = "C";
          const rawC = (u - 0.85) / 0.15;
          phaseP = 1 - Math.pow(1 - rawC, 2.5);
          sx = 1.0;
          sy = 1.0;
          sz = 0.35 + 0.65 * phaseP;
          cureGlow = 0.42 * (1 - phaseP);
        }

        // Dynamic edge-anchored positioning so ply grows outward cleanly in one direction
        const px = (-PLY_WIDTH * 0.5) * (1 - sx);
        const pz = (-PLY_DEPTH * 0.5) * (1 - sy);
        const py = restY - (plyThick * 0.5) * (1 - sz);

        mesh.scale.set(sx, sz, sy);
        mesh.position.set(px, py, pz);

        mat.emissive.set(getPlyColor(angles[i]));
        mat.emissiveIntensity = cureGlow;

        activePhase = phase;
        activePosX = px;
        activePosY = py;
        activePosZ = pz;
        activeSx = sx;
        activeSy = sy;
        activeSz = sz;
        activePhaseProgress = phaseP;
        hasActivePly = true;
      } else {
        mesh.visible = true;
        mesh.scale.set(1, 1, 1);
        mesh.position.set(0, restY, 0);

        const age = t - plyEnd;
        if (age < 0.3) {
          const decay = 1 - age / 0.3;
          mat.emissive.set(getPlyColor(angles[i]));
          mat.emissiveIntensity = 0.22 * decay * decay;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 1;
        }
      }
    }

    // Smooth startup fade-in (0 -> 0.25s) and final shutdown fade-out (0.35s)
    const fadeIn = Math.min(1, t / 0.25);
    const fadeOut = 1 - Math.max(0, Math.min(1, (t - (plyBuildTotalSec - 0.15)) / 0.35));
    let masterAlpha = fadeIn * fadeOut;

    if (hasActivePly && t <= plyBuildTotalSec && masterAlpha > 0.01) {
      const plyAccent = getPlyColor(angles[currentPlyIdx]);
      const contactY = activePosY + (plyThick * activeSz) * 0.5;
      const phaseBeamMod = activePhase === "C" ? 1 - activePhaseProgress * 0.85 : 1.0;
      const beamAlpha = masterAlpha * phaseBeamMod;

      beamMat.uniforms.uAlpha.value = beamAlpha;
      beamMat.uniforms.uPlyColor.value.set(plyAccent);
      focalDotMat.uniforms.uAlpha.value = beamAlpha;
      focalDotMat.uniforms.uPlyColor.value.set(plyAccent);

      // Compute active front geometry in lamina XZ plane
      const frontX = -PLY_WIDTH * 0.5 + PLY_WIDTH * activeSx;
      const frontZ = -PLY_DEPTH * 0.5 + PLY_DEPTH * activeSy;
      const ribbonSpanZ = PLY_DEPTH * activeSy;
      const ribbonMinZ = -PLY_DEPTH * 0.5;

      // Position sleek overhead optical emitter bar smoothly above active Z front
      if (emitterGroupRef.current) {
        emitterGroupRef.current.visible = true;
        const targetEmitterZ = activePhase === "A" ? activePosZ : frontZ;
        emitterGroupRef.current.position.y = emitterY;
        emitterGroupRef.current.position.z = THREE.MathUtils.lerp(
          emitterGroupRef.current.position.z,
          targetEmitterZ,
          0.18
        );
        if (emitterMatRef.current) {
          emitterMatRef.current.opacity = Math.min(0.92, fadeIn);
        }
      }

      const emitterZCurrent = emitterGroupRef.current ? emitterGroupRef.current.position.z : frontZ;

      // Aim 4 razor-thin volumetric laser beams from overhead apertures to active edge contact points
      for (let b = 0; b < BEAM_COUNT; b++) {
        const beam = beamMeshRefs.current[b];
        const dot = focalDotRefs.current[b];
        if (!beam || !dot) continue;

        let cx = nozzleOffsetsX[b];
        let cz = frontZ;

        if (activePhase === "A") {
          // Phase A: all 4 rays converge tightly along the advancing +X leading edge
          cx = frontX;
          const frac = (b + 0.5) / BEAM_COUNT;
          cz = ribbonMinZ + ribbonSpanZ * frac;
        } else {
          // Phase B & C: 4 rays spread evenly across full X-width tracking the +Y (local Z) melt front
          cx = nozzleOffsetsX[b];
          cz = frontZ;
        }

        startVec.set(nozzleOffsetsX[b], emitterY - 0.03, emitterZCurrent);
        endVec.set(cx, contactY + 0.004, cz);

        dirVec.subVectors(endVec, startVec);
        const len = Math.max(0.05, dirVec.length());
        dirVec.normalize();

        midVec.addVectors(startVec, endVec).multiplyScalar(0.5);
        quatScratch.setFromUnitVectors(UP_VEC, dirVec);

        beam.visible = beamAlpha > 0.02;
        beam.position.copy(midVec);
        beam.quaternion.copy(quatScratch);
        beam.scale.set(1, len, 1);

        dot.visible = beamAlpha > 0.02;
        dot.position.set(cx, contactY + 0.007, cz);
      }

      // Razor-thin glowing sinter line along the advancing melt front
      if (sinterLineRef.current && sinterMatRef.current) {
        if (activePhase === "A") {
          sinterLineRef.current.visible = true;
          sinterLineRef.current.position.set(frontX, contactY + 0.004, activePosZ);
          sinterLineRef.current.rotation.set(0, Math.PI * 0.5, 0);
          sinterLineRef.current.scale.set(Math.max(0.05, ribbonSpanZ), 1, 1);
          sinterMatRef.current.color.set(plyAccent);
          sinterMatRef.current.opacity = beamAlpha * 0.9;
        } else if (activePhase === "B") {
          sinterLineRef.current.visible = true;
          sinterLineRef.current.position.set(0, contactY + 0.004, frontZ);
          sinterLineRef.current.rotation.set(0, 0, 0);
          sinterLineRef.current.scale.set(PLY_WIDTH, 1, 1);
          sinterMatRef.current.color.set(plyAccent);
          sinterMatRef.current.opacity = beamAlpha * 0.9;
        } else {
          sinterLineRef.current.visible = false;
        }
      }
    } else {
      if (emitterGroupRef.current) emitterGroupRef.current.visible = false;
      for (let b = 0; b < BEAM_COUNT; b++) {
        const beam = beamMeshRefs.current[b];
        const dot = focalDotRefs.current[b];
        if (beam) beam.visible = false;
        if (dot) dot.visible = false;
      }
      if (sinterLineRef.current) sinterLineRef.current.visible = false;
    }

    // Final lock-in vertical sheen sweep after Ply N completes consolidation
    if (t > plyBuildTotalSec && t < totalDurationSec) {
      const sheenU = (t - plyBuildTotalSec) / FINAL_SHEEN_SEC;
      const yMin = (0 - (n - 1) / 2) * spacing - plyThick * 0.5;
      const yMax = (n - 1 - (n - 1) / 2) * spacing + plyThick * 0.5;
      if (finishSheenRef.current && finishSheenMatRef.current) {
        finishSheenRef.current.visible = true;
        finishSheenRef.current.position.y = THREE.MathUtils.lerp(yMin, yMax, sheenU);
        finishSheenMatRef.current.opacity = Math.sin(sheenU * Math.PI) * 0.9;
      }
    } else if (finishSheenRef.current) {
      finishSheenRef.current.visible = false;
    }

    if (t >= totalDurationSec && !fabCompletedRef.current) {
      fabCompletedRef.current = true;
      onFabricationComplete?.();
    }
  });

  const basePlateY = -(n - 1) * 0.5 * spacing - plyThick * 0.85;

  return (
    <>
      <group ref={groupRef} rotation={[0.42, -0.55, 0]}>
        {angles.map((ang, i) => (
          <mesh
            key={`${i}-${ang}`}
            ref={(el) => {
              meshRefs.current[i] = el;
            }}
            geometry={geometries[i]}
            material={materials[i]}
            position={[0, (i - (n - 1) / 2) * spacing, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPly?.(i);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = "pointer";
              onHoverPly?.(i);
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              document.body.style.cursor = "auto";
              onHoverPly?.(null);
            }}
          />
        ))}

        {/* Sleek Minimalist Overhead Multi-Beam Optical Emitter Bar */}
        <group ref={emitterGroupRef} position={[0, emitterY, 0]} visible={false}>
          <mesh geometry={emitterBarGeo}>
            <meshStandardMaterial
              ref={emitterMatRef}
              color={isLight ? "#334155" : "#18181b"}
              metalness={0.8}
              roughness={0.28}
              transparent
              opacity={0.92}
            />
          </mesh>
          {nozzleOffsetsX.map((nxOffset, idx) => (
            <mesh key={idx} geometry={emitterNozzleGeo} position={[nxOffset, -0.025, 0]}>
              <meshStandardMaterial color="#f59e0b" metalness={0.6} roughness={0.3} />
            </mesh>
          ))}
        </group>

        {/* 4 Volumetric Laser Beams */}
        {[0, 1, 2, 3].map((b) => (
          <mesh
            key={`beam-${b}`}
            ref={(el) => {
              beamMeshRefs.current[b] = el;
            }}
            geometry={beamGeo}
            material={beamMat}
            visible={false}
          />
        ))}

        {/* 4 Incandescent Focal Contact Glow Dots */}
        {[0, 1, 2, 3].map((b) => (
          <mesh
            key={`dot-${b}`}
            ref={(el) => {
              focalDotRefs.current[b] = el;
            }}
            geometry={focalDotGeo}
            material={focalDotMat}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          />
        ))}

        {/* Razor-Thin Advancing Sinter Line */}
        <mesh ref={sinterLineRef} geometry={sinterLineGeo} visible={false}>
          <meshBasicMaterial ref={sinterMatRef} color="#f97316" transparent opacity={0.9} />
        </mesh>

        {/* Final Emerald/Amber Lock-In Rim Sheen */}
        <lineSegments ref={finishSheenRef} geometry={finishSheenGeo} visible={false}>
          <lineBasicMaterial ref={finishSheenMatRef} color="#10b981" transparent opacity={0} />
        </lineSegments>

        {/* Empty Build Plate Base Outline */}
        <lineSegments geometry={buildPlateEdges} position={[0, basePlateY, 0]}>
          <lineBasicMaterial
            color={isLight ? "#64748b" : "#52525b"}
            transparent
            opacity={0.42}
          />
        </lineSegments>

        {/* Mid-Plane Symmetry Marker */}
        <lineSegments geometry={midPlaneEdges} rotation={[Math.PI / 2, 0, 0]}>
          <lineBasicMaterial
            color={isLight ? "#27272a" : "#f4f4f5"}
            transparent
            opacity={isLight ? 0.36 : 0.38}
          />
        </lineSegments>
        <lineSegments geometry={midCenterLineGeo}>
          <lineBasicMaterial color={isLight ? "#d97706" : "#f97316"} transparent opacity={0.68} />
        </lineSegments>
      </group>

      {/* Calibrated Engineering Reference Grid beneath Stack */}
      <gridHelper
        key={isLight ? "light-grid" : "dark-grid"}
        args={[8, 16, isLight ? "#a1a1aa" : "#27272a", isLight ? "#e4e4e7" : "#141418"]}
        position={[0, -1.7, 0]}
      />
    </>
  );
}

export function Studio3DViewport(props: Studio3DViewportProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const userInteractingRef = useRef(false);
  const [isVisible, setIsVisible] = useState(true);
  const { theme } = useTheme();
  const isLight = theme === "light";

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.02 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={wrapperRef} className="relative w-full h-full">
      {/* Subtle Studio Rim-Light Halo */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background: isLight
            ? "radial-gradient(ellipse 64% 54% at 50% 44%, rgba(217, 119, 6, 0.09) 0%, rgba(161, 161, 170, 0.08) 44%, rgba(246, 245, 241, 0) 78%)"
            : "radial-gradient(ellipse 64% 54% at 50% 44%, rgba(34, 211, 238, 0.1) 0%, rgba(249, 115, 22, 0.08) 40%, rgba(6, 6, 9, 0) 78%)",
        }}
      />
      <Canvas
        dpr={[1, 1.5]}
        frameloop={isVisible ? "always" : "demand"}
        camera={{ position: [0, 0.8, 6.2], fov: 42, near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        className="relative z-[1] w-full h-full cursor-grab active:cursor-grabbing"
      >
        <ambientLight intensity={isLight ? 1.1 : 0.85} />
        <directionalLight color="#ffffff" intensity={isLight ? 1.2 : 1.05} position={[5, 8, 5]} />
        <directionalLight color="#22d3ee" intensity={isLight ? 0.35 : 0.65} position={[-5, -4, 3]} />
        <directionalLight color="#f97316" intensity={0.45} position={[3, -3, -4]} />
        <LaminateStackMesh
          {...props}
          isLight={isLight}
          userInteractingRef={userInteractingRef}
        />
        <OrbitControls
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          minDistance={3.2}
          maxDistance={11}
          onStart={() => {
            userInteractingRef.current = true;
          }}
          onEnd={() => {
            userInteractingRef.current = false;
          }}
        />
      </Canvas>
    </div>
  );
}
