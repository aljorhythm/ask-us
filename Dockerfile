# ask-us's own app (app/), as it's hosted. Node runs the TypeScript as it is, so nothing is built.
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY src src
COPY app app
# The pages it serves to agents.
COPY README.md product.md ./
COPY docs/adding-it.md docs/design.md docs/
USER node
# Node itself, not npm: it gets the signal to stop, and finishes the requests in hand.
CMD ["node", "app/hosted.ts"]
