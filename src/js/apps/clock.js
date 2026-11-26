/* apps/clock.js — Uhr & Kalender: Weltuhr (Intl), Stoppuhr mit Runden (ms), Timer mit Signal, Monatskalender. */
(function () {
  "use strict";

  var CITIES = [
    { name: "Berlin", tz: "Europe/Berlin" },
    { name: "London", tz: "Europe/London" },
    { name: "New York", tz: "America/New_York" },
    { name: "Tokio", tz: "Asia/Tokyo" },
    { name: "Sydney", tz: "Australia/Sydney" }
  ];
  var MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

  var runningTimers = {};   // Instanz-ID -> true
  var instanceSeq = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  /** Wochentags-Offset mit Montag = 0. */
  function monthOffset(year, month) {
    return (new Date(year, month, 1).getDay() + 6) % 7;
  }
  function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
  }
  /** ISO-Kalenderwoche. */
  function isoWeek(d) {
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / 86400000 + 1) / 7);
  }
  function dayOfYear(d) {
    var start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - start) / 86400000);
  }

  /** Kurzer Signalton über WebAudio. Lautstärke aus den Einstellungen. */
  function beep() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var ctx = null;
    try {
      ctx = new AC();
      var vol = State.get("ui.volume") * 0.18;
      [0, 0.28, 0.56].forEach(function (t) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), ctx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(ctx.currentTime + t);
        o.stop(ctx.currentTime + t + 0.22);
      });
      setTimeout(function () {
        if (ctx && ctx.close) ctx.close();
      }, 1200);
    } catch (e) {
      if (ctx && ctx.close) ctx.close();
      Kernel.report(e, "clock.beep");
    }
  }

  function open(ctx) {
    var instId = ++instanceSeq;
    var root = el("div", "clock-app");
    var tabs = el("div", "seg clock-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Bereiche");
    var panels = el("div", "clock-panels");
    root.appendChild(tabs);
    root.appendChild(panels);
    ctx.body.appendChild(root);

    var timers = []; // Aufräumen
    var sections = {
      world: { label: "Weltuhr", build: buildWorld },
      stop: { label: "Stoppuhr", build: buildStop },
      timer: { label: "Timer", build: buildTimer },
      cal: { label: "Kalender", build: buildCal }
    };
    var tabBtns = {}, panelEls = {}, cleanups = {};

    Object.keys(sections).forEach(function (k) {
      var b = el("button", "seg-item", sections[k].label);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.id = "clk-tab-" + instId + "-" + k;
      b.addEventListener("click", function () {
        show(k);
      });
      b.addEventListener("keydown", function (e) {
        var keys = Object.keys(sections);
        var i = keys.indexOf(k);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          var n = e.key === "ArrowRight" ? (i + 1) % keys.length : (i - 1 + keys.length) % keys.length;
          tabBtns[keys[n]].focus();
          show(keys[n]);
        }
      });
      tabBtns[k] = b;
      tabs.appendChild(b);
      var p = el("section", "clock-panel");
      p.setAttribute("role", "tabpanel");
      p.setAttribute("aria-labelledby", b.id);
      p.hidden = true;
      panelEls[k] = p;
      panels.appendChild(p);
    });

    var built = {};
    function show(k) {
      Object.keys(tabBtns).forEach(function (x) {
        var on = x === k;
        tabBtns[x].classList.toggle("is-on", on);
        tabBtns[x].setAttribute("aria-selected", on ? "true" : "false");
        tabBtns[x].tabIndex = on ? 0 : -1;
        panelEls[x].hidden = !on;
      });
      if (!built[k]) {
        built[k] = true;
        var c = sections[k].build(panelEls[k]);
        if (c) cleanups[k] = c;
      }
    }

    function buildWorld(host) {
      var list = el("ul", "world-list");
      var rows = CITIES.map(function (c) {
        var li = el("li", "world-row");
        li.appendChild(el("span", "world-city", c.name));
        var t = el("span", "world-time num");
        li.appendChild(t);
        var d = el("span", "world-date");
        li.appendChild(d);
        list.appendChild(li);
        return { t: t, d: d, tz: c.tz };
      });
      host.appendChild(el("p", "clock-lead", "Lokale Zeit in fünf Städten, Zeitzonen über Intl.DateTimeFormat."));
      host.appendChild(list);
      var fmtT = null, fmtD = null;
      try {
        fmtT = rows.map(function (r) {
          return new Intl.DateTimeFormat("de-DE", { timeZone: r.tz, hour: "2-digit", minute: "2-digit", second: "2-digit" });
        });
        fmtD = rows.map(function (r) {
          return new Intl.DateTimeFormat("de-DE", { timeZone: r.tz, weekday: "short", day: "numeric", month: "short" });
        });
      } catch (e) {
        fmtT = null;
      }
      function tick() {
        var now = new Date();
        rows.forEach(function (r, i) {
          if (fmtT) {
            r.t.textContent = fmtT[i].format(now);
            r.d.textContent = fmtD[i].format(now);
          } else {
            r.t.textContent = pad2(now.getUTCHours()) + ":" + pad2(now.getUTCMinutes()) + ":" + pad2(now.getUTCSeconds()) + " UTC";
            r.d.textContent = "Zeitzone nicht verfügbar";
          }
        });
      }
      tick();
      var iv = setInterval(tick, 1000);
      return function () {
        clearInterval(iv);
      };
    }

    function buildStop(host) {
      var elapsed = 0, startedAt = 0, running = false, laps = [], raf = 0;
      var disp = el("div", "stop-display num", "00:00.000");
      disp.setAttribute("role", "timer");
      host.appendChild(disp);
      var bar = el("div", "btn-row");
      var bStart = el("button", "btn btn-primary", "Start");
      var bLap = el("button", "btn", "Runde");
      var bReset = el("button", "btn", "Zurücksetzen");
      bar.appendChild(bStart);
      bar.appendChild(bLap);
      bar.appendChild(bReset);
      host.appendChild(bar);
      var lapList = el("ol", "lap-list");
      lapList.setAttribute("aria-label", "Rundenzeiten");
      host.appendChild(lapList);

      function fmt(ms) {
        var m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), x = Math.floor(ms % 1000);
        return pad2(m) + ":" + pad2(s) + "." + (x < 100 ? (x < 10 ? "00" : "0") : "") + x;
      }
      function now() {
        return running ? elapsed + (performance.now() - startedAt) : elapsed;
      }
      function paint() {
        disp.textContent = fmt(now());
        if (running) raf = requestAnimationFrame(paint);
      }
      function toggle() {
        if (running) {
          elapsed = now();
          running = false;
          cancelAnimationFrame(raf);
          bStart.textContent = "Weiter";
          bStart.classList.add("btn-primary");
        } else {
          startedAt = performance.now();
          running = true;
          bStart.textContent = "Stopp";
          bStart.classList.remove("btn-primary");
          paint();
        }
        bLap.disabled = !running;
      }
      bStart.addEventListener("click", toggle);
      bLap.addEventListener("click", function () {
        var t = now();
        var prev = laps.length ? laps[laps.length - 1] : 0;
        laps.push(t);
        var li = el("li", "lap-row");
        li.appendChild(el("span", "lap-n", "Runde " + laps.length));
        li.appendChild(el("span", "num", fmt(t - prev)));
        li.appendChild(el("span", "num lap-total", fmt(t)));
        lapList.insertBefore(li, lapList.firstChild);
      });
      bReset.addEventListener("click", function () {
        running = false;
        cancelAnimationFrame(raf);
        elapsed = 0;
        laps = [];
        lapList.innerHTML = "";
        bStart.textContent = "Start";
        bStart.classList.add("btn-primary");
        bLap.disabled = true;
        disp.textContent = fmt(0);
      });
      bLap.disabled = true;
      disp.textContent = fmt(0);
      return function () {
        running = false;
        cancelAnimationFrame(raf);
      };
    }

    function buildTimer(host) {
      var endAt = 0, left = 0, state = "idle", iv = 0;
      var inputs = el("div", "timer-inputs");
      function num(label, max, val) {
        var w = el("label", "timer-field");
        w.appendChild(el("span", "timer-field-l", label));
        var i = document.createElement("input");
        i.type = "number";
        i.min = "0";
        i.max = String(max);
        i.value = String(val);
        i.className = "field timer-num num";
        i.setAttribute("aria-label", label);
        w.appendChild(i);
        inputs.appendChild(w);
        return i;
      }
      var hI = num("Std", 23, 0), mI = num("Min", 59, 5), sI = num("Sek", 59, 0);
      host.appendChild(inputs);
      var disp = el("div", "stop-display num", "00:05:00");
      disp.setAttribute("role", "timer");
      host.appendChild(disp);
      var bar = el("div", "btn-row");
      var bStart = el("button", "btn btn-primary", "Start");
      var bReset = el("button", "btn", "Zurücksetzen");
      bar.appendChild(bStart);
      bar.appendChild(bReset);
      host.appendChild(bar);
      var msg = el("p", "timer-msg");
      msg.setAttribute("role", "status");
      host.appendChild(msg);

      function totalFromInputs() {
        var h = clampI(hI.value, 23), m = clampI(mI.value, 59), s = clampI(sI.value, 59);
        return (h * 3600 + m * 60 + s) * 1000;
      }
      function clampI(v, max) {
        var n = Math.floor(Number(v));
        if (isNaN(n) || n < 0) return 0;
        return Math.min(max, n);
      }
      function fmt(ms) {
        var t = Math.ceil(ms / 1000);
        return pad2(Math.floor(t / 3600)) + ":" + pad2(Math.floor((t % 3600) / 60)) + ":" + pad2(t % 60);
      }
      function setRunning(on) {
        if (on) runningTimers[instId] = true;
        else delete runningTimers[instId];
        Kernel.emit("timers-changed", Object.keys(runningTimers).length);
      }
      function tick() {
        var rem = endAt - Date.now();
        if (rem <= 0) {
          finish();
          return;
        }
        disp.textContent = fmt(rem);
      }
      function finish() {
        clearInterval(iv);
        state = "idle";
        setRunning(false);
        disp.textContent = "00:00:00";
        bStart.textContent = "Start";
        msg.textContent = "Zeit ist abgelaufen.";
        beep();
        ctx.notify("Timer abgelaufen", "Dein Timer ist fertig.");
      }
      bStart.addEventListener("click", function () {
        if (state === "running") {
          left = endAt - Date.now();
          clearInterval(iv);
          state = "paused";
          setRunning(false);
          bStart.textContent = "Weiter";
          return;
        }
        if (state === "idle") left = totalFromInputs();
        if (left <= 0) {
          msg.textContent = "Bitte eine Zeit größer als 0 eingeben.";
          return;
        }
        endAt = Date.now() + left;
        state = "running";
        setRunning(true);
        msg.textContent = "";
        bStart.textContent = "Pause";
        tick();
        iv = setInterval(tick, 250);
      });
      bReset.addEventListener("click", function () {
        clearInterval(iv);
        state = "idle";
        left = 0;
        setRunning(false);
        bStart.textContent = "Start";
        msg.textContent = "";
        disp.textContent = fmt(totalFromInputs());
      });
      [hI, mI, sI].forEach(function (i) {
        i.addEventListener("input", function () {
          if (state === "idle") disp.textContent = fmt(totalFromInputs());
        });
      });
      disp.textContent = fmt(totalFromInputs());
      return function () {
        clearInterval(iv);
        setRunning(false);
      };
    }

    function buildCal(host) {
      var today = new Date();
      var view = { y: today.getFullYear(), m: today.getMonth() };
      var sel = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      var head = el("div", "cal-head");
      var bPrev = el("button", "btn-icon");
      bPrev.type = "button";
      bPrev.setAttribute("aria-label", "Vorheriger Monat");
      bPrev.innerHTML = Icons.svg("chev-left");
      var title = el("h3", "cal-title");
      title.setAttribute("aria-live", "polite");
      var bNext = el("button", "btn-icon");
      bNext.type = "button";
      bNext.setAttribute("aria-label", "Nächster Monat");
      bNext.innerHTML = Icons.svg("chev-right");
      var bToday = el("button", "btn", "Heute");
      bToday.type = "button";
      head.appendChild(bPrev);
      head.appendChild(title);
      head.appendChild(bNext);
      head.appendChild(bToday);
      host.appendChild(head);

      var grid = el("div", "cal-grid");
      grid.setAttribute("role", "grid");
      grid.setAttribute("aria-label", "Monatsansicht");
      host.appendChild(grid);
      var detail = el("div", "cal-detail");
      detail.setAttribute("role", "status");
      host.appendChild(detail);

      function sameDay(a, b) {
        return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
      }
      function renderGrid() {
        title.textContent = MONTHS[view.m] + " " + view.y;
        grid.innerHTML = "";
        ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].forEach(function (w) {
          grid.appendChild(el("div", "cal-wd", w));
        });
        var off = monthOffset(view.y, view.m), n = daysInMonth(view.y, view.m);
        for (var i = 0; i < off; i++) grid.appendChild(el("div", "cal-cell is-empty"));
        for (var d = 1; d <= n; d++) {
          var date = new Date(view.y, view.m, d);
          var b = el("button", "cal-cell", String(d));
          b.type = "button";
          b.setAttribute("aria-label", WEEKDAYS[(date.getDay() + 6) % 7] + ", " + d + ". " + MONTHS[view.m] + " " + view.y);
          if (sameDay(date, today)) b.classList.add("is-today");
          if (sameDay(date, sel)) {
            b.classList.add("is-sel");
            b.setAttribute("aria-pressed", "true");
          }
          (function (dt) {
            b.addEventListener("click", function () {
              sel = dt;
              renderGrid();
              renderDetail();
            });
          })(date);
          grid.appendChild(b);
        }
        renderDetail();
      }
      function renderDetail() {
        var wd = WEEKDAYS[(sel.getDay() + 6) % 7];
        var left = Math.round((new Date(sel.getFullYear(), 11, 31) - sel) / 86400000);
        detail.textContent = wd + ", " + sel.getDate() + ". " + MONTHS[sel.getMonth()] + " " + sel.getFullYear() +
          " · KW " + isoWeek(sel) + " · Tag " + dayOfYear(sel) + " des Jahres · noch " + left + " Tage bis Jahresende";
      }
      function shift(dm) {
        var d = new Date(view.y, view.m + dm, 1);
        view = { y: d.getFullYear(), m: d.getMonth() };
        renderGrid();
      }
      bPrev.addEventListener("click", function () {
        shift(-1);
      });
      bNext.addEventListener("click", function () {
        shift(1);
      });
      bToday.addEventListener("click", function () {
        view = { y: today.getFullYear(), m: today.getMonth() };
        sel = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        renderGrid();
      });
      grid.addEventListener("keydown", function (e) {
        var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
        if (step === undefined) return;
        e.preventDefault();
        sel = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() + step);
        if (sel.getMonth() !== view.m || sel.getFullYear() !== view.y) view = { y: sel.getFullYear(), m: sel.getMonth() };
        renderGrid();
        var cells = grid.querySelectorAll(".cal-cell:not(.is-empty)");
        if (cells[sel.getDate() - 1]) cells[sel.getDate() - 1].focus();
      });
      renderGrid();
      return null;
    }

    show("world");
    var unsub = function () {
      Object.keys(cleanups).forEach(function (k) {
        if (typeof cleanups[k] === "function") cleanups[k]();
      });
      delete runningTimers[instId];
      Kernel.emit("timers-changed", Object.keys(runningTimers).length);
    };
    ctx.onDispose(unsub);
  }

  WM.register("clock", { title: "Uhr & Kalender", w: 680, h: 560, single: true, open: open });

  window.Clock = { monthOffset: monthOffset, daysInMonth: daysInMonth, isoWeek: isoWeek, beep: beep };
})();
