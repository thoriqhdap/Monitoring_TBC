/* ==========================================================================
   Tracing ACF TBC — Application Logic
   Pure Vanilla JS (offline-ready, zero dependencies)
   ========================================================================== */

(function () {
  "use strict";

  const STORAGE_KEYS = {
    checklist: "tracing_acf_tbc_checklist_v1",
    checklistMeta: "tracing_acf_tbc_checklist_meta_v1",
    shipments: "tracing_acf_tbc_shipments_v1",
    shipmentsInitialized: "tracing_acf_tbc_shipments_init_v1",
  };

  const VIEW_META = {
    dashboard: { crumb: "Dashboard Utama", title: "Tracing ACF TBC" },
    monitoring: { crumb: "Utama", title: "Monitoring" },
    pengertian: { crumb: "Menu SOP", title: "Pengertian & Tujuan" },
    kebijakan: { crumb: "Menu SOP", title: "Kebijakan & Dasar Hukum" },
    prosedur: { crumb: "Menu SOP", title: "Prosedur Pengiriman (18 Langkah)" },
    checklist: { crumb: "Menu SOP", title: "Checklist Kepatuhan SOP" },
    packaging: { crumb: "Menu SOP", title: "Panduan Triple Packaging (UN3373)" },
    tindaklanjut: { crumb: "Menu SOP", title: "Tindak Lanjut Hasil TCM" },
    unit: { crumb: "Menu SOP", title: "Unit Terkait" },
    ekspedisi: { crumb: "Operasional & Serah Terima", title: "Buku Ekspedisi & Serah Terima Sampel" },
  };

  const STATUS_BADGE = {
    Disiapkan: "neutral",
    Dikirim: "warning",
    "Diterima TCM": "info",
    "Hasil Keluar": "success",
    "Ditolak/Ulang": "danger",
  };

  const state = {
    view: "dashboard",
    faseFilter: "semua",
    prosedurSearch: "",
    statusFilter: "Semua",
    ekspedisiSearch: "",
    checklist: loadJson(STORAGE_KEYS.checklist, {}),
    checklistMeta: loadJson(STORAGE_KEYS.checklistMeta, {
      fasyankes: "",
      petugas: "",
      pasien: "",
      tanggal: getTodayIso(),
    }),
    shipments: loadShipments(),
  };

  // ---------- Helpers ----------
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  }

  function loadShipments() {
    const initialized = localStorage.getItem(STORAGE_KEYS.shipmentsInitialized);
    if (!initialized) {
      const sample = createSampleShipments();
      localStorage.setItem(STORAGE_KEYS.shipmentsInitialized, "1");
      saveJson(STORAGE_KEYS.shipments, sample);
      return sample;
    }
    return loadJson(STORAGE_KEYS.shipments, []);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getTodayIso() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function nowLocalInput() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatDateTime(val) {
    if (!val) return "—";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return escapeHtml(val);
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function isOverdue24h(item) {
    if (item.status !== "Dikirim" || !item.waktuKirim) return false;
    const sent = new Date(item.waktuKirim).getTime();
    if (Number.isNaN(sent)) return false;
    return Date.now() - sent > 24 * 3600 * 1000;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function getChecklistStats() {
    const total = SOP_DATA.prosedur.length;
    const done = SOP_DATA.prosedur.filter((s) => Boolean(state.checklist[s.no])).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }

  // ---------- Navigation ----------
  function setView(viewName) {
    if (!VIEW_META[viewName]) viewName = "dashboard";
    state.view = viewName;

    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${viewName}`);
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      if (btn.dataset.view === viewName) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    document.getElementById("topbarCrumb").textContent = VIEW_META[viewName].crumb;
    document.getElementById("topbarTitle").textContent = VIEW_META[viewName].title;

    closeDrawer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openDrawer() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarBackdrop").classList.add("open");
    document.getElementById("menuToggle").setAttribute("aria-expanded", "true");
  }

  function closeDrawer() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
    document.getElementById("menuToggle").setAttribute("aria-expanded", "false");
  }

  // ---------- Render: Sidebar Pills ----------
  function updateSidebarPills() {
    const { pct } = getChecklistStats();
    const checkPill = document.getElementById("sidebarChecklistPill");
    if (checkPill) checkPill.textContent = `${pct}%`;

    const overdueCount = state.shipments.filter(isOverdue24h).length;
    const alertPill = document.getElementById("sidebarAlertPill");
    if (alertPill) {
      alertPill.textContent = overdueCount > 0 ? `${overdueCount}!` : String(state.shipments.length);
      alertPill.classList.toggle("alert", overdueCount > 0);
      alertPill.title = overdueCount > 0
        ? `${overdueCount} sampel belum dikonfirmasi > 24 jam`
        : `${state.shipments.length} catatan pengiriman`;
    }
  }

  // ---------- Render: Dashboard ----------
  function renderDashboard() {
    const hasDemo = state.shipments.some((s) => s.isDemo);
    const demoNotice = document.getElementById("demoNotice");
    if (demoNotice) demoNotice.style.display = hasDemo ? "flex" : "none";

    const total = state.shipments.length;
    const dikirim = state.shipments.filter((s) => s.status === "Dikirim").length;
    const overdue = state.shipments.filter(isOverdue24h).length;
    const diterima = state.shipments.filter((s) => s.status === "Diterima TCM").length;
    const hasil = state.shipments.filter((s) => s.status === "Hasil Keluar").length;
    const ditolak = state.shipments.filter((s) => s.status === "Ditolak/Ulang").length;
    const disiapkan = state.shipments.filter((s) => s.status === "Disiapkan").length;

    const kpiHtml = `
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Total Terduga / Kiriman</span>
          <div class="kpi-icon teal" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </div>
        </div>
        <div class="kpi-value">${total}</div>
        <div class="kpi-foot">${state.shipments.reduce((acc, s) => acc + (Number(s.jumlahPot) || 0), 0)} total pot spesimen (S/P)</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Dalam Pengiriman</span>
          <div class="kpi-icon ${overdue > 0 ? "red" : "amber"}" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          </div>
        </div>
        <div class="kpi-value">${dikirim}</div>
        <div class="kpi-foot" style="color: ${overdue > 0 ? "var(--danger)" : "var(--text-muted)"}; font-weight: ${overdue > 0 ? 700 : 400};">
          ${overdue > 0 ? `${overdue} sampel lewat 1 × 24 jam!` : "Semua dalam batas 1 × 24 jam"}
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Hasil TCM Diterima</span>
          <div class="kpi-icon emerald" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>
          </div>
        </div>
        <div class="kpi-value">${hasil}</div>
        <div class="kpi-foot">${diterima} sampel sedang diproses lab TCM</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Ditolak / Ambil Ulang</span>
          <div class="kpi-icon red" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/></svg>
          </div>
        </div>
        <div class="kpi-value">${ditolak}</div>
        <div class="kpi-foot">Wajib edukasi &amp; pengambilan ulang (15.d)</div>
      </div>
    `;
    document.getElementById("dashboardKpis").innerHTML = kpiHtml;

    const denom = Math.max(total, 1);
    const bars = [
      { label: "Disiapkan (Triple Packaging)", count: disiapkan, cls: "teal" },
      { label: "Dikirim (Menunggu Konfirmasi TCM)", count: dikirim, cls: "amber" },
      { label: "Diterima Fasyankes TCM", count: diterima, cls: "blue" },
      { label: "Hasil TCM Keluar", count: hasil, cls: "emerald" },
      { label: "Ditolak / Ambil Ulang", count: ditolak, cls: "red" },
    ];
    document.getElementById("dashboardBars").innerHTML = bars
      .map(
        (b) => `
      <div>
        <div class="bar-item-head">
          <span>${b.label}</span>
          <strong>${b.count} (${Math.round((b.count / denom) * 100)}%)</strong>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${b.cls}" style="width: ${(b.count / denom) * 100}%;"></div>
        </div>
      </div>`
      )
      .join("");

    const chk = getChecklistStats();
    document.getElementById("dashCheckBadge").textContent = `${chk.done} / ${chk.total}`;
    document.getElementById("dashCheckPct").textContent = `${chk.pct}%`;
    document.getElementById("dashCheckBar").style.width = `${chk.pct}%`;

    const quickItems = [
      {
        view: "pengertian",
        title: "Pengertian & Tujuan",
        desc: "Identitas dokumen resmi, definisi pengiriman sampel, dan pengesahan Kepala Dinas Kesehatan.",
        color: "teal",
      },
      {
        view: "kebijakan",
        title: "Kebijakan & Dasar Hukum",
        desc: "9 regulasi mulai UU 17/2023, Perpres 67/2021, Permenkes TBC, PPI, K3, hingga Limbah B3.",
        color: "blue",
      },
      {
        view: "prosedur",
        title: "Prosedur SOP (18 Langkah)",
        desc: "Panduan lengkap dari persiapan alat, pengambilan dahak S/P, UN3373, hingga laporan bulanan SITB.",
        color: "emerald",
      },
      {
        view: "checklist",
        title: "Checklist Kepatuhan",
        desc: "Daftar periksa interaktif 18 langkah siap cetak sebelum penyerahan spesimen ke kurir.",
        color: "teal",
      },
      {
        view: "packaging",
        title: "Triple Packaging (UN3373)",
        desc: "Skema visual kemasan primer, sekunder, dan tersier (2–8 °C) serta penanganan tumpahan klorin 0,5%.",
        color: "amber",
      },
      {
        view: "tindaklanjut",
        title: "Tindak Lanjut Hasil TCM",
        desc: "Alur cepat untuk hasil MTB+ SR (TBC SO), MTB+ RR (TBC RO), Negatif, dan Invalid/Ditolak.",
        color: "red",
      },
    ];

    document.getElementById("dashboardQuickMenu").innerHTML = quickItems
      .map(
        (q) => `
      <button type="button" class="quick-card" data-goto="${q.view}">
        <div class="kpi-icon ${q.color}" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 18l6-6-6-6"/>
          </svg>
        </div>
        <div>
          <h3>${q.title}</h3>
          <p>${q.desc}</p>
        </div>
      </button>`
      )
      .join("");

    // Recent table (top 5)
    const recent = [...state.shipments].slice(0, 5);
    document.getElementById("dashboardRecentTable").innerHTML =
      recent.length === 0
        ? `<div class="empty-state"><h3>Belum ada data serah terima</h3><p>Klik "+ Tambah Pengiriman" untuk mulai mencatat pengiriman sampel.</p></div>`
        : buildShipmentTableHtml(recent, true);
  }

  // ---------- Render: Pengertian & Tujuan ----------
  function renderPengertian() {
    const m = SOP_DATA.meta;
    document.getElementById("pengertianContainer").innerHTML = `
      <div class="sop-doc-sheet">
        <div class="sop-doc-header">
          <div class="sop-doc-logo">
            <svg width="56" height="62" viewBox="0 0 64 72" fill="none" aria-label="Lambang placeholder instansi">
              <path d="M32 3L8 12v22c0 17.5 10.5 29.8 24 35 13.5-5.2 24-17.5 24-35V12L32 3z" fill="#0f766e" stroke="#0b2c32" stroke-width="2.5"/>
              <path d="M32 10L14 16.7v17.1c0 13.2 7.8 22.8 18 27.3 10.2-4.5 18-14.1 18-27.3V16.7L32 10z" fill="#f0fdfa"/>
              <rect x="29.5" y="19" width="5" height="25" rx="1.5" fill="#0f766e"/>
              <path d="M24 44h16l2 5H22l2-5z" fill="#b45309"/>
              <path d="M27 25h10M28 32h8" stroke="#0d9488" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <strong>${escapeHtml(m.instansi)}</strong>
          </div>
          <div class="sop-doc-title-area">
            <div class="sop-doc-main-title">
              <h3>${escapeHtml(m.judul)}</h3>
              <p>${escapeHtml(m.subjudul)}</p>
            </div>
            <div class="sop-meta-grid">
              <div class="sop-meta-cell">
                <span>No. Dokumen</span>
                <strong>${escapeHtml(m.noDokumen)}</strong>
              </div>
              <div class="sop-meta-cell">
                <span>No. Revisi</span>
                <strong>${escapeHtml(m.noRevisi)}</strong>
              </div>
              <div class="sop-meta-cell">
                <span>Halaman</span>
                <strong>${escapeHtml(m.halaman)}</strong>
              </div>
            </div>
          </div>
        </div>

        <div class="sop-sign-row">
          <div class="sop-sign-cell">
            <div class="label">Tanggal Terbit</div>
            <strong>${escapeHtml(m.tanggalTerbit)}</strong>
          </div>
          <div class="sop-sign-cell">
            <div class="label">Tanggal Revisi</div>
            <strong>${escapeHtml(m.tanggalRevisi)}</strong>
          </div>
          <div class="sop-sign-cell">
            <div class="label">Ditetapkan, ${escapeHtml(m.jabatanPenetap)}</div>
            <div class="sop-sign-name">${escapeHtml(m.namaPenetap)}</div>
          </div>
        </div>

        <div class="sop-def-row">
          <div class="sop-def-label">Pengertian</div>
          <div class="sop-def-value">${escapeHtml(SOP_DATA.pengertian)}</div>
        </div>
        <div class="sop-def-row">
          <div class="sop-def-label">Tujuan</div>
          <div class="sop-def-value">${escapeHtml(SOP_DATA.tujuan)}</div>
        </div>
      </div>

      <div class="notice">
        <div>
          <strong>Catatan Dokumen:</strong> Nomor dokumen, nomor revisi, tanggal terbit, dan tanggal revisi ditampilkan sesuai kondisi dokumen sumber PDF yang dilampirkan (kolom masih kosong / placeholder).
        </div>
      </div>
    `;
  }

  // ---------- Render: Kebijakan ----------
  function renderKebijakan() {
    document.getElementById("kebijakanContainer").innerHTML = SOP_DATA.kebijakan
      .map(
        (k) => `
      <article class="policy-card">
        <div class="policy-no">${k.no}</div>
        <div>
          <span class="badge ${k.jenis === "UU" || k.jenis === "PP" || k.jenis === "Perpres" ? "teal" : "info"}">${escapeHtml(k.jenis)}</span>
          <h3>${escapeHtml(k.judul)}</h3>
          <p>${escapeHtml(k.tentang)}</p>
        </div>
      </article>`
      )
      .join("");
  }

  // ---------- Render: Prosedur (18 Langkah) ----------
  function renderFaseChips() {
    document.getElementById("faseChips").innerHTML = SOP_DATA.faseProsedur
      .map(
        (f) => `
      <button type="button" class="chip ${state.faseFilter === f.id ? "active" : ""}" data-fase="${f.id}">
        ${escapeHtml(f.label)}
      </button>`
      )
      .join("");
  }

  function renderProsedur() {
    renderFaseChips();
    const q = state.prosedurSearch.trim().toLowerCase();
    const filtered = SOP_DATA.prosedur.filter((step) => {
      const matchFase = state.faseFilter === "semua" || step.fase === state.faseFilter;
      if (!matchFase) return false;
      if (!q) return true;
      const haystack = [
        step.no,
        step.faseLabel,
        step.pelaksana,
        step.ringkas,
        step.teks,
        step.catatan,
        ...step.poin.map((p) => p.teks),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    document.getElementById("prosedurCountBadge").textContent = `${filtered.length} Langkah`;

    if (filtered.length === 0) {
      document.getElementById("prosedurContainer").innerHTML = `
        <div class="card">
          <div class="empty-state">
            <h3>Langkah tidak ditemukan</h3>
            <p>Coba gunakan kata kunci lain atau ubah filter tahap prosedur.</p>
          </div>
        </div>`;
      return;
    }

    document.getElementById("prosedurContainer").innerHTML = filtered
      .map(
        (step) => `
      <article class="step-card">
        <div class="step-num">${step.no}</div>
        <div>
          <div class="step-meta">
            <span class="badge teal">${escapeHtml(step.faseLabel)}</span>
            <span class="badge neutral">${escapeHtml(step.pelaksana)}</span>
          </div>
          <h3 class="step-title">${escapeHtml(step.ringkas)}</h3>
          <p class="step-text">${escapeHtml(step.teks)}</p>
          ${
            step.poin.length > 0
              ? `<ul class="step-sublist">
                  ${step.poin
                    .map(
                      (p) => `<li><span class="step-subcode">${escapeHtml(p.kode)}.</span><span>${escapeHtml(p.teks)}</span></li>`
                    )
                    .join("")}
                </ul>`
              : ""
          }
          ${
            step.catatan
              ? `<div class="step-note">★ ${escapeHtml(step.catatan)}</div>`
              : ""
          }
        </div>
      </article>`
      )
      .join("");
  }

  // ---------- Render: Checklist ----------
  function renderChecklist() {
    document.getElementById("chkFasyankes").value = state.checklistMeta.fasyankes || "";
    document.getElementById("chkPetugas").value = state.checklistMeta.petugas || "";
    document.getElementById("chkPasien").value = state.checklistMeta.pasien || "";
    document.getElementById("chkTanggal").value = state.checklistMeta.tanggal || getTodayIso();

    const { total, done, pct } = getChecklistStats();
    document.getElementById("checklistSummaryText").textContent = `${done} dari ${total} langkah selesai`;
    document.getElementById("checklistSummaryPct").textContent = `${pct}%`;
    document.getElementById("checklistSummaryBar").style.width = `${pct}%`;

    document.getElementById("checklistContainer").innerHTML = SOP_DATA.prosedur
      .map((step) => {
        const checked = Boolean(state.checklist[step.no]);
        return `
        <label class="check-item ${checked ? "done" : ""}">
          <input type="checkbox" data-check-no="${step.no}" ${checked ? "checked" : ""} />
          <div>
            <div class="check-item-title">${step.no}. ${escapeHtml(step.ringkas)}</div>
            <div class="check-item-desc">${escapeHtml(step.faseLabel)} · ${escapeHtml(step.pelaksana)}${step.catatan ? ` — ${escapeHtml(step.catatan)}` : ""}</div>
          </div>
        </label>`;
      })
      .join("");
  }

  // ---------- Render: Triple Packaging ----------
  function renderPackaging() {
    document.getElementById("packagingCards").innerHTML = SOP_DATA.triplePackaging
      .map(
        (l) => `
      <article class="card">
        <div class="card-header">
          <div>
            <span class="badge ${l.warna === "primary" ? "teal" : l.warna}">${escapeHtml(l.lapis)}</span>
            <h3 class="card-title" style="margin-top: 8px;">${escapeHtml(l.judul)}</h3>
          </div>
        </div>
        <div class="card-body">
          <ul style="padding-left: 18px; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; color: var(--text-secondary);">
            ${l.poin.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}
          </ul>
        </div>
      </article>`
      )
      .join("");
  }

  // ---------- Render: Tindak Lanjut TCM ----------
  function renderTindakLanjut() {
    document.getElementById("tcmContainer").innerHTML = SOP_DATA.tindakLanjutTcm
      .map(
        (t) => `
      <article class="tcm-card ${t.warna}">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
          <span class="badge ${t.warna}">${escapeHtml(t.indikator)}</span>
          <span class="badge neutral">Langkah ${escapeHtml(t.kode)}</span>
        </div>
        <h3>${escapeHtml(t.judul)}</h3>
        <div class="tcm-diagnosis">${escapeHtml(t.diagnosis)}</div>
        <ul class="tcm-actions">
          ${t.tindakan.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}
        </ul>
      </article>`
      )
      .join("");
  }

  // ---------- Render: Unit Terkait ----------
  function renderUnit() {
    document.getElementById("unitContainer").innerHTML = SOP_DATA.unitTerkait
      .map(
        (u) => `
      <article class="unit-card">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span class="badge teal">Unit ${u.no}</span>
          <span class="badge neutral">${escapeHtml(u.tag)}</span>
        </div>
        <h3>${escapeHtml(u.nama)}</h3>
        <p>${escapeHtml(u.peran)}</p>
      </article>`
      )
      .join("");
  }

  // ---------- Render: Serah Terima & Ekspedisi ----------
  function buildShipmentTableHtml(rows, compact = false) {
    return `
      <table>
        <thead>
          <tr>
            <th>Pasien / ID SITB</th>
            <th>Spesimen</th>
            <th>Rute Pengiriman</th>
            <th>Waktu Kirim</th>
            <th>Status &amp; Hasil TCM</th>
            ${compact ? "" : `<th class="no-print">Aksi</th>`}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((r) => {
              const overdue = isOverdue24h(r);
              const badgeCls = STATUS_BADGE[r.status] || "neutral";
              return `
              <tr>
                <td>
                  <strong>${escapeHtml(r.namaPasien)}</strong>
                  <span class="table-sub">${escapeHtml(r.idSitb)}</span>
                </td>
                <td>
                  <span class="badge teal">${escapeHtml(r.kodeDahak)}</span>
                  <span class="table-sub">${Number(r.jumlahPot) || 0} pot</span>
                </td>
                <td>
                  <span>${escapeHtml(r.fasyankesPengirim)} → <strong>${escapeHtml(r.fasyankesTujuan)}</strong></span>
                  <span class="table-sub">Kurir: ${escapeHtml(r.namaKurir)}</span>
                </td>
                <td>
                  <span>${formatDateTime(r.waktuKirim)}</span>
                  ${overdue ? `<span class="badge danger" style="margin-top:4px;">&gt; 24 jam! Konfirmasi</span>` : ""}
                </td>
                <td>
                  <span class="badge ${badgeCls}">${escapeHtml(r.status)}</span>
                  <span class="table-sub">Hasil: ${escapeHtml(r.hasilTcm)}</span>
                  ${!compact && r.catatan ? `<span class="table-sub" style="color: var(--text-secondary);">${escapeHtml(r.catatan)}</span>` : ""}
                </td>
                ${
                  compact
                    ? ""
                    : `<td class="no-print">
                        <div class="action-group">
                          <button type="button" class="btn btn-secondary btn-sm" data-edit-id="${escapeHtml(r.id)}">Edit</button>
                          <button type="button" class="btn btn-danger-outline btn-sm" data-del-id="${escapeHtml(r.id)}">Hapus</button>
                        </div>
                      </td>`
                }
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>`;
  }

  function renderEkspedisi() {
    const statuses = ["Semua", "Disiapkan", "Dikirim", "Diterima TCM", "Hasil Keluar", "Ditolak/Ulang"];
    document.getElementById("statusFilterChips").innerHTML = statuses
      .map(
        (st) => `
      <button type="button" class="chip ${state.statusFilter === st ? "active" : ""}" data-status-filter="${st}">
        ${st}
      </button>`
      )
      .join("");

    // Monthly recap KPIs (Langkah 18)
    const total = state.shipments.length;
    const dikirim = state.shipments.filter((s) => s.status !== "Disiapkan").length;
    const hasil = state.shipments.filter((s) => s.status === "Hasil Keluar").length;
    const ditolak = state.shipments.filter((s) => s.status === "Ditolak/Ulang").length;
    const overdue = state.shipments.filter(isOverdue24h).length;

    document.getElementById("ekspedisiSummaryKpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Jumlah Terduga TBC Tercatat</div>
        <div class="kpi-value">${total}</div>
        <div class="kpi-foot">Sesuai register TB 06 / SITB</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Jumlah Sampel Dikirim</div>
        <div class="kpi-value">${dikirim}</div>
        <div class="kpi-foot">${overdue > 0 ? `${overdue} menunggu > 1 × 24 jam` : "Konfirmasi terkendali"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Jumlah Hasil Diterima</div>
        <div class="kpi-value">${hasil}</div>
        <div class="kpi-foot">Sudah tersedia di SITB</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Jumlah Sampel Ditolak</div>
        <div class="kpi-value">${ditolak}</div>
        <div class="kpi-foot">Perlu pengambilan dahak ulang</div>
      </div>
    `;

    const q = state.ekspedisiSearch.trim().toLowerCase();
    const filtered = state.shipments.filter((r) => {
      const okStatus = state.statusFilter === "Semua" || r.status === state.statusFilter;
      if (!okStatus) return false;
      if (!q) return true;
      return [r.namaPasien, r.idSitb, r.fasyankesPengirim, r.fasyankesTujuan, r.namaKurir, r.hasilTcm, r.catatan]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    document.getElementById("ekspedisiTableContainer").innerHTML =
      filtered.length === 0
        ? `<div class="empty-state"><h3>Tidak ada catatan yang cocok</h3><p>Tambahkan serah terima baru atau ubah kata kunci pencarian.</p></div>`
        : buildShipmentTableHtml(filtered, false);
  }

  // ---------- Modal CRUD ----------
  const modal = document.getElementById("shipmentModal");
  const form = document.getElementById("shipmentForm");

  function openShipmentModal(item = null) {
    form.reset();
    document.getElementById("shipmentModalTitle").textContent = item
      ? "Edit Catatan Serah Terima Sampel"
      : "Tambah Catatan Serah Terima Sampel";
    document.getElementById("fldId").value = item ? item.id : "";
    document.getElementById("fldNama").value = item ? item.namaPasien : "";
    document.getElementById("fldSitb").value = item ? item.idSitb : "";
    document.getElementById("fldKode").value = item ? item.kodeDahak : "S & P";
    document.getElementById("fldJumlah").value = item ? item.jumlahPot : 2;
    document.getElementById("fldPengirim").value = item ? item.fasyankesPengirim : state.checklistMeta.fasyankes || "";
    document.getElementById("fldTujuan").value = item ? item.fasyankesTujuan : "";
    document.getElementById("fldKurir").value = item ? item.namaKurir : "";
    document.getElementById("fldStatus").value = item ? item.status : "Dikirim";
    document.getElementById("fldWaktuAmbil").value = item ? item.waktuAmbil : nowLocalInput();
    document.getElementById("fldWaktuKirim").value = item ? item.waktuKirim : nowLocalInput();
    document.getElementById("fldHasil").value = item ? item.hasilTcm : "Belum ada";
    document.getElementById("fldCatatan").value = item ? item.catatan : "";

    if (typeof modal.showModal === "function") {
      modal.showModal();
    } else {
      modal.setAttribute("open", "");
    }
  }

  function closeShipmentModal() {
    if (typeof modal.close === "function") {
      modal.close();
    } else {
      modal.removeAttribute("open");
    }
  }

  // ---------- CSV Export ----------
  function exportShipmentsCsv() {
    if (state.shipments.length === 0) {
      showToast("Tidak ada data untuk diekspor.");
      return;
    }
    const headers = [
      "Nama Pasien",
      "ID SITB / TB 06",
      "Kode Dahak",
      "Jumlah Pot",
      "Fasyankes Pengirim",
      "Fasyankes Tujuan TCM",
      "Nama Kurir",
      "Waktu Pengambilan",
      "Waktu Pengiriman",
      "Status",
      "Hasil TCM",
      "Catatan",
    ];
    const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = state.shipments.map((s) =>
      [
        s.namaPasien,
        s.idSitb,
        s.kodeDahak,
        s.jumlahPot,
        s.fasyankesPengirim,
        s.fasyankesTujuan,
        s.namaKurir,
        s.waktuAmbil,
        s.waktuKirim,
        s.status,
        s.hasilTcm,
        s.catatan,
      ]
        .map(csvEscape)
        .join(",")
    );
    const content = "\uFEFF" + [headers.map(csvEscape).join(","), ...rows].join("\r\n");
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `serah-terima-sampel-tbc-${getTodayIso()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("File CSV berhasil diunduh.");
  }

  function refreshDynamicViews() {
    updateSidebarPills();
    renderDashboard();
    renderChecklist();
    renderEkspedisi();
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    // Sidebar nav clicks
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.view));
    });

    // Delegated data-goto clicks
    document.addEventListener("click", (e) => {
      const gotoBtn = e.target.closest("[data-goto]");
      if (gotoBtn) {
        setView(gotoBtn.dataset.goto);
        return;
      }

      const faseBtn = e.target.closest("[data-fase]");
      if (faseBtn) {
        state.faseFilter = faseBtn.dataset.fase;
        renderProsedur();
        return;
      }

      const statusBtn = e.target.closest("[data-status-filter]");
      if (statusBtn) {
        state.statusFilter = statusBtn.dataset.statusFilter;
        renderEkspedisi();
        return;
      }

      const editBtn = e.target.closest("[data-edit-id]");
      if (editBtn) {
        const found = state.shipments.find((s) => s.id === editBtn.dataset.editId);
        if (found) openShipmentModal(found);
        return;
      }

      const delBtn = e.target.closest("[data-del-id]");
      if (delBtn) {
        const target = state.shipments.find((s) => s.id === delBtn.dataset.delId);
        if (target && confirm(`Hapus catatan pengiriman atas nama "${target.namaPasien}"?`)) {
          state.shipments = state.shipments.filter((s) => s.id !== target.id);
          saveJson(STORAGE_KEYS.shipments, state.shipments);
          refreshDynamicViews();
          showToast("Catatan berhasil dihapus.");
        }
      }
    });

    // Mobile drawer
    document.getElementById("menuToggle").addEventListener("click", openDrawer);
    document.getElementById("sidebarBackdrop").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDrawer();
    });

    // Print
    document.getElementById("printBtn").addEventListener("click", () => window.print());

    // Global quick search jumps to Prosedur
    document.getElementById("globalSearch").addEventListener("input", (e) => {
      const val = e.target.value;
      state.prosedurSearch = val;
      document.getElementById("prosedurSearch").value = val;
      if (val.trim().length > 0 && state.view !== "prosedur") {
        setView("prosedur");
      }
      renderProsedur();
    });

    // Procedure local search
    document.getElementById("prosedurSearch").addEventListener("input", (e) => {
      state.prosedurSearch = e.target.value;
      renderProsedur();
    });

    // Ekspedisi search
    document.getElementById("ekspedisiSearch").addEventListener("input", (e) => {
      state.ekspedisiSearch = e.target.value;
      renderEkspedisi();
    });

    // Checklist toggles
    document.getElementById("checklistContainer").addEventListener("change", (e) => {
      const cb = e.target.closest("[data-check-no]");
      if (!cb) return;
      state.checklist[cb.dataset.checkNo] = cb.checked;
      saveJson(STORAGE_KEYS.checklist, state.checklist);
      refreshDynamicViews();
    });

    ["chkFasyankes", "chkPetugas", "chkPasien", "chkTanggal"].forEach((id) => {
      document.getElementById(id).addEventListener("input", () => {
        state.checklistMeta = {
          fasyankes: document.getElementById("chkFasyankes").value,
          petugas: document.getElementById("chkPetugas").value,
          pasien: document.getElementById("chkPasien").value,
          tanggal: document.getElementById("chkTanggal").value,
        };
        saveJson(STORAGE_KEYS.checklistMeta, state.checklistMeta);
      });
    });

    document.getElementById("checkAllBtn").addEventListener("click", () => {
      SOP_DATA.prosedur.forEach((s) => {
        state.checklist[s.no] = true;
      });
      saveJson(STORAGE_KEYS.checklist, state.checklist);
      refreshDynamicViews();
      showToast("Semua 18 langkah telah ditandai selesai.");
    });

    document.getElementById("resetCheckBtn").addEventListener("click", () => {
      if (confirm("Reset semua centang checklist kepatuhan SOP?")) {
        state.checklist = {};
        saveJson(STORAGE_KEYS.checklist, state.checklist);
        refreshDynamicViews();
        showToast("Checklist berhasil direset.");
      }
    });

    // Shipment modal triggers
    document.getElementById("addShipmentBtn").addEventListener("click", () => openShipmentModal(null));
    document.getElementById("dashAddShipmentBtn").addEventListener("click", () => openShipmentModal(null));
    document.getElementById("closeModalBtn").addEventListener("click", closeShipmentModal);
    document.getElementById("cancelModalBtn").addEventListener("click", closeShipmentModal);

    // Light dismiss on dialog backdrop click
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeShipmentModal();
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = document.getElementById("fldId").value || `shp-${Date.now()}`;
      const record = {
        id,
        isDemo: false,
        namaPasien: document.getElementById("fldNama").value.trim(),
        idSitb: document.getElementById("fldSitb").value.trim(),
        kodeDahak: document.getElementById("fldKode").value,
        jumlahPot: Number(document.getElementById("fldJumlah").value) || 1,
        fasyankesPengirim: document.getElementById("fldPengirim").value.trim(),
        fasyankesTujuan: document.getElementById("fldTujuan").value.trim(),
        namaKurir: document.getElementById("fldKurir").value.trim(),
        status: document.getElementById("fldStatus").value,
        waktuAmbil: document.getElementById("fldWaktuAmbil").value,
        waktuKirim: document.getElementById("fldWaktuKirim").value,
        hasilTcm: document.getElementById("fldHasil").value,
        catatan: document.getElementById("fldCatatan").value.trim(),
      };

      const idx = state.shipments.findIndex((s) => s.id === id);
      if (idx >= 0) {
        state.shipments[idx] = record;
        showToast("Data serah terima berhasil diperbarui.");
      } else {
        state.shipments.unshift(record);
        showToast("Data serah terima baru berhasil ditambahkan.");
      }
      saveJson(STORAGE_KEYS.shipments, state.shipments);
      closeShipmentModal();
      refreshDynamicViews();
    });

    // Demo data controls
    document.getElementById("clearDemoBtn").addEventListener("click", () => {
      if (confirm("Hapus semua data contoh dari Dashboard & Buku Ekspedisi?")) {
        state.shipments = state.shipments.filter((s) => !s.isDemo);
        saveJson(STORAGE_KEYS.shipments, state.shipments);
        refreshDynamicViews();
        showToast("Data contoh telah dihapus.");
      }
    });

    document.getElementById("restoreDemoBtn").addEventListener("click", () => {
      const demos = createSampleShipments();
      const nonDemo = state.shipments.filter((s) => !s.isDemo);
      state.shipments = [...nonDemo, ...demos];
      saveJson(STORAGE_KEYS.shipments, state.shipments);
      refreshDynamicViews();
      showToast("Data contoh berhasil dimuat ulang.");
    });

    document.getElementById("exportCsvBtn").addEventListener("click", exportShipmentsCsv);
  }

  // ---------- Init ----------
  renderPengertian();
  renderKebijakan();
  renderProsedur();
  renderPackaging();
  renderTindakLanjut();
  renderUnit();
  refreshDynamicViews();
  bindEvents();
})();
