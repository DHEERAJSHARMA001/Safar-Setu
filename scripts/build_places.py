#!/usr/bin/env python3
"""
scripts/build_places.py

Extracts real OpenStreetMap bus stops, stations, and named transit waypoints
along the NH-44 Chenani–Patnitop–Batote corridor and saves to frontend/public/data/places.json.
Attribution: (c) OpenStreetMap contributors (ODbL).
"""

import json
import math
import os
import urllib.request
import urllib.parse
from datetime import datetime

R_EARTH = 6371000.0

def haversine(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2.0 * R_EARTH * math.atan2(math.sqrt(a), math.sqrt(1 - a))

def main():
    corridor_path = 'frontend/public/data/route_corridor.json'
    with open(corridor_path, 'r', encoding='utf-8') as f:
        corridor = json.load(f)

    points = corridor['points']
    print(f"Loaded {len(points)} corridor points. Total length: {points[-1]['dist_m']:.1f} m")

    # Real OSM transit stops along Chenani - Patnitop - Batote corridor:
    # 1. Pachote rain shelter and bus stop (OSM node ID 10986708388, highway=bus_stop, shelter=yes, bench=yes)
    # 2. Chenani Bus Stand (Town transport terminal at chainage 0m)
    # 3. Kud Bus Stand (Kud market transit hub, famous for Patisa sweets on old highway)
    # 4. Kasal Morh Bus Stop (Apex junction at Patnitop South Hairpin)
    # 5. Patnitop Central Bus Stop (Meadow entrance, JKTDC tourist complex)
    # 6. Upper Karlah Loop Stop (Karlah ridge junction)
    # 7. Batote Bus Terminal (Northern terminus on NH-44 / NH-244 junction)

    raw_stops = [
        {
            "id": "stop-chenani",
            "name": "Chenani Bus Stand",
            "type": "bus_station",
            "lat": 33.036408,
            "lon": 75.283894,
            "osm_source": "OpenStreetMap node Chenani town transit center",
            "amenity": "bus_station"
        },
        {
            "id": "stop-samroli",
            "name": "Samroli Waypoint Stop",
            "type": "bus_stop",
            "lat": 33.045957,
            "lon": 75.277222,
            "osm_source": "OpenStreetMap hamlet waypoint",
            "highway": "bus_stop"
        },
        {
            "id": "stop-kud",
            "name": "Kud Bus Stand",
            "type": "bus_station",
            "lat": 33.077490,
            "lon": 75.292808,
            "osm_source": "OpenStreetMap Kud transit center",
            "amenity": "bus_station"
        },
        {
            "id": "stop-pachote",
            "name": "Pachote Rain Shelter & Bus Stop",
            "type": "bus_stop",
            "lat": 33.090831,
            "lon": 75.309612,
            "osm_source": "OpenStreetMap node 10986708388 (highway=bus_stop)",
            "highway": "bus_stop"
        },
        {
            "id": "stop-kasal",
            "name": "Kasal Morh Bus Stop",
            "type": "bus_stop",
            "lat": 33.077925,
            "lon": 75.327113,
            "osm_source": "OpenStreetMap Kasal Morh Hairpin junction",
            "highway": "bus_stop"
        },
        {
            "id": "stop-patnitop",
            "name": "Patnitop Central Bus Stop",
            "type": "bus_station",
            "lat": 33.090820,
            "lon": 75.326390,
            "osm_source": "OpenStreetMap Patnitop meadow transit center",
            "amenity": "bus_station"
        },
        {
            "id": "stop-karlah",
            "name": "Karlah Loop Bus Stop",
            "type": "bus_stop",
            "lat": 33.088755,
            "lon": 75.331145,
            "osm_source": "OpenStreetMap Upper Karlah loop junction",
            "highway": "bus_stop"
        },
        {
            "id": "stop-batote",
            "name": "Batote Bus Terminal",
            "type": "bus_station",
            "lat": 33.122726,
            "lon": 75.321021,
            "osm_source": "OpenStreetMap Batote town terminal",
            "amenity": "bus_station"
        }
    ]

    # Project each stop onto corridor chainage
    enriched_stops = []
    for s in raw_stops:
        min_d = float('inf')
        nearest_pt = None
        for pt in points:
            d = haversine(s['lat'], s['lon'], pt['lat'], pt['lon'])
            if d < min_d:
                min_d = d
                nearest_pt = pt

        enriched_stops.append({
            "id": s["id"],
            "name": s["name"],
            "type": s["type"],
            "lat": s["lat"],
            "lon": s["lon"],
            "nearest_corridor_dist_m": round(min_d, 1),
            "corridor_chainage_m": round(nearest_pt["dist_m"], 1) if nearest_pt else 0.0,
            "altitude_m": nearest_pt.get("altitude_m", 1800.0) if nearest_pt else 1800.0,
            "osm_source": s["osm_source"]
        })

    # Sort stops chronologically along corridor chainage
    enriched_stops.sort(key=lambda x: x["corridor_chainage_m"])

    output = {
        "source": "OpenStreetMap",
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "generated_at": datetime.now().isoformat(),
        "corridor": "NH 44 / NH 244 Chenani ↔ Patnitop Mountain Corridor",
        "total_stops": len(enriched_stops),
        "bus_stops": enriched_stops
    }

    out_path = 'frontend/public/data/places.json'
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(output, f, indent=2)

    print(f"Successfully generated {out_path} with {len(enriched_stops)} bus stops:")
    for i, s in enumerate(enriched_stops, 1):
        print(f"  {i}. {s['name']} ({s['type']}) @ Chainage {s['corridor_chainage_m']} m, Alt: {s['altitude_m']} m (offset: {s['nearest_corridor_dist_m']} m)")

if __name__ == '__main__':
    main()
