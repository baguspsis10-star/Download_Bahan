// =====================================================================
// LOGIKA UTAMA APLIKASI MOD HUB
// =====================================================================
let currentLang = localStorage.getItem('modhub_lang') || 'id';
let currentCategory = 'all';
let iklanSearchTerbuka = false;
let nativeAdDismissed = false;
let nativeTimerInterval = null;
let promoSlideTimer = null;

// =====================================================================
// ROTASI TOP PROMO BANNER (AUTO SLIDER BANYAK GAMBAR PER PRODUK)
// =====================================================================
function loadRotatingPromoBanner() {
    const wrapper = document.getElementById('topPromoBanner');
    const linkEl = document.getElementById('promoBannerLink');
    if (!wrapper || !linkEl) return;

    if (typeof ENABLE_TOP_PROMO !== 'undefined' && !ENABLE_TOP_PROMO) {
        wrapper.style.display = 'none';
        return;
    }
    if (typeof PROMO_BANNERS === 'undefined' || PROMO_BANNERS.length === 0) {
        wrapper.style.display = 'none';
        return;
    }

    let nextIndex = 0;
    if (typeof PROMO_ROTATION_MODE !== 'undefined' && PROMO_ROTATION_MODE === 'random') {
        nextIndex = Math.floor(Math.random() * PROMO_BANNERS.length);
    } else {
        const lastIndex = parseInt(localStorage.getItem('promo_banner_idx') || '-1', 10);
        nextIndex = (lastIndex + 1) % PROMO_BANNERS.length;
        localStorage.setItem('promo_banner_idx', String(nextIndex));
    }

    const promo = PROMO_BANNERS[nextIndex];
    const slides = Array.isArray(promo.images) && promo.images.length > 0
        ? promo.images
        : (promo.img ? [promo.img] : []);

    if (slides.length === 0) {
        wrapper.style.display = 'none';
        return;
    }

    linkEl.href = promo.url;
    linkEl.innerHTML = `
        <div class="promo-slider-track" id="promoSliderTrack">
            ${slides.map((src, i) => `<img src="${src}" alt="${promo.name} - Gambar ${i + 1}">`).join('')}
        </div>
        ${slides.length > 1 ? `
            <div class="promo-dots" id="promoDots">
                ${slides.map((_, i) => `<span class="promo-dot${i === 0 ? ' active' : ''}"></span>`).join('')}
            </div>
        ` : ''}
    `;

    wrapper.style.display = 'block';

    // Catat klik ke Google Analytics (GA4)
    linkEl.onclick = function() {
        if (typeof gtag === 'function') {
            gtag('event', 'promo_banner_click', {
                'product_name': promo.name,
                'banner_index': nextIndex + 1
            });
        }
    };

    // Jalankan auto-scroll jika gambar lebih dari 1 (1 → 2 → 3 → 1 → ...)
    clearInterval(promoSlideTimer);
    if (slides.length > 1) {
        const track = document.getElementById('promoSliderTrack');
        const dots = document.querySelectorAll('#promoDots .promo-dot');
        const intervalMs = typeof PROMO_SLIDE_INTERVAL !== 'undefined' ? PROMO_SLIDE_INTERVAL : 3000;
        let currentSlide = 0;

        promoSlideTimer = setInterval(() => {
            currentSlide = (currentSlide + 1) % slides.length;
            if (track) {
                track.style.transform = `translateX(-${currentSlide * 100}%)`;
            }
            dots.forEach((dot, idx) => {
                dot.classList.toggle('active', idx === currentSlide);
            });
        }, intervalMs);
    }
}

// =====================================================================
// HELPER INJECT SCRIPT IKLAN ADSTERRA (300x250 & NATIVE BANNER + TOMBOL X)
// =====================================================================
function loadAdsterraIframe(containerEl, key, width, height) {
    if (!containerEl || !key) return;
    containerEl.innerHTML = '';

    const iframe = document.createElement('iframe');
    iframe.width = width;
    iframe.height = height;
    iframe.frameBorder = '0';
    iframe.scrolling = 'no';
    iframe.style.border = 'none';
    iframe.style.overflow = 'hidden';
    iframe.style.maxWidth = '100%';
    containerEl.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
        <!DOCTYPE html>
        <html>
        <head><style>body{margin:0;padding:0;display:flex;justify-content:center;align-items:center;background:transparent;}</style></head>
        <body>
            <script type="text/javascript">
                atOptions = {
                    'key' : '${key}',
                    'format' : 'iframe',
                    'height' : ${height},
                    'width' : ${width},
                    'params' : {}
                };
            <\/script>
            <script type="text/javascript" src="https://www.highperformanceformat.com/${key}/invoke.js"><\/script>
        </body>
        </html>
    `);
    doc.close();
}

function createNativeAdSlot() {
    const t = I18N[currentLang];
    const slot = document.createElement('div');
    slot.className = 'native-ad-slot';
    slot.innerHTML = `
        <div class="native-ad-header">
            <span>${t.sponsorHeader}</span>
            <div class="native-ad-action-area">
                <span class="ad-close-badge">${t.hideAdWait(10)}</span>
            </div>
        </div>
        <div class="native-ad-body">
            <div id="container-${ADSTERRA_NATIVE_KEY}"></div>
        </div>
    `;

    const bodyEl = slot.querySelector('.native-ad-body');
    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.src = ADSTERRA_NATIVE_SCRIPT;
    bodyEl.appendChild(script);

    clearInterval(nativeTimerInterval);
    let nativeSeconds = 10;
    const actionArea = slot.querySelector('.native-ad-action-area');

    nativeTimerInterval = setInterval(() => {
        nativeSeconds--;
        if (!document.body.contains(slot)) {
            clearInterval(nativeTimerInterval);
            return;
        }

        const langNow = I18N[currentLang];
        if (nativeSeconds > 0) {
            actionArea.innerHTML = `<span class="ad-close-badge">${langNow.hideAdWait(nativeSeconds)}</span>`;
        } else {
            clearInterval(nativeTimerInterval);
            actionArea.innerHTML = `<button type="button" class="btn-close-ad" onclick="dismissNativeAd()" title="Sembunyikan Iklan">${langNow.hideAdBtn}</button>`;
        }
    }, 1000);

    return slot;
}

function dismissNativeAd() {
    nativeAdDismissed = true;
    clearInterval(nativeTimerInterval);
    document.querySelectorAll('.native-ad-slot').forEach(el => el.remove());
}

// =====================================================================
// RENDER KARTU MOD + SISIPKAN NATIVE BANNER DI TENGAH GRID
// =====================================================================
function renderModCards() {
    const grid = document.getElementById('modGrid');
    if (!grid) return;
    const t = I18N[currentLang];

    grid.innerHTML = MOD_LIST.map(item => {
        const titleText = item.title[currentLang] || item.title.id;
        const catText = item.categoryLabel[currentLang] || item.categoryLabel.id;
        const safeTitle = titleText.replace(/'/g, "\\'");
        const fallbackText = encodeURIComponent(titleText);

        let badgeHtml = '';
        if (item.badgeKey === 'new') {
            badgeHtml = `<span class="badge-tag">${t.badgeNew}</span>`;
        } else if (item.badgeKey === 'popular') {
            badgeHtml = `<span class="badge-tag popular">${t.badgePopular}</span>`;
        }

        const downloadButtonsHtml = item.downloads.map(dl => {
            const btnLabel = dl.label[currentLang] || dl.label.id;
            const readyLabel = (dl.readyLabel[currentLang] || dl.readyLabel.id).replace(/'/g, "\\'");
            const safeUrl = dl.url.replace(/'/g, "\\'");
            const safeName = (dl.analyticsName || item.title.id).replace(/'/g, "\\'");

            return `
                <a href="${ADSTERRA_SMARTLINK_URL}" target="_blank" class="btn-action btn-unlock"
                   onclick="prosesSafelink(this, '${safeUrl}', '${safeName}', '${readyLabel}')">
                    ${btnLabel}
                </a>
            `;
        }).join('');

        return `
            <article class="mod-card" data-category="${item.tags.join(' ')}" data-search="${(item.title.id + ' ' + item.title.en + ' ' + item.categoryLabel.id + ' ' + item.categoryLabel.en).toLowerCase()}">
                <div class="thumb-box" onclick="bukaIklanDirect()">
                    <div class="thumb-top-badges">
                        <span class="badge-index">#${item.id}</span>
                        ${badgeHtml}
                    </div>
                    <span class="badge-host">${item.host}</span>
                    <img src="https://img.youtube.com/vi/${item.youtubeId}/hqdefault.jpg"
                         alt="${titleText}"
                         loading="lazy"
                         onerror="this.onerror=null; this.src='https://placehold.co/600x338/161f32/94a3b8?text=${fallbackText}';">
                </div>
                <div class="card-body">
                    <div class="card-meta-top">
                        <div class="card-category">${catText}</div>
                        <button type="button" class="btn-share-icon" onclick="shareMod('${safeTitle}')" title="${t.shareBtn}">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                            ${t.shareBtn}
                        </button>
                    </div>
                    <h2 class="card-title">${titleText}</h2>
                    <div class="file-specs">
                        <span class="spec-pill">📦 ${item.format}</span>
                        <span class="spec-pill">📱 ${item.size}</span>
                        <span class="spec-pill no-pass">🔓 ${t.noPassword}</span>
                    </div>
                    <a href="${item.tutorialUrl}" target="_blank" rel="noopener noreferrer" class="tutorial-link">
                        ${t.tutorialBtn}
                    </a>
                    <div class="card-actions">
                        ${downloadButtonsHtml}
                    </div>
                </div>
            </article>
        `;
    }).join('');

    refreshInFeedNativeAds();
}

function refreshInFeedNativeAds() {
    const grid = document.getElementById('modGrid');
    if (!grid) return;

    grid.querySelectorAll('.native-ad-slot').forEach(el => el.remove());

    if (nativeAdDismissed) return;

    const visibleCards = Array.from(grid.querySelectorAll('.mod-card'))
        .filter(card => card.style.display !== 'none');

    if (visibleCards.length > 4) {
        const adSlot = createNativeAdSlot();
        grid.insertBefore(adSlot, visibleCards[4]);
    }
}

// =====================================================================
// PENGATURAN BAHASA (INDONESIA & ENGLISH)
// =====================================================================
function setLanguage(lang) {
    currentLang = lang === 'en' ? 'en' : 'id';
    localStorage.setItem('modhub_lang', currentLang);
    document.documentElement.lang = currentLang;

    document.getElementById('langBtnId').classList.toggle('active', currentLang === 'id');
    document.getElementById('langBtnEn').classList.toggle('active', currentLang === 'en');

    const t = I18N[currentLang];
    const promoBar = document.getElementById('txtPromoBar');
    if (promoBar) promoBar.innerText = t.promoBar;

    document.getElementById('txtGuideBtn').innerText = t.guideBtn;
    document.getElementById('txtOfficialBadge').innerText = t.officialBadge;
    document.getElementById('txtChannelSub').innerText = t.channelSub;
    document.getElementById('txtSaweriaHero').innerText = t.saweriaHero;
    document.getElementById('searchInput').placeholder = t.searchPlaceholder;
    document.getElementById('chipAll').innerText = t.chipAll;
    document.getElementById('txtEmptyTitle').innerText = t.emptyTitle;
    document.getElementById('txtEmptyDesc').innerText = t.emptyDesc;
    document.getElementById('txtSupportTitle').innerText = t.supportTitle;
    document.getElementById('txtSupportDesc').innerText = t.supportDesc;
    document.getElementById('txtSupportBtn').innerText = t.supportBtn;
    document.getElementById('txtFooter').innerHTML = t.footerHtml;
    document.getElementById('txtModalTitle').innerText = t.modalTitle;

    const modalBody = document.getElementById('txtModalBody');
    modalBody.innerHTML = t.modalSteps.map((stepHtml, idx) => `
        <div class="step-item">
            <div class="step-badge">${idx + 1}</div>
            <div>${stepHtml}</div>
        </div>
    `).join('');

    renderModCards();
    applyFilters();
}

// =====================================================================
// SCROLL HANDLER: TRANSISI HERO CHANNEL + TOMBOL BACK TO TOP
// =====================================================================
function handlePageScroll() {
    const navbar = document.getElementById('topNavbar');
    const heroCard = document.getElementById('heroChannelCard');
    const backTopBtn = document.getElementById('backToTopBtn');

    if (navbar && heroCard) {
        const heroBottom = heroCard.getBoundingClientRect().bottom;
        const navHeight = navbar.offsetHeight;

        if (heroBottom <= navHeight + 8) {
            navbar.classList.add('is-scrolled');
            heroCard.classList.add('is-docked');
        } else {
            navbar.classList.remove('is-scrolled');
            heroCard.classList.remove('is-docked');
        }
    }

    if (backTopBtn) {
        if (window.scrollY > 360) {
            backTopBtn.classList.add('visible');
        } else {
            backTopBtn.classList.remove('visible');
        }
    }
}

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// =====================================================================
// SHARE / SALIN LINK MOD & TOAST
// =====================================================================
function showToast(message) {
    const toast = document.getElementById('toastNotif');
    if (!toast) return;
    toast.innerText = message;
    toast.classList.add('show');
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => {
        toast.classList.remove('show');
    }, 2400);
}

function shareMod(title) {
    const t = I18N[currentLang];
    const baseUrl = window.location.origin + window.location.pathname;
    const shareUrl = `${baseUrl}?q=${encodeURIComponent(title)}`;

    if (navigator.share) {
        navigator.share({
            title: `${title} - MANAGER ABAL-ABAL`,
            text: `Download ${title} - MANAGER ABAL-ABAL:`,
            url: shareUrl
        }).catch(() => {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(() => {
            showToast(t.toastCopied);
        }).catch(() => {
            showToast(t.toastReady);
        });
    } else {
        const tempInput = document.createElement('input');
        tempInput.value = shareUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        showToast(t.toastCopied);
    }
}

function trackSaweriaClick(placement) {
    if (typeof gtag === 'function') {
        gtag('event', 'saweria_click', {
            'placement': placement || 'unknown'
        });
    }
}

function bukaIklanDirect() {
    window.open(ADSTERRA_SMARTLINK_URL, '_blank');
}

function bukaIklanSearch() {
    if (!iklanSearchTerbuka) {
        bukaIklanDirect();
        iklanSearchTerbuka = true;
    }
}

function openGuideModal() {
    document.getElementById('guideModal').classList.add('open');
}

function closeGuideModal() {
    bukaIklanDirect();
    document.getElementById('guideModal').classList.remove('open');
}

function selectCategory(chipElement, category) {
    currentCategory = category;
    document.querySelectorAll('.cat-chip').forEach(btn => btn.classList.remove('active'));
    chipElement.classList.add('active');
    applyFilters();
}

function clearSearch() {
    const input = document.getElementById('searchInput');
    input.value = '';
    applyFilters();
    input.focus();
}

function applyFilters() {
    const t = I18N[currentLang];
    const input = document.getElementById('searchInput');
    const filterText = input.value.toLowerCase().trim();
    const clearBtn = document.getElementById('clearSearchBtn');
    const cards = document.querySelectorAll('.mod-card');
    const noResults = document.getElementById('noResultsMessage');
    const counter = document.getElementById('itemCounter');

    clearBtn.style.display = filterText.length > 0 ? 'flex' : 'none';

    let visibleCount = 0;

    cards.forEach(card => {
        const searchableText = card.getAttribute('data-search') || '';
        const cardCats = card.getAttribute('data-category') || '';

        const matchesSearch = searchableText.includes(filterText);
        const matchesCat = currentCategory === 'all' || cardCats.includes(currentCategory);

        if (matchesSearch && matchesCat) {
            card.style.display = 'flex';
            visibleCount++;
        } else {
            card.style.display = 'none';
        }
    });

    counter.innerText = t.filesAvailable(visibleCount);
    noResults.style.display = visibleCount === 0 ? 'block' : 'none';
    refreshInFeedNativeAds();
}

// =====================================================================
// PROSES SAFELINK + BANNER 300x250 + TOMBOL X SETELAH 10 DETIK
// =====================================================================
function prosesSafelink(anchorElement, realDownloadUrl, fileName, readyLabel) {
    if (anchorElement.classList.contains('btn-waiting') || anchorElement.classList.contains('btn-ready')) {
        return;
    }

    const t = I18N[currentLang];
    let timeLeft = 10;
    const parentGroup = anchorElement.parentElement;
    const shortName = readyLabel || fileName || 'File Mod';

    anchorElement.style.display = 'none';

    let adBox = parentGroup.querySelector('.countdown-ad-box');
    if (!adBox) {
        adBox = document.createElement('div');
        adBox.className = 'countdown-ad-box';
        adBox.innerHTML = `
            <div class="countdown-ad-header">
                <span class="countdown-ad-tag">${t.countdownAdTag}</span>
                <div class="countdown-ad-action">
                    <span class="ad-close-badge">${t.hideAdWait(timeLeft)}</span>
                </div>
            </div>
            <div class="countdown-ad-frame"></div>
        `;
        parentGroup.insertBefore(adBox, parentGroup.firstChild);

        const adFrame = adBox.querySelector('.countdown-ad-frame');
        loadAdsterraIframe(adFrame, ADSTERRA_300X250_KEY, 300, 250);
    }

    const countdownBtn = document.createElement('button');
    countdownBtn.type = 'button';
    countdownBtn.className = 'btn-action btn-waiting';
    countdownBtn.innerHTML = t.preparingText(shortName, timeLeft);
    parentGroup.insertBefore(countdownBtn, anchorElement);

    const timer = setInterval(() => {
        timeLeft--;
        const langNow = I18N[currentLang];
        countdownBtn.innerHTML = langNow.preparingText(shortName, timeLeft);

        const adAction = adBox ? adBox.querySelector('.countdown-ad-action') : null;
        if (adAction && timeLeft > 0) {
            adAction.innerHTML = `<span class="ad-close-badge">${langNow.hideAdWait(timeLeft)}</span>`;
        }

        if (timeLeft <= 0) {
            clearInterval(timer);
            countdownBtn.className = 'btn-action btn-ready';
            countdownBtn.innerHTML = langNow.readyText(shortName);

            if (adAction) {
                adAction.innerHTML = `<button type="button" class="btn-close-ad" onclick="this.closest('.countdown-ad-box').remove()" title="Sembunyikan Iklan">${langNow.hideAdBtn}</button>`;
            }

            countdownBtn.onclick = function() {
                if (typeof gtag === 'function') {
                    gtag('event', 'file_download', {
                        'file_name': fileName || 'Unknown File',
                        'file_url': realDownloadUrl
                    });
                }

                countdownBtn.className = 'btn-action btn-downloaded';
                countdownBtn.innerHTML = I18N[currentLang].downloadedText(shortName);

                window.open(realDownloadUrl, '_blank');
            };
        }
    }, 1000);
}

// =====================================================================
// INISIALISASI SAAT HALAMAN DIBUKA
// =====================================================================
window.addEventListener('scroll', handlePageScroll, { passive: true });
window.addEventListener('resize', handlePageScroll, { passive: true });

window.addEventListener('DOMContentLoaded', function() {
    loadRotatingPromoBanner();
    setLanguage(currentLang);
    handlePageScroll();

    const urlParams = new URLSearchParams(window.location.search);
    const query = urlParams.get('q') || urlParams.get('cari');

    if (query) {
        const searchInput = document.getElementById('searchInput');
        searchInput.value = decodeURIComponent(query);
        applyFilters();
    }
});
