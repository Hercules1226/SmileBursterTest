import { useState, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Slime } from './Slime';
import { Skeleton } from './Skeleton';
import { BossDemon } from './BossDemon';
import { ItemDrop, ItemType } from './ItemDrop';

export const SlimeSpawner = ({ onKill, isSpiritBombActive, explosionEvent }: { 
  onKill: (xp: number) => void, 
  isSpiritBombActive: boolean,
  explosionEvent: { pos: [number, number, number], radius: number, team?: string } | null
}) => {
  const [enemies, setEnemies] = useState<{ id: number; type: 'slime' | 'skeleton' | 'boss'; position: [number, number, number], isKing: boolean }[]>([]);
  const [allies, setAllies] = useState<{ id: number; type: 'alliedSlime' | 'alliedSkeleton'; position: [number, number, number] }[]>([]);
  const [drops, setDrops] = useState<{ id: number; type: ItemType; position: [number, number, number] }[]>([]);
  const spawnTimer = useRef(0);
  const scoreRef = useRef(0);
  const bossSpawned = useRef(false);
  const lastSummonTime = useRef(0);

  useFrame((state, delta) => {
    if ((window as any).isTimeStopped) return;

    spawnTimer.current += delta;
    if (spawnTimer.current > 3.0 && enemies.length < 15) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 20 + Math.random() * 10;
      const x = state.camera.position.x + Math.cos(angle) * dist;
      const z = state.camera.position.z + Math.sin(angle) * dist;
      
      const rand = Math.random();
      let type: 'slime' | 'skeleton' = 'slime';
      if (scoreRef.current > 15 && rand > 0.6) type = 'skeleton';
      if (scoreRef.current > 30 && rand > 0.4) type = 'skeleton';
      
      const isKing = type === 'slime' && Math.random() > 0.4 && scoreRef.current > 3;

      setEnemies(prev => [...prev, { id: Math.random() * 1000000 + Date.now(), type, position: [x, 2, z], isKing }]);
      spawnTimer.current = 0;
    }

    // Handle Summoning (using a globally accessible trigger or checking key state)
    // For simplicity, let's listen for a custom event from Player
  });

  const spawnBoss = (pos: [number, number, number]) => {
    if (bossSpawned.current) return;
    setEnemies(prev => [...prev, { id: Math.random() * 1000000 + Date.now() + 2, type: 'boss', position: [pos[0], 5, pos[2]], isKing: false }]);
    bossSpawned.current = true;
    window.dispatchEvent(new CustomEvent('showSystemMessage', { 
      detail: { text: "⚠️ 대악마가 소환되었습니다! 전장을 이탈하지 마십시오! ⚠️", color: "#ff4400" } 
    }));
  };

  const removeEnemy = (id: number, type: 'slime' | 'skeleton' | 'boss', isKing: boolean, pos: [number, number, number]) => {
    setEnemies(prev => prev.filter(e => e.id !== id));
    scoreRef.current += 1;
    
    let xp = 15;
    if (type === 'skeleton') xp = 35;
    if (type === 'boss') xp = 1000;
    if (isKing) xp = 60;
    
    onKill(xp);

    // Item Drops
    const dropRand = Math.random();
    if (dropRand > 0.6) {
      const type: ItemType = dropRand > 0.95 ? 'stat' : (dropRand > 0.8 ? 'energy' : 'heal');
      setDrops(prev => [...prev.slice(-20), { id: Math.random() * 1000000 + Date.now(), type, position: [pos[0], 2, pos[2]] }]);
    }

    // 100% Boss chance on King Slime death if not already spawned recently
    if (isKing) {
      spawnBoss(pos);
    }
    
    if (type === 'boss') {
      bossSpawned.current = false; // Allow next boss to spawn
    }
  };

  const pickUpItem = (id: number, type: ItemType) => {
    setDrops(prev => prev.filter(d => d.id !== id));
    window.dispatchEvent(new CustomEvent('itemPicked', { detail: { type } }));
  };

  useEffect(() => {
    const handleSummon = (e: any) => {
      const { pos: p } = e.detail;
      const type = Math.random() > 0.5 ? 'alliedSlime' : 'alliedSkeleton';
      setAllies(prev => [...prev, { id: Math.random() * 1000000 + Date.now() + 3, type, position: [p[0] + (Math.random()-0.5)*4, 1, p[2] + (Math.random()-0.5)*4] }]);
    };
    window.addEventListener('summonTrigger', handleSummon);
    return () => window.removeEventListener('summonTrigger', handleSummon);
  }, []);

  useEffect(() => {
    const handlePetRequest = (e: any) => {
      if (enemies.length === 0) return;
      // Target random enemy
      const target = enemies[Math.floor(Math.random() * enemies.length)];
      if (target) {
        window.dispatchEvent(new CustomEvent('petShootVisual', {
          detail: { startPos: e.detail.pos, endPos: target.position, color: e.detail.color }
        }));
        
        // Let visual event handle explosion delay if desired, or explode instantly
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('bombExplode', { 
            detail: { pos: target.position, radius: 3, team: 'player', damageMultiplier: 2 } 
          }));
        }, 200);
      }
    };

    window.addEventListener('requestPetTarget', handlePetRequest);
    return () => window.removeEventListener('requestPetTarget', handlePetRequest);
  }, [enemies]);

  // Pass enemy positions to allies so they can track them
  const enemyPositions = enemies.map(e => e.position);

  return (
    <>
      {enemies.map(e => {
        const CurrentEnemy = e.type === 'slime' ? Slime : (e.type === 'skeleton' ? Skeleton : BossDemon);
        return (
          <CurrentEnemy 
            key={e.id} 
            position={e.position} 
            isKing={e.isKing}
            onDie={() => {
              // Get last known position
              removeEnemy(e.id, e.type, e.isKing, e.position);
            }} 
            isSpiritBombActive={isSpiritBombActive} 
            explosionEvent={explosionEvent}
          />
        );
      })}

      {allies.map(a => {
        // We'll create these allied components next
        return a.type === 'alliedSlime' ? (
          <AlliedSlime key={a.id} position={a.position} enemies={enemies} onDie={() => setAllies(p => p.filter(al => al.id !== a.id))} explosionEvent={explosionEvent} />
        ) : (
          <AlliedSkeleton key={a.id} position={a.position} enemies={enemies} onDie={() => setAllies(p => p.filter(al => al.id !== a.id))} explosionEvent={explosionEvent} />
        );
      })}

      {drops.map(d => (
        <ItemDrop key={d.id} id={d.id} position={d.position} type={d.type} onPickUp={pickUpItem} />
      ))}
    </>
  );
};

// --- Specialized Allied Components ---
import { useSphere } from '@react-three/cannon';

const AlliedSlime = ({ position, enemies, onDie, explosionEvent }: any) => {
  const [ref, api] = useSphere(() => ({ mass: 1, position, args: [0.6] }));
  const [health, setHealth] = useState(100);
  const pos = useRef([0,0,0]);

  // Check explosion damage
  useEffect(() => {
    if (explosionEvent) {
      // Allies only take damage from non-player team explosions (or no team which might be boss)
      if (explosionEvent.team === 'player') return;

      const dx = pos.current[0] - explosionEvent.pos[0];
      const dy = pos.current[1] - explosionEvent.pos[1];
      const dz = pos.current[2] - explosionEvent.pos[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      
      if (dist < explosionEvent.radius) {
        const damage = (1 - dist / explosionEvent.radius) * 50 * (explosionEvent.damageMultiplier || 1);
        setHealth(prev => prev - damage);
      }
    }
  }, [explosionEvent]);
  
  // 고유 오프셋: 플레이어나 적을 추적할 때 겹치지 않게 함
  const offset = useRef({
    x: (Math.random() - 0.5) * 6,
    z: (Math.random() - 0.5) * 6,
    speed: 0.8 + Math.random() * 0.4
  });

  useEffect(() => api.position.subscribe(p => pos.current = p), [api.position]);

  useFrame((state, delta) => {
    if ((window as any).isTimeStopped) { api.velocity.set(0,0,0); return; }
    if (health <= 0) { onDie(); return; }

    let target = null;
    let minDist = 30;
    
    // Find nearest enemy
    enemies.forEach((e: any) => {
      const d = new THREE.Vector3(...e.position).distanceTo(new THREE.Vector3(...pos.current));
      if (d < minDist) {
        minDist = d;
        target = e.position;
      }
    });

    if (target) {
      // 적 추적 시에도 오프셋을 적용하여 적 주변으로 골고루 퍼지게 함
      const dir = new THREE.Vector3(
        (target[0] + offset.current.x * 0.5) - pos.current[0], 
        0, 
        (target[2] + offset.current.z * 0.5) - pos.current[2]
      ).normalize();
      
      const jump = Math.sin(state.clock.elapsedTime * 5) * 2; // 통통 튀는 효과
      api.velocity.set(dir.x * 5 * offset.current.speed, jump - 5, dir.z * 5 * offset.current.speed);
      
      if (minDist < 2 && state.clock.elapsedTime % 1 < 0.05) {
        window.dispatchEvent(new CustomEvent('bombExplode', { 
          detail: { pos: pos.current, radius: 3, damageMultiplier: 8, team: 'player' } 
        }));
      }
    } else {
      const pPos = state.camera.position;
      // 플레이어 주변의 고유한 목표 지점 계산
      const targetPos = new THREE.Vector3(
        pPos.x + offset.current.x,
        0,
        pPos.z + offset.current.z
      );
      
      const distToTarget = targetPos.distanceTo(new THREE.Vector3(pos.current[0], 0, pos.current[2]));
      
      if (distToTarget > 1) {
         const d = targetPos.sub(new THREE.Vector3(pos.current[0], 0, pos.current[2])).normalize();
         const jump = Math.sin(state.clock.elapsedTime * 3) * 1.5;
         api.velocity.set(d.x * 4 * offset.current.speed, jump - 5, d.z * 4 * offset.current.speed);
      } else {
         api.velocity.set(0, -5, 0);
      }
    }
  });

  return (
    <group ref={ref as any}>
      <mesh>
        <sphereGeometry args={[0.6, 16, 16]} />
        <meshStandardMaterial color="#3b82f6" transparent opacity={0.8} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <planeGeometry args={[0.8, 0.08]} />
        <meshBasicMaterial color="#3b82f6" />
      </mesh>
    </group>
  );
};

const AlliedSkeleton = ({ position, enemies, onDie, explosionEvent }: any) => {
  const [ref, api] = useSphere(() => ({ mass: 1, position, args: [0.6] }));
  const [health, setHealth] = useState(150);
  const pos = useRef([0,0,0]);

  // Check explosion damage
  useEffect(() => {
    if (explosionEvent) {
      if (explosionEvent.team === 'player') return;

      const dx = pos.current[0] - explosionEvent.pos[0];
      const dy = pos.current[1] - explosionEvent.pos[1];
      const dz = pos.current[2] - explosionEvent.pos[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      
      if (dist < explosionEvent.radius) {
        const damage = (1 - dist / explosionEvent.radius) * 80 * (explosionEvent.damageMultiplier || 1);
        setHealth(prev => prev - damage);
      }
    }
  }, [explosionEvent]);
  
  const offset = useRef({
    x: (Math.random() - 0.5) * 8,
    z: (Math.random() - 0.5) * 8,
    speed: 1.0 + Math.random() * 0.5
  });

  useEffect(() => api.position.subscribe(p => pos.current = p), [api.position]);

  useFrame((state, delta) => {
    if ((window as any).isTimeStopped) { api.velocity.set(0,0,0); return; }
    if (health <= 0) { onDie(); return; }

    let target = null;
    let minDist = 40;
    
    enemies.forEach((e: any) => {
      const d = new THREE.Vector3(...e.position).distanceTo(new THREE.Vector3(...pos.current));
      if (d < minDist) {
        minDist = d;
        target = e.position;
      }
    });

    if (target) {
      const dir = new THREE.Vector3(
        (target[0] + offset.current.x * 0.3) - pos.current[0], 
        0, 
        (target[2] + offset.current.z * 0.3) - pos.current[2]
      ).normalize();
      
      api.velocity.set(dir.x * 7 * offset.current.speed, -5, dir.z * 7 * offset.current.speed);
      
      if (minDist < 2 && state.clock.elapsedTime % 0.8 < 0.05) {
        window.dispatchEvent(new CustomEvent('bombExplode', { 
          detail: { pos: pos.current, radius: 4, damageMultiplier: 12, team: 'player' } 
        }));
      }
    } else {
      const pPos = state.camera.position;
      const targetPos = new THREE.Vector3(
        pPos.x + offset.current.x,
        0,
        pPos.z + offset.current.z
      );
      
      const distToTarget = targetPos.distanceTo(new THREE.Vector3(pos.current[0], 0, pos.current[2]));
      
      if (distToTarget > 2) {
         const d = targetPos.sub(new THREE.Vector3(pos.current[0], 0, pos.current[2])).normalize();
         api.velocity.set(d.x * 6 * offset.current.speed, -5, d.z * 6 * offset.current.speed);
      } else {
         api.velocity.set(0, -5, 0);
      }
    }
  });

  return (
    <group ref={ref as any}>
      <mesh>
        <boxGeometry args={[0.5, 1.2, 0.3]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh position={[0, 0.8, 0]}>
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshStandardMaterial color="#222" />
      </mesh>
      <pointLight color="#3b82f6" intensity={2} distance={5} />
    </group>
  );
};
