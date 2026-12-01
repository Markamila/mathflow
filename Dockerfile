FROM node:22-bookworm-slim AS web-build
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libgl1 libglib2.0-0 libstdc++6 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=web-build /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir setuptools wheel && python -m pip install --no-cache-dir -r requirements.txt
RUN useradd --create-home --uid 10001 mathflow
COPY --chown=mathflow:mathflow server.mjs auth.mjs recognition.mjs model-progress.mjs recognition_worker.py word_export.py ./
COPY --chown=mathflow:mathflow public ./public
COPY --from=web-build --chown=mathflow:mathflow /app/public/dist ./public/dist
ENV HOST=0.0.0.0 PORT=10000 MATHFLOW_PYTHON=/usr/local/bin/python MATHFLOW_CPU_THREADS=2 PYTHONUNBUFFERED=1 HOME=/home/mathflow
USER mathflow
EXPOSE 10000
CMD ["node", "server.mjs"]
