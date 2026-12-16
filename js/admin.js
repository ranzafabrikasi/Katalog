const adminSupabase = window.supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY);
let githubMediaCache = [], selectedMediaPaths = [], mediaPickerTarget = null, currentProductImages = [];

function adminToast(msg, type = 'success') {
    const c = document.getElementById('toast-container'), el = document.createElement('div');
    el.className = `toast ${type}`; el.textContent = msg; c.appendChild(el);
    setTimeout(() => el.remove(), 3200);
}

async function checkAuth() {
    const { data: { session } } = await adminSupabase.auth.getSession();
    if (session) {
        document.getElementById('admin-login-screen').classList.add('hidden');
        document.getElementById('admin-dashboard').classList.remove('hidden');
        document.getElementById('admin-user-badge').textContent = session.user.email;
        loadTab('products', '1. Ürünler & Fiyatlar');
    } else {
        document.getElementById('admin-login-screen').classList.remove('hidden');
        document.getElementById('admin-dashboard').classList.add('hidden');
    }
}

document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await adminSupabase.auth.signInWithPassword({ email: document.getElementById('admin-email').value, password: document.getElementById('admin-password').value });
    if (error) adminToast('Giriş başarısız: ' + error.message, 'error'); else checkAuth();
});
document.getElementById('admin-logout-btn').addEventListener('click', async () => { await adminSupabase.auth.signOut(); checkAuth(); });
document.querySelectorAll('.menu-item').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('.menu-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); document.querySelector('.sidebar').classList.remove('open');
    loadTab(btn.dataset.tab, btn.textContent);
}));
document.getElementById('mobile-menu-toggle').addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('open'));

async function loadTab(tab, titleText) {
    if (titleText) document.getElementById('current-tab-title').textContent = titleText;
    const area = document.getElementById('tab-content-area'); area.innerHTML = '<p>Yükleniyor...</p>';
    if (tab === 'products') return renderProductsTab(area);
    if (tab === 'categories') return renderCategoriesTab(area);
    if (tab === 'mattresses') return renderMattressesTab(area);
    if (tab === 'locations') return renderLocationsTab(area);
    if (tab === 'media-social') return renderSocialMediaTab(area);
    if (tab === 'settings') return renderSettingsTab(area);
    if (tab === 'visitors') return renderVisitorsTab(area);
}

// 1. ÜRÜNLER & FİYATLAR
async function renderProductsTab(area) {
    const [{ data: products }, { data: categories }] = await Promise.all([
        adminSupabase.from('products').select('*').order('sort_order'),
        adminSupabase.from('categories').select('*')
    ]);
    const catMap = {}; (categories || []).forEach(c => catMap[c.id] = c.name);
    area.innerHTML = `
        <div style="margin-bottom:14px;"><button class="btn btn-primary" onclick="openProductModal()">+ Yeni Ürün Ekle</button></div>
        <div class="table-responsive"><table class="admin-table">
            <thead><tr><th>Fotoğraf</th><th>Sıra</th><th>Ürün Adı</th><th>Kategori</th><th>Durum</th><th>İşlemler</th></tr></thead>
            <tbody>${(products || []).map(p => `
                <tr>
                    <td><img src="${(p.images && p.images[0]) || ''}" class="thumb-img" onerror="this.style.display='none'"></td>
                    <td>${p.sort_order}</td><td><strong>${p.name}</strong></td><td>${catMap[p.category_id] || '-'}</td><td>${p.is_active ? 'Aktif' : 'Gizli'}</td>
                    <td style="display:flex; gap:6px;">
                        <button class="btn btn-outline btn-sm" onclick="editProduct('${p.id}')">Düzenle</button>
                        <button class="btn btn-secondary btn-sm" onclick="duplicateProduct('${p.id}')">Kopyala</button>
                        <button class="btn btn-danger btn-sm" onclick="deleteProduct('${p.id}')">Sil</button>
                    </td>
                </tr>`).join('')}
            </tbody>
        </table></div>`;
}

async function openProductModal(productData = null, isCopy = false) {
    const { data: categories } = await adminSupabase.from('categories').select('*').order('sort_order');
    document.getElementById('edit-prod-category').innerHTML = (categories || []).map(c => `<option value="${c.id}">${c.name}</option>`).join('');
    document.getElementById('product-editor-form').reset();
    document.getElementById('edit-prod-id').value = (productData && !isCopy) ? productData.id : '';
    document.getElementById('product-modal-title').textContent = productData ? (isCopy ? 'Ürünü Kopyala' : 'Ürünü Düzenle') : 'Yeni Ürün Ekle';
    ['istanbul', 'yakin', 'sehir_disi', 'uzak'].forEach(r => {
        const p1 = document.getElementById(`price-q1-${r}`), p2 = document.getElementById(`price-q2-${r}`);
        if (p1) p1.value = 0; if (p2) p2.value = 0;
    });
    const dt = document.getElementById('edit-prod-discount-tier'); if (dt) dt.value = 'tam';
    if (productData) {
        document.getElementById('edit-prod-name').value = isCopy ? productData.name + ' (Kopya)' : productData.name;
        document.getElementById('edit-prod-category').value = productData.category_id || '';
        document.getElementById('edit-prod-sort').value = productData.sort_order || 0;
        document.getElementById('edit-prod-active').value = String(productData.is_active); document.getElementById('edit-prod-discount-tier').value = productData.discount_tier || 'tam';
        document.getElementById('edit-q1-name').value = productData.quality_1_name || 'Standart Kalite';
        document.getElementById('edit-q1-desc').value = productData.quality_1_desc || '';
        document.getElementById('edit-q2-name').value = productData.quality_2_name || 'Premium Kalite';
        document.getElementById('edit-q2-desc').value = productData.quality_2_desc || '';
        currentProductImages = [...(productData.images || [])];
        const [{ data: prices }, { data: discounts }] = await Promise.all([
            adminSupabase.from('product_prices').select('*').eq('product_id', productData.id),
            adminSupabase.from('product_discounts').select('*').eq('product_id', productData.id)
        ]);
        (prices || []).forEach(pr => { const el = document.getElementById(`price-q${pr.quality_index}-${pr.region_code}`); if (el) el.value = pr.price; });
        (discounts || []).forEach(dc => {
            const b = document.getElementById(`disc-q${dc.quality_index}-below-${dc.region_code}`), a = document.getElementById(`disc-q${dc.quality_index}-above-${dc.region_code}`);
            if (b) b.value = dc.discount_below_threshold; if (a) a.value = dc.discount_above_threshold;
        });
    } else currentProductImages = [];
    renderSelectedProductImages(); document.getElementById('product-editor-modal').classList.remove('hidden');
}
function closeProductModal() { document.getElementById('product-editor-modal').classList.add('hidden'); }
function renderSelectedProductImages() {
    document.getElementById('edit-prod-images-list').innerHTML = currentProductImages.map((img, idx) => `
        <div class="sel-img-card"><img src="${img}">
            <div class="sel-img-actions">
                <button type="button" onclick="moveProductImage(${idx}, -1)">◀</button>
                <button type="button" onclick="removeProductImage(${idx})" style="color:red;">✕</button>
                <button type="button" onclick="moveProductImage(${idx}, 1)">▶</button>
            </div>
        </div>`).join('');
}
function moveProductImage(idx, dir) { const n = idx + dir; if (n < 0 || n >= currentProductImages.length) return; [currentProductImages[idx], currentProductImages[n]] = [currentProductImages[n], currentProductImages[idx]]; renderSelectedProductImages(); }
function removeProductImage(idx) { currentProductImages.splice(idx, 1); renderSelectedProductImages(); }
async function editProduct(id) { const { data } = await adminSupabase.from('products').select('*').eq('id', id).single(); if (data) openProductModal(data, false); }
async function duplicateProduct(id) { const { data } = await adminSupabase.from('products').select('*').eq('id', id).single(); if (data) openProductModal(data, true); }
async function deleteProduct(id) { if (!confirm('Bu ürünü silmek istediğinize emin misiniz?')) return; await adminSupabase.from('products').delete().eq('id', id); adminToast('Ürün silindi.'); renderProductsTab(document.getElementById('tab-content-area')); }

document.getElementById('product-editor-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-prod-id').value;
    const payload = {
        name: document.getElementById('edit-prod-name').value, category_id: document.getElementById('edit-prod-category').value,
        sort_order: Number(document.getElementById('edit-prod-sort').value) || 0, is_active: document.getElementById('edit-prod-active').value === 'true', discount_tier: document.getElementById('edit-prod-discount-tier').value,
        images: currentProductImages, quality_1_name: document.getElementById('edit-q1-name').value, quality_1_desc: document.getElementById('edit-q1-desc').value,
        quality_2_name: document.getElementById('edit-q2-name').value, quality_2_desc: document.getElementById('edit-q2-desc').value
    };
    let productId = id;
    if (id) { const { error } = await adminSupabase.from('products').update(payload).eq('id', id); if (error) return adminToast(error.message, 'error'); }
    else { const { data, error } = await adminSupabase.from('products').insert(payload).select().single(); if (error) return adminToast(error.message, 'error'); productId = data.id; }
    const priceRows = [];
    [1, 2].forEach(qIdx => ['istanbul', 'yakin', 'sehir_disi', 'uzak'].forEach(reg => {
        priceRows.push({ product_id: productId, quality_index: qIdx, region_code: reg, price: Number(document.getElementById(`price-q${qIdx}-${reg}`).value) || 0 });
    }));
    await adminSupabase.from('product_prices').upsert(priceRows, { onConflict: 'product_id,quality_index,region_code' });
    adminToast('Ürün ve fiyatlar kaydedildi!'); closeProductModal(); renderProductsTab(document.getElementById('tab-content-area'));
});

// 2. KATEGORİLER
async function renderCategoriesTab(area) {
    const { data: cats } = await adminSupabase.from('categories').select('*').order('sort_order');
    area.innerHTML = `<div class="card-box"><h4>Yeni Kategori Ekle</h4><div style="display:flex; gap:10px; margin-top:10px;"><input type="text" id="new-cat-name" class="form-control" placeholder="Örn: Yavrulu Ranzalar"><input type="number" id="new-cat-sort" class="form-control" style="width:90px;" value="1"><button class="btn btn-primary" onclick="addCategory()">Ekle</button></div></div><table class="admin-table"><thead><tr><th>Sıra</th><th>Kategori Adı</th><th>İşlem</th></tr></thead><tbody>${(cats || []).map(c => `<tr><td><input type="number" id="cat-sort-${c.id}" value="${c.sort_order}" class="form-control" style="width:75px;"></td><td><input type="text" id="cat-name-${c.id}" value="${c.name}" class="form-control"></td><td><button class="btn btn-primary btn-sm" onclick="updateCategory('${c.id}')">Kaydet</button> <button class="btn btn-danger btn-sm" onclick="deleteCategory('${c.id}')">Sil</button></td></tr>`).join('')}</tbody></table>`;
}
async function addCategory() { const n = document.getElementById('new-cat-name').value.trim(); if (!n) return; const { error } = await adminSupabase.from('categories').insert({ name: n, sort_order: Number(document.getElementById('new-cat-sort').value) || 0 }); if (error) return adminToast(error.message, 'error'); adminToast('Kategori eklendi.'); renderCategoriesTab(document.getElementById('tab-content-area')); }
async function updateCategory(id) { await adminSupabase.from('categories').update({ name: document.getElementById(`cat-name-${id}`).value.trim(), sort_order: Number(document.getElementById(`cat-sort-${id}`).value) || 0 }).eq('id', id); adminToast('Güncellendi.'); }
async function deleteCategory(id) { if (!confirm('Silinsin mi?')) return; await adminSupabase.from('categories').delete().eq('id', id); adminToast('Silindi.'); renderCategoriesTab(document.getElementById('tab-content-area')); }

// 3. YATAK MODELLERİ
async function renderMattressesTab(area) {
    const [{ data: mattresses }, { data: prices }] = await Promise.all([adminSupabase.from('mattresses').select('*').order('sort_order'), adminSupabase.from('mattress_prices').select('*')]);
    const pm = {}; (prices || []).forEach(p => { pm[`${p.mattress_id}_${p.region_code}`] = p.price; });
    area.innerHTML = `<div class="card-box"><h4>Yeni Yatak Ekle</h4><div class="grid-4" style="margin-top:10px;"><input type="text" id="new-mat-name" class="form-control" placeholder="Ortopedik Yatak"><input type="text" id="new-mat-dim" class="form-control" value="90x190 cm"><div style="display:flex; gap:6px;"><input type="text" id="new-mat-img" class="form-control" placeholder="Görsel"><button type="button" class="btn btn-secondary btn-sm" onclick="openMediaPicker('new-mattress')">Seç</button></div><button class="btn btn-primary" onclick="addMattress()">Ekle</button></div></div><div class="table-responsive"><table class="admin-table"><thead><tr><th>Yatak / Ölçü</th><th>İstanbul</th><th>Yakın</th><th>Şehir Dışı</th><th>Uzak</th><th>İşlem</th></tr></thead><tbody>${(mattresses || []).map(m => `<tr><td><input type="text" id="mat-name-${m.id}" value="${m.name}" class="form-control" style="margin-bottom:4px;"><input type="text" id="mat-dim-${m.id}" value="${m.dimensions || ''}" class="form-control"></td><td><input type="number" id="mp-${m.id}-istanbul" value="${pm[m.id+'_istanbul'] || 0}" class="form-control"></td><td><input type="number" id="mp-${m.id}-yakin" value="${pm[m.id+'_yakin'] || 0}" class="form-control"></td><td><input type="number" id="mp-${m.id}-sehir_disi" value="${pm[m.id+'_sehir_disi'] || 0}" class="form-control"></td><td><input type="number" id="mp-${m.id}-uzak" value="${pm[m.id+'_uzak'] || 0}" class="form-control"></td><td><button class="btn btn-primary btn-sm" onclick="saveMattress('${m.id}')">Kaydet</button> <button class="btn btn-danger btn-sm" onclick="deleteMattress('${m.id}')">Sil</button></td></tr>`).join('')}</tbody></table></div>`;
}
async function addMattress() { const n = document.getElementById('new-mat-name').value.trim(); if (!n) return; await adminSupabase.from('mattresses').insert({ name: n, dimensions: document.getElementById('new-mat-dim').value.trim(), image_url: document.getElementById('new-mat-img').value.trim() }); adminToast('Yatak eklendi.'); renderMattressesTab(document.getElementById('tab-content-area')); }
async function saveMattress(id) { await adminSupabase.from('mattresses').update({ name: document.getElementById(`mat-name-${id}`).value, dimensions: document.getElementById(`mat-dim-${id}`).value }).eq('id', id); await adminSupabase.from('mattress_prices').upsert(['istanbul', 'yakin', 'sehir_disi', 'uzak'].map(r => ({ mattress_id: id, region_code: r, price: Number(document.getElementById(`mp-${id}-${r}`).value) || 0 })), { onConflict: 'mattress_id,region_code' }); adminToast('Kaydedildi.'); }
async function deleteMattress(id) { if (!confirm('Silinsin mi?')) return; await adminSupabase.from('mattresses').delete().eq('id', id); adminToast('Silindi.'); renderMattressesTab(document.getElementById('tab-content-area')); }

// 4. İLLER & BÖLGELER
async function renderLocationsTab(area) {
    const { data: mappings } = await adminSupabase.from('location_regions').select('*');
    const mapObj = {}; (mappings || []).forEach(m => { mapObj[`${m.province}_${m.district}`] = m.region_code; });
    const provinces = Object.keys(TURKEY_LOCATIONS);
    area.innerHTML = `<div class="card-box"><h4>İl ve İlçe Bölge Seçimi</h4><div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:10px;"><select id="admin-loc-prov" class="form-control" style="max-width:220px;">${provinces.map(p => `<option value="${p}">${p}</option>`).join('')}</select><select id="admin-bulk-region" class="form-control" style="max-width:200px;"><option value="istanbul">İstanbul</option><option value="yakin">Yakın Bölge</option><option value="sehir_disi">Şehir Dışı</option><option value="uzak">Uzak Bölge</option></select><button class="btn btn-secondary" onclick="applyRegionToWholeProvince()">Tüm İle Uygula</button></div></div><div id="districts-region-list" class="card-box"></div>`;
    const ps = document.getElementById('admin-loc-prov');
    const rd = () => { const prov = ps.value; document.getElementById('districts-region-list').innerHTML = `<table class="admin-table"><thead><tr><th>İlçe</th><th>Bölge</th><th>Kaydet</th></tr></thead><tbody>${(TURKEY_LOCATIONS[prov] || []).map(d => { const c = mapObj[`${prov}_${d}`] || (prov === 'İstanbul' ? 'istanbul' : 'uzak'); return `<tr><td>${d}</td><td><select id="dist-reg-${d}" class="form-control" style="max-width:220px;"><option value="istanbul" ${c === 'istanbul' ? 'selected' : ''}>İstanbul</option><option value="yakin" ${c === 'yakin' ? 'selected' : ''}>Yakın Bölge</option><option value="sehir_disi" ${c === 'sehir_disi' ? 'selected' : ''}>Şehir Dışı</option><option value="uzak" ${c === 'uzak' ? 'selected' : ''}>Uzak Bölge</option></select></td><td><button class="btn btn-primary btn-sm" onclick="saveSingleDistrictRegion('${prov}', '${d}')">Kaydet</button></td></tr>`; }).join('')}</tbody></table>`; };
    ps.addEventListener('change', rd); rd();
}
async function saveSingleDistrictRegion(province, district) { await adminSupabase.from('location_regions').upsert({ province, district, region_code: document.getElementById(`dist-reg-${district}`).value }, { onConflict: 'province,district' }); adminToast('Güncellendi.'); }
async function applyRegionToWholeProvince() { const province = document.getElementById('admin-loc-prov').value, region_code = document.getElementById('admin-bulk-region').value; await adminSupabase.from('location_regions').upsert((TURKEY_LOCATIONS[province] || []).map(district => ({ province, district, region_code })), { onConflict: 'province,district' }); adminToast('Tüm il güncellendi.'); renderLocationsTab(document.getElementById('tab-content-area')); }

// 5. VİDEOLAR & YAZILI + FOTOĞRAFLI MÜŞTERİ YORUMLARI
async function renderSocialMediaTab(area) {
    const [{ data: videos }, { data: reviews }] = await Promise.all([
        adminSupabase.from('instagram_videos').select('*').order('sort_order'),
        adminSupabase.from('customer_reviews').select('*').order('sort_order')
    ]);
    area.innerHTML = `
        <div class="card-box">
            <h4>Instagram Reels veya MP4 Video Ekle (Site İçinde Oynatılır)</h4>
            <div class="grid-2" style="margin-top:10px;">
                <input type="text" id="new-vid-title" class="form-control" placeholder="Video Başlığı (Örn: Yavrulu Ranza Kurulumu)">
                <select id="new-vid-type" class="form-control"><option value="instagram">Instagram Reels Linki</option><option value="mp4">MP4 Video Dosyası</option></select>
                <input type="text" id="new-vid-url" class="form-control" placeholder="https://www.instagram.com/reel/...">
                <div style="display:flex; gap:6px;"><input type="text" id="new-vid-cover" class="form-control" placeholder="Kapak Fotoğrafı"><button type="button" class="btn btn-secondary btn-sm" onclick="openMediaPicker('video-cover')">Seç</button></div>
            </div>
            <button class="btn btn-primary" style="margin-top:10px;" onclick="addVideo()">Video Ekle</button>
            <table class="admin-table" style="margin-top:14px;"><thead><tr><th>Kapak</th><th>Başlık</th><th>Link</th><th>Sil</th></tr></thead><tbody>
                ${(videos || []).map(v => `<tr><td><img src="${v.cover_url || ''}" class="thumb-img" onerror="this.style.display='none'"></td><td>${v.title || '-'}</td><td style="max-width:200px; overflow:hidden;">${v.video_url}</td><td><button class="btn btn-danger btn-sm" onclick="deleteVideo('${v.id}')">Sil</button></td></tr>`).join('')}
            </tbody></table>
        </div>

        <div class="card-box">
            <h4>Müşteri Yorumu Ekle (Yazılı ve/veya Fotoğraflı)</h4>
            <div class="grid-2" style="margin-top:10px;">
                <input type="text" id="new-rev-name" class="form-control" placeholder="Müşteri Adı (Örn: Ayşe Y.)">
                <input type="text" id="new-rev-city" class="form-control" placeholder="Şehir (Örn: Ankara)">
            </div>
            <div class="form-group"><textarea id="new-rev-text" class="form-control" rows="2" placeholder="Müşteri yorum yazısı..."></textarea></div>
            <div style="display:flex; gap:10px;">
                <input type="text" id="new-review-img" class="form-control" placeholder="İsteğe bağlı müşteri fotoğrafı yolu">
                <button type="button" class="btn btn-secondary" onclick="openMediaPicker('review')">Fotoğraf Seç</button>
                <button type="button" class="btn btn-primary" onclick="addReview()">Yorum Ekle</button>
            </div>
            <table class="admin-table" style="margin-top:14px;"><thead><tr><th>Fotoğraf</th><th>Müşteri / Şehir</th><th>Yorum Yazısı</th><th>Sil</th></tr></thead><tbody>
                ${(reviews || []).map(r => `<tr><td>${r.image_url ? `<img src="${r.image_url}" class="thumb-img">` : '-'}</td><td><strong>${r.customer_name || '-'}</strong><br><small>${r.city || ''}</small></td><td>${r.comment_text || '-'}</td><td><button class="btn btn-danger btn-sm" onclick="deleteReview('${r.id}')">Sil</button></td></tr>`).join('')}
            </tbody></table>
        </div>`;
}
async function addVideo() {
    const u = document.getElementById('new-vid-url').value.trim(); if (!u) return adminToast('Video linki yazın.', 'error');
    const { error } = await adminSupabase.from('instagram_videos').insert({ title: document.getElementById('new-vid-title').value, video_type: document.getElementById('new-vid-type').value, video_url: u, cover_url: document.getElementById('new-vid-cover').value.trim() });
    if (error) return adminToast(error.message, 'error'); adminToast('Video eklendi.'); renderSocialMediaTab(document.getElementById('tab-content-area'));
}
async function deleteVideo(id) { if (!confirm('Silinsin mi?')) return; await adminSupabase.from('instagram_videos').delete().eq('id', id); adminToast('Silindi.'); renderSocialMediaTab(document.getElementById('tab-content-area')); }

async function addReview() {
    const image_url = document.getElementById('new-review-img').value.trim() || null;
    const customer_name = document.getElementById('new-rev-name').value.trim();
    const city = document.getElementById('new-rev-city').value.trim();
    const comment_text = document.getElementById('new-rev-text').value.trim();
    if (!image_url && !comment_text) return adminToast('Yorum yazısı veya fotoğraf ekleyin.', 'error');
    const { error } = await adminSupabase.from('customer_reviews').insert({ image_url, customer_name, city, comment_text });
    if (error) return adminToast(error.message, 'error'); adminToast('Yorum eklendi.'); renderSocialMediaTab(document.getElementById('tab-content-area'));
}
async function deleteReview(id) { if (!confirm('Silinsin mi?')) return; await adminSupabase.from('customer_reviews').delete().eq('id', id); adminToast('Silindi.'); renderSocialMediaTab(document.getElementById('tab-content-area')); }

// 6. SİTE & WHATSAPP AYARLARI
async function renderSettingsTab(area) {
    const [{ data }, { data: brackets }] = await Promise.all([
        adminSupabase.from('site_settings').select('value').eq('key', 'general').single(),
        adminSupabase.from('discount_brackets').select('*')
    ]);
    const s = data?.value || {}, bm = {};
    (brackets || []).forEach(b => { bm[b.tier + '_' + b.region_code] = b; });
    const regs = [['istanbul','İstanbul'],['yakin','Yakın Bölge'],['sehir_disi','Şehir Dışı'],['uzak','Uzak Bölge']];
    const makeRows = (tier) => regs.map(([code, label]) => {
        const r = bm[tier + '_' + code] || { d_10_20:0, d_20_30:0, d_30_40:0, d_40_50:0, d_50_plus:0 };
        return `<tr><td><strong>${label}</strong></td>
            <td><input type="number" id="db-${tier}-${code}-10" value="${r.d_10_20}" class="form-control"></td>
            <td><input type="number" id="db-${tier}-${code}-20" value="${r.d_20_30}" class="form-control"></td>
            <td><input type="number" id="db-${tier}-${code}-30" value="${r.d_30_40}" class="form-control"></td>
            <td><input type="number" id="db-${tier}-${code}-40" value="${r.d_40_50}" class="form-control"></td>
            <td><input type="number" id="db-${tier}-${code}-50" value="${r.d_50_plus}" class="form-control"></td></tr>`;
    }).join('');

    area.innerHTML = `
        <div class="card-box">
            <h4>Genel Mağaza & Başlık Ayarları</h4>
            <div class="grid-2" style="margin-top:10px;">
                <div class="form-group"><label>Marka Adı</label><input type="text" id="set-brand-name" class="form-control" value="${s.brand_name || 'RANZA FABRİKASI'}"></div>
                <div class="form-group"><label>Kategori Ekranı Ana Başlığı</label><input type="text" id="set-cat-heading" class="form-control" value="${s.category_heading || 'Hangi Ürüne Bakıyorsunuz?'}"></div>
            </div>
            <div class="grid-2">
                <div class="form-group"><label>WhatsApp Numarası (905...)</label><input type="text" id="set-whatsapp" class="form-control" value="${s.whatsapp_number || ''}"></div>
                <div class="form-group"><label>Logo</label><div style="display:flex; gap:8px;"><input type="text" id="set-logo-url" class="form-control" value="${s.logo_url || ''}"><button type="button" class="btn btn-secondary" onclick="openMediaPicker('logo')">Seç</button></div></div>
            </div>
            <div class="form-group"><label>Güven Veren Maddeler (Her satıra bir madde)</label><textarea id="set-badges" class="form-control" rows="4">${(s.trust_badges || []).join('\n')}</textarea></div>
            <button class="btn btn-primary" onclick="saveSiteSettings()">Genel Ayarları Kaydet</button>
        </div>
        <div class="card-box">
            <h4>5 Kademeli Sepet İndirimleri (TL)</h4>
            <p style="font-size:12.5px; color:#555; margin:4px 0 10px;"><strong>1. Grup: Tam İndirimli Ürünler</strong> (Sepet toplamına göre düşülecek tutar)</p>
            <div class="table-responsive"><table class="admin-table"><thead><tr><th>Bölge</th><th>10-20 Bin</th><th>20-30 Bin</th><th>30-40 Bin</th><th>40-50 Bin</th><th>50 Bin+</th></tr></thead><tbody>${makeRows('tam')}</tbody></table></div>
            <p style="font-size:12.5px; color:#555; margin:14px 0 10px;"><strong>2. Grup: Düşük İndirimli Ürünler</strong> (Sadece düşük indirimli ürünler sepetteyse uygulanır)</p>
            <div class="table-responsive"><table class="admin-table"><thead><tr><th>Bölge</th><th>10-20 Bin</th><th>20-30 Bin</th><th>30-40 Bin</th><th>40-50 Bin</th><th>50 Bin+</th></tr></thead><tbody>${makeRows('dusuk')}</tbody></table></div>
            <button class="btn btn-secondary" style="margin-top:12px;" onclick="saveAllDiscountBrackets()">İndirim Tutarlarını Kaydet</button>
        </div>`;
}
async function saveSiteSettings() {
    await adminSupabase.from('site_settings').upsert({ key: 'general', value: {
        brand_name: document.getElementById('set-brand-name').value.trim(),
        category_heading: document.getElementById('set-cat-heading').value.trim(),
        logo_url: document.getElementById('set-logo-url').value.trim(),
        whatsapp_number: document.getElementById('set-whatsapp').value.trim(),
        trust_badges: document.getElementById('set-badges').value.split('\n').map(l => l.trim()).filter(Boolean)
    }});
    adminToast('Genel ayarlar kaydedildi!');
}

// 7. ZİYARETÇİ TAKİBİ (İL & İLÇE GİRİŞLERİ)
async function renderVisitorsTab(area) {
    const { data: logs, error } = await adminSupabase
        .from('visitor_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);

    if (error) {
        area.innerHTML = `<div class="card-box"><h4>Ziyaretçi Tablosu Bulunamadı</h4><p style="color:#b91c1c; margin-top:8px;">Önce Supabase SQL Editor üzerinden <strong>visitor_logs</strong> tablosunu oluşturmalısınız. (${error.message})</p></div>`;
        return;
    }

    const rows = logs || [];
    const todayStr = new Date().toLocaleDateString('tr-TR');
    let todayCount = 0;
    let mobileCount = 0;
    const cityCounts = {};

    rows.forEach(r => {
        const dStr = new Date(r.created_at).toLocaleDateString('tr-TR');
        if (dStr === todayStr) todayCount++;
        if (r.device_type === 'Mobil') mobileCount++;
        cityCounts[r.province] = (cityCounts[r.province] || 0) + 1;
    });

    const sortedCities = Object.entries(cityCounts).sort((a, b) => b[1] - a[1]);
    const topCity = sortedCities.length > 0 ? `${sortedCities[0][0]} (${sortedCities[0][1]})` : '-';
    const regionLabels = { istanbul: 'İstanbul', yakin: 'Yakın Bölge', sehir_disi: 'Şehir Dışı', uzak: 'Uzak Bölge' };

    area.innerHTML = `
        <div class="grid-4" style="margin-bottom:16px;">
            <div class="card-box" style="margin-bottom:0; text-align:center;">
                <div style="font-size:12px; color:#64748b; font-weight:600;">TOPLAM GİRİŞ (SON 500)</div>
                <div style="font-size:26px; font-weight:800; color:#0f172a; margin-top:4px;">${rows.length}</div>
            </div>
            <div class="card-box" style="margin-bottom:0; text-align:center;">
                <div style="font-size:12px; color:#64748b; font-weight:600;">BUGÜNKÜ GİRİŞ</div>
                <div style="font-size:26px; font-weight:800; color:#059669; margin-top:4px;">${todayCount}</div>
            </div>
            <div class="card-box" style="margin-bottom:0; text-align:center;">
                <div style="font-size:12px; color:#64748b; font-weight:600;">EN ÇOK BAKILAN İL</div>
                <div style="font-size:20px; font-weight:800; color:#1d4ed8; margin-top:6px;">${topCity}</div>
            </div>
            <div class="card-box" style="margin-bottom:0; text-align:center;">
                <div style="font-size:12px; color:#64748b; font-weight:600;">MOBİL / BİLGİSAYAR</div>
                <div style="font-size:20px; font-weight:800; color:#0f172a; margin-top:6px;">${mobileCount} / ${rows.length - mobileCount}</div>
            </div>
        </div>

        ${sortedCities.length > 0 ? `
        <div class="card-box">
            <h4>İl Bazında Ziyaretçi Dağılımı</h4>
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;">
                ${sortedCities.map(([city, cnt]) => `<span style="background:#f1f5f9; border:1px solid #cbd5e1; padding:5px 11px; border-radius:8px; font-size:13px; font-weight:600;">${city}: <strong style="color:#0f172a;">${cnt}</strong></span>`).join('')}
            </div>
        </div>` : ''}

        <div class="card-box">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                <h4>Son Şehir Seçen Ziyaretçiler</h4>
                <div style="display:flex; gap:8px;">
                    <button type="button" class="btn btn-secondary btn-sm" onclick="renderVisitorsTab(document.getElementById('tab-content-area'))">Yenile</button>
                    ${rows.length > 0 ? `<button type="button" class="btn btn-danger btn-sm" onclick="clearAllVisitorLogs()">Kayıtları Temizle</button>` : ''}
                </div>
            </div>
            <div class="table-responsive">
                <table class="admin-table">
                    <thead><tr><th>Tarih & Saat</th><th>İl / İlçe</th><th>Sepete Eklenen Ürünler</th><th>Bölge</th><th>Cihaz</th></tr></thead>
                    <tbody>
                        ${rows.length === 0
                            ? '<tr><td colspan="5" style="text-align:center; color:#64748b; padding:20px;">Henüz şehir seçen ziyaretçi kaydı yok.</td></tr>'
                            : rows.map(r => {
                                const dt = new Date(r.created_at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                                const cartBadge = r.cart_summary
                                    ? `<span style="display:inline-block; background:#ecfdf5; border:1px solid #a7f3d0; color:#065f46; padding:4px 8px; border-radius:6px; font-weight:600; font-size:12px;">${r.cart_summary}</span>`
                                    : '<span style="color:#94a3b8; font-size:12px;">Henüz eklemedi</span>';
                                return `<tr>
                                    <td>${dt}</td>
                                    <td><strong>${r.province}</strong> / ${r.district}</td>
                                    <td>${cartBadge}</td>
                                    <td>${regionLabels[r.region_code] || r.region_code || '-'}</td>
                                    <td>${r.device_type || '-'}</td>
                                </tr>`;
                            }).join('')}
                    </tbody>
                </table>
            </div>
        </div>`;
}

async function clearAllVisitorLogs() {
    if (!confirm('Tüm ziyaretçi giriş kayıtlarını silmek istediğinize emin misiniz?')) return;
    const { error } = await adminSupabase.from('visitor_logs').delete().not('id', 'is', null);
    if (error) return adminToast('Silme hatası: ' + error.message, 'error');
    adminToast('Ziyaretçi kayıtları temizlendi.');
    renderVisitorsTab(document.getElementById('tab-content-area'));
}

// GITHUB GALERİ SEÇİCİ
async function fetchGitHubMedia(force = false) {
    if (githubMediaCache.length > 0 && !force) return githubMediaCache;
    try {
        const res = await fetch(`https://api.github.com/repos/${APP_CONFIG.GITHUB_OWNER}/${APP_CONFIG.GITHUB_REPO}/git/trees/${APP_CONFIG.GITHUB_BRANCH}?recursive=1`);
        if (!res.ok) throw new Error('Depoya erişilemedi.');
        const data = await res.json(), exts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4'];
        githubMediaCache = (data.tree || []).filter(i => i.type === 'blob' && i.path.startsWith(APP_CONFIG.GITHUB_MEDIA_FOLDER + '/') && exts.some(e => i.path.toLowerCase().endsWith(e))).map(i => ({ path: i.path, name: i.path.split('/').pop(), folder: i.path.substring(0, i.path.lastIndexOf('/')) }));
        return githubMediaCache;
    } catch (err) { adminToast('Galeri hatası: ' + err.message, 'error'); return []; }
}
async function openMediaPicker(target) { mediaPickerTarget = target; selectedMediaPaths = []; document.getElementById('selected-media-count').textContent = '0 fotoğraf seçildi'; document.getElementById('media-picker-modal').classList.remove('hidden'); await renderMediaPickerGrid(false); }
function closeMediaPicker() { document.getElementById('media-picker-modal').classList.add('hidden'); }
async function renderMediaPickerGrid(force) {
    const files = await fetchGitHubMedia(force), ff = document.getElementById('media-folder-filter').value, s = document.getElementById('media-search-input').value.toLowerCase();
    document.getElementById('media-picker-grid').innerHTML = files.filter(f => (ff === 'all' || f.folder === ff) && f.name.toLowerCase().includes(s)).map(f => `<div class="media-item ${selectedMediaPaths.includes(f.path) ? 'selected' : ''}" onclick="toggleMediaSelect('${f.path}')"><img src="${f.path}"><span>${f.name}</span></div>`).join('');
}
function toggleMediaSelect(path) {
    if (['new-mattress', 'review', 'video-cover', 'logo'].includes(mediaPickerTarget)) selectedMediaPaths = [path];
    else { const idx = selectedMediaPaths.indexOf(path); if (idx > -1) selectedMediaPaths.splice(idx, 1); else selectedMediaPaths.push(path); }
    document.getElementById('selected-media-count').textContent = `${selectedMediaPaths.length} fotoğraf seçildi`; renderMediaPickerGrid(false);
}
document.getElementById('media-folder-filter').addEventListener('change', () => renderMediaPickerGrid(false));
document.getElementById('media-search-input').addEventListener('input', () => renderMediaPickerGrid(false));
document.getElementById('refresh-github-media-btn').addEventListener('click', () => renderMediaPickerGrid(true));
document.getElementById('confirm-media-selection-btn').addEventListener('click', () => {
    if (selectedMediaPaths.length > 0) {
        if (mediaPickerTarget === 'product') { currentProductImages.push(...selectedMediaPaths); renderSelectedProductImages(); }
        else if (mediaPickerTarget === 'new-mattress') document.getElementById('new-mat-img').value = selectedMediaPaths[0];
        else if (mediaPickerTarget === 'review') document.getElementById('new-review-img').value = selectedMediaPaths[0];
        else if (mediaPickerTarget === 'video-cover') document.getElementById('new-vid-cover').value = selectedMediaPaths[0];
        else if (mediaPickerTarget === 'logo') document.getElementById('set-logo-url').value = selectedMediaPaths[0];
    }
    closeMediaPicker();
});

document.addEventListener('DOMContentLoaded', checkAuth);
// --- KESİN İNDİRİM KAYDETME VE OKUMA DÜZELTMESİ ---
window.saveAllDiscountBrackets = async function() {
    const rows = [];
    ['tam','dusuk'].forEach(tier => ['istanbul','yakin','sehir_disi','uzak'].forEach(code => {
        rows.push({
            tier: tier,
            region_code: code,
            d_10_20: Number(document.getElementById(`db-${tier}-${code}-10`)?.value) || 0,
            d_20_30: Number(document.getElementById(`db-${tier}-${code}-20`)?.value) || 0,
            d_30_40: Number(document.getElementById(`db-${tier}-${code}-30`)?.value) || 0,
            d_40_50: Number(document.getElementById(`db-${tier}-${code}-40`)?.value) || 0,
            d_50_plus: Number(document.getElementById(`db-${tier}-${code}-50`)?.value) || 0
        });
    }));

    const { data, error } = await adminSupabase
        .from('discount_brackets')
        .upsert(rows, { onConflict: 'tier,region_code' })
        .select();

    if (error) {
        alert('KAYIT HATASI: ' + error.message + '\nDetay: ' + (error.details || ''));
        return;
    }
    if (!data || data.length === 0) {
        alert('UYARI: Veritabanı satırları güncellemedi! Supabase SQL iznini kontrol edin.');
        return;
    }
    adminToast('5 kademeli indirim tutarları veritabanına işlendi!');
};
