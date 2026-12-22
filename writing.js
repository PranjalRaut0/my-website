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

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en", { year: "numeric", month: "long", day: "numeric" }).format(new Date(value));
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
    element = document.createElement("ul");
    (block.text || "").split("\n").filter(Boolean).forEach(line => {
      const item = document.createElement("li");
      item.textContent = line;
      element.append(item);
    });
    container.append(element);
    return;
  } else element = document.createElement("p");
  element.textContent = block.text || "";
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
  document.querySelector('meta[name="description"]')?.setAttribute("content", data.excerpt || data.subtitle || "Writing by Pranjal Raut.");
  document.querySelector("#article-category").textContent = data.category || "Notes";
  document.querySelector("#article-title").textContent = data.title || "Untitled";
  document.querySelector("#article-subtitle").textContent = data.subtitle || "";
  document.querySelector("#article-date").textContent = formatDate(data.published_at);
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