/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SoundType = 'pink_noise' | 'white_noise' | 'pulsed_synth' | 'raindrops' | 'sine_wave';

export interface SpatialPosition {
  x: number; // Gauche (-3) à Droite (+3)
  y: number; // Bas (-3) à Haut (+3)
  z: number; // Arrière (+0.5) à Avant (-2.0)
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private panner: PannerNode | null = null;
  private gainNode: GainNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  public analyserLeft: AnalyserNode | null = null;
  public analyserRight: AnalyserNode | null = null;

  // Sound source references
  private activeBufferSource: AudioBufferSourceNode | null = null;
  private rainBackgroundSource: AudioBufferSourceNode | null = null;
  private activeSineSource: OscillatorNode | null = null;
  private synthInterval: number | null = null;
  private rainInterval: number | null = null;

  private currentType: SoundType = 'pink_noise';
  private isPlaying: boolean = false;
  private volume: number = 0.5;

  private targetPos: SpatialPosition = { x: 0, y: 0, z: -0.5 };

  // Buffers cached for performance
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private rainBackgroundBuffer: AudioBuffer | null = null;

  constructor() {
    // Initialized on first interaction
  }

  /**
   * Initializes the Audio Context and nodes
   */
  public init() {
    if (this.ctx) return;

    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    this.ctx = new AudioContextClass();

    // Create Nodes
    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.setValueAtTime(this.volume, this.ctx.currentTime);

    this.panner = this.ctx.createPanner();
    this.panner.panningModel = 'HRTF';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 1;
    this.panner.maxDistance = 1000;
    this.panner.rolloffFactor = 1;

    // Set initial position
    this.updatePannerPosition(this.targetPos.x, this.targetPos.y, this.targetPos.z, 0);

    // Setup Analysers
    this.splitter = this.ctx.createChannelSplitter(2);
    this.analyserLeft = this.ctx.createAnalyser();
    this.analyserRight = this.ctx.createAnalyser();
    this.analyserLeft.fftSize = 128;
    this.analyserRight.fftSize = 128;

    // Routing: Source -> Panner -> Gain -> Destination
    //         Gain -> Splitter -> Analysers
    this.panner.connect(this.gainNode);
    this.gainNode.connect(this.ctx.destination);

    this.gainNode.connect(this.splitter);
    this.splitter.connect(this.analyserLeft, 0);
    this.splitter.connect(this.analyserRight, 1);

    // Warm up the buffers
    this.getPinkNoiseBuffer();
    this.getWhiteNoiseBuffer();
    this.getRainBackgroundBuffer();
  }

  /**
   * Triggers audio context resume if suspended (needed for browser autoplays)
   */
  public async resumeContext(): Promise<boolean> {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return !!this.ctx && this.ctx.state === 'running';
  }

  /**
   * Play/Stop Sound
   */
  public setPlaying(play: boolean) {
    if (play === this.isPlaying) return;
    this.isPlaying = play;

    if (play) {
      this.resumeContext().then((success) => {
        if (success) {
          this.startSoundEngine();
        } else {
          this.isPlaying = false;
        }
      });
    } else {
      this.stopSoundEngine();
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  /**
   * Set Sound Type
   */
  public setSoundType(type: SoundType) {
    if (type === this.currentType) return;
    const wasPlaying = this.isPlaying;
    
    if (wasPlaying) {
      this.stopSoundEngine();
    }
    
    this.currentType = type;
    
    if (wasPlaying) {
      this.startSoundEngine();
    }
  }

  public getSoundType(): SoundType {
    return this.currentType;
  }

  /**
   * Set Volume (0.0 to 1.0)
   */
  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  /**
   * Set Panner Target Position with native AudioParam smoothing
   */
  public updatePannerPosition(x: number, y: number, z: number, duration = 0.2) {
    this.targetPos = { x, y, z };

    if (this.ctx && this.panner) {
      const now = this.ctx.currentTime;
      if (duration === 0) {
        this.panner.positionX.setValueAtTime(x, now);
        this.panner.positionY.setValueAtTime(y, now);
        this.panner.positionZ.setValueAtTime(z, now);
      } else {
        // Schedule a smooth linear glide to avoid audio clicks
        this.panner.positionX.setValueAtTime(this.panner.positionX.value, now);
        this.panner.positionY.setValueAtTime(this.panner.positionY.value, now);
        this.panner.positionZ.setValueAtTime(this.panner.positionZ.value, now);

        this.panner.positionX.linearRampToValueAtTime(x, now + duration);
        this.panner.positionY.linearRampToValueAtTime(y, now + duration);
        this.panner.positionZ.linearRampToValueAtTime(z, now + duration);
      }
    }
  }

  public getTargetPosition(): SpatialPosition {
    return this.targetPos;
  }

  /**
   * Core Audio Generation Engine
   */
  private startSoundEngine() {
    if (!this.ctx || !this.panner) return;

    const now = this.ctx.currentTime;

    switch (this.currentType) {
      case 'pink_noise': {
        const buffer = this.getPinkNoiseBuffer();
        this.activeBufferSource = this.ctx.createBufferSource();
        this.activeBufferSource.buffer = buffer;
        this.activeBufferSource.loop = true;
        this.activeBufferSource.connect(this.panner);
        this.activeBufferSource.start(now);
        break;
      }

      case 'white_noise': {
        const buffer = this.getWhiteNoiseBuffer();
        this.activeBufferSource = this.ctx.createBufferSource();
        this.activeBufferSource.buffer = buffer;
        this.activeBufferSource.loop = true;
        this.activeBufferSource.connect(this.panner);
        this.activeBufferSource.start(now);
        break;
      }

      case 'sine_wave': {
        this.activeSineSource = this.ctx.createOscillator();
        this.activeSineSource.type = 'sine';
        this.activeSineSource.frequency.setValueAtTime(320, now); // 320 Hz is a clean low-mid tone, comfortable
        this.activeSineSource.connect(this.panner);
        this.activeSineSource.start(now);
        break;
      }

      case 'pulsed_synth': {
        // We start an interval to trigger synth notes
        this.triggerSynthPluck(); // trigger immediately
        this.synthInterval = window.setInterval(() => {
          this.triggerSynthPluck();
        }, 450); // every 450ms
        break;
      }

      case 'raindrops': {
        // Gentle rain background rumble for atmosphere
        const rainBg = this.getRainBackgroundBuffer();
        this.rainBackgroundSource = this.ctx.createBufferSource();
        this.rainBackgroundSource.buffer = rainBg;
        this.rainBackgroundSource.loop = true;
        
        // Let's create a soft lowpass filter for the rain background
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, now);
        
        this.rainBackgroundSource.connect(filter);
        filter.connect(this.panner);
        this.rainBackgroundSource.start(now);

        // Scattered raindrop spikes
        this.triggerRaindrop();
        this.rainInterval = window.setInterval(() => {
          // Trigger drops at semi-random rapid timings (120ms to 250ms)
          if (Math.random() > 0.3) {
            this.triggerRaindrop();
          }
        }, 150);
        break;
      }
    }
  }

  private stopSoundEngine() {
    // Stop and clean up any active continuous sources
    if (this.activeBufferSource) {
      try {
        this.activeBufferSource.stop();
      } catch (e) {}
      this.activeBufferSource.disconnect();
      this.activeBufferSource = null;
    }

    if (this.rainBackgroundSource) {
      try {
        this.rainBackgroundSource.stop();
      } catch (e) {}
      this.rainBackgroundSource.disconnect();
      this.rainBackgroundSource = null;
    }

    if (this.activeSineSource) {
      try {
        this.activeSineSource.stop();
      } catch (e) {}
      this.activeSineSource.disconnect();
      this.activeSineSource = null;
    }

    if (this.synthInterval) {
      window.clearInterval(this.synthInterval);
      this.synthInterval = null;
    }

    if (this.rainInterval) {
      window.clearInterval(this.rainInterval);
      this.rainInterval = null;
    }
  }

  /**
   * Synth Pluck Generator
   */
  private triggerSynthPluck() {
    if (!this.ctx || !this.panner) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const subOsc = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    // Pentatonic notes for melody arpeggios
    const notes = [220.00, 246.94, 277.18, 329.63, 369.99, 440.00, 493.88, 554.37];
    const baseFreq = notes[Math.floor(Math.random() * notes.length)];

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);

    // Warm subharmonic
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(baseFreq / 2, now);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.5, now);

    // Short pluck envelope
    noteGain.gain.setValueAtTime(0, now);
    noteGain.gain.linearRampToValueAtTime(0.4, now + 0.005);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    osc.connect(noteGain);
    subOsc.connect(subGain);
    subGain.connect(noteGain);
    noteGain.connect(this.panner);

    osc.start(now);
    subOsc.start(now);
    osc.stop(now + 0.4);
    subOsc.stop(now + 0.4);
  }

  /**
   * Realistic synthesized raindrop transients
   */
  private triggerRaindrop() {
    if (!this.ctx || !this.panner) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    // Water droplet: quick high-frequency swept sine wave
    osc.type = 'sine';
    const startFreq = 1400 + Math.random() * 600;
    const endFreq = 400 + Math.random() * 150;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.04);

    // Droplet micro-envelope
    noteGain.gain.setValueAtTime(0, now);
    noteGain.gain.linearRampToValueAtTime(0.12 + Math.random() * 0.15, now + 0.002);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(noteGain);
    noteGain.connect(this.panner);

    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Pink Noise Buffer Generation with Paul Kellet's algorithm
   */
  private getPinkNoiseBuffer(): AudioBuffer {
    if (this.pinkNoiseBuffer && this.ctx) return this.pinkNoiseBuffer;
    if (!this.ctx) this.init();

    const audioCtx = this.ctx!;
    const bufferSize = audioCtx.sampleRate * 2; // 2 seconds
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      data[i] *= 0.11; // normalise gain
      b6 = white * 0.115926;
    }

    this.pinkNoiseBuffer = buffer;
    return buffer;
  }

  /**
   * White Noise Buffer Generation
   */
  private getWhiteNoiseBuffer(): AudioBuffer {
    if (this.whiteNoiseBuffer && this.ctx) return this.whiteNoiseBuffer;
    if (!this.ctx) this.init();

    const audioCtx = this.ctx!;
    const bufferSize = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.15; // lower gain to avoid speaker fatigue
    }

    this.whiteNoiseBuffer = buffer;
    return buffer;
  }

  /**
   * Filtered Rain Atmosphere Buffer
   */
  private getRainBackgroundBuffer(): AudioBuffer {
    if (this.rainBackgroundBuffer && this.ctx) return this.rainBackgroundBuffer;
    if (!this.ctx) this.init();

    const audioCtx = this.ctx!;
    const bufferSize = audioCtx.sampleRate * 3; // 3 seconds
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);

    // Filtered pink-ish noise simulation for rain rushing sound
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      data[i] *= 0.07; // gentle back noise
      b6 = white * 0.115926;
    }

    this.rainBackgroundBuffer = buffer;
    return buffer;
  }
}
