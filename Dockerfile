FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

# 先装依赖，利用缓存
COPY backend/package.json backend/package-lock.json ./backend/
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd backend && npm ci --omit=optional && cd ../frontend && npm ci

# 再拷贝源码并构建
COPY backend ./backend
COPY frontend ./frontend
RUN cd backend && npm run build \
 && cd ../frontend && npm run build \
 && rm -rf ../backend/public \
 && cp -r dist ../backend/public

# 魔搭创空间要求监听 0.0.0.0:7860
ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "node backend/scripts/ensure-schema.js && node --env-file=backend/.env.render backend/dist/main.js"]
