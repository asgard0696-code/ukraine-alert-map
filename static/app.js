const map = L.map('map', {
  zoomControl: false,
  attributionControl: false,
  minZoom: 5,
  maxZoom: 8,
  maxBoundsViscosity: 0.7
}).setView([48.7, 31.4], 6);

map.createPane('baseMapPane');
map.getPane('baseMapPane').style.zIndex = 120;
map.getPane('baseMapPane').style.pointerEvents = 'none';
map.createPane('settlementPane');
map.getPane('settlementPane').style.zIndex = 640;
map.getPane('settlementPane').style.pointerEvents = 'none';
const SHOW_SETTLEMENT_POINTS = false;

L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png', {
  pane: 'baseMapPane',
  subdomains: 'abcd',
  maxZoom: 19,
  opacity: 0.95
}).addTo(map);

const settlementLayer = L.layerGroup().addTo(map);
const settlementRenderer = L.canvas({ pane: 'settlementPane', padding: 0.25 });
const settlementCache = new Map();
let settlementAbortController = null;
let settlementUpdateTimer = null;

function settlementKindsForZoom() {
  const zoom = map.getZoom();
  if (zoom >= 7) return ['city', 'town', 'village', 'hamlet'];
  return ['city', 'town', 'village'];
}

function settlementStyle(place) {
  if (place === 'city') return { radius: 3.2, fillColor: '#f8fafc', fillOpacity: 0.86, color: '#0f172a', weight: 0.7, opacity: 0.65 };
  if (place === 'town') return { radius: 2.5, fillColor: '#e2e8f0', fillOpacity: 0.76, color: '#0f172a', weight: 0.55, opacity: 0.52 };
  if (place === 'village') return { radius: 1.8, fillColor: '#cbd5e1', fillOpacity: 0.58, color: '#0f172a', weight: 0.35, opacity: 0.34 };
  return { radius: 1.25, fillColor: '#cbd5e1', fillOpacity: 0.42, color: '#0f172a', weight: 0.25, opacity: 0.25 };
}

function settlementCacheKey(bounds, kinds) {
  const step = 0.25;
  const south = Math.floor(bounds.getSouth() / step) * step;
  const west = Math.floor(bounds.getWest() / step) * step;
  const north = Math.ceil(bounds.getNorth() / step) * step;
  const east = Math.ceil(bounds.getEast() / step) * step;
  return `${kinds.join(',')}|${south.toFixed(2)},${west.toFixed(2)},${north.toFixed(2)},${east.toFixed(2)}`;
}

function overpassQuery(bounds, kinds) {
  const bbox = [
    bounds.getSouth().toFixed(5),
    bounds.getWest().toFixed(5),
    bounds.getNorth().toFixed(5),
    bounds.getEast().toFixed(5)
  ].join(',');
  const filters = kinds.map(kind => `node["place"="${kind}"](${bbox});`).join('');
  return `[out:json][timeout:20];(${filters});out center qt;`;
}

function drawSettlementPoints(elements) {
  settlementLayer.clearLayers();
  if (!SHOW_SETTLEMENT_POINTS) return;
  const seen = new Set();
  for (const item of elements || []) {
    if (!item || item.type !== 'node' || typeof item.lat !== 'number' || typeof item.lon !== 'number') continue;
    const place = item.tags?.place || 'village';
    const key = `${item.lat.toFixed(5)},${item.lon.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    L.circleMarker([item.lat, item.lon], {
      ...settlementStyle(place),
      renderer: settlementRenderer,
      pane: 'settlementPane',
      interactive: false
    }).addTo(settlementLayer);
  }
}

async function updateSettlementPoints() {
  if (!SHOW_SETTLEMENT_POINTS) {
    settlementLayer.clearLayers();
    return;
  }
  const bounds = map.getBounds().pad(0.08);
  const kinds = settlementKindsForZoom();
  const key = settlementCacheKey(bounds, kinds);

  if (settlementCache.has(key)) {
    drawSettlementPoints(settlementCache.get(key));
    return;
  }

  if (settlementAbortController) settlementAbortController.abort();
  settlementAbortController = new AbortController();

  try {
    const url = 'https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(overpassQuery(bounds, kinds));
    const response = await fetch(url, { signal: settlementAbortController.signal, cache: 'force-cache' });
    if (!response.ok) throw new Error(`Overpass ${response.status}`);
    const data = await response.json();
    const elements = Array.isArray(data.elements) ? data.elements : [];
    settlementCache.set(key, elements);
    drawSettlementPoints(elements);
  } catch (error) {
    if (error.name !== 'AbortError') console.warn('Settlement points failed:', error);
  }
}

function scheduleSettlementUpdate() {
  if (!SHOW_SETTLEMENT_POINTS) {
    settlementLayer.clearLayers();
    return;
  }
  window.clearTimeout(settlementUpdateTimer);
  settlementUpdateTimer = window.setTimeout(updateSettlementPoints, 450);
}

L.control.zoom({ position: 'topright' }).addTo(map);
map.on('zoomend', () => { updateDistrictLabelVisibility(); updateDistrictLayerVisibility(); updateRayonLabelsVisibility(); });
if (SHOW_SETTLEMENT_POINTS) {
  map.on('zoomend moveend', scheduleSettlementUpdate);
  scheduleSettlementUpdate();
}

map.createPane('threatMarkerPane');
map.getPane('threatMarkerPane').style.zIndex = 820;
map.getPane('threatMarkerPane').style.pointerEvents = 'auto';
map.createPane('guaranteedMarkerPane');
map.getPane('guaranteedMarkerPane').style.zIndex = 920;
map.getPane('guaranteedMarkerPane').style.pointerEvents = 'auto';
map.createPane('guaranteedLinePane');
map.getPane('guaranteedLinePane').style.zIndex = 760;
map.getPane('guaranteedLinePane').style.pointerEvents = 'none';
map.createPane('rayonPane');
map.getPane('rayonPane').style.zIndex = 410;
map.getPane('rayonPane').style.pointerEvents = 'auto';
map.createPane('rayonLabelPane');
map.getPane('rayonLabelPane').style.zIndex = 615;
map.getPane('rayonLabelPane').style.pointerEvents = 'none';
map.createPane('districtLayerPane');
map.getPane('districtLayerPane').style.zIndex = 430;
map.getPane('districtLayerPane').style.pointerEvents = 'auto';
map.createPane('oblastOutlinePane');
map.getPane('oblastOutlinePane').style.zIndex = 520;
map.getPane('oblastOutlinePane').style.pointerEvents = 'none';
map.createPane('kyivGlowPane');
map.getPane('kyivGlowPane').style.zIndex = 526;
map.getPane('kyivGlowPane').style.pointerEvents = 'none';
map.createPane('kyivOutlinePane');
map.getPane('kyivOutlinePane').style.zIndex = 530;
map.getPane('kyivOutlinePane').style.pointerEvents = 'none';

map.createPane('threatLinePane');
map.getPane('threatLinePane').style.zIndex = 755;
map.getPane('threatLinePane').style.pointerEvents = 'none';


const UKRAINE_DEFAULT_VIEW = {
  center: [48.7, 31.4],
  zoom: 6
};

const compassControl = L.control({ position: 'topleft' });

compassControl.onAdd = function () {
  const div = L.DomUtil.create('div', 'leaflet-control compass-control');
  div.id = 'mapCompass';
  div.title = 'Північ / повернути огляд карти';

  div.innerHTML = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="43" fill="rgba(17,24,33,0.88)" stroke="rgba(248,250,252,0.45)" stroke-width="2"/>
      <circle cx="50" cy="50" r="28" fill="none" stroke="rgba(248,250,252,0.22)" stroke-width="1.5"/>

      <path d="M50 10 L58 47 L50 42 L42 47 Z" fill="#f8fafc"/>
      <path d="M50 90 L42 53 L50 58 L58 53 Z" fill="rgba(248,250,252,0.58)"/>
      <path d="M10 50 L47 42 L42 50 L47 58 Z" fill="rgba(248,250,252,0.58)"/>
      <path d="M90 50 L53 58 L58 50 L53 42 Z" fill="rgba(248,250,252,0.58)"/>

      <path d="M50 17 L54 47 L50 44 L46 47 Z" fill="#ef4444"/>
      <circle cx="50" cy="50" r="4" fill="#f8fafc"/>

      <text class="compass-letter" x="50" y="8">Пн</text>
      <text class="compass-letter" x="92" y="51">Сх</text>
      <text class="compass-letter" x="50" y="93">Пд</text>
      <text class="compass-letter" x="8" y="51">Зх</text>
    </svg>
    <div class="compass-reset-hint">центр</div>
  `;

  L.DomEvent.disableClickPropagation(div);
  L.DomEvent.disableScrollPropagation(div);

  div.addEventListener('click', function (event) {
    event.preventDefault();
    event.stopPropagation();
    map.setView(UKRAINE_DEFAULT_VIEW.center, UKRAINE_DEFAULT_VIEW.zoom, { animate: true });
  });

  return div;
};

compassControl.addTo(map);



const GEO_BASE = 'https://raw.githubusercontent.com/EugeneBorshch/ukraine_geojson/master/';

const REGION_FILES = {
  'Вінницька область': 'UA_05_Vinnytska.geojson',
  'Волинська область': 'UA_07_Volynska.geojson',
  'Луганська область': 'UA_09_Luhanska.geojson',
  'Дніпропетровська область': 'UA_12_Dnipropetrovska.geojson',
  'Донецька область': 'UA_14_Donetska.geojson',
  'Житомирська область': 'UA_18_Zhytomyrska.geojson',
  'Закарпатська область': 'UA_21_Zakarpatska.geojson',
  'Запорізька область': 'UA_23_Zaporizka.geojson',
  'Івано-Франківська область': 'UA_26_Ivano_Frankivska.geojson',
  'Київська область': 'UA_32_Kyivska.geojson',
  'Кіровоградська область': 'UA_35_Kirovohradska.geojson',
  'АР Крим': 'UA_43_Avtonomna_Respublika_Krym.geojson',
  'Львівська область': 'UA_46_Lvivska.geojson',
  'Миколаївська область': 'UA_48_Mykolaivska.geojson',
  'Одеська область': 'UA_51_Odeska.geojson',
  'Полтавська область': 'UA_53_Poltavska.geojson',
  'Рівненська область': 'UA_56_Rivnenska.geojson',
  'Сумська область': 'UA_59_Sumska.geojson',
  'Тернопільська область': 'UA_61_Ternopilska.geojson',
  'Харківська область': 'UA_63_Kharkivska.geojson',
  'Херсонська область': 'UA_65_Khersonska.geojson',
  'Хмельницька область': 'UA_68_Khmelnytska.geojson',
  'Черкаська область': 'UA_71_Cherkaska.geojson',
  'Чернігівська область': 'UA_74_Chernihivska.geojson',
  'Чернівецька область': 'UA_77_Chernivetska.geojson'
};

const I18N = {
  uk: {
    title: 'Карта сповіщень України',
    brandTitle: 'Карта сповіщень України',
    navRegions: 'Регіони',
    navEvents: 'Останні події',
    navSafe: 'Безпечний режим',
    panelTitle: 'Карта сповіщень України',
    latestEvents: 'Останні події',
    connecting: 'Підключення...',
    online: 'Онлайн',
    reconnecting: 'З’єднання втрачено. Повтор...',
    wsError: 'Помилка WebSocket',
    noEvents: 'Подій ще немає.',
    noActiveAlert: 'Немає активної тривоги',
    openMessage: 'Відкрити повідомлення',
    eventDefault: 'Подія',
    regionUnknown: 'Регіон не визначено',
    regions: 'Регіони',
    direction: 'Напрямок',
    course: 'Курс',
    threatTypes: 'Типи повідомлень',
    legendActive: 'Активна повітряна тривога',
    legendJournal: 'Інші повідомлення в журналі',
    legendNoAlert: 'Немає активної тривоги',
    legendUnavailable: 'Недоступна / окрема зона',
    typeUav: 'БПЛ',
    typeUavSmall: 'шахед, дрон, geran',
    typeReconUav: 'Розвідувальні БПЛА',
    typeReconUavSmall: 'розвідники, коригувальники',
    typeCruise: 'Крилаті ракети',
    typeCruiseSmall: 'Х-101, Х-555, Х-59, Калібр, Х-55, Х-22 «Буря» / Х-32, Х-59 / Х-69',
    typeBallistic: 'Балістика',
    typeBallisticSmall: 'Іскандер, Кинджал',
    typeUnknownFast: 'Невизначені / швидкісні цілі',
    typeOreshnik: 'Загроза (Орешник)',
    typeOreshnikSmall: 'балістична загроза',
    typeKab: 'КАБ / авіабомби',
    typeKabSmall: 'керовані авіабомби',
    typeAirMig31k: 'МіГ-31К',
    typeAirMig31kSmall: 'аеробалістичний носій',
    typeAirSu34_35: 'Су-34 / Су-35',
    typeAirSu34_35Small: 'тактична авіація',
    typeAirTu95ms: 'Ту-95МС',
    typeAirTu95msSmall: 'стратегічна авіація',
    typeAirTu22m3: 'Ту-22М3',
    typeAirTu22m3Small: 'дальній бомбардувальник',
    typeLaunch: 'Пуск/ імітація',
    typeLaunchSmall: 'імітація, пуски',
    typePpo: 'ППО',
    typePpoSmall: 'робота ППО, збиття',
    typeExplosion: 'Вибухи',
    typeExplosionSmall: 'вибух, детонація',
    typeAd: 'ППО / вибухи',
    typeAdSmall: 'інформаційні повідомлення',
    panelRegionsTitle: 'Регіони України',
    panelSafeTitle: 'Безпечний режим',
    panelEventsTitle: 'Останні події',
    safeModeText: 'Карта працює у безпечному режимі: показує тільки регіональний рівень повідомлень і не відображає точні координати, маршрути або вектори руху.',
    safeModeItem1: 'Відображення тільки по областях.',
    safeModeItem2: 'Джерела в картках подій приховані.',
    safeModeItem3: 'Повітряна тривога тримається до повідомлення про відбій.',
    safeModeItem4: 'Інші загрози потрапляють у журнал подій.'
  },
  en: {
    title: 'Ukraine Alert Map',
    brandTitle: 'Ukraine Alert Map',
    navRegions: 'Regions',
    navEvents: 'Latest events',
    navSafe: 'Safe mode',
    panelTitle: 'Ukraine Alert Map',
    latestEvents: 'Latest events',
    connecting: 'Connecting...',
    online: 'Online',
    reconnecting: 'Connection lost. Retrying...',
    wsError: 'WebSocket error',
    noEvents: 'No events yet.',
    noActiveAlert: 'No active air alert',
    openMessage: 'Open message',
    eventDefault: 'Event',
    regionUnknown: 'Region not identified',
    regions: 'Regions',
    direction: 'Direction',
    course: 'Course',
    threatTypes: 'Message types',
    legendActive: 'Active air alert',
    legendJournal: 'Other messages in log',
    legendNoAlert: 'No active air alert',
    legendUnavailable: 'Unavailable / special zone',
    typeUav: 'UAV',
    typeUavSmall: 'shahed, drone, geran',
    typeReconUav: 'Recon UAVs',
    typeReconUavSmall: 'recon, spotter drones',
    typeCruise: 'Cruise missiles',
    typeCruiseSmall: 'Kh-101, Kh-555, Kh-59, Kalibr, Kh-55, Kh-22 Burya / Kh-32, Kh-59 / Kh-69',
    typeBallistic: 'Ballistic threat',
    typeBallisticSmall: 'Iskander, Kinzhal',
    typeUnknownFast: 'Unidentified / fast targets',
    typeOreshnik: 'Threat (Oreshnik)',
    typeOreshnikSmall: 'ballistic threat',
    typeKab: 'Glide bombs / KAB',
    typeKabSmall: 'guided aerial bombs',
    typeAirMig31k: 'MiG-31K',
    typeAirMig31kSmall: 'aeroballistic carrier',
    typeAirSu34_35: 'Su-34 / Su-35',
    typeAirSu34_35Small: 'tactical aviation',
    typeAirTu95ms: 'Tu-95MS',
    typeAirTu95msSmall: 'strategic aviation',
    typeAirTu22m3: 'Tu-22M3',
    typeAirTu22m3Small: 'long-range bomber',
    typeLaunch: 'Launches / threat',
    typeLaunchSmall: 'launch reports',
    typePpo: 'Air defense',
    typePpoSmall: 'AD work, interception',
    typeExplosion: 'Explosions',
    typeExplosionSmall: 'explosion, detonation',
    typeAd: 'AD / explosions',
    typeAdSmall: 'informational messages',
    panelRegionsTitle: 'Regions of Ukraine',
    panelSafeTitle: 'Safe mode',
    panelEventsTitle: 'Latest events',
    safeModeText: 'The map works in safe mode: it shows only regional-level messages and does not display exact coordinates, routes, or movement vectors.',
    safeModeItem1: 'Only regional display is used.',
    safeModeItem2: 'Sources are hidden in event cards.',
    safeModeItem3: 'An air alert stays active until an all-clear message.',
    safeModeItem4: 'Other threats are shown in the event log.'
  }
};

const CATEGORY_TRANSLATIONS = {
  'БПЛА / Shahed': 'UAV / Shahed',
  'БПЛА': 'UAV',
  'Крилаті ракети': 'Cruise missiles',
  'Ракетна небезпека': 'Missile threat',
  'Балістика': 'Ballistic threat',
  'Загроза (Орешник)': 'Threat (Oreshnik)',
  'КАБ / авіабомби': 'Glide bombs / KAB',
  'Авіація / тип літака': 'Aircraft / type',
  'Авіація / МіГ-31К': 'Aircraft / MiG-31K',
  'Авіація / Су-34 / Су-35': 'Aircraft / Su-34 / Su-35',
  'Авіація / Ту-95МС': 'Aircraft / Tu-95MS',
  'Авіація / Ту-22М3': 'Aircraft / Tu-22M3',
  'Авіаційна небезпека': 'Aircraft threat',
  'Пуски / загроза': 'Launches / threat',
  'ППО / вибухи': 'Air defense / explosions',
  'ППО': 'Air defense',
  'Пуск імітація': 'Launch imitation',
  'Вибухи': 'Explosions',
  'Вибухи / прильоти': 'Explosions',
  'Тривога': 'Air alert',
  'Повітряна тривога': 'Air alert',
  'Відбій повітряної тривоги': 'Air alert all-clear',
  'Відбій тривоги': 'All-clear',
  'Ціль не фіксується': 'Target no longer detected'
};

let currentLang = localStorage.getItem('uaAlertMapLang') || 'uk';
if (!['uk', 'en'].includes(currentLang)) currentLang = 'uk';
let currentEvents = [];
let currentStats = null;

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.uk[key] || key;
}

function translateCategory(category) {
  if (!category) return t('eventDefault');
  if (currentLang === 'uk') return category;
  return CATEGORY_TRANSLATIONS[category] || category;
}

function applyLanguage() {
  document.documentElement.lang = currentLang;
  document.title = t('title');

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(key);
  });

  const compass = document.getElementById('mapCompass');
  if (compass) {
    compass.title = currentLang === 'en' ? 'Північ / повернути огляд карти' : 'Північ / повернути огляд карти';
  }

  const langBtn = document.getElementById('langToggle');
  if (langBtn) langBtn.textContent = currentLang === 'uk' ? 'EN' : 'UA';

  const status = document.getElementById('connection');
  if (status && status.dataset.state) status.textContent = t(status.dataset.state);
}


function setActiveNav(id) {
  document.querySelectorAll('.nav-action').forEach(btn => btn.classList.remove('active'));
  if (id) {
    const btn = document.getElementById(id);
    if (btn) btn.classList.add('active');
  }
}

function openFloatingPanel(title, htmlContent, activeNavId) {
  const panel = document.getElementById('floatingPanel');
  const titleEl = document.getElementById('floatingPanelTitle');
  const body = document.getElementById('floatingPanelBody');

  if (!panel || !titleEl || !body) return;

  titleEl.textContent = title;
  body.innerHTML = htmlContent;
  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  setActiveNav(activeNavId);
}

function closeFloatingPanel() {
  const panel = document.getElementById('floatingPanel');
  if (!panel) return;
  panel.classList.remove('open');
  panel.setAttribute('aria-hidden', 'true');
  setActiveNav(null);
}

function regionStatusClass(region) {
  const item = currentState && currentState[region];
  if (!item) return '';
  return item.level || '';
}

function renderRegionsPanel() {
  const regions = [...new Set([...Object.keys(REGION_FILES), 'Київ', 'Севастополь'])]
    .sort((a, b) => a.localeCompare(b, 'uk'));
  const rows = regions.map(region => {
    const status = regionStatusClass(region);
    return `
      <button class="region-item" type="button" data-region="${escapeHtml(region)}">
        <span>${escapeHtml(region)}</span>
        <span class="region-status ${escapeHtml(status)}"></span>
      </button>
    `;
  }).join('');

  openFloatingPanel(t('panelRegionsTitle'), `<div class="region-list">${rows}</div>`, 'navRegions');

  document.querySelectorAll('.region-item[data-region]').forEach(btn => {
    btn.addEventListener('click', () => {
      const region = btn.getAttribute('data-region');
      focusRegion(region);
    });
  });
}

function focusRegion(region) {
  if (!region) return;

  const layer = regionLayers[region];
  if (layer) {
    try {
      map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 7 });
      layer.eachLayer(l => l.openPopup && l.openPopup());
      closeFloatingPanel();
    } catch (e) {
      console.warn('Could not focus region:', e);
    }
    return;
  }

  const marker = specialMarkers[region];
  if (marker) {
    map.setView(marker.getLatLng(), 7);
    marker.openPopup();
    closeFloatingPanel();
  }
}

function renderSafePanel() {
  const html = `
    <div class="safe-card">
      <p><b>${escapeHtml(t('panelSafeTitle'))}</b></p>
      <p>${escapeHtml(t('safeModeText'))}</p>
      <ul class="safe-list">
        <li>${escapeHtml(t('safeModeItem1'))}</li>
        <li>${escapeHtml(t('safeModeItem2'))}</li>
        <li>${escapeHtml(t('safeModeItem3'))}</li>
        <li>${escapeHtml(t('safeModeItem4'))}</li>
      </ul>
    </div>
  `;
  openFloatingPanel(t('panelSafeTitle'), html, 'navSafe');
}

function focusEventsPanel() {
  const panel = document.getElementById('panel');
  if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'end' });

  const events = document.getElementById('events');
  if (events) {
    events.style.outline = '2px solid rgba(147,197,253,0.55)';
    events.style.borderRadius = '10px';
    setTimeout(() => {
      events.style.outline = '';
      events.style.borderRadius = '';
    }, 1200);
  }

  closeFloatingPanel();
  setActiveNav('navEvents');
  setTimeout(() => setActiveNav(null), 1200);
}


function setupControls() {
  const langBtn = document.getElementById('langToggle');
  if (langBtn) {
    langBtn.onclick = () => {
      currentLang = currentLang === 'uk' ? 'en' : 'uk';
      localStorage.setItem('uaAlertMapLang', currentLang);
      applyLanguage();
      renderEvents(currentEvents);
      updateMap(currentState);

      const active = document.querySelector('.nav-action.active');
      if (active && active.id === 'navRegions') renderRegionsPanel();
      if (active && active.id === 'navSafe') renderSafePanel();
    };
  }

  const board = document.getElementById('threatBoard');
  const toggle = document.getElementById('threatToggle');
  if (board && toggle) {
    toggle.onclick = () => {
      board.classList.toggle('collapsed');
      toggle.textContent = board.classList.contains('collapsed') ? '›' : '‹';
    };
  }


  const navRegions = document.getElementById('navRegions');
  if (navRegions) navRegions.onclick = renderRegionsPanel;

  const navEvents = document.getElementById('navEvents');
  if (navEvents) navEvents.onclick = focusEventsPanel;

  const navSafe = document.getElementById('navSafe');
  if (navSafe) navSafe.onclick = renderSafePanel;

  const panelClose = document.getElementById('floatingPanelClose');
  if (panelClose) panelClose.onclick = closeFloatingPanel;

  applyLanguage();
}



const regionLayers = {};
const rayonLayers = {};
const rayonLabels = {};
let rayonBaseLayer = null;
const districtLayers = {};
const oblastOutlineLayers = {};
let kyivCityOutline = null;
let kyivCityGlowLayers = [];
let kyivCityLabel = null;
let kyivCityFeature = null;
let kyivCityBaseLayer = null;
const districtLabels = {};
const specialMarkers = {};
const labels = {};
let centers = {};
let currentState = {};
let polygonsLoaded = false;

function colorFor(level, region) {
  // Stage 1 visual style: темна карта + червоні активні території, як на референсі.
  if (region === 'АР Крим' || region === 'Севастополь') return '#6f3f34';
  if (level === 'danger') return '#9f101a';
  if (level === 'warning') return '#8e1b1f';
  if (level === 'info') return '#6b1e20';
  if (level === 'clear') return '#1b2632';
  return '#1d2733';
}

function borderFor(level) {
  if (level === 'danger') return '#2f3942';
  if (level === 'warning') return '#2e3943';
  if (level === 'info') return '#2b3540';
  if (level === 'clear') return '#2d3944';
  return '#27323d';
}

function ukrainianTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(currentLang === 'en' ? 'en-GB' : 'uk-UA', { hour12: false });
  } catch (e) {
    return iso;
  }
}

function parseEventDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDurationMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts = [];
  if (days) parts.push(`${days} д`);
  if (hours) parts.push(`${hours} год`);
  if (minutes || parts.length === 0) parts.push(`${minutes} хв`);
  return parts.join(' ');
}

function formatAlertDuration(item) {
  if (!item) return '';
  const started = parseEventDate(item.started_at || item.timestamp);
  if (!started) return '';
  return formatDurationMs(Date.now() - started.getTime());
}

function areaLevelLabel(value) {
  const raw = String(value || '').toLowerCase();
  if (raw === 'oblast' || raw === 'region' || raw === 'state') return 'Область';
  if (raw === 'rayon' || raw === 'raion' || raw === 'district') return 'Район';
  if (raw === 'hromada' || raw === 'community') return 'Громада';
  if (raw === 'city') return 'Місто';
  return 'Регіон';
}

function alertMetaHtml(item) {
  if (!item || item.state_kind !== 'air_alert') return '';

  const duration = formatAlertDuration(item);
  const level = areaLevelLabel(item.area_level);
  const areaName = item.area_name || (item.regions || [])[0] || '';
  const parent = item.parent_region ? ` / ${escapeHtml(item.parent_region)}` : '';

  return `
    <div class="muted"><b>Рівень:</b> ${escapeHtml(level)}${areaName ? ` — ${escapeHtml(areaName)}` : ''}${parent}</div>
    ${duration ? `<div class="muted"><b>Тривалість:</b> тривога триває ${escapeHtml(duration)}</div>` : ''}
  `;
}

function topStatsRegions(statsBlock) {
  const regions = statsBlock?.regions || {};
  return Object.entries(regions)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => `<span class="stat-pill">${escapeHtml(name)}: ${escapeHtml(count)}</span>`)
    .join(' ');
}

function statsHtml(stats) {
  if (!stats) return '';

  const today = stats.today || { total: 0, regions: {}, levels: {}, types: {} };
  const month = stats.month || { total: 0, regions: {}, levels: {}, types: {} };
  const todayLevels = Object.entries(today.levels || {}).map(([k, v]) => `${k}: ${v}`).join(', ') || 'немає';
  const monthLevels = Object.entries(month.levels || {}).map(([k, v]) => `${k}: ${v}`).join(', ') || 'немає';

  return `
    <div class="event info" style="border-color:#334155; background:rgba(15,23,42,.86);">
      <div class="event-title"><span>📊</span><span>Статистика тривог</span></div>
      <div class="muted"><b>За день:</b> ${escapeHtml(today.total || 0)} | ${escapeHtml(todayLevels)}</div>
      <div class="muted"><b>За місяць:</b> ${escapeHtml(month.total || 0)} | ${escapeHtml(monthLevels)}</div>
      <div class="muted"><b>Топ за день:</b> ${topStatsRegions(today) || 'немає'}</div>
    </div>
  `;
}


function escapeHtml(text) {
  return (text || '').replace(/[&<>'"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;'}[c]));
}

function shortRegionName(region) {
  return region
    .replace(' область', '')
    .replace('АР Крим', 'А. Р. Крим')
    .replace('Київ', 'м. Київ');
}

function popupHtml(region) {
  const item = currentState[region];
  if (!item) return `<b>${escapeHtml(region)}</b><br>${escapeHtml(t('noActiveAlert'))}`;
  const link = item.link ? `<br><a href="${escapeHtml(item.link)}" target="_blank">${escapeHtml(t('openMessage'))}</a>` : '';
  const duration = formatAlertDuration(item);
  const durationLine = duration ? `<br><b>Тривалість:</b> тривога триває ${escapeHtml(duration)}` : '';
  const areaLine = item.area_level ? `<br><b>Рівень:</b> ${escapeHtml(areaLevelLabel(item.area_level))}${item.area_name ? ` — ${escapeHtml(item.area_name)}` : ''}` : '';
  return `<b>${escapeHtml(region)}</b><br>${escapeHtml(translateCategory(item.category || t('eventDefault')))}<br>` +
         `${ukrainianTime(item.timestamp)}${areaLine}${durationLine}${link}`;
}

function styleFor(region) {
  const item = currentState[region];
  const level = item ? item.level : null;
  const isActive = Boolean(item);

  return {
    color: borderFor(level),
    weight: isActive ? 1.25 : 0.95,
    opacity: 0.92,
    fillColor: colorFor(level, region),
    fillOpacity: isActive ? 0.96 : 0.91,
    lineJoin: 'round',
    lineCap: 'round'
  };
}

function updateRegion(region) {
  const layer = regionLayers[region];
  if (layer) {
    layer.setStyle(styleFor(region));
    layer.eachLayer(l => l.bindPopup(popupHtml(region)));
    if (currentState[region]) layer.bringToFront();
  }
  const marker = specialMarkers[region];
  if (marker) {
    const item = currentState[region];
    const level = item ? item.level : null;
    marker.setStyle({
      fillColor: colorFor(level, region),
      color: borderFor(level),
      radius: item ? 13 : 9
    });
    marker.setPopupContent(popupHtml(region));
  }
}














// Kyiv district layer disabled by user request.
// Маркери, БПЛА, ракети, ППО, вибухи та треки залишаються активними.
function removeKyivDistrictLayerIfPresent() {
  try {
    if (typeof districtLayers !== 'undefined') {
      Object.values(districtLayers).forEach(layer => {
        try { map.removeLayer(layer); } catch (e) {}
      });
      Object.keys(districtLayers).forEach(key => delete districtLayers[key]);
    }

    if (typeof districtLabels !== 'undefined') {
      Object.values(districtLabels).forEach(marker => {
        try { map.removeLayer(marker); } catch (e) {}
      });
      Object.keys(districtLabels).forEach(key => delete districtLabels[key]);
    }
  } catch (e) {
    console.warn('Kyiv district layer remove skipped:', e);
  }
}

async function loadKyivDistrictPolygons() {
  removeKyivDistrictLayerIfPresent();
  return;
}

function updateKyivDistrictLayers() {
  removeKyivDistrictLayerIfPresent();
}

function updateDistrictLabelVisibility() {
  removeKyivDistrictLayerIfPresent();
}

function updateDistrictLayerVisibility() {
  removeKyivDistrictLayerIfPresent();
}


const RAYON_GEOJSON_URL = 'https://raw.githubusercontent.com/slawomirmatuszak/ukrainian_geodata/main/rayony.geojson';
const KYIV_CITY_GEOJSON_URL = '/static/data/kyiv_city.geojson';

function normalizeName(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/^м\.?\s+/i, '')
    .trim();
}


const KNOWN_ALERT_REGIONS = [
  "Вінницька область",
  "Волинська область",
  "Дніпропетровська область",
  "Донецька область",
  "Житомирська область",
  "Закарпатська область",
  "Запорізька область",
  "Івано-Франківська область",
  "Київська область",
  "Кіровоградська область",
  "Луганська область",
  "Львівська область",
  "Миколаївська область",
  "Одеська область",
  "Полтавська область",
  "Рівненська область",
  "Сумська область",
  "Тернопільська область",
  "Харківська область",
  "Херсонська область",
  "Хмельницька область",
  "Черкаська область",
  "Чернівецька область",
  "Чернігівська область",
  "АР Крим",
  "Севастополь",
  "Київ"
];

const RAYON_TO_REGION = {
  "Вінницький": "Вінницька область",
  "Вінницький район": "Вінницька область",
  "Гайсинський": "Вінницька область",
  "Гайсинський район": "Вінницька область",
  "Жмеринський": "Вінницька область",
  "Жмеринський район": "Вінницька область",
  "Могилів-Подільський": "Вінницька область",
  "Могилів-Подільський район": "Вінницька область",
  "Тульчинський": "Вінницька область",
  "Тульчинський район": "Вінницька область",
  "Хмільницький": "Вінницька область",
  "Хмільницький район": "Вінницька область",
  "Володимирський": "Волинська область",
  "Володимирський район": "Волинська область",
  "Камінь-Каширський": "Волинська область",
  "Камінь-Каширський район": "Волинська область",
  "Ковельський": "Волинська область",
  "Ковельський район": "Волинська область",
  "Луцький": "Волинська область",
  "Луцький район": "Волинська область",
  "Дніпровський": "Дніпропетровська область",
  "Дніпровський район": "Дніпропетровська область",
  "Кам'янський": "Дніпропетровська область",
  "Кам'янський район": "Дніпропетровська область",
  "Кам’янський": "Дніпропетровська область",
  "Кам’янський район": "Дніпропетровська область",
  "Камянський": "Дніпропетровська область",
  "Камянський район": "Дніпропетровська область",
  "Криворізький": "Дніпропетровська область",
  "Криворізький район": "Дніпропетровська область",
  "Нікопольський": "Дніпропетровська область",
  "Нікопольський район": "Дніпропетровська область",
  "Новомосковський": "Дніпропетровська область",
  "Новомосковський район": "Дніпропетровська область",
  "Самарівський": "Дніпропетровська область",
  "Самарівський район": "Дніпропетровська область",
  "Павлоградський": "Дніпропетровська область",
  "Павлоградський район": "Дніпропетровська область",
  "Синельниківський": "Дніпропетровська область",
  "Синельниківський район": "Дніпропетровська область",
  "Бахмутський": "Донецька область",
  "Бахмутський район": "Донецька область",
  "Волноваський": "Донецька область",
  "Волноваський район": "Донецька область",
  "Горлівський": "Донецька область",
  "Горлівський район": "Донецька область",
  "Донецький": "Донецька область",
  "Донецький район": "Донецька область",
  "Кальміуський": "Донецька область",
  "Кальміуський район": "Донецька область",
  "Краматорський": "Донецька область",
  "Краматорський район": "Донецька область",
  "Маріупольський": "Донецька область",
  "Маріупольський район": "Донецька область",
  "Покровський": "Донецька область",
  "Покровський район": "Донецька область",
  "Бердичівський": "Житомирська область",
  "Бердичівський район": "Житомирська область",
  "Житомирський": "Житомирська область",
  "Житомирський район": "Житомирська область",
  "Коростенський": "Житомирська область",
  "Коростенський район": "Житомирська область",
  "Звягельський": "Житомирська область",
  "Звягельський район": "Житомирська область",
  "Новоград-Волинський": "Житомирська область",
  "Новоград-Волинський район": "Житомирська область",
  "Берегівський": "Закарпатська область",
  "Берегівський район": "Закарпатська область",
  "Мукачівський": "Закарпатська область",
  "Мукачівський район": "Закарпатська область",
  "Рахівський": "Закарпатська область",
  "Рахівський район": "Закарпатська область",
  "Тячівський": "Закарпатська область",
  "Тячівський район": "Закарпатська область",
  "Ужгородський": "Закарпатська область",
  "Ужгородський район": "Закарпатська область",
  "Хустський": "Закарпатська область",
  "Хустський район": "Закарпатська область",
  "Бердянський": "Запорізька область",
  "Бердянський район": "Запорізька область",
  "Василівський": "Запорізька область",
  "Василівський район": "Запорізька область",
  "Запорізький": "Запорізька область",
  "Запорізький район": "Запорізька область",
  "Мелітопольський": "Запорізька область",
  "Мелітопольський район": "Запорізька область",
  "Пологівський": "Запорізька область",
  "Пологівський район": "Запорізька область",
  "Верховинський": "Івано-Франківська область",
  "Верховинський район": "Івано-Франківська область",
  "Івано-Франківський": "Івано-Франківська область",
  "Івано-Франківський район": "Івано-Франківська область",
  "Калуський": "Івано-Франківська область",
  "Калуський район": "Івано-Франківська область",
  "Коломийський": "Івано-Франківська область",
  "Коломийський район": "Івано-Франківська область",
  "Косівський": "Івано-Франківська область",
  "Косівський район": "Івано-Франківська область",
  "Надвірнянський": "Івано-Франківська область",
  "Надвірнянський район": "Івано-Франківська область",
  "Білоцерківський": "Київська область",
  "Білоцерківський район": "Київська область",
  "Бориспільський": "Київська область",
  "Бориспільський район": "Київська область",
  "Броварський": "Київська область",
  "Броварський район": "Київська область",
  "Бучанський": "Київська область",
  "Бучанський район": "Київська область",
  "Вишгородський": "Київська область",
  "Вишгородський район": "Київська область",
  "Обухівський": "Київська область",
  "Обухівський район": "Київська область",
  "Фастівський": "Київська область",
  "Фастівський район": "Київська область",
  "Голованівський": "Кіровоградська область",
  "Голованівський район": "Кіровоградська область",
  "Кропивницький": "Кіровоградська область",
  "Кропивницький район": "Кіровоградська область",
  "Новоукраїнський": "Кіровоградська область",
  "Новоукраїнський район": "Кіровоградська область",
  "Олександрійський": "Кіровоградська область",
  "Олександрійський район": "Кіровоградська область",
  "Алчевський": "Луганська область",
  "Алчевський район": "Луганська область",
  "Довжанський": "Луганська область",
  "Довжанський район": "Луганська область",
  "Луганський": "Луганська область",
  "Луганський район": "Луганська область",
  "Ровеньківський": "Луганська область",
  "Ровеньківський район": "Луганська область",
  "Сватівський": "Луганська область",
  "Сватівський район": "Луганська область",
  "Сєвєродонецький": "Луганська область",
  "Сєвєродонецький район": "Луганська область",
  "Северодонецький": "Луганська область",
  "Северодонецький район": "Луганська область",
  "Старобільський": "Луганська область",
  "Старобільський район": "Луганська область",
  "Щастинський": "Луганська область",
  "Щастинський район": "Луганська область",
  "Дрогобицький": "Львівська область",
  "Дрогобицький район": "Львівська область",
  "Золочівський": "Львівська область",
  "Золочівський район": "Львівська область",
  "Львівський": "Львівська область",
  "Львівський район": "Львівська область",
  "Самбірський": "Львівська область",
  "Самбірський район": "Львівська область",
  "Стрийський": "Львівська область",
  "Стрийський район": "Львівська область",
  "Червоноградський": "Львівська область",
  "Червоноградський район": "Львівська область",
  "Яворівський": "Львівська область",
  "Яворівський район": "Львівська область",
  "Баштанський": "Миколаївська область",
  "Баштанський район": "Миколаївська область",
  "Вознесенський": "Миколаївська область",
  "Вознесенський район": "Миколаївська область",
  "Миколаївський": "Миколаївська область",
  "Миколаївський район": "Миколаївська область",
  "Первомайський": "Миколаївська область",
  "Первомайський район": "Миколаївська область",
  "Березівський": "Одеська область",
  "Березівський район": "Одеська область",
  "Білгород-Дністровський": "Одеська область",
  "Білгород-Дністровський район": "Одеська область",
  "Болградський": "Одеська область",
  "Болградський район": "Одеська область",
  "Ізмаїльський": "Одеська область",
  "Ізмаїльський район": "Одеська область",
  "Одеський": "Одеська область",
  "Одеський район": "Одеська область",
  "Подільський": "Одеська область",
  "Подільський район": "Одеська область",
  "Роздільнянський": "Одеська область",
  "Роздільнянський район": "Одеська область",
  "Кременчуцький": "Полтавська область",
  "Кременчуцький район": "Полтавська область",
  "Лубенський": "Полтавська область",
  "Лубенський район": "Полтавська область",
  "Миргородський": "Полтавська область",
  "Миргородський район": "Полтавська область",
  "Полтавський": "Полтавська область",
  "Полтавський район": "Полтавська область",
  "Вараський": "Рівненська область",
  "Вараський район": "Рівненська область",
  "Дубенський": "Рівненська область",
  "Дубенський район": "Рівненська область",
  "Рівненський": "Рівненська область",
  "Рівненський район": "Рівненська область",
  "Сарненський": "Рівненська область",
  "Сарненський район": "Рівненська область",
  "Конотопський": "Сумська область",
  "Конотопський район": "Сумська область",
  "Охтирський": "Сумська область",
  "Охтирський район": "Сумська область",
  "Роменський": "Сумська область",
  "Роменський район": "Сумська область",
  "Сумський": "Сумська область",
  "Сумський район": "Сумська область",
  "Шосткинський": "Сумська область",
  "Шосткинський район": "Сумська область",
  "Кременецький": "Тернопільська область",
  "Кременецький район": "Тернопільська область",
  "Тернопільський": "Тернопільська область",
  "Тернопільський район": "Тернопільська область",
  "Чортківський": "Тернопільська область",
  "Чортківський район": "Тернопільська область",
  "Богодухівський": "Харківська область",
  "Богодухівський район": "Харківська область",
  "Ізюмський": "Харківська область",
  "Ізюмський район": "Харківська область",
  "Красноградський": "Харківська область",
  "Красноградський район": "Харківська область",
  "Куп'янський": "Харківська область",
  "Куп'янський район": "Харківська область",
  "Куп’янський": "Харківська область",
  "Куп’янський район": "Харківська область",
  "Купянський": "Харківська область",
  "Купянський район": "Харківська область",
  "Лозівський": "Харківська область",
  "Лозівський район": "Харківська область",
  "Харківський": "Харківська область",
  "Харківський район": "Харківська область",
  "Чугуївський": "Харківська область",
  "Чугуївський район": "Харківська область",
  "Бериславський": "Херсонська область",
  "Бериславський район": "Херсонська область",
  "Генічеський": "Херсонська область",
  "Генічеський район": "Херсонська область",
  "Каховський": "Херсонська область",
  "Каховський район": "Херсонська область",
  "Скадовський": "Херсонська область",
  "Скадовський район": "Херсонська область",
  "Херсонський": "Херсонська область",
  "Херсонський район": "Херсонська область",
  "Кам'янець-Подільський": "Хмельницька область",
  "Кам'янець-Подільський район": "Хмельницька область",
  "Кам’янець-Подільський": "Хмельницька область",
  "Кам’янець-Подільський район": "Хмельницька область",
  "Камянець-Подільський": "Хмельницька область",
  "Камянець-Подільський район": "Хмельницька область",
  "Хмельницький": "Хмельницька область",
  "Хмельницький район": "Хмельницька область",
  "Шепетівський": "Хмельницька область",
  "Шепетівський район": "Хмельницька область",
  "Звенигородський": "Черкаська область",
  "Звенигородський район": "Черкаська область",
  "Золотоніський": "Черкаська область",
  "Золотоніський район": "Черкаська область",
  "Уманський": "Черкаська область",
  "Уманський район": "Черкаська область",
  "Черкаський": "Черкаська область",
  "Черкаський район": "Черкаська область",
  "Вижницький": "Чернівецька область",
  "Вижницький район": "Чернівецька область",
  "Дністровський": "Чернівецька область",
  "Дністровський район": "Чернівецька область",
  "Чернівецький": "Чернівецька область",
  "Чернівецький район": "Чернівецька область",
  "Корюківський": "Чернігівська область",
  "Корюківський район": "Чернігівська область",
  "Ніжинський": "Чернігівська область",
  "Ніжинський район": "Чернігівська область",
  "Новгород-Сіверський": "Чернігівська область",
  "Новгород-Сіверський район": "Чернігівська область",
  "Прилуцький": "Чернігівська область",
  "Прилуцький район": "Чернігівська область",
  "Чернігівський": "Чернігівська область",
  "Чернігівський район": "Чернігівська область",
  "Бахчисарайський": "АР Крим",
  "Бахчисарайський район": "АР Крим",
  "Білогірський": "АР Крим",
  "Білогірський район": "АР Крим",
  "Джанкойський": "АР Крим",
  "Джанкойський район": "АР Крим",
  "Євпаторійський": "АР Крим",
  "Євпаторійський район": "АР Крим",
  "Керченський": "АР Крим",
  "Керченський район": "АР Крим",
  "Курманський": "АР Крим",
  "Курманський район": "АР Крим",
  "Перекопський": "АР Крим",
  "Перекопський район": "АР Крим",
  "Сімферопольський": "АР Крим",
  "Сімферопольський район": "АР Крим",
  "Феодосійський": "АР Крим",
  "Феодосійський район": "АР Крим",
  "Ялтинський": "АР Крим",
  "Ялтинський район": "АР Крим",
  "Севастопольський": "Севастополь",
  "Севастопольський район": "Севастополь",
  "Київ": "Київ"
};

function normalizeKeyForMatch(value) {
  return normalizeName(value)
    .toLowerCase()
    .replace(/[’ʼ`´]/g, "'")
    .replace(/\s*район\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAlertRegion(value) {
  const v = normalizeName(value);
  if (!v) return '';

  const low = v.toLowerCase();

  for (const region of KNOWN_ALERT_REGIONS) {
    if (v === region || low === region.toLowerCase()) return region;
  }

  for (const region of KNOWN_ALERT_REGIONS) {
    const shortRegion = region.replace(' область', '').toLowerCase();
    if (low === shortRegion || low.includes(shortRegion + ' область')) return region;
  }

  return '';
}

function regionByRayonName(name) {
  const key = normalizeKeyForMatch(name);

  for (const [rayon, region] of Object.entries(RAYON_TO_REGION)) {
    if (normalizeKeyForMatch(rayon) === key) return region;
  }

  for (const [rayon, region] of Object.entries(RAYON_TO_REGION)) {
    const rkey = normalizeKeyForMatch(rayon);
    if (key.includes(rkey) || rkey.includes(key)) return region;
  }

  return '';
}


function canonicalRayonStateKeys(name) {
  const raw = normalizeName(name);
  const withRaion = /\bрайон\b/i.test(raw) ? raw : `${raw} район`;
  const short = raw.replace(/\s*район\s*$/i, '').trim();
  return [raw, withRaion, short].filter(Boolean);
}

function stateForRayonOrOblast(name, region) {
  // 1. Якщо тривога прийшла по конкретному району — фарбуємо тільки його.
  for (const key of canonicalRayonStateKeys(name)) {
    if (currentState[key]) return currentState[key];
  }

  // 2. Якщо тривога прийшла по області — фарбуємо всі райони цієї області.
  if (region && currentState[region]) return currentState[region];

  return null;
}

function rayonProp(feature, keys) {
  const p = feature?.properties || {};
  for (const key of keys) {
    if (p[key] !== undefined && p[key] !== null && String(p[key]).trim()) return normalizeName(p[key]);
  }
  return '';
}

function rayonName(feature) {
  const p = feature?.properties || {};
  const direct = rayonProp(feature, ['name', 'NAME_2', 'name_uk', 'NAME_UA', 'rayon', 'raion', 'район', 'admin_name', 'ADMIN_NAME', 'ADM2_UA', 'ADM2_EN']);
  if (direct) return direct;

  const values = Object.values(p).map(v => normalizeName(v)).filter(Boolean);
  const withRaion = values.find(v => /район|raion|district/i.test(v));
  return withRaion || values[0] || 'Район';
}

function rayonRegion(feature) {
  const p = feature?.properties || {};
  const name = rayonName(feature);

  // 1. Найнадійніше: визначити область за назвою району.
  const fromName = regionByRayonName(name);
  if (fromName) return fromName;

  // 2. Якщо GeoJSON має окреме поле області — використовуємо його.
  const direct = rayonProp(feature, ['region', 'oblast', 'область', 'ADM1_UA', 'NAME_1', 'parent', 'region_name', 'admin1Name']);
  const directRegion = normalizeAlertRegion(direct);
  if (directRegion) return directRegion;

  // 3. Резерв: шукаємо назву області в усіх властивостях.
  const allText = Object.values(p).join(' ');
  const fromAllText = normalizeAlertRegion(allText);
  if (fromAllText) return fromAllText;

  return '';
}

function recentEventForRayon(name, region) {
  const n = (name || '').toLowerCase();
  const shortN = n.replace(/\s*район\s*$/,'').trim();

  for (const ev of (currentEvents || []).slice(0, 120)) {
    const text = (ev.text || '').toLowerCase();

    const hitLoc = (ev.locations || []).some(loc => {
      const ln = (loc.name || '').toLowerCase();
      if (ln === n || (shortN && ln.includes(shortN))) return true;
      return false;
    });

    if (hitLoc || text.includes(n) || (shortN && text.includes(shortN))) return ev;
  }
  return null;
}

function rayonLevel(feature) {
  const name = rayonName(feature);
  const region = rayonRegion(feature);

  if (isKyivCityFeature(feature)) {
    const kyivState = currentState['Київ'] || currentState['м. Київ'] || null;
    return kyivState ? (kyivState.level || 'danger') : null;
  }

  const state = stateForRayonOrOblast(name, region);
  if (state) return state.level || 'danger';

  const localEvent = recentEventForRayon(name, region);
  if (localEvent) return localEvent.level || 'warning';

  return null;
}

function rayonColorFor(level, region) {
  if (region === 'АР Крим' || /крим/i.test(region || '')) return level ? '#8f2424' : '#2a2525';
  if (level === 'danger') return '#a9151f';
  if (level === 'warning') return '#8f1e22';
  if (level === 'info') return '#6b1e20';
  if (level === 'clear') return '#151c25';
  return '#151c25';
}

function rayonStyle(feature) {
  const level = rayonLevel(feature);
  return {
    color: level ? '#343d48' : '#202a34',
    weight: level ? 0.95 : 0.62,
    opacity: 0.92,
    fillColor: rayonColorFor(level, rayonRegion(feature)),
    fillOpacity: level ? 0.98 : 0.90,
    lineCap: 'round',
    lineJoin: 'round'
  };
}

function rayonPopup(feature) {
  const name = rayonName(feature);
  const region = rayonRegion(feature);
  const ev = recentEventForRayon(name, region);
  const st = stateForRayonOrOblast(name, region);

  let body = t('noActiveAlert');

  if (ev) {
    body = `${escapeHtml(translateCategory(ev.category || t('eventDefault')))}<br>${ukrainianTime(ev.timestamp)}<br>${escapeHtml(ev.text || '')}`;
  } else if (st) {
    const duration = formatAlertDuration(st);
    const durationLine = duration ? `<br><b>Тривалість:</b> тривога триває ${escapeHtml(duration)}` : '';
    const areaLine = st.area_level ? `<br><b>Рівень:</b> ${escapeHtml(areaLevelLabel(st.area_level))}${st.area_name ? ` — ${escapeHtml(st.area_name)}` : ''}` : '';
    body = `${escapeHtml(translateCategory(st.category || t('eventDefault')))}<br>${ukrainianTime(st.timestamp)}${areaLine}${durationLine}<br>${escapeHtml(st.text || '')}`;
  }

  return `<b>${escapeHtml(name)}</b><br><span>${escapeHtml(region)}</span><br>${body}`;
}

function rayonShortLabel(name) {
  return String(name || '')
    .replace(/\s*район\s*$/i, '')
    .replace('Новгород-Сіверський', 'Новгород-\nСіверський')
    .replace('Івано-Франківський', 'Ів.-Франківський');
}

function addRayonLabel(feature, layer) {
  const name = rayonName(feature);
  if (!name || rayonLabels[name]) return;
  const center = layer.getBounds().getCenter();
  const icon = L.divIcon({
    className: 'rayon-label',
    html: `<span>${escapeHtml(rayonShortLabel(name))}</span>`,
    iconSize: [86, 16],
    iconAnchor: [43, 8]
  });
  rayonLabels[name] = L.marker(center, { icon, interactive: false, pane: 'rayonLabelPane' }).addTo(map);
}

function updateRayonLabelsVisibility() {
  const zoom = map.getZoom();
  const show = zoom >= 6;
  Object.values(rayonLabels).forEach(marker => {
    const el = marker.getElement && marker.getElement();
    if (el) el.style.display = show ? '' : 'none';
  });
}

function updateRayonMap() {
  let activeCount = 0;

  Object.values(rayonLayers).forEach(layer => {
    try {
      const level = rayonLevel(layer.feature);
      if (level) activeCount += 1;
      layer.setStyle(rayonStyle(layer.feature));
      layer.bindPopup(rayonPopup(layer.feature));
    } catch (e) {}
  });

  console.log('Raion map updated. Active rayon polygons:', activeCount, 'active state regions:', Object.keys(currentState || {}).length);
}

function clearOldRegionBaseMap() {
  Object.values(regionLayers).forEach(layer => { try { map.removeLayer(layer); } catch (e) {} });
  Object.keys(regionLayers).forEach(k => delete regionLayers[k]);
  Object.values(specialMarkers).forEach(layer => { try { map.removeLayer(layer); } catch (e) {} });
  Object.keys(specialMarkers).forEach(k => delete specialMarkers[k]);
  Object.values(labels).forEach(layer => { try { map.removeLayer(layer); } catch (e) {} });
  Object.keys(labels).forEach(k => delete labels[k]);
}


function isKyivCityFeature(feature) {
  const p = feature?.properties || {};
  const name = normalizeName(rayonName(feature));
  const region = normalizeName(rayonRegion(feature));
  const all = Object.values(p).map(v => normalizeName(v)).join(' | ').toLowerCase();

  const n = name.toLowerCase();
  const r = region.toLowerCase();

  // Саме м. Київ, а не Київська область і не Київський/Бучанський райони.
  if (n === 'київ' || n === 'м. київ' || n === 'місто київ') return true;
  if (r === 'київ' && !n.includes('київськ') && !n.includes('район')) return true;

  return (
    (all.includes('м. київ') || all.includes('місто київ') || all.includes('city of kyiv')) &&
    !all.includes('київська область') &&
    !all.includes('київський район')
  );
}

function styleForKyivCity() {
  const item = currentState['Київ'] || currentState['м. Київ'] || null;
  const level = item ? item.level : null;
  const isActive = Boolean(item);

  // Місто фарбується як інші регіони/райони.
  return {
    color: isActive ? '#343d48' : '#202a34',
    weight: isActive ? 0.95 : 0.62,
    opacity: 0.92,
    fillColor: colorFor(level, 'Київ'),
    fillOpacity: isActive ? 0.96 : 0.90,
    lineJoin: 'round',
    lineCap: 'round'
  };
}

function popupHtmlKyivCity() {
  const item = currentState['Київ'] || currentState['м. Київ'] || null;

  if (!item) {
    return `<b>м. Київ</b><br>${escapeHtml(t('noActiveAlert'))}`;
  }

  const link = item.link
    ? `<br><a href="${escapeHtml(item.link)}" target="_blank">${escapeHtml(t('openMessage'))}</a>`
    : '';

  return `<b>м. Київ</b><br>${escapeHtml(translateCategory(item.category || t('eventDefault')))}<br>` +
         `${ukrainianTime(item.timestamp)}${link}`;
}

function clearKyivExactGlowOnly() {
  if (kyivCityGlowLayers && kyivCityGlowLayers.length) {
    kyivCityGlowLayers.forEach(layer => { try { map.removeLayer(layer); } catch (e) {} });
    kyivCityGlowLayers = [];
  }

  if (kyivCityOutline) {
    try { map.removeLayer(kyivCityOutline); } catch (e) {}
    kyivCityOutline = null;
  }

  if (kyivCityLabel) {
    try { map.removeLayer(kyivCityLabel); } catch (e) {}
    kyivCityLabel = null;
  }
}

function drawKyivCityFromFeature(feature, baseLayer) {
  if (!feature || kyivCityFeature) return;

  kyivCityFeature = feature;
  clearKyivExactGlowOnly();

  // Якщо feature м. Київ є в районній карті — використовуємо його.
  // Якщо немає — створюємо окремий локальний полігон з static/data/kyiv_city.geojson.
  if (baseLayer && baseLayer.setStyle) {
    kyivCityBaseLayer = baseLayer;
    kyivCityBaseLayer.setStyle(styleForKyivCity());
    kyivCityBaseLayer.bindPopup(popupHtmlKyivCity());
    kyivCityBaseLayer.on('mouseover', () => kyivCityBaseLayer.setStyle({
      ...styleForKyivCity(),
      weight: 1.35,
      color: '#6b7280',
      fillOpacity: 1
    }));
    kyivCityBaseLayer.on('mouseout', () => kyivCityBaseLayer.setStyle(styleForKyivCity()));
  } else {
    kyivCityBaseLayer = L.geoJSON(feature, {
      pane: 'rayonPane',
      style: () => styleForKyivCity(),
      onEachFeature: (f, layer) => {
        layer.bindPopup(popupHtmlKyivCity());
        layer.on('mouseover', () => layer.setStyle({
          ...styleForKyivCity(),
          weight: 1.35,
          color: '#6b7280',
          fillOpacity: 1
        }));
        layer.on('mouseout', () => layer.setStyle(styleForKyivCity()));
      }
    }).addTo(map);
  }

  const glowStyles = [
    { color: '#57d6ff', weight: 11, opacity: 0.10 },
    { color: '#69deff', weight: 7, opacity: 0.18 },
    { color: '#86e7ff', weight: 4, opacity: 0.30 }
  ];

  kyivCityGlowLayers = glowStyles.map(style =>
    L.geoJSON(feature, {
      pane: 'kyivGlowPane',
      interactive: false,
      style: () => ({
        color: style.color,
        weight: style.weight,
        opacity: style.opacity,
        fill: false,
        lineJoin: 'round',
        lineCap: 'round'
      })
    }).addTo(map)
  );

  kyivCityOutline = L.geoJSON(feature, {
    pane: 'kyivOutlinePane',
    interactive: false,
    style: () => ({
      color: '#b8f3ff',
      weight: 2.05,
      opacity: 0.98,
      fill: false,
      lineJoin: 'round',
      lineCap: 'round'
    })
  }).addTo(map);

  let center = centers['Київ'];
  try {
    const bounds = kyivCityOutline.getBounds();
    if (bounds && bounds.isValid && bounds.isValid()) {
      const c = bounds.getCenter();
      center = [c.lat, c.lng];
    }
  } catch (e) {}

  const labelIcon = L.divIcon({
    className: 'kyiv-city-label',
    html: '<span>м. Київ</span>',
    iconSize: [86, 16],
    iconAnchor: [43, 8]
  });

  kyivCityLabel = L.marker(center, {
    icon: labelIcon,
    interactive: false,
    pane: 'kyivOutlinePane'
  }).addTo(map);
}

async function ensureKyivCityLocalLayer() {
  if (kyivCityFeature) return;

  try {
    const response = await fetch(KYIV_CITY_GEOJSON_URL + '?v=57', { cache: 'no-store' });
    if (!response.ok) throw new Error(`kyiv_city.geojson: ${response.status}`);
    const geojson = await response.json();
    const feature = geojson.features?.[0] || geojson;
    drawKyivCityFromFeature(feature, null);
    console.log('Kyiv city local layer loaded');
  } catch (error) {
    console.warn('Не вдалося завантажити локальний контур м. Київ:', error);
  }
}

function updateKyivCityState() {
  if (!kyivCityFeature) return;

  if (kyivCityBaseLayer) {
    try {
      if (kyivCityBaseLayer.setStyle) kyivCityBaseLayer.setStyle(styleForKyivCity());
      if (kyivCityBaseLayer.bindPopup) kyivCityBaseLayer.bindPopup(popupHtmlKyivCity());
      if (kyivCityBaseLayer.eachLayer) {
        kyivCityBaseLayer.eachLayer(layer => {
          if (layer.setStyle) layer.setStyle(styleForKyivCity());
          if (layer.bindPopup) layer.bindPopup(popupHtmlKyivCity());
        });
      }
    } catch (e) {}
  }
}

async function loadRaionBaseMap() {
  const response = await fetch(RAYON_GEOJSON_URL + '?v=2020', { cache: 'force-cache' });
  if (!response.ok) throw new Error(`raion geojson: ${response.status}`);
  const geojson = await response.json();

  clearOldRegionBaseMap();
  const group = L.featureGroup();

  rayonBaseLayer = L.geoJSON(geojson, {
    pane: 'rayonPane',
    style: rayonStyle,
    onEachFeature: (feature, layer) => {
      const name = rayonName(feature);
      rayonLayers[name] = layer;
      layer.bindPopup(rayonPopup(feature));
      if (isKyivCityFeature(feature)) {
        drawKyivCityFromFeature(feature, layer);
      } else {
        layer.on('mouseover', () => layer.setStyle({ weight: 1.35, color: '#6b7280', fillOpacity: 1 }));
        layer.on('mouseout', () => layer.setStyle(rayonStyle(feature)));
        addRayonLabel(feature, layer);
      }
      group.addLayer(layer);
    }
  }).addTo(map);

  if (group.getLayers().length > 0) {
    polygonsLoaded = true;
    map.fitBounds(group.getBounds(), { padding: [20, 20] });
    map.setMaxBounds(group.getBounds().pad(0.25));
  }

  updateRayonLabelsVisibility();
  await loadOblastBoundaryOutlines();
  await ensureKyivCityLocalLayer();
  console.log('Raion base map loaded:', geojson.features?.length || 0);
}


function oblastOutlineStyle(region) {
  return {
    pane: 'oblastOutlinePane',
    color: region === 'АР Крим' ? '#8c96a6' : '#566272',
    weight: 2.35,
    opacity: 1,
    fill: false,
    lineCap: 'round',
    lineJoin: 'round'
  };
}

function clearOblastOutlines() {
  Object.values(oblastOutlineLayers).forEach(layer => { try { map.removeLayer(layer); } catch (e) {} });
  Object.keys(oblastOutlineLayers).forEach(key => delete oblastOutlineLayers[key]);
  if (kyivCityOutline) {
    try { map.removeLayer(kyivCityOutline); } catch (e) {}
    kyivCityOutline = null;
  }
  if (kyivCityGlowLayers && kyivCityGlowLayers.length) {
    kyivCityGlowLayers.forEach(layer => { try { map.removeLayer(layer); } catch (e) {} });
    kyivCityGlowLayers = [];
  }
  if (kyivCityLabel) {
    try { map.removeLayer(kyivCityLabel); } catch (e) {}
    kyivCityLabel = null;
  }
  kyivCityFeature = null;
  if (kyivCityBaseLayer && kyivCityBaseLayer !== kyivCityOutline) {
    try { map.removeLayer(kyivCityBaseLayer); } catch (e) {}
  }
  kyivCityBaseLayer = null;
}

async function loadOblastBoundaryOutlines() {
  clearOblastOutlines();

  const entries = Object.entries(REGION_FILES);
  for (const [region, filename] of entries) {
    try {
      const response = await fetch(GEO_BASE + filename, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const geojson = await response.json();
      const layer = L.geoJSON(geojson, {
        pane: 'oblastOutlinePane',
        interactive: false,
        style: () => oblastOutlineStyle(region)
      }).addTo(map);
      oblastOutlineLayers[region] = layer;
    } catch (error) {
      console.warn(`Не вдалося завантажити жирний контур ${region}:`, error);
    }
  }
  // Контур м. Київ тепер НЕ малюється вручну.
  // Він створюється в drawKyivCityFromFeature() з точного feature районної карти.
}

function updateMap(state) {
  currentState = state || {};
  if (rayonBaseLayer) {
    updateRayonMap();
  } else {
    Object.keys(REGION_FILES).forEach(updateRegion);
    Object.keys(specialMarkers).forEach(updateRegion);
  }
  updateKyivDistrictLayers();
  updateKyivCityState();

  const active = document.querySelector('.nav-action.active');
  if (active && active.id === 'navRegions') renderRegionsPanel();
}

function addLabel(region) {
  if (!centers[region] || labels[region]) return;
  const icon = L.divIcon({
    className: 'region-label',
    html: `<span class="region-label-dot"></span><span class="region-label-text">${escapeHtml(shortRegionName(region))}</span>`,
    iconSize: [110, 18],
    iconAnchor: [55, 9]
  });
  labels[region] = L.marker(centers[region], { icon, interactive: false, zIndexOffset: 500 }).addTo(map);
}

function createSpecialMarker(region) {
  if (!centers[region] || specialMarkers[region]) return;
  const item = currentState[region];
  specialMarkers[region] = L.circleMarker(centers[region], {
    radius: item ? 13 : 9,
    color: borderFor(item ? item.level : null),
    weight: 2,
    fillColor: colorFor(item ? item.level : null, region),
    fillOpacity: 0.88
  }).addTo(map);
  specialMarkers[region].bindPopup(popupHtml(region));
  addLabel(region);
}

async function loadPolygons() {
  const group = L.featureGroup();
  const entries = Object.entries(REGION_FILES);

  for (const [region, filename] of entries) {
    try {
      const response = await fetch(GEO_BASE + filename, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const geojson = await response.json();
      const layer = L.geoJSON(geojson, {
        style: () => styleFor(region),
        onEachFeature: (feature, lyr) => {
          lyr.bindPopup(popupHtml(region));
          lyr.on('mouseover', () => lyr.setStyle({ weight: 1.9, color: '#5b6673' }));
          lyr.on('mouseout', () => lyr.setStyle(styleFor(region)));
        }
      }).addTo(map);
      regionLayers[region] = layer;
      group.addLayer(layer);
      addLabel(region);
    } catch (error) {
      console.warn(`Не вдалося завантажити межі ${region}:`, error);
    }
  }

  createSpecialMarker('Київ');
  createSpecialMarker('Севастополь');
  await loadOblastBoundaryOutlines();

  if (Object.keys(regionLayers).length > 0) {
    polygonsLoaded = true;
    map.fitBounds(group.getBounds(), { padding: [20, 20] });
    map.setMaxBounds(group.getBounds().pad(0.35));
  } else {
    fallbackPoints();
  }
}

function fallbackPoints() {
  for (const [region, coord] of Object.entries(centers)) {
    if (specialMarkers[region]) continue;
    specialMarkers[region] = L.circleMarker(coord, {
      radius: 9,
      color: '#242b35',
      weight: 1,
      fillColor: colorFor(null, region),
      fillOpacity: 0.9
    }).addTo(map);
    specialMarkers[region].bindPopup(popupHtml(region));
    addLabel(region);
  }
}


function threatBadge(category) {
  const text = (category || '').toLowerCase();

  if (text.includes('бпла') || text.includes('shahed')) {
    return `<span class="event-badge" style="background:#f59e0b">${currentLang === 'en' ? 'UAV' : 'БПЛА'}</span>`;
  }
  if (text.includes('крилат')) {
    return `<span class="event-badge" style="background:#ef4444">${currentLang === 'en' ? 'CM' : 'КР'}</span>`;
  }
  if (text.includes('орешник') || text.includes('орєшнік') || text.includes('орешнік') || text.includes('oreshnik')) {
    return `<span class="event-badge" style="background:#facc15;color:#111827">${currentLang === 'en' ? 'ORESH' : 'ОРЕШ'}</span>`;
  }
  if (text.includes('баліст') || text.includes('кинджал') || text.includes('іскандер')) {
    return `<span class="event-badge" style="background:#b91c1c">${currentLang === 'en' ? 'BAL' : 'БАЛ'}</span>`;
  }
  if (text.includes('каб') || text.includes('авіабомб')) {
    return '<span class="event-badge" style="background:#7c3aed">KAB</span>';
  }
  const aircraftKindForBadge = detectAircraftKindText(text);
  if (aircraftKindForBadge) {
    return `<span class="event-badge" style="background:#2563eb">${currentLang === 'en' ? 'AIR' : aircraftBadge(aircraftKindForBadge)}</span>`;
  }
  if (text.includes('авіа') || text.includes('носії') || text.includes('літак')) {
    return `<span class="event-badge" style="background:#2563eb">${currentLang === 'en' ? 'AIR' : 'АВІА'}</span>`;
  }
  if (text.includes('відбій')) {
    return `<span class="event-badge" style="background:#10b981">${currentLang === 'en' ? 'CLR' : 'ВІДБ'}</span>`;
  }
  if (text.includes('не фіксується') || text.includes('збито') || text.includes('знищено') || text.includes('вибух цілі') || text.includes('ціль вибухнула') || text.includes('детонація цілі') || text.includes('самоліквідація цілі') || text.includes('здетону')) {
    return `<span class="event-badge" style="background:#10b981">${currentLang === 'en' ? 'CLR' : 'ЗНЯТ'}</span>`;
  }
  if (text.includes('тривога')) {
    return '<span class="event-badge" style="background:#ef4444">!</span>';
  }
  return `<span class="event-badge">${currentLang === 'en' ? 'INFO' : 'ІНФО'}</span>`;
}


function detectAircraftKindText(value) {
  const text = String(value || '').toLowerCase();
  if (['міг-31к','миг-31к','mig-31k','міг 31к','миг 31к','mig 31k'].some(word => text.includes(word))) return 'air_mig31k';
  if (['су-34','su-34','су34','su34','су-35','su-35','су35','su35'].some(word => text.includes(word))) return 'air_su34_35';
  if (['ту-95мс','tu-95ms','ту95мс','tu95ms','ту-95','tu-95','ту95','tu95'].some(word => text.includes(word))) return 'air_tu95ms';
  if (['ту-22м3','tu-22m3','ту22м3','tu22m3','ту-22','tu-22','ту22','tu22'].some(word => text.includes(word))) return 'air_tu22m3';
  return null;
}

function aircraftBadge(kind) {
  return {
    air_mig31k: 'М31К',
    air_su34_35: 'СУ',
    air_tu95ms: 'Т95',
    air_tu22m3: 'Т22'
  }[kind] || 'АВІА';
}

const threatMapMarkers = {};

function isAircraftLaunchBoundaryEvent(ev) {
  return Boolean(ev && ev.direction && ev.direction.aircraft_launch_boundary);
}

function isThreatEvent(ev) {
  const category = (ev.category || '').toLowerCase();
  const text = (ev.text || '').toLowerCase();
  const combined = category + ' ' + text;

  return safeKwAnyThreat(combined) ||
         combined.includes('бпла') ||
         combined.includes('shahed') ||
         combined.includes('шахед') ||
         combined.includes('крилат') ||
         combined.includes('ракета') ||
         combined.includes('баліст') ||
         combined.includes('іскандер') ||
         combined.includes('кинджал') ||
         combined.includes('каб') ||
         combined.includes('авіа') ||
         combined.includes('пуск') ||
         combined.includes('ппо') ||
         combined.includes('вибух');
}

function threatMarkerKind(ev) {
  const category = (ev.category || '').toLowerCase();
  const text = (ev.text || '').toLowerCase();
  const combined = category + ' ' + text;

  // Категорія вже визначена парсером і має вищий пріоритет за слова про носій
  // у початковому повідомленні (наприклад, ракета "з авіації").
  if (category.includes('вибух') || category.includes('прильот')) return 'explosion';
  if (category.includes('ппо')) return 'ppo';
  if (category.includes('кораб') || category.includes('ракетонос')) return 'ship';
  if (category.includes('бпла') || category.includes('shahed')) return 'uav';
  if (category.includes('орешник') || category.includes('орєшнік') || category.includes('орешнік')) return 'oreshnik';
  if (category.includes('баліст')) return 'ballistic';
  if (category.includes('невизнач') || category.includes('швидкіс')) return 'unknown_fast';
  if (category.includes('каб') || category.includes('авіабомб')) return 'kab';
  if (category.includes('крилат')) return 'cruise';
  const aircraftKindFromCategory = detectAircraftKindText(category);
  if (aircraftKindFromCategory) return aircraftKindFromCategory;
  if (category.includes('авіа') || category.includes('носії')) return 'air';
  if (category.includes('пуск') || category.includes('імітац')) return 'launch';

  if (safeKwHas(combined, SAFE_KW.uav) || safeKwAcousticUav(combined) || combined.includes('бпла') || combined.includes('shahed') || combined.includes('шахед') || combined.includes('дрон')) return 'uav';
  if (safeKwHas(combined, SAFE_KW.oreshnik)) return 'oreshnik';
  if (safeKwHas(combined, SAFE_KW.ballistic)) return 'ballistic';
  if (safeKwHas(combined, SAFE_KW.kab)) return 'kab';
  const aircraftKindFromText = detectAircraftKindText(combined);
  if (aircraftKindFromText) return aircraftKindFromText;
  if (safeKwHas(combined, SAFE_KW.air)) return 'air';
  if (safeKwHas(combined, SAFE_KW.cruise)) return 'cruise';
  if (isUnknownFastKindText(combined)) return 'unknown_fast';
  if (safeKwHas(combined, SAFE_KW.launch)) return 'launch';
  if (safeKwImpact(combined)) return 'explosion';
  if (safeKwPpo(combined)) return 'ppo';

  if (combined.includes('пуск')) return 'launch';
  if (combined.includes('вибух')) return 'explosion';
  if (combined.includes('ппо')) return 'ppo';
  return 'info';
}

function threatMarkerColor(kind) {
  return {
    uav: '#fef08a',
    cruise: '#fde047',
    ballistic: '#7dd3fc',
  unknown_fast: '#60a5fa',
    oreshnik: '#c084fc',
    kab: '#f9a8d4',
    air: '#38bdf8',
    air_mig31k: '#38bdf8',
    air_su34_35: '#38bdf8',
    air_tu95ms: '#38bdf8',
    air_tu22m3: '#38bdf8',
    air_mig31k: '#38bdf8',
    air_su34_35: '#38bdf8',
    air_tu95ms: '#38bdf8',
    air_tu22m3: '#38bdf8',
    ship: '#5eead4',
    launch: '#bef264',
    ppo: '#93c5fd',
    explosion: '#fdba74',
    ad: '#dbe4f1',
    info: '#cbd5e1'
  }[kind] || '#cbd5e1';
}

function threatMarkerLabel(kind) {
  const uk = {
    uav: 'БПЛА',
    cruise: 'КР',
    ballistic: 'БАЛ',
  unknown_fast: 'ШВ',
    oreshnik: 'ОРЕШ',
    kab: 'КАБ',
    air: 'АВІА',
    air_mig31k: 'М31К',
    air_su34_35: 'СУ',
    air_tu95ms: 'Т95',
    air_tu22m3: 'Т22',
    air_mig31k: 'М31К',
    air_su34_35: 'СУ',
    air_tu95ms: 'Т95',
    air_tu22m3: 'Т22',
    launch: 'ІМІТ',
    ppo: 'ППО',
    explosion: 'ВИБ',
    ad: 'ППО',
    info: 'ІНФО'
  };
  const en = {
    uav: 'UAV',
    cruise: 'CM',
    ballistic: 'BAL',
  unknown_fast: 'FAST',
    oreshnik: 'ORESH',
    kab: 'KAB',
    air: 'AIR',
    air_mig31k: 'M31K',
    air_su34_35: 'SU',
    air_tu95ms: 'T95',
    air_tu22m3: 'T22',
    launch: 'LAUNCH',
    ppo: 'AD',
    explosion: 'EXP',
    ad: 'AD',
    info: 'INFO'
  };
  return currentLang === 'en' ? (en[kind] || 'INFO') : (uk[kind] || 'ІНФО');
}


const THREAT_ICON_ASSETS = {
  uav: '/static/icons/threat_uav.png',
  cruise: '/static/icons/threat_cruise.png',
  ballistic: '/static/icons/threat_ballistic.png',
  unknown_fast: '/static/icons/threat_unknown_fast.png',
  oreshnik: '/static/icons/threat_oreshnik.png',
  kab: '/static/icons/threat_kab.png',
  air: '/static/icons/threat_air.png',
  air_mig31k: '/static/icons/threat_air_mig31k.png',
  air_su34_35: '/static/icons/threat_air_su34_35.png',
  air_tu95ms: '/static/icons/threat_air_tu95ms.png',
  air_tu22m3: '/static/icons/threat_air_tu22m3.png',
  launch: '/static/icons/threat_launch_crossed.svg',
  ppo: '/static/icons/threat_ppo_system.svg',
  explosion: '/static/icons/threat_explosion.png',
  ship: '/static/icons/threat_ship.png'
};

function threatIconHeading(kind, angle) {
  if (!Number.isFinite(angle)) return null;
  const correction = {
    cruise: -45,
    unknown_fast: -45,
    kab: 180,
    air: -45,
    air_mig31k: -45,
    air_su34_35: 0,
    air_tu95ms: 0,
    air_tu22m3: 0
  }[kind] || 0;
  return angle + correction;
}

function headingBetweenPoints(start, end) {
  if (!start || !end) return null;
  const dLat = Number(end.lat) - Number(start.lat);
  const dLon = Number(end.lon) - Number(start.lon);
  if (!Number.isFinite(dLat) || !Number.isFinite(dLon) || (!dLat && !dLon)) return null;
  return Math.atan2(dLon, dLat) * 180 / Math.PI;
}

function threatAssetImg(kind, angle = null) {
  const src = THREAT_ICON_ASSETS[kind];
  if (!src) return null;
  const displayAngle = threatIconHeading(kind, angle);
  const rotate = Number.isFinite(displayAngle) ? ` style="transform:rotate(${displayAngle}deg);"` : '';
  return `<img class="threat-marker-img threat-marker-img-${kind}" src="${src}" alt=""${rotate}>`;
}

function threatMarkerSvg(kind, color, angle = null) {
  const assetImg = threatAssetImg(kind, angle);
  if (assetImg) return assetImg;
  if (kind === 'uav') {
    if (kind === 'ppo') {
    return `<svg viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r="19" fill="none" stroke="${color}" stroke-width="3"/>
      <circle cx="30" cy="30" r="11.5" fill="none" stroke="${color}" stroke-width="2"/>
      <circle cx="30" cy="30" r="4.5" fill="${color}"/>
      <path d="M30 8 L30 18 M30 42 L30 52 M8 30 L18 30 M42 30 L52 30"
            stroke="${color}" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  }

  if (kind === 'explosion') {
    return `<svg viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r="18.5" fill="none" stroke="${color}" stroke-width="3.2"/>
      <circle cx="30" cy="30" r="12.5" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
      <path d="M30 19
               C27 23,29 25.5,27 28.5
               C25.8 30.5,26.3 33.8,28.5 36
               C27.8 32.5,30 30.8,31.5 28.7
               C33.5 25.8,32.8 22.2,30.8 19.4 Z" fill="${color}"/>
      <path d="M30 23
               C30.8 26,34.5 27.3,35.8 30.2
               C37.1 33,35.2 36.4,31.7 38.2
               C34.4 34.8,30.8 32.4,29.5 29.8
               C28.4 27.5,28.6 25.2,30 23 Z" fill="${color}" opacity="0.92"/>
      <path d="M30 20 L31.8 24 L36 24.5 L33 27.2 L34 31.2 L30 29.3 L26 31.2 L27 27.2 L24 24.5 L28.2 24 Z"
            fill="${color}" opacity="0.88"/>
    </svg>`;
  }

  if (kind === 'ad') {
    return `<svg viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r="18.5" fill="none" stroke="${color}" stroke-width="3.2"/>
      <circle cx="30" cy="30" r="12.5" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
      <path d="M30 19
               C27 23,29 25.5,27 28.5
               C25.8 30.5,26.3 33.8,28.5 36
               C27.8 32.5,30 30.8,31.5 28.7
               C33.5 25.8,32.8 22.2,30.8 19.4 Z" fill="${color}"/>
      <path d="M30 23
               C30.8 26,34.5 27.3,35.8 30.2
               C37.1 33,35.2 36.4,31.7 38.2
               C34.4 34.8,30.8 32.4,29.5 29.8
               C28.4 27.5,28.6 25.2,30 23 Z" fill="${color}" opacity="0.92"/>
      <path d="M30 20 L31.8 24 L36 24.5 L33 27.2 L34 31.2 L30 29.3 L26 31.2 L27 27.2 L24 24.5 L28.2 24 Z"
            fill="${color}" opacity="0.88"/>
    </svg>`;
  }

  return `<svg viewBox="0 0 60 46" aria-hidden="true">
      <path d="M30 4 C31 4,34 6,34 10 L34 12 C36 13,43 19,52 28 L57 33 L57 39 L3 39 L3 33 L8 28 C17 19,24 13,26 12 L26 10 C26 6,29 4,30 4 Z" fill="${color}"/>
      <rect x="28" y="2" width="4" height="10" rx="2" fill="${color}"/>
      <rect x="23" y="34" width="4" height="8" rx="1" fill="${color}"/>
      <rect x="33" y="34" width="4" height="8" rx="1" fill="${color}"/>
    </svg>`;
  }

  if (kind === 'cruise' || kind === 'unknown_fast') {
    return `<svg viewBox="0 0 60 46" aria-hidden="true">
      <path d="M30 2 C33 2,36 5,36 9 L36 18 L48 24 L48 29 L36 26 L36 37 L40 43 L34 43 L30 38 L26 43 L20 43 L24 37 L24 26 L12 29 L12 24 L24 18 L24 9 C24 5,27 2,30 2 Z" fill="${color}"/>
    </svg>`;
  }

  if (kind === 'oreshnik') {
    return `<svg viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r="21" fill="rgba(250,204,21,0.10)" stroke="${color}" stroke-width="2.4"/>
      <path d="M30 6
               C34 13,37 20,37 29
               L37 42
               L33 38
               L30 52
               L27 38
               L23 42
               L23 29
               C23 20,26 13,30 6 Z" fill="${color}"/>
      <path d="M30 11 C32 17,33.5 23,33.5 30 L33.5 38 L30 35 L26.5 38 L26.5 30 C26.5 23,28 17,30 11 Z"
            fill="#f97316" opacity="0.95"/>
      <path d="M16 50 L44 50" stroke="${color}" stroke-width="3" stroke-linecap="round"/>
      <path d="M18 13 L22 17 M42 13 L38 17 M15 30 L20 30 M45 30 L40 30"
            stroke="${color}" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`;
  }

  if (kind === 'ballistic') {
    return `<svg viewBox="0 0 60 46" aria-hidden="true">
      <path d="M30 3 L37 14 L35 14 L35 35 L41 43 L19 43 L25 35 L25 14 L23 14 Z" fill="${color}"/>
    </svg>`;
  }

  if (kind === 'kab') {
    return `<svg viewBox="0 0 60 46" aria-hidden="true">
      <path d="M30 4 C40 9,47 18,55 29 L55 39 L5 39 L5 29 C13 18,20 9,30 4 Z" fill="${color}"/>
      <rect x="26" y="2" width="8" height="7" rx="2" fill="${color}"/>
      <rect x="21" y="36" width="4" height="6" rx="1" fill="${color}"/>
      <rect x="35" y="36" width="4" height="6" rx="1" fill="${color}"/>
    </svg>`;
  }

  if (kind === 'air') {
    return `<svg viewBox="0 0 60 46" aria-hidden="true">
      <path d="M30 2 L34 8 L39 16 L47 18 L56 20 L52 24 L44 24 L38 26 L36 33 L39 40 L34 38 L30 35 L26 38 L21 40 L24 33 L22 26 L16 24 L8 24 L4 20 L13 18 L21 16 L26 8 Z" fill="${color}"/>
      <rect x="28" y="1" width="4" height="11" rx="2" fill="${color}"/>
    </svg>`;
  }

  if (kind === 'launch') {
    return `<svg viewBox="0 0 60 46" aria-hidden="true">
      <path d="M10 34 C18 31,25 26,33 20 C38 16,43 12,49 9" stroke="${color}" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M47 6 L58 8 L50 17 Z" fill="${color}"/>
    </svg>`;
  }

  return `<svg viewBox="0 0 60 46" aria-hidden="true">
    <circle cx="30" cy="23" r="4" fill="${color}"/>
    <circle cx="30" cy="23" r="11" fill="none" stroke="${color}" stroke-width="3"/>
    <circle cx="30" cy="23" r="17" fill="none" stroke="${color}" stroke-width="2.4"/>
  </svg>`;
}

function markerOffset(seed, kind) {
  const key = `${seed}-${kind}`;
  let hash = 0;

  for (let i = 0; i < key.length; i++) {
    hash = ((hash << 5) - hash) + key.charCodeAt(i);
    hash |= 0;
  }

  const angle = (Math.abs(hash) % 360) * Math.PI / 180;
  const radius = 0.12 + ((Math.abs(hash) % 4) * 0.035);

  return [Math.sin(angle) * radius, Math.cos(angle) * radius];
}

function clearThreatMapMarkers() {
  Object.values(threatMapMarkers).forEach(marker => {
    try { map.removeLayer(marker); } catch (e) {}
  });

  threatDirectionLayers.forEach(layer => {
    try { map.removeLayer(layer); } catch (e) {}
  });
  threatDirectionLayers.length = 0;

  Object.keys(threatMapMarkers).forEach(key => delete threatMapMarkers[key]);
}



const SAFE_KW = {
  uav: ['бпла','бпл','бла','uav','uas','дрон','дрони','дрона','дронів','безпілотник','безпілотники','шахед','шахеди','шахедів','shahed','shaheds','geran','герань','герані','молнія','молнії','молния','молнии','лансет','лансети','ланцет','ланцети','lancet','гербера','гербери','gerbera','італмас','италмас','italmas','орлан-10','орлан-30','supercam','eleron','елерон','гранат-4','оріон','орион','іноходєц','иноходец','форпост-р','розвідувальні дрони','коригувальники','мопед','мопеди','жужик','жужики','звук шахеда','звук бпла','звук мопеда','гул бпла','акустичне виявлення'],
  acoustic: ['гучно','нучно','чутно','чути','звук','звуки','гул','шум','дзижчить','жужжить','мотор','акустика','акустично','акустичне'],
  cruise: ['крилат','кр','кр.','к/р','калібр','калибр','caliber','kalibr','х-101','х101','x-101','x101','х 101','x 101','х-555','х555','x-555','x555','х-55','x-55','х-59','х59','x-59','x59','х-22','x-22','х-32','x-32'],
  ballistic: ['баліст','балист','бал.','балістика','балістична','баллистика','іскандер','искандер','іскандер-м','искандер-м','кинжал','кинджал','кінжал','х-47','x-47','х47','x47','аеробаліст'],
  oreshnik: ['орешник','орєшнік','орешнік','орєшник','oreshnik','oreshnick'],
  kab: ['каб','каби','кабів','керована авіабомба','керовані авіабомби','авіабомб','фаб','fab','фаб-250','фаб-500','фаб-1500','умпк','умпк/фаб','плануюча бомба','плануючі бомби'],
  air: ['міг','миг','mig','міг-31','миг-31','mig-31','міг-31к','миг-31к','mig-31k','ту-95','tu-95','ту-160','tu-160','ту-22','tu-22','су-34','su-34','су-35','su-35','авіація','носій','носії','зліт','виліт','аеродром','літак','літаки','літаків','бомбардувальник','бомбардувальники'],
  launch: ['пуск','пуски','запуск','запуски','імітація','імітац','старт','ракетна небезпека','загроза застосування','небезпека застосування'],
  ppo: ['ппо','робота ппо','працює ппо','відпрацювала','відпрацювали','відпрацювання','збито','збиття','збитий','збита','збиті','мобільні групи','мг працюють'],
  impact: ['вибух','вибухи','приліт','прильот','прильоти','влучання','влучило','влучив','удар по','детонац','здетон','гримить','гримнуло','бах','бавовна'],
  clear: ['ціль не фіксується','цілі не фіксуються','не фіксується','не фіксуються','локаційно втрачено','локаційно втрачен','втрачено локаційно','знищено','збито','збитий','збита','збиті','мінус ціль','ціль зникла','цілі зникли','самоліквідація','ціль самоліквідована','сіли на аеродром','сів на аеродром','посадка на аеродром','повернулись на аеродром','повернулися на аеродром','вернулись на аеродром','пункти дислокації','борти сіли','літаки сіли','міги сіли','ту-95 сіли','ту-160 сіли']
};

function safeKwHas(text, list) {
  return list.some(word => text.includes(word));
}

function safeKwImpact(text) { return safeKwHas(text, SAFE_KW.impact); }
function safeKwPpo(text) { return safeKwHas(text, SAFE_KW.ppo); }
function safeKwAcousticUav(text) {
  return safeKwHas(text, SAFE_KW.acoustic) && !safeKwImpact(text) && !safeKwPpo(text);
}
function safeKwAnyThreat(text) {
  return Object.entries(SAFE_KW)
    .filter(([key]) => key !== 'clear')
    .some(([, list]) => safeKwHas(text, list));
}

function isAirTargetClearText(text) {
  const hasAir = !!detectAircraftKindText(text) || safeKwHas(text, SAFE_KW.air) ||
    ['авіац','літак','літаки','ту-160','носій','носії','аеродром','дислокац'].some(word => text.includes(word));
  const hasClear = safeKwHas(text, SAFE_KW.clear) ||
    ['не фіксується','не фіксуються','не фіксують','сіли','сів','посадка','повернулись','повернулися','вернулись','пункти дислокації','загроза від авіації минула'].some(word => text.includes(word));
  return hasAir && hasClear;
}


function isTargetClearEvent(ev) {
  const category = (ev.category || '').toLowerCase();
  const text = (ev.text || '').toLowerCase();
  const combined = category + ' ' + text;

  const explosionClear =
         combined.includes('вибух цілі') ||
         combined.includes('вибухнула ціль') ||
         combined.includes('ціль вибухнула') ||
         combined.includes('ціль здетонувала') ||
         combined.includes('детонація цілі') ||
         combined.includes('самоліквідація цілі') ||
         combined.includes('ціль самоліквідувалася') ||
         combined.includes('ціль самоліквідована') ||
         combined.includes('бпла вибухнув') ||
         combined.includes('бпла вибухнуло') ||
         combined.includes('бпла здетонував') ||
         combined.includes('шахед вибухнув') ||
         combined.includes('шахед здетонував') ||
         combined.includes('ракета вибухнула') ||
         combined.includes('ракета здетонувала');

  return safeKwHas(combined, SAFE_KW.clear) ||
         combined.includes('ціль не фіксується') ||
         combined.includes('не фіксується') ||
         isAirTargetClearText(combined) ||
         combined.includes('знищено') ||
         combined.includes('збито') ||
         explosionClear;
}

function clearKindsForEvent(ev) {
  const kind = threatMarkerKind(ev);
  const text = ((ev.category || '') + ' ' + (ev.text || '')).toLowerCase();

  if (kind && kind !== 'info' && kind !== 'explosion' && kind !== 'ppo') return [kind];

  const kinds = [];
  if (safeKwHas(text, SAFE_KW.uav) || safeKwAcousticUav(text)) kinds.push('uav');
  if (safeKwHas(text, SAFE_KW.cruise) && !safeKwHas(text, SAFE_KW.ballistic) && !safeKwHas(text, SAFE_KW.oreshnik)) kinds.push('cruise');
  if (isUnknownFastKindText(text)) kinds.push('unknown_fast');
  if (safeKwHas(text, SAFE_KW.oreshnik)) kinds.push('oreshnik');
  if (safeKwHas(text, SAFE_KW.ballistic)) kinds.push('ballistic');
  if (safeKwHas(text, SAFE_KW.kab)) kinds.push('kab');
  if (safeKwHas(text, SAFE_KW.air) || isAirTargetClearText(text)) kinds.push('air');
  if (safeKwHas(text, SAFE_KW.launch)) kinds.push('launch');

  return kinds.length ? [...new Set(kinds)] : ['uav', 'cruise', 'ballistic', 'unknown_fast', 'oreshnik', 'kab', 'air', 'launch', 'ppo', 'explosion', 'ad', 'info'];
}

function isCourseUpdateEvent(ev) {
  const dir = ev.direction || {};
  if (dir.direction_update || dir.missile_direction_update || dir.missileDirectionUpdate) return true;
  const text = ((ev.category || '') + ' ' + (ev.text || '')).toLowerCase();
  return text.includes('змінив курс') ||
    text.includes('змінили курс') ||
    text.includes('змінює курс') ||
    text.includes('змінюють курс') ||
    text.includes('зміна курсу') ||
    text.includes('курс на') ||
    text.includes('курсом на') ||
    text.includes('в напрямку') ||
    text.includes('у напрямку') ||
    text.includes('в напрямі') ||
    text.includes('у напрямі') ||
    text.includes('пройшла через') ||
    text.includes('пройшов через') ||
    text.includes('пройшло через') ||
    text.includes('продовжує рух') ||
    text.includes('далі на') ||
    text.includes('далі курсом') ||
    text.includes('далі в напрямку') ||
    text.includes('дальше на') ||
    text.includes('потім на');
}


function isImpactEvent(ev) {
  const category = (ev.category || '').toLowerCase();
  const text = (ev.text || '').toLowerCase();
  const combined = category + ' ' + text;

  return category.includes('вибух') ||
         category.includes('приліт') ||
         safeKwImpact(combined) ||
         combined.includes('по обʼєкту') ||
         combined.includes("по об'єкту") ||
         combined.includes('по обєкту');
}

function impactMarkerKindForEvent(ev) {
  const text = ((ev.category || '') + ' ' + (ev.text || '')).toLowerCase();

  if (text.includes('ппо') && !text.includes('приліт') && !text.includes('влуч') && !text.includes('детона') && !text.includes('вибух')) {
    return 'ppo';
  }

  return 'explosion';
}

function impactClearKindsForEvent(ev) {
  const text = ((ev.category || '') + ' ' + (ev.text || '')).toLowerCase();
  const kinds = [];

  if (text.includes('бпла') || text.includes('shahed') || text.includes('шахед') || text.includes('дрон')) kinds.push('uav');
  if (text.includes('крилат') || text.includes('калібр') || text.includes('х-101') || text.includes('х-555') || text.includes('х-59')) kinds.push('cruise');
  if (isUnknownFastKindText(text)) kinds.push('unknown_fast');
  if (text.includes('орешник') || text.includes('орєшнік') || text.includes('орешнік') || text.includes('oreshnik')) kinds.push('oreshnik');
  if (text.includes('баліст') || text.includes('іскандер') || text.includes('кинджал')) kinds.push('ballistic');
  if (text.includes('каб') || text.includes('авіабомб')) kinds.push('kab');
  const aircraftClearKind = detectAircraftKindText(text);
  if (aircraftClearKind) kinds.push(aircraftClearKind);
  else if (text.includes('авіа') || text.includes('літак') || text.includes('носій') || text.includes('носії') || text.includes('ту-160')) kinds.push('air','air_mig31k','air_su34_35','air_tu95ms','air_tu22m3');

  // Якщо тип не вказаний, прибираємо всі умовні повітряні цілі у цій області,
  // але залишаємо сам значок ППО/вибухи.
  return kinds.length ? [...new Set(kinds)] : ['uav', 'cruise', 'ballistic', 'unknown_fast', 'oreshnik', 'kab', 'air', 'launch', 'info'];
}



function distanceScore(a, b) {
  if (!a || !b) return 0;
  const dLat = Number(a.lat) - Number(b.lat);
  const dLon = Number(a.lon) - Number(b.lon);
  const dist = Math.sqrt(dLat * dLat + dLon * dLon);
  return Math.max(0, 50 - (dist * 14));
}

function shouldTrackMovement(kind) {
  return ['uav', 'cruise', 'ballistic', 'unknown_fast', 'oreshnik', 'kab', 'air', 'launch'].includes(kind);
}


const MARKER_TTL_MINUTES = {
  explosion: 5,
  ppo: 5,
  ad: 20,
  uav: 30,
  cruise: 30,
  ballistic: 30,
  unknown_fast: 30,
  oreshnik: 30,
  kab: 30,
  air: 30,
  air_mig31k: 30,
  air_su34_35: 30,
  air_tu95ms: 30,
  air_tu22m3: 30,
  launch: 30,
  ship: 180,
  info: 20
};

const MARKER_CLEAR_TTL_MINUTES = 60;

function ttlMsForKind(kind) {
  const minutes = MARKER_TTL_MINUTES[kind] || 60;
  return minutes * 60 * 1000;
}

function clearTtlMs() {
  return MARKER_CLEAR_TTL_MINUTES * 60 * 1000;
}

function isExpiredByTtl(eventTime, kind, now = Date.now()) {
  if (!Number.isFinite(eventTime)) return false;
  return now - eventTime > ttlMsForKind(kind);
}

function isClearExpired(eventTime, now = Date.now()) {
  if (!Number.isFinite(eventTime)) return false;
  return now - eventTime > clearTtlMs();
}

function eventKindForTtl(ev) {
  if (isImpactEvent(ev)) return impactMarkerKindForEvent(ev);
  if (isThreatEvent(ev)) return threatMarkerKind(ev);
  return 'info';
}

function shouldRenderEventByTtl(ev, eventTime, kind = null, now = Date.now()) {
  const k = kind || eventKindForTtl(ev);
  return !isExpiredByTtl(eventTime, k, now);
}

function shouldProcessClearByTtl(eventTime, now = Date.now()) {
  return !isClearExpired(eventTime, now);
}


function isSamePoint(a, b) {
  return a && b && a.name === b.name && a.region === b.region;
}

function courseVector(course) {
  const lookup = {
    'північний': [-0.9, 0],
    'південний': [0.9, 0],
    'східний': [0, 1.1],
    'західний': [0, -1.1],
    'північно-західний': [-0.7, -0.7],
    'північно-східний': [-0.7, 0.7],
    'південно-західний': [0.7, -0.7],
    'південно-східний': [0.7, 0.7],
  };
  return lookup[course] || null;
}

function pointFromRegion(region) {
  const base = centers[region];
  if (!base) return null;
  return { name: region, region, lat: base[0], lon: base[1] };
}

function pointFromDirectionLocation(loc) {
  if (!loc) return null;

  const lat = Number(loc.lat);
  const lon = Number(loc.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  return {
    name: loc.name || loc.region || 'Локація',
    region: loc.region || loc.name || 'Локація',
    lat,
    lon,
  };
}

function sourcePointFromDirection(direction) {
  if (!direction) return null;

  const fromLoc = pointFromDirectionLocation(direction.from_location);
  if (fromLoc) return fromLoc;

  if (direction.from_region) return pointFromRegion(direction.from_region);

  return null;
}

function targetPointFromDirection(direction) {
  if (!direction) return null;

  const toLoc = pointFromDirectionLocation(direction.to_location);
  if (toLoc) return toLoc;

  if (direction.to_region) return pointFromRegion(direction.to_region);

  return null;
}

function arrowTargetForTrack(track) {
  const ev = track.lastEvent || {};
  const direction = ev.direction || {};
  const current = track.lastPoint;
  if (!current) return null;

  const directTarget = targetPointFromDirection(direction);
  if (directTarget && !isSamePoint(current, directTarget)) return directTarget;

  if (direction.course) {
    const vec = courseVector(direction.course);
    if (vec) {
      return { lat: current.lat + vec[0], lon: current.lon + vec[1], name: direction.course, region: current.region };
    }
  }

  if (track.history && track.history.length >= 2) {
    const prev = track.history[track.history.length - 2];
    const dLat = current.lat - prev.lat;
    const dLon = current.lon - prev.lon;
    const norm = Math.sqrt(dLat * dLat + dLon * dLon) || 1;
    return { lat: current.lat + (dLat / norm) * 0.9, lon: current.lon + (dLon / norm) * 0.9, name: 'move', region: current.region };
  }

  return null;
}

function renderDirectionArrow(start, end, color, options = {}) {
  if (!start || !end) return;

  const kind = options.kind || 'info';
  const vectorColor = color || vectorColorForKind(kind);
  const bend = Number.isFinite(options.bend) ? options.bend : 0.18;
  const points = curvedVectorPoints(start, end, bend, 32);

  if (points.length < 2) return;

  const line = L.polyline(points.map(point => [point.lat, point.lon]), {
    color: vectorColor,
    weight: vectorWeightForKind(kind),
    opacity: vectorOpacityForKind(kind),
    pane: 'threatLinePane',
    lineCap: 'round',
    lineJoin: 'round'
  }).addTo(map);

  threatDirectionLayers.push(line);

  // Як на зразку: на векторі видно напрямок стрілками, а не тільки кінцеву точку.
  renderVectorArrowHeads(points, vectorColor, [0.56, 0.95]);
}

function threatCountForEvent(ev, kind) {
  const text = ((ev.category || '') + ' ' + (ev.text || '')).toLowerCase();
  let patterns = [];

  if (kind === 'uav') {
    patterns = [
      /(\d{1,2})\s*(?:х|x)?\s*(?:реактивн[а-яіїєґ]*\s+)?(?:бпла|шахед|шахеди|shahed|geran|дрон|дрони|молнія|молнії|молния|молнии|герань|герані|лансет|лансети|ланцет|ланцети|гербера|гербери|італмас|италмас|орлан(?:-10|-30|\s10|\s30)?|supercam|eleron|елерон|гранат-4|гранат\s4|оріон|орион|форпост-р|форпост\sр)/i,
      /(?:бпла|шахед|шахеди|shahed|geran|дрон|дрони|молнія|молнії|молния|молнии|герань|герані|лансет|лансети|ланцет|ланцети|гербера|гербери|італмас|италмас|орлан(?:-10|-30|\s10|\s30)?|supercam|eleron|елерон|гранат-4|гранат\s4|оріон|орион|форпост-р|форпост\sр)\s*[-–—:]?\s*(\d{1,2})/i
    ];
  } else if (kind === 'cruise' || kind === 'unknown_fast') {
    patterns = [
      /(\d{1,2})\s*(?:х|x)?\s*(?:крилат|ракет|кр|калібр|x-101|х-101|x-555|х-555|x-59|х-59)/i,
      /(?:крилат|ракет|кр|калібр|x-101|х-101|x-555|х-555|x-59|х-59)\s*[-–—:]?\s*(\d{1,2})/i
    ];
  } else if (kind === 'ballistic' || kind === 'oreshnik') {
    patterns = [/(\d{1,2})\s*(?:х|x)?\s*(?:баліст|іскандер|кинджал|орешник|орєшнік|орешнік)/i];
  } else if (kind === 'kab') {
    patterns = [/(\d{1,2})\s*(?:х|x)?\s*(?:каб|авіабомб)/i];
  }

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const count = parseInt(match[1], 10);
      if (Number.isFinite(count) && count > 1) return Math.min(count, 12);
    }
  }

  if (kind === 'uav' && (text.includes('група бпла') || text.includes('група шахед') || text.includes('кілька бпла') || text.includes('декілька бпла'))) return 3;
  if (kind === 'cruise' && (text.includes('група ракет') || text.includes('кілька ракет') || text.includes('декілька ракет'))) return 3;

  return 1;
}

function clonePointForGroup(point, index, total, kind) {
  if (total <= 1) return point;

  const angle = (2 * Math.PI * index) / total;
  const radius = 0.045 + Math.min(total, 8) * 0.006;

  return {
    ...point,
    key: `${point.key}|grp:${kind}:${index + 1}`,
    name: `${point.name} #${index + 1}`,
    lat: point.lat + Math.sin(angle) * radius,
    lon: point.lon + Math.cos(angle) * radius,
    groupIndex: index + 1,
    groupTotal: total,
  };
}

function assignTrackNumbers(activeTracks) {
  const byKind = {};

  activeTracks.forEach(track => {
    if (!byKind[track.kind]) byKind[track.kind] = [];
    byKind[track.kind].push(track);
  });

  Object.values(byKind).forEach(group => {
    group.sort((a, b) => {
      const byTime = (a.firstTime || a.lastTime || 0) - (b.firstTime || b.lastTime || 0);
      if (byTime !== 0) return byTime;
      return String(a.id).localeCompare(String(b.id));
    });

    group.forEach((track, index) => {
      track.groupNo = index + 1;
      track.groupTotal = group.length;
    });
  });

  return activeTracks;
}

function markerDisplayLabel(kind, item) {
  const base = threatMarkerLabel(kind);
  const groupNo = item.groupNo || item.point?.groupIndex || null;
  const groupTotal = item.groupTotal || item.point?.groupTotal || null;

  if (groupTotal && groupTotal > 1 && groupNo) return `${base}-${groupNo}`;

  return base;
}

function vectorColorForKind(kind) {
  // Колір вектора повторює візуальний колір іконки і лишається контрастним на червоній області.
  const table = {
    uav: '#fef08a',
    cruise: '#fde047',
    ballistic: '#7dd3fc',
  unknown_fast: '#60a5fa',
    oreshnik: '#c084fc',
    kab: '#f9a8d4',
    air: '#38bdf8',
    air_mig31k: '#38bdf8',
    air_su34_35: '#38bdf8',
    air_tu95ms: '#38bdf8',
    air_tu22m3: '#38bdf8',
    ship: '#5eead4',
    launch: '#bef264',
    ppo: '#93c5fd',
    explosion: '#fdba74',
    info: '#cbd5e1'
  };
  return table[kind] || '#cbd5e1';
}

function vectorWeightForKind(kind) {
  if (kind === 'uav') return 2.4;
  if (kind === 'cruise' || kind === 'unknown_fast') return 2.7;
  if (kind === 'ballistic' || kind === 'oreshnik') return 3.0;
  if (kind === 'kab') return 2.6;
  return 2.4;
}

function vectorOpacityForKind(kind) {
  if (kind === 'uav') return 0.86;
  if (kind === 'cruise' || kind === 'unknown_fast') return 0.90;
  if (kind === 'ballistic' || kind === 'oreshnik') return 0.90;
  return 0.84;
}

function vectorBendForTrack(track) {
  const groupNo = Number(track?.groupNo || track?.pointGroupIndex || 1);
  const groupTotal = Number(track?.groupTotal || track?.pointGroupTotal || 1);

  // Розводимо групи паралельними дугами, щоб не накладались одна на одну.
  let offset = 0;
  if (groupTotal > 1) {
    offset = (groupNo - ((groupTotal + 1) / 2)) * 0.13;
  }

  const kindBend = {
    uav: 0.22,
    cruise: -0.18,
    ballistic: 0.12,
    oreshnik: 0.16,
    kab: -0.12,
    air: 0.10,
    air_mig31k: 0.10,
    air_su34_35: 0.10,
    air_tu95ms: 0.10,
    air_tu22m3: 0.10,
    launch: -0.10
  }[track?.kind] || 0.12;

  return kindBend + offset;
}

function curvedVectorPoints(start, end, bend = 0.18, steps = 28) {
  if (!start || !end) return [];

  const sLat = Number(start.lat);
  const sLon = Number(start.lon);
  const eLat = Number(end.lat);
  const eLon = Number(end.lon);

  if (!Number.isFinite(sLat) || !Number.isFinite(sLon) || !Number.isFinite(eLat) || !Number.isFinite(eLon)) {
    return [];
  }

  const dLat = eLat - sLat;
  const dLon = eLon - sLon;
  const length = Math.sqrt(dLat * dLat + dLon * dLon) || 1;

  // Перпендикуляр для м'якої дуги.
  const pLat = -dLon / length;
  const pLon = dLat / length;

  const midLat = (sLat + eLat) / 2;
  const midLon = (sLon + eLon) / 2;

  const curveStrength = Math.min(1.15, Math.max(0.22, length * 0.18));
  const cLat = midLat + pLat * bend * curveStrength;
  const cLon = midLon + pLon * bend * curveStrength;

  const points = [];

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;

    points.push({
      lat: (a * sLat) + (b * cLat) + (c * eLat),
      lon: (a * sLon) + (b * cLon) + (c * eLon)
    });
  }

  return points;
}

function pointAtFraction(points, fraction) {
  if (!points || points.length < 2) return null;
  const idx = Math.max(1, Math.min(points.length - 1, Math.round((points.length - 1) * fraction)));
  return {
    prev: points[idx - 1],
    point: points[idx],
  };
}

function renderVectorArrowHeads(points, color, fractions = [0.58, 0.94]) {
  fractions.forEach(fraction => {
    const pair = pointAtFraction(points, fraction);
    if (!pair) return;
    renderArrowHeadOnly(pair.prev, pair.point, color);
  });
}

function renderArrowHeadOnly(start, end, color) {
  if (!start || !end) return;

  const angle = Math.atan2((end.lon - start.lon), (end.lat - start.lat)) * 180 / Math.PI;
  const html = `<div style="transform: rotate(${angle}deg); width:22px; height:22px; display:flex; align-items:center; justify-content:center;">
    <svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">
      <path d="M11 1.2 L21 20.8 L11 16.1 L1 20.8 Z"
            fill="${color}"
            stroke="rgba(5,10,18,.72)"
            stroke-width="1.0"/>
    </svg>
  </div>`;

  const icon = L.divIcon({
    className: 'direction-arrow-head',
    html,
    iconSize: [22, 22],
    iconAnchor: [11, 11]
  });

  const head = L.marker([end.lat, end.lon], {
    icon,
    interactive: false,
    pane: 'threatLinePane'
  }).addTo(map);

  threatDirectionLayers.push(head);
}

function renderTrackTrajectory(track, color = null) {
  if (!track.history || track.history.length < 2) return;

  const vectorColor = color || vectorColorForKind(track.kind);
  const weight = vectorWeightForKind(track.kind);
  const opacity = vectorOpacityForKind(track.kind);
  const bend = vectorBendForTrack(track);

  for (let i = 1; i < track.history.length; i += 1) {
    const start = track.history[i - 1];
    const end = track.history[i];

    const points = curvedVectorPoints(start, end, bend * 0.55, 20);
    if (points.length < 2) continue;

    const coords = points.map(point => [point.lat, point.lon]);

    const line = L.polyline(coords, {
      color: vectorColor,
      weight,
      opacity,
      pane: 'threatLinePane',
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);

    threatDirectionLayers.push(line);

    // На ламаній траєкторії ставимо стрілку на кінці кожного сегмента.
    renderVectorArrowHeads(points, vectorColor, [0.92]);
  }
}

function buildTrackedThreats(events) {
  const now = Date.now();
  const activeTracks = [];
  const staticEvents = [];

  const sorted = [...events].sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));

  function clearTrackKinds(regions, kinds, eventTime) {
    activeTracks.forEach(track => {
      if (track.cleared) return;
      if (kinds.length && !kinds.includes(track.kind)) return;
      if (regions.length && !regions.includes(track.lastPoint.region) && !track.history.some(p => regions.includes(p.region))) return;
      if (eventTime >= track.lastTime) track.cleared = true;
    });
  }

  sorted.forEach(ev => {
    const eventTime = ev.timestamp ? new Date(ev.timestamp).getTime() : now;
    if (Number.isNaN(eventTime)) return;
    if (ev.direction?.loop && Array.isArray(ev.direction?.patrol_route)) return;

    if (isImpactEvent(ev)) {
      // Маркер вибуху/ППО живе за власним таймером,
      // але подія "вибух цілі" ще може раніше прибрати БПЛА/ракету.
      if (shouldRenderEventByTtl(ev, eventTime, impactMarkerKindForEvent(ev), now)) {
        staticEvents.push({ ev, type: 'impact', eventTime });
      }

      if (shouldProcessClearByTtl(eventTime, now)) {
        clearTrackKinds(markerRegionsForEvent(ev), impactClearKindsForEvent(ev), eventTime);
      }
      return;
    }

    if (isTargetClearEvent(ev)) {
      if (!shouldProcessClearByTtl(eventTime, now)) return;
      staticEvents.push({ ev, type: 'clear', eventTime });
      clearTrackKinds(markerRegionsForEvent(ev), clearKindsForEvent(ev), eventTime);
      return;
    }

    if (!isThreatEvent(ev)) return;
    const kind = threatMarkerKind(ev);
    if (isExpiredByTtl(eventTime, kind, now)) return;

    if (!shouldTrackMovement(kind)) {
      staticEvents.push({ ev, type: 'staticThreat', eventTime, kind });
      return;
    }

    const count = threatCountForEvent(ev, kind);
    const dir = ev.direction || {};
    const hasCourseTarget = Boolean(targetPointFromDirection(dir));

    if (isCourseUpdateEvent(ev) && hasCourseTarget && !dir.from_region && !dir.from_location) {
      const candidates = [];

      activeTracks.forEach(track => {
        if (track.cleared || track.kind !== kind) return;
        const ageMin = (eventTime - track.lastTime) / 60000;
        if (ageMin > 30) return;

        let score = 20;
        if (dir.to_region && track.lastPoint.region === dir.to_region) score += 10;
        if (Array.isArray(ev.regions) && ev.regions.includes(track.lastPoint.region)) score += 8;
        if (track.pointGroupTotal === count || track.groupTotal === count) score += 6;
        candidates.push({ track, score });
      });

      const desiredCount = Math.max(1, count || 1);
      const sameGroup = candidates.filter(item =>
        item.track.pointGroupTotal === desiredCount || item.track.groupTotal === desiredCount
      );
      const pool = sameGroup.length >= desiredCount ? sameGroup : candidates;
      const selected = pool.sort((a, b) => b.score - a.score).slice(0, desiredCount);

      if (selected.length) {
        selected.forEach(({ track }) => {
          track.lastEvent = ev;
          track.lastTime = eventTime;
          track.pointGroupTotal = Math.max(track.pointGroupTotal || 1, desiredCount);
        });
        return;
      }
    }

    const points = markerPointsForEvent(ev);
    const usedTracksThisEvent = new Set();

    points.forEach(basePoint => {
      const expandedPoints = Array.from({ length: count }, (_, index) => clonePointForGroup(basePoint, index, count, kind));

      expandedPoints.forEach(point => {
        let best = null;
        let bestScore = -999;

        activeTracks.forEach(track => {
          if (track.cleared || track.kind !== kind || usedTracksThisEvent.has(track.id)) return;
          const ageMin = (eventTime - track.lastTime) / 60000;
          if (ageMin > 30) return;

          let score = distanceScore(point, track.lastPoint);
          if (track.lastPoint.region === point.region) score += 18;
          if (track.lastPoint.name === point.name) score += 28;

          const dir = ev.direction || {};
          const prevDir = track.lastEvent?.direction || {};

          // Поточне місце цілі важливіше за кінцеву область.
          if (dir.from_region && track.lastPoint.region === dir.from_region) score += 28;
          if (dir.from_location && track.lastPoint.name === dir.from_location.name) score += 32;

          // Якщо змінився тільки напрямок тієї ж цілі — оновлюємо вектор, не створюємо нову ціль.
          if (prevDir.from_region && dir.from_region && prevDir.from_region === dir.from_region) score += 30;
          if (prevDir.from_location?.name && dir.from_location?.name && prevDir.from_location.name === dir.from_location.name) score += 35;

          // Слабша підказка для старих подій, де був лише to_region.
          if (dir.to_region && track.lastPoint.region === dir.to_region) score += 6;

          if (score > bestScore) {
            bestScore = score;
            best = track;
          }
        });

        if (best && bestScore >= 18) {
          usedTracksThisEvent.add(best.id);

          if (!isSamePoint(best.lastPoint, point)) {
            best.history.push(point);
            if (best.history.length > 8) best.history = best.history.slice(-8);
          }

          best.lastPoint = point;
          best.lastEvent = ev;
          best.lastTime = eventTime;
          best.pointGroupIndex = point.groupIndex || best.pointGroupIndex || null;
          best.pointGroupTotal = point.groupTotal || best.pointGroupTotal || null;
        } else {
          const id = `${kind}-${activeTracks.length + 1}-${eventTime}-${point.groupIndex || 1}`;
          activeTracks.push({
            id,
            kind,
            firstTime: eventTime,
            lastPoint: point,
            lastEvent: ev,
            lastTime: eventTime,
            history: [point],
            pointGroupIndex: point.groupIndex || null,
            pointGroupTotal: point.groupTotal || null,
            cleared: false,
          });
          usedTracksThisEvent.add(id);
        }
      });
    });
  });

  return {
    activeTracks: assignTrackNumbers(activeTracks.filter(track => !track.cleared && !isExpiredByTtl(track.lastTime, track.kind, now))),
    staticEvents,
  };
}


function buildFallbackThreatItems(events) {
  const now = Date.now();
  const items = [];

  (events || []).slice(0, 80).forEach(ev => {
    const eventTime = ev.timestamp ? new Date(ev.timestamp).getTime() : now;
    if (Number.isNaN(eventTime)) return;
    if (ev.direction?.loop && Array.isArray(ev.direction?.patrol_route)) return;
    if (isAircraftLaunchBoundaryEvent(ev) && window.safeEventMarkerOverlayPoll) return;
    if (isTargetClearEvent(ev)) return;

    let kind = null;

    if (isImpactEvent(ev)) {
      kind = impactMarkerKindForEvent(ev);
    } else if (isThreatEvent(ev)) {
      kind = threatMarkerKind(ev);
    }

    if (!kind) return;
    if (isExpiredByTtl(eventTime, kind, now)) return;

    markerPointsForEvent(ev).forEach(point => {
      items.push({
        ev,
        point,
        kind,
        eventTime,
      });
    });
  });

  return items;
}

function updateThreatMapMarkers(events) {
  if (!events || !centers) return;

  clearThreatMapMarkers();

  let activeTracks = [];
  let staticEvents = [];

  try {
    const tracked = buildTrackedThreats(events);
    activeTracks = tracked.activeTracks || [];
    staticEvents = tracked.staticEvents || [];
  } catch (err) {
    console.error('Track builder failed, using fallback markers:', err);
    activeTracks = [];
    staticEvents = [];
  }
  const latestByPointKind = {};
  const clearByRegionKind = {};

  staticEvents.forEach(({ ev, type, eventTime, kind }) => {
    if (type === 'impact') {
      const pointsForImpact = markerPointsForEvent(ev);
      const clearKinds = impactClearKindsForEvent(ev);
      pointsForImpact.forEach(point => {
        const impactKind = impactMarkerKindForEvent(ev);
        const impactKey = `${point.key}|${impactKind}`;
        if (!latestByPointKind[impactKey] || eventTime > latestByPointKind[impactKey].eventTime) {
          latestByPointKind[impactKey] = { ev, point, kind: impactKind, eventTime };
        }
        clearKinds.forEach(k => {
          const clearKey = `${point.region}|${k}`;
          if (!clearByRegionKind[clearKey] || eventTime > clearByRegionKind[clearKey]) clearByRegionKind[clearKey] = eventTime;
        });
      });
      return;
    }

    if (type === 'clear') {
      const kinds = clearKindsForEvent(ev);
      markerRegionsForEvent(ev).forEach(region => {
        kinds.forEach(k => {
          const clearKey = `${region}|${k}`;
          if (!clearByRegionKind[clearKey] || eventTime > clearByRegionKind[clearKey]) clearByRegionKind[clearKey] = eventTime;
        });
      });
      return;
    }

    if (type === 'staticThreat') {
      markerPointsForEvent(ev).forEach(point => {
        const key = `${point.key}|${kind}`;
        if (!latestByPointKind[key] || eventTime > latestByPointKind[key].eventTime) {
          latestByPointKind[key] = { ev, point, kind, eventTime };
        }
      });
    }
  });

  let markerCount = 0;

  function renderSingleMarker(uniqueKey, item, options = {}) {
    const color = threatMarkerColor(item.kind);
    const label = (typeof markerDisplayLabel === 'function') ? markerDisplayLabel(item.kind, item) : threatMarkerLabel(item.kind);
    const placeTitle = item.point.name || item.point.region;
    const offset = options.noOffset ? [0, 0] : markerOffset(uniqueKey, item.kind);
    const latlng = [item.point.lat + offset[0], item.point.lon + offset[1]];
    const directionTarget = targetPointFromDirection(item.ev?.direction || {});
    const heading = Number.isFinite(options.angle)
      ? options.angle
      : headingBetweenPoints({ lat: latlng[0], lon: latlng[1] }, directionTarget);

    const html = `
      <div class="threat-map-marker threat-kind-${item.kind}" style="box-shadow:0 0 0 3px ${color}33, 0 8px 18px rgba(0,0,0,0.38)">
        ${threatMarkerSvg(item.kind, color, heading)}
      </div>
    `;

    const icon = L.divIcon({
      className: 'threat-map-div-icon',
      html,
      iconSize: [46, 46],
      iconAnchor: [23, 23]
    });

    const marker = L.marker(latlng, {
      icon,
      interactive: true,
      pane: 'threatMarkerPane',
      zIndexOffset: options.zIndexOffset || 2000
    }).addTo(map);

    marker.bindPopup(
      `<b>${escapeHtml(translateCategory(item.ev.category || t('eventDefault')))}</b><br>` +
      `${escapeHtml(placeTitle)}<br>` +
      `${escapeHtml(item.point.region)}<br>` +
      `${ukrainianTime(item.ev.timestamp)}<br>` +
      `<span>${escapeHtml(item.ev.text || '')}</span>`
    );

    threatMapMarkers[uniqueKey] = marker;
    markerCount += 1;
    return { marker, latlng, color };
  }

  Object.entries(latestByPointKind).forEach(([key, item]) => {
    if (isExpiredByTtl(item.eventTime, item.kind, now)) return;

    const clearTime = clearByRegionKind[`${item.point.region}|${item.kind}`];
    if (!['ad', 'ppo', 'explosion'].includes(item.kind) && clearTime && clearTime >= item.eventTime) return;
    renderSingleMarker(key, item);
  });

  activeTracks.forEach(track => {
    if (isExpiredByTtl(track.lastTime, track.kind, now)) return;
    if (isAircraftLaunchBoundaryEvent(track.lastEvent) && window.safeEventMarkerOverlayPoll) return;
    // Рухомий direction-маркер малює SafeEventMarkers. Тут він створював
    // нерухому копію в початковій точці й візуально перекривав анімацію.
    if (track.lastEvent?.direction && shouldTrackMovement(track.kind) && window.safeEventMarkerOverlayPoll) return;

    const item = {
      ev: track.lastEvent,
      point: track.lastPoint,
      kind: track.kind,
      eventTime: track.lastTime,
      groupNo: track.groupNo,
      groupTotal: track.groupTotal,
    };

    const target = arrowTargetForTrack(track);
    const previousPoint = track.history.length >= 2 ? track.history[track.history.length - 2] : null;
    const heading = headingBetweenPoints(track.lastPoint, target) ?? headingBetweenPoints(previousPoint, track.lastPoint);
    const rendered = renderSingleMarker(`track:${track.id}`, item, { noOffset: true, zIndexOffset: 2600, angle: heading });

    const vectorColor = vectorColorForKind(track.kind);
    renderTrackTrajectory(track, vectorColor);

    if (target) {
      renderDirectionArrow(
        { lat: rendered.latlng[0], lon: rendered.latlng[1] },
        target,
        vectorColor,
        { kind: track.kind, bend: vectorBendForTrack(track) }
      );
    }
  });

  if (markerCount === 0 && !window.safeEventMarkerOverlayPoll) {
    const fallbackItems = buildFallbackThreatItems(events);
    fallbackItems.forEach((item, index) => {
      renderSingleMarker(`fallback:${index}:${item.kind}:${item.point.key}`, item, { zIndexOffset: 2400 });
    });
  }

  console.log('Threat markers updated:', markerCount, 'tracks:', activeTracks.length);
}


function directionHtml(ev) {
  const direction = ev.direction || null;
  if (!direction) return '';

  const fromName = direction.from_location?.name || direction.from_region || '';
  const toName = direction.to_location?.name || direction.to_region || '';
  const course = direction.course || '';

  let label = '';

  if (fromName && toName) {
    label = `${escapeHtml(fromName)} <span class="arrow">→</span> ${escapeHtml(toName)}`;
  } else if (toName) {
    label = `${escapeHtml(t('direction'))}: ${escapeHtml(toName)}`;
  } else if (fromName) {
    label = `${currentLang === 'en' ? 'From' : 'З району'}: ${escapeHtml(fromName)}`;
  } else if (course) {
    label = `${escapeHtml(t('course'))}: ${escapeHtml(course)}`;
  }

  if (!label) return '';

  const coursePart = course && (fromName || toName)
    ? ` · ${escapeHtml(t('course'))}: ${escapeHtml(course)}`
    : '';

  return `<div class="direction-chip"><span>${escapeHtml(t('direction'))}:</span> ${label}${coursePart}</div>`;
}

function markerRegionsForEvent(ev) {
  const direction = ev.direction || null;
  const result = [];

  if (direction && direction.from_region) result.push(direction.from_region);

  (ev.regions || []).forEach(region => {
    if (direction && direction.to_region && !direction.from_region && region === direction.to_region) return;
    result.push(region);
  });

  if (direction && direction.to_region) result.push(direction.to_region);

  return [...new Set(result)];
}

function sameRegionOrChild(region, targetRegion) {
  const r = normalizeName(region);
  const t = normalizeName(targetRegion);

  if (!r || !t) return false;
  if (r === t) return true;

  try {
    const parent = regionByRayonName(region);
    if (parent && normalizeName(parent) === t) return true;
  } catch (e) {}

  return false;
}

function preferredMarkerRegionsForEvent(ev) {
  const direction = ev.direction || null;
  const regions = Array.isArray(ev.regions) ? ev.regions : [];

  // Якщо джерело напрямку — конкретне місто/район, воно важливіше за область.
  if (direction && direction.from_location && direction.from_location.region) {
    return [direction.from_location.region];
  }

  if (direction && direction.from_region) {
    return [direction.from_region];
  }

  if (direction && direction.to_region) {
    const nonTarget = regions.filter(region => region !== direction.to_region);
    if (nonTarget.length) return [...new Set(nonTarget)];
  }

  if (regions.length) return [...new Set(regions)];

  return markerRegionsForEvent(ev);
}

function markerPointsForEvent(ev) {
  const points = [];
  const seen = new Set();
  const direction = ev.direction || null;
  const preferredRegions = preferredMarkerRegionsForEvent(ev);

  function addPoint(name, region, lat, lon, keyPrefix = 'loc') {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const key = `${keyPrefix}:${name}|${region}`;
    if (seen.has(key)) return;
    seen.add(key);

    points.push({ key, name, region, lat, lon });
  }

  // 1. Якщо direction має точне from_location — маркер ставимо саме туди.
  const exactSource = sourcePointFromDirection(direction);
  if (exactSource) {
    addPoint(exactSource.name, exactSource.region, exactSource.lat, exactSource.lon, 'direction-source');
    return points;
  }

  // 1-А. Якщо повідомлення типу "БПЛА/гучно на Суми" має тільки кінцеву локацію,
  // то це фактична поточна локація для маркера, а не просто стрілка без джерела.
  if (direction && !direction.from_region && !direction.from_location) {
    const exactTarget = targetPointFromDirection(direction);
    if (exactTarget) {
      addPoint(exactTarget.name, exactTarget.region, exactTarget.lat, exactTarget.lon, 'direction-target');
      return points;
    }
  }

  const locations = Array.isArray(ev.locations) ? ev.locations : [];

  // 2. Якщо є from_region — беремо локації саме з цієї області/району.
  if (preferredRegions.length) {
    locations.forEach(loc => {
      const lat = Number(loc.lat);
      const lon = Number(loc.lon);
      const name = loc.name || loc.region || 'Локація';
      const region = loc.region || name;

      if (preferredRegions.some(target => sameRegionOrChild(region, target))) {
        addPoint(name, region, lat, lon, 'loc');
      }
    });

    if (points.length > 0) return points;
  }

  // 3. Якщо немає точного міста/району — ставимо в центр from_region / поточної області.
  preferredRegions.forEach(region => {
    const base = centers[region];
    if (!base) return;
    addPoint(region, region, Number(base[0]), Number(base[1]), 'region');
  });

  if (points.length > 0) return points;

  // 4. Резерв для старих подій без direction.
  locations.forEach(loc => {
    const lat = Number(loc.lat);
    const lon = Number(loc.lon);
    const name = loc.name || loc.region || 'Локація';
    const region = loc.region || name;

    // Якщо це кінцева точка напрямку, не показуємо там ціль як поточну.
    if (direction && direction.to_region && sameRegionOrChild(region, direction.to_region) && (direction.from_region || direction.from_location)) return;

    addPoint(name, region, lat, lon, 'loc');
  });

  if (points.length > 0) return points;

  markerRegionsForEvent(ev).forEach(region => {
    const base = centers[region];
    if (!base) return;
    addPoint(region, region, Number(base[0]), Number(base[1]), 'region');
  });

  return points;
}


const guaranteedThreatLayers = [];
let guaranteedPollingStarted = false;

function gmClear() {
  guaranteedThreatLayers.forEach(layer => {
    try { map.removeLayer(layer); } catch (e) {}
  });
  guaranteedThreatLayers.length = 0;
}

function gmText(ev) {
  return `${ev.category || ''} ${ev.text || ''}`.toLowerCase();
}

function gmKind(ev) {
  const text = gmText(ev);
  const category = String(ev.category || '').toLowerCase();

  if (category.includes('вибух') || category.includes('прильот')) return 'explosion';
  if (category.includes('ппо')) return 'ppo';
  if (category.includes('кораб') || category.includes('ракетонос')) return 'ship';
  if (category.includes('бпла') || category.includes('shahed')) return 'uav';
  if (category.includes('орешник') || category.includes('орєшнік') || category.includes('орешнік')) return 'oreshnik';
  if (category.includes('баліст')) return 'ballistic';
  if (category.includes('невизнач') || category.includes('швидкіс')) return 'unknown_fast';
  if (category.includes('каб') || category.includes('авіабомб')) return 'kab';
  if (category.includes('крилат')) return 'cruise';
  const aircraftKindFromCategory = detectAircraftKindText(category);
  if (aircraftKindFromCategory) return aircraftKindFromCategory;
  if (category.includes('авіа') || category.includes('носії')) return 'air';
  if (category.includes('пуск') || category.includes('імітац')) return 'launch';

  if (safeKwHas(text, SAFE_KW.clear)) return 'clear';
  if (safeKwImpact(text)) return 'explosion';
  if (safeKwPpo(text)) return 'ppo';
  if (safeKwHas(text, SAFE_KW.uav) || safeKwAcousticUav(text)) return 'uav';
  if (safeKwHas(text, SAFE_KW.oreshnik)) return 'oreshnik';
  if (safeKwHas(text, SAFE_KW.ballistic)) return 'ballistic';
  if (safeKwHas(text, SAFE_KW.kab)) return 'kab';
  const gmAircraftKindFromText = detectAircraftKindText(text);
  if (gmAircraftKindFromText) return gmAircraftKindFromText;
  if (safeKwHas(text, SAFE_KW.air)) return 'air';
  if (safeKwHas(text, SAFE_KW.cruise)) return 'cruise';
  if (safeKwHas(text, SAFE_KW.launch)) return 'launch';
  return null;
}

function gmColor(kind) {
  const table = {
    uav: '#f59e0b',
    cruise: '#ef4444',
    ballistic: '#dc2626',
    unknown_fast: '#60a5fa',
    oreshnik: '#facc15',
    kab: '#a855f7',
    air: '#3b82f6',
    air_mig31k: '#3b82f6',
    air_su34_35: '#3b82f6',
    air_tu95ms: '#3b82f6',
    air_tu22m3: '#3b82f6',
    launch: '#f97316',
    ppo: '#38bdf8',
    explosion: '#ef4444',
    info: '#94a3b8'
  };
  return table[kind] || '#94a3b8';
}

function gmLabel(kind, index = null, total = null) {
  const table = {
    uav: 'БПЛА',
    cruise: 'КР',
    ballistic: 'БАЛ',
  unknown_fast: 'ШВ',
    oreshnik: 'ОРЕШ',
    kab: 'КАБ',
    air: 'АВІА',
    air_mig31k: 'М31К',
    air_su34_35: 'СУ',
    air_tu95ms: 'Т95',
    air_tu22m3: 'Т22',
    launch: 'ІМІТ',
    ppo: 'ППО',
    explosion: 'ВИБ',
    info: 'ІНФО'
  };
  const base = table[kind] || 'ІНФО';
  return total && total > 1 && index ? `${base}-${index}` : base;
}

function gmPointList(ev) {
  // Використовуємо ту саму логіку, що й основний шар маркерів:
  // напрямок from -> to означає: маркер у from, стрілка до to.
  return markerPointsForEvent(ev).map(point => ({
    ...point,
    key: point.key || `${point.name}|${point.region}`,
  }));
}

function gmMarkerSvg(kind, color, angle = null) {
  if (typeof threatMarkerSvg === 'function') return threatMarkerSvg(kind, color, angle);

  return `<svg viewBox="0 0 60 60" aria-hidden="true">
    <circle cx="30" cy="30" r="16" fill="${color}"/>
  </svg>`;
}

function gmOffset(index, total, kind = '') {
  const kindShift = {
    ship: [-0.045, -0.055],
    air: [0.045, 0.055],
    air_mig31k: [0.045, 0.055],
    air_su34_35: [0.045, 0.055],
    air_tu95ms: [0.045, 0.055],
    air_tu22m3: [0.045, 0.055]
  }[kind] || [0, 0];
  if (!total || total <= 1) return kindShift;
  const angle = (2 * Math.PI * (index - 1)) / total;
  const r = 0.055 + Math.min(total, 8) * 0.006;
  return [kindShift[0] + Math.sin(angle) * r, kindShift[1] + Math.cos(angle) * r];
}

function gmDrawMarker(point, kind, ev, index = null, total = null) {
  const color = gmColor(kind);
  const off = gmOffset(index || 1, total || 1, kind);
  const latlng = [point.lat + off[0], point.lon + off[1]];
  const target = gmTargetFromDirection({ lat: latlng[0], lon: latlng[1] }, ev);
  const heading = headingBetweenPoints({ lat: latlng[0], lon: latlng[1] }, target);

  const html = `
    <div class="gm-threat-marker threat-kind-${kind}" style="box-shadow:0 0 0 4px ${color}33, 0 12px 24px rgba(0,0,0,.55)">
      ${gmMarkerSvg(kind, color, heading)}
    </div>
  `;

  const icon = L.divIcon({
    className: 'gm-threat-icon',
    html,
    iconSize: [48, 48],
    iconAnchor: [24, 24]
  });

  const marker = L.marker(latlng, {
    icon,
    pane: 'guaranteedMarkerPane',
    zIndexOffset: 5000,
    interactive: true
  }).addTo(map);

  marker.bindPopup(
    `<b>${escapeHtml(translateCategory(ev.category || 'Подія'))}</b><br>` +
    `${escapeHtml(point.name)}<br>` +
    `${escapeHtml(point.region)}<br>` +
    `${ukrainianTime(ev.timestamp)}<br>` +
    `<span>${escapeHtml(ev.text || '')}</span>`
  );

  guaranteedThreatLayers.push(marker);
  return { lat: latlng[0], lon: latlng[1], color };
}

function gmArrowHead(start, end, color) {
  const angle = Math.atan2((end.lon - start.lon), (end.lat - start.lat)) * 180 / Math.PI;
  const html = `<div style="transform:rotate(${angle}deg); width:20px; height:20px;">
    <svg viewBox="0 0 20 20" width="20" height="20"><path d="M10 1 L19 19 L10 14 L1 19 Z" fill="${color}" stroke="rgba(15,23,42,.8)" stroke-width="1"/></svg>
  </div>`;

  const icon = L.divIcon({ className: 'gm-arrow-head', html, iconSize: [20,20], iconAnchor:[10,10] });
  const head = L.marker([end.lat, end.lon], { icon, pane:'guaranteedLinePane', interactive:false }).addTo(map);
  guaranteedThreatLayers.push(head);
}

function gmTargetFromDirection(point, ev) {
  const dir = ev.direction || {};
  const directTarget = targetPointFromDirection(dir);
  if (directTarget) return { lat: directTarget.lat, lon: directTarget.lon };

  const course = dir.course || '';
  const vectors = {
    'північний': [-0.9, 0],
    'південний': [0.9, 0],
    'східний': [0, 1.1],
    'західний': [0, -1.1],
    'північно-західний': [-0.7, -0.7],
    'північно-східний': [-0.7, 0.7],
    'південно-західний': [0.7, -0.7],
    'південно-східний': [0.7, 0.7],
  };

  const v = vectors[course];
  if (!v) return null;
  return { lat: point.lat + v[0], lon: point.lon + v[1] };
}

function gmDrawLine(points, color, kind = 'info') {
  if (points.length < 2) return;

  const vectorColor = color || vectorColorForKind(kind);

  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const curve = curvedVectorPoints(start, end, 0.10, 18);
    if (curve.length < 2) continue;

    const line = L.polyline(curve.map(p => [p.lat, p.lon]), {
      color: vectorColor,
      weight: vectorWeightForKind(kind),
      opacity: vectorOpacityForKind(kind),
      pane: 'guaranteedLinePane',
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);

    guaranteedThreatLayers.push(line);
    gmArrowHead(curve[curve.length - 2], curve[curve.length - 1], vectorColor);
  }
}

function gmDrawPredictedArrow(point, ev, color, kind = 'info') {
  const target = gmTargetFromDirection(point, ev);
  if (!target) return;

  const vectorColor = color || vectorColorForKind(kind);
  const points = curvedVectorPoints(point, target, { uav: 0.20, cruise: -0.16, unknown_fast: -0.16, ballistic: 0.12, kab: -0.10 }[kind] || 0.14, 30);

  if (points.length < 2) return;

  const line = L.polyline(points.map(p => [p.lat, p.lon]), {
    color: vectorColor,
    weight: vectorWeightForKind(kind),
    opacity: vectorOpacityForKind(kind),
    pane: 'guaranteedLinePane',
    lineCap: 'round',
    lineJoin: 'round'
  }).addTo(map);

  guaranteedThreatLayers.push(line);

  const mid = pointAtFraction(points, 0.56);
  if (mid) gmArrowHead(mid.prev, mid.point, vectorColor);
  gmArrowHead(points[points.length - 2], points[points.length - 1], vectorColor);
}

function gmDrawGuaranteedThreats(events) {
  gmClear();

  const now = Date.now();
  const sorted = [...(events || [])].sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
  const tracks = [];
  const impactItems = [];
  const clearRegions = new Set();

  sorted.forEach(ev => {
    const t = ev.timestamp ? new Date(ev.timestamp).getTime() : now;
    if (Number.isNaN(t)) return;
    if (ev.direction?.loop && Array.isArray(ev.direction?.patrol_route)) return;

    const kind = gmKind(ev);
    if (!kind) return;

    const points = gmPointList(ev);
    if (!points.length) return;

    if (kind === 'clear') {
      if (!shouldProcessClearByTtl(t, now)) return;
      points.forEach(p => clearRegions.add(p.region));
      return;
    }

    if (kind === 'explosion' || kind === 'ppo') {
      if ((kind === 'explosion' || kind === 'ppo') && shouldProcessClearByTtl(t, now)) {
        points.forEach(p => clearRegions.add(p.region));
      }

      if (isExpiredByTtl(t, kind, now)) return;
      impactItems.push({ ev, kind, points });
      return;
    }

    if (isExpiredByTtl(t, kind, now)) return;

    const count = gmCount(ev, kind);
    points.forEach(point => {
      for (let i = 1; i <= count; i += 1) {
        let track = null;
        let bestScore = -999;

        tracks.forEach(candidate => {
          if (candidate.kind !== kind || candidate.index !== i || !candidate.last || clearRegions.has(candidate.last.region)) return;

          const ageMin = (new Date(ev.timestamp || Date.now()).getTime() - (candidate.lastTime || Date.now())) / 60000;
          if (ageMin > 30) return;

          let score = distanceScore(point, candidate.last);

          if (candidate.last.region === point.region) score += 30;
          if (candidate.last.name === point.name) score += 35;

          const dir = ev.direction || {};
          const prevDir = candidate.ev?.direction || {};

          if (dir.from_region && candidate.last.region === dir.from_region) score += 28;
          if (dir.from_location && candidate.last.name === dir.from_location.name) score += 32;

          // Якщо це оновлення тієї ж цілі з новим напрямком, достатньо збігу типу/індексу
          // і близькості у часі; вектор просто заміниться на новий.
          if (prevDir.from_region && dir.from_region && prevDir.from_region === dir.from_region) score += 30;
          if (prevDir.from_location?.name && dir.from_location?.name && prevDir.from_location.name === dir.from_location.name) score += 35;

          if (score > bestScore) {
            bestScore = score;
            track = candidate;
          }
        });

        if (track && bestScore < 14) track = null;
        if (!track) {
          track = { kind, index: i, total: count, history: [], last: null, ev, lastTime: ev.timestamp ? new Date(ev.timestamp).getTime() : Date.now() };
          tracks.push(track);
        }

        const off = gmOffset(i, count);
        const pt = { ...point, lat: point.lat + off[0], lon: point.lon + off[1] };
        if (!track.last || track.last.name !== pt.name || track.last.region !== pt.region) {
          track.history.push(pt);
          if (track.history.length > 8) track.history = track.history.slice(-8);
        }
        track.last = pt;
        track.ev = ev;
        track.lastTime = ev.timestamp ? new Date(ev.timestamp).getTime() : Date.now();
        track.total = Math.max(track.total, count);
      }
    });
  });

  tracks
    .filter(track => track.last && !clearRegions.has(track.last.region) && !isExpiredByTtl(track.lastTime, track.kind, now))
    .forEach(track => {
      const rendered = gmDrawMarker(track.last, track.kind, track.ev, track.index, track.total);
      const vectorColor = vectorColorForKind(track.kind);
      gmDrawLine(track.history, vectorColor, track.kind);
      gmDrawPredictedArrow(rendered, track.ev, vectorColor, track.kind);
    });

  impactItems.forEach(item => {
    item.points.forEach(point => gmDrawMarker(point, item.kind, item.ev));
  });

  console.log('Guaranteed markers:', guaranteedThreatLayers.length);
}

async function gmPollStateOnce() {
  try {
    const response = await fetch('/api/state?_=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();

    if (data.centers) centers = data.centers;
    if (data.state) updateMap(data.state);
    if (data.events) renderEvents(data.events || []);
  } catch (e) {
    console.warn('Polling state failed:', e);
  }
}

function gmStartPolling() {
  if (guaranteedPollingStarted) return;
  guaranteedPollingStarted = true;
  setInterval(gmPollStateOnce, 3500);
}

function renderEvents(events) {
  const container = document.getElementById('events');
  currentEvents = events || [];
  container.innerHTML = '';
  const list = currentEvents;
  const statsBlock = statsHtml(currentStats);

  if (list.length === 0) {
    container.innerHTML = `${statsBlock}<div class="muted">${escapeHtml(t('noEvents'))}</div>`;
    try { updateThreatMapMarkers([]); } catch (e) {}
    try { gmDrawGuaranteedThreats([]); } catch (e) { console.error('Guaranteed vectors clear failed:', e); }
    updateKyivDistrictLayers();
    return;
  }

  if (statsBlock) {
    container.insertAdjacentHTML('beforeend', statsBlock);
  }

  list.slice(0, 60).forEach(ev => {
    const div = document.createElement('div');
    div.className = `event ${ev.level || 'info'}`;
    const regions = (ev.regions || []).join(', ') || t('regionUnknown');
    div.innerHTML = `
      <div class="event-title">${threatBadge(ev.category)}<span>${escapeHtml(translateCategory(ev.category || t('eventDefault')))}</span></div>
      <div class="event-time">${ukrainianTime(ev.timestamp)}</div>
      <div class="muted"><b>${escapeHtml(t('regions'))}:</b> ${escapeHtml(regions)}</div>
      ${alertMetaHtml(ev)}
      ${directionHtml(ev)}
      <div class="event-text">${escapeHtml(ev.text || '')}</div>
    `;
    container.appendChild(div);
  });

  try { updateThreatMapMarkers(list); } catch (e) { console.error('Main markers failed:', e); }
  // Резервний гарантований шар був другим джерелом статичних копій
  // ракет/БПЛА у стартовій точці. Використовуємо його лише без анімованого шару.
  if (!window.safeEventMarkerOverlayPoll) {
    try { gmDrawGuaranteedThreats(list); } catch (e) { console.error('Guaranteed vectors failed:', e); }
  } else {
    try { gmClear(); } catch (e) {}
  }
  updateKyivDistrictLayers();
}

async function loadInitial() {
  const response = await fetch('/api/state');
  const data = await response.json();
  centers = data.centers || {};
  currentState = data.state || {};
  currentStats = data.stats || null;
  try {
    await loadRaionBaseMap();
  } catch (e) {
    console.warn('Raion map failed, fallback to oblast map:', e);
    await loadPolygons();
  }
  updateMap(currentState);
  renderEvents(data.events || []);
}

function setConnectionState(stateKey) {
  const status = document.getElementById('connection');
  if (!status) return;
  status.dataset.state = stateKey;
  status.textContent = t(stateKey);
}

function connectWs() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${protocol}://${location.host}/ws`);

  ws.onopen = () => { setConnectionState('online'); };
  ws.onclose = () => {
    setConnectionState('reconnecting');
    setTimeout(connectWs, 2000);
  };
  ws.onerror = () => { setConnectionState('wsError'); };
  ws.onmessage = (message) => {
    const payload = JSON.parse(message.data);
    if (payload.centers) centers = payload.centers;
    if (payload.stats) currentStats = payload.stats;
    if (payload.state) updateMap(payload.state);
    if (payload.events) renderEvents(payload.events);
  };
}

setupControls();

setInterval(() => updateThreatMapMarkers(currentEvents), 7000);

function refreshAlertDurations() {
  try {
    if (currentState) updateMap(currentState);
    if (currentEvents) renderEvents(currentEvents);
  } catch (e) {}
}
setInterval(refreshAlertDurations, 60000);
loadInitial().then(() => { gmStartPolling(); connectWs(); }).catch(error => {
  console.error('Initial loading error:', error);
  setConnectionState('wsError');
});
