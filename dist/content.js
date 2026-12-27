"use strict";
(() => {
  // src/content/adapters.ts
  function route(raw) {
    try {
      const u = new URL(raw);
      if (false) return { site: "fixture", session: "fixture:" + u.searchParams.get("id") };
      if (u.protocol !== "https:") return null;
      if (u.hostname === "www.youtube.com" && u.pathname === "/watch" && /^[\w-]{1,100}$/.test(u.searchParams.get("v") ?? "")) return { site: "youtube", session: "youtube:" + u.searchParams.get("v") };
      if (u.hostname === "chzzk.naver.com" && /^\/(live\/[a-f0-9]{32}|video\/\d+)\/?$/.test(u.pathname)) return { site: "chzzk", session: "chzzk:" + u.pathname };
    } catch {
    }
    return null;
  }
  function discover(doc, raw) {
    const r = route(raw);
    if (!r) return null;
    let selector;
    if (false) selector = "video[data-fixture-primary]";
    else if (r.site === "youtube") selector = "#movie_player > .html5-video-container > video.html5-main-video";
    else selector = ".webplayer-internal-core-source-container .webplayer-internal-video";
    const videos = [...doc.querySelectorAll(selector)].filter((v) => v.isConnected);
    if (videos.length !== 1) return null;
    const video = videos[0];
    let kind = "unknown", evidence = "classification-unverified";
    if (false) {
      const k = video.dataset.kind;
      kind = k === "vod" || k === "live" ? k : "unknown";
      evidence = "test-fixture-only";
    } else if (r.site === "chzzk") {
      kind = new URL(raw).pathname.startsWith("/live/") ? "live" : "vod";
      evidence = "observed-watch-route-and-primary-container";
    } else if (r.site === "youtube") {
      const ids = doc.querySelectorAll('meta[itemprop="identifier"]');
      const time = doc.querySelector("#movie_player .ytp-time-display");
      if (ids.length === 1 && ids[0].getAttribute("content") === new URL(raw).searchParams.get("v") && time) {
        if (time.classList.contains("ytp-live") && time.querySelector(".ytp-live-badge")) {
          kind = "live";
          evidence = "youtube-matching-identifier-and-live-time-control";
        } else {
          const metadata = doc.querySelector('meta[itemprop="duration"]')?.getAttribute("content") ?? "";
          const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(metadata);
          const seconds = match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : 0;
          const label = time.querySelector(".ytp-time-duration")?.textContent?.trim() ?? "";
          const ui = /^\d+(?::\d{2}){1,2}$/.test(label) ? label.split(":").reduce((n, x) => n * 60 + Number(x), 0) : 0;
          if (seconds > 0 && ui > 0 && Math.abs(seconds - ui) <= 2 && video.readyState >= 1 && Math.abs(video.duration - seconds) <= 2) {
            kind = "vod";
            evidence = "youtube-matching-identifier-vod-time-control-and-duration";
          }
        }
      }
    }
    return { video, session: r.session, kind, evidence };
  }

  // src/content/controller.ts
  var MediaController = class {
    constructor(video, session, element, kind, evidence, changed) {
      this.video = video;
      this.session = session;
      this.element = element;
      this.kind = kind;
      this.evidence = evidence;
      this.changed = changed;
      const options = { signal: this.abort.signal };
      const markInput = () => {
        if (video.paused) this.inputUntil = performance.now() + 1500;
      };
      document.addEventListener("pointerdown", (e) => {
        if (e.isTrusted && e.target instanceof Element && video.parentElement?.parentElement?.contains(e.target)) markInput();
      }, { ...options, capture: true });
      document.addEventListener("keydown", (e) => {
        if (e.isTrusted && [" ", "k", "MediaPlayPause"].includes(e.key) && !(e.target instanceof Element && e.target.closest("input,textarea,[contenteditable]"))) markInput();
      }, { ...options, capture: true });
      video.addEventListener("pause", () => {
        if (this.ownPause) this.ownPause = false;
        else {
          this.hold = true;
          this.receipt = null;
        }
        this.changed();
      }, options);
      video.addEventListener("play", () => {
        this.userPlay = !this.ownPlay && document.hasFocus() && performance.now() < this.inputUntil;
        this.inputUntil = 0;
        if (!this.ownPlay) {
          this.hold = false;
          this.receipt = null;
          this.blocked = false;
        }
        this.changed();
      }, options);
      for (const name of ["playing", "loadedmetadata", "canplay", "waiting", "ended", "volumechange", "durationchange", "error"]) video.addEventListener(name, () => this.changed(), options);
      video.addEventListener("emptied", () => {
        this.receipt = null;
        this.hold = true;
        this.changed();
      }, options);
    }
    video;
    session;
    element;
    kind;
    evidence;
    changed;
    inputUntil = 0;
    userPlay = false;
    receipt = null;
    hold = false;
    blocked = false;
    sequence = 0;
    epoch = -1;
    generation = "";
    ownPause = false;
    ownPlay = false;
    cache = /* @__PURE__ */ new Map();
    abort = new AbortController();
    dispose() {
      this.receipt = null;
      this.epoch = Number.MAX_SAFE_INTEGER;
      this.abort.abort();
    }
    userInput() {
      if (this.video.paused && this.receipt) {
        this.hold = true;
        this.receipt = null;
        this.changed();
      }
    }
    snapshot() {
      const v = this.video, userPlay = this.userPlay;
      this.userPlay = false;
      return { ...userPlay && !v.paused ? { userPlay: true } : {}, session: this.session, element: this.element, sequence: ++this.sequence, kind: this.kind, playing: !v.paused && !v.ended, ready: v.readyState >= 3 && !v.error, ended: v.ended, hold: this.hold, receipt: this.receipt, evidence: this.evidence, blocked: this.blocked };
    }
    command(c) {
      if (c.session !== this.session || c.element !== this.element || !this.video.isConnected) return Promise.resolve({ ok: false, error: "target-mismatch" });
      if (this.generation !== c.generation) {
        this.generation = c.generation;
        this.epoch = -1;
        this.cache.clear();
        this.receipt = null;
      }
      if (c.epoch < this.epoch) return Promise.resolve({ ok: false, error: "stale-epoch" });
      this.epoch = c.epoch;
      const cached = this.cache.get(c.operation);
      if (cached) return cached;
      const result = this.execute(c);
      this.cache.set(c.operation, result);
      if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value);
      return result;
    }
    async execute(c) {
      const v = this.video;
      if (c.action === "HOLD") {
        this.hold = true;
        this.receipt = null;
      }
      if (c.action === "RESET") {
        this.receipt = null;
        this.hold = v.paused;
        this.blocked = false;
      }
      if (c.action === "PAUSE") {
        if (!v.paused && !v.ended) {
          this.ownPause = true;
          try {
            v.pause();
          } catch {
            this.ownPause = false;
            return { ok: false, error: "pause-failed", snapshot: this.snapshot() };
          }
          if (!v.paused) {
            this.ownPause = false;
            return { ok: false, error: "pause-unconfirmed", snapshot: this.snapshot() };
          }
          this.receipt = this.hold || this.blocked ? null : c.operation;
        }
      }
      if (c.action === "RESUME") {
        if (this.hold || v.ended || !this.receipt || this.receipt !== c.receipt) return { ok: false, error: "invalid-receipt", snapshot: this.snapshot() };
        this.ownPlay = true;
        try {
          const playing = v.play();
          void playing.then(() => {
            if (this.blocked || c.epoch !== this.epoch || this.hold || !v.isConnected) {
              this.ownPause = true;
              v.pause();
            }
          }).catch(() => {
          });
          await Promise.race([playing, new Promise((_, reject) => setTimeout(() => reject(new Error("play-timeout")), 4e3))]);
          if (c.epoch !== this.epoch || !v.isConnected || this.hold) {
            this.ownPause = true;
            v.pause();
            this.receipt = null;
            return { ok: false, error: "resume-cancelled", snapshot: this.snapshot() };
          }
          this.receipt = null;
          this.blocked = false;
        } catch {
          this.blocked = true;
          this.hold = true;
          this.receipt = null;
          return { ok: false, error: "play-blocked", snapshot: this.snapshot() };
        } finally {
          this.ownPlay = false;
        }
      }
      return { ok: true, snapshot: this.snapshot() };
    }
  };

  // src/content/index.ts
  var root = globalThis;
  if (!root.__mediaFocusRelay) {
    root.__mediaFocusRelay = true;
    start();
  }
  function start() {
    let controller = null, timer, last = "", sequence = 0;
    const send = (force = false) => {
      const snapshot = controller?.snapshot() ?? null;
      const key = JSON.stringify(snapshot ? { ...snapshot, sequence: 0 } : null);
      if (!force && key === last) return;
      last = key;
      if (snapshot) snapshot.sequence = ++sequence;
      void chrome.runtime.sendMessage({ v: 1, type: "SNAPSHOT", snapshot }).catch(() => {
      });
    };
    const scan = () => {
      timer = void 0;
      const target = discover(document, location.href);
      if (!target) {
        controller?.dispose();
        controller = null;
        send();
        return;
      }
      if (controller?.video !== target.video || controller.session !== target.session) {
        const previous = controller?.session === target.session && controller.kind !== "unknown" ? { kind: controller.kind, evidence: controller.evidence } : null;
        controller?.dispose();
        controller = new MediaController(target.video, target.session, crypto.randomUUID(), previous?.kind ?? target.kind, previous?.evidence ?? target.evidence, () => schedule());
      } else if (controller.kind === "unknown") {
        controller.kind = target.kind;
        controller.evidence = target.evidence;
      }
      send();
    };
    const schedule = () => {
      if (!timer) timer = setTimeout(scan, 80);
    };
    new MutationObserver((records) => {
      if (records.some((r) => r.type === "attributes" ? r.target instanceof Element && r.target.matches("meta[itemprop],.ytp-time-display") : [...r.addedNodes, ...r.removedNodes].some((n) => n instanceof Element && (n.matches("video,meta") || !!n.querySelector("video,meta"))))) schedule();
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["content", "class"] });
    document.addEventListener("pointerdown", (e) => {
      if (controller && e.target instanceof Element && controller.video.parentElement?.parentElement?.contains(e.target)) controller.userInput();
    }, true);
    document.addEventListener("keydown", (e) => {
      if ([" ", "k", "MediaPlayPause", "MediaStop"].includes(e.key) && !(e.target instanceof Element && e.target.closest("input,textarea,[contenteditable]"))) controller?.userInput();
    }, true);
    window.addEventListener("popstate", schedule);
    document.addEventListener("visibilitychange", schedule);
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (sender.id !== chrome.runtime.id) return;
      if (message.type === "SCAN") {
        scan();
        send(true);
        reply({ ok: true });
        return;
      }
      if (message.type !== "COMMAND" || message.v !== 1) return;
      scan();
      if (!controller) {
        reply({ ok: false, error: "no-primary-player" });
        return;
      }
      void controller.command(message).then((result) => {
        if (result.snapshot) result.snapshot.sequence = ++sequence;
        reply(result);
        send(true);
      });
      return true;
    });
    scan();
  }
})();
