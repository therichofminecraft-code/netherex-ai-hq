import "dotenv/config";
import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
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

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(frontendDir));

function ownerOnly(req, res, next) {
  const expected = process.env.OWNER_TOKEN;
  if (!expected) return res.status(503).json({ error: "Owner access is not configured. Set OWNER_TOKEN in Render environment variables." });
  if (req.headers.authorization !== `Bearer ${expected}`) {
    return res.status(401).json({ error: "Invalid owner token." });
  }
  next();
}

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "NETHEREX AI HQ" }));
app.get("/api/overview", ownerOnly, (_req, res) => res.json({ agents, tasks, messages }));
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

app.post("/api/messages", ownerOnly, (req, res) => {
  const body = String(req.body?.text || "").trim().slice(0, 1000);
  if (!body) return res.status(400).json({ error: "Message is required." });
  const message = { id: randomUUID(), text: body, createdAt: new Date().toISOString() };
  messages.push(message);
  if (messages.length > 100) messages.shift();
  io.emit("message:new", message);
  res.status(201).json(message);
});

io.on("connection", socket => socket.emit("hq:connected", { at: new Date().toISOString() }));

const port = Number(process.env.PORT || 10000);
httpServer.listen(port, "0.0.0.0", () => console.log(`NETHEREX AI HQ listening on :${port}`));
