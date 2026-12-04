'use client';

import {useEffect,useRef,useState} from 'react';

const intervalMs=10000;

function hasDeviceNotifications(){
 return window.isSecureContext&&'Notification' in window&&'serviceWorker' in navigator;
}

export function useOrderAlerts(db,userId,refreshOrders){
 const [count,setCount]=useState(0),[permission,setPermission]=useState('unavailable');
 const [deviceError,setDeviceError]=useState(false);
 const refreshRef=useRef(refreshOrders);
 refreshRef.current=refreshOrders;

 useEffect(()=>{
  if(!userId){setCount(0);return;}
  setPermission(hasDeviceNotifications()?Notification.permission:'unavailable');
  let active=true,requestPending=false,known=null;
  async function poll(){
   if(!active||requestPending)return;
   requestPending=true;
   try {
    const authorization=await db.rpc('is_admin');
    if(!active||authorization.error||!authorization.data)return;
    const {data,error}=await db.from('orders').select('id,created_at').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
    if(!active||error)return;
    const current=new Set(data.map(order=>order.id));
    if(known===null){known=current;return;}
    const incoming=data.filter(order=>!known.has(order.id));
    known=current;
    if(!incoming.length)return;
    setCount(value=>value+incoming.length);
    try{await refreshRef.current();}catch{/* Keep the alert available if the order list needs a manual retry. */}
    if(!active||!hasDeviceNotifications()||Notification.permission!=='granted')return;
    try{
     await navigator.serviceWorker.register('/admin-alerts.js',{scope:'/admin'});
     const worker=await navigator.serviceWorker.ready;
     if(!active)return;
     await worker.showNotification(incoming.length===1?'Nuevo pedido':`${incoming.length} pedidos nuevos`,{
      body:'Abre el panel de administración para revisar los detalles.',
      tag:'calle10-order-'+incoming[0].id,
      icon:'/icon.svg'
     });
    }catch{if(active)setDeviceError(true);}
   }catch{/* A temporary connection failure will be retried on the next check. */}
   finally{requestPending=false;}
  }
  poll();
  const timer=window.setInterval(poll,intervalMs);
  window.addEventListener('focus',poll);
  return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',poll);};
 },[db,userId]);

 async function enable(){
  if(!userId||!hasDeviceNotifications())return;
  setDeviceError(false);
  try{
   const result=await Notification.requestPermission();
   setPermission(result);
   if(result==='granted')await navigator.serviceWorker.register('/admin-alerts.js',{scope:'/admin'});
  }catch{setDeviceError(true);}
 }

 let description='Avisos de pedidos activos mientras el panel está abierto.';
 if(deviceError)description='El navegador no pudo mostrar avisos del dispositivo. Los avisos en el panel siguen activos.';
 else if(permission==='granted')description='Avisos del dispositivo y del panel activos.';
 else if(permission==='denied')description='Puedes permitir avisos en los ajustes del navegador. El panel sigue mostrando pedidos nuevos.';
 else if(permission==='unavailable')description='Avisos en el panel activos. Los avisos del dispositivo requieren HTTPS y un navegador compatible.';

 return {count,clear:()=>setCount(0),enable,canEnable:permission==='default'||(permission==='granted'&&deviceError),description};
}
