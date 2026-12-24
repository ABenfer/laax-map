# One-off: cuts the ski area out of the SLF snow model of past winters (6 GB) into a small file.
# Source: Oberrauch et al. (2025), version 1.1, https://doi.org/10.5281/zenodo.24088217, CC BY 4.0.
# (Version 1.0 has northings that are 2 km off; do not use it.)
import json, gzip, os, subprocess, sys, tempfile, zipfile
import numpy as np, netCDF4
REC = 'https://zenodo.org/api/records/24088217/files/OSHD_DATA_WY_%d.zip/content'
E0, E1, N0, N1 = 728375, 747625, 180875, 198125      # LV03 metres, cell centres lie inside
ST = json.load(open('tools/stations.json'))
def lv03(la, lo):
    p, l = (la * 3600 - 169028.66) / 1e4, (lo * 3600 - 26782.5) / 1e4
    return 600072.37 + 211455.93 * l - 10938.51 * l * p - .36 * l * p * p - 44.54 * l ** 3, 200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
days, grids, points, meta = [], [], [], None
for wy in range(2016, 2026):
    with tempfile.TemporaryDirectory() as d:
        z = d + '/a.zip'; subprocess.run(['curl', '-sSfL', '--retry', '5', '--retry-all-errors', '-o', z, REC % wy], check=True)
        with zipfile.ZipFile(z) as f:
            for n in sorted(f.namelist()):
                if not n.endswith('.nc'): continue
                f.extract(n, d); c = netCDF4.Dataset(d + '/' + n); t = c['time']; T = netCDF4.num2date(t[:], getattr(t, 'units', getattr(t, 'unit', '')), getattr(t, 'calendar', 'standard'))
                if T[0].month in (6, 7, 8, 9, 10): c.close(); os.remove(d + '/' + n); continue
                e, r = np.array(c['easting'][:], float), np.array(c['northing'][:], float)
                if e.min() > 1e6: e -= 2e6; r -= 1e6
                h = c['hs']
                if meta is None: print(n, h.dimensions, h.shape, {a: str(getattr(h, a))[:60] for a in h.ncattrs()}, 'easting', e[:3], 'northing', r[:3], c['easting'].ncattrs(), [str(getattr(c, a))[:90] for a in c.ncattrs()][:12])
                i = np.where((e > E0) & (e < E1))[0]; j = np.where((r > N0) & (r < N1))[0]; flip = r[j[0]] < r[j[-1]]
                if meta is None: meta = dict(e0=float(e[i[0]]), n0=float(r[j].max()), step=float(abs(e[1] - e[0])), nx=len(i), ny=len(j))
                pt = [(int(np.abs(r - lv03(s['lat'], s['lon'])[1]).argmin()), int(np.abs(e - lv03(s['lat'], s['lon'])[0]).argmin())) for s in ST]
                assert h.dimensions[0] == 'time', h.dimensions
                A = np.ma.filled(h[:], np.nan).astype('f4'); tr = h.dimensions[1] == 'easting'
                if tr: A = A.transpose(0, 2, 1)
                for k in range(0, len(T), 2):
                    g = A[k][np.ix_(j, i)]; g = g[::-1] if flip else g
                    grids.append(np.where(np.isnan(g), 255, np.clip(np.round(g * 50), 0, 254)).astype('u1')); days.append(T[k].strftime('%Y-%m-%d')); points.append([None if np.isnan(A[k][p]) else round(float(A[k][p]) * 100, 1) for p in pt])
                c.close(); os.remove(d + '/' + n)
    print(wy, len(days), flush=True)
G = np.array(grids); print(G.shape, 'missing', (G == 255).mean(), 'max cm', G[G < 255].max() * 2)
open('tools/history.bin.gz', 'wb').write(gzip.compress(G.tobytes(), 9, mtime=0))
json.dump(dict(source='Oberrauch et al. (2025), v1.1, https://doi.org/10.5281/zenodo.24088217, CC BY 4.0, cut to the area, every second day, values are cm / 2', **meta, days=days, stations=[s['code'] for s in ST], points=points), open('tools/history.json', 'w'), separators=(',', ':'))
print(os.path.getsize('tools/history.bin.gz'), os.path.getsize('tools/history.json'))
