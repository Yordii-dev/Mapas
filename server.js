const path = require("path");
const fs = require("fs");
const express = require("express");
const multer = require("multer");
const XLSX = require("xlsx");
const { nanoid } = require("nanoid");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "uploads");
const EXCELS_DIR = path.join(DATA_DIR, "excels");
const COMMENTS_DIR = path.join(DATA_DIR, "comentarios");
const META_FILE = path.join(DATA_DIR, "excels.json");

const IS_VERCEL = !!process.env.VERCEL;

if (!IS_VERCEL) {
  for (const dir of [DATA_DIR, EXCELS_DIR, COMMENTS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

function toSafeFileName(name) {
  return String(name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
}

function relUploadPathToPublicUrl(relPath) {
  // Local: we serve DATA_DIR under /uploads
  return `/uploads/${String(relPath).replace(/^\/+/, "")}`;
}

function getBlob() {
  try {
    return require("@vercel/blob");
  } catch (e) {
    const err = new Error("Paquete @vercel/blob no disponible.");
    err.cause = e;
    throw err;
  }
}

async function blobPutPublic(key, buffer, contentType) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("Falta BLOB_READ_WRITE_TOKEN (Vercel Blob).");
  }
  const { put } = getBlob();
  const cleanKey = String(key).replace(/^\/+/, "");
  const res = await put(cleanKey, buffer, {
    access: "public",
    contentType: contentType || "application/octet-stream",
    addRandomSuffix: false,
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  return res.url;
}

async function fetchJsonFromUrl(url, fallback) {
  try {
    const r = await fetch(url);
    if (!r.ok) return fallback;
    return await r.json();
  } catch {
    return fallback;
  }
}

async function blobGetJson(key, fallback) {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return fallback;
    const { list } = getBlob();
    const cleanKey = String(key).replace(/^\/+/, "");
    const res = await list({
      prefix: cleanKey,
      limit: 10,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
    const hit =
      (res && Array.isArray(res.blobs) && res.blobs.find((b) => b.pathname === cleanKey)) ||
      (res && Array.isArray(res.blobs) && res.blobs[0]) ||
      null;
    if (!hit || !hit.url) return fallback;
    return await fetchJsonFromUrl(hit.url, fallback);
  } catch {
    return fallback;
  }
}

function ensureLocalDirs() {
  if (IS_VERCEL) return;
  for (const dir of [DATA_DIR, EXCELS_DIR, COMMENTS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

ensureLocalDirs();

const uploadImage = multer({
  storage: IS_VERCEL ? multer.memoryStorage() : multer.diskStorage({
    destination: (req, _file, cb) => {
      const excelId = String(req.params.excelId || "");
      const puntoId = String(req.params.puntoId || "");
      const dest = path.join(COMMENTS_DIR, excelId, puntoId, "images");
      if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
      cb(null, dest);
    },
    filename: (_req, file, cb) => {
      const safe = toSafeFileName(file.originalname);
      cb(null, `${Date.now()}_${safe}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Solo se permiten imágenes"));
    }
    cb(null, true);
  },
});

app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    vercel: IS_VERCEL,
    blobToken: IS_VERCEL ? !!process.env.BLOB_READ_WRITE_TOKEN : null,
  });
});

app.use(express.static(path.join(ROOT, "public")));
if (!IS_VERCEL) {
  app.use("/uploads", express.static(DATA_DIR));
}

function pick(raw, ...names) {
  for (const n of names) {
    if (raw[n] !== undefined && raw[n] !== null && String(raw[n]).trim() !== "") {
      return raw[n];
    }
  }
  const keys = Object.keys(raw);
  for (const name of names) {
    const target = String(name).trim().toLowerCase();
    const k = keys.find((x) => x.trim().toLowerCase() === target);
    if (k != null && raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== "") {
      return raw[k];
    }
  }
  return null;
}

function toNumber(v) {
  if (v === null || v === undefined || v === "") return NaN;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

function safeJsonRead(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function safeJsonWrite(filePath, value) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

async function storageReadJson(key, fallback) {
  if (!IS_VERCEL) return safeJsonRead(key, fallback);
  return await blobGetJson(key, fallback);
}

async function storageWriteJson(key, value) {
  if (!IS_VERCEL) return safeJsonWrite(key, value);
  const stableKey = String(key).replace(/^\/+/, "");
  await blobPutPublic(stableKey, Buffer.from(JSON.stringify(value, null, 2)), "application/json");
}

const META_KEY = "meta/excels.json";
function commentsKey(excelId) {
  return `comments/${excelId}/comments.json`;
}

async function listExcels() {
  if (!IS_VERCEL) {
    const list = safeJsonRead(META_FILE, []);
    return Array.isArray(list) ? list : [];
  }
  const list = await storageReadJson(META_KEY, []);
  return Array.isArray(list) ? list : [];
}

async function getExcelById(excelId) {
  return (await listExcels()).find((x) => x && x.id === excelId) || null;
}

async function addExcelMeta(meta) {
  const list = await listExcels();
  list.unshift(meta);
  await storageWriteJson(IS_VERCEL ? META_KEY : META_FILE, list);
  return meta;
}

async function loadCommentsIndex(excelId) {
  const key = IS_VERCEL ? commentsKey(excelId) : path.join(COMMENTS_DIR, excelId, "comments.json");
  const idx = await storageReadJson(key, { byPointId: {} });
  return idx && typeof idx === "object" ? idx : { byPointId: {} };
}

async function saveCommentsIndex(excelId, idx) {
  const key = IS_VERCEL ? commentsKey(excelId) : path.join(COMMENTS_DIR, excelId, "comments.json");
  await storageWriteJson(key, idx);
}

function loadPuntosFromExcelWorkbook(wb, commentsIndex) {
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
  const puntos = [];
  rows.forEach((raw, index) => {
    const lat = toNumber(pick(raw, "LATITUDE", "Latitud", "lat", "LAT"));
    const lng = toNumber(pick(raw, "LONGITUDE", "Longitud", "lng", "LON", "LNG"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    puntos.push({
      id: index,
      gv: String(pick(raw, "GV") ?? ""),
      sv: String(pick(raw, "SV") ?? ""),
      zn: String(pick(raw, "ZN") ?? ""),
      ru: String(pick(raw, "Ru", "Ruta ", "Ruta", "RU") ?? ""),
      codigo: pick(raw, "Código", "Código Cl", "Codigo", "CODIGO"),
      razonSocial: String(pick(raw, "Razon Social", "Razón Social", "RAZON SOCIAL") ?? ""),
      direccion: String(pick(raw, "Direccion", "Dirección", "DIRECCION") ?? ""),
      lat,
      lng,
      comentario: commentsIndex?.byPointId?.[String(index)]?.latest || null,
    });
  });
  return { puntos, total: puntos.length };
}

async function loadExcelWorkbook(meta) {
  if (!IS_VERCEL) {
    const filePath = path.join(EXCELS_DIR, meta.storedName);
    if (!fs.existsSync(filePath)) return null;
    return XLSX.readFile(filePath);
  }
  if (!meta.fileUrl) return null;
  const r = await fetch(meta.fileUrl);
  if (!r.ok) return null;
  const ab = await r.arrayBuffer();
  return XLSX.read(Buffer.from(ab), { type: "buffer" });
}

const uploadExcel = multer({
  storage: IS_VERCEL ? multer.memoryStorage() : multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, EXCELS_DIR),
    filename: (_req, file, cb) => {
      const safe = toSafeFileName(file.originalname);
      cb(null, `${Date.now()}_${safe}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      file.mimetype === "application/vnd.ms-excel" ||
      /\.xlsx?$/i.test(file.originalname);
    if (!ok) return cb(new Error("Suba un archivo Excel (.xlsx o .xls)"));
    cb(null, true);
  },
});

app.get("/api/excels", (_req, res) => {
  Promise.resolve()
    .then(() => listExcels())
    .then((excels) => res.json({ excels }))
    .catch(() => res.status(500).json({ error: "Error al listar excels." }));
});

app.post("/api/excels", uploadExcel.single("excel"), (req, res) => {
  Promise.resolve()
    .then(async () => {
      if (!req.file) return res.status(400).json({ error: "Archivo no recibido." });
      const id = nanoid(10);
      const originalName = req.file.originalname;
      const uploadedAt = new Date().toISOString();

      if (!IS_VERCEL) {
        const storedName = path.basename(req.file.path);
        const meta = { id, originalName, storedName, uploadedAt };
        await addExcelMeta(meta);
        return res.json({ ok: true, excel: meta });
      }

      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        return res.status(500).json({ error: "Falta configurar BLOB_READ_WRITE_TOKEN en Vercel." });
      }

      const safe = toSafeFileName(originalName);
      const key = `excels/${id}/${Date.now()}_${safe}`;
      const url = await blobPutPublic(key, req.file.buffer, req.file.mimetype);
      const meta = { id, originalName, fileUrl: url, uploadedAt };
      await addExcelMeta(meta);
      return res.json({ ok: true, excel: meta });
    })
    .catch((e) => {
      console.error(e);
      res.status(500).json({ error: "Error al subir Excel." });
    });
});

app.get("/api/excels/:excelId/puntos", (req, res) => {
  try {
    const excelId = String(req.params.excelId || "");
    Promise.resolve()
      .then(async () => {
        const meta = await getExcelById(excelId);
        if (!meta) return res.status(404).json({ error: "Excel no encontrado." });
        const wb = await loadExcelWorkbook(meta);
        if (!wb) return res.status(404).json({ error: "No se pudo leer el Excel." });
        const commentsIndex = await loadCommentsIndex(excelId);
        const data = loadPuntosFromExcelWorkbook(wb, commentsIndex);
        res.json({ excel: meta, puntos: data.puntos, total: data.total });
      })
      .catch((e) => {
        console.error(e);
        res.status(500).json({ error: "Error al leer el archivo Excel." });
      });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error al leer el archivo Excel." });
  }
});

app.post("/api/excels/:excelId/puntos/:puntoId/comentario", uploadImage.single("foto"), (req, res) => {
  Promise.resolve()
    .then(async () => {
      const excelId = String(req.params.excelId || "");
      const puntoId = String(req.params.puntoId || "");
      const meta = await getExcelById(excelId);
      if (!meta) {
        if (!IS_VERCEL && req.file) fs.unlink(req.file.path, () => {});
        return res.status(404).json({ error: "Excel no encontrado." });
      }
      const texto = (req.body && req.body.comentario && String(req.body.comentario).trim()) || "";
      if (!texto) {
        if (!IS_VERCEL && req.file) fs.unlink(req.file.path, () => {});
        return res.status(400).json({ error: "El comentario es obligatorio." });
      }

      const now = new Date().toISOString();
      let fotoRef = null;

      if (req.file) {
        if (!IS_VERCEL) {
          const relativeFoto = path.posix.join(
            "comentarios",
            excelId,
            puntoId,
            "images",
            path.basename(req.file.path)
          );
          fotoRef = relativeFoto;
        } else {
          if (!process.env.BLOB_READ_WRITE_TOKEN) {
            return res.status(500).json({ error: "Falta configurar BLOB_READ_WRITE_TOKEN en Vercel." });
          }
          const safe = toSafeFileName(req.file.originalname || "evidencia.jpg");
          const key = `evidencias/${excelId}/${puntoId}/${Date.now()}_${safe}`;
          const url = await blobPutPublic(key, req.file.buffer, req.file.mimetype);
          fotoRef = url;
        }
      }

      const idx = await loadCommentsIndex(excelId);
      if (!idx.byPointId) idx.byPointId = {};
      const existing = idx.byPointId[puntoId] || { history: [] };
      const entry = { fecha: now, comentario: texto.slice(0, 5000), foto: fotoRef };
      const history = Array.isArray(existing.history) ? existing.history : [];
      history.push(entry);
      idx.byPointId[puntoId] = { latest: entry, history };
      await saveCommentsIndex(excelId, idx);

      res.json({ ok: true, latest: entry });
    })
    .catch((e) => {
      console.error(e);
      res.status(500).json({ error: "Error al guardar comentario." });
    });
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || "Error en la subida" });
  }
  res.status(500).json({ error: "Error interno" });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor en http://localhost:${PORT}`);
  });
}

module.exports = app;
