/*
 * WHP TV OS — versão web para LG webOS e Samsung Tizen.
 * Escrito em JavaScript ES5 para rodar também nas TVs mais antigas (webOS 3+, Tizen 2.4+).
 *
 * O que faz de verdade:
 *  - abre os apps oficiais pelas APIs do sistema (webOS: applicationManager/launch; Tizen: tizen.application.launch);
 *  - na Samsung, detecta os apps instalados (tizen.application.getAppsInfo);
 *  - na LG, tenta listar os apps; se o sistema não permitir, mostra o catálogo e avisa quando um app não estiver instalado.
 * Limite real: LG e Samsung não permitem trocar a tela inicial; o WHP TV OS abre como app.
 */
(function () {
  "use strict";

  // Element.closest não existe nos navegadores mais antigos das TVs.
  function closestTile(el) {
    while (el && el !== document) {
      if (el.className && String(el.className).indexOf("tile") === 0) return el;
      el = el.parentNode;
    }
    return null;
  }

  var ua = navigator.userAgent || "";
  var PLATFORM = window.tizen ? "tizen"
    : (window.PalmServiceBridge || /Web0S|webOS/i.test(ua)) ? "webos"
    : "web";

  // ---------- Catálogo (IDs conhecidos publicamente; confirme no aparelho e ajuste aqui) ----------
  var CATALOG = [
    { name: "Netflix", color: "#E50914", webos: ["netflix"], tizen: /netflix/i },
    { name: "YouTube", color: "#FF0033", webos: ["youtube.leanback.v4", "youtube"], tizen: /^youtube$|youtube(?! ?(kids|music))/i },
    { name: "Prime Video", color: "#1A98FF", webos: ["amazon", "com.amazon.amazonvideo.webapp"], tizen: /prime video|amazon/i },
    { name: "Disney+", color: "#113CCF", webos: ["com.disney.disneyplus-prod"], tizen: /disney/i },
    { name: "HBO Max", color: "#002BE7", webos: ["com.hbo.hbomax", "com.wbd.stream"], tizen: /hbo|^max$/i },
    { name: "Globoplay", color: "#F23D4F", webos: ["globoplay", "com.globo.globoplay"], tizen: /globoplay/i },
    { name: "Spotify", color: "#1ED760", webos: ["spotify-beehive", "spotify"], tizen: /spotify/i },
    { name: "Apple TV", color: "#5A5A5E", webos: ["com.apple.appletv"], tizen: /apple tv/i }
  ];

  var ICONS = {
    store: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.5 11h-11z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
    saver: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M3 14l5-4 4 3 3-2 6 4"/><circle cx="16" cy="9" r="1.3"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".8" fill="#fff"/></svg>'
  };

  // ---------- Pontes com o sistema ----------
  function luna(uri, params, ok, fail) {
    try {
      var bridge = new window.PalmServiceBridge();
      bridge.onservicecallback = function (msg) {
        var r = {};
        try { r = JSON.parse(msg); } catch (e) {}
        if (r.returnValue === false) { if (fail) fail(r); } else if (ok) ok(r);
      };
      bridge.call(uri, JSON.stringify(params || {}));
    } catch (e) { if (fail) fail(e); }
  }

  function launchWebos(ids, ok, fail) {
    var i = 0;
    (function next() {
      if (i >= ids.length) { fail(); return; }
      luna("luna://com.webos.applicationManager/launch", { id: ids[i++] }, ok, next);
    })();
  }

  function launchTizen(id, ok, fail) {
    try { window.tizen.application.launch(id, ok, fail); } catch (e) { fail(e); }
  }

  // ---------- Estado ----------
  var items = [];
  var focus = 0;
  var COLS = 5;

  function buildItems(installedTizen, installedWebos) {
    var apps = CATALOG.map(function (c) {
      var item = { kind: "app", name: c.name, color: c.color, entry: c, installed: null, tizenId: null };
      if (PLATFORM === "tizen" && installedTizen) {
        for (var i = 0; i < installedTizen.length; i++) {
          if (c.tizen.test(installedTizen[i].name)) { item.installed = true; item.tizenId = installedTizen[i].id; break; }
        }
        if (!item.tizenId) item.installed = false;
      } else if (PLATFORM === "webos" && installedWebos) {
        item.installed = c.webos.some(function (id) { return installedWebos.indexOf(id) >= 0; });
      }
      return item;
    });
    // Instalados primeiro; os ausentes ficam no fim, esmaecidos.
    apps.sort(function (a, b) { return (a.installed === false ? 1 : 0) - (b.installed === false ? 1 : 0); });
    var sys = [
      { kind: "sys", name: "Loja de apps", icon: "store", hint: PLATFORM === "tizen" ? "Instale novos apps pela Samsung Apps" : "Instale novos apps pela LG Content Store" },
      { kind: "sys", name: "Ajustes da TV", icon: "settings", hint: "Configurações originais da televisão" },
      { kind: "sys", name: "Protetor de tela", icon: "saver", hint: "" },
      { kind: "sys", name: "Sobre", icon: "info", hint: "WHP TV OS 1.0 · versão web para " + platformName() }
    ];
    items = apps.slice(0, 5).concat(sys).concat(apps.slice(5));
  }

  function platformName() {
    return PLATFORM === "tizen" ? "Samsung" : PLATFORM === "webos" ? "LG" : "navegador";
  }

  // ---------- Desenho ----------
  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16);
    return "rgb(" + Math.round(((n >> 16) & 255) * k) + "," + Math.round(((n >> 8) & 255) * k) + "," + Math.round((n & 255) * k) + ")";
  }

  function tileHtml(it, idx) {
    var inner = it.kind === "sys" ? ICONS[it.icon] : it.name;
    var bg = it.kind === "app" ? ' style="background:linear-gradient(135deg,' + shade(it.color, 0.8) + "," + shade(it.color, 0.3) + ')"' : "";
    var cls = "tile" + (it.kind === "sys" ? " sys" : "") + (it.installed === false ? " missing" : "");
    return '<div class="' + cls + '" data-i="' + idx + '"><div class="card"' + bg + '><div class="in">' + inner +
      '</div><div class="edge"></div><div class="sheen"></div></div><div class="label">' + it.name + "</div></div>";
  }

  function render() {
    var dock = "", grid = "";
    for (var i = 0; i < items.length; i++) {
      if (i < COLS) dock += tileHtml(items[i], i); else grid += tileHtml(items[i], i);
    }
    document.getElementById("dock").innerHTML = dock;
    document.getElementById("grid").innerHTML = grid;
    setFocus(0);
  }

  function setFocus(i) {
    if (i < 0 || i >= items.length) return;
    var old = document.querySelector(".tile.focus");
    if (old) old.className = old.className.replace(" focus", "");
    focus = i;
    var el = document.querySelector('.tile[data-i="' + i + '"]');
    if (el) { el.className += " focus"; }
    var it = items[i];
    document.getElementById("shelfTitle").textContent = it.name;
    if (it.icon === "saver") it.hint = "Tema: " + THEMES[saverTheme].name + " · OK para trocar o tema e ver · liga sozinho após 5 min parado";
    document.getElementById("shelfSub").textContent = it.kind === "sys" ? it.hint
      : it.installed === false ? "Não instalado · OK para abrir a loja de apps"
      : "OK para abrir";
    var color = it.kind === "app" ? it.color : "#3A3A3C";
    document.getElementById("shelfArt").style.background =
      "linear-gradient(130deg," + shade(color, 0.95) + "," + shade(color, 0.3) + " 80%)";
    // Rola a tela quando o foco desce abaixo do dock (o destaque sobe, como no tvOS).
    var row = Math.floor(i / COLS);
    document.getElementById("home").style.transform = row === 0 ? "" : "translateY(" + (-700 - (row - 1) * 330) + "px)";
  }

  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 4500);
  }

  // ---------- Ações ----------
  function openStore() {
    if (PLATFORM === "webos") {
      launchWebos(["com.webos.app.discovery", "com.webos.app.lgstore"], function () {}, function () {
        toast("Abra a LG Content Store pelo botão Home do controle.");
      });
    } else {
      toast("Abra a Samsung Apps pelo botão Home do controle para instalar.");
    }
  }

  function activate() {
    var it = items[focus];
    if (it.kind === "sys") {
      if (it.icon === "store") return openStore();
      if (it.icon === "settings") {
        if (PLATFORM === "webos") {
          launchWebos(["com.palm.app.settings"], function () {}, function () { toast("Use o botão Configurações do controle."); });
        } else {
          toast("Use o botão Configurações do controle da TV.");
        }
        return;
      }
      if (it.icon === "saver") {
        // Troca o tema e mostra o protetor na hora.
        saverTheme = (saverTheme + 1) % THEMES.length;
        try { localStorage.setItem("whpSaverTheme", String(saverTheme)); } catch (e) {}
        setFocus(focus);
        return showSaver();
      }
      return toast("WHP TV OS 1.0 · " + platformName() + " · Precisão no design. Possibilidades na tecnologia.");
    }
    if (PLATFORM === "webos") {
      launchWebos(it.entry.webos, function () {}, function () {
        toast(it.name + " não está instalado. Instale pela LG Content Store.");
      });
    } else if (PLATFORM === "tizen") {
      if (!it.tizenId) { toast(it.name + " não está instalado. Instale pela Samsung Apps."); return; }
      launchTizen(it.tizenId, function () {}, function () { toast("Não foi possível abrir " + it.name + "."); });
    } else {
      toast("Prévia no navegador: na TV, isto abriria o " + it.name + ".");
    }
  }

  function exitApp() {
    try {
      if (PLATFORM === "tizen") { window.tizen.application.getCurrentApplication().exit(); return; }
      if (window.webOS && window.webOS.platformBack) { window.webOS.platformBack(); return; }
      window.close();
    } catch (e) {}
  }

  document.addEventListener("keydown", function (e) {
    var k = e.keyCode;
    lastInput = Date.now();
    if (saverOn) { hideSaver(); e.preventDefault(); return; }
    if (k === 37) setFocus(focus % COLS === 0 ? focus : focus - 1);
    else if (k === 39) setFocus(focus % COLS === COLS - 1 ? focus : Math.min(items.length - 1, focus + 1));
    else if (k === 38) setFocus(focus - COLS);
    else if (k === 40) setFocus(Math.min(items.length - 1, focus + COLS));
    else if (k === 13) activate();
    else if (k === 461 || k === 10009 || k === 27) {
      if (focus >= COLS) setFocus(0); else exitApp();
    } else return;
    e.preventDefault();
  });

  // Mouse / Magic Remote da LG: apontar foca, clicar abre.
  document.addEventListener("mouseover", function (e) {
    var t = closestTile(e.target);
    if (t) setFocus(parseInt(t.getAttribute("data-i"), 10));
  });
  document.addEventListener("click", function (e) {
    var t = closestTile(e.target);
    if (t) { setFocus(parseInt(t.getAttribute("data-i"), 10)); activate(); }
  });

  // ---------- Protetor de tela (fotos de uso livre via Lorem Picsum/Unsplash; Aurora funciona offline) ----------
  var THEMES = [
    { name: "Paisagens", ids: [1015, 1016, 1018, 1019, 1036, 1039, 1040, 1041, 1043, 1044, 1045, 1050, 1051, 1053, 1056, 1057, 1061, 10, 11, 13, 14, 15, 16, 28, 29, 110, 128, 184, 191] },
    { name: "Cidades", ids: [1029, 1031, 1047, 1048, 1067, 1078, 49, 57, 84, 155, 164, 188] },
    { name: "Natureza", ids: [1022, 1069, 1074, 1024, 1003, 200, 1035, 1018, 15, 28] },
    { name: "Aurora (sem internet)", ids: [] }
  ];
  var saverTheme = 0;
  try { saverTheme = parseInt(localStorage.getItem("whpSaverTheme") || "0", 10) % THEMES.length || 0; } catch (e) {}
  var saverOn = false, saverTimer = null, lastInput = Date.now(), layer = 0, order = [], pos = 0;
  var IDLE_MS = 5 * 60 * 1000;

  function nextPhoto() {
    if (!saverOn) return;
    var ids = THEMES[saverTheme].ids;
    if (!ids.length) return;
    if (pos >= order.length) { order = ids.slice().sort(function () { return Math.random() - 0.5; }); pos = 0; }
    var id = order[pos++];
    var img = document.getElementById("ph" + layer), other = document.getElementById("ph" + (1 - layer));
    img.onload = function () {
      img.className = "show" + (layer ? " alt" : "");
      other.className = other.className.indexOf("alt") >= 0 ? "alt" : "";
      layer = 1 - layer;
      saverTimer = setTimeout(nextPhoto, 12000);
    };
    img.onerror = function () { saverTimer = setTimeout(nextPhoto, 3000); };
    img.src = "https://picsum.photos/id/" + id + "/1920/1080";
  }

  function showSaver() {
    if (saverOn) return;
    saverOn = true;
    var s = document.getElementById("saver");
    s.hidden = false;
    setTimeout(function () { s.className = "on"; }, 30);
    document.getElementById("ph0").className = ""; document.getElementById("ph1").className = "";
    nextPhoto();
  }

  function hideSaver() {
    saverOn = false;
    clearTimeout(saverTimer);
    lastInput = Date.now();
    var s = document.getElementById("saver");
    s.className = "";
    setTimeout(function () { if (!saverOn) s.hidden = true; }, 600);
  }

  setInterval(function () { if (!saverOn && Date.now() - lastInput >= IDLE_MS) showSaver(); }, 15000);
  document.addEventListener("mousemove", function () { lastInput = Date.now(); if (saverOn) hideSaver(); });

  // ---------- Relógio ----------
  function tick() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    var hm = (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
    document.getElementById("clock").textContent = hm;
    document.getElementById("sTime").textContent = hm;
    var dias = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
    var meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    var dd = dias[d.getDay()];
    document.getElementById("sDate").textContent = dd.charAt(0).toUpperCase() + dd.slice(1) + ", " + d.getDate() + " de " + meses[d.getMonth()];
    setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
  }

  // ---------- Início ----------
  function start(installedTizen, installedWebos) {
    buildItems(installedTizen, installedWebos);
    render();
    document.getElementById("platform").textContent = platformName().toUpperCase();
    tick();
    setTimeout(function () {
      document.getElementById("home").hidden = false;
      var s = document.getElementById("splash");
      s.className = "out";
      setTimeout(function () { s.style.display = "none"; }, 600);
    }, 1700);
  }

  if (PLATFORM === "tizen") {
    try {
      window.tizen.application.getAppsInfo(function (list) { start(list, null); }, function () { start(null, null); });
    } catch (e) { start(null, null); }
  } else if (PLATFORM === "webos") {
    luna("luna://com.webos.applicationManager/listLaunchPoints", {}, function (r) {
      var ids = (r.launchPoints || []).map(function (p) { return p.id; });
      start(null, ids.length ? ids : null);
    }, function () { start(null, null); });
  } else {
    start(null, null);
  }
})();
