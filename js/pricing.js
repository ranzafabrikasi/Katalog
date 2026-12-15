const PricingHelper = {
    formatTRY(amount) { return (Number(amount) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' TL'; },
    calculateCardLivePrice(product, mattresses, state) {
        const basePrice = state.qualityIndex === 1 ? Number(product.price_q1) : Number(product.price_q2);
        let mattressTotal = 0;
        if (state.wantsMattress && state.mattressId && state.mattressQty > 0) {
            const mat = mattresses.find(m => m.id === state.mattressId);
            if (mat) mattressTotal = Number(mat.price) * state.mattressQty;
        }
        return basePrice + mattressTotal;
    }
};