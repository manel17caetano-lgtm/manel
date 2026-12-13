// Descarrega todos os restaurantes do concelho de Lisboa a partir do OpenStreetMap
// (API Overpass) e grava-os em public/restaurants.json, já com a freguesia.
// Uso: npm run restaurantes
// Com --se-falhar-continua (usado no build), se a API falhar mantém o ficheiro atual.

import { writeFile, readFile } from "node:fs/promises";

const OUT = new URL("../public/restaurants.json", import.meta.url);
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const keepOnFail = process.argv.includes("--se-falhar-continua");

// Concelho de Lisboa = admin_level 7; freguesias = admin_level 8.
const QUERY = `
[out:json][timeout:180];
area["boundary"="administrative"]["admin_level"="7"]["name"="Lisboa"]->.lx;
rel(area.lx)["boundary"="administrative"]["admin_level"="8"];
map_to_area->.fr;
foreach.fr->.f(
  .f out tags;
  nwr(area.f)["amenity"="restaurant"]["name"];
  out center tags;
);
`;

const CUISINE = {
  portuguese: "Portuguesa", regional: "Portuguesa", seafood: "Marisco", fish: "Peixe",
  italian: "Italiana", pizza: "Pizzaria", japanese: "Japonesa", sushi: "Japonesa",
  chinese: "Chinesa", indian: "Indiana", nepalese: "Nepalesa", thai: "Tailandesa",
  vietnamese: "Vietnamita", korean: "Coreana", asian: "Asiática", brazilian: "Brasileira",
  mexican: "Mexicana", burger: "Hambúrgueres", american: "Americana", steak_house: "Grelhados",
  grill: "Grelhados", barbecue: "Grelhados", chicken: "Frango", vegetarian: "Vegetariana",
  vegan: "Vegetariana", mediterranean: "Mediterrânica", french: "Francesa", spanish: "Espanhola",
  tapas: "Petiscos", greek: "Grega", turkish: "Turca", kebab: "Kebab", lebanese: "Libanesa",
  middle_eastern: "Médio Oriente", african: "Africana", cape_verdean: "Cabo-verdiana",
  angolan: "Angolana", mozambican: "Moçambicana", goan: "Goesa", peruvian: "Peruana",
  argentinian: "Argentina", international: "Internacional", fusion: "Fusão",
  sandwich: "Sandes", international_fusion: "Fusão", ukrainian: "Ucraniana", georgian: "Georgiana",
};

async function query() {
  let lastErr;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "garfo-lisboa-build" },
        body: "data=" + encodeURIComponent(QUERY),
        signal: AbortSignal.timeout(200_000),
      });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      console.warn("Falhou", url, e.message);
    }
  }
  throw lastErr;
}

function addr(t) {
  const rua = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  return [rua, t["addr:postcode"]].filter(Boolean).join(", ");
}

function cuisines(t) {
  const out = new Set();
  for (const raw of (t.cuisine || "").split(/[;,]/)) {
    const k = raw.trim().toLowerCase();
    if (!k) continue;
    out.add(CUISINE[k] || k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
  }
  return [...out];
}

async function main() {
  const data = await query();
  const seen = new Map();
  let freguesia = "";
  for (const el of data.elements) {
    if (el.type === "area") {
      freguesia = el.tags?.name || "";
      continue;
    }
    const t = el.tags || {};
    const id = el.type[0] + el.id;
    if (seen.has(id)) continue;
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    seen.set(id, {
      id,
      n: t.name,
      f: freguesia || t["addr:suburb"] || "",
      c: cuisines(t),
      a: addr(t),
      lat: lat && +lat.toFixed(5),
      lon: lon && +lon.toFixed(5),
      w: t.website || t["contact:website"] || "",
      p: t.phone || t["contact:phone"] || "",
      h: t.opening_hours || "",
    });
  }
  const list = [...seen.values()].sort((a, b) => a.n.localeCompare(b.n, "pt"));
  if (list.length < 100) throw new Error(`Só vieram ${list.length} restaurantes, algo está errado.`);
  await writeFile(OUT, JSON.stringify(list));
  console.log(`Gravados ${list.length} restaurantes em public/restaurants.json`);
}

main().catch(async (e) => {
  console.error("Não foi possível descarregar os restaurantes:", e.message);
  if (keepOnFail) {
    const cur = JSON.parse(await readFile(OUT, "utf8").catch(() => "[]"));
    console.warn(`A continuar com o ficheiro atual (${cur.length} restaurantes).`);
    process.exit(0);
  }
  process.exit(1);
});
