import json, math, numpy as np, rasterio
from rasterio import windows
from pysheds.grid import Grid
from scipy import ndimage
CAIXA=(-49.45,-16.80,-49.10,-16.55)
import sys; src=sys.argv[1]
with rasterio.open(src) as s:
    w=windows.from_bounds(*CAIXA,transform=s.transform).round_offsets().round_lengths()
    dem=s.read(1,window=w).astype('float64'); tr=s.window_transform(w); prof=s.profile
prof.update(width=dem.shape[1],height=dem.shape[0],transform=tr,count=1,dtype='float64',compress=None,tiled=False)
prof.pop('blockxsize',None);prof.pop('blockysize',None)
with rasterio.open('/tmp/dem.tif','w',**prof) as d: d.write(dem,1)
g=Grid.from_raster('/tmp/dem.tif'); r=g.read_raster('/tmp/dem.tif')
pit=g.fill_pits(r); flooded=g.fill_depressions(pit); inf=g.resolve_flats(flooded)
fd=g.flowdir(inf); acc=g.accumulation(fd)
cell=30*30
np.save('/tmp/acc.npy',np.asarray(acc)); np.save('/tmp/fill.npy',np.asarray(flooded)-np.asarray(r)); np.save('/tmp/dem.npy',np.asarray(r))
for thr_km2 in (0.25,1.0):
    streams=acc>=(thr_km2*1e6/cell)
    hand=g.compute_hand(fd,r,streams)
    np.save(f'/tmp/hand_{thr_km2}.npy',np.asarray(hand))
json.dump({'a':tr.a,'c':tr.c,'e':tr.e,'f':tr.f},open('/tmp/tr.json','w'))
print('ok',dem.shape)
