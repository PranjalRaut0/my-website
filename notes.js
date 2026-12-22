import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const supabase = createClient(
  "https://pkrovnrhbcxxjkpovpwk.supabase.co",
  "sb_publishable_g3WoRQZpDSRsoTlSPXeUEg_wEaK5j5g"
);
const list = document.querySelector("#writing-list");
const status = document.querySelector("#archive-status");

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en", { year: "numeric", month: "long", day: "numeric" }).format(new Date(value));
}

function renderPost(post) {
  const card = document.createElement("article");
  card.className = "writing-card";
  const meta = document.createElement("p");
  meta.className = "writing-meta";
  meta.textContent = [post.category || "Notes", formatDate(post.published_at)].filter(Boolean).join(" · ");
  const heading = document.createElement("h2");
  const link = document.createElement("a");
  link.href = `/writing.html?slug=${encodeURIComponent(post.slug)}`;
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
  const { data, error } = await supabase
    .from("posts")
    .select("id,title,slug,category,excerpt,published_at")
    .eq("status", "published")
    .not("slug", "is", null)
    .order("published_at", { ascending: false });

  if (error) {
    status.textContent = "The writing archive is temporarily unavailable. Please try again later.";
    return;
  }
  if (!data?.length) {
    status.textContent = "No public writing has been published yet. New entries will appear here.";
    return;
  }
  status.remove();
  data.forEach(post => list.append(renderPost(post)));
}

loadArchive();