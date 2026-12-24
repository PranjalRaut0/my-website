import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const supabase = createClient(
  "https://pkrovnrhbcxxjkpovpwk.supabase.co",
  "sb_publishable_g3WoRQZpDSRsoTlSPXeUEg_wEaK5j5g"
);
const params = new URLSearchParams(location.search);
const slug = params.get("slug");
const status = document.querySelector("#article-status");
const body = document.querySelector("#article-body");

function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
}

function setMeta(attribute, key, value) {
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  element.setAttribute("content", value);
}

function setArticleSEO(article, canonicalUrl) {
  const title = `${article.title || "Writing"} — Pranjal Raut`;
  const description = article.excerpt || article.subtitle || "Writing by Pranjal Raut.";
  const image = safeHttpUrl(article.cover_image);
  const absoluteUrl = new URL(canonicalUrl, window.location.origin).href;

  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
  setMeta("property", "og:type", "article");
  setMeta("property", "og:site_name", "Pranjal Raut");
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:url", absoluteUrl);
  if (image) setMeta("property", "og:image", image);
  setMeta("name", "twitter:card", image ? "summary_large_image" : "summary");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  if (image) setMeta("name", "twitter:image", image);

  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.append(canonical);
  }
  canonical.href = absoluteUrl;

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": article.title || "Writing",
    "description": description,
    "url": absoluteUrl,
    "mainEntityOfPage": { "@type": "WebPage", "@id": absoluteUrl },
    "author": { "@type": "Person", "name": "Pranjal Raut", "url": "https://pranjalraut.com.np/" },
    "publisher": { "@type": "Person", "name": "Pranjal Raut", "url": "https://pranjalraut.com.np/" },
    "datePublished": article.published_at,
    "articleSection": article.category || "Writing"
  };
  if (image) structuredData.image = [image];
  let schema = document.querySelector("#article-structured-data");
  if (!schema) {
    schema = document.createElement("script");
    schema.id = "article-structured-data";
    schema.type = "application/ld+json";
    document.head.append(schema);
  }
  schema.textContent = JSON.stringify(structuredData);
}

function sanitizeRichHTML(value) {
  const parsed = new DOMParser().parseFromString(String(value || ""), "text/html");
  const allowed = new Set(["B", "STRONG", "I", "EM", "A", "UL", "OL", "LI", "BR"]);
  function clean(node) {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) return;
      if (child.nodeType !== Node.ELEMENT_NODE) { child.remove(); return; }
      if (!allowed.has(child.tagName)) { clean(child); child.replaceWith(...child.childNodes); return; }
      if (child.tagName === "A") {
        const href = safeHttpUrl(child.getAttribute("href") || "");
        [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
        if (href) { child.setAttribute("href", href); child.setAttribute("target", "_blank"); child.setAttribute("rel", "noopener noreferrer"); }
        else { clean(child); child.replaceWith(...child.childNodes); return; }
      } else [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
      clean(child);
    });
  }
  clean(parsed.body);
  return parsed.body.innerHTML;
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
}
function blockHTML(block) {
  if (block.format === "html") return sanitizeRichHTML(block.text || "");
  if (block.type === "list") return `<ul>${(block.text || "").split("\n").filter(Boolean).map(item => `<li>${escapeHTML(item)}</li>`).join("") || "<li><br></li>"}</ul>`;
  return escapeHTML(block.text || "");
}
function addFormattingControls(wrapper, content, block) {
  const toolbar = document.createElement("div");
  toolbar.className = "inline-format-toolbar";
  [["B","Bold","bold"],["I","Italic","italic"],["• List","Bullet list","insertUnorderedList"],["1. List","Numbered list","insertOrderedList"]].forEach(([label,title,command]) => {
    const button = document.createElement("button");
    button.type = "button"; button.textContent = label; button.title = title; button.setAttribute("aria-label",title);
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => { content.focus(); document.execCommand(command,false); block.format="html"; block.text=sanitizeRichHTML(content.innerHTML); scheduleSave(); });
    toolbar.append(button);
  });
  const link = document.createElement("button");
  link.type="button"; link.textContent="Link"; link.title="Insert link";
  link.addEventListener("mousedown",event=>event.preventDefault());
  link.addEventListener("click",()=>{ content.focus(); const value=prompt("Paste the link URL (https://…)"); if(!value)return; const url=safeHttpUrl(value.trim()); if(!url){alert("Please use a valid HTTP or HTTPS link URL.");return;} document.execCommand("createLink",false,url); block.format="html"; block.text=sanitizeRichHTML(content.innerHTML); scheduleSave(); });
  toolbar.append(link); wrapper.append(toolbar);
}
function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en", { year: "numeric", month: "long", day: "numeric" }).format(new Date(value));
}

function readingTime(content) {
  const text = (Array.isArray(content) ? content : []).map(block => {
    if (!block) return "";
    if (block.format === "html") return new DOMParser().parseFromString(block.text || "", "text/html").body.textContent || "";
    return [block.text, block.alt].filter(Boolean).join(" ");
  }).join(" ");
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

function appendBlock(container, block) {
  let element;
  if (block.type === "heading") element = document.createElement("h2");
  else if (block.type === "quote") element = document.createElement("blockquote");
  else if (block.type === "code") element = document.createElement("pre");
  else if (block.type === "image") {
    element = document.createElement("figure");
    const image = document.createElement("img");
    image.src = safeHttpUrl(block.url) || "";
    image.alt = block.alt || "";
    image.loading = "lazy";
    element.append(image);
    if (block.text) {
      const caption = document.createElement("figcaption");
      caption.textContent = block.text;
      element.append(caption);
    }
    container.append(element);
    return;
  } else if (block.type === "link") {
    element = document.createElement("p");
    const anchor = document.createElement("a");
    anchor.href = safeHttpUrl(block.url) || "#";
    anchor.textContent = block.text || block.url || "Link";
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    element.append(anchor);
    container.append(element);
    return;
  } else if (block.type === "list") {
    element = document.createElement("div");
    if (block.format === "html") element.innerHTML = sanitizeRichHTML(block.text || "");
    else {
      const list = document.createElement("ul");
      (block.text || "").split("\n").filter(Boolean).forEach(line => {
        const item = document.createElement("li");
        item.textContent = line;
        list.append(item);
      });
      element.append(list);
    }
    if (["left", "center", "right", "justify"].includes(block.align)) element.style.textAlign = block.align;
    container.append(element);
    return;
  } else element = document.createElement("p");

  if (block.format === "html") element.innerHTML = sanitizeRichHTML(block.text || "");
  else element.textContent = block.text || "";
  if (["left", "center", "right", "justify"].includes(block.align)) element.style.textAlign = block.align;
  container.append(element);
}

async function loadArticle() {
  if (!slug) {
    status.textContent = "This article link is incomplete.";
    return;
  }
  const { data, error } = await supabase
    .from("posts")
    .select("title,subtitle,category,excerpt,cover_image,content,published_at")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error || !data) {
    status.textContent = "This article could not be found. It may have been unpublished or the link may be incorrect.";
    return;
  }

  const canonicalUrl = `/writing.html?slug=${encodeURIComponent(slug)}`;
  setArticleSEO(data, canonicalUrl);
  document.querySelector("#article-category").textContent = data.category || "Notes";
  document.querySelector("#article-title").textContent = data.title || "Untitled";
  document.querySelector("#article-subtitle").textContent = data.subtitle || "";
  document.querySelector("#article-date").textContent = [formatDate(data.published_at), readingTime(data.content)].filter(Boolean).join(" · ");
  const cover = document.querySelector("#article-cover");
  const safeCover = safeHttpUrl(data.cover_image);
  if (safeCover) {
    cover.src = safeCover;
    cover.hidden = false;
  }
  const content = document.querySelector("#article-content");
  (Array.isArray(data.content) ? data.content : []).forEach(block => appendBlock(content, block));
  status.remove();
  body.hidden = false;
}

loadArticle();