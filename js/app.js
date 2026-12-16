const App = {
    LOC_STORAGE_KEY: 'rf_selected_location_v1',
    VISITOR_LOG_ID_KEY: 'rf_visitor_log_id_v1',
    selectedLocation: null, siteSettings: null, categories: [], products: [], mattresses: [], discountBrackets: [], locationRegionMap: {},
    activeCategory: null, activeProduct: null,
    detailState: { qualityIndex: 1, wantsMattress: false, mattressId: '', mattressQty: 1, imageIndex: 0 },

    isLocationLocked() {
        return Boolean(this.selectedLocation && this.selectedLocation.province && this.selectedLocation.district);
    },

    async init() {
        try {
            if (typeof GalleryManager !== 'undefined') GalleryManager.init();
            if (typeof CartManager !== 'undefined') CartManager.init();
            this.populateLocationSelectors();
            await this.loadGeneralData();

            const params = new URLSearchParams(window.location.search);
            if (params.get('reset') === '1') {
                localStorage.removeItem(this.LOC_STORAGE_KEY);
                localStorage.removeItem(this.VISITOR_LOG_ID_KEY);
                window.history.replaceState({}, document.title, window.location.pathname);
            }

            const savedLoc = localStorage.getItem(this.LOC_STORAGE_KEY);
            if (savedLoc) {
                const p = JSON.parse(savedLoc);
                if (p.province && p.district && TURKEY_LOCATIONS[p.province]) {
                    await this.applyLocation(p.province, p.district, false);
                    return;
                }
            }
        } catch (e) { console.error("Baslatma hatasi:", e); }
        this.showScreen('location');
    },

    showScreen(name) {
        if (name === 'location' && this.isLocationLocked()) {
            name = 'categories';
        }

        ['location-picker-section', 'categories-section', 'product-list-section', 'product-detail-section'].forEach(id => {
            const el = document.getElementById(id); if (el) el.classList.add('hidden');
        });
        const bar = document.getElementById('sticky-location-bar');
        const changeBtn = document.getElementById('change-location-btn');
        if (changeBtn && this.isLocationLocked()) {
            changeBtn.classList.add('hidden');
        }

        if (name === 'location') {
            if (bar) bar.classList.add('hidden');
            document.getElementById('location-picker-section')?.classList.remove('hidden');
        } else {
            if (bar) bar.classList.remove('hidden');
            if (name === 'categories') document.getElementById('categories-section')?.classList.remove('hidden');
            if (name === 'list') document.getElementById('product-list-section')?.classList.remove('hidden');
            if (name === 'detail') document.getElementById('product-detail-section')?.classList.remove('hidden');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    populateLocationSelectors() {
        const citySelect = document.getElementById('city-select');
        const distSelect = document.getElementById('district-select');
        const errBox = document.getElementById('selection-error');
        if (!citySelect || !distSelect) return;

        Object.keys(TURKEY_LOCATIONS).forEach(prov => {
            const opt = document.createElement('option');
            opt.value = prov; opt.textContent = prov; citySelect.appendChild(opt);
        });

        citySelect.addEventListener('change', () => {
            errBox?.classList.add('hidden');
            const prov = citySelect.value;
            distSelect.innerHTML = '';
            if (!prov || !TURKEY_LOCATIONS[prov]) {
                distSelect.disabled = true;
                distSelect.innerHTML = '<option value="">Önce İl Seçiniz</option>';
                return;
            }
            distSelect.disabled = false;
            distSelect.className = "w-full bg-slate-50 border border-slate-300 focus:border-slate-900 focus:bg-white text-slate-900 text-sm font-semibold rounded-xl p-3 pr-10 cursor-pointer";
            distSelect.innerHTML = `<option value="">-- ${prov} İlçesini Seçin --</option>`;
            TURKEY_LOCATIONS[prov].forEach(d => {
                const opt = document.createElement('option');
                opt.value = d; opt.textContent = d; distSelect.appendChild(opt);
            });
        });

        document.getElementById('show-categories-btn')?.addEventListener('click', async () => {
            if (this.isLocationLocked()) return;
            if (!citySelect.value || !distSelect.value) { errBox?.classList.remove('hidden'); return; }
            await this.applyLocation(citySelect.value, distSelect.value, true);
        });
        document.getElementById('change-location-btn')?.addEventListener('click', () => {
            if (this.isLocationLocked()) return;
            this.showScreen('location');
        });
        document.getElementById('brand-logo-btn')?.addEventListener('click', () => { if (this.selectedLocation) this.showScreen('categories'); });
        document.getElementById('back-to-categories-btn')?.addEventListener('click', () => this.showScreen('categories'));
        document.getElementById('back-to-models-btn')?.addEventListener('click', () => this.showScreen('list'));
    },

    async loadGeneralData() {
        const [settings, categories, videos, reviews, brackets, locRows] = await Promise.all([
            DatabaseService.getSiteSettings(),
            DatabaseService.getCategories(),
            DatabaseService.getInstagramVideos(),
            DatabaseService.getCustomerReviews(),
            DatabaseService.getDiscountBrackets(),
            supabaseClient.from('location_regions').select('*').then(r => r.data || [])
        ]);
        this.discountBrackets = brackets || [];
        this.locationRegionMap = {};
        (locRows || []).forEach(r => { this.locationRegionMap[`${r.province}_${r.district}`] = r.region_code; });
        this.siteSettings = settings;
        this.categories = categories || [];

        if (settings) {
            if (settings.logo_url) {
                const logoEl = document.getElementById('header-logo');
                if (logoEl) { logoEl.src = settings.logo_url; logoEl.onload = () => { const ic = document.getElementById('header-fallback-icon'); if (ic) ic.style.display = 'none'; }; }
            }
            if (settings.brand_name) { const b = document.getElementById('header-brand-name'); if (b) b.textContent = settings.brand_name; }
            if (settings.category_heading) { const h = document.getElementById('cat-section-heading'); if (h) h.textContent = settings.category_heading; }
            if (settings.whatsapp_number) { const p = document.getElementById('header-phone-link'); if (p) p.href = `tel:+${settings.whatsapp_number.replace(/\D/g, '')}`; }
            if (settings.trust_badges && Array.isArray(settings.trust_badges)) {
                const tb = document.getElementById('trust-badges-bar');
                if (tb) tb.innerHTML = settings.trust_badges.map(b => `<span class="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[11px] px-2.5 py-1 rounded-lg">✓ ${b}</span>`).join('');
            }
        }
        this.renderInstagramVideos(videos);
        this.renderCustomerReviews(reviews);
    },

    async applyLocation(province, district, showNotif) {
        if (this.isLocationLocked() && (this.selectedLocation.province !== province || this.selectedLocation.district !== district)) {
            return;
        }
        this.selectedLocation = { province, district };
        localStorage.setItem(this.LOC_STORAGE_KEY, JSON.stringify(this.selectedLocation));

        if (showNotif) {
            const regionCode = typeof PricingHelper !== 'undefined'
                ? PricingHelper.getRegionCode(province, district)
                : '';
            const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
            const newLogId = (typeof crypto !== 'undefined' && crypto.randomUUID)
                ? crypto.randomUUID()
                : '00000000-0000-4000-8000-' + Date.now().toString().padStart(12, '0');

            localStorage.setItem(this.VISITOR_LOG_ID_KEY, newLogId);

            const initialCart = (typeof CartManager !== 'undefined' && CartManager.items.length > 0)
                ? CartManager.buildCartSummaryText()
                : null;

            supabaseClient.from('visitor_logs').insert([{
                id: newLogId,
                province,
                district,
                region_code: regionCode,
                device_type: isMobile ? 'Mobil' : 'Bilgisayar',
                cart_summary: initialCart
            }]).then(({ error }) => {
                if (error) console.error('Ziyaretci kayit hatasi:', error.message);
            });
        }

        document.getElementById('change-location-btn')?.remove();
        document.getElementById('location-picker-section')?.remove();

        document.getElementById('selected-location-text').textContent = `${province} / ${district}`;
        document.getElementById('cat-banner-city').textContent = `${province} (${district})`;
        document.getElementById('list-banner-city').textContent = `${province} (${district})`;

        const catalogData = await DatabaseService.getCatalogForLocation(province, district);
        this.products = catalogData.products || [];
        this.mattresses = catalogData.mattresses || [];

        this.renderCategoriesGrid();
        this.showScreen('categories');

        if (CartManager.items.length > 0) {
            await CartManager.refreshAndRender();
            if (showNotif) showToast('Teslimat bölgeniz sabitlendi, net fiyatlar hesaplandı.');
        }
    },

    renderCategoriesGrid() {
        const grid = document.getElementById('categories-grid');
        if (!this.categories.length) {
            grid.innerHTML = '<div class="col-span-full bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">Henüz kategori eklenmemiş.</div>';
            return;
        }
        grid.innerHTML = '';
        this.categories.forEach(cat => {
            const catProducts = this.products.filter(p => p.category_id === cat.id);
            const coverImg = (catProducts[0]?.images && catProducts[0].images[0]) ? catProducts[0].images[0] : 'gorseller/logo/logo.png';
            const minPrice = catProducts.length > 0 ? Math.min(...catProducts.map(p => Number(p.price_q1))) : 0;

            const card = document.createElement('div');
            card.className = "bg-white border border-slate-200 hover:border-slate-900 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition cursor-pointer flex flex-col justify-between group";
            card.innerHTML = `
                <div>
                    <div class="relative bg-slate-100 aspect-[3/4] overflow-hidden flex items-center justify-center">
                        <span class="absolute top-2.5 left-2.5 bg-slate-900/85 text-white font-bold text-[11px] px-2.5 py-1 rounded-lg z-10">${catProducts.length} Model</span>
                        <img src="${coverImg}" alt="${cat.name}" class="w-full h-full object-contain group-hover:scale-105 transition duration-300" onerror="this.style.display='none'">
                    </div>
                    <div class="p-3.5 sm:p-4">
                        <h3 class="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">${cat.name}</h3>
                        <p class="text-xs text-slate-500 mt-1">${minPrice > 0 ? `Başlangıç: <strong class="text-red-600">${PricingHelper.formatTRY(minPrice)}</strong>` : 'Modelleri İncele'}</p>
                    </div>
                </div>
                <div class="px-3.5 pb-3.5 sm:px-4 sm:pb-4"><div class="w-full bg-slate-900 group-hover:bg-emerald-600 text-white font-bold text-xs sm:text-sm py-2.5 px-3 rounded-xl text-center transition">Modelleri Gör →</div></div>
            `;
            card.addEventListener('click', () => this.openCategoryList(cat));
            grid.appendChild(card);
        });
    },

    openCategoryList(cat) {
        this.activeCategory = cat;
        document.getElementById('selected-category-title').textContent = cat.name;
        const grid = document.getElementById('products-grid');
        const list = this.products.filter(p => p.category_id === cat.id);

        if (!list.length) {
            grid.innerHTML = '<div class="col-span-full bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">Bu kategoride henüz ürün bulunmuyor.</div>';
            this.showScreen('list');
            return;
        }

        grid.innerHTML = '';
        list.forEach(prod => {
            const img = (prod.images && prod.images[0]) ? prod.images[0] : 'gorseller/logo/logo.png';
            const card = document.createElement('div');
            card.className = "bg-white border border-slate-200 hover:border-slate-900 rounded-2xl overflow-hidden shadow-xs hover:shadow-md flex flex-col justify-between transition cursor-pointer group";
            card.innerHTML = `
                <div>
                    <div class="relative bg-slate-50 aspect-[3/4] overflow-hidden flex items-center justify-center border-b border-slate-100">
                        <span class="absolute top-2 left-2 bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5 rounded-md z-10">Kurulum Dahil</span>
                        <img src="${img}" alt="${prod.name}" class="w-full h-full object-contain group-hover:scale-105 transition duration-300" onerror="this.style.display='none'">
                    </div>
                    <div class="p-3 sm:p-4">
                        <h3 class="text-sm sm:text-base font-extrabold text-slate-900 line-clamp-2 leading-snug">${prod.name}</h3>
                        <p class="text-[11px] text-slate-500 mt-1 line-clamp-1">${prod.quality_1_name} / ${prod.quality_2_name}</p>
                    </div>
                </div>
                <div class="px-3 pb-3 sm:px-4 sm:pb-4 pt-1">
                    <div class="mb-2.5">
                        <span class="block text-[10px] text-slate-400 font-medium">${this.selectedLocation.province} Teslim Net:</span>
                        <span class="text-base sm:text-lg font-extrabold text-red-600">${PricingHelper.formatTRY(prod.price_q1)}</span>
                    </div>
                    <div class="w-full bg-slate-900 group-hover:bg-emerald-600 text-white font-bold text-xs py-2.5 px-3 rounded-xl text-center transition">İncele & Seç</div>
                </div>
            `;
            card.addEventListener('click', () => this.openProductDetail(prod));
            grid.appendChild(card);
        });
        this.showScreen('list');
    },

    openProductDetail(prod) {
        this.activeProduct = prod;
        this.detailState = { qualityIndex: 1, wantsMattress: false, mattressId: this.mattresses[0]?.id || '', mattressQty: 1, imageIndex: 0 };
        document.getElementById('detail-product-name').textContent = prod.name;
        document.getElementById('detail-delivery').textContent = `${this.selectedLocation.province} (${this.selectedLocation.district}) adresinize kendi ekibimiz getirir ve ücretsiz kurar.`;

        const images = (prod.images && prod.images.length) ? prod.images : ['gorseller/logo/logo.png'];
        const carousel = document.getElementById('color-carousel');
        carousel.innerHTML = images.map((img, idx) => `
            <div class="w-full shrink-0 snap-center flex items-center justify-center bg-white">
                <div class="relative w-full aspect-[3/4] max-h-[480px] flex items-center justify-center p-2">
                    <img src="${img}" alt="${prod.name}" class="max-h-full max-w-full object-contain cursor-zoom-in" onclick='GalleryManager.openLightbox(${JSON.stringify(images)}, ${idx})'>
                    <span class="absolute bottom-2.5 right-2.5 bg-slate-900/80 text-white font-bold text-[11px] px-2.5 py-1 rounded-lg">${idx + 1}. Görsel (${idx + 1} / ${images.length})</span>
                </div>
            </div>
        `).join('');
        carousel.scrollLeft = 0;

        // Kullanici galeriyi kaydirdiginda veya oklarla degistirdiginde aktif gorsel numarasini kaydet
        carousel.onscroll = () => {
            if (carousel.clientWidth > 0) {
                const idx = Math.round(carousel.scrollLeft / carousel.clientWidth);
                if (idx >= 0 && idx < images.length && this.detailState.imageIndex !== idx) {
                    this.detailState.imageIndex = idx;
                    this.syncDetailUI();
                }
            }
        };

        document.getElementById('carousel-prev-btn').onclick = () => {
            const nextIdx = Math.max(0, this.detailState.imageIndex - 1);
            this.detailState.imageIndex = nextIdx;
            carousel.scrollTo({ left: nextIdx * carousel.clientWidth, behavior: 'smooth' });
            this.syncDetailUI();
        };
        document.getElementById('carousel-next-btn').onclick = () => {
            const nextIdx = Math.min(images.length - 1, this.detailState.imageIndex + 1);
            this.detailState.imageIndex = nextIdx;
            carousel.scrollTo({ left: nextIdx * carousel.clientWidth, behavior: 'smooth' });
            this.syncDetailUI();
        };

        document.getElementById('q1-title').textContent = prod.quality_1_name;
        document.getElementById('q1-desc').textContent = prod.quality_1_desc || '1. sınıf malzeme kalitesi.';
        document.getElementById('q1-price-badge').textContent = PricingHelper.formatTRY(prod.price_q1);
        document.getElementById('q2-title').textContent = prod.quality_2_name;
        document.getElementById('q2-desc').textContent = prod.quality_2_desc || 'Çelik destekli güçlendirilmiş kalite.';
        document.getElementById('q2-price-badge').textContent = PricingHelper.formatTRY(prod.price_q2);

        document.getElementById('quality-1-btn').onclick = () => { this.detailState.qualityIndex = 1; this.syncDetailUI(); };
        document.getElementById('quality-2-btn').onclick = () => { this.detailState.qualityIndex = 2; this.syncDetailUI(); };

        const matSec = document.getElementById('mattress-option-section');
        if (this.mattresses.length > 0) {
            matSec.classList.remove('hidden');
            const matSel = document.getElementById('detail-mattress-select');
            matSel.innerHTML = this.mattresses.map(m => `<option value="${m.id}">${m.name} (${m.dimensions || ''}) — +${PricingHelper.formatTRY(m.price)}</option>`).join('');
            matSel.onchange = () => { this.detailState.mattressId = matSel.value; this.syncDetailUI(); };
            document.getElementById('mattress-no-btn').onclick = () => { this.detailState.wantsMattress = false; this.syncDetailUI(); };
            document.getElementById('mattress-yes-btn').onclick = () => { this.detailState.wantsMattress = true; this.syncDetailUI(); };
            document.getElementById('mat-qty-minus').onclick = () => { this.detailState.mattressQty = Math.max(1, this.detailState.mattressQty - 1); this.syncDetailUI(); };
            document.getElementById('mat-qty-plus').onclick = () => { this.detailState.mattressQty += 1; this.syncDetailUI(); };
        } else matSec.classList.add('hidden');

        document.getElementById('detail-add-cart-btn').onclick = () => {
            const mat = this.mattresses.find(m => m.id === this.detailState.mattressId);
            CartManager.addItem(this.activeProduct, this.detailState.qualityIndex, this.detailState.wantsMattress, mat, this.detailState.mattressQty, this.detailState.imageIndex);
        };
        document.getElementById('detail-whatsapp-btn').onclick = () => {
            const mat = this.mattresses.find(m => m.id === this.detailState.mattressId);
            CartManager.sendSingleProductWhatsAppOrder(this.activeProduct, this.detailState.qualityIndex, this.detailState.wantsMattress, mat, this.detailState.mattressQty, this.detailState.imageIndex);
        };
        this.syncDetailUI();
        this.showScreen('detail');
    },

    syncDetailUI() {
        const s = this.detailState;
        const q1Btn = document.getElementById('quality-1-btn'), q2Btn = document.getElementById('quality-2-btn');
        if (s.qualityIndex === 1) {
            q1Btn.className = "text-left p-3.5 rounded-xl border-2 border-slate-900 bg-slate-50/70 transition cursor-pointer";
            document.getElementById('q1-icon').className = "fa-solid fa-circle-check text-emerald-600 text-base";
            q2Btn.className = "text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer";
            document.getElementById('q2-icon').className = "fa-regular fa-circle text-slate-300 text-base";
        } else {
            q2Btn.className = "text-left p-3.5 rounded-xl border-2 border-slate-900 bg-slate-50/70 transition cursor-pointer";
            document.getElementById('q2-icon').className = "fa-solid fa-circle-check text-emerald-600 text-base";
            q1Btn.className = "text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer";
            document.getElementById('q1-icon').className = "fa-regular fa-circle text-slate-300 text-base";
        }
        const mNo = document.getElementById('mattress-no-btn'), mYes = document.getElementById('mattress-yes-btn'), mDetails = document.getElementById('mattress-picker-details');
        if (!s.wantsMattress) {
            mNo.className = "text-left p-3 rounded-xl border-2 border-slate-900 bg-slate-50/70 transition cursor-pointer";
            document.getElementById('mattress-no-icon').className = "fa-solid fa-circle-check text-emerald-600";
            mYes.className = "text-left p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer";
            document.getElementById('mattress-yes-icon').className = "fa-regular fa-circle text-slate-300";
            mDetails.classList.add('hidden');
        } else {
            mYes.className = "text-left p-3 rounded-xl border-2 border-slate-900 bg-slate-50/70 transition cursor-pointer";
            document.getElementById('mattress-yes-icon').className = "fa-solid fa-circle-check text-emerald-600";
            mNo.className = "text-left p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer";
            document.getElementById('mattress-no-icon').className = "fa-regular fa-circle text-slate-300";
            mDetails.classList.remove('hidden');
            document.getElementById('mat-qty-val').textContent = s.mattressQty;
        }
        const breakdown = PricingHelper.calculateDetailBreakdown(
            this.activeProduct,
            this.mattresses,
            s,
            this.selectedLocation.province,
            this.selectedLocation.district,
            this.discountBrackets
        );
        const totalImgs = (this.activeProduct.images && this.activeProduct.images.length) ? this.activeProduct.images.length : 1;
        const imgNo = (s.imageIndex || 0) + 1;
        const qName = s.qualityIndex === 1 ? this.activeProduct.quality_1_name : this.activeProduct.quality_2_name;
        const mText = s.wantsMattress ? ` • ${s.mattressQty} Yataklı` : ' • Yataksız';
        document.getElementById('sticky-bar-summary').textContent = `${imgNo}. Görsel (${imgNo}/${totalImgs}) • ${qName}${mText}`;

        const priceEl = document.getElementById('sticky-total-price');
        if (breakdown.isSpecialOffer) {
            priceEl.innerHTML = `
                <div class="text-right">
                    <span class="inline-block bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold px-2.5 py-0.5 rounded-md mb-0.5">🎁 Size Özel İndirim Teklifi Al</span>
                    <div class="text-2xl sm:text-3xl font-extrabold text-red-600">${PricingHelper.formatTRY(breakdown.subtotal)}</div>
                </div>
            `;
        } else if (breakdown.discount > 0) {
            priceEl.innerHTML = `
                <div class="text-right">
                    <div class="flex items-center justify-end gap-1.5 mb-0.5">
                        <span class="text-xs font-semibold text-slate-400 line-through">${PricingHelper.formatTRY(breakdown.subtotal)}</span>
                        <span class="bg-emerald-100 text-emerald-800 text-[11px] font-extrabold px-2 py-0.5 rounded-md">-${PricingHelper.formatTRY(breakdown.discount)} İndirim</span>
                    </div>
                    <div class="text-2xl sm:text-3xl font-extrabold text-red-600">${PricingHelper.formatTRY(breakdown.finalTotal)}</div>
                </div>
            `;
        } else {
            priceEl.textContent = PricingHelper.formatTRY(breakdown.finalTotal);
        }
    },

    renderInstagramVideos(videos) {
        const sec = document.getElementById('videos-section'), track = document.getElementById('videos-track');
        if (!videos || !videos.length) { sec.classList.add('hidden'); return; }
        sec.classList.remove('hidden');
        track.innerHTML = videos.map(v => `
            <div class="w-52 sm:w-60 shrink-0 snap-start bg-slate-900 rounded-xl overflow-hidden border border-slate-200 relative" style="aspect-ratio:9/16;" id="vid-box-${v.id}">
                <button type="button" class="w-full h-full relative cursor-pointer group" onclick='App.playVideoDirect(${JSON.stringify(v)})'>
                    <img src="${v.cover_url || 'gorseller/logo/logo.png'}" alt="${v.title || 'Video'}" class="w-full h-full object-cover opacity-90 group-hover:scale-105 transition">
                    <div class="absolute inset-0 flex items-center justify-center"><div class="w-12 h-12 rounded-full bg-white/95 text-slate-950 flex items-center justify-center text-lg shadow-lg"><i class="fa-solid fa-play ml-0.5"></i></div></div>
                    ${v.title ? `<div class="absolute bottom-0 inset-x-0 p-2.5 bg-gradient-to-t from-black/85 to-transparent text-white font-semibold text-xs text-left">${v.title}</div>` : ''}
                </button>
            </div>
        `).join('');
    },

    playVideoDirect(video) {
        const box = document.getElementById(`vid-box-${video.id}`);
        if (!box) return;
        if (video.video_type === 'mp4') { box.innerHTML = `<video src="${video.video_url}" controls autoplay playsinline class="w-full h-full object-cover"></video>`; return; }
        const match = video.video_url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
        if (match && match[1]) box.innerHTML = `<iframe src="https://www.instagram.com/reel/${match[1]}/embed" class="w-full h-full border-0 bg-white" allowfullscreen allow="autoplay; encrypted-media"></iframe>`;
        else { const clean = video.video_url.split('?')[0].replace(/\/$/, ''); box.innerHTML = `<iframe src="${clean}/embed" class="w-full h-full border-0 bg-white" allowfullscreen></iframe>`; }
    },

    renderCustomerReviews(reviews) {
        const sec = document.getElementById('reviews-section'), track = document.getElementById('reviews-track');
        if (!reviews || !reviews.length) { sec.classList.add('hidden'); return; }
        sec.classList.remove('hidden');
        track.innerHTML = reviews.map(r => `
            <div class="w-64 sm:w-72 shrink-0 snap-start bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
                <div>
                    ${r.image_url ? `<div class="mb-2.5 rounded-lg overflow-hidden bg-white border border-slate-100 aspect-square cursor-zoom-in" onclick='GalleryManager.openLightbox([${JSON.stringify(r.image_url)}], 0)'><img src="${r.image_url}" class="w-full h-full object-contain" loading="lazy"></div>` : ''}
                    <div class="text-amber-400 text-xs mb-1">★★★★★</div>
                    ${r.comment_text ? `<p class="text-xs sm:text-sm text-slate-700 leading-relaxed mb-2.5">"${r.comment_text}"</p>` : ''}
                </div>
                <div class="pt-2 border-t border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800">
                    <span>${r.customer_name || 'Doğrulanmış Müşteri'}</span>
                    ${r.city ? `<span class="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">${r.city}</span>` : ''}
                </div>
            </div>
        `).join('');
    }
};

function showToast(msg) {
    const c = document.getElementById('toast-container'), t = document.createElement('div');
    t.className = "bg-slate-900 text-white font-semibold px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm";
    t.textContent = msg; c.appendChild(t); setTimeout(() => t.remove(), 2800);
}
document.addEventListener('DOMContentLoaded', () => App.init());
