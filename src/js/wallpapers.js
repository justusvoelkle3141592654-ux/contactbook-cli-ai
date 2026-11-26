/* wallpapers.js — 12 rein prozedurale Hintergründe (CSS-Verläufe + Canvas). Keine externen Bilder. */
(function () {
  "use strict";

  // Jeder Eintrag hat ein CSS-Fallback (Thumbnail, reduced-motion). Vier haben zusätzlich eine Canvas-Animation.
  var LIST = [
    { id: "liquid-01", name: "Glasschleier I", family: "Liquid Glass", anim: null,
      css: "radial-gradient(60% 50% at 20% 30%, rgba(91,140,255,.55), transparent 70%), radial-gradient(50% 60% at 80% 70%, rgba(154,124,255,.45), transparent 70%), linear-gradient(160deg,#0b0d12,#141a2b 60%,#0b0d12)" },
    { id: "liquid-02", name: "Glasschleier II", family: "Liquid Glass", anim: null,
      css: "radial-gradient(45% 55% at 75% 25%, rgba(60,199,192,.42), transparent 70%), radial-gradient(55% 50% at 15% 80%, rgba(91,140,255,.38), transparent 70%), linear-gradient(200deg,#0a0f14,#111a22 55%,#0a0d12)" },
    { id: "liquid-03", name: "Schlieren", family: "Liquid Glass", anim: "blobs",
      css: "radial-gradient(40% 45% at 30% 40%, rgba(154,124,255,.5), transparent 70%), radial-gradient(40% 40% at 70% 60%, rgba(91,140,255,.45), transparent 70%), #0d1019" },
    { id: "liquid-04", name: "Perlmutt", family: "Liquid Glass", anim: null,
      css: "radial-gradient(60% 50% at 25% 30%, rgba(255,255,255,.9), transparent 70%), radial-gradient(50% 50% at 80% 75%, rgba(160,190,235,.55), transparent 70%), linear-gradient(160deg,#f4f5f7,#e3e8f0 60%,#f7f8fa)" },
    { id: "aurora-01", name: "Aurora Verlauf", family: "Aurora", anim: null,
      css: "conic-gradient(from 200deg at 50% 60%, #0b0d12, #1b3a5c, #3cc7c0, #5b8cff, #9a7cff, #0b0d12)" },
    { id: "aurora-02", name: "Aurora Bänder", family: "Aurora", anim: "aurora",
      css: "linear-gradient(120deg, #0b0d12 0%, #123046 30%, #2a7d7a 52%, #5b4fb0 72%, #0b0d12 100%)" },
    { id: "aurora-03", name: "Abstrakt 3D", family: "Aurora", anim: null,
      css: "linear-gradient(135deg, rgba(240,179,90,.35) 0%, transparent 40%), linear-gradient(315deg, rgba(240,123,168,.35) 0%, transparent 45%), linear-gradient(180deg,#10131b,#1d1530)" },
    { id: "aurora-04", name: "Polarlicht", family: "Aurora", anim: null,
      css: "radial-gradient(70% 40% at 30% 100%, rgba(60,199,192,.45), transparent 70%), radial-gradient(50% 35% at 80% 100%, rgba(154,124,255,.4), transparent 70%), linear-gradient(180deg,#070a12,#0f1a2a)" },
    { id: "nacht-glas", name: "Nachtlandschaft", family: "Landschaft", anim: null,
      css: "linear-gradient(to bottom, #0b0d12 0%, #1a2438 55%, #2d3f63 70%, #0b0d12 70.2%), radial-gradient(30% 25% at 70% 40%, rgba(255,255,255,.12), transparent 70%)" },
    { id: "licht-glas", name: "Hell-Landschaft", family: "Landschaft", anim: null,
      css: "linear-gradient(to bottom, #eef3fb 0%, #dfe8f5 60%, #c7d6ea 60.2%, #b5c8e2 100%)" },
    { id: "welle-01", name: "Lichtwellen", family: "Lichtwellen", anim: "waves",
      css: "linear-gradient(180deg, #0b0d12 0%, #15203a 60%, #1f3b63 100%)" },
    { id: "welle-02", name: "Lichtstrahlen", family: "Lichtwellen", anim: "rays",
      css: "radial-gradient(60% 80% at 50% 0%, rgba(240,179,90,.35), transparent 70%), linear-gradient(180deg,#0d0f16,#1a1622)" }
  ];

  var canvas = null, ctx = null, current = null, raf = 0, startT = 0, running = false;
  var reduceQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  function find(id) {
    for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i];
    return null;
  }

  var drawers = {
    blobs: function (c, w, h, t) {
      var cols = ["154,124,255", "91,140,255", "60,199,192"];
      for (var i = 0; i < 4; i++) {
        var x = w * (0.5 + 0.35 * Math.sin(t * 0.00005 * (i + 1) + i));
        var y = h * (0.5 + 0.3 * Math.cos(t * 0.00004 * (i + 2) + i * 1.7));
        var r = Math.max(w, h) * (0.28 + 0.08 * Math.sin(t * 0.0001 + i));
        var g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(" + cols[i % 3] + ",.45)");
        g.addColorStop(1, "rgba(" + cols[i % 3] + ",0)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
    },
    aurora: function (c, w, h, t) {
      var bands = ["60,199,192", "91,140,255", "154,124,255"];
      for (var b = 0; b < 3; b++) {
        c.beginPath();
        c.moveTo(0, h);
        for (var x = 0; x <= w; x += Math.max(8, w / 60)) {
          var y = h * (0.35 + 0.12 * b) + Math.sin(x / w * 5 + t * 0.0007 + b) * h * 0.09 + Math.sin(x / w * 2.1 - t * 0.0004) * h * 0.05;
          c.lineTo(x, y);
        }
        c.lineTo(w, h);
        c.closePath();
        c.fillStyle = "rgba(" + bands[b] + ",.22)";
        c.fill();
      }
    },
    waves: function (c, w, h, t) {
      c.lineWidth = 2;
      for (var k = 0; k < 9; k++) {
        c.beginPath();
        for (var x = 0; x <= w; x += Math.max(10, w / 80)) {
          var y = h * (0.2 + k * 0.08) + Math.sin(x * 0.006 + t * 0.001 + k * 0.5) * 36 + Math.sin(x * 0.002 - t * 0.0006) * 22;
          if (x === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.strokeStyle = "rgba(160,200,255," + (0.08 + (k % 3) * 0.04).toFixed(2) + ")";
        c.stroke();
      }
    },
    rays: function (c, w, h, t) {
      var ox = w / 2, oy = -h * 0.1;
      for (var i = 0; i < 12; i++) {
        var a = t * 0.00015 + i * (Math.PI * 2 / 12);
        c.beginPath();
        c.moveTo(ox, oy);
        c.lineTo(ox + Math.cos(a) * w * 1.5, oy + Math.sin(a) * h * 1.5);
        c.lineTo(ox + Math.cos(a + 0.09) * w * 1.5, oy + Math.sin(a + 0.09) * h * 1.5);
        c.closePath();
        c.fillStyle = "rgba(240,179,90," + (0.05 + (i % 2) * 0.03).toFixed(2) + ")";
        c.fill();
      }
    }
  };

  function sizeCanvas() {
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now) {
    raf = 0;
    if (!running || !current || !current.anim || !ctx) return;
    var w = window.innerWidth, h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    drawers[current.anim](ctx, w, h, now - startT);
    raf = requestAnimationFrame(frame);
  }

  function animAllowed() {
    if (reduceQuery && reduceQuery.matches) return false;
    if (document.documentElement.getAttribute("data-reduce") === "1") return false;
    return !document.hidden;
  }

  function syncLoop() {
    var want = !!(current && current.anim && animAllowed());
    if (want && !running) {
      running = true;
      startT = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!want && running) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  /** Setzt den Hintergrund. Unbekannte IDs fallen auf den Default zurück. */
  function apply(id) {
    var wp = find(id) || find("aurora-02");
    current = wp;
    var stage = document.getElementById("wallpaper");
    if (stage) stage.style.backgroundImage = wp.css;
    if (canvas) {
      canvas.hidden = !wp.anim;
      if (wp.anim && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    syncLoop();
    return wp.id;
  }

  function init() {
    canvas = document.getElementById("wp-canvas");
    if (canvas && canvas.getContext) ctx = canvas.getContext("2d");
    sizeCanvas();
    window.addEventListener("resize", sizeCanvas);
    document.addEventListener("visibilitychange", syncLoop);
    if (reduceQuery && reduceQuery.addEventListener) reduceQuery.addEventListener("change", syncLoop);
    Kernel.on("ui-applied", syncLoop);
  }

  window.Wallpapers = {
    LIST: LIST,
    find: find,
    apply: apply,
    init: init,
    /** Inline-Style für Thumbnails (statische CSS-Vorschau). */
    thumbCss: function (id) {
      var w = find(id);
      return w ? w.css : "";
    },
    current: function () {
      return current ? current.id : null;
    },
    isAnimating: function () {
      return running;
    }
  };
})();
