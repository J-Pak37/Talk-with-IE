/* ============================================================
   build.js — สร้างหน้าบทความจากไฟล์ Markdown
   วิธีใช้:  node _build/build.js
   อ่าน :  _content/articles/<slug>.md
   เขียน:  articles/<slug>.html, articles/index.html,
           sitemap.xml, และบล็อก "บทความล่าสุด" ใน index.html
   ============================================================ */

const fs = require('fs');
const path = require('path');
const marked = require('./marked.min.js');
const yaml = require('./js-yaml.min.js');
const ICONS = require('./icons.js');

const ROOT = path.join(__dirname, '..');
const SRC_DIR = path.join(ROOT, '_content', 'articles');
const OUT_DIR = path.join(ROOT, 'articles');

const SITE = {
  base: 'https://talkwithie.com/',
  name: 'คุยกับไออี',
  ga: 'G-2RVZV0NLMB',
  youtube: 'https://www.youtube.com/@_talkwithie.5264',
  facebook: 'https://web.facebook.com/talkwithIE',
  ogImage: 'assets/og-image.png'
};

/** อ่านไฟล์เนื้อหาใน _content/ แบบ YAML */
function readContent(name) {
  const p = path.join(ROOT, '_content', name);
  if (!fs.existsSync(p)) throw new Error(`ไม่พบ _content/${name}`);
  try {
    return yaml.load(fs.readFileSync(p, 'utf8')) || {};
  } catch (e) {
    throw new Error(`_content/${name} ไม่ใช่ YAML ที่ถูกต้อง -> ${e.message}`);
  }
}

/* หมวดบทความมาจาก _content/topics.yml ที่เดียว
   การ์ดหัวข้อบนหน้าแรกกับหมวดของบทความจึงตรงกันเสมอ */
const TOPICS = readContent('topics.yml');
const TOPIC_ITEMS = (TOPICS.items || []).filter(t => t && t.code);
if (!TOPIC_ITEMS.length) throw new Error('_content/topics.yml: ไม่มีหัวข้อเลย');

const CATS = Object.fromEntries(TOPIC_ITEMS.map(t => [t.code, t.name]));

/* คลิปจากช่อง ดึงไว้ล่วงหน้าด้วย node _build/fetch-youtube.js
   ตัว build ไม่ต่อเน็ตเอง จะได้สร้างเว็บได้แม้ออฟไลน์และผลออกมาเหมือนเดิมทุกครั้ง */
const YT = (() => {
  const p = path.join(ROOT, '_content', 'youtube.json');
  if (!fs.existsSync(p)) return {};
  try {
    return (JSON.parse(fs.readFileSync(p, 'utf8')) || {}).playlists || {};
  } catch (e) {
    console.log('อ่าน _content/youtube.json ไม่ได้ จะสร้างเว็บโดยไม่มีคลิป -> ' + e.message);
    return {};
  }
})();

/** เพลย์ลิสต์ของหัวข้อนั้น เฉพาะอันที่ดึงข้อมูลมาแล้ว */
const topicPlaylists = t => (t.playlists || [])
  .map(p => (typeof p === 'string' ? p : p && p.id))
  .filter(Boolean)
  .map(id => (YT[id] ? Object.assign({ id }, YT[id]) : null))
  .filter(Boolean);

const countVideos = t => topicPlaylists(t).reduce((n, p) => n + p.videos.length, 0);

/* IE SHOP — ลิงก์รับเงินสร้างจากแดชบอร์ด Stripe แล้วเอามาวางใน _content/shop.yml
   เว็บนี้เป็นไฟล์นิ่งล้วน ไม่มีที่วางกุญแจลับ จึงให้ Stripe โฮสต์หน้าจ่ายเงินเอง */
const SHOP = (() => {
  const p = path.join(ROOT, '_content', 'shop.yml');
  return fs.existsSync(p) ? readContent('shop.yml') : { enabled: false };
})();

/** รายการที่เปิดไว้และมีลิงก์จ่ายเงินแล้วเท่านั้น ที่เหลือยังไม่ขึ้นเว็บ */
const shopItems = () => (SHOP.items || [])
  .filter(it => it && it.enabled !== false && String(it.link || '').trim());

const TH_MONTH = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.',
                  'ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];

/* ---------------------------------------------------------- ตัวช่วย */

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function thaiDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${TH_MONTH[m - 1]} ${y + 543}`;
}

/** ภาษาไทยไม่เว้นวรรคระหว่างคำ จึงนับจากจำนวนตัวอักษรแทนจำนวนคำ */
function readingTime(md) {
  const text = md.replace(/```[\s\S]*?```/g, '').replace(/[#*_>\-|\[\]()]/g, '');
  return Math.max(1, Math.round(text.replace(/\s/g, '').length / 400));
}

/** แปลงค่าที่ js-yaml อ่านมาเป็นวันที่ ให้กลับเป็นข้อความ YYYY-MM-DD */
function normalizeDate(v) {
  if (v instanceof Date) {
    const p = n => String(n).padStart(2, '0');
    return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())}`;
  }
  return v;
}

/**
 * อ่าน front matter ด้วย js-yaml ตัวจริง
 * รับได้ทั้งที่คนพิมพ์เองและที่ Sveltia CMS เขียนให้ (list แบบขีดนำ ฯลฯ)
 */
function parseFrontMatter(raw, file) {
  const text = raw.replace(/^\uFEFF/, '');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: ไม่พบ front matter (บล็อก --- ... --- ที่หัวไฟล์)`);

  let meta;
  try {
    meta = yaml.load(m[1]) || {};
  } catch (e) {
    throw new Error(`${file}: front matter ไม่ใช่ YAML ที่ถูกต้อง -> ${e.message}`);
  }
  if (typeof meta !== 'object' || Array.isArray(meta)) {
    throw new Error(`${file}: front matter ต้องเป็นรายการ key: value`);
  }

  meta.date = normalizeDate(meta.date);
  if (meta.updated) meta.updated = normalizeDate(meta.updated);
  if (typeof meta.tags === 'string') {
    meta.tags = meta.tags.split(',').map(t => t.trim()).filter(Boolean);
  }
  return { meta, body: m[2] };
}

/**
 * รูปและลิงก์ที่ชี้ไป assets/ ให้ออกจากโฟลเดอร์ articles/ ได้ถูก
 * รับทั้ง assets/... (ที่คนพิมพ์เอง) และ /assets/... (ที่ CMS อาจเขียนให้)
 */
const fixPaths = html => html.replace(/(src|href)="\/?(assets\/)/g, '$1="../$2');

/**
 * หน้าแรกอยู่ที่ root ไม่ต้องเติม ../ แค่ตัดทับนำหน้าออกให้เป็น assets/...
 * ถ้าเผลอใช้ fixPaths กับหน้าแรก รูปจะชี้ออกนอก root แล้วแตกทั้งหมด
 */
const fixPathsHome = html => html.replace(/(src|href)="\/(assets\/)/g, '$1="$2');

/**
 * ทำ path ของรูปปกให้อยู่ในรูป assets/... เสมอ
 * CMS เขียนมาเป็น /assets/... ส่วนคนพิมพ์เองมักเขียน assets/...
 */
const coverPath = c => (c || '').replace(/^\/+/, '');

/** รูปโหลดเมื่อเลื่อนถึง ช่วยให้หน้าเปิดเร็วบนมือถือ */
const lazyImages = html =>
  html.replace(/<img (?![^>]*\bloading=)/g, '<img loading="lazy" decoding="async" ');

/** ห่อตารางให้เลื่อนแนวนอนได้บนมือถือแทนที่จะถูกบีบจนอ่านไม่ออก */
const scrollTables = html =>
  html.replace(/<table>[\s\S]*?<\/table>/g, t => `<div class="table-scroll">${t}</div>`);

/** ใส่ id ให้ h2 เพื่อทำสารบัญ และห่อตารางให้เลื่อนแนวนอนได้บนมือถือ */
function postProcess(html) {
  const heads = [];
  html = html.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/g, (_, attr, inner) => {
    const id = 'h-' + (heads.length + 1);
    heads.push({ id, text: inner.replace(/<[^>]+>/g, '').trim() });
    return `<h2 id="${id}"${attr}>${inner}</h2>`;
  });
  html = lazyImages(scrollTables(html));
  return { html, heads };
}

/** เตือนเมื่อรูปในบทความใหญ่เกินจำเป็น คนเปิดจากมือถือจะรอนาน */
const IMG_WARN_KB = 400;

function checkImages(html, file) {
  const warnings = [];
  for (const m of html.matchAll(/<img [^>]*src="([^"]+)"/g)) {
    const src = m[1];
    if (/^https?:/.test(src)) continue;
    let rel;
    try {
      rel = decodeURIComponent(src.replace(/^\.\.\//, ''));
    } catch {
      rel = src.replace(/^\.\.\//, '');
    }
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      warnings.push(`    ! ${file}: ไม่พบไฟล์รูป ${rel}`);
      continue;
    }
    const kb = Math.round(fs.statSync(abs).size / 1024);
    if (kb > IMG_WARN_KB) {
      warnings.push(`    ! ${file}: รูป ${path.basename(rel)} หนัก ${kb} KB `
        + `(เกิน ${IMG_WARN_KB} KB) — ย่อก่อนอัปโหลดจะทำให้หน้าเปิดเร็วขึ้นมาก`);
    }
  }
  return warnings;
}

/* ---------------------------------------------------------- ชิ้นส่วนหน้า */

function head({ title, desc, url, prefix, css, extraMeta, ogImage }) {
  const share = SITE.base + (ogImage || SITE.ogImage);
  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="${prefix}assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="${prefix}assets/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${prefix}assets/icon-180.png">
<meta name="theme-color" content="#1B2A38">

<!-- Open Graph (Facebook / LINE) -->
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:locale" content="th_TH">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${share}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">

<!-- Twitter / X -->
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${share}">
${extraMeta || ''}
<script async src="https://www.googletagmanager.com/gtag/js?id=${SITE.ga}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${SITE.ga}');
</script>

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=Sarabun:wght@300;400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${prefix}assets/site.css">
<link rel="stylesheet" href="${prefix}assets/article.css">${css || ''}
</head>
<body>
`;
}

function siteHeader(prefix) {
  return `
<header>
  <div class="wrap nav">
    <a class="logo" href="${prefix}index.html">
      <span class="logo-mark">IE</span> ${SITE.name}
    </a>
    <ul class="nav-links" id="navLinks">
      <li><a href="${prefix}articles/index.html">บทความ</a></li>
      <li><a href="${prefix}index.html#tools">เครื่องมือฟรี</a></li>
      <li><a href="${prefix}index.html#topics">หัวข้อความรู้</a></li>${SHOP.enabled ? `
      <li><a href="${prefix}shop/index.html">${esc(SHOP.title || 'IE SHOP')}</a></li>` : ''}
      <li><a href="${prefix}index.html#contact">ติดต่อ</a></li>
    </ul>
    <button class="nav-toggle" id="navToggle" type="button"
            aria-expanded="false" aria-controls="navLinks" aria-label="เปิดเมนู">
      <span></span><span></span><span></span>
    </button>
  </div>
</header>
`;
}

function siteFooter(prefix) {
  return `
<footer id="contact">
  <div class="wrap f-grid">
    <div>
      <div class="f-logo">${SITE.name}</div>
      <div class="mono">TALK WITH IE</div>
      <p class="f-desc">ความรู้วิศวกรรมอุตสาหการ ภาษาคนโรงงาน<br>สำหรับคนหน้างานและ SME ไทย</p>
    </div>
    <div>
      <div class="f-head">ติดตาม</div>
      <p><a href="${SITE.youtube}" target="_blank" rel="noopener">YouTube — @_talkwithie.5264</a></p>
      <p><a href="${SITE.facebook}" target="_blank" rel="noopener">Facebook — ${SITE.name}</a></p>
    </div>
    <div>
      <div class="f-head">ติดต่องาน · ที่ปรึกษา · อบรม</div>
      <p><a href="mailto:contact@talkwithie.com">contact@talkwithie.com</a></p>
      <p><a href="tel:+66955879655">โทร 095-587-9655</a></p>
    </div>
  </div>
</footer>

<script>
/* เมนูมือถือ: เปิด-ปิด และปิดเองเมื่อกดลิงก์ */
(function(){
  var btn = document.getElementById('navToggle');
  var menu = document.getElementById('navLinks');
  if(!btn || !menu) return;
  function setOpen(open){
    menu.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
  }
  btn.addEventListener('click', function(){ setOpen(!menu.classList.contains('open')); });
  menu.addEventListener('click', function(e){ if(e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && menu.classList.contains('open')){ setOpen(false); btn.focus(); }
  });
})();
</script>
</body>
</html>
`;
}

function articleCard(a, prefix) {
  const thumb = a.cover
    ? `          <span class="art-thumb"><img src="${prefix.startsWith('articles/') ? '' : '../'}${coverPath(a.cover)}" alt="" loading="lazy" decoding="async"></span>
`
    : '';
  return `        <a class="art-card" href="${prefix}${a.slug}.html" data-cat="${a.category}">
${thumb}          <span class="cat-tag">${a.category} · ${esc(CATS[a.category])}</span>
          <h3>${esc(a.title)}</h3>
          <p>${esc(a.description)}</p>
          <span class="art-foot"><span>${thaiDate(a.date)}</span><span>อ่าน ${a.minutes} นาที</span></span>
        </a>`;
}

/* ---------------------------------------------------------- หน้าบทความ */

function articlePage(a, related) {
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    dateModified: a.updated || a.date,
    image: SITE.base + (coverPath(a.cover) || SITE.ogImage),
    articleSection: CATS[a.category],
    inLanguage: 'th-TH',
    mainEntityOfPage: { '@type': 'WebPage', '@id': a.url },
    author:    { '@type': 'Organization', name: SITE.name, url: SITE.base },
    publisher: {
      '@type': 'Organization', name: SITE.name, url: SITE.base,
      logo: { '@type': 'ImageObject', url: SITE.base + 'assets/icon-512.png' }
    }
  };

  const toc = a.heads.length >= 3 ? `
      <nav class="toc" aria-label="สารบัญ">
        <span class="mono">สารบัญ</span>
        <ol>
${a.heads.map(h => `          <li><a href="#${h.id}">${esc(h.text)}</a></li>`).join('\n')}
        </ol>
      </nav>
` : '';

  const cover = a.cover ? `
      <figure class="art-cover">
        <img src="../${coverPath(a.cover)}" alt="${esc(a.title)}" loading="eager" decoding="async">
      </figure>
` : '';

  const video = a.youtube ? `
      <div class="video-box">
        <iframe src="https://www.youtube.com/embed/${esc(a.youtube)}"
                title="${esc(a.title)}" loading="lazy" allowfullscreen
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>
      </div>
` : '';

  const rel = related.length ? `
  <section>
    <div class="wrap">
      <div class="sec-head">
        <h2 style="font-size:1.3rem">บทความที่เกี่ยวข้อง</h2>
        <span class="sec-rule"></span>
        <span class="mono">${a.category}</span>
      </div>
      <div class="art-grid">
${related.map(r => articleCard(r, '')).join('\n')}
      </div>
    </div>
  </section>
` : '';

  return head({
    title: `${a.title} | ${SITE.name}`,
    desc: a.description,
    url: a.url,
    prefix: '../',
    ogImage: coverPath(a.cover),
    extraMeta: `<meta property="og:type" content="article">
<meta property="article:published_time" content="${a.date}">
<meta property="article:section" content="${esc(CATS[a.category])}">
${(a.tags || []).map(t => `<meta property="article:tag" content="${esc(t)}">`).join('\n')}

<script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
</script>
`
  }) + siteHeader('../') + `
<main>
  <div class="wrap">
    <nav class="crumb" aria-label="เส้นทาง">
      <a href="../index.html">หน้าแรก</a><span>/</span><a href="index.html">บทความ</a><span>/</span><a href="index.html?cat=${a.category}">${esc(CATS[a.category])}</a>
    </nav>

    <article>
      <div class="art-head">
        <a class="cat-tag" href="index.html?cat=${a.category}">${a.category} · ${esc(CATS[a.category])}</a>
        <h1>${esc(a.title)}</h1>
        <p class="lead">${esc(a.description)}</p>
        <div class="art-meta">
          <time datetime="${a.date}">${thaiDate(a.date)}</time>
          <span>อ่าน ${a.minutes} นาที</span>
          <span>${a.category} · ${esc(CATS[a.category])}</span>
        </div>
      </div>
${cover}${video}${toc}
      <div class="prose">
${a.html}
      </div>
    </article>

    <div class="yt-cta">
      <div style="flex:1;min-width:240px">
        <h3>อยากดูแบบเห็นภาพ ลงมือทำตามได้</h3>
        <p>เรื่องนี้มีคลิปอธิบายทีละขั้นในช่อง ${SITE.name} ดูฟรีทั้งช่อง</p>
      </div>
      <a class="btn btn-yt" href="${SITE.youtube}" target="_blank" rel="noopener">▶ ดูช่อง YouTube</a>
    </div>
  </div>
${rel}${supportCta('../')}</main>
` + siteFooter('../');
}

/* ---------------------------------------------------------- หน้ารวมบทความ */

function indexPage(articles) {
  const count = c => articles.filter(a => a.category === c).length;
  const filters = [`<button class="filter" data-cat="all" aria-pressed="true">ทั้งหมด (${articles.length})</button>`]
    .concat(Object.keys(CATS).map(c =>
      `<button class="filter" data-cat="${c}" aria-pressed="false">${c} · ${esc(CATS[c])} (${count(c)})</button>`));

  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'บทความ — ' + SITE.name,
    url: SITE.base + 'articles/',
    inLanguage: 'th-TH',
    hasPart: articles.map(a => ({
      '@type': 'Article', headline: a.title, url: a.url, datePublished: a.date
    }))
  };

  return head({
    title: `บทความ — ความรู้ไออีภาษาคนโรงงาน | ${SITE.name}`,
    desc: 'รวมบทความความรู้วิศวกรรมอุตสาหการ QC วางแผนการผลิต โลจิสติกส์ Excel และ AppSheet อธิบายแบบใช้ได้จริงหน้างาน',
    url: SITE.base + 'articles/',
    prefix: '../',
    extraMeta: `<meta property="og:type" content="website">

<script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
</script>
`
  }) + siteHeader('../') + `
<main>
  <section>
    <div class="wrap">
      <div class="sec-head">
        <h2>บทความ</h2>
        <span class="sec-rule"></span>
        <span class="mono">${articles.length} เรื่อง</span>
      </div>

      <div class="filters" role="group" aria-label="กรองตามหมวด">
        ${filters.join('\n        ')}
      </div>

      <div class="art-grid" id="artGrid">
${articles.map(a => articleCard(a, '')).join('\n')}
      </div>
      <p class="empty" id="emptyMsg" hidden>ยังไม่มีบทความในหมวดนี้</p>
    </div>
  </section>
${supportCta('../')}</main>

<script>
var CAT_NAMES = ${JSON.stringify(CATS)};
/* กรองตามหมวด — รองรับลิงก์ตรงแบบ articles/?cat=WC-QC และปุ่มย้อนกลับ */
(function(){
  var grid = document.getElementById('artGrid');
  var empty = document.getElementById('emptyMsg');
  var buttons = [].slice.call(document.querySelectorAll('.filter'));
  var cards = [].slice.call(grid.querySelectorAll('.art-card'));

  function apply(cat, push){
    var shown = 0;
    cards.forEach(function(c){
      var ok = (cat === 'all' || c.getAttribute('data-cat') === cat);
      c.hidden = !ok;
      if(ok) shown++;
    });
    empty.hidden = shown > 0;
    if(shown === 0){
      empty.textContent = 'ยังไม่มีบทความในหมวด ' + (CAT_NAMES[cat] || 'นี้') + ' — กำลังทยอยเขียนอยู่';
    }
    buttons.forEach(function(b){
      b.setAttribute('aria-pressed', b.getAttribute('data-cat') === cat ? 'true' : 'false');
    });
    if(push){
      var url = cat === 'all' ? location.pathname : location.pathname + '?cat=' + cat;
      history.pushState({cat:cat}, '', url);
    }
  }
  function fromUrl(){
    var cat = new URLSearchParams(location.search).get('cat');
    apply(cat && CAT_NAMES[cat] ? cat : 'all', false);
  }
  buttons.forEach(function(b){
    b.addEventListener('click', function(){ apply(b.getAttribute('data-cat'), true); });
  });
  window.addEventListener('popstate', fromUrl);
  fromUrl();
})();
</script>
` + siteFooter('../');
}

/* ---------------------------------------------------------- เขียนไฟล์อื่น */

function writeSitemap(articles) {
  /* หน้าแรกกับหน้ารวมบทความเปลี่ยนทุกครั้งที่มีบทความใหม่
     จึงใช้วันที่ของบทความล่าสุดเป็น lastmod */
  const newest = articles.length ? (articles[0].updated || articles[0].date) : null;
  const urls = [
    { loc: SITE.base, freq: 'weekly', pri: '1.0', mod: newest },
    { loc: SITE.base + 'articles/', freq: 'weekly', pri: '0.9', mod: newest },
    { loc: SITE.base + 'tools/', freq: 'weekly', pri: '0.9' },
    { loc: SITE.base + 'tools/vrp-solver.html', freq: 'monthly', pri: '0.8' },
    { loc: SITE.base + 'tools/cargo-loader.html', freq: 'monthly', pri: '0.8' }
  ].concat(SHOP.enabled ? [{ loc: SITE.base + 'shop/', freq: 'monthly', pri: '0.8' }] : [])
   .concat(TOPIC_ITEMS.map(t => ({
    loc: SITE.base + 'topics/' + t.code + '.html', freq: 'weekly', pri: '0.8'
  })))
   .concat(articles.map(a => ({ loc: a.url, freq: 'monthly', pri: '0.7', mod: a.updated || a.date })));

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>${u.mod ? `\n    <lastmod>${u.mod}</lastmod>` : ''}
    <changefreq>${u.freq}</changefreq>
    <priority>${u.pri}</priority>
  </url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml, 'utf8');
}

/* ---------------------------------------------------------- หน้าแรก */

const PARTIALS = path.join(__dirname, 'partials');

const readPartial = name =>
  fs.readFileSync(path.join(PARTIALS, name + '.html'), 'utf8');

/** เปลี่ยนข้อความใน <h2> ตัวแรกของส่วนนั้น ถ้าผู้ใช้ตั้งหัวข้อเอง */
function setHeading(html, title) {
  if (!title) return html;
  return html.replace(/(<h2[^>]*>)([\s\S]*?)(<\/h2>)/, (m, a, _b, c) => a + esc(title) + c);
}

/** ส่วนที่ผู้ใช้สร้างเอง: หัวข้อ + ป้ายโมโน + เนื้อหา + การ์ด */
function customSection(sec, idx) {
  const id = sec.id || ('section-' + (idx + 1));
  const label = sec.label ? `<span class="mono">${esc(sec.label)}</span>`
                          : '<span class="mono"></span>';
  const body = sec.body
    ? `      <div class="prose">\n${lazyImages(scrollTables(fixPathsHome(marked.parse(sec.body))))}      </div>\n`
    : '';

  const cards = (sec.cards || []).length ? `      <div class="art-grid">
${sec.cards.map(c => {
    const inner = `          ${c.label ? `<span class="cat-tag">${esc(c.label)}</span>` : ''}
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.text || '')}</p>`;
    return c.link
      ? `        <a class="art-card" href="${esc(c.link)}">\n${inner}\n        </a>`
      : `        <div class="art-card" style="cursor:default">\n${inner}\n        </div>`;
  }).join('\n')}
      </div>
` : '';

  return `
  <!-- CUSTOM: ${esc(sec.title || id)} -->
  <section id="${esc(id)}">
    <div class="wrap">
      <div class="sec-head">
        <h2>${esc(sec.title || '')}</h2>
        <span class="sec-rule"></span>
        ${label}
      </div>
${body}${cards}    </div>
  </section>

`;
}

/** การ์ดเครื่องมือหนึ่งใบ */
function toolCard(item, code, index, suffix, prefix) {
  const pre = prefix || '';
  const ready = item.status !== 'soon';
  const no = `${code}-${String(index).padStart(3, '0')}`
    + (suffix ? ` \u00b7 ${esc(suffix)}` : '');

  const statusText = item.status_text || (ready ? '\u25cf \u0e1e\u0e23\u0e49\u0e2d\u0e21\u0e43\u0e0a\u0e49\u0e07\u0e32\u0e19' : '\u25cb \u0e40\u0e23\u0e47\u0e27\u0e46 \u0e19\u0e35\u0e49');
  const status = `<span class="tag-status${ready ? '' : ' soon'}">${esc(statusText)}</span>`;

  const icon = ICONS[item.icon]
    ? `\n          <svg class="card-icon" viewBox="0 0 24 24">${ICONS[item.icon]}</svg>`
    : '';

  const img = item.image
    ? `\n          <span class="tag-thumb"><img src="${esc(pre + coverPath(item.image))}" alt="${esc(item.image_alt || item.title)}" loading="lazy" decoding="async"></span>`
    : '';

  const inner = `${img}
          <span class="tag-no">${no}</span>${icon}
          <h3>${esc(item.title)}</h3>
          <p>${esc(item.text || '')}</p>
          ${status}`;

  /* ติดรหัสกลุ่มไว้ให้ปุ่มกรองบนหน้ารวมใช้ได้ โดยไม่ต้องวาดการ์ดใหม่ */
  const grp = item._code ? ` data-group="${esc(item._code)}"` : '';

  /* ไม่มีลิงก์ = ยังไม่พร้อมใช้ ทำเป็น div ไม่ใช่ลิงก์ที่กดแล้วไม่ไปไหน */
  if (!item.link) {
    return `        <div class="tag-card off"${grp}>${inner}
        </div>`;
  }
  const external = /^https?:/i.test(item.link);
  const attrs = external ? ' target="_blank" rel="noopener"' : '';
  const href = external ? item.link : pre + item.link;
  return `        <a class="tag-card" href="${esc(href)}"${attrs}${grp}>${inner}
        </a>`;
}

/** อ่าน _content/tools.yml แล้วคืนกลุ่มที่เปิดใช้ พร้อมรหัสการ์ดที่คงที่
 *
 *  รหัสการ์ดต้องคำนวณจากลำดับในกลุ่มเต็มเสมอ มิใช่จากลำดับที่บังเอิญถูกแสดง
 *  ไม่งั้นการ์ดเดียวกันจะมีรหัสไม่ตรงกันระหว่างหน้าแรกกับหน้ารวม
 */
function loadTools() {
  const cfgPath = path.join(ROOT, '_content', 'tools.yml');
  if (!fs.existsSync(cfgPath)) {
    throw new Error('ไม่พบ _content/tools.yml');
  }
  let cfg;
  try {
    cfg = yaml.load(fs.readFileSync(cfgPath, 'utf8')) || {};
  } catch (e) {
    throw new Error('_content/tools.yml ไม่ใช่ YAML ที่ถูกต้อง -> ' + e.message);
  }

  const groups = (cfg.groups || []).filter(g => g && g.enabled !== false)
    .map(g => {
      const code = g.code || 'ITEM';
      const items = (g.items || [])
        .filter(it => it && it.enabled !== false)
        .map((it, i) => Object.assign({}, it, {
          _code: code,
          _index: i + 1,
          _suffix: g.code_suffix,
          _group: g.title,
        }));
      return Object.assign({}, g, { code, items });
    });

  if (!groups.length) throw new Error('_content/tools.yml: ไม่มีกลุ่มเครื่องมือเลย');
  const all = groups.flatMap(g => g.items);
  const featured = all.filter(it => it.featured);
  return { cfg, groups, all, featured };
}

const card = (it, prefix) => toolCard(it, it._code, it._index, it._suffix, prefix);

/* หน้าแรกโชว์ได้กี่การ์ด · สองแถวพอดีบนจอคอม
   มากกว่านี้ส่วนบทความซึ่งเป็นตัวดึงคนจากกูเกิลจะถูกดันลงไปไกลเกิน */
const HOME_TOOLS = 6;

/** ส่วนเครื่องมือบนหน้าแรก โชว์เฉพาะที่ติดธงว่าให้ขึ้นหน้าแรก */
function toolsSection(sectionTitle) {
  const { cfg, all, featured } = loadTools();

  /* ถ้ายังไม่มีใครติดธงเลย ให้หยิบตัวที่พร้อมใช้งานมาก่อน
     หน้าแรกจะได้ไม่ว่างเปล่าเพียงเพราะลืมตั้งค่า */
  const pick = (featured.length ? featured : all.filter(it => it.status !== 'soon'))
    .slice(0, HOME_TOOLS);

  const more = all.length > pick.length
    ? `\n        <a class="mono" href="tools/index.html" style="text-decoration:none;border-bottom:2px solid var(--safety)">ดูทั้งหมด &rarr;</a>`
    : `\n        <span class="mono">${esc(cfg.label || '')}</span>`;

  const note = cfg.note
    ? `\n      <div class="note">\n        ${cfg.note.trim()}\n      </div>`
    : '';

  /* ปุ่มใหญ่คั่นก่อนกล่องวิธีใช้ เพราะลิงก์เล็กที่หัวข้อคนมักมองข้าม
     คนที่เลื่อนดูการ์ดจนจบ คือคนที่อยากเห็นของที่เหลือ */
  const seeAll = all.length > pick.length
    ? `\n      <div class="all-tools-row">
        <a class="all-tools" href="tools/index.html">
          <svg viewBox="0 0 24 24">${ICONS.grid}</svg>
          ดูเครื่องมือทั้งหมด <span class="mono">${all.length} ชิ้น</span>
        </a>
      </div>`
    : '';

  return `  <!-- TOOLS -->
  <section id="tools">
    <div class="wrap">
      <div class="sec-head">
        <h2>${esc(sectionTitle || 'เครื่องมือและแอป')}</h2>
        <span class="sec-rule"></span>${more}
      </div>
      <div class="tags-grid">
${pick.map(it => card(it, '')).join('\n')}
      </div>${seeAll}${note}
    </div>
  </section>

`;
}

/** หน้ารวมเครื่องมือทั้งหมด พร้อมปุ่มกรองตามกลุ่ม
 *  ใช้โครงเดียวกับหน้ารวมบทความ ผู้ใช้จึงไม่ต้องเรียนรู้รูปแบบใหม่ */
function toolsIndexPage() {
  const { groups, all } = loadTools();
  const names = Object.fromEntries(groups.map(g => [g.code, g.title]));

  const filters = [`<button class="filter" data-cat="all" aria-pressed="true">ทั้งหมด (${all.length})</button>`]
    .concat(groups.map(g =>
      `<button class="filter" data-cat="${esc(g.code)}" aria-pressed="false">${esc(g.title)} (${g.items.length})</button>`));

  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'เครื่องมือและแอป — ' + SITE.name,
    url: SITE.base + 'tools/',
    inLanguage: 'th-TH',
    hasPart: all.filter(it => it.link).map(it => ({
      '@type': 'SoftwareApplication',
      name: it.title,
      applicationCategory: 'BusinessApplication',
      url: /^https?:/i.test(it.link) ? it.link : SITE.base + it.link
    }))
  };

  return head({
    title: `เครื่องมือและแอปสำหรับงานโรงงาน | ${SITE.name}`,
    desc: 'รวมเครื่องมือฟรีสำหรับงานวิศวกรรมอุตสาหการ จัดเส้นทางส่งของ จัดเรียงตู้คอนเทนเนอร์ พยากรณ์ยอดขาย บริหารคลังสินค้า และแอป AppSheet ที่ก๊อปไปใช้ได้เลย',
    url: SITE.base + 'tools/',
    prefix: '../',
    extraMeta: `<meta property="og:type" content="website">

<script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
</script>
`
  }) + siteHeader('../') + `
<main>
  <section>
    <div class="wrap">
      <div class="sec-head">
        <h2>เครื่องมือและแอป</h2>
        <span class="sec-rule"></span>
        <span class="mono">${all.length} ชิ้น</span>
      </div>

      <p class="lead-sm">ทุกตัวใช้ฟรี ไม่ต้องสมัครสมาชิก · ตัวที่เป็นเว็บเปิดใช้ได้เลยจากมือถือ
         ส่วนแอป AppSheet กด Copy ไปแก้เป็นของตัวเองได้</p>

      <div class="filters" role="group" aria-label="กรองตามกลุ่ม">
        ${filters.join('\n        ')}
      </div>

      <div class="tags-grid" id="toolGrid">
${all.map(it => card(it, '../')).join('\n')}
      </div>
      <p class="empty" id="emptyMsg" hidden>ยังไม่มีเครื่องมือในกลุ่มนี้</p>
    </div>
  </section>
${supportCta('../')}</main>

<script>
var GROUP_NAMES = ${JSON.stringify(Object.fromEntries(groups.map(g => [g.code, g.title])))};
/* กรองตามกลุ่ม — รองรับลิงก์ตรงแบบ tools/?cat=TOOL และปุ่มย้อนกลับ */
(function(){
  var grid = document.getElementById('toolGrid');
  var empty = document.getElementById('emptyMsg');
  var buttons = [].slice.call(document.querySelectorAll('.filter'));
  var cards = [].slice.call(grid.children);

  function apply(cat, push){
    var shown = 0;
    cards.forEach(function(c){
      var ok = (cat === 'all' || c.getAttribute('data-group') === cat);
      c.hidden = !ok;
      if(ok) shown++;
    });
    empty.hidden = shown > 0;
    if(shown === 0){
      empty.textContent = 'ยังไม่มีเครื่องมือในกลุ่ม ' + (GROUP_NAMES[cat] || 'นี้');
    }
    buttons.forEach(function(b){
      b.setAttribute('aria-pressed', b.getAttribute('data-cat') === cat ? 'true' : 'false');
    });
    if(push){
      var url = cat === 'all' ? location.pathname : location.pathname + '?cat=' + cat;
      history.pushState({cat:cat}, '', url);
    }
  }
  function fromUrl(){
    var cat = new URLSearchParams(location.search).get('cat');
    apply(cat && GROUP_NAMES[cat] ? cat : 'all', false);
  }
  buttons.forEach(function(b){
    b.addEventListener('click', function(){ apply(b.getAttribute('data-cat'), true); });
  });
  window.addEventListener('popstate', fromUrl);
  fromUrl();
})();
</script>
` + siteFooter('../');
}

/* ---------------------------------------------------------- IE SHOP */

/** กล่องชวนสนับสนุน แปะท้ายเนื้อหาของหน้าบทความและหน้ารวมเครื่องมือ
    คนที่เพิ่งใช้ของเสร็จคือคนที่พร้อมจะสนับสนุนที่สุด ถ้าต้องไปหาเองมักไม่ไป
    ปิดร้านเมื่อไรกล่องนี้หายไปเองทุกหน้า */
function supportCta(prefix) {
  if (!SHOP.enabled) return '';
  return `
  <section>
    <div class="wrap">
      <div class="support-cta">
        <p>เครื่องมือและบทความในเว็บนี้เปิดให้ใช้ฟรีทั้งหมด ไม่มีโฆษณาคั่น
           ถ้าช่วยงานคุณได้จริง เลี้ยงกาแฟกันได้ที่ ${esc(SHOP.title || 'IE SHOP')}</p>
        <a class="shop-btn" href="${prefix}shop/index.html">สนับสนุนช่อง &rarr;</a>
      </div>
    </div>
  </section>
`;
}

/** หน้ารับการสนับสนุน ปุ่มพาไปหน้าจ่ายเงินที่ Stripe โฮสต์ให้
    เว็บนี้จึงไม่เคยแตะเลขบัตรของใคร และไม่ต้องมีหลังบ้าน */
function shopPage() {
  const items = shopItems();
  const pol = SHOP.policy || {};

  const cards = items.map(it => {
    const icon = ICONS[it.icon]
      ? `\n          <svg class="card-icon" viewBox="0 0 24 24">${ICONS[it.icon]}</svg>`
      : '';
    return `        <li class="shop-card">${icon}
          <h3>${esc(it.title)}</h3>
          <p class="shop-price mono">${esc(it.price_text || '')}</p>
          <p>${esc(it.text || '')}</p>
          <a class="shop-btn" href="${esc(it.link)}" target="_blank" rel="noopener">
            สนับสนุน${it.price_text ? ' · ' + esc(it.price_text) : ''} &rarr;</a>
        </li>`;
  }).join('\n');

  /* ยังไม่ได้เอาลิงก์จาก Stripe มาใส่ บอกไปตรง ๆ ดีกว่าโชว์ปุ่มที่กดแล้วไม่ไปไหน */
  const body = items.length
    ? `      <ul class="shop-grid">\n${cards}\n      </ul>`
    : `      <p class="lead-sm">ยังไม่เปิดรับการสนับสนุน · กำลังตั้งค่าช่องทางจ่ายเงินอยู่
        ระหว่างนี้ติดตามช่องทาง <a href="${SITE.youtube}" target="_blank" rel="noopener">YouTube</a>
        ก็เป็นกำลังใจให้กันได้แล้ว</p>`;

  const row = (head, text) => text
    ? `        <dt>${esc(head)}</dt>\n        <dd>${esc(text)}</dd>`
    : '';

  const policy = [
    row('ผู้รับเงิน', pol.seller),
    row('รับเงินเพื่ออะไร', pol.what),
    row('ได้อะไรกลับ เมื่อไร', pol.delivery),
    row('ขอคืนเงินได้ไหม', pol.refund),
    row('ติดต่อ', pol.contact)
  ].filter(Boolean).join('\n');

  return head({
    title: `${SHOP.title || 'IE SHOP'} — สนับสนุนช่อง | ${SITE.name}`,
    desc: String(SHOP.lead || '').replace(/\s+/g, ' ').trim().slice(0, 155),
    url: SITE.base + 'shop/',
    prefix: '../',
    extraMeta: '<meta property="og:type" content="website">\n'
  }) + siteHeader('../') + `
<main>
  <section class="topic-intro">
    <div class="wrap">
      <div class="sec-head">
        <h2>${esc(SHOP.title || 'IE SHOP')}</h2>
        <span class="sec-rule"></span>
        <span class="mono">${esc(SHOP.label || '')}</span>
      </div>
      <p class="lead-sm">${esc(String(SHOP.lead || '').trim())}</p>
    </div>
  </section>

  <section>
    <div class="wrap">
${body}
${SHOP.note ? `      <p class="shop-note">${esc(String(SHOP.note).trim())}</p>` : ''}
    </div>
  </section>
${policy ? `
  <section id="policy">
    <div class="wrap">
      <div class="sec-head">
        <h2>เงื่อนไขและการคืนเงิน</h2>
        <span class="sec-rule"></span>
        <span class="mono">TERMS</span>
      </div>
      <dl class="shop-policy">
${policy}
      </dl>
    </div>
  </section>
` : ''}
</main>
` + siteFooter('../');
}

/* ---------------------------------------------------- หน้าหัวข้อความรู้ */

const comma = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** การ์ดคลิป กดรูปแล้วค่อยโหลดตัวเล่นมาแทนที่
    ถ้าฝัง iframe ไว้ตั้งแต่แรกทั้งสิบห้าคลิป หน้าจะเปิดช้ามากบนมือถือ */
function videoCard(v, playlistId) {
  const watch = `https://www.youtube.com/watch?v=${esc(v.id)}&amp;list=${esc(playlistId)}`;
  const meta = [v.published ? thaiDate(v.published) : '',
                v.views == null ? '' : `ดู ${comma(v.views)} ครั้ง`].filter(Boolean).join(' · ');

  return `          <li class="vid" data-id="${esc(v.id)}">
            <button class="vid-thumb" type="button" aria-label="เล่นคลิป ${esc(v.title)}">
              <img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy" decoding="async" width="480" height="360">
            </button>
            <h4><a href="${watch}" target="_blank" rel="noopener">${esc(v.title)}</a></h4>
            <p class="vid-meta mono">${esc(meta)}</p>
          </li>`;
}

/** หน้าของหัวข้อหนึ่ง: บทความในหมวดนั้น + คลิปจากเพลย์ลิสต์ที่ผูกไว้ */
function topicPage(topic, articles) {
  const mine = articles.filter(a => a.category === topic.code);
  const lists = topicPlaylists(topic);
  const nVideo = lists.reduce((n, p) => n + p.videos.length, 0);

  const icon = ICONS[topic.icon]
    ? `<svg class="topic-icon" viewBox="0 0 24 24">${ICONS[topic.icon]}</svg>\n        `
    : '';

  const artBlock = mine.length ? `
  <section>
    <div class="wrap">
      <div class="sec-head">
        <h2>บทความในหัวข้อนี้</h2>
        <span class="sec-rule"></span>
        <span class="mono">${mine.length} เรื่อง</span>
      </div>
      <div class="art-grid">
${mine.map(a => articleCard(a, '../articles/')).join('\n')}
      </div>
    </div>
  </section>
` : '';

  /* เพลย์ลิสต์เดียวและชื่อซ้ำกับชื่อหัวข้อ จะขึ้นหัวข้อเดิมสองครั้งติดกัน
     กรณีนั้นใช้หัวข้อกลาง ๆ แทน ส่วนชื่อเพลย์ลิสต์ไปอยู่ที่ลิงก์ข้าง ๆ */
  const norm = s => String(s || '').toLowerCase().replace(/[\s·&—–_-]/g, '');
  const headingFor = p => {
    if (lists.length !== 1) return p.title;
    const a = norm(p.title), b = norm(topic.name);
    return (a && b && (a.includes(b) || b.includes(a))) ? 'คลิปในหัวข้อนี้' : p.title;
  };

  const vidBlock = lists.length ? lists.map(p => `
  <section>
    <div class="wrap">
      <div class="sec-head">
        <h2>${esc(headingFor(p))}</h2>
        <span class="sec-rule"></span>
        <a class="mono" href="${esc(p.url)}" target="_blank" rel="noopener"
           style="text-decoration:none;border-bottom:2px solid var(--safety)">ดูทั้งเพลย์ลิสต์ &rarr;</a>
      </div>
      <ul class="vid-grid">
${p.videos.map(v => videoCard(v, p.id)).join('\n')}
      </ul>
    </div>
  </section>
`).join('') : (mine.length ? `
  <section>
    <div class="wrap">
      <p class="lead-sm">หัวข้อนี้ยังไม่มีเพลย์ลิสต์แยกในช่อง
        <a href="${SITE.youtube}" target="_blank" rel="noopener">เปิดดูคลิปทั้งหมดในช่อง</a> ได้เลย</p>
    </div>
  </section>
` : '');  /* ไม่มีทั้งบทความและคลิป ข้อความเดียวที่ท้ายหน้าพอ ไม่ต้องบอกซ้ำ */

  /* ไม่มีทั้งบทความและคลิป ยังทำหน้าให้ เพราะการ์ดหน้าแรกลิงก์มาที่นี่
     หน้าว่างแต่บอกตรง ๆ ดีกว่าลิงก์เสีย */
  const empty = (!mine.length && !lists.length) ? `
  <section>
    <div class="wrap">
      <p class="lead-sm">กำลังทยอยทำเนื้อหาหัวข้อนี้อยู่ · ระหว่างนี้ดู
        <a href="../articles/">บทความทั้งหมด</a> หรือ
        <a href="${SITE.youtube}" target="_blank" rel="noopener">คลิปในช่อง</a> ไปก่อนได้</p>
    </div>
  </section>
` : '';

  const counts = [mine.length ? `${mine.length} บทความ` : '',
                  nVideo ? `${nVideo} คลิป` : ''].filter(Boolean).join(' · ');

  return head({
    title: `${topic.name} | ${SITE.name}`,
    desc: topic.text || `บทความและคลิปเรื่อง${topic.name} จากช่องคุยกับไออี`,
    url: SITE.base + 'topics/' + topic.code + '.html',
    prefix: '../',
    extraMeta: '<meta property="og:type" content="website">\n'
  }) + siteHeader('../') + `
<main>
  <section class="topic-intro">
    <div class="wrap">
      <div class="sec-head">
        ${icon}<h2>${esc(topic.name)}</h2>
        <span class="sec-rule"></span>
        <span class="mono">${esc(topic.code)}${counts ? ' · ' + esc(counts) : ''}</span>
      </div>
      <p class="lead-sm">${esc(topic.text || '')}</p>
    </div>
  </section>
${artBlock}${vidBlock}${empty}
  <section>
    <div class="wrap">
      <p class="lead-sm"><a href="../index.html#topics">&larr; กลับไปดูหัวข้อความรู้ทั้งหมด</a></p>
    </div>
  </section>
</main>

<script>
/* กดรูปแล้วค่อยโหลดตัวเล่นมาแทน ไม่ฝังไว้ตั้งแต่แรกเพราะหน้าจะหนักมาก */
(function(){
  [].slice.call(document.querySelectorAll('.vid-thumb')).forEach(function(b){
    b.addEventListener('click', function(){
      var li = b.parentNode;
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube.com/embed/' + li.getAttribute('data-id') + '?autoplay=1&rel=0';
      f.title = b.getAttribute('aria-label') || '';
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      f.setAttribute('allowfullscreen', '');
      li.replaceChild(f, b);
    });
  });
})();
</script>
` + siteFooter('../');
}

/** ส่วนหัวข้อความรู้ สร้างจาก _content/topics.yml */
function topicsSection(sectionTitle) {
  const cards = TOPIC_ITEMS.map(t => {
    const icon = ICONS[t.icon]
      ? `\n          <svg class="topic-icon" viewBox="0 0 24 24">${ICONS[t.icon]}</svg>`
      : '';
    const n = countVideos(t);
    const badge = n ? `\n          <span class="topic-count mono">${n} คลิป</span>` : '';
    return `        <a class="topic" href="topics/${esc(t.code)}.html">
          <span class="mono">${esc(t.code)}</span>${icon}
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.text || '')}</p>${badge}
        </a>`;
  }).join('\n');

  return `  <!-- TOPICS -->
  <section id="topics">
    <div class="wrap">
      <div class="sec-head">
        <h2>${esc(sectionTitle || TOPICS.title || '')}</h2>
        <span class="sec-rule"></span>
        <span class="mono">${esc(TOPICS.label || '')}</span>
      </div>
      <div class="topics">
${cards}
      </div>
    </div>
  </section>

`;
}

/** กล่องเกี่ยวกับช่อง สร้างจาก _content/about.yml */
function aboutSection(sectionTitle) {
  const cfg = readContent('about.yml');
  const paras = (cfg.paragraphs || []).map(p => `          <p>${esc(p)}</p>`).join('\n');
  const spec = (cfg.spec || [])
    .map(r => `          <dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd>`)
    .join('\n');

  return `  <!-- ABOUT -->
  <section id="about">
    <div class="wrap">
      <div class="about-box">
        <div>
          <h2>${esc(sectionTitle || cfg.title || '')}</h2>
${paras}
        </div>
        <dl class="spec-sheet">
${spec}
        </dl>
      </div>
    </div>
  </section>

`;
}

/** ประกอบ index.html จาก _content/home.yml */
function buildHome(articles) {
  const cfgPath = path.join(ROOT, '_content', 'home.yml');
  if (!fs.existsSync(cfgPath)) {
    console.warn('  ! ไม่พบ _content/home.yml ข้ามการสร้างหน้าแรก');
    return null;
  }

  let cfg;
  try {
    cfg = yaml.load(fs.readFileSync(cfgPath, 'utf8')) || {};
  } catch (e) {
    throw new Error('_content/home.yml ไม่ใช่ YAML ที่ถูกต้อง -> ' + e.message);
  }

  const sections = Array.isArray(cfg.sections) ? cfg.sections : [];
  if (!sections.length) throw new Error('_content/home.yml: ไม่มี sections เลย');

  const KNOWN = ['hero', 'tools', 'articles', 'topics', 'about', 'custom'];
  const used = [];

  const out = sections.map((sec, idx) => {
    if (!sec || !sec.type) throw new Error('_content/home.yml: มีรายการที่ไม่ได้ระบุ type');
    if (!KNOWN.includes(sec.type)) {
      throw new Error(`_content/home.yml: ไม่รู้จักชนิด "${sec.type}" — ใช้ได้: ${KNOWN.join(', ')}`);
    }
    if (sec.enabled === false) return '';

    if (sec.type === 'custom') return customSection(sec, idx);

    if (used.includes(sec.type)) {
      throw new Error(`_content/home.yml: ส่วน "${sec.type}" ซ้ำกัน ใส่ได้ครั้งเดียว`);
    }
    used.push(sec.type);

    const builders = {
      tools: toolsSection,
      topics: topicsSection,
      about: aboutSection
    };
    let html = builders[sec.type]
      ? builders[sec.type](sec.title)
      : setHeading(readPartial(sec.type), sec.title);

    if (sec.type === 'articles') {
      const n = Number.isInteger(sec.count) ? Math.max(1, Math.min(9, sec.count)) : 3;
      const latest = articles.slice(0, n);
      const block = latest.length
        ? `\n      <div class="art-grid">\n${latest.map(a => articleCard(a, 'articles/')).join('\n')}\n      </div>\n      `
        : '\n      <p class="empty">กำลังเตรียมบทความ เร็วๆ นี้</p>\n      ';
      const START = '<!-- ARTICLES:START -->', END = '<!-- ARTICLES:END -->';
      const i = html.indexOf(START), j = html.indexOf(END);
      if (i < 0 || j < 0) throw new Error('partials/articles.html ไม่มีหมุด ARTICLES:START/END');
      html = html.slice(0, i + START.length) + block + html.slice(j);
    }
    return html;
  }).join('');

  /* ส่วนท้ายหน้าขึ้นต้นด้วยบรรทัดว่างอยู่แล้ว ตัดบรรทัดว่างส่วนเกิน
     ท้ายส่วนสุดท้ายออก ไม่งั้นได้บรรทัดว่างซ้อนกันตามลำดับที่ผู้ใช้จัด */
  /* หน้าแรกมีเมนูเป็นของตัวเองใน partials/_head.html ไม่ได้ใช้ siteHeader()
     เพราะใช้ลิงก์ข้ามในหน้าแบบ #tools แทนการโหลดหน้าใหม่
     เมนูจึงมีสองที่ ต้องเติมลิงก์ร้านตรงนี้อีกรอบ ไม่งั้นหน้าแรกจะไม่มี */
  let head = readPartial('_head');
  if (SHOP.enabled) {
    const anchor = '<li><a href="#contact">ติดต่อ</a></li>';
    if (!head.includes(anchor)) throw new Error('partials/_head.html: หาเมนู "ติดต่อ" ไม่เจอ เติมลิงก์ร้านไม่ได้');
    head = head.replace(anchor,
      `<li><a href="shop/index.html">${esc(SHOP.title || 'IE SHOP')}</a></li>\n      ${anchor}`);
  }

  const page = head + out.replace(/\s+$/, '\n') + readPartial('_tail');
  fs.writeFileSync(path.join(ROOT, 'index.html'), page, 'utf8');

  const shown = sections.filter(x => x.enabled !== false);
  console.log('  + index.html  (' + shown.map(x => x.type === 'custom'
    ? 'custom:' + (x.title || '-') : x.type).join(' > ') + ')');
  return shown.length;
}

/** หมวดในหน้าแอดมินต้องตรงกับ topics.yml ไม่งั้นเลือกหมวดตอนเขียนบทความจะเพี้ยน */
function checkAdminCategories() {
  const p = path.join(ROOT, 'admin', 'config.yml');
  if (!fs.existsSync(p)) return;
  let cfg;
  try {
    cfg = yaml.load(fs.readFileSync(p, 'utf8'));
  } catch {
    return;
  }
  const col = (cfg.collections || []).find(c => c.name === 'articles');
  const field = col && (col.fields || []).find(f => f.name === 'category');
  if (!field || !field.options) return;

  const inAdmin = field.options.map(o => o.value);
  const inTopics = TOPIC_ITEMS.map(t => t.code);
  const missing = inTopics.filter(c => !inAdmin.includes(c));
  const extra = inAdmin.filter(c => !inTopics.includes(c));
  if (missing.length || extra.length) {
    console.log('\nหมวดในหน้าแอดมินไม่ตรงกับ _content/topics.yml');
    if (missing.length) console.log('    ! ขาดในหน้าแอดมิน: ' + missing.join(', '));
    if (extra.length) console.log('    ! เกินมาในหน้าแอดมิน: ' + extra.join(', '));
    console.log('      แก้ตัวเลือก "หมวด" ใน admin/config.yml ให้ตรงกัน');
  }
}

/* ---------------------------------------------------------- main */

function main() {
  if (!fs.existsSync(SRC_DIR)) {
    console.error('ไม่พบโฟลเดอร์ ' + SRC_DIR);
    process.exit(1);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const files = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.md')).sort();
  const articles = [];
  const warnings = [];
  let skipped = 0;

  for (const f of files) {
    const raw = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
    const { meta, body } = parseFrontMatter(raw, f);

    if (meta.draft) { skipped++; console.log(`  - ข้าม (draft) ${f}`); continue; }

    for (const need of ['title', 'description', 'date', 'category']) {
      if (!meta[need]) throw new Error(`${f}: front matter ขาด "${need}"`);
    }
    if (!CATS[meta.category]) {
      throw new Error(`${f}: category "${meta.category}" ไม่มีอยู่จริง — ใช้ได้: ${Object.keys(CATS).join(', ')}`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) {
      throw new Error(`${f}: date ต้องเป็นรูปแบบ YYYY-MM-DD (ได้ "${meta.date}")`);
    }

    const slug = f.replace(/\.md$/, '');
    const { html, heads } = postProcess(fixPaths(marked.parse(body)));
    warnings.push(...checkImages(html, f));
    if (meta.cover) {
      const cp = path.join(ROOT, decodeURIComponent(coverPath(meta.cover)));
      if (!fs.existsSync(cp)) {
        warnings.push(`    ! ${f}: ไม่พบไฟล์รูปปก ${coverPath(meta.cover)}`);
      }
    }

    articles.push(Object.assign({}, meta, {
      slug, html, heads,
      minutes: readingTime(body),
      url: SITE.base + 'articles/' + slug + '.html'
    }));
  }

  /* ใหม่สุดขึ้นก่อน */
  articles.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

  for (const a of articles) {
    const related = articles.filter(r => r.category === a.category && r.slug !== a.slug).slice(0, 3);
    fs.writeFileSync(path.join(OUT_DIR, a.slug + '.html'), articlePage(a, related), 'utf8');
    console.log(`  + articles/${a.slug}.html  (${a.category}, อ่าน ${a.minutes} นาที)`);
  }

  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), indexPage(articles), 'utf8');

  /* หน้ารวมเครื่องมือ · โฟลเดอร์ tools/ มีหน้าเครื่องมือรายตัวอยู่แล้ว */
  const toolsDir = path.join(ROOT, 'tools');
  if (!fs.existsSync(toolsDir)) fs.mkdirSync(toolsDir, { recursive: true });
  fs.writeFileSync(path.join(toolsDir, 'index.html'), toolsIndexPage(), 'utf8');
  console.log('  + tools/index.html');

  /* หน้าหัวข้อความรู้ หัวข้อละหน้า รวมบทความในหมวดกับคลิปจากเพลย์ลิสต์ */
  const topicsDir = path.join(ROOT, 'topics');
  fs.mkdirSync(topicsDir, { recursive: true });
  for (const t of TOPIC_ITEMS) {
    fs.writeFileSync(path.join(topicsDir, t.code + '.html'), topicPage(t, articles), 'utf8');
    const n = countVideos(t);
    const m = articles.filter(a => a.category === t.code).length;
    console.log(`  + topics/${t.code}.html  (${m} บทความ, ${n} คลิป)`);
  }

  /* หน้ารับการสนับสนุน */
  if (SHOP.enabled) {
    const shopDir = path.join(ROOT, 'shop');
    fs.mkdirSync(shopDir, { recursive: true });
    fs.writeFileSync(path.join(shopDir, 'index.html'), shopPage(), 'utf8');

    const live = shopItems().length;
    const total = (SHOP.items || []).filter(it => it && it.enabled !== false).length;
    console.log(`  + shop/index.html  (${live} จาก ${total} รายการมีลิงก์จ่ายเงินแล้ว)`);
    if (live < total) {
      warnings.push(`    ! _content/shop.yml: ยังไม่ได้ใส่ลิงก์ Stripe อีก ${total - live} รายการ จึงยังไม่ขึ้นบนเว็บ`);
    }
  }

  writeSitemap(articles);
  buildHome(articles);

  if (warnings.length) {
    console.log('\nเรื่องที่ควรแก้');
    warnings.forEach(w => console.log(w));
  }

  checkAdminCategories();

  console.log(`\nเสร็จ: ${articles.length} บทความ${skipped ? ` (ข้าม draft ${skipped})` : ''}`);
  console.log('อัปเดตแล้ว: articles/index.html, sitemap.xml, index.html');
}

try {
  main();
} catch (e) {
  console.error('\nBUILD ล้มเหลว: ' + e.message + '\n');
  process.exit(1);
}
