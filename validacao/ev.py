import json,numpy as np
from scipy import ndimage
A=json.load(open('validacao/areas.json')); t=json.load(open('/tmp/tr.json'))
acc=np.load('/tmp/acc.npy'); fill=np.load('/tmp/fill.npy'); h1=np.load('/tmp/hand_0.25.npy'); h2=np.load('/tmp/hand_1.0.npy')
def rc(lon,lat): return int((lat-t['f'])/t['e']), int((lon-t['c'])/t['a'])
R=5  # ~150 m
foot=np.zeros((2*R+1,2*R+1),bool); yy,xx=np.ogrid[-R:R+1,-R:R+1]; foot[(yy**2+xx**2)<=R*R]=True
def near(mask):  # mask dilated
    return ndimage.binary_dilation(mask,structure=foot)
inner=np.zeros_like(acc,bool); inner[20:-20,20:-20]=True
def score(name,mask):
    d=near(mask); hits=[a[0] for a in A if (lambda r,c: 0<=r<d.shape[0] and 0<=c<d.shape[1] and d[r,c])(*rc(*a[3]))]
    frac=d[inner].mean()
    print(f"{name:38} acerto {len(hits):2}/21  área coberta {frac*100:4.1f}%  lift {len(hits)/21/frac:.2f}")
    return hits
for thr,h in (('0.25',h1),('1.0',h2)):
    for lim in (1,2,3,5):
        score(f'HAND<= {lim} m (rede {thr} km²)', (h<=lim)&(h>=0))
for f in (0.3,0.5,1,2):
    score(f'depressão >= {f} m', fill>=f)
la=np.log10(acc*900/1e6+1e-9)
for k in (0.05,0.1,0.25,0.5):
    score(f'acúmulo >= {k} km²', acc*900/1e6>=k)
score('HAND<=2(0.25) ou depressão>=0.5', ((h1<=2)&(h1>=0))|(fill>=0.5))
score('HAND<=3(0.25) ou depressão>=1', ((h1<=3)&(h1>=0))|(fill>=1))
