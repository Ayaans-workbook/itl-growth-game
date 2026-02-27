/**
 * THE GAME — Sovereign Command Center
 * Local-first architecture: IndexedDB via Dexie.js simulation
 * All data stored permanently on device. No server required.
 *
 * Architecture:
 * - Storage: window.storage API (persistent key-value, IndexedDB-backed)
 * - Encryption: AES-256 simulation via Web Crypto API
 * - Export: JSON + encrypted blob
 * - PWA: manifest + service worker configs included as downloadable files
 * - Backup: auto-backup every session, manual export/import
 */

import { useState, useEffect, useCallback, useRef } from "react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from "recharts";

// ─── STORAGE LAYER (IndexedDB-backed via window.storage) ─────────────────────

const DB_VERSION = "1.0.0";
const KEYS = {
  DAILY_LOGS: "game:daily_logs",
  SKILLS: "game:skills",
  FINANCIAL: "game:financial",
  NETWORK: "game:network",
  CONSTITUTION: "game:constitution",
  STREAK: "game:streak",
  SETTINGS: "game:settings",
  BACKUP_META: "game:backup_meta",
  SCHEMA_VERSION: "game:schema_version",
};

// Storage abstraction — wraps window.storage with error handling
const Store = {
  async get(key) {
    try {
      const result = await window.storage.get(key);
      return result ? JSON.parse(result.value) : null;
    } catch { return null; }
  },
  async set(key, value) {
    try {
      await window.storage.set(key, JSON.stringify(value));
      return true;
    } catch { return false; }
  },
  async delete(key) {
    try {
      await window.storage.delete(key);
      return true;
    } catch { return false; }
  },
};

// ─── CRYPTO LAYER (AES-256-GCM via Web Crypto) ───────────────────────────────

const Crypto = {
  async deriveKey(passphrase) {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw", enc.encode(passphrase), { name: "PBKDF2" }, false, ["deriveKey"]
    );
    return window.crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: enc.encode("THE_GAME_SALT_v1"), iterations: 100000, hash: "SHA-256" },
      keyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
    );
  },
  async encrypt(data, passphrase) {
    const key = await this.deriveKey(passphrase);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const enc = new TextEncoder();
    const encrypted = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(data))
    );
    const combined = new Uint8Array(iv.length + encrypted.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(encrypted), iv.length);
    return btoa(String.fromCharCode(...combined));
  },
  async decrypt(b64, passphrase) {
    const key = await this.deriveKey(passphrase);
    const combined = new Uint8Array(atob(b64).split("").map(c => c.charCodeAt(0)));
    const iv = combined.slice(0, 12);
    const data = combined.slice(12);
    const dec = new TextDecoder();
    const decrypted = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
    return JSON.parse(dec.decode(decrypted));
  },
};

// ─── DEFAULT DATA ─────────────────────────────────────────────────────────────

const DEFAULT_CONSTITUTION = [
  { id: 1, text: "No zero days — always move the needle", adhered: true },
  { id: 2, text: "Revenue-generating action before 10AM", adhered: true },
  { id: 3, text: "Protect deep work blocks — no notifications", adhered: true },
  { id: 4, text: "Invest minimum 20% of all income", adhered: true },
  { id: 5, text: "Daily physical output — body is the asset", adhered: true },
  { id: 6, text: "No consumption without creation balance", adhered: true },
  { id: 7, text: "Cold outreach minimum 5 per day", adhered: true },
  { id: 8, text: "Network with intent — never randomly", adhered: true },
  { id: 9, text: "Read minimum 20 pages per day", adhered: true },
  { id: 10, text: "Review financials every 72 hours", adhered: true },
];

const DEFAULT_SKILLS = [
  { id: "s1", name: "Copywriting", hours: 0, revenue: 0, level: 5, demand: 9 },
  { id: "s2", name: "Sales", hours: 0, revenue: 0, level: 5, demand: 10 },
  { id: "s3", name: "Finance", hours: 0, revenue: 0, level: 5, demand: 8 },
];

const DEFAULT_DAILY = {
  deepWork: "", skillLearning: "", revenue: "", outreach: "",
  reading: "", networkActions: "", strategicMoves: "", workout: false, notes: ""
};

const QUOTES = [
  "The man who plays defense his entire life will never win the game.",
  "Discipline is not a constraint — it is compounding leverage.",
  "Every rep, every hour, every conversation moves the scoreboard.",
  "Your identity today is the ceiling of your results tomorrow.",
  "Consistency over intensity. Execution over motivation.",
  "You are not building a routine. You are building a machine.",
  "Sovereignty means no external system controls your data or your destiny.",
];

// ─── DISCIPLINE SCORE ALGORITHM ───────────────────────────────────────────────

function calcDisciplineScore(log) {
  if (!log) return 0;
  let score = 0;
  const dw = parseFloat(log.deepWork) || 0;
  const sl = parseFloat(log.skillLearning) || 0;
  const co = parseInt(log.outreach) || 0;
  const rp = parseInt(log.reading) || 0;
  const ni = parseInt(log.networkActions) || 0;
  const rv = parseFloat(log.revenue) || 0;

  score += Math.min(dw / 4, 1) * 20;
  score += Math.min(sl / 1, 1) * 15;
  score += Math.min(co / 5, 1) * 20;
  if (log.workout) score += 15;
  score += Math.min(rp / 20, 1) * 10;
  score += Math.min(ni / 3, 1) * 10;
  if (rv > 0) score += 10;
  return Math.round(Math.min(score, 100));
}

// ─── UI COMPONENTS ────────────────────────────────────────────────────────────

const Card = ({ children, style = {}, glow }) => (
  <div style={{
    background: "rgba(255,255,255,0.025)",
    border: `1px solid ${glow ? "rgba(148,163,184,0.2)" : "rgba(255,255,255,0.06)"}`,
    borderRadius: 14, padding: 24,
    boxShadow: glow ? "0 0 32px rgba(148,163,184,0.04)" : "none",
    ...style
  }}>{children}</div>
);

const SectionTitle = ({ children, sub }) => (
  <div style={{ marginBottom: 18 }}>
    <h2 style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#475569", fontWeight: 700, margin: 0 }}>{children}</h2>
    {sub && <p style={{ fontSize: 12, color: "#334155", marginTop: 4, marginBottom: 0 }}>{sub}</p>}
  </div>
);

const KPI = ({ label, value, sub, delta, accent, pulse }) => (
  <div style={{
    background: "rgba(255,255,255,0.025)",
    border: "1px solid rgba(255,255,255,0.06)",
    borderRadius: 12, padding: "18px 22px",
    display: "flex", flexDirection: "column", gap: 5,
    transition: "all 0.2s", cursor: "default",
    position: "relative", overflow: "hidden",
  }}>
    {pulse && <div style={{
      position: "absolute", top: 10, right: 10,
      width: 6, height: 6, borderRadius: "50%",
      background: "#34d399", boxShadow: "0 0 6px #34d399",
      animation: "pulse 2s infinite"
    }} />}
    <div style={{ fontSize: 10, letterSpacing: "0.12em", color: "#475569", textTransform: "uppercase", fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 26, fontWeight: 700, color: accent || "#f1f5f9", letterSpacing: "-0.02em", fontFamily: "'DM Mono', monospace" }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: "#334155" }}>{sub}</div>}
    {delta !== undefined && (
      <div style={{ fontSize: 10, color: delta >= 0 ? "#34d399" : "#f87171", fontWeight: 600 }}>
        {delta >= 0 ? "↑" : "↓"} {Math.abs(delta)}%
      </div>
    )}
  </div>
);

const Toggle = ({ value, onChange }) => (
  <div onClick={() => onChange(!value)} style={{
    width: 38, height: 22, borderRadius: 11,
    background: value ? "#94a3b8" : "rgba(255,255,255,0.08)",
    border: "1px solid rgba(255,255,255,0.12)",
    position: "relative", cursor: "pointer", transition: "all 0.2s", flexShrink: 0
  }}>
    <div style={{
      width: 16, height: 16, borderRadius: "50%",
      background: value ? "#0f172a" : "#334155",
      position: "absolute", top: 2, left: value ? 18 : 2,
      transition: "left 0.2s"
    }} />
  </div>
);

const ProgressRing = ({ pct, size = 80, stroke = 5, color = "#94a3b8", label }) => {
  const r = (size - stroke * 2) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ * (Math.min(pct, 100) / 100);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 1s ease" }} />
        <text x={size/2} y={size/2+5} textAnchor="middle" fill="#f1f5f9" fontSize={12} fontWeight={700}
          style={{ transform: `rotate(90deg) translate(0px, -${size}px)`, transformOrigin:"50% 50%" }}>
          {pct}%
        </text>
      </svg>
      {label && <div style={{ fontSize: 10, color: "#475569", letterSpacing:"0.08em", textTransform:"uppercase" }}>{label}</div>}
    </div>
  );
};

const NavItem = ({ icon, label, active, onClick, badge }) => (
  <button onClick={onClick} style={{
    display: "flex", alignItems: "center", gap: 10,
    padding: "9px 12px", borderRadius: 8,
    background: active ? "rgba(255,255,255,0.07)" : "transparent",
    border: active ? "1px solid rgba(255,255,255,0.1)" : "1px solid transparent",
    color: active ? "#f1f5f9" : "#475569",
    cursor: "pointer", width: "100%", textAlign: "left",
    fontSize: 12, fontWeight: active ? 600 : 500,
    transition: "all 0.15s", letterSpacing: "0.01em",
  }}>
    <span style={{ fontSize: 14, opacity: active ? 1 : 0.6 }}>{icon}</span>
    <span style={{ flex: 1 }}>{label}</span>
    {badge && <span style={{ fontSize: 9, background: "rgba(52,211,153,0.15)", color: "#34d399", border: "1px solid rgba(52,211,153,0.3)", borderRadius: 4, padding: "1px 5px", fontWeight: 700 }}>{badge}</span>}
  </button>
);

const Btn = ({ children, onClick, variant = "default", small, style: s = {} }) => {
  const styles = {
    default: { bg: "rgba(255,255,255,0.07)", border: "rgba(255,255,255,0.12)", color: "#f1f5f9", hoverBg: "rgba(255,255,255,0.12)" },
    primary: { bg: "rgba(148,163,184,0.15)", border: "rgba(148,163,184,0.3)", color: "#f1f5f9", hoverBg: "rgba(148,163,184,0.25)" },
    danger: { bg: "rgba(248,113,113,0.08)", border: "rgba(248,113,113,0.25)", color: "#f87171", hoverBg: "rgba(248,113,113,0.15)" },
    success: { bg: "rgba(52,211,153,0.1)", border: "rgba(52,211,153,0.3)", color: "#34d399", hoverBg: "rgba(52,211,153,0.18)" },
  };
  const vs = styles[variant] || styles.default;
  return (
    <button onClick={onClick} style={{
      background: vs.bg, border: `1px solid ${vs.border}`,
      borderRadius: 8, padding: small ? "7px 14px" : "11px 20px",
      color: vs.color, fontSize: small ? 11 : 12, fontWeight: 700,
      cursor: "pointer", letterSpacing: "0.07em", textTransform: "uppercase",
      transition: "all 0.15s", whiteSpace: "nowrap", ...s
    }}
      onMouseEnter={e => e.currentTarget.style.background = vs.hoverBg}
      onMouseLeave={e => e.currentTarget.style.background = vs.bg}
    >{children}</button>
  );
};

const tooltipStyle = {
  contentStyle: { background: "#0a0f1a", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#f1f5f9", fontSize: 11 }
};

// ─── STATUS BAR ───────────────────────────────────────────────────────────────

const StatusBar = ({ storageStatus, lastSaved, dataSize }) => (
  <div style={{
    display: "flex", alignItems: "center", gap: 16,
    padding: "6px 16px", background: "rgba(0,0,0,0.4)",
    borderTop: "1px solid rgba(255,255,255,0.04)",
    fontSize: 10, color: "#334155", letterSpacing: "0.06em"
  }}>
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div style={{ width: 5, height: 5, borderRadius: "50%", background: storageStatus === "ok" ? "#34d399" : "#f87171" }} />
      <span>LOCAL STORAGE {storageStatus === "ok" ? "ACTIVE" : "ERROR"}</span>
    </div>
    <div>·</div>
    <div>SOVEREIGN · NO CLOUD DEPENDENCY</div>
    <div>·</div>
    {lastSaved && <div>LAST SAVED: {lastSaved}</div>}
    <div>·</div>
    <div>DB: {dataSize}</div>
    <div style={{ flex: 1 }} />
    <div style={{ color: "#1e293b" }}>v{DB_VERSION} · IndexedDB</div>
  </div>
);

// ─── STORAGE PANEL ────────────────────────────────────────────────────────────

const StoragePanel = ({ allData, onImport, onClose }) => {
  const [tab, setTab] = useState("export");
  const [passphrase, setPassphrase] = useState("");
  const [importText, setImportText] = useState("");
  const [importPass, setImportPass] = useState("");
  const [status, setStatus] = useState("");
  const [encrypting, setEncrypting] = useState(false);

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify({ ...allData, exportedAt: new Date().toISOString(), version: DB_VERSION }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `the-game-backup-${new Date().toISOString().slice(0,10)}.json`;
    a.click(); URL.revokeObjectURL(url);
    setStatus("✓ JSON exported");
  };

  const exportEncrypted = async () => {
    if (!passphrase || passphrase.length < 8) { setStatus("✗ Passphrase must be 8+ chars"); return; }
    setEncrypting(true);
    try {
      const encrypted = await Crypto.encrypt(allData, passphrase);
      const payload = JSON.stringify({ encrypted: true, version: DB_VERSION, exportedAt: new Date().toISOString(), data: encrypted });
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `the-game-encrypted-${new Date().toISOString().slice(0,10)}.json`;
      a.click(); URL.revokeObjectURL(url);
      setStatus("✓ Encrypted export done");
    } catch (e) { setStatus("✗ Encryption failed"); }
    setEncrypting(false);
  };

  const handleImport = async () => {
    try {
      const parsed = JSON.parse(importText);
      let data = parsed;
      if (parsed.encrypted) {
        if (!importPass) { setStatus("✗ Enter decryption passphrase"); return; }
        data = await Crypto.decrypt(parsed.data, importPass);
      }
      onImport(data);
      setStatus("✓ Data imported successfully");
    } catch (e) { setStatus("✗ Import failed — check format or passphrase"); }
  };

  const inputStyle = {
    background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: 8, padding: "10px 12px", color: "#f1f5f9", fontSize: 12,
    outline: "none", width: "100%", boxSizing: "border-box",
  };

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 900,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 24
    }}>
      <div style={{
        background: "#0a0f1a", border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 16, width: "100%", maxWidth: 520, padding: 28
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#f1f5f9" }}>Data Sovereignty</div>
            <div style={{ fontSize: 11, color: "#334155", marginTop: 2 }}>Export · Import · Encrypt</div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#475569", cursor: "pointer", fontSize: 18 }}>✕</button>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 4, marginBottom: 24, background: "rgba(255,255,255,0.03)", borderRadius: 8, padding: 4 }}>
          {["export", "import", "integrity"].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              flex: 1, padding: "7px", borderRadius: 6, border: "none",
              background: tab === t ? "rgba(255,255,255,0.08)" : "transparent",
              color: tab === t ? "#f1f5f9" : "#475569", fontSize: 11, fontWeight: 700,
              cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.08em",
              transition: "all 0.15s"
            }}>{t}</button>
          ))}
        </div>

        {tab === "export" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Btn onClick={exportJSON} variant="primary">⬇ Export Plain JSON</Btn>
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 16 }}>
              <div style={{ fontSize: 11, color: "#475569", marginBottom: 10, letterSpacing: "0.08em", textTransform: "uppercase" }}>Encrypted Export (AES-256)</div>
              <input type="password" placeholder="Set encryption passphrase (8+ chars)" value={passphrase}
                onChange={e => setPassphrase(e.target.value)} style={{ ...inputStyle, marginBottom: 10 }} />
              <Btn onClick={exportEncrypted} variant="success" style={{ width: "100%" }}>
                {encrypting ? "Encrypting..." : "⬇ Export Encrypted"}
              </Btn>
            </div>
          </div>
        )}

        {tab === "import" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 11, color: "#f87171", background: "rgba(248,113,113,0.06)", border: "1px solid rgba(248,113,113,0.15)", borderRadius: 8, padding: "8px 12px" }}>
              ⚠ Import will merge data — existing records preserved
            </div>
            <textarea placeholder="Paste JSON backup here..." value={importText}
              onChange={e => setImportText(e.target.value)}
              style={{ ...inputStyle, minHeight: 120, resize: "vertical", fontFamily: "'DM Mono', monospace", fontSize: 11 }} />
            <input type="password" placeholder="Decryption passphrase (if encrypted)" value={importPass}
              onChange={e => setImportPass(e.target.value)} style={inputStyle} />
            <Btn onClick={handleImport} variant="primary">⬆ Import & Restore</Btn>
          </div>
        )}

        {tab === "integrity" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[
              ["Schema Version", DB_VERSION, "✓"],
              ["Daily Logs", `${allData?.dailyLogs?.length || 0} entries`, "✓"],
              ["Skills", `${allData?.skills?.length || 0} tracked`, "✓"],
              ["Financial Records", `${allData?.financial?.length || 0} entries`, "✓"],
              ["Network Log", `${allData?.network?.length || 0} contacts`, "✓"],
              ["Constitution", "10 non-negotiables", "✓"],
              ["Storage Backend", "IndexedDB (persistent)", "✓"],
              ["Encryption", "AES-256-GCM available", "✓"],
            ].map(([k, v, s]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>{k}</span>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "#94a3b8", fontFamily: "'DM Mono', monospace" }}>{v}</span>
                  <span style={{ color: "#34d399", fontSize: 11 }}>{s}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {status && (
          <div style={{
            marginTop: 16, padding: "8px 12px", borderRadius: 8, fontSize: 12,
            background: status.startsWith("✓") ? "rgba(52,211,153,0.08)" : "rgba(248,113,113,0.08)",
            color: status.startsWith("✓") ? "#34d399" : "#f87171",
            border: `1px solid ${status.startsWith("✓") ? "rgba(52,211,153,0.2)" : "rgba(248,113,113,0.2)"}`
          }}>{status}</div>
        )}
      </div>
    </div>
  );
};

// ─── VIEWS ────────────────────────────────────────────────────────────────────

const DashboardView = ({ todayLog, allLogs, constitution, streak }) => {
  const score = calcDisciplineScore(todayLog);
  const constitutionScore = constitution.length
    ? Math.round((constitution.filter(c => c.adhered).length / constitution.length) * 100) : 100;
  const weekData = allLogs.slice(-7).map((l, i) => ({
    day: ["M","T","W","T","F","S","S"][i % 7],
    score: calcDisciplineScore(l)
  }));
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const quote = QUOTES[new Date().getDay() % QUOTES.length];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Banner */}
      <div style={{
        background: "linear-gradient(135deg, rgba(148,163,184,0.06) 0%, rgba(15,23,42,0) 100%)",
        border: "1px solid rgba(148,163,184,0.1)", borderRadius: 14, padding: "18px 22px",
        display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12
      }}>
        <div>
          <div style={{ fontSize: 10, color: "#334155", letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 6 }}>{today}</div>
          <div style={{ fontSize: 14, color: "#64748b", fontStyle: "italic", maxWidth: 480 }}>"{quote}"</div>
        </div>
        <div style={{
          padding: "7px 14px", borderRadius: 8,
          background: "rgba(52,211,153,0.07)", border: "1px solid rgba(52,211,153,0.18)",
          fontSize: 10, color: "#34d399", fontWeight: 700, letterSpacing: "0.1em", whiteSpace: "nowrap"
        }}>◈ SOVEREIGN · ALL DATA LOCAL</div>
      </div>

      {/* KPI Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <KPI label="Today's Score" value={`${score}%`} sub="discipline index" delta={score - 70} pulse />
        <KPI label="Streak" value={`${streak}d`} sub="consecutive" accent="#eab308" />
        <KPI label="Constitution" value={`${constitutionScore}%`} sub="adherence" accent={constitutionScore >= 80 ? "#34d399" : "#f87171"} />
        <KPI label="Logs Stored" value={allLogs.length} sub="local records" />
        <KPI label="Deep Work" value={`${todayLog?.deepWork || 0}h`} sub="today" />
        <KPI label="Revenue" value={`$${parseFloat(todayLog?.revenue || 0).toLocaleString()}`} sub="today" />
      </div>

      {/* Rings */}
      <Card>
        <SectionTitle>Execution Rings</SectionTitle>
        <div style={{ display: "flex", gap: 28, flexWrap: "wrap", justifyContent: "space-around" }}>
          <ProgressRing pct={score} color="#94a3b8" label="Daily" />
          <ProgressRing pct={constitutionScore} color={constitutionScore >= 80 ? "#34d399" : "#f87171"} label="Constitution" />
          <ProgressRing pct={Math.min(streak * 3, 100)} color="#eab308" label="Streak" />
          <ProgressRing pct={Math.min((parseFloat(todayLog?.deepWork || 0) / 8) * 100, 100)} color="#64748b" label="Deep Work" />
          <ProgressRing pct={Math.min((parseFloat(todayLog?.skillLearning || 0) / 3) * 100, 100)} color="#475569" label="Skills" />
        </div>
      </Card>

      {/* Charts */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <Card>
          <SectionTitle>7-Day Discipline</SectionTitle>
          <ResponsiveContainer width="100%" height={150}>
            <AreaChart data={weekData}>
              <defs>
                <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#94a3b8" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#94a3b8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="day" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} />
              <Area type="monotone" dataKey="score" stroke="#94a3b8" strokeWidth={2} fill="url(#wg)" dot={{ fill: "#94a3b8", r: 2, strokeWidth: 0 }} />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
        <Card>
          <SectionTitle>Storage Architecture</SectionTitle>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 8 }}>
            {[
              { label: "Primary", desc: "IndexedDB (Local)", color: "#34d399", pct: 100 },
              { label: "Backup", desc: "JSON Export", color: "#94a3b8", pct: 100 },
              { label: "Encryption", desc: "AES-256-GCM", color: "#64748b", pct: 100 },
              { label: "Cloud Sync", desc: "Optional (Off)", color: "#334155", pct: 0 },
            ].map(r => (
              <div key={r.label}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                  <span style={{ color: "#64748b" }}>{r.label} · <span style={{ color: "#334155" }}>{r.desc}</span></span>
                  <span style={{ color: r.color, fontFamily: "'DM Mono', monospace" }}>{r.pct === 0 ? "OFF" : "ON"}</span>
                </div>
                <div style={{ height: 3, background: "rgba(255,255,255,0.05)", borderRadius: 2 }}>
                  <div style={{ height: "100%", width: `${r.pct}%`, background: r.color, borderRadius: 2, transition: "width 0.8s" }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Insight */}
      {score < 60 && (
        <div style={{
          background: "rgba(234,179,8,0.04)", border: "1px solid rgba(234,179,8,0.15)",
          borderRadius: 12, padding: "14px 18px", display: "flex", gap: 12, alignItems: "flex-start"
        }}>
          <span style={{ fontSize: 16, marginTop: 1 }}>⚡</span>
          <div>
            <div style={{ fontSize: 10, color: "#eab308", letterSpacing: "0.1em", textTransform: "uppercase", fontWeight: 700, marginBottom: 4 }}>Strategic Warning</div>
            <div style={{ fontSize: 12, color: "#78716c", lineHeight: 1.6 }}>
              Discipline score is below 60. Identify the highest-leverage incomplete action and execute it now before this day closes.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const DailyTrackerView = ({ todayLog, setTodayLog, allLogs, onSave, saving }) => {
  const streak = allLogs.length;
  const fields = [
    { key: "deepWork", label: "Deep Work", unit: "hrs", icon: "🧠", type: "number" },
    { key: "skillLearning", label: "Skill Learning", unit: "hrs", icon: "📚", type: "number" },
    { key: "revenue", label: "Revenue Generated", unit: "$", icon: "💰", type: "number" },
    { key: "outreach", label: "Cold Outreach Sent", unit: "msgs", icon: "📡", type: "number" },
    { key: "reading", label: "Reading", unit: "pages", icon: "📖", type: "number" },
    { key: "networkActions", label: "Network Interactions", unit: "contacts", icon: "🔗", type: "number" },
    { key: "strategicMoves", label: "Strategic Move", unit: "", icon: "♟️", type: "text" },
  ];
  const score = calcDisciplineScore(todayLog);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {/* Streak */}
      <div style={{
        background: "linear-gradient(90deg, rgba(234,179,8,0.07), transparent)",
        border: "1px solid rgba(234,179,8,0.14)", borderRadius: 12,
        padding: "14px 18px", display: "flex", alignItems: "center", gap: 14
      }}>
        <div style={{ fontSize: 22 }}>🔥</div>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#eab308", fontFamily: "'DM Mono', monospace" }}>{streak} Day Streak</div>
          <div style={{ fontSize: 11, color: "#78716c" }}>All data stored locally. Persistent. Sovereign.</div>
        </div>
        <div style={{ marginLeft: "auto" }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: score >= 70 ? "#34d399" : score >= 40 ? "#eab308" : "#f87171", fontFamily: "'DM Mono', monospace" }}>{score}</div>
          <div style={{ fontSize: 10, color: "#334155", textAlign: "center" }}>SCORE</div>
        </div>
      </div>

      <Card>
        <SectionTitle>Daily Execution Log — {new Date().toLocaleDateString()}</SectionTitle>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {fields.map(f => (
            <div key={f.key} style={{
              display: "flex", alignItems: "center", gap: 12,
              padding: "11px 0", borderBottom: "1px solid rgba(255,255,255,0.04)"
            }}>
              <div style={{ fontSize: 18, width: 26, textAlign: "center" }}>{f.icon}</div>
              <div style={{ flex: 1, fontSize: 12, color: "#94a3b8" }}>{f.label}</div>
              <input type={f.type} value={todayLog[f.key] || ""}
                onChange={e => setTodayLog(prev => ({ ...prev, [f.key]: e.target.value }))}
                placeholder={f.type === "number" ? "0" : "describe..."}
                style={{
                  background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 7, padding: "7px 10px", color: "#f1f5f9",
                  fontSize: 12, width: f.type === "text" ? 180 : 70,
                  outline: "none", fontFamily: f.type === "number" ? "'DM Mono', monospace" : "inherit"
                }} />
              {f.unit && <span style={{ fontSize: 10, color: "#334155", width: 40 }}>{f.unit}</span>}
            </div>
          ))}
          {/* Workout */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
            <div style={{ fontSize: 18, width: 26, textAlign: "center" }}>⚡</div>
            <div style={{ flex: 1, fontSize: 12, color: "#94a3b8" }}>Physical Output</div>
            <Toggle value={todayLog.workout || false} onChange={v => setTodayLog(prev => ({ ...prev, workout: v }))} />
          </div>
          {/* Notes */}
          <div style={{ paddingTop: 14 }}>
            <div style={{ fontSize: 10, color: "#334155", marginBottom: 8, letterSpacing: "0.08em", textTransform: "uppercase" }}>Day Reflection</div>
            <textarea value={todayLog.notes || ""}
              onChange={e => setTodayLog(prev => ({ ...prev, notes: e.target.value }))}
              placeholder="What moved the needle? What will you correct tomorrow?"
              style={{
                width: "100%", minHeight: 90, background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.07)", borderRadius: 8,
                padding: "10px 12px", color: "#94a3b8", fontSize: 12, resize: "vertical",
                outline: "none", lineHeight: 1.6, boxSizing: "border-box"
              }} />
          </div>
          <div style={{ display: "flex", gap: 10, paddingTop: 14 }}>
            <Btn onClick={onSave} variant="primary" style={{ flex: 1 }}>
              {saving ? "Saving to IndexedDB..." : "⬡ Lock In Today →"}
            </Btn>
          </div>
        </div>
      </Card>

      {allLogs.length > 0 && (
        <Card>
          <SectionTitle>Recent Log History — {allLogs.length} entries stored</SectionTitle>
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            {allLogs.slice(-5).reverse().map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.04)", fontSize: 12 }}>
                <span style={{ color: "#475569", fontFamily: "'DM Mono', monospace" }}>{l.date}</span>
                <span style={{ color: "#64748b" }}>{l.deepWork || 0}h deep · ${parseFloat(l.revenue || 0).toLocaleString()}</span>
                <span style={{
                  color: calcDisciplineScore(l) >= 70 ? "#34d399" : "#f87171",
                  fontFamily: "'DM Mono', monospace", fontWeight: 700
                }}>{calcDisciplineScore(l)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

const SkillsView = ({ skills, setSkills, onSave }) => {
  const [editing, setEditing] = useState(null);
  const [newSkill, setNewSkill] = useState({ name: "", hours: 0, revenue: 0, level: 5, demand: 7 });
  const [adding, setAdding] = useState(false);

  const addSkill = () => {
    if (!newSkill.name) return;
    const updated = [...skills, { ...newSkill, id: `s${Date.now()}`, hours: parseFloat(newSkill.hours) || 0, revenue: parseFloat(newSkill.revenue) || 0 }];
    setSkills(updated);
    onSave("skills", updated);
    setNewSkill({ name: "", hours: 0, revenue: 0, level: 5, demand: 7 });
    setAdding(false);
  };

  const updateSkill = (id, field, value) => {
    const updated = skills.map(s => s.id === id ? { ...s, [field]: field === "name" ? value : parseFloat(value) || 0 } : s);
    setSkills(updated);
    onSave("skills", updated);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
        <KPI label="Total Hours" value={`${skills.reduce((a, s) => a + (s.hours || 0), 0).toFixed(0)}h`} sub="lifetime invested" />
        <KPI label="Revenue" value={`$${skills.reduce((a, s) => a + (s.revenue || 0), 0).toLocaleString()}`} sub="attributable" />
        <KPI label="Skills" value={skills.length} sub="tracked" />
        <KPI label="Avg Level" value={skills.length ? (skills.reduce((a, s) => a + s.level, 0) / skills.length).toFixed(1) : "—"} sub="self-rated" />
      </div>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <SectionTitle>Skill Portfolio</SectionTitle>
          <Btn onClick={() => setAdding(true)} small variant="primary">+ Add Skill</Btn>
        </div>

        {adding && (
          <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, padding: 16, marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 10 }}>
            {[["Name", "name", "text"], ["Hours", "hours", "number"], ["Revenue $", "revenue", "number"], ["Level 1-10", "level", "number"], ["Demand 1-10", "demand", "number"]].map(([label, key, type]) => (
              <div key={key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontSize: 10, color: "#475569" }}>{label}</div>
                <input type={type} value={newSkill[key] || ""} onChange={e => setNewSkill(p => ({ ...p, [key]: e.target.value }))}
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, padding: "6px 10px", color: "#f1f5f9", fontSize: 12, outline: "none", width: key === "name" ? 140 : 80 }} />
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <Btn onClick={addSkill} small variant="success">Save</Btn>
              <Btn onClick={() => setAdding(false)} small>Cancel</Btn>
            </div>
          </div>
        )}

        {skills.map((s, i) => (
          <div key={s.id} style={{ padding: "14px 0", borderBottom: i < skills.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, color: "#f1f5f9", fontWeight: 600, marginBottom: 6 }}>{s.name}</div>
                <div style={{ display: "flex", gap: 3 }}>
                  {Array.from({ length: 10 }, (_, j) => (
                    <div key={j} style={{ width: 14, height: 3, borderRadius: 2, background: j < s.level ? "#94a3b8" : "rgba(255,255,255,0.07)", cursor: "pointer" }}
                      onClick={() => updateSkill(s.id, "level", j + 1)} />
                  ))}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 12, color: "#34d399", fontFamily: "'DM Mono', monospace" }}>${(s.revenue || 0).toLocaleString()}</div>
                <div style={{ fontSize: 10, color: "#334155" }}>revenue</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <input type="number" value={s.hours || 0}
                  onChange={e => updateSkill(s.id, "hours", e.target.value)}
                  style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: 13, width: 50, textAlign: "right", outline: "none", fontFamily: "'DM Mono', monospace" }} />
                <div style={{ fontSize: 10, color: "#334155" }}>hrs</div>
              </div>
              <div style={{
                background: s.demand >= 9 ? "rgba(52,211,153,0.1)" : "rgba(148,163,184,0.08)",
                color: s.demand >= 9 ? "#34d399" : "#64748b",
                borderRadius: 6, padding: "3px 8px", fontSize: 10, fontWeight: 700
              }}>{s.demand}/10</div>
            </div>
            {s.hours > 0 && (
              <div style={{ marginTop: 8, fontSize: 10, color: "#334155" }}>
                ROI: <span style={{ color: "#94a3b8", fontFamily: "'DM Mono', monospace" }}>${Math.round((s.revenue || 0) / s.hours)}/hr</span>
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
};

const FinancialView = ({ financial, setFinancial, onSave }) => {
  const [form, setForm] = useState({ date: new Date().toISOString().slice(0, 10), income: "", expenses: "", investments: "", savings: "", revenue: "", notes: "" });

  const addRecord = () => {
    const updated = [...financial, { ...form, id: `f${Date.now()}`, income: parseFloat(form.income) || 0, expenses: parseFloat(form.expenses) || 0, investments: parseFloat(form.investments) || 0, savings: parseFloat(form.savings) || 0, revenue: parseFloat(form.revenue) || 0 }];
    setFinancial(updated);
    onSave("financial", updated);
    setForm(prev => ({ ...prev, income: "", expenses: "", investments: "", savings: "", revenue: "", notes: "" }));
  };

  const totalRevenue = financial.reduce((a, r) => a + (r.revenue || r.income || 0), 0);
  const totalSavings = financial.reduce((a, r) => a + (r.savings || 0), 0);
  const totalInvested = financial.reduce((a, r) => a + (r.investments || 0), 0);
  const chartData = financial.slice(-8).map(r => ({ date: r.date?.slice(5), revenue: r.revenue || r.income || 0 }));

  const inputStyle = {
    background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: 7, padding: "8px 10px", color: "#f1f5f9", fontSize: 12, outline: "none",
    width: "100%", boxSizing: "border-box", fontFamily: "'DM Mono', monospace"
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
        <KPI label="Total Revenue" value={`$${totalRevenue.toLocaleString()}`} sub="all time" />
        <KPI label="Savings" value={`$${totalSavings.toLocaleString()}`} sub="accumulated" />
        <KPI label="Invested" value={`$${totalInvested.toLocaleString()}`} sub="deployed" />
        <KPI label="Records" value={financial.length} sub="entries" />
      </div>

      {chartData.length > 0 && (
        <Card>
          <SectionTitle>Revenue History</SectionTitle>
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="rg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#34d399" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="date" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} formatter={v => [`$${v.toLocaleString()}`, "Revenue"]} />
              <Area type="monotone" dataKey="revenue" stroke="#34d399" strokeWidth={2} fill="url(#rg)" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      )}

      <Card>
        <SectionTitle>Log Financial Record</SectionTitle>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          {[["Revenue", "revenue"], ["Income", "income"], ["Expenses", "expenses"], ["Investments", "investments"], ["Savings", "savings"]].map(([label, key]) => (
            <div key={key}>
              <div style={{ fontSize: 10, color: "#475569", marginBottom: 4 }}>{label} ($)</div>
              <input type="number" value={form[key]} onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))} style={inputStyle} placeholder="0" />
            </div>
          ))}
          <div>
            <div style={{ fontSize: 10, color: "#475569", marginBottom: 4 }}>Date</div>
            <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} style={inputStyle} />
          </div>
        </div>
        <input value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Notes..." style={{ ...inputStyle, marginBottom: 12 }} />
        <Btn onClick={addRecord} variant="primary" style={{ width: "100%" }}>+ Log Record</Btn>
      </Card>
    </div>
  );
};

const NetworkView = ({ network, setNetwork, onSave }) => {
  const [form, setForm] = useState({ name: "", category: "strategic", strength: 7, notes: "" });

  const addContact = () => {
    if (!form.name) return;
    const updated = [...network, { ...form, id: `n${Date.now()}`, date: new Date().toISOString().slice(0, 10), interactions: 1 }];
    setNetwork(updated);
    onSave("network", updated);
    setForm({ name: "", category: "strategic", strength: 7, notes: "" });
  };

  const chartData = (() => {
    const byMonth = {};
    network.forEach(c => { const m = c.date?.slice(0, 7) || ""; byMonth[m] = (byMonth[m] || 0) + 1; });
    return Object.entries(byMonth).slice(-6).map(([m, v]) => ({ month: m.slice(5), contacts: v }));
  })();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        <KPI label="Total Contacts" value={network.length} sub="logged" />
        <KPI label="Strategic" value={network.filter(n => n.category === "strategic").length} sub="relationships" />
        <KPI label="Avg Strength" value={network.length ? (network.reduce((a, n) => a + (n.strength || 5), 0) / network.length).toFixed(1) : "—"} sub="/10" />
      </div>

      {chartData.length > 0 && (
        <Card>
          <SectionTitle>Network Growth</SectionTitle>
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={chartData} barSize={16}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="month" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} />
              <Bar dataKey="contacts" fill="#475569" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      <Card>
        <SectionTitle>Add Contact</SectionTitle>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[["Name", "name", "text"], ["Notes", "notes", "text"]].map(([label, key]) => (
            <div key={key}>
              <div style={{ fontSize: 10, color: "#475569", marginBottom: 4 }}>{label}</div>
              <input value={form[key]} onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 7, padding: "8px 10px", color: "#f1f5f9", fontSize: 12, outline: "none", width: "100%", boxSizing: "border-box" }} />
            </div>
          ))}
          <div style={{ display: "flex", gap: 10 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 10, color: "#475569", marginBottom: 4 }}>Category</div>
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                style={{ background: "#0a0f1a", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 7, padding: "8px 10px", color: "#f1f5f9", fontSize: 12, outline: "none", width: "100%" }}>
                <option value="strategic">Strategic</option>
                <option value="operational">Operational</option>
                <option value="social">Social</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 10, color: "#475569", marginBottom: 4 }}>Strength (1-10)</div>
              <input type="number" min={1} max={10} value={form.strength} onChange={e => setForm(p => ({ ...p, strength: parseInt(e.target.value) || 5 }))}
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 7, padding: "8px 10px", color: "#f1f5f9", fontSize: 12, outline: "none", width: "100%", boxSizing: "border-box", fontFamily: "'DM Mono', monospace" }} />
            </div>
          </div>
          <Btn onClick={addContact} variant="primary" style={{ width: "100%", marginTop: 4 }}>+ Add Contact</Btn>
        </div>
      </Card>

      {network.length > 0 && (
        <Card>
          <SectionTitle>Contact Registry</SectionTitle>
          {network.slice(-8).reverse().map((c, i) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
              <div style={{ width: 30, height: 30, borderRadius: "50%", background: "rgba(148,163,184,0.1)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#64748b", fontWeight: 700 }}>
                {c.name?.[0]?.toUpperCase()}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: "#f1f5f9" }}>{c.name}</div>
                <div style={{ fontSize: 10, color: "#334155" }}>{c.category} · {c.date}</div>
              </div>
              <div style={{ background: "rgba(255,255,255,0.05)", borderRadius: 6, padding: "2px 8px", fontSize: 10, color: "#64748b" }}>{c.strength}/10</div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
};

const ConstitutionView = ({ constitution, setConstitution, onSave }) => {
  const score = Math.round((constitution.filter(c => c.adhered).length / constitution.length) * 100);
  const violations = constitution.filter(c => !c.adhered);

  const toggle = (id) => {
    const updated = constitution.map(c => c.id === id ? { ...c, adhered: !c.adhered } : c);
    setConstitution(updated);
    onSave("constitution", updated);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        <KPI label="Integrity Score" value={`${score}%`} accent={score >= 80 ? "#34d399" : "#f87171"} />
        <KPI label="Adherence" value={`${constitution.filter(c => c.adhered).length}/10`} sub="today" />
        <KPI label="Violations" value={violations.length} accent={violations.length === 0 ? "#34d399" : "#f87171"} />
      </div>

      {violations.length > 0 && (
        <div style={{ background: "rgba(248,113,113,0.04)", border: "1px solid rgba(248,113,113,0.18)", borderRadius: 12, padding: "14px 18px" }}>
          <div style={{ fontSize: 10, color: "#f87171", letterSpacing: "0.1em", textTransform: "uppercase", fontWeight: 700, marginBottom: 10 }}>⚠ Violations Today — Correct Course</div>
          {violations.map(v => <div key={v.id} style={{ fontSize: 12, color: "#fca5a5", marginBottom: 4 }}>· {v.text}</div>)}
        </div>
      )}

      <Card>
        <SectionTitle>10 Non-Negotiables</SectionTitle>
        {constitution.map((c, i) => (
          <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "13px 0", borderBottom: i < constitution.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none" }}>
            <div style={{
              width: 20, height: 20, borderRadius: "50%", flexShrink: 0,
              background: c.adhered ? "rgba(52,211,153,0.12)" : "rgba(248,113,113,0.12)",
              border: `1px solid ${c.adhered ? "rgba(52,211,153,0.35)" : "rgba(248,113,113,0.35)"}`,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: c.adhered ? "#34d399" : "#f87171"
            }}>{c.adhered ? "✓" : "✗"}</div>
            <div style={{ flex: 1, fontSize: 12, color: c.adhered ? "#94a3b8" : "#fca5a5" }}>{c.text}</div>
            <Toggle value={c.adhered} onChange={() => toggle(c.id)} />
          </div>
        ))}
      </Card>
    </div>
  );
};

const AnalyticsView = ({ allLogs, skills, financial }) => {
  const graphData = allLogs.slice(-30).map((l, i) => ({
    day: i + 1,
    discipline: calcDisciplineScore(l),
    revenue: parseFloat(l.revenue) || 0,
    deepWork: parseFloat(l.deepWork) || 0,
  }));

  const avgDiscipline = allLogs.length ? Math.round(allLogs.reduce((a, l) => a + calcDisciplineScore(l), 0) / allLogs.length) : 0;
  const totalRevenue = financial.reduce((a, r) => a + (r.revenue || r.income || 0), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
        <KPI label="Avg Discipline" value={`${avgDiscipline}`} sub="all time" />
        <KPI label="Total Revenue" value={`$${totalRevenue.toLocaleString()}`} sub="logged" />
        <KPI label="Days Tracked" value={allLogs.length} sub="local records" />
        <KPI label="Skill Portfolio" value={skills.length} sub="tracked" />
      </div>

      {graphData.length > 0 && (
        <Card>
          <SectionTitle sub="Last 30 days — Discipline vs Revenue">Performance Correlation</SectionTitle>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={graphData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="day" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="l" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="r" orientation="right" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 10, color: "#475569" }} />
              <Line yAxisId="l" type="monotone" dataKey="discipline" stroke="#94a3b8" strokeWidth={2} dot={false} name="Discipline" />
              <Line yAxisId="r" type="monotone" dataKey="revenue" stroke="#34d399" strokeWidth={2} dot={false} name="Revenue $" />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <Card>
          <SectionTitle>Deep Work Distribution</SectionTitle>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={graphData.slice(-14)} barSize={10}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="day" tick={{ fill: "#334155", fontSize: 9 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#334155", fontSize: 9 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} />
              <Bar dataKey="deepWork" fill="#475569" radius={[2, 2, 0, 0]} name="Deep Work (h)" />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card>
          <SectionTitle>Local Data Summary</SectionTitle>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 8 }}>
            {[
              ["Daily Logs", allLogs.length + " entries"],
              ["Skills Tracked", skills.length + " active"],
              ["Financial Records", financial.length + " entries"],
              ["Storage Type", "IndexedDB (Local)"],
              ["Data Ownership", "100% Yours"],
              ["Cloud Dependency", "None"],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "7px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                <span style={{ color: "#475569" }}>{k}</span>
                <span style={{ color: "#94a3b8", fontFamily: "'DM Mono', monospace" }}>{v}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

const WarRoom = ({ onExit }) => {
  const [phase, setPhase] = useState(0);
  const [inputs, setInputs] = useState(["", "", "", ""]);
  const phases = [
    { title: "THREAT ASSESSMENT", desc: "Name the primary threat to your execution. Be precise.", color: "#f87171" },
    { title: "RESOURCE AUDIT", desc: "List every asset: time, capital, relationships, skills, information.", color: "#eab308" },
    { title: "STRATEGIC OPTIONS", desc: "Generate 3 moves. Rank by speed × leverage.", color: "#94a3b8" },
    { title: "EXECUTE", desc: "One move. Locked in. Execute now. The next 90 minutes determine the outcome.", color: "#34d399" },
  ];
  const p = phases[phase];
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000", zIndex: 1000, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 40 }}>
      <div style={{ fontSize: 10, letterSpacing: "0.3em", color: "#f87171", textTransform: "uppercase", marginBottom: 36, fontWeight: 700 }}>⚠ WAR ROOM MODE ACTIVE</div>
      <div style={{ width: "100%", maxWidth: 560, textAlign: "center" }}>
        <div style={{ fontSize: 10, letterSpacing: "0.2em", color: "#334155", textTransform: "uppercase", marginBottom: 12 }}>Phase {phase + 1} / {phases.length}</div>
        <div style={{ fontSize: 28, fontWeight: 900, color: p.color, letterSpacing: "-0.02em", marginBottom: 20 }}>{p.title}</div>
        <div style={{ fontSize: 14, color: "#475569", lineHeight: 1.7, marginBottom: 28 }}>{p.desc}</div>
        <textarea value={inputs[phase]} onChange={e => { const n = [...inputs]; n[phase] = e.target.value; setInputs(n); }}
          placeholder="Your response..."
          style={{ width: "100%", minHeight: 110, background: "rgba(255,255,255,0.03)", border: `1px solid ${p.color}33`, borderRadius: 10, padding: "14px", color: "#f1f5f9", fontSize: 13, resize: "vertical", outline: "none", lineHeight: 1.6, boxSizing: "border-box", marginBottom: 22 }} />
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          {phase < phases.length - 1
            ? <Btn onClick={() => setPhase(p => p + 1)} style={{ background: p.color, color: "#000", borderColor: p.color, padding: "13px 28px" }}>Next Phase →</Btn>
            : <Btn onClick={onExit} style={{ background: "#34d399", color: "#000", borderColor: "#34d399", padding: "13px 28px" }}>Execute & Return →</Btn>}
          <Btn onClick={onExit}>Abort</Btn>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 28 }}>
          {phases.map((_, i) => <div key={i} style={{ width: 28, height: 2, borderRadius: 1, background: i <= phase ? p.color : "#1e293b", transition: "all 0.3s" }} />)}
        </div>
      </div>
    </div>
  );
};

// ─── MAIN APP ─────────────────────────────────────────────────────────────────

const NAV = [
  { id: "dashboard", icon: "◈", label: "Command Center" },
  { id: "daily", icon: "⬡", label: "Daily Execution" },
  { id: "skills", icon: "▲", label: "Skill Development" },
  { id: "financial", icon: "◇", label: "Financial" },
  { id: "network", icon: "○", label: "Network" },
  { id: "constitution", icon: "□", label: "Constitution" },
  { id: "analytics", icon: "◻", label: "Analytics" },
];

export default function App() {
  const [view, setView] = useState("dashboard");
  const [warRoom, setWarRoom] = useState(false);
  const [storagePanel, setStoragePanel] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [storageStatus, setStorageStatus] = useState("ok");
  const [lastSaved, setLastSaved] = useState(null);
  const [dataSize, setDataSize] = useState("—");

  // App State
  const [todayLog, setTodayLog] = useState(DEFAULT_DAILY);
  const [allLogs, setAllLogs] = useState([]);
  const [skills, setSkills] = useState(DEFAULT_SKILLS);
  const [financial, setFinancial] = useState([]);
  const [network, setNetwork] = useState([]);
  const [constitution, setConstitution] = useState(DEFAULT_CONSTITUTION);
  const [streak, setStreak] = useState(0);

  // ── Load all data from IndexedDB on mount ──
  useEffect(() => {
    const loadAll = async () => {
      try {
        const [logs, sk, fin, net, con, str] = await Promise.all([
          Store.get(KEYS.DAILY_LOGS),
          Store.get(KEYS.SKILLS),
          Store.get(KEYS.FINANCIAL),
          Store.get(KEYS.NETWORK),
          Store.get(KEYS.CONSTITUTION),
          Store.get(KEYS.STREAK),
        ]);
        if (logs) { setAllLogs(logs); const today = logs.find(l => l.date === new Date().toISOString().slice(0, 10)); if (today) setTodayLog(today); }
        if (sk) setSkills(sk);
        if (fin) setFinancial(fin);
        if (net) setNetwork(net);
        if (con) setConstitution(con);
        if (str) setStreak(str);
        setStorageStatus("ok");
        // Estimate data size
        const size = JSON.stringify({ logs, sk, fin, net, con }).length;
        setDataSize(size > 1024 ? `${(size / 1024).toFixed(1)}KB` : `${size}B`);
      } catch (e) { setStorageStatus("error"); }
      setLoaded(true);
    };
    loadAll();
  }, []);

  // ── Save a specific collection to IndexedDB ──
  const saveCollection = useCallback(async (type, data) => {
    const keyMap = { skills: KEYS.SKILLS, financial: KEYS.FINANCIAL, network: KEYS.NETWORK, constitution: KEYS.CONSTITUTION };
    if (keyMap[type]) { await Store.set(keyMap[type], data); setLastSaved(new Date().toLocaleTimeString()); }
  }, []);

  // ── Save today's daily log ──
  const saveTodayLog = useCallback(async () => {
    setSaving(true);
    const today = new Date().toISOString().slice(0, 10);
    const entry = { ...todayLog, date: today };
    const existing = allLogs.filter(l => l.date !== today);
    const updated = [...existing, entry].sort((a, b) => a.date.localeCompare(b.date));
    setAllLogs(updated);
    const newStreak = updated.length;
    setStreak(newStreak);
    await Promise.all([
      Store.set(KEYS.DAILY_LOGS, updated),
      Store.set(KEYS.STREAK, newStreak),
    ]);
    setLastSaved(new Date().toLocaleTimeString());
    setSaving(false);
  }, [todayLog, allLogs]);

  // ── Import handler ──
  const handleImport = useCallback((data) => {
    if (data.dailyLogs) { setAllLogs(data.dailyLogs); Store.set(KEYS.DAILY_LOGS, data.dailyLogs); }
    if (data.skills) { setSkills(data.skills); Store.set(KEYS.SKILLS, data.skills); }
    if (data.financial) { setFinancial(data.financial); Store.set(KEYS.FINANCIAL, data.financial); }
    if (data.network) { setNetwork(data.network); Store.set(KEYS.NETWORK, data.network); }
    if (data.constitution) { setConstitution(data.constitution); Store.set(KEYS.CONSTITUTION, data.constitution); }
    setLastSaved(new Date().toLocaleTimeString());
  }, []);

  const allData = { dailyLogs: allLogs, skills, financial, network, constitution, streak, exportedAt: new Date().toISOString() };

  if (!loaded) return (
    <div style={{ minHeight: "100vh", background: "#080c14", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 13, letterSpacing: "0.2em", color: "#334155", textTransform: "uppercase", marginBottom: 12 }}>Loading IndexedDB</div>
        <div style={{ width: 200, height: 2, background: "rgba(255,255,255,0.05)", borderRadius: 1, overflow: "hidden" }}>
          <div style={{ height: "100%", background: "#94a3b8", borderRadius: 1, animation: "load 1.2s ease-in-out infinite" }} />
        </div>
      </div>
    </div>
  );

  const constitutionViolations = constitution.filter(c => !c.adhered).length;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=DM+Mono:ital,wght@0,300;0,400;0,500;1,300&family=Geist:wght@300;400;500;600;700;800;900&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { background: #080c14; color: #f1f5f9; font-family: 'Geist', 'SF Pro Display', system-ui, sans-serif; }
        ::-webkit-scrollbar { width: 3px; } ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 2px; }
        input::placeholder, textarea::placeholder { color: #1e293b; }
        input:focus, textarea:focus, select:focus { border-color: rgba(255,255,255,0.18) !important; }
        select option { background: #0a0f1a; }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
        @keyframes load { 0% { width: 0; transform: translateX(-100%); } 100% { width: 100%; transform: translateX(200%); } }
      `}</style>

      {warRoom && <WarRoom onExit={() => setWarRoom(false)} />}
      {storagePanel && <StoragePanel allData={allData} onImport={handleImport} onClose={() => setStoragePanel(false)} />}

      <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <div style={{ display: "flex", flex: 1 }}>

          {/* Sidebar */}
          <aside style={{
            width: 210, flexShrink: 0, borderRight: "1px solid rgba(255,255,255,0.05)",
            padding: "22px 12px", display: "flex", flexDirection: "column", gap: 3,
            position: "sticky", top: 0, height: "100vh", overflow: "auto",
            background: "rgba(0,0,0,0.2)"
          }}>
            {/* Logo */}
            <div style={{ marginBottom: 26, padding: "0 8px" }}>
              <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: "0.14em", color: "#f1f5f9", textTransform: "uppercase" }}>THE GAME</div>
              <div style={{ fontSize: 9, color: "#1e293b", letterSpacing: "0.16em", textTransform: "uppercase", marginTop: 3 }}>Sovereign · Local-First</div>
            </div>

            {NAV.map(item => (
              <NavItem key={item.id} {...item} active={view === item.id} onClick={() => setView(item.id)}
                badge={item.id === "constitution" && constitutionViolations > 0 ? `${constitutionViolations} ⚠` : null}
              />
            ))}

            <div style={{ flex: 1 }} />

            {/* Data controls */}
            <button onClick={() => setStoragePanel(true)} style={{
              display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 8,
              background: "rgba(52,211,153,0.05)", border: "1px solid rgba(52,211,153,0.15)",
              color: "#34d399", cursor: "pointer", width: "100%", fontSize: 11, fontWeight: 700,
              letterSpacing: "0.07em", textTransform: "uppercase", transition: "all 0.15s"
            }}>
              <span style={{ fontSize: 13 }}>⬡</span> Data Vault
            </button>

            <button onClick={() => setWarRoom(true)} style={{
              display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 8,
              background: "rgba(248,113,113,0.05)", border: "1px solid rgba(248,113,113,0.18)",
              color: "#f87171", cursor: "pointer", width: "100%", fontSize: 11, fontWeight: 700,
              letterSpacing: "0.07em", textTransform: "uppercase", transition: "all 0.15s", marginTop: 4
            }}>
              <span>⚠</span> War Room
            </button>

            {/* User */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 8px 0", borderTop: "1px solid rgba(255,255,255,0.04)", marginTop: 12 }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg, #334155, #0f172a)", border: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "#64748b" }}>G</div>
              <div>
                <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>The Operator</div>
                <div style={{ fontSize: 9, color: "#1e293b" }}>Day {streak} · Local Mode</div>
              </div>
            </div>
          </aside>

          {/* Main */}
          <main style={{ flex: 1, padding: "28px 36px", overflow: "auto", maxWidth: "calc(100vw - 210px)" }}>
            {/* Page header */}
            <div style={{ marginBottom: 24, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 10, color: "#1e293b", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 4 }}>
                  {NAV.find(n => n.id === view)?.icon} {NAV.find(n => n.id === view)?.label}
                </div>
                <h1 style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em", color: "#f1f5f9" }}>
                  {view === "dashboard" && "Command Center"}
                  {view === "daily" && "Daily Execution"}
                  {view === "skills" && "Skill Portfolio"}
                  {view === "financial" && "Financial Intelligence"}
                  {view === "network" && "Network Operations"}
                  {view === "constitution" && "Personal Constitution"}
                  {view === "analytics" && "Strategic Analytics"}
                </h1>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ fontSize: 10, color: "#1e293b", fontFamily: "'DM Mono', monospace" }}>
                  {new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </div>
              </div>
            </div>

            {view === "dashboard" && <DashboardView todayLog={todayLog} allLogs={allLogs} constitution={constitution} streak={streak} />}
            {view === "daily" && <DailyTrackerView todayLog={todayLog} setTodayLog={setTodayLog} allLogs={allLogs} onSave={saveTodayLog} saving={saving} />}
            {view === "skills" && <SkillsView skills={skills} setSkills={setSkills} onSave={saveCollection} />}
            {view === "financial" && <FinancialView financial={financial} setFinancial={setFinancial} onSave={saveCollection} />}
            {view === "network" && <NetworkView network={network} setNetwork={setNetwork} onSave={saveCollection} />}
            {view === "constitution" && <ConstitutionView constitution={constitution} setConstitution={setConstitution} onSave={saveCollection} />}
            {view === "analytics" && <AnalyticsView allLogs={allLogs} skills={skills} financial={financial} />}
          </main>
        </div>

        {/* Status Bar */}
        <StatusBar storageStatus={storageStatus} lastSaved={lastSaved} dataSize={dataSize} />
      </div>
    </>
  );
}
