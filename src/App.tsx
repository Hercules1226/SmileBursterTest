import { ContactShadows, Environment, PointerLockControls, Sky, Stars } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Physics } from '@react-three/cannon';
import { Suspense, useCallback, useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Crosshair, ScrollText, Trophy, Zap } from 'lucide-react';

import { Ground } from './components/Ground';
import { Level } from './components/Level';
import { OtherPlayer } from './components/OtherPlayer';
import { Pet } from './components/Pet';
import { Player } from './components/Player';
import { PetLaser } from './components/Projectiles';
import { SlimeSpawner } from './components/SlimeSpawner';
import { useMultiplayer } from './hooks/useMultiplayer';

// Simple Audio API Helper
const playSound = (type: 'laser' | 'dash' | 'blackFlash' | 'rikaLaser' | 'bassDrop') => {
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  
  osc.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  
  if (type === 'laser') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.1);
    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
  } else if (type === 'rikaLaser') {
    // 웅장한 레이저 소리 (뿌아아앙)
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(300, audioCtx.currentTime + 0.5);
    osc.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 1.5);
    gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 0.2); // Fade in
    gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 1.0); // Hold
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 1.5); // Fade out
    
    // Add distortion for a rougher sound
    const dist = audioCtx.createWaveShaper();
    function makeDistortionCurve(amount = 50) {
      const k = typeof amount === 'number' ? amount : 50,
        n_samples = 44100,
        curve = new Float32Array(n_samples),
        deg = Math.PI / 180;
      for (let i = 0; i < n_samples; ++i) {
        const x = i * 2 / n_samples - 1;
        curve[i] = ( 3 + k ) * x * 20 * deg / ( Math.PI + k * Math.abs(x) );
      }
      return curve;
    }
    dist.curve = makeDistortionCurve(400); // 찌그러짐 추가
    osc.disconnect(gainNode);
    osc.connect(dist);
    dist.connect(gainNode);
    
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 1.5);
  } else if (type === 'dash') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(1000, audioCtx.currentTime + 0.2);
    gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.3);
  } else if (type === 'blackFlash') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(50, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(500, audioCtx.currentTime + 0.15);
    gainNode.gain.setValueAtTime(0.5, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);
    
    // Add distortion for that crackling black flash impact
    const dist = audioCtx.createWaveShaper();
    function makeDistortionCurve(amount = 50) {
      const k = typeof amount === 'number' ? amount : 50,
        n_samples = 44100,
        curve = new Float32Array(n_samples),
        deg = Math.PI / 180;
      for (let i = 0; i < n_samples; ++i ) {
        const x = i * 2 / n_samples - 1;
        curve[i] = ( 3 + k ) * x * 20 * deg / ( Math.PI + k * Math.abs(x) );
      }
      return curve;
    }
    dist.curve = makeDistortionCurve(100);
    dist.oversample = '4x';
    
    osc.disconnect();
    osc.connect(dist);
    dist.connect(gainNode);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.5);
  } else if (type === 'bassDrop') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(100, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 2.0);
    gainNode.gain.setValueAtTime(0.6, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 2.0);
    osc.start();
    osc.stop(audioCtx.currentTime + 2.0);
  }
};

// Suppress PointerLock API errors from polluting the console
const originalConsoleError = console.error;
console.error = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('THREE.PointerLockControls: Unable to use Pointer Lock API')) return;
  if (typeof args[0] === 'string' && args[0].includes('Pointer lock cannot be acquired immediately')) return;
  originalConsoleError(...args);
};

export default function App() {
  const { socket, players, emitMove, emitAttack } = useMultiplayer();
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [xp, setXp] = useState(0);
  const maxXp = level * 100;
  const [hp, setHp] = useState(200);
  const maxHp = 200 + (level * 20);
  const [energy, setEnergy] = useState(100);
  
  // Quests
  const [activeQuests, setActiveQuests] = useState([
    { id: 1, title: "슬라임 사냥", target: 5, current: 0, reward: 500, type: 'kill_slime' },
    { id: 2, title: "생존의 달인", target: 60, current: 0, reward: 1000, type: 'timer' },
    { id: 3, title: "대형 슬라임 처치", target: 20, current: 0, reward: 2000, type: 'kill_slime' },
    { id: 4, title: "극한의 생존", target: 300, current: 0, reward: 5000, type: 'timer' },
  ]);
  const [completedQuests, setCompletedQuests] = useState<number[]>([]);
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [showRewardMenu, setShowRewardMenu] = useState(false);
  const [availableRewards, setAvailableRewards] = useState<any[]>([]);
  const [ownedPets, setOwnedPets] = useState<string[]>([]);
  const [playerPos, setPlayerPos] = useState<[number, number, number]>([0, 0, 0]);

  const [statPoints, setStatPoints] = useState(0);
  const [stats, setStats] = useState({
    str: 0, // Damage multiplier
    agi: 0, // Speed multiplier
    int: 0, // Energy regen
  });
  const [showStatMenu, setShowStatMenu] = useState(false);
  const [isSpiritBombActive, setIsSpiritBombActive] = useState(false);
  const [explosionEvent, setExplosionEvent] = useState<{ pos: [number, number, number], radius: number, damageMultiplier?: number, team?: string } | null>(null);

  const [isStarted, setIsStarted] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [lockCooldown, setLockCooldown] = useState(false);
  const lockCooldownTimer = useRef<any>(null);
  const lastUnlockTime = useRef(0);
  const controlsRef = useRef<any>(null);
  const [bossHp, setBossHp] = useState<number | null>(null);
  const [bossMaxHp, setBossMaxHp] = useState<number>(5000);
  const [isApocalypse, setIsApocalypse] = useState(false);
  const [systemMessage, setSystemMessage] = useState<{ text: string, color: string } | null>(null);
  const [showHitIndicator, setShowHitIndicator] = useState(false);
  const [isSniperAiming, setIsSniperAiming] = useState(false);
  const [domainText, setDomainText] = useState(false);
  const [isTimeStopped, setIsTimeStopped] = useState(false);
  const [theWorldText, setTheWorldText] = useState("");
  const [isVoidDashing, setIsVoidDashing] = useState(false);
  const [petLasers, setPetLasers] = useState<{ id: number, startPos: [number, number, number], endPos: [number, number, number], color: string }[]>([]);

  useEffect(() => {
    const handleExplosion = (e: any) => {
      setExplosionEvent({
        ...e.detail,
        damageMultiplier: e.detail.damageMultiplier || 1,
      });
      setTimeout(() => setExplosionEvent(null), 100);
    };
    
    const handleBossHp = (e: any) => {
      setBossHp(e.detail.hp);
      if (e.detail.maxHp) setBossMaxHp(e.detail.maxHp);
    };

    const handleEnemyKilled = (e: any) => {
      handleKill(e);
    };

    const handleApocalypse = (e: any) => {
      setIsApocalypse(e.detail.active);
    };

    const handleSystemMsg = (e: any) => {
      setSystemMessage({ text: e.detail.text, color: e.detail.color || "#ffffff" });
      setTimeout(() => setSystemMessage(null), 3000);
    };

    const handlePlayerDamage = (e: any) => {
      setHp(prev => Math.max(0, prev - (e.detail.amount || 1)));
    };

    const handleExplosionDamageToPlayer = (e: any) => {
      // Assuming player is always at state.camera.position (handled in useFrame)
      // But we can't access frame state here easily without a ref.
      // Let's rely on the player component or just assume explosions from 'enemy' team damage player in App.tsx
      // Wait, App.tsx doesn't know player position easily without a ref.
    };

    const handleSniperHit = () => {
      setShowHitIndicator(true);
      setTimeout(() => setShowHitIndicator(false), 150);
    };

    const handleSniperAim = (e: any) => {
      setIsSniperAiming(e.detail.aiming);
    };

    const handleDomainTrigger = () => {
      setDomainText(true);
      setTimeout(() => setDomainText(false), 3000);
    };

    const handleItemPicked = (e: any) => {
      const { type } = e.detail;
      if (type === 'heal') {
        setHp(prev => Math.min(maxHp, prev + 50));
        setSystemMessage({ text: "HP 회복!", color: "#4ade80" });
      } else if (type === 'energy') {
        setEnergy(prev => Math.min(100 + (stats.int * 5), prev + 40));
        setSystemMessage({ text: "에너지 충전!", color: "#fbbf24" });
      } else if (type === 'stat') {
        setStatPoints(prev => prev + 1);
        setSystemMessage({ text: "스탯 포인트 획득!", color: "#8b5cf6" });
      }
      setTimeout(() => setSystemMessage(null), 1500);
    };

    const handlePetAttack = (e: any) => {
      // Find a position to attack - for now just near player or let's say it targets a random enemy via event
      // To make it real, we'll dispatch an event that SlimeSpawner listens to
      window.dispatchEvent(new CustomEvent('requestPetTarget', { detail: { pos: e.detail.pos, color: e.detail.color } }));
    };

    const handleTheWorldTrigger = () => {
      setTheWorldText("더 월드");
      setIsTimeStopped(true);
      (window as any).isTimeStopped = true;
      
      setTimeout(() => {
        setTheWorldText("시간은 다시 흐른다");
        setTimeout(() => {
          setTheWorldText("");
          setIsTimeStopped(false);
          (window as any).isTimeStopped = false;
        }, 1500);
      }, 5000); 
    };

    const handlePlayerMove = (e: any) => {
      setPlayerPos(e.detail.pos);
    };

    const handlePetShootVisual = (e: any) => {
      playSound('laser');
      setPetLasers(prev => [...prev.slice(-10), {
        id: Math.random() * 1000000 + Date.now(),
        startPos: e.detail.startPos,
        endPos: e.detail.endPos,
        color: e.detail.color
      }]);
    };

    const handlePlaySound = (e: any) => {
      playSound(e.detail.type);
    };

    const handleVoidDashStart = () => setIsVoidDashing(true);
    const handleVoidDashEnd = () => setIsVoidDashing(false);

    window.addEventListener('voidDashStart', handleVoidDashStart);
    window.addEventListener('voidDashEnd', handleVoidDashEnd);
    window.addEventListener('bombExplode', handleExplosion);
    window.addEventListener('yinYangExplode', handleExplosion);
    window.addEventListener('bossUpdateHp', handleBossHp);
    window.addEventListener('enemyKilled', handleEnemyKilled);
    window.addEventListener('apocalypseTrigger', handleApocalypse);
    window.addEventListener('showSystemMessage', handleSystemMsg);
    window.addEventListener('playerDamage', handlePlayerDamage);
    window.addEventListener('sniperHit', handleSniperHit);
    window.addEventListener('sniperAim', handleSniperAim);
    window.addEventListener('domainTrigger', handleDomainTrigger);
    window.addEventListener('theWorldTrigger', handleTheWorldTrigger);
    window.addEventListener('itemPicked', handleItemPicked);
    window.addEventListener('playerMove', handlePlayerMove);
    window.addEventListener('petAttack', handlePetAttack);
    window.addEventListener('petShootVisual', handlePetShootVisual);
    window.addEventListener('playSound', handlePlaySound);
    
    return () => {
      window.removeEventListener('voidDashStart', handleVoidDashStart);
      window.removeEventListener('voidDashEnd', handleVoidDashEnd);
      window.removeEventListener('bombExplode', handleExplosion);
      window.removeEventListener('yinYangExplode', handleExplosion);
      window.removeEventListener('bossUpdateHp', handleBossHp);
      window.removeEventListener('enemyKilled', handleEnemyKilled);
      window.removeEventListener('apocalypseTrigger', handleApocalypse);
      window.removeEventListener('showSystemMessage', handleSystemMsg);
      window.removeEventListener('playerDamage', handlePlayerDamage);
      window.removeEventListener('sniperHit', handleSniperHit);
      window.removeEventListener('sniperAim', handleSniperAim);
      window.removeEventListener('domainTrigger', handleDomainTrigger);
      window.removeEventListener('theWorldTrigger', handleTheWorldTrigger);
      window.removeEventListener('itemPicked', handleItemPicked);
      window.removeEventListener('playerMove', handlePlayerMove);
      window.removeEventListener('petAttack', handlePetAttack);
      window.removeEventListener('petShootVisual', handlePetShootVisual);
      window.removeEventListener('playSound', handlePlaySound);
    };
  }, [maxHp, stats.int]);

  // Quest Timer
  useEffect(() => {
    if (!isStarted) return;
    const timer = setInterval(() => {
      setActiveQuests(quests => quests.map(q => {
        if (q.type === 'timer' && !completedQuests.includes(q.id)) {
          const next = q.current + 1;
          if (next >= q.target) {
            handleQuestComplete(q);
          }
          return { ...q, current: Math.min(q.target, next) };
        }
        return q;
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, [isStarted, completedQuests]);

  const selectReward = (reward: any) => {
    if (reward.type === 'pet') {
      setOwnedPets(prev => [...prev, reward.value]);
    } else if (reward.type === 'buff') {
      if (reward.value === 'regen') setStats(s => ({ ...s, int: s.int + 5 }));
      if (reward.value === 'hp') setHp(h => h + 100);
      if (reward.value === 'speed') setStats(s => ({ ...s, agi: s.agi + 5 }));
    }
    setShowRewardMenu(false);
    setSystemMessage({ text: `${reward.title} 획득!`, color: "#fbbf24" });
    setTimeout(() => setSystemMessage(null), 2000);
  };

  const handleQuestComplete = (quest: any) => {
    setCompletedQuests(prev => [...prev, quest.id]);
    setScore(prev => prev + quest.reward);
    setXp(prev => {
      const newXp = prev + quest.reward * 0.5;
      // Already handled in handleKill's setXp logic, but let's just add it directly here for quests
      return newXp; 
    });
    setSystemMessage({ text: `퀘스트 완료: ${quest.title}!`, color: "#4ade80" });
    setTimeout(() => setSystemMessage(null), 3000);
  };

  // Energy regeneration
  useEffect(() => {
    const timer = setInterval(() => {
      const regenRate = 0.5 + (stats.int * 0.1);
      const maxEnergy = 100 + (stats.int * 5) + (level * 2);
      setEnergy(prev => Math.min(maxEnergy, prev + regenRate));
    }, 100);
    return () => clearInterval(timer);
  }, [stats.int, level]);

  const incrementScore = useCallback(() => setScore(s => s + 100), []);

  
  const handleKill = useCallback((e: any) => {
    const xpGain = e.detail.xp || 10;
    
    // Progress Kill Quest
    setActiveQuests(quests => quests.map(q => {
      if (q.type === 'kill_slime' && !completedQuests.includes(q.id)) {
        const next = q.current + 1;
        if (next >= q.target) {
          handleQuestComplete(q);
        }
        return { ...q, current: Math.min(q.target, next) };
      }
      return q;
    }));

    setXp(prev => {
      const newXp = prev + xpGain;
      if (newXp >= maxXp) {
        setLevel(l => l + 1);
        setStatPoints(p => p + 3);
        setHp(prevHp => Math.min(maxHp + 50, prevHp + 50)); 
        setShowLevelUp(true);
        
        // Prepare Rewards
        const rewardsPool = [
          { id: 'pet_dragon', title: '화염용의 아기', desc: '자동으로 적을 추적 공격합니다.', type: 'pet', icon: '🐲', value: 'dragon' },
          { id: 'pet_robot', title: '수호 로봇', desc: '플레이어를 지키며 레이저를 쏩니다.', type: 'pet', icon: '🤖', value: 'robot' },
          { id: 'skill_super_regen', title: '초재생능력', desc: '에너지 재생 효율이 2x 증가합니다.', type: 'buff', icon: '🔋', value: 'regen' },
          { id: 'skill_shield', title: '강철 피부', desc: '최대 체력이 100 증가합니다.', type: 'buff', icon: '🛡️', value: 'hp' },
          { id: 'skill_haste', title: '신속', desc: '이동 속도가 영구히 증가합니다.', type: 'buff', icon: '👟', value: 'speed' },
        ];
        // Pick 3 random
        const shuffled = [...rewardsPool].sort(() => 0.5 - Math.random());
        setAvailableRewards(shuffled.slice(0, 3));
        
        setTimeout(() => {
          setShowLevelUp(false);
          setShowRewardMenu(true);
        }, 2000);

        window.dispatchEvent(new CustomEvent('showSystemMessage', { 
          detail: { text: `LEVEL UP! Level ${level + 1}`, color: "#fbbf24" } 
        }));
        return 0;
      }
      return newXp;
    });
    setScore(prev => prev + xpGain);
  }, [maxXp, level, maxHp]);

  const useEnergy = useCallback((amount: number) => {
    setEnergy(prev => Math.max(0, prev - amount));
  }, []);

  const triggerSpiritBomb = useCallback(() => {
    if (energy < 80) return;
    useEnergy(80);
    setIsSpiritBombActive(true);
    setTimeout(() => setIsSpiritBombActive(false), 4000);
  }, [energy, useEnergy]);

  return (
    <div className="w-full h-screen bg-black overflow-hidden relative font-sans">
      <Canvas shadows camera={{ fov: 45, position: [0, 5, 10] }}>
        <Suspense fallback={null}>
          {isApocalypse ? (
            <>
              <color attach="background" args={["#450a0a"]} />
              <fog attach="fog" args={["#450a0a", 5, 50]} />
              <ambientLight intensity={0.2} color="#ff0000" />
              <pointLight position={[10, 20, 10]} intensity={5} color="#ff0000" />
            </>
          ) : (
            <>
              <Sky sunPosition={[100, 20, 100]} />
              <Stars radius={100} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />
              <ambientLight intensity={0.5} />
              <pointLight position={[10, 10, 10]} castShadow intensity={1.5} />
            </>
          )}
          <Environment preset={isApocalypse ? "sunset" : "night"} />
          
          <Physics gravity={[0, -9.81, 0]}>
            <Player 
              onShoot={() => useEnergy(5)} 
              onThrowBomb={() => useEnergy(20)}
              onUseEnergy={useEnergy}
              onSpiritBomb={triggerSpiritBomb} 
              energy={energy} 
              emitMove={emitMove}
              emitAttack={emitAttack}
              players={players}
              socket={socket}
              stats={stats}
            />
            {isStarted && <SlimeSpawner onKill={(xp: number) => window.dispatchEvent(new CustomEvent('enemyKilled', { detail: { xp } }))} isSpiritBombActive={isSpiritBombActive} explosionEvent={explosionEvent} />}
            
            {ownedPets.map((p, i) => (
              <Pet key={i} playerPos={playerPos} type={p as any} />
            ))}

            {petLasers.map((l) => (
              <PetLaser 
                key={l.id} 
                startPos={l.startPos} 
                endPos={l.endPos} 
                color={l.color} 
                onFinish={() => setPetLasers(prev => prev.filter(item => item.id !== l.id))} 
              />
            ))}

            {players.map(p => (
              p.id !== socket?.id && <OtherPlayer key={p.id} id={p.id} player={p} socket={socket} />
            ))}

            <Ground />
            <Level />
          </Physics>

          <PointerLockControls 
            ref={controlsRef}
            onLock={() => { setIsLocked(true); setIsStarted(true); }} 
            onUnlock={() => {
              setIsLocked(false);
              setLockCooldown(true);
              lastUnlockTime.current = Date.now();
              if (lockCooldownTimer.current) clearTimeout(lockCooldownTimer.current);
              lockCooldownTimer.current = setTimeout(() => setLockCooldown(false), 1500);
            }} 
          />
        </Suspense>
      </Canvas>

      {/* UI Overlay */}
      <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-8">
        {/* Boss HP Bar */}
        <AnimatePresence>
          {bossHp !== null && bossHp > 0 && (
            <motion.div 
              initial={{ y: -100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -100, opacity: 0 }}
              className="absolute top-8 left-1/2 -translate-x-1/2 w-full max-w-2xl px-4"
            >
              <div className="bg-black/60 backdrop-blur-xl border border-red-500/80 p-4 rounded-2xl shadow-[0_0_50px_rgba(255,0,0,0.4)]">
                <div className="flex justify-between items-end mb-2">
                  <div className="text-red-600 font-black text-2xl tracking-tighter uppercase italic flex items-center gap-2 animate-pulse">
                    <span className="w-3 h-3 bg-red-600 rounded-full animate-ping" />
                    DESTINY BREAKER: ARCH-DEMON
                  </div>
                  <div className="text-white font-mono font-bold">{Math.ceil((bossHp / bossMaxHp) * 100)}%</div>
                </div>
                <div className="h-6 bg-gray-900 rounded-full overflow-hidden border-2 border-red-900 p-1">
                  <motion.div 
                    className="h-full bg-gradient-to-r from-red-800 via-red-600 to-orange-600 rounded-full shadow-[0_0_20px_rgba(255,0,0,0.6)]"
                    initial={{ width: '100%' }}
                    animate={{ width: `${(bossHp / bossMaxHp) * 100}%` }}
                    transition={{ type: 'spring', stiffness: 100, damping: 20 }}
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showLevelUp && (
            <motion.div
              initial={{ scale: 0, rotate: -20, opacity: 0 }}
              animate={{ scale: 1.2, rotate: 0, opacity: 1 }}
              exit={{ scale: 2, opacity: 0 }}
              className="fixed inset-0 flex items-center justify-center z-[200] pointer-events-none"
            >
              <div className="relative">
                <motion.div 
                  animate={{ scale: [1, 1.2, 1], opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 0.5, repeat: Infinity }}
                  className="absolute inset-0 bg-yellow-400 blur-3xl rounded-full"
                />
                <h1 className="text-9xl font-[900] italic text-white drop-shadow-[0_10px_20px_rgba(0,0,0,0.8)] tracking-tighter uppercase relative">
                  LEVEL <span className="text-yellow-400">UP</span>
                </h1>
                <div className="text-white text-center font-bold text-2xl tracking-widest mt-4 bg-black/50 py-2 rounded-full border border-white/20">
                  얻은 포인트: <span className="text-yellow-400">+3 STATS</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* System Message UI */}
        <AnimatePresence>
          {systemMessage && (
            <motion.div
              initial={{ opacity: 0, y: 50, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 1.2 }}
              className="fixed bottom-1/4 left-1/2 -translate-x-1/2 z-[100] pointer-events-none"
            >
              <div 
                className="px-8 py-4 rounded-xl border-4 border-white/50 bg-black/80 backdrop-blur-md shadow-2xl"
                style={{ borderColor: systemMessage.color }}
              >
                <h2 className="text-4xl font-extrabold italic text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
                  {systemMessage.text}
                </h2>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Reward Selection Menu */}
        <AnimatePresence>
          {showRewardMenu && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[300] bg-black/90 backdrop-blur-3xl flex flex-col items-center justify-center p-8 pointer-events-auto"
            >
              <motion.div
                initial={{ y: -20 }}
                animate={{ y: 0 }}
                className="text-center mb-12"
              >
                <h2 className="text-6xl font-black text-white italic tracking-tighter uppercase mb-2">선택지 기반 강화</h2>
                <p className="text-yellow-400 font-bold tracking-widest uppercase text-sm">원하는 보상을 선택하여 더 강력한 전설이 되세요!</p>
              </motion.div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl w-full">
                {availableRewards.map((reward, i) => (
                  <motion.div
                    key={reward.id}
                    initial={{ y: 50, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: i * 0.1 }}
                    whileHover={{ scale: 1.05, y: -10 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => selectReward(reward)}
                    className="relative group cursor-pointer"
                  >
                    <div className="absolute inset-0 bg-yellow-400/20 blur-2xl group-hover:bg-yellow-400/40 transition-all rounded-[2rem]" />
                    <div className="relative bg-gradient-to-br from-gray-900 to-black border-4 border-white/10 group-hover:border-yellow-400/50 p-8 rounded-[2.5rem] h-full flex flex-col items-center text-center overflow-hidden">
                      <div className="text-6xl mb-6">{reward.icon}</div>
                      <h3 className="text-2xl font-black text-white mb-2 uppercase italic tracking-tighter">{reward.title}</h3>
                      <p className="text-white/60 text-sm leading-relaxed mb-6 font-medium">{reward.desc}</p>
                      
                      <div className="mt-auto pt-4 border-t border-white/5 w-full">
                        <span className="text-yellow-400 text-xs font-black uppercase tracking-widest">여기를 클릭하여 선택</span>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Apocalypse Overlay */}
        {isApocalypse && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            className="fixed inset-0 bg-red-900 mix-blend-multiply pointer-events-none z-40"
          />
        )}

        {/* Stat Menu */}
        <AnimatePresence>
          {showStatMenu && (
            <motion.div 
              initial={{ x: 300, opacity: 0, scale: 0.8 }}
              animate={{ x: 0, opacity: 1, scale: 1 }}
              exit={{ x: 300, opacity: 0, scale: 0.8 }}
              className="fixed right-8 top-1/2 -translate-y-1/2 w-80 bg-gradient-to-br from-blue-900/90 to-black/90 backdrop-blur-2xl border-4 border-blue-400/50 p-8 rounded-[2rem] shadow-[0_0_50px_rgba(59,130,246,0.3)] z-[150] pointer-events-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-white font-[900] text-2xl italic uppercase tracking-tighter">PLAYER STATUS</h3>
                <div className="bg-yellow-400 text-black px-2 py-0.5 rounded-lg text-xs font-black italic">POINTS: {statPoints}</div>
              </div>

              <div className="space-y-6">
                {[
                  { id: 'str', name: 'STR (근력)', desc: '공격력 및 범위 증가', icon: '⚔️', color: 'bg-red-500', shadow: 'shadow-red-500/50' },
                  { id: 'agi', name: 'AGI (민첩)', desc: '이동 속도 증가', icon: '💨', color: 'bg-green-500', shadow: 'shadow-green-500/50' },
                  { id: 'int', name: 'INT (지력)', desc: '에너지 재생 및 스킬 강화', icon: '🌀', color: 'bg-blue-500', shadow: 'shadow-blue-500/50' },
                ].map(stat => (
                  <div key={stat.id} className="relative group">
                    <div className="flex justify-between items-end mb-1">
                      <div className="flex flex-col">
                        <span className="text-white font-black text-sm flex items-center gap-2">
                          {stat.icon} {stat.name}
                        </span>
                        <span className="text-white/40 text-[9px] uppercase font-bold">{stat.desc}</span>
                      </div>
                      <span className="text-3xl text-white font-black italic tracking-tighter leading-none">{stats[stat.id as keyof typeof stats]}</span>
                    </div>
                    
                    {statPoints > 0 && (
                      <motion.button 
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => {
                          setStats(prev => ({ ...prev, [stat.id]: prev[stat.id as keyof typeof stats] + 1 }));
                          setStatPoints(p => p - 1);
                        }}
                        className={`w-full py-2 mt-2 ${stat.color} ${stat.shadow} shadow-lg rounded-xl text-white text-xs font-black uppercase tracking-widest transition-all hover:brightness-110`}
                      >
                        UPGRADE +
                      </motion.button>
                    )}
                  </div>
                ))}
              </div>

              <button 
                onClick={() => setShowStatMenu(false)}
                className="w-full mt-8 py-3 bg-white/10 hover:bg-white/20 border border-white/20 rounded-2xl text-white font-black text-sm uppercase tracking-tighter transition-all"
              >
                닫기 (CLOSE)
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* UI Overlay Content */}
        <div className="flex justify-between items-start">
          <div className="flex flex-col gap-4">
            <motion.div 
              initial={{ x: -50, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              className="bg-black/50 backdrop-blur-md p-4 border border-blue-500/30 rounded-xl"
            >
              <div className="text-blue-400 text-xs uppercase tracking-widest font-bold mb-1">처치 수</div>
              <div className="text-4xl text-white font-black tabular-nums">{score.toLocaleString()}</div>
            </motion.div>

            {/* Quests UI */}
            <motion.div 
              initial={{ x: -50, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              className="bg-black/50 backdrop-blur-md p-4 border border-green-500/30 rounded-xl w-64"
            >
              <div className="flex items-center gap-2 mb-3">
                <ScrollText className="w-4 h-4 text-green-400" />
                <div className="text-green-400 text-xs uppercase tracking-widest font-bold">퀘스트 (QUESTS)</div>
              </div>
              <div className="space-y-3">
                {activeQuests.map(q => {
                  const isDone = completedQuests.includes(q.id);
                  return (
                    <div key={q.id} className={`flex flex-col gap-1 ${isDone ? 'opacity-40' : ''}`}>
                      <div className="flex justify-between items-center text-[10px]">
                        <span className="text-white font-bold">{q.title}</span>
                        <span className="text-white/60">{q.current} / {q.target}</span>
                      </div>
                      <div className="h-1 bg-gray-900 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-green-500 transition-all duration-300" 
                          style={{ width: `${(q.current/q.target)*100}%` }}
                        />
                      </div>
                      {isDone && <div className="text-[8px] text-green-400 font-bold flex items-center gap-1"><Trophy className="w-2 h-2" /> 완료됨</div>}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>

          <div className="flex flex-col items-end gap-2">
            {/* XP Bar */}
            <div className="bg-black/50 backdrop-blur-md p-3 border border-yellow-500/30 rounded-xl w-64 mb-2 pointer-events-auto">
               <div className="flex justify-between text-[10px] text-white/60 font-mono mb-1 uppercase tracking-widest">
                 <span>Lv. {level}</span>
                 <span>XP {Math.floor((xp/maxXp)*100)}%</span>
               </div>
               <div className="h-2 bg-gray-900 rounded-full overflow-hidden">
                 <motion.div 
                   className="h-full bg-yellow-400 shadow-[0_0_10px_rgba(251,191,36,0.5)]"
                   animate={{ width: `${(xp/maxXp)*100}%` }}
                 />
               </div>
               <button 
                 onClick={() => setShowStatMenu(!showStatMenu)}
                 className="w-full mt-2 py-1 bg-white/10 hover:bg-white/20 border border-white/20 rounded text-white font-bold text-[10px] uppercase transition-all"
               >
                 {showStatMenu ? "Close Stats" : `Stat Menu (${statPoints})`}
               </button>
            </div>

            <div className="bg-black/50 backdrop-blur-md p-4 border border-red-500/30 rounded-xl w-64 text-right">
              <div className="flex items-center justify-end gap-2 mb-2">
                <div className="w-4 h-4 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]" />
                <span className="text-red-500 text-xs font-bold uppercase tracking-widest">배리어 에너지 (HP)</span>
              </div>
              <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                <motion.div 
                  className="h-full bg-red-500"
                  initial={{ width: '100%' }}
                  animate={{ width: `${hp}%` }}
                />
              </div>
            </div>

            <div className="bg-black/50 backdrop-blur-md p-4 border border-yellow-500/30 rounded-xl w-64 text-right">
              <div className="flex items-center justify-end gap-2 mb-2">
                <Zap className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                <span className="text-yellow-500 text-xs font-bold uppercase tracking-widest">에너지 코어</span>
              </div>
              <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                <motion.div 
                  className="h-full bg-yellow-400 shadow-[0_0_10px_rgba(234,179,8,0.5)]"
                  initial={{ width: '100%' }}
                  animate={{ width: `${energy}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sniper Scope Overlay */}
        <AnimatePresence>
          {isSniperAiming && (
            <motion.div 
              initial={{ opacity: 0, scale: 1.2 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.1 }}
              className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none"
            >
              {/* Outer Ring */}
              <div className="w-[600px] h-[600px] border-[2px] border-green-500/30 rounded-full flex items-center justify-center relative">
                <div className="absolute inset-0 border-[60px] border-black/60 rounded-full" />
                {/* Crosshairs */}
                <div className="w-full h-[1px] bg-green-500/50 absolute" />
                <div className="h-full w-[1px] bg-green-500/50 absolute" />
                {/* Reference markings */}
                <div className="absolute top-0 w-[2px] h-4 bg-green-500/50" />
                <div className="absolute bottom-0 w-[2px] h-4 bg-green-500/50" />
                <div className="absolute left-0 h-[2px] w-4 bg-green-500/50" />
                <div className="absolute right-0 h-[2px] w-4 bg-green-500/50" />
                {/* Center Circle */}
                <div className="w-6 h-6 border border-green-400 rounded-full opacity-50" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hit Indicator (Center Red Dot) */}
        <AnimatePresence>
          {showHitIndicator && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1.5 }}
              exit={{ opacity: 0 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50"
            >
              <div className="w-6 h-6 bg-red-600 rounded-full blur-[2px] shadow-[0_0_20px_#ff0000]" />
              <div className="absolute inset-0 border-2 border-red-500 rounded-full animate-ping" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Normal Crosshair */}
        {!isSniperAiming && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            <Crosshair className="w-8 h-8 text-white/50 animate-pulse" />
          </div>
        )}

        <div className="flex justify-center mb-4">
          <div className="bg-black/40 backdrop-blur-sm px-6 py-2 rounded-full text-white/60 text-sm border border-white/10">
            <span className="text-white font-bold tracking-tighter mr-4">WASD</span> 이동
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">Q</span> 단검
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">R</span> 차지
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">1 / 2</span> 무기
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">3</span> 리카 소환
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">4</span> 발도술
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">X</span> 폭탄
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">Z</span> 저격
            <span className="mx-4 text-white/20">|</span>
            <span className="text-white font-bold tracking-tighter mr-4">ENTER</span> 궁극기
          </div>
        </div>

      </div>

      <AnimatePresence>
        {(!isStarted || !isLocked) && hp > 0 && (
          <motion.div 
            id="play-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={`absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl ${lockCooldown ? 'pointer-events-none opacity-80' : 'pointer-events-auto cursor-pointer'}`}
            onClick={async () => {
              // Wait at least 1.5 seconds since last unlock to prevent browser error
              if (Date.now() - lastUnlockTime.current < 1500) {
                return;
              }
              if (!lockCooldown && controlsRef.current) {
                try {
                  const promise = controlsRef.current.lock();
                  if (promise && promise.catch) {
                    promise.catch((e: any) => {
                      // Silently ignore remaining pointer lock errors or re-trigger cooldown
                      setLockCooldown(true);
                      lastUnlockTime.current = Date.now();
                      if (lockCooldownTimer.current) clearTimeout(lockCooldownTimer.current);
                      lockCooldownTimer.current = setTimeout(() => setLockCooldown(false), 1500);
                    });
                  }
                } catch (e) {
                  setLockCooldown(true);
                  lastUnlockTime.current = Date.now();
                  if (lockCooldownTimer.current) clearTimeout(lockCooldownTimer.current);
                  lockCooldownTimer.current = setTimeout(() => setLockCooldown(false), 1500);
                }
              }
            }}
          >
            <div className="text-center pointer-events-none">
              <motion.h1 
                animate={{ scale: [1, 1.05, 1] }}
                transition={{ repeat: Infinity, duration: 2 }}
                className="text-7xl font-black text-white mb-8 tracking-tighter"
              >
                슬라임 버스터 <span className="text-blue-500">보스 헌트</span>
              </motion.h1>
              <div className="text-blue-400 font-bold mb-12 tracking-widest uppercase">
                {lockCooldown ? "잠시 대기..." : (isStarted ? "클릭하여 전투 재개" : "클릭하여 전투 시작")}
              </div>
              
              <div className="grid grid-cols-2 gap-4 max-w-md mx-auto text-left">
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">이동</div>
                  <div className="text-white font-bold">WASD / SPACE</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">에너지 발사</div>
                  <div className="text-white font-bold">마우스 클릭</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">단검 / 발사</div>
                  <div className="text-white font-bold">Q Key / LMB</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">무량공처 (Unlimited Void)</div>
                  <div className="text-white font-bold text-purple-400">K Key (50 EN)</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">특수 차지</div>
                  <div className="text-white font-bold">R Key (홀드)</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">무기 선택</div>
                  <div className="text-white font-bold text-[9px]">1:번개|2:단검|3:리카|4:발도|5:메테오|6:블랙홀|7:행성|8:바선생|9:입냄새|0:스매쉬</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">폭탄 던지기</div>
                  <div className="text-white font-bold">X Key</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">프레임 동결</div>
                  <div className="text-white font-bold text-blue-400">Y Key</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-blue-500/30">
                  <div className="text-blue-400 text-[10px] uppercase mb-1">방탄 배리어</div>
                  <div className="text-white font-bold">M Key (50 EN)</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <div className="text-white/40 text-[10px] uppercase mb-1">저격 소총</div>
                  <div className="text-white font-bold">Z Key (홀드: 조준 / 해제: 발사)</div>
                </div>
                <div className="bg-white/5 p-4 rounded-xl border border-white/10 col-span-2">
                  <div className="text-blue-400 text-[10px] uppercase mb-1">궁극기 능력</div>
                  <div className="text-white font-bold">ENTER (80%)</div>
                </div>
              </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {energy < 10 && isStarted && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-12 text-red-500 font-black tracking-tighter text-xl uppercase animate-bounce"
          >
            에너지 부족
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {hp <= 0 && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[60] flex items-center justify-center bg-red-900/60 backdrop-blur-xl pointer-events-auto"
          >
            <div className="text-center">
              <motion.h1 
                initial={{ scale: 0.5, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className="text-8xl font-black text-white mb-4 tracking-tighter italic"
              >
                MISSION FAILED
              </motion.h1>
              <div className="text-red-500 font-bold text-xl mb-12 uppercase tracking-[0.3em]">배리어가 완전히 파괴되었습니다</div>
              <button 
                onClick={() => {
                  setHp(100);
                  setScore(0);
                  setIsStarted(false);
                }}
                className="px-16 py-4 bg-red-600 text-white font-black text-xl rounded-full hover:bg-red-500 hover:scale-105 transition-all shadow-[0_0_30px_rgba(220,38,38,0.5)] cursor-pointer active:scale-95"
              >
                전투 재개하기
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {domainText && (
          <motion.div 
            initial={{ opacity: 0, scale: 2, filter: 'blur(20px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, x: -100 }}
            className="absolute inset-0 z-[70] flex items-center justify-center pointer-events-none"
          >
            <div className="relative">
              <motion.h2 
                animate={{ 
                  textShadow: ["0 0 20px #f00", "0 0 50px #f00", "0 0 20px #f00"] 
                }}
                transition={{ duration: 1, repeat: Infinity }}
                className="text-[12rem] font-black text-white italic tracking-tighter"
                style={{ fontFamily: 'serif' }}
              >
                영역 전개
              </motion.h2>
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: '100%' }}
                className="h-1 bg-red-600 mt-2 shadow-[0_0_20px_#f00]"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {theWorldText && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 2 }}
            className="absolute inset-0 z-[80] flex items-center justify-center pointer-events-none"
          >
            <h2 
              className="text-8xl font-black text-white drop-shadow-[0_0_30px_rgba(255,255,255,0.8)] italic"
              style={{ fontFamily: 'serif' }}
            >
              {theWorldText}
            </h2>
          </motion.div>
        )}
      </AnimatePresence>

      {isTimeStopped && (
        <div className="absolute inset-0 z-[60] pointer-events-none backdrop-invert duration-1000" />
      )}

      {isVoidDashing && (
        <div className="absolute inset-0 z-[65] pointer-events-none overflow-hidden">
          {/* Manga speed lines effect - horizontal */}
          <div className="absolute inset-0 flex flex-col justify-between">
            {Array.from({ length: 40 }).map((_, i) => (
              <motion.div
                key={i}
                className="h-1 bg-white opacity-80"
                style={{
                  width: `${Math.random() * 50 + 20}%`,
                  marginLeft: i % 2 === 0 ? 'auto' : '0',
                }}
                initial={{ x: i % 2 === 0 ? 100 : -100 }}
                animate={{ x: i % 2 === 0 ? -2000 : 2000 }}
                transition={{
                  duration: Math.random() * 0.2 + 0.1,
                  repeat: Infinity,
                  ease: "linear"
                }}
              />
            ))}
          </div>
          {/* Vignette */}
          <div className="absolute inset-0 shadow-[inset_0_0_150px_rgba(255,255,255,0.2)] mix-blend-overlay" />
        </div>
      )}
    </div>
  );
}

