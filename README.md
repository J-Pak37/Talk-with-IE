# Talk-with-IE

เว็บไซต์รวบรวมเครื่องมือสำหรับชาว IE และเครื่องมือเกี่ยวกับงานโรงงานอุตสาหกรรม

เว็บจริง: <https://talkwithie.com/>

## โครงไฟล์

| ไฟล์ | คืออะไร |
|---|---|
| `index.html` | หน้าแรก — เครื่องมือฟรี, แอป AppSheet, หัวข้อความรู้, ติดต่อ |
| `tools/vrp-solver.html` | VRP Solver บน Google Sheets — จัดเส้นทางส่งของ |
| `tools/cargo-loader.html` | Cargo Loader 3D — วางแผนจัดเรียงสินค้าเข้าตู้/ขึ้นรถ |
| `assets/` | `og-image.png` (การ์ดแชร์ 1200×630), favicon, `site.css`, `article.css` |
| `404.html` | หน้าไม่พบ |
| `articles/` | หน้าบทความ **สร้างอัตโนมัติ ห้ามแก้ด้วยมือ** |
| `_content/articles/` | ต้นฉบับบทความเป็น Markdown — ที่เขียนจริงอยู่ตรงนี้ |
| `index.html` | หน้าแรก **สร้างอัตโนมัติ ห้ามแก้ด้วยมือ** |
| `_content/home.yml` | โครงหน้าแรก ลำดับส่วนต่าง ๆ |
| `_content/tools.yml` | การ์ดเครื่องมือและแอปบนหน้าแรก |
| `_content/topics.yml` | หัวข้อความรู้ และเป็นต้นทางของหมวดบทความ |
| `_content/about.yml` | กล่องเกี่ยวกับช่อง |
| `_build/icons.js` | ชุดไอคอนของการ์ดเครื่องมือ |
| `_build/partials/` | มาร์กอัปของแต่ละส่วนบนหน้าแรก |
| `_build/build.js` | ตัวสร้างหน้าบทความจาก Markdown |
| `_build/optimize-images.py` | ย่อรูปในบทความอัตโนมัติ |
| `admin/` | หน้าแอดมินสำหรับเขียนบทความผ่านเว็บ |
| `.github/workflows/` | สร้างหน้าบทความอัตโนมัติหลังแก้ผ่านหน้าแอดมิน |
| `vrp-solver.html` | ของเก่าที่ root เก็บไว้เป็น redirect ไป `tools/` |
| `robots.txt`, `sitemap.xml` | สำหรับ Search Engine |

## เขียนบทความใหม่

เขียนได้ 2 ทาง

**ทางที่ 1 — ผ่านหน้าแอดมิน** (ไม่ต้องเปิดคอม ใช้มือถือได้)
เข้า <https://talkwithie.com/admin/> ล็อกอินด้วยบัญชี GitHub
เขียนแล้วกด Publish ระบบสร้างหน้าเว็บให้เอง
ต้องตั้งค่าครั้งแรกก่อน ดู [ADMIN-SETUP.md](ADMIN-SETUP.md)

**ทางที่ 2 — เขียนในเครื่อง**

```bash
node _build/build.js
```

วิธีเขียนและช่องข้อมูลทั้งหมด อ่านที่ [_content/README.md](_content/README.md)

ทุกครั้งที่เพิ่มหรือแก้บทความ ต้องรันคำสั่งนี้ก่อน commit
ไม่งั้นหน้าเว็บจะยังเป็นของเก่า

## ดูในเครื่อง

```bash
python -m http.server 8765
```

แล้วเปิด <http://localhost:8765>

## เวลาแก้ URL ของเว็บ (เช่น ย้ายไปโดเมน .com)

แก้ `SITE.base` ใน `_build/build.js` แล้วรัน `node _build/build.js` ใหม่
จะอัปเดต `sitemap.xml` กับหน้าบทความทั้งหมดให้เอง

ที่เหลือต้องแก้ด้วยมือ: `index.html`, `tools/vrp-solver.html`,
`tools/cargo-loader.html`, `robots.txt` แล้วเพิ่มไฟล์ `CNAME` ที่ root
