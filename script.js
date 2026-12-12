// Add your existing Supabase project details here.
// Keep the anon/publishable key here only. NEVER put a service_role/secret key in browser code.
const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL";
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_PUBLIC_KEY";

const SERVICES = [
 {id:"classic-cut",name:"Classic haircut",price:500,duration:30,description:"A clean, confident everyday look.",icon:"✂️"},
 {id:"beard-trim",name:"Beard trim",price:300,duration:20,description:"A tidy finish with attention to detail.",icon:"🪒"},
 {id:"braids",name:"Braiding",price:1500,duration:90,description:"Protective styling with a polished finish.",icon:"✨"},
 {id:"wash-style",name:"Wash & style",price:800,duration:45,description:"Refresh, shape, and style your hair.",icon:"🫧"},
 {id:"hair-colour",name:"Hair colouring",price:2500,duration:120,description:"A fresh colour for a new mood.",icon:"🎨"},
 {id:"kids-cut",name:"Kids haircut",price:350,duration:25,description:"A friendly, easy haircut for little ones.",icon:"⭐"}
];

const $ = selector => document.querySelector(selector);
const money = n => new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:0}).format(n);
let db = null;
let adminBookings = [];
const serviceById = id => SERVICES.find(service => service.id === id);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

function localToday(){
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,10);
}
function fmtDate(value){
  if(!value) return "";
  const [year,month,day] = value.split("-").map(Number);
  return new Date(year,month-1,day).toLocaleDateString("en-KE",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
}
function fmtTime(value){
  if(!value) return "";
  const [hour,minute] = value.slice(0,5).split(":").map(Number);
  return `${hour%12||12}:${String(minute).padStart(2,"0")} ${hour>=12?"PM":"AM"}`;
}
function notice(element,message,kind){
  if(!element) return;
  element.textContent = message;
  element.className = `notice show ${kind}`;
}
function configured(){
  return SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("YOUR_") &&
    SUPABASE_ANON_KEY.length > 30 && !SUPABASE_ANON_KEY.includes("YOUR_");
}
function initialiseDatabase(){
  if(!configured() || !window.supabase) return false;
  db = window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  return true;
}

// CUSTOMER BOOKING PAGE
function renderServices(){
  const cards = $("#serviceCards");
  const select = $("#service");
  if(!cards || !select) return;

  cards.innerHTML = SERVICES.map(service => `
    <article class="service">
      <div class="serviceicon">${service.icon}</div><h3>${service.name}</h3>
      <p>${service.description}</p>
      <div class="servicebottom"><div class="price">${money(service.price)}
      <span class="duration">${service.duration} minutes</span></div>
      <button class="btn soft small" data-choose="${service.id}" type="button">Book this</button></div>
    </article>`).join("");

  select.innerHTML = '<option value="">Select a service</option>' +
    SERVICES.map(service => `<option value="${service.id}">${service.name} — ${money(service.price)}</option>`).join("");
}
function updateSummary(){
  if(!$("#service")) return;
  const service = serviceById($("#service").value);
  $("#summaryName").textContent = service ? service.name : "Choose your service";
  $("#summaryDesc").textContent = service ? service.description : "Your selected service appears here.";
  $("#summaryPrice").textContent = service ? money(service.price) : "—";
  $("#summaryDuration").textContent = service ? `◷  ${service.duration} minutes` : "◷  Service duration appears here";
}
async function refreshTimes(){
  const dateInput = $("#date");
  const select = $("#time");
  if(!dateInput || !select) return;

  const date = dateInput.value;
  select.innerHTML = "";
  if(!date){
    select.disabled = true;
    select.innerHTML = '<option value="">Choose a date first</option>';
    return;
  }
  if(!db){
    select.disabled = true;
    select.innerHTML = '<option value="">Database not configured</option>';
    return;
  }

  select.disabled = true;
  select.innerHTML = '<option value="">Loading available times…</option>';
  const {data,error} = await db.rpc("get_booked_slots",{p_date:date});
  if(error){
    select.innerHTML = '<option value="">Could not load times</option>';
    $("#connectionStatus").textContent = "Availability error: " + error.message;
    return;
  }

  const booked = new Set((data || []).map(item => String(item.start_time).slice(0,5)));
  const now = new Date();
  let count = 0;
  select.innerHTML = '<option value="">Choose a time</option>';
  for(let minutes=9*60; minutes<17*60; minutes+=30){
    const hour = Math.floor(minutes/60), minute = minutes%60;
    const value = `${String(hour).padStart(2,"0")}:${String(minute).padStart(2,"0")}`;
    if(booked.has(value)) continue;
    if(date === localToday() && new Date(`${date}T${value}:00`) <= now) continue;
    select.add(new Option(fmtTime(value),value));
    count++;
  }
  if(!count){
    select.innerHTML = '<option value="">No times available — choose another date</option>';
    return;
  }
  select.disabled = false;
}
function initialiseBookingPage(){
  if(!$("#bookingForm")) return;
  renderServices();
  updateSummary();
  $("#date").min = localToday();

  if(db){
    $("#connectionStatus").textContent = "Database configured. Availability loads from Supabase.";
  }else{
    $("#connectionStatus").textContent = "Setup required: add your Supabase project URL and anon key in script.js.";
    $("#time").innerHTML = '<option value="">Configure Supabase first</option>';
  }

  $("#service").addEventListener("change",updateSummary);
  $("#date").addEventListener("change",refreshTimes);
  $("#serviceCards").addEventListener("click",event => {
    const button = event.target.closest("[data-choose]");
    if(!button) return;
    $("#service").value = button.dataset.choose;
    updateSummary();
    $("#booking").scrollIntoView({behavior:"smooth"});
  });

  $("#bookingForm").addEventListener("submit",async event => {
    event.preventDefault();
    const formNotice = $("#formNotice");
    if(!db){
      notice(formNotice,"Connect Supabase first. Add your project URL and anon key in script.js.","bad");
      return;
    }
    const service = serviceById($("#service").value);
    const date = $("#date").value;
    const time = $("#time").value;
    if(!service || !date || !time){
      notice(formNotice,"Please select a service, date, and available time.","bad");
      return;
    }
    if(date < localToday()){
      notice(formNotice,"Choose today or a future date.","bad");
      return;
    }

    const payload = {
      customer_name:$("#name").value.trim(),
      phone:$("#phone").value.trim(),
      email:$("#email").value.trim() || null,
      service_id:service.id,
      service_name:service.name,
      stylist:$("#stylist").value,
      appointment_date:date,
      start_time:time,
      price_kes:service.price,
      duration_minutes:service.duration,
      notes:$("#notes").value.trim() || null
    };
    const {error} = await db.from("bookings").insert(payload);
    if(error){
      notice(formNotice,
        error.message.includes("bookings_no_duplicate_start") || error.code === "23505"
          ? "That time has just been booked. Please choose another time."
          : "Booking could not be saved: " + error.message,
        "bad");
      await refreshTimes();
      return;
    }
    notice(formNotice,`Your booking request is saved for ${fmtDate(date)} at ${fmtTime(time)}. Please contact the salon directly if you need to change it.`,"ok");
    event.target.reset();
    $("#date").min = localToday();
    updateSummary();
    await refreshTimes();
  });
}

// ADMIN PAGE: login and dashboard live together in login.html, not on the customer page.
function renderAdmin(){
  const search = $("#searchBookings");
  const list = $("#bookingList");
  if(!search || !list) return;

  const query = search.value.trim().toLowerCase();
  const items = adminBookings.filter(booking =>
    [booking.customer_name,booking.phone,booking.email,booking.service_name,booking.stylist,
     booking.appointment_date,booking.start_time,booking.notes]
      .some(value => String(value || "").toLowerCase().includes(query))
  );

  if(!items.length){
    list.innerHTML = '<div class="empty">No bookings found.</div>';
    return;
  }
  list.innerHTML = items.map(booking => `
    <article class="booking"><div>
      <h4>${escapeHTML(booking.customer_name)} · ${escapeHTML(booking.service_name)}</h4>
      <p>📅 ${escapeHTML(fmtDate(booking.appointment_date))} at ${escapeHTML(fmtTime(booking.start_time))} · Stylist: ${escapeHTML(booking.stylist)}</p>
      <p>☎ ${escapeHTML(booking.phone)}${booking.email ? " · " + escapeHTML(booking.email) : ""}</p>
      ${booking.notes ? `<p>Note: ${escapeHTML(booking.notes)}</p>` : ""}
      <p><b>${money(booking.price_kes)}</b> · ${escapeHTML(booking.status)}</p>
    </div><button class="btn danger small" data-cancel="${escapeHTML(booking.id)}" type="button">Cancel</button></article>
  `).join("");
}
async function loadAdminBookings(){
  if(!db) return;
  const {data,error} = await db.from("bookings").select("*").order("appointment_date").order("start_time");
  if(error){
    alert("Could not load bookings: " + error.message);
    return;
  }
  adminBookings = data || [];
  renderAdmin();
}
async function refreshAdminSession(){
  if(!db || !$("#loginPanel")) return;
  const {data:{session}} = await db.auth.getSession();
  $("#loginPanel").classList.toggle("hidden",!!session);
  $("#adminPanel").classList.toggle("hidden",!session);
  if(session) await loadAdminBookings();
}
function initialiseAdminPage(){
  if(!$("#loginForm")) return;
  if(!db){
    notice($("#loginNotice"),"Supabase is not configured yet. Add your project URL and anon key in script.js.","bad");
  }else{
    refreshAdminSession();
    db.auth.onAuthStateChange(() => {
      // Refresh the visible login/dashboard state after authentication changes.
      setTimeout(refreshAdminSession,0);
    });
  }

  $("#loginForm").addEventListener("submit",async event => {
    event.preventDefault();
    if(!db) return;
    const {error} = await db.auth.signInWithPassword({
      email:$("#adminEmail").value,
      password:$("#adminPassword").value
    });
    if(error){
      notice($("#loginNotice"),error.message,"bad");
      return;
    }
    notice($("#loginNotice"),"Signed in successfully.","ok");
    await refreshAdminSession();
  });

  $("#logout").addEventListener("click",async () => {
    if(!db) return;
    await db.auth.signOut();
    adminBookings = [];
    $("#bookingList").innerHTML = "";
    await refreshAdminSession();
  });
  $("#refreshBookings").addEventListener("click",loadAdminBookings);
  $("#searchBookings").addEventListener("input",renderAdmin);
  $("#bookingList").addEventListener("click",async event => {
    const button = event.target.closest("[data-cancel]");
    if(!button) return;
    const booking = adminBookings.find(item => String(item.id) === button.dataset.cancel);
    if(!booking || !confirm(`Cancel booking for ${booking.customer_name}?`)) return;
    const {error} = await db.from("bookings").update({status:"cancelled"}).eq("id",booking.id);
    if(error){
      alert(error.message);
      return;
    }
    await loadAdminBookings();
  });
  $("#exportCsv").addEventListener("click",() => {
    if(!adminBookings.length){
      alert("No bookings to export.");
      return;
    }
    const columns = ["customer_name","phone","email","service_name","stylist","appointment_date","start_time","price_kes","status","notes"];
    const cell = value => `"${String(value ?? "").replace(/"/g,'""')}"`;
    const csv = [columns.join(","),...adminBookings.map(booking => columns.map(column => cell(booking[column])).join(","))].join("\r\n");
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
    anchor.download = "salon-bookings.csv";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  });
}

if($("#year")) $("#year").textContent = new Date().getFullYear();
initialiseDatabase();
initialiseBookingPage();
initialiseAdminPage();
