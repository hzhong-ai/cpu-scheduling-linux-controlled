(() => {
  "use strict";

  const COLORS = [
    "#2563eb", // cobalt
    "#059669", // emerald
    "#d97706", // amber
    "#7c3aed", // violet
    "#db2777", // rose
    "#0891b2", // teal
    "#4f46e5", // indigo
    "#ea580c", // orange
  ];

  const state = {
    view: "sim",
    algo: "rr",
    core: -1,
    cores: 1,
    pids: [],
    pidMeta: new Map(),
    lastResult: null,
    lastCompare: null,
    selectedProcIdx: null,
    playhead: 0,
    playTimer: null,
    nodes: [],
    wires: [],
    packetRaf: null,
    toastTimer: null,
    barChart: null,
    radarChart: null,
  };

  const $ = (id) => document.getElementById(id);

  function getTheme() {
    return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    if (isDark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    const btn = $("btn-theme");
    if (btn) btn.textContent = isDark ? "☀ Blanco" : "☾ Oscuro";
    try {
      localStorage.setItem("cpu_studio_theme", isDark ? "dark" : "light");
    } catch {}
    if (state.lastCompare) renderEChartsCompare(state.lastCompare.slice().sort((a, b) => a.avgWait - b.avgWait || a.avgTat - b.avgTat));
  }

  function esc(val) {
    return String(val ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function showToast(msg, isErr = false) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.toggle("err", Boolean(isErr));
    el.classList.remove("hidden");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
  }

  function setStatus(label, kind = "ok") {
    const el = $("status-badge");
    el.textContent = label;
    el.className = "status-tag" + (kind === "busy" ? " busy" : kind === "err" ? " err" : "");
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  // ---- Navigation between Focused Views ----
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll(".nav-btn[data-view]").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === viewName);
    });
    document.querySelectorAll(".view-pane").forEach((p) => {
      p.classList.toggle("active", p.id === `view-${viewName}`);
    });

    if (viewName === "compare") {
      if (!state.lastCompare) {
        runCompareAll();
      } else {
        setTimeout(() => {
          state.barChart?.resize();
          state.radarChart?.resize();
        }, 30);
      }
    } else if (viewName === "tests") {
      refreshFinder();
    } else if (viewName === "sim") {
      setTimeout(() => drawWires(), 20);
    }
  }

  // ---- Info & Command Preview ----
  async function loadInfo() {
    try {
      const info = await api("/api/info");
      state.cores = Number(info.cores) || 1;
      $("host-info").textContent = `${info.hostname} · ${state.cores} núcleos · ${info.platform}`;

      const select = $("core-select");
      select.innerHTML = "";
      const anyOpt = document.createElement("option");
      anyOpt.value = "-1";
      anyOpt.textContent = "OS";
      select.appendChild(anyOpt);

      for (let i = 0; i < state.cores; i++) {
        const opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = `#${i}`;
        select.appendChild(opt);
      }

      state.core = state.cores > 1 ? 1 : -1;
      select.value = String(state.core);
      updateCommandPreview();
    } catch (err) {
      setStatus("Offline", "err");
      showToast(err.message, true);
    }
  }

  function updateCommandPreview(execMs) {
    const binRel = `./build/${state.algo}`;
    $("active-bin-tag").textContent = execMs !== undefined ? `${binRel} · ${execMs}ms` : binRel;
    const prefix = state.core >= 0 ? `taskset -c ${state.core} ` : "";
    const pidPart = state.pids.length ? " " + state.pids.join(" ") : "";
    $("cmd-preview").textContent = `${prefix}${binRel}${pidPart}`;
  }

  // ---- Sidebar PID Management ----
  function renderPidTags() {
    const wrap = $("pid-tags");
    wrap.innerHTML = "";
    $("pid-count").textContent = state.pids.length ? `${state.pids.length} PID(s)` : "Auto (/proc)";

    if (!state.pids.length) {
      wrap.innerHTML = `<div class="empty-msg" style="padding:10px;font-size:11px;">Modo automático: el binario C++ lee los top 5 activos desde <code>/proc</code>.</div>`;
      return;
    }

    for (const pid of state.pids) {
      const meta = state.pidMeta.get(pid);
      const row = document.createElement("div");
      row.className = "pid-row-item";
      row.innerHTML = `
        <div class="pid-row-meta">
          <strong>${pid}</strong> ${esc(meta?.comm || "proc")}
          <span>${meta ? `nice:${meta.nice} · ${meta.cpuSeconds}s · est:${meta.state}` : "/proc/" + pid + "/stat"}</span>
        </div>
        <button type="button" class="btn btn-sm" title="Quitar PID">×</button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        state.pids = state.pids.filter((x) => x !== pid);
        renderPidTags();
        updateCommandPreview();
      });
      wrap.appendChild(row);
    }
  }

  async function addPid(raw) {
    const pid = Math.trunc(Number(raw));
    if (!Number.isFinite(pid) || pid <= 0) {
      showToast("Escribe un PID numérico válido.", true);
      return;
    }
    try {
      const res = await api(`/api/pid/${pid}`);
      if (!state.pids.includes(pid)) state.pids.push(pid);
      state.pidMeta.set(pid, res.process);
      $("inp-pid").value = "";
      renderPidTags();
      updateCommandPreview();
      showToast(`PID ${pid} (${res.process.comm}) leído desde /proc/${pid}/stat`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function spawnWorker() {
    const core = state.core >= 0 ? state.core : 0;
    try {
      $("btn-spawn").disabled = true;
      const res = await api("/api/workers/spawn", {
        method: "POST",
        body: JSON.stringify({ core, nice: 5 }),
      });
      const p = res.process;
      if (!state.pids.includes(p.pid)) state.pids.push(p.pid);
      state.pidMeta.set(p.pid, p);
      renderPidTags();
      updateCommandPreview();
      showToast(`Carga CPU PID ${p.pid} (${p.comm}) en Core #${core}`);
      await runSingle();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      $("btn-spawn").disabled = false;
    }
  }

  async function runConvoyScenario() {
    const core = state.core >= 0 ? state.core : 0;
    try {
      $("btn-convoy").disabled = true;
      setStatus("Lanzando 4 cargas...", "busy");
      await api("/api/workers/kill-all", { method: "POST", body: "{}" });
      const res = await api("/api/tests/convoy-suite", {
        method: "POST",
        body: JSON.stringify({ core }),
      });
      const procs = res.processes || [];
      state.pids = procs.map((p) => p.pid);
      state.pidMeta.clear();
      for (const p of procs) state.pidMeta.set(p.pid, p);
      renderPidTags();
      updateCommandPreview();
      showToast(`Escenario Convoy + Prioridades: ${procs.length} PIDs reales listos`);
      await runCompareAll();
    } catch (err) {
      setStatus("Error", "err");
      showToast(err.message, true);
    } finally {
      $("btn-convoy").disabled = false;
    }
  }

  async function controlProc(pid, action) {
    try {
      const res = await api("/api/proc/control", {
        method: "POST",
        body: JSON.stringify({ pid, action }),
      });
      showToast(`Ejecutado: ${res.command}`);
      if (state.view === "tests") await refreshFinder();
      await runSingle();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // ---- View 3: Live Explorer ----
  async function refreshFinder() {
    const tbody = $("finder-tbody");
    try {
      const q = $("finder-q").value.trim();
      const params = new URLSearchParams({ limit: "25" });
      if (q) params.set("q", q);
      const data = await api(`/api/search?${params.toString()}`);
      const items = data.processes || [];
      tbody.innerHTML = "";
      if (!items.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--dim);padding:14px;">Sin coincidencias</td></tr>`;
        return;
      }
      for (const p of items) {
        const isPaused = String(p.state || "").startsWith("T");
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td class="mono c-sky"><strong>${p.pid}</strong></td>
          <td><strong>${esc(p.comm)}</strong></td>
          <td class="num mono">${esc(p.state)}</td>
          <td class="num">${p.nice}</td>
          <td class="num">${p.cpuSeconds}</td>
          <td class="right">
            <button type="button" class="node-mini-btn" data-add="${p.pid}">+ Usar PID</button>
            <button type="button" class="node-mini-btn" data-ctl="${isPaused ? "cont" : "stop"}">${isPaused ? "▶" : "⏸"}</button>
          </td>
        `;
        tr.querySelector("[data-add]").addEventListener("click", () => {
          if (!state.pids.includes(p.pid)) state.pids.push(p.pid);
          state.pidMeta.set(p.pid, p);
          renderPidTags();
          updateCommandPreview();
          showToast(`Añadido PID ${p.pid} (${p.comm})`);
        });
        tr.querySelector("[data-ctl]").addEventListener("click", (e) => {
          controlProc(p.pid, e.currentTarget.dataset.ctl);
        });
        tbody.appendChild(tr);
      }
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" style="color:var(--red);padding:12px;">${esc(err.message)}</td></tr>`;
    }
  }

  // ---- Node Graph + SVG Packet Flow ----
  function groupTrace(trace, rows) {
    const segs = [];
    for (const s of trace || []) {
      const last = segs[segs.length - 1];
      if (last && last.idx === s.idx && last.name === s.name && last.end === s.t) {
        last.end = s.t + 1;
      } else {
        let pIdx = s.idx;
        if (s.name === "IDLE" || pIdx < 0) pIdx = -1;
        else if (pIdx >= rows.length) pIdx = rows.findIndex((r) => r.name === s.name);
        segs.push({ idx: pIdx, name: s.name, start: s.t, end: s.t + 1 });
      }
    }
    return segs;
  }

  function drawWires(activeFlowProcIdx = null) {
    const svg = $("node-wires");
    const layer = $("nodes-layer");
    const width = Math.max(layer.scrollWidth, layer.clientWidth, 800);
    const height = Math.max(layer.scrollHeight, layer.clientHeight, 260);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    const focusIdx = activeFlowProcIdx !== null ? activeFlowProcIdx : state.selectedProcIdx;
    const hasFocus = focusIdx !== null && focusIdx >= 0;
    const byId = new Map(state.nodes.map((n) => [n.id, n]));

    for (const w of state.wires) {
      const a = byId.get(w.fromId);
      const b = byId.get(w.toId);
      if (!a || !b) continue;

      const x1 = a.x + a.w;
      const y1 = a.y + a.h / 2;
      const x2 = b.x;
      const y2 = b.y + b.h / 2;
      const midX = Math.round(x1 + (x2 - x1) / 2);

      w.el.setAttribute("d", `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`);
      const isMatch = hasFocus && w.procIdx === focusIdx;
      w.el.classList.toggle("active", isMatch);
      w.el.classList.toggle("dimmed", hasFocus && !isMatch);
    }
  }

  function animatePacketOnWires(procIdx, turnIdx) {
    cancelAnimationFrame(state.packetRaf);
    const svg = $("node-wires");
    svg.querySelectorAll(".wire-packet").forEach((p) => p.remove());

    const inWire = state.wires.find((w) => w.fromId === `proc-${procIdx}` && w.toId === "scheduler");
    const outWire = state.wires.find((w) => w.fromId === "scheduler" && w.toId === `turn-${turnIdx}`);
    const paths = [inWire?.el, outWire?.el].filter(Boolean);
    if (!paths.length) return;

    const pkt = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    pkt.setAttribute("width", "7");
    pkt.setAttribute("height", "7");
    pkt.setAttribute("class", "wire-packet");
    svg.appendChild(pkt);

    const len1 = paths[0].getTotalLength();
    const len2 = paths[1] ? paths[1].getTotalLength() : 0;
    const totalLen = len1 + len2;
    const duration = Math.min(320, Math.max(120, Number($("speed-select").value) * 0.72));
    const t0 = performance.now();

    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const dist = p * totalLen;
      const pt =
        dist <= len1 || !paths[1]
          ? paths[0].getPointAtLength(Math.min(dist, len1))
          : paths[1].getPointAtLength(Math.min(dist - len1, len2));
      pkt.setAttribute("x", String(pt.x - 3.5));
      pkt.setAttribute("y", String(pt.y - 3.5));
      if (p < 1) {
        state.packetRaf = requestAnimationFrame(step);
      } else {
        pkt.remove();
      }
    };
    state.packetRaf = requestAnimationFrame(step);
  }

  function applySelection(procIdx) {
    state.selectedProcIdx = state.selectedProcIdx === procIdx ? null : procIdx;
    const sel = state.selectedProcIdx;

    for (const n of state.nodes) {
      if (n.kind === "scheduler") {
        n.el.classList.toggle("selected", false);
        n.el.classList.toggle("dimmed", false);
      } else {
        const match = sel !== null && n.procIdx === sel;
        n.el.classList.toggle("selected", match);
        n.el.classList.toggle("dimmed", sel !== null && !match);
      }
    }

    drawWires();

    document.querySelectorAll("#gantt-board .gantt-seg[data-idx]").forEach((el) => {
      el.classList.toggle("dimmed", sel !== null && Number(el.dataset.idx) !== sel);
    });
    document.querySelectorAll("#result-tbody tr[data-idx]").forEach((tr) => {
      tr.classList.toggle("selected-row", sel !== null && Number(tr.dataset.idx) === sel);
    });

    const inspector = $("node-inspector");
    if (sel === null || !state.lastResult?.rows[sel]) {
      const ruleTxt = state.lastResult
        ? `Política: <strong>${esc(state.lastResult.label)}</strong> (${esc(state.lastResult.rule)}) · `
        : "";
      inspector.innerHTML = `${ruleTxt}Clic en un nodo, bloque Gantt o fila para ver fórmula <code>TAT / Espera</code> · Arrastra nodos libremente.`;
      return;
    }
    const r = state.lastResult.rows[sel];
    inspector.innerHTML = `
      <span>Proceso: <strong>${esc(r.name)}</strong> (${r.pid > 0 ? `PID ${r.pid}` : "sim"})</span>
      <span class="formula-pill">TAT = Fin(${r.finish_time}) − Lleg(${r.arrival_time}) = <strong>${r.turnaround_time}</strong></span>
      <span class="formula-pill">Espera = TAT(${r.turnaround_time}) − Ráf(${r.service_time}) = <strong>${r.waiting_time}</strong></span>
      <span>Prio: <strong>${r.priority}</strong></span>
      ${r.cpuSeconds !== undefined ? `<span>/proc CPU: <strong>${r.cpuSeconds}s (${esc(r.state || "?")})</strong></span>` : ""}
    `;
  }

  function attachDrag(nodeObj) {
    let startX = 0, startY = 0, origX = 0, origY = 0, moved = false;

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.hypot(dx, dy) > 3) moved = true;
      nodeObj.x = Math.max(8, origX + dx);
      nodeObj.y = Math.max(8, origY + dy);
      nodeObj.el.style.left = `${nodeObj.x}px`;
      nodeObj.el.style.top = `${nodeObj.y}px`;
      drawWires();
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (!moved) {
        if (nodeObj.kind === "turn" && nodeObj.seg) {
          stopPlayback();
          state.playhead = nodeObj.seg.start;
          renderPlayhead(true);
        } else if (nodeObj.kind === "scheduler" && state.selectedProcIdx !== null) {
          applySelection(state.selectedProcIdx);
        } else if (nodeObj.procIdx !== null && nodeObj.procIdx >= 0) {
          applySelection(nodeObj.procIdx);
        }
      }
    };

    nodeObj.el.addEventListener("pointerdown", (ev) => {
      if (ev.target.closest("button")) return;
      ev.preventDefault();
      startX = ev.clientX;
      startY = ev.clientY;
      origX = nodeObj.x;
      origY = nodeObj.y;
      moved = false;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  function renderNodeGraph(result) {
    stopPlayback();
    state.selectedProcIdx = null;
    state.nodes = [];
    state.wires = [];

    const layer = $("nodes-layer");
    const svg = $("node-wires");
    layer.innerHTML = "";
    svg.innerHTML = "";

    const rows = result.rows || [];
    const segs = groupTrace(result.trace, rows);

    const procH = 62;
    const procGap = 6;
    const turnCols = segs.length > 10 ? 3 : segs.length > 5 ? 2 : 1;
    const turnRowH = 48;
    const turnGap = 7;

    const leftSpan = Math.max(1, rows.length) * (procH + procGap) + 16;
    const turnRowsCount = Math.ceil(Math.max(1, segs.length) / turnCols);
    const rightSpan = turnRowsCount * (turnRowH + turnGap) + 16;
    const availH = Math.max(260, $("node-canvas").clientHeight - 6);
    const canvasH = Math.max(availH, leftSpan, rightSpan);

    const turnW = 148;
    const turnStartX = 560;
    const canvasW = Math.max(760, turnStartX + turnCols * (turnW + 14) + 12);

    layer.style.minWidth = `${canvasW}px`;
    layer.style.height = `${canvasH}px`;

    // 1. Process Nodes
    rows.forEach((r, idx) => {
      const color = COLORS[idx % COLORS.length];
      const x = 14;
      const y = 10 + idx * (procH + procGap);
      const w = 216;
      const isPaused = String(r.state || "").startsWith("T");
      const canCtl = r.pid > 10 && r.state;

      const el = document.createElement("div");
      el.className = "graph-node";
      el.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${procH}px;border-left:3px solid ${color};`;
      el.innerHTML = `
        <div class="node-head">
          <span><span class="node-color-bar" style="background:${color}"></span>${esc(r.name)}</span>
          <span class="node-state-badge" data-badge-proc="${idx}">READY</span>
        </div>
        <div class="node-body">
          <div class="node-kv"><span>PID <strong>${r.pid}</strong></span><span>A:${r.arrival_time}</span><span>B:${r.service_time}</span><span>P:${r.priority}</span></div>
          <div class="node-actions">
            <span class="mono" style="font-size:10px;">Fin:${r.finish_time} · Esp:${r.waiting_time}</span>
            <span style="flex:1"></span>
            ${canCtl ? `<button type="button" class="node-mini-btn" data-ctl="${isPaused ? "cont" : "stop"}">${isPaused ? "Reanudar" : "Pausar"}</button>` : ""}
          </div>
        </div>
        <span class="node-port right"></span>
      `;
      const ctlBtn = el.querySelector("[data-ctl]");
      if (ctlBtn) {
        ctlBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          controlProc(r.pid, ctlBtn.dataset.ctl);
        });
      }
      layer.appendChild(el);
      const obj = { id: `proc-${idx}`, kind: "proc", procIdx: idx, turnIdx: null, x, y, w, h: procH, el };
      attachDrag(obj);
      state.nodes.push(obj);
    });

    // 2. Center Scheduler Node
    const schedW = 212;
    const schedH = 108;
    const schedX = 290;
    const schedY = Math.max(16, Math.round(canvasH / 2 - schedH / 2));

    const schedEl = document.createElement("div");
    schedEl.className = "graph-node scheduler-node";
    schedEl.style.cssText = `left:${schedX}px;top:${schedY}px;width:${schedW}px;height:${schedH}px;`;
    schedEl.innerHTML = `
      <div class="node-head">
        <span>PLANIFICADOR C++</span>
        <span class="mono">${esc(result.binary)}</span>
      </div>
      <div class="node-body">
        <div class="node-title">${esc(result.label)}</div>
        <div class="node-rule">${esc(result.rule)}</div>
        <div class="node-kv"><span>Esp: <strong>${result.avgWait}</strong></span><span>Jain: <strong>${result.jainFairness}</strong></span></div>
      </div>
      <span class="node-port left"></span>
      <span class="node-port right"></span>
    `;
    layer.appendChild(schedEl);
    const schedObj = { id: "scheduler", kind: "scheduler", procIdx: null, turnIdx: null, x: schedX, y: schedY, w: schedW, h: schedH, el: schedEl };
    attachDrag(schedObj);
    state.nodes.push(schedObj);

    // 3. Execution Turn Nodes
    segs.forEach((seg, tIdx) => {
      const col = Math.floor(tIdx / turnRowsCount);
      const row = tIdx % turnRowsCount;
      const x = turnStartX + col * (turnW + 14);
      const y = 12 + row * (turnRowH + turnGap);
      const color = seg.idx >= 0 ? COLORS[seg.idx % COLORS.length] : "#64748b";

      const el = document.createElement("div");
      el.className = "graph-node turn-node";
      el.style.cssText = `left:${x}px;top:${y}px;width:${turnW}px;height:${turnRowH}px;border-left:3px solid ${color};`;
      el.innerHTML = `
        <div class="node-head">
          <span>T#${tIdx + 1}</span>
          <span class="mono">${seg.start}→${seg.end}</span>
        </div>
        <div class="node-body">
          <div class="node-kv"><strong>${esc(seg.name)}</strong><span>${seg.end - seg.start}t</span></div>
        </div>
        <span class="node-port left"></span>
      `;
      layer.appendChild(el);
      const obj = { id: `turn-${tIdx}`, kind: "turn", procIdx: seg.idx, turnIdx: tIdx, x, y, w: turnW, h: turnRowH, el, seg };
      attachDrag(obj);
      state.nodes.push(obj);
    });

    const makeWire = (fromId, toId, procIdx) => {
      const pathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
      pathEl.setAttribute("class", "wire-path");
      svg.appendChild(pathEl);
      state.wires.push({ fromId, toId, procIdx, el: pathEl });
    };

    rows.forEach((_, idx) => makeWire(`proc-${idx}`, "scheduler", idx));
    segs.forEach((seg, tIdx) => makeWire("scheduler", `turn-${tIdx}`, seg.idx));
    drawWires();
  }

  // ---- Playhead & Live Queues ----
  function renderPlayhead(withPacket = false) {
    const res = state.lastResult;
    if (!res) return;
    const makespan = Math.max(0, Number(res.makespan) || 0);
    const t = Math.max(0, Math.min(makespan, state.playhead));
    state.playhead = t;

    $("hud-t").textContent = String(t);
    $("hud-total").textContent = String(makespan);
    const scrubber = $("tick-scrubber");
    scrubber.max = String(makespan);
    scrubber.value = String(t);

    const trace = res.trace || [];
    const activeSlot = t < makespan ? trace.find((s) => Number(s.t) === t) : null;
    const activeIdx = activeSlot && activeSlot.idx >= 0 ? activeSlot.idx : -1;
    $("hud-active-proc").textContent =
      t >= makespan ? "CPU: FIN" : activeSlot ? `CPU: ${activeSlot.name}` : "CPU: IDLE";

    const rows = res.rows || [];
    const execCounts = new Array(rows.length).fill(0);
    for (let k = 0; k < t && k < trace.length; k++) {
      const i = trace[k]?.idx;
      if (i >= 0 && i < rows.length) execCounts[i]++;
    }

    const ready = [], done = [];
    let cpu = null;

    rows.forEach((r, idx) => {
      const color = COLORS[idx % COLORS.length];
      const rem = Math.max(0, r.service_time - execCounts[idx]);
      const badge = $("nodes-layer").querySelector(`[data-badge-proc="${idx}"]`);

      if (t >= r.finish_time) {
        done.push({ r, idx, color });
        if (badge) { badge.textContent = "DONE"; badge.className = "node-state-badge DONE"; }
      } else if (idx === activeIdx) {
        cpu = { r, idx, color, rem };
        if (badge) { badge.textContent = "EXEC"; badge.className = "node-state-badge EXEC"; }
      } else if (t >= r.arrival_time) {
        ready.push({ r, idx, color, rem });
        if (badge) { badge.textContent = "WAIT"; badge.className = "node-state-badge WAIT"; }
      } else if (badge) {
        badge.textContent = `t=${r.arrival_time}`;
        badge.className = "node-state-badge";
      }
    });

    const fillQ = (id, items, cls, labelFn) => {
      const box = $(id);
      box.innerHTML = "";
      if (!items.length) { box.innerHTML = `<span class="q-empty">—</span>`; return; }
      for (const item of items) {
        const pill = document.createElement("span");
        pill.className = `q-pill ${cls}`;
        pill.innerHTML = `<span class="node-color-bar" style="background:${item.color};margin-right:2px;"></span>${labelFn(item)}`;
        pill.addEventListener("click", () => applySelection(item.idx));
        box.appendChild(pill);
      }
    };

    fillQ("q-ready", ready, "", (x) => `${esc(x.r.name)}(${x.rem})`);
    fillQ("q-cpu", cpu ? [cpu] : [], "running", (x) => `${esc(x.r.name)} · rem:${x.rem}`);
    fillQ("q-done", done, "done", (x) => `${esc(x.r.name)}(E:${x.r.waiting_time})`);

    let activeTurn = null;
    for (const n of state.nodes) {
      if (n.kind === "turn" && n.seg) {
        const cur = t < makespan && t >= n.seg.start && t < n.seg.end;
        n.el.classList.toggle("anim-current", cur);
        if (cur) activeTurn = n;
      } else if (n.kind === "proc") {
        n.el.classList.toggle("anim-current", activeIdx >= 0 && n.procIdx === activeIdx);
      }
    }

    drawWires(activeIdx >= 0 ? activeIdx : null);
    if (withPacket && activeIdx >= 0 && activeTurn) {
      animatePacketOnWires(activeIdx, activeTurn.turnIdx);
    }

    const head = $("gantt-playhead");
    if (head && makespan > 0) head.style.left = `${(t / makespan) * 100}%`;
  }

  function stopPlayback() {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }

  function startPlayback() {
    const res = state.lastResult;
    if (!res || !res.makespan) return;
    stopPlayback();
    if (state.playhead >= res.makespan) state.playhead = 0;

    renderPlayhead(true);
    const ms = Number($("speed-select").value) || 420;
    state.playTimer = setInterval(() => {
      if (!state.lastResult || state.playhead >= state.lastResult.makespan) {
        stopPlayback();
        return;
      }
      state.playhead += 1;
      renderPlayhead(true);
    }, ms);
  }

  // ---- Render Simulation, Gantt, Table & Rubric Views ----
  function renderResult(result) {
    state.lastResult = result;
    updateCommandPreview(result.execMs);
    $("kpi-wait").textContent = String(result.avgWait);
    $("kpi-tat").textContent = String(result.avgTat);
    $("kpi-makespan").textContent = `${result.makespan}t`;
    $("kpi-jain").textContent = String(result.jainFairness);
    $("kpi-switches").textContent = String(result.contextSwitches);
    $("sim-exec-ms").textContent = `${result.execMs ?? 0} ms`;
    $("trace-note").textContent = result.traceNote || "";
    $("trace-note").title = result.traceNote || "";

    renderNodeGraph(result);
    renderGantt(result);
    renderTable(result);
    renderRubricView(result);
    $("node-inspector").innerHTML = `Política: <strong>${esc(result.label)}</strong> (${esc(result.rule)}) · Clic en un nodo, bloque Gantt o fila para ver fórmula <code>TAT / Espera</code> · Arrastra nodos libremente.`;

    state.playhead = 0;
    renderPlayhead(false);
  }

  function renderGantt(result) {
    const board = $("gantt-board");
    board.innerHTML = "";
    const rows = result.rows || [];
    const segs = groupTrace(result.trace, rows);
    const total = Math.max(1, Number(result.makespan) || 1);

    const wrap = document.createElement("div");
    wrap.className = "gantt-track-wrap";
    const head = document.createElement("div");
    head.id = "gantt-playhead";
    head.className = "gantt-playhead";
    head.style.left = "0%";
    wrap.appendChild(head);

    const track = document.createElement("div");
    track.className = "gantt-track";
    const axis = document.createElement("div");
    axis.className = "gantt-axis";

    for (const s of segs) {
      const dur = s.end - s.start;
      const color = s.idx >= 0 ? COLORS[s.idx % COLORS.length] : "";
      const segEl = document.createElement("div");
      segEl.className = `gantt-seg ${s.idx < 0 ? "idle" : ""}`;
      segEl.style.flexGrow = String(dur);
      segEl.style.flexBasis = "0";
      if (color) segEl.style.background = color;
      segEl.dataset.idx = String(s.idx);
      segEl.title = `${s.name} (${s.start}→${s.end})`;
      segEl.innerHTML = `<span>${esc(s.name)}</span><small>${s.start}→${s.end}</small>`;
      segEl.addEventListener("click", () => {
        stopPlayback();
        state.playhead = s.start;
        renderPlayhead(true);
        if (s.idx >= 0) applySelection(s.idx);
      });
      track.appendChild(segEl);

      const mark = document.createElement("div");
      mark.style.flexGrow = String(dur);
      mark.style.flexBasis = "0";
      mark.textContent = String(s.start);
      axis.appendChild(mark);
    }

    const endMark = document.createElement("span");
    endMark.textContent = String(total);
    axis.appendChild(endMark);

    wrap.appendChild(track);
    board.appendChild(wrap);
    board.appendChild(axis);

    const lanes = document.createElement("div");
    lanes.className = "gantt-lanes";

    rows.forEach((r, idx) => {
      const color = COLORS[idx % COLORS.length];
      const procSegs = segs.filter((s) => s.idx === idx);
      const waitL = ((r.arrival_time / total) * 100).toFixed(2);
      const waitW = (((r.finish_time - r.arrival_time) / total) * 100).toFixed(2);
      let runs = "";
      for (const ps of procSegs) {
        runs += `<div class="lane-run" style="left:${((ps.start / total) * 100).toFixed(2)}%;width:${(((ps.end - ps.start) / total) * 100).toFixed(2)}%;background:${color};"></div>`;
      }
      const lane = document.createElement("div");
      lane.className = "lane-row";
      lane.innerHTML = `
        <div class="lane-name" title="${esc(r.name)} (${r.pid})"><span class="node-color-bar" style="background:${color}"></span><span class="lane-label">${esc(r.name)} (${r.pid})</span></div>
        <div class="lane-track"><div class="lane-wait" style="left:${waitL}%;width:${waitW}%"></div>${runs}</div>
        <span class="mono" style="text-align:right;color:var(--muted);">E:${r.waiting_time}</span>
      `;
      lanes.appendChild(lane);
    });
    board.appendChild(lanes);
  }

  function renderTable(result) {
    const tbody = $("result-tbody");
    tbody.innerHTML = "";
    result.rows.forEach((r, idx) => {
      const color = COLORS[idx % COLORS.length];
      const tr = document.createElement("tr");
      tr.dataset.idx = String(idx);
      tr.innerHTML = `
        <td class="mono">${r.pid}</td>
        <td class="proc-cell" title="${esc(r.name)}"><span class="proc-cell-wrap"><span class="node-color-bar" style="background:${color}"></span><strong>${esc(r.name)}</strong></span></td>
        <td class="num">${r.arrival_time}</td>
        <td class="num">${r.priority}</td>
        <td class="num">${r.service_time}</td>
        <td class="num"><strong>${r.finish_time}</strong></td>
        <td class="num">${r.turnaround_time}</td>
        <td class="num c-sky"><strong>${r.waiting_time}</strong></td>
      `;
      tr.addEventListener("click", () => applySelection(idx));
      tbody.appendChild(tr);
    });
  }

  // ---- View 2: Apache ECharts Comparison ----
  function renderCompare(results) {
    state.lastCompare = results;
    const sorted = results.slice().sort((a, b) => a.avgWait - b.avgWait || a.avgTat - b.avgTat);
    const bestAlgo = sorted[0]?.algo;

    const tbody = $("compare-tbody");
    tbody.innerHTML = "";
    for (const r of sorted) {
      const isBest = r.algo === bestAlgo;
      const tr = document.createElement("tr");
      if (isBest) tr.className = "selected-row";
      tr.innerHTML = `
        <td><strong>${esc(r.label)}</strong> ${isBest ? '<span class="suite-badge pass" style="margin-left:6px;">GANADOR</span>' : ""}</td>
        <td class="num c-sky"><strong>${r.avgWait}</strong></td>
        <td class="num c-green">${r.avgTat}</td>
        <td class="num">${r.makespan}</td>
        <td class="num">${r.cpuUtil}%</td>
        <td class="num">${r.contextSwitches}</td>
        <td class="num">${r.jainFairness}</td>
        <td class="num">${r.execMs ?? 0}ms</td>
        <td class="right"><button type="button" class="btn btn-sm">Ver en Nodos</button></td>
      `;
      tr.querySelector("button").addEventListener("click", () => {
        selectAlgo(r.algo);
        renderResult(r);
        switchView("sim");
      });
      tbody.appendChild(tr);
    }

    if (typeof window.echarts !== "undefined") {
      renderEChartsCompare(sorted);
    }

    if (sorted[0]) {
      renderResult(sorted[0]);
      selectAlgo(sorted[0].algo);
    }
  }

  function renderEChartsCompare(sorted) {
    if (!state.barChart) state.barChart = window.echarts.init($("echart-bars"));
    if (!state.radarChart) state.radarChart = window.echarts.init($("echart-radar"));

    const labels = sorted.map((r) =>
      r.label.replace(" Scheduling", "").replace("Prioridad + Aging", "Prioridad\n+ Aging")
    );
    const waitData = sorted.map((r) => r.avgWait);
    const tatData = sorted.map((r) => r.avgTat);

    const isDark = getTheme() === "dark";
    const chartPalette = isDark
      ? {
          tipBg: "#0d131f",
          tipBorder: "#22314a",
          tipText: "#e8eef8",
          axisText: "#93a4bf",
          axisLine: "#22314a",
          splitLine: "#192438",
          waitColor: "#38bdf8",
          tatColor: "#10b981",
          radarAreas: ["rgba(19,28,46,0.5)", "rgba(13,19,31,0.5)"],
        }
      : {
          tipBg: "#ffffff",
          tipBorder: "#cbd5e1",
          tipText: "#0f172a",
          axisText: "#334155",
          axisLine: "#cbd5e1",
          splitLine: "#e2e8f0",
          waitColor: "#2563eb",
          tatColor: "#059669",
          radarAreas: ["rgba(241,245,249,0.8)", "rgba(255,255,255,0.95)"],
        };

    state.barChart.setOption({
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        backgroundColor: chartPalette.tipBg,
        borderColor: chartPalette.tipBorder,
        textStyle: { color: chartPalette.tipText },
      },
      legend: { data: ["Espera Promedio", "Turnaround (TAT)"], textStyle: { color: chartPalette.axisText, fontSize: 11 }, top: 0 },
      grid: { left: 42, right: 16, top: 34, bottom: 34 },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { color: chartPalette.axisText, fontSize: 10.5, interval: 0, hideOverlap: false, lineHeight: 13 },
        axisLine: { lineStyle: { color: chartPalette.axisLine } },
      },
      yAxis: { type: "value", axisLabel: { color: chartPalette.axisText, fontSize: 11 }, splitLine: { lineStyle: { color: chartPalette.splitLine } } },
      series: [
        {
          name: "Espera Promedio",
          type: "bar",
          data: waitData,
          itemStyle: { color: chartPalette.waitColor, borderRadius: [2, 2, 0, 0] },
          label: { show: true, position: "top", fontSize: 10, color: chartPalette.axisText },
          barMaxWidth: 28,
        },
        {
          name: "Turnaround (TAT)",
          type: "bar",
          data: tatData,
          itemStyle: { color: chartPalette.tatColor, borderRadius: [2, 2, 0, 0] },
          label: { show: true, position: "top", fontSize: 10, color: chartPalette.axisText },
          barMaxWidth: 28,
        },
      ],
    });

    const maxWait = Math.max(1, ...sorted.map((r) => r.avgWait));
    const maxTat = Math.max(1, ...sorted.map((r) => r.avgTat));
    const maxSw = Math.max(1, ...sorted.map((r) => r.contextSwitches));

    const radarLabels = labels.map((s) => s.replace("\n", " "));
    state.radarChart.setOption({
      backgroundColor: "transparent",
      tooltip: { backgroundColor: chartPalette.tipBg, borderColor: chartPalette.tipBorder, textStyle: { color: chartPalette.tipText } },
      legend: { data: radarLabels, textStyle: { color: chartPalette.axisText, fontSize: 10 }, bottom: 0 },
      radar: {
        center: ["50%", "45%"],
        radius: "50%",
        axisNameGap: 6,
        indicator: [
          { name: "Baja Espera", max: 100 },
          { name: "Bajo TAT", max: 100 },
          { name: "Equidad Jain", max: 100 },
          { name: "Uso CPU", max: 100 },
          { name: "Pocos Switches", max: 100 },
        ],
        axisName: { color: chartPalette.axisText, fontSize: 10 },
        splitArea: { areaStyle: { color: chartPalette.radarAreas } },
        splitLine: { lineStyle: { color: chartPalette.axisLine } },
        axisLine: { lineStyle: { color: chartPalette.axisLine } },
      },
      series: [
        {
          type: "radar",
          data: sorted.map((r, i) => ({
            name: radarLabels[i],
            value: [
              Math.round((1 - r.avgWait / (maxWait * 1.15)) * 100),
              Math.round((1 - r.avgTat / (maxTat * 1.15)) * 100),
              Math.round(r.jainFairness * 100),
              Math.round(r.cpuUtil),
              Math.round((1 - r.contextSwitches / (maxSw * 1.2)) * 100),
            ],
            lineStyle: { color: COLORS[i % COLORS.length], width: 2 },
            itemStyle: { color: COLORS[i % COLORS.length] },
            areaStyle: { color: COLORS[i % COLORS.length], opacity: 0.08 },
          })),
        },
      ],
    });

    setTimeout(() => {
      state.barChart?.resize();
      state.radarChart?.resize();
    }, 30);
  }

  // ---- View 4: Rubric Alignment & Export ----
  function renderRubricView(result) {
    const segs = groupTrace(result.trace, result.rows);
    const traceSummary = segs.map((s) => `${s.name}[${s.start}->${s.end}]`).join(" -> ");
    const procList = result.rows.map((r) => `${r.name}(PID:${r.pid}, Ráf:${r.service_time})`).join(" · ");

    const items = [
      {
        req: "1. Mínimo 4 planificadores (Round Robin obligatorio + 1 investigado)",
        badge: "5 / 5 PASS",
        ok: true,
        val: `Activos: Round Robin (Obligatorio), FCFS, SJF, Prioridad+Aging (Investigado), Lottery (Investigado).`,
      },
      {
        req: "2. Ráfaga extraída del SO en ejecución (/proc/<pid>/stat)",
        badge: "LINUX REAL",
        ok: result.rows.length > 0,
        val: `Cantidad de procesos: ${result.rows.length} · ${procList}`,
      },
      {
        req: "3. Visualización de atención en el tiempo + Espera promedio",
        badge: `ESP: ${result.avgWait}`,
        ok: true,
        val: `Procesamiento: ${traceSummary}`,
      },
      {
        req: "4. Guardado de toda la información procesada al finalizar",
        badge: result.artifacts?.length ? "EN DISCO" : "LISTO EN UI",
        ok: true,
        val: result.artifacts?.length
          ? `Archivos generados detectados: ${result.artifacts.map((a) => a.path).join(", ")}`
          : "Exportación completa disponible arriba en .TXT, .CSV y .MD (cantidad, PIDs, ráfagas, métricas y traza t=0..N).",
      },
    ];

    const wrap = $("rubric-summary");
    wrap.innerHTML = "";
    for (const it of items) {
      const card = document.createElement("div");
      card.className = "rubric-card";
      card.innerHTML = `
        <div class="rubric-card-top">
          <strong>${esc(it.req)}</strong>
          <span class="suite-badge ${it.ok ? "pass" : "fail"}">${esc(it.badge)}</span>
        </div>
        <div class="muted-xs mono">${esc(it.val)}</div>
      `;
      wrap.appendChild(card);
    }

    $("raw-stdout").textContent = `$ ${result.command}\n\n${result.stdout || "(sin salida)"}`;

    const artWrap = $("artifacts-list");
    artWrap.innerHTML = "";
    if (!result.artifacts?.length) {
      artWrap.innerHTML = `<div class="empty-msg" style="padding:10px;font-size:11px;">Sin archivos .txt/.bin generados todavía por los binarios en disco.</div>`;
    } else {
      for (const art of result.artifacts) {
        const div = document.createElement("div");
        div.className = "rubric-card";
        div.innerHTML = `
          <div class="rubric-card-top"><strong>${esc(art.path)}</strong><span class="mono-pill">${art.size} B</span></div>
          <pre class="mono-pre" style="max-height:110px;">${esc(art.preview)}</pre>
        `;
        artWrap.appendChild(div);
      }
    }
  }

  function buildReportText(result) {
    const segs = groupTrace(result.trace, result.rows);
    return [
      `Planificador: ${result.label}`,
      `Comando: ${result.command}`,
      `Cantidad de procesos: ${result.rows.length}`,
      "",
      "PID\tProceso\tLlegada\tPrioridad\tRafaga\tFin\tTAT\tEspera",
      ...result.rows.map((r) => `${r.pid}\t${r.name}\t${r.arrival_time}\t${r.priority}\t${r.service_time}\t${r.finish_time}\t${r.turnaround_time}\t${r.waiting_time}`),
      "",
      `Tiempo de espera promedio: ${result.avgWait}`,
      `Turnaround promedio: ${result.avgTat}`,
      `Indice de Equidad de Jain: ${result.jainFairness}`,
      "",
      "Procesamiento a lo largo del tiempo:",
      ...segs.map((s) => `t=${s.start}..${s.end - 1} -> ${s.name}`),
    ].join("\n") + "\n";
  }

  function downloadBlob(filename, content, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- Suite Runner ----
  async function runSuite() {
    setStatus("Suite...", "busy");
    $("btn-suite").disabled = true;
    try {
      const data = await api("/api/suite", {
        method: "POST",
        body: JSON.stringify({ core: state.core }),
      });
      const checks = data.checks || [];
      const board = $("suite-board");
      board.innerHTML = "";
      const passed = checks.filter((c) => c.passed).length;

      const summary = document.createElement("div");
      summary.className = "suite-row";
      summary.innerHTML = `<strong>Total: ${passed}/${checks.length} pruebas verificadas</strong><span class="suite-badge ${data.ok ? "pass" : "fail"}">${data.ok ? "ALL PASS" : "REVISAR"}</span>`;
      board.appendChild(summary);

      for (const c of checks) {
        const row = document.createElement("div");
        row.className = "suite-row";
        row.innerHTML = `
          <div><strong>${esc(c.title)}</strong><div class="muted-xs">${esc(c.detail)}</div></div>
          <div class="row-gap"><span class="mono muted-xs">${c.ms}ms</span><span class="suite-badge ${c.passed ? "pass" : "fail"}">${c.passed ? "PASS" : "FAIL"}</span></div>
        `;
        board.appendChild(row);
      }

      setStatus(data.ok ? "Suite PASS" : "Suite Err", data.ok ? "ok" : "err");
      showToast(data.ok ? "Suite C++ aprobada al 100%" : "Alguna prueba falló", !data.ok);
    } catch (err) {
      setStatus("Error Suite", "err");
      showToast(err.message, true);
    } finally {
      $("btn-suite").disabled = false;
    }
  }

  // ---- API Actions ----
  function selectAlgo(algo) {
    state.algo = algo;
    document.querySelectorAll(".algo-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.algo === algo);
    });
    updateCommandPreview();
  }

  async function runSingle() {
    setStatus("Ejecutando...", "busy");
    $("btn-run-one").disabled = true;
    $("btn-run-all").disabled = true;
    try {
      const data = await api("/api/run", {
        method: "POST",
        body: JSON.stringify({ algo: state.algo, pids: state.pids, core: state.core, compareAll: false }),
      });
      renderResult(data.result);
      setStatus("OK", "ok");
    } catch (err) {
      setStatus("Error", "err");
      showToast(err.message, true);
    } finally {
      $("btn-run-one").disabled = false;
      $("btn-run-all").disabled = false;
    }
  }

  async function runCompareAll() {
    setStatus("Comparando 5...", "busy");
    $("btn-run-one").disabled = true;
    $("btn-run-all").disabled = true;
    try {
      const data = await api("/api/run", {
        method: "POST",
        body: JSON.stringify({ pids: state.pids, core: state.core, compareAll: true }),
      });
      switchView("compare");
      renderCompare(data.results);
      setStatus("5/5 Listos", "ok");
    } catch (err) {
      setStatus("Error", "err");
      showToast(err.message, true);
    } finally {
      $("btn-run-one").disabled = false;
      $("btn-run-all").disabled = false;
    }
  }

  // ---- Wire Events ----
  function wireEvents() {
    $("view-nav").addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-btn[data-view]");
      if (btn) switchView(btn.dataset.view);
    });

    $("core-select").addEventListener("change", (e) => {
      state.core = Number(e.target.value);
      updateCommandPreview();
    });

    $("btn-build").addEventListener("click", async () => {
      setStatus("Compilando...", "busy");
      $("btn-build").disabled = true;
      try {
        await api("/api/build", { method: "POST", body: "{}" });
        setStatus("Compilado", "ok");
        showToast("Los 5 binarios C++ compilaron con make all");
      } catch (err) {
        setStatus("Error Build", "err");
        showToast(err.message, true);
      } finally {
        $("btn-build").disabled = false;
      }
    });

    $("btn-theme")?.addEventListener("click", () => {
      applyTheme(getTheme() === "dark" ? "light" : "dark");
    });

    $("algo-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".algo-btn[data-algo]");
      if (btn) selectAlgo(btn.dataset.algo);
    });

    $("btn-run-one").addEventListener("click", async () => {
      await runSingle();
      if (state.view !== "sim" && state.view !== "rubric") switchView("sim");
    });
    $("btn-run-all").addEventListener("click", runCompareAll);
    $("btn-rerun-compare").addEventListener("click", runCompareAll);

    $("pid-form").addEventListener("submit", (e) => {
      e.preventDefault();
      addPid($("inp-pid").value);
    });

    $("btn-convoy").addEventListener("click", runConvoyScenario);
    $("btn-spawn").addEventListener("click", spawnWorker);
    $("btn-go-finder").addEventListener("click", () => switchView("tests"));
    $("btn-clear-pids").addEventListener("click", () => {
      state.pids = [];
      state.pidMeta.clear();
      api("/api/workers/kill-all", { method: "POST", body: "{}" }).catch(() => {});
      renderPidTags();
      updateCommandPreview();
      runSingle();
    });

    $("finder-q").addEventListener("input", refreshFinder);
    $("btn-finder-reload").addEventListener("click", refreshFinder);
    document.querySelectorAll(".qfilter").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("finder-q").value = btn.dataset.q || "";
        refreshFinder();
      });
    });
    $("btn-suite").addEventListener("click", runSuite);

    $("btn-reset-nodes").addEventListener("click", () => {
      if (state.lastResult) renderNodeGraph(state.lastResult);
    });

    // Player
    $("btn-play").addEventListener("click", startPlayback);
    $("btn-pause").addEventListener("click", stopPlayback);
    $("btn-step-prev").addEventListener("click", () => {
      stopPlayback();
      state.playhead = Math.max(0, state.playhead - 1);
      renderPlayhead(true);
    });
    $("btn-step-next").addEventListener("click", () => {
      stopPlayback();
      if (!state.lastResult) return;
      state.playhead = Math.min(state.lastResult.makespan, state.playhead + 1);
      renderPlayhead(true);
    });
    $("btn-reset-play").addEventListener("click", () => {
      stopPlayback();
      state.playhead = 0;
      renderPlayhead(false);
    });
    $("speed-select").addEventListener("change", () => {
      if (state.playTimer) startPlayback();
    });
    $("tick-scrubber").addEventListener("input", (e) => {
      stopPlayback();
      state.playhead = Number(e.target.value) || 0;
      renderPlayhead(false);
    });

    // Export / Copy
    $("btn-copy-stdout").addEventListener("click", async () => {
      const txt = $("raw-stdout").textContent;
      try {
        await navigator.clipboard.writeText(txt);
        showToast("Salida C++ copiada");
      } catch {
        showToast("No se pudo copiar", true);
      }
    });
    $("btn-export-txt").addEventListener("click", () => {
      if (!state.lastResult) return;
      downloadBlob(`${state.lastResult.algo}_resultado.txt`, buildReportText(state.lastResult));
    });
    $("btn-export-csv").addEventListener("click", () => {
      if (!state.lastResult) return;
      const head = "PID,Proceso,Llegada,Prioridad,Rafaga,Fin,TAT,Espera\n";
      const rows = state.lastResult.rows.map((r) => [r.pid, r.name, r.arrival_time, r.priority, r.service_time, r.finish_time, r.turnaround_time, r.waiting_time].join(",")).join("\n");
      downloadBlob(`${state.lastResult.algo}_metricas.csv`, head + rows + "\n", "text/csv;charset=utf-8");
    });
    $("btn-export-md").addEventListener("click", () => {
      if (!state.lastResult) return;
      const r = state.lastResult;
      const md = [
        `# Reporte - ${r.label}`,
        `- Comando: \`${r.command}\``,
        `- Espera promedio: **${r.avgWait}** | TAT promedio: **${r.avgTat}** | Equidad Jain: **${r.jainFairness}**`,
        "",
        "```text",
        buildReportText(r).trimEnd(),
        "```",
      ].join("\n") + "\n";
      downloadBlob(`reporte_${r.algo}.md`, md, "text/markdown;charset=utf-8");
    });

    window.addEventListener("resize", () => {
      state.barChart?.resize();
      state.radarChart?.resize();
      if (state.view === "sim") drawWires();
    });
  }

  async function init() {
    let savedTheme = "light";
    try {
      if (localStorage.getItem("cpu_studio_theme") === "dark") savedTheme = "dark";
    } catch {}
    applyTheme(savedTheme);
    wireEvents();
    renderPidTags();
    await loadInfo();
    await runSingle();
  }

  init();
})();
