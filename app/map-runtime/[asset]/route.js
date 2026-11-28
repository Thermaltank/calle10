import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

export const runtime='nodejs';

const assets=new Set(['maplibre-gl-worker.mjs','maplibre-gl-shared.mjs']);

export async function GET(_request,{params}){
 const {asset}=await params;
 if(!assets.has(asset))return new Response(null,{status:404});
 const source=await readFile(join(process.cwd(),'node_modules','maplibre-gl','dist',asset));
 return new Response(source,{headers:{
  'Content-Type':'text/javascript; charset=utf-8',
  'Cache-Control':'public, max-age=3600',
  'X-Content-Type-Options':'nosniff'
 }});
}
