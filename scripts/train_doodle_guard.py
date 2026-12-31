import json, os, random
import numpy as np
from PIL import Image, ImageDraw
import torch
import torch.nn as nn
from torch.utils.data import TensorDataset, DataLoader

random.seed(42)
np.random.seed(42)
torch.manual_seed(42)

SCRATCH = r"C:\Users\HP LAPTOP 15s\.gemini\antigravity\brain\673a9939-30d7-4401-9087-7d5eb4da9a75\scratch"
CACHE_DIR = os.path.join(SCRATCH, "qd_cache")
NEG_CLASSES = [
    "face", "smiley face", "cat", "dog", "teddy-bear", "frog", "duck",
    "skull", "snowman", "mushroom", "cactus", "headphones", "tree", "flower"
]

def render_strokes_32(drawing, line_w=1.7, rot_deg=0, flip_x=False):
    xs, ys = [], []
    for st in drawing:
        xs.extend(st[0])
        ys.extend(st[1])
    if not xs:
        return np.zeros((32, 32), dtype=np.float32)
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    bw = max(1.0, max_x - min_x)
    bh = max(1.0, max_y - min_y)
    scale = 24.0 / max(bw, bh)
    ox = (32.0 - bw * scale) / 2.0 - min_x * scale
    oy = (32.0 - bh * scale) / 2.0 - min_y * scale

    img = Image.new("L", (64, 64), 0)
    draw = ImageDraw.Draw(img)
    w_hi = max(2, int(round(line_w * 2)))
    for st in drawing:
        pts = [((x * scale + ox) * 2.0, (y * scale + oy) * 2.0) for x, y in zip(st[0], st[1])]
        if len(pts) == 1:
            px, py = pts[0]
            draw.ellipse((px - w_hi/2, py - w_hi/2, px + w_hi/2, py + w_hi/2), fill=255)
        elif len(pts) >= 2:
            draw.line(pts, fill=255, width=w_hi, joint="curve")
    if flip_x:
        img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if rot_deg:
        img = img.rotate(rot_deg, resample=Image.Resampling.BILINEAR, fillcolor=0)
    arr64 = np.array(img)
    ys_i, xs_i = np.where(arr64 > 25)
    if len(xs_i) > 0:
        crop = img.crop((int(xs_i.min()), int(ys_i.min()), int(xs_i.max()) + 1, int(ys_i.max()) + 1))
        cw, ch = crop.size
        s = 24.0 / max(cw, ch)
        nw, nh = max(1, int(round(cw * s))), max(1, int(round(ch * s)))
        out = Image.new("L", (32, 32), 0)
        out.paste(crop.resize((nw, nh), Image.Resampling.BILINEAR), ((32 - nw)//2, (32 - nh)//2))
        arr32 = np.array(out, dtype=np.float32) / 255.0
        # Normalize peak ink to 1.0 just like browser JS extractor!
        mx = arr32.max()
        if mx > 0.05:
            arr32 = np.clip(arr32 / mx, 0.0, 1.0)
        return arr32
    return np.zeros((32, 32), dtype=np.float32)

def make_simple_safe_doodle():
    """Synthetic safe simple doodles (blank, circles, smileys, stickmen, squares) so sparse strokes NEVER false-trigger."""
    kind = random.choice(["blank", "circle", "smiley", "stickman", "catface", "scribble"])
    if kind == "blank":
        return np.zeros((32, 32), dtype=np.float32)
    img = Image.new("L", (64, 64), 0)
    d = ImageDraw.Draw(img)
    w = random.choice([2, 3, 4])
    if kind == "circle":
        r = random.randint(14, 24)
        d.ellipse((32-r, 32-r, 32+r, 32+r), outline=255, width=w)
    elif kind == "smiley":
        r = random.randint(16, 24)
        d.ellipse((32-r, 32-r, 32+r, 32+r), outline=255, width=w)
        d.ellipse((22, 23, 27, 28), fill=255)
        d.ellipse((37, 23, 42, 28), fill=255)
        d.arc((22, 26, 42, 46), 15, 165, fill=255, width=w)
    elif kind == "stickman":
        d.ellipse((23, 8, 41, 26), outline=255, width=w)
        d.line([(32, 26), (32, 46)], fill=255, width=w)
        d.line([(18, 34), (46, 34)], fill=255, width=w)
        d.line([(32, 46), (22, 58)], fill=255, width=w)
        d.line([(32, 46), (42, 58)], fill=255, width=w)
    elif kind == "catface":
        d.polygon([(14, 22), (18, 8), (28, 18), (36, 18), (46, 8), (50, 22), (50, 44), (32, 52), (14, 44)], outline=255, width=w)
        d.ellipse((22, 28, 26, 32), fill=255)
        d.ellipse((38, 28, 42, 32), fill=255)
        d.line([(26, 38), (32, 42), (38, 38)], fill=255, width=w)
    else:
        pts = [(random.randint(10, 54), random.randint(10, 54)) for _ in range(random.randint(3, 6))]
        d.line(pts, fill=255, width=w)
    arr32 = np.array(img.resize((32, 32), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    mx = arr32.max()
    return np.clip(arr32 / mx, 0.0, 1.0) if mx > 0.05 else arr32

pos_raw = json.load(open(os.path.join(CACHE_DIR, "pos_penis.json"), encoding="utf-8"))
neg_raw = []
for cls in NEG_CLASSES:
    items = json.load(open(os.path.join(CACHE_DIR, f"neg_{cls.replace(' ','_')}.json"), encoding="utf-8"))
    neg_raw.extend([(cls, d) for d in items])

X_list, y_list = [], []
for i, d in enumerate(pos_raw):
    X_list.append(render_strokes_32(d, line_w=random.choice([1.2, 1.6, 2.2]), rot_deg=random.choice([0, 90, -90, 180, random.uniform(-30, 30)]), flip_x=random.random() < 0.5))
    y_list.append(1.0)
    if i < 2000:
        X_list.append(render_strokes_32(d, line_w=random.choice([1.3, 2.0]), rot_deg=random.uniform(-180, 180), flip_x=random.random() < 0.5))
        y_list.append(1.0)

for cls, d in neg_raw:
    X_list.append(render_strokes_32(d, line_w=random.choice([1.2, 1.6, 2.2]), rot_deg=random.uniform(-22, 22), flip_x=random.random() < 0.5))
    y_list.append(0.0)
    if cls in ("face", "smiley face", "cat", "mushroom", "cactus", "snowman", "headphones"):
        X_list.append(render_strokes_32(d, line_w=random.choice([1.2, 1.8]), rot_deg=random.uniform(-18, 18), flip_x=random.random() < 0.5))
        y_list.append(0.0)

for _ in range(700):
    X_list.append(make_simple_safe_doodle())
    y_list.append(0.0)

X = np.stack(X_list)[:, None, :, :]
y = np.array(y_list, dtype=np.float32)
perm = np.random.permutation(len(y))
X, y = X[perm], y[perm]
split = int(len(y) * 0.85)
X_tr, y_tr, X_va, y_va = X[:split], y[:split], X[split:], y[split:]
print(f"Train={len(y_tr)} (pos={int(y_tr.sum())}), Val={len(y_va)} (pos={int(y_va.sum())})")

class TinyDoodleCNNv2(nn.Module):
    def __init__(self):
        super().__init__()
        self.c1 = nn.Conv2d(1, 16, 3, padding=1)
        self.b1 = nn.BatchNorm2d(16)
        self.c2 = nn.Conv2d(16, 24, 3, padding=1)
        self.b2 = nn.BatchNorm2d(24)
        self.c3 = nn.Conv2d(24, 32, 3, padding=1)
        self.b3 = nn.BatchNorm2d(32)
        self.pool = nn.MaxPool2d(2, 2)
        self.drop = nn.Dropout(0.15)
        self.fc1 = nn.Linear(64, 24)
        self.fc2 = nn.Linear(24, 1)

    def forward(self, x):
        x = self.pool(torch.relu(self.b1(self.c1(x))))
        x = self.pool(torch.relu(self.b2(self.c2(x))))
        x = self.pool(torch.relu(self.b3(self.c3(x))))
        h = torch.cat([x.mean(dim=(2, 3)), x.amax(dim=(2, 3))], dim=1)
        h = self.drop(torch.relu(self.fc1(h)))
        return self.fc2(h).squeeze(1)

def fuse_conv_bn(conv, bn):
    w = conv.weight.detach().clone()
    b = conv.bias.detach().clone()
    scale = bn.weight.detach() / torch.sqrt(bn.running_var.detach() + bn.eps)
    w_fused = w * scale.view(-1, 1, 1, 1)
    b_fused = (b - bn.running_mean.detach()) * scale + bn.bias.detach()
    return w_fused.cpu().numpy().astype("<f4"), b_fused.cpu().numpy().astype("<f4")

model = TinyDoodleCNNv2()
tr_loader = DataLoader(TensorDataset(torch.from_numpy(X_tr), torch.from_numpy(y_tr)), batch_size=128, shuffle=True)
opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=2e-4)
sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=20)
crit = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([0.75]))

for ep in range(1, 21):
    model.train()
    for xb, yb in tr_loader:
        opt.zero_grad()
        loss = crit(model(xb), yb)
        loss.backward()
        opt.step()
    sched.step()
    if ep in (1, 10, 20):
        model.eval()
        with torch.no_grad():
            probs = torch.sigmoid(model(torch.from_numpy(X_va))).numpy()
        for thr in (0.75, 0.85, 0.90):
            pred = (probs >= thr).astype(np.float32)
            tp = ((pred == 1) & (y_va == 1)).sum()
            fp = ((pred == 1) & (y_va == 0)).sum()
            fn = ((pred == 0) & (y_va == 1)).sum()
            tn = ((pred == 0) & (y_va == 0)).sum()
            if ep == 20 or thr == 0.85:
                print(f"ep={ep:2d} | thr={thr:.2f} -> TPR={tp/max(1,tp+fn)*100:.1f}% FPR={fp/max(1,fp+tn)*100:.2f}%")

model.eval()
with torch.no_grad():
    z_sc = float(torch.sigmoid(model(torch.zeros((1, 1, 32, 32)))).item())
print(f"Blank zeros score (must be ~0.00): {z_sc:.4f}")

w1, b1 = fuse_conv_bn(model.c1, model.b1)
w2, b2 = fuse_conv_bn(model.c2, model.b2)
w3, b3 = fuse_conv_bn(model.c3, model.b3)
fw1 = model.fc1.weight.detach().cpu().numpy().astype("<f4")
fb1 = model.fc1.bias.detach().cpu().numpy().astype("<f4")
fw2 = model.fc2.weight.detach().cpu().numpy().astype("<f4")
fb2 = model.fc2.bias.detach().cpu().numpy().astype("<f4")

out_bin = os.path.join("assets", "doodle-guard.bin")
with open(out_bin, "wb") as f:
    for t in (w1, b1, w2, b2, w3, b3, fw1, fb1, fw2, fb2):
        f.write(t.tobytes())
print(f"Exported fused {out_bin}: {os.path.getsize(out_bin)} bytes")
