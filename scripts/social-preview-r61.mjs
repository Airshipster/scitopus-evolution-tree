export const SOCIAL_PREVIEW = `<meta property="og:type" content="website"><meta property="og:site_name" content="SciTopus">\n<meta property="og:url" content="https://scitopus.com/evolution-tree/">\n<meta property="og:title" content="Эволюционное древо | SciTopus">\n<meta property="og:description" content="Исследуйте родство организмов, геологическое время и научпоп-видео об эволюции жизни.">\n<meta property="og:image" content="https://scitopus.com/interactive-previews/og/evolution.png">\n<meta property="og:image:width" content="1200"><meta property="og:image:height" content="686">\n<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="https://scitopus.com/interactive-previews/og/evolution.png">\n`;

export function withSocialPreview(html) {
    if (!html.includes("</head>") || html.includes('property="og:image"')) throw new Error("Unexpected atlas document");
    return html.replace("</head>", SOCIAL_PREVIEW + "</head>");
}