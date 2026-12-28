# Skrót przypina dokładny obraz; nowszy proponuje Dependabot.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
# Zależności z lockfile (Q2.3), żeby kolejne budowy dawały te same wersje; bez skryptów instalacji (S5.6).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.js ./
ENV NODE_ENV=production PORT=4444
# Serwer działa jako zwykły użytkownik, nie root (Q2.3) — niczego nie zapisuje na dysk.
USER node
EXPOSE 4444
HEALTHCHECK --interval=60s --timeout=5s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT}/" >/dev/null || exit 1
CMD ["node", "server.js"]
