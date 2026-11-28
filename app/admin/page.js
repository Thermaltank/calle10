'use client';
import {useEffect,useState} from 'react';
import {db,getStoreSettings,money,storeDefaults} from '../data';
import './panel.css';
import './dashboard.css';

const blank={name:'',category:'Ropa',price:'',image:'',active:true,description:'',material:'',care:'',variants:[{size:'',stock:0}]};
const tabs=['Resumen','Productos','Pedidos','Tienda'];
const orderStatuses=['pendiente','confirmado','vendido','cancelado','vencido'];
const dateFormat=new Intl.DateTimeFormat('es-CO',{dateStyle:'medium',timeZone:'America/Bogota'});
function orderStatus(order){
 return ['pendiente','confirmado'].includes(order.status)&&Date.parse(order.expires_at)<=Date.now()?'vencido':order.status;
}
export default function Admin(){
 const [access,setAccess]=useState(null),[products,setProducts]=useState([]),[orders,setOrders]=useState([]);
 const [form,setForm]=useState(blank),[file,setFile]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [tab,setTab]=useState('Resumen'),[editing,setEditing]=useState(false);
 const [orderFilter,setOrderFilter]=useState('Todos'),[productQuery,setProductQuery]=useState('');
 const [settings,setSettings]=useState(storeDefaults),[settingsError,setSettingsError]=useState('');
 const [settingsReady,setSettingsReady]=useState(false);
 async function refresh(){
  const [catalog,purchases]=await Promise.all([
   db.from('products').select('*,variants(size,stock)').order('name'),
   db.from('orders').select('*,order_items(*)').order('created_at',{ascending:false})
  ]);
  if(catalog.error||purchases.error)throw new Error((catalog.error||purchases.error).message);
  setProducts(catalog.data);setOrders(purchases.data);
 }
 useEffect(()=>{
  if(!db)return;
  const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>setAccess(session?session.user.id:false));
  return()=>subscription.unsubscribe();
 },[]);
 const [allowed,setAllowed]=useState(false);
 useEffect(()=>{
  setAllowed(false);
  setSettingsReady(false);
  if(!access)return;
  let active=true;
  db.rpc('is_admin').then(async ({data,error})=>{
   if(!active)return;
   if(error||!data){setMessage(error?.message||'Esta cuenta no tiene acceso de superadmin.');return;}
   setAllowed(true);
   try{
    const [configuration]=await Promise.all([getStoreSettings(),refresh()]);
    if(active){
     setSettings(configuration.data||storeDefaults);
     setSettingsError(configuration.error?.code==='42P01'||configuration.error?.code==='PGRST205'
      ?'Ejecuta store-settings-migration.sql en Supabase para activar estos ajustes.'
      :configuration.error?.message||'');
    }
   }catch(e){if(active){setMessage(e.message);setSettingsError(e.message);}}
   finally{if(active)setSettingsReady(true);}
  });
  return()=>{active=false;};
 },[access]);
 function edit(product){setForm({...blank,...product});setFile(null);setMessage('');setEditing(true);}
 async function run(task){
  setBusy(true);setMessage('');
  try{await task();}catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 async function save(event){
  event.preventDefault();
  await run(async()=>{
   let image=form.image,path;
   if(file){
    path=crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9.-]/g,'_');
    const {error}=await db.storage.from('product-images').upload(path,file);
    if(error)throw error;
    image=db.storage.from('product-images').getPublicUrl(path).data.publicUrl;
   }
   if(!image)throw new Error('Selecciona una foto del producto.');
   const fields={p_id:form.id||null,p_name:form.name,p_category:form.category,p_price:Number(form.price),p_image:image,p_active:form.active,p_variants:form.variants.map(item=>({size:item.size.trim(),stock:Number(item.stock)}))};
   let result=await db.rpc('save_detailed_product',{...fields,p_description:form.description,p_material:form.material,p_care:form.care});
   if(result.error?.code==='PGRST202'){
    if([form.description,form.material,form.care].some(value=>value.trim())){
     if(path)await db.storage.from('product-images').remove([path]);
     throw new Error('Aplica product-details-migration.sql en Supabase para guardar la ficha.');
    }
    result=await db.rpc('save_product',fields);
   }
   if(result.error){if(path)await db.storage.from('product-images').remove([path]);throw result.error;}
   setEditing(false);setForm(blank);setFile(null);await refresh();setMessage('Producto guardado.');
  });
 }
 async function signIn(event){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  await run(async()=>{
   const {error}=await db.auth.signInWithPassword({email:fields.get('email'),password:fields.get('password')});
   if(error)throw error;
  });
 }
 async function update(event,id){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  await run(async()=>{
   const {error}=await db.rpc('update_order',{p_id:id,p_status:fields.get('status'),p_shipping:fields.get('shipping')?Number(fields.get('shipping')):null});
   if(error)throw error;
   await refresh();setMessage('Pedido actualizado.');
  });
 }
 function variant(index,key,value){setForm({...form,variants:form.variants.map((row,i)=>i===index?{...row,[key]:value}:row)});}
 async function saveSettings(event){
  event.preventDefault();
  await run(async()=>{
   const fields=Object.fromEntries(Object.entries(settings).map(([key,value])=>[key,value.trim()]));
   if(!fields.name||!fields.city)throw new Error('Escribe el nombre y la ciudad de la tienda.');
   const {data,error}=await db.from('store_settings').upsert({id:true,...fields}).select('name,city,intro,whatsapp,pickup,delivery_note').single();
   if(error)throw error;
   setSettings(data);setMessage('Cambios publicados en la tienda.');
  });
 }
 const pending=orders.filter(o=>['pendiente','confirmado'].includes(orderStatus(o))).length;
 const sales=orders.filter(o=>o.status==='vendido');
 const revenue=sales.reduce((sum,o)=>sum+Number(o.subtotal)+Number(o.shipping_cost||0),0);
 const filteredOrders=orders.filter(order=>orderFilter==='Todos'||orderStatus(order)===orderFilter);
 const filteredProducts=products.filter(product=>product.name.toLowerCase().includes(productQuery.trim().toLowerCase()));
 return <div className="admin-shell"><header className="panel-header"><strong>{settingsReady&&!settingsError?settings.name:'Administración'}</strong><div className="row"><a href="/">Ver tienda</a>{access&&<button className="secondary" onClick={()=>{setMessage('');db.auth.signOut({scope:'local'});}}>Cerrar sesión</button>}</div></header><main className={'panel '+(allowed?'panel-ready':'panel-login')}>
 {allowed&&<nav className="panel-nav" aria-label="Panel de administración">{tabs.map(item=><button key={item} className={tab===item?'current':''} aria-current={tab===item?'page':undefined} onClick={()=>{setTab(item);setMessage('');}}>{item}{item==='Pedidos'&&pending>0&&<span className="nav-count">{pending}</span>}</button>)}</nav>}
 <section className="panel-body stack"><div className="panel-title"><h1>{allowed?tab:'Panel del superadmin'}</h1>{allowed&&tab==='Resumen'&&<button onClick={()=>{setTab('Productos');edit(blank);}}>Nuevo producto</button>}</div>
 {!db&&<p>Configura Supabase para acceder al panel.</p>}
 {db&&access===false&&<form className="stack" onSubmit={signIn}><label>Correo<input name="email" type="email" required autoComplete="username"/></label><label>Contraseña<input name="password" type="password" required autoComplete="current-password"/></label><button disabled={busy}>Entrar</button></form>}
 {message&&<p role="status">{message}</p>}
 {allowed&&tab==='Resumen'&&<><div className="panel-metrics">
  <article className="entry"><span>Productos publicados</span><strong>{products.filter(p=>p.active).length}</strong></article>
  <article className="entry"><span>Pedidos activos</span><strong>{pending}</strong></article>
  <article className="entry"><span>Ventas cerradas</span><strong>{sales.length}</strong></article>
  <article className="entry metric-sales"><span>Total de ventas</span><strong>{money(revenue)}</strong></article>
 </div>
 <div className="entry recent-orders"><div className="row between"><h2>Pedidos recientes</h2><button className="secondary" onClick={()=>{setOrderFilter('Todos');setTab('Pedidos');}}>Ver pedidos</button></div>
  {orders.length?orders.slice(0,5).map(order=><div className="recent-order" key={order.id}><div><strong>{order.name}</strong><span>{dateFormat.format(new Date(order.created_at))} · {order.method}</span></div><span className="order-status" data-status={orderStatus(order)}>{orderStatus(order)}</span><strong>{money(order.subtotal)}</strong></div>):<p>Aún no hay pedidos.</p>}
 </div><div><button className="secondary" disabled={busy} onClick={()=>run(refresh)}>Actualizar resumen</button></div></>}
 {allowed&&tab==='Productos'&&<>
  <div className="panel-toolbar row between"><label><span className="visually-hidden">Buscar inventario</span><input type="search" placeholder="Buscar en inventario" value={productQuery} onChange={e=>setProductQuery(e.target.value)}/></label><button onClick={()=>edit(blank)}>Nuevo producto</button></div>
  <div className="panel-products">{filteredProducts.map(product=><button className="panel-product entry" key={product.id} onClick={()=>edit(product)}><img src={product.image} alt="" width="56" height="56"/><span><strong>{product.name}</strong><br/>{money(product.price)} · {product.active?'Visible':'Oculto'}<br/>{product.variants.reduce((total,variant)=>total+variant.stock,0)} unidades</span></button>)}</div>
  {!filteredProducts.length&&<p>{products.length?'No encontramos productos con esa búsqueda.':'Todavía no tienes productos.'}</p>}
  {editing&&<form className="stack entry panel-form" onSubmit={save}>
   <div className="row between"><h2>{form.id?'Editar producto':'Nuevo producto'}</h2><button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(false)}>Cerrar</button></div>
   <label>Nombre<input required maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
   <label>Categoría<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}><option>Ropa</option><option>Tenis</option></select></label>
   <label>Precio en COP<input required type="number" min="1" max="2147483647" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label>
   <label>Descripción<textarea rows={4} maxLength={1600} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   <label>Material<input maxLength={250} value={form.material} onChange={e=>setForm({...form,material:e.target.value})}/></label>
   <label>Cuidados<textarea rows={2} maxLength={500} value={form.care} onChange={e=>setForm({...form,care:e.target.value})}/></label>
   <label>Foto<input key={form.id||'new'} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>setFile(e.target.files[0])}/></label>
   {form.image&&<img src={form.image} width="120" alt={form.name}/>}
   <label className="row"><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Visible en el catálogo</label>
   {form.variants.map((row,i)=><div className="row" key={i}><label>Talla<input maxLength={24} required value={row.size} onChange={e=>variant(i,'size',e.target.value)}/></label><label>Unidades<input type="number" min="0" max="2147483647" required value={row.stock} onChange={e=>variant(i,'stock',e.target.value)}/></label>{form.variants.length>1&&<button type="button" className="secondary" onClick={()=>setForm({...form,variants:form.variants.filter((_,j)=>i!==j)})}>Quitar talla</button>}</div>)}
   <button className="secondary" type="button" onClick={()=>setForm({...form,variants:[...form.variants,{size:'',stock:0}]})}>Añadir talla</button><button disabled={busy}>Guardar producto</button>
  </form>}</>}
 {allowed&&tab==='Pedidos'&&<>
  <div className="panel-toolbar row between"><label>Filtrar por estado<select value={orderFilter} onChange={e=>setOrderFilter(e.target.value)}>{['Todos',...orderStatuses].map(status=><option key={status}>{status}</option>)}</select></label><button className="secondary" disabled={busy} onClick={()=>run(refresh)}>Actualizar pedidos</button></div>
  {!filteredOrders.length&&<p>{orders.length?'No hay pedidos con ese estado.':'Aún no hay pedidos.'}</p>}
  {filteredOrders.map(order=>{
   const status=orderStatus(order);
   const active=['pendiente','confirmado'].includes(status);
   return <article className="entry panel-order" key={order.id}><div className="row between"><div><h3>{order.name}</h3><p>{order.id.slice(0,8)} · {dateFormat.format(new Date(order.created_at))}</p></div><span className="order-status" data-status={status}>{status}</span></div>
    <p>{order.phone} · {order.method} · <strong>{money(order.subtotal)}</strong></p>{order.order_items.map(item=><p key={item.product_id+item.size}>{item.name} · {item.size} × {item.qty}</p>)}
    {order.address&&<p>{order.address}{order.reference&&' · '+order.reference}</p>}
    {order.lat!==null&&order.lng!==null&&<a href={'https://www.openstreetmap.org/?mlat='+order.lat+'&mlon='+order.lng+'#map=18/'+order.lat+'/'+order.lng} target="_blank" rel="noreferrer">Ver ubicación compartida</a>}
    {!active&&order.method==='domicilio'&&order.shipping_cost!==null&&<p>Domicilio {money(order.shipping_cost)}</p>}
    {active&&<form className="row" onSubmit={event=>update(event,order.id)}><label>Estado<select name="status" defaultValue={order.status}><option>pendiente</option><option>confirmado</option><option>vendido</option><option>cancelado</option></select></label>{order.method==='domicilio'&&<label>Domicilio en COP<input name="shipping" type="number" min="0" max="2147483647" defaultValue={order.shipping_cost??''}/></label>}<button disabled={busy}>Actualizar</button></form>}
   </article>;
  })}
 </>}
 {allowed&&tab==='Tienda'&&!settingsReady&&<p role="status">Cargando configuración…</p>}
 {allowed&&tab==='Tienda'&&settingsReady&&<form className="stack entry panel-form" onSubmit={saveSettings}>
  <h2>Información pública</h2>
  {settingsError&&<p role="alert">{settingsError}</p>}
  <label>Nombre de la tienda<input required maxLength={60} value={settings.name} onChange={e=>setSettings({...settings,name:e.target.value})}/></label>
  <label>Ciudad o zona de atención<input required maxLength={80} value={settings.city} onChange={e=>setSettings({...settings,city:e.target.value})}/></label>
  <label>Texto de portada<textarea rows={2} maxLength={250} value={settings.intro} onChange={e=>setSettings({...settings,intro:e.target.value})}/></label>
  <label>WhatsApp comercial<input type="tel" pattern="573[0-9]{9}" placeholder="573001234567" value={settings.whatsapp} onChange={e=>setSettings({...settings,whatsapp:e.target.value})}/></label>
  <h2>Entregas</h2>
  <label>Dirección e instrucciones de recogida<textarea rows={3} maxLength={500} value={settings.pickup} onChange={e=>setSettings({...settings,pickup:e.target.value})}/></label>
  <label>Nota de domicilio<textarea rows={3} maxLength={500} value={settings.delivery_note} onChange={e=>setSettings({...settings,delivery_note:e.target.value})}/></label>
  <button disabled={busy||Boolean(settingsError)}>Guardar cambios</button>
 </form>}
 </section></main></div>;
}
