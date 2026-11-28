'use client';
import {useEffect,useRef,useState} from 'react';
import {db,money} from './data';
import DeliveryMap from './delivery-map';

const checkoutCartKey='calle10-google-checkout-cart';
const hasGoogleAccount=user=>user?.identities?.some(identity=>identity.provider==='google');

export default function Store({products,settings,demo,catalogError}){
 const [filter,setFilter]=useState('Todo');
 const [search,setSearch]=useState(''),[sort,setSort]=useState('default');
 const [detail,setDetail]=useState(null);
 const [sizes,setSizes]=useState({}),[cart,setCart]=useState([]),[step,setStep]=useState('Carrito');
 const [shipping,setShipping]=useState('domicilio');
 const [addressMode,setAddressMode]=useState('mapa'),[position,setPosition]=useState(null),[locating,setLocating]=useState(false);
 const locationRequest=useRef(0);
 const [form,setForm]=useState({name:'',phone:'',address:'',reference:''});
 const [order,setOrder]=useState(null),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(''),[notice,setNotice]=useState('');
 const dialog=useRef(null), productDialog=useRef(null);
 useEffect(()=>{
  if(!db)return;
  let active=true;
  async function restoreCheckout(){
   try{
    const saved=JSON.parse(sessionStorage.getItem(checkoutCartKey)||'[]');
    if(!Array.isArray(saved)||!saved.length)return;
    // Supabase can return to Site URL without preserving the checkout query.
    const {data}=await db.auth.getSession();
    if(!active)return;
    sessionStorage.removeItem(checkoutCartKey);
    setCart(saved);
    const signedIn=hasGoogleAccount(data.session?.user);
    setStep(signedIn?'Entrega':'Carrito');
    if(!signedIn)setMessage('Continúa con Google para confirmar tu pedido.');
    if(!dialog.current.open)dialog.current.showModal();
    const url=new URL(window.location.href);
    if(url.searchParams.has('checkout')){
     url.searchParams.delete('checkout');
     window.history.replaceState(window.history.state,'',url);
    }
   }catch{if(active)setNotice('No pudimos recuperar el carrito.');}
  }
  restoreCheckout();
  return()=>{active=false;};
 },[]);
 useEffect(()=>{
  if(detail&&!productDialog.current.open)productDialog.current.showModal();
 },[detail]);
 const subtotal=cart.reduce((sum,row)=>sum+row.price*row.qty,0);
 const visible=products.filter(p=>(filter==='Todo'||filter===p.category)&&p.name.toLocaleLowerCase('es-CO').includes(search.trim().toLocaleLowerCase('es-CO')));
 if(sort!=='default')visible.sort((a,b)=>sort==='low'?a.price-b.price:b.price-a.price);
 function add(product,size){
  setCart(rows=>{
   const item=rows.find(row=>row.id===product.id&&row.size===size);
   return item?rows.map(row=>row===item?{...row,qty:row.qty+1}:row):[...rows,{id:product.id,name:product.name,price:product.price,size,qty:1}];
  });
  setNotice(product.name+' añadido al carrito.');
 }
 function changeStep(value){setMessage('');setStep(value);}
 function changeAddressMode(mode){
  if(mode===addressMode)return;
  locationRequest.current++;
  setAddressMode(mode);setPosition(null);setLocating(false);setMessage('');
 }
 function locate(){
  if(!navigator.geolocation||!window.isSecureContext){
   setMessage('La ubicación no está disponible aquí. Puedes escribir tu dirección.');return;
  }
  const request=++locationRequest.current;
  setPosition(null);setLocating(true);setMessage('');
  navigator.geolocation.getCurrentPosition(({coords})=>{
   if(request!==locationRequest.current)return;
   setPosition({lat:coords.latitude,lng:coords.longitude,accuracy:Math.round(coords.accuracy)});setLocating(false);
  },error=>{
   if(request!==locationRequest.current)return;
   setLocating(false);
   setMessage(error.code===1?'El navegador no recibió permiso de ubicación. Puedes escribir tu dirección.':'No pudimos ubicarte. Intenta de nuevo o escribe tu dirección.');
  },{enableHighAccuracy:true,timeout:12000,maximumAge:0});
 }
 async function continueToDelivery(){
  if(!db){changeStep('Entrega');return;}
  setBusy(true);setMessage('');
  try{
   const {data}=await db.auth.getSession();
   if(hasGoogleAccount(data.session?.user)){changeStep('Entrega');return;}
   sessionStorage.setItem(checkoutCartKey,JSON.stringify(cart));
   const {error}=await db.auth.signInWithOAuth({
    provider:'google',
    options:{redirectTo:new URL('/?checkout=1',window.location.origin).href}
   });
   if(error)throw error;
  }catch{setMessage('No pudimos abrir el inicio de sesión con Google. Intenta de nuevo.');}
  finally{setBusy(false);}
 }
 async function submit(event){
  event.preventDefault();
  if(!db){setMessage('La tienda todavía está en modo de muestra.');return;}
  const delivery=shipping==='domicilio';
  const point=delivery&&addressMode!=='manual'?position:null;
  if(delivery&&addressMode!=='manual'&&!point){setMessage(addressMode==='mapa'?'Marca el punto de entrega en el mapa.':'Comparte tu ubicación o elige una dirección personalizada.');return;}
  if(delivery&&addressMode==='manual'&&!form.address.trim()){setMessage('Escribe la dirección y el barrio de entrega.');return;}
  const address=form.address.trim()||(addressMode==='mapa'?'Punto elegido en el mapa':'Ubicación actual compartida');
  const digits=form.phone.replace(/\D/g,'');
  const phone='+57'+(digits.length===12&&digits.startsWith('57')?digits.slice(2):digits);
  if(!/^\+573\d{9}$/.test(phone)){setMessage('Ingresa un número celular colombiano válido.');return;}
  setBusy(true);setMessage('');
  try{
   const {data}=await db.auth.getSession();
   if(!hasGoogleAccount(data.session?.user)){
    setStep('Carrito');setMessage('Inicia sesión con Google para confirmar el pedido.');return;
   }
   const result=await db.rpc('place_order',{p_name:form.name,p_phone:phone,p_method:shipping,p_address:delivery?address:null,p_reference:delivery?form.reference:null,p_lat:point?.lat??null,p_lng:point?.lng??null,p_items:cart.map(({id,size,qty})=>({id,size,qty}))});
   if(result.error)throw new Error(result.error.message);
   setOrder({...result.data,position:result.data.existing?null:point});setCart([]);setForm({name:'',phone:'',address:'',reference:''});setPosition(null);setAddressMode('mapa');setStep('Pedido registrado');
  }catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 const {whatsapp}=settings;
 const positionLink=order?.position?'\nhttps://www.openstreetmap.org/?mlat='+order.position.lat+'&mlon='+order.position.lng+'#map=18/'+order.position.lat+'/'+order.position.lng:'';
 const link=order&&whatsapp&&'https://wa.me/'+whatsapp+'?text='+encodeURIComponent('Hola, mi pedido '+order.id.slice(0,8)+'\n'+order.items.map(row=>row.name+' · Talla '+row.size+' × '+row.qty).join('\n')+'\nSubtotal '+money(order.subtotal)+'\n'+(order.method==='domicilio'?'Domicilio: '+order.address:'Recogida')+positionLink);
 return <>
  <div className="delivery-strip">Domicilios en {settings.city} <span>·</span> Recogida disponible</div>
  <header className="store-header"><a className="brand" href="#"><strong>{settings.name==='CALLE 10'?<>CALLE<span>10</span></>:settings.name}</strong><small>{settings.city}</small></a><nav aria-label="Tienda">{['Todo','Ropa','Tenis'].map(category=><a href="#catalogo" key={category} onClick={()=>{setFilter(category);setSearch('');}}>{category==='Todo'?'Catálogo':category}</a>)}</nav><button className="bag" onClick={()=>{changeStep(order?'Pedido registrado':'Carrito');dialog.current.showModal();}}>Carrito <b>{cart.reduce((sum,row)=>sum+row.qty,0)}</b></button></header>
  <main className="store-main"><div className="store-hero"><div className="hero-content"><h1>Ropa urbana<br/>y <em>tenis.</em></h1>{settings.intro&&<p>{settings.intro}</p>}<a className="cta" href="#catalogo" onClick={()=>{setFilter('Todo');setSearch('');}}>Explorar catálogo</a></div><div className="hero-photo"><img src="/assets/hero.jpg" alt="Estilo urbano" fetchPriority="high"/></div></div>
   <section id="catalogo" className="catalog"><div className="catalog-heading"><h2>Catálogo</h2><span className="catalog-count">{demo?'Productos de muestra':visible.length+' '+(visible.length===1?'producto':'productos')}</span></div>
    <div className="catalog-tools"><div className="filters" aria-label="Categorías">{['Todo','Ropa','Tenis'].map(category=><button key={category} aria-pressed={filter===category} onClick={()=>setFilter(category)}>{category}</button>)}</div><label><span className="visually-hidden">Buscar productos</span><input type="search" value={search} placeholder="Buscar producto" onChange={e=>setSearch(e.target.value)}/></label><label><span className="visually-hidden">Ordenar por</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="default">Ordenar por</option><option value="low">Menor precio</option><option value="high">Mayor precio</option></select></label></div>
    {catalogError&&<p role="status">No pudimos cargar el catálogo. Recarga la página para volver a intentarlo.</p>}
    <div className="grid product-grid">{visible.map((product,index)=>{
     const available=product.variants.filter(variant=>variant.stock>0);
     return <article className="card product-card" key={product.id}><button className="product-photo" aria-label={'Ver '+product.name} onClick={()=>setDetail(product)}><img src={product.image} alt={product.name} loading={index<3?'eager':'lazy'} decoding="async"/><span aria-hidden="true" className="photo-category">{product.category}</span></button><div className="product-meta"><h3>{product.name}</h3><strong>{money(product.price)} <small>COP</small></strong><div className="card-sizes" aria-label="Tallas disponibles">{available.length?available.map(v=><span key={v.size}>{v.size}</span>):<span>Agotado</span>}</div><button className="product-link" onClick={()=>setDetail(product)}>Ver producto</button></div></article>;
    })}</div>{!catalogError&&visible.length===0&&<p>{products.length?'No encontramos productos con esos filtros.':'Aún no hay productos disponibles.'}</p>}<p role="status">{notice}</p>
   </section>
  </main><footer className="store-footer"><div><strong>{settings.name}</strong><span>{settings.city}</span></div><div><a href="#catalogo" onClick={()=>{setFilter('Todo');setSearch('');}}>Volver al catálogo</a>{whatsapp&&<a href={'https://wa.me/'+whatsapp} target="_blank" rel="noreferrer">Contacto por WhatsApp</a>}</div></footer>
  <dialog ref={productDialog} className="product-dialog" aria-labelledby="product-heading" onClose={()=>setDetail(null)}>
   {detail&&<><div className="row between"><p className="product-category">{detail.category}</p><button className="secondary" onClick={()=>productDialog.current.close()}>Cerrar</button></div><div className="product-detail"><img src={detail.image} alt={detail.name}/><div className="stack"><h2 id="product-heading">{detail.name}</h2><strong className="detail-price">{money(detail.price)} COP</strong>{detail.description&&<p>{detail.description}</p>}
    {(detail.material||detail.care)&&<dl>{detail.material&&<><dt>Material</dt><dd>{detail.material}</dd></>}{detail.care&&<><dt>Cuidado</dt><dd>{detail.care}</dd></>}</dl>}
    <fieldset><legend>Selecciona tu talla</legend><div className="size-list">{detail.variants.map(variant=><button key={variant.size} disabled={variant.stock<=0} aria-pressed={sizes[detail.id]===variant.size} onClick={()=>setSizes({...sizes,[detail.id]:variant.size})}>{variant.size}</button>)}</div></fieldset>
    <p className="muted">{detail.variants.some(v=>v.stock>0)?'Domicilio en '+settings.city+' o recogida.':'Producto agotado.'}</p>
    <button disabled={(demo&&Boolean(db))||!detail.variants.some(v=>v.stock>0&&v.size===sizes[detail.id])} onClick={()=>{setOrder(null);add(detail,sizes[detail.id]);productDialog.current.close();changeStep('Carrito');dialog.current.showModal();}}>{demo&&db?'Producto de muestra':'Añadir al carrito'}</button>
   </div></div></>}
  </dialog>
  <dialog className="checkout-dialog" aria-labelledby="step-heading" ref={dialog}><div className="row between dialog-heading"><h2 id="step-heading">{step}</h2><button className="secondary" onClick={()=>dialog.current.close()}>Cerrar</button></div>
   {step==='Carrito'&&<div className="stack">{cart.length?cart.map((row,index)=>{
    const product=products.find(p=>p.id===row.id);
    return <div className="cart-item" key={row.id+row.size}>{product&&<img src={product.image} alt="" width="62" height="62"/>}<div><strong>{row.name}</strong><span>Talla {row.size} · {row.qty} {row.qty===1?'unidad':'unidades'}</span><span>{money(row.price*row.qty)}</span></div><button className="secondary" aria-label={'Quitar una unidad de '+row.name} onClick={()=>setCart(rows=>rows.flatMap((item,i)=>i!==index?[item]:item.qty>1?[{...item,qty:item.qty-1}]:[]))}>−</button></div>;
   }):<div className="cart-empty"><p>Tu carrito está vacío.</p><button className="secondary" onClick={()=>dialog.current.close()}>Seguir explorando</button></div>}{cart.length>0&&<><div className="row between cart-total"><span>Subtotal</span><strong>{money(subtotal)}</strong></div><button disabled={busy} onClick={continueToDelivery}>{db?'Continuar con Google':'Continuar a entrega'}</button></>}{message&&<p role="alert">{message}</p>}</div>}
   {step==='Entrega'&&<form className="stack" onSubmit={submit}>
     <div className="row">{[['domicilio','Domicilio'],['recogida','Recogida']].map(([key,label])=><button type="button" className={key===shipping?'chosen':'secondary'} aria-pressed={key===shipping} key={key} onClick={()=>setShipping(key)}>{label}</button>)}</div>
     <label>Nombre<input required maxLength={120} autoComplete="name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
     <label>Celular de contacto<input required autoComplete="tel" type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
     {shipping==='domicilio'?<>
      <fieldset className="delivery-options"><legend>Dirección de entrega</legend><div className="filters">
       <button type="button" aria-pressed={addressMode==='mapa'} onClick={()=>changeAddressMode('mapa')}>Elegir en el mapa</button>
       <button type="button" aria-pressed={addressMode==='manual'} onClick={()=>changeAddressMode('manual')}>Dirección personalizada</button>
       <button type="button" aria-pressed={addressMode==='actual'} onClick={()=>changeAddressMode('actual')}>Ubicación actual</button>
      </div></fieldset>
      {addressMode==='mapa'&&<DeliveryMap position={position} onSelect={point=>{setPosition(point);setMessage('');}}/>}
      {addressMode==='actual'&&<><button type="button" className="secondary" disabled={locating||busy} onClick={locate}>{locating?'Obteniendo ubicación…':position?'Actualizar mi ubicación':'Compartir mi ubicación'}</button><p className="muted" role="status">{position?'Ubicación guardada para este pedido. Precisión aproximada: '+position.accuracy+' m.':'Comparte tu ubicación solo si estás en el punto de entrega.'}</p></>}
      <label>{addressMode==='manual'?'Dirección y barrio':'Dirección y barrio (opcional)'}<input required={addressMode==='manual'} maxLength={250} autoComplete="street-address" value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></label>
      <label>Apartamento o referencia<input maxLength={250} value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})}/></label>{settings.delivery_note&&<p className="muted">{settings.delivery_note}</p>}
     </>:<p>{settings.pickup||'Las indicaciones de recogida se coordinan con la tienda.'}</p>}
    {message&&<p role="alert">{message}</p>}<button disabled={busy||locating}>Confirmar pedido</button><button disabled={busy} type="button" className="secondary" onClick={()=>changeStep('Carrito')}>Volver</button>
   </form>}
   {step==='Pedido registrado'&&order&&<div className="stack"><p>{order.existing?'Ya tienes un pedido activo.':'Tu pedido quedó registrado.'} Código <strong>{order.id.slice(0,8)}</strong>.</p><p>Subtotal {money(order.subtotal)}</p>{link&&<a className="cta" href={link} target="_blank" rel="noreferrer">Enviar resumen por WhatsApp</a>}</div>}
  </dialog>
 </>;
}

