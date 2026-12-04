self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const panel=windows.find(client=>new URL(client.url).pathname==='/admin');
  const target=new URL('/admin?section=orders',self.location.origin).href;
  if(panel){await panel.navigate(target);await panel.focus();}
  else await self.clients.openWindow(target);
 })());
});
