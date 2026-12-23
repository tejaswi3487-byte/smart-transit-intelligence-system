// Realistic sample data for the Smart Transit Intelligence System prototype.
// These values are NOT produced by a live system, a machine-learning model or GPS.
// The final app will get this data from the Flask API and SQLite database.

export const CITY_CENTER = [18.5204, 73.8567];

export const stops = [
  { id: 'S01', name: 'Swargate', lat: 18.501, lng: 73.863, hasShelter: true, dailyBoardings: 4200 },
  { id: 'S02', name: 'Deccan Gymkhana', lat: 18.5157, lng: 73.8417, hasShelter: true, dailyBoardings: 3100 },
  { id: 'S03', name: 'Shivajinagar', lat: 18.5308, lng: 73.8478, hasShelter: true, dailyBoardings: 3900 },
  { id: 'S04', name: 'Aundh', lat: 18.559, lng: 73.807, hasShelter: true, dailyBoardings: 2300 },
  { id: 'S05', name: 'Wakad', lat: 18.5983, lng: 73.7627, hasShelter: true, dailyBoardings: 2800 },
  { id: 'S06', name: 'Hinjawadi Phase 1', lat: 18.5913, lng: 73.7389, hasShelter: true, dailyBoardings: 1900 },
  { id: 'S07', name: 'Pune Station', lat: 18.5289, lng: 73.8744, hasShelter: true, dailyBoardings: 4600 },
  { id: 'S08', name: 'Bibwewadi', lat: 18.468, lng: 73.862, hasShelter: true, dailyBoardings: 1500 },
  { id: 'S09', name: 'Katraj', lat: 18.4457, lng: 73.8577, hasShelter: true, dailyBoardings: 2600 },
  { id: 'S10', name: 'Kothrud Depot', lat: 18.5074, lng: 73.8077, hasShelter: true, dailyBoardings: 2400 },
  { id: 'S11', name: 'Yerawada', lat: 18.551, lng: 73.879, hasShelter: false, dailyBoardings: 2000 },
  { id: 'S12', name: 'Kalyani Nagar', lat: 18.548, lng: 73.902, hasShelter: true, dailyBoardings: 1700 },
  { id: 'S13', name: 'Hadapsar', lat: 18.5089, lng: 73.926, hasShelter: true, dailyBoardings: 2100 },
  { id: 'S14', name: 'Pimpri', lat: 18.6279, lng: 73.8009, hasShelter: true, dailyBoardings: 2500 },
  { id: 'S15', name: 'Chinchwad', lat: 18.642, lng: 73.799, hasShelter: true, dailyBoardings: 1800 },
  { id: 'S16', name: 'Baner', lat: 18.5642, lng: 73.7769, hasShelter: true, dailyBoardings: 1700 },
  { id: 'S17', name: 'Kharadi', lat: 18.551, lng: 73.943, hasShelter: true, dailyBoardings: 2200 },
  { id: 'S18', name: 'Viman Nagar', lat: 18.5679, lng: 73.9143, hasShelter: true, dailyBoardings: 2100 },
  { id: 'S19', name: 'Warje', lat: 18.4804, lng: 73.7986, hasShelter: false, dailyBoardings: 1400 },
  { id: 'S20', name: 'Nigdi', lat: 18.6512, lng: 73.769, hasShelter: true, dailyBoardings: 1600 },
  { id: 'S21', name: 'Magarpatta', lat: 18.5157, lng: 73.928, hasShelter: true, dailyBoardings: 1500 },
  { id: 'S22', name: 'Camp', lat: 18.512, lng: 73.879, hasShelter: true, dailyBoardings: 2200 },
  { id: 'S23', name: 'Chandani Chowk', lat: 18.517, lng: 73.755, hasShelter: false, dailyBoardings: 1100 },
  { id: 'S24', name: 'Bavdhan', lat: 18.52, lng: 73.77, hasShelter: true, dailyBoardings: 1300 },
  { id: 'S25', name: 'NIBM', lat: 18.463, lng: 73.896, hasShelter: true, dailyBoardings: 1200 },
  { id: 'S26', name: 'Wagholi', lat: 18.58, lng: 73.98, hasShelter: false, dailyBoardings: 900 },
  { id: 'S27', name: 'Sinhagad Road', lat: 18.475, lng: 73.825, hasShelter: true, dailyBoardings: 1100 },
  { id: 'S28', name: 'Dhayari', lat: 18.45, lng: 73.805, hasShelter: false, dailyBoardings: 1000 },
];

export const stopsById = Object.fromEntries(stops.map((stop) => [stop.id, stop]));

export const routes = [
  { id: 'R-101', code: 'R-101', name: 'Swargate – Hinjawadi Phase 1', from: 'Swargate', to: 'Hinjawadi Phase 1', distanceKm: 18.4, tripMinutes: 52, busesAssigned: 4, status: 'Active', stopIds: ['S01', 'S02', 'S03', 'S04', 'S05', 'S06'] },
  { id: 'R-102', code: 'R-102', name: 'Pune Station – Katraj', from: 'Pune Station', to: 'Katraj', distanceKm: 11.2, tripMinutes: 38, busesAssigned: 3, status: 'Active', stopIds: ['S07', 'S01', 'S08', 'S09'] },
  { id: 'R-103', code: 'R-103', name: 'Kothrud Depot – Hadapsar', from: 'Kothrud Depot', to: 'Hadapsar', distanceKm: 16.8, tripMinutes: 48, busesAssigned: 3, status: 'Active', stopIds: ['S10', 'S02', 'S03', 'S11', 'S12', 'S13'] },
  { id: 'R-104', code: 'R-104', name: 'Pimpri – Swargate', from: 'Pimpri', to: 'Swargate', distanceKm: 19.6, tripMinutes: 55, busesAssigned: 4, status: 'Active', stopIds: ['S14', 'S15', 'S05', 'S16', 'S04', 'S03', 'S01'] },
  { id: 'R-105', code: 'R-105', name: 'Kharadi – Warje', from: 'Kharadi', to: 'Warje', distanceKm: 17.5, tripMinutes: 50, busesAssigned: 3, status: 'Active', stopIds: ['S17', 'S18', 'S11', 'S03', 'S02', 'S19'] },
  { id: 'R-106', code: 'R-106', name: 'Nigdi – Pune Station', from: 'Nigdi', to: 'Pune Station', distanceKm: 17.0, tripMinutes: 46, busesAssigned: 3, status: 'Active', stopIds: ['S20', 'S15', 'S14', 'S11', 'S07'] },
  { id: 'R-107', code: 'R-107', name: 'Hadapsar – Swargate', from: 'Hadapsar', to: 'Swargate', distanceKm: 9.8, tripMinutes: 32, busesAssigned: 2, status: 'Active', stopIds: ['S13', 'S21', 'S22', 'S01'] },
  { id: 'R-108', code: 'R-108', name: 'Baner – Kothrud Depot', from: 'Baner', to: 'Kothrud Depot', distanceKm: 8.6, tripMinutes: 28, busesAssigned: 1, status: 'Active', stopIds: ['S16', 'S23', 'S24', 'S10'] },
  { id: 'R-109', code: 'R-109', name: 'NIBM – Swargate', from: 'NIBM', to: 'Swargate', distanceKm: 9.2, tripMinutes: 30, busesAssigned: 2, status: 'Active', stopIds: ['S25', 'S08', 'S01'] },
  { id: 'R-110', code: 'R-110', name: 'Yerawada – Wagholi', from: 'Yerawada', to: 'Wagholi', distanceKm: 12.5, tripMinutes: 36, busesAssigned: 2, status: 'Active', stopIds: ['S11', 'S12', 'S18', 'S26'] },
  { id: 'R-111', code: 'R-111', name: 'Wakad – Shivajinagar', from: 'Wakad', to: 'Shivajinagar', distanceKm: 12.8, tripMinutes: 40, busesAssigned: 2, status: 'Active', stopIds: ['S05', 'S16', 'S04', 'S03'] },
  { id: 'R-112', code: 'R-112', name: 'Dhayari – Deccan Gymkhana', from: 'Dhayari', to: 'Deccan Gymkhana', distanceKm: 11.4, tripMinutes: 36, busesAssigned: 2, status: 'Active', stopIds: ['S28', 'S27', 'S19', 'S10', 'S02'] },
];

export const routesById = Object.fromEntries(routes.map((route) => [route.id, route]));

// --- Fleet: 48 buses (31 on route, 11 spare, 6 in maintenance) ---------------

const BUS_MODELS = [
  { model: 'Tata Starbus EV', capacity: 45, fuel: 'Electric' },
  { model: 'Tata Ultra', capacity: 50, fuel: 'CNG' },
  { model: 'Ashok Leyland Lynx', capacity: 55, fuel: 'Diesel' },
  { model: 'Eicher Skyline', capacity: 32, fuel: 'Diesel' },
  { model: 'BharatBenz 1017', capacity: 40, fuel: 'CNG' },
  { model: 'Tata Starbus 4/12', capacity: 28, fuel: 'CNG' },
];

const DRIVERS = [
  'R. Patil', 'S. Kulkarni', 'A. Shaikh', 'M. Deshmukh',
  'P. Jadhav', 'V. More', 'N. Pawar', 'K. Joshi',
  'D. Shinde', 'G. Gaikwad', 'S. Chavan', 'R. Mane',
  'T. Bhosale', 'H. Kadam', 'B. Sawant', 'J. Fernandes',
  'P. Naik', 'L. Rao',
];

function lastServiceDate(index) {
  const month = index % 2 === 0 ? '11' : '12';
  const day = String(1 + ((index * 3) % 28)).padStart(2, '0');
  return `2026-${month}-${day}`;
}

function buildBuses() {
  const list = [];
  let sequence = 0;

  const addBus = (status, routeCode) => {
    const spec = BUS_MODELS[sequence % BUS_MODELS.length];
    list.push({
      id: `BUS-${String(sequence + 1).padStart(3, '0')}`,
      regNo: `MH 12 QT ${1000 + sequence}`,
      model: spec.model,
      capacity: spec.capacity,
      fuel: spec.fuel,
      status,
      routeCode,
      driver: DRIVERS[sequence % DRIVERS.length],
      lastService: lastServiceDate(sequence),
    });
    sequence += 1;
  };

  routes.forEach((route) => {
    for (let i = 0; i < route.busesAssigned; i += 1) addBus('On Route', route.id);
  });
  for (let i = 0; i < 11; i += 1) addBus('Available', null);
  for (let i = 0; i < 6; i += 1) addBus('Maintenance', null);
  return list;
}

export const buses = buildBuses();

export const FLEET_SUMMARY = {
  totalBuses: buses.length,
  onRoute: buses.filter((bus) => bus.status === 'On Route').length,
  available: buses.filter((bus) => bus.status === 'Available').length,
  maintenance: buses.filter((bus) => bus.status === 'Maintenance').length,
};

// --- Demand forecast (sample values) ----------------------------------------

export const hourlyDemand = [
  { hour: '05:00', predicted: 420, actual: 360 },
  { hour: '06:00', predicted: 980, actual: 1050 },
  { hour: '07:00', predicted: 1850, actual: 1720 },
  { hour: '08:00', predicted: 2420, actual: 2510 },
  { hour: '09:00', predicted: 2180, actual: 2060 },
  { hour: '10:00', predicted: 1320, actual: 1390 },
  { hour: '11:00', predicted: 1040, actual: 980 },
  { hour: '12:00', predicted: 1180, actual: 1120 },
  { hour: '13:00', predicted: 1210, actual: 1280 },
  { hour: '14:00', predicted: 990, actual: 920 },
  { hour: '15:00', predicted: 1080, actual: 1150 },
  { hour: '16:00', predicted: 1460, actual: 1380 },
  { hour: '17:00', predicted: 2140, actual: 2260 },
  { hour: '18:00', predicted: 2480, actual: 2590 },
  { hour: '19:00', predicted: 1960, actual: 1880 },
  { hour: '20:00', predicted: 1350, actual: 1410 },
  { hour: '21:00', predicted: 860, actual: 790 },
  { hour: '22:00', predicted: 520, actual: 560 },
  { hour: '23:00', predicted: 310, actual: 280 },
];

export const routeDemand = [
  { route: 'R-101', routeName: 'Swargate – Hinjawadi Phase 1', predicted: 3200, yesterday: 3010, changePct: 6.3, peakHour: '08:00–09:00' },
  { route: 'R-102', routeName: 'Pune Station – Katraj', predicted: 2740, yesterday: 2680, changePct: 2.2, peakHour: '09:00–10:00' },
  { route: 'R-103', routeName: 'Kothrud Depot – Hadapsar', predicted: 2900, yesterday: 2700, changePct: 7.4, peakHour: '18:00–19:00' },
  { route: 'R-104', routeName: 'Pimpri – Swargate', predicted: 3200, yesterday: 3080, changePct: 3.9, peakHour: '08:00–09:00' },
  { route: 'R-105', routeName: 'Kharadi – Warje', predicted: 2680, yesterday: 2610, changePct: 2.7, peakHour: '18:00–19:00' },
  { route: 'R-106', routeName: 'Nigdi – Pune Station', predicted: 2290, yesterday: 2340, changePct: -2.1, peakHour: '07:00–08:00' },
  { route: 'R-107', routeName: 'Hadapsar – Swargate', predicted: 1980, yesterday: 1800, changePct: 10.0, peakHour: '18:00–19:00' },
  { route: 'R-108', routeName: 'Baner – Kothrud Depot', predicted: 1120, yesterday: 1180, changePct: -5.1, peakHour: '09:00–10:00' },
  { route: 'R-109', routeName: 'NIBM – Swargate', predicted: 1240, yesterday: 1150, changePct: 7.8, peakHour: '08:00–09:00' },
  { route: 'R-110', routeName: 'Yerawada – Wagholi', predicted: 1460, yesterday: 1390, changePct: 5.0, peakHour: '19:00–20:00' },
  { route: 'R-111', routeName: 'Wakad – Shivajinagar', predicted: 1610, yesterday: 1520, changePct: 5.9, peakHour: '08:00–09:00' },
  { route: 'R-112', routeName: 'Dhayari – Deccan Gymkhana', predicted: 1350, yesterday: 1310, changePct: 3.1, peakHour: '18:00–19:00' },
];

export const PREDICTED_DEMAND_TODAY = routeDemand.reduce((sum, item) => sum + item.predicted, 0);

// --- Service windows (used by forecasts, allocation and route-by-time view) ---

export const SERVICE_WINDOWS = [
  { id: 'morning', label: 'Morning peak', start: '06:00', end: '09:00', share: 0.30 },
  { id: 'midday', label: 'Midday', start: '09:00', end: '16:00', share: 0.28 },
  { id: 'evening', label: 'Evening peak', start: '16:00', end: '20:00', share: 0.34 },
  { id: 'night', label: 'Night', start: '20:00', end: '23:00', share: 0.08 },
];

// --- Dynamic fleet allocation (sample recommendation) ------------------------
// Sample optimized plan: current allocation plus 3 spare buses placed on the
// routes with the highest waiting-time benefit. Used until PuLP is connected.

export const allocationPlan = [
  { route: 'R-101', assigned: 4, recommended: 4, action: 'No change' },
  { route: 'R-102', assigned: 3, recommended: 3, action: 'No change' },
  { route: 'R-103', assigned: 3, recommended: 4, action: 'Add 1 bus from spare pool' },
  { route: 'R-104', assigned: 4, recommended: 4, action: 'No change' },
  { route: 'R-105', assigned: 3, recommended: 4, action: 'Add 1 bus from spare pool' },
  { route: 'R-106', assigned: 3, recommended: 3, action: 'No change' },
  { route: 'R-107', assigned: 2, recommended: 2, action: 'No change' },
  { route: 'R-108', assigned: 1, recommended: 2, action: 'Add 1 bus from spare pool' },
  { route: 'R-109', assigned: 2, recommended: 2, action: 'No change' },
  { route: 'R-110', assigned: 2, recommended: 2, action: 'No change' },
  { route: 'R-111', assigned: 2, recommended: 2, action: 'No change' },
  { route: 'R-112', assigned: 2, recommended: 2, action: 'No change' },
];

// --- Overcrowding (sample values) --------------------------------------------

export const overcrowdingAlerts = [
  { id: 'OC-01', route: 'R-101', stop: 'Shivajinagar', timeWindow: '08:15–09:00', occupancyPct: 112, severity: 'High', status: 'Active', suggestion: 'Add 1 bus on the 08:15 departure' },
  { id: 'OC-02', route: 'R-104', stop: 'Pimpri', timeWindow: '07:45–08:30', occupancyPct: 121, severity: 'High', status: 'Active', suggestion: 'Deploy a spare bus from the depot' },
  { id: 'OC-03', route: 'R-103', stop: 'Yerawada', timeWindow: '18:10–19:00', occupancyPct: 98, severity: 'Medium', status: 'Active', suggestion: 'Add 1 bus if demand rises further' },
  { id: 'OC-04', route: 'R-107', stop: 'Swargate', timeWindow: '18:30–19:15', occupancyPct: 94, severity: 'Medium', status: 'Active', suggestion: 'Monitor the next two trips' },
  { id: 'OC-05', route: 'R-105', stop: 'Kharadi', timeWindow: '08:20–09:00', occupancyPct: 86, severity: 'Low', status: 'Active', suggestion: 'No action needed' },
];

export const occupancyByHour = [
  { hour: '06:00', occupancyPct: 58 },
  { hour: '07:00', occupancyPct: 82 },
  { hour: '08:00', occupancyPct: 108 },
  { hour: '09:00', occupancyPct: 101 },
  { hour: '10:00', occupancyPct: 74 },
  { hour: '11:00', occupancyPct: 61 },
  { hour: '12:00', occupancyPct: 66 },
  { hour: '13:00', occupancyPct: 68 },
  { hour: '14:00', occupancyPct: 59 },
  { hour: '15:00', occupancyPct: 62 },
  { hour: '16:00', occupancyPct: 78 },
  { hour: '17:00', occupancyPct: 104 },
  { hour: '18:00', occupancyPct: 116 },
  { hour: '19:00', occupancyPct: 99 },
  { hour: '20:00', occupancyPct: 76 },
  { hour: '21:00', occupancyPct: 60 },
  { hour: '22:00', occupancyPct: 48 },
  { hour: '23:00', occupancyPct: 35 },
];

export const crowdingByRoute = [
  { route: 'R-101', routeName: 'Swargate – Hinjawadi Phase 1', occupancyPct: 112, level: 'High', note: 'Full buses from 08:00 to 09:00 at Shivajinagar.' },
  { route: 'R-104', routeName: 'Pimpri – Swargate', occupancyPct: 121, level: 'High', note: 'Very full at Pimpri around 08:00.' },
  { route: 'R-103', routeName: 'Kothrud Depot – Hadapsar', occupancyPct: 98, level: 'Moderate', note: 'Heavy load at Yerawada in the evening.' },
  { route: 'R-107', routeName: 'Hadapsar – Swargate', occupancyPct: 94, level: 'Moderate', note: 'Crowded at Swargate around 18:30.' },
  { route: 'R-105', routeName: 'Kharadi – Warje', occupancyPct: 86, level: 'Moderate', note: 'Busy from Kharadi at 08:20.' },
  { route: 'R-102', routeName: 'Pune Station – Katraj', occupancyPct: 71, level: 'Low', note: 'Busy at 09:00, comfortable otherwise.' },
  { route: 'R-109', routeName: 'NIBM – Swargate', occupancyPct: 69, level: 'Low', note: 'Comfortable most of the day.' },
  { route: 'R-106', routeName: 'Nigdi – Pune Station', occupancyPct: 64, level: 'Low', note: 'Comfortable most of the day.' },
  { route: 'R-110', routeName: 'Yerawada – Wagholi', occupancyPct: 57, level: 'Low', note: 'Comfortable most of the day.' },
  { route: 'R-111', routeName: 'Wakad – Shivajinagar', occupancyPct: 52, level: 'Low', note: 'Comfortable most of the day.' },
  { route: 'R-112', routeName: 'Dhayari – Deccan Gymkhana', occupancyPct: 48, level: 'Low', note: 'Comfortable most of the day.' },
  { route: 'R-108', routeName: 'Baner – Kothrud Depot', occupancyPct: 44, level: 'Low', note: 'Comfortable most of the day.' },
];

export const CROWDING_THRESHOLD_PCT = 90;

// --- Disruption simulator (sample values) ------------------------------------

export const DISRUPTION_TYPES = [
  'Road closure',
  'Heavy rain / waterlogging',
  'Bus breakdown',
  'Traffic jam',
  'Festival / event',
  'Accident',
];

export const SEVERITY_LEVELS = ['Low', 'Medium', 'High'];

export const recentDisruptions = [
  { id: 'D-201', type: 'Road closure', route: 'R-103', location: 'Yerawada Bridge', time: 'Yesterday, 08:30', durationMin: 45, severity: 'High', impact: 'Delay of about 18 min on 2 trips' },
  { id: 'D-202', type: 'Bus breakdown', route: 'R-101', location: 'Aundh', time: 'Yesterday, 17:50', durationMin: 30, severity: 'Medium', impact: '1 trip cancelled; 1 spare bus sent' },
  { id: 'D-203', type: 'Heavy rain / waterlogging', route: 'R-102', location: 'Bibwewadi', time: '2 days ago, 19:10', durationMin: 60, severity: 'Medium', impact: 'Delay of about 12 min on 4 trips' },
  { id: 'D-204', type: 'Festival / event', route: 'R-107', location: 'Camp', time: '3 days ago, 18:00', durationMin: 90, severity: 'Low', impact: 'Slow traffic; no trips cancelled' },
];

// --- Reports (sample monthly values) -----------------------------------------

export const monthlyRidership = [
  { month: 'Jul', passengers: 620000 },
  { month: 'Aug', passengers: 680000 },
  { month: 'Sep', passengers: 710000 },
  { month: 'Oct', passengers: 740000 },
  { month: 'Nov', passengers: 700000 },
  { month: 'Dec', passengers: 780000 },
];

export const onTimePerformance = [
  { month: 'Jul', onTimePct: 78 },
  { month: 'Aug', onTimePct: 80 },
  { month: 'Sep', onTimePct: 81 },
  { month: 'Oct', onTimePct: 82 },
  { month: 'Nov', onTimePct: 79 },
  { month: 'Dec', onTimePct: 84 },
];

export const complaintsByCategory = [
  { category: 'Overcrowding', count: 34 },
  { category: 'Bus delay', count: 21 },
  { category: 'Route-related issue', count: 14 },
  { category: 'Other', count: 9 },
  { category: 'Staff-related issue', count: 7 },
  { category: 'Other', count: 5 },
];

// --- Complaints (fallback sample used if the backend is not running) ---------

export const COMPLAINT_CATEGORIES = [
  'Bus delay',
  'Overcrowding',
  'Bus availability',
  'Route-related issue',
  'Staff-related issue',
  'Other',
];

export const COMPLAINT_STATUSES = ['Open', 'In Progress', 'Resolved'];

export const sampleComplaints = [
  { id: 1, passenger: 'Ananya Sharma', route: 'R-101', stop: 'Shivajinagar', category: 'Overcrowding', message: 'Buses are completely full at 8 AM. I could not board two buses in a row.', createdAt: '2026-12-22T09:10:00', status: 'Open', priority: 'High' },
  { id: 2, passenger: 'Rohan Patil', route: 'R-104', stop: 'Pimpri', category: 'Bus delay', message: 'The 7:45 AM bus did not arrive. Next bus came after 30 minutes.', createdAt: '2026-12-22T08:40:00', status: 'Open', priority: 'Medium' },
  { id: 3, passenger: 'Sneha Kulkarni', route: 'R-103', stop: 'Yerawada', category: 'Route-related issue', message: 'Driver skipped the Yerawada stop in the evening rush.', createdAt: '2026-12-22T08:05:00', status: 'Open', priority: 'Medium' },
  { id: 4, passenger: 'Amit Deshmukh', route: 'R-107', stop: 'Swargate', category: 'Other', message: 'Water bottles and wrappers were on the seats.', createdAt: '2026-12-21T19:20:00', status: 'In Progress', priority: 'Low' },
  { id: 5, passenger: 'Priya Nair', route: 'R-102', stop: 'Katraj', category: 'Overcrowding', message: 'Very crowded around 9 AM. Please add more buses on this route.', createdAt: '2026-12-21T18:15:00', status: 'Open', priority: 'High' },
  { id: 6, passenger: 'Vikram Joshi', route: 'R-105', stop: 'Kharadi', category: 'Staff-related issue', message: 'Bus was driven very fast near the bridge.', createdAt: '2026-12-21T11:30:00', status: 'In Progress', priority: 'High' },
  { id: 7, passenger: 'Meera Iyer', route: 'R-106', stop: 'Nigdi', category: 'Bus delay', message: 'Bus was 20 minutes late in the morning.', createdAt: '2026-12-20T09:50:00', status: 'Resolved', priority: 'Medium' },
  { id: 8, passenger: 'Karan Mehta', route: 'R-111', stop: 'Wakad', category: 'Other', message: 'The display board at Wakad stop is not working.', createdAt: '2026-12-20T08:30:00', status: 'Resolved', priority: 'Low' },
];

// --- Passenger portal notices (sample) ---------------------------------------

export const serviceUpdates = [
  { id: 'U-01', tag: 'Delay', title: 'R-103: Expect delays near Yerawada Bridge', detail: 'Sample notice: morning road work from 08:00 to 10:00.', time: 'Today, 07:45' },
  { id: 'U-02', tag: 'Extra bus', title: 'R-101: Extra bus added at 08:15 from Swargate', detail: 'Sample notice: one spare bus will run on the morning peak trip.', time: 'Today, 07:10' },
  { id: 'U-03', tag: 'Info', title: 'R-108 runs every 30 minutes on Sunday', detail: 'Sample notice: holiday schedule applies this weekend.', time: 'Yesterday, 18:00' },
];

// --- Shared sample rules for the preview estimators --------------------------

export const SIMULATOR_RULES = {
  baseDelay: {
    'Road closure': 12,
    'Heavy rain / waterlogging': 8,
    'Bus breakdown': 6,
    'Traffic jam': 10,
    'Festival / event': 7,
    'Accident': 14,
  },
  severityMultiplier: { Low: 0.7, Medium: 1.0, High: 1.4 },
  singleVehicleTypes: ['Bus breakdown', 'Accident'],
  routeAvailabilityDelayMultiplier: { Open: 1.0, 'Partially blocked': 1.25, Closed: 1.6 },
  routeAvailabilityPassengerFactor: { Open: 1.0, 'Partially blocked': 1.15, Closed: 1.35 },
  actionByType: {
    'Road closure': 'Reroute affected trips through the nearest alternate corridor and add spare buses at the diversion points.',
    'Heavy rain / waterlogging': 'Add 10 minutes of running time per trip and deploy spare buses on low-lying sections.',
    'Bus breakdown': 'Send the nearest spare bus from the depot and shift waiting passengers to the next trip.',
    'Traffic jam': 'Shorten the turnaround time and add one spare bus at the busiest stop.',
    'Festival / event': 'Add two extra trips before and after the event and increase frequency on the corridor.',
    'Accident': 'Divert trips away from the incident spot and alert the depot supervisor.',
  },
  dailyCapacityPerBus: 640,
  costPerKm: 46,
};

export const ROUTE_AVAILABILITY_OPTIONS = [
  { value: 'Open', label: 'Open — normal service' },
  { value: 'Partially blocked', label: 'Partially blocked' },
  { value: 'Closed', label: 'Closed — no service' },
];

// --- Held-out forecast evaluation (sample pipeline) --------------------------
// Matches backend/services/evaluation.py: naive forecast (previous week, same
// route and time window) on the last 3 days of simulated demand history.
// Dataset: 12 routes x 21 days x 4 time windows = 1008 rows (864 train, 144 test).

export const forecastEvaluation = {
  baselineMethod: 'Previous week, same route and time window (naive forecast)',
  dataset: {
    rows: 1008,
    trainRows: 864,
    testRows: 144,
    routes: 12,
    trainDays: 18,
    testDays: 3,
    startDate: '2026-12-01',
    endDate: '2026-12-21',
    testDates: ['2026-12-19', '2026-12-20', '2026-12-21'],
  },
  metrics: { mae: 16.3, rmse: 22.7, mapePct: 3.9, evaluatedRows: 144 },
  byRoute: [
    { route: 'R-101', mae: 17.4, rmse: 21.1, mapePct: 3.2, rows: 12 },
    { route: 'R-102', mae: 26.2, rmse: 35.7, mapePct: 4.2, rows: 12 },
    { route: 'R-103', mae: 23.2, rmse: 29.8, mapePct: 4.3, rows: 12 },
    { route: 'R-104', mae: 20.2, rmse: 29.0, mapePct: 2.8, rows: 12 },
    { route: 'R-105', mae: 19.9, rmse: 25.9, mapePct: 3.9, rows: 12 },
    { route: 'R-106', mae: 22.8, rmse: 29.9, mapePct: 4.3, rows: 12 },
    { route: 'R-107', mae: 11.3, rmse: 14.6, mapePct: 3.0, rows: 12 },
    { route: 'R-108', mae: 11.7, rmse: 14.8, mapePct: 4.3, rows: 12 },
    { route: 'R-109', mae: 10.8, rmse: 13.5, mapePct: 4.8, rows: 12 },
    { route: 'R-110', mae: 8.7, rmse: 10.2, mapePct: 3.6, rows: 12 },
    { route: 'R-111', mae: 9.9, rmse: 14.4, mapePct: 3.7, rows: 12 },
    { route: 'R-112', mae: 13.2, rmse: 16.5, mapePct: 4.3, rows: 12 },
  ],
};
