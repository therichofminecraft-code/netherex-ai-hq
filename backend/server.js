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
  const named = agents.find(agent => value.includes(agent.nickname.toLowerCase()) || value.includes(agent.name.toLowerCase()));
  if (named) return named.id;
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
  if (!configured || !ownerSession) return res.status(428).json({ error: "Your AI connection is not initialized yet." });
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(supplied), b = Buffer.from(ownerSession);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: "Owner session expired. Reconnecting…" });
  next();
}

async function discoverGeminiModel(key) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Gemini model discovery failed (" + response.status + ").");
  const models = (data.models || []).filter(model => (model.supportedGenerationMethods || []).includes("generateContent") && /gemini/i.test(model.name || "") && !/embedding|image|audio|tts|transcri|robotics|veo/i.test(model.name || ""));
  if (!models.length) throw new Error("No text-generation model is available for this Gemini key.");
  const score = name => { const value = name.toLowerCase(); return (/flash/.test(value) ? 100 : 0) + (/latest/.test(value) ? 20 : 0) - (/(experimental|preview)/.test(value) ? 30 : 0); };
  models.sort((a,b) => score(b.name)-score(a.name) || b.name.localeCompare(a.name, undefined, { numeric:true }));
  return models[0].name.replace(/^models\//, "");
}
async function discoverClaudeModel(key) {
  const response = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key":key,"anthropic-version":"2023-06-01" }, signal:AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Claude model discovery failed (" + response.status + ").");
  const models = (data.data || []).filter(model => model.id && /claude/i.test(model.id));
  if (!models.length) throw new Error("No Claude model is available for this key.");
  models.sort((a,b) => String(b.created_at||"").localeCompare(String(a.created_at||"")));
  return models[0].id;
}
async function callGemini(key, model, system, prompt) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent", {
    method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},
    body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{parts:[{text:prompt}]}]}),signal:AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Gemini request failed ("+response.status+").");
  return data.candidates?.[0]?.content?.parts?.map(part=>part.text||"").join("") || "No text response.";
}
async function callClaude(key, model, system, prompt) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST",headers:{"Content-Type":"application/json","x-api-key":key,"anthropic-version":"2023-06-01"},
    body:JSON.stringify({model,max_tokens:1800,system,messages:[{role:"user",content:prompt}]}),signal:AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Claude request failed ("+response.status+").");
  return data.content?.filter(item=>item.type==="text").map(item=>item.text).join("\n") || "No text response.";
}
function agentSystem(agent) {
  return "You are "+agent.nickname+" ("+agent.name+"), "+agent.title+" at NETHEREX AI HQ. Personality: "+agent.personality+" Your specialist role: "+agent.role+" Speak directly to the owner in natural, polished language. Understand Bangla and English; answer in the same language as the owner. Be warm and confident, not robotic. Do the useful work in your response. Never claim external actions, media edits, uploads, repository changes, or tool execution unless a connected tool actually completed them.";
}

app.get("/api/health", (_req,res)=>res.json({ok:true,name:"NETHEREX AI HQ",configured}));
app.get("/api/setup/status", (_req,res)=>res.json({configured}));
app.post("/api/setup", async (req,res)=>{
  const gemini=String(req.body?.geminiKey||"").trim(),claude=String(req.body?.claudeKey||"").trim();
  if(!gemini&&!claude)return res.status(400).json({error:"Enter at least one API key."});
  const fingerprint=createHash("sha256").update(gemini+"\0"+claude).digest("hex");
  if(configured&&credentialFingerprint&&fingerprint!==credentialFingerprint)return res.status(409).json({error:"This HQ is already initialized with another key. Use the original browser profile to reconnect."});
  try{
    const detected={gemini:"",anthropic:""};
    if(gemini){detected.gemini=await discoverGeminiModel(gemini);await callGemini(gemini,detected.gemini,"You are a connection test.","Reply only NETHEREX_OK");}
    if(claude){detected.anthropic=await discoverClaudeModel(claude);await callClaude(claude,detected.anthropic,"You are a connection test.","Reply only NETHEREX_OK");}
    providerKeys={gemini,anthropic:claude};providerModels=detected;credentialFingerprint=fingerprint;ownerSession=randomUUID()+randomUUID();configured=true;
    res.json({ok:true,token:ownerSession,models:{gemini:detected.gemini||null,claude:detected.anthropic||null}});
  }catch(error){res.status(400).json({error:error.message||"API key verification failed."});}
});
app.get("/api/overview",ownerOnly,(_req,res)=>res.json({agents,tasks,messages,providers:{gemini:!!providerKeys.gemini,claude:!!providerKeys.anthropic},models:{gemini:providerModels.gemini||null,claude:providerModels.anthropic||null}}));
app.get("/api/tasks",ownerOnly,(_req,res)=>res.json({tasks}));
app.post("/api/tasks",ownerOnly,(req,res)=>{
  const title=String(req.body?.title||"").trim().slice(0,500);
  if(!title)return res.status(400).json({error:"Task title is required."});
  const task={id:randomUUID(),title,status:"queued",createdAt:new Date().toISOString()};
  tasks.unshift(task);if(tasks.length>100)tasks.length=100;io.emit("task:created",task);res.status(201).json(task);
});
app.post("/api/voice/command",ownerOnly,async(req,res)=>{
  const prompt=String(req.body?.text||"").trim().slice(0,8000);
  if(!prompt)return res.status(400).json({error:"I did not catch a command. Please speak again."});
  const agent=agents.find(item=>item.id===chooseAgent(prompt))||agents[0];
  const provider=providerKeys.gemini?"gemini":"claude";
  const model=provider==="gemini"?providerModels.gemini:providerModels.anthropic;
  const task={id:randomUUID(),title:prompt,agentId:agent.id,status:"running",createdAt:new Date().toISOString()};
  tasks.unshift(task);if(tasks.length>100)tasks.length=100;io.emit("task:created",task);
  try{
    const output=provider==="gemini"?await callGemini(providerKeys.gemini,model,agentSystem(agent),prompt):await callClaude(providerKeys.anthropic,model,agentSystem(agent),prompt);
    const message={id:randomUUID(),agentId:agent.id,agentName:agent.name,nickname:agent.nickname,provider,model,text:output,createdAt:new Date().toISOString()};
    task.status="completed";messages.push(message);if(messages.length>100)messages.shift();io.emit("agent:reply",message);res.json({ok:true,message,task});
  }catch(error){task.status="failed";io.emit("task:created",task);res.status(502).json({error:error.message||"Agent request failed."});}
});
io.on("connection",socket=>socket.emit("hq:connected",{at:new Date().toISOString()}));
const port=Number(process.env.PORT||10000);
httpServer.listen(port,"0.0.0.0",()=>console.log("NETHEREX AI HQ listening on :"+port));
