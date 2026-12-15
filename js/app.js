const App = {
    LOC_STORAGE_KEY: 'rf_selected_location_v1', selectedLocation: null, siteSettings: null, categories: [], products: [], mattresses: [], activeCategoryId: 'all', currentPage: 1, cardStates: {},
    async init() {
        GalleryManager.init(); CartManager.init(); this.populateLocationSelectors(); await this.loadGeneralData();
        const savedLoc = localStorage.getItem(this.LOC_STORAGE_KEY);
        if (savedLoc) { try { const p = JSON.parse(savedLoc); if (p.province && p.district && TURKEY_LOCATIONS[p.province]) { await this.applyLocation(p.province, p.district, false); return; } } catch (e) {} }
        document.getElementById('location-gate').classList.remove('hidden');
    },
    populateLocationSelectors() {
        const provSelect = document.getElementById('gate-province'), distSelect = document.getElementById('gate-district'), enterBtn = document.getElementById('enter-catalog-btn');
        Object.keys(TURKEY_LOCATIONS).forEach(prov => { const opt = document.createElement('option'); opt.value = prov; opt.textContent = prov; provSelect.appendChild(opt); });
        provSelect.addEventListener('change', () => {
            const prov = provSelect.value; distSelect.innerHTML = '<option value="">İlçe Seçiniz...</option>'; enterBtn.disabled = true;
            if (prov && TURKEY_LOCATIONS[prov]) { distSelect.disabled = false; TURKEY_LOCATIONS[prov].forEach(dist => { const opt = document.createElement('option'); opt.value = dist; opt.textContent = dist; distSelect.appendChild(opt); }); } else distSelect.disabled = true;
        });
        distSelect.addEventListener('change', () => { enterBtn.disabled = !(provSelect.value && distSelect.value); });
        enterBtn.addEventListener('click', async () => { if (provSelect.value && distSelect.value) await this.applyLocation(provSelect.value, distSelect.value, true); });
        document.getElementById('change-location-btn').addEventListener('click', () => {
            document.getElementById('gate-province').value = this.selectedLocation?.province || ''; document.getElementById('gate-province').dispatchEvent(new Event('change'));
            document.getElementById('gate-district').value = this.selectedLocation?.district || ''; document.getElementById('enter-catalog-btn').disabled = false;
            document.getElementById('location-gate').classList.remove('hidden');
        });
    },
    async loadGeneralData() {
        const [settings, categories, videos, reviews] = await Promise.all([DatabaseService.getSiteSettings(), DatabaseService.getCategories(), DatabaseService.getInstagramVideos(), DatabaseService.getCustomerReviews()]);
        this.siteSettings = settings; this.categories = categories;
        if (settings) {
            if (settings.logo_url) { document.getElementById('gate-logo').src = settings.logo_url; document.getElementById('header-logo').src = settings.logo_url; }
            if (settings.brand_name) { document.getElementById('gate-brand-name').textContent = settings.brand_name; document.getElementById('header-brand-name').textContent = settings.brand_name; }
            if (settings.trust_badges && Array.isArray(settings.trust_badges)) document.getElementById('trust-badges-list').innerHTML = settings.trust_badges.map(t => `<span class="trust-item"><span class="trust-dot">✓</span> ${t}</span>`).join('');
        }
        this.renderCategoryTabs(); this.renderInstagramVideos(videos); this.renderCustomerReviews(reviews);
    },
    async applyLocation(province, district, showNotification) {
        this.selectedLocation = { province, district }; localStorage.setItem(this.LOC_STORAGE_KEY, JSON.stringify(this.selectedLocation));
        document.getElementById('current-location-label').textContent = `${province} / ${district}`;
        document.getElementById('location-gate').classList.add('hidden'); document.getElementById('main-app').classList.remove('hidden');
        const loader = document.getElementById('catalog-loader'); loader.classList.remove('hidden');
        const catalogData = await DatabaseService.getCatalogForLocation(province, district);
        this.products = catalogData.products || []; this.mattresses = catalogData.mattresses || [];
        loader.classList.add('hidden'); this.renderProducts();
        if (CartManager.items.length > 0) { await CartManager.refreshAndRender(); if (showNotification) showToast('Konum güncellendi, fiyatlar yeniden hesaplandı.'); }
    },
    renderCategoryTabs() {
        let html = `<button class="cat-tab ${this.activeCategoryId === 'all' ? 'active' : ''}" onclick="App.selectCategory('all')">Tüm Ürünler</button>`;
        this.categories.forEach(cat => { html += `<button class="cat-tab ${this.activeCategoryId === cat.id ? 'active' : ''}" onclick="App.selectCategory('${cat.id}')">${cat.name}</button>`; });
        document.getElementById('category-tabs').innerHTML = html;
    },
    selectCategory(catId) { this.activeCategoryId = catId; this.currentPage = 1; this.renderCategoryTabs(); this.renderProducts(); },
    getItemsPerPage() { return window.innerWidth <= 768 ? 4 : 8; },
    renderProducts() {
        const grid = document.getElementById('product-grid');
        const filtered = this.activeCategoryId === 'all' ? this.products : this.products.filter(p => p.category_id === this.activeCategoryId);
        if (filtered.length === 0) { grid.innerHTML = '<p style="grid-column:1/-1; text-align:center; padding:30px; color:#6B7280;">Bu kategoride henüz ürün bulunmuyor.</p>'; document.getElementById('pagination-controls').innerHTML = ''; return; }
        const perPage = this.getItemsPerPage(), totalPages = Math.ceil(filtered.length / perPage);
        if (this.currentPage > totalPages) this.currentPage = 1;
        const pageItems = filtered.slice((this.currentPage - 1) * perPage, this.currentPage * perPage);
        grid.innerHTML = '';
        pageItems.forEach(product => {
            if (!this.cardStates[product.id]) this.cardStates[product.id] = { qualityIndex: 1, showQualityDesc: false, wantsMattress: false, mattressId: this.mattresses[0]?.id || '', mattressQty: 1 };
            const state = this.cardStates[product.id], images = (product.images && product.images.length > 0) ? product.images : ['gorseller/logo/logo.png'], liveTotal = PricingHelper.calculateCardLivePrice(product, this.mattresses, state);
            const card = document.createElement('article'); card.className = 'product-card';
            card.innerHTML = `
                <div class="card-gallery">
                    <div id="gal-track-${product.id}" class="gallery-track">${images.map((img, idx) => `<div class="gallery-slide"><img src="${img}" alt="${product.name}" loading="lazy" onclick='GalleryManager.openLightbox(${JSON.stringify(images)}, ${idx})'></div>`).join('')}</div>
                    ${images.length > 1 ? `<button class="gal-arrow prev" onclick="GalleryManager.slideCardGallery('${product.id}', -1)">‹</button><button class="gal-arrow next" onclick="GalleryManager.slideCardGallery('${product.id}', 1)">›</button>` : ''}
                </div>
                <div class="card-body">
                    <h3 class="product-title">${product.name}</h3>
                    <div id="price-display-${product.id}" class="product-price">${PricingHelper.formatTRY(liveTotal)}</div>
                    <div class="quality-selector">
                        <button type="button" class="quality-btn ${state.qualityIndex === 1 ? 'active' : ''}" onclick="App.setProductQuality('${product.id}', 1)">${product.quality_1_name}</button>
                        <button type="button" class="quality-btn ${state.qualityIndex === 2 ? 'active' : ''}" onclick="App.setProductQuality('${product.id}', 2)">${product.quality_2_name}</button>
                    </div>
                    <div id="qdesc-${product.id}" class="quality-desc-box ${state.showQualityDesc ? '' : 'hidden'}">${state.qualityIndex === 1 ? product.quality_1_desc : product.quality_2_desc}</div>
                    ${this.mattresses.length > 0 ? `<div class="mattress-box"><div class="mattress-toggle"><button type="button" class="mat-toggle-btn ${!state.wantsMattress ? 'active' : ''}" onclick="App.setMattressChoice('${product.id}', false)">Yatak İstemiyorum</button><button type="button" class="mat-toggle-btn ${state.wantsMattress ? 'active' : ''}" onclick="App.setMattressChoice('${product.id}', true)">Yatak İstiyorum</button></div><div id="mat-panel-${product.id}" class="mattress-options-panel ${state.wantsMattress ? '' : 'hidden'}"><select class="mat-select" onchange="App.setSelectedMattress('${product.id}', this.value)">${this.mattresses.map(m => `<option value="${m.id}" ${state.mattressId === m.id ? 'selected' : ''}>${m.name} (${m.dimensions}) - +${PricingHelper.formatTRY(m.price)}</option>`).join('')}</select><div class="mat-qty-row"><span>Yatak Adedi:</span><div class="qty-stepper"><button type="button" onclick="App.changeMattressQty('${product.id}', -1)">-</button><span id="mat-qty-${product.id}">${state.mattressQty}</span><button type="button" onclick="App.changeMattressQty('${product.id}', 1)">+</button></div></div></div></div>` : ''}
                    <div class="card-actions"><button type="button" class="btn btn-primary btn-block" onclick="App.handleAddToCart('${product.id}')">Sepete Ekle</button><button type="button" class="btn btn-whatsapp btn-block" onclick="App.handleDirectWhatsApp('${product.id}')">WhatsApp'tan Sipariş Oluştur</button></div>
                </div>`;
            grid.appendChild(card);
        });
        this.renderPagination(totalPages);
    },
    renderPagination(totalPages) {
        const container = document.getElementById('pagination-controls'); if (totalPages <= 1) { container.innerHTML = ''; return; }
        let html = ''; for (let i = 1; i <= totalPages; i++) html += `<button class="page-btn ${i === this.currentPage ? 'active' : ''}" onclick="App.goToPage(${i})">${i}</button>`;
        container.innerHTML = html;
    },
    goToPage(page) { this.currentPage = page; this.renderProducts(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
    setProductQuality(productId, qIndex) { const s = this.cardStates[productId]; s.qualityIndex = qIndex; s.showQualityDesc = true; this.renderProducts(); },
    setMattressChoice(productId, wants) { const s = this.cardStates[productId]; s.wantsMattress = wants; if (!wants) s.mattressQty = 1; this.renderProducts(); },
    setSelectedMattress(productId, mattressId) { this.cardStates[productId].mattressId = mattressId; this.updateCardPriceOnly(productId); },
    changeMattressQty(productId, delta) { const s = this.cardStates[productId]; s.mattressQty = Math.max(1, s.mattressQty + delta); document.getElementById(`mat-qty-${productId}`).textContent = s.mattressQty; this.updateCardPriceOnly(productId); },
    updateCardPriceOnly(productId) { const p = this.products.find(x => x.id === productId), s = this.cardStates[productId]; if (p && s) document.getElementById(`price-display-${productId}`).textContent = PricingHelper.formatTRY(PricingHelper.calculateCardLivePrice(p, this.mattresses, s)); },
    handleAddToCart(productId) { const p = this.products.find(x => x.id === productId), s = this.cardStates[productId]; CartManager.addItem(p, s.qualityIndex, s.wantsMattress, this.mattresses.find(m => m.id === s.mattressId), s.mattressQty); },
    handleDirectWhatsApp(productId) { const p = this.products.find(x => x.id === productId), s = this.cardStates[productId]; CartManager.sendSingleProductWhatsAppOrder(p, s.qualityIndex, s.wantsMattress, this.mattresses.find(m => m.id === s.mattressId), s.mattressQty); },
    renderInstagramVideos(videos) {
        const sec = document.getElementById('videos-section'), tr = document.getElementById('videos-track');
        if (!videos || videos.length === 0) { sec.classList.add('hidden'); return; }
        sec.classList.remove('hidden');
        tr.innerHTML = videos.map(v => `<div class="video-card" id="vid-card-${v.id}"><button class="video-cover-btn" onclick='App.playVideoCard(${JSON.stringify(v)})'><img src="${v.cover_url || 'gorseller/logo/logo.png'}"><div class="play-badge">▶</div>${v.title ? `<div class="video-title-overlay">${v.title}</div>` : ''}</button></div>`).join('');
    },
    playVideoCard(video) {
        const card = document.getElementById(`vid-card-${video.id}`); if (!card) return;
        if (video.video_type === 'mp4') { card.innerHTML = `<video src="${video.video_url}" controls autoplay playsinline></video>`; return; }
        const cleanUrl = video.video_url.split('?')[0].replace(/\/$/, '') + '/';
        card.innerHTML = `<div class="ig-fallback-box"><img src="${video.cover_url || ''}"><p style="position:relative; z-index:2; font-size:0.8rem; margin-bottom:10px;">${video.title || 'Instagram Reels'}</p><a href="${cleanUrl}" target="_blank" rel="noopener">Instagram'da İzle</a></div>`;
    },
    renderCustomerReviews(reviews) {
        const sec = document.getElementById('reviews-section'), tr = document.getElementById('reviews-track');
        if (!reviews || reviews.length === 0) { sec.classList.add('hidden'); return; }
        sec.classList.remove('hidden'); const allImgs = reviews.map(r => r.image_url);
        tr.innerHTML = reviews.map((r, idx) => `<div class="review-card" onclick='GalleryManager.openLightbox(${JSON.stringify(allImgs)}, ${idx})'><img src="${r.image_url}" loading="lazy"></div>`).join('');
    }
};
function showToast(msg) { const c = document.getElementById('toast-container'), t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; c.appendChild(t); setTimeout(() => t.remove(), 3000); }
document.addEventListener('DOMContentLoaded', () => App.init());