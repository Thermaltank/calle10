import {fileURLToPath} from 'node:url';

const allowedDevOrigins=(process.env.CALLE10_DEV_ORIGINS||'').split(',').map(host=>host.trim()).filter(Boolean);

export default {
  agentRules: false,
  devIndicators: false,
  allowedDevOrigins,
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  async headers(){
    return [
      {source:'/:path*',headers:[
        {key:'Content-Security-Policy',value:"frame-ancestors 'none'; object-src 'none'; base-uri 'self'"},
        {key:'X-Content-Type-Options',value:'nosniff'},
        {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
        {key:'Permissions-Policy',value:'geolocation=(), camera=(), microphone=()'},
      ]},
      {source:'/admin/:path*',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow'},{key:'Cache-Control',value:'private, no-store'}]},
    ];
  },
  experimental: {cpus: 1},
};
