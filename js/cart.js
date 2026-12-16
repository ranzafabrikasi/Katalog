const CartManager = {
    STORAGE_KEY: 'rf_cart_v1',
    items: [],
    lastCalculatedSummary: null,

    init() {
        try {
            const saved = localStorage.getItem(this.STORAGE_KEY);
            this.items = saved ? JSON.parse(saved) : [];
        } catch (e) {
            this.items = [];
        }
        document.getElementById('open-cart-btn')?.addEventListener('click', () => this.openDrawer());
        document.getElementById('close-cart-btn')?.addEventListener('click', () => this.closeDrawer());
        document.getElementById('cart-overlay')?.addEventListener('click', () => this.closeDrawer());
        document.getElementById('whatsapp-cart-order-btn')?.addEventListener('click', () => this.sendCartWhatsAppOrder());
        this.updateBadge();
    },

    save() {
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.items));
        this.updateBadge();
        this.syncVisitorCart();
    },

    buildCartSummaryText() {
        if (!this.items || this.items.length === 0) return null;
        return this.items.map(i => {
            const gInfo = i.image_number ? ` [${i.image_number}. Görsel]` : '';
            const mInfo = i.mattress_id ? ` + ${i.mattress_qty} Yatak` : '';
            return `${i.quantity}x ${i.product_name}${gInfo} (${i.quality_name}${mInfo})`;
        }).join(' | ');
    },

    syncVisitorCart() {
        try {
            if (typeof supabaseClient === 'undefined' || !App.selectedLocation) return;
            const key = App.VISITOR_LOG_ID_KEY || 'rf_visitor_log_id_v1';
            let logId = localStorage.getItem(key);
            const summaryText = this.buildCartSummaryText();

            if (!logId) {
                logId = (typeof crypto !== 'undefined' && crypto.randomUUID)
                    ? crypto.randomUUID()
                    : '00000000-0000-4000-8000-' + Date.now().toString().padStart(12, '0');
                localStorage.setItem(key, logId);
                const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
                const regionCode = typeof PricingHelper !== 'undefined'
                    ? PricingHelper.getRegionCode(App.selectedLocation.province, App.selectedLocation.district)
                    : '';
                supabaseClient.from('visitor_logs').insert([{
                    id: logId,
                    province: App.selectedLocation.province,
                    district: App.selectedLocation.district,
                    region_code: regionCode,
                    device_type: isMobile ? 'Mobil' : 'Bilgisayar',
                    cart_summary: summaryText
                }]).then(() => {});
                return;
            }

            supabaseClient
                .from('visitor_logs')
                .update({ cart_summary: summaryText, updated_at: new Date().toISOString() })
                .eq('id', logId)
                .then(() => {});
        } catch (e) {}
    },

    updateBadge() {
        const badge = document.getElementById('cart-count-badge');
        if (badge) badge.textContent = this.items.reduce((sum, item) => sum + item.quantity, 0);
    },

    openDrawer() {
        document.getElementById('cart-overlay')?.classList.remove('hidden');
        document.getElementById('cart-drawer')?.classList.remove('translate-x-full');
        this.refreshAndRender();
    },

    closeDrawer() {
        document.getElementById('cart-overlay')?.classList.add('hidden');
        document.getElementById('cart-drawer')?.classList.add('translate-x-full');
    },

    async addItem(product, qualityIndex, wantsMattress, mattress, mattressQty, imageIndex = 0) {
        const matId = (wantsMattress && mattress && mattressQty > 0) ? mattress.id : null;
        const mQty = matId ? mattressQty : 0;
        const images = (product.images && product.images.length) ? product.images : [];
        const safeIdx = (imageIndex >= 0 && imageIndex < images.length) ? imageIndex : 0;
        const selectedImg = images[safeIdx] || '';
        const imageNumber = safeIdx + 1;
        const totalImages = images.length || 1;

        const existing = this.items.find(i =>
            i.product_id === product.id &&
            i.quality_index === qualityIndex &&
            (i.image_number || 1) === imageNumber &&
            i.mattress_id === matId &&
            (i.mattress_qty / i.quantity) === mQty
        );
        if (existing) {
            existing.quantity += 1;
            existing.mattress_qty += mQty;
        } else {
            this.items.push({
                cart_item_id: 'ci_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                product_id: product.id,
                product_name: product.name,
                product_image: selectedImg,
                image_number: imageNumber,
                total_images: totalImages,
                quality_index: qualityIndex,
                quality_name: qualityIndex === 1 ? product.quality_1_name : product.quality_2_name,
                quantity: 1,
                mattress_id: matId,
                mattress_name: matId ? mattress.name : null,
                mattress_qty: mQty
            });
        }
        this.save();
        showToast(`${product.name} (${imageNumber}. Görsel) sepete eklendi!`);
        await this.refreshAndRender();
    },

    async updateQuantity(cartItemId, delta) {
        const idx = this.items.findIndex(i => i.cart_item_id === cartItemId);
        if (idx === -1) return;
        const item = this.items[idx];
        const perUnitMatQty = item.quantity > 0 ? (item.mattress_qty / item.quantity) : 0;
        const newQty = item.quantity + delta;
        if (newQty <= 0) this.items.splice(idx, 1);
        else {
            item.quantity = newQty;
            item.mattress_qty = Math.round(perUnitMatQty * newQty);
        }
        this.save();
        await this.refreshAndRender();
    },

    async removeItem(cartItemId) {
        this.items = this.items.filter(i => i.cart_item_id !== cartItemId);
        this.save();
        await this.refreshAndRender();
    },

    async refreshAndRender() {
        const container = document.getElementById('cart-items-container');
        const footer = document.getElementById('cart-summary-footer');
        if (!container || !footer) return;

        if (this.items.length === 0) {
            container.innerHTML = '<p class="text-center font-bold text-slate-500 mt-10">Sepetiniz şu an boş.</p>';
            footer.classList.add('hidden');
            this.lastCalculatedSummary = null;
            return;
        }

        const loc = App.selectedLocation;
        if (!loc) return;

        const summary = PricingHelper.calculateCartBreakdown(
            this.items,
            App.products,
            App.mattresses,
            loc.province,
            loc.district,
            App.discountBrackets
        );

        this.lastCalculatedSummary = summary;
        container.innerHTML = '';

        this.items.forEach(item => {
            const calc = summary.items.find(c => c.cart_item_id === item.cart_item_id) || {};
            const imgBadge = item.image_number
                ? `<span class="inline-block bg-slate-900 text-white text-[11px] font-bold px-2 py-0.5 rounded mb-1">Seçilen: ${item.image_number}. Görsel (${item.image_number}/${item.total_images || 1})</span>`
                : '';
            const row = document.createElement('div');
            row.className = "flex gap-3 border-2 border-slate-300 rounded-2xl p-3 bg-white";
            row.innerHTML = `
                <img src="${item.product_image}" class="w-16 h-20 object-contain bg-slate-100 rounded-lg" onerror="this.style.display='none'">
                <div class="flex-1 text-sm">
                    <div class="font-black text-base text-slate-900">${item.product_name}</div>
                    ${imgBadge}
                    <div class="font-bold text-slate-600">Kalite: ${item.quality_name}</div>
                    <div class="font-extrabold text-slate-900">Ürün: ${PricingHelper.formatTRY(calc.total_product_price)}</div>
                    ${item.mattress_id ? `<div class="font-bold text-amber-800">Yatak: ${item.mattress_name} (${item.mattress_qty} Adet) — ${PricingHelper.formatTRY(calc.total_mattress_price)}</div>` : ''}
                    <div class="flex items-center justify-between mt-2">
                        <div class="inline-flex items-center border-2 border-slate-300 rounded-lg">
                            <button type="button" class="px-2.5 py-0.5 font-black" onclick="CartManager.updateQuantity('${item.cart_item_id}', -1)">-</button>
                            <span class="px-2 font-black">${item.quantity}</span>
                            <button type="button" class="px-2.5 py-0.5 font-black" onclick="CartManager.updateQuantity('${item.cart_item_id}', 1)">+</button>
                        </div>
                        <button type="button" class="text-red-600 font-bold underline text-xs" onclick="CartManager.removeItem('${item.cart_item_id}')">Çıkar</button>
                    </div>
                </div>`;
            container.appendChild(row);
        });

        document.getElementById('summary-products').textContent = PricingHelper.formatTRY(summary.products_subtotal);
        document.getElementById('summary-mattresses').textContent = PricingHelper.formatTRY(summary.mattresses_subtotal);

        const discRow = document.getElementById('summary-discount-row');
        const waBtn = document.getElementById('whatsapp-cart-order-btn');

        if (summary.is_special_offer) {
            if (discRow) {
                discRow.classList.remove('hidden');
                discRow.innerHTML = `<span class="text-amber-800">50.000 TL+ Sepet Avantajı:</span><span class="bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold px-2 py-0.5 rounded-md">Size Özel İndirim Teklifi Al</span>`;
            }
            if (waBtn) {
                waBtn.innerHTML = `<i class="fa-brands fa-whatsapp text-lg"></i><span>Size Özel İndirim Teklifi Al</span>`;
            }
        } else {
            if (discRow) {
                if (Number(summary.total_discount) > 0) {
                    discRow.classList.remove('hidden');
                    discRow.innerHTML = `<span>Sepet İndirimi:</span><span id="summary-discount">-${PricingHelper.formatTRY(summary.total_discount)}</span>`;
                } else {
                    discRow.classList.add('hidden');
                }
            }
            if (waBtn) {
                waBtn.innerHTML = `<i class="fa-brands fa-whatsapp text-lg"></i><span>WhatsApp'tan Sipariş Ver</span>`;
            }
        }

        document.getElementById('summary-final').textContent = PricingHelper.formatTRY(summary.final_total);
        footer.classList.remove('hidden');
    },

    sendSingleProductWhatsAppOrder(product, qualityIndex, wantsMattress, mattress, mattressQty, imageIndex = 0) {
        const loc = App.selectedLocation;
        const images = (product.images && product.images.length) ? product.images : [];
        const safeIdx = (imageIndex >= 0 && imageIndex < images.length) ? imageIndex : 0;
        const imageNumber = safeIdx + 1;
        const totalImages = images.length || 1;
        const selectedImgPath = images[safeIdx] || '';
        const imgFileName = selectedImgPath ? selectedImgPath.split('/').pop() : '';

        const singleItem = [{
            cart_item_id: 'single_1',
            product_id: product.id,
            quality_index: qualityIndex,
            quantity: 1,
            mattress_id: (wantsMattress && mattress && mattressQty > 0) ? mattress.id : null,
            mattress_qty: (wantsMattress && mattress && mattressQty > 0) ? mattressQty : 0
        }];
        const summary = PricingHelper.calculateCartBreakdown(
            singleItem,
            App.products,
            App.mattresses,
            loc.province,
            loc.district,
            App.discountBrackets
        );
        const qName = qualityIndex === 1 ? product.quality_1_name : product.quality_2_name;
        const imgLine = imgFileName
            ? `🖼️ *Seçilen Görsel:* ${imageNumber}. Görsel (${imageNumber}/${totalImages}) — (${imgFileName})\n`
            : `🖼️ *Seçilen Görsel:* ${imageNumber}. Görsel (${imageNumber}/${totalImages})\n`;

        let msg = `Merhaba *RANZA FABRİKASI*, aşağıdaki ürün için sipariş talebi oluşturmak istiyorum:\n\n📍 *Teslimat Bölgesi:* ${loc.province} / ${loc.district}\n🛏️ *Ürün:* ${product.name}\n${imgLine}✨ *Malzeme Kalitesi:* ${qName}\n💰 *Ürün Fiyatı:* ${PricingHelper.formatTRY(summary.products_subtotal)}\n`;
        msg += (wantsMattress && mattress && mattressQty > 0)
            ? `🛌 *Yatak:* ${mattress.name} (${mattressQty} Adet) - ${PricingHelper.formatTRY(summary.mattresses_subtotal)}\n`
            : `🛌 *Yatak:* İstenmiyor\n`;

        if (summary.is_special_offer) {
            msg += `🎁 *Not:* 50.000 TL ve üzeri sipariş — Size Özel İndirim Teklifi talep ediyorum.\n✅ *Liste Toplamı:* ${PricingHelper.formatTRY(summary.final_total)}`;
        } else {
            if (Number(summary.total_discount) > 0) msg += `*İndirim:* -${PricingHelper.formatTRY(summary.total_discount)}\n`;
            msg += `✅ *Kapıya Teslim & Kurulum Dahil Toplam:* ${PricingHelper.formatTRY(summary.final_total)}`;
        }
        this.openWhatsAppUrl(msg);
    },

    sendCartWhatsAppOrder() {
        if (!this.lastCalculatedSummary || this.items.length === 0) return;
        const loc = App.selectedLocation, sum = this.lastCalculatedSummary;
        let msg = `Merhaba *RANZA FABRİKASI*, sepetimdeki ürünler için sipariş talebi oluşturmak istiyorum:\n\n📍 *Teslimat Konumu:* ${loc.province} / ${loc.district}\n\n*SİPARİŞ DETAYLARI:*\n`;
        this.items.forEach((item, index) => {
            const calc = sum.items.find(c => c.cart_item_id === item.cart_item_id) || {};
            const imgNum = item.image_number || 1;
            const totImg = item.total_images || 1;
            const fileName = item.product_image ? item.product_image.split('/').pop() : '';
            const imgText = fileName ? `${imgNum}. Görsel (${imgNum}/${totImg} - ${fileName})` : `${imgNum}. Görsel (${imgNum}/${totImg})`;
            msg += `${index + 1}. *${item.product_name}* (${item.quantity} Adet)\n   - Seçilen Görsel: *${imgText}*\n   - Kalite: ${item.quality_name} (${PricingHelper.formatTRY(calc.total_product_price)})\n`;
            if (item.mattress_id) msg += `   - Yatak: ${item.mattress_name} (${item.mattress_qty} Adet - ${PricingHelper.formatTRY(calc.total_mattress_price)})\n`;
        });
        if (sum.is_special_offer) {
            msg += `\n🎁 *Not:* 50.000 TL ve üzeri sepet — Size Özel İndirim Teklifi talep ediyorum.\n✅ *LİSTE TOPLAMI:* ${PricingHelper.formatTRY(sum.final_total)}`;
        } else {
            if (Number(sum.total_discount) > 0) msg += `\n*Sepet İndirimi:* -${PricingHelper.formatTRY(sum.total_discount)}\n`;
            msg += `\n✅ *ÖDENECEK TOPLAM TUTAR:* ${PricingHelper.formatTRY(sum.final_total)}`;
        }
        this.openWhatsAppUrl(msg);
    },

    openWhatsAppUrl(message) {
        const phone = (App.siteSettings?.whatsapp_number || '905550000000').replace(/\D/g, '');
        window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank');
    }
};
