import {fileURLToPath} from 'node:url';

const allowedDevOrigins=(process.env.CALLE10_DEV_ORIGINS||'').split(',').map(host=>host.trim()).filter(Boolean);

export default {
  agentRules: false,
  devIndicators: false,
  allowedDevOrigins,
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  outputFileTracingIncludes: {
    '/map-runtime/*': ['./node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs','./node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs'],
  },
  experimental: {cpus: 1},
};
