const supabaseClient = window.supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY);
const DatabaseService = {
    async getDiscountBrackets() {
        const { data } = await supabaseClient.from('discount_brackets').select('*');
        return data || [];
    },
    async getSiteSettings() {
        const { data, error } = await supabaseClient.from('site_settings').select('value').eq('key', 'general').single();
        return error ? null : data.value;
    },
    async getCategories() {
        const { data, error } = await supabaseClient.from('categories').select('*').eq('is_active', true).order('sort_order', { ascending: true });
        return error ? [] : data;
    },
    async getCatalogForLocation(province, district) {
        const [rpcRes, prodRowsRes] = await Promise.all([
            supabaseClient.rpc('get_catalog_for_location', { p_province: province, p_district: district }),
            supabaseClient.from('products').select('*')
        ]);
        const catalog = rpcRes.error ? { products: [], mattresses: [] } : (rpcRes.data || { products: [], mattresses: [] });
        const rawMap = {};
        (prodRowsRes.data || []).forEach(p => {
            rawMap[String(p.id)] = p;
        });
        catalog.products = (catalog.products || []).map(p => {
            const raw = rawMap[String(p.id)] || {};
            const tierVal = raw.discount_tier ?? raw.discount_group ?? p.discount_tier ?? 'tam';
            return {
                ...p,
                discount_tier: tierVal
            };
        });
        return catalog;
    },
    async calculateCartSummary(province, district, cartItems) {
        const payload = cartItems.map(item => ({
            cart_item_id: item.cart_item_id, product_id: item.product_id, quality_index: item.quality_index,
            quantity: item.quantity, mattress_id: item.mattress_id || null, mattress_qty: item.mattress_qty || 0
        }));
        const { data, error } = await supabaseClient.rpc('calculate_cart_summary', { p_province: province, p_district: district, p_items: payload });
        return error ? null : data;
    },
    async getInstagramVideos() {
        const { data, error } = await supabaseClient.from('instagram_videos').select('*').eq('is_active', true).order('sort_order', { ascending: true });
        return error ? [] : data;
    },
    async getCustomerReviews() {
        const { data, error } = await supabaseClient.from('customer_reviews').select('*').eq('is_active', true).order('sort_order', { ascending: true });
        return error ? [] : data;
    }
};
