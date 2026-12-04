import {createClient} from '@supabase/supabase-js';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_KEY;
export const db=url&&key?createClient(url,key,{auth:{flowType:'pkce'}}):null;
export function createAdminClient(){
 if(!url||!key)return null;
 const storage={
  getItem:name=>typeof window==='undefined'?null:window.sessionStorage.getItem(name),
  setItem:(name,value)=>{if(typeof window!=='undefined')window.sessionStorage.setItem(name,value);},
  removeItem:name=>{if(typeof window!=='undefined')window.sessionStorage.removeItem(name);}
 };
 return createClient(url,key,{auth:{storage,storageKey:'calle10-admin-session',detectSessionInUrl:false}});
}
export const whatsapp=process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;
export const storeDefaults={
 name:'CALLE 10',city:'Cartagena, Colombia',intro:'Elige tu talla y arma tu pedido en Cartagena.',
 whatsapp:whatsapp||'',pickup:process.env.NEXT_PUBLIC_PICKUP_DETAILS||'',
 delivery_note:'Costo de domicilio pendiente de confirmación.',instagram:'',facebook:''
};
export async function getStoreSettings(client=db){
 const result=await client.from('store_settings').select('*').eq('id',true).maybeSingle();
 if(!result.data)return result;
 return {...result,data:Object.fromEntries(Object.keys(storeDefaults).map(key=>[key,result.data[key]??storeDefaults[key]]))};
}
export const money=n=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(n);
export const examples=[
 {id:'camiseta',name:'Camiseta oversize',category:'Ropa',price:79900,image:'/assets/camiseta.jpg',description:'Camiseta negra de corte amplio, cuello redondo y estampado pequeño al frente.',material:'Algodón',care:'Lavar al revés con agua fría.',variants:['S','M','L','XL'].map(size=>({size,stock:5}))},
 {id:'tenis',name:'Tenis retro',category:'Tenis',price:189900,image:'/assets/tenis.jpg',description:'Tenis de perfil bajo en negro y crema, con cordones y suela contrastante.',care:'Limpiar con un paño suave y húmedo.',variants:['37','38','39','40','41','42'].map(size=>({size,stock:5}))},
 {id:'gorra',name:'Gorra Cartagena',category:'Ropa',price:49900,image:'/assets/gorra.jpg',description:'Gorra negra de visera curva con bordado frontal y cierre ajustable.',variants:[{size:'Única',stock:5}]}
];
