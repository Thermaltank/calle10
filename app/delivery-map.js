'use client';

import {useEffect,useRef,useState} from 'react';

const cartagena=[-75.5144,10.3997];
const tileUrl=process.env.NEXT_PUBLIC_MAP_TILES_URL;
const mapStyle=tileUrl?{
 version:8,
 sources:{streets:{type:'raster',tiles:[tileUrl],tileSize:256,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}},
 layers:[{id:'streets',type:'raster',source:'streets'}]
}:'https://tiles.openfreemap.org/styles/liberty';

export default function DeliveryMap({position,onSelect}){
 const container=useRef(null);
 const centerSelection=useRef(null);
 const initialPoint=useRef(position);
 const selectPoint=useRef(onSelect);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 selectPoint.current=onSelect;

 useEffect(()=>{
  let map,active=true;
  import('maplibre-gl').then(module=>{
   if(!active)return;
   const {Map,Marker,NavigationControl,setWorkerUrl}=module.default||module;
   setWorkerUrl('/map-runtime/maplibre-gl-worker.mjs');
   const saved=initialPoint.current;
   map=new Map({container:container.current,style:mapStyle,center:saved?[saved.lng,saved.lat]:cartagena,zoom:saved?17:13,maxZoom:20,scrollZoom:false,dragRotate:false,pitchWithRotate:false});
   map.touchZoomRotate.disableRotation();
   map.addControl(new NavigationControl({showCompass:false}),'top-left');
   let marker;
   function place(rawPoint){
    const point=rawPoint.wrap();
    if(!marker){
     const pin=document.createElement('div');
     pin.className='delivery-map-pin';
     pin.setAttribute('aria-label','Punto de entrega seleccionado');
     marker=new Marker({element:pin,anchor:'bottom',draggable:true}).setLngLat(point).addTo(map);
     marker.on('dragend',()=>select(marker.getLngLat()));
    }else marker.setLngLat(point);
    return point;
   }
   function select(rawPoint){
    const point=place(rawPoint);
    selectPoint.current({lat:point.lat,lng:point.lng});
   }
   map.on('error',()=>{if(active)setError('Parte del mapa no cargó. También puedes escribir tu dirección.');});
   map.once('load',()=>{
    if(!active)return;
    if(saved)place(map.getCenter());
    map.on('click',event=>select(event.lngLat));
    centerSelection.current=()=>select(map.getCenter());
    setReady(true);setError('');
   });
  }).catch(()=>{if(active)setError('No pudimos abrir el mapa. Puedes escribir tu dirección.');});
  return()=>{
   active=false;
   centerSelection.current=null;
   map?.remove();
  };
 },[]);

 return <div className="stack">
  <p className="muted">Toca el mapa para marcar la entrada. Puedes acercar el mapa y mover el marcador.</p>
  <div ref={container} className="delivery-map" role="region" aria-label="Mapa para seleccionar el domicilio"/>
  {error&&<p role="status" className="muted">{error}</p>}
  <div className="row"><button type="button" className="secondary" disabled={!ready} onClick={()=>centerSelection.current?.()}>Usar centro del mapa</button>
   {position&&<strong role="status">Punto seleccionado</strong>}
  </div>
 </div>;
}
