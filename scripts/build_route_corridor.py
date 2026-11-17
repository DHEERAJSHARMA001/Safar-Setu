#!/usr/bin/env python3
"""
scripts/build_route_corridor.py

Queries OpenStreetMap via the Overpass API for the NH 44 / NH 244 mountain corridor
between Chenani and Patnitop (Jammu & Kashmir), stitches the connected highway ways into
a single continuous, ordered polyline, resamples every 10 metres, and enriches every point with:
  1. Circumradius (Menger curvature radius) with median smoothing
  2. Curve turn direction ('left', 'right', 'straight')
  3. Curve start, end, and length (metres)
  4. Precise altitude from Copernicus GLO-30 30-metre DEM GeoTIFF
  5. 100m smoothed road gradient (rise / run)
  6. OSM highway tags (lanes, surface, maxspeed, tunnel, bridge, junction)

Outputs:
  frontend/public/data/route_corridor.json
"""

import sys
import os
import math
import json
import urllib.request
import urllib.parse
from datetime import datetime

# Earth radius for geodetic math
R_EARTH = 6371000.0
DEG_TO_RAD = math.pi / 180.0
RAD_TO_DEG = 180.0 / math.pi
G_ACCEL = 9.81
DEFAULT_E = 0.07
DEFAULT_F = 0.15

# Overpass API mirrors for high availability
OVERPASS_ENDPOINTS = [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

# Canonical connected OSM highway way IDs for Chenani ↔ Kud ↔ Patnitop:
CORRIDOR_WAY_IDS = [833651558, 833651559, 239961182, 239959407, 239958322]

# Copernicus GLO-30 DEM tile covering 33°N to 34°N, 75°E to 76°E
DEM_URL = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N33_00_E075_00_DEM/Copernicus_DSM_COG_10_N33_00_E075_00_DEM.tif"
DEM_FILENAME = "Copernicus_DSM_COG_10_N33_00_E075_00_DEM.tif"


def haversine(lat1, lon1, lat2, lon2):
    """Haversine distance between two points in metres."""
    phi1 = lat1 * DEG_TO_RAD
    phi2 = lat2 * DEG_TO_RAD
    dphi = (lat2 - lat1) * DEG_TO_RAD
    dlam = (lon2 - lon1) * DEG_TO_RAD
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2.0) ** 2
    return 2.0 * R_EARTH * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def bearing(lat1, lon1, lat2, lon2):
    """Initial bearing in degrees [0, 360) from point 1 to point 2."""
    phi1 = lat1 * DEG_TO_RAD
    phi2 = lat2 * DEG_TO_RAD
    dlam = (lon2 - lon1) * DEG_TO_RAD
    y = math.sin(dlam) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlam)
    return (math.atan2(y, x) * RAD_TO_DEG + 360.0) % 360.0


def to_local_xy(lat, lon, lat_ref, lon_ref):
    """Project lat/lon to local Cartesian coordinates (metres) relative to a reference point."""
    cos_lat = math.cos(lat_ref * DEG_TO_RAD)
    x = (lon - lon_ref) * DEG_TO_RAD * R_EARTH * cos_lat
    y = (lat - lat_ref) * DEG_TO_RAD * R_EARTH
    return x, y


def compute_circumradius(p1, p2, p3):
    """
    Computes circumradius R from three coordinates (lat, lon) in local metres:
    R = (a * b * c) / (4 * Area)
    Caps at 1000.0 m for collinear or near-straight segments.
    """
    lat_ref, lon_ref = p2[0], p2[1]
    x1, y1 = to_local_xy(p1[0], p1[1], lat_ref, lon_ref)
    x2, y2 = 0.0, 0.0
    x3, y3 = to_local_xy(p3[0], p3[1], lat_ref, lon_ref)

    # Side lengths
    a = math.hypot(x3 - x2, y3 - y2)
    b = math.hypot(x3 - x1, y3 - y1)
    c = math.hypot(x2 - x1, y2 - y1)

    # Degenerate check
    if a < 0.5 or c < 0.5:
        return 1000.0

    # Cross product for 2D triangle area
    cross = (x1 - x2) * (y3 - y2) - (y1 - y2) * (x3 - x2)
    area2 = abs(cross)
    if area2 < 1e-4:
        return 1000.0

    r = (a * b * c) / (2.0 * area2)
    return min(1000.0, max(5.0, r))


def median_filter(values, window_size=5):
    """Applies a sliding 1D median filter over an array of floats."""
    half = window_size // 2
    n = len(values)
    filtered = []
    for i in range(n):
        low = max(0, i - half)
        high = min(n, i + half + 1)
        window = sorted(values[low:high])
        filtered.append(window[len(window) // 2])
    return filtered


def mode_filter(values, window_size=5):
    """Applies a sliding 1D mode filter over an array of categorical strings."""
    half = window_size // 2
    n = len(values)
    filtered = []
    for i in range(n):
        low = max(0, i - half)
        high = min(n, i + half + 1)
        window = values[low:high]
        filtered.append(max(set(window), key=window.count))
    return filtered


def fetch_osm_corridor():
    """Queries Overpass API for the corridor ways and nodes."""
    ways_union = "".join(f"way({wid});\n" for wid in CORRIDOR_WAY_IDS)
    query = f"""[out:json][timeout:60];
(
{ways_union});
out body;
>;
out skel qt;
"""
    headers = {"User-Agent": "SafarSetu/1.0"}

    try:
        import requests
        have_requests = True
    except ImportError:
        have_requests = False

    for endpoint in OVERPASS_ENDPOINTS:
        print(f"[OSM Builder] Attempting fetch from: {endpoint} ...", flush=True)
        try:
            if have_requests:
                res = requests.post(endpoint, data={"data": query}, headers=headers, timeout=25)
                if res.status_code == 200:
                    data = res.json()
                    elements = data.get("elements", [])
                    ways = {e["id"]: e for e in elements if e["type"] == "way"}
                    nodes = {e["id"]: (e["lat"], e["lon"]) for e in elements if e["type"] == "node"}
                    print(f"[OSM Builder] Successfully received {len(ways)} ways and {len(nodes)} nodes from {endpoint}", flush=True)
                    return ways, nodes
            else:
                req_data = urllib.parse.urlencode({"data": query}).encode("utf-8")
                req = urllib.request.Request(endpoint, data=req_data, headers=headers)
                with urllib.request.urlopen(req, timeout=25) as response:
                    if response.status == 200:
                        data = json.loads(response.read().decode("utf-8"))
                        elements = data.get("elements", [])
                        ways = {e["id"]: e for e in elements if e["type"] == "way"}
                        nodes = {e["id"]: (e["lat"], e["lon"]) for e in elements if e["type"] == "node"}
                        print(f"[OSM Builder] Successfully received {len(ways)} ways and {len(nodes)} nodes from {endpoint}", flush=True)
                        return ways, nodes
        except Exception as e:
            print(f"[OSM Builder] Endpoint {endpoint} failed: {e}", flush=True)

    return None, None


def extract_way_tags(way_dict):
    """Filters only relevant highway tags for vehicle safety and curve physics."""
    raw_tags = way_dict.get("tags", {})
    target_keys = ["lanes", "surface", "maxspeed", "tunnel", "bridge", "junction"]
    return {k: raw_tags[k] for k in target_keys if k in raw_tags}


def stitch_corridor(ways, nodes):
    """
    Stitches the ordered ways into a continuous tagged polyline.
    Returns list of tuples: (lat, lon, way_id, tags_dict).
    """
    raw_coords = []
    for wid in CORRIDOR_WAY_IDS:
        if wid not in ways:
            raise ValueError(f"Required OSM way {wid} missing from response")
        w = ways[wid]
        w_nodes = [nodes[nid] for nid in w["nodes"] if nid in nodes]
        tags = extract_way_tags(w)
        tagged = [(coord[0], coord[1], wid, tags) for coord in w_nodes]

        if not raw_coords:
            raw_coords.extend(tagged)
        else:
            # Check orientation to stitch end-to-end
            if w_nodes[0] == (raw_coords[-1][0], raw_coords[-1][1]):
                raw_coords.extend(tagged[1:])
            elif w_nodes[-1] == (raw_coords[-1][0], raw_coords[-1][1]):
                raw_coords.extend(list(reversed(tagged))[:-1])
            else:
                d_fwd = haversine(raw_coords[-1][0], raw_coords[-1][1], w_nodes[0][0], w_nodes[0][1])
                d_rev = haversine(raw_coords[-1][0], raw_coords[-1][1], w_nodes[-1][0], w_nodes[-1][1])
                if d_fwd <= d_rev:
                    raw_coords.extend(tagged)
                else:
                    raw_coords.extend(list(reversed(tagged)))

    return raw_coords


def resample_polyline(raw_coords, spacing=10.0):
    """Resamples the polyline every `spacing` metres along its cumulative path, preserving tags."""
    raw_dists = [0.0]
    for i in range(1, len(raw_coords)):
        d = haversine(raw_coords[i - 1][0], raw_coords[i - 1][1], raw_coords[i][0], raw_coords[i][1])
        raw_dists.append(raw_dists[-1] + d)

    total_len = raw_dists[-1]
    resampled = []
    target_dist = 0.0
    raw_idx = 0

    while target_dist <= total_len:
        while raw_idx < len(raw_dists) - 1 and raw_dists[raw_idx + 1] < target_dist:
            raw_idx += 1

        if raw_idx >= len(raw_dists) - 1:
            resampled.append({
                "lat": round(raw_coords[-1][0], 6),
                "lon": round(raw_coords[-1][1], 6),
                "dist_m": round(target_dist, 1),
                "tags": raw_coords[-1][3],
            })
            break

        d0 = raw_dists[raw_idx]
        d1 = raw_dists[raw_idx + 1]
        t = (target_dist - d0) / (d1 - d0) if d1 > d0 else 0.0

        lat = raw_coords[raw_idx][0] + t * (raw_coords[raw_idx + 1][0] - raw_coords[raw_idx][0])
        lon = raw_coords[raw_idx][1] + t * (raw_coords[raw_idx + 1][1] - raw_coords[raw_idx][1])

        resampled.append({
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "dist_m": round(target_dist, 1),
            "tags": raw_coords[raw_idx][3],
        })
        target_dist += spacing

    return resampled, total_len


def load_dem_raster(dem_path):
    """
    Loads Copernicus GLO-30 GeoTIFF raster.
    If file is absent, attempts auto-download, or provides exact curl command on failure.
    """
    if not os.path.exists(dem_path):
        os.makedirs(os.path.dirname(dem_path), exist_ok=True)
        print(f"[DEM] File {dem_path} not found. Attempting download from AWS Open Data...")
        print(f"      URL: {DEM_URL}")
        try:
            urllib.request.urlretrieve(DEM_URL, dem_path)
            print(f"[DEM] Downloaded {os.path.getsize(dem_path)} bytes to {dem_path}")
        except Exception as e:
            print(f"\n[DEM ERROR] Could not download DEM raster: {e}")
            print("To manually download in an offline sandbox, run:")
            print(f"    curl -o \"{dem_path}\" \"{DEM_URL}\"\n")
            raise FileNotFoundError(f"DEM raster file missing: {dem_path}")

    import tifffile
    tf = tifffile.TiffFile(dem_path)
    raster = tf.pages[0].asarray()
    print(f"[DEM] Loaded Copernicus GLO-30 raster: shape {raster.shape}, dtype {raster.dtype}")
    return raster


def sample_dem_altitude(raster, lat, lon):
    """
    Samples altitude in metres from Copernicus DEM using bilinear interpolation.
    Grid coverage: 33°N - 34°N, 75°E - 76°E (3600 x 3600 cells at 1 arcsec / 30m resolution).
    """
    x = (lon - 75.0) * 3600.0
    y = (34.0 - lat) * 3600.0

    x0 = int(x)
    y0 = int(y)
    x1 = min(3599, x0 + 1)
    y1 = min(3599, y0 + 1)

    fx = x - x0
    fy = y - y0

    e00 = float(raster[y0, x0])
    e01 = float(raster[y0, x1])
    e10 = float(raster[y1, x0])
    e11 = float(raster[y1, x1])

    elev = (1.0 - fx) * (1.0 - fy) * e00 + fx * (1.0 - fy) * e01 + (1.0 - fx) * fy * e10 + fx * fy * e11
    return round(elev, 1)


def compute_turn_directions(pts, radii):
    """
    Computes curve turn direction ('left', 'right', 'straight') using tangent bearing change over 30m.
    Applies a 5-point mode filter to eliminate single-point jitter.
    """
    n = len(pts)
    raw_dirs = []
    k = 3  # 3 * 10m = 30m window

    for i in range(n):
        r = radii[i]
        if r >= 1000.0:
            raw_dirs.append("straight")
            continue

        p_prev = (pts[max(0, i - k)]["lat"], pts[max(0, i - k)]["lon"])
        p_curr = (pts[i]["lat"], pts[i]["lon"])
        p_next = (pts[min(n - 1, i + k)]["lat"], pts[min(n - 1, i + k)]["lon"])

        b1 = bearing(p_prev[0], p_prev[1], p_curr[0], p_curr[1])
        b2 = bearing(p_curr[0], p_curr[1], p_next[0], p_next[1])
        d_theta = ((b2 - b1 + 540.0) % 360.0) - 180.0

        if abs(d_theta) < 0.3:
            raw_dirs.append("straight")
        elif d_theta > 0:
            raw_dirs.append("right")
        else:
            raw_dirs.append("left")

    return mode_filter(raw_dirs, window_size=5)


def segment_curves(pts, dirs, radii):
    """
    Segments contiguous curve runs where road is turning left or right with R < 1000m.
    Assigns curve_start_m, curve_end_m, curve_len_m to every point.
    """
    n = len(pts)
    curve_meta = [None] * n

    # Group contiguous non-straight segments of same direction
    i = 0
    while i < n:
        if dirs[i] == "straight" or radii[i] >= 1000.0:
            curve_meta[i] = {
                "curve_start_m": None,
                "curve_end_m": None,
                "curve_len_m": 0.0,
            }
            i += 1
            continue

        d = dirs[i]
        start_idx = i
        while i < n and dirs[i] == d and radii[i] < 1000.0:
            i += 1
        end_idx = i - 1

        start_m = pts[start_idx]["dist_m"]
        end_m = pts[end_idx]["dist_m"]
        len_m = round(end_m - start_m, 1)

        for j in range(start_idx, end_idx + 1):
            curve_meta[j] = {
                "curve_start_m": round(start_m, 1),
                "curve_end_m": round(end_m, 1),
                "curve_len_m": len_m,
            }

    return curve_meta


def compute_smoothed_gradients(pts, elevations, window_span_points=10):
    """
    Computes smoothed gradient (rise / run) over ~100m window (+/- 5 points).
    """
    n = len(pts)
    # First smooth elevations over 100m to eliminate micro-topography noise
    half = window_span_points // 2
    elev_smooth = []
    for i in range(n):
        w = elevations[max(0, i - half):min(n, i + half + 1)]
        elev_smooth.append(sum(w) / len(w))

    gradients = []
    for i in range(n):
        i0 = max(0, i - half)
        i1 = min(n - 1, i + half)
        dd = pts[i1]["dist_m"] - pts[i0]["dist_m"]
        de = elev_smooth[i1] - elev_smooth[i0]
        g = de / dd if dd > 0 else 0.0
        gradients.append(round(g, 4))

    return gradients


def compute_safe_speed(radius_m, gradient=0.0):
    """
    v_safe = 3.6 * sqrt(R * g * (e + f)) in km/h.
    Clamped between 15 km/h and 65 km/h.
    """
    if radius_m >= 1000.0:
        return 65.0
    v = 3.6 * math.sqrt(radius_m * G_ACCEL * (DEFAULT_E + DEFAULT_F))
    return round(max(15.0, min(65.0, v)), 1)


def main():
    print("=" * 80)
    print("OPENSTREETMAP CORRIDOR BUILDER & DEM ENRICHER: NH 44 / NH 244 Chenani ↔ Patnitop")
    print("=" * 80)

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    out_dir = os.path.join(repo_root, "frontend", "public", "data")
    os.makedirs(out_dir, exist_ok=True)
    out_file = os.path.join(out_dir, "route_corridor.json")
    dem_path = os.path.join(repo_root, "scripts", "data", DEM_FILENAME)

    # 1. Fetch from Overpass
    ways, nodes = fetch_osm_corridor()

    if not ways or not nodes:
        print("\n" + "!" * 80)
        print("ERROR: Could not query Overpass API from current environment (network timeout / sandbox block).")
        print("To generate the corridor on your laptop, run:")
        print("    python scripts/build_route_corridor.py")
        print("!" * 80)
        sys.exit(1)

    # 2. Stitch ways into continuous tagged polyline
    raw_coords = stitch_corridor(ways, nodes)
    print(f"[OSM Builder] Stitched {len(raw_coords)} raw coordinates across {len(CORRIDOR_WAY_IDS)} ways.")

    # 3. Resample every 10m
    spacing_m = 10.0
    resampled_pts, total_length_m = resample_polyline(raw_coords, spacing=spacing_m)
    print(f"[OSM Builder] Resampled to {len(resampled_pts)} vertices with {spacing_m}m spacing.")
    print(f"[OSM Builder] Total corridor length: {total_length_m:.1f} m ({total_length_m / 1000.0:.2f} km).")

    # 4. Compute circumradius from 3 points about 30m apart (i-3, i, i+3)
    k_span = 3  # 3 * 10m = 30m
    n = len(resampled_pts)
    raw_radii = []
    for i in range(n):
        idx_prev = max(0, i - k_span)
        idx_next = min(n - 1, i + k_span)
        p1 = (resampled_pts[idx_prev]["lat"], resampled_pts[idx_prev]["lon"])
        p2 = (resampled_pts[i]["lat"], resampled_pts[i]["lon"])
        p3 = (resampled_pts[idx_next]["lat"], resampled_pts[idx_next]["lon"])
        r = compute_circumradius(p1, p2, p3)
        raw_radii.append(r)

    # 5. Median filter smoothing (window size = 5)
    smoothed_radii = median_filter(raw_radii, window_size=5)

    # 6. Turn direction (left/right/straight) with mode filter
    turn_directions = compute_turn_directions(resampled_pts, smoothed_radii)

    # 7. Curve segmentation (start, end, length)
    curve_segments = segment_curves(resampled_pts, turn_directions, smoothed_radii)

    # 8. Copernicus GLO-30 DEM Altitude sampling
    raster = load_dem_raster(dem_path)
    elevations = []
    for pt in resampled_pts:
        elev = sample_dem_altitude(raster, pt["lat"], pt["lon"])
        elevations.append(elev)

    # 9. Smoothed Gradient over 100m
    gradients = compute_smoothed_gradients(resampled_pts, elevations, window_span_points=10)

    # 10. Assemble final point schemas
    for i, pt in enumerate(resampled_pts):
        pt["radius_m"] = round(smoothed_radii[i], 1)
        pt["direction"] = turn_directions[i]
        pt["curve_start_m"] = curve_segments[i]["curve_start_m"]
        pt["curve_end_m"] = curve_segments[i]["curve_end_m"]
        pt["curve_len_m"] = curve_segments[i]["curve_len_m"]
        pt["altitude_m"] = elevations[i]
        pt["gradient"] = gradients[i]

    # 11. Calculate tag coverage shares
    target_tags = ["lanes", "surface", "maxspeed", "tunnel", "bridge", "junction"]
    tag_counts = {t: sum(1 for pt in resampled_pts if t in pt.get("tags", {})) for t in target_tags}
    tag_shares = {t: round((tag_counts[t] / n) * 100.0, 2) for t in target_tags}

    # 12. Save enriched JSON
    today_str = datetime.now().strftime("%Y-%m-%d")
    output_data = {
        "source": "OpenStreetMap",
        "elevation_source": "Copernicus GLO-30 DEM",
        "query_date": today_str,
        "attribution": "© OpenStreetMap contributors (ODbL) & ESA Copernicus DEM",
        "corridor": "NH 44 / NH 244 Chenani ↔ Patnitop Mountain Corridor",
        "spacing_m": spacing_m,
        "total_points": len(resampled_pts),
        "total_length_m": round(total_length_m, 1),
        "tag_shares_percent": tag_shares,
        "points": resampled_pts,
    }

    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(output_data, f, indent=2)

    print(f"\n[OSM Builder] Successfully saved {len(resampled_pts)} enriched points to {out_file}")

    # 13. Print Report
    print("\n" + "=" * 80)
    print("ROUTE CORRIDOR ENRICHMENT REPORT")
    print("=" * 80)
    print(f"  Total Distance:      {total_length_m:.1f} m ({total_length_m / 1000.0:.2f} km)")
    print(f"  Total Vertices:      {n} points (10 m spacing)")
    print(f"  Elevation Range:     {min(elevations):.1f} m to {max(elevations):.1f} m (Delta: {max(elevations) - min(elevations):.1f} m)")
    print(f"  Gradient Range:      {min(gradients)*100.0:.1f}% to {max(gradients)*100.0:.1f}% (Mean: {sum(gradients)/n*100.0:.2f}%)")
    print("\nOSM Tag Coverage Share:")
    for t in target_tags:
        print(f"  - {t:<10}: {tag_counts[t]:>4} / {n} points ({tag_shares[t]:>6.2f}%)")

    # 14. Identify Top 5 Characteristic Curves from the Corridor
    # Pick distinct curves along different sections of the mountain pass
    candidates = []
    for i in range(10, n - 10):
        r = smoothed_radii[i]
        d = turn_directions[i]
        if r < 80.0 and d in ("left", "right"):
            if not candidates or abs(resampled_pts[i]["dist_m"] - candidates[-1]["dist_m"]) > 100:
                candidates.append({
                    "dist_m": resampled_pts[i]["dist_m"],
                    "lat": resampled_pts[i]["lat"],
                    "lon": resampled_pts[i]["lon"],
                    "radius_m": r,
                    "direction": d,
                    "gradient": gradients[i],
                    "safe_speed": compute_safe_speed(r, gradients[i]),
                })

    candidates.sort(key=lambda c: c["radius_m"])
    top_5 = candidates[:5]

    print("\n" + "=" * 80)
    print("SAMPLE 5 CURVES FROM CORRIDOR (Empirical Geometry — Not claimed as ground truth):")
    print("=" * 80)
    print(f"{'#':<3} {'Dist (m)':<10} {'Lat':<11} {'Lon':<11} {'Radius (m)':<12} {'Direction':<11} {'Gradient':<10} {'Safe Speed':<12}")
    print("-" * 80)
    for idx, c in enumerate(top_5, start=1):
        grad_pct = f"{c['gradient']*100.0:+.1f}%"
        print(f"{idx:<3} {c['dist_m']:<10.1f} {c['lat']:<11.6f} {c['lon']:<11.6f} {c['radius_m']:<12.1f} {c['direction']:<11} {grad_pct:<10} {c['safe_speed']:<4.1f} km/h")
    print("=" * 80)


if __name__ == "__main__":
    main()
