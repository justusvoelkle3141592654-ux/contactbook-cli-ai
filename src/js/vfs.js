/* vfs.js — virtuelles Dateisystem. Liegt in State.vfs, damit es mit dem State persistiert. */
(function () {
  "use strict";

  var HOME = "/Documents";
  var MAX_NAME = 255;

  function err(code, path, msg) {
    var e = new Error(msg);
    e.code = code;
    e.path = path;
    return e;
  }

  function newId() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function dirNode(name) {
    return { type: "dir", name: name, children: {}, mtime: Date.now(), id: newId() };
  }

  function fileNode(name, content, mime) {
    return { type: "file", name: name, content: content || "", mime: mime || mimeOf(name), mtime: Date.now(), id: newId() };
  }

  function mimeOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || "");
    var ext = m ? m[1].toLowerCase() : "";
    var map = {
      md: "text/markdown", txt: "text/plain", json: "application/json", js: "text/javascript",
      css: "text/css", html: "text/html", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif"
    };
    return map[ext] || "text/plain";
  }

  function isText(node) {
    return node && node.type === "file" && /^(text\/|application\/json)/.test(node.mime);
  }

  function isImage(node) {
    return node && node.type === "file" && /^image\//.test(node.mime);
  }

  /** Normalisiert einen Pfad relativ zu cwd: "..", ".", "~", doppelte Slashes. */
  function normalize(path, cwd) {
    path = String(path == null ? "" : path);
    if (path === "~" || path.indexOf("~/") === 0) path = HOME + path.slice(1);
    var raw = path.charAt(0) === "/" ? path : (cwd || "/") + "/" + path;
    var parts = [];
    raw.split("/").forEach(function (p) {
      if (!p || p === ".") return;
      if (p === "..") parts.pop();
      else parts.push(p);
    });
    return "/" + parts.join("/");
  }

  function splitPath(p) {
    var parts = p.split("/").filter(Boolean);
    return { parent: "/" + parts.slice(0, -1).join("/"), name: parts[parts.length - 1] || "" };
  }

  function root() {
    var r = State.get("vfs");
    if (!r || r.type !== "dir" || !r.children) {
      r = seed();
      State.set("vfs", r);
    }
    return r;
  }

  function lookup(p) {
    var node = root();
    if (p === "/") return node;
    var parts = p.split("/").filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      if (!node || node.type !== "dir") return null;
      node = Object.prototype.hasOwnProperty.call(node.children, parts[i]) ? node.children[parts[i]] : null;
    }
    return node;
  }

  function parentOf(p) {
    var sp = splitPath(p);
    var par = lookup(sp.parent || "/");
    if (!par) throw err("ENOENT", p, "No such file or directory");
    if (par.type !== "dir") throw err("ENOTDIR", p, "Not a directory");
    return { dir: par, name: sp.name, parentPath: sp.parent || "/" };
  }

  function touchNode(node) {
    node.mtime = Date.now();
  }

  function seed() {
    var r = dirNode("/");
    function add(parent, node) {
      parent.children[node.name] = node;
      return node;
    }
    var docs = add(r, dirNode("Documents"));
    add(docs, fileNode("welcome.md", "# Willkommen bei Liquid Glass OS\n\nDas ist dein Dateisystem. Lege Ordner an, benenne sie um,\nund öffne Dateien mit einem Doppelklick.\n\n- Notizen liegen in *Documents/Notizen*\n- Das Terminal kennt `help`\n- Strg/Cmd + K öffnet die Suche\n", "text/markdown"));
    var notizen = add(docs, dirNode("Notizen"));
    add(notizen, fileNode("Ideen.md", "Ideen\n\n- Kalender mit Wochenansicht\n- Dunkler Modus für Paint\n", "text/markdown"));
    add(notizen, fileNode("Einkauf.md", "Einkauf\n\n- Brot\n- Tee\n- Kaffee\n", "text/markdown"));
    add(r, dirNode("Pictures"));
    add(r, dirNode("Music")).children["Playlist.txt"] = fileNode("Playlist.txt", "Glas-Puls\nSchlieren\nAurora\nNachtlicht\n", "text/plain");
    add(r, dirNode("Downloads")).children["readme.txt"] = fileNode("readme.txt", "Downloads landen hier.\n", "text/plain");
    add(r, dirNode("System")).children["version.txt"] = fileNode("version.txt", "Liquid Glass OS " + Kernel.version + "\nDatenhaltung: Browser (localStorage)\n", "text/plain");
    return r;
  }

  var VFS = {
    HOME: HOME,
    normalize: normalize,
    isText: isText,
    isImage: isImage,
    mimeOf: mimeOf,
    ensure: function () {
      return root();
    },

    /** Knoten oder null. */
    stat: function (path, cwd) {
      return lookup(normalize(path, cwd));
    },
    exists: function (path, cwd) {
      return !!lookup(normalize(path, cwd));
    },

    /** Sortierte Kinder: Ordner zuerst, dann Name (locale-unabhängig). */
    ls: function (path, cwd) {
      var p = normalize(path, cwd);
      var node = lookup(p);
      if (!node) throw err("ENOENT", p, "No such file or directory");
      if (node.type !== "dir") throw err("ENOTDIR", p, "Not a directory");
      return Object.keys(node.children).map(function (k) {
        return node.children[k];
      }).sort(function (a, b) {
        if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
        return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
      });
    },

    read: function (path, cwd) {
      var p = normalize(path, cwd);
      var node = lookup(p);
      if (!node) throw err("ENOENT", p, "No such file or directory");
      if (node.type === "dir") throw err("EISDIR", p, "Is a directory");
      return node.content;
    },

    /** Legt eine Datei an oder überschreibt sie. Elternordner muss existieren. */
    write: function (path, content, opts) {
      var p = normalize(path, cwd_(opts));
      var pr = parentOf(p);
      var existing = pr.dir.children[pr.name];
      if (existing && existing.type === "dir") throw err("EISDIR", p, "Is a directory");
      if (pr.name.length > MAX_NAME) throw err("EINVAL", p, "File name too long");
      var mime = (opts && opts.mime) || mimeOf(pr.name);
      if (existing) {
        existing.content = content;
        existing.mime = mime;
        touchNode(existing);
      } else {
        pr.dir.children[pr.name] = fileNode(pr.name, content, mime);
      }
      touchNode(pr.dir);
      State.touch("vfs");
      return pr.dir.children[pr.name];
    },

    mkdir: function (path, cwd) {
      var p = normalize(path, cwd);
      var pr = parentOf(p);
      if (pr.dir.children[pr.name]) throw err("EEXIST", p, "File exists");
      if (!pr.name || pr.name.length > MAX_NAME) throw err("EINVAL", p, "Invalid name");
      pr.dir.children[pr.name] = dirNode(pr.name);
      touchNode(pr.dir);
      State.touch("vfs");
      return pr.dir.children[pr.name];
    },

    /** Erstellt leere Datei oder aktualisiert mtime. */
    touch: function (path, cwd) {
      var p = normalize(path, cwd);
      var node = lookup(p);
      if (node) {
        touchNode(node);
      } else {
        var pr = parentOf(p);
        pr.dir.children[pr.name] = fileNode(pr.name, "", mimeOf(pr.name));
        touchNode(pr.dir);
      }
      State.touch("vfs");
      return lookup(p);
    },

    remove: function (path, cwd, opts) {
      var p = normalize(path, cwd);
      if (p === "/") throw err("EINVAL", p, "Operation not permitted");
      var pr = parentOf(p);
      var node = pr.dir.children[pr.name];
      if (!node) throw err("ENOENT", p, "No such file or directory");
      if (node.type === "dir" && Object.keys(node.children).length && !(opts && opts.recursive)) {
        throw err("ENOTEMPTY", p, "Directory not empty");
      }
      delete pr.dir.children[pr.name];
      touchNode(pr.dir);
      State.touch("vfs");
      return true;
    },

    /** Benennt den Knoten am Pfad in newName um (nur Namensänderung im selben Ordner). */
    rename: function (path, newName, cwd) {
      var p = normalize(path, cwd);
      if (p === "/") throw err("EINVAL", p, "Operation not permitted");
      var pr = parentOf(p);
      var node = pr.dir.children[pr.name];
      if (!node) throw err("ENOENT", p, "No such file or directory");
      var n = String(newName || "").trim();
      if (!n || n.indexOf("/") >= 0 || n === "." || n === ".." || n.length > MAX_NAME) throw err("EINVAL", p, "Invalid name");
      if (n === pr.name) return node;
      if (pr.dir.children[n]) throw err("EEXIST", p, "File exists");
      delete pr.dir.children[pr.name];
      node.name = n;
      pr.dir.children[n] = node;
      touchNode(pr.dir);
      State.touch("vfs");
      return node;
    },

    /** Verschiebt Knoten in einen bestehenden Zielordner. */
    move: function (src, dstDir, cwd) {
      var s = normalize(src, cwd), d = normalize(dstDir, cwd);
      var pr = parentOf(s);
      var node = pr.dir.children[pr.name];
      if (!node) throw err("ENOENT", s, "No such file or directory");
      var dst = lookup(d);
      if (!dst) throw err("ENOENT", d, "No such file or directory");
      if (dst.type !== "dir") throw err("ENOTDIR", d, "Not a directory");
      if (node.type === "dir" && (d === s || d.indexOf(s + "/") === 0)) throw err("EINVAL", s, "Invalid argument");
      if (dst.children[node.name]) throw err("EEXIST", d + "/" + node.name, "File exists");
      delete pr.dir.children[pr.name];
      dst.children[node.name] = node;
      touchNode(pr.dir);
      touchNode(dst);
      State.touch("vfs");
      return node;
    },

    /** Besucht alle Knoten (für Suche). fn(path, node). */
    walk: function (fn) {
      (function rec(path, node) {
        fn(path, node);
        if (node.type === "dir") {
          Object.keys(node.children).forEach(function (k) {
            rec((path === "/" ? "" : path) + "/" + k, node.children[k]);
          });
        }
      })("/", root());
    },

    /** Gibt den Pfad für einen Knoten zurück (Breadcrumb/Anzeige). */
    pathOf: function (node) {
      var found = null;
      VFS.walk(function (p, n) {
        if (n === node) found = p;
      });
      return found;
    },

    /** Zählt Dateien (rekursiv). */
    count: function () {
      var c = 0;
      VFS.walk(function (p, n) {
        if (n.type === "file") c++;
      });
      return c;
    },

    /** Pfad-Helfer für Anzeige */
    basename: function (p) {
      return splitPath(p).name;
    },
    dirname: function (p) {
      return splitPath(p).parent || "/";
    },
    HOME_PATH: HOME,
    ERR: function (e) {
      return e && e.code ? e : err("EIO", "", String(e));
    }
  };

  function cwd_(opts) {
    return opts && opts.cwd ? opts.cwd : "/";
  }

  window.VFS = VFS;
})();
