"""Builds demo/turnpot-demo.mp4 from phone screenshots (demo/frames) and narration (demo/audio).

Swap in your own voice: record 01.wav ... 14.wav (one per line of docs/demo-script.md)
into demo/audio, then run:  python demo/build_video.py
"""
import json, subprocess, wave, glob, os, textwrap
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.abspath(__file__))
FR = os.path.join(ROOT, "frames")
AU = os.path.join(ROOT, "audio")
TMP = os.path.join(ROOT, "build")
os.makedirs(TMP, exist_ok=True)
W, H = 1920, 1080

PAPER = (244, 238, 226)
CARD = (255, 250, 241)
INK = (28, 26, 22)
SOFT = (94, 87, 75)
INDIGO = (34, 48, 106)
DEEP = (22, 31, 72)
PALM = (217, 84, 30)
LINE = (222, 211, 192)

F = lambda name, size: ImageFont.truetype(os.path.join(ROOT, "fonts", name), size)
DISPLAY = lambda s: F("YoungSerif-Regular.ttf", s)
SANS = lambda s: F("SchibstedGrotesk.ttf", s)
MONO = lambda s: F("IBMPlexMono-Medium.ttf", s)

script = json.load(open(os.path.join(ROOT, "script.json"), encoding="utf-8"))
frames = sorted(glob.glob(os.path.join(FR, "*.png")))
def fr(tag):
    exact = os.path.join(FR, f"{tag}.png")
    return exact if os.path.exists(exact) else None

SCENES = {
    1: ("slide-title", []),
    2: ("Ajo, without the collector", ["landing", "features"]),
    3: ("Sign up with a fingerprint", ["signup"]),
    4: ("Your dashboard", ["dashboard"]),
    5: ("Start a circle, let it earn", ["create", "create-earn"]),
    6: ("Real names, real records", ["members"]),
    7: ("Pay in with one tap", ["round1", "paid-stamp"]),
    8: ("Pay for someone", ["payfor"]),
    9: ("Swap turns", ["swap-receipts"]),
    10: ("A miss is covered by the deposit", ["missed-covered"]),
    11: ("Reminders on WhatsApp and SMS", ["reminders"]),
    12: ("Skip your turn, lose the pot", ["forfeit-warning", "forfeit-card", "forfeit-receipts"]),
    13: ("Receipts anyone can check", ["receipts"]),
    14: ("The Savings Passport", ["passport"]),
    15: ("slide-tech", []),
    16: ("slide-close", []),
}


def dots(img, color, step=14, alpha=40):
    d = ImageDraw.Draw(img, "RGBA")
    for y in range(0, H, step):
        for x in range(0, W, step):
            d.point((x, y), fill=color + (alpha,))


def adire(img):
    d = ImageDraw.Draw(img, "RGBA")
    c = (51, 69, 143, 150)
    for y in range(0, H + 112, 112):
        for x in range(0, W + 112, 112):
            d.ellipse((x - 18, y - 18, x + 18, y + 18), outline=c, width=3)
            d.ellipse((x - 6, y - 6, x + 6, y + 6), outline=c, width=3)
            d.line((x + 56 - 24, y + 56 - 24, x + 56 + 24, y + 56 + 24), fill=c, width=3)
            d.line((x + 56 + 24, y + 56 - 24, x + 56 - 24, y + 56 + 24), fill=c, width=3)


def ring_mark(d, cx, cy, r, ink=CARD):
    import math
    for i in range(8):
        a = math.radians(-90 + 45 * i)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        rr = r * 0.22
        d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=PALM if i == 0 else ink)
    d.ellipse((cx - r * 0.3, cy - r * 0.3, cx + r * 0.3, cy + r * 0.3), fill=ink)


def wrap(d, text, font, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=font) <= width:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def phone_scene(shot, title, caption, idx):
    img = Image.new("RGB", (W, H), PAPER)
    dots(img, SOFT, 12, 28)
    d = ImageDraw.Draw(img)
    # phone
    ph = Image.open(shot).convert("RGB")
    ph_h = 940
    ph_w = round(ph.width * ph_h / ph.height)
    ph = ph.resize((ph_w, ph_h), Image.LANCZOS)
    bez = 18
    px, py = 250, (H - ph_h) // 2
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((px - bez + 10, py - bez + 24, px + ph_w + bez + 10, py + ph_h + bez + 24), 70, fill=(28, 26, 22, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(24))
    img.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((px - bez, py - bez, px + ph_w + bez, py + ph_h + bez), 64, fill=(20, 19, 17))
    mask = Image.new("L", ph.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, ph_w, ph_h), 48, fill=255)
    img.paste(ph, (px, py), mask)
    # text column
    tx = px + ph_w + bez + 140
    tw = W - tx - 140
    d.text((tx, 300), f"{idx:02d}", font=MONO(26), fill=PALM)
    y = 345
    for line in wrap(d, title, DISPLAY(68), tw):
        d.text((tx, y), line, font=DISPLAY(68), fill=INK)
        y += 82
    y += 24
    d.line((tx, y, tx + tw, y), fill=LINE, width=3)
    y += 34
    for line in wrap(d, caption, SANS(34), tw):
        d.text((tx, y), line, font=SANS(34), fill=SOFT)
        y += 50
    # brand
    ring_mark(d, tx + 18, H - 110, 16, ink=INDIGO)
    d.text((tx + 48, H - 130), "Turnpot", font=DISPLAY(34), fill=INDIGO)
    d.text((tx + 210, H - 122), "Stellar testnet · test USDC, no value", font=MONO(20), fill=SOFT)
    return img


def slide(kind, caption):
    img = Image.new("RGB", (W, H), DEEP)
    adire(img)
    d = ImageDraw.Draw(img)
    if kind == "slide-title" or kind == "slide-close":
        ring_mark(d, 220, 260, 60)
        d.text((180, 380), "Turnpot", font=DISPLAY(150), fill=CARD)
        d.text((186, 570), "Your turn at the pot, kept honest.", font=SANS(54), fill=CARD)
        d.text((186, 660), "Ajo · Esusu · Adashi · Susu, on Stellar", font=MONO(30), fill=(200, 205, 230))
        if kind == "slide-close":
            d.text((186, 820), "turnpot-app.vercel.app", font=MONO(40), fill=(255, 190, 160))
            d.text((186, 880), "github.com/IykeSol/AjoCircle", font=MONO(32), fill=(200, 205, 230))
        else:
            y = 800
            for line in wrap(d, "Millions save through Ajo. It works, until the collector disappears.", SANS(36), 1400):
                d.text((186, y), line, font=SANS(36), fill=(220, 222, 238))
                y += 50
    else:
        d.text((180, 140), "Under the hood", font=DISPLAY(96), fill=CARD)
        rows = [
            ("Soroban contract", "Deposits, payouts, swaps, forfeits, Savings Passport. 32 tests pass."),
            ("Passkey smart accounts", "OpenZeppelin accounts via smart-account-kit. WebAuthn checked on-chain."),
            ("Earn while you wait", "Waiting money supplied to Blend's lending pool; interest split equally."),
            ("Sponsored fees, no backend", "A Vercel function pays fees and only signs for Turnpot. No database."),
        ]
        y = 310
        for k, v in rows:
            d.text((186, y), k, font=SANS(44), fill=(255, 190, 160))
            d.text((186, y + 58), v, font=SANS(34), fill=(220, 222, 238))
            y += 160
    return img


def wav_len(p):
    with wave.open(p) as w:
        return w.getnframes() / w.getframerate()


segs = []
for num, _screen, vo in script:
    title, shots = SCENES[num]
    audio = os.path.join(AU, f"{num:02d}.wav")
    dur = wav_len(audio) + 0.8
    imgs = []
    if title.startswith("slide"):
        imgs = [slide(title, vo)]
    else:
        avail = [fr(t) for t in shots if fr(t)]
        if not avail:
            print("missing frames for scene", num, shots)
            avail = [frames[0]]
        imgs = [phone_scene(a, title, vo, num) for a in avail]
    per = dur / len(imgs)
    listfile = os.path.join(TMP, f"s{num:02d}.txt")
    with open(listfile, "w") as lf:
        for i, im in enumerate(imgs):
            p = os.path.join(TMP, f"s{num:02d}_{i}.png")
            im.save(p)
            lf.write(f"file '{p}'\nduration {per:.3f}\n")
        lf.write(f"file '{p}'\n")
    out = os.path.join(TMP, f"s{num:02d}.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", listfile,
        "-i", audio,
        "-filter_complex", f"[0:v]fps=30,format=yuv420p,fade=t=in:st=0:d=0.25[v];[1:a]adelay=300|300,apad,atrim=0:{dur:.3f}[a]",
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
        "-t", f"{dur:.3f}", out,
    ], check=True)
    segs.append(out)
    print(f"scene {num:02d} {dur:5.1f}s {title}")

concat = os.path.join(TMP, "all.txt")
with open(concat, "w") as f:
    for s in segs:
        f.write(f"file '{s}'\n")
final = os.path.join(ROOT, "turnpot-demo.mp4")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", "-movflags", "+faststart", final], check=True)
total = sum(wav_len(os.path.join(AU, f"{n:02d}.wav")) + 0.8 for n, _, _ in script)
print(f"wrote {final} ({total:.0f}s)")
