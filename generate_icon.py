import os
from PIL import Image, ImageDraw, ImageFont

def create_app_icon():
    size = (256, 256)
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 1. Background rounded rectangle with gradient-like blue
    bg_color = (37, 99, 235, 255) # #2563eb
    corner_radius = 56
    draw.rounded_rectangle([(8, 8), (248, 248)], radius=corner_radius, fill=bg_color)

    # Inner subtle glow/border
    draw.rounded_rectangle([(10, 10), (246, 246)], radius=corner_radius, outline=(96, 165, 250, 180), width=4)

    # 2. Golden coin background
    coin_center = (128, 128)
    coin_radius = 72
    coin_bbox = [
        coin_center[0] - coin_radius, coin_center[1] - coin_radius,
        coin_center[0] + coin_radius, coin_center[1] + coin_radius
    ]
    # Gold outer rim
    draw.ellipse(coin_bbox, fill=(245, 158, 11, 255), outline=(217, 119, 6, 255), width=6)

    # Gold inner rim
    inner_radius = 58
    inner_bbox = [
        coin_center[0] - inner_radius, coin_center[1] - inner_radius,
        coin_center[0] + inner_radius, coin_center[1] + inner_radius
    ]
    draw.ellipse(inner_bbox, fill=(251, 191, 36, 255), outline=(245, 158, 11, 255), width=3)

    # 3. Draw currency text 'Rp' or '$'
    # Try using default font or drawing clean text/symbol
    try:
        font = ImageFont.truetype("arial.ttf", 64)
    except:
        font = ImageFont.load_default()

    # Draw "Rp" in the center with shadow
    text = "Rp"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = coin_center[0] - tw / 2
    ty = coin_center[1] - th / 2 - 4

    # Shadow
    draw.text((tx + 2, ty + 2), text, font=font, fill=(180, 83, 9, 255))
    # Main text
    draw.text((tx, ty), text, font=font, fill=(255, 255, 255, 255))

    # Save as ICO with multiple resolutions
    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    icon_path = os.path.join(os.path.dirname(__file__), "MyMoney_Planner_Icon_Besar.ico")
    img.save(icon_path, format="ICO", sizes=sizes)
    print("Icon created successfully at:", icon_path)

if __name__ == "__main__":
    create_app_icon()

