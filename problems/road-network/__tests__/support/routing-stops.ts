// Sort reachable vertices by distance from the depot, breaking ties by vertex ID.
// Rome uses ranks 0, 25, 60, 90, 140, 210. New York uses 0, 500, 1000, 2000, 3500, 5000.
export const ROME_STOPS: readonly number[] = [1425, 1602, 1369, 1674, 1773, 1811]
export const NEW_YORK_STOPS: readonly number[] = [100000, 100561, 41786, 97150, 101318, 122965]
