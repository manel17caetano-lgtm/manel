import { createClient } from "@supabase/supabase-js";

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const sb = URL_ && KEY ? createClient(URL_, KEY) : null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const stars = (v) => "★".repeat(Math.round(v)) + "☆".repeat(5 - Math.round(v));
const plural = (n) => `${n} ${n === 1 ? "avaliação" : "avaliações"}`;
const PAGE = 24;
const COLORS = ["#1d4ea0", "#0b7a8a", "#c2410c", "#9d174d", "#7c2d12", "#3f6212", "#b45309", "#991b1b", "#312e81", "#0f766e", "#1e3a8a", "#a16207"];
const color = (id) => COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

let R = [];              // restaurantes
let P = {};              // fotografias livres (Wikimedia Commons), por restaurante
let stats = new Map();   // restaurant -> {n, avg}
let shown = PAGE, cur = null, pick = 0, user = null;

// ---------- dados ----------
async function loadRestaurants() {
  const [res, pr] = await Promise.all([fetch("/restaurants.json"), fetch("/fotos.json").catch(() => null)]);
  R = await res.json();
  try {
    if (pr?.ok) {
      const j = await pr.json();
      for (const k in j) if (/^https:\/\/upload\.wikimedia\.org\//.test(j[k].img) && /^https:\/\//.test(j[k].url)) P[k] = j[k];
    }
  } catch {}
  const freg = [...new Set(R.map((r) => r.f).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt"));
  const count = new Map();
  R.forEach((r) => r.c.forEach((c) => count.set(c, (count.get(c) || 0) + 1)));
  const cuis = [...count].filter(([, n]) => n >= 3).map(([c]) => c).sort((a, b) => a.localeCompare(b, "pt"));
  fill($("fb"), "Todas as freguesias", freg);
  fill($("fc"), "Todas as cozinhas", cuis);
  restoreFilters();
}

async function loadStats() {
  if (!sb) return;
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("review_stats").select("restaurant,n,avg").range(from, from + 999);
    if (error) throw error;
    all.push(...data);
    if (data.length < 1000) break;
  }
  stats = new Map(all.map((s) => [s.restaurant, s]));
}

const fill = (el, label, vals) => (el.innerHTML = `<option value="">${label}</option>` + vals.map((v) => `<option>${esc(v)}</option>`).join(""));

function restoreFilters() {
  try {
    const s = JSON.parse(localStorage.getItem("gl-f") || "{}");
    for (const k of ["q", "fb", "fc", "fo"]) if (s[k] != null) $(k).value = s[k];
  } catch {}
}

// ---------- lista ----------
function filtered() {
  const q = $("q").value.trim().toLowerCase(), b = $("fb").value, c = $("fc").value, o = $("fo").value;
  try { localStorage.setItem("gl-f", JSON.stringify({ q: $("q").value, fb: b, fc: c, fo: o })); } catch {}
  const L = R.filter((r) => (!b || r.f === b) && (!c || r.c.includes(c)) && (!q || (r.n + " " + r.a).toLowerCase().includes(q)))
    .map((r) => ({ r, s: stats.get(r.id) || { n: 0, avg: 0 } }));
  const sorts = {
    nota: (x, y) => y.s.avg - x.s.avg || y.s.n - x.s.n || !!P[y.r.id] - !!P[x.r.id] || x.r.n.localeCompare(y.r.n, "pt"),
    num: (x, y) => y.s.n - x.s.n || y.s.avg - x.s.avg,
    nome: (x, y) => x.r.n.localeCompare(y.r.n, "pt"),
  };
  return L.sort(sorts[o] || sorts.nota);
}

function render() {
  const L = filtered();
  $("count").textContent = `${L.length.toLocaleString("pt-PT")} ${L.length === 1 ? "restaurante" : "restaurantes"}`;
  $("grid").innerHTML = L.length
    ? L.slice(0, shown).map(({ r, s }) => `<button class="card" data-id="${esc(r.id)}">
${P[r.id] ? `<div class="pic photo"><img src="${esc(P[r.id].img)}" alt="Fotografia de ${esc(r.n)}" loading="lazy">` : `<div class="pic" style="background:${color(r.id)}">${esc(r.n[0])}`}${r.f ? `<small>${esc(r.f)}</small>` : ""}</div>
<div class="body"><h3>${esc(r.n)}</h3><div class="meta">${esc(r.c.join(", ") || "Restaurante")}</div>
<div class="score"><span class="big">${s.n ? s.avg.toFixed(1) : "–"}</span><span class="stars">${stars(s.avg)}</span><span class="meta">${plural(s.n)}</span></div>
${r.a ? `<div class="meta">${esc(r.a)}</div>` : ""}</div></button>`).join("")
    : `<div class="empty">Nenhum restaurante corresponde à pesquisa.</div>`;
  $("more").hidden = L.length <= shown;
}

// ---------- detalhe ----------
async function openDetail(id) {
  const r = R.find((x) => x.id === id);
  if (!r) return;
  cur = r; pick = 0; drawPick();
  $("fm").textContent = sb ? "" : "As avaliações ainda não estão ligadas a uma base de dados.";
  const ph = P[r.id];
  $("dhead").style.background = ph ? `linear-gradient(rgba(8,16,36,.15),rgba(8,16,36,.75)),url("${ph.img}") center/cover` : color(r.id);
  $("dhead").classList.toggle("photo", !!ph);
  $("dcred").innerHTML = ph ? `Fotografia: ${/^https?:/.test(ph.by) ? "origem externa" : esc(ph.by)} · <a href="${esc(ph.url)}" target="_blank" rel="noopener">${esc(ph.lic)}</a>, via Wikimedia Commons` : "";
  $("dname").textContent = r.n;
  $("dmeta").textContent = [r.c.join(", "), r.f, r.a].filter(Boolean).join(" · ");
  const links = [];
  if (r.lat) links.push(`<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.n)}%20${r.lat},${r.lon}" target="_blank" rel="noopener">Ver no mapa</a>`);
  if (/^https?:\/\//.test(r.w)) links.push(`<a href="${esc(r.w)}" target="_blank" rel="noopener">Site</a>`);
  if (r.p) links.push(`<span>Tel. ${esc(r.p)}</span>`);
  if (r.h) links.push(`<span>Horário: ${esc(r.h)}</span>`);
  $("dlinks").innerHTML = links.join("");
  drawWho();
  if (!$("dlg").open) $("dlg").showModal();
  if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
  await loadReviews();
}

async function loadReviews() {
  const r = cur;
  let rows = [];
  if (sb) {
    const { data, error } = await sb.from("reviews").select("id,rating,author,body,user_id,created_at")
      .eq("restaurant", r.id).order("created_at", { ascending: false }).limit(200);
    if (error) $("fm").textContent = "Não foi possível carregar as avaliações.";
    else rows = data;
  }
  if (cur !== r) return;
  const n = rows.length, avg = n ? rows.reduce((a, x) => a + x.rating, 0) / n : 0;
  $("davg").textContent = n ? avg.toFixed(1) : "–";
  $("dstars").textContent = stars(avg);
  $("dnum").textContent = n ? plural(n) : "Ainda sem avaliações. Sê o primeiro!";
  $("ddist").innerHTML = n ? [5, 4, 3, 2, 1].map((k) => {
    const c = rows.filter((v) => v.rating === k).length;
    return `<div class="row"><span>${k} ★</span><div class="track"><i style="width:${(c / n) * 100}%"></i></div><span>${c}</span></div>`;
  }).join("") : "";
  $("drevs").innerHTML = rows.map((v) => `<div class="rev"><b>${esc(v.author)}</b> <span class="stars">${stars(v.rating)}</span>${v.user_id ? "" : '<span class="tag">anónima</span>'}
<div class="meta">${new Date(v.created_at).toLocaleDateString("pt-PT")}${user && v.user_id === user.id ? ` · <button class="linkbtn" data-del="${esc(v.id)}">apagar</button>` : ""}</div><p>${esc(v.body)}</p></div>`).join("");
}

function drawPick() {
  $("pick").innerHTML = [1, 2, 3, 4, 5].map((k) => `<button type="button" role="radio" aria-checked="${k === pick}" aria-label="${k} estrelas" data-k="${k}" class="${k <= pick ? "on" : ""}">★</button>`).join("");
}

function drawWho() {
  $("who").textContent = user ? `Vais publicar com a tua conta (${user.email}).` : "Vais publicar como anónimo. Entra para assinar com a tua conta.";
  $("login").textContent = user ? "Sair" : "Entrar";
}

// ---------- eventos ----------
$("grid").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) openDetail(c.dataset.id); });
$("more").addEventListener("click", () => { shown += PAGE * 2; render(); });
for (const k of ["q", "fb", "fc", "fo"]) $(k).addEventListener("input", () => { shown = PAGE; render(); });
$("x").addEventListener("click", () => $("dlg").close());
$("dlg").addEventListener("click", (e) => { if (e.target === $("dlg")) $("dlg").close(); });
$("dlg").addEventListener("close", () => { cur = null; history.replaceState(null, "", location.pathname); });
$("pick").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { pick = +b.dataset.k; drawPick(); } });
$("drevs").addEventListener("click", async (e) => {
  const id = e.target.dataset?.del;
  if (!id) return;
  await sb.from("reviews").delete().eq("id", id);
  await Promise.all([loadReviews(), loadStats()]); render();
});
try { const n = localStorage.getItem("gl-n"); if (n) $("fn").value = n; } catch {}

$("f").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!pick) return void ($("fm").textContent = "Escolhe uma nota de 1 a 5 estrelas.");
  if (!sb) return void ($("fm").textContent = "As avaliações ainda não estão ligadas a uma base de dados.");
  const author = $("fn").value.trim() || (user ? user.email.split("@")[0] : "Anónimo");
  const body = $("ft").value.trim();
  if (body.length < 3) return void ($("fm").textContent = "Escreve pelo menos umas palavras.");
  $("send").disabled = true; $("fm").textContent = "A publicar…";
  const { error } = await sb.from("reviews").insert({ restaurant: cur.id, rating: pick, author, body, user_id: user?.id ?? null });
  $("send").disabled = false;
  if (error) return void ($("fm").textContent = error.message.includes("Demasiadas") || error.message.includes("24 horas") ? error.message : "Não foi possível publicar. Tenta outra vez.");
  try { if ($("fn").value.trim()) localStorage.setItem("gl-n", $("fn").value.trim()); } catch {}
  $("ft").value = ""; pick = 0; drawPick();
  $("fm").textContent = "Obrigado! A tua avaliação foi publicada.";
  await Promise.all([loadReviews(), loadStats()]); render();
});

$("login").addEventListener("click", async () => {
  if (!sb) return;
  if (user) { await sb.auth.signOut(); return; }
  $("am").textContent = ""; $("auth").showModal();
});
$("ac").addEventListener("click", () => $("auth").close());
$("af").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("am").textContent = "A enviar…";
  const { error } = await sb.auth.signInWithOtp({ email: $("ae").value.trim(), options: { emailRedirectTo: location.origin } });
  $("am").textContent = error ? "Não foi possível enviar o link. Confirma o email." : "Link enviado! Abre o teu email para entrar.";
});

window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (id && id !== cur?.id) openDetail(id); });

// ---------- arranque ----------
(async () => {
  if (!sb) $("status").textContent = "Modo de demonstração: avaliações desligadas.";
  if (sb) {
    const { data } = await sb.auth.getSession();
    user = data.session?.user ?? null;
    sb.auth.onAuthStateChange((_ev, session) => { user = session?.user ?? null; drawWho(); if (cur) loadReviews(); });
  }
  drawWho();
  try { await loadRestaurants(); } catch { $("count").textContent = "Não foi possível carregar os restaurantes."; return; }
  render();
  try { await loadStats(); render(); } catch { $("status").textContent = "Não foi possível carregar as notas."; }
  const id = location.hash.slice(1);
  if (id) openDetail(id);
})();
