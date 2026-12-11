export function sortRestaurants(restaurants, sortMode) {
  return [...restaurants].sort((a, b) => (
    Number(b.open) - Number(a.open)
    || (sortMode === "rating" ? b.rating - a.rating : 0)
  ));
}
