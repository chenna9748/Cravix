export const campusOptions = ["GITAM University Hyderabad", "ICFAI Hyd"];

export function restaurantsForCampus(restaurants, campus) {
  return restaurants.filter((restaurant) => restaurant.campus === campus);
}
