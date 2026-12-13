# Garfo Lisboa

Site de avaliações de restaurantes em Lisboa.

- **Restaurantes**: 4104 restaurantes do concelho de Lisboa, da [Overture Maps Foundation](https://overturemaps.org) (que inclui o OpenStreetMap), com a freguesia de cada um. Estão em `public/restaurants.json`; para atualizar, corre `npm run restaurantes` (precisa de Python com `pyarrow` e `shapely`).
- **Fotografias**: só fotos com licença livre do [Wikimedia Commons](https://commons.wikimedia.org), com autor e licença mostrados no site (`public/fotos.json`). Os restaurantes sem foto mostram a inicial numa cor.
- **Avaliações**: guardadas no [Supabase](https://supabase.com). Qualquer pessoa pode avaliar, anónima ou com conta (login por link no email, sem palavra-passe).
- **Alojamento**: [Vercel](https://vercel.com).

## Pôr online (uma vez)

1. **Supabase**: cria um projeto grátis em supabase.com. No *SQL Editor*, cola o conteúdo de `supabase/schema.sql` e carrega em *Run*.
   Em *Authentication > URL Configuration*, põe em *Site URL* o endereço do site (ex. `https://garfo-lisboa.vercel.app`).
   Em *Project Settings > API* copia o *Project URL* e a chave *anon public*.
2. **Vercel**: em vercel.com, *Add New > Project*, importa este repositório do GitHub.
   Em *Environment Variables* adiciona `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` com os valores do passo 1. Carrega em *Deploy*.

## Trabalhar localmente

```bash
npm install
cp .env.example .env.local   # e preenche
npm run dev
```

Sem as variáveis do Supabase o site funciona em modo de demonstração, só com a lista de restaurantes.

Dados dos restaurantes: Overture Maps Foundation (CDLA-Permissive 2.0 e ODbL; inclui © contribuidores do OpenStreetMap). Fotografias: Wikimedia Commons, cada uma com a sua licença.
