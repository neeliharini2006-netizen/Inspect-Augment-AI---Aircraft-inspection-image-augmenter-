"""
Turn the website's dataset ZIP (images/ + YOLO labels/) into a DCGAN training set.

    python make_patches.py --zip inspectaugment_dataset.zip --out patches

Result:  patches/crack/*.png, patches/corrosion/*.png, patches/dent/*.png, patches/scratch/*.png
(every labelled defect cropped, padded and resized to 64x64)
"""
import argparse
import io
import os
import zipfile

from PIL import Image


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True, help="dataset zip downloaded from the website")
    ap.add_argument("--out", default="patches")
    ap.add_argument("--pad", type=float, default=0.25, help="extra context around each box (fraction)")
    a = ap.parse_args()

    z = zipfile.ZipFile(a.zip)
    classes = z.read("classes.txt").decode().split()
    for c in classes:
        os.makedirs(os.path.join(a.out, c), exist_ok=True)

    count = 0
    for name in sorted(n for n in z.namelist() if n.startswith("labels/") and n.endswith(".txt")):
        stem = os.path.splitext(os.path.basename(name))[0]
        lines = [l for l in z.read(name).decode().splitlines() if l.strip()]
        if not lines:
            continue
        img = Image.open(io.BytesIO(z.read(f"images/{stem}.png"))).convert("RGB")
        W, H = img.size
        for k, line in enumerate(lines):
            c, xc, yc, w, h = line.split()
            xc, yc, w, h = float(xc) * W, float(yc) * H, float(w) * W, float(h) * H
            side = max(w, h) * (1 + a.pad)                      # square crop keeps the defect un-distorted
            box = (int(xc - side / 2), int(yc - side / 2), int(xc + side / 2), int(yc + side / 2))
            patch = img.crop(box).resize((64, 64), Image.LANCZOS)
            patch.save(os.path.join(a.out, classes[int(c)], f"{stem}_{k}.png"))
            count += 1
    print(f"Saved {count} defect patches to {a.out}/")


if __name__ == "__main__":
    main()
