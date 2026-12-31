import "dotenv/config";
import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Server } from "socket.io";
import { agents } from "./agents.js";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const tasks = [];
const messages = [];
const frontendDir = join(dirname(fileURLToPath(import.meta.url)), "../frontend");
let providerKeys = { gemini: "", anthropic: "" };
let ownerSession = "";
let configured = false;

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(frontendDir));

function ownerOnly(req, res, next) {
  if (!configured || !ownerSession) return res.status(428).json({ error: "Complete first-time AI setup." });
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(supplied);
  const b = Buffer.from(ownerSession);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: "Owner session is invalid. Complete setup again." });
  next();
}

async function verifyGemini(key) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text: "Reply with exactly NETHEREX_OK" }] }] }),
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Gemini key verification failed (" + response.status + ").");
  return true;
}
async function verifyClaude(key) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21" },
    body: JSON.stringify({ model: "claude-haiku-4-5-20251001", max_tokens: 20, messages: [{ role: "user", content: "Reply with exactly NETHEREX_OK" }] }),
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Claude key verification failed (" + response.status + ").");
  return true;
}

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "NETHEREX AI HQ", configured }));
app.get("/api/setup/status", (_req, res) => res.json({ configured }));
app.post("/api/setup", async (req, res) => {
  if (configured) return res.status(409).json({ error: "This server is already configured. Restart/redeploy to run setup again." });
  const gemini = String(req.body?.geminiKey || "").trim();
  const anthropic = String(req.body?.claudeKey || "").trim();
  if (!gemini && !anthropic) return res.status(400).json({ error: "Enter at least one Gemini or Claude API key." });
  try {
    if (gemini) await verifyGemini(gemini);
    if (anthropic) await verifyClaude(anthropic);
    providerKeys = { gemini, anthropic };
    ownerSession = randomUUID() + randomUUID();
    configured = true;
    res.json({ ok: true, token: ownerSession, checks: { gemini: Boolean(gemini), claude: Boolean(anthropic) } });
  } catch (error) {
    res.status(400).json({ error: error.message || "Could not verify API key." });
  }
});

app.get("/api/overview", ownerOnly, (_req, res) => res.json({
  agents, tasks, messages,
  providers: { gemini: Boolean(providerKeys.gemini), claude: Boolean(providerKeys.anthropic) }
}));
app.get("/api/tasks", ownerOnly, (_req, res) => res.json({ tasks }));
app.post("/api/tasks", ownerOnly, (req, res) => {
  const title = String(req.body?.title || "").trim().slice(0, 500);
  if (!title) return res.status(400).json({ error: "Task title is required." });
  const task = { id: randomUUID(), title, status: "queued", createdAt: new Date().toISOString() };
  tasks.unshift(task);
  if (tasks.length > 100) tasks.length = 100;
  io.emit("task:created", task);
  res.status(201).json(task);
});

app.post("/api/agents/run", ownerOnly, async (req, res) => {
  const agentId = String(req.body?.agentId || "analysis");
  const prompt = String(req.body?.prompt || "").trim().slice(0, 8000);
  const provider = String(req.body?.provider || (providerKeys.gemini ? "gemini" : "claude"));
  const agent = agents.find(item => item.id === agentId);
  if (!agent) return res.status(400).json({ error: "Unknown agent." });
  if (!prompt) return res.status(400).json({ error: "Enter a task for the agent." });
  const system = "You are " + agent.name + ", a specialist agent in NETHEREX AI HQ. Your role: " + agent.role + ". Be honest about limitations. Do not claim external actions unless tools performed them. Give a practical response.";
  try {
    let output = "";
    if (provider === "gemini" && providerKeys.gemini) {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": providerKeys.gemini },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ parts: [{ text: prompt }] }] }),
        signal: AbortSignal.timeout(60000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || "Gemini request failed.");
      output = data.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "No text response.";
    } else if (provider === "claude" && providerKeys.anthropic) {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": providerKeys.anthropic, "anthropic-version": "2026-10-21" },
        body: JSON.stringify({ model: "claude-haiku-4-5-20251001", max_tokens: 1500, system, messages: [{ role: "user", content: prompt }] }),
        signal: AbortSignal.timeout(60000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || "Claude request failed.");
      output = data.content?.filter(item => item.type === "text").map(item => item.text).join("\n") || "No text response.";
    } else {
      return res.status(400).json({ error: "That provider is not configured. Select a connected provider." });
    }
    const message = { id: randomUUID(), agentId, agentName: agent.name, provider, text: output, createdAt: new Date().toISOString() };
    messages.push(message);
    if (messages.length > 100) messages.shift();
    io.emit("agent:reply", message);
    res.json({ ok: true, message });
  } catch (error) {
    res.status(502).json({ error: error.message || "Agent request failed." });
  }
});

io.on("connection", socket => socket.emit("hq:connected", { at: new Date().toISOString() }));
const port = Number(process.env.PORT || 10000);
httpServer.listen(port, "0.0.0.0", () => console.log("NETHEREX AI HQ listening on :" + port));
