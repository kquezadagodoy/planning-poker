# Planning Poker

## Instalar el proyecto desde cero

Descomprime `planning-poker-base.zip` en una carpeta de trabajo y abre la carpeta que contiene `package.json`. Selecciona un entorno de aplicación Node.js 22.18+ o 24. Configura el alojamiento para ejecutar estos pasos en orden.

```sh
npm ci --include=dev
npm run build
npm start
```

Mantén activo el proceso de `npm start`. Para un contenedor donde el proxy se conecta desde fuera, configura `HOST=0.0.0.0` y usa el `PORT` asignado por la plataforma. Si el proxy está en el mismo equipo y accede por loopback, puedes conservar `127.0.0.1`. Publica el sitio por HTTPS y envía las solicitudes de la página y de `POST ./_poker` al mismo proceso. Si la plataforma compila y ejecuta en pasos separados, conserva `dist/` y `server/` en la instancia que ejecuta Node.

Comprueba el despliegue creando una sala nueva. En la pestaña **Red** del navegador, la petición `POST _poker` de registro debe responder con estado 200 y `{"ready":true}`. El enlace de **Invitar** debe contener `#sala=` y carecer de `&local=1`. Abre ese enlace desde otro navegador y confirma tu nombre para probar el ingreso.

## Entrar con el mismo enlace

1. Crea una sala. El mazo inicial es **Fibonacci**.
2. Pulsa **Invitar → Copiar** y comparte una vez ese enlace en el chat del equipo. También puedes copiar la dirección de la sala desde el navegador.
3. Al abrir el enlace, cada invitado escribe su nombre y pulsa **Entrar a la sala** o presiona Enter. Una vez dentro puede votar, editar su nombre o elegir **Solo observar** antes de votar.
4. Deja abierta la pestaña que creó la sala. Recargarla o cerrarla termina la sesión. Es posible pasar la moderación a otra persona mientras esa pestaña mantiene las conexiones.

El enlace admite varios ingresos simultáneos. Funciona hasta que se cierre la sala. Quien tenga el enlace puede entrar. Los enlaces de la versión anterior, diseñados para una sola persona, deben sustituirse al crear la sala nueva.

## Ejecutar el paquete para el equipo

Descomprime `planning-poker-equipo.zip` y, desde esa carpeta, ejecuta con Node.js 22 o 24:

```sh
node server/start.mjs
```

El paquete ya contiene `dist/` y los dos archivos necesarios en `server/`. No requiere npm ni paquetes adicionales. Abre la dirección que muestra la terminal. Prueba la invitación en otra ventana privada del mismo equipo. Se usa el primer puerto libre desde el 3000, configurable con `PORT`.

Para **otros equipos**, publica esa misma instancia en una URL HTTPS accesible por todos, por ejemplo detrás del proxy de la intranet. Abre la URL compartida antes de crear la sala para que el enlace apunte al sitio de pruebas. `localhost` y `127.0.0.1` solo sirven en el propio dispositivo. La instancia escucha en `127.0.0.1` por defecto. Configura `HOST` si el proxy corre en otro entorno.

## Alojamiento del frontend

El cliente React compilado usa rutas relativas. Puedes publicar el contenido de `dist/` en una subcarpeta HTTPS. Para recibir invitados de otros dispositivos, dirige **POST `./_poker`** a la misma instancia de `server/start.mjs`. Permite solicitudes de 30 segundos como mínimo y conserva el cuerpo JSON. El módulo `server/signals.mjs` también puede montarse como middleware en un servidor Node existente. Usa una sola instancia para que los participantes y quien aloja la mesa coincidan en memoria.

El sitio emplea esta ruta interna para intercambiar automáticamente las ofertas y respuestas de conexión. Conserva temporalmente identificadores y datos de conexión WebRTC en memoria. Los nombres, las cartas y los resultados permanecen en los navegadores. La pestaña anfitriona valida los permisos y dirige las rondas. Cada votante mantiene su carta local hasta que se revela.

Si el sitio solo admite archivos estáticos, se activa el **modo local**. Usa BroadcastChannel para conectar pestañas del mismo perfil de navegador en el mismo origen. El diálogo de invitación avisa de esta limitación. Para conectar navegadores independientes hace falta la ruta interna. En ambos modos el ingreso por enlace es automático y no hay servicios de terceros.

Los canales WebRTC son directos (`iceServers: []`). Prueba primero desde la misma red. Si la VPN o el aislamiento de equipos bloquean la ruta directa, el ingreso puede fallar incluso cuando la web carga normalmente.

## Desarrollo

```sh
npm ci
npm run dev
npm test
npm run build
npm start
```

Tanto desarrollo como la vista de la compilación incluyen la ruta interna. Vite y el servidor de prueba respetan la selección del siguiente puerto libre. Las pruebas cubren la coordinación de varios ingresos, el aislamiento de las respuestas y las reglas de la mesa.

La identidad temporal se conserva en `sessionStorage` por sala para retomar la sesión al abrir de nuevo el mismo enlace durante los siguientes dos minutos. Una carta privada perdida antes de revelar se debe elegir de nuevo. La sala vence tras 24 horas sin actividad. Los sonidos están apagados por defecto y cada persona puede enviar una interacción por segundo.
