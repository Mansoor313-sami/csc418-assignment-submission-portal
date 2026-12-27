FROM node:22-alpine

WORKDIR /app

# The portal has no npm packages, so copying the source is the whole install.
COPY package.json ./
COPY server ./server
COPY web ./web
COPY tests ./tests

# The node user owns only the two folders the portal and the tests write to.
RUN mkdir -p /data /app/reports && chown node:node /data /app/reports

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data

# The pipeline passes these so the running portal can show its own version.
ARG APP_COMMIT=local
ARG APP_BUILD=local
ENV APP_COMMIT=$APP_COMMIT APP_BUILD=$APP_BUILD

USER node
EXPOSE 3000
CMD ["node", "server/server.mjs"]
