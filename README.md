# Mi Música

Reproductor de música instalable (PWA) que lee tus canciones directamente de una carpeta de **Google Drive** y te deja descargarlas al teléfono para escucharlas sin internet.

- Todo corre en tu teléfono: no hay servidor intermedio. La app solo pide permiso de **lectura** sobre tu Drive.
- Funciones: inicio con accesos rápidos, búsqueda, géneros, momentos, décadas e idiomas (si la carpeta tiene `catalogo.json`), favoritas, playlists, cola, aleatorio, repetir, temporizador, velocidad, controles en la pantalla de bloqueo y descargas sin conexión.
- Las playlists, favoritas y descargas se guardan solo en el teléfono (puedes exportarlas desde Ajustes).

## Configuración

1. Crea un ID de cliente OAuth de tipo *Aplicación web* en Google Cloud, con la Google Drive API habilitada.
2. Autoriza el origen y la URL donde publiques la app (por ejemplo `https://usuario.github.io` y `https://usuario.github.io/mi-musica/`).
3. Abre la app, pega el ID de cliente y el enlace de tu carpeta de Drive, y conéctate.
4. Instálala: en Android, Chrome → ⋮ → *Instalar app*. En iPhone, Safari → Compartir → *Agregar a inicio*.

## Formato de la carpeta

- Archivos de audio (`.mp3`, `.m4a`, `.flac`, `.ogg`, `.wav`…), también en subcarpetas.
- Nombres tipo `Artista - Título [idDeYouTube].mp3`: el id entre corchetes, si existe, se usa para la carátula.
- Opcional: `catalogo.json` con `{ "idDeYouTube": [artista, título, género, subgénero, década, [momentos], idioma, país, minutos] }`.
