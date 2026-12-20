/* ============================================================
   fetch-youtube.js — ดึงรายการคลิปจากเพลย์ลิสต์ใน YouTube
   วิธีใช้:  node _build/fetch-youtube.js
   อ่าน :  _content/topics.yml  (ช่อง playlists ของแต่ละหัวข้อ)
   เขียน:  _content/youtube.json

   ใช้ feed สาธารณะที่ YouTube เปิดให้ทุกเพลย์ลิสต์ จึงไม่ต้องใช้คีย์ API
   ไม่มีโควตา ไม่ต้องเก็บความลับไว้ใน GitHub

   แยกเป็นคนละไฟล์กับ build.js เพราะ build ต้องทำงานได้แม้ไม่มีเน็ต
   ไฟล์ youtube.json จึงเก็บเข้า git ไปด้วย ใช้เป็นข้อมูลสำรอง
   ============================================================ */

const fs = require('fs');
const path = require('path');
const yaml = require('./js-yaml.min.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '_content', 'youtube.json');

/* feed ให้ 15 คลิปล่าสุดต่อเพลย์ลิสต์ เป็นเพดานของ YouTube เอง
   เพลย์ลิสต์ที่ยาวกว่านี้จึงได้ไม่ครบ หน้าเว็บจะมีลิงก์ไปดูทั้งเพลย์ลิสต์ */
const FEED = id => `https://www.youtube.com/feeds/videos.xml?playlist_id=${id}`;
const TIMEOUT = 20000;

const unxml = s => String(s == null ? '' : s)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&');

const pick = (block, tag) => {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? unxml(m[1].trim()) : '';
};

/** แกะ XML ของ feed ออกมาเป็นรายการคลิป */
function parseFeed(xml) {
  /* ชื่อเพลย์ลิสต์คือ <title> ตัวแรก ซึ่งอยู่นอก <entry> */
  const head = xml.split('<entry>')[0];
  const videos = [];

  for (const chunk of xml.split('<entry>').slice(1)) {
    const block = chunk.split('</entry>')[0];
    const id = pick(block, 'yt:videoId');
    if (!id) continue;

    const views = block.match(/<media:statistics views="(\d+)"/);
    videos.push({
      id,
      title: pick(block, 'media:title') || pick(block, 'title'),
      /* เก็บแค่วันที่ เวลาไม่ได้ใช้ และทำให้ diff ใน git ขยับโดยไม่จำเป็น */
      published: (pick(block, 'published') || '').slice(0, 10),
      views: views ? Number(views[1]) : null
    });
  }

  return { title: pick(head, 'title'), videos };
}

async function fetchPlaylist(id) {
  const res = await fetch(FEED(id), {
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'user-agent': 'talkwithie-site-build' }
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);

  const out = parseFeed(await res.text());
  if (!out.videos.length) throw new Error('feed ไม่มีคลิปเลย');
  return out;
}

async function main() {
  const topicsFile = path.join(ROOT, '_content', 'topics.yml');
  const topics = (yaml.load(fs.readFileSync(topicsFile, 'utf8')) || {}).items || [];

  /* เพลย์ลิสต์เดียวกันอาจอยู่ในหลายหัวข้อ ดึงครั้งเดียวพอ */
  const ids = [];
  for (const t of topics) {
    for (const p of (t.playlists || [])) {
      const id = typeof p === 'string' ? p : (p && p.id);
      if (id && !ids.includes(id)) ids.push(id);
    }
  }

  if (!ids.length) {
    console.log('ยังไม่มีเพลย์ลิสต์ใน _content/topics.yml — ไม่มีอะไรให้ดึง');
    return;
  }

  /* ของเดิมใช้เป็นตัวสำรอง ถ้าดึงอันไหนไม่ได้จะคงของเดิมไว้
     ดีกว่าปล่อยให้คลิปหายไปจากเว็บเพราะเน็ตสะดุดรอบเดียว */
  let old = {};
  if (fs.existsSync(OUT)) {
    try { old = (JSON.parse(fs.readFileSync(OUT, 'utf8')) || {}).playlists || {}; }
    catch (e) { console.log('อ่านไฟล์เดิมไม่ได้ จะสร้างใหม่ -> ' + e.message); }
  }

  const playlists = {};
  let failed = 0;

  for (const id of ids) {
    try {
      const data = await fetchPlaylist(id);
      playlists[id] = {
        title: data.title,
        url: 'https://www.youtube.com/playlist?list=' + id,
        videos: data.videos
      };
      console.log(`  + ${id}  ${data.videos.length} คลิป  ${data.title}`);
    } catch (e) {
      failed++;
      if (old[id]) {
        playlists[id] = old[id];
        console.log(`  ! ${id} ดึงไม่ได้ (${e.message}) — ใช้ของเดิม ${old[id].videos.length} คลิป`);
      } else {
        console.log(`  ! ${id} ดึงไม่ได้ (${e.message}) — ยังไม่เคยมีข้อมูลเดิม ข้ามไป`);
      }
    }
  }

  if (!Object.keys(playlists).length) {
    console.log('\nดึงไม่ได้สักเพลย์ลิสต์ ไม่เขียนทับไฟล์เดิม');
    process.exit(1);
  }

  /* เรียงคีย์ให้คงที่ ไม่งั้น diff ใน git จะขยับทั้งไฟล์ทุกครั้งที่ดึง */
  const sorted = {};
  for (const id of Object.keys(playlists).sort()) sorted[id] = playlists[id];

  fs.writeFileSync(OUT, JSON.stringify({ playlists: sorted }, null, 2) + '\n', 'utf8');

  const total = Object.values(sorted).reduce((n, p) => n + p.videos.length, 0);
  console.log(`\nเขียน _content/youtube.json แล้ว: ${Object.keys(sorted).length} เพลย์ลิสต์ ${total} คลิป`);
  if (failed) console.log(`ดึงไม่สำเร็จ ${failed} เพลย์ลิสต์`);
}

main().catch(e => {
  console.error('\nดึงคลิปจาก YouTube ล้มเหลว: ' + e.message + '\n');
  process.exit(1);
});
