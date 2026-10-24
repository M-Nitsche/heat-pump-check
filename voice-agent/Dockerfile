# The chat and voice agent as a LiveKit Cloud container. Built from the folder deploy.mjs
# stages: this package at the root (LiveKit looks for @livekit/agents there), the agent in
# voice-agent/, and the few files it imports from the app in src/. Run `npm run voice:deploy`.
FROM node:22-slim

# Slim images have no CA certificates; without them the agent can't reach LiveKit or OpenAI.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts
COPY voice-agent/ voice-agent/
COPY src/ src/

RUN chown -R node:node /app
USER node
CMD ["npx", "tsx", "voice-agent/agent.ts", "start"]
