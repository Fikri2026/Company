/* =====================================================
   PT Trimadara Karya Nusantara
   Business Management System v2.0
===================================================== */

(function () {
    "use strict";

    /* ==================================
       1. CONFIG, STATE & STORAGE
    ================================== */

    const SUPABASE_URL = "https://bdprhmhyepzilrytnvjp.supabase.co";
    const SUPABASE_ANON_KEY = "sb_publishable_EZuEUGMFF4FwVoUXl_Qf7A_ddJMfB8o";
    const CREATE_ACCOUNT_FUNCTION = "create-employee-account";

    const REMEMBER_FLAG_KEY = "tkn_remember_me";
    const REMEMBER_EMAIL_KEY = "tkn_remembered_email";
    const LANG_KEY = "tkn_lang";
    const THEME_KEY = "tkn_theme";
    const IDLE_MINUTES_KEY = "tkn_idle_minutes";
    const LAST_ACTIVITY_KEY = "tkn_last_activity";

    function safeGet(storage, key) { try { return storage.getItem(key); } catch { return null; } }
    function safeSet(storage, key, val) { try { storage.setItem(key, val); } catch {} }
    function safeDel(storage, key) { try { storage.removeItem(key); } catch {} }

    function normalizeSupabaseUrl(url) {
        const trimmed = String(url || "").trim();
        if (!trimmed || trimmed.includes("MASUKKAN_")) return "";
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === "https:" ? parsed.origin : "";
        } catch { return ""; }
    }

    const normalizedSupabaseUrl = normalizeSupabaseUrl(SUPABASE_URL);
    const trimmedSupabaseKey = String(SUPABASE_ANON_KEY || "").trim();
    const supabaseConfigured = Boolean(normalizedSupabaseUrl) && trimmedSupabaseKey.length > 20 && !trimmedSupabaseKey.includes("MASUKKAN_");
    const supabaseSdkAvailable = Boolean(window.supabase && typeof window.supabase.createClient === "function");

    const state = {
        currentUser: null,
        currentProfile: null,
        currentPage: "dashboard",
        lang: safeGet(localStorage, LANG_KEY) === "en" ? "en" : "id",
        theme: safeGet(localStorage, THEME_KEY) === "dark" ? "dark" : "light",
        idleMinutes: Number(safeGet(localStorage, IDLE_MINUTES_KEY) || 15) || 15,
        idleTimerId: null,
        idleWarningOpen: false,
        lastActivityWrite: 0,
        pendingLoginMessage: { text: "", type: "error" },
        isHandlingLogin: false,
        isPasswordRecovery: false,
        sessionStorageMode: null,
        activePageToken: 0,
        activeSettingsTab: "accounts",
        activeFatTab: "finance",
        activeFatSubTab: "cash",
        activeReportTab: "monthly",
        prefillAccountData: null,
        charts: [],
        pendingProjectFiles: [],
        currentAvatarUrl: null,
        logoDataUrl: null,
        logoIconDataUrl: null,
        cache: {}
    };

    function getRememberPreference() { return safeGet(localStorage, REMEMBER_FLAG_KEY) === "true"; }
    function setRememberPreference(remember, email) {
        if (remember) {
            safeSet(localStorage, REMEMBER_FLAG_KEY, "true");
            if (email) safeSet(localStorage, REMEMBER_EMAIL_KEY, email);
        } else {
            safeDel(localStorage, REMEMBER_FLAG_KEY);
            safeDel(localStorage, REMEMBER_EMAIL_KEY);
        }
    }

    const adaptiveAuthStorage = {
        getItem(key) {
            const v = safeGet(localStorage, key);
            return v !== null ? v : safeGet(sessionStorage, key);
        },
        setItem(key, value) {
            const mode = state.sessionStorageMode || (getRememberPreference() ? "local" : "session");
            if (mode === "local") {
                safeSet(localStorage, key, value);
                safeDel(sessionStorage, key);
            } else {
                safeSet(sessionStorage, key, value);
                safeDel(localStorage, key);
            }
        },
        removeItem(key) {
            safeDel(localStorage, key);
            safeDel(sessionStorage, key);
        }
    };

    const supabaseClient = supabaseConfigured && supabaseSdkAvailable
        ? window.supabase.createClient(normalizedSupabaseUrl, trimmedSupabaseKey, {
              auth: {
                  storage: adaptiveAuthStorage,
                  persistSession: true,
                  autoRefreshToken: true,
                  detectSessionInUrl: true
              }
          })
        : null;

    /* ==================================
       2. CONSTANTS & I18N (ID / EN)
    ================================== */

    const ROLE_NAMES = {
        super_admin: "Super Admin",
        komisaris_utama: "Komisaris Utama",
        komisaris: "Komisaris",
        direktur: "Direktur",
        karyawan: "Karyawan"
    };

    const CONTRACT_TYPES = [
        { value: "PKWTT", id: "PKWTT (Karyawan Tetap)", en: "PKWTT (Permanent)" },
        { value: "PKWT", id: "PKWT (Kontrak)", en: "PKWT (Fixed-Term)" },
        { value: "Freelance", id: "Freelance / Mitra Lepas", en: "Freelance / Contractor" },
        { value: "Magang", id: "Magang (Pemagangan)", en: "Internship" },
        { value: "Harian Lepas", id: "PKHL (Harian Lepas)", en: "Daily Worker (PKHL)" },
        { value: "Alih Daya", id: "Alih Daya (Outsourcing)", en: "Outsourcing" },
        { value: "Pengurus", id: "Pengurus / Organ Perseroan", en: "Board / Corporate Officer" }
    ];

    const EMP_STATUS_LABELS = {
        aktif: { id: "Aktif", en: "Active", badge: "badge-green" },
        cuti: { id: "Cuti", en: "On Leave", badge: "badge-amber" },
        nonaktif: { id: "Nonaktif", en: "Inactive", badge: "badge-red" },
        resign: { id: "Resign", en: "Resigned", badge: "badge-gray" }
    };

    const PROJECT_STATUS_LABELS = {
        perencanaan: { id: "Perencanaan", en: "Planning", badge: "badge-gray", color: "#64748b" },
        berjalan: { id: "Berjalan", en: "In Progress", badge: "badge-blue", color: "#2563eb" },
        tertunda: { id: "Tertunda", en: "On Hold", badge: "badge-amber", color: "#d97706" },
        selesai: { id: "Selesai", en: "Completed", badge: "badge-green", color: "#16a34a" },
        batal: { id: "Batal", en: "Cancelled", badge: "badge-red", color: "#dc2626" }
    };

    const EXPENSE_STATUS_LABELS = {
        pending: { id: "Menunggu Persetujuan", en: "Pending Approval", badge: "badge-amber" },
        approved: { id: "Disetujui (Belum Transfer)", en: "Approved (Unpaid)", badge: "badge-blue" },
        rejected: { id: "Ditolak", en: "Rejected", badge: "badge-red" },
        paid: { id: "Diverifikasi & Dibayar", en: "Verified & Paid", badge: "badge-green" }
    };

    const INVOICE_STATUS_LABELS = {
        draft: { id: "Draft", en: "Draft", badge: "badge-gray" },
        sent: { id: "Sent / Terkirim", en: "Sent", badge: "badge-blue" },
        paid: { id: "Paid / Lunas", en: "Paid", badge: "badge-green" },
        overdue: { id: "Overdue / Jatuh Tempo", en: "Overdue", badge: "badge-red" }
    };

    const AUDIT_ACTION_LABELS = {
        profile_created: "Profil dibuat",
        role_changed: "Role diubah",
        status_changed: "Status akun diubah",
        email_synced: "Email disinkronkan",
        employee_linked: "Tertaut ke manpower"
    };

      const ANNOUNCEMENT_PURPOSE_CATEGORIES = [
        "Kebijakan & Policy",
        "Operasional & Teknis",
        "HRGA",
        "Jadwal & Acara",
        "Produk & Bisnis",
        "Budaya & Komunitas",
        "Krisis dan Darurat"
    ];

    const ANNOUNCEMENT_FORMAT_CATEGORIES = [
        "Resmi / Memo Internal",
        "Semi-Resmi / Pemberitahuan Umum",
        "Informal / Komunitas"
    ];

    const ANNOUNCEMENT_FALLBACK_DIVISIONS = [
        "Dewan Komisaris",
        "Dewan Direksi",
        "HRGA",
        "Legal",
        "FAT",
        "Marketing",
        "Produksi"
    ];

    const DEFAULT_COA = [
        { code: "1-101", name: "Kas Kecil (Petty Cash)", account_group: "aset", normal_balance: "debit" },
        { code: "1-102", name: "Bank PT", account_group: "aset", normal_balance: "debit" },
        { code: "1-103", name: "Piutang Usaha", account_group: "aset", normal_balance: "debit" },
        { code: "1-201", name: "Aset Tetap / Inventaris", account_group: "aset", normal_balance: "debit" },
        { code: "1-202", name: "Akumulasi Penyusutan Aset Tetap", account_group: "aset", normal_balance: "kredit" },
        { code: "2-101", name: "Utang Usaha / Reimbursement", account_group: "kewajiban", normal_balance: "kredit" },
        { code: "2-102", name: "Utang PPh 21 / 23 / 4(2)", account_group: "kewajiban", normal_balance: "kredit" },
        { code: "2-103", name: "Utang PPN Keluaran", account_group: "kewajiban", normal_balance: "kredit" },
        { code: "3-101", name: "Modal Disetor", account_group: "ekuitas", normal_balance: "kredit" },
        { code: "3-201", name: "Laba Ditahan", account_group: "ekuitas", normal_balance: "kredit" },
        { code: "4-101", name: "Pendapatan Usaha / Proyek", account_group: "pendapatan", normal_balance: "kredit" },
        { code: "4-102", name: "Pendapatan Lain-lain", account_group: "pendapatan", normal_balance: "kredit" },
        { code: "5-101", name: "Biaya Operasional", account_group: "beban", normal_balance: "debit" },
        { code: "5-102", name: "Gaji & Tunjangan", account_group: "beban", normal_balance: "debit" },
        { code: "5-103", name: "Pembelian Stok / HPP", account_group: "beban", normal_balance: "debit" },
        { code: "5-104", name: "Biaya Sewa Tempat / Kendaraan", account_group: "beban", normal_balance: "debit" },
        { code: "5-105", name: "Biaya Jasa Profesional / Vendor", account_group: "beban", normal_balance: "debit" },
        { code: "5-106", name: "Beban Penyusutan Aset", account_group: "beban", normal_balance: "debit" },
        { code: "5-107", name: "Beban Pajak", account_group: "beban", normal_balance: "debit" }
    ];

    const I18N = {
        id: {
            "login.badge": "Enterprise Portal v2.0",
            "login.tagline": "Platform Terpadu Tata Kelola Perusahaan, Manpower, Projek & FAT untuk Masa Depan Berkelanjutan.",
            "login.feat1": "Keamanan RBAC",
            "login.feat2": "FAT & Coretax Ready",
            "login.feat3": "Real-Time Cloud",
            "login.welcome": "Selamat Datang",
            "login.subtitle": "Masuk menggunakan email perusahaan terdaftar untuk mengakses sistem PT Trimadara Karya Nusantara.",
            "login.emailLabel": "Email Perusahaan",
            "login.passwordLabel": "Kata Sandi",
            "login.remember": "Ingat saya",
            "login.forgot": "Lupa password?",
            "login.submit": "Login ke Sistem",
            "login.rights": "Hak Cipta Dilindungi.",
            "forgot.title": "Reset Password",
            "forgot.subtitle": "Masukkan email perusahaan Anda. Kami akan mengirimkan tautan untuk membuat password baru.",
            "forgot.submit": "Kirim Link Reset",
            "forgot.back": "← Kembali ke Login",
            "recovery.title": "Buat Password Baru",
            "recovery.subtitle": "Masukkan password baru Anda (minimal 8 karakter) untuk melanjutkan akses akun.",
            "recovery.newPw": "Password Baru",
            "recovery.confirmPw": "Konfirmasi Password Baru",
            "recovery.submit": "Simpan Password Baru",
            "recovery.cancel": "Batal & Kembali ke Login",
            "nav.grpMain": "UTAMA",
            "nav.grpOps": "OPERASIONAL",
            "nav.grpPersonal": "PERSONAL & SISTEM",
            "nav.dashboard": "Dashboard",
            "nav.company": "Company Profile",
            "nav.manpower": "Management Manpower",
            "nav.project": "Management Project",
            "nav.finance": "Finance, Accounting, and Tax (FAT)",
            "nav.reports": "Rekap Laporan",
            "nav.announcements": "Kelola Pengumuman",
            "nav.activity": "Aktivitas Perusahaan",
            "dash.announcements": "Pengumuman Perusahaan",
            "dash.subtitle": "Ringkasan eksekutif, metrik operasional, dan pengumuman perusahaan terbaru.",
            "nav.profile": "Profil Saya",
            "nav.settings": "Setting Akun",
            "nav.logout": "Logout",
            "idle.title": "Sesi Akan Berakhir",
            "idle.stay": "Tetap Login",
            "idle.logout": "Logout Sekarang",
            "idle.msg": "Tidak ada aktivitas terdeteksi. Demi keamanan, Anda akan logout otomatis dalam:",
            "idle.loggedOut": "Sesi Anda telah berakhir otomatis karena tidak ada aktivitas selama {m} menit.",
            "dash.subtitle": "Ringkasan eksekutif, metrik operasional, dan aktivitas perusahaan terbaru.",
            "dash.welcomeTitle": "Selamat Datang, {name}!",
            "dash.welcomeBody": "Anda masuk sebagai <strong>{role}</strong> di Business Management System PT Trimadara Karya Nusantara.",
            "dash.totalManpower": "Total Man Power",
            "dash.totalManpowerNote": "Total seluruh personel tercatat ({active} aktif)",
            "dash.totalProject": "Total Project",
            "dash.totalProjectNote": "Seluruh status proyek ({done} selesai)",
            "dash.totalIn": "Total Pemasukan",
            "dash.totalOut": "Total Pengeluaran",
            "dash.recentAct": "Aktivitas Perusahaan Terbaru",
            "dash.sysInfo": "Informasi Sistem",
            "common.loading": "Memuat data dari database...",
            "common.save": "Simpan",
            "common.cancel": "Batal",
            "common.edit": "Edit",
            "common.delete": "Hapus",
            "common.detail": "Detail",
            "common.download": "Unduh",
            "common.close": "Tutup",
            "common.search": "Cari...",
            "common.noData": "Belum ada data."
        },
        en: {
            "login.badge": "Enterprise Portal v2.0",
            "login.tagline": "Integrated Corporate Governance, Manpower, Project & FAT Platform for a Connected and Sustainable Future.",
            "login.feat1": "RBAC Security",
            "login.feat2": "FAT & Coretax Ready",
            "login.feat3": "Real-Time Cloud",
            "login.welcome": "Welcome Back",
            "login.subtitle": "Sign in with your registered corporate email to access PT Trimadara Karya Nusantara's system.",
            "login.emailLabel": "Corporate Email",
            "login.passwordLabel": "Password",
            "login.remember": "Remember me",
            "login.forgot": "Forgot password?",
            "login.submit": "Sign In to System",
            "login.rights": "All Rights Reserved.",
            "forgot.title": "Reset Password",
            "forgot.subtitle": "Enter your corporate email. We will send you a link to create a new password.",
            "forgot.submit": "Send Reset Link",
            "forgot.back": "← Back to Login",
            "recovery.title": "Create New Password",
            "recovery.subtitle": "Enter your new password (minimum 8 characters) to continue accessing your account.",
            "recovery.newPw": "New Password",
            "recovery.confirmPw": "Confirm New Password",
            "recovery.submit": "Save New Password",
            "recovery.cancel": "Cancel & Back to Login",
            "nav.grpMain": "MAIN",
            "nav.grpOps": "OPERATIONS",
            "nav.grpPersonal": "PERSONAL & SYSTEM",
            "nav.dashboard": "Dashboard",
            "nav.company": "Company Profile",
            "nav.manpower": "Manpower Management",
            "nav.project": "Project Management",
            "nav.finance": "Finance, Accounting, and Tax (FAT)",
            "nav.reports": "Executive Reports",
            "nav.announcements": "Manage Announcements",
            "nav.activity": "Company Activity",
            "dash.announcements": "Company Announcements",
            "dash.subtitle": "Executive overview, operational KPIs, and latest company announcements.",
            "nav.profile": "My Profile",
            "nav.settings": "Account Settings",
            "nav.logout": "Logout",
            "idle.title": "Session Expiring Soon",
            "idle.stay": "Stay Logged In",
            "idle.logout": "Logout Now",
            "idle.msg": "No activity detected. For security, you will be automatically logged out in:",
            "idle.loggedOut": "Your session ended automatically due to {m} minutes of inactivity.",
            "dash.subtitle": "Executive overview, operational KPIs, and latest corporate activity.",
            "dash.welcomeTitle": "Welcome, {name}!",
            "dash.welcomeBody": "You are signed in as <strong>{role}</strong> on PT Trimadara Karya Nusantara Business Management System.",
            "dash.totalManpower": "Total Man Power",
            "dash.totalManpowerNote": "All registered personnel ({active} active)",
            "dash.totalProject": "Total Projects",
            "dash.totalProjectNote": "All project statuses ({done} completed)",
            "dash.totalIn": "Total Income",
            "dash.totalOut": "Total Expenses",
            "dash.recentAct": "Latest Corporate Activity",
            "dash.sysInfo": "System Information",
            "common.loading": "Loading data from database...",
            "common.save": "Save",
            "common.cancel": "Cancel",
            "common.edit": "Edit",
            "common.delete": "Delete",
            "common.detail": "Detail",
            "common.download": "Download",
            "common.close": "Close",
            "common.search": "Search...",
            "common.noData": "No data available."
        }
    };

    const PAGE_NAMES = {
        dashboard: () => t("nav.dashboard"),
        announcements: () => t("nav.announcements"),
        activity: () => t("nav.activity"),
        company: () => t("nav.company"),
        manpower: () => t("nav.manpower"),
        project: () => t("nav.project"),
        finance: () => t("nav.finance"),
        reports: () => t("nav.reports"),
        profile: () => t("nav.profile"),
        settings: () => t("nav.settings")
    };

    const PASSWORD_TOGGLE_CONFIG = [
        { buttonId: "togglePassword", inputId: "password", label: "password" },
        { buttonId: "toggleNewPassword", inputId: "newPassword", label: "password baru" },
        { buttonId: "toggleConfirmPassword", inputId: "confirmPassword", label: "konfirmasi password" }
    ];

    function t(key, vars = {}) {
        const dict = I18N[state.lang] || I18N.id;
        let text = dict[key] ?? I18N.id[key] ?? key;
        Object.entries(vars).forEach(([k, v]) => {
            text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
        });
        return text;
    }

    function bi(idText, enText) {
        return state.lang === "en" ? enText : idText;
    }

    function applyLanguage() {
        document.documentElement.lang = state.lang;
        document.querySelectorAll("[data-lang-badge]").forEach(el => {
            el.textContent = state.lang.toUpperCase();
        });
        document.querySelectorAll("[data-i18n]").forEach(el => {
            const key = el.getAttribute("data-i18n");
            if (key) el.textContent = t(key);
        });
        document.querySelectorAll(".menu-item[data-page]").forEach(btn => {
            const page = btn.dataset.page;
            if (PAGE_NAMES[page]) btn.setAttribute("data-tooltip", PAGE_NAMES[page]());
        });
        const navTitle = document.getElementById("navbarTitle");
        if (navTitle && PAGE_NAMES[state.currentPage]) {
            navTitle.textContent = PAGE_NAMES[state.currentPage]();
        }
        const idleMsg = document.getElementById("idleWarningText");
        if (idleMsg) idleMsg.textContent = t("idle.msg");
    }

    function toggleLanguage() {
        state.lang = state.lang === "id" ? "en" : "id";
        safeSet(localStorage, LANG_KEY, state.lang);
        applyLanguage();
        if (state.currentProfile && !document.getElementById("appPage")?.classList.contains("hidden")) {
            openPage(state.currentPage);
        }
    }

    function applyTheme() {
        document.documentElement.setAttribute("data-theme", state.theme);
        const isDark = state.theme === "dark";
        document.querySelectorAll(".icon-sun").forEach(el => el.classList.toggle("hidden", isDark));
        document.querySelectorAll(".icon-moon").forEach(el => el.classList.toggle("hidden", !isDark));
    }

    function toggleTheme() {
        state.theme = state.theme === "dark" ? "light" : "dark";
        safeSet(localStorage, THEME_KEY, state.theme);
        applyTheme();
        if (state.charts.length > 0 && state.currentProfile) {
            openPage(state.currentPage);
        }
    }

    /* ==================================
       3. IDLE AUTO-LOGOUT ENGINE
    ================================== */

    function recordActivity(force = false) {
        if (!state.currentUser) return;
        const now = Date.now();
        if (!force && now - state.lastActivityWrite < 2000) return;
        state.lastActivityWrite = now;
        safeSet(localStorage, LAST_ACTIVITY_KEY, String(now));
        if (state.idleWarningOpen && !force) return;
    }

    function formatMMSS(sec) {
        const s = Math.max(0, Math.floor(sec));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    }

    function closeIdleWarning() {
        state.idleWarningOpen = false;
        document.getElementById("idleWarningModal")?.classList.add("hidden");
    }

    function startIdleMonitor() {
        stopIdleMonitor();
        const select = document.getElementById("idleTimeoutSelect");
        if (select) select.value = String(state.idleMinutes);
        safeSet(localStorage, LAST_ACTIVITY_KEY, String(Date.now()));
        state.lastActivityWrite = Date.now();

        state.idleTimerId = setInterval(() => {
            if (!state.currentUser) return;
            const last = Number(safeGet(localStorage, LAST_ACTIVITY_KEY) || Date.now());
            const totalMs = state.idleMinutes * 60 * 1000;
            const elapsedMs = Date.now() - last;
            const remainSec = Math.ceil((totalMs - elapsedMs) / 1000);

            const countdownEl = document.getElementById("sessionCountdown");
            const pillEl = document.getElementById("sessionPill");
            if (countdownEl) countdownEl.textContent = formatMMSS(remainSec);
            if (pillEl) pillEl.classList.toggle("warning", remainSec <= 60);

            if (remainSec <= 60 && remainSec > 0) {
                state.idleWarningOpen = true;
                document.getElementById("idleWarningModal")?.classList.remove("hidden");
                const secEl = document.getElementById("idleWarningSeconds");
                if (secEl) secEl.textContent = String(remainSec);
                const txtEl = document.getElementById("idleWarningText");
                if (txtEl) txtEl.textContent = t("idle.msg");
            } else if (remainSec > 60 && state.idleWarningOpen) {
                closeIdleWarning();
            }

            if (remainSec <= 0) {
                performIdleLogout();
            }
        }, 1000);
    }

    function stopIdleMonitor() {
        if (state.idleTimerId) {
            clearInterval(state.idleTimerId);
            state.idleTimerId = null;
        }
        closeIdleWarning();
    }

    async function performIdleLogout() {
        const mins = state.idleMinutes;
        stopIdleMonitor();
        setPendingLoginMessage(t("idle.loggedOut", { m: mins }), "info");
        if (supabaseClient) {
            try { await supabaseClient.auth.signOut(); } catch {}
        }
        resetApplication(true);
    }

    function bindIdleEvents() {
        ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"].forEach(evt => {
            document.addEventListener(evt, () => {
                if (state.currentUser && !state.idleWarningOpen) recordActivity(false);
            }, { passive: true });
        });
        document.getElementById("idleTimeoutSelect")?.addEventListener("change", function () {
            const val = Number(this.value || 15);
            state.idleMinutes = [5, 15, 30, 60].includes(val) ? val : 15;
            safeSet(localStorage, IDLE_MINUTES_KEY, String(state.idleMinutes));
            recordActivity(true);
            showToast(bi(`Auto logout diatur ke ${state.idleMinutes} menit.`, `Idle logout set to ${state.idleMinutes} minutes.`), "info");
        });
        document.getElementById("idleStayBtn")?.addEventListener("click", () => {
            closeIdleWarning();
            recordActivity(true);
            showToast(bi("Sesi diperpanjang.", "Session extended."), "success");
        });
        document.getElementById("idleLogoutBtn")?.addEventListener("click", () => handleLogout());
    }

    /* ==================================
       4. UTILITIES, HELPERS & CHARTS
    ================================== */

    function escapeHTML(v) {
        return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);
    }
    function nl2brEscaped(v) { return escapeHTML(v).replace(/\n/g, "<br>"); }

    function formatCurrencyIDR(value) {
        return new Intl.NumberFormat(state.lang === "en" ? "en-ID" : "id-ID", {
            style: "currency", currency: "IDR", minimumFractionDigits: 0, maximumFractionDigits: 0
        }).format(Number(value || 0));
    }

    function formatDate(value) {
        if (!value) return "—";
        const s = String(value);
        const d = new Date(s.length === 10 ? s + "T00:00:00" : s);
        if (Number.isNaN(d.getTime())) return escapeHTML(s);
        return new Intl.DateTimeFormat(state.lang === "en" ? "en-GB" : "id-ID", { dateStyle: "medium" }).format(d);
    }

    function formatDateTime(value) {
        if (!value) return "—";
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return "—";
        return new Intl.DateTimeFormat(state.lang === "en" ? "en-GB" : "id-ID", { dateStyle: "medium", timeStyle: "short" }).format(d);
    }

    function todayISO() {
        const d = new Date();
        const pad = n => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function currentMonthISO() { return todayISO().slice(0, 7); }

    function calcTenure(joinDate) {
        if (!joinDate) return "—";
        const start = new Date(String(joinDate).slice(0, 10) + "T00:00:00");
        if (Number.isNaN(start.getTime())) return "—";
        const now = new Date();
        let years = now.getFullYear() - start.getFullYear();
        let months = now.getMonth() - start.getMonth();
        if (now.getDate() < start.getDate()) months -= 1;
        if (months < 0) { years -= 1; months += 12; }
        if (years < 0) return bi("Belum dimulai", "Not started");
        if (years === 0 && months === 0) {
            const days = Math.max(0, Math.floor((now - start) / 86400000));
            return `${days} ${bi("Hari", "Days")}`;
        }
        const yTxt = years > 0 ? `${years} ${bi("Tahun", years === 1 ? "Year" : "Years")}` : "";
        const mTxt = months > 0 ? `${months} ${bi("Bulan", months === 1 ? "Month" : "Months")}` : "";
        return [yTxt, mTxt].filter(Boolean).join(" ");
    }

    function generateTempPassword(length = 12) {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
        const arr = new Uint32Array(length);
        crypto.getRandomValues(arr);
        return Array.from(arr, n => chars[n % chars.length]).join("");
    }

    function safeCsvCell(value) {
        let text = String(value ?? "");
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return `"${text.replace(/"/g, '""')}"`;
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function downloadCSV(filename, headers, rows) {
        const lines = [headers.map(safeCsvCell).join(","), ...rows.map(r => r.map(safeCsvCell).join(","))];
        downloadBlob(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }), filename);
    }

    function downloadWorkbook(filename, sheets) {
        if (!window.XLSX) {
            showToast(bi("Library Excel (SheetJS) gagal dimuat.", "Excel library failed to load."), "error");
            return false;
        }
        const wb = window.XLSX.utils.book_new();
        sheets.forEach(({ name, rows }) => {
            const ws = window.XLSX.utils.aoa_to_sheet(rows);
            // auto col widths
            const widths = (rows[0] || []).map((_, ci) => {
                let max = 10;
                rows.forEach(r => { max = Math.max(max, String(r[ci] ?? "").length); });
                return { wch: Math.min(48, max + 3) };
            });
            ws["!cols"] = widths;
            window.XLSX.utils.book_append_sheet(wb, ws, String(name).slice(0, 31));
        });
        window.XLSX.writeFile(wb, filename);
        return true;
    }

    async function loadImageAsDataURL(src) {
        return new Promise(resolve => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
                try {
                    const c = document.createElement("canvas");
                    c.width = img.naturalWidth;
                    c.height = img.naturalHeight;
                    const ctx = c.getContext("2d");
                    ctx.drawImage(img, 0, 0);
                    resolve(c.toDataURL("image/png"));
                } catch { resolve(null); }
            };
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    async function getLogoDataUrls() {
        if (!state.logoDataUrl) state.logoDataUrl = await loadImageAsDataURL("logo.png");
        if (!state.logoIconDataUrl) state.logoIconDataUrl = await loadImageAsDataURL("logo-icon.png");
        return { logo: state.logoDataUrl, icon: state.logoIconDataUrl };
    }

    function destroyCharts() {
        state.charts.forEach(ch => { try { ch.destroy(); } catch {} });
        state.charts = [];
    }

    function registerChart(canvasId, config) {
        if (!window.Chart) return null;
        const canvas = document.getElementById(canvasId);
        if (!canvas) return null;
        const isDark = state.theme === "dark";
        const textColor = isDark ? "#cbd5e1" : "#334155";
        const gridColor = isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.08)";
        config.options = config.options || {};
        config.options.responsive = true;
        config.options.maintainAspectRatio = false;
        config.options.plugins = config.options.plugins || {};
        config.options.plugins.legend = Object.assign({
            labels: { color: textColor, font: { family: "Plus Jakarta Sans, Arial", size: 11 } }
        }, config.options.plugins.legend || {});
        if (config.options.scales) {
            Object.values(config.options.scales).forEach(s => {
                s.ticks = Object.assign({ color: textColor, font: { size: 11 } }, s.ticks || {});
                s.grid = Object.assign({ color: gridColor }, s.grid || {});
            });
        }
        const ch = new window.Chart(canvas, config);
        state.charts.push(ch);
        return ch;
    }

    function isSuperAdmin(role) { return role === "super_admin"; }
    function canManageOperations(role) { return role === "super_admin" || role === "direktur"; }
    function isManagementRole(role) { return ["super_admin", "komisaris_utama", "komisaris", "direktur"].includes(role); }
    function isApprover(role) { return ["super_admin", "direktur", "komisaris_utama", "komisaris"].includes(role); }
    function isFatSpv(profile) {
        if (!profile) return false;
        if (profile.role === "super_admin") return true;
        if (profile.is_fat_spv === true) return true;
        const dept = String(profile.department || "");
        const pos = String(profile.position || "");
        return /(fat|finance|keuangan|accounting|tax)/i.test(dept) && /(spv|supervisor|manager|head|lead)/i.test(pos);
    }
    function isFatAdmin(profile) {
        return profile && (profile.role === "super_admin" || isFatSpv(profile));
    }

    function getDisplayName(profile) { return (profile?.full_name || "Pengguna").trim() || "Pengguna"; }

    function showToast(text, type = "info") {
        const container = document.getElementById("toastContainer");
        if (!container) return;
        const div = document.createElement("div");
        div.className = `toast ${type}`;
        div.textContent = text;
        container.appendChild(div);
        setTimeout(() => { div.style.opacity = "0"; div.style.transition = "opacity .3s"; setTimeout(() => div.remove(), 300); }, 3600);
    }

    function showNotice(elementId, text, type = "info") {
        const el = document.getElementById(elementId);
        if (!el) return;
        if (!text) { el.className = "hidden"; el.textContent = ""; return; }
        el.className = `inline-notice ${type}`;
        el.textContent = text;
    }

    function setElementMessage(elementId, text, type = "error") {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.classList.remove("error", "success", "info");
        if (text) { el.textContent = text; el.classList.add(type); }
        else el.textContent = "";
    }

    function setLoginMessage(text, type = "error") { setElementMessage("loginMessage", text, type); }
    function setPendingLoginMessage(text, type = "error") { state.pendingLoginMessage = { text: text || "", type }; }
    function clearPendingLoginMessage() { state.pendingLoginMessage = { text: "", type: "error" }; }

    function setButtonLoading(buttonId, isLoading, loadingText, defaultText) {
        const btn = document.getElementById(buttonId);
        if (!btn) return;
        btn.disabled = isLoading;
        btn.textContent = isLoading ? loadingText : defaultText;
    }

    function openModal(title, bodyHTML, footerHTML = "", size = "") {
        const modal = document.getElementById("appModal");
        const dialog = document.getElementById("appModalDialog");
        const titleEl = document.getElementById("appModalTitle");
        const bodyEl = document.getElementById("appModalBody");
        const footerEl = document.getElementById("appModalFooter");
        if (!modal || !dialog) return;
        dialog.className = "modal-dialog" + (size ? " modal-" + size : "");
        titleEl.textContent = title;
        bodyEl.innerHTML = bodyHTML;
        if (footerHTML) { footerEl.innerHTML = footerHTML; footerEl.classList.remove("hidden"); }
        else { footerEl.innerHTML = ""; footerEl.classList.add("hidden"); }
        modal.classList.remove("hidden");
    }

    function closeModal() {
        document.getElementById("appModal")?.classList.add("hidden");
    }

    function openLightbox(url, caption = "") {
        openModal(
            caption || bi("Pratinjau Dokumentasi", "Documentation Preview"),
            `<div style="text-align:center;"><img src="${escapeHTML(url)}" style="max-height:70vh;width:auto;border-radius:10px;border:1px solid var(--border);" alt=""></div>`,
            `<a href="${escapeHTML(url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">${bi("Buka Ukuran Penuh", "Open Full Size")}</a>
             <button type="button" class="btn btn-secondary btn-sm" id="lbCloseBtn">${t("common.close")}</button>`,
            "lg"
        );
        document.getElementById("lbCloseBtn")?.addEventListener("click", closeModal);
    }

    function translateAuthError(rawMessage) {
        const msg = String(rawMessage || "").trim();
        const lower = msg.toLowerCase();
        if (lower.includes("invalid login credentials")) return bi("Email atau password yang Anda masukkan salah.", "Invalid email or password.");
        if (lower.includes("email not confirmed")) return bi("Email akun belum dikonfirmasi. Hubungi Super Admin.", "Email not confirmed.");
        if (lower.includes("invalid api key")) return "Publishable Key Supabase tidak valid.";
        if (lower.includes("rate limit") || lower.includes("too many requests")) return bi("Terlalu banyak percobaan. Tunggu sebentar.", "Too many attempts. Please wait.");
        if (lower.includes("new password should be different")) return bi("Password baru harus berbeda dari password sebelumnya.", "New password must differ from the old one.");
        if (lower.includes("password should be at least")) return bi("Password minimal 8 karakter.", "Password must be at least 8 characters.");
        if (lower.includes("failed to fetch") || lower.includes("networkerror")) return bi("Gagal terhubung ke server Supabase.", "Failed to connect to Supabase.");
        return msg || bi("Terjadi kesalahan.", "An error occurred.");
    }

    function renderRoleOptions(selectedRole) {
        return Object.entries(ROLE_NAMES)
            .map(([v, l]) => `<option value="${escapeHTML(v)}" ${v === selectedRole ? "selected" : ""}>${escapeHTML(l)}</option>`)
            .join("");
    }

    function renderContractOptions(selected) {
        return CONTRACT_TYPES.map(c => `<option value="${escapeHTML(c.value)}" ${c.value === selected ? "selected" : ""}>${escapeHTML(bi(c.id, c.en))}</option>`).join("");
    }

    function getContractLabel(val) {
        const found = CONTRACT_TYPES.find(c => c.value === val);
        return found ? bi(found.id, found.en) : (val || "PKWTT");
    }

    function renderLoading(container, title) {
        container.innerHTML = `
            <div class="page-heading"><div><h2>${escapeHTML(title)}</h2><p>${t("common.loading")}</p></div></div>
            <div class="dashboard-panel"><div class="empty-state">${t("common.loading")}</div></div>
        `;
    }

    function renderLoadError(container, title, message) {
        container.innerHTML = `
            <div class="page-heading"><div><h2>${escapeHTML(title)}</h2><p>PT Trimadara Karya Nusantara</p></div></div>
            <div class="dashboard-panel"><div class="inline-notice error">${escapeHTML(message || "Error loading data.")}</div></div>
        `;
    }

    async function getSignedUrl(bucket, path, expires = 3600) {
        if (!path || !supabaseClient) return null;
        if (path.startsWith("http")) return path;
        const { data, error } = await supabaseClient.storage.from(bucket).createSignedUrl(path, expires);
        if (error || !data?.signedUrl) return null;
        return data.signedUrl;
    }

    function getPublicUrl(bucket, path) {
        if (!path || !supabaseClient) return "";
        if (path.startsWith("http")) return path;
        return supabaseClient.storage.from(bucket).getPublicUrl(path)?.data?.publicUrl || "";
    }

    async function uploadFileSafe(bucket, filePath, file) {
        const { data, error } = await supabaseClient.storage.from(bucket).upload(filePath, file, { upsert: true });
        if (error) throw new Error(error.message);
        return data.path;
    }

    async function logActivity(moduleName, description) {
        try {
            await supabaseClient.from("activity_logs").insert({
                module: moduleName,
                description,
                actor_name: getDisplayName(state.currentProfile)
            });
        } catch {}
    }

    function updateAvatarElements() {
        const name = getDisplayName(state.currentProfile);
        const roleLabel = ROLE_NAMES[state.currentProfile?.role] || "Pengguna";
        const initial = name.charAt(0).toUpperCase();
        const avatarHTML = state.currentAvatarUrl
            ? `<img src="${escapeHTML(state.currentAvatarUrl)}" alt="${escapeHTML(name)}">`
            : escapeHTML(initial);

        const ua = document.getElementById("userAvatar");
        const sa = document.getElementById("sidebarUserAvatar");
        if (ua) ua.innerHTML = avatarHTML;
        if (sa) sa.innerHTML = avatarHTML;

        const un = document.getElementById("userName");
        const ur = document.getElementById("userRole");
        const sn = document.getElementById("sidebarUserName");
        const sr = document.getElementById("sidebarUserRole");
        if (un) un.textContent = name;
        if (ur) ur.textContent = roleLabel;
        if (sn) sn.textContent = name;
        if (sr) sr.textContent = roleLabel;
    }

    async function refreshUserAvatar() {
        if (state.currentProfile?.avatar_url) {
            state.currentAvatarUrl = await getSignedUrl("employee-docs", state.currentProfile.avatar_url, 7200);
        } else {
            state.currentAvatarUrl = null;
        }
        updateAvatarElements();
    }

    async function fetchMergedManpower() {
        const [dirRes, empRes, profRes] = await Promise.all([
            supabaseClient.from("v_user_directory").select("*").order("employee_code", { ascending: true, nullsFirst: false }),
            supabaseClient.from("employees").select("*"),
            supabaseClient.from("profiles").select("*")
        ]);
        if (dirRes.error) throw dirRes.error;
        const empMap = new Map((empRes.data || []).map(e => [e.id, e]));
        const profById = new Map((profRes.data || []).map(p => [p.id, p]));
        return (dirRes.data || []).map(r => {
            const e = empMap.get(r.employee_id) || {};
            const p = r.user_id ? (profById.get(r.user_id) || {}) : {};
            return Object.assign({}, r, {
                contract_type: e.contract_type || "PKWTT",
                bpjs_tk_status: e.bpjs_tk_status || "belum",
                bpjs_tk_no: e.bpjs_tk_no || "",
                health_insurance_status: e.health_insurance_status || "pribadi",
                health_insurance_no: e.health_insurance_no || "",
                org_division: e.org_division || "",
                org_unit: e.org_unit || "",
                gender: e.gender || p.gender || "",
                last_education: p.last_education || e.last_education || "",
                education_grad_year: p.education_grad_year || "",
                education_major: p.education_major || "",
                education_institution: p.education_institution || "",
                join_date: e.join_date || r.join_date || "",
                placement_region: e.placement_region || "",
                placement_position: e.placement_position || "",
                placement_start_date: e.placement_start_date || "",
                placement_end_date: e.placement_end_date || "",
                avatar_url: p.avatar_url || "",
                birth_place: p.birth_place || "",
                birth_date: p.birth_date || "",
                address: p.address || "",
                religion: p.religion || "",
                education_history: p.education_history || "",
                ktp_path: p.ktp_path || "",
                kk_path: p.kk_path || "",
                sim_path: p.sim_path || "",
                ijazah_path: p.ijazah_path || "",
                is_fat_spv: Boolean(p.is_fat_spv)
            });
        });
    }

    /* ==================================
       5. AUTH UI HELPERS
    ================================== */

    function applyPasswordToggleUI(button, input, label, show) {
        if (!button || !input) return;
        input.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", show ? "true" : "false");
        button.querySelector(".icon-eye")?.classList.toggle("hidden", show);
        button.querySelector(".icon-eye-off")?.classList.toggle("hidden", !show);
    }

    function resetAllPasswordVisibility() {
        PASSWORD_TOGGLE_CONFIG.forEach(({ buttonId, inputId, label }) => {
            applyPasswordToggleUI(document.getElementById(buttonId), document.getElementById(inputId), label, false);
        });
    }

    function applyRememberedEmail() {
        const emailInput = document.getElementById("email");
        const rememberCheckbox = document.getElementById("rememberMe");
        if (!emailInput || !rememberCheckbox) return;
        const isRem = getRememberPreference();
        const savedEmail = safeGet(localStorage, REMEMBER_EMAIL_KEY) || "";
        rememberCheckbox.checked = isRem;
        if (isRem && savedEmail) emailInput.value = savedEmail;
    }

    function showAuthView(view) {
        document.getElementById("loginView")?.classList.toggle("hidden", view !== "login");
        document.getElementById("forgotPasswordView")?.classList.toggle("hidden", view !== "forgot");
        document.getElementById("recoveryView")?.classList.toggle("hidden", view !== "recovery");
        resetAllPasswordVisibility();
    }

    function clearAuthUrlParams() {
        if (typeof window.history?.replaceState === "function") {
            window.history.replaceState(null, document.title, window.location.pathname);
        }
    }

    function resetApplication(preserveMessage = false) {
        stopIdleMonitor();
        destroyCharts();
        state.currentUser = null;
        state.currentProfile = null;
        state.currentAvatarUrl = null;
        state.sessionStorageMode = null;
        state.activePageToken += 1;
        state.activeSettingsTab = "accounts";
        state.activeFatTab = "finance";
        state.prefillAccountData = null;

        document.getElementById("appPage")?.classList.add("hidden");
        document.getElementById("loginPage")?.classList.remove("hidden");
        document.getElementById("loginForm")?.reset();
        document.getElementById("forgotPasswordForm")?.reset();
        document.getElementById("recoveryForm")?.reset();
        resetAllPasswordVisibility();
        applyRememberedEmail();

        document.getElementById("sidebar")?.classList.remove("mobile-open", "collapsed");
        document.getElementById("sidebarBackdrop")?.classList.add("hidden");
        document.getElementById("mainArea")?.classList.remove("expanded");
        const pc = document.getElementById("pageContent");
        if (pc) pc.innerHTML = "";
        updateAvatarElements();

        document.getElementById("settingsMenu")?.classList.add("hidden");
        document.getElementById("reportsMenu")?.classList.add("hidden");
        document.getElementById("announcementsMenu")?.classList.add("hidden");
        document.getElementById("activityMenu")?.classList.add("hidden");
        document.querySelectorAll(".menu-item").forEach(b => b.classList.toggle("active", b.dataset.page === "dashboard"));

        setElementMessage("forgotMessage", "");
        setElementMessage("recoveryMessage", "");
        setButtonLoading("loginButton", false, "...", t("login.submit"));
        showAuthView(state.isPasswordRecovery ? "recovery" : "login");

        if (preserveMessage && state.pendingLoginMessage.text) {
            setLoginMessage(state.pendingLoginMessage.text, state.pendingLoginMessage.type);
        } else {
            clearPendingLoginMessage();
            setLoginMessage("");
        }
    }

    /* ==================================
       6. MODULE 1: DASHBOARD
    ================================== */

         function getPurposeBadgeClass(purpose) {
        if (purpose === "Krisis dan Darurat") return "badge-red";
        if (purpose === "Kebijakan & Policy") return "badge-purple";
        if (purpose === "Operasional & Teknis") return "badge-blue";
        if (purpose === "HRGA") return "badge-amber";
        if (purpose === "Jadwal & Acara") return "badge-green";
        return "badge-gray";
    }

    function getFormatBadgeClass(format) {
        if (format === "Resmi / Memo Internal") return "badge-red";
        if (format === "Semi-Resmi / Pemberitahuan Umum") return "badge-blue";
        return "badge-green";
    }

    function getAnnouncementTargetLabel(ann) {
        if (ann.target_type === "all") return bi("Semua Pengguna Sistem", "All System Users");
        if (ann.target_type === "divisions") {
            const list = Array.isArray(ann.target_divisions) ? ann.target_divisions : [];
            return list.length ? `${bi("Divisi", "Divisions")}: ${list.join(", ")}` : bi("Divisi tertentu", "Selected divisions");
        }
        const total = Math.max(
            Array.isArray(ann.target_user_ids) ? ann.target_user_ids.length : 0,
            Array.isArray(ann.target_employee_ids) ? ann.target_employee_ids.length : 0
        );
        return bi(`Personal (${total} orang)`, `Individuals (${total})`);
    }

    function isAnnouncementVisibleToUser(ann, userId, empRow) {
        if (!ann || ann.status !== "published") return false;
        if (ann.target_type === "all") return true;
        if (ann.target_type === "individuals") {
            const uIds = Array.isArray(ann.target_user_ids) ? ann.target_user_ids : [];
            const eIds = Array.isArray(ann.target_employee_ids) ? ann.target_employee_ids : [];
            if (userId && uIds.includes(userId)) return true;
            if (empRow?.id && eIds.includes(empRow.id)) return true;
            return false;
        }
        if (ann.target_type === "divisions") {
            const userDept = String(empRow?.department || "").trim().toLowerCase();
            if (!userDept) return false;
            const divs = Array.isArray(ann.target_divisions) ? ann.target_divisions : [];
            return divs.some(d => String(d || "").trim().toLowerCase() === userDept);
        }
        return false;
    }

    function isImageAttachment(path, mimeType) {
        return String(mimeType || "").startsWith("image/") || /\.(jpg|jpeg|png|webp|gif)$/i.test(String(path || ""));
    }

    async function fetchMyEmployeeRow(profile) {
        if (!supabaseClient) return null;
        if (profile?.employee_id) {
            const { data } = await supabaseClient.from("employees").select("id, email, department, phone").eq("id", profile.employee_id).maybeSingle();
            if (data) return data;
        }
        if (profile?.email) {
            const { data } = await supabaseClient.from("employees").select("id, email, department, phone").ilike("email", profile.email).maybeSingle();
            if (data) return data;
        }
        return null;
    }

    function showAnnouncementDetailModal(ann, signedUrl) {
        const isImg = isImageAttachment(ann.attachment_path, ann.attachment_type);
        const attHTML = signedUrl
            ? (isImg
                ? `<div style="margin-top:14px;">
                        <img src="${escapeHTML(signedUrl)}" alt="${escapeHTML(ann.attachment_name || "Lampiran")}" style="max-height:360px;width:auto;border-radius:10px;border:1px solid var(--border);display:block;margin-bottom:8px;">
                        <a href="${escapeHTML(signedUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xs">${bi("Buka Gambar Ukuran Penuh", "Open Full Image")}</a>
                   </div>`
                : `<div class="announcement-attachment" style="margin-top:14px;">
                        <span style="font-weight:700;">PDF</span>
                        <span style="flex:1;word-break:break-word;">${escapeHTML(ann.attachment_name || "Dokumen Lampiran.pdf")}</span>
                        <a href="${escapeHTML(signedUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-xs">${bi("Buka / Unduh PDF", "Open / Download PDF")}</a>
                   </div>`)
            : "";

        openModal(
            ann.title || bi("Detail Pengumuman", "Announcement Detail"),
            `<div class="announcement-badges" style="margin-bottom:10px;">
                <span class="badge ${getPurposeBadgeClass(ann.category_purpose)}">${escapeHTML(ann.category_purpose)}</span>
                <span class="badge ${getFormatBadgeClass(ann.category_format)}">${escapeHTML(ann.category_format)}</span>
                <span class="badge badge-gray">${formatDate(ann.announcement_date)}</span>
             </div>
             <div class="kv-grid" style="margin-bottom:14px;">
                <div class="kv-item"><span>${bi("Disiarkan Atas Nama", "Broadcast On Behalf Of")}</span><strong>${escapeHTML(ann.broadcast_as || "—")}</strong></div>
                <div class="kv-item"><span>${bi("Sasaran Pengumuman", "Target Audience")}</span><strong>${escapeHTML(getAnnouncementTargetLabel(ann))}</strong></div>
             </div>
             <div class="announcement-body" style="padding:14px;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;">${nl2brEscaped(ann.content || "")}</div>
             ${attHTML}`,
            `<button type="button" class="btn btn-secondary btn-sm" id="closeAnnDetailBtn">${t("common.close")}</button>`,
            "lg"
        );
        document.getElementById("closeAnnDetailBtn")?.addEventListener("click", closeModal);
    }

    async function renderDashboard(container, profile, token) {
        renderLoading(container, t("nav.dashboard"));
        const isMgmt = isManagementRole(profile.role) || isFatSpv(profile);
        const curYear = new Date().getFullYear();

        const queries = [
            supabaseClient.from("projects").select("id, status, contract_value"),
            supabaseClient.from("announcements").select("*").eq("status", "published").order("announcement_date", { ascending: false }).order("created_at", { ascending: false }).limit(20),
            fetchMyEmployeeRow(profile)
        ];
        if (isMgmt) {
            queries.push(supabaseClient.from("employees").select("id, employment_status"));
            queries.push(supabaseClient.from("finance_transactions").select("tx_type, amount, tx_date"));
            queries.push(supabaseClient.from("company_kpis").select("annual_revenue_target").eq("year", curYear).maybeSingle());
        }

        const res = await Promise.allSettled(queries);
        if (token !== state.activePageToken) return;

        const projData = (res[0].status === "fulfilled" && !res[0].value.error) ? (res[0].value.data || []) : [];
        const rawAnn = (res[1].status === "fulfilled" && !res[1].value.error) ? (res[1].value.data || []) : [];
        const myEmpRow = res[2].status === "fulfilled" ? res[2].value : null;

        // Filter sasaran di client (melengkapi RLS backend)
        const visibleAnns = rawAnn.filter(a => isAnnouncementVisibleToUser(a, state.currentUser?.id, myEmpRow));

        const empData = isMgmt && res[3]?.status === "fulfilled" && !res[3].value.error ? (res[3].value.data || []) : [];
        const finData = isMgmt && res[4]?.status === "fulfilled" && !res[4].value.error ? (res[4].value.data || []) : [];
        const kpiTarget = isMgmt && res[5]?.status === "fulfilled" && !res[5].value.error ? Number(res[5].value.data?.annual_revenue_target || 0) : 0;

        // Siapkan signed URL untuk lampiran pengumuman yang tampil
        const signedMap = new Map();
        await Promise.all(visibleAnns.map(async a => {
            if (a.attachment_path) {
                const url = await getSignedUrl("announcement-docs", a.attachment_path, 3600);
                if (url) signedMap.set(a.id, url);
            }
        }));
        if (token !== state.activePageToken) return;

        const totalProject = projData.length;
        const doneProject = projData.filter(p => p.status === "selesai").length;
        const totalManpower = empData.length;
        const activeManpower = empData.filter(e => e.employment_status === "aktif").length;

        let totalIn = 0, totalOut = 0, yearIn = 0;
        finData.forEach(r => {
            const amt = Number(r.amount || 0);
            if (r.tx_type === "pemasukan") {
                totalIn += amt;
                if (String(r.tx_date || "").startsWith(String(curYear))) yearIn += amt;
            } else if (r.tx_type === "pengeluaran") {
                totalOut += amt;
            }
        });
        const kpiPct = kpiTarget > 0 ? Math.min(100, Math.round((yearIn / kpiTarget) * 100)) : 0;

        const name = escapeHTML(getDisplayName(profile));
        const roleLabel = escapeHTML(ROLE_NAMES[profile.role] || "Pengguna");

        const announcementsHTML = visibleAnns.length
            ? `<div class="announcement-grid">
                ${visibleAnns.map(a => {
                    const url = signedMap.get(a.id) || "";
                    const isImg = isImageAttachment(a.attachment_path, a.attachment_type);
                    const isCrisis = a.category_purpose === "Krisis dan Darurat";
                    const isMemo = a.category_format === "Resmi / Memo Internal";
                    const snippet = String(a.content || "").length > 220
                        ? String(a.content || "").slice(0, 220) + "..."
                        : String(a.content || "");
                    return `
                        <article class="announcement-card ${isCrisis ? "is-crisis" : (isMemo ? "is-memo" : "")}">
                            <div class="announcement-meta-row">
                                <div class="announcement-badges">
                                    <span class="badge ${getPurposeBadgeClass(a.category_purpose)}">${escapeHTML(a.category_purpose)}</span>
                                    <span class="badge ${getFormatBadgeClass(a.category_format)}">${escapeHTML(a.category_format)}</span>
                                </div>
                                <span>${formatDate(a.announcement_date)}</span>
                            </div>
                            <h4 class="announcement-title">${escapeHTML(a.title)}</h4>
                            <div class="announcement-body">${nl2brEscaped(snippet)}</div>
                            ${url ? `
                                <div class="announcement-attachment">
                                    ${isImg
                                        ? `<img src="${escapeHTML(url)}" class="announcement-attachment-thumb" data-dash-lb="${escapeHTML(url)}" data-cap="${escapeHTML(a.title)}" alt="">`
                                        : `<span class="badge badge-red">PDF</span>`}
                                    <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(a.attachment_name || "Lampiran")}</span>
                                    <a href="${escapeHTML(url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xs">${bi("Lihat", "View")}</a>
                                </div>` : ""}
                            <div class="announcement-footer">
                                <div class="announcement-meta-footer">
                                    ${bi("Atas nama", "On behalf of")}: <strong>${escapeHTML(a.broadcast_as || "Manajemen")}</strong>
                                </div>
                                <button type="button" class="btn btn-navy btn-xs" data-read-ann="${escapeHTML(a.id)}">${bi("Baca Lengkap", "Read More")}</button>
                            </div>
                        </article>`;
                }).join("")}
            </div>`
            : `<div class="empty-state">${bi("Belum ada pengumuman yang ditujukan untuk Anda.", "No announcements targeted to you yet.")}</div>`;

        container.innerHTML = `
            <div class="page-heading">
                <div><h2>${t("nav.dashboard")}</h2><p>${t("dash.subtitle")}</p></div>
            </div>

            <div class="welcome-card">
                <h2>${t("dash.welcomeTitle", { name })}</h2>
                <p>${t("dash.welcomeBody", { role: roleLabel })}</p>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <span>${t("dash.totalManpower")}</span>
                    <strong>${isMgmt ? totalManpower : bi("Terbatas", "Restricted")}</strong>
                    <div class="stat-note">${isMgmt ? t("dash.totalManpowerNote", { active: activeManpower }) : bi("Akses manajemen", "Management access")}</div>
                </div>
                <div class="stat-card accent-blue">
                    <span>${t("dash.totalProject")}</span>
                    <strong>${totalProject}</strong>
                    <div class="stat-note">${t("dash.totalProjectNote", { done: doneProject })}</div>
                </div>
                <div class="stat-card accent-green">
                    <span>${t("dash.totalIn")}</span>
                    <strong class="text-positive">${isMgmt ? escapeHTML(formatCurrencyIDR(totalIn)) : bi("Terbatas", "Restricted")}</strong>
                    <div class="stat-note">${isMgmt ? bi("Akumulasi kas masuk", "Cumulative cash inflow") : bi("Akses FAT/manajemen", "FAT/mgmt only")}</div>
                </div>
                <div class="stat-card accent-amber">
                    <span>${t("dash.totalOut")}</span>
                    <strong class="text-negative">${isMgmt ? escapeHTML(formatCurrencyIDR(totalOut)) : bi("Terbatas", "Restricted")}</strong>
                    <div class="stat-note">${isMgmt ? bi("Akumulasi kas keluar", "Cumulative cash outflow") : bi("Akses FAT/manajemen", "FAT/mgmt only")}</div>
                </div>
            </div>

            ${isMgmt && kpiTarget > 0 ? `
            <div class="kpi-banner">
                <div>
                    <div style="font-size:11.5px;font-weight:700;color:var(--red);text-transform:uppercase;letter-spacing:.6px;margin-bottom:4px;">${bi("Target KPI Pemasukan", "Annual Revenue KPI")} ${curYear}</div>
                    <strong style="font-size:19px;color:var(--text-strong);">${escapeHTML(formatCurrencyIDR(yearIn))} <span style="font-size:13px;color:var(--muted);font-weight:600;">/ ${escapeHTML(formatCurrencyIDR(kpiTarget))}</span></strong>
                    <div class="progress-track" style="margin-top:10px;height:11px;">
                        <div class="progress-fill ${kpiPct >= 100 ? "done" : "crimson"}" style="width:${kpiPct}%"></div>
                    </div>
                </div>
                <div style="text-align:right;">
                    <div style="font-size:32px;font-weight:800;color:var(--text-strong);line-height:1;">${kpiPct}%</div>
                    <div class="stat-note">${bi("Sisa target", "Remaining")}: ${escapeHTML(formatCurrencyIDR(Math.max(0, kpiTarget - yearIn)))}</div>
                </div>
            </div>` : ""}

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${t("dash.announcements")}</h3>
                    <span class="badge badge-blue">${visibleAnns.length} ${bi("Pengumuman", "Announcements")}</span>
                </div>
                ${announcementsHTML}
            </div>

            <div class="dashboard-panel" style="margin-bottom:0;">
                <h3>${t("dash.sysInfo")}</h3>
                <p class="system-info-text">
                    ${bi("Nama Perusahaan", "Company Name")}: <strong>PT Trimadara Karya Nusantara</strong><br>
                    ${bi("Pengguna", "User")}: <strong>${name}</strong><br>
                    ${bi("Hak Akses", "Access Role")}: <strong>${roleLabel}${isFatSpv(profile) && profile.role !== "super_admin" ? " · Spv FAT" : ""}</strong><br>
                    ${bi("Batas Idle Auto-Logout", "Idle Auto-Logout")}: <strong>${state.idleMinutes} ${bi("menit", "minutes")}</strong><br>
                    ${bi("Status Sistem", "System Status")}: <span class="badge badge-green">${bi("Aktif & Terhubung", "Active & Connected")}</span>
                </p>
            </div>
        `;

        container.querySelectorAll("[data-dash-lb]").forEach(img => {
            img.addEventListener("click", () => openLightbox(img.dataset.dashLb, img.dataset.cap));
        });
        container.querySelectorAll("[data-read-ann]").forEach(btn => {
            btn.addEventListener("click", () => {
                const ann = visibleAnns.find(x => x.id === btn.dataset.readAnn);
                if (ann) showAnnouncementDetailModal(ann, signedMap.get(ann.id) || "");
            });
        });
    }

    /* ==================================
       6B. MODULE: AKTIVITAS PERUSAHAAN (SUPER ADMIN ONLY)
    ================================== */

    async function renderActivityPage(container, profile, token) {
        if (!isSuperAdmin(profile.role)) {
            container.innerHTML = `
                <div class="page-heading"><div><h2>${t("nav.activity")}</h2></div></div>
                <div class="dashboard-panel"><div class="inline-notice error">${bi("Halaman ini hanya dapat diakses oleh akun Super Admin.", "This page is restricted to Super Admin accounts.")}</div></div>
            `;
            return;
        }
        renderLoading(container, t("nav.activity"));

        const limitVal = Number(state.cache.activityLimit || 100);
        const { data: logs, error } = await supabaseClient
            .from("activity_logs")
            .select("module, description, actor_name, created_at")
            .order("created_at", { ascending: false })
            .limit(limitVal);

        if (token !== state.activePageToken) return;
        if (error) {
            renderLoadError(container, t("nav.activity"), error.message);
            return;
        }

        const list = logs || [];
        const modules = [...new Set(list.map(l => l.module).filter(Boolean))].sort();

        container.innerHTML = `
            <div class="page-heading">
                <div>
                    <h2>${t("nav.activity")}</h2>
                    <p>${bi("Riwayat audit seluruh aktivitas sistem perusahaan (khusus Super Admin).", "Audit log of all corporate system activity (Super Admin only).")}</p>
                </div>
                <div class="form-actions" style="margin-top:0;">
                    <button type="button" class="btn btn-secondary btn-sm" id="actRefreshBtn">${bi("Segarkan", "Refresh")}</button>
                    <button type="button" class="btn btn-primary btn-sm" id="actExportCsvBtn">Export CSV</button>
                </div>
            </div>

            <div class="dashboard-panel">
                <div class="toolbar">
                    <input type="search" id="actSearch" placeholder="${bi("Cari deskripsi, pelaku, modul...", "Search description, actor, module...")}">
                    <select id="actModuleFilter">
                        <option value="">${bi("Semua Modul", "All Modules")}</option>
                        ${modules.map(m => `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`).join("")}
                    </select>
                    <select id="actLimitSelect">
                        ${[50, 100, 250, 500].map(n => `<option value="${n}" ${n === limitVal ? "selected" : ""}>${n} ${bi("terakhir", "latest")}</option>`).join("")}
                    </select>
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>${bi("Waktu", "Timestamp")}</th>
                                <th>${bi("Modul", "Module")}</th>
                                <th>${bi("Pelaku", "Actor")}</th>
                                <th>${bi("Aktivitas", "Activity")}</th>
                            </tr>
                        </thead>
                        <tbody id="actTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const tbody = document.getElementById("actTableBody");
        function getFiltered() {
            const q = (document.getElementById("actSearch")?.value || "").toLowerCase().trim();
            const fm = document.getElementById("actModuleFilter")?.value || "";
            return list.filter(a => {
                if (fm && a.module !== fm) return false;
                if (!q) return true;
                return [a.module, a.actor_name, a.description].some(v => String(v || "").toLowerCase().includes(q));
            });
        }

        function drawRows() {
            const rows = getFiltered();
            if (!rows.length) {
                tbody.innerHTML = `<tr><td colspan="4" class="empty-state">${bi("Belum ada aktivitas yang cocok.", "No matching activity logs.")}</td></tr>`;
                return;
            }
            tbody.innerHTML = rows.map(a => `
                <tr>
                    <td style="white-space:nowrap;">${formatDateTime(a.created_at)}</td>
                    <td><span class="badge badge-blue">${escapeHTML(a.module || "—")}</span></td>
                    <td><strong>${escapeHTML(a.actor_name || "Sistem")}</strong></td>
                    <td>${escapeHTML(a.description || "—")}</td>
                </tr>
            `).join("");
        }

        drawRows();
        document.getElementById("actSearch")?.addEventListener("input", drawRows);
        document.getElementById("actModuleFilter")?.addEventListener("change", drawRows);
        document.getElementById("actLimitSelect")?.addEventListener("change", function () {
            state.cache.activityLimit = Number(this.value || 100);
            renderActivityPage(container, profile, token);
        });
        document.getElementById("actRefreshBtn")?.addEventListener("click", () => renderActivityPage(container, profile, token));
        document.getElementById("actExportCsvBtn")?.addEventListener("click", () => {
            const rows = getFiltered();
            downloadCSV(
                `aktivitas-perusahaan-tkn-${todayISO()}.csv`,
                ["Waktu", "Modul", "Pelaku", "Aktivitas"],
                rows.map(a => [a.created_at, a.module || "", a.actor_name || "Sistem", a.description || ""])
            );
            showToast(bi("Log aktivitas berhasil diunduh (CSV).", "Activity log exported (CSV)."), "success");
        });
    }

    /* ==================================
       6C. MODULE: KELOLA PENGUMUMAN (SUPER ADMIN ONLY)
    ================================== */

    function normalizeWaPhone(raw) {
        let digits = String(raw || "").replace(/\D/g, "");
        if (!digits) return "";
        if (digits.startsWith("0")) digits = "62" + digits.slice(1);
        else if (digits.startsWith("8")) digits = "62" + digits;
        else if (digits.startsWith("620")) digits = "62" + digits.slice(3);
        return digits.length >= 10 && digits.length <= 15 ? digits : "";
    }

    function buildAnnouncementWaMessage(ann) {
        const headerMap = {
            "Resmi / Memo Internal": "MEMO INTERNAL RESMI",
            "Semi-Resmi / Pemberitahuan Umum": "PEMBERITAHUAN UMUM",
            "Informal / Komunitas": "INFO KOMUNITAS"
        };
        const head = headerMap[ann.category_format] || "PENGUMUMAN";
        const attLine = ann.attachment_name ? `\n\nLampiran: ${ann.attachment_name} (silakan buka melalui Business Management System)` : "";
        return `*${head} — PT TRIMADARA KARYA NUSANTARA*\n` +
            `Kategori: ${ann.category_purpose}\n` +
            `Tanggal: ${formatDate(ann.announcement_date)}\n\n` +
            `*${ann.title}*\n\n` +
            `${ann.content}${attLine}\n\n` +
            `Disiarkan atas nama:\n${ann.broadcast_as}`;
    }

    function getTargetedEmployees(ann, manpowerList) {
        const active = (manpowerList || []).filter(e => e.employment_status !== "resign");
        if (ann.target_type === "all") return active;
        if (ann.target_type === "divisions") {
            const divs = (ann.target_divisions || []).map(d => String(d || "").trim().toLowerCase());
            return active.filter(e => divs.includes(String(e.department || "").trim().toLowerCase()));
        }
        const uIds = ann.target_user_ids || [];
        const eIds = ann.target_employee_ids || [];
        return active.filter(e => (e.user_id && uIds.includes(e.user_id)) || eIds.includes(e.employee_id));
    }

    function openWaDispatchModal(ann, manpowerList) {
        const targets = getTargetedEmployees(ann, manpowerList);
        const message = buildAnnouncementWaMessage(ann);
        const withPhone = targets.map(e => Object.assign({}, e, { waPhone: normalizeWaPhone(e.phone) }));
        const validCount = withPhone.filter(e => e.waPhone).length;
        const missingCount = withPhone.length - validCount;

        openModal(
            bi("Distribusi Pengumuman ke WhatsApp", "WhatsApp Announcement Dispatch"),
            `<div class="inline-notice info" style="margin-bottom:12px;">
                ${bi(
                    `Ditemukan <strong>${validCount}</strong> nomor WhatsApp valid dari <strong>${withPhone.length}</strong> sasaran${missingCount ? ` (${missingCount} belum memiliki nomor valid di database manpower)` : ""}.`,
                    `Found <strong>${validCount}</strong> valid WhatsApp numbers out of <strong>${withPhone.length}</strong> recipients.`
                )}
             </div>
             <div class="form-group" style="margin-bottom:10px;">
                <label>${bi("Isi Pesan WhatsApp (dapat disesuaikan sebelum kirim)", "WhatsApp Message Text")}</label>
                <textarea id="waMessageText" class="wa-message-preview">${escapeHTML(message)}</textarea>
             </div>
             <div class="form-actions" style="margin-top:0;margin-bottom:12px;">
                <button type="button" class="btn btn-secondary btn-xs" id="copyWaMsgBtn">${bi("Salin Teks Pesan", "Copy Message")}</button>
                <button type="button" class="btn btn-secondary btn-xs" id="copyWaNumsBtn">${bi("Salin Semua Nomor", "Copy All Numbers")}</button>
             </div>
             <div class="wa-recipient-list" id="waRecipientList">
                ${withPhone.length ? withPhone.map(e => `
                    <div class="wa-recipient-row">
                        <div>
                            <strong style="color:var(--text-strong);">${escapeHTML(e.full_name)}</strong>
                            <span class="cell-sub">${escapeHTML(e.department || "—")} · ${e.waPhone ? `+${escapeHTML(e.waPhone)}` : bi("Nomor WA belum ada", "No WA number")}</span>
                        </div>
                        ${e.waPhone
                            ? `<button type="button" class="btn btn-whatsapp btn-xs" data-wa-send="${escapeHTML(e.waPhone)}">${bi("Kirim WA", "Send WA")}</button>`
                            : `<span class="badge badge-gray">${bi("Lewati", "Skip")}</span>`}
                    </div>`).join("") : `<div class="empty-state">${bi("Tidak ada penerima sesuai sasaran.", "No matching recipients.")}</div>`}
             </div>`,
            `<button type="button" class="btn btn-secondary btn-sm" id="closeWaModalBtn">${t("common.close")}</button>`,
            "lg"
        );

        document.getElementById("closeWaModalBtn")?.addEventListener("click", closeModal);
        document.getElementById("copyWaMsgBtn")?.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(document.getElementById("waMessageText").value); showToast(bi("Pesan disalin.", "Message copied."), "success"); } catch {}
        });
        document.getElementById("copyWaNumsBtn")?.addEventListener("click", async () => {
            const nums = withPhone.filter(e => e.waPhone).map(e => e.waPhone).join(", ");
            if (!nums) { showToast(bi("Tidak ada nomor valid.", "No valid numbers."), "error"); return; }
            try { await navigator.clipboard.writeText(nums); showToast(bi("Daftar nomor disalin.", "Numbers copied."), "success"); } catch {}
        });
        document.getElementById("waRecipientList")?.addEventListener("click", ev => {
            const btn = ev.target.closest("[data-wa-send]");
            if (!btn) return;
            const txt = document.getElementById("waMessageText").value;
            window.open(`https://wa.me/${btn.dataset.waSend}?text=${encodeURIComponent(txt)}`, "_blank", "noopener");
        });
    }

    async function renderManageAnnouncements(container, profile, token) {
        if (!isSuperAdmin(profile.role)) {
            container.innerHTML = `
                <div class="page-heading"><div><h2>${t("nav.announcements")}</h2></div></div>
                <div class="dashboard-panel"><div class="inline-notice error">${bi("Fitur Kelola Pengumuman hanya tersedia untuk akun Super Admin.", "Manage Announcements is restricted to Super Admin.")}</div></div>
            `;
            return;
        }
        renderLoading(container, t("nav.announcements"));

        const [annRes, empRes] = await Promise.allSettled([
            supabaseClient.from("announcements").select("*").order("created_at", { ascending: false }),
            fetchMergedManpower()
        ]);
        if (token !== state.activePageToken) return;
        if (annRes.status !== "fulfilled" || annRes.value.error) {
            renderLoadError(container, t("nav.announcements"), annRes.value?.error?.message || "Gagal memuat pengumuman.");
            return;
        }

        const list = annRes.value.data || [];
        const manpower = (empRes.status === "fulfilled" ? empRes.value : []).filter(e => e.employment_status !== "resign");
        const detectedDivisions = [...new Set([
            ...ANNOUNCEMENT_FALLBACK_DIVISIONS,
            ...manpower.map(e => String(e.department || "").trim()).filter(Boolean)
        ])];

        // Cache signed URLs untuk pratinjau lampiran di daftar
        const signedMap = new Map();
        await Promise.all(list.map(async a => {
            if (a.attachment_path) {
                const url = await getSignedUrl("announcement-docs", a.attachment_path, 3600);
                if (url) signedMap.set(a.id, url);
            }
        }));
        if (token !== state.activePageToken) return;

        // State lokal form 2 tahap
        const selectedDivisions = new Set();
        const selectedEmpIds = new Set();
        let existingAttachment = { path: null, name: null, type: null, removed: false };

        const countDraft = list.filter(a => a.status === "draft").length;
        const countPub = list.filter(a => a.status === "published").length;

        container.innerHTML = `
            <div class="page-heading">
                <div>
                    <h2>${t("nav.announcements")}</h2>
                    <p>${bi("Buat pengumuman bertahap, simpan sebagai draft atau publish ke Dashboard sasaran & WhatsApp manpower.", "Create structured announcements, save drafts or publish to targeted Dashboards & WhatsApp.")}</p>
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="annToggleFormBtn">+ ${bi("Buat Pengumuman Baru", "New Announcement")}</button>
            </div>

            <div id="annNotice" class="hidden"></div>

            <div class="stats-grid-3">
                <div class="stat-card"><span>${bi("Total Pengumuman", "Total Announcements")}</span><strong>${list.length}</strong></div>
                <div class="stat-card accent-amber"><span>Draft</span><strong>${countDraft}</strong></div>
                <div class="stat-card accent-green"><span>Published</span><strong>${countPub}</strong></div>
            </div>

            <!-- FORM 2 TAHAP (TERSEMBUNYI SAMPAI KLIK BUAT / EDIT) -->
            <div id="annFormWrapper" class="hidden">
                <form id="annForm" novalidate>
                    <input type="hidden" id="annEditId">

                    <!-- TAHAP 1: INFORMASI PENGUMUMAN -->
                    <div class="ann-step-box" id="annStep1Box">
                        <div class="ann-step-header">
                            <h4>1. ${bi("Informasi Pengumuman (Wajib Diisi Terlebih Dahulu)", "Announcement Metadata (Required First)")}</h4>
                            <span class="ann-step-badge" id="annStep1Badge">${bi("Belum Lengkap", "Incomplete")}</span>
                        </div>

                        <div class="form-grid">
                            <div class="form-group">
                                <label for="annPurpose">${bi("Kategori Isi dan Tujuan *", "Category (Content & Purpose) *")}</label>
                                <select id="annPurpose" required>
                                    <option value="">— ${bi("Pilih Kategori Isi & Tujuan", "Select Category")} —</option>
                                    ${ANNOUNCEMENT_PURPOSE_CATEGORIES.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join("")}
                                </select>
                            </div>

                            <div class="form-group">
                                <label for="annFormat">${bi("Sifat dan Format Pengumuman *", "Nature & Format *")}</label>
                                <select id="annFormat" required>
                                    <option value="">— ${bi("Pilih Sifat & Format", "Select Format")} —</option>
                                    ${ANNOUNCEMENT_FORMAT_CATEGORIES.map(f => `<option value="${escapeHTML(f)}">${escapeHTML(f)}</option>`).join("")}
                                </select>
                            </div>

                            <div class="form-group">
                                <label for="annDate">${bi("Tanggal Pengumuman *", "Announcement Date *")}</label>
                                <input type="date" id="annDate" value="${todayISO()}" required>
                            </div>

                            <div class="form-group">
                                <label for="annBroadcastAs">${bi("Disiarkan Atas Nama *", "Broadcast On Behalf Of *")}</label>
                                <input type="text" id="annBroadcastAs" placeholder="${bi("Contoh: Direktur Utama / Manajemen TKN / HRGA", "e.g. Board of Directors / HRGA")}" required>
                            </div>

                            <div class="form-group">
                                <label for="annTargetType">${bi("Sasaran Pengumuman *", "Target Audience *")}</label>
                                <select id="annTargetType" required>
                                    <option value="">— ${bi("Pilih Sasaran Pengumuman", "Select Target")} —</option>
                                    <option value="all">${bi("Semua orang yang ada di sistem", "Everyone in the system")}</option>
                                    <option value="divisions">${bi("Beberapa divisi tertentu", "Specific divisions")}</option>
                                    <option value="individuals">${bi("Beberapa personal tertentu", "Specific individuals")}</option>
                                </select>
                            </div>

                            <div class="form-group">
                                <label for="annChannel">${bi("Saluran Distribusi *", "Distribution Channel *")}</label>
                                <select id="annChannel" required>
                                    <option value="">— ${bi("Pilih Saluran Distribusi", "Select Channel")} —</option>
                                    <option value="system_only">${bi("Hanya diedarkan di dalam sistem", "System only")}</option>
                                    <option value="system_and_whatsapp">${bi("Sistem + WhatsApp (nomor dari database manpower)", "System + WhatsApp (from manpower DB)")}</option>
                                </select>
                                <div class="form-hint" id="annWaHint"></div>
                            </div>

                            <!-- CHECKLIST DIVISI -->
                            <div class="form-group full-width hidden" id="annDivisionWrap">
                                <label>${bi("Pilih Divisi Sasaran *", "Select Target Divisions *")}</label>
                                <div class="target-picker-wrap">
                                    <div class="target-checklist-box" id="annDivisionList">
                                        ${detectedDivisions.map(d => `
                                            <label class="target-check-item">
                                                <input type="checkbox" value="${escapeHTML(d)}" data-div-check>
                                                <span class="target-check-meta"><strong>${escapeHTML(d)}</strong></span>
                                            </label>`).join("")}
                                    </div>
                                </div>
                            </div>

                            <!-- CHECKLIST PERSONAL -->
                            <div class="form-group full-width hidden" id="annIndividualWrap">
                                <label>${bi("Pilih Personal Sasaran *", "Select Target Individuals *")}</label>
                                <div class="target-picker-wrap">
                                    <input type="search" id="annIndSearch" placeholder="${bi("Cari nama, jabatan, atau divisi...", "Search name, position, division...")}" style="height:36px;">
                                    <div class="target-checklist-box" id="annIndividualList"></div>
                                </div>
                            </div>
                        </div>

                        <div class="form-actions" style="justify-content:space-between;">
                            <span class="form-hint" id="annTargetSummary" style="margin:0;"></span>
                            <button type="button" class="btn btn-navy btn-sm" id="annContinueStep2Btn">${bi("Lanjut ke Isi Pengumuman →", "Continue to Content →")}</button>
                        </div>
                    </div>

                    <!-- TAHAP 2: ISI PENGUMUMAN & LAMPIRAN (TERKUNCI SAMPAI TAHAP 1 LENGKAP) -->
                    <div class="ann-step-box is-locked" id="annStep2Box">
                        <div class="ann-step-header">
                            <h4>2. ${bi("Isi Pengumuman & Berkas Lampiran", "Announcement Content & Attachment")}</h4>
                            <span class="ann-step-badge locked" id="annStep2Badge">${bi("Terkunci — Lengkapi Tahap 1", "Locked — Complete Step 1")}</span>
                        </div>

                        <div class="form-group">
                            <label for="annTitle">${bi("Judul Pengumuman *", "Announcement Title *")}</label>
                            <input type="text" id="annTitle" placeholder="${bi("Contoh: Kebijakan Jam Kerja Ramadhan / Jadwal Rapat Evaluasi", "e.g. Policy Update / Quarterly Meeting")}" disabled required>
                        </div>

                        <div class="form-group">
                            <label for="annContent">${bi("Isi Pengumuman (Teks) *", "Announcement Text *")}</label>
                            <textarea id="annContent" rows="6" placeholder="${bi("Tulis isi pengumuman secara lengkap dan jelas...", "Write the announcement content...")}" disabled required></textarea>
                        </div>

                        <div class="form-group">
                            <label for="annFile">${bi("Lampiran Gambar / Dokumen PDF (Opsional)", "Image / PDF Attachment (Optional)")}</label>
                            <input type="file" id="annFile" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" disabled>
                            <div class="form-hint">${bi("Format didukung: JPG, PNG, WebP, GIF, atau PDF. Maksimal 5 MB.", "Supported: JPG, PNG, WebP, GIF, or PDF. Max 5 MB.")}</div>
                            <div id="annExistingAttachment" class="hidden" style="margin-top:8px;"></div>
                        </div>

                        <div class="form-actions">
                            <button type="button" class="btn btn-warning" id="saveAnnDraftBtn" disabled>${bi("Simpan Draft", "Save Draft")}</button>
                            <button type="button" class="btn btn-primary" id="publishAnnBtn" disabled>${bi("Publish Pengumuman", "Publish Announcement")}</button>
                            <button type="button" class="btn btn-secondary" id="cancelAnnFormBtn">${t("common.cancel")}</button>
                        </div>
                    </div>
                </form>
            </div>

            <!-- DAFTAR PENGUMUMAN -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Daftar Pengumuman (Draft & Published)", "Announcements List")}</h3>
                </div>
                <div class="toolbar">
                    <input type="search" id="annListSearch" placeholder="${bi("Cari judul, kategori, isi, atau pengirim...", "Search title, category, content...")}">
                    <select id="annListFilterStatus">
                        <option value="">${bi("Semua Status", "All Status")}</option>
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                    </select>
                </div>
                <div id="annCardsWrap"></div>
            </div>
        `;

        // Helper: render checklist personal dengan filter pencarian tanpa menghapus centang
        function drawIndividualChecklist() {
            const q = (document.getElementById("annIndSearch")?.value || "").toLowerCase().trim();
            const wrap = document.getElementById("annIndividualList");
            if (!wrap) return;
            const filtered = manpower.filter(e => {
                if (!q) return true;
                return [e.full_name, e.position, e.department, e.email].some(v => String(v || "").toLowerCase().includes(q));
            });
            if (!filtered.length) {
                wrap.innerHTML = `<div class="empty-state" style="grid-column:1/-1;padding:12px;">${bi("Tidak ada personel ditemukan.", "No personnel found.")}</div>`;
                return;
            }
            wrap.innerHTML = filtered.map(e => {
                const waOk = Boolean(normalizeWaPhone(e.phone));
                const checked = selectedEmpIds.has(e.employee_id) ? "checked" : "";
                return `
                    <label class="target-check-item">
                        <input type="checkbox" value="${escapeHTML(e.employee_id)}" data-emp-check ${checked}>
                        <span class="target-check-meta">
                            <strong>${escapeHTML(e.full_name)}</strong>
                            <span>${escapeHTML(e.department || "—")} · ${escapeHTML(e.position || "—")} · ${waOk ? "WA OK" : "No WA"}</span>
                        </span>
                    </label>`;
            }).join("");
        }

        function getMissingStep1Fields() {
            const missing = [];
            if (!document.getElementById("annPurpose")?.value) missing.push(bi("Kategori Isi & Tujuan", "Category"));
            if (!document.getElementById("annFormat")?.value) missing.push(bi("Sifat & Format", "Format"));
            if (!document.getElementById("annDate")?.value) missing.push(bi("Tanggal Pengumuman", "Date"));
            if (!document.getElementById("annBroadcastAs")?.value.trim()) missing.push(bi("Disiarkan Atas Nama", "Broadcast On Behalf Of"));
            const tt = document.getElementById("annTargetType")?.value;
            if (!tt) missing.push(bi("Sasaran Pengumuman", "Target Audience"));
            else if (tt === "divisions" && selectedDivisions.size === 0) missing.push(bi("Minimal 1 divisi sasaran", "At least 1 division"));
            else if (tt === "individuals" && selectedEmpIds.size === 0) missing.push(bi("Minimal 1 personal sasaran", "At least 1 individual"));
            if (!document.getElementById("annChannel")?.value) missing.push(bi("Saluran Distribusi", "Distribution Channel"));
            return missing;
        }

        function updateWaHintAndLock() {
            const tt = document.getElementById("annTargetType")?.value || "";
            const ch = document.getElementById("annChannel")?.value || "";

            document.getElementById("annDivisionWrap")?.classList.toggle("hidden", tt !== "divisions");
            document.getElementById("annIndividualWrap")?.classList.toggle("hidden", tt !== "individuals");

            // Ringkasan jumlah sasaran
            let targetEmps = [];
            if (tt === "all") targetEmps = manpower;
            else if (tt === "divisions") {
                const dLow = [...selectedDivisions].map(d => d.toLowerCase());
                targetEmps = manpower.filter(e => dLow.includes(String(e.department || "").trim().toLowerCase()));
            } else if (tt === "individuals") {
                targetEmps = manpower.filter(e => selectedEmpIds.has(e.employee_id));
            }

            const sumEl = document.getElementById("annTargetSummary");
            if (sumEl) {
                sumEl.textContent = tt
                    ? bi(`Estimasi penerima: ${targetEmps.length} orang`, `Estimated recipients: ${targetEmps.length}`)
                    : "";
            }

            const waHint = document.getElementById("annWaHint");
            if (waHint) {
                if (ch === "system_and_whatsapp") {
                    const waValid = targetEmps.filter(e => normalizeWaPhone(e.phone)).length;
                    waHint.textContent = bi(
                        `${waValid} dari ${targetEmps.length} sasaran memiliki nomor WA valid di database manpower.`,
                        `${waValid} of ${targetEmps.length} targets have valid WA numbers.`
                    );
                } else {
                    waHint.textContent = "";
                }
            }

            const missing = getMissingStep1Fields();
            const complete = missing.length === 0;

            const s1Badge = document.getElementById("annStep1Badge");
            const s2Badge = document.getElementById("annStep2Badge");
            const s2Box = document.getElementById("annStep2Box");

            if (s1Badge) {
                s1Badge.textContent = complete ? bi("✓ Lengkap", "✓ Complete") : bi("Belum Lengkap", "Incomplete");
                s1Badge.classList.toggle("done", complete);
            }
            if (s2Badge) {
                s2Badge.textContent = complete ? bi("Terbuka — Siap Diisi", "Unlocked — Ready") : bi("Terkunci — Lengkapi Tahap 1", "Locked — Complete Step 1");
                s2Badge.classList.toggle("locked", !complete);
                s2Badge.classList.toggle("done", complete);
            }
            s2Box?.classList.toggle("is-locked", !complete);

            ["annTitle", "annContent", "annFile", "saveAnnDraftBtn", "publishAnnBtn"].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.disabled = !complete;
            });
            return complete;
        }

        function renderExistingAttUI() {
            const box = document.getElementById("annExistingAttachment");
            if (!box) return;
            if (!existingAttachment.path || existingAttachment.removed) {
                box.classList.add("hidden");
                box.innerHTML = "";
                return;
            }
            box.classList.remove("hidden");
            box.innerHTML = `
                <div class="announcement-attachment">
                    <span class="badge badge-blue">${isImageAttachment(existingAttachment.path, existingAttachment.type) ? "IMG" : "PDF"}</span>
                    <span style="flex:1;">${bi("Lampiran saat ini", "Current attachment")}: <strong>${escapeHTML(existingAttachment.name || "Lampiran")}</strong></span>
                    <button type="button" class="btn btn-danger btn-xs" id="rmExistingAnnAttBtn">${bi("Hapus", "Remove")}</button>
                </div>`;
            document.getElementById("rmExistingAnnAttBtn")?.addEventListener("click", () => {
                existingAttachment.removed = true;
                renderExistingAttUI();
            });
        }

        function resetFormAndOpen(ann = null) {
            document.getElementById("annForm").reset();
            selectedDivisions.clear();
            selectedEmpIds.clear();
            existingAttachment = { path: null, name: null, type: null, removed: false };

            document.getElementById("annEditId").value = ann?.id || "";
            document.getElementById("annPurpose").value = ann?.category_purpose || "";
            document.getElementById("annFormat").value = ann?.category_format || "";
            document.getElementById("annDate").value = ann?.announcement_date || todayISO();
            document.getElementById("annBroadcastAs").value = ann?.broadcast_as || "";
            document.getElementById("annTargetType").value = ann?.target_type || "";
            document.getElementById("annChannel").value = ann?.delivery_channel || "";
            document.getElementById("annTitle").value = ann?.title || "";
            document.getElementById("annContent").value = ann?.content || "";

            if (ann?.target_type === "divisions" && Array.isArray(ann.target_divisions)) {
                ann.target_divisions.forEach(d => selectedDivisions.add(d));
            }
            if (ann?.target_type === "individuals" && Array.isArray(ann.target_employee_ids)) {
                ann.target_employee_ids.forEach(id => selectedEmpIds.add(id));
            }
            if (ann?.attachment_path) {
                existingAttachment = { path: ann.attachment_path, name: ann.attachment_name, type: ann.attachment_type, removed: false };
            }

            document.querySelectorAll("[data-div-check]").forEach(cb => {
                cb.checked = selectedDivisions.has(cb.value);
            });
            drawIndividualChecklist();
            renderExistingAttUI();
            updateWaHintAndLock();

            const wrap = document.getElementById("annFormWrapper");
            wrap.classList.remove("hidden");
            wrap.scrollIntoView({ behavior: "smooth" });
        }

        document.getElementById("annToggleFormBtn")?.addEventListener("click", () => resetFormAndOpen(null));
        document.getElementById("cancelAnnFormBtn")?.addEventListener("click", () => {
            document.getElementById("annFormWrapper")?.classList.add("hidden");
        });

        ["annPurpose", "annFormat", "annDate", "annBroadcastAs", "annTargetType", "annChannel"].forEach(id => {
            document.getElementById(id)?.addEventListener("change", updateWaHintAndLock);
            document.getElementById(id)?.addEventListener("input", updateWaHintAndLock);
        });
        document.getElementById("annDivisionList")?.addEventListener("change", ev => {
            const cb = ev.target.closest("[data-div-check]");
            if (!cb) return;
            if (cb.checked) selectedDivisions.add(cb.value);
            else selectedDivisions.delete(cb.value);
            updateWaHintAndLock();
        });
        document.getElementById("annIndSearch")?.addEventListener("input", drawIndividualChecklist);
        document.getElementById("annIndividualList")?.addEventListener("change", ev => {
            const cb = ev.target.closest("[data-emp-check]");
            if (!cb) return;
            if (cb.checked) selectedEmpIds.add(cb.value);
            else selectedEmpIds.delete(cb.value);
            updateWaHintAndLock();
        });
        document.getElementById("annContinueStep2Btn")?.addEventListener("click", () => {
            const missing = getMissingStep1Fields();
            if (missing.length) {
                showNotice("annNotice", bi(`Lengkapi Tahap 1 terlebih dahulu: ${missing.join(", ")}.`, `Please complete Step 1 first: ${missing.join(", ")}.`), "error");
                return;
            }
            showNotice("annNotice", "");
            document.getElementById("annStep2Box")?.scrollIntoView({ behavior: "smooth" });
            document.getElementById("annTitle")?.focus();
        });
        // Simpan Draft / Publish
        async function submitAnnouncement(targetStatus) {
            showNotice("annNotice", "");
            const missing = getMissingStep1Fields();
            if (missing.length) {
                showNotice("annNotice", bi(`Lengkapi seluruh isian Tahap 1 terlebih dahulu: ${missing.join(", ")}.`, `Complete Step 1 first: ${missing.join(", ")}.`), "error");
                return;
            }
            const title = document.getElementById("annTitle").value.trim();
            const content = document.getElementById("annContent").value.trim();
            if (!title || !content) {
                showNotice("annNotice", bi("Judul dan isi pengumuman wajib diisi.", "Title and content are required."), "error");
                return;
            }

            const file = document.getElementById("annFile")?.files?.[0] || null;
            if (file) {
                const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
                if (!allowed.includes(file.type)) {
                    showNotice("annNotice", bi("Lampiran harus berupa gambar (JPG/PNG/WebP/GIF) atau dokumen PDF.", "Attachment must be an image or PDF."), "error");
                    return;
                }
                if (file.size > 5 * 1024 * 1024) {
                    showNotice("annNotice", bi("Ukuran berkas lampiran maksimal 5 MB.", "Maximum file size is 5 MB."), "error");
                    return;
                }
            }

            const editId = document.getElementById("annEditId").value;
            const targetType = document.getElementById("annTargetType").value;
            const chosenEmps = targetType === "individuals"
                ? manpower.filter(e => selectedEmpIds.has(e.employee_id))
                : [];

            setButtonLoading("saveAnnDraftBtn", true, "...", bi("Simpan Draft", "Save Draft"));
            setButtonLoading("publishAnnBtn", true, "...", bi("Publish Pengumuman", "Publish Announcement"));

            try {
                let attPath = existingAttachment.removed ? null : existingAttachment.path;
                let attName = existingAttachment.removed ? null : existingAttachment.name;
                let attType = existingAttachment.removed ? null : existingAttachment.type;

                if (file) {
                    const ext = (file.name.split(".").pop() || "bin").toLowerCase();
                    const newPath = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                    await uploadFileSafe("announcement-docs", newPath, file);
                    attPath = newPath;
                    attName = file.name;
                    attType = file.type;
                }

                const payload = {
                    category_purpose: document.getElementById("annPurpose").value,
                    category_format: document.getElementById("annFormat").value,
                    announcement_date: document.getElementById("annDate").value,
                    broadcast_as: document.getElementById("annBroadcastAs").value.trim(),
                    target_type: targetType,
                    target_divisions: targetType === "divisions" ? [...selectedDivisions] : [],
                    target_employee_ids: targetType === "individuals" ? [...selectedEmpIds] : [],
                    target_user_ids: targetType === "individuals" ? chosenEmps.map(e => e.user_id).filter(Boolean) : [],
                    delivery_channel: document.getElementById("annChannel").value,
                    title,
                    content,
                    attachment_path: attPath,
                    attachment_name: attName,
                    attachment_type: attType,
                    status: targetStatus,
                    published_at: targetStatus === "published" ? new Date().toISOString() : null,
                    updated_at: new Date().toISOString()
                };
                if (!editId) {
                    payload.created_by = state.currentUser.id;
                    payload.created_by_name = getDisplayName(profile);
                }

                const res = editId
                    ? await supabaseClient.from("announcements").update(payload).eq("id", editId).select("*").single()
                    : await supabaseClient.from("announcements").insert(payload).select("*").single();

                if (res.error) throw res.error;
                const saved = res.data;

                await logActivity(
                    "Pengumuman",
                    `${targetStatus === "published" ? "Mempublish" : "Menyimpan draft"} pengumuman: ${title} (${payload.category_purpose})`
                );

                await renderManageAnnouncements(container, profile, token);
                showNotice(
                    "annNotice",
                    targetStatus === "published"
                        ? bi("Pengumuman berhasil dipublish dan tampil di Dashboard seluruh sasaran.", "Announcement published to targeted Dashboards.")
                        : bi("Pengumuman berhasil disimpan sebagai Draft.", "Announcement saved as Draft."),
                    "success"
                );

                if (targetStatus === "published" && saved.delivery_channel === "system_and_whatsapp") {
                    openWaDispatchModal(saved, manpower);
                }
            } catch (err) {
                setButtonLoading("saveAnnDraftBtn", false, "...", bi("Simpan Draft", "Save Draft"));
                setButtonLoading("publishAnnBtn", false, "...", bi("Publish Pengumuman", "Publish Announcement"));
                showNotice("annNotice", err.message || bi("Gagal menyimpan pengumuman.", "Failed to save announcement."), "error");
            }
        }

        document.getElementById("saveAnnDraftBtn")?.addEventListener("click", () => submitAnnouncement("draft"));
        document.getElementById("publishAnnBtn")?.addEventListener("click", () => submitAnnouncement("published"));

        // Daftar pengumuman
        const cardsWrap = document.getElementById("annCardsWrap");
        function drawAnnouncementCards() {
            const q = (document.getElementById("annListSearch")?.value || "").toLowerCase().trim();
            const fs = document.getElementById("annListFilterStatus")?.value || "";
            const rows = list.filter(a => {
                if (fs && a.status !== fs) return false;
                if (!q) return true;
                return [a.title, a.content, a.category_purpose, a.category_format, a.broadcast_as]
                    .some(v => String(v || "").toLowerCase().includes(q));
            });

            if (!rows.length) {
                cardsWrap.innerHTML = `<div class="empty-state">${bi("Belum ada pengumuman yang cocok.", "No matching announcements.")}</div>`;
                return;
            }

            cardsWrap.innerHTML = `<div class="announcement-grid">
                ${rows.map(a => {
                    const url = signedMap.get(a.id) || "";
                    const isImg = isImageAttachment(a.attachment_path, a.attachment_type);
                    const isDraft = a.status === "draft";
                    const isCrisis = a.category_purpose === "Krisis dan Darurat";
                    const snippet = String(a.content || "").length > 180 ? String(a.content).slice(0, 180) + "..." : String(a.content || "");
                    return `
                        <article class="announcement-card ${isDraft ? "is-draft" : (isCrisis ? "is-crisis" : "")}">
                            <div class="announcement-meta-row">
                                <div class="announcement-badges">
                                    <span class="badge ${isDraft ? "badge-amber" : "badge-green"}">${isDraft ? "DRAFT" : "PUBLISHED"}</span>
                                    <span class="badge ${getPurposeBadgeClass(a.category_purpose)}">${escapeHTML(a.category_purpose)}</span>
                                </div>
                                <span>${formatDate(a.announcement_date)}</span>
                            </div>
                            <h4 class="announcement-title">${escapeHTML(a.title)}</h4>
                            <div class="announcement-badges">
                                <span class="badge ${getFormatBadgeClass(a.category_format)}">${escapeHTML(a.category_format)}</span>
                                ${a.delivery_channel === "system_and_whatsapp" ? `<span class="badge badge-green">Sistem + WA</span>` : `<span class="badge badge-gray">${bi("Sistem Saja", "System Only")}</span>`}
                            </div>
                            <div class="announcement-body">${nl2brEscaped(snippet)}</div>
                            <div class="announcement-meta-footer">
                                ${bi("Atas nama", "By")}: <strong>${escapeHTML(a.broadcast_as || "—")}</strong><br>
                                ${bi("Sasaran", "Target")}: <strong>${escapeHTML(getAnnouncementTargetLabel(a))}</strong>
                            </div>
                            ${url ? `
                                <div class="announcement-attachment">
                                    ${isImg ? `<img src="${escapeHTML(url)}" class="announcement-attachment-thumb" data-ann-lb="${escapeHTML(url)}" data-cap="${escapeHTML(a.title)}" alt="">` : `<span class="badge badge-red">PDF</span>`}
                                    <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(a.attachment_name || "Lampiran")}</span>
                                    <a href="${escapeHTML(url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xs">${bi("Lihat", "View")}</a>
                                </div>` : ""}
                            <div class="announcement-footer">
                                <div class="cell-actions">
                                    <button type="button" class="btn btn-secondary btn-xs" data-ann-act="edit" data-id="${escapeHTML(a.id)}">${t("common.edit")}</button>
                                    ${isDraft
                                        ? `<button type="button" class="btn btn-success btn-xs" data-ann-act="publish" data-id="${escapeHTML(a.id)}">Publish</button>`
                                        : `<button type="button" class="btn btn-warning btn-xs" data-ann-act="unpublish" data-id="${escapeHTML(a.id)}">${bi("Ke Draft", "To Draft")}</button>`}
                                    ${a.delivery_channel === "system_and_whatsapp"
                                        ? `<button type="button" class="btn btn-whatsapp btn-xs" data-ann-act="wa" data-id="${escapeHTML(a.id)}">WhatsApp</button>` : ""}
                                    <button type="button" class="btn btn-danger btn-xs" data-ann-act="delete" data-id="${escapeHTML(a.id)}">${t("common.delete")}</button>
                                </div>
                            </div>
                        </article>`;
                }).join("")}
            </div>`;
        }

        drawAnnouncementCards();
        document.getElementById("annListSearch")?.addEventListener("input", drawAnnouncementCards);
        document.getElementById("annListFilterStatus")?.addEventListener("change", drawAnnouncementCards);

        cardsWrap.addEventListener("click", async ev => {
            const lbImg = ev.target.closest("[data-ann-lb]");
            if (lbImg) { openLightbox(lbImg.dataset.annLb, lbImg.dataset.cap); return; }

            const btn = ev.target.closest("[data-ann-act]");
            if (!btn) return;
            const ann = list.find(x => x.id === btn.dataset.id);
            if (!ann) return;
            const act = btn.dataset.annAct;

            if (act === "edit") {
                resetFormAndOpen(ann);
            } else if (act === "wa") {
                openWaDispatchModal(ann, manpower);
            } else if (act === "publish") {
                const { error } = await supabaseClient.from("announcements").update({ status: "published", published_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", ann.id);
                if (error) { showNotice("annNotice", error.message, "error"); return; }
                await logActivity("Pengumuman", `Mempublish pengumuman: ${ann.title}`);
                await renderManageAnnouncements(container, profile, token);
                if (ann.delivery_channel === "system_and_whatsapp") openWaDispatchModal(Object.assign({}, ann, { status: "published" }), manpower);
            } else if (act === "unpublish") {
                const { error } = await supabaseClient.from("announcements").update({ status: "draft", published_at: null, updated_at: new Date().toISOString() }).eq("id", ann.id);
                if (error) { showNotice("annNotice", error.message, "error"); return; }
                await logActivity("Pengumuman", `Menarik pengumuman ke draft: ${ann.title}`);
                await renderManageAnnouncements(container, profile, token);
            } else if (act === "delete") {
                if (!confirm(bi(`Hapus pengumuman "${ann.title}"?`, `Delete "${ann.title}"?`))) return;
                if (ann.attachment_path) {
                    await supabaseClient.storage.from("announcement-docs").remove([ann.attachment_path]);
                }
                const { error } = await supabaseClient.from("announcements").delete().eq("id", ann.id);
                if (error) { showNotice("annNotice", error.message, "error"); return; }
                await logActivity("Pengumuman", `Menghapus pengumuman: ${ann.title}`);
                await renderManageAnnouncements(container, profile, token);
                showNotice("annNotice", bi("Pengumuman berhasil dihapus.", "Announcement deleted."), "success");
            }
        });
    }

    /* ==================================
       7. MODULE 2: COMPANY PROFILE
    ================================== */

    function mapEmployeeToOrgChart(employees) {
        const list = (employees || []).filter(e => e.employment_status !== "resign");
        const used = new Set();
        const takeByRole = (role) => {
            const hits = list.filter(e => !used.has(e.employee_id) && (e.active_role === role || e.assigned_role === role));
            hits.forEach(h => used.add(h.employee_id));
            return hits;
        };
        const takeByMatch = (unitKey, regexUnit, regexPos, limit = 999) => {
            const hits = list.filter(e => {
                if (used.has(e.employee_id)) return false;
                const u = `${e.org_unit || ""} ${e.department || ""} ${e.position || ""}`;
                return regexUnit.test(u) && regexPos.test(`${e.position || ""} ${e.assigned_role || ""}`);
            }).slice(0, limit);
            hits.forEach(h => used.add(h.employee_id));
            return hits;
        };

        const komUtama = takeByRole("komisaris_utama");
        const komisaris = takeByRole("komisaris");
        const direktur = takeByRole("direktur");

        const isSpv = /(spv|supervisor|head|manager|lead|koordinator)/i;
        const isNotSpv = /^((?!spv|supervisor|head|manager|lead|koordinator).)*$/i;

        // Specific unit mapping (prefer explicit org_unit match first, then dept/position)
        const hrgaSpv = takeByMatch("HRGA", /\bhrga\b|\bhr\b|\bga\b|sdm/i, isSpv, 1);
        const hrgaStaff = takeByMatch("HRGA", /\bhrga\b|\bhr\b|\bga\b|sdm/i, isNotSpv, 1);
        const legalSpv = takeByMatch("Legal", /\blegal\b|hukum/i, isSpv, 1);
        if (!legalSpv.length) {
            const alt = takeByMatch("Legal", /\blegal\b|hukum/i, /.*/, 1);
            legalSpv.push(...alt);
        }
        const fatSpv = takeByMatch("FAT", /\bfat\b|finance|keuangan|accounting|tax|pajak/i, isSpv, 1);
        if (!fatSpv.length) {
            const alt = takeByMatch("FAT", /\bfat\b|finance|keuangan|accounting|tax|pajak/i, /.*/, 1);
            fatSpv.push(...alt);
        }
        const mktSpv = takeByMatch("Marketing", /market|pemasaran|sales|bisnis/i, isSpv, 1);
        const mktStaff = takeByMatch("Marketing", /market|pemasaran|sales|bisnis/i, /.*/);
        const prodSpv = takeByMatch("Produksi", /produks|operasion|tech|it\b|developer|project|lms/i, isSpv, 1);
        const prodStaff = takeByMatch("Produksi", /produks|operasion|tech|it\b|developer|project|lms/i, /.*/);

        return {
            dewanKomisaris: { komUtama, komisaris },
            dewanDireksi: { direktur },
            admin: {
                hrga: { spv: hrgaSpv[0] || null, staff: hrgaStaff[0] || null },
                legal: { spv: legalSpv[0] || null },
                fat: { spv: fatSpv[0] || null }
            },
            ops: {
                marketing: { spv: mktSpv[0] || null, staff: mktStaff },
                produksi: { spv: prodSpv[0] || null, staff: prodStaff }
            }
        };
    }

        function buildOrgRowsForExcel(org) {
        const rows = [[
            "Level", "Divisi", "Unit / Departemen", "Jabatan / Formasi",
            "Nama Pejabat / Staf", "Email", "Status"
        ]];
        const pushRow = (lvl, div, unit, role, person) => {
            rows.push([
                lvl, div, unit, role,
                person ? person.full_name : "(Kosong / Belum Diisi)",
                person ? (person.email || "-") : "-",
                person ? (EMP_STATUS_LABELS[person.employment_status]?.id || person.employment_status) : "Open"
            ]);
        };
        if (org.dewanKomisaris.komUtama.length) org.dewanKomisaris.komUtama.forEach(p => pushRow("Dewan Komisaris", "Dewan Komisaris", "Pengawasan", "Komisaris Utama", p));
        else pushRow("Dewan Komisaris", "Dewan Komisaris", "Pengawasan", "Komisaris Utama", null);
        if (org.dewanKomisaris.komisaris.length) org.dewanKomisaris.komisaris.forEach(p => pushRow("Dewan Komisaris", "Dewan Komisaris", "Pengawasan", "Komisaris", p));
        else pushRow("Dewan Komisaris", "Dewan Komisaris", "Pengawasan", "Komisaris", null);

        if (org.dewanDireksi.direktur.length) org.dewanDireksi.direktur.forEach(p => pushRow("Dewan Direksi", "Dewan Direksi", "Eksekutif", "Direktur", p));
        else pushRow("Dewan Direksi", "Dewan Direksi", "Eksekutif", "Direktur", null);

        pushRow("Divisi Administrasi", "Administrasi", "HRGA", "Supervisor (Spv) HRGA", org.admin.hrga.spv);
        pushRow("Divisi Administrasi", "Administrasi", "HRGA", "Staf HRGA", org.admin.hrga.staff);
        pushRow("Divisi Administrasi", "Administrasi", "Legal", "Supervisor (Spv) Legal", org.admin.legal.spv);
        pushRow("Divisi Administrasi", "Administrasi", "FAT", "Supervisor (Spv) FAT", org.admin.fat.spv);

        pushRow("Divisi Operasional", "Operasional", "Marketing", "Supervisor (Spv) Marketing", org.ops.marketing.spv);
        if (org.ops.marketing.staff.length) org.ops.marketing.staff.forEach(p => pushRow("Divisi Operasional", "Operasional", "Marketing", "Staf Marketing", p));
        else pushRow("Divisi Operasional", "Operasional", "Marketing", "Staf Marketing", null);

        pushRow("Divisi Operasional", "Operasional", "Produksi", "Supervisor (Spv) Produksi", org.ops.produksi.spv);
        if (org.ops.produksi.staff.length) org.ops.produksi.staff.forEach(p => pushRow("Divisi Operasional", "Operasional", "Produksi", "Staf Produksi", p));
        else pushRow("Divisi Operasional", "Operasional", "Produksi", "Staf Produksi", null);
        return rows;
    }

    function renderOrgChartHTML(org, logoSrc) {
        const vacantText = bi("Kosong / Belum Diisi", "Vacant");
        const seatHTML = (roleLbl, person) => `
            <div class="org-seat">
                <div class="org-seat-role">${escapeHTML(roleLbl)}</div>
                <div class="org-seat-person ${person ? "" : "vacant"}">${escapeHTML(person ? person.full_name : vacantText)}</div>
            </div>`;
        const komUNodes = org.dewanKomisaris.komUtama.length ? org.dewanKomisaris.komUtama : [null];
        const komNodes = org.dewanKomisaris.komisaris.length ? org.dewanKomisaris.komisaris : [null];
        const dirNodes = org.dewanDireksi.direktur.length ? org.dewanDireksi.direktur : [null];

        return `
            <div class="org-chart-capture" id="orgChartCapture">
                <div class="org-chart-header">
                    <img src="${escapeHTML(logoSrc)}" alt="Logo TKN">
                    <div class="org-chart-header-text">
                        <h4>${bi("STRUKTUR ORGANISASI PERUSAHAAN", "CORPORATE ORGANIZATIONAL CHART")}</h4>
                        <p>PT Trimadara Karya Nusantara · ${bi("Diperbarui", "Updated")} ${formatDate(todayISO())}</p>
                    </div>
                </div>

                <div class="org-tree">
                    <!-- Dewan Komisaris -->
                    <div class="org-level-box">
                        <div class="org-tier-label">${bi("Dewan Komisaris", "Board of Commissioners")}</div>
                        <div class="org-node-group">
                            ${komUNodes.map(p => `
                                <div class="org-node tier-komisaris">
                                    <div class="org-node-role">Komisaris Utama</div>
                                    <div class="org-node-name">${escapeHTML(p ? p.full_name : vacantText)}</div>
                                    <div class="org-node-sub">${escapeHTML(p?.email || "President Commissioner")}</div>
                                </div>`).join("")}
                            ${komNodes.map(p => `
                                <div class="org-node tier-komisaris">
                                    <div class="org-node-role">Komisaris</div>
                                    <div class="org-node-name">${escapeHTML(p ? p.full_name : vacantText)}</div>
                                    <div class="org-node-sub">${escapeHTML(p?.email || "Commissioner")}</div>
                                </div>`).join("")}
                        </div>
                    </div>

                    <div class="org-v-line"></div>

                    <!-- Dewan Direksi -->
                    <div class="org-level-box">
                        <div class="org-tier-label">${bi("Dewan Direksi", "Board of Directors")}</div>
                        <div class="org-node-group">
                            ${dirNodes.map(p => `
                                <div class="org-node tier-direksi">
                                    <div class="org-node-role">Direktur</div>
                                    <div class="org-node-name">${escapeHTML(p ? p.full_name : vacantText)}</div>
                                    <div class="org-node-sub">${escapeHTML(p?.email || "Director")}</div>
                                </div>`).join("")}
                        </div>
                    </div>

                    <div class="org-v-line"></div>

                    <!-- Divisi Administrasi & Divisi Operasional -->
                    <div class="org-divisions-row">
                        <div class="org-division-card">
                            <div class="org-division-title">${bi("Divisi Administrasi", "Administration Division")}</div>
                            <div class="org-units-grid">
                                <div class="org-unit-card">
                                    <div class="org-unit-head"><strong>HRGA</strong></div>
                                    ${seatHTML("Spv HRGA", org.admin.hrga.spv)}
                                    ${seatHTML("Staf HRGA", org.admin.hrga.staff)}
                                </div>
                                <div class="org-unit-card">
                                    <div class="org-unit-head"><strong>Legal</strong></div>
                                    ${seatHTML("Spv Legal", org.admin.legal.spv)}
                                    <div style="font-size:10px;color:#64748b;margin-top:6px;text-align:center;">${bi("Tanpa staf", "No staff")}</div>
                                </div>
                                <div class="org-unit-card">
                                    <div class="org-unit-head"><strong>FAT</strong></div>
                                    ${seatHTML("Spv FAT", org.admin.fat.spv)}
                                    <div style="font-size:10px;color:#64748b;margin-top:6px;text-align:center;">${bi("Tanpa staf", "No staff")}</div>
                                </div>
                            </div>
                        </div>

                        <div class="org-division-card ops">
                            <div class="org-division-title">${bi("Divisi Operasional", "Operations Division")}</div>
                            <div class="org-units-grid">
                                <div class="org-unit-card">
                                    <div class="org-unit-head"><strong>Marketing</strong></div>
                                    ${seatHTML("Spv Marketing", org.ops.marketing.spv)}
                                    ${org.ops.marketing.staff.length
                                        ? org.ops.marketing.staff.map(s => seatHTML("Staf Marketing", s)).join("")
                                        : seatHTML("Staf", null)}
                                </div>
                                <div class="org-unit-card">
                                    <div class="org-unit-head"><strong>Produksi</strong></div>
                                    ${seatHTML("Spv Produksi", org.ops.produksi.spv)}
                                    ${org.ops.produksi.staff.length
                                        ? org.ops.produksi.staff.map(s => seatHTML("Staf Produksi", s)).join("")
                                        : seatHTML("Staf", null)}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    async function exportOrgChartImage(format = "jpg") {
        const node = document.getElementById("orgChartCapture");
        if (!node || !window.html2canvas) {
            showToast(bi("Library html2canvas belum siap.", "html2canvas library not ready."), "error");
            return;
        }
        showToast(bi("Menyiapkan gambar bagan...", "Rendering org chart..."), "info");
        const canvas = await window.html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
        if (format === "jpg") {
            const url = canvas.toDataURL("image/jpeg", 0.94);
            const a = document.createElement("a");
            a.href = url;
            a.download = `struktur-organisasi-tkn-${todayISO()}.jpg`;
            a.click();
            showToast(bi("Struktur organisasi JPG berhasil diunduh.", "Org chart JPG downloaded."), "success");
        } else {
            if (!window.jspdf?.jsPDF) {
                showToast(bi("Library jsPDF belum siap.", "jsPDF library not ready."), "error");
                return;
            }
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
            const imgData = canvas.toDataURL("image/jpeg", 0.92);
            const pw = pdf.internal.pageSize.getWidth() - 20;
            const ph = (canvas.height * pw) / canvas.width;
            const maxH = pdf.internal.pageSize.getHeight() - 24;
            let drawW = pw, drawH = ph;
            if (drawH > maxH) { drawH = maxH; drawW = (canvas.width * drawH) / canvas.height; }
            pdf.setFillColor(15, 31, 61);
            pdf.rect(0, 0, pdf.internal.pageSize.getWidth(), 8, "F");
            pdf.setFillColor(185, 28, 44);
            pdf.rect(0, 8, pdf.internal.pageSize.getWidth(), 2, "F");
            pdf.addImage(imgData, "JPEG", (pdf.internal.pageSize.getWidth() - drawW) / 2, 16, drawW, drawH);
            pdf.setFontSize(8);
            pdf.setTextColor(120);
            pdf.text("PT Trimadara Karya Nusantara · Business Management System", 12, pdf.internal.pageSize.getHeight() - 6);
            pdf.save(`struktur-organisasi-tkn-${todayISO()}.pdf`);
            showToast(bi("Struktur organisasi PDF berhasil diunduh.", "Org chart PDF downloaded."), "success");
        }
    }
        function validateCompanyLegalFile(file) {
        if (!file) return bi("Pilih berkas PDF atau JPG terlebih dahulu.", "Please choose a PDF or JPG file first.");
        const ext = String(file.name || "").split(".").pop().toLowerCase();
        const validExt = ["pdf", "jpg", "jpeg"].includes(ext);
        const validMime = ["application/pdf", "image/jpeg", "image/jpg", "image/pjpeg"].includes(file.type);
        if (!validExt || (file.type && !validMime)) {
            return bi("Format tidak didukung! Hanya diperbolehkan berkas PDF atau JPG/JPEG.", "Unsupported format! Only PDF or JPG/JPEG files are allowed.");
        }
        if (file.size > 5 * 1024 * 1024) {
            return bi("Ukuran berkas maksimal 5 MB.", "Maximum file size is 5 MB.");
        }
        return "";
    }

    function isPdfLegalDoc(path, mimeType) {
        return mimeType === "application/pdf" || /\.pdf$/i.test(String(path || ""));
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error(bi("Gagal membaca berkas.", "Failed to read file.")));
            reader.readAsDataURL(blob);
        });
    }

    function getImageNaturalSize(dataUrl) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
            img.onerror = () => reject(new Error(bi("Gagal membaca dimensi gambar.", "Failed to read image size.")));
            img.src = dataUrl;
        });
    }

    async function loadNibAttachmentPages(company) {
        if (!company?.nib_doc_path || !supabaseClient) return [];

        const { data: blob, error } = await supabaseClient.storage
            .from("company-docs")
            .download(company.nib_doc_path);
        if (error || !blob) {
            throw new Error(error?.message || bi("Gagal mengunduh lampiran NIB dari penyimpanan.", "Failed to download NIB attachment."));
        }

        const isPdf = isPdfLegalDoc(company.nib_doc_path, company.nib_doc_type || blob.type);

        // Jika berkas JPG/JPEG
        if (!isPdf) {
            const dataUrl = await blobToDataUrl(blob);
            const size = await getImageNaturalSize(dataUrl);
            const bytes = new Uint8Array(await blob.arrayBuffer());
            return [{ dataUrl, bytes, width: size.width, height: size.height }];
        }

        // Jika berkas PDF (konversi tiap halaman menjadi gambar resolusi tinggi via PDF.js)
        if (!window.pdfjsLib || typeof window.pdfjsLib.getDocument !== "function") {
            throw new Error(bi("Library PDF.js belum dimuat. Pastikan tag script PDF.js sudah ditambahkan di index.html.", "PDF.js library not loaded."));
        }
        if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }

        const pdfBuffer = await blob.arrayBuffer();
        const pdfDoc = await window.pdfjsLib.getDocument({ data: pdfBuffer }).promise;
        const pages = [];

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
            const page = await pdfDoc.getPage(pageNum);
            const baseViewport = page.getViewport({ scale: 1 });
            const scale = Math.min(2, 1600 / Math.max(1, baseViewport.width));
            const viewport = page.getViewport({ scale });

            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            await page.render({ canvasContext: ctx, viewport }).promise;
            const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
            const imgBlob = await new Promise((resolve, reject) => {
                canvas.toBlob(b => b ? resolve(b) : reject(new Error(bi("Gagal mengonversi halaman PDF.", "Failed to convert PDF page."))), "image/jpeg", 0.9);
            });

            const bytes = new Uint8Array(await imgBlob.arrayBuffer());
            pages.push({ dataUrl, bytes, width: canvas.width, height: canvas.height });
        }
        return pages;
    }

    async function exportCompanyProfilePDF(company, portfolio, org) {
        if (!window.jspdf?.jsPDF) {
            showToast(bi("Library jsPDF gagal dimuat.", "jsPDF library unavailable."), "error");
            return;
        }
        showToast(bi("Menyusun Company Profile PDF profesional...", "Building professional PDF..."), "info");
        const { jsPDF } = window.jspdf;
        const { logo } = await getLogoDataUrls();
        const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
        const W = pdf.internal.pageSize.getWidth();
        const H = pdf.internal.pageSize.getHeight();

        // COVER PAGE
        pdf.setFillColor(15, 25, 48);
        pdf.rect(0, 0, W, H, "F");
        pdf.setFillColor(185, 28, 44);
        pdf.rect(0, 0, 12, H, "F");
        pdf.setFillColor(185, 28, 44);
        pdf.rect(12, 0, W - 12, 6, "F");
        if (logo) {
            pdf.setFillColor(255, 255, 255);
            pdf.roundedRect(W / 2 - 42, 46, 84, 42, 5, 5, "F");
            pdf.addImage(logo, "PNG", W / 2 - 36, 52, 72, 30, undefined, "FAST");
        }
        pdf.setTextColor(254, 205, 211);
        pdf.setFontSize(12);
        pdf.setFont(undefined, "bold");
        pdf.text("COMPANY PROFILE", W / 2, 114, { align: "center" });
        pdf.setTextColor(255, 255, 255);
        pdf.setFontSize(26);
        pdf.text(company.company_name || "PT Trimadara Karya Nusantara", W / 2, 130, { align: "center", maxWidth: W - 44 });
        pdf.setFontSize(11);
        pdf.setFont(undefined, "normal");
        pdf.setTextColor(203, 213, 225);
        pdf.text(company.legal_entity || "Perseroan Terbatas (PT)", W / 2, 145, { align: "center" });
        pdf.setDrawColor(185, 28, 44);
        pdf.setLineWidth(1);
        pdf.line(W / 2 - 25, 156, W / 2 + 25, 156);
        pdf.setFontSize(10);
        pdf.text(`Edition ${new Date().getFullYear()} · ${formatDate(todayISO())}`, W / 2, 170, { align: "center" });
        if (company.address) {
            pdf.setFontSize(9);
            pdf.setTextColor(148, 163, 184);
            pdf.text(company.address, W / 2, H - 24, { align: "center", maxWidth: W - 50 });
        }

        // PAGE 2: IDENTITAS, VISI & MISI
        pdf.addPage();
        const drawHeader = (title) => {
            pdf.setFillColor(15, 31, 61);
            pdf.rect(0, 0, W, 18, "F");
            pdf.setFillColor(185, 28, 44);
            pdf.rect(0, 18, W, 2, "F");
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(11);
            pdf.setFont(undefined, "bold");
            pdf.text(title, 14, 11.5);
            pdf.setFontSize(8);
            pdf.setFont(undefined, "normal");
            pdf.text("PT Trimadara Karya Nusantara", W - 14, 11.5, { align: "right" });
            pdf.setTextColor(30, 41, 59);
        };
        drawHeader("01 · IDENTITAS & PROFIL PERUSAHAAN");
        let y = 30;
        pdf.autoTable({
            startY: y,
            margin: { left: 14, right: 14 },
            theme: "grid",
            headStyles: { fillColor: [185, 28, 44], textColor: 255, fontSize: 9 },
            styles: { fontSize: 9, cellPadding: 3 },
            head: [["Informasi", "Detail"]],
            body: [
                ["Nama Perusahaan", company.company_name || "-"],
                ["Badan Hukum", company.legal_entity || "-"],
                ["NIB", company.nib || "-"],
                ["NPWP", company.npwp || "-"],
                ["Email", company.email || "-"],
                ["Telepon", company.phone || "-"],
                ["Website", company.website || "-"],
                ["Alamat Kantor", company.address || "-"]
            ]
        });
        y = pdf.lastAutoTable.finalY + 10;

        const addSection = (title, bodyText) => {
            if (!bodyText) return;
            if (y > H - 45) { pdf.addPage(); drawHeader("01 · PROFIL PERUSAHAAN"); y = 30; }
            pdf.setFontSize(12);
            pdf.setFont(undefined, "bold");
            pdf.setTextColor(185, 28, 44);
            pdf.text(title, 14, y);
            y += 6;
            pdf.setFontSize(9.5);
            pdf.setFont(undefined, "normal");
            pdf.setTextColor(30, 41, 59);
            const lines = pdf.splitTextToSize(String(bodyText), W - 28);
            pdf.text(lines, 14, y);
            y += lines.length * 4.8 + 8;
        };
        addSection("TENTANG PERUSAHAAN", company.description || "PT Trimadara Karya Nusantara merupakan perusahaan yang berkomitmen pada inovasi dan tata kelola profesional.");
        addSection("VISI", company.vision || "-");
        addSection("MISI", company.mission || "-");

        // PAGE 3: STRUKTUR ORGANISASI
        pdf.addPage();
        drawHeader("02 · STRUKTUR ORGANISASI");
        let orgTableStartY = 30;
        const orgEl = document.getElementById("orgChartCapture");
        if (orgEl && window.html2canvas) {
            const c = await window.html2canvas(orgEl, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
            const img = c.toDataURL("image/jpeg", 0.9);
            const maxW = W - 24;
            const maxH = 128;
            let drawW = maxW;
            let drawH = (c.height * drawW) / c.width;
            if (drawH > maxH) {
                drawH = maxH;
                drawW = (c.width * drawH) / c.height;
            }
            pdf.addImage(img, "JPEG", (W - drawW) / 2, 28, drawW, drawH);
            orgTableStartY = 28 + drawH + 8;
        }
        const orgRows = buildOrgRowsForExcel(org).slice(1);
        pdf.autoTable({
            startY: orgTableStartY,
            margin: { left: 14, right: 14 },
            head: [["Level", "Unit", "Jabatan", "Nama Pejabat"]],
            body: orgRows.map(r => [r[0], r[2], r[3], r[4]]),
            headStyles: { fillColor: [15, 31, 61], fontSize: 8 },
            styles: { fontSize: 7.5, cellPadding: 2.2 }
        });

        // PAGE 4+: RIWAYAT PROJEK
        pdf.addPage();
        drawHeader("03 · RIWAYAT & PORTOFOLIO PROJEK");
        y = 30;
        if (!portfolio.length) {
            pdf.setFontSize(10);
            pdf.text(bi("Belum ada projek yang dipilih untuk ditampilkan pada portofolio Company Profile.", "No projects selected for Company Profile portfolio yet."), 14, y);
        } else {
            for (const p of portfolio) {
                if (y > H - 62) { pdf.addPage(); drawHeader("03 · RIWAYAT & PORTOFOLIO PROJEK"); y = 30; }
                pdf.setFillColor(244, 247, 251);
                pdf.roundedRect(14, y, W - 28, 42, 3, 3, "F");
                pdf.setDrawColor(185, 28, 44);
                pdf.line(14, y, 14, y + 42);
                pdf.setFontSize(11);
                pdf.setFont(undefined, "bold");
                pdf.setTextColor(15, 31, 61);
                pdf.text(`${p.project_name}${p.project_code ? " (" + p.project_code + ")" : ""}`, 19, y + 8);
                pdf.setFontSize(8.5);
                pdf.setFont(undefined, "normal");
                pdf.setTextColor(51, 65, 85);
                pdf.text(`Waktu: ${formatDate(p.start_date)} s/d ${formatDate(p.end_date)}  |  PIC: ${p.pic?.full_name || "-"}  |  Lokasi: ${p.location || "-"}`, 19, y + 15);
                pdf.text(`Pihak Terlibat: ${p.partner_parties || p.client_name || "-"}`, 19, y + 21, { maxWidth: W - 38 });
                const outLines = pdf.splitTextToSize(`Hasil Projek: ${p.project_outcome || p.notes || "-"}`, W - 38);
                pdf.text(outLines.slice(0, 3), 19, y + 27);
                y += 48;
                // Add up to 3 documentation photos inline
                const photos = (p.attachments || []).slice(0, 3);
                if (photos.length) {
                    let px = 14;
                    for (const ph of photos) {
                        const dataUrl = await loadImageAsDataURL(getPublicUrl("project-docs", ph.file_path));
                        if (dataUrl) {
                            if (y + 32 > H - 15) { pdf.addPage(); drawHeader("03 · DOKUMENTASI PROJEK"); y = 30; px = 14; }
                            try { pdf.addImage(dataUrl, "JPEG", px, y, 56, 32); px += 61; } catch {}
                        }
                    }
                    if (px > 14) y += 38;
                }
            }
        }

        // PAGE 4+: LAMPIRAN OTOMATIS DOKUMEN NIB (Berkas NPWP sengaja TIDAK disertakan)
        if (company.nib_doc_path) {
            try {
                const nibPages = await loadNibAttachmentPages(company);
                nibPages.forEach((pg, idx) => {
                    pdf.addPage();
                    const pageLabel = nibPages.length > 1 ? ` (HAL. ${idx + 1}/${nibPages.length})` : "";
                    drawHeader(`04 · LAMPIRAN DOKUMEN NIB${pageLabel}`);

                    const maxW = W - 28;
                    const maxH = H - 44;
                    const ratio = pg.width / Math.max(1, pg.height);
                    let drawW = maxW;
                    let drawH = drawW / ratio;
                    if (drawH > maxH) {
                        drawH = maxH;
                        drawW = drawH * ratio;
                    }
                    const drawX = (W - drawW) / 2;
                    const drawY = 26 + (maxH - drawH) / 2;
                    pdf.addImage(pg.dataUrl, "JPEG", drawX, drawY, drawW, drawH, undefined, "FAST");
                });
            } catch (nibErr) {
                console.warn("Lampiran NIB PDF gagal dimuat:", nibErr);
                showToast(bi("Lampiran NIB gagal disisipkan ke PDF: ", "Failed to embed NIB in PDF: ") + (nibErr.message || ""), "error");
            }
        }

        // Page numbers
        const totalPages = pdf.internal.getNumberOfPages();
        for (let i = 2; i <= totalPages; i++) {
            pdf.setPage(i);
            pdf.setFontSize(8);
            pdf.setTextColor(148, 163, 184);
            pdf.text(`PT Trimadara Karya Nusantara · Company Profile · Hal ${i} / ${totalPages}`, W / 2, H - 6, { align: "center" });
        }

        pdf.save(`company-profile-tkn-${todayISO()}.pdf`);
        showToast(bi("Company Profile PDF berhasil diunduh.", "Company Profile PDF downloaded."), "success");
    }

    async function exportCompanyProfileWord(company, portfolio, org) {
        const orgRows = buildOrgRowsForExcel(org);
        const { logo } = await getLogoDataUrls();
                const orgTableRows = orgRows.slice(1).map(r => `
            <tr><td>${escapeHTML(r[0])}</td><td>${escapeHTML(r[2])}</td><td>${escapeHTML(r[3])}</td><td>${escapeHTML(r[4])}</td></tr>
        `).join("");
        const portHTML = portfolio.length ? portfolio.map(p => `
            <div style="border-left:4px solid #b91c2c;padding:10px 14px;background:#f4f7fb;margin-bottom:14px;">
                <h3 style="margin:0 0 4px;color:#0f1f3d;">${escapeHTML(p.project_name)} ${p.project_code ? "(" + escapeHTML(p.project_code) + ")" : ""}</h3>
                <p style="margin:2px 0;font-size:10pt;"><b>Waktu Pengerjaan:</b> ${formatDate(p.start_date)} s/d ${formatDate(p.end_date)} | <b>PIC:</b> ${escapeHTML(p.pic?.full_name || "-")}</p>
                <p style="margin:2px 0;font-size:10pt;"><b>Lokasi:</b> ${escapeHTML(p.location || "-")} | <b>Pihak Terlibat:</b> ${escapeHTML(p.partner_parties || p.client_name || "-")}</p>
                <p style="margin:4px 0 0;font-size:10pt;"><b>Hasil Projek:</b> ${nl2brEscaped(p.project_outcome || p.notes || "-")}</p>
            </div>`).join("") : `<p>Belum ada projek yang dipilih untuk Company Profile.</p>`;
        showToast(bi("Menyusun Company Profile Word...", "Building Company Profile Word..."), "info");

        // Ambil halaman lampiran NIB saja (berkas NPWP sengaja TIDAK diikutsertakan)
        let nibPages = [];
        if (company.nib_doc_path) {
            try {
                nibPages = await loadNibAttachmentPages(company);
            } catch (nibErr) {
                console.warn("Lampiran NIB Word gagal dimuat:", nibErr);
                showToast(bi("Lampiran NIB gagal disisipkan ke Word: ", "Failed to embed NIB in Word: ") + (nibErr.message || ""), "error");
            }
        }
      
        // Use real .docx via docx.js if loaded, else styled Word-compatible .doc fallback
        if (window.docx && window.docx.Document && window.docx.Packer) {
            try {
                const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel, AlignmentType, ImageRun } = window.docx;
                const makeRow = (cells, header = false) => new TableRow({
                    children: cells.map(txt => new TableCell({
                        shading: header ? { fill: "0F1F3D" } : undefined,
                        children: [new Paragraph({ children: [new TextRun({ text: String(txt ?? "-"), bold: header, color: header ? "FFFFFF" : "1E293B", size: 19 })] })]
                    }))
                });
                const children = [
                    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 120 }, children: [new TextRun({ text: "COMPANY PROFILE", bold: true, size: 28, color: "B91C2C" })] }),
                    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: company.company_name || "PT Trimadara Karya Nusantara", bold: true, size: 40, color: "0F1F3D" })] }),
                    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 }, children: [new TextRun({ text: `${company.legal_entity || "Perseroan Terbatas"} • ${formatDate(todayISO())}`, size: 20, color: "64748B" })] }),
                    new Paragraph({ text: "1. Identitas Perusahaan", heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } }),
                    new Table({
                        width: { size: 100, type: WidthType.PERCENTAGE },
                        rows: [
                            makeRow(["Informasi", "Detail"], true),
                            makeRow(["Nama Perusahaan", company.company_name || "-"]),
                            makeRow(["Badan Hukum", company.legal_entity || "-"]),
                            makeRow(["NIB", company.nib || "-"]),
                            makeRow(["NPWP", company.npwp || "-"]),
                            makeRow(["Email / Telepon", `${company.email || "-"} / ${company.phone || "-"}`]),
                            makeRow(["Website", company.website || "-"]),
                            makeRow(["Alamat Kantor", company.address || "-"])
                        ]
                    }),
                    new Paragraph({ text: "2. Tentang Perusahaan, Visi & Misi", heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 100 } }),
                    new Paragraph({ children: [new TextRun({ text: "Deskripsi: ", bold: true }), new TextRun(company.description || "-")], spacing: { after: 100 } }),
                    new Paragraph({ children: [new TextRun({ text: "Visi: ", bold: true }), new TextRun(company.vision || "-")], spacing: { after: 100 } }),
                    new Paragraph({ children: [new TextRun({ text: "Misi: ", bold: true }), new TextRun(company.mission || "-")], spacing: { after: 200 } }),
                    new Paragraph({ text: "3. Struktur Organisasi", heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } }),
                    new Table({
                        width: { size: 100, type: WidthType.PERCENTAGE },
                        rows: [
                            makeRow(["Level", "Unit", "Jabatan", "Nama Pejabat"], true),
                            ...orgRows.slice(1).map(r => makeRow([r[0], r[2], r[3], r[4]]))
                        ]
                    }),
                    new Paragraph({ text: "4. Riwayat & Portofolio Projek", heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 120 } }),
                    ...(portfolio.length ? portfolio.flatMap(p => [
                        new Paragraph({ children: [new TextRun({ text: `${p.project_name} ${p.project_code ? "(" + p.project_code + ")" : ""}`, bold: true, size: 24, color: "B91C2C" })], spacing: { before: 140, after: 40 } }),
                        new Paragraph({ text: `Waktu: ${formatDate(p.start_date)} s/d ${formatDate(p.end_date)} | PIC: ${p.pic?.full_name || "-"} | Lokasi: ${p.location || "-"}` }),
                        new Paragraph({ text: `Pihak Terlibat: ${p.partner_parties || p.client_name || "-"}` }),
                        new Paragraph({ text: `Hasil Projek: ${p.project_outcome || p.notes || "-"}`, spacing: { after: 100 } })
                    ]) : [new Paragraph("Belum ada projek yang dipilih untuk Company Profile.")])
                ];

                if (nibPages.length && ImageRun) {
                    children.push(
                        new Paragraph({
                            text: "5. Lampiran Dokumen NIB",
                            heading: HeadingLevel.HEADING_1,
                            pageBreakBefore: true,
                            spacing: { after: 120 }
                        })
                    );
                    nibPages.forEach((pg, idx) => {
                        const maxW = 520;
                        const maxH = idx === 0 ? 630 : 720;
                        const ratio = pg.width / Math.max(1, pg.height);
                        let targetW = maxW;
                        let targetH = Math.round(targetW / ratio);
                        if (targetH > maxH) {
                            targetH = maxH;
                            targetW = Math.round(targetH * ratio);
                        }
                        if (idx > 0) {
                            children.push(new Paragraph({ pageBreakBefore: true, text: "" }));
                        }
                        children.push(
                            new Paragraph({
                                alignment: AlignmentType.CENTER,
                                spacing: { after: 80 },
                                children: [new TextRun({
                                    text: `${company.nib_doc_name || "Dokumen NIB"}${nibPages.length > 1 ? ` — Halaman ${idx + 1}/${nibPages.length}` : ""}`,
                                    italics: true,
                                    size: 18,
                                    color: "64748B"
                                })]
                            }),
                            new Paragraph({
                                alignment: AlignmentType.CENTER,
                                children: [new ImageRun({ data: pg.bytes, transformation: { width: targetW, height: targetH } })]
                            })
                        );
                    });
}
              
                const doc = new Document({ sections: [{ properties: {}, children }] });
                const blob = await Packer.toBlob(doc);
                downloadBlob(blob, `company-profile-tkn-${todayISO()}.docx`);
                showToast(bi("Company Profile Word (.docx) berhasil diunduh.", "Company Profile Word (.docx) downloaded."), "success");
                return;
            } catch (e) { console.warn("docx.js fallback:", e); }
        }

        // Fallback Word-compatible styled HTML (.doc)
        const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
        <head><meta charset="utf-8"><title>Company Profile</title>
        <style>body{font-family:Calibri,Arial,sans-serif;color:#1e293b;margin:28px;} table{border-collapse:collapse;width:100%;margin:10px 0;} th,td{border:1px solid #cbd5e1;padding:6px 9px;font-size:10pt;} th{background:#0f1f3d;color:#fff;} h2{color:#b91c2c;border-bottom:2px solid #b91c2c;padding-bottom:4px;}</style></head>
        <body>
            <div style="background:#0f1f3d;color:#fff;padding:26px;text-align:center;border-bottom:6px solid #b91c2c;">
                ${logo ? `<img src="${logo}" style="height:56px;background:#fff;padding:6px 12px;border-radius:8px;"><br>` : ""}
                <h1 style="margin:12px 0 4px;">${escapeHTML(company.company_name || "PT Trimadara Karya Nusantara")}</h1>
                <p style="margin:0;color:#fecdd3;">COMPANY PROFILE · ${formatDate(todayISO())}</p>
            </div>
            <h2>1. Identitas & Legalitas Perusahaan</h2>
            <table>
                <tr><th>Nama</th><td>${escapeHTML(company.company_name || "-")}</td><th>Badan Hukum</th><td>${escapeHTML(company.legal_entity || "-")}</td></tr>
                <tr><th>NIB</th><td>${escapeHTML(company.nib || "-")}</td><th>NPWP</th><td>${escapeHTML(company.npwp || "-")}</td></tr>
                <tr><th>Email</th><td>${escapeHTML(company.email || "-")}</td><th>Telepon</th><td>${escapeHTML(company.phone || "-")}</td></tr>
                <tr><th>Alamat</th><td colspan="3">${nl2brEscaped(company.address || "-")}</td></tr>
            </table>
            <h2>2. Deskripsi, Visi & Misi</h2>
            <p><b>Deskripsi:</b> ${nl2brEscaped(company.description || "-")}</p>
            <p><b>Visi:</b> ${nl2brEscaped(company.vision || "-")}</p>
            <p><b>Misi:</b> ${nl2brEscaped(company.mission || "-")}</p>
            <h2>3. Struktur Organisasi</h2>
            <table><thead><tr><th>Level</th><th>Unit</th><th>Jabatan</th><th>Nama Pejabat</th></tr></thead><tbody>${orgTableRows}</tbody></table>
                <h2>4. Riwayat & Portofolio Projek</h2>
            ${portHTML}${nibPages.length ? `
                <div style="page-break-before:always;"></div>
                <h2>5. Lampiran Dokumen NIB</h2>
                ${nibPages.map((pg, idx) => `
                    <div style="text-align:center;margin-bottom:14px;${idx > 0 ? "page-break-before:always;" : ""}">
                        <p style="font-size:9pt;color:#64748b;">${escapeHTML(company.nib_doc_name || "Dokumen NIB")}${nibPages.length > 1 ? ` — Halaman ${idx + 1}/${nibPages.length}` : ""}</p>
                        <img src="${pg.dataUrl}" style="max-width:100%;height:auto;border:1px solid #cbd5e1;" alt="Lampiran NIB">
                    </div>`).join("")}
            ` : ""}
        </body></html>`;
        downloadBlob(new Blob(["\ufeff", html], { type: "application/msword" }), `company-profile-tkn-${todayISO()}.doc`);
        showToast(bi("Company Profile Word (.doc) berhasil diunduh.", "Company Profile Word (.doc) downloaded."), "success");
    }

    async function renderCompanyProfile(container, profile, token) {
        renderLoading(container, t("nav.company"));
        const canEdit = canManageOperations(profile.role);
        const canManageLegalDocs = isSuperAdmin(profile.role);
        const canViewNpwpDoc = isManagementRole(profile.role);
        const [cpRes, empRes, projRes, attRes] = await Promise.allSettled([
            supabaseClient.from("company_profile").select("*").eq("id", 1).maybeSingle(),
            fetchMergedManpower(),
            supabaseClient.from("projects").select("*, pic:employees(full_name)").eq("status", "selesai").eq("show_in_company_profile", true).order("end_date", { ascending: false }),
            supabaseClient.from("project_attachments").select("*")
        ]);

        if (token !== state.activePageToken) return;
        const company = (cpRes.status === "fulfilled" && cpRes.value.data) || {
            company_name: "PT Trimadara Karya Nusantara",
            legal_entity: "Perseroan Terbatas (PT)"
        };
        const emps = empRes.status === "fulfilled" ? empRes.value : [];
        const allAtts = (attRes.status === "fulfilled" && !attRes.value.error) ? (attRes.value.data || []) : [];
        const portfolio = ((projRes.status === "fulfilled" && !projRes.value.error) ? (projRes.value.data || []) : [])
            .map(p => Object.assign({}, p, { attachments: allAtts.filter(a => a.project_id === p.id) }));
        const org = mapEmployeeToOrgChart(emps);
        const { logo } = await getLogoDataUrls();
        const legalDocsConfig = [
            {
                key: "nib",
                label: "NIB (Nomor Induk Berusaha)",
                number: company.nib || "—",
                path: company.nib_doc_path || "",
                name: company.nib_doc_name || "",
                type: company.nib_doc_type || "",
                canView: true,
                badgeText: bi("Otomatis masuk PDF & Word", "Auto-attached to PDF & Word"),
                badgeClass: "badge-green"
            },
            {
                key: "npwp",
                label: "NPWP Perusahaan",
                number: company.npwp || "—",
                path: company.npwp_doc_path || "",
                name: company.npwp_doc_name || "",
                type: company.npwp_doc_type || "",
                canView: canViewNpwpDoc,
                badgeText: bi("Tidak otomatis masuk PDF & Word", "Excluded from PDF & Word"),
                badgeClass: "badge-amber"
            }
        ];

        const legalDocsHTML = legalDocsConfig.map(doc => {
            const hasFile = Boolean(doc.path);
            const isPdf = isPdfLegalDoc(doc.path, doc.type);
            return `
                <div class="company-doc-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span class="company-doc-type">${escapeHTML(doc.label)}</span>
                        <span class="badge ${doc.badgeClass}" style="font-size:10px;">${escapeHTML(doc.badgeText)}</span>
                    </div>
                    <div class="company-doc-number">${escapeHTML(doc.number)}</div>
                    <div style="font-size:12px;color:var(--muted);">
                        ${hasFile
                            ? `<strong style="color:var(--text-strong);">${isPdf ? "PDF" : "JPG"}</strong> · ${escapeHTML(doc.name || "Berkas terunggah")}`
                            : bi("Belum ada berkas terunggah.", "No file uploaded yet.")}
                    </div>
                    ${hasFile ? `
                        <div class="cell-actions" style="margin-top:4px;">
                            ${doc.canView
                                ? `<button type="button" class="btn btn-navy btn-xs" data-view-legal="${doc.key}">${bi("Lihat / Unduh", "View / Download")}</button>`
                                : `<span class="badge badge-gray">${bi("Akses internal manajemen", "Management only")}</span>`}
                            ${canManageLegalDocs
                                ? `<button type="button" class="btn btn-danger btn-xs" data-del-legal="${doc.key}">${t("common.delete")}</button>`
                                : ""}
                        </div>` : ""}
                    ${canManageLegalDocs ? `
                        <div style="margin-top:8px;padding-top:10px;border-top:1px dashed var(--border);">
                            <input type="file" id="legalFile_${doc.key}" accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg" style="width:100%;font-size:11.5px;margin-bottom:6px;">
                            <button type="button" class="btn btn-primary btn-xs" data-upload-legal="${doc.key}" id="btnUploadLegal_${doc.key}">
                                ${hasFile ? bi("Ganti Berkas", "Replace File") : bi("Unggah Berkas", "Upload File")}
                            </button>
                            <div class="form-hint">${bi("Hanya PDF atau JPG (maks. 5 MB).", "PDF or JPG only (max 5 MB).")}</div>
                        </div>` : ""}
                </div>`;
        }).join("");

        container.innerHTML = `
            <div class="page-heading">
                <div>
                    <h2>${t("nav.company")}</h2>
                    <p>${bi("Identitas resmi, struktur organisasi interaktif, portofolio projek, dan ekspor dokumen profesional.", "Official identity, interactive org chart, project portfolio, and document export.")}</p>
                </div>
                <div class="form-actions" style="margin-top:0;">
                    <button type="button" class="btn btn-primary btn-sm" id="dlCpPdfBtn">PDF Company Profile</button>
                    <button type="button" class="btn btn-navy btn-sm" id="dlCpWordBtn">Word Company Profile</button>
                </div>
            </div>

            <div id="companyNotice" class="hidden"></div>

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Informasi Perusahaan", "Company Information")}</h3>
                    ${canEdit ? `<button type="button" class="btn btn-secondary btn-sm" id="toggleEditCompanyBtn">${bi("Edit Profil Perusahaan", "Edit Profile")}</button>` : ""}
                </div>
                <div class="kv-grid">
                    <div class="kv-item"><span>${bi("Nama Perusahaan", "Company Name")}</span><strong>${escapeHTML(company.company_name || "—")}</strong></div>
                    <div class="kv-item"><span>${bi("Bentuk Badan Hukum", "Legal Entity")}</span><strong>${escapeHTML(company.legal_entity || "—")}</strong></div>
                    <div class="kv-item"><span>NIB</span><strong>${escapeHTML(company.nib || "—")}</strong></div>
                    <div class="kv-item"><span>NPWP</span><strong>${escapeHTML(company.npwp || "—")}</strong></div>
                    <div class="kv-item"><span>${bi("Email Resmi", "Official Email")}</span><strong>${escapeHTML(company.email || "—")}</strong></div>
                    <div class="kv-item"><span>${bi("Telepon", "Phone")}</span><strong>${escapeHTML(company.phone || "—")}</strong></div>
                    <div class="kv-item"><span>Website</span><strong>${escapeHTML(company.website || "—")}</strong></div>
                    <div class="kv-item"><span>${bi("Terakhir Diperbarui", "Last Updated")}</span><strong>${formatDateTime(company.updated_at)}</strong></div>
                    <div class="kv-item full-width"><span>${bi("Alamat Kantor", "Office Address")}</span><p>${company.address ? nl2brEscaped(company.address) : "—"}</p></div>
                    <div class="kv-item full-width"><span>${bi("Deskripsi Perusahaan", "Company Description")}</span><p>${company.description ? nl2brEscaped(company.description) : "—"}</p></div>
                    <div class="kv-item full-width"><span>${bi("Visi", "Vision")}</span><p>${company.vision ? nl2brEscaped(company.vision) : "—"}</p></div>
                    <div class="kv-item full-width"><span>${bi("Misi", "Mission")}</span><p>${company.mission ? nl2brEscaped(company.mission) : "—"}</p></div>
                </div>
            </div>

            ${canEdit ? `
            <div class="form-panel hidden" id="companyFormPanel">
                <h4>${bi("Edit Company Profile", "Edit Company Profile")}</h4>
                <form id="companyForm">
                    <div class="form-grid">
                        <div class="form-group"><label>${bi("Nama Perusahaan *", "Company Name *")}</label><input type="text" id="cpName" value="${escapeHTML(company.company_name || "")}" required></div>
                        <div class="form-group"><label>${bi("Bentuk Badan Hukum", "Legal Entity")}</label><input type="text" id="cpLegal" value="${escapeHTML(company.legal_entity || "")}"></div>
                        <div class="form-group"><label>NIB</label><input type="text" id="cpNib" value="${escapeHTML(company.nib || "")}"></div>
                        <div class="form-group"><label>NPWP</label><input type="text" id="cpNpwp" value="${escapeHTML(company.npwp || "")}"></div>
                        <div class="form-group"><label>Email</label><input type="email" id="cpEmail" value="${escapeHTML(company.email || "")}"></div>
                        <div class="form-group"><label>${bi("Telepon", "Phone")}</label><input type="text" id="cpPhone" value="${escapeHTML(company.phone || "")}"></div>
                        <div class="form-group full-width"><label>Website</label><input type="text" id="cpWebsite" value="${escapeHTML(company.website || "")}"></div>
                        <div class="form-group full-width"><label>${bi("Alamat Kantor", "Office Address")}</label><textarea id="cpAddress">${escapeHTML(company.address || "")}</textarea></div>
                        <div class="form-group full-width"><label>${bi("Deskripsi Perusahaan", "Company Description")}</label><textarea id="cpDesc">${escapeHTML(company.description || "")}</textarea></div>
                        <div class="form-group full-width"><label>${bi("Visi", "Vision")}</label><textarea id="cpVision">${escapeHTML(company.vision || "")}</textarea></div>
                        <div class="form-group full-width"><label>${bi("Misi", "Mission")}</label><textarea id="cpMission">${escapeHTML(company.mission || "")}</textarea></div>
                        <div class="form-group full-width"><label>${bi("Catatan Struktur Organisasi", "Org Chart Notes")}</label><textarea id="cpOrg">${escapeHTML(company.org_structure_notes || "")}</textarea></div>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveCompanyBtn">${t("common.save")}</button>
                        <button type="button" class="btn btn-secondary" id="cancelCompanyBtn">${t("common.cancel")}</button>
                    </div>
                </form>
            </div>` : ""}

            <!-- LAMPIRAN DOKUMEN LEGAL (NIB & NPWP) -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Lampiran Dokumen Legal (NIB & NPWP)", "Legal Document Attachments (NIB & NPWP)")}</h3>
                </div>
                <p style="font-size:12.5px;color:var(--muted);margin-bottom:14px;">
                    ${bi("Format berkas yang diterima hanya PDF atau JPG/JPEG (maks. 5 MB). Saat Company Profile diunduh (PDF/Word), hanya dokumen NIB yang otomatis dilampirkan; dokumen NPWP tidak diikutsertakan.", "Only PDF or JPG/JPEG files (max 5 MB) are accepted. Only NIB is auto-attached to PDF/Word exports; NPWP is excluded.")}
                </p>
                <div class="company-docs-grid">${legalDocsHTML}</div>
            </div>

            <!-- BAGAN STRUKTUR ORGANISASI -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Bagan Struktur Organisasi", "Organizational Structure Chart")}</h3>
                    <div class="form-actions" style="margin-top:0;">
                        <button type="button" class="btn btn-secondary btn-sm" id="orgDlPdf">PDF</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="orgDlJpg">JPG</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="orgDlExcel">Excel</button>
                    </div>
                </div>
                <div class="org-chart-scroll">${renderOrgChartHTML(org, logo || "logo.png")}</div>
            </div>

            <!-- RIWAYAT PROJEK / PORTOFOLIO -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Riwayat Projek yang Pernah Dikerjakan", "Completed Project Portfolio")}</h3>
                    ${canEdit ? `<button type="button" class="btn btn-secondary btn-sm" id="goManagePortfolioBtn">${bi("Pilih Projek dari Arsip →", "Select from Archive →")}</button>` : ""}
                </div>
                ${portfolio.length ? `
                <div class="portfolio-grid">
                    ${portfolio.map(p => `
                        <div class="portfolio-card">
                            <div class="portfolio-card-header">
                                <h4>${escapeHTML(p.project_name)}</h4>
                                <span class="badge badge-green">${bi("Selesai", "Completed")}</span>
                                ${p.project_code ? `<span class="badge badge-gray">${escapeHTML(p.project_code)}</span>` : ""}
                            </div>
                            <div class="portfolio-card-body">
                                <div class="portfolio-meta-row"><span>${bi("Waktu", "Timeline")}</span><div>${formatDate(p.start_date)} s/d ${formatDate(p.end_date)}</div></div>
                                <div class="portfolio-meta-row"><span>PIC</span><div>${escapeHTML(p.pic?.full_name || "—")}</div></div>
                                <div class="portfolio-meta-row"><span>${bi("Lokasi", "Location")}</span><div>${escapeHTML(p.location || "—")}</div></div>
                                <div class="portfolio-meta-row"><span>${bi("Pihak Terlibat", "Partners")}</span><div>${escapeHTML(p.partner_parties || p.client_name || "—")}</div></div>
                                <div class="portfolio-meta-row"><span>${bi("Hasil Projek", "Outcome")}</span><div>${nl2brEscaped(p.project_outcome || p.notes || "—")}</div></div>
                                ${p.attachments.length ? `
                                <div class="portfolio-thumbs">
                                    ${p.attachments.map(a => `<img src="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" class="portfolio-thumb" data-lightbox="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" data-caption="${escapeHTML(p.project_name)}" alt="">`).join("")}
                                </div>` : `<div class="form-hint" style="margin-top:8px;">${bi("Belum ada foto dokumentasi terunggah.", "No documentation photos uploaded.")}</div>`}
                            </div>
                        </div>`).join("")}
                </div>` : `<div class="empty-state">${bi("Belum ada projek selesai yang ditandai tampil di Company Profile. Buka menu Management Project → Tabel Arsip Projek Selesai untuk memilihnya.", "No completed projects marked for Company Profile yet. Go to Project Management → Completed Projects Archive to select them.")}</div>`}
            </div>
        `;

        container.querySelectorAll("[data-lightbox]").forEach(img => {
            img.addEventListener("click", () => openLightbox(img.dataset.lightbox, img.dataset.caption));
        });
        document.getElementById("orgDlPdf")?.addEventListener("click", () => exportOrgChartImage("pdf"));
        document.getElementById("orgDlJpg")?.addEventListener("click", () => exportOrgChartImage("jpg"));
        document.getElementById("orgDlExcel")?.addEventListener("click", () => {
            if (downloadWorkbook(`struktur-organisasi-tkn-${todayISO()}.xlsx`, [{ name: "Struktur Organisasi", rows: buildOrgRowsForExcel(org) }])) {
                showToast(bi("Excel struktur organisasi diunduh.", "Org chart Excel downloaded."), "success");
            }
        });
        document.getElementById("dlCpPdfBtn")?.addEventListener("click", () => exportCompanyProfilePDF(company, portfolio, org));
        document.getElementById("dlCpWordBtn")?.addEventListener("click", () => exportCompanyProfileWord(company, portfolio, org));
        document.getElementById("goManagePortfolioBtn")?.addEventListener("click", () => openPage("project"));
        
      // Event Lihat / Unduh berkas NIB & NPWP
        container.querySelectorAll("[data-view-legal]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const key = btn.dataset.viewLegal;
                const path = key === "nib" ? company.nib_doc_path : company.npwp_doc_path;
                const mime = key === "nib" ? company.nib_doc_type : company.npwp_doc_type;
                const title = key === "nib" ? "Lampiran NIB" : "Lampiran NPWP";
                if (!path) return;
                const url = await getSignedUrl("company-docs", path, 3600);
                if (!url) {
                    showToast(bi("Gagal membuka berkas. Pastikan hak akses sesuai.", "Failed to open file."), "error");
                    return;
                }
                if (isPdfLegalDoc(path, mime)) window.open(url, "_blank", "noopener");
                else openLightbox(url, title);
            });
        });

        // Event Unggah berkas NIB & NPWP (khusus Super Admin, format PDF atau JPG saja)
        if (canManageLegalDocs) {
            container.querySelectorAll("[data-upload-legal]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const key = btn.dataset.uploadLegal;
                    const input = document.getElementById(`legalFile_${key}`);
                    const file = input?.files?.[0] || null;
                    const errMsg = validateCompanyLegalFile(file);
                    if (errMsg) {
                        showNotice("companyNotice", errMsg, "error");
                        return;
                    }

                    const extRaw = String(file.name.split(".").pop() || "").toLowerCase();
                    const ext = extRaw === "pdf" ? "pdf" : "jpg";
                    const contentType = ext === "pdf" ? "application/pdf" : "image/jpeg";
                    const newPath = `${key}/${key}_${Date.now()}.${ext}`;
                    const oldPath = key === "nib" ? company.nib_doc_path : company.npwp_doc_path;
                    const defaultBtnText = oldPath ? bi("Ganti Berkas", "Replace File") : bi("Unggah Berkas", "Upload File");

                    setButtonLoading(btn.id, true, bi("Mengunggah...", "Uploading..."), defaultBtnText);
                    showNotice("companyNotice", "");

                    try {
                        const { error: upErr } = await supabaseClient.storage
                            .from("company-docs")
                            .upload(newPath, file, { upsert: true, contentType });
                        if (upErr) throw upErr;

                        const dbPayload = key === "nib"
                            ? { nib_doc_path: newPath, nib_doc_name: file.name, nib_doc_type: contentType, updated_at: new Date().toISOString() }
                            : { npwp_doc_path: newPath, npwp_doc_name: file.name, npwp_doc_type: contentType, updated_at: new Date().toISOString() };

                        const { data: updatedRow, error: dbErr } = await supabaseClient
                            .from("company_profile")
                            .update(dbPayload)
                            .eq("id", 1)
                            .select("id")
                            .maybeSingle();
                        if (dbErr || !updatedRow) {
                            await supabaseClient.storage.from("company-docs").remove([newPath]);
                            throw dbErr || new Error(bi("Baris company_profile (id=1) tidak ditemukan atau akses UPDATE ditolak.", "company_profile row (id=1) not found or UPDATE blocked by RLS."));
                        }

                        if (oldPath && oldPath !== newPath) {
                            await supabaseClient.storage.from("company-docs").remove([oldPath]);
                        }

                        await logActivity("Company Profile", `Mengunggah lampiran ${key.toUpperCase()}: ${file.name}`);
                        await renderCompanyProfile(container, profile, token);
                        showNotice("companyNotice", bi(`Lampiran ${key.toUpperCase()} berhasil diunggah.`, `${key.toUpperCase()} attachment uploaded.`), "success");
                    } catch (err) {
                        setButtonLoading(btn.id, false, "...", defaultBtnText);
                        showNotice("companyNotice", err.message || bi("Gagal mengunggah berkas.", "Upload failed."), "error");
                    }
                });
            });

            // Event Hapus berkas NIB & NPWP (khusus Super Admin)
            container.querySelectorAll("[data-del-legal]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const key = btn.dataset.delLegal;
                    const oldPath = key === "nib" ? company.nib_doc_path : company.npwp_doc_path;
                    if (!oldPath) return;
                    if (!confirm(bi(`Hapus berkas lampiran ${key.toUpperCase()} ini?`, `Delete ${key.toUpperCase()} attachment?`))) return;

                    const clearPayload = key === "nib"
                        ? { nib_doc_path: null, nib_doc_name: null, nib_doc_type: null, updated_at: new Date().toISOString() }
                        : { npwp_doc_path: null, npwp_doc_name: null, npwp_doc_type: null, updated_at: new Date().toISOString() };

                    const { error: dbErr } = await supabaseClient.from("company_profile").update(clearPayload).eq("id", 1);
                    if (dbErr) {
                        showNotice("companyNotice", dbErr.message, "error");
                        return;
                    }
                    await supabaseClient.storage.from("company-docs").remove([oldPath]);
                    await logActivity("Company Profile", `Menghapus lampiran ${key.toUpperCase()}`);
                    await renderCompanyProfile(container, profile, token);
                    showNotice("companyNotice", bi(`Lampiran ${key.toUpperCase()} berhasil dihapus.`, `${key.toUpperCase()} attachment deleted.`), "success");
                });
            });
        }


        if (!canEdit) return;
        const formPanel = document.getElementById("companyFormPanel");
        document.getElementById("toggleEditCompanyBtn")?.addEventListener("click", () => {
            formPanel?.classList.toggle("hidden");
            if (!formPanel?.classList.contains("hidden")) formPanel.scrollIntoView({ behavior: "smooth" });
        });
        document.getElementById("cancelCompanyBtn")?.addEventListener("click", () => formPanel?.classList.add("hidden"));
        document.getElementById("companyForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("companyNotice", "");
            setButtonLoading("saveCompanyBtn", true, "...", t("common.save"));
            const payload = {
                company_name: document.getElementById("cpName").value.trim(),
                legal_entity: document.getElementById("cpLegal").value.trim() || null,
                nib: document.getElementById("cpNib").value.trim() || null,
                npwp: document.getElementById("cpNpwp").value.trim() || null,
                email: document.getElementById("cpEmail").value.trim() || null,
                phone: document.getElementById("cpPhone").value.trim() || null,
                website: document.getElementById("cpWebsite").value.trim() || null,
                address: document.getElementById("cpAddress").value.trim() || null,
                description: document.getElementById("cpDesc").value.trim() || null,
                vision: document.getElementById("cpVision").value.trim() || null,
                mission: document.getElementById("cpMission").value.trim() || null,
                org_structure_notes: document.getElementById("cpOrg").value.trim() || null
            };
            const { error: uErr } = await supabaseClient.from("company_profile").update(payload).eq("id", 1);
            setButtonLoading("saveCompanyBtn", false, "...", t("common.save"));
            if (uErr) { showNotice("companyNotice", uErr.message, "error"); return; }
            await logActivity("Company Profile", "Memperbarui profil perusahaan");
            await renderCompanyProfile(container, profile, token);
            showNotice("companyNotice", bi("Company Profile berhasil diperbarui.", "Company Profile updated."), "success");
        });
    }

    /* ==================================
       8. MODULE 3: MANAGEMENT MANPOWER
    ================================== */
    async function showEmployeeDetailModal(emp, onPlacementChanged = null) {
        const employeeId = emp.employee_id || emp.id || null;
        const userId = emp.user_id || null;
        const adminMode = isSuperAdmin(state.currentProfile?.role);

        const avatarSigned = emp.avatar_url ? await getSignedUrl("employee-docs", emp.avatar_url) : null;
        const docs = [
            { label: "KTP (Kartu Tanda Penduduk)", path: emp.ktp_path },
            { label: "KK", path: emp.kk_path },
            { label: "SIM (Surat Izin Mengemudi)", path: emp.sim_path },
            { label: bi("Ijazah Terakhir", "Latest Diploma"), path: emp.ijazah_path }
        ];
        const docsSigned = await Promise.all(
            docs.map(async d => Object.assign({}, d, {
                url: d.path ? await getSignedUrl("employee-docs", d.path) : null
            }))
        );

        const bpjsBadge = emp.bpjs_tk_status === "sudah"
            ? `<span class="badge badge-green">${bi("Sudah Diakomodir TKN", "Covered by TKN")}</span>`
            : `<span class="badge badge-red">${bi("Belum Diakomodir TKN", "Not Yet Covered")}</span>`;
        const healthBadge = emp.health_insurance_status === "tkn"
            ? `<span class="badge badge-green">${bi("Ditanggung TKN", "Covered by TKN")}</span>`
            : `<span class="badge badge-amber">${bi("Pribadi", "Personal")}</span>`;

        const hasStructuredEdu = Boolean(
            emp.last_education || emp.education_grad_year || emp.education_major || emp.education_institution
        );
        const instLabel = typeof getEducationInstitutionLabel === "function"
            ? getEducationInstitutionLabel(emp.last_education)
            : bi("Sekolah / Perguruan Tinggi", "Institution");
        const eduLines = [];
        if (emp.last_education) eduLines.push(`${bi("Jenjang", "Level")}: <strong>${escapeHTML(emp.last_education)}</strong>`);
        if (emp.education_grad_year) eduLines.push(`${bi("Tahun Lulus", "Graduation Year")}: <strong>${escapeHTML(emp.education_grad_year)}</strong>`);
        if (emp.education_major) eduLines.push(`${bi("Jurusan / Program Studi", "Major")}: <strong>${escapeHTML(emp.education_major)}</strong>`);
        if (emp.education_institution) eduLines.push(`${escapeHTML(instLabel)}: <strong>${escapeHTML(emp.education_institution)}</strong>`);

        const eduDisplayHTML = hasStructuredEdu
            ? `<div style="line-height:1.65;">${eduLines.join("<br>")}</div>`
            : (emp.education_history ? `<p>${nl2brEscaped(emp.education_history)}</p>` : "<p>—</p>");

        const html = `
            <div class="profile-hero">
                <div class="profile-photo-box">
                    ${avatarSigned ? `<img src="${escapeHTML(avatarSigned)}" alt="">` : escapeHTML((emp.full_name || "U").charAt(0).toUpperCase())}
                </div>
                <div>
                    <h3 style="margin-bottom:4px;color:var(--text-strong);">${escapeHTML(emp.full_name)}</h3>
                    <div style="font-size:12.5px;color:var(--muted);margin-bottom:8px;">${escapeHTML(emp.employee_code || "—")} · ${escapeHTML(emp.position || "—")} (${escapeHTML(emp.department || "—")})</div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        <span class="badge badge-blue">${escapeHTML(ROLE_NAMES[emp.active_role || emp.assigned_role] || emp.assigned_role)}</span>
                        <span class="badge badge-purple">${escapeHTML(getContractLabel(emp.contract_type))}</span>
                        <span class="badge ${EMP_STATUS_LABELS[emp.employment_status]?.badge || "badge-gray"}">${escapeHTML(bi(EMP_STATUS_LABELS[emp.employment_status]?.id, EMP_STATUS_LABELS[emp.employment_status]?.en))}</span>
                    </div>
                </div>
            </div>

            <div class="kv-grid" style="margin-bottom:18px;">
                <div class="kv-item"><span>Email</span><strong>${escapeHTML(emp.email || "—")}</strong></div>
                <div class="kv-item"><span>${bi("Telepon", "Phone")}</span><strong>${escapeHTML(emp.phone || "—")}</strong></div>
                <div class="kv-item"><span>${bi("Tanggal Bergabung", "Join Date")}</span><strong>${formatDate(emp.join_date)}</strong></div>
                <div class="kv-item"><span>${bi("Lama Bergabung", "Tenure")}</span><strong>${escapeHTML(calcTenure(emp.join_date))}</strong></div>
                <div class="kv-item"><span>${bi("Tempat / Tanggal Lahir", "Place / Date of Birth")}</span><strong>${escapeHTML(emp.birth_place || "—")}, ${formatDate(emp.birth_date)}${calcAgeYears(emp.birth_date) !== null && calcAgeYears(emp.birth_date) >= 0 ? ` (${escapeHTML(formatAgeLabel(emp.birth_date))})` : ""}</strong></div>
                <div class="kv-item"><span>${bi("Agama", "Religion")}</span><strong>${escapeHTML(emp.religion || "—")}</strong></div>
                <div class="kv-item"><span>${bi("Jenis Kelamin", "Gender")}</span><strong>${escapeHTML(normalizeGender(emp.gender) || "—")}</strong></div>
                <div class="kv-item full-width"><span>${bi("Alamat Domisili", "Address")}</span><p>${emp.address ? nl2brEscaped(emp.address) : "—"}</p></div>
                <div class="kv-item full-width"><span>${bi("Pendidikan Terakhir", "Latest Education")}</span>${eduDisplayHTML}</div>
                <div class="kv-item"><span>${bi("Jaminan Ketenagakerjaan (BPJS TK)", "Employment Social Security")}</span><div>${bpjsBadge} ${emp.bpjs_tk_no ? `<span class="cell-sub">${escapeHTML(emp.bpjs_tk_no)}</span>` : ""}</div></div>
                <div class="kv-item"><span>${bi("Jaminan Kesehatan", "Health Insurance")}</span><div>${healthBadge} ${emp.health_insurance_no ? `<span class="cell-sub">${escapeHTML(emp.health_insurance_no)}</span>` : ""}</div></div>
                <div id="empDetailLegacyPlacement" style="grid-column:1 / -1;">${renderPlacementDetailKV(emp)}</div>
            </div>

            <div style="margin-bottom:18px;">
                <h4 style="margin-bottom:10px;color:var(--text-strong);">${bi("Riwayat Penempatan", "Placement History")}</h4>
                <div id="empDetailPlacementWrap"><div class="empty-state" style="padding:12px;">${t("common.loading")}</div></div>
            </div>

            <div style="margin-bottom:18px;">
                <h4 style="margin-bottom:10px;color:var(--text-strong);">${bi("Pengalaman Kerja", "Work Experience")}</h4>
                <div id="empDetailWorkExpWrap"><div class="empty-state" style="padding:12px;">${t("common.loading")}</div></div>
            </div>

            <h4 style="margin-bottom:10px;color:var(--text-strong);">${bi("Berkas Lampiran Pribadi", "Personal Documents")}</h4>
            <div class="docs-grid">
                ${docsSigned.map(d => {
                    const isImg = d.path && /\.(jpg|jpeg|png|webp|gif)$/i.test(d.path);
                    return `<div class="doc-card">
                        <div class="doc-card-title">${escapeHTML(d.label)}</div>
                        <div class="doc-preview-thumb">${d.url ? (isImg ? `<img src="${escapeHTML(d.url)}" alt="">` : "PDF Document") : bi("Belum Diunggah", "Not Uploaded")}</div>
                        ${d.url ? `<a href="${escapeHTML(d.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-xs">${bi("Lihat / Unduh", "View / Download")}</a>` : `<span class="badge badge-gray">${bi("Kosong", "Empty")}</span>`}
                    </div>`;
                }).join("")}
            </div>
        `;

        openModal(
            bi("Detail Profil & Berkas Karyawan", "Employee Profile & Documents"),
            html,
            `<button type="button" class="btn btn-secondary btn-sm" id="closeEmpModal">${t("common.close")}</button>`,
            "lg"
        );
        document.getElementById("closeEmpModal")?.addEventListener("click", closeModal);

        const placementWrap = document.getElementById("empDetailPlacementWrap");
        const workExpWrap = document.getElementById("empDetailWorkExpWrap");

        const reopenSelf = async () => {
            try {
                if (typeof onPlacementChanged === "function") {
                    await onPlacementChanged();
                } else if (state.currentPage === "manpower") {
                    openPage("manpower");
                }
                const latestList = await fetchMergedManpower();
                const updatedEmp = latestList.find(x => (x.employee_id || x.id) === employeeId) || emp;
                await showEmployeeDetailModal(updatedEmp, onPlacementChanged);
            } catch {
                await showEmployeeDetailModal(emp, onPlacementChanged);
            }
        };

        const loadPlacement = async () => {
            if (!placementWrap) return;
            if (!employeeId) {
                placementWrap.innerHTML = `<div class="empty-state" style="padding:12px;">${bi("Data penempatan belum tertaut ke ID manpower.", "Placement record not linked to a manpower ID.")}</div>`;
                return;
            }
            if (typeof renderPlacementHistoryBlock !== "function") {
                placementWrap.innerHTML = `<div class="inline-notice info">${bi("Helper riwayat penempatan belum dipasang di file 07.", "Placement history helper is not installed yet.")}</div>`;
                return;
            }
            try {
                await renderPlacementHistoryBlock(placementWrap, {
                    employeeId,
                    employeeName: emp.full_name || "",
                    allowManage: adminMode,
                    onChanged: reopenSelf,
                    onModalCancel: () => showEmployeeDetailModal(emp, onPlacementChanged)
                });
                const legacyBox = document.getElementById("empDetailLegacyPlacement");
                if (legacyBox && placementWrap.querySelector(".history-card")) {
                    legacyBox.classList.add("hidden");
                }
            } catch (err) {
                placementWrap.innerHTML = `<div class="inline-notice error">${escapeHTML(err.message || bi("Gagal memuat riwayat penempatan.", "Failed to load placement history."))}</div>`;
            }
        };

        const loadWorkExp = async () => {
            if (!workExpWrap) return;
            if (!userId && !employeeId) {
                workExpWrap.innerHTML = `<div class="empty-state" style="padding:12px;">${bi("Belum ada riwayat pengalaman kerja.", "No work experience recorded.")}</div>`;
                return;
            }
            if (typeof renderWorkExperiencesBlock !== "function") {
                workExpWrap.innerHTML = `<div class="inline-notice info">${bi("Helper pengalaman kerja belum dipasang di file 07.", "Work experience helper is not installed yet.")}</div>`;
                return;
            }
            try {
                await renderWorkExperiencesBlock(workExpWrap, {
                    userId,
                    employeeId,
                    canEdit: false,
                    onChanged: () => showEmployeeDetailModal(emp, onPlacementChanged)
                });
            } catch (err) {
                workExpWrap.innerHTML = `<div class="inline-notice error">${escapeHTML(err.message || bi("Gagal memuat pengalaman kerja.", "Failed to load work experience."))}</div>`;
            }
        };

        await Promise.all([loadPlacement(), loadWorkExp()]);
    }

    const MANPOWER_MONTHS = [
        { val: 1, id: "Januari", en: "January" },
        { val: 2, id: "Februari", en: "February" },
        { val: 3, id: "Maret", en: "March" },
        { val: 4, id: "April", en: "April" },
        { val: 5, id: "Mei", en: "May" },
        { val: 6, id: "Juni", en: "June" },
        { val: 7, id: "Juli", en: "July" },
        { val: 8, id: "Agustus", en: "August" },
        { val: 9, id: "September", en: "September" },
        { val: 10, id: "Oktober", en: "October" },
        { val: 11, id: "November", en: "November" },
        { val: 12, id: "Desember", en: "December" }
    ];

    const MANPOWER_RECAP_CATEGORIES = [
        { value: "employment_status", id: "a. Rekap Berdasarkan Status Kepegawaian", en: "a. By Employment Status", colId: "Status Kepegawaian", colEn: "Employment Status" },
        { value: "position", id: "b. Rekap Berdasarkan Jabatan", en: "b. By Position", colId: "Jabatan", colEn: "Position" },
        { value: "department", id: "c. Rekap Berdasarkan Divisi/Unit", en: "c. By Division/Unit", colId: "Divisi / Unit", colEn: "Division / Unit" },
        { value: "contract_type", id: "d. Rekap Berdasarkan Status Kontrak", en: "d. By Contract Type", colId: "Status Kontrak (UU)", colEn: "Contract Type" },
        { value: "role", id: "e. Rekap Berdasarkan Role Akun", en: "e. By Account Role", colId: "Role Akun", colEn: "Account Role" },
        { value: "insurance", id: "f. Rekap Berdasarkan Status TK dan Kes", en: "f. By BPJS TK & Health Status", colId: "Status Jaminan TK & Kes", colEn: "BPJS TK & Health Status" },
        { value: "gender", id: "g. Rekap Berdasarkan Jenis Kelamin", en: "g. By Gender", colId: "Jenis Kelamin", colEn: "Gender" },
        { value: "education", id: "h. Rekap Berdasarkan Pendidikan Terakhir", en: "h. By Latest Education", colId: "Pendidikan Terakhir", colEn: "Latest Education" },
        { value: "tenure", id: "i. Rekap Berdasarkan Lama Bergabung", en: "i. By Tenure", colId: "Lama Bergabung", colEn: "Tenure" },
        { value: "age", id: "j. Rekap Berdasarkan Usia", en: "j. By Age", colId: "Rentang Usia", colEn: "Age Group" }
    ];

    function normalizeGender(val) {
        const s = String(val || "").trim().toLowerCase();
        if (["laki-laki", "laki laki", "l", "male", "pria"].includes(s)) return "Laki-laki";
        if (["perempuan", "p", "female", "wanita"].includes(s)) return "Perempuan";
        return "";
    }

    function getDaysInMonth(year, month1To12) {
        return new Date(Number(year), Number(month1To12), 0).getDate();
    }

    function parseIsoDateParts(isoStr) {
        const fallback = todayISO();
        const raw = /^\d{4}-\d{2}-\d{2}/.test(String(isoStr || "")) ? String(isoStr).slice(0, 10) : fallback;
        const [y, m, d] = raw.split("-").map(Number);
        if (!y || !m || !d) {
            const [fy, fm, fd] = fallback.split("-").map(Number);
            return { year: fy, month: fm, day: fd };
        }
        return { year: y, month: m, day: d };
    }

    function buildIsoFromParts(year, month, day) {
        const y = Number(year);
        const m = Number(month);
        const maxD = getDaysInMonth(y, m);
        const d = Math.min(Math.max(1, Number(day)), maxD);
        return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }

    function getTenureMonths(joinDate) {
        if (!joinDate) return null;
        const s = String(joinDate).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
        const start = new Date(s + "T00:00:00");
        if (Number.isNaN(start.getTime())) return null;
        const now = new Date();
        let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
        if (now.getDate() < start.getDate()) months -= 1;
        return months;
    }

    function getTenureBucket(joinDate) {
        const months = getTenureMonths(joinDate);
        if (months === null) return "Belum Diisi";
        if (months < 0) return "Belum Dimulai";
        if (months < 3) return "< 3 Bulan";
        if (months < 6) return "3 – < 6 Bulan";
        if (months < 12) return "6 – < 12 Bulan";
        if (months < 24) return "1 – < 2 Tahun";
        if (months < 60) return "2 – < 5 Tahun";
        return "≥ 5 Tahun";
    }

    function calcAgeYears(birthDate) {
        if (!birthDate) return null;
        const s = String(birthDate).trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
        const [y, m, d] = s.split("-").map(Number);
        const dob = new Date(y, m - 1, d);
        if (Number.isNaN(dob.getTime()) || dob.getFullYear() !== y || dob.getMonth() !== m - 1 || dob.getDate() !== d) {
            return null;
        }
        const now = new Date();
        let age = now.getFullYear() - y;
        const monthDiff = now.getMonth() - (m - 1);
        if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d)) age -= 1;
        return age;
    }

    function formatAgeLabel(birthDate) {
        const age = calcAgeYears(birthDate);
        if (age === null) return "—";
        if (age < 0) return bi("Tidak Valid", "Invalid");
        return `${age} ${bi("Tahun", age === 1 ? "Year" : "Years")}`;
    }

    function getAgeBucket(birthDate) {
        const age = calcAgeYears(birthDate);
        if (age === null) return "Belum Diisi";
        if (age < 0) return "Tanggal Tidak Valid";
        if (age < 20) return "< 20 Tahun";
        if (age <= 25) return "20 – 25 Tahun";
        if (age <= 30) return "26 – 30 Tahun";
        if (age <= 35) return "31 – 35 Tahun";
        if (age <= 40) return "36 – 40 Tahun";
        if (age <= 45) return "41 – 45 Tahun";
        if (age <= 50) return "46 – 50 Tahun";
        if (age <= 55) return "51 – 55 Tahun";
        return "> 55 Tahun";
    }
  
    function extractLastEducation(emp) {
        const raw = String(emp?.last_education || emp?.education_history || "").trim();
        if (!raw) return "Belum Diisi";
        if (/\b(s[\s.-]*3|doktor|ph\.?d)\b/i.test(raw)) return "S3 / Doktor";
        if (/\b(s[\s.-]*2|magister|master|mba|m\.?\s*(pd|kom|si|m|h|t|e|sc|ba|eng|hum|sos|ak|ed|kes|psi|sn|tr|farm|stat|kn))\b/i.test(raw)) return "S2 / Magister";
        if (/\b(d[\s.-]*4|sarjana\s+terapan|s\.?\s*tr)\b/i.test(raw)) return "D4 / Sarjana Terapan";
        if (/\b(s[\s.-]*1|sarjana|bachelor|s\.?\s*(pd|kom|e|h|t|si|psi|sos|ak|ked|ip|pi|farm|kep|gz|hum|sn|tr|ag|pt))\b/i.test(raw)) return "S1 / Sarjana";
        if (/\b(d[\s.-]*3|diploma\s*(3|iii)|a\.?\s*md)\b/i.test(raw)) return "D3 / Diploma III";
        if (/\b(d[\s.-]*2|diploma\s*(2|ii))\b/i.test(raw)) return "D2 / Diploma II";
        if (/\b(d[\s.-]*1|diploma\s*(1|i))\b/i.test(raw)) return "D1 / Diploma I";
        if (/\b(smk|sma|ma|slta|paket\s*c|sederajat)\b/i.test(raw)) return "SMA / SMK / Sederajat";
        if (/\b(smp|mts|sltp|paket\s*b)\b/i.test(raw)) return "SMP / Sederajat";
        if (/\b(sd|mi|paket\s*a)\b/i.test(raw)) return "SD / Sederajat";
        return "Lainnya";
    }

    function formatPct(count, total) {
        if (!total) return "0%";
        return `${((count / total) * 100).toFixed(1).replace(/\.0$/, "")}%`;
    }

    function buildManpowerRecap(list, categoryKey) {
        const total = list.length;
        const meta = MANPOWER_RECAP_CATEGORIES.find(c => c.value === categoryKey) || MANPOWER_RECAP_CATEGORIES[0];
        const rows = [];
        let extraNote = "";

        const pushDynamicGroups = (getter, emptyLabel, badgeClass = "badge-blue") => {
            const map = new Map();
            list.forEach(r => {
                const raw = String(getter(r) || "").trim();
                const display = raw || emptyLabel;
                const key = display.toLowerCase();
                if (!map.has(key)) map.set(key, { label: display, count: 0, isEmpty: !raw });
                map.get(key).count += 1;
            });
            const items = Array.from(map.values()).sort((a, b) => {
                if (a.isEmpty !== b.isEmpty) return a.isEmpty ? 1 : -1;
                if (b.count !== a.count) return b.count - a.count;
                return a.label.localeCompare(b.label, "id");
            });
            items.forEach(it => rows.push({
                label: it.label,
                count: it.count,
                pct: formatPct(it.count, total),
                badge: it.isEmpty ? "badge-gray" : badgeClass
            }));
        };

        if (meta.value === "employment_status") {
            ["aktif", "nonaktif", "cuti", "resign"].forEach(k => {
                const st = EMP_STATUS_LABELS[k];
                const cnt = list.filter(r => r.employment_status === k).length;
                rows.push({ label: bi(st.id, st.en), count: cnt, pct: formatPct(cnt, total), badge: st.badge });
            });
            const otherCnt = list.filter(r => !["aktif", "nonaktif", "cuti", "resign"].includes(r.employment_status)).length;
            if (otherCnt > 0) rows.push({ label: bi("Lainnya", "Others"), count: otherCnt, pct: formatPct(otherCnt, total), badge: "badge-gray" });
        } else if (meta.value === "position") {
            pushDynamicGroups(r => r.position, bi("Belum Diisi", "Unassigned"), "badge-blue");
        } else if (meta.value === "department") {
            pushDynamicGroups(r => r.department || r.org_division || r.org_unit, bi("Belum Diisi", "Unassigned"), "badge-purple");
        } else if (meta.value === "contract_type") {
            const known = new Set(CONTRACT_TYPES.map(c => c.value));
            CONTRACT_TYPES.forEach(c => {
                const cnt = list.filter(r => (r.contract_type || "PKWTT") === c.value).length;
                rows.push({ label: bi(c.id, c.en), count: cnt, pct: formatPct(cnt, total), badge: "badge-purple" });
            });
            const extras = new Map();
            list.forEach(r => {
                const v = r.contract_type || "PKWTT";
                if (!known.has(v)) extras.set(v, (extras.get(v) || 0) + 1);
            });
            extras.forEach((cnt, lbl) => rows.push({ label: lbl, count: cnt, pct: formatPct(cnt, total), badge: "badge-gray" }));
        } else if (meta.value === "role") {
            Object.entries(ROLE_NAMES).forEach(([roleKey, roleLabel]) => {
                const cnt = list.filter(r => (r.active_role || r.assigned_role || "karyawan") === roleKey).length;
                rows.push({ label: roleLabel, count: cnt, pct: formatPct(cnt, total), badge: "badge-blue" });
            });
        } else if (meta.value === "insurance") {
            const tkSudah = list.filter(r => r.bpjs_tk_status === "sudah").length;
            const tkBelum = total - tkSudah;
            const kesTkn = list.filter(r => r.health_insurance_status === "tkn").length;
            const kesPrib = total - kesTkn;

            const combos = [
                { label: bi("TK: Sudah (TKN) & Kes: Ditanggung TKN", "TK: Covered & Health: Covered"), match: r => r.bpjs_tk_status === "sudah" && r.health_insurance_status === "tkn", badge: "badge-green" },
                { label: bi("TK: Sudah (TKN) & Kes: Pribadi", "TK: Covered & Health: Personal"), match: r => r.bpjs_tk_status === "sudah" && r.health_insurance_status !== "tkn", badge: "badge-blue" },
                { label: bi("TK: Belum & Kes: Ditanggung TKN", "TK: Not Covered & Health: Covered"), match: r => r.bpjs_tk_status !== "sudah" && r.health_insurance_status === "tkn", badge: "badge-amber" },
                { label: bi("TK: Belum & Kes: Pribadi", "TK: Not Covered & Health: Personal"), match: r => r.bpjs_tk_status !== "sudah" && r.health_insurance_status !== "tkn", badge: "badge-gray" }
            ];
            combos.forEach(cb => {
                const cnt = list.filter(cb.match).length;
                rows.push({ label: cb.label, count: cnt, pct: formatPct(cnt, total), badge: cb.badge });
            });
            extraNote = bi(
                `Ringkasan terpisah — BPJS Ketenagakerjaan: ${tkSudah} Sudah (TKN), ${tkBelum} Belum | Jaminan Kesehatan: ${kesTkn} Ditanggung TKN, ${kesPrib} Pribadi.`,
                `Separate totals — BPJS TK: ${tkSudah} Covered, ${tkBelum} Not Covered | Health: ${kesTkn} Covered by TKN, ${kesPrib} Personal.`
            );
        } else if (meta.value === "gender") {
            const cL = list.filter(r => normalizeGender(r.gender) === "Laki-laki").length;
            const cP = list.filter(r => normalizeGender(r.gender) === "Perempuan").length;
            const cU = total - cL - cP;
            rows.push({ label: "Laki-laki", count: cL, pct: formatPct(cL, total), badge: "badge-blue" });
            rows.push({ label: "Perempuan", count: cP, pct: formatPct(cP, total), badge: "badge-purple" });
            if (cU > 0) rows.push({ label: bi("Belum Diisi", "Not Specified"), count: cU, pct: formatPct(cU, total), badge: "badge-gray" });
            extraNote = cU > 0
                ? bi(`Terdapat ${cU} data lama yang belum memiliki isian jenis kelamin. Silakan klik Edit pada daftar manpower untuk melengkapinya.`, `${cU} legacy records have no gender set yet. Click Edit to update.`)
                : "";
        } else if (meta.value === "education") {
            const order = [
                "S3 / Doktor", "S2 / Magister", "D4 / Sarjana Terapan", "S1 / Sarjana",
                "D3 / Diploma III", "D2 / Diploma II", "D1 / Diploma I",
                "SMA / SMK / Sederajat", "SMP / Sederajat", "SD / Sederajat", "Lainnya", "Belum Diisi"
            ];
            const counts = new Map();
            list.forEach(r => {
                const lvl = extractLastEducation(r);
                counts.set(lvl, (counts.get(lvl) || 0) + 1);
            });
            order.forEach(lvl => {
                const cnt = counts.get(lvl) || 0;
                if (cnt > 0 || ["S1 / Sarjana", "D3 / Diploma III", "SMA / SMK / Sederajat"].includes(lvl)) {
                    rows.push({ label: lvl, count: cnt, pct: formatPct(cnt, total), badge: lvl === "Belum Diisi" ? "badge-gray" : "badge-blue" });
                }
            });
            extraNote = bi(
                "Jenjang diekstrak otomatis dari kolom Riwayat Pendidikan Terakhir pada menu Profil Saya masing-masing karyawan.",
                "Levels are extracted automatically from each employee's Education History in My Profile."
            );
        } else if (meta.value === "tenure") {
            const order = [
                { key: "Belum Dimulai", badge: "badge-gray", optional: true },
                { key: "< 3 Bulan", badge: "badge-amber", optional: false },
                { key: "3 – < 6 Bulan", badge: "badge-amber", optional: false },
                { key: "6 – < 12 Bulan", badge: "badge-blue", optional: false },
                { key: "1 – < 2 Tahun", badge: "badge-blue", optional: false },
                { key: "2 – < 5 Tahun", badge: "badge-green", optional: false },
                { key: "≥ 5 Tahun", badge: "badge-green", optional: false },
                { key: "Belum Diisi", badge: "badge-gray", optional: true }
            ];
            order.forEach(b => {
                const cnt = list.filter(r => getTenureBucket(r.join_date) === b.key).length;
                if (!b.optional || cnt > 0) {
                    rows.push({ label: b.key, count: cnt, pct: formatPct(cnt, total), badge: b.badge });
                }
            });
        } else if (meta.value === "age") {
            const order = [
                { key: "< 20 Tahun", badge: "badge-amber", optional: false },
                { key: "20 – 25 Tahun", badge: "badge-blue", optional: false },
                { key: "26 – 30 Tahun", badge: "badge-blue", optional: false },
                { key: "31 – 35 Tahun", badge: "badge-green", optional: false },
                { key: "36 – 40 Tahun", badge: "badge-green", optional: false },
                { key: "41 – 45 Tahun", badge: "badge-purple", optional: false },
                { key: "46 – 50 Tahun", badge: "badge-purple", optional: false },
                { key: "51 – 55 Tahun", badge: "badge-amber", optional: false },
                { key: "> 55 Tahun", badge: "badge-red", optional: false },
                { key: "Tanggal Tidak Valid", badge: "badge-red", optional: true },
                { key: "Belum Diisi", badge: "badge-gray", optional: true }
            ];
            order.forEach(b => {
                const cnt = list.filter(r => getAgeBucket(r.birth_date) === b.key).length;
                if (!b.optional || cnt > 0) {
                    rows.push({ label: b.key, count: cnt, pct: formatPct(cnt, total), badge: b.badge });
                }
            });

            const validAges = [];
            let missingAge = 0;
            let invalidAge = 0;
            list.forEach(r => {
                const age = calcAgeYears(r.birth_date);
                if (age === null) missingAge += 1;
                else if (age < 0) invalidAge += 1;
                else validAges.push(age);
            });

            const notes = [];
            if (validAges.length > 0) {
                const avgAge = (validAges.reduce((s, a) => s + a, 0) / validAges.length).toFixed(1).replace(/\.0$/, "");
                const minAge = Math.min(...validAges);
                const maxAge = Math.max(...validAges);
                notes.push(bi(
                    `Rata-rata usia: ${avgAge} tahun (termuda: ${minAge} thn, tertua: ${maxAge} thn; dihitung dari ${validAges.length} data tanggal lahir valid).`,
                    `Average age: ${avgAge} years (youngest: ${minAge}, oldest: ${maxAge}; from ${validAges.length} valid birth dates).`
                ));
            }
            if (missingAge > 0) {
                notes.push(bi(
                    `Terdapat ${missingAge} data yang belum memiliki tanggal lahir (diisi melalui menu Profil Saya masing-masing karyawan).`,
                    `${missingAge} records have no birth date yet (updated via each employee's My Profile).`
                ));
            }
            if (invalidAge > 0) {
                notes.push(bi(
                    `Periksa ${invalidAge} data dengan tanggal lahir melebihi tanggal hari ini.`,
                    `Check ${invalidAge} records with future birth dates.`
                ));
            }
            extraNote = notes.join(" ");
        }

        return {
            key: meta.value,
            title: bi(meta.id, meta.en),
            colHeader: bi(meta.colId, meta.colEn),
            total,
            rows,
            extraNote
        };
    }

    function getManpowerExportColumns() {
        return [
            { key: "no", group: "Identitas & Kontak", label: "No.", defaultOn: true, compact: true, getValue: (_r, i) => String(i + 1) },
            { key: "employee_code", group: "Identitas & Kontak", label: "Kode Pegawai", defaultOn: true, compact: true, getValue: r => r.employee_code || "—" },
            { key: "full_name", group: "Identitas & Kontak", label: "Nama Lengkap", defaultOn: true, compact: true, getValue: r => r.full_name || "—" },
            { key: "gender", group: "Identitas & Kontak", label: "Jenis Kelamin", defaultOn: true, compact: true, getValue: r => normalizeGender(r.gender) || "—" },
            { key: "email", group: "Identitas & Kontak", label: "Email", defaultOn: true, compact: false, getValue: r => r.email || "—" },
            { key: "phone", group: "Identitas & Kontak", label: "No. Telepon / WA", defaultOn: true, compact: false, getValue: r => r.phone ? String(r.phone) : "—" },

            { key: "position", group: "Kepegawaian & Organisasi", label: "Jabatan", defaultOn: true, compact: true, getValue: r => r.position || "—" },
            { key: "department", group: "Kepegawaian & Organisasi", label: "Divisi / Unit", defaultOn: true, compact: true, getValue: r => r.department || r.org_division || "—" },
            { key: "join_date", group: "Kepegawaian & Organisasi", label: "Mulai Bergabung", defaultOn: true, compact: true, getValue: r => r.join_date ? formatDate(r.join_date) : "—" },
            { key: "tenure", group: "Kepegawaian & Organisasi", label: "Lama Bergabung", defaultOn: true, compact: true, getValue: r => calcTenure(r.join_date) },
            { key: "contract_type", group: "Kepegawaian & Organisasi", label: "Status Kontrak (UU)", defaultOn: true, compact: true, getValue: r => getContractLabel(r.contract_type) },
            { key: "employment_status", group: "Kepegawaian & Organisasi", label: "Status Kepegawaian", defaultOn: true, compact: true, getValue: r => bi(EMP_STATUS_LABELS[r.employment_status]?.id || r.employment_status || "—", EMP_STATUS_LABELS[r.employment_status]?.en || r.employment_status || "—") },
            { key: "role", group: "Kepegawaian & Organisasi", label: "Role Akun", defaultOn: false, compact: false, getValue: r => ROLE_NAMES[r.active_role || r.assigned_role] || r.assigned_role || "—" },

            { key: "bpjs_tk_status", group: "Jaminan Sosial", label: "Status BPJS TK", defaultOn: true, compact: false, getValue: r => r.bpjs_tk_status === "sudah" ? "Sudah Diakomodir TKN" : "Belum Diakomodir TKN" },
            { key: "bpjs_tk_no", group: "Jaminan Sosial", label: "No. BPJS TK", defaultOn: false, compact: false, getValue: r => r.bpjs_tk_no ? String(r.bpjs_tk_no) : "—" },
            { key: "health_insurance_status", group: "Jaminan Sosial", label: "Jaminan Kesehatan", defaultOn: true, compact: false, getValue: r => r.health_insurance_status === "tkn" ? "Ditanggung TKN" : "Pribadi" },
            { key: "health_insurance_no", group: "Jaminan Sosial", label: "No. BPJS Kes / Asuransi", defaultOn: false, compact: false, getValue: r => r.health_insurance_no ? String(r.health_insurance_no) : "—" },

            { key: "last_education", group: "Biodata & Dokumen", label: "Pendidikan Terakhir", defaultOn: true, compact: false, getValue: r => extractLastEducation(r) },
            { key: "education_history", group: "Biodata & Dokumen", label: "Riwayat Pendidikan Lengkap", defaultOn: false, compact: false, getValue: r => r.education_history || "—" },
            { key: "birth_info", group: "Biodata & Dokumen", label: "Tempat / Tanggal Lahir", defaultOn: false, compact: false, getValue: r => (r.birth_place || r.birth_date) ? `${r.birth_place || "—"}, ${r.birth_date ? formatDate(r.birth_date) : "—"}` : "—" },
            { key: "age", group: "Biodata & Dokumen", label: "Usia", defaultOn: false, compact: false, getValue: r => formatAgeLabel(r.birth_date) },
            { key: "religion", group: "Biodata & Dokumen", label: "Agama", defaultOn: false, compact: false, getValue: r => r.religion || "—" },
            { key: "address", group: "Biodata & Dokumen", label: "Alamat Domisili", defaultOn: false, compact: false, getValue: r => r.address || "—" },
            { key: "docs_status", group: "Biodata & Dokumen", label: "Kelengkapan Berkas", defaultOn: false, compact: false, getValue: r => {
                const items = [
                    r.ktp_path ? "KTP" : null,
                    r.kk_path ? "KK" : null,
                    r.sim_path ? "SIM" : null,
                    r.ijazah_path ? "Ijazah" : null
                ].filter(Boolean);
                return items.length ? `${items.length}/4 (${items.join(", ")})` : "0/4 (Belum Ada)";
            }}
        ];
    }

    async function exportManpowerPDF(rowsData, selectedCols, options, profile) {
        if (!window.jspdf?.jsPDF) {
            showToast(bi("Library jsPDF belum termuat.", "jsPDF library not loaded."), "error");
            return;
        }
        if (!rowsData.length) {
            showToast(bi("Tidak ada data manpower untuk diunduh.", "No manpower data to export."), "error");
            return;
        }

        showToast(bi("Menyusun laporan PDF manpower...", "Generating manpower PDF report..."), "info");
        const { jsPDF } = window.jspdf;
        const { logo } = await getLogoDataUrls();
        const orientation = options.orientation === "auto"
            ? (selectedCols.length > 6 ? "landscape" : "portrait")
            : options.orientation;

        const pdf = new jsPDF({ orientation, unit: "mm", format: "a4" });
        const W = pdf.internal.pageSize.getWidth();
        const H = pdf.internal.pageSize.getHeight();
        const marginX = 12;
        const reportTitle = (options.title || "LAPORAN DATA MANPOWER").trim().toUpperCase();
        const printedAt = formatDateTime(new Date().toISOString());
        const printedBy = getDisplayName(profile);

        // Header Kop Resmi Halaman 1
        pdf.setFillColor(15, 31, 61);
        pdf.rect(0, 0, W, 30, "F");
        pdf.setFillColor(185, 28, 44);
        pdf.rect(0, 30, W, 2.5, "F");

        let textStartX = marginX;
        if (logo) {
            try {
                const sz = await getImageNaturalSize(logo);
                const boxW = 38, boxH = 18;
                pdf.setFillColor(255, 255, 255);
                pdf.roundedRect(marginX, 6, boxW, boxH, 2.2, 2.2, "F");
                const ratio = sz.width / Math.max(1, sz.height);
                let lw = boxW - 5, lh = lw / ratio;
                if (lh > boxH - 4) { lh = boxH - 4; lw = lh * ratio; }
                pdf.addImage(logo, "PNG", marginX + (boxW - lw) / 2, 6 + (boxH - lh) / 2, lw, lh, undefined, "FAST");
                textStartX = marginX + boxW + 6;
            } catch {}
        }

        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.setFontSize(13.5);
        pdf.text(reportTitle, textStartX, 13.5, { maxWidth: W - textStartX - 72 });
        pdf.setFont(undefined, "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(226, 232, 240);
        pdf.text("PT TRIMADARA KARYA NUSANTARA · Business Management System", textStartX, 20.5);

        pdf.setFontSize(7.8);
        pdf.setTextColor(203, 213, 225);
        pdf.text(`${bi("Dicetak", "Printed")}: ${printedAt}`, W - marginX, 11.5, { align: "right" });
        pdf.text(`${bi("Oleh", "By")}: ${printedBy}`, W - marginX, 16.5, { align: "right" });
        pdf.text(`${bi("Cakupan", "Scope")}: ${options.scopeLabel}`, W - marginX, 21.5, { align: "right" });

        // KPI Summary Cards
        const total = rowsData.length;
        const cAktif = rowsData.filter(r => r.employment_status === "aktif").length;
        const cCuti = rowsData.filter(r => r.employment_status === "cuti").length;
        const cNon = rowsData.filter(r => r.employment_status === "nonaktif" || r.employment_status === "resign").length;
        const cL = rowsData.filter(r => normalizeGender(r.gender) === "Laki-laki").length;
        const cP = rowsData.filter(r => normalizeGender(r.gender) === "Perempuan").length;

        const cards = [
            { lbl: "TOTAL MANPOWER", val: `${total} Orang`, sub: options.scopeLabel, color: [185, 28, 44] },
            { lbl: "KARYAWAN AKTIF", val: `${cAktif} Orang`, sub: `${formatPct(cAktif, total)} dari total`, color: [21, 128, 61] },
            { lbl: "CUTI / NONAKTIF / RESIGN", val: `${cCuti} / ${cNon}`, sub: `${formatPct(cCuti + cNon, total)} dari total`, color: [217, 119, 6] },
            { lbl: "KOMPOSISI GENDER", val: `${cL} L · ${cP} P`, sub: `${total - cL - cP > 0 ? `${total - cL - cP} belum diisi` : "Data lengkap"}`, color: [29, 78, 216] }
        ];
        const gap = 4;
        const cardW = (W - marginX * 2 - gap * 3) / 4;
        const cardY = 37;
        cards.forEach((cd, idx) => {
            const x = marginX + idx * (cardW + gap);
            pdf.setFillColor(244, 247, 251);
            pdf.setDrawColor(219, 227, 238);
            pdf.roundedRect(x, cardY, cardW, 17, 1.8, 1.8, "FD");
            pdf.setFillColor(cd.color[0], cd.color[1], cd.color[2]);
            pdf.rect(x, cardY, cardW, 1.6, "F");
            pdf.setTextColor(100, 116, 139);
            pdf.setFontSize(6.4);
            pdf.setFont(undefined, "bold");
            pdf.text(cd.lbl, x + 3, cardY + 5.5);
            pdf.setTextColor(15, 23, 42);
            pdf.setFontSize(10.5);
            pdf.text(cd.val, x + 3, cardY + 11.2);
            pdf.setFontSize(6.5);
            pdf.setFont(undefined, "normal");
            pdf.setTextColor(100, 116, 139);
            pdf.text(cd.sub, x + 3, cardY + 14.9, { maxWidth: cardW - 6 });
        });

        // Judul Seksi Tabel Utama
        pdf.setTextColor(15, 31, 61);
        pdf.setFont(undefined, "bold");
        pdf.setFontSize(9.5);
        pdf.text(`I. DAFTAR DATA MANPOWER (${selectedCols.length} KOLOM TERPILIH)`, marginX, 60.5);

        const bodyFontSize = selectedCols.length <= 6 ? 8.5 : selectedCols.length <= 10 ? 7.4 : selectedCols.length <= 14 ? 6.5 : 5.7;
        const headFontSize = selectedCols.length <= 6 ? 8.5 : selectedCols.length <= 10 ? 7.5 : 6.4;

        const drawRunningHeader = () => {
            pdf.setFillColor(15, 31, 61);
            pdf.rect(0, 0, W, 11, "F");
            pdf.setFillColor(185, 28, 44);
            pdf.rect(0, 11, W, 1.2, "F");
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(7.5);
            pdf.setFont(undefined, "bold");
            pdf.text(`PT TRIMADARA KARYA NUSANTARA — ${reportTitle}`, marginX, 7.2);
            pdf.setFont(undefined, "normal");
            pdf.text(printedAt, W - marginX, 7.2, { align: "right" });
        };

        pdf.autoTable({
            startY: 63,
            margin: { top: 17, left: marginX, right: marginX, bottom: 14 },
            head: [selectedCols.map(c => c.label)],
            body: rowsData.map((r, i) => selectedCols.map(c => c.getValue(r, i))),
            theme: "grid",
            showHead: "everyPage",
            headStyles: {
                fillColor: [185, 28, 44],
                textColor: 255,
                fontSize: headFontSize,
                fontStyle: "bold",
                halign: "center",
                valign: "middle",
                cellPadding: 2.2
            },
            styles: {
                fontSize: bodyFontSize,
                textColor: [30, 41, 59],
                lineColor: [226, 232, 240],
                lineWidth: 0.2,
                cellPadding: selectedCols.length > 12 ? 1.6 : 2.1,
                valign: "middle",
                overflow: "linebreak"
            },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: selectedCols[0]?.key === "no" ? { 0: { halign: "center", cellWidth: 9 } } : {},
            didDrawPage: (data) => {
                if (data.pageNumber > 1) drawRunningHeader();
            }
        });

        let curY = (pdf.lastAutoTable?.finalY || 65) + 10;

        // Opsional: Tabel Rekap Statistik (kategori aktif / semua 10 kategori)
        const recapKeys = options.recapMode === "all"
            ? MANPOWER_RECAP_CATEGORIES.map(c => c.value)
            : (options.recapMode === "active" ? [options.activeRecapKey || "employment_status"] : []);

        if (recapKeys.length) {
            if (curY > H - 45) { pdf.addPage(); drawRunningHeader(); curY = 18; }
            pdf.setTextColor(15, 31, 61);
            pdf.setFont(undefined, "bold");
            pdf.setFontSize(9.5);
            pdf.text("II. RINGKASAN REKAP STATISTIK MANPOWER", marginX, curY);
            curY += 4;

            for (const rKey of recapKeys) {
                const rc = buildManpowerRecap(rowsData, rKey);
                if (curY > H - 38) { pdf.addPage(); drawRunningHeader(); curY = 18; }
                pdf.setFontSize(8.2);
                pdf.setFont(undefined, "bold");
                pdf.setTextColor(185, 28, 44);
                pdf.text(rc.title, marginX, curY + 4);
                pdf.autoTable({
                    startY: curY + 6,
                    margin: { top: 17, left: marginX, right: marginX, bottom: 14 },
                    head: [[rc.colHeader, bi("Jumlah", "Count"), bi("Persentase", "Percentage")]],
                    body: [
                        ...rc.rows.map(rw => [rw.label, String(rw.count), rw.pct]),
                        ["TOTAL", String(rc.total), "100%"]
                    ],
                    theme: "grid",
                    headStyles: { fillColor: [15, 31, 61], textColor: 255, fontSize: 7.8, cellPadding: 2 },
                    styles: { fontSize: 7.6, textColor: [30, 41, 59], lineColor: [226, 232, 240], cellPadding: 1.8 },
                    columnStyles: { 1: { halign: "center", cellWidth: 26 }, 2: { halign: "center", cellWidth: 28 } },
                    didParseCell: (data) => {
                        if (data.section === "body" && data.row.index === rc.rows.length) {
                            data.cell.styles.fontStyle = "bold";
                            data.cell.styles.fillColor = [241, 245, 249];
                        }
                    },
                    didDrawPage: (data) => {
                        if (data.pageNumber > 1 && curY > 18) drawRunningHeader();
                    }
                });
                curY = pdf.lastAutoTable.finalY + 5;
                if (rc.extraNote) {
                    pdf.setFontSize(6.8);
                    pdf.setFont(undefined, "italic");
                    pdf.setTextColor(100, 116, 139);
                    const lines = pdf.splitTextToSize(rc.extraNote, W - marginX * 2);
                    pdf.text(lines, marginX, curY);
                    curY += lines.length * 3.4 + 3;
                }
            }      
        }
      
        // Blok Tanda Tangan
        if (curY > H - 36) { pdf.addPage(); drawRunningHeader(); curY = 22; }
        curY += 6;
        pdf.setTextColor(30, 41, 59);
        pdf.setFontSize(8.2);
        pdf.setFont(undefined, "normal");
        pdf.text(`${bi("Dicetak oleh", "Prepared by")},`, marginX + 18, curY, { align: "center" });
        pdf.text(`${bi("Mengetahui", "Acknowledged by")},`, W - marginX - 30, curY, { align: "center" });
        pdf.setFont(undefined, "bold");
        pdf.text(printedBy, marginX + 18, curY + 18, { align: "center" });
        pdf.text("Direktur / Manajemen", W - marginX - 30, curY + 18, { align: "center" });
        pdf.setFont(undefined, "normal");
        pdf.setFontSize(7.2);
        pdf.setTextColor(100, 116, 139);
        pdf.text("Super Admin · PT Trimadara Karya Nusantara", marginX + 18, curY + 22, { align: "center" });
        pdf.text("PT Trimadara Karya Nusantara", W - marginX - 30, curY + 22, { align: "center" });

        // Footer Nomor Halaman
        const totalPages = pdf.internal.getNumberOfPages();
        for (let p = 1; p <= totalPages; p++) {
            pdf.setPage(p);
            pdf.setDrawColor(226, 232, 240);
            pdf.line(marginX, H - 10, W - marginX, H - 10);
            pdf.setFontSize(7.2);
            pdf.setTextColor(100, 116, 139);
            pdf.text("PT Trimadara Karya Nusantara · Dokumen Internal Perusahaan", marginX, H - 5.5);
            pdf.text(`${bi("Halaman", "Page")} ${p} / ${totalPages}`, W - marginX, H - 5.5, { align: "right" });
        }

        pdf.save(`laporan-manpower-tkn-${todayISO()}.pdf`);
        await logActivity("Manpower", `Mengunduh Laporan Manpower PDF (${rowsData.length} data, ${selectedCols.length} kolom)`);
        showToast(bi("Laporan PDF Manpower berhasil diunduh.", "Manpower PDF report downloaded."), "success");
    }

    async function exportManpowerExcel(rowsData, selectedCols, options, profile) {
        if (!window.XLSX) {
            showToast(bi("Library Excel (SheetJS) gagal dimuat.", "Excel library failed to load."), "error");
            return;
        }
        if (!rowsData.length) {
            showToast(bi("Tidak ada data manpower untuk diunduh.", "No manpower data to export."), "error");
            return;
        }

        const wb = window.XLSX.utils.book_new();
        const reportTitle = (options.title || "LAPORAN DATA MANPOWER").trim().toUpperCase();
        const printedAt = formatDateTime(new Date().toISOString());
        const printedBy = getDisplayName(profile);
        const lastColIdx = Math.max(0, selectedCols.length - 1);

        const total = rowsData.length;
        const cAktif = rowsData.filter(r => r.employment_status === "aktif").length;
        const cCuti = rowsData.filter(r => r.employment_status === "cuti").length;
        const cNon = rowsData.filter(r => r.employment_status === "nonaktif").length;
        const cResign = rowsData.filter(r => r.employment_status === "resign").length;
        const cL = rowsData.filter(r => normalizeGender(r.gender) === "Laki-laki").length;
        const cP = rowsData.filter(r => normalizeGender(r.gender) === "Perempuan").length;

        const sheet1Rows = [
            ["PT TRIMADARA KARYA NUSANTARA"],
            [reportTitle],
            [`Dicetak: ${printedAt} | Oleh: ${printedBy} | Cakupan: ${options.scopeLabel}`],
            [],
            [`Total: ${total}`, `Aktif: ${cAktif}`, `Cuti: ${cCuti}`, `Nonaktif: ${cNon}`, `Resign: ${cResign}`, `Laki-laki: ${cL}`, `Perempuan: ${cP}`],
            [],
            selectedCols.map(c => c.label),
            ...rowsData.map((r, i) => selectedCols.map(c => String(c.getValue(r, i) ?? "—"))),
            [],
            ["Dicetak oleh:", printedBy],
            ["Mengetahui:", "Direktur / Manajemen — PT Trimadara Karya Nusantara"]
        ];

        const ws1 = window.XLSX.utils.aoa_to_sheet(sheet1Rows);
        const headerRowIdx = 6;
        const lastDataRowIdx = headerRowIdx + rowsData.length;

        ws1["!merges"] = lastColIdx > 0 ? [
            { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
            { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
            { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } }
        ] : [];

        ws1["!autofilter"] = {
            ref: window.XLSX.utils.encode_range({
                s: { r: headerRowIdx, c: 0 },
                e: { r: lastDataRowIdx, c: lastColIdx }
            })
        };

        ws1["!cols"] = selectedCols.map((col, ci) => {
            let maxLen = String(col.label).length;
            for (let ri = headerRowIdx + 1; ri <= lastDataRowIdx; ri++) {
                maxLen = Math.max(maxLen, String(sheet1Rows[ri]?.[ci] || "").length);
            }
            return { wch: Math.min(48, Math.max(col.key === "no" ? 6 : 12, maxLen + 3)) };
        });

        ws1["!rows"] = [
            { hpt: 24 }, { hpt: 20 }, { hpt: 17 }, { hpt: 8 },
            { hpt: 19 }, { hpt: 8 }, { hpt: 22 }
        ];

        window.XLSX.utils.book_append_sheet(wb, ws1, "Data Manpower");

        // Sheet 2: Rekap Statistik
        const recapKeys = options.recapMode === "all"
            ? MANPOWER_RECAP_CATEGORIES.map(c => c.value)
            : (options.recapMode === "active" ? [options.activeRecapKey || "employment_status"] : []);

        if (recapKeys.length) {
            const s2 = [
                ["PT TRIMADARA KARYA NUSANTARA — REKAP STATISTIK MANPOWER"],
                [`Cakupan: ${options.scopeLabel} | Dicetak: ${printedAt} | Total Data: ${total}`],
                []
            ];
            recapKeys.forEach(k => {
                const rc = buildManpowerRecap(rowsData, k);
                s2.push([rc.title]);
                s2.push([rc.colHeader, "Jumlah", "Persentase"]);
                rc.rows.forEach(rw => s2.push([rw.label, rw.count, rw.pct]));
                s2.push(["TOTAL", rc.total, "100%"]);
                if (rc.extraNote) s2.push([`Catatan: ${rc.extraNote}`]);
                s2.push([]);
            });
            const ws2 = window.XLSX.utils.aoa_to_sheet(s2);
            ws2["!merges"] = [
                { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
                { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } }
            ];
            ws2["!cols"] = [{ wch: 44 }, { wch: 14 }, { wch: 14 }];
            window.XLSX.utils.book_append_sheet(wb, ws2, "Rekap Statistik");
        }

        window.XLSX.writeFile(wb, `laporan-manpower-tkn-${todayISO()}.xlsx`);
        await logActivity("Manpower", `Mengunduh Laporan Manpower Excel (${rowsData.length} data, ${selectedCols.length} kolom)`);
        showToast(bi("Laporan Excel (.xlsx) Manpower berhasil diunduh.", "Manpower Excel report downloaded."), "success");
    }          

    function openManpowerExportModal(allList, filteredList, activeRecapKey, profile) {
        const cols = getManpowerExportColumns();
        const groups = [...new Set(cols.map(c => c.group))];

        const bodyHTML = `
            <div class="form-grid" style="margin-bottom:14px;">
                <div class="form-group">
                    <label for="mpExpTitle">${bi("Judul Laporan", "Report Title")}</label>
                    <input type="text" id="mpExpTitle" value="Laporan Data Manpower">
                </div>
                <div class="form-group">
                    <label for="mpExpScope">${bi("Cakupan Data", "Data Scope")}</label>
                    <select id="mpExpScope">
                        <option value="all">${bi(`Semua Data Manpower (${allList.length} orang)`, `All Manpower (${allList.length} people)`)}</option>
                        <option value="filtered">${bi(`Sesuai Filter/Pencarian Saat Ini (${filteredList.length} orang)`, `Current Filtered List (${filteredList.length} people)`)}</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="mpExpRecapMode">${bi("Lampiran Tabel Rekap Statistik", "Include Recap Statistics")}</label>
                    <select id="mpExpRecapMode">
                        <option value="all">${bi("Sertakan Semua 10 Kategori Rekap (a–j)", "Include All 10 Recap Categories (a–j)")}</option>
                        <option value="active">${bi("Hanya Kategori Rekap Aktif Saat Ini", "Active Recap Category Only")}</option>
                        <option value="none">${bi("Jangan Sertakan Rekap", "Do Not Include Recap")}</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="mpExpOrientation">${bi("Orientasi Halaman PDF", "PDF Page Orientation")}</label>
                    <select id="mpExpOrientation">
                        <option value="auto">${bi("Otomatis (Disarankan)", "Auto (Recommended)")}</option>
                        <option value="landscape">Landscape (Mendatar)</option>
                        <option value="portrait">Portrait (Tegak)</option>
                    </select>
                </div>
            </div>

            <div class="export-preset-bar">
                <strong style="font-size:13px;color:var(--text-strong);">${bi("Pilih Data / Kolom yang Akan Diunduh", "Select Columns to Export")}</strong>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge badge-blue" id="mpExpCountBadge">0 kolom dipilih</span>
                    <button type="button" class="btn btn-secondary btn-xs" id="mpExpSelectAll">${bi("Pilih Semua", "Select All")}</button>
                    <button type="button" class="btn btn-secondary btn-xs" id="mpExpPresetCompact">${bi("Ringkas", "Compact")}</button>
                    <button type="button" class="btn btn-secondary btn-xs" id="mpExpClearAll">${bi("Kosongkan", "Clear")}</button>
                </div>
            </div>

            <div id="mpExpColsWrap">
                ${groups.map(grp => `
                    <div class="export-group-block">
                        <div class="export-group-title">${escapeHTML(grp)}</div>
                        <div class="export-checklist-grid">
                            ${cols.filter(c => c.group === grp).map(c => `
                                <label class="export-check-item">
                                    <input type="checkbox" value="${escapeHTML(c.key)}" data-mp-col ${c.defaultOn ? "checked" : ""}>
                                    <span>${escapeHTML(c.label)}</span>
                                </label>
                            `).join("")}
                        </div>
                    </div>
                `).join("")}
            </div>
        `;

        const footerHTML = `
            <button type="button" class="btn btn-secondary btn-sm" id="mpExpClose">${t("common.close")}</button>
            <button type="button" class="btn btn-navy btn-sm" id="mpExpDoExcel">${bi("Download Excel (.xlsx)", "Download Excel (.xlsx)")}</button>
            <button type="button" class="btn btn-primary btn-sm" id="mpExpDoPdf">${bi("Download PDF", "Download PDF")}</button>
        `;

        openModal(bi("Download Laporan Manpower (PDF / Excel)", "Export Manpower Report (PDF / Excel)"), bodyHTML, footerHTML, "lg");

        const updateCount = () => {
            const cnt = document.querySelectorAll("[data-mp-col]:checked").length;
            const badge = document.getElementById("mpExpCountBadge");
            if (badge) badge.textContent = bi(`${cnt} kolom dipilih`, `${cnt} columns selected`);
        };
        updateCount();

        document.getElementById("mpExpColsWrap")?.addEventListener("change", updateCount);
        document.getElementById("mpExpSelectAll")?.addEventListener("click", () => {
            document.querySelectorAll("[data-mp-col]").forEach(cb => { cb.checked = true; });
            updateCount();
        });
        document.getElementById("mpExpClearAll")?.addEventListener("click", () => {
            document.querySelectorAll("[data-mp-col]").forEach(cb => { cb.checked = false; });
            updateCount();
        });
        document.getElementById("mpExpPresetCompact")?.addEventListener("click", () => {
            const compactKeys = new Set(cols.filter(c => c.compact).map(c => c.key));
            document.querySelectorAll("[data-mp-col]").forEach(cb => { cb.checked = compactKeys.has(cb.value); });
            updateCount();
        });
        document.getElementById("mpExpClose")?.addEventListener("click", closeModal);

        const collectExportPayload = () => {
            const pickedKeys = new Set(Array.from(document.querySelectorAll("[data-mp-col]:checked")).map(cb => cb.value));
            const selectedCols = cols.filter(c => pickedKeys.has(c.key));
            if (!selectedCols.length) {
                showToast(bi("Pilih minimal 1 kolom data terlebih dahulu.", "Select at least 1 column first."), "error");
                return null;
            }
            const scope = document.getElementById("mpExpScope")?.value || "all";
            const rowsData = scope === "filtered" ? filteredList : allList;
            if (!rowsData.length) {
                showToast(bi("Tidak ada data pada cakupan yang dipilih.", "No data in selected scope."), "error");
                return null;
            }
            return {
                rowsData,
                selectedCols,
                options: {
                    title: document.getElementById("mpExpTitle")?.value || "Laporan Data Manpower",
                    scopeLabel: scope === "filtered" ? bi(`Data Terfilter (${rowsData.length} orang)`, `Filtered (${rowsData.length})`) : bi(`Seluruh Manpower (${rowsData.length} orang)`, `All Manpower (${rowsData.length})`),
                    recapMode: document.getElementById("mpExpRecapMode")?.value || "all",
                    orientation: document.getElementById("mpExpOrientation")?.value || "auto",
                    activeRecapKey
                }
            };
        };

        document.getElementById("mpExpDoPdf")?.addEventListener("click", async () => {
            const payload = collectExportPayload();
            if (!payload) return;
            closeModal();
            await exportManpowerPDF(payload.rowsData, payload.selectedCols, payload.options, profile);
        });

        document.getElementById("mpExpDoExcel")?.addEventListener("click", async () => {
            const payload = collectExportPayload();
            if (!payload) return;
            closeModal();
            await exportManpowerExcel(payload.rowsData, payload.selectedCols, payload.options, profile);
        });
}

    function getManpowerRecapColors(categoryKey, rows) {
        const palette = [
            "#b91c2c", "#0f1f3d", "#2563eb", "#16a34a", "#d97706",
            "#7c3aed", "#0d9488", "#db2777", "#0284c7", "#4f46e5",
            "#ea580c", "#059669"
        ];
        const statusColorMap = {
            "aktif": "#16a34a",
            "active": "#16a34a",
            "nonaktif": "#dc2626",
            "inactive": "#dc2626",
            "cuti": "#d97706",
            "on leave": "#d97706",
            "resign": "#64748b",
            "resigned": "#64748b"
        };
        const tenureColorMap = {
            "belum dimulai": "#94a3b8",
            "< 3 bulan": "#f59e0b",
            "3 – < 6 bulan": "#d97706",
            "6 – < 12 bulan": "#0284c7",
            "1 – < 2 tahun": "#2563eb",
            "2 – < 5 tahun": "#16a34a",
            "≥ 5 tahun": "#0f766e",
            "belum diisi": "#64748b"
        };
        const ageColorMap = {
            "< 20 tahun": "#f59e0b",
            "20 – 25 tahun": "#0284c7",
            "26 – 30 tahun": "#2563eb",
            "31 – 35 tahun": "#16a34a",
            "36 – 40 tahun": "#0f766e",
            "41 – 45 tahun": "#7c3aed",
            "46 – 50 tahun": "#4f46e5",
            "51 – 55 tahun": "#ea580c",
            "> 55 tahun": "#dc2626",
            "tanggal tidak valid": "#b91c2c",
            "belum diisi": "#94a3b8"
        };
        const badgeColorMap = {
            "badge-green": "#16a34a",
            "badge-red": "#dc2626",
            "badge-amber": "#d97706",
            "badge-blue": "#2563eb",
            "badge-purple": "#7c3aed",
            "badge-gray": "#64748b"
        };

        return rows.map((row, idx) => {
            const lbl = String(row.label || "").trim().toLowerCase();
            if (["belum diisi", "unassigned", "not specified"].includes(lbl)) {
                return "#94a3b8";
            }
            if (categoryKey === "employment_status" && statusColorMap[lbl]) {
                return statusColorMap[lbl];
            }
            if (categoryKey === "gender") {
                if (lbl === "laki-laki") return "#2563eb";
                if (lbl === "perempuan") return "#db2777";
                return "#94a3b8";
            }
            if (categoryKey === "insurance" && badgeColorMap[row.badge]) {
                return badgeColorMap[row.badge];
            }
            if (categoryKey === "tenure" && tenureColorMap[lbl]) {
                return tenureColorMap[lbl];
            }
            if (categoryKey === "age" && ageColorMap[lbl]) {
                return ageColorMap[lbl];
            }
            return palette[idx % palette.length];

        });
    }

    function shortenRecapLabel(label, maxLen = 22) {
        const text = String(label || "").trim();
        return text.length > maxLen ? text.slice(0, maxLen - 1) + "…" : text;
    }

    function replaceManpowerChart(prevChart, canvasId, config) {
        if (prevChart) {
            try { prevChart.destroy(); } catch {}
            state.charts = state.charts.filter(c => c !== prevChart);
        }
        const canvas = document.getElementById(canvasId);
        if (canvas && window.Chart && typeof window.Chart.getChart === "function") {
            const existing = window.Chart.getChart(canvas);
            if (existing) {
                try { existing.destroy(); } catch {}
                state.charts = state.charts.filter(c => c !== existing);
            }
        }
        return registerChart(canvasId, config);
    }

  const PLACEMENT_MONTHS = [
    { val: 1, id: "Januari", en: "January" },
    { val: 2, id: "Februari", en: "February" },
    { val: 3, id: "Maret", en: "March" },
    { val: 4, id: "April", en: "April" },
    { val: 5, id: "Mei", en: "May" },
    { val: 6, id: "Juni", en: "June" },
    { val: 7, id: "Juli", en: "July" },
    { val: 8, id: "Agustus", en: "August" },
    { val: 9, id: "September", en: "September" },
    { val: 10, id: "Oktober", en: "October" },
    { val: 11, id: "November", en: "November" },
    { val: 12, id: "Desember", en: "December" }
];

const PLACEMENT_POSITION_OPTIONS = [
    "Komisaris Utama",
    "Komisaris",
    "Direktur Utama",
    "Direktur",
    "Manager Operasional / Area",
    "Supervisor (Spv) HRGA",
    "Staf HRGA",
    "Supervisor (Spv) Legal",
    "Supervisor (Spv) FAT",
    "Supervisor (Spv) Marketing",
    "Staf Marketing",
    "Supervisor (Spv) Produksi",
    "Staf Produksi",
    "Project Manager / PIC Project",
    "Koordinator Lapangan",
    "Tim Teknis / Operator CBT",
    "Admin Area / Cabang",
    "Konsultan / Trainer",
    "Mitra / Freelance Lapangan",
    "Magang / Intern"
];

function getPlacementRegionsData() {
    if (Array.isArray(window.INDONESIA_REGIONS) && window.INDONESIA_REGIONS.length) {
        return window.INDONESIA_REGIONS;
    }
    return [];
}

function getPlacementDaysInMonth(year, month1To12) {
    const y = Number(year);
    const m = Number(month1To12);
    if (!y || !m) return 31;
    return new Date(y, m, 0).getDate();
}

function buildPlacementIsoDate(year, month, day) {
    const y = Number(year);
    const m = Number(month);
    const d = Number(day);
    if (!y || !m || !d) return null;
    const maxD = getPlacementDaysInMonth(y, m);
    const safeD = Math.min(Math.max(1, d), maxD);
    return `${y}-${String(m).padStart(2, "0")}-${String(safeD).padStart(2, "0")}`;
}

function parsePlacementIsoParts(isoStr) {
    const raw = String(isoStr || "").trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        return { year: "", month: "", day: "" };
    }
    const [y, m, d] = raw.split("-").map(Number);
    if (!y || !m || !d) return { year: "", month: "", day: "" };
    return { year: String(y), month: String(m), day: String(d) };
}

function getPlacementStatus(startDate, endDate) {
    if (!startDate && !endDate) {
        return { key: "none", label: bi("Belum Ditempatkan", "Not Assigned"), badge: "badge-gray" };
    }
    const today = todayISO();
    if (startDate && today < startDate) {
        return { key: "upcoming", label: bi("Akan Datang", "Upcoming"), badge: "badge-amber" };
    }
    if (endDate && today > endDate) {
        return { key: "ended", label: bi("Berakhir", "Ended"), badge: "badge-gray" };
    }
    return { key: "active", label: bi("Sedang Berjalan", "Active"), badge: "badge-green" };
}

function calcPlacementSpanLabel(startDate, endDate) {
    if (!startDate) return "";
    const effectiveEnd = endDate || todayISO();
    const s = new Date(startDate + "T00:00:00");
    const e = new Date(effectiveEnd + "T00:00:00");
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return "";
    const endInc = new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1);
    let years = endInc.getFullYear() - s.getFullYear();
    let months = endInc.getMonth() - s.getMonth();
    let days = endInc.getDate() - s.getDate();
    if (days < 0) {
        months -= 1;
        const prevMonthDays = new Date(endInc.getFullYear(), endInc.getMonth(), 0).getDate();
        days += prevMonthDays;
    }
    if (months < 0) {
        years -= 1;
        months += 12;
    }
    const parts = [];
    if (years > 0) parts.push(`${years} ${bi("Tahun", years === 1 ? "Year" : "Years")}`);
    if (months > 0) parts.push(`${months} ${bi("Bulan", months === 1 ? "Month" : "Months")}`);
    if (days > 0 && years === 0) parts.push(`${days} ${bi("Hari", days === 1 ? "Day" : "Days")}`);
    if (!parts.length) return `1 ${bi("Hari", "Day")}`;
    return parts.join(" ");
}

function formatPlacementPeriod(startDate, endDate) {
    if (!startDate && !endDate) return "—";
    if (startDate && endDate) return `${formatDate(startDate)} s/d ${formatDate(endDate)}`;
    if (startDate) return `${formatDate(startDate)} – ${bi("Sekarang", "Present")}`;
    return `${bi("Sampai", "Until")} ${formatDate(endDate)}`;
}

function buildPlacementYearOptions(selectedYear = "") {
    const curY = new Date().getFullYear();
    const minY = curY - 15;
    const maxY = curY + 15;
    let html = `<option value="">${bi("Tahun", "Year")}</option>`;
    for (let y = maxY; y >= minY; y--) {
        html += `<option value="${y}" ${String(selectedYear) === String(y) ? "selected" : ""}>${y}</option>`;
    }
    return html;
}

function buildPlacementDayOptions(year, month, selectedDay = "") {
    const maxD = year && month ? getPlacementDaysInMonth(Number(year), Number(month)) : 31;
    let html = `<option value="">${bi("Tgl", "Day")}</option>`;
    for (let d = 1; d <= maxD; d++) {
        html += `<option value="${d}" ${String(selectedDay) === String(d) ? "selected" : ""}>${String(d).padStart(2, "0")}</option>`;
    }
    return html;
}

function buildPlacementMonthOptions(selectedMonth = "") {
    let html = `<option value="">${bi("Bulan", "Month")}</option>`;
    PLACEMENT_MONTHS.forEach(m => {
        html += `<option value="${m.val}" ${String(selectedMonth) === String(m.val) ? "selected" : ""}>${escapeHTML(bi(m.id, m.en))}</option>`;
    });
    return html;
}
  
function buildPlacementFormSectionHTML(_extraPositions = [], isReadOnly = false) {
    return `
        <div class="form-group full-width placement-form-box" id="empPlacementBox">
            <div class="placement-form-header">
                <div>
                    <label style="margin:0;font-size:13.5px;">${bi("Riwayat Penempatan", "Placement History")} <span class="badge badge-blue" style="margin-left:6px;font-size:10px;">${bi("Multi-Data · Khusus Super Admin", "Multi-Record · Super Admin Only")}</span></label>
                    <div class="form-hint" style="margin-top:2px;">
                        ${isReadOnly
                            ? bi("Riwayat penempatan hanya dapat ditambah atau diubah oleh akun Super Admin.", "Placement history can only be managed by Super Admin.")
                            : bi("Kelola banyak riwayat penempatan (selesai maupun sedang berjalan). Perubahan otomatis tersinkron ke tabel Daftar Manpower dan menu Profil Saya karyawan.", "Manage multiple completed or ongoing placements. Changes sync automatically to the directory and employee profile.")}
                    </div>
                </div>
            </div>
            <div id="empFormPlacementList" style="margin-top:12px;"></div>
        </div>
    `;
}

function populatePlacementRegionSelect(selectedRegion = "") {
    const provEl = document.getElementById("empPlacementProvince");
    const searchEl = document.getElementById("empPlacementSearch");
    const selEl = document.getElementById("empPlacementRegion");
    const cntEl = document.getElementById("empPlacementRegionCount");
    if (!selEl) return;

    const regions = getPlacementRegionsData();
    const provFilter = provEl?.value || "";
    const q = (searchEl?.value || "").trim().toLowerCase();
    const currentVal = selectedRegion !== undefined && selectedRegion !== null ? String(selectedRegion) : selEl.value;

    const filteredGroups = regions
        .filter(g => !provFilter || g.province === provFilter)
        .map(g => ({
            province: g.province,
            items: g.items.filter(name => !q || name.toLowerCase().includes(q) || g.province.toLowerCase().includes(q))
        }))
        .filter(g => g.items.length > 0);

    const totalMatches = filteredGroups.reduce((sum, g) => sum + g.items.length, 0);

    let html = `<option value="">— ${bi("Pilih Kabupaten / Kota", "Select Regency / City")} —</option>`;
    filteredGroups.forEach(g => {
        html += `<optgroup label="${escapeHTML(g.province)}">`;
        g.items.forEach(name => {
            html += `<option value="${escapeHTML(name)}" ${name === currentVal ? "selected" : ""}>${escapeHTML(name)}</option>`;
        });
        html += `</optgroup>`;
    });

    // Pertahankan nilai lama bila sedang tidak cocok filter pencarian
    if (currentVal && !filteredGroups.some(g => g.items.includes(currentVal))) {
        html += `<option value="${escapeHTML(currentVal)}" selected>${escapeHTML(currentVal)}</option>`;
    }

    selEl.innerHTML = html;
    if (cntEl) {
        if (!regions.length) {
            cntEl.textContent = bi("File indonesia-regions.js belum termuat di index.html!", "indonesia-regions.js is not loaded in index.html!");
        } else {
            cntEl.textContent = bi(`Menampilkan ${totalMatches} kabupaten/kota.`, `Showing ${totalMatches} regencies/cities.`);
        }
    }
}

function syncPlacementDaySelect(prefix) {
    const dEl = document.getElementById(`${prefix}Day`);
    const mEl = document.getElementById(`${prefix}Month`);
    const yEl = document.getElementById(`${prefix}Year`);
    if (!dEl || !mEl || !yEl) return;
    const prevDay = dEl.value;
    const maxD = mEl.value && yEl.value ? getPlacementDaysInMonth(Number(yEl.value), Number(mEl.value)) : 31;
    const safeDay = prevDay && Number(prevDay) > maxD ? String(maxD) : prevDay;
    dEl.innerHTML = buildPlacementDayOptions(yEl.value, mEl.value, safeDay);
}

function readPlacementTripleDate(prefix) {
    const d = document.getElementById(`${prefix}Day`)?.value || "";
    const m = document.getElementById(`${prefix}Month`)?.value || "";
    const y = document.getElementById(`${prefix}Year`)?.value || "";
    if (!d && !m && !y) return { iso: null, partial: false };
    if (!d || !m || !y) return { iso: null, partial: true };
    return { iso: buildPlacementIsoDate(y, m, d), partial: false };
}

function setPlacementTripleDate(prefix, isoStr) {
    const parts = parsePlacementIsoParts(isoStr);
    const yEl = document.getElementById(`${prefix}Year`);
    const mEl = document.getElementById(`${prefix}Month`);
    const dEl = document.getElementById(`${prefix}Day`);
    if (!yEl || !mEl || !dEl) return;
    yEl.value = parts.year;
    mEl.value = parts.month;
    dEl.innerHTML = buildPlacementDayOptions(parts.year, parts.month, parts.day);
}

function updatePlacementPreviewUI() {
    const box = document.getElementById("empPlacementPreview");
    if (!box) return;
    const region = document.getElementById("empPlacementRegion")?.value || "";
    const posSel = document.getElementById("empPlacementPositionSelect")?.value || "";
    const posVal = posSel === "__custom__"
        ? (document.getElementById("empPlacementPositionCustom")?.value || "").trim()
        : posSel;
    const start = readPlacementTripleDate("empPlacementStart");
    const end = readPlacementTripleDate("empPlacementEnd");

    if (!region && !posVal && !start.iso && !end.iso && !start.partial && !end.partial) {
        box.innerHTML = `
            <span class="badge badge-gray">${bi("Belum Ditempatkan", "Not Assigned")}</span>
            <span class="form-hint" style="margin:0;">${bi("Isi kolom penempatan bila karyawan ditugaskan ke kabupaten/kota tertentu.", "Fill placement fields if assigned to a region.")}</span>
        `;
        return;
    }

    if (start.iso && end.iso && end.iso < start.iso) {
        box.innerHTML = `
            <span class="badge badge-red">${bi("Tanggal Tidak Valid", "Invalid Dates")}</span>
            <span class="form-hint" style="margin:0;color:var(--error);">${bi("Tanggal akhir penempatan tidak boleh lebih awal dari tanggal mulai.", "End date cannot be earlier than start date.")}</span>
        `;
        return;
    }

    const st = getPlacementStatus(start.iso, end.iso);
    const span = calcPlacementSpanLabel(start.iso, end.iso);
    const prov = region && window.REGION_TO_PROVINCE?.[region] ? ` (${window.REGION_TO_PROVINCE[region]})` : "";
    const summaryParts = [
        region ? `<strong>${escapeHTML(region)}${escapeHTML(prov)}</strong>` : "",
        posVal ? escapeHTML(posVal) : "",
        (start.iso || end.iso) ? escapeHTML(formatPlacementPeriod(start.iso, end.iso)) : "",
        span ? `${bi("Durasi", "Duration")}: <strong>${escapeHTML(span)}</strong>` : ""
    ].filter(Boolean);

    box.innerHTML = `
        <span class="badge ${st.badge}">${escapeHTML(st.label)}</span>
        <span class="placement-preview-text">${summaryParts.join(" · ") || bi("Sedang dilengkapi...", "In progress...")}</span>
    `;
}
  
function initPlacementFormControls() {
    // Panel multi-riwayat diinisialisasi dinamis lewat setPlacementFormValues()
}

function setPlacementFormValues(emp, onPlacementChanged = null) {
    const wrap = document.getElementById("empFormPlacementList");
    if (!wrap) return;
    const employeeId = emp?.employee_id || emp?.id || null;
    if (!employeeId) {
        wrap.innerHTML = `<div class="inline-notice info">${bi("Simpan data manpower baru ini terlebih dahulu, lalu buka tombol Detail atau Edit untuk menambahkan satu atau lebih riwayat penempatan.", "Save this new employee first, then click Detail or Edit to add placement history records.")}</div>`;
        return;
    }
    if (typeof renderPlacementHistoryBlock !== "function") {
        wrap.innerHTML = `<div class="inline-notice error">${bi("Helper renderPlacementHistoryBlock di file 07 belum termuat.", "renderPlacementHistoryBlock helper is not loaded.")}</div>`;
        return;
    }
    const refreshBoth = async () => {
        if (typeof onPlacementChanged === "function") await onPlacementChanged();
        await renderPlacementHistoryBlock(wrap, {
            employeeId,
            employeeName: emp?.full_name || "",
            allowManage: isSuperAdmin(state.currentProfile?.role),
            onChanged: refreshBoth
        });
    };
    renderPlacementHistoryBlock(wrap, {
        employeeId,
        employeeName: emp?.full_name || "",
        allowManage: isSuperAdmin(state.currentProfile?.role),
        onChanged: refreshBoth
    });
}

function getPlacementFormValues() {
    // Riwayat penempatan disimpan langsung ke tabel public.employee_placements
    return { error: "", payload: {} };
}

function renderPlacementTableCell(emp) {
    const hist = Array.isArray(emp?._placements) ? emp._placements : [];
    if (hist.length > 0) {
        const top = hist.find(r => r.is_current) || hist[0];
        const extraCount = hist.length - 1;
        const periodText = typeof buildPeriodDisplayLabel === "function"
            ? buildPeriodDisplayLabel(top.start_date, top.end_date, top.is_current)
            : formatPlacementPeriod(top.start_date, top.is_current ? null : top.end_date);
        return `
            <div>
                <strong>${escapeHTML(top.region_name || "—")}</strong>
                <span class="cell-sub">${escapeHTML(top.position_title || "—")}</span>
                <span class="cell-sub">${escapeHTML(periodText)}</span>
                <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">
                    <span class="badge ${top.is_current ? "badge-green" : "badge-gray"}" style="font-size:10px;">${top.is_current ? bi("Sedang Berjalan", "Ongoing") : bi("Selesai", "Completed")}</span>
                    ${extraCount > 0 ? `<span class="badge badge-blue" style="font-size:10px;">+${extraCount} ${bi("riwayat", "more")}</span>` : ""}
                </div>
            </div>
        `;
    }
    if (!emp?.placement_region && !emp?.placement_position && !emp?.placement_start_date && !emp?.placement_end_date) {
        return `<span class="text-muted">—</span>`;
    }
    const st = getPlacementStatus(emp.placement_start_date, emp.placement_end_date);
    return `
        <div>
            <strong>${escapeHTML(emp.placement_region || "—")}</strong>
            <span class="cell-sub">${escapeHTML(emp.placement_position || "—")}</span>
            <span class="cell-sub">${escapeHTML(formatPlacementPeriod(emp.placement_start_date, emp.placement_end_date))}</span>
            <span class="badge ${st.badge}" style="margin-top:4px;font-size:10px;">${escapeHTML(st.label)}</span>
        </div>
    `;
}

function renderPlacementDetailKV(emp) {
    const hasData = Boolean(emp?.placement_region || emp?.placement_position || emp?.placement_start_date || emp?.placement_end_date);
    if (!hasData) {
        return `<div class="kv-item full-width"><span>${bi("Penempatan", "Placement")}</span><strong>—</strong></div>`;
    }
    const st = getPlacementStatus(emp.placement_start_date, emp.placement_end_date);
    const prov = emp.placement_region && window.REGION_TO_PROVINCE?.[emp.placement_region]
        ? ` (${window.REGION_TO_PROVINCE[emp.placement_region]})`
        : "";
    const span = calcPlacementSpanLabel(emp.placement_start_date, emp.placement_end_date);
    return `
        <div class="kv-item full-width">
            <span>${bi("Penempatan", "Placement")}</span>
            <strong>${escapeHTML(emp.placement_region || "—")}${escapeHTML(prov)}</strong>
            <div style="margin-top:4px;font-size:12.5px;color:var(--text);">
                ${bi("Jabatan", "Role")}: <strong>${escapeHTML(emp.placement_position || "—")}</strong>
                &nbsp;·&nbsp;
                ${bi("Periode", "Period")}: <strong>${escapeHTML(formatPlacementPeriod(emp.placement_start_date, emp.placement_end_date))}</strong>
                ${span ? ` (${escapeHTML(span)})` : ""}
                &nbsp;
                <span class="badge ${st.badge}" style="font-size:10px;">${escapeHTML(st.label)}</span>
            </div>
        </div>
    `;
}  
  
    async function renderManpower(container, profile, token) {
        renderLoading(container, t("nav.manpower"));
        destroyCharts();
        const isMgmt = isManagementRole(profile.role);
        const adminMode = isSuperAdmin(profile.role);

        let list = [];
        let placementsByEmp = new Map();
        const attachPlacements = (rows) => {
            placementsByEmp = new Map();
            (rows || []).forEach(p => {
                if (!placementsByEmp.has(p.employee_id)) placementsByEmp.set(p.employee_id, []);
                placementsByEmp.get(p.employee_id).push(p);
            });
            list.forEach(r => {
                r._placements = placementsByEmp.get(r.employee_id || r.id) || [];
            });
        };

        try {
            const [mpRes, phRes] = await Promise.allSettled([
                fetchMergedManpower(),
                supabaseClient
                    .from("employee_placements")
                    .select("*")
                    .order("is_current", { ascending: false })
                    .order("start_date", { ascending: false })
                    .order("created_at", { ascending: false })
            ]);
            if (mpRes.status !== "fulfilled") throw mpRes.reason;
            list = mpRes.value || [];
            if (phRes.status === "fulfilled" && !phRes.value.error) {
                attachPlacements(phRes.value.data || []);
            }
        } catch (err) {
            if (token !== state.activePageToken) return;
            renderLoadError(container, t("nav.manpower"), err.message);
            return;
        }
        if (token !== state.activePageToken) return;

            if (!isMgmt) {
            const self = list.find(r => r.user_id === state.currentUser?.id) || list[0];
            container.innerHTML = `
                <div class="page-heading"><div><h2>${t("nav.manpower")}</h2><p>${bi("Data kepegawaian Anda di PT Trimadara Karya Nusantara.", "Your employment record.")}</p></div></div>
                <div class="dashboard-panel">
                    ${self ? `<div class="kv-grid">
                        <div class="kv-item"><span>${bi("Kode Pegawai", "Employee Code")}</span><strong>${escapeHTML(self.employee_code || "—")}</strong></div>
                        <div class="kv-item"><span>${bi("Nama Lengkap", "Full Name")}</span><strong>${escapeHTML(self.full_name)}</strong></div>
                        <div class="kv-item"><span>${bi("Jenis Kelamin", "Gender")}</span><strong>${escapeHTML(normalizeGender(self.gender) || "—")}</strong></div>
                        <div class="kv-item"><span>${bi("Jabatan / Divisi", "Position / Division")}</span><strong>${escapeHTML(self.position || "—")} / ${escapeHTML(self.department || "—")}</strong></div>
                        <div class="kv-item"><span>${bi("Status Kontrak", "Contract Type")}</span><strong>${escapeHTML(getContractLabel(self.contract_type))}</strong></div>
                        <div class="kv-item"><span>${bi("Mulai Bergabung", "Join Date")}</span><strong>${formatDate(self.join_date)}</strong></div>
                        <div class="kv-item"><span>${bi("Lama Bergabung", "Tenure")}</span><strong>${escapeHTML(calcTenure(self.join_date))}</strong></div>
                        <div class="kv-item"><span>${bi("Jaminan Ketenagakerjaan", "BPJS TK")}</span><strong>${self.bpjs_tk_status === "sudah" ? bi("Sudah Diakomodir TKN", "Covered by TKN") : bi("Belum Diakomodir TKN", "Not Yet Covered")}</strong></div>
                        <div class="kv-item"><span>${bi("Jaminan Kesehatan", "Health Insurance")}</span><strong>${self.health_insurance_status === "tkn" ? bi("Ditanggung TKN", "Covered by TKN") : bi("Pribadi", "Personal")}</strong></div>
                        <div id="selfManpowerLegacyPlacement" style="grid-column:1 / -1;">${renderPlacementDetailKV(self)}</div>
                    </div>` : `<div class="empty-state">${bi("Data kepegawaian belum tertaut.", "Not linked yet.")}</div>`}
                </div>
                <div class="dashboard-panel">
                    <h3>${bi("Riwayat Penempatan", "Placement History")}</h3>
                    <div id="selfManpowerPlacementWrap"><div class="empty-state" style="padding:12px;">${t("common.loading")}</div></div>
                </div>`;
            const selfWrap = document.getElementById("selfManpowerPlacementWrap");
            if (selfWrap && typeof renderPlacementHistoryBlock === "function") {
                await renderPlacementHistoryBlock(selfWrap, {
                    employeeId: self?.employee_id || self?.id || null,
                    employeeName: self?.full_name || "",
                    allowManage: false,
                    useSelfRpc: true
                });
                const legacySelf = document.getElementById("selfManpowerLegacyPlacement");
                if (legacySelf && selfWrap.querySelector(".history-card")) {
                    legacySelf.classList.add("hidden");
                }
            }
            return;
        }

        const total = list.length;
        const cAktif = list.filter(r => r.employment_status === "aktif").length;
        const cNon = list.filter(r => r.employment_status === "nonaktif").length;
        const cCuti = list.filter(r => r.employment_status === "cuti").length;
        const cResign = list.filter(r => r.employment_status === "resign").length;
        const pctOf = n => total > 0 ? Math.round((n / total) * 100) : 0;

        const contractCounts = {};
        CONTRACT_TYPES.forEach(c => { contractCounts[c.value] = 0; });
        list.forEach(r => {
            const k = r.contract_type || "PKWTT";
            contractCounts[k] = (contractCounts[k] || 0) + 1;
        });

        const curYear = new Date().getFullYear();
        const selectedRecapCat = state.cache.manpowerRecapCategory || "employment_status";
        const extraPlacementPositions = list.map(r => r.placement_position).filter(Boolean);
      
        container.innerHTML = `
            <div class="page-heading">
                <div><h2>${t("nav.manpower")}</h2><p>${bi("Master data karyawan, masa kerja, status kontrak UU, jaminan sosial, statistik 10 kategori & ekspor laporan.", "Personnel master data, tenure, statutory contract types, benefits, 10-category analytics & report export.")}</p></div>
            </div>
            <div id="manpowerNotice" class="hidden"></div>

            <div class="stats-grid">
                <div class="stat-card"><span>${bi("Total Man Power", "Total Man Power")}</span><strong>${total}</strong><div class="stat-note">${bi("Seluruh record karyawan", "All personnel records")}</div></div>
                <div class="stat-card accent-green"><span>${bi("Aktif", "Active")}</span><strong>${cAktif}</strong><div class="stat-note">${pctOf(cAktif)}%</div></div>
                <div class="stat-card accent-amber"><span>${bi("Cuti", "On Leave")}</span><strong>${cCuti}</strong><div class="stat-note">${pctOf(cCuti)}%</div></div>
                <div class="stat-card accent-blue"><span>${bi("Nonaktif / Resign", "Inactive / Resigned")}</span><strong>${cNon} / ${cResign}</strong><div class="stat-note">${pctOf(cNon + cResign)}%</div></div>
            </div>

            <!-- REKAP GRAFIK & TABEL STATISTIK MANPOWER DINAMIS (10 KRITERIA) -->
            <div class="dashboard-panel">
                <div class="section-header-row recap-header-row">
                    <div>
                        <h3 style="margin-bottom:4px;">
                            ${bi("Rekap Grafik & Statistik Manpower", "Dynamic Manpower Charts & Recap")}
                            <span class="badge badge-blue" id="empRecapTotalBadge" style="margin-left:6px;vertical-align:middle;">${total} ${bi("Orang", "People")}</span>
                        </h3>
                        <p class="recap-subtitle">${bi("Grafik dan tabel otomatis berubah mengikuti kategori dropdown yang dipilih.", "Charts and table update automatically based on the selected category.")}</p>
                    </div>
                    <div class="recap-controls">
                        <label for="empRecapCategory">${bi("Pilih Kategori", "Select Category")}</label>
                        <select id="empRecapCategory">
                            ${MANPOWER_RECAP_CATEGORIES.map(c => `<option value="${escapeHTML(c.value)}" ${c.value === selectedRecapCat ? "selected" : ""}>${escapeHTML(bi(c.id, c.en))}</option>`).join("")}
                        </select>
                    </div>
                </div>

                <!-- 2 GRAFIK DINAMIS -->
                <div class="charts-grid-2 recap-charts-grid">
                    <div class="chart-box">
                        <h4 id="chartRecapDoughnutTitle">${bi("Proporsi", "Proportion")}</h4>
                        <div class="chart-canvas-wrap" id="chartRecapDoughnutWrap"><canvas id="chartRecapDoughnut"></canvas></div>
                    </div>
                    <div class="chart-box">
                        <h4 id="chartRecapBarTitle">${bi("Grafik Jumlah", "Count Chart")}</h4>
                        <div class="chart-canvas-wrap" id="chartRecapBarWrap"><canvas id="chartRecapBar"></canvas></div>
                    </div>
                </div>

                <!-- TABEL REKAP -->
                <div class="table-wrapper">
                    <table class="data-table compact">
                        <thead>
                            <tr>
                                <th id="empRecapHeadLabel">${bi("Status Kepegawaian", "Employment Status")}</th>
                                <th>${bi("Jumlah", "Count")}</th>
                                <th>${bi("Persentase", "Percentage")}</th>
                            </tr>
                        </thead>
                        <tbody id="empRecapBody"></tbody>
                    </table>
                </div>
                <div id="empRecapExtraNote" class="form-hint hidden" style="margin-top:10px;"></div>
            </div>

            ${adminMode ? `
            <div class="form-panel hidden" id="empFormPanel">
                <h4 id="empFormTitle">${bi("Tambah Data Manpower", "Add Manpower")}</h4>
                <form id="empForm">
                    <input type="hidden" id="empId">
                    <input type="hidden" id="empUserId">
                    <div class="form-grid-3">
                        <div class="form-group"><label>${bi("Kode Pegawai", "Employee Code")}</label><input type="text" id="empCode" placeholder="TKN-005"></div>
                        <div class="form-group"><label>${bi("Nama Lengkap *", "Full Name *")}</label><input type="text" id="empName" required minlength="2"></div>
                        <div class="form-group"><label>${bi("Jenis Kelamin *", "Gender *")}</label>
                            <select id="empGender" required>
                                <option value="">— ${bi("Pilih Jenis Kelamin", "Select Gender")} —</option>
                                <option value="Laki-laki">Laki-laki</option>
                                <option value="Perempuan">Perempuan</option>
                            </select>
                        </div>
                        <div class="form-group"><label>Email *</label><input type="email" id="empEmail" required></div>
                        <div class="form-group"><label>${bi("No. Telepon", "Phone")}</label><input type="text" id="empPhone"></div>
                        <div class="form-group"><label>${bi("Jabatan", "Position")}</label><input type="text" id="empPosition" placeholder="Spv FAT / Staf Produksi"></div>
                        <div class="form-group"><label>${bi("Divisi / Unit", "Division / Unit")}</label><input type="text" id="empDepartment" placeholder="HRGA / Legal / FAT / Marketing / Produksi"></div>
                        <div class="form-group"><label>${bi("Role Akun", "Account Role")}</label><select id="empRole">${renderRoleOptions("karyawan")}</select></div>
                        <div class="form-group"><label>${bi("Status Aktivitas", "Status")}</label>
                            <select id="empStatus">
                                <option value="aktif">${bi("Aktif", "Active")}</option>
                                <option value="cuti">${bi("Cuti", "On Leave")}</option>
                                <option value="nonaktif">${bi("Nonaktif", "Inactive")}</option>
                                <option value="resign">${bi("Resign", "Resigned")}</option>
                            </select>
                        </div>
                        <div class="form-group"><label>${bi("Status Kontrak (UU)", "Contract Type")}</label><select id="empContract">${renderContractOptions("PKWTT")}</select></div>
                        <div class="form-group">
                            <label>${bi("Mulai Bergabung (Tgl / Bln / Thn) *", "Start Date (Day / Month / Year) *")}</label>
                            <input type="hidden" id="empJoinDate" value="${todayISO()}">
                            <div class="date-triple-grid">
                                <select id="empJoinDay" aria-label="Tanggal mulai bergabung"></select>
                                <select id="empJoinMonth" aria-label="Bulan mulai bergabung">
                                    ${MANPOWER_MONTHS.map(m => `<option value="${m.val}">${escapeHTML(bi(m.id, m.en))}</option>`).join("")}
                                </select>
                                <select id="empJoinYear" aria-label="Tahun mulai bergabung"></select>
                            </div>
                            <div class="form-hint" id="empJoinTenurePreview"></div>
                        </div>
                        <div class="form-group"><label>${bi("BPJS Ketenagakerjaan", "Employment Insurance")}</label>
                            <select id="empBpjsTk">
                                <option value="belum">${bi("Belum Diakomodir TKN", "Not Yet Covered")}</option>
                                <option value="sudah">${bi("Sudah Diakomodir TKN", "Covered by TKN")}</option>
                            </select>
                        </div>
                        <div class="form-group"><label>${bi("No. BPJS TK (opsional)", "BPJS TK No.")}</label><input type="text" id="empBpjsTkNo"></div>
                        <div class="form-group"><label>${bi("Jaminan Kesehatan", "Health Insurance")}</label>
                            <select id="empHealth">
                                <option value="pribadi">${bi("Pribadi", "Personal")}</option>
                                <option value="tkn">${bi("Ditanggung TKN", "Covered by TKN")}</option>
                            </select>
                        </div>
                        <div class="form-group"><label>${bi("No. BPJS Kes / Asuransi", "Health Ins. No.")}</label><input type="text" id="empHealthNo"></div>
                        ${buildPlacementFormSectionHTML(extraPlacementPositions, !adminMode)}
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveEmpBtn">${t("common.save")}</button>
                        <button type="button" class="btn btn-secondary" id="cancelEmpBtn">${t("common.cancel")}</button>
                    </div>
                </form>
            </div>` : ""}

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Daftar Manpower", "Manpower Directory")}</h3>
                    ${adminMode ? `
                    <div class="form-actions" style="margin-top:0;">
                        <button type="button" class="btn btn-navy btn-sm" id="exportManpowerBtn">${bi("Download PDF / Excel", "Export PDF / Excel")}</button>
                        <button type="button" class="btn btn-primary btn-sm" id="addEmpBtn">+ ${bi("Tambah Manpower", "Add Manpower")}</button>
                    </div>` : ""}
                </div>
                <div class="toolbar">
                    <input type="search" id="empSearch" placeholder="${bi("Cari nama, kode, jabatan, divisi...", "Search name, code, position...")}">
                    <select id="empFilterStatus">
                        <option value="">${bi("Semua Status", "All Status")}</option>
                        <option value="aktif">${bi("Aktif", "Active")}</option>
                        <option value="cuti">${bi("Cuti", "On Leave")}</option>
                        <option value="nonaktif">${bi("Nonaktif", "Inactive")}</option>
                        <option value="resign">${bi("Resign", "Resigned")}</option>
                    </select>
                    <select id="empFilterContract">
                        <option value="">${bi("Semua Kontrak", "All Contracts")}</option>
                        ${renderContractOptions("")}
                    </select>
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>${bi("Nama / Kode", "Name / Code")}</th>
                                <th>${bi("Jabatan / Divisi", "Position / Div")}</th>
                                <th>${bi("Penempatan", "Placement")}</th>
                                <th>${bi("Bergabung / Masa Kerja", "Join / Tenure")}</th>
                                <th>${bi("Kontrak (UU)", "Contract")}</th>
                                <th>${bi("Jaminan", "Insurance")}</th>
                                <th>${bi("Status", "Status")}</th>
                                <th>${bi("Aksi", "Actions")}</th>
                            </tr>
                        </thead>
                        <tbody id="empTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        // Render Grafik & Tabel Rekap Statistik 10 Kategori secara Dinamis
        let recapDoughnutChart = null;
        let recapBarChart = null;
        const recapSelect = document.getElementById("empRecapCategory");

        function drawRecapAndCharts() {
            const cat = recapSelect?.value || "employment_status";
            state.cache.manpowerRecapCategory = cat;
            const recap = buildManpowerRecap(list, cat);

            const isDark = state.theme === "dark";
            const textColor = isDark ? "#cbd5e1" : "#334155";
            const unitLabel = bi("orang", "people");

            // Update judul grafik, badge & header tabel
            const badgeEl = document.getElementById("empRecapTotalBadge");
            const doughnutTitleEl = document.getElementById("chartRecapDoughnutTitle");
            const barTitleEl = document.getElementById("chartRecapBarTitle");
            const headEl = document.getElementById("empRecapHeadLabel");
            const bodyEl = document.getElementById("empRecapBody");
            const noteEl = document.getElementById("empRecapExtraNote");

            if (badgeEl) badgeEl.textContent = `${recap.total} ${bi("Orang", "People")}`;
            if (doughnutTitleEl) doughnutTitleEl.textContent = `${bi("Proporsi", "Proportion")} — ${recap.colHeader}`;
            if (barTitleEl) barTitleEl.textContent = `${bi("Grafik Jumlah", "Count Chart")} — ${recap.colHeader}`;
            if (headEl) headEl.textContent = recap.colHeader;

            // Siapkan data Grafik Doughnut (hanya nilai > 0 agar legenda rapi)
            const nonZeroRows = recap.rows.filter(r => r.count > 0);
            const hasNonZero = nonZeroRows.length > 0;
            const pieRows = hasNonZero ? nonZeroRows : [];
            const pieColors = hasNonZero
                ? getManpowerRecapColors(cat, pieRows)
                : [isDark ? "#334155" : "#e2e8f0"];

            const doughnutWrap = document.getElementById("chartRecapDoughnutWrap");
            if (doughnutWrap) {
                doughnutWrap.style.height = pieRows.length > 6
                    ? `${Math.min(420, 250 + (pieRows.length - 6) * 20)}px`
                    : "";
            }

            recapDoughnutChart = replaceManpowerChart(recapDoughnutChart, "chartRecapDoughnut", {
                type: "doughnut",
                data: {
                    labels: hasNonZero ? pieRows.map(r => r.label) : [bi("Belum ada data", "No data")],
                    datasets: [{
                        data: hasNonZero ? pieRows.map(r => r.count) : [1],
                        backgroundColor: pieColors,
                        borderWidth: hasNonZero && pieRows.length > 1 ? 2 : 0,
                        borderColor: isDark ? "#11192c" : "#ffffff"
                    }]
                },
                options: {
                    cutout: "58%",
                    plugins: {
                        legend: {
                            position: "bottom",
                            labels: {
                                color: textColor,
                                boxWidth: 11,
                                padding: 10,
                                font: { family: "Plus Jakarta Sans, Arial", size: 11 }
                            }
                        },
                        tooltip: {
                            callbacks: {
                                label: ctxItem => {
                                    if (!hasNonZero) return ` ${bi("0 orang (0%)", "0 people (0%)")}`;
                                    const row = pieRows[ctxItem.dataIndex];
                                    return ` ${row.label}: ${row.count} ${unitLabel} (${row.pct})`;
                                }
                            }
                        }
                    }
                }
            });

            // Siapkan data Grafik Batang (otomatis horizontal jika item banyak / label panjang)
            const filterZeroOnBar = ["contract_type", "education", "position", "department"].includes(cat);
            const barRows = (filterZeroOnBar && hasNonZero) ? nonZeroRows : recap.rows;
            const barColors = getManpowerRecapColors(cat, barRows);
            const isHorizontal = barRows.length > 5 || barRows.some(r => String(r.label || "").length > 16);
            const maxVal = Math.max(0, ...barRows.map(r => r.count));

            const barWrap = document.getElementById("chartRecapBarWrap");
            if (barWrap) {
                barWrap.style.height = isHorizontal ? `${Math.max(250, barRows.length * 36 + 52)}px` : "";
            }

            const valueAxis = {
                beginAtZero: true,
                suggestedMax: maxVal === 0 ? 1 : maxVal + (maxVal <= 5 ? 1 : 0),
                ticks: { precision: 0 }
            };
            const categoryAxis = {
                ticks: { autoSkip: false },
                grid: { display: false }
            };

            recapBarChart = replaceManpowerChart(recapBarChart, "chartRecapBar", {
                type: "bar",
                data: {
                    labels: barRows.map(r => shortenRecapLabel(r.label, isHorizontal ? 26 : 18)),
                    datasets: [{
                        label: bi("Jumlah", "Count"),
                        data: barRows.map(r => r.count),
                        backgroundColor: barColors,
                        borderRadius: 6,
                        maxBarThickness: 38
                    }]
                },
                options: {
                    indexAxis: isHorizontal ? "y" : "x",
                    scales: isHorizontal
                        ? { x: valueAxis, y: categoryAxis }
                        : { x: categoryAxis, y: valueAxis },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                title: items => {
                                    const idx = items?.[0]?.dataIndex ?? 0;
                                    return barRows[idx]?.label || "";
                                },
                                label: ctxItem => {
                                    const row = barRows[ctxItem.dataIndex];
                                    return ` ${bi("Jumlah", "Count")}: ${row.count} ${unitLabel} (${row.pct})`;
                                }
                            }
                        }
                    }
                }
            });

            // Update tabel rekap
            if (bodyEl) {
                bodyEl.innerHTML = [
                    ...recap.rows.map(rw => `
                        <tr>
                            <td><span class="badge ${rw.badge}">${escapeHTML(rw.label)}</span></td>
                            <td><strong>${rw.count}</strong></td>
                            <td style="min-width:130px;">
                                <div class="recap-pct-wrap">
                                    <div class="progress-track" style="flex:1;height:7px;">
                                        <div class="progress-fill crimson" style="width:${recap.total > 0 ? Math.min(100, (rw.count / recap.total) * 100) : 0}%;"></div>
                                    </div>
                                    <span>${escapeHTML(rw.pct)}</span>
                                </div>
                            </td>
                        </tr>`),
                    `<tr style="background:var(--surface-2);"><td><strong>TOTAL</strong></td><td><strong>${recap.total}</strong></td><td><strong>100%</strong></td></tr>`
                ].join("");
            }
            if (noteEl) {
                if (recap.extraNote) {
                    noteEl.textContent = recap.extraNote;
                    noteEl.classList.remove("hidden");
                } else {
                    noteEl.textContent = "";
                    noteEl.classList.add("hidden");
                }
            }
        }

        drawRecapAndCharts();
        recapSelect?.addEventListener("change", drawRecapAndCharts);

        // Filter & Daftar Manpower
        function getFilteredManpower() {
            const q = (document.getElementById("empSearch")?.value || "").toLowerCase().trim();
            const fs = document.getElementById("empFilterStatus")?.value || "";
            const fc = document.getElementById("empFilterContract")?.value || "";
            return list.filter(r => {
                if (fs && r.employment_status !== fs) return false;
                if (fc && (r.contract_type || "PKWTT") !== fc) return false;
                if (!q) return true;
                const matchHist = (r._placements || []).some(p =>
                    [p.region_name, p.province_name, p.position_title].some(v => String(v || "").toLowerCase().includes(q))
                );
                return matchHist || [
                    r.full_name,
                    r.employee_code,
                    r.email,
                    r.position,
                    r.department,
                    r.gender,
                    r.placement_region,
                    r.placement_position
                ].some(v => String(v || "").toLowerCase().includes(q));

            });
        }

        const tbody = document.getElementById("empTableBody");
        function drawRows() {
            const filtered = getFilteredManpower();
            if (!filtered.length) {
                tbody.innerHTML = `<tr><td colspan="8" class="empty-state">${bi("Tidak ada data yang cocok.", "No matching records.")}</td></tr>`;
                return;
            }
            tbody.innerHTML = filtered.map(r => {
                const st = EMP_STATUS_LABELS[r.employment_status] || { id: r.employment_status, en: r.employment_status, badge: "badge-gray" };
                const tkOk = r.bpjs_tk_status === "sudah";
                const hlOk = r.health_insurance_status === "tkn";
                const gLabel = normalizeGender(r.gender);
                return `<tr>
                    <td><strong>${escapeHTML(r.full_name)}</strong>${gLabel ? ` <span class="badge badge-gray" style="font-size:9.5px;padding:1px 6px;">${gLabel === "Laki-laki" ? "L" : "P"}</span>` : ""}<span class="cell-sub">${escapeHTML(r.employee_code || "—")} · ${escapeHTML(r.email)}</span></td>
                    <td>${escapeHTML(r.position || "—")}<span class="cell-sub">${escapeHTML(r.department || "—")}</span></td>
                    <td>${renderPlacementTableCell(r)}</td>
                    <td>${formatDate(r.join_date)}<span class="cell-sub">${escapeHTML(calcTenure(r.join_date))}</span></td>
                    <td><span class="badge badge-purple">${escapeHTML(r.contract_type || "PKWTT")}</span></td>
                    <td>
                        <span class="badge ${tkOk ? "badge-green" : "badge-gray"}" style="font-size:10px;margin-bottom:2px;">TK: ${tkOk ? "TKN" : bi("Belum", "No")}</span><br>
                        <span class="badge ${hlOk ? "badge-blue" : "badge-amber"}" style="font-size:10px;">Kes: ${hlOk ? "TKN" : bi("Pribadi", "Self")}</span>
                    </td>
                    <td><span class="badge ${st.badge}">${escapeHTML(bi(st.id, st.en))}</span></td>
                    <td>
                        <div class="cell-actions">
                            <button type="button" class="btn btn-navy btn-xs" data-action="detail-emp" data-id="${escapeHTML(r.employee_id)}">${t("common.detail")}</button>
                            ${adminMode ? `<button type="button" class="btn btn-secondary btn-xs" data-action="edit-emp" data-id="${escapeHTML(r.employee_id)}">${t("common.edit")}</button>` : ""}
                            ${adminMode && !r.user_id ? `<button type="button" class="btn btn-danger btn-xs" data-action="delete-emp" data-id="${escapeHTML(r.employee_id)}">${t("common.delete")}</button>` : ""}
                        </div>
                    </td>
                </tr>`;
            }).join("");
        }
        drawRows();
        async function reloadPlacementsMapAndRedraw() {
            const { data: phRows, error: phErr } = await supabaseClient
                .from("employee_placements")
                .select("*")
                .order("is_current", { ascending: false })
                .order("start_date", { ascending: false })
                .order("created_at", { ascending: false });
            if (!phErr) {
                attachPlacements(phRows || []);
                if (document.getElementById("empTableBody")) drawRows();
            }
        }

        document.getElementById("empSearch")?.addEventListener("input", drawRows);
        document.getElementById("empFilterStatus")?.addEventListener("change", drawRows);
        document.getElementById("empFilterContract")?.addEventListener("change", drawRows);

        tbody.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-action]");
            if (!btn) return;
            const emp = list.find(x => x.employee_id === btn.dataset.id);
            if (!emp) return;
            if (btn.dataset.action === "detail-emp") {
                showEmployeeDetailModal(emp, reloadPlacementsMapAndRedraw);
            } else if (btn.dataset.action === "edit-emp" && adminMode) {
                openEmpForm(emp);
            } else if (btn.dataset.action === "delete-emp" && adminMode) {
                if (!confirm(bi(`Hapus data manpower "${emp.full_name}"?`, `Delete "${emp.full_name}"?`))) return;
                const { error } = await supabaseClient.from("employees").delete().eq("id", emp.employee_id);
                if (error) { showNotice("manpowerNotice", error.message, "error"); return; }
                await renderManpower(container, profile, token);
                showNotice("manpowerNotice", bi("Data manpower berhasil dihapus.", "Employee record deleted."), "success");
            }
        });

        if (!adminMode) return;

        // Tombol Download Laporan PDF/Excel dengan Ceklis Kolom
        document.getElementById("exportManpowerBtn")?.addEventListener("click", () => {
            openManpowerExportModal(list, getFilteredManpower(), recapSelect?.value || "employment_status", profile);
        });

        // Kontrol Pemilih Tanggal / Bulan / Tahun "Mulai Bergabung"
        const joinDaySel = document.getElementById("empJoinDay");
        const joinMonthSel = document.getElementById("empJoinMonth");
        const joinYearSel = document.getElementById("empJoinYear");
        const joinHidden = document.getElementById("empJoinDate");
        const joinPreview = document.getElementById("empJoinTenurePreview");

        function fillYearOptions(extraYear = null) {
            if (!joinYearSel) return;
            const minYear = Math.min(1990, extraYear ? Number(extraYear) : 1990);
            const maxYear = Math.max(curYear + 2, extraYear ? Number(extraYear) : curYear + 2);
            const opts = [];
            for (let y = maxYear; y >= minYear; y--) {
                opts.push(`<option value="${y}">${y}</option>`);
            }
            joinYearSel.innerHTML = opts.join("");
        }

        function refreshDayOptions(preferredDay = null) {
            if (!joinDaySel || !joinMonthSel || !joinYearSel) return;
            const y = Number(joinYearSel.value || curYear);
            const m = Number(joinMonthSel.value || 1);
            const maxD = getDaysInMonth(y, m);
            const curD = Math.min(Math.max(1, Number(preferredDay ?? joinDaySel.value ?? 1)), maxD);
            const opts = [];
            for (let d = 1; d <= maxD; d++) {
                opts.push(`<option value="${d}">${String(d).padStart(2, "0")}</option>`);
            }
            joinDaySel.innerHTML = opts.join("");
            joinDaySel.value = String(curD);
        }

        function syncJoinHiddenAndPreview() {
            if (!joinHidden || !joinYearSel || !joinMonthSel || !joinDaySel) return;
            const iso = buildIsoFromParts(joinYearSel.value, joinMonthSel.value, joinDaySel.value);
            joinHidden.value = iso;
            if (joinPreview) {
                joinPreview.textContent = bi(`Masa kerja saat ini: ${calcTenure(iso)}`, `Current tenure: ${calcTenure(iso)}`);
            }
        }

        function setJoinDateUI(isoStr) {
            const parts = parseIsoDateParts(isoStr);
            fillYearOptions(parts.year);
            if (joinYearSel) joinYearSel.value = String(parts.year);
            if (joinMonthSel) joinMonthSel.value = String(parts.month);
            refreshDayOptions(parts.day);
            syncJoinHiddenAndPreview();
        }

        joinYearSel?.addEventListener("change", () => { refreshDayOptions(); syncJoinHiddenAndPreview(); });
        joinMonthSel?.addEventListener("change", () => { refreshDayOptions(); syncJoinHiddenAndPreview(); });
        joinDaySel?.addEventListener("change", syncJoinHiddenAndPreview);
        setJoinDateUI(todayISO());
        initPlacementFormControls();

        const formPanel = document.getElementById("empFormPanel");
        const form = document.getElementById("empForm");
        function openEmpForm(emp = null) {
            form.reset();
            const isSelf = Boolean(emp && emp.user_id === state.currentUser?.id);
            document.getElementById("empFormTitle").textContent = emp ? bi("Edit Data Manpower", "Edit Manpower") : bi("Tambah Data Manpower", "Add Manpower");
            document.getElementById("empId").value = emp?.employee_id || "";
            document.getElementById("empUserId").value = emp?.user_id || "";
            document.getElementById("empCode").value = emp?.employee_code || "";
            document.getElementById("empName").value = emp?.full_name || "";
            document.getElementById("empGender").value = normalizeGender(emp?.gender);
            document.getElementById("empEmail").value = emp?.email || "";
            document.getElementById("empEmail").disabled = Boolean(emp?.user_id);
            document.getElementById("empPhone").value = emp?.phone || "";
            document.getElementById("empPosition").value = emp?.position || "";
            document.getElementById("empDepartment").value = emp?.department || "";
            document.getElementById("empRole").value = emp?.assigned_role || "karyawan";
            document.getElementById("empRole").disabled = isSelf;
            document.getElementById("empStatus").value = emp?.employment_status || "aktif";
            document.getElementById("empStatus").disabled = isSelf;
            document.getElementById("empContract").value = emp?.contract_type || "PKWTT";
            setJoinDateUI(emp?.join_date || todayISO());
            document.getElementById("empBpjsTk").value = emp?.bpjs_tk_status || "belum";
            document.getElementById("empBpjsTkNo").value = emp?.bpjs_tk_no || "";
            document.getElementById("empHealth").value = emp?.health_insurance_status || "pribadi";
            document.getElementById("empHealthNo").value = emp?.health_insurance_no || "";
            setPlacementFormValues(emp, reloadPlacementsMapAndRedraw);
            formPanel.classList.remove("hidden");
            formPanel.scrollIntoView({ behavior: "smooth" });
        }
        document.getElementById("addEmpBtn")?.addEventListener("click", () => openEmpForm(null));
        document.getElementById("cancelEmpBtn")?.addEventListener("click", () => {
            formPanel.classList.add("hidden");
            setPlacementFormValues(null);
        });

        form.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("manpowerNotice", "");
            syncJoinHiddenAndPreview();

            const genderVal = document.getElementById("empGender").value;
            if (!["Laki-laki", "Perempuan"].includes(genderVal)) {
                showNotice("manpowerNotice", bi("Silakan pilih Jenis Kelamin (Laki-laki atau Perempuan).", "Please select Gender."), "error");
                return;
            }

            let placementPayload = {};
            if (isSuperAdmin(profile.role)) {
                const placementRes = getPlacementFormValues();
                if (placementRes.error) {
                    showNotice("manpowerNotice", placementRes.error, "error");
                    document.getElementById("empPlacementBox")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    return;
                }
                placementPayload = placementRes.payload;
            }

            const id = document.getElementById("empId").value;
            const payload = {
                employee_code: document.getElementById("empCode").value.trim().toUpperCase() || null,
                full_name: document.getElementById("empName").value.trim(),
                gender: genderVal,
                phone: document.getElementById("empPhone").value.trim() || null,
                position: document.getElementById("empPosition").value.trim() || null,
                department: document.getElementById("empDepartment").value.trim() || null,
                contract_type: document.getElementById("empContract").value,
                join_date: document.getElementById("empJoinDate").value || todayISO(),
                bpjs_tk_status: document.getElementById("empBpjsTk").value,
                bpjs_tk_no: document.getElementById("empBpjsTkNo").value.trim() || null,
                health_insurance_status: document.getElementById("empHealth").value,
                health_insurance_no: document.getElementById("empHealthNo").value.trim() || null,
                ...placementPayload
            };
            if (!id || !document.getElementById("empEmail").disabled) {
                payload.email = document.getElementById("empEmail").value.trim().toLowerCase();
            }
            if (!document.getElementById("empRole").disabled) payload.assigned_role = document.getElementById("empRole").value;
            if (!document.getElementById("empStatus").disabled) payload.employment_status = document.getElementById("empStatus").value;

            setButtonLoading("saveEmpBtn", true, "...", t("common.save"));
            const res = id
                ? await supabaseClient.from("employees").update(payload).eq("id", id)
                : await supabaseClient.from("employees").insert(payload);
            setButtonLoading("saveEmpBtn", false, "...", t("common.save"));

            if (res.error) { showNotice("manpowerNotice", res.error.message, "error"); return; }
            await logActivity("Manpower", `${id ? "Memperbarui" : "Menambahkan"} data ${payload.full_name}`);
            await renderManpower(container, profile, token);
            showNotice("manpowerNotice", bi("Data manpower berhasil disimpan.", "Employee data saved."), "success");
        });
    }        
            


    /* ==================================
       9. MODULE 4: MANAGEMENT PROJECT
    ================================== */
const PROJECT_EXCEL_THEME = {
        navy: "FF0F1F3D",
        navyMid: "FF1E3A5F",
        crimson: "FFB91C2C",
        paleRed: "FFFECDD3",
        white: "FFFFFFFF",
        softBg: "FFF4F7FB",
        zebra: "FFF8FAFC",
        totalBg: "FFE8EEF6",
        border: "FFCBD5E1",
        borderLight: "FFE2E8F0",
        text: "FF1E293B",
        muted: "FF64748B",
        subtitle: "FFCBD5E1",
        statusColors: {
            perencanaan: { fill: "FFF1F5F9", font: "FF475569" },
            berjalan: { fill: "FFDBEAFE", font: "FF1D4ED8" },
            tertunda: { fill: "FFFEF3C7", font: "FFB45309" },
            selesai: { fill: "FFDCFCE7", font: "FF15803D" },
            batal: { fill: "FFFEE2E2", font: "FFB91C2C" }
        }
    };

    function excelColLetter(zeroBasedIndex) {
        let n = zeroBasedIndex;
        let out = "";
        while (n >= 0) {
            out = String.fromCharCode((n % 26) + 65) + out;
            n = Math.floor(n / 26) - 1;
        }
        return out;
    }

    function parseIsoToExcelDate(isoStr) {
        if (!isoStr) return null;
        const raw = String(isoStr).trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
        const [y, m, d] = raw.split("-").map(Number);
        if (!y || !m || !d) return null;
        return new Date(Date.UTC(y, m - 1, d));
    }

    function excelColWchToPx(wch) {
        return Math.round(Number(wch || 10) * 7 + 5);
    }

    function pxToColAnchor(offsetPx, colWidthsWch) {
        let rem = Math.max(0, offsetPx);
        for (let i = 0; i < colWidthsWch.length; i++) {
            const px = excelColWchToPx(colWidthsWch[i]);
            if (rem <= px) return i + (px > 0 ? rem / px : 0);
            rem -= px;
        }
        return colWidthsWch.length;
    }

    function pxToRowAnchor(offsetPx, rowHeightsPt) {
        let rem = Math.max(0, offsetPx);
        for (let i = 0; i < rowHeightsPt.length; i++) {
            const px = Number(rowHeightsPt[i] || 15) * (96 / 72);
            if (rem <= px) return i + (px > 0 ? rem / px : 0);
            rem -= px;
        }
        return rowHeightsPt.length;
    }

    function styleExcelRange(ws, r1, c1, r2, c2, styler) {
        for (let r = r1; r <= r2; r++) {
            for (let c = c1; c <= c2; c++) {
                styler(ws.getRow(r).getCell(c), r, c);
            }
        }
    }

    function estimateWrappedRowHeight(values, colWidths, minH = 22, lineH = 14) {
        let maxLines = 1;
        values.forEach((val, i) => {
            if (val === null || val === undefined || val instanceof Date) return;
            const s = String(val);
            const charsPerLine = Math.max(8, Math.floor((colWidths[i] || 14) * 1.08) - 2);
            const lines = s.split(/\r?\n/).reduce((sum, part) => {
                return sum + Math.max(1, Math.ceil(part.length / charsPerLine));
            }, 0);
            if (lines > maxLines) maxLines = lines;
        });
        return Math.min(180, Math.max(minH, maxLines * lineH + 9));
    }

    async function getLogoWhiteBadgeDataUrl() {
        const { logo } = await getLogoDataUrls();
        if (!logo) return null;
        try {
            const sz = await getImageNaturalSize(logo);
            const padX = 24;
            const padY = 14;
            const c = document.createElement("canvas");
            c.width = Math.max(120, sz.width + padX * 2);
            c.height = Math.max(60, sz.height + padY * 2);
            const ctx = c.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(logo, padX, padY, sz.width, sz.height);
            return { dataUrl: c.toDataURL("image/png"), width: c.width, height: c.height };
        } catch {
            return null;
        }
    }

    function addCorporateBannerToSheet(ws, opts) {
        const { companyName, reportTitle, subtitle, lastColIdx, colWidths, logoBadge, logoImageId } = opts;
        const T = PROJECT_EXCEL_THEME;
        const totalCols = lastColIdx + 1;
        const rowHeights = [20, 27, 19];

        ws.getRow(1).height = rowHeights[0];
        ws.getRow(2).height = rowHeights[1];
        ws.getRow(3).height = rowHeights[2];
        ws.getRow(4).height = 5;
        ws.getRow(5).height = 9;

        let titleStartCol = 1; // 1-based
        const canPlaceLogo = logoBadge && logoImageId !== null && totalCols >= 4;

        if (canPlaceLogo) {
            let logoEndIdx = 0; // 0-based
            let boxPxW = excelColWchToPx(colWidths[0]);
            const maxLogoEnd = Math.min(2, totalCols - 3);
            while (logoEndIdx < maxLogoEnd && boxPxW < 155) {
                logoEndIdx += 1;
                boxPxW += excelColWchToPx(colWidths[logoEndIdx]);
            }
            const logoEndCol = logoEndIdx + 1; // 1-based
            const boxPxH = rowHeights.reduce((s, h) => s + h * (96 / 72), 0);

            ws.mergeCells(1, 1, 3, logoEndCol);
            styleExcelRange(ws, 1, 1, 3, logoEndCol, (cell, r, c) => {
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.white } };
                cell.border = {
                    top: r === 1 ? { style: "medium", color: { argb: T.navy } } : undefined,
                    left: c === 1 ? { style: "medium", color: { argb: T.navy } } : undefined,
                    right: c === logoEndCol ? { style: "thin", color: { argb: T.navy } } : undefined
                };
            });

            const maxW = Math.max(60, boxPxW - 14);
            const maxH = Math.max(36, boxPxH - 14);
            const ratio = logoBadge.width / Math.max(1, logoBadge.height);
            let drawW = maxW;
            let drawH = drawW / ratio;
            if (drawH > maxH) {
                drawH = maxH;
                drawW = drawH * ratio;
            }
            const offsetX = (boxPxW - drawW) / 2;
            const offsetY = (boxPxH - drawH) / 2;

            ws.addImage(logoImageId, {
                tl: {
                    col: pxToColAnchor(offsetX, colWidths),
                    row: pxToRowAnchor(offsetY, rowHeights)
                },
                ext: { width: Math.round(drawW), height: Math.round(drawH) },
                editAs: "oneCell"
            });

            titleStartCol = logoEndCol + 1;
        }

        const bannerEndCol = totalCols;
        ws.mergeCells(1, titleStartCol, 1, bannerEndCol);
        ws.mergeCells(2, titleStartCol, 2, bannerEndCol);
        ws.mergeCells(3, titleStartCol, 3, bannerEndCol);

        styleExcelRange(ws, 1, titleStartCol, 3, bannerEndCol, cell => {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.navy } };
        });

        const c1 = ws.getRow(1).getCell(titleStartCol);
        c1.value = String(companyName || "PT TRIMADARA KARYA NUSANTARA").toUpperCase();
        c1.font = { name: "Calibri", size: 10, bold: true, color: { argb: T.paleRed } };
        c1.alignment = { vertical: "bottom", horizontal: "left", indent: 1 };

        const c2 = ws.getRow(2).getCell(titleStartCol);
        c2.value = reportTitle;
        c2.font = { name: "Calibri", size: 15, bold: true, color: { argb: T.white } };
        c2.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

        const c3 = ws.getRow(3).getCell(titleStartCol);
        c3.value = subtitle;
        c3.font = { name: "Calibri", size: 8.5, italic: true, color: { argb: T.subtitle } };
        c3.alignment = { vertical: "top", horizontal: "left", indent: 1 };

        // Garis aksen merah khas TKN
        ws.mergeCells(4, 1, 4, bannerEndCol);
        styleExcelRange(ws, 4, 1, 4, bannerEndCol, cell => {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.crimson } };
        });
  }

  function getProjectExportColumns(allAtts) {
        const photoCountMap = new Map();
        (allAtts || []).forEach(a => {
            if (!a?.project_id) return;
            photoCountMap.set(a.project_id, (photoCountMap.get(a.project_id) || 0) + 1);
        });

        const getStatusLabel = statusKey => {
            const st = PROJECT_STATUS_LABELS[statusKey];
            return st ? bi(st.id, st.en) : (statusKey || "—");
        };

        const getProgressDecimal = p => {
            if (p.progress !== null && p.progress !== undefined && p.progress !== "") {
                return Math.max(0, Math.min(1, Number(p.progress) / 100));
            }
            if (p.status === "selesai") return 1;
            if (p.status === "berjalan") return 0.5;
            return 0;
        };

        const getDurationDays = p => {
            const s = parseIsoToExcelDate(p.start_date);
            const e = parseIsoToExcelDate(p.end_date);
            if (!s || !e || e < s) return null;
            return Math.round((e - s) / 86400000) + 1;
        };

        return [
            { key: "no", group: "Identitas Projek", label: "No.", width: 6, align: "center", defaultOn: true, compact: true, getValue: (_p, i) => i + 1 },
            { key: "project_code", group: "Identitas Projek", label: "Kode Projek", width: 16, align: "center", defaultOn: true, compact: true, getValue: p => p.project_code || "—" },
            { key: "project_name", group: "Identitas Projek", label: "Nama Projek", width: 32, align: "left", wrap: true, defaultOn: true, compact: true, getValue: p => p.project_name || "—" },
            { key: "category", group: "Identitas Projek", label: "Kategori", width: 18, align: "center", defaultOn: true, compact: true, getValue: p => p.category || "—" },
            { key: "status", group: "Identitas Projek", label: "Status", width: 15, align: "center", isStatus: true, defaultOn: true, compact: true, getValue: p => getStatusLabel(p.status) },
            { key: "progress", group: "Identitas Projek", label: "Progres", width: 11, align: "center", isPercent: true, numFmt: "0%", defaultOn: true, compact: true, getValue: getProgressDecimal },

            { key: "client_name", group: "Kemitraan & Pelaksana", label: "Klien Utama", width: 24, align: "left", wrap: true, defaultOn: true, compact: false, getValue: p => p.client_name || "—" },
            { key: "partner_parties", group: "Kemitraan & Pelaksana", label: "Pihak Bekerjasama / Mitra", width: 28, align: "left", wrap: true, defaultOn: true, compact: true, getValue: p => p.partner_parties || "—" },
            { key: "pic_name", group: "Kemitraan & Pelaksana", label: "PIC", width: 21, align: "left", wrap: true, defaultOn: true, compact: true, getValue: p => p.pic?.full_name || "—" },
            { key: "location", group: "Kemitraan & Pelaksana", label: "Lokasi / Tempat", width: 22, align: "left", wrap: true, defaultOn: true, compact: false, getValue: p => p.location || "—" },

            { key: "start_date", group: "Jadwal & Nilai Kontrak", label: "Tanggal Mulai", width: 15, align: "center", isDate: true, numFmt: "dd mmm yyyy", defaultOn: true, compact: true, getValue: p => parseIsoToExcelDate(p.start_date) || "—" },
            { key: "end_date", group: "Jadwal & Nilai Kontrak", label: "Tanggal Selesai", width: 15, align: "center", isDate: true, numFmt: "dd mmm yyyy", defaultOn: true, compact: true, getValue: p => parseIsoToExcelDate(p.end_date) || "—" },
            { key: "duration_days", group: "Jadwal & Nilai Kontrak", label: "Durasi (Hari)", width: 13, align: "center", isDuration: true, numFmt: '0" Hari"', defaultOn: false, compact: false, getValue: getDurationDays },
            { key: "contract_value", group: "Jadwal & Nilai Kontrak", label: "Nilai Kontrak (Rp)", width: 22, align: "right", isCurrency: true, numFmt: '"Rp "#,##0', defaultOn: true, compact: true, getValue: p => Number(p.contract_value || 0) },

            { key: "project_outcome", group: "Hasil & Dokumentasi", label: "Hasil Projek / Output", width: 34, align: "left", wrap: true, defaultOn: true, compact: false, getValue: p => p.project_outcome || "—" },
            { key: "notes", group: "Hasil & Dokumentasi", label: "Catatan Tambahan", width: 28, align: "left", wrap: true, defaultOn: false, compact: false, getValue: p => p.notes || "—" },
            { key: "photo_count", group: "Hasil & Dokumentasi", label: "Dokumentasi", width: 14, align: "center", isPhotoCount: true, numFmt: '0" Foto"', defaultOn: true, compact: false, getValue: p => photoCountMap.get(p.id) || 0 },
            { key: "show_in_cp", group: "Hasil & Dokumentasi", label: "Tampil di CP", width: 13, align: "center", isBoolBadge: true, defaultOn: false, compact: false, getValue: p => p.show_in_company_profile ? bi("Ya", "Yes") : bi("Tidak", "No") }
        ];
    }

    async function exportProjectsExcelFallback(rowsData, selectedCols, options, profile, kpiInfo) {
        const printedAt = formatDateTime(new Date().toISOString());
        const printedBy = getDisplayName(profile);
        const s1 = [
            ["PT TRIMADARA KARYA NUSANTARA"],
            [(options.title || "LAPORAN DAFTAR PROJEK AKTIF & BERJALAN").toUpperCase()],
            [`Cakupan: ${options.scopeLabel} | Dicetak: ${printedAt} | Oleh: ${printedBy}`],
            [],
            selectedCols.map(c => c.label),
            ...rowsData.map((p, i) => selectedCols.map(c => {
                const v = c.getValue(p, i);
                if (v instanceof Date) return formatDate(v.toISOString());
                if (c.isPercent) return `${Math.round(Number(v || 0) * 100)}%`;
                if (c.isDuration) return v === null ? "—" : `${v} Hari`;
                return v ?? "—";
            }))
        ];
        const sheets = [{ name: "Daftar Projek", rows: s1 }];
        if (options.includeSummary) {
            const s2 = [
                ["RINGKASAN & KPI PROJEK"],
                [`Target Pemasukan ${kpiInfo.year}`, kpiInfo.target],
                [`Realisasi Pemasukan ${kpiInfo.year}`, kpiInfo.yearIncome],
                [],
                ["Status", "Jumlah", "Total Nilai Kontrak (Rp)"],
                ...Object.keys(PROJECT_STATUS_LABELS).map(k => {
                    const hit = rowsData.filter(p => p.status === k);
                    return [
                        bi(PROJECT_STATUS_LABELS[k].id, PROJECT_STATUS_LABELS[k].en),
                        hit.length,
                        hit.reduce((sum, p) => sum + Number(p.contract_value || 0), 0)
                    ];
                })
            ];
            sheets.push({ name: "Ringkasan & KPI", rows: s2 });
        }
        if (downloadWorkbook(`laporan-projek-tkn-${todayISO()}.xlsx`, sheets)) {
            showToast(bi("Excel diunduh dalam mode sederhana karena ExcelJS gagal dimuat.", "Downloaded via fallback SheetJS."), "info");
        }
    }

  async function exportProjectsExcel(rowsData, selectedCols, options, allAtts, kpiInfo, profile) {
        if (!isSuperAdmin(profile?.role)) {
            showToast(bi("Akses unduh laporan Excel khusus akun Super Admin.", "Excel export is restricted to Super Admin."), "error");
            return;
        }
        if (!rowsData.length) {
            showToast(bi("Tidak ada data projek pada cakupan yang dipilih.", "No projects in selected scope."), "error");
            return;
        }
        if (!window.ExcelJS || !window.ExcelJS.Workbook) {
            await exportProjectsExcelFallback(rowsData, selectedCols, options, profile, kpiInfo);
            return;
        }

        showToast(bi("Menyusun laporan Excel profesional...", "Building professional Excel report..."), "info");
        const T = PROJECT_EXCEL_THEME;
        const printedAt = formatDateTime(new Date().toISOString());
        const printedBy = getDisplayName(profile);
        const reportTitle = (options.title || "LAPORAN DAFTAR PROJEK AKTIF & BERJALAN").trim().toUpperCase();

        // Ambil identitas perusahaan terbaru (aman jika gagal)
        let company = { company_name: "PT Trimadara Karya Nusantara", address: "", email: "", phone: "", website: "" };
        try {
            const { data } = await supabaseClient
                .from("company_profile")
                .select("company_name, address, email, phone, website")
                .eq("id", 1)
                .maybeSingle();
            if (data) company = Object.assign(company, data);
        } catch {}

        const wb = new window.ExcelJS.Workbook();
        wb.creator = printedBy;
        wb.company = company.company_name || "PT Trimadara Karya Nusantara";
        wb.title = reportTitle;
        wb.created = new Date();
        wb.modified = new Date();

        const logoBadge = await getLogoWhiteBadgeDataUrl();
        const logoImageId = logoBadge
            ? wb.addImage({ base64: logoBadge.dataUrl, extension: "png" })
            : null;

        const totalCols = selectedCols.length;
        const lastColIdx = totalCols - 1;
        const colIdxMap = new Map(selectedCols.map((c, idx) => [c.key, idx]));
        const colLetterMap = new Map(selectedCols.map((c, idx) => [c.key, excelColLetter(idx)]));

        const photoCountMap = new Map();
        (allAtts || []).forEach(a => {
            if (!a?.project_id) return;
            photoCountMap.set(a.project_id, (photoCountMap.get(a.project_id) || 0) + 1);
        });

        /* =====================================
           SHEET 1: DAFTAR PROJEK
        ===================================== */
        const headerRowNum = 9;
        const firstDataRow = headerRowNum + 1;
        const lastDataRow = headerRowNum + rowsData.length;

        const ws1 = wb.addWorksheet("Daftar Projek", {
            views: [{ state: "frozen", ySplit: headerRowNum, showGridLines: false }],
            pageSetup: {
                paperSize: 9, // A4
                orientation: totalCols <= 6 ? "portrait" : "landscape",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                horizontalCentered: true,
                margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.45, header: 0.2, footer: 0.2 }
            },
            headerFooter: {
                oddFooter: `&L${company.company_name || "PT Trimadara Karya Nusantara"} · Dokumen Internal&RHal &P / &N`
            }
        });
        ws1.pageSetup.printTitlesRow = `${headerRowNum}:${headerRowNum}`;

        // Set lebar kolom dinamis berdasarkan isi & header
        const colWidths = selectedCols.map(col => {
            let maxLen = String(col.label).length + 3;
            if (col.isCurrency) maxLen = Math.max(maxLen, 20);
            if (col.isDate) maxLen = Math.max(maxLen, 14);
            rowsData.forEach((p, i) => {
                const v = col.getValue(p, i);
                if (v === null || v === undefined || v instanceof Date) return;
                const s = col.isCurrency ? formatCurrencyIDR(v) : String(v);
                maxLen = Math.max(maxLen, Math.min(col.width + 6, s.split(/\r?\n/)[0].length + 2));
            });
            return Math.min(Math.max(col.width, maxLen), col.wrap ? Math.max(col.width, 36) : 28);
        });
        ws1.columns = colWidths.map(w => ({ width: w }));

        // Kop surat resmi
        addCorporateBannerToSheet(ws1, {
            companyName: company.company_name,
            reportTitle,
            subtitle: `Business Management System  |  Cakupan: ${options.scopeLabel}  |  Dicetak: ${printedAt}  |  Oleh: ${printedBy}`,
            lastColIdx,
            colWidths,
            logoBadge,
            logoImageId
        });

        // Kartu KPI Eksekutif (Row 6-7)
        const totalProjects = rowsData.length;
        const countRunning = rowsData.filter(p => p.status === "berjalan").length;
        const countCompleted = rowsData.filter(p => p.status === "selesai").length;
        const totalContractVal = rowsData.reduce((s, p) => s + Number(p.contract_value || 0), 0);

        const runningLabel = bi(PROJECT_STATUS_LABELS.berjalan.id, PROJECT_STATUS_LABELS.berjalan.en);
        const completedLabel = bi(PROJECT_STATUS_LABELS.selesai.id, PROJECT_STATUS_LABELS.selesai.en);
        const statusLet = colLetterMap.get("status");
        const valLet = colLetterMap.get("contract_value");
        const nameLet = colLetterMap.get("project_name");
        const codeLet = colLetterMap.get("project_code");
        const firstCountLet = nameLet || codeLet || excelColLetter(0);

        if (totalCols >= 4) {
            const baseSpan = Math.floor(totalCols / 4);
            const remainder = totalCols % 4;
            const spans = [];
            let cur = 1;
            for (let i = 0; i < 4; i++) {
                const w = baseSpan + (i === 3 ? remainder : 0);
                spans.push([cur, cur + w - 1]);
                cur += w;
            }

            const kpiCards = [
                {
                    label: bi("TOTAL PROJEK", "TOTAL PROJECTS"),
                    value: {
                        formula: `COUNTA(${firstCountLet}${firstDataRow}:${firstCountLet}${lastDataRow})`,
                        result: totalProjects
                    },
                    numFmt: '0" Projek"',
                    accent: T.navy
                },
                {
                    label: bi("PROJEK BERJALAN", "IN PROGRESS"),
                    value: statusLet
                        ? { formula: `COUNTIF(${statusLet}${firstDataRow}:${statusLet}${lastDataRow},"${runningLabel}")`, result: countRunning }
                        : countRunning,
                    numFmt: '0" Projek"',
                    accent: "FF2563EB"
                },
                {
                    label: bi("PROJEK SELESAI", "COMPLETED"),
                    value: statusLet
                        ? { formula: `COUNTIF(${statusLet}${firstDataRow}:${statusLet}${lastDataRow},"${completedLabel}")`, result: countCompleted }
                        : countCompleted,
                    numFmt: '0" Projek"',
                    accent: "FF16A34A"
                },
                {
                    label: bi("TOTAL NILAI KONTRAK", "TOTAL CONTRACT VALUE"),
                    value: valLet
                        ? { formula: `SUM(${valLet}${firstDataRow}:${valLet}${lastDataRow})`, result: totalContractVal }
                        : totalContractVal,
                    numFmt: '"Rp "#,##0',
                    accent: T.crimson
                }
            ];

            ws1.getRow(6).height = 17;
            ws1.getRow(7).height = 28;
            ws1.getRow(8).height = 10;

            kpiCards.forEach((card, idx) => {
                const [cStart, cEnd] = spans[idx];
                ws1.mergeCells(6, cStart, 6, cEnd);
                ws1.mergeCells(7, cStart, 7, cEnd);

                styleExcelRange(ws1, 6, cStart, 7, cEnd, (cell, r, c) => {
                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.softBg } };
                    cell.border = {
                        top: r === 6 ? { style: "medium", color: { argb: card.accent } } : undefined,
                        bottom: r === 7 ? { style: "thin", color: { argb: T.border } } : undefined,
                        left: c === cStart ? { style: "thin", color: { argb: T.border } } : undefined,
                        right: c === cEnd ? { style: "thin", color: { argb: T.border } } : undefined
                    };
                });

                const lblCell = ws1.getRow(6).getCell(cStart);
                lblCell.value = card.label;
                lblCell.font = { name: "Calibri", size: 7.5, bold: true, color: { argb: T.muted } };
                lblCell.alignment = { vertical: "bottom", horizontal: "center" };

                const valCell = ws1.getRow(7).getCell(cStart);
                valCell.value = card.value;
                valCell.numFmt = card.numFmt;
                valCell.font = { name: "Calibri", size: idx === 3 ? 12 : 13, bold: true, color: { argb: T.navy } };
                valCell.alignment = { vertical: "middle", horizontal: "center" };
            });
        } else {
            ws1.getRow(6).height = 20;
            ws1.mergeCells(6, 1, 6, totalCols);
            const sumCell = ws1.getRow(6).getCell(1);
            sumCell.value = `Total: ${totalProjects} Projek | Berjalan: ${countRunning} | Selesai: ${countCompleted} | Nilai: ${formatCurrencyIDR(totalContractVal)}`;
            sumCell.font = { name: "Calibri", size: 9, bold: true, color: { argb: T.navy } };
            sumCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.softBg } };
            sumCell.alignment = { vertical: "middle", horizontal: "center" };
            ws1.getRow(7).height = 6;
            ws1.getRow(8).height = 4;
        }

        // Header Tabel (Row 9)
        const hRow = ws1.getRow(headerRowNum);
        hRow.height = 29;
        selectedCols.forEach((col, i) => {
            const cell = hRow.getCell(i + 1);
            cell.value = col.label;
            cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: T.white } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.navy } };
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
            cell.border = {
                top: { style: "thin", color: { argb: T.navy } },
                bottom: { style: "medium", color: { argb: T.crimson } },
                left: { style: "thin", color: { argb: T.navyMid } },
                right: { style: "thin", color: { argb: T.navyMid } }
            };
        });

        // Isi Data Projek
        const startLet = colLetterMap.get("start_date");
        const endLet = colLetterMap.get("end_date");

        rowsData.forEach((p, rIdx) => {
            const rowNum = firstDataRow + rIdx;
            const row = ws1.getRow(rowNum);
            const zebraBg = rIdx % 2 === 1 ? T.zebra : T.white;
            const displayForHeight = [];

            selectedCols.forEach((col, cIdx) => {
                const cell = row.getCell(cIdx + 1);
                const rawVal = col.getValue(p, rIdx);
                displayForHeight.push(rawVal);

                let fillColor = zebraBg;
                let fontColor = T.text;
                let isBold = col.key === "project_name";

                if (col.isDuration && startLet && endLet) {
                    cell.value = {
                        formula: `IF(AND(ISNUMBER(${startLet}${rowNum}),ISNUMBER(${endLet}${rowNum}),${endLet}${rowNum}>=${startLet}${rowNum}),(${endLet}${rowNum}-${startLet}${rowNum})+1,"-")`,
                        result: rawVal !== null ? rawVal : "-"
                    };
                    cell.numFmt = col.numFmt;
                } else if (col.isDuration) {
                    cell.value = rawVal !== null ? rawVal : "—";
                    if (rawVal !== null) cell.numFmt = col.numFmt;
                } else if (col.isStatus) {
                    const stColor = T.statusColors[p.status] || { fill: zebraBg, font: T.text };
                    fillColor = stColor.fill;
                    fontColor = stColor.font;
                    isBold = true;
                    cell.value = rawVal;
                } else if (col.isBoolBadge) {
                    fillColor = p.show_in_company_profile ? "FFDCFCE7" : "FFF1F5F9";
                    fontColor = p.show_in_company_profile ? "FF15803D" : T.muted;
                    isBold = Boolean(p.show_in_company_profile);
                    cell.value = rawVal;
                } else {
                    cell.value = rawVal;
                    if (col.numFmt && (rawVal instanceof Date || typeof rawVal === "number")) {
                        cell.numFmt = col.numFmt;
                    }
                }

                if (col.isCurrency) {
                    fontColor = T.navy;
                    isBold = Number(rawVal || 0) > 0;
                }

                cell.font = { name: "Calibri", size: 9, bold: isBold, color: { argb: fontColor } };
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillColor } };
                cell.alignment = {
                    vertical: "middle",
                    horizontal: col.align || "left",
                    wrapText: Boolean(col.wrap)
                };
                cell.border = {
                    top: { style: "thin", color: { argb: T.borderLight } },
                    bottom: { style: "thin", color: { argb: T.border } },
                    left: { style: "thin", color: { argb: T.borderLight } },
                    right: { style: "thin", color: { argb: T.borderLight } }
                };
            });

            row.height = estimateWrappedRowHeight(displayForHeight, colWidths, 22, 13.5);
        });

        // AutoFilter pada header + seluruh baris data
        ws1.autoFilter = {
            from: { row: headerRowNum, column: 1 },
            to: { row: lastDataRow, column: totalCols }
        };

        // Baris TOTAL
        const totalRowNum = lastDataRow + 1;
        const tRow = ws1.getRow(totalRowNum);
        tRow.height = 25;

        styleExcelRange(ws1, totalRowNum, 1, totalRowNum, totalCols, cell => {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.totalBg } };
            cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: T.navy } };
            cell.alignment = { vertical: "middle", horizontal: "center" };
            cell.border = {
                top: { style: "thin", color: { argb: T.navy } },
                bottom: { style: "double", color: { argb: T.navy } },
                left: { style: "thin", color: { argb: T.border } },
                right: { style: "thin", color: { argb: T.border } }
            };
        });

        const metricKeys = new Set(["contract_value", "progress", "photo_count"]);
        const firstMetricIdx = selectedCols.findIndex(c => metricKeys.has(c.key));
        const labelEndCol = firstMetricIdx > 0 ? firstMetricIdx : (firstMetricIdx === -1 ? totalCols : 0);
        if (labelEndCol >= 1) {
            if (labelEndCol > 1) ws1.mergeCells(totalRowNum, 1, totalRowNum, labelEndCol);
            const tLabelCell = tRow.getCell(1);
            tLabelCell.value = `TOTAL (${totalProjects} ${bi("Projek", "Projects")})`;
            tLabelCell.alignment = { vertical: "middle", horizontal: "right", indent: 1 };
        }

        if (colIdxMap.has("contract_value")) {
            const idx = colIdxMap.get("contract_value");
            const letC = excelColLetter(idx);
            const cell = tRow.getCell(idx + 1);
            cell.value = { formula: `SUM(${letC}${firstDataRow}:${letC}${lastDataRow})`, result: totalContractVal };
            cell.numFmt = '"Rp "#,##0';
            cell.alignment = { vertical: "middle", horizontal: "right" };
            cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: T.crimson } };
        }

        if (colIdxMap.has("progress")) {
            const idx = colIdxMap.get("progress");
            const letP = excelColLetter(idx);
            const avgProg = rowsData.reduce((s, p) => s + selectedCols[idx].getValue(p, 0), 0) / Math.max(1, rowsData.length);
            const cell = tRow.getCell(idx + 1);
            cell.value = { formula: `AVERAGE(${letP}${firstDataRow}:${letP}${lastDataRow})`, result: Number(avgProg.toFixed(4)) };
            cell.numFmt = "0%";
            cell.alignment = { vertical: "middle", horizontal: "center" };
        }

        if (colIdxMap.has("photo_count")) {
            const idx = colIdxMap.get("photo_count");
            const letPh = excelColLetter(idx);
            const totalPhotos = rowsData.reduce((s, p) => s + (photoCountMap.get(p.id) || 0), 0);
            const cell = tRow.getCell(idx + 1);
            cell.value = { formula: `SUM(${letPh}${firstDataRow}:${letPh}${lastDataRow})`, result: totalPhotos };
            cell.numFmt = '0" Foto"';
            cell.alignment = { vertical: "middle", horizontal: "center" };
        }

        // Catatan kaki
        let cursorRow = totalRowNum + 1;
        ws1.getRow(cursorRow).height = 17;
        ws1.mergeCells(cursorRow, 1, cursorRow, totalCols);
        const noteCell = ws1.getRow(cursorRow).getCell(1);
        noteCell.value = `Catatan: Nilai ringkasan dan baris TOTAL dihitung dengan rumus Excel aktif. Gunakan filter pada baris ${headerRowNum} untuk menyaring data. Diekspor dari BMS PT Trimadara Karya Nusantara pada ${printedAt}.`;
        noteCell.font = { name: "Calibri", size: 8, italic: true, color: { argb: T.muted } };
        noteCell.alignment = { vertical: "middle", horizontal: "left" };

        // Blok Tanda Tangan
        if (options.includeSignature && totalCols >= 4) {
            const sigStart = cursorRow + 2;
            const leftEnd = Math.max(2, Math.floor(totalCols / 2));
            const rightStart = Math.min(totalCols - 1, Math.max(leftEnd + 1, totalCols - Math.max(2, Math.floor(totalCols / 3))));

            ws1.getRow(sigStart).height = 16;
            ws1.getRow(sigStart + 1).height = 16;
            ws1.getRow(sigStart + 2).height = 18;
            ws1.getRow(sigStart + 3).height = 18;
            ws1.getRow(sigStart + 4).height = 18;
            ws1.getRow(sigStart + 5).height = 17;
            ws1.getRow(sigStart + 6).height = 15;

            ws1.mergeCells(sigStart, rightStart, sigStart, totalCols);
            const dtCell = ws1.getRow(sigStart).getCell(rightStart);
            dtCell.value = formatDate(todayISO());
            dtCell.font = { name: "Calibri", size: 9, color: { argb: T.text } };
            dtCell.alignment = { vertical: "middle", horizontal: "center" };

            ws1.mergeCells(sigStart + 1, 1, sigStart + 1, leftEnd);
            ws1.mergeCells(sigStart + 5, 1, sigStart + 5, leftEnd);
            ws1.mergeCells(sigStart + 6, 1, sigStart + 6, leftEnd);

            ws1.mergeCells(sigStart + 1, rightStart, sigStart + 1, totalCols);
            ws1.mergeCells(sigStart + 5, rightStart, sigStart + 5, totalCols);
            ws1.mergeCells(sigStart + 6, rightStart, sigStart + 6, totalCols);

            const lLbl = ws1.getRow(sigStart + 1).getCell(1);
            lLbl.value = bi("Disiapkan / Dicetak oleh,", "Prepared by,");
            lLbl.font = { name: "Calibri", size: 9, color: { argb: T.text } };
            lLbl.alignment = { vertical: "middle", horizontal: "center" };

            const lName = ws1.getRow(sigStart + 5).getCell(1);
            lName.value = printedBy;
            lName.font = { name: "Calibri", size: 9.5, bold: true, underline: true, color: { argb: T.navy } };
            lName.alignment = { vertical: "middle", horizontal: "center" };

            const lRole = ws1.getRow(sigStart + 6).getCell(1);
            lRole.value = `Super Admin · ${company.company_name || "PT Trimadara Karya Nusantara"}`;
            lRole.font = { name: "Calibri", size: 8, color: { argb: T.muted } };
            lRole.alignment = { vertical: "top", horizontal: "center" };

            const rLbl = ws1.getRow(sigStart + 1).getCell(rightStart);
            rLbl.value = bi("Mengetahui,", "Acknowledged by,");
            rLbl.font = { name: "Calibri", size: 9, color: { argb: T.text } };
            rLbl.alignment = { vertical: "middle", horizontal: "center" };

            const rName = ws1.getRow(sigStart + 5).getCell(rightStart);
            rName.value = "Direktur / Manajemen";
            rName.font = { name: "Calibri", size: 9.5, bold: true, underline: true, color: { argb: T.navy } };
            rName.alignment = { vertical: "middle", horizontal: "center" };

            const rRole = ws1.getRow(sigStart + 6).getCell(rightStart);
            rRole.value = company.company_name || "PT Trimadara Karya Nusantara";
            rRole.font = { name: "Calibri", size: 8, color: { argb: T.muted } };
            rRole.alignment = { vertical: "top", horizontal: "center" };
        }
    
        /* =====================================
           SHEET 2: RINGKASAN & KPI
        ===================================== */
        if (options.includeSummary) {
            const sWidths = [30, 14, 15, 24, 15, 23];
            const ws2 = wb.addWorksheet("Ringkasan & KPI", {
                views: [{ showGridLines: false }],
                pageSetup: {
                    paperSize: 9,
                    orientation: "landscape",
                    fitToPage: true,
                    fitToWidth: 1,
                    fitToHeight: 0,
                    horizontalCentered: true,
                    margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.45, header: 0.2, footer: 0.2 }
                },
                headerFooter: {
                    oddFooter: `&L${company.company_name || "PT Trimadara Karya Nusantara"} · Ringkasan Eksekutif&RHal &P / &N`
                }
            });
            ws2.columns = sWidths.map(w => ({ width: w }));

            addCorporateBannerToSheet(ws2, {
                companyName: company.company_name,
                reportTitle: bi("RINGKASAN EKSEKUTIF & KPI PROJEK", "EXECUTIVE PROJECT SUMMARY & KPI"),
                subtitle: `Tahun KPI ${kpiInfo.year}  |  Cakupan: ${options.scopeLabel}  |  Dicetak: ${printedAt}`,
                lastColIdx: 5,
                colWidths: sWidths,
                logoBadge,
                logoImageId
            });

            const addSectionTitle = (rowNum, text) => {
                ws2.getRow(rowNum).height = 22;
                ws2.mergeCells(rowNum, 1, rowNum, 6);
                styleExcelRange(ws2, rowNum, 1, rowNum, 6, cell => {
                    cell.border = { bottom: { style: "medium", color: { argb: T.crimson } } };
                });
                const c = ws2.getRow(rowNum).getCell(1);
                c.value = text;
                c.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: T.navy } };
                c.alignment = { vertical: "middle", horizontal: "left" };
            };

            const styleSubHeader = (rowNum, headers) => {
                const r = ws2.getRow(rowNum);
                r.height = 24;
                headers.forEach((txt, i) => {
                    const c = r.getCell(i + 1);
                    c.value = txt;
                    c.font = { name: "Calibri", size: 9, bold: true, color: { argb: T.white } };
                    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.navy } };
                    c.alignment = { vertical: "middle", horizontal: i === 0 ? "left" : "center", wrapText: true };
                    c.border = {
                        top: { style: "thin", color: { argb: T.navy } },
                        bottom: { style: "thin", color: { argb: T.navy } },
                        left: { style: "thin", color: { argb: T.navyMid } },
                        right: { style: "thin", color: { argb: T.navyMid } }
                    };
                });
            };

            // Seksi I: KPI Tahunan
            let rPtr = 6;
            addSectionTitle(rPtr, `I. CAPAIAN KPI PEMASUKAN PERUSAHAAN (${kpiInfo.year})`);
            rPtr += 1;

            ws2.mergeCells(rPtr, 1, rPtr, 3);
            ws2.mergeCells(rPtr, 4, rPtr, 6);
            ws2.getRow(rPtr).height = 22;
            styleExcelRange(ws2, rPtr, 1, rPtr, 6, cell => {
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.navy } };
                cell.font = { name: "Calibri", size: 9, bold: true, color: { argb: T.white } };
                cell.alignment = { vertical: "middle", horizontal: "center" };
            });
            ws2.getRow(rPtr).getCell(1).value = "Indikator KPI";
            ws2.getRow(rPtr).getCell(4).value = "Nilai";
            rPtr += 1;

            const kpiRowsStart = rPtr;
            const kpiEntries = [
                { lbl: `Target Pemasukan Tahunan (${kpiInfo.year})`, val: Number(kpiInfo.target || 0), fmt: '"Rp "#,##0' },
                { lbl: `Realisasi Uang Masuk (${kpiInfo.year})`, val: Number(kpiInfo.yearIncome || 0), fmt: '"Rp "#,##0' },
                {
                    lbl: "Sisa Target Tahun Berjalan",
                    val: { formula: `MAX(0,D${kpiRowsStart}-D${kpiRowsStart + 1})`, result: Math.max(0, Number(kpiInfo.target || 0) - Number(kpiInfo.yearIncome || 0)) },
                    fmt: '"Rp "#,##0'
                },
                {
                    lbl: "Persentase Capaian KPI",
                    val: {
                        formula: `IF(D${kpiRowsStart}>0,D${kpiRowsStart + 1}/D${kpiRowsStart},0)`,
                        result: Number(kpiInfo.target || 0) > 0 ? Number(kpiInfo.yearIncome || 0) / Number(kpiInfo.target) : 0
                    },
                    fmt: "0.0%"
                },
                {
                    lbl: "Total Nilai Kontrak pada Cakupan Laporan",
                    val: valLet
                        ? { formula: `'Daftar Projek'!${valLet}${totalRowNum}`, result: totalContractVal }
                        : totalContractVal,
                    fmt: '"Rp "#,##0',
                    bold: true
                }
            ];

            kpiEntries.forEach((ke, i) => {
                const rr = kpiRowsStart + i;
                ws2.getRow(rr).height = 20;
                ws2.mergeCells(rr, 1, rr, 3);
                ws2.mergeCells(rr, 4, rr, 6);
                const bg = i % 2 === 1 ? T.zebra : T.white;
                styleExcelRange(ws2, rr, 1, rr, 6, cell => {
                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ke.bold ? T.totalBg : bg } };
                    cell.border = {
                        top: { style: "thin", color: { argb: T.borderLight } },
                        bottom: { style: i === kpiEntries.length - 1 ? "medium" : "thin", color: { argb: i === kpiEntries.length - 1 ? T.navy : T.border } },
                        left: { style: "thin", color: { argb: T.borderLight } },
                        right: { style: "thin", color: { argb: T.borderLight } }
                    };
                });
                const cL = ws2.getRow(rr).getCell(1);
                cL.value = ke.lbl;
                cL.font = { name: "Calibri", size: 9.2, bold: Boolean(ke.bold), color: { argb: T.text } };
                cL.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

                const cV = ws2.getRow(rr).getCell(4);
                cV.value = ke.val;
                cV.numFmt = ke.fmt;
                cV.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: i === 3 ? T.crimson : T.navy } };
                cV.alignment = { vertical: "middle", horizontal: "right" };
            });

            // Helper cetak tabel rekap pada Sheet 2
            const renderBreakdownTable = (startRow, sectionTitle, colHeader, groups, sheetRefColLet, useFormula) => {
                addSectionTitle(startRow, sectionTitle);
                const hdrR = startRow + 1;
                styleSubHeader(hdrR, [
                    colHeader,
                    "Jumlah Projek",
                    "% Jumlah",
                    "Total Nilai Kontrak (Rp)",
                    "% Nilai",
                    "Rata-rata / Projek (Rp)"
                ]);

                const dStart = hdrR + 1;
                const dEnd = dStart + groups.length - 1;
                const tRowIdx = dEnd + 1;
                const grandVal = groups.reduce((s, g) => s + g.value, 0);

                groups.forEach((g, idx) => {
                    const rr = dStart + idx;
                    const row = ws2.getRow(rr);
                    row.height = 20;
                    const bg = idx % 2 === 1 ? T.zebra : T.white;
                    const canCrossRef = useFormula && sheetRefColLet && g.rawKey !== "—";

                    const c1 = row.getCell(1);
                    c1.value = g.label;
                    c1.font = { name: "Calibri", size: 9, bold: Boolean(g.color), color: { argb: g.color?.font || T.text } };
                    c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: g.color?.fill || bg } };
                    c1.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

                    const c2 = row.getCell(2);
                    c2.value = canCrossRef
                        ? { formula: `COUNTIF('Daftar Projek'!$${sheetRefColLet}$${firstDataRow}:$${sheetRefColLet}$${lastDataRow},"${String(g.rawKey).replace(/"/g, '""')}")`, result: g.count }
                        : g.count;
                    c2.numFmt = "0";
                    c2.alignment = { vertical: "middle", horizontal: "center" };

                    const c3 = row.getCell(3);
                    c3.value = { formula: `IF($B$${tRowIdx}>0,B${rr}/$B$${tRowIdx},0)`, result: totalProjects > 0 ? g.count / totalProjects : 0 };
                    c3.numFmt = "0.0%";
                    c3.alignment = { vertical: "middle", horizontal: "center" };

                    const c4 = row.getCell(4);
                    c4.value = (canCrossRef && valLet)
                        ? { formula: `SUMIF('Daftar Projek'!$${sheetRefColLet}$${firstDataRow}:$${sheetRefColLet}$${lastDataRow},"${String(g.rawKey).replace(/"/g, '""')}",'Daftar Projek'!$${valLet}$${firstDataRow}:$${valLet}$${lastDataRow})`, result: g.value }
                        : g.value;
                    c4.numFmt = '"Rp "#,##0';
                    c4.alignment = { vertical: "middle", horizontal: "right" };

                    const c5 = row.getCell(5);
                    c5.value = { formula: `IF($D$${tRowIdx}>0,D${rr}/$D$${tRowIdx},0)`, result: grandVal > 0 ? g.value / grandVal : 0 };
                    c5.numFmt = "0.0%";
                    c5.alignment = { vertical: "middle", horizontal: "center" };

                    const c6 = row.getCell(6);
                    c6.value = { formula: `IF(B${rr}>0,D${rr}/B${rr},0)`, result: g.count > 0 ? g.value / g.count : 0 };
                    c6.numFmt = '"Rp "#,##0';
                    c6.alignment = { vertical: "middle", horizontal: "right" };

                    for (let colN = 1; colN <= 6; colN++) {
                        const cell = row.getCell(colN);
                        if (colN > 1) {
                            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
                            cell.font = { name: "Calibri", size: 9, color: { argb: T.text } };
                        }
                        cell.border = {
                            top: { style: "thin", color: { argb: T.borderLight } },
                            bottom: { style: "thin", color: { argb: T.border } },
                            left: { style: "thin", color: { argb: T.borderLight } },
                            right: { style: "thin", color: { argb: T.borderLight } }
                        };
                    }
                });

                // Total baris rekap
                const tr = ws2.getRow(tRowIdx);
                tr.height = 22;
                styleExcelRange(ws2, tRowIdx, 1, tRowIdx, 6, cell => {
                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: T.totalBg } };
                    cell.font = { name: "Calibri", size: 9.2, bold: true, color: { argb: T.navy } };
                    cell.border = {
                        top: { style: "thin", color: { argb: T.navy } },
                        bottom: { style: "double", color: { argb: T.navy } },
                        left: { style: "thin", color: { argb: T.border } },
                        right: { style: "thin", color: { argb: T.border } }
                    };
                });
                tr.getCell(1).value = "TOTAL";
                tr.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };

                tr.getCell(2).value = { formula: `SUM(B${dStart}:B${dEnd})`, result: totalProjects };
                tr.getCell(2).numFmt = "0";
                tr.getCell(2).alignment = { vertical: "middle", horizontal: "center" };

                tr.getCell(3).value = { formula: `IF(B${tRowIdx}>0,SUM(C${dStart}:C${dEnd}),0)`, result: totalProjects > 0 ? 1 : 0 };
                tr.getCell(3).numFmt = "0.0%";
                tr.getCell(3).alignment = { vertical: "middle", horizontal: "center" };

                tr.getCell(4).value = { formula: `SUM(D${dStart}:D${dEnd})`, result: grandVal };
                tr.getCell(4).numFmt = '"Rp "#,##0';
                tr.getCell(4).alignment = { vertical: "middle", horizontal: "right" };
                tr.getCell(4).font = { name: "Calibri", size: 9.2, bold: true, color: { argb: T.crimson } };

                tr.getCell(5).value = { formula: `IF(D${tRowIdx}>0,SUM(E${dStart}:E${dEnd}),0)`, result: grandVal > 0 ? 1 : 0 };
                tr.getCell(5).numFmt = "0.0%";
                tr.getCell(5).alignment = { vertical: "middle", horizontal: "center" };

                tr.getCell(6).value = { formula: `IF(B${tRowIdx}>0,D${tRowIdx}/B${tRowIdx},0)`, result: totalProjects > 0 ? grandVal / totalProjects : 0 };
                tr.getCell(6).numFmt = '"Rp "#,##0';
                tr.getCell(6).alignment = { vertical: "middle", horizontal: "right" };

                return tRowIdx + 2;
            };        

            // Seksi II: Status
            const statusGroups = Object.keys(PROJECT_STATUS_LABELS).map(k => {
                const lbl = bi(PROJECT_STATUS_LABELS[k].id, PROJECT_STATUS_LABELS[k].en);
                const hit = rowsData.filter(p => p.status === k);
                return {
                    rawKey: lbl,
                    label: lbl,
                    count: hit.length,
                    value: hit.reduce((s, p) => s + Number(p.contract_value || 0), 0),
                    color: T.statusColors[k]
                };
            });
            rPtr = renderBreakdownTable(kpiRowsStart + kpiEntries.length + 1, "II. REKAPITULASI BERDASARKAN STATUS PROJEK", "Status Projek", statusGroups, statusLet, Boolean(statusLet));

            // Seksi III: Kategori
            const catMap = new Map();
            rowsData.forEach(p => {
                const raw = String(p.category || "").trim() || "—";
                const cur = catMap.get(raw) || { rawKey: raw, label: raw === "—" ? "Tanpa Kategori" : raw, count: 0, value: 0 };
                cur.count += 1;
                cur.value += Number(p.contract_value || 0);
                catMap.set(raw, cur);
            });
            const catGroups = Array.from(catMap.values()).sort((a, b) => b.value - a.value || b.count - a.count);
            rPtr = renderBreakdownTable(rPtr, "III. REKAPITULASI BERDASARKAN KATEGORI", "Kategori Projek", catGroups, colLetterMap.get("category"), Boolean(colLetterMap.get("category")));

            // Seksi IV: PIC
            const picMap = new Map();
            rowsData.forEach(p => {
                const raw = String(p.pic?.full_name || "").trim() || "—";
                const cur = picMap.get(raw) || { rawKey: raw, label: raw === "—" ? "Belum Ditentukan" : raw, count: 0, value: 0 };
                cur.count += 1;
                cur.value += Number(p.contract_value || 0);
                picMap.set(raw, cur);
            });
            const picGroups = Array.from(picMap.values()).sort((a, b) => b.value - a.value || b.count - a.count);
            rPtr = renderBreakdownTable(rPtr, "IV. REKAPITULASI BERDASARKAN PIC", "Penanggung Jawab (PIC)", picGroups, colLetterMap.get("pic_name"), Boolean(colLetterMap.get("pic_name")));

            ws2.mergeCells(rPtr, 1, rPtr, 6);
            const infoCell = ws2.getRow(rPtr).getCell(1);
            infoCell.value = "Catatan: Angka pada sheet ini terhubung ke sheet 'Daftar Projek' melalui rumus Excel (COUNTIF/SUMIF) dan otomatis diperbarui bila data diubah.";
            infoCell.font = { name: "Calibri", size: 8, italic: true, color: { argb: T.muted } };
            infoCell.alignment = { vertical: "middle", horizontal: "left" };
        }

        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        });
        downloadBlob(blob, `laporan-projek-tkn-${todayISO()}.xlsx`);

        await logActivity("Project", `Mengunduh Laporan Projek Excel (${rowsData.length} data, ${selectedCols.length} kolom)`);
        showToast(bi("Laporan Excel (.xlsx) projek berhasil diunduh.", "Project Excel report downloaded."), "success");
    }

    function openProjectExportModal({ allList, filteredList, hasActiveFilter, allAtts, kpiInfo, profile }) {
        if (!isSuperAdmin(profile?.role)) return;
        const cols = getProjectExportColumns(allAtts);
        const groups = [...new Set(cols.map(c => c.group))];

        const activeOngoingList = allList.filter(p => ["perencanaan", "berjalan", "tertunda"].includes(p.status));
        const runningOnlyList = allList.filter(p => p.status === "berjalan");
        const completedList = allList.filter(p => p.status === "selesai");
        const defaultScope = hasActiveFilter ? "filtered" : "all";

        const bodyHTML = `
            <div class="form-grid" style="margin-bottom:14px;">
                <div class="form-group">
                    <label for="prjExpTitle">${bi("Judul Laporan Excel", "Excel Report Title")}</label>
                    <input type="text" id="prjExpTitle" value="Laporan Daftar Projek Aktif & Berjalan">
                </div>
                <div class="form-group">
                    <label for="prjExpScope">${bi("Cakupan Data Projek", "Project Data Scope")}</label>
                    <select id="prjExpScope">
                        <option value="all" ${defaultScope === "all" ? "selected" : ""}>${bi(`Semua Data Projek (${allList.length} projek)`, `All Projects (${allList.length})`)}</option>
                        <option value="filtered" ${defaultScope === "filtered" ? "selected" : ""}>${bi(`Sesuai Filter/Pencarian Tabel Saat Ini (${filteredList.length} projek)`, `Current Filtered List (${filteredList.length})`)}</option>
                        <option value="active_ongoing">${bi(`Projek Aktif / Belum Selesai (${activeOngoingList.length} projek)`, `Active / Ongoing (${activeOngoingList.length})`)}</option>
                        <option value="running_only">${bi(`Hanya Status Berjalan (${runningOnlyList.length} projek)`, `In Progress Only (${runningOnlyList.length})`)}</option>
                        <option value="completed_only">${bi(`Hanya Status Selesai (${completedList.length} projek)`, `Completed Only (${completedList.length})`)}</option>
                    </select>
                </div>
                <div class="form-group" style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" id="prjExpSummary" checked>
                    <label for="prjExpSummary" style="margin:0;">${bi("Sertakan Sheet \"Ringkasan & KPI\" (Rumus Otomatis)", "Include \"Ringkasan & KPI\" Summary Sheet")}</label>
                </div>
                <div class="form-group" style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" id="prjExpSignature" checked>
                    <label for="prjExpSignature" style="margin:0;">${bi("Sertakan Blok Tanda Tangan Laporan", "Include Signature Block")}</label>
                </div>
            </div>

            <div class="export-preset-bar">
                <strong style="font-size:13px;color:var(--text-strong);">${bi("Pilih Kolom yang Ditampilkan di Excel", "Select Excel Columns")}</strong>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge badge-blue" id="prjExpCountBadge">0 kolom dipilih</span>
                    <button type="button" class="btn btn-secondary btn-xs" id="prjExpSelectAll">${bi("Pilih Semua", "Select All")}</button>
                    <button type="button" class="btn btn-secondary btn-xs" id="prjExpPresetCompact">${bi("Ringkas", "Compact")}</button>
                    <button type="button" class="btn btn-secondary btn-xs" id="prjExpClearAll">${bi("Kosongkan", "Clear")}</button>
                </div>
            </div>

            <div id="prjExpColsWrap">
                ${groups.map(grp => `
                    <div class="export-group-block">
                        <div class="export-group-title">${escapeHTML(grp)}</div>
                        <div class="export-checklist-grid">
                            ${cols.filter(c => c.group === grp).map(c => `
                                <label class="export-check-item">
                                    <input type="checkbox" value="${escapeHTML(c.key)}" data-prj-col ${c.defaultOn ? "checked" : ""}>
                                    <span>${escapeHTML(c.label)}</span>
                                </label>
                            `).join("")}
                        </div>
                    </div>
                `).join("")}
            </div>
        `;

        const footerHTML = `
            <button type="button" class="btn btn-secondary btn-sm" id="prjExpClose">${t("common.close")}</button>
            <button type="button" class="btn btn-primary btn-sm" id="prjExpDoExcel">${bi("Download Excel (.xlsx)", "Download Excel (.xlsx)")}</button>
        `;

        openModal(bi("Download Laporan Projek (Excel)", "Export Projects Report (Excel)"), bodyHTML, footerHTML, "lg");

        const updateCount = () => {
            const cnt = document.querySelectorAll("[data-prj-col]:checked").length;
            const badge = document.getElementById("prjExpCountBadge");
            if (badge) badge.textContent = bi(`${cnt} kolom dipilih`, `${cnt} columns selected`);
        };
        updateCount();

        document.getElementById("prjExpColsWrap")?.addEventListener("change", updateCount);
        document.getElementById("prjExpSelectAll")?.addEventListener("click", () => {
            document.querySelectorAll("[data-prj-col]").forEach(cb => { cb.checked = true; });
            updateCount();
        });
        document.getElementById("prjExpClearAll")?.addEventListener("click", () => {
            document.querySelectorAll("[data-prj-col]").forEach(cb => { cb.checked = false; });
            updateCount();
        });
        document.getElementById("prjExpPresetCompact")?.addEventListener("click", () => {
            const compactSet = new Set(cols.filter(c => c.compact).map(c => c.key));
            document.querySelectorAll("[data-prj-col]").forEach(cb => { cb.checked = compactSet.has(cb.value); });
            updateCount();
        });
        document.getElementById("prjExpClose")?.addEventListener("click", closeModal);

        document.getElementById("prjExpDoExcel")?.addEventListener("click", async () => {
            const picked = new Set(Array.from(document.querySelectorAll("[data-prj-col]:checked")).map(cb => cb.value));
            const selectedCols = cols.filter(c => picked.has(c.key));
            if (!selectedCols.length) {
                showToast(bi("Pilih minimal 1 kolom terlebih dahulu.", "Select at least 1 column first."), "error");
                return;
            }

            const scopeKey = document.getElementById("prjExpScope")?.value || "all";
            const scopeMap = {
                all: { data: allList, label: `Semua Projek (${allList.length})` },
                filtered: { data: filteredList, label: `Sesuai Filter (${filteredList.length})` },
                active_ongoing: { data: activeOngoingList, label: `Projek Aktif / Belum Selesai (${activeOngoingList.length})` },
                running_only: { data: runningOnlyList, label: `Status Berjalan (${runningOnlyList.length})` },
                completed_only: { data: completedList, label: `Status Selesai (${completedList.length})` }
            };
            const chosen = scopeMap[scopeKey] || scopeMap.all;
            if (!chosen.data.length) {
                showToast(bi("Tidak ada data projek pada cakupan yang dipilih.", "No projects in selected scope."), "error");
                return;
            }

            const options = {
                title: document.getElementById("prjExpTitle")?.value || "Laporan Daftar Projek Aktif & Berjalan",
                scopeLabel: chosen.label,
                includeSummary: Boolean(document.getElementById("prjExpSummary")?.checked),
                includeSignature: Boolean(document.getElementById("prjExpSignature")?.checked)
            };

            closeModal();
            await exportProjectsExcel(chosen.data, selectedCols, options, allAtts, kpiInfo, profile);
        });
}
          
    async function renderProjects(container, profile, token) {
        renderLoading(container, t("nav.project"));
        destroyCharts();
        const canEdit = canManageOperations(profile.role);
        const adminMode = isSuperAdmin(profile.role);
        const curYear = new Date().getFullYear();

        const [projRes, empRes, attRes, kpiRes, txRes] = await Promise.allSettled([
            supabaseClient.from("projects").select("*, pic:employees(full_name)").order("created_at", { ascending: false }),
            canEdit ? supabaseClient.from("employees").select("id, full_name").eq("employment_status", "aktif").order("full_name") : Promise.resolve({ data: [] }),
            supabaseClient.from("project_attachments").select("*").order("created_at", { ascending: false }),
            supabaseClient.from("company_kpis").select("*").eq("year", curYear).maybeSingle(),
            supabaseClient.from("finance_transactions").select("tx_type, amount, tx_date")
        ]);

        if (token !== state.activePageToken) return;
        if (projRes.status !== "fulfilled" || projRes.value.error) {
            renderLoadError(container, t("nav.project"), projRes.value?.error?.message || "Error loading projects.");
            return;
        }

        const list = projRes.value.data || [];
        const employees = empRes.status === "fulfilled" ? (empRes.value.data || []) : [];
        const allAtts = (attRes.status === "fulfilled" && !attRes.value.error) ? (attRes.value.data || []) : [];
        const kpiRow = (kpiRes.status === "fulfilled" && !kpiRes.value.error) ? kpiRes.value.data : null;
        const kpiTarget = Number(kpiRow?.annual_revenue_target || 0);
        const txRows = (txRes.status === "fulfilled" && !txRes.value.error) ? (txRes.value.data || []) : [];
        const yearIncome = txRows
            .filter(x => x.tx_type === "pemasukan" && String(x.tx_date || "").startsWith(String(curYear)))
            .reduce((s, x) => s + Number(x.amount || 0), 0);
        const kpiPct = kpiTarget > 0 ? Math.min(100, Math.round((yearIncome / kpiTarget) * 100)) : 0;

        const totalVal = list.reduce((s, p) => s + Number(p.contract_value || 0), 0);
        const finishedList = list.filter(p => p.status === "selesai");
        const statusKeys = Object.keys(PROJECT_STATUS_LABELS);
        const statusCounts = statusKeys.map(k => ({
            key: k,
            label: bi(PROJECT_STATUS_LABELS[k].id, PROJECT_STATUS_LABELS[k].en),
            color: PROJECT_STATUS_LABELS[k].color,
            badge: PROJECT_STATUS_LABELS[k].badge,
            count: list.filter(p => p.status === k).length
        }));

        container.innerHTML = `
            <div class="page-heading">
                <div><h2>${t("nav.project")}</h2><p>${bi("Target KPI tahunan, daftar projek, pihak mitra, statistik status, dan arsip dokumentasi projek selesai.", "Annual KPI target, project tracking, partner institutions, status analytics, and completed archive.")}</p></div>
            </div>
            <div id="projectNotice" class="hidden"></div>

            <!-- KPI PERUSAHAAN TAHUNAN -->
            <div class="kpi-banner">
                <div>
                    <div style="font-size:11px;font-weight:800;color:var(--red);letter-spacing:.7px;text-transform:uppercase;">${bi("KPI Perusahaan Tahunan — Target Uang Masuk", "Annual Company KPI — Revenue Target")} ${curYear}</div>
                    <strong style="font-size:20px;color:var(--text-strong);display:block;margin:4px 0 8px;">
                        ${escapeHTML(formatCurrencyIDR(yearIncome))} <span style="font-size:13px;color:var(--muted);font-weight:600;">/ ${escapeHTML(formatCurrencyIDR(kpiTarget))} (${kpiPct}%)</span>
                    </strong>
                    <div class="progress-track" style="height:12px;"><div class="progress-fill ${kpiPct >= 100 ? "done" : "crimson"}" style="width:${kpiPct}%"></div></div>
                    <div class="form-hint" style="margin-top:6px;">${bi("Sisa target tahun ini", "Remaining target")}: <strong>${escapeHTML(formatCurrencyIDR(Math.max(0, kpiTarget - yearIncome)))}</strong></div>
                </div>
                ${canEdit ? `
                <form id="kpiForm" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;justify-content:flex-end;">
                    <div class="form-group" style="margin:0;width:90px;">
                        <label>${bi("Tahun", "Year")}</label>
                        <input type="number" id="kpiYear" value="${curYear}" min="2020" max="2040">
                    </div>
                    <div class="form-group" style="margin:0;flex:1;min-width:160px;">
                        <label>${bi("Target Uang Masuk (Rp)", "Revenue Target (IDR)")}</label>
                        <input type="number" id="kpiTargetInput" value="${kpiTarget}" min="0" step="100000">
                    </div>
                    <button type="submit" class="btn btn-primary" id="saveKpiBtn">${bi("Simpan KPI", "Save KPI")}</button>
                </form>` : ""}
            </div>

            <div class="stats-grid">
                <div class="stat-card"><span>${bi("Total Project", "Total Projects")}</span><strong>${list.length}</strong></div>
                <div class="stat-card accent-blue"><span>${bi("Berjalan", "In Progress")}</span><strong>${list.filter(p => p.status === "berjalan").length}</strong></div>
                <div class="stat-card accent-green"><span>${bi("Selesai", "Completed")}</span><strong>${finishedList.length}</strong></div>
                <div class="stat-card accent-amber"><span>${bi("Total Nilai Kontrak", "Total Contract Value")}</span><strong>${escapeHTML(formatCurrencyIDR(totalVal))}</strong></div>
            </div>

            <!-- STATISTIK STATUS PROJEK (GRAFIK + PERSENTASE) -->
            <div class="charts-grid-2">
                <div class="chart-box">
                    <h4>${bi("Grafik Progres Projek per Status", "Project Status Distribution")}</h4>
                    <div class="chart-canvas-wrap"><canvas id="chartProjStatus"></canvas></div>
                </div>
                <div class="dashboard-panel" style="margin-bottom:0;">
                    <h4 style="margin-bottom:10px;color:var(--text-strong);">${bi("Persentase Status Projek", "Project Status Percentages")}</h4>
                    <div class="table-wrapper">
                        <table class="data-table compact">
                            <thead><tr><th>Status</th><th>${bi("Jumlah", "Count")}</th><th>${bi("Persentase", "Percentage")}</th></tr></thead>
                            <tbody>
                                ${statusCounts.map(sc => {
                                    const p = list.length ? Math.round((sc.count / list.length) * 100) : 0;
                                    return `<tr>
                                        <td><span class="badge ${sc.badge}">${escapeHTML(sc.label)}</span></td>
                                        <td><strong>${sc.count}</strong></td>
                                        <td style="min-width:130px;">
                                            <div style="display:flex;align-items:center;gap:8px;">
                                                <div class="progress-track" style="flex:1;height:8px;"><div class="progress-fill" style="width:${p}%;background:${sc.color};"></div></div>
                                                <span style="font-size:11.5px;font-weight:700;">${p}%</span>
                                            </div>
                                        </td>
                                    </tr>`;
                                }).join("")}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- FORM TAMBAH / EDIT PROJEK -->
            ${canEdit ? `
            <div class="form-panel hidden" id="projFormPanel">
                <h4 id="projFormTitle">${bi("Tambah Project", "Add Project")}</h4>
                <form id="projForm">
                    <input type="hidden" id="projId">
                    <div class="form-grid-3">
                        <div class="form-group"><label>${bi("Kode Project", "Project Code")}</label><input type="text" id="projCode" placeholder="PRJ-001"></div>
                        <div class="form-group"><label>${bi("Nama Project *", "Project Name *")}</label><input type="text" id="projName" required minlength="2"></div>
                        <div class="form-group"><label>${bi("Klien Utama", "Primary Client")}</label><input type="text" id="projClient" placeholder="Nama instansi / perusahaan"></div>
                        <div class="form-group"><label>${bi("Pihak yang Bekerjasama dengan TKN *", "Partner Institutions with TKN *")}</label><input type="text" id="projPartners" placeholder="${bi("Contoh: Dinas Pendidikan, Kemenag, FKDT, Organisasi", "e.g. Education Dept, Association, School")}"></div>
                        <div class="form-group"><label>${bi("Kategori", "Category")}</label><input type="text" id="projCat" placeholder="LMS / CBT / Pengadaan / Jasa"></div>
                        <div class="form-group"><label>${bi("Nilai Kontrak (Rp)", "Contract Value (IDR)")}</label><input type="number" id="projValue" min="0" step="1000" value="0"></div>
                        <div class="form-group"><label>PIC</label><select id="projPic"><option value="">— ${bi("Pilih PIC", "Select PIC")} —</option>${employees.map(e => `<option value="${escapeHTML(e.id)}">${escapeHTML(e.full_name)}</option>`).join("")}</select></div>
                        <div class="form-group"><label>${bi("Tanggal Mulai", "Start Date")}</label><input type="date" id="projStart" value="${todayISO()}"></div>
                        <div class="form-group"><label>${bi("Tanggal Selesai", "End Date")}</label><input type="date" id="projEnd"></div>
                        <div class="form-group"><label>${bi("Lokasi / Tempat Projek", "Project Location")}</label><input type="text" id="projLocation" placeholder="Kota / Instansi / Alamat"></div>
                        <div class="form-group"><label>Status</label>
                            <select id="projStatus">
                                ${statusKeys.map(k => `<option value="${k}">${escapeHTML(bi(PROJECT_STATUS_LABELS[k].id, PROJECT_STATUS_LABELS[k].en))}</option>`).join("")}
                            </select>
                        </div>
                        <div class="form-group full-width"><label>${bi("Hasil Projek / Output", "Project Outcome")}</label><textarea id="projOutcome" placeholder="${bi("Ringkasan capaian, output, atau dampak projek...", "Summary of deliverables & outcome...")}"></textarea></div>
                        <div class="form-group full-width"><label>${bi("Catatan Tambahan", "Notes")}</label><textarea id="projNotes"></textarea></div>

                        <!-- MUNCUL KETIKA STATUS = SELESAI -->
                        <div class="form-group full-width hidden" id="projDocUploadSection" style="background:var(--surface);padding:14px;border-radius:10px;border:1.5px dashed var(--red);">
                            <label style="color:var(--red);">📸 ${bi("Unggah Foto Dokumentasi Kegiatan (Multi-Foto — Status Selesai)", "Upload Activity Documentation Photos (Multiple — Completed)")}</label>
                            <input type="file" id="projDocFiles" accept="image/*" multiple>
                            <div class="form-hint">${bi("Pilih beberapa foto JPG/PNG/WebP dokumentasi kegiatan. Foto akan masuk ke arsip & bisa ditampilkan di Company Profile.", "Select multiple JPG/PNG/WebP photos to archive & showcase on Company Profile.")}</div>
                            <div id="projExistingPhotos" class="upload-preview-strip"></div>
                        </div>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveProjBtn">${t("common.save")}</button>
                        <button type="button" class="btn btn-secondary" id="cancelProjBtn">${t("common.cancel")}</button>
                    </div>
                </form>
            </div>` : ""}

            <!-- DAFTAR SEMUA PROJEK -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Daftar Projek Aktif & Berjalan", "Project Directory")}</h3>
                    ${(adminMode || canEdit) ? `
                    <div class="form-actions" style="margin-top:0;">
                        ${adminMode ? `<button type="button" class="btn btn-navy btn-sm" id="exportProjectsExcelBtn">${bi("Download Excel", "Export Excel")}</button>` : ""}
                        ${canEdit ? `<button type="button" class="btn btn-primary btn-sm" id="addProjBtn">+ ${bi("Tambah Project", "Add Project")}</button>` : ""}
                    </div>` : ""}
                </div>
                    
                <div class="toolbar">
                    <input type="search" id="projSearch" placeholder="${bi("Cari nama projek, kode, mitra, lokasi...", "Search project, code, partner...")}">
                    <select id="projFilterStatus">
                        <option value="">${bi("Semua Status", "All Status")}</option>
                        ${statusKeys.map(k => `<option value="${k}">${escapeHTML(bi(PROJECT_STATUS_LABELS[k].id, PROJECT_STATUS_LABELS[k].en))}</option>`).join("")}
                    </select>
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>${bi("Projek / Kode", "Project / Code")}</th>
                                <th>${bi("Pihak Bekerjasama", "Partner Parties")}</th>
                                <th>${bi("PIC & Lokasi", "PIC & Location")}</th>
                                <th>${bi("Waktu", "Timeline")}</th>
                                <th>${bi("Nilai Kontrak", "Value")}</th>
                                <th>Status</th>
                                ${canEdit ? `<th>${bi("Aksi", "Actions")}</th>` : ""}
                            </tr>
                        </thead>
                        <tbody id="projTableBody"></tbody>
                    </table>
                </div>
            </div>

            <!-- TABEL ARSIP PROJEK SELESAI & PILIHAN COMPANY PROFILE -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Arsip Projek Selesai & Pilihan Company Profile", "Completed Projects Archive & Company Profile Selection")}</h3>
                    <span class="badge badge-green">${finishedList.length} ${bi("Projek Selesai", "Completed")}</span>
                </div>
                <p style="font-size:12.5px;color:var(--muted);margin-bottom:14px;">
                    ${bi("Centang / aktifkan sakelar untuk memasukkan projek selesai beserta dokumentasinya ke menu Company Profile.", "Toggle switch to showcase a completed project and its photos on the Company Profile page.")}
                </p>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>${bi("Projek & Kode", "Project")}</th>
                                <th>${bi("Waktu & Lokasi", "Timeline & Location")}</th>
                                <th>${bi("Pihak Terlibat & Hasil", "Partners & Outcome")}</th>
                                <th>${bi("Arsip Dokumentasi", "Documentation")}</th>
                                <th>${bi("Tampilkan di Company Profile", "Show in Company Profile")}</th>
                            </tr>
                        </thead>
                        <tbody id="projArchiveBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        registerChart("chartProjStatus", {
            type: "doughnut",
            data: {
                labels: statusCounts.map(s => s.label),
                datasets: [{ data: statusCounts.map(s => s.count), backgroundColor: statusCounts.map(s => s.color), borderWidth: 0 }]
            },
            options: { plugins: { legend: { position: "bottom" } } }
        });

        const tbody = document.getElementById("projTableBody");
        function getFilteredProjects() {
            const q = (document.getElementById("projSearch")?.value || "").toLowerCase().trim();
            const fs = document.getElementById("projFilterStatus")?.value || "";
            return list.filter(p => {
                if (fs && p.status !== fs) return false;
                if (!q) return true;
                return [p.project_name, p.project_code, p.client_name, p.partner_parties, p.location, p.pic?.full_name]
                    .some(v => String(v || "").toLowerCase().includes(q));
            });
        }
        function drawProjects() {
            const rows = getFilteredProjects();
            if (!rows.length) {
                tbody.innerHTML = `<tr><td colspan="${canEdit ? 7 : 6}" class="empty-state">${bi("Belum ada projek yang cocok.", "No matching projects.")}</td></tr>`;
                return;
            }
            tbody.innerHTML = rows.map(p => {
                const st = PROJECT_STATUS_LABELS[p.status] || { id: p.status, en: p.status, badge: "badge-gray" };
                return `<tr>
                    <td><strong>${escapeHTML(p.project_name)}</strong><span class="cell-sub">${escapeHTML(p.project_code || "—")} · ${escapeHTML(p.category || "—")}</span></td>
                    <td>${escapeHTML(p.partner_parties || "—")}<span class="cell-sub">${p.client_name ? "Klien: " + escapeHTML(p.client_name) : ""}</span></td>
                    <td>${escapeHTML(p.pic?.full_name || "—")}<span class="cell-sub">${escapeHTML(p.location || "—")}</span></td>
                    <td>${formatDate(p.start_date)}<span class="cell-sub">s/d ${formatDate(p.end_date)}</span></td>
                    <td><strong>${escapeHTML(formatCurrencyIDR(p.contract_value))}</strong></td>
                    <td><span class="badge ${st.badge}">${escapeHTML(bi(st.id, st.en))}</span></td>
                    ${canEdit ? `<td><div class="cell-actions">
                        <button type="button" class="btn btn-secondary btn-xs" data-paction="edit" data-id="${escapeHTML(p.id)}">${t("common.edit")}</button>
                        ${adminMode ? `<button type="button" class="btn btn-danger btn-xs" data-paction="del" data-id="${escapeHTML(p.id)}">${t("common.delete")}</button>` : ""}
                    </div></td>` : ""}
                </tr>`;
            }).join("");
        }
        drawProjects();
        document.getElementById("projSearch")?.addEventListener("input", drawProjects);
        document.getElementById("projFilterStatus")?.addEventListener("change", drawProjects);
        if (adminMode) {
            document.getElementById("exportProjectsExcelBtn")?.addEventListener("click", () => {
                const q = (document.getElementById("projSearch")?.value || "").trim();
                const fs = document.getElementById("projFilterStatus")?.value || "";
                openProjectExportModal({
                    allList: list,
                    filteredList: getFilteredProjects(),
                    hasActiveFilter: Boolean(q || fs),
                    allAtts,
                    kpiInfo: { year: curYear, target: kpiTarget, yearIncome, pct: kpiPct },
                    profile
                });
            });
        }

        // Archive table
        const archiveBody = document.getElementById("projArchiveBody");
        if (!finishedList.length) {
            archiveBody.innerHTML = `<tr><td colspan="5" class="empty-state">${bi("Belum ada projek berstatus Selesai.", "No completed projects yet.")}</td></tr>`;
        } else {
            archiveBody.innerHTML = finishedList.map(p => {
                const atts = allAtts.filter(a => a.project_id === p.id);
                return `<tr>
                    <td><strong>${escapeHTML(p.project_name)}</strong><span class="cell-sub">${escapeHTML(p.project_code || "—")} · PIC: ${escapeHTML(p.pic?.full_name || "—")}</span></td>
                    <td>${formatDate(p.start_date)} – ${formatDate(p.end_date)}<span class="cell-sub">${escapeHTML(p.location || "—")}</span></td>
                    <td>${escapeHTML(p.partner_parties || p.client_name || "—")}<span class="cell-sub">${escapeHTML((p.project_outcome || p.notes || "—").slice(0, 90))}</span></td>
                    <td>
                        ${atts.length ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            ${atts.slice(0, 3).map(a => `<img src="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" style="width:42px;height:34px;object-fit:cover;border-radius:6px;border:1px solid var(--border);cursor:pointer;" data-arch-img="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" data-cap="${escapeHTML(p.project_name)}">`).join("")}
                            <button type="button" class="btn btn-secondary btn-xs" data-view-gallery="${escapeHTML(p.id)}">${atts.length} ${bi("Foto", "Photos")}</button>
                        </div>` : `<span class="badge badge-amber">${bi("Belum Ada Foto", "No Photos")}</span>`}
                    </td>
                    <td>
                        <label class="switch" title="${bi("Tampilkan di Company Profile", "Show in Company Profile")}">
                            <input type="checkbox" data-toggle-cp="${escapeHTML(p.id)}" ${p.show_in_company_profile ? "checked" : ""} ${canEdit ? "" : "disabled"}>
                            <span class="switch-slider"></span>
                        </label>
                    </td>
                </tr>`;
            }).join("");
        }

        archiveBody.querySelectorAll("[data-arch-img]").forEach(el => el.addEventListener("click", () => openLightbox(el.dataset.archImg, el.dataset.cap)));
        archiveBody.querySelectorAll("[data-view-gallery]").forEach(btn => {
            btn.addEventListener("click", () => {
                const p = list.find(x => x.id === btn.dataset.viewGallery);
                const atts = allAtts.filter(a => a.project_id === btn.dataset.viewGallery);
                openModal(
                    `${bi("Galeri Dokumentasi", "Gallery")}: ${p?.project_name || ""}`,
                    `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;">
                        ${atts.map(a => `<a href="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" target="_blank" rel="noopener"><img src="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" style="width:100%;height:140px;object-fit:cover;border-radius:10px;border:1px solid var(--border);"></a>`).join("")}
                    </div>`,
                    `<button type="button" class="btn btn-secondary btn-sm" id="closeGal">${t("common.close")}</button>`, "lg"
                );
                document.getElementById("closeGal")?.addEventListener("click", closeModal);
            });
        });

        archiveBody.querySelectorAll("[data-toggle-cp]").forEach(chk => {
            chk.addEventListener("change", async () => {
                const pid = chk.dataset.toggleCp;
                const val = chk.checked;
                const { error } = await supabaseClient.from("projects").update({ show_in_company_profile: val }).eq("id", pid);
                if (error) { chk.checked = !val; showToast(error.message, "error"); return; }
                showToast(val ? bi("Projek ditambahkan ke Company Profile.", "Project added to Company Profile.") : bi("Projek disembunyikan dari Company Profile.", "Project removed from Company Profile."), "success");
            });
        });

        if (!canEdit) return;

        // KPI Save
        document.getElementById("kpiForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            const year = Number(document.getElementById("kpiYear").value || curYear);
            const target = Number(document.getElementById("kpiTargetInput").value || 0);
            const { error } = await supabaseClient.from("company_kpis").upsert({
                year, annual_revenue_target: target, updated_by: state.currentUser.id, updated_at: new Date().toISOString()
            }, { onConflict: "year" });
            if (error) { showNotice("projectNotice", error.message, "error"); return; }
            await logActivity("Project KPI", `Mengatur target KPI ${year}: ${formatCurrencyIDR(target)}`);
            await renderProjects(container, profile, token);
            showNotice("projectNotice", bi("Target KPI perusahaan berhasil disimpan.", "Annual KPI saved."), "success");
        });

        // Project Form
        const formPanel = document.getElementById("projFormPanel");
        const docSection = document.getElementById("projDocUploadSection");
        const existingWrap = document.getElementById("projExistingPhotos");
        const statusSel = document.getElementById("projStatus");

        function toggleDocSection() {
            docSection.classList.toggle("hidden", statusSel.value !== "selesai");
        }
        statusSel.addEventListener("change", toggleDocSection);

        function openProjForm(p = null) {
            document.getElementById("projForm").reset();
            document.getElementById("projFormTitle").textContent = p ? bi("Edit Project", "Edit Project") : bi("Tambah Project", "Add Project");
            document.getElementById("projId").value = p?.id || "";
            document.getElementById("projCode").value = p?.project_code || "";
            document.getElementById("projName").value = p?.project_name || "";
            document.getElementById("projClient").value = p?.client_name || "";
            document.getElementById("projPartners").value = p?.partner_parties || "";
            document.getElementById("projCat").value = p?.category || "";
            document.getElementById("projValue").value = Number(p?.contract_value || 0);
            document.getElementById("projPic").value = p?.pic_employee_id || "";
            document.getElementById("projStart").value = p?.start_date || todayISO();
            document.getElementById("projEnd").value = p?.end_date || "";
            document.getElementById("projLocation").value = p?.location || "";
            document.getElementById("projStatus").value = p?.status || "perencanaan";
            document.getElementById("projOutcome").value = p?.project_outcome || "";
            document.getElementById("projNotes").value = p?.notes || "";
            toggleDocSection();

            const curAtts = p ? allAtts.filter(a => a.project_id === p.id) : [];
            existingWrap.innerHTML = curAtts.map(a => `
                <div class="upload-preview-item">
                    <img src="${escapeHTML(getPublicUrl("project-docs", a.file_path))}" alt="">
                    <button type="button" class="upload-preview-del" data-del-att="${escapeHTML(a.id)}" data-del-path="${escapeHTML(a.file_path)}">&times;</button>
                </div>`).join("");
            existingWrap.querySelectorAll("[data-del-att]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    if (!confirm(bi("Hapus foto ini?", "Delete this photo?"))) return;
                    await supabaseClient.from("project_attachments").delete().eq("id", btn.dataset.delAtt);
                    await supabaseClient.storage.from("project-docs").remove([btn.dataset.delPath]);
                    btn.parentElement.remove();
                    showToast(bi("Foto dihapus.", "Photo removed."), "success");
                });
            });
            formPanel.classList.remove("hidden");
            formPanel.scrollIntoView({ behavior: "smooth" });
        }

        document.getElementById("addProjBtn")?.addEventListener("click", () => openProjForm(null));
        document.getElementById("cancelProjBtn")?.addEventListener("click", () => formPanel.classList.add("hidden"));

        tbody.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-paction]");
            if (!btn) return;
            const p = list.find(x => x.id === btn.dataset.id);
            if (!p) return;
            if (btn.dataset.paction === "edit") openProjForm(p);
            else if (btn.dataset.paction === "del" && adminMode) {
                if (!confirm(bi(`Hapus projek "${p.project_name}"?`, `Delete "${p.project_name}"?`))) return;
                const { error } = await supabaseClient.from("projects").delete().eq("id", p.id);
                if (error) { showNotice("projectNotice", error.message, "error"); return; }
                await renderProjects(container, profile, token);
                showNotice("projectNotice", bi("Projek dihapus.", "Project deleted."), "success");
            }
        });

        document.getElementById("projForm").addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("projectNotice", "");
            const id = document.getElementById("projId").value;
            const status = document.getElementById("projStatus").value;
            const payload = {
                project_code: document.getElementById("projCode").value.trim().toUpperCase() || null,
                project_name: document.getElementById("projName").value.trim(),
                client_name: document.getElementById("projClient").value.trim() || null,
                partner_parties: document.getElementById("projPartners").value.trim() || null,
                category: document.getElementById("projCat").value.trim() || null,
                contract_value: Number(document.getElementById("projValue").value || 0),
                pic_employee_id: document.getElementById("projPic").value || null,
                start_date: document.getElementById("projStart").value || null,
                end_date: document.getElementById("projEnd").value || null,
                location: document.getElementById("projLocation").value.trim() || null,
                status,
                progress: status === "selesai" ? 100 : (status === "berjalan" ? 50 : 0),
                project_outcome: document.getElementById("projOutcome").value.trim() || null,
                notes: document.getElementById("projNotes").value.trim() || null
            };
            setButtonLoading("saveProjBtn", true, "...", t("common.save"));
            let savedId = id;
            const res = id
                ? await supabaseClient.from("projects").update(payload).eq("id", id).select("id").single()
                : await supabaseClient.from("projects").insert(payload).select("id").single();

            if (res.error) {
                setButtonLoading("saveProjBtn", false, "...", t("common.save"));
                showNotice("projectNotice", res.error.message, "error");
                return;
            }
            savedId = res.data.id;

            // Upload documentation photos if status is selesai and files selected
            const fileInput = document.getElementById("projDocFiles");
            const files = fileInput?.files ? Array.from(fileInput.files) : [];
            if (status === "selesai" && files.length) {
                for (const file of files) {
                    try {
                        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
                        const path = `${savedId}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                        await uploadFileSafe("project-docs", path, file);
                        await supabaseClient.from("project_attachments").insert({
                            project_id: savedId,
                            file_path: path,
                            file_name: file.name,
                            uploaded_by: state.currentUser.id
                        });
                    } catch (uErr) {
                        showToast(bi("Gagal unggah foto: ", "Photo upload failed: ") + uErr.message, "error");
                    }
                }
            }
            setButtonLoading("saveProjBtn", false, "...", t("common.save"));
            await logActivity("Project", `${id ? "Memperbarui" : "Menambahkan"} projek ${payload.project_name} (${status})`);
            await renderProjects(container, profile, token);
            showNotice("projectNotice", bi("Projek berhasil disimpan.", "Project saved."), "success");
        });
    }

    /* ==================================
       10. MODULE 5: FAT (FINANCE, ACCOUNTING & TAX)
    ================================== */

    function calcWithholdingTax(amount, taxType) {
        const gross = Number(amount || 0);
        if (gross <= 0 || !taxType || taxType === "none") return { dpp: gross, rate: 0, tax: 0, net: gross, label: "Tanpa Potongan" };
        if (taxType === "pph23_2") { const t = Math.round(gross * 0.02); return { dpp: gross, rate: 2, tax: t, net: gross - t, label: "PPh 23 Jasa (2% NPWP)" }; }
        if (taxType === "pph23_4") { const t = Math.round(gross * 0.04); return { dpp: gross, rate: 4, tax: t, net: gross - t, label: "PPh 23 Jasa (4% Non-NPWP)" }; }
        if (taxType === "pph4a2_10") { const t = Math.round(gross * 0.10); return { dpp: gross, rate: 10, tax: t, net: gross - t, label: "PPh 4(2) Sewa Tanah/Bangunan (10%)" }; }
        if (taxType === "pph4a2_175") { const t = Math.round(gross * 0.0175); return { dpp: gross, rate: 1.75, tax: t, net: gross - t, label: "PPh 4(2) Konstruksi Kecil (1,75%)" }; }
        if (taxType === "pph21_freelance") {
            const dpp = gross * 0.5;
            // Tarif progresif Pasal 17 (simplified single payment bracket)
            let tax = 0;
            if (dpp <= 60000000) tax = dpp * 0.05;
            else if (dpp <= 250000000) tax = 3000000 + (dpp - 60000000) * 0.15;
            else if (dpp <= 500000000) tax = 31500000 + (dpp - 250000000) * 0.25;
            else tax = 94000000 + (dpp - 500000000) * 0.30;
            tax = Math.round(tax);
            return { dpp, rate: Number(((tax / gross) * 100).toFixed(2)), tax, net: gross - tax, label: "PPh 21 Freelancer (DPP 50% × Ps.17)" };
        }
        return { dpp: gross, rate: 0, tax: 0, net: gross, label: taxType };
    }

    async function createAutoJournal({ entryDate, description, sourceType, sourceId, lines }) {
        try {
            const jNo = `JRN-${todayISO().replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
            const { data: j, error: jErr } = await supabaseClient.from("fat_journals").insert({
                journal_no: jNo,
                entry_date: entryDate || todayISO(),
                description,
                source_type: sourceType || "manual",
                source_id: sourceId || null,
                created_by: state.currentUser?.id
            }).select("id").single();
            if (jErr || !j) return;
            await supabaseClient.from("fat_journal_lines").insert(lines.map(l => ({
                journal_id: j.id,
                coa_code: l.coa_code,
                coa_name: l.coa_name,
                debit: Number(l.debit || 0),
                kredit: Number(l.kredit || 0),
                memo: l.memo || description
            })));
        } catch (err) { console.warn("Auto-journal skipped:", err); }
    }

    async function exportInvoicePDF(inv, company) {
        if (!window.jspdf?.jsPDF) { showToast("jsPDF belum dimuat.", "error"); return; }
        const { jsPDF } = window.jspdf;
        const { logo } = await getLogoDataUrls();
        const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
        const W = pdf.internal.pageSize.getWidth();

        // Header bar
        pdf.setFillColor(15, 31, 61);
        pdf.rect(0, 0, W, 36, "F");
        pdf.setFillColor(185, 28, 44);
        pdf.rect(0, 36, W, 3, "F");
        if (logo) {
            pdf.setFillColor(255, 255, 255);
            pdf.roundedRect(14, 7, 46, 22, 2, 2, "F");
            pdf.addImage(logo, "PNG", 17, 10, 40, 16);
        }
        pdf.setTextColor(255, 255, 255);
        pdf.setFontSize(22);
        pdf.setFont(undefined, "bold");
        pdf.text("INVOICE", W - 14, 18, { align: "right" });
        pdf.setFontSize(10);
        pdf.setFont(undefined, "normal");
        pdf.text(`No: ${inv.invoice_no}`, W - 14, 25, { align: "right" });
        pdf.text(`Status: ${String(inv.status || "draft").toUpperCase()}`, W - 14, 31, { align: "right" });

        pdf.setTextColor(30, 41, 59);
        pdf.setFontSize(9.5);
        pdf.setFont(undefined, "bold");
        pdf.text("DARI:", 14, 50);
        pdf.setFont(undefined, "normal");
        pdf.text(company?.company_name || "PT Trimadara Karya Nusantara", 14, 55);
        pdf.text(company?.address || "Indonesia", 14, 60, { maxWidth: 80 });
        if (company?.npwp) pdf.text(`NPWP: ${company.npwp}`, 14, 72);

        pdf.setFont(undefined, "bold");
        pdf.text("TAGIHAN KEPADA:", 115, 50);
        pdf.setFont(undefined, "normal");
        pdf.text(inv.client_name || "-", 115, 55);
        if (inv.client_address) pdf.text(inv.client_address, 115, 60, { maxWidth: 80 });
        if (inv.client_npwp) pdf.text(`NPWP: ${inv.client_npwp}`, 115, 72);

        pdf.setFontSize(9);
        pdf.text(`Tanggal Terbit: ${formatDate(inv.issue_date)}`, 14, 83);
        pdf.text(`Jatuh Tempo: ${formatDate(inv.due_date)}`, 115, 83);

        const items = Array.isArray(inv.items_json) ? inv.items_json : [];
        pdf.autoTable({
            startY: 90,
            margin: { left: 14, right: 14 },
            head: [["No", "Deskripsi Item / Jasa", "Qty", "Harga Satuan (Rp)", "Jumlah (Rp)"]],
            body: items.map((it, idx) => [
                idx + 1, it.desc || "-", it.qty || 1,
                formatCurrencyIDR(it.price || 0),
                formatCurrencyIDR((it.qty || 1) * (it.price || 0))
            ]),
            headStyles: { fillColor: [185, 28, 44], textColor: 255 },
            styles: { fontSize: 9, cellPadding: 3 }
        });
        let y = pdf.lastAutoTable.finalY + 8;
        const rx = W - 14;
        pdf.setFontSize(9.5);
        pdf.text(`Subtotal: ${formatCurrencyIDR(inv.subtotal)}`, rx, y, { align: "right" }); y += 6;
        if (inv.ppn_enabled && Number(inv.ppn_amount) > 0) {
            pdf.text(`PPN (${inv.ppn_rate}%): ${formatCurrencyIDR(inv.ppn_amount)}`, rx, y, { align: "right" }); y += 6;
        }
        if (Number(inv.pph_amount) > 0) {
            pdf.text(`Potongan PPh (${inv.pph_type}): -${formatCurrencyIDR(inv.pph_amount)}`, rx, y, { align: "right" }); y += 6;
        }
        pdf.setFillColor(15, 31, 61);
        pdf.rect(W - 88, y - 2, 74, 10, "F");
        pdf.setTextColor(255, 255, 255);
        pdf.setFontSize(10.5);
        pdf.setFont(undefined, "bold");
        pdf.text(`TOTAL: ${formatCurrencyIDR(inv.total_amount)}`, rx - 2, y + 4.8, { align: "right" });

        y += 18;
        pdf.setTextColor(30, 41, 59);
        pdf.setFontSize(9);
        pdf.setFont(undefined, "bold");
        pdf.text("Informasi Pembayaran:", 14, y); y += 5;
        pdf.setFont(undefined, "normal");
        pdf.text(inv.payment_info || "Transfer ke rekening resmi PT Trimadara Karya Nusantara", 14, y, { maxWidth: 110 });
        if (inv.notes) {
            y += 12;
            pdf.text(`Catatan: ${inv.notes}`, 14, y, { maxWidth: 110 });
        }

        pdf.text("Hormat kami,", W - 36, y + 18, { align: "center" });
        pdf.text(company?.company_name || "PT Trimadara Karya Nusantara", W - 36, y + 40, { align: "center" });
        pdf.save(`${inv.invoice_no || "invoice"}.pdf`);
        showToast(bi("Invoice PDF berhasil diunduh.", "Invoice PDF downloaded."), "success");
    }

    async function renderFAT(container, profile, token) {
        renderLoading(container, t("nav.finance"));
        destroyCharts();

        const isAdminFAT = isFatAdmin(profile);
        const isMgmt = isManagementRole(profile.role);
        const canApprove = isApprover(profile.role);
        const canSeeAll = isMgmt || isAdminFAT;
        const staffOnly = !canSeeAll;

        const [cpRes, coaRes, accRes, projRes, expRes, invRes, txRes, taxSetRes] = await Promise.allSettled([
            supabaseClient.from("company_profile").select("*").eq("id", 1).maybeSingle(),
            supabaseClient.from("fat_coa").select("*").order("code"),
            canSeeAll ? supabaseClient.from("fat_cash_accounts").select("*").order("name") : Promise.resolve({ data: [] }),
            supabaseClient.from("projects").select("id, project_name, project_code").order("project_name"),
            supabaseClient.from("fat_expenses").select("*").order("created_at", { ascending: false }),
            supabaseClient.from("fat_invoices").select("*").order("created_at", { ascending: false }),
            canSeeAll ? supabaseClient.from("finance_transactions").select("*, project:projects(project_name)").order("tx_date", { ascending: false }) : Promise.resolve({ data: [] }),
            supabaseClient.from("fat_tax_settings").select("*").eq("id", 1).maybeSingle()
        ]);

        if (token !== state.activePageToken) return;
        const company = (cpRes.status === "fulfilled" && cpRes.value.data) || { company_name: "PT Trimadara Karya Nusantara" };
        const coaList = (coaRes.status === "fulfilled" && !coaRes.value.error && coaRes.value.data?.length) ? coaRes.value.data : DEFAULT_COA;
        const cashAccounts = (accRes.status === "fulfilled" && !accRes.value.error) ? (accRes.value.data || []) : [];
        const projects = (projRes.status === "fulfilled" && !projRes.value.error) ? (projRes.value.data || []) : [];
        const expenses = (expRes.status === "fulfilled" && !expRes.value.error) ? (expRes.value.data || []) : [];
        const invoices = (invRes.status === "fulfilled" && !invRes.value.error) ? (invRes.value.data || []) : [];
        const transactions = (txRes.status === "fulfilled" && !txRes.value.error) ? (txRes.value.data || []) : [];
        const taxSetting = (taxSetRes.status === "fulfilled" && taxSetRes.value.data) || { scheme: "umkm_05", pp55_start_year: 2026, is_pkp: false, ppn_rate: 11, company_npwp: "", default_bank_info: "Bank Mandiri / BCA a.n. PT Trimadara Karya Nusantara" };

        if (staffOnly && state.activeFatTab !== "finance") state.activeFatTab = "finance";

        container.innerHTML = `
            <div class="page-heading">
                <div>
                    <h2>${t("nav.finance")}</h2>
                    <p>${staffOnly
                        ? bi("Ajukan reimbursement biaya, buat draft invoice, dan unggah bukti transaksi.", "Submit expense reimbursements, create draft invoices, and upload receipts.")
                        : bi("Dashboard kas real-time, approval biaya, invoicing PDF, pembukuan otomatis, aset, dan kepatuhan pajak Coretax.", "Real-time cashflow, expense approvals, invoicing, auto-journaling, assets & Coretax tax compliance.")}</p>
                </div>
            </div>
            <div id="fatNotice" class="hidden"></div>

            <div class="tabs-bar">
                <button type="button" class="tab-btn ${state.activeFatTab === "finance" ? "active" : ""}" data-ftab="finance">1. ${bi("Finance & Kas", "Finance & Cash")}</button>
                ${canSeeAll ? `
                <button type="button" class="tab-btn ${state.activeFatTab === "accounting" ? "active" : ""}" data-ftab="accounting">2. ${bi("Accounting & Aset", "Accounting & Assets")}</button>
                <button type="button" class="tab-btn ${state.activeFatTab === "tax" ? "active" : ""}" data-ftab="tax">3. ${bi("Tax (Coretax Ready)", "Tax (Coretax Ready)")}</button>
                ` : ""}
            </div>

            <div id="fatTabBody"></div>
        `;

        container.querySelectorAll("[data-ftab]").forEach(btn => {
            btn.addEventListener("click", () => {
                state.activeFatTab = btn.dataset.ftab;
                renderFAT(container, profile, token);
            });
        });

        const tabBody = document.getElementById("fatTabBody");
        if (state.activeFatTab === "finance") {
            await renderFatFinanceTab(tabBody, { company, coaList, cashAccounts, projects, expenses, invoices, transactions, taxSetting, isAdminFAT, canApprove, canSeeAll, staffOnly, profile, container, token });
        } else if (state.activeFatTab === "accounting" && canSeeAll) {
            await renderFatAccountingTab(tabBody, { company, coaList, cashAccounts, transactions, invoices, expenses, taxSetting, isAdminFAT, canApprove, profile, container, token });
        } else if (state.activeFatTab === "tax" && canSeeAll) {
            await renderFatTaxTab(tabBody, { company, transactions, invoices, expenses, taxSetting, isAdminFAT, profile, container, token });
        }
    }

    async function renderFatFinanceTab(el, ctx) {
        const { company, coaList, cashAccounts, projects, expenses, invoices, transactions, taxSetting, isAdminFAT, canApprove, canSeeAll, staffOnly, container, profile, token } = ctx;

        // Calculate real-time balances per account
        const accountBalances = cashAccounts.map(acc => {
            let bal = Number(acc.opening_balance || 0);
            transactions.forEach(tx => {
                if (tx.cash_account_id === acc.id) {
                    bal += tx.tx_type === "pemasukan" ? Number(tx.amount || 0) : -Number(tx.amount || 0);
                }
            });
            return Object.assign({}, acc, { liveBalance: bal });
        });
        // Transactions without cash_account_id affect total cash
        const unassignedNet = transactions.filter(t => !t.cash_account_id)
            .reduce((s, t) => s + (t.tx_type === "pemasukan" ? Number(t.amount || 0) : -Number(t.amount || 0)), 0);
        const totalBank = accountBalances.filter(a => a.account_type === "bank").reduce((s, a) => s + a.liveBalance, 0);
        const totalPetty = accountBalances.filter(a => a.account_type === "petty_cash").reduce((s, a) => s + a.liveBalance, 0);
        const totalCash = totalBank + totalPetty + unassignedNet;
        const pendingExpensesCount = expenses.filter(e => e.status === "pending").length;
        const totalReceivables = invoices.filter(i => i.status === "sent" || i.status === "overdue").reduce((s, i) => s + Number(i.total_amount || 0), 0);

        el.innerHTML = `
            ${canSeeAll ? `
            <div class="stats-grid">
                <div class="stat-card accent-green"><span>${bi("Total Saldo Kas & Bank Real-Time", "Total Real-Time Cash & Bank")}</span><strong>${escapeHTML(formatCurrencyIDR(totalCash))}</strong><div class="stat-note">Bank: ${escapeHTML(formatCurrencyIDR(totalBank))} · Petty: ${escapeHTML(formatCurrencyIDR(totalPetty))}</div></div>
                <div class="stat-card accent-amber"><span>${bi("Pengajuan Biaya Menunggu", "Pending Expense Approvals")}</span><strong>${pendingExpensesCount}</strong><div class="stat-note">${bi("Menunggu approval Direktur/Komisaris", "Awaiting approval")}</div></div>
                <div class="stat-card accent-blue"><span>${bi("Piutang Berjalan (Unpaid Inv)", "Accounts Receivable")}</span><strong>${escapeHTML(formatCurrencyIDR(totalReceivables))}</strong><div class="stat-note">${invoices.filter(i => i.status === "overdue").length} ${bi("jatuh tempo", "overdue")}</div></div>
                <div class="stat-card"><span>${bi("Kas Kecil (Petty Cash)", "Petty Cash")}</span><strong>${escapeHTML(formatCurrencyIDR(totalPetty))}</strong><div class="stat-note">${isAdminFAT ? `<button type="button" class="text-link-button" id="manageCashAccBtn">${bi("Atur Saldo Awal", "Set Opening Bal")}</button>` : ""}</div></div>
            </div>` : `
            <div class="inline-notice info">
                ${bi("Akses Anda pada modul FAT: mengajukan reimbursement biaya, membuat draft invoice, dan mengunggah bukti transaksi milik Anda sendiri.", "Your FAT access: submit expense reimbursements, create draft invoices, and upload your own receipts.")}
            </div>`}

            <div class="sub-tabs-bar">
                <button type="button" class="sub-tab-btn ${state.activeFatSubTab === "cash" ? "active" : ""}" data-fsub="cash">${bi("Pengajuan & Persetujuan Biaya", "Expense Approval")}</button>
                <button type="button" class="sub-tab-btn ${state.activeFatSubTab === "invoice" ? "active" : ""}" data-fsub="invoice">${bi("Penagihan (Invoice) & Piutang", "Invoicing & AR")}</button>
                ${canSeeAll ? `<button type="button" class="sub-tab-btn ${state.activeFatSubTab === "ledger" ? "active" : ""}" data-fsub="ledger">${bi("Buku Kas / Transaksi Langsung", "Direct Cash Ledger")}</button>` : ""}
            </div>

            <div id="fatSubBody"></div>
        `;

        el.querySelectorAll("[data-fsub]").forEach(btn => {
            btn.addEventListener("click", () => {
                state.activeFatSubTab = btn.dataset.fsub;
                renderFatFinanceTab(el, ctx);
            });
        });

        document.getElementById("manageCashAccBtn")?.addEventListener("click", () => {
            openModal(
                bi("Pengaturan Rekening & Saldo Awal", "Cash Accounts & Opening Balance"),
                `<form id="cashAccForm">
                    ${accountBalances.map(a => `
                        <div class="form-group">
                            <label>${escapeHTML(a.name)} (${a.account_type === "bank" ? "Bank" : "Petty Cash"})</label>
                            <div class="inline-input-group">
                                <input type="text" data-acc-num="${escapeHTML(a.id)}" value="${escapeHTML(a.account_number || "")}" placeholder="No. Rekening">
                                <input type="number" data-acc-bal="${escapeHTML(a.id)}" value="${Number(a.opening_balance || 0)}" step="1000">
                            </div>
                        </div>`).join("")}
                    <div class="form-actions"><button type="submit" class="btn btn-primary">${t("common.save")}</button></div>
                </form>`, "", ""
            );
            document.getElementById("cashAccForm")?.addEventListener("submit", async ev => {
                ev.preventDefault();
                for (const a of accountBalances) {
                    const num = document.querySelector(`[data-acc-num="${a.id}"]`)?.value?.trim() || "";
                    const bal = Number(document.querySelector(`[data-acc-bal="${a.id}"]`)?.value || 0);
                    await supabaseClient.from("fat_cash_accounts").update({ account_number: num, opening_balance: bal, updated_at: new Date().toISOString() }).eq("id", a.id);
                }
                closeModal();
                showToast(bi("Saldo awal diperbarui.", "Opening balance updated."), "success");
                renderFAT(container, profile, token);
            });
        });

        const subBody = document.getElementById("fatSubBody");

        /* ---- SUB-TAB: EXPENSE APPROVAL / REIMBURSEMENT ---- */
        if (state.activeFatSubTab === "cash" || (staffOnly && state.activeFatSubTab === "ledger")) {
            const expenseCoa = coaList.filter(c => c.account_group === "beban" || c.code === "1-201");
            subBody.innerHTML = `
                <div class="form-panel" id="expReqPanel">
                    <h4>${bi("Ajukan Biaya / Reimbursement", "Submit Expense / Reimbursement")}</h4>
                    <form id="fatExpenseForm">
                        <div class="form-grid-3">
                            <div class="form-group"><label>${bi("Tanggal *", "Date *")}</label><input type="date" id="fxDate" value="${todayISO()}" required></div>
                            <div class="form-group"><label>${bi("Kategori Akun (CoA) *", "Account Category (CoA) *")}</label>
                                <select id="fxCoa">${expenseCoa.map(c => `<option value="${escapeHTML(c.code)}">${escapeHTML(c.code)} — ${escapeHTML(c.name)}</option>`).join("")}</select>
                            </div>
                            <div class="form-group"><label>${bi("Nominal Bruto (Rp) *", "Gross Amount (IDR) *")}</label><input type="number" id="fxAmount" min="1" step="100" required></div>
                            <div class="form-group"><label>${bi("Potongan Pajak Otomatis", "Auto Withholding Tax")}</label>
                                <select id="fxTaxType">
                                    <option value="none">${bi("Tanpa Potongan", "No Tax")}</option>
                                    <option value="pph23_2">PPh 23 Jasa (2% NPWP)</option>
                                    <option value="pph23_4">PPh 23 Jasa (4% Non-NPWP)</option>
                                    <option value="pph21_freelance">PPh 21 Freelancer (DPP 50% × Ps.17)</option>
                                    <option value="pph4a2_10">PPh 4(2) Sewa (10%)</option>
                                    <option value="pph4a2_175">PPh 4(2) Konstruksi Kecil (1,75%)</option>
                                </select>
                            </div>
                            <div class="form-group"><label>${bi("Nama Vendor / Penerima", "Vendor / Payee")}</label><input type="text" id="fxVendor" placeholder="Opsional"></div>
                            <div class="form-group"><label>${bi("Terkait Projek", "Related Project")}</label><select id="fxProject"><option value="">— Opsional —</option>${projects.map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.project_name)}</option>`).join("")}</select></div>
                            <div class="form-group full-width"><label>${bi("Deskripsi Keperluan *", "Description *")}</label><input type="text" id="fxDesc" required placeholder="Contoh: Pembelian ATK / Transportasi klien"></div>
                            <div class="form-group"><label>${bi("Foto Struk / Nota / Bukti", "Receipt / Proof Photo")}</label><input type="file" id="fxReceipt" accept="image/*,.pdf"></div>
                            <div class="form-group"><label>${bi("Metode Pembayaran", "Payment Method")}</label><select id="fxMethod"><option>Transfer Bank</option><option>Tunai / Kas Kecil</option><option>QRIS</option></select></div>
                            <div class="form-group"><label>${bi("Ringkasan Bersih Dibayar", "Net Payable Summary")}</label><div id="fxNetPreview" style="height:42px;display:flex;align-items:center;font-weight:800;color:var(--red);">Rp 0</div></div>
                        </div>
                        <div class="form-actions"><button type="submit" class="btn btn-primary" id="submitFxBtn">${bi("Kirim Pengajuan Biaya", "Submit Expense")}</button></div>
                    </form>
                </div>

                <div class="dashboard-panel">
                    <h3>${bi("Daftar Pengajuan & Persetujuan Biaya", "Expense Requests & Approvals")}</h3>
                    <div class="table-wrapper">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>${bi("Tgl / Pengaju", "Date / Requester")}</th>
                                    <th>${bi("Kategori & Deskripsi", "Category & Desc")}</th>
                                    <th>${bi("Bruto / Pajak / Net", "Gross / Tax / Net")}</th>
                                    <th>${bi("Bukti", "Receipt")}</th>
                                    <th>Status</th>
                                    <th>${bi("Aksi", "Actions")}</th>
                                </tr>
                            </thead>
                            <tbody id="fxTableBody"></tbody>
                        </table>
                    </div>
                </div>
            `;

            const updatePreview = () => {
                const amt = Number(document.getElementById("fxAmount")?.value || 0);
                const tt = document.getElementById("fxTaxType")?.value || "none";
                const calc = calcWithholdingTax(amt, tt);
                const elPrev = document.getElementById("fxNetPreview");
                if (elPrev) elPrev.textContent = `${formatCurrencyIDR(calc.net)} ${calc.tax > 0 ? `(Pot. PPh: ${formatCurrencyIDR(calc.tax)})` : ""}`;
            };
            document.getElementById("fxAmount")?.addEventListener("input", updatePreview);
            document.getElementById("fxTaxType")?.addEventListener("change", updatePreview);

            document.getElementById("fatExpenseForm")?.addEventListener("submit", async ev => {
                ev.preventDefault();
                const coaCode = document.getElementById("fxCoa").value;
                const coaObj = coaList.find(c => c.code === coaCode);
                const amt = Number(document.getElementById("fxAmount").value || 0);
                const tt = document.getElementById("fxTaxType").value;
                const calc = calcWithholdingTax(amt, tt);
                let receiptPath = null, receiptName = null;
                const file = document.getElementById("fxReceipt").files?.[0];
                setButtonLoading("submitFxBtn", true, "...", bi("Kirim Pengajuan Biaya", "Submit Expense"));
                try {
                    if (file) {
                        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
                        receiptPath = `${state.currentUser.id}/exp_${Date.now()}.${ext}`;
                        await uploadFileSafe("fat-docs", receiptPath, file);
                        receiptName = file.name;
                    }
                    const { error } = await supabaseClient.from("fat_expenses").insert({
                        requester_id: state.currentUser.id,
                        requester_name: getDisplayName(profile),
                        expense_date: document.getElementById("fxDate").value,
                        coa_code: coaCode,
                        category: coaObj?.name || "Biaya Operasional",
                        description: document.getElementById("fxDesc").value.trim(),
                        amount: amt,
                        tax_type: tt,
                        tax_rate: calc.rate,
                        tax_amount: calc.tax,
                        net_amount: calc.net,
                        vendor_name: document.getElementById("fxVendor").value.trim() || null,
                        project_id: document.getElementById("fxProject").value || null,
                        payment_method: document.getElementById("fxMethod").value,
                        receipt_path: receiptPath,
                        receipt_name: receiptName,
                        status: "pending"
                    });
                    if (error) throw error;
                    await logActivity("FAT", `Pengajuan biaya ${formatCurrencyIDR(amt)} oleh ${getDisplayName(profile)}`);
                    await renderFAT(container, profile, token);
                    showNotice("fatNotice", bi("Pengajuan biaya berhasil dikirim & menunggu persetujuan.", "Expense submitted for approval."), "success");
                } catch (err) {
                    setButtonLoading("submitFxBtn", false, "...", bi("Kirim Pengajuan Biaya", "Submit Expense"));
                    showNotice("fatNotice", err.message, "error");
                }
            });

            const fxb = document.getElementById("fxTableBody");
            if (!expenses.length) {
                fxb.innerHTML = `<tr><td colspan="6" class="empty-state">${bi("Belum ada pengajuan biaya.", "No expense requests yet.")}</td></tr>`;
            } else {
                fxb.innerHTML = expenses.map(x => {
                    const st = EXPENSE_STATUS_LABELS[x.status] || { id: x.status, en: x.status, badge: "badge-gray" };
                    return `<tr>
                        <td>${formatDate(x.expense_date)}<span class="cell-sub">${escapeHTML(x.requester_name)}</span></td>
                        <td><strong>${escapeHTML(x.category)}</strong><span class="cell-sub">${escapeHTML(x.description)}</span></td>
                        <td>${escapeHTML(formatCurrencyIDR(x.amount))}<span class="cell-sub">Net: ${escapeHTML(formatCurrencyIDR(x.net_amount))}${Number(x.tax_amount) > 0 ? ` (PPh ${escapeHTML(formatCurrencyIDR(x.tax_amount))})` : ""}</span></td>
                        <td>${x.receipt_path ? `<button type="button" class="btn btn-secondary btn-xs" data-view-rcpt="${escapeHTML(x.receipt_path)}">${bi("Lihat", "View")}</button>` : "—"}</td>
                        <td><span class="badge ${st.badge}">${escapeHTML(bi(st.id, st.en))}</span></td>
                        <td>
                            <div class="cell-actions">
                                ${x.status === "pending" && canApprove ? `
                                    <button type="button" class="btn btn-success btn-xs" data-fx-act="approve" data-id="${escapeHTML(x.id)}">${bi("Setujui", "Approve")}</button>
                                    <button type="button" class="btn btn-danger btn-xs" data-fx-act="reject" data-id="${escapeHTML(x.id)}">${bi("Tolak", "Reject")}</button>` : ""}
                                ${x.status === "approved" && isAdminFAT ? `
                                    <button type="button" class="btn btn-primary btn-xs" data-fx-act="pay" data-id="${escapeHTML(x.id)}">${bi("Verifikasi & Bayar", "Verify & Pay")}</button>` : ""}
                                ${x.status === "pending" && (x.requester_id === state.currentUser.id || isSuperAdmin(profile.role)) ? `
                                    <button type="button" class="btn btn-danger btn-xs" data-fx-act="del" data-id="${escapeHTML(x.id)}">${t("common.delete")}</button>` : ""}
                            </div>
                        </td>
                    </tr>`;
                }).join("");
            }

            fxb.querySelectorAll("[data-view-rcpt]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const url = await getSignedUrl("fat-docs", btn.dataset.viewRcpt);
                    if (!url) { showToast(bi("Gagal membuka bukti.", "Cannot open receipt."), "error"); return; }
                    if (/\.pdf/i.test(btn.dataset.viewRcpt)) window.open(url, "_blank");
                    else openLightbox(url, bi("Bukti Transaksi / Struk", "Receipt Preview"));
                });
            });

            fxb.querySelectorAll("[data-fx-act]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const x = expenses.find(e => e.id === btn.dataset.id);
                    if (!x) return;
                    const act = btn.dataset.fxAct;
                    if (act === "approve") {
                        await supabaseClient.from("fat_expenses").update({ status: "approved", approved_by: state.currentUser.id, approved_at: new Date().toISOString() }).eq("id", x.id);
                        await logActivity("FAT", `Menyetujui biaya: ${x.description}`);
                        await renderFAT(container, profile, token);
                        showToast(bi("Pengajuan disetujui.", "Expense approved."), "success");
                    } else if (act === "reject") {
                        const reason = prompt(bi("Alasan penolakan:", "Rejection reason:")) || "Ditolak";
                        await supabaseClient.from("fat_expenses").update({ status: "rejected", approval_notes: reason, approved_by: state.currentUser.id, approved_at: new Date().toISOString() }).eq("id", x.id);
                        await renderFAT(container, profile, token);
                        showToast(bi("Pengajuan ditolak.", "Expense rejected."), "info");
                    } else if (act === "del") {
                        if (!confirm(bi("Hapus pengajuan ini?", "Delete this request?"))) return;
                        await supabaseClient.from("fat_expenses").delete().eq("id", x.id);
                        await renderFAT(container, profile, token);
                    } else if (act === "pay") {
                        const defaultAcc = cashAccounts.find(a => x.payment_method?.toLowerCase().includes("tunai") ? a.account_type === "petty_cash" : a.account_type === "bank") || cashAccounts[0];
                        await supabaseClient.from("fat_expenses").update({
                            status: "paid", verified_by: state.currentUser.id, verified_at: new Date().toISOString(),
                            paid_at: new Date().toISOString(), cash_account_id: defaultAcc?.id || null
                        }).eq("id", x.id);
                        // Insert into finance_transactions
                        await supabaseClient.from("finance_transactions").insert({
                            tx_date: todayISO(), tx_type: "pengeluaran", category: x.category, amount: Number(x.net_amount),
                            project_id: x.project_id, payment_method: x.payment_method, description: `[Reimbursement] ${x.description} (${x.requester_name})`,
                            coa_code: x.coa_code, cash_account_id: defaultAcc?.id || null, source_type: "expense", source_id: x.id,
                            receipt_path: x.receipt_path, verified_by: state.currentUser.id, verified_at: new Date().toISOString()
                        });
                        // Auto-journal: Debit Beban, Kredit Kas/Bank (+ Kredit Utang PPh if tax > 0)
                        const cashCoa = defaultAcc?.account_type === "petty_cash" ? { code: "1-101", name: "Kas Kecil (Petty Cash)" } : { code: "1-102", name: "Bank PT" };
                        const jLines = [{ coa_code: x.coa_code || "5-101", coa_name: x.category, debit: Number(x.amount), kredit: 0 }];
                        if (Number(x.tax_amount) > 0) {
                            jLines.push({ coa_code: "2-102", coa_name: "Utang PPh 21 / 23 / 4(2)", debit: 0, kredit: Number(x.tax_amount) });
                        }
                        jLines.push({ coa_code: cashCoa.code, coa_name: cashCoa.name, debit: 0, kredit: Number(x.net_amount) });
                        await createAutoJournal({ entryDate: todayISO(), description: `Pembayaran Biaya: ${x.description}`, sourceType: "expense", sourceId: x.id, lines: jLines });
                        await logActivity("FAT", `Verifikasi & bayar biaya ${formatCurrencyIDR(x.net_amount)} + Auto-Jurnal`);
                        await renderFAT(container, profile, token);
                        showNotice("fatNotice", bi("Biaya diverifikasi, dicatat di buku kas, dan Auto-Jurnal berhasil dibuat.", "Expense verified, recorded, and auto-journaled."), "success");
                    }
                });
            });
        }

        /* ---- SUB-TAB: INVOICING & PIUTANG ---- */
        else if (state.activeFatSubTab === "invoice") {
            const nextNo = `INV/TKN/${new Date().getFullYear()}/${String(invoices.length + 1).padStart(3, "0")}`;
            subBody.innerHTML = `
                <div class="form-panel">
                    <h4>${bi("Buat Invoice Baru / Draft Invoice Resmi PT", "Create New Official PT Invoice")}</h4>
                    <form id="fatInvForm">
                        <div class="form-grid-3">
                            <div class="form-group"><label>${bi("Nomor Invoice *", "Invoice No *")}</label><input type="text" id="ivNo" value="${escapeHTML(nextNo)}" required></div>
                            <div class="form-group"><label>${bi("Nama Klien / Instansi *", "Client Name *")}</label><input type="text" id="ivClient" required></div>
                            <div class="form-group"><label>${bi("Terkait Projek", "Project")}</label><select id="ivProject"><option value="">— Opsional —</option>${projects.map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.project_name)}</option>`).join("")}</select></div>
                            <div class="form-group"><label>${bi("Tanggal Terbit *", "Issue Date *")}</label><input type="date" id="ivIssue" value="${todayISO()}" required></div>
                            <div class="form-group"><label>${bi("Jatuh Tempo *", "Due Date *")}</label><input type="date" id="ivDue" value="${todayISO()}" required></div>
                            <div class="form-group"><label>NPWP Klien</label><input type="text" id="ivNpwp"></div>
                            <div class="form-group full-width"><label>${bi("Alamat Klien", "Client Address")}</label><input type="text" id="ivAddr"></div>
                        </div>

                        <div style="margin:10px 0 6px;font-size:12.5px;font-weight:700;color:var(--text-strong);">${bi("Rincian Item Tagihan", "Invoice Line Items")}</div>
                        <div id="ivItemsWrap">
                            <div class="invoice-item-row">
                                <input type="text" class="iv-desc" placeholder="${bi("Deskripsi barang / jasa", "Item description")}" required style="height:38px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--input-bg);">
                                <input type="number" class="iv-qty" value="1" min="1" style="height:38px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--input-bg);">
                                <input type="number" class="iv-price" value="0" min="0" placeholder="Harga" style="height:38px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--input-bg);">
                                <div class="iv-sub" style="font-weight:700;font-size:12.5px;">Rp 0</div>
                                <button type="button" class="btn btn-danger btn-xs iv-rm">&times;</button>
                            </div>
                        </div>
                        <button type="button" class="btn btn-secondary btn-xs" id="addIvItemBtn" style="margin-bottom:14px;">+ ${bi("Tambah Item", "Add Item")}</button>

                        <div class="form-grid-3">
                            <div class="form-group" style="display:flex;align-items:center;gap:8px;padding-top:20px;">
                                <input type="checkbox" id="ivPpn" ${taxSetting.is_pkp ? "checked" : ""}>
                                <label for="ivPpn" style="margin:0;">${bi("Kenakan PPN", "Apply VAT")} (${taxSetting.ppn_rate || 11}%)</label>
                            </div>
                            <div class="form-group"><label>${bi("Potongan PPh (opsional)", "Withholding PPh")}</label>
                                <select id="ivPph">
                                    <option value="none">Tanpa PPh</option>
                                    <option value="pph23_2">PPh 23 (2%)</option>
                                    <option value="pph4a2_10">PPh 4(2) (10%)</option>
                                </select>
                            </div>
                            <div class="form-group"><label>${bi("Total Tagihan Bersih", "Net Invoice Total")}</label><div id="ivTotalBox" style="height:42px;display:flex;align-items:center;font-weight:800;font-size:17px;color:var(--red);">Rp 0</div></div>
                            <div class="form-group full-width"><label>${bi("Info Pembayaran Bank", "Bank Payment Info")}</label><input type="text" id="ivPayInfo" value="${escapeHTML(taxSetting.default_bank_info || "")}"></div>
                        </div>
                        <div class="form-actions"><button type="submit" class="btn btn-primary" id="saveIvBtn">${bi("Simpan Draft Invoice", "Save Draft Invoice")}</button></div>
                    </form>
                </div>

                <div class="dashboard-panel">
                    <h3>${bi("Daftar Invoice & Piutang", "Invoices & Receivables")}</h3>
                    <div class="table-wrapper">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>No. Invoice</th>
                                    <th>${bi("Klien", "Client")}</th>
                                    <th>${bi("Jatuh Tempo", "Due Date")}</th>
                                    <th>Total</th>
                                    <th>Status</th>
                                    <th>${bi("Aksi", "Actions")}</th>
                                </tr>
                            </thead>
                            <tbody id="ivTableBody"></tbody>
                        </table>
                    </div>
                </div>
            `;

            const itemsWrap = document.getElementById("ivItemsWrap");
            function recalcInv() {
                let subtotal = 0;
                itemsWrap.querySelectorAll(".invoice-item-row").forEach(row => {
                    const q = Number(row.querySelector(".iv-qty")?.value || 0);
                    const p = Number(row.querySelector(".iv-price")?.value || 0);
                    const line = q * p;
                    subtotal += line;
                    const sEl = row.querySelector(".iv-sub");
                    if (sEl) sEl.textContent = formatCurrencyIDR(line);
                });
                const ppnOn = document.getElementById("ivPpn")?.checked;
                const ppnRate = Number(taxSetting.ppn_rate || 11);
                const ppn = ppnOn ? Math.round(subtotal * (ppnRate / 100)) : 0;
                const pph = calcWithholdingTax(subtotal, document.getElementById("ivPph")?.value || "none");
                const grand = subtotal + ppn - pph.tax;
                const box = document.getElementById("ivTotalBox");
                if (box) box.textContent = formatCurrencyIDR(grand);
                return { subtotal, ppnOn, ppnRate, ppn, pphType: document.getElementById("ivPph")?.value || "none", pphRate: pph.rate, pphAmount: pph.tax, total: grand };
            }
            itemsWrap.addEventListener("input", recalcInv);
            itemsWrap.addEventListener("click", e => {
                if (e.target.classList.contains("iv-rm") && itemsWrap.children.length > 1) {
                    e.target.closest(".invoice-item-row")?.remove();
                    recalcInv();
                }
            });
            document.getElementById("ivPpn")?.addEventListener("change", recalcInv);
            document.getElementById("ivPph")?.addEventListener("change", recalcInv);
            document.getElementById("addIvItemBtn")?.addEventListener("click", () => {
                const div = document.createElement("div");
                div.className = "invoice-item-row";
                div.innerHTML = `
                    <input type="text" class="iv-desc" placeholder="Deskripsi" required style="height:38px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--input-bg);">
                    <input type="number" class="iv-qty" value="1" min="1" style="height:38px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--input-bg);">
                    <input type="number" class="iv-price" value="0" min="0" style="height:38px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--input-bg);">
                    <div class="iv-sub" style="font-weight:700;font-size:12.5px;">Rp 0</div>
                    <button type="button" class="btn btn-danger btn-xs iv-rm">&times;</button>`;
                itemsWrap.appendChild(div);
            });

            document.getElementById("fatInvForm")?.addEventListener("submit", async ev => {
                ev.preventDefault();
                const items = Array.from(itemsWrap.querySelectorAll(".invoice-item-row")).map(r => ({
                    desc: r.querySelector(".iv-desc").value.trim(),
                    qty: Number(r.querySelector(".iv-qty").value || 1),
                    price: Number(r.querySelector(".iv-price").value || 0)
                }));
                const c = recalcInv();
                setButtonLoading("saveIvBtn", true, "...", bi("Simpan Draft Invoice", "Save Draft Invoice"));
                const { error } = await supabaseClient.from("fat_invoices").insert({
                    invoice_no: document.getElementById("ivNo").value.trim(),
                    client_name: document.getElementById("ivClient").value.trim(),
                    client_address: document.getElementById("ivAddr").value.trim() || null,
                    client_npwp: document.getElementById("ivNpwp").value.trim() || null,
                    project_id: document.getElementById("ivProject").value || null,
                    issue_date: document.getElementById("ivIssue").value,
                    due_date: document.getElementById("ivDue").value,
                    items_json: items,
                    subtotal: c.subtotal,
                    ppn_enabled: c.ppnOn,
                    ppn_rate: c.ppnRate,
                    ppn_amount: c.ppn,
                    pph_type: c.pphType,
                    pph_rate: c.pphRate,
                    pph_amount: c.pphAmount,
                    total_amount: c.total,
                    status: "draft",
                    payment_info: document.getElementById("ivPayInfo").value.trim() || null,
                    created_by: state.currentUser.id
                });
                setButtonLoading("saveIvBtn", false, "...", bi("Simpan Draft Invoice", "Save Draft Invoice"));
                if (error) { showNotice("fatNotice", error.message, "error"); return; }
                await logActivity("FAT", `Membuat draft invoice ${document.getElementById("ivNo").value.trim()}`);
                await renderFAT(container, profile, token);
                showNotice("fatNotice", bi("Draft invoice berhasil disimpan.", "Draft invoice saved."), "success");
            });

            const ivb = document.getElementById("ivTableBody");
            if (!invoices.length) {
                ivb.innerHTML = `<tr><td colspan="6" class="empty-state">${bi("Belum ada invoice.", "No invoices yet.")}</td></tr>`;
            } else {
                const today = todayISO();
                ivb.innerHTML = invoices.map(inv => {
                    const effStatus = (inv.status === "sent" && inv.due_date < today) ? "overdue" : inv.status;
                    const st = INVOICE_STATUS_LABELS[effStatus] || { id: effStatus, en: effStatus, badge: "badge-gray" };
                    return `<tr>
                        <td><strong>${escapeHTML(inv.invoice_no)}</strong><span class="cell-sub">${formatDate(inv.issue_date)}</span></td>
                        <td>${escapeHTML(inv.client_name)}</td>
                        <td>${formatDate(inv.due_date)}</td>
                        <td><strong>${escapeHTML(formatCurrencyIDR(inv.total_amount))}</strong>${inv.ppn_enabled ? `<span class="cell-sub">incl. PPN ${inv.ppn_rate}%</span>` : ""}</td>
                        <td><span class="badge ${st.badge}">${escapeHTML(bi(st.id, st.en))}</span></td>
                        <td><div class="cell-actions">
                            <button type="button" class="btn btn-navy btn-xs" data-iv-act="pdf" data-id="${escapeHTML(inv.id)}">PDF</button>
                            ${canSeeAll && inv.status === "draft" ? `<button type="button" class="btn btn-secondary btn-xs" data-iv-act="sent" data-id="${escapeHTML(inv.id)}">${bi("Kirim", "Mark Sent")}</button>` : ""}
                            ${(isAdminFAT || canApprove) && inv.status !== "paid" ? `<button type="button" class="btn btn-success btn-xs" data-iv-act="paid" data-id="${escapeHTML(inv.id)}">${bi("Tandai Lunas", "Mark Paid")}</button>` : ""}
                            ${inv.status === "draft" && (inv.created_by === state.currentUser.id || isSuperAdmin(profile.role)) ? `<button type="button" class="btn btn-danger btn-xs" data-iv-act="del" data-id="${escapeHTML(inv.id)}">${t("common.delete")}</button>` : ""}
                        </div></td>
                    </tr>`;
                }).join("");
            }

            ivb.querySelectorAll("[data-iv-act]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const inv = invoices.find(x => x.id === btn.dataset.id);
                    if (!inv) return;
                    const act = btn.dataset.ivAct;
                    if (act === "pdf") exportInvoicePDF(inv, company);
                    else if (act === "sent") {
                        await supabaseClient.from("fat_invoices").update({ status: "sent" }).eq("id", inv.id);
                        await renderFAT(container, profile, token);
                    } else if (act === "del") {
                        if (!confirm(bi("Hapus draft invoice ini?", "Delete this draft invoice?"))) return;
                        await supabaseClient.from("fat_invoices").delete().eq("id", inv.id);
                        await renderFAT(container, profile, token);
                    } else if (act === "paid") {
                        if (!confirm(bi(`Tandai ${inv.invoice_no} LUNAS? Sistem akan otomatis mencatat Kas Masuk & Auto-Jurnal.`, `Mark ${inv.invoice_no} PAID?`))) return;
                        const bankAcc = cashAccounts.find(a => a.account_type === "bank") || cashAccounts[0];
                        await supabaseClient.from("fat_invoices").update({ status: "paid", paid_at: new Date().toISOString(), cash_account_id: bankAcc?.id || null }).eq("id", inv.id);
                        await supabaseClient.from("finance_transactions").insert({
                            tx_date: todayISO(), tx_type: "pemasukan", category: "Pendapatan Invoice", amount: Number(inv.total_amount),
                            project_id: inv.project_id, payment_method: "Transfer Bank", reference_no: inv.invoice_no,
                            description: `Pelunasan Invoice ${inv.invoice_no} — ${inv.client_name}`, coa_code: "4-101",
                            cash_account_id: bankAcc?.id || null, source_type: "invoice", source_id: inv.id,
                            verified_by: state.currentUser.id, verified_at: new Date().toISOString()
                        });
                        // Auto-journal: Debit Bank (+ PPh dibayar dimuka), Kredit Pendapatan (+ Utang PPN)
                        const jLines = [{ coa_code: "1-102", coa_name: "Bank PT", debit: Number(inv.total_amount), kredit: 0 }];
                        if (Number(inv.pph_amount) > 0) jLines.push({ coa_code: "5-107", coa_name: "Beban / Potongan PPh", debit: Number(inv.pph_amount), kredit: 0 });
                        jLines.push({ coa_code: "4-101", coa_name: "Pendapatan Usaha / Proyek", debit: 0, kredit: Number(inv.subtotal) });
                        if (inv.ppn_enabled && Number(inv.ppn_amount) > 0) jLines.push({ coa_code: "2-103", coa_name: "Utang PPN Keluaran", debit: 0, kredit: Number(inv.ppn_amount) });
                        await createAutoJournal({ entryDate: todayISO(), description: `Pelunasan Invoice ${inv.invoice_no}`, sourceType: "invoice", sourceId: inv.id, lines: jLines });
                        await logActivity("FAT", `Invoice ${inv.invoice_no} lunas + Auto-Jurnal`);
                        await renderFAT(container, profile, token);
                        showNotice("fatNotice", bi("Invoice lunas, Kas Masuk & Auto-Jurnal otomatis tercatat.", "Invoice paid, cash & auto-journal recorded."), "success");
                    }
                });
            });
        }

        /* ---- SUB-TAB: BUKU KAS / TRANSAKSI LANGSUNG ---- */
        else if (state.activeFatSubTab === "ledger" && canSeeAll) {
            const totalIn = transactions.filter(t => t.tx_type === "pemasukan").reduce((s, t) => s + Number(t.amount || 0), 0);
            const totalOut = transactions.filter(t => t.tx_type === "pengeluaran").reduce((s, t) => s + Number(t.amount || 0), 0);
            subBody.innerHTML = `
                <div class="stats-grid-3">
                    <div class="stat-card accent-green"><span>${bi("Total Pemasukan", "Total Income")}</span><strong class="text-positive">${escapeHTML(formatCurrencyIDR(totalIn))}</strong></div>
                    <div class="stat-card"><span>${bi("Total Pengeluaran", "Total Expenses")}</span><strong class="text-negative">${escapeHTML(formatCurrencyIDR(totalOut))}</strong></div>
                    <div class="stat-card accent-blue"><span>${bi("Arus Kas Bersih", "Net Cash Flow")}</span><strong>${escapeHTML(formatCurrencyIDR(totalIn - totalOut))}</strong></div>
                </div>
                ${isAdminFAT ? `
                <div class="form-panel">
                    <h4>${bi("Input Transaksi Kas Langsung (+ Auto-Jurnal)", "Direct Cash Transaction (+ Auto-Journal)")}</h4>
                    <form id="txDirectForm">
                        <div class="form-grid-3">
                            <div class="form-group"><label>${bi("Tanggal *", "Date *")}</label><input type="date" id="txDDate" value="${todayISO()}" required></div>
                            <div class="form-group"><label>${bi("Jenis *", "Type *")}</label><select id="txDType"><option value="pemasukan">${bi("Pemasukan", "Income")}</option><option value="pengeluaran">${bi("Pengeluaran", "Expense")}</option></select></div>
                            <div class="form-group"><label>${bi("Nominal (Rp) *", "Amount (IDR) *")}</label><input type="number" id="txDAmount" min="1" step="100" required></div>
                            <div class="form-group"><label>${bi("Akun CoA", "CoA Account")}</label><select id="txDCoa">${coaList.map(c => `<option value="${escapeHTML(c.code)}">${escapeHTML(c.code)} — ${escapeHTML(c.name)}</option>`).join("")}</select></div>
                            <div class="form-group"><label>${bi("Rekening Kas/Bank", "Cash/Bank Account")}</label><select id="txDAcc">${cashAccounts.map(a => `<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}</option>`).join("")}</select></div>
                            <div class="form-group"><label>${bi("Terkait Projek", "Project")}</label><select id="txDProj"><option value="">—</option>${projects.map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.project_name)}</option>`).join("")}</select></div>
                            <div class="form-group full-width"><label>${bi("Deskripsi *", "Description *")}</label><input type="text" id="txDDesc" required></div>
                        </div>
                        <div class="form-actions"><button type="submit" class="btn btn-primary" id="saveTxDBtn">${t("common.save")}</button></div>
                    </form>
                </div>` : ""}
                <div class="dashboard-panel">
                    <h3>${bi("Buku Transaksi Kas & Bank", "Cash & Bank Transaction Ledger")}</h3>
                    <div class="table-wrapper">
                        <table class="data-table">
                            <thead><tr><th>${bi("Tanggal", "Date")}</th><th>${bi("Jenis", "Type")}</th><th>${bi("Kategori & Deskripsi", "Category & Desc")}</th><th>${bi("Projek", "Project")}</th><th>${bi("Nominal", "Amount")}</th></tr></thead>
                            <tbody>
                                ${transactions.length ? transactions.map(t => `<tr>
                                    <td>${formatDate(t.tx_date)}</td>
                                    <td><span class="badge ${t.tx_type === "pemasukan" ? "badge-green" : "badge-red"}">${t.tx_type === "pemasukan" ? bi("Masuk", "In") : bi("Keluar", "Out")}</span></td>
                                    <td><strong>${escapeHTML(t.category || "—")}</strong><span class="cell-sub">${escapeHTML(t.description || "")}</span></td>
                                    <td>${escapeHTML(t.project?.project_name || "—")}</td>
                                    <td class="${t.tx_type === "pemasukan" ? "text-positive" : "text-negative"}">${escapeHTML(formatCurrencyIDR(t.amount))}</td>
                                </tr>`).join("") : `<tr><td colspan="5" class="empty-state">${t("common.noData")}</td></tr>`}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
            document.getElementById("txDirectForm")?.addEventListener("submit", async ev => {
                ev.preventDefault();
                const type = document.getElementById("txDType").value;
                const amt = Number(document.getElementById("txDAmount").value || 0);
                const coaCode = document.getElementById("txDCoa").value;
                const coaObj = coaList.find(c => c.code === coaCode);
                const accId = document.getElementById("txDAcc").value || null;
                const accObj = cashAccounts.find(a => a.id === accId);
                const desc = document.getElementById("txDDesc").value.trim();
                const date = document.getElementById("txDDate").value;
                const { data, error } = await supabaseClient.from("finance_transactions").insert({
                    tx_date: date, tx_type: type, category: coaObj?.name || "Umum", amount: amt,
                    project_id: document.getElementById("txDProj").value || null, description: desc,
                    coa_code: coaCode, cash_account_id: accId, source_type: "manual"
                }).select("id").single();
                if (error) { showNotice("fatNotice", error.message, "error"); return; }
                const cashCoa = accObj?.account_type === "petty_cash" ? { code: "1-101", name: "Kas Kecil (Petty Cash)" } : { code: "1-102", name: "Bank PT" };
                const lines = type === "pemasukan"
                    ? [{ coa_code: cashCoa.code, coa_name: cashCoa.name, debit: amt, kredit: 0 }, { coa_code: coaCode, coa_name: coaObj?.name || "Pendapatan", debit: 0, kredit: amt }]
                    : [{ coa_code: coaCode, coa_name: coaObj?.name || "Beban", debit: amt, kredit: 0 }, { coa_code: cashCoa.code, coa_name: cashCoa.name, debit: 0, kredit: amt }];
                await createAutoJournal({ entryDate: date, description: desc, sourceType: "transaction", sourceId: data?.id, lines });
                await renderFAT(container, profile, token);
                showNotice("fatNotice", bi("Transaksi & Auto-Jurnal tersimpan.", "Transaction & auto-journal saved."), "success");
            });
        }
    }


    /* ---- FAT TAB 2: ACCOUNTING & ASSETS ---- */
    async function renderFatAccountingTab(el, ctx) {
        const { company, coaList, cashAccounts, transactions, invoices, expenses, isAdminFAT, container, profile, token } = ctx;
        const [jRes, jlRes, bmRes, astRes] = await Promise.allSettled([
            supabaseClient.from("fat_journals").select("*").order("entry_date", { ascending: false }).limit(100),
            supabaseClient.from("fat_journal_lines").select("*"),
            supabaseClient.from("fat_bank_mutations").select("*").order("mutation_date", { ascending: false }).limit(100),
            supabaseClient.from("fat_assets").select("*").order("acquisition_date", { ascending: false })
        ]);
        const journals = (jRes.status === "fulfilled" && !jRes.value.error) ? (jRes.value.data || []) : [];
        const jLines = (jlRes.status === "fulfilled" && !jlRes.value.error) ? (jlRes.value.data || []) : [];
        const mutations = (bmRes.status === "fulfilled" && !bmRes.value.error) ? (bmRes.value.data || []) : [];
        const assets = (astRes.status === "fulfilled" && !astRes.value.error) ? (astRes.value.data || []) : [];

        // Depreciation calc helper
        const calcAsset = (a) => {
            const cost = Number(a.acquisition_cost || 0);
            const res = Number(a.residual_value || 0);
            const life = Math.max(1, Number(a.useful_life_months || 12));
            const monthly = Math.max(0, (cost - res) / life);
            const acq = new Date(String(a.acquisition_date || todayISO()).slice(0, 10) + "T00:00:00");
            const now = new Date();
            const monthsElapsed = Math.max(0, Math.min(life, (now.getFullYear() - acq.getFullYear()) * 12 + (now.getMonth() - acq.getMonth())));
            const accum = Math.min(cost - res, monthly * monthsElapsed);
            const bookValue = Math.max(res, cost - accum);
            return { monthly: Math.round(monthly), monthsElapsed, accum: Math.round(accum), bookValue: Math.round(bookValue) };
        };

        // Financial Statements Calculation (All-time or filtered year)
        const stmtYear = state.cache.stmtYear || String(new Date().getFullYear());
        const yrTx = transactions.filter(t => String(t.tx_date || "").startsWith(stmtYear));
        const revTotal = yrTx.filter(t => t.tx_type === "pemasukan").reduce((s, t) => s + Number(t.amount || 0), 0);
        const hppTotal = yrTx.filter(t => t.tx_type === "pengeluaran" && (t.coa_code === "5-103" || /stok|hpp/i.test(t.category || ""))).reduce((s, t) => s + Number(t.amount || 0), 0);
        const salTotal = yrTx.filter(t => t.tx_type === "pengeluaran" && (t.coa_code === "5-102" || /gaji|tunjangan/i.test(t.category || ""))).reduce((s, t) => s + Number(t.amount || 0), 0);
        const taxExpTotal = yrTx.filter(t => t.tx_type === "pengeluaran" && (t.coa_code === "5-107" || /pajak/i.test(t.category || ""))).reduce((s, t) => s + Number(t.amount || 0), 0);
        const otherOpex = yrTx.filter(t => t.tx_type === "pengeluaran").reduce((s, t) => s + Number(t.amount || 0), 0) - hppTotal - salTotal - taxExpTotal;
        const depTotal = assets.filter(a => a.status === "aktif").reduce((s, a) => s + calcAsset(a).monthly, 0) * Math.max(1, Math.min(12, new Date().getMonth() + 1));
        const netIncome = revTotal - hppTotal - salTotal - otherOpex - taxExpTotal - depTotal;

        const cashTotal = cashAccounts.reduce((s, a) => s + Number(a.opening_balance || 0), 0) +
            transactions.reduce((s, t) => s + (t.tx_type === "pemasukan" ? Number(t.amount || 0) : -Number(t.amount || 0)), 0);
        const arTotal = invoices.filter(i => i.status === "sent" || i.status === "overdue").reduce((s, i) => s + Number(i.total_amount || 0), 0);
        const fixedNet = assets.filter(a => a.status === "aktif").reduce((s, a) => s + calcAsset(a).bookValue, 0);
        const totalAssets = cashTotal + arTotal + fixedNet;
        const unpaidExp = expenses.filter(e => e.status === "approved").reduce((s, e) => s + Number(e.net_amount || 0), 0);
        const taxPayable = expenses.filter(e => e.status === "paid").reduce((s, e) => s + Number(e.tax_amount || 0), 0);
        const totalLiab = unpaidExp + taxPayable;
        const equity = totalAssets - totalLiab;

        const totalDebit = jLines.reduce((s, l) => s + Number(l.debit || 0), 0);
        const totalKredit = jLines.reduce((s, l) => s + Number(l.kredit || 0), 0);

        el.innerHTML = `
            <!-- LAPORAN KEUANGAN STANDAR -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Laporan Keuangan Standar", "Standard Financial Statements")} (${stmtYear})</h3>
                    <div class="form-actions" style="margin-top:0;">
                        <select id="stmtYearSel" style="height:32px;padding:0 8px;border-radius:7px;border:1px solid var(--border);background:var(--input-bg);">
                            ${[2024, 2025, 2026, 2027].map(y => `<option value="${y}" ${String(y) === stmtYear ? "selected" : ""}>${y}</option>`).join("")}
                        </select>
                        <button type="button" class="btn btn-primary btn-sm" id="dlFinPdfBtn">PDF</button>
                        <button type="button" class="btn btn-navy btn-sm" id="dlFinXlsBtn">Excel</button>
                    </div>
                </div>
                <div class="statement-grid">
                    <div class="statement-card">
                        <h4>${bi("Laba Rugi (Income Statement)", "Income Statement")}</h4>
                        <div class="stmt-line"><span>${bi("Pendapatan Usaha", "Revenue")}</span><strong class="text-positive">${formatCurrencyIDR(revTotal)}</strong></div>
                        <div class="stmt-line"><span>${bi("HPP / Pembelian Stok", "COGS")}</span><span>(${formatCurrencyIDR(hppTotal)})</span></div>
                        <div class="stmt-line"><span>${bi("Gaji & Tunjangan", "Salaries")}</span><span>(${formatCurrencyIDR(salTotal)})</span></div>
                        <div class="stmt-line"><span>${bi("Beban Operasional Lain", "Other OpEx")}</span><span>(${formatCurrencyIDR(Math.max(0, otherOpex))})</span></div>
                        <div class="stmt-line"><span>${bi("Est. Penyusutan Aset", "Est. Depreciation")}</span><span>(${formatCurrencyIDR(depTotal)})</span></div>
                        <div class="stmt-line"><span>${bi("Beban Pajak", "Tax Expense")}</span><span>(${formatCurrencyIDR(taxExpTotal)})</span></div>
                        <div class="stmt-line total"><span>${bi("Laba / (Rugi) Bersih", "Net Income")}</span><span class="${netIncome >= 0 ? "text-positive" : "text-negative"}">${formatCurrencyIDR(netIncome)}</span></div>
                    </div>
                    <div class="statement-card">
                        <h4>${bi("Neraca (Balance Sheet)", "Balance Sheet")}</h4>
                        <div class="stmt-line"><span>${bi("Kas & Bank", "Cash & Bank")}</span><strong>${formatCurrencyIDR(cashTotal)}</strong></div>
                        <div class="stmt-line"><span>${bi("Piutang Usaha (AR)", "Receivables")}</span><span>${formatCurrencyIDR(arTotal)}</span></div>
                        <div class="stmt-line"><span>${bi("Aset Tetap (Nilai Buku)", "Fixed Assets Net")}</span><span>${formatCurrencyIDR(fixedNet)}</span></div>
                        <div class="stmt-line total"><span>${bi("Total Aset", "Total Assets")}</span><span>${formatCurrencyIDR(totalAssets)}</span></div>
                        <div class="stmt-line"><span>${bi("Utang Reimbursement", "Payables")}</span><span>${formatCurrencyIDR(unpaidExp)}</span></div>
                        <div class="stmt-line"><span>${bi("Utang Pajak PPh", "Tax Payable")}</span><span>${formatCurrencyIDR(taxPayable)}</span></div>
                        <div class="stmt-line total"><span>${bi("Ekuitas Bersih (Modal+Laba)", "Total Equity")}</span><span>${formatCurrencyIDR(equity)}</span></div>
                    </div>
                    <div class="statement-card">
                        <h4>${bi("Arus Kas (Cash Flow)", "Cash Flow Statement")}</h4>
                        <div class="stmt-line"><span>${bi("Arus Kas Masuk (Operasi)", "Cash Inflow")}</span><strong class="text-positive">${formatCurrencyIDR(revTotal)}</strong></div>
                        <div class="stmt-line"><span>${bi("Arus Kas Keluar (Operasi)", "Cash Outflow")}</span><span class="text-negative">(${formatCurrencyIDR(hppTotal + salTotal + Math.max(0, otherOpex) + taxExpTotal)})</span></div>
                        <div class="stmt-line"><span>${bi("Investasi (Perolehan Aset)", "Investing (Assets)")}</span><span>(${formatCurrencyIDR(assets.reduce((s, a) => s + Number(a.acquisition_cost || 0), 0))})</span></div>
                        <div class="stmt-line total"><span>${bi("Saldo Kas Akhir Real-Time", "Ending Cash Balance")}</span><span>${formatCurrencyIDR(cashTotal)}</span></div>
                    </div>
                </div>
            </div>

            <!-- REKONSILIASI MUTASI BANK (IMPORT CSV) -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Rekonsiliasi Mutasi Bank (Import CSV)", "Bank Mutation Reconciliation (CSV)")}</h3>
                    ${isAdminFAT ? `
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                        <input type="file" id="bankCsvInput" accept=".csv" style="font-size:12px;">
                        <button type="button" class="btn btn-primary btn-sm" id="autoMatchBankBtn">${bi("Auto-Match", "Auto-Match")}</button>
                    </div>` : ""}
                </div>
                <p class="form-hint" style="margin-bottom:10px;">${bi("Format CSV umum: Tanggal, Deskripsi, Debit/Keluar, Kredit/Masuk (atau Jumlah dengan tanda +/-). Mendukung BCA/Mandiri/BRI/BNI.", "Standard CSV: Date, Description, Debit, Credit (or signed Amount).")}</p>
                <div class="table-wrapper">
                    <table class="data-table compact">
                        <thead><tr><th>${bi("Tanggal", "Date")}</th><th>${bi("Deskripsi Bank", "Bank Desc")}</th><th>${bi("Arah", "Dir")}</th><th>${bi("Nominal", "Amount")}</th><th>Status</th>${isAdminFAT ? `<th>Aksi</th>` : ""}</tr></thead>
                        <tbody>
                            ${mutations.length ? mutations.map(m => `<tr>
                                <td>${formatDate(m.mutation_date)}</td>
                                <td>${escapeHTML(m.description)}</td>
                                <td><span class="badge ${m.direction === "in" ? "badge-green" : "badge-red"}">${m.direction === "in" ? "CR / Masuk" : "DB / Keluar"}</span></td>
                                <td><strong>${formatCurrencyIDR(m.amount)}</strong></td>
                                <td><span class="badge ${m.match_status === "matched" ? "badge-green" : "badge-amber"}">${m.match_status === "matched" ? bi("Cocok", "Matched") : bi("Belum Tercatat", "Unmatched")}</span></td>
                                ${isAdminFAT ? `<td>${m.match_status !== "matched" ? `<button type="button" class="btn btn-secondary btn-xs" data-bm-record="${escapeHTML(m.id)}">${bi("Catat ke Sistem", "Record")}</button>` : "✓"}</td>` : ""}
                            </tr>`).join("") : `<tr><td colspan="${isAdminFAT ? 6 : 5}" class="empty-state">${bi("Belum ada mutasi bank diimpor.", "No bank mutations imported.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- DAFTAR ASET & PENYUSUTAN -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Daftar Aset & Penyusutan Bulanan", "Fixed Assets & Monthly Depreciation")}</h3>
                    ${isAdminFAT ? `<div class="form-actions" style="margin-top:0;">
                        <button type="button" class="btn btn-primary btn-sm" id="addAssetBtn">+ ${bi("Tambah Aset", "Add Asset")}</button>
                        <button type="button" class="btn btn-navy btn-sm" id="postDepJournalBtn">${bi("Jurnal Penyusutan Bulan Ini", "Post Monthly Dep")}</button>
                    </div>` : ""}
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead><tr><th>${bi("Nama / Kode Aset", "Asset")}</th><th>${bi("Tgl Perolehan", "Acquired")}</th><th>${bi("Harga Beli", "Cost")}</th><th>${bi("Penyusutan/Bln", "Monthly Dep")}</th><th>${bi("Akumulasi", "Accum.")}</th><th>${bi("Nilai Buku", "Book Value")}</th>${isAdminFAT ? `<th>Aksi</th>` : ""}</tr></thead>
                        <tbody>
                            ${assets.length ? assets.map(a => {
                                const d = calcAsset(a);
                                return `<tr>
                                    <td><strong>${escapeHTML(a.asset_name)}</strong><span class="cell-sub">${escapeHTML(a.asset_code || "—")} · ${escapeHTML(a.category || "")} (${a.useful_life_months} bln)</span></td>
                                    <td>${formatDate(a.acquisition_date)}</td>
                                    <td>${formatCurrencyIDR(a.acquisition_cost)}</td>
                                    <td>${formatCurrencyIDR(d.monthly)}</td>
                                    <td>${formatCurrencyIDR(d.accum)}</td>
                                    <td><strong>${formatCurrencyIDR(d.bookValue)}</strong></td>
                                    ${isAdminFAT ? `<td><button type="button" class="btn btn-danger btn-xs" data-del-asset="${escapeHTML(a.id)}">${t("common.delete")}</button></td>` : ""}
                                </tr>`;
                            }).join("") : `<tr><td colspan="${isAdminFAT ? 7 : 6}" class="empty-state">${bi("Belum ada data aset tetap.", "No fixed assets recorded.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- AUTO-JOURNALING & COA -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Jurnal Umum Otomatis (Auto-Journaling)", "General Journal (Auto-Journaling)")}</h3>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                        <span class="badge ${Math.abs(totalDebit - totalKredit) < 1 ? "badge-green" : "badge-red"}">
                            Debit: ${formatCurrencyIDR(totalDebit)} | Kredit: ${formatCurrencyIDR(totalKredit)}
                        </span>
                        ${isAdminFAT ? `<button type="button" class="btn btn-secondary btn-sm" id="viewCoaBtn">${bi("Lihat CoA", "View CoA")}</button>` : ""}
                    </div>
                </div>
                <div class="table-wrapper">
                    <table class="data-table compact">
                        <thead><tr><th>${bi("No. Jurnal / Tgl", "Journal No / Date")}</th><th>${bi("Keterangan", "Description")}</th><th>${bi("Akun CoA", "Account")}</th><th>Debit</th><th>Kredit</th></tr></thead>
                        <tbody>
                            ${jLines.length ? journals.slice(0, 40).flatMap(j => {
                                const lines = jLines.filter(l => l.journal_id === j.id);
                                return lines.map((l, idx) => `<tr>
                                    <td>${idx === 0 ? `<strong>${escapeHTML(j.journal_no)}</strong><span class="cell-sub">${formatDate(j.entry_date)}</span>` : ""}</td>
                                    <td>${idx === 0 ? escapeHTML(j.description) : ""}</td>
                                    <td>${escapeHTML(l.coa_code)} — ${escapeHTML(l.coa_name)}</td>
                                    <td>${Number(l.debit) > 0 ? formatCurrencyIDR(l.debit) : "—"}</td>
                                    <td>${Number(l.kredit) > 0 ? formatCurrencyIDR(l.kredit) : "—"}</td>
                                </tr>`);
                            }).join("") : `<tr><td colspan="5" class="empty-state">${bi("Belum ada entri jurnal. Jurnal dibuat otomatis saat Invoice Lunas / Biaya Dibayar / Transaksi Kas dicatat.", "No journal entries yet.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        document.getElementById("stmtYearSel")?.addEventListener("change", function () {
            state.cache.stmtYear = this.value;
            renderFatAccountingTab(el, ctx);
        });
        document.getElementById("viewCoaBtn")?.addEventListener("click", () => {
            openModal(
                "Chart of Accounts (CoA) — PT Trimadara Karya Nusantara",
                `<div class="table-wrapper"><table class="data-table compact"><thead><tr><th>Kode</th><th>Nama Akun</th><th>Kelompok</th><th>Saldo Normal</th></tr></thead><tbody>
                    ${coaList.map(c => `<tr><td><strong>${escapeHTML(c.code)}</strong></td><td>${escapeHTML(c.name)}</td><td>${escapeHTML(c.account_group)}</td><td>${escapeHTML(c.normal_balance)}</td></tr>`).join("")}
                </tbody></table></div>`,
                `<button type="button" class="btn btn-secondary btn-sm" id="closeCoa">${t("common.close")}</button>`, "lg"
            );
            document.getElementById("closeCoa")?.addEventListener("click", closeModal);
        });

        // Exports: Financial Statements PDF & Excel
        document.getElementById("dlFinPdfBtn")?.addEventListener("click", () => {
            if (!window.jspdf?.jsPDF) return;
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF({ unit: "mm", format: "a4" });
            pdf.setFillColor(15, 31, 61); pdf.rect(0, 0, 210, 22, "F");
            pdf.setTextColor(255); pdf.setFontSize(13); pdf.setFont(undefined, "bold");
            pdf.text(`LAPORAN KEUANGAN TAHUN ${stmtYear} — PT TRIMADARA KARYA NUSANTARA`, 14, 14);
            pdf.autoTable({
                startY: 30,
                head: [["Laba Rugi", "Nilai (Rp)"]],
                body: [
                    ["Pendapatan Usaha", formatCurrencyIDR(revTotal)],
                    ["HPP / Pembelian Stok", `-${formatCurrencyIDR(hppTotal)}`],
                    ["Gaji & Tunjangan", `-${formatCurrencyIDR(salTotal)}`],
                    ["Beban Operasional Lain", `-${formatCurrencyIDR(Math.max(0, otherOpex))}`],
                    ["Estimasi Penyusutan", `-${formatCurrencyIDR(depTotal)}`],
                    ["Beban Pajak", `-${formatCurrencyIDR(taxExpTotal)}`],
                    ["LABA / (RUGI) BERSIH", formatCurrencyIDR(netIncome)]
                ],
                headStyles: { fillColor: [185, 28, 44] }
            });
            pdf.autoTable({
                startY: pdf.lastAutoTable.finalY + 10,
                head: [["Neraca (Posisi Keuangan)", "Nilai (Rp)"]],
                body: [
                    ["Kas & Bank Real-Time", formatCurrencyIDR(cashTotal)],
                    ["Piutang Usaha", formatCurrencyIDR(arTotal)],
                    ["Aset Tetap (Nilai Buku)", formatCurrencyIDR(fixedNet)],
                    ["TOTAL ASET", formatCurrencyIDR(totalAssets)],
                    ["Utang Reimbursement & Pajak", formatCurrencyIDR(totalLiab)],
                    ["EKUITAS BERSIH", formatCurrencyIDR(equity)]
                ],
                headStyles: { fillColor: [15, 31, 61] }
            });
            pdf.save(`laporan-keuangan-tkn-${stmtYear}.pdf`);
            showToast(bi("Laporan Keuangan PDF diunduh.", "Financial report PDF downloaded."), "success");
        });

        document.getElementById("dlFinXlsBtn")?.addEventListener("click", () => {
            downloadWorkbook(`laporan-keuangan-tkn-${stmtYear}.xlsx`, [
                {
                    name: "Laba Rugi",
                    rows: [["Pos", "Nilai (Rp)"], ["Pendapatan Usaha", revTotal], ["HPP", -hppTotal], ["Gaji", -salTotal], ["Beban Operasional", -Math.max(0, otherOpex)], ["Penyusutan", -depTotal], ["Pajak", -taxExpTotal], ["Laba Bersih", netIncome]]
                },
                {
                    name: "Neraca",
                    rows: [["Pos", "Nilai (Rp)"], ["Kas & Bank", cashTotal], ["Piutang Usaha", arTotal], ["Aset Tetap Net", fixedNet], ["Total Aset", totalAssets], ["Total Kewajiban", totalLiab], ["Total Ekuitas", equity]]
                },
                {
                    name: "Jurnal Umum",
                    rows: [["No Jurnal", "Tanggal", "Keterangan", "Kode Akun", "Nama Akun", "Debit", "Kredit"],
                        ...journals.flatMap(j => jLines.filter(l => l.journal_id === j.id).map(l => [j.journal_no, j.entry_date, j.description, l.coa_code, l.coa_name, l.debit, l.kredit]))]
                }
            ]);
            showToast(bi("Excel Laporan Keuangan diunduh.", "Financial Excel downloaded."), "success");
        });

        if (!isAdminFAT) return;

        // Add Asset modal
        document.getElementById("addAssetBtn")?.addEventListener("click", () => {
            openModal(
                bi("Tambah Aset Tetap Perusahaan", "Add Fixed Asset"),
                `<form id="assetForm">
                    <div class="form-grid">
                        <div class="form-group"><label>Kode Aset</label><input type="text" id="asCode" placeholder="AST-001"></div>
                        <div class="form-group"><label>Nama Aset *</label><input type="text" id="asName" required placeholder="Laptop Operasional / Kendaraan"></div>
                        <div class="form-group"><label>Kategori</label><input type="text" id="asCat" value="Peralatan Kantor"></div>
                        <div class="form-group"><label>Tanggal Perolehan *</label><input type="date" id="asDate" value="${todayISO()}" required></div>
                        <div class="form-group"><label>Harga Perolehan (Rp) *</label><input type="number" id="asCost" min="1" required></div>
                        <div class="form-group"><label>Nilai Residu (Rp)</label><input type="number" id="asRes" value="0" min="0"></div>
                        <div class="form-group full-width"><label>Masa Manfaat (Bulan) *</label><input type="number" id="asLife" value="48" min="1" required><div class="form-hint">Contoh: Laptop 48 bln (4 thn), Kendaraan 96 bln (8 thn).</div></div>
                    </div>
                    <div class="form-actions"><button type="submit" class="btn btn-primary">${t("common.save")}</button></div>
                </form>`
            );
            document.getElementById("assetForm")?.addEventListener("submit", async ev => {
                ev.preventDefault();
                const { error } = await supabaseClient.from("fat_assets").insert({
                    asset_code: document.getElementById("asCode").value.trim() || null,
                    asset_name: document.getElementById("asName").value.trim(),
                    category: document.getElementById("asCat").value.trim(),
                    acquisition_date: document.getElementById("asDate").value,
                    acquisition_cost: Number(document.getElementById("asCost").value || 0),
                    residual_value: Number(document.getElementById("asRes").value || 0),
                    useful_life_months: Number(document.getElementById("asLife").value || 48)
                });
                if (error) { showToast(error.message, "error"); return; }
                closeModal();
                renderFAT(container, profile, token);
                showToast(bi("Aset berhasil ditambahkan.", "Asset added."), "success");
            });
        });

        el.querySelectorAll("[data-del-asset]").forEach(b => {
            b.addEventListener("click", async () => {
                if (!confirm(bi("Hapus aset ini?", "Delete this asset?"))) return;
                await supabaseClient.from("fat_assets").delete().eq("id", b.dataset.delAsset);
                renderFAT(container, profile, token);
            });
        });

        document.getElementById("postDepJournalBtn")?.addEventListener("click", async () => {
            const totalMonDep = assets.filter(a => a.status === "aktif").reduce((s, a) => s + calcAsset(a).monthly, 0);
            if (totalMonDep <= 0) { showToast(bi("Tidak ada beban penyusutan aktif.", "No active depreciation."), "info"); return; }
            await createAutoJournal({
                entryDate: todayISO(),
                description: `Penyusutan Aset Tetap Bulan ${currentMonthISO()}`,
                sourceType: "asset_depreciation",
                lines: [
                    { coa_code: "5-106", coa_name: "Beban Penyusutan Aset", debit: totalMonDep, kredit: 0 },
                    { coa_code: "1-202", coa_name: "Akumulasi Penyusutan Aset Tetap", debit: 0, kredit: totalMonDep }
                ]
            });
            showToast(bi(`Jurnal penyusutan ${formatCurrencyIDR(totalMonDep)} dicatat.`, "Depreciation journal posted."), "success");
            renderFAT(container, profile, token);
        });

        // Bank CSV Upload
        document.getElementById("bankCsvInput")?.addEventListener("change", async ev => {
            const file = ev.target.files?.[0];
            if (!file) return;
            const text = await file.text();
            const lines = text.split(/\r?\n/).filter(Boolean);
            const rows = [];
            for (let i = 1; i < lines.length; i++) {
                const cols = lines[i].split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.replace(/^"|"$/g, "").trim());
                if (cols.length < 3) continue;
                const dRaw = cols[0];
                const dateObj = new Date(dRaw);
                const isoDate = Number.isNaN(dateObj.getTime()) ? todayISO() : dateObj.toISOString().slice(0, 10);
                const desc = cols[1] || "Mutasi Bank";
                const n1 = Number(String(cols[2] || "0").replace(/[^0-9.-]/g, ""));
                const n2 = cols.length > 3 ? Number(String(cols[3] || "0").replace(/[^0-9.-]/g, "")) : 0;
                let amount = 0, direction = "in";
                if (cols.length >= 4 && (n1 > 0 || n2 > 0)) {
                    if (n2 > 0) { amount = n2; direction = "in"; }
                    else { amount = Math.abs(n1); direction = "out"; }
                } else {
                    amount = Math.abs(n1);
                    direction = n1 >= 0 ? "in" : "out";
                }
                if (amount > 0) {
                    rows.push({ mutation_date: isoDate, description: desc, amount, direction, imported_by: state.currentUser.id });
                }
            }
            if (!rows.length) { showToast(bi("Tidak ada baris valid pada CSV.", "No valid CSV rows found."), "error"); return; }
            const { error } = await supabaseClient.from("fat_bank_mutations").insert(rows);
            if (error) { showToast(error.message, "error"); return; }
            showToast(bi(`${rows.length} mutasi berhasil diimpor.`, `${rows.length} mutations imported.`), "success");
            renderFAT(container, profile, token);
        });

        document.getElementById("autoMatchBankBtn")?.addEventListener("click", async () => {
            let matched = 0;
            for (const m of mutations.filter(x => x.match_status === "unmatched")) {
                const txType = m.direction === "in" ? "pemasukan" : "pengeluaran";
                const hit = transactions.find(t => t.tx_type === txType && Math.abs(Number(t.amount) - Number(m.amount)) < 1);
                if (hit) {
                    await supabaseClient.from("fat_bank_mutations").update({ match_status: "matched", matched_tx_id: hit.id }).eq("id", m.id);
                    matched++;
                }
            }
            showToast(bi(`${matched} mutasi berhasil dicocokkan otomatis.`, `${matched} mutations auto-matched.`), "success");
            renderFAT(container, profile, token);
        });

        el.querySelectorAll("[data-bm-record]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const m = mutations.find(x => x.id === btn.dataset.bmRecord);
                if (!m) return;
                const bankAcc = cashAccounts.find(a => a.account_type === "bank") || cashAccounts[0];
                const { data: tx } = await supabaseClient.from("finance_transactions").insert({
                    tx_date: m.mutation_date,
                    tx_type: m.direction === "in" ? "pemasukan" : "pengeluaran",
                    category: "Rekonsiliasi Bank",
                    amount: m.amount,
                    payment_method: "Transfer Bank",
                    description: `[Mutasi Bank] ${m.description}`,
                    cash_account_id: bankAcc?.id || null,
                    source_type: "manual"
                }).select("id").single();
                await supabaseClient.from("fat_bank_mutations").update({ match_status: "matched", matched_tx_id: tx?.id || null }).eq("id", m.id);
                showToast(bi("Mutasi dicatat ke buku kas.", "Mutation recorded."), "success");
                renderFAT(container, profile, token);
            });
        });
    }

    /* ---- FAT TAB 3: TAX (CORETAX READY) ---- */
    async function renderFatTaxTab(el, ctx) {
        const { company, transactions, invoices, taxSetting, isAdminFAT, container, profile, token } = ctx;
        const { data: taxDocsRaw } = await supabaseClient.from("fat_tax_documents").select("*").order("created_at", { ascending: false });
        const taxDocs = taxDocsRaw || [];

        const curYear = new Date().getFullYear();
        const curMonth = new Date().getMonth() + 1;
        const monthPrefix = currentMonthISO();
        const monthlyGross = transactions
            .filter(t => t.tx_type === "pemasukan" && String(t.tx_date || "").startsWith(monthPrefix))
            .reduce((s, t) => s + Number(t.amount || 0), 0);
        const estPphFinal = Math.round(monthlyGross * 0.005);
        const pp55EndYear = Number(taxSetting.pp55_start_year || 2026) + 2; // 3 tahun pajak PT
        const pp55RemYears = Math.max(0, pp55EndYear - curYear + 1);

        el.innerHTML = `
            <!-- PENGATURAN SKEMA PAJAK PT -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Pengaturan Skema Pajak PT (PP 55/2022 & PKP)", "Corporate Tax Scheme Settings")}</h3>
                    <span class="badge ${taxSetting.is_pkp ? "badge-green" : "badge-gray"}">${taxSetting.is_pkp ? "PKP (PPN Aktif)" : "Non-PKP"}</span>
                </div>
                <form id="taxSetForm">
                    <div class="form-grid-3">
                        <div class="form-group"><label>${bi("Skema PPh Badan", "Corporate Income Tax Scheme")}</label>
                            <select id="tsScheme" ${isAdminFAT ? "" : "disabled"}>
                                <option value="umkm_05" ${taxSetting.scheme === "umkm_05" ? "selected" : ""}>PPh Final UMKM 0,5% (PP 55/2022)</option>
                                <option value="badan_umum" ${taxSetting.scheme === "badan_umum" ? "selected" : ""}>PPh Badan Umum (22% / Fasilitas Ps. 31E)</option>
                            </select>
                        </div>
                        <div class="form-group"><label>${bi("Tahun Mulai PP 55 (PT max 3 thn)", "PP 55 Start Year (3-yr PT limit)")}</label><input type="number" id="tsStart" value="${taxSetting.pp55_start_year || 2026}" ${isAdminFAT ? "" : "disabled"}></div>
                        <div class="form-group"><label>NPWP PT (16 Digit / Coretax)</label><input type="text" id="tsNpwp" value="${escapeHTML(taxSetting.company_npwp || company.npwp || "")}" ${isAdminFAT ? "" : "disabled"}></div>
                        <div class="form-group" style="display:flex;align-items:center;gap:8px;">
                            <input type="checkbox" id="tsPkp" ${taxSetting.is_pkp ? "checked" : ""} ${isAdminFAT ? "" : "disabled"}>
                            <label for="tsPkp" style="margin:0;">Status PKP (Pungut PPN pada Invoice)</label>
                        </div>
                        <div class="form-group"><label>Tarif PPN (%)</label><input type="number" id="tsPpnRate" value="${taxSetting.ppn_rate || 11}" step="0.5" ${isAdminFAT ? "" : "disabled"}></div>
                        <div class="form-group"><label>${bi("Rekening Default Invoice", "Default Bank Info")}</label><input type="text" id="tsBank" value="${escapeHTML(taxSetting.default_bank_info || "")}" ${isAdminFAT ? "" : "disabled"}></div>
                    </div>
                    ${isAdminFAT ? `<button type="submit" class="btn btn-primary btn-sm">${bi("Simpan Pengaturan Pajak", "Save Tax Settings")}</button>` : ""}
                </form>
                <div class="stats-grid-3" style="margin-top:16px;margin-bottom:0;">
                    <div class="stat-card accent-blue"><span>${bi("Omzet Bruto Bulan Ini", "Monthly Gross Revenue")}</span><strong>${formatCurrencyIDR(monthlyGross)}</strong></div>
                    <div class="stat-card accent-amber"><span>${taxSetting.scheme === "umkm_05" ? "Estimasi PPh Final 0,5% (Bulan Ini)" : "Est. PPh Badan Umum"}</span><strong>${taxSetting.scheme === "umkm_05" ? formatCurrencyIDR(estPphFinal) : bi("Hitung Tahunan", "Annual Calc")}</strong></div>
                    <div class="stat-card"><span>${bi("Masa Berlaku PP 55/2022 (PT)", "PP 55/2022 Remaining")}</span><strong>${taxSetting.scheme === "umkm_05" ? `${pp55RemYears} ${bi("Tahun Pajak", "Tax Yrs")} (s/d ${pp55EndYear})` : "Umum"}</strong></div>
                </div>
            </div>

            <!-- KALKULATOR POTONG / PUNGUT OTOMATIS -->
            <div class="dashboard-panel">
                <h3>${bi("Kalkulator Potong / Pungut Pajak Otomatis", "Auto Withholding Tax Calculator")}</h3>
                <div class="form-grid-3">
                    <div class="form-group"><label>${bi("Jenis Pajak", "Tax Type")}</label>
                        <select id="tcType">
                            <option value="pph23_2">PPh 23 Jasa (2% ber-NPWP)</option>
                            <option value="pph23_4">PPh 23 Jasa (4% non-NPWP)</option>
                            <option value="pph21_freelance">PPh 21 Freelancer (50% × Bruto × Ps. 17)</option>
                            <option value="pph4a2_10">PPh 4(2) Sewa Tanah/Bangunan (10%)</option>
                            <option value="pph4a2_175">PPh 4(2) Jasa Konstruksi Kecil (1,75%)</option>
                        </select>
                    </div>
                    <div class="form-group"><label>${bi("Nilai Bruto Transaksi (Rp)", "Gross Amount (IDR)")}</label><input type="number" id="tcGross" value="10000000" min="0" step="1000"></div>
                    <div class="form-group"><label>${bi("Status Potong", "Mode")}</label><button type="button" class="btn btn-navy" id="tcCalcBtn" style="width:100%;height:42px;">${bi("Hitung Pajak", "Calculate")}</button></div>
                </div>
                <div class="tax-calc-result" id="tcResultBox">
                    <div><span>DPP</span><strong id="tcDpp">Rp 0</strong></div>
                    <div><span>${bi("Tarif Efektif", "Rate")}</span><strong id="tcRate">0%</strong></div>
                    <div><span>${bi("Pajak Dipotong", "Tax Withheld")}</span><strong class="text-negative" id="tcTax">Rp 0</strong></div>
                    <div><span>${bi("Bersih Dibayar ke Vendor", "Net Payable")}</span><strong class="text-positive" id="tcNet">Rp 0</strong></div>
                </div>
            </div>

            <!-- ARSIP BUKTI POTONG & FAKTUR PAJAK (CORETAX READY) -->
            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>${bi("Arsip Bukti Potong & Faktur Pajak (Coretax Ready)", "Tax Archive & Coretax Export")}</h3>
                    <div class="form-actions" style="margin-top:0;">
                        <button type="button" class="btn btn-secondary btn-sm" id="dlTaxXlsBtn">Export Excel (.xlsx)</button>
                        <button type="button" class="btn btn-primary btn-sm" id="dlTaxXmlBtn">Export Coretax XML</button>
                    </div>
                </div>
                ${isAdminFAT ? `
                <form id="taxDocForm" class="form-panel">
                    <div class="form-grid-3">
                        <div class="form-group"><label>Jenis Dokumen *</label>
                            <select id="tdType">
                                <option value="bukti_potong_23">Bukti Potong PPh 23</option>
                                <option value="bukti_potong_21">Bukti Potong PPh 21</option>
                                <option value="bukti_potong_4a2">Bukti Potong PPh 4(2)</option>
                                <option value="faktur_pajak">Faktur Pajak (PPN)</option>
                                <option value="lainnya">Lainnya</option>
                            </select>
                        </div>
                        <div class="form-group"><label>Nomor Dokumen / Faktur *</label><input type="text" id="tdNumber" required placeholder="010.001-26.00000001"></div>
                        <div class="form-group"><label>Masa / Tahun Pajak *</label>
                            <div class="inline-input-group">
                                <input type="number" id="tdMonth" value="${curMonth}" min="1" max="12" style="width:70px;">
                                <input type="number" id="tdYear" value="${curYear}" min="2020" max="2035">
                            </div>
                        </div>
                        <div class="form-group"><label>Nama Lawan Transaksi</label><input type="text" id="tdParty"></div>
                        <div class="form-group"><label>NPWP / NIK (16 Digit)</label><input type="text" id="tdNpwp"></div>
                        <div class="form-group"><label>Kode Objek Pajak</label><input type="text" id="tdObjCode" placeholder="24-104-01"></div>
                        <div class="form-group"><label>DPP (Rp)</label><input type="number" id="tdDpp" value="0" min="0"></div>
                        <div class="form-group"><label>Nilai Pajak (Rp)</label><input type="number" id="tdTaxAmt" value="0" min="0"></div>
                        <div class="form-group"><label>File PDF Bukti Potong / Faktur</label><input type="file" id="tdFile" accept=".pdf,image/*"></div>
                    </div>
                    <button type="submit" class="btn btn-primary btn-sm" id="saveTdBtn">${bi("Simpan ke Arsip Pajak", "Save to Tax Archive")}</button>
                </form>` : ""}
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead><tr><th>Jenis / No. Dokumen</th><th>Masa</th><th>Lawan Transaksi / NPWP</th><th>DPP / Pajak</th><th>File</th></tr></thead>
                        <tbody>
                            ${taxDocs.length ? taxDocs.map(d => `<tr>
                                <td><strong>${escapeHTML(d.doc_number)}</strong><span class="cell-sub">${escapeHTML(d.doc_type)}</span></td>
                                <td>${String(d.tax_period_month).padStart(2, "0")}/${d.tax_period_year}</td>
                                <td>${escapeHTML(d.counterparty_name || "—")}<span class="cell-sub">${escapeHTML(d.counterparty_npwp || "—")}</span></td>
                                <td>${formatCurrencyIDR(d.dpp_amount)}<span class="cell-sub">Pajak: ${formatCurrencyIDR(d.tax_amount)}</span></td>
                                <td>${d.file_path ? `<button type="button" class="btn btn-secondary btn-xs" data-view-tax="${escapeHTML(d.file_path)}">${bi("Unduh", "Download")}</button>` : "—"}</td>
                            </tr>`).join("") : `<tr><td colspan="5" class="empty-state">${bi("Belum ada dokumen pajak diarsipkan.", "No tax documents archived.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        // Calculator handler
        const runCalc = () => {
            const res = calcWithholdingTax(document.getElementById("tcGross").value, document.getElementById("tcType").value);
            document.getElementById("tcDpp").textContent = formatCurrencyIDR(res.dpp);
            document.getElementById("tcRate").textContent = `${res.rate}%`;
            document.getElementById("tcTax").textContent = formatCurrencyIDR(res.tax);
            document.getElementById("tcNet").textContent = formatCurrencyIDR(res.net);
        };
        runCalc();
        document.getElementById("tcCalcBtn")?.addEventListener("click", runCalc);
        document.getElementById("tcGross")?.addEventListener("input", runCalc);
        document.getElementById("tcType")?.addEventListener("change", runCalc);

        el.querySelectorAll("[data-view-tax]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const url = await getSignedUrl("fat-docs", btn.dataset.viewTax);
                if (url) window.open(url, "_blank");
            });
        });

        // Exports: Tax Excel & Coretax XML
        document.getElementById("dlTaxXlsBtn")?.addEventListener("click", () => {
            downloadWorkbook(`rekap-pajak-coretax-tkn-${currentMonthISO()}.xlsx`, [
                {
                    name: "Rekap Pajak",
                    rows: [["Jenis", "No Dokumen", "Masa", "Tahun", "Lawan Transaksi", "NPWP/NIK", "Kode Objek", "DPP", "Nilai Pajak"],
                        ...taxDocs.map(d => [d.doc_type, d.doc_number, d.tax_period_month, d.tax_period_year, d.counterparty_name || "", d.counterparty_npwp || "", d.tax_object_code || "", d.dpp_amount, d.tax_amount])]
                }
            ]);
            showToast(bi("Rekap Pajak Excel diunduh.", "Tax recap Excel downloaded."), "success");
        });

        document.getElementById("dlTaxXmlBtn")?.addEventListener("click", () => {
            const xEsc = s => String(s ?? "").replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);
            const xml = `<?xml version="1.0" encoding="utf-8"?>\n<CoretaxBulkExport xmlns="urn:djp:coretax:export:v1">\n` +
                `  <TIN>${xEsc(taxSetting.company_npwp || company.npwp || "")}</TIN>\n` +
                `  <TaxpayerName>${xEsc(company.company_name || "PT Trimadara Karya Nusantara")}</TaxpayerName>\n` +
                `  <ExportDate>${todayISO()}</ExportDate>\n` +
                `  <ListOfDocuments>\n` +
                taxDocs.map(d =>
                    `    <Document>\n` +
                    `      <DocType>${xEsc(d.doc_type)}</DocType>\n` +
                    `      <DocNumber>${xEsc(d.doc_number)}</DocNumber>\n` +
                    `      <TaxPeriodMonth>${d.tax_period_month}</TaxPeriodMonth>\n` +
                    `      <TaxPeriodYear>${d.tax_period_year}</TaxPeriodYear>\n` +
                    `      <CounterpartyTIN>${xEsc(d.counterparty_npwp)}</CounterpartyTIN>\n` +
                    `      <CounterpartyName>${xEsc(d.counterparty_name)}</CounterpartyName>\n` +
                    `      <TaxObjectCode>${xEsc(d.tax_object_code)}</TaxObjectCode>\n` +
                    `      <TaxBase>${Number(d.dpp_amount || 0)}</TaxBase>\n` +
                    `      <TaxAmount>${Number(d.tax_amount || 0)}</TaxAmount>\n` +
                    `    </Document>`
                ).join("\n") +
                `\n  </ListOfDocuments>\n</CoretaxBulkExport>`;
            downloadBlob(new Blob([xml], { type: "application/xml;charset=utf-8;" }), `coretax-tkn-${currentMonthISO()}.xml`);
            showToast(bi("File XML Coretax berhasil diunduh.", "Coretax XML downloaded."), "success");
        });

        if (!isAdminFAT) return;
        document.getElementById("taxSetForm")?.addEventListener("submit", async ev => {
            ev.preventDefault();
            const { error } = await supabaseClient.from("fat_tax_settings").upsert({
                id: 1,
                scheme: document.getElementById("tsScheme").value,
                pp55_start_year: Number(document.getElementById("tsStart").value || 2026),
                company_npwp: document.getElementById("tsNpwp").value.trim(),
                is_pkp: document.getElementById("tsPkp").checked,
                ppn_rate: Number(document.getElementById("tsPpnRate").value || 11),
                default_bank_info: document.getElementById("tsBank").value.trim(),
                updated_at: new Date().toISOString()
            });
            if (error) { showToast(error.message, "error"); return; }
            showToast(bi("Pengaturan pajak disimpan.", "Tax settings saved."), "success");
            renderFAT(container, profile, token);
        });

        document.getElementById("taxDocForm")?.addEventListener("submit", async ev => {
            ev.preventDefault();
            let filePath = null, fileName = null;
            const file = document.getElementById("tdFile").files?.[0];
            if (file) {
                const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
                filePath = `${state.currentUser.id}/tax_${Date.now()}.${ext}`;
                await uploadFileSafe("fat-docs", filePath, file);
                fileName = file.name;
            }
            const { error } = await supabaseClient.from("fat_tax_documents").insert({
                doc_type: document.getElementById("tdType").value,
                doc_number: document.getElementById("tdNumber").value.trim(),
                tax_period_month: Number(document.getElementById("tdMonth").value || curMonth),
                tax_period_year: Number(document.getElementById("tdYear").value || curYear),
                counterparty_name: document.getElementById("tdParty").value.trim() || null,
                counterparty_npwp: document.getElementById("tdNpwp").value.trim() || null,
                tax_object_code: document.getElementById("tdObjCode").value.trim() || null,
                dpp_amount: Number(document.getElementById("tdDpp").value || 0),
                tax_amount: Number(document.getElementById("tdTaxAmt").value || 0),
                file_path: filePath, file_name: fileName, uploaded_by: state.currentUser.id
            });
            if (error) { showToast(error.message, "error"); return; }
            showToast(bi("Dokumen pajak diarsipkan.", "Tax document archived."), "success");
            renderFAT(container, profile, token);
        });
    }

    /* ==================================
       11. MODULE 6: REKAP LAPORAN (PDF / WORD / PPTX)
    ================================== */

    async function renderReports(container, profile, token) {
        if (!isManagementRole(profile.role)) {
            container.innerHTML = `<div class="page-heading"><div><h2>${t("nav.reports")}</h2></div></div><div class="dashboard-panel"><div class="inline-notice error">${bi("Akses khusus manajemen.", "Management only.")}</div></div>`;
            return;
        }
        renderLoading(container, t("nav.reports"));
        destroyCharts();

        const [empRes, projRes, finRes, invRes, kpiRes] = await Promise.allSettled([
            fetchMergedManpower(),
            supabaseClient.from("projects").select("*, pic:employees(full_name)"),
            supabaseClient.from("finance_transactions").select("*, project:projects(project_name)").order("tx_date", { ascending: false }),
            supabaseClient.from("fat_invoices").select("*"),
            supabaseClient.from("company_kpis").select("*")
        ]);
        if (token !== state.activePageToken) return;

        const emps = empRes.status === "fulfilled" ? empRes.value : [];
        const projs = (projRes.status === "fulfilled" && !projRes.value.error) ? (projRes.value.data || []) : [];
        const txs = (finRes.status === "fulfilled" && !finRes.value.error) ? (finRes.value.data || []) : [];
        const invs = (invRes.status === "fulfilled" && !invRes.value.error) ? (invRes.value.data || []) : [];
        const kpis = (kpiRes.status === "fulfilled" && !kpiRes.value.error) ? (kpiRes.value.data || []) : [];

        const tab = state.activeReportTab || "monthly";
        const refDate = state.cache.reportRefDate || todayISO();
        const refMonth = state.cache.reportRefMonth || currentMonthISO();
        const refYear = state.cache.reportRefYear || String(new Date().getFullYear());

        // Filter period range
        let periodLabel = "";
        let startISO = "", endISO = "";
        if (tab === "weekly") {
            const d = new Date(refDate + "T00:00:00");
            const end = new Date(d);
            const start = new Date(d); start.setDate(d.getDate() - 6);
            startISO = start.toISOString().slice(0, 10);
            endISO = end.toISOString().slice(0, 10);
            periodLabel = `${bi("Mingguan", "Weekly")} (${formatDate(startISO)} – ${formatDate(endISO)})`;
        } else if (tab === "monthly") {
            startISO = `${refMonth}-01`;
            endISO = `${refMonth}-31`;
            periodLabel = `${bi("Bulanan", "Monthly")} (${refMonth})`;
        } else {
            startISO = `${refYear}-01-01`;
            endISO = `${refYear}-12-31`;
            periodLabel = `${bi("Tahunan", "Annual")} (${refYear})`;
        }

        const pTxs = txs.filter(x => x.tx_date >= startISO && x.tx_date <= endISO);
        const totalIn = pTxs.filter(x => x.tx_type === "pemasukan").reduce((s, x) => s + Number(x.amount || 0), 0);
        const totalOut = pTxs.filter(x => x.tx_type === "pengeluaran").reduce((s, x) => s + Number(x.amount || 0), 0);
        const net = totalIn - totalOut;
        const marginPct = totalIn > 0 ? Math.round((net / totalIn) * 100) : 0;

        const empActive = emps.filter(e => e.employment_status === "aktif").length;
        const empLeave = emps.filter(e => e.employment_status === "cuti").length;
        const empInact = emps.filter(e => e.employment_status === "nonaktif").length;
        const empResign = emps.filter(e => e.employment_status === "resign").length;
        const projDone = projs.filter(p => p.status === "selesai").length;
        const projRun = projs.filter(p => p.status === "berjalan").length;
        const projWait = projs.filter(p => p.status === "tertunda").length;
        const projPlan = projs.filter(p => p.status === "perencanaan").length;
        const projCancel = projs.filter(p => p.status === "batal").length;
        const projDonePct = projs.length ? Math.round((projDone / projs.length) * 100) : 0;

        const yrKpi = Number(kpis.find(k => String(k.year) === String(refYear))?.annual_revenue_target || 0);
        const yrIn = txs.filter(x => x.tx_type === "pemasukan" && String(x.tx_date || "").startsWith(String(refYear))).reduce((s, x) => s + Number(x.amount || 0), 0);
        const kpiAchPct = yrKpi > 0 ? Math.round((yrIn / yrKpi) * 100) : 0;
        const arPending = invs.filter(i => i.status === "sent" || i.status === "overdue").reduce((s, i) => s + Number(i.total_amount || 0), 0);

        const narrative = state.lang === "en"
            ? `During ${periodLabel}, PT Trimadara Karya Nusantara recorded cash inflows of ${formatCurrencyIDR(totalIn)} and outflows of ${formatCurrencyIDR(totalOut)}, producing a net cash flow of ${formatCurrencyIDR(net)} (margin ${marginPct}%). ${net >= 0 ? "Cashflow position is positive and healthy." : "Expenses exceeded inflows; cost optimization and invoice follow-up are recommended."} Total manpower stands at ${emps.length} (${empActive} active, ${empLeave} on leave, ${empInact} inactive, ${empResign} resigned). Across ${projs.length} projects, ${projDone} are completed (${projDonePct}%), ${projRun} are running, and ${projWait} are on hold. Pending accounts receivable totals ${formatCurrencyIDR(arPending)}. Annual revenue KPI (${refYear}) has reached ${kpiAchPct}%.`
            : `Pada periode ${periodLabel}, PT Trimadara Karya Nusantara membukukan pemasukan sebesar ${formatCurrencyIDR(totalIn)} dan pengeluaran sebesar ${formatCurrencyIDR(totalOut)}, sehingga arus kas bersih mencapai ${formatCurrencyIDR(net)} (margin ${marginPct}%). ${net >= 0 ? "Posisi arus kas berada dalam kondisi surplus dan sehat." : "Pengeluaran melampaui pemasukan; disarankan efisiensi biaya dan percepatan penagihan piutang."} Total Man Power tercatat sebanyak ${emps.length} orang (${empActive} aktif, ${empLeave} cuti, ${empInact} nonaktif, ${empResign} resign). Dari total ${projs.length} projek, sebanyak ${projDone} projek telah selesai (${projDonePct}%), ${projRun} berjalan, dan ${projWait} tertunda. Total piutang invoice yang belum lunas sebesar ${formatCurrencyIDR(arPending)}. Realisasi KPI pendapatan tahun ${refYear} saat ini mencapai ${kpiAchPct}%.`;

        container.innerHTML = `
            <div class="page-heading">
                <div><h2>${t("nav.reports")}</h2><p>${bi("Laporan eksekutif mingguan, bulanan & tahunan lengkap dengan grafik, analisa sistem, serta unduhan PDF, Word, dan PPT.", "Weekly, monthly & annual executive reports with charts, narrative analysis & PDF/Word/PPT export.")}</p></div>
                <div class="form-actions" style="margin-top:0;">
                    <button type="button" class="btn btn-primary btn-sm" id="repPdfBtn">PDF</button>
                    <button type="button" class="btn btn-navy btn-sm" id="repWordBtn">Word</button>
                    <button type="button" class="btn btn-warning btn-sm" id="repPptBtn">PPTX</button>
                    <button type="button" class="btn btn-secondary btn-sm" id="repCsvBtn">CSV</button>
                </div>
            </div>

            <div class="tabs-bar">
                <button type="button" class="tab-btn ${tab === "weekly" ? "active" : ""}" data-rtab="weekly">${bi("Laporan Mingguan", "Weekly Report")}</button>
                <button type="button" class="tab-btn ${tab === "monthly" ? "active" : ""}" data-rtab="monthly">${bi("Laporan Bulanan", "Monthly Report")}</button>
                <button type="button" class="tab-btn ${tab === "annual" ? "active" : ""}" data-rtab="annual">${bi("Laporan Tahunan", "Annual Report")}</button>
            </div>

            <div class="toolbar">
                ${tab === "weekly" ? `<label style="font-size:12.5px;font-weight:700;">${bi("Akhir Minggu:", "Week End Date:")}</label><input type="date" id="repDateIn" value="${refDate}">` : ""}
                ${tab === "monthly" ? `<label style="font-size:12.5px;font-weight:700;">${bi("Pilih Bulan:", "Month:")}</label><input type="month" id="repMonthIn" value="${refMonth}">` : ""}
                ${tab === "annual" ? `<label style="font-size:12.5px;font-weight:700;">${bi("Pilih Tahun:", "Year:")}</label><select id="repYearIn">${[2024, 2025, 2026, 2027].map(y => `<option value="${y}" ${String(y) === refYear ? "selected" : ""}>${y}</option>`).join("")}</select>` : ""}
                <span class="badge badge-blue">${escapeHTML(periodLabel)}</span>
            </div>

            <div class="stats-grid">
                <div class="stat-card accent-green"><span>${bi("Pemasukan Periode", "Period Income")}</span><strong class="text-positive">${formatCurrencyIDR(totalIn)}</strong></div>
                <div class="stat-card"><span>${bi("Pengeluaran Periode", "Period Expenses")}</span><strong class="text-negative">${formatCurrencyIDR(totalOut)}</strong></div>
                <div class="stat-card accent-blue"><span>${bi("Arus Kas Bersih", "Net Cash Flow")}</span><strong>${formatCurrencyIDR(net)}</strong><div class="stat-note">Margin: ${marginPct}%</div></div>
                <div class="stat-card accent-amber"><span>${bi("Capaian KPI Tahunan", "Annual KPI")}</span><strong>${kpiAchPct}%</strong><div class="stat-note">${bi("Penyelesaian Projek", "Project Completion")}: ${projDonePct}%</div></div>
            </div>

            <div class="narrative-box" style="margin-bottom:20px;">
                <h4>${bi("Deskripsi & Analisa Eksekutif Sistem", "Automated Executive Analysis")}</h4>
                <p>${escapeHTML(narrative)}</p>
            </div>

            <div class="charts-grid-2">
                <div class="chart-box">
                    <h4>${bi("Perbandingan Pemasukan vs Pengeluaran", "Income vs Expense")}</h4>
                    <div class="chart-canvas-wrap"><canvas id="repChartCash"></canvas></div>
                </div>
                <div class="chart-box">
                    <h4>${bi("Distribusi Status Projek", "Project Status Distribution")}</h4>
                    <div class="chart-canvas-wrap"><canvas id="repChartProj"></canvas></div>
                </div>
            </div>

            <div class="dashboard-panel">
                <h3>${bi("Transaksi pada Periode Ini", "Period Transactions")} (${pTxs.length})</h3>
                <div class="table-wrapper">
                    <table class="data-table compact">
                        <thead><tr><th>${bi("Tanggal", "Date")}</th><th>${bi("Jenis", "Type")}</th><th>${bi("Kategori & Deskripsi", "Category & Desc")}</th><th>${bi("Nominal", "Amount")}</th></tr></thead>
                        <tbody>
                            ${pTxs.length ? pTxs.map(t => `<tr>
                                <td>${formatDate(t.tx_date)}</td>
                                <td><span class="badge ${t.tx_type === "pemasukan" ? "badge-green" : "badge-red"}">${t.tx_type}</span></td>
                                <td><strong>${escapeHTML(t.category || "-")}</strong><span class="cell-sub">${escapeHTML(t.description || "")}</span></td>
                                <td>${formatCurrencyIDR(t.amount)}</td>
                            </tr>`).join("") : `<tr><td colspan="4" class="empty-state">${bi("Belum ada transaksi pada periode ini.", "No transactions in this period.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        registerChart("repChartCash", {
            type: "bar",
            data: {
                labels: [bi("Pemasukan", "Income"), bi("Pengeluaran", "Expense"), bi("Arus Kas Bersih", "Net Cash")],
                datasets: [{ label: "IDR", data: [totalIn, totalOut, net], backgroundColor: ["#16a34a", "#dc2626", "#2563eb"], borderRadius: 8 }]
            },
            options: { plugins: { legend: { display: false } } }
        });
        registerChart("repChartProj", {
            type: "doughnut",
            data: {
                labels: ["Perencanaan", "Berjalan", "Tertunda", "Selesai", "Batal"],
                datasets: [{ data: [projPlan, projRun, projWait, projDone, projCancel], backgroundColor: ["#64748b", "#2563eb", "#d97706", "#16a34a", "#dc2626"], borderWidth: 0 }]
            },
            options: { plugins: { legend: { position: "bottom" } } }
        });

        container.querySelectorAll("[data-rtab]").forEach(btn => btn.addEventListener("click", () => {
            state.activeReportTab = btn.dataset.rtab;
            renderReports(container, profile, token);
        }));
        document.getElementById("repDateIn")?.addEventListener("change", function () { state.cache.reportRefDate = this.value; renderReports(container, profile, token); });
        document.getElementById("repMonthIn")?.addEventListener("change", function () { state.cache.reportRefMonth = this.value; renderReports(container, profile, token); });
        document.getElementById("repYearIn")?.addEventListener("change", function () { state.cache.reportRefYear = this.value; renderReports(container, profile, token); });

        // CSV Export
        document.getElementById("repCsvBtn")?.addEventListener("click", () => {
            downloadCSV(`rekap-${tab}-tkn-${todayISO()}.csv`,
                ["Tanggal", "Jenis", "Kategori", "Deskripsi", "Nominal"],
                pTxs.map(t => [t.tx_date, t.tx_type, t.category || "", t.description || "", t.amount]));
        });

        // PDF Executive Report
        document.getElementById("repPdfBtn")?.addEventListener("click", async () => {
            if (!window.jspdf?.jsPDF) return;
            const { jsPDF } = window.jspdf;
            const { logo } = await getLogoDataUrls();
            const pdf = new jsPDF({ unit: "mm", format: "a4" });
            const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
            // Cover
            pdf.setFillColor(15, 25, 48); pdf.rect(0, 0, W, H, "F");
            pdf.setFillColor(185, 28, 44); pdf.rect(0, 0, 12, H, "F");
            if (logo) { pdf.setFillColor(255); pdf.roundedRect(W/2 - 38, 52, 76, 36, 4, 4, "F"); pdf.addImage(logo, "PNG", W/2 - 32, 57, 64, 26); }
            pdf.setTextColor(254, 205, 211); pdf.setFontSize(12); pdf.setFont(undefined, "bold");
            pdf.text("LAPORAN EKSEKUTIF PERUSAHAAN", W/2, 114, { align: "center" });
            pdf.setTextColor(255); pdf.setFontSize(22);
            pdf.text(periodLabel.toUpperCase(), W/2, 128, { align: "center", maxWidth: W - 36 });
            pdf.setFontSize(11); pdf.setFont(undefined, "normal"); pdf.setTextColor(203, 213, 225);
            pdf.text("PT Trimadara Karya Nusantara", W/2, 142, { align: "center" });

            // Content Page
            pdf.addPage();
            pdf.setFillColor(15, 31, 61); pdf.rect(0, 0, W, 18, "F");
            pdf.setFillColor(185, 28, 44); pdf.rect(0, 18, W, 2, "F");
            pdf.setTextColor(255); pdf.setFontSize(11); pdf.setFont(undefined, "bold");
            pdf.text(`RINGKASAN & ANALISA — ${periodLabel}`, 14, 11.5);
            pdf.setTextColor(30, 41, 59);
            pdf.autoTable({
                startY: 28,
                head: [["Metrik Utama", "Nilai"]],
                body: [
                    ["Total Man Power", `${emps.length} (${empActive} Aktif, ${empLeave} Cuti, ${empInact} Nonaktif, ${empResign} Resign)`],
                    ["Total Projek", `${projs.length} (${projDone} Selesai / ${projDonePct}%)`],
                    ["Pemasukan Periode", formatCurrencyIDR(totalIn)],
                    ["Pengeluaran Periode", formatCurrencyIDR(totalOut)],
                    ["Arus Kas Bersih", `${formatCurrencyIDR(net)} (Margin ${marginPct}%)`],
                    ["Piutang Berjalan", formatCurrencyIDR(arPending)],
                    [`Capaian KPI ${refYear}`, `${kpiAchPct}%`]
                ],
                headStyles: { fillColor: [185, 28, 44] }
            });
            let y = pdf.lastAutoTable.finalY + 8;
            pdf.setFontSize(11); pdf.setFont(undefined, "bold"); pdf.setTextColor(185, 28, 44);
            pdf.text("ANALISA EKSEKUTIF SISTEM", 14, y); y += 6;
            pdf.setFontSize(9.5); pdf.setFont(undefined, "normal"); pdf.setTextColor(30, 41, 59);
            const lines = pdf.splitTextToSize(narrative, W - 28);
            pdf.text(lines, 14, y); y += lines.length * 4.8 + 8;

            const cCash = document.getElementById("repChartCash");
            const cProj = document.getElementById("repChartProj");
            if (cCash && y + 60 < H) { pdf.addImage(cCash.toDataURL("image/png"), "PNG", 14, y, 88, 56); }
            if (cProj && y + 60 < H) { pdf.addImage(cProj.toDataURL("image/png"), "PNG", 108, y, 88, 56); }

            pdf.save(`laporan-${tab}-tkn-${todayISO()}.pdf`);
            showToast(bi("Laporan PDF berhasil diunduh.", "PDF report downloaded."), "success");
        });

        // Word Report
        document.getElementById("repWordBtn")?.addEventListener("click", async () => {
            const { logo } = await getLogoDataUrls();
            const cCashImg = document.getElementById("repChartCash")?.toDataURL("image/png") || "";
            const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>
                body{font-family:Calibri,Arial,sans-serif;color:#1e293b;margin:24px;}
                table{border-collapse:collapse;width:100%;margin:10px 0;} th,td{border:1px solid #cbd5e1;padding:6px 9px;font-size:10pt;} th{background:#0f1f3d;color:#fff;}
                h2{color:#b91c2c;border-bottom:2px solid #b91c2c;padding-bottom:4px;}
            </style></head><body>
                <div style="background:#0f1f3d;color:#fff;padding:24px;text-align:center;border-bottom:5px solid #b91c2c;">
                    ${logo ? `<img src="${logo}" style="height:48px;background:#fff;padding:5px 10px;border-radius:6px;"><br>` : ""}
                    <h1 style="margin:10px 0 4px;">LAPORAN EKSEKUTIF — ${escapeHTML(periodLabel)}</h1>
                    <p style="margin:0;color:#fecdd3;">PT Trimadara Karya Nusantara · ${formatDate(todayISO())}</p>
                </div>
                <h2>1. Ringkasan Statistik</h2>
                <table>
                    <tr><th>Metrik</th><th>Nilai</th></tr>
                    <tr><td>Total Man Power</td><td>${emps.length} (${empActive} Aktif, ${empLeave} Cuti, ${empInact} Nonaktif, ${empResign} Resign)</td></tr>
                    <tr><td>Total Projek</td><td>${projs.length} (${projDone} Selesai / ${projDonePct}%)</td></tr>
                    <tr><td>Pemasukan Periode</td><td>${formatCurrencyIDR(totalIn)}</td></tr>
                    <tr><td>Pengeluaran Periode</td><td>${formatCurrencyIDR(totalOut)}</td></tr>
                    <tr><td>Arus Kas Bersih</td><td>${formatCurrencyIDR(net)} (Margin ${marginPct}%)</td></tr>
                    <tr><td>Capaian KPI ${refYear}</td><td>${kpiAchPct}%</td></tr>
                </table>
                <h2>2. Analisa Eksekutif</h2>
                <p style="background:#f4f7fb;border-left:4px solid #b91c2c;padding:12px;">${escapeHTML(narrative)}</p>
                ${cCashImg ? `<p style="text-align:center;"><img src="${cCashImg}" style="max-width:480px;"></p>` : ""}
                <h2>3. Rincian Transaksi Periode</h2>
                <table><thead><tr><th>Tanggal</th><th>Jenis</th><th>Kategori</th><th>Deskripsi</th><th>Nominal</th></tr></thead><tbody>
                    ${pTxs.map(t => `<tr><td>${formatDate(t.tx_date)}</td><td>${escapeHTML(t.tx_type)}</td><td>${escapeHTML(t.category || "-")}</td><td>${escapeHTML(t.description || "")}</td><td>${formatCurrencyIDR(t.amount)}</td></tr>`).join("")}
                </tbody></table>
            </body></html>`;
            downloadBlob(new Blob(["\ufeff", html], { type: "application/msword" }), `laporan-${tab}-tkn-${todayISO()}.doc`);
            showToast(bi("Laporan Word berhasil diunduh.", "Word report downloaded."), "success");
        });

        // PowerPoint (.pptx) Executive Presentation via PptxGenJS
        document.getElementById("repPptBtn")?.addEventListener("click", async () => {
            if (!window.PptxGenJS) {
                showToast(bi("Library PptxGenJS belum siap.", "PptxGenJS library unavailable."), "error");
                return;
            }
            const pptx = new window.PptxGenJS();
            pptx.layout = "LAYOUT_16x9";
            const { logo } = await getLogoDataUrls();

            // Slide 1: Cover
            const s1 = pptx.addSlide();
            s1.background = { color: "0F1930" };
            s1.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: 5.625, fill: { color: "B91C2C" } });
            if (logo) {
                s1.addShape(pptx.ShapeType.roundRect, { x: 0.9, y: 0.9, w: 2.8, h: 1.3, fill: { color: "FFFFFF" }, rectRadius: 0.1 });
                s1.addImage({ data: logo, x: 1.1, y: 1.05, w: 2.4, h: 1.0 });
            }
            s1.addText("LAPORAN EKSEKUTIF", { x: 0.9, y: 2.6, w: 8, fontSize: 16, bold: true, color: "FECDD3" });
            s1.addText(periodLabel, { x: 0.9, y: 3.0, w: 8.2, fontSize: 32, bold: true, color: "FFFFFF" });
            s1.addText(`PT Trimadara Karya Nusantara  •  ${formatDate(todayISO())}`, { x: 0.9, y: 4.1, w: 8, fontSize: 14, color: "CBD5E1" });

            // Slide 2: KPI Overview
            const s2 = pptx.addSlide();
            s2.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.7, fill: { color: "0F1F3D" } });
            s2.addText("Ringkasan KPI & Kinerja Utama", { x: 0.5, y: 0.15, w: 9, fontSize: 20, bold: true, color: "FFFFFF" });
            const cards = [
                { t: "Total Man Power", v: String(emps.length), sub: `${empActive} Aktif`, c: "B91C2C" },
                { t: "Total Projek", v: String(projs.length), sub: `${projDonePct}% Selesai`, c: "1D4ED8" },
                { t: "Pemasukan", v: formatCurrencyIDR(totalIn), sub: periodLabel, c: "15803D" },
                { t: "Arus Kas Bersih", v: formatCurrencyIDR(net), sub: `Margin ${marginPct}%`, c: "D97706" }
            ];
            cards.forEach((cd, i) => {
                const x = 0.5 + (i % 2) * 4.65;
                const y = 1.2 + Math.floor(i / 2) * 1.9;
                s2.addShape(pptx.ShapeType.roundRect, { x, y, w: 4.35, h: 1.55, fill: { color: "F4F7FB" }, line: { color: cd.c, width: 2 }, rectRadius: 0.1 });
                s2.addText(cd.t, { x: x + 0.25, y: y + 0.2, w: 3.8, fontSize: 13, color: "64748B", bold: true });
                s2.addText(cd.v, { x: x + 0.25, y: y + 0.58, w: 3.8, fontSize: 24, color: "0F172A", bold: true });
                s2.addText(cd.sub, { x: x + 0.25, y: y + 1.12, w: 3.8, fontSize: 11, color: cd.c });
            });

            // Slide 3: Charts
            const s3 = pptx.addSlide();
            s3.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.7, fill: { color: "0F1F3D" } });
            s3.addText("Visualisasi Keuangan & Projek", { x: 0.5, y: 0.15, w: 9, fontSize: 20, bold: true, color: "FFFFFF" });
            const cashData = document.getElementById("repChartCash")?.toDataURL("image/png");
            const projData = document.getElementById("repChartProj")?.toDataURL("image/png");
            if (cashData) s3.addImage({ data: cashData, x: 0.4, y: 1.2, w: 4.4, h: 3.6 });
            if (projData) s3.addImage({ data: projData, x: 5.1, y: 1.2, w: 4.4, h: 3.6 });

            // Slide 4: Executive Analysis
            const s4 = pptx.addSlide();
            s4.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.7, fill: { color: "B91C2C" } });
            s4.addText("Analisa Eksekutif & Rekomendasi", { x: 0.5, y: 0.15, w: 9, fontSize: 20, bold: true, color: "FFFFFF" });
            s4.addShape(pptx.ShapeType.rect, { x: 0.6, y: 1.2, w: 8.8, h: 3.4, fill: { color: "F4F7FB" }, line: { color: "B91C2C", width: 1.5 } });
            s4.addText(narrative, { x: 0.9, y: 1.5, w: 8.2, h: 2.9, fontSize: 15, color: "1E293B", lineSpacingMultiple: 1.35, valign: "top" });

            // Slide 5: Closing
            const s5 = pptx.addSlide();
            s5.background = { color: "0F1930" };
            s5.addText("Terima Kasih", { x: 0, y: 2.0, w: 10, align: "center", fontSize: 40, bold: true, color: "FFFFFF" });
            s5.addText("PT Trimadara Karya Nusantara • Business Management System v2.0", { x: 0, y: 3.1, w: 10, align: "center", fontSize: 14, color: "FECDD3" });

            await pptx.writeFile({ fileName: `presentasi-${tab}-tkn-${todayISO()}.pptx` });
            showToast(bi("Presentasi PowerPoint (.pptx) berhasil diunduh.", "PowerPoint (.pptx) downloaded."), "success");
        });
    }


    /* ==================================
       12. MODULE 7: PROFIL SAYA (MY PROFILE)
    ================================== */
    const EDUCATION_LEVELS = ["SD", "SMP", "SMA", "S1", "S2", "S3"];

    function getEducationInstitutionLabel(level) {
        if (["SD", "SMP", "SMA"].includes(level)) {
            return bi("Nama Sekolah", "School Name");
        }
        return bi("Nama Perguruan Tinggi / Universitas", "University / College Name");
    }

    function parseStructuredEducation(profile) {
        const rawLevel = String(profile?.last_education || "").trim();
        const rawHistory = String(profile?.education_history || "").trim();

        let level = EDUCATION_LEVELS.includes(rawLevel.toUpperCase()) ? rawLevel.toUpperCase() : "";
        if (!level) {
            const combined = `${rawLevel} ${rawHistory}`;
            if (/\b(s[\s.-]*3|doktor|ph\.?d)\b/i.test(combined)) level = "S3";
            else if (/\b(s[\s.-]*2|magister|master)\b/i.test(combined)) level = "S2";
            else if (/\b(s[\s.-]*1|sarjana|bachelor|d[\s.-]*4)\b/i.test(combined)) level = "S1";
            else if (/\b(sma|smk|ma|slta|paket\s*c)\b/i.test(combined)) level = "SMA";
            else if (/\b(smp|mts|sltp|paket\s*b)\b/i.test(combined)) level = "SMP";
            else if (/\b(sd|mi|paket\s*a)\b/i.test(combined)) level = "SD";
        }

        let gradYear = profile?.education_grad_year ? String(profile.education_grad_year) : "";
        if (!gradYear && rawHistory) {
            const yrMatch = rawHistory.match(/\b(19[5-9]\d|20[0-4]\d)\b/);
            if (yrMatch) gradYear = yrMatch[1];
        }

        return {
            level,
            gradYear,
            major: String(profile?.education_major || "").trim(),
            institution: String(profile?.education_institution || "").trim()
        };
    }

    function composeEducationHistoryText(level, gradYear, major, institution) {
        const parts = [];
        if (level) parts.push(level);
        if (major) parts.push(major);
        if (institution) parts.push(institution);
        let text = parts.join(" — ");
        if (gradYear) text += `${text ? " " : ""}(${bi("Lulus", "Class of")} ${gradYear})`;
        return text.trim();
    }

    function buildGradYearOptions(selectedYear = "") {
        const maxY = new Date().getFullYear() + 1;
        let html = `<option value="">— ${bi("Pilih Tahun Lulus", "Select Graduation Year")} —</option>`;
        for (let y = maxY; y >= 1960; y--) {
            html += `<option value="${y}" ${String(selectedYear) === String(y) ? "selected" : ""}>${y}</option>`;
        }
        return html;
    }

    function buildMonthYearLabel(isoStr) {
        if (!isoStr) return "—";
        const parts = parsePlacementIsoParts(isoStr);
        if (!parts.year || !parts.month) return formatDate(isoStr);
        const mObj = PLACEMENT_MONTHS.find(m => m.val === Number(parts.month));
        const mName = mObj ? bi(mObj.id, mObj.en) : parts.month;
        return `${mName} ${parts.year}`;
    }

    function buildPeriodDisplayLabel(startDate, endDate, isCurrent) {
        if (!startDate) return "—";
        const sParts = parsePlacementIsoParts(startDate);
        const sMonthObj = PLACEMENT_MONTHS.find(m => m.val === Number(sParts.month));
        const sMonthName = sMonthObj ? bi(sMonthObj.id, sMonthObj.en) : sParts.month;

        if (isCurrent || !endDate) {
            return `${sMonthName} ${sParts.year} – ${bi("Sekarang", "Present")}`;
        }
        const eParts = parsePlacementIsoParts(endDate);
        const eMonthObj = PLACEMENT_MONTHS.find(m => m.val === Number(eParts.month));
        const eMonthName = eMonthObj ? bi(eMonthObj.id, eMonthObj.en) : eParts.month;

        if (sParts.year === eParts.year) {
            return `${sMonthName} – ${eMonthName} ${eParts.year}`;
        }
        return `${sMonthName} ${sParts.year} – ${eMonthName} ${eParts.year}`;
    }

        function calcHistoryDurationLabel(startDate, endDate, isCurrent) {
        if (!startDate) return "—";
        const today = todayISO();
        if (startDate > today) return bi("Belum dimulai", "Not started");

        const effectiveEnd = (isCurrent || !endDate) ? today : endDate;
        const sParts = parsePlacementIsoParts(startDate);
        const eParts = parsePlacementIsoParts(effectiveEnd);
        const sY = Number(sParts.year), sM = Number(sParts.month);
        const eY = Number(eParts.year), eM = Number(eParts.month);

        if (!sY || !sM || !eY || !eM) {
            const fallback = calcPlacementSpanLabel(startDate, effectiveEnd) || "—";
            return (isCurrent || !endDate) ? `${fallback} (${bi("sedang berjalan", "ongoing")})` : fallback;
        }

        // Hitung inklusif per bulan kalender (Jan–Jun 2026 = 6 bulan)
        const totalMonths = (eY - sY) * 12 + (eM - sM) + 1;
        if (totalMonths <= 0) return bi("Belum dimulai", "Not started");

        const years = Math.floor(totalMonths / 12);
        const months = totalMonths % 12;
        const parts = [];
        if (years > 0) parts.push(`${years} ${bi("tahun", years > 1 ? "years" : "year")}`);
        if (months > 0) parts.push(`${months} ${bi("bulan", months > 1 ? "months" : "month")}`);

        const label = parts.join(" ");
        return (isCurrent || !endDate)
            ? `${label} (${bi("sedang berjalan", "ongoing")})`
            : label;
    }

    function buildMonthOptionsOnly(selectedMonth = "") {
        return `<option value="">${bi("Bulan", "Month")}</option>` +
            PLACEMENT_MONTHS.map(m =>
                `<option value="${m.val}" ${String(selectedMonth) === String(m.val) ? "selected" : ""}>${escapeHTML(bi(m.id, m.en))}</option>`
            ).join("");
    }

    function buildPeriodYearOptions(selectedYear = "", minOffset = 35, maxOffset = 10) {
        const curY = new Date().getFullYear();
        let html = `<option value="">${bi("Tahun", "Year")}</option>`;
        for (let y = curY + maxOffset; y >= curY - minOffset; y--) {
            html += `<option value="${y}" ${String(selectedYear) === String(y) ? "selected" : ""}>${y}</option>`;
        }
        return html;
    }

    function validateWorkEvidenceFile(file) {
        if (!file) return "";
        const ext = String(file.name || "").split(".").pop().toLowerCase();
        const okExt = ["pdf", "jpg", "jpeg", "png", "webp"].includes(ext);
        const okMime = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type);
        if (!okExt || (file.type && !okMime)) {
            return bi("Format bukti tidak didukung! Gunakan PDF, JPG, PNG, atau WebP.", "Unsupported format! Use PDF, JPG, PNG, or WebP.");
        }
        if (file.size > 5 * 1024 * 1024) {
            return bi("Ukuran berkas bukti maksimal 5 MB.", "Maximum evidence file size is 5 MB.");
        }
        return "";
    }

    async function fetchWorkExperiences(userId) {
        if (!supabaseClient || !userId) return [];
        const { data, error } = await supabaseClient
            .from("employee_work_experiences")
            .select("*")
            .eq("user_id", userId)
            .order("is_current", { ascending: false })
            .order("start_date", { ascending: false });
        if (error) throw error;
        return data || [];
    }

        async function fetchPlacementHistories(employeeId, { useSelfRpc = false } = {}) {
        if (!supabaseClient) return [];
        let directError = null;

        if (employeeId) {
            const { data, error } = await supabaseClient
                .from("employee_placements")
                .select("*")
                .eq("employee_id", employeeId)
                .order("is_current", { ascending: false })
                .order("start_date", { ascending: false })
                .order("created_at", { ascending: false });
            if (!error && Array.isArray(data) && data.length > 0) {
                return data;
            }
            directError = error || null;
            if (!useSelfRpc) {
                if (directError) throw directError;
                return data || [];
            }
        }

        if (useSelfRpc) {
            const { data: rpcData, error: rpcErr } = await supabaseClient.rpc("get_my_placement_histories");
            if (!rpcErr && Array.isArray(rpcData)) {
                return rpcData;
            }
            if (directError) throw directError;
            if (rpcErr && !employeeId) throw rpcErr;
        }
        return [];
    }

    async function resolveEmployeeIdForProfile(profile) {
        if (profile?.employee_id) return profile.employee_id;
        const emp = await fetchMyEmployeeRow(profile);
        return emp?.id || null;
    }

    /* ---------- MODAL & RENDER: PENGALAMAN KERJA ---------- */
    function openWorkExperienceModal({ userId, employeeId, existing = null, onSaved }) {
        const sParts = parsePlacementIsoParts(existing?.start_date || "");
        const eParts = parsePlacementIsoParts(existing?.end_date || "");
        const isCurr = Boolean(existing?.is_current);

        const bodyHTML = `
            <div id="workExpModalNotice" class="hidden" style="margin-bottom:10px;"></div>
            <form id="workExpModalForm">
                <div class="form-grid">
                    <div class="form-group">
                        <label for="weCompany">${bi("Nama Perusahaan / Instansi *", "Company / Institution *")}</label>
                        <input type="text" id="weCompany" value="${escapeHTML(existing?.company_name || "")}" placeholder="${bi("Contoh: PT Maju Bersama Nusantara", "e.g. PT Example Corp")}" required>
                    </div>
                    <div class="form-group">
                        <label for="wePosition">${bi("Jabatan / Posisi *", "Position / Role *")}</label>
                        <input type="text" id="wePosition" value="${escapeHTML(existing?.position_title || "")}" placeholder="${bi("Contoh: Supervisor Produksi", "e.g. Production Supervisor")}" required>
                    </div>
                    <div class="form-group">
                        <label>${bi("Mulai Bekerja (Bulan / Tahun) *", "Start (Month / Year) *")}</label>
                        <div class="period-pair-grid">
                            <select id="weStartMonth" required>${buildMonthOptionsOnly(sParts.month)}</select>
                            <select id="weStartYear" required>${buildPeriodYearOptions(sParts.year, 40, 1)}</select>
                        </div>
                    </div>
                    <div class="form-group">
                        <label>${bi("Selesai Bekerja (Bulan / Tahun)", "End (Month / Year)")}</label>
                        <div class="period-pair-grid">
                            <select id="weEndMonth" ${isCurr ? "disabled" : ""}>${buildMonthOptionsOnly(eParts.month)}</select>
                            <select id="weEndYear" ${isCurr ? "disabled" : ""}>${buildPeriodYearOptions(eParts.year, 40, 1)}</select>
                        </div>
                        <label class="inline-check-row" for="weIsCurrent">
                            <input type="checkbox" id="weIsCurrent" ${isCurr ? "checked" : ""}>
                            <span>${bi("Masih bekerja di sini (sekarang)", "Currently working here")}</span>
                        </label>
                    </div>
                    <div class="form-group full-width">
                        <label for="weDesc">${bi("Ringkasan Tugas / Tanggung Jawab (Opsional)", "Job Description (Optional)")}</label>
                        <textarea id="weDesc" rows="3" placeholder="${bi("Jelaskan secara singkat tanggung jawab atau pencapaian utama...", "Briefly describe key responsibilities...")}">${escapeHTML(existing?.job_description || "")}</textarea>
                    </div>
                    <div class="form-group full-width">
                        <label for="weEvidence">${bi("Bukti Pengalaman Kerja (Paklaring, Surat Keterangan Kerja, SK, dll.)", "Supporting Document (Reference Letter, Certificate, etc.)")}</label>
                        <input type="file" id="weEvidence" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp">
                        <div class="form-hint">${bi("Format: PDF, JPG, PNG, atau WebP (maks. 5 MB). Opsional.", "Format: PDF, JPG, PNG, or WebP (max 5 MB). Optional.")}</div>
                        ${existing?.evidence_path ? `
                            <div class="history-attachment-bar" style="margin-top:8px;">
                                <span class="badge badge-blue">${/\.pdf$/i.test(existing.evidence_path) ? "PDF" : "IMG"}</span>
                                <span style="flex:1;">${bi("Berkas saat ini", "Current file")}: <strong>${escapeHTML(existing.evidence_name || "Bukti Kerja")}</strong></span>
                                <label class="inline-check-row" style="margin:0;color:var(--error);">
                                    <input type="checkbox" id="weRemoveOldEvidence">
                                    <span>${bi("Hapus bukti lama", "Remove old file")}</span>
                                </label>
                            </div>` : ""}
                    </div>
                </div>
            </form>
        `;

        const footerHTML = `
            <button type="button" class="btn btn-secondary btn-sm" id="weCancelBtn">${t("common.cancel")}</button>
            <button type="button" class="btn btn-primary btn-sm" id="weSaveBtn">${existing ? bi("Simpan Perubahan", "Save Changes") : bi("Simpan Pengalaman Kerja", "Save Experience")}</button>
        `;

        openModal(
            existing ? bi("Edit Pengalaman Kerja", "Edit Work Experience") : bi("Tambah Pengalaman Kerja", "Add Work Experience"),
            bodyHTML,
            footerHTML,
            "lg"
        );

        const currCb = document.getElementById("weIsCurrent");
        const endMSel = document.getElementById("weEndMonth");
        const endYSel = document.getElementById("weEndYear");
        currCb?.addEventListener("change", () => {
            const checked = Boolean(currCb.checked);
            if (endMSel) { endMSel.disabled = checked; if (checked) endMSel.value = ""; }
            if (endYSel) { endYSel.disabled = checked; if (checked) endYSel.value = ""; }
        });

        document.getElementById("weCancelBtn")?.addEventListener("click", closeModal);
        document.getElementById("weSaveBtn")?.addEventListener("click", async () => {
            showNotice("workExpModalNotice", "");
            const companyName = (document.getElementById("weCompany")?.value || "").trim();
            const positionTitle = (document.getElementById("wePosition")?.value || "").trim();
            const sM = document.getElementById("weStartMonth")?.value || "";
            const sY = document.getElementById("weStartYear")?.value || "";
            const isCurrent = Boolean(currCb?.checked);
            const eM = endMSel?.value || "";
            const eY = endYSel?.value || "";
            const desc = (document.getElementById("weDesc")?.value || "").trim() || null;
            const file = document.getElementById("weEvidence")?.files?.[0] || null;
            const removeOld = Boolean(document.getElementById("weRemoveOldEvidence")?.checked);

            if (!companyName || !positionTitle) {
                showNotice("workExpModalNotice", bi("Nama perusahaan dan jabatan wajib diisi.", "Company name and position are required."), "error");
                return;
            }
            if (!sM || !sY) {
                showNotice("workExpModalNotice", bi("Pilih bulan dan tahun mulai bekerja.", "Select start month and year."), "error");
                return;
            }
            const startDate = buildPlacementIsoDate(sY, sM, 1);
            let endDate = null;
            if (!isCurrent) {
                if (!eM || !eY) {
                    showNotice("workExpModalNotice", bi("Pilih bulan dan tahun selesai, atau centang \"Masih bekerja di sini\".", "Select end month/year or check currently working."), "error");
                    return;
                }
                const lastDay = getPlacementDaysInMonth(Number(eY), Number(eM));
                endDate = buildPlacementIsoDate(eY, eM, lastDay);
                if (endDate < startDate) {
                    showNotice("workExpModalNotice", bi("Periode selesai tidak boleh lebih awal dari periode mulai.", "End period cannot precede start period."), "error");
                    return;
                }
            }

            const fileErr = validateWorkEvidenceFile(file);
            if (fileErr) {
                showNotice("workExpModalNotice", fileErr, "error");
                return;
            }

            setButtonLoading("weSaveBtn", true, bi("Menyimpan...", "Saving..."), bi("Simpan", "Save"));
            try {
                let evPath = removeOld ? null : (existing?.evidence_path || null);
                let evName = removeOld ? null : (existing?.evidence_name || null);
                let evType = removeOld ? null : (existing?.evidence_type || null);
                const oldPathToRemove = (removeOld || file) && existing?.evidence_path ? existing.evidence_path : null;

                if (file) {
                    const ext = String(file.name.split(".").pop() || "bin").toLowerCase();
                    const contentType = ext === "pdf" ? "application/pdf" : (file.type || `image/${ext === "jpg" ? "jpeg" : ext}`);
                    const newPath = `${userId}/work-exp/exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                    const { error: upErr } = await supabaseClient.storage
                        .from("employee-docs")
                        .upload(newPath, file, { upsert: true, contentType });
                    if (upErr) throw upErr;
                    evPath = newPath;
                    evName = file.name;
                    evType = contentType;
                }

                const payload = {
                    user_id: userId,
                    employee_id: employeeId || null,
                    company_name: companyName,
                    position_title: positionTitle,
                    start_date: startDate,
                    end_date: isCurrent ? null : endDate,
                    is_current: isCurrent,
                    job_description: desc,
                    evidence_path: evPath,
                    evidence_name: evName,
                    evidence_type: evType,
                    updated_at: new Date().toISOString()
                };

                const res = existing?.id
                    ? await supabaseClient.from("employee_work_experiences").update(payload).eq("id", existing.id)
                    : await supabaseClient.from("employee_work_experiences").insert(payload);
                if (res.error) throw res.error;

                if (oldPathToRemove && oldPathToRemove !== evPath) {
                    await supabaseClient.storage.from("employee-docs").remove([oldPathToRemove]);
                }

                await logActivity("Profil", `${existing ? "Memperbarui" : "Menambahkan"} pengalaman kerja di ${companyName}`);
                closeModal();
                showToast(bi("Pengalaman kerja berhasil disimpan.", "Work experience saved."), "success");
                if (typeof onSaved === "function") await onSaved();
            } catch (err) {
                setButtonLoading("weSaveBtn", false, "...", bi("Simpan", "Save"));
                showNotice("workExpModalNotice", err.message || bi("Gagal menyimpan pengalaman kerja.", "Failed to save work experience."), "error");
            }
        });
}

    async function renderWorkExperiencesBlock(containerEl, { userId, employeeId = null, canEdit = false, onChanged = null }) {
        if (!containerEl) return;
        containerEl.innerHTML = `<div class="empty-state">${t("common.loading")}</div>`;

        let rows = [];
        try {
            rows = await fetchWorkExperiences(userId);
        } catch (err) {
            containerEl.innerHTML = `<div class="inline-notice error">${escapeHTML(err.message)}</div>`;
            return;
        }

        const signedMap = new Map();
        await Promise.all(rows.map(async r => {
            if (r.evidence_path) {
                const url = await getSignedUrl("employee-docs", r.evidence_path, 3600);
                if (url) signedMap.set(r.id, url);
            }
        }));

        if (!rows.length) {
            containerEl.innerHTML = `<div class="empty-state">${bi("Belum ada data pengalaman kerja yang ditambahkan.", "No work experience added yet.")}</div>`;
            return;
        }

        containerEl.innerHTML = `<div class="history-list">
            ${rows.map(r => {
                const periodLabel = buildPeriodDisplayLabel(r.start_date, r.end_date, r.is_current);
                const durationLabel = calcHistoryDurationLabel(r.start_date, r.end_date, r.is_current);
                const url = signedMap.get(r.id) || "";
                const isPdf = String(r.evidence_type || "").includes("pdf") || /\.pdf$/i.test(String(r.evidence_path || ""));
                return `
                    <article class="history-card is-work ${r.is_current ? "is-current" : ""}">
                        <div class="history-card-top">
                            <div>
                                <h5 class="history-card-title">${escapeHTML(r.position_title)}</h5>
                                <div class="history-card-sub">${escapeHTML(r.company_name)}</div>
                            </div>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                                <span class="badge ${r.is_current ? "badge-green" : "badge-gray"}">${r.is_current ? bi("Sedang Berjalan", "Current") : bi("Selesai", "Completed")}</span>
                                ${canEdit ? `
                                    <button type="button" class="btn btn-secondary btn-xs" data-we-edit="${escapeHTML(r.id)}">${t("common.edit")}</button>
                                    <button type="button" class="btn btn-danger btn-xs" data-we-del="${escapeHTML(r.id)}">${t("common.delete")}</button>
                                ` : ""}
                            </div>
                        </div>
                        <div class="history-meta-row">
                            <span>${bi("Periode", "Period")}: <strong>${escapeHTML(periodLabel)}</strong></span>
                            <span>${bi("Lama Kerja", "Duration")}: <strong>${escapeHTML(durationLabel)}</strong></span>
                        </div>
                        ${r.job_description ? `<div class="history-desc">${nl2brEscaped(r.job_description)}</div>` : ""}
                        ${url ? `
                            <div class="history-attachment-bar">
                                <span class="badge ${isPdf ? "badge-red" : "badge-blue"}">${isPdf ? "PDF" : "IMG"}</span>
                                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(r.evidence_name || "Bukti Pengalaman Kerja")}</span>
                                ${isPdf
                                    ? `<a href="${escapeHTML(url)}" target="_blank" rel="noopener" class="btn btn-navy btn-xs">${bi("Lihat / Unduh", "View / Download")}</a>`
                                    : `<button type="button" class="btn btn-navy btn-xs" data-we-lb="${escapeHTML(url)}" data-cap="${escapeHTML(r.evidence_name || r.company_name)}">${bi("Lihat Bukti", "View")}</button>`}
                            </div>` : `<div class="form-hint" style="margin:0;">${bi("Tidak ada bukti lampiran (paklaring/SK) terunggah.", "No supporting document uploaded.")}</div>`}
                    </article>`;
            }).join("")}
        </div>`;

        containerEl.querySelectorAll("[data-we-lb]").forEach(btn => {
            btn.addEventListener("click", () => openLightbox(btn.dataset.weLb, btn.dataset.cap));
        });
        if (!canEdit) return;

        containerEl.querySelectorAll("[data-we-edit]").forEach(btn => {
            btn.addEventListener("click", () => {
                const row = rows.find(x => x.id === btn.dataset.weEdit);
                if (row) openWorkExperienceModal({ userId, employeeId, existing: row, onSaved: () => {
                    renderWorkExperiencesBlock(containerEl, { userId, employeeId, canEdit, onChanged });
                    if (typeof onChanged === "function") onChanged();
                }});
            });
        });
        containerEl.querySelectorAll("[data-we-del]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const row = rows.find(x => x.id === btn.dataset.weDel);
                if (!row) return;
                if (!confirm(bi(`Hapus pengalaman kerja di "${row.company_name}"?`, `Delete work experience at "${row.company_name}"?`))) return;
                const { error } = await supabaseClient.from("employee_work_experiences").delete().eq("id", row.id);
                if (error) { showToast(error.message, "error"); return; }
                if (row.evidence_path) {
                    await supabaseClient.storage.from("employee-docs").remove([row.evidence_path]);
                }
                showToast(bi("Pengalaman kerja berhasil dihapus.", "Work experience deleted."), "success");
                await renderWorkExperiencesBlock(containerEl, { userId, employeeId, canEdit, onChanged });
                if (typeof onChanged === "function") onChanged();
            });
        });
    }

    /* ---------- MODAL & RENDER: RIWAYAT PENEMPATAN (KHUSUS SUPER ADMIN UNTUK UBAH) ---------- */
    async function syncEmployeePlacementSummary(employeeId) {
        if (!supabaseClient || !employeeId) return;
        try {
            const rows = await fetchPlacementHistories(employeeId);
            const top = rows.find(r => r.is_current) || rows[0] || null;
            const summary = top
                ? {
                    placement_region: top.region_name || null,
                    placement_position: top.position_title || null,
                    placement_start_date: top.start_date || null,
                    placement_end_date: top.is_current ? null : (top.end_date || null)
                }
                : {
                    placement_region: null,
                    placement_position: null,
                    placement_start_date: null,
                    placement_end_date: null
                };
            await supabaseClient.from("employees").update(summary).eq("id", employeeId);
        } catch {}
    }
    
    function openPlacementHistoryModal({ employeeId, employeeName = "", existing = null, defaultPosition = "", onSaved }) {
        if (!isSuperAdmin(state.currentProfile?.role)) {
            showToast(bi("Riwayat penempatan hanya dapat diubah oleh Super Admin.", "Only Super Admin can update placement history."), "error");
            return;
        }
        const regions = getPlacementRegionsData();
        const sParts = parsePlacementIsoParts(existing?.start_date || "");
        const eParts = parsePlacementIsoParts(existing?.end_date || "");
        const isCurr = Boolean(existing?.is_current);
        const existingPos = String(existing ? (existing.position_title || "") : (defaultPosition || "")).trim();
        const inPreset = existingPos && PLACEMENT_POSITION_OPTIONS.includes(existingPos);
        const existingReg = String(existing?.region_name || "").trim();
        const existingProv = existing?.province_name || (existingReg && window.REGION_TO_PROVINCE?.[existingReg]) || "";
        const saveLabel = existing
            ? bi("Simpan Perubahan", "Save Changes")
            : bi("Simpan Riwayat Penempatan", "Save Placement");

        const bodyHTML = `
            <div id="phModalNotice" class="hidden" style="margin-bottom:10px;"></div>
            <form id="phModalForm">
                <div class="form-grid">
                    <div class="form-group">
                        <label for="phProvince">${bi("Filter Provinsi (Opsional)", "Filter Province (Optional)")}</label>
                        <select id="phProvince">
                            <option value="">— ${bi("Semua Provinsi", "All Provinces")} —</option>
                            ${regions.map(g => `<option value="${escapeHTML(g.province)}" ${g.province === existingProv ? "selected" : ""}>${escapeHTML(g.province)}</option>`).join("")}
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="phSearchRegion">${bi("Cari Kabupaten / Kota", "Search Regency / City")}</label>
                        <input type="search" id="phSearchRegion" placeholder="${bi("Contoh: Palembang, Yogyakarta, Bandung...", "e.g. Palembang, Yogyakarta...")}">
                    </div>
                    <div class="form-group">
                        <label for="phRegion">${bi("Kabupaten / Kota Penempatan *", "Regency / City *")}</label>
                        <select id="phRegion" required></select>
                    </div>
                    <div class="form-group">
                        <label for="phPosSelect">${bi("Bertugas Sebagai (Jabatan) *", "Position / Role *")}</label>
                        <select id="phPosSelect" required>
                            <option value="">— ${bi("Pilih Jabatan", "Select Position")} —</option>
                            ${PLACEMENT_POSITION_OPTIONS.map(p => `<option value="${escapeHTML(p)}" ${inPreset && existingPos === p ? "selected" : ""}>${escapeHTML(p)}</option>`).join("")}
                            <option value="__custom__" ${existingPos && !inPreset ? "selected" : ""}>${bi("+ Lainnya (tulis manual)", "+ Other (custom)")}</option>
                        </select>
                        <input type="text" id="phPosCustom" class="${existingPos && !inPreset ? "" : "hidden"}" value="${!inPreset ? escapeHTML(existingPos) : ""}" placeholder="${bi("Contoh: SPV Produksi", "e.g. Production Supervisor")}" style="margin-top:8px;">
                    </div>
                    <div class="form-group">
                        <label>${bi("Mulai Penempatan (Bulan / Tahun) *", "Start (Month / Year) *")}</label>
                        <div class="period-pair-grid">
                            <select id="phStartMonth" required>${buildMonthOptionsOnly(sParts.month)}</select>
                            <select id="phStartYear" required>${buildPeriodYearOptions(sParts.year, 25, 10)}</select>
                        </div>
                    </div>
                    <div class="form-group">
                        <label>${bi("Akhir Penempatan (Bulan / Tahun)", "End (Month / Year)")}</label>
                        <div class="period-pair-grid">
                            <select id="phEndMonth" ${isCurr ? "disabled" : ""}>${buildMonthOptionsOnly(eParts.month)}</select>
                            <select id="phEndYear" ${isCurr ? "disabled" : ""}>${buildPeriodYearOptions(eParts.year, 25, 10)}</select>
                        </div>
                        <label class="inline-check-row" for="phIsCurrent">
                            <input type="checkbox" id="phIsCurrent" ${isCurr ? "checked" : ""}>
                            <span>${bi("Sampai sekarang (Sedang Berjalan)", "Until present (Ongoing)")}</span>
                        </label>
                    </div>
                    <div class="form-group full-width">
                        <label for="phNotes">${bi("Catatan Penugasan (Opsional)", "Notes (Optional)")}</label>
                        <input type="text" id="phNotes" value="${escapeHTML(existing?.notes || "")}" placeholder="${bi("Nomor SK mutasi / keterangan tambahan", "Assignment letter ref / notes")}">
                    </div>
                </div>
                <div class="placement-preview-bar" id="phPreviewBar" style="margin-top:12px;"></div>
            </form>
        `;

        const footerHTML = `
            <button type="button" class="btn btn-secondary btn-sm" id="phCancelBtn">${t("common.cancel")}</button>
            <button type="button" class="btn btn-primary btn-sm" id="phSaveBtn">${saveLabel}</button>
        `;

        openModal(
            `${existing ? bi("Edit", "Edit") : bi("Tambah", "Add")} ${bi("Riwayat Penempatan", "Placement History")}${employeeName ? ` — ${employeeName}` : ""}`,
            bodyHTML,
            footerHTML,
            "lg"
        );

        const provEl = document.getElementById("phProvince");
        const searchEl = document.getElementById("phSearchRegion");
        const regEl = document.getElementById("phRegion");
        const posSel = document.getElementById("phPosSelect");
        const posCustom = document.getElementById("phPosCustom");
        const currCb = document.getElementById("phIsCurrent");
        const eMEl = document.getElementById("phEndMonth");
        const eYEl = document.getElementById("phEndYear");

        function fillPhRegions(keepVal = "") {
            const pf = provEl?.value || "";
            const q = (searchEl?.value || "").trim().toLowerCase();
            const cur = keepVal || regEl?.value || "";
            const groups = regions
                .filter(g => !pf || g.province === pf)
                .map(g => ({
                    province: g.province,
                    items: g.items.filter(n => !q || n.toLowerCase().includes(q) || g.province.toLowerCase().includes(q))
                }))
                .filter(g => g.items.length > 0);
            let html = `<option value="">— ${bi("Pilih Kabupaten / Kota", "Select Regency / City")} —</option>`;
            groups.forEach(g => {
                html += `<optgroup label="${escapeHTML(g.province)}">` +
                    g.items.map(n => `<option value="${escapeHTML(n)}" ${n === cur ? "selected" : ""}>${escapeHTML(n)}</option>`).join("") +
                    `</optgroup>`;
            });
            if (cur && !groups.some(g => g.items.includes(cur))) {
                html += `<option value="${escapeHTML(cur)}" selected>${escapeHTML(cur)}</option>`;
            }
            if (regEl) regEl.innerHTML = html;
        }

        function updatePhPreview() {
            const bar = document.getElementById("phPreviewBar");
            if (!bar) return;
            const reg = regEl?.value || "";
            const pos = posSel?.value === "__custom__" ? (posCustom?.value || "").trim() : (posSel?.value || "");
            const sM = document.getElementById("phStartMonth")?.value || "";
            const sY = document.getElementById("phStartYear")?.value || "";
            const isC = Boolean(currCb?.checked);
            const eM = eMEl?.value || "";
            const eY = eYEl?.value || "";
            if (!sM || !sY) {
                bar.innerHTML = `<span class="badge badge-gray">${bi("Pratinjau", "Preview")}</span><span class="form-hint" style="margin:0;">${bi("Lengkapi kab/kota, jabatan, dan periode.", "Complete city, role, and period.")}</span>`;
                return;
            }
            const sIso = buildPlacementIsoDate(sY, sM, 1);
            const eIso = (!isC && eM && eY) ? buildPlacementIsoDate(eY, eM, getPlacementDaysInMonth(Number(eY), Number(eM))) : null;
            if (!isC && eIso && eIso < sIso) {
                bar.innerHTML = `<span class="badge badge-red">${bi("Periode Tidak Valid", "Invalid Period")}</span><span class="form-hint" style="margin:0;color:var(--error);">${bi("Periode selesai mendahului mulai.", "End date precedes start date.")}</span>`;
                return;
            }
            const pText = buildPeriodDisplayLabel(sIso, eIso, isC);
            const dText = (isC || eIso) ? calcHistoryDurationLabel(sIso, eIso, isC) : "—";
            bar.innerHTML = `
                <span class="badge ${isC ? "badge-green" : "badge-gray"}">${isC ? bi("Sedang Berjalan", "Ongoing") : bi("Selesai", "Completed")}</span>
                <span class="placement-preview-text">${escapeHTML(pText)} (<strong>${escapeHTML(dText)}</strong>) ${pos ? `· ${bi("sebagai", "as")} ${escapeHTML(pos)}` : ""} ${reg ? `${bi("di", "in")} <strong>${escapeHTML(reg)}</strong>` : ""}</span>
            `;
        }

        fillPhRegions(existingReg);
        updatePhPreview();

        provEl?.addEventListener("change", () => { fillPhRegions(""); updatePhPreview(); });
        searchEl?.addEventListener("input", () => fillPhRegions(""));
        regEl?.addEventListener("change", updatePhPreview);
        posSel?.addEventListener("change", () => {
            posCustom?.classList.toggle("hidden", posSel.value !== "__custom__");
            if (posSel.value === "__custom__") posCustom?.focus();
            updatePhPreview();
        });
        posCustom?.addEventListener("input", updatePhPreview);
        currCb?.addEventListener("change", () => {
            const c = Boolean(currCb.checked);
            if (eMEl) { eMEl.disabled = c; if (c) eMEl.value = ""; }
            if (eYEl) { eYEl.disabled = c; if (c) eYEl.value = ""; }
            updatePhPreview();
        });
        ["phStartMonth", "phStartYear", "phEndMonth", "phEndYear"].forEach(id => {
            document.getElementById(id)?.addEventListener("change", updatePhPreview);
        });

        document.getElementById("phCancelBtn")?.addEventListener("click", closeModal);
        document.getElementById("phSaveBtn")?.addEventListener("click", async () => {
            showNotice("phModalNotice", "");
            const regionName = (regEl?.value || "").trim();
            const positionTitle = posSel?.value === "__custom__" ? (posCustom?.value || "").trim() : (posSel?.value || "").trim();
            const sM = document.getElementById("phStartMonth")?.value || "";
            const sY = document.getElementById("phStartYear")?.value || "";
            const isCurrent = Boolean(currCb?.checked);
            const eM = eMEl?.value || "";
            const eY = eYEl?.value || "";
            const notes = (document.getElementById("phNotes")?.value || "").trim() || null;

            if (!regionName) { showNotice("phModalNotice", bi("Pilih Kabupaten / Kota penempatan.", "Select regency / city."), "error"); return; }
            if (!positionTitle) { showNotice("phModalNotice", bi("Pilih atau isi jabatan penempatan.", "Select or enter position."), "error"); return; }
            if (!sM || !sY) { showNotice("phModalNotice", bi("Pilih bulan dan tahun mulai penempatan.", "Select start month and year."), "error"); return; }

            const startDate = buildPlacementIsoDate(sY, sM, 1);
            let endDate = null;
            if (!isCurrent) {
                if (!eM || !eY) {
                    showNotice("phModalNotice", bi("Pilih bulan dan tahun akhir, atau centang \"Sampai sekarang (Sedang Berjalan)\".", "Select end period or check ongoing."), "error");
                    return;
                }
                endDate = buildPlacementIsoDate(eY, eM, getPlacementDaysInMonth(Number(eY), Number(eM)));
                if (endDate < startDate) {
                    showNotice("phModalNotice", bi("Periode akhir tidak boleh lebih awal dari periode mulai.", "End period cannot precede start period."), "error");
                    return;
                }
            }

            const provinceName = (window.REGION_TO_PROVINCE?.[regionName]) || (provEl?.value || null);
            const payload = {
                employee_id: employeeId,
                region_name: regionName,
                province_name: provinceName,
                position_title: positionTitle,
                start_date: startDate,
                end_date: isCurrent ? null : endDate,
                is_current: isCurrent,
                notes,
                updated_by: state.currentUser?.id || null,
                updated_at: new Date().toISOString()
            };
            if (!existing?.id) payload.created_by = state.currentUser?.id || null;

            setButtonLoading("phSaveBtn", true, bi("Menyimpan...", "Saving..."), saveLabel);
            const res = existing?.id
                ? await supabaseClient.from("employee_placements").update(payload).eq("id", existing.id)
                : await supabaseClient.from("employee_placements").insert(payload);

            if (res.error) {
                setButtonLoading("phSaveBtn", false, bi("Menyimpan...", "Saving..."), saveLabel);
                showNotice("phModalNotice", res.error.message, "error");
                return;
            }
          
            await syncEmployeePlacementSummary(employeeId);
            await logActivity("Penempatan", `${existing ? "Memperbarui" : "Menambahkan"} riwayat penempatan ${employeeName || employeeId}: ${positionTitle} di ${regionName}`);
            closeModal();
            showToast(bi("Riwayat penempatan berhasil disimpan.", "Placement history saved."), "success");
            if (typeof onSaved === "function") await onSaved();
        });
    }

    async function syncEmployeePlacementSummary(employeeId) {
        if (!supabaseClient || !employeeId) return;
        try {
            const rows = await fetchPlacementHistories(employeeId);
            const top = rows.find(r => r.is_current) || rows[0] || null;
            const summary = top
                ? {
                    placement_region: top.region_name || null,
                    placement_position: top.position_title || null,
                    placement_start_date: top.start_date || null,
                    placement_end_date: top.is_current ? null : (top.end_date || null)
                }
                : {
                    placement_region: null,
                    placement_position: null,
                    placement_start_date: null,
                    placement_end_date: null
                };
            await supabaseClient.from("employees").update(summary).eq("id", employeeId);
        } catch {}
    }

    async function renderPlacementHistoryBlock(containerEl, {
        employeeId,
        employeeName = "",
        allowManage = false,
        useSelfRpc = false,
        onChanged = null,
        onModalCancel = null
    }) {
        if (!containerEl) return;
        if (!employeeId && !useSelfRpc) {
            containerEl.innerHTML = `<div class="empty-state">${bi("Akun ini belum tertaut ke data karyawan di Management Manpower, sehingga riwayat penempatan belum dapat dicatat.", "Account not linked to a Manpower record yet.")}</div>`;
            return;
        }
        containerEl.innerHTML = `<div class="empty-state">${t("common.loading")}</div>`;

        let rows = [];
        try {
            if (useSelfRpc && !employeeId) {
                const { data, error } = await supabaseClient.rpc("get_my_placement_histories");
                if (error) throw error;
                rows = data || [];
            } else {
                rows = await fetchPlacementHistories(employeeId);
            }
        } catch (err) {
            containerEl.innerHTML = `<div class="inline-notice error">${escapeHTML(err.message)}</div>`;
            return;
        }

        const canMutate = Boolean(allowManage && employeeId && isSuperAdmin(state.currentProfile?.role));
        const toolbarHTML = canMutate ? `
            <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
                <button type="button" class="btn btn-primary btn-xs" data-ph-add="1">${bi("+ Tambah Riwayat Penempatan", "+ Add Placement History")}</button>
            </div>` : "";

        if (!rows.length) {
            containerEl.innerHTML = `
                ${toolbarHTML}
                <div class="empty-state">${bi("Belum ada riwayat penempatan yang tercatat.", "No placement history recorded yet.")}</div>
            `;
        } else {
            containerEl.innerHTML = `
                ${toolbarHTML}
                <div class="history-list">
                    ${rows.map(r => {
                        const prov = r.province_name || window.REGION_TO_PROVINCE?.[r.region_name] || "";
                        const periodLabel = buildPeriodDisplayLabel(r.start_date, r.end_date, r.is_current);
                        const durationLabel = calcHistoryDurationLabel(r.start_date, r.end_date, r.is_current);
                        return `
                            <article class="history-card ${r.is_current ? "is-current" : ""}">
                                <div class="history-card-top">
                                    <div>
                                        <h5 class="history-card-title">${escapeHTML(r.region_name)}${prov ? ` <span style="font-weight:500;font-size:12px;color:var(--muted);">(${escapeHTML(prov)})</span>` : ""}</h5>
                                        <div class="history-card-sub">${bi("Bertugas sebagai", "Role")}: <strong style="color:var(--text-strong);">${escapeHTML(r.position_title)}</strong></div>
                                    </div>
                                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                                        <span class="badge ${r.is_current ? "badge-green" : "badge-gray"}">${r.is_current ? bi("Sedang Berjalan", "Ongoing") : bi("Selesai", "Completed")}</span>
                                        ${canMutate ? `
                                            <button type="button" class="btn btn-secondary btn-xs" data-ph-edit="${escapeHTML(r.id)}">${t("common.edit")}</button>
                                            <button type="button" class="btn btn-danger btn-xs" data-ph-del="${escapeHTML(r.id)}">${t("common.delete")}</button>
                                        ` : ""}
                                    </div>
                                </div>
                                <div class="history-meta-row">
                                    <span>${bi("Periode", "Period")}: <strong>${escapeHTML(periodLabel)}</strong></span>
                                    <span>${bi("Lama Tugas", "Duration")}: <strong>${escapeHTML(durationLabel)}</strong></span>
                                </div>
                                ${r.notes ? `<div class="history-desc">${bi("Catatan", "Notes")}: ${escapeHTML(r.notes)}</div>` : ""}
                            </article>`;
                    }).join("")}
                </div>
            `;
        }

        if (!canMutate) return;

        containerEl.querySelector("[data-ph-add]")?.addEventListener("click", () => {
            openPlacementHistoryModal({
                employeeId,
                employeeName,
                existing: null,
                onSaved: async () => {
                    if (typeof onChanged === "function") await onChanged();
                    else await renderPlacementHistoryBlock(containerEl, { employeeId, employeeName, allowManage, useSelfRpc, onChanged, onModalCancel });
                }
            });
        });

        containerEl.querySelectorAll("[data-ph-edit]").forEach(btn => {
            btn.addEventListener("click", () => {
                const row = rows.find(x => x.id === btn.dataset.phEdit);
                if (row) openPlacementHistoryModal({
                    employeeId,
                    employeeName,
                    existing: row,
                    onSaved: async () => {
                        if (typeof onChanged === "function") await onChanged();
                        else await renderPlacementHistoryBlock(containerEl, { employeeId, employeeName, allowManage, useSelfRpc, onChanged, onModalCancel });
                    }
                });
            });
        });

        containerEl.querySelectorAll("[data-ph-del]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const row = rows.find(x => x.id === btn.dataset.phDel);
                if (!row) return;
                if (!confirm(bi(`Hapus riwayat penempatan "${row.region_name}" (${row.position_title})?`, `Delete placement "${row.region_name}"?`))) return;
                const { error } = await supabaseClient.from("employee_placements").delete().eq("id", row.id);
                if (error) { showToast(error.message, "error"); return; }
                await syncEmployeePlacementSummary(employeeId);
                await logActivity("Penempatan", `Menghapus riwayat penempatan ${employeeName || employeeId}: ${row.region_name}`);
                showToast(bi("Riwayat penempatan dihapus.", "Placement history deleted."), "success");
                if (typeof onChanged === "function") await onChanged();
                else await renderPlacementHistoryBlock(containerEl, { employeeId, employeeName, allowManage, useSelfRpc, onChanged, onModalCancel });
            });
        });
    }               
                
    async function renderProfile(container, profile, token) {
    renderLoading(container, t("nav.profile"));

    const [empRes, freshProfRes] = await Promise.allSettled([
        profile.employee_id
            ? supabaseClient.from("employees").select("*").eq("id", profile.employee_id).maybeSingle()
            : Promise.resolve({ data: null }),
        supabaseClient.from("profiles").select("*").eq("id", state.currentUser.id).single()
    ]);
    if (token !== state.activePageToken) return;

    const freshProfile = (freshProfRes.status === "fulfilled" && freshProfRes.value.data) ? freshProfRes.value.data : profile;
    state.currentProfile = Object.assign({}, state.currentProfile, freshProfile);

    let emp = (empRes.status === "fulfilled" && empRes.value.data) ? empRes.value.data : null;
    if (!emp && freshProfile.email) {
        const { data: empByEmail } = await supabaseClient
            .from("employees")
            .select("*")
            .ilike("email", freshProfile.email.trim)
            .maybeSingle();
        if (token !== state.activePageToken) return;
        if (empByEmail) emp = empByEmail;
    }

    await refreshUserAvatar();
    if (token !== state.activePageToken) return;

    const docsConfig = [
        { key: "ktp_path", label: "KTP", accept: "image/*,.pdf" },
        { key: "kk_path", label: "KK (Kartu Keluarga)", accept: "image/*,.pdf" },
        { key: "sim_path", label: "SIM", accept: "image/*,.pdf" },
        { key: "ijazah_path", label: bi("Ijazah Terakhir", "Latest Diploma"), accept: "image/*,.pdf" }
    ];
    const docUrls = {};
    for (const dc of docsConfig) {
        docUrls[dc.key] = freshProfile[dc.key] ? await getSignedUrl("employee-docs", freshProfile[dc.key]) : null;
    }
    if (token !== state.activePageToken) return;

    const religions = ["Islam", "Kristen Protestan", "Katolik", "Hindu", "Buddha", "Konghucu", "Lainnya"];
    const educationLevels = [
        "SD / Sederajat",
        "SMP / Sederajat",
        "SMA / SMK / Sederajat",
        "D1 / Diploma I",
        "D2 / Diploma II",
        "D3 / Diploma III",
        "D4 / Sarjana Terapan",
        "S1 / Sarjana",
        "S2 / Magister",
        "S3 / Doktor",
        "Lainnya"
    ];
    const savedLastEdu = String(freshProfile.last_education || "").trim();
    const hasLegacyEduOnly = Boolean(
        !savedLastEdu &&
        !freshProfile.education_grad_year &&
        !freshProfile.education_major &&
        !freshProfile.education_institution &&
        freshProfile.education_history
    );
    const curYear = new Date().getFullYear();
    const name = getDisplayName(freshProfile);
    const resolvedEmployeeId = emp?.id || freshProfile.employee_id || null;

    container.innerHTML = `
        <div class="page-heading">
            <div><h2>${t("nav.profile")}</h2><p>${bi("Kelola foto profil, biodata lengkap, pendidikan terakhir, riwayat penempatan, pengalaman kerja, lampiran dokumen pribadi, dan kata sandi.", "Manage your photo, biodata, latest education, placement history, work experience, personal documents, and password.")}</p></div>
        </div>
        <div id="profileNotice" class="hidden"></div>

        <!-- FOTO PROFIL & INFO KEPEGAWAIAN -->
        <div class="dashboard-panel">
            <div class="profile-hero">
                <div class="profile-photo-box" id="profilePhotoPreview">
                    ${state.currentAvatarUrl ? `<img src="${escapeHTML(state.currentAvatarUrl)}" alt="${escapeHTML(name)}">` : escapeHTML(name.charAt(0).toUpperCase())}
                </div>
                <div style="flex:1;min-width:220px;">
                    <h3 style="margin-bottom:4px;color:var(--text-strong);">${escapeHTML(name)}</h3>
                    <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">${escapeHTML(freshProfile.email || "")} · ${escapeHTML(ROLE_NAMES[freshProfile.role] || "")}</div>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                        <label class="btn btn-primary btn-sm" style="cursor:pointer;">
                            📷 ${bi("Ganti Foto Profil", "Change Photo")}
                            <input type="file" id="avatarUploadInput" accept="image/*" class="hidden">
                        </label>
                        <span class="form-hint" style="margin:0;">JPG/PNG/WebP, maks 3 MB</span>
                    </div>
                </div>
                ${emp ? `
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                    <span class="badge badge-purple">${escapeHTML(getContractLabel(emp.contract_type))}</span>
                    <span class="badge badge-blue">${bi("Masa Kerja", "Tenure")}: ${escapeHTML(calcTenure(emp.join_date))}</span>
                    <span class="badge ${emp.bpjs_tk_status === "sudah" ? "badge-green" : "badge-gray"}">BPJS TK: ${emp.bpjs_tk_status === "sudah" ? "TKN" : bi("Belum", "No")}</span>
                    <span class="badge ${emp.health_insurance_status === "tkn" ? "badge-green" : "badge-amber"}">${bi("Kesehatan", "Health")}: ${emp.health_insurance_status === "tkn" ? "TKN" : bi("Pribadi", "Personal")}</span>
                </div>` : ""}
            </div>

                <!-- BIODATA LENGKAP -->
                <h3>${bi("Biodata Pribadi Lengkap", "Personal Biodata")}</h3>
            <form id="profileBiodataForm">
                <div class="form-grid-3">
                    <div class="form-group"><label>${bi("Nama Lengkap *", "Full Name *")}</label><input type="text" id="prName" value="${escapeHTML(freshProfile.full_name || "")}" required></div>
                    <div class="form-group"><label>${bi("No. Telepon / WA", "Phone / WA")}</label><input type="text" id="prPhone" value="${escapeHTML(freshProfile.phone || "")}"></div>
                    <div class="form-group"><label>Email</label><input type="email" value="${escapeHTML(freshProfile.email || "")}" disabled></div>
                    <div class="form-group"><label>${bi("Tempat Lahir", "Place of Birth")}</label><input type="text" id="prBirthPlace" value="${escapeHTML(freshProfile.birth_place || "")}"></div>
                    <div class="form-group"><label>${bi("Tanggal Lahir", "Date of Birth")}</label><input type="date" id="prBirthDate" value="${escapeHTML(freshProfile.birth_date || "")}"></div>
                    <div class="form-group"><label>${bi("Agama", "Religion")}</label>
                        <select id="prReligion">
                            <option value="">— ${bi("Pilih Agama", "Select")} —</option>
                            ${religions.map(r => `<option value="${r}" ${freshProfile.religion === r ? "selected" : ""}>${r}</option>`).join("")}
                        </select>
                    </div>
                    <div class="form-group full-width"><label>${bi("Alamat Lengkap Domisili", "Home Address")}</label><textarea id="prAddress">${escapeHTML(freshProfile.address || "")}</textarea></div>

                    <!-- PENDIDIKAN TERAKHIR TERSTRUKTUR -->
                    <div class="form-group full-width" style="padding-top:12px;border-top:1px dashed var(--border);margin-top:4px;">
                        <label style="font-size:13.5px;margin-bottom:8px;display:block;">${bi("Pendidikan Terakhir", "Latest Education")}</label>
                        ${hasLegacyEduOnly ? `
                        <div class="inline-notice info" style="margin-bottom:10px;">
                            ${bi("Data lama tersimpan", "Legacy record")}: <strong>${escapeHTML(freshProfile.education_history)}</strong>. ${bi("Silakan lengkapi ulang ke 4 kolom terstruktur di bawah ini lalu simpan.", "Please fill in the 4 structured fields below and save.")}
                        </div>` : ""}
                        <div class="form-grid">
                            <div class="form-group">
                                <label for="prLastEdu">${bi("Jenjang Pendidikan", "Education Level")}</label>
                                <select id="prLastEdu">
                                    <option value="">— ${bi("Pilih Jenjang", "Select Level")} —</option>
                                    ${educationLevels.map(lvl => `<option value="${escapeHTML(lvl)}" ${savedLastEdu === lvl ? "selected" : ""}>${escapeHTML(lvl)}</option>`).join("")}
                                    ${savedLastEdu && !educationLevels.includes(savedLastEdu)
                                        ? `<option value="${escapeHTML(savedLastEdu)}" selected>${escapeHTML(savedLastEdu)}</option>`
                                        : ""}
                                </select>
                            </div>
                            <div class="form-group">
                                <label for="prEduYear">${bi("Tahun Lulus", "Graduation Year")}</label>
                                <input type="number" id="prEduYear" min="1950" max="${curYear + 1}" step="1" placeholder="Contoh: 2020" value="${escapeHTML(freshProfile.education_grad_year || "")}">
                            </div>
                            <div class="form-group">
                                <label for="prEduMajor">${bi("Jurusan / Program Studi", "Major / Study Program")}</label>
                                <input type="text" id="prEduMajor" value="${escapeHTML(freshProfile.education_major || "")}" placeholder="Contoh: Pendidikan / Manajemen / TKJ">
                                <div class="form-hint" id="prEduMajorHint"></div>
                            </div>
                            <div class="form-group">
                                <label for="prEduInst" id="prEduInstLabel">${bi("Sekolah / Perguruan Tinggi", "School / University")}</label>
                                <input type="text" id="prEduInst" value="${escapeHTML(freshProfile.education_institution || "")}" placeholder="Contoh: Universitas ...">
                            </div>
                        </div>
                    </div>
                </div>
                <div class="form-actions">
                    <button type="submit" class="btn btn-primary" id="saveBiodataBtn">${bi("Simpan Biodata", "Save Biodata")}</button>
                </div>
            </form>
        </div>

        <!-- RIWAYAT PENEMPATAN -->
        <div class="dashboard-panel">
            <h3>${bi("Riwayat Penempatan", "Placement History")}</h3>
            <p class="form-hint" style="margin-bottom:14px;">${bi("Menampilkan seluruh riwayat penempatan Anda sesuai data pada detail Management Manpower.", "Displays all your placement records from Management Manpower details.")}</p>
            ${emp ? `<div id="profileLegacyPlacementWrap" class="kv-grid" style="margin-bottom:14px;">${renderPlacementDetailKV(emp)}</div>` : ""}
            <div id="profilePlacementWrap"><div class="empty-state" style="padding:12px;">${t("common.loading")}</div></div>
        </div>

        <!-- PENGALAMAN KERJA -->
        <div class="dashboard-panel">
            <h3>${bi("Pengalaman Kerja", "Work Experience")}</h3>
            <p class="form-hint" style="margin-bottom:14px;">${bi("Tambahkan atau perbarui riwayat pengalaman kerja Anda. Data ini juga akan terlihat oleh manajemen pada detail menu Manpower.", "Add or update your work experience. Visible to management in Manpower details.")}</p>
            <div id="profileWorkExpWrap"><div class="empty-state" style="padding:12px;">${t("common.loading")}</div></div>
        </div>

        <!-- UNGGAH BERKAS LAMPIRAN (KTP, KK, SIM, IJAZAH) -->
        <div class="dashboard-panel">
            <h3>${bi("Berkas Lampiran Pribadi (Aman & Terenkripsi Privat)", "Personal Document Uploads (Private Storage)")}</h3>
            <p class="form-hint" style="margin-bottom:14px;">${bi("Berkas ini hanya dapat dilihat oleh Anda dan Super Admin / Manajemen di detail menu Manpower. Format: JPG/PNG/PDF, maks 5 MB.", "Visible only to you and management in Manpower details. JPG/PNG/PDF, max 5 MB.")}</p>
            <div class="docs-grid">
                ${docsConfig.map(dc => {
                    const path = freshProfile[dc.key];
                    const url = docUrls[dc.key];
                    const isImg = path && /\.(jpg|jpeg|png|webp|gif)$/i.test(path);
                    return `
                    <div class="doc-card">
                        <div>
                            <div class="doc-card-title">${escapeHTML(dc.label)}</div>
                            <span class="badge ${path ? "badge-green" : "badge-gray"}" style="margin-top:4px;">${path ? bi("Sudah Diunggah", "Uploaded") : bi("Belum Ada", "Missing")}</span>
                        </div>
                        <div class="doc-preview-thumb">
                            ${url ? (isImg ? `<img src="${escapeHTML(url)}" alt="${escapeHTML(dc.label)}">` : "📄 PDF Tersimpan") : bi("Belum ada file", "No file")}
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            <label class="btn btn-primary btn-xs" style="flex:1;cursor:pointer;">
                                ${path ? bi("Ganti", "Replace") : bi("Unggah", "Upload")}
                                <input type="file" class="hidden" accept="${dc.accept}" data-doc-upload="${dc.key}">
                            </label>
                            ${url ? `<a href="${escapeHTML(url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xs">${bi("Lihat", "View")}</a>` : ""}
                        </div>
                    </div>`;
                }).join("")}
            </div>
        </div>

        <!-- UBAH PASSWORD -->
        <div class="dashboard-panel">
            <h3>${bi("Ubah Password Akun", "Change Account Password")}</h3>
            <form id="profilePwForm" style="max-width:440px;">
                <div class="form-group"><label>${bi("Password Baru *", "New Password *")}</label><input type="password" id="prNewPw" minlength="8" required placeholder="Minimal 8 karakter"></div>
                <div class="form-group"><label>${bi("Konfirmasi Password Baru *", "Confirm New Password *")}</label><input type="password" id="prConfirmPw" minlength="8" required></div>
                <button type="submit" class="btn btn-navy" id="savePwBtn">${bi("Perbarui Password", "Update Password")}</button>
            </form>
        </div>
    `;

    // Sinkronisasi label dinamis Sekolah / Perguruan Tinggi sesuai jenjang pendidikan
    const syncEduLabels = () => {
        const lvl = document.getElementById("prLastEdu")?.value || "";
        const lblEl = document.getElementById("prEduInstLabel");
        const instInput = document.getElementById("prEduInst");
        const majorHint = document.getElementById("prEduMajorHint");
        const isSchool = /^(sd|smp|sma|smk|mts|ma|sltp|slta)/i.test(lvl);
        const instLabelText = typeof getEducationInstitutionLabel === "function"
            ? getEducationInstitutionLabel(lvl)
            : (isSchool
                ? bi("Nama Sekolah", "School Name")
                : (/(d[1-4]|s[1-3]|diploma|sarjana|magister|doktor)/i.test(lvl)
                    ? bi("Nama Perguruan Tinggi / Universitas", "University / College Name")
                    : bi("Sekolah / Perguruan Tinggi", "School / University")));
        if (lblEl) lblEl.textContent = instLabelText;
        if (instInput) {
            instInput.placeholder = isSchool
                ? bi("Contoh: SMAN 1 Tasikmalaya", "e.g. SMAN 1 Tasikmalaya")
                : bi("Contoh: Universitas ...", "e.g. Universitas ...");
        }
        if (majorHint) {
            majorHint.textContent = /^(sd|smp)/i.test(lvl)
                ? bi("Opsional untuk jenjang SD / SMP.", "Optional for elementary/junior high.")
                : bi("Contoh: IPA, IPS, TKJ, Pendidikan, Manajemen, dll.", "e.g. Science, Management, CS, etc.");
        }
    };
    syncEduLabels();
    document.getElementById("prLastEdu")?.addEventListener("change", syncEduLabels);

    // Avatar upload
    document.getElementById("avatarUploadInput")?.addEventListener("change", async ev => {
        const file = ev.target.files?.[0];
        if (!file) return;
        if (file.size > 3 * 1024 * 1024) { showNotice("profileNotice", bi("Ukuran foto maksimal 3 MB.", "Max photo size is 3 MB."), "error"); return; }
        try {
            const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
            const path = `${state.currentUser.id}/avatar_${Date.now()}.${ext}`;
            await uploadFileSafe("employee-docs", path, file);
            const { error } = await supabaseClient.from("profiles").update({ avatar_url: path }).eq("id", state.currentUser.id);
            if (error) throw error;
            state.currentProfile.avatar_url = path;
            await refreshUserAvatar();
            showToast(bi("Foto profil diperbarui!", "Profile photo updated!"), "success");
            renderProfile(container, state.currentProfile, token);
        } catch (err) { showNotice("profileNotice", err.message, "error"); }
    });

    // Document uploads (KTP/KK/SIM/Ijazah)
    container.querySelectorAll("[data-doc-upload]").forEach(inp => {
        inp.addEventListener("change", async () => {
            const file = inp.files?.[0];
            if (!file) return;
            if (file.size > 5 * 1024 * 1024) { showNotice("profileNotice", bi("Ukuran berkas maksimal 5 MB.", "Max file size is 5 MB."), "error"); return; }
            const key = inp.dataset.docUpload;
            const docLabel = key.replace("_path", "");
            try {
                showToast(bi(`Mengunggah ${docLabel.toUpperCase()}...`, `Uploading ${docLabel.toUpperCase()}...`), "info");
                const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
                const path = `${state.currentUser.id}/${docLabel}_${Date.now()}.${ext}`;
                await uploadFileSafe("employee-docs", path, file);
                const { error } = await supabaseClient.from("profiles").update({ [key]: path }).eq("id", state.currentUser.id);
                if (error) throw error;
                state.currentProfile[key] = path;
                showToast(bi(`${docLabel.toUpperCase()} berhasil diunggah.`, `${docLabel.toUpperCase()} uploaded.`), "success");
                renderProfile(container, state.currentProfile, token);
            } catch (err) { showNotice("profileNotice", err.message, "error"); }
        });
    });

    // Biodata save
    document.getElementById("profileBiodataForm")?.addEventListener("submit", async ev => {
        ev.preventDefault();
        showNotice("profileNotice", "");

        const rawYear = document.getElementById("prEduYear").value.trim();
        const parsedYear = rawYear ? Number(rawYear) : null;
        if (rawYear && (!Number.isInteger(parsedYear) || parsedYear < 1950 || parsedYear > curYear + 1)) {
            showNotice("profileNotice", bi(`Tahun lulus harus di antara 1950 sampai ${curYear + 1}.`, `Graduation year must be between 1950 and ${curYear + 1}.`), "error");
            return;
        }

        const lastEdu = document.getElementById("prLastEdu").value.trim() || null;
        const eduMajor = document.getElementById("prEduMajor").value.trim() || null;
        const eduInst = document.getElementById("prEduInst").value.trim() || null;
        const eduHead = [lastEdu, eduMajor].filter(Boolean).join(" ");
        const eduTail = [eduInst, parsedYear ? `(${parsedYear})` : ""].filter(Boolean).join(" ");
        const eduHistoryComputed = [eduHead, eduTail].filter(Boolean).join(" — ") || null;

        const payload = {
            full_name: document.getElementById("prName").value.trim(),
            phone: document.getElementById("prPhone").value.trim() || null,
            birth_place: document.getElementById("prBirthPlace").value.trim() || null,
            birth_date: document.getElementById("prBirthDate").value || null,
            religion: document.getElementById("prReligion").value || null,
            address: document.getElementById("prAddress").value.trim() || null,
            last_education: lastEdu,
            education_grad_year: parsedYear,
            education_major: eduMajor,
            education_institution: eduInst,
            education_history: eduHistoryComputed || freshProfile.education_history || null
        };

        setButtonLoading("saveBiodataBtn", true, "...", bi("Simpan Biodata", "Save Biodata"));
        const { error } = await supabaseClient.from("profiles").update(payload).eq("id", state.currentUser.id);
        setButtonLoading("saveBiodataBtn", false, "...", bi("Simpan Biodata", "Save Biodata"));
        if (error) { showNotice("profileNotice", error.message, "error"); return; }
        state.currentProfile = Object.assign({}, state.currentProfile, payload);
        updateAvatarElements();
        showNotice("profileNotice", bi("Biodata berhasil diperbarui.", "Biodata saved."), "success");
    });

    // Change password
    document.getElementById("profilePwForm")?.addEventListener("submit", async ev => {
        ev.preventDefault();
        const np = document.getElementById("prNewPw").value;
        const cp = document.getElementById("prConfirmPw").value;
        if (np.length < 8) { showNotice("profileNotice", bi("Password minimal 8 karakter.", "Minimum 8 characters."), "error"); return; }
        if (np !== cp) { showNotice("profileNotice", bi("Konfirmasi password tidak cocok.", "Passwords do not match."), "error"); return; }
        setButtonLoading("savePwBtn", true, "...", bi("Perbarui Password", "Update Password"));
        const { error } = await supabaseClient.auth.updateUser({ password: np });
        setButtonLoading("savePwBtn", false, "...", bi("Perbarui Password", "Update Password"));
        if (error) { showNotice("profileNotice", translateAuthError(error.message), "error"); return; }
        ev.target.reset();
        showNotice("profileNotice", bi("Password berhasil diperbarui.", "Password updated."), "success");
    });

    // Muat Riwayat Penempatan & Pengalaman Kerja secara paralel (Bagian 3B)
    const placementWrap = document.getElementById("profilePlacementWrap");
    const workExpWrap = document.getElementById("profileWorkExpWrap");

    const loadProfilePlacement = async () => {
        if (!placementWrap) return;
        if (typeof renderPlacementHistoryBlock !== "function") {
            placementWrap.innerHTML = `<div class="inline-notice info">${bi("Helper riwayat penempatan (Bagian 3B) belum dipasang di script.js.", "Placement history helper (Step 3B) is not installed yet.")}</div>`;
            return;
        }
        try {
            await renderPlacementHistoryBlock(placementWrap, {
                employeeId: resolvedEmployeeId,
                employeeName: name,
                allowManage: isSuperAdmin(freshProfile.role),
                defaultPosition: emp?.position || "",
                onChanged: () => renderProfile(container, state.currentProfile, token)
            });

        } catch (err) {
            placementWrap.innerHTML = `<div class="inline-notice error">${escapeHTML(err.message || bi("Gagal memuat riwayat penempatan.", "Failed to load placement history."))}</div>`;
        }
    };

    const loadProfileWorkExp = async () => {
        if (!workExpWrap) return;
        if (typeof renderWorkExperiencesBlock !== "function") {
            workExpWrap.innerHTML = `<div class="inline-notice info">${bi("Helper pengalaman kerja (Bagian 3B) belum dipasang di script.js.", "Work experience helper (Step 3B) is not installed yet.")}</div>`;
            return;
        }
        try {
            await renderWorkExperiencesBlock(workExpWrap, {
                userId: state.currentUser.id,
                employeeId: resolvedEmployeeId,
                canEdit: true,
                onChanged: () => renderProfile(container, state.currentProfile, token)
            });
        } catch (err) {
            workExpWrap.innerHTML = `<div class="inline-notice error">${escapeHTML(err.message || bi("Gagal memuat pengalaman kerja.", "Failed to load work experience."))}</div>`;
        }
    };

    await Promise.all([loadProfilePlacement(), loadProfileWorkExp()]);
    }
      
    /* ==================================
       13. MODULE 8: SETTING AKUN (PRESERVED)
    ================================== */

    async function renderSettings(container, profile, token) {
        if (!isSuperAdmin(profile.role)) {
            container.innerHTML = `<div class="page-heading"><div><h2>${t("nav.settings")}</h2></div></div><div class="dashboard-panel"><div class="inline-notice error">${bi("Akses ditolak. Khusus Super Admin.", "Access denied. Super Admin only.")}</div></div>`;
            return;
        }
        renderLoading(container, t("nav.settings"));

        const [dirRes, profRes, logRes] = await Promise.allSettled([
            supabaseClient.from("v_user_directory").select("*").order("employee_code", { ascending: true, nullsFirst: false }),
            supabaseClient.from("profiles").select("*").order("created_at", { ascending: false }),
            supabaseClient.from("account_audit_logs").select("action, target_email, old_data, new_data, created_at").order("created_at", { ascending: false }).limit(50)
        ]);
        if (token !== state.activePageToken) return;
        if (dirRes.status !== "fulfilled" || dirRes.value.error) {
            renderLoadError(container, t("nav.settings"), dirRes.value?.error?.message || "Failed loading accounts.");
            return;
        }

        const directory = dirRes.value.data || [];
        const allProfiles = (profRes.status === "fulfilled" && !profRes.value.error) ? (profRes.value.data || []) : [];
        const orphanProfiles = allProfiles.filter(p => !p.employee_id);
        const unlinkedEmployees = directory.filter(r => !r.user_id);
        const auditLogs = (logRes.status === "fulfilled" && !logRes.value.error) ? (logRes.value.data || []) : [];
        const activeTab = state.activeSettingsTab || "accounts";

        container.innerHTML = `
            <div class="page-heading"><div><h2>${t("nav.settings")}</h2><p>${bi("Kelola akun login, role RBAC, penautan data manpower, dan log audit keamanan.", "Manage login accounts, RBAC roles, manpower links, and audit logs.")}</p></div></div>
            <div id="settingsNotice" class="hidden"></div>

            <div class="tabs-bar">
                <button type="button" class="tab-btn ${activeTab === "accounts" ? "active" : ""}" data-tab="accounts">${bi("Kelola Akun", "Manage Accounts")} (${directory.length})</button>
                <button type="button" class="tab-btn ${activeTab === "create" ? "active" : ""}" data-tab="create">${bi("Buat Akun Baru", "Create Account")}</button>
                <button type="button" class="tab-btn ${activeTab === "audit" ? "active" : ""}" data-tab="audit">${bi("Log Audit", "Audit Logs")} (${auditLogs.length})</button>
            </div>

            <div id="tabAccounts" class="${activeTab === "accounts" ? "" : "hidden"}">
                ${orphanProfiles.length ? `
                <div class="dashboard-panel">
                    <h3>${bi("Akun Auth Belum Tertaut ke Data Manpower", "Unlinked Auth Accounts")}</h3>
                    <div class="table-wrapper"><table class="data-table"><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>${bi("Tautkan ke Karyawan", "Link")}</th></tr></thead><tbody>
                        ${orphanProfiles.map(p => `<tr>
                            <td><strong>${escapeHTML(p.full_name || "—")}</strong><span class="cell-sub">${escapeHTML(p.email)}</span></td>
                            <td><span class="badge badge-blue">${escapeHTML(ROLE_NAMES[p.role] || p.role)}</span></td>
                            <td><span class="badge ${p.is_active ? "badge-green" : "badge-red"}">${p.is_active ? "Aktif" : "Nonaktif"}</span></td>
                            <td><div class="cell-actions">
                                ${unlinkedEmployees.length ? `<select class="role-select-inline" data-link-emp="${escapeHTML(p.id)}">${unlinkedEmployees.map(u => `<option value="${escapeHTML(u.employee_id)}">${escapeHTML(u.full_name)} (${escapeHTML(u.email)})</option>`).join("")}</select><button type="button" class="btn btn-primary btn-xs" data-saction="link-orphan" data-uid="${escapeHTML(p.id)}">Tautkan</button>` : `<span class="cell-sub">—</span>`}
                                ${p.id !== state.currentUser.id ? `<button type="button" class="btn ${p.is_active ? "btn-danger" : "btn-success"} btn-xs" data-saction="toggle-orphan" data-uid="${escapeHTML(p.id)}" data-active="${p.is_active}">${p.is_active ? "Nonaktifkan" : "Aktifkan"}</button>` : ""}
                            </div></td>
                        </tr>`).join("")}
                    </tbody></table></div>
                </div>` : ""}

                <div class="dashboard-panel">
                    <h3>${bi("Daftar Akun & Data Manpower", "Account & Manpower Directory")}</h3>
                    <div class="table-wrapper"><table class="data-table"><thead><tr><th>${bi("Karyawan", "Employee")}</th><th>Email</th><th>Role</th><th>Status Akun</th><th>${bi("Aksi", "Actions")}</th></tr></thead><tbody id="accountsTableBody">
                        ${directory.map(r => {
                            const isSelf = r.user_id && r.user_id === state.currentUser.id;
                            const badge = r.account_status === "aktif" ? "badge-green" : r.account_status === "nonaktif" ? "badge-red" : "badge-amber";
                            return `<tr>
                                <td><strong>${escapeHTML(r.full_name)}</strong><span class="cell-sub">${escapeHTML(r.employee_code || "—")} · ${escapeHTML(r.position || "—")}</span></td>
                                <td>${escapeHTML(r.email)}</td>
                                <td>${r.user_id && !isSelf ? `<select class="role-select-inline" data-role-select="${escapeHTML(r.user_id)}">${renderRoleOptions(r.active_role || r.assigned_role)}</select>` : `<span class="badge badge-blue">${escapeHTML(ROLE_NAMES[r.active_role || r.assigned_role] || "")}</span>`}</td>
                                <td><span class="badge ${badge}">${escapeHTML(r.account_status)}</span></td>
                                <td><div class="cell-actions">
                                    ${r.user_id && !isSelf ? `<button type="button" class="btn btn-secondary btn-xs" data-saction="save-role" data-uid="${escapeHTML(r.user_id)}">Simpan Role</button><button type="button" class="btn ${r.account_is_active ? "btn-danger" : "btn-success"} btn-xs" data-saction="toggle-active" data-uid="${escapeHTML(r.user_id)}" data-active="${r.account_is_active}">${r.account_is_active ? "Nonaktifkan" : "Aktifkan"}</button>` : ""}
                                    ${!r.user_id ? `<button type="button" class="btn btn-primary btn-xs" data-saction="goto-create" data-eid="${escapeHTML(r.employee_id)}">${bi("Buat Akun", "Create Account")}</button>` : ""}
                                    ${isSelf ? `<span class="cell-sub">${bi("Akun Anda", "Your account")}</span>` : ""}
                                </div></td>
                            </tr>`;
                        }).join("")}
                    </tbody></table></div>
                </div>
            </div>

            <div id="tabCreate" class="${activeTab === "create" ? "" : "hidden"}">
                <div class="dashboard-panel">
                    <h3>${bi("Buat Akun Login Baru (Edge Function)", "Create New Login Account")}</h3>
                    <form id="createAccountForm" style="max-width:680px;">
                        <div class="form-grid">
                            <div class="form-group full-width"><label>${bi("Pilih dari Data Manpower (opsional)", "Pick from Manpower")}</label><select id="caEmployee"><option value="">— Karyawan Baru —</option>${unlinkedEmployees.map(u => `<option value="${escapeHTML(u.employee_id)}">${escapeHTML(u.full_name)} (${escapeHTML(u.email)})</option>`).join("")}</select></div>
                            <div class="form-group"><label>${bi("Nama Lengkap *", "Full Name *")}</label><input type="text" id="caName" required minlength="2"></div>
                            <div class="form-group"><label>Email Perusahaan *</label><input type="email" id="caEmail" required></div>
                            <div class="form-group"><label>${bi("Jabatan", "Position")}</label><input type="text" id="caPosition"></div>
                            <div class="form-group"><label>${bi("Divisi", "Division")}</label><input type="text" id="caDepartment"></div>
                            <div class="form-group"><label>Role *</label><select id="caRole">${renderRoleOptions("karyawan")}</select></div>
                            <div class="form-group"><label>${bi("Password Sementara *", "Temporary Password *")}</label>
                                <div class="inline-input-group"><input type="text" id="caPassword" required minlength="8"><button type="button" class="btn btn-secondary btn-sm" id="genPwBtn">Generate</button></div>
                            </div>
                        </div>
                        <button type="submit" class="btn btn-primary" id="createAccBtn">${bi("Buat Akun", "Create Account")}</button>
                    </form>
                    <div id="createdCredsBox" class="hidden"></div>
                </div>
            </div>

            <div id="tabAudit" class="${activeTab === "audit" ? "" : "hidden"}">
                <div class="dashboard-panel">
                    <h3>${bi("Log Audit Akun (50 Terbaru)", "Account Audit Logs (Latest 50)")}</h3>
                    <div class="table-wrapper"><table class="data-table compact"><thead><tr><th>Waktu</th><th>Aksi</th><th>Email Target</th><th>Perubahan</th></tr></thead><tbody>
                        ${auditLogs.length ? auditLogs.map(l => `<tr>
                            <td>${formatDateTime(l.created_at)}</td>
                            <td>${escapeHTML(AUDIT_ACTION_LABELS[l.action] || l.action)}</td>
                            <td>${escapeHTML(l.target_email || "—")}</td>
                            <td><span class="cell-sub">${escapeHTML(l.new_data?.role || String(l.new_data?.is_active ?? ""))}</span></td>
                        </tr>`).join("") : `<tr><td colspan="4" class="empty-state">${t("common.noData")}</td></tr>`}
                    </tbody></table></div>
                </div>
            </div>
        `;

        container.querySelectorAll("[data-tab]").forEach(btn => btn.addEventListener("click", () => {
            state.activeSettingsTab = btn.dataset.tab;
            renderSettings(container, profile, token);
        }));

        container.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-saction]");
            if (!btn) return;
            const act = btn.dataset.saction;
            if (act === "save-role") {
                const uid = btn.dataset.uid;
                const role = container.querySelector(`[data-role-select="${uid}"]`)?.value;
                if (!role) return;
                const { error } = await supabaseClient.from("profiles").update({ role }).eq("id", uid);
                if (error) { showNotice("settingsNotice", error.message, "error"); return; }
                await renderSettings(container, profile, token);
                showNotice("settingsNotice", bi("Role diperbarui.", "Role updated."), "success");
            } else if (act === "toggle-active" || act === "toggle-orphan") {
                const uid = btn.dataset.uid;
                const cur = btn.dataset.active === "true";
                const { error } = await supabaseClient.from("profiles").update({ is_active: !cur }).eq("id", uid);
                if (error) { showNotice("settingsNotice", error.message, "error"); return; }
                await renderSettings(container, profile, token);
                showNotice("settingsNotice", !cur ? "Akun diaktifkan." : "Akun dinonaktifkan.", "success");
            } else if (act === "link-orphan") {
                const uid = btn.dataset.uid;
                const eid = container.querySelector(`[data-link-emp="${uid}"]`)?.value;
                if (!eid) return;
                const { error } = await supabaseClient.from("profiles").update({ employee_id: eid }).eq("id", uid);
                if (error) { showNotice("settingsNotice", error.message, "error"); return; }
                await renderSettings(container, profile, token);
                showNotice("settingsNotice", "Akun berhasil ditautkan.", "success");
            } else if (act === "goto-create") {
                state.activeSettingsTab = "create";
                state.prefillAccountData = unlinkedEmployees.find(u => u.employee_id === btn.dataset.eid) || null;
                renderSettings(container, profile, token);
            }
        });

        const caEmp = document.getElementById("caEmployee");
        const caPw = document.getElementById("caPassword");
        if (caPw) caPw.value = generateTempPassword();
        document.getElementById("genPwBtn")?.addEventListener("click", () => { caPw.value = generateTempPassword(); });
        caEmp?.addEventListener("change", () => {
            const u = unlinkedEmployees.find(x => x.employee_id === caEmp.value);
            if (!u) return;
            document.getElementById("caName").value = u.full_name || "";
            document.getElementById("caEmail").value = u.email || "";
            document.getElementById("caPosition").value = u.position || "";
            document.getElementById("caDepartment").value = u.department || "";
            document.getElementById("caRole").value = u.assigned_role || "karyawan";
        });
        if (state.prefillAccountData) {
            caEmp.value = state.prefillAccountData.employee_id;
            caEmp.dispatchEvent(new Event("change"));
            state.prefillAccountData = null;
        }

        document.getElementById("createAccountForm")?.addEventListener("submit", async ev => {
            ev.preventDefault();
            const body = {
                employee_id: caEmp.value || null,
                full_name: document.getElementById("caName").value.trim(),
                email: document.getElementById("caEmail").value.trim().toLowerCase(),
                position: document.getElementById("caPosition").value.trim() || null,
                department: document.getElementById("caDepartment").value.trim() || null,
                role: document.getElementById("caRole").value,
                password: caPw.value
            };
            setButtonLoading("createAccBtn", true, "Membuat akun...", bi("Buat Akun", "Create Account"));
            const { data, error } = await supabaseClient.functions.invoke(CREATE_ACCOUNT_FUNCTION, { body });
            setButtonLoading("createAccBtn", false, "Membuat akun...", bi("Buat Akun", "Create Account"));
            if (error || data?.error) {
                showNotice("settingsNotice", error?.message || data?.error || "Gagal membuat akun.", "error");
                return;
            }
            const box = document.getElementById("createdCredsBox");
            box.className = "credentials-box";
            box.innerHTML = `<strong>Akun berhasil dibuat!</strong><br>Email: <code>${escapeHTML(body.email)}</code><br>Password Sementara: <code>${escapeHTML(body.password)}</code><br><small>Segera serahkan kepada karyawan dan sarankan ganti password di menu Profil Saya.</small>`;
            showNotice("settingsNotice", "Akun berhasil dibuat.", "success");
        });
    }

    /* ==================================
       14. NAVIGATION & AUTH FLOW
    ================================== */

        async function openPage(page) {
        const profile = state.currentProfile;
        if (!profile) return;
        if (
            (page === "settings" || page === "announcements" || page === "activity") &&
            !isSuperAdmin(profile.role)
        ) {
            page = "dashboard";
        }
        if (page === "reports" && !isManagementRole(profile.role)) page = "dashboard";


        state.currentPage = page;
        const token = ++state.activePageToken;
        destroyCharts();

        document.querySelectorAll(".menu-item").forEach(btn => {
            btn.classList.toggle("active", btn.dataset.page === page);
        });
        const navTitle = document.getElementById("navbarTitle");
        if (navTitle && PAGE_NAMES[page]) navTitle.textContent = PAGE_NAMES[page]();

        if (window.innerWidth <= 720) {
            document.getElementById("sidebar")?.classList.remove("mobile-open");
            document.getElementById("sidebarBackdrop")?.classList.add("hidden");
        }

        const content = document.getElementById("pageContent");
        if (!content) return;

                switch (page) {
            case "dashboard": return renderDashboard(content, profile, token);
            case "announcements": return renderManageAnnouncements(content, profile, token);
            case "activity": return renderActivityPage(content, profile, token);
            case "company": return renderCompanyProfile(content, profile, token);
            case "manpower": return renderManpower(content, profile, token);
            case "project": return renderProjects(content, profile, token);
            case "finance": return renderFAT(content, profile, token);
            case "reports": return renderReports(content, profile, token);
            case "profile": return renderProfile(content, profile, token);
            case "settings": return renderSettings(content, profile, token);
        }
    }

    async function fetchProfile(userId) {
        const { data, error } = await supabaseClient.from("profiles").select("*").eq("id", userId).maybeSingle();
        if (error) throw new Error(error.message);
        return data;
    }

    async function loadApp(user) {
        let profile = null;
        try { profile = await fetchProfile(user.id); }
        catch (err) {
            setPendingLoginMessage(err.message, "error");
            await supabaseClient.auth.signOut();
            resetApplication(true);
            return;
        }
        if (!profile || !profile.is_active) {
            setPendingLoginMessage(!profile ? "Profil akun belum terdaftar." : "Akun Anda dinonaktifkan.", "error");
            await supabaseClient.auth.signOut();
            resetApplication(true);
            return;
        }

        state.currentUser = user;
        state.currentProfile = profile;
        await refreshUserAvatar();

        document.getElementById("loginPage")?.classList.add("hidden");
        document.getElementById("appPage")?.classList.remove("hidden");

        const superAdmin = isSuperAdmin(profile.role);
        document.getElementById("settingsMenu")?.classList.toggle("hidden", !superAdmin);
        document.getElementById("announcementsMenu")?.classList.toggle("hidden", !superAdmin);
        document.getElementById("activityMenu")?.classList.toggle("hidden", !superAdmin);
        document.getElementById("reportsMenu")?.classList.toggle("hidden", !isManagementRole(profile.role));
        document.getElementById("financeMenu")?.classList.remove("hidden"); // Open for all roles (RBAC handled inside)


        applyLanguage();
        startIdleMonitor();
        openPage("dashboard");
    }

    async function handleLogin(e) {
        e.preventDefault();
        if (!supabaseClient) { setLoginMessage("Supabase belum dikonfigurasi.", "error"); return; }
        const email = document.getElementById("email").value.trim().toLowerCase();
        const password = document.getElementById("password").value;
        const remember = Boolean(document.getElementById("rememberMe")?.checked);

        clearPendingLoginMessage();
        setLoginMessage("");
        state.isHandlingLogin = true;
        state.sessionStorageMode = remember ? "local" : "session";
        setRememberPreference(remember, email);
        setButtonLoading("loginButton", true, "Memproses...", t("login.submit"));

        try {
            const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
            if (error || !data?.user) {
                setLoginMessage(translateAuthError(error?.message), "error");
                return;
            }
            state.isPasswordRecovery = false;
            await loadApp(data.user);
        } catch (err) {
            setLoginMessage(translateAuthError(err?.message), "error");
        } finally {
            state.isHandlingLogin = false;
            setButtonLoading("loginButton", false, "Memproses...", t("login.submit"));
        }
    }

    async function handleForgotPassword(e) {
        e.preventDefault();
        const email = document.getElementById("resetEmail").value.trim().toLowerCase();
        setButtonLoading("sendResetButton", true, "Mengirim...", t("forgot.submit"));
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin + window.location.pathname
        });
        setButtonLoading("sendResetButton", false, "Mengirim...", t("forgot.submit"));
        if (error) { setElementMessage("forgotMessage", translateAuthError(error.message), "error"); return; }
        setElementMessage("forgotMessage", bi("Tautan reset password telah dikirim ke email Anda.", "Password reset link sent to your email."), "success");
    }

    async function handleRecoveryPassword(e) {
        e.preventDefault();
        const np = document.getElementById("newPassword").value;
        const cp = document.getElementById("confirmPassword").value;
        if (np !== cp) { setElementMessage("recoveryMessage", bi("Konfirmasi password tidak cocok.", "Passwords do not match."), "error"); return; }
        setButtonLoading("updatePasswordButton", true, "Menyimpan...", t("recovery.submit"));
        const { error } = await supabaseClient.auth.updateUser({ password: np });
        setButtonLoading("updatePasswordButton", false, "Menyimpan...", t("recovery.submit"));
        if (error) { setElementMessage("recoveryMessage", translateAuthError(error.message), "error"); return; }
        state.isPasswordRecovery = false;
        clearAuthUrlParams();
        setPendingLoginMessage(bi("Password berhasil diubah. Silakan login kembali.", "Password changed. Please sign in."), "success");
        await supabaseClient.auth.signOut();
        resetApplication(true);
    }

    async function handleLogout() {
        stopIdleMonitor();
        setPendingLoginMessage(bi("Anda telah logout dari sistem.", "You have signed out."), "info");
        if (supabaseClient) await supabaseClient.auth.signOut();
        resetApplication(true);
    }

    function bindGlobalEvents() {
        // Password show/hide toggles
        PASSWORD_TOGGLE_CONFIG.forEach(({ buttonId, inputId, label }) => {
            const btn = document.getElementById(buttonId);
            const inp = document.getElementById(inputId);
            btn?.addEventListener("click", () => applyPasswordToggleUI(btn, inp, label, inp.type === "password"));
        });

        // Theme & Language toggles (Login + App Navbar)
        document.getElementById("loginLangToggle")?.addEventListener("click", toggleLanguage);
        document.getElementById("appLangToggle")?.addEventListener("click", toggleLanguage);
        document.getElementById("loginThemeToggle")?.addEventListener("click", toggleTheme);
        document.getElementById("appThemeToggle")?.addEventListener("click", toggleTheme);

        // Auth forms
        document.getElementById("loginForm")?.addEventListener("submit", handleLogin);
        document.getElementById("forgotPasswordLink")?.addEventListener("click", () => {
            document.getElementById("resetEmail").value = document.getElementById("email").value;
            showAuthView("forgot");
        });
        document.getElementById("backToLoginFromForgot")?.addEventListener("click", () => showAuthView("login"));
        document.getElementById("forgotPasswordForm")?.addEventListener("submit", handleForgotPassword);
        document.getElementById("recoveryForm")?.addEventListener("submit", handleRecoveryPassword);
        document.getElementById("cancelRecoveryButton")?.addEventListener("click", async () => {
            state.isPasswordRecovery = false;
            clearAuthUrlParams();
            if (supabaseClient) await supabaseClient.auth.signOut();
            resetApplication(false);
        });
        document.getElementById("logoutButton")?.addEventListener("click", handleLogout);

        // Sidebar toggle (Desktop collapse + Mobile drawer)
        const sidebar = document.getElementById("sidebar");
        const mainArea = document.getElementById("mainArea");
        const backdrop = document.getElementById("sidebarBackdrop");
        document.getElementById("toggleSidebar")?.addEventListener("click", () => {
            if (window.innerWidth <= 720) {
                const open = sidebar?.classList.toggle("mobile-open");
                backdrop?.classList.toggle("hidden", !open);
            } else {
                sidebar?.classList.toggle("collapsed");
                mainArea?.classList.toggle("expanded");
            }
        });
        backdrop?.addEventListener("click", () => {
            sidebar?.classList.remove("mobile-open");
            backdrop.classList.add("hidden");
        });

        // Sidebar menu navigation
        document.querySelectorAll(".menu-item[data-page]").forEach(btn => {
            btn.addEventListener("click", () => openPage(btn.dataset.page));
        });

        // Modal close
        document.getElementById("appModalClose")?.addEventListener("click", closeModal);
        document.getElementById("appModal")?.addEventListener("click", e => {
            if (e.target.id === "appModal") closeModal();
        });
        document.addEventListener("keydown", e => {
            if (e.key === "Escape") closeModal();
        });

        bindIdleEvents();
    }

    async function bootstrap() {
        applyTheme();
        applyLanguage();
        applyRememberedEmail();
        bindGlobalEvents();

        if (!supabaseClient) {
            setLoginMessage("Konfigurasi Supabase belum tersedia.", "error");
            return;
        }

        const hash = window.location.hash || "";
        if (hash.includes("type=recovery")) {
            state.isPasswordRecovery = true;
            showAuthView("recovery");
        }

        supabaseClient.auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY") {
                state.isPasswordRecovery = true;
                showAuthView("recovery");
                document.getElementById("appPage")?.classList.add("hidden");
                document.getElementById("loginPage")?.classList.remove("hidden");
            } else if (event === "SIGNED_OUT" && !state.isPasswordRecovery) {
                if (state.currentUser) resetApplication(true);
            } else if (event === "TOKEN_REFRESHED" && session?.user) {
                state.currentUser = session.user;
            }
        });

        if (!state.isPasswordRecovery) {
            const { data } = await supabaseClient.auth.getSession();
            if (data?.session?.user) {
                await loadApp(data.session.user);
            }
        }
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootstrap);
    else bootstrap();
})();
