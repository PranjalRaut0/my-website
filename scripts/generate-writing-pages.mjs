import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sanitizeHtml from "sanitize-html";

const SUPABASE_URL = "https://pkrovnrhbcxxjkpovpwk.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!SUPABASE_KEY) {
  throw new Error("Missing SUPABASE_PUBLISHABLE_KEY. Add the current Supabase publishable key as a GitHub Actions repository secret.");
}
const SITE_URL = "https://www.pranjalraut.com.np";
const OUTPUT_ROOT = "writing";
const MANIFEST_PATH = ".generated-writing-pages.json";

const response = await fetch(
  `${SUPABASE_URL}/rest/v1/posts?select=title,subtitle,slug,category,excerpt,cover_image,content,published_at,updated_at&status=eq.published&slug=not.is.null&order=published_at.desc`,
  {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Accept: "application/json"
    }
  }
);

if (!response.ok) {
  throw new Error(`Supabase returned ${response.status}: ${await response.text()}`);
}

const posts = await response.json();
if (!Array.isArray(posts)) throw new Error("Supabase returned an unexpected response.");

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function safeSlug(value) {
  const slug = String(value || "");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(`Unsafe or unsupported article slug: ${slug}`);
  }
  return slug;
}

function sanitizeRichText(value) {
  return sanitizeHtml(String(value || ""), {
    allowedTags: ["b", "strong", "i", "em", "u", "s", "a", "ul", "ol", "li", "br", "p", "div", "h2", "h3", "blockquote", "pre", "code", "sub", "sup"],
    allowedAttributes: { a: ["href", "target", "rel"], "*": ["style"] },
    allowedStyles: {
      "*": {
        "text-align": [/^(left|center|right|justify)$/],
        "line-height": [/^(?:[1-3](?:\.\d+)?|[1-3]00%)$/]
      }
    },
    allowedSchemes: ["http", "https"],
    transformTags: {
      a: (tagName, attributes) => ({
        tagName: "a",
        attribs: {
          href: safeUrl(attributes.href) || "#",
          target: "_blank",
          rel: "noopener noreferrer"
        }
      })
    }
  });
}

function textBlock(block) {
  if (block?.format === "html") return sanitizeRichText(block.text);
  return escapeHTML(block?.text || "");
}

function alignment(block) {
  return ["left", "center", "right", "justify"].includes(block?.align)
    ? ` style="text-align:${block.align}"`
    : "";
}

function renderBlock(block) {
  if (!block || typeof block !== "object") return "";
  const text = textBlock(block);
  if (block.type === "heading") return `<h2${alignment(block)}>${text}</h2>`;
  if (block.type === "quote") return `<blockquote${alignment(block)}>${text}</blockquote>`;
  if (block.type === "code") return `<pre><code>${escapeHTML(block.text || "")}</code></pre>`;
  if (block.type === "list") {
    if (block.format === "html") return `<div class="article-list"${alignment(block)}>${sanitizeRichText(block.text)}</div>`;
    const items = String(block.text || "").split("\n").filter(Boolean)
      .map(item => `<li>${escapeHTML(item)}</li>`).join("");
    return `<ul${alignment(block)}>${items}</ul>`;
  }
  if (block.type === "image") {
    const url = safeUrl(block.url);
    if (!url) return "";
    const caption = block.text ? `<figcaption>${escapeHTML(block.text)}</figcaption>` : "";
    return `<figure><img src="${escapeHTML(url)}" alt="${escapeHTML(block.alt || "")}" loading="lazy">${caption}</figure>`;
  }
  if (block.type === "link") {
    const url = safeUrl(block.url);
    return url ? `<p><a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(block.text || url)}</a></p>` : "";
  }
  if (block.format === "html") return `<div class="rich-paragraph"${alignment(block)}>${text}</div>`;
  return `<p${alignment(block)}>${text}</p>`;
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en", {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC"
  }).format(new Date(value));
}

function readingTime(content) {
  const text = (Array.isArray(content) ? content : []).map(block => {
    if (!block) return "";
    if (block.format === "html") return String(block.text || "").replace(/<[^>]*>/g, " ");
    return [block.text, block.alt].filter(Boolean).join(" ");
  }).join(" ");
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

function jsonForHTML(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function articlePage(post) {
  const slug = safeSlug(post.slug);
  const url = `${SITE_URL}/writing/${slug}/`;
  const title = post.title || "Untitled";
  const description = post.excerpt || post.subtitle || "Writing by Pranjal Raut.";
  const cover = safeUrl(post.cover_image) || `${SITE_URL}/images/pranjal.jpg`;
  const date = post.published_at || post.updated_at || new Date().toISOString();
  const modified = post.updated_at || date;
  const content = (Array.isArray(post.content) ? post.content : []).map(renderBlock).join("\n");
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    image: [cover],
    datePublished: date,
    dateModified: modified,
    author: { "@type": "Person", name: "Pranjal Raut", url: SITE_URL },
    publisher: { "@type": "Person", name: "Pranjal Raut", url: SITE_URL },
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="${escapeHTML(description)}">
  <meta name="theme-color" content="#f5f1e9">
  <title>${escapeHTML(title)} — Pranjal Raut</title>
  <link rel="canonical" href="${escapeHTML(url)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Pranjal Raut">
  <meta property="og:title" content="${escapeHTML(title)}">
  <meta property="og:description" content="${escapeHTML(description)}">
  <meta property="og:url" content="${escapeHTML(url)}">
  <meta property="og:image" content="${escapeHTML(cover)}">
  <meta property="og:image:alt" content="Cover image for ${escapeHTML(title)}">
  <meta property="article:published_time" content="${escapeHTML(date)}">
  <meta property="article:modified_time" content="${escapeHTML(modified)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHTML(title)}">
  <meta name="twitter:description" content="${escapeHTML(description)}">
  <meta name="twitter:image" content="${escapeHTML(cover)}">
  <script type="application/ld+json">${jsonForHTML(structuredData)}</script>
  <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/writing.css">
</head>
<body>
<div class="shell">
  <header class="nav">
    <a class="logo" href="/">PR<span>.</span></a>
    <button class="menu" aria-label="Toggle navigation" aria-expanded="false">Menu</button>
    <nav class="links" aria-label="Main navigation">
      <a href="/">Home</a><a href="/research.html">Research</a><a href="/emosphere.html">EmoSphere</a>
      <a href="/citogen.html">CITOGEN</a><a href="/journey.html">Journey</a><a class="active" href="/notes.html">Writing</a><a href="/contact.html">Contact</a>
    </nav>
    <a class="nav-cta" href="/contact.html">Get in touch <span>↗</span></a>
  </header>
  <main class="article-page">
    <a class="back-link" href="/notes.html">← Back to Writing</a>
    <article class="public-article">
      <p class="writing-meta">${escapeHTML(post.category || "Notes")} · ${escapeHTML(formatDate(date))} · ${escapeHTML(readingTime(post.content))}</p>
      <h1>${escapeHTML(title)}</h1>
      ${post.subtitle ? `<p class="article-subtitle">${escapeHTML(post.subtitle)}</p>` : ""}
      <p class="article-date">By Pranjal Raut</p>
      ${safeUrl(post.cover_image) ? `<img class="article-cover" src="${escapeHTML(safeUrl(post.cover_image))}" alt="Cover image for ${escapeHTML(title)}">` : ""}
      <div class="article-content">${content}</div>
    </article>
  </main>
  <footer>
    <div><a class="logo" href="/">PR<span>.</span></a><p>Independent research in intelligent systems.</p></div>
    <div class="foot-links"><span>© <span data-year></span> Pranjal Raut</span><a href="mailto:pranjal.raut@deerwalk.edu.np">Email</a><a href="https://www.linkedin.com/in/pranjal-raut-39a025264/" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a></div>
  </footer>
</div>
<script src="/script.js" defer></script>
</body>
</html>`;
}

const previous = await readFile(MANIFEST_PATH, "utf8").catch(() => "[]");
let previousSlugs = [];
try { previousSlugs = JSON.parse(previous); } catch {}
const currentSlugs = [];

for (const post of posts) {
  const slug = safeSlug(post.slug);
  currentSlugs.push(slug);
  const directory = path.join(OUTPUT_ROOT, slug);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "index.html"), articlePage(post), "utf8");
}

for (const oldSlug of previousSlugs) {
  if (!currentSlugs.includes(oldSlug) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(oldSlug)) {
    await rm(path.join(OUTPUT_ROOT, oldSlug), { recursive: true, force: true });
  }
}

await writeFile(MANIFEST_PATH, JSON.stringify(currentSlugs.sort(), null, 2) + "\n", "utf8");

const staticPaths = [
  "/", "/research.html", "/emosphere.html", "/citogen.html",
  "/journey.html", "/notes.html", "/contact.html"
];
const sitemapEntries = [
  ...staticPaths.map(url => ({ url: `${SITE_URL}${url}`, lastmod: null })),
  ...posts.map(post => ({
    url: `${SITE_URL}/writing/${safeSlug(post.slug)}/`,
    lastmod: post.updated_at || post.published_at || null
  }))
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries.map(entry => `  <url><loc>${escapeHTML(entry.url)}</loc>${entry.lastmod ? `<lastmod>${new Date(entry.lastmod).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
await writeFile("sitemap.xml", sitemap, "utf8");
console.log(`Generated ${posts.length} published article page(s) and sitemap.xml.`);
