# CALLE 10

Tienda de ropa urbana y tenis para Cartagena, Colombia. Next.js App Router y Supabase.

## Desarrollo

Con Node.js 22, ejecuta `npm ci` y `npm run dev` desde esta carpeta. Abre `http://localhost:3000`. Sin configuración se muestra el catálogo de ejemplo y los pedidos están deshabilitados. El panel está en `/admin`.

## Activar un entorno real

1. Crea un proyecto de Supabase. Ejecuta `supabase/schema.sql` una vez en el editor SQL de un proyecto nuevo.
2. Habilita Google en Supabase Auth. En Google Cloud crea un cliente OAuth de tipo aplicación web y registra como URI de redirección la URL de callback que muestra Supabase. Agrega el Client ID y el Client Secret al proveedor Google en Supabase. En la lista de redirecciones autorizadas de Supabase agrega `http://localhost:3000/?checkout=1` y la URL equivalente de producción. Publica la aplicación OAuth cuando quieras abrir la tienda a clientes.
3. En Supabase Auth crea el usuario de administración con correo y contraseña. Copia su UUID y, en el editor SQL, ejecuta `insert into public.admins (user_id) values ('UUID_DEL_USUARIO');`.
4. Copia `.env.example` a `.env.local` en la raíz del proyecto, junto a `package.json`. Usa la URL de Supabase y su clave publicable. Mantén las claves privilegiadas fuera del archivo.
5. Completa el número de WhatsApp del negocio con prefijo internacional y solo dígitos, por ejemplo `573001234567`, y las instrucciones de recogida. Reinicia Next.js después de cambiar variables.
6. En `/admin`, inicia sesión y configura el código de dos pasos con una aplicación de autenticación. Luego agrega tus productos, fotos, precios en COP, tallas y cantidades. Prueba el inicio de sesión con Google, una recogida y un domicilio antes de compartir la tienda.

La base de datos recalcula los precios y valida existencias cuando recibe un pedido. Cada cuenta de Google tiene como máximo un pedido activo por 24 horas. El celular ingresado se usa para contacto y queda sin verificar. El stock físico se descuenta al marcarlo vendido. Los pedidos vencidos dejan de reservar existencias y su estado persistido se actualiza al procesar pedidos. El domicilio se cotiza desde el panel. El botón de WhatsApp abre un mensaje prellenado para que el cliente lo envíe.

Si todavía tienes el esquema anterior con autenticación telefónica, ejecuta `supabase/google-checkout-migration.sql` antes de `supabase/checkout-security-migration.sql`. Los pedidos existentes se conservan. Después de configurar Google puedes desactivar el proveedor telefónico en Supabase.

Si ya tienes una base de datos activa, ejecuta `supabase/product-details-migration.sql` una vez para habilitar descripción, material y cuidados desde el panel. Las fotos de tus productos se muestran completas en las fichas, cualquiera que sea su proporción.

Para editar la información pública desde **Administración → Tienda**, ejecuta `supabase/store-settings-migration.sql` en una base existente. Los proyectos nuevos ya la incluyen en `schema.sql`. La primera vez, el panel propone los valores de configuración local. Al guardar, los datos de Supabase pasan a controlar el nombre, la zona, el texto de portada, el WhatsApp y las instrucciones de entrega.

Para una base existente que ya usa Google y tiene configurada la tabla `store_settings`, aplica `supabase/checkout-security-migration.sql` y despliega esta versión. Para un domicilio, el cliente escribe calle y número y barrio. El pedido guarda Cartagena, Bolívar automáticamente. Los pedidos anteriores se conservan. El acceso administrativo requiere un código TOTP, además del rol de administrador. Comprueba que `TOTP enrollment` y `TOTP verification` estén habilitados en Supabase Auth y usa una contraseña larga y única. La política de contraseñas y los límites de inicio de sesión se administran en Supabase Auth.

En **Pedidos**, elige **Despachar pedido**, escribe el valor del domicilio y guarda. Abre el enlace **Enviar detalles por WhatsApp** y confirma el envío desde la cuenta comercial. El texto incluye productos, subtotal, envío y total. En **Tienda**, configura los usuarios de Instagram y Facebook para mostrar sus enlaces en la portada.

Para confirmar un pedido por WhatsApp, guarda el estado **Confirmado** y el valor del domicilio (usa cero si es gratis). Pulsa **Confirmar pedido al cliente** y envía el mensaje desde WhatsApp. Los avisos de pedidos nuevos se muestran en el panel mientras está abierto y la sesión de administrador está verificada. **Activar avisos del dispositivo** solicita permiso para mostrar también notificaciones del navegador en HTTPS. Las notificaciones no incluyen datos del cliente.

Para comprobar la compilación ejecuta `npm run build`.

## Despliegue en Vercel

1. Importa el repositorio en Vercel, si lo tienes, o vincula esta carpeta mediante `npx vercel link`. La raíz de despliegue debe ser la carpeta que contiene `package.json`. El proyecto usa Next.js y Node.js 22.
2. En **Settings → Environment Variables**, agrega `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_KEY` con la URL y la clave publicable o anon de Supabase. Configúralas en **Production** y en **Preview** si vas a probar allí. Si administras WhatsApp y recogida desde Supabase, esos valores ya se leen de la base. Puedes usar `NEXT_PUBLIC_WHATSAPP_NUMBER` y `NEXT_PUBLIC_PICKUP_DETAILS` como valores iniciales para una base sin ajustes guardados.
3. Despliega desde el panel o ejecuta `npx vercel deploy --prod` en esta carpeta. Si agregas las variables después de desplegar, vuelve a desplegar para aplicarlas.
4. En Supabase, ve a **Authentication → URL Configuration**. Usa el origen HTTPS de producción como **Site URL** y agrega ese mismo dominio seguido de `/?checkout=1` en **Redirect URLs**. Para probar un despliegue Preview, agrega su URL exacta con la misma ruta. El callback registrado en Google Cloud sigue siendo el de Supabase, con la ruta `/auth/v1/callback`.
5. Comprueba el catálogo, `/admin`, el acceso con Google y el formulario de domicilio en un celular.

La carpeta `.vercel` y el archivo `.env.local` son locales. Las variables se configuran en Vercel. La conexión usa la clave publicable de Supabase.

Para abrir la tienda en el celular durante el desarrollo, conecta ambos dispositivos al mismo Wi‑Fi, agrega la IPv4 del PC en `CALLE10_DEV_ORIGINS` en `.env.local` (sin protocolo ni puerto) y reinicia Next.js. En el celular abre `http://IP_DEL_PC:3000`. Si vas a probar el acceso con Google por IP, usa temporalmente `http://IP_DEL_PC:3000` como **Site URL** de Supabase. Supabase Auth valida las IP de red local por coincidencia con Site URL antes de revisar la lista de Redirect URLs. Para producción cambia Site URL al dominio público HTTPS.
