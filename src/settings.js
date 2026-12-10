export const defaultThreshold = 73;

export function validThreshold(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100;
}
