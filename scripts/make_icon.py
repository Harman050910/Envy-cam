"""Generate Envy Cam app icon (lime rounded square + camera glyph) as .ico + .png."""
from PIL import Image, ImageDraw

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Lime rounded-square background
d.rounded_rectangle([8, 8, S - 8, S - 8], radius=120, fill=(200, 243, 29, 255))

# Dark camera body
d.rounded_rectangle([106, 176, 406, 360], radius=48, fill=(7, 9, 13, 255))
# Viewfinder bump
d.rounded_rectangle([196, 138, 316, 196], radius=20, fill=(7, 9, 13, 255))
# Lens (concentric)
d.ellipse([196, 206, 316, 326], fill=(56, 225, 255, 255))
d.ellipse([216, 226, 296, 306], fill=(7, 9, 13, 255))
d.ellipse([236, 246, 276, 286], fill=(200, 243, 29, 255))
# Flash dot + REC dot
d.ellipse([352, 208, 378, 234], fill=(255, 255, 255, 255))
d.ellipse([134, 208, 160, 234], fill=(255, 59, 92, 255))

img.save("electron/icon.png")
img.save("electron/icon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("icon written")
