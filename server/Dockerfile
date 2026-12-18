FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY src ./src
COPY public ./public
RUN mkdir -p /app/branding /app/uploads && chown -R node:node /app/branding /app/uploads
USER node
EXPOSE 3000
CMD ["node", "src/index.js"]
