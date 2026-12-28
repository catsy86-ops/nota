# Skrót przypina dokładny obraz; nowszy proponuje Dependabot.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
# Zależności z lockfile, żeby kolejne budowy dawały te same wersje.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY core.js server.js ./
# Serwer działa jako zwykły użytkownik, nie root; katalog danych musi do niego należeć.
RUN mkdir -p /data && chown node:node /data
# Produkcja: klucze VAPID tylko ze zmiennych środowiska, bez trybu ALLOW_NO_AUTH.
ENV NODE_ENV=production PORT=4455 DATA_DIR=/data
# PUSH_TOKEN, ALLOWED_ORIGINS, VAPID_PUBLIC_KEY i VAPID_PRIVATE_KEY podaj przy `docker run -e`; zamiast kluczy VAPID wystarczy dotychczasowy vapid.json w /data.
USER node
VOLUME /data
EXPOSE 4455
HEALTHCHECK --interval=60s --timeout=5s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
CMD ["node", "server.js"]
