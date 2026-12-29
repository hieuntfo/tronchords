"""Train the TRÒN voice network (singing activity + word onsets) on JamendoLyrics features.
Features come from src/voice.js (dumped by dump-feat.js) so browser and training see the same input."""
import json, os, sys, time, base64
import numpy as np
import jax, jax.numpy as jnp, optax

D = '/home/claude/data'
NF = 96
split = json.load(open(f'{D}/split.json'))
cfg = dict(C=int(os.environ.get('C', 48)), dil=[int(x) for x in os.environ.get('DIL', '1,2,4,8,16,32').split(',')],
           steps=int(os.environ.get('STEPS', 3000)), crop=400, batch=32, lr=float(os.environ.get('LR', 2e-3)), seed=int(os.environ.get('SEED', 0)),
           onset_w=float(os.environ.get('OW', 0.5)), train=os.environ.get('TRAIN', 'train'))

def load(ids):
    out = []
    for i in ids:
        x = np.fromfile(f'{D}/feat/{i}.f32', dtype=np.float32).reshape(-1, NF)
        y = np.fromfile(f'{D}/feat/{i}.lab', dtype=np.uint8).reshape(-1, 2).astype(np.float32)
        # soft onset target: 1 on the frame, 0.5 on neighbours
        o = y[:, 1].copy(); o2 = o.copy(); o2[1:] = np.maximum(o2[1:], 0.5 * o[:-1]); o2[:-1] = np.maximum(o2[:-1], 0.5 * o[1:]); y[:, 1] = o2
        out.append((i, x, y))
    return out

FOLD = os.environ.get('FOLD')
if FOLD is not None:
    folds = json.load(open(f'{D}/folds.json')); te = folds[FOLD]; train_ids = [i for k, v in folds.items() if k != FOLD for i in v]
else:
    te = split['test']; train_ids = split['train'] if cfg['train'] == 'train' else split['train'] + split['test']
if os.environ.get('ONLY'):
    keep = set(json.load(open(f'{D}/commercial.json'))[os.environ['ONLY']]); train_ids = [i for i in train_ids if i in keep] if FOLD is not None else sorted(keep)
TR, TE = load(train_ids), load(te)
print('train frames', sum(len(x) for _, x, _ in TR), 'test', sum(len(x) for _, x, _ in TE), cfg, flush=True)

def init_params(key):
    layers, cin = [], NF
    for d in cfg['dil']:
        key, k1 = jax.random.split(key)
        layers.append({'w': jax.random.normal(k1, (3, cin, cfg['C'])) * np.sqrt(2.0 / (3 * cin)), 'b': jnp.zeros(cfg['C'])}); cin = cfg['C']
    key, k1 = jax.random.split(key)
    layers.append({'w': jax.random.normal(k1, (1, cin, 2)) * np.sqrt(1.0 / cin), 'b': jnp.array([0.0, -3.0])})
    return layers

def forward(params, x):  # x: B,T,NF
    h = x
    for li, L in enumerate(params):
        d = cfg['dil'][li] if li < len(cfg['dil']) else 1
        h = jax.lax.conv_general_dilated(h, L['w'], window_strides=(1,), padding='SAME', rhs_dilation=(d,), dimension_numbers=('NWC', 'WIO', 'NWC')) + L['b']
        if li < len(params) - 1: h = jax.nn.relu(h)
    return h  # logits B,T,2

def loss_fn(params, x, y):
    z = forward(params, x)
    lv = optax.sigmoid_binary_cross_entropy(z[..., 0], y[..., 0]).mean()
    pw = 8.0
    lo = (-(pw * y[..., 1] * jax.nn.log_sigmoid(z[..., 1]) + (1 - y[..., 1]) * jax.nn.log_sigmoid(-z[..., 1]))).mean()
    return lv + cfg['onset_w'] * lo, (lv, lo)

rng = np.random.default_rng(cfg['seed'])
def batch():
    xs, ys = [], []
    for _ in range(cfg['batch']):
        _, x, y = TR[rng.integers(len(TR))]
        s = rng.integers(0, max(1, len(x) - cfg['crop']))
        a, b = x[s:s + cfg['crop']].copy(), y[s:s + cfg['crop']]
        if rng.random() < 0.25: a[:, 64:] = 5.0 / 3.0          # mono: centre louder than empty sides everywhere
        if rng.random() < 0.3: a[:, :64] = np.roll(a[:, :64], rng.integers(-2, 3), axis=1)  # small pitch / timbre shift
        a[:, :64] *= rng.uniform(0.8, 1.2)
        a += rng.normal(0, 0.08, a.shape).astype(np.float32)
        xs.append(a); ys.append(b)
    return jnp.array(np.stack(xs)), jnp.array(np.stack(ys))

params = init_params(jax.random.PRNGKey(cfg['seed']))
sched = optax.warmup_cosine_decay_schedule(0, cfg['lr'], 200, cfg['steps'], cfg['lr'] * 0.02)
opt = optax.adamw(sched, weight_decay=1e-4); st = opt.init(params)

@jax.jit
def step(params, st, x, y):
    (l, aux), g = jax.value_and_grad(loss_fn, has_aux=True)(params, x, y)
    up, st = opt.update(g, st, params); return optax.apply_updates(params, up), st, l, aux

fwd = jax.jit(lambda p, x: jax.nn.sigmoid(forward(p, x)))
def evaluate(params, data):
    acc, n, onP = 0, 0, []
    for _, x, y in data:
        p = np.array(fwd(params, jnp.array(x[None])))[0]
        acc += ((p[:, 0] > 0.5) == (y[:, 0] > 0.5)).sum(); n += len(x)
    return acc / n

t0 = time.time()
for it in range(1, cfg['steps'] + 1):
    x, y = batch(); params, st, l, (lv, lo) = step(params, st, x, y)
    if it % 250 == 0 or it == cfg['steps']:
        print(f'step {it} loss {float(l):.4f} voice {float(lv):.4f} onset {float(lo):.4f} test-acc {evaluate(params, TE):.4f} {time.time() - t0:.0f}s', flush=True)

# export: layout [cout][cin][k], float16 little-endian base64
def enc(a): return base64.b64encode(np.asarray(a, dtype=np.float16).tobytes()).decode()
layers = []
for li, L in enumerate(params):
    w = np.array(L['w'])  # k, cin, cout
    k, cin, cout = w.shape
    layers.append({'cin': cin, 'cout': cout, 'k': k, 'dil': cfg['dil'][li] if li < len(cfg['dil']) else 1, 'w': enc(np.transpose(w, (2, 1, 0))), 'b': enc(np.array(L['b']))})
name = os.environ.get('OUT', 'voice-model')
json.dump({'version': 1, 'fps': 50, 'dtype': 'f16', 'outputs': ['voice', 'onset'], 'layers': layers, 'cfg': cfg}, open(f'{D}/{name}.json', 'w'))
# test-set probabilities for the alignment experiments (from the exported f16 weights would differ slightly; JS recomputes)
os.makedirs(f'{D}/prob', exist_ok=True)
for i, x, _ in TE + (TR if cfg['train'] != 'train' else []):
    np.array(fwd(params, jnp.array(x[None])))[0].astype(np.float32).tofile(f'{D}/prob/{i}.f32')
print('saved', name, flush=True)
