"""
DCGAN for synthesising aircraft-defect patches (64x64 RGB)
==========================================================
Real, trainable counterpart of the "DCGAN" section of the website.

Train:
    python dcgan_train.py train --data patches --epochs 100 --out runs/dcgan
Generate with a trained generator:
    python dcgan_train.py generate --weights runs/dcgan/generator.pt --n 64 --out synthetic

--data must be an ImageFolder layout:   patches/<class_name>/*.png
(create it from the website's ZIP with make_patches.py)
"""
import argparse
import csv
import os

import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torchvision import datasets, transforms, utils as vutils

NZ, NGF, NDF, NC = 100, 64, 64, 3          # latent size, feature maps, channels


class Generator(nn.Module):
    """noise z (100x1x1)  ->  fake defect patch (3x64x64)"""

    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(
            nn.ConvTranspose2d(NZ, NGF * 8, 4, 1, 0, bias=False), nn.BatchNorm2d(NGF * 8), nn.ReLU(True),      # 4x4x512
            nn.ConvTranspose2d(NGF * 8, NGF * 4, 4, 2, 1, bias=False), nn.BatchNorm2d(NGF * 4), nn.ReLU(True),  # 8x8x256
            nn.ConvTranspose2d(NGF * 4, NGF * 2, 4, 2, 1, bias=False), nn.BatchNorm2d(NGF * 2), nn.ReLU(True),  # 16x16x128
            nn.ConvTranspose2d(NGF * 2, NGF, 4, 2, 1, bias=False), nn.BatchNorm2d(NGF), nn.ReLU(True),          # 32x32x64
            nn.ConvTranspose2d(NGF, NC, 4, 2, 1, bias=False), nn.Tanh(),                                        # 64x64x3
        )

    def forward(self, z):
        return self.net(z)


class Discriminator(nn.Module):
    """patch (3x64x64)  ->  probability that it is a REAL defect patch"""

    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(NC, NDF, 4, 2, 1, bias=False), nn.LeakyReLU(0.2, True),                                   # 32x32x64
            nn.Conv2d(NDF, NDF * 2, 4, 2, 1, bias=False), nn.BatchNorm2d(NDF * 2), nn.LeakyReLU(0.2, True),     # 16x16x128
            nn.Conv2d(NDF * 2, NDF * 4, 4, 2, 1, bias=False), nn.BatchNorm2d(NDF * 4), nn.LeakyReLU(0.2, True), # 8x8x256
            nn.Conv2d(NDF * 4, NDF * 8, 4, 2, 1, bias=False), nn.BatchNorm2d(NDF * 8), nn.LeakyReLU(0.2, True), # 4x4x512
            nn.Conv2d(NDF * 8, 1, 4, 1, 0, bias=False), nn.Sigmoid(),
        )

    def forward(self, x):
        return self.net(x).view(-1)


def init_weights(m):
    name = m.__class__.__name__
    if "Conv" in name:
        nn.init.normal_(m.weight, 0.0, 0.02)
    elif "BatchNorm" in name:
        nn.init.normal_(m.weight, 1.0, 0.02)
        nn.init.constant_(m.bias, 0)


def pick_device(arg):
    if arg != "auto":
        return torch.device(arg)
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def train(a):
    dev = pick_device(a.device)
    tfm = transforms.Compose([
        transforms.Resize(64), transforms.CenterCrop(64),
        transforms.RandomHorizontalFlip(), transforms.RandomVerticalFlip(),
        transforms.ToTensor(), transforms.Normalize((0.5,) * 3, (0.5,) * 3),
    ])
    data = datasets.ImageFolder(a.data, transform=tfm)
    if len(data) == 0:
        raise SystemExit(f"No images found in {a.data}")
    loader = DataLoader(data, batch_size=a.batch, shuffle=True, num_workers=a.workers, drop_last=len(data) > a.batch)
    print(f"{len(data)} training patches · classes: {data.classes} · device: {dev}")

    G, D = Generator().to(dev), Discriminator().to(dev)
    G.apply(init_weights)
    D.apply(init_weights)
    bce = nn.BCELoss()
    optG = torch.optim.Adam(G.parameters(), lr=a.lr, betas=(0.5, 0.999))
    optD = torch.optim.Adam(D.parameters(), lr=a.lr, betas=(0.5, 0.999))
    fixed = torch.randn(64, NZ, 1, 1, device=dev)

    os.makedirs(a.out, exist_ok=True)
    log = open(os.path.join(a.out, "losses.csv"), "w", newline="")
    wr = csv.writer(log)
    wr.writerow(["epoch", "loss_D", "loss_G", "D(x)", "D(G(z))"])

    for ep in range(1, a.epochs + 1):
        sd = sg = sx = sz = n = 0
        for real, _ in loader:
            real = real.to(dev)
            b = real.size(0)
            ones, zeros = torch.ones(b, device=dev), torch.zeros(b, device=dev)

            # 1) train Discriminator: maximise log D(x) + log(1 - D(G(z)))
            D.zero_grad()
            out_real = D(real)
            lr_ = bce(out_real, ones)
            fake = G(torch.randn(b, NZ, 1, 1, device=dev))
            out_fake = D(fake.detach())
            lf_ = bce(out_fake, zeros)
            (lr_ + lf_).backward()
            optD.step()

            # 2) train Generator: maximise log D(G(z))
            G.zero_grad()
            out_g = D(fake)
            lg = bce(out_g, ones)
            lg.backward()
            optG.step()

            sd += (lr_ + lf_).item(); sg += lg.item(); sx += out_real.mean().item(); sz += out_fake.mean().item(); n += 1

        wr.writerow([ep, round(sd / n, 4), round(sg / n, 4), round(sx / n, 4), round(sz / n, 4)])
        log.flush()
        print(f"epoch {ep:3d}/{a.epochs}  loss_D {sd / n:.3f}  loss_G {sg / n:.3f}  D(x) {sx / n:.2f}  D(G(z)) {sz / n:.2f}")
        if ep % a.sample_every == 0 or ep == a.epochs:
            G.eval()
            with torch.no_grad():
                vutils.save_image(G(fixed), os.path.join(a.out, f"samples_epoch_{ep:03d}.png"), normalize=True, value_range=(-1, 1), nrow=8)
            G.train()
            torch.save(G.state_dict(), os.path.join(a.out, "generator.pt"))
            torch.save(D.state_dict(), os.path.join(a.out, "discriminator.pt"))
    log.close()
    print("Done. Sample grids + generator.pt saved in", a.out)


def generate(a):
    dev = pick_device(a.device)
    G = Generator().to(dev)
    G.load_state_dict(torch.load(a.weights, map_location=dev))
    G.eval()
    os.makedirs(a.out, exist_ok=True)
    with torch.no_grad():
        imgs = G(torch.randn(a.n, NZ, 1, 1, device=dev))
    for i, im in enumerate(imgs):
        vutils.save_image(im, os.path.join(a.out, f"synthetic_{i:04d}.png"), normalize=True, value_range=(-1, 1))
    print(f"Saved {a.n} synthetic defect patches to {a.out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    t = sub.add_parser("train")
    t.add_argument("--data", required=True, help="ImageFolder root, e.g. patches/")
    t.add_argument("--epochs", type=int, default=100)
    t.add_argument("--batch", type=int, default=64)
    t.add_argument("--lr", type=float, default=2e-4)
    t.add_argument("--workers", type=int, default=0)
    t.add_argument("--sample-every", type=int, default=5)
    t.add_argument("--out", default="runs/dcgan")
    t.add_argument("--device", default="auto")
    t.set_defaults(fn=train)

    g = sub.add_parser("generate")
    g.add_argument("--weights", required=True)
    g.add_argument("--n", type=int, default=64)
    g.add_argument("--out", default="synthetic")
    g.add_argument("--device", default="auto")
    g.set_defaults(fn=generate)

    args = ap.parse_args()
    args.fn(args)
