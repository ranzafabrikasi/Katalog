const CartManager = {
    STORAGE_KEY: 'rf_cart_v1', items: [], lastCalculatedSummary: null,
    init() {
        try { const saved = localStorage.getItem(this.STORAGE_KEY); this.items = saved ? JSON.parse(saved) : []; } catch (e) { this.items = []; }
        document.getElementById('open-cart-btn').addEventListener('click', () => this.openDrawer());
        document.getElementById('close-cart-btn').addEventListener('click', () => this.closeDrawer());
        document.getElementById('cart-overlay').addEventListener('click', () => this.closeDrawer());
        document.getElementById('whatsapp-cart-order-btn').addEventListener('click', () => this.sendCartWhatsAppOrder());
        this.updateBadge();
    },
    save() { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.items)); this.updateBadge(); },
    updateBadge() { document.getElementById('cart-count-badge').textContent = this.items.reduce((sum, item) => sum + item.quantity, 0); },
    openDrawer() { document.getElementById('cart-overlay').classList.remove('hidden'); document.getElementById('cart-drawer').classList.add('open'); this.refreshAndRender(); },
    closeDrawer() { document.getElementById('cart-overlay').classList.add('hidden'); document.getElementById('cart-drawer').classList.remove('open'); },
    async addItem(product, qualityIndex, wantsMattress, mattress, mattressQty) {
        const matId = (wantsMattress && mattress && mattressQty > 0) ? mattress.id : null;
        const mQty = matId ? mattressQty : 0;
        const existing = this.items.find(i => i.product_id === product.id && i.quality_index === qualityIndex && i.mattress_id === matId && (i.mattress_qty / i.quantity) === mQty);
        if (existing) { existing.quantity += 1; existing.mattress_qty += mQty; }
        else {
            this.items.push({
                cart_item_id: 'ci_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                product_id: product.id, product_name: product.name, product_image: (product.images && product.images[0]) ? product.images[0] : '',
                quality_index: qualityIndex, quality_name: qualityIndex === 1 ? product.quality_1_name : product.quality_2_name,
                quantity: 1, mattress_id: matId, mattress_name: matId ? mattress.name : null, mattress_qty: mQty
            });
        }
        this.save(); showToast('Ürün sepete eklendi.'); await this.refreshAndRender();
    },
    async updateQuantity(cartItemId, delta) {
        const idx = this.items.findIndex(i => i.cart_item_id === cartItemId);
        if (idx === -1) return;
        const item = this.items[idx], perUnitMatQty = item.quantity > 0 ? (item.mattress_qty / item.quantity) : 0, newQty = item.quantity + delta;
        if (newQty <= 0) this.items.splice(idx, 1);
        else { item.quantity = newQty; item.mattress_qty = Math.round(perUnitMatQty * newQty); }
        this.save(); await this.refreshAndRender();
    },
    async removeItem(cartItemId) { this.items = this.items.filter(i => i.cart_item_id !== cartItemId); this.save(); await this.refreshAndRender(); },
    async refreshAndRender() {
        const container = document.getElementById('cart-items-container'), footer = document.getElementById('cart-summary-footer');
        if (this.items.length === 0) { container.innerHTML = '<p style="text-align:center; color:#6B7280; margin-top:40px;">Sepetiniz şu an boş.</p>'; footer.classList.add('hidden'); this.lastCalculatedSummary = null; return; }
        const loc = App.selectedLocation; if (!loc) return;
        container.innerHTML = '<p style="text-align:center; color:#6B7280;">Hesaplanıyor...</p>';
        const summary = await DatabaseService.calculateCartSummary(loc.province, loc.district, this.items);
        if (!summary) { container.innerHTML = '<p style="color:red;">Hesaplama hatası.</p>'; return; }
        this.lastCalculatedSummary = summary; container.innerHTML = '';
        this.items.forEach(item => {
            const calc = summary.items.find(c => c.cart_item_id === item.cart_item_id) || {};
            const row = document.createElement('div'); row.className = 'cart-item';
            row.innerHTML = `<img src="${item.product_image}" class="cart-item-img" onerror="this.style.display='none'"><div class="cart-item-info"><div class="cart-item-title">${item.product_name}</div><div class="cart-item-meta">Kalite: ${item.quality_name}</div><div class="cart-item-meta">Ürün Tutarı: <strong>${PricingHelper.formatTRY(calc.total_product_price)}</strong></div>${item.mattress_id ? `<div class="cart-item-meta">Yatak: ${item.mattress_name} (${item.mattress_qty} Adet)</div><div class="cart-item-meta">Yatak Tutarı: <strong>${PricingHelper.formatTRY(calc.total_mattress_price)}</strong></div>` : ''}<div class="cart-item-controls"><div class="qty-stepper"><button onclick="CartManager.updateQuantity('${item.cart_item_id}', -1)">-</button><span>${item.quantity}</span><button onclick="CartManager.updateQuantity('${item.cart_item_id}', 1)">+</button></div><button class="remove-item-btn" onclick="CartManager.removeItem('${item.cart_item_id}')">Çıkar</button></div></div>`;
            container.appendChild(row);
        });
        document.getElementById('summary-products').textContent = PricingHelper.formatTRY(summary.products_subtotal);
        document.getElementById('summary-mattresses').textContent = PricingHelper.formatTRY(summary.mattresses_subtotal);
        document.getElementById('summary-subtotal').textContent = PricingHelper.formatTRY(summary.subtotal);
        const discRow = document.getElementById('summary-discount-row');
        if (Number(summary.total_discount) > 0) { discRow.classList.remove('hidden'); document.getElementById('summary-discount').textContent = '-' + PricingHelper.formatTRY(summary.total_discount); } else discRow.classList.add('hidden');
        document.getElementById('summary-final').textContent = PricingHelper.formatTRY(summary.final_total);
        footer.classList.remove('hidden');
    },
    async sendSingleProductWhatsAppOrder(product, qualityIndex, wantsMattress, mattress, mattressQty) {
        const loc = App.selectedLocation;
        const singleItem = [{ cart_item_id: 'single_1', product_id: product.id, quality_index: qualityIndex, quantity: 1, mattress_id: (wantsMattress && mattress && mattressQty > 0) ? mattress.id : null, mattress_qty: (wantsMattress && mattress && mattressQty > 0) ? mattressQty : 0 }];
        const summary = await DatabaseService.calculateCartSummary(loc.province, loc.district, singleItem);
        const qName = qualityIndex === 1 ? product.quality_1_name : product.quality_2_name;
        let msg = `Merhaba *RANZA FABRİKASI*, aşağıdaki ürün için sipariş talebi oluşturmak istiyorum:\n\n📍 *Teslimat Bölgesi:* ${loc.province} / ${loc.district}\n🛏️ *Ürün:* ${product.name}\n✨ *Malzeme Kalitesi:* ${qName}\n💰 *Ürün Fiyatı:* ${PricingHelper.formatTRY(summary ? summary.products_subtotal : 0)}\n`;
        msg += (wantsMattress && mattress && mattressQty > 0) ? `🛌 *Yatak:* ${mattress.name} (${mattressQty} Adet) - ${PricingHelper.formatTRY(summary ? summary.mattresses_subtotal : 0)}\n` : `🛌 *Yatak:* İstenmiyor\n`;
        if (summary) { msg += `\n*Ara Toplam:* ${PricingHelper.formatTRY(summary.subtotal)}\n`; if (Number(summary.total_discount) > 0) msg += `*İndirim:* -${PricingHelper.formatTRY(summary.total_discount)}\n`; msg += `✅ *Ödenecek Toplam Tutar:* ${PricingHelper.formatTRY(summary.final_total)}`; }
        this.openWhatsAppUrl(msg);
    },
    sendCartWhatsAppOrder() {
        if (!this.lastCalculatedSummary || this.items.length === 0) return;
        const loc = App.selectedLocation, sum = this.lastCalculatedSummary;
        let msg = `Merhaba *RANZA FABRİKASI*, sepetimdeki ürünler için sipariş talebi oluşturmak istiyorum:\n\n📍 *Teslimat Konumu:* ${loc.province} / ${loc.district}\n\n*SİPARİŞ DETAYLARI:*\n`;
        this.items.forEach((item, index) => {
            const calc = sum.items.find(c => c.cart_item_id === item.cart_item_id) || {};
            msg += `${index + 1}. *${item.product_name}* (${item.quantity} Adet)\n   - Kalite: ${item.quality_name} (${PricingHelper.formatTRY(calc.total_product_price)})\n`;
            if (item.mattress_id) msg += `   - Yatak: ${item.mattress_name} (${item.mattress_qty} Adet - ${PricingHelper.formatTRY(calc.total_mattress_price)})\n`;
        });
        msg += `\n*Ürünler Toplamı:* ${PricingHelper.formatTRY(sum.products_subtotal)}\n*Yataklar Toplamı:* ${PricingHelper.formatTRY(sum.mattresses_subtotal)}\n*Ara Toplam:* ${PricingHelper.formatTRY(sum.subtotal)}\n`;
        if (Number(sum.total_discount) > 0) msg += `*Sepet İndirimi:* -${PricingHelper.formatTRY(sum.total_discount)}\n`;
        msg += `✅ *ÖDENECEK TOPLAM TUTAR:* ${PricingHelper.formatTRY(sum.final_total)}`;
        this.openWhatsAppUrl(msg);
    },
    openWhatsAppUrl(message) { const phone = (App.siteSettings?.whatsapp_number || '905550000000').replace(/\D/g, ''); window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank'); }
};