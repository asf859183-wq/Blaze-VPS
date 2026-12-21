let ME=null,MS=[],view="servers",pollT=null,KIND="kvm",OS="ubuntu22",NODE=null;
const modal=(h,w)=>{$("mbody").classList.toggle("wide",!!w);$("mbody").innerHTML=`<button class="x" onclick="closeM()">×</button>`+h;$("modal").classList.remove("hidden");icons($("mbody"))};
const closeM=()=>$("modal").classList.add("hidden");$("modal").onclick=e=>{if(e.target.id==="modal")closeM()};
$("out").onclick=async()=>{await api("/logout","POST");location.href="index.html"};
document.querySelectorAll("[data-v]").forEach(b=>b.onclick=()=>{if(b.dataset.v==="terminal")return window.open("terminal.html","_blank");view=b.dataset.v;$("crumb").textContent=view==="account"?"Account":"My servers";
  document.querySelectorAll("[data-v]").forEach(x=>x.classList.toggle("on",x===b));render()});
async function boot(){await loadBrand("Dashboard");try{ME=await api("/me")}catch(e){}
  if(!ME||!ME.user)return location.href="index.html";$("me").textContent=ME.user.email;$("avn").textContent=ME.user.email.split("@")[0];$("avi").textContent=ME.user.email[0].toUpperCase();$("adm").classList.toggle("hidden",!ME.user.isAdmin);icons();await load()}
async function load(){clearTimeout(pollT);try{MS=(await api("/machines/mine")).machines}catch(e){MS=[]}render();
  if(MS.some(m=>m.status==="provisioning"))pollT=setTimeout(load,4000)}
const kindName=m=>m.virt==="lxc"?"LXC container":m.virt==="manual"?"Dedicated":"KVM virtual machine";
function card(m){
  const st=m.status==="provisioning"?'<span class="pill p-warn">Provisioning</span>':m.status==="error"?'<span class="pill p-bad">Failed</span>':'<span class="pill p-ok">Online</span>';
  const sp=`<div class="specs"><div><small><span data-icon="cpu"></span>CPU</small><b>${m.vcpus} vCPU</b></div><div><small><span data-icon="ram"></span>RAM</small><b>${fmtRam(m.ramMb)}</b></div><div><small><span data-icon="disk"></span>Disk</small><b>${m.diskGb} GB</b></div></div>`;
  const head=`<div class="srv-h"><div class="srv-os">${osLogo(m,40)}<div><div class="srv-n">${esc(m.name)}</div><div class="srv-i">${esc(m.publicId||"")} · ${esc(m.osName)}</div></div></div><div style="text-align:right;display:grid;gap:6px;justify-items:end">${st}<span class="pill np">${kindName(m)}</span>${m.node?`<span class="sub" style="font-size:11px">${esc(m.node)}</span>`:""}</div></div>`;
  if(m.status==="provisioning")return `<div class="card srv">${head}${sp}<div class="term-mini"><span class="g">$</span> provisioning your server…<br><span style="opacity:.6"># usually one to two minutes</span></div></div>`;
  if(m.status==="error")return `<div class="card srv">${head}<div class="err" style="margin:0">${esc(m.error||"Provisioning failed.")}</div><div class="acts"><button class="btn btn-sm btn-d" data-del="${m.id}">Remove</button></div></div>`;
  const ssh=m.ssh?`ssh ${m.port&&m.port!==22?"-p "+m.port+" ":""}${m.user}@${m.ip}`:null;
  return `<div class="card srv">${head}${sp}
   <div class="term-mini"><span class="g">ID</span> ${esc(m.publicId)} &nbsp; <span class="g">PASS</span> <span data-pw="${m.id}">••••••••••••</span>${ssh?`<br><span class="g">$</span> ${esc(ssh)}`:""}</div>
   <div class="acts"><button class="btn btn-p btn-sm" data-term="${m.publicId}"><span data-icon="term"></span>Open terminal</button><button class="btn btn-sm" data-ext="${m.id}"><span data-icon="term"></span>My terminal</button><button class="btn btn-sm" data-show="${m.id}"><span data-icon="eye"></span>Show</button>
   <button class="btn btn-sm" data-cp="${m.id}"><span data-icon="copy"></span>Copy login</button>${m.virt==="lxc"?`<button class="btn btn-sm" data-pw2="${m.id}|restart">Restart</button>`:""}${m.kind!=="manual"?`<button class="btn btn-sm btn-d" data-del="${m.id}">Destroy</button>`:""}</div></div>`}
function render(){const v=$("view");const lim=ME.limit,n=MS.length;
  if(view==="account"){v.innerHTML=`<div class="top"><div><h1>Account</h1><p class="sub">Your profile and plan.</p></div></div><div class="card" style="max-width:520px"><div class="cred"><span>Email</span><b>${esc(ME.user.email)}</b></div><div class="cred"><span>Server limit</span><b>${lim}</b></div><div class="cred"><span>Servers in use</span><b>${n}</b></div><div class="cred"><span>Free plan</span><b>${ME.specs.vcpus} vCPU · ${ME.specs.ramGb} GB · ${ME.specs.diskGb} GB</b></div></div>`;return}
  const ready=MS.filter(m=>m.status==="ready").length,cpu=MS.reduce((a,m)=>a+m.vcpus,0),ram=MS.reduce((a,m)=>a+m.ramMb,0),dk=MS.reduce((a,m)=>a+m.diskGb,0);
  const q=(window.Q||"").toLowerCase(),F=window.FILTER||"all",L=window.LAYOUT||"cards";
  const hr=new Date().getHours(),greet=hr<12?"Good morning":hr<18?"Good afternoon":"Good evening",nm=ME.user.email.split("@")[0];
  const canNew=!(n>=lim||(!ME.autoProvision&&!ME.available));
  v.innerHTML=`<section class="hero-d fade"><div><span class="pill np" style="background:rgba(155,246,80,.12);color:var(--lime);border-color:#2c5a2f">${ME.demo?"Demo mode":"All systems operational"}</span>
    <h2>${greet}, ${esc(nm)}</h2><p>Spin up a server, pick your OS and node, and jump straight into a persistent terminal.</p>
    <div class="acts" style="margin-top:18px"><button class="btn btn-p" id="newBtn" ${canNew?"":"disabled"}><span data-icon="plus"></span>${ME.autoProvision?"Create server":"Claim a server"}</button><button class="btn" style="background:#1f2938;color:#fff;border-color:#2c3a50" id="openT"><span data-icon="term"></span>Open terminal</button></div></div>
    <div class="plan-chip"><small>FREE PLAN</small><div class="specs2"><div><b>${ME.specs.vcpus}</b><span>vCPU</span></div><div><b>${ME.specs.ramGb}</b><span>GB RAM</span></div><div><b>${ME.specs.diskGb}</b><span>GB disk</span></div></div></div></section>
   <div class="stats fade">
    <div class="stat"><i class="si" data-icon="server"></i><span>Servers online</span><b>${ready}<em>/${n}</em></b><div class="meter"><i style="width:${lim?Math.min(100,n/lim*100):0}%"></i></div><small>${n} of ${lim} slots used</small></div>
    <div class="stat"><i class="si" data-icon="cpu"></i><span>Total vCPU</span><b>${cpu}</b><small>cores allocated</small></div>
    <div class="stat"><i class="si" data-icon="ram"></i><span>Total RAM</span><b>${fmtRam(ram)}</b><small>memory allocated</small></div>
    <div class="stat"><i class="si" data-icon="disk"></i><span>Total disk</span><b>${dk}<em> GB</em></b><small>storage allocated</small></div></div>
   <div class="layout2"><div><div class="toolbar"><input id="sq" placeholder="Search servers by name, ID or OS…" value="${esc(window.Q||"")}">
     <div class="chips">${[["all","All"],["ready","Online"],["provisioning","Provisioning"],["error","Failed"]].map(([k,t])=>`<button class="chip ${F===k?"on":""}" data-f="${k}">${t}</button>`).join("")}</div>
     <div class="seg"><button class="${L==="cards"?"on":""}" data-l="cards" title="Cards"><span data-icon="grid"></span></button><button class="${L==="table"?"on":""}" data-l="table" title="Table"><span data-icon="server"></span></button></div></div>
     <div id="list"></div></div>
    <aside class="side2"><div class="card fade"><h3>Getting started</h3><p class="sub" style="margin-bottom:10px">Three steps to your first deploy.</p>
      <div class="ck ${n?"done":""}"><i></i><div><b>Create a server</b><small>Pick an OS and a node.</small></div></div>
      <div class="ck ${ready?"done":""}"><i></i><div><b>Wait until it is online</b><small>Usually 1–2 minutes.</small></div></div>
      <div class="ck"><i></i><div><b>Open the terminal</b><small>Use your server ID and password.</small></div></div></div>
     <div class="card fade"><h3>Platform</h3><div class="cred"><span>Nodes available</span><b>${ME.nodes.length}</b></div><div class="cred"><span>Operating systems</span><b>${ME.oses.length}</b></div><div class="cred"><span>Terminal sessions</span><b class="live">Always on</b></div></div>
     <div class="card fade"><h3>Use your own terminal</h3><p class="sub">Connect from any terminal app with <span class="mono">bnterm.py</span>. Open any server's “My terminal” button for the command.</p></div></aside></div>`;
  const drawList=()=>{const qq=(window.Q||"").toLowerCase(),ff=window.FILTER||"all",ll=window.LAYOUT||"cards";
    const items=MS.filter(m=>(ff==="all"||m.status===ff)&&(!qq||[m.name,m.publicId,m.osName,m.node||""].join(" ").toLowerCase().includes(qq)));
    $("list").innerHTML=!items.length?`<div class="card empty"><b>${n?"No servers match":"No servers yet"}</b>${n?"Try a different search or filter.":"Create your first free server in one click."}</div>`
     :ll==="table"?`<div class="tw"><table><thead><tr><th>Server</th><th>OS</th><th>Specs</th><th>Node</th><th>Status</th><th></th></tr></thead><tbody>${items.map(m=>`<tr><td><b>${esc(m.name)}</b><small class="mono">${esc(m.publicId)}</small></td><td><div style="display:flex;gap:8px;align-items:center">${osLogo(m,22)}${esc(m.osName)}</div></td><td>${m.vcpus}c · ${fmtRam(m.ramMb)} · ${m.diskGb}G</td><td>${esc(m.node||"Main host")}</td><td>${m.status==="ready"?'<span class="pill p-ok">Online</span>':m.status==="error"?'<span class="pill p-bad">Failed</span>':'<span class="pill p-warn">Provisioning</span>'}</td>
       <td><div class="acts">${m.status==="ready"?`<button class="btn btn-sm btn-p" data-term="${m.publicId}">Terminal</button><button class="btn btn-sm" data-ext="${m.id}">My terminal</button>`:""}${m.kind!=="manual"&&m.status!=="provisioning"?`<button class="btn btn-sm btn-d" data-del="${m.id}">Delete</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>`
     :`<div class="grid g1">${items.map(card).join("")}</div>`;icons($("list"));bindList()};
  const bindList=()=>{const v=$("list");
  v.querySelectorAll("[data-term]").forEach(b=>b.onclick=()=>window.open("terminal.html?id="+b.dataset.term,"_blank"));
  v.querySelectorAll("[data-ext]").forEach(b=>b.onclick=()=>{const m=MS.find(x=>String(x.id)===b.dataset.ext),P=location.origin;
    modal(`<h3>Open in your own terminal</h3><p>Use any terminal app on Linux, macOS or WSL. The session stays alive 24/7 — if you disconnect, just reconnect and carry on where you left off.</p>
    <div class="lbl">1 · Download once</div><div class="ext"><i>$</i> curl -O ${esc(P)}/bnterm.py</div>
    <div class="lbl">2 · Connect</div><div class="ext"><i>$</i> python3 bnterm.py ${esc(P)} ${esc(m.publicId)}</div>
    <p class="sub" style="margin-top:10px">Password: <b class="mono">${esc(m.password)}</b> · press Ctrl+\\ to detach.</p>
    ${m.ssh?`<div class="lbl">Or plain SSH</div><div class="ext"><i>$</i> ssh ${m.port&&m.port!==22?"-p "+m.port+" ":""}${esc(m.user)}@${esc(m.ip)}</div>`:""}
    <button class="btn btn-p full" style="margin-top:14px" id="cx">Copy connect command</button>`,1);
    $("cx").onclick=()=>copy(`curl -O ${P}/bnterm.py && python3 bnterm.py ${P} ${m.publicId}`,"Command copied")});
  v.querySelectorAll("[data-show]").forEach(b=>b.onclick=()=>{const m=MS.find(x=>String(x.id)===b.dataset.show),e=v.querySelector(`[data-pw="${m.id}"]`);e.textContent=e.textContent.includes("•")?m.password:"••••••••••••"});
  v.querySelectorAll("[data-cp]").forEach(b=>b.onclick=()=>{const m=MS.find(x=>String(x.id)===b.dataset.cp);copy(`Server ID: ${m.publicId}\nPassword: ${m.password}`+(m.ssh?`\nSSH: ssh ${m.port&&m.port!==22?"-p "+m.port+" ":""}${m.user}@${m.ip}`:""),"Login copied")});
  v.querySelectorAll("[data-pw2]").forEach(b=>b.onclick=async()=>{const[i,a]=b.dataset.pw2.split("|");try{await api(`/machines/${i}/power`,"POST",{action:a});toast("Done")}catch(e){toast(e.message)}});
  v.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(!confirm("Destroy this server? All its data will be deleted."))return;try{await api("/machines/"+b.dataset.del,"DELETE");toast("Server destroyed");load()}catch(e){toast(e.message)}})};
  icons(v);$("newBtn").onclick=openCreate;$("openT").onclick=()=>window.open("terminal.html","_blank");
  $("sq").oninput=e=>{window.Q=e.target.value;drawList()};
  v.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{window.FILTER=b.dataset.f;render()});v.querySelectorAll("[data-l]").forEach(b=>b.onclick=()=>{window.LAYOUT=b.dataset.l;render()});drawList()}

function openCreate(){
  if(!ME.autoProvision)return doClaim();
  const nodes=ME.nodes;if(!NODE||!nodes.find(n=>n.id===NODE.id))NODE=nodes[0];
  const draw=()=>{const kind=NODE.kind;if(!ME.oses.find(o=>o.id===OS&&o[kind]))OS=(ME.oses.find(o=>o[kind])||{}).id;
    $("osg").innerHTML=ME.oses.map(o=>`<button type="button" class="os ${o.id===OS?"on":""} ${o[kind]?"":"dis"}" data-os="${o.id}">${osLogo(o,32)}<span>${esc(o.name)}</span></button>`).join("");
    $("ndl").innerHTML=nodes.map(n=>`<div class="nd ${n.id===NODE.id?"on":""}" data-n="${n.id}"><div><b>${esc(n.name)}</b><small>${n.kind.toUpperCase()}${n.region?" · "+esc(n.region):""}</small></div><span class="pill ${n.free===null||n.free>0?"p-ok":"p-warn"}">${n.free===null?"Available":n.free+" free"}</span></div>`).join("");
    $("osg").querySelectorAll("[data-os]").forEach(x=>x.onclick=()=>{if(x.classList.contains("dis"))return;OS=x.dataset.os;draw()});
    $("ndl").querySelectorAll("[data-n]").forEach(x=>x.onclick=()=>{NODE=nodes.find(n=>String(n.id)===x.dataset.n);draw()});
    $("sum").textContent=`${ME.specs.vcpus} vCPU · ${ME.specs.ramGb} GB RAM · ${ME.specs.diskGb} GB disk · ${kind==="kvm"?"KVM virtual machine":"LXC container"}`};
  modal(`<h3>Create a server</h3><p id="sum"></p><div class="lbl">Location / node</div><div class="nodes" id="ndl"></div><div class="lbl">Operating system</div><div class="osg" id="osg"></div><button class="btn btn-p full" id="go">Create server</button>`,1);draw();
  $("go").onclick=()=>doClaim({os:OS,nodeId:NODE.id,kind:NODE.kind})}
async function doClaim(body){const b=$("go");if(b)b.disabled=true;try{const r=await api("/claim","POST",body||{});closeM();ME=await api("/me");await load();
  if(r.machine.status==="ready")showCred(r.machine);else toast("Provisioning your server…")}catch(e){toast(e.message);if(b)b.disabled=false}}
function showCred(m){modal(`<h3>${osLogo(m,28)} Your server is ready</h3><p>Use these details to sign in to the web terminal.</p><div class="cred"><span>Server ID</span><b>${esc(m.publicId)}</b></div><div class="cred"><span>Password</span><b>${esc(m.password)}</b></div><br><button class="btn btn-p full" id="cc">Copy login</button>`);
  $("cc").onclick=()=>copy(`Server ID: ${m.publicId}\nPassword: ${m.password}`)}
boot();