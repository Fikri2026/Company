// =================================================================
// PT TRIMADARA KARYA NUSANTARA - BUSINESS MANAGEMENT SYSTEM v2.1
// File: script.js (FULL RENDERER + NAVIGATION + CRUD + EXPORT)
// =================================================================

const SUPABASE_URL = window.SUPABASE_URL || 'https://bdprhmhyepzilrytnvjp.supabase.co';
const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || 'sb_publishable_EZuEUGMFF4FwVoUXl_Qf7A_ddJMfB8o';

const supabaseClient = (typeof window.supabase !== 'undefined' && SUPABASE_URL && !SUPABASE_URL.includes('YOUR_PROJECT_ID'))
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

const AppState = {
    user: null,
    profile: null,
    role: null,
    isSuperAdmin: false,
    isManagement: false,
    isFatSpv: false,
    currentPage: 'dashboard',
    inactivityTimer: null,
    inactivityLimitMs: 10 * 60 * 1000,
    language: localStorage.getItem('tkn_lang') || 'id',
    theme: localStorage.getItem('tkn_theme') || 'light',
    cache: {
        profiles: [],
        employees: [],
        projects: [],
        announcements: [],
        companyDocs: [],
        activities: [],
        invoices: [],
        expenses: [],
        transactions: [],
        kpi: null
    }
};

// ------------------ UTILITAS ------------------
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
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(Number(num) || 0);
}

function formatDateID(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return escapeHtml(dateStr);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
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

function showMessage(el, text, type = 'error') {
    if (!el) return;
    el.className = `login-message ${type}`;
    el.textContent = text;
}

function showToast(message, type = 'info') {
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
    }, 3200);
}

function openModal(title, bodyHtml, footerHtml = '') {
    const overlay = document.getElementById('appModal');
    const titleEl = document.getElementById('appModalTitle');
    const bodyEl = document.getElementById('appModalBody');
    const footerEl = document.getElementById('appModalFooter');
    if (!overlay || !bodyEl) return;
    if (titleEl) titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    if (footerEl) {
        footerEl.innerHTML = footerHtml;
        footerEl.classList.toggle('hidden', !footerHtml);
    }
    overlay.classList.remove('hidden');
}

function closeModal() {
    document.getElementById('appModal')?.classList.add('hidden');
}

// ------------------ AUTO LOGOUT 10 MENIT ------------------
function resetInactivityTimer() {
    if (!AppState.user) return;
    if (AppState.inactivityTimer) clearTimeout(AppState.inactivityTimer);
    AppState.inactivityTimer = setTimeout(async () => {
        showToast('Sesi berakhir karena tidak ada aktivitas selama 10 menit.', 'info');
        await handleLogout();
    }, AppState.inactivityLimitMs);
}

function initInactivityTracker() {
    const countdownEl = document.getElementById('sessionCountdown');
    if (countdownEl) countdownEl.style.display = 'none';
    ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach(evt => {
        document.addEventListener(evt, resetInactivityTimer, { passive: true });
    });
    resetInactivityTimer();
}

// ------------------ AUTH & VIEW ------------------
function switchAuthView(viewId) {
    ['loginView', 'forgotPasswordView', 'recoveryView'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', id !== viewId);
    });
}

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

    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setText('userName', fullName);
    setText('userRole', roleLabel);
    setText('sidebarUserName', fullName);
    setText('sidebarUserRole', roleLabel);
    setText('userAvatar', initial);
    setText('sidebarUserAvatar', initial);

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
    navigateTo(AppState.currentPage || 'dashboard');
}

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

    if (profErr || !profile || profile.is_active === false) {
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
    e.preventDefault();
    const email = (document.getElementById('email')?.value || '').trim();
    const password = document.getElementById('password')?.value || '';
    const loginBtn = document.getElementById('loginButton');
    const loginMsg = document.getElementById('loginMessage');

    if (!email || !password) {
        showMessage(loginMsg, 'Email dan kata sandi wajib diisi.', 'error');
        return;
    }
    if (!supabaseClient) {
        showMessage(loginMsg, 'Koneksi Supabase belum siap.', 'error');
        return;
    }

    if (loginBtn) loginBtn.disabled = true;
    showMessage(loginMsg, 'Memverifikasi akun...', 'info');

    try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) {
            showMessage(loginMsg, error.message || 'Login gagal.', 'error');
            return;
        }
        if (!data?.session) {
            showMessage(loginMsg, 'Sesi tidak ditemukan.', 'error');
            return;
        }
        const profile = await loadCurrentUser();
        if (!profile) {
            showMessage(loginMsg, 'Profil tidak ditemukan atau nonaktif di tabel profiles.', 'error');
            return;
        }
        showMessage(loginMsg, 'Login berhasil!', 'success');
        showAppPage(profile);
        showToast(`Selamat datang, ${profile.full_name || email}!`, 'success');
    } catch (err) {
        showMessage(loginMsg, `Error: ${err.message}`, 'error');
    } finally {
        if (loginBtn) loginBtn.disabled = false;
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
    showMessage(msgEl, error ? error.message : 'Tautan reset dikirim ke email.', error ? 'error' : 'success');
}

async function handleRecoverySubmit(e) {
    e.preventDefault();
    const newPw = document.getElementById('newPassword')?.value || '';
    const confirmPw = document.getElementById('confirmPassword')?.value || '';
    const msgEl = document.getElementById('recoveryMessage');
    if (newPw.length < 8) return showMessage(msgEl, 'Password minimal 8 karakter.', 'error');
    if (newPw !== confirmPw) return showMessage(msgEl, 'Konfirmasi password tidak cocok.', 'error');
    const { error } = await supabaseClient.auth.updateUser({ password: newPw });
    if (error) return showMessage(msgEl, error.message, 'error');
    showMessage(msgEl, 'Password diperbarui. Silakan login.', 'success');
    setTimeout(() => switchAuthView('loginView'), 1400);
}

async function handleLogout() {
    if (AppState.inactivityTimer) clearTimeout(AppState.inactivityTimer);
    if (supabaseClient) await supabaseClient.auth.signOut();
    AppState.user = null;
    AppState.profile = null;
    showLoginPage();
    showToast('Anda telah logout.', 'info');
}

// ------------------ STORAGE & DATA FETCHERS ------------------
async function uploadFileToBucket(bucket, folder, file) {
    if (!supabaseClient || !file) return null;
    const ext = file.name.split('.').pop();
    const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabaseClient.storage.from(bucket).upload(path, file, { upsert: true });
    if (error) {
        showToast(`Upload gagal: ${error.message}`, 'error');
        return null;
    }
    return { path, name: file.name };
}

async function safeSelect(table, orderCol = 'created_at', asc = false) {
    if (!supabaseClient) return [];
    const { data, error } = await supabaseClient.from(table).select('*').order(orderCol, { ascending: asc });
    if (error) {
        console.warn(`[BMS] Query ${table}:`, error.message);
        return [];
    }
    return data || [];
}

async function refreshCoreData() {
    const [profiles, employees, projects, announcements, companyDocs, activities, invoices, expenses, transactions] = await Promise.all([
        safeSelect('profiles', 'full_name', true),
        safeSelect('employees', 'full_name', true),
        safeSelect('projects', 'created_at', false),
        safeSelect('announcements', 'announcement_date', false),
        safeSelect('company_documents', 'created_at', false),
        safeSelect('employee_activities', 'activity_date', false),
        safeSelect('fat_invoices', 'created_at', false),
        safeSelect('fat_expenses', 'expense_date', false),
        safeSelect('finance_transactions', 'created_at', false)
    ]);
    AppState.cache = { profiles, employees, projects, announcements, companyDocs, activities, invoices, expenses, transactions };
}

// ------------------ NAVIGATION & RENDERER ------------------
const PAGE_TITLES = {
    dashboard: 'Dashboard',
    activity: 'Aktivitas Perusahaan',
    company: 'Company Profile',
    manpower: 'Management Manpower',
    project: 'Management Project',
    empReports: 'Laporan Kegiatan',
    finance: 'Finance, Accounting & Tax (FAT)',
    reports: 'Rekap Laporan',
    profile: 'Profil Saya',
    settings: 'Setting Akun'
};

async function navigateTo(page) {
    AppState.currentPage = page;
    document.querySelectorAll('.sidebar-menu .menu-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.page === page);
    });
    const titleEl = document.getElementById('navbarTitle');
    if (titleEl) titleEl.textContent = PAGE_TITLES[page] || 'Dashboard';

    // Tutup sidebar di mobile
    if (window.innerWidth <= 720) {
        document.getElementById('sidebar')?.classList.remove('mobile-open');
        document.getElementById('sidebarBackdrop')?.classList.add('hidden');
    }

    const container = document.getElementById('pageContent');
    if (!container) return;
    container.innerHTML = `<div class="dashboard-panel"><div class="empty-state">Memuat data ${escapeHtml(PAGE_TITLES[page] || page)}...</div></div>`;

    await refreshCoreData();

    switch (page) {
        case 'dashboard': renderDashboard(container); break;
        case 'activity': renderAnnouncementsPage(container); break;
        case 'company': renderCompanyProfile(container); break;
        case 'manpower': renderManpowerPage(container); break;
        case 'project': renderProjectPage(container); break;
        case 'empReports': renderEmployeeReportsPage(container); break;
        case 'finance': renderFinancePage(container); break;
        case 'reports': renderReportsPage(container); break;
        case 'profile': renderProfilePage(container); break;
        case 'settings': renderSettingsPage(container); break;
        default: renderDashboard(container);
    }
}

function renderDashboard(container) {
    const { profiles, employees, projects, announcements, invoices, expenses } = AppState.cache;
    const totalManpower = employees.length || profiles.length;
    const activeProjects = projects.filter(p => (p.status || '').toLowerCase() !== 'completed').length;
    const totalInvoice = invoices.reduce((s, r) => s + (Number(r.total_amount) || 0), 0);
    const totalExpense = expenses.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const publishedAnn = announcements.filter(a => a.status === 'published');

    container.innerHTML = `
        <div class="welcome-card">
            <h2>Selamat Datang, ${escapeHtml(AppState.profile?.full_name || 'Super Admin')}</h2>
            <p>Business Management System PT Trimadara Karya Nusantara — Kelola pengumuman, profil perusahaan, manpower, proyek, laporan kegiatan, dan FAT secara terpusat.</p>
        </div>
        <div class="stats-grid">
            <div class="stat-card accent-blue"><span>Total Man Power</span><strong>${totalManpower}</strong><div class="stat-note">Akun &amp; karyawan terdaftar</div></div>
            <div class="stat-card"><span>Proyek Aktif</span><strong>${activeProjects}</strong><div class="stat-note">Total ${projects.length} proyek</div></div>
            <div class="stat-card accent-green"><span>Total Invoice</span><strong>${formatRupiah(totalInvoice)}</strong><div class="stat-note">${invoices.length} invoice</div></div>
            <div class="stat-card accent-amber"><span>Total Pengeluaran</span><strong>${formatRupiah(totalExpense)}</strong><div class="stat-note">${expenses.length} pengajuan</div></div>
        </div>
        <div class="dashboard-panel">
            <div class="section-header-row">
                <h3>Pengumuman &amp; Aktivitas Terbaru</h3>
                <button type="button" class="btn btn-secondary btn-sm" onclick="window.BMS.navigateTo('activity')">Lihat Semua</button>
            </div>
            ${publishedAnn.length ? `
                <ul class="activity-list">
                    ${publishedAnn.slice(0, 5).map(a => `
                        <li class="activity-item">
                            <div>
                                <strong>${escapeHtml(a.title)}</strong>
                                <div class="activity-meta">${escapeHtml(a.category || 'Umum')} • ${formatDateID(a.announcement_date)} • Oleh ${escapeHtml(a.sender_name || '-')}</div>
                            </div>
                            <span class="badge badge-blue">${escapeHtml(a.target_audience || 'Semua')}</span>
                        </li>
                    `).join('')}
                </ul>
            ` : `<div class="empty-state">Belum ada pengumuman yang dipublikasikan.</div>`}
        </div>
    `;
}

function renderAnnouncementsPage(container) {
    const list = AppState.cache.announcements;
    container.innerHTML = `
        <div class="page-heading">
            <div><h2>Aktivitas Perusahaan &amp; Pengumuman</h2><p>Pusat informasi resmi PT Trimadara Karya Nusantara</p></div>
            ${AppState.isSuperAdmin ? `<button type="button" class="btn btn-primary" id="btnNewAnnouncement">+ Buat Pengumuman</button>` : ''}
        </div>
        <div class="announcement-grid">
            ${list.length ? list.map(a => `
                <div class="announcement-card ${a.status === 'draft' ? 'is-draft' : ''}">
                    <div class="announcement-meta-row">
                        <span class="badge ${a.status === 'published' ? 'badge-green' : 'badge-amber'}">${escapeHtml(a.status)}</span>
                        <span>${formatDateID(a.announcement_date)}</span>
                    </div>
                    <div class="announcement-title">${escapeHtml(a.title)}</div>
                    <div class="announcement-body">${escapeHtml(a.content)}</div>
                    <div class="announcement-footer">
                        <span class="cell-sub">${escapeHtml(a.sender_name || '-')} • ${escapeHtml(a.target_audience || 'Semua')}</span>
                        <div class="cell-actions">
                            <button type="button" class="btn btn-whatsapp btn-xs" onclick="window.BMS.shareAnnouncementWA('${a.id}')">WhatsApp</button>
                            ${AppState.isSuperAdmin ? `<button type="button" class="btn btn-danger btn-xs" onclick="window.BMS.deleteAnnouncement('${a.id}')">Hapus</button>` : ''}
                        </div>
                    </div>
                </div>
            `).join('') : `<div class="dashboard-panel"><div class="empty-state">Belum ada pengumuman.</div></div>`}
        </div>
    `;

    document.getElementById('btnNewAnnouncement')?.addEventListener('click', () => {
        openModal('Buat Pengumuman Baru', `
            <form id="announcementForm">
                <div class="form-group"><label>Judul</label><input type="text" id="annTitle" required></div>
                <div class="form-grid">
                    <div class="form-group"><label>Kategori</label><input type="text" id="annCategory" value="Umum"></div>
                    <div class="form-group"><label>Target Audiens</label><select id="annAudience"><option>Semua</option><option>Manajemen</option><option>Karyawan</option><option>FAT</option></select></div>
                </div>
                <div class="form-group"><label>Isi Pengumuman</label><textarea id="annContent" required></textarea></div>
                <div class="form-grid">
                    <div class="form-group"><label>Status</label><select id="annStatus"><option value="published">Publikasikan</option><option value="draft">Simpan Draf</option></select></div>
                    <div class="form-group"><label style="display:flex;align-items:center;gap:8px;margin-top:24px;"><input type="checkbox" id="annWA"> Kirim ke WhatsApp</label></div>
                </div>
                <div class="form-actions"><button type="submit" class="btn btn-primary">Simpan</button></div>
            </form>
        `);
        document.getElementById('announcementForm')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const payload = {
                title: document.getElementById('annTitle').value.trim(),
                category: document.getElementById('annCategory').value.trim() || 'Umum',
                target_audience: document.getElementById('annAudience').value,
                content: document.getElementById('annContent').value.trim(),
                status: document.getElementById('annStatus').value,
                send_whatsapp: document.getElementById('annWA').checked,
                sender_name: AppState.profile?.full_name || 'Super Admin',
                created_by: AppState.user?.id
            };
            const { error } = await supabaseClient.from('announcements').insert([payload]);
            if (error) return showToast(error.message, 'error');
            closeModal();
            showToast('Pengumuman disimpan.', 'success');
            if (payload.send_whatsapp && payload.status === 'published') {
                const txt = `*${payload.title}*\n\n${payload.content}`;
                window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener,noreferrer');
            }
            navigateTo('activity');
        });
    });
}

function renderCompanyProfile(container) {
    const docs = AppState.cache.companyDocs;
    container.innerHTML = `
        <div class="page-heading">
            <div><h2>Company Profile</h2><p>PT Trimadara Karya Nusantara — Legalitas &amp; Dokumen Resmi</p></div>
        </div>
        <div class="dashboard-panel">
            <div class="section-header-row">
                <h3>Dokumen Legalitas (NIB, NPWP, Akta, AHU)</h3>
                ${(AppState.isSuperAdmin || AppState.role === 'direktur') ? `<button type="button" class="btn btn-primary btn-sm" id="btnUploadCompDoc">+ Unggah Dokumen</button>` : ''}
            </div>
            <div class="company-docs-grid">
                ${docs.length ? docs.map(d => `
                    <div class="company-doc-card">
                        <div class="company-doc-type">${escapeHtml(d.doc_type)}</div>
                        <strong>${escapeHtml(d.doc_title)}</strong>
                        <div class="company-doc-number">${escapeHtml(d.doc_number || '-')}</div>
                        <span class="cell-sub">${escapeHtml(d.file_name || '')}</span>
                    </div>
                `).join('') : `<div class="empty-state">Belum ada dokumen legalitas diunggah.</div>`}
            </div>
        </div>
    `;

    document.getElementById('btnUploadCompDoc')?.addEventListener('click', () => {
        openModal('Unggah Dokumen Perusahaan', `
            <form id="compDocForm">
                <div class="form-grid">
                    <div class="form-group"><label>Jenis</label><select id="docType"><option value="nib">NIB</option><option value="npwp">NPWP</option><option value="akta">Akta</option><option value="ahu">AHU</option><option value="lainnya">Lainnya</option></select></div>
                    <div class="form-group"><label>Nomor Dokumen</label><input type="text" id="docNumber"></div>
                </div>
                <div class="form-group"><label>Judul Dokumen</label><input type="text" id="docTitle" required></div>
                <div class="form-group"><label>File</label><input type="file" id="docFile" required></div>
                <div class="form-actions"><button type="submit" class="btn btn-primary">Unggah</button></div>
            </form>
        `);
        document.getElementById('compDocForm')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const file = document.getElementById('docFile').files[0];
            const docType = document.getElementById('docType').value;
            const uploaded = await uploadFileToBucket('company-docs', `legal/${docType}`, file);
            if (!uploaded) return;
            const { error } = await supabaseClient.from('company_documents').insert([{
                doc_type: docType,
                doc_title: document.getElementById('docTitle').value.trim(),
                doc_number: document.getElementById('docNumber').value.trim(),
                file_path: uploaded.path,
                file_name: uploaded.name,
                uploaded_by: AppState.user?.id
            }]);
            if (error) return showToast(error.message, 'error');
            closeModal();
            showToast('Dokumen tersimpan.', 'success');
            navigateTo('company');
        });
    });
}

function renderManpowerPage(container) {
    const rows = AppState.cache.employees.length ? AppState.cache.employees : AppState.cache.profiles;
    container.innerHTML = `
        <div class="page-heading"><div><h2>Management Manpower</h2><p>Total Man Power: ${rows.length}</p></div></div>
        <div class="dashboard-panel">
            <div class="table-wrapper">
                <table class="data-table">
                    <thead><tr><th>Nama</th><th>Role / Posisi</th><th>Departemen</th><th>Status</th></tr></thead>
                    <tbody>
                        ${rows.map(r => `
                            <tr>
                                <td><strong>${escapeHtml(r.full_name || r.email || '-')}</strong></td>
                                <td>${escapeHtml(r.position || formatRoleLabel(r.role))}</td>
                                <td>${escapeHtml(r.department || '-')}</td>
                                <td><span class="badge ${r.is_active === false ? 'badge-red' : 'badge-green'}">${r.is_active === false ? 'Nonaktif' : 'Aktif'}</span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderProjectPage(container) {
    const projects = AppState.cache.projects;
    container.innerHTML = `
        <div class="page-heading">
            <div><h2>Management Project</h2><p>Daftar proyek PT Trimadara Karya Nusantara</p></div>
            ${(AppState.isSuperAdmin || AppState.role === 'direktur') ? `<button type="button" class="btn btn-primary" id="btnNewProject">+ Proyek Baru</button>` : ''}
        </div>
        <div class="dashboard-panel">
            <div class="table-wrapper">
                <table class="data-table">
                    <thead><tr><th>Nama Proyek</th><th>Klien / Mitra</th><th>Nilai</th><th>Status</th></tr></thead>
                    <tbody>
                        ${projects.length ? projects.map(p => `
                            <tr>
                                <td><strong>${escapeHtml(p.name || p.title || '-')}</strong></td>
                                <td>${escapeHtml(p.client_name || p.partner_parties || '-')}</td>
                                <td>${formatRupiah(p.budget || p.contract_value || 0)}</td>
                                <td><span class="badge badge-blue">${escapeHtml(p.status || 'aktif')}</span></td>
                            </tr>
                        `).join('') : `<tr><td colspan="4" class="empty-state">Belum ada data proyek.</td></tr>`}
                    </tbody>
                </table>
            </div>
        </div>
    `;
    document.getElementById('btnNewProject')?.addEventListener('click', () => {
        openModal('Tambah Proyek', `
            <form id="projForm">
                <div class="form-group"><label>Nama Proyek</label><input type="text" id="projName" required></div>
                <div class="form-grid">
                    <div class="form-group"><label>Klien / Mitra</label><input type="text" id="projClient"></div>
                    <div class="form-group"><label>Nilai Anggaran (IDR)</label><input type="number" id="projBudget" value="0"></div>
                </div>
                <div class="form-actions"><button type="submit" class="btn btn-primary">Simpan</button></div>
            </form>
        `);
        document.getElementById('projForm')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const { error } = await supabaseClient.from('projects').insert([{
                name: document.getElementById('projName').value.trim(),
                client_name: document.getElementById('projClient').value.trim(),
                budget: Number(document.getElementById('projBudget').value) || 0,
                status: 'aktif'
            }]);
            if (error) return showToast(error.message, 'error');
            closeModal();
            showToast('Proyek ditambahkan.', 'success');
            navigateTo('project');
        });
    });
}

function renderEmployeeReportsPage(container) {
    const acts = AppState.cache.activities;
    container.innerHTML = `
        <div class="page-heading">
            <div><h2>Laporan Kegiatan</h2><p>Aktivitas, event, perjalanan dinas &amp; laporan lapangan</p></div>
            <button type="button" class="btn btn-primary" id="btnNewActivity">+ Buat Laporan</button>
        </div>
        <div class="dashboard-panel">
            <div class="table-wrapper">
                <table class="data-table">
                    <thead><tr><th>Tanggal</th><th>Jenis</th><th>Judul</th><th>Pelapor</th><th>Status</th></tr></thead>
                    <tbody>
                        ${acts.length ? acts.map(a => `
                            <tr>
                                <td>${formatDateID(a.activity_date)}</td>
                                <td><span class="activity-type-pill ${escapeHtml(a.activity_type)}">${escapeHtml(a.activity_type)}</span></td>
                                <td><strong>${escapeHtml(a.title)}</strong></td>
                                <td>${escapeHtml(a.user_name || '-')}</td>
                                <td><span class="badge badge-blue">${escapeHtml(a.status)}</span></td>
                            </tr>
                        `).join('') : `<tr><td colspan="5" class="empty-state">Belum ada laporan kegiatan.</td></tr>`}
                    </tbody>
                </table>
            </div>
        </div>
    `;
    document.getElementById('btnNewActivity')?.addEventListener('click', () => {
        openModal('Buat Laporan Kegiatan', `
            <form id="actForm">
                <div class="form-grid">
                    <div class="form-group"><label>Jenis</label><select id="actType"><option value="aktivitas">Aktivitas</option><option value="event">Event</option><option value="perjalanan_dinas">Perjalanan Dinas</option><option value="lapangan">Laporan Lapangan</option></select></div>
                    <div class="form-group"><label>Tanggal</label><input type="date" id="actDate" value="${new Date().toISOString().split('T')[0]}"></div>
                </div>
                <div class="form-group"><label>Judul</label><input type="text" id="actTitle" required></div>
                <div class="form-group"><label>Lokasi</label><input type="text" id="actLoc"></div>
                <div class="form-group"><label>Deskripsi</label><textarea id="actDesc"></textarea></div>
                <div class="form-actions"><button type="submit" class="btn btn-primary">Kirim Laporan</button></div>
            </form>
        `);
        document.getElementById('actForm')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const { error } = await supabaseClient.from('employee_activities').insert([{
                user_id: AppState.user.id,
                user_name: AppState.profile?.full_name || 'Karyawan',
                activity_type: document.getElementById('actType').value,
                activity_date: document.getElementById('actDate').value,
                title: document.getElementById('actTitle').value.trim(),
                location: document.getElementById('actLoc').value.trim(),
                description: document.getElementById('actDesc').value.trim(),
                status: 'submitted'
            }]);
            if (error) return showToast(error.message, 'error');
            closeModal();
            showToast('Laporan terkirim.', 'success');
            navigateTo('empReports');
        });
    });
}

function renderFinancePage(container) {
    const invoices = AppState.cache.invoices;
    const expenses = AppState.cache.expenses;
    container.innerHTML = `
        <div class="page-heading"><div><h2>Finance, Accounting &amp; Tax (FAT)</h2><p>Invoice, pengeluaran &amp; kontrol akses</p></div></div>
        <div class="dashboard-panel">
            <h3>Daftar Invoice (${invoices.length})</h3>
            <div class="table-wrapper">
                <table class="data-table">
                    <thead><tr><th>No. Invoice</th><th>Klien</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead>
                    <tbody>
                        ${invoices.length ? invoices.map(inv => `
                            <tr>
                                <td><strong>${escapeHtml(inv.invoice_no)}</strong></td>
                                <td>${escapeHtml(inv.client_name)}</td>
                                <td>${formatRupiah(inv.total_amount)}</td>
                                <td><span class="badge badge-blue">${escapeHtml(inv.status)}</span></td>
                                <td>${AppState.isSuperAdmin ? `<button type="button" class="btn btn-danger btn-xs" onclick="window.BMS.deleteInvoice('${inv.id}')">Hapus</button>` : '-'}</td>
                            </tr>
                        `).join('') : `<tr><td colspan="5" class="empty-state">Belum ada invoice.</td></tr>`}
                    </tbody>
                </table>
            </div>
        </div>
        <div class="dashboard-panel">
            <h3>Pengajuan Pengeluaran / Reimbursement (${expenses.length})</h3>
            <div class="table-wrapper">
                <table class="data-table">
                    <thead><tr><th>Tanggal</th><th>Pemohon</th><th>Kategori</th><th>Jumlah</th><th>Status</th></tr></thead>
                    <tbody>
                        ${expenses.length ? expenses.map(ex => `
                            <tr>
                                <td>${formatDateID(ex.expense_date)}</td>
                                <td>${escapeHtml(ex.requester_name)}</td>
                                <td>${escapeHtml(ex.category)}</td>
                                <td>${formatRupiah(ex.amount)}</td>
                                <td><span class="badge badge-amber">${escapeHtml(ex.status)}</span></td>
                            </tr>
                        `).join('') : `<tr><td colspan="5" class="empty-state">Belum ada pengeluaran.</td></tr>`}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderReportsPage(container) {
    const { employees, projects, invoices, expenses, activities } = AppState.cache;
    container.innerHTML = `
        <div class="page-heading"><div><h2>Rekap Laporan</h2><p>Ringkasan performa &amp; operasional</p></div></div>
        <div class="stats-grid">
            <div class="stat-card"><span>Man Power</span><strong>${employees.length}</strong></div>
            <div class="stat-card"><span>Proyek</span><strong>${projects.length}</strong></div>
            <div class="stat-card"><span>Invoice</span><strong>${invoices.length}</strong></div>
            <div class="stat-card"><span>Laporan Kegiatan</span><strong>${activities.length}</strong></div>
        </div>
        <div class="dashboard-panel">
            <p class="system-info-text">
                <strong>Total Nilai Invoice:</strong> ${formatRupiah(invoices.reduce((s, r) => s + (Number(r.total_amount) || 0), 0))}<br>
                <strong>Total Pengeluaran:</strong> ${formatRupiah(expenses.reduce((s, r) => s + (Number(r.amount) || 0), 0))}
            </p>
        </div>
    `;
}

function renderProfilePage(container) {
    const p = AppState.profile || {};
    container.innerHTML = `
        <div class="page-heading"><div><h2>Profil Saya</h2><p>Biodata &amp; pengaturan akun</p></div></div>
        <div class="dashboard-panel">
            <form id="profileForm">
                <div class="form-grid">
                    <div class="form-group"><label>Nama Lengkap</label><input type="text" value="${escapeHtml(p.full_name || '')}" disabled></div>
                    <div class="form-group"><label>Jenis Kelamin</label><select id="profGender"><option value="">-</option><option value="Laki-laki" ${p.gender === 'Laki-laki' ? 'selected' : ''}>Laki-laki</option><option value="Perempuan" ${p.gender === 'Perempuan' ? 'selected' : ''}>Perempuan</option></select></div>
                    <div class="form-group"><label>Tempat Lahir</label><input type="text" id="profBirthPlace" value="${escapeHtml(p.birth_place || '')}"></div>
                    <div class="form-group"><label>Tanggal Lahir</label><input type="date" id="profBirthDate" value="${escapeHtml(p.birth_date || '')}"></div>
                </div>
                <div class="form-group"><label>Alamat</label><textarea id="profAddress">${escapeHtml(p.address || '')}</textarea></div>
                <div class="form-actions"><button type="submit" class="btn btn-primary">Simpan Profil</button></div>
            </form>
        </div>
    `;
    document.getElementById('profileForm')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const { error } = await supabaseClient.from('profiles').update({
            gender: document.getElementById('profGender').value || null,
            birth_place: document.getElementById('profBirthPlace').value.trim() || null,
            birth_date: document.getElementById('profBirthDate').value || null,
            address: document.getElementById('profAddress').value.trim() || null
        }).eq('id', AppState.user.id);
        if (error) return showToast(error.message, 'error');
        showToast('Profil diperbarui.', 'success');
        await loadCurrentUser();
        renderProfilePage(container);
    });
}

function renderSettingsPage(container) {
    if (!AppState.isSuperAdmin) {
        container.innerHTML = `<div class="dashboard-panel"><div class="inline-notice error">Hanya Super Admin yang dapat mengakses Setting Akun.</div></div>`;
        return;
    }
    const users = AppState.cache.profiles;
    container.innerHTML = `
        <div class="page-heading"><div><h2>Setting Akun</h2><p>Kelola role &amp; status pengguna</p></div></div>
        <div class="dashboard-panel">
            <div class="table-wrapper">
                <table class="data-table">
                    <thead><tr><th>Nama</th><th>Role</th><th>Status</th></tr></thead>
                    <tbody>
                        ${users.map(u => `
                            <tr>
                                <td><strong>${escapeHtml(u.full_name || u.email || '-')}</strong></td>
                                <td><span class="badge badge-blue">${escapeHtml(formatRoleLabel(u.role))}</span></td>
                                <td><span class="badge ${u.is_active === false ? 'badge-red' : 'badge-green'}">${u.is_active === false ? 'Nonaktif' : 'Aktif'}</span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// ------------------ ACTIONS ------------------
async function deleteAnnouncement(id) {
    if (!AppState.isSuperAdmin || !confirm('Hapus pengumuman ini?')) return;
    const { error } = await supabaseClient.from('announcements').delete().eq('id', id);
    if (error) return showToast(error.message, 'error');
    showToast('Pengumuman dihapus.', 'success');
    navigateTo('activity');
}

function shareAnnouncementWA(id) {
    const a = AppState.cache.announcements.find(x => x.id === id);
    if (!a) return;
    const txt = `*${a.title}*\nKategori: ${a.category || 'Umum'}\n\n${a.content}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener,noreferrer');
}

async function deleteInvoice(id) {
    if (!AppState.isSuperAdmin || !confirm('Hapus invoice secara permanen?')) return;
    const { error } = await supabaseClient.from('fat_invoices').delete().eq('id', id);
    if (error) return showToast(error.message, 'error');
    showToast('Invoice dihapus.', 'success');
    navigateTo('finance');
}

// ------------------ INIT ------------------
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

document.addEventListener('DOMContentLoaded', async () => {
    applyTheme(AppState.theme);

    document.getElementById('loginForm')?.addEventListener('submit', handleLoginSubmit);
    document.getElementById('forgotPasswordForm')?.addEventListener('submit', handleForgotPasswordSubmit);
    document.getElementById('recoveryForm')?.addEventListener('submit', handleRecoverySubmit);
    document.getElementById('logoutButton')?.addEventListener('click', handleLogout);

    document.getElementById('forgotPasswordLink')?.addEventListener('click', () => switchAuthView('forgotPasswordView'));
    document.getElementById('backToLoginFromForgot')?.addEventListener('click', () => switchAuthView('loginView'));
    document.getElementById('cancelRecoveryButton')?.addEventListener('click', () => switchAuthView('loginView'));

    bindPasswordToggle('togglePassword', 'password');
    bindPasswordToggle('toggleNewPassword', 'newPassword');
    bindPasswordToggle('toggleConfirmPassword', 'confirmPassword');

    document.getElementById('loginThemeToggle')?.addEventListener('click', () => applyTheme(AppState.theme === 'dark' ? 'light' : 'dark'));
    document.getElementById('appThemeToggle')?.addEventListener('click', () => applyTheme(AppState.theme === 'dark' ? 'light' : 'dark'));

    document.querySelectorAll('.sidebar-menu .menu-item[data-page]').forEach(btn => {
        btn.addEventListener('click', () => navigateTo(btn.dataset.page));
    });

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
    document.getElementById('appModalClose')?.addEventListener('click', closeModal);

    if (supabaseClient) {
        const profile = await loadCurrentUser();
        if (profile) showAppPage(profile);
        else showLoginPage();
    } else {
        showLoginPage();
    }
});

window.BMS = {
    AppState,
    navigateTo,
    deleteAnnouncement,
    shareAnnouncementWA,
    deleteInvoice
};
