import "dotenv/config";
import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { randomUUID, timingSafeEqual, createHash } from "node:crypto";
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
let providerModels = { gemini: "", anthropic: "" };
let ownerSession = "";
let configured = false;
let credentialFingerprint = "";

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(frontendDir));


function chooseAgent(text) {
  const value = String(text || "").toLowerCase();
  const rules = [
    ["editor", /video|edit|ভিডিও|এডিট|কাট|সিন|ক্লিপ|সাবটাইটেল|subtitle/],
    ["thumbnail", /thumbnail|thumb|থাম্বনেইল|কভার|cover image/],
    ["publisher", /publish|upload|post|পাবলিশ|আপলোড|পোস্ট|ইউটিউব|youtube|facebook|instagram|tiktok/],
    ["coding", /code|coding|website|web site|bug|program|plugin|কোড|ওয়েবসাইট|ওয়েবসাইট|বাগ|প্রোগ্রাম|প্লাগইন/],
    ["analysis", /analy|research|report|plan|strategy|বিশ্লেষণ|রিসার্চ|রিপোর্ট|পরিকল্পনা|প্ল্যান/]
  ];
  for (const [id, pattern] of rules) if (pattern.test(value)) return id;
  return "analysis";
}

function ownerOnly(req, res, next) {
  if (!configured || !ownerSession) return res.status(428).json({ error: "Complete first-time AI setup." });
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(supplied), b = Buffer.from(ownerSession);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: "Owner session is invalid. Refresh and set up again." });
  next();
}

async function discoverGeminiModel(key) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", {
    headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Gemini API key could not list available models (" + response.status + ").");
  const candidates = (data.models || []).filter(model =>
    (model.supportedGenerationMethods || []).includes("generateContent") &&
    /gemini/i.test(model.name || "") &&
    !/embedding|image|audio|tts|transcri|robotics|veo/i.test(model.name || "")
  );
  if (!candidates.length) throw new Error("This Gemini API key has no available text-generation model.");
  const score = name => {
    const n = name.toLowerCase();
    return (/(flash)/.test(n) ? 100 : 0) + (/(latest)/.test(n) ? 20 : 0) - (/(experimental|preview)/.test(n) ? 30 : 0);
  };
  candidates.sort((a,b) => score(b.name) - score(a.name) || b.name.localeCompare(a.name, undefined, { numeric: true }));
  return candidates[0].name.replace(/^models\//, "");
}

async function discoverClaudeModel(key) {
  const response = await fetch("https://api.anthropic.com/v1/models?limit=100", {
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Claude API key could not list available models (" + response.status + ").");
  const models = (data.data || []).filter(model => model.id && /claude/i.test(model.id));
  if (!models.length) throw new Error("No Claude model is available for this API key.");
  models.sort((a,b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  return models[0].id;
}

async function callGemini(key, model, system, prompt) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ parts: [{ text: prompt }] }] }),
    signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Gemini request failed (" + response.status + ").");
  return data.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "No text response.";
}

async function callClaude(key, model, system, prompt) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 1800, system, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Claude request failed (" + response.status + ").");
  return data.content?.filter(item => item.type === "text").map(item => item.text).join("\n") || "No text response.";
}

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "NETHEREX AI HQ", configured }));
app.get("/api/setup/status", (_req, res) => res.json({ configured }));
app.post("/api/setup", async (req, res) => {
  const gemini = String(req.body?.geminiKey || "").trim();
  const anthropic = String(req.body?.claudeKey || "").trim();
  if (!gemini && !anthropic) return res.status(400).json({ error: "Enter at least one API key." });
  const fingerprint = createHash("sha256").update(gemini + "\\0" + anthropic).digest("hex");
  if (configured && credentialFingerprint && fingerprint !== credentialFingerprint) return res.status(409).json({ error: "HQ is already connected with a different key. Only the original saved key can restore this session." });
  try {
    const detected = { gemini: "", anthropic: "" };
    if (gemini) {
      detected.gemini = await discoverGeminiModel(gemini);
      await callGemini(gemini, detected.gemini, "You are a connection test.", "Reply only NETHEREX_OK");
    }
    if (anthropic) {
      detected.anthropic = await discoverClaudeModel(anthropic);
      await callClaude(anthropic, detected.anthropic, "You are a connection test.", "Reply only NETHEREX_OK");
    }
    providerKeys = { gemini, anthropic };
    providerModels = detected;
    credentialFingerprint = fingerprint;
    ownerSession = randomUUID() + randomUUID();
    configured = true;
    res.json({ ok: true, token: ownerSession, models: { gemini: detected.gemini || null, claude: detected.anthropic || null } });
  } catch (error) {
    res.status(400).json({ error: error.message || "API key verification failed." });
  }
});

app.get("/api/overview", ownerOnly, (_req, res) => res.json({
  agents, tasks, messages,
  providers: { gemini: Boolean(providerKeys.gemini), claude: Boolean(providerKeys.anthropic) },
  models: { gemini: providerModels.gemini || null, claude: providerModels.anthropic || null }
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
    const model = provider === "gemini" ? providerModels.gemini : providerModels.anthropic;
    if (!model || !providerKeys[provider === "gemini" ? "gemini" : "anthropic"]) return res.status(400).json({ error: "That AI provider is not connected." });
    const output = provider === "gemini"
      ? await callGemini(providerKeys.gemini, model, system, prompt)
      : provider === "claude"
        ? await callClaude(providerKeys.anthropic, model, system, prompt)
        : null;
    if (output === null) return res.status(400).json({ error: "Unsupported AI provider." });
    const message = { id: randomUUID(), agentId, agentName: agent.name, provider, model, text: output, createdAt: new Date().toISOString() };
    messages.push(message);
    if (messages.length > 100) messages.shift();
    io.emit("agent:reply", message);
    res.json({ ok: true, message });
  } catch (error) {
    res.status(502).json({ error: error.message || "Agent request failed." });
  }
});


app.post("/api/voice/command", ownerOnly, async (req, res) => {
  const prompt = String(req.body?.text || "").trim().slice(0, 8000);
  if (!prompt) return res.status(400).json({ error: "I did not catch a command. Please speak again." });
  const agentId = chooseAgent(prompt);
  const agent = agents.find(item => item.id === agentId);
  const provider = providerKeys.gemini ? "gemini" : "claude";
  const model = provider === "gemini" ? providerModels.gemini : providerModels.anthropic;
  const task = { id: randomUUID(), title: prompt, agentId, status: "running", createdAt: new Date().toISOString() };
  tasks.unshift(task);
  if (tasks.length > 100) tasks.length = 100;
  io.emit("task:created", task);
  const system = "You are " + agent.name + " in NETHEREX AI HQ. Role: " + agent.role + ". You are speaking directly to the owner. Understand Bengali and English. Reply naturally in the same language as the owner, concise but expert. The owner expects a capable agent team, not generic chatbot filler. If a request requires tools or external access that are not connected, say so clearly and give the next concrete step. Never claim to have edited files, published content, controlled apps, or completed external work unless an available tool actually did it. For a task you can perform through reasoning, do it now instead of merely asking how to help.";
  try {
    const output = provider === "gemini"
      ? await callGemini(providerKeys.gemini, model, system, prompt)
      : await callClaude(providerKeys.anthropic, model, system, prompt);
    const message = { id: randomUUID(), agentId, agentName: agent.name, provider, model, text: output, createdAt: new Date().toISOString() };
    task.status = "completed";
    messages.push(message);
    if (messages.length > 100) messages.shift();
    io.emit("agent:reply", message);
    res.json({ ok: true, message, task });
  } catch (error) { task.status = "failed"; io.emit("task:created", task); res.status(502).json({ error: error.message || "Voice command failed." }); }
});

io.on("connection", socket => socket.emit("hq:connected", { at: new Date().toISOString() }));
const port = Number(process.env.PORT || 10000);
httpServer.listen(port, "0.0.0.0", () => console.log("NETHEREX AI HQ listening on :" + port));
