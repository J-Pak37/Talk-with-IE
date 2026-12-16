# Talk-with-IE

เว็บไซต์รวบรวมเครื่องมือสำหรับชาว IE และเครื่องมือเกี่ยวกับงานโรงงานอุตสาหกรรม

เว็บจริง: <https://j-pak37.github.io/Talk-with-IE/>

## โครงไฟล์

| ไฟล์ | คืออะไร |
|---|---|
| `index.html` | หน้าแรก — เครื่องมือฟรี, แอป AppSheet, หัวข้อความรู้, ติดต่อ |
| `tools/vrp-solver.html` | VRP Solver บน Google Sheets — จัดเส้นทางส่งของ |
| `tools/cargo-loader.html` | Cargo Loader 3D — วางแผนจัดเรียงสินค้าเข้าตู้/ขึ้นรถ |
| `assets/` | `og-image.png` (การ์ดแชร์ 1200×630) และ favicon ทุกขนาด |
| `404.html` | หน้าไม่พบ |
| `vrp-solver.html` | ของเก่าที่ root เก็บไว้เป็น redirect ไป `tools/` |
| `robots.txt`, `sitemap.xml` | สำหรับ Search Engine |

## ดูในเครื่อง

```bash
python -m http.server 8765
```

แล้วเปิด <http://localhost:8765>

## เวลาแก้ URL ของเว็บ (เช่น ย้ายไปโดเมน .com)

ต้องแก้ URL ใน 5 ที่: `index.html`, `tools/vrp-solver.html`, `tools/cargo-loader.html`,
`sitemap.xml`, `robots.txt` แล้วเพิ่มไฟล์ `CNAME` ที่ root
