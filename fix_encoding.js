const fs = require('fs');

function fixText(text) {
    // First, fix double encoded ones (like Ã„Â±)
    let fixed = text
        .replace(/Ã„Â±/g, 'ı')
        .replace(/Ã…Å¸/g, 'ş')
        .replace(/ÃƒÂ¼/g, 'ü')
        .replace(/ÃƒÂ¶/g, 'ö')
        .replace(/ÃƒÂ§/g, 'ç')
        .replace(/Ã„Å¸/g, 'ğ')
        .replace(/Ã„Â°/g, 'İ')
        .replace(/Ã…Å¾/g, 'Ş')
        .replace(/ÃƒÅ“/g, 'Ü')
        .replace(/Ãƒâ€/g, 'Ö')
        .replace(/Ãƒâ€¡/g, 'Ç')
        .replace(/Ã„Å¾/g, 'Ğ');
        
    // Then single encoded
    fixed = fixed
        .replace(/Ä±/g, 'ı')
        .replace(/ÅŸ/g, 'ş')
        .replace(/Ã¼/g, 'ü')
        .replace(/Ã¶/g, 'ö')
        .replace(/Ã§/g, 'ç')
        .replace(/ÄŸ/g, 'ğ')
        .replace(/Ä°/g, 'İ')
        .replace(/Åž/g, 'Ş')
        .replace(/Ãœ/g, 'Ü')
        .replace(/Ã–/g, 'Ö')
        .replace(/Ã‡/g, 'Ç')
        .replace(/Äž/g, 'Ğ');
        
    return fixed;
}

const files = [
    'f:/mehmetgundonergmail/developing/react/sorub/mgtest/Views/mgtest/CreateBank.cshtml',
    'f:/mehmetgundonergmail/developing/react/sorub/mgtest/wwwroot/js/soru-bankasi.js',
    'f:/mehmetgundonergmail/developing/react/sorub/mgtest/wwwroot/js/client-db-service.js'
];

for (let file of files) {
    if (fs.existsSync(file)) {
        let content = fs.readFileSync(file, 'utf8');
        let newContent = fixText(content);
        if (content !== newContent) {
            fs.writeFileSync(file, newContent, 'utf8');
            console.log('Fixed:', file);
        }
    }
}
