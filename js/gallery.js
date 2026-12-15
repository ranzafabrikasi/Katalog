const GalleryManager = {
    lightboxImages: [], lightboxIndex: 0,
    init() {
        const modal = document.getElementById('lightbox-modal');
        document.getElementById('lightbox-close').addEventListener('click', () => this.closeLightbox());
        document.getElementById('lightbox-prev').addEventListener('click', () => this.navigateLightbox(-1));
        document.getElementById('lightbox-next').addEventListener('click', () => this.navigateLightbox(1));
        modal.addEventListener('click', (e) => { if (e.target === modal) this.closeLightbox(); });
        document.addEventListener('keydown', (e) => {
            if (modal.classList.contains('hidden')) return;
            if (e.key === 'Escape') this.closeLightbox();
            if (e.key === 'ArrowLeft') this.navigateLightbox(-1);
            if (e.key === 'ArrowRight') this.navigateLightbox(1);
        });
    },
    openLightbox(images, startIndex = 0) {
        if (!images || images.length === 0) return;
        this.lightboxImages = images; this.lightboxIndex = startIndex;
        document.getElementById('lightbox-img').src = this.lightboxImages[this.lightboxIndex];
        document.getElementById('lightbox-modal').classList.remove('hidden');
    },
    closeLightbox() { document.getElementById('lightbox-modal').classList.add('hidden'); },
    navigateLightbox(dir) {
        if (this.lightboxImages.length <= 1) return;
        this.lightboxIndex = (this.lightboxIndex + dir + this.lightboxImages.length) % this.lightboxImages.length;
        document.getElementById('lightbox-img').src = this.lightboxImages[this.lightboxIndex];
    },
    slideCardGallery(productId, direction) {
        const track = document.getElementById(`gal-track-${productId}`);
        if (track) track.scrollBy({ left: direction * track.clientWidth, behavior: 'smooth' });
    }
};
function scrollSlider(elementId, amount) { const el = document.getElementById(elementId); if (el) el.scrollBy({ left: amount, behavior: 'smooth' }); }