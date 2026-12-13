using System.Text;
using mgtest.Models;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;
using SixLabors.ImageSharp.Processing;

namespace mgtest.Services
{
    public interface IOptikOmrService
    {
        OptikComputedLayout ComputeLayout(OptikSablonDto sablon);
        Task<OptikScanResultDto> ReadSheetAsync(byte[] imageBytes, string fileName, OptikSablonDto sablon);
        string FormatAsTxt(List<OptikScanResultDto> results, OptikSablonDto sablon, string format, string separator = ";");
    }

    public class OptikOmrService : IOptikOmrService
    {
        private static readonly string[] TurkishAlphabet =
        {
            "A","B","C","Ç","D","E","F","G","Ğ","H","I","İ","J","K","L","M","N","O","Ö","P","R","S","Ş","T","U","Ü","V","Y","Z"
        };

        private static readonly string[] Digits = { "0","1","2","3","4","5","6","7","8","9" };
        private static readonly string[] Booklets = { "A","B","C","D" };
        private static readonly string[] Options = { "A","B","C","D","E" };

        /// <summary>
        /// 4 köşe hizalama işareti merkezleri arasındaki normalize (0..1) koordinat uzayında
        /// tüm baloncukların kesin (x, y, r) konumlarını hesaplar.
        /// Frontend PDF/SVG üreticisi ile birebir aynı formülü kullanır.
        /// </summary>
        public OptikComputedLayout ComputeLayout(OptikSablonDto sablon)
        {
            var layout = new OptikComputedLayout();

            float bubbleRadius = sablon.BaloncukBoyutu switch
            {
                "kucuk" => 0.0068f,
                "buyuk" => 0.0095f,
                _ => 0.0080f
            };

            // Eğer görsel tasarımcıdan gelen serbest bloklar varsa doğrudan blok koordinatlarından ve global mm ölçülerinden hesapla
            if (sablon.Bloklar != null && sablon.Bloklar.Count > 0)
            {
                string effectiveDir = !string.IsNullOrWhiteSpace(sablon.SayfaYonu)
                    ? sablon.SayfaYonu
                    : (sablon.KagitBoyutu == "A4_YARIM" ? "yatay" : "dikey");
                bool isLandscape = effectiveDir == "yatay";
                float shortMm = sablon.KagitBoyutu == "A4" ? 210f : 148f;
                float longMm = sablon.KagitBoyutu == "A4" ? 297f : 210f;
                float paperWMm = isLandscape ? longMm : shortMm;
                float paperHMm = (sablon.CustomHeightMm.HasValue && sablon.CustomHeightMm.Value > 40f)
                    ? sablon.CustomHeightMm.Value
                    : (isLandscape ? shortMm : longMm);

                float capMm = Math.Clamp(sablon.BalonCapMm > 0 ? sablon.BalonCapMm : 4.9f, 2.0f, 7.0f);
                float yatayMm = Math.Clamp(sablon.YatayBoslukMm > 0 ? sablon.YatayBoslukMm : 1.3f, 0.2f, 5.0f);
                float duseyMm = Math.Clamp(sablon.DuseyBoslukMm > 0 ? sablon.DuseyBoslukMm : 1.1f, 0.2f, 5.0f);
                float stepXMm = capMm + yatayMm;
                float stepYMm = capMm + duseyMm;
                float headerMm = 5.0f;
                float writeBoxMm = 5.5f;
                float padXMm = 1.5f;
                float numColMm = 6.5f;
                float nrNorm = (capMm / 2f) / paperWMm;

                int soruBolumIdx = 0;
                foreach (var blok in sablon.Bloklar)
                {
                    if (blok.Tip == "alan")
                    {
                        if (sablon.KisiyeOzelMi && blok.FieldKey != "kitapcik") continue;
                        string[] charset = blok.Tur switch
                        {
                            "rakam" => Digits,
                            "kitapcik" => Booklets,
                            _ => TurkishAlphabet
                        };
                        int cols = Math.Max(1, blok.Uzunluk);
                        float alanWriteMm = (blok.FieldKey != "kitapcik" && blok.Tur != "kitapcik") ? writeBoxMm : 0f;

                        for (int c = 0; c < cols; c++)
                        {
                            float nx = blok.X + (padXMm + (c + 0.5f) * stepXMm) / paperWMm;
                            var colLayout = new OptikAlanColumnLayout
                            {
                                FieldKey = blok.FieldKey ?? "ad",
                                ColIndex = c
                            };
                            for (int r = 0; r < charset.Length; r++)
                            {
                                colLayout.Bubbles.Add(new OptikBubblePoint
                                {
                                    Nx = nx,
                                    Ny = blok.Y + (headerMm + alanWriteMm + (r + 0.5f) * stepYMm) / paperHMm,
                                    Nr = nrNorm,
                                    Value = charset[r]
                                });
                            }
                            layout.AlanColumns.Add(colLayout);
                        }
                    }
                    else if (blok.Tip == "soru")
                    {
                        int qCount = Math.Max(1, blok.SoruSayisi);
                        int blokOptCount = Math.Clamp(blok.SecenekSayisi > 0 ? blok.SecenekSayisi : sablon.SecenekSayisi, 4, 5);
                        int startNo = Math.Max(1, blok.BaslangicNo);

                        for (int q = 0; q < qCount; q++)
                        {
                            float ny = blok.Y + (headerMm + (q + 0.5f) * stepYMm) / paperHMm;
                            var rowLayout = new OptikSoruRowLayout
                            {
                                BolumIndex = soruBolumIdx,
                                BolumAdi = string.IsNullOrWhiteSpace(blok.Label) ? $"Bölüm {soruBolumIdx + 1}" : blok.Label,
                                SoruNo = startNo + q
                            };
                            for (int o = 0; o < blokOptCount; o++)
                            {
                                rowLayout.Bubbles.Add(new OptikBubblePoint
                                {
                                    Nx = blok.X + (numColMm + (o + 0.5f) * stepXMm) / paperWMm,
                                    Ny = ny,
                                    Nr = nrNorm,
                                    Value = Options[o]
                                });
                            }
                            layout.SoruRows.Add(rowLayout);
                        }
                        soruBolumIdx++;
                    }
                }
                return layout;
            }

            // Üst bölüm: Seçili alanlar (Ad, Soyad, No, Sınıf, Kitapçık)
            // Kişiye özel modda Ad/Soyad/No/Sınıf baloncukları gizlenir, sadece Kitapçık kalabilir
            var enabledFields = sablon.Alanlar
                .Where(a => a.Enabled && a.Uzunluk > 0 && (!sablon.KisiyeOzelMi || a.Key == "kitapcik"))
                .ToList();
            bool hasMultiRowHeader = enabledFields.Any(a => a.Key != "kitapcik");
            int totalHeaderCols = enabledFields.Sum(a => a.Uzunluk) + Math.Max(0, enabledFields.Count - 1);
            float headerLeft = 0.04f;
            float headerRight = 0.80f; // Sağ üst (0.82..0.96) QR kod alanı için ayrılır
            float headerWidth = headerRight - headerLeft;
            float colStep = totalHeaderCols > 0 ? Math.Min(0.022f, headerWidth / Math.Max(1, totalHeaderCols)) : 0.02f;

            float headerTop = 0.12f;
            float headerBottom = 0.435f;
            float maxRowsInHeader = 29f; // Türk alfabesi 29 harf
            float rowStepHeader = (headerBottom - headerTop) / maxRowsInHeader;

            int cursorCol = 0;
            foreach (var field in enabledFields)
            {
                string[] charset = field.Tur switch
                {
                    "rakam" => Digits,
                    "kitapcik" => Booklets,
                    _ => TurkishAlphabet
                };

                for (int c = 0; c < field.Uzunluk; c++)
                {
                    float nx = headerLeft + (cursorCol + 0.5f) * colStep;
                    var colLayout = new OptikAlanColumnLayout
                    {
                        FieldKey = field.Key,
                        ColIndex = c
                    };

                    for (int r = 0; r < charset.Length; r++)
                    {
                        float ny = headerTop + (r + 0.5f) * rowStepHeader;
                        colLayout.Bubbles.Add(new OptikBubblePoint
                        {
                            Nx = nx,
                            Ny = ny,
                            Nr = Math.Min(bubbleRadius, colStep * 0.40f),
                            Value = charset[r]
                        });
                    }
                    layout.AlanColumns.Add(colLayout);
                    cursorCol++;
                }
                cursorCol++; // Alanlar arası 1 boşluk sütunu
            }

            // Alt bölüm: Her bölüm kendi sütununda yer alır (2+ bölüm varsa bölüm başına 1 sütun -> TYT/AYT'de çakışma sıfır!)
            var bolumler = sablon.Bolumler.Where(b => b.SoruSayisi > 0).ToList();
            float qAreaTop = hasMultiRowHeader ? 0.49f : 0.25f;
            float qAreaBottom = 0.96f;
            float qAreaLeft = 0.04f;
            float qAreaRight = 0.96f;
            int optCount = Math.Clamp(sablon.SecenekSayisi, 4, 5);

            if (bolumler.Count >= 2)
            {
                int numCols = bolumler.Count;
                int maxQInAnySection = Math.Max(10, bolumler.Max(b => b.SoruSayisi));
                float qColWidth = (qAreaRight - qAreaLeft) / numCols;
                float qRowStep = (qAreaBottom - qAreaTop) / maxQInAnySection;
                float optStep = Math.Min(0.023f, (qColWidth * 0.66f) / optCount);

                for (int bIdx = 0; bIdx < bolumler.Count; bIdx++)
                {
                    var bolum = bolumler[bIdx];
                    float colStartX = qAreaLeft + bIdx * qColWidth + qColWidth * 0.24f;
                    for (int q = 1; q <= bolum.SoruSayisi; q++)
                    {
                        float ny = qAreaTop + (q - 0.5f) * qRowStep;
                        var rowLayout = new OptikSoruRowLayout
                        {
                            BolumIndex = bIdx,
                            BolumAdi = bolum.Ad,
                            SoruNo = q
                        };
                        for (int o = 0; o < optCount; o++)
                        {
                            rowLayout.Bubbles.Add(new OptikBubblePoint
                            {
                                Nx = colStartX + (o + 0.5f) * optStep,
                                Ny = ny,
                                Nr = Math.Min(bubbleRadius, Math.Min(optStep * 0.38f, qRowStep * 0.38f)),
                                Value = Options[o]
                            });
                        }
                        layout.SoruRows.Add(rowLayout);
                    }
                }
            }
            else if (bolumler.Count == 1)
            {
                var bolum = bolumler[0];
                int totalQuestions = bolum.SoruSayisi;
                int numCols = totalQuestions <= 20 ? 2 : (totalQuestions <= 60 ? 3 : 4);
                int questionsPerCol = Math.Max(10, (int)Math.Ceiling((double)totalQuestions / numCols));
                float qColWidth = (qAreaRight - qAreaLeft) / numCols;
                float qRowStep = (qAreaBottom - qAreaTop) / questionsPerCol;
                float optStep = Math.Min(0.025f, (qColWidth * 0.66f) / optCount);

                for (int q = 1; q <= totalQuestions; q++)
                {
                    int idx0 = q - 1;
                    int colIdx = idx0 / questionsPerCol;
                    int rowInCol = idx0 % questionsPerCol;
                    float colStartX = qAreaLeft + colIdx * qColWidth + qColWidth * 0.24f;
                    float ny = qAreaTop + (rowInCol + 0.5f) * qRowStep;

                    var rowLayout = new OptikSoruRowLayout
                    {
                        BolumIndex = 0,
                        BolumAdi = bolum.Ad,
                        SoruNo = q
                    };
                    for (int o = 0; o < optCount; o++)
                    {
                        rowLayout.Bubbles.Add(new OptikBubblePoint
                        {
                            Nx = colStartX + (o + 0.5f) * optStep,
                            Ny = ny,
                            Nr = Math.Min(bubbleRadius, Math.Min(optStep * 0.38f, qRowStep * 0.38f)),
                            Value = Options[o]
                        });
                    }
                    layout.SoruRows.Add(rowLayout);
                }
            }

            return layout;
        }

        public async Task<OptikScanResultDto> ReadSheetAsync(byte[] imageBytes, string fileName, OptikSablonDto sablon)
        {
            var result = new OptikScanResultDto { DosyaAdi = fileName };

            try
            {
                using var image = Image.Load<Rgb24>(imageBytes);
                image.Mutate(x => x.AutoOrient());

                int maxDim = Math.Max(image.Width, image.Height);
                if (maxDim > 1800)
                {
                    double sc = 1800.0 / maxDim;
                    image.Mutate(x => x.Resize((int)Math.Round(image.Width * sc), (int)Math.Round(image.Height * sc)));
                }

                bool expectedLandscape =
                    string.Equals(sablon.SayfaYonu, "yatay", StringComparison.OrdinalIgnoreCase) ||
                    (string.IsNullOrWhiteSpace(sablon.SayfaYonu) && string.Equals(sablon.KagitBoyutu, "A4_YARIM", StringComparison.OrdinalIgnoreCase));

                if ((expectedLandscape && image.Height > image.Width * 1.05) ||
                    (!expectedLandscape && image.Width > image.Height * 1.05))
                {
                    image.Mutate(x => x.Rotate(270));
                    result.Uyarilar.Add("Fotoğraf kağıt yönüne göre otomatik 90° döndürüldü.");
                }

                byte[,] BuildGrayAndThreshold(Image<Rgb24> img, out int thr)
                {
                    int iw = img.Width;
                    int ih = img.Height;
                    byte[,] g = new byte[ih, iw];
                    int[] hst = new int[256];
                    img.ProcessPixelRows(accessor =>
                    {
                        for (int y = 0; y < ih; y++)
                        {
                            var row = accessor.GetRowSpan(y);
                            for (int x = 0; x < iw; x++)
                            {
                                var p = row[x];
                                byte lum = (byte)(0.299 * p.R + 0.587 * p.G + 0.114 * p.B);
                                g[y, x] = lum;
                                hst[lum]++;
                            }
                        }
                    });
                    thr = ComputeOtsuThreshold(hst, iw * ih);
                    return g;
                }

                int w = image.Width;
                int h = image.Height;
                byte[,] gray = BuildGrayAndThreshold(image, out int threshold);

                var tl = FindFiducialCenter(gray, threshold, 0, (int)(w * 0.46), 0, (int)(h * 0.46), "TL");
                var tr = FindFiducialCenter(gray, threshold, (int)(w * 0.54), w, 0, (int)(h * 0.46), "TR");
                var bl = FindFiducialCenter(gray, threshold, 0, (int)(w * 0.46), (int)(h * 0.54), h, "BL");
                var br = FindFiducialCenter(gray, threshold, (int)(w * 0.54), w, (int)(h * 0.54), h, "BR");

                bool fiducialsFound = tl.found && tr.found && bl.found && br.found;
                if (fiducialsFound)
                {
                    int maxCornerArea = Math.Max(Math.Max(tl.area, tr.area), Math.Max(bl.area, br.area));
                    int rotDeg = 0;
                    if (br.area == maxCornerArea && br.area > tl.area * 1.25) rotDeg = 180;
                    else if (tr.area == maxCornerArea && tr.area > tl.area * 1.25) rotDeg = 270;
                    else if (bl.area == maxCornerArea && bl.area > tl.area * 1.25) rotDeg = 90;

                    if (rotDeg != 0)
                    {
                        image.Mutate(x => x.Rotate(rotDeg));
                        w = image.Width;
                        h = image.Height;
                        gray = BuildGrayAndThreshold(image, out threshold);
                        if (rotDeg == 180)
                        {
                            result.TersCevrildi = true;
                            result.Uyarilar.Add("Kağıt ters algılandığı için otomatik 180° döndürüldü.");
                        }
                        else
                        {
                            result.Uyarilar.Add($"Kağıt hizalama işaretine göre {rotDeg}° döndürüldü.");
                        }

                        tl = FindFiducialCenter(gray, threshold, 0, (int)(w * 0.46), 0, (int)(h * 0.46), "TL");
                        tr = FindFiducialCenter(gray, threshold, (int)(w * 0.54), w, 0, (int)(h * 0.46), "TR");
                        bl = FindFiducialCenter(gray, threshold, 0, (int)(w * 0.46), (int)(h * 0.54), h, "BL");
                        br = FindFiducialCenter(gray, threshold, (int)(w * 0.54), w, (int)(h * 0.54), h, "BR");
                        fiducialsFound = tl.found && tr.found && bl.found && br.found;
                    }
                }

                if (!fiducialsFound)
                {
                    result.Uyarilar.Add("4 köşe hizalama işareti tam tespit edilemedi; kenar boşlukları tahmini kullanıldı.");
                }

                PointF pTL = tl.found ? tl.center : new PointF(w * 0.04f, h * 0.04f);
                PointF pTR = tr.found ? tr.center : new PointF(w * 0.96f, h * 0.04f);
                PointF pBL = bl.found ? bl.center : new PointF(w * 0.04f, h * 0.96f);
                PointF pBR = br.found ? br.center : new PointF(w * 0.96f, h * 0.96f);

                double skewRad = Math.Atan2(pTR.Y - pTL.Y, pTR.X - pTL.X);
                result.TahminiEgimDerece = Math.Round(skewRad * (180.0 / Math.PI), 2);

                int depth = Math.Clamp(sablon.OkumaDerinligi > 0 ? sablon.OkumaDerinligi : 2, 1, 3);

                // 3. Layout koordinatlarını hesapla ve bilineer dönüşüm + lokal göreceli kontrast ile oku
                var layout = ComputeLayout(sablon);
                var fieldBuilders = new Dictionary<string, StringBuilder>();

                // Görsel doğrulama için klonla
                using var annotated = image.Clone();
                DrawCrossPixels(annotated, pTL, new Rgb24(6, 182, 212));
                DrawCrossPixels(annotated, pTR, new Rgb24(6, 182, 212));
                DrawCrossPixels(annotated, pBL, new Rgb24(6, 182, 212));
                DrawCrossPixels(annotated, pBR, new Rgb24(6, 182, 212));

                // Üst alanları (Ad, Soyad, Numara, Sınıf, Kitapçık) oku
                foreach (var col in layout.AlanColumns)
                {
                    if (!fieldBuilders.ContainsKey(col.FieldKey))
                        fieldBuilders[col.FieldKey] = new StringBuilder();

                    var (picked, status, bestBubble) = EvaluateBubbleGroup(gray, w, h, threshold, pTL, pTR, pBL, pBR, col.Bubbles, depth);
                    fieldBuilders[col.FieldKey].Append(picked);

                    if (bestBubble != null)
                    {
                        var mapped = MapNormalized(bestBubble.Nx, bestBubble.Ny, pTL, pTR, pBL, pBR);
                        float radPx = bestBubble.Nr * MathF.Abs(pTR.X - pTL.X);
                        Rgb24 ringColor = status == "double" ? new Rgb24(249, 115, 22) : new Rgb24(34, 197, 94);
                        DrawCirclePixels(annotated, mapped, Math.Max(4f, radPx), ringColor);
                    }
                }

                result.Ad = (fieldBuilders.GetValueOrDefault("ad")?.ToString() ?? "").TrimEnd();
                result.Soyad = (fieldBuilders.GetValueOrDefault("soyad")?.ToString() ?? "").TrimEnd();
                result.Numara = (fieldBuilders.GetValueOrDefault("numara")?.ToString() ?? "").TrimEnd();
                result.Sinif = (fieldBuilders.GetValueOrDefault("sinif")?.ToString() ?? "").TrimEnd();
                result.Kitapcik = (fieldBuilders.GetValueOrDefault("kitapcik")?.ToString() ?? "").TrimEnd();

                // Soruları bölümlere göre oku
                var bolumBuilders = new Dictionary<int, (string ad, StringBuilder sb, int dolu, int bos, int cift)>();
                var allAnswers = new StringBuilder();

                foreach (var row in layout.SoruRows)
                {
                    if (!bolumBuilders.ContainsKey(row.BolumIndex))
                        bolumBuilders[row.BolumIndex] = (row.BolumAdi, new StringBuilder(), 0, 0, 0);

                    var cur = bolumBuilders[row.BolumIndex];
                    var (picked, status, bestBubble) = EvaluateBubbleGroup(gray, w, h, threshold, pTL, pTR, pBL, pBR, row.Bubbles, depth);
                    cur.sb.Append(picked);
                    allAnswers.Append(picked);

                    if (status == "marked") cur.dolu++;
                    else if (status == "double") cur.cift++;
                    else cur.bos++;

                    bolumBuilders[row.BolumIndex] = cur;

                    if (bestBubble != null)
                    {
                        var mapped = MapNormalized(bestBubble.Nx, bestBubble.Ny, pTL, pTR, pBL, pBR);
                        float radPx = bestBubble.Nr * MathF.Abs(pTR.X - pTL.X);
                        Rgb24 ringColor = status == "double" ? new Rgb24(249, 115, 22) : new Rgb24(34, 197, 94);
                        DrawCirclePixels(annotated, mapped, Math.Max(4f, radPx), ringColor);
                    }
                }

                result.Bolumler = bolumBuilders
                    .OrderBy(kv => kv.Key)
                    .Select(kv => new OptikBolumCevapDto
                    {
                        BolumAdi = kv.Value.ad,
                        Cevaplar = kv.Value.sb.ToString(),
                        DoluSayisi = kv.Value.dolu,
                        BosSayisi = kv.Value.bos,
                        CiftIsaretSayisi = kv.Value.cift
                    })
                    .ToList();

                result.TumCevaplar = allAnswers.ToString();

                // Önizleme boyutunu küçültüp base64 olarak dön
                if (annotated.Width > 720)
                {
                    int prevH = (int)Math.Round(annotated.Height * (720.0 / annotated.Width));
                    annotated.Mutate(x => x.Resize(720, prevH));
                }
                using var ms = new MemoryStream();
                await annotated.SaveAsJpegAsync(ms);
                result.OnizlemeDataUrl = "data:image/jpeg;base64," + Convert.ToBase64String(ms.ToArray());
                result.Basarili = true;
            }
            catch (Exception ex)
            {
                result.Basarili = false;
                result.Hata = ex.Message;
            }

            return result;
        }

        public string FormatAsTxt(List<OptikScanResultDto> results, OptikSablonDto sablon, string format, string separator = ";")
        {
            var sb = new StringBuilder();
            var enabledFields = sablon.Alanlar.Where(a => a.Enabled && a.Uzunluk > 0).ToList();

            foreach (var r in results.Where(x => x.Basarili))
            {
                if (format == "delimited")
                {
                    var parts = new List<string>();
                    foreach (var f in enabledFields)
                    {
                        parts.Add(GetFieldValue(r, f.Key));
                    }
                    parts.Add(r.TumCevaplar);
                    sb.AppendLine(string.Join(separator, parts));
                }
                else
                {
                    // Klasik sabit genişlikli optik okuyucu formatı
                    var line = new StringBuilder();
                    foreach (var f in enabledFields)
                    {
                        string val = GetFieldValue(r, f.Key);
                        if (val.Length > f.Uzunluk) val = val.Substring(0, f.Uzunluk);
                        line.Append(val.PadRight(f.Uzunluk, ' '));
                    }
                    line.Append(r.TumCevaplar);
                    sb.AppendLine(line.ToString());
                }
            }
            return sb.ToString();
        }

        private static string GetFieldValue(OptikScanResultDto r, string key) => key switch
        {
            "ad" => r.Ad,
            "soyad" => r.Soyad,
            "numara" => r.Numara,
            "sinif" => r.Sinif,
            "kitapcik" => r.Kitapcik,
            _ => ""
        };

        private static PointF MapNormalized(float nx, float ny, PointF tl, PointF tr, PointF bl, PointF br)
        {
            float topX = tl.X + nx * (tr.X - tl.X);
            float topY = tl.Y + nx * (tr.Y - tl.Y);
            float botX = bl.X + nx * (br.X - bl.X);
            float botY = bl.Y + nx * (br.Y - bl.Y);

            return new PointF(
                topX + ny * (botX - topX),
                topY + ny * (botY - topY)
            );
        }

        private static (string picked, string status, OptikBubblePoint? bestBubble) EvaluateBubbleGroup(
            byte[,] gray, int w, int h, int threshold,
            PointF tl, PointF tr, PointF bl, PointF br,
            List<OptikBubblePoint> bubbles,
            int depth = 2)
        {
            float spanX = MathF.Sqrt((tr.X - tl.X) * (tr.X - tl.X) + (tr.Y - tl.Y) * (tr.Y - tl.Y));
            var stats = new List<(OptikBubblePoint bubble, double avgLum, double darkFrac)>(bubbles.Count);

            foreach (var b in bubbles)
            {
                var center = MapNormalized(b.Nx, b.Ny, tl, tr, bl, br);
                float rPx = Math.Max(3f, b.Nr * spanX * 0.72f);
                var (avgLum, darkFrac) = SampleCircleStats(gray, w, h, threshold, center.X, center.Y, rPx);
                stats.Add((b, avgLum, darkFrac));
            }

            if (stats.Count == 0) return (" ", "blank", null);

            var sortedLums = stats.Select(s => s.avgLum).OrderByDescending(v => v).ToList();
            int bgTake = Math.Max(1, (sortedLums.Count + 1) / 2);
            double bgLum = sortedLums.Take(bgTake).Average();

            double bestScore = 0;
            double secondScore = 0;
            OptikBubblePoint? best = null;

            foreach (var s in stats)
            {
                double relDark = Math.Max(0, (bgLum - s.avgLum) / Math.Max(35.0, bgLum));
                double score = 0.62 * relDark + 0.38 * s.darkFrac;

                if (score > bestScore)
                {
                    secondScore = bestScore;
                    bestScore = score;
                    best = s.bubble;
                }
                else if (score > secondScore)
                {
                    secondScore = score;
                }
            }

            double minMarkScore = depth switch
            {
                1 => 0.24,
                3 => 0.11,
                _ => 0.16
            };
            double doubleGap = depth switch
            {
                1 => 0.10,
                3 => 0.06,
                _ => 0.08
            };

            if (best == null || bestScore < minMarkScore)
                return (" ", "blank", null);

            if (secondScore >= minMarkScore && (bestScore - secondScore) < doubleGap)
                return ("*", "double", best);

            return (best.Value, "marked", best);
        }

        private static (double avgLum, double darkFrac) SampleCircleStats(byte[,] gray, int w, int h, int threshold, float cx, float cy, float r)
        {
            int minX = Math.Max(0, (int)MathF.Floor(cx - r));
            int maxX = Math.Min(w - 1, (int)MathF.Ceiling(cx + r));
            int minY = Math.Max(0, (int)MathF.Floor(cy - r));
            int maxY = Math.Min(h - 1, (int)MathF.Ceiling(cy + r));

            float r2 = r * r;
            int total = 0;
            int dark = 0;
            double sumLum = 0;

            for (int y = minY; y <= maxY; y++)
            {
                float dy = y - cy;
                for (int x = minX; x <= maxX; x++)
                {
                    float dx = x - cx;
                    if (dx * dx + dy * dy <= r2)
                    {
                        byte lum = gray[y, x];
                        total++;
                        sumLum += lum;
                        if (lum < threshold) dark++;
                    }
                }
            }

            if (total == 0) return (255.0, 0.0);
            return (sumLum / total, (double)dark / total);
        }

        private static (bool found, PointF center, int area) FindFiducialCenter(
            byte[,] gray, int threshold, int x0, int x1, int y0, int y1, string corner)
        {
            int fullW = gray.GetLength(1);
            int fullH = gray.GetLength(0);
            x0 = Math.Max(0, x0);
            y0 = Math.Max(0, y0);
            x1 = Math.Min(fullW, x1);
            y1 = Math.Min(fullH, y1);

            int rw = x1 - x0;
            int rh = y1 - y0;
            if (rw <= 4 || rh <= 4) return (false, PointF.Empty, 0);

            bool[,] visited = new bool[rh, rw];
            double bestCornerScore = double.MinValue;
            int bestArea = 0;
            double bestSumX = 0;
            double bestSumY = 0;

            var queue = new Queue<(int x, int y)>();
            int minSide = Math.Max(6, (int)(fullW * 0.008));
            int maxSide = Math.Max(45, (int)(fullW * 0.065));
            int minMarkerArea = Math.Max(30, minSide * minSide);
            int maxMarkerArea = maxSide * maxSide;

            for (int sy = 0; sy < rh; sy++)
            {
                for (int sx = 0; sx < rw; sx++)
                {
                    if (visited[sy, sx] || gray[y0 + sy, x0 + sx] >= threshold) continue;

                    visited[sy, sx] = true;
                    queue.Enqueue((sx, sy));

                    int area = 0;
                    double sumX = 0, sumY = 0;
                    int minBx = sx, maxBx = sx, minBy = sy, maxBy = sy;

                    while (queue.Count > 0)
                    {
                        var (cx, cy) = queue.Dequeue();
                        area++;
                        sumX += x0 + cx;
                        sumY += y0 + cy;
                        if (cx < minBx) minBx = cx;
                        if (cx > maxBx) maxBx = cx;
                        if (cy < minBy) minBy = cy;
                        if (cy > maxBy) maxBy = cy;

                        for (int dy = -1; dy <= 1; dy++)
                        {
                            for (int dx = -1; dx <= 1; dx++)
                            {
                                if (dx == 0 && dy == 0) continue;
                                int nx = cx + dx, ny = cy + dy;
                                if (nx >= 0 && nx < rw && ny >= 0 && ny < rh && !visited[ny, nx] && gray[y0 + ny, x0 + nx] < threshold)
                                {
                                    visited[ny, nx] = true;
                                    queue.Enqueue((nx, ny));
                                }
                            }
                        }
                    }

                    int bw = maxBx - minBx + 1;
                    int bh = maxBy - minBy + 1;
                    double aspect = (double)Math.Max(bw, bh) / Math.Max(1, Math.Min(bw, bh));
                    double fillRatio = (double)area / Math.Max(1, bw * bh);

                    // Kareye yakın, içi dolu siyah kare işaretleri filtrele ve ilgili dış köşeye en yakın olanı seç
                    if (area >= minMarkerArea && area <= maxMarkerArea &&
                        bw >= minSide && bh >= minSide && bw <= maxSide && bh <= maxSide &&
                        aspect <= 1.55 && fillRatio >= 0.62)
                    {
                        int rx0 = Math.Max(0, x0 + minBx - 3);
                        int rx1 = Math.Min(fullW - 1, x0 + maxBx + 3);
                        int ry0 = Math.Max(0, y0 + minBy - 3);
                        int ry1 = Math.Min(fullH - 1, y0 + maxBy + 3);
                        long ringSum = 0;
                        int ringCnt = 0;
                        for (int rx = rx0; rx <= rx1; rx++)
                        {
                            ringSum += gray[ry0, rx] + gray[ry1, rx];
                            ringCnt += 2;
                        }
                        for (int ry = ry0; ry <= ry1; ry++)
                        {
                            ringSum += gray[ry, rx0] + gray[ry, rx1];
                            ringCnt += 2;
                        }
                        double ringAvg = ringCnt > 0 ? (double)ringSum / ringCnt : 0;
                        if (ringAvg < threshold * 0.92) continue;

                        double mx = sumX / area;
                        double my = sumY / area;
                        double score = corner switch
                        {
                            "TL" => -mx - my,
                            "TR" => mx - my,
                            "BL" => -mx + my,
                            _ => mx + my
                        };
                        if (score > bestCornerScore)
                        {
                            bestCornerScore = score;
                            bestArea = area;
                            bestSumX = sumX;
                            bestSumY = sumY;
                        }
                    }
                }
            }

            if (bestArea == 0) return (false, PointF.Empty, 0);
            return (true, new PointF((float)(bestSumX / bestArea), (float)(bestSumY / bestArea)), bestArea);
        }

        private static int ComputeOtsuThreshold(int[] hist, int total)
        {
            double sum = 0;
            for (int t = 0; t < 256; t++) sum += t * hist[t];

            double sumB = 0;
            int wB = 0;
            double varMax = 0;
            int threshold = 128;

            for (int t = 0; t < 256; t++)
            {
                wB += hist[t];
                if (wB == 0) continue;
                int wF = total - wB;
                if (wF == 0) break;

                sumB += t * hist[t];
                double mB = sumB / wB;
                double mF = (sum - sumB) / wF;
                double varBetween = (double)wB * wF * (mB - mF) * (mB - mF);

                if (varBetween > varMax)
                {
                    varMax = varBetween;
                    threshold = t;
                }
            }

            return Math.Clamp(threshold, 70, 200);
        }

        private static void DrawCrossPixels(Image<Rgb24> img, PointF p, Rgb24 color)
        {
            int cx = (int)MathF.Round(p.X);
            int cy = (int)MathF.Round(p.Y);
            for (int d = -12; d <= 12; d++)
            {
                for (int t = -1; t <= 1; t++)
                {
                    int x1 = cx + d, y1 = cy + t;
                    if (x1 >= 0 && x1 < img.Width && y1 >= 0 && y1 < img.Height) img[x1, y1] = color;
                    int x2 = cx + t, y2 = cy + d;
                    if (x2 >= 0 && x2 < img.Width && y2 >= 0 && y2 < img.Height) img[x2, y2] = color;
                }
            }
        }

        private static void DrawCirclePixels(Image<Rgb24> img, PointF p, float r, Rgb24 color)
        {
            int cx = (int)MathF.Round(p.X);
            int cy = (int)MathF.Round(p.Y);
            int steps = Math.Max(24, (int)(2 * MathF.PI * r));
            for (int i = 0; i < steps; i++)
            {
                double ang = (2 * Math.PI * i) / steps;
                int px = cx + (int)Math.Round(r * Math.Cos(ang));
                int py = cy + (int)Math.Round(r * Math.Sin(ang));
                for (int dy = -1; dy <= 1; dy++)
                {
                    for (int dx = -1; dx <= 1; dx++)
                    {
                        int xx = px + dx, yy = py + dy;
                        if (xx >= 0 && xx < img.Width && yy >= 0 && yy < img.Height) img[xx, yy] = color;
                    }
                }
            }
        }
    }
}
