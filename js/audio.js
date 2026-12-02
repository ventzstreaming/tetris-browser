/* ==========================================================================
   audio.js — tiny WebAudio synthesizer (no samples, no dependencies)
   MIT License
   ========================================================================== */

"use strict";

const Sound = (() => {
  const STORAGE_KEY = "tetris.sound";
  const AC = window.AudioContext || window.webkitAudioContext;

  let ctx = null;
  let master = null;

  function readEnabled() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== "off";
    } catch (err) {
      return true;
    }
  }

  function saveEnabled(value) {
    try {
      localStorage.setItem(STORAGE_KEY, value ? "on" : "off");
    } catch (err) {
      /* storage disabled — sound preference just won't persist */
    }
  }

  let enabled = readEnabled();

  function ensure() {
    if (!enabled || !AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone({ freq = 440, dur = 0.08, type = "square", gain = 0.04, delay = 0, slide = 0 }) {
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const amp = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    }

    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  return {
    get enabled() {
      return enabled;
    },

    toggle() {
      enabled = !enabled;
      saveEnabled(enabled);
      if (enabled) {
        ensure();
        tone({ freq: 523, dur: 0.08, type: "sine", gain: 0.04 });
      }
      return enabled;
    },

    unlock() {
      ensure();
    },

    move() {
      tone({ freq: 210, dur: 0.03, type: "square", gain: 0.018 });
    },

    rotate() {
      tone({ freq: 330, dur: 0.045, type: "triangle", gain: 0.028 });
    },

    hold() {
      tone({ freq: 470, dur: 0.07, type: "sine", gain: 0.035 });
    },

    lock() {
      tone({ freq: 150, dur: 0.06, type: "triangle", gain: 0.03 });
    },

    hardDrop() {
      tone({ freq: 130, dur: 0.11, type: "sawtooth", gain: 0.045, slide: -80 });
    },

    clear(lines) {
      const notes = lines >= 4 ? [523, 659, 784, 1047]
        : lines === 3 ? [523, 659, 784]
        : lines === 2 ? [523, 659]
        : [523];
      notes.forEach((freq, i) => {
        tone({ freq, dur: 0.12, type: "triangle", gain: 0.05, delay: i * 0.055 });
      });
      if (lines >= 4) {
        tone({ freq: 1568, dur: 0.25, type: "sine", gain: 0.04, delay: 0.22 });
      }
    },

    levelUp() {
      [392, 523, 659, 784].forEach((freq, i) => {
        tone({ freq, dur: 0.1, type: "square", gain: 0.032, delay: i * 0.07 });
      });
    },

    start() {
      [262, 392, 523].forEach((freq, i) => {
        tone({ freq, dur: 0.09, type: "square", gain: 0.035, delay: i * 0.08 });
      });
    },

    gameOver() {
      [392, 330, 262, 196].forEach((freq, i) => {
        tone({ freq, dur: 0.22, type: "sawtooth", gain: 0.035, delay: i * 0.13 });
      });
    },
  };
})();
