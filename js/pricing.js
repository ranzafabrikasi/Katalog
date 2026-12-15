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
        const tier = product.discount_tier || 'tam';
        let discount = 0;
        let isSpecialOffer = false;

        if (subtotal >= 50000) {
            isSpecialOffer = true;
            discount = 0;
        } else if (tier !== 'yok' && subtotal >= 10000 && Array.isArray(brackets)) {
            const regionCode = this.getRegionCode(province, district);
            const br = brackets.find(b => b.tier === tier && b.region_code === regionCode);
            if (br) {
                if (subtotal >= 40000) discount = Number(br.d_40_50 || 0);
                else if (subtotal >= 30000) discount = Number(br.d_30_40 || 0);
                else if (subtotal >= 20000) discount = Number(br.d_20_30 || 0);
                else if (subtotal >= 10000) discount = Number(br.d_10_20 || 0);
            }
        }

        return {
            subtotal,
            discount,
            isSpecialOffer,
            finalTotal: Math.max(0, subtotal - discount)
        };
    },

    calculateCardLivePrice(product, mattresses, state) {
        const loc = (typeof App !== 'undefined' && App.selectedLocation) ? App.selectedLocation : { province: 'İstanbul', district: 'Kadıköy' };
        const brackets = (typeof App !== 'undefined' && App.discountBrackets) ? App.discountBrackets : [];
        return this.calculateDetailBreakdown(product, mattresses, state, loc.province, loc.district, brackets).finalTotal;
    }
};
