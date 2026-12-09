const locCode = (value) => String(value || "").split(" - ")[0].trim().toUpperCase();

const isTbb = (pay) => String(pay || "").replace(/[\s_-]/g, "").toUpperCase() === "TBB";

export function docketLocations(origin, dest, pay) {
  const from = locCode(origin);
  const to = locCode(dest);
  const codes = [];
  const add = (code) => {
    if (code && !codes.includes(code)) codes.push(code);
  };
  if (isTbb(pay) && from !== "GGRN" && to !== "GGRN") add("GGRN");
  add(from);
  add(to);
  return codes.join(" · ");
}
