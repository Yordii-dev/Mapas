# Mapas (Excel → Mapa + comentarios por marcador)

## Requisitos
- Node.js 18+ (recomendado 20+)

## Instalar
```bash
npm install
```

## Ejecutar
```bash
npm start
```

Abrir `http://localhost:3000`.

## Uso
- **Subir Excel**: desde el panel lateral.
- **Elegir Excel**: verás una lista de archivos subidos; cada uno carga su propio mapa.
- **Comentarios por marcador**:
  - Haz click en un marcador para seleccionarlo.
  - Se habilita **Ingresar comentario**.
  - El comentario + foto se guardan por punto; si ya existe, se muestra como evidencia.

## Persistencia (JSON + folders)
- Excels: `uploads/excels/` (archivos)
- Índice de Excels: `uploads/excels.json`
- Comentarios por Excel: `uploads/comentarios/<excelId>/comments.json`
- Evidencias: `uploads/comentarios/<excelId>/<puntoId>/images/`

## Notas
- Para usar cámara con `getUserMedia`, en producción normalmente necesitas HTTPS (en `localhost` suele funcionar en desarrollo).

## Despliegue en Vercel
1. Sube el **repositorio completo** (raíz con `package.json`, `server.js`, `public/`, `api/`, `vercel.json`).
2. En Vercel → **Storage → Blob** y vincúlalo al proyecto (o crea el store).
3. En **Project → Settings → Environment Variables** agrega **`BLOB_READ_WRITE_TOKEN`** (lo da Vercel al crear Blob). Marca Production (y Preview si quieres).
4. **Redeploy** el último deployment.

Comprueba que la función responde: `https://TU-DOMINIO/api/health` debe devolver JSON con `"ok": true` y `"blobToken": true`.

En Vercel los archivos y comentarios se guardan en **Vercel Blob**, no en `uploads/` del disco (ese modo solo aplica en local).
