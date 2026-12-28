"use strict";
let csrfToken = "";
let currentUser = null;
let authMode = "login";
let selectedMode = "precision";
let game = { running:false, score:0, hits:0, shots:0, time:30, duration:30, startedAt:0, timer:null, target:null };
const $ = id => document.getElementById(id);
const modeNames = { precision:"Precision", reflex:"Reflex", speed:"Speed" };
const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

async function api(url, options={}) {
  const headers = { "Content-Type":"application/json", ...(options.headers || {}) };
  if (options.method && options.method !== "GET") headers["x-csrf-token"] = csrfToken;
  const response = await fetch(url, { credentials:"same-origin", ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (response.status === 403 && data.error?.includes("Jeton")) {
    await loadConfig();
  }
  if (!response.ok) throw new Error(data.error || "Une erreur est survenue.");
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}
async function loadConfig(){ const d=await fetch("/api/config").then(r=>r.json()); csrfToken=d.csrfToken; }
function toast(message){ const el=$("toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2600); }
function showPage(name){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  const page=$("page-"+name); if(page) page.classList.add("active");
  document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  if(name==="leaderboard") loadLeaderboard();
  if(name==="dashboard" && currentUser) loadDashboard();
  window.scrollTo({top:0,behavior:"smooth"});
}
function openAuth(mode="login"){
  authMode=mode; $("auth-modal").classList.remove("hidden"); $("auth-message").textContent="";
  $("auth-title").innerHTML=mode==="login"?'WELCOME <span class="accent">BACK.</span>':'JOIN THE <span class="accent">ZONE.</span>';
  $("auth-subtitle").textContent=mode==="login"?"Connecte-toi pour retrouver tes statistiques.":"Crée ton compte et sauvegarde tes performances.";
  $("auth-submit").textContent=mode==="login"?"SE CONNECTER ↗":"CRÉER MON COMPTE ↗";
  $("login-tab").classList.toggle("selected",mode==="login"); $("register-tab").classList.toggle("selected",mode==="register");
  $("password").value="";
}
function closeAuth(){ $("auth-modal").classList.add("hidden"); }
function updateUserUI(){
  $("auth-open").classList.toggle("hidden",!!currentUser);
  $("logout").classList.toggle("hidden",!currentUser);
  $("nav-user").classList.toggle("hidden",!currentUser);
  $("nav-user").textContent=currentUser ? "@" + currentUser.username : "";
  $("cta-auth").textContent=currentUser?"MON DASHBOARD ↗":"CRÉER UN COMPTE ↗";
  $("cta-auth").onclick=()=>currentUser?showPage("dashboard"):openAuth("register");
}
async function refreshUser(){
  const data=await api("/api/me"); currentUser=data.user; updateUserUI();
}
async function loadLeaderboard(){
  const body=$("leaderboard-body"); body.innerHTML='<tr><td colspan="5" class="empty-cell">Chargement…</td></tr>';
  try{
    const {players}=await api("/api/leaderboard");
    if(!players.length){body.innerHTML='<tr><td colspan="5" class="empty-cell">Pas encore de scores. Sois le premier à jouer !</td></tr>';return;}
    body.innerHTML=players.map((p,i)=>`<tr><td class="rank-number">${String(i+1).padStart(2,"0")}</td><td class="player-cell">${safe(p.username)}</td><td><strong>${Number(p.bestScore).toLocaleString("fr-FR")}</strong></td><td>${p.avgAccuracy}%</td><td>${p.games}</td></tr>`).join("");
  }catch(e){body.innerHTML=`<tr><td colspan="5" class="empty-cell">${safe(e.message)}</td></tr>`;}
}
async function loadDashboard(){
  if(!currentUser)return;
  try{
    const d=await api("/api/dashboard");
    $("profile-name").textContent=currentUser.username; $("profile-handle").textContent="@"+currentUser.username;
    $("avatar-letter").textContent=currentUser.username[0].toUpperCase();
    $("dash-best").textContent=Number(d.bestScore).toLocaleString("fr-FR");
    $("dash-games").textContent=d.games; $("dash-accuracy").textContent=d.avgAccuracy+"%";
    $("dash-rank").textContent=d.games? "#"+d.rank : "—";
    $("history-list").innerHTML=d.recent.length?d.recent.map(r=>`<div class="history-row"><span>${safe(modeNames[r.mode]||r.mode)} · ${new Date(r.created_at+"Z").toLocaleString("fr-FR")}</span><strong>${r.score.toLocaleString("fr-FR")} pts</strong><span>${r.accuracy}%</span><span>${r.hits}/${r.shots} touches</span></div>`).join(""):'<p class="muted">Aucune session pour le moment. Lance ton premier entraînement !</p>';
  }catch(e){toast(e.message);}
}
function chooseMode(mode){
  selectedMode=mode;
  document.querySelectorAll("[data-mode-tab]").forEach(b=>b.classList.toggle("selected",b.dataset.modeTab===mode));
  $("arena-hint").querySelector("h3").textContent=modeNames[mode].toUpperCase()+" MODE";
}
function updateGameUI(){
  $("game-score").textContent=String(game.score).padStart(5,"0");
  $("game-time").textContent=Math.max(0,game.time).toFixed(1);
  $("game-hits").textContent=game.hits;
  $("game-accuracy").textContent=(game.shots?Math.round(game.hits/game.shots*100):100)+"%";
}
function spawnTarget(){
  if(!game.running)return;
  if(game.target)game.target.remove();
  const arena=$("arena"), target=document.createElement("button");
  target.className="target";target.type="button";target.setAttribute("aria-label","Cible");
  const rect=arena.getBoundingClientRect(), pad=28;
  target.style.left=(pad+Math.random()*(rect.width-pad*2))+"px";
  target.style.top=(pad+Math.random()*(rect.height-pad*2))+"px";
  target.addEventListener("click",e=>{
    e.stopPropagation(); if(!game.running)return;
    game.hits++;game.shots++;game.score+=selectedMode==="precision"?100:selectedMode==="reflex"?100:75;
    updateGameUI();spawnTarget();
  });
  arena.appendChild(target);game.target=target;
}
function startGame(){
  if(game.timer)clearInterval(game.timer);
  game.running=true;game.score=0;game.hits=0;game.shots=0;game.duration=selectedMode==="precision"?30:selectedMode==="reflex"?30:45;game.time=game.duration;game.startedAt=Date.now();
  $("arena-hint").classList.add("hidden");$("arena-result").classList.add("hidden");
  updateGameUI();spawnTarget();
  game.timer=setInterval(()=>{
    game.time=Math.max(0,game.duration-(Date.now()-game.startedAt)/1000);updateGameUI();
    if(game.time<=0)endGame();
  },100);
}
async function endGame(){
  if(!game.running)return;game.running=false;clearInterval(game.timer);game.timer=null;
  if(game.target){game.target.remove();game.target=null;}
  $("result-score").textContent=game.score.toLocaleString("fr-FR");
  $("result-title").textContent=game.score>=2000?"GREAT PERFORMANCE.":"SESSION COMPLETE.";
  const accuracy=game.shots?Math.round(game.hits/game.shots*100):0;
  $("result-copy").textContent=`${game.hits} touches · ${accuracy}% de précision · ${game.duration}s`;
  $("arena-result").classList.remove("hidden");
  if(currentUser){
    try{
      await api("/api/scores",{method:"POST",body:JSON.stringify({mode:selectedMode,score:game.score,hits:game.hits,shots:game.shots,duration:game.duration})});
      $("save-status").textContent="✓ Score sauvegardé sur ton compte.";
      toast("Score enregistré !");
    }catch(e){$("save-status").textContent=e.message;toast(e.message);}
  }else{
    $("save-status").textContent="Connecte-toi pour sauvegarder ce score.";
    $("result-copy").textContent+=" · Connecte-toi pour l'enregistrer.";
  }
}
function bindEvents(){
  document.addEventListener("click",e=>{
    const page=e.target.closest("[data-page]");if(page){e.preventDefault();showPage(page.dataset.page);}
    const start=e.target.closest("[data-start]");if(start){showPage("trainer");chooseMode(start.dataset.start);setTimeout(startGame,100);}
  });
  document.querySelectorAll("[data-mode-tab]").forEach(b=>b.addEventListener("click",()=>chooseMode(b.dataset.modeTab)));
  $("game-start").addEventListener("click",startGame);$("game-again").addEventListener("click",startGame);
  $("arena").addEventListener("click",e=>{if(game.running && !e.target.closest(".target")){game.shots++;updateGameUI();}});
  $("auth-open").addEventListener("click",()=>openAuth("login"));$("auth-close").addEventListener("click",closeAuth);
  $("auth-modal").addEventListener("click",e=>{if(e.target===$("auth-modal"))closeAuth();});
  $("login-tab").addEventListener("click",()=>openAuth("login"));$("register-tab").addEventListener("click",()=>openAuth("register"));
  $("cta-auth").addEventListener("click",()=>currentUser?showPage("dashboard"):openAuth("register"));
  $("auth-form").addEventListener("submit",async e=>{
    e.preventDefault();$("auth-message").textContent="";
    const username=$("username").value.trim(),password=$("password").value;
    try{
      const data=await api("/api/"+(authMode==="login"?"login":"register"),{method:"POST",body:JSON.stringify({username,password})});
      currentUser=data.user;if(data.csrfToken)csrfToken=data.csrfToken;updateUserUI();closeAuth();toast("Bienvenue dans AIMZONE, "+currentUser.username+" !");
      if($("page-dashboard").classList.contains("active"))loadDashboard();
    }catch(err){$("auth-message").textContent=err.message;}
  });
  $("logout").addEventListener("click",async()=>{
    try{await api("/api/logout",{method:"POST",body:"{}"});currentUser=null;updateUserUI();showPage("home");toast("Tu es déconnecté.");await loadConfig();}
    catch(e){toast(e.message);}
  });
}
async function init(){
  $("year").textContent=new Date().getFullYear();bindEvents();
  try{await loadConfig();await refreshUser();}catch(e){toast("Impossible de joindre le serveur.");}
  if(currentUser)updateUserUI();
}
init();
