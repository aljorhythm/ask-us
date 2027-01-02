# ask-us's own app (app/), as it's hosted. Node runs the TypeScript as it is. Only the page at /app is built.
FROM node:26-slim AS web
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --ignore-scripts
COPY src src
COPY app app
COPY web web
RUN npm run build:web

FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY src src
COPY app app
COPY --from=web /app/dist/page dist/page
# The pages it serves to agents.
COPY README.md product.md ./
COPY docs/adding-it.md docs/design.md docs/words.md docs/
USER node
# Node itself, not npm: it gets the signal to stop, and finishes the requests in hand.
CMD ["node", "app/hosted.ts"]
