const root = document.documentElement;
const body = document.body;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Footer and live Nepal time.
const yearEl = document.getElementById('year');
const clockEl = document.getElementById('statusClock');
const syncEl = document.getElementById('syncTime');
yearEl.textContent = new Date().getFullYear();
function updateClock(){
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kathmandu',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(now);
  const get = type => parts.find(part => part.type === type)?.value || '--';
  const current = `${get('hour')}:${get('minute')}:${get('second')} NPT`;
  clockEl.textContent = current;
  syncEl.textContent = `today · ${current}`;
}
updateClock();
setInterval(updateClock, 1000);

// Live Systems Pulse: public, no-secret data for Sitapaila, Kathmandu.
(function liveSystemsPulse(){
  const pulseStatus = document.getElementById('pulseStatus');
  const pulseStatusDot = document.getElementById('pulseStatusDot');
  const pulseUpdated = document.getElementById('pulseUpdated');
  const pulseRefresh = document.getElementById('pulseRefresh');
  const pulseConnection = document.querySelector('.live-connection');
  const weatherTitle = document.getElementById('weather-title');
  const weatherGlyph = document.getElementById('weatherGlyph');
  const weatherTemperature = document.getElementById('weatherTemperature');
  const weatherFeels = document.getElementById('weatherFeels');
  const weatherHumidity = document.getElementById('weatherHumidity');
  const weatherWind = document.getElementById('weatherWind');
  const weatherRain = document.getElementById('weatherRain');
  const weatherNote = document.getElementById('weatherNote');
  const githubRepos = document.getElementById('githubRepos');
  const githubFollowers = document.getElementById('githubFollowers');
  const githubFollowing = document.getElementById('githubFollowing');
  const repoList = document.getElementById('repoList');
  if(!pulseStatus || !weatherTitle || !repoList) return;

  const location = {latitude:27.732864, longitude:85.24719, label:'Sitapaila, Kathmandu'};
  const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
  weatherUrl.search = new URLSearchParams({
    latitude:location.latitude,
    longitude:location.longitude,
    current:'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,precipitation,weather_code,is_day',
    timezone:'Asia/Kathmandu'
  });
  const githubProfileUrl = 'https://api.github.com/users/HariPandey41';
  const githubReposUrl = 'https://api.github.com/users/HariPandey41/repos?per_page=4&sort=updated&direction=desc';
  const cachePrefix = 'hari-pulse-';
  const weatherMaxAge = 10 * 60 * 1000;
  const githubMaxAge = 30 * 60 * 1000;
  const weatherLabels = {
    0:'Clear sky',1:'Mainly clear',2:'Partly cloudy',3:'Overcast',45:'Foggy',48:'Rime fog',
    51:'Light drizzle',53:'Drizzle',55:'Dense drizzle',56:'Freezing drizzle',57:'Heavy freezing drizzle',
    61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Heavy freezing rain',
    71:'Light snow',73:'Snowfall',75:'Heavy snowfall',77:'Snow grains',80:'Light showers',
    81:'Showers',82:'Heavy showers',85:'Snow showers',86:'Heavy snow showers',95:'Thunderstorm',
    96:'Thunderstorm with hail',99:'Thunderstorm with heavy hail'
  };
  const weatherGlyphs = {0:'☼',1:'◌',2:'◒',3:'◉',45:'≋',48:'≋',51:'∿',53:'∿',55:'∿',61:'∿',63:'∿',65:'∿',80:'∿',81:'∿',82:'∿',95:'ϟ'};

  function readCache(key){
    try{
      const value = JSON.parse(localStorage.getItem(cachePrefix + key));
      return value && value.data ? value : null;
    }catch(error){ return null; }
  }
  function writeCache(key,data){
    try{ localStorage.setItem(cachePrefix + key, JSON.stringify({savedAt:Date.now(),data})); }catch(error){}
  }
  async function fetchCached(url,key,maxAge,force){
    const cached = readCache(key);
    if(!force && cached && Date.now() - cached.savedAt < maxAge) return cached.data;
    try{
      const response = await fetch(url,{headers:{Accept:'application/json'}});
      if(!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      writeCache(key,data);
      return data;
    }catch(error){
      if(cached) return cached.data;
      throw error;
    }
  }
  function setPulseStatus(label,isError=false){
    pulseStatus.textContent = label;
    pulseConnection.classList.toggle('is-error',isError);
    pulseStatusDot.setAttribute('aria-label',isError ? 'Data connection degraded' : 'Data connection active');
  }
  function formatNumber(value,digits=0){
    return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : '--';
  }
  function weatherLabel(code){ return weatherLabels[code] || 'Conditions available'; }
  function weatherGlyphFor(code,isDay){
    if(Number(code) === 0) return isDay ? '☼' : '◐';
    return weatherGlyphs[code] || '◌';
  }
  function formatRelativeDate(dateString){
    if(!dateString) return 'recently';
    const age = Math.max(0,Date.now() - new Date(dateString).getTime());
    const minutes = Math.floor(age / 60000);
    if(minutes < 1) return 'just now';
    if(minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if(hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  }
  function escapeHtml(value){
    return String(value ?? '').replace(/[&<>'"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','\"':'&quot;'}[character]));
  }
  function renderWeather(data){
    const current = data.current || {};
    const code = Number(current.weather_code);
    const isDay = Number(current.is_day) === 1;
    weatherTitle.textContent = weatherLabel(code);
    weatherGlyph.textContent = weatherGlyphFor(code,isDay);
    weatherTemperature.textContent = `${formatNumber(current.temperature_2m)}°C`;
    weatherFeels.textContent = `Feels like ${formatNumber(current.apparent_temperature)}°C`;
    weatherHumidity.textContent = `${formatNumber(current.relative_humidity_2m)}%`;
    weatherWind.textContent = `${formatNumber(current.wind_speed_10m,1)} km/h`;
    weatherRain.textContent = `${formatNumber(current.precipitation,1)} mm`;
    weatherNote.textContent = `Current conditions · ${location.label} · ${data.timezone_abbreviation || 'NPT'}`;
  }
  function renderGithub(profile,repositories){
    githubRepos.textContent = profile.public_repos ?? '--';
    githubFollowers.textContent = profile.followers ?? '--';
    githubFollowing.textContent = profile.following ?? '--';
    const visibleRepos = Array.isArray(repositories) ? repositories.filter(repo => !repo.fork).slice(0,3) : [];
    repoList.innerHTML = visibleRepos.length ? visibleRepos.map(repo => `<a class="repo-item" href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener"><strong>${escapeHtml(repo.name)}</strong><span>${escapeHtml(repo.language || 'public build')} · ${formatRelativeDate(repo.updated_at)}</span></a>`).join('') : '<div class="repo-placeholder">No public builds to display yet.</div>';
  }
  async function loadPulse(force=false){
    pulseRefresh.disabled = true;
    pulseRefresh.classList.add('is-loading');
    setPulseStatus('syncing');
    const results = await Promise.allSettled([
      fetchCached(weatherUrl.toString(),'weather',weatherMaxAge,force),
      fetchCached(githubProfileUrl,'github-profile',githubMaxAge,force),
      fetchCached(githubReposUrl,'github-repos',githubMaxAge,force)
    ]);
    const weatherResult = results[0];
    const profileResult = results[1];
    const repositoriesResult = results[2];
    const errors = [];
    if(weatherResult.status === 'fulfilled') renderWeather(weatherResult.value);
    else { errors.push('weather'); weatherTitle.textContent = 'Signal unavailable'; weatherNote.textContent = 'Weather data is temporarily offline. Try refresh shortly.'; }
    if(profileResult.status === 'fulfilled' && repositoriesResult.status === 'fulfilled') renderGithub(profileResult.value,repositoriesResult.value);
    else { errors.push('github'); repoList.innerHTML = '<div class="repo-placeholder">Build activity is temporarily unavailable.</div>'; }
    const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kathmandu',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());
    const get = type => parts.find(part => part.type === type)?.value || '--';
    pulseUpdated.textContent = `${get('hour')}:${get('minute')} NPT`;
    setPulseStatus(errors.length ? 'degraded' : 'live',Boolean(errors.length));
    pulseRefresh.disabled = false;
    pulseRefresh.classList.remove('is-loading');
  }
  pulseRefresh.addEventListener('click',() => loadPulse(true));
  loadPulse();
  setInterval(() => loadPulse(false),30 * 60 * 1000);
})();

// Theme preference with a small, persistent control.
const themeToggle = document.getElementById('themeToggle');
const storedTheme = localStorage.getItem('hari-theme');
if(storedTheme === 'light') body.classList.add('light');
function updateThemeButton(){
  const light = body.classList.contains('light');
  themeToggle.setAttribute('aria-pressed', String(light));
  themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  themeToggle.querySelector('.theme-icon').textContent = light ? '☼' : '◐';
}
updateThemeButton();
themeToggle.addEventListener('click', () => {
  body.classList.toggle('light');
  localStorage.setItem('hari-theme', body.classList.contains('light') ? 'light' : 'dark');
  updateThemeButton();
});

// Mobile navigation.
const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');
function closeMenu(){
  navLinks.classList.remove('open');
  navToggle.setAttribute('aria-expanded', 'false');
  navToggle.setAttribute('aria-label', 'Open navigation');
}
navToggle.addEventListener('click', () => {
  const open = navLinks.classList.toggle('open');
  navToggle.setAttribute('aria-expanded', String(open));
  navToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});
navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));

// Scroll chrome: navbar state, progress bar, and active section.
const navbar = document.getElementById('navbar');
const progress = document.getElementById('scrollProgress');
const sectionLinks = [...document.querySelectorAll('.nav-link')];
const observedSections = sectionLinks.map(link => document.getElementById(link.dataset.section)).filter(Boolean);
function updateScrollChrome(){
  const scrollTop = window.scrollY;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  progress.style.width = `${maxScroll > 0 ? (scrollTop / maxScroll) * 100 : 0}%`;
  navbar.classList.toggle('scrolled', scrollTop > 20);
}
window.addEventListener('scroll', updateScrollChrome, {passive:true});
updateScrollChrome();
const sectionObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if(entry.isIntersecting){
      sectionLinks.forEach(link => link.classList.toggle('active', link.dataset.section === entry.target.id));
    }
  });
},{rootMargin:'-28% 0px -58% 0px',threshold:0});
observedSections.forEach(section => sectionObserver.observe(section));

// Reveal sections as they enter the viewport.
const revealItems = document.querySelectorAll('.reveal');
if(reduceMotion){ revealItems.forEach(item => item.classList.add('in-view')); }
else{
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach((entry,index) => {
      if(entry.isIntersecting){
        entry.target.style.transitionDelay = `${Math.min(index * 35, 180)}ms`;
        entry.target.classList.add('in-view');
        revealObserver.unobserve(entry.target);
      }
    });
  },{threshold:.12,rootMargin:'0px 0px -35px 0px'});
  revealItems.forEach(item => revealObserver.observe(item));
}

// Metric count-up.
const countItems = document.querySelectorAll('.count');
function animateCount(el){
  const target = Number(el.dataset.count);
  if(reduceMotion){el.textContent = target;return;}
  const started = performance.now();
  const duration = 950;
  function step(now){
    const progressValue = Math.min((now - started) / duration, 1);
    const eased = 1 - Math.pow(1 - progressValue, 3);
    el.textContent = Math.round(target * eased);
    if(progressValue < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
const countObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if(entry.isIntersecting){animateCount(entry.target);countObserver.unobserve(entry.target);}
  });
},{threshold:.8});
countItems.forEach(item => countObserver.observe(item));

// Project filters.
const filterButtons = document.querySelectorAll('.filter-button');
const projectCards = document.querySelectorAll('.project-card');
filterButtons.forEach(button => button.addEventListener('click', () => {
  filterButtons.forEach(item => item.classList.toggle('active', item === button));
  const filter = button.dataset.filter;
  projectCards.forEach(card => {
    const visible = filter === 'all' || card.dataset.category === filter;
    card.classList.toggle('is-hidden', !visible);
    if(visible){card.classList.remove('in-view');requestAnimationFrame(() => card.classList.add('in-view'));}
  });
}));

// Copy contact detail with a visible confirmation.
const toast = document.getElementById('toast');
let toastTimer;
function showToast(message){
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
}
document.querySelectorAll('.copy-button').forEach(button => button.addEventListener('click', async () => {
  const value = button.dataset.copy;
  try{
    await navigator.clipboard.writeText(value);
    showToast('Email copied to clipboard');
    button.querySelector('span').textContent = 'copied';
    setTimeout(() => {button.querySelector('span').textContent = 'copy';}, 1800);
  }catch(error){
    showToast(value);
  }
}));

// Lightweight network field for the hero. It is decorative and respects reduced motion.
(function networkCanvas(){
  const canvas = document.getElementById('netCanvas');
  const ctx = canvas.getContext('2d');
  let width = 0; let height = 0; let dpr = 1; let nodes = []; let pulses = []; let lastPulse = 0;
  function resize(){
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = width * dpr; canvas.height = height * dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const count = width < 650 ? 9 : 17;
    nodes = Array.from({length:count},(_,index) => {
      const angle = (index / count) * Math.PI * 2 + (index % 3) * .09;
      const radius = Math.min(width,height) * (.32 + (index % 4) * .045);
      return {x:width*.51 + Math.cos(angle)*radius,y:height*.48 + Math.sin(angle)*radius,r:1.5 + (index%3)*.5,phase:index*1.31};
    });
  }
  function spawnPulse(){
    const target = nodes[Math.floor(Math.random()*nodes.length)];
    if(target) pulses.push({target,t:0});
  }
  function draw(time){
    ctx.clearRect(0,0,width,height);
    const hub = {x:width*.51,y:height*.48};
    nodes.forEach(node => {ctx.strokeStyle='rgba(109,231,207,.12)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(hub.x,hub.y);ctx.lineTo(node.x,node.y);ctx.stroke();});
    nodes.forEach(node => {const bob=reduceMotion?0:Math.sin(time/1150+node.phase)*2;ctx.fillStyle='rgba(243,247,247,.48)';ctx.beginPath();ctx.arc(node.x,node.y+bob,node.r,0,Math.PI*2);ctx.fill();});
    const glow=10 + (reduceMotion?0:Math.sin(time/700)*2);const gradient=ctx.createRadialGradient(hub.x,hub.y,0,hub.x,hub.y,glow*4);gradient.addColorStop(0,'rgba(109,231,207,.32)');gradient.addColorStop(1,'rgba(109,231,207,0)');ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(hub.x,hub.y,glow*4,0,Math.PI*2);ctx.fill();ctx.fillStyle='#6de7cf';ctx.beginPath();ctx.arc(hub.x,hub.y,3.5,0,Math.PI*2);ctx.fill();
    pulses.forEach(pulse => {pulse.t += .013;const x=hub.x+(pulse.target.x-hub.x)*pulse.t;const y=hub.y+(pulse.target.y-hub.y)*pulse.t;ctx.fillStyle=`rgba(243,188,114,${Math.sin(Math.min(pulse.t,1)*Math.PI)})`;ctx.beginPath();ctx.arc(x,y,2.2,0,Math.PI*2);ctx.fill();});
    pulses=pulses.filter(pulse => pulse.t<1);
    if(!reduceMotion && time-lastPulse>800){spawnPulse();lastPulse=time;requestAnimationFrame(draw);}
  }
  resize();window.addEventListener('resize',resize);draw(0);if(!reduceMotion)requestAnimationFrame(draw);
})();
