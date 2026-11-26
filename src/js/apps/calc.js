/* apps/calc.js — Taschenrechner. Eigener Parser (rekursiver Abstieg, kein eval): Rangfolge, ^ rechtsassoziativ, Fehlerzustände. */
(function () {
  "use strict";

  var CONSTS = { pi: Math.PI, e: Math.E };
  var MSG = {
    SYNTAX: "Ungültige Eingabe",
    DIV0: "Division durch 0",
    RANGE: "Ergebnis zu groß",
    DOMAIN: "Außerhalb des Definitionsbereichs"
  };

  function fail(code) {
    var e = new Error(MSG[code] || code);
    e.code = code;
    return e;
  }

  // Trig-Funktionen bekommen (x, deg); bei deg wird in Grad gerechnet.
  var FUNCS = {
    sin: function (x, d) { return Math.sin(d ? x * Math.PI / 180 : x); },
    cos: function (x, d) { return Math.cos(d ? x * Math.PI / 180 : x); },
    tan: function (x, d) { return Math.tan(d ? x * Math.PI / 180 : x); },
    asin: function (x, d) { if (x < -1 || x > 1) throw fail("DOMAIN"); var r = Math.asin(x); return d ? r * 180 / Math.PI : r; },
    acos: function (x, d) { if (x < -1 || x > 1) throw fail("DOMAIN"); var r = Math.acos(x); return d ? r * 180 / Math.PI : r; },
    atan: function (x, d) { var r = Math.atan(x); return d ? r * 180 / Math.PI : r; },
    log: function (x) { if (x <= 0) throw fail("DOMAIN"); return Math.log10(x); },
    ln: function (x) { if (x <= 0) throw fail("DOMAIN"); return Math.log(x); },
    sqrt: function (x) { if (x < 0) throw fail("DOMAIN"); return Math.sqrt(x); }
  };
  /** Ersetzt Anzeigezeichen durch Parser-Syntax. */
  function normalize(src) {
    return String(src || "")
      .replace(/×|·/g, "*")
      .replace(/÷/g, "/")
      .replace(/−/g, "-")
      .replace(/√/g, "sqrt")
      .replace(/²/g, "^2")
      .replace(/π/g, "pi")
      .replace(/\s+/g, "");
  }

  function tokenize(s) {
    var toks = [], i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      var m;
      if ((m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)))) {
        toks.push({ t: "num", v: parseFloat(m[1]) });
        i += m[1].length;
      } else if ((m = /^[a-zA-Z]+/.exec(s.slice(i)))) {
        var w = m[0].toLowerCase();
        if (Object.prototype.hasOwnProperty.call(CONSTS, w)) toks.push({ t: "const", v: w });
        else if (Object.prototype.hasOwnProperty.call(FUNCS, w)) toks.push({ t: "id", v: w });
        else throw fail("SYNTAX");
        i += m[0].length;
      } else if ("+-*/^%()".indexOf(c) >= 0) {
        toks.push({ t: "op", v: c });
        i++;
      } else {
        throw fail("SYNTAX");
      }
    }
    return toks;
  }

  /**
   * Wertet einen Ausdruck aus.
   * Grammatik: expr = term (('+'|'-') term)* ; term = unary (('*'|'/'|implizit) unary)* ;
   *            unary = ('-'|'+') unary | power ; power = postfix ('^' unary)? ; postfix = primary '%'* ;
   *            primary = num | const | func '(' expr ')' | '(' expr ')'
   * Gibt {value} oder wirft Fehler mit .code.
   */
  function evaluate(src, opts) {
    var deg = !!(opts && opts.deg);
    var toks = tokenize(normalize(src));
    if (!toks.length) return { empty: true, value: 0 };
    var pos = 0;

    function isOp(v) {
      var t = toks[pos];
      return !!t && t.t === "op" && t.v === v;
    }
    function startsPrimary(t) {
      return !!t && (t.t === "num" || t.t === "const" || t.t === "id" || (t.t === "op" && t.v === "("));
    }
    function closeParen() {
      if (isOp(")")) pos++;
      else if (pos < toks.length) throw fail("SYNTAX");
      // Fehlendes ")" am Ende wird toleriert (automatisch geschlossen)
    }
    function expr() {
      var v = term();
      while (isOp("+") || isOp("-")) {
        var op = toks[pos++].v;
        var r = term();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    }
    function term() {
      var v = unary();
      for (;;) {
        if (isOp("*") || isOp("/")) {
          var op = toks[pos++].v;
          var r = unary();
          if (op === "/") {
            if (r === 0) throw fail("DIV0");
            v = v / r;
          } else {
            v = v * r;
          }
        } else if (startsPrimary(toks[pos])) {
          v = v * unary(); // implizite Multiplikation: 2π, 2(3+1)
        } else {
          return v;
        }
      }
    }
    function unary() {
      if (isOp("-")) {
        pos++;
        return -unary();
      }
      if (isOp("+")) {
        pos++;
        return unary();
      }
      return power();
    }
    function power() {
      var base = postfix();
      if (isOp("^")) {
        pos++;
        return Math.pow(base, unary());
      }
      return base;
    }
    function postfix() {
      var v = primary();
      while (isOp("%")) {
        pos++;
        v = v / 100;
      }
      return v;
    }
    function primary() {
      var t = toks[pos];
      if (!t) throw fail("SYNTAX");
      if (t.t === "num") {
        pos++;
        return t.v;
      }
      if (t.t === "const") {
        pos++;
        return CONSTS[t.v];
      }
      if (t.t === "id") {
        pos++;
        if (!isOp("(")) throw fail("SYNTAX");
        pos++;
        var a = expr();
        closeParen();
        return FUNCS[t.v](a, deg);
      }
      if (isOp("(")) {
        pos++;
        var v = expr();
        closeParen();
        return v;
      }
      throw fail("SYNTAX");
    }

    var result = expr();
    if (pos !== toks.length) throw fail("SYNTAX");
    if (!isFinite(result)) throw fail("RANGE");
    return { value: result };
  }

  /** Anzeige: bis 12 signifikante Stellen, sonst wissenschaftlich. */
  function format(n) {
    if (n === 0 || Object.is(n, -0)) return "0";
    var a = Math.abs(n);
    if (a >= 1e12 || a < 1e-9) {
      return n.toExponential(8).replace(/\.?0+e/, "e").replace("e+", "e");
    }
    return String(Number(n.toPrecision(12)));
  }

  function errorText(e) {
    return e && e.code && MSG[e.code] ? MSG[e.code] : "Ungültige Eingabe";
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  var STD = [
    ["C", "clear", "fn"], ["⌫", "back", "fn"], ["±", "sign", "fn"], ["%", "%", "fn"], ["÷", "/", "op"],
    ["7", "7"], ["8", "8"], ["9", "9"], ["×", "*", "op"],
    ["4", "4"], ["5", "5"], ["6", "6"], ["−", "-", "op"],
    ["1", "1"], ["2", "2"], ["3", "3"], ["+", "+", "op"],
    ["0", "0"], [".", "."], ["(", "("], [")", ")"], ["=", "=", "eq"]
  ];
  var SCI = [
    ["sin", "sin("], ["cos", "cos("], ["tan", "tan("], ["π", "π"], ["e", "e"],
    ["asin", "asin("], ["acos", "acos("], ["atan", "atan("], ["x²", "^2"], ["x^y", "^"],
    ["ln", "ln("], ["log", "log("], ["√", "sqrt("], ["(", "("], [")", ")"]
  ];

  function open(ctx) {
    var state = { expr: "", result: "", error: "", justEval: false, deg: false, sci: false };
    var hist = State.get("calc.history") || [];

    var root = el("div", "calc");
    var top = el("div", "calc-top");
    var seg = el("div", "seg");
    seg.setAttribute("role", "radiogroup");
    seg.setAttribute("aria-label", "Modus");
    var bStd = segBtn("Standard", false), bSci = segBtn("Wissenschaftlich", true);
    seg.appendChild(bStd);
    seg.appendChild(bSci);
    top.appendChild(seg);
    var bDeg = el("button", "seg-item calc-deg", "RAD");
    bDeg.type = "button";
    bDeg.setAttribute("aria-label", "Winkelmodus: Bogenmaß, umschalten auf Grad");
    bDeg.addEventListener("click", function () {
      state.deg = !state.deg;
      bDeg.textContent = state.deg ? "DEG" : "RAD";
      bDeg.setAttribute("aria-label", "Winkelmodus: " + (state.deg ? "Grad" : "Bogenmaß") + ", umschalten");
      preview();
      render();
    });
    top.appendChild(bDeg);
    root.appendChild(top);

    var body = el("div", "calc-body");
    var main = el("div", "calc-main");
    var display = el("div", "calc-display");
    var exprEl = el("div", "calc-expr num");
    exprEl.setAttribute("aria-label", "Eingabe");
    var resEl = el("div", "calc-result num");
    resEl.setAttribute("role", "status");
    resEl.setAttribute("aria-live", "polite");
    display.appendChild(exprEl);
    display.appendChild(resEl);
    main.appendChild(display);
    var sci = el("div", "calc-sci");
    sci.hidden = true;
    var pad = el("div", "calc-pad");
    main.appendChild(sci);
    main.appendChild(pad);

    var side = el("aside", "calc-hist");
    side.setAttribute("aria-label", "Verlauf");
    side.appendChild(el("div", "side-title", "Verlauf"));
    var histList = el("ul", "calc-hist-list");
    side.appendChild(histList);

    body.appendChild(main);
    body.appendChild(side);
    root.appendChild(body);
    ctx.body.appendChild(root);

    function segBtn(label, isSci) {
      var b = el("button", "seg-item", label);
      b.type = "button";
      b.setAttribute("role", "radio");
      b.addEventListener("click", function () {
        setSci(isSci);
      });
      return b;
    }

    function setSci(on) {
      state.sci = on;
      bStd.setAttribute("aria-checked", on ? "false" : "true");
      bSci.setAttribute("aria-checked", on ? "true" : "false");
      bStd.classList.toggle("is-on", !on);
      bSci.classList.toggle("is-on", on);
      sci.hidden = !on;
    }

    function key(label, val, cls, ariaLabel) {
      var b = el("button", "calc-key " + (cls || ""), label);
      b.type = "button";
      if (ariaLabel) b.setAttribute("aria-label", ariaLabel);
      b.addEventListener("click", function () {
        press(val);
      });
      return b;
    }

    STD.forEach(function (k) {
      var cls = k[2] === "op" ? "is-op" : k[2] === "eq" ? "is-eq" : k[2] === "fn" ? "is-fn" : "";
      var aria = k[1] === "*" ? "mal" : k[1] === "/" ? "geteilt durch" : k[1] === "-" ? "minus" : k[1] === "back" ? "Löschen" : k[1] === "clear" ? "Alles löschen" : k[1] === "sign" ? "Vorzeichen" : null;
      pad.appendChild(key(k[0], k[1], cls, aria));
    });
    SCI.forEach(function (k) {
      sci.appendChild(key(k[0], k[1], "is-sci", null));
    });
    pad.setAttribute("role", "group");
    pad.setAttribute("aria-label", "Tasten");

    function press(v) {
      if (v === "clear") {
        state.expr = "";
        state.result = "";
        state.error = "";
        state.justEval = false;
      } else if (v === "back") {
        if (state.justEval) {
          state.expr = "";
          state.justEval = false;
        } else {
          state.expr = state.expr.slice(0, -1);
        }
        state.result = "";
        state.error = "";
      } else if (v === "sign") {
        toggleSign();
      } else if (v === "=") {
        evalNow();
      } else {
        if (state.justEval) {
          // Nach "=" beginnt eine Ziffer/Funktion neu; Operator setzt mit Ergebnis fort
          if (/^[0-9.(]|^(sin|cos|tan|asin|acos|atan|ln|log|sqrt|pi|e)/.test(v)) {
            state.expr = "";
          } else {
            state.expr = state.result;
          }
          state.justEval = false;
        }
        state.expr += v;
        state.result = "";
        state.error = "";
        preview();
      }
      render();
    }

    function toggleSign() {
      var s = state.expr;
      var m = /\(-(\d+\.?\d*)\)$/.exec(s);
      if (m) {
        state.expr = s.slice(0, -m[0].length) + m[1];
      } else {
        var n = /(\d+\.?\d*)$/.exec(s);
        if (n) state.expr = s.slice(0, -n[0].length) + "(-" + n[1] + ")";
        else state.expr += "-";
      }
      state.justEval = false;
      state.error = "";
      preview();
    }

    function preview() {
      // Live-Vorschau, wenn der Ausdruck gültig ist; Fehler erst beim "=" zeigen
      if (!state.expr) {
        state.result = "";
        return;
      }
      try {
        var r = evaluate(state.expr, { deg: state.deg });
        state.result = r.empty ? "" : format(r.value);
      } catch (e) {
        state.result = "";
      }
    }

    function evalNow() {
      if (!state.expr) return;
      try {
        // Offene Klammern automatisch schließen
        var open = (state.expr.match(/\(/g) || []).length - (state.expr.match(/\)/g) || []).length;
        var src = state.expr + new Array(Math.max(0, open) + 1).join(")");
        var r = evaluate(src, { deg: state.deg });
        state.result = format(r.value);
        state.error = "";
        pushHistory(state.expr, state.result);
        state.justEval = true;
      } catch (e) {
        state.error = errorText(e);
        state.result = "";
        if (!e.code) Kernel.report(e, "calc");
      }
      render();
    }

    function pushHistory(expr, result) {
      hist = hist.filter(function (h) {
        return !(h.expr === expr && h.result === result);
      });
      hist.unshift({ expr: expr, result: result });
      if (hist.length > 10) hist.length = 10;
      State.set("calc.history", hist);
      renderHist();
    }

    function renderHist() {
      histList.innerHTML = "";
      if (!hist.length) {
        var li = el("li", "calc-hist-empty", "Noch keine Rechnungen");
        histList.appendChild(li);
        return;
      }
      hist.forEach(function (h) {
        var li = el("li");
        var b = el("button", "calc-hist-item");
        b.type = "button";
        b.setAttribute("aria-label", h.expr + " gleich " + h.result + ", übernehmen");
        b.appendChild(el("span", "calc-hist-e num", h.expr));
        b.appendChild(el("span", "calc-hist-r num", "= " + h.result));
        b.addEventListener("click", function () {
          state.expr = h.expr;
          state.result = h.result;
          state.error = "";
          state.justEval = true;
          render();
          root.focus();
        });
        li.appendChild(b);
        histList.appendChild(li);
      });
    }

    function render() {
      exprEl.textContent = state.expr || " ";
      if (state.error) {
        resEl.textContent = state.error;
        resEl.classList.add("is-error");
      } else {
        resEl.textContent = state.result || "0";
        resEl.classList.remove("is-error");
      }
      bDeg.textContent = state.deg ? "DEG" : "RAD";
    }

    /* Tastatur */
    root.tabIndex = -1;
    root.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      if (/^[0-9]$/.test(k)) {
        e.preventDefault();
        press(k);
      } else if (k === "+" || k === "-" || k === "*" || k === "/" || k === "^" || k === "(" || k === ")" || k === "%" || k === ".") {
        e.preventDefault();
        press(k);
      } else if (k === "," ) {
        e.preventDefault();
        press(".");
      } else if (k === "Enter" || k === "=") {
        e.preventDefault();
        press("=");
      } else if (k === "Backspace") {
        e.preventDefault();
        press("back");
      } else if (k === "Escape" || k === "Delete") {
        e.preventDefault();
        press("clear");
      }
    });

    renderHist();
    render();
    setSci(false);
    root.focus({ preventScroll: true });
  }

  /* Öffentliche Schnittstelle (auch für Selbsttest) */
  window.Calc = { evaluate: evaluate, format: format, normalize: normalize, tokenize: tokenize };

  WM.register("calc", { title: "Rechner", w: 620, h: 560, single: true, open: open });
})();
