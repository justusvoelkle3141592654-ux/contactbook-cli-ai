/* apps/monitor.js — Systemmonitor. CPU/RAM sind SIMULIERT (gekennzeichnet). FPS und JS-Heap sind echt. Prozesse = echte Fenster + System. */
(function () {
  "use strict";

  var WINDOW_SEC = 60;
  var SYSTEM_PROCS = [
    { name: "kernel", note: "Systemkern" },
    { name: "wm", note: "Fensterverwaltung" },
    { name: "shell", note: "Top-Bar und Dock" },
    { name: "vfs", note: "Dateisystem" },
    { name: "state", note: "Zustandsspeicher" }
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function open(ctx) {
    var root = el("div", "monitor");
    var cards = el("div", "mon-cards");
    function card(label, sim) {
      var c = el("div", "mon-card");
      c.appendChild(el("div", "mon-label", label));
      var v = el("div", "mon-val num", "–");
      c.appendChild(v);
      if (sim) c.appendChild(el("span", "badge-sim", "simuliert"));
      else c.appendChild(el("span", "badge-real", "echt"));
      cards.appendChild(c);
      return v;
    }
    var vCpu = card("CPU-Last", true);
    var vRam = card("Arbeitsspeicher", true);
    var vFps = card("Bildrate", false);
    var vHeap = card("JS-Heap", false);
    root.appendChild(cards);

    var chartWrap = el("div", "mon-chart-wrap");
    var cv = document.createElement("canvas");
    cv.className = "mon-chart";
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", "Verlauf CPU und Speicher, simuliert, letzte 60 Sekunden");
    chartWrap.appendChild(cv);
    var legend = el("div", "mon-legend");
    legend.appendChild(el("span", "mon-key mon-key-cpu", "CPU (simuliert)"));
    legend.appendChild(el("span", "mon-key mon-key-ram", "RAM (simuliert)"));
    chartWrap.appendChild(legend);
    root.appendChild(chartWrap);

    var tableWrap = el("div", "mon-table-wrap");
    var table = document.createElement("table");
    table.className = "mon-table";
    var thead = document.createElement("thead");
    var hr = document.createElement("tr");
    ["Prozess", "Art", "Zustand", ""].forEach(function (h) {
      var th = document.createElement("th");
      th.textContent = h;
      th.scope = "col";
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    root.appendChild(tableWrap);
    var note = el("p", "mon-note", "Prozessliste: geöffnete Fenster sind echt und lassen sich beenden. Systemprozesse sind eine Anzeige ohne Funktion.");
    root.appendChild(note);
    ctx.body.appendChild(root);

    var cpu = [], ram = [];
    var sampleIv = 0, raf = 0, frames = 0, lastFps = performance.now(), disposed = false;
    var cpuBase = 12 + Math.random() * 8;
    var ramBase = 34 + Math.random() * 6;
    var heapTimer = 0;

    function winCount() {
      return WM.count();
    }

    function sample() {
      var t = Date.now() / 1000;
      var load = cpuBase + 6 * Math.sin(t / 4) + winCount() * 2.5 + (Math.random() - 0.5) * 6;
      load = Math.max(3, Math.min(96, load));
      var mem = ramBase + winCount() * 2.2 + 3 * Math.sin(t / 9) + (Math.random() - 0.5) * 1.2;
      mem = Math.max(20, Math.min(92, mem));
      cpu.push(load);
      ram.push(mem);
      if (cpu.length > WINDOW_SEC) {
        cpu.shift();
        ram.shift();
      }
      vCpu.textContent = Math.round(load) + " %";
      vRam.textContent = Math.round(mem) + " %";
      drawChart();
    }

    function drawChart() {
      var c = cv.getContext("2d");
      if (!c) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      var pad = 8;
      var styles = getComputedStyle(root);
      var grid = styles.getPropertyValue("--stroke-soft").trim() || "rgba(255,255,255,.1)";
      var accent = styles.getPropertyValue("--accent").trim() || "#5b8cff";
      var text = styles.getPropertyValue("--text-3").trim() || "#888";
      c.strokeStyle = grid;
      c.lineWidth = 1;
      c.fillStyle = text;
      c.font = "11px system-ui, sans-serif";
      for (var g = 0; g <= 4; g++) {
        var y = pad + ((h - pad * 2) * g) / 4;
        c.beginPath();
        c.moveTo(pad + 24, Math.round(y) + 0.5);
        c.lineTo(w - pad, Math.round(y) + 0.5);
        c.stroke();
        c.fillText(String(100 - g * 25) + "%", 2, y + 4);
      }
      // 60-s-Fenster: rechts ist „jetzt“
      var plotW = w - pad - (pad + 24);
      var plotH = h - pad * 2;
      function line(data, color) {
        if (data.length < 2) return;
        c.beginPath();
        data.forEach(function (v, i) {
          var x = pad + 24 + (plotW * (WINDOW_SEC - data.length + i)) / (WINDOW_SEC - 1);
          var y = pad + plotH * (1 - v / 100);
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        });
        c.strokeStyle = color;
        c.lineWidth = 2;
        c.stroke();
      }
      line(ram, "rgba(154,124,255,.9)");
      line(cpu, accent);
    }

    function fpsLoop(now) {
      if (disposed) return;
      frames++;
      if (now - lastFps >= 1000) {
        vFps.textContent = String(Math.round((frames * 1000) / (now - lastFps))) + " fps";
        frames = 0;
        lastFps = now;
      }
      raf = requestAnimationFrame(fpsLoop);
    }

    function renderProcs() {
      tbody.innerHTML = "";
      WM.windows().forEach(function (w) {
        var tr = document.createElement("tr");
        tr.appendChild(el("td", null, w.title));
        tr.appendChild(el("td", null, "App"));
        tr.appendChild(el("td", null, w.minimized ? "minimiert" : w.focused ? "aktiv" : "Hintergrund"));
        var td = document.createElement("td");
        var b = el("button", "btn btn-sm btn-danger", "Beenden");
        b.type = "button";
        b.setAttribute("aria-label", w.title + " beenden");
        b.addEventListener("click", function () {
          var live = WM.get(w.id);
          if (live) WM.close(live);
          renderProcs();
        });
        td.appendChild(b);
        tr.appendChild(td);
        tbody.appendChild(tr);
      });
      SYSTEM_PROCS.forEach(function (p) {
        var tr = document.createElement("tr");
        tr.className = "is-system";
        tr.appendChild(el("td", "num", p.name + " · " + p.note));
        tr.appendChild(el("td", null, "System"));
        tr.appendChild(el("td", null, "läuft (simuliert)"));
        var td = document.createElement("td");
        var b = el("button", "btn btn-sm", "Beenden");
        b.type = "button";
        b.disabled = true;
        b.title = "Systemprozesse können hier nicht beendet werden";
        b.setAttribute("aria-label", p.name + " beenden, nicht verfügbar");
        td.appendChild(b);
        tr.appendChild(td);
        tbody.appendChild(tr);
      });
      if (!WM.count()) {
        var empty = document.createElement("tr");
        var cell = el("td", "mon-empty", "Keine App-Fenster geöffnet. Starte eine App aus dem Dock.");
        cell.colSpan = 4;
        empty.appendChild(cell);
        tbody.insertBefore(empty, tbody.firstChild);
      }
    }

    function readHeap() {
      if (performance && performance.memory) {
        vHeap.textContent = (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + " MB";
      } else {
        vHeap.textContent = "n. v.";
        vHeap.title = "Nur in Chromium verfügbar";
      }
    }

    sample();
    readHeap();
    renderProcs();
    sampleIv = setInterval(sample, 1000);
    heapTimer = setInterval(readHeap, 1500);
    raf = requestAnimationFrame(fpsLoop);
    var unsub = Kernel.on("wm-changed", renderProcs);
    var onResize = function () {
      drawChart();
    };
    window.addEventListener("resize", onResize);

    ctx.onDispose(function () {
      disposed = true;
      clearInterval(sampleIv);
      clearInterval(heapTimer);
      cancelAnimationFrame(raf);
      unsub();
      window.removeEventListener("resize", onResize);
    });
  }

  WM.register("monitor", { title: "Systemmonitor", w: 760, h: 560, single: true, open: open });
})();
