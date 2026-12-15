const PricingHelper = {
    formatTRY(amount) {
        const num = Number(amount) || 0;
        return num.toLocaleString('tr-TR', { maximumFractionDigits: 0 }) + ' TL';
    },

    getRegionCode(province, district) {
        if (typeof App !== 'undefined' && App.locationRegionMap) {
            const key = `${province}_${district}`;
            if (App.locationRegionMap[key]) return App.locationRegionMap[key];
        }
        return province === 'İstanbul' ? 'istanbul' : 'uzak';
    },

    normalizeTier(rawTier) {
        const t = String(rawTier || 'tam').trim().toLowerCase();
        if (t === 'yok' || t === 'none' || t === 'indirim yok' || t === 'indirimsiz') return 'yok';
        if (t === 'dusuk' || t === 'düşük' || t === 'yari' || t === 'yarı' || t === 'ozel' || t === 'özel' || t === '500') return 'dusuk';
        return 'tam';
    },

    findBracketRow(brackets, tierKey, regionCode) {
        if (!Array.isArray(brackets)) return null;
        if (tierKey === 'dusuk') {
            return brackets.find(b => (b.tier === 'dusuk' || b.tier === 'yari') && b.region_code === regionCode) || null;
        }
        return brackets.find(b => b.tier === tierKey && b.region_code === regionCode) || null;
    },

    getBracketDiscount(tier, amount, province, district, brackets) {
        const normTier = this.normalizeTier(tier);
        if (normTier === 'yok' || amount < 10000 || !Array.isArray(brackets)) return 0;

        // Dusuk (500 TL) ozel indirimli urun 20.000 TL ve uzerine cikarsa normal ('tam') bareme gecer
        const effectiveTier = (normTier === 'dusuk' && amount >= 20000) ? 'tam' : normTier;

        const regionCode = this.getRegionCode(province, district);
        const br = this.findBracketRow(brackets, effectiveTier, regionCode);
        if (!br) return 0;

        if (amount >= 40000) return Number(br.d_40_50 || 0);
        if (amount >= 30000) return Number(br.d_30_40 || 0);
        if (amount >= 20000) return Number(br.d_20_30 || 0);
        if (amount >= 10000) return Number(br.d_10_20 || 0);
        return 0;
    },

    calculateDetailBreakdown(product, mattresses, detailState, province, district, brackets) {
        const basePrice = detailState.qualityIndex === 1
            ? Number(product.price_q1 || 0)
            : Number(product.price_q2 || 0);

        let mattressTotal = 0;
        if (detailState.wantsMattress && detailState.mattressId && detailState.mattressQty > 0) {
            const mat = mattresses.find(m => m.id === detailState.mattressId);
            if (mat) mattressTotal = Number(mat.price || 0) * Number(detailState.mattressQty);
        }

        const subtotal = basePrice + mattressTotal;
        const tier = this.normalizeTier(product.discount_tier);
        let discount = 0;
        let isSpecialOffer = false;

        if (subtotal >= 50000) {
            isSpecialOffer = true;
            discount = 0;
        } else {
            discount = this.getBracketDiscount(tier, subtotal, province, district, brackets);
        }

        return {
            subtotal,
            discount,
            isSpecialOffer,
            finalTotal: Math.max(0, subtotal - discount)
        };
    },

    calculateCartBreakdown(cartItems, products, mattresses, province, district, brackets) {
        let productsSubtotal = 0;
        let mattressesSubtotal = 0;
        let hasTamProduct = false;
        let hasDusukProduct = false;
        let dusukOnlyTotal = 0;
        const calculatedItems = [];

        (cartItems || []).forEach(item => {
            const prod = (products || []).find(p => p.id === item.product_id);
            const qty = Number(item.quantity || 1);
            const unitProdPrice = prod
                ? (item.quality_index === 1 ? Number(prod.price_q1 || 0) : Number(prod.price_q2 || 0))
                : 0;
            const totalProdPrice = unitProdPrice * qty;

            let totalMatPrice = 0;
            if (item.mattress_id && Number(item.mattress_qty) > 0) {
                const mat = (mattresses || []).find(m => m.id === item.mattress_id);
                if (mat) totalMatPrice = Number(mat.price || 0) * Number(item.mattress_qty);
            }

            const lineTotal = totalProdPrice + totalMatPrice;
            productsSubtotal += totalProdPrice;
            mattressesSubtotal += totalMatPrice;

            const tier = this.normalizeTier(prod ? prod.discount_tier : 'tam');
            if (tier === 'tam') {
                hasTamProduct = true;
            } else if (tier === 'dusuk') {
                hasDusukProduct = true;
                dusukOnlyTotal += lineTotal;
            }

            calculatedItems.push({
                cart_item_id: item.cart_item_id,
                total_product_price: totalProdPrice,
                total_mattress_price: totalMatPrice,
                discount_tier: tier
            });
        });

        const subtotal = productsSubtotal + mattressesSubtotal;
        let totalDiscount = 0;
        let isSpecialOffer = false;

        if (subtotal >= 50000) {
            isSpecialOffer = true;
            totalDiscount = 0;
        } else if (hasTamProduct) {
            // Sepette normal ('tam') indirim hakki olan urun varsa, indirimsiz urunler dahil tum sepet normal bolge indiriminden yararlanir
            totalDiscount = this.getBracketDiscount('tam', subtotal, province, district, brackets);
        } else if (hasDusukProduct) {
            // Sepette normal ('tam') urun yoksa: 20.000 TL altinda 'dusuk' (500 TL) indirimi, 20.000 TL ve uzerinde normal ('tam') 1.400 TL+ indirimi uygulanir
            const baseForDusuk = subtotal >= 20000 ? subtotal : dusukOnlyTotal;
            totalDiscount = this.getBracketDiscount('dusuk', baseForDusuk, province, district, brackets);
        } else {
            // Sepette sadece 'Indirim Yok' urunler varsa indirim 0 TL'dir
            totalDiscount = 0;
        }

        return {
            items: calculatedItems,
            products_subtotal: productsSubtotal,
            mattresses_subtotal: mattressesSubtotal,
            subtotal,
            total_discount: totalDiscount,
            is_special_offer: isSpecialOffer,
            final_total: Math.max(0, subtotal - totalDiscount)
        };
    },

    calculateCardLivePrice(product, mattresses, state) {
        const loc = (typeof App !== 'undefined' && App.selectedLocation) ? App.selectedLocation : { province: 'İstanbul', district: 'Kadıköy' };
        const brackets = (typeof App !== 'undefined' && App.discountBrackets) ? App.discountBrackets : [];
        return this.calculateDetailBreakdown(product, mattresses, state, loc.province, loc.district, brackets).finalTotal;
    }
};
