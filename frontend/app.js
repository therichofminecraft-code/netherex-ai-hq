const roster = [
  ["Analysis Bot","Research, planning and reporting"],
  ["Editor Bot","Video editing workflow and quality checks"],
  ["Thumbnail Bot","Thumbnail concepts and review"],
  ["Publisher Bot","Publishing preparation and approvals"],
  ["Coding Bot","Software development and maintenance"]
];
const $ = selector => document.querySelector(selector);
const statusNode = $("#system-status");
const setupPanel = $("#setup-panel");
const setupForm = $("#setup-form");
const setupStatus = $("#setup-status");
const setupButton = $("#setup-submit");
const dashboard = $("#dashboard");
const tasksNode = $("#tasks");
const outputNode = $("#agent-output");
let ownerToken = sessionStorage.getItem("netherex_owner_token") || "";
let tasks = [];

function headers() {
  return { "Content-Type": "application/json", ...(ownerToken ? { Authorization: "Bearer " + ownerToken } : {}) };
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
}
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ")");
  return data;
}
function renderTasks() {
  tasksNode.innerHTML = tasks.length
    ? tasks.map(task => '<div class="task">' + escapeHtml(task.title) + ' <span class="muted">· ' + escapeHtml(task.status) + '</span></div>').join("")
    : '<p class="muted">No tasks yet.</p>';
}
function showDashboard(data) {
  setupPanel.hidden = true;
  dashboard.hidden = false;
  $("#agents").innerHTML = roster.map(([name, role]) => '<article class="agent"><b><i class="dot"></i>' + name + '</b><small>' + role + '</small></article>').join("");
  tasks = data.tasks || [];
  renderTasks();
  const providerSelect = $("#provider-choice");
  providerSelect.innerHTML = "";
  if (data.providers.gemini) providerSelect.add(new Option("Gemini (auto: " + data.models.gemini + ")", "gemini"));
  if (data.providers.claude) providerSelect.add(new Option("Claude (auto: " + data.models.claude + ")", "claude"));
  statusNode.textContent = "AI HQ READY";
}
async function finishSetup(token) {
  ownerToken = token;
  sessionStorage.setItem("netherex_owner_token", token);
  showDashboard(await api("/api/overview"));
}
setupForm.addEventListener("submit", async event => {
  event.preventDefault();
  setupButton.disabled = true;
  setupStatus.textContent = "Verifying API keys. Please wait...";
  try {
    const result = await api("/api/setup", { method: "POST", body: JSON.stringify({
      geminiKey: $("#gemini-key").value.trim(),
      claudeKey: $("#claude-key").value.trim()
    }) });
    $("#gemini-key").value = "";
    $("#claude-key").value = "";
    setupStatus.textContent = "Provider checks passed. Starting your AI HQ...";
    await finishSetup(result.token);
  } catch (error) {
    setupStatus.textContent = error.message;
  } finally { setupButton.disabled = false; }
});
$("#task-form").addEventListener("submit", async event => {
  event.preventDefault();
  const input = $("#task-title");
  const button = $("#task-submit");
  button.disabled = true;
  try {
    const task = await api("/api/tasks", { method: "POST", body: JSON.stringify({ title: input.value.trim() }) });
    tasks.unshift(task);
    renderTasks();
    input.value = "";
  } catch (error) { statusNode.textContent = error.message; }
  finally { button.disabled = false; }
});
$("#agent-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("#agent-submit");
  button.disabled = true;
  outputNode.textContent = "Agent is working...";
  try {
    const result = await api("/api/agents/run", { method: "POST", body: JSON.stringify({
      agentId: $("#agent-choice").value,
      provider: $("#provider-choice").value,
      prompt: $("#agent-prompt").value.trim()
    }) });
    const message = result.message;
    outputNode.innerHTML = '<div class="task"><b>' + escapeHtml(message.agentName) + ' · ' + escapeHtml(message.provider) + '</b><p>' + escapeHtml(message.text).replace(/\n/g, "<br>") + '</p></div>';
  } catch (error) { outputNode.textContent = error.message; }
  finally { button.disabled = false; }
});
fetch("/api/health").then(response => response.json()).then(data => {
  statusNode.textContent = "SERVER ONLINE";
  if (data.configured && ownerToken) {
    api("/api/overview").then(showDashboard).catch(() => {
      sessionStorage.removeItem("netherex_owner_token");
      ownerToken = "";
      setupStatus.textContent = "Server restarted. Enter your API key(s) again.";
    });
  } else if (data.configured) {
    setupStatus.textContent = "This server is already configured in another active session. Refresh if you just completed setup.";
  }
}).catch(() => { statusNode.textContent = "OFFLINE"; });
if (window.io) {
  const socket = io();
  socket.on("connect", () => { if (statusNode.textContent !== "AI HQ READY") statusNode.textContent = "SERVER ONLINE"; });
  socket.on("disconnect", () => { statusNode.textContent = "RECONNECTING"; });
  socket.on("task:created", task => {
    if (ownerToken && !tasks.some(item => item.id === task.id)) { tasks.unshift(task); tasks = tasks.slice(0, 100); renderTasks(); }
  });
}
