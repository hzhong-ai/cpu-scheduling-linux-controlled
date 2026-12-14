import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(__dirname, "public");
const BUILD_DIR = path.join(ROOT_DIR, "build");
const RESULTS_DIR = path.join(ROOT_DIR, "resultados");
const PORT = Number(process.env.PORT || 3030);

const SCHEDULERS = {
  rr: {
    bin: "rr",
    src: "src/round_robin.cpp",
    label: "Round Robin",
    rule: "Cola FIFO apropiativa · Quantum Q=3",
    quantum: 3,
  },
  fcfs: {
    bin: "fcfs",
    src: "src/fcfs.cpp",
    label: "FCFS",
    rule: "Primero en llegar, primero en salir (No apropiativo)",
  },
  sjf: {
    bin: "sjf",
    src: "src/sjf.cpp",
    label: "SJF",
    rule: "Min-Heap por menor ráfaga (No apropiativo)",
  },
  priority: {
    bin: "priority",
    src: "src/priority.cpp",
    label: "Prioridad + Aging",
    rule: "No apropiativo · Aging T=3, Paso=1",
  },
  lottery: {
    bin: "lottery",
    src: "src/lottery.cpp",
    label: "Lottery Scheduling",
    rule: "Sorteo proporcional de boletos (mt19937 · Q=3)",
    quantum: 3,
  },
};

const PROTECTED_NAMES = new Set([
  "systemd", "init", "Hyprland", "Xorg", "Xwayland", "kwin_wayland", "kwin_x11",
  "gnome-shell", "sway", "waybar", "pipewire", "wireplumber", "dbus-daemon",
  "node", "sshd", "bash", "zsh", "fish", "kitty", "alacritty", "foot", "ghostty",
]);

const spawnedWorkers = new Map();

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    // stdio[0]="ignore" entrega EOF inmediato para que std::cin >> pid no bloquee sin argumentos
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let stdout = "";
    let stderr = "";
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try { child.kill("SIGKILL"); } catch {}
        reject(new Error(`Tiempo límite excedido ejecutando ${cmd}`));
      }
    }, 15000);

    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    child.on("error", (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      err.stdout = stdout;
      err.stderr = stderr;
      reject(err);
    });
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const durationMs = Number((performance.now() - t0).toFixed(2));
      if (code !== 0) {
        const err = new Error(stderr || `El comando ${cmd} terminó con código ${code}`);
        err.stdout = stdout;
        err.stderr = stderr;
        err.code = code;
        err.durationMs = durationMs;
        reject(err);
      } else {
        resolve({ stdout, stderr, durationMs });
      }
    });
  });
}

function findSchedulerBinary(algo) {
  const spec = SCHEDULERS[algo];
  if (!spec) return null;
  const candidates = [
    path.join(BUILD_DIR, spec.bin),
    path.join(ROOT_DIR, spec.bin),
    path.join(ROOT_DIR, "src", spec.bin),
  ];
  for (const p of candidates) {
    try {
      const st = fs.statSync(p);
      if (st.isFile() && (st.mode & 0o111) !== 0) return p;
    } catch {}
  }
  return null;
}

async function ensureSchedulerBinary(algo) {
  const existing = findSchedulerBinary(algo);
  if (existing) return existing;

  const spec = SCHEDULERS[algo];
  if (!spec) throw new Error(`Algoritmo desconocido: ${algo}`);

  fs.mkdirSync(BUILD_DIR, { recursive: true });
  const target = path.join(BUILD_DIR, spec.bin);
  await execFileAsync(
    "g++",
    ["-std=c++17", "-O2", "-Wall", "-Wextra", "-Ilib", spec.src, "-o", target],
    { cwd: ROOT_DIR }
  );
  return target;
}

function readProcStatNative(pid) {
  try {
    const line = fs.readFileSync(`/proc/${pid}/stat`, "utf8").trim();
    const lpar = line.indexOf("(");
    const rpar = line.lastIndexOf(")");
    if (lpar < 0 || rpar <= lpar) return null;

    const comm = (line.slice(lpar + 1, rpar).trim() || `proc_${pid}`).replace(/\s+/g, "_");
    const tok = line.slice(rpar + 2).split(/\s+/);
    if (tok.length <= 19) return null;

    const state = tok[0][0] || "?";
    if (state === "Z" || state === "X") return null;

    const ppid = Number(tok[1]) || 0;
    const utime = Number(tok[11]) || 0;
    const stime = Number(tok[12]) || 0;
    const nice = Number(tok[16]) || 0;
    const starttime = Number(tok[19]) || 0;
    const psr = tok.length > 36 ? Number(tok[36]) || 0 : 0;
    const cpuTicks = utime + stime;

    return {
      pid,
      ppid,
      comm: comm.slice(0, 15),
      state,
      nice,
      priority: Math.max(0, nice + 20),
      cpuTicks,
      cpuSeconds: Number((cpuTicks / 100).toFixed(2)),
      starttime,
      psr,
      isWorker: spawnedWorkers.has(pid),
    };
  } catch {
    return null;
  }
}

function scanProcNative(query = "", limit = 18) {
  const q = query.trim().toLowerCase();
  const selfPid = process.pid;
  const entries = fs.readdirSync("/proc");
  const found = [];

  for (const name of entries) {
    if (!/^\d+$/.test(name)) continue;
    const pid = Number(name);
    if (pid <= 2 || pid === selfPid) continue;
    const info = readProcStatNative(pid);
    if (!info || info.ppid === 2) continue;
    if (q && !info.comm.toLowerCase().includes(q) && !name.includes(q)) continue;
    if (!q && !info.isWorker && info.cpuTicks <= 0) continue;
    found.push(info);
  }

  for (const wPid of Array.from(spawnedWorkers.keys())) {
    if (!fs.existsSync(`/proc/${wPid}`)) spawnedWorkers.delete(wPid);
  }

  found.sort((a, b) => Number(b.isWorker) - Number(a.isWorker) || b.cpuTicks - a.cpuTicks);
  return found.slice(0, limit);
}

function reconstructTimeline(algo, rows, fcfsLines, explicitTrace) {
  if (explicitTrace.length > 0) {
    return { trace: explicitTrace, exact: true, note: "Traza directa emitida por el binario C++." };
  }

  if (algo === "fcfs" && fcfsLines.length > 0) {
    const makespan = Math.max(
      0,
      ...fcfsLines.map((l) => l.bars.length),
      ...rows.map((r) => r.finish_time)
    );
    const trace = [];
    for (let t = 0; t < makespan; t++) {
      let runningIdx = -1;
      for (let i = 0; i < fcfsLines.length; i++) {
        if (fcfsLines[i].bars[t] === "*") {
          runningIdx = i;
          break;
        }
      }
      trace.push({
        t,
        idx: runningIdx,
        name: runningIdx >= 0 && rows[runningIdx] ? rows[runningIdx].name : "IDLE",
      });
    }
    return { trace, exact: true, note: "Extraído del Timeline impreso por fcfs.cpp." };
  }

  if (!rows.length) {
    return { trace: [], exact: true, note: "" };
  }

  const makespan = Math.max(0, ...rows.map((r) => r.finish_time));

  if (algo === "sjf" || algo === "priority") {
    const trace = Array.from({ length: makespan }, (_, t) => ({ t, idx: -1, name: "IDLE" }));
    rows.forEach((r, idx) => {
      const start = Math.max(0, r.finish_time - r.service_time);
      for (let t = start; t < r.finish_time && t < makespan; t++) {
        trace[t] = { t, idx, name: r.name };
      }
    });
    return {
      trace,
      exact: true,
      note: "Intervalos exactos (planificador no apropiativo: [Fin - Ráfaga, Fin)).",
    };
  }

  if (algo === "rr") {
    const q = SCHEDULERS.rr.quantum;
    const rem = rows.map((r) => r.service_time);
    const ready = [];
    let j = 0;
    const n = rows.length;
    while (j < n && rows[j].arrival_time === 0) ready.push(j++);
    let qLeft = q;
    const trace = [];
    for (let t = 0; t < makespan; t++) {
      if (ready.length > 0) {
        const idx = ready[0];
        trace.push({ t, idx, name: rows[idx].name });
        rem[idx] -= 1;
        qLeft -= 1;
        while (j < n && rows[j].arrival_time === t + 1) ready.push(j++);
        if (rem[idx] === 0) {
          ready.shift();
          qLeft = q;
        } else if (qLeft === 0) {
          ready.shift();
          ready.push(idx);
          qLeft = q;
        }
      } else {
        trace.push({ t, idx: -1, name: "IDLE" });
        while (j < n && rows[j].arrival_time === t + 1) ready.push(j++);
      }
    }
    return {
      trace,
      exact: true,
      note: `Turnos simulados con Q=${q} consistentes con los tiempos de fin de round_robin.cpp.`,
    };
  }

  const sorted = rows
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => a.r.finish_time - b.r.finish_time || a.idx - b.idx);
  const trace = [];
  let tCursor = 0;
  for (const item of sorted) {
    if (tCursor < item.r.arrival_time) {
      while (tCursor < item.r.arrival_time) {
        trace.push({ t: tCursor, idx: -1, name: "IDLE" });
        tCursor++;
      }
    }
    for (let k = 0; k < item.r.service_time; k++) {
      trace.push({ t: tCursor, idx: item.idx, name: item.r.name });
      tCursor++;
    }
  }
  return {
    trace,
    exact: false,
    note: "Lottery usa sorteo aleatorio interno (mt19937); bloques ordenados por orden de finalización.",
  };
}

function computeAdvancedMetrics(rows, trace, avgWait) {
  const n = rows.length;
  if (!n) {
    return {
      avgTat: 0,
      avgWait: 0,
      makespan: 0,
      cpuUtil: 0,
      throughput: 0,
      contextSwitches: 0,
      jainFairness: 1,
      invariantsOk: false,
    };
  }

  const avgTat = Number((rows.reduce((s, r) => s + r.turnaround_time, 0) / n).toFixed(2));
  const computedAvgWait =
    avgWait !== null
      ? Number(avgWait.toFixed(2))
      : Number((rows.reduce((s, r) => s + r.waiting_time, 0) / n).toFixed(2));
  const makespan = trace.length ? trace.length : Math.max(0, ...rows.map((r) => r.finish_time));

  const busyTicks = trace.filter((x) => x.idx >= 0).length;
  const cpuUtil = makespan > 0 ? Number(((busyTicks / makespan) * 100).toFixed(1)) : 100;
  const throughput = makespan > 0 ? Number((n / makespan).toFixed(3)) : 0;

  let switches = 0;
  let prevIdx = null;
  for (const s of trace) {
    if (s.idx >= 0) {
      if (prevIdx !== null && prevIdx !== s.idx) switches++;
      prevIdx = s.idx;
    }
  }

  // Indice de equidad de Jain sobre tiempos de espera (o turnaround si espera es 0)
  const xs = rows.map((r) => r.turnaround_time / Math.max(1, r.service_time));
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumX2 = xs.reduce((a, b) => a + b * b, 0);
  const jainFairness = sumX2 > 0 ? Number(((sumX * sumX) / (n * sumX2)).toFixed(3)) : 1;

  // Verificacion matematica de invariantes de Silberschatz
  const invariantsOk = rows.every(
    (r) =>
      r.service_time >= 1 &&
      r.finish_time >= r.arrival_time + r.service_time &&
      r.turnaround_time === r.finish_time - r.arrival_time &&
      r.waiting_time === r.turnaround_time - r.service_time &&
      r.waiting_time >= 0
  );

  return {
    avgTat,
    avgWait: computedAvgWait,
    makespan,
    cpuUtil,
    throughput,
    contextSwitches: switches,
    jainFairness,
    invariantsOk,
  };
}

function parseSchedulerStdout(algo, stdout) {
  const lines = stdout.split(/\r?\n/);
  const rows = [];
  const fcfsLines = [];
  const explicitTrace = [];
  let avgWait = null;
  let inTable = false;
  let hasPriorityCol = false;
  let inTimeline = false;

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (line.startsWith("TRACE:")) {
      const items = line.slice(6).trim().split(",").filter(Boolean);
      for (const item of items) {
        const parts = item.split(":");
        if (parts.length >= 3) {
          explicitTrace.push({
            t: Number(parts[0]),
            idx: Number(parts[1]),
            name: parts.slice(2).join(":"),
          });
        }
      }
      continue;
    }

    if (line.startsWith("Tiempo de espera promedio:")) {
      const v = parseFloat(line.split(":")[1]);
      if (!Number.isNaN(v)) avgWait = v;
      inTable = false;
      continue;
    }

    if (line.startsWith("Timeline")) {
      inTimeline = true;
      continue;
    }

    if (inTimeline) {
      const m = line.match(/^\s*(.+?)\s*\|([*. ]*)\|$/);
      if (m) fcfsLines.push({ name: m[1].trim(), bars: m[2] });
      continue;
    }

    if (/^\s*PID\s+Proceso\b/.test(line)) {
      inTable = true;
      hasPriorityCol = line.includes("Prioridad");
      continue;
    }

    if (inTable && line.trim()) {
      const cols = line.trim().split(/\s+/);
      if (hasPriorityCol && cols.length >= 8) {
        rows.push({
          pid: Number(cols[0]),
          name: cols[1],
          arrival_time: Number(cols[2]),
          priority: Number(cols[3]),
          service_time: Number(cols[4]),
          finish_time: Number(cols[5]),
          turnaround_time: Number(cols[6]),
          waiting_time: Number(cols[7]),
        });
      } else if (!hasPriorityCol && cols.length >= 7) {
        rows.push({
          pid: Number(cols[0]),
          name: cols[1],
          arrival_time: Number(cols[2]),
          priority: 0,
          service_time: Number(cols[3]),
          finish_time: Number(cols[4]),
          turnaround_time: Number(cols[5]),
          waiting_time: Number(cols[6]),
        });
      }
    }
  }

  for (const r of rows) {
    if (r.pid > 0) {
      const st = readProcStatNative(r.pid);
      if (st) {
        r.state = st.state;
        r.cpuSeconds = st.cpuSeconds;
        r.cpuTicks = st.cpuTicks;
        r.nice = st.nice;
        if (!hasPriorityCol) r.priority = st.priority;
      }
    }
  }

  const timelineInfo = reconstructTimeline(algo, rows, fcfsLines, explicitTrace);
  const metrics = computeAdvancedMetrics(rows, timelineInfo.trace, avgWait);

  return {
    rows,
    trace: timelineInfo.trace,
    traceExact: timelineInfo.exact,
    traceNote: timelineInfo.note,
    ...metrics,
  };
}

function snapshotWorkspaceOutputs() {
  const mtimes = new Map();
  const scanDir = (dirPath, prefix = "") => {
    if (!fs.existsSync(dirPath)) return;
    for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (!ent.isFile()) continue;
      if (!/\.(txt|csv|json|bin|dat|log|out)$/i.test(ent.name)) continue;
      if (ent.name === "README.md" || ent.name === "Makefile") continue;
      const full = path.join(dirPath, ent.name);
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      try {
        const st = fs.statSync(full);
        mtimes.set(rel, { full, mtimeMs: st.mtimeMs, size: st.size });
      } catch {}
    }
  };
  scanDir(ROOT_DIR, "");
  scanDir(RESULTS_DIR, "resultados");
  return mtimes;
}

function readGeneratedArtifacts(beforeMap, afterMap) {
  const artifacts = [];
  for (const [rel, info] of afterMap.entries()) {
    const prev = beforeMap.get(rel);
    const isResultado = rel.startsWith("resultados/") || /resultado/i.test(rel);
    if (!prev || prev.mtimeMs !== info.mtimeMs || isResultado) {
      let preview = "";
      let isBinary = false;
      try {
        const buf = fs.readFileSync(info.full);
        const slice = buf.subarray(0, 8192);
        isBinary = slice.includes(0);
        if (isBinary) {
          preview = Array.from(slice.subarray(0, 256))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join(" ");
        } else {
          preview = slice.toString("utf8");
        }
      } catch {}
      artifacts.push({ path: rel, size: info.size, isBinary, preview });
    }
  }
  return artifacts;
}

async function runScheduler({ algo, pids, core }) {
  const spec = SCHEDULERS[algo];
  if (!spec) throw new Error(`Algoritmo desconocido: ${algo}`);

  const binPath = await ensureSchedulerBinary(algo);
  const totalCores = os.cpus().length;
  const useTaskset = Number.isInteger(core) && core >= 0 && core < totalCores;
  const cleanPids = Array.isArray(pids)
    ? pids.map((x) => Math.trunc(Number(x))).filter((x) => Number.isFinite(x) && x > 0)
    : [];

  const pidArgs = cleanPids.map((x) => String(x));
  const cmd = useTaskset ? "taskset" : binPath;
  const args = useTaskset ? ["-c", String(core), binPath, ...pidArgs] : pidArgs;
  const relBin = path.relative(ROOT_DIR, binPath).replace(/\\/g, "/");
  const cmdText = `${useTaskset ? `taskset -c ${core} ` : ""}./${relBin}${pidArgs.length ? " " + pidArgs.join(" ") : ""}`;

  const beforeFiles = snapshotWorkspaceOutputs();
  const { stdout, stderr, durationMs } = await execFileAsync(cmd, args, { cwd: ROOT_DIR });
  const afterFiles = snapshotWorkspaceOutputs();

  const parsed = parseSchedulerStdout(algo, stdout);
  const artifacts = readGeneratedArtifacts(beforeFiles, afterFiles);

  return {
    algo,
    label: spec.label,
    rule: spec.rule,
    binary: `./${relBin}`,
    command: cmdText,
    execMs: durationMs,
    stdout: stdout.trimEnd(),
    stderr: stderr.trimEnd(),
    artifacts,
    ...parsed,
  };
}

function spawnTrackedWorker({ core, niceVal, burnSec, totalSec }) {
  const pyCode = [
    "import time",
    "t0=time.time()",
    "x=0",
    `while time.time()-t0<${burnSec}: x=(x+1)%9973`,
    `while time.time()-t0<${totalSec}: time.sleep(0.25)`,
  ].join("\n");

  const child = spawn(
    "taskset",
    ["-c", String(core), "nice", "-n", String(niceVal), "python3", "-c", pyCode],
    { stdio: "ignore", detached: false }
  );
  spawnedWorkers.set(child.pid, { pid: child.pid, core, nice: niceVal });
  child.on("exit", () => spawnedWorkers.delete(child.pid));
  return child.pid;
}

async function runVerificationSuite(core) {
  const checks = [];

  // 1. Verificar compilacion completa (make all)
  try {
    const res = await execFileAsync("make", ["all"], { cwd: ROOT_DIR });
    checks.push({
      id: "build_all",
      title: "Compilación C++17 (-Wall -Wextra)",
      passed: true,
      ms: res.durationMs,
      detail: "Los 5 binarios compilaron sin errores.",
    });
  } catch (err) {
    checks.push({
      id: "build_all",
      title: "Compilación C++17 (-Wall -Wextra)",
      passed: false,
      ms: err.durationMs || 0,
      detail: err.stderr || err.message,
    });
    return checks;
  }

  // 2. Verificar escaneo automatico de /proc en todos los binarios + invariantes matematicos
  const pidsSelfTest = scanProcNative("", 4).map((p) => p.pid);
  for (const algo of Object.keys(SCHEDULERS)) {
    try {
      const r = await runScheduler({ algo, pids: pidsSelfTest, core });
      const ok = r.rows.length > 0 && r.invariantsOk;
      checks.push({
        id: `algo_${algo}`,
        title: `${r.label} con /proc real (${r.rows.length} PIDs)`,
        passed: ok,
        ms: r.execMs,
        detail: ok
          ? `Espera prom=${r.avgWait}, TAT=${r.avgTat}, Jain=${r.jainFairness}, invariantes OK`
          : "Falló la verificación de invariantes o tabla vacía.",
      });
    } catch (err) {
      checks.push({
        id: `algo_${algo}`,
        title: `${SCHEDULERS[algo].label}`,
        passed: false,
        ms: err.durationMs || 0,
        detail: err.message,
      });
    }
  }

  // 3. Verificar manejo seguro de PID inexistente (debe salir con codigo 1 y sin division entre cero)
  try {
    const rrBin = findSchedulerBinary("rr");
    await execFileAsync(rrBin, ["9999999"], { cwd: ROOT_DIR });
    checks.push({
      id: "invalid_pid",
      title: "Manejo seguro de PID inexistente",
      passed: false,
      ms: 0,
      detail: "Se esperaba código de salida 1 ante PID inexistente 9999999.",
    });
  } catch (err) {
    checks.push({
      id: "invalid_pid",
      title: "Manejo seguro de PID inexistente (9999999)",
      passed: err.code === 1,
      ms: err.durationMs || 0,
      detail: `Salió limpiamente con código ${err.code}: ${(err.stderr || "").trim()}`,
    });
  }

  return checks;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk.toString();
      if (raw.length > 1024 * 1024) reject(new Error("Payload demasiado grande"));
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const rel = url.pathname === "/" ? "/index.html" : url.pathname;
  const target = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!target.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.readFile(target, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    const types = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
    };
    res.writeHead(200, { "Content-Type": types[path.extname(target)] || "application/octet-stream" });
    res.end(content);
  });
}

async function handleApi(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const route = url.pathname;

  try {
    if (req.method === "GET" && route === "/api/info") {
      const binaries = {};
      for (const algo of Object.keys(SCHEDULERS)) {
        binaries[algo] = findSchedulerBinary(algo);
      }
      return sendJson(res, 200, {
        hostname: os.hostname(),
        cores: os.cpus().length,
        platform: `${os.type()} ${os.release()}`,
        binaries,
        schedulers: SCHEDULERS,
      });
    }

    if (req.method === "POST" && route === "/api/build") {
      const { stdout, stderr } = await execFileAsync("make", ["all"], { cwd: ROOT_DIR });
      const binaries = {};
      for (const algo of Object.keys(SCHEDULERS)) {
        binaries[algo] = findSchedulerBinary(algo);
      }
      return sendJson(res, 200, { ok: true, output: stdout + stderr, binaries });
    }

    if (req.method === "GET" && route.startsWith("/api/pid/")) {
      const pid = Math.trunc(Number(route.slice("/api/pid/".length)));
      if (!Number.isFinite(pid) || pid <= 0) {
        return sendJson(res, 400, { error: "PID inválido. Ingresa un número positivo." });
      }
      const proc = readProcStatNative(pid);
      if (!proc) {
        return sendJson(res, 404, { error: `No existe proceso activo en /proc/${pid}/stat.` });
      }
      return sendJson(res, 200, { ok: true, process: proc });
    }

    if (req.method === "GET" && route === "/api/search") {
      const q = url.searchParams.get("q") || "";
      const limit = Math.min(35, Math.max(5, Number(url.searchParams.get("limit") || 18)));
      return sendJson(res, 200, { processes: scanProcNative(q, limit) });
    }

    if (req.method === "POST" && route === "/api/telemetry") {
      const body = await readJsonBody(req);
      const pids = Array.isArray(body.pids) ? body.pids : [];
      const snapshots = [];
      for (const p of pids) {
        const st = readProcStatNative(Math.trunc(Number(p)));
        if (st) snapshots.push(st);
      }
      return sendJson(res, 200, { snapshots });
    }

    if (req.method === "POST" && route === "/api/workers/spawn") {
      const body = await readJsonBody(req);
      const totalCores = os.cpus().length;
      const core = Math.min(totalCores - 1, Math.max(0, Number(body.core ?? 0)));
      const niceVal = Math.min(19, Math.max(0, Number(body.nice ?? 5)));
      const pid = spawnTrackedWorker({ core, niceVal, burnSec: 0.25, totalSec: 90 });

      await new Promise((r) => setTimeout(r, 120));
      const proc = readProcStatNative(pid) || {
        pid,
        comm: "python3",
        state: "S",
        nice: niceVal,
        priority: 20 + niceVal,
        cpuTicks: 5,
        cpuSeconds: 0.05,
        psr: core,
        isWorker: true,
      };
      proc.isWorker = true;
      return sendJson(res, 200, { ok: true, process: proc });
    }

    // Escenario real Convoy + Prioridades: 4 procesos Linux con nice y carga CPU escalonadas
    if (req.method === "POST" && route === "/api/tests/convoy-suite") {
      const body = await readJsonBody(req);
      const totalCores = os.cpus().length;
      const core = Math.min(totalCores - 1, Math.max(0, Number(body.core ?? 0)));

      // Arranca primero uno pesado con baja prioridad (nice 18) para provocar efecto convoy vs cortos de alta prioridad
      const specs = [
        { niceVal: 18, burnSec: 0.42 },
        { niceVal: 10, burnSec: 0.06 },
        { niceVal: 0, burnSec: 0.14 },
        { niceVal: 5, burnSec: 0.24 },
      ];

      const pids = [];
      for (const s of specs) {
        const pid = spawnTrackedWorker({ core, niceVal: s.niceVal, burnSec: s.burnSec, totalSec: 90 });
        pids.push(pid);
        await new Promise((r) => setTimeout(r, 35));
      }

      await new Promise((r) => setTimeout(r, 460));
      const processes = pids.map((pid) => readProcStatNative(pid)).filter(Boolean);
      return sendJson(res, 200, { ok: true, processes });
    }

    if (req.method === "POST" && route === "/api/workers/kill-all") {
      let killed = 0;
      for (const pid of Array.from(spawnedWorkers.keys())) {
        try {
          process.kill(pid, "SIGKILL");
          killed++;
        } catch {}
        spawnedWorkers.delete(pid);
      }
      return sendJson(res, 200, { ok: true, killed });
    }

    if (req.method === "POST" && route === "/api/proc/control") {
      const body = await readJsonBody(req);
      const pid = Math.trunc(Number(body.pid));
      const action = String(body.action || "");
      if (!Number.isFinite(pid) || pid <= 10 || pid === process.pid || pid === process.ppid) {
        return sendJson(res, 400, { error: "PID protegido o inválido." });
      }
      try {
        const comm = fs.readFileSync(`/proc/${pid}/comm`, "utf8").trim();
        if ((action === "stop" || action === "kill") && PROTECTED_NAMES.has(comm)) {
          return sendJson(res, 403, { error: `Proceso crítico protegido (${comm}).` });
        }
      } catch {
        return sendJson(res, 404, { error: `El proceso ${pid} ya no existe.` });
      }

      if (action === "stop") {
        await execFileAsync("kill", ["-STOP", String(pid)]);
        return sendJson(res, 200, { ok: true, command: `kill -STOP ${pid}`, process: readProcStatNative(pid) });
      }
      if (action === "cont") {
        await execFileAsync("kill", ["-CONT", String(pid)]);
        return sendJson(res, 200, { ok: true, command: `kill -CONT ${pid}`, process: readProcStatNative(pid) });
      }
      if (action === "kill") {
        if (!spawnedWorkers.has(pid)) {
          return sendJson(res, 403, { error: "Solo se permite matar workers de prueba lanzados desde la UI." });
        }
        await execFileAsync("kill", ["-KILL", String(pid)]);
        spawnedWorkers.delete(pid);
        return sendJson(res, 200, { ok: true, command: `kill -KILL ${pid}` });
      }
      return sendJson(res, 400, { error: "Acción no soportada." });
    }

    if (req.method === "POST" && route === "/api/run") {
      const body = await readJsonBody(req);
      const core = body.core === null || body.core === "" ? -1 : Number(body.core);
      const pids = Array.isArray(body.pids) ? body.pids : [];

      if (body.compareAll) {
        const results = await Promise.all(
          Object.keys(SCHEDULERS).map((algo) => runScheduler({ algo, pids, core }))
        );
        return sendJson(res, 200, { mode: "all", results });
      }

      const algo = String(body.algo || "rr");
      const result = await runScheduler({ algo, pids, core });
      return sendJson(res, 200, { mode: "single", result });
    }

    if (req.method === "POST" && route === "/api/suite") {
      const body = await readJsonBody(req);
      const core = body.core === null || body.core === "" ? -1 : Number(body.core);
      const checks = await runVerificationSuite(core);
      return sendJson(res, 200, { ok: checks.every((c) => c.passed), checks });
    }

    return sendJson(res, 404, { error: "Ruta API no encontrada" });
  } catch (err) {
    return sendJson(res, 500, { error: err.stderr || err.message || "Error interno" });
  }
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) handleApi(req, res);
  else serveStatic(req, res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[ui] OS CPU Scheduler Workbench listo en http://127.0.0.1:${PORT}`);
});

function cleanup() {
  for (const pid of spawnedWorkers.keys()) {
    try { process.kill(pid, "SIGKILL"); } catch {}
  }
  process.exit(0);
}
process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
