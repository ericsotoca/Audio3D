/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, 
  Square, 
  Volume2, 
  VolumeX, 
  RotateCw, 
  RotateCcw, 
  HelpCircle, 
  Check, 
  ArrowUp, 
  ArrowDown, 
  ArrowLeft, 
  ArrowRight, 
  Activity, 
  Maximize2, 
  Zap, 
  Ear,
  Rotate3d,
  Sparkles
} from 'lucide-react';
import { AudioSystem, SoundType, SpatialPosition } from './utils/audioSystem';

export default function App() {
  const audioSystemRef = useRef<AudioSystem | null>(null);
  
  // State for synchronization with the Audio Engine
  const [isPlaying, setIsPlaying] = useState(false);
  const [soundType, setSoundType] = useState<SoundType>('pink_noise');
  const [volume, setVolume] = useState(0.5);
  const [position, setPosition] = useState<SpatialPosition>({ x: 0, y: 0, z: -0.5 });
  
  // Key pressed states for visual D-Pad
  const [keysPressed, setKeysPressed] = useState({
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    Space: false
  });

  // Autopilot Orbiting state
  const [isOrbiting, setIsOrbiting] = useState(false);
  const [orbitType, setOrbitType] = useState<'circle' | 'infinity' | 'updown'>('circle');
  const [orbitSpeed, setOrbitSpeed] = useState(1); // multiplier
  const orbitAngleRef = useRef(0);

  // Audio Test State
  const [activeTestChannel, setActiveTestChannel] = useState<'none' | 'left' | 'right'>('none');

  // Canvas Refs for Waveform Visualizers
  const canvasLeftRef = useRef<HTMLCanvasElement>(null);
  const canvasRightRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Initialize Audio System once on mount
  useEffect(() => {
    const system = new AudioSystem();
    audioSystemRef.current = system;
    setPosition(system.getTargetPosition());

    return () => {
      system.setPlaying(false);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // Sync volume changes
  useEffect(() => {
    if (audioSystemRef.current) {
      audioSystemRef.current.setVolume(volume);
    }
  }, [volume]);

  // Handle keyboard event listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Prevent scrolling with arrows/space inside the app frame
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }

      const keyName = e.key === ' ' ? 'Space' : e.key;
      if (keyName in keysPressed) {
        setKeysPressed(prev => ({ ...prev, [keyName]: true }));
      }

      if (!audioSystemRef.current) return;

      // Handle position jumping / steering
      const step = 0.5;
      const current = audioSystemRef.current.getTargetPosition();
      let newX = current.x;
      let newY = current.y;

      if (e.key === 'ArrowUp') {
        newY = Math.min(3, current.y + step);
        setIsOrbiting(false); // disable orbit when manually steering
      } else if (e.key === 'ArrowDown') {
        newY = Math.max(-3, current.y - step);
        setIsOrbiting(false);
      } else if (e.key === 'ArrowLeft') {
        newX = Math.max(-3, current.x - step);
        setIsOrbiting(false);
      } else if (e.key === 'ArrowRight') {
        newX = Math.min(3, current.x + step);
        setIsOrbiting(false);
      } else if (e.key === ' ') {
        // Spacebar toggles Play/Pause
        handleTogglePlay();
        return;
      } else {
        return;
      }

      updatePosition(newX, newY, current.z);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const keyName = e.key === ' ' ? 'Space' : e.key;
      if (keyName in keysPressed) {
        setKeysPressed(prev => ({ ...prev, [keyName]: false }));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [keysPressed, isPlaying, soundType, isOrbiting]);

  // Orbit loop & Visualizer rendering
  useEffect(() => {
    const system = audioSystemRef.current;
    
    const drawWaveform = (
      analyser: AnalyserNode | null, 
      canvas: HTMLCanvasElement | null, 
      color: string
    ) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (!analyser || !isPlaying) {
        // Draw idle line
        ctx.beginPath();
        ctx.strokeStyle = '#334155'; // border-slate-700
        ctx.lineWidth = 2;
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        return;
      }

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyser.getByteTimeDomainData(dataArray);

      // Render glowing waveforms
      ctx.beginPath();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = color;
      
      // Shadow glow effect
      ctx.shadowBlur = 6;
      ctx.shadowColor = color;

      const sliceWidth = width / bufferLength;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * height) / 2;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }

        x += sliceWidth;
      }

      ctx.lineTo(width, height / 2);
      ctx.stroke();
      
      // Reset shadows
      ctx.shadowBlur = 0;
    };

    const updateLoop = () => {
      if (audioSystemRef.current) {
        // 1. Process Auto-Orbit movement
        if (isOrbiting && isPlaying) {
          orbitAngleRef.current += 0.02 * orbitSpeed;
          const radius = 2.5;
          let newX = 0;
          let newY = 0;
          
          if (orbitType === 'circle') {
            newX = Math.sin(orbitAngleRef.current) * radius;
            newY = Math.cos(orbitAngleRef.current) * radius;
          } else if (orbitType === 'infinity') {
            newX = Math.sin(orbitAngleRef.current) * radius;
            newY = Math.sin(orbitAngleRef.current * 2) * radius * 0.6;
          } else if (orbitType === 'updown') {
            newX = 0;
            newY = Math.sin(orbitAngleRef.current) * radius;
          }

          // Audio system updates smoothly using linear ramps
          audioSystemRef.current.updatePannerPosition(newX, newY, -0.5, 0.05);
          setPosition({ x: newX, y: newY, z: -0.5 });
        }

        // 2. Render Left and Right visualizers
        drawWaveform(audioSystemRef.current.analyserLeft, canvasLeftRef.current, '#22d3ee'); // cyan-400
        drawWaveform(audioSystemRef.current.analyserRight, canvasRightRef.current, '#3b82f6'); // blue-500
      }

      animationFrameRef.current = requestAnimationFrame(updateLoop);
    };

    animationFrameRef.current = requestAnimationFrame(updateLoop);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isPlaying, isOrbiting, orbitType, orbitSpeed]);

  // Utility to update position in audio engine + local UI state
  const updatePosition = (x: number, y: number, z: number, duration = 0.2) => {
    if (audioSystemRef.current) {
      audioSystemRef.current.updatePannerPosition(x, y, z, duration);
      setPosition({ x, y, z });
    }
  };

  const handleTogglePlay = async () => {
    if (!audioSystemRef.current) return;
    const nextState = !isPlaying;
    
    if (nextState) {
      // Prompt AudioContext initiation
      const active = await audioSystemRef.current.resumeContext();
      if (active) {
        audioSystemRef.current.setPlaying(true);
        setIsPlaying(true);
      }
    } else {
      audioSystemRef.current.setPlaying(false);
      setIsPlaying(false);
    }
  };

  const handleSoundTypeChange = (type: SoundType) => {
    setSoundType(type);
    if (audioSystemRef.current) {
      audioSystemRef.current.setSoundType(type);
    }
  };

  const handleResetPosition = () => {
    setIsOrbiting(false);
    updatePosition(0, 0, -0.5, 0.3);
  };

  const jumpToCardinal = (dir: 'up' | 'down' | 'left' | 'right') => {
    setIsOrbiting(false);
    switch (dir) {
      case 'up': updatePosition(0, 3, -0.5, 0.3); break;
      case 'down': updatePosition(0, -3, -0.5, 0.3); break;
      case 'left': updatePosition(-3, 0, -0.5, 0.3); break;
      case 'right': updatePosition(3, 0, -0.5, 0.3); break;
    }
  };

  // Triggers left or right sweep sound to verify stereo positioning
  const handleStereoTest = async () => {
    if (!audioSystemRef.current) return;
    await audioSystemRef.current.resumeContext();

    // Temporarily halt running loop if any
    const wasPlaying = isPlaying;
    if (wasPlaying) {
      audioSystemRef.current.setPlaying(false);
      setIsPlaying(false);
    }

    // Quick channel verification sound
    const runTest = async () => {
      // 1. Position Left
      updatePosition(-3, 0, -0.5, 0);
      setActiveTestChannel('left');
      audioSystemRef.current!.setSoundType('pulsed_synth');
      audioSystemRef.current!.setPlaying(true);
      
      await new Promise(resolve => setTimeout(resolve, 900));
      
      // 2. Position Right
      updatePosition(3, 0, -0.5, 0);
      setActiveTestChannel('right');
      
      await new Promise(resolve => setTimeout(resolve, 900));
      
      // Cleanup
      audioSystemRef.current!.setPlaying(false);
      setActiveTestChannel('none');
      updatePosition(0, 0, -0.5, 0.2);
      audioSystemRef.current!.setSoundType(soundType);
      
      // Resume if was playing
      if (wasPlaying) {
        audioSystemRef.current!.setPlaying(true);
        setIsPlaying(true);
      }
    };

    runTest();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between font-sans antialiased overflow-x-hidden selection:bg-cyan-500/35">
      
      {/* Top Banner & Header */}
      <header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur-md sticky top-0 z-50 py-4 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Rotate3d className="w-6 h-6 text-slate-950 animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                Audio Spatialisé 3D
                <span className="text-xs font-normal text-cyan-400 bg-cyan-950/60 border border-cyan-800/40 px-2 py-0.5 rounded-full">
                  Binaural
                </span>
              </h1>
              <p className="text-xs text-slate-400">Positionnement sonore 360° en temps réel</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick stereo verification */}
            <button
              onClick={handleStereoTest}
              disabled={activeTestChannel !== 'none'}
              className="flex items-center gap-2 text-xs font-medium px-3.5 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 hover:bg-slate-900 active:bg-slate-900/50 transition-all disabled:opacity-50 text-slate-300"
            >
              <Ear className="w-4 h-4 text-cyan-400" />
              Test Gauche/Droite
            </button>

            {/* Wear Headphones Reminder */}
            <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-lg px-3.5 py-1.5 text-xs text-slate-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
              </span>
              <span>Casque Recommandé 🎧</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <main className="max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Control Column (7 cols on desktop) */}
        <div className="lg:col-span-7 flex flex-col gap-6 w-full">
          
          {/* Spatial Acoustic Stage (The Virtual Head Grid) */}
          <section className="bg-slate-900/40 border border-slate-900/90 rounded-2xl p-6 relative overflow-hidden flex flex-col items-center justify-center">
            
            {/* Ambient Background Grid lines */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#0f172a_1px,transparent_1px),linear-gradient(to_bottom,#0f172a_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-70 pointer-events-none" />
            
            <div className="w-full flex justify-between items-center mb-4 z-10">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-semibold tracking-wider uppercase text-slate-400">Scène Acoustique 2D</span>
              </div>
              <div className="text-xs font-mono text-cyan-400 bg-cyan-950/30 px-2 py-0.5 rounded border border-cyan-900/40">
                X: {position.x.toFixed(2)} | Y: {position.y.toFixed(2)}
              </div>
            </div>

            {/* Visual sound stage area */}
            <div 
              id="acoustic-grid"
              className="w-full aspect-square max-h-[380px] bg-slate-950/80 border border-slate-900 rounded-xl relative flex items-center justify-center overflow-hidden cursor-crosshair shadow-inner"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const clickY = e.clientY - rect.top;
                
                // Map click coordinates (0 to width/height) to sound coords (-3 to +3)
                // Note: Y coordinates are inverted (0 at top, height at bottom)
                const computedX = ((clickX / rect.width) * 6) - 3;
                const computedY = -(((clickY / rect.height) * 6) - 3);
                
                setIsOrbiting(false);
                updatePosition(computedX, computedY, -0.5, 0.4);
              }}
            >
              
              {/* Center Axes Indicators */}
              <div className="absolute w-full h-[1px] bg-slate-900 pointer-events-none" />
              <div className="absolute h-full w-[1px] bg-slate-900 pointer-events-none" />
              <div className="absolute w-12 h-12 rounded-full border border-dashed border-slate-800/40 pointer-events-none" />
              <div className="absolute w-36 h-36 rounded-full border border-dashed border-slate-800/20 pointer-events-none" />
              <div className="absolute w-64 h-64 rounded-full border border-dashed border-slate-800/10 pointer-events-none" />

              {/* Left / Right & Up / Down Guides */}
              <div className="absolute left-3 text-[10px] font-mono text-slate-600 uppercase pointer-events-none">Gauche (-)</div>
              <div className="absolute right-3 text-[10px] font-mono text-slate-600 uppercase pointer-events-none">Droite (+)</div>
              <div className="absolute top-3 text-[10px] font-mono text-slate-600 uppercase pointer-events-none">Haut (+)</div>
              <div className="absolute bottom-3 text-[10px] font-mono text-slate-600 uppercase pointer-events-none">Bas (-)</div>

              {/* Real-time Ear Analyser Waveform Containers */}
              {/* Left Ear Canvas */}
              <div className="absolute left-[calc(50%-100px)] top-[calc(50%-30px)] flex flex-col items-center pointer-events-none z-10">
                <canvas 
                  ref={canvasLeftRef} 
                  width={60} 
                  height={30} 
                  className="w-[60px] h-[30px] rounded opacity-85" 
                />
                <span className="text-[8px] font-mono text-cyan-500/80 uppercase tracking-widest mt-0.5">L-Ear</span>
              </div>

              {/* Right Ear Canvas */}
              <div className="absolute right-[calc(50%-100px)] top-[calc(50%-30px)] flex flex-col items-center pointer-events-none z-10">
                <canvas 
                  ref={canvasRightRef} 
                  width={60} 
                  height={30} 
                  className="w-[60px] h-[30px] rounded opacity-85" 
                />
                <span className="text-[8px] font-mono text-blue-500/80 uppercase tracking-widest mt-0.5">R-Ear</span>
              </div>

              {/* Center Human Avatar (Listener Head with Headphones) */}
              <div className="relative pointer-events-none flex items-center justify-center">
                
                {/* Visual Stereo pulse wave from center */}
                {isPlaying && (
                  <div className="absolute w-20 h-20 bg-cyan-500/5 rounded-full animate-ping pointer-events-none" />
                )}

                {/* Head SVG Graphic */}
                <svg width="100" height="100" viewBox="0 0 100 100" className="text-slate-800 relative z-20">
                  {/* Left Headphone Ear */}
                  <rect x="18" y="32" width="10" height="30" rx="4" fill="#1e293b" stroke="#334155" strokeWidth="2" />
                  <rect x="23" y="40" width="3" height="14" fill="#06b6d4" className={isPlaying ? "animate-pulse" : ""} />
                  
                  {/* Right Headphone Ear */}
                  <rect x="72" y="32" width="10" height="30" rx="4" fill="#1e293b" stroke="#334155" strokeWidth="2" />
                  <rect x="74" y="40" width="3" height="14" fill="#3b82f6" className={isPlaying ? "animate-pulse" : ""} />
                  
                  {/* Headphone Arch Bridge */}
                  <path d="M 23 35 A 27 27 0 0 1 77 35" fill="none" stroke="#475569" strokeWidth="4" />
                  
                  {/* Head / Ears */}
                  <circle cx="50" cy="48" r="21" fill="#0f172a" stroke="#1e293b" strokeWidth="3" />
                  
                  {/* Nose pointing forward (Up on screen) */}
                  <path d="M 48 26 L 50 18 L 52 26 Z" fill="#1e293b" />
                  
                  {/* Inner details for a futuristic look */}
                  <circle cx="50" cy="48" r="6" fill="#111827" stroke="#334155" strokeWidth="1" />
                </svg>

                {/* Stereo test visual alerts */}
                {activeTestChannel === 'left' && (
                  <div className="absolute -left-12 top-2 bg-cyan-950 border border-cyan-500/40 text-cyan-400 font-mono text-[10px] px-2 py-0.5 rounded animate-bounce">
                    TEST GAUC.
                  </div>
                )}
                {activeTestChannel === 'right' && (
                  <div className="absolute -right-12 top-2 bg-blue-950 border border-blue-500/40 text-blue-400 font-mono text-[10px] px-2 py-0.5 rounded animate-bounce">
                    TEST DROIT
                  </div>
                )}
              </div>

              {/* Sound Ripples from Active Source Point (only when playing) */}
              {isPlaying && (
                <div 
                  className="absolute pointer-events-none border border-cyan-500/20 rounded-full animate-ping"
                  style={{
                    width: '70px',
                    height: '70px',
                    left: `calc(${((position.x + 3) / 6) * 100}% - 35px)`,
                    top: `calc(${((-(position.y) + 3) / 6) * 100}% - 35px)`,
                    animationDuration: '1.8s'
                  }}
                />
              )}

              {/* Draggable/Animated Sound Source Orb */}
              <motion.div 
                className="absolute w-8 h-8 pointer-events-none flex items-center justify-center z-30"
                style={{
                  left: `calc(${((position.x + 3) / 6) * 100}% - 16px)`,
                  top: `calc(${((-(position.y) + 3) / 6) * 100}% - 16px)`,
                }}
                layout
                transition={{
                  type: "spring",
                  stiffness: 140,
                  damping: 18
                }}
              >
                {/* Outer Glow Circle */}
                <div className={`absolute inset-0 rounded-full ${isPlaying ? "bg-cyan-500/25 animate-ping" : "bg-slate-700/20"} pointer-events-none`} />
                
                {/* Active Indicator Sphere */}
                <div className={`w-5 h-5 rounded-full ${isPlaying ? "bg-gradient-to-tr from-cyan-400 to-blue-500 shadow-lg shadow-cyan-500/50" : "bg-slate-700 border-2 border-slate-500"} flex items-center justify-center relative`}>
                  {/* Speaker wave dot inside */}
                  <div className="w-1.5 h-1.5 bg-white rounded-full" />
                </div>

                {/* Micro coordinates label popping up */}
                <div className="absolute top-6 bg-slate-900/90 border border-slate-800 text-[9px] font-mono text-slate-300 px-1 py-0.5 rounded shadow whitespace-nowrap">
                  {position.x.toFixed(1)}, {position.y.toFixed(1)}
                </div>
              </motion.div>

            </div>

            {/* Quick Helper to jump to specific points */}
            <div className="mt-4 flex gap-2 z-10 w-full flex-wrap justify-center">
              <button 
                onClick={() => jumpToCardinal('left')}
                className="text-xs bg-slate-950/60 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 px-3 py-1 rounded-lg transition-all"
              >
                Gauche Max
              </button>
              <button 
                onClick={() => jumpToCardinal('up')}
                className="text-xs bg-slate-950/60 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 px-3 py-1 rounded-lg transition-all"
              >
                Haut Max
              </button>
              <button 
                onClick={() => handleResetPosition()}
                className="text-xs bg-slate-950/80 hover:bg-slate-900 border border-cyan-500/20 hover:border-cyan-500/50 text-cyan-400 px-3 py-1 rounded-lg transition-all font-medium"
              >
                Centrer
              </button>
              <button 
                onClick={() => jumpToCardinal('down')}
                className="text-xs bg-slate-950/60 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 px-3 py-1 rounded-lg transition-all"
              >
                Bas Max
              </button>
              <button 
                onClick={() => jumpToCardinal('right')}
                className="text-xs bg-slate-950/60 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 px-3 py-1 rounded-lg transition-all"
              >
                Droite Max
              </button>
            </div>
          </section>

          {/* On-Screen Keyboard Arrow D-Pad */}
          <section className="bg-slate-900/40 border border-slate-900/95 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-2">
                <Zap className="w-4 h-4 text-cyan-400" />
                Contrôle par Clavier & Flèches
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Utilisez les <span className="text-cyan-400 font-semibold font-mono">touches fléchées</span> de votre clavier physique pour piloter le son en continu.
                Ou utilisez le <span className="text-cyan-400 font-semibold font-mono">D-Pad tactile</span> ci-contre pour sauter instantanément à gauche, droite, en haut ou en bas.
              </p>
              
              <div className="mt-4 flex items-center gap-1.5">
                <kbd className="px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300">↑</kbd>
                <kbd className="px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300">↓</kbd>
                <kbd className="px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300">←</kbd>
                <kbd className="px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300">→</kbd>
                <span className="text-xs text-slate-500 ml-2">Pilotez le son avec vos doigts ou votre clavier</span>
              </div>
            </div>

            {/* Visual D-Pad Buttons Group */}
            <div className="flex flex-col items-center justify-center gap-1 p-2 bg-slate-950/60 rounded-2xl border border-slate-900 w-full max-w-[170px] aspect-square">
              {/* Row 1: Up */}
              <button
                onMouseDown={() => { jumpToCardinal('up'); }}
                className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all duration-100 cursor-pointer ${
                  keysPressed.ArrowUp 
                    ? "bg-cyan-500 border-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/40 scale-95" 
                    : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-850 active:scale-95"
                }`}
                title="Déplacer le son vers le Haut"
              >
                <ArrowUp className="w-5 h-5" />
              </button>

              {/* Row 2: Left, Reset, Right */}
              <div className="flex gap-1 w-full justify-center">
                <button
                  onMouseDown={() => { jumpToCardinal('left'); }}
                  className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all duration-100 cursor-pointer ${
                    keysPressed.ArrowLeft 
                      ? "bg-cyan-500 border-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/40 scale-95" 
                      : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-850 active:scale-95"
                  }`}
                  title="Déplacer le son vers la Gauche"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                {/* Recenter Button inside the D-Pad */}
                <button
                  onClick={() => handleResetPosition()}
                  className="w-11 h-11 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/30 text-slate-400 hover:text-cyan-400 flex items-center justify-center text-xs font-semibold uppercase tracking-wider active:scale-95 transition-all"
                  title="Réinitialiser au Centre"
                >
                  RST
                </button>

                <button
                  onMouseDown={() => { jumpToCardinal('right'); }}
                  className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all duration-100 cursor-pointer ${
                    keysPressed.ArrowRight 
                      ? "bg-cyan-500 border-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/40 scale-95" 
                      : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-850 active:scale-95"
                  }`}
                  title="Déplacer le son vers la Droite"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>

              {/* Row 3: Down */}
              <button
                onMouseDown={() => { jumpToCardinal('down'); }}
                className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all duration-100 cursor-pointer ${
                  keysPressed.ArrowDown 
                    ? "bg-cyan-500 border-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/40 scale-95" 
                    : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-850 active:scale-95"
                }`}
                title="Déplacer le son vers le Bas"
              >
                <ArrowDown className="w-5 h-5" />
              </button>
            </div>
          </section>

        </div>

        {/* Right Dashboard Settings Column (5 cols on desktop) */}
        <div className="lg:col-span-5 flex flex-col gap-6 w-full">
          
          {/* Main Playback / Power Controller */}
          <section className="bg-slate-900/40 border border-slate-900/90 rounded-2xl p-6 flex flex-col gap-5">
            <h3 className="text-sm font-semibold text-white tracking-wide uppercase flex items-center gap-2">
              <Activity className="w-4.5 h-4.5 text-cyan-400" />
              Contrôleur de Lecture
            </h3>

            {/* Play Button & Volume */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
              <button
                onClick={handleTogglePlay}
                className={`flex-1 flex items-center justify-center gap-2.5 py-4 px-6 rounded-xl font-bold text-sm tracking-wide transition-all shadow-lg cursor-pointer ${
                  isPlaying 
                    ? "bg-red-500/15 border border-red-500/40 text-red-400 hover:bg-red-500/20 active:scale-98" 
                    : "bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 shadow-cyan-500/10 active:scale-98"
                }`}
              >
                {isPlaying ? (
                  <>
                    <Square className="w-5 h-5 fill-current" />
                    <span>ARRÊTER LE SON</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-current animate-pulse" />
                    <span>DÉMARRER L'AUDIO</span>
                  </>
                )}
              </button>

              {/* Master Volume Controls */}
              <div className="flex items-center gap-3 bg-slate-950 border border-slate-900 rounded-xl px-4 py-3 sm:w-2/5">
                <button 
                  onClick={() => setVolume(v => (v === 0 ? 0.5 : 0))}
                  className="text-slate-400 hover:text-white transition-colors"
                >
                  {volume === 0 ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5 text-cyan-400" />}
                </button>
                <div className="flex-1 flex flex-col gap-1">
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>Vol</span>
                    <span>{Math.round(volume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    onChange={(e) => setVolume(parseFloat(e.target.value))}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                </div>
              </div>
            </div>

            {/* Warning if state is suspended */}
            {!isPlaying && (
              <p className="text-[11px] text-amber-500/85 bg-amber-500/5 border border-amber-500/10 rounded-lg p-2.5 leading-relaxed flex items-start gap-2">
                <span className="font-bold text-xs mt-0.5">⚠️</span>
                <span>
                  Pour démarrer, cliquez sur le bouton ci-dessus. L'activation initiale de l'audio du navigateur requiert impérativement un clic utilisateur.
                </span>
              </p>
            )}
          </section>

          {/* Sound Type Selection */}
          <section className="bg-slate-900/40 border border-slate-900/90 rounded-2xl p-6 flex flex-col gap-4">
            <h3 className="text-sm font-semibold text-white tracking-wide uppercase flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-cyan-400" />
              1. Choix du Signal Sonore
            </h3>
            
            <div className="grid grid-cols-1 gap-2.5">
              
              {/* Pink Noise */}
              <button
                onClick={() => handleSoundTypeChange('pink_noise')}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-4 cursor-pointer ${
                  soundType === 'pink_noise'
                    ? "bg-cyan-950/40 border-cyan-500 text-white shadow shadow-cyan-500/10"
                    : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                }`}
              >
                <div className="flex-1">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    Bruit Rose (Pink Noise)
                    <span className="text-[9px] bg-cyan-950/80 border border-cyan-800/40 text-cyan-400 px-1.5 py-0.2 rounded">
                      Idéal
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    Excellent pour la localisation 3D verticale et horizontale. Son équilibré simulant une chute d'eau.
                  </p>
                </div>
                {soundType === 'pink_noise' && <Check className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />}
              </button>

              {/* White Noise */}
              <button
                onClick={() => handleSoundTypeChange('white_noise')}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-4 cursor-pointer ${
                  soundType === 'white_noise'
                    ? "bg-cyan-950/40 border-cyan-500 text-white shadow"
                    : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                }`}
              >
                <div className="flex-1">
                  <div className="text-xs font-bold">Bruit Blanc (White Noise)</div>
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    Énergie identique sur toutes les fréquences. Sifflement riche facilitant le travail de localisation spatialisé.
                  </p>
                </div>
                {soundType === 'white_noise' && <Check className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />}
              </button>

              {/* Pulsed Synth */}
              <button
                onClick={() => handleSoundTypeChange('pulsed_synth')}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-4 cursor-pointer ${
                  soundType === 'pulsed_synth'
                    ? "bg-cyan-950/40 border-cyan-500 text-white shadow"
                    : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                }`}
              >
                <div className="flex-1">
                  <div className="text-xs font-bold">Arpèges de Synthé Rythmique</div>
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    Notes courtes et mélodieuses. Les attaques rapides de notes sont d'excellents indices spatiaux pour le cerveau.
                  </p>
                </div>
                {soundType === 'pulsed_synth' && <Check className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />}
              </button>

              {/* Raindrops */}
              <button
                onClick={() => handleSoundTypeChange('raindrops')}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-4 cursor-pointer ${
                  soundType === 'raindrops'
                    ? "bg-cyan-950/40 border-cyan-500 text-white shadow"
                    : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                }`}
              >
                <div className="flex-1">
                  <div className="text-xs font-bold">Averse de Pluie Organique</div>
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    Immersion relaxante. Simule des gouttes tombant de manière aléatoire tout autour du point choisi.
                  </p>
                </div>
                {soundType === 'raindrops' && <Check className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />}
              </button>

              {/* Sine Wave */}
              <button
                onClick={() => handleSoundTypeChange('sine_wave')}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-4 cursor-pointer ${
                  soundType === 'sine_wave'
                    ? "bg-cyan-950/40 border-cyan-500 text-white shadow"
                    : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                }`}
              >
                <div className="flex-1">
                  <div className="text-xs font-bold">Fréquence Fixe (Onde Sinusoïdale)</div>
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    Un ton pur. Idéal pour observer qu'un son simple sans transitoires est très difficile à situer en hauteur !
                  </p>
                </div>
                {soundType === 'sine_wave' && <Check className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />}
              </button>

            </div>
          </section>

          {/* Autopilot Orbit Mode */}
          <section className="bg-slate-900/40 border border-slate-900/90 rounded-2xl p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white tracking-wide uppercase flex items-center gap-2">
                <RotateCw className="w-4.5 h-4.5 text-cyan-400" />
                2. Orbite Automatique (Autopilote)
              </h3>
              
              {/* Toggle switch */}
              <button
                onClick={() => {
                  const state = !isOrbiting;
                  setIsOrbiting(state);
                  if (state && !isPlaying) {
                    handleTogglePlay();
                  }
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  isOrbiting ? "bg-cyan-500" : "bg-slate-800"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                    isOrbiting ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {isOrbiting && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="flex flex-col gap-4 pt-2 border-t border-slate-900"
              >
                {/* Orbit Trajectory Type */}
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-mono text-slate-500 uppercase">Trajectoire 3D</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={() => setOrbitType('circle')}
                      className={`text-xs px-2.5 py-1.5 rounded-lg border text-center transition-all ${
                        orbitType === 'circle' 
                          ? "bg-cyan-950/40 border-cyan-500/40 text-cyan-400 font-medium" 
                          : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                      }`}
                    >
                      Cercle 360°
                    </button>
                    <button
                      onClick={() => setOrbitType('infinity')}
                      className={`text-xs px-2.5 py-1.5 rounded-lg border text-center transition-all ${
                        orbitType === 'infinity' 
                          ? "bg-cyan-950/40 border-cyan-500/40 text-cyan-400 font-medium" 
                          : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                      }`}
                    >
                      Infini (∞)
                    </button>
                    <button
                      onClick={() => setOrbitType('updown')}
                      className={`text-xs px-2.5 py-1.5 rounded-lg border text-center transition-all ${
                        orbitType === 'updown' 
                          ? "bg-cyan-950/40 border-cyan-500/40 text-cyan-400 font-medium" 
                          : "bg-slate-950/60 border-slate-900 text-slate-400 hover:border-slate-800 hover:text-slate-300"
                      }`}
                    >
                      Haut-Bas
                    </button>
                  </div>
                </div>

                {/* Orbit Speed Slider */}
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-[11px] font-mono text-slate-500">
                    <span>Vitesse d'orbite</span>
                    <span>{orbitSpeed.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="3.0"
                    step="0.1"
                    value={orbitSpeed}
                    onChange={(e) => setOrbitSpeed(parseFloat(e.target.value))}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                </div>
              </motion.div>
            )}
          </section>

          {/* Quick Educational Info Box */}
          <section className="bg-slate-900/20 border border-slate-900/60 rounded-2xl p-6 flex flex-col gap-3">
            <h4 className="text-xs font-semibold text-white tracking-wide uppercase flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-cyan-400" />
              Comment fonctionne le son spatial 3D ?
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pour situer un son en hauteur (<span className="text-white">haut/bas</span>) ou en profondeur, l'oreille humaine n'utilise pas seulement la différence de volume entre gauche et droite.
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Le pavillon de l'oreille filtre de manière infime certaines fréquences selon l'incidence du son. C'est ce qu'on appelle la <strong>HRTF</strong> (Head-Related Transfer Function). Notre algorithme simule mathématiquement ce filtrage acoustique pour tromper votre cerveau et créer l'illusion du 3D bionique !
            </p>
          </section>

        </div>

      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 py-6 px-6 bg-slate-950 text-center">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>Conçu pour l'analyse acoustique binaurale en temps réel.</p>
          <p className="font-mono">Web Audio API HRTF Spatializer • 2026</p>
        </div>
      </footer>

    </div>
  );
}
