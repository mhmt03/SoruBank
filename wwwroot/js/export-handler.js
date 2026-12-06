/**
 * EXPORT İŞLEMLERİ MODÜLÜ
 * Gelişmiş PDF (A4 Çok Sütunlu Akıllı Yerleşim Motoru) ve Word (Sunucu OpenXML) çıktıları için servis köprüsü.
 */

let exportSettingsModalObj = null;

document.addEventListener('DOMContentLoaded', () => {
    const modalEl = document.getElementById('exportSettingsModal');
    if (modalEl) {
        exportSettingsModalObj = new bootstrap.Modal(modalEl);
    }

    // Boyut optimizasyonu tüm kitapçık sayılarında kullanılabilir
    const optContainer = document.getElementById('exportOptimizationContainer');
    if (optContainer) {
        optContainer.classList.remove('d-none');
    }
});

/**
 * Seçili soruları checkbox'lardan filtreleyerek döner
 */
function getSeciliSorular() {
    const checkboxes = document.querySelectorAll('.soru-sec:checked');
    const indices = Array.from(checkboxes).map(cb => parseInt(cb.getAttribute('data-index'), 10));
    const src = window.sorular || (typeof sorular !== 'undefined' ? sorular : (window.sepetSorular || (typeof sepetSorular !== 'undefined' ? sepetSorular : [])));
    return indices.map(idx => src[idx]).filter(s => s !== undefined);
}

/**
 * Dışa aktarma ayarları modalını açar
 * @param {string} format - Varsayılan format ('pdf' veya 'word')
 */
function exportModalAc(format = 'pdf') {
    if (!exportSettingsModalObj) {
        const modalEl = document.getElementById('exportSettingsModal');
        if (modalEl) exportSettingsModalObj = new bootstrap.Modal(modalEl);
    }

    const genelBaslik = document.getElementById('pdfBaslik')?.value || '';
    const genelAltBilgi = document.getElementById('pdfAltBilgi')?.value || '';

    const headerInput = document.getElementById('exportHeader');
    const footerInput = document.getElementById('exportFooter');
    if (headerInput && genelBaslik) headerInput.value = genelBaslik;
    if (footerInput && genelAltBilgi) footerInput.value = genelAltBilgi;

    if (format === 'pdf') {
        const pdfRadio = document.getElementById('formatPdf');
        if (pdfRadio) pdfRadio.checked = true;
    } else {
        const wordRadio = document.getElementById('formatWord');
        if (wordRadio) wordRadio.checked = true;
    }

    const seciliSayisi = getSeciliSorular().length;
    const sourceSelect = document.getElementById('exportSource');
    if (sourceSelect && sourceSelect.options.length > 1) {
        if (seciliSayisi > 0) {
            sourceSelect.value = 'secili';
            sourceSelect.options[1].text = `Sadece Seçilen Sorular (${seciliSayisi} Soru)`;
        } else {
            sourceSelect.value = 'tum';
            sourceSelect.options[1].text = `Sadece Seçilen Sorular (Seçim yok)`;
        }
    }

    if (exportSettingsModalObj) exportSettingsModalObj.show();
}

/**
 * Modal onaylandığında çalışan ana tetikleyici fonksiyon
 */
async function exportYap() {
    const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'pdf';
    const kaynak = document.getElementById('exportSource')?.value || 'tum';
    const sutunSayisi = parseInt(document.getElementById('exportColumns')?.value || '2', 10) || 2;
    const baslik = document.getElementById('exportHeader')?.value?.trim() || 'SINAV';
    const altBilgi = document.getElementById('exportFooter')?.value?.trim() || '';
    const anahtarli = document.getElementById('exportAnswerKey')?.checked ?? true;
    const detayliCevapAnahtari = document.getElementById('exportDetailKey')?.checked ?? false;
    const grupSayisi = parseInt(document.getElementById('exportGroupCount')?.value || '1', 10) || 1;
    const grupYapilsinMi = grupSayisi > 1;
    const optimizasyonOlsunMu = document.getElementById('exportOptimization')?.checked ?? false;
    const hizalama = document.getElementById('exportAlignment')?.value || 'left';
    const resimBoyutu = document.getElementById('exportImageWidth')?.value || 'optimize';
    const gosterOgrenciBilgi = document.getElementById('exportOgrenciBilgi')?.checked ?? true;
    const gosterSayfaNo = document.getElementById('exportSayfaNo')?.checked ?? true;
    const gosterUstAltBilgi = document.getElementById('exportUstAltBilgi')?.checked ?? true;
    const soruBoslukSatir = Math.max(0, Math.min(15, parseInt(document.getElementById('exportQuestionSpacing')?.value || '0', 10) || 0));

    let liste = [];
    if (kaynak === 'secili') {
        liste = getSeciliSorular();
        if (liste.length === 0) {
            alert('Lütfen listeden en az bir soru seçin veya "Tüm Sorular" seçeneğini kullanın.');
            return;
        }
    } else {
        liste = window.sorular || (typeof sorular !== 'undefined' ? sorular : (window.sepetSorular || (typeof sepetSorular !== 'undefined' ? sepetSorular : [])));
        if (liste.length === 0) {
            alert('Dışa aktarılacak hiç soru bulunamadı.');
            return;
        }
    }

    if (exportSettingsModalObj) exportSettingsModalObj.hide();

    function shuffleArray(array) {
        const arr = [...array];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    const harfler = ['A', 'B', 'C', 'D'];
    const commonOpts = {
        baslik,
        altBilgi,
        sutunSayisi,
        anahtarli,
        hizalama,
        resimBoyutu,
        detayliCevapAnahtari,
        optimizasyonOlsunMu,
        gosterOgrenciBilgi,
        gosterSayfaNo,
        gosterUstAltBilgi,
        soruBoslukSatir
    };

    if (grupYapilsinMi) {
        const pdfKitapciklar = [];
        for (let g = 0; g < grupSayisi; g++) {
            const grupLetter = harfler[g];
            const grupBaslik = `${baslik} - ${grupLetter} KİTAPÇIĞI`;
            const karistirilmisSorular = shuffleArray(liste);

            if (format === 'pdf') {
                pdfKitapciklar.push({ sorular: karistirilmisSorular, baslik: grupBaslik });
            } else {
                await wordSunucuOlustur(karistirilmisSorular, { ...commonOpts, baslik: grupBaslik }, grupLetter);
                if (g < grupSayisi - 1) {
                    await new Promise(resolve => setTimeout(resolve, 900));
                }
            }
        }

        if (format === 'pdf') {
            await pdfYazdir(pdfKitapciklar, commonOpts);
        }
    } else {
        if (format === 'pdf') {
            await pdfYazdir([{ sorular: liste, baslik }], commonOpts);
        } else {
            await wordSunucuOlustur(liste, commonOpts);
        }
    }
}

/**
 * HTML metnini güvenli hale getirir
 */
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * Bir kapsayıcı içindeki tüm resimlerin yüklenmesini bekler
 */
async function waitForImages(rootEl) {
    const imgs = Array.from(rootEl.querySelectorAll('img'));
    await Promise.all(imgs.map(img => {
        if (img.complete && img.naturalHeight > 0) {
            return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
        }
        return new Promise(resolve => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            setTimeout(done, 4000);
        });
    }));
}

/**
 * A4 Sayfa bazlı, gerçek 1/2/3 sütunlu ve akıllı boyut optimizasyonlu PDF üretici.
 * Her .pdf-export-page tam 210mm x 297mm boyutunda ölçülür ve sayfa sayfa jsPDF'e basılır.
 * Bu sayede:
 *  - Sayfa tepesinde boşluk kalmaz (scrollY kayması sıfırdır)
 *  - 2 ve 3 sütun CSS'i kaybolmaz
 *  - Sorular sayfa ortasından bölünmez
 */
async function pdfYazdir(kitapciklar, options) {
    const {
        baslik,
        altBilgi,
        sutunSayisi,
        anahtarli,
        hizalama,
        resimBoyutu,
        detayliCevapAnahtari,
        optimizasyonOlsunMu,
        gosterOgrenciBilgi,
        gosterSayfaNo,
        gosterUstAltBilgi,
        soruBoslukSatir = 0
    } = options;

    if (typeof showNotification === 'function') {
        showNotification('PDF sayfa ve sütun yerleşimi hesaplanıyor...', 'info');
    }

    // 1. Görünmez ama gerçek boyutlu ölçüm ve render sahnesi oluştur (A4 = 794px x 1123px @ 96dpi)
    const PAGE_W_PX = 794;
    const PAGE_H_PX = 1123;
    const PAD_TOP_PX = 28;    // ~7.4mm üst boşluk (tepede gereksiz boşluğu önler)
    const PAD_BOTTOM_PX = 28; // ~7.4mm alt boşluk
    const PAD_SIDE_PX = 32;   // ~8.5mm yan boşluk
    const COL_GAP_PX = sutunSayisi === 3 ? 16 : 22;
    const EXTRA_LINE_PX = 16;
    const Q_GAP_PX = (optimizasyonOlsunMu ? 10 : 14) + ((soruBoslukSatir || 0) * EXTRA_LINE_PX);

    const stage = document.createElement('div');
    stage.id = 'mgtest-pdf-stage';
    stage.style.cssText = `
        position: fixed;
        top: 0;
        left: -12000px;
        width: ${PAGE_W_PX}px;
        background: #ffffff;
        color: #111827;
        font-family: Arial, Helvetica, sans-serif;
        z-index: -9999;
        box-sizing: border-box;
    `;

    // Stil kurallarını doğrudan stage içine gömüyoruz ki html2canvas klonladığında asla kaybolmasın
    const styleEl = document.createElement('style');
    styleEl.textContent = `
        #mgtest-pdf-stage, #mgtest-pdf-stage * {
            box-sizing: border-box;
        }
        .pdf-export-page {
            width: ${PAGE_W_PX}px;
            height: ${PAGE_H_PX}px;
            padding: ${PAD_TOP_PX}px ${PAD_SIDE_PX}px ${PAD_BOTTOM_PX}px ${PAD_SIDE_PX}px;
            background: #ffffff;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            overflow: hidden;
            position: relative;
            page-break-after: always;
        }
        .pdf-exam-header {
            border-bottom: 1.5px solid #1f2937;
            padding-bottom: 5px;
            margin-bottom: 8px;
            text-align: center;
            flex-shrink: 0;
        }
        .pdf-exam-title {
            font-size: 13.5pt;
            font-weight: 700;
            margin: 0;
            color: #111827;
            letter-spacing: 0.2px;
            text-transform: uppercase;
            line-height: 1.2;
        }
        .pdf-exam-subtitle {
            font-size: 8.5pt;
            color: #4b5563;
            margin: 2px 0 0 0;
            line-height: 1.2;
        }
        .pdf-running-header {
            border-bottom: 1px solid #d1d5db;
            padding-bottom: 3px;
            margin-bottom: 8px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 8pt;
            color: #4b5563;
            flex-shrink: 0;
        }
        .pdf-student-box {
            border: 1px solid #374151;
            border-radius: 3px;
            padding: 4px 10px;
            margin-bottom: 8px;
            font-size: 8.5pt;
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: #f9fafb;
            flex-shrink: 0;
        }
        .pdf-student-box b {
            color: #111827;
        }
        .pdf-questions-row {
            flex: 1 1 auto;
            min-height: 0;
            width: 100%;
            display: flex;
            flex-direction: row;
            align-items: stretch;
            gap: ${COL_GAP_PX}px;
            overflow: hidden;
        }
        .pdf-questions-col {
            flex: 1 1 0;
            width: 0;
            min-width: 0;
            height: 100%;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
            position: relative;
        }
        .pdf-questions-col:not(:last-child)::after {
            content: "";
            position: absolute;
            top: 0;
            bottom: 0;
            right: -${Math.round(COL_GAP_PX / 2)}px;
            width: 1px;
            background: #d1d5db;
        }
        .pdf-question-block {
            width: 100%;
            margin-bottom: ${Q_GAP_PX}px;
            padding-bottom: 6px;
            border-bottom: 1px dashed #e5e7eb;
            text-align: ${hizalama === 'center' ? 'center' : 'left'};
            break-inside: avoid;
            page-break-inside: avoid;
        }
        .pdf-question-block:last-child {
            margin-bottom: 0;
            border-bottom: none;
        }
        .pdf-q-header {
            display: flex;
            align-items: flex-start;
            gap: 4px;
            margin-bottom: 4px;
            justify-content: ${hizalama === 'center' ? 'center' : 'flex-start'};
        }
        .pdf-q-num {
            font-weight: 700;
            font-size: 10pt;
            color: #111827;
            line-height: 1.35;
            flex-shrink: 0;
        }
        .pdf-q-text {
            font-size: 9.5pt;
            line-height: 1.35;
            color: #111827;
            text-align: ${hizalama === 'justify' ? 'justify' : (hizalama === 'center' ? 'center' : 'left')};
            word-break: break-word;
        }
        .pdf-q-img-wrap {
            width: 100%;
            text-align: ${hizalama === 'center' ? 'center' : 'left'};
            margin: 2px 0;
            line-height: 0;
        }
        .pdf-q-img {
            display: inline-block;
            border-radius: 2px;
            object-fit: contain;
            ${resimBoyutu === 'fit'
                ? 'width: 100%; max-width: 100%; height: auto;'
                : (resimBoyutu === 'original'
                    ? 'max-width: 100%; height: auto;'
                    : 'max-width: 100%; max-height: 250px; width: auto; height: auto;')}
        }
        .pdf-choices {
            margin-top: 4px;
            padding-left: 10px;
            text-align: left;
            display: ${hizalama === 'center' ? 'inline-block' : 'block'};
        }
        .pdf-choice-item {
            display: flex;
            align-items: flex-start;
            gap: 4px;
            margin-bottom: 2px;
            font-size: 9pt;
            line-height: 1.3;
        }
        .pdf-choice-letter {
            font-weight: 700;
            min-width: 15px;
        }
        .pdf-page-footer {
            border-top: 1px solid #d1d5db;
            padding-top: 4px;
            margin-top: 6px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 8pt;
            color: #6b7280;
            flex-shrink: 0;
        }
        .pdf-answer-grid {
            display: grid;
            grid-template-columns: repeat(10, 1fr);
            gap: 6px;
            margin-top: 10px;
        }
        .pdf-answer-cell {
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            padding: 5px 2px;
            text-align: center;
            background: #f8fafc;
        }
        .pdf-answer-cell .num {
            display: block;
            font-size: 7.5pt;
            color: #64748b;
        }
        .pdf-answer-cell .ans {
            font-weight: 700;
            font-size: 10.5pt;
            color: #0f172a;
        }
    `;
    stage.appendChild(styleEl);

    const poolEl = document.createElement('div');
    const usableWidthPx = PAGE_W_PX - PAD_SIDE_PX * 2;
    const colWidthPx = Math.floor((usableWidthPx - (sutunSayisi - 1) * COL_GAP_PX) / sutunSayisi);
    poolEl.style.cssText = `width: ${colWidthPx}px; position: absolute; top: 0; left: -5000px; visibility: hidden;`;
    stage.appendChild(poolEl);

    const pagesHolder = document.createElement('div');
    stage.appendChild(pagesHolder);
    document.body.appendChild(stage);

    function createPageDom(bookletTitle, pageNumInBooklet) {
        const page = document.createElement('div');
        page.className = 'pdf-export-page';

        if (pageNumInBooklet === 1) {
            if (gosterUstAltBilgi) {
                const hdr = document.createElement('div');
                hdr.className = 'pdf-exam-header';
                hdr.innerHTML = `
                    <h1 class="pdf-exam-title">${escapeHtml(bookletTitle)}</h1>
                    ${altBilgi ? `<p class="pdf-exam-subtitle">${escapeHtml(altBilgi)}</p>` : ''}
                `;
                page.appendChild(hdr);
            }
            if (gosterOgrenciBilgi) {
                const stu = document.createElement('div');
                stu.className = 'pdf-student-box';
                stu.innerHTML = `
                    <div><b>Adı Soyadı:</b> ___________________________</div>
                    <div><b>Sınıf / Şube:</b> ____________</div>
                    <div><b>No:</b> __________</div>
                `;
                page.appendChild(stu);
            }
        } else if (gosterUstAltBilgi) {
            const runHdr = document.createElement('div');
            runHdr.className = 'pdf-running-header';
            runHdr.innerHTML = `
                <span>${escapeHtml(bookletTitle)}</span>
                <span>${altBilgi ? escapeHtml(altBilgi) : ''}</span>
            `;
            page.appendChild(runHdr);
        }

        const row = document.createElement('div');
        row.className = 'pdf-questions-row';
        for (let c = 0; c < sutunSayisi; c++) {
            const col = document.createElement('div');
            col.className = 'pdf-questions-col';
            row.appendChild(col);
        }
        page.appendChild(row);

        if (gosterSayfaNo || (gosterUstAltBilgi && altBilgi)) {
            const ftr = document.createElement('div');
            ftr.className = 'pdf-page-footer';
            ftr.innerHTML = `
                <span>${gosterUstAltBilgi && altBilgi ? escapeHtml(altBilgi) : ''}</span>
                <span class="pdf-page-no-label">${gosterSayfaNo ? `Sayfa ${pageNumInBooklet}` : ''}</span>
            `;
            page.appendChild(ftr);
        }

        return page;
    }

    function buildQuestionElement(s) {
        const block = document.createElement('div');
        block.className = 'pdf-question-block';

        const hasSeparateText = s.soruMetniAyriMi && s.soruMetni && s.soruMetni.trim().length > 0;
        const hdr = document.createElement('div');
        hdr.className = 'pdf-q-header';
        hdr.innerHTML = `
            <span class="pdf-q-num"></span>
            ${hasSeparateText ? `<div class="pdf-q-text">${s.soruMetni}</div>` : ''}
        `;
        block.appendChild(hdr);

        if (s.soruResmi) {
            const imgWrap = document.createElement('div');
            imgWrap.className = 'pdf-q-img-wrap';
            const img = document.createElement('img');
            img.className = 'pdf-q-img';
            img.src = s.soruResmi;
            imgWrap.appendChild(img);
            block.appendChild(imgWrap);
        }

        if (s.sikkarAyriMi) {
            const choicesHtml = ['A', 'B', 'C', 'D', 'E'].map(h => {
                const val = s.siklar ? s.siklar[h] : (s[`${h.toLowerCase()}SikkiMetni`] || '');
                if (!val) return '';
                return `
                    <div class="pdf-choice-item">
                        <span class="pdf-choice-letter">${h})</span>
                        <span>${val}</span>
                    </div>
                `;
            }).join('');
            if (choicesHtml.trim()) {
                const ch = document.createElement('div');
                ch.className = 'pdf-choices';
                ch.innerHTML = choicesHtml;
                block.appendChild(ch);
            }
        }

        return block;
    }

    try {
        for (let bIdx = 0; bIdx < kitapciklar.length; bIdx++) {
            const kitapcik = kitapciklar[bIdx];
            poolEl.innerHTML = '';

            const items = kitapcik.sorular.map((s, idx) => {
                const el = buildQuestionElement(s);
                poolEl.appendChild(el);
                return { el, soru: s, origIdx: idx, height: 0 };
            });

            // Tüm soru görsellerinin gerçek boyutlarıyla yüklenmesini bekle
            await waitForImages(poolEl);

            // İlk sayfayı oluşturup sütun yüksekliğini gerçek DOM'dan ölç
            let pageNum = 1;
            let currentPage = createPageDom(kitapcik.baslik, pageNum);
            pagesHolder.appendChild(currentPage);
            let currentCols = Array.from(currentPage.querySelectorAll('.pdf-questions-col'));
            let colMaxH = currentCols[0].clientHeight;

            // Sütun yüksekliğinden bile uzun olan tekil soruları otomatik sığdır
            items.forEach(item => {
                let h = item.el.offsetHeight;
                if (h > colMaxH - 6) {
                    const img = item.el.querySelector('.pdf-q-img');
                    if (img) {
                        const nonImgH = h - img.offsetHeight;
                        const targetImgH = Math.max(80, colMaxH - nonImgH - 12);
                        img.style.maxHeight = `${targetImgH}px`;
                        img.style.width = 'auto';
                    }
                }
                item.height = item.el.offsetHeight;
            });

            const placedOrder = [];
            let colIdx = 0;
            let usedH = 0;

            if (optimizasyonOlsunMu) {
                // Akıllı Sütun Paketleme (Best-Fit + Esnek Görsel Ölçekleme)
                const remaining = [...items];

                while (remaining.length > 0) {
                    colMaxH = currentCols[colIdx].clientHeight;
                    const availH = colMaxH - usedH - (usedH > 0 ? Q_GAP_PX : 0);

                    let chosenIdx = -1;

                    if (usedH === 0) {
                        // Boş sütuna en iyi oturan (veya sıradaki) soruyu seç
                        chosenIdx = 0;
                        if (remaining[0].height > colMaxH) {
                            const img = remaining[0].el.querySelector('.pdf-q-img');
                            if (img) {
                                img.style.maxHeight = `${Math.max(80, colMaxH - 40)}px`;
                                remaining[0].height = remaining[0].el.offsetHeight;
                            }
                        }
                    } else {
                        // 1. Doğrudan sığanlar içinde boşluğu en iyi dolduranı (Best-Fit) bul
                        let bestDiff = Infinity;
                        remaining.forEach((cand, idx) => {
                            if (cand.height <= availH) {
                                const diff = availH - cand.height;
                                if (diff < bestDiff) {
                                    bestDiff = diff;
                                    chosenIdx = idx;
                                }
                            }
                        });

                        // 2. Doğrudan sığan yoksa ama sütunda anlamlı boşluk varsa (%22'ye kadar görsel küçülterek sığdır)
                        if (chosenIdx === -1 && availH >= 115) {
                            let bestScaleIdx = -1;
                            let smallestOverflow = Infinity;
                            remaining.forEach((cand, idx) => {
                                const img = cand.el.querySelector('.pdf-q-img');
                                if (img && cand.height > availH && cand.height <= availH * 1.25) {
                                    const overflow = cand.height - availH;
                                    if (overflow < smallestOverflow) {
                                        smallestOverflow = overflow;
                                        bestScaleIdx = idx;
                                    }
                                }
                            });

                            if (bestScaleIdx !== -1) {
                                const cand = remaining[bestScaleIdx];
                                const img = cand.el.querySelector('.pdf-q-img');
                                const nonImgH = cand.height - img.offsetHeight;
                                const newImgH = Math.max(75, availH - nonImgH - 6);
                                img.style.maxHeight = `${newImgH}px`;
                                img.style.width = 'auto';
                                cand.height = cand.el.offsetHeight;
                                if (cand.height <= availH + 2) {
                                    chosenIdx = bestScaleIdx;
                                }
                            }
                        }
                    }

                    if (chosenIdx !== -1) {
                        const picked = remaining.splice(chosenIdx, 1)[0];
                        currentCols[colIdx].appendChild(picked.el);
                        const actualH = picked.el.offsetHeight;
                        usedH += (usedH > 0 ? Q_GAP_PX : 0) + actualH;
                        placedOrder.push(picked);
                    } else {
                        // Bu sütun doldu, sonraki sütuna / sayfaya geç
                        colIdx++;
                        usedH = 0;
                        if (colIdx >= sutunSayisi) {
                            pageNum++;
                            currentPage = createPageDom(kitapcik.baslik, pageNum);
                            pagesHolder.appendChild(currentPage);
                            currentCols = Array.from(currentPage.querySelectorAll('.pdf-questions-col'));
                            colIdx = 0;
                        }
                    }
                }
            } else {
                // Sıralı Yerleşim (Sütun taşmasını gerçek yüksekliğe göre kontrol eder)
                for (let i = 0; i < items.length; i++) {
                    const item = items[i];
                    colMaxH = currentCols[colIdx].clientHeight;
                    const neededH = (usedH > 0 ? Q_GAP_PX : 0) + item.height;

                    if (usedH > 0 && usedH + neededH > colMaxH) {
                        colIdx++;
                        usedH = 0;
                        if (colIdx >= sutunSayisi) {
                            pageNum++;
                            currentPage = createPageDom(kitapcik.baslik, pageNum);
                            pagesHolder.appendChild(currentPage);
                            currentCols = Array.from(currentPage.querySelectorAll('.pdf-questions-col'));
                            colIdx = 0;
                            colMaxH = currentCols[0].clientHeight;
                        }
                    }

                    if (item.height > colMaxH) {
                        const img = item.el.querySelector('.pdf-q-img');
                        if (img) {
                            img.style.maxHeight = `${Math.max(80, colMaxH - 40)}px`;
                        }
                    }

                    currentCols[colIdx].appendChild(item.el);
                    usedH += (usedH > 0 ? Q_GAP_PX : 0) + item.el.offsetHeight;
                    placedOrder.push(item);
                }
            }

            // Yerleşim sırasına göre soru numaralarını 1..N olarak yaz
            placedOrder.forEach((item, idx) => {
                const numEl = item.el.querySelector('.pdf-q-num');
                if (numEl) numEl.textContent = `${idx + 1}.`;
            });

            // Sütun içi dengeli dağılım: ek satır boşluğu istenmediyse 2+ soru olan sütunlarda dikey boşluğu dengeli paylaştır
            if (!soruBoslukSatir) {
                const allColsInBooklet = Array.from(pagesHolder.querySelectorAll('.pdf-questions-col'));
                allColsInBooklet.forEach(col => {
                    const children = col.querySelectorAll('.pdf-question-block');
                    if (children.length >= 2) {
                        let sumH = 0;
                        children.forEach(ch => { sumH += ch.offsetHeight; });
                        if (sumH >= col.clientHeight * 0.55) {
                            col.style.justifyContent = 'space-between';
                            children.forEach(ch => { ch.style.marginBottom = '0'; });
                        }
                    }
                });
            }

            // Cevap Anahtarı Sayfası (placedOrder sırasına göre!)
            if (anahtarli && placedOrder.length > 0) {
                pageNum++;
                const ansPage = document.createElement('div');
                ansPage.className = 'pdf-export-page';

                let ansBodyHtml = '';
                if (detayliCevapAnahtari) {
                    const rows = placedOrder.map((item, idx) => {
                        const s = item.soru;
                        const dogru = s.dogruSik || s.dogruCevapSikki || 'A';
                        const ders = s.dersAdi || s.ders || '';
                        const konu = s.konuAdi || s.konu || '';
                        const kaz = s.kazanimAdi || s.kazanim || '';
                        const meta = [
                            ders ? `Ders: ${escapeHtml(ders)}` : '',
                            konu ? `Konu: ${escapeHtml(konu)}` : '',
                            kaz ? `Kazanım: ${escapeHtml(kaz)}` : ''
                        ].filter(Boolean).join(' | ');
                        return `
                            <div style="display:flex; justify-content:space-between; padding:4px 8px; border-bottom:1px dashed #e2e8f0; font-size:9pt;">
                                <span><b>${idx + 1}. ${escapeHtml(dogru)}</b></span>
                                <span style="color:#475569;">${meta}</span>
                            </div>
                        `;
                    }).join('');
                    ansBodyHtml = `<div style="flex:1; overflow:hidden; margin-top:8px;">${rows}</div>`;
                } else {
                    const cells = placedOrder.map((item, idx) => {
                        const dogru = item.soru.dogruSik || item.soru.dogruCevapSikki || 'A';
                        return `
                            <div class="pdf-answer-cell">
                                <span class="num">${idx + 1}</span>
                                <span class="ans">${escapeHtml(dogru)}</span>
                            </div>
                        `;
                    }).join('');
                    ansBodyHtml = `<div style="flex:1;"><div class="pdf-answer-grid">${cells}</div></div>`;
                }

                ansPage.innerHTML = `
                    <div class="pdf-exam-header">
                        <h1 class="pdf-exam-title">${escapeHtml(kitapcik.baslik)}</h1>
                        <p class="pdf-exam-subtitle">CEVAP ANAHTARI</p>
                    </div>
                    ${ansBodyHtml}
                    <div class="pdf-page-footer">
                        <span>${altBilgi ? escapeHtml(altBilgi) : ''}</span>
                        <span>${gosterSayfaNo ? `Sayfa ${pageNum}` : ''}</span>
                    </div>
                `;
                pagesHolder.appendChild(ansPage);
            }
        }

        poolEl.remove();

        if (typeof showNotification === 'function') {
            showNotification('PDF sayfaları yüksek çözünürlükte işleniyor...', 'info');
        }

        const pageElements = Array.from(pagesHolder.querySelectorAll('.pdf-export-page'));
        pageElements.forEach((el, idx) => el.setAttribute('data-pdf-page', String(idx)));

        const JsPdfCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
        const html2canvasFn = window.html2canvas;

        if (!JsPdfCtor || typeof html2canvasFn !== 'function') {
            throw new Error('PDF kütüphanesi (jsPDF / html2canvas) yüklenemedi.');
        }

        const pdf = new JsPdfCtor({ unit: 'mm', format: 'a4', orientation: 'portrait' });

        // Her sayfayı kendi izole (0, 0) koordinatında yakalayıp A4 (210x297mm) olarak ekle
        for (let p = 0; p < pageElements.length; p++) {
            const pageEl = pageElements[p];
            if (p > 0) {
                pdf.addPage('a4', 'portrait');
            }

            const canvas = await html2canvasFn(pageEl, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false,
                scrollX: 0,
                scrollY: 0,
                x: 0,
                y: 0,
                width: PAGE_W_PX,
                height: PAGE_H_PX,
                windowWidth: PAGE_W_PX,
                windowHeight: PAGE_H_PX,
                onclone: (clonedDoc) => {
                    const clonedStage = clonedDoc.getElementById('mgtest-pdf-stage');
                    if (clonedStage) {
                        clonedStage.style.position = 'fixed';
                        clonedStage.style.left = '0px';
                        clonedStage.style.top = '0px';
                        clonedStage.style.zIndex = '99999';
                    }
                    const clonedPages = clonedDoc.querySelectorAll('#mgtest-pdf-stage .pdf-export-page');
                    clonedPages.forEach(cp => {
                        if (cp.getAttribute('data-pdf-page') !== String(p)) {
                            cp.style.display = 'none';
                        }
                    });
                }
            });

            const imgData = canvas.toDataURL('image/jpeg', 0.96);
            pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
        }

        const safeFileName = `${baslik.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_')}_${sutunSayisi}Sutun_${new Date().getTime()}.pdf`;
        pdf.save(safeFileName);

        if (typeof showNotification === 'function') {
            showNotification('PDF başarıyla oluşturuldu ve indirildi!', 'success');
        }
    } catch (err) {
        console.error('PDF oluşturma hatası:', err);
        alert('PDF oluşturulurken bir hata oluştu: ' + (err.message || err));
    } finally {
        stage.remove();
    }
}

/**
 * Sunucuya soru listesini göndererek OpenXML üzerinden DOCX üretir ve indirir.
 */
async function wordSunucuOlustur(sorularListesi, options, grupSuffix = '') {
    if (typeof showNotification === 'function') {
        showNotification('Word belgesi hazırlanıyor...', 'info');
    }

    const mappedSorular = sorularListesi.map(s => ({
        id: parseInt(s.id, 10) || 0,
        soruMetni: s.soruMetni || '',
        soruResmi: s.soruResmi || null,
        soruMetniAyriMi: s.soruMetniAyriMi !== undefined ? s.soruMetniAyriMi : true,
        sikkarAyriMi: s.sikkarAyriMi !== undefined ? s.sikkarAyriMi : true,
        dogruCevapSikki: String(s.dogruSik || s.dogruCevapSikki || 'A').trim().substring(0, 1) || 'A',
        aSikkiMetni: s.siklar ? s.siklar.A : (s.aSikkiMetni || ''),
        bSikkiMetni: s.siklar ? s.siklar.B : (s.bSikkiMetni || ''),
        cSikkiMetni: s.siklar ? s.siklar.C : (s.cSikkiMetni || ''),
        dSikkiMetni: s.siklar ? s.siklar.D : (s.dSikkiMetni || ''),
        eSikkiMetni: s.siklar ? s.siklar.E : (s.eSikkiMetni || ''),
        aSikkiResmi: s.aSikkiResmi || null,
        bSikkiResmi: s.bSikkiResmi || null,
        cSikkiResmi: s.cSikkiResmi || null,
        dSikkiResmi: s.dSikkiResmi || null,
        eSikkiResmi: s.eSikkiResmi || null,
        zorlukSeviye: s.zorlukSeviye || 'orta',
        kaynak: s.kaynak || '',
        dersId: parseInt(s.dersId, 10) || 1,
        konuId: parseInt(s.konuId, 10) || 1,
        kazanimId: parseInt(s.kazanimId, 10) || 1,
        Ders: { DersAdi: s.dersAdi || s.ders || '' },
        Konu: { KonuAdi: s.konuAdi || s.konu || '' },
        Kazanim: { KazanimAdi: s.kazanimAdi || s.kazanim || '' }
    }));

    const payload = {
        Sorular: mappedSorular,
        Type: 'docx',
        SutunSayisi: options.sutunSayisi,
        Baslik: options.baslik,
        AltBilgi: options.altBilgi || '',
        AnahtarEkle: options.anahtarli,
        DetayliCevapAnahtari: options.detayliCevapAnahtari,
        GosterOgrenciBilgi: options.gosterOgrenciBilgi,
        GosterSayfaNo: options.gosterSayfaNo,
        GosterUstAltBilgi: options.gosterUstAltBilgi,
        Hizalama: options.hizalama || 'left',
        ResimBoyutu: options.resimBoyutu || 'optimize',
        OptimizasyonOlsunMu: !!options.optimizasyonOlsunMu,
        SoruBoslukSatir: options.soruBoslukSatir || 0
    };

    try {
        const response = await fetch('/mgtest/ExportCart', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errText = await response.text().catch(() => '');
            throw new Error(`Sunucu Hatası (${response.status}): ${errText || response.statusText}`);
        }

        const blob = await response.blob();
        const grupEki = grupSuffix ? `_Grup_${grupSuffix}` : '';
        const fileName = `Sinav_${options.sutunSayisi}Sutun${grupEki}_${new Date().getTime()}.docx`;

        if (typeof saveAs === 'function') {
            saveAs(blob, fileName);
        } else {
            const link = document.createElement('a');
            link.href = window.URL.createObjectURL(blob);
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }

        if (typeof showNotification === 'function') {
            showNotification('Word belgesi başarıyla indirildi!', 'success');
        }
    } catch (error) {
        console.error('Word Export Error:', error);
        alert('Word Belgesi Oluşturulamadı: ' + error.message);
    }
}

window.exportModalAc = exportModalAc;
window.exportYap = exportYap;
