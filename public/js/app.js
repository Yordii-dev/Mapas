(function () {
  "use strict";

  const appRoot = document.getElementById("appRoot");
  const metaCount = document.getElementById("metaCount");
  const mapEl = document.getElementById("map");
  const sidebar = document.getElementById("sidebar");
  const sidebarToggle = document.getElementById("sidebarToggle");
  const panelExpand = document.getElementById("panelExpand");
  const fabMenu = document.getElementById("fabMenu");

  function isDesktopLayout() {
    return window.matchMedia("(min-width: 768px)").matches;
  }
  const excelUploadForm = document.getElementById("excelUploadForm");
  const excelFile = document.getElementById("excelFile");
  const excelUploadBtn = document.getElementById("excelUploadBtn");
  const excelUploadStatus = document.getElementById("excelUploadStatus");
  const excelList = document.getElementById("excelList");

  const selectionHint = document.getElementById("selectionHint");
  const selectionEvidence = document.getElementById("selectionEvidence");
  const openComments = document.getElementById("openComments");

  const modal = document.getElementById("modalComments");
  const overlay = document.getElementById("overlay");
  const closeComments = document.getElementById("closeComments");
  const cancelComments = document.getElementById("cancelComments");
  const commentForm = document.getElementById("commentForm");
  const markerSummary = document.getElementById("markerSummary");
  const existingEvidence = document.getElementById("existingEvidence");
  const formStatus = document.getElementById("formStatus");
  const comentarioEl = document.getElementById("comentario");
  const fotoFile = document.getElementById("fotoFile");
  const fileName = document.getElementById("fileName");
  const btnCamera = document.getElementById("btnCamera");
  const cameraPanel = document.getElementById("cameraPanel");
  const videoCam = document.getElementById("videoCam");
  const canvasCam = document.getElementById("canvasCam");
  const btnCapture = document.getElementById("btnCapture");
  const btnStopCam = document.getElementById("btnStopCam");
  const submitComments = document.getElementById("submitComments");

  let map;
  let markersLayer;
  let currentExcelId = null;
  let currentExcelName = "";
  let currentPuntos = [];
  let selectedPoint = null;
  let selectedMarker = null;
  const markerById = new Map();

  let camStream = null;
  let capturedBlob = null;
  let capturedName = "";

  function escapeHtml(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function popupHtml(p) {
    const codigo = p.codigo != null && p.codigo !== "" ? escapeHtml(p.codigo) : "—";
    const hasC = !!(p.comentario && p.comentario.comentario);
    const badge = hasC
      ? '<div style="margin-bottom:6px;font-weight:600;color:#16a34a">Con comentario</div>'
      : "";
    return (
      badge +
      '<dl class="popup-detail">' +
      "<dt>Razón social</dt><dd>" +
      escapeHtml(p.razonSocial || "—") +
      "</dd>" +
      "<dt>Dirección</dt><dd>" +
      escapeHtml(p.direccion || "—") +
      "</dd>" +
      "<dt>Código</dt><dd>" +
      codigo +
      "</dd>" +
      "<dt>ZN</dt><dd>" +
      escapeHtml(p.zn || "—") +
      "</dd>" +
      "<dt>Ruta</dt><dd>" +
      escapeHtml(p.ru || "—") +
      "</dd>" +
      "<dt>GV / SV</dt><dd>" +
      escapeHtml((p.gv || "") + (p.sv ? " · " + p.sv : "")) +
      "</dd>" +
      "</dl>"
    );
  }

  function markerIcon({ commented, selected }) {
    const cls =
      "marker-icon" +
      (commented ? " marker-icon--commented" : "") +
      (selected ? " marker-icon--selected" : "");
    return L.divIcon({
      className: "",
      html: `<div class="${cls}"></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
    });
  }

  function initMap(center, zoom) {
    if (map) {
      map.remove();
      map = null;
      markerById.clear();
    }
    map = L.map(mapEl, { zoomControl: true }).setView(center, zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    markersLayer = L.layerGroup().addTo(map);
  }

  function fitToMarkers(puntos) {
    if (!puntos.length) return;
    const bounds = L.latLngBounds(puntos.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds.pad(0.12), { maxZoom: 16 });
  }

  function renderMarkers(puntos) {
    markersLayer.clearLayers();
    markerById.clear();
    puntos.forEach((p) => {
      const commented = !!(p.comentario && p.comentario.comentario);
      const isSelected = selectedPoint && String(selectedPoint.id) === String(p.id);
      const m = L.marker([p.lat, p.lng], { icon: markerIcon({ commented, selected: isSelected }) });
      m.bindPopup(popupHtml(p), { maxWidth: 320 });
      m.on("click", () => {
        selectPoint(p.id);
      });
      markersLayer.addLayer(m);
      markerById.set(String(p.id), m);
    });
  }

  function clearSelection() {
    selectedPoint = null;
    selectedMarker = null;
    selectionHint.textContent = "Seleccione un marcador en el mapa.";
    openComments.disabled = true;
    openComments.hidden = true;
    selectionEvidence.hidden = true;
    selectionEvidence.innerHTML = "";
  }

  function renderEvidenceBox(p) {
    const c = p && p.comentario;
    if (!c || !c.comentario) {
      selectionEvidence.hidden = true;
      selectionEvidence.innerHTML = "";
      return;
    }
    const fotoSrc =
      c.foto && /^https?:\/\//i.test(String(c.foto))
        ? String(c.foto)
        : c.foto
          ? `/uploads/${String(c.foto).replace(/^\/+/, "")}`
          : "";
    const img = fotoSrc ? `<img class="evidence__img" src="${escapeHtml(fotoSrc)}" alt="Evidencia" />` : "";
    selectionEvidence.hidden = false;
    selectionEvidence.innerHTML =
      `<div class="evidence">` +
      `<div class="evidence__label">Comentario enviado</div>` +
      `<div>${escapeHtml(c.comentario)}</div>` +
      `<div class="evidence__label">Fecha</div>` +
      `<div>${escapeHtml(c.fecha || "")}</div>` +
      (img ? `<div class="evidence__label">Evidencia</div>${img}` : "") +
      `</div>`;
  }

  function selectPoint(pointId) {
    const p = currentPuntos.find((x) => String(x.id) === String(pointId)) || null;
    selectedPoint = p;
    openComments.hidden = !p;
    openComments.disabled = !p;
    selectionHint.textContent = p
      ? `Punto #${p.id} seleccionado.`
      : "Seleccione un marcador en el mapa.";
    renderEvidenceBox(p);

    // Update marker icons (selected state)
    if (selectedMarker) {
      const oldP = currentPuntos.find((x) => String(x.id) === String(selectedMarker.__pid));
      if (oldP) {
        selectedMarker.setIcon(
          markerIcon({ commented: !!(oldP.comentario && oldP.comentario.comentario), selected: false })
        );
      }
    }
    const m = markerById.get(String(pointId));
    if (m) {
      m.__pid = String(pointId);
      const commented = !!(p && p.comentario && p.comentario.comentario);
      m.setIcon(markerIcon({ commented, selected: true }));
      // Mantener popup consistente con el estado actual del punto
      m.setPopupContent(popupHtml(p));
      selectedMarker = m;
    }
  }

  function renderExcelList(items) {
    excelList.innerHTML = "";
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "file-item";
      li.style.cursor = "default";
      li.innerHTML = `<div class="file-item__name">No hay archivos subidos</div><div class="file-item__meta">Suba un Excel para iniciar</div>`;
      excelList.appendChild(li);
      return;
    }
    items.forEach((x) => {
      const li = document.createElement("li");
      li.className = "file-item" + (x.id === currentExcelId ? " is-active" : "");
      li.setAttribute("role", "button");
      li.tabIndex = 0;
      li.innerHTML =
        `<div class="file-item__name">${escapeHtml(x.originalName || x.storedName || x.id)}</div>` +
        `<div class="file-item__meta">${escapeHtml(x.uploadedAt || "")}</div>`;
      li.addEventListener("click", () => loadExcel(x.id));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") loadExcel(x.id);
      });
      excelList.appendChild(li);
    });
  }

  async function fetchExcels() {
    const res = await fetch("/api/excels");
    const data = await res.json().catch(() => ({}));
    const items = (data && data.excels) || [];
    renderExcelList(Array.isArray(items) ? items : []);
    return Array.isArray(items) ? items : [];
  }

  async function loadExcel(excelId) {
    clearSelection();
    currentExcelId = excelId;
    await fetchExcels();
    metaCount.textContent = "Cargando puntos…";

    const res = await fetch(`/api/excels/${encodeURIComponent(excelId)}/puntos`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      metaCount.textContent = data.error || "Error al cargar datos.";
      initMap([-15.5, -70.13], 13);
      return;
    }
    currentExcelName = (data.excel && (data.excel.originalName || data.excel.storedName)) || "";
    const puntos = data.puntos || [];
    currentPuntos = puntos;
    metaCount.textContent =
      (currentExcelName ? currentExcelName + " · " : "") +
      data.total +
      " punto" +
      (data.total !== 1 ? "s" : "") +
      " en el mapa";

    const first = puntos[0];
    const center = first ? [first.lat, first.lng] : [-15.5, -70.13];
    initMap(center, first ? 14 : 13);
    renderMarkers(puntos);
    if (puntos.length) fitToMarkers(puntos);
  }

  async function boot() {
    initMap([-15.5, -70.13], 13);
    clearSelection();
    const items = await fetchExcels();
    if (items.length) {
      await loadExcel(items[0].id);
    } else {
      metaCount.textContent = "Suba un Excel para cargar el mapa.";
    }
  }

  function setModal(open) {
    modal.hidden = !open;
    overlay.hidden = !open;
    openComments.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      closeComments.focus();
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
      resetCamera();
      commentForm.reset();
      capturedBlob = null;
      capturedName = "";
      fileName.textContent = "";
      formStatus.textContent = "";
      formStatus.className = "form-status";
      markerSummary.textContent = "";
      existingEvidence.hidden = true;
      existingEvidence.innerHTML = "";
    }
  }

  function stopCamera() {
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    videoCam.srcObject = null;
    cameraPanel.hidden = true;
  }

  function resetCamera() {
    stopCamera();
    fotoFile.value = "";
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      formStatus.textContent = "La cámara no está disponible en este navegador. Use «Elegir archivo».";
      formStatus.className = "form-status error";
      return;
    }
    try {
      stopCamera();
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      videoCam.srcObject = camStream;
      cameraPanel.hidden = false;
      formStatus.textContent = "";
      formStatus.className = "form-status";
    } catch (e) {
      formStatus.textContent =
        "No se pudo acceder a la cámara. Compruebe permisos o elija un archivo.";
      formStatus.className = "form-status error";
    }
  }

  function capturePhoto() {
    const w = videoCam.videoWidth;
    const h = videoCam.videoHeight;
    if (!w || !h) return;
    canvasCam.width = w;
    canvasCam.height = h;
    const ctx = canvasCam.getContext("2d");
    ctx.drawImage(videoCam, 0, 0);
    canvasCam.toBlob(
      (blob) => {
        if (!blob) return;
        capturedBlob = blob;
        capturedName = "captura-" + Date.now() + ".jpg";
        fileName.textContent = "Foto capturada: " + capturedName;
        fotoFile.value = "";
        stopCamera();
        formStatus.textContent = "Foto lista para enviar.";
        formStatus.className = "form-status ok";
      },
      "image/jpeg",
      0.92
    );
  }

  openComments.addEventListener("click", () => {
    if (!selectedPoint || !currentExcelId) return;
    const p = selectedPoint;
    const title =
      (p.razonSocial ? p.razonSocial : "Punto #" + p.id) + (p.direccion ? " — " + p.direccion : "");
    markerSummary.textContent = title;

    const c = p.comentario;
    if (c && c.comentario) {
      // Precargar el comentario existente para mantener consistencia
      comentarioEl.value = c.comentario;
      const fotoSrc =
        c.foto && /^https?:\/\//i.test(String(c.foto))
          ? String(c.foto)
          : c.foto
            ? `/uploads/${String(c.foto).replace(/^\/+/, "")}`
            : "";
      const img = fotoSrc ? `<img class="evidence__img" src="${escapeHtml(fotoSrc)}" alt="Evidencia" />` : "";
      existingEvidence.hidden = false;
      existingEvidence.innerHTML =
        `<div class="evidence__label">Ya existe un comentario</div>` +
        `<div style="margin-top:6px">${escapeHtml(c.comentario)}</div>` +
        (img ? `<div class="evidence__label" style="margin-top:10px">Evidencia</div>${img}` : "");
    } else {
      comentarioEl.value = "";
      existingEvidence.hidden = true;
      existingEvidence.innerHTML = "";
    }
    setModal(true);
  });
  closeComments.addEventListener("click", () => setModal(false));
  cancelComments.addEventListener("click", () => setModal(false));
  overlay.addEventListener("click", () => setModal(false));

  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setModal(false);
  });

  function syncPanelChrome() {
    const collapsed = sidebar.classList.contains("collapsed");
    if (isDesktopLayout()) {
      appRoot.classList.toggle("app--panel-collapsed", collapsed);
      sidebarToggle.setAttribute("aria-label", collapsed ? "Mostrar panel" : "Ocultar panel");
      sidebarToggle.textContent = collapsed ? "▶" : "◀";
    } else {
      appRoot.classList.remove("app--panel-collapsed");
      sidebarToggle.setAttribute("aria-label", "Ocultar panel");
      sidebarToggle.textContent = "◀";
    }
    if (map) map.invalidateSize();
  }

  sidebarToggle.addEventListener("click", () => {
    sidebar.classList.toggle("collapsed");
    syncPanelChrome();
  });

  panelExpand.addEventListener("click", () => {
    sidebar.classList.remove("collapsed");
    appRoot.classList.remove("app--panel-collapsed");
    sidebarToggle.setAttribute("aria-label", "Ocultar panel");
    sidebarToggle.textContent = "◀";
    if (map) map.invalidateSize();
  });

  fabMenu.addEventListener("click", () => {
    sidebar.classList.toggle("collapsed");
    if (!isDesktopLayout()) {
      if (map) map.invalidateSize();
    } else {
      syncPanelChrome();
    }
  });

  window.addEventListener("resize", () => {
    if (!isDesktopLayout()) {
      appRoot.classList.remove("app--panel-collapsed");
    } else {
      syncPanelChrome();
    }
    if (map) map.invalidateSize();
  });

  fotoFile.addEventListener("change", () => {
    capturedBlob = null;
    capturedName = "";
    const f = fotoFile.files && fotoFile.files[0];
    fileName.textContent = f ? "Archivo: " + f.name : "";
  });

  btnCamera.addEventListener("click", startCamera);
  btnCapture.addEventListener("click", capturePhoto);
  btnStopCam.addEventListener("click", () => {
    stopCamera();
  });

  commentForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    formStatus.textContent = "";
    formStatus.className = "form-status";
    const comentario = (comentarioEl.value || "").trim();
    if (!comentario) {
      formStatus.textContent = "Escriba un comentario.";
      formStatus.className = "form-status error";
      return;
    }
    const fd = new FormData();
    fd.append("comentario", comentario);
    if (capturedBlob) {
      fd.append("foto", capturedBlob, capturedName || "captura.jpg");
    } else if (fotoFile.files && fotoFile.files[0]) {
      fd.append("foto", fotoFile.files[0]);
    }
    submitComments.disabled = true;
    try {
      if (!currentExcelId || !selectedPoint) {
        formStatus.textContent = "Seleccione un marcador primero.";
        formStatus.className = "form-status error";
        return;
      }
      const res = await fetch(
        `/api/excels/${encodeURIComponent(currentExcelId)}/puntos/${encodeURIComponent(String(selectedPoint.id))}/comentario`,
        { method: "POST", body: fd }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        formStatus.textContent = data.error || "No se pudo enviar.";
        formStatus.className = "form-status error";
        return;
      }
      if (data && data.latest && selectedPoint) {
        selectedPoint.comentario = data.latest;
        renderEvidenceBox(selectedPoint);
        const m = markerById.get(String(selectedPoint.id));
        if (m) {
          m.setIcon(markerIcon({ commented: true, selected: true }));
          m.setPopupContent(popupHtml(selectedPoint));
        }
      }
      formStatus.textContent = "Comentario enviado correctamente.";
      formStatus.className = "form-status ok";
      commentForm.reset();
      capturedBlob = null;
      capturedName = "";
      fileName.textContent = "";
      setTimeout(() => setModal(false), 1200);
    } catch {
      formStatus.textContent = "Error de red. Intente de nuevo.";
      formStatus.className = "form-status error";
    } finally {
      submitComments.disabled = false;
    }
  });

  excelUploadForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    excelUploadStatus.textContent = "";
    excelUploadStatus.className = "upload__status";
    const f = excelFile.files && excelFile.files[0];
    if (!f) {
      excelUploadStatus.textContent = "Seleccione un archivo Excel.";
      excelUploadStatus.className = "upload__status error";
      return;
    }
    excelUploadBtn.disabled = true;
    try {
      const fd = new FormData();
      fd.append("excel", f);
      const res = await fetch("/api/excels", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        excelUploadStatus.textContent = data.error || "No se pudo subir el Excel.";
        excelUploadStatus.className = "upload__status error";
        return;
      }
      excelUploadStatus.textContent = "Excel cargado correctamente.";
      excelUploadStatus.className = "upload__status ok";
      excelUploadForm.reset();
      await fetchExcels();
      if (data && data.excel && data.excel.id) {
        await loadExcel(data.excel.id);
      }
    } catch {
      excelUploadStatus.textContent = "Error de red. Intente de nuevo.";
      excelUploadStatus.className = "upload__status error";
    } finally {
      excelUploadBtn.disabled = false;
    }
  });

  if (window.matchMedia("(max-width: 767px)").matches) {
    fotoFile.setAttribute("capture", "environment");
  }

  boot();
})();
