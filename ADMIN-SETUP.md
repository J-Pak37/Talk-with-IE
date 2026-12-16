# ตั้งค่าหน้าแอดมิน (ทำครั้งเดียว ~20 นาที)

หน้าแอดมินอยู่ที่ <https://j-pak37.github.io/Talk-with-IE/admin/>

ตอนนี้เปิดได้แล้วแต่ยังเข้าสู่ระบบไม่ได้ เพราะยังขาดตัวรับ login
เอกสารนี้คือขั้นตอนที่เหลือ ซึ่งต้องใช้บัญชีของคุณเอง ผมทำแทนไม่ได้

---

## ทำไมต้องมีตัวรับ login

GitHub ไม่ยอมให้เว็บที่ไม่มีเซิร์ฟเวอร์ขอ token เองตรง ๆ
ต้องมีตัวกลางเล็ก ๆ ที่ถือรหัสลับไว้แล้วคุยกับ GitHub แทน

เราจะใช้ **Cloudflare Workers** ทำหน้าที่นั้น ฟรี ไม่ต้องใส่บัตร
ตัวโปรแกรมเขาเขียนไว้ให้แล้ว เรากดใช้อย่างเดียว

**เรื่องความปลอดภัย** ใคร ๆ ก็เปิดหน้า `/admin/` ได้ แต่จะกดบันทึกได้ก็ต่อเมื่อ
บัญชี GitHub ที่ล็อกอินมีสิทธิ์ push เข้า repo นี้ ซึ่งตอนนี้มีคุณคนเดียว
คนตรวจสิทธิ์คือ GitHub ไม่ใช่โค้ดหน้าเว็บ จึงแก้ซอร์สหลบไม่ได้

---

## ขั้นที่ 1 — deploy ตัวรับ login

1. สมัคร Cloudflare ที่ <https://dash.cloudflare.com/sign-up> (ฟรี)
2. เปิด <https://github.com/sveltia/sveltia-cms-auth> แล้วกดปุ่ม **Deploy to Cloudflare Workers**
3. กดทำตามจนจบ จะได้ URL หน้าตาประมาณ

   ```
   https://sveltia-cms-auth.ชื่อบัญชีคุณ.workers.dev
   ```

**จด URL นี้ไว้** ต้องใช้อีกสองที่

---

## ขั้นที่ 2 — สร้าง GitHub OAuth App

1. เปิด <https://github.com/settings/developers> → **OAuth Apps** → **New OAuth App**
2. กรอกตามนี้

   | ช่อง | ใส่อะไร |
   |---|---|
   | Application name | `คุยกับไออี Admin` |
   | Homepage URL | `https://j-pak37.github.io/Talk-with-IE/` |
   | Authorization callback URL | `<URL ของ Worker>/callback` |

   ช่องสุดท้ายสำคัญมาก ต้องลงท้ายด้วย `/callback` เช่น
   `https://sveltia-cms-auth.xxx.workers.dev/callback`

3. กด Register แล้วจะได้ **Client ID**

   > ตอนกด Authorize ครั้งแรก GitHub จะบอกว่าขอสิทธิ์ **Public repositories** เท่านั้น
   > ถ้าขึ้นว่าขอสิทธิ์ repo ทั้งหมดรวมของส่วนตัว แสดงว่า `auth_scope: public_repo`
   > ใน `admin/config.yml` หายไป ให้ใส่กลับก่อนกดอนุญาต
4. กด **Generate a new client secret** แล้วคัดลอก **Client secret** ไว้ทันที
   เพราะมันจะแสดงครั้งเดียว ปิดหน้าแล้วดูย้อนไม่ได้

---

## ขั้นที่ 3 — ใส่รหัสลงใน Worker

กลับไปที่ Cloudflare → เปิด Worker ที่เพิ่ง deploy → **Settings** → **Variables and Secrets**

เพิ่ม 3 ตัวนี้

| ชื่อ | ค่า | ประเภท |
|---|---|---|
| `GITHUB_CLIENT_ID` | Client ID จากขั้นที่ 2 | Text |
| `GITHUB_CLIENT_SECRET` | Client secret จากขั้นที่ 2 | **Secret** |
| `ALLOWED_DOMAINS` | `j-pak37.github.io` | Text |

`ALLOWED_DOMAINS` คือรายชื่อเว็บที่อนุญาตให้ใช้ตัวรับ login ตัวนี้
ใส่ไว้กันคนอื่นเอา Worker ของคุณไปใช้

กด **Deploy** อีกครั้งหลังใส่ครบ

---

## ขั้นที่ 4 — บอกเว็บว่า Worker อยู่ที่ไหน

เปิดไฟล์ [`admin/config.yml`](admin/config.yml) แก้บรรทัดนี้

```yaml
  base_url: https://REPLACE-ME.workers.dev
```

เป็น URL จริงของ Worker แล้ว commit + push

```bash
git add admin/config.yml
git commit -m "ใส่ URL ของ Worker สำหรับเข้าสู่ระบบหน้าแอดมิน"
git push
```

รอ GitHub Pages build สักครู่ แล้วเปิด <https://j-pak37.github.io/Talk-with-IE/admin/>
กด **Sign in with GitHub** — ครั้งแรกจะมีหน้าขออนุญาต กด Authorize

---

## หลังตั้งค่าเสร็จ ใช้งานยังไง

1. เข้า `/admin/` ล็อกอินด้วยบัญชี GitHub ของคุณ
2. กด **บทความ** → **New บทความ**
3. กรอกฟอร์ม เขียนเนื้อหา ใส่ตารางและรูปด้วยปุ่มบนแถบเครื่องมือ
4. กด **Publish**

จากนั้นระบบจะทำต่อให้เองทั้งหมด

```
กด Publish
   ↓  CMS commit ไฟล์ .md เข้า _content/articles/
GitHub Actions เห็นว่า _content/ เปลี่ยน
   ↓  รัน node _build/build.js
   ↓  commit หน้า HTML, หน้ารวมบทความ, sitemap, บล็อกบทความล่าสุด
GitHub Pages build
   ↓
บทความขึ้นเว็บ (รวมแล้วประมาณ 1–3 นาที)
```

ไม่ต้องเปิดคอมพิวเตอร์ ไม่ต้องรันคำสั่งอะไรเลย จากมือถือก็ทำได้

---

## ถ้าติดปัญหา

| อาการ | สาเหตุที่เจอบ่อย |
|---|---|
| กด Sign in แล้วขึ้น Server Not Found | URL ของ Worker ใน `config.yml` กับใน callback URL ไม่ตรงกัน |
| ขึ้น redirect_uri mismatch | callback URL ใน GitHub OAuth App ลืมใส่ `/callback` ต่อท้าย |
| ล็อกอินผ่านแต่กด Publish แล้ว error | บัญชีที่ล็อกอินไม่มีสิทธิ์ push เข้า repo |
| บันทึกแล้วแต่เว็บไม่เปลี่ยน | ดูแท็บ **Actions** ใน repo ว่า workflow รันผ่านไหม |
| ขึ้นว่า "ยังตั้งค่าระบบเข้าสู่ระบบไม่เสร็จ" | ยังไม่ได้แก้ `base_url` ใน `admin/config.yml` |

---

## ถ้าวันหนึ่งย้ายไปโดเมน .com

ต้องแก้ 3 ที่

1. `ALLOWED_DOMAINS` ใน Cloudflare Worker — เพิ่มโดเมนใหม่
2. Homepage URL ใน GitHub OAuth App
3. `site_url` กับ `display_url` ใน `admin/config.yml`

callback URL ไม่ต้องแก้ เพราะชี้ไปที่ Worker ไม่ใช่เว็บ
