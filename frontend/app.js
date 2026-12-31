const roster = [
  ["Analysis Bot","Research, planning and reporting"],
  ["Editor Bot","Video editing workflow and quality checks"],
  ["Thumbnail Bot","Thumbnail concepts and review"],
  ["Publisher Bot","Publishing preparation and approvals"],
  ["Coding Bot","Software development and maintenance"]
];

const agentsNode = document.querySelector("#agents");
agentsNode.innerHTML = roster.map(([name, role]) =>
  `<article class="agent"><b><i class="dot"></i>${name}</b><small>${role}</small></article>`
).join("");

const statusNode = document.querySelector("#system-status");
const loginForm = document.querySelector("#login-form");
const tokenInput = document.querySelector("#owner-token");
const loginStatus = document.querySelector("#login-status");
const taskForm = document.querySelector("#task-form");
const taskInput = document.querySelector("#task-title");
const taskButton = document.querySelector("#task-submit");
const taskList = document.querySelector("#tasks");
let ownerToken = sessionStorage.getItem("netherex_owner_token") || "";
let tasks = [];

function authHeaders() {
  return { "Content-Type": "application/json", "Authorization": `Bearer ${ownerToken}` };
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function renderTasks() {
  taskList.innerHTML = tasks.length
    ? tasks.map(task => `<div class="task">${escapeHtml(task.title)} <span class="muted">· ${escapeHtml(task.status)}</span></div>`).join("")
    : '<p class="muted">No tasks yet.</p>';
}
async function request(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
async function unlock(token) {
  ownerToken = token.trim();
  const data = await request("/api/overview");
  sessionStorage.setItem("netherex_owner_token", ownerToken);
  tasks = data.tasks || [];
  renderTasks();
  taskInput.disabled = false;
  taskButton.disabled = false;
  loginStatus.textContent = "Owner access verified. HQ is unlocked for this browser tab.";
  tokenInput.value = "";
}
loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  loginStatus.textContent = "Checking access...";
  try { await unlock(tokenInput.value); }
  catch (error) { ownerToken = ""; sessionStorage.removeItem("netherex_owner_token"); loginStatus.textContent = error.message; }
});
taskForm.addEventListener("submit", async event => {
  event.preventDefault();
  const title = taskInput.value.trim();
  if (!title) return;
  taskButton.disabled = true;
  try {
    const task = await request("/api/tasks", { method: "POST", body: JSON.stringify({ title }) });
    if (!tasks.some(item => item.id === task.id)) tasks.unshift(task);
    renderTasks();
    taskInput.value = "";
  } catch (error) {
    loginStatus.textContent = error.message;
  } finally { taskButton.disabled = false; }
});

fetch("/api/health").then(response => {
  if (!response.ok) throw new Error("Offline");
  statusNode.textContent = "SERVER ONLINE";
}).catch(() => { statusNode.textContent = "OFFLINE"; });

if (window.io) {
  const socket = io();
  socket.on("connect", () => { statusNode.textContent = "SERVER ONLINE"; });
  socket.on("disconnect", () => { statusNode.textContent = "RECONNECTING"; });
  socket.on("task:created", task => {
    if (ownerToken && !tasks.some(item => item.id === task.id)) {
      tasks.unshift(task);
      tasks = tasks.slice(0, 100);
      renderTasks();
    }
  });
}

if (ownerToken) {
  unlock(ownerToken).catch(() => {
    ownerToken = "";
    sessionStorage.removeItem("netherex_owner_token");
    loginStatus.textContent = "Your saved session expired. Enter the owner token again.";
  });
}
