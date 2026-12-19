// =================================================================
// PT TRIMADARA KARYA NUSANTARA - BUSINESS MANAGEMENT SYSTEM v2.1
// File: script.js (FIXED: Login Handler + Anti 405 Not Allowed)
// Fitur: Login/Logout Supabase, Forgot & Recovery Password,
//        Toggle Password, Theme & Lang Toggle, Auto-logout 10 menit,
//        Pengumuman + WhatsApp, Dokumen Company, Aktivitas Karyawan,
//        Profil Saya (Gender, Pendidikan, Pengalaman, TTD Direktur),
//        Hapus Invoice khusus Super Admin
// =================================================================

// 1. KONFIGURASI SUPABASE
const SUPABASE_URL = window.SUPABASE_URL || 'https://bdprhmhyepzilrytnvjp.supabase.co';
const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || 'sb_publishable_EZuEUGMFF4FwVoUXl_Qf7A_ddJMfB8o';

const supabaseClient = (typeof window.supabase !== 'undefined' && SUPABASE_URL && !SUPABASE_URL.includes('YOUR_PROJECT_ID'))
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

// 2. STATE GLOBAL
const AppState = {
    user: null,
    profile: null,
    role: null,
    isSuperAdmin: false,
    isManagement: false,
    isFatSpv: false,
    inactivityTimer: null,
    inactivityLimitMs: 10 * 60 * 1000, // 10 Menit auto-logout
    language: localStorage.getItem('tkn_lang') || 'id',
    theme: localStorage.getItem('tkn_theme') || 'light'
};

// 3. UTILITAS UMUM & KEAMANAN (ANTI-XSS)
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatRupiah(num) {
    const val = Number(num) || 0;
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(val);
}

function formatDateID(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return escapeHtml(dateStr);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

function showMessage(el, text, type = 'error') {
    if (!el) return;
    el.className = `login-message ${type}`;
    el.textContent = text;
}

function showToast(message, type = 'info') {
    let container = document.getElementById('toastContainer') || document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// 4. AUTO-LOGOUT 10 MENIT TANPA AKTIVITAS (SEMUA ROLE)
function resetInactivityTimer() {
    if (!AppState.user) return;
    if (AppState.inactivityTimer) clearTimeout(AppState.inactivityTimer);
    AppState.inactivityTimer = setTimeout(async () => {
        showToast('Sesi berakhir karena tidak ada aktivitas selama 10 menit.', 'info');
        await handleLogout();
    }, AppState.inactivityLimitMs);
}

function initInactivityTracker() {
    const countdownEl = document.getElementById('sessionCountdown') || document.getElementById('session-countdown');
    if (countdownEl) countdownEl.style.display = 'none';

    ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach(evt => {
        document.addEventListener(evt, resetInactivityTimer, { passive: true });
    });
    resetInactivityTimer();
}

// 5. UI HELPERS (LOGIN PAGE <-> APP PAGE)
function showLoginPage() {
    document.getElementById('loginPage')?.classList.remove('hidden');
    document.getElementById('appPage')?.classList.add('hidden');
    switchAuthView('loginView');
}

function showAppPage(profile) {
    document.getElementById('loginPage')?.classList.add('hidden');
    document.getElementById('appPage')?.classList.remove('hidden');

    const fullName = profile?.full_name || AppState.user?.email || 'Pengguna';
    const roleLabel = formatRoleLabel(AppState.role);
    const initial = (fullName.trim().charAt(0) || 'T').toUpperCase();

    const setElText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setElText('userName', fullName);
    setElText('userRole', roleLabel);
    setElText('sidebarUserName', fullName);
    setElText('sidebarUserRole', roleLabel);
    setElText('userAvatar', initial);
    setElText('sidebarUserAvatar', initial);

    // Tampilkan menu sesuai role
    if (AppState.isSuperAdmin || AppState.isManagement) {
        document.getElementById('activityMenu')?.classList.remove('hidden');
        document.getElementById('reportsMenu')?.classList.remove('hidden');
    }
    if (AppState.isSuperAdmin) {
        document.getElementById('settingsMenu')?.classList.remove('hidden');
    }
    if (!AppState.isManagement && !AppState.isFatSpv) {
        document.getElementById('empReportsMenu')?.classList.remove('hidden');
    }

    document.title = 'PT Trimadara Karya Nusantara | Business Management System';
}

function formatRoleLabel(role) {
    const map = {
        super_admin: 'Super Admin',
        komisaris_utama: 'Komisaris Utama',
        komisaris: 'Komisaris',
        direktur: 'Direktur',
        karyawan: 'Karyawan'
    };
    return map[role] || 'Karyawan';
}

function switchAuthView(viewId) {
    ['loginView', 'forgotPasswordView', 'recoveryView'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', id !== viewId);
    });
}

// 6. AUTENTIKASI & ROLE CHECK
async function loadCurrentUser() {
    if (!supabaseClient) return null;
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error || !session) return null;

    AppState.user = session.user;
    const { data: profile, error: profErr } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

    if (profErr || !profile) {
        console.warn('Profil belum ditemukan atau RLS menolak:', profErr?.message);
        return null;
    }
    if (profile.is_active === false) {
        await supabaseClient.auth.signOut();
        return null;
    }

    AppState.profile = profile;
    AppState.role = profile.role || 'karyawan';
    AppState.isSuperAdmin = AppState.role === 'super_admin';
    AppState.isManagement = ['super_admin', 'komisaris_utama', 'komisaris', 'direktur'].includes(AppState.role);
    AppState.isFatSpv = AppState.isSuperAdmin || Boolean(profile.is_fat_spv) ||
        (/fat|finance|keuangan|accounting|tax/i.test(profile.department || '') &&
         /spv|supervisor|manager|head|lead/i.test(profile.position || ''));

    initInactivityTracker();
    return profile;
}

async function handleLoginSubmit(e) {
    // PENTING: Mencegah browser mengirim HTTP POST ke GitHub Pages (405 Not Allowed)
    e.preventDefault();

    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const loginBtn = document.getElementById('loginButton');
    const loginMsg = document.getElementById('loginMessage');

    const email = (emailInput?.value || '').trim();
    const password = passwordInput?.value || '';

    if (!email || !password) {
        showMessage(loginMsg, 'Email dan kata sandi wajib diisi.', 'error');
        return;
    }
    if (!supabaseClient) {
        showMessage(loginMsg, 'Koneksi Supabase gagal dimuat. Periksa internet atau CDN Supabase.', 'error');
        return;
    }

    if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.style.opacity = '0.7';
    }
    showMessage(loginMsg, 'Memverifikasi akun...', 'info');

    try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) {
            showMessage(loginMsg, error.message || 'Email atau kata sandi salah.', 'error');
            return;
        }
        if (!data?.session) {
            showMessage(loginMsg, 'Sesi login tidak diterima. Coba muat ulang halaman.', 'error');
            return;
        }

        const profile = await loadCurrentUser();
        if (!profile) {
            showMessage(loginMsg, 'Akun terautentikasi, tetapi data profil tidak ditemukan atau nonaktif di tabel profiles.', 'error');
            return;
        }

        showMessage(loginMsg, 'Login berhasil! Memuat dashboard...', 'success');
        showAppPage(profile);
        showToast(`Selamat datang, ${profile.full_name || email}!`, 'success');
    } catch (err) {
        showMessage(loginMsg, `Terjadi kesalahan: ${err.message}`, 'error');
    } finally {
        if (loginBtn) {
            loginBtn.disabled = false;
            loginBtn.style.opacity = '1';
        }
    }
}

async function handleForgotPasswordSubmit(e) {
    e.preventDefault();
    const email = (document.getElementById('resetEmail')?.value || '').trim();
    const msgEl = document.getElementById('forgotMessage');
    if (!email || !supabaseClient) return;

    showMessage(msgEl, 'Mengirim tautan reset...', 'info');
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname
    });
    if (error) {
        showMessage(msgEl, error.message, 'error');
    } else {
        showMessage(msgEl, 'Tautan reset password telah dikirim ke email Anda.', 'success');
    }
}

async function handleRecoverySubmit(e) {
    e.preventDefault();
    const newPw = document.getElementById('newPassword')?.value || '';
    const confirmPw = document.getElementById('confirmPassword')?.value || '';
    const msgEl = document.getElementById('recoveryMessage');

    if (newPw.length < 8) {
        showMessage(msgEl, 'Password minimal 8 karakter.', 'error');
        return;
    }
    if (newPw !== confirmPw) {
        showMessage(msgEl, 'Konfirmasi password tidak cocok.', 'error');
        return;
    }
    const { error } = await supabaseClient.auth.updateUser({ password: newPw });
    if (error) {
        showMessage(msgEl, error.message, 'error');
    } else {
        showMessage(msgEl, 'Password berhasil diperbarui. Silakan login kembali.', 'success');
        setTimeout(() => switchAuthView('loginView'), 1500);
    }
}

async function handleLogout() {
    if (AppState.inactivityTimer) clearTimeout(AppState.inactivityTimer);
    if (supabaseClient) await supabaseClient.auth.signOut();
    AppState.user = null;
    AppState.profile = null;
    showLoginPage();
    showToast('Anda telah keluar dari sistem.', 'info');
}

// 7. UPLOAD FILE HELPER (STORAGE SUPABASE)
async function uploadFileToBucket(bucket, folder, file) {
    if (!supabaseClient || !file) return null;
    const ext = file.name.split('.').pop();
    const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const filePath = `${folder}/${safeName}`;

    const { error } = await supabaseClient.storage
        .from(bucket)
        .upload(filePath, file, { upsert: true });

    if (error) {
        showToast(`Gagal mengunggah file: ${error.message}`, 'error');
        return null;
    }
    return { path: filePath, name: file.name };
}

// 8. MODUL PENGUMUMAN & RECENT ACTIVITY
async function fetchAnnouncements() {
    if (!supabaseClient) return [];
    const { data, error } = await supabaseClient
        .from('announcements')
        .select('*')
        .order('announcement_date', { ascending: false })
        .order('created_at', { ascending: false });
    if (error) { console.error('Error fetchAnnouncements:', error); return []; }
    return data || [];
}

async function saveAnnouncement(payload, attachmentFile = null) {
    if (!AppState.isSuperAdmin) {
        showToast('Hanya Super Admin yang dapat mengelola pengumuman.', 'error');
        return false;
    }
    let attachmentData = {};
    if (attachmentFile) {
        const uploaded = await uploadFileToBucket('company-docs', 'announcements', attachmentFile);
        if (uploaded) attachmentData = { attachment_path: uploaded.path, attachment_name: uploaded.name };
    }
    const row = {
        title: payload.title,
        category: payload.category || 'Umum',
        format: payload.format || 'Teks',
        content: payload.content,
        announcement_date: payload.announcement_date || new Date().toISOString().split('T')[0],
        sender_name: payload.sender_name || AppState.profile?.full_name || 'Super Admin',
        target_audience: payload.target_audience || 'Semua',
        send_whatsapp: Boolean(payload.send_whatsapp),
        status: payload.status === 'published' ? 'published' : 'draft',
        created_by: AppState.user?.id,
        updated_at: new Date().toISOString(),
        ...attachmentData
    };
    const query = payload.id
        ? supabaseClient.from('announcements').update(row).eq('id', payload.id)
        : supabaseClient.from('announcements').insert([row]);
    const { error } = await query;
    if (error) { showToast(`Gagal menyimpan pengumuman: ${error.message}`, 'error'); return false; }

    showToast(row.status === 'published' ? 'Pengumuman dipublikasikan.' : 'Pengumuman disimpan sebagai draf.', 'success');
    if (row.send_whatsapp && row.status === 'published') {
        const waText = `*${row.title}*\nKategori: ${row.category} | Tanggal: ${formatDateID(row.announcement_date)}\nPengirim: ${row.sender_name}\n\n${row.content}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, '_blank', 'noopener,noreferrer');
    }
    return true;
}

// 9. MODUL COMPANY DOCUMENTS (NIB / NPWP / AKTA / AHU)
async function fetchCompanyDocuments() {
    if (!supabaseClient) return [];
    const { data, error } = await supabaseClient
        .from('company_documents')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) { console.error('Error fetchCompanyDocuments:', error); return []; }
    return data || [];
}

async function uploadCompanyDocument(docType, docTitle, docNumber, file) {
    if (!AppState.isSuperAdmin && AppState.role !== 'direktur') {
        showToast('Hanya Super Admin atau Direktur yang dapat mengunggah dokumen perusahaan.', 'error');
        return false;
    }
    const uploaded = await uploadFileToBucket('company-docs', `legal/${docType}`, file);
    if (!uploaded) return false;
    const { error } = await supabaseClient.from('company_documents').insert([{
        doc_type: docType,
        doc_title: docTitle,
        doc_number: docNumber || '',
        file_path: uploaded.path,
        file_name: uploaded.name,
        uploaded_by: AppState.user?.id
    }]);
    if (error) { showToast(`Gagal menyimpan metadata dokumen: ${error.message}`, 'error'); return false; }
    showToast(`Dokumen ${docTitle} berhasil diunggah.`, 'success');
    return true;
}

// 10. MODUL KARYAWAN: AKTIVITAS, EVENT, PERJALANAN DINAS & LAPORAN LAPANGAN
async function fetchEmployeeActivities(onlyMine = false) {
    if (!supabaseClient) return [];
    let query = supabaseClient
        .from('employee_activities')
        .select('*')
        .order('activity_date', { ascending: false });
    if (onlyMine || (!AppState.isManagement && !AppState.isFatSpv)) {
        query = query.eq('user_id', AppState.user?.id);
    }
    const { data, error } = await query;
    if (error) { console.error('Error fetchEmployeeActivities:', error); return []; }
    return data || [];
}

async function saveEmployeeActivity(payload, attachmentFile = null) {
    if (!supabaseClient || !AppState.user) return false;
    let attachmentData = {};
    if (attachmentFile) {
        const uploaded = await uploadFileToBucket('employee-docs', `${AppState.user.id}/activities`, attachmentFile);
        if (uploaded) attachmentData = { attachment_path: uploaded.path, attachment_name: uploaded.name };
    }
    const row = {
        user_id: AppState.user.id,
        user_name: AppState.profile?.full_name || 'Karyawan',
        activity_type: payload.activity_type || 'aktivitas',
        title: payload.title,
        activity_date: payload.activity_date || new Date().toISOString().split('T')[0],
        location: payload.location || '',
        description: payload.description || '',
        budget_requested: Number(payload.budget_requested) || 0,
        budget_used: Number(payload.budget_used) || 0,
        status: payload.status || 'submitted',
        updated_at: new Date().toISOString(),
        ...attachmentData
    };
    const query = payload.id
        ? supabaseClient.from('employee_activities').update(row).eq('id', payload.id)
        : supabaseClient.from('employee_activities').insert([row]);
    const { error } = await query;
    if (error) { showToast(`Gagal menyimpan laporan: ${error.message}`, 'error'); return false; }
    showToast('Laporan aktivitas berhasil disimpan.', 'success');
    return true;
}

// 11. MODUL PROFIL SAYA & TTD DIREKTUR
async function updateOwnProfileBiodata(payload) {
    if (!supabaseClient || !AppState.user) return false;
    const { error } = await supabaseClient
        .from('profiles')
        .update({
            gender: payload.gender || null,
            birth_place: payload.birth_place || null,
            birth_date: payload.birth_date || null,
            address: payload.address || null,
            religion: payload.religion || null,
            education_history: payload.education_history || null,
            education_json: Array.isArray(payload.education_json) ? payload.education_json : [],
            work_experience_json: Array.isArray(payload.work_experience_json) ? payload.work_experience_json : [],
            document_labels_json: payload.document_labels_json || {}
        })
        .eq('id', AppState.user.id);
    if (error) { showToast(`Gagal memperbarui profil: ${error.message}`, 'error'); return false; }
    showToast('Biodata profil berhasil diperbarui.', 'success');
    return true;
}

async function uploadDirectorSignature(file) {
    if (!supabaseClient || !AppState.user) return false;
    const uploaded = await uploadFileToBucket('employee-docs', `${AppState.user.id}/signature`, file);
    if (!uploaded) return false;
    const { error } = await supabaseClient
        .from('profiles')
        .update({ signature_path: uploaded.path })
        .eq('id', AppState.user.id);
    if (error) { showToast(`Gagal menyimpan tanda tangan: ${error.message}`, 'error'); return false; }
    if (AppState.profile) AppState.profile.signature_path = uploaded.path;
    showToast('Tanda tangan berhasil disimpan untuk invoice otomatis.', 'success');
    return true;
}

// 12. MODUL FAT INVOICE: HAPUS KHUSUS SUPER ADMIN & TTD DIREKTUR OTOMATIS
async function deleteFatInvoice(invoiceId) {
    if (!AppState.isSuperAdmin) {
        showToast('Akses ditolak: Hanya Super Admin yang dapat menghapus invoice.', 'error');
        return false;
    }
    if (!confirm('Yakin ingin menghapus invoice ini secara permanen?')) return false;
    const { error } = await supabaseClient.from('fat_invoices').delete().eq('id', invoiceId);
    if (error) { showToast(`Gagal menghapus invoice: ${error.message}`, 'error'); return false; }
    showToast('Invoice berhasil dihapus.', 'success');
    return true;
}

async function getDirectorSignatureUrl() {
    if (!supabaseClient) return null;
    const { data: director } = await supabaseClient
        .from('profiles')
        .select('signature_path')
        .eq('role', 'direktur')
        .not('signature_path', 'is', null)
        .limit(1)
        .maybeSingle();
    if (!director?.signature_path) return null;
    const { data: signed } = await supabaseClient.storage
        .from('employee-docs')
        .createSignedUrl(director.signature_path, 3600);
    return signed?.signedUrl || null;
}

// 13. UI INTERACTIVITY (THEME, PASSWORD TOGGLE, SIDEBAR)
function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tkn_theme', theme);
    AppState.theme = theme;
    document.querySelectorAll('.icon-sun').forEach(el => el.classList.toggle('hidden', theme === 'dark'));
    document.querySelectorAll('.icon-moon').forEach(el => el.classList.toggle('hidden', theme !== 'dark'));
}

function bindPasswordToggle(btnId, inputId) {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;
    btn.addEventListener('click', () => {
        const isPw = input.type === 'password';
        input.type = isPw ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(isPw));
        btn.querySelector('.icon-eye')?.classList.toggle('hidden', isPw);
        btn.querySelector('.icon-eye-off')?.classList.toggle('hidden', !isPw);
    });
}

// 14. INISIALISASI EVENT LISTENER SAAT DOM SIAP
document.addEventListener('DOMContentLoaded', async () => {
    applyTheme(AppState.theme);

    // Form Auth Handlers (Mencegah POST bawaan / Error 405 di GitHub Pages)
    document.getElementById('loginForm')?.addEventListener('submit', handleLoginSubmit);
    document.getElementById('forgotPasswordForm')?.addEventListener('submit', handleForgotPasswordSubmit);
    document.getElementById('recoveryForm')?.addEventListener('submit', handleRecoverySubmit);
    document.getElementById('logoutButton')?.addEventListener('click', handleLogout);

    // Navigasi antar view login
    document.getElementById('forgotPasswordLink')?.addEventListener('click', () => switchAuthView('forgotPasswordView'));
    document.getElementById('backToLoginFromForgot')?.addEventListener('click', () => switchAuthView('loginView'));
    document.getElementById('cancelRecoveryButton')?.addEventListener('click', () => switchAuthView('loginView'));

    // Toggle Password
    bindPasswordToggle('togglePassword', 'password');
    bindPasswordToggle('toggleNewPassword', 'newPassword');
    bindPasswordToggle('toggleConfirmPassword', 'confirmPassword');

    // Theme Toggle
    document.getElementById('loginThemeToggle')?.addEventListener('click', () => applyTheme(AppState.theme === 'dark' ? 'light' : 'dark'));
    document.getElementById('appThemeToggle')?.addEventListener('click', () => applyTheme(AppState.theme === 'dark' ? 'light' : 'dark'));

    // Sidebar Toggle
    document.getElementById('toggleSidebar')?.addEventListener('click', () => {
        const sidebar = document.getElementById('sidebar');
        const mainArea = document.getElementById('mainArea');
        if (window.innerWidth <= 720) {
            sidebar?.classList.toggle('mobile-open');
            document.getElementById('sidebarBackdrop')?.classList.toggle('hidden');
        } else {
            sidebar?.classList.toggle('collapsed');
            mainArea?.classList.toggle('expanded');
        }
    });
    document.getElementById('sidebarBackdrop')?.addEventListener('click', () => {
        document.getElementById('sidebar')?.classList.remove('mobile-open');
        document.getElementById('sidebarBackdrop')?.classList.add('hidden');
    });

    // Cek sesi aktif saat pertama kali dibuka
    if (supabaseClient) {
        const profile = await loadCurrentUser();
        if (profile) {
            showAppPage(profile);
            console.log(`[BMS TKN] Login sebagai ${profile.full_name} (${profile.role})`);
        } else {
            showLoginPage();
        }
    } else {
        showLoginPage();
    }
});

// Ekspor fungsi ke window
window.BMS = {
    AppState,
    escapeHtml,
    formatRupiah,
    formatDateID,
    showToast,
    loadCurrentUser,
    handleLogout,
    fetchAnnouncements,
    saveAnnouncement,
    fetchCompanyDocuments,
    uploadCompanyDocument,
    fetchEmployeeActivities,
    saveEmployeeActivity,
    updateOwnProfileBiodata,
    uploadDirectorSignature,
    deleteFatInvoice,
    getDirectorSignatureUrl
};
