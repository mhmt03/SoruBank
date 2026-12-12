(function () {
    const TURKISH_ALPHABET = ['A','B','C','Ç','D','E','F','G','Ğ','H','I','İ','J','K','L','M','N','O','Ö','P','R','S','Ş','T','U','Ü','V','Y','Z'];
    const DIGITS = ['0','1','2','3','4','5','6','7','8','9'];
    const BOOKLETS = ['A','B','C','D'];
    const OPTIONS = ['A','B','C','D','E'];

    let sablon = createPreset('quiz');
    let savedTemplates = [];
    let queuedImages = [];
    let lastScanResponse = null;

    function createDefaultAlanlar() {
        return [
            { key: 'ad', label: 'Ad', enabled: true, uzunluk: 10, tur: 'harf' },
            { key: 'soyad', label: 'Soyad', enabled: true, uzunluk: 10, tur: 'harf' },
            { key: 'numara', label: 'Öğrenci No', enabled: true, uzunluk: 6, tur: 'rakam' },
            { key: 'sinif', label: 'Sınıf', enabled: false, uzunluk: 2, tur: 'rakam' },
            { key: 'kitapcik', label: 'Kitapçık', enabled: true, uzunluk: 1, tur: 'kitapcik' }
        ];
    }

    function createPreset(preset) {
        const code = `OPT-${preset.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
        if (preset === 'tyt') {
            return {
                sablonKodu: code,
                ad: 'TYT Tam Optik (120 Soru)',
                preset: 'tyt',
                kagitBoyutu: 'A4',
                secenekSayisi: 5,
                baloncukBoyutu: 'kucuk',
                alanlar: createDefaultAlanlar(),
                bolumler: [
                    { ad: 'Türkçe', soruSayisi: 40 },
                    { ad: 'Sosyal', soruSayisi: 20 },
                    { ad: 'Matematik', soruSayisi: 40 },
                    { ad: 'Fen', soruSayisi: 20 }
                ]
            };
        }
        if (preset === 'ayt') {
            return {
                sablonKodu: code,
                ad: 'AYT Tam Optik (160 Soru)',
                preset: 'ayt',
                kagitBoyutu: 'A4',
                secenekSayisi: 5,
                baloncukBoyutu: 'kucuk',
                alanlar: createDefaultAlanlar(),
                bolumler: [
                    { ad: 'Edebiyat-Sos1', soruSayisi: 40 },
                    { ad: 'Sosyal-2', soruSayisi: 40 },
                    { ad: 'Matematik', soruSayisi: 40 },
                    { ad: 'Fen Bilimleri', soruSayisi: 40 }
                ]
            };
        }
        return {
            sablonKodu: code,
            ad: preset === 'quiz' ? 'Kısa Quiz (20 Soru)' : 'Özel Optik Form',
            preset: preset,
            kagitBoyutu: 'A4',
            secenekSayisi: 5,
            baloncukBoyutu: 'orta',
            alanlar: createDefaultAlanlar(),
            bolumler: [{ ad: 'Genel Test', soruSayisi: 20 }]
        };
    }

    function syncFormToState() {
        const adEl = document.getElementById('optikAd');
        const kagitEl = document.getElementById('optikKagit');
        const secEl = document.getElementById('optikSecenek');
        const balEl = document.getElementById('optikBaloncuk');
        if (adEl) sablon.ad = adEl.value.trim() || 'Optik Form';
        if (kagitEl) sablon.kagitBoyutu = kagitEl.value;
        if (secEl) sablon.secenekSayisi = parseInt(secEl.value, 10) || 5;
        if (balEl) sablon.baloncukBoyutu = balEl.value;
    }

    function renderDesigner() {
        document.getElementById('optikAd').value = sablon.ad;
        document.getElementById('optikKagit').value = sablon.kagitBoyutu;
        document.getElementById('optikSecenek').value = String(sablon.secenekSayisi);
        document.getElementById('optikBaloncuk').value = sablon.baloncukBoyutu;

        const alanContainer = document.getElementById('optikAlanlarContainer');
        alanContainer.innerHTML = sablon.alanlar.map((a, idx) => `
            <div class="list-group-item d-flex justify-content-between align-items-center py-2">
                <div class="form-check form-switch mb-0">
                    <input class="form-check-input" type="checkbox" ${a.enabled ? 'checked' : ''} onchange="window._optikToggleAlan(${idx}, this.checked)">
                    <label class="form-check-label fw-semibold">${a.label}</label>
                </div>
                ${a.enabled && a.key !== 'kitapcik' ? `
                <div class="input-group input-group-sm" style="width:120px;">
                    <button class="btn btn-outline-secondary" type="button" onclick="window._optikAlanLen(${idx}, -1)">-</button>
                    <input type="text" class="form-control text-center" value="${a.uzunluk} hane" readonly />
                    <button class="btn btn-outline-secondary" type="button" onclick="window._optikAlanLen(${idx}, 1)">+</button>
                </div>` : ''}
            </div>
        `).join('');

        const bolContainer = document.getElementById('optikBolumlerContainer');
        bolContainer.innerHTML = sablon.bolumler.map((b, idx) => `
            <div class="d-flex gap-2 align-items-center">
                <input type="text" class="form-control form-control-sm" value="${b.ad}" oninput="window._optikBolumAd(${idx}, this.value)" />
                <input type="number" class="form-control form-control-sm text-center" style="width:90px;" min="1" max="100" value="${b.soruSayisi}" oninput="window._optikBolumSoru(${idx}, this.value)" />
                ${sablon.bolumler.length > 1 ? `<button type="button" class="btn btn-sm btn-outline-danger" onclick="window._optikDelBolum(${idx})"><i class="bi bi-trash"></i></button>` : ''}
            </div>
        `).join('');

        const totalQ = sablon.bolumler.reduce((s, b) => s + (b.soruSayisi || 0), 0);
        document.getElementById('optikToplamSoruLbl').textContent = String(totalQ);
    }

    window._optikToggleAlan = (idx, checked) => { sablon.alanlar[idx].enabled = checked; renderDesigner(); };
    window._optikAlanLen = (idx, delta) => {
        sablon.alanlar[idx].uzunluk = Math.max(1, Math.min(20, sablon.alanlar[idx].uzunluk + delta));
        renderDesigner();
    };
    window._optikBolumAd = (idx, val) => { sablon.bolumler[idx].ad = val; };
    window._optikBolumSoru = (idx, val) => {
        sablon.bolumler[idx].soruSayisi = Math.max(1, Math.min(100, parseInt(val || '1', 10) || 1));
        const totalQ = sablon.bolumler.reduce((s, b) => s + (b.soruSayisi || 0), 0);
        document.getElementById('optikToplamSoruLbl').textContent = String(totalQ);
    };
    window._optikDelBolum = (idx) => { sablon.bolumler.splice(idx, 1); renderDesigner(); };

    window.optikAddBolum = () => {
        sablon.bolumler.push({ ad: `Bölüm ${sablon.bolumler.length + 1}`, soruSayisi: 20 });
        renderDesigner();
    };

    window.optikApplyPreset = (preset) => {
        sablon = createPreset(preset);
        renderDesigner();
    };

    async function loadSavedTemplates() {
        const uid = document.getElementById('optikKullaniciId')?.value || '';
        const listEl = document.getElementById('optikSavedList');
        try {
            const res = await fetch(`/api/optik/templates?kullaniciId=${encodeURIComponent(uid)}`);
            if (res.ok) {
                savedTemplates = await res.json();
            }
        } catch { savedTemplates = []; }

        if (!savedTemplates.length) {
            listEl.innerHTML = '<div class="text-muted py-3 text-center">Henüz kayıtlı şablon yok.</div>';
            return;
        }
        listEl.innerHTML = savedTemplates.map((t, idx) => {
            const qCount = (t.bolumler || []).reduce((s, b) => s + b.soruSayisi, 0);
            return `
            <div class="list-group-item d-flex justify-content-between align-items-center">
                <a href="javascript:void(0)" class="text-decoration-none text-dark flex-grow-1" onclick="window._optikSelectSaved(${idx})">
                    <div class="fw-bold">${t.ad}</div>
                    <small class="text-muted">${t.sablonKodu} • ${t.kagitBoyutu} • ${qCount} soru (${t.secenekSayisi} şık)</small>
                </a>
                <button type="button" class="btn btn-sm btn-outline-danger ms-2" onclick="window._optikDeleteSaved(${t.id})"><i class="bi bi-trash"></i></button>
            </div>`;
        }).join('');
    }

    window._optikSelectSaved = (idx) => {
        if (savedTemplates[idx]) {
            sablon = JSON.parse(JSON.stringify(savedTemplates[idx]));
            renderDesigner();
        }
    };

    window._optikDeleteSaved = async (id) => {
        if (!id || !confirm('Bu şablon silinsin mi?')) return;
        await fetch(`/api/optik/templates/${id}`, { method: 'DELETE' });
        await loadSavedTemplates();
    };

    window.optikSaveTemplate = async () => {
        syncFormToState();
        const uid = parseInt(document.getElementById('optikKullaniciId')?.value || '0', 10) || null;
        const res = await fetch('/api/optik/templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kullaniciId: uid, sablon })
        });
        if (!res.ok) {
            alert('Şablon kaydedilemedi.');
            return;
        }
        sablon = await res.json();
        await loadSavedTemplates();
        alert(`"${sablon.ad}" (${sablon.sablonKodu}) şablonu kaydedildi.`);
    };

    function computeLayout(s) {
        const bubbleRadius = s.baloncukBoyutu === 'kucuk' ? 0.0068 : (s.baloncukBoyutu === 'buyuk' ? 0.0095 : 0.0080);
        const alanColumns = [];
        const enabledFields = s.alanlar.filter(a => a.enabled && a.uzunluk > 0);
        const totalHeaderCols = enabledFields.reduce((sum, a) => sum + a.uzunluk, 0) + Math.max(0, enabledFields.length - 1);
        const headerLeft = 0.04, headerRight = 0.80;
        const colStep = totalHeaderCols > 0 ? Math.min(0.024, (headerRight - headerLeft) / Math.max(1, totalHeaderCols)) : 0.02;
        const headerTop = 0.115, headerBottom = 0.435;
        const rowStepHeader = (headerBottom - headerTop) / 29;

        let cursorCol = 0;
        for (const field of enabledFields) {
            const charset = field.tur === 'rakam' ? DIGITS : (field.tur === 'kitapcik' ? BOOKLETS : TURKISH_ALPHABET);
            for (let c = 0; c < field.uzunluk; c++) {
                const nx = headerLeft + (cursorCol + 0.5) * colStep;
                alanColumns.push({
                    fieldKey: field.key,
                    label: field.label,
                    bubbles: charset.map((ch, r) => ({
                        nx, ny: headerTop + (r + 0.5) * rowStepHeader,
                        nr: Math.min(bubbleRadius, colStep * 0.40), value: ch
                    }))
                });
                cursorCol++;
            }
            cursorCol++;
        }

        const soruRows = [];
        const bolumler = s.bolumler.filter(b => b.soruSayisi > 0);
        const totalQ = bolumler.reduce((sum, b) => sum + b.soruSayisi, 0);
        const numCols = totalQ <= 20 ? 2 : (totalQ <= 60 ? 3 : 4);
        const questionsPerCol = Math.max(10, Math.ceil(totalQ / numCols));
        const qAreaTop = 0.495, qAreaBottom = 0.955, qAreaLeft = 0.045, qAreaRight = 0.965;
        const qColWidth = (qAreaRight - qAreaLeft) / numCols;
        const qRowStep = (qAreaBottom - qAreaTop) / questionsPerCol;
        const optCount = Math.min(5, Math.max(4, s.secenekSayisi));
        const optStep = Math.min(0.025, (qColWidth * 0.68) / optCount);

        let globalQ = 0;
        bolumler.forEach((b, bIdx) => {
            for (let q = 1; q <= b.soruSayisi; q++) {
                const colIdx = Math.floor(globalQ / questionsPerCol);
                const rowInCol = globalQ % questionsPerCol;
                const colStartX = qAreaLeft + colIdx * qColWidth + qColWidth * 0.24;
                const ny = qAreaTop + (rowInCol + 0.5) * qRowStep;
                const bubbles = [];
                for (let o = 0; o < optCount; o++) {
                    bubbles.push({
                        nx: colStartX + (o + 0.5) * optStep,
                        ny,
                        nr: Math.min(bubbleRadius, Math.min(optStep * 0.38, qRowStep * 0.38)),
                        value: OPTIONS[o]
                    });
                }
                soruRows.push({ bolumIndex: bIdx, bolumAdi: b.ad, soruNo: q, bubbles });
                globalQ++;
            }
        });
        return { alanColumns, soruRows };
    }

    function buildCompactQrPayload(s) {
        const totalQ = s.bolumler.reduce((sum, b) => sum + b.soruSayisi, 0);
        const fieldsCode = s.alanlar.filter(a => a.enabled).map(a => `${a.key[0].toUpperCase()}${a.uzunluk}`).join(',');
        return `MGOPT|${s.sablonKodu}|${s.kagitBoyutu}|Q${totalQ}|O${s.secenekSayisi}|${fieldsCode}`;
    }

    function buildPrintableHtml(s) {
        const dims = s.kagitBoyutu === 'A5' ? { wMm: 148, hMm: 210, css: 'A5 portrait' }
            : (s.kagitBoyutu === 'A4_YARIM' ? { wMm: 210, hMm: 148, css: 'A5 landscape' } : { wMm: 210, hMm: 297, css: 'A4 portrait' });
        const vw = 1000, vh = Math.round((1000 * dims.hMm) / dims.wMm), fMargin = 40;
        const spanX = vw - 2 * fMargin, spanY = vh - 2 * fMargin;
        const toX = nx => (fMargin + nx * spanX).toFixed(1);
        const toY = ny => (fMargin + ny * spanY).toFixed(1);
        const toR = nr => Math.max(4, nr * spanX).toFixed(1);

        const layout = computeLayout(s);
        const qrPayload = buildCompactQrPayload(s);
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(qrPayload)}`;
        const parts = [];

        parts.push(`<rect x="${fMargin - 16}" y="${fMargin - 16}" width="32" height="32" fill="#000" />`);
        parts.push(`<rect x="${vw - fMargin - 12}" y="${fMargin - 12}" width="24" height="24" fill="#000" />`);
        parts.push(`<rect x="${fMargin - 12}" y="${vh - fMargin - 12}" width="24" height="24" fill="#000" />`);
        parts.push(`<rect x="${vw - fMargin - 12}" y="${vh - fMargin - 12}" width="24" height="24" fill="#000" />`);

        parts.push(`<text x="${toX(0.04)}" y="${toY(0.045)}" font-size="22" font-weight="bold" fill="#0f172a">${s.ad}</text>`);
        parts.push(`<text x="${toX(0.04)}" y="${toY(0.072)}" font-size="11" fill="#475569">Kod: ${s.sablonKodu} • Baloncukları siyah/kurşun kalemle doldurunuz.</text>`);

        const fieldGroups = new Map();
        for (const col of layout.alanColumns) {
            if (!fieldGroups.has(col.fieldKey)) fieldGroups.set(col.fieldKey, []);
            fieldGroups.get(col.fieldKey).push(col);
        }
        fieldGroups.forEach(cols => {
            const firstX = Number(toX(cols[0].bubbles[0].nx));
            const labelY = Number(toY(0.095));
            parts.push(`<text x="${firstX - 6}" y="${labelY}" font-size="11" font-weight="bold" fill="#1e293b">${cols[0].label}</text>`);
            for (const col of cols) {
                const cx = Number(toX(col.bubbles[0].nx));
                parts.push(`<rect x="${cx - 8}" y="${labelY + 4}" width="16" height="16" fill="none" stroke="#64748b" stroke-width="1" />`);
                for (const b of col.bubbles) {
                    const bx = toX(b.nx), by = toY(b.ny), br = toR(b.nr);
                    parts.push(`<circle cx="${bx}" cy="${by}" r="${br}" fill="#fff" stroke="#1e293b" stroke-width="1.1" />`);
                    parts.push(`<text x="${bx}" y="${(Number(by) + 3).toFixed(1)}" font-size="8.5" text-anchor="middle" fill="#334155">${b.value}</text>`);
                }
            }
        });

        parts.push(`<line x1="${toX(0.03)}" y1="${toY(0.46)}" x2="${toX(0.97)}" y2="${toY(0.46)}" stroke="#94a3b8" stroke-width="1.5" />`);

        let lastBolum = -1;
        for (const row of layout.soruRows) {
            const rx = Number(toX(row.bubbles[0].nx)), ry = Number(toY(row.bubbles[0].ny));
            if (row.bolumIndex !== lastBolum) {
                lastBolum = row.bolumIndex;
                parts.push(`<text x="${rx - 28}" y="${ry - 13}" font-size="10.5" font-weight="bold" fill="#1e3a8a">${row.bolumAdi}</text>`);
            }
            parts.push(`<text x="${rx - 14}" y="${ry + 3.5}" font-size="10" font-weight="bold" text-anchor="end" fill="#0f172a">${row.soruNo}.</text>`);
            for (const b of row.bubbles) {
                const bx = toX(b.nx), by = toY(b.ny), br = toR(b.nr);
                parts.push(`<circle cx="${bx}" cy="${by}" r="${br}" fill="#fff" stroke="#0f172a" stroke-width="1.2" />`);
                parts.push(`<text x="${bx}" y="${(Number(by) + 3).toFixed(1)}" font-size="9" text-anchor="middle" fill="#334155">${b.value}</text>`);
            }
        }

        return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8" /><title>${s.ad}</title>
        <style>@page{size:${dims.css};margin:0;}html,body{margin:0;padding:0;background:#fff;font-family:Arial,sans-serif;}
        .sheet{position:relative;width:${dims.wMm}mm;height:${dims.hMm}mm;margin:0 auto;overflow:hidden;background:#fff;}
        svg{width:100%;height:100%;display:block;}
        .qr-box{position:absolute;right:6%;top:8.5%;width:14%;text-align:center;border:1px solid #cbd5e1;border-radius:6px;padding:4px;background:#fff;}
        .qr-box img{width:100%;height:auto;display:block;}.qr-box span{font-size:7pt;color:#475569;word-break:break-all;display:block;margin-top:2px;}
        </style></head><body><div class="sheet"><svg viewBox="0 0 ${vw} ${vh}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>
        <div class="qr-box"><img src="${qrUrl}" alt="QR" /><span>${s.sablonKodu}</span></div></div></body></html>`;
    }

    function renderGeneratePanel() {
        syncFormToState();
        const totalQ = sablon.bolumler.reduce((s, b) => s + b.soruSayisi, 0);
        document.getElementById('genTitle').textContent = `${sablon.ad} (${sablon.sablonKodu})`;
        document.getElementById('genMeta').textContent = `Kağıt: ${sablon.kagitBoyutu} • ${totalQ} soru • ${sablon.secenekSayisi} şık`;
        document.getElementById('genQrInfo').textContent = `QR Kod Verisi: ${buildCompactQrPayload(sablon)}`;
        const html = buildPrintableHtml(sablon);
        document.getElementById('optikFormPreviewBox').innerHTML = `<iframe id="optikPrintFrame" style="width:100%;max-width:760px;height:680px;border:1px solid #cbd5e1;background:#fff;"></iframe>`;
        const frame = document.getElementById('optikPrintFrame');
        frame.contentWindow.document.open();
        frame.contentWindow.document.write(html);
        frame.contentWindow.document.close();
    }

    window.optikPrintForm = () => {
        const frame = document.getElementById('optikPrintFrame');
        if (frame?.contentWindow) {
            frame.contentWindow.focus();
            frame.contentWindow.print();
        }
    };

    window.optikDownloadHtml = () => {
        syncFormToState();
        const blob = new Blob([buildPrintableHtml(sablon)], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sablon.sablonKodu || 'optik_form'}.html`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    function handleFilesAdded(files) {
        Array.from(files || []).forEach(file => {
            if (!file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = () => {
                queuedImages.push({ fileName: file.name, base64Data: reader.result });
                const qInfo = document.getElementById('optikQueueInfo');
                qInfo.classList.remove('d-none');
                qInfo.classList.add('d-flex');
                document.getElementById('optikQueueCount').textContent = `${queuedImages.length} form seçildi`;
            };
            reader.readAsDataURL(file);
        });
    }

    window.optikClearQueue = () => {
        queuedImages = [];
        const qInfo = document.getElementById('optikQueueInfo');
        qInfo.classList.add('d-none');
        qInfo.classList.remove('d-flex');
    };

    window.optikRunScan = async () => {
        if (!queuedImages.length) { alert('Önce en az bir form seçin.'); return; }
        syncFormToState();
        const btn = document.getElementById('optikRunScanBtn');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Okunuyor...';
        try {
            const sep = document.getElementById('optikTxtSep').value || ';';
            const res = await fetch('/api/optik/scan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sablon, images: queuedImages, separator: sep })
            });
            lastScanResponse = await res.json();
            if (!res.ok) throw new Error(lastScanResponse.message || 'Okuma hatası');

            const container = document.getElementById('optikResultsContainer');
            container.innerHTML = lastScanResponse.results.map((r, i) => `
                <div class="border-bottom py-2 d-flex justify-content-between align-items-center gap-2">
                    <div>
                        <div class="fw-bold">${r.numara || 'No Yok'} — ${r.ad} ${r.soyad} ${r.kitapcik ? `(Kitapçık: ${r.kitapcik})` : ''}</div>
                        <div class="text-muted" style="font-size:11px;">${r.dosyaAdi} • Eğim: ${r.tahminiEgimDerece}° ${r.tersCevrildi ? '• Ters çevrildi' : ''}</div>
                        <div class="font-monospace text-primary" style="font-size:12px;word-break:break-all;">${r.tumCevaplar}</div>
                        ${r.uyarilar?.length ? `<div class="text-warning" style="font-size:11px;">${r.uyarilar.join(' ')}</div>` : ''}
                    </div>
                    ${r.onizlemeDataUrl ? `<button class="btn btn-sm btn-outline-primary" onclick="window._optikShowPreview(${i})"><i class="bi bi-eye"></i></button>` : ''}
                </div>
            `).join('');

            document.getElementById('optikTxtCard').classList.remove('d-none');
            window.optikRefreshTxtPreview();
        } catch (err) {
            alert(err.message || 'Okuma başarısız.');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="bi bi-upc-scan"></i> Formları Okut';
        }
    };

    window._optikShowPreview = (idx) => {
        const r = lastScanResponse?.results?.[idx];
        if (!r || !r.onizlemeDataUrl) return;
        document.getElementById('optikPreviewModalTitle').textContent = r.dosyaAdi;
        document.getElementById('optikPreviewModalImg').src = r.onizlemeDataUrl;
        new bootstrap.Modal(document.getElementById('optikPreviewModal')).show();
    };

    window.optikRefreshTxtPreview = () => {
        if (!lastScanResponse) return;
        const fmt = document.getElementById('optikTxtFormat').value;
        const sep = document.getElementById('optikTxtSep').value || ';';
        const txt = fmt === 'fixed' ? lastScanResponse.fixedTxt : (lastScanResponse.delimitedTxt || '').replace(/;/g, sep);
        document.getElementById('optikTxtPreview').value = txt;
    };

    window.optikDownloadTxt = () => {
        const txt = document.getElementById('optikTxtPreview').value;
        if (!txt) return;
        const fmt = document.getElementById('optikTxtFormat').value;
        const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sablon.sablonKodu || 'optik_sonuc'}_${fmt}.txt`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    document.querySelectorAll('#optikModeTabs button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#optikModeTabs button').forEach(b => {
                b.classList.remove('btn-primary', 'active');
                b.classList.add('btn-outline-primary');
            });
            btn.classList.remove('btn-outline-primary');
            btn.classList.add('btn-primary', 'active');

            const mode = btn.getAttribute('data-mode');
            document.getElementById('panelDesign').classList.toggle('d-none', mode !== 'design');
            document.getElementById('panelGenerate').classList.toggle('d-none', mode !== 'generate');
            document.getElementById('panelScan').classList.toggle('d-none', mode !== 'scan');

            if (mode === 'generate') renderGeneratePanel();
            if (mode === 'scan') {
                syncFormToState();
                document.getElementById('scanActiveTplName').textContent = sablon.ad;
            }
        });
    });

    document.getElementById('optikScanFilesInput')?.addEventListener('change', e => {
        handleFilesAdded(e.target.files);
        e.target.value = '';
    });
    document.getElementById('optikScanCamInput')?.addEventListener('change', e => {
        handleFilesAdded(e.target.files);
        e.target.value = '';
    });

    renderDesigner();
    loadSavedTemplates();
})();
