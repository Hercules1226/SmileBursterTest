import { useState, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useSphere } from '@react-three/cannon';
import * as THREE from 'three';
import { motion, AnimatePresence } from 'motion/react';
import { Line } from '@react-three/drei';
import { FreezeFrame2D, VoidSymbols } from './Projectiles';

export const BossDemon = ({ position, onDie, isSpiritBombActive, explosionEvent }: any) => {
  const maxHealth = 5000;
  const [health, setHealth] = useState(maxHealth);
  const [ref, api] = useSphere(() => ({ mass: 1000, position, args: [4] }));
  const pos = useRef([0, 0, 0]);
  const spawnTime = useRef(Date.now());
  const lastSkillTime = useRef(0);
  const isApocalypseMode = useRef(false);

  useEffect(() => api.position.subscribe(p => pos.current = p), [api.position]);

  useEffect(() => {
    // Send health as percentage and raw total
    window.dispatchEvent(new CustomEvent('bossUpdateHp', { detail: { hp: health, maxHp: maxHealth } }));
    if (health <= 0) {
      window.dispatchEvent(new CustomEvent('apocalypseTrigger', { detail: { active: false } }));
      onDie();
    }
  }, [health, onDie]);

  const stunTimer = useRef(0);
  const [isFramed, setIsFramed] = useState(false);
  const voidTimer = useRef(0);
  const [isVoided, setIsVoided] = useState(false);
  useEffect(() => {
    if (explosionEvent) {
      if (explosionEvent.team === 'enemy') return;
      const dx = pos.current[0] - explosionEvent.pos[0];
      const dy = pos.current[1] - explosionEvent.pos[1];
      const dz = pos.current[2] - explosionEvent.pos[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < explosionEvent.radius) {
        if ((explosionEvent as any).isFrameFreeze) {
          setIsFramed(true);
        } else if ((explosionEvent as any).isUnlimitedVoidDamage) {
          const damage = 5 * (Math.random() + 0.5);
          setHealth(prev => Math.max(0, prev - damage));
          voidTimer.current = 15;
          setIsVoided(true);
        } else {
          const damage = (1 - dist / explosionEvent.radius) * 150 * (explosionEvent.damageMultiplier || 1);
          setHealth(prev => Math.max(0, prev - damage));

          if ((explosionEvent as any).launchForce && !isFramed) {
            api.velocity.set(0, (explosionEvent as any).launchForce, 0);
            stunTimer.current = 60;
          }
        }
      }
    }
  }, [explosionEvent, isFramed]);

  const bossVisRef = useRef<THREE.Group>(null);
  const [beams, setBeams] = useState<{ id: number; target: [number, number, number] }[]>([]);
  const [skyEyes, setSkyEyes] = useState<{ id: number; pos: [number, number, number] }[]>([]);

  useFrame((state) => {
    if ((window as any).isTimeStopped || voidTimer.current > 0) {
      if (voidTimer.current > 0) {
        voidTimer.current--;
        if (voidTimer.current <= 0) setIsVoided(false);
      }
      api.velocity.set(0, 0, 0); 
      return; 
    }
    
    const pPos = state.camera.position;
    const distToPlayer = new THREE.Vector3(pPos.x, 0, pPos.z).distanceTo(new THREE.Vector3(pos.current[0], 0, pos.current[2]));

    // Check if dead
    if (health <= 0) {
      if (isFramed) {
        window.dispatchEvent(new CustomEvent('shatterDied', { detail: { pos: pos.current } }));
      }
      return; 
    }

    if (stunTimer.current > 0 || isFramed) {
      if (stunTimer.current > 0) stunTimer.current--;
      
      if (isFramed) {
        api.velocity.set(0, -5, 0);
        if (bossVisRef.current) {
          bossVisRef.current.scale.set(1, 1, 0.02);
          const dir = new THREE.Vector3(pPos.x - pos.current[0], 0, pPos.z - pos.current[2]);
          const angle = Math.atan2(dir.x, dir.z);
          bossVisRef.current.rotation.y = angle;
        }
      }
    } else {
      // Slow follow
      const dir = new THREE.Vector3(pPos.x - pos.current[0], 0, pPos.z - pos.current[2]).normalize();
      if (distToPlayer > 10) {
        api.velocity.set(dir.x * 2.5, -10, dir.z * 2.5);
      } else {
        api.velocity.set(0, -10, 0);
      }
      if (bossVisRef.current) {
        bossVisRef.current.scale.set(1, 1, 1);
        bossVisRef.current.rotation.y = Math.atan2(dir.x, dir.z);
      }
    }

    const now = state.clock.elapsedTime;
    
    // Apocalypse Trigger (after 15 seconds of spawn)
    if (!isApocalypseMode.current && (Date.now() - spawnTime.current) > 15000) {
      isApocalypseMode.current = true;
      window.dispatchEvent(new CustomEvent('apocalypseTrigger', { detail: { active: true } }));
      window.dispatchEvent(new CustomEvent('showSystemMessage', { detail: { text: "진홍빛 묵시록이 시작된다...", color: "#ff0000" } }));
      
      const newEyes = [];
      for (let i = 0; i < 2; i++) {
        const angle = (i / 2) * Math.PI * 2;
        newEyes.push({
          id: i,
          pos: [pos.current[0] + Math.cos(angle) * 15, 30, pos.current[2] + Math.sin(angle) * 15] as [number, number, number]
        });
      }
      setSkyEyes(newEyes);
    }

    // Skill Selection
    if (now - lastSkillTime.current > (isApocalypseMode.current ? 4 : 6) && distToPlayer < 60) {
      const skillIdx = Math.floor(Math.random() * 2);
      if (skillIdx === 0) {
         // Heat Beam
         const beamId = Date.now();
         const targetPos: [number, number, number] = [pPos.x, pPos.y, pPos.z];
         setBeams(prev => [...prev.slice(-2), { id: beamId, target: targetPos }]);
         setTimeout(() => setBeams(prev => prev.filter(b => b.id !== beamId)), 800);
         
         window.dispatchEvent(new CustomEvent('bombExplode', { 
           detail: { pos: targetPos, radius: 5, damageMultiplier: 4, team: 'enemy' } 
         }));
      } else {
         // Hammer Slam
         window.dispatchEvent(new CustomEvent('showSystemMessage', { detail: { text: "대지 강타!!", color: "#ff4400" } }));
         setTimeout(() => {
           window.dispatchEvent(new CustomEvent('bombExplode', { 
             detail: { pos: [pos.current[0], 0, pos.current[2]], radius: 15, damageMultiplier: 8, team: 'enemy' } 
           }));
         }, 800);
      }
      lastSkillTime.current = now;
    }

    // Apocalypse Lasers logic
    if (isApocalypseMode.current && state.clock.elapsedTime % 3.5 < 0.05) {
       const laserPos: [number, number, number] = [pPos.x + (Math.random()-0.5)*10, 0, pPos.z + (Math.random()-0.5)*10];
       window.dispatchEvent(new CustomEvent('bombExplode', { 
         detail: { pos: laserPos, radius: 5, damageMultiplier: 4, team: 'enemy' } 
       }));
    }
  });

  return (
    <group ref={ref as any}>
      {isVoided && (
        <group position={[0, 8, 0]}>
          <VoidSymbols />
        </group>
      )}

      <group ref={bossVisRef}>
        {isFramed && (
          <group position={[0, 2, 0]}>
            <FreezeFrame2D width={6.5} height={10.5} zDepth={1.25} />
          </group>
        )}

        {/* Boss Body */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[3, 6, 2]} />
          <meshStandardMaterial color={isFramed ? "#aaaaaa" : "#220000"} transparent opacity={isFramed ? 0.2 : 1} roughness={isFramed ? 0 : 1} metalness={isFramed ? 0.8 : 0} />
        </mesh>
        {/* Head */}
        <mesh position={[0, 4, 0]}>
          <boxGeometry args={[2, 2, 2]} />
          <meshStandardMaterial color={isFramed ? "#aaaaaa" : "#110000"} transparent opacity={isFramed ? 0.2 : 1} />
        </mesh>
        {/* Horns */}
        <mesh position={[0.75, 5.25, 0]} rotation={[0, 0, 0.5]}>
          <coneGeometry args={[0.25, 1.5, 4]} />
          <meshStandardMaterial color={isFramed ? "#aaaaaa" : "#ff0000"} transparent opacity={isFramed ? 0.2 : 1} />
        </mesh>
        <mesh position={[-0.75, 5.25, 0]} rotation={[0, 0, -0.5]}>
          <coneGeometry args={[0.25, 1.5, 4]} />
          <meshStandardMaterial color={isFramed ? "#aaaaaa" : "#ff0000"} transparent opacity={isFramed ? 0.2 : 1} />
        </mesh>
        {/* Eyes */}
        <mesh position={[0.5, 4.25, 1.05]}>
          <sphereGeometry args={[0.2, 8, 8]} />
          <meshBasicMaterial color="#ff0000" />
        </mesh>
        <mesh position={[-0.5, 4.25, 1.05]}>
          <sphereGeometry args={[0.2, 8, 8]} />
          <meshBasicMaterial color="#ff0000" />
        </mesh>
        <pointLight position={[0, 4.25, 1.5]} intensity={10} color="#ff0000" distance={15} />

        {/* Beam Visuals */}
        {beams.map(b => (
          <BeamVisual key={b.id} from={[0, 6, 2]} to={[b.target[0]-pos.current[0], b.target[1]-pos.current[1], b.target[2]-pos.current[2]]} />
        ))}
      </group>

      {/* Sky Eyes */}
      {skyEyes.map(eye => (
        <SkyEye key={eye.id} position={[eye.pos[0] - pos.current[0], eye.pos[1] - pos.current[1], eye.pos[2] - pos.current[2]]} />
      ))}
    </group>
  );
};

const BeamVisual = ({ from, to }: any) => {
  return (
    <Line
      points={[from, to]}
      color="#ff4400"
      lineWidth={5}
    />
  );
};

const SkyEye = ({ position }: any) => {
  return (
    <group position={position}>
      <mesh>
        <sphereGeometry args={[3, 16, 16]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0, 0, 2.5]}>
        <sphereGeometry args={[1.5, 16, 16]} />
        <meshBasicMaterial color="#ff0000" />
      </mesh>
      <mesh position={[0, 0, 3.8]}>
        <sphereGeometry args={[0.6, 16, 16]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      <pointLight intensity={30} color="#ff0000" distance={100} />
    </group>
  );
};
