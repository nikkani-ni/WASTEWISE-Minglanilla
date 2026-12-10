/* [FILE] Checks that a pin is inside Minglanilla.
   [ADJUST] Boundary shape — data/minglanilla-boundary.geojson
   Full map: ADJUST.txt */
const fs = require("fs");
const path = require("path");
const boundaryData = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/minglanilla-boundary.geojson"), "utf8"));
const minglanillaBoundary = boundaryData.features[0].geometry;

function pointOnSegment(point, start, end) {
  const cross = (point[1] - start[1]) * (end[0] - start[0]) -
    (point[0] - start[0]) * (end[1] - start[1]);
  if (Math.abs(cross) > 1e-10) return false;
  const dot = (point[0] - start[0]) * (end[0] - start[0]) +
    (point[1] - start[1]) * (end[1] - start[1]);
  if (dot < 0) return false;
  const lengthSquared = (end[0] - start[0]) ** 2 + (end[1] - start[1]) ** 2;
  if (lengthSquared === 0) {
    return Math.abs(point[0] - start[0]) <= 1e-10 && Math.abs(point[1] - start[1]) <= 1e-10;
  }
  return dot <= lengthSquared;
}

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const start = ring[j];
    const end = ring[i];
    if (pointOnSegment(point, start, end)) return true;
    const crosses = (end[1] > point[1]) !== (start[1] > point[1]) &&
      point[0] < ((start[0] - end[0]) * (point[1] - end[1])) / (start[1] - end[1]) + end[0];
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point, rings) {
  if (!rings.length || !pointInRing(point, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(point, rings[i])) return false;
  }
  return true;
}

function isInsideMinglanilla(lat, lng) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return false;
  const point = [Number(lng), Number(lat)];
  const geometry = minglanillaBoundary;
  if (geometry.type === "Polygon") return pointInPolygon(point, geometry.coordinates);
  if (geometry.type === "MultiPolygon") return geometry.coordinates.some((polygon) => pointInPolygon(point, polygon));
  return false;
}

const MINGLANILLA_BARANGAYS = [
  { name: "Tungkop", lat: 10.2339, lng: 123.7885 },
  { name: "Tubod", lat: 10.2518, lng: 123.7975 },
  { name: "Tunghaan", lat: 10.2572, lng: 123.8034 },
  { name: "Poblacion Ward I", lat: 10.2448, lng: 123.7966 },
  { name: "Poblacion Ward II", lat: 10.2441, lng: 123.7945 },
  { name: "Poblacion Ward III", lat: 10.2464, lng: 123.7955 },
  { name: "Poblacion Ward IV", lat: 10.2430, lng: 123.7976 },
  { name: "Pakigne", lat: 10.2508, lng: 123.8058 },
  { name: "Tulay", lat: 10.2414, lng: 123.8007 },
  { name: "Calajo-an", lat: 10.2369, lng: 123.7974 },
  { name: "Linao", lat: 10.2564, lng: 123.8114 },
  { name: "Lipata", lat: 10.2528, lng: 123.8118 },
  { name: "Cadulawan", lat: 10.2545, lng: 123.7852 },
  { name: "Camp 7", lat: 10.2965, lng: 123.7634 },
  { name: "Camp 8", lat: 10.2851, lng: 123.7765 },
  { name: "Cuanos", lat: 10.2672, lng: 123.7855 },
  { name: "Guindaruhan", lat: 10.2755, lng: 123.7720 },
  { name: "Manduang", lat: 10.2718, lng: 123.7638 },
  { name: "Vito", lat: 10.2468, lng: 123.7755 }
];

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function detectLocationName(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return "Unknown location";
  let nearest = null;
  let bestKm = Infinity;
  for (const b of MINGLANILLA_BARANGAYS) {
    const km = haversineKm(nLat, nLng, b.lat, b.lng);
    if (km < bestKm) {
      bestKm = km;
      nearest = b;
    }
  }
  if (nearest && bestKm <= 6) {
    return nearest.name + ", Minglanilla";
  }
  return nLat.toFixed(4) + ", " + nLng.toFixed(4);
}

module.exports = { isInsideMinglanilla, detectLocationName, MINGLANILLA_BARANGAYS };
