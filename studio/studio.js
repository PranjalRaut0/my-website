import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://pkrovnrhbcxxjkpovpwk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_g3WoRQZpDSRsoTlSPXeUEg_wEaK5j5g";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const form = document.querySelector("#login-form");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const loginButton = document.querySelector("#login-button");
const loginMessage = document.querySelector("#login-message");
const dashboardMessage = document.querySelector("#dashboard-message");
const signedInEmail = document.querySelector("#signed-in-email");
const signoutButton = document.querySelector("#signout-button");
const refreshButton = document.querySelector("#refresh-button");
const postsList = document.querySelector("#posts-list");
const searchInput = document.querySelector("#writing-search");
const filterButtons = [...document.querySelectorAll("[data-filter]")];

let posts = [];
let activeFilter = "active";

function setMessage(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle("error", isError);
}

function showLogin() {
  loginView.hidden = false;
  dashboardView.hidden = true;
  passwordInput.value = "";
}

function showDashboard(email) {
  loginView.hidden = true;
  dashboardView.hidden = false;
  signedInEmail.textContent = email || "Authenticated account";
  loadPosts();
}

function formatDate(value) {
  if (!value) return "Not dated";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));
}

async function deletePost(post) {
  const title = post.title || "Untitled";
  if (!window.confirm(`Permanently delete “${title}”? This cannot be undone.`)) return;

  const button = postsList.querySelector(`[data-delete-id="${CSS.escape(post.id)}"]`);
  if (button) button.disabled = true;
  setMessage(dashboardMessage, `Deleting “${title}”…`);

  const { error } = await supabase.from("posts").delete().eq("id", post.id);
  if (error) {
    if (button) button.disabled = false;
    setMessage(dashboardMessage, error.message || "Could not delete this post.", true);
    return;
  }

  posts = posts.filter(item => item.id !== post.id);
  renderCounts();
  renderPosts();
  setMessage(dashboardMessage, `“${title}” was permanently deleted.`);
}

function renderPosts() {
  const query = (searchInput?.value || "").trim().toLocaleLowerCase();
  const filteredPosts = activeFilter === "all"
    ? posts
    : activeFilter === "active"
      ? posts.filter(post => ["idea", "draft", "ready"].includes(post.status))
      : posts.filter(post => post.status === activeFilter);
  const visiblePosts = filteredPosts.filter(post =>
    !query || [post.title, post.category, post.status].some(value => String(value || "").toLocaleLowerCase().includes(query))
  );
  postsList.replaceChildren();

  if (!visiblePosts.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    if (query) empty.textContent = `No writing matched “${query}”. Try another search.`;
    else if (activeFilter === "active") empty.textContent = "Nothing in progress yet. Start with an idea or a new draft.";
    else if (activeFilter === "all") empty.textContent = "Your notebook is empty. Start by saving an idea or opening a draft.";
    else empty.textContent = `No ${activeFilter === "ready" ? "ready-to-publish" : activeFilter} entries yet.`;
    postsList.append(empty);
    return;
  }

  visiblePosts.forEach(post => {
    const row = document.createElement("article");
    row.className = "post-row";
    row.tabIndex = 0;
    row.setAttribute("role", "link");
    row.setAttribute("aria-label", `Edit ${post.title || "Untitled"}`);
    row.addEventListener("click", () => { location.href = `/studio/editor.html?id=${encodeURIComponent(post.id)}`; });
    row.addEventListener("keydown", event => {
      if (event.target !== row) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        location.href = `/studio/editor.html?id=${encodeURIComponent(post.id)}`;
      }
    });

    const details = document.createElement("div");
    details.className = "post-details";
    const title = document.createElement("div");
    title.className = "post-title";
    title.textContent = post.title || "Untitled";
    const meta = document.createElement("p");
    meta.className = "post-meta";
    meta.textContent = `${post.category || "Notes"} · Updated ${formatDate(post.updated_at)}`;
    details.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "post-row-actions";
    const status = document.createElement("span");
    status.className = "status-label";
    status.textContent = post.status;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-post-button";
    remove.textContent = "Delete";
    remove.dataset.deleteId = post.id;
    remove.setAttribute("aria-label", `Delete ${post.title || "Untitled"}`);
    remove.addEventListener("click", event => {
      event.stopPropagation();
      deletePost(post);
    });
    actions.append(status, remove);
    row.append(details, actions);
    postsList.append(row);
  });
}

function renderCounts() {
  ["idea", "draft", "ready", "published"].forEach(status => {
    document.querySelector(`#count-${status}`).textContent = posts.filter(post => post.status === status).length;
  });
}

async function loadPosts() {
  setMessage(dashboardMessage, "Loading your writing…");
  refreshButton.disabled = true;
  const { data, error } = await supabase
    .from("posts")
    .select("id,title,category,status,updated_at,created_at")
    .order("updated_at", { ascending: false });

  refreshButton.disabled = false;
  if (error) {
    setMessage(dashboardMessage, error.message, true);
    postsList.replaceChildren();
    return;
  }

  posts = data || [];
  renderCounts();
  renderPosts();
  setMessage(dashboardMessage, posts.length ? `${posts.length} entries in your notebook.` : "No entries yet.");
}

async function createEntry(status) {
  const button = status === "idea" ? document.querySelector("#new-idea-button") : document.querySelector("#new-draft-button");
  button.disabled = true;
  const { data, error } = await supabase.from("posts").insert({ title: "Untitled", status }).select().single();
  button.disabled = false;
  if (error) {
    setMessage(dashboardMessage, error.message, true);
    return;
  }
  location.href = `/studio/editor.html?id=${encodeURIComponent(data.id)}`;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  loginButton.disabled = true;
  loginButton.textContent = "Signing in…";
  setMessage(loginMessage, "");

  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailInput.value.trim(),
    password: passwordInput.value
  });

  loginButton.disabled = false;
  loginButton.innerHTML = 'Sign in <span aria-hidden="true">↗</span>';
  if (error) {
    setMessage(loginMessage, error.message || "Sign-in failed. Please try again.", true);
    return;
  }
  showDashboard(data.user.email);
});

signoutButton.addEventListener("click", async () => {
  signoutButton.disabled = true;
  const { error } = await supabase.auth.signOut();
  signoutButton.disabled = false;
  if (error) {
    setMessage(dashboardMessage, error.message, true);
    return;
  }
  showLogin();
});

refreshButton.addEventListener("click", loadPosts);
searchInput?.addEventListener("input", renderPosts);
document.querySelector("#new-idea-button").addEventListener("click", () => createEntry("idea"));
document.querySelector("#new-draft-button").addEventListener("click", () => createEntry("draft"));

filterButtons.forEach(button => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    filterButtons.forEach(item => {
      const selected = item === button;
      item.classList.toggle("active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    renderPosts();
  });
});

async function checkSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    setMessage(loginMessage, error.message, true);
    return;
  }
  if (data.session) showDashboard(data.session.user.email);
  else showLogin();
}

checkSession();
