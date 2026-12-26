// Las vistas devuelven decimales como texto. No perder precisión en la ficha.
export function quantity(value: string | number) {
  const [integer, fraction] = String(value).split(".");
  const decimals = fraction?.replace(/0+$/, "");
  return integer + (decimals ? "," + decimals : "");
}

export function hasQuantity(value: string | null | undefined) {
  return !!value && /[1-9]/.test(value);
}

export function stockLabel(stock: string, low: boolean) {
  if (!hasQuantity(stock)) return "Sin existencias";
  return low ? "En el mínimo o por debajo" : "Disponible";
}

export function valuation(value: string | null) {
  if (value == null) return "Sin existencias";
  const [whole, fraction = ""] = value.split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"))
    + (fraction[2] >= "5" ? 1n : 0n);
  if (cents === 0n && hasQuantity(value)) return "Menos de ₡0,01";
  return "₡" + (cents / 100n).toLocaleString("es-CR") + "," + String(cents % 100n).padStart(2, "0");
}
