/**
 * DERS YÃ–NETÄ°MÄ° MODÃœLÃœ
 * 
 * Bu dosya Ders/Konu/KazanÄ±m hiyerarÅŸisini yÃ¶netir.
 * Bu kodu baÅŸka bir sayfaya taÅŸÄ±mak iÃ§in:
 * 1. Bu JS dosyasÄ±nÄ± sayfanÄ±za dahil edin
 * 2. AÅŸaÄŸÄ±daki HTML kodunu sayfanÄ±za ekleyin (HTML bÃ¶lÃ¼mÃ¼ne bakÄ±n)
 * 3. Backend endpoint'lerinin hazÄ±r olduÄŸundan emin olun
 */

// Global notification helper (if not already defined)
if (typeof window.showNotification !== 'function') {
    window.showNotification = function(message, type = 'info') {
        const colors = {
            success: '#28a745',
            error: '#dc3545',
            warning: '#ffc107',
            info: '#17a2b8'
        };

        // Toast-like notification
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
    };
}

// ============================================
// GLOBAL DEÄÄ°ÅKENLER - DERS YÃ–NETÄ°MÄ°
// ============================================

var seciliDersId = null;      // SeÃ§ili ders ID'si
var seciliKonuId = null;      // SeÃ§ili konu ID'si
var seciliKazanimId = null;   // SeÃ§ili kazanÄ±m ID'si
let dersEkleModal = null;     // Modal instance

// ============================================
// BAÅLATMA FONKSÄ°YONU
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    initializeDersYonetimi();
});

function initializeDersYonetimi() {
    // Modal instance'Ä±nÄ± oluÅŸtur
    const modalElement = document.getElementById('dersEkleModal');
    if (modalElement) {
        dersEkleModal = new bootstrap.Modal(modalElement);
    }
    
    // Event listener'larÄ± baÄŸla
    bindDersYonetimiEvents();
    
    console.log('âœ… Ders YÃ¶netimi modÃ¼lÃ¼ baÅŸlatÄ±ldÄ±');
}

// ============================================
// EVENT LISTENER'LAR
// ============================================

function bindDersYonetimiEvents() {
    // Ders Ekle butonu - ModalÄ± aÃ§ar
    const dersEkleBtn = document.getElementById('dersEkleBtn');
    if (dersEkleBtn) {
        dersEkleBtn.addEventListener('click', dersEkleModalAc);
    }
    
    // DERS Ä°ÅLEMLERÄ°
    document.getElementById('dersEkleOnayBtn')?.addEventListener('click', dersEkle);
    document.getElementById('dersSilBtn')?.addEventListener('click', dersSil);
    
    // KONU Ä°ÅLEMLERÄ°
    document.getElementById('konuEkleOnayBtn')?.addEventListener('click', konuEkle);
    document.getElementById('konuSilBtn')?.addEventListener('click', konuSil);
    
    // KAZANIM Ä°ÅLEMLERÄ°
    document.getElementById('kazanimEkleOnayBtn')?.addEventListener('click', kazanimEkle);
    document.getElementById('kazanimSilBtn')?.addEventListener('click', kazanimSil);
}

// ============================================
// MODAL AÃ‡MA FONKSÄ°YONU
// ============================================

/**
 * Ders yÃ¶netimi modalÄ±nÄ± aÃ§ar ve dersleri yÃ¼kler
 */
async function dersEkleModalAc() {
    if (dersEkleModal) {
        dersEkleModal.show();
        await dersleriYukle();
    }
}

// ============================================
// DERS Ä°ÅLEMLERÄ°
// ============================================

/**
 * KullanÄ±cÄ±nÄ±n derslerini backend'den Ã§eker ve listeler
 */
async function dersleriYukle() {
    try {
        showLoadingSpinner('dersListesi');
        
        const response = await fetch('/mgtest/GetDersler');
        
        if (!response.ok) {
            throw new Error('Dersler yÃ¼klenemedi');
        }
        
        const dersler = await response.json();
        
        let html = '';
        if (dersler.length === 0) {
            html = '<li class="list-group-item text-muted text-center">HenÃ¼z ders eklenmemiÅŸ</li>';
        } else {
            dersler.forEach(d => {
                html += `
                    <li class='list-group-item list-group-item-action d-flex justify-content-between align-items-center' 
                        data-id='${d.id}' 
                        onclick='dersSec(${d.id}, this)'
                        style='cursor:pointer'>
                        <span>${d.ders}</span>
                        <i class="bi bi-chevron-right"></i>
                    </li>
                `;
            });
        }
        
        document.getElementById('dersListesi').innerHTML = html;
        
        // SeÃ§ili dersi temizle
        seciliDersId = null;
        konulariTemizle();
        kazanimlariTemizle();
        
    } catch (error) {
        console.error('Ders yÃ¼kleme hatasÄ±:', error);
        showNotification('Dersler yÃ¼klenirken bir hata oluÅŸtu', 'error');
        document.getElementById('dersListesi').innerHTML = 
            '<li class="list-group-item text-danger">YÃ¼kleme hatasÄ±</li>';
    }
}

/**
 * Ders seÃ§ildiÄŸinde Ã§aÄŸrÄ±lÄ±r
 */
window.dersSec = function(id, element) {
    seciliDersId = id;
    
    // TÃ¼m derslerin active class'Ä±nÄ± kaldÄ±r
    document.querySelectorAll('#dersListesi .list-group-item').forEach(item => {
        item.classList.remove('active');
    });
    
    // SeÃ§ili dersi vurgula
    element.classList.add('active');
    
    // Ä°lgili konularÄ± yÃ¼kle
    konulariYukle();
}

/**
 * Yeni ders ekler
 */
async function dersEkle() {
    const dersAdiInput = document.getElementById('dersAdiInput');
    const dersAdi = dersAdiInput.value.trim();
    
    if (!dersAdi) {
        showNotification('Ders adÄ± boÅŸ olamaz!', 'warning');
        return;
    }
    
    try {
        const response = await fetch('/mgtest/AddDers', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `dersAdi=${encodeURIComponent(dersAdi)}`
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('Ders eklendi', 'success');
            dersAdiInput.value = '';
            
            // Dersleri tekrar yÃ¼kle
            await dersleriYukle();
            
            // Yeni eklenen dersi otomatik seÃ§
            if (result.ders && result.ders.id) {
                setTimeout(() => {
                    const newDersElement = document.querySelector(`#dersListesi .list-group-item[data-id='${result.ders.id}']`);
                    if (newDersElement) {
                        dersSec(result.ders.id, newDersElement);
                    }
                }, 100);
            }
        } else {
            showNotification(result.message || 'Ders eklenemedi', 'error');
        }
    } catch (error) {
        console.error('Ders ekleme hatasÄ±:', error);
        showNotification('Ders eklenirken bir hata oluÅŸtu', 'error');
    }
}

/**
 * SeÃ§ili dersi siler
 */
async function dersSil() {
    if (!seciliDersId) {
        showNotification('LÃ¼tfen silinecek bir ders seÃ§in', 'warning');
        return;
    }
    
    if (!confirm('Bu ders ve altÄ±ndaki tÃ¼m konular/kazanÄ±mlar silinecek. Emin misiniz?')) {
        return;
    }
    
    try {
        const response = await fetch('/mgtest/DeleteDers', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `dersId=${seciliDersId}`
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('Ders silindi', 'success');
            await dersleriYukle();
        } else {
            showNotification(result.message || 'Ders silinemedi', 'error');
        }
    } catch (error) {
        console.error('Ders silme hatasÄ±:', error);
        showNotification('Ders silinirken bir hata oluÅŸtu', 'error');
    }
}

// ============================================
// KONU Ä°ÅLEMLERÄ°
// ============================================

/**
 * SeÃ§ili derse ait konularÄ± yÃ¼kler
 */
async function konulariYukle() {
    if (!seciliDersId) {
        konulariTemizle();
        return;
    }
    
    try {
        showLoadingSpinner('konuListesi');
        
        const response = await fetch(`/mgtest/GetKonular?dersId=${seciliDersId}`);
        const konular = await response.json();
        
        let html = '';
        if (konular.length === 0) {
            html = '<li class="list-group-item text-muted text-center">HenÃ¼z konu eklenmemiÅŸ</li>';
        } else {
            konular.forEach(k => {
                html += `
                    <li class='list-group-item list-group-item-action d-flex justify-content-between align-items-center' 
                        data-id='${k.id}' 
                        onclick='konuSec(${k.id}, this)'
                        style='cursor:pointer'>
                        <span>${k.konu}</span>
                        <i class="bi bi-chevron-right"></i>
                    </li>
                `;
            });
        }
        
        document.getElementById('konuListesi').innerHTML = html;
        seciliKonuId = null;
        kazanimlariTemizle();
        
    } catch (error) {
        console.error('Konu yÃ¼kleme hatasÄ±:', error);
        showNotification('Konular yÃ¼klenirken bir hata oluÅŸtu', 'error');
    }
}

/**
 * Konu listesini temizler
 */
function konulariTemizle() {
    document.getElementById('konuListesi').innerHTML = 
        '<li class="list-group-item text-muted text-center">Ã–nce bir ders seÃ§in</li>';
    seciliKonuId = null;
    kazanimlariTemizle();
}

/**
 * Konu seÃ§ildiÄŸinde Ã§aÄŸrÄ±lÄ±r
 */
window.konuSec = function(id, element) {
    seciliKonuId = id;
    
    document.querySelectorAll('#konuListesi .list-group-item').forEach(item => {
        item.classList.remove('active');
    });
    
    element.classList.add('active');
    kazanimlariYukle();
}

/**
 * Yeni konu ekler
 */
async function konuEkle() {
    if (!seciliDersId) {
        showNotification('Ã–nce bir ders seÃ§in!', 'warning');
        return;
    }
    
    const konuAdiInput = document.getElementById('konuAdiInput');
    const konuAdi = konuAdiInput.value.trim();
    
    if (!konuAdi) {
        showNotification('Konu adÄ± boÅŸ olamaz!', 'warning');
        return;
    }
    
    try {
        const response = await fetch('/mgtest/AddKonu', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `dersId=${seciliDersId}&konuAdi=${encodeURIComponent(konuAdi)}`
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('Konu eklendi', 'success');
            konuAdiInput.value = '';
            await konulariYukle();
            
            if (result.konu && result.konu.id) {
                setTimeout(() => {
                    const newKonuElement = document.querySelector(`#konuListesi .list-group-item[data-id='${result.konu.id}']`);
                    if (newKonuElement) {
                        konuSec(result.konu.id, newKonuElement);
                    }
                }, 100);
            }
        } else {
            showNotification(result.message || 'Konu eklenemedi', 'error');
        }
    } catch (error) {
        console.error('Konu ekleme hatasÄ±:', error);
        showNotification('Konu eklenirken bir hata oluÅŸtu', 'error');
    }
}

/**
 * SeÃ§ili konuyu siler
 */
async function konuSil() {
    if (!seciliKonuId) {
        showNotification('LÃ¼tfen silinecek bir konu seÃ§in', 'warning');
        return;
    }
    
    if (!confirm('Bu konu ve altÄ±ndaki tÃ¼m kazanÄ±mlar silinecek. Emin misiniz?')) {
        return;
    }
    
    try {
        const response = await fetch('/mgtest/DeleteKonu', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `konuId=${seciliKonuId}`
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('Konu silindi', 'success');
            await konulariYukle();
        } else {
            showNotification(result.message || 'Konu silinemedi', 'error');
        }
    } catch (error) {
        console.error('Konu silme hatasÄ±:', error);
        showNotification('Konu silinirken bir hata oluÅŸtu', 'error');
    }
}

// ============================================
// KAZANIM Ä°ÅLEMLERÄ°
// ============================================

/**
 * SeÃ§ili konuya ait kazanÄ±mlarÄ± yÃ¼kler
 */
async function kazanimlariYukle() {
    if (!seciliKonuId) {
        kazanimlariTemizle();
        return;
    }
    
    try {
        showLoadingSpinner('kazanimListesi');
        
        const response = await fetch(`/mgtest/GetKazanims?konuId=${seciliKonuId}`);
        const kazanimlar = await response.json();
        
        let html = '';
        if (kazanimlar.length === 0) {
            html = '<li class="list-group-item text-muted text-center">HenÃ¼z kazanÄ±m eklenmemiÅŸ</li>';
        } else {
            kazanimlar.forEach(kz => {
                html += `
                    <li class='list-group-item list-group-item-action d-flex justify-content-between align-items-center' 
                        data-id='${kz.id}' 
                        onclick='kazanimSec(${kz.id}, this)'
                        style='cursor:pointer'>
                        <span>${kz.kazanim}</span>
                        <i class="bi bi-check-circle"></i>
                    </li>
                `;
            });
        }
        
        document.getElementById('kazanimListesi').innerHTML = html;
        seciliKazanimId = null;
        
    } catch (error) {
        console.error('KazanÄ±m yÃ¼kleme hatasÄ±:', error);
        showNotification('KazanÄ±mlar yÃ¼klenirken bir hata oluÅŸtu', 'error');
    }
}

/**
 * KazanÄ±m listesini temizler
 */
function kazanimlariTemizle() {
    document.getElementById('kazanimListesi').innerHTML = 
        '<li class="list-group-item text-muted text-center">Ã–nce bir konu seÃ§in</li>';
    seciliKazanimId = null;
}

/**
 * KazanÄ±m seÃ§ildiÄŸinde Ã§aÄŸrÄ±lÄ±r
 */
window.kazanimSec = function(id, element) {
    seciliKazanimId = id;
    
    document.querySelectorAll('#kazanimListesi .list-group-item').forEach(item => {
        item.classList.remove('active');
    });
    
    element.classList.add('active');
}

/**
 * Yeni kazanÄ±m ekler
 */
async function kazanimEkle() {
    if (!seciliKonuId) {
        showNotification('Ã–nce bir konu seÃ§in!', 'warning');
        return;
    }
    
    const kazanimAdiInput = document.getElementById('kazanimAdiInput');
    const kazanimAdi = kazanimAdiInput.value.trim();
    
    if (!kazanimAdi) {
        showNotification('KazanÄ±m adÄ± boÅŸ olamaz!', 'warning');
        return;
    }
    
    try {
        const response = await fetch('/mgtest/AddKazanim', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `konuId=${seciliKonuId}&kazanimAdi=${encodeURIComponent(kazanimAdi)}`
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('KazanÄ±m eklendi', 'success');
            kazanimAdiInput.value = '';
            await kazanimlariYukle();
            
            if (result.kazanim && result.kazanim.id) {
                setTimeout(() => {
                    const newKazanimElement = document.querySelector(`#kazanimListesi .list-group-item[data-id='${result.kazanim.id}']`);
                    if (newKazanimElement) {
                        kazanimSec(result.kazanim.id, newKazanimElement);
                    }
                }, 100);
            }
        } else {
            showNotification(result.message || 'KazanÄ±m eklenemedi', 'error');
        }
    } catch (error) {
        console.error('KazanÄ±m ekleme hatasÄ±:', error);
        showNotification('KazanÄ±m eklenirken bir hata oluÅŸtu', 'error');
    }
}

/**
 * SeÃ§ili kazanÄ±mÄ± siler
 */
async function kazanimSil() {
    if (!seciliKazanimId) {
        showNotification('LÃ¼tfen silinecek bir kazanÄ±m seÃ§in', 'warning');
        return;
    }
    
    if (!confirm('Bu kazanÄ±m silinecek. Emin misiniz?')) {
        return;
    }
    
    try {
        const response = await fetch('/mgtest/DeleteKazanim', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `kazanimId=${seciliKazanimId}`
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('KazanÄ±m silindi', 'success');
            await kazanimlariYukle();
        } else {
            showNotification(result.message || 'KazanÄ±m silinemedi', 'error');
        }
    } catch (error) {
        console.error('KazanÄ±m silme hatasÄ±:', error);
        showNotification('KazanÄ±m silinirken bir hata oluÅŸtu', 'error');
    }
}

// ============================================
// YARDIMCI FONKSÄ°YONLAR
// ============================================

/**
 * YÃ¼kleme spinner'Ä± gÃ¶sterir
 */
function showLoadingSpinner(elementId) {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `
            <li class="list-group-item text-center">
                <div class="spinner-border spinner-border-sm text-primary" role="status">
                    <span class="visually-hidden">YÃ¼kleniyor...</span>
                </div>
                YÃ¼kleniyor...
            </li>
        `;
    }
}

// showNotification fonksiyonu ana dosyada (soru-bankasi.js) tanÄ±mlÄ±
// EÄŸer bu dosya baÄŸÄ±msÄ±z kullanÄ±lacaksa, aÅŸaÄŸÄ±daki fonksiyonu ekleyin:

/*
function showNotification(message, type = 'info') {
    const colors = {
        success: 'alert-success',
        error: 'alert-danger',
        warning: 'alert-warning',
        info: 'alert-info'
    };
    
    const notification = document.createElement('div');
    notification.className = `alert ${colors[type]} alert-dismissible fade show position-fixed top-0 end-0 m-3`;
    notification.style.zIndex = '9999';
    notification.style.minWidth = '300px';
    notification.innerHTML = `
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.remove();
    }, 3000);
}
// ============================================
// EXCEL Ä°ÅLEMLERÄ°
// ============================================

/**
 * Excel ÅŸablonunu indirir
 */
window.dersSablonIndir = function() {
    window.location.href = '/mgtest/DownloadDersSablon';
}

/**
 * Excel dosyasÄ±nÄ± yÃ¼kler
 */
window.dersExcelYukle = async function(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (!confirm(`${file.name} dosyasÄ±ndaki veriler yÃ¼klenecek. Devam edilsin mi?`)) {
        event.target.value = '';
        return;
    }

    const formData = new FormData();
    formData.append('file', file);

    try {
        // YÃ¼kleme gÃ¶stergesi
        const uploadBtn = document.querySelector('button[onclick*="dersExcelInput"]');
        const originalHtml = uploadBtn.innerHTML;
        uploadBtn.disabled = true;
        uploadBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> YÃ¼kleniyor...';

        const response = await fetch('/mgtest/UploadDersExcel', {
            method: 'POST',
            body: formData
        });

        const result = await response.json();

        if (result.success) {
            showNotification(result.message, 'success');
            // Listeyi yenile
            await dersleriYukle();
        } else {
            showNotification(result.message || 'YÃ¼kleme baÅŸarÄ±sÄ±z', 'error');
        }

        // Butonu eski haline getir
        uploadBtn.disabled = false;
        uploadBtn.innerHTML = originalHtml;
        event.target.value = '';

    } catch (error) {
        console.error('Excel yÃ¼kleme hatasÄ±:', error);
        showNotification('Excel yÃ¼klenirken bir hata oluÅŸtu', 'error');
        
        const uploadBtn = document.querySelector('button[onclick*="dersExcelInput"]');
        uploadBtn.disabled = false;
        uploadBtn.innerHTML = '<i class="bi bi-upload"></i> Excel\'den YÃ¼kle';
        event.target.value = '';
    }
}


