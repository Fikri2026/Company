// =================================================================
// PT TRIMADARA KARYA NUSANTARA - BUSINESS MANAGEMENT SYSTEM v2.1
// File: script.js (Terintegrasi dengan 03_upgrade_v2_1_bms.sql)
// Fitur: Auto-logout 10 menit, Pengumuman + WhatsApp, Aktivitas Karyawan,
//        Dokumen Company (NIB/NPWP), Gender & Riwayat Terstruktur,
//        Hapus Invoice khusus Super Admin, TTD Direktur Otomatis
// =================================================================

// 1. KONFIGURASI SUPABASE (Ganti dengan Project URL & Anon Key Anda jika belum)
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

function showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;';
        document.body.appendChild(container);
    }
    const colors = {
        success: '#16a34a',
        error: '#dc2626',
        warning: '#d97706',
        info: '#2563eb'
    };
    const toast = document.createElement('div');
    toast.style.cssText = `background:${colors[type] || colors.info};color:#fff;padding:12px 18px;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,0.15);font-size:14px;max-width:340px;transition:opacity 0.3s;`;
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
        showToast('Sesi berakhir karena tidak ada aktivitas selama 10 menit.', 'warning');
        await handleLogout();
    }, AppState.inactivityLimitMs);
}

function initInactivityTracker() {
    // Sembunyikan timer hitung mundur di UI jika ada
    const countdownEl = document.getElementById('session-countdown');
    if (countdownEl) countdownEl.style.display = 'none';

    ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach(evt => {
        document.addEventListener(evt, resetInactivityTimer, { passive: true });
    });
    resetInactivityTimer();
}

// 5. AUTENTIKASI & ROLE CHECK
async function loadCurrentUser() {
    if (!supabaseClient) return null;
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error || !session) return null;

    AppState.user = session.user;
    const { data: profile, error: profErr } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single();

    if (profErr || !profile) return null;
    AppState.profile = profile;
    AppState.role = profile.role || 'karyawan';
    AppState.isSuperAdmin = AppState.role === 'super_admin';
    AppState.isManagement = ['super_admin', 'komisaris_utama', 'komisaris', 'direktur'].includes(AppState.role);
    AppState.isFatSpv = AppState.isSuperAdmin || Boolean(profile.is_fat_spv) ||
        (/fat|finance|keuangan|accounting|tax/i.test(profile.department || '') &&
         /spv|supervisor|manager|head|lead/i.test(profile.position || ''));

    // Terapkan judul Business Management System
    document.title = 'Business Management System — PT Trimadara Karya Nusantara';
    const brandTitles = document.querySelectorAll('.app-title, .brand-subtitle');
    brandTitles.forEach(el => {
        el.textContent = el.textContent.replace(/Corporate Management System/gi, 'Business Management System');
    });

    initInactivityTracker();
    return profile;
}

async function handleLogout() {
    if (AppState.inactivityTimer) clearTimeout(AppState.inactivityTimer);
    if (supabaseClient) await supabaseClient.auth.signOut();
    AppState.user = null;
    AppState.profile = null;
    window.location.href = 'index.html';
}

// 6. UPLOAD FILE HELPER (STORAGE SUPABASE)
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

// 7. MODUL PENGUMUMAN & RECENT ACTIVITY (SUPER ADMIN -> SIDEBAR MENU)
async function fetchAnnouncements() {
    if (!supabaseClient) return [];
    const { data, error } = await supabaseClient
        .from('announcements')
        .select('*')
        .order('announcement_date', { ascending: false })
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error fetchAnnouncements:', error);
        return [];
    }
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
        if (uploaded) {
            attachmentData = {
                attachment_path: uploaded.path,
                attachment_name: uploaded.name
            };
        }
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
    if (error) {
        showToast(`Gagal menyimpan pengumuman: ${error.message}`, 'error');
        return false;
    }

    showToast(row.status === 'published' ? 'Pengumuman dipublikasikan.' : 'Pengumuman disimpan sebagai draf.', 'success');

    // Opsi kirim WhatsApp (membuka WhatsApp Web / App dengan pesan terformat)
    if (row.send_whatsapp && row.status === 'published') {
        const waText = `*${row.title}*\nKategori: ${row.category} | Tanggal: ${formatDateID(row.announcement_date)}\nPengirim: ${row.sender_name}\n\n${row.content}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, '_blank', 'noopener,noreferrer');
    }
    return true;
}

// 8. MODUL COMPANY PROFILE: DOKUMEN LEGAL (NIB / NPWP / AKTA / AHU)
async function fetchCompanyDocuments() {
    if (!supabaseClient) return [];
    const { data, error } = await supabaseClient
        .from('company_documents')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) {
        console.error('Error fetchCompanyDocuments:', error);
        return [];
    }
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

    if (error) {
        showToast(`Gagal menyimpan metadata dokumen: ${error.message}`, 'error');
        return false;
    }
    showToast(`Dokumen ${docTitle} berhasil diunggah.`, 'success');
    return true;
}

// 9. MODUL KARYAWAN: AKTIVITAS, EVENT, PERJALANAN DINAS & LAPANGAN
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
    if (error) {
        console.error('Error fetchEmployeeActivities:', error);
        return [];
    }
    return data || [];
}

async function saveEmployeeActivity(payload, attachmentFile = null) {
    if (!supabaseClient || !AppState.user) return false;
    let attachmentData = {};
    if (attachmentFile) {
        const uploaded = await uploadFileToBucket('employee-docs', `${AppState.user.id}/activities`, attachmentFile);
        if (uploaded) {
            attachmentData = {
                attachment_path: uploaded.path,
                attachment_name: uploaded.name
            };
        }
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
    if (error) {
        showToast(`Gagal menyimpan laporan: ${error.message}`, 'error');
        return false;
    }
    showToast('Laporan aktivitas berhasil disimpan.', 'success');
    return true;
}

// 10. MODUL PROFIL SAYA (GENDER, PENDIDIKAN, PENGALAMAN KERJA, TTD DIREKTUR)
async function updateOwnProfileBiodata(payload) {
    if (!supabaseClient || !AppState.user) return false;
    const updateData = {
        gender: payload.gender || null,
        birth_place: payload.birth_place || null,
        birth_date: payload.birth_date || null,
        address: payload.address || null,
        religion: payload.religion || null,
        education_history: payload.education_history || null,
        education_json: Array.isArray(payload.education_json) ? payload.education_json : [],
        work_experience_json: Array.isArray(payload.work_experience_json) ? payload.work_experience_json : [],
        document_labels_json: payload.document_labels_json || {}
    };

    const { error } = await supabaseClient
        .from('profiles')
        .update(updateData)
        .eq('id', AppState.user.id);

    if (error) {
        showToast(`Gagal memperbarui profil: ${error.message}`, 'error');
        return false;
    }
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

    if (error) {
        showToast(`Gagal menyimpan tanda tangan: ${error.message}`, 'error');
        return false;
    }
    if (AppState.profile) AppState.profile.signature_path = uploaded.path;
    showToast('Tanda tangan berhasil disimpan untuk invoice otomatis.', 'success');
    return true;
}

// 11. MODUL FAT INVOICE: HAPUS KHUSUS SUPER ADMIN & TTD DIREKTUR OTOMATIS
async function deleteFatInvoice(invoiceId) {
    if (!AppState.isSuperAdmin) {
        showToast('Akses ditolak: Hanya Super Admin yang dapat menghapus invoice.', 'error');
        return false;
    }
    if (!confirm('Yakin ingin menghapus invoice ini secara permanen?')) return false;

    const { error } = await supabaseClient
        .from('fat_invoices')
        .delete()
        .eq('id', invoiceId);

    if (error) {
        showToast(`Gagal menghapus invoice: ${error.message}`, 'error');
        return false;
    }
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

// 12. INISIALISASI SAAT HALAMAN DIMUAT
document.addEventListener('DOMContentLoaded', async () => {
    if (supabaseClient) {
        const profile = await loadCurrentUser();
        if (profile) {
            console.log(`[BMS TKN] Login sebagai ${profile.full_name} (${profile.role})`);
        }
    }
});

// Ekspor fungsi ke window agar mudah dipanggil dari HTML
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
