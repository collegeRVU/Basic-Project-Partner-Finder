import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, onAuthStateChanged, signOut, updateProfile,
  EmailAuthProvider, reauthenticateWithCredential, verifyBeforeUpdateEmail, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, getDocs, query, where,
  addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* 1. Firebase setup */
const firebaseConfig = {
  apiKey: "AIzaSyDIH7_hmnWw3EbNWiT86Ttda-V86P2Yves",
  authDomain: "project-patner-finder.firebaseapp.com",
  projectId: "project-patner-finder",
  storageBucket: "project-patner-finder.firebasestorage.app",
  messagingSenderId: "80084049814",
  appId: "1:80084049814:web:f7a22c1fc45d3daaf207b7",
  measurementId: "G-29GR54P272"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* 2. Helpers & Constants */
const $ = (id) => document.getElementById(id);
const setText = (id, v) => { const el = $(id); if (el) el.textContent = v; };
const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
const getVal = (id) => ($(id) ? $(id).value.trim() : "");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const splitList = (t, max) => t.split(",").map((x) => x.trim()).filter(Boolean).slice(0, max);
const normalizeBranch = (v) => (typeof v === "string" ? v.trim().replace(/^BTech CSE\b/i, "BTech CSE") : "");
const branchName = (v) => (v === "Other" ? "Others" : v);
const normalizeGithub = (v) => {
  const s = v.trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return /^(www\.)?github\.com\//i.test(s) ? `https://${s}` : `https://github.com/${s.replace(/^@/, "")}`;
};

const BRANCHES = [
  "BTech CSE", "BTech CSE AIML", "BTech CSE Data Science",
  "BTech CSE Cyber Security", "BTech CSE Electronics and Commnication", "Other"
];
const PROFILE_FIELDS = [
  "profileName", "profileUsn", "profileEmail", "profileDepartment", "profileBranch",
  "profileYear", "profileAvailable", "profileGithub", "profileLinkedin", "profileSkills", "profileAbout"
];

function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3200);
}

function friendlyError(err) {
  const map = {
    "auth/email-already-in-use": "An account already exists with this email.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/weak-password": "Choose a password with at least 6 characters.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/user-not-found": "No account was found for this email.",
    "auth/requires-recent-login": "Please sign out, log in again and retry.",
    "permission-denied": "You do not have permission to perform this action."
  };
  return map[err?.code] || err?.message || "Something went wrong. Please try again.";
}

/* 3. App State & Demo Tour Steps */
let currentUser = null;
let currentProfile = null;
let allStudents = [];
let sentRequests = new Map();
let incomingRequests = [];
let outgoingRequests = [];
let projects = [];
let pendingSignup = false;
let savedSnapshot = null;
let unsubSent = null;
let unsubRecv = null;
let unsubProj = null;
let demoMode = false;
let tourStep = null;

const TOUR_STEPS = [
  {
    title: "Login Page",
    desc: "Students sign in with their university email and password, toggle password visibility, or use Forgot password for a Firebase reset link.",
    view: "auth", authTab: "login", focusId: "authCard"
  },
  {
    title: "Create Account Page",
    desc: "New RV University students register using their full name, USN / Student ID, email, department, and year of study.",
    view: "auth", authTab: "signup", focusId: "authCard"
  },
  {
    title: "Student Dashboard",
    desc: "After signing in, students land on their personal workspace with quick links to discover teammates, browse branches, and edit their profile.",
    view: "app", page: "dashboard", focusId: "page-dashboard"
  },
  {
    title: "Find Students",
    desc: "Filter classmates by department, branch, year, availability status, or skill tags, then click Request Partner + to send a teammate invite.",
    view: "app", page: "students", focusId: "page-students"
  },
  {
    title: "Partner Requests & Partners",
    desc: "Incoming invites show up with live notification badges so students can accept or decline requests and view accepted partners' contact details.",
    view: "app", page: "requests", focusId: "page-requests"
  },
  {
    title: "Project Board & Collaboration",
    desc: "Post project ideas with required skills, join existing student teams with your role, and see top collaborators across RV University.",
    view: "app", page: "projects", focusId: "page-projects"
  }
];

const DEMO_DATA = {
  profile: {
    uid: "demo-user", name: "ULLAS U", usn: "1RVU23CSE042", email: "ullas.demo@rvu.edu.in",
    department: "School of Engineering", branch: "BTech CSE", year: "2nd Year", available: "open",
    github: "https://github.com/ullas-rvu", linkedin: "https://linkedin.com/in/ullas-rvu",
    skills: ["React", "Python", "Firebase", "UI Design"],
    about: "Building collaborative student web apps and AI tools at RV University."
  },
  students: [
    { uid: "d1", name: "Varun Gowda UN", email: "varun@rvu.edu.in", department: "School of Engineering", branch: "BTech CSE AIML", year: "1st Year", available: "open", github: "https://github.com/varun-rvu", linkedin: "", skills: ["Python", "TensorFlow", "Figma"], about: "Interested in ML prototypes and hackathon builds." },
    { uid: "d2", name: "Ananya Rao", email: "ananya@rvu.edu.in", department: "School of Engineering", branch: "BTech CSE Data Science", year: "2nd Year", available: "open", github: "https://github.com/ananya-rvu", linkedin: "https://linkedin.com/in/ananya-rvu", skills: ["SQL", "Pandas", "React"], about: "Exploring civic data dashboards and campus sustainability metrics." },
    { uid: "d3", name: "Rohan Verma", email: "rohan@rvu.edu.in", department: "School of Engineering", branch: "BTech CSE", year: "3rd Year", available: "open", github: "https://github.com/rohan-rvu", linkedin: "", skills: ["Node.js", "TypeScript", "Docker"], about: "Full-stack builder looking for teammates for semester capstone." },
    { uid: "d4", name: "Meera Nair", email: "meera@rvu.edu.in", department: "School of Engineering", branch: "BTech CSE Cyber Security", year: "4th Year", available: "full", github: "", linkedin: "https://linkedin.com/in/meera-rvu", skills: ["Linux", "Networking", "Go"], about: "Working on a passwordless campus auth tool." }
  ],
  incoming: [
    { id: "dr1", fromUid: "d1", fromName: "Varun Gowda UN", fromEmail: "varun@rvu.edu.in", fromDepartment: "School of Engineering", fromYear: "1st Year", toUid: "demo-user", toName: "ULLAS U", status: "pending" },
    { id: "dr2", fromUid: "d2", fromName: "Ananya Rao", fromEmail: "ananya@rvu.edu.in", fromDepartment: "School of Engineering", fromYear: "2nd Year", toUid: "demo-user", toName: "ULLAS U", status: "accepted" }
  ],
  outgoing: [
    { id: "dr3", fromUid: "demo-user", fromName: "ULLAS U", fromEmail: "ullas.demo@rvu.edu.in", fromDepartment: "School of Engineering", fromYear: "2nd Year", toUid: "d3", toName: "Rohan Verma", status: "pending" }
  ],
  projects: [
    { id: "dp1", title: "Smart Campus Attendance", description: "QR and face-check attendance prototype for RVU lab sessions.", skills: ["React", "Python", "OpenCV"], ownerUid: "d2", ownerName: "Ananya Rao", members: [{ uid: "d1", name: "Varun Gowda UN", role: "ML Developer" }] },
    { id: "dp2", title: "RVU Peer Notes Hub", description: "Searchable semester notes and past paper archive for juniors.", skills: ["HTML", "CSS", "Firebase"], ownerUid: "demo-user", ownerName: "ULLAS U", members: [{ uid: "d2", name: "Ananya Rao", role: "UI Designer" }] }
  ]
};

/* 4. Auth (Login / Signup / Reset / Logout) */
function switchAuth(mode) {
  const isLogin = mode === "login";
  $("loginForm").classList.toggle("hidden", !isLogin);
  $("signupForm").classList.toggle("hidden", isLogin);
  $("loginTab").classList.toggle("active", isLogin);
  $("signupTab").classList.toggle("active", !isLogin);
  setText("authTitle", isLogin ? "Welcome back" : "Create your account");
  setText("authSubtitle", isLogin ? "Sign in to continue to your student workspace." : "Join the RV University student project community.");
  setText("authError", "");
}

$("loginTab").addEventListener("click", () => switchAuth("login"));
$("signupTab").addEventListener("click", () => switchAuth("signup"));

document.querySelectorAll(".eye-btn").forEach((btn) =>
  btn.addEventListener("click", () => {
    const input = btn.parentElement.querySelector("input");
    input.type = input.type === "password" ? "text" : "password";
  })
);

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  setText("authError", "");
  try {
    await signInWithEmailAndPassword(auth, getVal("loginEmail"), $("loginPassword").value);
    closeTour(false);
    toast("Login successful.");
  } catch (err) {
    setText("authError", friendlyError(err));
  }
});

$("signupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  setText("authError", "");
  const name = getVal("signupName"), usn = getVal("signupUsn"), email = getVal("signupEmail");
  const department = $("signupDepartment").value, year = $("signupYear").value, password = $("signupPassword").value;
  if (!name || !usn || !email || !department || !year || !password) return setText("authError", "Please fill in all fields.");

  pendingSignup = true;
  let cred = null;
  try {
    cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid, name, usn, email, department, branch: "", year,
      available: "open", github: "", linkedin: "", skills: [], about: "",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    pendingSignup = false;
    closeTour(false);
    await handleSignedIn(cred.user);
    toast("Your account has been created.");
  } catch (err) {
    pendingSignup = false;
    if (cred?.user) { closeTour(false); await handleSignedIn(cred.user); toast(friendlyError(err)); }
    else setText("authError", friendlyError(err));
  }
});

$("forgotPassword").addEventListener("click", async () => {
  const email = getVal("loginEmail");
  if (!email) return setText("authError", "Enter your email address first.");
  try {
    await sendPasswordResetEmail(auth, email);
    toast("Password reset email sent.");
  } catch (err) {
    setText("authError", friendlyError(err));
  }
});

/* Guided Demo Tour */
function enterDemoWorkspace() {
  demoMode = true;
  allStudents = structuredClone(DEMO_DATA.students);
  incomingRequests = structuredClone(DEMO_DATA.incoming);
  outgoingRequests = structuredClone(DEMO_DATA.outgoing);
  projects = structuredClone(DEMO_DATA.projects);
  sentRequests = new Map(outgoingRequests.map((r) => [r.toUid, r.status]));
  showApp({ uid: DEMO_DATA.profile.uid, email: DEMO_DATA.profile.email, displayName: DEMO_DATA.profile.name }, structuredClone(DEMO_DATA.profile));
}

function clearTourHighlight() {
  document.querySelectorAll(".tour-focus").forEach((el) => el.classList.remove("tour-focus"));
}

function renderTourBar() {
  if (tourStep === null) {
    $("demoTourBar").classList.add("hidden");
    clearTourHighlight();
    return;
  }
  const step = TOUR_STEPS[tourStep];
  $("demoTourBar").classList.remove("hidden");
  setText("tourStepLabel", `DEMO TOUR · STEP ${tourStep + 1} OF ${TOUR_STEPS.length}`);
  setText("tourTitle", step.title);
  setText("tourDesc", step.desc);
  $("tourPrevBtn").disabled = tourStep === 0;
  setText("tourNextBtn", tourStep < TOUR_STEPS.length - 1 ? "Next step →" : "Explore Demo Workspace →");
  $("tourProgress").innerHTML = TOUR_STEPS.map((s, idx) =>
    `<button type="button" class="tour-dot ${idx === tourStep ? "active" : ""}" data-tour-dot="${idx}" aria-label="Step ${idx + 1}: ${esc(s.title)}"></button>`
  ).join("");
  clearTourHighlight();
  const target = $(step.focusId);
  if (target) target.classList.add("tour-focus");
}

function goToTourStep(idx) {
  const step = TOUR_STEPS[idx];
  if (!step) return;
  tourStep = idx;
  if (step.view === "auth") {
    if (demoMode) showAuth();
    switchAuth(step.authTab || "login");
  } else {
    if (!demoMode) enterDemoWorkspace();
    navigate(step.page || "dashboard");
  }
  $("replayTourBtn").classList.toggle("hidden", !demoMode || tourStep !== null);
  renderTourBar();
}

function closeTour(keepDemo) {
  tourStep = null;
  renderTourBar();
  if (!keepDemo && demoMode) showAuth();
  $("replayTourBtn").classList.toggle("hidden", !demoMode);
}

$("demoBtn").addEventListener("click", () => {
  goToTourStep(0);
  toast("Guided Demo Tour started — step through each screen.");
});
$("replayTourBtn").addEventListener("click", () => goToTourStep(0));
$("tourPrevBtn").addEventListener("click", () => tourStep > 0 && goToTourStep(tourStep - 1));
$("tourNextBtn").addEventListener("click", () => {
  if (tourStep < TOUR_STEPS.length - 1) return goToTourStep(tourStep + 1);
  if (!demoMode) enterDemoWorkspace();
  closeTour(true);
  toast("You can now freely explore Demo Mode.");
});
$("tourExitBtn").addEventListener("click", () => {
  closeTour(false);
  switchAuth("login");
  toast("Exited demo tour.");
});
$("tourProgress").addEventListener("click", (e) => {
  const dot = e.target.closest("[data-tour-dot]");
  if (dot) goToTourStep(Number(dot.dataset.tourDot));
});

$("logoutBtn").addEventListener("click", async () => {
  if (demoMode) {
    closeTour(false);
    return toast("Exited demo mode.");
  }
  try { await signOut(auth); toast("You have been logged out."); }
  catch (err) { toast(friendlyError(err)); }
});

async function handleSignedIn(user) {
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    let profile = snap.exists() ? snap.data() : null;
    if (!profile) {
      profile = { uid: user.uid, name: user.displayName || "RVU Student", email: user.email, department: "Other", branch: "", year: "1st Year", available: "open", skills: [], about: "" };
      await setDoc(doc(db, "users", user.uid), { ...profile, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
    } else if (user.email && profile.email !== user.email) {
      profile.email = user.email;
      await setDoc(doc(db, "users", user.uid), { email: user.email, updatedAt: serverTimestamp() }, { merge: true });
    }
    showApp(user, profile);
  } catch (err) {
    showAuth();
    setText("authError", "Could not load your profile. Check Firestore setup.");
  }
}

/* 5. Show App / Auth & Navigation */
function updateIdentity(name) {
  const initial = name.charAt(0).toUpperCase();
  setText("sideName", name);
  setText("welcomeName", `Welcome, ${name}`);
  setText("profileHeading", name);
  ["sideAvatar", "topAvatar", "profileAvatar"].forEach((id) => setText(id, initial));
}

function showApp(user, profile) {
  currentUser = user;
  currentProfile = profile || {};
  $("authView").classList.add("hidden");
  $("appView").classList.remove("hidden");

  const name = currentProfile.name || user.displayName || (user.email ? user.email.split("@")[0] : "RVU Student");
  updateIdentity(name);
  setText("sideEmail", user.email || "");

  setVal("profileName", currentProfile.name || name);
  setVal("profileUsn", currentProfile.usn || "");
  setVal("profileEmail", user.email || "");
  setVal("profileCurrentPassword", "");
  $("emailPasswordRow").classList.add("hidden");
  setVal("profileDepartment", currentProfile.department === "School of Engineering" ? "School of Engineering" : "Other");
  const savedBranch = normalizeBranch(currentProfile.branch);
  setVal("profileBranch", BRANCHES.includes(savedBranch) ? savedBranch : "");
  setVal("profileYear", currentProfile.year || "1st Year");
  setVal("profileAvailable", currentProfile.available || "open");
  setVal("profileGithub", currentProfile.github || "");
  setVal("profileLinkedin", currentProfile.linkedin || "");
  setVal("profileSkills", Array.isArray(currentProfile.skills) ? currentProfile.skills.join(", ") : "");
  setVal("profileAbout", currentProfile.about || "");
  setText("workspaceTitle", demoMode ? "Student Workspace · Jury Demo" : "Student Workspace");
  setText("logoutBtn", demoMode ? "Exit Demo" : "Sign out");
  $("replayTourBtn").classList.toggle("hidden", !demoMode || tourStep !== null);

  if (demoMode) {
    renderStudents(); renderSkillTags(); renderCommunity(); renderSentRequests(); renderRequestsList(); renderPartners(); renderProjects(); renderTopCollaborators();
    const count = incomingRequests.filter((r) => r.status === "pending").length;
    ["requestBadge", "notifBadge"].forEach((id) => { const b = $(id); if (b) { b.textContent = count; b.classList.toggle("hidden", count === 0); } });
  } else {
    listenToSentRequests();
    listenToIncomingRequests();
    listenToProjects();
    loadStudents();
  }
  savedSnapshot = Object.fromEntries(PROFILE_FIELDS.map((id) => [id, getVal(id)]));
  setProfileEditMode(profile?.name || profile?.usn ? "view" : "dirty");
}

function showAuth() {
  [unsubRecv, unsubSent, unsubProj].forEach((fn) => fn && fn());
  unsubRecv = unsubSent = unsubProj = null;
  demoMode = false;
  currentUser = currentProfile = null;
  incomingRequests = outgoingRequests = projects = allStudents = [];
  sentRequests.clear();
  setText("workspaceTitle", "Student Workspace");
  setText("logoutBtn", "Sign out");
  $("replayTourBtn").classList.add("hidden");
  $("appView").classList.add("hidden");
  $("authView").classList.remove("hidden");
}

function navigate(page) {
  document.querySelectorAll(".page").forEach((el) => el.classList.toggle("active", el.id === `page-${page}`));
  document.querySelectorAll(".nav-link[data-page]").forEach((b) => b.classList.toggle("active", b.dataset.page === page));
  $("sidebar").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-page], [data-go]").forEach((btn) =>
  btn.addEventListener("click", () => navigate(btn.dataset.page || btn.dataset.go))
);
$("menuBtn").addEventListener("click", () => $("sidebar").classList.toggle("open"));

/* 6. Profile Edit, Save & Delete */
function setProfileEditMode(mode) {
  const form = $("profileForm"), btn = $("profileSubmitBtn");
  form.querySelectorAll("input, select, textarea").forEach((el) => { el.disabled = mode === "view"; });
  btn.classList.toggle("hidden", mode === "editing");
  btn.type = mode === "dirty" ? "submit" : "button";
  btn.textContent = mode === "view" ? "Edit ✎" : "Save my profile →";
  btn.dataset.mode = mode === "view" ? "edit" : mode === "dirty" ? "save" : "editing";
}

$("profileSubmitBtn").addEventListener("click", () => {
  if ($("profileSubmitBtn").dataset.mode === "edit") {
    savedSnapshot = Object.fromEntries(PROFILE_FIELDS.map((id) => [id, getVal(id)]));
    setProfileEditMode("editing");
    $("profileName").focus();
  }
});

const onProfileInput = () => {
  if ($("profileSubmitBtn").dataset.mode === "edit") return;
  const changed = !savedSnapshot || PROFILE_FIELDS.some((id) => getVal(id) !== savedSnapshot[id]);
  setProfileEditMode(changed ? "dirty" : "editing");
};
$("profileForm").addEventListener("input", onProfileInput);
$("profileForm").addEventListener("change", onProfileInput);

$("profileEmail").addEventListener("input", () => {
  const current = (currentUser?.email || "").toLowerCase();
  $("emailPasswordRow").classList.toggle("hidden", getVal("profileEmail").toLowerCase() === current);
});

$("profileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  const name = getVal("profileName");
  if (!name) return setText("profileMessage", "Please enter your name.");
  setText("profileMessage", "Saving...");

  const fields = {
    name, usn: getVal("profileUsn"), department: $("profileDepartment").value,
    branch: $("profileBranch").value, year: $("profileYear").value, available: $("profileAvailable").value,
    github: normalizeGithub(getVal("profileGithub")), linkedin: getVal("profileLinkedin"),
    skills: splitList(getVal("profileSkills"), 20), about: getVal("profileAbout")
  };
  const newEmail = getVal("profileEmail"), oldEmail = currentUser.email || "";
  const emailChanged = newEmail && newEmail.toLowerCase() !== oldEmail.toLowerCase();
  const pw = $("profileCurrentPassword").value;
  if (emailChanged && !pw) return setText("profileMessage", "Enter your current password to change your email.");

  if (demoMode) {
    currentProfile = { ...currentProfile, ...fields };
    updateIdentity(name);
    setVal("profileGithub", fields.github);
    setText("profileMessage", "Demo profile updated.");
    toast("Profile updated.");
    savedSnapshot = Object.fromEntries(PROFILE_FIELDS.map((id) => [id, getVal(id)]));
    return setProfileEditMode("view");
  }

  try {
    if (emailChanged) {
      await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(oldEmail, pw));
      await verifyBeforeUpdateEmail(currentUser, newEmail);
    }
    await setDoc(doc(db, "users", currentUser.uid), { ...fields, updatedAt: serverTimestamp() }, { merge: true });
    await updateProfile(currentUser, { displayName: name });
    currentProfile = { ...currentProfile, ...fields };
    updateIdentity(name);
    setVal("profileGithub", fields.github);
    setVal("profileEmail", oldEmail);
    setVal("profileCurrentPassword", "");
    $("emailPasswordRow").classList.add("hidden");
    setText("profileMessage", emailChanged ? `Verification link sent to ${newEmail}.` : "Your profile has been saved.");
    toast("Profile updated.");
    savedSnapshot = Object.fromEntries(PROFILE_FIELDS.map((id) => [id, getVal(id)]));
    setProfileEditMode("view");
    loadStudents();
  } catch (err) {
    setText("profileMessage", friendlyError(err));
  }
});

$("deleteAccountBtn").addEventListener("click", async () => {
  if (demoMode) return toast("Account deletion is disabled in Demo Mode.");
  if (!currentUser || !window.confirm("Permanently delete your account and all requests?")) return;
  try {
    const uid = currentUser.uid;
    const [s1, s2] = await Promise.all([
      getDocs(query(collection(db, "requests"), where("fromUid", "==", uid))),
      getDocs(query(collection(db, "requests"), where("toUid", "==", uid)))
    ]);
    await Promise.all([...s1.docs.map((d) => deleteDoc(d.ref)), ...s2.docs.map((d) => deleteDoc(d.ref)), deleteDoc(doc(db, "users", uid))]);
    await deleteUser(currentUser);
    toast("Your account has been deleted.");
    showAuth();
  } catch (err) {
    toast(friendlyError(err));
  }
});

/* 7. Partner Requests & Partners */
function listenToSentRequests() {
  if (!currentUser) return;
  if (unsubSent) unsubSent();
  let first = true;
  unsubSent = onSnapshot(query(collection(db, "requests"), where("fromUid", "==", currentUser.uid)), (snap) => {
    outgoingRequests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    sentRequests = new Map(outgoingRequests.map((r) => [r.toUid, r.status || "pending"]));
    if (!first) {
      snap.docChanges().forEach((c) => {
        if (c.type === "modified") {
          const d = c.doc.data();
          if (d.status === "accepted") toast(`🎉 ${d.toName || "Student"} accepted your request!`);
          else if (d.status === "declined") toast(`${d.toName || "Student"} declined your request.`);
        }
      });
    }
    first = false;
    renderStudents(); renderSentRequests(); renderPartners();
  });
}

function listenToIncomingRequests() {
  if (!currentUser) return;
  if (unsubRecv) unsubRecv();
  let first = true;
  unsubRecv = onSnapshot(query(collection(db, "requests"), where("toUid", "==", currentUser.uid)), (snap) => {
    incomingRequests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!first) {
      snap.docChanges().forEach((c) => {
        if (c.type === "added" && c.doc.data().status === "pending") toast(`New request from ${c.doc.data().fromName || "a student"}.`);
      });
    }
    first = false;
    const count = incomingRequests.filter((r) => r.status === "pending").length;
    ["requestBadge", "notifBadge"].forEach((id) => {
      const b = $(id);
      if (b) { b.textContent = count > 99 ? "99+" : count; b.classList.toggle("hidden", count === 0); }
    });
    renderRequestsList(); renderPartners(); renderStudents();
  });
}

async function sendPartnerRequest(student) {
  if (!currentUser || sentRequests.has(student.uid)) return toast("Request already exists.");
  if (demoMode) {
    outgoingRequests.push({ id: "dr-" + Date.now(), fromUid: currentUser.uid, fromName: currentProfile.name, toUid: student.uid, toName: student.name, status: "pending" });
    sentRequests.set(student.uid, "pending");
    renderStudents(); renderSentRequests();
    return toast(`Partner request sent to ${student.name || "student"}.`);
  }
  try {
    await addDoc(collection(db, "requests"), {
      fromUid: currentUser.uid, fromName: currentProfile.name || currentUser.displayName || "RVU Student",
      fromEmail: currentUser.email || "", fromDepartment: currentProfile.department || "RV University",
      fromYear: currentProfile.year || "Student", toUid: student.uid, toName: student.name || "Student",
      status: "pending", createdAt: serverTimestamp()
    });
    toast(`Partner request sent to ${student.name || "student"}.`);
  } catch (err) {
    toast(friendlyError(err));
  }
}

async function deleteRequest(id, msg) {
  if (demoMode) {
    incomingRequests = incomingRequests.filter((r) => r.id !== id);
    outgoingRequests = outgoingRequests.filter((r) => r.id !== id);
    sentRequests = new Map(outgoingRequests.map((r) => [r.toUid, r.status || "pending"]));
    const count = incomingRequests.filter((r) => r.status === "pending").length;
    ["requestBadge", "notifBadge"].forEach((bId) => { const b = $(bId); if (b) { b.textContent = count; b.classList.toggle("hidden", count === 0); } });
    renderStudents(); renderSentRequests(); renderRequestsList(); renderPartners();
    return toast(msg);
  }
  try { await deleteDoc(doc(db, "requests", id)); toast(msg); }
  catch (err) { toast(friendlyError(err)); }
}

function renderSentRequests() {
  const box = $("sentRequestsList");
  if (!outgoingRequests.length) return (box.innerHTML = '<div class="empty-state">You have not sent any partner requests yet.</div>');
  box.innerHTML = outgoingRequests.map((r) => {
    const s = allStudents.find((x) => x.uid === r.toUid) || {};
    const name = s.name || r.toName || "RVU Student";
    const footer = r.status === "accepted"
      ? `<div class="accepted-partner-row"><span class="accepted-label">✓ Accepted ${s.email ? `· <a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ""}</span><button class="remove-partner-btn" data-remove-id="${esc(r.id)}" data-name="${esc(name)}">Remove Partner</button></div>`
      : r.status === "declined"
        ? '<span class="sent-status declined">✕ Declined</span>'
        : `<div class="sent-pending-row"><span class="sent-status pending">⏳ Pending</span><button class="unrequest-action-btn" data-remove-id="${esc(r.id)}" data-name="${esc(name)}">Unrequest</button></div>`;
    return `<article class="request-card"><div class="request-card-head"><div class="large-avatar">${esc(name[0].toUpperCase())}</div><div><h3>${esc(name)}</h3><p class="muted">${esc(s.department || "RV University")} · ${esc(s.year || "Student")}</p></div></div>${footer}</article>`;
  }).join("");
}

function renderRequestsList() {
  const box = $("requestsList");
  if (!incomingRequests.length) return (box.innerHTML = '<div class="empty-state">No partner requests yet.</div>');
  box.innerHTML = incomingRequests.map((r) => {
    const name = r.fromName || "RVU Student";
    const action = r.status === "pending"
      ? `<div class="request-actions"><button class="accept-btn" data-action="accepted" data-id="${esc(r.id)}">Accept</button><button class="decline-btn" data-action="declined" data-id="${esc(r.id)}">Decline</button></div>`
      : r.status === "accepted"
        ? `<div class="accepted-partner-row"><span class="accepted-label">✓ Accepted · <a href="mailto:${esc(r.fromEmail)}">${esc(r.fromEmail)}</a></span><button class="remove-partner-btn" data-remove-id="${esc(r.id)}" data-name="${esc(name)}">Remove Partner</button></div>`
        : '<span class="muted">Declined</span>';
    return `<article class="request-card"><div class="request-card-head"><div class="large-avatar">${esc(name[0].toUpperCase())}</div><div><h3>${esc(name)}</h3><p class="muted">${esc(r.fromDepartment || "RV University")} · ${esc(r.fromYear || "Student")}</p></div></div><p class="muted">Would like to partner with you on projects.</p>${action}</article>`;
  }).join("");
}

function renderPartners() {
  const box = $("partnersList"), map = new Map();
  incomingRequests.filter((r) => r.status === "accepted").forEach((r) => {
    const s = allStudents.find((x) => x.uid === r.fromUid) || {};
    map.set(r.fromUid, { reqId: r.id, name: s.name || r.fromName, dept: s.department || r.fromDepartment, year: s.year || r.fromYear, email: s.email || r.fromEmail, github: s.github, linkedin: s.linkedin });
  });
  outgoingRequests.filter((r) => r.status === "accepted").forEach((r) => {
    const s = allStudents.find((x) => x.uid === r.toUid) || {};
    map.set(r.toUid, { reqId: r.id, name: s.name || r.toName, dept: s.department, year: s.year, email: s.email, github: s.github, linkedin: s.linkedin });
  });
  if (!map.size) return (box.innerHTML = '<div class="empty-state">No partners yet. Send a request from Find Students.</div>');
  box.innerHTML = [...map.values()].map((p) => {
    const links = [
      p.email ? `<a class="social-link" href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : "",
      safeUrl(p.github) ? `<a class="social-link" href="${esc(safeUrl(p.github))}" target="_blank" rel="noopener">GitHub</a>` : "",
      safeUrl(p.linkedin) ? `<a class="social-link" href="${esc(safeUrl(p.linkedin))}" target="_blank" rel="noopener">LinkedIn</a>` : ""
    ].join("");
    return `<article class="request-card"><div class="request-card-head"><div class="large-avatar">${esc((p.name || "S")[0].toUpperCase())}</div><div><h3>${esc(p.name || "RVU Student")}</h3><p class="muted">${esc(p.dept || "RV University")} · ${esc(p.year || "Student")}</p></div></div><div class="partner-links">${links}</div><div class="partner-card-actions"><button class="remove-partner-btn" data-remove-id="${esc(p.reqId)}" data-name="${esc(p.name || "Student")}">Remove Partner</button></div></article>`;
  }).join("");
}

document.addEventListener("click", async (e) => {
  const rm = e.target.closest("[data-remove-id]");
  if (rm) {
    const isRemove = rm.classList.contains("remove-partner-btn") || rm.classList.contains("remove-partner");
    if (!isRemove || window.confirm(`End partnership with ${rm.dataset.name || "student"}?`)) {
      await deleteRequest(rm.dataset.removeId, isRemove ? "Partnership ended." : "Request cancelled.");
    }
    return;
  }
  const act = e.target.closest("[data-action]");
  if (act) {
    if (demoMode) {
      const req = incomingRequests.find((r) => r.id === act.dataset.id);
      if (req) req.status = act.dataset.action;
      const count = incomingRequests.filter((r) => r.status === "pending").length;
      ["requestBadge", "notifBadge"].forEach((id) => { const b = $(id); if (b) { b.textContent = count; b.classList.toggle("hidden", count === 0); } });
      renderRequestsList(); renderPartners(); renderStudents();
      return toast(act.dataset.action === "accepted" ? "Request accepted!" : "Request declined.");
    }
    try {
      await updateDoc(doc(db, "requests", act.dataset.id), { status: act.dataset.action, respondedAt: serverTimestamp() });
      toast(act.dataset.action === "accepted" ? "Request accepted!" : "Request declined.");
    } catch (err) {
      toast(friendlyError(err));
    }
  }
});

/* 8. Find Students & Community */
async function loadStudents() {
  if (!currentUser) return;
  try {
    const snap = await getDocs(collection(db, "users"));
    allStudents = snap.docs.map((d) => d.data()).filter((s) => s.uid && s.uid !== currentUser.uid);
    renderStudents(); renderSkillTags(); renderCommunity(); renderSentRequests(); renderPartners();
  } catch (err) {
    $("studentGrid").innerHTML = '<div class="empty-state">Unable to load student profiles.</div>';
  }
}

function renderStudents() {
  const term = getVal("studentSearch").toLowerCase(), dept = getVal("filterDepartment"), branch = getVal("filterBranch"), year = getVal("filterYear"), avail = getVal("filterAvailability");
  const filtered = allStudents.filter((s) => {
    const b = normalizeBranch(s.branch);
    return `${s.name} ${s.department} ${branchName(b)} ${s.about} ${(s.skills || []).join(" ")}`.toLowerCase().includes(term)
      && (!dept || s.department === dept) && (!branch || b === branch) && (!year || s.year === year) && (!avail || (s.available || "open") === avail);
  });
  setText("studentCount", `${filtered.length} student${filtered.length === 1 ? "" : "s"}`);
  if (!filtered.length) return ($("studentGrid").innerHTML = '<div class="empty-state">No matching student profiles found yet.</div>');

  $("studentGrid").innerHTML = filtered.map((s) => {
    const out = outgoingRequests.find((r) => r.toUid === s.uid);
    const acc = out?.status === "accepted" ? out : incomingRequests.find((r) => r.fromUid === s.uid && r.status === "accepted");
    const btn = acc
      ? `<button class="request-btn remove-partner" data-remove-id="${esc(acc.id)}" data-name="${esc(s.name)}">Remove Partner</button>`
      : out?.status === "pending"
        ? `<button class="request-btn unrequest" data-remove-id="${esc(out.id)}" data-name="${esc(s.name)}">Unrequest</button>`
        : out?.status === "declined"
          ? '<button class="request-btn" disabled>Declined ✕</button>'
          : `<button class="request-btn" data-req-uid="${esc(s.uid)}">Request Partner +</button>`;
    const links = [
      safeUrl(s.github) ? `<a class="social-link" href="${esc(safeUrl(s.github))}" target="_blank" rel="noopener">GitHub</a>` : "",
      safeUrl(s.linkedin) ? `<a class="social-link" href="${esc(safeUrl(s.linkedin))}" target="_blank" rel="noopener">LinkedIn</a>` : ""
    ].join("");
    const b = normalizeBranch(s.branch);
    return `
      <article class="student-card">
        <div class="student-card-head">
          <div class="large-avatar">${esc((s.name || "S")[0].toUpperCase())}</div>
          <div>
            <h3>${esc(s.name || "RVU Student")}</h3>
            <p class="muted">${esc(s.department || "RV University")} · ${esc(s.year || "Student")}</p>
            ${b ? `<p class="branch-line">${esc(branchName(b))}</p>` : ""}
            <span class="status-badge ${(s.available || "open") === "open" ? "open" : "full"}">${(s.available || "open") === "open" ? "🟢 Looking for team" : "⚪ Team full"}</span>
          </div>
        </div>
        <p class="muted">${esc(s.about || "No introduction added yet.")}</p>
        <div class="skill-list">${(s.skills || []).slice(0, 5).map((k) => `<span class="skill-chip" data-skill="${esc(k)}">${esc(k)}</span>`).join("") || '<span class="muted">No skills yet</span>'}</div>
        <div class="card-actions"><div class="social-links">${links}</div>${btn}</div>
      </article>`;
  }).join("");
}

function renderSkillTags() {
  const counts = {};
  allStudents.forEach((s) => (s.skills || []).forEach((k) => { const t = String(k).trim(); if (t) counts[t] = (counts[t] || 0) + 1; }));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
  $("tagBar").innerHTML = top.length
    ? '<span class="muted">Popular skills:</span>' + top.map(([k, n]) => `<button type="button" class="tag-pill" data-tag="${esc(k)}">${esc(k)} · ${n}</button>`).join("") + '<button type="button" class="tag-pill clear" data-tag="">Clear</button>'
    : "";
}

$("tagBar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tag]");
  if (b) { setVal("studentSearch", b.dataset.tag); renderStudents(); }
});
$("studentGrid").addEventListener("click", async (e) => {
  const req = e.target.closest("[data-req-uid]");
  if (req) return sendPartnerRequest(allStudents.find((s) => s.uid === req.dataset.reqUid));
  const chip = e.target.closest(".skill-chip");
  if (chip) { setVal("studentSearch", chip.dataset.skill); renderStudents(); }
});
["studentSearch", "filterDepartment", "filterBranch", "filterYear", "filterAvailability"].forEach((id) =>
  $(id).addEventListener(id === "studentSearch" ? "input" : "change", renderStudents)
);

function renderCommunity() {
  const all = currentProfile ? [currentProfile, ...allStudents] : [...allStudents];
  const open = all.filter((s) => (s.available || "open") === "open").length;
  setText("statTotal", all.length);
  setText("statOpen", open);
  setText("statFull", all.length - open);
  $("branchGrid").innerHTML = BRANCHES.map((b) => {
    const list = all.filter((s) => normalizeBranch(s.branch) === b);
    const looking = list.filter((s) => (s.available || "open") === "open").length;
    return `<button class="branch-card" type="button" data-branch="${esc(b)}"><h3>${esc(branchName(b))}</h3><strong>${list.length}</strong><span class="muted">${list.length} students · ${looking} looking</span><span class="view-link">View students →</span></button>`;
  }).join("");
}

$("branchGrid").addEventListener("click", (e) => {
  const card = e.target.closest("[data-branch]");
  if (!card) return;
  ["studentSearch", "filterDepartment", "filterYear", "filterAvailability"].forEach((id) => setVal(id, ""));
  setVal("filterBranch", card.dataset.branch);
  renderStudents(); navigate("students");
});

/* 9. Project Board & Leaderboard */
function listenToProjects() {
  if (unsubProj) return;
  unsubProj = onSnapshot(collection(db, "projects"), (snap) => {
    projects = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    renderProjects(); renderTopCollaborators();
  });
}

function renderProjects() {
  const box = $("projectList");
  if (!projects.length) return (box.innerHTML = '<div class="empty-state">No projects posted yet.</div>');
  box.innerHTML = projects.map((p) => {
    const members = p.members || [], mine = currentUser && p.ownerUid === currentUser.uid, joined = currentUser && members.some((m) => m.uid === currentUser.uid);
    const team = [{ name: p.ownerName, role: "Team lead" }, ...members].map((m) => `<span class="member-chip"><b>${esc((m.name || "S")[0].toUpperCase())}</b>${esc(m.name || "Student")} · ${esc(m.role || "Member")}</span>`).join("");
    const action = mine
      ? `<button class="remove-partner-btn" data-del="${esc(p.id)}">Delete project</button>`
      : joined
        ? `<button class="remove-partner-btn" data-leave="${esc(p.id)}">Leave team</button>`
        : `<button class="request-btn" data-join="${esc(p.id)}">Join team +</button>`;
    return `<article class="request-card"><h3>${esc(p.title)}</h3><p class="muted">${esc(p.description)}</p><div class="skill-list">${(p.skills || []).map((s) => `<span class="skill-chip">${esc(s)}</span>`).join("")}</div><div class="team-view">${team}</div><div class="partner-card-actions">${action}</div></article>`;
  }).join("");
}

function renderTopCollaborators() {
  const score = new Map(), add = (uid, name) => { const e = score.get(uid) || { name, n: 0 }; e.n++; score.set(uid, e); };
  projects.forEach((p) => { add(p.ownerUid, p.ownerName); (p.members || []).forEach((m) => add(m.uid, m.name)); });
  const top = [...score.values()].sort((a, b) => b.n - a.n).slice(0, 3);
  $("topCollab").innerHTML = top.length
    ? top.map((c, i) => `<article class="stat-card"><span class="muted">#${i + 1} Top collaborator</span><strong>${esc(c.name || "Student")}</strong><span class="muted">${c.n} project${c.n === 1 ? "" : "s"}</span></article>`).join("")
    : '<div class="empty-state">Leaderboard appears once projects are posted.</div>';
}

$("projectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  const item = {
    title: getVal("projectTitle"), description: getVal("projectDesc"), skills: splitList(getVal("projectSkills"), 10),
    ownerUid: currentUser.uid, ownerName: currentProfile.name || "Student", members: []
  };
  if (demoMode) {
    projects.unshift({ id: "dp-" + Date.now(), ...item });
    e.target.reset(); renderProjects(); renderTopCollaborators();
    return toast("Project posted.");
  }
  try {
    await addDoc(collection(db, "projects"), { ...item, createdAt: serverTimestamp() });
    e.target.reset(); toast("Project posted.");
  } catch (err) { toast(friendlyError(err)); }
});

$("projectList").addEventListener("click", async (e) => {
  if (!currentUser) return;
  const j = e.target.closest("[data-join]"), l = e.target.closest("[data-leave]"), d = e.target.closest("[data-del]");
  if (demoMode) {
    if (j) {
      const role = (window.prompt("Your role in this project?", "Developer") || "").trim();
      if (!role) return;
      const p = projects.find((x) => x.id === j.dataset.join);
      if (p) p.members.push({ uid: currentUser.uid, name: currentProfile.name || "Student", role: role.slice(0, 30) });
      renderProjects(); renderTopCollaborators(); toast("You joined the team.");
    } else if (l) {
      const p = projects.find((x) => x.id === l.dataset.leave);
      if (p) p.members = p.members.filter((m) => m.uid !== currentUser.uid);
      renderProjects(); renderTopCollaborators(); toast("You left the team.");
    } else if (d && window.confirm("Delete this project?")) {
      projects = projects.filter((x) => x.id !== d.dataset.del);
      renderProjects(); renderTopCollaborators(); toast("Project deleted.");
    }
    return;
  }
  try {
    if (j) {
      const role = (window.prompt("Your role in this project?", "Developer") || "").trim();
      if (!role) return;
      await updateDoc(doc(db, "projects", j.dataset.join), { members: arrayUnion({ uid: currentUser.uid, name: currentProfile.name || "Student", role: role.slice(0, 30) }) });
      toast("You joined the team.");
    } else if (l) {
      const p = projects.find((x) => x.id === l.dataset.leave), m = p?.members?.find((x) => x.uid === currentUser.uid);
      if (m) await updateDoc(doc(db, "projects", p.id), { members: arrayRemove(m) });
      toast("You left the team.");
    } else if (d && window.confirm("Delete this project?")) {
      await deleteDoc(doc(db, "projects", d.dataset.del));
      toast("Project deleted.");
    }
  } catch (err) { toast(friendlyError(err)); }
});

/* 10. Start-up */
onAuthStateChanged(auth, async (user) => {
  if (demoMode) return;
  if (!user) return showAuth();
  if (!pendingSignup) await handleSignedIn(user);
});