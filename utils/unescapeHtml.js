function unescapeHtml(url) {
    if (!url) return null;
    let str = String(url);
    while (str.includes('&#') || str.includes('&amp;') || str.includes('&lt;') || str.includes('&gt;') || str.includes('&quot;')) {
        const prev = str;
        str = str
            .replace(/&#x2F;/gi, '/')
            .replace(/&#47;/gi, '/')
            .replace(/&#x3A;/gi, ':')
            .replace(/&#58;/gi, ':')
            .replace(/&#x3D;/gi, '=')
            .replace(/&#61;/gi, '=')
            .replace(/&#x3F;/gi, '?')
            .replace(/&#63;/gi, '?')
            .replace(/&lt;/gi, '<')
            .replace(/&#60;/gi, '<')
            .replace(/&#x3C;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&#62;/gi, '>')
            .replace(/&#x3E;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#34;/gi, '"')
            .replace(/&#x22;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/&#x27;/gi, "'")
            .replace(/&amp;/gi, '&');
        if (str === prev) break;
    }
    return str.trim();
}

module.exports = unescapeHtml;