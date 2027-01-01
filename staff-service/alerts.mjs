// One opted-in device per employee. Never send order or customer data.
export function recipients(members, status, now) {
  const roles = status === "pending" ? ["cook", "display"] : ["cashier"];
  return [
    ...new Set(
      members
        .filter(
          (m) =>
            m.active === true &&
            m.status === "active" &&
            roles.includes(m.role) &&
            m.alert?.since > (m.invalidBefore ?? 0) &&
            m.alert.since + 43200 > now / 1000 &&
            typeof m.alert.token === "string",
        )
        .map((m) => m.alert.token),
    ),
  ];
}
