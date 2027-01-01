export const sheet =
  "https://docs.google.com/spreadsheets/d/1zh9Pu7_UiHNuYMGnh8wZvKhZ507Q8Ln-jMX-w_jp03A/export?format=csv";

// Google Sheets quotes fields containing line breaks, commas and double quotes.
export function catalog(csv) {
  const rows = [];
  let row = [],
    value = "",
    quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') {
      if (quoted && csv[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(value.trim());
      value = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else value += c;
  }
  if (quoted) throw Error("Incomplete CSV");
  row.push(value.trim());
  rows.push(row);
  if (rows.shift().slice(0, 3).join() !== "Menu ID,Category,Item Name")
    throw Error("Unknown menu format");
  const items = [],
    ids = new Set();
  let previous = "";
  function add(id, category, name, price) {
    if (
      ids.has(id) ||
      !name ||
      !category ||
      !Number.isSafeInteger(price) ||
      price <= 0
    )
      throw Error("Invalid item " + id);
    ids.add(id);
    items.push({ id, category, name, price });
  }
  for (const [id, group, label, amount] of rows) {
    if (!id) continue;
    if (!/^MENU-\d+$/.test(id)) throw Error("Invalid ID");
    let category = group || (/^cheese dip$/i.test(label) ? "Dips" : previous);
    category =
      {
        Sanwich: "Sandwich",
        coffee: "Coffee",
        HotCoffee: "Hot Coffee",
        "tanduri chai": "Tandoori Chai",
        "koolhad pizza": "Kulhad Pizza",
      }[category] || category;
    previous = category;
    const name = (label || category).replace(/\s+/g, " ");
    if (category === "Extra Cheese" && !amount) {
      const sizes = [...name.matchAll(/(Small|Med|Large)\s*\((\d+)\/-\)/gi)];
      if (sizes.length !== 3) throw Error("Check cheese pricing");
      for (const [, size, p] of sizes)
        add(id + "-" + size, category, "Extra Cheese · " + size, +p);
      continue;
    }
    const price = Number(amount?.replace(/[₹,\s]/g, ""));
    if (
      category === "Dips" &&
      items.some((i) => i.name === name && i.price === price)
    )
      continue;
    add(id, category, name, price);
  }
  if (!items.length) throw Error("Empty menu");
  return items;
}
