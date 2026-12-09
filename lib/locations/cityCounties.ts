// Which city and county a named shoot location is in, for the contract's
// county clause and the "Location Name, City" line on both documents. This
// is a fixed table, not a guess: a place it does not list is reported as
// unknown so a person fills it in.
//
// Three layers, most specific evidence first:
//   1. a city named in the text itself ("Oakland City Hall", "Santa Cruz Beach")
//   2. a landmark, campus or neighbourhood that sits in one known city
//   3. an area with a known county and no single city ("Marin Headlands")
// The verified places in ./places.ts are added to layer 2 by the resolver.

export interface CityCounty {
  /** Null for an area that lies in one county and no single city. */
  city: string | null;
  county: string;
}

export const SAN_FRANCISCO: CityCounty = { city: "San Francisco", county: "San Francisco County" };

const inCounty = (county: string, cities: string[]): [string, CityCounty][] =>
  cities.map((city) => [city, { city, county: `${county} County` }]);

/** Cities and towns, by the name people write. */
export const CITY_COUNTIES: readonly [string, CityCounty][] = [
  ["San Francisco", SAN_FRANCISCO],
  ...inCounty("San Mateo", [
    "Daly City", "South San Francisco", "Pacifica", "Half Moon Bay", "San Mateo", "Burlingame", "Millbrae",
    "San Bruno", "Redwood City", "Menlo Park", "Woodside", "Foster City", "Belmont", "San Carlos",
    "East Palo Alto", "Atherton", "Brisbane", "Montara", "Moss Beach", "Pescadero", "Portola Valley", "Hillsborough",
  ]),
  ...inCounty("Santa Clara", [
    "San Jose", "Santa Clara", "Sunnyvale", "Palo Alto", "Stanford", "Mountain View", "Los Altos", "Los Gatos",
    "Saratoga", "Cupertino", "Campbell", "Milpitas", "Morgan Hill", "Gilroy",
  ]),
  ...inCounty("Alameda", [
    "Oakland", "Berkeley", "Alameda", "Hayward", "Fremont", "Emeryville", "Albany", "San Leandro", "Livermore",
    "Pleasanton", "Dublin", "Union City", "Piedmont", "Castro Valley",
  ]),
  ...inCounty("Contra Costa", [
    "Walnut Creek", "Concord", "Richmond", "Lafayette", "Orinda", "Danville", "San Ramon", "Martinez",
    "El Cerrito", "Pleasant Hill",
  ]),
  ...inCounty("Marin", [
    "Sausalito", "Tiburon", "Mill Valley", "San Rafael", "Novato", "Muir Beach", "Stinson Beach", "Larkspur",
    "Corte Madera", "Fairfax", "San Anselmo", "Bolinas", "Belvedere",
  ]),
  ...inCounty("Santa Cruz", ["Santa Cruz", "Capitola", "Davenport", "Aptos", "Watsonville", "Scotts Valley", "Felton"]),
  ...inCounty("Napa", ["Napa", "St. Helena", "Calistoga", "Yountville"]),
  ...inCounty("Sonoma", ["Sonoma", "Santa Rosa", "Petaluma", "Healdsburg", "Sebastopol", "Bodega Bay"]),
  ...inCounty("Solano", ["Vallejo", "Benicia"]),
  ...inCounty("Monterey", ["Monterey", "Carmel", "Pacific Grove", "Big Sur"]),
];

const at = (city: string, county: string, names: string[]): [string, CityCounty][] =>
  names.map((name) => [name, { city, county: `${county} County` }]);
const sf = (names: string[]): [string, CityCounty][] => names.map((name) => [name, SAN_FRANCISCO]);
const areaOf = (county: string, names: string[]): [string, CityCounty][] =>
  names.map((name) => [name, { city: null, county: `${county} County` }]);

/**
 * Landmarks, campuses and neighbourhoods whose name does not carry their
 * city. Consulted only when the text names no city of its own, so "Oakland
 * City Hall" is Oakland and a bare "City Hall" is San Francisco's.
 */
export const LANDMARK_COUNTIES: readonly [string, CityCounty][] = [
  ...sf([
    "SF", "City Hall", "Twin Peaks", "Presidio", "Dolores Park", "Mission Dolores", "Alamo Square", "Painted Ladies",
    "Fort Point", "Golden Gate Bridge", "Fort Mason", "Fort Funston", "Coit Tower", "Lombard Street", "Stern Grove",
    "Bernal Heights", "Bernal Hill", "Mount Davidson", "Grandview Park", "Japanese Tea Garden", "Conservatory of Flowers",
    "de Young", "Salesforce Park", "Oracle Park", "Pier 7", "North Beach", "Chinatown", "Nob Hill", "Russian Hill",
    "Pacific Heights", "Mission District", "Marina District", "Sunset District", "Richmond District", "Outer Sunset",
    "Inner Sunset", "Outer Richmond", "Inner Richmond", "SF State", "SFSU", "USF",
  ]),
  ...at("Hayward", "Alameda", ["CSUEB", "CSU East Bay", "Cal State East Bay", "California State University East Bay"]),
  ...at("Oakland", "Alameda", ["Lake Merritt", "Jack London Square"]),
  ...at("Berkeley", "Alameda", ["Sather Gate", "Sather Tower", "Sproul Plaza", "Campanile"]),
  ...at("San Jose", "Santa Clara", ["SJSU", "Santana Row", "Municipal Rose Garden", "Japanese Friendship Garden"]),
  ...at("Santa Clara", "Santa Clara", ["SCU"]),
  ...at("Saratoga", "Santa Clara", ["Hakone Gardens", "Hakone Estate"]),
  ...at("Woodside", "San Mateo", ["Filoli"]),
  ...at("Redwood City", "San Mateo", ["Pulgas Water Temple"]),
  ...at("Santa Cruz", "Santa Cruz", ["UCSC", "Natural Bridges", "West Cliff"]),
  ...at("Mill Valley", "Marin", ["Muir Woods"]),
  ...areaOf("Marin", ["Marin Headlands", "Battery Spencer", "Kirby Cove", "Rodeo Beach", "Hawk Hill", "Point Reyes", "Mount Tamalpais", "Mt Tam"]),
  ...areaOf("San Mateo", ["Gray Whale Cove", "Pigeon Point", "San Gregorio"]),
];

export interface CountyCenter { latitude: number; longitude: number }

/**
 * The county seat of each county a session can be in, used only to work out
 * sunset there. Sunset differs by under a minute across one county, so the
 * seat stands for every place in it.
 */
export const COUNTY_CENTERS: Readonly<Record<string, CountyCenter>> = {
  "San Francisco County": { latitude: 37.7749, longitude: -122.4194 },
  "San Mateo County": { latitude: 37.4852, longitude: -122.2364 },
  "Santa Clara County": { latitude: 37.3382, longitude: -121.8863 },
  "Alameda County": { latitude: 37.8044, longitude: -122.2712 },
  "Contra Costa County": { latitude: 38.0194, longitude: -122.1341 },
  "Marin County": { latitude: 37.9735, longitude: -122.5311 },
  "Santa Cruz County": { latitude: 36.9741, longitude: -122.0308 },
  "Napa County": { latitude: 38.2975, longitude: -122.2869 },
  "Sonoma County": { latitude: 38.4404, longitude: -122.7141 },
  "Solano County": { latitude: 38.2494, longitude: -122.04 },
  "Monterey County": { latitude: 36.6777, longitude: -121.6555 },
};

/** Counties a location can name outright ("somewhere in Marin County"). */
export const COUNTY_NAMES: readonly string[] = [
  "San Francisco", "San Mateo", "Santa Clara", "Alameda", "Contra Costa", "Marin", "Santa Cruz", "Napa", "Sonoma", "Solano", "Monterey",
];
