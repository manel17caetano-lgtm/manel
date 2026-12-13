"""Gera public/restaurants.json com os restaurantes de Lisboa a partir da Overture Maps.

Overture Maps Foundation (https://overturemaps.org): dados abertos (CDLA-Permissive 2.0 / ODbL)
que juntam OpenStreetMap e outras fontes. Cada restaurante recebe a freguesia em que está.

Uso:  pip install pyarrow shapely && python scripts/restaurantes_overture.py [RELEASE]
RELEASE é a pasta da versão da Overture, por ex. 2026-11-18.0 (vê as disponíveis em
https://docs.overturemaps.org/release/latest/).
"""
import sys, json
import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc
from shapely import wkb
from shapely.geometry import Point
from shapely.prepared import prep

RELEASE = sys.argv[1] if len(sys.argv) > 1 else "2026-11-18.0"
BASE = f"overturemaps-us-west-2/release/{RELEASE}"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
BOX = (pc.field("bbox", "xmin") > -9.30) & (pc.field("bbox", "xmax") < -9.05) & (pc.field("bbox", "ymin") > 38.65) & (pc.field("bbox", "ymax") < 38.82)

FR = "Ajuda,Alcântara,Alvalade,Areeiro,Arroios,Avenidas Novas,Beato,Belém,Benfica,Campo de Ourique,Campolide,Carnide,Estrela,Lumiar,Marvila,Misericórdia,Olivais,Parque das Nações,Penha de França,Santa Clara,Santa Maria Maior,Santo António,São Domingos de Benfica,São Vicente".split(",")
div = ds.dataset(f"{BASE}/theme=divisions/type=division_area/", filesystem=s3, format="parquet")
polys = [(x["names"]["primary"], prep(wkb.loads(x["geometry"])))
         for x in div.to_table(filter=BOX, columns=["names", "subtype", "geometry"]).to_pylist()
         if x["subtype"] == "locality" and x["names"]["primary"] in FR]
assert len(polys) == 24, f"esperava 24 freguesias, vieram {len(polys)}"

places = ds.dataset(f"{BASE}/theme=places/type=place/", filesystem=s3, format="parquet")
rows = places.to_table(filter=BOX, columns=["id", "names", "confidence", "websites", "phones", "addresses",
                                            "operating_status", "basic_category", "taxonomy", "bbox"]).to_pylist()
M={"portuguese":"Portuguesa","seafood":"Marisco","fish":"Peixe","italian":"Italiana","pizza":"Pizzaria","japanese":"Japonesa","sushi":"Japonesa","chinese":"Chinesa","indian":"Indiana","nepalese":"Nepalesa","thai":"Tailandesa","vietnamese":"Vietnamita","korean":"Coreana","asian":"Asiática","asian_fusion":"Fusão","brazilian":"Brasileira","mexican":"Mexicana","burger":"Hambúrgueres","american":"Americana","steakhouse":"Grelhados","barbecue":"Grelhados","chicken":"Frango","vegetarian":"Vegetariana","vegan":"Vegetariana","mediterranean":"Mediterrânica","french":"Francesa","spanish":"Espanhola","tapas":"Petiscos","tapas_bar":"Petiscos","greek":"Grega","turkish":"Turca","kebab":"Kebab","lebanese":"Libanesa","middle_eastern":"Médio Oriente","african":"Africana","cape_verdean":"Cabo-verdiana","angolan":"Angolana","mozambican":"Moçambicana","peruvian":"Peruana","argentine":"Argentina","international":"Internacional","fusion":"Fusão","sandwich_shop":"Sandes","fast_food":"Fast food","breakfast_and_brunch":"Brunch","brunch":"Brunch","bistro":"Bistrô","buffet":"Buffet","health_food":"Saudável","poke":"Poke","ramen":"Japonesa","noodles":"Asiática","dim_sum":"Chinesa","wok":"Asiática","pakistani":"Paquistanesa","bangladeshi":"Bangladeshi","georgian":"Georgiana","ukrainian":"Ucraniana","venezuelan":"Venezuelana","goan":"Goesa","halal":"Halal","gastropub":"Gastropub","seafood_market":"Marisco","grill":"Grelhados","hot_dog":"Cachorros","falafel":"Médio Oriente","hawaiian":"Havaiana","moroccan":"Marroquina","syrian":"Síria","israeli":"Israelita","persian_iranian":"Persa","russian":"Russa","german":"Alemã","british":"Britânica","irish":"Irlandesa","belgian":"Belga","swiss":"Suíça","caribbean":"Caribenha","colombian":"Colombiana","latin_american":"Latino-americana","cuban":"Cubana","ethiopian":"Etíope","senegalese":"Senegalesa","indonesian":"Indonésia","filipino":"Filipina","malaysian":"Malaia","taiwanese":"Taiwanesa","cantonese":"Chinesa","szechuan":"Chinesa","dumpling":"Asiática","european":"Europeia","modern_european":"Europeia","eastern_european":"Europeia de Leste","scandinavian":"Escandinava","australian":"Australiana","comfort_food":"Caseira","soup":"Sopas","salad":"Saladas","wrap":"Wraps","bagel":"Sandes","crepe":"Crepes","waffle":"Doces","dessert":"Doces","steak":"Grelhados","meat":"Carnes","chicken_wings":"Frango","acai_bowls":"Açaí","diner":"Snack-bar","cafeteria":"Cantina","food_court":"Praça de alimentação"}
def cuis(tx):
  if not tx or not tx["primary"]: return []
  k=tx["primary"].replace("_restaurant","")
  if k in("restaurant",): return []
  return [M.get(k, k.replace("_"," ").capitalize())]
out={}; seen=set()
for x in rows:
  if x["basic_category"] not in("restaurant","fast_food_restaurant"): continue
  if (x["confidence"] or 0)<0.6 or x["operating_status"] in("permanently_closed","temporarily_closed"): continue
  n=(x["names"] or {}).get("primary")
  if not n: continue
  lon,lat=x["bbox"]["xmin"],x["bbox"]["ymin"]
  p=Point(lon,lat); f=next((nm for nm,g in polys if g.contains(p)),None)
  if not f: continue
  key=(n.lower().strip(),round(lat,3),round(lon,3))
  if key in seen: continue
  seen.add(key)
  ad=(x["addresses"] or [{}])[0] or {}
  a=", ".join(v for v in [ad.get("freeform"),ad.get("postcode")] if v)
  out[x["id"]]={"id":"o"+x["id"][:16],"n":n.strip(),"f":f,"c":cuis(x["taxonomy"]) or (["Fast food"] if x["basic_category"]=="fast_food_restaurant" else []),"a":a,"lat":round(lat,5),"lon":round(lon,5),"w":(x["websites"] or [""])[0] or "","p":(x["phones"] or [""])[0] or "","h":""}
L=sorted(out.values(),key=lambda r:r["n"].lower())
assert len({r["id"] for r in L})==len(L)
json.dump(L,open("public/restaurants.json","w"),ensure_ascii=False,separators=(",",":"))
print(f"Gravados {len(L)} restaurantes em public/restaurants.json")
