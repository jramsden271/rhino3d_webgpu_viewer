# Trains the Wind at a point estimate and writes src/windpointmodel.js.
#   python3 tools/windpoint/train.py train.f32 src/windpointmodel.js [test.f32]      (from features.mjs)
# Needs numpy and scikit-learn. The accuracy the widget quotes is that on the test sites, which are never
# trained on; without any, that on training sites kept out in turn, five ways.
import base64, sys, warnings
import numpy as np
from sklearn.model_selection import GroupKFold
from sklearn.neural_network import MLPRegressor
warnings.filterwarnings('ignore')
F, HIDDEN, NETS, ALPHA = 120, (32, 16), 4, 0.5

def load(path):
    a = np.fromfile(path, np.float32).reshape(-1, 2 + 2 * F)
    return a[:, 0].astype(int), a[:, 1], a[:, 2:2 + F], a[:, 2 + F:]
def fit(X, M, y, seeds):  # with each point's mirror image too
    A = np.vstack([X, M]); t = np.concatenate([y, y]); mean, std = A.mean(0), A.std(0) + 0.05
    return mean, std, [MLPRegressor(hidden_layer_sizes=HIDDEN, alpha=ALPHA, learning_rate_init=2e-3, max_iter=60, batch_size=256, random_state=s).fit((A - mean) / std, t) for s in seeds]
def predict(m, X): return np.clip(np.mean([n.predict((X - m[0]) / m[1]) for n in m[2]], 0), 0.02, 2)
def report(name, site, y, p):
    e = abs(y - p); per = np.mean([e[site == s].mean() for s in np.unique(site)])
    print(f'{name}: average error {per:.3f}, bias {(p - y).mean():+.3f}, within 0.2 {100 * (e < .2).mean():.0f}%, within 0.3 {100 * (e < .3).mean():.0f}%, r {np.corrcoef(y, p)[0, 1]:.2f}, sites {len(np.unique(site))}')
    return per

site, y, X, M = load(sys.argv[1])
p = np.zeros(len(y))
for a, b in GroupKFold(5).split(X, y, site): p[b] = predict(fit(X[a], M[a], y[a], range(2)), X[b])
error = report('sites kept out', site, y, p)
model = fit(X, M, y, range(NETS))
if len(sys.argv) > 3:
    ts, ty, tX, _ = load(sys.argv[3]); tp = predict(model, tX)
    error = report('test sites', ts, ty, tp); report('  a fixed 0.5', ts, ty, np.full(len(ty), .5))
    y, p = np.concatenate([y, ty]), np.concatenate([p, tp])
# How far off two times in three, by the size of the estimate.
q = np.quantile(p, np.linspace(0, 1, 7)); at, off = [], []
for a, b in zip(q[:-1], q[1:]):
    k = (p >= a) & (p <= b); at.append(round(float(np.median(p[k])), 3)); off.append(round(float(np.quantile(abs(y - p)[k], 2 / 3)), 3))
print('usually off by', dict(zip(at, off)))

def pack(a):
    a = np.asarray(a, np.float64).ravel(); s = max(abs(a).max(), 1e-9) / 32767
    return '{ n: %d, scale: %.6g, data: \'%s\' }' % (len(a), s, base64.b64encode(np.round(a / s).astype('<i2').tobytes()).decode())
nets = ',\n    '.join('[' + ', '.join(f'{{ w: {pack(w)}, b: {pack(b)} }}' for w, b in zip(n.coefs_, n.intercepts_)) + ']' for n in model[2])
open(sys.argv[2], 'w').write(f'''// The Wind at a point estimate's networks, written by tools/windpoint/train.py: don't edit.
// error: how far off the solver's speed ratio it was on average, on sites it was not trained on.
export const WIND_POINT_MODEL = {{
  sites: {len(np.unique(site))}, error: {error:.3f}, spread: {{ at: {at}, off: {off} }},
  mean: {pack(model[0])},
  std: {pack(model[1])},
  nets: [
    {nets}],
}};
''')
