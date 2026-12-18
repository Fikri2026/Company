/* ==================================
   PT Trimadara Karya Nusantara
   Corporate Management System
================================== */

(function () {
    "use strict";

    /* ==================================
       1. SUPABASE & APPLICATION CONFIG
    ================================== */

    const SUPABASE_URL = "https://bdprhmhyepzilrytnvjp.supabase.co";
    const SUPABASE_ANON_KEY = "sb_publishable_EZuEUGMFF4FwVoUXl_Qf7A_ddJMfB8o";
    const CREATE_ACCOUNT_FUNCTION = "create-employee-account";

    const REMEMBER_FLAG_KEY = "tkn_remember_me";
    const REMEMBER_EMAIL_KEY = "tkn_remembered_email";

    function normalizeSupabaseUrl(url) {
        const trimmed = String(url || "").trim();
        if (!trimmed || trimmed.includes("MASUKKAN_")) return "";
        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== "https:") return "";
            return parsed.origin;
        } catch {
            return "";
        }
    }

    const normalizedSupabaseUrl = normalizeSupabaseUrl(SUPABASE_URL);
    const trimmedSupabaseKey = String(SUPABASE_ANON_KEY || "").trim();

    const supabaseConfigured =
        Boolean(normalizedSupabaseUrl) &&
        trimmedSupabaseKey.length > 20 &&
        !trimmedSupabaseKey.includes("MASUKKAN_");

    const supabaseSdkAvailable = Boolean(
        window.supabase && typeof window.supabase.createClient === "function"
    );

    const state = {
        currentUser: null,
        currentProfile: null,
        pendingLoginMessage: { text: "", type: "error" },
        isHandlingLogin: false,
        isPasswordRecovery: false,
        sessionStorageMode: null,
        activePageToken: 0,
        activeSettingsTab: "accounts",
        prefillAccountData: null
    };

    function safeStorageGet(storage, key) {
        try { return storage.getItem(key); } catch { return null; }
    }
    function safeStorageSet(storage, key, value) {
        try { storage.setItem(key, value); } catch {}
    }
    function safeStorageRemove(storage, key) {
        try { storage.removeItem(key); } catch {}
    }

    function getRememberPreference() {
        return safeStorageGet(localStorage, REMEMBER_FLAG_KEY) === "true";
    }

    function setRememberPreference(remember, email) {
        if (remember) {
            safeStorageSet(localStorage, REMEMBER_FLAG_KEY, "true");
            if (email) safeStorageSet(localStorage, REMEMBER_EMAIL_KEY, email);
        } else {
            safeStorageRemove(localStorage, REMEMBER_FLAG_KEY);
            safeStorageRemove(localStorage, REMEMBER_EMAIL_KEY);
        }
    }

    const adaptiveAuthStorage = {
        getItem(key) {
            const fromLocal = safeStorageGet(localStorage, key);
            if (fromLocal !== null) return fromLocal;
            return safeStorageGet(sessionStorage, key);
        },
        setItem(key, value) {
            const mode = state.sessionStorageMode || (getRememberPreference() ? "local" : "session");
            if (mode === "local") {
                safeStorageSet(localStorage, key, value);
                safeStorageRemove(sessionStorage, key);
            } else {
                safeStorageSet(sessionStorage, key, value);
                safeStorageRemove(localStorage, key);
            }
        },
        removeItem(key) {
            safeStorageRemove(localStorage, key);
            safeStorageRemove(sessionStorage, key);
        }
    };

    const supabaseClient =
        supabaseConfigured && supabaseSdkAvailable
            ? window.supabase.createClient(normalizedSupabaseUrl, trimmedSupabaseKey, {
                  auth: {
                      storage: adaptiveAuthStorage,
                      persistSession: true,
                      autoRefreshToken: true,
                      detectSessionInUrl: true
                  }
              })
            : null;

    const ROLE_NAMES = {
        super_admin: "Super Admin",
        komisaris_utama: "Komisaris Utama",
        komisaris: "Komisaris",
        direktur: "Direktur",
        karyawan: "Karyawan"
    };

    const PAGE_NAMES = {
        dashboard: "Dashboard",
        company: "Company Profile",
        manpower: "Management Manpower",
        project: "Management Project",
        finance: "Management Keuangan",
        reports: "Rekap Laporan",
        profile: "Profil Diri",
        settings: "Setting Akun"
    };

    const PROJECT_STATUS_LABELS = {
        perencanaan: { text: "Perencanaan", badge: "badge-gray" },
        berjalan: { text: "Berjalan", badge: "badge-blue" },
        tertunda: { text: "Tertunda", badge: "badge-amber" },
        selesai: { text: "Selesai", badge: "badge-green" },
        batal: { text: "Batal", badge: "badge-red" }
    };

    const EMP_STATUS_LABELS = {
        aktif: { text: "Aktif", badge: "badge-green" },
        cuti: { text: "Cuti", badge: "badge-amber" },
        nonaktif: { text: "Nonaktif", badge: "badge-red" },
        resign: { text: "Resign", badge: "badge-gray" }
    };

    const AUDIT_ACTION_LABELS = {
        profile_created: "Profil dibuat",
        role_changed: "Role diubah",
        status_changed: "Status akun diubah",
        email_synced: "Email disinkronkan",
        employee_linked: "Tertaut ke manpower"
    };

    const PASSWORD_TOGGLE_CONFIG = [
        { buttonId: "togglePassword", inputId: "password", label: "password" },
        { buttonId: "toggleNewPassword", inputId: "newPassword", label: "password baru" },
        { buttonId: "toggleConfirmPassword", inputId: "confirmPassword", label: "konfirmasi password" }
    ];


    /* ==================================
       2. UTILITY & ROLE HELPERS
    ================================== */

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function nl2brEscaped(value) {
        return escapeHTML(value).replace(/\n/g, "<br>");
    }

    function formatCurrencyIDR(value) {
        return new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(Number(value || 0));
    }

    function formatDateID(value) {
        if (!value) return "—";
        const str = String(value);
        const d = new Date(str.length === 10 ? str + "T00:00:00" : str);
        if (Number.isNaN(d.getTime())) return escapeHTML(str);
        return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(d);
    }

    function formatDateTimeID(value) {
        if (!value) return "—";
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return "—";
        return new Intl.DateTimeFormat("id-ID", {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(d);
    }

    function todayISO() {
        const d = new Date();
        const pad = n => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function generateTempPassword(length = 12) {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
        const arr = new Uint32Array(length);
        crypto.getRandomValues(arr);
        return Array.from(arr, n => chars[n % chars.length]).join("");
    }

    function safeCsvCell(value) {
        let text = String(value ?? "");
        if (/^[=+\-@\t\r]/.test(text)) {
            text = "'" + text;
        }
        return `"${text.replace(/"/g, '""')}"`;
    }

    function downloadCSV(filename, headers, rows) {
        const lines = [
            headers.map(safeCsvCell).join(","),
            ...rows.map(row => row.map(safeCsvCell).join(","))
        ];
        const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
            type: "text/csv;charset=utf-8;"
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function isSuperAdmin(role) {
        return role === "super_admin";
    }

    function canManageOperations(role) {
        return role === "super_admin" || role === "direktur";
    }

    function isManagementRole(role) {
        return ["super_admin", "komisaris_utama", "komisaris", "direktur"].includes(role);
    }

    function getDisplayName(profile) {
        return (profile?.full_name || "Pengguna").trim() || "Pengguna";
    }

    function showNotice(elementId, text, type = "info") {
        const el = document.getElementById(elementId);
        if (!el) return;
        if (!text) {
            el.className = "hidden";
            el.textContent = "";
            return;
        }
        el.className = `inline-notice ${type}`;
        el.textContent = text;
    }

    function setElementMessage(elementId, text, type = "error") {
        const messageEl = document.getElementById(elementId);
        if (!messageEl) return;
        messageEl.classList.remove("error", "success", "info");
        if (text) {
            messageEl.textContent = text;
            messageEl.classList.add(type);
        } else {
            messageEl.textContent = "";
        }
    }

    function setLoginMessage(text, type = "error") {
        setElementMessage("loginMessage", text, type);
    }

    function setPendingLoginMessage(text, type = "error") {
        state.pendingLoginMessage = { text: text || "", type };
    }

    function clearPendingLoginMessage() {
        state.pendingLoginMessage = { text: "", type: "error" };
    }

    function setButtonLoading(buttonId, isLoading, loadingText, defaultText) {
        const button = document.getElementById(buttonId);
        if (!button) return;
        button.disabled = isLoading;
        button.textContent = isLoading ? loadingText : defaultText;
    }

    function translateAuthError(rawMessage) {
        const msg = String(rawMessage || "").trim();
        const lower = msg.toLowerCase();
        if (lower.includes("invalid login credentials")) return "Email atau password yang Anda masukkan salah.";
        if (lower.includes("email not confirmed")) return "Email akun belum dikonfirmasi. Hubungi Super Admin.";
        if (lower.includes("invalid api key")) return "Publishable Key Supabase tidak valid. Periksa script.js.";
        if (lower.includes("rate limit") || lower.includes("too many requests")) return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
        if (lower.includes("new password should be different")) return "Password baru harus berbeda dari password sebelumnya.";
        if (lower.includes("password should be at least")) return "Password terlalu pendek. Minimal 8 karakter.";
        if (lower.includes("failed to fetch") || lower.includes("networkerror")) return "Gagal terhubung ke server Supabase. Periksa koneksi internet Anda.";
        return msg || "Terjadi kesalahan.";
    }

    function renderRoleOptions(selectedRole) {
        return Object.entries(ROLE_NAMES)
            .map(([value, label]) =>
                `<option value="${escapeHTML(value)}" ${value === selectedRole ? "selected" : ""}>${escapeHTML(label)}</option>`
            )
            .join("");
    }

    function renderLoading(container, title) {
        container.innerHTML = `
            <div class="page-heading">
                <h2>${escapeHTML(title)}</h2>
                <p>Memuat data dari database...</p>
            </div>
            <div class="dashboard-panel">
                <div class="empty-state">Sedang memuat data...</div>
            </div>
        `;
    }

    function renderLoadError(container, title, message) {
        container.innerHTML = `
            <div class="page-heading">
                <h2>${escapeHTML(title)}</h2>
                <p>PT Trimadara Karya Nusantara</p>
            </div>
            <div class="dashboard-panel">
                <div class="inline-notice error">${escapeHTML(message || "Gagal memuat data.")}</div>
            </div>
        `;
    }


    /* ==================================
       3. AUTH UI HELPERS
    ================================== */

    function applyPasswordToggleUI(button, input, label, show) {
        if (!button || !input) return;
        input.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", show ? "true" : "false");
        const actionLabel = show ? `Sembunyikan ${label}` : `Tampilkan ${label}`;
        button.setAttribute("aria-label", actionLabel);
        button.setAttribute("title", actionLabel);
        button.querySelector(".icon-eye")?.classList.toggle("hidden", show);
        button.querySelector(".icon-eye-off")?.classList.toggle("hidden", !show);
    }

    function resetAllPasswordVisibility() {
        PASSWORD_TOGGLE_CONFIG.forEach(({ buttonId, inputId, label }) => {
            applyPasswordToggleUI(
                document.getElementById(buttonId),
                document.getElementById(inputId),
                label,
                false
            );
        });
    }

    function applyRememberedEmail() {
        const emailInput = document.getElementById("email");
        const rememberCheckbox = document.getElementById("rememberMe");
        if (!emailInput || !rememberCheckbox) return;
        const isRemembered = getRememberPreference();
        const savedEmail = safeStorageGet(localStorage, REMEMBER_EMAIL_KEY) || "";
        rememberCheckbox.checked = isRemembered;
        if (isRemembered && savedEmail) emailInput.value = savedEmail;
    }

    function showAuthView(view) {
        document.getElementById("loginView")?.classList.toggle("hidden", view !== "login");
        document.getElementById("forgotPasswordView")?.classList.toggle("hidden", view !== "forgot");
        document.getElementById("recoveryView")?.classList.toggle("hidden", view !== "recovery");
        resetAllPasswordVisibility();
    }

    function clearAuthUrlParams() {
        if (typeof window.history?.replaceState !== "function") return;
        window.history.replaceState(null, document.title, window.location.pathname);
    }

    function resetApplication(preserveMessage = false) {
        state.currentUser = null;
        state.currentProfile = null;
        state.sessionStorageMode = null;
        state.activePageToken += 1;
        state.activeSettingsTab = "accounts";
        state.prefillAccountData = null;

        document.getElementById("appPage")?.classList.add("hidden");
        document.getElementById("loginPage")?.classList.remove("hidden");

        document.getElementById("loginForm")?.reset();
        document.getElementById("forgotPasswordForm")?.reset();
        document.getElementById("recoveryForm")?.reset();
        resetAllPasswordVisibility();
        applyRememberedEmail();

        document.getElementById("sidebar")?.classList.remove("mobile-open", "collapsed");
        document.getElementById("mainArea")?.classList.remove("expanded");

        const pageContent = document.getElementById("pageContent");
        if (pageContent) pageContent.innerHTML = "";
        const navbarTitle = document.getElementById("navbarTitle");
        if (navbarTitle) navbarTitle.textContent = "Dashboard";
        const userName = document.getElementById("userName");
        if (userName) userName.textContent = "Pengguna";
        const userRole = document.getElementById("userRole");
        if (userRole) userRole.textContent = "Karyawan";
        const userAvatar = document.getElementById("userAvatar");
        if (userAvatar) userAvatar.textContent = "T";

        document.getElementById("settingsMenu")?.classList.add("hidden");
        document.getElementById("reportsMenu")?.classList.add("hidden");
        document.querySelector('.menu-item[data-page="finance"]')?.classList.add("hidden");

        document.querySelectorAll(".menu-item").forEach(button => {
            button.classList.toggle("active", button.dataset.page === "dashboard");
        });

        setElementMessage("forgotMessage", "");
        setElementMessage("recoveryMessage", "");
        setButtonLoading("loginButton", false, "Memproses...", "Login ke Sistem");
        setButtonLoading("sendResetButton", false, "Mengirim...", "Kirim Link Reset");
        setButtonLoading("updatePasswordButton", false, "Menyimpan...", "Simpan Password Baru");

        showAuthView(state.isPasswordRecovery ? "recovery" : "login");

        if (preserveMessage && state.pendingLoginMessage.text) {
            setLoginMessage(state.pendingLoginMessage.text, state.pendingLoginMessage.type);
        } else {
            clearPendingLoginMessage();
            setLoginMessage("");
        }
    }


    /* ==================================
       4. MODULE 1: DASHBOARD
    ================================== */

    async function renderDashboard(container, profile, token) {
        renderLoading(container, "Dashboard");
        const isMgmt = isManagementRole(profile.role);

        const queries = [
            supabaseClient.from("projects").select("id", { count: "exact", head: true }),
            supabaseClient
                .from("activity_logs")
                .select("module, description, actor_name, created_at")
                .order("created_at", { ascending: false })
                .limit(10)
        ];

        if (isMgmt) {
            queries.push(
                supabaseClient
                    .from("employees")
                    .select("id", { count: "exact", head: true })
                    .eq("employment_status", "aktif")
            );
            queries.push(
                supabaseClient.from("finance_transactions").select("tx_type, amount")
            );
        }

        const results = await Promise.allSettled(queries);
        if (token !== state.activePageToken) return;

        const projRes = results[0].status === "fulfilled" ? results[0].value : { count: 0, error: true };
        const actRes = results[1].status === "fulfilled" ? results[1].value : { data: [], error: true };
        const empRes = isMgmt && results[2]?.status === "fulfilled" ? results[2].value : null;
        const finRes = isMgmt && results[3]?.status === "fulfilled" ? results[3].value : null;

        const totalProject = projRes?.error ? "—" : String(projRes?.count ?? 0);
        const totalKaryawan = isMgmt ? (empRes?.error ? "—" : String(empRes?.count ?? 0)) : "Khusus Mgmt";

        let totalMasuk = 0;
        let totalKeluar = 0;
        if (isMgmt && finRes && !finRes.error && Array.isArray(finRes.data)) {
            finRes.data.forEach(row => {
                const amt = Number(row.amount || 0);
                if (row.tx_type === "pemasukan") totalMasuk += amt;
                else if (row.tx_type === "pengeluaran") totalKeluar += amt;
            });
        }

        const activities = (!actRes?.error && Array.isArray(actRes?.data)) ? actRes.data : [];
        const name = escapeHTML(getDisplayName(profile));
        const roleLabel = escapeHTML(ROLE_NAMES[profile.role] || "Pengguna");

        const activityHTML = activities.length
            ? `<ul class="activity-list">${activities.map(a => `
                    <li class="activity-item">
                        <div>
                            <strong>${escapeHTML(a.description)}</strong>
                            <div class="activity-meta">Oleh: ${escapeHTML(a.actor_name || "Sistem")} · Modul: ${escapeHTML(a.module)}</div>
                        </div>
                        <span class="cell-sub">${formatDateTimeID(a.created_at)}</span>
                    </li>
                `).join("")}</ul>`
            : `<div class="empty-state">Belum ada aktivitas tercatat. Tambahkan data pada modul proyek, manpower, atau keuangan.</div>`;

        container.innerHTML = `
            <div class="page-heading">
                <h2>Dashboard</h2>
                <p>Ringkasan informasi dan aktivitas perusahaan.</p>
            </div>

            <div class="welcome-card">
                <h2>Selamat Datang, ${name}!</h2>
                <p>
                    Anda masuk sebagai <strong>${roleLabel}</strong> di Corporate Management System PT Trimadara Karya Nusantara.
                </p>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <span>Karyawan Aktif</span>
                    <strong>${escapeHTML(totalKaryawan)}</strong>
                    <div class="stat-note">${isMgmt ? "Data master manpower aktif" : "Akses terbatas manajemen"}</div>
                </div>
                <div class="stat-card">
                    <span>Total Project</span>
                    <strong>${escapeHTML(totalProject)}</strong>
                    <div class="stat-note">Seluruh status proyek</div>
                </div>
                <div class="stat-card">
                    <span>Total Pemasukan</span>
                    <strong>${isMgmt ? (finRes?.error ? "—" : escapeHTML(formatCurrencyIDR(totalMasuk))) : "Terbatas"}</strong>
                    <div class="stat-note">${isMgmt ? "Akumulasi kas masuk" : "Akses khusus manajemen"}</div>
                </div>
                <div class="stat-card">
                    <span>Total Pengeluaran</span>
                    <strong>${isMgmt ? (finRes?.error ? "—" : escapeHTML(formatCurrencyIDR(totalKeluar))) : "Terbatas"}</strong>
                    <div class="stat-note">${isMgmt ? "Akumulasi kas keluar" : "Akses khusus manajemen"}</div>
                </div>
            </div>

            <div class="dashboard-panel">
                <h3>Aktivitas Perusahaan Terbaru</h3>
                ${activityHTML}
            </div>

            <div class="dashboard-panel">
                <h3>Informasi Sistem</h3>
                <p class="system-info-text">
                    Nama Perusahaan: <strong>PT Trimadara Karya Nusantara</strong><br>
                    Pengguna: <strong>${name}</strong><br>
                    Hak Akses: <strong>${roleLabel}</strong><br>
                    Status: <strong>Aktif</strong>
                </p>
            </div>
        `;
    }


    /* ==================================
       5. MODULE 2: COMPANY PROFILE
    ================================== */

    async function renderCompanyProfile(container, profile, token) {
        renderLoading(container, "Company Profile");
        const canEdit = canManageOperations(profile.role);

        const { data, error } = await supabaseClient
            .from("company_profile")
            .select("*")
            .eq("id", 1)
            .maybeSingle();

        if (token !== state.activePageToken) return;
        if (error) {
            renderLoadError(container, "Company Profile", "Gagal memuat profil perusahaan: " + error.message);
            return;
        }

        const company = data || {
            company_name: "PT Trimadara Karya Nusantara",
            legal_entity: "Perseroan Terbatas (PT)",
            nib: "", npwp: "", address: "", email: "", phone: "", website: "",
            description: "", vision: "", mission: "", org_structure_notes: ""
        };

        container.innerHTML = `
            <div class="page-heading">
                <h2>Company Profile</h2>
                <p>Identitas resmi, legalitas, visi misi, dan struktur organisasi.</p>
            </div>

            <div id="companyNotice" class="hidden"></div>

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>Informasi Perusahaan</h3>
                    ${canEdit ? `<button type="button" class="btn btn-primary btn-sm" id="toggleEditCompanyBtn">Edit Profil Perusahaan</button>` : ""}
                </div>

                <div class="kv-grid">
                    <div class="kv-item"><span>Nama Perusahaan</span><strong>${escapeHTML(company.company_name || "—")}</strong></div>
                    <div class="kv-item"><span>Bentuk Badan Hukum</span><strong>${escapeHTML(company.legal_entity || "—")}</strong></div>
                    <div class="kv-item"><span>NIB</span><strong>${escapeHTML(company.nib || "—")}</strong></div>
                    <div class="kv-item"><span>NPWP</span><strong>${escapeHTML(company.npwp || "—")}</strong></div>
                    <div class="kv-item"><span>Email Resmi</span><strong>${escapeHTML(company.email || "—")}</strong></div>
                    <div class="kv-item"><span>Telepon</span><strong>${escapeHTML(company.phone || "—")}</strong></div>
                    <div class="kv-item"><span>Website</span><strong>${escapeHTML(company.website || "—")}</strong></div>
                    <div class="kv-item"><span>Terakhir Diperbarui</span><strong>${formatDateTimeID(company.updated_at)}</strong></div>
                    <div class="kv-item full-width"><span>Alamat Kantor</span><p>${company.address ? nl2brEscaped(company.address) : "—"}</p></div>
                    <div class="kv-item full-width"><span>Deskripsi Perusahaan</span><p>${company.description ? nl2brEscaped(company.description) : "—"}</p></div>
                    <div class="kv-item full-width"><span>Visi</span><p>${company.vision ? nl2brEscaped(company.vision) : "—"}</p></div>
                    <div class="kv-item full-width"><span>Misi</span><p>${company.mission ? nl2brEscaped(company.mission) : "—"}</p></div>
                    <div class="kv-item full-width"><span>Struktur Organisasi</span><p>${company.org_structure_notes ? nl2brEscaped(company.org_structure_notes) : "—"}</p></div>
                </div>
            </div>

            ${canEdit ? `
            <div class="form-panel hidden" id="companyFormPanel">
                <h4>Edit Company Profile</h4>
                <form id="companyForm">
                    <div class="form-grid">
                        <div class="form-group"><label>Nama Perusahaan *</label><input type="text" id="cpName" value="${escapeHTML(company.company_name || "")}" required></div>
                        <div class="form-group"><label>Bentuk Badan Hukum</label><input type="text" id="cpLegal" value="${escapeHTML(company.legal_entity || "")}"></div>
                        <div class="form-group"><label>NIB</label><input type="text" id="cpNib" value="${escapeHTML(company.nib || "")}"></div>
                        <div class="form-group"><label>NPWP</label><input type="text" id="cpNpwp" value="${escapeHTML(company.npwp || "")}"></div>
                        <div class="form-group"><label>Email Resmi</label><input type="email" id="cpEmail" value="${escapeHTML(company.email || "")}"></div>
                        <div class="form-group"><label>Telepon</label><input type="text" id="cpPhone" value="${escapeHTML(company.phone || "")}"></div>
                        <div class="form-group full-width"><label>Website</label><input type="text" id="cpWebsite" value="${escapeHTML(company.website || "")}"></div>
                        <div class="form-group full-width"><label>Alamat Kantor</label><textarea id="cpAddress">${escapeHTML(company.address || "")}</textarea></div>
                        <div class="form-group full-width"><label>Deskripsi Perusahaan</label><textarea id="cpDesc">${escapeHTML(company.description || "")}</textarea></div>
                        <div class="form-group full-width"><label>Visi</label><textarea id="cpVision">${escapeHTML(company.vision || "")}</textarea></div>
                        <div class="form-group full-width"><label>Misi</label><textarea id="cpMission">${escapeHTML(company.mission || "")}</textarea></div>
                        <div class="form-group full-width"><label>Catatan Struktur Organisasi</label><textarea id="cpOrg">${escapeHTML(company.org_structure_notes || "")}</textarea></div>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveCompanyBtn">Simpan Perubahan</button>
                        <button type="button" class="btn btn-secondary" id="cancelCompanyBtn">Batal</button>
                    </div>
                </form>
            </div>` : ""}
        `;

        if (!canEdit) return;

        const formPanel = document.getElementById("companyFormPanel");
        document.getElementById("toggleEditCompanyBtn")?.addEventListener("click", () => {
            formPanel?.classList.toggle("hidden");
            if (!formPanel?.classList.contains("hidden")) formPanel.scrollIntoView({ behavior: "smooth" });
        });
        document.getElementById("cancelCompanyBtn")?.addEventListener("click", () => {
            formPanel?.classList.add("hidden");
        });

        document.getElementById("companyForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("companyNotice", "");
            setButtonLoading("saveCompanyBtn", true, "Menyimpan...", "Simpan Perubahan");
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
            const { error: updError } = await supabaseClient
                .from("company_profile")
                .update(payload)
                .eq("id", 1);

            setButtonLoading("saveCompanyBtn", false, "Menyimpan...", "Simpan Perubahan");
            if (updError) {
                showNotice("companyNotice", "Gagal menyimpan profil perusahaan: " + updError.message, "error");
                return;
            }
            await renderCompanyProfile(container, profile, token);
            showNotice("companyNotice", "Company Profile berhasil diperbarui.", "success");
        });
    }


    /* ==================================
       6. MODULE 3: MANAGEMENT MANPOWER
    ================================== */

    async function renderManpower(container, profile, token) {
        renderLoading(container, "Management Manpower");
        const isMgmt = isManagementRole(profile.role);
        const adminMode = isSuperAdmin(profile.role);

        const { data: rows, error } = await supabaseClient
            .from("v_user_directory")
            .select("*")
            .order("employee_code", { ascending: true, nullsFirst: false });

        if (token !== state.activePageToken) return;
        if (error) {
            renderLoadError(container, "Management Manpower", "Gagal memuat data manpower: " + error.message);
            return;
        }

        const list = rows || [];

        if (!isMgmt) {
            const self = list[0];
            container.innerHTML = `
                <div class="page-heading">
                    <h2>Management Manpower</h2>
                    <p>Data kepegawaian Anda di PT Trimadara Karya Nusantara.</p>
                </div>
                <div class="dashboard-panel">
                    ${self ? `
                    <div class="kv-grid">
                        <div class="kv-item"><span>Kode Pegawai</span><strong>${escapeHTML(self.employee_code || "—")}</strong></div>
                        <div class="kv-item"><span>Nama Lengkap</span><strong>${escapeHTML(self.full_name)}</strong></div>
                        <div class="kv-item"><span>Email</span><strong>${escapeHTML(self.email)}</strong></div>
                        <div class="kv-item"><span>Telepon</span><strong>${escapeHTML(self.phone || "—")}</strong></div>
                        <div class="kv-item"><span>Jabatan</span><strong>${escapeHTML(self.position || "—")}</strong></div>
                        <div class="kv-item"><span>Divisi</span><strong>${escapeHTML(self.department || "—")}</strong></div>
                        <div class="kv-item"><span>Status Kepegawaian</span><strong>${escapeHTML(EMP_STATUS_LABELS[self.employment_status]?.text || self.employment_status)}</strong></div>
                        <div class="kv-item"><span>Tanggal Bergabung</span><strong>${formatDateID(self.join_date)}</strong></div>
                    </div>` : `<div class="empty-state">Data kepegawaian Anda belum tertaut di master manpower. Hubungi Super Admin.</div>`}
                </div>
            `;
            return;
        }

        const countAktif = list.filter(r => r.employment_status === "aktif").length;
        const countCuti = list.filter(r => r.employment_status === "cuti").length;
        const countBelumAkun = list.filter(r => r.account_status === "belum_punya_akun").length;

        container.innerHTML = `
            <div class="page-heading">
                <h2>Management Manpower</h2>
                <p>Master data karyawan, jabatan, divisi, dan status akun login.</p>
            </div>

            <div id="manpowerNotice" class="hidden"></div>

            <div class="stats-grid">
                <div class="stat-card"><span>Total Manpower</span><strong>${list.length}</strong></div>
                <div class="stat-card"><span>Status Aktif</span><strong>${countAktif}</strong></div>
                <div class="stat-card"><span>Status Cuti</span><strong>${countCuti}</strong></div>
                <div class="stat-card"><span>Belum Punya Akun</span><strong>${countBelumAkun}</strong></div>
            </div>

            ${adminMode ? `
            <div class="form-panel hidden" id="empFormPanel">
                <h4 id="empFormTitle">Tambah Data Manpower</h4>
                <form id="empForm">
                    <input type="hidden" id="empId">
                    <div class="form-grid">
                        <div class="form-group"><label>Kode Pegawai</label><input type="text" id="empCode" placeholder="Contoh: TKN-005"></div>
                        <div class="form-group"><label>Nama Lengkap *</label><input type="text" id="empName" required minlength="2"></div>
                        <div class="form-group"><label>Email *</label><input type="email" id="empEmail" required></div>
                        <div class="form-group"><label>No. Telepon</label><input type="text" id="empPhone" placeholder="08xxxxxxxxxx"></div>
                        <div class="form-group"><label>Jabatan</label><input type="text" id="empPosition" placeholder="Contoh: Staff Operasional"></div>
                        <div class="form-group"><label>Divisi</label><input type="text" id="empDepartment" placeholder="Contoh: Operasional"></div>
                        <div class="form-group"><label>Role Akun</label><select id="empRole">${renderRoleOptions("karyawan")}</select></div>
                        <div class="form-group"><label>Status Kepegawaian</label>
                            <select id="empStatus">
                                <option value="aktif">Aktif</option>
                                <option value="cuti">Cuti</option>
                                <option value="nonaktif">Nonaktif</option>
                                <option value="resign">Resign</option>
                            </select>
                        </div>
                        <div class="form-group"><label>Tanggal Bergabung</label><input type="date" id="empJoinDate" value="${todayISO()}"></div>
                    </div>
                    <div id="empSelfHint" class="inline-notice info hidden">Role dan status kepegawaian akun Super Admin sendiri dikunci agar tidak terkunci dari sistem.</div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveEmpBtn">Simpan Data</button>
                        <button type="button" class="btn btn-secondary" id="cancelEmpBtn">Batal</button>
                    </div>
                </form>
            </div>` : ""}

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>Daftar Manpower</h3>
                    ${adminMode ? `<button type="button" class="btn btn-primary btn-sm" id="addEmpBtn">+ Tambah Manpower</button>` : ""}
                </div>
                <div class="toolbar">
                    <input type="search" id="empSearch" placeholder="Cari nama, kode, email, jabatan...">
                    <select id="empFilterStatus">
                        <option value="">Semua Status</option>
                        <option value="aktif">Aktif</option>
                        <option value="cuti">Cuti</option>
                        <option value="nonaktif">Nonaktif</option>
                        <option value="resign">Resign</option>
                    </select>
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Nama / Kode</th>
                                <th>Kontak</th>
                                <th>Jabatan / Divisi</th>
                                <th>Role</th>
                                <th>Kepegawaian</th>
                                <th>Akun Login</th>
                                ${adminMode ? `<th>Aksi</th>` : ""}
                            </tr>
                        </thead>
                        <tbody id="empTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const tableBody = document.getElementById("empTableBody");
        function drawRows() {
            const q = (document.getElementById("empSearch")?.value || "").toLowerCase().trim();
            const fStatus = document.getElementById("empFilterStatus")?.value || "";
            const filtered = list.filter(r => {
                if (fStatus && r.employment_status !== fStatus) return false;
                if (!q) return true;
                return [r.full_name, r.employee_code, r.email, r.position, r.department]
                    .some(v => String(v || "").toLowerCase().includes(q));
            });

            if (!filtered.length) {
                tableBody.innerHTML = `<tr><td colspan="${adminMode ? 7 : 6}" class="empty-state">Tidak ada data yang cocok.</td></tr>`;
                return;
            }

            tableBody.innerHTML = filtered.map(r => {
                const st = EMP_STATUS_LABELS[r.employment_status] || { text: r.employment_status, badge: "badge-gray" };
                let accBadge = `<span class="badge badge-gray">Belum Punya Akun</span>`;
                if (r.account_status === "aktif") accBadge = `<span class="badge badge-green">Aktif</span>`;
                else if (r.account_status === "nonaktif") accBadge = `<span class="badge badge-red">Nonaktif</span>`;

                return `
                    <tr>
                        <td>
                            <strong>${escapeHTML(r.full_name)}</strong>
                            <span class="cell-sub">${escapeHTML(r.employee_code || "Tanpa kode")}</span>
                        </td>
                        <td>
                            ${escapeHTML(r.email)}
                            <span class="cell-sub">${escapeHTML(r.phone || "—")}</span>
                        </td>
                        <td>
                            ${escapeHTML(r.position || "—")}
                            <span class="cell-sub">${escapeHTML(r.department || "—")}</span>
                        </td>
                        <td><span class="badge badge-blue">${escapeHTML(ROLE_NAMES[r.active_role || r.assigned_role] || r.assigned_role)}</span></td>
                        <td><span class="badge ${st.badge}">${escapeHTML(st.text)}</span></td>
                        <td>${accBadge}</td>
                        ${adminMode ? `
                        <td>
                            <div class="cell-actions">
                                <button type="button" class="btn btn-secondary btn-sm" data-action="edit-emp" data-id="${escapeHTML(r.employee_id)}">Edit</button>
                                ${!r.user_id ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-emp" data-id="${escapeHTML(r.employee_id)}">Hapus</button>` : ""}
                            </div>
                        </td>` : ""}
                    </tr>
                `;
            }).join("");
        }

        drawRows();
        document.getElementById("empSearch")?.addEventListener("input", drawRows);
        document.getElementById("empFilterStatus")?.addEventListener("change", drawRows);

        if (!adminMode) return;

        const formPanel = document.getElementById("empFormPanel");
        const form = document.getElementById("empForm");
        const selfHint = document.getElementById("empSelfHint");

        function openForm(emp = null) {
            form.reset();
            const isSelf = Boolean(emp && emp.user_id === state.currentUser?.id);
            document.getElementById("empFormTitle").textContent = emp ? "Edit Data Manpower" : "Tambah Data Manpower";
            document.getElementById("empId").value = emp?.employee_id || "";
            document.getElementById("empCode").value = emp?.employee_code || "";
            document.getElementById("empName").value = emp?.full_name || "";
            document.getElementById("empEmail").value = emp?.email || "";
            document.getElementById("empEmail").disabled = Boolean(emp?.user_id);
            document.getElementById("empPhone").value = emp?.phone || "";
            document.getElementById("empPosition").value = emp?.position || "";
            document.getElementById("empDepartment").value = emp?.department || "";
            document.getElementById("empRole").value = emp?.assigned_role || "karyawan";
            document.getElementById("empStatus").value = emp?.employment_status || "aktif";
            document.getElementById("empJoinDate").value = emp?.join_date || todayISO();
            document.getElementById("empRole").disabled = isSelf;
            document.getElementById("empStatus").disabled = isSelf;
            selfHint.classList.toggle("hidden", !isSelf);
            formPanel.classList.remove("hidden");
            formPanel.scrollIntoView({ behavior: "smooth" });
        }

        document.getElementById("addEmpBtn")?.addEventListener("click", () => openForm(null));
        document.getElementById("cancelEmpBtn")?.addEventListener("click", () => formPanel.classList.add("hidden"));

        tableBody.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-action]");
            if (!btn) return;
            const id = btn.dataset.id;
            const emp = list.find(x => x.employee_id === id);
            if (!emp) return;

            if (btn.dataset.action === "edit-emp") {
                openForm(emp);
            } else if (btn.dataset.action === "delete-emp") {
                if (!confirm(`Hapus data manpower "${emp.full_name}"?`)) return;
                const { error: delErr } = await supabaseClient.from("employees").delete().eq("id", id);
                if (delErr) {
                    showNotice("manpowerNotice", "Gagal menghapus: " + delErr.message, "error");
                    return;
                }
                await renderManpower(container, profile, token);
                showNotice("manpowerNotice", `Data "${emp.full_name}" berhasil dihapus.`, "success");
            }
        });

        form.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("manpowerNotice", "");
            const id = document.getElementById("empId").value;
            const payload = {
                employee_code: document.getElementById("empCode").value.trim().toUpperCase() || null,
                full_name: document.getElementById("empName").value.trim(),
                phone: document.getElementById("empPhone").value.trim() || null,
                position: document.getElementById("empPosition").value.trim() || null,
                department: document.getElementById("empDepartment").value.trim() || null,
                join_date: document.getElementById("empJoinDate").value || todayISO()
            };

            if (!id || !document.getElementById("empEmail").disabled) {
                payload.email = document.getElementById("empEmail").value.trim().toLowerCase();
            }
            if (!document.getElementById("empRole").disabled) {
                payload.assigned_role = document.getElementById("empRole").value;
            }
            if (!document.getElementById("empStatus").disabled) {
                payload.employment_status = document.getElementById("empStatus").value;
            }

            setButtonLoading("saveEmpBtn", true, "Menyimpan...", "Simpan Data");
            const res = id
                ? await supabaseClient.from("employees").update(payload).eq("id", id)
                : await supabaseClient.from("employees").insert(payload);
            setButtonLoading("saveEmpBtn", false, "Menyimpan...", "Simpan Data");

            if (res.error) {
                showNotice("manpowerNotice", "Gagal menyimpan data manpower: " + res.error.message, "error");
                return;
            }
            await renderManpower(container, profile, token);
            showNotice("manpowerNotice", id ? "Data manpower berhasil diperbarui." : "Data manpower baru berhasil ditambahkan. Untuk membuat akun loginnya, buka menu Setting Akun.", "success");
        });
    }


    /* ==================================
       7. MODULE 4: MANAGEMENT PROJECT
    ================================== */

    async function renderProjects(container, profile, token) {
        renderLoading(container, "Management Project");
        const canEdit = canManageOperations(profile.role);
        const adminMode = isSuperAdmin(profile.role);

        const [projRes, empRes] = await Promise.all([
            supabaseClient
                .from("projects")
                .select("*, pic:employees(full_name)")
                .order("created_at", { ascending: false }),
            canEdit
                ? supabaseClient.from("employees").select("id, full_name").eq("employment_status", "aktif").order("full_name")
                : Promise.resolve({ data: [] })
        ]);

        if (token !== state.activePageToken) return;
        if (projRes.error) {
            renderLoadError(container, "Management Project", "Gagal memuat data proyek: " + projRes.error.message);
            return;
        }

        const list = projRes.data || [];
        const employees = empRes?.data || [];
        const totalValue = list.reduce((sum, p) => sum + Number(p.contract_value || 0), 0);
        const berjalan = list.filter(p => p.status === "berjalan").length;
        const selesai = list.filter(p => p.status === "selesai").length;

        container.innerHTML = `
            <div class="page-heading">
                <h2>Management Project</h2>
                <p>Pengelolaan proyek perusahaan, klien, nilai kontrak, dan progres pekerjaan.</p>
            </div>

            <div id="projectNotice" class="hidden"></div>

            <div class="stats-grid">
                <div class="stat-card"><span>Total Project</span><strong>${list.length}</strong></div>
                <div class="stat-card"><span>Berjalan</span><strong>${berjalan}</strong></div>
                <div class="stat-card"><span>Selesai</span><strong>${selesai}</strong></div>
                <div class="stat-card"><span>Total Nilai Kontrak</span><strong>${escapeHTML(formatCurrencyIDR(totalValue))}</strong></div>
            </div>

            ${canEdit ? `
            <div class="form-panel hidden" id="projFormPanel">
                <h4 id="projFormTitle">Tambah Project</h4>
                <form id="projForm">
                    <input type="hidden" id="projId">
                    <div class="form-grid">
                        <div class="form-group"><label>Kode Project</label><input type="text" id="projCode" placeholder="PRJ-001"></div>
                        <div class="form-group"><label>Nama Project *</label><input type="text" id="projName" required minlength="2"></div>
                        <div class="form-group"><label>Klien / Mitra</label><input type="text" id="projClient"></div>
                        <div class="form-group"><label>Kategori</label><input type="text" id="projCategory" placeholder="Contoh: IT / EdTech / Pengadaan"></div>
                        <div class="form-group"><label>Nilai Kontrak (Rp)</label><input type="number" id="projValue" min="0" step="any" value="0"></div>
                        <div class="form-group"><label>Progres (0–100%)</label><input type="number" id="projProgress" min="0" max="100" value="0"></div>
                        <div class="form-group"><label>Status</label>
                            <select id="projStatus">
                                <option value="perencanaan">Perencanaan</option>
                                <option value="berjalan">Berjalan</option>
                                <option value="tertunda">Tertunda</option>
                                <option value="selesai">Selesai</option>
                                <option value="batal">Batal</option>
                            </select>
                        </div>
                        <div class="form-group"><label>PIC</label>
                            <select id="projPic">
                                <option value="">— Pilih PIC —</option>
                                ${employees.map(emp => `<option value="${escapeHTML(emp.id)}">${escapeHTML(emp.full_name)}</option>`).join("")}
                            </select>
                        </div>
                        <div class="form-group"><label>Tanggal Mulai</label><input type="date" id="projStart"></div>
                        <div class="form-group"><label>Target Selesai</label><input type="date" id="projEnd"></div>
                        <div class="form-group full-width"><label>Catatan</label><textarea id="projNotes"></textarea></div>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveProjBtn">Simpan Project</button>
                        <button type="button" class="btn btn-secondary" id="cancelProjBtn">Batal</button>
                    </div>
                </form>
            </div>` : ""}

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>Daftar Project</h3>
                    ${canEdit ? `<button type="button" class="btn btn-primary btn-sm" id="addProjBtn">+ Tambah Project</button>` : ""}
                </div>
                <div class="toolbar">
                    <input type="search" id="projSearch" placeholder="Cari kode, nama proyek, klien...">
                    <select id="projFilterStatus">
                        <option value="">Semua Status</option>
                        <option value="perencanaan">Perencanaan</option>
                        <option value="berjalan">Berjalan</option>
                        <option value="tertunda">Tertunda</option>
                        <option value="selesai">Selesai</option>
                        <option value="batal">Batal</option>
                    </select>
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Project / Kode</th>
                                <th>Klien &amp; PIC</th>
                                <th>Nilai Kontrak</th>
                                <th>Progres</th>
                                <th>Status</th>
                                <th>Periode</th>
                                ${canEdit ? `<th>Aksi</th>` : ""}
                            </tr>
                        </thead>
                        <tbody id="projTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const tableBody = document.getElementById("projTableBody");
        function drawRows() {
            const q = (document.getElementById("projSearch")?.value || "").toLowerCase().trim();
            const fStatus = document.getElementById("projFilterStatus")?.value || "";
            const filtered = list.filter(p => {
                if (fStatus && p.status !== fStatus) return false;
                if (!q) return true;
                return [p.project_name, p.project_code, p.client_name, p.category]
                    .some(v => String(v || "").toLowerCase().includes(q));
            });

            if (!filtered.length) {
                tableBody.innerHTML = `<tr><td colspan="${canEdit ? 7 : 6}" class="empty-state">Belum ada data proyek.</td></tr>`;
                return;
            }

            tableBody.innerHTML = filtered.map(p => {
                const st = PROJECT_STATUS_LABELS[p.status] || { text: p.status, badge: "badge-gray" };
                const pct = Math.min(100, Math.max(0, Number(p.progress || 0)));
                return `
                    <tr>
                        <td>
                            <strong>${escapeHTML(p.project_name)}</strong>
                            <span class="cell-sub">${escapeHTML(p.project_code || "Tanpa kode")}${p.category ? " · " + escapeHTML(p.category) : ""}</span>
                        </td>
                        <td>
                            ${escapeHTML(p.client_name || "—")}
                            <span class="cell-sub">PIC: ${escapeHTML(p.pic?.full_name || "—")}</span>
                        </td>
                        <td>${escapeHTML(formatCurrencyIDR(p.contract_value))}</td>
                        <td>
                            <div class="progress-wrap">
                                <div class="progress-track"><div class="progress-fill ${pct === 100 ? "done" : ""}" style="width:${pct}%"></div></div>
                                <span class="cell-sub">${pct}%</span>
                            </div>
                        </td>
                        <td><span class="badge ${st.badge}">${escapeHTML(st.text)}</span></td>
                        <td>
                            ${formatDateID(p.start_date)}
                            <span class="cell-sub">s/d ${formatDateID(p.end_date)}</span>
                        </td>
                        ${canEdit ? `
                        <td>
                            <div class="cell-actions">
                                <button type="button" class="btn btn-secondary btn-sm" data-action="edit-proj" data-id="${escapeHTML(p.id)}">Edit</button>
                                ${adminMode ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-proj" data-id="${escapeHTML(p.id)}">Hapus</button>` : ""}
                            </div>
                        </td>` : ""}
                    </tr>
                `;
            }).join("");
        }

        drawRows();
        document.getElementById("projSearch")?.addEventListener("input", drawRows);
        document.getElementById("projFilterStatus")?.addEventListener("change", drawRows);

        if (!canEdit) return;
        const formPanel = document.getElementById("projFormPanel");
        const form = document.getElementById("projForm");

        function openForm(proj = null) {
            form.reset();
            document.getElementById("projFormTitle").textContent = proj ? "Edit Project" : "Tambah Project";
            document.getElementById("projId").value = proj?.id || "";
            document.getElementById("projCode").value = proj?.project_code || "";
            document.getElementById("projName").value = proj?.project_name || "";
            document.getElementById("projClient").value = proj?.client_name || "";
            document.getElementById("projCategory").value = proj?.category || "";
            document.getElementById("projValue").value = proj?.contract_value ?? 0;
            document.getElementById("projProgress").value = proj?.progress ?? 0;
            document.getElementById("projStatus").value = proj?.status || "perencanaan";
            document.getElementById("projPic").value = proj?.pic_employee_id || "";
            document.getElementById("projStart").value = proj?.start_date || "";
            document.getElementById("projEnd").value = proj?.end_date || "";
            document.getElementById("projNotes").value = proj?.notes || "";
            formPanel.classList.remove("hidden");
            formPanel.scrollIntoView({ behavior: "smooth" });
        }

        document.getElementById("addProjBtn")?.addEventListener("click", () => openForm(null));
        document.getElementById("cancelProjBtn")?.addEventListener("click", () => formPanel.classList.add("hidden"));

        tableBody.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-action]");
            if (!btn) return;
            const proj = list.find(p => p.id === btn.dataset.id);
            if (!proj) return;

            if (btn.dataset.action === "edit-proj") {
                openForm(proj);
            } else if (btn.dataset.action === "delete-proj") {
                if (!confirm(`Hapus proyek "${proj.project_name}"?`)) return;
                const { error: delErr } = await supabaseClient.from("projects").delete().eq("id", proj.id);
                if (delErr) {
                    showNotice("projectNotice", "Gagal menghapus proyek: " + delErr.message, "error");
                    return;
                }
                await renderProjects(container, profile, token);
                showNotice("projectNotice", `Proyek "${proj.project_name}" berhasil dihapus.`, "success");
            }
        });

        form.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("projectNotice", "");
            const id = document.getElementById("projId").value;
            const payload = {
                project_code: document.getElementById("projCode").value.trim().toUpperCase() || null,
                project_name: document.getElementById("projName").value.trim(),
                client_name: document.getElementById("projClient").value.trim() || null,
                category: document.getElementById("projCategory").value.trim() || null,
                contract_value: Math.max(0, Number(document.getElementById("projValue").value || 0)),
                progress: Math.min(100, Math.max(0, Math.round(Number(document.getElementById("projProgress").value || 0)))),
                status: document.getElementById("projStatus").value,
                pic_employee_id: document.getElementById("projPic").value || null,
                start_date: document.getElementById("projStart").value || null,
                end_date: document.getElementById("projEnd").value || null,
                notes: document.getElementById("projNotes").value.trim() || null
            };

            setButtonLoading("saveProjBtn", true, "Menyimpan...", "Simpan Project");
            const res = id
                ? await supabaseClient.from("projects").update(payload).eq("id", id)
                : await supabaseClient.from("projects").insert(payload);
            setButtonLoading("saveProjBtn", false, "Menyimpan...", "Simpan Project");

            if (res.error) {
                showNotice("projectNotice", "Gagal menyimpan proyek: " + res.error.message, "error");
                return;
            }
            await renderProjects(container, profile, token);
            showNotice("projectNotice", id ? "Proyek berhasil diperbarui." : "Proyek baru berhasil ditambahkan.", "success");
        });
    }


    /* ==================================
       8. MODULE 5: MANAGEMENT KEUANGAN
    ================================== */

    async function renderFinance(container, profile, token) {
        if (!isManagementRole(profile.role)) {
            renderLoadError(container, "Management Keuangan", "Akses ditolak. Modul keuangan hanya tersedia untuk manajemen.");
            return;
        }
        renderLoading(container, "Management Keuangan");
        const canEdit = canManageOperations(profile.role);
        const adminMode = isSuperAdmin(profile.role);

        const [finRes, projRes] = await Promise.all([
            supabaseClient
                .from("finance_transactions")
                .select("*, project:projects(project_name)")
                .order("tx_date", { ascending: false })
                .order("created_at", { ascending: false }),
            canEdit
                ? supabaseClient.from("projects").select("id, project_name").order("project_name")
                : Promise.resolve({ data: [] })
        ]);

        if (token !== state.activePageToken) return;
        if (finRes.error) {
            renderLoadError(container, "Management Keuangan", "Gagal memuat transaksi keuangan: " + finRes.error.message);
            return;
        }

        const list = finRes.data || [];
        const projects = projRes?.data || [];

        container.innerHTML = `
            <div class="page-heading">
                <h2>Management Keuangan</h2>
                <p>Pencatatan uang masuk, uang keluar, saldo kas, dan relasi ke proyek (IDR).</p>
            </div>

            <div id="financeNotice" class="hidden"></div>

            <div class="stats-grid-3">
                <div class="stat-card"><span>Total Pemasukan</span><strong class="text-positive" id="finSumIn">Rp 0</strong></div>
                <div class="stat-card"><span>Total Pengeluaran</span><strong class="text-negative" id="finSumOut">Rp 0</strong></div>
                <div class="stat-card"><span>Saldo Kas (Filter Aktif)</span><strong id="finSumBalance">Rp 0</strong></div>
            </div>

            ${canEdit ? `
            <div class="form-panel hidden" id="finFormPanel">
                <h4 id="finFormTitle">Catat Transaksi</h4>
                <form id="finForm">
                    <input type="hidden" id="finId">
                    <div class="form-grid">
                        <div class="form-group"><label>Tanggal *</label><input type="date" id="finDate" value="${todayISO()}" required></div>
                        <div class="form-group"><label>Jenis Transaksi *</label>
                            <select id="finType" required>
                                <option value="pemasukan">Pemasukan</option>
                                <option value="pengeluaran">Pengeluaran</option>
                            </select>
                        </div>
                        <div class="form-group"><label>Kategori *</label><input type="text" id="finCategory" placeholder="Contoh: Pembayaran Klien / Operasional" required></div>
                        <div class="form-group"><label>Nominal (Rp) *</label><input type="number" id="finAmount" min="1" step="any" required></div>
                        <div class="form-group"><label>Terkait Project (opsional)</label>
                            <select id="finProject">
                                <option value="">— Umum / Non-Project —</option>
                                ${projects.map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.project_name)}</option>`).join("")}
                            </select>
                        </div>
                        <div class="form-group"><label>Metode Pembayaran</label><input type="text" id="finMethod" value="Transfer Bank"></div>
                        <div class="form-group"><label>No. Referensi / Bukti</label><input type="text" id="finRef" placeholder="INV-001"></div>
                        <div class="form-group full-width"><label>Keterangan *</label><textarea id="finDesc" required></textarea></div>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="saveFinBtn">Simpan Transaksi</button>
                        <button type="button" class="btn btn-secondary" id="cancelFinBtn">Batal</button>
                    </div>
                </form>
            </div>` : ""}

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>Riwayat Transaksi</h3>
                    ${canEdit ? `<button type="button" class="btn btn-primary btn-sm" id="addFinBtn">+ Catat Transaksi</button>` : ""}
                </div>
                <div class="toolbar">
                    <input type="search" id="finSearch" placeholder="Cari kategori, keterangan, no. referensi...">
                    <select id="finFilterType">
                        <option value="">Semua Jenis</option>
                        <option value="pemasukan">Pemasukan</option>
                        <option value="pengeluaran">Pengeluaran</option>
                    </select>
                    <input type="month" id="finFilterMonth" title="Filter bulan">
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Tanggal</th>
                                <th>Jenis</th>
                                <th>Kategori &amp; Keterangan</th>
                                <th>Project / Ref</th>
                                <th>Nominal</th>
                                ${canEdit ? `<th>Aksi</th>` : ""}
                            </tr>
                        </thead>
                        <tbody id="finTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const tableBody = document.getElementById("finTableBody");
        function drawRows() {
            const q = (document.getElementById("finSearch")?.value || "").toLowerCase().trim();
            const fType = document.getElementById("finFilterType")?.value || "";
            const fMonth = document.getElementById("finFilterMonth")?.value || "";

            const filtered = list.filter(t => {
                if (fType && t.tx_type !== fType) return false;
                if (fMonth && !String(t.tx_date || "").startsWith(fMonth)) return false;
                if (!q) return true;
                return [t.category, t.description, t.reference_no, t.payment_method, t.project?.project_name]
                    .some(v => String(v || "").toLowerCase().includes(q));
            });

            let sumIn = 0;
            let sumOut = 0;
            filtered.forEach(t => {
                const amt = Number(t.amount || 0);
                if (t.tx_type === "pemasukan") sumIn += amt;
                else sumOut += amt;
            });

            document.getElementById("finSumIn").textContent = formatCurrencyIDR(sumIn);
            document.getElementById("finSumOut").textContent = formatCurrencyIDR(sumOut);
            document.getElementById("finSumBalance").textContent = formatCurrencyIDR(sumIn - sumOut);

            if (!filtered.length) {
                tableBody.innerHTML = `<tr><td colspan="${canEdit ? 6 : 5}" class="empty-state">Tidak ada transaksi sesuai filter.</td></tr>`;
                return;
            }

            tableBody.innerHTML = filtered.map(t => {
                const isIn = t.tx_type === "pemasukan";
                return `
                    <tr>
                        <td>${formatDateID(t.tx_date)}<span class="cell-sub">${escapeHTML(t.payment_method || "—")}</span></td>
                        <td><span class="badge ${isIn ? "badge-green" : "badge-red"}">${isIn ? "Pemasukan" : "Pengeluaran"}</span></td>
                        <td><strong>${escapeHTML(t.category)}</strong><span class="cell-sub">${escapeHTML(t.description)}</span></td>
                        <td>${escapeHTML(t.project?.project_name || "Umum")}<span class="cell-sub">${escapeHTML(t.reference_no || "—")}</span></td>
                        <td class="${isIn ? "text-positive" : "text-negative"}">${isIn ? "+" : "-"} ${escapeHTML(formatCurrencyIDR(t.amount))}</td>
                        ${canEdit ? `
                        <td>
                            <div class="cell-actions">
                                <button type="button" class="btn btn-secondary btn-sm" data-action="edit-fin" data-id="${escapeHTML(t.id)}">Edit</button>
                                ${adminMode ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-fin" data-id="${escapeHTML(t.id)}">Hapus</button>` : ""}
                            </div>
                        </td>` : ""}
                    </tr>
                `;
            }).join("");
        }

        drawRows();
        document.getElementById("finSearch")?.addEventListener("input", drawRows);
        document.getElementById("finFilterType")?.addEventListener("change", drawRows);
        document.getElementById("finFilterMonth")?.addEventListener("change", drawRows);

        if (!canEdit) return;
        const formPanel = document.getElementById("finFormPanel");
        const form = document.getElementById("finForm");

        function openForm(tx = null) {
            form.reset();
            document.getElementById("finFormTitle").textContent = tx ? "Edit Transaksi" : "Catat Transaksi";
            document.getElementById("finId").value = tx?.id || "";
            document.getElementById("finDate").value = tx?.tx_date || todayISO();
            document.getElementById("finType").value = tx?.tx_type || "pemasukan";
            document.getElementById("finCategory").value = tx?.category || "";
            document.getElementById("finAmount").value = tx?.amount ?? "";
            document.getElementById("finProject").value = tx?.project_id || "";
            document.getElementById("finMethod").value = tx?.payment_method || "Transfer Bank";
            document.getElementById("finRef").value = tx?.reference_no || "";
            document.getElementById("finDesc").value = tx?.description || "";
            formPanel.classList.remove("hidden");
            formPanel.scrollIntoView({ behavior: "smooth" });
        }

        document.getElementById("addFinBtn")?.addEventListener("click", () => openForm(null));
        document.getElementById("cancelFinBtn")?.addEventListener("click", () => formPanel.classList.add("hidden"));

        tableBody.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-action]");
            if (!btn) return;
            const tx = list.find(t => t.id === btn.dataset.id);
            if (!tx) return;

            if (btn.dataset.action === "edit-fin") {
                openForm(tx);
            } else if (btn.dataset.action === "delete-fin") {
                if (!confirm(`Hapus transaksi "${tx.category}" sebesar ${formatCurrencyIDR(tx.amount)}?`)) return;
                const { error: delErr } = await supabaseClient.from("finance_transactions").delete().eq("id", tx.id);
                if (delErr) {
                    showNotice("financeNotice", "Gagal menghapus transaksi: " + delErr.message, "error");
                    return;
                }
                await renderFinance(container, profile, token);
                showNotice("financeNotice", "Transaksi berhasil dihapus.", "success");
            }
        });

        form.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("financeNotice", "");
            const id = document.getElementById("finId").value;
            const amount = Number(document.getElementById("finAmount").value || 0);
            if (amount <= 0) {
                showNotice("financeNotice", "Nominal harus lebih besar dari 0.", "error");
                return;
            }
            const payload = {
                tx_date: document.getElementById("finDate").value,
                tx_type: document.getElementById("finType").value,
                category: document.getElementById("finCategory").value.trim(),
                amount,
                project_id: document.getElementById("finProject").value || null,
                payment_method: document.getElementById("finMethod").value.trim() || "Transfer Bank",
                reference_no: document.getElementById("finRef").value.trim() || null,
                description: document.getElementById("finDesc").value.trim()
            };

            setButtonLoading("saveFinBtn", true, "Menyimpan...", "Simpan Transaksi");
            const res = id
                ? await supabaseClient.from("finance_transactions").update(payload).eq("id", id)
                : await supabaseClient.from("finance_transactions").insert(payload);
            setButtonLoading("saveFinBtn", false, "Menyimpan...", "Simpan Transaksi");

            if (res.error) {
                showNotice("financeNotice", "Gagal menyimpan transaksi: " + res.error.message, "error");
                return;
            }
            await renderFinance(container, profile, token);
            showNotice("financeNotice", id ? "Transaksi berhasil diperbarui." : "Transaksi baru berhasil dicatat.", "success");
        });
    }


    /* ==================================
       9. MODULE 6: REKAP LAPORAN
    ================================== */

    async function renderReports(container, profile, token) {
        if (!isManagementRole(profile.role)) {
            renderLoadError(container, "Rekap Laporan", "Akses ditolak. Modul laporan hanya tersedia untuk manajemen.");
            return;
        }
        renderLoading(container, "Rekap Laporan");

        const [empRes, projRes, finRes] = await Promise.all([
            supabaseClient.from("v_user_directory").select("*").order("employee_code"),
            supabaseClient.from("projects").select("*").order("created_at", { ascending: false }),
            supabaseClient.from("finance_transactions").select("*").order("tx_date", { ascending: false })
        ]);

        if (token !== state.activePageToken) return;
        if (empRes.error || projRes.error || finRes.error) {
            renderLoadError(container, "Rekap Laporan", "Sebagian data laporan gagal dimuat.");
            return;
        }

        const emps = empRes.data || [];
        const projs = projRes.data || [];
        const fins = finRes.data || [];

        const totalIn = fins.filter(t => t.tx_type === "pemasukan").reduce((s, t) => s + Number(t.amount || 0), 0);
        const totalOut = fins.filter(t => t.tx_type === "pengeluaran").reduce((s, t) => s + Number(t.amount || 0), 0);
        const maxBar = Math.max(totalIn, totalOut, 1);
        const totalContract = projs.reduce((s, p) => s + Number(p.contract_value || 0), 0);

        const monthlyMap = {};
        fins.forEach(t => {
            const month = String(t.tx_date || "").slice(0, 7) || "Tidak diketahui";
            if (!monthlyMap[month]) monthlyMap[month] = { in: 0, out: 0 };
            if (t.tx_type === "pemasukan") monthlyMap[month].in += Number(t.amount || 0);
            else monthlyMap[month].out += Number(t.amount || 0);
        });
        const months = Object.keys(monthlyMap).sort().reverse();

        container.innerHTML = `
            <div class="page-heading">
                <h2>Rekap Laporan</h2>
                <p>Ringkasan eksekutif manpower, proyek, dan arus kas perusahaan beserta unduhan CSV.</p>
            </div>

            <div class="stats-grid-3">
                <div class="stat-card"><span>Manpower Aktif / Total</span><strong>${emps.filter(e => e.employment_status === "aktif").length} / ${emps.length}</strong></div>
                <div class="stat-card"><span>Nilai Kontrak Project</span><strong>${escapeHTML(formatCurrencyIDR(totalContract))}</strong><div class="stat-note">${projs.length} total proyek</div></div>
                <div class="stat-card"><span>Saldo Kas Bersih</span><strong class="${totalIn - totalOut >= 0 ? "text-positive" : "text-negative"}">${escapeHTML(formatCurrencyIDR(totalIn - totalOut))}</strong></div>
            </div>

            <div class="dashboard-panel">
                <div class="section-header-row">
                    <h3>Export Data (CSV / Excel)</h3>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-secondary" id="expEmpCsv">Export Manpower CSV</button>
                    <button type="button" class="btn btn-secondary" id="expProjCsv">Export Project CSV</button>
                    <button type="button" class="btn btn-secondary" id="expFinCsv">Export Keuangan CSV</button>
                </div>
            </div>

            <div class="dashboard-panel">
                <h3>Perbandingan Arus Kas</h3>
                <div class="bar-row">
                    <div class="bar-row-label"><span>Pemasukan</span><strong class="text-positive">${escapeHTML(formatCurrencyIDR(totalIn))}</strong></div>
                    <div class="bar-track"><div class="bar-fill-in" style="width:${Math.round((totalIn / maxBar) * 100)}%"></div></div>
                </div>
                <div class="bar-row">
                    <div class="bar-row-label"><span>Pengeluaran</span><strong class="text-negative">${escapeHTML(formatCurrencyIDR(totalOut))}</strong></div>
                    <div class="bar-track"><div class="bar-fill-out" style="width:${Math.round((totalOut / maxBar) * 100)}%"></div></div>
                </div>
            </div>

            <div class="dashboard-panel">
                <h3>Rekap Arus Kas Bulanan</h3>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr><th>Bulan</th><th>Pemasukan</th><th>Pengeluaran</th><th>Selisih</th></tr>
                        </thead>
                        <tbody>
                            ${months.length ? months.map(m => {
                                const row = monthlyMap[m];
                                const diff = row.in - row.out;
                                return `<tr>
                                    <td><strong>${escapeHTML(m)}</strong></td>
                                    <td class="text-positive">${escapeHTML(formatCurrencyIDR(row.in))}</td>
                                    <td class="text-negative">${escapeHTML(formatCurrencyIDR(row.out))}</td>
                                    <td class="${diff >= 0 ? "text-positive" : "text-negative"}">${escapeHTML(formatCurrencyIDR(diff))}</td>
                                </tr>`;
                            }).join("") : `<tr><td colspan="4" class="empty-state">Belum ada transaksi keuangan.</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        document.getElementById("expEmpCsv")?.addEventListener("click", () => {
            downloadCSV(
                `manpower-tkn-${todayISO()}.csv`,
                ["Kode", "Nama", "Email", "Telepon", "Jabatan", "Divisi", "Role", "Kepegawaian", "Status Akun"],
                emps.map(e => [e.employee_code, e.full_name, e.email, e.phone, e.position, e.department, e.assigned_role, e.employment_status, e.account_status])
            );
        });
        document.getElementById("expProjCsv")?.addEventListener("click", () => {
            downloadCSV(
                `project-tkn-${todayISO()}.csv`,
                ["Kode", "Nama Project", "Klien", "Kategori", "Nilai Kontrak", "Progres %", "Status", "Mulai", "Selesai"],
                projs.map(p => [p.project_code, p.project_name, p.client_name, p.category, p.contract_value, p.progress, p.status, p.start_date, p.end_date])
            );
        });
        document.getElementById("expFinCsv")?.addEventListener("click", () => {
            downloadCSV(
                `keuangan-tkn-${todayISO()}.csv`,
                ["Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal", "Metode", "No Referensi"],
                fins.map(f => [f.tx_date, f.tx_type, f.category, f.description, f.amount, f.payment_method, f.reference_no])
            );
        });
    }


    /* ==================================
       10. MODULE 7: PROFIL DIRI
    ================================== */

    async function renderProfile(container, profile, token) {
        renderLoading(container, "Profil Diri");

        const { data, error } = await supabaseClient
            .from("profiles")
            .select("id, full_name, email, phone, position, department, role, is_active, activated_at")
            .eq("id", state.currentUser.id)
            .single();

        if (token !== state.activePageToken) return;
        if (error || !data) {
            renderLoadError(container, "Profil Diri", "Gagal memuat profil akun.");
            return;
        }

        container.innerHTML = `
            <div class="page-heading">
                <h2>Profil Diri</h2>
                <p>Kelola informasi pribadi dan keamanan password akun Anda.</p>
            </div>

            <div class="dashboard-panel">
                <h3>Informasi Akun</h3>
                <div class="kv-grid" style="margin-bottom:20px;">
                    <div class="kv-item"><span>Email Login</span><strong>${escapeHTML(data.email)}</strong></div>
                    <div class="kv-item"><span>Hak Akses</span><strong>${escapeHTML(ROLE_NAMES[data.role] || data.role)}</strong></div>
                    <div class="kv-item"><span>Jabatan</span><strong>${escapeHTML(data.position || "—")}</strong></div>
                    <div class="kv-item"><span>Divisi</span><strong>${escapeHTML(data.department || "—")}</strong></div>
                    <div class="kv-item"><span>Status Akun</span><span class="badge ${data.is_active ? "badge-green" : "badge-red"}">${data.is_active ? "Aktif" : "Nonaktif"}</span></div>
                    <div class="kv-item"><span>Aktif Sejak</span><strong>${formatDateTimeID(data.activated_at)}</strong></div>
                </div>

                <div id="profileNotice" class="hidden"></div>
                <form id="profileUpdateForm">
                    <div class="form-grid">
                        <div class="form-group"><label>Nama Lengkap *</label><input type="text" id="profFullName" value="${escapeHTML(data.full_name || "")}" minlength="2" required></div>
                        <div class="form-group"><label>No. Telepon</label><input type="text" id="profPhone" value="${escapeHTML(data.phone || "")}" placeholder="08xxxxxxxxxx"></div>
                    </div>
                    <button type="submit" class="btn btn-primary" id="saveProfileBtn">Simpan Profil</button>
                </form>
            </div>

            <div class="dashboard-panel">
                <h3>Ubah Password</h3>
                <div id="pwNotice" class="hidden"></div>
                <form id="profilePwForm">
                    <div class="form-grid">
                        <div class="form-group"><label>Password Baru (min. 8 karakter) *</label><input type="password" id="profNewPw" minlength="8" autocomplete="new-password" required></div>
                        <div class="form-group"><label>Konfirmasi Password Baru *</label><input type="password" id="profConfirmPw" minlength="8" autocomplete="new-password" required></div>
                    </div>
                    <button type="submit" class="btn btn-primary" id="savePwBtn">Perbarui Password</button>
                </form>
            </div>
        `;

        document.getElementById("profileUpdateForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("profileNotice", "");
            const fullName = document.getElementById("profFullName").value.trim();
            const phone = document.getElementById("profPhone").value.trim() || null;
            if (fullName.length < 2) {
                showNotice("profileNotice", "Nama lengkap minimal 2 karakter.", "error");
                return;
            }
            setButtonLoading("saveProfileBtn", true, "Menyimpan...", "Simpan Profil");
            const { error: updErr } = await supabaseClient
                .from("profiles")
                .update({ full_name: fullName, phone })
                .eq("id", state.currentUser.id);
            setButtonLoading("saveProfileBtn", false, "Menyimpan...", "Simpan Profil");

            if (updErr) {
                showNotice("profileNotice", "Gagal memperbarui profil: " + updErr.message, "error");
                return;
            }
            state.currentProfile.full_name = fullName;
            document.getElementById("userName").textContent = fullName;
            document.getElementById("userAvatar").textContent = fullName.charAt(0).toUpperCase();
            showNotice("profileNotice", "Profil berhasil diperbarui.", "success");
        });

        document.getElementById("profilePwForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("pwNotice", "");
            const p1 = document.getElementById("profNewPw").value;
            const p2 = document.getElementById("profConfirmPw").value;
            if (p1.length < 8) {
                showNotice("pwNotice", "Password baru minimal 8 karakter.", "error");
                return;
            }
            if (p1 !== p2) {
                showNotice("pwNotice", "Konfirmasi password tidak cocok.", "error");
                return;
            }
            setButtonLoading("savePwBtn", true, "Menyimpan...", "Perbarui Password");
            const { error: pwErr } = await supabaseClient.auth.updateUser({ password: p1 });
            setButtonLoading("savePwBtn", false, "Menyimpan...", "Perbarui Password");

            if (pwErr) {
                showNotice("pwNotice", "Gagal mengubah password: " + translateAuthError(pwErr.message), "error");
                return;
            }
            document.getElementById("profilePwForm").reset();
            showNotice("pwNotice", "Password berhasil diperbarui.", "success");
        });
    }


    /* ==================================
       11. MODULE 8: SETTING AKUN (SUPER ADMIN)
    ================================== */

    async function renderSettings(container, profile, token) {
        if (!isSuperAdmin(profile.role)) {
            renderLoadError(container, "Setting Akun", "Halaman ini khusus Super Admin.");
            return;
        }
        renderLoading(container, "Setting Akun");

        const [dirRes, profRes, auditRes] = await Promise.all([
            supabaseClient.from("v_user_directory").select("*").order("employee_code", { ascending: true, nullsFirst: false }),
            supabaseClient.from("profiles").select("id, employee_id, full_name, email, position, department, role, is_active, activated_at"),
            supabaseClient.from("account_audit_logs").select("*").order("created_at", { ascending: false }).limit(50)
        ]);

        if (token !== state.activePageToken) return;
        if (dirRes.error || profRes.error) {
            renderLoadError(container, "Setting Akun", "Gagal memuat daftar akun.");
            return;
        }

        const dir = dirRes.data || [];
        const allProfiles = profRes.data || [];
        const linkedUserIds = new Set(dir.filter(d => d.user_id).map(d => d.user_id));
        const orphanProfiles = allProfiles.filter(p => !linkedUserIds.has(p.id));
        const audits = (!auditRes.error && Array.isArray(auditRes.data)) ? auditRes.data : [];

        const tab = state.activeSettingsTab;
        const pre = state.prefillAccountData;

        container.innerHTML = `
            <div class="page-heading">
                <h2>Setting Akun</h2>
                <p>Kelola akun pengguna, aktif/nonaktif login, pembuatan akun karyawan, dan log audit.</p>
            </div>

            <div class="tabs-bar">
                <button type="button" class="tab-btn ${tab === "accounts" ? "active" : ""}" data-tab="accounts">Kelola Akun</button>
                <button type="button" class="tab-btn ${tab === "create" ? "active" : ""}" data-tab="create">Buat Akun Baru</button>
                <button type="button" class="tab-btn ${tab === "audit" ? "active" : ""}" data-tab="audit">Log Audit</button>
            </div>

            <div id="settingsNotice" class="hidden"></div>

            <div id="tabAccounts" class="${tab === "accounts" ? "" : "hidden"}">
                ${orphanProfiles.length ? `
                <div class="dashboard-panel">
                    <h3>Akun Belum Tertaut ke Data Manpower</h3>
                    <div class="inline-notice info">Akun di bawah ini dibuat di Authentication sebelum datanya dimasukkan ke Management Manpower.</div>
                    <div class="table-wrapper">
                        <table class="data-table">
                            <thead><tr><th>Nama</th><th>Email</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead>
                            <tbody id="orphanBody">
                                ${orphanProfiles.map(p => {
                                    const isSelf = p.id === state.currentUser.id;
                                    return `<tr>
                                        <td><strong>${escapeHTML(p.full_name)}</strong></td>
                                        <td>${escapeHTML(p.email)}</td>
                                        <td>
                                            <select class="role-select-inline" data-action="orphan-role" data-id="${escapeHTML(p.id)}" ${isSelf ? "disabled" : ""}>
                                                ${renderRoleOptions(p.role)}
                                            </select>
                                        </td>
                                        <td><span class="badge ${p.is_active ? "badge-green" : "badge-red"}">${p.is_active ? "Aktif" : "Nonaktif"}</span></td>
                                        <td>
                                            <button type="button" class="btn btn-sm ${p.is_active ? "btn-danger" : "btn-success"}" data-action="orphan-toggle" data-id="${escapeHTML(p.id)}" data-active="${p.is_active}" ${isSelf ? "disabled" : ""}>
                                                ${p.is_active ? "Nonaktifkan" : "Aktifkan"}
                                            </button>
                                        </td>
                                    </tr>`;
                                }).join("")}
                            </tbody>
                        </table>
                    </div>
                </div>` : ""}

                <div class="dashboard-panel">
                    <h3>Daftar Seluruh Akun &amp; Manpower</h3>
                    <div class="table-wrapper">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Nama / Kode</th>
                                    <th>Email &amp; Jabatan</th>
                                    <th>Role</th>
                                    <th>Status Akun</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody id="accountsTableBody">
                                ${dir.length ? dir.map(r => {
                                    const hasAcc = Boolean(r.user_id);
                                    const isSelf = hasAcc && r.user_id === state.currentUser.id;
                                    const curRole = r.active_role || r.assigned_role;
                                    let badge = `<span class="badge badge-gray">Belum Punya Akun</span>`;
                                    if (r.account_status === "aktif") badge = `<span class="badge badge-green">Aktif</span>`;
                                    else if (r.account_status === "nonaktif") badge = `<span class="badge badge-red">Nonaktif</span>`;

                                    return `<tr>
                                        <td><strong>${escapeHTML(r.full_name)}</strong><span class="cell-sub">${escapeHTML(r.employee_code || "Tanpa kode")} · ${escapeHTML(r.employment_status)}</span></td>
                                        <td>${escapeHTML(r.email)}<span class="cell-sub">${escapeHTML(r.position || "—")} · ${escapeHTML(r.department || "—")}</span></td>
                                        <td>
                                            ${hasAcc
                                                ? `<select class="role-select-inline" data-action="change-role" data-emp-id="${escapeHTML(r.employee_id)}" ${isSelf ? "disabled" : ""}>${renderRoleOptions(curRole)}</select>`
                                                : `<span class="badge badge-blue">${escapeHTML(ROLE_NAMES[curRole] || curRole)}</span>`}
                                        </td>
                                        <td>${badge}</td>
                                        <td>
                                            <div class="cell-actions">
                                                ${hasAcc
                                                    ? `<button type="button" class="btn btn-sm ${r.account_is_active ? "btn-danger" : "btn-success"}" data-action="toggle-active" data-user-id="${escapeHTML(r.user_id)}" data-emp-status="${escapeHTML(r.employment_status)}" data-active="${r.account_is_active}" ${isSelf ? "disabled" : ""}>${r.account_is_active ? "Nonaktifkan" : "Aktifkan"}</button>`
                                                    : `<button type="button" class="btn btn-primary btn-sm" data-action="prefill-create" data-emp-id="${escapeHTML(r.employee_id)}" ${r.employment_status !== "aktif" ? "disabled" : ""}>Buatkan Akun</button>`}
                                            </div>
                                        </td>
                                    </tr>`;
                                }).join("") : `<tr><td colspan="5" class="empty-state">Belum ada data pengguna.</td></tr>`}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <div id="tabCreate" class="${tab === "create" ? "" : "hidden"}">
                <div class="dashboard-panel">
                    <h3>Buat Akun Login Baru</h3>
                    <p class="login-description" style="margin-bottom:16px;">
                        Membuat akun langsung melalui Edge Function <strong>${escapeHTML(CREATE_ACCOUNT_FUNCTION)}</strong>. Data otomatis masuk ke <em>Management Manpower</em> dan <em>profiles</em> tanpa mengeluarkan sesi Super Admin.
                    </p>
                    <form id="createAccountForm">
                        <div class="form-grid">
                            <div class="form-group"><label>Nama Lengkap *</label><input type="text" id="caName" value="${escapeHTML(pre?.full_name || "")}" minlength="2" required></div>
                            <div class="form-group"><label>Email Perusahaan *</label><input type="email" id="caEmail" value="${escapeHTML(pre?.email || "")}" required></div>
                            <div class="form-group"><label>Kode Pegawai</label><input type="text" id="caCode" value="${escapeHTML(pre?.employee_code || "")}" placeholder="Contoh: TKN-005"></div>
                            <div class="form-group"><label>No. Telepon</label><input type="text" id="caPhone" value="${escapeHTML(pre?.phone || "")}" placeholder="08xxxxxxxxxx"></div>
                            <div class="form-group"><label>Jabatan</label><input type="text" id="caPosition" value="${escapeHTML(pre?.position || "Staf")}"></div>
                            <div class="form-group"><label>Divisi</label><input type="text" id="caDepartment" value="${escapeHTML(pre?.department || "Operasional")}"></div>
                            <div class="form-group"><label>Hak Akses (Role) *</label><select id="caRole">${renderRoleOptions(pre?.assigned_role || "karyawan")}</select></div>
                            <div class="form-group">
                                <label>Password Awal (min. 8 karakter) *</label>
                                <div class="inline-input-group">
                                    <input type="text" id="caPassword" minlength="8" placeholder="Minimal 8 karakter" required>
                                    <button type="button" class="btn btn-secondary" id="genPwBtn">Acak</button>
                                </div>
                            </div>
                        </div>
                        <div class="form-actions">
                            <button type="submit" class="btn btn-primary" id="submitCreateAccBtn">Buat Akun Sekarang</button>
                            <button type="button" class="btn btn-secondary" id="resetCreateAccBtn">Reset Form</button>
                        </div>
                    </form>
                    <div id="createdCredsBox" class="hidden"></div>
                </div>
            </div>

            <div id="tabAudit" class="${tab === "audit" ? "" : "hidden"}">
                <div class="dashboard-panel">
                    <h3>Riwayat Perubahan Akun (50 Terakhir)</h3>
                    <div class="table-wrapper">
                        <table class="data-table">
                            <thead><tr><th>Waktu</th><th>Aksi</th><th>Email Target</th><th>Detail Perubahan</th></tr></thead>
                            <tbody>
                                ${audits.length ? audits.map(a => `<tr>
                                    <td style="white-space:nowrap;">${formatDateTimeID(a.created_at)}</td>
                                    <td><span class="badge badge-blue">${escapeHTML(AUDIT_ACTION_LABELS[a.action] || a.action)}</span></td>
                                    <td>${escapeHTML(a.target_email || "—")}</td>
                                    <td><span class="cell-sub">${a.old_data ? "Dari: " + escapeHTML(JSON.stringify(a.old_data)) + " → " : ""}Baru: ${escapeHTML(JSON.stringify(a.new_data || {}))}</span></td>
                                </tr>`).join("") : `<tr><td colspan="4" class="empty-state">Belum ada log perubahan akun.</td></tr>`}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        // Tab Switching
        container.querySelectorAll(".tab-btn[data-tab]").forEach(btn => {
            btn.addEventListener("click", () => {
                state.activeSettingsTab = btn.dataset.tab;
                if (btn.dataset.tab !== "create") state.prefillAccountData = null;
                renderSettings(container, profile, token);
            });
        });

        // Orphan Profile Actions
        document.getElementById("orphanBody")?.addEventListener("change", async e => {
            const sel = e.target.closest('select[data-action="orphan-role"]');
            if (!sel) return;
            const { error: uErr } = await supabaseClient.from("profiles").update({ role: sel.value }).eq("id", sel.dataset.id);
            if (uErr) {
                showNotice("settingsNotice", "Gagal mengubah role: " + uErr.message, "error");
                return;
            }
            await renderSettings(container, profile, token);
            showNotice("settingsNotice", "Role akun berhasil diperbarui.", "success");
        });

        document.getElementById("orphanBody")?.addEventListener("click", async e => {
            const btn = e.target.closest('button[data-action="orphan-toggle"]');
            if (!btn) return;
            const next = btn.dataset.active !== "true";
            const { error: uErr } = await supabaseClient.from("profiles").update({ is_active: next }).eq("id", btn.dataset.id);
            if (uErr) {
                showNotice("settingsNotice", "Gagal mengubah status akun: " + uErr.message, "error");
                return;
            }
            await renderSettings(container, profile, token);
            showNotice("settingsNotice", `Akun berhasil ${next ? "diaktifkan" : "dinonaktifkan"}.`, "success");
        });

        // Linked Accounts Actions
        const accBody = document.getElementById("accountsTableBody");
        accBody?.addEventListener("change", async e => {
            const sel = e.target.closest('select[data-action="change-role"]');
            if (!sel) return;
            const { error: uErr } = await supabaseClient
                .from("employees")
                .update({ assigned_role: sel.value })
                .eq("id", sel.dataset.empId);
            if (uErr) {
                showNotice("settingsNotice", "Gagal mengubah role: " + uErr.message, "error");
                return;
            }
            await renderSettings(container, profile, token);
            showNotice("settingsNotice", "Role berhasil diubah dan disinkronkan.", "success");
        });

        accBody?.addEventListener("click", async e => {
            const btn = e.target.closest("button[data-action]");
            if (!btn) return;

            if (btn.dataset.action === "prefill-create") {
                const emp = dir.find(d => d.employee_id === btn.dataset.empId);
                if (!emp) return;
                state.prefillAccountData = emp;
                state.activeSettingsTab = "create";
                await renderSettings(container, profile, token);
                return;
            }

            if (btn.dataset.action === "toggle-active") {
                const nextActive = btn.dataset.active !== "true";
                const empStatus = btn.dataset.empStatus;
                if (nextActive && (empStatus === "nonaktif" || empStatus === "resign")) {
                    showNotice("settingsNotice", "Status kepegawaian orang ini masih nonaktif/resign. Ubah dulu statusnya di Management Manpower menjadi Aktif.", "error");
                    return;
                }
                const { error: uErr } = await supabaseClient
                    .from("profiles")
                    .update({ is_active: nextActive })
                    .eq("id", btn.dataset.userId);
                if (uErr) {
                    showNotice("settingsNotice", "Gagal mengubah status akun: " + uErr.message, "error");
                    return;
                }
                await renderSettings(container, profile, token);
                showNotice("settingsNotice", `Akun berhasil ${nextActive ? "diaktifkan" : "dinonaktifkan"}.`, "success");
            }
        });

        // Create Account Form (via Edge Function)
        document.getElementById("genPwBtn")?.addEventListener("click", () => {
            document.getElementById("caPassword").value = generateTempPassword(12);
        });

        document.getElementById("resetCreateAccBtn")?.addEventListener("click", () => {
            state.prefillAccountData = null;
            document.getElementById("createAccountForm")?.reset();
            const box = document.getElementById("createdCredsBox");
            if (box) box.className = "hidden";
        });

        document.getElementById("createAccountForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            showNotice("settingsNotice", "");
            const box = document.getElementById("createdCredsBox");
            if (box) box.className = "hidden";

            const payload = {
                full_name: document.getElementById("caName").value.trim(),
                email: document.getElementById("caEmail").value.trim().toLowerCase(),
                employee_code: document.getElementById("caCode").value.trim().toUpperCase(),
                phone: document.getElementById("caPhone").value.trim(),
                position: document.getElementById("caPosition").value.trim(),
                department: document.getElementById("caDepartment").value.trim(),
                role: document.getElementById("caRole").value,
                password: document.getElementById("caPassword").value
            };

            if (payload.password.length < 8) {
                showNotice("settingsNotice", "Password awal minimal 8 karakter.", "error");
                return;
            }

            setButtonLoading("submitCreateAccBtn", true, "Membuat Akun...", "Buat Akun Sekarang");
            try {
                const { data: sessionData } = await supabaseClient.auth.getSession();
                const accessToken = sessionData?.session?.access_token;
                if (!accessToken) throw new Error("Sesi login tidak ditemukan. Silakan login ulang.");

                const { data, error } = await supabaseClient.functions.invoke(CREATE_ACCOUNT_FUNCTION, {
                    body: payload,
                    headers: { Authorization: `Bearer ${accessToken}` }
                });

                if (error) {
                    let detail = error.message || "Gagal memanggil Edge Function.";
                    if (error.context && typeof error.context.json === "function") {
                        try {
                            const errBody = await error.context.json();
                            if (errBody?.error) detail = errBody.error;
                        } catch {}
                    } else if (detail.toLowerCase().includes("failed to send a request")) {
                        detail = `Edge Function "${CREATE_ACCOUNT_FUNCTION}" belum di-deploy atau tidak dapat diakses. Pastikan fungsi sudah aktif di Supabase Dashboard.`;
                    }
                    throw new Error(detail);
                }

                if (data?.error) throw new Error(data.error);

                state.prefillAccountData = null;
                document.getElementById("createAccountForm").reset();
                showNotice("settingsNotice", `Akun "${payload.full_name}" berhasil dibuat dan langsung aktif!`, "success");

                if (box) {
                    const copyText = `Akun Corporate Management System PT Trimadara Karya Nusantara\nNama: ${payload.full_name}\nEmail: ${payload.email}\nPassword Sementara: ${payload.password}\nRole: ${ROLE_NAMES[payload.role] || payload.role}\nHarap segera ganti password setelah login melalui menu Profil Diri.`;
                    box.className = "credentials-box";
                    box.innerHTML = `
                        <strong>Kredensial Akun Baru (Salin &amp; kirim secara privat ke karyawan):</strong><br>
                        Nama: <strong>${escapeHTML(payload.full_name)}</strong><br>
                        Email: <code>${escapeHTML(payload.email)}</code><br>
                        Password Awal: <code>${escapeHTML(payload.password)}</code><br>
                        Role: <strong>${escapeHTML(ROLE_NAMES[payload.role] || payload.role)}</strong>
                        <div class="form-actions" style="margin-top:10px;">
                            <button type="button" class="btn btn-secondary btn-sm" id="copyCredsBtn">Salin Kredensial</button>
                        </div>
                    `;
                    document.getElementById("copyCredsBtn")?.addEventListener("click", async () => {
                        try {
                            await navigator.clipboard.writeText(copyText);
                            document.getElementById("copyCredsBtn").textContent = "Tersalin!";
                        } catch {
                            showNotice("settingsNotice", "Browser membatasi salin otomatis. Salin teks kredensial secara manual.", "info");
                        }
                    });
                }
            } catch (err) {
                showNotice("settingsNotice", "Gagal membuat akun: " + (err?.message || "Kesalahan tidak diketahui."), "error");
            } finally {
                setButtonLoading("submitCreateAccBtn", false, "Membuat Akun...", "Buat Akun Sekarang");
            }
        });
    }


    /* ==================================
       12. NAVIGATION & SIDEBAR
    ================================== */

    function canAccessPage(page, role) {
        if (!Object.hasOwn(PAGE_NAMES, page)) return false;
        if (page === "settings" && !isSuperAdmin(role)) return false;
        if ((page === "reports" || page === "finance") && !isManagementRole(role)) return false;
        return true;
    }

    function openPage(page) {
        const pageContent = document.getElementById("pageContent");
        const navbarTitle = document.getElementById("navbarTitle");
        if (!state.currentProfile || !pageContent) return;
        if (!canAccessPage(page, state.currentProfile.role)) return;

        document.querySelectorAll(".menu-item").forEach(button => {
            button.classList.toggle("active", button.dataset.page === page);
        });
        if (navbarTitle) navbarTitle.textContent = PAGE_NAMES[page] || "Dashboard";

        state.activePageToken += 1;
        const token = state.activePageToken;
        const profile = state.currentProfile;

        switch (page) {
            case "dashboard": renderDashboard(pageContent, profile, token); break;
            case "company":   renderCompanyProfile(pageContent, profile, token); break;
            case "manpower":  renderManpower(pageContent, profile, token); break;
            case "project":   renderProjects(pageContent, profile, token); break;
            case "finance":   renderFinance(pageContent, profile, token); break;
            case "reports":   renderReports(pageContent, profile, token); break;
            case "profile":   renderProfile(pageContent, profile, token); break;
            case "settings":  renderSettings(pageContent, profile, token); break;
        }
    }

    function showApplication() {
        const profile = state.currentProfile;
        if (!profile) return;

        resetAllPasswordVisibility();
        document.getElementById("loginPage")?.classList.add("hidden");
        document.getElementById("appPage")?.classList.remove("hidden");

        const name = getDisplayName(profile);
        document.getElementById("userName").textContent = name;
        document.getElementById("userRole").textContent = ROLE_NAMES[profile.role] || "Pengguna";
        document.getElementById("userAvatar").textContent = name.charAt(0).toUpperCase();

        document.getElementById("settingsMenu")?.classList.toggle("hidden", !isSuperAdmin(profile.role));
        document.getElementById("reportsMenu")?.classList.toggle("hidden", !isManagementRole(profile.role));
        document.querySelector('.menu-item[data-page="finance"]')?.classList.toggle("hidden", !isManagementRole(profile.role));

        openPage("dashboard");
    }

    function toggleSidebar() {
        const sidebar = document.getElementById("sidebar");
        const mainArea = document.getElementById("mainArea");
        if (!sidebar || !mainArea) return;
        if (window.innerWidth <= 650) {
            sidebar.classList.toggle("mobile-open");
        } else {
            sidebar.classList.toggle("collapsed");
            mainArea.classList.toggle("expanded");
        }
    }

    function handleResize() {
        if (window.innerWidth > 650) {
            document.getElementById("sidebar")?.classList.remove("mobile-open");
        }
    }

    function bindNavigationEvents() {
        document.querySelectorAll(".menu-item").forEach(button => {
            button.addEventListener("click", function () {
                openPage(this.dataset.page);
                document.getElementById("sidebar")?.classList.remove("mobile-open");
            });
        });
        document.getElementById("toggleSidebar")?.addEventListener("click", toggleSidebar);
        window.addEventListener("resize", handleResize);
    }


    /* ==================================
       13. AUTHENTICATION & SESSION
    ================================== */

    function getClientUnavailableMessage() {
        if (!supabaseSdkAvailable) return "Library Supabase gagal dimuat. Periksa koneksi internet Anda.";
        if (!supabaseConfigured) return "Supabase belum dikonfigurasi. Isi Project URL dan Publishable Key di script.js.";
        return "Koneksi ke layanan autentikasi belum tersedia.";
    }

    function parseUrlAuthState() {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const searchParams = new URLSearchParams(window.location.search);
        return {
            type: hashParams.get("type") || searchParams.get("type") || "",
            error: hashParams.get("error") || searchParams.get("error") || "",
            errorCode: hashParams.get("error_code") || searchParams.get("error_code") || "",
            errorDescription: hashParams.get("error_description") || searchParams.get("error_description") || ""
        };
    }

    async function loadUserProfile(user) {
        if (!supabaseClient) throw new Error(getClientUnavailableMessage());
        if (!user?.id) throw new Error("Data pengguna tidak valid.");

        const { data, error } = await supabaseClient
            .from("profiles")
            .select("id, full_name, role, is_active")
            .eq("id", user.id)
            .single();

        if (error || !data) throw new Error("Profil pengguna tidak ditemukan. Hubungi Super Admin.");
        if (data.is_active !== true) throw new Error("Akun Anda tidak aktif. Hubungi Super Admin.");
        if (!Object.hasOwn(ROLE_NAMES, data.role)) throw new Error("Jenis akun tidak dikenali. Hubungi Super Admin.");

        state.currentUser = user;
        state.currentProfile = data;
        clearPendingLoginMessage();
        showApplication();
    }

    async function handleLogin(event) {
        event.preventDefault();
        if (!supabaseClient) {
            setLoginMessage(getClientUnavailableMessage(), "error");
            return;
        }
        const email = document.getElementById("email")?.value.trim() || "";
        const password = document.getElementById("password")?.value || "";
        const rememberMe = Boolean(document.getElementById("rememberMe")?.checked);

        clearPendingLoginMessage();
        state.isHandlingLogin = true;
        state.sessionStorageMode = rememberMe ? "local" : "session";
        setLoginMessage("");
        setButtonLoading("loginButton", true, "Memproses...", "Login ke Sistem");

        let signedInSuccessfully = false;
        try {
            const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
            if (error) throw error;
            if (!data?.user) throw new Error("Data pengguna tidak diterima dari server.");
            signedInSuccessfully = true;
            await loadUserProfile(data.user);
            setRememberPreference(rememberMe, email);
        } catch (error) {
            const errorMsg = "Login gagal: " + translateAuthError(error?.message);
            setPendingLoginMessage(errorMsg, "error");
            if (signedInSuccessfully) {
                try { await supabaseClient.auth.signOut(); } catch {}
                resetApplication(true);
            } else {
                setLoginMessage(errorMsg, "error");
            }
        } finally {
            state.isHandlingLogin = false;
            state.sessionStorageMode = null;
            setButtonLoading("loginButton", false, "Memproses...", "Login ke Sistem");
        }
    }

    async function handleForgotPassword(event) {
        event.preventDefault();
        if (!supabaseClient) {
            setElementMessage("forgotMessage", getClientUnavailableMessage(), "error");
            return;
        }
        const email = document.getElementById("resetEmail")?.value.trim() || "";
        if (!email) {
            setElementMessage("forgotMessage", "Masukkan email perusahaan Anda.", "error");
            return;
        }
        if (window.location.protocol !== "http:" && window.location.protocol !== "https:") {
            setElementMessage("forgotMessage", "Fitur reset password memerlukan akses via HTTPS atau server lokal.", "error");
            return;
        }

        setElementMessage("forgotMessage", "");
        setButtonLoading("sendResetButton", true, "Mengirim...", "Kirim Link Reset");
        try {
            const redirectTo = window.location.origin + window.location.pathname;
            const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo });
            if (error) throw error;
            setElementMessage("forgotMessage", "Jika email terdaftar, tautan reset password telah dikirim. Periksa inbox atau folder spam.", "success");
        } catch (error) {
            setElementMessage("forgotMessage", "Gagal mengirim tautan reset: " + translateAuthError(error?.message), "error");
        } finally {
            setButtonLoading("sendResetButton", false, "Mengirim...", "Kirim Link Reset");
        }
    }

    async function handlePasswordRecoverySubmit(event) {
        event.preventDefault();
        if (!supabaseClient) {
            setElementMessage("recoveryMessage", getClientUnavailableMessage(), "error");
            return;
        }
        const newPassword = document.getElementById("newPassword")?.value || "";
        const confirmPassword = document.getElementById("confirmPassword")?.value || "";
        if (newPassword.length < 8) {
            setElementMessage("recoveryMessage", "Password baru minimal 8 karakter.", "error");
            return;
        }
        if (newPassword !== confirmPassword) {
            setElementMessage("recoveryMessage", "Konfirmasi password tidak cocok.", "error");
            return;
        }

        setElementMessage("recoveryMessage", "");
        setButtonLoading("updatePasswordButton", true, "Menyimpan...", "Simpan Password Baru");
        try {
            const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
            if (error) throw error;
            state.isPasswordRecovery = false;
            clearAuthUrlParams();
            setPendingLoginMessage("Password berhasil diperbarui. Silakan login dengan password baru Anda.", "success");
            try { await supabaseClient.auth.signOut(); } catch {}
            resetApplication(true);
        } catch (error) {
            setElementMessage("recoveryMessage", "Gagal menyimpan password baru: " + translateAuthError(error?.message), "error");
        } finally {
            setButtonLoading("updatePasswordButton", false, "Menyimpan...", "Simpan Password Baru");
        }
    }

    async function handleCancelRecovery() {
        state.isPasswordRecovery = false;
        clearAuthUrlParams();
        clearPendingLoginMessage();
        if (supabaseClient) {
            try { await supabaseClient.auth.signOut(); } catch {}
        }
        resetApplication(false);
    }

    async function handleLogout() {
        const logoutButton = document.getElementById("logoutButton");
        clearPendingLoginMessage();
        state.isPasswordRecovery = false;
        if (!supabaseClient) { resetApplication(false); return; }
        if (logoutButton) logoutButton.disabled = true;
        try {
            const { error } = await supabaseClient.auth.signOut();
            if (error) throw error;
        } catch (error) {
            alert("Logout gagal: " + translateAuthError(error?.message));
        } finally {
            if (logoutButton) logoutButton.disabled = false;
        }
    }

    async function initializeAuth() {
        applyRememberedEmail();
        if (!supabaseClient) return;

        const urlAuth = parseUrlAuthState();
        if (urlAuth.error || urlAuth.errorCode) {
            clearAuthUrlParams();
            const isExpired = urlAuth.errorCode === "otp_expired" || urlAuth.errorDescription.toLowerCase().includes("expired");
            setLoginMessage(
                isExpired
                    ? "Tautan reset password sudah kedaluwarsa atau sudah digunakan. Silakan minta ulang."
                    : "Tautan autentikasi tidak valid. Silakan coba kembali.",
                "error"
            );
        }

        if (urlAuth.type === "recovery") {
            state.isPasswordRecovery = true;
            showAuthView("recovery");
        }

        supabaseClient.auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY") {
                state.isPasswordRecovery = true;
                document.getElementById("appPage")?.classList.add("hidden");
                document.getElementById("loginPage")?.classList.remove("hidden");
                showAuthView("recovery");
                setElementMessage("recoveryMessage", "Tautan verifikasi valid. Silakan buat password baru Anda.", "info");
                return;
            }
            if (event === "SIGNED_OUT") {
                resetApplication(Boolean(state.pendingLoginMessage.text));
                return;
            }
            if (event === "SIGNED_IN" && session?.user) {
                if (state.isPasswordRecovery || state.isHandlingLogin || (state.currentUser && state.currentUser.id === session.user.id)) return;
                setTimeout(() => {
                    loadUserProfile(session.user).catch(async err => {
                        setPendingLoginMessage(err?.message || "Gagal memuat profil pengguna.", "error");
                        try { await supabaseClient.auth.signOut(); } catch {}
                        resetApplication(true);
                    });
                }, 0);
            }
        });

        try {
            const { data, error } = await supabaseClient.auth.getSession();
            if (error) throw error;
            if (state.isPasswordRecovery) {
                if (!data?.session) {
                    state.isPasswordRecovery = false;
                    clearAuthUrlParams();
                    showAuthView("login");
                    setLoginMessage("Sesi reset password kedaluwarsa. Silakan kirim ulang tautan reset.", "error");
                }
                return;
            }
            if (data?.session?.user) {
                try {
                    await loadUserProfile(data.session.user);
                } catch (profileError) {
                    setPendingLoginMessage(profileError?.message || "Gagal memuat profil pengguna.", "error");
                    try { await supabaseClient.auth.signOut(); } catch {}
                    resetApplication(true);
                }
            }
        } catch (sessionError) {
            setLoginMessage("Gagal memeriksa sesi login: " + translateAuthError(sessionError?.message), "error");
        }
    }

    function bindPasswordToggles() {
        PASSWORD_TOGGLE_CONFIG.forEach(({ buttonId, inputId, label }) => {
            const button = document.getElementById(buttonId);
            const input = document.getElementById(inputId);
            if (!button || !input) return;
            button.addEventListener("click", () => {
                applyPasswordToggleUI(button, input, label, input.type === "password");
                input.focus();
            });
        });
    }

    function bindAuthEvents() {
        bindPasswordToggles();
        document.getElementById("loginForm")?.addEventListener("submit", handleLogin);
        document.getElementById("forgotPasswordForm")?.addEventListener("submit", handleForgotPassword);
        document.getElementById("recoveryForm")?.addEventListener("submit", handlePasswordRecoverySubmit);
        document.getElementById("logoutButton")?.addEventListener("click", handleLogout);
        document.getElementById("rememberMe")?.addEventListener("change", function () {
            if (!this.checked) setRememberPreference(false, "");
        });
        document.getElementById("forgotPasswordLink")?.addEventListener("click", () => {
            const currentEmail = document.getElementById("email")?.value.trim() || "";
            const resetEmailInput = document.getElementById("resetEmail");
            if (resetEmailInput && currentEmail) resetEmailInput.value = currentEmail;
            setElementMessage("forgotMessage", "");
            setLoginMessage("");
            showAuthView("forgot");
            resetEmailInput?.focus();
        });
        document.getElementById("backToLoginFromForgot")?.addEventListener("click", () => {
            setElementMessage("forgotMessage", "");
            showAuthView("login");
            document.getElementById("email")?.focus();
        });
        document.getElementById("cancelRecoveryButton")?.addEventListener("click", handleCancelRecovery);
    }

    function bootstrap() {
        bindNavigationEvents();
        bindAuthEvents();
        initializeAuth();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bootstrap);
    } else {
        bootstrap();
    }
})();
