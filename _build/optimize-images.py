# -*- coding: utf-8 -*-
"""
optimize-images.py — ย่อรูปในบทความให้พอดีกับการแสดงผลจริง

ทำงานอัตโนมัติบน GitHub Actions หลังอัปโหลดรูปผ่านหน้าแอดมิน
รันเองก็ได้:  python _build/optimize-images.py

ทำอะไรบ้าง
  - รูปกว้างเกิน 1520 px  -> ย่อลงเหลือ 1520 px (หน้าเว็บแสดงจริงแค่ 760 px)
  - รูปทึบไม่มีพื้นหลังโปร่งใส -> แปลงเป็น JPEG ซึ่งเล็กกว่า PNG หลายเท่า
    แล้วแก้ลิงก์ในไฟล์ .md ให้ตรงกับชื่อใหม่
  - รูปที่มีพื้นหลังโปร่งใส -> คง PNG ไว้ ไม่แตะความโปร่งใส
  - รูปที่เคยย่อแล้ว -> ข้าม ไม่ย่อซ้ำให้ภาพเสียคุณภาพลงเรื่อย ๆ

ไฟล์ต้นฉบับก่อนย่อยังอยู่ใน git history เสมอ ย้อนดูได้
"""

import hashlib
import io as _io
import json
import os
import re
import sys
import urllib.parse

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
IMG_DIR = os.path.join(ROOT, 'assets', 'articles')
MD_DIR = os.path.join(ROOT, '_content', 'articles')
MANIFEST = os.path.join(os.path.dirname(__file__), 'optimized-images.json')

MAX_WIDTH = 1520      # 2 เท่าของความกว้างที่แสดงจริง เผื่อจอความละเอียดสูง
JPEG_QUALITY = 82
EXTS = ('.png', '.jpg', '.jpeg', '.webp')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load_manifest():
    try:
        with _io.open(MANIFEST, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def has_alpha(im):
    """รูปมีส่วนโปร่งใสที่ใช้งานจริงหรือเปล่า"""
    if im.mode in ('RGBA', 'LA'):
        alpha = im.getchannel('A')
        return alpha.getextrema()[0] < 255
    return im.mode == 'P' and 'transparency' in im.info


def encode(im, as_jpeg):
    buf = _io.BytesIO()
    if as_jpeg:
        im.convert('RGB').save(buf, 'JPEG', quality=JPEG_QUALITY,
                               optimize=True, progressive=True)
    else:
        im.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


def rewrite_links(old_name, new_name):
    """แก้ลิงก์รูปในไฟล์ .md ทุกไฟล์ รองรับทั้งชื่อตรง ๆ และชื่อที่ถูก encode"""
    forms = {old_name, urllib.parse.quote(old_name)}
    new_enc = urllib.parse.quote(new_name)
    changed = []
    for f in sorted(os.listdir(MD_DIR)):
        if not f.endswith('.md'):
            continue
        p = os.path.join(MD_DIR, f)
        with _io.open(p, encoding='utf-8') as fh:
            s = before = fh.read()
        for form in forms:
            s = s.replace(form, new_enc if form != old_name else new_name)
        if s != before:
            with _io.open(p, 'w', encoding='utf-8', newline='\n') as fh:
                fh.write(s)
            changed.append(f)
    return changed


def main():
    if not os.path.isdir(IMG_DIR):
        print('ไม่มีโฟลเดอร์ assets/articles ยังไม่มีรูปให้ย่อ')
        return

    manifest = load_manifest()
    files = sorted(f for f in os.listdir(IMG_DIR) if f.lower().endswith(EXTS))
    if not files:
        print('ยังไม่มีรูปในบทความ')
        return

    total_before = total_after = 0
    done = skipped = 0

    for name in files:
        path = os.path.join(IMG_DIR, name)
        with _io.open(path, 'rb') as fh:
            raw = fh.read()
        digest = sha(raw)

        if manifest.get(name) == digest:
            skipped += 1
            continue

        try:
            im = Image.open(_io.BytesIO(raw))
            im.load()
        except Exception as e:                      # noqa: BLE001
            print('  ! ข้าม %s (เปิดไม่ได้: %s)' % (name, e))
            continue

        keep_png = has_alpha(im)
        if im.width > MAX_WIDTH:
            im = im.resize((MAX_WIDTH, round(im.height * MAX_WIDTH / im.width)),
                           Image.LANCZOS)

        data = encode(im, as_jpeg=not keep_png)

        # ย่อแล้วไม่เล็กลงก็ไม่ต้องเปลี่ยน
        if len(data) >= len(raw):
            manifest[name] = digest
            skipped += 1
            continue

        base = os.path.splitext(name)[0]
        new_name = name if keep_png else base + '.jpg'
        if new_name != name and os.path.exists(os.path.join(IMG_DIR, new_name)):
            new_name = base + '-opt.jpg'

        with _io.open(os.path.join(IMG_DIR, new_name), 'wb') as fh:
            fh.write(data)

        note = ''
        if new_name != name:
            os.remove(path)
            manifest.pop(name, None)
            changed = rewrite_links(name, new_name)
            note = ' -> %s' % new_name
            if changed:
                note += ' (แก้ลิงก์ใน %s)' % ', '.join(changed)

        manifest[new_name] = sha(data)
        total_before += len(raw)
        total_after += len(data)
        done += 1
        print('  + %s%s  %.0f KB -> %.0f KB  (เล็กลง %.0f%%)'
              % (name, note, len(raw) / 1024, len(data) / 1024,
                 (1 - len(data) / len(raw)) * 100))

    # เก็บเฉพาะรูปที่ยังอยู่จริง
    alive = set(os.listdir(IMG_DIR))
    manifest = {k: v for k, v in manifest.items() if k in alive}
    with _io.open(MANIFEST, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2, sort_keys=True)

    if done:
        print('\nย่อ %d รูป  %.1f MB -> %.1f MB  (ประหยัด %.0f%%)'
              % (done, total_before / 1048576, total_after / 1048576,
                 (1 - total_after / total_before) * 100))
    else:
        print('ไม่มีรูปที่ต้องย่อ (ข้ามรูปที่ย่อแล้ว %d รูป)' % skipped)


if __name__ == '__main__':
    sys.exit(main())
