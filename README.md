# Talk-with-IE

เว็บไซต์รวบรวมเครื่องมือสำหรับชาว IE และเครื่องมือเกี่ยวกับงานโรงงานอุตสาหกรรม

เว็บจริง: <https://j-pak37.github.io/Talk-with-IE/>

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
| `_build/build.js` | ตัวสร้างหน้าบทความจาก Markdown |
| `vrp-solver.html` | ของเก่าที่ root เก็บไว้เป็น redirect ไป `tools/` |
| `robots.txt`, `sitemap.xml` | สำหรับ Search Engine |

## เขียนบทความใหม่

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
