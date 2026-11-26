/* apps/music.js — Musik: 4 zur Laufzeit erzeugte Stücke (WebAudio, keine Dateien). Lookahead-Scheduler, Seek, Analyser, Cleanup. */
(function () {
  "use strict";

  // Stücke: Tonart über Root (MIDI), Skala in Halbtönen, vier Akkorde als Offsets zum Root.
  var TRACKS = [
    { id: "glas-puls", name: "Glas-Puls", bpm: 96, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 3, 7], [-4, 0, 3], [-9, -5, -2], [-7, -3, 0]], seed: 11, tint: "#5b8cff" },
    { id: "schlieren", name: "Schlieren", bpm: 84, root: 60, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -2, 2]], seed: 27, tint: "#9a7cff" },
    { id: "aurora", name: "Aurora", bpm: 72, root: 53, scale: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 4, 7], [-5, -1, 2], [-8, -4, -1], [-7, -3, 0]], seed: 42, tint: "#3cc7c0" },
    { id: "nachtlicht", name: "Nachtlicht", bpm: 110, root: 50, scale: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 3, 7], [5, 8, 12], [-2, 1, 5], [-5, -2, 2]], seed: 7, tint: "#f07ba8" }
  ];
  var BARS = 8, BEATS = 4;

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mtof(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  /** Erzeugt sortierte Ereignisse für eine Schleife. */
  function buildEvents(tr) {
    var rnd = mulberry32(tr.seed);
    var beat = 60 / tr.bpm;
    var ev = [];
    for (var bar = 0; bar < BARS; bar++) {
      var chord = tr.chords[bar % tr.chords.length];
      var t0 = bar * BEATS * beat;
      // Bass auf Schlag 1 und 3
      [0, 2].forEach(function (b) {
        ev.push({ t: t0 + b * beat, dur: beat * 1.6, freq: mtof(tr.root - 12 + chord[0]), type: "triangle", gain: 0.2 });
      });
      // Arpeggio auf Achteln
      for (var k = 0; k < BEATS * 2; k++) {
        if (rnd() < 0.2) continue;
        var tone = chord[(k + bar) % chord.length] + (k % 4 === 3 ? 12 : 0);
        ev.push({ t: t0 + k * beat / 2, dur: beat * 0.42, freq: mtof(tr.root + 12 + tone), type: "triangle", gain: 0.08 });
      }
      // Melodie: zwei zufällige Töne der Skala je Takt
      for (var m = 0; m < 2; m++) {
        var deg = Math.floor(rnd() * tr.scale.length);
        var oct = rnd() < 0.5 ? 12 : 24;
        var beatPos = [0, 1.5, 2.5, 3][Math.floor(rnd() * 4)];
        ev.push({ t: t0 + beatPos * beat, dur: beat * 1.2, freq: mtof(tr.root + oct + tr.scale[deg]), type: "sine", gain: 0.12 });
      }
      // Pad: Akkord über den ganzen Takt
      chord.forEach(function (c) {
        ev.push({ t: t0, dur: BEATS * beat, freq: mtof(tr.root + 12 + c), type: "sine", gain: 0.035 });
      });
    }
    ev.sort(function (a, b) {
      return a.t - b.t;
    });
    return ev;
  }

  function fmtTime(s) {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function open(ctx) {
    var root = el("div", "music");
    var side = el("aside", "music-list");
    side.setAttribute("aria-label", "Stücke");
    side.appendChild(el("div", "side-title", "Stücke"));
    var list = el("ul", "music-tracks");
    side.appendChild(list);
    var main = el("section", "music-main");
    var cover = el("div", "music-cover");
    var vis = document.createElement("canvas");
    vis.className = "music-vis";
    vis.setAttribute("role", "img");
    vis.setAttribute("aria-label", "Frequenz-Visualisierung");
    cover.appendChild(vis);
    main.appendChild(cover);
    var title = el("h2", "music-title", "");
    var sub = el("p", "music-sub", "Erzeugt im Browser (Web Audio), ohne Audiodatei");
    main.appendChild(title);
    main.appendChild(sub);

    var prog = document.createElement("input");
    prog.type = "range";
    prog.min = "0";
    prog.max = "1000";
    prog.value = "0";
    prog.className = "range music-seek";
    prog.setAttribute("aria-label", "Position");
    var times = el("div", "music-times num");
    var tNow = el("span", "", "0:00"), tLen = el("span", "", "0:00");
    times.appendChild(tNow);
    times.appendChild(tLen);
    main.appendChild(prog);
    main.appendChild(times);

    var ctrls = el("div", "music-ctrls");
    var bPrev = mk("back", "Vorheriges Stück");
    var bPlay = mk("play", "Abspielen");
    bPlay.classList.add("music-play");
    var bNext = mk("forward", "Nächstes Stück");
    ctrls.appendChild(bPrev);
    ctrls.appendChild(bPlay);
    ctrls.appendChild(bNext);
    main.appendChild(ctrls);

    var vol = document.createElement("input");
    vol.type = "range";
    vol.min = "0";
    vol.max = "100";
    vol.className = "range music-vol";
    vol.setAttribute("aria-label", "Lautstärke");
    var volRow = el("div", "music-volrow");
    volRow.innerHTML = Icons.svg("volume");
    volRow.appendChild(vol);
    main.appendChild(volRow);

    var msg = el("p", "music-msg");
    msg.setAttribute("role", "status");
    main.appendChild(msg);

    root.appendChild(side);
    root.appendChild(main);
    ctx.body.appendChild(root);

    function mk(icon, label) {
      var b = el("button", "btn-icon music-btn");
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.title = label;
      b.innerHTML = Icons.svg(icon);
      return b;
    }

    var AC = window.AudioContext || window.webkitAudioContext;
    var ac = null, master = null, analyser = null;
    var idx = 0, playing = false, events = [], loopLen = 1;
    var base = 0, loop = 0, evIdx = 0, timer = 0, raf = 0, live = [];
    var disposed = false;
    var trackIdx = 0;
    var hasPos = false; // Wurde seit dem AudioContext schon eine Position gesetzt?

    if (!AC) {
      msg.textContent = "Dieser Browser unterstützt Web Audio nicht. Die Musik ist hier nicht verfügbar.";
      bPlay.disabled = true;
      bPrev.disabled = true;
      bNext.disabled = true;
      prog.disabled = true;
    }

    TRACKS.forEach(function (t, i) {
      var li = el("li");
      var b = el("button", "music-track");
      b.type = "button";
      b.setAttribute("aria-label", t.name + ", " + t.bpm + " bpm");
      var dot = el("span", "music-dot");
      dot.style.background = t.tint;
      b.appendChild(dot);
      b.appendChild(el("span", "music-track-name", t.name));
      b.appendChild(el("span", "music-track-bpm num", t.bpm + " bpm"));
      b.addEventListener("click", function () {
        selectTrack(i, true);
      });
      li.appendChild(b);
      list.appendChild(li);
    });

    function ensureAudio() {
      if (ac || !AC) return !!ac;
      try {
        ac = new AC();
        master = ac.createGain();
        analyser = ac.createAnalyser();
        analyser.fftSize = 256;
        master.connect(analyser);
        analyser.connect(ac.destination);
        applyVolume();
      } catch (e) {
        Kernel.report(e, "music.audio");
        ac = null;
        msg.textContent = "Audio konnte nicht gestartet werden.";
        return false;
      }
      return true;
    }

    function applyVolume() {
      var v = State.get("ui.volume");
      vol.value = String(Math.round(v * 100));
      if (master) master.gain.value = v * 0.6;
    }

    function selectTrack(i, autoplay) {
      trackIdx = (i + TRACKS.length) % TRACKS.length;
      var tr = TRACKS[trackIdx];
      events = buildEvents(tr);
      loopLen = BEATS * BARS * (60 / tr.bpm);
      title.textContent = tr.name;
      tLen.textContent = fmtTime(loopLen);
      Array.prototype.forEach.call(list.querySelectorAll(".music-track"), function (b, k) {
        b.classList.toggle("is-on", k === trackIdx);
        b.setAttribute("aria-current", k === trackIdx ? "true" : "false");
      });
      cover.style.background = "linear-gradient(135deg, " + tr.tint + "33, #0b0d12 70%)";
      stopNodes();
      if (autoplay) play(true);
      else seek(0);
    }

    function stopNodes() {
      live.forEach(function (n) {
        try {
          n.osc.stop();
        } catch (e) { /* bereits gestoppt */ }
        try {
          n.osc.disconnect();
          n.g.disconnect();
        } catch (e2) { /* ignorieren */ }
      });
      live = [];
    }

    function note(e, when) {
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = e.type;
      o.frequency.value = e.freq;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(e.gain, when + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, when + e.dur);
      o.connect(g);
      g.connect(master);
      o.start(when);
      o.stop(when + e.dur + 0.05);
      var n = { osc: o, g: g };
      live.push(n);
      o.onended = function () {
        var i = live.indexOf(n);
        if (i >= 0) live.splice(i, 1);
      };
    }

    /** Plant Ereignisse im Voraus (Lookahead 0.3 s). */
    function schedule() {
      if (!playing || !ac || !events.length) return;
      var horizon = ac.currentTime + 0.3;
      var guard = 0;
      while (guard++ < 500) {
        var e = events[evIdx];
        var when = base + loop * loopLen + e.t;
        if (when > horizon) break;
        if (when >= ac.currentTime - 0.05) note(e, Math.max(when, ac.currentTime));
        evIdx++;
        if (evIdx >= events.length) {
          evIdx = 0;
          loop++;
        }
      }
    }

    function seek(pos) {
      if (!ac) {
        prog.value = "0";
        tNow.textContent = "0:00";
        return;
      }
      stopNodes();
      pos = Math.max(0, Math.min(loopLen - 0.01, pos));
      base = ac.currentTime - pos;
      hasPos = true;
      loop = 0;
      evIdx = events.findIndex(function (e) {
        return e.t >= pos;
      });
      if (evIdx < 0) {
        evIdx = 0;
        loop = 1;
      }
      paintProgress();
    }

    function elapsed() {
      if (!ac) return 0;
      return ac.currentTime - base;
    }

    function paintProgress() {
      var pos = elapsed() % loopLen;
      if (pos < 0) pos += loopLen;
      tNow.textContent = fmtTime(pos);
      if (!prog.matches(":active")) prog.value = String(Math.round((pos / loopLen) * 1000));
    }

    function play(fromStart) {
      if (!ensureAudio()) return;
      if (ac.state === "suspended") ac.resume();
      if (!events.length) selectTrack(trackIdx, false);
      if (fromStart || !hasPos) seek(0);
      playing = true;
      bPlay.innerHTML = Icons.svg("pause");
      bPlay.setAttribute("aria-label", "Pause");
      msg.textContent = "";
      clearInterval(timer);
      timer = setInterval(schedule, 40);
      schedule();
      startLoop();
    }

    function pause() {
      if (!playing) return;
      playing = false;
      clearInterval(timer);
      if (ac) ac.suspend();
      stopLoop();
      bPlay.innerHTML = Icons.svg("play");
      bPlay.setAttribute("aria-label", "Abspielen");
    }

    function togglePlay() {
      if (playing) pause();
      else play(false);
    }

    /* Anzeige-Schleife nur per rAF; sie pausiert von selbst, wenn das Dokument verborgen ist. */
    function startLoop() {
      stopLoop();
      var frame = function () {
        raf = 0;
        if (disposed || !playing) return;
        paintProgress();
        drawVis();
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    function stopLoop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    var accent = "#5b8cff";
    function drawVis() {
      var c = vis.getContext("2d");
      if (!c) return;
      var w = vis.clientWidth, h = vis.clientHeight;
      if (vis.width !== w) vis.width = w;
      if (vis.height !== h) vis.height = h;
      c.clearRect(0, 0, w, h);
      if (!analyser) return;
      accent = (getComputedStyle(root).getPropertyValue("--accent") || "").trim() || accent;
      var data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      var bars = 40, gap = 3, bw = (w - gap * (bars - 1)) / bars;
      c.fillStyle = accent;
      for (var i = 0; i < bars; i++) {
        var v = data[Math.floor((i / bars) * data.length * 0.7)] / 255;
        var bh = Math.max(3, v * h);
        c.globalAlpha = 0.35 + v * 0.65;
        c.fillRect(i * (bw + gap), h - bh, bw, bh);
      }
      c.globalAlpha = 1;
    }

    bPlay.addEventListener("click", togglePlay);
    bNext.addEventListener("click", function () {
      selectTrack(trackIdx + 1, playing);
    });
    bPrev.addEventListener("click", function () {
      selectTrack(trackIdx - 1, playing);
    });
    prog.addEventListener("input", function () {
      if (!events.length) return;
      var pos = (Number(prog.value) / 1000) * loopLen;
      if (!ac) return;
      seek(pos);
      if (playing) schedule();
    });
    vol.addEventListener("input", function () {
      Shell.setUI("volume", Number(vol.value) / 100);
    });
    root.addEventListener("keydown", function (e) {
      if (e.key === " " && e.target === root) {
        e.preventDefault();
        togglePlay();
      }
    });

    var unsubUI = Kernel.on("ui-applied", applyVolume);
    ctx.onDispose(function () {
      disposed = true;
      unsubUI();
      playing = false;
      clearInterval(timer);
      stopLoop();
      stopNodes();
      if (ac && ac.close) {
        try {
          ac.close();
        } catch (e) { /* ignorieren */ }
      }
      ac = null;
      analyser = null;
      master = null;
    });

    applyVolume();
    selectTrack(0, false);
    if (AC) msg.textContent = "Wähle ein Stück und drücke Abspielen. Der Ton startet erst nach deiner Eingabe.";
  }

  WM.register("music", { title: "Musik", w: 700, h: 500, single: true, open: open });

  window.MusicApp = { buildEvents: buildEvents, TRACKS: TRACKS, mulberry32: mulberry32 };
})();
