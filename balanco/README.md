# Balanço – Diário de Energia (PWA)

App web instalável (PWA), em português, que funciona offline e guarda tudo no próprio aparelho (IndexedDB).

- **TMB manual soberano** com ajuste fino (campo + botões −10/−5/−1/+1/+5/+10). A fórmula Mifflin-St Jeor é só uma sugestão aplicada por botão.
- **Atividade / estilo de vida** (níveis prontos, fator ou kcal personalizados, liga/desliga), somado como TMB × (fator − 1).
- **TEF dinâmico** pelos macros do dia (padrão P 25%, C 8%, G 2%, A 15%, editável e com liga/desliga).
- **Exercícios** por dia (nome, kcal, duração) + lançamento rápido de kcal.
- **Diário alimentar** por data com Proteína, Carboidrato, Gordura e Álcool (4/4/9/7 kcal/g, ajuste manual de kcal opcional).
- **Meus alimentos**: criar, editar, buscar, favoritar, excluir e lançar por porções.
- **Peso corporal** separado (data, kg, % gordura, observação), gráfico e histórico; não mexe no TMB.
- **Resumo do dia**: consumido (g e %), gasto linha a linha e balanço (déficit/superávit).
- Salvamento automático com indicador, **backup JSON** (exportar/importar).

## Rodar

```bash
npm install
npm run dev       # desenvolvimento em http://localhost:5173
npm test          # testes dos cálculos
npm run build     # gera dist/ (pronto para hospedar em qualquer servidor estático HTTPS)
npm run preview   # serve o build em http://localhost:4173 (com service worker)
```

O service worker só roda no build (`npm run build` + `npm run preview` ou hospedado). Os caminhos são relativos, então funciona em qualquer subpasta (ex.: GitHub Pages).

## Instalar no celular

Hospede a pasta `dist/` em HTTPS (GitHub Pages, Netlify, Vercel…), abra o endereço e:
- **iPhone (Safari):** Compartilhar → “Adicionar à Tela de Início”.
- **Android (Chrome):** menu ⋮ → “Instalar app”.

## Estrutura

- `public/manifest.json`, `public/service-worker.js`, `public/icons/` (ícones; `npm run icons` regenera os PNG a partir dos SVG)
- `src/lib/energy.ts`: todas as contas (kcal, TEF, atividade, Mifflin, resumo do dia) + `energy.test.ts`
- `src/lib/data.ts`: modelo padrão, validação, backup · `src/lib/storage.ts`: IndexedDB (fallback localStorage)
- `src/store.tsx`: estado + salvamento automático · `src/pages/`: Hoje, Alimentos, Peso, Ajustes
