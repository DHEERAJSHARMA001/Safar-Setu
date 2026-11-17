import math
import json
import re

def haversine(lat1, lon1, lat2, lon2):
    R = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2.0)**2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c

def dist_to_segment(p_lat, p_lon, a_lat, a_lon, b_lat, b_lon):
    cos_lat = math.cos(math.radians((a_lat + b_lat) / 2.0))
    m_per_deg_lat = 111139.0
    m_per_deg_lon = 111139.0 * cos_lat

    ax, ay = 0.0, 0.0
    bx = (b_lon - a_lon) * m_per_deg_lon
    by = (b_lat - a_lat) * m_per_deg_lat
    px = (p_lon - a_lon) * m_per_deg_lon
    py = (p_lat - a_lat) * m_per_deg_lat

    ab_len_sq = bx * bx + by * by
    if ab_len_sq == 0:
        return math.sqrt(px * px + py * py)

    t = max(0.0, min(1.0, (px * bx + py * by) / ab_len_sq))
    proj_x = ax + t * bx
    proj_y = ay + t * by
    dx = px - proj_x
    dy = py - proj_y
    return math.sqrt(dx * dx + dy * dy)

def main():
    with open('frontend/src/services/engine/offlineGisEngine.js', 'r', encoding='utf-8') as f:
        text = f.read()

    # Match all continuousRoute vertices [lon, lat, elev]
    matches = re.findall(r'\[\s*(75\.[0-9]+)\s*,\s*(33\.[0-9]+)\s*,\s*([0-9]+)\s*\]', text)
    poly = [[float(m[0]), float(m[1]), float(m[2])] for m in matches]

    with open('frontend/src/services/sensors/sensorFusion.js', 'r', encoding='utf-8') as f:
        text_sf = f.read()

    start_sf = text_sf.find('const NH44_SIMULATION_ROUTE = [')
    end_sf = text_sf.find('];', start_sf)
    lines_sf = text_sf[start_sf:end_sf].splitlines()

    waypoints = []
    for l in lines_sf:
        m = re.search(r'lat:\s*([0-9.]+),\s*lon:\s*([0-9.]+)', l)
        lbl = re.search(r'label:\s*\'([^\']+)\'', l)
        spd = re.search(r'speedKmh:\s*([0-9.]+)', l)
        if m:
            waypoints.append({
                'lat': float(m.group(1)),
                'lon': float(m.group(2)),
                'speed': float(spd.group(1)) if spd else 0,
                'label': lbl.group(1) if lbl else ''
            })

    print(f"Loaded {len(poly)} polyline vertices and {len(waypoints)} route waypoints.\n")
    print(f"{'WP':<3} | {'Lat':<8} | {'Lon':<8} | {'Speed':<5} | {'Nearest Vertex (m)':<18} | {'Nearest Segment (m)':<19} | Label")
    print("-" * 105)

    for i, wp in enumerate(waypoints):
        min_v_dist = min(haversine(wp['lat'], wp['lon'], v[1], v[0]) for v in poly)
        min_seg_dist = min(
            dist_to_segment(wp['lat'], wp['lon'], poly[j][1], poly[j][0], poly[j + 1][1], poly[j + 1][0])
            for j in range(len(poly) - 1)
        )
        print(f"{i:<3} | {wp['lat']:8.4f} | {wp['lon']:8.4f} | {int(wp['speed']):<5} | {min_v_dist:18.2f} | {min_seg_dist:19.2f} | {wp['label']}")

if __name__ == '__main__':
    main()
