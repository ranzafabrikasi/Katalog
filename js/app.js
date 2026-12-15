const App = {
    LOC_STORAGE_KEY: 'rf_selected_location_v1',
    selectedLocation: null,
    siteSettings: null,
    categories: [],
    products: [],
    mattresses: [],
    activeCategory: null,
    activeProduct: null,
    detailState: { qualityIndex: 1, wantsMattress: false, mattressId: '', mattressQty: 1 },

    async init() {
        GalleryManager.init();
        CartManager.init();
        this.populateLocationSelectors();
        await this.loadGeneralData();

        const savedLoc = localStorage.getItem(this.LOC_STORAGE_KEY);
        if (savedLoc) {
            try {
                const p = JSON.parse(savedLoc);
                if (p.province && p.district && TURKEY_LOCATIONS[p.province]) {
                    await this.applyLocation(p.province, p.district, false);
                    return;
                }
            } catch (e) {}
        }
        this.showScreen('location');
    },

    showScreen(name) {
        document.getElementById('location-picker-section').classList.add('hidden');
        document.getElementById('categories-section').classList.add('hidden');
        document.getElementById('product-list-section').classList.add('hidden');
        document.getElementById('product-detail-section').classList.add('hidden');
        document.getElementById('sticky-order-bar').classList.add('hidden');

        if (name === 'location') {
            document.getElementById('sticky-location-bar').classList.add('hidden');
            document.getElementById('location-picker-section').classList.remove('hidden');
        } else {
            document.getElementById('sticky-location-bar').classList.remove('hidden');
            if (name === 'categories') document.getElementById('categories-section').classList.remove('hidden');
            if (name === 'list') document.getElementById('product-list-section').classList.remove('hidden');
            if (name === 'detail') {
                document.getElementById('product-detail-section').classList.remove('hidden');
                document.getElementById('sticky-order-bar').classList.remove('hidden');
            }
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    populateLocationSelectors() {
        const citySelect = document.getElementById('city-select');
        const distSelect = document.getElementById('district-select');
        const errBox = document.getElementById('selection-error');

        Object.keys(TURKEY_LOCATIONS).forEach(prov => {
            const opt = document.createElement('option');
            opt.value = prov; opt.textContent = prov; citySelect.appendChild(opt);
        });

        citySelect.addEventListener('change', () => {
            errBox.classList.add('hidden');
            const prov = citySelect.value;
            distSelect.innerHTML = '';
            if (!prov || !TURKEY_LOCATIONS[prov]) {
                distSelect.disabled = true;
                distSelect.className = "w-full bg-slate-100 border-2 border-slate-300 text-slate-500 text-xl font-extrabold rounded-2xl p-4 pr-12 shadow-sm cursor-not-allowed transition";
                distSelect.innerHTML = '<option value="">Önce Yukarıdan İl Seçiniz</option>';
                return;
            }
            distSelect.disabled = false;
            distSelect.className = "w-full bg-slate-50 border-2 border-slate-500 focus:border-slate-900 focus:bg-white text-slate-900 text-xl font-extrabold rounded-2xl p-4 pr-12 shadow-sm cursor-pointer transition";
            distSelect.innerHTML = `<option value="">-- ${prov} İlçesini Seçin --</option>`;
            TURKEY_LOCATIONS[prov].forEach(d => {
                const opt = document.createElement('option');
                opt.value = d; opt.textContent = d; distSelect.appendChild(opt);
            });
        });

        distSelect.addEventListener('change', () => errBox.classList.add('hidden'));

        document.getElementById('show-categories-btn').addEventListener('click', async () => {
            if (!citySelect.value || !distSelect.value) {
                errBox.classList.remove('hidden');
                return;
            }
            await this.applyLocation(citySelect.value, distSelect.value, true);
        });

        document.getElementById('change-location-btn').addEventListener('click', () => this.showScreen('location'));
        document.getElementById('brand-logo-btn').addEventListener('click', () => {
            if (this.selectedLocation) this.showScreen('categories');
        });
        document.getElementById('back-to-categories-btn').addEventListener('click', () => this.showScreen('categories'));
        document.getElementById('back-to-models-btn').addEventListener('click', () => this.showScreen('list'));
    },

    async loadGeneralData() {
        const [settings, categories, videos, reviews] = await Promise.all([
            DatabaseService.getSiteSettings(),
            DatabaseService.getCategories(),
            DatabaseService.getInstagramVideos(),
            DatabaseService.getCustomerReviews()
        ]);
        this.siteSettings = settings;
        this.categories = categories;

        if (settings) {
            if (settings.logo_url) {
                const logoEl = document.getElementById('header-logo');
                logoEl.src = settings.logo_url;
                logoEl.onload = () => { document.getElementById('header-fallback-icon').style.display = 'none'; };
            }
            if (settings.brand_name) document.getElementById('header-brand-name').textContent = settings.brand_name;
            if (settings.category_heading) document.getElementById('cat-section-heading').textContent = settings.category_heading;
            if (settings.whatsapp_number) {
                const clean = settings.whatsapp_number.replace(/\D/g, '');
                document.getElementById('header-phone-link').href = `tel:+${clean}`;
            }
            if (settings.trust_badges && Array.isArray(settings.trust_badges)) {
                document.getElementById('trust-badges-bar').innerHTML = settings.trust_badges.map(b =>
                    `<span class="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-300 text-emerald-950 font-extrabold text-xs sm:text-sm px-3 py-1 rounded-xl">✅ ${b}</span>`
                ).join('');
            }
        }
        this.renderInstagramVideos(videos);
        this.renderCustomerReviews(reviews);
    },

    async applyLocation(province, district, showNotif) {
        this.selectedLocation = { province, district };
        localStorage.setItem(this.LOC_STORAGE_KEY, JSON.stringify(this.selectedLocation));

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
            if (showNotif) showToast('Konum güncellendi, net fiyatlar hesaplandı.');
        }
    },

    renderCategoriesGrid() {
        const grid = document.getElementById('categories-grid');
        if (!this.categories.length) {
            grid.innerHTML = '<div class="col-span-full bg-white border-2 border-slate-300 rounded-2xl p-8 text-center font-bold text-slate-600">Henüz kategori eklenmemiş.</div>';
            return;
        }
        grid.innerHTML = '';
        this.categories.forEach(cat => {
            const catProducts = this.products.filter(p => p.category_id === cat.id);
            const coverImg = (catProducts[0]?.images && catProducts[0].images[0]) ? catProducts[0].images[0] : 'gorseller/logo/logo.png';
            const minPrice = catProducts.length > 0 ? Math.min(...catProducts.map(p => Number(p.price_q1))) : 0;

            const card = document.createElement('div');
            card.className = "bg-white border-4 border-slate-900 rounded-3xl p-5 sm:p-6 shadow-xl hover:bg-amber-50/40 transition cursor-pointer flex flex-col justify-between btn-press";
            card.innerHTML = `
                <div>
                    <div class="relative mb-4 bg-slate-100 rounded-2xl overflow-hidden h-56 sm:h-64 flex items-center justify-center border-2 border-slate-200">
                        <span class="absolute top-3 left-3 bg-amber-400 text-slate-950 font-black text-xs sm:text-sm px-3.5 py-1.5 rounded-xl shadow">
                            ${catProducts.length} MODEL MEVCUT
                        </span>
                        <img src="${coverImg}" alt="${cat.name}" class="w-full h-full object-contain" onerror="this.style.display='none'">
                    </div>
                    <h3 class="text-2xl sm:text-3xl font-black text-slate-900 mb-1">${cat.name}</h3>
                    <p class="text-base sm:text-lg font-bold text-slate-600 mb-4">
                        ${minPrice > 0 ? `${this.selectedLocation.province} Teslim Başlangıç: <span class="text-red-700 font-black">${PricingHelper.formatTRY(minPrice)}</span>` : 'Kapınıza Teslim & Ücretsiz Kurulum'}
                    </p>
                </div>
                <button type="button" class="w-full bg-slate-900 hover:bg-slate-800 text-white font-black text-xl py-4 px-5 rounded-2xl shadow flex items-center justify-center gap-3">
                    <span>Modelleri Gör</span>
                    <i class="fa-solid fa-chevron-right"></i>
                </button>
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
            grid.innerHTML = '<div class="col-span-full bg-white border-2 border-slate-300 rounded-2xl p-8 text-center font-bold text-slate-600">Bu kategoride henüz ürün bulunmuyor.</div>';
            this.showScreen('list');
            return;
        }

        grid.innerHTML = '';
        list.forEach(prod => {
            const img = (prod.images && prod.images[0]) ? prod.images[0] : 'gorseller/logo/logo.png';
            const card = document.createElement('div');
            card.className = "bg-white border-4 border-slate-300 hover:border-slate-900 rounded-3xl p-5 sm:p-6 shadow-lg flex flex-col justify-between transition cursor-pointer btn-press";
            card.innerHTML = `
                <div>
                    <div class="relative mb-4 bg-slate-100 rounded-2xl overflow-hidden h-64 sm:h-72 flex items-center justify-center border-2 border-slate-200">
                        <span class="absolute top-3 left-3 bg-amber-400 text-slate-950 font-black text-xs sm:text-sm px-3.5 py-1.5 rounded-xl shadow">
                            ÜCRETSİZ KURULUM
                        </span>
                        <img src="${img}" alt="${prod.name}" class="w-full h-full object-contain" onerror="this.style.display='none'">
                    </div>
                    <h3 class="text-2xl sm:text-3xl font-black text-slate-900 mb-2">${prod.name}</h3>
                    <p class="text-base font-bold text-slate-600 mb-4">${prod.quality_1_name} / ${prod.quality_2_name} Seçenekli</p>
                </div>
                <div>
                    <div class="bg-red-50 border-2 border-red-200 rounded-2xl p-4 text-center mb-4">
                        <span class="block text-sm font-extrabold text-slate-800">${this.selectedLocation.province} Teslim & Kurulum Dahil:</span>
                        <span class="block text-3xl sm:text-4xl font-black text-red-700 mt-0.5">${PricingHelper.formatTRY(prod.price_q1)}</span>
                    </div>
                    <button type="button" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xl py-4 px-5 rounded-2xl shadow-md border-b-4 border-emerald-800 flex items-center justify-center gap-2">
                        <span>İncele & Seçenekleri Gör</span>
                        <i class="fa-solid fa-arrow-right"></i>
                    </button>
                </div>
            `;
            card.addEventListener('click', () => this.openProductDetail(prod));
            grid.appendChild(card);
        });
        this.showScreen('list');
    },

    openProductDetail(prod) {
        this.activeProduct = prod;
        this.detailState = {
            qualityIndex: 1,
            wantsMattress: false,
            mattressId: this.mattresses[0]?.id || '',
            mattressQty: 1
        };

        document.getElementById('detail-product-name').textContent = prod.name;
        document.getElementById('detail-delivery').textContent = `${this.selectedLocation.province} (${this.selectedLocation.district}) adresinize kendi ekibimiz getirir ve ücretsiz kurar.`;

        // Galeri
        const images = (prod.images && prod.images.length) ? prod.images : ['gorseller/logo/logo.png'];
        const carousel = document.getElementById('color-carousel');
        carousel.innerHTML = images.map((img, idx) => `
            <div class="w-full shrink-0 snap-center p-2 flex items-center justify-center bg-white">
                <div class="relative w-full h-72 sm:h-96 flex items-center justify-center">
                    <img src="${img}" alt="${prod.name}" class="max-h-full max-w-full object-contain cursor-zoom-in" onclick='GalleryManager.openLightbox(${JSON.stringify(images)}, ${idx})'>
                    <span class="absolute bottom-2 right-2 bg-slate-900/85 text-white font-black text-xs px-3 py-1 rounded-lg">${idx + 1} / ${images.length}</span>
                </div>
            </div>
        `).join('');
        carousel.scrollLeft = 0;

        document.getElementById('carousel-prev-btn').onclick = () => carousel.scrollBy({ left: -carousel.clientWidth, behavior: 'smooth' });
        document.getElementById('carousel-next-btn').onclick = () => carousel.scrollBy({ left: carousel.clientWidth, behavior: 'smooth' });

        // Kalite Seçenekleri
        document.getElementById('q1-title').textContent = prod.quality_1_name;
        document.getElementById('q1-desc').textContent = prod.quality_1_desc || '1. sınıf malzeme kalitesi.';
        document.getElementById('q1-price-badge').textContent = PricingHelper.formatTRY(prod.price_q1);

        document.getElementById('q2-title').textContent = prod.quality_2_name;
        document.getElementById('q2-desc').textContent = prod.quality_2_desc || 'Çelik destekli güçlendirilmiş kalite.';
        document.getElementById('q2-price-badge').textContent = PricingHelper.formatTRY(prod.price_q2);

        document.getElementById('quality-1-btn').onclick = () => { this.detailState.qualityIndex = 1; this.syncDetailUI(); };
        document.getElementById('quality-2-btn').onclick = () => { this.detailState.qualityIndex = 2; this.syncDetailUI(); };

        // Yatak Seçenekleri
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
        } else {
            matSec.classList.add('hidden');
        }

        // Sepet ve WhatsApp Butonları
        document.getElementById('detail-add-cart-btn').onclick = () => {
            const mat = this.mattresses.find(m => m.id === this.detailState.mattressId);
            CartManager.addItem(this.activeProduct, this.detailState.qualityIndex, this.detailState.wantsMattress, mat, this.detailState.mattressQty);
        };
        document.getElementById('detail-whatsapp-btn').onclick = () => {
            const mat = this.mattresses.find(m => m.id === this.detailState.mattressId);
            CartManager.sendSingleProductWhatsAppOrder(this.activeProduct, this.detailState.qualityIndex, this.detailState.wantsMattress, mat, this.detailState.mattressQty);
        };

        this.syncDetailUI();
        this.showScreen('detail');
    },

    syncDetailUI() {
        const s = this.detailState;
        const q1Btn = document.getElementById('quality-1-btn');
        const q2Btn = document.getElementById('quality-2-btn');
        if (s.qualityIndex === 1) {
            q1Btn.className = "text-left p-5 rounded-2xl border-4 border-slate-900 bg-white shadow-md transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('q1-icon').className = "fa-solid fa-circle-check text-3xl text-emerald-600";
            q2Btn.className = "text-left p-5 rounded-2xl border-2 border-slate-300 bg-white/80 hover:bg-white shadow-sm transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('q2-icon').className = "fa-regular fa-circle text-3xl text-slate-400";
        } else {
            q2Btn.className = "text-left p-5 rounded-2xl border-4 border-slate-900 bg-white shadow-md transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('q2-icon').className = "fa-solid fa-circle-check text-3xl text-emerald-600";
            q1Btn.className = "text-left p-5 rounded-2xl border-2 border-slate-300 bg-white/80 hover:bg-white shadow-sm transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('q1-icon').className = "fa-regular fa-circle text-3xl text-slate-400";
        }

        const mNo = document.getElementById('mattress-no-btn');
        const mYes = document.getElementById('mattress-yes-btn');
        const mDetails = document.getElementById('mattress-picker-details');
        if (!s.wantsMattress) {
            mNo.className = "text-left p-5 rounded-2xl border-4 border-slate-900 bg-white shadow-md transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('mattress-no-icon').className = "fa-solid fa-circle-check text-3xl text-emerald-600";
            mYes.className = "text-left p-5 rounded-2xl border-2 border-slate-300 bg-white/80 hover:bg-white shadow-sm transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('mattress-yes-icon').className = "fa-regular fa-circle text-3xl text-slate-400";
            mDetails.classList.add('hidden');
        } else {
            mYes.className = "text-left p-5 rounded-2xl border-4 border-slate-900 bg-white shadow-md transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('mattress-yes-icon').className = "fa-solid fa-circle-check text-3xl text-emerald-600";
            mNo.className = "text-left p-5 rounded-2xl border-2 border-slate-300 bg-white/80 hover:bg-white shadow-sm transition btn-press cursor-pointer flex flex-col justify-between";
            document.getElementById('mattress-no-icon').className = "fa-regular fa-circle text-3xl text-slate-400";
            mDetails.classList.remove('hidden');
            document.getElementById('mat-qty-val').textContent = s.mattressQty;
        }

        const total = PricingHelper.calculateCardLivePrice(this.activeProduct, this.mattresses, s);
        const qName = s.qualityIndex === 1 ? this.activeProduct.quality_1_name : this.activeProduct.quality_2_name;
        const mText = s.wantsMattress ? ` • ${s.mattressQty} Yataklı` : ' • Yataksız';
        document.getElementById('sticky-bar-summary').textContent = `${this.selectedLocation.province} / ${this.selectedLocation.district} • ${qName}${mText}`;
        document.getElementById('sticky-total-price').textContent = PricingHelper.formatTRY(total);
    },

    // DİREKT SİTE İÇİNDE AÇILAN INSTAGRAM REELS & MP4 VİDEOLAR
    renderInstagramVideos(videos) {
        const sec = document.getElementById('videos-section');
        const track = document.getElementById('videos-track');
        if (!videos || !videos.length) { sec.classList.add('hidden'); return; }
        sec.classList.remove('hidden');

        track.innerHTML = videos.map(v => `
            <div class="w-64 sm:w-72 shrink-0 snap-start bg-slate-900 rounded-2xl overflow-hidden border-2 border-slate-800 relative" style="aspect-ratio:9/16;" id="vid-box-${v.id}">
                <button type="button" class="w-full h-full relative cursor-pointer group" onclick='App.playVideoDirect(${JSON.stringify(v)})'>
                    <img src="${v.cover_url || 'gorseller/logo/logo.png'}" alt="${v.title || 'Video'}" class="w-full h-full object-cover opacity-85 group-hover:scale-105 transition">
                    <div class="absolute inset-0 flex items-center justify-center">
                        <div class="w-16 h-16 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center text-2xl shadow-xl">
                            <i class="fa-solid fa-play ml-1"></i>
                        </div>
                    </div>
                    ${v.title ? `<div class="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-black/90 to-transparent text-white font-extrabold text-sm text-left">${v.title}</div>` : ''}
                </button>
            </div>
        `).join('');
    },

    playVideoDirect(video) {
        const box = document.getElementById(`vid-box-${video.id}`);
        if (!box) return;
        if (video.video_type === 'mp4') {
            box.innerHTML = `<video src="${video.video_url}" controls autoplay playsinline class="w-full h-full object-cover"></video>`;
            return;
        }
        // Instagram Reels/Post linkini sayfa içinde iframe embed olarak aç
        const match = video.video_url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
        if (match && match[1]) {
            box.innerHTML = `<iframe src="https://www.instagram.com/reel/${match[1]}/embed" class="w-full h-full border-0 bg-white" allowfullscreen allow="autoplay; encrypted-media"></iframe>`;
        } else {
            const clean = video.video_url.split('?')[0].replace(/\/$/, '');
            box.innerHTML = `<iframe src="${clean}/embed" class="w-full h-full border-0 bg-white" allowfullscreen></iframe>`;
        }
    },

    // YAZILI + FOTOĞRAFLI MÜŞTERİ YORUMLARI
    renderCustomerReviews(reviews) {
        const sec = document.getElementById('reviews-section');
        const track = document.getElementById('reviews-track');
        if (!reviews || !reviews.length) { sec.classList.add('hidden'); return; }
        sec.classList.remove('hidden');

        track.innerHTML = reviews.map(r => `
            <div class="w-72 sm:w-80 shrink-0 snap-start bg-slate-50 border-2 border-slate-300 rounded-2xl p-4 flex flex-col justify-between shadow-sm">
                <div>
                    ${r.image_url ? `<div class="mb-3 rounded-xl overflow-hidden bg-white border border-slate-200 aspect-square cursor-zoom-in" onclick='GalleryManager.openLightbox([${JSON.stringify(r.image_url)}], 0)'><img src="${r.image_url}" class="w-full h-full object-contain" loading="lazy"></div>` : ''}
                    <div class="text-amber-500 text-sm mb-1.5">★★★★★</div>
                    ${r.comment_text ? `<p class="text-base font-bold text-slate-800 leading-snug mb-3">"${r.comment_text}"</p>` : ''}
                </div>
                <div class="pt-2 border-t border-slate-200 flex items-center justify-between text-xs sm:text-sm font-black text-slate-900">
                    <span>${r.customer_name || 'Doğrulanmış Müşteri'}</span>
                    ${r.city ? `<span class="text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-lg">${r.city}</span>` : ''}
                </div>
            </div>
        `).join('');
    }
};

function showToast(msg) {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = "bg-slate-900 text-white font-extrabold px-5 py-3 rounded-2xl shadow-xl border-2 border-amber-400 text-base";
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3000);
}
document.addEventListener('DOMContentLoaded', () => App.init());