using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;
using mgtest.Services;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/optik")]
    public class ApiOptikController : ControllerBase
    {
        private readonly ServerDbContext _context;
        private readonly IOptikOmrService _omrService;

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true
        };

        public ApiOptikController(ServerDbContext context, IOptikOmrService omrService)
        {
            _context = context;
            _omrService = omrService;
        }

        [HttpGet("templates")]
        public async Task<IActionResult> GetTemplates([FromQuery] int? kullaniciId)
        {
            var query = _context.OptikSablonlar.AsQueryable();
            if (kullaniciId.HasValue && kullaniciId.Value > 0)
            {
                query = query.Where(s => s.KullaniciId == null || s.KullaniciId == kullaniciId.Value);
            }

            var list = await query
                .OrderByDescending(s => s.GuncellemeTarihi)
                .ToListAsync();

            var result = list.Select(s =>
            {
                OptikSablonDto? dto = null;
                try
                {
                    dto = JsonSerializer.Deserialize<OptikSablonDto>(s.SablonJson, JsonOpts);
                }
                catch { }
                dto ??= new OptikSablonDto();
                dto.Id = s.Id;
                dto.SablonKodu = s.SablonKodu;
                dto.Ad = s.Ad;
                dto.Preset = s.Preset;
                return dto;
            }).ToList();

            return Ok(result);
        }

        public record SaveTemplateRequest(int? KullaniciId, OptikSablonDto Sablon);

        [HttpPost("templates")]
        public async Task<IActionResult> SaveTemplate([FromBody] SaveTemplateRequest req)
        {
            if (req?.Sablon == null || string.IsNullOrWhiteSpace(req.Sablon.Ad))
            {
                return BadRequest(new { message = "Şablon adı zorunludur." });
            }

            var dto = req.Sablon;
            if (string.IsNullOrWhiteSpace(dto.SablonKodu))
            {
                dto.SablonKodu = $"OPT-{DateTime.UtcNow:yyMMdd}-{Random.Shared.Next(1000, 9999)}";
            }

            OptikSablon? entity = null;
            if (dto.Id.HasValue && dto.Id.Value > 0)
            {
                entity = await _context.OptikSablonlar.FindAsync(dto.Id.Value);
            }

            if (entity == null)
            {
                entity = new OptikSablon
                {
                    KullaniciId = req.KullaniciId,
                    SablonKodu = dto.SablonKodu,
                    Ad = dto.Ad.Trim(),
                    Preset = dto.Preset ?? "custom",
                    OlusturmaTarihi = DateTime.Now,
                    GuncellemeTarihi = DateTime.Now
                };
                entity.SablonJson = JsonSerializer.Serialize(dto, JsonOpts);
                _context.OptikSablonlar.Add(entity);
            }
            else
            {
                entity.Ad = dto.Ad.Trim();
                entity.Preset = dto.Preset ?? entity.Preset;
                entity.SablonKodu = dto.SablonKodu;
                entity.GuncellemeTarihi = DateTime.Now;
                entity.SablonJson = JsonSerializer.Serialize(dto, JsonOpts);
            }

            await _context.SaveChangesAsync();
            dto.Id = entity.Id;
            return Ok(dto);
        }

        [HttpDelete("templates/{id:int}")]
        public async Task<IActionResult> DeleteTemplate(int id)
        {
            var entity = await _context.OptikSablonlar.FindAsync(id);
            if (entity == null) return NotFound(new { message = "Şablon bulunamadı." });

            _context.OptikSablonlar.Remove(entity);
            await _context.SaveChangesAsync();
            return Ok(new { ok = true });
        }

        public class ScanImageItem
        {
            public string FileName { get; set; } = "form.jpg";
            public string Base64Data { get; set; } = string.Empty;
        }

        public class ScanBase64Request
        {
            public OptikSablonDto Sablon { get; set; } = new();
            public List<ScanImageItem> Images { get; set; } = new();
            public string Separator { get; set; } = ";";
        }

        [HttpPost("scan")]
        public async Task<IActionResult> ScanBatch([FromBody] ScanBase64Request req)
        {
            if (req?.Sablon == null || req.Images == null || req.Images.Count == 0)
            {
                return BadRequest(new { message = "Şablon ve en az bir taranmış form görseli gereklidir." });
            }

            var results = new List<OptikScanResultDto>();
            foreach (var img in req.Images)
            {
                if (string.IsNullOrWhiteSpace(img.Base64Data)) continue;
                var b64 = img.Base64Data;
                var commaIdx = b64.IndexOf(',');
                if (commaIdx >= 0) b64 = b64[(commaIdx + 1)..];

                byte[] bytes;
                try
                {
                    bytes = Convert.FromBase64String(b64);
                }
                catch
                {
                    results.Add(new OptikScanResultDto
                    {
                        DosyaAdi = img.FileName,
                        Basarili = false,
                        Hata = "Geçersiz görsel verisi."
                    });
                    continue;
                }

                var scanRes = await _omrService.ReadSheetAsync(bytes, img.FileName, req.Sablon);
                results.Add(scanRes);
            }

            string sep = string.IsNullOrEmpty(req.Separator) ? ";" : req.Separator;
            string fixedTxt = _omrService.FormatAsTxt(results, req.Sablon, "fixed", sep);
            string delimitedTxt = _omrService.FormatAsTxt(results, req.Sablon, "delimited", sep);

            return Ok(new
            {
                results,
                fixedTxt,
                delimitedTxt
            });
        }

        public class PublicQrCheckRequest
        {
            public string Base64Data { get; set; } = string.Empty;
            public string QrData { get; set; } = string.Empty;
            public bool KeyOnly { get; set; } = false;
            public int OkumaDerinligi { get; set; } = 2;
        }

        [HttpPost("public-qr-check")]
        public async Task<IActionResult> PublicQrCheck([FromBody] PublicQrCheckRequest req)
        {
            if (req == null)
                return BadRequest(new { message = "Geçersiz istek." });

            if (string.IsNullOrWhiteSpace(req.QrData) || !TryDecodeMiniOptikQr(req.QrData, out var qrInfo))
            {
                return BadRequest(new
                {
                    message = "Görselde gömülü anahtar içeren geçerli bir test QR kodu (MGTQ1) bulunamadı. Lütfen formun sağındaki QR kod net görünecek şekilde çekin."
                });
            }

            if (string.Equals(qrInfo.IzinModu, "USR", StringComparison.OrdinalIgnoreCase))
            {
                var ownerText = string.IsNullOrWhiteSpace(qrInfo.OlusturanKullaniciAdi)
                    ? "testi oluşturan yetkili öğretmen"
                    : $"@{qrInfo.OlusturanKullaniciAdi}";
                return StatusCode(403, new
                {
                    message = $"Bu sınav yalnızca {ownerText} tarafından okutulabilir (Öğrenci / genel okumaya kapalıdır)."
                });
            }

            if (req.KeyOnly)
            {
                var keyList = new List<object>(qrInfo.SoruSayisi);
                for (int q = 0; q < qrInfo.SoruSayisi; q++)
                {
                    char keyCh = q < qrInfo.CevapAnahtari.Length ? char.ToUpperInvariant(qrInfo.CevapAnahtari[q]) : ' ';
                    keyList.Add(new
                    {
                        soruNo = q + 1,
                        durum = "anahtar",
                        ogrenciCevap = "",
                        dogruCevap = keyCh == ' ' ? "" : keyCh.ToString()
                    });
                }

                return Ok(new
                {
                    basarili = true,
                    keyOnly = true,
                    kitapcik = qrInfo.Kitapcik,
                    soruSayisi = qrInfo.SoruSayisi,
                    cevapAnahtari = qrInfo.CevapAnahtari,
                    ogrenciNo = "",
                    dogruSayisi = 0,
                    yanlisSayisi = 0,
                    bosSayisi = 0,
                    uyarilar = Array.Empty<string>(),
                    sorular = keyList
                });
            }

            if (string.IsNullOrWhiteSpace(req.Base64Data))
                return BadRequest(new { message = "Test formu görseli gereklidir." });

            var b64 = req.Base64Data;
            var commaIdx = b64.IndexOf(',');
            if (commaIdx >= 0) b64 = b64[(commaIdx + 1)..];

            byte[] bytes;
            try { bytes = Convert.FromBase64String(b64); }
            catch { return BadRequest(new { message = "Geçersiz görsel verisi." }); }

            var sablon = BuildMiniOptikSablonDto(qrInfo);
            sablon.OkumaDerinligi = Math.Clamp(req.OkumaDerinligi > 0 ? req.OkumaDerinligi : 2, 1, 3);
            var scanRes = await _omrService.ReadSheetAsync(bytes, "public_qr.jpg", sablon);
            if (!scanRes.Basarili)
                return BadRequest(new { message = scanRes.Hata ?? "Optik form okunamadı." });

            int dogru = 0, yanlis = 0, bos = 0;
            var sorular = new List<object>(qrInfo.SoruSayisi);
            for (int q = 0; q < qrInfo.SoruSayisi; q++)
            {
                char ogrCh = q < scanRes.TumCevaplar.Length ? char.ToUpperInvariant(scanRes.TumCevaplar[q]) : ' ';
                char keyCh = q < qrInfo.CevapAnahtari.Length ? char.ToUpperInvariant(qrInfo.CevapAnahtari[q]) : ' ';

                string durum;
                if (ogrCh == ' ' || ogrCh == '-') { durum = "bos"; bos++; }
                else if (ogrCh == '*') { durum = "yanlis"; yanlis++; }
                else if (keyCh != ' ' && ogrCh == keyCh) { durum = "dogru"; dogru++; }
                else { durum = "yanlis"; yanlis++; }

                sorular.Add(new
                {
                    soruNo = q + 1,
                    durum,
                    ogrenciCevap = (ogrCh == ' ' || ogrCh == '-') ? "" : ogrCh.ToString(),
                    dogruCevap = keyCh == ' ' ? "" : keyCh.ToString()
                });
            }

            return Ok(new
            {
                basarili = true,
                keyOnly = false,
                kitapcik = qrInfo.Kitapcik,
                soruSayisi = qrInfo.SoruSayisi,
                cevapAnahtari = qrInfo.CevapAnahtari,
                ogrenciNo = scanRes.Numara,
                dogruSayisi = dogru,
                yanlisSayisi = yanlis,
                bosSayisi = bos,
                uyarilar = scanRes.Uyarilar,
                onizlemeDataUrl = scanRes.OnizlemeDataUrl,
                sorular
            });
        }

        private sealed class DecodedMiniQrInfo
        {
            public string Kitapcik { get; set; } = "A";
            public int SoruSayisi { get; set; } = 20;
            public int SecenekSayisi { get; set; } = 5;
            public int NoHane { get; set; } = 5;
            public int SoruSutun { get; set; } = 2;
            public float BalonCapMm { get; set; } = 3.8f;
            public float YatayBoslukMm { get; set; } = 1.0f;
            public float DuseyBoslukMm { get; set; } = 0.8f;
            public string CevapAnahtari { get; set; } = string.Empty;
            public string IzinModu { get; set; } = "ALL";
            public string OlusturanKullaniciAdi { get; set; } = string.Empty;
            public bool IsLegacyLayout { get; set; } = false;
        }

        private static bool TryDecodeMiniOptikQr(string qrText, out DecodedMiniQrInfo info)
        {
            info = new DecodedMiniQrInfo();
            const string prefix = "MGTQ1:";
            const string secret = "MGT_OPTIK_2026_KEY";

            var trimmed = qrText.Trim();
            if (!trimmed.StartsWith(prefix, StringComparison.Ordinal)) return false;

            string b64 = trimmed[prefix.Length..].Replace('-', '+').Replace('_', '/');
            while (b64.Length % 4 != 0) b64 += "=";

            byte[] raw;
            try { raw = Convert.FromBase64String(b64); }
            catch { return false; }

            if (raw.Length < 10) return false;

            var keyBytes = System.Text.Encoding.UTF8.GetBytes(secret);
            byte sum = (byte)(raw[0] ^ keyBytes[0]);
            var plainBytes = new byte[raw.Length - 1];
            int check = 0;
            for (int i = 0; i < plainBytes.Length; i++)
            {
                plainBytes[i] = (byte)(raw[i + 1] ^ keyBytes[(i + 1) % keyBytes.Length] ^ sum);
                check = (check + plainBytes[i]) & 0xFF;
            }
            if (check != sum) return false;

            var parts = System.Text.Encoding.UTF8.GetString(plainBytes).Split('|');
            if (parts.Length < 9) return false;

            var inv = System.Globalization.CultureInfo.InvariantCulture;
            int soruSayisi = Math.Clamp(int.TryParse(parts[1], out var sVal) ? sVal : 20, 1, 50);
            int secenek = (int.TryParse(parts[2], out var oVal) && oVal == 4) ? 4 : 5;
            int noHane = Math.Clamp(int.TryParse(parts[3], out var nVal) ? nVal : 5, 2, 10);
            int sutun = Math.Clamp(int.TryParse(parts[4], out var cVal) ? cVal : 2, 1, 5);
            float cap = Math.Clamp(float.TryParse(parts[5], System.Globalization.NumberStyles.Float, inv, out var capV) ? capV : 3.8f, 2.0f, 7.0f);
            float yatay = Math.Clamp(float.TryParse(parts[6], System.Globalization.NumberStyles.Float, inv, out var yatV) ? yatV : 1.0f, 0.2f, 5.0f);
            float dusey = Math.Clamp(float.TryParse(parts[7], System.Globalization.NumberStyles.Float, inv, out var dusV) ? dusV : 0.8f, 0.2f, 5.0f);
            string anahtar = (parts[8] ?? string.Empty).ToUpperInvariant();
            if (anahtar.Length > soruSayisi) anahtar = anahtar[..soruSayisi];

            bool isLegacy = parts.Length < 10;
            string izinModu = parts.Length >= 10 && string.Equals(parts[9]?.Trim(), "USR", StringComparison.OrdinalIgnoreCase)
                ? "USR"
                : "ALL";
            string olusturan = parts.Length >= 11 ? (parts[10] ?? string.Empty).Trim() : string.Empty;

            info = new DecodedMiniQrInfo
            {
                Kitapcik = string.IsNullOrWhiteSpace(parts[0]) ? "A" : parts[0].Trim().ToUpperInvariant()[..1],
                SoruSayisi = soruSayisi,
                SecenekSayisi = secenek,
                NoHane = noHane,
                SoruSutun = sutun,
                BalonCapMm = cap,
                YatayBoslukMm = yatay,
                DuseyBoslukMm = dusey,
                CevapAnahtari = anahtar,
                IzinModu = izinModu,
                OlusturanKullaniciAdi = olusturan,
                IsLegacyLayout = isLegacy
            };
            return true;
        }

        private static OptikSablonDto BuildMiniOptikSablonDto(DecodedMiniQrInfo p)
        {
            const float wMm = 210f;
            float stepXMm = p.BalonCapMm + p.YatayBoslukMm;
            float stepYMm = p.BalonCapMm + p.DuseyBoslukMm;
            float hMm;
            if (p.IsLegacyLayout)
            {
                hMm = 148f;
            }
            else
            {
                int perColCalc = (int)Math.Ceiling((double)p.SoruSayisi / Math.Max(1, p.SoruSutun));
                double qHeightMm = 6.5 + perColCalc * stepYMm;
                double noHeightMm = 12.0 + 10.0 * stepYMm;
                double needed = Math.Max(qHeightMm, Math.Max(noHeightMm, 72.0)) + 12.0;
                hMm = (float)Math.Round(Math.Clamp(needed, 84.0, 148.0));
            }
            float noWidthMm = 3.0f + p.NoHane * stepXMm;

            float noXRaw = p.IsLegacyLayout ? 0.03f : 0.025f;
            float noW = (float)Math.Round(Math.Min(0.96f, noWidthMm / wMm), 4);
            float noH = (float)Math.Round(Math.Min(0.96f, (12.0f + 10f * stepYMm) / hMm), 4);

            var bloklar = new List<OptikBlokDto>
            {
                new()
                {
                    Id = "mini_no",
                    Tip = "alan",
                    Label = "Öğrenci No",
                    FieldKey = "numara",
                    Tur = "rakam",
                    Uzunluk = p.NoHane,
                    W = noW,
                    H = noH,
                    X = (float)Math.Round(Math.Clamp(noXRaw, 0.01f, 0.99f - noW), 4),
                    Y = (float)Math.Round(Math.Clamp(0.04f, 0.01f, 0.99f - noH), 4)
                }
            };

            int perCol = (int)Math.Ceiling((double)p.SoruSayisi / p.SoruSutun);
            if (p.IsLegacyLayout)
            {
                float startX = Math.Max(0.23f, (0.03f * wMm + noWidthMm + 5.0f) / wMm);
                float colWidthMm = 3.0f + 6.5f + p.SecenekSayisi * stepXMm;
                float colGapMm = 3.0f;

                int qCursor = 1;
                for (int c = 0; c < p.SoruSutun && qCursor <= p.SoruSayisi; c++)
                {
                    int countInCol = Math.Min(perCol, p.SoruSayisi - qCursor + 1);
                    float colX = startX + (c * (colWidthMm + colGapMm)) / wMm;
                    float qW = (float)Math.Round(Math.Min(0.96f, (8.0f + p.SecenekSayisi * stepXMm) / wMm), 4);
                    float qH = (float)Math.Round(Math.Min(0.96f, (6.5f + countInCol * stepYMm) / hMm), 4);

                    bloklar.Add(new OptikBlokDto
                    {
                        Id = $"mini_q_{c + 1}",
                        Tip = "soru",
                        Label = $"Soru {qCursor}-{qCursor + countInCol - 1}",
                        SoruSayisi = countInCol,
                        BaslangicNo = qCursor,
                        SecenekSayisi = p.SecenekSayisi,
                        W = qW,
                        H = qH,
                        X = (float)Math.Round(Math.Clamp(colX, 0.01f, 0.99f - qW), 4),
                        Y = (float)Math.Round(Math.Clamp(0.04f, 0.01f, 0.99f - qH), 4)
                    });
                    qCursor += countInCol;
                }
            }
            else
            {
                var rawCols = new List<(int colIndex, int qStart, int count)>();
                int qCursor = 1;
                for (int c = 0; c < p.SoruSutun && qCursor <= p.SoruSayisi; c++)
                {
                    int countInCol = Math.Min(perCol, p.SoruSayisi - qCursor + 1);
                    rawCols.Add((c, qCursor, countInCol));
                    qCursor += countInCol;
                }
                int actualCols = Math.Max(1, rawCols.Count);
                double eachColW = (8.0 + p.SecenekSayisi * stepXMm) / wMm;
                double leftStart = 0.025 + (noWidthMm / wMm) + (3.5 / wMm);
                double minGap = 2.0 / wMm;
                double neededForCols = actualCols * eachColW + Math.Max(0, actualCols - 1) * minGap;
                double rightLimit = Math.Min(0.80, Math.Max(0.705, leftStart + neededForCols + 0.01));
                double availSpan = Math.Max(neededForCols, rightLimit - leftStart);
                double extraSpace = Math.Max(0.0, availSpan - actualCols * eachColW);
                double gap = Math.Min(0.045, extraSpace / (actualCols + 1));
                double totalUsed = actualCols * eachColW + Math.Max(0, actualCols - 1) * gap;
                double firstColX = leftStart + Math.Max(0.0, (availSpan - totalUsed) / 2.0);

                for (int idx = 0; idx < rawCols.Count; idx++)
                {
                    var rc = rawCols[idx];
                    float colX = (float)Math.Round(firstColX + idx * (eachColW + gap), 4);
                    float qW = (float)Math.Round(Math.Min(0.96, eachColW), 4);
                    float qH = (float)Math.Round(Math.Min(0.96f, (6.5f + rc.count * stepYMm) / hMm), 4);

                    bloklar.Add(new OptikBlokDto
                    {
                        Id = $"mini_q_{rc.colIndex + 1}",
                        Tip = "soru",
                        Label = $"Soru {rc.qStart}-{rc.qStart + rc.count - 1}",
                        SoruSayisi = rc.count,
                        BaslangicNo = rc.qStart,
                        SecenekSayisi = p.SecenekSayisi,
                        W = qW,
                        H = qH,
                        X = (float)Math.Round(Math.Clamp(colX, 0.01f, 0.99f - qW), 4),
                        Y = (float)Math.Round(Math.Clamp(0.04f, 0.01f, 0.99f - qH), 4)
                    });
                }
            }

            return new OptikSablonDto
            {
                SablonKodu = $"MINI-{p.SoruSayisi}S-{p.Kitapcik}",
                Ad = $"Mini Optik ({p.SoruSayisi} Soru)",
                Preset = "custom",
                KagitBoyutu = "A4_YARIM",
                SayfaYonu = "yatay",
                SecenekSayisi = p.SecenekSayisi,
                BalonCapMm = p.BalonCapMm,
                YatayBoslukMm = p.YatayBoslukMm,
                DuseyBoslukMm = p.DuseyBoslukMm,
                CustomHeightMm = p.IsLegacyLayout ? null : hMm,
                KisiyeOzelMi = false,
                Alanlar = new List<OptikAlanDto>
                {
                    new() { Key = "numara", Label = "Öğrenci No", Enabled = true, Uzunluk = p.NoHane, Tur = "rakam" }
                },
                Bolumler = new List<OptikBolumDto>
                {
                    new() { Ad = "Cevaplar", SoruSayisi = p.SoruSayisi }
                },
                Bloklar = bloklar
            };
        }
    }
}
