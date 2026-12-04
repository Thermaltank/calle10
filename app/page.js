import {cache} from 'react';
import {cookies} from 'next/headers';
import {createClient} from '@supabase/supabase-js';
import {examples,getStoreSettings,storeDefaults} from './data';
import Store from './storefront';

export const dynamic='force-dynamic';

const getPageData=cache(async()=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_KEY;
 if(!url||!key)return {settings:storeDefaults,products:examples,demo:true};

 const client=createClient(url,key,{
  auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store',signal:AbortSignal.timeout(8000)})}
 });
 const [configuration,catalog]=await Promise.all([
  getStoreSettings(client),
  (async()=>{
   const result=await client.rpc('catalog_with_details');
   return result.error?.code==='PGRST202'?client.rpc('catalog'):result;
  })()
 ]);
 const missingSettings=['42P01','PGRST205'].includes(configuration.error?.code);
 const settings=configuration.error&&!missingSettings?null:configuration.data||storeDefaults;
 return {settings,products:catalog.data||[],catalogError:Boolean(catalog.error),demo:false};
});

export async function generateMetadata(){
 const {settings}=await getPageData();
 return {title:settings?settings.name+' | Ropa urbana y tenis':'Tienda de ropa urbana'};
}

export default async function Home(){
 const [data,preferences]=await Promise.all([getPageData(),cookies()]);
 if(!data.settings)return <main><section><h1>Tienda</h1><p>No pudimos cargar la configuración. Recarga la página para volver a intentarlo.</p></section></main>;
 return <Store {...data} initialLanguage={preferences.get('calle10-language')?.value==='en'?'en':'es'}/>;
}
