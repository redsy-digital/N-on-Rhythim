import React, { useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/GameEngine';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, Music, Zap, Trophy, Settings2, Users, LogIn, Crown, ArrowLeft } from 'lucide-react';
import { generateMusic, generateBackground } from './services/geminiService';
import { Image as ImageIcon, Sparkles } from 'lucide-react';
import { auth, signIn, updateHighScore, createMatch, joinMatch, updateMatchScore, getLeaderboard, db } from './services/firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, query, where, onSnapshot, getDocs, limit } from 'firebase/firestore';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameEngineRef = useRef<GameEngine | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  const [gameState, setGameState] = useState<'menu' | 'playing' | 'gameOver' | 'matchmaking' | 'leaderboard'>('menu');
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingBg, setIsGeneratingBg] = useState(false);
  const [musicPrompt, setMusicPrompt] = useState('Futuristic Cyberpunk Techno Beat');
  const [bgPrompt, setBgPrompt] = useState('Neon Cityscape');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [bgUrl, setBgUrl] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [currentMatch, setCurrentMatch] = useState<any>(null);
  const [opponentScore, setOpponentScore] = useState(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        // Fetch user high score
        const q = query(collection(db, 'users'), where('uid', '==', u.uid));
        onSnapshot(q, (snapshot) => {
          if (!snapshot.empty) {
            setHighScore(snapshot.docs[0].data().highScore || 0);
          }
        });
      }
    });

    const leaderboardUnsubscribe = getLeaderboard(setLeaderboard);

    return () => {
      unsubscribe();
      leaderboardUnsubscribe();
    };
  }, []);

  useEffect(() => {
    if (canvasRef.current && !gameEngineRef.current) {
      gameEngineRef.current = new GameEngine(
        canvasRef.current,
        (finalScore) => {
          setGameState('gameOver');
          if (user) {
            updateHighScore(user.uid, finalScore, user.displayName || 'Anonymous');
          }
          if (audioRef.current) {
            audioRef.current.pause();
          }
        },
        (currentScore) => {
          setScore(currentScore);
          if (currentMatch && user) {
            updateMatchScore(currentMatch.id, user.uid, currentScore);
          }
        }
      );
    }

    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (gameState !== 'playing') return;
      if (e.key === 'ArrowLeft' || e.key === 'a') gameEngineRef.current?.moveLeft();
      if (e.key === 'ArrowRight' || e.key === 'd') gameEngineRef.current?.moveRight();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      gameEngineRef.current?.stop();
    };
  }, [gameState, highScore]);

  const startGame = async (seed?: number) => {
    setScore(0);
    setOpponentScore(0);
    setGameState('playing');
    gameEngineRef.current?.start(seed);
    if (audioRef.current && audioUrl) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(e => console.error("Audio play failed:", e));
    }
  };

  const handleMatchmaking = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setGameState('matchmaking');
    
    // Look for waiting matches
    const q = query(
      collection(db, 'matches'),
      where('status', '==', 'waiting'),
      where('musicPrompt', '==', musicPrompt),
      limit(1)
    );
    
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const match = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() };
      await joinMatch(match.id, user.uid, user.displayName || 'Anonymous');
      // Match will start via onSnapshot
    } else {
      const matchId = await createMatch(user.uid, user.displayName || 'Anonymous', musicPrompt);
      // Wait for someone to join
    }
  };

  useEffect(() => {
    if (gameState === 'matchmaking' && user) {
      const q = query(collection(db, 'matches'), where(`players.${user.uid}.status`, '==', 'ready'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        snapshot.docs.forEach(doc => {
          const match = { id: doc.id, ...doc.data() as any };
          setCurrentMatch(match);
          if (match.status === 'playing') {
            // Start game with a shared seed based on match ID
            const seed = match.id.split('').reduce((acc: number, char: string) => acc + char.charCodeAt(0), 0);
            startGame(seed);
          }
        });
      });
      return () => unsubscribe();
    }
  }, [gameState, user]);

  useEffect(() => {
    if (currentMatch && user) {
      const unsubscribe = onSnapshot(doc(db, 'matches', currentMatch.id), (doc) => {
        const data = doc.data() as any;
        if (data) {
          const opponentId = Object.keys(data.players).find(id => id !== user.uid);
          if (opponentId) {
            setOpponentScore(data.players[opponentId].score);
          }
        }
      });
      return () => unsubscribe();
    }
  }, [currentMatch, user]);

  const handleGenerateMusic = async () => {
    setIsGenerating(true);
    try {
      const { audioUrl: url } = await generateMusic(musicPrompt);
      setAudioUrl(url);
    } catch (error) {
      console.error('Failed to generate music:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateBg = async () => {
    setIsGeneratingBg(true);
    try {
      const url = await generateBackground(bgPrompt);
      setBgUrl(url);
    } catch (error) {
      console.error('Failed to generate background:', error);
    } finally {
      setIsGeneratingBg(false);
    }
  };

  const handleGenerateSprites = async () => {
    setIsGeneratingSprites(true);
    try {
      const [ballUrl, tileUrl] = await Promise.all([
        generateSprite(ballPrompt),
        generateSprite(tilePrompt)
      ]);
      gameEngineRef.current?.setBallSprite(ballUrl);
      gameEngineRef.current?.setTileSprite(tileUrl);
    } catch (error) {
      console.error('Failed to generate sprites:', error);
    } finally {
      setIsGeneratingSprites(false);
    }
  };

  const handleTouch = (e: React.TouchEvent) => {
    if (gameState !== 'playing') return;
    const touchX = e.touches[0].clientX;
    if (touchX < window.innerWidth / 2) {
      gameEngineRef.current?.moveLeft();
    } else {
      gameEngineRef.current?.moveRight();
    }
  };

  return (
    <div className="relative w-full h-screen bg-[#050505] overflow-hidden font-sans text-white select-none" onTouchStart={handleTouch}>
      {/* Background Atmosphere */}
      <div className="absolute inset-0 pointer-events-none">
        {bgUrl ? (
          <img 
            src={bgUrl} 
            alt="Background" 
            className="w-full h-full object-cover opacity-40 mix-blend-screen"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,#1a0b2e_0%,transparent_70%)] opacity-50" />
        )}
        <div className="absolute bottom-0 w-full h-1/2 bg-gradient-to-t from-[#0a0502] to-transparent" />
      </div>

      <canvas
        ref={canvasRef}
        className="w-full h-full block"
      />

      {/* UI Overlay */}
      <div className="absolute inset-0 flex flex-col pointer-events-none overflow-y-auto scrollbar-hide">
        {/* Header Stats */}
        <div className="p-6 flex justify-between items-start w-full sticky top-0 z-50">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-[0.2em] text-cyan-400/70 font-mono">Score</span>
            <span className="text-4xl font-bold tracking-tighter text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.3)]">{score}</span>
            {currentMatch && (
              <div className="mt-2 flex items-center gap-2">
                <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                <span className="text-[10px] uppercase text-red-400 font-mono">Opponent: {opponentScore}</span>
              </div>
            )}
          </div>
          <div className="flex flex-col items-end">
            {!user ? (
              <button 
                onClick={signIn}
                className="pointer-events-auto flex items-center gap-2 bg-white/10 hover:bg-white/20 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
            ) : (
              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase tracking-[0.2em] text-fuchsia-400/70 font-mono">Best: {highScore}</span>
                <span className="text-xs font-medium text-white/60">{user.displayName}</span>
              </div>
            )}
          </div>
        </div>

        {/* Game Menus */}
        <AnimatePresence mode="wait">
          {gameState === 'menu' && (
            <motion.div
              key="menu"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.1 }}
              className="flex-1 flex flex-col items-center justify-start p-6 pt-20 pointer-events-auto"
            >
              <div className="text-center mb-12">
                <motion.h1 
                  className="text-7xl md:text-9xl font-black uppercase italic tracking-tighter leading-none mb-4"
                  style={{ WebkitTextStroke: '1px rgba(255,255,255,0.2)', color: 'transparent' }}
                >
                  NEON<br />
                  <span className="text-white not-italic drop-shadow-[0_0_20px_rgba(0,255,255,0.5)]">RHYTHM</span>
                </motion.h1>
                <p className="text-cyan-400/60 font-mono text-sm tracking-widest uppercase">Futuristic Beat Runner</p>
              </div>

              <div className="w-full max-w-md space-y-4 pb-20">
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-3 mb-2">
                    <Music className="w-4 h-4 text-fuchsia-400" />
                    <span className="text-xs uppercase tracking-widest font-bold text-white/50">Level Soundtrack</span>
                  </div>
                  <input
                    type="text"
                    value={musicPrompt}
                    onChange={(e) => setMusicPrompt(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-cyan-500/50 transition-colors"
                    placeholder="Describe your beat..."
                  />
                  <button
                    onClick={handleGenerateMusic}
                    disabled={isGenerating}
                    className="w-full py-3 bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 rounded-xl text-sm font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    {isGenerating ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4 fill-current" />
                    )}
                    {isGenerating ? 'Synthesizing...' : 'Generate New Beat'}
                  </button>
                </div>

                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-3 mb-2">
                    <ImageIcon className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs uppercase tracking-widest font-bold text-white/50">Visual Atmosphere</span>
                  </div>
                  <input
                    type="text"
                    value={bgPrompt}
                    onChange={(e) => setBgPrompt(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-cyan-500/50 transition-colors"
                    placeholder="Describe the environment..."
                  />
                  <button
                    onClick={handleGenerateBg}
                    disabled={isGeneratingBg}
                    className="w-full py-3 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 rounded-xl text-sm font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    {isGeneratingBg ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 fill-current" />
                    )}
                    {isGeneratingBg ? 'Visualizing...' : 'Generate Environment'}
                  </button>
                </div>

                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-3 mb-2">
                    <Box className="w-4 h-4 text-yellow-400" />
                    <span className="text-xs uppercase tracking-widest font-bold text-white/50">Object Customization</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] uppercase text-white/30 font-mono">Ball Style</label>
                      <input
                        type="text"
                        value={ballPrompt}
                        onChange={(e) => setBallPrompt(e.target.value)}
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-500/50 transition-colors"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] uppercase text-white/30 font-mono">Tile Style</label>
                      <input
                        type="text"
                        value={tilePrompt}
                        onChange={(e) => setTilePrompt(e.target.value)}
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-cyan-500/50 transition-colors"
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleGenerateSprites}
                    disabled={isGeneratingSprites}
                    className="w-full py-3 bg-yellow-600 hover:bg-yellow-500 disabled:opacity-50 rounded-xl text-sm font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    {isGeneratingSprites ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 fill-current" />
                    )}
                    {isGeneratingSprites ? 'Forging...' : 'Generate Sprites'}
                  </button>
                </div>

                <div className="flex gap-4">
                  <button
                    onClick={() => startGame()}
                    className="flex-1 group relative overflow-hidden py-5 bg-white text-black rounded-2xl font-black uppercase tracking-tighter text-2xl transition-transform active:scale-95"
                  >
                    <div className="absolute inset-0 bg-cyan-400 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
                    <span className="relative z-10 flex items-center justify-center gap-3">
                      <Play className="w-6 h-6 fill-current" />
                      Solo
                    </span>
                  </button>
                  <button
                    onClick={handleMatchmaking}
                    className="flex-1 group relative overflow-hidden py-5 bg-fuchsia-600 text-white rounded-2xl font-black uppercase tracking-tighter text-2xl transition-transform active:scale-95"
                  >
                    <div className="absolute inset-0 bg-fuchsia-400 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
                    <span className="relative z-10 flex items-center justify-center gap-3">
                      <Users className="w-6 h-6 fill-current" />
                      Versus
                    </span>
                  </button>
                </div>

                <button
                  onClick={() => setGameState('leaderboard')}
                  className="w-full py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold uppercase tracking-widest hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
                >
                  <Crown className="w-4 h-4 text-yellow-400" />
                  Global Leaderboard
                </button>
              </div>
            </motion.div>
          )}

          {gameState === 'matchmaking' && (
            <motion.div
              key="matchmaking"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col items-center justify-center p-6 pointer-events-auto"
            >
              <div className="text-center space-y-6">
                <div className="relative">
                  <div className="w-24 h-24 border-4 border-cyan-500/20 border-t-cyan-500 rounded-full animate-spin mx-auto" />
                  <Users className="absolute inset-0 m-auto w-8 h-8 text-cyan-500 animate-pulse" />
                </div>
                <h2 className="text-3xl font-black uppercase tracking-tighter">Searching for Opponent</h2>
                <p className="text-white/50 font-mono text-xs uppercase tracking-widest">Matching based on: {musicPrompt}</p>
                <button
                  onClick={() => setGameState('menu')}
                  className="px-8 py-3 bg-white/10 border border-white/10 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-white/20 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          )}

          {gameState === 'leaderboard' && (
            <motion.div
              key="leaderboard"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col items-center justify-start p-6 pt-24 pointer-events-auto"
            >
              <div className="w-full max-w-md bg-white/5 backdrop-blur-2xl border border-white/10 rounded-3xl p-8">
                <div className="flex items-center justify-between mb-8">
                  <button onClick={() => setGameState('menu')} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                    <ArrowLeft className="w-6 h-6" />
                  </button>
                  <h2 className="text-2xl font-black uppercase tracking-tighter">Hall of Fame</h2>
                  <div className="w-10" />
                </div>
                
                <div className="space-y-4">
                  {leaderboard.map((entry, i) => (
                    <div key={entry.id} className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/5">
                      <div className="flex items-center gap-4">
                        <span className={`text-lg font-black ${i < 3 ? 'text-yellow-400' : 'text-white/30'}`}>#{i + 1}</span>
                        <span className="font-bold tracking-tight">{entry.displayName}</span>
                      </div>
                      <span className="font-mono text-cyan-400 font-bold">{entry.score}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {gameState === 'gameOver' && (
            <motion.div
              key="gameOver"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col items-center justify-center p-6 pointer-events-auto bg-black/60 backdrop-blur-sm"
            >
              <div className="text-center mb-8">
                <h2 className="text-6xl font-black uppercase italic tracking-tighter text-red-500 mb-2">CRASHED</h2>
                <div className="flex items-center justify-center gap-4 text-white/50 font-mono text-sm uppercase tracking-widest">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4" />
                    <span>Score: {score}</span>
                  </div>
                </div>
              </div>

              <div className="flex gap-4 w-full max-w-xs">
                <button
                  onClick={startGame}
                  className="flex-1 py-4 bg-white text-black rounded-xl font-bold uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-cyan-400 transition-colors"
                >
                  <RotateCcw className="w-5 h-5" />
                  Retry
                </button>
                <button
                  onClick={() => setGameState('menu')}
                  className="flex-1 py-4 bg-white/10 hover:bg-white/20 border border-white/10 rounded-xl font-bold uppercase tracking-widest transition-colors"
                >
                  Menu
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Controls Hint */}
        {gameState === 'playing' && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-auto p-8 flex justify-center gap-12 text-white/20 font-mono text-[10px] uppercase tracking-[0.3em]"
          >
            <div className="flex flex-col items-center gap-2">
              <div className="w-8 h-8 border border-white/10 rounded flex items-center justify-center">A</div>
              <span>Left</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <div className="w-8 h-8 border border-white/10 rounded flex items-center justify-center">D</div>
              <span>Right</span>
            </div>
          </motion.div>
        )}
      </div>

      {/* Hidden Audio Element */}
      <audio ref={audioRef} src={audioUrl || undefined} loop />
      
      {/* Visual Accents */}
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-cyan-500 to-transparent opacity-30" />
      <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-fuchsia-500 to-transparent opacity-30" />
    </div>
  );
}
