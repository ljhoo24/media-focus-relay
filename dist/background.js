"use strict";
(() => {
  // src/background/desktop.ts
  var DesktopLink = class {
    constructor(coordinator2) {
      this.coordinator = coordinator2;
    }
    coordinator;
    port;
    token;
    transfer;
    releaseTimer;
    retryTimer;
    status = "\uC5F0\uB3D9 \uAEBC\uC9D0";
    get enabled() {
      const { enabled, desktopLink } = this.coordinator.state.settings;
      return enabled && desktopLink;
    }
    async release(restore) {
      clearTimeout(this.releaseTimer);
      this.token = void 0;
      const state = this.coordinator.state;
      const t = restore ? this.transfer : void 0;
      this.transfer = void 0;
      const m = t && this.coordinator.state.media[t.tab];
      const take = t && m && m.document === t.document && m.session === t.session && m.element === t.element ? t.tab : void 0;
      if (state.desktop && state.owner !== null && take === void 0 && (!restore || !state.settings.restoreOnClose) && state.media[state.owner]?.receipt) {
        await this.coordinator.hold(state.owner);
      }
      if (!this.token) await this.coordinator.dispatch({ type: "desktop", playing: false, restore, take });
    }
    failed() {
      this.status = "\uC5F0\uACB0 \uC2E4\uD328 \xB7 \uD638\uC2A4\uD2B8 \uB4F1\uB85D\uACFC \uC5F0\uB3D9 \uAD8C\uD55C\uC744 \uD655\uC778\uD558\uC138\uC694.";
      this.port = void 0;
      void this.release(false).catch(() => {
      });
      clearTimeout(this.retryTimer);
      if (this.enabled) this.retryTimer = setTimeout(() => this.update(), 15e3);
    }
    update() {
      clearTimeout(this.retryTimer);
      if (!this.enabled) {
        this.status = "\uC5F0\uB3D9 \uAEBC\uC9D0";
        const old = this.port;
        this.port = void 0;
        old?.disconnect();
        if (old || this.coordinator.state.desktop) void this.release(false).catch(() => {
        });
        return;
      }
      if (this.port) return;
      this.status = "\uD638\uC2A4\uD2B8 \uC5F0\uACB0 \uC911";
      try {
        const port = chrome.runtime.connectNative("com.custommedia.videoplayer");
        this.port = port;
        port.onDisconnect.addListener(() => {
          void chrome.runtime.lastError;
          if (this.port === port) this.failed();
        });
        port.onMessage.addListener((msg) => {
          if (this.port !== port || !this.enabled || msg?.v !== 1 || typeof msg.playing !== "boolean") return;
          clearTimeout(this.releaseTimer);
          if (msg.playing && typeof msg.token === "string" && /^[0-9a-f-]{36}$/i.test(msg.token)) {
            this.status = "VideoPlayer\uC5D0\uC11C \uC7AC\uC0DD \uC911";
            this.transfer = void 0;
            this.token = msg.token;
            void this.coordinator.dispatch({ type: "desktop", playing: true }).catch(() => {
            });
          } else if (!msg.playing) {
            this.status = msg.loaded ? "VideoPlayer \uC77C\uC2DC\uC815\uC9C0 \xB7 \uD0ED\uC5D0\uC11C \uC9C1\uC811 \uC7AC\uC0DD\uD558\uBA74 \uC804\uD658\uB429\uB2C8\uB2E4." : "\uD638\uC2A4\uD2B8 \uC5F0\uACB0\uB428 \xB7 \uD50C\uB808\uC774\uC5B4 \uB300\uAE30 \uC911";
            this.token = void 0;
            if (msg.loaded && !this.transfer) return;
            if (this.coordinator.state.desktop || this.transfer)
              this.releaseTimer = setTimeout(() => void this.release(true).catch(() => {
              }), this.transfer ? 0 : 750);
          }
        });
      } catch {
        this.failed();
      }
    }
    take(tab) {
      const m = this.coordinator.state.media[tab];
      if (!this.enabled || !this.port || !this.coordinator.state.desktop || !m || m.conflict || m.ended || m.hold || !m.playing && !m.receipt) return;
      this.transfer = { tab, document: m.document, session: m.session, element: m.element };
      if (!this.token) {
        void this.release(true).catch(() => {
        });
        return;
      }
      try {
        this.port.postMessage({ v: 1, pause: true, token: this.token });
      } catch {
        this.failed();
      }
    }
  };

  // src/shared/types.ts
  var defaults = { desktopLink: false, enabled: true, restoreOnClose: true, muteWhenChromeUnfocused: false, debug: false };

  // src/core/reducer.ts
  var initial = () => ({ version: 1, epoch: 0, focused: null, browserFocused: false, owner: null, candidate: null, history: [], media: {}, settings: { ...defaults }, errors: {} });
  var recoverable = (m) => !!m && !m.conflict && !m.hold && !m.ended && !m.blocked && (m.playing || !!m.receipt);
  var effectiveKind = (m) => m.override ?? m.kind;
  function reasons(s, tab) {
    if (!s.settings.enabled || s.media[tab]?.conflict) return [];
    const r = [];
    if (s.desktop) r.push("desktop");
    if (s.owner !== tab) r.push("nonOwner");
    if (s.candidate?.tab === tab) r.push("transitionGuard");
    if (!s.browserFocused && s.settings.muteWhenChromeUnfocused) r.push("browserBlur");
    return r;
  }
  function reduce(state, event, now = Date.now()) {
    const s = structuredClone(state);
    const effects = [];
    const cancel = () => {
      s.epoch++;
      s.candidate = null;
    };
    const select = (tab) => {
      if (!s.settings.enabled || s.desktop || s.owner === tab || s.candidate?.tab === tab || !recoverable(s.media[tab])) return;
      s.epoch++;
      s.candidate = { tab, epoch: s.epoch, phase: "prepare", expires: now + 8e3 };
      effects.push({ type: "prepare", tab, epoch: s.epoch });
    };
    const commit = () => {
      const tab = s.candidate.tab;
      if (s.owner !== null && s.media[s.owner]) s.history = [s.owner, ...s.history.filter((t) => t !== s.owner && t !== tab)].slice(0, 30);
      else s.history = s.history.filter((t) => t !== tab);
      s.owner = tab;
      s.candidate = null;
      delete s.errors[tab];
    };
    switch (event.type) {
      case "desktop": {
        if (event.playing) {
          if (!s.settings.enabled || !s.settings.desktopLink) break;
          if (s.candidate) cancel();
          s.desktop = true;
        } else if (s.desktop) {
          s.desktop = false;
          const owner = s.owner === null ? void 0 : s.media[s.owner];
          if (event.take !== void 0) {
            if (s.owner !== null && event.take !== s.owner) {
              s.history = [s.owner, ...s.history.filter((t) => t !== s.owner)].slice(0, 30);
              s.owner = null;
            }
            select(event.take);
          } else if (owner?.receipt && (!s.settings.restoreOnClose || !event.restore)) {
            owner.hold = true;
            owner.receipt = null;
          }
        }
        break;
      }
      case "focus":
        if (event.tab !== s.focused && s.candidate) cancel();
        s.focused = event.tab;
        s.browserFocused = event.browserFocused;
        if (event.browserFocused && event.tab !== null) select(event.tab);
        break;
      case "snapshot": {
        const m = event.media, old = s.media[m.tab];
        if (old?.document === m.document && old.sequence >= m.sequence) break;
        const same = old?.document === m.document && old.session === m.session;
        s.media[m.tab] = { ...m, conflict: old?.conflict ?? false, override: same ? old?.override : void 0 };
        if (!same) {
          s.history = s.history.filter((t) => t !== m.tab);
          if (s.candidate?.tab === m.tab) cancel();
        }
        if (s.candidate?.tab === m.tab && (old?.element !== m.element || !recoverable(s.media[m.tab]) || s.candidate.phase === "suppress" && (!m.ready || !m.playing))) cancel();
        if (s.browserFocused && m.tab === s.focused) select(m.tab);
        break;
      }
      case "select":
        select(event.tab);
        break;
      case "prepared":
        if (s.candidate?.epoch !== event.epoch || s.candidate.tab !== event.tab || s.candidate.phase !== "prepare") break;
        if (!event.ok) {
          s.errors[event.tab] = event.error ?? "\uC7AC\uAC1C \uD544\uC694";
          cancel();
          break;
        }
        if (s.owner !== null && s.media[s.owner]) {
          s.candidate.phase = "suppress";
          effects.push({ type: "suppress", tab: s.owner, epoch: s.epoch });
        } else commit();
        break;
      case "suppressed":
        if (s.candidate?.epoch !== event.epoch || s.candidate.phase !== "suppress" || s.owner !== event.tab) break;
        if (event.ok) commit();
        else {
          s.errors[event.tab] = event.error ?? "\uC74C\uC18C\uAC70 \uC2E4\uD328";
          cancel();
        }
        break;
      case "remove": {
        const wasOwner = s.owner === event.tab;
        delete s.media[event.tab];
        delete s.errors[event.tab];
        s.history = s.history.filter((t) => t !== event.tab);
        if (s.candidate?.tab === event.tab) cancel();
        if (wasOwner) {
          s.owner = null;
          cancel();
        }
        if (wasOwner && event.closed) {
          if (s.focused !== null && recoverable(s.media[s.focused])) select(s.focused);
          if (!s.candidate && s.settings.restoreOnClose) {
            const tab = s.history.find((t) => recoverable(s.media[t]));
            if (tab !== void 0) select(tab);
          }
        }
        break;
      }
      case "settings":
        Object.assign(s.settings, event.settings);
        if (!s.settings.enabled) {
          s.desktop = false;
          cancel();
          s.owner = null;
          s.history = [];
          for (const m of Object.values(s.media)) {
            m.receipt = null;
            m.hold = !m.playing;
          }
        } else if (s.focused !== null) select(s.focused);
        break;
      case "hold":
        if (s.media[event.tab]) {
          s.media[event.tab].hold = true;
          s.media[event.tab].receipt = null;
        }
        if (s.candidate?.tab === event.tab) cancel();
        break;
      case "conflict":
        if (s.media[event.tab]) {
          s.media[event.tab].conflict = true;
          s.media[event.tab].receipt = null;
        }
        if (s.candidate?.tab === event.tab) cancel();
        break;
      case "reclaim":
        if (s.media[event.tab]) s.media[event.tab].conflict = false;
        break;
      case "override":
        if (s.media[event.tab]) s.media[event.tab].override = event.kind === "auto" ? void 0 : event.kind;
        break;
      case "expire":
        if (s.candidate && event.now >= s.candidate.expires) {
          s.errors[s.candidate.tab] = "\uC804\uD658 \uC2DC\uAC04 \uCD08\uACFC \xB7 \uC218\uB3D9 \uC7AC\uC0DD \uD544\uC694";
          cancel();
        }
        break;
    }
    return { state: s, effects };
  }

  // src/background/lease.ts
  function ownsMute(lease, info, id) {
    return !!lease?.changed && !lease.conflict && !!info?.muted && info.reason === "extension" && info.extensionId === id;
  }

  // src/shared/validation.ts
  function isSnapshot(value) {
    if (!value || typeof value !== "object") return false;
    const s = value;
    return ["session", "element", "evidence"].every((k) => typeof s[k] === "string" && s[k].length < 200) && Number.isSafeInteger(s.sequence) && s.sequence > 0 && ["vod", "live", "unknown"].includes(s.kind) && ["playing", "ready", "ended", "hold", "blocked"].every((k) => typeof s[k] === "boolean") && (s.receipt === null || typeof s.receipt === "string" && s.receipt.length < 200);
  }
  function isUiSender(sender, id) {
    return sender.id === id && !!sender.url && ["popup.html", "options.html", "diagnostics.html"].some((page) => sender.url === `chrome-extension://${id}/${page}`);
  }

  // src/background/coordinator.ts
  var Coordinator = class {
    constructor(api = chrome) {
      this.api = api;
    }
    api;
    state = initial();
    leases = {};
    generation = crypto.randomUUID();
    logs = [];
    queue = Promise.resolve();
    writes = Promise.resolve();
    tabQueues = /* @__PURE__ */ new Map();
    syncing = /* @__PURE__ */ new Set();
    dirty = /* @__PURE__ */ new Set();
    early = /* @__PURE__ */ new Set();
    fault = false;
    effectsRunning = /* @__PURE__ */ new Set();
    async restore() {
      const [session, local] = await Promise.all([this.api.storage.session.get("runtime"), this.api.storage.local.get("settings")]);
      const r = session.runtime;
      if (r?.state?.version === 1) {
        this.state = r.state;
        this.leases = r.leases ?? {};
        this.generation = r.generation;
        this.logs = r.logs ?? [];
        this.state.epoch++;
        this.state.candidate = null;
      }
      if (local.settings) Object.assign(this.state.settings, local.settings);
      this.state.desktop = false;
    }
    log(event, tab) {
      if (this.state.settings.debug) this.logs = [...this.logs, { time: Date.now(), event, tab, epoch: this.state.epoch }].slice(-100);
    }
    persist() {
      const runtime = structuredClone({ state: this.state, leases: this.leases, generation: this.generation, logs: this.logs });
      const task = this.writes.then(() => this.api.storage.session.set({ runtime }));
      this.writes = task.catch(() => {
        this.fault = true;
        this.state.errors[-1] = "\uC800\uC7A5 \uC2E4\uD328 \xB7 \uC790\uB3D9 \uC81C\uC5B4 \uC911\uB2E8";
      });
      return task;
    }
    dispatch(event) {
      const task = this.queue.then(async () => {
        if (this.fault) return;
        const result = reduce(this.state, event);
        this.state = result.state;
        this.log(event.type, "tab" in event ? event.tab ?? void 0 : void 0);
        await this.persist();
        if (event.type === "settings") await this.api.storage.local.set({ settings: this.state.settings });
        for (const effect of result.effects) void this.effect(effect);
        for (const tab of new Set([...Object.keys(this.state.media), ...Object.keys(this.leases)].map(Number))) this.reconcile(tab);
      });
      this.queue = task.catch(() => {
        this.fault = true;
        this.state.errors[-1] = "\uC0C1\uD0DC \uC800\uC7A5 \uC2E4\uD328 \xB7 \uC790\uB3D9 \uC81C\uC5B4 \uC911\uB2E8";
      });
      return task;
    }
    perTab(tab, work) {
      const task = (this.tabQueues.get(tab) ?? Promise.resolve()).catch(() => {
      }).then(work);
      this.tabQueues.set(tab, task);
      void task.finally(() => {
        if (this.tabQueues.get(tab) === task) this.tabQueues.delete(tab);
      }).catch(() => {
      });
      return task;
    }
    async guardEarly(tab) {
      if (!this.state.settings.enabled || this.state.owner === tab || this.state.media[tab]?.conflict) return;
      this.early.add(tab);
      try {
        await this.perTab(tab, () => this.mute(tab, ["transitionGuard"]));
      } catch {
        this.state.errors[tab] = "\uCD08\uAE30 \uC74C\uC18C\uAC70 \uC2E4\uD328";
      }
    }
    clearEarly(tab) {
      this.early.delete(tab);
      this.reconcile(tab);
    }
    async mute(tab, wanted) {
      if (this.fault) return false;
      const current = await this.api.tabs.get(tab);
      if (current.incognito) return false;
      let lease = this.leases[tab];
      if (lease?.conflict) return wanted.length === 0;
      if (wanted.length) {
        if (!lease) {
          lease = { originalMuted: !!current.mutedInfo?.muted, changed: false, reasons: [], conflict: false };
          this.leases[tab] = lease;
        }
        lease.reasons = wanted;
        if (lease.changed && !ownsMute(lease, current.mutedInfo, this.api.runtime.id)) {
          lease.conflict = true;
          this.state.errors[tab] = "\uC678\uBD80 \uC74C\uC18C\uAC70 \uBCC0\uACBD \xB7 \uC81C\uC5B4 \uC591\uBCF4";
          await this.persist();
          void this.dispatch({ type: "conflict", tab });
          return false;
        }
        if (!current.mutedInfo?.muted) {
          lease.changed = true;
          await this.persist();
          const updated = await this.api.tabs.update(tab, { muted: true });
          if (!updated?.mutedInfo?.muted) return false;
        }
        await this.persist();
        return true;
      }
      if (lease) {
        lease.reasons = [];
        if (ownsMute(lease, current.mutedInfo, this.api.runtime.id) && !lease.originalMuted) {
          await this.persist();
          await this.api.tabs.update(tab, { muted: false });
        }
        delete this.leases[tab];
        await this.persist();
      }
      return true;
    }
    async observeMute(tab, info) {
      if (info.reason === "extension" && info.extensionId === this.api.runtime.id) return;
      if (!this.leases[tab] && !this.state.media[tab]) return;
      const lease = this.leases[tab];
      if (lease) {
        lease.changed = false;
        lease.conflict = true;
      }
      if (info.reason === "user" && !info.muted && this.state.media[tab]) {
        delete this.leases[tab];
        if (!recoverable({ ...this.state.media[tab], conflict: false })) {
          await this.dispatch({ type: "conflict", tab });
          return;
        }
        await this.dispatch({ type: "reclaim", tab });
        await this.dispatch({ type: "select", tab });
      } else if (info.reason === "user" && info.muted) {
        this.leases[tab] = { originalMuted: true, changed: false, reasons: reasons(this.state, tab), conflict: false };
        await this.persist();
      } else await this.dispatch({ type: "conflict", tab });
    }
    async receive(tab, document, window, snapshot) {
      this.early.delete(tab);
      await this.dispatch({ type: "snapshot", media: { ...snapshot, tab, document, window, conflict: false } });
    }
    async command(m, action, epoch) {
      const c = { v: 1, type: "COMMAND", action, generation: this.generation, epoch, operation: crypto.randomUUID(), session: m.session, element: m.element, receipt: m.receipt };
      try {
        const tab = await this.api.tabs.get(m.tab);
        if (tab.discarded || tab.frozen) return { ok: false, error: "discarded-or-frozen" };
        const r = await Promise.race([this.api.tabs.sendMessage(m.tab, c, { documentId: m.document }), new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: "command-timeout" }), 5e3))]);
        const current = this.state.media[m.tab];
        if (current?.document !== m.document || current.session !== m.session || current.element !== m.element) return { ok: false, error: "target-replaced" };
        if (r?.snapshot && isSnapshot(r.snapshot) && r.snapshot.session === m.session && r.snapshot.element === m.element) await this.receive(m.tab, m.document, m.window, r.snapshot);
        return r ?? { ok: false, error: "empty-response" };
      } catch {
        return { ok: false, error: "content-unavailable" };
      }
    }
    valid(effect) {
      return this.state.settings.enabled && this.state.candidate?.epoch === effect.epoch && !this.fault;
    }
    async effect(e) {
      const key = `${e.type}:${e.tab}:${e.epoch}`;
      if (this.effectsRunning.has(key)) return;
      this.effectsRunning.add(key);
      if (e.type === "prepare") setTimeout(() => void this.dispatch({ type: "expire", now: Date.now() }), 8100);
      try {
        if (e.type === "prepare") {
          const result = await this.perTab(e.tab, async () => {
            if (!this.valid(e)) return { ok: false, error: "cancelled" };
            if (!await this.mute(e.tab, ["transitionGuard", ...reasons(this.state, e.tab)])) return { ok: false, error: "guard-failed" };
            let m = this.state.media[e.tab];
            if (!m) return { ok: false, error: "missing" };
            const probe = await this.command(m, "PROBE", e.epoch);
            m = this.state.media[e.tab];
            if (!this.valid(e) || !probe.ok || !m || m.hold || m.ended || m.conflict) return { ok: false, error: probe.error ?? "manual-hold" };
            if (!m.playing && m.receipt) {
              const resumed = await this.command(m, "RESUME", e.epoch);
              if (!resumed.ok) return resumed;
            }
            m = this.state.media[e.tab];
            if (!m?.ready || !m.playing) return { ok: false, error: "loading" };
            return { ok: true };
          });
          if (result.error === "loading") return;
          await this.dispatch({ type: "prepared", tab: e.tab, epoch: e.epoch, ok: result.ok, error: result.error });
        } else {
          const ok = await this.perTab(e.tab, async () => {
            if (!this.valid(e)) return false;
            if (!await this.mute(e.tab, ["transitionGuard"])) return false;
            if (!this.valid(e)) return false;
            const m = this.state.media[e.tab];
            if (m && effectiveKind(m) === "vod" && m.playing) {
              const r = await this.command(m, "PAUSE", e.epoch);
              if (!r.ok) this.state.errors[e.tab] = "\uC815\uC9C0 \uC2E4\uD328 \xB7 \uC74C\uC18C\uAC70 \uB300\uCCB4";
            }
            return this.valid(e);
          });
          await this.dispatch({ type: "suppressed", tab: e.tab, epoch: e.epoch, ok });
        }
      } catch {
        await this.dispatch({ type: e.type === "prepare" ? "prepared" : "suppressed", tab: e.tab, epoch: e.epoch, ok: false, error: "tab-effect-failed" });
      } finally {
        this.effectsRunning.delete(key);
        this.reconcile(e.tab);
      }
    }
    retryCandidate() {
      const c = this.state.candidate;
      if (c?.phase === "prepare" && this.state.media[c.tab]?.ready && this.state.media[c.tab]?.playing) void this.effect({ type: "prepare", tab: c.tab, epoch: c.epoch });
    }
    reconcile(tab) {
      this.dirty.add(tab);
      if (this.syncing.has(tab)) return;
      this.syncing.add(tab);
      void this.perTab(tab, async () => {
        let passes = 0;
        while (passes++ < 5 && this.dirty.delete(tab) && !this.fault) {
          const s = this.state, m = s.media[tab];
          const desired = m ? reasons(s, tab) : this.early.has(tab) && s.settings.enabled ? ["transitionGuard"] : [];
          if (s.candidate?.phase === "suppress" && s.owner === tab) desired.push("transitionGuard");
          const ok = await this.mute(tab, desired);
          if (this.state !== s) {
            this.dirty.add(tab);
            continue;
          }
          if (!ok || !m || m.conflict) continue;
          if (!s.settings.enabled) {
            if (m.receipt) await this.command(m, "RESET", s.epoch);
            continue;
          }
          if (s.candidate?.tab === tab || s.desktop && m.hold) continue;
          if ((s.desktop || s.owner !== tab) && effectiveKind(m) === "vod" && m.playing) {
            const r = await this.command(m, "PAUSE", s.epoch);
            if (!r.ok) {
              this.state.errors[tab] = "\uC815\uC9C0 \uC2E4\uD328 \xB7 \uC74C\uC18C\uAC70 \uB300\uCCB4";
              this.dirty.delete(tab);
            }
          } else if (!s.desktop && s.owner === tab && s.candidate?.phase !== "suppress" && m.receipt && !m.hold && !m.blocked) {
            await this.command(m, "RESUME", s.epoch);
          }
        }
      }).catch(() => {
        this.dirty.delete(tab);
        if (this.state.media[tab]) this.state.errors[tab] = "\uD0ED \uC811\uADFC \uBD88\uAC00 \xB7 \uC7AC\uAC1C \uD544\uC694";
      }).finally(() => {
        this.syncing.delete(tab);
        if (this.dirty.has(tab) && !this.fault) this.reconcile(tab);
      });
    }
    async hold(tab) {
      await this.dispatch({ type: "hold", tab });
      const m = this.state.media[tab];
      if (m) await this.command(m, "HOLD", this.state.epoch);
    }
    async setEnabled(enabled) {
      await this.dispatch({ type: "settings", settings: { enabled } });
      if (!enabled) {
        this.early.clear();
        for (const m of Object.values(this.state.media)) await this.command(m, "RESET", this.state.epoch);
        for (const tab of Object.keys(this.leases).map(Number)) this.reconcile(tab);
      }
    }
    async reclaim(tab) {
      await this.perTab(tab, async () => {
        const current = await this.api.tabs.get(tab);
        if (!ownsMute(this.leases[tab], current.mutedInfo, this.api.runtime.id)) delete this.leases[tab];
        await this.dispatch({ type: "reclaim", tab });
      });
    }
    async forget(tab, closed) {
      this.early.delete(tab);
      await this.dispatch({ type: "remove", tab, closed });
      if (closed) {
        delete this.leases[tab];
        await this.persist();
      }
    }
    async probeAll() {
      for (const m of Object.values(this.state.media)) {
        const r = await this.command(m, "PROBE", this.state.epoch);
        if (!r.ok) {
          await this.dispatch({ type: "hold", tab: m.tab });
          this.state.errors[m.tab] = "\uC138\uC158 \uC7AC\uD655\uC778 \uC2E4\uD328 \xB7 \uC218\uB3D9 \uC7AC\uAC1C \uD544\uC694";
        }
      }
    }
  };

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

  // src/background/index.ts
  var coordinator = new Coordinator();
  var desktop = new DesktopLink(coordinator);
  var retired = /* @__PURE__ */ new Map();
  var focusTimer;
  var ready = coordinator.restore().catch(() => {
    coordinator.state.settings.enabled = false;
    coordinator.state.errors[-1] = "\uBCF5\uC6D0 \uC2E4\uD328 \xB7 \uC790\uB3D9 \uC81C\uC5B4 OFF";
  });
  async function focus() {
    const windows = await chrome.windows.getAll({ windowTypes: ["normal"] });
    const w = windows.find((w2) => w2.focused && !w2.incognito);
    const [tab] = w ? await chrome.tabs.query({ active: true, windowId: w.id }) : [];
    await coordinator.dispatch({ type: "focus", tab: tab?.id ?? null, browserFocused: !!w });
  }
  function scheduleFocus() {
    clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      void ready.then(focus).catch(() => {
      });
    }, 80);
  }
  async function scan(tab) {
    try {
      await chrome.tabs.sendMessage(tab, { type: "SCAN" }, { frameId: 0 });
    } catch {
    }
  }
  chrome.tabs.onActivated.addListener(() => scheduleFocus());
  chrome.windows.onFocusChanged.addListener(() => scheduleFocus());
  chrome.tabs.onAttached.addListener(() => scheduleFocus());
  chrome.tabs.onRemoved.addListener((tab) => {
    void ready.then(async () => {
      await focus();
      await coordinator.forget(tab, true);
      retired.delete(tab);
    }).catch(() => {
    });
  });
  chrome.tabs.onReplaced.addListener((added, removed) => {
    void ready.then(async () => {
      await coordinator.forget(removed, false);
      await scan(added);
    }).catch(() => {
    });
  });
  chrome.tabs.onCreated.addListener((tab) => {
    if (tab.id && !tab.incognito && route(tab.pendingUrl ?? tab.url ?? "")) void ready.then(() => coordinator.guardEarly(tab.id));
  });
  chrome.tabs.onUpdated.addListener((tab, change, current) => {
    if (current.incognito) return;
    void ready.then(async () => {
      if (change.mutedInfo) await coordinator.observeMute(tab, change.mutedInfo);
      if (change.discarded || change.frozen) {
        await coordinator.hold(tab);
        return;
      }
      if (change.url || change.status === "loading") {
        const next = route(change.url ?? current.url ?? "");
        const old = coordinator.state.media[tab];
        if (old && next?.session !== old.session) {
          if (!next) await coordinator.forget(tab, false);
          else await coordinator.hold(tab);
        }
        if (next) await coordinator.guardEarly(tab);
        else coordinator.clearEarly(tab);
        await scan(tab);
      }
      if (change.status === "complete") await scan(tab);
    }).catch(() => {
    });
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (!message || typeof message !== "object") return;
    const msg = message;
    if (msg.v !== 1 || sender.id !== chrome.runtime.id) return;
    void ready.then(async () => {
      if (msg.type === "SNAPSHOT") {
        if (sender.frameId !== 0 || !sender.tab?.id || sender.tab.incognito || !sender.documentId || retired.get(sender.tab.id)?.has(sender.documentId)) return { ok: false };
        const tab2 = await chrome.tabs.get(sender.tab.id);
        const r = route(tab2.url ?? "");
        if (!r || r.session !== route(sender.url ?? "")?.session) return { ok: false };
        if (msg.snapshot === null) {
          await coordinator.forget(tab2.id, false);
          coordinator.clearEarly(tab2.id);
          return { ok: true };
        }
        if (!isSnapshot(msg.snapshot) || msg.snapshot.session !== r.session) return { ok: false };
        const old = coordinator.state.media[tab2.id];
        if (old && old.document !== sender.documentId) {
          const set = retired.get(tab2.id) ?? /* @__PURE__ */ new Set();
          set.add(old.document);
          retired.set(tab2.id, set);
        }
        await coordinator.receive(tab2.id, sender.documentId, tab2.windowId, msg.snapshot);
        if (msg.snapshot.userPlay === true && msg.snapshot.playing && tab2.active && (await chrome.windows.get(tab2.windowId)).focused) {
          const current = coordinator.state.media[tab2.id];
          if (current?.document === sender.documentId && current.session === msg.snapshot.session && current.element === msg.snapshot.element && (!old || old.document !== sender.documentId || old.sequence < msg.snapshot.sequence))
            desktop.take(tab2.id);
        }
        coordinator.retryCandidate();
        return { ok: true };
      }
      if (!isUiSender(sender, chrome.runtime.id)) return { ok: false, error: "forbidden" };
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const tab = active?.id;
      switch (msg.type) {
        case "GET_STATUS":
          return { ok: true, state: coordinator.state, desktopStatus: desktop.status, leases: coordinator.leases, logs: coordinator.logs, activeTab: tab };
        case "SET_ENABLED":
          if (typeof msg.enabled === "boolean") await coordinator.setEnabled(msg.enabled);
          desktop.update();
          break;
        case "SETTINGS": {
          const input = msg.settings;
          const settings = {};
          for (const key of Object.keys(defaults)) if (key !== "enabled" && typeof input?.[key] === "boolean") settings[key] = input[key];
          await coordinator.dispatch({ type: "settings", settings });
          desktop.update();
          break;
        }
        case "SELECT":
          if (tab !== void 0) {
            if (coordinator.state.desktop) desktop.take(tab);
            else await coordinator.dispatch({ type: "select", tab });
          }
          break;
        case "HOLD":
          if (tab !== void 0) await coordinator.hold(tab);
          break;
        case "RECLAIM":
          if (tab !== void 0) await coordinator.reclaim(tab);
          break;
        case "OVERRIDE":
          if (tab !== void 0 && ["auto", "vod", "live", "unknown"].includes(msg.kind)) await coordinator.dispatch({ type: "override", tab, kind: msg.kind });
          break;
        default:
          return { ok: false, error: "unsupported-command" };
      }
      return { ok: true };
    }).then(reply).catch(() => reply({ ok: false, error: "request-failed" }));
    return true;
  });
  async function inject() {
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getManifest().host_permissions });
    for (const tab of tabs) if (tab.id && !tab.incognito && !tab.discarded) {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
        await scan(tab.id);
      } catch {
      }
    }
    setTimeout(() => {
      void ready.then(async () => {
        if (coordinator.state.owner !== null || coordinator.state.candidate) return;
        const eligible = Object.values(coordinator.state.media).filter((m) => tabs.some((t) => t.id === m.tab) && !m.hold && !m.blocked && !m.ended && !m.conflict && (m.playing || m.receipt));
        if (eligible.length === 1) await coordinator.dispatch({ type: "select", tab: eligible[0].tab });
        else if (eligible.length > 1) {
          coordinator.state.errors[-1] = "\uC5EC\uB7EC \uBBF8\uB514\uC5B4 \uAC10\uC9C0 \xB7 \uD31D\uC5C5\uC5D0\uC11C \uB2F4\uB2F9\uC744 \uC120\uD0DD\uD558\uC138\uC694";
          await coordinator.persist();
        }
      }).catch(() => {
      });
    }, 300);
  }
  chrome.runtime.onInstalled.addListener(() => {
    void ready.then(inject).catch(() => {
    });
  });
  chrome.runtime.onStartup.addListener(() => {
    void ready.then(inject).catch(() => {
    });
  });
  void ready.then(async () => {
    desktop.update();
    await focus();
    await coordinator.probeAll();
    await coordinator.dispatch({ type: "expire", now: Date.now() });
  }).catch(() => {
  });
})();
