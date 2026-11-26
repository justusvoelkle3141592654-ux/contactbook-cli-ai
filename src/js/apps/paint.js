/* apps/paint.js — Paint: Pinsel, Radierer, Linie/Rechteck/Ellipse, Undo/Redo (25 Schritte), PNG-Export, Speichern nach /Pictures. */
(function () {
  "use strict";

  var MAX_UNDO = 25;
  var TOOLS = [
    { id: "pen", label: "Pinsel", icon: "edit" },
    { id: "eraser", label: "Radierer", icon: "minus" },
    { id: "line", label: "Linie", icon: "text" },
    { id: "rect", label: "Rechteck", icon: "maximize" },
    { id: "ellipse", label: "Ellipse", icon: "globe" }
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function open(ctx, opts) {
    opts = opts || {};
    var root = el("div", "paint");
    root.tabIndex = -1;
    var bar = el("div", "paint-bar");
    var toolGroup = el("div", "seg paint-tools");
    toolGroup.setAttribute("role", "radiogroup");
    toolGroup.setAttribute("aria-label", "Werkzeug");
    var tool = "pen";
    var toolBtns = {};
    TOOLS.forEach(function (t) {
      var b = el("button", "btn-icon paint-tool");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", t.label);
      b.title = t.label;
      b.innerHTML = Icons.svg(t.icon);
      b.addEventListener("click", function () {
        setTool(t.id);
      });
      toolBtns[t.id] = b;
      toolGroup.appendChild(b);
    });
    bar.appendChild(toolGroup);

    var color = document.createElement("input");
    color.type = "color";
    color.value = "#5b8cff";
    color.className = "paint-color";
    color.setAttribute("aria-label", "Farbe");
    bar.appendChild(color);

    var size = document.createElement("input");
    size.type = "range";
    size.min = "1";
    size.max = "40";
    size.value = "6";
    size.className = "range paint-size";
    size.setAttribute("aria-label", "Strichstärke");
    bar.appendChild(size);
    var sizeVal = el("span", "num paint-size-val", "6 px");
    bar.appendChild(sizeVal);

    var spacer = el("div", "grow");
    bar.appendChild(spacer);

    var bUndo = iconBtn("back", "Rückgängig (Strg+Z)", undo);
    var bRedo = iconBtn("forward", "Wiederholen (Strg+Y)", redo);
    var bPng = iconBtn("download", "Als PNG herunterladen", exportPng);
    var bSave = iconBtn("image", "In Bilder speichern", saveToPictures);
    bar.appendChild(bUndo);
    bar.appendChild(bRedo);
    bar.appendChild(bPng);
    bar.appendChild(bSave);
    root.appendChild(bar);

    var stage = el("div", "paint-stage");
    var cv = document.createElement("canvas");
    cv.className = "paint-canvas";
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", "Zeichenfläche");
    stage.appendChild(cv);
    root.appendChild(stage);
    var status = el("div", "paint-status num");
    status.setAttribute("role", "status");
    root.appendChild(status);
    ctx.body.appendChild(root);

    function iconBtn(icon, label, fn) {
      var b = el("button", "btn-icon");
      b.type = "button";
      b.title = label;
      b.setAttribute("aria-label", label);
      b.innerHTML = Icons.svg(icon);
      b.addEventListener("click", fn);
      return b;
    }

    var c2d = cv.getContext("2d", { willReadFrequently: true }); // Undo-Snapshots werden oft gelesen
    var undoStack = [], redoStack = [];
    var drawing = null; // { start:{x,y}, base: ImageData, last:{x,y} }
    var disposed = false;

    function fillWhite() {
      c2d.save();
      c2d.globalCompositeOperation = "source-over";
      c2d.fillStyle = "#ffffff";
      c2d.fillRect(0, 0, cv.width, cv.height);
      c2d.restore();
    }

    function setTool(id) {
      tool = id;
      Object.keys(toolBtns).forEach(function (k) {
        var on = k === id;
        toolBtns[k].classList.toggle("is-on", on);
        toolBtns[k].setAttribute("aria-checked", on ? "true" : "false");
      });
    }

    function updateButtons() {
      bUndo.disabled = !undoStack.length;
      bRedo.disabled = !redoStack.length;
      status.textContent = undoStack.length + " Schritte rückgängig möglich";
    }

    function snapshot() {
      return c2d.getImageData(0, 0, cv.width, cv.height);
    }

    function pushUndo() {
      undoStack.push(snapshot());
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack = [];
      updateButtons();
    }

    function undo() {
      if (!undoStack.length) return;
      redoStack.push(snapshot());
      c2d.putImageData(undoStack.pop(), 0, 0);
      updateButtons();
    }

    function redo() {
      if (!redoStack.length) return;
      undoStack.push(snapshot());
      c2d.putImageData(redoStack.pop(), 0, 0);
      updateButtons();
    }

    function pos(e) {
      var r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    function applyStyle() {
      c2d.lineCap = "round";
      c2d.lineJoin = "round";
      c2d.lineWidth = Number(size.value);
      if (tool === "eraser") {
        c2d.globalCompositeOperation = "source-over";
        c2d.strokeStyle = "#ffffff";
      } else {
        c2d.globalCompositeOperation = "source-over";
        c2d.strokeStyle = color.value;
      }
      c2d.fillStyle = color.value;
    }

    function drawShape(from, to) {
      c2d.beginPath();
      if (tool === "line") {
        c2d.moveTo(from.x, from.y);
        c2d.lineTo(to.x, to.y);
      } else if (tool === "rect") {
        c2d.rect(Math.min(from.x, to.x), Math.min(from.y, to.y), Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      } else if (tool === "ellipse") {
        c2d.ellipse((from.x + to.x) / 2, (from.y + to.y) / 2, Math.abs(to.x - from.x) / 2, Math.abs(to.y - from.y) / 2, 0, 0, Math.PI * 2);
      }
      c2d.stroke();
    }

    function onDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      var p = pos(e);
      pushUndo();
      applyStyle();
      if (tool === "pen" || tool === "eraser") {
        drawing = { mode: "free", last: p };
        c2d.beginPath();
        c2d.moveTo(p.x, p.y);
        c2d.lineTo(p.x + 0.01, p.y + 0.01);
        c2d.stroke();
      } else {
        drawing = { mode: "shape", start: p, base: snapshot() };
      }
    }

    function onMove(e) {
      if (!drawing) return;
      var p = pos(e);
      if (drawing.mode === "free") {
        applyStyle();
        c2d.beginPath();
        c2d.moveTo(drawing.last.x, drawing.last.y);
        c2d.lineTo(p.x, p.y);
        c2d.stroke();
        drawing.last = p;
      } else {
        c2d.putImageData(drawing.base, 0, 0);
        applyStyle();
        drawShape(drawing.start, p);
        drawing.end = p;
      }
    }

    function onUp(e) {
      if (!drawing) return;
      if (drawing.mode === "shape") {
        var end = pos(e);
        c2d.putImageData(drawing.base, 0, 0);
        applyStyle();
        drawShape(drawing.start, end);
      }
      drawing = null;
      updateButtons();
      try {
        cv.releasePointerCapture(e.pointerId);
      } catch (err) { /* ignorieren */ }
    }

    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);

    /* Größe: Inhalt bleibt beim Resize erhalten (oben links verankert) */
    function resizeTo() {
      if (disposed) return;
      var w = Math.max(64, Math.floor(stage.clientWidth));
      var h = Math.max(64, Math.floor(stage.clientHeight));
      if (w === cv.width && h === cv.height) return;
      var keep = document.createElement("canvas");
      keep.width = cv.width;
      keep.height = cv.height;
      if (cv.width && cv.height) keep.getContext("2d").drawImage(cv, 0, 0);
      cv.width = w;
      cv.height = h;
      cv.style.width = w + "px";
      cv.style.height = h + "px";
      fillWhite();
      if (keep.width && keep.height) c2d.drawImage(keep, 0, 0);
      // Historie passt nicht mehr zur Größe
      undoStack = [];
      redoStack = [];
      updateButtons();
    }

    var ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(resizeTo);
      ro.observe(stage);
    } else {
      window.addEventListener("resize", resizeTo);
    }

    size.addEventListener("input", function () {
      sizeVal.textContent = size.value + " px";
    });

    /* Export */
    function dataUrl() {
      return cv.toDataURL("image/png");
    }
    function exportPng() {
      var a = document.createElement("a");
      a.href = dataUrl();
      a.download = "zeichnung.png";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 0);
      ctx.notify("PNG heruntergeladen", "zeichnung.png");
    }
    function saveToPictures() {
      Menus.prompt({ title: "In Bilder speichern", value: "Zeichnung.png", ok: "Speichern", validate: function (v) {
        return /\.png$/i.test(v) ? null : "Der Name muss auf .png enden.";
      } }).then(function (name) {
        if (!name) return;
        if (!VFS.stat("/Pictures")) {
          try {
            VFS.mkdir("/Pictures", "/");
          } catch (e) { /* ignorieren */ }
        }
        try {
          VFS.write("/Pictures/" + name, dataUrl(), { mime: "image/png" });
          ctx.notify("Gespeichert", "/Pictures/" + name);
        } catch (e) {
          Kernel.report(e, "paint.save");
          Menus.alert({ title: "Speichern fehlgeschlagen", text: "Das Bild konnte nicht gespeichert werden. Eventuell ist der Speicher voll." });
        }
      });
    }

    /* Tastatur */
    root.addEventListener("keydown", function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key === "y" || e.key === "Y") {
        e.preventDefault();
        redo();
      }
    });

    // Initialisierung
    setTool("pen");
    updateButtons();
    size.addEventListener("keydown", function (e) {
      e.stopPropagation();
    });
    root.addEventListener("pointerdown", function () {
      // Tastatur-Kürzel gelten für das Fenster, wenn es Fokus hat
      if (document.activeElement !== root) root.focus({ preventScroll: true });
    });
    resizeTo();
    if (!cv.width) {
      cv.width = 640;
      cv.height = 400;
      fillWhite();
    }
    ctx.onDispose(function () {
      disposed = true;
      if (ro) ro.disconnect();
      window.removeEventListener("resize", resizeTo);
      cv.width = 0;
      cv.height = 0;
      undoStack = [];
      redoStack = [];
    });
    root.focus({ preventScroll: true });
    if (opts.file) {
      // Bild aus VFS laden (Standard-Einstieg aus Dateimanager)
      var node = VFS.stat(opts.file);
      if (node && VFS.isImage(node)) {
        var img = new Image();
        img.onload = function () {
          pushUndo();
          var s = Math.min(cv.width / img.width, cv.height / img.height, 1);
          c2d.drawImage(img, 0, 0, img.width * s, img.height * s);
        };
        img.src = node.content;
      }
    }
  }

  WM.register("paint", { title: "Paint", w: 820, h: 580, single: false, open: open });
})();
