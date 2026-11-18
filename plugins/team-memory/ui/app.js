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
  document.documentElement.dataset.theme = context.theme;

  const scopeSelect = document.querySelector("#space");
  const tabs = document.querySelector("#tabs");
  const activity = document.querySelector("#activity");
  const workspace = document.querySelector("#workspace");
  const routes = ["experience", "skill", "prompts", "review", "settings"];
  const promptKeys = ["refine_experience", "derive_skill", "revise_skill"];
  const fields = {
    experience: ["situation", "action", "outcome", "lesson"],
    skill: ["name", "description", "instructions", "validation"],
  };
  const state = { scope: "", tab: "experience", reviewFamily: "experience", status: "pending", selection: null, q: "" };
  let renderVersion = 0;
  const part = encodeURIComponent;

  function element(tag, text, props = {}) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
    return node;
  }

  function button(text, onClick) {
    const node = element("button", text, { type: "button" });
    node.onclick = onClick;
    return node;
  }

  function message(text = "", failed = false) {
    activity.textContent = text;
    activity.classList.toggle("error", failed);
  }

  function showError(error) {
    const key = { 403: "denied", 404: "unavailable", 409: "conflict", 412: "conflict" }[error.status];
    message(key ? t[key] : t.error, true);
  }

  async function request(method, path, options) {
    const response = await bridge.request(method, path, options);
    if (!response.ok) throw Object.assign(new Error(t.error), { status: response.status });
    return response.json;
  }

  function choose(tab, selection = null) {
    if (state.tab !== tab) state.q = "";
    state.tab = tab;
    state.selection = selection;
    render();
  }

  function option(label, value) {
    return element("option", label, { value });
  }

  function formField(name, value, multiline = true) {
    const control = element(multiline ? "textarea" : "input", null, { name });
    if (multiline) control.rows = 4;
    control.value = value || "";
    const label = element("label", t[name] || name);
    label.append(control);
    return label;
  }

  function submit(form, label, save) {
    const submitButton = element("button", label, { type: "submit" });
    form.append(submitButton);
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

  function renderContent(panel, content, family) {
    for (const key of fields[family]) {
      const value = content[key];
      if (value === undefined || value === "" || (Array.isArray(value) && !value.length)) continue;
      panel.append(element("h3", t[key]), element("p", Array.isArray(value) ? value.join("\n") : value, { class: "text" }));
    }
  }

  function readSelection(panel, title, family, ref) {
    panel.append(element("h2", title || t[family]));
    panel.append(element("p", `${t.revision} ${ref.revision}`, { class: "quiet" }));
  }

  async function record(base, family, ref, panel, version) {
    const path = `${base}/artifacts/${family}/${part(ref.artifact_id)}`;
    const snapshot = await request("GET", `${path}/revisions/${ref.revision}`);
    const writable = await request("GET", `${path}/can-write`);
    if (version !== renderVersion) return;
    const value = snapshot.content;
    readSelection(panel, value.situation || value.name, family, ref);
    renderContent(panel, value, family);
    if (!writable || (family === "skill" && value.package?.file_count > 1)) return;
    const editor = element("details");
    editor.append(element("summary", t.edit));
    const form = element("form");
    const skill = family === "skill";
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
    const settings = await request("GET", `${base}/settings`);
    if (version !== renderVersion) return;
    panel.append(element("h2", t[key]));
    panel.append(element("p", data.effective?.instructions || "", { class: "text" }));
    if (!settings.can_manage || data.status !== "supported") return;
    const form = element("form");
    const mode = element("select", null, { name: "mode" });
    mode.append(option(t.auto, "auto"), option(t.custom, "custom"));
    mode.value = data.mode;
    const label = element("label", t.mode);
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
    panel.append(element("h2", t.proposal), element("p", t[candidate.status], { class: "quiet" }));
    if (candidate.reason) panel.append(element("p", candidate.reason));
    if (target) panel.append(element("p", `${t.target} ${target.revision}`, { class: "quiet" }));
    renderContent(panel, candidate.proposal, candidate.family);
    if (candidate.result_artifact) {
      const result = candidate.result_artifact;
      panel.append(button(t.result, () => choose(result.family, result)));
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
      const form = element("form");
      const reason = formField("reason", "");
      reason.querySelector("textarea").required = true;
      form.append(reason);
      submit(form, t.reject, value => decide("reject", value.reason));
      panel.append(form);
    }
  }

  function renderSettings(base, settings, version) {
    if (!settings.can_manage) return workspace.append(element("p", t.noManage));
    function section(title, kind, rows) {
      if (!rows.length) return;
      const panel = element("section", null, { class: "panel" });
      panel.append(element("h2", title));
      for (const { key, title: name, enabled } of rows) {
        const row = element("div", null, { class: "setting" });
        const toggle = button(enabled ? t.disable : t.enable, async () => {
          toggle.disabled = true;
          try {
            await request("PATCH", `${base}/settings`, { json: { kind, key, enabled: !enabled, expected: enabled } });
            if (version === renderVersion) await render(t.saved);
          } catch (error) {
            showError(error);
          } finally {
            toggle.disabled = false;
          }
        });
        row.append(element("span", `${name} · ${enabled ? t.on : t.off}`), toggle);
        panel.append(row);
      }
      workspace.append(panel);
    }
    section(t.publication, "publication", settings.publications);
    section(t.dream, "dream", Object.entries(settings.dreams).map(([key, enabled]) => ({ key, title: t[key], enabled })));
    if (!workspace.children.length) workspace.append(element("p", t.noSettings));
  }

  function reviewFilters() {
    const row = element("div", null, { class: "toolbar" });
    for (const [field, choices, name] of [
      ["reviewFamily", Object.keys(fields), t.proposal],
      ["status", ["pending", "approved", "rejected"], t.review],
    ]) {
      const input = element("select", null, { "aria-label": name });
      input.append(...choices.map(value => option(t[value], value)));
      input.value = state[field];
      input.onchange = () => { state[field] = input.value; choose("review"); };
      row.append(input);
    }
    workspace.append(row);
  }

  function searchForm() {
    const form = element("form", null, { class: "toolbar search" });
    const input = element("input", null, { type: "search", name: "q", "aria-label": t.search, maxlength: 2000 });
    input.value = state.q;
    form.append(input);
    submit(form, t.search, ({ q }) => {
      state.q = q.trim();
      choose(state.tab);
    });
    workspace.append(form);
  }

  async function render(note) {
    const version = ++renderVersion;
    const { scope, tab, selection, reviewFamily, status, q } = state;
    const base = `/scopes/${part(scope)}`;
    workspace.replaceChildren();
    tabs.replaceChildren();
    for (const name of routes) {
      const item = button(t[name], () => choose(name));
      item.setAttribute("aria-current", name === tab);
      tabs.append(item);
    }
    message(t.loading);
    try {
      if (tab === "settings") {
        const settings = await request("GET", `${base}/settings`);
        if (version === renderVersion) renderSettings(base, settings, version);
      } else {
        const list = element("div", null, { class: "list" });
        const detail = element("section", null, { class: "panel" });
        const directory = element("div", null, { class: "directory" });
        directory.append(list, detail);
        if (tab === "review") reviewFilters();
        else if (tab !== "prompts") searchForm();
        workspace.append(directory);
        const path = tab === "review" ? `${base}/review/${reviewFamily}` : `${base}/artifacts/${tab}`;
        function select(label, value, selected) {
          const item = button(label, () => choose(tab, value));
          item.setAttribute("aria-pressed", selected);
          list.append(item);
        }
        if (tab === "prompts") {
          for (const key of promptKeys) select(t[key], key, key === selection);
        } else {
          async function loadPage(cursor) {
            const page = await request("GET", path, { query: { ...(tab === "review" ? { status } : { q }), ...(cursor ? { cursor } : {}) } });
            if (version !== renderVersion) return;
            const items = tab === "review" ? page.candidates : page.items;
            for (const item of items) {
              if (tab === "review") {
                select(item.catalog_title || item.proposal?.name || item.proposal?.situation || item.candidate_id,
                       item.candidate_id, item.candidate_id === selection);
              } else {
                const ref = { artifact_id: item.artifact_id, revision: item.revision };
                select(item.title || item.summary || item.artifact_id, ref, item.artifact_id === selection?.artifact_id);
              }
            }
            if (!items.length) list.append(element("p", t.empty, { class: "quiet" }));
            if (page.next_cursor) {
              const next = button(t.next, async () => {
                next.disabled = true;
                try { await loadPage(page.next_cursor); next.remove(); } catch (error) { showError(error); next.disabled = false; }
              });
              list.append(next);
            }
          }
          await loadPage();
        }
        if (version !== renderVersion) return;
        if (!selection) detail.append(element("p", t.select, { class: "quiet" }));
        else if (tab === "prompts") await prompt(base, selection, detail, version);
        else if (tab === "review") await review(base, selection, detail, version);
        else await record(base, tab, selection, detail, version);
      }
      if (version === renderVersion) message(note);
    } catch (error) {
      if (version === renderVersion) showError(error);
    }
  }

  document.querySelector("#space-label").textContent = t.scope;
  try {
    const { items } = await request("GET", "/spaces");
    scopeSelect.append(...items.map(item => option(item.title, item.scope_id)));
    state.scope = items.find(item => item.scope_id === context.scopeId)?.scope_id || items[0]?.scope_id;
    if (!state.scope) {
      scopeSelect.disabled = true;
      message(t.noScopes);
      return;
    }
    scopeSelect.value = state.scope;
    scopeSelect.onchange = () => { state.scope = scopeSelect.value; state.q = ""; choose(state.tab); };
    await render();
  } catch (error) {
    showError(error);
  }
})();
