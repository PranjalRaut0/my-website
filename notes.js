import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const supabase = createClient(
  "https://pkrovnrhbcxxjkpovpwk.supabase.co",
  "sb_publishable_g3WoRQZpDSRsoTlSPXeUEg_wEaK5j5g"
);
const list = document.querySelector("#writing-list");
const status = document.querySelector("#archive-status");
const featuredSection = document.querySelector("#featured-section");
const featuredContainer = document.querySelector("#featured-writing");
const archiveSection = document.querySelector("#archive-section");
const categoryFilters = document.querySelector("#category-filters");
const allCategoryCount = document.querySelector("#all-category-count");
let publishedPosts = [];
let activeCategory = "all";
let featuredPostId = null;

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en", { year: "numeric", month: "long", day: "numeric" }).format(new Date(value));
}

function articleUrl(post) {
  return `/writing/${encodeURIComponent(post.slug)}/`;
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

function renderFeatured(post) {
  const card = document.createElement("article");
  card.className = "featured-card";

  const imageLink = document.createElement("a");
  imageLink.className = "featured-image-link";
  imageLink.href = articleUrl(post);
  imageLink.setAttribute("aria-label", `Read ${post.title || "featured article"}`);

  if (post.cover_image && /^https?:\/\//i.test(post.cover_image)) {
    const image = document.createElement("img");
    image.src = post.cover_image;
    image.alt = post.title ? `Cover image for ${post.title}` : "Featured article cover";
    image.loading = "lazy";
    imageLink.append(image);
    card.append(imageLink);
  }

  const body = document.createElement("div");
  body.className = "featured-copy";
  const label = document.createElement("p");
  label.className = "featured-label";
  label.textContent = post.is_featured ? "Pinned writing" : "Latest essay";
  const meta = document.createElement("p");
  meta.className = "writing-meta";
  meta.textContent = [post.category || "Notes", formatDate(post.published_at), readingTime(post.content)].filter(Boolean).join(" · ");
  const heading = document.createElement("h2");
  const link = document.createElement("a");
  link.href = articleUrl(post);
  link.textContent = post.title || "Untitled";
  heading.append(link);
  body.append(label, meta, heading);
  if (post.subtitle) {
    const subtitle = document.createElement("p");
    subtitle.className = "featured-subtitle";
    subtitle.textContent = post.subtitle;
    body.append(subtitle);
  }
  if (post.excerpt) {
    const excerpt = document.createElement("p");
    excerpt.className = "writing-excerpt";
    excerpt.textContent = post.excerpt;
    body.append(excerpt);
  }
  const read = document.createElement("a");
  read.className = "text-link";
  read.href = articleUrl(post);
  read.textContent = "Read the essay ↗";
  body.append(read);
  card.append(body);
  return card;
}

function renderPost(post) {
  const card = document.createElement("article");
  card.className = "writing-card";
  const meta = document.createElement("p");
  meta.className = "writing-meta";
  meta.textContent = [post.category || "Notes", formatDate(post.published_at), readingTime(post.content)].filter(Boolean).join(" · ");
  const heading = document.createElement("h2");
  const link = document.createElement("a");
  link.href = articleUrl(post);
  link.textContent = post.title || "Untitled";
  heading.append(link);
  const excerpt = document.createElement("p");
  excerpt.className = "writing-excerpt";
  excerpt.textContent = post.excerpt || "";
  const read = document.createElement("a");
  read.className = "text-link";
  read.href = link.href;
  read.textContent = "Read article ↗";
  card.append(meta, heading);
  if (post.excerpt) card.append(excerpt);
  card.append(read);
  return card;
}

async function loadArchive() {
  let { data, error } = await supabase
    .from("posts")
    .select("id,title,slug,category,subtitle,excerpt,cover_image,content,published_at,is_featured")
    .eq("status", "published")
    .not("slug", "is", null)
    .order("published_at", { ascending: false });

  // Keep the public archive readable if the database migration has not yet been applied.
  if (error && /is_featured|column/i.test(error.message || "")) {
    const fallback = await supabase
      .from("posts")
      .select("id,title,slug,category,subtitle,excerpt,cover_image,content,published_at")
      .eq("status", "published")
      .not("slug", "is", null)
      .order("published_at", { ascending: false });
    data = (fallback.data || []).map(post => ({ ...post, is_featured: false }));
    error = fallback.error;
  }

  if (error) {
    status.textContent = "The writing archive is temporarily unavailable. Please try again later.";
    return;
  }
  if (!data?.length) {
    status.textContent = "No public writing has been published yet. New entries will appear here.";
    return;
  }

  publishedPosts = data;
  const pinnedPost = data.find(post => post.is_featured) || data[0];
  featuredPostId = pinnedPost.id;
  featuredContainer.replaceChildren(renderFeatured(pinnedPost));
  allCategoryCount.textContent = String(data.length);
  status.textContent = `${data.length} published ${data.length === 1 ? "article" : "articles"}.`;
  renderCategoryFilters();
  renderArchive();
}


function renderCategoryFilters() {
  const counts = new Map();
  publishedPosts.forEach(post => {
    const category = (post.category || "Notes").trim() || "Notes";
    counts.set(category, (counts.get(category) || 0) + 1);
  });
  [...categoryFilters.querySelectorAll("[data-category]:not([data-category='all'])")].forEach(button => button.remove());
  [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).forEach(([category, count]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "category-filter";
    button.dataset.category = category;
    button.setAttribute("aria-pressed", "false");
    button.append(document.createTextNode(category));
    const number = document.createElement("span");
    number.textContent = String(count);
    button.append(number);
    categoryFilters.append(button);
  });
  categoryFilters.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      activeCategory = button.dataset.category;
      categoryFilters.querySelectorAll("[data-category]").forEach(item => {
        const active = item.dataset.category === activeCategory;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      renderArchive();
    });
  });
}

function renderArchive() {
  list.replaceChildren();
  const filtered = activeCategory === "all"
    ? publishedPosts
    : publishedPosts.filter(post => (post.category || "Notes").trim() === activeCategory);
  const featuredPost = filtered.find(post => post.id === featuredPostId);
  featuredSection.hidden = !featuredPost;
  const archivePosts = filtered.filter(post => post.id !== featuredPostId);
  archiveSection.hidden = archivePosts.length === 0;
  archivePosts.forEach(post => list.append(renderPost(post)));
}
loadArchive();