/* ==================================
   PT Trimadara Karya Nusantara
   Corporate Management System
================================== */

(function () {
    "use strict";

    /* ==================================
       1. SUPABASE & APPLICATION CONFIG
    ================================== */

    // PENTING: Gunakan Project URL dasar (tanpa /rest/v1/)
    const SUPABASE_URL = "https://bdprhmhyepzilrytnvjp.supabase.co";
    const SUPABASE_ANON_KEY = "sb_publishable_EZuEUGMFF4FwVoUXl_Qf7A_ddJMfB8o";

    const REMEMBER_FLAG_KEY = "tkn_remember_me";
    const REMEMBER_EMAIL_KEY = "tkn_remembered_email";

    function normalizeSupabaseUrl(url) {
        const trimmed = String(url || "").trim();
        if (!trimmed || trimmed.includes("MASUKKAN_")) return "";

        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== "https:") return "";
            // Ambil origin saja agar aman meski tidak sengaja menempel path seperti /rest/v1/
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
        sessionStorageMode: null
    };

    // Penyimpanan sesi adaptif:
    // - "Ingat saya" aktif    -> localStorage (sesi bertahan setelah browser ditutup)
    // - "Ingat saya" nonaktif -> sessionStorage (sesi berakhir saat tab/browser ditutup)
    function safeStorageGet(storage, key) {
        try {
            return storage.getItem(key);
        } catch {
            return null;
        }
    }

    function safeStorageSet(storage, key, value) {
        try {
            storage.setItem(key, value);
        } catch {
            // Abaikan error penyimpanan jika browser membatasi storage.
        }
    }

    function safeStorageRemove(storage, key) {
        try {
            storage.removeItem(key);
        } catch {
            // Abaikan error penyimpanan jika browser membatasi storage.
        }
    }

    function getRememberPreference() {
        return safeStorageGet(localStorage, REMEMBER_FLAG_KEY) === "true";
    }

    function setRememberPreference(remember, email) {
        if (remember) {
            safeStorageSet(localStorage, REMEMBER_FLAG_KEY, "true");
            if (email) {
                safeStorageSet(localStorage, REMEMBER_EMAIL_KEY, email);
            }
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
            const mode =
                state.sessionStorageMode ||
                (getRememberPreference() ? "local" : "session");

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

    // Gunakan nama supabaseClient agar tidak menutupi global window.supabase dari CDN.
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

    const MODULE_DESCRIPTIONS = {
        company:
            "Pengelolaan identitas perusahaan, informasi legalitas, visi misi, struktur organisasi, dan dokumen perusahaan.",
        manpower:
            "Pengelolaan data karyawan, jabatan, divisi, status kepegawaian, dan administrasi sumber daya manusia.",
        project:
            "Pengelolaan proyek perusahaan, mitra bisnis, nilai kontrak, progres pekerjaan, dan dokumentasi proyek.",
        finance:
            "Pengelolaan uang masuk, uang keluar, saldo kas, dan laporan cashflow perusahaan.",
        reports:
            "Penyajian rekap laporan perusahaan berdasarkan data proyek, karyawan, dan keuangan.",
        profile:
            "Informasi akun pribadi, identitas pengguna, dan pengaturan profil.",
        settings:
            "Pengelolaan akun pengguna, jenis akun, status akun, dan konfigurasi permission."
    };

    const PASSWORD_TOGGLE_CONFIG = [
        { buttonId: "togglePassword", inputId: "password", label: "password" },
        { buttonId: "toggleNewPassword", inputId: "newPassword", label: "password baru" },
        { buttonId: "toggleConfirmPassword", inputId: "confirmPassword", label: "konfirmasi password" }
    ];


    /* ==================================
       2. UTILITY & UI STATE HELPERS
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

    function getDisplayName(profile) {
        return (profile?.full_name || "Pengguna").trim() || "Pengguna";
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

        if (lower.includes("invalid login credentials")) {
            return "Email atau password yang Anda masukkan salah.";
        }
        if (lower.includes("email not confirmed")) {
            return "Email akun belum dikonfirmasi. Hubungi Super Admin.";
        }
        if (lower.includes("invalid api key")) {
            return "Publishable Key Supabase tidak valid. Periksa konfigurasi di script.js.";
        }
        if (lower.includes("rate limit") || lower.includes("too many requests")) {
            return "Terlalu banyak percobaan. Silakan tunggu beberapa saat lalu coba lagi.";
        }
        if (lower.includes("new password should be different")) {
            return "Password baru harus berbeda dari password sebelumnya.";
        }
        if (lower.includes("password should be at least")) {
            return "Password terlalu pendek. Gunakan minimal 8 karakter.";
        }
        if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
            return "Gagal terhubung ke server Supabase. Periksa koneksi internet dan Project URL.";
        }

        return msg || "Terjadi kesalahan.";
    }

    function applyPasswordToggleUI(button, input, label, show) {
        if (!button || !input) return;

        input.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", show ? "true" : "false");

        const actionLabel = show ? `Sembunyikan ${label}` : `Tampilkan ${label}`;
        button.setAttribute("aria-label", actionLabel);
        button.setAttribute("title", actionLabel);

        const eyeIcon = button.querySelector(".icon-eye");
        const eyeOffIcon = button.querySelector(".icon-eye-off");
        eyeIcon?.classList.toggle("hidden", show);
        eyeOffIcon?.classList.toggle("hidden", !show);
    }

    function resetAllPasswordVisibility() {
        PASSWORD_TOGGLE_CONFIG.forEach(({ buttonId, inputId, label }) => {
            const button = document.getElementById(buttonId);
            const input = document.getElementById(inputId);
            applyPasswordToggleUI(button, input, label, false);
        });
    }

    function applyRememberedEmail() {
        const emailInput = document.getElementById("email");
        const rememberCheckbox = document.getElementById("rememberMe");
        if (!emailInput || !rememberCheckbox) return;

        const isRemembered = getRememberPreference();
        const savedEmail = safeStorageGet(localStorage, REMEMBER_EMAIL_KEY) || "";

        rememberCheckbox.checked = isRemembered;
        if (isRemembered && savedEmail) {
            emailInput.value = savedEmail;
        }
    }

    function showAuthView(view) {
        const loginView = document.getElementById("loginView");
        const forgotView = document.getElementById("forgotPasswordView");
        const recoveryView = document.getElementById("recoveryView");

        loginView?.classList.toggle("hidden", view !== "login");
        forgotView?.classList.toggle("hidden", view !== "forgot");
        recoveryView?.classList.toggle("hidden", view !== "recovery");

        resetAllPasswordVisibility();
    }

    function clearAuthUrlParams() {
        if (typeof window.history?.replaceState !== "function") return;
        const cleanUrl = window.location.pathname;
        window.history.replaceState(null, document.title, cleanUrl);
    }

    function resetApplication(preserveMessage = false) {
        state.currentUser = null;
        state.currentProfile = null;
        state.sessionStorageMode = null;

        const appPage = document.getElementById("appPage");
        const loginPage = document.getElementById("loginPage");
        const loginForm = document.getElementById("loginForm");
        const forgotForm = document.getElementById("forgotPasswordForm");
        const recoveryForm = document.getElementById("recoveryForm");
        const sidebar = document.getElementById("sidebar");
        const mainArea = document.getElementById("mainArea");
        const pageContent = document.getElementById("pageContent");
        const navbarTitle = document.getElementById("navbarTitle");
        const userName = document.getElementById("userName");
        const userRole = document.getElementById("userRole");
        const userAvatar = document.getElementById("userAvatar");
        const settingsMenu = document.getElementById("settingsMenu");
        const reportsMenu = document.getElementById("reportsMenu");

        appPage?.classList.add("hidden");
        loginPage?.classList.remove("hidden");

        loginForm?.reset();
        forgotForm?.reset();
        recoveryForm?.reset();
        resetAllPasswordVisibility();
        applyRememberedEmail();

        sidebar?.classList.remove("mobile-open", "collapsed");
        mainArea?.classList.remove("expanded");

        // Bersihkan konten dan informasi pengguna agar tidak tersisa di DOM setelah logout.
        if (pageContent) pageContent.innerHTML = "";
        if (navbarTitle) navbarTitle.textContent = "Dashboard";
        if (userName) userName.textContent = "Pengguna";
        if (userRole) userRole.textContent = "Karyawan";
        if (userAvatar) userAvatar.textContent = "T";
        settingsMenu?.classList.add("hidden");
        reportsMenu?.classList.add("hidden");

        document.querySelectorAll(".menu-item").forEach(button => {
            button.classList.toggle("active", button.dataset.page === "dashboard");
        });

        setElementMessage("forgotMessage", "");
        setElementMessage("recoveryMessage", "");
        setButtonLoading("loginButton", false, "Memproses...", "Login ke Sistem");
        setButtonLoading("sendResetButton", false, "Mengirim...", "Kirim Link Reset");
        setButtonLoading("updatePasswordButton", false, "Menyimpan...", "Simpan Password Baru");

        if (state.isPasswordRecovery) {
            showAuthView("recovery");
        } else {
            showAuthView("login");
        }

        if (preserveMessage && state.pendingLoginMessage.text) {
            setLoginMessage(
                state.pendingLoginMessage.text,
                state.pendingLoginMessage.type
            );
        } else {
            clearPendingLoginMessage();
            setLoginMessage("");
        }
    }


    /* ==================================
       3. PAGE RENDERERS
    ================================== */

    function renderDashboard(container, profile) {
        const name = escapeHTML(getDisplayName(profile));
        const roleLabel = escapeHTML(ROLE_NAMES[profile.role] || "Pengguna");

        container.innerHTML = `
            <div class="page-heading">
                <h2>Dashboard</h2>
                <p>Ringkasan informasi dan aktivitas perusahaan.</p>
            </div>

            <div class="welcome-card">
                <h2>Selamat Datang, ${name}!</h2>
                <p>
                    Anda telah berhasil masuk ke Corporate
                    Management System PT Trimadara Karya Nusantara.
                    <br>
                    Selamat bekerja dan berkontribusi untuk perusahaan.
                </p>
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <span>Total Karyawan</span>
                    <strong>—</strong>
                    <div class="stat-note">Menunggu integrasi database</div>
                </div>

                <div class="stat-card">
                    <span>Total Project</span>
                    <strong>—</strong>
                    <div class="stat-note">Menunggu integrasi database</div>
                </div>

                <div class="stat-card">
                    <span>Total Pemasukan</span>
                    <strong>—</strong>
                    <div class="stat-note">Menunggu integrasi database</div>
                </div>

                <div class="stat-card">
                    <span>Total Pengeluaran</span>
                    <strong>—</strong>
                    <div class="stat-note">Menunggu integrasi database</div>
                </div>
            </div>

            <div class="dashboard-panel">
                <h3>Aktivitas Perusahaan</h3>
                <div class="empty-state">
                    Data aktivitas belum tersedia.
                    <br>
                    Bagian ini akan terhubung dengan database
                    pada tahap pengembangan berikutnya.
                </div>
            </div>

            <div class="dashboard-panel">
                <h3>Informasi Sistem</h3>
                <p class="system-info-text">
                    Nama Perusahaan:
                    <strong>PT Trimadara Karya Nusantara</strong>
                    <br>
                    Pengguna:
                    <strong>${name}</strong>
                    <br>
                    Hak Akses:
                    <strong>${roleLabel}</strong>
                    <br>
                    Status:
                    <strong>Aktif</strong>
                </p>
            </div>
        `;
    }

    function renderModule(container, page) {
        const isValidModule =
            Object.hasOwn(PAGE_NAMES, page) &&
            Object.hasOwn(MODULE_DESCRIPTIONS, page);

        if (!isValidModule) {
            console.warn("Halaman tidak ditemukan:", page);
            container.innerHTML = `
                <div class="page-heading">
                    <h2>Halaman Tidak Ditemukan</h2>
                    <p>PT Trimadara Karya Nusantara</p>
                </div>

                <div class="module-card">
                    <h3>Modul tidak tersedia</h3>
                    <p>Halaman yang Anda pilih tidak terdaftar pada sistem.</p>
                </div>
            `;
            return;
        }

        const title = escapeHTML(PAGE_NAMES[page]);
        const description = escapeHTML(MODULE_DESCRIPTIONS[page]);

        container.innerHTML = `
            <div class="page-heading">
                <h2>${title}</h2>
                <p>PT Trimadara Karya Nusantara / ${title}</p>
            </div>

            <div class="module-card">
                <h3>${title}</h3>
                <p>${description}</p>
                <div class="status-label">
                    Tahap pengembangan berikutnya
                </div>
            </div>
        `;
    }


    /* ==================================
       4. NAVIGATION & SIDEBAR
    ================================== */

    function canAccessPage(page, role) {
        if (!Object.hasOwn(PAGE_NAMES, page)) {
            return false;
        }

        // Pembatasan navigasi di frontend.
        // Keamanan sebenarnya wajib diterapkan melalui RLS di Supabase.
        if (page === "settings" && role !== "super_admin") {
            return false;
        }

        if (page === "reports" && role === "karyawan") {
            return false;
        }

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

        if (navbarTitle) {
            navbarTitle.textContent = PAGE_NAMES[page] || "Dashboard";
        }

        if (page === "dashboard") {
            renderDashboard(pageContent, state.currentProfile);
        } else {
            renderModule(pageContent, page);
        }
    }

    function showApplication() {
        const profile = state.currentProfile;
        if (!profile) return;

        resetAllPasswordVisibility();
        document.getElementById("loginPage")?.classList.add("hidden");
        document.getElementById("appPage")?.classList.remove("hidden");

        const name = getDisplayName(profile);

        const userNameEl = document.getElementById("userName");
        const userRoleEl = document.getElementById("userRole");
        const userAvatarEl = document.getElementById("userAvatar");

        if (userNameEl) userNameEl.textContent = name;
        if (userRoleEl) userRoleEl.textContent = ROLE_NAMES[profile.role] || "Pengguna";
        if (userAvatarEl) userAvatarEl.textContent = name.charAt(0).toUpperCase();

        // Tampilkan menu sesuai jenis akun.
        document.getElementById("settingsMenu")
            ?.classList.toggle("hidden", profile.role !== "super_admin");

        document.getElementById("reportsMenu")
            ?.classList.toggle("hidden", profile.role === "karyawan");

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
                const page = this.dataset.page;
                openPage(page);
                document.getElementById("sidebar")?.classList.remove("mobile-open");
            });
        });

        document.getElementById("toggleSidebar")
            ?.addEventListener("click", toggleSidebar);

        window.addEventListener("resize", handleResize);
    }


    /* ==================================
       5. AUTHENTICATION & SESSION
    ================================== */

    function getClientUnavailableMessage() {
        if (!supabaseSdkAvailable) {
            return "Library Supabase gagal dimuat. Periksa koneksi internet Anda.";
        }

        if (!supabaseConfigured) {
            return "Supabase belum dikonfigurasi. Silakan isi Project URL (tanpa /rest/v1/) dan Publishable Key di script.js.";
        }

        return "Koneksi ke layanan autentikasi belum tersedia.";
    }

    function parseUrlAuthState() {
        const hashParams = new URLSearchParams(
            window.location.hash.replace(/^#/, "")
        );
        const searchParams = new URLSearchParams(window.location.search);

        const type = hashParams.get("type") || searchParams.get("type") || "";
        const error = hashParams.get("error") || searchParams.get("error") || "";
        const errorCode =
            hashParams.get("error_code") || searchParams.get("error_code") || "";
        const errorDescription =
            hashParams.get("error_description") ||
            searchParams.get("error_description") ||
            "";

        return { type, error, errorCode, errorDescription };
    }

    async function loadUserProfile(user) {
        if (!supabaseClient) {
            throw new Error(getClientUnavailableMessage());
        }

        if (!user?.id) {
            throw new Error("Data pengguna tidak valid.");
        }

        const { data, error } = await supabaseClient
            .from("profiles")
            .select("id, full_name, role, is_active")
            .eq("id", user.id)
            .single();

        if (error || !data) {
            throw new Error(
                "Profil pengguna tidak ditemukan. Hubungi Super Admin."
            );
        }

        if (data.is_active !== true) {
            throw new Error(
                "Akun Anda tidak aktif. Hubungi Super Admin."
            );
        }

        if (!Object.hasOwn(ROLE_NAMES, data.role)) {
            throw new Error(
                "Jenis akun tidak dikenali. Hubungi Super Admin."
            );
        }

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
            const { data, error } = await supabaseClient.auth.signInWithPassword({
                email,
                password
            });

            if (error) throw error;
            if (!data?.user) {
                throw new Error("Data pengguna tidak diterima dari server.");
            }

            signedInSuccessfully = true;
            await loadUserProfile(data.user);

            // Simpan preferensi ingat saya & email hanya setelah login benar-benar berhasil.
            setRememberPreference(rememberMe, email);
        } catch (error) {
            const friendly = translateAuthError(error?.message);
            const errorMsg = "Login gagal: " + friendly;
            setPendingLoginMessage(errorMsg, "error");

            if (signedInSuccessfully) {
                try {
                    await supabaseClient.auth.signOut();
                } catch (_) {
                    // Tetap reset UI meskipun signOut mengalami gangguan.
                }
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

        const isHttpOrigin =
            window.location.protocol === "http:" ||
            window.location.protocol === "https:";

        if (!isHttpOrigin) {
            setElementMessage(
                "forgotMessage",
                "Fitur reset password memerlukan akses melalui server lokal (Live Server) atau domain HTTPS agar tautan email bisa kembali ke aplikasi.",
                "error"
            );
            return;
        }

        setElementMessage("forgotMessage", "");
        setButtonLoading("sendResetButton", true, "Mengirim...", "Kirim Link Reset");

        try {
            const redirectTo = window.location.origin + window.location.pathname;
            const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
                redirectTo
            });

            if (error) throw error;

            setElementMessage(
                "forgotMessage",
                "Jika email terdaftar di sistem, tautan reset password telah dikirim. Silakan periksa inbox atau folder spam Anda.",
                "success"
            );
        } catch (error) {
            setElementMessage(
                "forgotMessage",
                "Gagal mengirim tautan reset: " + translateAuthError(error?.message),
                "error"
            );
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
            setElementMessage(
                "recoveryMessage",
                "Password baru minimal harus terdiri dari 8 karakter.",
                "error"
            );
            return;
        }

        if (newPassword !== confirmPassword) {
            setElementMessage(
                "recoveryMessage",
                "Konfirmasi password tidak cocok dengan password baru.",
                "error"
            );
            return;
        }

        setElementMessage("recoveryMessage", "");
        setButtonLoading("updatePasswordButton", true, "Menyimpan...", "Simpan Password Baru");

        try {
            const { error } = await supabaseClient.auth.updateUser({
                password: newPassword
            });

            if (error) throw error;

            state.isPasswordRecovery = false;
            clearAuthUrlParams();
            setPendingLoginMessage(
                "Password berhasil diperbarui. Silakan login menggunakan password baru Anda.",
                "success"
            );

            try {
                await supabaseClient.auth.signOut();
            } catch (_) {
                // Tetap reset ke halaman login meski signOut mengalami gangguan.
            }
            resetApplication(true);
        } catch (error) {
            setElementMessage(
                "recoveryMessage",
                "Gagal menyimpan password baru: " + translateAuthError(error?.message),
                "error"
            );
        } finally {
            setButtonLoading("updatePasswordButton", false, "Menyimpan...", "Simpan Password Baru");
        }
    }

    async function handleCancelRecovery() {
        state.isPasswordRecovery = false;
        clearAuthUrlParams();
        clearPendingLoginMessage();

        if (supabaseClient) {
            try {
                await supabaseClient.auth.signOut();
            } catch (_) {
                // Abaikan error saat keluar dari sesi pemulihan sementara.
            }
        }

        resetApplication(false);
    }

    async function handleLogout() {
        const logoutButton = document.getElementById("logoutButton");

        clearPendingLoginMessage();
        state.isPasswordRecovery = false;

        if (!supabaseClient) {
            resetApplication(false);
            return;
        }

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

        // Tangani error tautan reset password (mis. tautan kedaluwarsa / tidak valid).
        if (urlAuth.error || urlAuth.errorCode) {
            clearAuthUrlParams();
            const isExpired =
                urlAuth.errorCode === "otp_expired" ||
                urlAuth.errorDescription.toLowerCase().includes("expired");
            const msg = isExpired
                ? "Tautan reset password sudah kedaluwarsa atau sudah digunakan. Silakan minta tautan baru."
                : "Tautan autentikasi tidak valid. Silakan coba kembali.";
            setLoginMessage(msg, "error");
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
                setElementMessage(
                    "recoveryMessage",
                    "Tautan verifikasi valid. Silakan buat password baru Anda.",
                    "info"
                );
                return;
            }

            if (event === "SIGNED_OUT") {
                const preserveMessage = Boolean(state.pendingLoginMessage.text);
                resetApplication(preserveMessage);
                return;
            }

            if (event === "SIGNED_IN" && session?.user) {
                if (
                    state.isPasswordRecovery ||
                    state.isHandlingLogin ||
                    (state.currentUser && state.currentUser.id === session.user.id)
                ) {
                    return;
                }

                // Tunda eksekusi query di luar callback auth untuk menghindari deadlock SDK v2.
                setTimeout(() => {
                    loadUserProfile(session.user).catch(async err => {
                        setPendingLoginMessage(
                            err?.message || "Gagal memuat profil pengguna.",
                            "error"
                        );
                        try {
                            await supabaseClient.auth.signOut();
                        } catch (_) {}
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
                    setLoginMessage(
                        "Sesi reset password tidak valid atau sudah kedaluwarsa. Silakan kirim ulang tautan reset.",
                        "error"
                    );
                }
                return;
            }

            if (data?.session?.user) {
                try {
                    await loadUserProfile(data.session.user);
                } catch (profileError) {
                    setPendingLoginMessage(
                        profileError?.message || "Gagal memuat profil pengguna.",
                        "error"
                    );
                    try {
                        await supabaseClient.auth.signOut();
                    } catch (_) {
                        // Tetap reset UI dan tampilkan penyebab error.
                    }
                    resetApplication(true);
                }
            }
        } catch (sessionError) {
            setLoginMessage(
                "Gagal memeriksa sesi login: " +
                translateAuthError(sessionError?.message),
                "error"
            );
        }
    }

    function bindPasswordToggles() {
        PASSWORD_TOGGLE_CONFIG.forEach(({ buttonId, inputId, label }) => {
            const button = document.getElementById(buttonId);
            const input = document.getElementById(inputId);
            if (!button || !input) return;

            button.addEventListener("click", () => {
                const currentlyHidden = input.type === "password";
                applyPasswordToggleUI(button, input, label, currentlyHidden);
                input.focus();
            });
        });
    }

    function bindAuthEvents() {
        bindPasswordToggles();

        document.getElementById("loginForm")
            ?.addEventListener("submit", handleLogin);

        document.getElementById("forgotPasswordForm")
            ?.addEventListener("submit", handleForgotPassword);

        document.getElementById("recoveryForm")
            ?.addEventListener("submit", handlePasswordRecoverySubmit);

        document.getElementById("logoutButton")
            ?.addEventListener("click", handleLogout);

        document.getElementById("rememberMe")
            ?.addEventListener("change", function () {
                if (!this.checked) {
                    setRememberPreference(false, "");
                }
            });

        document.getElementById("forgotPasswordLink")
            ?.addEventListener("click", () => {
                const currentEmail = document.getElementById("email")?.value.trim() || "";
                const resetEmailInput = document.getElementById("resetEmail");
                if (resetEmailInput && currentEmail) {
                    resetEmailInput.value = currentEmail;
                }
                setElementMessage("forgotMessage", "");
                setLoginMessage("");
                showAuthView("forgot");
                resetEmailInput?.focus();
            });

        document.getElementById("backToLoginFromForgot")
            ?.addEventListener("click", () => {
                setElementMessage("forgotMessage", "");
                showAuthView("login");
                document.getElementById("email")?.focus();
            });

        document.getElementById("cancelRecoveryButton")
            ?.addEventListener("click", handleCancelRecovery);
    }


    /* ==================================
       6. APPLICATION BOOTSTRAP
    ================================== */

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
