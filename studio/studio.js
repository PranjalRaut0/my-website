import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://pkrovnrhbcxxjkpovpwk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_g3WoRQZpDSRsoTlSPXeUEg_wEaK5j5g";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const form = document.querySelector("#login-form");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const loginButton = document.querySelector("#login-button");
const message = document.querySelector("#login-message");
const sessionPanel = document.querySelector("#session-panel");
const signedInEmail = document.querySelector("#signed-in-email");
const signoutButton = document.querySelector("#signout-button");

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
}

function showSession(email) {
  form.hidden = true;
  sessionPanel.hidden = false;
  signedInEmail.textContent = email || "Authenticated account";
}

function showLogin() {
  form.hidden = false;
  sessionPanel.hidden = true;
  passwordInput.value = "";
}

async function checkSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    showMessage("Could not check your session. Please try signing in again.", true);
    return;
  }
  if (data.session) showSession(data.session.user.email);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginButton.disabled = true;
  loginButton.textContent = "Signing in…";
  showMessage("");

  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailInput.value.trim(),
    password: passwordInput.value
  });

  loginButton.disabled = false;
  loginButton.innerHTML = 'Sign in <span aria-hidden="true">↗</span>';

  if (error) {
    showMessage("Sign-in failed. Check your email and password, then try again.", true);
    return;
  }

  showSession(data.user.email);
});

signoutButton.addEventListener("click", async () => {
  signoutButton.disabled = true;
  const { error } = await supabase.auth.signOut();
  signoutButton.disabled = false;
  if (error) {
    const panelMessage = sessionPanel.querySelector(".message");
    panelMessage.textContent = "Could not sign out. Please try again.";
    return;
  }
  showLogin();
  showMessage("You have been signed out.");
});

checkSession();
