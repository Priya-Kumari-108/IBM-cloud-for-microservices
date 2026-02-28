FROM node:18-alpine
WORKDIR /app
COPY package.json .
RUN npm install --production
COPY src/ ./src/
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser
EXPOSE 3004
CMD ["node", "src/index.js"]
