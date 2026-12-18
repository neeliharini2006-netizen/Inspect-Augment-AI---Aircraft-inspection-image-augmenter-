# InspectAugment AI — Aircraft Inspection Image Augmenter

**Domain:** Aviation · **Category:** Data Augmentation (Gen-AI project)

> Aircraft-component inspection models need to detect rare defects, but real defect images are scarce
> because rigorous maintenance schedules catch issues early. InspectAugment AI expands existing
> inspection images with realistic variations and synthetic defects, so rare-defect training coverage
> grows **without needing more real defective components**.

## Features

| Module | What it does |
|---|---|
| **Augmentation lab** | Flip, rotate/zoom, brightness/contrast, sensor noise, blur, hangar-lighting; generates 4–48 variants |
| **Synthetic defect injection** | Draws realistic cracks, corrosion, dents, scratches and **auto-labels** them (exact bounding boxes) |
| **Dataset export** | One-click `.zip` with images + YOLO-format labels, ready for model training |
| **AI defect detection** | Scans any image → bounding boxes, defect class, confidence, severity, anomaly heat-map |
| **Generative AI (DCGAN)** | Architecture diagram, live training monitor, synthetic defect patches (browser demo) + real PyTorch DCGAN in `ml/` |
| **Automatic inspection report** | Verdict, annotated image, findings table, recommended actions → print/PDF, HTML, JSON |

## Project structure

```
inspectaugment-ai/
├── index.html          ← the website (open this)
├── css/style.css       ← "Hangar HUD" dark aerospace theme
├── js/
│   ├── imaging.js      ← sample components, defect drawing, augmentation engine, ZIP writer
│   ├── detect.js       ← defect-detection engine
│   ├── gan.js          ← DCGAN demo (training animation + patch synthesis)
│   └── app.js          ← UI logic, report generator
└── ml/
    ├── dcgan_train.py  ← REAL DCGAN (PyTorch) – train / generate
    ├── make_patches.py ← converts the website's ZIP into DCGAN training data
    └── requirements.txt
```

## 1. Run the website in VS Code (no installation needed)

1. Unzip `inspectaugment-ai.zip`.
2. Open **VS Code → File → Open Folder…** → choose the `inspectaugment-ai` folder.
3. Pick **one** of these:
   - **Live Server (recommended):** install the extension *Live Server* (Ritwick Dey) → right-click `index.html` → **Open with Live Server**. Opens at `http://127.0.0.1:5500`.
   - **Python:** open the VS Code terminal (`Ctrl + ~`) and run `python -m http.server 8000`, then open `http://localhost:8000`.
   - **Simplest:** double-click `index.html` (opens in your browser; everything works from `file://`).

Use Chrome or Edge. Internet is only needed for the Google Fonts; without it the site falls back to system fonts.

## 2. Walk-through (what to click to get the output)

1. Click **▶ Run full demo** on the top banner to watch the whole pipeline run automatically. *Or do it step by step:*
2. **Augment** — choose a sample (fuselage / turbine blade / landing-gear strut) or **upload your own image**.
   Tune *Variation intensity*, *Number of variants*, and which defect types to inject → **⚙ Generate dataset**.
   Tick *Show auto-labels* to see the injected-defect boxes. **⬇ Download .zip** for images + YOLO labels.
3. **Detect** — click a variant in the gallery (it turns amber), set *Image to scan* to **Selected variant**
   (or **Source + injected defects**), then **◎ Run detection**. Toggle the **heat-map**; raise *sensitivity* to find fainter defects.
4. **DCGAN** — click **▶ Train DCGAN** and watch generator/discriminator losses and the patches sharpen
   epoch by epoch. Click a patch → **Paste a patch onto source image** → run detection to find it.
5. **Report** — enter aircraft ID and inspector → **☰ Generate report** → **🖨 Print / Save PDF**, **HTML** or **JSON**.

## 3. Train the REAL DCGAN (optional, Python)

```bash
cd ml
python -m venv venv
venv\Scripts\activate            # Windows   (Mac/Linux: source venv/bin/activate)
pip install -r requirements.txt

# 1. website → Augment → Download .zip   (save as inspectaugment_dataset.zip)
python make_patches.py --zip ../inspectaugment_dataset.zip --out patches
# 2. train (generate 48 variants with 4 defects/image first so there are enough patches)
python dcgan_train.py train --data patches --epochs 200 --out runs/dcgan
# 3. create new synthetic defect patches
python dcgan_train.py generate --weights runs/dcgan/generator.pt --n 64 --out synthetic
```

Outputs: `runs/dcgan/samples_epoch_XXX.png` (progress grids), `losses.csv`, `generator.pt`.
A GPU makes it faster, but 64×64 patches also train on CPU.

## 4. Honest notes (good to mention in your viva / report)

- **Detector:** the in-browser detector is a lightweight *classical computer-vision* pipeline
  (winsorised background subtraction + Sobel edges → robust threshold → region proposals → feature-based classifier).
  On the built-in synthetic samples it finds roughly 70 % of injected defects at the default sensitivity,
  with under one false alarm per image. It is **not** a trained neural network and will be less accurate on
  real photographs. To plug in a real model, train a YOLO/CNN on the exported ZIP, then replace the classifier step inside `IA.detect()` in `js/detect.js`.
- **DCGAN in the browser** is a *demonstration* (animated losses + procedurally generated patches) so the
  site works instantly and offline. The genuine DCGAN is `ml/dcgan_train.py`.
- Synthetic sample components are drawn procedurally; uploaded images are cover-cropped to 640×420.
- Educational prototype — not for airworthiness decisions.

## 5. Troubleshooting

| Problem | Fix |
|---|---|
| Fonts look plain | No internet → system fonts are used; everything still works |
| Download button does nothing | Allow downloads/pop-ups for the page in your browser |
| Nothing detected | Raise *Detection sensitivity*; low-contrast scratches are the hardest |
| `torch` install is slow/fails | Use the selector at pytorch.org for your OS (CPU build is fine) |
