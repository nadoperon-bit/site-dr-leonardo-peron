/* Simulador interativo "Escute como se ouve com líquido no ouvido" (otite média serosa).
   100% local no navegador via Web Audio API, sem dependências e sem enviar áudios para servidor. */
(function () {
  'use strict';

  var root = document.querySelector('[data-otite-sim]');
  if (!root) return;

  var canvas = root.querySelector('[data-sim-canvas]');
  var ctx2d = canvas ? canvas.getContext('2d') : null;
  var pillEl = root.querySelector('[data-sim-pill]');
  var hintEl = root.querySelector('[data-sim-hint]');
  var fluidRect = root.querySelector('[data-sim-fluid]');
  var fluidWave = root.querySelector('[data-sim-wave]');
  var drumPath = root.querySelector('[data-sim-drum]');
  var fileInput = root.querySelector('[data-sim-file]');
  var fileLabel = root.querySelector('[data-sim-file-label]');
  var slider = root.querySelector('[data-sim-level]');
  var soundBtns = Array.prototype.slice.call(root.querySelectorAll('[data-sim-sound]'));
  var modeBtns = Array.prototype.slice.call(root.querySelectorAll('[data-sim-mode]'));
  var autoBtn = root.querySelector('[data-sim-auto]');
  var stopBtn = root.querySelector('[data-sim-stop]');

  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  var audioCtx = null;
  var masterIn = null;
  var lpFilter = null;
  var hiShelf = null;
  var fluidGain = null;
  var analyser = null;
  var freqData = null;
  var noiseBuffer = null;

  var state = {
    playing: false,
    sound: null, // 'musicbox' | 'birds' | 'whisper' | 'custom'
    mode: 'healthy', // 'healthy' | 'fluid'
    level: parseFloat(slider ? slider.value : '0.75') || 0.75,
    autoSwitch: false,
    visualFill: 0,
    customBuffer: null,
    customSource: null,
    customName: ''
  };

  var schedTimer = null;
  var autoTimer = null;
  var rafId = null;
  var noteIdx = 0;
  var whisperStep = 0;

  function ensureAudio() {
    if (!AudioCtx) return false;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
      masterIn = audioCtx.createGain();
      masterIn.gain.value = 0.85;

      lpFilter = audioCtx.createBiquadFilter();
      lpFilter.type = 'lowpass';
      lpFilter.frequency.value = 18000;
      lpFilter.Q.value = 0.7;

      hiShelf = audioCtx.createBiquadFilter();
      hiShelf.type = 'highshelf';
      hiShelf.frequency.value = 1600;
      hiShelf.gain.value = 0;

      fluidGain = audioCtx.createGain();
      fluidGain.gain.value = 1.0;

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      freqData = new Uint8Array(analyser.frequencyBinCount);

      masterIn.connect(lpFilter);
      lpFilter.connect(hiShelf);
      hiShelf.connect(fluidGain);
      fluidGain.connect(analyser);
      analyser.connect(audioCtx.destination);

      // Buffer de ruído branco reutilizado no cochicho
      var len = audioCtx.sampleRate * 2;
      noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      var ch = noiseBuffer.getChannelData(0);
      for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return true;
  }

  function applyFilter(immediate) {
    if (!audioCtx) return;
    var now = audioCtx.currentTime;
    var tc = immediate ? 0.01 : 0.09;
    var isFluid = state.mode === 'fluid';
    var amt = Math.max(0.1, Math.min(1, state.level));

    // Simula perda condutiva leve a moderada (~15 a 40 dB) + abafamento de agudos
    var cutoff = isFluid ? (1750 - amt * 1270) : 18000; // ~1620 Hz -> 480 Hz
    var shelfDb = isFluid ? -(8 + amt * 14) : 0;        // -9 dB -> -22 dB
    var gainVal = isFluid ? (0.64 - amt * 0.40) : 1.0;  // 0.60 -> 0.24

    lpFilter.frequency.setTargetAtTime(cutoff, now, tc);
    hiShelf.gain.setTargetAtTime(shelfDb, now, tc);
    fluidGain.gain.setTargetAtTime(gainVal, now, tc);
  }

  function updateUI() {
    var isFluid = state.mode === 'fluid';
    var approxDb = Math.round(15 + state.level * 25);

    if (pillEl) {
      pillEl.textContent = isFluid
        ? ('Com líquido · ~' + approxDb + ' dB abafado')
        : 'Orelha saudável';
      pillEl.classList.toggle('is-fluid', isFluid);
    }

    if (hintEl) {
      hintEl.hidden = state.playing;
    }

    soundBtns.forEach(function (btn) {
      var active = state.playing && btn.getAttribute('data-sim-sound') === state.sound;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    modeBtns.forEach(function (btn) {
      var on = btn.getAttribute('data-sim-mode') === state.mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    if (autoBtn) {
      autoBtn.classList.toggle('is-active', state.autoSwitch);
      autoBtn.setAttribute('aria-pressed', String(state.autoSwitch));
    }

    if (stopBtn) {
      stopBtn.hidden = !state.playing;
    }
  }

  function stopSourceOnly() {
    if (schedTimer) {
      clearInterval(schedTimer);
      clearTimeout(schedTimer);
      schedTimer = null;
    }
    if (state.customSource) {
      try { state.customSource.stop(); } catch (e) {}
      try { state.customSource.disconnect(); } catch (e) {}
      state.customSource = null;
    }
  }

  function stopAll() {
    stopSourceOnly();
    state.playing = false;
    state.sound = null;
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
      state.autoSwitch = false;
    }
    updateUI();
  }

  // 1. Caixinha de música (melodia suave rica em agudos cristalinos)
  var melody = [
    523.25, 659.25, 783.99, 1046.50, 783.99, 659.25,
    587.33, 698.46, 880.00, 1174.66, 880.00, 698.46,
    659.25, 783.99, 987.77, 1318.51, 987.77, 783.99,
    523.25, 783.99, 1046.50, 1567.98, 1046.50, 783.99
  ];

  function playMusicBoxNote() {
    if (!audioCtx || !state.playing) return;
    var now = audioCtx.currentTime;
    var freq = melody[noteIdx % melody.length];
    noteIdx++;

    // Fundamental + 2º e 3º harmônicos metálicos delicados
    [1, 2, 3.01].forEach(function (mult, i) {
      var osc = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * mult, now);

      var peak = i === 0 ? 0.16 : (i === 1 ? 0.055 : 0.025);
      var decay = i === 0 ? 0.85 : (i === 1 ? 0.35 : 0.16);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);

      osc.connect(g);
      g.connect(masterIn);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    });
  }

  // 2. Passarinhos (gorjeios em altas frequências — muito sensíveis ao líquido)
  function scheduleBirdChirp() {
    if (!audioCtx || !state.playing || state.sound !== 'birds') return;
    var now = audioCtx.currentTime;
    var chirps = 2 + Math.floor(Math.random() * 2);

    for (var c = 0; c < chirps; c++) {
      var t0 = now + c * 0.15;
      var base = 2500 + Math.random() * 1400;
      var peak = base + 900 + Math.random() * 700;

      var osc = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t0);
      osc.frequency.exponentialRampToValueAtTime(peak, t0 + 0.055);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t0 + 0.12);

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.125);

      osc.connect(g);
      g.connect(masterIn);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    }

    schedTimer = setTimeout(scheduleBirdChirp, 520 + Math.random() * 480);
  }

  // 3. Cochicho (sílabas sussurradas ricas em consoantes "s / f / ch / t")
  var whisperPattern = [
    { f: 3400, q: 2.2, dur: 0.16, gain: 0.24 }, // "ss"
    { f: 1400, q: 1.5, dur: 0.18, gain: 0.17 }, // vogal sussurrada
    { f: 4200, q: 2.6, dur: 0.12, gain: 0.26 }, // "t/s"
    { f: 2200, q: 1.8, dur: 0.20, gain: 0.20 }, // "ch"
    { f: 1100, q: 1.4, dur: 0.22, gain: 0.16 }, // sílaba suave
    { f: 3800, q: 2.4, dur: 0.15, gain: 0.25 }  // "f/s"
  ];

  function scheduleWhisperSyllable() {
    if (!audioCtx || !state.playing || state.sound !== 'whisper') return;
    var now = audioCtx.currentTime;
    var p = whisperPattern[whisperStep % whisperPattern.length];
    whisperStep++;

    var src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    var bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(p.f, now);
    bp.Q.setValueAtTime(p.q, now);

    var g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(p.gain, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(masterIn);
    src.start(now, Math.random() * 1.2);
    src.stop(now + p.dur + 0.04);

    var pause = (whisperStep % 6 === 0) ? 480 : 210;
    schedTimer = setTimeout(scheduleWhisperSyllable, pause);
  }

  function startSound(kind) {
    if (!ensureAudio()) return;

    // Clicar no mesmo som já tocando pausa
    if (state.playing && state.sound === kind && kind !== 'custom') {
      stopAll();
      return;
    }

    stopSourceOnly();
    state.sound = kind;
    state.playing = true;
    applyFilter(true);

    if (kind === 'musicbox') {
      noteIdx = 0;
      playMusicBoxNote();
      schedTimer = setInterval(playMusicBoxNote, 360);
    } else if (kind === 'birds') {
      scheduleBirdChirp();
    } else if (kind === 'whisper') {
      whisperStep = 0;
      scheduleWhisperSyllable();
    } else if (kind === 'custom' && state.customBuffer) {
      var src = audioCtx.createBufferSource();
      src.buffer = state.customBuffer;
      src.loop = true;
      src.connect(masterIn);
      src.start(0);
      state.customSource = src;
    }

    updateUI();
  }

  // Loop visual: espectro + nível de líquido + vibração do tímpano
  function renderLoop(t) {
    rafId = requestAnimationFrame(renderLoop);

    // Animação suave do nível de líquido no ouvido médio
    var targetFill = state.mode === 'fluid' ? state.level : 0;
    state.visualFill += (targetFill - state.visualFill) * 0.12;

    var energy = 0;
    if (ctx2d && canvas) {
      var w = canvas.width;
      var h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      var bars = 44;
      var gap = 5;
      var barW = (w - gap * (bars - 1)) / bars;

      if (analyser && state.playing) {
        analyser.getByteFrequencyData(freqData);
      }

      for (var i = 0; i < bars; i++) {
        // Distribuição logarítmica aproximada dos bins (graves -> agudos)
        var bin = Math.min(freqData ? freqData.length - 1 : 0, Math.floor(Math.pow(i / bars, 1.55) * 96) + 1);
        var val = (state.playing && freqData) ? (freqData[bin] / 255) : 0;
        energy += val;

        var barH = Math.max(4, val * (h - 26));
        var x = i * (barW + gap);
        var y = h - 20 - barH;

        ctx2d.fillStyle = state.mode === 'fluid'
          ? (i > bars * 0.45 ? 'rgba(192,104,63,0.42)' : 'rgba(192,104,63,0.82)')
          : (i > bars * 0.55 ? 'rgba(30,74,66,0.78)' : 'rgba(127,163,154,0.88)');
        ctx2d.beginPath();
        if (ctx2d.roundRect) {
          ctx2d.roundRect(x, y, barW, barH, 3);
        } else {
          ctx2d.rect(x, y, barW, barH);
        }
        ctx2d.fill();
      }
      energy = energy / bars;
    }

    // Atualiza SVG do líquido atrás do tímpano (cavidade vai de y=32 a y=126)
    if (fluidRect && fluidWave) {
      var maxH = 92;
      var fillH = Math.max(0, state.visualFill * maxH);
      var topY = 126 - fillH;
      fluidRect.setAttribute('y', topY.toFixed(1));
      fluidRect.setAttribute('height', (fillH + 4).toFixed(1));
      fluidRect.style.opacity = state.visualFill > 0.01 ? '0.88' : '0';

      var wobble = Math.sin(t * 0.0045) * (1.8 + energy * 4);
      var d = 'M 102 ' + topY.toFixed(1) +
        ' Q 134 ' + (topY + wobble).toFixed(1) + ' 166 ' + topY.toFixed(1) +
        ' T 226 ' + topY.toFixed(1) + ' L 226 130 L 102 130 Z';
      fluidWave.setAttribute('d', d);
      fluidWave.style.opacity = state.visualFill > 0.01 ? '0.92' : '0';
    }

    // Vibração do tímpano (reduzida quando há líquido atrás)
    if (drumPath) {
      var damp = state.mode === 'fluid' ? (1 - state.level * 0.72) : 1;
      var amp = state.playing ? (energy * 7 * damp) : 0;
      var dx = Math.sin(t * 0.045) * amp;
      drumPath.setAttribute('d', 'M 116 48 Q ' + (111 + dx).toFixed(2) + ' 78 116 108');
    }
  }

  // Eventos
  soundBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      startSound(btn.getAttribute('data-sim-sound'));
    });
  });

  modeBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.mode = btn.getAttribute('data-sim-mode');
      applyFilter(false);
      updateUI();
    });
  });

  if (autoBtn) {
    autoBtn.addEventListener('click', function () {
      state.autoSwitch = !state.autoSwitch;
      if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
      }
      if (state.autoSwitch) {
        if (!state.playing) startSound('musicbox');
        autoTimer = setInterval(function () {
          state.mode = state.mode === 'healthy' ? 'fluid' : 'healthy';
          applyFilter(false);
          updateUI();
        }, 2800);
      }
      updateUI();
    });
  }

  if (stopBtn) {
    stopBtn.addEventListener('click', stopAll);
  }

  if (slider) {
    slider.addEventListener('input', function () {
      state.level = parseFloat(slider.value) || 0.75;
      if (state.mode !== 'fluid') state.mode = 'fluid';
      applyFilter(false);
      updateUI();
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (!ensureAudio()) return;

      if (fileLabel) fileLabel.textContent = 'Carregando…';
      var reader = new FileReader();
      reader.onload = function (ev) {
        audioCtx.decodeAudioData(ev.target.result.slice(0), function (buf) {
          state.customBuffer = buf;
          state.customName = file.name;
          if (fileLabel) {
            var shortName = file.name.length > 22 ? file.name.slice(0, 19) + '…' : file.name;
            fileLabel.textContent = 'Áudio: ' + shortName;
          }
          startSound('custom');
        }, function () {
          if (fileLabel) fileLabel.textContent = 'Formato não suportado';
        });
      };
      reader.readAsArrayBuffer(file);
    });
  }

  window.addEventListener('pagehide', function () {
    stopAll();
    if (rafId) cancelAnimationFrame(rafId);
  });

  updateUI();
  rafId = requestAnimationFrame(renderLoop);
})();
