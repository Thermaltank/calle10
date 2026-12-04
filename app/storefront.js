'use client';
import {useEffect,useRef,useState} from 'react';
import {db,money} from './data';
import {storeText} from './store-text';

const checkoutCartKey='calle10-google-checkout-cart';
const hasGoogleAccount=user=>user?.identities?.some(identity=>identity.provider==='google');
const blankDelivery={name:'',phone:'',street:'',unit:'',neighborhood:'',reference:''};

export default function Store({products,settings,demo,catalogError,initialLanguage}){
 const [filter,setFilter]=useState('Todo');
 const [search,setSearch]=useState(''),[sort,setSort]=useState('default');
 const [detail,setDetail]=useState(null);
 const [sizes,setSizes]=useState({}),[cart,setCart]=useState([]),[step,setStep]=useState('Carrito');
 const [shipping,setShipping]=useState('domicilio');
 const [form,setForm]=useState(blankDelivery);
 const [language,setLanguage]=useState(initialLanguage),[mobileMenu,setMobileMenu]=useState(false),[showTop,setShowTop]=useState(false);
 const t=storeText[language];
 const [order,setOrder]=useState(null),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(''),[notice,setNotice]=useState('');
 const dialog=useRef(null), productDialog=useRef(null);
 useEffect(()=>{
  const onScroll=()=>setShowTop(window.scrollY>500);
  onScroll();window.addEventListener('scroll',onScroll,{passive:true});
  return()=>window.removeEventListener('scroll',onScroll);
 },[]);
 useEffect(()=>{
  if(!('IntersectionObserver' in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries)if(entry.isIntersecting){
    entry.target.classList.add('has-entered');
    observer.unobserve(entry.target);
   }
  },{threshold:.18});
  document.querySelectorAll('.product-grid .card').forEach(card=>observer.observe(card));
  return()=>observer.disconnect();
 },[filter,search,sort,products]);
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
  setNotice(t.added(product.name));
 }
 function changeStep(value){setMessage('');setStep(value);}
 function chooseLanguage(value){
  setLanguage(value);
  document.cookie='calle10-language='+value+'; Path=/; Max-Age=31536000; SameSite=Lax'+(window.location.protocol==='https:'?'; Secure':'');
 }
 function openCatalog(category='Todo'){
  setFilter(category);setSearch('');setMobileMenu(false);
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
  }catch{setMessage(t.googleError);}
  finally{setBusy(false);}
 }
 async function submit(event){
  event.preventDefault();
  if(!db){setMessage(t.demoError);return;}
  const delivery=shipping==='domicilio';
  const address={
   street:form.street.trim(),unit:form.unit.trim(),neighborhood:form.neighborhood.trim(),
   city:'Cartagena',department:'Bolívar',reference:form.reference.trim()
  };
  if(delivery&&(!address.street||!address.neighborhood)){setMessage(t.addressError);return;}
  const digits=form.phone.replace(/\D/g,'');
  const phone='+57'+(digits.length===12&&digits.startsWith('57')?digits.slice(2):digits);
  if(!/^\+573\d{9}$/.test(phone)){setMessage(t.phoneError);return;}
  setBusy(true);setMessage('');
  try{
   const {data}=await db.auth.getSession();
   if(!hasGoogleAccount(data.session?.user)){
    setStep('Carrito');setMessage('Inicia sesión con Google para confirmar el pedido.');return;
   }
   const result=await db.rpc('place_order',{p_name:form.name,p_phone:phone,p_method:shipping,p_delivery_address:delivery?address:null,p_items:cart.map(({id,size,qty})=>({id,size,qty}))});
   if(result.error)throw new Error(result.error.message);
   setOrder(result.data);setCart([]);setForm(blankDelivery);setStep('Pedido registrado');
  }catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 const {whatsapp}=settings;
 return <div lang={language==='en'?'en':'es-CO'}>
  <div className="delivery-strip">{t.delivery} {settings.city} <span>·</span> {t.pickupAvailable}</div>
  <header className="store-header" id="inicio">
   <a className="brand" href="#inicio"><strong>{settings.name==='CALLE 10'?<>CALLE<span>10</span></>:settings.name}</strong><small>{settings.city}</small></a>
   <button className="mobile-menu secondary" aria-expanded={mobileMenu} aria-controls="store-navigation" onClick={()=>setMobileMenu(!mobileMenu)}>{t.menu}</button>
   <nav className={mobileMenu?'menu-open':''} id="store-navigation" aria-label={t.shop}>
    {['Todo','Ropa','Tenis'].map((category,index)=><a href="#catalogo" key={category} onClick={()=>openCatalog(category)}>{[t.catalog,t.clothing,t.shoes][index]}</a>)}
    <label className="language-menu"><span className="visually-hidden">{t.language}</span><select value={language} onChange={event=>chooseLanguage(event.target.value)}><option value="es">Español</option><option value="en">English</option></select></label>
   </nav>
   <button className="bag" onClick={()=>{changeStep(order?'Pedido registrado':'Carrito');dialog.current.showModal();}}>{t.cart} <b>{cart.reduce((sum,row)=>sum+row.qty,0)}</b></button>
  </header>
  <main className="store-main"><div className="store-hero"><div className="hero-content"><h1>{t.hero}<br/>{t.heroAnd} <em>{t.heroShoes}</em></h1>{settings.intro&&<p>{settings.intro}</p>}<a className="cta" href="#catalogo" onClick={()=>{setFilter('Todo');setSearch('');}}>{t.explore}</a></div><div className="hero-photo"><img src="/assets/hero.jpg" alt="Estilo urbano" fetchPriority="high"/></div></div>
   <section id="catalogo" className="catalog"><div className="catalog-heading"><h2>{t.catalog}</h2><span className="catalog-count">{demo?t.sample:t.count(visible.length)}</span></div>
    <div className="catalog-tools"><div className="filters" aria-label="Categorías">{['Todo','Ropa','Tenis'].map(category=><button key={category} aria-pressed={filter===category} onClick={()=>setFilter(category)}>{{Todo:t.all,Ropa:t.clothing,Tenis:t.shoes}[category]}</button>)}</div><label><span className="visually-hidden">{t.search}</span><input type="search" value={search} placeholder={t.search} onChange={e=>setSearch(e.target.value)}/></label><label><span className="visually-hidden">{t.sort}</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="default">{t.sort}</option><option value="low">{t.low}</option><option value="high">{t.high}</option></select></label></div>
    {catalogError&&<p role="status">{t.loadError}</p>}
    <div className="grid product-grid">{visible.map((product,index)=>{
     const available=product.variants.filter(variant=>variant.stock>0);
     return <article className="card product-card" key={product.id}><button className="product-photo" aria-label={'Ver '+product.name} onClick={()=>setDetail(product)}><img src={product.image} alt={product.name} loading={index<3?'eager':'lazy'} decoding="async"/><span aria-hidden="true" className="photo-category">{product.category}</span></button><div className="product-meta"><h3>{product.name}</h3><strong>{money(product.price)} <small>COP</small></strong><div className="card-sizes" aria-label={t.sizes}>{available.length?available.map(v=><span key={v.size}>{v.size}</span>):<span>{t.soldOut}</span>}</div><button className="product-link" onClick={()=>setDetail(product)}>{t.view}</button></div></article>;
    })}</div>{!catalogError&&visible.length===0&&<p>{products.length?t.noResults:t.emptyCatalog}</p>}<p role="status">{notice}</p>
   </section>
   <div className="catalog-cta"><a className="cta" href="#catalogo" onClick={()=>openCatalog()}>{t.explore}</a></div>
  </main><footer className="store-footer"><div><strong>{settings.name}</strong><span>{settings.city}</span></div><div className="social-links">
  {whatsapp&&<a href={'https://wa.me/'+whatsapp} target="_blank" rel="noreferrer">{t.contact}</a>}
  {settings.instagram&&<a href={'https://www.instagram.com/'+encodeURIComponent(settings.instagram)} target="_blank" rel="noreferrer">Instagram</a>}
  {settings.facebook&&<a href={'https://www.facebook.com/'+encodeURIComponent(settings.facebook)} target="_blank" rel="noreferrer">Facebook</a>}
  </div></footer>
  {showTop&&<a className="back-to-top" href="#inicio" aria-label={t.top} title={t.top}>↑</a>}
  <dialog ref={productDialog} className="product-dialog" aria-labelledby="product-heading" onClose={()=>setDetail(null)}>
   {detail&&<><div className="row between"><p className="product-category">{detail.category}</p><button className="secondary" onClick={()=>productDialog.current.close()}>{t.close}</button></div><div className="product-detail"><img src={detail.image} alt={detail.name}/><div className="stack"><h2 id="product-heading">{detail.name}</h2><strong className="detail-price">{money(detail.price)} COP</strong>{detail.description&&<p>{detail.description}</p>}
    {(detail.material||detail.care)&&<dl>{detail.material&&<><dt>{t.material}</dt><dd>{detail.material}</dd></>}{detail.care&&<><dt>{t.care}</dt><dd>{detail.care}</dd></>}</dl>}
    <fieldset><legend>{t.chooseSize}</legend><div className="size-list">{detail.variants.map(variant=><button key={variant.size} disabled={variant.stock<=0} aria-pressed={sizes[detail.id]===variant.size} onClick={()=>setSizes({...sizes,[detail.id]:variant.size})}>{variant.size}</button>)}</div></fieldset>
    <p className="muted">{detail.variants.some(v=>v.stock>0)?t.delivery+' '+settings.city+' · '+t.pickupAvailable:t.soldOut}</p>
    <button disabled={(demo&&Boolean(db))||!detail.variants.some(v=>v.stock>0&&v.size===sizes[detail.id])} onClick={()=>{setOrder(null);add(detail,sizes[detail.id]);productDialog.current.close();changeStep('Carrito');dialog.current.showModal();}}>{demo&&db?t.sample:t.add}</button>
   </div></div></>}
  </dialog>
  <dialog className="checkout-dialog" aria-labelledby="step-heading" ref={dialog}><div className="row between dialog-heading"><h2 id="step-heading">{{Carrito:t.cart,Entrega:t.deliveryHeading,'Pedido registrado':t.order}[step]}</h2><button className="secondary" onClick={()=>dialog.current.close()}>{t.close}</button></div>
   {step==='Carrito'&&<div className="stack">{cart.length?cart.map((row,index)=>{
    const product=products.find(p=>p.id===row.id);
    return <div className="cart-item" key={row.id+row.size}>{product&&<img src={product.image} alt="" width="62" height="62"/>}<div><strong>{row.name}</strong><span>{t.size} {row.size} × {row.qty}</span><span>{money(row.price*row.qty)}</span></div><button className="secondary" aria-label={t.remove+row.name} onClick={()=>setCart(rows=>rows.flatMap((item,i)=>i!==index?[item]:item.qty>1?[{...item,qty:item.qty-1}]:[]))}>−</button></div>;
   }):<div className="cart-empty"><p>{t.emptyCart}</p><button className="secondary" onClick={()=>dialog.current.close()}>{t.keepBrowsing}</button></div>}{cart.length>0&&<><div className="row between cart-total"><span>Subtotal</span><strong>{money(subtotal)}</strong></div><button disabled={busy} onClick={continueToDelivery}>{db?t.google:t.continue}</button></>}{message&&<p role="alert">{message}</p>}</div>}
   {step==='Entrega'&&<form className="stack" onSubmit={submit}>
     <div className="row">{[['domicilio',t.home],['recogida',t.pickup]].map(([key,label])=><button type="button" className={key===shipping?'chosen':'secondary'} aria-pressed={key===shipping} key={key} onClick={()=>setShipping(key)}>{label}</button>)}</div>
     <label>{t.name}<input required maxLength={120} autoComplete="name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
     <label>{t.phone}<input required autoComplete="tel" inputMode="tel" type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
     {shipping==='domicilio'?<fieldset className="address-fields">
      <legend>{t.address}</legend>
      {[
       ['street','address-line1',120,true],['unit','address-line2',60,false],
       ['neighborhood','address-level3',80,true],['reference','off',250,false]
      ].map(([field,autocomplete,maxLength,required])=><label key={field} className={'address-'+field}>{t[field]}<input required={required} maxLength={maxLength} autoComplete={autocomplete} value={form[field]} onChange={e=>setForm({...form,[field]:e.target.value})}/></label>)}
      {settings.delivery_note&&<p className="muted">{settings.delivery_note}</p>}
     </fieldset>:<p>{settings.pickup||t.pickupNote}</p>}
    {message&&<p role="alert">{message}</p>}<button disabled={busy}>{busy?t.saving:t.confirm}</button><button disabled={busy} type="button" className="secondary" onClick={()=>changeStep('Carrito')}>{t.back}</button>
   </form>}
   {step==='Pedido registrado'&&order&&<div className="stack order-received" role="status"><strong>{order.existing?t.active:t.received}</strong><p>{t.whatsappLater}</p><p>{t.code} <strong>{order.id.slice(0,8)}</strong></p><p>Subtotal {money(order.subtotal)}</p><button className="secondary" onClick={()=>dialog.current.close()}>{t.keepBrowsing}</button></div>}
  </dialog>
 </div>;
}

