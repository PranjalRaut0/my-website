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

function sanitizeRichHTML(value) {
  const parsed = new DOMParser().parseFromString(String(value || ""), "text/html");
  const allowed = new Set(["B", "STRONG", "I", "EM", "U", "S", "A", "UL", "OL", "LI", "BR", "P", "DIV", "H2", "H3", "BLOCKQUOTE", "PRE", "CODE", "SUB", "SUP"]);
  const blockTags = new Set(["P", "DIV", "H2", "H3", "LI", "BLOCKQUOTE"]);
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
      } else {
        const sourceStyle = child.getAttribute("style") || "";
        const align = (sourceStyle.match(/text-align\s*:\s*(left|center|right|justify)/i) || [])[1]?.toLowerCase()
          || (child.getAttribute("align") || "").toLowerCase();
        const lineHeight = (sourceStyle.match(/line-height\s*:\s*([0-3](?:\.\d+)?|[0-3]00%)/i) || [])[1];
        [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
        if (blockTags.has(child.tagName)) {
          if (["left", "center", "right", "justify"].includes(align)) child.style.textAlign = align;
          const lineHeightValue = lineHeight?.endsWith("%") ? Number.parseFloat(lineHeight) / 100 : Number.parseFloat(lineHeight);
          if (lineHeight && lineHeightValue >= 1 && lineHeightValue <= 3.5) child.style.lineHeight = lineHeight;
        }
      }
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
  } else element = block.format === "html" ? document.createElement("div") : document.createElement("p");

  if (block.format === "html") element.classList.add("rich-paragraph");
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

  document.title = `${data.title || "Writing"} — Pranjal Raut`;
  const description = data.excerpt || data.subtitle || "Writing by Pranjal Raut.";
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
  const canonicalUrl = `https://www.pranjalraut.com.np/writing/${encodeURIComponent(slug)}/`;
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.append(canonical);
  }
  canonical.href = canonicalUrl;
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