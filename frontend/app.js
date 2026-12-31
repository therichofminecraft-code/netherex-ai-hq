const roster = [
  ["Analysis Bot","Research, planning and reporting"],
  ["Editor Bot","Video editing workflow and quality checks"],
  ["Thumbnail Bot","Thumbnail concepts and review"],
  ["Publisher Bot","Publishing preparation and approvals"],
  ["Coding Bot","Software development and maintenance"]
];
const agents = document.querySelector("#agents");
agents.innerHTML = roster.map(([name,role]) => `<article class="agent"><b><i class="dot"></i>${name}</b><small>${role}</small></article>`).join("");
const tasks = [];
const list = document.querySelector("#tasks");
function render(){list.innerHTML = tasks.length ? tasks.map(t=>`<div class="task">${escapeHtml(t)} <span class="muted">· queued</span></div>`).join("") : '<p class="muted">No tasks yet.</p>'}
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
document.querySelector("#task-form").addEventListener("submit",e=>{e.preventDefault();const input=document.querySelector("#task-title");const value=input.value.trim();if(value){tasks.unshift(value);input.value="";render()}});
if(window.io){const socket=io();socket.on("task:created",task=>{if(!tasks.includes(task.title)){tasks.unshift(task.title);render()}})}
