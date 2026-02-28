FROM node:18-alpine

WORKDIR /app

# Install dependencies first (layer caching)
COPY package.json .
RUN npm install --production

# Copy source
COPY src/ ./src/

# Non-root user for security
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3001

CMD ["node", "src/index.js"]
