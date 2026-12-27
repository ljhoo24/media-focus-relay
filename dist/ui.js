"use strict";
(() => {
  // src/ui/index.ts
  var $ = (id) => document.getElementById(id);
  var send = (type, body = {}) => chrome.runtime.sendMessage({ v: 1, type, ...body });
  async function refresh() {
    try {
      const result = await send("GET_STATUS");
      if (!result?.ok) throw new Error();
      const s = result.state, tab = result.activeTab, m = tab === void 0 ? void 0 : s.media[tab];
      const owner = s.owner === null ? void 0 : s.media[s.owner];
      if ($("extensionId")) $("extensionId").textContent = chrome.runtime.id;
      const link = $("desktopLink");
      if (link) link.checked = !!s.settings.desktopLink;
      if ($("desktopStatus")) $("desktopStatus").textContent = result.desktopStatus;
      if (s.desktop && $("owner")) $("owner").textContent = "VideoPlayer\uC5D0\uC11C \uC7AC\uC0DD \uC911";
      else if ($("owner")) $("owner").textContent = owner ? `\uD0ED ${owner.tab} \xB7 ${owner.session.split(":")[0]} \xB7 ${owner.override ?? owner.kind} \xB7 ${owner.blocked ? "\uC218\uB3D9 \uC7AC\uC0DD \uD544\uC694" : owner.hold ? "\uC790\uB3D9 \uC7AC\uAC1C \uBCF4\uB958" : owner.playing ? "\uC7AC\uC0DD \uC911" : "\uC815\uC9C0"}` : "\uB2F4\uB2F9 \uC5C6\uC74C \xB7 \uC601\uC0C1\uC744 \uC9C1\uC811 \uC7AC\uC0DD\uD558\uC138\uC694";
      if ($("notice")) $("notice").textContent = m?.conflict ? "\uC678\uBD80 \uC81C\uC5B4\uC640 \uCDA9\uB3CC\uD558\uC5EC \uC81C\uC5B4\uB97C \uC591\uBCF4\uD588\uC2B5\uB2C8\uB2E4." : m?.kind === "unknown" && !m.override ? "\uC885\uB958 \uD310\uBCC4 \uADFC\uAC70 \uBD80\uC871: \uC74C\uC18C\uAC70\uB9CC \uC801\uC6A9\uD569\uB2C8\uB2E4. \uD544\uC694\uD558\uBA74 \uD604\uC7AC \uC138\uC158\uC744 VOD\uB85C \uC9C0\uC815\uD558\uC138\uC694." : s.candidate ? "\uC804\uD658 \uC900\uBE44 \uC911 \xB7 \uAE30\uC874 \uB2F4\uB2F9 \uC720\uC9C0" : "";
      for (const key of ["enabled", "restoreOnClose", "muteWhenChromeUnfocused", "debug"]) {
        const el = $(key);
        if (el) el.checked = s.settings[key];
      }
      for (const id of ["select", "hold", "reclaim"]) {
        const el = $(id);
        if (el) el.disabled = !m || !s.settings.enabled;
      }
      const kind = $("kind");
      if (kind) {
        kind.disabled = !m;
        kind.value = m?.override ?? "auto";
      }
      if ($("diagnostic")) {
        const sanitized = { ...s, media: Object.values(s.media).map((x) => ({ tab: x.tab, site: x.session.split(":")[0], kind: x.kind, override: x.override, playing: x.playing, ready: x.ready, hold: x.hold, receipt: !!x.receipt, conflict: x.conflict, blocked: x.blocked })), leases: result.leases, logs: result.logs };
        $("diagnostic").textContent = JSON.stringify(sanitized, null, 2);
      }
      if ($("errors")) $("errors").textContent = Object.entries(s.errors).map(([tab2, error]) => `\uD0ED ${tab2}: ${error}`).join("\n");
    } catch {
      if ($("errors")) $("errors").textContent = "\uC0C1\uD0DC\uB97C \uC77D\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uD655\uC7A5 \uC0C8\uB85C\uACE0\uCE68 \uD6C4 \uB2E4\uC2DC \uC5EC\uC138\uC694.";
    }
  }
  for (const [id, type] of [["select", "SELECT"], ["hold", "HOLD"], ["reclaim", "RECLAIM"]]) $(id)?.addEventListener("click", async () => {
    await send(type);
    await refresh();
  });
  $("enabled")?.addEventListener("change", async (e) => {
    await send("SET_ENABLED", { enabled: e.target.checked });
    await refresh();
  });
  for (const key of ["restoreOnClose", "muteWhenChromeUnfocused", "debug"]) $(key)?.addEventListener("change", async (e) => {
    await send("SETTINGS", { settings: { [key]: e.target.checked } });
    await refresh();
  });
  $("desktopLink")?.addEventListener("change", async (e) => {
    const input = e.target;
    const permissions = { permissions: ["nativeMessaging"] };
    try {
      if (input.checked && !await chrome.permissions.request(permissions)) {
        input.checked = false;
        return;
      }
      await send("SETTINGS", { settings: { desktopLink: input.checked } });
      if (!input.checked) await chrome.permissions.remove(permissions);
      await refresh();
    } catch {
      input.checked = false;
      if ($("errors")) $("errors").textContent = "\uC5F0\uB3D9 \uAD8C\uD55C\uC744 \uD655\uC778\uD558\uC138\uC694.";
    }
  });
  $("kind")?.addEventListener("change", async (e) => {
    await send("OVERRIDE", { kind: e.target.value });
    await refresh();
  });
  $("refresh")?.addEventListener("click", () => void refresh());
  $("copy")?.addEventListener("click", async () => {
    await navigator.clipboard.writeText($("diagnostic")?.textContent ?? "");
    $("copy").textContent = "\uBCF5\uC0AC\uB428";
  });
  void refresh();
})();
