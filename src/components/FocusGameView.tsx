import React, { useEffect, useRef, useState } from "react";
import {
  Volume2,
  VolumeX,
  Pause,
  Play,
  RotateCcw,
  Maximize2,
  Minimize2,
} from "lucide-react";

type GamePhase = "title" | "playing" | "paused" | "gameover";

type SignalKind = "decision" | "priority" | "conflict";

interface FallingSignal {
  active: boolean;
  kind: SignalKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rot: number;
  rotSpeed: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingScore {
  active: boolean;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface HudSnapshot {
  score: number;
  best: number;
  combo: number;
  wave: number;
  shields: number;
  caught: number;
  pulseCharge: number; // 0..1
}

const BEST_STORAGE_KEY = "mm_signal_sort_best";

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_STORAGE_KEY);
    return raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number) {
  try {
    localStorage.setItem(BEST_STORAGE_KEY, String(score));
  } catch {
    // ignore storage errors
  }
}

class SoundSynth {
  private ctx: AudioContext | null = null;
  muted = false;

  unlock() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  playCatch(combo: number, isPriority: boolean) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = isPriority ? 520 : 390;
    const pitch = baseFreq * Math.pow(1.055, Math.min(combo, 12));
    osc.type = isPriority ? "triangle" : "sine";
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.32, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playPulse() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.18);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playHit() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playWaveUp() {
    if (this.muted || !this.ctx) return;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + idx * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }
}

export const FocusGameView: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const synthRef = useRef<SoundSynth | null>(null);

  const [phase, setPhase] = useState<GamePhase>("title");
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    best: loadBestScore(),
    combo: 0,
    wave: 1,
    shields: 3,
    caught: 0,
    pulseCharge: 1,
  });

  const phaseRef = useRef<GamePhase>("title");
  phaseRef.current = phase;

  const actionsRef = useRef<{
    startNewGame: () => void;
    togglePause: () => void;
  }>({
    startNewGame: () => {},
    togglePause: () => {},
  });

  useEffect(() => {
    if (synthRef.current) {
      synthRef.current.muted = muted;
    }
  }, [muted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const synth = new SoundSynth();
    synth.muted = muted;
    synthRef.current = synth;

    // Dimensions in CSS pixels
    let viewW = container.clientWidth || 840;
    let viewH = container.clientHeight || 600;
    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = Math.max(320, container.clientWidth);
      viewH = Math.max(360, container.clientHeight);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(container);

    // Pre-allocated pools (zero per-frame allocations)
    const signalPool: FallingSignal[] = Array.from({ length: 48 }, () => ({
      active: false,
      kind: "decision",
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 16,
      rot: 0,
      rotSpeed: 0,
    }));

    const particlePool: Particle[] = Array.from({ length: 160 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.4,
      size: 3,
      color: "#38bdf8",
    }));

    const floatPool: FloatingScore[] = Array.from({ length: 18 }, () => ({
      active: false,
      x: 0,
      y: 0,
      text: "",
      color: "#ffffff",
      life: 0,
    }));

    const spawnParticles = (
      x: number,
      y: number,
      color: string,
      count: number,
      speedScale = 1
    ) => {
      let spawned = 0;
      for (let i = 0; i < particlePool.length && spawned < count; i++) {
        const p = particlePool[i];
        if (!p.active) {
          const angle = Math.random() * Math.PI * 2;
          const speed = (65 + Math.random() * 195) * speedScale;
          p.active = true;
          p.x = x;
          p.y = y;
          p.vx = Math.cos(angle) * speed;
          p.vy = Math.sin(angle) * speed - 40;
          p.maxLife = 0.28 + Math.random() * 0.28;
          p.life = p.maxLife;
          p.size = 2.5 + Math.random() * 3.5;
          p.color = color;
          spawned++;
        }
      }
    };

    const spawnFloat = (x: number, y: number, text: string, color: string) => {
      for (let i = 0; i < floatPool.length; i++) {
        const f = floatPool[i];
        if (!f.active) {
          f.active = true;
          f.x = x;
          f.y = y;
          f.text = text;
          f.color = color;
          f.life = 0.72;
          return;
        }
      }
    };

    // Game simulation state
    const state = {
      paddleX: viewW / 2,
      paddleW: 112,
      paddleH: 18,
      paddleVx: 0,
      squashX: 1,
      squashY: 1,
      pulseActiveTimer: 0,
      pulseCooldown: 0,
      pulseMaxCooldown: 4.5,
      score: 0,
      best: loadBestScore(),
      combo: 0,
      wave: 1,
      shields: 3,
      caught: 0,
      spawnTimer: 0.4,
      hitstop: 0,
      shake: 0,
      hudSyncAccum: 0,
      pointerX: null as number | null,
      ambientPhase: 0,
    };

    const pushHud = () => {
      setHud({
        score: state.score,
        best: state.best,
        combo: state.combo,
        wave: state.wave,
        shields: state.shields,
        caught: state.caught,
        pulseCharge:
          state.pulseCooldown <= 0
            ? 1
            : Math.max(0, 1 - state.pulseCooldown / state.pulseMaxCooldown),
      });
    };

    const resetPools = () => {
      signalPool.forEach((s) => (s.active = false));
      particlePool.forEach((p) => (p.active = false));
      floatPool.forEach((f) => (f.active = false));
    };

    const startNewGame = () => {
      synth.unlock();
      resetPools();
      state.paddleX = viewW / 2;
      state.paddleVx = 0;
      state.squashX = 1;
      state.squashY = 1;
      state.pulseActiveTimer = 0;
      state.pulseCooldown = 0;
      state.score = 0;
      state.combo = 0;
      state.wave = 1;
      state.shields = 3;
      state.caught = 0;
      state.spawnTimer = 0.35;
      state.hitstop = 0;
      state.shake = 0;
      phaseRef.current = "playing";
      setPhase("playing");
      pushHud();
    };

    const togglePause = () => {
      if (phaseRef.current === "playing") {
        phaseRef.current = "paused";
        setPhase("paused");
      } else if (phaseRef.current === "paused") {
        phaseRef.current = "playing";
        setPhase("playing");
      }
    };

    actionsRef.current = { startNewGame, togglePause };

    // Separated held vs justPressed input sets
    const held = new Set<string>();
    const justPressed = new Set<string>();

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (
        code === "ArrowLeft" ||
        code === "ArrowRight" ||
        code === "Space" ||
        code === "KeyA" ||
        code === "KeyD"
      ) {
        if (phaseRef.current === "playing") {
          e.preventDefault();
        }
      }

      if (!held.has(code)) {
        justPressed.add(code);
      }
      held.add(code);

      if (code === "Enter" || code === "Space") {
        if (phaseRef.current === "title" || phaseRef.current === "gameover") {
          e.preventDefault();
          startNewGame();
          return;
        }
      }

      if (code === "Escape" || code === "KeyP") {
        if (phaseRef.current === "playing" || phaseRef.current === "paused") {
          e.preventDefault();
          togglePause();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      held.delete(e.code);
    };

    const clearInputs = () => {
      held.clear();
      justPressed.clear();
      state.pointerX = null;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (phaseRef.current !== "playing") return;
      const rect = canvas.getBoundingClientRect();
      state.pointerX = e.clientX - rect.left;
    };

    const onPointerLeave = () => {
      state.pointerX = null;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearInputs);
    document.addEventListener("visibilitychange", clearInputs);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);

    const spawnSignal = () => {
      const slot = signalPool.find((s) => !s.active);
      if (!slot) return;

      const roll = Math.random();
      const conflictChance = Math.min(0.36, 0.18 + (state.wave - 1) * 0.03);
      const priorityChance = 0.24;

      let kind: SignalKind = "decision";
      if (roll < conflictChance) kind = "conflict";
      else if (roll < conflictChance + priorityChance) kind = "priority";

      const margin = 48;
      slot.active = true;
      slot.kind = kind;
      slot.x = margin + Math.random() * Math.max(40, viewW - margin * 2);
      slot.y = -28;
      const speedBase = 175 + state.wave * 28;
      slot.vy =
        kind === "priority"
          ? speedBase * 1.24
          : kind === "conflict"
          ? speedBase * 1.08
          : speedBase;
      slot.vx = (Math.random() - 0.5) * (35 + state.wave * 8);
      slot.radius = kind === "priority" ? 15 : kind === "conflict" ? 17 : 16;
      slot.rot = Math.random() * Math.PI * 2;
      slot.rotSpeed = (Math.random() - 0.5) * 3.8;
    };

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      state.ambientPhase += dt;

      if (phaseRef.current === "playing") {
        // Hitstop pauses simulation briefly on impact for tactile punch
        if (state.hitstop > 0) {
          state.hitstop = Math.max(0, state.hitstop - dt);
        } else {
          // Trigger Pulse Shield on Space
          if (justPressed.has("Space") && state.pulseCooldown <= 0) {
            state.pulseActiveTimer = 0.45;
            state.pulseCooldown = state.pulseMaxCooldown;
            state.shake = Math.max(state.shake, 5);
            synth.playPulse();
            spawnParticles(
              state.paddleX,
              viewH - 52,
              "#38bdf8",
              22,
              1.35
            );
          }

          if (state.pulseActiveTimer > 0) {
            state.pulseActiveTimer = Math.max(0, state.pulseActiveTimer - dt);
          }
          if (state.pulseCooldown > 0) {
            state.pulseCooldown = Math.max(0, state.pulseCooldown - dt);
          }

          // Paddle movement (keyboard or smooth pointer tracking)
          const moveSpeed = 620;
          let moveDir = 0;
          if (held.has("ArrowLeft") || held.has("KeyA")) moveDir -= 1;
          if (held.has("ArrowRight") || held.has("KeyD")) moveDir += 1;

          if (moveDir !== 0) {
            state.pointerX = null;
            state.paddleVx = moveDir * moveSpeed;
            state.paddleX += state.paddleVx * dt;
          } else if (state.pointerX !== null) {
            const diff = state.pointerX - state.paddleX;
            state.paddleVx = diff * 16;
            state.paddleX += diff * Math.min(1, dt * 16);
          } else {
            state.paddleVx *= Math.pow(0.001, dt);
          }

          const halfW = state.paddleW / 2;
          state.paddleX = Math.max(
            halfW + 12,
            Math.min(viewW - halfW - 12, state.paddleX)
          );

          // Squash & stretch recovery
          state.squashX += (1 - state.squashX) * Math.min(1, dt * 14);
          state.squashY += (1 - state.squashY) * Math.min(1, dt * 14);

          // Wave progression
          const nextWave = 1 + Math.floor(state.score / 550);
          if (nextWave > state.wave) {
            state.wave = nextWave;
            synth.playWaveUp();
            spawnFloat(viewW / 2, viewH * 0.35, `WAVE ${state.wave}`, "#38bdf8");
          }

          // Spawning
          state.spawnTimer -= dt;
          if (state.spawnTimer <= 0) {
            spawnSignal();
            state.spawnTimer = Math.max(0.28, 0.88 - state.wave * 0.065);
          }

          const paddleY = viewH - 52;

          // Update falling signals
          for (let i = 0; i < signalPool.length; i++) {
            const s = signalPool[i];
            if (!s.active) continue;

            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.rot += s.rotSpeed * dt;

            if (s.x < s.radius + 10) {
              s.x = s.radius + 10;
              s.vx = Math.abs(s.vx);
            } else if (s.x > viewW - s.radius - 10) {
              s.x = viewW - s.radius - 10;
              s.vx = -Math.abs(s.vx);
            }

            // Pulse Shield blasts away nearby conflicts
            if (state.pulseActiveTimer > 0 && s.kind === "conflict") {
              const dx = s.x - state.paddleX;
              const dy = s.y - paddleY;
              if (dx * dx + dy * dy < 145 * 145) {
                s.active = false;
                state.score += 35;
                spawnParticles(s.x, s.y, "#38bdf8", 16, 1.15);
                spawnFloat(s.x, s.y, "+35 CLEARED", "#38bdf8");
                continue;
              }
            }

            // Paddle collision check
            const hitX = Math.abs(s.x - state.paddleX) <= halfW + s.radius * 0.72;
            const hitY =
              s.y + s.radius >= paddleY - state.paddleH / 2 &&
              s.y - s.radius <= paddleY + state.paddleH / 2;

            if (hitX && hitY) {
              s.active = false;
              if (s.kind === "conflict") {
                if (state.pulseActiveTimer > 0) {
                  state.score += 35;
                  spawnParticles(s.x, s.y, "#38bdf8", 16);
                  spawnFloat(s.x, s.y, "BLOCKED", "#38bdf8");
                } else {
                  state.combo = 0;
                  state.shields -= 1;
                  state.hitstop = 0.055;
                  state.shake = 12;
                  state.squashX = 1.28;
                  state.squashY = 0.72;
                  synth.playHit();
                  spawnParticles(s.x, s.y, "#fb7185", 24, 1.3);
                  spawnFloat(s.x, paddleY - 24, "CONFLICT!", "#fb7185");

                  if (state.shields <= 0) {
                    if (state.score > state.best) {
                      state.best = state.score;
                      saveBestScore(state.best);
                    }
                    phaseRef.current = "gameover";
                    setPhase("gameover");
                    pushHud();
                  }
                }
              } else {
                state.combo += 1;
                state.caught += 1;
                const mult = 1 + Math.floor(state.combo / 4);
                const pts = (s.kind === "priority" ? 40 : 20) * mult;
                state.score += pts;
                if (state.score > state.best) {
                  state.best = state.score;
                  saveBestScore(state.best);
                }
                state.squashX = 1.18;
                state.squashY = 0.84;
                if (state.combo > 0 && state.combo % 8 === 0) {
                  state.hitstop = 0.04;
                  state.shake = 5;
                }
                synth.playCatch(state.combo, s.kind === "priority");
                const color = s.kind === "priority" ? "#f59e0b" : "#34d399";
                spawnParticles(s.x, paddleY - 8, color, 14);
                spawnFloat(
                  s.x,
                  paddleY - 22,
                  `+${pts}${mult > 1 ? ` x${mult}` : ""}`,
                  color
                );
              }
              continue;
            }

            // Off-screen miss
            if (s.y > viewH + 34) {
              s.active = false;
              if (s.kind !== "conflict") {
                state.combo = 0;
              }
            }
          }
        }

        // Decay screen shake
        state.shake = Math.max(0, state.shake - dt * 36);

        // Update particles & floating text
        for (let i = 0; i < particlePool.length; i++) {
          const p = particlePool[i];
          if (!p.active) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.active = false;
            continue;
          }
          p.vy += 320 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }

        for (let i = 0; i < floatPool.length; i++) {
          const f = floatPool[i];
          if (!f.active) continue;
          f.life -= dt;
          f.y -= 48 * dt;
          if (f.life <= 0) f.active = false;
        }

        // Throttled HUD state sync (~15Hz)
        state.hudSyncAccum += dt;
        if (state.hudSyncAccum >= 0.065) {
          state.hudSyncAccum = 0;
          pushHud();
        }
      }

      justPressed.clear();

      // --- Render ---
      ctx.save();
      if (state.shake > 0.2) {
        const sx = (Math.random() - 0.5) * state.shake;
        const sy = (Math.random() - 0.5) * state.shake;
        ctx.translate(sx, sy);
      }

      // Rich deep slate background with subtle radial stage glow
      const bgGrad = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.18,
        30,
        viewW * 0.5,
        viewH * 0.55,
        Math.max(viewW, viewH) * 0.85
      );
      bgGrad.addColorStop(0, "#13213c");
      bgGrad.addColorStop(0.55, "#0c1425");
      bgGrad.addColorStop(1, "#070b14");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Subtle perspective horizon grid lines
      ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
      ctx.lineWidth = 1;
      const gridGap = 56;
      for (let x = gridGap; x < viewW; x += gridGap) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, viewH);
        ctx.stroke();
      }
      for (let y = gridGap; y < viewH; y += gridGap) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(viewW, y);
        ctx.stroke();
      }

      // Ambient drifting nodes when on Title Screen
      if (phaseRef.current === "title") {
        for (let i = 0; i < 14; i++) {
          const ax =
            ((i * 137.5 + state.ambientPhase * (18 + (i % 4) * 7)) %
              (viewW + 60)) -
            30;
          const ay =
            ((i * 89 + Math.sin(state.ambientPhase * 1.1 + i) * 32) %
              (viewH - 80)) +
            40;
          ctx.fillStyle =
            i % 3 === 0
              ? "rgba(52, 211, 153, 0.18)"
              : i % 3 === 1
              ? "rgba(245, 158, 11, 0.18)"
              : "rgba(56, 189, 248, 0.18)";
          ctx.beginPath();
          ctx.arc(ax, ay, 5 + (i % 3) * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Danger telegraph column lines for incoming conflicts near the top
      for (let i = 0; i < signalPool.length; i++) {
        const s = signalPool[i];
        if (!s.active || s.kind !== "conflict" || s.y > 140) continue;
        ctx.strokeStyle = "rgba(251, 113, 133, 0.18)";
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(s.x, Math.max(0, s.y));
        ctx.lineTo(s.x, viewH - 52);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw active falling signals
      for (let i = 0; i < signalPool.length; i++) {
        const s = signalPool[i];
        if (!s.active) continue;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);

        if (s.kind === "decision") {
          ctx.fillStyle = "#34d399";
          ctx.beginPath();
          ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#d1fae5";
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (s.kind === "priority") {
          ctx.fillStyle = "#f59e0b";
          ctx.beginPath();
          ctx.moveTo(0, -s.radius);
          ctx.lineTo(s.radius, 0);
          ctx.lineTo(0, s.radius);
          ctx.lineTo(-s.radius, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#fef3c7";
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          // Conflict hazard spiky octagon
          ctx.fillStyle = "#f43f5e";
          ctx.beginPath();
          const spikes = 6;
          for (let k = 0; k < spikes * 2; k++) {
            const r = k % 2 === 0 ? s.radius : s.radius * 0.56;
            const a = (k * Math.PI) / spikes;
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#ffe4e6";
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw Player Execution Paddle
      if (phaseRef.current !== "title") {
        const paddleY = viewH - 52;
        if (state.pulseActiveTimer > 0) {
          const pulseRatio = state.pulseActiveTimer / 0.45;
          ctx.strokeStyle = `rgba(56, 189, 248, ${0.25 + pulseRatio * 0.55})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(
            state.paddleX,
            paddleY,
            64 + (1 - pulseRatio) * 84,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(state.paddleX, paddleY);
        ctx.scale(state.squashX, state.squashY);

        const w = state.paddleW;
        const h = state.paddleH;
        const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
        grad.addColorStop(0, "#2563eb");
        grad.addColorStop(0.5, "#38bdf8");
        grad.addColorStop(1, "#2563eb");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 8);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
        ctx.fillRect(-w / 2 + 16, -h / 2 + 3, w - 32, 3);
        ctx.restore();
      }

      // Draw pooled particles
      for (let i = 0; i < particlePool.length; i++) {
        const p = particlePool[i];
        if (!p.active) continue;
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // Draw floating scores
      ctx.font = "600 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      for (let i = 0; i < floatPool.length; i++) {
        const f = floatPool[i];
        if (!f.active) continue;
        ctx.globalAlpha = Math.min(1, f.life * 1.6);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearInputs);
      document.removeEventListener("visibilitychange", clearInputs);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  const shellClass = fullscreen
    ? "fixed inset-0 z-50 bg-[#070b14]"
    : "relative w-full h-[640px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#070b14]";

  return (
    <div ref={containerRef} className={shellClass}>
      {/* Isolated Game Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full touch-none select-none"
      />

      {/* Minimal Top HUD during Playing / Paused (pointer-events-none, zero backdrop-filter) */}
      {phase !== "title" && (
        <div className="pointer-events-none absolute top-4 left-4 right-4 flex items-start justify-between gap-4">
          <div
            className="px-3.5 py-2 rounded-lg border border-slate-700/80 text-slate-100 flex items-center gap-5"
            style={{ backgroundColor: "rgba(11, 17, 32, 0.86)" }}
          >
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Score
              </div>
              <div className="text-lg font-bold font-mono tabular-nums leading-tight">
                {hud.score}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Combo
              </div>
              <div className="text-lg font-bold font-mono tabular-nums leading-tight text-emerald-400">
                {hud.combo}x
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Wave
              </div>
              <div className="text-lg font-bold font-mono tabular-nums leading-tight text-sky-400">
                {hud.wave}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Shields
              </div>
              <div className="flex items-center gap-1 mt-1">
                {[0, 1, 2].map((idx) => (
                  <span
                    key={idx}
                    className={`w-2.5 h-2.5 rounded-xs ${
                      idx < hud.shields ? "bg-rose-400" : "bg-slate-700"
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="hidden sm:block">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Pulse
              </div>
              <div className="w-16 h-2 rounded-xs bg-slate-800 mt-1.5 overflow-hidden">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${Math.round(hud.pulseCharge * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute game audio" : "Mute game audio"}
              className="p-2 rounded-lg border border-slate-700/80 text-slate-200 hover:text-white transition-colors"
              style={{ backgroundColor: "rgba(11, 17, 32, 0.86)" }}
            >
              {muted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => actionsRef.current.togglePause()}
              aria-label={phase === "paused" ? "Resume game" : "Pause game"}
              className="p-2 rounded-lg border border-slate-700/80 text-slate-200 hover:text-white transition-colors"
              style={{ backgroundColor: "rgba(11, 17, 32, 0.86)" }}
            >
              {phase === "paused" ? (
                <Play className="w-4 h-4" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
              className="p-2 rounded-lg border border-slate-700/80 text-slate-200 hover:text-white transition-colors"
              style={{ backgroundColor: "rgba(11, 17, 32, 0.86)" }}
            >
              {fullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Title Screen Shell */}
      {phase === "title" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
          <div className="absolute top-4 right-4 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute game audio" : "Mute game audio"}
              className="p-2 rounded-lg border border-slate-700/80 text-slate-200 hover:text-white"
              style={{ backgroundColor: "rgba(11, 17, 32, 0.86)" }}
            >
              {muted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
              className="p-2 rounded-lg border border-slate-700/80 text-slate-200 hover:text-white"
              style={{ backgroundColor: "rgba(11, 17, 32, 0.86)" }}
            >
              {fullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Bespoke inline SVG title lockup */}
          <svg
            viewBox="0 0 84 84"
            className="w-16 h-16 mb-4"
            aria-hidden="true"
          >
            <rect
              x="6"
              y="6"
              width="72"
              height="72"
              rx="16"
              fill="#0f172a"
              stroke="#38bdf8"
              strokeWidth="2.5"
            />
            <polygon points="42,16 58,34 42,52 26,34" fill="#f59e0b" />
            <circle cx="28" cy="54" r="7" fill="#34d399" />
            <rect x="20" y="64" width="44" height="6" rx="3" fill="#38bdf8" />
          </svg>

          <h2 className="font-display text-4xl font-bold tracking-tight text-white">
            SIGNAL SORT
          </h2>
          <p className="mt-2 text-sm text-slate-300 max-w-md">
            Catch emerald decisions and amber priority blocks. Dodge rose
            conflicts or blast them with your Pulse Shield.
          </p>

          {hud.best > 0 && (
            <div className="mt-3 text-xs font-mono tabular-nums text-sky-400">
              Best Score: {hud.best}
            </div>
          )}

          <button
            type="button"
            onClick={() => actionsRef.current.startNewGame()}
            className="mt-6 px-7 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors shadow-lg"
          >
            Start Game
          </button>

          <p className="mt-5 text-xs text-slate-400 font-mono">
            A/D or Arrows Move · Mouse Track · Space Pulse Shield · P/Esc Pause
          </p>
        </div>
      )}

      {/* Pause Modal */}
      {phase === "paused" && (
        <div
          className="absolute inset-0 flex items-center justify-center p-6"
          style={{ backgroundColor: "rgba(7, 11, 20, 0.78)" }}
        >
          <div className="w-full max-w-xs rounded-xl border border-slate-700 bg-[#0f172a] p-6 text-center space-y-4">
            <h3 className="text-xl font-bold text-white">Paused</h3>
            <div className="text-xs font-mono tabular-nums text-slate-400">
              Score {hud.score} · Wave {hud.wave}
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => actionsRef.current.togglePause()}
                className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => actionsRef.current.startNewGame()}
                className="w-full py-2.5 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 text-sm font-medium transition-colors"
              >
                Restart
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {phase === "gameover" && (
        <div
          className="absolute inset-0 flex items-center justify-center p-6"
          style={{ backgroundColor: "rgba(7, 11, 20, 0.82)" }}
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#0f172a] p-6 text-center space-y-5">
            <div>
              <h3 className="text-2xl font-bold text-white">Shift Complete</h3>
              <p className="text-xs text-slate-400 mt-1">
                Shields depleted on Wave {hud.wave}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-900/90 border border-slate-800 p-3 font-mono tabular-nums">
              <div>
                <div className="text-[10px] uppercase text-slate-400">
                  Score
                </div>
                <div className="text-lg font-bold text-white">{hud.score}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">Best</div>
                <div className="text-lg font-bold text-sky-400">{hud.best}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">
                  Caught
                </div>
                <div className="text-lg font-bold text-emerald-400">
                  {hud.caught}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => actionsRef.current.startNewGame()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
