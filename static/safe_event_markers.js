// v104 safe overlay markers.
// Малює знаки по останніх подіях з /api/state, включно з ППО, Вибухами та Пусками.
// На карті показує тільки сам знак без постійного текстового підпису.

(function () {
  const ICONS = {
    uav: '/static/icons/threat_uav.png',
    recon_uav: '/static/icons/threat_recon_uav.png',
    cruise: '/static/icons/threat_cruise_v2.png',
    ballistic: '/static/icons/threat_ballistic.png',
    unknown_fast: '/static/icons/threat_unknown_fast.png',
    oreshnik: '/static/icons/threat_oreshnik_v2.png',
    kab: '/static/icons/threat_kab_v2.png',
    air: '/static/icons/threat_air_v2.png',
    air_mig31k: '/static/icons/threat_air_mig31k.png',
    air_su34_35: '/static/icons/threat_air_su34_35.png',
    air_tu95ms: '/static/icons/threat_air_tu95ms.png',
    air_tu22m3: '/static/icons/threat_air_tu22m3.png',
    launch: '/static/icons/threat_launch_crossed.svg',
    ppo: '/static/icons/threat_ppo_system.svg',
    explosion: '/static/icons/threat_explosion_v2.png',
    ship: '/static/icons/threat_ship_v2.png'
  };

  let layer = null;
  let centers = {};
  let animatedMarkers = [];
  let animationFrameId = null;
  let launchBoundaryLayer = null;

  const AIR_KINDS = ['air_mig31k', 'air_su34_35', 'air_tu95ms', 'air_tu22m3', 'air'];
  const VECTOR_KINDS = new Set(['uav', 'recon_uav', 'cruise', 'ballistic', 'unknown_fast', 'oreshnik', 'kab', ...AIR_KINDS, 'launch']);
  const SHOW_TRACKER_GUIDES = false;
  const TERMINAL_EXPLOSION_KINDS = new Set(['cruise', 'ballistic', 'unknown_fast', 'oreshnik', 'kab']);
  const TERMINAL_EXPLOSION_TTL_MS = 5 * 60 * 1000;
  let terminalExplosionKeys = new Set();


  function vectorColor(kind) {
    return {
      uav: '#fef08a',
      recon_uav: '#a5f3fc',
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
      launch: '#bef264',
      ppo: '#93c5fd',
      explosion: '#fdba74',
      ship: '#5eead4'
    }[kind] || '#cbd5e1';
  }

  function esc(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function txt(value) {
    return String(value || '').toLowerCase().replace(/ё/g, 'е');
  }

  function fullText(ev) {
    return [
      ev.category,
      ev.text,
      ev.message,
      ev.alert_type,
      ev.type,
      Array.isArray(ev.keywords) ? ev.keywords.join(' ') : ''
    ].map(txt).join(' ');
  }

  function isReconUavText(value) {
    const text = txt(value);
    const knownType = [
      'орлан-10', 'орлан 10', 'орлан-30', 'орлан 30', 'supercam', 'суперкам',
      'eleron', 'елерон', 'гранат-4', 'гранат 4', 'оріон', 'орион',
      'іноходєц', 'иноходец', 'форпост-р', 'форпост р'
    ].some(word => text.includes(word));
    const reconDescription = [
      'розвідуваль', 'дрон-розвід', 'бпла-розвід', 'бпл-розвід',
      'коригувальник', 'корректировщик', 'навідник', 'наводчик'
    ].some(word => text.includes(word));
    const hasUav = ['бпла', 'бпл', 'дрон', 'безпілот'].some(word => text.includes(word));
    return knownType || (reconDescription && hasUav);
  }



  function isUnknownFastText(value) {
    const text = txt(value);
    const hasKnown = [
      'бпла', 'бпл', 'шахед', 'shahed', 'дрон', 'geran', 'герань', 'молнія', 'молния',
      'крилат', 'калібр', 'калибр', 'х-101', 'х101', 'х-555', 'х555', 'х-59', 'х59', 'х-22', 'х22',
      'баліст', 'балист', 'іскандер', 'искандер', 'кинджал', 'кінжал', 'х-47', 'x-47',
      'орешник', 'орєшнік', 'орешнік', 'каб', 'авіабомб', 'авиабомб', 'фаб', 'умпк',
      'ппо', 'вибух', 'приліт', 'прильот', 'кораб', 'ракетонос', 'міг', 'миг', 'ту-95', 'ту-160'
    ].some(word => text.includes(word));
    if (hasKnown) return false;
    return /(?:^|\s)ракет[аиуы]?\s+(?:на|повз|через|у\s+бік|в\s+бік)\b/i.test(text) ||
      /(?:^|\s)ціль\s+(?:курсом\s+на|на|повз|через|у\s+бік|в\s+бік)\b/i.test(text) ||
      /швидкісн[а-яіїєґ']*\s+ціл[ьяі]\b/i.test(text) ||
      /(?:^|\s)ціл[ьяі]\s+курс(?:ом)?\b/i.test(text) ||
      /(?:^|\s)курс\s+(?:північн|південн|західн|східн)/i.test(text);
  }

  function detectAircraftKind(value) {
    const text = txt(value);
    if (['міг-31к','миг-31к','mig-31k','міг 31к','миг 31к','mig 31k'].some(word => text.includes(word))) return 'air_mig31k';
    if (['су-34','su-34','су34','su34','су-35','su-35','су35','su35'].some(word => text.includes(word))) return 'air_su34_35';
    if (['ту-95мс','tu-95ms','ту95мс','tu95ms','ту-95','tu-95','ту95','tu95'].some(word => text.includes(word))) return 'air_tu95ms';
    if (['ту-22м3','tu-22m3','ту22м3','tu22m3','ту-22','tu-22','ту22','tu22'].some(word => text.includes(word))) return 'air_tu22m3';
    return null;
  }

  function kindFromEvent(ev) {
    const category = txt(ev.category);
    const joined = fullText(ev);

    if (category.includes('вибух') || category.includes('прильот')) return 'explosion';
    if (category.includes('ппо')) return 'ppo';
    if (category.includes('кораб') || category.includes('ракетонос')) return 'ship';
    if (category.includes('розвідуваль') || category.includes('коригуваль')) return 'recon_uav';
    if (category.includes('бпла') || category.includes('shahed')) return 'uav';
    if (category.includes('орешник') || category.includes('орєшнік') || category.includes('орешнік')) return 'oreshnik';
    if (category.includes('баліст')) return 'ballistic';
    if (category.includes('невизнач') || category.includes('швидкіс')) return 'unknown_fast';
    if (category.includes('каб') || category.includes('авіабомб')) return 'kab';
    if (category.includes('крилат')) return 'cruise';
    const aircraftFromCategory = detectAircraftKind(category);
    if (aircraftFromCategory) return aircraftFromCategory;
    if (category.includes('авіа') || category.includes('носії')) return 'air';
    if (category.includes('пуск') || category.includes('імітац')) return 'launch';

    if (isReconUavText(joined)) return 'recon_uav';

    // Спочатку службові типи, бо вони часто мають "ІНФО" в badge.
    const seaAirLaunch = (
      joined.includes('мор') ||
      joined.includes('акватор') ||
      joined.includes('кораб') ||
      joined.includes('корабл') ||
      joined.includes('ракетонос')
    ) && (
      joined.includes('пуск') ||
      joined.includes('запуск') ||
      joined.includes('старт') ||
      joined.includes('бпл') ||
      joined.includes('бпла') ||
      joined.includes('шахед') ||
      joined.includes('shahed') ||
      joined.includes('дрон') ||
      joined.includes('калібр') ||
      joined.includes('калибр') ||
      joined.includes('крилат') ||
      joined.includes('ракета') ||
      joined.includes('ракети')
    );

    if (seaAirLaunch) {
      if (joined.includes('бпл') || joined.includes('бпла') || joined.includes('шахед') || joined.includes('shahed') || joined.includes('дрон')) return 'uav';
      if (joined.includes('баліст') || joined.includes('балист') || joined.includes('іскандер') || joined.includes('искандер') || joined.includes('кинджал') || joined.includes('кінжал')) return 'ballistic';
      if (joined.includes('калібр') || joined.includes('калибр') || joined.includes('крилат') || joined.includes('х-101') || joined.includes('х101') || joined.includes('х-555') || joined.includes('х555') || joined.includes('х-59') || joined.includes('х59')) return 'cruise';
      return 'launch';
    }

    if (
      category.includes('ппо') ||
      joined.includes('робота ппо') ||
      joined.includes('працює ппо') ||
      joined.includes('відпрацювала ппо') ||
      joined.includes('ппо') ||
      joined.includes('збиття') ||
      joined.includes('збито')
    ) return 'ppo';

    if (
      category.includes('вибух') ||
      category.includes('прильот') ||
      joined.includes('вибух') ||
      joined.includes('вибухи') ||
      joined.includes('приліт') ||
      joined.includes('прильот') ||
      joined.includes('детонац') ||
      joined.includes('гримнуло')
    ) return 'explosion';

    if (
      joined.includes('кораб') ||
      joined.includes('корабл') ||
      joined.includes('ракетонос') ||
      joined.includes('ракетоносій') ||
      joined.includes('ракетоносії') ||
      joined.includes('носій калібр') ||
      joined.includes('носії калібр') ||
      joined.includes('калібрів з моря') ||
      joined.includes('калібри з моря') ||
      joined.includes('фрегат') ||
      joined.includes('корвет') ||
      joined.includes('катер') ||
      joined.includes('флот') ||
      joined.includes('вмс') ||
      joined.includes('вмф')
    ) return 'ship';

    if (joined.includes('орешник') || joined.includes('орєшнік') || joined.includes('орешнік')) return 'oreshnik';
    if (joined.includes('каб') || joined.includes('авіабомб') || joined.includes('авиабомб') || joined.includes('фаб') || joined.includes('умпк')) return 'kab';
    const aircraftFromText = detectAircraftKind(joined);
    if (aircraftFromText) return aircraftFromText;
    if (joined.includes('авіація') || joined.includes('авиация') || joined.includes('носії') || joined.includes('носій') || joined.includes('ту-160') || joined.includes('літак')) return 'air';
    if (joined.includes('баліст') || joined.includes('балист') || joined.includes('іскандер') || joined.includes('искандер') || joined.includes('кинджал') || joined.includes('кінжал')) return 'ballistic';
    if (joined.includes('бпл') || joined.includes('бпла') || joined.includes('шахед') || joined.includes('shahed') || joined.includes('дрон') || joined.includes('geran') || joined.includes('герань') || joined.includes('молнія') || joined.includes('молния') || joined.includes('лансет') || joined.includes('ланцет') || joined.includes('гербера') || joined.includes('італмас') || joined.includes('италмас') || joined.includes('орлан') || joined.includes('supercam') || joined.includes('eleron') || joined.includes('елерон') || joined.includes('гранат-4') || joined.includes('оріон') || joined.includes('орион') || joined.includes('форпост-р')) return 'uav';
    if (joined.includes('крилат') || joined.includes('калібр') || joined.includes('калибр') || joined.includes('х-101') || joined.includes('х101') || joined.includes('х-555') || joined.includes('х555') || joined.includes('х-59') || joined.includes('х59')) return 'cruise';
    if (isUnknownFastText(joined)) return 'unknown_fast';

    if (
      category.includes('пуск') ||
      category.includes('імітац') ||
      joined.includes('пуск') ||
      joined.includes('пуски') ||
      joined.includes('імітац') ||
      joined.includes('имитац') ||
      joined.includes('старт')
    ) return 'launch';

    return null;
  }

  function label(kind) {
    return {
      uav: 'БПЛ',
      recon_uav: 'Розвідувальний БПЛА',
      cruise: 'Крилата ракета',
      ballistic: 'Балістика',
      unknown_fast: 'Невизначені / швидкісні цілі',
      oreshnik: 'Орешник',
      kab: 'КАБ',
      air: 'Авіація',
      air_mig31k: 'МіГ-31К',
      air_su34_35: 'Су-34 / Су-35',
      air_tu95ms: 'Ту-95МС',
      air_tu22m3: 'Ту-22М3',
      launch: 'Імітація',
      ppo: 'ППО',
      explosion: 'Вибухи',
      ship: 'Корабель'
    }[kind] || 'Подія';
  }

  function shortText(ev) {
    const raw = String(ev.text || ev.message || '').trim().replace(/\s+/g, ' ');
    return raw.length > 110 ? raw.slice(0, 107) + '...' : raw;
  }

  function addPoint(points, seen, name, region, lat, lon) {
    lat = Number(lat);
    lon = Number(lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const key = `${name}|${region}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
    if (seen.has(key)) return;
    seen.add(key);
    points.push({ name: name || region || 'Локація', region: region || name || '', lat, lon });
  }

  function pointFromDirectionLocation(loc) {
    if (!loc) return null;
    const lat = Number(loc.lat);
    const lon = Number(loc.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      name: loc.name || loc.region || 'Локація',
      region: loc.region || loc.name || '',
      lat,
      lon
    };
  }

  function pointFromRegion(region) {
    const c = centers[region];
    if (!Array.isArray(c) || c.length < 2) return null;
    const lat = Number(c[0]);
    const lon = Number(c[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { name: region, region, lat, lon };
  }

  function sourcePointFromDirection(direction) {
    if (!direction) return null;
    return pointFromDirectionLocation(direction.from_location) ||
      pointFromDirectionLocation(direction.from_point) ||
      pointFromRegion(direction.from_region);
  }

  function targetPointFromDirection(direction) {
    if (!direction) return null;
    return pointFromDirectionLocation(direction.to_location) || pointFromRegion(direction.to_region);
  }

  function courseTargetFromSource(source, course) {
    if (!source || !course) return null;
    const offsets = {
      'північний': [0.85, 0],
      'південний': [-0.85, 0],
      'східний': [0, 1.05],
      'західний': [0, -1.05],
      'північно-західний': [0.72, -0.82],
      'північно-східний': [0.72, 0.82],
      'південно-західний': [-0.72, -0.82],
      'південно-східний': [-0.72, 0.82]
    }[course];
    if (!offsets) return null;

    const lat = Number(source.lat) + offsets[0];
    const lon = Number(source.lon) + offsets[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      name: `курс: ${course}`,
      region: source.region || '',
      lat,
      lon
    };
  }

  function pointKey(point, kind) {
    if (!point) return '';
    return [
      kind || 'any',
      point.name || '',
      point.region || '',
      Number(point.lat).toFixed(3),
      Number(point.lon).toFixed(3)
    ].join('|');
  }

  function samePoint(a, b) {
    if (!a || !b) return false;
    return Math.abs(Number(a.lat) - Number(b.lat)) < 0.003 &&
      Math.abs(Number(a.lon) - Number(b.lon)) < 0.003;
  }

  function pointDistance(a, b) {
    if (!a || !b) return 999;
    const dLat = Number(a.lat) - Number(b.lat);
    const dLon = Number(a.lon) - Number(b.lon);
    return Math.sqrt(dLat * dLat + dLon * dLon);
  }

  function isCourseUpdate(ev) {
    const text = fullText(ev);
    return text.includes('змінив курс') ||
      text.includes('змінили курс') ||
      text.includes('змінює курс') ||
      text.includes('змінюють курс') ||
      text.includes('зміна курсу') ||
      text.includes('курс на') ||
      text.includes('курсом на') ||
      text.includes('далі на') ||
      text.includes('далі курсом') ||
      text.includes('далі в напрямку') ||
      text.includes('дальше на') ||
      text.includes('потім на');
  }

  function isSplitEvent(ev) {
    const text = fullText(ev);
    return text.includes('розділив') ||
      text.includes('розділили') ||
      text.includes('розділил') ||
      text.includes('розділя') ||
      text.includes('розійш') ||
      text.includes('поділив') ||
      text.includes('поділили') ||
      text.includes('поділил') ||
      text.includes('поділ') ||
      text.includes('частина') ||
      text.includes('частково') ||
      text.includes('одна група') ||
      text.includes('інша група') ||
      text.includes('друга група') ||
      text.includes('ще група') ||
      text.includes('окрема група') ||
      text.includes('2 групи') ||
      text.includes('дві групи') ||
      text.includes('двома групами');
  }

  function threatNumber(ev, kind) {
    const text = fullText(ev);
    let patterns = [];

    if (kind === 'uav' || kind === 'recon_uav') {
      patterns = [
        /(\d{1,2})\s*(?:х|x)?\s*(?:реактивн[а-яіїєґ]*\s+)?(?:бпла|бпл|шахед|шахеди|shahed|дрон|дрони|молнія|молнії|молния|молнии|герань|герані|лансет|лансети|ланцет|ланцети|гербера|гербери|італмас|италмас|орлан(?:-10|-30|\s10|\s30)?|supercam|eleron|елерон|гранат-4|гранат\s4|оріон|орион|форпост-р|форпост\sр)/i,
        /(?:бпла|бпл|шахед|шахеди|shahed|дрон|дрони|молнія|молнії|молния|молнии|герань|герані|лансет|лансети|ланцет|ланцети|гербера|гербери|італмас|италмас|орлан(?:-10|-30|\s10|\s30)?|supercam|eleron|елерон|гранат-4|гранат\s4|оріон|орион|форпост-р|форпост\sр)\s*[-–—:]?\s*(\d{1,2})/i
      ];
    } else if (kind === 'cruise' || kind === 'unknown_fast') {
      patterns = [
        /(\d{1,2})\s*(?:х|x)?\s*(?:крилат|ракет|кр|калібр|x-101|х-101|x-555|х-555|x-59|х-59)/i,
        /(?:крилат|ракет|кр|калібр|x-101|х-101|x-555|х-555|x-59|х-59)\s*[-–—:]?\s*(\d{1,2})/i
      ];
    }

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const count = parseInt(match[1], 10);
        if (Number.isFinite(count) && count > 0) return count;
      }
    }

    return null;
  }

  function eventTime(ev) {
    const raw = ev.timestamp || ev.updated_at || ev.started_at;
    const t = raw ? new Date(raw).getTime() : Date.now();
    return Number.isNaN(t) ? Date.now() : t;
  }

  function directionAngle(source, target) {
    if (!source || !target || samePoint(source, target)) return null;
    const dLat = Number(target.lat) - Number(source.lat);
    const dLon = Number(target.lon) - Number(source.lon);
    if (!Number.isFinite(dLat) || !Number.isFinite(dLon)) return null;
    return Math.atan2(dLon, dLat) * 180 / Math.PI;
  }

  function iconHeading(kind, angle) {
    if (!Number.isFinite(angle)) return null;
    const correction = {
      cruise: 0,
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

  function directionArrowLatLng(latlng, angle) {
    if (!latlng || !Number.isFinite(angle)) return;
    const rad = angle * Math.PI / 180;
    const arrowLat = Number(latlng[0]) + Math.cos(rad) * 0.042;
    const arrowLon = Number(latlng[1]) + Math.sin(rad) * 0.042;
    if (!Number.isFinite(arrowLat) || !Number.isFinite(arrowLon)) return;
    return [arrowLat, arrowLon];
  }

  function addDirectionArrowNear(latlng, angle, color, kind) {
    if (!SHOW_TRACKER_GUIDES) return null;
    const arrowLatLng = directionArrowLatLng(latlng, angle);
    if (!arrowLatLng) return null;
    const size = kind === 'uav' ? 19 : 18;
    const html = `<div style="transform:rotate(${angle}deg); width:${size}px; height:${size}px;">
      <svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">
        <path d="M10 1.5 L18.5 18.5 L10 14.1 L1.5 18.5 Z"
              fill="${color}"
              stroke="rgba(3,7,18,.86)"
              stroke-width="1.1"/>
      </svg>
    </div>`;
    const icon = L.divIcon({
      className: 'safe-event-direction-arrow',
      html,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });
    return L.marker(arrowLatLng, {
      icon,
      interactive: false,
      zIndexOffset: 11000
    }).addTo(layer);
  }

  function movementDuration(kind) {
    return {
      uav: 9 * 60 * 1000,
      recon_uav: 9 * 60 * 1000,
      cruise: 90 * 1000,
      unknown_fast: 90 * 1000,
      ballistic: 90 * 1000,
      oreshnik: 2 * 60 * 1000,
      kab: 3 * 60 * 1000,
      air: 7 * 60 * 1000,
      launch: 35 * 1000
    }[kind] || 4 * 60 * 1000;
  }

  function movementProgress(movement) {
    if (!movement) return 1;
    const duration = Math.max(1000, Number(movement.duration) || 1);
    const elapsed = Math.max(0, Date.now() - (Number(movement.time) || Date.now()));
    if (movement.loop) return (elapsed % duration) / duration;
    const lead = movement.aircraftLaunchBoundary ? 0 : (movement.kind === 'launch' ? 0.12 : 0.05);
    return Math.max(0, Math.min(1, elapsed / duration + lead));
  }

  function movementArrivalTime(movement) {
    if (!movement) return Date.now();
    const started = Number(movement.time) || Date.now();
    const duration = Math.max(1000, Number(movement.duration) || 1000);
    return started + duration;
  }

  function shouldShowTerminalExplosion(kind, movement, ev = null) {
    if (!TERMINAL_EXPLOSION_KINDS.has(kind)) return false;
    if (!movement || movement.loop || movement.aircraftLaunchBoundary) return false;
    if (movementProgress(movement) < 1) return false;

    const arrival = movementArrivalTime(movement);
    const age = Date.now() - arrival;
    if (age < 0) return false;
    if (age > TERMINAL_EXPLOSION_TTL_MS) return false;

    // Якщо окремим повідомленням уже прийшов відбій/збиття/не фіксується,
    // вибух примусово не малюємо.
    if (isTargetClearEvent(ev)) return false;
    return true;
  }

  function eventTerminalArrivalTime(ev) {
    const direction = ev?.direction || {};
    if (direction.aircraft_launch_boundary || direction.aircraftLaunchBoundary) return null;

    const durationMs = Number(direction.duration_ms || direction.durationMs || 0);
    const eta = Number(direction.eta_minutes || direction.etaMinutes || 0);
    const duration = Number.isFinite(durationMs) && durationMs >= 1000
      ? durationMs
      : (Number.isFinite(eta) && eta > 0 ? eta * 60 * 1000 : 0);

    if (!Number.isFinite(duration) || duration < 1000) return null;
    return eventTime(ev) + duration;
  }

  function shouldShowTerminalExplosionForEvent(kind, ev) {
    if (!TERMINAL_EXPLOSION_KINDS.has(kind)) return false;
    if (isTargetClearEvent(ev)) return false;

    const arrival = eventTerminalArrivalTime(ev);
    if (!arrival) return false;

    const age = Date.now() - arrival;
    if (age < 0) return false;
    if (age > TERMINAL_EXPLOSION_TTL_MS) return false;

    return Boolean(
      ev?.direction?.missile_eta ||
      ev?.direction?.missileEta ||
      ev?.direction?.eta_minutes ||
      ev?.direction?.etaMinutes ||
      ev?.direction?.duration_ms ||
      ev?.direction?.durationMs
    );
  }

  function terminalExplosionPointFromEvent(ev, fallbackPoints = []) {
    const direction = ev?.direction || {};
    const target = targetPointFromDirection(direction);
    if (target) return target;

    const validPoints = Array.isArray(fallbackPoints) ? fallbackPoints : [];
    const last = validPoints.length ? validPoints[validPoints.length - 1] : null;
    if (last && Number.isFinite(Number(last.lat)) && Number.isFinite(Number(last.lon))) return last;

    return null;
  }

  function terminalExplosionPoint(movement, fallback = null) {
    const route = Array.isArray(movement?.route) ? movement.route : [];
    const raw = route.length ? route[route.length - 1] : (movement?.end || fallback);
    if (!raw) return fallback;
    const lat = Number(raw.lat);
    const lon = Number(raw.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return fallback;
    return {
      name: raw.name || fallback?.name || raw.region || 'точка завершення',
      region: raw.region || fallback?.region || raw.name || '',
      lat,
      lon
    };
  }

  function terminalExplosionEvent(ev, originalKind) {
    return {
      ...(ev || {}),
      category: 'Вибухи / прильоти',
      text: `Ймовірне прибуття цілі${ev?.text ? ': ' + ev.text : ''}`,
      terminal_original_kind: originalKind
    };
  }

  function addTerminalExplosion(point, ev, originalKind, rawKey = '') {
    if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lon))) return null;
    const key = rawKey || `${originalKind}|${eventTime(ev)}|${point.name}|${Number(point.lat).toFixed(4)}|${Number(point.lon).toFixed(4)}`;
    if (terminalExplosionKeys.has(key)) return null;
    terminalExplosionKeys.add(key);

    const latlng = offsetPoint(point, 0, 'explosion');
    const explosionEv = terminalExplosionEvent(ev, originalKind);
    const icon = L.divIcon({
      className: 'safe-event-threat-icon',
      html: markerHtml('explosion', null, explosionEv),
      iconSize: [36, 36],
      iconAnchor: [18, 18]
    });

    const marker = L.marker(latlng, {
      icon,
      interactive: true,
      zIndexOffset: 15000,
      title: `Вибух / завершення цілі: ${point.name || point.region || ''}`
    }).addTo(layer);

    marker.bindTooltip(tooltipHtml('explosion', point, explosionEv), {
      direction: 'top',
      offset: [0, -24],
      opacity: 0.98,
      sticky: true,
      className: 'safe-threat-tooltip'
    });

    marker.bindPopup(
      `<b>${esc(label('explosion'))}</b><br>${esc(point.name || '')}<br>${esc(point.region || '')}<br>${esc(shortText(explosionEv))}`
    );

    return marker;
  }


  function movementState(movement, fallback) {
    const route = Array.isArray(movement?.route) ? movement.route : [];
    if (route.length >= 2) {
      const progress = movementProgress(movement);
      const scaled = progress * (route.length - 1);
      const index = Math.min(route.length - 2, Math.floor(scaled));
      const local = scaled - index;
      const start = route[index];
      const end = route[index + 1];
      return {
        point: {
          name: fallback?.name || start.name || 'Авіація над морем',
          region: fallback?.region || start.region || 'Чорне море',
          lat: Number(start.lat) + (Number(end.lat) - Number(start.lat)) * local,
          lon: Number(start.lon) + (Number(end.lon) - Number(start.lon)) * local
        },
        angle: directionAngle(start, end)
      };
    }

    const point = movingPoint(movement, fallback);
    return { point, angle: movement?.angle };
  }

  function movingPoint(movement, fallback) {
    if (!movement || !movement.start || !movement.end) return fallback;
    const progress = movementProgress(movement);
    const lat = Number(movement.start.lat) + (Number(movement.end.lat) - Number(movement.start.lat)) * progress;
    const lon = Number(movement.start.lon) + (Number(movement.end.lon) - Number(movement.start.lon)) * progress;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return fallback;
    return {
      name: fallback?.name || movement.end.name || movement.start.name || 'Локація',
      region: fallback?.region || movement.end.region || movement.start.region || '',
      lat,
      lon
    };
  }

  function movementDurationFromDirection(kind, direction) {
    const durationMs = Number(direction?.duration_ms || direction?.durationMs || 0);
    if (Number.isFinite(durationMs) && durationMs >= 1000) return durationMs;
    const eta = Number(direction?.eta_minutes || direction?.etaMinutes || 0);
    if (Number.isFinite(eta) && eta > 0) return eta * 60 * 1000;
    return movementDuration(kind);
  }

  function routeFromDirection(direction) {
    const route = Array.isArray(direction?.route) ? direction.route : [];
    return route.filter(point => Number.isFinite(Number(point?.lat)) && Number.isFinite(Number(point?.lon)));
  }

  function addVector(start, end, kind, index, directionAngles = null, movements = null, time = Date.now(), direction = null) {
    if (!start || !end || samePoint(start, end)) return;
    const route = routeFromDirection(direction);
    const routeStart = route.length >= 2 ? route[0] : start;
    const routeEnd = route.length >= 2 ? route[route.length - 1] : end;
    const angle = directionAngle(routeStart, routeEnd);
    if (directionAngles && Number.isFinite(angle)) {
      directionAngles.set(pointKey(start, kind), angle);
      directionAngles.set(pointKey(end, kind), angle);
    }
    if (movements && Number.isFinite(angle)) {
      const movement = {
        start: routeStart,
        end: routeEnd,
        route: route.length >= 2 ? route : null,
        angle,
        kind,
        time,
        duration: movementDurationFromDirection(kind, direction),
        aircraftLaunchBoundary: isAircraftBoundaryDirection(direction)
      };
      movements.set(pointKey(start, kind), movement);
      movements.set(pointKey(end, kind), movement);
      return movement;
    }
    return null;
  }

  function pointsFromEvent(ev) {
    const points = [];
    const seen = new Set();

    const dir = ev.direction || null;
    if (dir && dir.from_location) {
      addPoint(points, seen, dir.from_location.name, dir.from_location.region || dir.from_region, dir.from_location.lat, dir.from_location.lon);
    }

    if (dir && !points.length && dir.from_region) {
      const fromRegionPoint = pointFromRegion(dir.from_region);
      if (fromRegionPoint) {
        addPoint(points, seen, fromRegionPoint.name, fromRegionPoint.region, fromRegionPoint.lat, fromRegionPoint.lon);
      }
    }

    if (dir && !points.length && dir.to_location) {
      addPoint(points, seen, dir.to_location.name, dir.to_location.region || dir.to_region, dir.to_location.lat, dir.to_location.lon);
    }

    if (dir && !points.length && dir.to_region) {
      const toRegionPoint = pointFromRegion(dir.to_region);
      if (toRegionPoint) {
        addPoint(points, seen, toRegionPoint.name, toRegionPoint.region, toRegionPoint.lat, toRegionPoint.lon);
      }
    }

    if (Array.isArray(ev.locations)) {
      ev.locations.forEach(loc => addPoint(points, seen, loc.name || loc.region, loc.region || loc.name, loc.lat, loc.lon));
    }

    if (points.length) return points;

    const regions = Array.isArray(ev.regions) ? ev.regions : [];
    regions.forEach(region => {
      const c = centers[region];
      if (Array.isArray(c) && c.length >= 2) {
        addPoint(points, seen, region, region, c[0], c[1]);
      }
    });

    return points;
  }

  function isRecent(ev, kind) {
    if (ev?.direction?.aircraft_launch_boundary) return true;
    const raw = ev.timestamp || ev.updated_at || ev.started_at;
    const t = raw ? new Date(raw).getTime() : Date.now();
    if (Number.isNaN(t)) return true;

    const ageMin = (Date.now() - t) / 60000;
    const ttl = {
      uav: 30,
      recon_uav: 30,
      cruise: 30,
      ballistic: 30,
      oreshnik: 30,
      kab: 30,
      air: 30,
      air_mig31k: 30,
      air_su34_35: 30,
      air_tu95ms: 30,
      air_tu22m3: 30,
      launch: 30,
      ppo: 5,
      explosion: 5,
      ship: 180
    }[kind] || 60;

    return ageMin <= ttl;
  }

  function normalizedName(value) {
    return txt(value).trim().toLowerCase();
  }

  function clearKindsFromText(ev) {
    const text = fullText(ev);
    const result = [];
    if (isReconUavText(text)) result.push('recon_uav');
    else if (text.includes('бпла') || text.includes('shahed') || text.includes('шахед') || text.includes('дрон')) result.push('uav');
    if (text.includes('крилат') || text.includes('калібр') || text.includes('х-101') || text.includes('х-555') || text.includes('х-59')) result.push('cruise');
    if (text.includes('ракета') || text.includes('ракети')) result.push('cruise');
    if (text.includes('баліст') || text.includes('іскандер') || text.includes('кинджал')) result.push('ballistic');
    if (text.includes('орешник') || text.includes('орєшнік') || text.includes('орешнік') || text.includes('oreshnik')) result.push('oreshnik');
    if (text.includes('каб') || text.includes('авіабомб')) result.push('kab');
    const aircraftKind = detectAircraftKind(text);
    if (aircraftKind) result.push(aircraftKind);
    else if (text.includes('авіа') || text.includes('літак') || text.includes('носій') || text.includes('носії') || text.includes('ту-160') || text.includes('аеродром') || text.includes('дислокац')) result.push(...AIR_KINDS);
    return result.length ? [...new Set(result)] : [...VECTOR_KINDS];
  }

  function isAirTargetClearText(text) {
    const hasAir = detectAircraftKind(text) || ['авіа', 'літак', 'літаки', 'носій', 'носії', 'ту-160', 'аеродром', 'дислокац'].some(word => text.includes(word));
    const hasClear = [
      'не фіксується',
      'не фіксуються',
      'не фіксують',
      'сіли',
      'сів',
      'посадка',
      'повернулись',
      'повернулися',
      'вернулись',
      'пункти дислокації',
      'загроза від авіації минула',
      'відбій загрози по міг-31к',
      'відбій небезпеки по міг-31к',
      'відбій ракетної небезпеки по міг-31к',
      'відбій загрози по миг-31к',
      'відбій небезпеки по миг-31к',
      'відбій ракетної небезпеки по миг-31к',
      'відбій загрози по mig-31k',
      'відбій небезпеки по mig-31k',
      'відбій ракетної небезпеки по mig-31k'
    ].some(word => text.includes(word));
    return hasAir && hasClear;
  }

  function isClearLikeEvent(ev) {
    const kind = kindFromEvent(ev);
    const text = fullText(ev);
    return kind === 'explosion' ||
      kind === 'ppo' ||
      text.includes('знищено') ||
      text.includes('збито') ||
      text.includes('не фіксується') ||
      text.includes('ціль не фіксується') ||
      isAirTargetClearText(text);
  }

  function eventRegions(ev) {
    const regions = new Set();
    (Array.isArray(ev.regions) ? ev.regions : []).forEach(region => {
      if (region) regions.add(region);
    });
    pointsFromEvent(ev).forEach(point => {
      if (point.region) regions.add(point.region);
    });
    const direction = ev.direction || {};
    if (direction.from_region) regions.add(direction.from_region);
    if (direction.to_region) regions.add(direction.to_region);
    return regions;
  }

  function eventPointNames(ev) {
    const names = new Set();
    pointsFromEvent(ev).forEach(point => {
      const name = normalizedName(point.name);
      if (name) names.add(name);
    });
    const direction = ev.direction || {};
    [direction.from_location, direction.from_point, direction.to_location].forEach(loc => {
      const name = normalizedName(loc?.name || loc?.region);
      if (name) names.add(name);
    });
    return names;
  }

  function clearMatchesAirborne(airEv, clearEv) {
    const airKind = kindFromEvent(airEv);
    if (!VECTOR_KINDS.has(airKind)) return false;
    if (!clearKindsFromText(clearEv).includes(airKind)) return false;

    const clearNames = eventPointNames(clearEv);
    const airNames = eventPointNames(airEv);
    if (clearNames.size && airNames.size) {
      for (const name of clearNames) {
        if (airNames.has(name)) return true;
      }
    }

    const clearPoints = pointsFromEvent(clearEv);
    const target = targetPointFromDirection(airEv.direction || {}) || pointsFromEvent(airEv).slice(-1)[0];
    if (target && clearPoints.some(point => pointDistance(point, target) < 0.55)) return true;

    const clearRegions = eventRegions(clearEv);
    if (clearRegions.size) {
      const airRegions = eventRegions(airEv);
      for (const region of clearRegions) {
        if (airRegions.has(region)) return true;
      }
    }

    return clearKindsFromText(clearEv).includes(airKind) && !clearNames.size && !clearPoints.length && !clearRegions.size;
  }

  function removeClearedAirborneEvents(events) {
    const sorted = [...events].sort((a, b) => eventTime(a) - eventTime(b));
    const cleared = new Set();

    sorted.forEach((ev, idx) => {
      if (!isClearLikeEvent(ev)) return;
      sorted.slice(0, idx).forEach(prev => {
        const prevKey = `${eventTime(prev)}|${kindFromEvent(prev)}|${shortText(prev)}`;
        if (cleared.has(prevKey)) return;
        if (eventTime(ev) < eventTime(prev)) return;
        if (clearMatchesAirborne(prev, ev)) cleared.add(prevKey);
      });
    });

    return events.filter(ev => !cleared.has(`${eventTime(ev)}|${kindFromEvent(ev)}|${shortText(ev)}`));
  }

  function isAircraftBoundaryDirection(direction) {
    if (!direction) return false;
    return Boolean(
      direction.aircraft_launch_boundary ||
      direction.aircraftLaunchBoundary ||
      (Array.isArray(direction.launch_boundaries) && direction.launch_boundaries.length)
    );
  }

  function ensureLaunchBoundaryStyles() {
    if (document.getElementById('safe-launch-boundary-style-fix')) return;
    const style = document.createElement('style');
    style.id = 'safe-launch-boundary-style-fix';
    style.textContent = `
      .safe-event-threat-marker {
        position: relative !important;
        overflow: visible !important;
      }
      .safe-threat-eta-label {
        position: absolute !important;
        left: 50% !important;
        top: 32px !important;
        transform: translateX(-50%) !important;
        z-index: 9999 !important;
        min-width: 34px !important;
        text-align: center !important;
        white-space: nowrap !important;
        background: rgba(15, 23, 42, 0.98) !important;
        color: #ffffff !important;
        border: 1px solid rgba(56, 189, 248, 0.95) !important;
        border-radius: 999px !important;
        padding: 1px 6px !important;
        font-size: 10px !important;
        font-weight: 900 !important;
        line-height: 1.15 !important;
        pointer-events: none !important;
        text-shadow: 0 1px 2px #000 !important;
        box-shadow: 0 2px 8px rgba(0,0,0,0.45), 0 0 8px rgba(56,189,248,0.35) !important;
      }
      .safe-event-threat-marker .safe-threat-eta-label + .safe-threat-eta-label {
        display: none !important;
      }
      .safe-launch-boundary-label {
        display: inline-block !important;
        max-width: 200px !important;
        padding: 3px 8px !important;
        border-radius: 999px !important;
        background: rgba(10, 18, 32, 0.94) !important;
        border: 1px solid rgba(96,165,250,0.82) !important;
        color: #e0faff !important;
        font-size: 10px !important;
        font-weight: 900 !important;
        line-height: 1.08 !important;
        text-align: center !important;
        text-shadow: 0 1px 2px #000 !important;
        white-space: nowrap !important;
        pointer-events: none !important;
        box-shadow: 0 2px 8px rgba(0,0,0,0.45), 0 0 10px rgba(56,189,248,0.30) !important;
      }
      .safe-launch-boundary-label.is-target {
        border-color: rgba(0,229,255,0.98) !important;
        color: #ffffff !important;
        box-shadow: 0 2px 10px rgba(0,0,0,0.50), 0 0 14px rgba(0,229,255,0.45) !important;
      }
      .safe-launch-boundary-icon {
        background: transparent !important;
        border: 0 !important;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureLayer() {
    if (!window.L || typeof map === 'undefined') return false;
    ensureLaunchBoundaryStyles();
    if (!map.getPane('launchBoundaryPane')) {
      map.createPane('launchBoundaryPane');
      map.getPane('launchBoundaryPane').style.zIndex = 630;
      map.getPane('launchBoundaryPane').style.pointerEvents = 'none';
    }
    if (!map.getPane('launchBoundaryLabelPane')) {
      map.createPane('launchBoundaryLabelPane');
      map.getPane('launchBoundaryLabelPane').style.zIndex = 640;
      map.getPane('launchBoundaryLabelPane').style.pointerEvents = 'none';
    }
    if (!layer) layer = L.layerGroup().addTo(map);
    if (!launchBoundaryLayer) launchBoundaryLayer = L.layerGroup().addTo(map);
    return true;
  }

  function etaMinutesLeft(ev, movement = null) {
    const direction = ev?.direction || {};
    const raw = ev.timestamp || ev.updated_at || ev.started_at;
    const start = raw ? new Date(raw).getTime() : Date.now();
    const elapsedMs = Number.isFinite(start) ? Math.max(0, Date.now() - start) : 0;

    // МіГ-31К у циклі: показуємо час до наступного пускового рубежу.
    if (direction.loop && Array.isArray(direction.patrol_segment_minutes) && direction.patrol_segment_minutes.length) {
      const segments = direction.patrol_segment_minutes
        .map(value => Number(value))
        .filter(value => Number.isFinite(value) && value > 0)
        .map(value => value * 60 * 1000);
      const totalMs = segments.reduce((sum, value) => sum + value, 0);
      if (totalMs > 0) {
        let position = elapsedMs % totalMs;
        for (const segmentMs of segments) {
          if (position < segmentMs) {
            return Math.max(0, Math.ceil((segmentMs - position) / 60000));
          }
          position -= segmentMs;
        }
        return Math.max(0, Math.ceil(segments[segments.length - 1] / 60000));
      }
    }

    // Якщо parser передав ETA/duration.
    const durationMs = Number(direction.duration_ms || direction.durationMs || 0);
    if (Number.isFinite(durationMs) && durationMs >= 1000) {
      const leftMs = durationMs - elapsedMs;
      return Math.max(0, Math.ceil(leftMs / 60000));
    }

    const eta = Number(direction.eta_minutes || direction.etaMinutes || 0);
    if (Number.isFinite(eta) && eta > 0) {
      const leftMs = eta * 60 * 1000 - elapsedMs;
      return Math.max(0, Math.ceil(leftMs / 60000));
    }

    // Fallback для всіх цілей, навіть якщо parser не передав ETA,
    // але фронт створив movement.duration.
    if (movement && Number.isFinite(Number(movement.duration)) && Number(movement.duration) >= 1000) {
      const started = Number(movement.time) || start || Date.now();
      const leftMs = Number(movement.duration) - Math.max(0, Date.now() - started);
      return Math.max(0, Math.ceil(leftMs / 60000));
    }

    return null;
  }

  function etaLabel(ev, movement = null) {
    const direction = ev?.direction || {};
    const hasTiming = Boolean(
      isAircraftBoundaryDirection(direction) ||
      direction.missile_eta ||
      direction.missileEta ||
      direction.loop ||
      direction.eta_minutes ||
      direction.etaMinutes ||
      direction.duration_ms ||
      direction.durationMs ||
      (movement && Number.isFinite(Number(movement.duration)) && Number(movement.duration) >= 1000)
    );
    if (!hasTiming) return '';
    const left = etaMinutesLeft(ev, movement);
    if (left === null) return '';
    return `${left} хв`;
  }

  function markerHtml(kind, angle = null, ev = null, movement = null) {
    const displayAngle = iconHeading(kind, angle);
    const rotate = Number.isFinite(displayAngle) ? ` style="transform:rotate(${displayAngle}deg);"` : '';
    const eta = etaLabel(ev, movement);
    const etaHtml = eta ? `<div class="safe-threat-eta-label" data-eta="1">${esc(eta)}</div>` : '';
    return `<div class="safe-event-threat-marker safe-kind-${kind}" data-event-kind="${esc(kind)}"><img src="${ICONS[kind]}" alt="${esc(label(kind))}"${rotate}>${etaHtml}</div>`;
  }

  function tooltipHtml(kind, point, ev) {
    const message = shortText(ev);
    return `
      <div class="safe-threat-tooltip-inner">
        <div class="safe-threat-tooltip-title">${esc(label(kind))}</div>
        <div class="safe-threat-tooltip-place">${esc(point.name || '')}</div>
        ${point.region && point.region !== point.name ? `<div class="safe-threat-tooltip-region">${esc(point.region)}</div>` : ''}
        ${message ? `<div class="safe-threat-tooltip-text">${esc(message)}</div>` : ''}
      </div>
    `;
  }

  function offsetPoint(p, idx, kind = '') {
    const kindShift = {
      ship: [-0.045, -0.055],
      air: [0.045, 0.055],
      air_mig31k: [0.045, 0.055],
      air_su34_35: [0.045, 0.055],
      air_tu95ms: [0.045, 0.055],
      air_tu22m3: [0.045, 0.055],
      recon_uav: [0.025, -0.025]
    }[kind] || [0, 0];
    if (!idx) return [p.lat + kindShift[0], p.lon + kindShift[1]];
    const angle = idx * 1.9;
    const r = 0.035;
    return [p.lat + kindShift[0] + Math.sin(angle) * r, p.lon + kindShift[1] + Math.cos(angle) * r];
  }

  function updateAnimatedMarkers() {
    animationFrameId = null;
    if (!animatedMarkers.length) return;

    let hasActive = false;
    const survivors = [];
    animatedMarkers.forEach(item => {
      if (!item || !item.marker || !item.movement) return;
      const progress = movementProgress(item.movement);
      if (
        !item.movement.loop &&
        !item.movement.aircraftLaunchBoundary &&
        (progress >= 1 || shouldShowTerminalExplosionForEvent(item.kind, item.ev))
      ) {
        if (shouldShowTerminalExplosion(item.kind, item.movement, item.ev)) {
          addTerminalExplosion(
            terminalExplosionPoint(item.movement, item.point),
            item.ev,
            item.kind,
            `anim|${item.kind}|${eventTime(item.ev)}|${shortText(item.ev)}`
          );
        } else if (shouldShowTerminalExplosionForEvent(item.kind, item.ev)) {
          addTerminalExplosion(
            terminalExplosionPointFromEvent(item.ev, [item.point]),
            item.ev,
            item.kind,
            `animeta|${item.kind}|${eventTime(item.ev)}|${shortText(item.ev)}`
          );
        }
        try { layer.removeLayer(item.marker); } catch (e) {}
        if (item.arrowMarker) {
          try { layer.removeLayer(item.arrowMarker); } catch (e) {}
        }
        return;
      }
      survivors.push(item);
      const state = movementState(item.movement, item.point);
      const currentPoint = state.point;
      if (Number.isFinite(state.angle)) item.movement.angle = state.angle;
      const latlng = offsetPoint(currentPoint, item.offsetIndex, item.kind);
      item.marker.setLatLng(latlng);

      const markerImage = item.marker.getElement && item.marker.getElement()?.querySelector('img');
      const displayAngle = iconHeading(item.kind, item.movement.angle);
      if (markerImage && Number.isFinite(displayAngle)) {
        markerImage.style.transform = `rotate(${displayAngle}deg)`;
      }
      const etaEl = item.marker.getElement && item.marker.getElement()?.querySelector('[data-eta="1"]');
      if (etaEl && item.ev) etaEl.textContent = etaLabel(item.ev, item.movement);

      if (item.arrowMarker && Number.isFinite(item.movement.angle)) {
        const arrowLatLng = directionArrowLatLng(latlng, item.movement.angle);
        if (arrowLatLng) item.arrowMarker.setLatLng(arrowLatLng);
        const arrowBody = item.arrowMarker.getElement && item.arrowMarker.getElement()?.querySelector('div[style]');
        if (arrowBody) arrowBody.style.transform = `rotate(${item.movement.angle}deg)`;
      }

      if (item.movement.loop || progress < 1) hasActive = true;
    });
    animatedMarkers = survivors;

    if (hasActive) {
      animationFrameId = window.requestAnimationFrame(updateAnimatedMarkers);
    }
  }

  function startAnimationLoop() {
    if (animationFrameId || !animatedMarkers.length || !window.requestAnimationFrame) return;
    animationFrameId = window.requestAnimationFrame(updateAnimatedMarkers);
  }

  function drawVectors(list, directionAngles, movements) {
    const tracks = {};
    let vectorIndex = 0;

    function trackKeysForEvent(kind, ev, direction, source, target) {
      const regions = Array.isArray(ev.regions) ? ev.regions : [];
      const mainRegion = target?.region || source?.region || direction?.to_region || direction?.from_region || regions[0] || 'global';
      const sourceRegion = source?.region || direction?.from_region || mainRegion;
      return [
        `${kind}|${mainRegion}`,
        `${kind}|${sourceRegion}`,
        `${kind}|global`
      ];
    }

    function uniqueTracks(keys, kind) {
      const result = [];
      const seen = new Set();

      keys.forEach(key => {
        const list = Array.isArray(tracks[key]) ? tracks[key] : [];
        list.forEach(track => {
          if (!track || track.kind !== kind || !track.point) return;
          const id = track.id || `${track.kind}|${track.point.name}|${track.point.lat}|${track.point.lon}|${track.time}`;
          if (seen.has(id)) return;
          seen.add(id);
          result.push(track);
        });
      });

      return result;
    }

    function rememberTrack(kind, keys, point, time, count = null, append = false) {
      if (!point) return;
      const track = {
        id: `${kind}|${point.name || point.region || 'point'}|${Number(point.lat).toFixed(4)}|${Number(point.lon).toFixed(4)}|${time}`,
        point,
        time,
        kind,
        count
      };

      keys.forEach(key => {
        if (append) {
          const list = Array.isArray(tracks[key]) ? tracks[key] : [];
          const filtered = list.filter(item => !samePoint(item.point, point));
          filtered.push(track);
          tracks[key] = filtered.slice(-5);
        } else {
          tracks[key] = [track];
        }
      });
    }

    function previousTrack(kind, keys, target = null, count = null, preferOldest = false) {
      const candidates = uniqueTracks(keys, kind);
      if (!candidates.length) return null;

      if (preferOldest) {
        const sized = count ? candidates.filter(track => !track.count || track.count >= count) : candidates;
        return [...(sized.length ? sized : candidates)].sort((a, b) => (a.time || 0) - (b.time || 0))[0];
      }

      if (target) {
        return [...candidates].sort((a, b) => {
          const aCountBonus = count && a.count === count ? -0.35 : 0;
          const bCountBonus = count && b.count === count ? -0.35 : 0;
          return (pointDistance(a.point, target) + aCountBonus) - (pointDistance(b.point, target) + bCountBonus);
        })[0];
      }

      return [...candidates].sort((a, b) => (b.time || 0) - (a.time || 0))[0];
    }

    function eventMovementKey(kind, ev) {
      return `${kind}|${eventTime(ev)}|${shortText(ev)}`;
    }

    [...list]
      .filter(ev => {
        const kind = kindFromEvent(ev);
        return kind && VECTOR_KINDS.has(kind) && isRecent(ev, kind);
      })
      .sort((a, b) => eventTime(a) - eventTime(b))
      .forEach(ev => {
        const kind = kindFromEvent(ev);
        const direction = ev.direction || null;
        if (!direction) return;

        const count = threatNumber(ev, kind);
        let target = targetPointFromDirection(direction);
        let source = sourcePointFromDirection(direction);
        const keys = trackKeysForEvent(kind, ev, direction, source, target);
        const explicitSplit = isSplitEvent(ev);
        let branchFromSplit = explicitSplit;

        const patrolRoute = Array.isArray(direction.patrol_route)
          ? direction.patrol_route.filter(point => Number.isFinite(Number(point?.lat)) && Number.isFinite(Number(point?.lon)))
          : [];
        if ((kind === 'air' || AIR_KINDS.includes(kind)) && direction.loop && patrolRoute.length >= 2) {
          const movement = {
            start: patrolRoute[0],
            end: patrolRoute[1],
            route: patrolRoute,
            loop: true,
            angle: directionAngle(patrolRoute[0], patrolRoute[1]),
            kind,
            time: eventTime(ev),
            duration: movementDurationFromDirection(kind, direction)
          };
          movements.set(eventMovementKey(kind, ev), movement);
          movements.set(pointKey(patrolRoute[0], kind), movement);
          directionAngles.set(pointKey(patrolRoute[0], kind), movement.angle);
          rememberTrack(kind, keys, patrolRoute[0], eventTime(ev), count, false);
          return;
        }

        if (!source && (target || direction.course) && (isCourseUpdate(ev) || explicitSplit)) {
          const candidates = uniqueTracks(keys, kind);
          const hasPartialCount = Boolean(count && candidates.some(track => track.count && track.count > count));
          branchFromSplit = explicitSplit || hasPartialCount;
          const previous = previousTrack(kind, keys, target, count, branchFromSplit);
          if (previous) source = previous.point;
        }

        if (!target && source && direction.course) {
          target = courseTargetFromSource(source, direction.course);
        }

        if (source && target) {
          const movement = addVector(source, target, kind, vectorIndex, directionAngles, movements, eventTime(ev), direction);
          if (movement && movements) {
            movements.set(eventMovementKey(kind, ev), movement);
          }
          vectorIndex += 1;
        }

        if (target) {
          rememberTrack(kind, keys, target, eventTime(ev), count, branchFromSplit);
        } else if (source) {
          rememberTrack(kind, keys, source, eventTime(ev), count, branchFromSplit);
        }
      });
  }


  function renderLaunchBoundaries(events) {
    if (!launchBoundaryLayer) return;
    launchBoundaryLayer.clearLayers();

    const seen = new Set();
    (events || []).slice(0, 160).forEach(ev => {
      const direction = ev?.direction || {};
      if (!isAircraftBoundaryDirection(direction)) return;

      const source = sourcePointFromDirection(direction);
      const boundaries = Array.isArray(direction.launch_boundaries) ? direction.launch_boundaries : [];
      let target = targetPointFromDirection(direction);
      if (!target && boundaries.length) target = pointFromDirectionLocation(boundaries[0]);
      const fallback = target ? [target] : [];
      const valid = (boundaries.length ? boundaries : fallback)
        .filter(p => Number.isFinite(Number(p?.lat)) && Number.isFinite(Number(p?.lon)));

      valid.forEach(point => {
        const lat = Number(point.lat);
        const lon = Number(point.lon);
        const key = `${point.name || ''}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
        if (seen.has(key)) return;
        seen.add(key);

        const isTarget = target &&
          Math.abs(Number(target.lat) - lat) < 0.15 &&
          Math.abs(Number(target.lon) - lon) < 0.15;

        L.circle([lat, lon], {
          pane: 'launchBoundaryPane',
          radius: isTarget ? 85000 : 62000,
          color: isTarget ? '#00e5ff' : '#60a5fa',
          weight: isTarget ? 3.2 : 2.2,
          opacity: isTarget ? 0.95 : 0.78,
          fillColor: isTarget ? '#00e5ff' : '#38bdf8',
          fillOpacity: isTarget ? 0.10 : 0.06,
          dashArray: isTarget ? '10 6' : '6 7',
          interactive: false
        }).addTo(launchBoundaryLayer);

        L.circleMarker([lat, lon], {
          pane: 'launchBoundaryPane',
          radius: isTarget ? 5 : 4,
          color: '#e0f2fe',
          weight: 2,
          fillColor: isTarget ? '#00e5ff' : '#60a5fa',
          fillOpacity: 0.95,
          interactive: false
        }).addTo(launchBoundaryLayer);

        const html = `<div class="safe-launch-boundary-label${isTarget ? ' is-target' : ''}">${esc(point.name || 'пусковий рубіж')}</div>`;
        L.marker([lat, lon], {
          pane: 'launchBoundaryLabelPane',
          icon: L.divIcon({
            className: 'safe-launch-boundary-icon',
            html,
            iconSize: [210, 22],
            iconAnchor: [105, -12]
          }),
          interactive: false,
          zIndexOffset: 4200
        }).addTo(launchBoundaryLayer);

        if (source && Number.isFinite(Number(source.lat)) && Number.isFinite(Number(source.lon))) {
          L.polyline([[Number(source.lat), Number(source.lon)], [lat, lon]], {
            pane: 'launchBoundaryPane',
            color: isTarget ? '#00e5ff' : '#60a5fa',
            weight: isTarget ? 2.6 : 1.7,
            opacity: isTarget ? 0.62 : 0.36,
            dashArray: '5 8',
            interactive: false
          }).addTo(launchBoundaryLayer);
        }
      });
    });
  }


  function draw(events, newCenters) {
    if (newCenters) centers = newCenters;
    if (!ensureLayer()) return;

    // Цей шар є єдиним власником подієвих маркерів. Очищаємо копії,
    // які могли з'явитися під час дуже швидкого початкового завантаження app.js.
    try { if (typeof window.clearThreatMapMarkers === 'function') window.clearThreatMapMarkers(); } catch (e) {}
    try { if (typeof window.gmClear === 'function') window.gmClear(); } catch (e) {}

    if (animationFrameId && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    animatedMarkers = [];
    layer.clearLayers();
    terminalExplosionKeys = new Set();
    if (launchBoundaryLayer) launchBoundaryLayer.clearLayers();

    const list = removeClearedAirborneEvents(Array.isArray(events) ? events : []);
    renderLaunchBoundaries(list);
    let count = 0;

    const directionAngles = new Map();
    const movements = new Map();
    drawVectors(list.slice(0, 120), directionAngles, movements);

    list.slice(0, 120).forEach((ev, evIdx) => {
      const kind = kindFromEvent(ev);
      if (!kind || !ICONS[kind] || !isRecent(ev, kind)) return;

      const eventMovement = movements.get(`${kind}|${eventTime(ev)}|${shortText(ev)}`);
      const points = pointsFromEvent(ev);
      if (!points.length && eventMovement?.start) {
        points.push(eventMovement.start);
      }
      if (
        (eventMovement && !eventMovement.loop && movementProgress(eventMovement) >= 1 && !eventMovement.aircraftLaunchBoundary) ||
        shouldShowTerminalExplosionForEvent(kind, ev)
      ) {
        if (eventMovement && shouldShowTerminalExplosion(kind, eventMovement, ev)) {
          addTerminalExplosion(
            terminalExplosionPoint(eventMovement, points[0]),
            ev,
            kind,
            `draw|${kind}|${eventTime(ev)}|${shortText(ev)}`
          );
        } else if (shouldShowTerminalExplosionForEvent(kind, ev)) {
          addTerminalExplosion(
            terminalExplosionPointFromEvent(ev, points),
            ev,
            kind,
            `eta|${kind}|${eventTime(ev)}|${shortText(ev)}`
          );
        }
        return;
      }
      points.forEach((p, idx) => {
        const movement = eventMovement || movements.get(pointKey(p, kind));
        const displayPoint = movingPoint(movement, p);
        const offsetIndex = idx + evIdx * 0.15;
        const latlng = offsetPoint(displayPoint, offsetIndex, kind);
        const iconSize = kind === 'ship' ? [42, 42] : [34, 34];
        const iconAnchor = kind === 'ship' ? [21, 21] : [17, 17];
        const angle = movement?.angle ?? directionAngles.get(pointKey(p, kind));
        let arrowMarker = null;
        if (Number.isFinite(angle)) {
          arrowMarker = addDirectionArrowNear(latlng, angle, vectorColor(kind), kind);
        }
        const icon = L.divIcon({
          className: 'safe-event-threat-icon',
          html: markerHtml(kind, angle, ev, movement),
          iconSize,
          iconAnchor
        });

        const marker = L.marker(latlng, {
          icon,
          interactive: true,
          zIndexOffset: 12000,
          title: `${label(kind)}: ${p.name || p.region || ''}`
        }).addTo(layer);

        if (movement) {
          animatedMarkers.push({ marker, arrowMarker, movement, point: p, offsetIndex, kind, ev });
        }

        marker.bindTooltip(tooltipHtml(kind, p, ev), {
          direction: 'top',
          offset: [0, -24],
          opacity: 0.98,
          sticky: true,
          className: 'safe-threat-tooltip'
        });

        marker.bindPopup(
          `<b>${esc(label(kind))}</b><br>${esc(p.name || '')}<br>${esc(p.region || '')}<br>${esc(shortText(ev))}`
        );

        count += 1;
      });
    });

    startAnimationLoop();
    console.log('v104 safe markers:', count);
  }

  async function poll() {
    try {
      const response = await fetch('/api/state?_=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      draw(data.events || [], data.centers || centers);
    } catch (err) {
      console.warn('v104 safe markers poll failed:', err);
    }
  }

  setInterval(poll, 2500);
  setTimeout(poll, 800);
  setTimeout(poll, 3000);
  setTimeout(poll, 6000);

  window.safeEventMarkerOverlayPoll = poll;
})();
