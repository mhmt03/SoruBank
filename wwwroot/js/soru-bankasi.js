function safeGetElementById(id) { return document.getElementById(id); }
window.safeGetElementById = safeGetElementById;

function showGlobalLoader(title, subtitle) {
    const overlay = document.getElementById('globalLoadingOverlay');
    if (!overlay) return;
    const titleEl = document.getElementById('globalLoadingTitle');
    const subEl = document.getElementById('globalLoadingSubtitle');
    if (titleEl && title) titleEl.textContent = title;
    if (subEl && subtitle) subEl.textContent = subtitle;
    overlay.style.opacity = '1';
    overlay.classList.remove('d-none');
    overlay.style.display = 'flex';
}
window.showGlobalLoader = showGlobalLoader;

function updateGlobalLoader(title, subtitle) {
    const titleEl = document.getElementById('globalLoadingTitle');
    const subEl = document.getElementById('globalLoadingSubtitle');
    if (titleEl && title) titleEl.textContent = title;
    if (subEl && subtitle) subEl.textContent = subtitle;
}
window.updateGlobalLoader = updateGlobalLoader;

function hideGlobalLoader() {
    const overlay = document.getElementById('globalLoadingOverlay');
    if (!overlay) return;
    overlay.style.opacity = '0';
    setTimeout(() => {
        overlay.classList.add('d-none');
        overlay.style.display = 'none';
    }, 200);
}
window.hideGlobalLoader = hideGlobalLoader;

// GLOBAL DEÄİÅKENLER
let sorular = []; 
let duzenlenenSoruIndex = null; 
let cropper = null; 
let soruResmiBase64 = null; 
let secilenMaxGenislik = 800;
let soruEkleModal = null;
let cropperModal = null;
let soruOnizlemeModal = null;
let aktifOnizlemeIndex = 0;

// ============================================
// INDEXEDDB YÖNETİMİ (Yüksek Kapasite)
// ============================================
const dbHandler = {
    dbName: 'SoruBankasiDB',
    version: 1,
    storeName: 'workspace',
    db: null,

    init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.version);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(this.storeName)) {
                    db.createObjectStore(this.storeName);
                }
            };
            request.onsuccess = (e) => {
                this.db = e.target.result;
                resolve();
            };
            request.onerror = (e) => reject(e);
        });
    },

    async save(key, data) {
        if (!this.db) await this.init();
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            const request = store.put(data, key);
            request.onsuccess = () => resolve();
            request.onerror = (e) => reject(e);
        });
    },

    async get(key) {
        if (!this.db) await this.init();
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            const request = store.get(key);
            request.onsuccess = (e) => resolve(e.target.result);
            request.onerror = (e) => reject(e);
        });
    }
};

/**
 * Mevcut çalışmayı IndexedDB'ye kaydeder
 */
async function saveToWorkspace() {
    await dbHandler.save('sorular', sorular);
    const bankaAdi = document.getElementById('bankaAdi')?.value || localStorage.getItem('bankaAdi');
    if (bankaAdi) await dbHandler.save('bankaAdi', bankaAdi);
}

/**
 * Çalışmayı IndexedDB'den yükler
 */
async function loadFromWorkspace() {
    try {
        const savedSorular = await dbHandler.get('sorular');
        if (savedSorular && Array.isArray(savedSorular) && savedSorular.length > 0) {
            showGlobalLoader("Soru Bankası Yükleniyor...", `${savedSorular.length} adet soru ve görseller çalışma alanına aktarılıyor...`);
            sorular = savedSorular;
            // Tarayıcıya loader'ı çizmesi için kısa bir gecikme ver
            await new Promise(r => setTimeout(r, 60));
            guncelleSoruListesi();
        } else if (savedSorular && Array.isArray(savedSorular)) {
            sorular = savedSorular;
            guncelleSoruListesi();
        }
        const savedBankaAdi = await dbHandler.get('bankaAdi');
        if (savedBankaAdi) {
            const input = document.getElementById('bankaAdi');
            if (input) input.value = savedBankaAdi;
            localStorage.setItem('bankaAdi', savedBankaAdi);
        }
    } catch (err) {
        console.error('Yükleme hatası:', err);
    } finally {
        setTimeout(() => {
            hideGlobalLoader();
        }, 300);
    }
}

// Eski LocalStorage fonksiyonlarını IndexedDB'ye yönlendir
function saveToLocalStorage() { saveToWorkspace(); }
function loadSorular() { loadFromWorkspace(); }

// ============================================
// SAYFA YÜKLENDİÄİNDE ÇALIÅACAK FONKSİYONLAR
// ============================================

document.addEventListener('DOMContentLoaded', function () {
    initializeApp();
});

function initializeApp() {
    // Modal instance'larını oluştur
    soruEkleModal = new bootstrap.Modal(document.getElementById('soruEkleModal'));
    cropperModal = new bootstrap.Modal(document.getElementById('cropperModal'));
    const onizlemeEl = document.getElementById('soruOnizlemeModal');
    if (onizlemeEl) {
        soruOnizlemeModal = new bootstrap.Modal(onizlemeEl);
    }


    // Event listener'ları bağla
    bindEventListeners();

    // Matematik araç çubuğunu başlat
    initializeMathToolbar();

    // Sortable'ı başlat (sürükle-bırak için)
    initializeSortable();

    // Sütun görünüm düzenini yükle
    applyInitialCardLayout();

    // IndexedDB'yi başlat
    dbHandler.init().then(() => {
        // Local storage'dan soruları yükle (varsa) - Geriye dönük uyumluluk ve ilk yükleme
        loadFromWorkspace();
    });

    // Toplu soru ekleme event'i
    // document.getElementById('topluSoruResimInput')?.addEventListener('change', topluSoruResimleriYukle);

    document.addEventListener('keydown', function(e) {
        const modalEl = document.getElementById('soruEkleModal');
        const isModalOpen = modalEl && modalEl.classList.contains('show');

        const pdfModalEl = document.getElementById('pdfSecModal');
        const isPdfModalOpen = pdfModalEl && pdfModalEl.classList.contains('show');

        // Ctrl + K veya Cmd + K kısayolu ile Soru Ekle modalını kaydet
        if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
            if (isModalOpen) {
                e.preventDefault();
                e.stopPropagation();
                document.getElementById('soruKaydetBtn')?.click();
                return;
            }
        }


        // Alt + Q ile PDF seri modunda soru ekle
        if (isPdfModalOpen && e.altKey && !e.ctrlKey && !e.metaKey && ((e.key || '').toLowerCase() === 'q' || e.code === 'KeyQ')) {
            if (document.getElementById('pdfSeriEkleBtn')?.style.display !== 'none') {
                e.preventDefault();
                e.stopPropagation();
                document.getElementById('pdfSeriEkleBtn')?.click();
                return;
            }
        }


        // Alt + S ile pdf kırpma alanını sıfırla
        if (isPdfModalOpen && e.altKey && (e.key === 's' || e.key === 'S')) {
            e.preventDefault();
            e.stopPropagation();
            const activeCropper = window.pdfCropper || pdfCropper;
            if (activeCropper) {
                activeCropper.clear(); // Clear the crop box
                if (typeof showNotification === 'function') {
                    showNotification('Kırpma alanı temizlendi.', 'info');
                }
            }
            return;
        }

        // Alt + R ile PDF modalında en son yapılan seçim en/boyunu tekrar uygula
        if (isPdfModalOpen && e.altKey && !e.ctrlKey && !e.metaKey && ((e.key || '').toLowerCase() === 'r' || e.code === 'KeyR')) {
            e.preventDefault();
            e.stopPropagation();
            const activeCropper = window.pdfCropper || pdfCropper;
            if (activeCropper && window.lastPdfCropSize) {
                const w = window.lastPdfCropSize.width;
                const h = window.lastPdfCropSize.height;
                const cur = activeCropper.getData();
                activeCropper.crop();
                let x = cur.x;
                let y = cur.y;
                if (!(cur && cur.width > 5 && cur.height > 5)) {
                    const containerEl = document.getElementById('pdfCropperContainer');
                    const canvas = activeCropper.getCanvasData();
                    const scale = canvas.naturalWidth ? (canvas.width / canvas.naturalWidth) : 1;
                    const viewCenterX = containerEl ? ((containerEl.scrollLeft + containerEl.clientWidth / 2 - canvas.left) / scale) : (canvas.naturalWidth / 2);
                    const viewCenterY = containerEl ? ((containerEl.scrollTop + containerEl.clientHeight / 2 - canvas.top) / scale) : (canvas.naturalHeight / 2);
                    x = Math.max(0, Math.min(canvas.naturalWidth - w, viewCenterX - w / 2));
                    y = Math.max(0, Math.min(canvas.naturalHeight - h, viewCenterY - h / 2));
                }
                activeCropper.setData({ x: x, y: y, width: w, height: h });
                if (typeof showNotification === 'function') {
                    showNotification('Son seçim boyutu tekrar uygulandı (Alt+R).', 'info');
                }
            } else if (typeof showNotification === 'function') {
                showNotification('Henüz hafızaya alınmış bir seçim yok.', 'warning');
            }
            return;
        }

        // Ok tuşları ile PDF modalında scroll yapma
        if (isPdfModalOpen && !e.altKey && !e.ctrlKey && !e.metaKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            if (tag !== 'input' && tag !== 'select' && tag !== 'textarea') {
                const containerEl = document.getElementById('pdfCropperContainer');
                if (containerEl) {
                    e.preventDefault();
                    const step = e.shiftKey ? 140 : 60;
                    if (e.key === 'ArrowUp') containerEl.scrollBy({ top: -step, behavior: 'auto' });
                    else if (e.key === 'ArrowDown') containerEl.scrollBy({ top: step, behavior: 'auto' });
                    else if (e.key === 'ArrowLeft') containerEl.scrollBy({ left: -step, behavior: 'auto' });
                    else if (e.key === 'ArrowRight') containerEl.scrollBy({ left: step, behavior: 'auto' });
                }
                return;
            }
        }


        // PageUp / PageDown ile PDF sayfaları arasında geçiş
        if (isPdfModalOpen && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'PageUp' || e.key === 'PageDown')) {
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            if (tag !== 'input' && tag !== 'select' && tag !== 'textarea') {
                e.preventDefault();
                e.stopPropagation();
                if (e.key === 'PageUp') {
                    document.getElementById('pdfPrevPageBtn')?.click();
                } else {
                    document.getElementById('pdfNextPageBtn')?.click();
                }
                return;
            }
        }


        // Alt + A, Alt + B, Alt + C, Alt + D, Alt + E kısayolları ile doğru cevabı seçme
        if ((isModalOpen || (isPdfModalOpen && document.getElementById('pdfDogruCevapContainer')?.style.display !== 'none')) && e.altKey && !e.ctrlKey && !e.metaKey) {
            const keyLower = (e.key || '').toLowerCase();
            const code = e.code || '';
            let secilenHarf = null;

            if (keyLower === 'a' || code === 'KeyA') secilenHarf = 'A';
            else if (keyLower === 'b' || code === 'KeyB') secilenHarf = 'B';
            else if (keyLower === 'c' || code === 'KeyC') secilenHarf = 'C';
            else if (keyLower === 'd' || code === 'KeyD') secilenHarf = 'D';
            else if (keyLower === 'e' || code === 'KeyE') secilenHarf = 'E';

            if (secilenHarf) {
                e.preventDefault();
                e.stopPropagation();
                
                if (isPdfModalOpen) {
                    const targetPdfRadio = document.getElementById(`pdfDogru${secilenHarf}`);
                    if (targetPdfRadio) {
                        targetPdfRadio.checked = true;
                        targetPdfRadio.dispatchEvent(new Event('change', { bubbles: true }));
                        if (typeof showNotification === 'function') {
                            showNotification(`PDF Doğru cevap: ${secilenHarf} şıkkı olarak seçildi (Alt+${secilenHarf})`, 'info');
                        }
                    }
                } else if (isModalOpen) {
                    const targetRadio = document.getElementById(`dogruSik_${secilenHarf}`);
                    if (targetRadio) {
                        targetRadio.checked = true;
                        targetRadio.dispatchEvent(new Event('change', { bubbles: true }));
                        if (typeof showNotification === 'function') {
                            showNotification(`Doğru cevap: ${secilenHarf} şıkkı olarak seçildi (Alt+${secilenHarf})`, 'info');
                        }
                    }
                }
                return;
            }
        }


        // Alt + 1..5 kısayolları ile zorluk seviyesi seçme
        if ((isModalOpen || isPdfModalOpen) && e.altKey && !e.ctrlKey && !e.metaKey) {
            const zorlukMap = {
                '1': { value: 'cokKolay', label: 'Çok Kolay' },
                '2': { value: 'kolay', label: 'Kolay' },
                '3': { value: 'orta', label: 'Orta' },
                '4': { value: 'zor', label: 'Zor' },
                '5': { value: 'cokZor', label: 'Çok Zor' }
            };
            const keyDigit = (e.key || '').replace(/[^1-5]/g, '');
            const codeDigit = (e.code || '').replace(/^(Digit|Numpad)/, '');
            const num = zorlukMap[keyDigit] ? keyDigit : (zorlukMap[codeDigit] ? codeDigit : null);

            if (num) {
                e.preventDefault();
                e.stopPropagation();
                const secilen = zorlukMap[num];

                if (isPdfModalOpen) {
                    const targetPdfZorluk = document.getElementById(`pdfZorluk_${secilen.value}`);
                    if (targetPdfZorluk) {
                        targetPdfZorluk.checked = true;
                        targetPdfZorluk.dispatchEvent(new Event('change', { bubbles: true }));
                        if (typeof showNotification === 'function') {
                            showNotification(`PDF Zorluk: ${secilen.label} (Alt+${num})`, 'info');
                        }
                    }
                } else if (isModalOpen) {
                    const zorlukSelect = document.getElementById('zorlukSelect');
                    if (zorlukSelect) {
                        zorlukSelect.value = secilen.value;
                        zorlukSelect.dispatchEvent(new Event('change', { bubbles: true }));
                        if (typeof showNotification === 'function') {
                            showNotification(`Zorluk: ${secilen.label} (Alt+${num})`, 'info');
                        }
                    }
                }
                return;
            }
        }

        const onizlemeModalEl = document.getElementById('soruOnizlemeModal');
        const isOnizlemeOpen = onizlemeModalEl && onizlemeModalEl.classList.contains('show');
        if (isOnizlemeOpen) {
            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onizlemeOncekiSoru();
                return;
            }
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                onizlemeSonrakiSoru();
                return;
            }
        }


        if (isModalOpen) {
            const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
            const isEditingText = activeTag === 'input' || activeTag === 'textarea';
            if (!isEditingText) {
                if (e.key === 'ArrowLeft') oncekiSoru();
                if (e.key === 'ArrowRight') sonrakiSoru();
            }
        }
    });

    console.log('âœ… Soru Bankası Uygulaması başlatıldı');
}

// ============================================
// EVENT LISTENER'LAR
// ============================================

function bindEventListeners() {
    // Soru Ekle butonu
    document.getElementById('soruEkleBtn')?.addEventListener('click', soruEkleModalAc);

    // Soru Kaydet butonları
    document.getElementById('soruKaydetBtn')?.addEventListener('click', (e) => soruKaydet(e, false));
    document.getElementById('soruKaydetVeKapatBtn')?.addEventListener('click', (e) => soruKaydet(e, true));

    // Cropper modal kapanınca alttaki soruEkleModal açıksa body scroll kilidini koru
    const cropperModalEl = document.getElementById('cropperModal');
    if (cropperModalEl) {
        cropperModalEl.addEventListener('hidden.bs.modal', () => {
            const soruModalEl = document.getElementById('soruEkleModal');
            if (soruModalEl && soruModalEl.classList.contains('show')) {
                document.body.classList.add('modal-open');
            }
        });
    }

    // Soru Ekle modalı kapatılırken kaydedilmemiş soru varsa uyar
    const soruEkleModalEl = document.getElementById('soruEkleModal');
    if (soruEkleModalEl) {
        soruEkleModalEl.addEventListener('hide.bs.modal', (e) => {
            if (bypassUnsavedCheck) {
                bypassUnsavedCheck = false;
                return;
            }
            const soruMetniVal = window.safeGetElementById('soruMetniInput')?.value?.trim() || '';
            if (duzenlenenSoruIndex === null && (soruResmiBase64 || soruMetniVal)) {
                e.preventDefault();
                if (confirm('Eklenmemiş bir soru var. Bankaya kaydedip kapatmak ister misiniz?\n\nTamam: Kaydet ve Kapat\nİptal: Kaydetmeden Kapat')) {
                    soruKaydet(null, true);
                } else {
                    bypassUnsavedCheck = true;
                    soruEkleModal.hide();
                }
            }
        });
    }

    // Resim seçme butonları
    document.getElementById('soruResmiSecBtn')?.addEventListener('click', () => {
        document.getElementById('soruResmiInput').click();
    });

    document.getElementById('soruResmiInput')?.addEventListener('change', soruResmiSec);
    document.getElementById('kameraResmiInput')?.addEventListener('change', soruResmiSec);

    // Kameradan Çek butonu & WebRTC Kamera Modalı
    let kameraStream = null;
    const kameraModalEl = document.getElementById('kameraModal');
    const kameraModal = kameraModalEl ? new bootstrap.Modal(kameraModalEl) : null;

    function stopKameraStream() {
        if (kameraStream) {
            kameraStream.getTracks().forEach(t => t.stop());
            kameraStream = null;
        }
        const videoEl = document.getElementById('kameraVideo');
        if (videoEl) videoEl.srcObject = null;
    }

    if (kameraModalEl) {
        kameraModalEl.addEventListener('hidden.bs.modal', stopKameraStream);
    }

    document.getElementById('kameraResmiSecBtn')?.addEventListener('click', async () => {
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isMobile || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !kameraModal) {
            document.getElementById('kameraResmiInput')?.click();
            return;
        }
        try {
            kameraStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
                audio: false
            });
            const videoEl = document.getElementById('kameraVideo');
            if (videoEl) videoEl.srcObject = kameraStream;
            kameraModal.show();
        } catch (err) {
            console.warn('WebRTC kamera açılamadı, dosya seçiciye geçiliyor:', err);
            document.getElementById('kameraResmiInput')?.click();
        }
    });

    document.getElementById('kameraDosyaSecFallbackBtn')?.addEventListener('click', () => {
        if (kameraModal) kameraModal.hide();
        document.getElementById('kameraResmiInput')?.click();
    });

    document.getElementById('kameraCekBtn')?.addEventListener('click', () => {
        const videoEl = document.getElementById('kameraVideo');
        const canvasEl = document.getElementById('kameraCanvas');
        if (!videoEl || !canvasEl || !videoEl.videoWidth) return;

        canvasEl.width = videoEl.videoWidth;
        canvasEl.height = videoEl.videoHeight;
        const ctx = canvasEl.getContext('2d');
        ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
        const dataUrl = canvasEl.toDataURL('image/jpeg', 0.92);

        if (kameraModal) kameraModal.hide();
        openImageInCropper(dataUrl);
    });

    // Cropper düzenleme araçları (Döndürme, Siyah-Beyaz, Sıfırla)
    document.getElementById('cropperRotateLeftBtn')?.addEventListener('click', () => { if (cropper) cropper.rotate(-90); });
    document.getElementById('cropperRotateRightBtn')?.addEventListener('click', () => { if (cropper) cropper.rotate(90); });
    document.getElementById('cropperTiltLeftBtn')?.addEventListener('click', () => { if (cropper) cropper.rotate(-5); });
    document.getElementById('cropperTiltRightBtn')?.addEventListener('click', () => { if (cropper) cropper.rotate(5); });
    document.getElementById('cropperBwBtn')?.addEventListener('click', () => {
        setCropperBwMode(!cropperBwActive);
    });
    document.getElementById('cropperResetBtn')?.addEventListener('click', () => {
        if (cropper) cropper.reset();
        setCropperBwMode(false);
    });

    // Panodan Yapıştır butonu
    document.getElementById('panodanYapistirBtn')?.addEventListener('click', () => {
        panodanResimYapistir();
    });

    // Soru Resmi Önizleme alanına sürükle-bırak (Drag & Drop) desteği
    const previewArea = document.getElementById('soruResmiPreview');
    if (previewArea) {
        previewArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.stopPropagation();
            previewArea.style.borderColor = '#198754';
            previewArea.style.backgroundColor = '#f0fff4';
        });
        ['dragleave', 'dragend'].forEach(evtName => {
            previewArea.addEventListener(evtName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                previewArea.style.borderColor = '#dee2e6';
                previewArea.style.backgroundColor = '#f8f9fa';
            });
        });
        previewArea.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            previewArea.style.borderColor = '#dee2e6';
            previewArea.style.backgroundColor = '#f8f9fa';
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                const droppedFile = e.dataTransfer.files[0];
                if (droppedFile.type && droppedFile.type.startsWith('image/')) {
                    if (droppedFile.size > 5 * 1024 * 1024) {
                        showNotification('Resim boyutu en fazla 5MB olabilir!', 'error');
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                        gosterSoruResmiOnizleme(evt.target.result);
                        showNotification('Resim başarıyla yüklendi!', 'success');
                    };
                    reader.readAsDataURL(droppedFile);
                } else {
                    showNotification('Lütfen geçerli bir resim dosyası bırakın.', 'warning');
                }
            }
        });
    }

    // Cropper onayla butonu
    document.getElementById('cropperOnaylaBtn')?.addEventListener('click', cropperOnayla);

    // Banka kaydet butonu
    document.getElementById('bankaKaydetBtn')?.addEventListener('click', bankaKaydet);

    // Export butonları
    document.querySelectorAll('[onclick^="wordOlustur"]').forEach(btn => {
        btn.onclick = null; // Eski onclick'i kaldır
        const args = btn.getAttribute('onclick').match(/\(([^)]+)\)/)[1].split(',');
        btn.addEventListener('click', () => {
            const kaynak = args[0].replace(/'/g, '');
            const anahtarli = args[1].trim() === 'true';
            wordOlustur(kaynak, anahtarli);
        });
    });

    document.querySelectorAll('[onclick^="pdfOlustur"]').forEach(btn => {
        btn.onclick = null;
        const args = btn.getAttribute('onclick').match(/\(([^)]+)\)/)[1].split(',');
        btn.addEventListener('click', () => {
            const kaynak = args[0].replace(/'/g, '');
            const anahtarli = args[1].trim() === 'true';
            pdfOlustur(kaynak, anahtarli);
        });
    });
}

// ============================================
// MATEMATİK & SEMBOL ARAÇ ÇUBUÄU YÖNETİMİ
// ============================================

let sonSeciliInput = null;

const SUPERSCRIPT_MAP = {
    '0': 'â°', '1': 'Â¹', '2': 'Â²', '3': 'Â³', '4': 'â´', '5': 'âµ', '6': 'â¶', '7': 'â·', '8': 'â¸', '9': 'â¹',
    '+': 'âº', '-': 'â»', '=': 'â¼', '(': 'â½', ')': 'â¾', 'n': 'â¿', 'i': 'â±', 'x': 'Ë£', 'y': 'Ê¸', 'a': 'áµƒ', 'b': 'áµ‡'
};

const SUBSCRIPT_MAP = {
    '0': 'â‚€', '1': 'â‚', '2': 'â‚‚', '3': 'â‚ƒ', '4': 'â‚„', '5': 'â‚…', '6': 'â‚†', '7': 'â‚‡', '8': 'â‚ˆ', '9': 'â‚‰',
    '+': 'â‚Š', '-': 'â‚‹', '=': 'â‚Œ', '(': 'â‚', ')': 'â‚', 'a': 'â‚', 'e': 'â‚‘', 'o': 'â‚’', 'x': 'â‚“', 'h': 'â‚•', 'k': 'â‚–', 'l': 'â‚—', 'm': 'â‚˜', 'n': 'â‚™', 'p': 'â‚š', 's': 'â‚›', 't': 'â‚œ'
};

const AUTO_REPLACE_RULES = [
    { from: /\^0/g, to: 'â°' },
    { from: /\^1/g, to: 'Â¹' },
    { from: /\^2/g, to: 'Â²' },
    { from: /\^3/g, to: 'Â³' },
    { from: /\^4/g, to: 'â´' },
    { from: /\^5/g, to: 'âµ' },
    { from: /\^6/g, to: 'â¶' },
    { from: /\^7/g, to: 'â·' },
    { from: /\^8/g, to: 'â¸' },
    { from: /\^9/g, to: 'â¹' },
    { from: /\^\+/g, to: 'âº' },
    { from: /\^\-/g, to: 'â»' },
    { from: /\^n/g, to: 'â¿' },
    { from: /\^x/g, to: 'Ë£' },
    { from: /\^y/g, to: 'Ê¸' },
    { from: /_0/g, to: 'â‚€' },
    { from: /_1/g, to: 'â‚' },
    { from: /_2/g, to: 'â‚‚' },
    { from: /_3/g, to: 'â‚ƒ' },
    { from: /_4/g, to: 'â‚„' },
    { from: /_5/g, to: 'â‚…' },
    { from: /_6/g, to: 'â‚†' },
    { from: /_7/g, to: 'â‚‡' },
    { from: /_8/g, to: 'â‚ˆ' },
    { from: /_9/g, to: 'â‚‰' },
    { from: /_\+/g, to: 'â‚Š' },
    { from: /_\-/g, to: 'â‚‹' },
    { from: /\+\-/g, to: 'Â±' },
    { from: /<=/g, to: 'â‰¤' },
    { from: />=/g, to: 'â‰¥' },
    { from: /!=/g, to: 'â‰ ' },
    { from: /->/g, to: 'â†’' },
    { from: /=>/g, to: 'â‡’' }
];

function initializeMathToolbar() {
    const inputIds = ['soruMetniInput', 'A', 'B', 'C', 'D', 'E'];
    inputIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('focus', () => { sonSeciliInput = el; });
            el.addEventListener('click', () => { sonSeciliInput = el; });
            el.addEventListener('input', () => { applyAutoReplace(el); });
        }
    });
}

function getAktifGirisElementi() {
    if (sonSeciliInput && document.body.contains(sonSeciliInput)) {
        return sonSeciliInput;
    }
    return document.getElementById('soruMetniInput');
}

function sembolEkle(sembol) {
    const input = getAktifGirisElementi();
    if (!input) return;

    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const val = input.value || '';

    input.value = val.substring(0, start) + sembol + val.substring(end);
    const newPos = start + sembol.length;
    input.focus();
    input.setSelectionRange(newPos, newPos);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

function secileniUstIndisYap() {
    metinDonustur(c => SUPERSCRIPT_MAP[c] || c, 'Â²');
}

function secileniAltIndisYap() {
    metinDonustur(c => SUBSCRIPT_MAP[c] || c, 'â‚');
}

function metinDonustur(mapFn, defaultChar) {
    const input = getAktifGirisElementi();
    if (!input) return;

    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const val = input.value || '';

    if (start !== end) {
        const selected = val.substring(start, end);
        let result = '';
        for (let i = 0; i < selected.length; i++) {
            result += mapFn(selected[i]);
        }
        input.value = val.substring(0, start) + result + val.substring(end);
        input.focus();
        input.setSelectionRange(start, start + result.length);
    } else {
        sembolEkle(defaultChar);
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

function toggleMathDrawer() {
    const drawer = document.getElementById('mathSymbolsDrawer');
    const text = document.getElementById('toggleMathDrawerText');
    const icon = document.getElementById('toggleMathDrawerIcon');
    if (!drawer) return;

    if (drawer.classList.contains('d-none')) {
        drawer.classList.remove('d-none');
        if (text) text.textContent = 'Daralt';
        if (icon) icon.className = 'bi bi-chevron-up';
    } else {
        drawer.classList.add('d-none');
        if (text) text.textContent = 'Tüm Semboller';
        if (icon) icon.className = 'bi bi-chevron-down';
    }
}

function applyAutoReplace(input) {
    if (!input || !input.value) return;
    const cursorPos = input.selectionStart;
    let text = input.value;
    let changed = false;

    for (const rule of AUTO_REPLACE_RULES) {
        if (rule.from.test(text)) {
            text = text.replace(rule.from, rule.to);
            changed = true;
        }
    }

    if (changed) {
        const diff = input.value.length - text.length;
        input.value = text;
        const newPos = Math.max(0, cursorPos - diff);
        input.setSelectionRange(newPos, newPos);
    }
}

window.sembolEkle = sembolEkle;
window.secileniUstIndisYap = secileniUstIndisYap;
window.secileniAltIndisYap = secileniAltIndisYap;
window.toggleMathDrawer = toggleMathDrawer;

// ============================================
// SORU EKLEME/DÜZENLEME FONKSİYONLARI
// ============================================

/**
 * Soru Ekleme modalını açar ve formu temizler
 */
async function soruEkleModalAc() {
    duzenlenenSoruIndex = null;
    sonSeciliInput = document.getElementById('soruMetniInput');
    soruFormTemizle();
    await derslerYukleForSoru(); // Dersleri yükle
    soruEkleModal.show();
}

/**
 * Soru formunu temizler
 */
function soruFormTemizle() {
    window.safeGetElementById('dersSelect') && (safeGetElementById('dersSelect').innerHTML = '<option value="">Ders Seçin</option>');
    window.safeGetElementById('konuSelect') && (safeGetElementById('konuSelect').innerHTML = '<option value="">Önce ders seçin</option>');
    window.safeGetElementById('kazanimSelect') && (safeGetElementById('kazanimSelect').innerHTML = '<option value="">Önce konu seçin</option>');
    window.safeGetElementById('soruMetniInput') && (safeGetElementById('soruMetniInput').value = '');

    ['A', 'B', 'C', 'D', 'E'].forEach(harf => {
        window.safeGetElementById(harf) && (safeGetElementById(harf).value = '');
    });

    // İlk şıkkı seç
    document.querySelectorAll('input[name="dogruSik"]').forEach((radio, index) => {
        radio.checked = (index === 0);
    });

    soruResmiKaldir(true);
}

/**
 * Soru kaydeder (yeni ekler veya mevcut olanı günceller)
 */
let isSavingSoru = false;
let bypassUnsavedCheck = false;
async function soruKaydet(e, closeAfterSave = false) {
    if (e && e.preventDefault) e.preventDefault();
    if (isSavingSoru) return;
    isSavingSoru = true;

    try {
        // Form validasyonu - Artık ders/konu/kazanım zorunlu değil
        const dersSelect = window.safeGetElementById('dersSelect');
        const konuSelect = window.safeGetElementById('konuSelect');
        const kazanimSelect = window.safeGetElementById('kazanimSelect');
        const soruMetni = window.safeGetElementById('soruMetniInput') ? safeGetElementById('soruMetniInput').value.trim() : '';

        // Sadece soru metni veya resim kontrolü
        if (!soruMetni && !soruResmiBase64) {
            showNotification('En az soru metni veya soru resmi ekleyin!', 'warning');
            return;
        }

        // Soru objesini oluştur
        const soru = {
            id: duzenlenenSoruIndex !== null ? sorular[duzenlenenSoruIndex].id : Math.floor(Math.random() * 114748364),
            soruResmi: soruResmiBase64,
            dersAdi: dersSelect?.options[dersSelect.selectedIndex]?.text || '',
            dersId: dersSelect?.value || 1,
            konuAdi: konuSelect?.options[konuSelect.selectedIndex]?.text || '',
            konuId: konuSelect?.value || 1,
            kazanimAdi: kazanimSelect?.options[kazanimSelect.selectedIndex]?.text || '',
            kazanimId: kazanimSelect?.value || 1,
            soruMetni: soruMetni,
            soruMetniAyriMi: document.getElementById('soruMetniAyriMi')?.checked || false,
            sikkarAyriMi: document.getElementById('sikkarAyriMi')?.checked || false,
            siklar: {
                A: document.getElementById('A') ? document.getElementById('A').value.trim() : '',
                B: document.getElementById('B') ? document.getElementById('B').value.trim() : '',
                C: document.getElementById('C') ? document.getElementById('C').value.trim() : '',
                D: document.getElementById('D') ? document.getElementById('D').value.trim() : '',
                E: document.getElementById('E') ? document.getElementById('E').value.trim() : ''
            },
            dogruSik: document.querySelector('input[name="dogruSik"]:checked')?.value || 'A',
            zorlukSeviye: document.getElementById('zorlukSelect')?.value || 'orta',
            kaynak: document.getElementById('kaynakInput')?.value?.trim() || '',
            etiket: document.getElementById('etiketInput')?.value?.trim() || '',
            cozumLinki: document.getElementById('cozumLinkiInput')?.value?.trim() || '',
            aciklama: document.getElementById('aciklamaInput')?.value?.trim() || '',
            tarihOlusturma: duzenlenenSoruIndex !== null ?
                (sorular[duzenlenenSoruIndex].tarihOlusturma || sorular[duzenlenenSoruIndex].olusturmaTarihi || new Date().toISOString()) :
                new Date().toISOString(),
            tarihDuzenleme: duzenlenenSoruIndex !== null ? new Date().toISOString() : null,
            olusturmaTarihi: duzenlenenSoruIndex !== null ?
                sorular[duzenlenenSoruIndex].olusturmaTarihi :
                new Date().toISOString()
        };

        // Ekleme veya güncelleme
        if (duzenlenenSoruIndex !== null) {
            sorular[duzenlenenSoruIndex] = soru;
            showNotification('Soru başarıyla güncellendi!', 'success');
        } else {
            sorular.push(soru);
            showNotification('Soru başarıyla eklendi!', 'success');
        }

        // Listeyi güncelle ve IndexedDB'ye yazılmasını bekle
        guncelleSoruListesi();
        await saveToWorkspace();

        // Kullanıcı istekleri doğrultusunda form alanlarını temizle:
        // 1. Resim kutusu temizlenmeli
        // 2. Soru metni ve şıklar temizlenmeli
        // 3. Checkbox'ların (soruMetniAyriMi, sikkarAyriMi) durumu DEÄİÅMEMELİ
        // 4. Dropdownlist'lerde (dersSelect, konuSelect, kazanimSelect) seçili olan öğeler DEÄİÅMEMELİ
        soruGirisAlanlariniTemizle();

        if (closeAfterSave && soruEkleModal) {
            bypassUnsavedCheck = true;
            soruEkleModal.hide();
        }
    } finally {
        setTimeout(() => {
            isSavingSoru = false;
        }, 300);
    }
}

/**
 * Kaydetme sonrası soru giriş alanlarını temizler:
 * - Resim kutusunu temizler
 * - Soru metnini ve şıkları temizler
 * - Checkbox'lara ve dropdownlist seçimlerine dokunmaz
 */
function soruGirisAlanlariniTemizle() {
    // 1. Resim kutusunu ve dosya inputlarını temizle
    soruResmiKaldir(true);
    const soruResmiInput = document.getElementById('soruResmiInput');
    if (soruResmiInput) soruResmiInput.value = '';
    const pdfResmiInput = document.getElementById('pdfResmiInput');
    if (pdfResmiInput) pdfResmiInput.value = '';

    // 2. Soru metnini temizle
    const soruMetniInput = window.safeGetElementById('soruMetniInput');
    if (soruMetniInput) {
        soruMetniInput.value = '';
    }

    // 3. Åıkları temizle
    ['A', 'B', 'C', 'D', 'E'].forEach(harf => {
        const sikInput = window.safeGetElementById(harf);
        if (sikInput) {
            sikInput.value = '';
        }
    });

    // 4. Doğru cevabı varsayılan olarak 'A' şıkkına getir
    const dogruA = document.getElementById('dogruSik_A');
    if (dogruA) {
        dogruA.checked = true;
        dogruA.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // 5. Düzenleme modunu sıfırla (sıradaki kayıt yeni soru olsun)
    duzenlenenSoruIndex = null;
    const nav = document.getElementById('modalNavigasyon');
    if (nav) nav.classList.add('d-none');

    // 6. Yeni meta alanları temizle / varsayılana getir
    const zorlukSel = document.getElementById('zorlukSelect');
    if (zorlukSel) zorlukSel.value = 'orta';
    const kaynakIn = document.getElementById('kaynakInput');
    if (kaynakIn) kaynakIn.value = '';
    const etiketIn = document.getElementById('etiketInput');
    if (etiketIn) etiketIn.value = '';
    const cozumIn = document.getElementById('cozumLinkiInput');
    if (cozumIn) cozumIn.value = '';
    const aciklamaIn = document.getElementById('aciklamaInput');
    if (aciklamaIn) aciklamaIn.value = '';
    const tarihBox = document.getElementById('soruTarihBilgisi');
    if (tarihBox) { tarihBox.innerHTML = ''; tarihBox.style.display = 'none'; }

    // NOT: dersSelect, konuSelect, kazanimSelect (dropdownlist'ler) ve 
    // soruMetniAyriMi, sikkarAyriMi (checkbox switch'ler) durumu kasıtlı olarak DEÄİÅTİRİLMEZ.
}

window.soruKaydet = soruKaydet;
window.soruGirisAlanlariniTemizle = soruGirisAlanlariniTemizle;

/**
 * Soru düzenleme modalını açar
 */
async function duzenleSoru(index) {
    const soru = sorular[index];

    // Form alanlarını sıfırla
    document.getElementById('dersSelect').value = '';
    document.getElementById('konuSelect').innerHTML = '<option value="">Konu Seçin</option>';
    document.getElementById('kazanimSelect').innerHTML = '<option value="">Kazanım Seçin</option>';
    document.getElementById('soruMetniInput').value = '';
    document.getElementById('soruMetniAyriMi').checked = soru.soruMetniAyriMi || false;
    document.getElementById('sikkarAyriMi').checked = soru.sikkarAyriMi || false;
    
    // Checkbox'lara bağlı input durumlarını güncelle
    document.getElementById('soruMetniInput').disabled = !soru.soruMetniAyriMi;
    document.querySelectorAll('.sikk-input').forEach(input => input.disabled = !soru.sikkarAyriMi);

    // Dersleri yükle
    await derslerYukleForSoru();

    // Ders/Konu/Kazanım seç
    if (soru.dersId) {
        document.getElementById('dersSelect').value = soru.dersId;
        await konulariYukleForSoru(soru.dersId);
        if (soru.konuId) {
            document.getElementById('konuSelect').value = soru.konuId;
            await kazanimlariYukleForSoru(soru.konuId);
            if (soru.kazanimId) {
                document.getElementById('kazanimSelect').value = soru.kazanimId;
            }
        }
    }

    // Form alanlarını doldur
    document.getElementById('soruMetniInput').value = soru.soruMetni || '';

    ['A', 'B', 'C', 'D', 'E'].forEach(harf => {
        const input = document.getElementById(harf);
        if (input) {
            input.value = (soru.siklar && soru.siklar[harf]) || '';
        }
    });

    document.querySelectorAll('input[name="dogruSik"]').forEach(radio => {
        radio.checked = (radio.value === soru.dogruSik);
    });

    // Resim önizlemesi
    if (soru.soruResmi) {
        gosterSoruResmiOnizleme(soru.soruResmi);
    } else {
        soruResmiKaldir(true);
    }

    // Yeni meta alanları doldur
    if (document.getElementById('zorlukSelect')) {
        document.getElementById('zorlukSelect').value = soru.zorlukSeviye || 'orta';
    }
    if (document.getElementById('kaynakInput')) {
        document.getElementById('kaynakInput').value = soru.kaynak || '';
    }
    if (document.getElementById('etiketInput')) {
        document.getElementById('etiketInput').value = soru.etiket || '';
    }
    if (document.getElementById('cozumLinkiInput')) {
        document.getElementById('cozumLinkiInput').value = soru.cozumLinki || '';
    }
    if (document.getElementById('aciklamaInput')) {
        document.getElementById('aciklamaInput').value = soru.aciklama || '';
    }
    const tarihBox = document.getElementById('soruTarihBilgisi');
    if (tarihBox) {
        let tHtml = '';
        if (soru.tarihOlusturma || soru.olusturmaTarihi) {
            const d = new Date(soru.tarihOlusturma || soru.olusturmaTarihi);
            tHtml += `<div><i class="bi bi-calendar-plus text-primary me-1"></i>Oluşturulma: <strong>${d.toLocaleString('tr-TR')}</strong></div>`;
        }
        if (soru.tarihDuzenleme) {
            const d = new Date(soru.tarihDuzenleme);
            tHtml += `<div><i class="bi bi-pencil-square text-warning me-1"></i>Son Düzenleme: <strong>${d.toLocaleString('tr-TR')}</strong></div>`;
        }
        tarihBox.innerHTML = tHtml;
        tarihBox.style.display = tHtml ? 'block' : 'none';
    }

    duzenlenenSoruIndex = index;
    
    // Navigasyonu güncelle
    guncelleModalNavigasyon(index);
    
    soruEkleModal.show();
}

/**
 * Modal navigasyonunu günceller
 */
function guncelleModalNavigasyon(currentIndex) {
    const nav = document.getElementById('modalNavigasyon');
    const select = document.getElementById('soruAtlaSelect');
    const sayac = document.getElementById('soruSayaci');
    
    if (sorular.length <= 1) {
        nav.classList.add('d-none');
        return;
    }
    
    nav.classList.remove('d-none');
    sayac.textContent = `${currentIndex + 1} / ${sorular.length}`;
    
    // Select kutusunu doldur
    select.innerHTML = '';
    sorular.forEach((_, i) => {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = i + 1;
        opt.selected = (i === currentIndex);
        select.appendChild(opt);
    });
}

/**
 * Bir sonraki soruya geçer
 */
async function sonrakiSoru() {
    if (duzenlenenSoruIndex === null || duzenlenenSoruIndex >= sorular.length - 1) return;
    await duzenleSoru(duzenlenenSoruIndex + 1);
}

/**
 * Bir önceki soruya geçer
 */
async function oncekiSoru() {
    if (duzenlenenSoruIndex === null || duzenlenenSoruIndex <= 0) return;
    await duzenleSoru(duzenlenenSoruIndex - 1);
}

/**
 * Belirli bir numaralı soruya atlar
 */
async function soruAtla(index) {
    await duzenleSoru(parseInt(index));
}

window.oncekiSoru = oncekiSoru;
window.sonrakiSoru = sonrakiSoru;
window.soruAtla = soruAtla;

let currentModalZoom = 1;
function zoomModal(delta) {
    const img = document.querySelector('#soruResmiPreview img');
    if (!img) return;
    currentModalZoom += delta;
    if (currentModalZoom < 0.1) currentModalZoom = 0.1;
    img.style.transform = `scale(${currentModalZoom})`;
    img.style.transformOrigin = 'top center';
}

function resetModalZoom() {
    const img = document.querySelector('#soruResmiPreview img');
    if (!img) return;
    currentModalZoom = 1;
    img.style.transform = 'scale(1)';
}

window.zoomModal = zoomModal;
window.resetModalZoom = resetModalZoom;

/**
 * Soru silme
 */
function soruSil(index) {
    if (!confirm('Bu soruyu silmek istediğinizden emin misiniz?')) {
        return;
    }

    sorular.splice(index, 1);
    guncelleSoruListesi();
    saveToLocalStorage();
    showNotification('Soru silindi', 'info');
}

// ============================================
// RESİM İÅLEMLERİ (CROPPER)
// ============================================

let cropperBwActive = false;

function setCropperBwMode(active) {
    cropperBwActive = !!active;
    const wrapper = document.getElementById('cropperImageWrapper');
    const btn = document.getElementById('cropperBwBtn');
    if (wrapper) wrapper.classList.toggle('cropper-bw-active', cropperBwActive);
    if (btn) {
        btn.classList.toggle('btn-dark', cropperBwActive);
        btn.classList.toggle('btn-outline-dark', !cropperBwActive);
        btn.classList.toggle('active', cropperBwActive);
    }
}

function openImageInCropper(dataUrl) {
    const cropperImg = document.getElementById('cropperImage');
    if (!cropperImg) return;
    setCropperBwMode(false);
    cropperImg.src = dataUrl;
    cropperModal.show();

    setTimeout(() => {
        if (cropper) {
            cropper.destroy();
        }
        cropper = new Cropper(cropperImg, {
            aspectRatio: NaN,
            viewMode: 1,
            autoCropArea: 1,
            movable: true,
            zoomable: true,
            scalable: true,
            rotatable: true,
            responsive: true,
            guides: true,
            center: true,
            highlight: true,
            background: true,
            cropBoxResizable: true,
            cropBoxMovable: true
        });
    }, 300);
}

/**
 * Resim dosyası seçildiğinde cropper modalını açar
 */
function soruResmiSec(e) {
    const file = e.target.files[0];
    if (!file) return;

    // Dosya boyutu kontrolü (max 15MB - mobil kamera fotoğrafları için)
    if (file.size > 15 * 1024 * 1024) {
        showNotification('Resim boyutu en fazla 15MB olabilir!', 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = function (evt) {
        openImageInCropper(evt.target.result);
    };

    reader.readAsDataURL(file);
    e.target.value = '';
}

/**
 * Cropper'dan kırpılmış resmi alır ve önizleme gösterir
 */
function cropperOnayla() {
    if (!cropper) return;

    const canvas = cropper.getCroppedCanvas({
        maxWidth: 1200,
        maxHeight: 1200,
        fillColor: '#ffffff',
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high'
    });

    if (cropperBwActive) {
        const ctx = canvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const contrasted = Math.min(255, Math.max(0, (lum - 128) * 1.45 + 138));
            d[i] = d[i + 1] = d[i + 2] = contrasted;
        }
        ctx.putImageData(imgData, 0, 0);
    }

    soruResmiBase64 = canvas.toDataURL('image/jpeg', 0.88);

    // Önizleme göster
    gosterSoruResmiOnizleme(soruResmiBase64);

    cropper.destroy();
    cropper = null;
    cropperModal.hide();
}

/**
 * Seçilen resmi kaldırır
 */
/**
 * Soru resmi için önizleme kartı ve iptal/kaldır minik çarpı butonunu gösterir
 */
function estimateBase64Bytes(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return 0;
    const idx = dataUrl.indexOf(';base64,');
    if (idx < 0) return 0;
    const b64 = dataUrl.slice(idx + 8);
    return Math.round((b64.length * 3) / 4);
}

function formatResimBoyutu(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function guncelleResimBoyutBari(base64Data) {
    const bar = document.getElementById('soruResimBoyutBar');
    const textEl = document.getElementById('soruResimBoyutMetni');
    if (!bar || !textEl) return;

    if (!base64Data) {
        bar.classList.add('d-none');
        bar.classList.remove('d-flex', 'alert-warning', 'alert-light');
        return;
    }

    const bytes = estimateBase64Bytes(base64Data);
    const largeLimit = 500 * 1024;
    const isLarge = bytes > largeLimit;

    bar.classList.remove('d-none', 'alert-warning', 'alert-light');
    bar.classList.add('d-flex', isLarge ? 'alert-warning' : 'alert-light');
    textEl.innerHTML = isLarge
        ? `<i class="bi bi-exclamation-triangle-fill text-warning me-1"></i>Görsel boyutu yüksek (${formatResimBoyutu(bytes)}) — çözünürlüğü düşürebilirsiniz`
        : `<i class="bi bi-info-circle me-1"></i>Görsel boyutu: ${formatResimBoyutu(bytes)}`;

    if (isLarge) {
        showNotification(`Görsel boyutu yüksek (${formatResimBoyutu(bytes)}). İsterseniz önizleme altından çözünürlüğü düşürebilirsiniz.`, 'warning');
    }
}

window.soruResmiCozunurlukDusur = function (maxWidth = 900, quality = 0.72) {
    if (!soruResmiBase64) return;
    const img = new Image();
    img.onload = function () {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        gosterSoruResmiOnizleme(compressed);
        showNotification(`Çözünürlük düşürüldü (${formatResimBoyutu(estimateBase64Bytes(compressed))}).`, 'success');
    };
    img.src = soruResmiBase64;
};

function gosterSoruResmiOnizleme(base64Data) {
    soruResmiBase64 = base64Data;
    const previewEl = window.safeGetElementById('soruResmiPreview');
    const zoomCtrl = document.getElementById('zoomKontrolleriModal');
    currentModalZoom = 1;

    if (base64Data && previewEl) {
        previewEl.innerHTML = `
            <div class="position-relative d-inline-block text-center" style="max-width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
                <img src="${base64Data}" class="img-fluid rounded border shadow-sm" style="max-height: calc(100vh - 230px); max-width: 100%; object-fit: contain; transition: transform 0.2s;" alt="Soru Resmi">
                <button type="button" class="btn btn-danger position-absolute top-0 end-0 m-2 rounded-circle shadow" 
                        onclick="soruResmiKaldir()" title="Resmi Kaldır (İptal Et)" style="width: 32px; height: 32px; padding: 0; display: inline-flex; align-items: center; justify-content: center; z-index: 10; border: 2px solid #fff;">
                    <i class="bi bi-x-lg" style="font-size: 14px;"></i>
                </button>
            </div>
        `;
        if (zoomCtrl) zoomCtrl.style.setProperty('display', 'flex', 'important');
        guncelleResimBoyutBari(base64Data);
    } else if (previewEl) {
        previewEl.innerHTML = `
            <span class="text-muted text-center p-4">
                <i class="bi bi-card-image fs-1 opacity-50 d-block mb-1"></i>
                <small class="text-secondary">Resim seçin veya panodan yapıştırın (<kbd class="bg-light text-dark border">Ctrl+V</kbd>)</small>
            </span>
        `;
        if (zoomCtrl) zoomCtrl.style.setProperty('display', 'none', 'important');
        guncelleResimBoyutBari(null);
    }
}

/**
 * Seçilen veya yapıştırılan soru resmini kaldırır / iptal eder
 */
function soruResmiKaldir(silent = false) {
    const hadImage = !!soruResmiBase64;
    soruResmiBase64 = null;
    const previewEl = window.safeGetElementById('soruResmiPreview');
    if (previewEl) {
        previewEl.innerHTML = `
            <span class="text-muted text-center p-4">
                <i class="bi bi-card-image fs-1 opacity-50 d-block mb-1"></i>
                <small class="text-secondary">Resim seçin veya panodan yapıştırın (<kbd class="bg-light text-dark border">Ctrl+V</kbd>)</small>
            </span>
        `;
    }
    const input = window.safeGetElementById('soruResmiInput');
    if (input) input.value = '';
    const zoomCtrl = document.getElementById('zoomKontrolleriModal');
    if (zoomCtrl) zoomCtrl.style.setProperty('display', 'none', 'important');
    guncelleResimBoyutBari(null);
    if (!silent && hadImage) {
        showNotification('Soru resmi kaldırıldı.', 'info');
    }
}

/**
 * Pano verisinden resim dosyasını ayıklar
 */
function extractImageFromClipboard(clipboardData) {
    if (!clipboardData) return null;
    if (clipboardData.items) {
        for (let i = 0; i < clipboardData.items.length; i++) {
            const item = clipboardData.items[i];
            if (item.type && item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) return file;
            }
        }
    }
    if (clipboardData.files && clipboardData.files.length > 0) {
        for (let i = 0; i < clipboardData.files.length; i++) {
            const file = clipboardData.files[i];
            if (file.type && file.type.startsWith('image/')) {
                return file;
            }
        }
    }
    return null;
}

/**
 * 'Panodan Yapıştır' butonuna tıklandığında panodaki resmi okur
 */
async function panodanResimYapistir() {
    const soruEkleEl = document.getElementById('soruEkleModal');
    if (!soruEkleEl || !soruEkleEl.classList.contains('show')) return;

    if (!navigator.clipboard || !navigator.clipboard.read) {
        showNotification('Pano doğrudan okunamadı. Lütfen resmi kopyaladıktan sonra doğrudan Ctrl + V kısayolunu kullanın.', 'warning');
        return;
    }

    try {
        const items = await navigator.clipboard.read();
        let imageBlob = null;

        for (const item of items) {
            const imageType = item.types.find(type => type.startsWith('image/'));
            if (imageType) {
                imageBlob = await item.getType(imageType);
                break;
            }
        }

        if (imageBlob) {
            if (imageBlob.size > 5 * 1024 * 1024) {
                showNotification('Panodaki resim boyutu en fazla 5MB olabilir!', 'error');
                return;
            }
            const reader = new FileReader();
            reader.onload = function (evt) {
                gosterSoruResmiOnizleme(evt.target.result);
                showNotification('Resim panodan başarıyla yapıştırıldı!', 'success');
            };
            reader.readAsDataURL(imageBlob);
        } else {
            showNotification('Panoda kopyalanmış bir resim bulunamadı. Lütfen bir resmi kopyalayıp tekrar deneyin.', 'warning');
        }
    } catch (err) {
        console.warn('Pano okuma hatası / izni verilmedi:', err);
        showNotification('Panoya erişilemedi. Resmi kopyaladıktan sonra Ctrl + V tuşlarına basarak yapıştırabilirsiniz.', 'warning');
    }
}

/**
 * Ctrl + V ile panodan resim yapıştırma dinleyicisi
 */
document.addEventListener('paste', function(e) {
    const soruEkleEl = document.getElementById('soruEkleModal');
    // Sadece soruEkleModal açıkken çalışsın
    if (!soruEkleEl || !soruEkleEl.classList.contains('show')) return;

    const clipboardData = e.clipboardData || window.clipboardData;
    const file = extractImageFromClipboard(clipboardData);

    if (file) {
        e.preventDefault();
        e.stopPropagation();

        if (file.size > 5 * 1024 * 1024) {
            showNotification('Panodaki resim boyutu en fazla 5MB olabilir!', 'error');
            return;
        }

        const reader = new FileReader();
        reader.onload = function(evt) {
            gosterSoruResmiOnizleme(evt.target.result);
            showNotification('Resim panodan yapıştırıldı! (Ctrl + V)', 'success');
        };
        reader.readAsDataURL(file);
    }
});

// ============================================
// GÖRÜNÜM VE SÜTUN DÜZENİ YÖNETİMİ
// ============================================
let currentCardLayoutClass = localStorage.getItem('mgtest_card_layout_class') || 'col-12 col-xl-6 mb-3';
let currentCardLayoutCol = parseInt(localStorage.getItem('mgtest_card_layout_col') || '6', 10);

function setCardLayout(layoutClass, colNumber) {
    currentCardLayoutClass = layoutClass;
    currentCardLayoutCol = colNumber;

    try {
        localStorage.setItem('mgtest_card_layout_class', layoutClass);
        localStorage.setItem('mgtest_card_layout_col', colNumber);
    } catch (e) { }

    // Buton aktiflik durumlarını güncelle
    [12, 6, 4, 3].forEach(col => {
        const btn = document.getElementById(`gridBtn_${col}`);
        if (btn) {
            if (col === colNumber) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        }
    });

    // Ekrandaki mevcut kartların kolon sınıflarını güncelle
    const cardCols = document.querySelectorAll('#sortable-sorular > div');
    cardCols.forEach(colDiv => {
        colDiv.className = `${layoutClass} soru-card-col`;
    });
}
window.setCardLayout = setCardLayout;

function applyInitialCardLayout() {
    [12, 6, 4, 3].forEach(col => {
        const btn = document.getElementById(`gridBtn_${col}`);
        if (btn) {
            if (col === currentCardLayoutCol) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        }
    });
}
window.applyInitialCardLayout = applyInitialCardLayout;

function toggleAllCards(isCollapsed) {
    const bodies = document.querySelectorAll('.question-body');
    bodies.forEach(body => {
        if (isCollapsed) {
            body.classList.add('d-none');
        } else {
            body.classList.remove('d-none');
        }
    });
}
window.toggleAllCards = toggleAllCards;

// ============================================
// SORU LİSTESİ RENDER FONKSİYONU
// ============================================

/**
 * Soru listesini ekrana çizer
 */
function guncelleSoruListesi() {
    const container = window.safeGetElementById('soruListesi');
    if (!container) return;

    const topluBar = document.getElementById('topluIslemlerBar');
    if (sorular.length === 0) {
        if (topluBar) topluBar.classList.add('d-none');
        container.innerHTML = `
            <div class="alert alert-info text-center py-5">
                <i class="bi bi-info-circle fs-1 d-block mb-3"></i>
                <p class="mb-0">Henüz soru eklenmedi. Soru Ekle butonuna tıklayarak başlayın!</p>
            </div>
        `;
        const filtreSonuc = document.getElementById('filtreSonucBilgisi');
        if (filtreSonuc) filtreSonuc.innerText = '';
        return;
    }

    if (topluBar) topluBar.classList.remove('d-none');

    // Kaynak filtre dropdown'ını mevcut sorulara göre güncelle
    const kaynakSelect = document.getElementById('soruFiltreKaynak');
    const oncekiKaynak = kaynakSelect ? kaynakSelect.value : '';
    if (kaynakSelect) {
        const kaynaklar = [...new Set(
            sorular
                .map(s => (s.kaynak || '').trim())
                .filter(k => k.length > 0)
        )].sort((a, b) => a.localeCompare(b, 'tr'));

        kaynakSelect.innerHTML = '<option value="">📚 Tüm Kaynaklar</option>';
        kaynaklar.forEach(k => {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = k;
            if (k === oncekiKaynak) opt.selected = true;
            kaynakSelect.appendChild(opt);
        });
    }

    // Filtreleme kriterlerini al
    const filtreArama = (document.getElementById('soruFiltreArama')?.value || '').trim().toLowerCase();
    const filtreZorluk = document.getElementById('soruFiltreZorluk')?.value || '';
    const filtreKaynak = document.getElementById('soruFiltreKaynak')?.value || '';

    const zorlukMap = {
        'cokKolay': { label: 'Çok Kolay', badge: 'bg-success-subtle text-success border border-success-subtle', icon: 'bi-star' },
        'kolay': { label: 'Kolay', badge: 'bg-info-subtle text-info border border-info-subtle', icon: 'bi-star-fill' },
        'orta': { label: 'Orta', badge: 'bg-primary-subtle text-primary border border-primary-subtle', icon: 'bi-star-half' },
        'zor': { label: 'Zor', badge: 'bg-warning-subtle text-warning border border-warning-subtle', icon: 'bi-stars' },
        'cokZor': { label: 'Çok Zor', badge: 'bg-danger-subtle text-danger border border-danger-subtle', icon: 'bi-fire' }
    };

    let html = '<div class="row g-4" id="sortable-sorular">';
    let gorunenSoruSayisi = 0;

    sorular.forEach((soru, i) => {
        // Handle old undefined strings if any
        const ders = (soru.dersAdi && soru.dersAdi !== 'undefined') ? soru.dersAdi : (soru.ders && soru.ders !== 'undefined' ? soru.ders : '');
        const konu = (soru.konuAdi && soru.konuAdi !== 'undefined') ? soru.konuAdi : (soru.konu && soru.konu !== 'undefined' ? soru.konu : '');
        const kazanim = (soru.kazanimAdi && soru.kazanimAdi !== 'undefined') ? soru.kazanimAdi : (soru.kazanim && soru.kazanim !== 'undefined' ? soru.kazanim : '');
        const zorlukKey = soru.zorlukSeviye || 'orta';
        const zInfo = zorlukMap[zorlukKey] || zorlukMap['orta'];

        // Zorluk Filtresi Kontrolü
        if (filtreZorluk && zorlukKey !== filtreZorluk) {
            return;
        }

        // Kaynak Filtresi Kontrolü
        if (filtreKaynak && (soru.kaynak || '').trim() !== filtreKaynak) {
            return;
        }

        // Metin / Etiket / Kaynak Arama Kontrolü
        if (filtreArama) {
            const aramaHedefleri = [
                soru.soruMetni || '',
                soru.etiket || '',
                soru.kaynak || '',
                soru.aciklama || '',
                ders,
                konu,
                kazanim,
                soru.dogruSik || ''
            ].join(' ').toLowerCase();

            if (!aramaHedefleri.includes(filtreArama)) {
                return;
            }
        }


        gorunenSoruSayisi++;

        // Etiket Rozetleri
        let etiketlerHtml = '';
        if (soru.etiket) {
            const tagList = soru.etiket.split(/[,;]/).map(t => t.trim()).filter(t => t.length > 0);
            etiketlerHtml = tagList.map(tag => 
                `<span class="badge rounded-pill bg-light text-primary border me-1" style="cursor:pointer;" onclick="window.etiketeGoreFiltrele('${tag.replace(/'/g, "\\'")}')" title="Bu etikete göre filtrele"><i class="bi bi-hash"></i>${tag}</span>`
            ).join('');
        }

        html += `
        <div class="${currentCardLayoutClass || 'col-12 col-xl-6 mb-3'} soru-card-col" data-index="${i}" data-id="${soru.id}">
            <div class="card question-card shadow-sm h-100 border-start border-primary border-4" onclick="soruOnizle(${i}, event)" title="Tam ekran incelemek için tıklayın">
                <div class="card-body p-3">
                    <!-- HEADER: Soru No, Cevap, Zorluk ve Butonlar -->
                    <div class="d-flex justify-content-between align-items-center mb-3 border-bottom pb-2">
                        <div class="d-flex align-items-center gap-1 flex-wrap">
                            <span class="drag-handle btn btn-sm btn-outline-secondary py-0 px-1" style="cursor:move" title="Sıralamak için sürükleyin" onclick="event.stopPropagation()">
                                <i class="bi bi-grip-vertical fs-5"></i>
                            </span>
                            <input type="checkbox" class="form-check-input soru-sec m-0" data-index="${i}" id="chk_${i}" onclick="event.stopPropagation()" onchange="window.guncelleSecimSayaci()">
                            <label class="form-check-label fw-bold text-primary mb-0 ms-1" for="chk_${i}" onclick="event.stopPropagation()">Soru #${i + 1}</label>
                            <span class="badge bg-success ms-1">Cevap: ${soru.dogruSik || 'A'}</span>
                            <span class="badge ${zInfo.badge} ms-1" title="Zorluk Seviyesi"><i class="bi ${zInfo.icon} me-1"></i>${zInfo.label}</span>
                            ${soru.cozumLinki ? `<a href="${soru.cozumLinki}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-danger py-0 px-2 ms-1 text-decoration-none" title="Çözümü Yeni Sekmede Aç" onclick="event.stopPropagation()"><i class="bi bi-play-circle me-1"></i>Çözüm</a>` : ''}
                            <span class="ms-1 small text-muted" title="${soru.sikkarAyriMi ? 'Şıklar ayrı metin' : 'Şıklar resim içinde'}">
                                ${soru.sikkarAyriMi ? '<i class="bi bi-list-check"></i>' : '<i class="bi bi-image"></i>'}
                            </span>
                        </div>
                        <div class="btn-group btn-group-sm">
                            <button class="btn btn-outline-warning" onclick="event.stopPropagation(); duzenleSoru(${i})" title="Düzenle"><i class="bi bi-pencil"></i></button>
                            <button class="btn btn-outline-danger" onclick="event.stopPropagation(); soruSil(${i})" title="Sil"><i class="bi bi-trash"></i></button>
                        </div>
                    </div>

                    <!-- İÇERİK: Resim (Üstte), Metin, Åıklar ve Bilgiler -->
                    <div class="question-body">
                        <!-- RESİM -->
                        ${soru.soruResmi ? `
                        <div class="text-center mb-3">
                            <div class="position-relative border rounded bg-light p-2 d-inline-block" style="max-width:100%;">
                                <img src="${soru.soruResmi}" id="soruResmi_${i}" class="img-fluid rounded" data-zoom="1" style="max-height:400px; transition: transform 0.2s;">
                                <div class="btn-group btn-group-sm position-absolute bottom-0 end-0 m-1 bg-white border shadow-sm opacity-75 no-print" style="z-index:100;">
                                    <button class="btn btn-light border-end" onclick="zoomImage(${i}, 0.1)"><i class="bi bi-zoom-in"></i></button>
                                    <button class="btn btn-light border-end" onclick="zoomImage(${i}, -0.1)"><i class="bi bi-zoom-out"></i></button>
                                    <button class="btn btn-light" onclick="resetZoom(${i})"><i class="bi bi-arrow-clockwise"></i></button>
                                </div>
                            </div>
                        </div>
                        ` : ''}

                        <!-- METİN (Varsa) -->
                        ${soru.soruMetniAyriMi && soru.soruMetni ? `
                        <div class="alert alert-light border p-2 mb-2" style="font-size:0.95rem">
                            <div class="text-break">${soru.soruMetni}</div>
                        </div>
                        ` : ''}

                        <!-- ÅIKLAR (Varsa) -->
                        ${soru.sikkarAyriMi ? `
                        <div class="siklar-container py-2 px-1 mb-2" style="font-size:0.9rem">
                            <ul class="list-unstyled mb-0">
                                ${['A', 'B', 'C', 'D', 'E'].map(h => {
                                    if (!soru.siklar || !soru.siklar[h]) return '';
                                    const isCorrect = soru.dogruSik === h;
                                    return '<li class="mb-1 d-flex align-items-center p-1 rounded ' + (isCorrect ? 'bg-success bg-opacity-10' : '') + '">' + 
                                           '<span class="badge ' + (isCorrect ? 'bg-success' : 'bg-light text-dark border') + ' me-2" style="width:25px">' + h + '</span>' + 
                                           '<span class="' + (isCorrect ? 'fw-bold text-success' : '') + '">' + soru.siklar[h] + '</span>' +
                                           (isCorrect ? ' <i class="bi bi-check-circle-fill ms-auto text-success"></i>' : '') + 
                                           '</li>';
                                }).join('')}
                            </ul>
                        </div>
                        ` : ''}

                        <!-- AÇIKLAMA / EK NOT (Varsa) -->
                        ${soru.aciklama ? `
                        <div class="small text-muted fst-italic mb-2 p-2 bg-light rounded border-start border-3 border-info">
                            <i class="bi bi-info-circle text-info me-1"></i><strong>Not:</strong> ${soru.aciklama}
                        </div>
                        ` : ''}

                        <!-- ALT BİLGİ: Ders, Konu, Kazanım, Kaynak, Etiketler, Tarih -->
                        <div class="mt-3 pt-2 border-top d-flex flex-wrap align-items-center gap-1">
                            ${ders ? '<span class="badge bg-info-subtle text-info border border-info-subtle">' + ders + '</span>' : ''}
                            ${konu ? '<span class="badge bg-secondary-subtle text-secondary border border-secondary-subtle">' + konu + '</span>' : ''}
                            ${kazanim ? '<span class="badge bg-light text-dark border">' + kazanim + '</span>' : ''}
                            ${soru.kaynak ? `<span class="badge bg-warning-subtle text-dark border border-warning-subtle" style="cursor:pointer;" onclick="event.stopPropagation(); window.kaynagaGoreFiltrele('${soru.kaynak.replace(/'/g, "\\'")}')" title="Bu kaynağa göre filtrele"><i class="bi bi-journal-bookmark text-warning-emphasis me-1"></i>Kaynak: ${soru.kaynak}</span>` : ''}
                            ${etiketlerHtml}
                            <span class="text-muted ms-auto small" style="font-size:0.75rem;" title="Oluşturulma / Güncelleme Tarihi">
                                <i class="bi bi-clock me-1"></i>${soru.tarihDuzenleme ? 'Güncellendi: ' + new Date(soru.tarihDuzenleme).toLocaleDateString('tr-TR') : (soru.tarihOlusturma || soru.olusturmaTarihi ? new Date(soru.tarihOlusturma || soru.olusturmaTarihi).toLocaleDateString('tr-TR') : '')}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    });

    html += '</div>';

    if (gorunenSoruSayisi === 0) {
        html = `
            <div class="alert alert-warning text-center py-4">
                <i class="bi bi-funnel fs-2 d-block mb-2"></i>
                <p class="mb-0">Filtreleme kriterlerinize uygun soru bulunamadı.</p>
                <button type="button" class="btn btn-sm btn-outline-secondary mt-2" onclick="window.sifirlaSoruFiltre()">Filtreleri Temizle</button>
            </div>
        `;
    }

    container.innerHTML = html;
    initializeSortable();
    guncelleSecimSayaci();

    // Filtre sonuç sayacını güncelle
    const filtreSonuc = document.getElementById('filtreSonucBilgisi');
    if (filtreSonuc) {
        if (filtreArama || filtreZorluk || filtreKaynak) {
            filtreSonuc.innerText = `${gorunenSoruSayisi} / ${sorular.length} Soru`;
            filtreSonuc.className = 'badge bg-primary text-white small py-2 px-2';
        } else {
            filtreSonuc.innerText = `Toplam: ${sorular.length} Soru`;
            filtreSonuc.className = 'badge bg-light text-dark border small py-2 px-2';
        }
    }
}

// ============================================
// TAM EKRAN SORU ÖNİZLEME YÖNETİMİ
// ============================================

function getGecerliOnizlemeIndexleri() {
    const filtreArama = (document.getElementById('soruFiltreArama')?.value || '').trim().toLowerCase();
    const filtreZorluk = document.getElementById('soruFiltreZorluk')?.value || '';
    const filtreKaynak = document.getElementById('soruFiltreKaynak')?.value || '';
    
    const gecerliIndexler = [];
    sorular.forEach((soru, i) => {
        if (filtreZorluk && (soru.zorlukSeviye || 'orta') !== filtreZorluk) return;
        if (filtreKaynak && (soru.kaynak || '').trim() !== filtreKaynak) return;
        if (filtreArama) {
            const ders = (soru.dersAdi || soru.ders || '');
            const konu = (soru.konuAdi || soru.konu || '');
            const kazanim = (soru.kazanimAdi || soru.kazanim || '');
            const aramaHedefleri = [soru.soruMetni || '', soru.etiket || '', soru.kaynak || '', soru.aciklama || '', ders, konu, kazanim, soru.dogruSik || ''].join(' ').toLowerCase();
            if (!aramaHedefleri.includes(filtreArama)) return;
        }
        gecerliIndexler.push(i);
    });
    return gecerliIndexler.length > 0 ? gecerliIndexler : sorular.map((_, i) => i);
}

function soruOnizle(index, event) {
    if (event) {
        if (event.target.closest('button, input, a, .drag-handle, .btn-group, .btn')) {
            return;
        }
    }
    acSoruOnizlemeModal(index);
}
window.soruOnizle = soruOnizle;

function acSoruOnizlemeModal(index) {
    if (index < 0 || index >= sorular.length) return;
    aktifOnizlemeIndex = index;
    const soru = sorular[index];
    if (!soru) return;

    const gecerliIndexler = getGecerliOnizlemeIndexleri();
    const pos = gecerliIndexler.indexOf(index);

    // Zorluk Haritası
    const zorlukHaritasi = {
        'cokKolay': { label: 'Çok Kolay', badge: 'bg-success text-white', icon: 'bi-star' },
        'kolay': { label: 'Kolay', badge: 'bg-info text-white', icon: 'bi-star-fill' },
        'orta': { label: 'Orta', badge: 'bg-primary text-white', icon: 'bi-star-half' },
        'zor': { label: 'Zor', badge: 'bg-warning text-dark', icon: 'bi-stars' },
        'cokZor': { label: 'Çok Zor', badge: 'bg-danger text-white', icon: 'bi-fire' }
    };
    const zorlukKey = soru.zorlukSeviye || 'orta';
    const zInfo = zorlukHaritasi[zorlukKey] || zorlukHaritasi['orta'];

    // Header ve Sayaçlar
    const soruNoEl = document.getElementById('onizlemeSoruNo');
    if (soruNoEl) soruNoEl.textContent = `Soru #${index + 1}`;

    const cevapEl = document.getElementById('onizlemeCevap');
    if (cevapEl) cevapEl.textContent = `Cevap: ${soru.dogruSik || 'A'}`;

    const zorlukEl = document.getElementById('onizlemeZorluk');
    if (zorlukEl) {
        zorlukEl.className = `badge px-3 py-2 ${zInfo.badge}`;
        zorlukEl.innerHTML = `<i class="bi ${zInfo.icon} me-1"></i>${zInfo.label}`;
    }

    const toplamSoruEl = document.getElementById('onizlemeToplamSoru');
    if (toplamSoruEl) {
        toplamSoruEl.textContent = `(${pos >= 0 ? pos + 1 : index + 1} / ${gecerliIndexler.length} Soru)`;
    }

    // Seçici / Dropdown
    const secici = document.getElementById('onizlemeSoruSecici');
    if (secici) {
        secici.innerHTML = '';
        gecerliIndexler.forEach((gIdx, rank) => {
            const opt = document.createElement('option');
            opt.value = gIdx;
            opt.textContent = `${rank + 1}. Soru (#${gIdx + 1})`;
            if (gIdx === index) opt.selected = true;
            secici.appendChild(opt);
        });
    }

    // Buton durumları
    const hasPrev = pos > 0;
    const hasNext = pos >= 0 && pos < gecerliIndexler.length - 1;

    const prevBtn = document.getElementById('onizlemePrevBtn');
    const nextBtn = document.getElementById('onizlemeNextBtn');
    const prevFloatBtn = document.getElementById('onizlemePrevFloatBtn');
    const nextFloatBtn = document.getElementById('onizlemeNextFloatBtn');

    if (prevBtn) prevBtn.disabled = !hasPrev;
    if (nextBtn) nextBtn.disabled = !hasNext;
    if (prevFloatBtn) prevFloatBtn.style.display = hasPrev ? 'flex' : 'none';
    if (nextFloatBtn) nextFloatBtn.style.display = hasNext ? 'flex' : 'none';

    // Metadata
    const ders = (soru.dersAdi && soru.dersAdi !== 'undefined') ? soru.dersAdi : (soru.ders && soru.ders !== 'undefined' ? soru.ders : '');
    const konu = (soru.konuAdi && soru.konuAdi !== 'undefined') ? soru.konuAdi : (soru.konu && soru.konu !== 'undefined' ? soru.konu : '');
    const kazanim = (soru.kazanimAdi && soru.kazanimAdi !== 'undefined') ? soru.kazanimAdi : (soru.kazanim && soru.kazanim !== 'undefined' ? soru.kazanim : '');

    const dersEl = document.getElementById('onizlemeDers');
    if (dersEl) {
        if (ders) {
            dersEl.innerHTML = `<i class="bi bi-book me-1"></i>${ders}`;
            dersEl.classList.remove('d-none');
        } else {
            dersEl.classList.add('d-none');
        }
    }

    const konuEl = document.getElementById('onizlemeKonu');
    if (konuEl) {
        if (konu) {
            konuEl.innerHTML = `<i class="bi bi-bookmark me-1"></i>${konu}`;
            konuEl.classList.remove('d-none');
        } else {
            konuEl.classList.add('d-none');
        }
    }

    const kazanimEl = document.getElementById('onizlemeKazanim');
    if (kazanimEl) {
        if (kazanim) {
            kazanimEl.innerHTML = `<i class="bi bi-trophy me-1 text-warning"></i>${kazanim}`;
            kazanimEl.classList.remove('d-none');
        } else {
            kazanimEl.classList.add('d-none');
        }
    }

    const kaynakEl = document.getElementById('onizlemeKaynak');
    if (kaynakEl) {
        if (soru.kaynak) {
            kaynakEl.innerHTML = `<i class="bi bi-journal-bookmark me-1 text-primary"></i>${soru.kaynak}`;
            kaynakEl.classList.remove('d-none');
        } else {
            kaynakEl.classList.add('d-none');
        }
    }

    // Etiketler
    const etiketContainer = document.getElementById('onizlemeEtiketler');
    if (etiketContainer) {
        etiketContainer.innerHTML = '';
        if (soru.etiket) {
            const tagList = soru.etiket.split(/[,;]/).map(t => t.trim()).filter(t => t.length > 0);
            tagList.forEach(t => {
                const badge = document.createElement('span');
                badge.className = 'badge rounded-pill bg-light text-primary border px-2 py-1';
                badge.innerHTML = `<i class="bi bi-hash"></i>${t}`;
                etiketContainer.appendChild(badge);
            });
        }
    }

    // Çözüm linki
    const cozumContainer = document.getElementById('onizlemeCozumLinki');
    if (cozumContainer) {
        if (soru.cozumLinki) {
            cozumContainer.innerHTML = `<a href="${soru.cozumLinki}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-danger py-1 px-3"><i class="bi bi-play-circle-fill me-1"></i>Video Çözüm</a>`;
            cozumContainer.classList.remove('d-none');
        } else {
            cozumContainer.innerHTML = '';
            cozumContainer.classList.add('d-none');
        }
    }

    // Resim
    const resimContainer = document.getElementById('onizlemeResimContainer');
    const resimEl = document.getElementById('onizlemeResim');
    const resimLink = document.getElementById('onizlemeResimYeniSekme');
    if (soru.soruResmi) {
        if (resimEl) resimEl.src = soru.soruResmi;
        if (resimLink) resimLink.href = soru.soruResmi;
        if (resimContainer) resimContainer.classList.remove('d-none');
    } else {
        if (resimEl) resimEl.src = '';
        if (resimContainer) resimContainer.classList.add('d-none');
    }

    // Metin
    const metinContainer = document.getElementById('onizlemeMetinContainer');
    const metinEl = document.getElementById('onizlemeSoruMetni');
    if (soru.soruMetni && soru.soruMetni.trim()) {
        if (metinEl) metinEl.textContent = soru.soruMetni;
        if (metinContainer) metinContainer.classList.remove('d-none');
    } else {
        if (metinContainer) metinContainer.classList.add('d-none');
    }

    // Şıklar
    const siklarContainer = document.getElementById('onizlemeSiklarContainer');
    const siklarListesi = document.getElementById('onizlemeSiklarListesi');
    if (siklarListesi) {
        siklarListesi.innerHTML = '';
        const harfler = ['A', 'B', 'C', 'D', 'E'];
        const varOlanSiklar = harfler.filter(h => soru.siklar && soru.siklar[h] && soru.siklar[h].trim());

        if (varOlanSiklar.length > 0) {
            varOlanSiklar.forEach(h => {
                const isCorrect = (soru.dogruSik === h);
                const col = document.createElement('div');
                col.className = 'col-12';
                col.innerHTML = `
                    <div class="card p-3 border rounded-3 onizleme-sik-item ${isCorrect ? 'dogru-sik border-success shadow-sm' : 'bg-light'}">
                        <div class="d-flex align-items-center">
                            <span class="badge ${isCorrect ? 'bg-success' : 'bg-dark'} fs-6 me-3" style="min-width: 34px;">${h}</span>
                            <span class="flex-grow-1 ${isCorrect ? 'fw-bold text-success fs-5' : 'text-dark fs-6'}">${soru.siklar[h]}</span>
                            ${isCorrect ? '<span class="badge bg-success ms-2 px-3 py-2"><i class="bi bi-check-circle-fill me-1"></i>Doğru Seçenek</span>' : ''}
                        </div>
                    </div>
                `;
                siklarListesi.appendChild(col);
            });
            if (siklarContainer) siklarContainer.classList.remove('d-none');
        } else {
            if (siklarContainer) siklarContainer.classList.add('d-none');
        }
    }

    // Açıklama / Not
    const aciklamaContainer = document.getElementById('onizlemeAciklamaContainer');
    const aciklamaEl = document.getElementById('onizlemeAciklama');
    if (soru.aciklama && soru.aciklama.trim()) {
        if (aciklamaEl) aciklamaEl.textContent = soru.aciklama;
        if (aciklamaContainer) aciklamaContainer.classList.remove('d-none');
    } else {
        if (aciklamaContainer) aciklamaContainer.classList.add('d-none');
    }

    // Modalı Aç
    if (!soruOnizlemeModal) {
        const onizlemeEl = document.getElementById('soruOnizlemeModal');
        if (onizlemeEl) soruOnizlemeModal = new bootstrap.Modal(onizlemeEl);
    }
    if (soruOnizlemeModal) {
        soruOnizlemeModal.show();
    }
}
window.acSoruOnizlemeModal = acSoruOnizlemeModal;

function onizlemeOncekiSoru() {
    const gecerliIndexler = getGecerliOnizlemeIndexleri();
    const pos = gecerliIndexler.indexOf(aktifOnizlemeIndex);
    if (pos > 0) {
        acSoruOnizlemeModal(gecerliIndexler[pos - 1]);
    }
}
window.onizlemeOncekiSoru = onizlemeOncekiSoru;

function onizlemeSonrakiSoru() {
    const gecerliIndexler = getGecerliOnizlemeIndexleri();
    const pos = gecerliIndexler.indexOf(aktifOnizlemeIndex);
    if (pos >= 0 && pos < gecerliIndexler.length - 1) {
        acSoruOnizlemeModal(gecerliIndexler[pos + 1]);
    }
}
window.onizlemeSonrakiSoru = onizlemeSonrakiSoru;

function onizlemeSoruAtla(val) {
    const idx = parseInt(val, 10);
    if (!isNaN(idx)) {
        acSoruOnizlemeModal(idx);
    }
}
window.onizlemeSoruAtla = onizlemeSoruAtla;

function onizlemeMevcutSoruyuDuzenle() {
    if (soruOnizlemeModal) {
        soruOnizlemeModal.hide();
    }
    duzenleSoru(aktifOnizlemeIndex);
}
window.onizlemeMevcutSoruyuDuzenle = onizlemeMevcutSoruyuDuzenle;

// Filtre ve Test Fonksiyonları
window.testCozumLinki = function() {
    const url = document.getElementById('cozumLinkiInput')?.value?.trim();
    if (url) {
        window.open(url, '_blank');
    } else {
        showNotification('Lütfen geçerli bir çözüm linki girin!', 'warning');
    }
};

window.uygulaSoruFiltre = function() {
    guncelleSoruListesi();
};

window.sifirlaSoruFiltre = function() {
    const a = document.getElementById('soruFiltreArama');
    if (a) a.value = '';
    const z = document.getElementById('soruFiltreZorluk');
    if (z) z.value = '';
    const k = document.getElementById('soruFiltreKaynak');
    if (k) k.value = '';
    guncelleSoruListesi();
};

window.kaynagaGoreFiltrele = function(kaynak) {
    const k = document.getElementById('soruFiltreKaynak');
    if (k) {
        k.value = kaynak;
        guncelleSoruListesi();
    }
};

window.etiketeGoreFiltrele = function(etiket) {
    const a = document.getElementById('soruFiltreArama');
    if (a) {
        a.value = etiket;
        guncelleSoruListesi();
    }
};


// ============================================
// BİLDİRİM FONKSİYONU
// ============================================

function showNotification(message, type = 'info') {
    const colors = {
        success: '#28a745',
        error: '#dc3545',
        warning: '#ffc107',
        info: '#17a2b8'
    };

    // Toast benzeri bildirim göster
    const notification = document.createElement('div');
    notification.className = `alert alert-${type} position-fixed top-0 end-0 m-3`;
    notification.style.zIndex = '9999';
    notification.style.minWidth = '300px';
    notification.innerHTML = `
        <div class="d-flex align-items-center">
            <i class="bi bi-${type === 'success' ? 'check-circle' : type === 'error' ? 'x-circle' : 'info-circle'} me-2"></i>
            <div>${message}</div>
        </div>
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.transition = 'opacity 0.3s';
        notification.style.opacity = '0';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// ============================================
// BANKA KAYDETME (SERVER'A GÖNDERME)
// ============================================

async function bankaKaydet() {
    const bankaAdi = document.getElementById('bankaAdi')?.value.trim();

    if (!bankaAdi) {
        showNotification('Lütfen banka adı giriniz!', 'warning');
        return;
    }

    if (sorular.length === 0) {
        showNotification('En az bir soru ekleyiniz!', 'warning');
        return;
    }
    // Loading göster
    const kaydetBtn = document.getElementById('bankaKaydetBtn');
    const originalText = kaydetBtn.innerHTML;
    kaydetBtn.disabled = true;
    kaydetBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Kaydediliyor...';
    showGlobalLoader("Soru Bankası Kaydediliyor...", `${sorular.length} soru ve veritabanı paketleniyor, lütfen bekleyin...`);

    try {
        // CSRF token'ı al
        // const token = document.querySelector('input[name="__RequestVerificationToken"]')?.value;
        const payload = { BankaAdi: bankaAdi, Sorular: sorular };

        console.log('Banka kaydediliyor...', {
            bankaAdi: bankaAdi,
            soruSayisi: sorular.length
        });

        const jsonString = JSON.stringify(payload);

        // JSON'u tekrar parse edelim - kontrol için
        const parsed = JSON.parse(jsonString);
        console.log('Parsed back:', parsed);
        //  console.log('Parsed.BankaAdi:', parsed.BankaAdi);

        // Server'a gönder
        const response = await fetch('/mgtest/SaveBank', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'RequestVerificationToken': '' || '' // token
            },
            body: JSON.stringify(payload)
        });
        console.log('Response status:', response.status);

        if (response.ok) {
            const result = await response.json();
            console.log('Server response:', result);
            if (result.success) {
                showNotification('Soru bankası kaydedildi! İndirme başlıyor...', 'success');

                // İndirme linkini oluştur ve tıklat
                const downloadUrl = `/mgtest/Download?dosyaId=${result.dosyaId}`;
                console.log('İndirme URL\'si:', downloadUrl);

                // Yeni sekmede indir
                const downloadLink = document.createElement('a');
                downloadLink.href = downloadUrl;
                downloadLink.download = `${bankaAdi}.mg`;
                downloadLink.target = '_blank';
                document.body.appendChild(downloadLink);
                downloadLink.click();
                document.body.removeChild(downloadLink);

                // Alternatif yöntem - doğrudan window.location
                // setTimeout(() => {
                //     window.location.href = downloadUrl;
                // }, 500);

                // Başarılı mesajı
                setTimeout(() => {
                    if (confirm('Dosya indirildi. Yeni bir soru bankası oluşturmak ister misiniz?')) {
                        sorular = [];
                        guncelleSoruListesi();
                        document.getElementById('bankaAdi').value = '';
                        localStorage.clear();
                    }
                }, 2000);
                showNotification(result.message || 'Kaydetme başarısız!', 'error');
            }
        } else {
            throw new Error('Sunucu hatası: ' + response.statusText);
        }
    } catch (error) {
        console.error('Kaydetme hatası:', error);
        showNotification('Bir hata oluştu: ' + error.message, 'error');
    } finally {
        // Loading'i kaldır
        kaydetBtn.disabled = false;
        kaydetBtn.innerHTML = originalText;
        hideGlobalLoader();
    }
}

// Global scope'a export et
window.duzenleSoru = duzenleSoru;
window.soruSil = soruSil;
window.zoomImage = zoomImage;
window.resetZoom = resetZoom;
window.zoomAll = zoomAll;
window.resetAllZoom = resetAllZoom;
window.soruResmiKaldir = soruResmiKaldir;
window.gosterSoruResmiOnizleme = gosterSoruResmiOnizleme;
window.panodanResimYapistir = panodanResimYapistir;

// ============================================
// DROPDOWN YÖNETİMİ - SORU EKLE FORMU İÇİN
// ============================================

/**
 * Soru ekle formuna dersleri yükler
 */
async function derslerYukleForSoru() {
    try {
        const response = await fetch('/mgtest/GetDersler');
        const dersler = await response.json();

        const dersSelect = document.getElementById('dersSelect');
        dersSelect.innerHTML = '<option value="">Ders Seçin</option>';

        dersler.forEach(d => {
            const option = document.createElement('option');
            option.value = d.id;
            option.textContent = d.ders;
            dersSelect.appendChild(option);
        });

    } catch (error) {
        console.error('Ders yükleme hatası:', error);
        showNotification('Dersler yüklenirken bir hata oluştu', 'error');
    }
}

/**
 * Ders seçildiğinde konuları yükler
 */
async function konulariYukleForSoru(dersId) {
    const konuSelect = document.getElementById('konuSelect');
    const kazanimSelect = document.getElementById('kazanimSelect');

    if (!dersId) {
        konuSelect.innerHTML = '<option value="">Önce ders seçin</option>';
        kazanimSelect.innerHTML = '<option value="">Önce konu seçin</option>';
        return;
    }

    try {
        const response = await fetch(`/mgtest/GetKonular?dersId=${dersId}`);
        const konular = await response.json();

        konuSelect.innerHTML = '<option value="">Konu Seçin</option>';

        konular.forEach(k => {
            const option = document.createElement('option');
            option.value = k.id;
            option.textContent = k.konu;
            konuSelect.appendChild(option);
        });

        // Kazanımları temizle
        kazanimSelect.innerHTML = '<option value="">Önce konu seçin</option>';

    } catch (error) {
        console.error('Konu yükleme hatası:', error);
        showNotification('Konular yüklenirken bir hata oluştu', 'error');
    }
}

/**
 * Konu seçildiğinde kazanımları yükler
 */
async function kazanimlariYukleForSoru(konuId) {
    const kazanimSelect = document.getElementById('kazanimSelect');

    if (!konuId) {
        kazanimSelect.innerHTML = '<option value="">Önce konu seçin</option>';
        return;
    }

    try {
        const response = await fetch(`/mgtest/GetKazanims?konuId=${konuId}`);
        const kazanimlar = await response.json();

        kazanimSelect.innerHTML = '<option value="">Kazanım Seçin</option>';

        kazanimlar.forEach(kz => {
            const option = document.createElement('option');
            option.value = kz.id;
            option.textContent = kz.kazanim;
            kazanimSelect.appendChild(option);
        });

    } catch (error) {
        console.error('Kazanım yükleme hatası:', error);
        showNotification('Kazanımlar yüklenirken bir hata oluştu', 'error');
    }
}

// Dropdown change event'lerini bağla
document.addEventListener('DOMContentLoaded', function () {
    const dersSelect = document.getElementById('dersSelect');
    const konuSelect = document.getElementById('konuSelect');

    if (dersSelect) {
        dersSelect.addEventListener('change', function () {
            konulariYukleForSoru(this.value);
        });
    }

    if (konuSelect) {
        konuSelect.addEventListener('change', function () {
            kazanimlariYukleForSoru(this.value);
        });
    }
});

// ============================================
// TOPLU SORU EKLEME
// ============================================

/**
 * Klasörden toplu resim yükleme
 */
async function topluSoruResimleriYukle(e) {
    const files = Array.from(e.target.files);

    if (files.length === 0) {
        showNotification('Resim seçilmedi', 'warning');
        return;
    }

    showNotification(`${files.length} resim yükleniyor...`, 'info');

    let yuklenenSayisi = 0;

    for (const file of files) {
        try {
            const base64 = await fileToBase64(file);

            // Yeni soru oluştur
            const soru = {
                id: Math.floor(Math.random() * 114748364),
                soruResmi: base64,
                ders: '',
                dersId: null,
                konuAdi: '',
                konuId: null,
                kazanimAdi: '',
                kazanimId: null,
                soruMetni: '',
                soruMetniAyriMi: false, // Varsayılan: metni resimde
                sikkarAyriMi: false,     // Varsayılan: şıklar resimde
                siklar: { A: '', B: '', C: '', D: '', E: '' },
                dogruSik: 'A',           // Varsayılan doğru cevap
                olusturmaTarihi: new Date().toISOString()
            };

            sorular.push(soru);
            yuklenenSayisi++;

        } catch (error) {
            console.error('Resim yükleme hatası:', file.name, error);
        }
    }

    guncelleSoruListesi();
    saveToLocalStorage();

    showNotification(`${yuklenenSayisi} soru başarıyla eklendi!`, 'success');

    // Input'u temizle
    e.target.value = '';
}

/**
 * Dosyayı Base64'e çevirir
 */
function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

/**
 * Excel şablonu indir
 */
function topluAnahtarSablonIndir() {
    if (sorular.length === 0) {
        showNotification('Önce soru ekleyin!', 'warning');
        return;
    }

    // CSV formatında basit şablon oluştur
    let csv = 'Soru No,Doğru Cevap,Ders,Konu,Kazanım\n';

    sorular.forEach((soru, index) => {
        csv += `${index + 1},${soru.dogruSik || 'A'},${soru.ders || ''},${soru.konu || ''},${soru.kazanim || ''}\n`;
    });

    // CSV'yi indir
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `soru_anahtarlari_${new Date().getTime()}.csv`;
    link.click();

    showNotification('Åablon dosyası indirildi!', 'success');
}

/**
 * Excel'den toplu anahtar yükleme
 */
async function topluAnahtarYukle(e) {
    const file = e.target.files[0];
    if (!file) return;

    try {
        const text = await file.text();
        const lines = text.split('\n').slice(1); // Başlığı atla

        let guncellenenSayisi = 0;

        lines.forEach(line => {
            const parts = line.split(',').map(p => p.trim());

            if (parts.length >= 2) {
                const soruNo = parseInt(parts[0]) - 1;
                const dogruCevap = parts[1];
                const ders = parts[2] || '';
                const konu = parts[3] || '';
                const kazanim = parts[4] || '';

                if (sorular[soruNo]) {
                    sorular[soruNo].dogruSik = dogruCevap;
                    if (ders) sorular[soruNo].ders = ders;
                    if (konu) sorular[soruNo].konu = konu;
                    if (kazanim) sorular[soruNo].kazanim = kazanim;
                    guncellenenSayisi++;
                }
            }
        });

        guncelleSoruListesi();
        saveToLocalStorage();

        showNotification(`${guncellenenSayisi} sorunun anahtarı güncellendi!`, 'success');

    } catch (error) {
        console.error('Dosya okuma hatası:', error);
        showNotification('Dosya okunamadı!', 'error');
    }

    e.target.value = '';
}

// Global export
window.topluAnahtarSablonIndir = topluAnahtarSablonIndir;

async function bankaKaydet() {
    const bankaAdi = document.getElementById('bankaAdi')?.value.trim();
    if (!bankaAdi) { showNotification('Lütfen banka adı giriniz!', 'warning'); return; }
    if (sorular.length === 0) { showNotification('En az bir soru ekleyiniz!', 'warning'); return; }
    
    const kaydetBtn = document.getElementById('bankaKaydetBtn');
    const originalText = kaydetBtn.innerHTML;
    kaydetBtn.disabled = true;
    kaydetBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Oluşturuluyor...';

    try {
        const SQL = await window.initSqlJs({ locateFile: file => '/lib/sqljs/' + file });
        const db = new SQL.Database();
        db.exec(`
            CREATE TABLE IF NOT EXISTS Ders (Id INTEGER PRIMARY KEY AUTOINCREMENT, DersAdi TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS Konu (Id INTEGER PRIMARY KEY AUTOINCREMENT, DersId INTEGER NOT NULL, KonuAdi TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS Kazanim (Id INTEGER PRIMARY KEY AUTOINCREMENT, DersId INTEGER NOT NULL, KonuId INTEGER NOT NULL, KazanimAdi TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS Soru (
                Id INTEGER PRIMARY KEY AUTOINCREMENT, DersId INTEGER, KonuId INTEGER, KazanimId INTEGER,
                DersAdi TEXT, KonuAdi TEXT, KazanimAdi TEXT, SoruMetni TEXT, SoruMetniAyriMi INTEGER,
                SiklarAyriMi INTEGER, SikA TEXT, SikB TEXT, SikC TEXT, SikD TEXT, SikE TEXT, DogruSik TEXT,
                SoruResmi TEXT, OlusturmaTarihi TEXT,
                ZorlukSeviye TEXT, Kaynak TEXT, Etiket TEXT, CozumLinki TEXT, Aciklama TEXT,
                TarihOlusturma TEXT, TarihDuzenleme TEXT
            );
            CREATE TABLE IF NOT EXISTS BankaAyarlari (Id INTEGER PRIMARY KEY AUTOINCREMENT, BankaAdi TEXT, ToplamSoruSayisi INTEGER, OlusturmaTarihi TEXT);
        `);

        const dersMap = {}, konuMap = {}, kazanimMap = {};
        let dC = 1, kC = 1, kzC = 1;

        const stmtS = db.prepare("INSERT INTO Soru (DersId, KonuId, KazanimId, DersAdi, KonuAdi, KazanimAdi, SoruMetni, SoruMetniAyriMi, SiklarAyriMi, SikA, SikB, SikC, SikD, SikE, DogruSik, SoruResmi, OlusturmaTarihi, ZorlukSeviye, Kaynak, Etiket, CozumLinki, Aciklama, TarihOlusturma, TarihDuzenleme) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
        const stmtD = db.prepare("INSERT INTO Ders (Id, DersAdi) VALUES (?,?)");
        const stmtK = db.prepare("INSERT INTO Konu (Id, DersId, KonuAdi) VALUES (?,?,?)");
        const stmtKZ = db.prepare("INSERT INTO Kazanim (Id, DersId, KonuId, KazanimAdi) VALUES (?,?,?,?)");

        for (const s of sorular) {
            let dId = null, kId = null, kzId = null;
            const dA = s.dersAdi || s.ders || '';
            const kA = s.konuAdi || s.konu || '';
            const kzA = s.kazanimAdi || s.kazanim || '';

            if (dA) {
                if (!dersMap[dA]) { dersMap[dA] = dC++; stmtD.run([dersMap[dA], dA]); }
                dId = dersMap[dA];
                if (kA) {
                    const kK = dId + '_' + kA;
                    if (!konuMap[kK]) { konuMap[kK] = kC++; stmtK.run([konuMap[kK], dId, kA]); }
                    kId = konuMap[kK];
                    if (kzA) {
                        const kzK = dId + '_' + kId + '_' + kzA;
                        if (!kazanimMap[kzK]) { kazanimMap[kzK] = kzC++; stmtKZ.run([kazanimMap[kzK], dId, kId, kzA]); }
                        kzId = kazanimMap[kzK];
                    }
                }
            }
            stmtS.run([
                dId, kId, kzId, dA, kA, kzA,
                s.soruMetni || '', s.soruMetniAyriMi ? 1 : 0, s.sikkarAyriMi ? 1 : 0,
                s.siklar?.A || '', s.siklar?.B || '', s.siklar?.C || '', s.siklar?.D || '', s.siklar?.E || '',
                s.dogruSik || 'A', s.soruResmi || '', s.olusturmaTarihi || new Date().toISOString(),
                s.zorlukSeviye || 'orta', s.kaynak || '', s.etiket || '', s.cozumLinki || '', s.aciklama || '',
                s.tarihOlusturma || s.olusturmaTarihi || new Date().toISOString(), s.tarihDuzenleme || ''
            ]);
        }
        stmtS.free(); stmtD.free(); stmtK.free(); stmtKZ.free();
        db.run("INSERT INTO BankaAyarlari (BankaAdi, ToplamSoruSayisi, OlusturmaTarihi) VALUES (?,?,?)", [bankaAdi, sorular.length, new Date().toISOString()]);

        const dbData = db.export();
        if (typeof window.showSaveFilePicker === 'function') {
            const nfh = await window.showSaveFilePicker({ suggestedName: bankaAdi + '.mg', types: [{ description: 'Soru Bankası', accept: {'application/octet-stream': ['.mg']}}]});
            const w = await nfh.createWritable(); await w.write(dbData); await w.close();
        } else {
            const blob = new Blob([dbData], { type: 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = bankaAdi + '.mg';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        showNotification('Kaydedildi!', 'success');
    } catch (e) { if (e.name !== 'AbortError') showNotification('Hata: ' + e.message, 'error'); }
    finally { kaydetBtn.disabled = false; kaydetBtn.innerHTML = originalText; }
}

window.bankaKaydet = bankaKaydet;
/**
 * Sıralama özelliğini başlatır
 */
function initializeSortable() {
    const el = document.getElementById('sortable-sorular');
    if (!el) return;
    
    // Varsa eski nesneyi temizle
    const oldSortable = Sortable.get(el);
    if (oldSortable) oldSortable.destroy();

    Sortable.create(el, {
        animation: 150,
        handle: '.drag-handle',
        onEnd: async function() {
            const newOrder = Array.from(el.children).map(item => parseInt(item.dataset.id));
            const updatedSorular = [];
            newOrder.forEach(id => {
                const soru = sorular.find(s => s.id === id);
                if (soru) updatedSorular.push(soru);
            });
            sorular = updatedSorular;
            guncelleSoruListesi(); // Index numaralarını (Soru #1, #2) güncellemek için
            await saveToWorkspace();
        }
    });
}

/**
 * Resim yakınlaştırma/uzaklaştırma
 */
function zoomImage(index, delta) {
    const img = document.getElementById(`soruResmi_${index}`);
    if (!img) return;
    let currentZoom = parseFloat(img.dataset.zoom || 1);
    currentZoom += delta;
    if (currentZoom < 0.1) currentZoom = 0.1;
    img.style.transform = `scale(${currentZoom})`;
    img.dataset.zoom = currentZoom;
}

function resetZoom(index) {
    const img = document.getElementById(`soruResmi_${index}`);
    if (!img) return;
    img.style.transform = 'scale(1)';
    img.dataset.zoom = 1;
}

function zoomAll(delta) {
    sorular.forEach((_, i) => zoomImage(i, delta));
}

function resetAllZoom() {
    sorular.forEach((_, i) => resetZoom(i));
}

window.duzenleSoru = duzenleSoru;
window.soruSil = soruSil;
window.zoomImage = zoomImage;
window.resetZoom = resetZoom;
window.zoomAll = zoomAll;
window.resetAllZoom = resetAllZoom;
window.soruResmiKaldir = soruResmiKaldir;
window.gosterSoruResmiOnizleme = gosterSoruResmiOnizleme;
window.panodanResimYapistir = panodanResimYapistir;

/**
 * Seçili sorulardan yeni bir banka oluşturur
 */
async function secilenlerdenYeniBanka() {
    const seciliSorular = getSeciliSorular();
    if (seciliSorular.length === 0) {
        showNotification('Lütfen en az bir soru seçiniz.', 'warning');
        return;
    }

    const newBankaAdi = prompt('Yeni banka adını giriniz:', 'Yeni Banka');
    if (!newBankaAdi) return;

    const kaydetBtn = document.querySelector('[onclick="secilenlerdenYeniBanka()"]');
    const originalText = kaydetBtn.innerHTML;
    kaydetBtn.disabled = true;
    kaydetBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Oluşturuluyor...';

    try {
        const SQL = await window.initSqlJs({ locateFile: file => '/lib/sqljs/' + file });
        const db = new SQL.Database();
        db.exec(`
            CREATE TABLE IF NOT EXISTS Ders (Id INTEGER PRIMARY KEY AUTOINCREMENT, DersAdi TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS Konu (Id INTEGER PRIMARY KEY AUTOINCREMENT, DersId INTEGER NOT NULL, KonuAdi TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS Kazanim (Id INTEGER PRIMARY KEY AUTOINCREMENT, DersId INTEGER NOT NULL, KonuId INTEGER NOT NULL, KazanimAdi TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS Soru (
                Id INTEGER PRIMARY KEY AUTOINCREMENT, DersId INTEGER, KonuId INTEGER, KazanimId INTEGER,
                DersAdi TEXT, KonuAdi TEXT, KazanimAdi TEXT, SoruMetni TEXT, SoruMetniAyriMi INTEGER,
                SiklarAyriMi INTEGER, SikA TEXT, SikB TEXT, SikC TEXT, SikD TEXT, SikE TEXT, DogruSik TEXT,
                SoruResmi TEXT, OlusturmaTarihi TEXT,
                ZorlukSeviye TEXT, Kaynak TEXT, Etiket TEXT, CozumLinki TEXT, Aciklama TEXT,
                TarihOlusturma TEXT, TarihDuzenleme TEXT
            );
            CREATE TABLE IF NOT EXISTS BankaAyarlari (Id INTEGER PRIMARY KEY AUTOINCREMENT, BankaAdi TEXT, ToplamSoruSayisi INTEGER, OlusturmaTarihi TEXT);
        `);

        const stmtS = db.prepare("INSERT INTO Soru (DersId, KonuId, KazanimId, DersAdi, KonuAdi, KazanimAdi, SoruMetni, SoruMetniAyriMi, SiklarAyriMi, SikA, SikB, SikC, SikD, SikE, DogruSik, SoruResmi, OlusturmaTarihi, ZorlukSeviye, Kaynak, Etiket, CozumLinki, Aciklama, TarihOlusturma, TarihDuzenleme) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");

        for (const s of seciliSorular) {
            stmtS.run([
                s.dersId || 1, s.konuId || 1, s.kazanimId || 1,
                s.dersAdi || s.ders || '', s.konuAdi || s.konu || '', s.kazanimAdi || s.kazanim || '',
                s.soruMetni || '', s.soruMetniAyriMi ? 1 : 0, s.sikkarAyriMi ? 1 : 0,
                s.siklar?.A || '', s.siklar?.B || '', s.siklar?.C || '', s.siklar?.D || '', s.siklar?.E || '',
                s.dogruSik || 'A', s.soruResmi || '', s.olusturmaTarihi || new Date().toISOString(),
                s.zorlukSeviye || 'orta', s.kaynak || '', s.etiket || '', s.cozumLinki || '', s.aciklama || '',
                s.tarihOlusturma || s.olusturmaTarihi || new Date().toISOString(), s.tarihDuzenleme || ''
            ]);
        }
        stmtS.free();

        db.run("INSERT INTO BankaAyarlari (BankaAdi, ToplamSoruSayisi, OlusturmaTarihi) VALUES (?,?,?)", [
            newBankaAdi, seciliSorular.length, new Date().toISOString()
        ]);

        const data = db.export();
        const blob = new Blob([data], { type: "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${newBankaAdi}.mg`;
        a.click();
        URL.revokeObjectURL(url);

        showNotification('Yeni banka başarıyla oluşturuldu!', 'success');
    } catch (error) {
        console.error('Banka oluşturma hatası:', error);
        showNotification('Banka oluşturulurken hata oluştu.', 'error');
    } finally {
        kaydetBtn.disabled = false;
        kaydetBtn.innerHTML = originalText;
    }
}

window.secilenlerdenYeniBanka = secilenlerdenYeniBanka;

/**
 * File nesnesini Base64'e çevirir
 */
function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
        reader.readAsDataURL(file);
    });
}

/**
 * Excel şablonu indirir (Dinamik)
 */
async function topluAnahtarSablonIndir() {
    try {
        showNotification('Åablon hazırlanıyor...', 'info');
        
        // Mevcut soruların sadece gerekli kısımlarını gönder (Base64'leri gönderme, çok ağır olur)
        const simplifiedSorular = sorular.map(s => ({
            DogruSik: s.dogruSik || 'A',
            DersAdi: s.dersAdi || '',
            KonuAdi: s.konuAdi || '',
            KazanimAdi: s.kazanimAdi || ''
        }));

        const response = await fetch('/mgtest/DownloadBankaSablon', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(simplifiedSorular)
        });

        if (response.ok) {
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'banka_anahtar_sablon.xlsx';
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            a.remove();
            showNotification('Åablon indirildi.', 'success');
        } else {
            showNotification('Åablon oluşturulurken hata oluştu.', 'error');
        }
    } catch (error) {
        console.error('Hata:', error);
        showNotification('Sunucu bağlantı hatası.', 'error');
    }
}

/**
 * Excel'den anahtarları yükler
 */
async function topluExcelYukle(e) {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    showNotification('Veriler işleniyor...', 'info');

    try {
        const response = await fetch('/mgtest/UploadBankaExcel', {
            method: 'POST',
            body: formData
        });

        const result = await response.json();
        if (result.success) {
            const updatedData = result.data;
            let updateCount = 0;

            updatedData.forEach(item => {
                const index = item.soruNo - 1;
                if (index >= 0 && index < sorular.length) {
                    sorular[index].dogruSik = item.dogruSik || 'A';
                    sorular[index].dersAdi = item.dersAdi || '';
                    sorular[index].konuAdi = item.konuAdi || '';
                    sorular[index].kazanimAdi = item.kazanimAdi || '';
                    updateCount++;
                }
            });

            guncelleSoruListesi();
            await saveToWorkspace();
            showNotification(`${updateCount} soru başarıyla güncellendi.`, 'success');
        } else {
            showNotification('Hata: ' + result.message, 'error');
        }
    } catch (error) {
        console.error('Hata:', error);
        showNotification('Yükleme sırasında hata oluştu.', 'error');
    } finally {
        e.target.value = '';
    }
}


function topluKlasorSoruEkleModalAc() {
    const modalElement = document.getElementById('topluSoruKaliteModal');
    if (modalElement) {
        const modal = new bootstrap.Modal(modalElement);
        modal.show();
    }
}

function topluKlasorBaslat(maxGenislik) {
    secilenMaxGenislik = maxGenislik;
    const modalElement = document.getElementById('topluSoruKaliteModal');
    if (modalElement) {
        const modal = bootstrap.Modal.getInstance(modalElement);
        if (modal) modal.hide();
    }
    document.getElementById('topluKlasorInput').click();
}

/**
 * Resim boyutunu küçültür
 */
function resizeImage(base64, maxWidth) {
    return new Promise((resolve) => {
        if (maxWidth === 'unlimited') return resolve(base64);

        const img = new Image();
        img.onload = function() {
            if (img.width <= maxWidth) return resolve(base64);

            const canvas = document.createElement('canvas');
            const ratio = maxWidth / img.width;
            canvas.width = maxWidth;
            canvas.height = img.height * ratio;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = () => resolve(base64);
        img.src = base64;
    });
}

/**
 * Klasördeki tüm resimleri toplu olarak soru şeklinde ekler
 */
async function topluKlasorSoruEkle(e) {
    const files = Array.from(e.target.files);
    const imageFiles = files.filter(file => file.type.startsWith('image/'));

    if (imageFiles.length === 0) {
        showNotification('Klasörde resim dosyası bulunamadı.', 'warning');
        return;
    }

    showGlobalLoader("Toplu Sorular Ekleniyor...", `0 / ${imageFiles.length} resim taranıyor ve optimize ediliyor...`);
    await new Promise(r => setTimeout(r, 40));

    imageFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'}));

    let count = 0;
    for (const file of imageFiles) {
        try {
            let base64 = await fileToBase64(file);
            if (secilenMaxGenislik !== 'unlimited') {
                base64 = await resizeImage(base64, secilenMaxGenislik);
            }

            const yeniSoru = {
                id: Date.now() + Math.floor(Math.random() * 1000000),
                soruResmi: base64,
                soruMetni: '',
                soruMetniAyriMi: false,
                sikkarAyriMi: false,
                dogruSik: 'A',
                dersAdi: '',
                konuAdi: '',
                kazanimAdi: '',
                olusturmaTarihi: new Date().toISOString()
            };
            sorular.push(yeniSoru);
            count++;
            if (count % 5 === 0 || count === imageFiles.length) {
                updateGlobalLoader("Toplu Sorular Ekleniyor...", `${count} / ${imageFiles.length} resim işlendi...`);
                await new Promise(r => setTimeout(r, 10));
            }
        } catch (err) {
            console.error('Dosya işleme hatası:', file.name, err);
        }
    }

    updateGlobalLoader("Sorular Kaydediliyor...", "Çalışma alanı güncelleniyor...");
    guncelleSoruListesi();
    await saveToWorkspace();
    hideGlobalLoader();
    showNotification('Toplu yükleme tamamlandı.', 'success');
    e.target.value = '';
}

window.topluKlasorSoruEkle = topluKlasorSoruEkle;

function guncelleSecimSayaci() {
    const count = document.querySelectorAll('.soru-sec:checked').length;
    const sayacEl = document.getElementById('seciliSepetSayaci');
    if (sayacEl) {
        sayacEl.textContent = String(count);
    }
}
window.guncelleSecimSayaci = guncelleSecimSayaci;

/**
 * Tüm soruları seçer
 */
function tumunuSec() {
    document.querySelectorAll('.soru-sec').forEach(cb => cb.checked = true);
    guncelleSecimSayaci();
}

/**
 * Tüm seçimleri kaldırır
 */
function tumunuKaldir() {
    document.querySelectorAll('.soru-sec').forEach(cb => cb.checked = false);
    guncelleSecimSayaci();
}

/**
 * Seçili soruları toplu olarak siler
 */
async function secilenleriSil() {
    const checkboxes = document.querySelectorAll('.soru-sec:checked');
    if (checkboxes.length === 0) {
        showNotification('Hiç soru seçilmedi!', 'warning');
        return;
    }

    if (!confirm(`${checkboxes.length} soruyu silmek istediğinizden emin misiniz?`)) {
        return;
    }

    const silinecekIndexler = Array.from(checkboxes)
        .map(cb => parseInt(cb.getAttribute('data-index')))
        .sort((a, b) => b - a);

    silinecekIndexler.forEach(idx => {
        sorular.splice(idx, 1);
    });

    guncelleSoruListesi();
    await saveToWorkspace();
    showNotification(`${silinecekIndexler.length} soru silindi.`, 'info');
}

window.tumunuSec = tumunuSec;
window.tumunuKaldir = tumunuKaldir;
window.secilenleriSil = secilenleriSil;


// ============================================
// SEPETE SORU GÖNDERME FONKSİYONU
// ============================================

async function secilenleriSepeteGonder() {
    const checkboxes = document.querySelectorAll('.soru-sec:checked');
    if (checkboxes.length === 0) {
        showNotification('Lütfen önce soru seçiniz!', 'warning');
        return;
    }

    let sepetSorular = [];
    try {
        const raw = localStorage.getItem('sepetSorular');
        if (raw) {
            sepetSorular = JSON.parse(raw);
            if (!Array.isArray(sepetSorular)) sepetSorular = [];
        }
    } catch (e) {
        console.error('Sepet okunurken hata oluştu:', e);
        sepetSorular = [];
    }

    let eklenenSayac = 0;
    let ciftSayac = 0;

    checkboxes.forEach(cb => {
        const idx = parseInt(cb.getAttribute('data-index'));
        if (isNaN(idx) || idx < 0 || idx >= sorular.length) return;
        
        const soru = sorular[idx];

        const zatenVar = sepetSorular.some(s => {
            if (soru.soruResmi && s.soruResmi) {
                return soru.soruResmi === s.soruResmi;
            }
            if (soru.soruMetni && s.soruMetni) {
                return soru.soruMetni === s.soruMetni;
            }
            return false;
        });

        if (zatenVar) {
            ciftSayac++;
            return;
        }

        const yeniSoru = JSON.parse(JSON.stringify(soru));
        yeniSoru.sepetId = 'sepet_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
        sepetSorular.push(yeniSoru);
        eklenenSayac++;
    });

    try {
        localStorage.setItem('sepetSorular', JSON.stringify(sepetSorular));
        window.dispatchEvent(new Event('updateCartBadge'));

        if (eklenenSayac > 0) {
            let msg = `${eklenenSayac} soru sepete gönderildi.`;
            if (ciftSayac > 0) {
                msg += ` (${ciftSayac} adet soru zaten sepette olduşu için eklenmedi)`;
            }
            showNotification(msg, 'success');
        } else {
            showNotification('Seçilen tüm sorular zaten sepette mevcut!', 'info');
        }
    } catch (e) {
        console.error('Sepete kaydederken hata oluştu:', e);
        showNotification('Sepete kaydedilirken hata oluştu!', 'error');
    }
}

window.secilenleriSepeteGonder = secilenleriSepeteGonder;


// ============================================
// PDF SEÇİM VE SERİ EKLEME (pdfSecModal)
// ============================================
window.cachedPdfDoc = null;
window.currentPdfPage = 1;
window.lastPdfCropSize = null;
let pdfCropper = null;
let pdfZoomFactor = 1;
let pdfBaseWrapperSize = null;
let isSeriMod = false;

function updatePdfZoomDisplay(factor) {
    const zInfo = document.getElementById('pdfZoomInfo');
    if (!zInfo) return;
    const pct = Math.max(10, Math.round((factor || 1) * 100));
    zInfo.textContent = pct + '%';
}

function setPdfZoom(newFactor) {
    const activeCropper = window.pdfCropper || pdfCropper;
    const wrapper = document.getElementById('pdfCropperWrapper');
    if (!activeCropper || !wrapper || !pdfBaseWrapperSize) return;

    pdfZoomFactor = Math.max(0.5, Math.min(4.0, Math.round(newFactor * 100) / 100));

    const prevData = activeCropper.getData();
    const hadCrop = prevData && prevData.width > 5 && prevData.height > 5;

    if (Math.abs(pdfZoomFactor - 1) < 0.001) {
        pdfZoomFactor = 1;
        wrapper.style.width = pdfBaseWrapperSize.width + 'px';
        wrapper.style.height = pdfBaseWrapperSize.height + 'px';
    } else {
        wrapper.style.width = Math.round(pdfBaseWrapperSize.width * pdfZoomFactor) + 'px';
        wrapper.style.height = Math.round(pdfBaseWrapperSize.height * pdfZoomFactor) + 'px';
    }

    activeCropper.resize();
    if (hadCrop) {
        activeCropper.setData(prevData);
    } else {
        activeCropper.clear();
    }

    updatePdfZoomDisplay(pdfZoomFactor);
}

async function renderPdfSecModalPage(pageNum) {
    if (!window.cachedPdfDoc) return;
    if (pageNum < 1) pageNum = 1;
    if (pageNum > window.cachedPdfDoc.numPages) pageNum = window.cachedPdfDoc.numPages;
    window.currentPdfPage = pageNum;

    try {
        if (typeof setLoader === 'function') setLoader(true, "PDF Sayfası Hazırlanıyor...");
        const page = await window.cachedPdfDoc.getPage(pageNum);
        const select = document.getElementById('pdfQualitySelect');
        const scale = select ? parseFloat(select.value) : 2.5;
        const viewport = page.getViewport({ scale: scale });

        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        await page.render({ canvasContext: context, viewport: viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
        
        const cropperImg = document.getElementById('pdfCropperImage');
        const wrapper = document.getElementById('pdfCropperWrapper');
        const containerEl = document.getElementById('pdfCropperContainer');
        if (cropperImg) {
            if (pdfCropper) {
                pdfCropper.destroy();
                pdfCropper = null;
                window.pdfCropper = null;
            }
            if (wrapper) {
                wrapper.style.width = '';
                wrapper.style.height = '100%';
            }
            if (containerEl) {
                containerEl.scrollTop = 0;
                containerEl.scrollLeft = 0;
            }
            pdfZoomFactor = 1;
            updatePdfZoomDisplay(1);

            cropperImg.src = dataUrl;
            
            const pdfPageInput = document.getElementById('pdfPageInput');
            if (pdfPageInput) pdfPageInput.value = pageNum;
            
            const pdfTotalPages = document.getElementById('pdfTotalPages');
            if (pdfTotalPages) pdfTotalPages.innerText = "/ " + window.cachedPdfDoc.numPages;
            
            setTimeout(() => {
                if (pdfCropper) pdfCropper.destroy();
                if (wrapper) {
                    const rect = wrapper.getBoundingClientRect();
                    pdfBaseWrapperSize = {
                        width: rect.width || cropperImg.clientWidth || 600,
                        height: rect.height || cropperImg.clientHeight || 800
                    };
                }
                pdfCropper = new Cropper(cropperImg, {
                    aspectRatio: NaN,
                    viewMode: 1,
                    autoCropArea: 1,
                    movable: false,
                    zoomable: false,
                    zoomOnWheel: false,
                    scalable: false,
                    rotatable: false,
                    responsive: false,
                    guides: true,
                    center: true,
                    highlight: true,
                    background: true,
                    cropBoxResizable: true,
                    cropBoxMovable: true,
                    ready: function () {
                        updatePdfZoomDisplay(pdfZoomFactor);
                    },
                    cropend: function () {
                        const data = pdfCropper.getData();
                        if (data && data.width > 5 && data.height > 5) {
                            window.lastPdfCropSize = { width: data.width, height: data.height };
                        }
                    }
                });
                window.pdfCropper = pdfCropper;
            }, 300);
        }
    } catch (error) {
        console.error('PDF Sayfa Hatası:', error);
    } finally {
        if (typeof setLoader === 'function') setLoader(false);
    }
}

document.addEventListener('DOMContentLoaded', function () {
    const pdfResmiSecBtn = document.getElementById('pdfResmiSecBtn'); // Tekli seçim butonu (soruEkleModal içinde)
    const pdfSeriSoruEkleBtn = document.getElementById('pdfSeriSoruEkleBtn'); // Seri ekleme butonu (ana sayfada)
    const pdfResmiInput = document.getElementById('pdfResmiInput');
    
    const pdfSecModalEl = document.getElementById('pdfSecModal');
    let pdfSecModal = null;
    if (pdfSecModalEl) {
        pdfSecModal = new bootstrap.Modal(pdfSecModalEl);
    }

    const btnPdfPrev = document.getElementById('pdfPrevPageBtn');
    const btnPdfNext = document.getElementById('pdfNextPageBtn');
    const pdfPageInput = document.getElementById('pdfPageInput');
    const pdfGoToPageBtn = document.getElementById('pdfGoToPageBtn');
    const pdfDegistirBtn = document.getElementById('pdfDegistirBtn');
    
    // Zoom butonları
    const pdfZoomInBtn = document.getElementById('pdfZoomInBtn');
    const pdfZoomOutBtn = document.getElementById('pdfZoomOutBtn');
    const pdfFitHeightBtn = document.getElementById('pdfFitHeightBtn');

    if (btnPdfPrev) btnPdfPrev.addEventListener('click', () => renderPdfSecModalPage(window.currentPdfPage - 1));
    if (btnPdfNext) btnPdfNext.addEventListener('click', () => renderPdfSecModalPage(window.currentPdfPage + 1));
    
    if (pdfGoToPageBtn && pdfPageInput) {
        pdfGoToPageBtn.addEventListener('click', () => {
            let val = parseInt(pdfPageInput.value);
            if (!isNaN(val)) renderPdfSecModalPage(val);
        });
    }

    if (pdfZoomInBtn) pdfZoomInBtn.addEventListener('click', () => setPdfZoom(pdfZoomFactor + 0.15));
    if (pdfZoomOutBtn) pdfZoomOutBtn.addEventListener('click', () => setPdfZoom(pdfZoomFactor - 0.15));
    if (pdfFitHeightBtn) {
        pdfFitHeightBtn.addEventListener('click', () => {
            const wrapper = document.getElementById('pdfCropperWrapper');
            const containerEl = document.getElementById('pdfCropperContainer');
            if (containerEl) {
                containerEl.scrollTop = 0;
                containerEl.scrollLeft = 0;
            }
            if (wrapper) {
                wrapper.style.width = '';
                wrapper.style.height = '100%';
            }
            setPdfZoom(1);
        });
    }

    const pdfCropperContainerEl = document.getElementById('pdfCropperContainer');
    if (pdfCropperContainerEl) {
        pdfCropperContainerEl.addEventListener('wheel', (e) => {
            if (e.ctrlKey) {
                e.preventDefault();
                setPdfZoom(pdfZoomFactor + (e.deltaY < 0 ? 0.15 : -0.15));
            }
        }, { passive: false });
    }

    if (pdfDegistirBtn) {
        pdfDegistirBtn.addEventListener('click', () => {
            pdfResmiInput.value = '';
            pdfResmiInput.click();
        });
    }

    // Tekli Seçim (Mevcut soruEkleModal içine resim atar, pencere kapanır)
    if (pdfResmiSecBtn) {
        pdfResmiSecBtn.addEventListener('click', () => {
            isSeriMod = false;
            document.getElementById('pdfKategoriBar').style.setProperty('display', 'none', 'important');
            document.getElementById('pdfDogruCevapContainer').style.setProperty('display', 'none', 'important');
            document.getElementById('pdfZorlukContainer')?.style.setProperty('display', 'none', 'important');
            document.getElementById('pdfSeriEkleBtn').style.setProperty('display', 'none', 'important');
            document.getElementById('pdfOnaylaBtn').style.setProperty('display', 'inline-block', 'important');

            if (window.cachedPdfDoc) {
                if (pdfSecModal) pdfSecModal.show();
                renderPdfSecModalPage(window.currentPdfPage);
            } else {
                pdfResmiInput.click();
            }
        });
    }

    // Seri Ekleme Seçimi (Ana sayfadan basılır, peş peşe kaydeder, pencere kapanmaz)
    if (pdfSeriSoruEkleBtn) {
        pdfSeriSoruEkleBtn.addEventListener('click', () => {
            isSeriMod = true;
            document.getElementById('pdfKategoriBar').style.setProperty('display', 'flex', 'important');
            document.getElementById('pdfDogruCevapContainer').style.setProperty('display', 'flex', 'important');
            document.getElementById('pdfZorlukContainer')?.style.setProperty('display', 'flex', 'important');
            document.getElementById('pdfSeriEkleBtn').style.setProperty('display', 'inline-block', 'important');
            document.getElementById('pdfOnaylaBtn').style.setProperty('display', 'none', 'important');

            if (window.cachedPdfDoc) {
                if (pdfSecModal) pdfSecModal.show();
                renderPdfSecModalPage(window.currentPdfPage);
            } else {
                pdfResmiInput.click();
            }
        });
    }

    // Dosya seçildiğinde PDF'i yükle ve pencereyi aç
    if (pdfResmiInput) {
        pdfResmiInput.addEventListener('change', async function(e) {
            const file = e.target.files[0];
            if (!file) return;

            try {
                if (typeof setLoader === 'function') setLoader(true, "PDF Dosyası Yükleniyor...");
                window.currentPdfFileName = file.name ? file.name.replace(/\.pdf$/i, '') : '';
                const arrayBuffer = await file.arrayBuffer();
                window.cachedPdfDoc = await pdfjsLib.getDocument(arrayBuffer).promise;
                window.currentPdfPage = 1;
                
                if (pdfSecModal) pdfSecModal.show();
                await renderPdfSecModalPage(1);
            } catch (error) {
                console.error('PDF Hatası:', error);
                if (typeof showAlert === 'function') showAlert("PDF okunurken hata oluştu.", "danger");
            } finally {
                e.target.value = ''; 
                if (typeof setLoader === 'function') setLoader(false);
            }
        });
    }

    // PDF Dosya Adını Kaynak Kutusuna Yaz Butonu
    const pdfDosyaAdiKaynakBtn = document.getElementById('pdfDosyaAdiKaynakBtn');
    if (pdfDosyaAdiKaynakBtn) {
        pdfDosyaAdiKaynakBtn.addEventListener('click', () => {
            const pdfKaynakInput = document.getElementById('pdfKaynakInput');
            if (!pdfKaynakInput) return;
            if (window.currentPdfFileName) {
                pdfKaynakInput.value = window.currentPdfFileName;
            } else if (typeof showNotification === 'function') {
                showNotification('Henüz yüklü bir PDF dosyası bulunmuyor.', 'warning');
            }
        });
    }

    // 1. Tekli Mod Onay Butonu (Sadece resmi seçer)
    const pdfOnaylaBtn = document.getElementById('pdfOnaylaBtn');
    if (pdfOnaylaBtn) {
        pdfOnaylaBtn.addEventListener('click', () => {
            if (!pdfCropper) return;
            const curData = pdfCropper.getData();
            if (curData && curData.width > 5 && curData.height > 5) {
                window.lastPdfCropSize = { width: curData.width, height: curData.height };
            }
            const croppedCanvas = pdfCropper.getCroppedCanvas();
            if (!croppedCanvas) {
                if (typeof showNotification === 'function') showNotification('Lütfen bir alan kırpın.', 'warning');
                return;
            }

            const dataUrl = croppedCanvas.toDataURL('image/jpeg', 0.95);
            soruResmiBase64 = dataUrl;

            if (typeof window.gosterSoruResmiOnizleme === 'function') {
                window.gosterSoruResmiOnizleme(dataUrl);
            } else if (typeof gosterSoruResmiOnizleme === 'function') {
                gosterSoruResmiOnizleme(dataUrl);
            }
            
            if (pdfSecModal) pdfSecModal.hide();
        });
    }

    // 2. Seri Mod Kaydet Butonu (Resmi ve bilgileri alıp doğrudan DB'ye kaydeder)
    const pdfSeriEkleBtnForm = document.getElementById('pdfSeriEkleBtn');
    if (pdfSeriEkleBtnForm) {
        pdfSeriEkleBtnForm.addEventListener('click', () => {
            if (!pdfCropper) return;
            const curData = pdfCropper.getData();
            if (curData && curData.width > 5 && curData.height > 5) {
                window.lastPdfCropSize = { width: curData.width, height: curData.height };
            }
            const croppedCanvas = pdfCropper.getCroppedCanvas();
            if (!croppedCanvas) {
                if (typeof showNotification === 'function') showNotification('Lütfen bir alan kırpın.', 'warning');
                return;
            }

            // Görseli Base64 yap
            const dataUrl = croppedCanvas.toDataURL('image/jpeg', 0.95);
            soruResmiBase64 = dataUrl;

            // Kategori seçimlerini ana forma aktar (böylece soruKaydet doğru okur)
            const d = document.getElementById('pdfDersSelect');
            const k = document.getElementById('pdfKonuSelect');
            const kz = document.getElementById('pdfKazanimSelect');
            if (d && document.getElementById('dersSelect')) document.getElementById('dersSelect').value = d.value;
            if (k && document.getElementById('konuSelect')) document.getElementById('konuSelect').value = k.value;
            if (kz && document.getElementById('kazanimSelect')) document.getElementById('kazanimSelect').value = kz.value;

            // Şık ve Diğer ayarlar
            document.getElementById('soruMetniInput').value = '';
            
            const seciliSik = document.querySelector('input[name="pdfDogruSik"]:checked');
            if (seciliSik) {
                const anaFormRadyo = document.querySelector('input[name="dogruSik"][value="' + seciliSik.value + '"]');
                if (anaFormRadyo) anaFormRadyo.checked = true;
            }

            const seciliZorluk = document.querySelector('input[name="pdfZorlukSeviye"]:checked')?.value || 'orta';
            const zorlukSelectEl = document.getElementById('zorlukSelect');
            if (zorlukSelectEl) zorlukSelectEl.value = seciliZorluk;

            const pdfKaynakVal = document.getElementById('pdfKaynakInput')?.value?.trim() || '';
            const kaynakInputEl = document.getElementById('kaynakInput');
            if (kaynakInputEl) kaynakInputEl.value = pdfKaynakVal;

            // Önceki soru formunu da güncelle (görsel olarak)
            if (typeof window.gosterSoruResmiOnizleme === 'function') {
                window.gosterSoruResmiOnizleme(dataUrl);
            } else if (typeof gosterSoruResmiOnizleme === 'function') {
                gosterSoruResmiOnizleme(dataUrl);
            }

            // Soruyu DB'ye kaydet
            if (typeof window.soruKaydet === 'function') {
                const curData = pdfCropper.getData();
                if (curData && curData.width > 5 && curData.height > 5) {
                    window.lastPdfCropSize = { width: curData.width, height: curData.height };
                }
                window.soruKaydet();
                if (typeof showNotification === 'function') {
                    showNotification('Soru Seriye Eklendi! Sıradakini kesebilirsiniz.', 'success');
                }
                
                // Cropper'ı temizle
                pdfCropper.clear();
            }
        });
    }
});
