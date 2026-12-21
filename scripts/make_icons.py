"""AI Sohbet icin uygulama ikonlarini uretir (build/icon.png, build/icon.ico, build/tray.png)."""
import os

try:
    from PIL import Image, ImageDraw
except ImportError:
    raise SystemExit("PIL (Pillow) bulunamadi. once: pip install pillow")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")
os.makedirs(BUILD, exist_ok=True)

SIZE = 512
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

# Dikey gradyan (indigo -> mor)
grad = Image.new("RGBA", (SIZE, SIZE))
d = ImageDraw.Draw(grad)
c1 = (79, 70, 229)
c2 = (139, 92, 246)
for y in range(SIZE):
    t = y / (SIZE - 1)
    color = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3)) + (255,)
    d.line([(0, y), (SIZE, y)], fill=color)

mask = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(mask).rounded_rectangle([16, 16, SIZE - 16, SIZE - 16], radius=110, fill=255)
img.paste(grad, (0, 0), mask)

# Beyaz konusma balonu
d2 = ImageDraw.Draw(img)
d2.rounded_rectangle([112, 150, 400, 330], radius=60, fill=(255, 255, 255, 255))
d2.polygon([(160, 325), (230, 330), (148, 395)], fill=(255, 255, 255, 255))
# Balon icinde uc nokta
for cx in (185, 256, 327):
    d2.ellipse([cx - 16, 224, cx + 16, 256], fill=(99, 102, 241, 255))

img.save(os.path.join(BUILD, "icon.png"))
img.resize((256, 256), Image.LANCZOS).save(
    os.path.join(BUILD, "icon.ico"),
    sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
)
img.resize((32, 32), Image.LANCZOS).save(os.path.join(BUILD, "tray.png"))
print("ikonlar uretildi:", BUILD)
