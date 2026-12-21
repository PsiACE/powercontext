/*
Copyright (c) 2026 OceanBase.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/
"use strict";
(async () => {
  const bridge = window.powercontextPluginClient();
  const context = await bridge.context();
  const t = window.teamMemoryLabels[context.language] || window.teamMemoryLabels.en;
  document.documentElement.lang = context.language === "zh" ? "zh-CN" : "en";
  document.documentElement.dataset.bsTheme = context.theme;

  const sections = document.querySelector("#sections");
  const scopeSelect = document.querySelector("#space");
  const tabs = document.querySelector("#tabs");
  const activity = document.querySelector("#activity");
  const workspace = document.querySelector("#workspace");
  const routes = ["experience", "skill", "review"];
  const promptKeys = ["refine_experience", "derive_skill", "revise_skill"];
  const fields = {
    experience: ["situation", "action", "outcome", "lesson"],
    skill: ["name", "description", "instructions", "validation"],
  };
  const reviewColors = { pending: "yellow", approved: "green", rejected: "secondary" };
  const state = { scope: "", tab: "experience", reviewFamily: "experience", status: "pending", selection: null, q: "" };
  const spaces = new Map();
  const sharedKinds = new Set(["team", "project"]);
  let spacesCursor = null;
  let canCreate = false;
  let canCreatePersonal = false;
  let renderVersion = 0;
  let sharedView = false;
  let lastSharedScope = "";
  const part = encodeURIComponent;

  function element(tag, text, props = {}) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
    return node;
  }

  function button(text, onClick, style = "btn") {
    const node = element("button", text, { type: "button", class: style });
    node.onclick = onClick;
    return node;
  }

  function message(text = "", failed = false) {
    activity.textContent = text;
    activity.className = `alert ${failed ? "alert-danger" : "alert-info"}`;
    activity.hidden = !text;
  }

  function showError(error) {
    const key = error.code === "unattended_read_required" ? "unattendedReadRequired"
      : { 403: "denied", 404: "unavailable", 409: "conflict", 412: "conflict" }[error.status];
    message(key ? t[key] : t.error, true);
  }

  async function request(method, path, options) {
    const response = await bridge.request(method, path, options);
    if (!response.ok) throw Object.assign(new Error(t.error), { status: response.status, code: response.json?.error?.code });
    return response.json;
  }

  function choose(tab, selection = null) {
    if (state.tab !== tab) state.q = "";
    state.tab = tab;
    state.selection = selection;
    window.scrollTo(0, 0);
    render();
  }

  function option(label, value) {
    return element("option", label, { value });
  }

  function formField(name, value, multiline = true) {
    const control = element(multiline ? "textarea" : "input", null, { name, class: "form-control mt-1" });
    if (multiline) control.rows = name === "instructions" ? 8 : 3;
    control.value = value || "";
    const label = element("label", t[name] || name, { class: "form-label mb-3" });
    label.append(control);
    return label;
  }

  function requestKeys() {
    const keys = new Map();
    return value => {
      const intent = JSON.stringify(value);
      if (!keys.has(intent)) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        keys.set(intent, Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join(""));
      }
      return keys.get(intent);
    };
  }

  function badge(label, color = "secondary") {
    return element("span", label, { class: `badge bg-${color}-lt` });
  }

  function card(title) {
    const section = element("section", null, { class: "card mb-3" });
    const header = element("div", null, { class: "card-header" });
    const body = element("div", null, { class: "card-body" });
    header.append(element("h2", title, { class: "card-title mb-0" }));
    section.append(header, body);
    return { section, body };
  }

  function busyButton(label, action, style) {
    const item = button(label, async () => {
      item.disabled = true;
      try {
        await action();
      } catch (error) {
        showError(error);
      } finally {
        item.disabled = false;
      }
    }, style);
    return item;
  }

  function submit(form, label, save, style = "btn-primary", controls = form) {
    const submitButton = element("button", label, { type: "submit", class: `btn ${style}` });
    controls.append(submitButton);
    form.onsubmit = async event => {
      event.preventDefault();
      submitButton.disabled = true;
      try {
        await save(Object.fromEntries(new FormData(form)));
      } catch (error) {
        showError(error);
      } finally {
        submitButton.disabled = false;
      }
    };
  }

  function renderContent(panel, content, keys) {
    for (const key of keys) {
      const value = content[key];
      if (value === undefined || value === "" || (Array.isArray(value) && !value.length)) continue;
      const section = element("section", null, { class: "document-section" });
      section.append(element("h3", t[key]));
      if (Array.isArray(value)) {
        const list = element("ul");
        list.append(...value.map(entry => element("li", entry)));
        section.append(list);
      } else {
        section.append(element("p", value, { class: "workspace-text" }));
      }
      panel.append(section);
    }
  }

  function readingHeader(panel, title, meta, subtitle) {
    const header = element("header", null, { class: "document-heading mb-3 pb-3 border-bottom" });
    header.append(meta, element("h2", title, { class: "page-title-lg mt-2 mb-0" }));
    if (subtitle) header.append(element("p", subtitle, { class: "text-secondary small mt-2 mb-0" }));
    panel.append(header);
  }

  function artifactRef(family, item) {
    return { family, artifact_id: item.artifact_id, revision: item.revision };
  }

  function dreamProgress(base, path, panel, version) {
    const progress = card(t.dreamProgress);
    const operations = ["derive_skill", "refine_experience"];
    const rows = new Map();
    const tickets = new Map();
    const timers = new Map();
    const list = element("div", null, { class: "list-group list-group-flush mb-2" });

    function update(operation, label, color, candidate) {
      const row = rows.get(operation);
      const status = element("span", null, { role: "status" });
      status.append(badge(label, color));
      row.replaceChildren(element("span", t[operation], { class: "fw-medium" }), status);
      if (candidate) {
        const permissions = candidate.permissions;
        const canReview = candidate.status === "pending" &&
          (permissions == null || permissions.can_approve || permissions.can_reject);
        row.append(button(canReview ? t.openReview : t.viewProposal, () => {
          state.reviewFamily = candidate.family;
          state.status = candidate.status;
          choose("review", candidate.candidate_id);
        }, "btn btn-sm btn-link"));
      }
    }

    async function refresh(operation, submitted) {
      clearTimeout(timers.get(operation));
      const ticket = (tickets.get(operation) || 0) + 1;
      tickets.set(operation, ticket);
      const current = () => version === renderVersion && ticket === tickets.get(operation);
      if (submitted?.status === "queued") update(operation, t.dreamRunQueued, "secondary");
      try {
        const run = await request("GET", path, { query: { operation } });
        if (!current()) return;
        if (run.candidate_id) {
          const candidate = await request("GET", `${base}/candidates/${part(run.candidate_id)}`)
            .catch(error => {
              if (![403, 404].includes(error.status)) throw error;
              return null;
            });
          if (current()) update(operation, candidate ? t[candidate.status] : t.dreamProposalUnavailable,
            candidate ? reviewColors[candidate.status] : "secondary", candidate);
          return;
        }
        const states = {
          queued: [t.dreamRunQueued, "secondary"],
          running: [t.dreamRunRunning, "blue"],
          succeeded: [run.outcome === "needs_evidence" ? t.dreamNeedsEvidence : t.dreamNoProposal, "secondary"],
          failed: [t.dreamRunFailed, "red"],
        };
        update(operation, ...(states[run.status] || [t.dreamNotSubmitted, "secondary"]));
        if (run.status === "queued" || run.status === "running") {
          timers.set(operation, setTimeout(() => {
            if (current()) refresh(operation);
          }, 3000));
        }
      } catch (error) {
        if (current()) update(operation, t.dreamProgressUnavailable, "secondary");
      }
    }

    for (const operation of operations) {
      const row = element("div", null, { class: "list-group-item d-flex align-items-center flex-wrap gap-2 px-0" });
      rows.set(operation, row);
      list.append(row);
      update(operation, t.loading, "secondary");
    }
    const refreshAll = () => Promise.all(operations.map(operation => refresh(operation)));
    progress.body.append(list, busyButton(t.refreshDreamProgress, refreshAll, "btn btn-sm"));
    panel.append(progress.section);
    refreshAll();
    return refresh;
  }

  function dreamActions(base, family, ref, writable, panel, version, refreshProgress) {
    const target = artifactRef(family, ref);
    const key = requestKeys();
    async function create(operation, artifacts, revisionTarget) {
      const intent = { operation, artifacts, target: revisionTarget };
      const run = await request("POST", `${base}/dreams`, { json: { ...intent, idempotency_key: key(intent) } });
      if (version !== renderVersion) return;
      if (refreshProgress) {
        await refreshProgress(operation, run);
        return;
      }
      state.tab = "review";
      state.reviewFamily = operation === "refine_experience" ? "experience" : "skill";
      state.status = "pending";
      state.selection = null;
      await render(t.dreamQueued);
    }

    const toolbar = element("div", null, { class: "mt-4" });
    if (family === "experience") {
      const form = element("form");
      submit(form, t.deriveFromExperience, () => create("derive_skill", [target]), "btn-outline-primary");
      toolbar.append(form);
    }
    if (writable) {
      const operation = family === "experience" ? "refine_experience" : "revise_skill";
      const details = element("details", null, { class: "supporting-details mt-3" });
      details.append(element("summary", t[operation]));
      details.ontoggle = async () => {
        if (!details.open || details.querySelector("form")) return;
        const form = element("form");
        const evidence = element("select", null, { name: "evidence", required: "", class: "form-select mt-1" });
        evidence.append(option(t.chooseEvidence, ""));
        const label = element("label", t.evidence, { class: "form-label mb-3" });
        label.append(evidence);
        form.append(label);
        let cursor;
        const more = button(t.next, load, "btn me-2");
        async function load() {
          more.disabled = true;
          try {
            const page = await request("GET", `${base}/artifacts/experience`, {
              query: { preview: true, ...(cursor ? { cursor } : {}) },
            });
            for (const item of page.items) {
              if (!item.has_local_lineage || (family === "experience" && item.artifact_id === ref.artifact_id)) continue;
              const name = item.summary ? `${item.title} · ${item.summary}` : item.title;
              evidence.append(option(name, JSON.stringify(artifactRef("experience", item))));
            }
            cursor = page.next_cursor || undefined;
            more.hidden = !cursor;
          } catch (error) {
            showError(error);
          } finally {
            more.disabled = false;
          }
        }
        form.append(more);
        submit(form, t.submitDream, data => create(operation, [target, JSON.parse(data.evidence)], target));
        details.append(form);
        await load();
      };
      toolbar.append(details);
    }
    panel.append(toolbar);
  }

  async function record(base, family, ref, panel, version) {
    const path = `${base}/artifacts/${family}/${part(ref.artifact_id)}`;
    const snapshot = await request("GET", `${path}/revisions/${ref.revision}`);
    const writable = await request("GET", `${path}/can-write`);
    if (version !== renderVersion) return;
    const value = snapshot.content;
    const skill = family === "skill";
    const meta = element("div", `${t[family]} · ${t.revision} ${ref.revision}`, { class: "document-meta" });
    readingHeader(panel, (skill ? value.description || value.name : value.lesson || value.situation) || t[family],
      meta, skill ? value.name : null);
    const body = element("div", null, { class: "document-body" });
    renderContent(body, value, skill ? ["instructions", "validation"] : ["situation", "action", "outcome"]);
    panel.append(body);
    const refreshProgress = skill ? null : dreamProgress(base, `${path}/revisions/${ref.revision}/dreams`, panel, version);
    dreamActions(base, family, ref, writable && !(skill && value.package?.file_count > 1), panel, version, refreshProgress);
    if (!writable || (family === "skill" && value.package?.file_count > 1)) return;
    const editor = element("details", null, { class: "supporting-details mt-3" });
    editor.append(element("summary", t.edit));
    const form = element("form");
    const inputs = { ...value };
    if (skill && value.package) {
      const heading = "\n\n## Validation\n\n";
      const split = value.instructions.lastIndexOf(heading);
      if (split >= 0) {
        const checks = value.instructions.slice(split + heading.length).split("\n");
        if (checks.every(line => line.startsWith("- "))) {
          inputs.instructions = value.instructions.slice(0, split);
          inputs.validation = checks.map(line => line.slice(2));
        }
      }
    }
    for (const key of fields[family]) {
      const initial = key === "validation" ? (inputs[key] || []).join("\n") : inputs[key];
      form.append(formField(key, initial, key !== "name"));
    }
    submit(form, t.save, async formData => {
      const content = { ...value, ...formData };
      if (skill) {
        delete content.package;
        content.instructions = content.instructions.trimEnd();
        content.validation = content.validation.split("\n").map(line => line.trim()).filter(Boolean);
      }
      const updated = await request("PUT", path, { json: { revision: ref.revision, content } });
      if (version === renderVersion) {
        state.selection = { ...ref, revision: updated.revision };
        await render(t.saved);
      }
    });
    editor.append(form);
    panel.append(editor);
  }

  async function prompt(base, key, panel, version) {
    const path = `${base}/prompts/dream.${key}`;
    const data = await request("GET", path);
    if (version !== renderVersion) return;
    const meta = element("div", null, { class: "document-meta mb-3" });
    meta.append(element("code", `dream.${key}`), badge(data.mode === "custom" ? t.custom : t.auto));
    if (data.artifact) meta.append(element("span", `${t.revision} ${data.artifact.revision}`));
    panel.append(meta, element("h3", t.instructions, { class: "section-title" }));
    panel.append(element("pre", data.effective?.instructions ?? data.builtin?.instructions ?? "", {
      class: "workspace-text",
    }));
    if (data.status !== "supported") return;
    const form = element("form", null, { class: "mt-3" });
    const mode = element("select", null, { name: "mode", class: "form-select mt-1" });
    mode.append(option(t.auto, "auto"), option(t.custom, "custom"));
    mode.value = data.mode;
    const label = element("label", t.mode, { class: "form-label mb-3" });
    label.append(mode);
    form.append(label, formField("instructions", data.mode === "custom" ? data.effective?.instructions : ""));
    submit(form, t.save, async value => {
      const custom = value.mode === "custom";
      const content = {
        schema_version: "powercontext.prompt.v1", mode: value.mode,
        instructions: custom ? value.instructions : "",
        demonstrations: custom ? data.effective?.demonstrations || [] : [],
      };
      await request("PUT", path, { json: { revision: data.artifact?.revision || 0, content } });
      if (version === renderVersion) await render(t.saved);
    });
    panel.append(form);
  }

  async function review(base, id, panel, version) {
    const path = `${base}/candidates/${part(id)}`;
    const candidate = await request("GET", path);
    const target = candidate.target;
    const permissions = candidate.permissions;
    const mayApprove = permissions?.can_approve ?? true;
    const targetWritable = !target || (mayApprove && await request(
      "GET", `${base}/artifacts/${target.family}/${part(target.artifact_id)}/can-write`,
    ));
    if (version !== renderVersion) return;
    const meta = element("div", `${t[candidate.family]} · ${t.revision} ${candidate.version}`, { class: "document-meta" });
    meta.append(badge(t[candidate.status], reviewColors[candidate.status]));
    readingHeader(panel, candidateTitle(candidate), meta);
    const proposal = card(t.proposal);
    if (target) proposal.body.append(element("p", `${t.target} ${target.revision}`, { class: "text-secondary" }));
    renderContent(proposal.body, candidate.proposal, fields[candidate.family] || []);
    panel.append(proposal.section);
    if (candidate.reason) {
      const reason = card(t.reviewReason);
      reason.body.append(element("p", candidate.reason, { class: "workspace-text mb-0" }));
      panel.append(reason.section);
    }
    if (candidate.result_artifact) {
      const result = candidate.result_artifact;
      panel.append(button(t.result, () => choose(result.family, result), "btn btn-success"));
    }
    if (candidate.status !== "pending") return;
    async function decide(action, reason) {
      const result = await request("POST", `${path}/${action}`, {
        json: { expected_version: candidate.version, reason },
      });
      if (version === renderVersion) {
        state.status = result.status;
        await render(t.saved);
      }
    }
    if (mayApprove && targetWritable) {
      const form = element("form");
      submit(form, t.approve, () => decide("approve"));
      panel.append(form);
    }
    if (permissions?.can_reject ?? true) {
      const reject = element("details", null, { class: "supporting-details mt-3" });
      reject.append(element("summary", t.reject));
      const form = element("form");
      const reason = formField("reason", "");
      reason.querySelector("textarea").required = true;
      form.append(reason);
      submit(form, t.reject, value => decide("reject", value.reason), "btn-outline-danger");
      reject.append(form);
      panel.append(reject);
    }
  }

  function saveSettings(base, version) {
    return async (method, suffix, json) => {
      await request(method, `${base}${suffix}`, { json });
      if (version === renderVersion) await render(t.saved);
    };
  }

  function settingRow(panel, save, enabled) {
    const row = element("div", null, { class: "setting list-group-item d-flex align-items-center justify-content-between gap-2" });
    const label = element("div", null, { class: "d-flex align-items-center gap-2" });
    label.append(element("span", t.derive_skill), badge(enabled ? t.on : t.off, enabled ? "green" : "secondary"));
    row.append(label, busyButton(enabled ? t.disable : t.enable,
      () => save("PATCH", "/settings", { kind: "dream", key: "derive_skill", enabled: !enabled, expected: enabled }),
      enabled ? "btn btn-sm" : "btn btn-sm btn-primary"));
    panel.append(row);
  }

  async function deliveryForm(container, targetScope, version) {
    const form = element("form", null, { class: "card card-body mb-3" });
    const fields = element("div", null, { class: "row g-3" });
    const source = element("select", null, {
      id: "delivery-source", name: "source_scope_id", required: "", class: "form-select mt-1",
    });
    const target = element("select", null, {
      id: "delivery-target", name: "target_scope_id", required: "", class: "form-select mt-1",
    });
    source.append(option(t.chooseSource, ""));
    target.append(option(t.chooseTarget, ""), ...Array.from(spaces.values()).map(item => option(item.title, item.scope_id)));
    if (targetScope && spaces.has(targetScope)) target.value = targetScope;
    for (const [control, label] of [[source, t.deliverySource], [target, t.deliveryTarget]]) {
      const field = element("div", null, { class: "col-md-6" });
      field.append(element("label", label, { for: control.id, class: "form-label" }), control);
      fields.append(field);
    }
    form.append(fields, element("p", t.deliveryWindow, { class: "text-secondary" }));
    source.onchange = () => {
      for (const choice of target.options) choice.disabled = choice.value !== "" && choice.value === source.value;
      if (target.value && target.value === source.value) target.value = "";
    };
    let cursor;
    const more = busyButton(t.moreSources, load, "btn btn-link me-2");
    async function load() {
      const page = await request("GET", "/delivery-sources", { query: cursor ? { cursor } : {} });
      for (const item of page.items) source.append(option(item.title, item.scope_id));
      if (source.value === "" && context.scopeId && context.scopeId !== target.value &&
          Array.from(source.options).some(item => item.value === context.scopeId)) source.value = context.scopeId;
      source.onchange();
      cursor = page.next_cursor;
      more.hidden = !cursor;
    }
    const actions = element("div", null, { class: "d-flex flex-wrap align-items-center gap-2" });
    actions.append(more, button(t.cancel, () => form.remove()));
    form.append(actions);
    submit(form, t.startDelivery, async data => {
      await request("POST", "/deliveries", { json: data });
      if (version === renderVersion) {
        sharedView = false;
        state.scope = "";
        await render(t.saved);
      }
    }, "btn-primary", actions);
    container.prepend(form);
    try {
      await load();
      if (version === renderVersion) source.focus();
    } catch (error) {
      form.remove();
      showError(error);
    }
  }

  function deliveryButton(label, target, panel, version) {
    return busyButton(label, () => {
      if (!panel.firstElementChild) return deliveryForm(panel, target, version);
      panel.querySelector("select")?.focus();
    }, "btn btn-primary");
  }

  async function personalNavigation(container, profile, project) {
    function open(scope, label) {
      return button(label, () => bridge.openMethods(scope), "btn btn-link");
    }

    try {
      profile ??= await deliveryProfile();
      const sources = new Map(profile.items
        .filter(item => item.source_is_shared === false && (!project || item.target_scope_id === project))
        .map(item => [item.source_scope_id, item.source_title]));
      const current = profile.context_scope;
      const preferred = !project && current?.is_shared === false ? current.scope_id
        : sources.size === 1 ? sources.keys().next().value : null;
      if (preferred) {
        container.append(open(preferred, t.openPersonal));
        return;
      }

      const choices = element("details");
      const summary = element("summary", t.openPersonal, { class: "btn btn-link" });
      const options = element("div", null, { class: "d-flex flex-column align-items-start gap-1" });
      choices.append(summary, options);
      let cursor;
      const more = busyButton(t.moreSources, loadPage, "btn btn-link");
      function add(scope, title) {
        sources.set(scope, title);
        options.append(open(scope, title));
      }
      async function loadPage() {
        const page = await request("GET", "/delivery-sources", { query: cursor ? { cursor } : {} });
        if (page.items.length) {
          const { kinds } = await request("GET", "/organization", {
            query: { scope_id: page.items.map(item => item.scope_id) },
          });
          for (const { scope_id: scope, title } of page.items) {
            if (!kinds[scope] && !sources.has(scope)) add(scope, title);
          }
        }
        cursor = page.next_cursor;
        more.hidden = !cursor;
        if (!sources.size && !cursor) options.append(element("p", t.choosePersonal, { class: "text-secondary" }));
      }
      for (const [scope, title] of sources) options.append(open(scope, title));
      await loadPage();
      if (sources.size === 1 && !cursor) {
        container.append(open(sources.keys().next().value, t.openPersonal));
      } else {
        choices.append(more);
        container.append(choices);
      }
    } catch (error) {
      container.append(element("span", t.personalNavigationUnavailable, { class: "text-secondary" }));
    }
  }

  function renderDeliveries(profile, version) {
    const panel = card(t.personal);
    const tools = element("div", null, { class: "d-flex justify-content-between flex-wrap align-items-center gap-2 mb-3" });
    const forms = element("div");
    const personal = element("div");
    const configure = deliveryButton(t.startDelivery, null, forms, version);
    configure.disabled = !spaces.size;
    tools.append(personal, configure);
    personalNavigation(personal, profile, lastSharedScope);
    panel.body.append(tools, forms);
    if (!profile.items.length) {
      panel.body.append(element("p", spaces.size ? t.noDeliveries : t.noTargets, { class: "text-secondary mb-0" }));
    } else {
      const table = element("table", null, { class: "table table-vcenter" });
      const titles = element("tr");
      for (const title of [t.deliverySource, t.deliveryTarget, t.deliveryStatus, t.lastDelivery, t.actions]) {
        titles.append(element("th", title, { scope: "col" }));
      }
      const head = element("thead");
      head.append(titles);
      const rows = element("tbody");
      for (const item of profile.items) {
        const row = element("tr", null, { class: "setting" });
        row.append(element("td", item.source_title || t.unavailableSource),
          element("td", item.target_title || t.unavailableTarget));
        const status = element("td");
        status.append(badge(item.paused ? t.paused : item.enabled ? t.on : t.off,
          item.paused ? "yellow" : item.enabled ? "green" : "secondary"));
        const result = element("td");
        if (item.delivered_at) {
          result.append(element("span", t.delivered), element("time", new Date(item.delivered_at).toLocaleString(), {
            datetime: item.delivered_at, class: "d-block small text-secondary",
          }));
        } else if (item.enabled && !item.paused) {
          result.append(element("span", t.waitingFirstDelivery),
            element("span", t.waitingFirstDeliveryHelp, { class: "d-block small text-secondary" }));
        } else result.append("—");
        const actions = element("td");
        const buttons = element("div", null, { class: "btn-list flex-nowrap" });
        const save = saveSettings("/deliveries", version);
        const suffix = `/${part(item.route_id)}`;
        if (item.enabled || item.available) buttons.append(busyButton(item.enabled ? t.disable : t.enable,
          () => save("PATCH", suffix, { enabled: !item.enabled, expected: item.enabled }), "btn btn-sm"));
        buttons.append(busyButton(t.removeTarget, () => save("DELETE", suffix), "btn btn-sm"));
        actions.append(buttons);
        row.append(status, result, actions);
        rows.append(row);
      }
      table.append(head, rows);
      const region = element("div", null, { class: "table-responsive" });
      region.append(table);
      panel.body.append(region);
    }
    workspace.append(panel.section);
  }

  function spaceFields(values = {}) {
    const title = formField("spaceTitle", values.title, false);
    const summary = formField("spaceSummary", values.summary);
    for (const [field, limit] of [[title.querySelector("input"), 256], [summary.querySelector("textarea"), 2000]]) {
      field.required = true;
      field.maxLength = limit;
    }
    return [title, summary];
  }

  async function renderSettings(base, settings, version) {
    const space = await request("GET", base);
    if (version !== renderVersion) return;
    const info = card(t.spaceDetails);
    const form = element("form");
    form.append(...spaceFields(space));
    submit(form, t.saveSpace, async values => {
      const updated = await request("PUT", base, { json: {
        title: values.spaceTitle.trim(),
        summary: values.spaceSummary.trim(),
        expected_version: space.version,
      } });
      spaces.set(space.scope_id, { ...space, ...updated });
      populateScopeOptions();
      if (version === renderVersion) await render(t.saved);
    });
    info.body.append(element("p", t[space.kind], { class: "text-secondary" }), form);
    workspace.append(info.section);

    const dream = card(t.dream);
    dream.body.append(element("p", t.deriveHelp, { class: "text-secondary mb-0" }));
    const controls = element("div", null, { class: "list-group list-group-flush" });
    settingRow(controls, saveSettings(base, version), settings.dreams.derive_skill);
    dream.section.append(controls);
    workspace.append(dream.section);
  }

  function deliveryProfile() {
    return request("GET", "/deliveries", { query: context.scopeId ? { scope_id: context.scopeId } : {} });
  }

  async function renderPersonal(version) {
    const profile = await deliveryProfile();
    if (version !== renderVersion) return;
    renderDeliveries(profile, version);
    const scope = profile.context_scope;
    if (!scope?.can_manage || scope.is_shared) return;
    if (profile.can_create_personal) {
      const grants = card(t.assignPersonal);
      const grantForm = element("form");
      const picker = subjectPicker("/personal-subjects", "existing-personal");
      grants.body.append(element("p", scope.title, { class: "fw-medium" }));
      grantForm.append(picker.row);
      submit(grantForm, t.assign, async () => {
        const user = picker.selected();
        if (!user) return;
        await request("PUT", `/scopes/${part(scope.scope_id)}/scope-grants`, {
          json: { user_id: user.id },
        });
        if (version === renderVersion) await render(t.saved);
      });
      grants.body.append(grantForm);
      workspace.append(grants.section);
      picker.initialize();
    }
    const registration = card(t.registerSpace);
    const form = element("form");
    form.append(chooseField("spaceType", Array.from(sharedKinds, kind => [kind, t[kind]])));
    submit(form, t.register, async value => {
      const created = await request("PUT", `/scopes/${part(scope.scope_id)}/shared-space`, { json: { kind: value.spaceType } });
      spaces.set(created.scope_id, created);
      switchScope(created.scope_id);
    });
    registration.body.append(form);
    workspace.append(registration.section);
  }

  function chooseField(name, choices) {
    const label = element("label", t[name], { class: "form-label mb-3" });
    const select = element("select", null, { name, class: "form-select mt-1" });
    select.append(...choices.map(([value, title]) => option(title, value)));
    label.append(select);
    return label;
  }

  function memberTable(label) {
    const table = element("table", null, { class: "table table-vcenter card-table", "aria-label": label });
    const headings = element("tr");
    for (const heading of [t.identity, t.role, t.actions]) {
      headings.append(element("th", heading, { scope: "col" }));
    }
    const tableHead = element("thead");
    const rows = element("tbody");
    tableHead.append(headings);
    table.append(tableHead, rows);
    const region = element("div", null, { class: "table-responsive" });
    region.append(table);
    return { region, rows };
  }

  function memberRow(rows, subject) {
    const row = element("tr");
    const name = element("th", subject.id, { scope: "row", class: "text-break" });
    name.append(element("span", t[subject.type], { class: "d-block small text-secondary fw-normal" }));
    const roleCell = element("td");
    const badges = element("div", null, { class: "d-flex flex-wrap gap-1" });
    roleCell.append(badges);
    const actions = element("td");
    const manager = element("details");
    const roles = element("ul", null, { class: "list-unstyled d-flex flex-column align-items-start gap-1 mt-2 mb-0" });
    manager.append(element("summary", t.manageRoles, { class: "text-primary small" }), roles);
    actions.append(manager);
    row.append(name, roleCell, actions);
    rows.append(row);
    return { badges, roles };
  }

  function subjectPicker(path, id, onChange = () => {}) {
    const search = element("input", null, {
      id: `${id}-search`, type: "search", maxlength: "255", class: "form-control",
    });
    const matches = element("select", null, { id: `${id}-match`, required: "", class: "form-select" });
    const status = element("p", t.identitySearchHint, { class: "small text-secondary mt-2 mb-0", role: "status" });
    const searchLabel = element("label", t.searchUsers, { for: search.id, class: "form-label" });
    const choiceLabel = element("label", t.chooseUser, { for: matches.id, class: "form-label" });
    const candidates = new Map();
    let searchTimer;
    let searchVersion = 0;
    let initialized = false;
    const selected = () => candidates.get(matches.value);
    search.disabled = true;

    function displayMatches(items) {
      matches.replaceChildren(option(choiceLabel.textContent, ""));
      candidates.clear();
      for (const item of items) {
        const value = `${item.type}:${item.id}`;
        candidates.set(value, item);
        const name = item.description ? `${item.description} · ${item.id}` : item.id;
        matches.append(option(`${name} · ${t[item.type]}`, value));
      }
      onChange(selected());
    }

    search.oninput = () => {
      clearTimeout(searchTimer);
      const query = search.value.trim();
      const attempt = ++searchVersion;
      displayMatches([]);
      status.textContent = query ? t.loading : t.identitySearchHint;
      if (!query) return;
      searchTimer = setTimeout(async () => {
        try {
          const response = await request("GET", path, { query: { q: query } });
          if (attempt !== searchVersion || !search.isConnected) return;
          displayMatches(response.items);
          status.textContent = response.items.length ? "" : t.noIdentityMatches;
        } catch (error) {
          if (attempt !== searchVersion || !search.isConnected) return;
          status.textContent = t.identitySearchUnavailable;
        }
      }, 200);
    };
    search.onkeydown = event => {
      if (event.key === "Enter") event.preventDefault();
    };
    matches.onchange = () => onChange(selected());

    const row = element("div", null, { class: "row gx-3" });
    const lookup = element("div", null, { class: "col-12 col-md-4 mb-3" });
    lookup.append(searchLabel, search, status);
    const result = element("div", null, { class: "col-12 col-md-4 mb-3" });
    result.append(choiceLabel, matches);
    row.append(lookup, result);
    displayMatches([]);

    async function initialize() {
      if (initialized) return;
      initialized = true;
      try {
        const directory = await request("GET", path);
        if (!directory.enabled) {
          status.textContent = t.identitySearchUnavailable;
          return;
        }
        if (directory.groups) {
          searchLabel.textContent = t.searchMembers;
          choiceLabel.textContent = t.chooseMember;
          displayMatches([]);
        }
        search.disabled = false;
      } catch (error) {
        initialized = false;
        status.textContent = t.identitySearchUnavailable;
      }
    }

    function reset() {
      search.value = "";
      search.oninput();
    }

    return { row, selected, initialize, reset };
  }

  function memberGrantForm(base, choices, version, key) {
    const form = element("form");
    const role = element("select", null, { id: "member-role", name: "role", required: "", class: "form-select" });
    const picker = subjectPicker(`${base}/member-subjects`, "member", selected => {
      role.replaceChildren(option(t.chooseRole, ""));
      if (selected) {
        role.append(...choices
          .filter(item => item.assignable_subject_types.includes(selected.type))
          .map(item => option(t[item.role] || item.role, item.role)));
      }
      role.disabled = !selected;
    });
    const roles = element("div", null, { class: "col-12 col-md-4 mb-3" });
    roles.append(element("label", t.role, { for: role.id, class: "form-label" }), role);
    picker.row.append(roles);
    form.append(picker.row);
    submit(form, t.addMember, async values => {
      const member = picker.selected();
      if (!member || !values.role) return;
      const intent = { subject: { type: member.type, id: member.id }, role: values.role };
      await request("POST", `${base}/members`, { json: { ...intent, idempotency_key: key(intent) } });
      if (version === renderVersion) await render(t.saved);
    });
    picker.initialize();
    return form;
  }

  async function renderMembers(base, version) {
    const roles = await request("GET", `${base}/member-roles`);
    if (version !== renderVersion) return;
    if (!roles.enabled) {
      workspace.append(element("p", t.membersDisabled));
      return;
    }
    const key = requestKeys();
    const panel = card(t.addMember);
    const membership = card(t.members);
    const members = memberTable(t.members);
    const services = memberTable(t.serviceIdentities);
    const serviceSection = element("details", null, { class: "card mb-3", hidden: "" });
    serviceSection.append(element("summary", t.serviceIdentities, { class: "px-3 py-3 fw-medium" }), services.region);
    membership.body.classList.add("p-0");
    membership.body.append(members.region);
    const subjects = new Map();
    const roleTitle = role => t[role] || role;
    const rolesOffered = new Set(["scope.viewer", "scope.contributor", "scope.reviewer", "scope.admin"]);
    const choices = roles.items.filter(role => rolesOffered.has(role.role));
    const form = memberGrantForm(base, choices, version, key);
    if (version !== renderVersion) return;
    async function loadMembers(cursor) {
      const page = await request("GET", `${base}/members`, { query: cursor ? { cursor } : {} });
      if (version !== renderVersion) return;
      for (const grant of page.items) {
        const subject = grant.subject;
        const subjectKey = JSON.stringify([subject.type, subject.id]);
        if (!subjects.has(subjectKey)) {
          const table = subject.type === "service" ? services : members;
          subjects.set(subjectKey, memberRow(table.rows, subject));
        }
        const row = subjects.get(subjectKey);
        const role = roleTitle(grant.role);
        const expired = grant.expires_at && Date.parse(grant.expires_at) <= Date.now();
        const label = expired ? `${role} · ${t.expired}` : role;
        row.badges.append(badge(label, expired ? "yellow" : "secondary"));
        const current = { binding_id: grant.binding_id, expected_version: grant.version };
        const action = element("li");
        action.append(busyButton(t.revokeRole.replace("{role}", label), async () => {
          await request("POST", `${base}/members/revoke`, { json: { ...current, idempotency_key: key(current) } });
          if (version === renderVersion) await render(t.saved);
        }, "btn btn-sm btn-outline-danger"));
        row.roles.append(action);
      }
      serviceSection.hidden = !services.rows.children.length;
      if (page.next_cursor) {
        const next = busyButton(t.moreBindings, async () => {
          await loadMembers(page.next_cursor);
          footer.remove();
        });
        const footer = element("div", null, { class: "card-footer" });
        footer.append(next);
        membership.section.append(footer);
      } else if (!members.rows.children.length) {
        const empty = element("tr");
        empty.append(element("td", t.noMembers, { colspan: "3", class: "text-secondary" }));
        members.rows.append(empty);
      }
    }
    panel.body.append(form);
    workspace.append(panel.section, membership.section, serviceSection);
    await loadMembers();
  }

  function reviewFilters() {
    const row = element("div", null, { class: "row g-3 mb-4" });
    for (const [field, choices, name] of [
      ["reviewFamily", Object.keys(fields), t.proposal],
      ["status", ["pending", "approved", "rejected"], t.reviewStatus],
    ]) {
      const column = element("div", null, { class: "col-12 col-sm-6" });
      const label = element("label", name, { class: "form-label mb-0" });
      const input = element("select", null, { class: "form-select mt-1" });
      input.append(...choices.map(value => option(t[value], value)));
      input.value = state[field];
      input.onchange = () => { state[field] = input.value; choose("review"); };
      label.append(input);
      column.append(label);
      row.append(column);
    }
    workspace.append(row);
  }

  function searchForm() {
    const form = element("form", null, { class: "mb-4", role: "search", "aria-label": t.searchWorkspace });
    const label = element("label", t.searchWorkspace, { for: "content-query", class: "form-label" });
    const group = element("div", null, { class: "input-group" });
    const input = element("input", null, {
      type: "search", name: "q", id: "content-query", maxlength: 2000, class: "form-control",
    });
    input.value = state.q;
    group.append(input);
    form.append(label, group);
    submit(form, t.search, ({ q }) => {
      state.q = q.trim();
      choose(state.tab);
    }, "btn-primary", group);
    workspace.append(form);
  }

  function candidateTitle(item) {
    return item.catalog_title || item.proposal?.name || item.proposal?.situation || item.candidate_id;
  }

  function recordRow(tab, item) {
    const ref = { artifact_id: item.artifact_id, revision: item.revision };
    const row = button(null, () => choose(tab, ref), "record-row");
    row.append(element("span", item.summary || item.title || item.artifact_id, { class: "record-row-title d-block" }));
    if (item.summary && item.title) {
      row.append(element("span", item.title, { class: "record-row-description d-block text-break" }));
    }
    row.append(element("span", `${t[tab]} · ${t.revision} ${item.revision}`, { class: "document-meta" }));
    if (item.from_publication) row.append(element("span", t.fromPublication, { class: "document-meta d-block" }));
    return row;
  }

  function candidateRow(item) {
    const row = button(null, () => choose("review", item.candidate_id), "list-group-item list-group-item-action text-start");
    const header = element("span", null, { class: "record-row-head" });
    header.append(element("span", candidateTitle(item), { class: "fw-medium text-break" }),
      badge(t[item.status], reviewColors[item.status]));
    row.append(header, element("span", `${t[item.family]} · ${t.revision} ${item.version}`, {
      class: "small text-secondary d-block mt-2",
    }));
    return row;
  }

  async function renderDirectory(base, tab, version) {
    const { reviewFamily, status, q } = state;
    const reviewing = tab === "review";
    const list = element("div", null, { class: reviewing ? "list-group list-group-flush" : "record-list" });
    if (reviewing) {
      reviewFilters();
      const directory = card(t.proposal);
      directory.body.classList.add("p-0");
      directory.body.append(list);
      workspace.append(directory.section);
    } else {
      searchForm();
      workspace.append(list);
    }
    const path = reviewing ? `${base}/review/${reviewFamily}` : `${base}/artifacts/${tab}`;
    async function loadPage(cursor) {
      const query = reviewing ? { status } : { q, preview: true };
      if (cursor) query.cursor = cursor;
      const page = await request("GET", path, { query });
      if (version !== renderVersion) return;
      const items = reviewing ? page.candidates : page.items;
      for (const item of items) list.append(reviewing ? candidateRow(item) : recordRow(tab, item));
      if (!cursor && !items.length) list.append(element("p", t.empty, {
        class: reviewing ? "text-secondary p-3 mb-0" : "quiet-empty",
      }));
      if (page.next_cursor) {
        const footer = element("div", null, { class: reviewing ? "p-3" : "pt-3" });
        footer.append(busyButton(t.next, async () => {
          await loadPage(page.next_cursor);
          footer.remove();
        }));
        list.append(footer);
      }
    }
    await loadPage();
  }

  async function renderPrompts(base, selection, version) {
    const list = element("div", null, { class: "record-list" });
    let detail;
    for (const key of promptKeys) {
      const row = element("details", null, { class: "supporting-details" });
      const summary = element("summary");
      summary.append(element("span", t[key], { class: "record-row-title" }));
      row.append(summary);
      row.open = key === selection;
      if (row.open) detail = row;
      row.ontoggle = () => {
        if (version !== renderVersion || row.open === (key === selection)) return;
        choose("prompts", row.open ? key : null);
      };
      list.append(row);
    }
    workspace.append(list);
    if (detail) await prompt(base, selection, detail, version);
  }

  async function render(note) {
    const version = ++renderVersion;
    const { scope } = state;
    workspace.replaceChildren();
    tabs.replaceChildren();
    tabs.hidden = true;
    for (const control of [scopeSelect, document.querySelector("#space-label")]) control.hidden = !sharedView;
    moreSpaces.hidden = !sharedView || !spacesCursor;
    for (const [control, active] of [[myTab, !sharedView], [sharedTab, sharedView]]) {
      control.classList.toggle("active", active);
      if (active) control.setAttribute("aria-current", "page");
      else control.removeAttribute("aria-current");
    }
    message(t.loading);
    try {
      if (!sharedView) {
        await renderPersonal(version);
        if (version === renderVersion) message(note);
        return;
      }
      if (!scope) {
        workspace.append(element("p", t.noScopes, { class: "text-secondary" }));
        if (version === renderVersion) message(note);
        return;
      }
      const base = `/scopes/${part(scope)}`;
      const settings = await request("GET", `${base}/settings`);
      if (version !== renderVersion) return;
      const availableTabs = settings.can_manage ? [...routes, "prompts", "settings", "members"] : routes;
      if (!availableTabs.includes(state.tab)) {
        state.tab = "experience";
        state.selection = null;
      }
      const { tab, selection } = state;
      const destination = spaces.get(scope);
      if (destination) {
        const header = element("div", null, { class: "d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3" });
        const forms = element("div");
        const actions = element("div", null, { class: "d-flex flex-wrap align-items-center gap-2" });
        const personal = element("div");
        actions.append(personal, deliveryButton(t.shareToSpace, scope, forms, version));
        header.append(element("h2", destination.title, { class: "page-title mb-0" }),
          actions);
        workspace.append(header, forms);
        personalNavigation(personal, null, scope);
      }
      for (const name of availableTabs) {
        const item = button(t[name], () => choose(name), name === tab ? "nav-link active" : "nav-link");
        if (name === tab) item.setAttribute("aria-current", "page");
        tabs.append(item);
      }
      tabs.hidden = false;
      if (tab === "members") {
        await renderMembers(base, version);
      } else if (tab === "settings") {
        await renderSettings(base, settings, version);
      } else if (tab === "prompts") {
        await renderPrompts(base, selection, version);
      } else if (selection) {
        const detail = element("article", null, { class: "document-view" });
        detail.append(button(`← ${tab === "review" ? t.backReview : t.backRecords}`, () => choose(tab),
          "btn btn-link px-0 mb-3"));
        workspace.append(detail);
        if (tab === "review") await review(base, selection, detail, version);
        else await record(base, tab, selection, detail, version);
      } else {
        await renderDirectory(base, tab, version);
      }
      if (version === renderVersion) message(note);
    } catch (error) {
      if (version === renderVersion) showError(error);
    }
  }

  function creationPanel(title, submitLabel, fields, create) {
    const panel = card(title);
    const form = element("form");
    const control = button(title, () => {
      setOpen(panel.section.hidden);
      if (!panel.section.hidden) form.querySelector("input:not(:disabled), select:not(:disabled)")?.focus();
    });
    function setOpen(open) {
      panel.section.hidden = !open;
      control.setAttribute("aria-expanded", String(open));
    }
    panel.section.classList.add("workspace-create");
    control.hidden = true;
    setOpen(false);
    form.append(...fields);
    let key = requestKeys();
    submit(form, submitLabel, async value => {
      if (await create(value, key) === false) return;
      key = requestKeys();
      form.reset();
      setOpen(false);
    });
    panel.body.append(form);
    return { control, section: panel.section };
  }

  const moreSpaces = busyButton(t.moreSpaces, async () => {
    await loadSpaces();
    if (!state.scope) await render();
  });
  moreSpaces.hidden = true;

  function populateScopeOptions() {
    scopeSelect.replaceChildren();
    for (const kind of sharedKinds) {
      const items = Array.from(spaces.values()).filter(item => item.kind === kind);
      if (!items.length) continue;
      const group = element("optgroup", null, { label: t[kind] });
      group.append(...items.map(item => option(item.title, item.scope_id)));
      scopeSelect.append(group);
    }
    scopeSelect.value = state.scope;
    sharedCreation.control.hidden = !canCreate;
    personalCreation.control.hidden = !canCreatePersonal;
  }

  async function loadSpaces() {
    const page = await request("GET", "/spaces", { query: spacesCursor ? { cursor: spacesCursor } : {} });
    for (const item of page.items) spaces.set(item.scope_id, item);
    spacesCursor = page.next_cursor;
    moreSpaces.hidden = !spacesCursor;
    populateScopeOptions();
  }

  function switchScope(scope, tab = state.scope ? state.tab : "experience") {
    sharedView = true;
    state.scope = scope;
    lastSharedScope = scope;
    state.q = "";
    populateScopeOptions();
    choose(tab);
  }

  const sharedCreation = creationPanel(t.newSpace, t.createSpace, [
    chooseField("spaceType", Array.from(sharedKinds, kind => [kind, t[kind]])), ...spaceFields(),
  ], async (value, key) => {
    const intent = { kind: value.spaceType, title: value.spaceTitle.trim(), summary: value.spaceSummary.trim() };
    const created = await request("POST", "/spaces", { json: { ...intent, idempotency_key: key(intent) } });
    spaces.set(created.scope_id, created);
    switchScope(created.scope_id, "settings");
  });
  const personalPicker = subjectPicker("/personal-subjects", "new-personal");
  const personalCreation = creationPanel(t.newPersonalSpace, t.createPersonalSpace, [
    personalPicker.row, ...spaceFields(),
  ], async (value, key) => {
    const user = personalPicker.selected();
    if (!user) return false;
    const intent = { user_id: user.id, title: value.spaceTitle.trim(), summary: value.spaceSummary.trim() };
    await request("POST", "/personal-spaces", { json: { ...intent, idempotency_key: key(intent) } });
    personalPicker.reset();
    message(t.personalCreated.replace("{title}", intent.title).replace("{user}", user.description || user.id));
  });
  personalCreation.control.addEventListener("click", () => {
    if (!personalCreation.section.hidden) personalPicker.initialize();
  });
  scopeSelect.parentElement.after(sharedCreation.section, personalCreation.section);
  scopeSelect.after(moreSpaces, sharedCreation.control, personalCreation.control);

  const myTab = button(t.personal, () => {
    sharedView = false;
    state.scope = "";
    render();
  }, "nav-link");
  const sharedTab = button(t.sharedWorkspaces, () => {
    switchScope(lastSharedScope || spaces.keys().next().value || "");
  }, "nav-link");
  sections.append(myTab, sharedTab);
  scopeSelect.onchange = () => switchScope(scopeSelect.value);
  document.querySelector("#space-label").textContent = t.scope;
  try {
    const profile = await deliveryProfile();
    canCreate = profile.can_create;
    canCreatePersonal = profile.can_create_personal;
    await loadSpaces();
    if (context.scopeId && !spaces.has(context.scopeId)) {
      try {
        const item = await request("GET", `/scopes/${part(context.scopeId)}`);
        spaces.set(item.scope_id, item);
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
    }
    if (spaces.has(context.scopeId)) switchScope(context.scopeId);
    else await render();
  } catch (error) {
    showError(error);
  }
})();
