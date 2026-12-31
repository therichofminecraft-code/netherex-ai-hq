import "dotenv/config";
import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { agents } from "./agents.js";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const tasks = [];
const messages = [];

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(new URL("../frontend", import.meta.url).pathname));

function ownerOnly(req, res, next) {
  const expected = process.env.OWNER_TOKEN;
  if (!expected) return res.status(503).json({ error: "OWNER_TOKEN is not configured" });
  if (req.headers.authorization !== `Bearer ${expected}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "NETHEREX AI HQ" }));
app.get("/api/overview", ownerOnly, (_req, res) => res.json({ agents, tasks, messages }));
app.post("/api/tasks", ownerOnly, (req, res) => {
  const title = String(req.body?.title || "").trim();
  if (!title) return res.status(400).json({ error: "Task title is required" });
  const task = { id: crypto.randomUUID(), title, status: "queued", createdAt: new Date().toISOString() };
  tasks.unshift(task);
  io.emit("task:created", task);
  res.status(201).json(task);
});
app.post("/api/messages", ownerOnly, (req, res) => {
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Message is required" });
  const message = { id: crypto.randomUUID(), text, createdAt: new Date().toISOString() };
  messages.push(message);
  io.emit("message:new", message);
  res.status(201).json(message);
});
io.on("connection", socket => socket.emit("hq:connected", { at: new Date().toISOString() }));

const port = Number(process.env.PORT || 3000);
httpServer.listen(port, () => console.log(`NETHEREX AI HQ listening on :${port}`));
