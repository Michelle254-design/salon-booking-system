
const API_URL = "https://velvet-blade-backend.onrender.com";
const AUTH_URL = "https://ep-cool-tree-bdotmtth.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth";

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
const serviceById = id => SERVICES.find(service => service.id === id);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g,char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

let adminBookings = [];
let authClient = null;

function localToday(){
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,10);
}

function fmtDate(value){
  if(!value) return "";
  const date = String(value).slice(0,10);
  const [year,month,day] = date.split("-").map(Number);
  return new Date(year,month-1,day).toLocaleDateString("en-KE",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
}

function fmtTime(value){
  if(!value) return "";
  const [hour,minute] = String(value).slice(0,5).split(":").map(Number);
  return `${hour%12||12}:${String(minute).padStart(2,"0")} ${hour>=12?"PM":"AM"}`;
}

function notice(element,message,kind){
  if(!element) return;
  element.textContent = message;
  element.className = `notice show ${kind}`;
}

async function apiRequest(path,options={}){
  const response = await fetch(API_URL + path,{
    ...options,
    headers:{
      "Content-Type":"application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if(!response.ok){
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

// CUSTOMER BOOKING PAGE

function renderServices(){
  const cards = $("#serviceCards");
  const select = $("#service");
  if(!cards || !select) return;

  cards.innerHTML = SERVICES.map(service => `
    <article class="service">
      <div class="serviceicon">${service.icon}</div>
      <h3>${service.name}</h3>
      <p>${service.description}</p>
      <div class="servicebottom">
        <div class="price">${money(service.price)}
          <span class="duration">${service.duration} minutes</span>
        </div>
        <button class="btn soft small" data-choose="${service.id}" type="button">Book this</button>
      </div>
    </article>
  `).join("");

  select.innerHTML = '<option value="">Select a service</option>' +
    SERVICES.map(service => `<option value="${service.id}">${service.name} — ${money(service.price)}</option>`).join("");
}

function updateSummary(){
  if(!$("#service")) return;

  const service = serviceById($("#service").value);

  $("#summaryName").textContent = service ? service.name : "Choose your service";
  $("#summaryDesc").textContent = service ? service.description : "Your selected service appears here.";
  $("#summaryPrice").textContent = service ? money(service.price) : "—";
  $("#summaryDuration").textContent = service ? `◷ ${service.duration} minutes` : "◷ Service duration appears here";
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

  select.disabled = true;
  select.innerHTML = '<option value="">Loading available times…</option>';

  try{
    const result = await apiRequest(`/api/availability?date=${encodeURIComponent(date)}`);
    const booked = new Set((result.booked || []).map(time => String(time).slice(0,5)));

    const now = new Date();
    let count = 0;

    select.innerHTML = '<option value="">Choose a time</option>';

    for(let minutes=9*60; minutes<17*60; minutes+=30){
      const hour = Math.floor(minutes/60);
      const minute = minutes%60;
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
    $("#connectionStatus").textContent = "Connected. Availability is loading from Neon.";

  }catch(error){
    select.innerHTML = '<option value="">Could not load times</option>';
    $("#connectionStatus").textContent = error.message;
  }
}

function initialiseBookingPage(){
  if(!$("#bookingForm")) return;

  renderServices();
  updateSummary();
  $("#date").min = localToday();

  $("#connectionStatus").textContent = "Connected to Velvet & Blade booking server.";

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
      stylist:$("#stylist").value,
      appointment_date:date,
      start_time:time,
      notes:$("#notes").value.trim() || null
    };

    try{
      await apiRequest("/api/bookings",{
        method:"POST",
        body:JSON.stringify(payload)
      });

      notice(formNotice,`Your booking is saved for ${fmtDate(date)} at ${fmtTime(time)}. Thank you for choosing Velvet & Blade!`,"ok");

      event.target.reset();
      $("#date").min = localToday();
      updateSummary();
      await refreshTimes();

    }catch(error){
      notice(formNotice,error.message,"bad");
      await refreshTimes();
    }
  });
}

// ADMIN DASHBOARD

function renderAdmin(){
  const search = $("#searchBookings");
  const list = $("#bookingList");

  if(!search || !list) return;

  const query = search.value.trim().toLowerCase();

  const items = adminBookings.filter(booking =>
    [
      booking.customer_name,booking.phone,booking.email,
      booking.service_name,booking.stylist,
      booking.appointment_date,booking.start_time,booking.notes
    ].some(value => String(value || "").toLowerCase().includes(query))
  );

  if(!items.length){
    list.innerHTML = '<div class="empty">No bookings found.</div>';
    return;
  }

  list.innerHTML = items.map(booking => `
    <article class="booking">
      <div>
        <h4>${escapeHTML(booking.customer_name)} · ${escapeHTML(booking.service_name)}</h4>
        <p>📅 ${escapeHTML(fmtDate(booking.appointment_date))} at ${escapeHTML(fmtTime(booking.start_time))} · Stylist: ${escapeHTML(booking.stylist)}</p>
        <p>☎ ${escapeHTML(booking.phone)}${booking.email ? " · " + escapeHTML(booking.email) : ""}</p>
        ${booking.notes ? `<p>Note: ${escapeHTML(booking.notes)}</p>` : ""}
        <p><b>${money(booking.price_kes)}</b> · ${escapeHTML(booking.status)}</p>
      </div>
      ${booking.status === "confirmed" ? `<button class="btn danger small" data-cancel="${escapeHTML(booking.id)}" type="button">Cancel</button>` : ""}
    </article>
  `).join("");
}

async function getAdminToken(){
  const result = await authClient.token();

  if(result.error || !result.data?.token){
    throw new Error("Your admin session has expired. Please sign in again.");
  }

  return result.data.token;
}

async function loadAdminBookings(){
  try{
    const token = await getAdminToken();

    adminBookings = await apiRequest("/api/admin/bookings",{
      headers:{Authorization:`Bearer ${token}`}
    });

    renderAdmin();

  }catch(error){
    alert("Could not load bookings: " + error.message);
  }
}

async function refreshAdminSession(){
  if(!$("#loginPanel")) return;

  const result = await authClient.getSession();
  const session = result.data?.session;

  $("#loginPanel").classList.toggle("hidden",!!session);
  $("#adminPanel").classList.toggle("hidden",!session);

  if(session){
    await loadAdminBookings();
  }
}

async function initialiseAdminPage(){
  if(!$("#loginForm")) return;

  try{
    const neonAuth = await import("https://esm.sh/@neon/auth");
    authClient = neonAuth.createAuthClient(AUTH_URL);

    await refreshAdminSession();

  }catch(error){
    notice($("#loginNotice"),"Could not connect to Neon Auth: " + error.message,"bad");
    return;
  }

  $("#loginForm").addEventListener("submit",async event => {
    event.preventDefault();

    try{
      const result = await authClient.signIn.email({
        email:$("#adminEmail").value.trim(),
        password:$("#adminPassword").value
      });

      if(result.error){
        notice($("#loginNotice"),result.error.message,"bad");
        return;
      }

      notice($("#loginNotice"),"Signed in successfully!","ok");
      await refreshAdminSession();

    }catch(error){
      notice($("#loginNotice"),error.message,"bad");
    }
  });

$("#forgotPassword").addEventListener("click", async () => {
  const email = $("#adminEmail").value.trim();

  if (!email) {
    notice($("#loginNotice"), "Please enter your admin email first.", "bad");
    $("#adminEmail").focus();
    return;
  }

  try {
    const result = await authClient.requestPasswordReset({
      email: email,
      redirectTo: "https://michelle254-design.github.io/salon-booking-system/reset-password.html"
    });

    if (result.error) {
      notice($("#loginNotice"), result.error.message, "bad");
      return;
    }

    notice($("#loginNotice"), "Check your email for password reset instructions.", "ok");
  } catch (error) {
    notice($("#loginNotice"), error.message, "bad");
  }
});

  $("#logout").addEventListener("click",async () => {
    await authClient.signOut();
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

    try{
      const token = await getAdminToken();

      await apiRequest(`/api/admin/bookings/${encodeURIComponent(booking.id)}/cancel`,{
        method:"PATCH",
        headers:{Authorization:`Bearer ${token}`}
      });

      await loadAdminBookings();

    }catch(error){
      alert(error.message);
    }
  });

  $("#exportCsv").addEventListener("click",() => {
    if(!adminBookings.length){
      alert("No bookings to export.");
      return;
    }

    const columns = ["customer_name","phone","email","service_name","stylist","appointment_date","start_time","price_kes","status","notes"];

    const cell = value => `"${String(value ?? "").replace(/"/g,'""')}"`;

    const csv = [
      columns.join(","),
      ...adminBookings.map(booking => columns.map(column => cell(booking[column])).join(","))
    ].join("\r\n");

    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
    anchor.download = "salon-bookings.csv";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  });
}

if($("#year")){
  $("#year").textContent = new Date().getFullYear();
}

initialiseBookingPage();
initialiseAdminPage();
