/* ==========================================================================
   PT TRIMADARA KARYA NUSANTARA — Business Management System
   script.js (Upgraded Edition)
   ========================================================================== */

(() => {
  "use strict";

  const APP_NAME = "Business Management System";
  const COMPANY_NAME = "PT Trimadara Karya Nusantara";
  const DEFAULT_IDLE_MINUTES = 10;

  // ------------------------------------------------------------------------
  // 1. SUPABASE CONFIGURATION & SAFE HELPERS
  // ------------------------------------------------------------------------
  const SUPABASE_URL = window.SUPABASE_URL || "https://bdprhmhyepzilrytnvjp.supabase.co";
  const SUPABASE_KEY = window.SUPABASE_KEY || "sb_publishable_EZuEUGMFF4FwVoUXl_Qf7A_ddJMfB8o";

  let sb = null;
  if (window.supabase && SUPABASE_URL && SUPABASE_KEY) {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  } else if (window.supabaseClient) {
    sb = window.supabaseClient;
  }

  const state = {
    session: null,
    user: null,
    profile: null,
    role: "karyawan",
    activePage: "dashboard",
    idleMinutes: DEFAULT_IDLE_MINUTES,
    idleTimer: null,
    idleDeadline: 0,
    lang: localStorage.getItem("bms_lang") || "id",
    theme: localStorage.getItem("bms_theme") || "light",
    charts: {},
    cache: {
      profiles: [],
      projects: [],
      invoices: [],
      expenses: [],
      announcements: [],
      activities: [],
      company: {},
      fieldReports: [],
      budgets: [],
    },
  };

  // DOM helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatIDR(val) {
    const num = Number(val) || 0;
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(num);
  }

  function formatDate(d) {
    if (!d) return "-";
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function formatDateTime(d) {
    if (!d) return "-";
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function toast(message, type = "info") {
    let container = $("#toastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "toastContainer";
      container.style.cssText =
        "position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;max-width:340px;";
      document.body.appendChild(container);
    }
    const el = document.createElement("div");
    const bg =
      type === "success"
        ? "#0f766e"
        : type === "error"
        ? "#b91c1c"
        : type === "warning"
        ? "#b45309"
        : "#1e293b";
    el.style.cssText = `background:${bg};color:#fff;padding:12px 16px;border-radius:10px;box-shadow:0 10px 25px rgba(0,0,0,.18);font-size:13px;line-height:1.4;transition:opacity .25s ease;`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 300);
    }, 3500);
  }

  function safeStorageGet(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore quota errors
    }
  }

  // ------------------------------------------------------------------------
  // 2. ROLE & RBAC HELPERS
  // ------------------------------------------------------------------------
  function normalizeRole(r) {
    const val = String(r || "karyawan").toLowerCase().trim();
    if (val.includes("super")) return "super_admin";
    if (val.includes("komisaris utama")) return "komisaris_utama";
    if (val.includes("komisaris")) return "komisaris";
    if (val.includes("direktur")) return "direktur";
    if (val.includes("fat") && val.includes("spv")) return "fat_spv";
    if (val.includes("fat") || val.includes("finance")) return "fat";
    return "karyawan";
  }

  function isSuperAdmin() {
    return normalizeRole(state.role) === "super_admin";
  }

  function isExecutive() {
    return ["super_admin", "komisaris_utama", "komisaris", "direktur"].includes(
      normalizeRole(state.role)
    );
  }

  function isFatAdmin() {
    const r = normalizeRole(state.role);
    return (
      r === "super_admin" ||
      r === "direktur" ||
      r === "fat_spv" ||
      r === "fat" ||
      Boolean(state.profile?.is_fat_spv)
    );
  }

  function canDeleteInvoice() {
    // Pembatasan ketat: hapus permanen invoice hanya untuk Super Admin
    return isSuperAdmin();
  }

  // ------------------------------------------------------------------------
  // 3. SIGNED URL & IMAGE LOADER (Untuk Bucket Privat Supabase)
  // ------------------------------------------------------------------------
  async function getSignedUrl(bucket, path, expiresIn = 3600) {
    if (!path) return "";
    if (/^https?:\/\//i.test(path) || path.startsWith("data:")) return path;
    if (!sb) return path;
    try {
      const { data, error } = await sb.storage
        .from(bucket)
        .createSignedUrl(path, expiresIn);
      if (error) {
        const pub = sb.storage.from(bucket).getPublicUrl(path);
        return pub?.data?.publicUrl || "";
      }
      return data?.signedUrl || "";
    } catch {
      return "";
    }
  }

  async function loadImageAsDataURL(url) {
    if (!url) return "";
    if (url.startsWith("data:")) return url;
    try {
      const res = await fetch(url, { mode: "cors" });
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch {
      return "";
    }
  }

  // ------------------------------------------------------------------------
  // 4. BRANDING, THEME, LANG & IDLE AUTO-LOGOUT (10 MENIT, COUNTDOWN HIDDEN)
  // ------------------------------------------------------------------------
  function applyBrandingAndUI() {
    document.title = `${APP_NAME} — ${COMPANY_NAME}`;
    $$("[data-app-name]").forEach((el) => (el.textContent = APP_NAME));

    // Rename legacy "Corporate Management System" labels in DOM if present
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      null
    );
    let node;
    while ((node = walker.nextNode())) {
      if (
        node.nodeValue &&
        node.nodeValue.includes("Corporate Management System")
      ) {
        node.nodeValue = node.nodeValue.replace(
          /Corporate Management System/g,
          APP_NAME
        );
      }
    }

    // Hide session countdown pill/timer cleanly
    const countdownEl = $("#sessionCountdown");
    if (countdownEl) {
      countdownEl.style.display = "none";
      countdownEl.textContent = "";
    }
    const pillEl = $("#sessionPill");
    if (pillEl) {
      pillEl.style.display = "none";
      pillEl.classList.remove("warning");
    }

    // Apply theme
    document.documentElement.setAttribute("data-theme", state.theme);
  }

  function startIdleMonitor() {
    stopIdleMonitor();
    state.idleMinutes = DEFAULT_IDLE_MINUTES;

    const resetIdle = () => {
      state.idleDeadline = Date.now() + state.idleMinutes * 60 * 1000;
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((evt) =>
      window.addEventListener(evt, resetIdle, { passive: true })
    );

    resetIdle();

    // Cek setiap 15 detik tanpa menampilkan hitung mundur
    state.idleTimer = setInterval(() => {
      if (!state.user) return;
      if (Date.now() >= state.idleDeadline) {
        toast("Sesi berakhir otomatis karena tidak ada aktivitas selama 10 menit.", "warning");
        handleLogout();
      }
    }, 15000);
  }

  function stopIdleMonitor() {
    if (state.idleTimer) {
      clearInterval(state.idleTimer);
      state.idleTimer = null;
    }
  }

  // ------------------------------------------------------------------------
  // 5. ACTIVITY LOGGER
  // ------------------------------------------------------------------------
  function logActivity(action, module = "Umum", detail = "") {
    const entry = {
      id: "act_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      user_name: state.profile?.full_name || state.user?.email || "Pengguna",
      role: state.role,
      module,
      action,
      detail,
      created_at: new Date().toISOString(),
    };
    state.cache.activities.unshift(entry);
    state.cache.activities = state.cache.activities.slice(0, 100);
    safeStorageSet("bms_activities", state.cache.activities);

    if (sb) {
      sb.from("activity_logs")
        .insert({
          user_id: state.user?.id || null,
          user_name: entry.user_name,
          module: entry.module,
          action: entry.action,
          detail: entry.detail,
        })
        .then(() => {})
        .catch(() => {});
    }
  }

  // ------------------------------------------------------------------------
  // 6. AUTHENTICATION & SESSION
  // ------------------------------------------------------------------------
  async function handleLogin(e) {
    if (e) e.preventDefault();
    const email = ($("#loginEmail")?.value || "").trim();
    const password = $("#loginPassword")?.value || "";
    if (!email || !password) {
      toast("Email dan kata sandi wajib diisi.", "error");
      return;
    }

    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        toast("Gagal masuk: " + error.message, "error");
        return;
      }
      state.session = data.session;
      state.user = data.user;
      await loadUserProfile();
    } else {
      // Fallback local demo session if Supabase isn't initialized yet
      state.user = { id: "local_admin", email };
      state.role = "super_admin";
      state.profile = {
        id: "local_admin",
        full_name: "Administrator",
        email,
        role: "super_admin",
        position: "Super Admin",
      };
    }

    showAppView();
    logActivity("Login ke sistem", "Auth", email);
    startIdleMonitor();
    navigateTo("dashboard");
  }

  async function handleLogout() {
    stopIdleMonitor();
    if (sb) {
      try {
        await sb.auth.signOut();
      } catch {
        // ignore
      }
    }
    state.session = null;
    state.user = null;
    state.profile = null;
    showLoginView();
  }

  async function loadUserProfile() {
    if (!sb || !state.user) return;
    try {
      const { data } = await sb
        .from("profiles")
        .select("*")
        .eq("id", state.user.id)
        .single();
      if (data) {
        state.profile = data;
        state.role = normalizeRole(data.role);
      }
    } catch {
      state.role = normalizeRole(state.user?.user_metadata?.role || "karyawan");
    }
  }

  function showLoginView() {
    const loginView = $("#loginView");
    const appView = $("#appView");
    if (loginView) loginView.style.display = "";
    if (appView) appView.style.display = "none";
  }

  function showAppView() {
    const loginView = $("#loginView");
    const appView = $("#appView");
    if (loginView) loginView.style.display = "none";
    if (appView) appView.style.display = "";
    applyBrandingAndUI();
    ensureExtraSidebarMenus();
  }

  // ------------------------------------------------------------------------
  // 7. SIDEBAR NAVIGATION & NEW MENUS
  // ------------------------------------------------------------------------
  function ensureExtraSidebarMenus() {
    const navList =
      $("#sidebarNav") || $(".sidebar-nav") || $("aside nav");
    if (!navList) return;

    const addNavItem = (page, label, iconText) => {
      if (navList.querySelector(`[data-page="${page}"]`)) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-item";
      btn.setAttribute("data-page", page);
      btn.innerHTML = `<span class="nav-icon">${iconText}</span><span class="nav-label">${esc(
        label
      )}</span>`;
      btn.addEventListener("click", () => navigateTo(page));
      navList.appendChild(btn);
    };

    if (isSuperAdmin() || isExecutive()) {
      addNavItem("announcements", "Pengumuman", "📢");
    }
    addNavItem("activities", "Aktivitas Terbaru", "🕒");
    if (normalizeRole(state.role) === "karyawan" || isSuperAdmin()) {
      addNavItem("field_reports", "Laporan Lapangan", "📝");
      addNavItem("budget_manage", "Kelola Anggaran", "💰");
    }
  }

  function getContentContainer() {
    return (
      $("#mainContent") ||
      $("#pageContent") ||
      $("main .content") ||
      $("main")
    );
  }

  function navigateTo(page) {
    state.activePage = page;
    $$("[data-page]").forEach((el) => {
      el.classList.toggle("active", el.getAttribute("data-page") === page);
    });

    const titleEl = $("#pageTitle");
    const titles = {
      dashboard: "Dashboard",
      company: "Company Profile",
      manpower: "Man Power",
      projects: "Project Management",
      fat: "Finance, Accounting & Tax",
      reports: "Rekap Laporan",
      announcements: "Pengumuman",
      activities: "Aktivitas Terbaru",
      field_reports: "Laporan Kegiatan & Lapangan",
      budget_manage: "Kelola Anggaran",
      profile: "Profil Saya",
      settings: "Setting Akun",
    };
    if (titleEl) titleEl.textContent = titles[page] || "Dashboard";

    switch (page) {
      case "dashboard":
        return renderDashboard();
      case "company":
        return renderCompanyProfile();
      case "manpower":
        return renderManpower();
      case "projects":
        return renderProjects();
      case "fat":
        return renderFAT();
      case "reports":
        return renderReports();
      case "announcements":
        return renderAnnouncements();
      case "activities":
        return renderActivities();
      case "field_reports":
        return renderFieldReports();
      case "budget_manage":
        return renderBudgetManage();
      case "profile":
        return renderProfile();
      case "settings":
        return renderSettings();
      default:
        return renderDashboard();
    }
  }

  // ------------------------------------------------------------------------
  // 8. MODULE: DASHBOARD
  // ------------------------------------------------------------------------
  function renderDashboard() {
    const c = getContentContainer();
    if (!c) return;

    const totalManpower = state.cache.profiles.length || 0;
    const activeProjects = state.cache.projects.filter(
      (p) => (p.status || "").toLowerCase() !== "selesai"
    ).length;
    const publishedAnnouncements = state.cache.announcements.filter(
      (a) => a.status === "published"
    );

    const isKaryawan = normalizeRole(state.role) === "karyawan";

    c.innerHTML = `
      <div class="card-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:20px;">
        <div class="card" style="padding:18px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
          <div style="font-size:12px;color:#64748b;">Total Man Power</div>
          <div style="font-size:26px;font-weight:700;margin-top:6px;">${totalManpower}</div>
        </div>
        <div class="card" style="padding:18px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
          <div style="font-size:12px;color:#64748b;">Proyek Aktif</div>
          <div style="font-size:26px;font-weight:700;margin-top:6px;">${activeProjects}</div>
        </div>
        <div class="card" style="padding:18px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
          <div style="font-size:12px;color:#64748b;">Pengumuman Aktif</div>
          <div style="font-size:26px;font-weight:700;margin-top:6px;">${publishedAnnouncements.length}</div>
        </div>
        ${
          isKaryawan
            ? `<div class="card" style="padding:18px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
                <div style="font-size:12px;color:#64748b;">Laporan Lapangan Saya</div>
                <div style="font-size:26px;font-weight:700;margin-top:6px;">${state.cache.fieldReports.length}</div>
              </div>`
            : `<div class="card" style="padding:18px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
                <div style="font-size:12px;color:#64748b;">Total Invoice</div>
                <div style="font-size:26px;font-weight:700;margin-top:6px;">${state.cache.invoices.length}</div>
              </div>`
        }
      </div>

      <div class="card" style="padding:20px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:16px;">Pengumuman Terbaru</h3>
          ${
            isSuperAdmin()
              ? `<button type="button" class="btn btn-primary" id="btnDashNewAnn">+ Buat Pengumuman</button>`
              : ""
          }
        </div>
        ${
          publishedAnnouncements.length === 0
            ? `<p style="color:#64748b;margin:0;">Belum ada pengumuman yang dipublikasikan.</p>`
            : publishedAnnouncements
                .slice(0, 5)
                .map(
                  (a) => `
                <div style="padding:12px 0;border-bottom:1px solid #f1f5f9;">
                  <div style="display:flex;justify-content:space-between;gap:8px;">
                    <strong>${esc(a.title)}</strong>
                    <span style="font-size:12px;color:#64748b;">${esc(a.date || formatDate(a.created_at))}</span>
                  </div>
                  <div style="font-size:12px;color:#0f766e;margin:2px 0;">${esc(a.category)} • Audiens: ${esc(a.audience)}</div>
                  <p style="margin:6px 0 0;font-size:13px;color:#334155;">${esc(a.content)}</p>
                </div>`
                )
                .join("")
        }
      </div>
    `;

    $("#btnDashNewAnn")?.addEventListener("click", () =>
      navigateTo("announcements")
    );
  }

  // ------------------------------------------------------------------------
  // 9. MODULE: PENGUMUMAN (SUPER ADMIN: KATEGORI, FORMAT, WA, DRAFT/PUBLISH)
  // ------------------------------------------------------------------------
  function renderAnnouncements() {
    const c = getContentContainer();
    if (!c) return;

    const list = state.cache.announcements;
    c.innerHTML = `
      ${
        isSuperAdmin()
          ? `
      <div class="card" style="padding:20px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;margin-bottom:20px;">
        <h3 style="margin:0 0 14px;">Buat Pengumuman Baru</h3>
        <form id="announcementForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
          <input type="text" id="annTitle" placeholder="Judul Pengumuman" required class="form-control" />
          <select id="annCategory" class="form-control">
            <option value="Operasional">Operasional</option>
            <option value="HR & Kebijakan">HR & Kebijakan</option>
            <option value="Keuangan">Keuangan</option>
            <option value="Darurat">Darurat</option>
            <option value="Acara">Acara</option>
          </select>
          <select id="annFormat" class="form-control">
            <option value="Teks">Teks</option>
            <option value="Memo Resmi">Memo Resmi</option>
            <option value="Poster/Gambar">Poster/Gambar</option>
          </select>
          <input type="date" id="annDate" class="form-control" value="${new Date()
            .toISOString()
            .slice(0, 10)}" />
          <input type="text" id="annSender" placeholder="Pengirim" class="form-control" value="${esc(
            state.profile?.full_name || "Super Admin"
          )}" />
          <select id="annAudience" class="form-control">
            <option value="Semua Pengguna">Semua Pengguna</option>
            <option value="Karyawan">Karyawan</option>
            <option value="FAT & Finance">FAT & Finance</option>
            <option value="Manajemen & Direksi">Manajemen & Direksi</option>
          </select>
          <textarea id="annContent" placeholder="Isi pengumuman..." required class="form-control" style="grid-column:1/-1;min-height:90px;"></textarea>
          <input type="tel" id="annWaNumber" placeholder="No. WhatsApp tujuan (opsional, mis. 62812...)" class="form-control" />
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button type="submit" data-status="published" class="btn btn-primary">Publish</button>
            <button type="button" id="btnSaveAnnDraft" class="btn btn-secondary">Simpan Draft</button>
          </div>
        </form>
      </div>`
          : ""
      }

      <div class="card" style="padding:20px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
        <h3 style="margin:0 0 12px;">Daftar Pengumuman</h3>
        ${
          list.length === 0
            ? `<p style="color:#64748b;">Belum ada pengumuman.</p>`
            : list
                .map((a) => {
                  const waText = encodeURIComponent(
                    `*${a.title}*\nKategori: ${a.category}\nTanggal: ${a.date}\nPengirim: ${a.sender}\n\n${a.content}`
                  );
                  const waUrl = a.wa_number
                    ? `https://wa.me/${a.wa_number.replace(/\D/g, "")}?text=${waText}`
                    : `https://wa.me/?text=${waText}`;
                  return `
                  <div style="padding:14px;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <strong>${esc(a.title)}</strong>
                      <span style="font-size:11px;padding:3px 8px;border-radius:999px;background:${
                        a.status === "published" ? "#dcfce7" : "#fef3c7"
                      };color:${
                        a.status === "published" ? "#166534" : "#92400e"
                      };">${a.status === "published" ? "Published" : "Draft"}</span>
                    </div>
                    <div style="font-size:12px;color:#64748b;margin:4px 0;">
                      ${esc(a.category)} | Format: ${esc(a.format)} | Audiens: ${esc(a.audience)} | Pengirim: ${esc(a.sender)} | ${esc(a.date)}
                    </div>
                    <p style="margin:8px 0;font-size:13px;">${esc(a.content)}</p>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <a href="${waUrl}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">Kirim via WhatsApp</a>
                      ${
                        isSuperAdmin()
                          ? `<button type="button" class="btn btn-sm btn-danger" data-del-ann="${esc(a.id)}">Hapus</button>`
                          : ""
                      }
                    </div>
                  </div>`;
                })
                .join("")
        }
      </div>
    `;

    const saveAnn = (status) => {
      const title = ($("#annTitle")?.value || "").trim();
      const content = ($("#annContent")?.value || "").trim();
      if (!title || !content) {
        toast("Judul dan isi pengumuman wajib diisi.", "error");
        return;
      }
      const item = {
        id: "ann_" + Date.now(),
        title,
        category: $("#annCategory")?.value || "Operasional",
        format: $("#annFormat")?.value || "Teks",
        date: $("#annDate")?.value || new Date().toISOString().slice(0, 10),
        sender: $("#annSender")?.value || "Super Admin",
        audience: $("#annAudience")?.value || "Semua Pengguna",
        content,
        wa_number: ($("#annWaNumber")?.value || "").trim(),
        status,
        created_at: new Date().toISOString(),
      };
      state.cache.announcements.unshift(item);
      safeStorageSet("bms_announcements", state.cache.announcements);
      logActivity(
        status === "published" ? "Publish pengumuman" : "Simpan draft pengumuman",
        "Pengumuman",
        title
      );
      toast(
        status === "published"
          ? "Pengumuman berhasil dipublikasikan."
          : "Pengumuman disimpan sebagai draft.",
        "success"
      );
      renderAnnouncements();
    };

    $("#announcementForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      saveAnn("published");
    });
    $("#btnSaveAnnDraft")?.addEventListener("click", () => saveAnn("draft"));

    $$("[data-del-ann]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-del-ann");
        state.cache.announcements = state.cache.announcements.filter(
          (x) => x.id !== id
        );
        safeStorageSet("bms_announcements", state.cache.announcements);
        toast("Pengumuman dihapus.", "info");
        renderAnnouncements();
      });
    });
  }

  // ------------------------------------------------------------------------
  // 10. MODULE: AKTIVITAS TERBARU (SIDEBAR MENU)
  // ------------------------------------------------------------------------
  function renderActivities() {
    const c = getContentContainer();
    if (!c) return;
    const acts = state.cache.activities;
    c.innerHTML = `
      <div class="card" style="padding:20px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
        <h3 style="margin:0 0 12px;">Aktivitas Terbaru</h3>
        ${
          acts.length === 0
            ? `<p style="color:#64748b;">Belum ada aktivitas tercatat.</p>`
            : `<div style="overflow-x:auto;">
                <table class="table" style="width:100%;border-collapse:collapse;">
                  <thead>
                    <tr style="text-align:left;border-bottom:2px solid #e2e8f0;">
                      <th style="padding:8px;">Waktu</th>
                      <th style="padding:8px;">Pengguna</th>
                      <th style="padding:8px;">Modul</th>
                      <th style="padding:8px;">Aksi</th>
                      <th style="padding:8px;">Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${acts
                      .map(
                        (a) => `
                      <tr style="border-bottom:1px solid #f1f5f9;">
                        <td style="padding:8px;white-space:nowrap;">${formatDateTime(a.created_at)}</td>
                        <td style="padding:8px;">${esc(a.user_name)}</td>
                        <td style="padding:8px;">${esc(a.module)}</td>
                        <td style="padding:8px;">${esc(a.action)}</td>
                        <td style="padding:8px;">${esc(a.detail)}</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    `;
  }

  // ------------------------------------------------------------------------
  // 11. MODULE: COMPANY PROFILE (BAGAN ORGANISASI & UPLOAD NIB/NPWP)
  // ------------------------------------------------------------------------
  async function exportCompanyProfilePDF() {
    if (!window.jspdf?.jsPDF) {
      toast("Library PDF (jsPDF) belum termuat.", "error");
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(COMPANY_NAME, 14, 20);
    doc.setFontSize(11);
    doc.text(`NIB: ${state.cache.company.nib || "-"}`, 14, 30);
    doc.text(`NPWP: ${state.cache.company.npwp || "-"}`, 14, 37);

    // Gunakan signed URL agar aman untuk bucket privat Supabase
    if (state.cache.company.logo_path) {
      const signed = await getSignedUrl(
        "project-docs",
        state.cache.company.logo_path
      );
      const dataUrl = await loadImageAsDataURL(signed);
      if (dataUrl) {
        try {
          doc.addImage(dataUrl, "PNG", 155, 12, 35, 20);
        } catch {
          // skip invalid image format
        }
      }
    }
    doc.save("Company-Profile-TKN.pdf");
    toast("Company Profile PDF berhasil diunduh.", "success");
  }

  function renderCompanyProfile() {
    const c = getContentContainer();
    if (!c) return;
    const comp = state.cache.company;
    c.innerHTML = `
      <div class="card" style="padding:20px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;margin-bottom:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px;">
          <h3 style="margin:0;">Company Profile & Legalitas</h3>
          <button type="button" id="btnExportCompanyPDF" class="btn btn-primary">Unduh PDF</button>
        </div>
        <form id="companyForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
          <div>
            <label>Nomor NIB</label>
            <input type="text" id="compNIB" class="form-control" value="${esc(comp.nib || "")}" />
          </div>
          <div>
            <label>Upload Dokumen NIB (PDF/JPG)</label>
            <input type="file" id="compNIBFile" class="form-control" accept=".pdf,.jpg,.jpeg,.png" />
          </div>
          <div>
            <label>Nomor NPWP</label>
            <input type="text" id="compNPWP" class="form-control" value="${esc(comp.npwp || "")}" />
          </div>
          <div>
            <label>Upload Dokumen NPWP (PDF/JPG)</label>
            <input type="file" id="compNPWPFile" class="form-control" accept=".pdf,.jpg,.jpeg,.png" />
          </div>
          <div style="grid-column:1/-1;">
            <button type="submit" class="btn btn-primary">Simpan Data Perusahaan</button>
          </div>
        </form>
      </div>

      <div class="card" style="padding:20px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;">
        <h3 style="margin:0 0 12px;">Struktur Bagan Organisasi</h3>
        <div class="org-chart-grid" style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:12px 0;">
          <div style="padding:10px 22px;border-radius:10px;background:#0f172a;color:#fff;font-weight:600;">Komisaris Utama</div>
          <div style="width:2px;height:18px;background:#cbd5e1;"></div>
          <div style="padding:10px 22px;border-radius:10px;background:#1e40af;color:#fff;font-weight:600;">Direktur</div>
          <div style="display:flex;gap:16px;flex-wrap:wrap;justify-content:center;">
            <div style="padding:8px 16px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;">HRGA</div>
            <div style="padding:8px 16px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;">FAT</div>
            <div style="padding:8px 16px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;">Produksi & IT</div>
          </div>
        </div>
      </div>
    `;

    $("#btnExportCompanyPDF")?.addEventListener("click", exportCompanyProfilePDF);
    $("#companyForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.cache.company.nib = ($("#compNIB")?.value || "").trim();
      state.cache.company.npwp = ($("#compNPWP")?.value || "").trim();
      safeStorageSet("bms_company", state.cache.company);
      logActivity("Update legalitas perusahaan", "Company Profile", "NIB/NPWP");
      toast("Data Company Profile berhasil disimpan.", "success");
    });
  }

  // ------------------------------------------------------------------------
  // 12. MODULE: MAN POWER (GENDER, STATISTIK, CHECKLIST PRA-EKSPOR PDF/EXCEL)
  // ------------------------------------------------------------------------
  function renderManpower() {
    const c = getContentContainer();
    if (!c) return;
    const rows = state.cache.profiles;
    const male = rows.filter((r) => (r.gender || "").toLowerCase() === "l").length;
    const female = rows.filter((r) => (r.gender || "").toLowerCase() === "p").length;

    c.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:16px;">
        <div class="card" style="padding:16px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;">
          <div style="font-size:12px;color:#64748b;">Total Man Power</div>
          <div style="font-size:22px;font-weight:700;">${rows.length}</div>
        </div>
        <div class="card" style="padding:16px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;">
          <div style="font-size:12px;color:#64748b;">Laki-laki</div>
          <div style="font-size:22px;font-weight:700;">${male}</div>
        </div>
        <div class="card" style="padding:16px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;">
          <div style="font-size:12px;color:#64748b;">Perempuan</div>
          <div style="font-size:22px;font-weight:700;">${female}</div>
        </div>
      </div>

      <div class="card" style="padding:16px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <h3 style="margin:0;">Checklist Kolom Pra-Ekspor</h3>
          <div style="display:flex;gap:8px;">
            <button type="button" id="btnMpExportExcel" class="btn btn-primary btn-sm">Export Excel</button>
          </div>
        </div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:13px;">
          <label><input type="checkbox" class="mp-col" value="full_name" checked /> Nama</label>
          <label><input type="checkbox" class="mp-col" value="gender" checked /> Gender</label>
          <label><input type="checkbox" class="mp-col" value="position" checked /> Jabatan</label>
          <label><input type="checkbox" class="mp-col" value="status" checked /> Status</label>
          <label><input type="checkbox" class="mp-col" value="email" /> Email</label>
        </div>
      </div>

      <div class="card" style="padding:16px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow-x:auto;">
        <table class="table" style="width:100%;border-collapse:collapse;">
          <thead>
            <tr style="text-align:left;border-bottom:2px solid #e2e8f0;">
              <th style="padding:8px;">Nama</th>
              <th style="padding:8px;">Gender</th>
              <th style="padding:8px;">Jabatan</th>
              <th style="padding:8px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows.length === 0
                ? `<tr><td colspan="4" style="padding:12px;color:#64748b;">Belum ada data karyawan.</td></tr>`
                : rows
                    .map(
                      (r) => `
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:8px;">${esc(r.full_name)}</td>
                    <td style="padding:8px;">${esc(r.gender === "L" ? "Laki-laki" : r.gender === "P" ? "Perempuan" : "-")}</td>
                    <td style="padding:8px;">${esc(r.position || r.role || "-")}</td>
                    <td style="padding:8px;">${esc(r.status || "Aktif")}</td>
                  </tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    `;

    $("#btnMpExportExcel")?.addEventListener("click", () => {
      if (!window.XLSX) {
        toast("Library SheetJS (XLSX) belum termuat.", "error");
        return;
      }
      const cols = $$(".mp-col:checked").map((el) => el.value);
      const data = rows.map((r) => {
        const obj = {};
        cols.forEach((col) => (obj[col] = r[col] ?? ""));
        return obj;
      });
      const ws = window.XLSX.utils.json_to_sheet(data);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, "Manpower");
      window.XLSX.writeFile(wb, "Manpower-TKN.xlsx");
      toast("Excel Manpower berhasil diunduh.", "success");
    });
  }

  // ------------------------------------------------------------------------
  // 13. MODULE: PROJECT MANAGEMENT (EKSPOR EXCEL PROYEK AKTIF)
  // ------------------------------------------------------------------------
  function renderProjects() {
    const c = getContentContainer();
    if (!c) return;
    const active = state.cache.projects.filter(
      (p) => (p.status || "").toLowerCase() !== "selesai"
    );

    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <h3 style="margin:0;">Daftar Proyek Aktif (${active.length})</h3>
          <button type="button" id="btnExportActiveProjects" class="btn btn-primary btn-sm">Export Excel Proyek Aktif</button>
        </div>
        <div style="overflow-x:auto;">
          <table class="table" style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="text-align:left;border-bottom:2px solid #e2e8f0;">
                <th style="padding:8px;">Nama Proyek</th>
                <th style="padding:8px;">Mitra</th>
                <th style="padding:8px;">Status</th>
                <th style="padding:8px;">Nilai</th>
              </tr>
            </thead>
            <tbody>
              ${
                active.length === 0
                  ? `<tr><td colspan="4" style="padding:12px;color:#64748b;">Tidak ada proyek aktif.</td></tr>`
                  : active
                      .map(
                        (p) => `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="padding:8px;">${esc(p.name)}</td>
                      <td style="padding:8px;">${esc(p.partner || "-")}</td>
                      <td style="padding:8px;">${esc(p.status || "Berjalan")}</td>
                      <td style="padding:8px;">${formatIDR(p.value || 0)}</td>
                    </tr>`
                      )
                      .join("")
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    $("#btnExportActiveProjects")?.addEventListener("click", () => {
      if (!window.XLSX) {
        toast("Library SheetJS (XLSX) belum termuat.", "error");
        return;
      }
      const ws = window.XLSX.utils.json_to_sheet(active);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, "Proyek Aktif");
      window.XLSX.writeFile(wb, "Proyek-Aktif-TKN.xlsx");
      toast("Excel proyek aktif berhasil diunduh.", "success");
    });
  }

  // ------------------------------------------------------------------------
  // 14. MODULE: FAT (HAPUS INVOICE KHUSUS SUPER ADMIN + TTD DIREKTUR)
  // ------------------------------------------------------------------------
  function renderFAT() {
    const c = getContentContainer();
    if (!c) return;
    const invoices = state.cache.invoices;

    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <h3 style="margin:0;">Finance, Accounting & Tax — Invoice</h3>
          ${
            isFatAdmin()
              ? `<span style="font-size:12px;color:#0f766e;">Akses FAT Aktif (Hapus permanen: khusus Super Admin)</span>`
              : `<span style="font-size:12px;color:#64748b;">Mode Lihat</span>`
          }
        </div>
        <div style="overflow-x:auto;">
          <table class="table" style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="text-align:left;border-bottom:2px solid #e2e8f0;">
                <th style="padding:8px;">No. Invoice</th>
                <th style="padding:8px;">Klien</th>
                <th style="padding:8px;">Total</th>
                <th style="padding:8px;">Status</th>
                <th style="padding:8px;">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${
                invoices.length === 0
                  ? `<tr><td colspan="5" style="padding:12px;color:#64748b;">Belum ada invoice.</td></tr>`
                  : invoices
                      .map(
                        (inv) => `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="padding:8px;">${esc(inv.number)}</td>
                      <td style="padding:8px;">${esc(inv.client)}</td>
                      <td style="padding:8px;">${formatIDR(inv.total)}</td>
                      <td style="padding:8px;">${esc(inv.status || "Draft")}</td>
                      <td style="padding:8px;display:flex;gap:6px;flex-wrap:wrap;">
                        <button type="button" class="btn btn-sm btn-secondary" data-pdf-inv="${esc(inv.id)}">PDF (TTD Direktur)</button>
                        ${
                          canDeleteInvoice()
                            ? `<button type="button" class="btn btn-sm btn-danger" data-del-inv="${esc(inv.id)}">Hapus</button>`
                            : ""
                        }
                      </td>
                    </tr>`
                      )
                      .join("")
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    $$("[data-pdf-inv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const inv = invoices.find(
          (i) => i.id === btn.getAttribute("data-pdf-inv")
        );
        if (!inv || !window.jspdf?.jsPDF) {
          toast("Library jsPDF belum termuat.", "error");
          return;
        }
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        doc.setFontSize(16);
        doc.text(`INVOICE — ${inv.number}`, 14, 20);
        doc.setFontSize(11);
        doc.text(`Klien: ${inv.client}`, 14, 32);
        doc.text(`Total: ${formatIDR(inv.total)}`, 14, 40);
        doc.text(`Status: ${inv.status || "Draft"}`, 14, 48);

        // Blok tanda tangan direktur otomatis
        doc.text("Hormat kami,", 140, 80);
        doc.line(140, 102, 190, 102);
        doc.text("Direktur", 140, 108);
        doc.text(COMPANY_NAME, 140, 114);
        doc.save(`Invoice-${inv.number}.pdf`);
        toast("PDF Invoice dengan TTD Direktur siap.", "success");
      });
    });

    $$("[data-del-inv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!canDeleteInvoice()) {
          toast("Hanya Super Admin yang berwenang menghapus invoice.", "error");
          return;
        }
        const id = btn.getAttribute("data-del-inv");
        state.cache.invoices = state.cache.invoices.filter((i) => i.id !== id);
        safeStorageSet("bms_invoices", state.cache.invoices);
        logActivity("Hapus permanen invoice", "FAT", id);
        toast("Invoice dihapus oleh Super Admin.", "info");
        renderFAT();
      });
    });
  }

  // ------------------------------------------------------------------------
  // 15. MODULE: REKAP LAPORAN (EKSPOR PERFORMA KARYAWAN)
  // ------------------------------------------------------------------------
  function renderReports() {
    const c = getContentContainer();
    if (!c) return;
    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <h3 style="margin:0;">Rekap Laporan & Performa Karyawan</h3>
          <button type="button" id="btnExportPerfExcel" class="btn btn-primary btn-sm">Export Excel Performa</button>
        </div>
        <p style="color:#64748b;margin-top:10px;">Gunakan tombol di atas untuk mengunduh rekap performa karyawan dan laporan kegiatan lapangan.</p>
      </div>
    `;

    $("#btnExportPerfExcel")?.addEventListener("click", () => {
      if (!window.XLSX) {
        toast("Library SheetJS (XLSX) belum termuat.", "error");
        return;
      }
      const data = state.cache.profiles.map((p) => ({
        Nama: p.full_name,
        Jabatan: p.position || p.role,
        Status: p.status || "Aktif",
      }));
      const ws = window.XLSX.utils.json_to_sheet(data);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, "Performa");
      window.XLSX.writeFile(wb, "Rekap-Performa-Karyawan.xlsx");
      toast("Rekap performa berhasil diunduh.", "success");
    });
  }

  // ------------------------------------------------------------------------
  // 16. MODULE: KARYAWAN — LAPORAN KEGIATAN, EVENT, PERJALANAN & LAPANGAN
  // ------------------------------------------------------------------------
  function renderFieldReports() {
    const c = getContentContainer();
    if (!c) return;
    const reports = state.cache.fieldReports;

    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
        <h3 style="margin:0 0 12px;">Input Laporan Kegiatan / Perjalanan / Lapangan</h3>
        <form id="fieldReportForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
          <select id="frType" class="form-control">
            <option value="Kegiatan">Kegiatan</option>
            <option value="Event">Event</option>
            <option value="Perjalanan Dinas">Perjalanan Dinas</option>
            <option value="Kunjungan Lapangan">Kunjungan Lapangan</option>
          </select>
          <input type="date" id="frDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}" required />
          <input type="text" id="frTitle" placeholder="Judul Kegiatan" class="form-control" required />
          <input type="text" id="frLocation" placeholder="Lokasi" class="form-control" />
          <textarea id="frNote" placeholder="Ringkasan hasil & tindak lanjut..." class="form-control" style="grid-column:1/-1;min-height:80px;"></textarea>
          <button type="submit" class="btn btn-primary" style="width:max-content;">Simpan Laporan</button>
        </form>
      </div>

      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <h3 style="margin:0 0 12px;">Riwayat Laporan Lapangan</h3>
        ${
          reports.length === 0
            ? `<p style="color:#64748b;">Belum ada laporan lapangan.</p>`
            : reports
                .map(
                  (r) => `
              <div style="padding:12px 0;border-bottom:1px solid #f1f5f9;">
                <strong>${esc(r.title)}</strong> <span style="font-size:12px;color:#0f766e;">[${esc(r.type)}]</span>
                <div style="font-size:12px;color:#64748b;">${esc(r.date)} • ${esc(r.location || "-")}</div>
                <p style="margin:4px 0 0;font-size:13px;">${esc(r.note)}</p>
              </div>`
                )
                .join("")
        }
      </div>
    `;

    $("#fieldReportForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.cache.fieldReports.unshift({
        id: "fr_" + Date.now(),
        type: $("#frType")?.value || "Kegiatan",
        date: $("#frDate")?.value || "",
        title: ($("#frTitle")?.value || "").trim(),
        location: ($("#frLocation")?.value || "").trim(),
        note: ($("#frNote")?.value || "").trim(),
        created_at: new Date().toISOString(),
      });
      safeStorageSet("bms_field_reports", state.cache.fieldReports);
      logActivity("Tambah laporan lapangan", "Laporan Lapangan", $("#frTitle")?.value || "");
      toast("Laporan lapangan tersimpan.", "success");
      renderFieldReports();
    });
  }

  // ------------------------------------------------------------------------
  // 17. MODULE: KARYAWAN — KELOLA ANGGARAN
  // ------------------------------------------------------------------------
  function renderBudgetManage() {
    const c = getContentContainer();
    if (!c) return;
    const budgets = state.cache.budgets;
    const total = budgets.reduce((s, b) => s + (Number(b.amount) || 0), 0);

    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
        <h3 style="margin:0 0 12px;">Kelola Anggaran Operasional</h3>
        <form id="budgetForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
          <input type="text" id="bgItem" placeholder="Nama Keperluan" required class="form-control" />
          <input type="number" id="bgAmount" placeholder="Nominal (Rp)" required min="0" class="form-control" />
          <input type="date" id="bgDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}" />
          <button type="submit" class="btn btn-primary">Ajukan / Catat</button>
        </form>
      </div>

      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;">Daftar Anggaran</h3>
          <strong>Total: ${formatIDR(total)}</strong>
        </div>
        ${
          budgets.length === 0
            ? `<p style="color:#64748b;">Belum ada pencatatan anggaran.</p>`
            : budgets
                .map(
                  (b) => `
              <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #f1f5f9;">
                <div>
                  <strong>${esc(b.item)}</strong>
                  <div style="font-size:12px;color:#64748b;">${esc(b.date)}</div>
                </div>
                <strong>${formatIDR(b.amount)}</strong>
              </div>`
                )
                .join("")
        }
      </div>
    `;

    $("#budgetForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.cache.budgets.unshift({
        id: "bg_" + Date.now(),
        item: ($("#bgItem")?.value || "").trim(),
        amount: Number($("#bgAmount")?.value || 0),
        date: $("#bgDate")?.value || "",
      });
      safeStorageSet("bms_budgets", state.cache.budgets);
      logActivity("Catat anggaran", "Kelola Anggaran", $("#bgItem")?.value || "");
      toast("Anggaran berhasil dicatat.", "success");
      renderBudgetManage();
    });
  }

  // ------------------------------------------------------------------------
  // 18. MODULE: PROFIL SAYA (PENDIDIKAN, GENDER, PENGALAMAN + BUKTI, LABEL)
  // ------------------------------------------------------------------------
  function renderProfile() {
    const c = getContentContainer();
    if (!c) return;
    const p = state.profile || {};

    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <h3 style="margin:0 0 14px;">Profil Saya</h3>
        <form id="profileForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
          <div>
            <label>Nama Lengkap</label>
            <input type="text" id="profName" class="form-control" value="${esc(p.full_name || "")}" />
          </div>
          <div>
            <label>Jenis Kelamin</label>
            <select id="profGender" class="form-control">
              <option value="" ${!p.gender ? "selected" : ""}>Pilih</option>
              <option value="L" ${p.gender === "L" ? "selected" : ""}>Laki-laki</option>
              <option value="P" ${p.gender === "P" ? "selected" : ""}>Perempuan</option>
            </select>
          </div>
          <div>
            <label>Pendidikan Terakhir</label>
            <select id="profEduLevel" class="form-control">
              <option value="SMA/SMK">SMA/SMK</option>
              <option value="D3">D3</option>
              <option value="S1" selected>S1</option>
              <option value="S2">S2</option>
              <option value="S3">S3</option>
            </select>
          </div>
          <div>
            <label>Jurusan / Institusi</label>
            <input type="text" id="profEduMajor" class="form-control" value="${esc(p.edu_major || "")}" />
          </div>
          <div style="grid-column:1/-1;">
            <label>Pengalaman Kerja</label>
            <textarea id="profExp" class="form-control" style="min-height:70px;" placeholder="Jabatan, perusahaan, periode...">${esc(p.experience || "")}</textarea>
          </div>
          <div>
            <label>Label Dokumen</label>
            <input type="text" id="profDocLabel" class="form-control" placeholder="Contoh: Ijazah / Paklaring" value="${esc(p.doc_label || "")}" />
          </div>
          <div>
            <label>Upload Bukti / Dokumen</label>
            <input type="file" id="profDocFile" class="form-control" accept=".pdf,.jpg,.jpeg,.png" />
          </div>
          <div style="grid-column:1/-1;">
            <button type="submit" class="btn btn-primary">Simpan Profil</button>
          </div>
        </form>
      </div>
    `;

    $("#profileForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.profile = {
        ...state.profile,
        full_name: ($("#profName")?.value || "").trim(),
        gender: $("#profGender")?.value || "",
        edu_level: $("#profEduLevel")?.value || "",
        edu_major: ($("#profEduMajor")?.value || "").trim(),
        experience: ($("#profExp")?.value || "").trim(),
        doc_label: ($("#profDocLabel")?.value || "").trim(),
      };
      safeStorageSet("bms_profile", state.profile);
      logActivity("Update profil saya", "Profil Saya", state.profile.full_name || "");
      toast("Profil berhasil diperbarui.", "success");
    });
  }

  // ------------------------------------------------------------------------
  // 19. MODULE: SETTING AKUN
  // ------------------------------------------------------------------------
  function renderSettings() {
    const c = getContentContainer();
    if (!c) return;
    c.innerHTML = `
      <div class="card" style="padding:20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <h3 style="margin:0 0 12px;">Setting Akun</h3>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <button type="button" id="btnToggleTheme" class="btn btn-secondary">Ganti Tema (Light / Dark)</button>
          <button type="button" id="btnLogoutSettings" class="btn btn-danger">Keluar</button>
        </div>
        <p style="font-size:12px;color:#64748b;margin-top:12px;">Keamanan sesi: Auto-logout aktif otomatis setelah 10 menit tanpa aktivitas (hitung mundur disembunyikan).</p>
      </div>
    `;

    $("#btnToggleTheme")?.addEventListener("click", () => {
      state.theme = state.theme === "light" ? "dark" : "light";
      localStorage.setItem("bms_theme", state.theme);
      applyBrandingAndUI();
    });
    $("#btnLogoutSettings")?.addEventListener("click", handleLogout);
  }

  // ------------------------------------------------------------------------
  // 20. INITIALIZATION
  // ------------------------------------------------------------------------
  function hydrateLocalCache() {
    state.cache.announcements = safeStorageGet("bms_announcements", []);
    state.cache.activities = safeStorageGet("bms_activities", []);
    state.cache.company = safeStorageGet("bms_company", {});
    state.cache.fieldReports = safeStorageGet("bms_field_reports", []);
    state.cache.budgets = safeStorageGet("bms_budgets", []);
    state.cache.invoices = safeStorageGet("bms_invoices", []);
  }

  async function init() {
    hydrateLocalCache();
    applyBrandingAndUI();

    $("#loginForm")?.addEventListener("submit", handleLogin);
    $("#logoutBtn")?.addEventListener("click", handleLogout);

    $$("[data-page]").forEach((el) => {
      el.addEventListener("click", () =>
        navigateTo(el.getAttribute("data-page"))
      );
    });

    if (sb) {
      const { data } = await sb.auth.getSession();
      if (data?.session) {
        state.session = data.session;
        state.user = data.session.user;
        await loadUserProfile();
        showAppView();
        startIdleMonitor();
        navigateTo("dashboard");
        return;
      }
    }
    showLoginView();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
